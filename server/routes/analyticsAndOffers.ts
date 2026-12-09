import express, { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  getAiProvidersStatus,
  RoutedAiFailure,
  runRoutedAiChat,
} from '../lib/aiProviderRouter.js';

export type AnalyticsEventType =
  | 'product_view'
  | 'digital_view'
  | 'category_view'
  | 'search_query'
  | 'reel_view'
  | 'page_view'
  | 'whatsapp_click';

const ALLOWED_EVENT_TYPES = new Set<AnalyticsEventType>([
  'product_view',
  'digital_view',
  'category_view',
  'search_query',
  'reel_view',
  'page_view',
  'whatsapp_click',
]);

interface StoredAnalyticsEvent {
  id: string;
  eventType: AnalyticsEventType;
  entityId: string | null;
  entityLabel: string | null;
  category: string | null;
  searchQuery: string | null;
  page: string | null;
  createdAt: string;
}

export interface PromotionalOfferRecord {
  id: string;
  title: string;
  subtitle: string;
  category: string | null;
  productIds: string[];
  ctaLabel: string;
  displayOrder: number;
  isActive: boolean;
  startsAt: string | null;
  endsAt: string | null;
  createdAt: string;
  updatedAt: string;
}

const ANALYTICS_DISK_FILE = path.join(process.cwd(), 'data', 'analytics_events.json');
const OFFERS_DISK_FILE = path.join(process.cwd(), 'data', 'promotional_offers.json');

const isServerlessRuntime = Boolean(
  process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.NOW_REGION
);

let memoryEventsCache: StoredAnalyticsEvent[] | null = null;
let memoryOffersCache: PromotionalOfferRecord[] | null = null;

const DEFAULT_OFFERS: PromotionalOfferRecord[] = [
  {
    id: 'offer-verified-deals',
    title: 'Verified Catalog Savings',
    subtitle: 'Curated products with active markdowns directly from the Shopcart catalog.',
    category: null,
    productIds: [],
    ctaLabel: 'Explore Active Deals',
    displayOrder: 1,
    isActive: true,
    startsAt: null,
    endsAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
];

function isMissingTableError(error: any): boolean {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('relation') ||
    msg.includes('does not exist') ||
    msg.includes('schema cache')
  );
}

function readDiskEvents(): StoredAnalyticsEvent[] {
  if (memoryEventsCache) return memoryEventsCache;
  try {
    if (fs.existsSync(ANALYTICS_DISK_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(ANALYTICS_DISK_FILE, 'utf8'));
      if (Array.isArray(parsed)) {
        memoryEventsCache = parsed;
        return parsed;
      }
    }
  } catch {
    // ignore
  }
  memoryEventsCache = [];
  return [];
}

function appendDiskEvent(evt: StoredAnalyticsEvent): void {
  const current = readDiskEvents();
  // Cap local retention at 5,000 most recent aggregate events
  const next = [...current.slice(-4999), evt];
  memoryEventsCache = next;
  if (isServerlessRuntime) return;
  try {
    const dir = path.dirname(ANALYTICS_DISK_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(ANALYTICS_DISK_FILE, JSON.stringify(next), 'utf8');
  } catch {
    // ignore disk errors
  }
}

function readDiskOffers(): PromotionalOfferRecord[] {
  if (memoryOffersCache) return memoryOffersCache;
  try {
    if (fs.existsSync(OFFERS_DISK_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(OFFERS_DISK_FILE, 'utf8'));
      if (Array.isArray(parsed)) {
        memoryOffersCache = parsed;
        return parsed;
      }
    }
  } catch {
    // ignore
  }
  const seeded = DEFAULT_OFFERS.map((o) => ({ ...o, productIds: [...o.productIds] }));
  memoryOffersCache = seeded;
  writeDiskOffers(seeded);
  return seeded;
}

function writeDiskOffers(items: PromotionalOfferRecord[]): void {
  const sorted = [...items].sort((a, b) => a.displayOrder - b.displayOrder);
  memoryOffersCache = sorted;
  if (isServerlessRuntime) return;
  try {
    const dir = path.dirname(OFFERS_DISK_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(OFFERS_DISK_FILE, JSON.stringify(sorted, null, 2), 'utf8');
  } catch {
    // ignore
  }
}

function mapDbOffer(row: any): PromotionalOfferRecord {
  return {
    id: String(row.id),
    title: String(row.title || ''),
    subtitle: String(row.subtitle || ''),
    category: row.category ? String(row.category) : null,
    productIds: Array.isArray(row.product_ids) ? row.product_ids.map(String) : [],
    ctaLabel: String(row.cta_label || 'Explore Collection'),
    displayOrder: Number.isFinite(Number(row.display_order)) ? Number(row.display_order) : 0,
    isActive: row.is_active !== false,
    startsAt: row.starts_at || null,
    endsAt: row.ends_at || null,
    createdAt: row.created_at || new Date().toISOString(),
    updatedAt: row.updated_at || new Date().toISOString(),
  };
}

function computeRangeCutoffIso(range: string): string | null {
  const now = Date.now();
  if (range === '7d') return new Date(now - 7 * 86_400_000).toISOString();
  if (range === '30d') return new Date(now - 30 * 86_400_000).toISOString();
  if (range === '90d') return new Date(now - 90 * 86_400_000).toISOString();
  return null;
}

function aggregateAnalyticsEvents(events: StoredAnalyticsEvent[], range: string) {
  const cutoff = computeRangeCutoffIso(range);
  const filtered = cutoff ? events.filter((e) => e.createdAt >= cutoff) : events;

  const countsByType: Record<AnalyticsEventType, number> = {
    product_view: 0,
    digital_view: 0,
    category_view: 0,
    search_query: 0,
    reel_view: 0,
    page_view: 0,
    whatsapp_click: 0,
  };

  const dailyMap = new Map<string, { date: string; total: number; productViews: number; searches: number }>();
  const productMap = new Map<string, { id: string; label: string; category?: string; views: number }>();
  const digitalMap = new Map<string, { id: string; label: string; category?: string; views: number }>();
  const catMap = new Map<string, number>();
  const searchMap = new Map<string, number>();
  const pageMap = new Map<string, number>();

  for (const ev of filtered) {
    if (ALLOWED_EVENT_TYPES.has(ev.eventType)) {
      countsByType[ev.eventType] += 1;
    }

    const dayKey = String(ev.createdAt || '').slice(0, 10) || new Date().toISOString().slice(0, 10);
    const dayEntry = dailyMap.get(dayKey) || { date: dayKey, total: 0, productViews: 0, searches: 0 };
    dayEntry.total += 1;
    if (ev.eventType === 'product_view' || ev.eventType === 'digital_view') dayEntry.productViews += 1;
    if (ev.eventType === 'search_query') dayEntry.searches += 1;
    dailyMap.set(dayKey, dayEntry);

    if (ev.eventType === 'product_view' && ev.entityId) {
      const prev = productMap.get(ev.entityId) || {
        id: ev.entityId,
        label: ev.entityLabel || ev.entityId,
        category: ev.category || undefined,
        views: 0,
      };
      prev.views += 1;
      productMap.set(ev.entityId, prev);
    }

    if (ev.eventType === 'digital_view' && ev.entityId) {
      const prev = digitalMap.get(ev.entityId) || {
        id: ev.entityId,
        label: ev.entityLabel || ev.entityId,
        category: ev.category || undefined,
        views: 0,
      };
      prev.views += 1;
      digitalMap.set(ev.entityId, prev);
    }

    if ((ev.eventType === 'category_view' || ev.eventType === 'product_view') && ev.category) {
      const c = ev.category.trim();
      if (c && c.toLowerCase() !== 'all') {
        catMap.set(c, (catMap.get(c) || 0) + 1);
      }
    }

    if (ev.eventType === 'search_query' && ev.searchQuery) {
      const q = ev.searchQuery.trim().toLowerCase();
      if (q) searchMap.set(q, (searchMap.get(q) || 0) + 1);
    }

    if (ev.eventType === 'page_view' && ev.page) {
      const p = ev.page.trim();
      if (p) pageMap.set(p, (pageMap.get(p) || 0) + 1);
    }
  }

  return {
    range,
    totalEvents: filtered.length,
    countsByType,
    dailyTrend: Array.from(dailyMap.values())
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-14),
    topProducts: Array.from(productMap.values())
      .sort((a, b) => b.views - a.views)
      .slice(0, 8),
    topDigitalProducts: Array.from(digitalMap.values())
      .sort((a, b) => b.views - a.views)
      .slice(0, 8),
    topCategories: Array.from(catMap.entries())
      .map(([name, views]) => ({ name, views }))
      .sort((a, b) => b.views - a.views)
      .slice(0, 8),
    popularSearches: Array.from(searchMap.entries())
      .map(([query, count]) => ({ query, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10),
    topPages: Array.from(pageMap.entries())
      .map(([page, views]) => ({ page, views }))
      .sort((a, b) => b.views - a.views)
      .slice(0, 8),
    aiConfigured: getAiProvidersStatus().aiAvailable,
    disclaimer:
      'Tracks anonymous website engagement only (views, searches, reels, navigation, and WhatsApp clicks). Direct WhatsApp orders and actual sales revenue are NOT tracked here.',
  };
}

export function registerAnalyticsAndOffersRoutes(
  app: express.Express,
  deps: {
    supabaseAnon: SupabaseClient<any> | null;
    supabaseAdmin: SupabaseClient<any> | null;
  }
) {
  const { supabaseAnon, supabaseAdmin } = deps;

  async function loadAllEvents(
    db: SupabaseClient<any> | null
  ): Promise<{ events: StoredAnalyticsEvent[]; storageSource: 'supabase' | 'local' }> {
    if (db) {
      const { data, error } = await db
        .from('storefront_analytics_events')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(5000);
      if (!error && Array.isArray(data)) {
        return {
          events: data.map((row: any) => ({
            id: String(row.id),
            eventType: row.event_type as AnalyticsEventType,
            entityId: row.entity_id || null,
            entityLabel: row.entity_label || null,
            category: row.category || null,
            searchQuery: row.search_query || null,
            page: row.page || null,
            createdAt: row.created_at || new Date().toISOString(),
          })),
          storageSource: 'supabase',
        };
      }
      if (error && !isMissingTableError(error)) {
        console.warn('[analytics] Supabase read warning:', error.message);
      }
    }
    return { events: readDiskEvents(), storageSource: 'local' };
  }

  async function loadAllOffers(
    db: SupabaseClient<any> | null
  ): Promise<{ offers: PromotionalOfferRecord[]; storageSource: 'supabase' | 'local' }> {
    if (db) {
      const { data, error } = await db
        .from('promotional_offers')
        .select('*')
        .order('display_order', { ascending: true });
      if (!error && Array.isArray(data)) {
        return {
          offers: data.map(mapDbOffer),
          storageSource: 'supabase',
        };
      }
      if (error && !isMissingTableError(error)) {
        console.warn('[offers] Supabase read warning:', error.message);
      }
    }
    return { offers: readDiskOffers(), storageSource: 'local' };
  }

  // ---------------------------------------------------------------------------
  // PUBLIC: POST /api/analytics/event (Privacy-conscious non-PII event logging)
  // ---------------------------------------------------------------------------
  app.post('/api/analytics/event', async (req: Request, res: Response) => {
    try {
      const body = req.body || {};
      const eventType = String(body.eventType || '').trim() as AnalyticsEventType;
      if (!ALLOWED_EVENT_TYPES.has(eventType)) {
        return res.status(400).json({ success: false, error: 'Invalid eventType.' });
      }

      const entityId =
        typeof body.entityId === 'string' && body.entityId.trim()
          ? body.entityId.trim().slice(0, 120)
          : null;
      const entityLabel =
        typeof body.entityLabel === 'string' && body.entityLabel.trim()
          ? body.entityLabel.trim().slice(0, 140)
          : null;
      const category =
        typeof body.category === 'string' && body.category.trim()
          ? body.category.trim().slice(0, 80)
          : null;
      const searchQuery =
        typeof body.searchQuery === 'string' && body.searchQuery.trim()
          ? body.searchQuery.trim().slice(0, 120)
          : null;
      const page =
        typeof body.page === 'string' && body.page.trim() ? body.page.trim().slice(0, 60) : null;

      const now = new Date().toISOString();
      const db = supabaseAdmin || supabaseAnon;

      if (db) {
        const { error } = await db.from('storefront_analytics_events').insert({
          event_type: eventType,
          entity_id: entityId,
          entity_label: entityLabel,
          category,
          search_query: searchQuery,
          page,
          created_at: now,
        });
        if (!error) {
          return res.status(201).json({ success: true, storageSource: 'supabase' });
        }
        if (!isMissingTableError(error)) {
          console.warn('[analytics] Supabase insert warning:', error.message);
        }
      }

      appendDiskEvent({
        id: `evt-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
        eventType,
        entityId,
        entityLabel,
        category,
        searchQuery,
        page,
        createdAt: now,
      });

      return res.status(201).json({ success: true, storageSource: 'local' });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Event log failed.' });
    }
  });

  // ---------------------------------------------------------------------------
  // ADMIN: GET /api/admin/analytics/summary
  // ---------------------------------------------------------------------------
  app.get('/api/admin/analytics/summary', async (req: Request, res: Response) => {
    try {
      const db = (req as any).adminSupabase || supabaseAdmin || supabaseAnon;
      const range = ['7d', '30d', '90d', 'all'].includes(String(req.query.range || ''))
        ? String(req.query.range)
        : '30d';
      const { events, storageSource } = await loadAllEvents(db);
      const summary = aggregateAnalyticsEvents(events, range);
      return res.json({ ...summary, storageSource });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to compute analytics summary.' });
    }
  });

  // ---------------------------------------------------------------------------
  // ADMIN: POST /api/admin/analytics/insights (Optional AI insights grounded strictly in collected data)
  // ---------------------------------------------------------------------------
  app.post('/api/admin/analytics/insights', async (req: Request, res: Response) => {
    try {
      const db = (req as any).adminSupabase || supabaseAdmin || supabaseAnon;
      const range = ['7d', '30d', '90d', 'all'].includes(String(req.body?.range || ''))
        ? String(req.body.range)
        : '30d';

      const { events } = await loadAllEvents(db);
      const summary = aggregateAnalyticsEvents(events, range);

      if (summary.totalEvents === 0) {
        return res.json({
          engine: 'rule-based',
          summary:
            'No website engagement events have been collected for this date range yet. Browse products, categories, search queries, and reels on the storefront to populate real engagement data.',
          insights: [
            'No fabricated metrics are displayed — insights unlock automatically once real visitor events are recorded.',
          ],
        });
      }

      const providerStatus = getAiProvidersStatus();
      let fallbackNotice =
        providerStatus.unavailableMessage ||
        'Rule-based summary generated directly from collected engagement events.';

      if (providerStatus.aiConfigured) {
        try {
          const aiResult = await runRoutedAiChat({
            endpointTag: 'admin-analytics-insights',
            jsonMode: true,
            maxTokens: 450,
            temperature: 0.2,
            messages: [
              {
                role: 'system',
                content:
                  'You are an e-commerce engagement analyst for Shopcart India. ' +
                  'STRICT INTEGRITY RULE: Base every statement strictly on the provided engagement numbers. ' +
                  'Shopcart uses direct WhatsApp ordering and does NOT track completed orders or sales revenue — NEVER mention or invent revenue, sales, conversion rates, or order counts. ' +
                  'Return valid JSON strictly matching: {"summary": string, "insights": string[]}.',
              },
              {
                role: 'user',
                content: `Analyze these REAL Shopcart website engagement metrics (${range}) and provide 3–5 concise, actionable merchandising insights:\n${JSON.stringify(
                  {
                    totalEvents: summary.totalEvents,
                    countsByType: summary.countsByType,
                    topProducts: summary.topProducts.slice(0, 5),
                    topDigitalProducts: summary.topDigitalProducts.slice(0, 5),
                    topCategories: summary.topCategories.slice(0, 5),
                    popularSearches: summary.popularSearches.slice(0, 6),
                  },
                  null,
                  2
                )}`,
              },
            ],
          });

          const cleanedJson = aiResult.text
            .replace(/^```(?:json)?\s*/i, '')
            .replace(/\s*```$/i, '')
            .trim();
          const parsed = JSON.parse(cleanedJson || '{}');
          return res.json({
            engine: aiResult.provider,
            provider: aiResult.provider,
            model: aiResult.model,
            fallbackUsed: aiResult.fallbackUsed,
            summary: String(parsed.summary || ''),
            insights: Array.isArray(parsed.insights) ? parsed.insights.map(String) : [],
          });
        } catch (err) {
          if (err instanceof RoutedAiFailure) {
            fallbackNotice = err.safeMessage;
          } else {
            console.info('[admin/analytics/insights] Switching to rule-based analytics summary.');
            fallbackNotice = 'AI providers are temporarily unavailable; generated rule-based summary.';
          }
        }
      }

      // Honest rule-based engagement summary
      const ruleInsights: string[] = [];
      if (summary.topProducts[0]) {
        ruleInsights.push(
          `Most viewed physical product: "${summary.topProducts[0].label}" (${summary.topProducts[0].views} views).`
        );
      }
      if (summary.topDigitalProducts[0]) {
        ruleInsights.push(
          `Most viewed digital product: "${summary.topDigitalProducts[0].label}" (${summary.topDigitalProducts[0].views} views).`
        );
      }
      if (summary.topCategories[0]) {
        ruleInsights.push(
          `Highest browsing interest category: ${summary.topCategories[0].name} (${summary.topCategories[0].views} views).`
        );
      }
      if (summary.popularSearches[0]) {
        ruleInsights.push(
          `Top search query: "${summary.popularSearches[0].query}" (${summary.popularSearches[0].count} searches).`
        );
      }
      if (summary.countsByType.whatsapp_click > 0) {
        ruleInsights.push(
          `${summary.countsByType.whatsapp_click} WhatsApp order intent click(s) recorded (note: actual completed orders are handled directly on WhatsApp).`
        );
      }

      return res.json({
        engine: 'rule-based',
        notice: fallbackNotice,
        summary: `Recorded ${summary.totalEvents} total engagement events in the selected period (${range}).`,
        insights:
          ruleInsights.length > 0
            ? ruleInsights
            : ['Continue gathering storefront visits to uncover top categories and search trends.'],
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to generate insights.' });
    }
  });

  // ---------------------------------------------------------------------------
  // PUBLIC: GET /api/offers (Active admin-approved promotional campaigns)
  // ---------------------------------------------------------------------------
  app.get('/api/offers', async (_req: Request, res: Response) => {
    try {
      const db = supabaseAdmin || supabaseAnon;
      const { offers, storageSource } = await loadAllOffers(db);
      const nowIso = new Date().toISOString();
      const active = offers.filter((o) => {
        if (!o.isActive) return false;
        if (o.startsAt && o.startsAt > nowIso) return false;
        if (o.endsAt && o.endsAt < nowIso) return false;
        return true;
      });
      return res.json({ offers: active, storageSource });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to load offers.' });
    }
  });

  // ---------------------------------------------------------------------------
  // ADMIN: GET / POST / PATCH / DELETE /api/admin/offers
  // ---------------------------------------------------------------------------
  app.get('/api/admin/offers', async (req: Request, res: Response) => {
    try {
      const db = (req as any).adminSupabase || supabaseAdmin || supabaseAnon;
      const { offers, storageSource } = await loadAllOffers(db);
      return res.json({ offers, storageSource });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to load admin offers.' });
    }
  });

  app.post('/api/admin/offers', async (req: Request, res: Response) => {
    try {
      const db = (req as any).adminSupabase || supabaseAdmin;
      const body = req.body || {};
      const title = typeof body.title === 'string' ? body.title.trim() : '';
      if (!title) return res.status(400).json({ error: 'Campaign title is required.' });

      const now = new Date().toISOString();
      const newId = `offer-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
      const productIds = Array.isArray(body.productIds)
        ? body.productIds.map(String).filter(Boolean)
        : [];
      const category =
        typeof body.category === 'string' && body.category.trim() ? body.category.trim() : null;
      const subtitle = typeof body.subtitle === 'string' ? body.subtitle.trim() : '';
      const ctaLabel =
        typeof body.ctaLabel === 'string' && body.ctaLabel.trim()
          ? body.ctaLabel.trim()
          : 'Explore Collection';
      const displayOrder = Number.isFinite(Number(body.displayOrder))
        ? Math.max(0, Math.floor(Number(body.displayOrder)))
        : 0;

      if (db) {
        const { data, error } = await db
          .from('promotional_offers')
          .insert({
            id: newId,
            title,
            subtitle,
            category,
            product_ids: productIds,
            cta_label: ctaLabel,
            display_order: displayOrder,
            is_active: body.isActive !== false,
            starts_at: body.startsAt || null,
            ends_at: body.endsAt || null,
            created_at: now,
            updated_at: now,
          })
          .select('*')
          .single();
        if (!error && data) {
          return res.status(201).json({ success: true, offer: mapDbOffer(data), storageSource: 'supabase' });
        }
        if (error && !isMissingTableError(error)) {
          return res.status(400).json({ error: error.message });
        }
      }

      const current = readDiskOffers();
      const record: PromotionalOfferRecord = {
        id: newId,
        title,
        subtitle,
        category,
        productIds,
        ctaLabel,
        displayOrder: displayOrder > 0 ? displayOrder : current.length + 1,
        isActive: body.isActive !== false,
        startsAt: body.startsAt || null,
        endsAt: body.endsAt || null,
        createdAt: now,
        updatedAt: now,
      };
      writeDiskOffers([...current, record]);
      return res.status(201).json({ success: true, offer: record, storageSource: 'local' });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to create campaign.' });
    }
  });

  app.patch('/api/admin/offers/:id', async (req: Request, res: Response) => {
    try {
      const db = (req as any).adminSupabase || supabaseAdmin;
      const offerId = String(req.params.id || '').trim();
      const body = req.body || {};
      const now = new Date().toISOString();

      if (db) {
        const updatePayload: Record<string, any> = { updated_at: now };
        if (body.title !== undefined) updatePayload.title = String(body.title).trim();
        if (body.subtitle !== undefined) updatePayload.subtitle = String(body.subtitle).trim();
        if (body.category !== undefined) {
          updatePayload.category =
            typeof body.category === 'string' && body.category.trim() ? body.category.trim() : null;
        }
        if (body.productIds !== undefined) {
          updatePayload.product_ids = Array.isArray(body.productIds)
            ? body.productIds.map(String).filter(Boolean)
            : [];
        }
        if (body.ctaLabel !== undefined) updatePayload.cta_label = String(body.ctaLabel).trim();
        if (body.displayOrder !== undefined) {
          updatePayload.display_order = Math.max(0, Math.floor(Number(body.displayOrder) || 0));
        }
        if (body.isActive !== undefined) updatePayload.is_active = Boolean(body.isActive);

        const { data, error } = await db
          .from('promotional_offers')
          .update(updatePayload)
          .eq('id', offerId)
          .select('*')
          .single();
        if (!error && data) {
          return res.json({ success: true, offer: mapDbOffer(data), storageSource: 'supabase' });
        }
        if (error && !isMissingTableError(error)) {
          return res.status(400).json({ error: error.message });
        }
      }

      const current = readDiskOffers();
      const idx = current.findIndex((o) => o.id === offerId);
      if (idx === -1) return res.status(404).json({ error: 'Offer campaign not found.' });
      const existing = current[idx];
      const updated: PromotionalOfferRecord = {
        ...existing,
        title: body.title !== undefined ? String(body.title).trim() || existing.title : existing.title,
        subtitle: body.subtitle !== undefined ? String(body.subtitle).trim() : existing.subtitle,
        category:
          body.category !== undefined
            ? typeof body.category === 'string' && body.category.trim()
              ? body.category.trim()
              : null
            : existing.category,
        productIds:
          body.productIds !== undefined && Array.isArray(body.productIds)
            ? body.productIds.map(String).filter(Boolean)
            : existing.productIds,
        ctaLabel:
          body.ctaLabel !== undefined
            ? String(body.ctaLabel).trim() || existing.ctaLabel
            : existing.ctaLabel,
        displayOrder:
          body.displayOrder !== undefined
            ? Math.max(0, Math.floor(Number(body.displayOrder) || 0))
            : existing.displayOrder,
        isActive: body.isActive !== undefined ? Boolean(body.isActive) : existing.isActive,
        updatedAt: now,
      };
      const next = [...current];
      next[idx] = updated;
      writeDiskOffers(next);
      return res.json({ success: true, offer: updated, storageSource: 'local' });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to update campaign.' });
    }
  });

  app.delete('/api/admin/offers/:id', async (req: Request, res: Response) => {
    try {
      const db = (req as any).adminSupabase || supabaseAdmin;
      const offerId = String(req.params.id || '').trim();
      if (db) {
        const { error } = await db.from('promotional_offers').delete().eq('id', offerId);
        if (!error) return res.json({ success: true, id: offerId, storageSource: 'supabase' });
        if (!isMissingTableError(error)) return res.status(400).json({ error: error.message });
      }
      const current = readDiskOffers();
      const filtered = current.filter((o) => o.id !== offerId);
      if (filtered.length === current.length) {
        return res.status(404).json({ error: 'Offer campaign not found.' });
      }
      writeDiskOffers(filtered);
      return res.json({ success: true, id: offerId, storageSource: 'local' });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to delete campaign.' });
    }
  });
}
