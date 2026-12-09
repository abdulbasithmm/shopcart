import express, { Request, Response } from 'express';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { createClient } from '@supabase/supabase-js';
import { GoogleGenAI } from '@google/genai';
import nodemailer from 'nodemailer';
import { registerDebugRoutes } from './routes/debug.js';
import { registerPromoRoutes } from './routes/promos.js';
import { registerDigitalRoutes } from './routes/digital.js';
import { registerStudioRoutes } from './routes/studio.js';
import { registerAiRoutes } from './routes/ai.js';
import { registerAiConversationRoutes } from './routes/aiConversations.js';
import { registerAnalyticsAndOffersRoutes } from './routes/analyticsAndOffers.js';
import {
  createUserSupabaseClientFromEnv,
  getServerSupabaseClients,
  verifySupabaseBearerHeader,
} from './adminAuth.js';

if (!process.env.VERCEL && !process.env.AWS_LAMBDA_FUNCTION_NAME) {
  dotenv.config();
}

const isServerlessRuntime = Boolean(
  process.env.VERCEL ||
  process.env.AWS_LAMBDA_FUNCTION_NAME ||
  process.env.NOW_REGION
);

// PayPal Configuration (historical sandbox legacy - retired)
const PAYPAL_CLIENT_ID = process.env.PAYPAL_CLIENT_ID || 'sb';
const PAYPAL_CLIENT_SECRET = process.env.PAYPAL_CLIENT_SECRET || '';
const PAYPAL_ENVIRONMENT = process.env.PAYPAL_ENVIRONMENT || 'sandbox';
void PAYPAL_CLIENT_ID;
void PAYPAL_CLIENT_SECRET;
void PAYPAL_ENVIRONMENT;

const UPLOADS_DIR = path.join(process.cwd(), 'public', 'uploads', 'screenshots');
const ORDERS_DISK_FILE = path.join(process.cwd(), 'data', 'orders.json');
const CONTACT_FILE = path.join(process.cwd(), 'data', 'contact_messages.json');

const SUPPORT_EMAIL = 'basithmm08@gmail.com';
const SUPPORT_PHONE = '+91 9496660968';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function canWriteLocalDisk(): boolean {
  if (isServerlessRuntime) return false;
  try {
    if (!fs.existsSync(UPLOADS_DIR)) {
      fs.mkdirSync(UPLOADS_DIR, { recursive: true });
    }
    return true;
  } catch {
    return false;
  }
}

// Supabase client initialization for server-side operations:
// - supabaseAnon uses ONLY the public anon key (safe for public queries & auth.getUser verification).
// - supabaseAdmin uses the private server-only SUPABASE_SERVICE_ROLE_KEY (never exposed to browser/VITE_*).
const initialServerSupabase = getServerSupabaseClients();
const supabaseUrl = initialServerSupabase.supabaseUrl;
const supabaseAnonKey = initialServerSupabase.supabaseAnonKey;
const supabaseServiceRoleKey = initialServerSupabase.supabaseServiceRoleKey;
const supabaseAnon = initialServerSupabase.supabaseAnon;
const supabaseAdmin = initialServerSupabase.supabaseAdmin;

function createUserSupabaseClient(accessToken: string) {
  return createUserSupabaseClientFromEnv(accessToken);
}

// Public alias strictly bound to anon client (never service_role)
const supabase = supabaseAnon;

// Server-side Gemini AI initialization (using official @google/genai SDK)
const geminiApiKey = process.env.GEMINI_API_KEY || '';
const ai = geminiApiKey
  ? new GoogleGenAI({
      apiKey: geminiApiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

// Configurable Merchant UPI Payment Settings (defaults)
let merchantPaymentSettings = {
  merchant_upi_id: 'shopcart.merchant@okaxis',
  merchant_name: 'Shopcart Online Store',
  merchant_upi_number: '+91 98765 43210',
  qr_image_url: '/assets/aistudio/qr_eeef5752.jpeg',
  enable_dynamic_qr: true,
  instructions: 'Scan the merchant QR code with Google Pay, PhonePe, Paytm, BHIM, or any UPI app. After paying, upload the screenshot and 12-digit UTR reference.',
  updated_at: new Date().toISOString(),
};

const serverOrdersStore = new Map<string, any>();
const recordedUtrMemory = new Set<string>();
const inFlightOrderNumbers = new Set<string>();
const inFlightUtrs = new Set<string>();

const SUPPORTED_WHATSAPP_METHODS = new Set(['whatsapp', 'whatsapp_order']);

const SUPPORTED_UPI_METHODS = new Set([
  'upi',
  'google_pay',
  'phonepe',
  'paytm',
  'bhim',
  'all_upi',
  'gpay_upi',
  'phonepe_upi',
  'paytm_upi',
  'bhim_upi',
  'other_upi',
]);

function roundCurrency(value: number): number {
  return Number((Math.round((Number(value) + Number.EPSILON) * 100) / 100).toFixed(2));
}

function normalizeUtrValue(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\s-]+/g, '').trim().toUpperCase();
}

export function safeJsonStringify(payload: unknown): string {
  const seen = new WeakSet<object>();
  try {
    return JSON.stringify(payload, (_key, val) => {
      if (typeof val === 'bigint') return val.toString();
      if (val instanceof Error) {
        return {
          name: val.name,
          message: val.message,
          code: (val as any).code,
        };
      }
      if (val && typeof val === 'object') {
        if (seen.has(val)) return '[Circular]';
        seen.add(val);
      }
      return val;
    });
  } catch (err: any) {
    return JSON.stringify({
      success: false,
      code: 'JSON_SERIALIZATION_ERROR',
      error: err?.message || 'Unable to serialize response object as JSON.',
    });
  }
}

export function buildJsonErrorPayload(err: any, fallbackCode = 'INTERNAL_API_ERROR') {
  const status =
    typeof err?.status === 'number' && err.status >= 400 && err.status <= 599
      ? err.status
      : typeof err?.statusCode === 'number' && err.statusCode >= 400 && err.statusCode <= 599
        ? err.statusCode
        : 500;
  const code =
    err?.code ||
    (err?.type === 'entity.parse.failed' ? 'INVALID_JSON_BODY' : fallbackCode);
  const message =
    typeof err?.message === 'string' && err.message.trim()
      ? err.message.trim()
      : typeof err === 'string' && err.trim()
        ? err.trim()
        : 'Internal API error.';
  return {
    status,
    payload: {
      success: false,
      code,
      error: message,
    },
  };
}

const serverAiAnalysisCache = new Map<string, { provider: string; analysis: any; createdAt: number }>();

function cacheServerAiAnalysis(key: string, value: { provider: string; analysis: any; createdAt: number }) {
  if (serverAiAnalysisCache.size >= 500) {
    const oldestKey = serverAiAnalysisCache.keys().next().value;
    if (oldestKey) serverAiAnalysisCache.delete(oldestKey);
  }
  serverAiAnalysisCache.set(key, value);
}

async function analyzePaymentScreenshotServer(params: {
  screenshotBase64: string;
  mimeType?: string;
  expectedAmount: number;
  expectedOrderNumber?: string;
  expectedMerchantUpi?: string;
}): Promise<{ provider: string; analysis: any }> {
  const rawInput = String(params.screenshotBase64 || '').trim();
  const dataUriMatch = rawInput.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,/i);
  const detectedMime = dataUriMatch?.[1]?.toLowerCase() || String(params.mimeType || 'image/jpeg').toLowerCase();
  const normalizedMime = detectedMime.includes('png')
    ? 'image/png'
    : detectedMime.includes('webp')
      ? 'image/webp'
      : 'image/jpeg';

  const cleanBase64 = rawInput.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/i, '').trim();
  const imageBuffer = Buffer.from(cleanBase64, 'base64');
  if (!cleanBase64 || imageBuffer.length === 0) {
    throw new Error('Invalid or empty screenshot image payload.');
  }

  const numExpectedAmount = roundCurrency(Number(params.expectedAmount) || 0);
  const cleanOrderNum = String(params.expectedOrderNumber || '').trim();
  const targetMerchant = String(
    params.expectedMerchantUpi || merchantPaymentSettings.merchant_upi_id || 'shopcart.merchant@okaxis'
  ).trim().toLowerCase();

  const imageSha256 = crypto.createHash('sha256').update(imageBuffer).digest('hex');
  const cacheKey = `${imageSha256}:${numExpectedAmount.toFixed(2)}:${cleanOrderNum}:${targetMerchant}`;
  const cached = serverAiAnalysisCache.get(cacheKey);
  if (cached) {
    return {
      provider: cached.provider,
      analysis: { ...cached.analysis },
    };
  }

  if (ai) {
    try {
      const promptText = `
You are an expert Senior Banking & UPI Payment Fraud Detection Specialist analyzing a customer-uploaded payment success screenshot for the e-commerce store "Shopcart".

Order Context:
- Expected Order Number: ${cleanOrderNum || 'N/A'}
- Expected Payable Amount: ₹${numExpectedAmount.toFixed(2)} INR
- Expected Merchant Payee / UPI ID: ${targetMerchant} (or Shopcart)

Analyze the image with utmost scrutiny:
1. Receipt Authenticity & Status: Is this an authentic payment success receipt from a recognized UPI application (e.g. Google Pay, PhonePe, Paytm, BHIM, Cred, Amazon Pay, Axis/HDFC/SBI/iMobile Bank app)? Does it show "Paid", "Payment Successful", "Transferred"? Or is it "Failed", "Pending", "Processing", an order preview, or not a payment screenshot at all?
2. Transaction Reference: Extract the 12-character alphanumeric UPI UTR / RRN (Bank Reference Number) or Transaction ID if present, otherwise empty string.
3. Amount: Extract the numerical amount paid in INR. Compare with expected ₹${numExpectedAmount.toFixed(2)}.
4. Payee / Merchant: Who was the recipient? Extract the payee name or UPI ID. Compare with ${targetMerchant} or Shopcart.
5. Timestamp: Extract date and time of payment.
6. Fraud & Manipulation Signals: Check for digital alterations, font mismatches, uneven pixel compression, blurry text around amounts, edited numbers, suspicious watermarks, fake receipt generator templates, or cropped status bars.
7. Decision & Confidence:
   - "recommended_action": Choose exactly one of: "DETAILS_MATCH" (genuine receipt, amount matches, payee matches, no signs of tampering), "REVIEW_REQUIRED" (slight amount mismatch, blurry screenshot, unconfirmed payee), "POSSIBLE_FRAUD" (edited receipt, failed payment claiming success, severe amount discrepancy, fake template).
   - "confidence_score": 0 to 100 integer.

Respond ONLY with a valid JSON object matching this exact structure:
{
  "screenshot_status": "valid_success" | "payment_failed" | "tampered" | "unclear" | "not_a_receipt",
  "extracted_utr": "12-character alphanumeric string or empty string",
  "extracted_amount": 123.45,
  "extracted_merchant": "extracted payee or UPI ID",
  "extracted_app": "Google Pay" | "PhonePe" | "Paytm" | "BHIM" | "Cred" | "Amazon Pay" | "Banking App" | "Unknown",
  "extracted_timestamp": "extracted date/time or empty",
  "amount_matches": true | false,
  "merchant_matches": true | false,
  "suspicious_indicators": ["list of specific suspicious signals or empty array if clean"],
  "confidence_score": 90,
  "recommended_action": "DETAILS_MATCH" | "REVIEW_REQUIRED" | "POSSIBLE_FRAUD",
  "ai_summary": "1-2 sentence concise summary of findings"
}
`;

      const imagePart = {
        inlineData: {
          mimeType: normalizedMime,
          data: cleanBase64,
        },
      };

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: { parts: [imagePart, { text: promptText }] },
        config: {
          responseMimeType: 'application/json',
        },
      });

      const rawText = (response.text || '').trim();
      let parsedResult: any = null;

      try {
        parsedResult = JSON.parse(rawText);
      } catch {
        const match = rawText.match(/\{[\s\S]*\}/);
        if (match) parsedResult = JSON.parse(match[0]);
      }

      if (parsedResult && typeof parsedResult === 'object') {
        const allowedStatuses = new Set(['valid_success', 'payment_failed', 'tampered', 'unclear', 'not_a_receipt']);
        const allowedActions = new Set(['DETAILS_MATCH', 'REVIEW_REQUIRED', 'POSSIBLE_FRAUD']);

        const normalizedExtractedUtr = normalizeUtrValue(parsedResult.extracted_utr);
        const validExtractedUtr = /^[0-9A-Z]{12}$/.test(normalizedExtractedUtr) ? normalizedExtractedUtr : '';
        const extractedAmount = Number(parsedResult.extracted_amount);
        const safeExtractedAmount = Number.isFinite(extractedAmount) && extractedAmount >= 0
          ? roundCurrency(extractedAmount)
          : 0;

        const suspiciousList = Array.isArray(parsedResult.suspicious_indicators)
          ? parsedResult.suspicious_indicators.map((s: any) => String(s || '').trim()).filter(Boolean)
          : [];

        let recommendedAction = allowedActions.has(String(parsedResult.recommended_action))
          ? String(parsedResult.recommended_action)
          : 'REVIEW_REQUIRED';

        let amountMatches = Boolean(parsedResult.amount_matches);
        if (numExpectedAmount > 0 && safeExtractedAmount > 0) {
          const diff = Math.abs(safeExtractedAmount - numExpectedAmount);
          if (diff > 0.5) {
            amountMatches = false;
            const mismatchMsg = `Paid amount (₹${safeExtractedAmount}) does not match expected order total (₹${numExpectedAmount})`;
            if (!suspiciousList.includes(mismatchMsg)) {
              suspiciousList.push(mismatchMsg);
            }
            if (recommendedAction === 'DETAILS_MATCH') {
              recommendedAction = 'REVIEW_REQUIRED';
            }
          } else {
            amountMatches = true;
          }
        } else if (numExpectedAmount > 0) {
          amountMatches = false;
          if (recommendedAction === 'DETAILS_MATCH') {
            recommendedAction = 'REVIEW_REQUIRED';
          }
        }

        const sanitizedAnalysis = {
          screenshot_status: allowedStatuses.has(String(parsedResult.screenshot_status))
            ? String(parsedResult.screenshot_status)
            : 'unclear',
          extracted_utr: validExtractedUtr,
          extracted_amount: safeExtractedAmount,
          extracted_merchant: String(parsedResult.extracted_merchant || '').slice(0, 120),
          extracted_app: String(parsedResult.extracted_app || 'Unknown').slice(0, 60),
          extracted_timestamp: String(parsedResult.extracted_timestamp || '').slice(0, 80),
          amount_matches: amountMatches,
          merchant_matches: Boolean(parsedResult.merchant_matches),
          suspicious_indicators: suspiciousList,
          confidence_score: Math.max(0, Math.min(100, Math.round(Number(parsedResult.confidence_score) || 0))),
          recommended_action: recommendedAction,
          ai_summary: String(parsedResult.ai_summary || 'Preliminary AI screening completed. Manual administrative verification required.').slice(0, 500),
          source: 'server_gemini',
          image_sha256: imageSha256,
          expected_amount: numExpectedAmount,
          analyzed_at: new Date().toISOString(),
        };

        const out = { provider: 'gemini-4-hydrogen', analysis: sanitizedAnalysis };
        cacheServerAiAnalysis(cacheKey, { ...out, createdAt: Date.now() });
        return out;
      }
    } catch (aiErr: any) {
      console.warn('Gemini screenshot analysis error, falling back to heuristic evaluation:', aiErr?.message);
    }
  }

  const bufferSize = imageBuffer.length;
  const isReasonableSize = bufferSize > 15000 && bufferSize < 15000000;
  const indicators = [
    'Automated OCR extraction unavailable; manual administrator bank-ledger and 12-character UTR verification required.',
  ];
  if (!isReasonableSize) {
    indicators.push('Image resolution or file size appears unusually low for an authentic mobile UPI receipt.');
  }

  const fallbackAnalysis = {
    screenshot_status: 'unclear',
    extracted_utr: '',
    extracted_amount: 0,
    extracted_merchant: '',
    extracted_app: 'Unknown',
    extracted_timestamp: '',
    amount_matches: false,
    merchant_matches: false,
    suspicious_indicators: indicators,
    confidence_score: isReasonableSize ? 45 : 20,
    recommended_action: 'REVIEW_REQUIRED',
    ai_summary: isReasonableSize
      ? `Receipt image uploaded (${(bufferSize / 1024).toFixed(0)} KB). Automated OCR unavailable; payment remains pending manual administrative verification.`
      : 'Receipt image appears unclear or unusually small. Manual administrative verification required.',
    source: 'server_heuristic_advisory',
    image_sha256: imageSha256,
    expected_amount: numExpectedAmount,
    analyzed_at: new Date().toISOString(),
  };

  const out = {
    provider: ai ? 'heuristic_fallback' : 'local_heuristic_advisory',
    analysis: fallbackAnalysis,
  };
  cacheServerAiAnalysis(cacheKey, { ...out, createdAt: Date.now() });
  return out;
}

function loadOrdersFromDisk() {
  if (isServerlessRuntime) return;
  try {
    if (fs.existsSync(ORDERS_DISK_FILE)) {
      const raw = fs.readFileSync(ORDERS_DISK_FILE, 'utf-8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        parsed.forEach((ord: any) => {
          if (ord.order_number) serverOrdersStore.set(ord.order_number, ord);
        });
      }
    }
  } catch (err) {
    console.warn('Could not read orders from disk:', err);
  }
}

function saveOrdersToDisk() {
  if (isServerlessRuntime) return;
  try {
    fs.mkdirSync(path.dirname(ORDERS_DISK_FILE), { recursive: true });
    const list = Array.from(serverOrdersStore.values());
    fs.writeFileSync(ORDERS_DISK_FILE, JSON.stringify(list, null, 2), 'utf-8');
  } catch (err) {
    console.warn('Could not write orders to disk:', err);
  }
}

function loadContactMessages(): any[] {
  if (isServerlessRuntime) return [];
  try {
    if (!fs.existsSync(path.dirname(CONTACT_FILE))) {
      fs.mkdirSync(path.dirname(CONTACT_FILE), { recursive: true });
    }
    if (fs.existsSync(CONTACT_FILE)) {
      const raw = fs.readFileSync(CONTACT_FILE, 'utf-8');
      return JSON.parse(raw);
    }
  } catch (err) {
    console.warn('Error reading contact messages file:', err);
  }
  return [];
}

function saveContactMessage(msg: any) {
  if (isServerlessRuntime) return;
  try {
    const list = loadContactMessages();
    list.unshift(msg);
    if (!fs.existsSync(path.dirname(CONTACT_FILE))) {
      fs.mkdirSync(path.dirname(CONTACT_FILE), { recursive: true });
    }
    fs.writeFileSync(CONTACT_FILE, JSON.stringify(list, null, 2), 'utf-8');
  } catch (err) {
    console.warn('Error saving contact message:', err);
  }
}

loadOrdersFromDisk();

function createInitialShipmentMilestones(
  orderDate: Date = new Date(),
  isVerified: boolean = false,
  paymentMethod: string = 'whatsapp'
) {
  const isWhatsapp = SUPPORTED_WHATSAPP_METHODS.has(String(paymentMethod || '').trim().toLowerCase());
  const milestones = [
    {
      id: `milestone-placed-${Date.now()}`,
      status: 'order_placed',
      title: isWhatsapp ? 'Pending Confirmation (WhatsApp Order)' : 'Order Placed & Awaiting Verification',
      description: isWhatsapp
        ? 'Order placed via WhatsApp Checkout. Awaiting store confirmation & payment instructions.'
        : 'Customer submitted UPI payment reference. Awaiting manual admin confirmation.',
      location: 'Shopcart Fulfillment Center',
      timestamp: orderDate.toISOString(),
    },
  ];

  if (isVerified) {
    const verifiedTime = new Date(orderDate.getTime() + 5 * 60 * 1000);
    milestones.push({
      id: `milestone-conf-${Date.now() + 1}`,
      status: 'confirmed',
      title: 'Payment Confirmed',
      description: 'Payment confirmed by store administrator. Order approved for packing.',
      location: 'Shopcart Accounts & Audit',
      timestamp: verifiedTime.toISOString(),
    });
  }

  return milestones;
}

export interface ApiAppDeps {
  supabaseAdmin?: any;
  supabaseAnon?: any;
  createUserSupabaseClient?: (accessToken: string) => any;
}

// Idempotently ensure an authenticated Supabase Auth user has a matching public.profiles row.
// NEVER grants admin privileges automatically; always creates with role = 'customer' and preserves existing roles.
async function ensureCustomerProfileRow(
  dbClient: any,
  authUser: any,
  extra?: { fullName?: string; phone?: string; avatarUrl?: string }
): Promise<{ profile: any | null; error: any | null }> {
  if (!dbClient || !authUser?.id) {
    return { profile: null, error: { message: 'Missing database client or authenticated user.' } };
  }

  const userId = String(authUser.id);
  const safeEmail = String(authUser.email || '').trim();
  const metaFullName = String(
    extra?.fullName ||
      authUser.user_metadata?.full_name ||
      authUser.user_metadata?.name ||
      ''
  ).trim();
  const resolvedFullName = metaFullName || (safeEmail ? safeEmail.split('@')[0] : 'Customer');
  const resolvedPhone = String(extra?.phone || authUser.phone || authUser.user_metadata?.phone || '').trim();
  const resolvedAvatar = String(
    extra?.avatarUrl ||
      authUser.user_metadata?.avatar_url ||
      authUser.user_metadata?.picture ||
      ''
  ).trim();

  const fullProfileCols =
    'id, email, full_name, phone, role, avatar_url, shipping_address, saved_addresses, created_at, updated_at';
  const baseProfileCols =
    'id, email, full_name, phone, role, avatar_url, shipping_address, created_at, updated_at';

  let { data: existing, error: fetchErr } = await dbClient
    .from('profiles')
    .select(fullProfileCols)
    .eq('id', userId)
    .maybeSingle();

  if (fetchErr && /saved_addresses/i.test(fetchErr.message || '')) {
    const retry = await dbClient
      .from('profiles')
      .select(baseProfileCols)
      .eq('id', userId)
      .maybeSingle();
    existing = retry.data;
    fetchErr = retry.error;
  }

  if (fetchErr) {
    return { profile: null, error: fetchErr };
  }

  if (existing) {
    // Only fill in missing non-privileged fields; NEVER touch existing.role
    const updates: Record<string, any> = {};
    if (safeEmail && (!existing.email || existing.email !== safeEmail)) {
      updates.email = safeEmail;
    }
    if (!existing.full_name && resolvedFullName) {
      updates.full_name = resolvedFullName;
    }
    if (!existing.phone && resolvedPhone) {
      updates.phone = resolvedPhone;
    }
    if (!existing.avatar_url && resolvedAvatar) {
      updates.avatar_url = resolvedAvatar;
    }

    if (Object.keys(updates).length > 0) {
      updates.updated_at = new Date().toISOString();
      let updRes = await dbClient
        .from('profiles')
        .update(updates)
        .eq('id', userId)
        .select(fullProfileCols)
        .maybeSingle();
      if (updRes.error && /saved_addresses/i.test(updRes.error.message || '')) {
        updRes = await dbClient
          .from('profiles')
          .update(updates)
          .eq('id', userId)
          .select(baseProfileCols)
          .maybeSingle();
      }
      if (!updRes.error && updRes.data) {
        return { profile: updRes.data, error: null };
      }
    }
    return { profile: existing, error: null };
  }

  const newProfileRow: Record<string, any> = {
    id: userId,
    email: safeEmail,
    full_name: resolvedFullName,
    role: 'customer', // Strictly customer — never auto-promote to admin
  };
  if (resolvedPhone) newProfileRow.phone = resolvedPhone;
  if (resolvedAvatar) newProfileRow.avatar_url = resolvedAvatar;

  let insertRes = await dbClient
    .from('profiles')
    .upsert(newProfileRow, { onConflict: 'id', ignoreDuplicates: true })
    .select(fullProfileCols)
    .maybeSingle();

  if (insertRes.error && /saved_addresses/i.test(insertRes.error.message || '')) {
    insertRes = await dbClient
      .from('profiles')
      .upsert(newProfileRow, { onConflict: 'id', ignoreDuplicates: true })
      .select(baseProfileCols)
      .maybeSingle();
  }

  if (insertRes.error) {
    return { profile: null, error: insertRes.error };
  }

  if (insertRes.data) {
    return { profile: insertRes.data, error: null };
  }

  // If ignoreDuplicates skipped returning a row due to concurrent creation, re-read it
  let refetchRes = await dbClient
    .from('profiles')
    .select(fullProfileCols)
    .eq('id', userId)
    .maybeSingle();
  if (refetchRes.error && /saved_addresses/i.test(refetchRes.error.message || '')) {
    refetchRes = await dbClient
      .from('profiles')
      .select(baseProfileCols)
      .eq('id', userId)
      .maybeSingle();
  }

  return { profile: refetchRes.data || null, error: refetchRes.error || null };
}

// Verify a Supabase JWT Bearer token server-side and fetch the authoritative public.profiles row
export async function verifySupabaseBearerToken(
  req: Request,
  deps?: ApiAppDeps
): Promise<{
  user: any | null;
  profile: { id: string; email: string; full_name?: string | null; role: string } | null;
  token: string | null;
  userClient: any | null;
  effectiveAdminClient?: any | null;
  verificationSource?: 'service_role' | 'user_rls';
  errorStatus?: number;
  errorCode?: string;
  errorMessage?: string;
}> {
  return verifySupabaseBearerHeader(req.headers.authorization, deps);
}

// Strict Admin API Guard factory: rejects unauthenticated (401) and non-admin (403) callers.
function createRequireAdminAuth(deps?: ApiAppDeps) {
  const activeAdmin = deps && 'supabaseAdmin' in deps ? deps.supabaseAdmin : supabaseAdmin;
  return async function requireAdminAuth(req: Request, res: Response, next: express.NextFunction) {
    if (req.method === 'OPTIONS') return next();

    try {
      const verification = await verifySupabaseBearerToken(req, deps);
      if (verification.errorStatus) {
        return res.status(verification.errorStatus).json({
          authorized: false,
          code: verification.errorCode || 'VERIFICATION_FAILED',
          error: verification.errorMessage,
        });
      }

      const normalizedRole = String(verification.profile?.role || '').trim().toLowerCase();
      if (normalizedRole !== 'admin') {
        return res.status(403).json({
          authorized: false,
          code: 'ADMIN_ROLE_REQUIRED',
          role: normalizedRole || 'customer',
          error: 'Forbidden: Only authenticated administrator accounts may access administrative endpoints.',
        });
      }

      (req as any).adminUser = verification.user;
      (req as any).adminProfile = verification.profile;
      (req as any).adminToken = verification.token;
      (req as any).adminVerificationSource = verification.verificationSource || 'user_rls';
      (req as any).adminSupabase =
        verification.effectiveAdminClient || activeAdmin || verification.userClient;
      return next();
    } catch (err: any) {
      console.error('[REQUIRE_ADMIN_AUTH] Unhandled error in admin guard:', {
        path: req.originalUrl || req.url,
        message: err?.message || 'Unknown error',
      });
      if (!res.headersSent) {
        return res.status(500).json({
          authorized: false,
          code: 'ADMIN_GUARD_ERROR',
          error: 'Internal server error while verifying administrative clearance.',
        });
      }
      return undefined;
    }
  };
}

function mapAdminDbError(err: any, fallbackMessage: string, hasAdminClient = Boolean(supabaseAdmin)): { status: number; message: string } {
  const code = String(err?.code || '');
  const msg = String(err?.message || fallbackMessage);
  if (!hasAdminClient && (code === '42501' || /permission denied/i.test(msg))) {
    return {
      status: 500,
      message: 'Server configuration required for privileged administrative updates.',
    };
  }
  return {
    status: 400,
    message: msg || fallbackMessage,
  };
}

async function resolveTargetOrderRow(
  adminDb: any,
  opts: { orderId?: unknown; orderNumber?: unknown; selectColumns?: string }
): Promise<{ row: any | null; error: any | null }> {
  const rawOrderId = typeof opts.orderId === 'string' ? opts.orderId.trim() : '';
  const rawOrderNum = typeof opts.orderNumber === 'string' ? opts.orderNumber.trim() : '';
  const cols = opts.selectColumns || 'id, order_number, status, payment_status, shipment_updates, status_history';

  const runLookup = async (columns: string) => {
    if (rawOrderId && UUID_REGEX.test(rawOrderId)) {
      return adminDb.from('orders').select(columns).eq('id', rawOrderId).maybeSingle();
    }
    const orderNumCandidate = rawOrderNum || rawOrderId;
    if (orderNumCandidate) {
      return adminDb.from('orders').select(columns).eq('order_number', orderNumCandidate).maybeSingle();
    }
    return { data: null, error: null };
  };

  let res = await runLookup(cols);
  if (res.error && cols !== 'id, order_number, status, payment_status') {
    res = await runLookup('id, order_number, status, payment_status');
  }
  return { row: res.data || null, error: res.error || null };
}

export function createApiApp(deps?: ApiAppDeps): express.Express {
  const app = express();
  const activeSupabaseAdmin = deps && 'supabaseAdmin' in deps ? deps.supabaseAdmin : supabaseAdmin;
  const activeSupabaseAnon = deps && 'supabaseAnon' in deps ? deps.supabaseAnon : supabaseAnon;
  const activeCreateUserClient = deps?.createUserSupabaseClient || createUserSupabaseClient;
  const verifyBearer = (req: Request) => verifySupabaseBearerToken(req, deps);
  const requireAdmin = createRequireAdminAuth(deps);

  // Strict JSON guard + optional debug diagnostics for POST /api/orders/create
  // Guarantees application/json output regardless of success or error state.
  app.use(function orderCreateStrictJsonGuard(req: any, res: Response, next: express.NextFunction) {
    const cleanPath =
      String(req.path || req.originalUrl || req.url || '')
        .split('?')[0]
        .replace(/\/+$/, '') || '/';
    const isOrderCreate = req.method === 'POST' && cleanPath === '/api/orders/create';

    if (isOrderCreate) {
      const startedAt = Date.now();
      let finalResponseObject: unknown = undefined;
      let handledViaSend = false;

      const forceJsonHeader = () => {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
      };

      const sanitizeRequestHeaders = () => {
        const sanitized: Record<string, any> = {};
        for (const [k, v] of Object.entries(req.headers || {})) {
          const lower = k.toLowerCase();
          sanitized[k] =
            lower === 'authorization' || lower === 'cookie' || lower === 'x-api-key'
              ? '[REDACTED]'
              : v;
        }
        return sanitized;
      };

      forceJsonHeader();

      const originalSetHeader = res.setHeader.bind(res);
      (res as any).setHeader = (name: string, value: number | string | readonly string[]) => {
        if (String(name).toLowerCase() === 'content-type') {
          return originalSetHeader('Content-Type', 'application/json; charset=utf-8');
        }
        return originalSetHeader(name, value as any);
      };

      const originalWriteHead = res.writeHead.bind(res);
      (res as any).writeHead = (statusCode: number, ...rest: any[]) => {
        forceJsonHeader();
        if (rest.length > 0) {
          const maybeHeaders = typeof rest[0] === 'string' ? rest[1] : rest[0];
          if (maybeHeaders && typeof maybeHeaders === 'object') {
            for (const key of Object.keys(maybeHeaders)) {
              if (key.toLowerCase() === 'content-type') {
                delete maybeHeaders[key];
              }
            }
            maybeHeaders['Content-Type'] = 'application/json; charset=utf-8';
          }
        }
        return originalWriteHead(statusCode, ...(rest as [any]));
      };

      const originalJson = res.json.bind(res);
      (res as any).json = (body: any) => {
        forceJsonHeader();
        finalResponseObject = body;
        handledViaSend = true;
        try {
          return originalJson(body);
        } catch (serErr: any) {
          const errPayload = {
            success: false,
            code: 'RESPONSE_SERIALIZATION_ERROR',
            error: serErr?.message || 'Failed to serialize order response as JSON.',
          };
          finalResponseObject = errPayload;
          res.statusCode = 500;
          return originalSend(safeJsonStringify(errPayload));
        }
      };

      const originalSend = res.send.bind(res);
      (res as any).send = (body?: any) => {
        forceJsonHeader();
        handledViaSend = true;

        if (body !== null && typeof body === 'object' && !Buffer.isBuffer(body)) {
          finalResponseObject = body;
          return originalSend(safeJsonStringify(body));
        }

        if (typeof body === 'string' || Buffer.isBuffer(body)) {
          const text = Buffer.isBuffer(body) ? body.toString('utf8') : body;
          const trimmed = text.trim();
          let parsedJson: unknown = undefined;
          let isValidJson = false;
          if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
            try {
              parsedJson = JSON.parse(trimmed);
              isValidJson = true;
            } catch {
              isValidJson = false;
            }
          }

          if (isValidJson) {
            if (finalResponseObject === undefined) {
              finalResponseObject = parsedJson;
            }
            return originalSend(text);
          }

          const fallbackStatus = res.statusCode && res.statusCode >= 400 ? res.statusCode : 500;
          res.statusCode = fallbackStatus;
          const guardedPayload = {
            success: false,
            code: 'NON_JSON_RESPONSE_GUARDED',
            error: 'API guarded against non-JSON response payload.',
            preview: trimmed.slice(0, 300),
          };
          finalResponseObject = guardedPayload;
          return originalSend(safeJsonStringify(guardedPayload));
        }

        const emptyPayload = {
          success: false,
          code: 'EMPTY_RESPONSE_GUARDED',
          error: 'API prevented an empty non-JSON response.',
        };
        finalResponseObject = emptyPayload;
        res.statusCode = res.statusCode && res.statusCode >= 400 ? res.statusCode : 500;
        return originalSend(safeJsonStringify(emptyPayload));
      };

      const originalEnd = res.end.bind(res);
      (res as any).end = (chunk?: any, ...rest: any[]) => {
        if (!handledViaSend) {
          forceJsonHeader();
          const rawText = Buffer.isBuffer(chunk)
            ? chunk.toString('utf8')
            : typeof chunk === 'string'
              ? chunk
              : '';
          const trimmed = rawText.trim();
          let parsed: unknown = undefined;
          let isValidJson = false;
          if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
            try {
              parsed = JSON.parse(trimmed);
              isValidJson = true;
            } catch {
              isValidJson = false;
            }
          }
          if (isValidJson) {
            if (finalResponseObject === undefined) {
              finalResponseObject = parsed;
            }
            return originalEnd(chunk, ...(rest as [any]));
          }
          const guardedPayload = {
            success: false,
            code: 'NON_JSON_END_GUARDED',
            error: 'API guarded against raw non-JSON response stream.',
            preview: trimmed.slice(0, 300),
          };
          finalResponseObject = guardedPayload;
          res.statusCode = res.statusCode && res.statusCode >= 400 ? res.statusCode : 500;
          const serialized = safeJsonStringify(guardedPayload);
          originalSetHeader('Content-Length', Buffer.byteLength(serialized));
          return originalEnd(serialized, 'utf8');
        }
        return originalEnd(chunk, ...(rest as [any]));
      };

      if (process.env.DEBUG_ORDER_API === 'true') {
        res.on('finish', () => {
          const rawBodyCaptured =
            typeof req.__rawBody === 'string'
              ? req.__rawBody
              : req.body !== undefined
                ? safeJsonStringify(req.body)
                : '';

          console.info(
            '[ORDER_API_TRACE][POST /api/orders/create]',
            safeJsonStringify({
              timestamp: new Date().toISOString(),
              durationMs: Date.now() - startedAt,
              runtime: isServerlessRuntime ? 'vercel-serverless' : 'express-node',
              method: req.method,
              url: req.url,
              originalUrl: req.originalUrl,
              requestContentType: req.headers?.['content-type'] || null,
              responseContentType: res.getHeader('content-type') || null,
              requestHeaders: sanitizeRequestHeaders(),
              rawRequestBodyLength: rawBodyCaptured.length,
              rawRequestBody: rawBodyCaptured,
              responseStatus: res.statusCode,
              responseHeaders: res.getHeaders(),
              finalResponseObject: finalResponseObject ?? null,
            })
          );
        });
      }
    }

    next();
  });

  // Handle pre-parsed or already-consumed request streams on Vercel Serverless Node runtime without stalling express.json()
  app.use(function preParsedVercelBodyMiddleware(req: any, _res: Response, next: express.NextFunction) {
    if (req.body !== undefined || req.readableEnded) {
      if (req.body === undefined) {
        req.__rawBody = '';
        req.body = {};
      } else if (Buffer.isBuffer(req.body)) {
        const textBody = req.body.toString('utf8');
        req.__rawBody = textBody;
        if (String(req.headers['content-type'] || '').includes('application/json')) {
          try {
            req.body = textBody.trim() ? JSON.parse(textBody) : {};
          } catch (parseErr: any) {
            return next(Object.assign(parseErr, { status: 400, type: 'entity.parse.failed' }));
          }
        }
      } else if (typeof req.body === 'string') {
        req.__rawBody = req.body;
        if (String(req.headers['content-type'] || '').includes('application/json')) {
          try {
            req.body = req.body.trim() ? JSON.parse(req.body) : {};
          } catch (parseErr: any) {
            return next(Object.assign(parseErr, { status: 400, type: 'entity.parse.failed' }));
          }
        }
      } else {
        try {
          req.__rawBody = JSON.stringify(req.body);
        } catch {
          req.__rawBody = '[unserializable body object]';
        }
      }
      if (req._body === undefined) {
        req._body = true;
      }
    }
    next();
  });

  // High-limit parser for screenshot base64 payloads (verify hook captures exact raw UTF-8 body)
  app.use(
    express.json({
      limit: '25mb',
      verify: (req: any, _res, buf) => {
        req.__rawBody = buf.toString('utf8');
      },
    })
  );
  app.use(
    express.urlencoded({
      extended: true,
      limit: '25mb',
      verify: (req: any, _res, buf) => {
        if (req.__rawBody === undefined) {
          req.__rawBody = buf.toString('utf8');
        }
      },
    })
  );

  // CORS configuration supporting shopcart domains, Vercel previews, localhost, and cloud preview hosts
  app.use(function corsMiddleware(req: Request, res: Response, next: express.NextFunction) {
    const origin = req.headers.origin;
    const isAuthenticatedApiPath =
      req.path.startsWith('/api/admin') ||
      req.path.startsWith('/api/auth') ||
      req.path.startsWith('/api/supabase') ||
      req.path.startsWith('/api/orders') ||
      req.path.startsWith('/api/ai/conversations') ||
      req.path === '/api/videos/saved' ||
      (req.method !== 'GET' && req.path.startsWith('/api/videos'));

    if (origin) {
      let allowedOrigin = false;
      try {
        const parsedOrigin = new URL(origin);
        const host = parsedOrigin.hostname.toLowerCase();
        allowedOrigin =
          (parsedOrigin.protocol === 'https:' || parsedOrigin.protocol === 'http:') &&
          (host === 'shopcart.com' ||
            host.endsWith('.shopcart.com') ||
            host === 'shopcart-olive.vercel.app' ||
            host.endsWith('.vercel.app') ||
            host === 'localhost' ||
            host === '127.0.0.1' ||
            host.endsWith('.run.app'));
      } catch {
        allowedOrigin = false;
      }

      if (allowedOrigin) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Access-Control-Allow-Credentials', 'true');
        res.setHeader('Vary', 'Origin');
      } else if (!isAuthenticatedApiPath) {
        res.setHeader('Access-Control-Allow-Origin', '*');
      }
    } else if (!isAuthenticatedApiPath) {
      res.setHeader('Access-Control-Allow-Origin', '*');
    }

    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');

    if (req.method === 'OPTIONS') {
      return res.sendStatus(204);
    }
    next();
  });

  app.use('/api', function apiJsonHeadersMiddleware(_req: Request, res: Response, next: express.NextFunction) {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  const isOrderBackendEnabled = process.env.ENABLE_ORDER_BACKEND === 'true';

  // Health probe
  app.get('/api/health', function handleHealthCheck(_req: Request, res: Response) {
    return res.json({
      ok: true,
      service: 'shopcart-api',
      commerceMode: isOrderBackendEnabled ? 'backend_orders' : 'direct_whatsapp',
      orderBackendEnabled: isOrderBackendEnabled,
      runtime: isServerlessRuntime ? 'vercel-serverless' : 'express-node',
      supabaseConfigured: Boolean(supabaseUrl && supabaseAnonKey),
      serviceRoleConfigured: Boolean(activeSupabaseAdmin),
      timestamp: new Date().toISOString(),
    });
  });

  // Diagnostic route & non-sensitive env-state probe (Admin-only)
  registerDebugRoutes(app, {
    isServerlessRuntime,
    supabaseAnonInitialized: Boolean(activeSupabaseAnon),
    supabaseAdminInitialized: Boolean(activeSupabaseAdmin),
    serializeJson: safeJsonStringify,
    middleware: requireAdmin,
  });

  // ---------------------------------------------------------------------------
  // AUTOMATIC CUSTOMER PROFILE SYNC (Idempotent, Authenticated Users Only)
  // Creates or safely updates public.profiles linked to auth.users.id.
  // Strictly preserves existing roles and NEVER auto-grants admin privileges.
  // ---------------------------------------------------------------------------
  app.post('/api/auth/sync-profile', async function handleSyncProfile(req: Request, res: Response) {
    try {
      const authHeader = req.headers.authorization;
      const bearerMatch = typeof authHeader === 'string' ? authHeader.match(/^Bearer\s+(.+)$/i) : null;
      if (!bearerMatch || !bearerMatch[1].trim()) {
        return res.status(401).json({
          success: false,
          error: 'Unauthorized: Missing authentication token.',
        });
      }

      const token = bearerMatch[1].trim();
      const authClient = activeSupabaseAdmin || activeSupabaseAnon;
      if (!authClient) {
        return res.status(503).json({
          success: false,
          error: 'Authentication service is temporarily unavailable.',
        });
      }

      const { data: { user: authUser }, error: authError } = await authClient.auth.getUser(token);
      if (authError || !authUser) {
        return res.status(401).json({
          success: false,
          error: 'Unauthorized: Invalid or expired session token.',
        });
      }

      const dbClient = activeSupabaseAdmin || activeCreateUserClient(token);
      if (!dbClient) {
        return res.status(503).json({
          success: false,
          error: 'Account service is temporarily unavailable.',
        });
      }

      const { fullName, phone, avatarUrl } = req.body || {};
      const { profile, error: profErr } = await ensureCustomerProfileRow(dbClient, authUser, {
        fullName: typeof fullName === 'string' ? fullName : undefined,
        phone: typeof phone === 'string' ? phone : undefined,
        avatarUrl: typeof avatarUrl === 'string' ? avatarUrl : undefined,
      });

      if (profErr || !profile) {
        console.error('[auth/sync-profile] Failed to sync profile for user:', authUser.id, profErr);
        return res.status(500).json({
          success: false,
          error: 'Unable to synchronize your account profile right now. Please try signing in again.',
        });
      }

      const emailConfirmed = Boolean(authUser.email_confirmed_at || authUser.confirmed_at);

      return res.json({
        success: true,
        profile: {
          id: profile.id,
          email: profile.email || authUser.email || '',
          full_name: profile.full_name || '',
          phone: profile.phone || '',
          role: String(profile.role || 'customer').trim().toLowerCase() === 'admin' ? 'admin' : 'customer',
          avatar_url: profile.avatar_url || null,
          shipping_address: profile.shipping_address || null,
          saved_addresses: Array.isArray(profile.saved_addresses) ? profile.saved_addresses : [],
        },
        emailConfirmed,
      });
    } catch (err: any) {
      console.error('[auth/sync-profile] Exception:', err);
      return res.status(500).json({
        success: false,
        error: 'Failed to synchronize account profile.',
      });
    }
  });

  // ---------------------------------------------------------------------------
  // SMART PRODUCT SEARCH API (Active Supabase Products Only — Debounced Live Search)
  // Searches name, brand, category_name, and optional sku case-insensitively.
  // ---------------------------------------------------------------------------
  app.get('/api/products/search', async function handleProductSearch(req: Request, res: Response) {
    try {
      const db = activeSupabaseAnon || activeSupabaseAdmin;
      if (!db) {
        return res.status(503).json({
          success: false,
          products: [],
          total: 0,
          error: 'Product search service is temporarily unavailable.',
        });
      }

      const rawQuery = typeof req.query.q === 'string' ? req.query.q.trim() : '';
      const rawCategory = typeof req.query.category === 'string' ? req.query.category.trim() : '';
      const rawSort = typeof req.query.sort === 'string' ? req.query.sort.trim().toLowerCase() : 'featured';
      const parsedLimit = Number.parseInt(String(req.query.limit || '24'), 10);
      const limit = Number.isFinite(parsedLimit) ? Math.max(1, Math.min(50, parsedLimit)) : 24;

      // Sanitize query for safe PostgREST .or() filter interpolation
      const sanitizedQuery = rawQuery.replace(/[,()*%\\'"]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);

      const buildSearchQuery = (includeSku: boolean) => {
        let qBuilder = db
          .from('products')
          .select('*, inventory(stock_count)')
          .eq('is_active', true);

        if (rawCategory && rawCategory.toLowerCase() !== 'all') {
          qBuilder = qBuilder.ilike('category_name', rawCategory);
        }

        if (sanitizedQuery) {
          const pattern = `%${sanitizedQuery}%`;
          const clauses = [
            `name.ilike.${pattern}`,
            `brand.ilike.${pattern}`,
            `category_name.ilike.${pattern}`,
          ];
          if (includeSku) {
            clauses.push(`sku.ilike.${pattern}`);
          }
          qBuilder = qBuilder.or(clauses.join(','));
        }

        switch (rawSort) {
          case 'price-low':
            qBuilder = qBuilder.order('price', { ascending: true });
            break;
          case 'price-high':
            qBuilder = qBuilder.order('price', { ascending: false });
            break;
          case 'rating':
            qBuilder = qBuilder.order('rating', { ascending: false });
            break;
          case 'newest':
            qBuilder = qBuilder.order('created_at', { ascending: false });
            break;
          default:
            qBuilder = qBuilder
              .order('is_featured', { ascending: false })
              .order('is_bestseller', { ascending: false })
              .order('created_at', { ascending: false });
            break;
        }

        return qBuilder.limit(limit);
      };

      let result = await buildSearchQuery(true);
      if (result.error && /sku/i.test(result.error.message || '')) {
        result = await buildSearchQuery(false);
      }

      if (result.error) {
        return res.status(500).json({
          success: false,
          products: [],
          total: 0,
          error: result.error.message || 'Search query failed.',
        });
      }

      const rows = Array.isArray(result.data) ? result.data : [];
      return res.json({
        success: true,
        query: rawQuery,
        category: rawCategory || 'all',
        total: rows.length,
        products: rows,
      });
    } catch (err: any) {
      console.error('[products/search] Exception:', err);
      return res.status(500).json({
        success: false,
        products: [],
        total: 0,
        error: 'Unable to complete product search right now.',
      });
    }
  });

  // ---------------------------------------------------------------------------
  // SEO: DYNAMIC XML SITEMAP & ROBOTS.TXT (Production Domain: shopcart-olive.vercel.app)
  // ---------------------------------------------------------------------------
  const canonicalOrigin = (process.env.SITE_URL || 'https://shopcart-olive.vercel.app')
    .trim()
    .replace(/\/+$/, '');

  function escapeXml(value: string): string {
    return value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  app.get(['/robots.txt', '/api/robots.txt'], function handleRobotsTxt(_req: Request, res: Response) {
    const robotsBody = [
      'User-agent: *',
      'Allow: /',
      'Allow: /shop',
      'Allow: /categories',
      'Allow: /product/',
      'Allow: /play',
      'Allow: /contact',
      '',
      'Disallow: /admin',
      'Disallow: /admin-login',
      'Disallow: /access-denied',
      'Disallow: /login',
      'Disallow: /register',
      'Disallow: /forgot-password',
      'Disallow: /reset-password',
      'Disallow: /account',
      'Disallow: /checkout',
      'Disallow: /cart',
      'Disallow: /track-order',
      'Disallow: /api/',
      '',
      `Sitemap: ${canonicalOrigin}/sitemap.xml`,
      '',
    ].join('\n');

    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=3600');
    return res.status(200).send(robotsBody);
  });

  app.get(['/sitemap.xml', '/api/sitemap.xml'], async function handleSitemapXml(_req: Request, res: Response) {
    const todayIso = new Date().toISOString().split('T')[0];
    const staticEntries = [
      { loc: `${canonicalOrigin}/`, changefreq: 'daily', priority: '1.0', lastmod: todayIso },
      { loc: `${canonicalOrigin}/shop`, changefreq: 'daily', priority: '0.9', lastmod: todayIso },
      { loc: `${canonicalOrigin}/categories`, changefreq: 'weekly', priority: '0.8', lastmod: todayIso },
      { loc: `${canonicalOrigin}/play`, changefreq: 'daily', priority: '0.8', lastmod: todayIso },
      { loc: `${canonicalOrigin}/contact`, changefreq: 'monthly', priority: '0.5', lastmod: todayIso },
    ];

    const productEntries: Array<{ loc: string; changefreq: string; priority: string; lastmod: string }> = [];

    try {
      const db = activeSupabaseAnon || activeSupabaseAdmin;
      if (db) {
        const { data, error } = await db
          .from('products')
          .select('id, updated_at, created_at')
          .eq('is_active', true)
          .order('updated_at', { ascending: false })
          .limit(2000);

        if (!error && Array.isArray(data)) {
          for (const row of data) {
            if (!row?.id) continue;
            const rawDate = row.updated_at || row.created_at;
            const parsedDate = rawDate ? new Date(rawDate) : null;
            const lastmod =
              parsedDate && !Number.isNaN(parsedDate.getTime())
                ? parsedDate.toISOString().split('T')[0]
                : todayIso;
            productEntries.push({
              loc: `${canonicalOrigin}/product/${encodeURIComponent(String(row.id))}`,
              changefreq: 'weekly',
              priority: '0.8',
              lastmod,
            });
          }
        }
      }
    } catch (err) {
      console.warn('[sitemap.xml] Could not fetch active products for sitemap:', err);
    }

    const allEntries = [...staticEntries, ...productEntries];
    const xmlUrls = allEntries
      .map(
        (entry) =>
          `  <url>\n    <loc>${escapeXml(entry.loc)}</loc>\n    <lastmod>${escapeXml(entry.lastmod)}</lastmod>\n    <changefreq>${entry.changefreq}</changefreq>\n    <priority>${entry.priority}</priority>\n  </url>`
      )
      .join('\n');

    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${xmlUrls}\n</urlset>\n`;

    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=1800, s-maxage=3600');
    return res.status(200).send(xml);
  });

  app.use('/api/admin', requireAdmin);

  // ---------------------------------------------------------------------------
  // RETIRED PAYPAL NOTICE
  // ---------------------------------------------------------------------------
  app.all('/api/paypal/*', function handleRetiredPaypal(_req: Request, res: Response) {
    return res.status(410).json({
      error: 'PayPal and online payment gateways have been retired. Shopcart uses WhatsApp Checkout.',
      supportedPaymentMethods: ['whatsapp'],
    });
  });

  // ---------------------------------------------------------------------------
  // ORDER CREATION API (Disabled in Direct WhatsApp Mode; pluggable for future payment gateway)
  // ---------------------------------------------------------------------------
  app.post('/api/orders/create', async function handleCreateOrder(req: Request, res: Response) {
    if (!isOrderBackendEnabled) {
      return res.status(410).json({
        success: false,
        code: 'DIRECT_WHATSAPP_MODE',
        error:
          'Shopcart is running in Direct WhatsApp Ordering mode. Customer orders are placed directly via https://wa.me/918547515968 without a backend order endpoint.',
        whatsappUrl: 'https://wa.me/918547515968',
      });
    }

    let acquiredOrderLock = '';
    let acquiredUtrLock = '';

    try {
      const {
        orderNumber,
        status: requestedStatus,
        paymentStatus: requestedPaymentStatus,
        customerName,
        customerEmail,
        customerPhone,
        flatHouseNumber,
        buildingApartment,
        houseBuilding,
        streetArea,
        city,
        district,
        state,
        pinCode,
        landmark,
        deliveryInstructions,
        country = 'India',
        shippingSpeed: rawShippingSpeed,
        cartItems = [],
        pricing = {},
        paymentMethod = 'whatsapp',
        transactionReference,
        screenshotBase64,
        screenshotUrl: providedScreenshotUrl,
        customerNotes,
      } = req.body || {};

      if (!activeSupabaseAdmin) {
        console.error('[orders/create] SERVER_CONFIG_ERROR: SUPABASE_SERVICE_ROLE_KEY is missing in server environment.');
        return res.status(500).json({
          success: false,
          code: 'SERVER_CONFIG_ERROR',
          error:
            'We are temporarily unable to process orders right now. Please try again shortly or contact Shopcart support on WhatsApp.',
        });
      }

      const normalizedRequestedStatus =
        requestedStatus !== undefined && requestedStatus !== null
          ? String(requestedStatus).trim().toLowerCase()
          : '';
      if (
        normalizedRequestedStatus !== '' &&
        normalizedRequestedStatus !== 'order_placed' &&
        normalizedRequestedStatus !== 'pending_confirmation' &&
        normalizedRequestedStatus !== 'pending'
      ) {
        return res.status(400).json({
          success: false,
          code: 'INVALID_INITIAL_STATUS',
          error: 'Invalid initial order status: new orders must begin in pending confirmation (order_placed) state.',
        });
      }

      const normalizedRequestedPaymentStatus =
        requestedPaymentStatus !== undefined && requestedPaymentStatus !== null
          ? String(requestedPaymentStatus).trim().toLowerCase()
          : '';
      if (
        normalizedRequestedPaymentStatus !== '' &&
        normalizedRequestedPaymentStatus !== 'not_required_yet' &&
        normalizedRequestedPaymentStatus !== 'awaiting_payment' &&
        normalizedRequestedPaymentStatus !== 'pending_admin_verification' &&
        normalizedRequestedPaymentStatus !== 'pending_confirmation' &&
        normalizedRequestedPaymentStatus !== 'pending'
      ) {
        return res.status(400).json({
          success: false,
          code: 'INVALID_PAYMENT_STATUS',
          error: 'Invalid initial payment status: new orders cannot be marked as paid or verified on creation.',
        });
      }

      const cleanOrderNumber = typeof orderNumber === 'string' ? orderNumber.trim() : '';
      if (!cleanOrderNumber || cleanOrderNumber.length < 3) {
        return res.status(400).json({
          success: false,
          code: 'INVALID_ORDER_NUMBER',
          error: 'A valid Order Number (minimum 3 characters) is required.',
        });
      }

      if (inFlightOrderNumbers.has(cleanOrderNumber) || serverOrdersStore.has(cleanOrderNumber)) {
        return res.status(409).json({
          success: false,
          code: 'DUPLICATE_ORDER_NUMBER',
          error: `Duplicate Order Number: Order "${cleanOrderNumber}" has already been submitted or is currently being processed.`,
        });
      }

      const cleanCustomerName = typeof customerName === 'string' ? customerName.trim() : '';
      if (!cleanCustomerName) {
        return res.status(400).json({
          success: false,
          code: 'MISSING_CUSTOMER_NAME',
          error: 'Customer Full Name is required.',
        });
      }

      const cleanCustomerEmail = typeof customerEmail === 'string' ? customerEmail.trim() : '';
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!cleanCustomerEmail || !emailRegex.test(cleanCustomerEmail)) {
        return res.status(400).json({
          success: false,
          code: 'INVALID_CUSTOMER_EMAIL',
          error: 'A valid customer email address is required.',
        });
      }

      const cleanCountry = typeof country === 'string' && country.trim() ? country.trim() : 'India';
      const isIndia = cleanCountry.toLowerCase() === 'india';

      const rawPhoneDigits = String(customerPhone || '').replace(/[\s\-\+\(\)]/g, '');
      const cleanPhone = isIndia ? rawPhoneDigits.replace(/^91(?=\d{10}$)/, '') : rawPhoneDigits;
      if (isIndia) {
        if (!cleanPhone || !/^[6-9]\d{9}$/.test(cleanPhone)) {
          return res.status(400).json({
            success: false,
            code: 'INVALID_CUSTOMER_PHONE',
            error: 'Please enter a valid 10-digit Indian mobile number (e.g., 9876543210).',
          });
        }
      } else if (!cleanPhone || !/^\d{7,15}$/.test(cleanPhone)) {
        return res.status(400).json({
          success: false,
          code: 'INVALID_CUSTOMER_PHONE',
          error: 'Please enter a valid mobile number (7 to 15 digits).',
        });
      }

      const cleanFlatHouse = typeof flatHouseNumber === 'string' ? flatHouseNumber.trim() : '';
      const cleanBuilding = typeof buildingApartment === 'string' ? buildingApartment.trim() : '';
      const cleanHouseRaw = typeof houseBuilding === 'string' ? houseBuilding.trim() : '';
      const cleanHouse = cleanHouseRaw || [cleanFlatHouse, cleanBuilding].filter(Boolean).join(', ');
      const cleanStreet = typeof streetArea === 'string' ? streetArea.trim() : '';
      const cleanCity = typeof city === 'string' ? city.trim() : '';
      const cleanDistrict = typeof district === 'string' ? district.trim() : '';
      const cleanState = typeof state === 'string' ? state.trim() : '';
      const cleanPin = String(pinCode || '').trim();

      if (!cleanHouse) {
        return res.status(400).json({
          success: false,
          code: 'MISSING_HOUSE_BUILDING',
          error: 'Flat / House / Building / Apartment details are required.',
        });
      }
      if (!cleanStreet) {
        return res.status(400).json({
          success: false,
          code: 'MISSING_STREET_AREA',
          error: 'Street / Road details are required.',
        });
      }
      if (!cleanCity) {
        return res.status(400).json({
          success: false,
          code: 'MISSING_CITY',
          error: 'Town / City is required.',
        });
      }
      if (!cleanState) {
        return res.status(400).json({
          success: false,
          code: 'MISSING_STATE',
          error: 'State / Province is required.',
        });
      }
      if (isIndia) {
        const compactPin = cleanPin.replace(/\s+/g, '');
        if (!compactPin || !/^\d{6}$/.test(compactPin)) {
          return res.status(400).json({
            success: false,
            code: 'INVALID_PIN_CODE',
            error: 'Please enter a valid 6-digit Indian postal PIN code (e.g., 560001).',
          });
        }
      } else if (!cleanPin || !/^[a-zA-Z0-9\-\s]{3,12}$/.test(cleanPin)) {
        return res.status(400).json({
          success: false,
          code: 'INVALID_PIN_CODE',
          error: 'Please enter a valid postal / ZIP code (3–12 alphanumeric characters).',
        });
      }

      const shippingSpeedRaw = String(rawShippingSpeed || pricing?.shippingSpeed || 'standard').trim().toLowerCase();
      if (shippingSpeedRaw !== 'standard' && shippingSpeedRaw !== 'express') {
        return res.status(400).json({
          success: false,
          code: 'INVALID_SHIPPING_SPEED',
          error: 'Invalid shipping speed. Expected "standard" or "express".',
        });
      }
      const shippingSpeed: 'standard' | 'express' = shippingSpeedRaw;

      const rawSuppliedUserId = req.body?.userId ?? req.body?.user_id ?? req.body?.user?.id ?? null;
      const cleanSuppliedUserId =
        rawSuppliedUserId !== null && rawSuppliedUserId !== undefined
          ? String(rawSuppliedUserId).trim()
          : '';

      let verifiedAuthUser: any = null;
      if (req.headers.authorization) {
        const authCheck = await verifyBearer(req);
        if (authCheck.errorStatus === 403 && authCheck.user && activeSupabaseAdmin) {
          // Ensure authenticated customer has a baseline customer profile row so FK / RPC ownership checks succeed
          const { profile: ensuredProfile, error: upsertProfErr } = await ensureCustomerProfileRow(
            activeSupabaseAdmin,
            authCheck.user,
            { fullName: cleanCustomerName, phone: cleanPhone }
          );
          if (upsertProfErr || !ensuredProfile) {
            console.error('[orders/create] Failed to ensure customer profile row:', upsertProfErr);
            return res.status(403).json({
              success: false,
              code: 'PROFILE_VERIFICATION_FAILED',
              error: 'Unable to verify your customer account profile. Please sign in again.',
            });
          }
          verifiedAuthUser = authCheck.user;
        } else if (authCheck.errorStatus || !authCheck.user) {
          return res.status(authCheck.errorStatus || 401).json({
            success: false,
            code: 'UNAUTHORIZED',
            error: authCheck.errorMessage || 'Unauthorized: Invalid authentication token.',
          });
        } else {
          verifiedAuthUser = authCheck.user;
        }

        if (cleanSuppliedUserId && cleanSuppliedUserId !== verifiedAuthUser.id) {
          return res.status(403).json({
            success: false,
            code: 'OWNERSHIP_MISMATCH',
            error: 'Forbidden: Ownership mismatch — supplied userId does not match the authenticated account.',
          });
        }
      } else if (cleanSuppliedUserId) {
        return res.status(401).json({
          success: false,
          code: 'AUTH_REQUIRED_FOR_USER_ID',
          error: 'Unauthorized: Sign in is required to place an order under your account.',
        });
      }

      if (!Array.isArray(cartItems) || cartItems.length === 0) {
        return res.status(400).json({
          success: false,
          code: 'EMPTY_CART',
          error: 'Cart cannot be empty when creating an order.',
        });
      }

      const normalizedCartInputs: Array<{
        productId: string;
        quantity: number;
        selectedColor: string | null;
        selectedSize: string | null;
        clientUnitPrice?: number;
        clientTotalPrice?: number;
        clientProductImage?: string | null;
      }> = [];
      const qtyByProduct = new Map<string, number>();

      for (const item of cartItems) {
        const pId = typeof (item?.productId ?? item?.product?.id) === 'string'
          ? String(item.productId ?? item.product.id).trim()
          : '';
        if (!pId) {
          return res.status(400).json({
            success: false,
            code: 'INVALID_PRODUCT_ID',
            error: 'Every order item must reference a valid product ID.',
          });
        }

        const qty = Number(item?.quantity);
        if (!Number.isInteger(qty) || qty <= 0) {
          return res.status(400).json({
            success: false,
            code: 'INVALID_ITEM_QUANTITY',
            error: 'Every order item must have a positive integer quantity.',
          });
        }

        normalizedCartInputs.push({
          productId: pId,
          quantity: qty,
          selectedColor: item?.selectedColor ? String(item.selectedColor) : null,
          selectedSize: item?.selectedSize ? String(item.selectedSize) : null,
          clientUnitPrice: item?.unitPrice !== undefined && item?.unitPrice !== null ? Number(item.unitPrice) : undefined,
          clientTotalPrice: item?.totalPrice !== undefined && item?.totalPrice !== null ? Number(item.totalPrice) : undefined,
          clientProductImage: item?.productImage || item?.product?.image || item?.product?.images?.[0] || null,
        });

        qtyByProduct.set(pId, (qtyByProduct.get(pId) || 0) + qty);
      }

      const normalizedPaymentMethod = String(paymentMethod || 'whatsapp').trim().toLowerCase();
      const isWhatsappCheckout = SUPPORTED_WHATSAPP_METHODS.has(normalizedPaymentMethod);
      const isLegacyUpiCheckout = SUPPORTED_UPI_METHODS.has(normalizedPaymentMethod);

      if (!isWhatsappCheckout && !isLegacyUpiCheckout) {
        return res.status(400).json({
          success: false,
          code: 'UNSUPPORTED_PAYMENT_METHOD',
          error: `Unsupported payment method "${normalizedPaymentMethod}". Shopcart uses WhatsApp Checkout.`,
        });
      }

      // District is helpful for Indian courier routing but optional when not supplied

      const cleanUtr = isWhatsappCheckout ? '' : normalizeUtrValue(transactionReference);
      if (!isWhatsappCheckout) {
        if (!cleanUtr || cleanUtr.length !== 12 || !/^[0-9A-Z]{12}$/.test(cleanUtr)) {
          return res.status(400).json({
            success: false,
            code: 'INVALID_UTR',
            error: 'A valid 12-character alphanumeric UPI Transaction Reference (UTR) is required to verify your payment.',
          });
        }

        if (recordedUtrMemory.has(cleanUtr) || inFlightUtrs.has(cleanUtr)) {
          return res.status(409).json({
            success: false,
            code: 'DUPLICATE_UTR',
            error: `Duplicate UTR Reference: The 12-character transaction ID "${cleanUtr}" has already been submitted for another order.`,
          });
        }
      }

      inFlightOrderNumbers.add(cleanOrderNumber);
      acquiredOrderLock = cleanOrderNumber;
      if (cleanUtr) {
        inFlightUtrs.add(cleanUtr);
        acquiredUtrLock = cleanUtr;
      }

      const { data: existingOrderNumRow, error: orderNumCheckErr } = await activeSupabaseAdmin
        .from('orders')
        .select('id')
        .eq('order_number', cleanOrderNumber)
        .maybeSingle();

      if (orderNumCheckErr) {
        return res.status(500).json({
          success: false,
          code: 'ORDER_UNIQUENESS_CHECK_FAILED',
          error: 'Database error verifying order uniqueness.',
        });
      }
      if (existingOrderNumRow) {
        return res.status(409).json({
          success: false,
          code: 'DUPLICATE_ORDER_NUMBER',
          error: `Duplicate Order Number: Order "${cleanOrderNumber}" already exists.`,
        });
      }

      if (cleanUtr) {
        const { data: existingPayRows, error: payCheckErr } = await activeSupabaseAdmin
          .from('payment_records')
          .select('id, transaction_reference')
          .ilike('transaction_reference', cleanUtr)
          .limit(1);

        if (payCheckErr) {
          return res.status(500).json({
            success: false,
            code: 'UTR_CHECK_FAILED',
            error: 'Database error verifying UPI transaction reference.',
          });
        }
        if (existingPayRows && existingPayRows.length > 0) {
          recordedUtrMemory.add(cleanUtr);
          return res.status(409).json({
            success: false,
            code: 'DUPLICATE_UTR',
            error: `Duplicate UTR Reference: The 12-character transaction ID "${cleanUtr}" has already been recorded in the database.`,
          });
        }
      }

      const uniqueProductIds = Array.from(qtyByProduct.keys());
      const prodRes = await activeSupabaseAdmin
        .from('products')
        .select('id, name, price, gst_rate, is_active, image_url, images')
        .in('id', uniqueProductIds);

      const dbProducts: any[] | null = prodRes.data;
      const prodErr = prodRes.error;

      if (prodErr && /gst_rate/i.test(prodErr.message || '')) {
        return res.status(500).json({
          success: false,
          code: 'MISSING_GST_SCHEMA',
          error: 'Tax configuration is temporarily unavailable. Please try again shortly.',
        });
      }

      const invRes = await activeSupabaseAdmin
        .from('inventory')
        .select('product_id, stock_count')
        .in('product_id', uniqueProductIds);

      const dbInventory = invRes.data;
      const invErr = invRes.error;

      if (prodErr || invErr) {
        return res.status(500).json({
          success: false,
          code: 'CATALOG_LOOKUP_FAILED',
          error: 'Failed to load authoritative product pricing and stock from database.',
        });
      }

      const productMap = new Map<string, any>((dbProducts || []).map((p: any) => [p.id, p]));
      const stockMap = new Map<string, number>((dbInventory || []).map((inv: any) => [inv.product_id, Number(inv.stock_count || 0)]));

      for (const [pId, requestedTotalQty] of qtyByProduct.entries()) {
        const dbProd = productMap.get(pId);
        if (!dbProd || dbProd.is_active !== true) {
          return res.status(400).json({
            success: false,
            code: 'PRODUCT_UNAVAILABLE',
            error: `Product "${pId}" is unavailable or no longer active and cannot be ordered.`,
          });
        }

        if (
          dbProd.gst_rate !== null &&
          dbProd.gst_rate !== undefined &&
          (!Number.isFinite(Number(dbProd.gst_rate)) ||
            Number(dbProd.gst_rate) < 0 ||
            Number(dbProd.gst_rate) > 100)
        ) {
          return res.status(400).json({
            success: false,
            code: 'INVALID_PRODUCT_GST_RATE',
            error: `Invalid GST configuration on product "${dbProd.name}": GST rate must be between 0% and 100%.`,
          });
        }

        const availableStock = stockMap.get(pId);
        if (availableStock === undefined || availableStock < requestedTotalQty) {
          return res.status(400).json({
            success: false,
            code: 'INSUFFICIENT_STOCK',
            error: `Insufficient stock for "${dbProd.name}" (requested ${requestedTotalQty}, available ${availableStock ?? 0}).`,
          });
        }
      }

      let authoritativeSubtotal = 0;
      const authoritativeItems = normalizedCartInputs.map((item) => {
        const dbProd = productMap.get(item.productId)!;
        const unitPrice = roundCurrency(Number(dbProd.price));
        const totalPrice = roundCurrency(unitPrice * item.quantity);
        const hasGst =
          dbProd.gst_rate !== null &&
          dbProd.gst_rate !== undefined &&
          Number.isFinite(Number(dbProd.gst_rate));
        const gstRate = hasGst ? Number(dbProd.gst_rate) : null;
        const dbImg = dbProd.image_url || (Array.isArray(dbProd.images) ? dbProd.images[0] : null) || item.clientProductImage || null;

        return {
          productId: item.productId,
          productName: dbProd.name,
          productImage: dbImg,
          unitPrice,
          gstRate,
          quantity: item.quantity,
          totalPrice,
          selectedColor: item.selectedColor,
          selectedSize: item.selectedSize,
          clientUnitPrice: item.clientUnitPrice,
          clientTotalPrice: item.clientTotalPrice,
        };
      });

      for (const item of authoritativeItems) {
        if (item.clientUnitPrice !== undefined && (!Number.isFinite(item.clientUnitPrice) || Math.abs(item.clientUnitPrice - item.unitPrice) > 0.01)) {
          return res.status(400).json({
            success: false,
            code: 'UNIT_PRICE_MISMATCH',
            error: `Price verification failed for "${item.productName}": submitted unit price does not match current catalog price.`,
          });
        }
        if (item.clientTotalPrice !== undefined && (!Number.isFinite(item.clientTotalPrice) || Math.abs(item.clientTotalPrice - item.totalPrice) > 0.01)) {
          return res.status(400).json({
            success: false,
            code: 'LINE_TOTAL_MISMATCH',
            error: `Line total verification failed for "${item.productName}": submitted total does not match catalog calculation.`,
          });
        }
        authoritativeSubtotal = roundCurrency(authoritativeSubtotal + item.totalPrice);
      }

      const normalizedCoupon = typeof pricing?.couponCode === 'string' && pricing.couponCode.trim()
        ? pricing.couponCode.trim().toUpperCase()
        : null;

      let authoritativeDiscount = 0;
      if (normalizedCoupon === 'SHOPCART10') {
        authoritativeDiscount = roundCurrency((authoritativeSubtotal * 10) / 100);
      } else if (normalizedCoupon === 'SAVE20') {
        authoritativeDiscount = roundCurrency(Math.min(200, authoritativeSubtotal));
      } else if (normalizedCoupon === 'WELCOME') {
        authoritativeDiscount = roundCurrency((authoritativeSubtotal * 15) / 100);
      } else if (normalizedCoupon !== null) {
        return res.status(400).json({
          success: false,
          code: 'INVALID_COUPON_CODE',
          error: `Invalid or unsupported coupon code "${normalizedCoupon}".`,
        });
      }

      const baseShipping = authoritativeSubtotal === 0 ? 0 : authoritativeSubtotal >= 499 ? 0 : 49;
      const authoritativeShippingFee = roundCurrency(shippingSpeed === 'express' ? baseShipping + 99 : baseShipping);
      const taxableSubtotal = Math.max(0, roundCurrency(authoritativeSubtotal - authoritativeDiscount));

      const hasConfiguredGst = authoritativeItems.some((item) => item.gstRate !== null && item.gstRate !== undefined);
      let authoritativeTaxAmount = 0;
      if (authoritativeSubtotal > 0 && taxableSubtotal > 0) {
        for (const item of authoritativeItems) {
          if (item.gstRate !== null && item.gstRate !== undefined) {
            const taxableShare = roundCurrency((item.totalPrice * taxableSubtotal) / authoritativeSubtotal);
            const lineTax = roundCurrency((taxableShare * item.gstRate) / 100);
            authoritativeTaxAmount = roundCurrency(authoritativeTaxAmount + lineTax);
          }
        }
      }

      const authoritativeTotalAmount = roundCurrency(taxableSubtotal + authoritativeShippingFee + authoritativeTaxAmount);

      if (pricing?.subtotal !== undefined && (!Number.isFinite(Number(pricing.subtotal)) || Math.abs(Number(pricing.subtotal) - authoritativeSubtotal) > 0.01)) {
        return res.status(400).json({
          success: false,
          code: 'SUBTOTAL_MISMATCH',
          error: 'Order subtotal mismatch against authoritative product prices. Please refresh your cart and try again.',
        });
      }
      if (pricing?.discountAmount !== undefined && (!Number.isFinite(Number(pricing.discountAmount)) || Math.abs(Number(pricing.discountAmount) - authoritativeDiscount) > 0.01)) {
        return res.status(400).json({
          success: false,
          code: 'DISCOUNT_MISMATCH',
          error: 'Order discount mismatch against authoritative coupon rules. Please refresh your cart and try again.',
        });
      }
      if (pricing?.shippingFee !== undefined && (!Number.isFinite(Number(pricing.shippingFee)) || Math.abs(Number(pricing.shippingFee) - authoritativeShippingFee) > 0.01)) {
        return res.status(400).json({
          success: false,
          code: 'SHIPPING_FEE_MISMATCH',
          error: 'Shipping fee mismatch against authoritative shipping calculation. Please refresh checkout and try again.',
        });
      }
      if (pricing?.taxAmount !== undefined && (!Number.isFinite(Number(pricing.taxAmount)) || Math.abs(Number(pricing.taxAmount) - authoritativeTaxAmount) > 0.01)) {
        return res.status(400).json({
          success: false,
          code: 'TAX_AMOUNT_MISMATCH',
          error: 'Tax amount mismatch against authoritative product GST calculation. Please refresh checkout and try again.',
        });
      }
      if (pricing?.totalAmount !== undefined && (!Number.isFinite(Number(pricing.totalAmount)) || Math.abs(Number(pricing.totalAmount) - authoritativeTotalAmount) > 0.01)) {
        return res.status(400).json({
          success: false,
          code: 'TOTAL_AMOUNT_MISMATCH',
          error: 'Order total mismatch against authoritative pricing. Please refresh checkout and try again.',
        });
      }

      let finalScreenshotUrl = '';
      let screenshotBytesBase64 = '';
      let screenshotMimeType = 'image/jpeg';

      if (typeof providedScreenshotUrl === 'string' && providedScreenshotUrl.trim().startsWith('/uploads/screenshots/')) {
        const safeBasename = path.basename(providedScreenshotUrl.trim());
        if (safeBasename && safeBasename !== '.' && safeBasename !== '..') {
          finalScreenshotUrl = `/uploads/screenshots/${safeBasename}`;
          const existingDiskPath = path.join(UPLOADS_DIR, safeBasename);
          if (canWriteLocalDisk() && fs.existsSync(existingDiskPath)) {
            try {
              screenshotBytesBase64 = fs.readFileSync(existingDiskPath).toString('base64');
              screenshotMimeType = safeBasename.toLowerCase().endsWith('.png')
                ? 'image/png'
                : safeBasename.toLowerCase().endsWith('.webp')
                  ? 'image/webp'
                  : 'image/jpeg';
            } catch (readErr) {
              console.warn('Could not read uploaded screenshot for AI evaluation:', readErr);
            }
          }
        }
      }

      if (typeof screenshotBase64 === 'string' && screenshotBase64.trim()) {
        const trimmedRaw = screenshotBase64.trim();
        const dataUriMatch = trimmedRaw.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,/i);
        screenshotMimeType = dataUriMatch?.[1]?.toLowerCase() || 'image/png';
        screenshotBytesBase64 = trimmedRaw.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/i, '').trim();

        if (!finalScreenshotUrl && screenshotBytesBase64) {
          const safeOrderSlug = cleanOrderNumber.replace(/[^a-zA-Z0-9_-]/g, '_');
          const ext = screenshotMimeType.includes('png')
            ? 'png'
            : screenshotMimeType.includes('webp')
              ? 'webp'
              : 'jpg';
          const filename = `receipt_${safeOrderSlug}_${Date.now()}.${ext}`;

          if (canWriteLocalDisk()) {
            try {
              const filePath = path.join(UPLOADS_DIR, filename);
              fs.writeFileSync(filePath, Buffer.from(screenshotBytesBase64, 'base64'));
              finalScreenshotUrl = `/uploads/screenshots/${filename}`;
            } catch (saveErr) {
              console.warn('Could not save screenshot image to disk:', saveErr);
            }
          }

          if (!finalScreenshotUrl) {
            try {
              const { data: upData, error: upErr } = await activeSupabaseAdmin.storage
                .from('product-images')
                .upload(`receipts/${filename}`, Buffer.from(screenshotBytesBase64, 'base64'), {
                  contentType: screenshotMimeType,
                  upsert: true,
                });
              if (!upErr && upData?.path) {
                const { data: pub } = activeSupabaseAdmin.storage.from('product-images').getPublicUrl(upData.path);
                if (pub?.publicUrl) finalScreenshotUrl = pub.publicUrl;
              }
            } catch {
              // Storage bucket optional; fallback below preserves receipt evidence
            }
          }

          if (!finalScreenshotUrl && screenshotBytesBase64.length <= 4 * 1024 * 1024) {
            finalScreenshotUrl = `data:${screenshotMimeType};base64,${screenshotBytesBase64}`;
          }
        }
      }

      let trustedAiAnalysis: any = null;

      if (!isWhatsappCheckout && screenshotBytesBase64) {
        try {
          const aiResult = await analyzePaymentScreenshotServer({
            screenshotBase64: screenshotBytesBase64,
            mimeType: screenshotMimeType,
            expectedAmount: authoritativeTotalAmount,
            expectedOrderNumber: cleanOrderNumber,
            expectedMerchantUpi: merchantPaymentSettings.merchant_upi_id,
          });
          trustedAiAnalysis = aiResult.analysis;
        } catch (serverAiErr: any) {
          console.warn('Server AI payment screening warning:', serverAiErr?.message);
        }
      }

      const trackingNumber = `SC-TRK-${Math.floor(1000000000 + Math.random() * 9000000000)}`;
      const carrier = 'Shop Cart Express';
      const estDate = new Date();
      estDate.setDate(estDate.getDate() + (shippingSpeed === 'express' ? 2 : 4));
      const estimatedDeliveryISO = estDate.toISOString();
      const initialMilestones = createInitialShipmentMilestones(new Date(), false, normalizedPaymentMethod);

      const cleanLandmark = typeof landmark === 'string' ? landmark.trim() : '';
      const shippingAddressObj = {
        fullName: cleanCustomerName,
        phone: cleanPhone,
        email: cleanCustomerEmail,
        flatHouseNumber: cleanFlatHouse || undefined,
        buildingApartment: cleanBuilding || undefined,
        houseBuilding: cleanHouse,
        streetArea: cleanStreet,
        street: `${cleanHouse}, ${cleanStreet}`,
        apartment: cleanBuilding || cleanHouse,
        city: cleanCity,
        district: cleanDistrict || undefined,
        state: cleanState,
        postalCode: cleanPin,
        pinCode: cleanPin,
        landmark: cleanLandmark,
        deliveryInstructions: (deliveryInstructions || '').trim(),
        country: country || 'India',
        shippingSpeed,
        paymentMethod: normalizedPaymentMethod,
      };

      const verifiedUserId: string | null = verifiedAuthUser?.id || null;
      const resolvedGuestEmail: string | null = verifiedUserId ? null : cleanCustomerEmail;

      const desiredOrderStatus = isWhatsappCheckout ? 'pending_confirmation' : 'order_placed';
      const desiredPaymentStatus = isWhatsappCheckout ? 'not_required_yet' : 'pending_admin_verification';

      // Direct table schema columns on public.orders (shipping_speed lives inside shipping_address JSONB, not as a column)
      const directOrderInsertPayload: Record<string, any> = {
        order_number: cleanOrderNumber,
        user_id: verifiedUserId,
        guest_email: resolvedGuestEmail,
        customer_name: cleanCustomerName,
        customer_email: cleanCustomerEmail,
        customer_phone: cleanPhone,
        status: desiredOrderStatus,
        payment_method: normalizedPaymentMethod,
        payment_status: desiredPaymentStatus,
        subtotal: authoritativeSubtotal,
        discount_amount: authoritativeDiscount,
        shipping_fee: authoritativeShippingFee,
        tax_amount: authoritativeTaxAmount,
        total_amount: authoritativeTotalAmount,
        coupon_code: normalizedCoupon,
        shipping_address: shippingAddressObj,
        customer_notes: customerNotes || null,
        tracking_number: trackingNumber,
        carrier,
        estimated_delivery_date: estimatedDeliveryISO,
        shipment_updates: initialMilestones,
        status_history: [
          {
            status: desiredOrderStatus,
            changedAt: new Date().toISOString(),
            changedBy: cleanCustomerName,
            note: isWhatsappCheckout
              ? 'Order saved as Pending Confirmation via WhatsApp Checkout'
              : 'Order placed successfully',
          },
        ],
        is_archived_by_admin: false,
        is_hidden_by_customer: false,
      };

      // RPC payload passes shipping_speed for authoritative server-side fee verification inside create_complete_order
      const rpcOrderPayload = {
        ...directOrderInsertPayload,
        shipping_speed: shippingSpeed,
      };

      const paymentRawDetails = {
        customerName: cleanCustomerName,
        customerEmail: cleanCustomerEmail,
        customerPhone: cleanPhone,
        upiTransactionRef: cleanUtr || null,
        paymentMethod: normalizedPaymentMethod,
        submittedAt: new Date().toISOString(),
        screenshotUrl: finalScreenshotUrl || null,
        aiAnalysis: trustedAiAnalysis,
        shippingAddress: shippingAddressObj,
        status: isWhatsappCheckout
          ? 'Pending Confirmation via WhatsApp Order (payment not required yet)'
          : 'Awaiting Bank Ledger Verification by Administrator',
      };

      let savedOrderStatus = desiredOrderStatus;
      let savedPaymentStatus = desiredPaymentStatus;

      let { data: rpcResult, error: rpcErr } = await activeSupabaseAdmin.rpc('create_complete_order', {
        p_order: rpcOrderPayload,
        p_items: authoritativeItems.map((item) => ({
          product_id: item.productId,
          product_name: item.productName,
          unit_price: item.unitPrice,
          quantity: item.quantity,
          total_price: item.totalPrice,
          selected_color: item.selectedColor,
          selected_size: item.selectedSize,
        })),
        p_payment: {
          payment_method: normalizedPaymentMethod,
          amount: authoritativeTotalAmount,
          payment_status: desiredPaymentStatus,
          transaction_reference: cleanUtr || null,
          screenshot_url: finalScreenshotUrl || null,
          ai_analysis: trustedAiAnalysis,
          ai_confidence_score: trustedAiAnalysis?.confidence_score ?? null,
          ai_recommendation: trustedAiAnalysis?.recommended_action || null,
          suspicious_indicators: trustedAiAnalysis?.suspicious_indicators || [],
          raw_details: paymentRawDetails,
        },
      });

      if (rpcErr || !rpcResult?.order_id) {
        console.error('[orders/create] create_complete_order RPC error/empty result:', {
          orderNumber: cleanOrderNumber,
          code: (rpcErr as any)?.code,
          message: rpcErr?.message,
          details: (rpcErr as any)?.details,
          hint: (rpcErr as any)?.hint,
          rpcResult,
        });
      }

      const rpcErrMsg = rpcErr?.message || '';
      const rpcErrCode = String((rpcErr as any)?.code || '');
      const isLegacyRpcIncompatible =
        isWhatsappCheckout &&
        (rpcErr || !rpcResult?.order_id) &&
        rpcErrCode !== '23505' &&
        rpcErrCode !== '42501' &&
        (rpcErrCode === '23514' ||
          /unsupported payment method|12-character|invalid upi utr|transaction reference|utr.*required|invalid initial order status|invalid initial payment status|user account or profile does not exist|stock_quantity|gst configuration error|gst_rate is not configured|requires an explicit gst rate|deduct_product_inventory|does not exist|could not find the function|check constraint|orders_status_check|payment_status/i.test(
            rpcErrMsg
          ));

      // Safe backward-compatible fallback when live Supabase RPC or CHECK constraints have not yet executed multi_customer_orders_fix.sql
      if (isLegacyRpcIncompatible) {
        console.warn('[orders/create] Using direct Supabase fallback for WhatsApp order:', cleanOrderNumber);

        let insertPayload: Record<string, any> = { ...directOrderInsertPayload };
        let insertedOrder: any = null;
        let orderInsertErr: any = null;

        for (let attempt = 0; attempt < 5; attempt++) {
          const insertRes = await activeSupabaseAdmin
            .from('orders')
            .insert(insertPayload)
            .select('id')
            .single();
          insertedOrder = insertRes.data;
          orderInsertErr = insertRes.error;
          if (!orderInsertErr && insertedOrder?.id) {
            savedOrderStatus = insertPayload.status || desiredOrderStatus;
            savedPaymentStatus = insertPayload.payment_status || desiredPaymentStatus;
            break;
          }

          const errMessage = String(orderInsertErr?.message || '');
          const errCode = String(orderInsertErr?.code || '');

          // Gracefully adapt to legacy CHECK constraint before SQL migration is applied
          if (errCode === '23514' || /check constraint/i.test(errMessage)) {
            let adapted = false;
            if (insertPayload.status === 'pending_confirmation') {
              insertPayload = { ...insertPayload, status: 'order_placed' };
              adapted = true;
            }
            if (insertPayload.payment_status === 'not_required_yet') {
              insertPayload = { ...insertPayload, payment_status: 'pending_admin_verification' };
              adapted = true;
            }
            if (adapted) continue;
          }

          const missingColMatch = errMessage.match(
            /Could not find the '([^']+)' column|column "([^"]+)" of relation "orders" does not exist/i
          );
          const missingCol = missingColMatch?.[1] || missingColMatch?.[2];
          if (missingCol && Object.prototype.hasOwnProperty.call(insertPayload, missingCol)) {
            const nextPayload = { ...insertPayload };
            delete nextPayload[missingCol];
            insertPayload = nextPayload;
            continue;
          }
          break;
        }

        if (orderInsertErr || !insertedOrder?.id) {
          console.error('[orders/create] Direct order insert failed:', {
            orderNumber: cleanOrderNumber,
            code: orderInsertErr?.code,
            message: orderInsertErr?.message,
            details: orderInsertErr?.details,
            hint: orderInsertErr?.hint,
          });
          const code = orderInsertErr?.code;
          const msg = orderInsertErr?.message || 'Failed to save WhatsApp order.';
          if (code === '23505' || /duplicate|unique/i.test(msg)) {
            return res.status(409).json({
              success: false,
              error: `Duplicate Order Number: Order "${cleanOrderNumber}" already exists.`,
              code: '23505',
            });
          }
          return res.status(500).json({
            success: false,
            error: msg,
            code: code || 'ORDER_INSERT_FAILED',
          });
        }

        const fallbackOrderId = String(insertedOrder.id);

        const { error: itemsInsertErr } = await activeSupabaseAdmin
          .from('order_items')
          .insert(
            authoritativeItems.map((item) => ({
              order_id: fallbackOrderId,
              product_id: item.productId,
              product_name: item.productName,
              unit_price: item.unitPrice,
              quantity: item.quantity,
              total_price: item.totalPrice,
              selected_color: item.selectedColor,
              selected_size: item.selectedSize,
            }))
          );

        if (itemsInsertErr) {
          console.error('[orders/create] Fallback order_items insert failed:', itemsInsertErr);
          await activeSupabaseAdmin.from('orders').delete().eq('id', fallbackOrderId);
          return res.status(500).json({
            success: false,
            error: itemsInsertErr.message || 'Failed to persist order items.',
            code: (itemsInsertErr as any)?.code || 'ORDER_ITEMS_INSERT_FAILED',
          });
        }

        // Deduct inventory once per distinct product_id using canonical 4-arg RPC (with safe 2-arg fallback for older DBs)
        for (const [pId, totalQty] of qtyByProduct.entries()) {
          let { data: deducted, error: stockErr } = await activeSupabaseAdmin.rpc('deduct_product_inventory', {
            p_product_id: pId,
            p_quantity: totalQty,
            p_order_number: cleanOrderNumber,
            p_order_id: fallbackOrderId,
          });

          if (
            stockErr &&
            /could not find the function|does not exist/i.test(stockErr.message || '')
          ) {
            const legacyStockRes = await activeSupabaseAdmin.rpc('deduct_product_inventory', {
              p_product_id: pId,
              p_quantity: totalQty,
            });
            deducted = legacyStockRes.data;
            stockErr = legacyStockRes.error;
          }

          if (stockErr || deducted === false) {
            console.error('[orders/create] Fallback inventory deduction failed:', {
              productId: pId,
              totalQty,
              deducted,
              stockErr,
            });
            await activeSupabaseAdmin.from('order_items').delete().eq('order_id', fallbackOrderId);
            await activeSupabaseAdmin.from('orders').delete().eq('id', fallbackOrderId);
            const errText = stockErr?.message || `Insufficient stock or duplicate inventory deduction for product ${pId}.`;
            const mappedStatus = /insufficient stock/i.test(errText) || deducted === false ? 400 : 500;
            return res.status(mappedStatus).json({
              success: false,
              code: mappedStatus === 400 ? 'INSUFFICIENT_STOCK' : 'INVENTORY_DEDUCTION_FAILED',
              error: errText,
            });
          }
        }

        // Persist WhatsApp payment_records row (with safe fallback to pending_admin_verification if legacy CHECK constraint active)
        let { error: payInsErr } = await activeSupabaseAdmin.from('payment_records').insert({
          order_id: fallbackOrderId,
          payment_method: normalizedPaymentMethod,
          amount: authoritativeTotalAmount,
          currency: 'INR',
          payment_status: savedPaymentStatus,
          transaction_reference: null,
          raw_details: paymentRawDetails,
        });
        if (payInsErr && savedPaymentStatus === 'not_required_yet' && /check constraint|23514/i.test(`${payInsErr.code || ''} ${payInsErr.message || ''}`)) {
          const retryPay = await activeSupabaseAdmin.from('payment_records').insert({
            order_id: fallbackOrderId,
            payment_method: normalizedPaymentMethod,
            amount: authoritativeTotalAmount,
            currency: 'INR',
            payment_status: 'pending_admin_verification',
            transaction_reference: null,
            raw_details: paymentRawDetails,
          });
          payInsErr = retryPay.error;
        }
        if (payInsErr) {
          console.warn(
            '[orders/create] Non-fatal payment_records insert warning (apply multi_customer_orders_fix.sql to enable WhatsApp payment audit rows):',
            payInsErr.message
          );
        }

        rpcResult = {
          success: true,
          order_id: fallbackOrderId,
          order_number: cleanOrderNumber,
          subtotal: authoritativeSubtotal,
          discount_amount: authoritativeDiscount,
          shipping_fee: authoritativeShippingFee,
          tax_amount: authoritativeTaxAmount,
          total_amount: authoritativeTotalAmount,
        };
        rpcErr = null;
      }

      if (rpcErr || !rpcResult?.order_id) {
        const errMsg = rpcErr?.message || 'Atomic order creation failed.';
        const errCode = (rpcErr as any)?.code;
        const errDetails = (rpcErr as any)?.details;
        const isDuplicate =
          errCode === '23505' ||
          /duplicate|already recorded|already exists|unique/i.test(errMsg);

        if (isDuplicate) {
          if (cleanUtr && /transaction reference|utr|idx_payment_records_unique_utr/i.test(errMsg)) {
            recordedUtrMemory.add(cleanUtr);
          }
          return res.status(409).json({
            success: false,
            error: cleanUtr && /transaction reference|utr|idx_payment_records_unique_utr/i.test(errMsg)
              ? `Duplicate UTR Reference: The 12-character transaction ID "${cleanUtr}" has already been submitted for another order.`
              : `Duplicate Order Number: Order "${cleanOrderNumber}" already exists.`,
            code: errCode || '23505',
          });
        }

        if (
          errCode === '22023' ||
          /insufficient stock|mismatch|invalid|inactive|unsupported|required/i.test(errMsg)
        ) {
          return res.status(400).json({
            success: false,
            error: errMsg,
            code: errCode || 'ORDER_VALIDATION_ERROR',
            details: errDetails,
          });
        }

        return res.status(500).json({
          success: false,
          error: errMsg,
          code: errCode || 'ORDER_CREATION_FAILED',
          details: errDetails,
        });
      }

      const orderId = String(rpcResult.order_id);
      const serverSubtotal = roundCurrency(Number(rpcResult.subtotal ?? authoritativeSubtotal));
      const serverDiscount = roundCurrency(Number(rpcResult.discount_amount ?? authoritativeDiscount));
      const serverShippingFee = roundCurrency(Number(rpcResult.shipping_fee ?? authoritativeShippingFee));
      const serverTaxAmount = roundCurrency(Number(rpcResult.tax_amount ?? authoritativeTaxAmount));
      const serverTotalAmount = roundCurrency(Number(rpcResult.total_amount ?? authoritativeTotalAmount));

      if (cleanUtr) {
        recordedUtrMemory.add(cleanUtr);
      }

      const fullOrderRecord = {
        id: orderId,
        order_number: cleanOrderNumber,
        user_id: verifiedUserId,
        guest_email: resolvedGuestEmail,
        customer_name: cleanCustomerName,
        customer_email: cleanCustomerEmail,
        customer_phone: cleanPhone,
        status: savedOrderStatus,
        subtotal: serverSubtotal,
        discount_amount: serverDiscount,
        shipping_fee: serverShippingFee,
        tax_amount: serverTaxAmount,
        total_amount: serverTotalAmount,
        coupon_code: normalizedCoupon,
        shipping_address: shippingAddressObj,
        customer_notes: customerNotes || null,
        tracking_number: trackingNumber,
        carrier,
        estimated_delivery_date: estimatedDeliveryISO,
        shipment_updates: initialMilestones,
        paymentMethod: normalizedPaymentMethod,
        paymentStatus: savedPaymentStatus,
        transactionReference: cleanUtr || null,
        screenshot_url: finalScreenshotUrl || null,
        ai_analysis: trustedAiAnalysis,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        order_items: authoritativeItems.map((item, idx) => ({
          id: `item-${orderId}-${idx + 1}`,
          order_id: orderId,
          product_id: item.productId,
          product_name: item.productName,
          product_image: item.productImage,
          unit_price: item.unitPrice,
          quantity: item.quantity,
          total_price: item.totalPrice,
          line_total: item.totalPrice,
          selected_color: item.selectedColor,
          selected_size: item.selectedSize,
        })),
        payment_records: [
          {
            id: `pay-${orderId}`,
            order_id: orderId,
            payment_method: normalizedPaymentMethod,
            amount: serverTotalAmount,
            currency: 'INR',
            payment_status: savedPaymentStatus,
            transaction_reference: cleanUtr || null,
            screenshot_url: finalScreenshotUrl || null,
            ai_analysis: trustedAiAnalysis,
            ai_confidence_score: trustedAiAnalysis?.confidence_score ?? null,
            ai_recommendation: trustedAiAnalysis?.recommended_action || null,
            suspicious_indicators: trustedAiAnalysis?.suspicious_indicators || [],
            created_at: new Date().toISOString(),
          },
        ],
      };

      serverOrdersStore.set(cleanOrderNumber, fullOrderRecord);
      saveOrdersToDisk();

      return res.status(201).json({
        success: true,
        order: {
          id: orderId,
          order_number: cleanOrderNumber,
          user_id: verifiedUserId,
          status: savedOrderStatus,
          db_status: savedOrderStatus,
          status_label: 'Pending Confirmation',
          tracking_number: trackingNumber,
          carrier,
          estimated_delivery_date: estimatedDeliveryISO,
          payment_method: normalizedPaymentMethod,
          payment_status: savedPaymentStatus,
          subtotal: serverSubtotal,
          discount_amount: serverDiscount,
          shipping_fee: serverShippingFee,
          tax_amount: serverTaxAmount,
          total_amount: serverTotalAmount,
        },
        orderId,
        orderNumber: cleanOrderNumber,
        userId: verifiedUserId,
        status: savedOrderStatus,
        dbStatus: savedOrderStatus,
        statusLabel: 'Pending Confirmation',
        trackingNumber,
        carrier,
        estimatedDeliveryDate: estimatedDeliveryISO,
        paymentStatus: savedPaymentStatus,
        transactionReference: cleanUtr || null,
        screenshotUrl: finalScreenshotUrl || null,
        aiAnalysis: trustedAiAnalysis,
        pricing: {
          subtotal: serverSubtotal,
          discountAmount: serverDiscount,
          shippingFee: serverShippingFee,
          taxAmount: serverTaxAmount,
          hasConfiguredGst,
          totalAmount: serverTotalAmount,
          couponCode: normalizedCoupon,
          shippingSpeed,
        },
        isStoredInSupabase: true,
        message: isWhatsappCheckout
          ? 'Order saved as Pending Confirmation. Continue on WhatsApp to confirm and receive payment instructions.'
          : 'Order created successfully. Details recorded for administrative verification.',
      });
    } catch (err: any) {
      console.error('Exception in /api/orders/create:', err);
      if (res.headersSent || res.writableEnded) {
        return;
      }
      const { status, payload } = buildJsonErrorPayload(err, 'INTERNAL_SERVER_ERROR');
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      return res.status(status).send(safeJsonStringify(payload));
    } finally {
      if (acquiredOrderLock) inFlightOrderNumbers.delete(acquiredOrderLock);
      if (acquiredUtrLock) inFlightUtrs.delete(acquiredUtrLock);
    }
  });

  // ---------------------------------------------------------------------------
  // PRODUCT MANAGEMENT APIS (Public & Admin)
  // ---------------------------------------------------------------------------
  app.get('/api/products', async (_req: Request, res: Response) => {
    try {
      if (supabase) {
        const { data, error } = await supabase
          .from('products')
          .select('*, inventory(stock_count)')
          .eq('is_active', true)
          .order('created_at', { ascending: false });

        if (!error && data) {
          return res.json({ products: data, source: 'supabase' });
        }
      }
      return res.json({ products: [], source: 'fallback' });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  app.get('/api/admin/products', async (req: Request, res: Response) => {
    try {
      const adminDb = (req as any).adminSupabase;
      if (adminDb) {
        const { data, error } = await adminDb
          .from('products')
          .select('*, inventory(stock_count)')
          .order('created_at', { ascending: false });

        if (!error && data) {
          return res.json({ products: data, source: 'supabase' });
        }
        if (error) {
          return res.status(500).json({ error: error.message });
        }
      }
      return res.status(503).json({ error: 'Database connection unavailable for administrative products query.' });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/admin/products', async (req: Request, res: Response) => {
    try {
      const adminDb = (req as any).adminSupabase;
      if (!adminDb) {
        return res.status(503).json({ error: 'Supabase client is not initialized for admin session' });
      }

      const { productRow, stock = 10 } = req.body;
      if (!productRow || !productRow.name) {
        return res.status(400).json({ error: 'Missing required product information' });
      }

      const rawGst = productRow.gst_rate;
      const numericGst = rawGst === undefined || rawGst === null || rawGst === '' ? null : Number(rawGst);
      if (numericGst === null || !Number.isFinite(numericGst) || numericGst < 0 || numericGst > 100) {
        return res.status(400).json({ error: 'An explicit gst_rate between 0 and 100 is required for every product.' });
      }

      const numericStock = Math.max(0, Math.floor(Number(stock) || 0));
      const prodId = productRow.id || `eko-prod-${Date.now()}`;
      const payload: Record<string, any> = {
        ...productRow,
        gst_rate: numericGst,
        id: prodId,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      let { data: inserted, error: prodErr } = await adminDb
        .from('products')
        .insert(payload)
        .select('*, inventory(stock_count)')
        .maybeSingle();

      // Gracefully retry without optional 'sku' if migration hasn't added the column yet
      if (prodErr && /'sku'|column "sku"/i.test(prodErr.message || '') && 'sku' in payload) {
        const retryPayload = { ...payload };
        delete retryPayload.sku;
        const retryRes = await adminDb
          .from('products')
          .insert(retryPayload)
          .select('*, inventory(stock_count)')
          .maybeSingle();
        inserted = retryRes.data;
        prodErr = retryRes.error;
      }

      if (prodErr) {
        return res.status(400).json({ error: prodErr.message });
      }

      await adminDb.from('inventory').upsert(
        {
          product_id: prodId,
          stock_count: numericStock,
          low_stock_threshold: 5,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'product_id' }
      );

      return res.json({ success: true, product: inserted || payload });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // Authenticated Admin Product Image Upload strictly to Supabase Storage ('product-images' bucket)
  app.post('/api/admin/products/upload-image', async (req: Request, res: Response) => {
    try {
      const storageClient = supabaseAdmin || (req as any).adminSupabase;
      if (!storageClient) {
        return res.status(503).json({
          success: false,
          error: 'Supabase Storage is not configured on the server.',
        });
      }

      const { fileName, contentType, base64Data, productId = 'catalog', slotIndex = 0 } = req.body || {};
      const normalizedMime = String(contentType || '').toLowerCase().trim();
      const allowedMimes: Record<string, string> = {
        'image/jpeg': 'jpg',
        'image/jpg': 'jpg',
        'image/png': 'png',
        'image/webp': 'webp',
      };
      if (!allowedMimes[normalizedMime]) {
        return res.status(400).json({
          success: false,
          error: `Unsupported image format "${normalizedMime || 'unknown'}". Only JPG, PNG, and WEBP are allowed.`,
        });
      }

      if (typeof base64Data !== 'string' || !base64Data.trim()) {
        return res.status(400).json({ success: false, error: 'Image file payload is required.' });
      }

      const rawBase64 = base64Data.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/i, '').trim();
      const fileBuffer = Buffer.from(rawBase64, 'base64');
      const maxBytes = 5 * 1024 * 1024;
      if (!fileBuffer.length || fileBuffer.length > maxBytes) {
        return res.status(400).json({
          success: false,
          error: 'Image size must be between 1 byte and 5 MB.',
        });
      }

      // Ensure public product-images bucket exists (idempotent, never deletes existing objects)
      if (supabaseAdmin) {
        const { data: buckets } = await supabaseAdmin.storage.listBuckets();
        const exists = Array.isArray(buckets) && buckets.some((b: any) => b.id === 'product-images');
        if (!exists) {
          await supabaseAdmin.storage.createBucket('product-images', {
            public: true,
            fileSizeLimit: maxBytes,
            allowedMimeTypes: ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'],
          });
        }
      }

      const safeProdSlug = String(productId || 'catalog').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
      const safeSlot = Number.isFinite(Number(slotIndex)) ? Math.max(0, Math.floor(Number(slotIndex))) : 0;
      const extFromName = String(fileName || '').split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '');
      const ext = extFromName && ['jpg', 'jpeg', 'png', 'webp'].includes(extFromName)
        ? extFromName
        : allowedMimes[normalizedMime];
      const objectPath = `products/${safeProdSlug}/slot-${safeSlot}-${Date.now()}.${ext}`;

      const { data: uploaded, error: uploadErr } = await storageClient.storage
        .from('product-images')
        .upload(objectPath, fileBuffer, {
          cacheControl: '3600',
          upsert: true,
          contentType: normalizedMime,
        });

      if (uploadErr || !uploaded?.path) {
        return res.status(500).json({
          success: false,
          error: uploadErr?.message || 'Failed to upload product image to Supabase Storage.',
        });
      }

      const { data: pubData } = storageClient.storage
        .from('product-images')
        .getPublicUrl(uploaded.path);

      if (!pubData?.publicUrl) {
        return res.status(500).json({
          success: false,
          error: 'Image uploaded but public URL could not be resolved from Supabase Storage.',
        });
      }

      return res.json({
        success: true,
        url: pubData.publicUrl,
        path: uploaded.path,
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Unexpected error uploading product image.',
      });
    }
  });

  app.patch('/api/admin/products/:id', async (req: Request, res: Response) => {
    try {
      const adminDb = (req as any).adminSupabase;
      if (!adminDb) {
        return res.status(503).json({ error: 'Supabase client is not initialized for admin session' });
      }
      const productId = req.params.id;
      const { productRow, stock } = req.body || {};

      if (!productRow && stock === undefined) {
        return res.status(400).json({ error: 'No product fields or stock value provided for update.' });
      }

      let updatedProduct = null;
      if (productRow) {
        const { id: _ignoreId, created_at: _ignoreCreatedAt, ...safeFields } = productRow;
        if ('gst_rate' in safeFields) {
          const parsedGst =
            safeFields.gst_rate === null || safeFields.gst_rate === ''
              ? null
              : Number(safeFields.gst_rate);
          if (parsedGst === null || !Number.isFinite(parsedGst) || parsedGst < 0 || parsedGst > 100) {
            return res.status(400).json({ error: 'gst_rate must be a valid percentage between 0 and 100.' });
          }
          safeFields.gst_rate = parsedGst;
        }
        let { data, error } = await adminDb
          .from('products')
          .update({
            ...safeFields,
            updated_at: new Date().toISOString(),
          })
          .eq('id', productId)
          .select('*, inventory(stock_count)')
          .maybeSingle();

        if (error && /'sku'|column "sku"/i.test(error.message || '') && 'sku' in safeFields) {
          const retryFields = { ...safeFields };
          delete retryFields.sku;
          const retryRes = await adminDb
            .from('products')
            .update({
              ...retryFields,
              updated_at: new Date().toISOString(),
            })
            .eq('id', productId)
            .select('*, inventory(stock_count)')
            .maybeSingle();
          data = retryRes.data;
          error = retryRes.error;
        }

        if (error) {
          return res.status(400).json({ error: error.message });
        }
        if (!data) {
          return res.status(404).json({ error: `Product "${productId}" was not found or could not be updated.` });
        }
        updatedProduct = data;
      }

      if (stock !== undefined) {
        const numericStock = Math.floor(Number(stock));
        if (!Number.isFinite(numericStock) || numericStock < 0) {
          return res.status(400).json({ error: 'Stock count must be a non-negative integer.' });
        }
        const { error: invErr } = await adminDb.from('inventory').upsert(
          {
            product_id: productId,
            stock_count: numericStock,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'product_id' }
        );
        if (invErr) {
          return res.status(400).json({ error: invErr.message });
        }
      }

      return res.json({ success: true, product: updatedProduct });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  app.delete('/api/admin/products/:id', async (req: Request, res: Response) => {
    try {
      const adminDb = (req as any).adminSupabase;
      if (!adminDb) {
        return res.status(503).json({ error: 'Database client is not initialized for admin session.' });
      }
      const productId = String(req.params.id || '').trim();
      if (!productId) {
        return res.status(400).json({ error: 'Invalid product ID.' });
      }

      // Preserve historical customer orders: block hard deletion if referenced by any order_items row
      const { data: linkedItems, error: refErr } = await adminDb
        .from('order_items')
        .select('id')
        .eq('product_id', productId)
        .limit(1);

      if (refErr) {
        return res.status(500).json({ error: `Unable to verify product order history: ${refErr.message}` });
      }

      if (Array.isArray(linkedItems) && linkedItems.length > 0) {
        return res.status(409).json({
          success: false,
          code: 'PRODUCT_IN_EXISTING_ORDERS',
          error:
            'This product is linked to existing customer orders and cannot be permanently deleted. Archive or deactivate it instead to hide it from the storefront while preserving order history.',
        });
      }

      try {
        await adminDb.from('inventory').delete().eq('product_id', productId);
      } catch {
        // ignore missing inventory row
      }
      const { error } = await adminDb.from('products').delete().eq('id', productId);
      if (error) {
        return res.status(400).json({ error: error.message });
      }
      return res.json({ success: true, deletedProductId: productId });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  app.patch('/api/admin/inventory/:productId', async (req: Request, res: Response) => {
    try {
      const adminDb = (req as any).adminSupabase;
      if (!adminDb) {
        return res.status(503).json({ error: 'Supabase client is not initialized for admin session' });
      }
      const { productId } = req.params;
      const stockCount = Number(req.body?.stock_count);
      if (!Number.isInteger(stockCount) || stockCount < 0) {
        return res.status(400).json({ error: 'stock_count must be a non-negative integer.' });
      }

      const { data, error } = await adminDb
        .from('inventory')
        .upsert(
          {
            product_id: productId,
            stock_count: stockCount,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'product_id' }
        )
        .select()
        .maybeSingle();

      if (error) {
        return res.status(400).json({ error: error.message });
      }

      return res.json({ success: true, inventory: data });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/admin/inventory/deduct', async (req: Request, res: Response) => {
    try {
      const { productId, quantity, orderNumber } = req.body || {};
      const cleanProductId = typeof productId === 'string' ? productId.trim() : '';
      const cleanOrderNumber = typeof orderNumber === 'string' ? orderNumber.trim() : '';
      const qty = Number(quantity);

      if (!cleanProductId || !Number.isInteger(qty) || qty <= 0) {
        return res.status(400).json({ error: 'Valid productId and a positive integer quantity are required.' });
      }

      if (!cleanOrderNumber || cleanOrderNumber.length < 3) {
        return res.status(400).json({
          error: 'A valid orderNumber (minimum 3 characters) is required for idempotent inventory deduction.',
        });
      }

      if (supabaseAdmin) {
        const { data, error } = await supabaseAdmin.rpc('deduct_product_inventory', {
          p_product_id: cleanProductId,
          p_quantity: qty,
          p_order_number: cleanOrderNumber,
          p_order_id: null,
        });

        if (error) {
          return res.status(400).json({ error: error.message });
        }
        if (data === false) {
          return res.status(409).json({ error: 'Insufficient stock or duplicate order deduction.' });
        }
        return res.json({ success: true, deducted: true });
      }

      const adminDb = (req as any).adminSupabase;
      if (!adminDb) {
        return res.status(503).json({ error: 'Admin database client unavailable.' });
      }

      const { data: currentInv, error: fetchErr } = await adminDb
        .from('inventory')
        .select('stock_count')
        .eq('product_id', cleanProductId)
        .maybeSingle();

      if (fetchErr || !currentInv) {
        return res.status(404).json({ error: `Inventory record not found for product ${cleanProductId}` });
      }
      if (currentInv.stock_count < qty) {
        return res.status(409).json({ error: 'Insufficient stock to deduct requested quantity.' });
      }

      const { error: updErr } = await adminDb
        .from('inventory')
        .update({
          stock_count: currentInv.stock_count - qty,
          updated_at: new Date().toISOString(),
        })
        .eq('product_id', cleanProductId)
        .gte('stock_count', qty);

      if (updErr) {
        return res.status(400).json({ error: updErr.message });
      }

      return res.json({ success: true, deducted: true, remainingStock: currentInv.stock_count - qty });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // ---------------------------------------------------------------------------
  // CUSTOMER SUPPORT & CONTACT INQUIRIES API
  // ---------------------------------------------------------------------------
  app.post('/api/contact', async (req: Request, res: Response) => {
    try {
      const { fullName, email, phone, subject, message, hp_field } = req.body || {};

      if (hp_field) {
        return res.status(200).json({ success: true, message: 'Message received.' });
      }

      if (!fullName || typeof fullName !== 'string' || fullName.trim().length < 2) {
        return res.status(400).json({ error: 'Please enter your full name (at least 2 characters).' });
      }

      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!email || typeof email !== 'string' || !emailRegex.test(email.trim())) {
        return res.status(400).json({ error: 'Please provide a valid email address.' });
      }

      if (!phone || typeof phone !== 'string' || phone.trim().length < 7) {
        return res.status(400).json({ error: 'Please provide a valid contact phone number.' });
      }

      if (!subject || typeof subject !== 'string' || subject.trim().length < 2) {
        return res.status(400).json({ error: 'Please specify an inquiry subject.' });
      }

      if (!message || typeof message !== 'string' || message.trim().length < 5) {
        return res.status(400).json({ error: 'Please enter a message of at least 5 characters.' });
      }

      const ticketId = `TKT-${Date.now().toString().slice(-6)}`;
      const timestamp = new Date().toISOString();

      const contactRecord = {
        ticketId,
        fullName: fullName.trim(),
        email: email.trim(),
        phone: phone.trim(),
        subject: subject.trim(),
        message: message.trim(),
        targetRecipient: SUPPORT_EMAIL,
        createdAt: timestamp,
        status: 'received',
        ip: req.ip || req.headers['x-forwarded-for'] || 'unknown',
      };

      saveContactMessage(contactRecord);

      if (supabase) {
        try {
          await supabase.from('contact_messages').insert({
            ticket_id: ticketId,
            full_name: contactRecord.fullName,
            email: contactRecord.email,
            phone: contactRecord.phone,
            subject: contactRecord.subject,
            message: contactRecord.message,
            created_at: timestamp,
          });
        } catch {
          // Table might not exist yet, non-fatal
        }
      }

      let emailDelivered = false;
      let emailNotice = '';

      const smtpHost = process.env.SMTP_HOST;
      const smtpUser = process.env.SMTP_USER;
      const smtpPass = process.env.SMTP_PASS;
      const smtpPort = Number(process.env.SMTP_PORT) || 587;

      if (smtpHost && smtpUser && smtpPass) {
        try {
          const transporter = nodemailer.createTransport({
            host: smtpHost,
            port: smtpPort,
            secure: smtpPort === 465,
            auth: {
              user: smtpUser,
              pass: smtpPass,
            },
          });

          await transporter.sendMail({
            from: `"Shopcart Customer Support" <${smtpUser}>`,
            to: SUPPORT_EMAIL,
            replyTo: contactRecord.email,
            subject: `[${ticketId}] ${contactRecord.subject} - from ${contactRecord.fullName}`,
            text: `New Shopcart Customer Inquiry\n\nTicket: ${ticketId}\nDate: ${timestamp}\nFrom: ${contactRecord.fullName}\nEmail: ${contactRecord.email}\nPhone: ${contactRecord.phone}\nSubject: ${contactRecord.subject}\n\nMessage:\n${contactRecord.message}\n`,
            html: `
              <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 12px;">
                <h2 style="color: #0b5c37; margin-bottom: 4px;">Shopcart Support Notification</h2>
                <p style="color: #64748b; font-size: 13px; margin-top: 0;">Ticket <strong>#${ticketId}</strong> &bull; Received ${new Date(timestamp).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}</p>
                <div style="background-color: #f8fafc; padding: 14px; border-radius: 8px; margin: 16px 0; font-size: 14px;">
                  <p style="margin: 4px 0;"><strong>Customer Name:</strong> ${contactRecord.fullName}</p>
                  <p style="margin: 4px 0;"><strong>Email:</strong> <a href="mailto:${contactRecord.email}">${contactRecord.email}</a></p>
                  <p style="margin: 4px 0;"><strong>Phone:</strong> <a href="tel:${contactRecord.phone}">${contactRecord.phone}</a></p>
                  <p style="margin: 4px 0;"><strong>Subject:</strong> ${contactRecord.subject}</p>
                </div>
                <div style="padding: 14px; border-left: 4px solid #0b5c37; background-color: #f0fdf4; margin: 16px 0;">
                  <h4 style="margin: 0 0 8px 0; color: #166534;">Message:</h4>
                  <p style="margin: 0; font-size: 14px; line-height: 1.6; color: #1e293b; white-space: pre-wrap;">${contactRecord.message}</p>
                </div>
                <p style="font-size: 12px; color: #94a3b8; margin-top: 24px;">Shopcart Distribution Centre: Kondotty, Malappuram, Kerala, India &bull; Support: ${SUPPORT_PHONE}</p>
              </div>
            `,
          });
          emailDelivered = true;
          emailNotice = `Direct email successfully delivered to ${SUPPORT_EMAIL}.`;
        } catch (smtpErr: any) {
          console.warn('Nodemailer SMTP dispatch warning:', smtpErr?.message);
          emailNotice = `Ticket logged. Target recipient: ${SUPPORT_EMAIL}`;
        }
      } else {
        emailNotice = `Ticket recorded and routed to ${SUPPORT_EMAIL}.`;
      }

      return res.json({
        success: true,
        ticketId,
        timestamp,
        recipient: SUPPORT_EMAIL,
        phone: SUPPORT_PHONE,
        emailDelivered,
        message: `Your message has been received! Ticket #${ticketId} dispatched to ${SUPPORT_EMAIL}. Our support concierge will respond promptly.`,
        emailNotice,
      });
    } catch (err: any) {
      console.error('Error handling contact message:', err);
      return res.status(500).json({ error: err.message || 'Failed to submit contact message' });
    }
  });

  // ---------------------------------------------------------------------------
  // ADMIN ORDERS & CUSTOMERS MANAGEMENT APIS
  // Returns ALL customers' orders and profiles across all accounts (never filtered by admin user_id).
  // ---------------------------------------------------------------------------
  app.get('/api/admin/customers', async (req: Request, res: Response) => {
    try {
      const adminDb = (req as any).adminSupabase;
      if (!adminDb) {
        return res.status(503).json({
          success: false,
          error: 'Database connection unavailable for administrative customers query.',
        });
      }

      const { data, error } = await adminDb
        .from('profiles')
        .select('id, email, full_name, phone, role, avatar_url, shipping_address, created_at, updated_at')
        .order('created_at', { ascending: false });

      if (error) {
        const mapped = mapAdminDbError(error, 'Failed to fetch customer directory', Boolean(activeSupabaseAdmin));
        return res.status(mapped.status).json({
          success: false,
          error: mapped.message,
        });
      }

      return res.json({
        success: true,
        count: (data || []).length,
        customers: data || [],
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err.message || 'Failed to fetch customer directory',
      });
    }
  });

  app.get('/api/admin/orders', async (req: Request, res: Response) => {
    try {
      const adminDb = (req as any).adminSupabase;
      if (!adminDb) {
        return res.status(503).json({
          success: false,
          error: 'Database connection unavailable for administrative orders query.',
        });
      }

      let dbOrders: any[] | null = null;
      let queryError: any = null;

      // Authoritative query across ALL customers (never filtered by admin user_id)
      const { data: joinedOrders, error: ordErr } = await adminDb
        .from('orders')
        .select('*, order_items(*, product:products(id, name, price, image_url, images, category_name)), payment_records(*)')
        .order('created_at', { ascending: false });

      if (!ordErr && joinedOrders) {
        dbOrders = joinedOrders;
      } else {
        const { data: baseOrders, error: baseErr } = await adminDb
          .from('orders')
          .select('*, order_items(*), payment_records(*)')
          .order('created_at', { ascending: false });
        if (!baseErr && baseOrders) {
          dbOrders = baseOrders;
        } else {
          queryError = baseErr || ordErr;
        }
      }

      if (queryError || dbOrders === null) {
        console.error('[api/admin/orders] Failed to query orders from Supabase:', queryError);
        const mapped = mapAdminDbError(queryError, 'Failed to load orders from database', Boolean(activeSupabaseAdmin));
        return res.status(mapped.status === 400 ? 500 : mapped.status).json({
          success: false,
          error: mapped.message,
        });
      }

      const normalizedList: any[] = [];

      if (dbOrders.length > 0) {
        const userIds = Array.from(new Set(dbOrders.map((o: any) => o.user_id).filter(Boolean)));
        const profileMap = new Map<string, any>();
        if (userIds.length > 0) {
          try {
            const { data: profs } = await adminDb
              .from('profiles')
              .select('id, full_name, email, phone, role, avatar_url, shipping_address')
              .in('id', userIds);
            if (profs) {
              profs.forEach((p: any) => profileMap.set(p.id, p));
            }
          } catch (pErr) {
            console.warn('Profiles query warning in /api/admin/orders:', pErr);
          }
        }

        const missingProductIds = new Set<string>();
        dbOrders.forEach((o: any) => {
          (o.order_items || []).forEach((it: any) => {
            if (it.product_id && (!it.product || !it.product.image_url)) {
              missingProductIds.add(it.product_id);
            }
          });
        });

        const productLookup = new Map<string, any>();
        if (missingProductIds.size > 0) {
          try {
            const { data: prods } = await adminDb
              .from('products')
              .select('id, name, price, image_url, images, category_name')
              .in('id', Array.from(missingProductIds));
            if (prods) {
              prods.forEach((p: any) => productLookup.set(p.id, p));
            }
          } catch (prodErr) {
            console.warn('Products lookup warning in /api/admin/orders:', prodErr);
          }
        }

        dbOrders.forEach((row: any) => {
          const pay = row.payment_records?.[0] || {};
          const shipAddr = row.shipping_address || {};
          const custProfile = row.user_id ? profileMap.get(row.user_id) : null;

          const normalizedItems = (row.order_items || []).map((it: any) => {
            const prod = it.product || productLookup.get(it.product_id) || {};
            const firstImg =
              it.product_image ||
              prod.image_url ||
              (Array.isArray(prod.images) ? prod.images[0] : null) ||
              '/placeholder-product.png';

            return {
              ...it,
              product_id: it.product_id || prod.id,
              product_name: it.product_name || prod.name || 'Shopcart Product',
              product_image: firstImg,
              unit_price: Number(it.unit_price || prod.price || 0),
              quantity: Number(it.quantity || 1),
              total_price: Number(it.total_price || (it.unit_price * it.quantity) || 0),
              subtotal: Number(it.total_price || (it.unit_price * it.quantity) || 0),
              product: prod,
            };
          });

          const normalizedOrder = {
            ...row,
            customer_name: row.customer_name || shipAddr.fullName || custProfile?.full_name || row.guest_email || 'Customer',
            customer_email: row.customer_email || shipAddr.email || custProfile?.email || row.guest_email || '',
            customer_phone: row.customer_phone || shipAddr.phone || custProfile?.phone || '',
            customer_profile: custProfile,
            order_items: normalizedItems,
            paymentMethod: row.payment_method || pay.payment_method || 'whatsapp',
            paymentStatus: row.payment_status || pay.payment_status || 'not_required_yet',
            transactionReference: row.transaction_reference || pay.transaction_reference || null,
            screenshot_url: row.screenshot_url || pay.screenshot_url || null,
            ai_analysis: row.ai_analysis || pay.ai_analysis || null,
            ai_confidence_score: row.ai_confidence_score ?? pay.ai_confidence_score ?? null,
            ai_recommendation: row.ai_recommendation || pay.ai_recommendation || null,
            suspicious_indicators: row.suspicious_indicators || pay.suspicious_indicators || [],
            verified_at: row.verified_at || pay.verified_at || null,
            verified_by: row.verified_by || pay.verified_by || null,
            rejection_reason: row.rejection_reason || pay.rejection_reason || null,
            shipping_address: shipAddr,
          };

          normalizedList.push(normalizedOrder);
        });
      }

      normalizedList.sort(
        (a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
      );

      const activeCount = normalizedList.filter((o) => !o.is_archived_by_admin).length;
      const archivedCount = normalizedList.filter((o) => Boolean(o.is_archived_by_admin)).length;

      const includeArchived = req.query.includeArchived === 'true';
      const archivedOnly = req.query.archivedOnly === 'true';
      const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim().toLowerCase() : 'all';
      const searchQuery = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';

      let filteredOrders = normalizedList.filter((o) => {
        if (archivedOnly) return Boolean(o.is_archived_by_admin);
        if (!includeArchived && o.is_archived_by_admin) return false;
        return true;
      });

      if (statusFilter && statusFilter !== 'all') {
        filteredOrders = filteredOrders.filter((o) => {
          const st = String(o.status || '').trim().toLowerCase();
          if (statusFilter === 'pending_confirmation' || statusFilter === 'order_placed') {
            return st === 'pending_confirmation' || st === 'order_placed' || st === 'pending';
          }
          return st === statusFilter;
        });
      }

      if (searchQuery) {
        filteredOrders = filteredOrders.filter((o) => {
          const ship = o.shipping_address || {};
          const itemNames = Array.isArray(o.order_items)
            ? o.order_items.map((it: any) => String(it.product_name || '')).join(' ')
            : '';
          const haystack = [
            o.order_number,
            o.customer_name,
            o.customer_email,
            o.guest_email,
            o.customer_phone,
            o.tracking_number,
            ship.fullName,
            ship.email,
            ship.phone,
            ship.city,
            ship.state,
            ship.postalCode,
            ship.pinCode,
            itemNames,
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          return haystack.includes(searchQuery);
        });
      }

      const totalCount = filteredOrders.length;
      const rawPage = req.query.page !== undefined ? Number(req.query.page) : undefined;
      const rawPageSize = req.query.pageSize !== undefined ? Number(req.query.pageSize) : undefined;
      const hasPagination =
        rawPage !== undefined &&
        rawPageSize !== undefined &&
        Number.isFinite(rawPage) &&
        Number.isFinite(rawPageSize) &&
        rawPageSize > 0;

      const pageSize = hasPagination ? Math.min(200, Math.max(1, Math.floor(rawPageSize!))) : Math.max(1, totalCount);
      const totalPages = hasPagination ? Math.max(1, Math.ceil(totalCount / pageSize)) : 1;
      const page = hasPagination ? Math.min(totalPages, Math.max(1, Math.floor(rawPage!))) : 1;
      const pagedOrders = hasPagination
        ? filteredOrders.slice((page - 1) * pageSize, page * pageSize)
        : filteredOrders;

      return res.json({
        success: true,
        count: pagedOrders.length,
        totalCount,
        activeCount,
        archivedCount,
        page,
        pageSize,
        totalPages,
        orders: pagedOrders,
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err.message || 'Failed to fetch admin orders',
      });
    }
  });

  app.patch('/api/admin/orders/:orderId/status', async (req: Request, res: Response) => {
    try {
      const { orderId } = req.params;
      const {
        status,
        note,
        location = 'Shopcart Fulfillment Center',
        cancellationReason,
        adminNotes,
      } = req.body || {};

      const validStatuses = [
        'pending_confirmation',
        'order_placed',
        'confirmed',
        'processing',
        'packed',
        'shipped',
        'out_for_delivery',
        'delivered',
        'cancelled',
        'returned',
        'refunded',
      ];

      if (!validStatuses.includes(status)) {
        return res.status(400).json({ error: `Invalid order status: ${status}` });
      }

      if (status === 'cancelled' && !cancellationReason && !note) {
        return res.status(400).json({ error: 'A cancellation reason is required when cancelling an order.' });
      }

      const timestamp = new Date().toISOString();
      const milestone = {
        id: `milestone-${Date.now()}`,
        status,
        title: `Status: ${status.replace(/_/g, ' ').toUpperCase()}`,
        description: note || cancellationReason || `Order status updated to ${status.replace(/_/g, ' ')}`,
        location,
        timestamp,
      };

      const historyItem = {
        status,
        changedAt: timestamp,
        changedBy: (req as any).adminUser?.email || 'Administrator',
        note: note || cancellationReason || adminNotes || undefined,
      };

      serverOrdersStore.forEach((ord) => {
        if (ord.id === orderId || ord.order_number === orderId) {
          ord.status = status;
          ord.updated_at = timestamp;
          if (adminNotes !== undefined) ord.admin_notes = adminNotes;
          if (status === 'cancelled') {
            ord.cancellation_reason = cancellationReason || note || 'Cancelled by Administrator';
            ord.cancelled_at = timestamp;
            ord.cancelled_by = 'admin';
          }
          if (status === 'refunded') {
            ord.paymentStatus = 'refunded';
            ord.payment_status = 'refunded';
          }
          if (!Array.isArray(ord.shipment_updates)) ord.shipment_updates = [];
          ord.shipment_updates.unshift(milestone);
          if (!Array.isArray(ord.status_history)) ord.status_history = [];
          ord.status_history.unshift(historyItem);
        }
      });
      saveOrdersToDisk();

      const adminDb = (req as any).adminSupabase;

      if (adminDb) {
        try {
          const { row: existingOrder, error: lookupErr } = await resolveTargetOrderRow(adminDb, {
            orderId,
            selectColumns: 'id, order_number, status, payment_status, shipment_updates, status_history',
          });

          if (lookupErr) {
            const mapped = mapAdminDbError(lookupErr, 'Database error looking up order');
            return res.status(mapped.status).json({ error: mapped.message });
          }

          if (!existingOrder) {
            return res.status(404).json({ error: `Order "${orderId}" not found.` });
          }

          const nextMilestones = [
            milestone,
            ...(Array.isArray(existingOrder?.shipment_updates) ? existingOrder.shipment_updates : []),
          ];
          const nextHistory = [
            historyItem,
            ...(Array.isArray(existingOrder?.status_history) ? existingOrder.status_history : []),
          ];

          const updatePayload: any = {
            status,
            updated_at: timestamp,
            shipment_updates: nextMilestones,
            status_history: nextHistory,
          };
          if (adminNotes !== undefined) updatePayload.admin_notes = adminNotes;
          if (status === 'cancelled') {
            updatePayload.cancellation_reason = cancellationReason || note || 'Cancelled by Administrator';
            updatePayload.cancelled_at = timestamp;
            updatePayload.cancelled_by = 'admin';
          }
          if (status === 'refunded') {
            updatePayload.payment_status = 'refunded';
          }

          let persistedStatus = status;
          let { error: updateErr } = await adminDb
            .from('orders')
            .update(updatePayload)
            .eq('id', existingOrder.id);

          // Graceful fallback if unmigrated DB CHECK constraint rejects 'pending_confirmation'
          if (
            updateErr &&
            status === 'pending_confirmation' &&
            (updateErr.code === '23514' || /check constraint|orders_status_check/i.test(updateErr.message || ''))
          ) {
            persistedStatus = 'order_placed';
            const retryRes = await adminDb
              .from('orders')
              .update({ ...updatePayload, status: persistedStatus })
              .eq('id', existingOrder.id);
            updateErr = retryRes.error;
          }

          if (updateErr) {
            if (!activeSupabaseAdmin && (updateErr.code === '42501' || /permission denied/i.test(updateErr.message || ''))) {
              const mapped = mapAdminDbError(updateErr, 'Failed to update order status', Boolean(activeSupabaseAdmin));
              return res.status(mapped.status).json({ error: mapped.message });
            }

            const minimalPayload: Record<string, any> = {
              status: persistedStatus,
              updated_at: timestamp,
            };
            if (adminNotes !== undefined) minimalPayload.admin_notes = adminNotes;
            if (status === 'cancelled') {
              minimalPayload.cancellation_reason = updatePayload.cancellation_reason;
              minimalPayload.cancelled_at = timestamp;
              minimalPayload.cancelled_by = 'admin';
            }
            if (status === 'refunded') {
              minimalPayload.payment_status = 'refunded';
            }
            const { error: minErr } = await adminDb
              .from('orders')
              .update(minimalPayload)
              .eq('id', existingOrder.id);
            if (minErr) {
              const mapped = mapAdminDbError(minErr, 'Database error updating order status', Boolean(activeSupabaseAdmin));
              return res.status(mapped.status).json({ error: mapped.message });
            }
          }

          try {
            await adminDb.from('order_shipment_updates').insert({
              order_id: existingOrder.id,
              status,
              title: milestone.title,
              description: milestone.description,
              location,
              created_at: timestamp,
            });
          } catch {
            // Optional relational milestone table
          }

          if (status === 'refunded') {
            const { error: refundPayErr } = await adminDb
              .from('payment_records')
              .update({
                payment_status: 'refunded',
                rejection_reason: note || 'Refunded by administrator',
              })
              .eq('order_id', existingOrder.id);

            if (refundPayErr) {
              const mapped = mapAdminDbError(refundPayErr, 'Failed to update payment refund status');
              return res.status(mapped.status).json({ error: mapped.message });
            }
          }
        } catch (dbErr: any) {
          console.warn('DB update order status error:', dbErr);
          return res.status(500).json({ error: dbErr?.message || 'Database error updating order status' });
        }
      }

      return res.json({
        success: true,
        status,
        updatedAt: timestamp,
        message: `Order status updated to ${status}`,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err.message || 'Failed to update order status' });
    }
  });

  app.post('/api/admin/orders/:orderId/shipment-updates', async (req: Request, res: Response) => {
    try {
      const adminDb = (req as any).adminSupabase;
      const { orderId } = req.params;
      const { status, title, location = 'In Transit', description = '', timestamp } = req.body || {};

      if (!title || typeof title !== 'string' || !title.trim()) {
        return res.status(400).json({ error: 'Milestone title is required.' });
      }

      const eventTime = timestamp || new Date().toISOString();
      const newEvt = {
        id: `evt-${Date.now()}`,
        status: status || 'processing',
        title: title.trim(),
        location: String(location || 'In Transit').trim(),
        description: String(description || '').trim(),
        timestamp: eventTime,
      };

      serverOrdersStore.forEach((ord) => {
        if (ord.id === orderId || ord.order_number === orderId) {
          if (status) ord.status = status;
          ord.shipment_updates = [...(ord.shipment_updates || []), newEvt];
          ord.updated_at = new Date().toISOString();
        }
      });
      saveOrdersToDisk();

      if (adminDb) {
        const { row: currentOrder, error: fetchErr } = await resolveTargetOrderRow(adminDb, {
          orderId,
          selectColumns: 'id, status, shipment_updates',
        });

        if (fetchErr) {
          return res.status(500).json({ error: fetchErr.message });
        }
        if (!currentOrder) {
          return res.status(404).json({ error: `Order "${orderId}" not found.` });
        }

        const existingUpdates = Array.isArray(currentOrder.shipment_updates) ? currentOrder.shipment_updates : [];
        const merged = [...existingUpdates, newEvt];

        const { error: updErr } = await adminDb
          .from('orders')
          .update({
            status: status || currentOrder.status,
            shipment_updates: merged,
            updated_at: new Date().toISOString(),
          })
          .eq('id', currentOrder.id);

        if (updErr) {
          const mapped = mapAdminDbError(updErr, 'Failed to publish shipment update');
          return res.status(mapped.status).json({ error: mapped.message });
        }

        try {
          await adminDb.from('order_shipment_updates').insert({
            order_id: currentOrder.id,
            status: newEvt.status,
            title: newEvt.title,
            description: newEvt.description,
            location: newEvt.location,
            created_at: newEvt.timestamp,
          });
        } catch {
          // Optional relational milestone table
        }
      }

      return res.json({
        success: true,
        update: newEvt,
        message: 'Shipment update published.',
      });
    } catch (err: any) {
      return res.status(500).json({ error: err.message || 'Failed to publish shipment update' });
    }
  });

  app.patch('/api/admin/orders/:orderId/archive', async (req: Request, res: Response) => {
    try {
      const adminDb = (req as any).adminSupabase;
      const { orderId } = req.params;
      const { archive = true } = req.body || {};
      const timestamp = new Date().toISOString();

      serverOrdersStore.forEach((ord) => {
        if (ord.id === orderId || ord.order_number === orderId) {
          ord.is_archived_by_admin = Boolean(archive);
          ord.updated_at = timestamp;
        }
      });
      saveOrdersToDisk();

      if (adminDb) {
        const isUuid = UUID_REGEX.test(orderId);
        let query = adminDb.from('orders').update({
          is_archived_by_admin: Boolean(archive),
          updated_at: timestamp,
        });
        query = isUuid ? query.eq('id', orderId) : query.eq('order_number', orderId);
        const { data: updatedRows, error: dbErr } = await query.select('id');
        if (dbErr) {
          const mapped = mapAdminDbError(dbErr, 'Failed to update archive flag');
          return res.status(mapped.status).json({ error: mapped.message });
        }
        if (!updatedRows || updatedRows.length === 0) {
          return res.status(404).json({ error: `Order "${orderId}" not found.` });
        }
      }

      return res.json({
        success: true,
        isArchived: Boolean(archive),
        message: archive ? 'Order archived successfully.' : 'Order restored to active view.',
      });
    } catch (err: any) {
      return res.status(500).json({ error: err.message || 'Failed to archive order' });
    }
  });

  // Safe Permanent Deletion for Unpaid Pending Orders ONLY.
  // Confirmed, processing, shipped, delivered, cancelled, or financially paid/verified/refunded orders CANNOT be hard-deleted;
  // they must be archived instead to preserve financial and audit history.
  app.delete('/api/admin/orders/:orderId', async (req: Request, res: Response) => {
    try {
      const adminDb = (req as any).adminSupabase;
      if (!adminDb) {
        return res.status(503).json({
          success: false,
          error: 'Database connection unavailable for administrative order deletion.',
        });
      }

      const { orderId } = req.params;
      const { row: existingOrder, error: lookupErr } = await resolveTargetOrderRow(adminDb, {
        orderId,
        selectColumns: 'id, order_number, status, payment_status',
      });

      if (lookupErr) {
        const mapped = mapAdminDbError(lookupErr, 'Database error looking up order', Boolean(activeSupabaseAdmin));
        return res.status(mapped.status).json({ success: false, error: mapped.message });
      }

      if (!existingOrder) {
        return res.status(404).json({ success: false, error: `Order "${orderId}" not found.` });
      }

      const { data: orderItems } = await adminDb
        .from('order_items')
        .select('id, product_id, quantity')
        .eq('order_id', existingOrder.id);

      const { data: paymentRows } = await adminDb
        .from('payment_records')
        .select('id, payment_status')
        .eq('order_id', existingOrder.id);

      const normalizedOrderStatus = String(existingOrder.status || '').trim().toLowerCase();
      const pendingDeletableStatuses = new Set(['pending_confirmation', 'order_placed', 'pending']);
      const protectedPaymentStatuses = new Set(['verified', 'paid', 'completed', 'refunded']);

      const orderPayStatus = String(existingOrder.payment_status || '').trim().toLowerCase();
      const hasProtectedPayment =
        protectedPaymentStatuses.has(orderPayStatus) ||
        (Array.isArray(paymentRows) &&
          paymentRows.some((p: any) =>
            protectedPaymentStatuses.has(String(p?.payment_status || '').trim().toLowerCase())
          ));

      if (!pendingDeletableStatuses.has(normalizedOrderStatus) || hasProtectedPayment) {
        return res.status(400).json({
          success: false,
          code: 'ORDER_DELETE_RESTRICTED',
          error:
            'Only unpaid Pending Confirmation orders can be permanently deleted. Archive this order instead to preserve order and financial audit history.',
        });
      }

      // Restore deducted stock safely before deleting order rows
      const restoreQtyByProduct = new Map<string, number>();
      try {
        const { data: deductions } = await adminDb
          .from('inventory_deductions')
          .select('id, product_id, quantity')
          .eq('order_id', existingOrder.id);

        if (Array.isArray(deductions) && deductions.length > 0) {
          deductions.forEach((d: any) => {
            const pId = String(d.product_id || '').trim();
            const q = Number(d.quantity || 0);
            if (pId && q > 0) {
              restoreQtyByProduct.set(pId, (restoreQtyByProduct.get(pId) || 0) + q);
            }
          });
          await adminDb.from('inventory_deductions').delete().eq('order_id', existingOrder.id);
        } else if (Array.isArray(orderItems) && orderItems.length > 0) {
          orderItems.forEach((it: any) => {
            const pId = String(it.product_id || '').trim();
            const q = Number(it.quantity || 0);
            if (pId && q > 0) {
              restoreQtyByProduct.set(pId, (restoreQtyByProduct.get(pId) || 0) + q);
            }
          });
        }
      } catch {
        if (Array.isArray(orderItems) && orderItems.length > 0) {
          orderItems.forEach((it: any) => {
            const pId = String(it.product_id || '').trim();
            const q = Number(it.quantity || 0);
            if (pId && q > 0) {
              restoreQtyByProduct.set(pId, (restoreQtyByProduct.get(pId) || 0) + q);
            }
          });
        }
      }

      for (const [productId, restoreQty] of restoreQtyByProduct.entries()) {
        try {
          const { data: invRow } = await adminDb
            .from('inventory')
            .select('stock_count')
            .eq('product_id', productId)
            .maybeSingle();
          if (invRow && Number.isFinite(Number(invRow.stock_count))) {
            await adminDb
              .from('inventory')
              .update({
                stock_count: Number(invRow.stock_count) + restoreQty,
                updated_at: new Date().toISOString(),
              })
              .eq('product_id', productId);
          }
        } catch (stockRestoreErr) {
          console.warn('[admin/orders/delete] Stock restore warning for product:', productId, stockRestoreErr);
        }
      }

      // Cleanly remove child records strictly scoped to existingOrder.id
      try {
        await adminDb.from('order_shipment_updates').delete().eq('order_id', existingOrder.id);
      } catch {
        // Optional table
      }
      await adminDb.from('payment_records').delete().eq('order_id', existingOrder.id);
      await adminDb.from('order_items').delete().eq('order_id', existingOrder.id);

      const { error: deleteOrderErr } = await adminDb
        .from('orders')
        .delete()
        .eq('id', existingOrder.id);

      if (deleteOrderErr) {
        const mapped = mapAdminDbError(deleteOrderErr, 'Failed to permanently delete pending order', Boolean(activeSupabaseAdmin));
        return res.status(mapped.status).json({ success: false, error: mapped.message });
      }

      // Remove from local in-memory mirror if present
      serverOrdersStore.forEach((ord, key) => {
        if (ord.id === existingOrder.id || ord.order_number === existingOrder.order_number) {
          serverOrdersStore.delete(key);
        }
      });
      saveOrdersToDisk();

      return res.json({
        success: true,
        deletedOrderId: existingOrder.id,
        orderNumber: existingOrder.order_number,
        restoredItemsCount: restoreQtyByProduct.size,
        message: `Pending order ${existingOrder.order_number} permanently deleted and inventory restored.`,
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err.message || 'Failed to delete pending order',
      });
    }
  });

  app.post('/api/orders/:orderId/cancel', async (req: Request, res: Response) => {
    try {
      const verification = await verifyBearer(req);
      if (verification.errorStatus || !verification.user) {
        return res.status(verification.errorStatus || 401).json({
          error: verification.errorMessage || 'Unauthorized: Sign in required to cancel an order.',
        });
      }

      const { orderId } = req.params;
      const { cancellationReason } = req.body || {};
      const callerId = verification.user.id;
      const isAdmin = String(verification.profile?.role || '').trim().toLowerCase() === 'admin';

      if (!cancellationReason || !cancellationReason.trim()) {
        return res.status(400).json({ error: 'Please provide a reason for cancelling your order.' });
      }

      const timestamp = new Date().toISOString();
      const eligibleStatuses = ['pending_confirmation', 'order_placed', 'confirmed', 'processing'];

      for (const ord of serverOrdersStore.values()) {
        if (ord.id === orderId || ord.order_number === orderId) {
          if (!isAdmin && ord.user_id !== callerId) {
            return res.status(403).json({ error: 'Forbidden: You can only cancel your own orders.' });
          }

          if (!eligibleStatuses.includes(ord.status)) {
            return res.status(400).json({
              error: `Order cannot be cancelled in status "${ord.status}". Contact support if shipped.`,
            });
          }

          ord.status = 'cancelled';
          ord.cancellation_reason = cancellationReason.trim();
          ord.cancelled_at = timestamp;
          ord.cancelled_by = isAdmin ? 'admin' : 'customer';
          ord.updated_at = timestamp;

          const milestone = {
            id: `milestone-${Date.now()}`,
            status: 'cancelled',
            title: isAdmin ? 'Order Cancelled by Administrator' : 'Order Cancelled by Customer',
            description: `Cancellation requested: "${cancellationReason.trim()}"`,
            location: 'Shopcart Customer Care',
            timestamp,
          };
          if (!Array.isArray(ord.shipment_updates)) ord.shipment_updates = [];
          ord.shipment_updates.unshift(milestone);

          const historyItem = {
            status: 'cancelled',
            changedAt: timestamp,
            changedBy: isAdmin ? (verification.profile?.email || 'Administrator') : 'Customer',
            note: cancellationReason.trim(),
          };
          if (!Array.isArray(ord.status_history)) ord.status_history = [];
          ord.status_history.unshift(historyItem);
        }
      }
      saveOrdersToDisk();

      const dbClient = activeSupabaseAdmin || verification.userClient;
      if (dbClient) {
        const isUuid = UUID_REGEX.test(orderId);
        let existingQuery = dbClient.from('orders').select('id, user_id, status');
        existingQuery = isUuid ? existingQuery.eq('id', orderId) : existingQuery.eq('order_number', orderId);
        const { data: existingDbOrder } = await existingQuery.maybeSingle();

        if (existingDbOrder) {
          if (!isAdmin && existingDbOrder.user_id !== callerId) {
            return res.status(403).json({ error: 'Forbidden: You can only cancel your own orders.' });
          }
          if (!eligibleStatuses.includes(existingDbOrder.status)) {
            return res.status(400).json({
              error: `Order cannot be cancelled in status "${existingDbOrder.status}". Contact support if shipped.`,
            });
          }

          const updatePayload: any = {
            status: 'cancelled',
            cancellation_reason: cancellationReason.trim(),
            cancelled_at: timestamp,
            cancelled_by: isAdmin ? 'admin' : 'customer',
            updated_at: timestamp,
          };
          let updQuery = dbClient.from('orders').update(updatePayload).eq('id', existingDbOrder.id);
          if (!isAdmin) updQuery = updQuery.eq('user_id', callerId);
          const { error: updErr } = await updQuery;
          if (updErr) {
            const mapped = mapAdminDbError(updErr, 'Failed to cancel order');
            return res.status(mapped.status).json({ error: mapped.message });
          }
        }
      }

      return res.json({
        success: true,
        message: 'Your order has been cancelled successfully.',
        status: 'cancelled',
        cancellationReason: cancellationReason.trim(),
      });
    } catch (err: any) {
      return res.status(400).json({ error: err.message || 'Failed to cancel order' });
    }
  });

  app.post('/api/orders/:orderId/hide', async (req: Request, res: Response) => {
    try {
      const verification = await verifySupabaseBearerToken(req);
      if (verification.errorStatus || !verification.user) {
        return res.status(verification.errorStatus || 401).json({
          error: verification.errorMessage || 'Unauthorized: Sign in required to manage order history.',
        });
      }

      const { orderId } = req.params;
      const callerId = verification.user.id;
      const isAdmin = String(verification.profile?.role || '').trim().toLowerCase() === 'admin';
      const timestamp = new Date().toISOString();

      for (const ord of serverOrdersStore.values()) {
        if (ord.id === orderId || ord.order_number === orderId) {
          if (!isAdmin && ord.user_id !== callerId) {
            return res.status(403).json({ error: 'Forbidden: You can only hide your own orders.' });
          }
          ord.is_hidden_by_customer = true;
          ord.updated_at = timestamp;
        }
      }
      saveOrdersToDisk();

      const dbClient = supabaseAdmin || verification.userClient;
      if (dbClient) {
        const isUuid = UUID_REGEX.test(orderId);
        let existingQuery = dbClient.from('orders').select('id, user_id');
        existingQuery = isUuid ? existingQuery.eq('id', orderId) : existingQuery.eq('order_number', orderId);
        const { data: existingDbOrder } = await existingQuery.maybeSingle();

        if (existingDbOrder) {
          if (!isAdmin && existingDbOrder.user_id !== callerId) {
            return res.status(403).json({ error: 'Forbidden: You can only hide your own orders.' });
          }
          let updQuery = dbClient
            .from('orders')
            .update({ is_hidden_by_customer: true, updated_at: timestamp })
            .eq('id', existingDbOrder.id);
          if (!isAdmin) updQuery = updQuery.eq('user_id', callerId);
          const { error: updErr } = await updQuery;
          if (updErr) {
            const mapped = mapAdminDbError(updErr, 'Failed to hide order');
            return res.status(mapped.status).json({ error: mapped.message });
          }
        }
      }

      return res.json({
        success: true,
        message: 'Order hidden from your order history.',
      });
    } catch (err: any) {
      return res.status(400).json({ error: err.message || 'Failed to hide order' });
    }
  });

  app.get('/api/orders/customer/:userId', async (req: Request, res: Response) => {
    try {
      let verification = await verifyBearer(req);
      // If authenticated customer does not yet have a profiles row, auto-provision it as 'customer'
      if (verification.errorStatus === 403 && verification.user) {
        const bootstrapDb = activeSupabaseAdmin || verification.userClient;
        if (bootstrapDb) {
          const { profile } = await ensureCustomerProfileRow(bootstrapDb, verification.user);
          if (profile) {
            verification = {
              ...verification,
              profile,
              errorStatus: undefined,
              errorMessage: undefined,
            };
          }
        }
      }

      if (verification.errorStatus || !verification.user) {
        return res.status(verification.errorStatus || 401).json({
          error: verification.errorMessage || 'Unauthorized: Sign in required to view customer orders.',
        });
      }

      const { userId } = req.params;
      const callerId = verification.user.id;
      const isAdmin = String(verification.profile?.role || '').trim().toLowerCase() === 'admin';

      if (!isAdmin && callerId !== userId) {
        return res.status(403).json({
          error: 'Forbidden: Customers may only access their own order history.',
        });
      }

      const includeHidden = req.query.includeHidden === 'true';

      const dbClient = activeSupabaseAdmin || verification.userClient;
      if (dbClient && userId) {
        let query = dbClient
          .from('orders')
          .select('*, order_items(*), payment_records(*)')
          .eq('user_id', userId);

        if (!includeHidden) {
          query = query.eq('is_hidden_by_customer', false);
        }

        const { data, error } = await query.order('created_at', { ascending: false });
        if (error) {
          return res.status(500).json({
            success: false,
            error: 'Unable to load your order history right now.',
          });
        }

        const ordersList = Array.isArray(data) ? data : [];
        return res.json({ success: true, count: ordersList.length, orders: ordersList });
      }

      return res.json({ success: true, count: 0, orders: [] });
    } catch (err: any) {
      return res.status(500).json({ error: err.message || 'Failed to fetch customer orders' });
    }
  });

  app.patch('/api/admin/orders/:orderId/shipping', async (req: Request, res: Response) => {
    try {
      const adminDb = (req as any).adminSupabase;
      const { orderId } = req.params;
      const { carrier, trackingNumber, estimatedDeliveryDate } = req.body || {};

      const timestamp = new Date().toISOString();

      serverOrdersStore.forEach((ord) => {
        if (ord.id === orderId || ord.order_number === orderId) {
          if (carrier) ord.carrier = carrier;
          if (trackingNumber) ord.tracking_number = trackingNumber;
          if (estimatedDeliveryDate) ord.estimated_delivery_date = estimatedDeliveryDate;
          ord.updated_at = timestamp;
        }
      });
      saveOrdersToDisk();

      if (adminDb) {
        const isUuid = UUID_REGEX.test(orderId);
        const updatePayload: any = { updated_at: timestamp };
        if (carrier) updatePayload.carrier = carrier;
        if (trackingNumber) updatePayload.tracking_number = trackingNumber;
        if (estimatedDeliveryDate) updatePayload.estimated_delivery_date = estimatedDeliveryDate;

        let query = adminDb.from('orders').update(updatePayload);
        query = isUuid ? query.eq('id', orderId) : query.eq('order_number', orderId);
        const { data: updatedRows, error: dbErr } = await query.select('id');
        if (dbErr) {
          const mapped = mapAdminDbError(dbErr, 'Failed to update shipping details');
          return res.status(mapped.status).json({ error: mapped.message });
        }
        if (!updatedRows || updatedRows.length === 0) {
          return res.status(404).json({ error: `Order "${orderId}" not found.` });
        }
      }

      return res.json({
        success: true,
        carrier,
        trackingNumber,
        estimatedDeliveryDate,
        message: 'Shipping details updated successfully.',
      });
    } catch (err: any) {
      return res.status(500).json({ error: err.message || 'Failed to update shipping details' });
    }
  });

  app.get('/api/orders/:orderNumber', async (req: Request, res: Response) => {
    try {
      const rawParam = decodeURIComponent(String(req.params.orderNumber || '')).trim();
      const cleanId = rawParam.replace(/^#/, '').trim();
      const ORDER_ID_PATTERN = /^[A-Za-z0-9_-]{3,64}$/;
      const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

      if (!cleanId || !ORDER_ID_PATTERN.test(cleanId)) {
        return res.status(400).json({
          success: false,
          error: 'Please enter a valid order ID (3–64 letters, numbers, hyphens, or underscores).',
        });
      }

      const authVerification = req.headers.authorization ? await verifySupabaseBearerToken(req) : null;
      if (authVerification && authVerification.errorStatus) {
        return res.status(authVerification.errorStatus).json({
          success: false,
          error: authVerification.errorMessage,
        });
      }

      const callerId = authVerification?.user?.id || null;
      const isAdmin = String(authVerification?.profile?.role || '').trim().toLowerCase() === 'admin';
      const upperCleanId = cleanId.toUpperCase();
      const lowerCleanId = cleanId.toLowerCase();

      // 1. Check in-memory server order store first (exact match on order_number, id, or tracking_number)
      let foundOrder: any =
        serverOrdersStore.get(cleanId) || serverOrdersStore.get(upperCleanId) || null;
      if (!foundOrder) {
        for (const candidate of serverOrdersStore.values()) {
          if (
            String(candidate?.order_number || '').toLowerCase() === lowerCleanId ||
            String(candidate?.id || '').toLowerCase() === lowerCleanId ||
            String(candidate?.tracking_number || '').toLowerCase() === lowerCleanId
          ) {
            foundOrder = candidate;
            break;
          }
        }
      }

      // 2. Query Supabase using exact parameterized equality queries (no wildcard enumeration)
      if (!foundOrder) {
        const dbClient = supabaseAdmin || authVerification?.userClient || null;
        if (dbClient) {
          const queryByField = async (column: 'id' | 'order_number' | 'tracking_number', value: string) => {
            const { data, error } = await dbClient
              .from('orders')
              .select('*, order_items(*), payment_records(*)')
              .eq(column, value)
              .maybeSingle();
            return !error && data ? data : null;
          };

          if (UUID_PATTERN.test(cleanId)) {
            foundOrder = await queryByField('id', lowerCleanId);
          }

          if (!foundOrder) {
            foundOrder = await queryByField('order_number', cleanId);
          }
          if (!foundOrder && upperCleanId !== cleanId) {
            foundOrder = await queryByField('order_number', upperCleanId);
          }
          if (!foundOrder) {
            foundOrder = await queryByField('tracking_number', cleanId);
          }
          if (!foundOrder && upperCleanId !== cleanId) {
            foundOrder = await queryByField('tracking_number', upperCleanId);
          }
        }
      }

      if (!foundOrder) {
        return res.status(404).json({
          success: false,
          error: 'Order not found. Please check your order ID and try again.',
        });
      }

      if (isAdmin || (callerId && foundOrder.user_id === callerId)) {
        return res.json({
          success: true,
          isFullDetails: true,
          order: foundOrder,
        });
      }

      // Public/guest lookup: strictly return non-PII fulfillment tracking fields only
      return res.json({
        success: true,
        isFullDetails: false,
        order: {
          order_number: foundOrder.order_number,
          status: foundOrder.status,
          tracking_number: foundOrder.tracking_number || null,
          carrier: foundOrder.carrier || 'Shop Cart Express',
          estimated_delivery_date: foundOrder.estimated_delivery_date || null,
          shipment_updates: Array.isArray(foundOrder.shipment_updates)
            ? foundOrder.shipment_updates
            : [],
          created_at: foundOrder.created_at,
          updated_at: foundOrder.updated_at || foundOrder.created_at,
        },
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err.message || 'Failed to track order',
      });
    }
  });

  // ---------------------------------------------------------------------------
  // MERCHANT PAYMENT SETTINGS & ADMIN CLEARANCE
  // ---------------------------------------------------------------------------
  app.get('/api/payments/merchant-settings', async (_req: Request, res: Response) => {
    try {
      if (supabase) {
        try {
          const { data } = await supabase
            .from('merchant_payment_settings')
            .select('*')
            .eq('id', 'default')
            .maybeSingle();
          if (data) {
            merchantPaymentSettings = {
              ...merchantPaymentSettings,
              ...data,
            };
          }
        } catch (err) {
          console.warn('Could not query merchant_payment_settings table:', err);
        }
      }
      return res.json(merchantPaymentSettings);
    } catch (err: any) {
      return res.status(500).json({ error: err.message || 'Failed to load merchant payment settings' });
    }
  });

  app.get('/api/admin/verify-clearance', async (req: Request, res: Response) => {
    try {
      const adminUser = (req as any).adminUser;
      const adminProfile = (req as any).adminProfile;
      if (!adminUser?.id) {
        return res.status(401).json({
          authorized: false,
          code: 'MISSING_VERIFIED_ADMIN',
          error: 'Unauthorized: Verified administrator context is missing.',
        });
      }
      return res.status(200).json({
        authorized: true,
        role: 'admin',
        userId: adminUser.id,
        email: adminUser.email || adminProfile?.email || null,
        name: adminProfile?.full_name || null,
        verifiedVia: (req as any).adminVerificationSource || 'user_rls',
        verifiedAt: new Date().toISOString(),
      });
    } catch (err: any) {
      console.error('[VERIFY_CLEARANCE_ROUTE] Unexpected error:', {
        message: err?.message || 'Unknown error',
      });
      return res.status(500).json({
        authorized: false,
        code: 'VERIFY_CLEARANCE_ERROR',
        error: 'Internal server error while completing admin verification.',
      });
    }
  });

  app.post('/api/admin/merchant-settings', async (req: Request, res: Response) => {
    try {
      const adminDb = (req as any).adminSupabase;
      const {
        merchant_upi_id,
        merchant_name,
        merchant_upi_number,
        qr_image_url,
        enable_dynamic_qr,
        instructions,
      } = req.body || {};

      merchantPaymentSettings = {
        merchant_upi_id: merchant_upi_id || merchantPaymentSettings.merchant_upi_id,
        merchant_name: merchant_name || merchantPaymentSettings.merchant_name,
        merchant_upi_number: merchant_upi_number !== undefined ? merchant_upi_number : merchantPaymentSettings.merchant_upi_number,
        qr_image_url: qr_image_url || merchantPaymentSettings.qr_image_url,
        enable_dynamic_qr: enable_dynamic_qr !== undefined ? Boolean(enable_dynamic_qr) : merchantPaymentSettings.enable_dynamic_qr,
        instructions: instructions || merchantPaymentSettings.instructions,
        updated_at: new Date().toISOString(),
      };

      if (adminDb) {
        const { error } = await adminDb.from('merchant_payment_settings').upsert({
          id: 'default',
          ...merchantPaymentSettings,
        });
        if (error) {
          const mapped = mapAdminDbError(error, 'Could not upsert merchant_payment_settings');
          return res.status(mapped.status).json({ error: mapped.message });
        }
      }

      return res.json({
        success: true,
        message: 'Merchant payment settings updated successfully.',
        settings: merchantPaymentSettings,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err.message || 'Failed to update merchant payment settings' });
    }
  });

  // ---------------------------------------------------------------------------
  // AI SCREENSHOT ANALYSIS (ADVISORY ONLY - NEVER AUTO-VERIFIES PAYMENT)
  // ---------------------------------------------------------------------------
  app.post('/api/payments/analyze-screenshot', async (req: Request, res: Response) => {
    try {
      const {
        screenshotBase64,
        mimeType = 'image/jpeg',
        expectedAmount,
        expectedOrderNumber,
        expectedMerchantUpi,
      } = req.body || {};

      if (!screenshotBase64 || typeof screenshotBase64 !== 'string') {
        return res.status(400).json({ error: 'Missing screenshotBase64 image payload.' });
      }

      const { provider, analysis } = await analyzePaymentScreenshotServer({
        screenshotBase64,
        mimeType,
        expectedAmount: Number(expectedAmount) || 0,
        expectedOrderNumber: typeof expectedOrderNumber === 'string' ? expectedOrderNumber : '',
        expectedMerchantUpi: typeof expectedMerchantUpi === 'string' ? expectedMerchantUpi : '',
      });

      return res.json({
        success: true,
        provider,
        analysis,
        disclaimer: 'Preliminary AI fraud risk assessment only. Actual bank ledger reconciliation by an administrator is required before order dispatch.',
      });
    } catch (err: any) {
      console.error('Exception in analyze-screenshot:', err);
      return res.status(500).json({ error: err.message || 'Failed to analyze payment screenshot' });
    }
  });

  function handleRetiredStandalonePaymentRoute(_req: Request, res: Response) {
    return res.status(410).json({
      error: 'Standalone payment recording endpoints have been retired. Orders and UPI payment records are created atomically in one transaction via POST /api/orders/create.',
      authoritativeEndpoint: '/api/orders/create',
    });
  }

  app.post('/api/payments/record-upi', handleRetiredStandalonePaymentRoute);
  app.post('/api/payments/record-gpay', handleRetiredStandalonePaymentRoute);

  // ---------------------------------------------------------------------------
  // ADMIN MANUAL UPI PAYMENT VERIFICATION (/api/admin/verify-payment)
  // Requires authenticated admin JWT + public.profiles.role = 'admin' + valid 12-char UTR
  // ---------------------------------------------------------------------------
  app.post('/api/admin/verify-payment', async (req: Request, res: Response) => {
    try {
      const adminDb = (req as any).adminSupabase;
      const adminUser = (req as any).adminUser;
      const adminProfile = (req as any).adminProfile;
      const { paymentRecordId, orderId, orderNumber, notes } = req.body || {};

      if (!paymentRecordId && !orderId && !orderNumber) {
        return res.status(400).json({ error: 'Missing paymentRecordId, orderId, or orderNumber.' });
      }

      if (!adminDb) {
        return res.status(503).json({
          error: 'Database service unavailable: SUPABASE_SERVICE_ROLE_KEY or authenticated admin client is required.',
        });
      }

      const { row: resolvedOrder, error: orderLookupErr } = await resolveTargetOrderRow(adminDb, {
        orderId,
        orderNumber,
        selectColumns: 'id, order_number, status, payment_status, shipping_address, shipment_updates, status_history',
      });

      if (orderLookupErr) {
        const mapped = mapAdminDbError(orderLookupErr, 'Failed to resolve target order');
        return res.status(mapped.status).json({ error: mapped.message });
      }

      let payLookup = adminDb
        .from('payment_records')
        .select('id, order_id, payment_method, payment_status, transaction_reference, raw_details, verified_at, verified_by');

      if (paymentRecordId && UUID_REGEX.test(String(paymentRecordId).trim())) {
        payLookup = payLookup.eq('id', String(paymentRecordId).trim());
      } else if (resolvedOrder?.id) {
        payLookup = payLookup.eq('order_id', resolvedOrder.id);
      } else {
        return res.status(404).json({ error: 'Matching order or payment record not found to verify.' });
      }

      const { data: existingPayRow, error: payLookupErr } = await payLookup.maybeSingle();
      if (payLookupErr) {
        const mapped = mapAdminDbError(payLookupErr, 'Failed to query payment record');
        return res.status(mapped.status).json({ error: mapped.message });
      }

      if (!existingPayRow && !resolvedOrder?.id) {
        return res.status(404).json({ error: 'No matching order or payment record found to verify.' });
      }

      if (resolvedOrder?.id && existingPayRow?.order_id && existingPayRow.order_id !== resolvedOrder.id) {
        return res.status(400).json({ error: 'Payment record does not belong to the specified order.' });
      }

      const detectedMethod = String(
        existingPayRow?.payment_method ||
        resolvedOrder?.shipping_address?.paymentMethod ||
        ''
      ).trim().toLowerCase();
      const isWhatsappOrder =
        SUPPORTED_WHATSAPP_METHODS.has(detectedMethod) ||
        (!existingPayRow && Boolean(resolvedOrder?.id));

      const normalizedUtr = existingPayRow?.transaction_reference
        ? normalizeUtrValue(existingPayRow.transaction_reference)
        : '';

      if (!isWhatsappOrder && (!normalizedUtr || !/^[0-9A-Z]{12}$/.test(normalizedUtr))) {
        return res.status(400).json({
          error: 'Manual UPI verification requires a valid 12-character alphanumeric UTR reference on the payment record.',
        });
      }

      const currentPayStatus = String(existingPayRow?.payment_status || resolvedOrder?.payment_status || '').trim().toLowerCase();
      if (currentPayStatus === 'rejected' || currentPayStatus === 'refunded') {
        return res.status(409).json({
          error: `Cannot mark a ${currentPayStatus} payment record as verified.`,
        });
      }

      const verifiedAt = new Date().toISOString();
      const verifiedBy = adminProfile?.email || adminUser?.email || 'Store Administrator';
      const auditNotes = typeof notes === 'string' && notes.trim()
        ? notes.trim()
        : isWhatsappOrder
          ? 'WhatsApp order confirmed & payment verified manually by administrator.'
          : 'Verified against merchant bank statement / ledger.';

      const existingRaw = (existingPayRow?.raw_details && typeof existingPayRow.raw_details === 'object')
        ? existingPayRow.raw_details
        : {};

      const mergedRawDetails = {
        ...existingRaw,
        verifiedAt,
        verifiedBy,
        verifiedByUserId: adminUser?.id || null,
        adminNotes: auditNotes,
        verifiedUtr: normalizedUtr || null,
        manualBankLedgerConfirmed: true,
      };

      if (existingPayRow?.id) {
        const { error: payErr } = await adminDb
          .from('payment_records')
          .update({
            payment_status: 'verified',
            verified_at: verifiedAt,
            verified_by: verifiedBy,
            raw_details: mergedRawDetails,
          })
          .eq('id', existingPayRow.id);

        if (payErr) {
          const mapped = mapAdminDbError(payErr, 'Failed to verify payment record');
          return res.status(mapped.status).json({ error: mapped.message });
        }
      }

      const targetOrderId = resolvedOrder?.id || existingPayRow?.order_id;
      let orderRow = resolvedOrder;
      if (!orderRow && targetOrderId) {
        const { data: fetchedOrd } = await adminDb
          .from('orders')
          .select('id, order_number, status, payment_status, shipping_address, shipment_updates, status_history')
          .eq('id', targetOrderId)
          .maybeSingle();
        orderRow = fetchedOrd || null;
      }

      const currentOrderStatus = String(orderRow?.status || 'order_placed').trim().toLowerCase();
      const nextOrderStatus = currentOrderStatus === 'order_placed' || currentOrderStatus === 'pending'
        ? 'confirmed'
        : currentOrderStatus;

      if (targetOrderId) {
        const milestone = {
          id: `milestone-verified-${Date.now()}`,
          status: nextOrderStatus,
          title: 'Payment Confirmed',
          description: isWhatsappOrder
            ? `WhatsApp order confirmed & marked paid by ${verifiedBy}. ${auditNotes}`
            : `Manual UPI UTR (${normalizedUtr}) verified by ${verifiedBy}. ${auditNotes}`,
          location: 'Shopcart Accounts & Audit',
          timestamp: verifiedAt,
        };
        const historyEntry = {
          status: nextOrderStatus,
          changedAt: verifiedAt,
          changedBy: verifiedBy,
          note: isWhatsappOrder
            ? `WhatsApp order payment confirmed: ${auditNotes}`
            : `UPI payment verified (UTR ${normalizedUtr}): ${auditNotes}`,
        };

        const fullOrderPayload: Record<string, any> = {
          status: nextOrderStatus,
          payment_status: 'verified',
          updated_at: verifiedAt,
          shipment_updates: [
            milestone,
            ...(Array.isArray(orderRow?.shipment_updates) ? orderRow.shipment_updates : []),
          ],
          status_history: [
            historyEntry,
            ...(Array.isArray(orderRow?.status_history) ? orderRow.status_history : []),
          ],
        };

        const { data: updatedOrdRows, error: ordErr } = await adminDb
          .from('orders')
          .update(fullOrderPayload)
          .eq('id', targetOrderId)
          .select('id, status');

        if (ordErr) {
          if (!supabaseAdmin && (ordErr.code === '42501' || /permission denied/i.test(ordErr.message || ''))) {
            const mapped = mapAdminDbError(ordErr, 'Failed to update order verification status');
            return res.status(mapped.status).json({ error: mapped.message });
          }

          const { data: minOrdRows, error: minOrdErr } = await adminDb
            .from('orders')
            .update({
              status: nextOrderStatus,
              payment_status: 'verified',
              updated_at: verifiedAt,
            })
            .eq('id', targetOrderId)
            .select('id, status');

          if (minOrdErr) {
            const mapped = mapAdminDbError(minOrdErr, 'Failed to update order verification status');
            return res.status(mapped.status).json({ error: mapped.message });
          }
          if (!minOrdRows || minOrdRows.length === 0) {
            return res.status(404).json({ error: 'Associated order record not found during verification.' });
          }
        } else if (!updatedOrdRows || updatedOrdRows.length === 0) {
          return res.status(404).json({ error: 'Associated order record not found during verification.' });
        }

        try {
          await adminDb.from('order_shipment_updates').insert({
            order_id: targetOrderId,
            status: nextOrderStatus,
            title: milestone.title,
            description: milestone.description,
            location: milestone.location,
            created_at: verifiedAt,
          });
        } catch {
          // Optional relational milestone table
        }
      }

      serverOrdersStore.forEach((ord) => {
        if (ord.id === targetOrderId || (orderRow?.order_number && ord.order_number === orderRow.order_number)) {
          ord.status = nextOrderStatus;
          ord.paymentStatus = 'verified';
          ord.payment_status = 'verified';
          ord.verified_at = verifiedAt;
          ord.verified_by = verifiedBy;
          ord.updated_at = verifiedAt;
          if (Array.isArray(ord.payment_records)) {
            ord.payment_records = ord.payment_records.map((p: any) => ({
              ...p,
              payment_status: 'verified',
              verified_at: verifiedAt,
              verified_by: verifiedBy,
              raw_details: mergedRawDetails,
            }));
          }
        }
      });
      saveOrdersToDisk();

      return res.json({
        success: true,
        orderId: targetOrderId,
        orderStatus: nextOrderStatus,
        paymentStatus: 'verified',
        verifiedAt,
        verifiedBy,
        utr: normalizedUtr || null,
        message: isWhatsappOrder
          ? 'WhatsApp order confirmed and marked as Paid.'
          : 'Payment successfully verified against merchant bank ledger.',
      });
    } catch (err: any) {
      return res.status(500).json({ error: err.message || 'Failed to verify payment' });
    }
  });

  // ---------------------------------------------------------------------------
  // ADMIN REJECT PAYMENT (/api/admin/reject-payment)
  // ---------------------------------------------------------------------------
  app.post('/api/admin/reject-payment', async (req: Request, res: Response) => {
    try {
      const adminDb = (req as any).adminSupabase;
      const adminUser = (req as any).adminUser;
      const adminProfile = (req as any).adminProfile;
      const { paymentRecordId, orderId, orderNumber, reason } = req.body || {};

      if (!paymentRecordId && !orderId && !orderNumber) {
        return res.status(400).json({ error: 'Missing paymentRecordId, orderId, or orderNumber' });
      }

      if (!adminDb) {
        return res.status(503).json({
          error: 'Database service unavailable: SUPABASE_SERVICE_ROLE_KEY or authenticated admin client is required.',
        });
      }

      const { row: resolvedOrder, error: orderLookupErr } = await resolveTargetOrderRow(adminDb, {
        orderId,
        orderNumber,
        selectColumns: 'id, order_number, status, payment_status, shipment_updates, status_history',
      });

      if (orderLookupErr) {
        const mapped = mapAdminDbError(orderLookupErr, 'Failed to lookup target order');
        return res.status(mapped.status).json({ error: mapped.message });
      }

      let payLookup = adminDb
        .from('payment_records')
        .select('id, order_id, payment_status, transaction_reference, raw_details');

      if (paymentRecordId && UUID_REGEX.test(String(paymentRecordId).trim())) {
        payLookup = payLookup.eq('id', String(paymentRecordId).trim());
      } else if (resolvedOrder?.id) {
        payLookup = payLookup.eq('order_id', resolvedOrder.id);
      } else {
        return res.status(404).json({ error: 'Matching order or payment record not found to reject.' });
      }

      const { data: existingPayRow, error: payLookupErr } = await payLookup.maybeSingle();
      if (payLookupErr) {
        const mapped = mapAdminDbError(payLookupErr, 'Failed to query payment record');
        return res.status(mapped.status).json({ error: mapped.message });
      }
      if (!existingPayRow && !resolvedOrder?.id) {
        return res.status(404).json({ error: 'No matching order or payment record found to reject.' });
      }

      const rejectionReason = (reason || 'Order payment could not be confirmed by store administrator').trim();
      const rejectedAt = new Date().toISOString();
      const rejectedBy = adminProfile?.email || adminUser?.email || 'Store Administrator';

      const existingRaw = (existingPayRow?.raw_details && typeof existingPayRow.raw_details === 'object')
        ? existingPayRow.raw_details
        : {};

      const mergedRawDetails = {
        ...existingRaw,
        rejectedAt,
        rejectedBy,
        rejectedByUserId: adminUser?.id || null,
        rejectionReason,
      };

      if (existingPayRow?.id) {
        const { error: payErr } = await adminDb
          .from('payment_records')
          .update({
            payment_status: 'rejected',
            rejection_reason: rejectionReason,
            raw_details: mergedRawDetails,
          })
          .eq('id', existingPayRow.id);

        if (payErr) {
          const mapped = mapAdminDbError(payErr, 'Failed to reject payment record');
          return res.status(mapped.status).json({ error: mapped.message });
        }
      }

      const targetOrderId = resolvedOrder?.id || existingPayRow?.order_id;
      if (targetOrderId) {
        const milestone = {
          id: `milestone-rejected-${Date.now()}`,
          status: 'cancelled',
          title: 'Payment Rejected & Order Cancelled',
          description: rejectionReason,
          location: 'Shopcart Accounts & Audit',
          timestamp: rejectedAt,
        };
        const historyEntry = {
          status: 'cancelled',
          changedAt: rejectedAt,
          changedBy: rejectedBy,
          note: `Payment rejected: ${rejectionReason}`,
        };

        const { data: updatedOrdRows, error: ordErr } = await adminDb
          .from('orders')
          .update({
            status: 'cancelled',
            payment_status: 'rejected',
            cancellation_reason: rejectionReason,
            cancelled_at: rejectedAt,
            cancelled_by: 'admin',
            updated_at: rejectedAt,
            shipment_updates: [
              milestone,
              ...(Array.isArray(resolvedOrder?.shipment_updates) ? resolvedOrder.shipment_updates : []),
            ],
            status_history: [
              historyEntry,
              ...(Array.isArray(resolvedOrder?.status_history) ? resolvedOrder.status_history : []),
            ],
          })
          .eq('id', targetOrderId)
          .select('id');

        if (ordErr) {
          if (!supabaseAdmin && (ordErr.code === '42501' || /permission denied/i.test(ordErr.message || ''))) {
            const mapped = mapAdminDbError(ordErr, 'Failed to update order rejection status');
            return res.status(mapped.status).json({ error: mapped.message });
          }

          const { data: minOrdRows, error: minOrdErr } = await adminDb
            .from('orders')
            .update({
              status: 'cancelled',
              payment_status: 'rejected',
              updated_at: rejectedAt,
            })
            .eq('id', targetOrderId)
            .select('id');
          if (minOrdErr) {
            const mapped = mapAdminDbError(minOrdErr, 'Failed to update order rejection status');
            return res.status(mapped.status).json({ error: mapped.message });
          }
          if (!minOrdRows || minOrdRows.length === 0) {
            return res.status(404).json({ error: 'Associated order record not found during rejection.' });
          }
        } else if (!updatedOrdRows || updatedOrdRows.length === 0) {
          return res.status(404).json({ error: 'Associated order record not found during rejection.' });
        }

        try {
          await adminDb.from('order_shipment_updates').insert({
            order_id: targetOrderId,
            status: 'cancelled',
            title: milestone.title,
            description: milestone.description,
            location: milestone.location,
            created_at: rejectedAt,
          });
        } catch {
          // Optional
        }
      }

      serverOrdersStore.forEach((ord) => {
        if (ord.id === targetOrderId || (resolvedOrder?.order_number && ord.order_number === resolvedOrder.order_number)) {
          ord.status = 'cancelled';
          ord.paymentStatus = 'rejected';
          ord.payment_status = 'rejected';
          ord.rejection_reason = rejectionReason;
          ord.cancellation_reason = rejectionReason;
          ord.cancelled_at = rejectedAt;
          ord.cancelled_by = 'admin';
          ord.updated_at = rejectedAt;
        }
      });
      saveOrdersToDisk();

      return res.json({
        success: true,
        paymentStatus: 'rejected',
        rejectedAt,
        rejectedBy,
        rejectionReason,
        message: `Payment rejected: ${rejectionReason}`,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err.message || 'Failed to reject payment' });
    }
  });

  // ---------------------------------------------------------------------------
  // ADMIN REQUEST REPLACEMENT SCREENSHOT (/api/admin/request-new-screenshot)
  // ---------------------------------------------------------------------------
  app.post('/api/admin/request-new-screenshot', async (req: Request, res: Response) => {
    try {
      const adminDb = (req as any).adminSupabase;
      const adminUser = (req as any).adminUser;
      const adminProfile = (req as any).adminProfile;
      const { paymentRecordId, orderId, orderNumber, reason, message } = req.body || {};

      if (!paymentRecordId && !orderId && !orderNumber) {
        return res.status(400).json({ error: 'Missing paymentRecordId, orderId, or orderNumber' });
      }

      if (!adminDb) {
        return res.status(503).json({
          error: 'Database service unavailable: SUPABASE_SERVICE_ROLE_KEY or authenticated admin client is required.',
        });
      }

      const { row: resolvedOrder, error: orderLookupErr } = await resolveTargetOrderRow(adminDb, {
        orderId,
        orderNumber,
        selectColumns: 'id, order_number',
      });

      if (orderLookupErr) {
        const mapped = mapAdminDbError(orderLookupErr, 'Failed to lookup target order');
        return res.status(mapped.status).json({ error: mapped.message });
      }

      let payLookup = adminDb
        .from('payment_records')
        .select('id, order_id, raw_details');

      if (paymentRecordId && UUID_REGEX.test(String(paymentRecordId).trim())) {
        payLookup = payLookup.eq('id', String(paymentRecordId).trim());
      } else if (resolvedOrder?.id) {
        payLookup = payLookup.eq('order_id', resolvedOrder.id);
      } else {
        return res.status(404).json({ error: 'Matching order or payment record not found.' });
      }

      const { data: existingPayRow, error: payLookupErr } = await payLookup.maybeSingle();
      if (payLookupErr) {
        const mapped = mapAdminDbError(payLookupErr, 'Failed to query payment record');
        return res.status(mapped.status).json({ error: mapped.message });
      }
      if (!existingPayRow) {
        return res.status(404).json({ error: 'No matching payment record found.' });
      }

      const note = (message || reason || 'Uploaded screenshot is blurry or unreadable. Please provide a clear receipt.').trim();
      const requestedAt = new Date().toISOString();
      const requestedBy = adminProfile?.email || adminUser?.email || 'Store Administrator';

      const existingRaw = (existingPayRow.raw_details && typeof existingPayRow.raw_details === 'object')
        ? existingPayRow.raw_details
        : {};

      const { error: payUpdErr } = await adminDb
        .from('payment_records')
        .update({
          payment_status: 'awaiting_payment',
          raw_details: {
            ...existingRaw,
            screenshotRequestedAt: requestedAt,
            requestedBy,
            requestNote: note,
          },
        })
        .eq('id', existingPayRow.id);

      if (payUpdErr) {
        const mapped = mapAdminDbError(payUpdErr, 'Failed to update payment record screenshot request');
        return res.status(mapped.status).json({ error: mapped.message });
      }

      const targetOrderId = resolvedOrder?.id || existingPayRow.order_id;
      if (targetOrderId) {
        await adminDb
          .from('orders')
          .update({
            payment_status: 'awaiting_payment',
            updated_at: requestedAt,
          })
          .eq('id', targetOrderId);
      }

      return res.json({
        success: true,
        paymentStatus: 'awaiting_payment',
        requestedAt,
        message: `Replacement screenshot requested: ${note}`,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err.message || 'Failed to request new screenshot' });
    }
  });

  // ---------------------------------------------------------------------------
  // SUPABASE STATUS / VERIFY / SAVE DIAGNOSTIC APIS (Strictly Admin-Only)
  // ---------------------------------------------------------------------------
  app.get('/api/supabase/status', requireAdmin, async (_req: Request, res: Response) => {
    const currentUrl = (process.env.VITE_SUPABASE_URL || supabaseUrl || '').trim();
    const currentKey = (process.env.VITE_SUPABASE_ANON_KEY || supabaseAnonKey || '').trim();

    const isConfigured = Boolean(currentUrl && currentKey && !currentUrl.includes('your-project-id') && currentUrl.startsWith('http'));

    if (!isConfigured) {
      return res.json({
        configured: false,
        isLive: false,
        url: currentUrl ? `${currentUrl.slice(0, 15)}...` : '',
        message: 'Supabase credentials are not configured in environment or .env file.',
      });
    }

    const startTime = Date.now();
    try {
      const testClient = createClient(currentUrl, currentKey, {
        auth: { persistSession: false },
      });

      const { data: categories, error: catError } = await testClient
        .from('categories')
        .select('id, name')
        .limit(10);

      const latencyMs = Date.now() - startTime;

      if (catError) {
        return res.json({
          configured: true,
          isLive: false,
          url: currentUrl,
          latencyMs,
          message: `Connected to Supabase URL, but database returned error: ${catError.message}`,
          error: catError,
        });
      }

      const { data: products } = await testClient
        .from('products')
        .select('id')
        .limit(5);

      return res.json({
        configured: true,
        isLive: true,
        url: currentUrl,
        latencyMs,
        categoryCount: categories?.length || 0,
        productCount: products?.length || 0,
        message: `Successfully connected to live Supabase PostgreSQL (${latencyMs}ms latency). ${categories?.length || 0} categories, ${products?.length || 0}+ products verified.`,
      });
    } catch (err: any) {
      return res.json({
        configured: true,
        isLive: false,
        url: currentUrl,
        latencyMs: Date.now() - startTime,
        message: `Failed to ping Supabase: ${err.message}`,
      });
    }
  });

  app.post('/api/supabase/verify', requireAdmin, async (req: Request, res: Response) => {
    try {
      const { url, anonKey } = req.body || {};

      if (!url || !anonKey) {
        return res.status(400).json({ success: false, message: 'Please provide both Supabase Project URL and Anon Public Key.' });
      }

      const trimmedUrl = String(url).trim();
      const trimmedKey = String(anonKey).trim();

      if (!trimmedUrl.startsWith('https://')) {
        return res.status(400).json({ success: false, message: 'Supabase Project URL must start with https://' });
      }

      const startTime = Date.now();
      const client = createClient(trimmedUrl, trimmedKey, { auth: { persistSession: false } });

      const { data: cats, error: catErr } = await client.from('categories').select('id, name').limit(15);
      if (catErr) {
        return res.status(400).json({
          success: false,
          step: 'categories',
          latencyMs: Date.now() - startTime,
          message: `Categories query failed: ${catErr.message}.`,
        });
      }

      const { data: prods, error: prodErr } = await client.from('products').select('id, name, price').limit(15);
      if (prodErr) {
        return res.status(400).json({
          success: false,
          step: 'products',
          latencyMs: Date.now() - startTime,
          message: `Products query failed: ${prodErr.message}`,
        });
      }

      const { data: inv, error: invErr } = await client.from('inventory').select('product_id, stock_count').limit(15);
      if (invErr) {
        return res.status(400).json({
          success: false,
          step: 'inventory',
          latencyMs: Date.now() - startTime,
          message: `Inventory query failed: ${invErr.message}`,
        });
      }

      const { error: orderErr } = await client.from('orders').select('id').limit(1);
      const latencyMs = Date.now() - startTime;

      return res.json({
        success: true,
        latencyMs,
        url: trimmedUrl,
        verifiedTables: {
          categories: cats?.length || 0,
          products: prods?.length || 0,
          inventory: inv?.length || 0,
          ordersIsolatedByRLS: !orderErr,
        },
        message: `Verified! Successfully queried live PostgreSQL tables in ${latencyMs}ms.`,
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, message: err.message || 'Verification exception' });
    }
  });

  app.post('/api/supabase/save', requireAdmin, async (req: Request, res: Response) => {
    try {

      if (isServerlessRuntime) {
        return res.status(400).json({
          success: false,
          message: 'Serverless environment is read-only. Manage Supabase environment variables in Vercel Project Settings.',
        });
      }

      const { url, anonKey } = req.body || {};

      if (!url || !anonKey) {
        return res.status(400).json({ success: false, message: 'Missing URL or Anon Key' });
      }

      const trimmedUrl = String(url).trim();
      const trimmedKey = String(anonKey).trim();

      const client = createClient(trimmedUrl, trimmedKey, { auth: { persistSession: false } });
      const { error: testErr } = await client.from('categories').select('id').limit(1);

      if (testErr) {
        return res.status(400).json({
          success: false,
          message: `Connection failed: ${testErr.message}. Please check your Project URL and Anon Key.`,
        });
      }

      process.env.VITE_SUPABASE_URL = trimmedUrl;
      process.env.VITE_SUPABASE_ANON_KEY = trimmedKey;

      const envPath = path.resolve(process.cwd(), '.env');
      let envContent = '';
      if (fs.existsSync(envPath)) {
        envContent = fs.readFileSync(envPath, 'utf-8');
      }

      const lines = envContent.split('\n');
      let hasUrl = false;
      let hasKey = false;

      const newLines = lines.map((l) => {
        if (l.trim().startsWith('VITE_SUPABASE_URL=')) {
          hasUrl = true;
          return `VITE_SUPABASE_URL="${trimmedUrl}"`;
        }
        if (l.trim().startsWith('VITE_SUPABASE_ANON_KEY=')) {
          hasKey = true;
          return `VITE_SUPABASE_ANON_KEY="${trimmedKey}"`;
        }
        return l;
      });

      if (!hasUrl) {
        newLines.push(`VITE_SUPABASE_URL="${trimmedUrl}"`);
      }
      if (!hasKey) {
        newLines.push(`VITE_SUPABASE_ANON_KEY="${trimmedKey}"`);
      }

      fs.writeFileSync(envPath, newLines.filter(Boolean).join('\n') + '\n', 'utf-8');

      return res.json({
        success: true,
        message: 'Supabase credentials saved and verified against live database!',
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, message: err.message || 'Failed to save configuration' });
    }
  });

  // ===========================================================================
  // PRODUCT VIDEOS (MULTI-PLATFORM EMBEDS & DIRECT) + LIKES, COMMENTS & SHARES
  // ===========================================================================
  const ALLOWED_INSTAGRAM_HOSTS = new Set([
    'instagram.com',
    'www.instagram.com',
    'm.instagram.com',
  ]);
  const ALLOWED_FACEBOOK_HOSTS = new Set([
    'facebook.com',
    'www.facebook.com',
    'm.facebook.com',
    'web.facebook.com',
    'fb.watch',
    'www.fb.watch',
  ]);
  const ALLOWED_X_HOSTS = new Set([
    'x.com',
    'www.x.com',
    'mobile.x.com',
    'twitter.com',
    'www.twitter.com',
    'mobile.twitter.com',
  ]);
  const ALLOWED_REDDIT_HOSTS = new Set([
    'reddit.com',
    'www.reddit.com',
    'old.reddit.com',
    'm.reddit.com',
    'np.reddit.com',
  ]);
  const ALLOWED_TIKTOK_HOSTS = new Set([
    'tiktok.com',
    'www.tiktok.com',
    'm.tiktok.com',
  ]);
  const INSTAGRAM_PATH_REGEX =
    /^(?:\/[A-Za-z0-9._-]+)?\/(reel|reels|p|tv)\/([A-Za-z0-9_-]{5,32})(?:\/|$)/i;
  const X_STATUS_REGEX =
    /^\/(?:i\/web\/status|i\/status|[A-Za-z0-9_]{1,30}\/status(?:es)?)\/(\d{5,25})(?:\/|$)/i;
  const REDDIT_POST_REGEX =
    /^\/r\/([A-Za-z0-9_]{2,50})\/comments\/([A-Za-z0-9]{4,16})(?:\/|$)/i;
  const TIKTOK_VIDEO_REGEX =
    /^\/(?:@[A-Za-z0-9._-]+\/)?video\/(\d{6,25})(?:\/|$)/i;
  const DIRECT_VIDEO_EXT_REGEX = /\.(mp4|webm|mov|m4v|ogv)(?:$|\?)/i;

  const parseServerCleanVideoUrl = (
    rawUrl: string
  ):
    | { valid: true; kind: 'instagram' | 'facebook' | 'x' | 'reddit' | 'tiktok' | 'direct' | 'embed' | 'unsupported_embed'; canonicalUrl: string }
    | { valid: false; code?: string; error: string } => {
    const trimmed = String(rawUrl || '').trim();
    if (!trimmed) {
      return { valid: false, error: 'Video URL is required.' };
    }
    const lower = trimmed.toLowerCase();
    if (
      lower.startsWith('data:') ||
      lower.startsWith('blob:') ||
      lower.startsWith('javascript:') ||
      lower.startsWith('vbscript:')
    ) {
      return {
        valid: false,
        error: 'Data or blob URLs cannot be saved directly. Upload an MP4 video or paste a public HTTP(S) video URL.',
      };
    }

    let parsed: URL;
    try {
      const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
      parsed = new URL(withProto);
    } catch {
      return {
        valid: false,
        error: 'Enter a valid public video URL (Instagram, Facebook, X, Reddit, YouTube, TikTok, Vimeo, or direct .mp4/.webm).',
      };
    }

    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { valid: false, error: 'Only HTTP(S) video URLs are supported.' };
    }

    const host = parsed.hostname.toLowerCase();
    const pathname = parsed.pathname || '';

    // 1. Instagram Reels / Posts / TV
    if (ALLOWED_INSTAGRAM_HOSTS.has(host)) {
      const match = pathname.match(INSTAGRAM_PATH_REGEX);
      if (!match || !match[1] || !match[2]) {
        return {
          valid: false,
          error:
            'Could not find a valid Instagram Reel or Post ID. Use a public URL like https://www.instagram.com/reel/SHORTCODE/.',
        };
      }
      const rawType = match[1].toLowerCase();
      const mediaType = rawType === 'reels' ? 'reel' : rawType;
      return {
        valid: true,
        kind: 'instagram',
        canonicalUrl: `https://www.instagram.com/${mediaType}/${match[2]}/`,
      };
    }

    // 2. Facebook Reels / Watch / Videos
    if (ALLOWED_FACEBOOK_HOSTS.has(host)) {
      if (host === 'fb.watch' || host === 'www.fb.watch') {
        const code = pathname.split('/').filter(Boolean)[0];
        if (!code || !/^[A-Za-z0-9_-]{4,64}$/.test(code)) {
          return { valid: false, error: 'Enter a valid Facebook video link.' };
        }
        return { valid: true, kind: 'facebook', canonicalUrl: `https://fb.watch/${code}/` };
      }
      const reelMatch = pathname.match(/^\/(?:reel|reels)\/([A-Za-z0-9_-]{5,32})(?:\/|$)/i);
      if (reelMatch && reelMatch[1]) {
        return { valid: true, kind: 'facebook', canonicalUrl: `https://www.facebook.com/reel/${reelMatch[1]}/` };
      }
      const watchId = parsed.searchParams.get('v');
      if (pathname.startsWith('/watch') && watchId && /^\d{5,30}$/.test(watchId)) {
        return { valid: true, kind: 'facebook', canonicalUrl: `https://www.facebook.com/watch/?v=${watchId}` };
      }
      const videosMatch = pathname.match(/^\/(?:[^/]+\/)?videos\/(?:[^/]+\/)?(\d{5,30})(?:\/|$)/i);
      if (videosMatch && videosMatch[1]) {
        return { valid: true, kind: 'facebook', canonicalUrl: `https://www.facebook.com${pathname.replace(/\/+$/, '')}/` };
      }
      const shareMatch = pathname.match(/^\/share\/(r|v)\/([A-Za-z0-9_-]{5,64})(?:\/|$)/i);
      if (shareMatch && shareMatch[1] && shareMatch[2]) {
        return {
          valid: true,
          kind: 'unsupported_embed',
          canonicalUrl: `https://www.facebook.com/share/${shareMatch[1].toLowerCase()}/${shareMatch[2]}/`,
        };
      }
      return {
        valid: false,
        error: 'Could not recognize a Facebook Reel or Video ID. Paste a public link like https://www.facebook.com/reel/ID/ or https://www.facebook.com/watch/?v=ID.',
      };
    }

    // 3. X (Twitter) Video Posts
    if (ALLOWED_X_HOSTS.has(host)) {
      const match = pathname.match(X_STATUS_REGEX);
      if (!match || !match[1]) {
        return { valid: false, error: 'Could not find a valid X (Twitter) post ID. Paste a URL like https://x.com/user/status/1234567890.' };
      }
      return { valid: true, kind: 'x', canonicalUrl: `https://x.com/i/status/${match[1]}` };
    }

    // 4. Reddit Video Posts
    if (ALLOWED_REDDIT_HOSTS.has(host)) {
      const match = pathname.match(REDDIT_POST_REGEX);
      if (match && match[1] && match[2]) {
        return { valid: true, kind: 'reddit', canonicalUrl: `https://www.reddit.com/r/${match[1]}/comments/${match[2]}/` };
      }
      if (/^\/r\/[A-Za-z0-9_]{2,50}\/s\/[A-Za-z0-9_-]{4,32}/i.test(pathname)) {
        return { valid: true, kind: 'unsupported_embed', canonicalUrl: parsed.toString() };
      }
      return { valid: false, error: 'Could not find a Reddit post ID. Paste a URL like https://www.reddit.com/r/subreddit/comments/POST_ID/.' };
    }
    if (host === 'v.redd.it' || host === 'redd.it') {
      return { valid: true, kind: 'unsupported_embed', canonicalUrl: parsed.toString() };
    }

    // 5. TikTok Videos
    if (ALLOWED_TIKTOK_HOSTS.has(host)) {
      const match = pathname.match(TIKTOK_VIDEO_REGEX);
      if (!match || !match[1]) {
        return { valid: false, error: 'Could not find a TikTok video ID. Paste a URL like https://www.tiktok.com/@user/video/1234567890.' };
      }
      return { valid: true, kind: 'tiktok', canonicalUrl: `https://www.tiktok.com/video/${match[1]}` };
    }
    if (host === 'vm.tiktok.com' || host === 'vt.tiktok.com') {
      return { valid: true, kind: 'unsupported_embed', canonicalUrl: parsed.toString() };
    }

    // 6. Shopcart Native Hosted Videos (Supabase Storage 'shopcart-videos' & legacy 'product-videos') & Direct HTML5 Videos
    const isSupabaseProductVideo =
      host.endsWith('.supabase.co') &&
      /^\/storage\/v1\/object\/(?:public|sign)\/(?:shopcart-videos|product-videos)\/.+/i.test(pathname);
    if (isSupabaseProductVideo || DIRECT_VIDEO_EXT_REGEX.test(pathname)) {
      return { valid: true, kind: 'direct', canonicalUrl: parsed.toString() };
    }

    const isDirectVideoCdn =
      (host === 'res.cloudinary.com' && pathname.includes('/video/upload/')) ||
      host === 'videos.pexels.com' ||
      (host === 'player.vimeo.com' && pathname.includes('/progressive_redirect/')) ||
      (host.endsWith('.b-cdn.net') && !pathname.endsWith('/')) ||
      (host.endsWith('.r2.dev') && !pathname.endsWith('/')) ||
      (host === 'cdn.coverr.co' && pathname.includes('/videos/'));

    if (isDirectVideoCdn) {
      return { valid: true, kind: 'direct', canonicalUrl: parsed.toString() };
    }

    // 7. Cloudflare Stream, Mux, Bunny Stream, Vimeo, YouTube, Dailymotion, Streamable
    if (
      host === 'iframe.cloudflarestream.com' ||
      host === 'watch.cloudflarestream.com' ||
      /^customer-[a-z0-9]+\.cloudflarestream\.com$/i.test(host)
    ) {
      const streamId = pathname.split('/').filter(Boolean)[0];
      if (streamId) {
        return { valid: true, kind: 'embed', canonicalUrl: parsed.toString() };
      }
    }

    if (host === 'player.mux.com') {
      const playbackId = pathname.split('/').filter(Boolean)[0];
      if (playbackId) {
        return { valid: true, kind: 'embed', canonicalUrl: `https://player.mux.com/${playbackId}` };
      }
    }

    if (host === 'iframe.mediadelivery.net') {
      const m = pathname.match(/^\/(?:embed|play)\/([^/]+)\/([^/]+)/i);
      if (m && m[1] && m[2]) {
        return {
          valid: true,
          kind: 'embed',
          canonicalUrl: `https://iframe.mediadelivery.net/embed/${m[1]}/${m[2]}`,
        };
      }
    }

    if (host === 'vimeo.com' || host === 'www.vimeo.com' || host === 'player.vimeo.com') {
      const m = pathname.match(/(?:\/video\/|\/)(\d{5,15})/);
      if (m && m[1]) {
        return { valid: true, kind: 'embed', canonicalUrl: `https://vimeo.com/${m[1]}` };
      }
    }

    if (
      host === 'youtube.com' ||
      host === 'www.youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'youtu.be' ||
      host === 'www.youtube-nocookie.com' ||
      host === 'youtube-nocookie.com'
    ) {
      let ytId = '';
      const isShorts = /^\/shorts\/[A-Za-z0-9_-]{11}(?:\/|$)/i.test(pathname);
      if (host === 'youtu.be') {
        ytId = pathname.split('/').filter(Boolean)[0] || '';
      } else if (pathname.startsWith('/watch')) {
        ytId = parsed.searchParams.get('v') || '';
      } else {
        const m = pathname.match(/^\/(?:embed|shorts|live)\/([A-Za-z0-9_-]{11})(?:\/|$)/i);
        if (m && m[1]) ytId = m[1];
      }
      if (/^[A-Za-z0-9_-]{11}$/.test(ytId)) {
        return {
          valid: true,
          kind: 'embed',
          canonicalUrl: isShorts
            ? `https://www.youtube.com/shorts/${ytId}`
            : `https://www.youtube.com/watch?v=${ytId}`,
        };
      }
    }

    if (host === 'dailymotion.com' || host === 'www.dailymotion.com' || host === 'dai.ly') {
      const dmMatch =
        host === 'dai.ly'
          ? pathname.match(/^\/([A-Za-z0-9]{5,15})(?:\/|$)/)
          : pathname.match(/^\/(?:embed\/)?video\/([A-Za-z0-9]{5,15})(?:_|\/|$)/i);
      if (dmMatch && dmMatch[1]) {
        return { valid: true, kind: 'embed', canonicalUrl: `https://www.dailymotion.com/video/${dmMatch[1]}` };
      }
    }

    if (host === 'streamable.com' || host === 'www.streamable.com') {
      const smMatch = pathname.match(/^\/(?:e\/)?([A-Za-z0-9]{4,16})(?:\/|$)/);
      if (smMatch && smMatch[1]) {
        return { valid: true, kind: 'embed', canonicalUrl: `https://streamable.com/${smMatch[1]}` };
      }
    }

    // 8. Known non-embeddable platforms (accepted with honest fallback on player)
    if (
      host === 'threads.net' ||
      host.endsWith('.threads.net') ||
      host === 'threads.com' ||
      host.endsWith('.threads.com') ||
      host === 'pinterest.com' ||
      host.endsWith('.pinterest.com') ||
      host === 'pin.it' ||
      host === 'linkedin.com' ||
      host.endsWith('.linkedin.com') ||
      host === 'snapchat.com' ||
      host.endsWith('.snapchat.com')
    ) {
      return { valid: true, kind: 'unsupported_embed', canonicalUrl: parsed.toString() };
    }

    return {
      valid: false,
      error:
        'Unsupported video URL. Paste a public video URL from Instagram, Facebook, X (Twitter), Reddit, TikTok, YouTube, Vimeo, Dailymotion, Streamable, or a direct video link (.mp4, .webm, .mov).',
    };
  };

  const isMissingSavedVideosTableError = (err: any): boolean => {
    const code = String(err?.code || '');
    const msg = String(err?.message || '').toLowerCase();
    return (
      code === '42P01' ||
      code === 'PGRST205' ||
      (msg.includes('saved_videos') &&
        (msg.includes('schema cache') || msg.includes('does not exist') || msg.includes('relation')))
    );
  };

  const isSafeThumbnailUrl = (rawUrl: string): boolean => {
    const trimmed = String(rawUrl || '').trim();
    if (!trimmed) return false;
    const lower = trimmed.toLowerCase();
    if (
      lower.startsWith('data:') ||
      lower.startsWith('blob:') ||
      lower.startsWith('javascript:') ||
      lower.startsWith('vbscript:')
    ) {
      return false;
    }
    try {
      const parsed = new URL(trimmed);
      return parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch {
      return false;
    }
  };

  const isMissingDisplayOrderColumnError = (err: any): boolean => {
    const code = String(err?.code || '');
    const msg = String(err?.message || '').toLowerCase();
    return (
      (code === '42703' || code === 'PGRST204' || msg.includes('display_order')) &&
      msg.includes('display_order')
    );
  };

  const normalizeDisplayOrder = (val: unknown): number => {
    const num = Number(val);
    if (!Number.isFinite(num)) return 0;
    return Math.max(0, Math.min(99999, Math.floor(num)));
  };

  const sortVideoRows = (rows: any[]): any[] => {
    return [...rows].sort((a, b) => {
      const orderA = Number.isFinite(Number(a?.display_order)) ? Number(a.display_order) : 0;
      const orderB = Number.isFinite(Number(b?.display_order)) ? Number(b.display_order) : 0;
      if (orderA !== orderB) return orderA - orderB;
      const timeA = new Date(a?.created_at || 0).getTime();
      const timeB = new Date(b?.created_at || 0).getTime();
      return timeB - timeA;
    });
  };

  app.get('/api/videos', async (req: Request, res: Response) => {
    try {
      const db = activeSupabaseAdmin || activeSupabaseAnon;
      if (!db) {
        return res.json({ videos: [] });
      }

      let viewerUserId: string | null = null;
      let viewerDbClient: any = null;
      if (req.headers.authorization) {
        const authCheck = await verifyBearer(req);
        if (authCheck.user && !authCheck.errorStatus) {
          viewerUserId = authCheck.user.id;
          viewerDbClient = activeSupabaseAdmin || authCheck.userClient;
        }
      }

      const { data: videoRows, error: vidErr } = await db
        .from('videos')
        .select('*')
        .eq('is_active', true)
        .order('created_at', { ascending: false });

      if (vidErr) {
        const errCode = String(vidErr.code || '');
        const errMsg = String(vidErr.message || '').toLowerCase();
        if (errCode === '42P01' || errCode === 'PGRST205' || errMsg.includes('relation') || errMsg.includes('schema cache')) {
          return res.json({ videos: [], migrationPending: true });
        }
        return res.status(400).json({ error: vidErr.message });
      }

      const videosList = sortVideoRows(videoRows || []);
      const videoIds = videosList.map((v: any) => v.id);
      const likedVideoIds = new Set<string>();
      const savedVideoIds = new Set<string>();
      const likesCountMap = new Map<string, number>();
      const commentsCountMap = new Map<string, number>();
      const savesCountMap = new Map<string, number>();

      if (videoIds.length > 0) {
        const { data: likesRows } = await db
          .from('video_likes')
          .select('video_id, user_id')
          .in('video_id', videoIds);

        if (Array.isArray(likesRows)) {
          for (const lr of likesRows) {
            likesCountMap.set(lr.video_id, (likesCountMap.get(lr.video_id) || 0) + 1);
            if (viewerUserId && lr.user_id === viewerUserId) {
              likedVideoIds.add(lr.video_id);
            }
          }
        }

        const { data: commentRows, error: commentCountErr } = await db
          .from('video_comments')
          .select('video_id')
          .in('video_id', videoIds);

        if (!commentCountErr && Array.isArray(commentRows)) {
          for (const cr of commentRows) {
            commentsCountMap.set(cr.video_id, (commentsCountMap.get(cr.video_id) || 0) + 1);
          }
        }

        if (viewerUserId && viewerDbClient) {
          const { data: savedRows, error: savedErr } = await viewerDbClient
            .from('saved_videos')
            .select('video_id, user_id')
            .eq('user_id', viewerUserId)
            .in('video_id', videoIds);

          if (!savedErr && Array.isArray(savedRows)) {
            for (const sr of savedRows) {
              savedVideoIds.add(sr.video_id);
            }
          }
        }

        if (activeSupabaseAdmin) {
          const { data: allSavedRows, error: allSavedErr } = await activeSupabaseAdmin
            .from('saved_videos')
            .select('video_id')
            .in('video_id', videoIds);

          if (!allSavedErr && Array.isArray(allSavedRows)) {
            for (const sr of allSavedRows) {
              savesCountMap.set(sr.video_id, (savesCountMap.get(sr.video_id) || 0) + 1);
            }
          }
        }
      }

      const productIds = Array.from(
        new Set(videosList.map((v: any) => v.product_id).filter(Boolean))
      ) as string[];
      const productMap = new Map<string, any>();

      if (productIds.length > 0) {
        const { data: prodRows, error: prodErr } = await db
          .from('products')
          .select('id, name, brand, category_name, price, original_price, short_description, image_url, images, visual_type, accent_color, is_active')
          .in('id', productIds);
        if (prodErr) {
          console.warn('[GET /api/videos] Product association lookup error:', prodErr.message);
        }
        if (Array.isArray(prodRows)) {
          for (const p of prodRows) {
            const imgs = Array.isArray(p.images) ? p.images : p.image_url ? [p.image_url] : [];
            productMap.set(p.id, {
              id: p.id,
              name: p.name,
              brand: p.brand,
              category: p.category_name || '',
              price: Number(p.price || 0),
              originalPrice: Number(p.original_price || p.price || 0),
              shortDescription: p.short_description || '',
              image: p.image_url || imgs[0] || null,
              images: imgs,
              visualType: p.visual_type || 'headphones',
              accentColor: p.accent_color || '#0b5c37',
              inStock: p.is_active !== false,
            });
          }
        }
      }

      const formatted = videosList.map((v: any) => ({
        id: v.id,
        title: v.title,
        description: v.description || '',
        videoUrl: v.video_url,
        thumbnailUrl: v.thumbnail_url || null,
        productId: v.product_id || null,
        displayOrder: Number.isFinite(Number(v.display_order)) ? Number(v.display_order) : 0,
        likesCount: likesCountMap.has(v.id) ? likesCountMap.get(v.id)! : Number(v.likes_count || 0),
        commentsCount: commentsCountMap.has(v.id)
          ? commentsCountMap.get(v.id)!
          : Number(v.comments_count || 0),
        sharesCount: Number(v.shares_count || 0),
        savesCount: savesCountMap.has(v.id) ? savesCountMap.get(v.id)! : Number(v.saves_count || 0),
        userHasLiked: likedVideoIds.has(v.id),
        userHasSaved: savedVideoIds.has(v.id),
        isActive: v.is_active !== false,
        createdAt: v.created_at,
        updatedAt: v.updated_at,
        product: v.product_id ? productMap.get(v.product_id) || null : null,
      }));

      return res.json({ videos: formatted });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to load videos' });
    }
  });

  app.get('/api/videos/saved', async (req: Request, res: Response) => {
    try {
      const verification = await verifyBearer(req);
      if (verification.errorStatus || !verification.user) {
        return res.status(verification.errorStatus || 401).json({
          error: 'Sign in required to view your saved videos.',
        });
      }

      const db = activeSupabaseAdmin || verification.userClient;
      if (!db) {
        return res.status(503).json({ error: 'Database client unavailable.' });
      }

      const { data: savedRows, error: savedErr } = await db
        .from('saved_videos')
        .select('video_id, created_at')
        .eq('user_id', verification.user.id)
        .order('created_at', { ascending: false });

      if (savedErr) {
        if (isMissingSavedVideosTableError(savedErr)) {
          return res.json({ videos: [], migrationPending: true });
        }
        return res.status(400).json({ error: savedErr.message });
      }

      const orderedIds = (savedRows || []).map((r: any) => r.video_id).filter(Boolean);
      if (orderedIds.length === 0) {
        return res.json({ videos: [] });
      }

      const { data: videoRows, error: vidErr } = await db
        .from('videos')
        .select('*')
        .in('id', orderedIds)
        .eq('is_active', true);

      if (vidErr) {
        return res.status(400).json({ error: vidErr.message });
      }

      const videoById = new Map<string, any>();
      for (const v of videoRows || []) {
        videoById.set(v.id, v);
      }

      const orderedVideos = orderedIds
        .map((id: string) => videoById.get(id))
        .filter(Boolean);

      const productIds = Array.from(
        new Set(orderedVideos.map((v: any) => v.product_id).filter(Boolean))
      ) as string[];
      const productMap = new Map<string, any>();

      if (productIds.length > 0) {
        const { data: prodRows } = await db
          .from('products')
          .select('id, name, brand, category_name, price, original_price, short_description, image_url, images, visual_type, accent_color, is_active')
          .in('id', productIds);
        if (Array.isArray(prodRows)) {
          for (const p of prodRows) {
            const imgs = Array.isArray(p.images) ? p.images : p.image_url ? [p.image_url] : [];
            productMap.set(p.id, {
              id: p.id,
              name: p.name,
              brand: p.brand,
              category: p.category_name || '',
              price: Number(p.price || 0),
              originalPrice: Number(p.original_price || p.price || 0),
              shortDescription: p.short_description || '',
              image: p.image_url || imgs[0] || null,
              images: imgs,
              visualType: p.visual_type || 'headphones',
              accentColor: p.accent_color || '#0b5c37',
              inStock: p.is_active !== false,
            });
          }
        }
      }

      const formatted = orderedVideos.map((v: any) => ({
        id: v.id,
        title: v.title,
        description: v.description || '',
        videoUrl: v.video_url,
        thumbnailUrl: v.thumbnail_url || null,
        productId: v.product_id || null,
        displayOrder: Number.isFinite(Number(v.display_order)) ? Number(v.display_order) : 0,
        likesCount: Number(v.likes_count || 0),
        commentsCount: Number(v.comments_count || 0),
        savesCount: Number(v.saves_count || 0),
        userHasLiked: false,
        userHasSaved: true,
        isActive: v.is_active !== false,
        createdAt: v.created_at,
        updatedAt: v.updated_at,
        product: v.product_id ? productMap.get(v.product_id) || null : null,
      }));

      return res.json({ videos: formatted });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to load saved videos' });
    }
  });

  app.post('/api/videos/:id/like', async (req: Request, res: Response) => {
    try {
      const verification = await verifyBearer(req);
      if (verification.errorStatus || !verification.user) {
        return res.status(verification.errorStatus || 401).json({
          error: 'Sign in required to like product videos.',
        });
      }

      const db = activeSupabaseAdmin || verification.userClient;
      if (!db) {
        return res.status(503).json({ error: 'Database client unavailable.' });
      }

      const videoId = String(req.params.id || '').trim();
      if (!UUID_REGEX.test(videoId)) {
        return res.status(400).json({ error: 'Invalid video ID.' });
      }

      const { data: videoRow, error: videoCheckErr } = await db
        .from('videos')
        .select('id, is_active')
        .eq('id', videoId)
        .maybeSingle();

      if (videoCheckErr) {
        return res.status(400).json({ error: videoCheckErr.message });
      }
      if (!videoRow || videoRow.is_active === false) {
        return res.status(404).json({ error: 'Video not found.' });
      }

      const userId = verification.user.id;
      const { data: existingLike } = await db
        .from('video_likes')
        .select('id')
        .eq('video_id', videoId)
        .eq('user_id', userId)
        .maybeSingle();

      let liked = false;
      if (existingLike?.id) {
        const { error: delErr } = await db
          .from('video_likes')
          .delete()
          .eq('video_id', videoId)
          .eq('user_id', userId);
        if (delErr) {
          return res.status(400).json({ error: delErr.message });
        }
        liked = false;
      } else {
        const { error: insErr } = await db
          .from('video_likes')
          .upsert({ video_id: videoId, user_id: userId }, { onConflict: 'video_id,user_id', ignoreDuplicates: true });
        if (insErr) {
          return res.status(400).json({ error: insErr.message });
        }
        liked = true;
      }

      const { count: realCount } = await db
        .from('video_likes')
        .select('*', { count: 'exact', head: true })
        .eq('video_id', videoId);

      const finalCount = typeof realCount === 'number' ? realCount : 0;
      if (activeSupabaseAdmin) {
        await activeSupabaseAdmin
          .from('videos')
          .update({ likes_count: finalCount, updated_at: new Date().toISOString() })
          .eq('id', videoId);
      }

      return res.json({
        success: true,
        videoId,
        liked,
        likesCount: finalCount,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to update video like' });
    }
  });

  app.post('/api/videos/:id/save', async (req: Request, res: Response) => {
    try {
      const verification = await verifyBearer(req);
      if (verification.errorStatus || !verification.user) {
        return res.status(verification.errorStatus || 401).json({
          error: 'Sign in required to save product videos.',
        });
      }

      const db = activeSupabaseAdmin || verification.userClient;
      if (!db) {
        return res.status(503).json({ error: 'Database client unavailable.' });
      }

      const videoId = String(req.params.id || '').trim();
      if (!UUID_REGEX.test(videoId)) {
        return res.status(400).json({ error: 'Invalid video ID.' });
      }

      const { data: videoRow, error: videoCheckErr } = await db
        .from('videos')
        .select('id, is_active')
        .eq('id', videoId)
        .maybeSingle();

      if (videoCheckErr) {
        return res.status(400).json({ error: videoCheckErr.message });
      }
      if (!videoRow || videoRow.is_active === false) {
        return res.status(404).json({ error: 'Video not found.' });
      }

      const userId = verification.user.id;
      const { data: existingSave, error: lookupErr } = await db
        .from('saved_videos')
        .select('id')
        .eq('video_id', videoId)
        .eq('user_id', userId)
        .maybeSingle();

      if (lookupErr) {
        if (isMissingSavedVideosTableError(lookupErr)) {
          return res.status(503).json({
            code: 'SAVED_VIDEOS_MIGRATION_REQUIRED',
            error:
              'Saved Videos table is not initialized yet. Run supabase/product_videos_complete_migration.sql in your Supabase SQL Editor.',
          });
        }
        return res.status(400).json({ error: lookupErr.message });
      }

      let saved = false;
      if (existingSave?.id) {
        const { error: delErr } = await db
          .from('saved_videos')
          .delete()
          .eq('video_id', videoId)
          .eq('user_id', userId);
        if (delErr) {
          return res.status(400).json({ error: delErr.message });
        }
        saved = false;
      } else {
        const { error: insErr } = await db
          .from('saved_videos')
          .upsert({ video_id: videoId, user_id: userId }, { onConflict: 'video_id,user_id', ignoreDuplicates: true });
        if (insErr) {
          if (isMissingSavedVideosTableError(insErr)) {
            return res.status(503).json({
              code: 'SAVED_VIDEOS_MIGRATION_REQUIRED',
              error:
                'Saved Videos table is not initialized yet. Run supabase/product_videos_complete_migration.sql in your Supabase SQL Editor.',
            });
          }
          return res.status(400).json({ error: insErr.message });
        }
        saved = true;
      }

      let finalCount: number | undefined = undefined;
      if (activeSupabaseAdmin) {
        const { count: realCount } = await activeSupabaseAdmin
          .from('saved_videos')
          .select('*', { count: 'exact', head: true })
          .eq('video_id', videoId);
        if (typeof realCount === 'number') {
          finalCount = realCount;
          await activeSupabaseAdmin
            .from('videos')
            .update({ saves_count: finalCount, updated_at: new Date().toISOString() })
            .eq('id', videoId);
        }
      }

      return res.json({
        success: true,
        videoId,
        saved,
        savesCount: finalCount,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to update saved video' });
    }
  });

  const ALLOWED_SHARE_CHANNELS = new Set([
    'native',
    'copy',
    'whatsapp',
    'telegram',
    'facebook',
    'x',
    'email',
    'modal',
  ]);

  const isMissingSharesTableError = (err: any): boolean => {
    const code = String(err?.code || '');
    const msg = String(err?.message || '').toLowerCase();
    return (
      code === '42P01' ||
      code === 'PGRST205' ||
      (msg.includes('video_shares') &&
        (msg.includes('schema cache') || msg.includes('does not exist') || msg.includes('relation')))
    );
  };

  app.post('/api/videos/:id/share', async (req: Request, res: Response) => {
    try {
      const videoId = String(req.params.id || '').trim();
      if (!UUID_REGEX.test(videoId)) {
        return res.status(400).json({ error: 'Invalid video ID.' });
      }

      const rawChannel = String(req.body?.channel || 'native').trim().toLowerCase();
      const channel = ALLOWED_SHARE_CHANNELS.has(rawChannel) ? rawChannel : 'native';

      let verifiedUserId: string | null = null;
      let db: any = activeSupabaseAdmin || activeSupabaseAnon;

      if (req.headers.authorization) {
        const verification = await verifyBearer(req);
        if (verification.user && !verification.errorStatus) {
          verifiedUserId = verification.user.id;
          db = activeSupabaseAdmin || verification.userClient || db;
        }
      }

      if (!db) {
        return res.status(503).json({ error: 'Database client unavailable.' });
      }

      const { data: videoRow, error: videoCheckErr } = await db
        .from('videos')
        .select('id, is_active')
        .eq('id', videoId)
        .maybeSingle();

      if (videoCheckErr) {
        return res.status(400).json({ error: videoCheckErr.message });
      }
      if (!videoRow || videoRow.is_active === false) {
        return res.status(404).json({ error: 'Video not found.' });
      }

      const { error: insErr } = await db.from('video_shares').insert({
        video_id: videoId,
        user_id: verifiedUserId,
        channel,
      });

      if (insErr) {
        if (isMissingSharesTableError(insErr)) {
          return res.status(503).json({
            code: 'SHARES_MIGRATION_REQUIRED',
            error:
              'Video shares storage is not initialized yet. Run supabase/product_videos_complete_migration.sql in your Supabase SQL Editor.',
          });
        }
        return res.status(400).json({ error: insErr.message });
      }

      let finalCount: number | undefined = undefined;
      if (activeSupabaseAdmin) {
        const { count: realCount } = await activeSupabaseAdmin
          .from('video_shares')
          .select('*', { count: 'exact', head: true })
          .eq('video_id', videoId);
        if (typeof realCount === 'number') {
          finalCount = realCount;
          await activeSupabaseAdmin
            .from('videos')
            .update({ shares_count: finalCount, updated_at: new Date().toISOString() })
            .eq('id', videoId);
        }
      } else {
        const { data: refreshed } = await db
          .from('videos')
          .select('shares_count')
          .eq('id', videoId)
          .maybeSingle();
        if (refreshed && typeof refreshed.shares_count === 'number') {
          finalCount = refreshed.shares_count;
        }
      }

      return res.status(201).json({
        success: true,
        videoId,
        sharesCount: finalCount,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to record video share' });
    }
  });

  const isMissingCommentsTableError = (err: any): boolean => {
    const code = String(err?.code || '');
    const msg = String(err?.message || '').toLowerCase();
    return (
      code === '42P01' ||
      code === 'PGRST205' ||
      msg.includes('video_comments') && (msg.includes('schema cache') || msg.includes('does not exist') || msg.includes('relation'))
    );
  };

  const sanitizeCommentText = (raw: unknown): string => {
    if (typeof raw !== 'string') return '';
    return raw
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
      .replace(/\r\n?/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  };

  app.get('/api/videos/:id/comments', async (req: Request, res: Response) => {
    try {
      const db = activeSupabaseAdmin || activeSupabaseAnon;
      if (!db) {
        return res.json({ comments: [] });
      }

      const videoId = String(req.params.id || '').trim();
      if (!UUID_REGEX.test(videoId)) {
        return res.status(400).json({ error: 'Invalid video ID.' });
      }

      let viewerUserId: string | null = null;
      let viewerIsAdmin = false;
      if (req.headers.authorization) {
        const authCheck = await verifyBearer(req);
        if (authCheck.user && !authCheck.errorStatus) {
          viewerUserId = authCheck.user.id;
          viewerIsAdmin = String(authCheck.profile?.role || '').trim().toLowerCase() === 'admin';
        }
      }

      const { data: videoRow, error: videoErr } = await db
        .from('videos')
        .select('id, is_active')
        .eq('id', videoId)
        .maybeSingle();

      if (videoErr) {
        return res.status(400).json({ error: videoErr.message });
      }
      if (!videoRow || (videoRow.is_active === false && !viewerIsAdmin)) {
        return res.status(404).json({ error: 'Video not found.' });
      }

      const { data: rows, error: commentsErr } = await db
        .from('video_comments')
        .select('id, video_id, user_id, author_name, comment_text, created_at')
        .eq('video_id', videoId)
        .order('created_at', { ascending: false })
        .limit(100);

      if (commentsErr) {
        if (isMissingCommentsTableError(commentsErr)) {
          return res.json({ comments: [], migrationPending: true });
        }
        return res.status(400).json({ error: commentsErr.message });
      }

      const formatted = (rows || []).map((c: any) => ({
        id: c.id,
        videoId: c.video_id,
        userId: c.user_id,
        authorName: c.author_name || 'Shopcart Customer',
        commentText: c.comment_text || '',
        createdAt: c.created_at,
        isOwner: Boolean(viewerUserId && (c.user_id === viewerUserId || viewerIsAdmin)),
      }));

      return res.json({ comments: formatted });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to load comments' });
    }
  });

  app.post('/api/videos/:id/comments', async (req: Request, res: Response) => {
    try {
      const verification = await verifyBearer(req);
      if (verification.errorStatus || !verification.user) {
        return res.status(verification.errorStatus || 401).json({
          error: 'Sign in required to comment on product videos.',
        });
      }

      const db = activeSupabaseAdmin || verification.userClient;
      if (!db) {
        return res.status(503).json({ error: 'Database client unavailable.' });
      }

      const videoId = String(req.params.id || '').trim();
      if (!UUID_REGEX.test(videoId)) {
        return res.status(400).json({ error: 'Invalid video ID.' });
      }

      const cleanComment = sanitizeCommentText(req.body?.commentText ?? req.body?.comment);
      if (!cleanComment) {
        return res.status(400).json({ error: 'Please enter a comment before submitting.' });
      }
      if (cleanComment.length > 500) {
        return res.status(400).json({ error: 'Comments must be 500 characters or fewer.' });
      }

      const { data: videoRow, error: videoCheckErr } = await db
        .from('videos')
        .select('id, is_active')
        .eq('id', videoId)
        .maybeSingle();

      if (videoCheckErr) {
        return res.status(400).json({ error: videoCheckErr.message });
      }
      if (!videoRow || videoRow.is_active === false) {
        return res.status(404).json({ error: 'Video not found.' });
      }

      const rawAuthor = String(
        verification.profile?.full_name ||
          verification.user.user_metadata?.full_name ||
          verification.user.user_metadata?.name ||
          (verification.user.email ? verification.user.email.split('@')[0] : '') ||
          'Shopcart Customer'
      ).trim();
      const safeAuthorName = rawAuthor.slice(0, 120) || 'Shopcart Customer';

      const { data: inserted, error: insErr } = await db
        .from('video_comments')
        .insert({
          video_id: videoId,
          user_id: verification.user.id,
          author_name: safeAuthorName,
          comment_text: cleanComment,
        })
        .select('id, video_id, user_id, author_name, comment_text, created_at')
        .single();

      if (insErr) {
        if (isMissingCommentsTableError(insErr)) {
          return res.status(503).json({
            code: 'COMMENTS_MIGRATION_REQUIRED',
            error:
              'Comments storage is not initialized yet. Please run supabase/product_videos_complete_migration.sql in your Supabase SQL Editor.',
          });
        }
        return res.status(400).json({ error: insErr.message });
      }

      const { count: realCount } = await db
        .from('video_comments')
        .select('*', { count: 'exact', head: true })
        .eq('video_id', videoId);

      const finalCount = typeof realCount === 'number' ? realCount : 1;
      if (activeSupabaseAdmin) {
        await activeSupabaseAdmin
          .from('videos')
          .update({ comments_count: finalCount, updated_at: new Date().toISOString() })
          .eq('id', videoId);
      }

      return res.status(201).json({
        success: true,
        commentsCount: finalCount,
        comment: {
          id: inserted.id,
          videoId: inserted.video_id,
          userId: inserted.user_id,
          authorName: inserted.author_name || safeAuthorName,
          commentText: inserted.comment_text,
          createdAt: inserted.created_at,
          isOwner: true,
        },
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to submit comment' });
    }
  });

  app.delete('/api/videos/:id/comments/:commentId', async (req: Request, res: Response) => {
    try {
      const verification = await verifyBearer(req);
      if (verification.errorStatus || !verification.user) {
        return res.status(verification.errorStatus || 401).json({
          error: 'Sign in required to delete comments.',
        });
      }

      const db = activeSupabaseAdmin || verification.userClient;
      if (!db) {
        return res.status(503).json({ error: 'Database client unavailable.' });
      }

      const videoId = String(req.params.id || '').trim();
      const commentId = String(req.params.commentId || '').trim();
      if (!UUID_REGEX.test(videoId) || !UUID_REGEX.test(commentId)) {
        return res.status(400).json({ error: 'Invalid video or comment ID.' });
      }

      const { data: existing, error: fetchErr } = await db
        .from('video_comments')
        .select('id, video_id, user_id')
        .eq('id', commentId)
        .maybeSingle();

      if (fetchErr) {
        if (isMissingCommentsTableError(fetchErr)) {
          return res.status(503).json({
            code: 'COMMENTS_MIGRATION_REQUIRED',
            error: 'Comments storage is not initialized yet.',
          });
        }
        return res.status(400).json({ error: fetchErr.message });
      }

      if (!existing || existing.video_id !== videoId) {
        return res.status(404).json({ error: 'Comment not found.' });
      }

      const isAdmin = String(verification.profile?.role || '').trim().toLowerCase() === 'admin';
      if (existing.user_id !== verification.user.id && !isAdmin) {
        return res.status(403).json({ error: 'You can only delete your own comments.' });
      }

      const { error: delErr } = await db
        .from('video_comments')
        .delete()
        .eq('id', commentId)
        .eq('video_id', videoId);

      if (delErr) {
        return res.status(400).json({ error: delErr.message });
      }

      const { count: realCount } = await db
        .from('video_comments')
        .select('*', { count: 'exact', head: true })
        .eq('video_id', videoId);

      const finalCount = typeof realCount === 'number' ? realCount : 0;
      if (activeSupabaseAdmin) {
        await activeSupabaseAdmin
          .from('videos')
          .update({ comments_count: finalCount, updated_at: new Date().toISOString() })
          .eq('id', videoId);
      }

      return res.json({
        success: true,
        commentId,
        commentsCount: finalCount,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to delete comment' });
    }
  });

  app.get('/api/admin/videos', async (req: Request, res: Response) => {
    try {
      const db = (req as any).adminSupabase || activeSupabaseAdmin;
      if (!db) return res.status(503).json({ error: 'Database unavailable' });

      const { data, error } = await db
        .from('videos')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) {
        const errCode = String(error.code || '');
        const errMsg = String(error.message || '').toLowerCase();
        if (errCode === '42P01' || errCode === 'PGRST205' || errMsg.includes('relation') || errMsg.includes('schema cache')) {
          return res.json({ videos: [], migrationPending: true });
        }
        return res.status(400).json({ error: error.message });
      }

      const sortedRows = sortVideoRows(data || []);
      const productIds = Array.from(
        new Set(sortedRows.map((v: any) => v.product_id).filter(Boolean))
      ) as string[];
      const productMap = new Map<string, any>();

      if (productIds.length > 0) {
        const { data: prodRows, error: prodErr } = await db
          .from('products')
          .select('id, name, price, image_url, images')
          .in('id', productIds);
        if (prodErr) {
          console.warn('[GET /api/admin/videos] Product association lookup error:', prodErr.message);
        }
        if (Array.isArray(prodRows)) {
          for (const p of prodRows) {
            const imgs = Array.isArray(p.images) ? p.images : p.image_url ? [p.image_url] : [];
            productMap.set(p.id, {
              id: p.id,
              name: p.name,
              price: Number(p.price || 0),
              image: p.image_url || imgs[0] || null,
            });
          }
        }
      }

      return res.json({
        videos: sortedRows.map((v: any) => ({
          id: v.id,
          title: v.title,
          description: v.description || '',
          videoUrl: v.video_url,
          thumbnailUrl: v.thumbnail_url || null,
          productId: v.product_id || null,
          displayOrder: Number.isFinite(Number(v.display_order)) ? Number(v.display_order) : 0,
          likesCount: Number(v.likes_count || 0),
          userHasLiked: false,
          isActive: v.is_active !== false,
          createdAt: v.created_at,
          updatedAt: v.updated_at,
          product: v.product_id ? productMap.get(v.product_id) || null : null,
        })),
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to load admin videos' });
    }
  });

  app.post('/api/admin/videos', async (req: Request, res: Response) => {
    try {
      const db = (req as any).adminSupabase || activeSupabaseAdmin;
      if (!db) return res.status(503).json({ error: 'Database unavailable' });

      const {
        title,
        description = '',
        videoUrl,
        thumbnailUrl = null,
        productId = null,
        displayOrder = 0,
        isActive = true,
      } = req.body || {};

      const cleanTitle = typeof title === 'string' ? title.trim() : '';
      const cleanThumbUrl = typeof thumbnailUrl === 'string' && thumbnailUrl.trim() ? thumbnailUrl.trim() : null;
      const cleanProductId = typeof productId === 'string' && productId.trim() ? productId.trim() : null;
      const cleanDisplayOrder = normalizeDisplayOrder(displayOrder);

      if (!cleanTitle) {
        return res.status(400).json({ error: 'Video title is required.' });
      }

      const parsedVideo = parseServerCleanVideoUrl(typeof videoUrl === 'string' ? videoUrl : '');
      if ('error' in parsedVideo) {
        return res.status(400).json({
          code: parsedVideo.code || 'INVALID_VIDEO_URL',
          error: parsedVideo.error,
        });
      }

      if (cleanThumbUrl && !isSafeThumbnailUrl(cleanThumbUrl)) {
        return res.status(400).json({ error: 'Thumbnail URL must be a valid HTTP(S) image link (no base64/data URIs).' });
      }

      const insertPayload: Record<string, any> = {
        title: cleanTitle,
        description: typeof description === 'string' ? description.trim() : '',
        video_url: parsedVideo.canonicalUrl,
        thumbnail_url: cleanThumbUrl,
        product_id: cleanProductId,
        display_order: cleanDisplayOrder,
        is_active: isActive !== false,
        created_by: (req as any).adminUser?.id || null,
      };

      let { data, error } = await db
        .from('videos')
        .insert(insertPayload)
        .select('*')
        .single();

      // Gracefully retry without display_order if DB column migration hasn't run yet
      if (error && isMissingDisplayOrderColumnError(error)) {
        const fallbackPayload = { ...insertPayload };
        delete fallbackPayload.display_order;
        const retry = await db.from('videos').insert(fallbackPayload).select('*').single();
        data = retry.data;
        error = retry.error;
      }

      if (error) {
        const errCode = String(error.code || '');
        const errMsg = String(error.message || '').toLowerCase();
        if (errCode === '42P01' || errCode === 'PGRST205' || errMsg.includes('schema cache')) {
          return res.status(503).json({
            code: 'VIDEOS_MIGRATION_REQUIRED',
            migrationPending: true,
            error:
              "Database table 'public.videos' is not initialized yet. Run supabase/product_videos_complete_migration.sql in Supabase SQL Editor and retry.",
          });
        }
        return res.status(400).json({ error: error.message });
      }

      let linkedProduct: any = null;
      if (data.product_id) {
        const { data: prodRow } = await db
          .from('products')
          .select('id, name, price, image_url, images')
          .eq('id', data.product_id)
          .maybeSingle();
        if (prodRow) {
          const imgs = Array.isArray(prodRow.images) ? prodRow.images : prodRow.image_url ? [prodRow.image_url] : [];
          linkedProduct = {
            id: prodRow.id,
            name: prodRow.name,
            price: Number(prodRow.price || 0),
            image: prodRow.image_url || imgs[0] || null,
          };
        }
      }

      return res.status(201).json({
        success: true,
        video: {
          id: data.id,
          title: data.title,
          description: data.description || '',
          videoUrl: data.video_url,
          thumbnailUrl: data.thumbnail_url || null,
          productId: data.product_id || null,
          displayOrder: Number.isFinite(Number(data.display_order)) ? Number(data.display_order) : cleanDisplayOrder,
          likesCount: Number(data.likes_count || 0),
          commentsCount: Number(data.comments_count || 0),
          savesCount: Number(data.saves_count || 0),
          userHasLiked: false,
          userHasSaved: false,
          isActive: data.is_active !== false,
          createdAt: data.created_at,
          updatedAt: data.updated_at,
          product: linkedProduct,
        },
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to save product video' });
    }
  });

  app.patch('/api/admin/videos/:id', async (req: Request, res: Response) => {
    try {
      const db = (req as any).adminSupabase || activeSupabaseAdmin;
      if (!db) return res.status(503).json({ error: 'Database unavailable' });

      const videoId = String(req.params.id || '').trim();
      if (!UUID_REGEX.test(videoId)) {
        return res.status(400).json({ error: 'Invalid video ID.' });
      }

      const updates: Record<string, any> = { updated_at: new Date().toISOString() };
      const { title, description, videoUrl, thumbnailUrl, productId, displayOrder, isActive } = req.body || {};

      if (title !== undefined) {
        const cleanTitle = String(title).trim();
        if (!cleanTitle) return res.status(400).json({ error: 'Title cannot be empty.' });
        updates.title = cleanTitle;
      }
      if (description !== undefined) updates.description = String(description || '').trim();
      if (videoUrl !== undefined) {
        const parsedVideo = parseServerCleanVideoUrl(String(videoUrl));
        if ('error' in parsedVideo) {
          return res.status(400).json({
            code: parsedVideo.code || 'INVALID_VIDEO_URL',
            error: parsedVideo.error,
          });
        }
        updates.video_url = parsedVideo.canonicalUrl;
      }
      if (thumbnailUrl !== undefined) {
        const cleanThumb = thumbnailUrl ? String(thumbnailUrl).trim() : null;
        if (cleanThumb && !isSafeThumbnailUrl(cleanThumb)) {
          return res.status(400).json({ error: 'Invalid thumbnail URL format.' });
        }
        updates.thumbnail_url = cleanThumb;
      }
      if (productId !== undefined) updates.product_id = productId ? String(productId).trim() : null;
      if (displayOrder !== undefined) updates.display_order = normalizeDisplayOrder(displayOrder);
      if (isActive !== undefined) updates.is_active = Boolean(isActive);

      let { data, error } = await db
        .from('videos')
        .update(updates)
        .eq('id', videoId)
        .select('*')
        .single();

      if (error && isMissingDisplayOrderColumnError(error) && 'display_order' in updates) {
        const fallbackUpdates = { ...updates };
        delete fallbackUpdates.display_order;
        const retry = await db
          .from('videos')
          .update(fallbackUpdates)
          .eq('id', videoId)
          .select('*')
          .single();
        data = retry.data;
        error = retry.error;
      }

      if (error) {
        const errCode = String(error.code || '');
        const errMsg = String(error.message || '').toLowerCase();
        if (errCode === '42P01' || errCode === 'PGRST205' || errMsg.includes('schema cache')) {
          return res.status(503).json({
            code: 'VIDEOS_MIGRATION_REQUIRED',
            migrationPending: true,
            error:
              "Database table 'public.videos' is not initialized yet. Run supabase/product_videos_complete_migration.sql in Supabase SQL Editor and retry.",
          });
        }
        return res.status(400).json({ error: error.message });
      }

      return res.json({
        success: true,
        video: {
          id: data.id,
          title: data.title,
          description: data.description || '',
          videoUrl: data.video_url,
          thumbnailUrl: data.thumbnail_url || null,
          productId: data.product_id || null,
          displayOrder: Number.isFinite(Number(data.display_order)) ? Number(data.display_order) : 0,
          likesCount: Number(data.likes_count || 0),
          commentsCount: Number(data.comments_count || 0),
          savesCount: Number(data.saves_count || 0),
          userHasLiked: false,
          userHasSaved: false,
          isActive: data.is_active !== false,
          createdAt: data.created_at,
          updatedAt: data.updated_at,
        },
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to update video' });
    }
  });

  app.delete('/api/admin/videos/:id', async (req: Request, res: Response) => {
    try {
      const db = (req as any).adminSupabase || activeSupabaseAdmin;
      if (!db) return res.status(503).json({ error: 'Database unavailable' });

      const videoId = String(req.params.id || '').trim();
      if (!UUID_REGEX.test(videoId)) {
        return res.status(400).json({ error: 'Invalid video ID.' });
      }

      const { error } = await db.from('videos').delete().eq('id', videoId);
      if (error) return res.status(400).json({ error: error.message });

      return res.json({ success: true, id: videoId });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to delete video' });
    }
  });

  // Helper: validate video binary magic bytes (MP4/MOV 'ftyp'/'moov'/'mdat' or WebM EBML header)
  const hasValidVideoMagicBytes = (buf: Buffer, mime: string): boolean => {
    if (!buf || buf.length < 12) return false;
    if (mime === 'video/webm') {
      return buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3;
    }
    // ISO Base Media File Format (MP4 / QuickTime MOV): box type at bytes 4..7
    const boxType = buf.subarray(4, 8).toString('ascii');
    return ['ftyp', 'moov', 'mdat', 'free', 'wide', 'skip', 'pnot'].includes(boxType);
  };

  const ALLOWED_VIDEO_UPLOAD_MIMES: Record<string, string> = {
    'video/mp4': 'mp4',
    'video/webm': 'webm',
    'video/quicktime': 'mov',
  };
  const MAX_VIDEO_UPLOAD_BYTES = 150 * 1024 * 1024; // 150 MB (157,286,400 bytes, inclusive)

  const SHOPCART_VIDEOS_BUCKET = 'shopcart-videos';

  const ensureShopcartVideosBucket = async () => {
    if (!activeSupabaseAdmin) return;
    try {
      const { data: buckets } = await activeSupabaseAdmin.storage.listBuckets();
      const existing = Array.isArray(buckets)
        ? buckets.find((b: any) => b.id === SHOPCART_VIDEOS_BUCKET)
        : null;
      if (!existing) {
        await activeSupabaseAdmin.storage.createBucket(SHOPCART_VIDEOS_BUCKET, {
          public: true,
          fileSizeLimit: MAX_VIDEO_UPLOAD_BYTES,
          allowedMimeTypes: Object.keys(ALLOWED_VIDEO_UPLOAD_MIMES),
        });
      } else if (Number(existing.file_size_limit || 0) < MAX_VIDEO_UPLOAD_BYTES) {
        await activeSupabaseAdmin.storage.updateBucket(SHOPCART_VIDEOS_BUCKET, {
          public: true,
          fileSizeLimit: MAX_VIDEO_UPLOAD_BYTES,
          allowedMimeTypes: Object.keys(ALLOWED_VIDEO_UPLOAD_MIMES),
        });
      }
    } catch (bucketErr) {
      console.warn(`Could not auto-verify ${SHOPCART_VIDEOS_BUCKET} bucket:`, bucketErr);
    }
  };

  // Step 1 for large MP4 uploads (up to 150 MB, Vercel-safe): issue a Supabase Storage signed upload URL
  // or authorize a direct admin RLS upload path when service_role is not configured in local dev.
  app.post('/api/admin/videos/upload-url', async (req: Request, res: Response) => {
    try {
      const storageClient = activeSupabaseAdmin || (req as any).adminSupabase;
      if (!storageClient) {
        return res.status(503).json({
          success: false,
          error: 'Supabase Storage is not configured on the server.',
        });
      }

      const { fileName, contentType, fileSize } = req.body || {};
      const normalizedMime = String(contentType || '').toLowerCase().trim();
      const mappedExt = ALLOWED_VIDEO_UPLOAD_MIMES[normalizedMime];
      if (!mappedExt) {
        return res.status(400).json({
          success: false,
          error: `Unsupported video format "${normalizedMime || 'unknown'}". Upload an MP4 (recommended), WebM, or MOV video.`,
        });
      }

      const numericSize = Number(fileSize);
      if (!Number.isFinite(numericSize) || numericSize <= 0 || numericSize > MAX_VIDEO_UPLOAD_BYTES) {
        return res.status(400).json({
          success: false,
          error: 'Video file size must be between 1 byte and 150 MB.',
        });
      }

      const safeBase = String(fileName || 'video')
        .replace(/\.[^.]+$/, '')
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 36) || 'shopcart-video';
      const randomSuffix = crypto.randomBytes(6).toString('hex');
      const objectPath = `videos/${Date.now()}-${safeBase}-${randomSuffix}.${mappedExt}`;

      await ensureShopcartVideosBucket();

      const { data: pubData } = storageClient.storage
        .from(SHOPCART_VIDEOS_BUCKET)
        .getPublicUrl(objectPath);
      const publicUrl = pubData?.publicUrl || '';
      if (!publicUrl) {
        return res.status(500).json({
          success: false,
          error: `Could not resolve Supabase Storage public URL for ${SHOPCART_VIDEOS_BUCKET}.`,
        });
      }

      // Preferred path: signed upload URL via service_role (bypasses Vercel 4.5 MB API payload limit)
      if (activeSupabaseAdmin) {
        const { data: signedData, error: signedErr } = await activeSupabaseAdmin.storage
          .from(SHOPCART_VIDEOS_BUCKET)
          .createSignedUploadUrl(objectPath);

        if (!signedErr && signedData?.signedUrl && signedData?.token) {
          return res.json({
            success: true,
            mode: 'signed',
            bucket: SHOPCART_VIDEOS_BUCKET,
            path: objectPath,
            token: signedData.token,
            signedUrl: signedData.signedUrl,
            publicUrl,
            contentType: normalizedMime,
            maxBytes: MAX_VIDEO_UPLOAD_BYTES,
          });
        }
      }

      // Fallback path when service_role is absent (e.g. local preview): client uploads directly
      // using the verified admin's Supabase JWT against storage.objects RLS ('shopcart-videos' + is_admin()).
      return res.json({
        success: true,
        mode: 'client_rls',
        bucket: SHOPCART_VIDEOS_BUCKET,
        path: objectPath,
        publicUrl,
        contentType: normalizedMime,
        maxBytes: MAX_VIDEO_UPLOAD_BYTES,
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Unexpected error preparing video upload.',
      });
    }
  });

  // Direct API upload endpoint for small MP4/WebM/MOV files (<= 4 MB) with binary header verification
  app.post('/api/admin/videos/upload', async (req: Request, res: Response) => {
    try {
      const storageClient = activeSupabaseAdmin || (req as any).adminSupabase;
      if (!storageClient) {
        return res.status(503).json({
          success: false,
          error: 'Supabase Storage is not configured on the server.',
        });
      }

      const { fileName, contentType, base64Data } = req.body || {};
      const normalizedMime = String(contentType || '').toLowerCase().trim();
      const mappedExt = ALLOWED_VIDEO_UPLOAD_MIMES[normalizedMime];
      if (!mappedExt) {
        return res.status(400).json({
          success: false,
          error: `Unsupported video format "${normalizedMime || 'unknown'}". Only MP4, WebM, and MOV videos are allowed.`,
        });
      }

      if (typeof base64Data !== 'string' || !base64Data.trim()) {
        return res.status(400).json({
          success: false,
          error: 'Video payload is required. For files over 4 MB, use /api/admin/videos/upload-url.',
        });
      }

      const rawBase64 = base64Data.replace(/^data:video\/[a-zA-Z0-9+.-]+;base64,/i, '').trim();
      const fileBuffer = Buffer.from(rawBase64, 'base64');
      const maxDirectApiBytes = 4 * 1024 * 1024; // 4 MB safe serverless limit
      if (!fileBuffer.length || fileBuffer.length > maxDirectApiBytes) {
        return res.status(400).json({
          success: false,
          error: 'Direct API upload supports files up to 4 MB. Use signed storage upload (/api/admin/videos/upload-url) for files up to 150 MB.',
        });
      }

      if (!hasValidVideoMagicBytes(fileBuffer, normalizedMime)) {
        return res.status(400).json({
          success: false,
          error: 'Invalid video file signature. Please upload a valid MP4, WebM, or MOV video file.',
        });
      }

      await ensureShopcartVideosBucket();

      const safeBase = String(fileName || 'video')
        .replace(/\.[^.]+$/, '')
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 36) || 'shopcart-video';
      const objectPath = `videos/${Date.now()}-${safeBase}-${crypto.randomBytes(6).toString('hex')}.${mappedExt}`;

      const { data: uploaded, error: uploadErr } = await storageClient.storage
        .from(SHOPCART_VIDEOS_BUCKET)
        .upload(objectPath, fileBuffer, {
          cacheControl: '3600',
          upsert: false,
          contentType: normalizedMime,
        });

      if (uploadErr || !uploaded?.path) {
        const msg = uploadErr?.message || 'Failed to upload video to Supabase Storage.';
        return res.status(500).json({
          success: false,
          error: msg.toLowerCase().includes('bucket')
            ? "Supabase Storage bucket 'shopcart-videos' is missing. Run supabase/shopcart_videos_storage_migration.sql in Supabase SQL Editor and retry."
            : msg,
        });
      }

      const { data: pubData } = storageClient.storage
        .from(SHOPCART_VIDEOS_BUCKET)
        .getPublicUrl(uploaded.path);

      if (!pubData?.publicUrl) {
        return res.status(500).json({
          success: false,
          error: 'Video uploaded but public URL could not be resolved.',
        });
      }

      return res.json({
        success: true,
        url: pubData.publicUrl,
        path: uploaded.path,
        contentType: normalizedMime,
        size: fileBuffer.length,
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Unexpected error uploading video.',
      });
    }
  });

  // ===========================================================================
  // VERIFIED-PURCHASE PRODUCT REVIEWS & ADMIN MODERATION API
  // ===========================================================================
  async function recalculateProductRatingSummary(db: any, productId: string) {
    try {
      const { data: approvedRows } = await db
        .from('reviews')
        .select('rating, moderation_status')
        .eq('product_id', productId);

      const eligibleRows = (approvedRows || []).filter(
        (r: any) => !r.moderation_status || r.moderation_status === 'approved'
      );
      const count = eligibleRows.length;
      const avg =
        count > 0
          ? Number(
              (
                eligibleRows.reduce((acc: number, r: any) => acc + Number(r.rating || 0), 0) / count
              ).toFixed(1)
            )
          : 0;

      if (supabaseAdmin) {
        await supabaseAdmin
          .from('products')
          .update({ rating: avg, reviews_count: count })
          .eq('id', productId);
      }
      return { rating: avg, reviewsCount: count };
    } catch {
      return null;
    }
  }

  async function checkUserVerifiedProductPurchase(
    db: any,
    userId: string,
    productId: string
  ): Promise<{ eligible: boolean; orderId: string | null }> {
    const { data: userOrders, error: ordErr } = await db
      .from('orders')
      .select('id, status, payment_status')
      .eq('user_id', userId)
      .not('status', 'in', '(cancelled,refunded)');

    if (ordErr || !Array.isArray(userOrders) || userOrders.length === 0) {
      return { eligible: false, orderId: null };
    }

    const validOrderIds = userOrders
      .filter((o: any) => o.status === 'delivered' || o.payment_status === 'verified')
      .map((o: any) => o.id);

    if (validOrderIds.length === 0) {
      return { eligible: false, orderId: null };
    }

    const { data: matchingItems } = await db
      .from('order_items')
      .select('order_id')
      .in('order_id', validOrderIds)
      .eq('product_id', productId)
      .limit(1);

    if (Array.isArray(matchingItems) && matchingItems.length > 0) {
      return { eligible: true, orderId: matchingItems[0].order_id };
    }
    return { eligible: false, orderId: null };
  }

  const formatReviewRow = (row: any) => ({
    id: row.id,
    productId: row.product_id,
    userId: row.user_id || undefined,
    orderId: row.order_id || null,
    author: row.author_name || 'Customer',
    rating: Number(row.rating || 5),
    date: row.created_at,
    title: row.title || '',
    comment: row.comment || '',
    verified: row.verified_purchase !== false,
    helpful: Number(row.helpful_votes || 0),
    moderationStatus: row.moderation_status || 'approved',
    updatedAt: row.updated_at || row.created_at,
  });

  app.get('/api/products/:productId/reviews', async (req: Request, res: Response) => {
    try {
      const productId = String(req.params.productId || '').trim();
      if (!productId) {
        return res.status(400).json({ error: 'Product ID is required.' });
      }

      const db = supabaseAdmin || supabaseAnon;
      if (!db) {
        return res.json({
          reviews: [],
          eligibility: { canReview: false, hasPurchased: false, reason: 'auth_required' },
        });
      }

      let viewerUser: any = null;
      let viewerClient: any = null;
      if (req.headers.authorization) {
        const authCheck = await verifySupabaseBearerToken(req);
        if (authCheck.user && !authCheck.errorStatus) {
          viewerUser = authCheck.user;
          viewerClient = authCheck.userClient;
        }
      }

      const { data: reviewRows, error: revErr } = await db
        .from('reviews')
        .select('*')
        .eq('product_id', productId)
        .order('created_at', { ascending: false });

      if (revErr) {
        const errCode = String(revErr.code || '');
        const errMsg = String(revErr.message || '').toLowerCase();
        if (errCode === '42P01' || errCode === 'PGRST205' || errMsg.includes('relation') || errMsg.includes('schema cache')) {
          return res.json({
            reviews: [],
            eligibility: { canReview: false, hasPurchased: false, reason: 'auth_required' },
            migrationPending: true,
          });
        }
        return res.status(400).json({ error: revErr.message });
      }

      const visibleReviews = (reviewRows || [])
        .filter((r: any) => !r.moderation_status || r.moderation_status === 'approved' || (viewerUser && r.user_id === viewerUser.id))
        .map(formatReviewRow);

      let eligibility: {
        canReview: boolean;
        hasPurchased: boolean;
        reason?: string;
        existingReview?: any;
      } = {
        canReview: false,
        hasPurchased: false,
        reason: viewerUser ? 'not_purchased' : 'auth_required',
        existingReview: null,
      };

      if (viewerUser) {
        const existingRow = (reviewRows || []).find((r: any) => r.user_id === viewerUser.id);
        const purchaseDb = supabaseAdmin || viewerClient || db;
        const purchaseCheck = await checkUserVerifiedProductPurchase(purchaseDb, viewerUser.id, productId);
        eligibility = {
          canReview: purchaseCheck.eligible,
          hasPurchased: purchaseCheck.eligible,
          reason: purchaseCheck.eligible ? 'eligible' : 'not_purchased',
          existingReview: existingRow ? formatReviewRow(existingRow) : null,
        };
      }

      return res.json({
        reviews: visibleReviews,
        eligibility,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to load product reviews' });
    }
  });

  app.post('/api/reviews', async (req: Request, res: Response) => {
    try {
      const verification = await verifySupabaseBearerToken(req);
      if (verification.errorStatus || !verification.user) {
        return res.status(verification.errorStatus || 401).json({
          error: 'Please sign in to submit a verified product review.',
        });
      }

      const db = supabaseAdmin || verification.userClient;
      if (!db) return res.status(503).json({ error: 'Database client unavailable.' });

      const { productId, rating, title = '', comment } = req.body || {};
      const cleanProductId = typeof productId === 'string' ? productId.trim() : '';
      const numericRating = Number(rating);
      const cleanTitle = typeof title === 'string' ? title.trim() : '';
      const cleanComment = typeof comment === 'string' ? comment.trim() : '';

      if (!cleanProductId) {
        return res.status(400).json({ error: 'Product ID is required.' });
      }
      if (!Number.isInteger(numericRating) || numericRating < 1 || numericRating > 5) {
        return res.status(400).json({ error: 'Rating must be an integer between 1 and 5.' });
      }
      if (!cleanComment || cleanComment.length < 5) {
        return res.status(400).json({ error: 'Please write at least 5 characters for your review.' });
      }

      const purchaseCheck = await checkUserVerifiedProductPurchase(db, verification.user.id, cleanProductId);
      if (!purchaseCheck.eligible) {
        return res.status(403).json({
          error: 'Only customers who have a verified purchase or delivered order for this product can submit a review.',
        });
      }

      const { data: existingReview } = await db
        .from('reviews')
        .select('id')
        .eq('product_id', cleanProductId)
        .eq('user_id', verification.user.id)
        .maybeSingle();

      if (existingReview?.id) {
        return res.status(409).json({
          error: 'You have already reviewed this product. Please edit your existing review instead.',
        });
      }

      const authorName =
        verification.profile?.full_name ||
        verification.user.user_metadata?.full_name ||
        verification.user.email?.split('@')[0] ||
        'Verified Customer';

      const insertPayload: Record<string, any> = {
        product_id: cleanProductId,
        user_id: verification.user.id,
        order_id: purchaseCheck.orderId,
        author_name: authorName,
        author_email: verification.user.email || null,
        rating: numericRating,
        title: cleanTitle || 'Verified Buyer Review',
        comment: cleanComment,
        verified_purchase: true,
        helpful_votes: 0,
        moderation_status: 'approved',
      };

      let { data: inserted, error: insErr } = await db
        .from('reviews')
        .insert(insertPayload)
        .select('*')
        .single();

      // Fallback if upgrade_migration columns haven't been executed yet
      if (insErr && (insErr.message?.includes('moderation_status') || insErr.message?.includes('order_id'))) {
        delete insertPayload.moderation_status;
        delete insertPayload.order_id;
        const retry = await db.from('reviews').insert(insertPayload).select('*').single();
        inserted = retry.data;
        insErr = retry.error;
      }

      if (insErr || !inserted) {
        if (insErr?.code === '23505') {
          return res.status(409).json({
            error: 'You have already reviewed this product. Please edit your existing review instead.',
          });
        }
        return res.status(400).json({ error: insErr?.message || 'Failed to save review.' });
      }

      const summary = await recalculateProductRatingSummary(db, cleanProductId);
      return res.status(201).json({
        success: true,
        review: formatReviewRow(inserted),
        summary,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to submit review' });
    }
  });

  app.patch('/api/reviews/:reviewId', async (req: Request, res: Response) => {
    try {
      const verification = await verifySupabaseBearerToken(req);
      if (verification.errorStatus || !verification.user) {
        return res.status(verification.errorStatus || 401).json({
          error: 'Sign in required to edit your review.',
        });
      }

      const db = supabaseAdmin || verification.userClient;
      if (!db) return res.status(503).json({ error: 'Database client unavailable.' });

      const reviewId = String(req.params.reviewId || '').trim();
      if (!UUID_REGEX.test(reviewId)) {
        return res.status(400).json({ error: 'Invalid review ID.' });
      }

      const { data: existing, error: fetchErr } = await db
        .from('reviews')
        .select('*')
        .eq('id', reviewId)
        .maybeSingle();

      if (fetchErr || !existing) {
        return res.status(404).json({ error: 'Review not found.' });
      }

      const isAdminRole = String(verification.profile?.role || '').trim().toLowerCase() === 'admin';
      if (existing.user_id !== verification.user.id && !isAdminRole) {
        return res.status(403).json({ error: 'You can only edit your own reviews.' });
      }

      const updates: Record<string, any> = { updated_at: new Date().toISOString() };
      if (req.body?.rating !== undefined) {
        const numericRating = Number(req.body.rating);
        if (!Number.isInteger(numericRating) || numericRating < 1 || numericRating > 5) {
          return res.status(400).json({ error: 'Rating must be between 1 and 5.' });
        }
        updates.rating = numericRating;
      }
      if (req.body?.title !== undefined) updates.title = String(req.body.title || '').trim();
      if (req.body?.comment !== undefined) {
        const cleanComment = String(req.body.comment || '').trim();
        if (cleanComment.length < 5) {
          return res.status(400).json({ error: 'Review comment must be at least 5 characters.' });
        }
        updates.comment = cleanComment;
      }

      const { data: updated, error: updErr } = await db
        .from('reviews')
        .update(updates)
        .eq('id', reviewId)
        .select('*')
        .single();

      if (updErr || !updated) {
        return res.status(400).json({ error: updErr?.message || 'Failed to update review.' });
      }

      const summary = await recalculateProductRatingSummary(db, updated.product_id);
      return res.json({
        success: true,
        review: formatReviewRow(updated),
        summary,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to update review' });
    }
  });

  app.post('/api/reviews/:reviewId/helpful', async (req: Request, res: Response) => {
    try {
      const reviewId = String(req.params.reviewId || '').trim();
      if (!UUID_REGEX.test(reviewId)) {
        return res.status(400).json({ error: 'Invalid review ID.' });
      }
      const db = supabaseAdmin || supabaseAnon;
      if (!db) return res.status(503).json({ error: 'Database unavailable' });

      const { data: existing, error: fetchErr } = await db
        .from('reviews')
        .select('id, helpful_votes')
        .eq('id', reviewId)
        .maybeSingle();

      if (fetchErr || !existing) {
        return res.status(404).json({ error: 'Review not found.' });
      }

      const nextCount = Number(existing.helpful_votes || 0) + 1;
      if (supabaseAdmin) {
        await supabaseAdmin
          .from('reviews')
          .update({ helpful_votes: nextCount })
          .eq('id', reviewId);
      }

      return res.json({ success: true, reviewId, newCount: nextCount });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to record helpful vote' });
    }
  });

  app.get('/api/admin/reviews', async (req: Request, res: Response) => {
    try {
      const db = (req as any).adminSupabase || supabaseAdmin;
      if (!db) return res.status(503).json({ error: 'Database unavailable' });

      const { data, error } = await db
        .from('reviews')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) {
        const errCode = String(error.code || '');
        const errMsg = String(error.message || '').toLowerCase();
        if (errCode === '42P01' || errCode === 'PGRST205' || errMsg.includes('relation') || errMsg.includes('schema cache')) {
          return res.json({ reviews: [], migrationPending: true });
        }
        return res.status(400).json({ error: error.message });
      }

      const reviews = (data || []).map(formatReviewRow);
      return res.json({ reviews });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to load reviews' });
    }
  });

  app.patch('/api/admin/reviews/:reviewId', async (req: Request, res: Response) => {
    try {
      const db = (req as any).adminSupabase || supabaseAdmin;
      if (!db) return res.status(503).json({ error: 'Database unavailable' });

      const reviewId = String(req.params.reviewId || '').trim();
      if (!UUID_REGEX.test(reviewId)) {
        return res.status(400).json({ error: 'Invalid review ID.' });
      }

      const moderationStatus = String(req.body?.moderationStatus || '').trim().toLowerCase();
      if (!['approved', 'hidden', 'rejected', 'pending'].includes(moderationStatus)) {
        return res.status(400).json({ error: 'Invalid moderation status.' });
      }

      const { data, error } = await db
        .from('reviews')
        .update({
          moderation_status: moderationStatus,
          moderated_by: (req as any).adminUser?.id || null,
          moderated_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq('id', reviewId)
        .select('*')
        .single();

      if (error) return res.status(400).json({ error: error.message });

      await recalculateProductRatingSummary(db, data.product_id);
      return res.json({ success: true, review: formatReviewRow(data) });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to moderate review' });
    }
  });

  app.delete('/api/admin/reviews/:reviewId', async (req: Request, res: Response) => {
    try {
      const db = (req as any).adminSupabase || supabaseAdmin;
      if (!db) return res.status(503).json({ error: 'Database unavailable' });

      const reviewId = String(req.params.reviewId || '').trim();
      if (!UUID_REGEX.test(reviewId)) {
        return res.status(400).json({ error: 'Invalid review ID.' });
      }

      const { data: existing } = await db
        .from('reviews')
        .select('product_id')
        .eq('id', reviewId)
        .maybeSingle();

      const { error } = await db.from('reviews').delete().eq('id', reviewId);
      if (error) return res.status(400).json({ error: error.message });

      if (existing?.product_id) {
        await recalculateProductRatingSummary(db, existing.product_id);
      }
      return res.json({ success: true, id: reviewId });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to delete review' });
    }
  });

  // Storefront Hero Banners & Advertising Posters routes (public read + admin CRUD/upload)
  registerPromoRoutes(app, { supabaseAnon, supabaseAdmin });

  // Digital Products Storefront routes (public read + admin CRUD/upload)
  registerDigitalRoutes(app, { supabaseAnon, supabaseAdmin });

  // Shopcart Studio routes (public services/templates/builders, AI prompt architect & admin CRUD)
  registerStudioRoutes(app, {
    supabaseAnon: activeSupabaseAnon,
    supabaseAdmin: activeSupabaseAdmin,
    requireAdmin,
  });

  // Smart Search, AI Shopping Assistant, AI Support, AI Image Search & Admin AI Description Generator
  registerAiRoutes(app, { supabaseAnon: activeSupabaseAnon, supabaseAdmin: activeSupabaseAdmin });

  // Consent-based, RLS-enforced private customer AI conversation storage
  registerAiConversationRoutes(app, {
    supabaseAnon: activeSupabaseAnon,
    supabaseAdmin: activeSupabaseAdmin,
    createUserSupabaseClient: activeCreateUserClient,
  });

  // Privacy-Conscious Engagement Analytics & Admin Promotional Offers
  registerAnalyticsAndOffersRoutes(app, { supabaseAnon, supabaseAdmin });

  // Catch-all JSON 404 for unknown /api/* routes (never return HTML on /api/*)
  app.use('/api', function handleApiNotFound(req: Request, res: Response) {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    return res.status(404).send(
      safeJsonStringify({
        success: false,
        code: 'API_NOT_FOUND',
        error: 'API endpoint not found.',
        method: req.method,
        path: req.originalUrl || req.url,
      })
    );
  });

  // Catch-all block: stringify any Express body-parser, middleware, or unexpected error as JSON
  // so no route or error path can ever emit a non-JSON / HTML error page.
  app.use(function handleApiCatchAllError(err: any, _req: Request, res: Response, next: express.NextFunction) {
    console.error('[API_CATCH_ALL_ERROR]', err);
    if (res.headersSent || res.writableEnded) {
      return next(err);
    }
    const { status, payload } = buildJsonErrorPayload(err, 'INTERNAL_API_ERROR');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    return res.status(status).send(safeJsonStringify(payload));
  });

  return app;
}

let cachedApiApp: express.Express | null = null;

export function getApiApp(): express.Express {
  if (!cachedApiApp) {
    cachedApiApp = createApiApp();
  }
  return cachedApiApp;
}
