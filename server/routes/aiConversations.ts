// Authenticated, Consent-Based Shopcart AI Conversation Storage Routes
// Enforces:
//   - Valid Supabase Auth Bearer JWT on every request (401 if unauthenticated)
//   - User-scoped Supabase client (PostgreSQL RLS auth.uid() = user_id ALWAYS active)
//   - Explicit consentGiven === true required before any insert/update
//   - Zero cross-customer visibility and strict payload sanitization

import express, { Request, Response } from 'express';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createUserSupabaseClientFromEnv } from '../adminAuth.js';
import { checkAiRateLimit } from '../lib/openaiClient.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) return fwd.split(',')[0].trim();
  return req.ip || 'unknown';
}

function isMissingTableError(err: any): boolean {
  const code = String(err?.code || '').toUpperCase();
  const msg = String(err?.message || '').toLowerCase();
  return (
    code === 'PGRST205' ||
    code === '42P01' ||
    msg.includes("could not find the table 'public.ai_conversations'") ||
    (msg.includes('ai_conversations') && msg.includes('does not exist'))
  );
}

function sanitizeConversationTitle(rawTitle: unknown, messages: Array<{ role: string; text: string }>): string {
  const explicit = typeof rawTitle === 'string' ? rawTitle.replace(/\s+/g, ' ').trim() : '';
  if (explicit) return explicit.slice(0, 120);
  const firstUserMsg = messages.find((m) => m.role === 'user' && m.text.trim());
  if (firstUserMsg) {
    const clean = firstUserMsg.text.replace(/\s+/g, ' ').trim();
    return clean.length > 72 ? `${clean.slice(0, 69)}...` : clean;
  }
  return 'Shopcart AI Chat';
}

function sanitizeSavedMessages(rawMessages: unknown): Array<Record<string, any>> {
  if (!Array.isArray(rawMessages)) return [];
  const sanitized: Array<Record<string, any>> = [];

  for (const item of rawMessages.slice(-80)) {
    if (!item || typeof item !== 'object') continue;
    const role = item.role === 'assistant' ? 'assistant' : item.role === 'user' ? 'user' : null;
    const text = typeof item.text === 'string' ? item.text.trim().slice(0, 8000) : '';
    if (!role || !text) continue;

    const cleanMsg: Record<string, any> = {
      id:
        typeof item.id === 'string' && item.id.trim()
          ? item.id.trim().slice(0, 80)
          : `${role}-${Date.now()}-${sanitized.length}`,
      role,
      text,
      timestamp:
        typeof item.timestamp === 'string' && item.timestamp.trim()
          ? item.timestamp.trim().slice(0, 32)
          : new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    if (item.intent === 'general' || item.intent === 'shopping' || item.intent === 'support') {
      cleanMsg.intent = item.intent;
    }
    if (typeof item.imagePreviewName === 'string' && item.imagePreviewName.trim()) {
      cleanMsg.imagePreviewName = item.imagePreviewName.trim().slice(0, 120);
    }
    if (Array.isArray(item.products) && item.products.length > 0) {
      cleanMsg.products = item.products.slice(0, 6);
    }
    if (Array.isArray(item.digitalProducts) && item.digitalProducts.length > 0) {
      cleanMsg.digitalProducts = item.digitalProducts.slice(0, 4);
    }
    if (Array.isArray(item.comparisonRows) && item.comparisonRows.length > 0) {
      cleanMsg.comparisonRows = item.comparisonRows.slice(0, 6);
    }
    if (Array.isArray(item.supportLinks) && item.supportLinks.length > 0) {
      cleanMsg.supportLinks = item.supportLinks
        .filter((l: any) => l && typeof l.label === 'string' && typeof l.page === 'string')
        .slice(0, 6)
        .map((l: any) => ({
          label: l.label.slice(0, 80),
          page: l.page.slice(0, 40),
        }));
    }
    if (
      item.selectedProductRef &&
      typeof item.selectedProductRef === 'object' &&
      typeof item.selectedProductRef.id === 'string' &&
      item.selectedProductRef.id.trim()
    ) {
      cleanMsg.selectedProductRef = {
        id: item.selectedProductRef.id.trim().slice(0, 120),
        type: item.selectedProductRef.type === 'digital' ? 'digital' : 'physical',
        name: String(item.selectedProductRef.name || '').trim().slice(0, 180),
        position:
          Number.isInteger(Number(item.selectedProductRef.position)) &&
          Number(item.selectedProductRef.position) > 0
            ? Number(item.selectedProductRef.position)
            : 1,
      };
    }

    // Explicitly do NOT persist internal provider/model identifiers
    sanitized.push(cleanMsg);
  }

  return sanitized;
}

export function registerAiConversationRoutes(
  app: express.Express,
  deps: {
    supabaseAnon: SupabaseClient | null;
    supabaseAdmin?: SupabaseClient | null;
    createUserSupabaseClient?: (accessToken: string) => SupabaseClient | null;
  }
) {
  const userClientFactory = deps.createUserSupabaseClient || createUserSupabaseClientFromEnv;

  async function authenticateCustomer(req: Request): Promise<{
    userId?: string;
    userClient?: SupabaseClient;
    status?: number;
    error?: string;
  }> {
    const authHeader = req.headers.authorization;
    const match = typeof authHeader === 'string' ? authHeader.match(/^Bearer\s+(.+)$/i) : null;
    const token = match?.[1]?.trim() || '';
    if (!token) {
      return {
        status: 401,
        error: 'Please sign in to access or save your private conversations.',
      };
    }

    const authClient = deps.supabaseAnon || deps.supabaseAdmin || null;
    if (!authClient) {
      return {
        status: 503,
        error: 'Account authentication service is temporarily unavailable.',
      };
    }

    const { data, error } = await authClient.auth.getUser(token);
    if (error || !data?.user?.id) {
      return {
        status: 401,
        error: 'Your session has expired. Please sign in again.',
      };
    }

    const userClient = userClientFactory(token);
    if (!userClient) {
      return {
        status: 503,
        error: 'Database service is temporarily unavailable.',
      };
    }

    return { userId: String(data.user.id), userClient };
  }

  // GET /api/ai/conversations — List only the authenticated customer's saved conversations (RLS-enforced)
  app.get('/api/ai/conversations', async (req: Request, res: Response) => {
    try {
      const auth = await authenticateCustomer(req);
      if (!auth.userId || !auth.userClient) {
        return res.status(auth.status || 401).json({
          success: false,
          conversations: [],
          error: auth.error,
        });
      }

      const { data, error } = await auth.userClient
        .from('ai_conversations')
        .select('id, title, messages, created_at, updated_at')
        .eq('user_id', auth.userId)
        .order('updated_at', { ascending: false })
        .limit(30);

      if (error) {
        if (isMissingTableError(error)) {
          return res.status(503).json({
            success: false,
            migrationRequired: true,
            code: 'AI_CONVERSATIONS_TABLE_MISSING',
            conversations: [],
            error:
              'Saved conversation storage is not yet initialized in Supabase. Apply supabase/ai_conversations_migration.sql in your Supabase SQL Editor.',
          });
        }
        return res.status(400).json({
          success: false,
          conversations: [],
          error: error.message || 'Could not load saved conversations.',
        });
      }

      return res.json({
        success: true,
        conversations: Array.isArray(data)
          ? data.map((row: any) => ({
              id: String(row.id),
              title: String(row.title || 'Shopcart AI Chat'),
              messages: Array.isArray(row.messages) ? row.messages : [],
              createdAt: row.created_at,
              updatedAt: row.updated_at,
            }))
          : [],
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        conversations: [],
        error: err?.message || 'Failed to load saved conversations.',
      });
    }
  });

  // POST /api/ai/conversations — Save or update a conversation ONLY with explicit user consent (RLS-enforced)
  app.post('/api/ai/conversations', async (req: Request, res: Response) => {
    try {
      const ip = getClientIp(req);
      const limitCheck = checkAiRateLimit(`conv-save:${ip}`, 30);
      if (!limitCheck.allowed) {
        return res.status(429).json({
          success: false,
          error: `Too many save requests. Please wait ${limitCheck.retryAfterSec}s.`,
        });
      }

      const auth = await authenticateCustomer(req);
      if (!auth.userId || !auth.userClient) {
        return res.status(auth.status || 401).json({
          success: false,
          error: auth.error,
        });
      }

      const body = req.body || {};
      if (body.consentGiven !== true) {
        return res.status(400).json({
          success: false,
          code: 'CONSENT_REQUIRED',
          error: 'Explicit consent is required before saving a conversation.',
        });
      }

      const messages = sanitizeSavedMessages(body.messages);
      if (messages.length === 0) {
        return res.status(400).json({
          success: false,
          error: 'Cannot save an empty conversation.',
        });
      }

      const title = sanitizeConversationTitle(body.title, messages as Array<{ role: string; text: string }>);
      const rawId = typeof body.conversationId === 'string' ? body.conversationId.trim() : '';
      const nowIso = new Date().toISOString();

      if (rawId) {
        if (!UUID_REGEX.test(rawId)) {
          return res.status(400).json({
            success: false,
            error: 'Invalid conversation ID format.',
          });
        }

        const { data, error } = await auth.userClient
          .from('ai_conversations')
          .update({
            title,
            messages,
            consent_given: true,
            updated_at: nowIso,
          })
          .eq('id', rawId)
          .eq('user_id', auth.userId)
          .select('id, title, messages, created_at, updated_at')
          .maybeSingle();

        if (error) {
          if (isMissingTableError(error)) {
            return res.status(503).json({
              success: false,
              migrationRequired: true,
              code: 'AI_CONVERSATIONS_TABLE_MISSING',
              error:
                'Saved conversation storage is not yet initialized in Supabase. Apply supabase/ai_conversations_migration.sql in your Supabase SQL Editor.',
            });
          }
          return res.status(400).json({
            success: false,
            error: error.message || 'Could not update saved conversation.',
          });
        }

        if (data) {
          return res.json({
            success: true,
            conversation: {
              id: String(data.id),
              title: String(data.title || title),
              messages: Array.isArray(data.messages) ? data.messages : messages,
              createdAt: data.created_at,
              updatedAt: data.updated_at,
            },
          });
        }
      }

      // Insert a new private conversation owned strictly by auth.userId
      const { data, error } = await auth.userClient
        .from('ai_conversations')
        .insert({
          user_id: auth.userId,
          title,
          messages,
          consent_given: true,
          updated_at: nowIso,
        })
        .select('id, title, messages, created_at, updated_at')
        .single();

      if (error) {
        if (isMissingTableError(error)) {
          return res.status(503).json({
            success: false,
            migrationRequired: true,
            code: 'AI_CONVERSATIONS_TABLE_MISSING',
            error:
              'Saved conversation storage is not yet initialized in Supabase. Apply supabase/ai_conversations_migration.sql in your Supabase SQL Editor.',
          });
        }
        return res.status(400).json({
          success: false,
          error: error.message || 'Could not save conversation.',
        });
      }

      return res.status(201).json({
        success: true,
        conversation: {
          id: String(data.id),
          title: String(data.title || title),
          messages: Array.isArray(data.messages) ? data.messages : messages,
          createdAt: data.created_at,
          updatedAt: data.updated_at,
        },
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Failed to save conversation.',
      });
    }
  });

  // DELETE /api/ai/conversations/:id — Delete a single saved conversation owned by the signed-in user
  app.delete('/api/ai/conversations/:id', async (req: Request, res: Response) => {
    try {
      const auth = await authenticateCustomer(req);
      if (!auth.userId || !auth.userClient) {
        return res.status(auth.status || 401).json({
          success: false,
          error: auth.error,
        });
      }

      const conversationId = String(req.params.id || '').trim();
      if (!UUID_REGEX.test(conversationId)) {
        return res.status(400).json({
          success: false,
          error: 'Invalid conversation ID.',
        });
      }

      const { error } = await auth.userClient
        .from('ai_conversations')
        .delete()
        .eq('id', conversationId)
        .eq('user_id', auth.userId);

      if (error) {
        if (isMissingTableError(error)) {
          return res.status(503).json({
            success: false,
            migrationRequired: true,
            code: 'AI_CONVERSATIONS_TABLE_MISSING',
            error: 'Saved conversation storage is not yet initialized in Supabase.',
          });
        }
        return res.status(400).json({
          success: false,
          error: error.message || 'Could not delete conversation.',
        });
      }

      return res.json({ success: true, id: conversationId });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Failed to delete conversation.',
      });
    }
  });

  // DELETE /api/ai/conversations — Delete all saved conversations for the signed-in user
  app.delete('/api/ai/conversations', async (req: Request, res: Response) => {
    try {
      const auth = await authenticateCustomer(req);
      if (!auth.userId || !auth.userClient) {
        return res.status(auth.status || 401).json({
          success: false,
          error: auth.error,
        });
      }

      const { error } = await auth.userClient
        .from('ai_conversations')
        .delete()
        .eq('user_id', auth.userId);

      if (error) {
        if (isMissingTableError(error)) {
          return res.status(503).json({
            success: false,
            migrationRequired: true,
            code: 'AI_CONVERSATIONS_TABLE_MISSING',
            error: 'Saved conversation storage is not yet initialized in Supabase.',
          });
        }
        return res.status(400).json({
          success: false,
          error: error.message || 'Could not delete saved conversations.',
        });
      }

      return res.json({ success: true });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Failed to delete saved conversations.',
      });
    }
  });
}
