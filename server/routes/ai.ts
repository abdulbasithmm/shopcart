import express, { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import type { SupabaseClient } from '@supabase/supabase-js';
import { checkAiRateLimit } from '../lib/openaiClient.js';
import {
  getAiProvidersStatus,
  RoutedAiFailure,
  RoutedChatMessage,
  runRoutedAiChat,
  runRoutedAiSpeak,
  runRoutedAiTranscribe,
  runRoutedAiVision,
} from '../lib/aiProviderRouter.js';
import {
  AssistantHistoryEntry,
  buildStrictRuleBasedProductDetailReply,
  detectRequestedProductAspects,
  findDirectlyNamedCatalogProducts,
  HistoryProductRef,
  isProductDetailQuery,
  loadDigitalProductById,
  loadPhysicalProductById,
  MISSING_CATALOG_INFO_EXACT_TEXT,
  resolveFollowUpProductRefs,
  serializeDigitalProductForAi,
  serializePhysicalProductForAi,
} from '../lib/productGrounding.js';
import {
  buildFallbackTimeReply,
  buildRealTimeClockContext,
  isCurrentTimeOrDateQuery,
} from '../lib/realTimeClock.js';
import { runSmartCatalogSearch } from '../../src/utils/smartSearch.js';
import { DEFAULT_DIGITAL_PRODUCTS } from '../../src/data/digitalStoreDefaults.js';
import type { DigitalProduct, Product } from '../../src/types/index.js';

const DIGITAL_DISK_FILE = path.join(process.cwd(), 'data', 'digital_store.json');
const SHOPCART_WHATSAPP = '+91 8547515968';
const UNAVAILABLE_PRODUCT_EXACT_TEXT = 'This product is currently not available in Shopcart.';

function sanitizeOptionalHttpUrl(raw: unknown): string {
  const value = typeof raw === 'string' ? raw.trim() : '';
  if (!value) return '';
  try {
    const parsed = new URL(value);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // Reject malformed or unsafe URL schemes
  }
  return '';
}

function mapRowToProduct(row: any): Product {
  let images: string[] = [];
  if (Array.isArray(row.images) && row.images.length > 0) {
    images = row.images.filter(Boolean);
  } else if (Array.isArray(row.specs?._gallery_images) && row.specs._gallery_images.length > 0) {
    images = row.specs._gallery_images.filter(Boolean);
  } else if (row.image_url) {
    images = [row.image_url];
  }

  const invCount = Array.isArray(row.inventory)
    ? Number(row.inventory[0]?.stock_count ?? 0)
    : Number(row.inventory?.stock_count ?? 0);

  const cleanSpecs: Record<string, string> = {};
  if (row.specs && typeof row.specs === 'object') {
    for (const [k, v] of Object.entries(row.specs)) {
      if (k !== '_gallery_images' && v !== undefined && v !== null) {
        cleanSpecs[k] = String(v);
      }
    }
  }

  return {
    id: String(row.id),
    name: String(row.name || ''),
    brand: String(row.brand || 'Shopcart'),
    category: String(row.category_name || row.category_id || 'General'),
    price: Number(row.price || 0),
    originalPrice: Number(row.original_price || row.price || 0),
    rating: Number(row.rating || 5),
    reviewsCount: Number(row.reviews_count || 0),
    inStock: invCount > 0,
    stockCount: invCount,
    isFeatured: Boolean(row.is_featured),
    isBestSeller: Boolean(row.is_bestseller),
    isSpecialOffer: Boolean(row.is_special_offer),
    isNewArrival: Boolean(row.is_new_arrival),
    isActive: row.is_active !== false,
    sku: row.sku ? String(row.sku) : undefined,
    discountPercentage: Number(row.discount_percentage || 0),
    badge: row.badge ? String(row.badge) : undefined,
    shortDescription: String(row.short_description || ''),
    fullDescription: String(row.full_description || ''),
    features: Array.isArray(row.features) ? row.features.map(String) : [],
    specs: cleanSpecs,
    colors: Array.isArray(row.colors) ? row.colors : [],
    sizes: Array.isArray(row.sizes) ? row.sizes : [],
    visualType: String(row.visual_type || 'headphones'),
    accentColor: String(row.accent_color || '#e58400'),
    tags: Array.isArray(row.tags) ? row.tags.map(String) : [],
    images,
    image: images[0] || (row.image_url ? String(row.image_url) : undefined),
  };
}

async function loadActivePhysicalProducts(db: SupabaseClient<any> | null): Promise<Product[]> {
  if (!db) return [];
  try {
    const { data, error } = await db
      .from('products')
      .select('*, inventory(stock_count)')
      .eq('is_active', true)
      .order('created_at', { ascending: false })
      .limit(200);
    if (error || !Array.isArray(data)) return [];
    return data.map(mapRowToProduct);
  } catch {
    return [];
  }
}

function mapRowToDigitalProduct(row: any): DigitalProduct {
  return {
    id: String(row.id),
    title: String(row.title || ''),
    slug: String(row.slug || row.id),
    categoryId: String(row.category_id || ''),
    categoryName: String(row.category_name || 'Digital'),
    tagline: String(row.tagline || ''),
    shortDescription: String(row.short_description || ''),
    fullDescription: String(row.full_description || ''),
    price: Number(row.price || 0),
    originalPrice: Number(row.original_price || row.price || 0),
    coverImage: String(row.cover_image || ''),
    previewImages: Array.isArray(row.preview_images) ? row.preview_images : [],
    fileFormat: String(row.file_format || 'Digital'),
    fileSize: String(row.file_size || ''),
    version: String(row.version || 'v1.0'),
    compatibility: String(row.compatibility || ''),
    licenseType: String(row.license_type || ''),
    deliveryNote: String(row.delivery_note || ''),
    purchaseUrl: sanitizeOptionalHttpUrl(row.purchase_url),
    previewSummary: String(row.preview_summary || ''),
    includedFiles: Array.isArray(row.included_files) ? row.included_files : [],
    previewHighlights: Array.isArray(row.preview_highlights) ? row.preview_highlights : [],
    isFeatured: Boolean(row.is_featured),
    isActive: row.is_active !== false,
    displayOrder: Number(row.display_order || 0),
  };
}

async function loadActiveDigitalProducts(db: SupabaseClient<any> | null): Promise<DigitalProduct[]> {
  if (db) {
    try {
      const { data, error } = await db
        .from('digital_products')
        .select('*')
        .eq('is_active', true)
        .order('display_order', { ascending: true })
        .limit(100);
      if (!error && Array.isArray(data) && data.length > 0) {
        return data.map(mapRowToDigitalProduct);
      }
    } catch {
      // Fallback to local disk store
    }
  }

  try {
    if (fs.existsSync(DIGITAL_DISK_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(DIGITAL_DISK_FILE, 'utf8'));
      if (parsed && Array.isArray(parsed.products)) {
        return parsed.products
          .filter((p: DigitalProduct) => p.isActive !== false)
          .map((p: DigitalProduct) => ({
            ...p,
            purchaseUrl: sanitizeOptionalHttpUrl(p.purchaseUrl),
          }));
      }
    }
  } catch {
    // Fallback to starter digital catalog
  }
  return DEFAULT_DIGITAL_PRODUCTS.filter((p) => p.isActive !== false);
}

function formatInr(amount: number): string {
  return `₹${Math.round(Number(amount || 0)).toLocaleString('en-IN')}`;
}

function hasMalayalamScript(text: string): boolean {
  return /[\u0D00-\u0D7F]/.test(text);
}

function buildVerifiedSupportAnswer(
  message: string,
  physicalCategories: string[],
  digitalCategories: string[]
): { reply: string; matchedTopic: boolean; supportLinks: Array<{ label: string; page: string }> } {
  const lower = message.toLowerCase();
  const isMalayalam = hasMalayalamScript(message);

  if (/\b(whatsapp|order|buy|checkout|pay|payment|cod|upi)\b/i.test(lower) || /ഓർഡർ|വാട്സാപ്പ്|വാങ്ങാൻ/i.test(message)) {
    return {
      matchedTopic: true,
      reply: isMalayalam
        ? `Shopcart-ൽ ഓൺലൈൻ പേയ്‌മെന്റ് ഗേറ്റ്‌വേ ഇല്ല; നേരിട്ടുള്ള WhatsApp ഓർഡറിംഗ് (${SHOPCART_WHATSAPP}) ആണ് ഉപയോഗിക്കുന്നത്.\n\n1. ഏതെങ്കിലും പ്രോഡക്റ്റ് അല്ലെങ്കിൽ Digital Product തുറന്ന് "Order on WhatsApp" അമർത്തുക.\n2. പ്രോഡക്റ്റ് പേര്, ലിങ്ക്, INR വില എന്നിവ ഓട്ടോമാറ്റിക്കായി ഫിൽ ആകും.\n3. WhatsApp-ൽ മെസ്സേജ് അയക്കുക — Shopcart ടീം ലഭ്യതയും ഡെലിവറി വിവരങ്ങളും നേരിട്ട് സ്ഥിരീകരിക്കും.`
        : `Shopcart uses direct WhatsApp ordering (${SHOPCART_WHATSAPP}) without an online payment gateway.\n\nHow to order:\n1. Open any physical product or Digital Product and tap "Order on WhatsApp" (or add physical items to Cart and use WhatsApp Checkout).\n2. Your product name, link, and INR price are pre-filled automatically.\n3. Send the message on WhatsApp — the Shopcart team will confirm availability, payment options, and delivery directly with you.`,
      supportLinks: [
        { label: 'Contact & WhatsApp Support', page: 'contact' },
        { label: 'View Cart', page: 'cart' },
      ],
    };
  }

  if (/\b(digital|ebook|template|course|software|download)\b/i.test(lower) || /ഡിജിറ്റൽ|ഇബുക്ക്|ടെംപ്ലേറ്റ്/i.test(message)) {
    return {
      matchedTopic: true,
      reply:
        `Shopcart has a dedicated Digital Products section accessible from the top "DIGITAL PRODUCTS" tab.\n\n` +
        `Available digital categories: ${digitalCategories.join(', ') || 'eBooks, Templates, Courses, Software'}.\n` +
        `Open any digital product to view included files, format details, compatibility, and either its configured Purchase link or WhatsApp enquiry support.`,
      supportLinks: [{ label: 'Open Digital Products', page: 'digital' }],
    };
  }

  if (/\b(categor|department|browse|section|shop|reel|video|play)\b/i.test(lower)) {
    return {
      matchedTopic: true,
      reply:
        `You can switch between Shop (physical items) and Digital Products at the top of Shopcart.\n\n` +
        `Active physical categories: ${physicalCategories.slice(0, 10).join(', ') || 'Electronics, Fashion, Beauty, Home & Kitchen, Sports'}.\n` +
        `You can also watch short product showcase reels in Play or browse departments in Categories.`,
      supportLinks: [
        { label: 'Browse Categories', page: 'categories' },
        { label: 'Watch Product Reels', page: 'play' },
      ],
    };
  }

  if (/\b(account|login|sign\s*in|sign\s*up|register|wishlist|address|password|profile)\b/i.test(lower)) {
    return {
      matchedTopic: true,
      reply:
        `You can sign in or create a Shopcart account with email or Google from Account.\n\n` +
        `Inside Your Account, you can manage saved delivery addresses, your Wishlist, and saved product videos.`,
      supportLinks: [
        { label: 'Your Account', page: 'account' },
        { label: 'Sign In', page: 'login' },
      ],
    };
  }

  if (/\b(deliver|shipping|return|refund|cancel|warranty|exchange|policy)\b/i.test(lower) || /ഡെലിവറി|റിട്ടേൺ|വാറന്റി/i.test(message)) {
    return {
      matchedTopic: true,
      reply: isMalayalam
        ? `Shopcart-ൽ ഓർഡറുകൾ നേരിട്ട് WhatsApp (${SHOPCART_WHATSAPP}) വഴിയാണ് സ്ഥിരീകരിക്കുന്നത്. കൃത്യമായ ഡെലിവറി സമയം, ഷിപ്പിംഗ്, റിട്ടേൺ അല്ലെങ്കിൽ വാറന്റി വിവരങ്ങൾ ഓർഡർ ഉറപ്പാക്കുന്നതിന് മുമ്പ് Shopcart സപ്പോർട്ട് ടീം നേരിട്ട് അറിയിക്കും.`
        : `Because Shopcart confirms every order directly on WhatsApp (${SHOPCART_WHATSAPP}), exact delivery timelines, PIN code availability, warranty details, and return/replacement eligibility are confirmed directly by the Shopcart support team before you pay.\n\nPlease contact WhatsApp Support or open the Contact page for item-specific confirmation.`,
      supportLinks: [{ label: 'Contact Shopcart Support', page: 'contact' }],
    };
  }

  return {
    matchedTopic: false,
    reply: isMalayalam
      ? `ഈ വിഷയത്തിൽ സ്ഥിരീകരിച്ച സ്റ്റോർ പോളിസി വിവരങ്ങൾ എന്റെ പക്കലില്ല. കൃത്യമായ സഹായത്തിനായി Shopcart ടീമിനെ WhatsApp-ൽ (${SHOPCART_WHATSAPP}) ബന്ധപ്പെടുക.`
      : `I do not have verified store policy details for that specific question, and I never guess or promise order confirmation.\n\nPlease contact the Shopcart team directly on WhatsApp (${SHOPCART_WHATSAPP}) or open the Contact page for accurate assistance.`,
    supportLinks: [{ label: 'Contact Support', page: 'contact' }],
  };
}

function buildRuleBasedDescriptionDraft(input: {
  name: string;
  brand?: string;
  category?: string;
  price?: number;
  notes?: string;
  features?: string[];
}) {
  const name = input.name.trim();
  const brand = (input.brand || '').trim();
  const category = (input.category || 'General').trim();
  const rawLines = String(input.notes || '')
    .split(/\n|;|•/)
    .map((s) => s.trim())
    .filter((s) => s.length > 2);

  const highlights = [
    ...(input.features || []).map((f) => f.trim()).filter(Boolean),
    ...rawLines,
  ].slice(0, 6);

  const specs: Record<string, string> = {};
  for (const line of rawLines) {
    const colonIdx = line.indexOf(':');
    if (colonIdx > 1 && colonIdx < 36) {
      const k = line.slice(0, colonIdx).trim();
      const v = line.slice(colonIdx + 1).trim();
      if (k && v) specs[k] = v;
    }
  }
  if (brand && !specs['Brand']) specs['Brand'] = brand;
  if (category && !specs['Category']) specs['Category'] = category;

  const titlePrefix = brand && !name.toLowerCase().includes(brand.toLowerCase()) ? `${brand} ` : '';
  const suggestedTitle = `${titlePrefix}${name}`.trim();
  const shortDescription =
    highlights.length > 0
      ? `${suggestedTitle} in ${category}. Key details: ${highlights.slice(0, 2).join('; ')}.`
      : `${suggestedTitle} available in Shopcart's ${category} collection.`;

  const fullDescription =
    highlights.length > 0
      ? `${suggestedTitle} is listed under ${category} on Shopcart.\n\nProvided highlights:\n${highlights
          .map((h) => `- ${h}`)
          .join('\n')}\n\nPlease review all product details before publishing.`
      : `${suggestedTitle} is part of Shopcart's ${category} catalog. Add specific dimensions, materials, or package details before publishing so customers have complete information.`;

  const priceSuffix =
    input.price && Number.isFinite(input.price) && input.price > 0
      ? ` at ${formatInr(input.price)}`
      : '';

  return {
    suggestedTitle,
    shortDescription: shortDescription.slice(0, 220),
    fullDescription,
    highlights: highlights.length > 0 ? highlights : [`Category: ${category}`],
    specifications: specs,
    seoTitle: `${suggestedTitle} | Buy Online in India — Shopcart`.slice(0, 68),
    seoMetaDescription: `Shop ${suggestedTitle}${priceSuffix} in ${category} on Shopcart India. Order directly via WhatsApp.`.slice(
      0,
      158
    ),
  };
}

function getClientIp(req: Request): string {
  return String(req.headers['x-forwarded-for'] || req.ip || 'anon').split(',')[0].trim();
}

/**
 * Safe structured diagnostic log for Shopcart AI routing.
 * NEVER logs API keys, auth headers, or customer message text.
 */
function logAiRoutingDiagnostic(details: {
  intent: 'general' | 'shopping' | 'support';
  selectedProvider: string;
  model: string | null;
  fallbackUsed: boolean;
  reason?: string | null;
  status?: number | null;
  geminiConfigured: boolean;
  groqConfigured: boolean;
  attemptsCount?: number;
}) {
  console.info(
    `[ai/assistant] ${JSON.stringify({
      intent: details.intent,
      provider: details.selectedProvider,
      model: details.model,
      fallbackUsed: details.fallbackUsed,
      reason: details.reason ?? null,
      status: details.status ?? null,
      geminiConfigured: details.geminiConfigured,
      groqConfigured: details.groqConfigured,
      attempts: details.attemptsCount ?? 0,
    })}`
  );
}

export function registerAiRoutes(
  app: express.Express,
  deps: {
    supabaseAnon: SupabaseClient<any> | null;
    supabaseAdmin: SupabaseClient<any> | null;
  }
) {
  const { supabaseAnon, supabaseAdmin } = deps;

  // ---------------------------------------------------------------------------
  // PUBLIC: GET /api/ai/status (safe multi-provider status flags — never exposes secrets)
  // ---------------------------------------------------------------------------
  app.get('/api/ai/status', (_req: Request, res: Response) => {
    return res.json(getAiProvidersStatus());
  });

  // ---------------------------------------------------------------------------
  // PUBLIC: GET /api/search/smart (Natural-language + Typo + Synonyms + Physical & Digital)
  // ---------------------------------------------------------------------------
  app.get('/api/search/smart', async (req: Request, res: Response) => {
    try {
      const db = supabaseAdmin || supabaseAnon;
      const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 160) : '';
      const category =
        typeof req.query.category === 'string' ? req.query.category.trim().slice(0, 80) : 'all';
      const limitPhysical = Math.min(24, Math.max(1, Number(req.query.limitPhysical) || 8));
      const limitDigital = Math.min(12, Math.max(1, Number(req.query.limitDigital) || 4));

      const [physicalProducts, digitalProducts] = await Promise.all([
        loadActivePhysicalProducts(db),
        loadActiveDigitalProducts(db),
      ]);

      const result = runSmartCatalogSearch(q, physicalProducts, digitalProducts, {
        category,
        limitPhysical,
        limitDigital,
      });

      return res.json({
        success: true,
        engine: 'rule-based',
        query: q,
        intent: result.intent,
        physicalProducts: result.physical,
        digitalProducts: result.digital,
        suggestedQueries: result.suggestedQueries,
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Smart search failed.',
      });
    }
  });

  // ---------------------------------------------------------------------------
  // PUBLIC: POST /api/ai/assistant (Conversational AI + Shopcart Product Intelligence)
  // ---------------------------------------------------------------------------
  app.post('/api/ai/assistant', async (req: Request, res: Response) => {
    try {
      const ip = getClientIp(req);
      const limitCheck = checkAiRateLimit(`assistant:${ip}`, 25);
      if (!limitCheck.allowed) {
        return res.status(429).json({
          success: false,
          error: `Too many requests. Please wait ${limitCheck.retryAfterSec}s and try again.`,
        });
      }

      const body = req.body || {};
      const requestedMode: 'auto' | 'shopping' | 'support' =
        body.mode === 'support' ? 'support' : body.mode === 'shopping' ? 'shopping' : 'auto';
      const message = typeof body.message === 'string' ? body.message.trim().slice(0, 2000) : '';
      const history: AssistantHistoryEntry[] = Array.isArray(body.history)
        ? body.history
            .slice(-16)
            .map((h: any): AssistantHistoryEntry => {
              const shownProducts: HistoryProductRef[] | undefined = Array.isArray(h?.shownProducts)
                ? h.shownProducts
                    .slice(0, 12)
                    .map((ref: any, idx: number): HistoryProductRef => ({
                      id: String(ref?.id || '').trim(),
                      type: ref?.type === 'digital' ? 'digital' : 'physical',
                      name: String(ref?.name || ref?.title || '').trim().slice(0, 180),
                      position:
                        Number.isInteger(Number(ref?.position)) && Number(ref?.position) > 0
                          ? Number(ref.position)
                          : idx + 1,
                    }))
                    .filter((ref: HistoryProductRef) => Boolean(ref.id))
                : undefined;

              return {
                role: h?.role === 'assistant' ? 'assistant' : 'user',
                text: String(h?.text || h?.content || '').slice(0, 1200),
                hadProducts: Boolean(h?.hadProducts || (shownProducts && shownProducts.length > 0)),
                shownProducts: shownProducts && shownProducts.length > 0 ? shownProducts : undefined,
              };
            })
            .filter((h: AssistantHistoryEntry) => Boolean(h.text.trim()))
        : [];

      if (!message) {
        return res.status(400).json({ success: false, error: 'Message is required.' });
      }

      // Compute fresh authoritative real-time clock context dynamically for this exact request
      const clock = buildRealTimeClockContext({
        timeZone: body.timeZone,
        clientTimestamp: body.clientTimestamp,
      });
      const isTimeOrDateQuery = isCurrentTimeOrDateQuery(message);

      const db = supabaseAdmin || supabaseAnon;
      const [physicalProducts, digitalProducts] = await Promise.all([
        loadActivePhysicalProducts(db),
        loadActiveDigitalProducts(db),
      ]);

      const physicalCategories = Array.from(
        new Set(physicalProducts.map((p) => p.category).filter(Boolean))
      );
      const digitalCategories = Array.from(
        new Set(digitalProducts.map((d) => d.categoryName).filter(Boolean))
      );

      const providerStatus = getAiProvidersStatus();
      const anyProviderConfigured = providerStatus.aiConfigured;

      // Determine true intent: Support vs Shopping/Product vs General Conversation
      const lower = message.toLowerCase();
      const isMalayalam = hasMalayalamScript(message);

      // Resolve references to products shown in the previous assistant response (preserving exact IDs & types)
      const followUpResolution = resolveFollowUpProductRefs(
        message,
        history,
        physicalProducts,
        digitalProducts
      );

      // Detect products directly named in the customer's message (supports spelling variations like Foldable -> Foltable)
      const directNamedMatch = findDirectlyNamedCatalogProducts(
        message,
        physicalProducts,
        digitalProducts
      );
      const hasDirectNamedProduct =
        directNamedMatch.physical.length > 0 || directNamedMatch.digital.length > 0;
      const hasResolvedProductTarget =
        followUpResolution.refs.length > 0 || hasDirectNamedProduct;

      // Store-level support signals (do NOT hijack product-specific warranty/detail questions when a specific product is referenced)
      const storeOrderOrAccountSupportSignal =
        requestedMode === 'support' ||
        /\b(whatsapp\s*order|how\s+(?:to|do\s+i)\s+order|checkout|return\s*policy|refund\s*policy|shipping|delivery\s*(?:time|policy|charge)|track\s*order|customer\s*(?:care|service|support)|my\s*account|wishlist|sign\s*in|login|reset\s*password)\b/i.test(
          lower
        ) ||
        /വാട്സാപ്പ്.*ഓർഡർ|എങ്ങനെ\s*ഓർഡർ|റിട്ടേൺ|റീഫണ്ട്|ഡെലിവറി|കസ്റ്റമർ\s*സപ്പോർട്ട്/i.test(message);

      const generalWarrantySupportSignal =
        !hasResolvedProductTarget && /\b(warranty\s*policy|general\s*warranty)\b/i.test(lower);

      const explicitSupportSignal =
        storeOrderOrAccountSupportSignal || generalWarrantySupportSignal;

      const explicitShoppingSignal =
        /\b(shopcart|buy|purchase|price|pricing|cost|budget|under\s*₹?\d|below\s*₹?\d|above\s*₹?\d|rs\.?\s*\d|₹\s*\d|inr\s*\d|in\s*stock|out\s*of\s*stock|catalog|catalogue|products?|items?|deals?|offers?|discount|cheapest|compare|vs\b|versus|digital\s*products?|ebooks?|templates?|notion\s*template|figma|courses?|categories|do\s+you\s+(?:have|sell|carry|stock)|is\s+.+\s+available|available\s+in\s+shopcart|show\s+me\s+(?:some\s+)?(?:products?|items?|deals?|headphones|watches?|shoes?|electronics|fashion|beauty|kitchen|digital))\b/i.test(
          lower
        ) ||
        /പ്രോഡക്റ്റ്|വില|വാങ്ങാൻ|ഡിസ്കൗണ്ട്|ഓഫർ|ലഭ്യമാണോ|ഉണ്ടോ|സ്റ്റോക്ക്|കാറ്റലോഗ്|ഡിജിറ്റൽ|ഇബുക്ക്|ടെംപ്ലേറ്റ്|₹\s*\d/i.test(
          message
        );

      const lastAssistantTurn = [...history].reverse().find((h) => h.role === 'assistant');
      const isShoppingFollowUp =
        followUpResolution.refs.length > 0 ||
        (Boolean(lastAssistantTurn?.hadProducts) &&
          /\b(cheaper|expensive|cost|price|stock|available|compare|which\s+one|first\s+(?:one|product)|second\s+(?:one|product)|better\s+one|order|buy|whatsapp|specs|details|alternatives?|another|more\s+options?)\b/i.test(
            lower
          ));

      // Run smart search only to check if user explicitly mentioned a real catalog item or category
      const isCompareIntent = /\b(compare|vs|versus|difference|better between)\b/i.test(message);
      const searchRes = runSmartCatalogSearch(message, physicalProducts, digitalProducts, {
        limitPhysical: isCompareIntent ? 4 : 5,
        limitDigital: 3,
      });

      // Check if message directly mentions a real catalog category or product brand/title term
      const mentionsCatalogCategory =
        physicalCategories.some((c) => lower.includes(c.toLowerCase())) ||
        digitalCategories.some((c) => lower.includes(c.toLowerCase()));

      const hasStrongCatalogSignal =
        explicitShoppingSignal ||
        isShoppingFollowUp ||
        hasDirectNamedProduct ||
        (mentionsCatalogCategory && searchRes.physical.length + searchRes.digital.length > 0);

      // Decide final route: 'support' | 'shopping' | 'general'
      // Pure time/date queries always route to general conversation with live clock grounding
      const resolvedIntent: 'support' | 'shopping' | 'general' =
        isTimeOrDateQuery && !explicitSupportSignal && !explicitShoppingSignal
          ? 'general'
          : explicitSupportSignal
            ? 'support'
            : hasStrongCatalogSignal
              ? 'shopping'
              : 'general';

      // -----------------------------------------------------------------------
      // 1. GENERAL CONVERSATION MODE (Gemini Primary -> Groq Backup -> Optional OpenAI)
      // -----------------------------------------------------------------------
      if (resolvedIntent === 'general') {
        if (anyProviderConfigured) {
          try {
            const messages: RoutedChatMessage[] = [
              {
                role: 'system',
                content:
                  `You are Shopcart AI, a helpful, intelligent, natural conversational assistant (similar to ChatGPT).\n` +
                  `${clock.systemPromptBlock}\n\n` +
                  `CONVERSATION GUIDELINES:\n` +
                  `- Answer general knowledge questions, explanations, writing tasks, coding, brainstorming, translations, math, and everyday questions naturally, accurately, and thoughtfully.\n` +
                  `- Reply in the exact same language the user uses (Malayalam, English, Manglish, Hindi, or any other language).\n` +
                  `- Use the conversation history to understand short follow-up messages and references to earlier replies.\n` +
                  `- Format longer answers clearly with clean Markdown (headings, bullet lists, numbered steps, bold key points, or fenced code blocks where helpful).\n` +
                  `- Be concise for simple questions and thorough when depth is needed. Avoid robotic greetings or repetitive closings.\n` +
                  `- Do NOT pitch or mention Shopcart products unless the user actually asks about shopping or products.\n` +
                  `- Never invent Shopcart products, prices, policies, stock, or order confirmations.`,
              },
              ...history.map((h) => ({ role: h.role, content: h.text })),
              { role: 'user', content: message },
            ];

            const result = await runRoutedAiChat({
              endpointTag: 'assistant-general',
              messages,
              temperature: isTimeOrDateQuery ? 0.1 : 0.6,
            });

            logAiRoutingDiagnostic({
              intent: 'general',
              selectedProvider: result.provider,
              model: result.model,
              fallbackUsed: result.fallbackUsed,
              geminiConfigured: providerStatus.providers.gemini.configured,
              groqConfigured: providerStatus.providers.groq.configured,
              attemptsCount: result.attempts.length,
            });

            return res.json({
              success: true,
              mode: 'general',
              intent: 'general',
              engine: result.provider,
              provider: result.provider,
              model: result.model,
              fallbackUsed: result.fallbackUsed,
              requestId: result.requestId,
              reply: result.text,
              products: [],
              digitalProducts: [],
            });
          } catch (err) {
            const failure = err instanceof RoutedAiFailure ? err : null;
            const reason = failure?.primaryReason || 'api_error';
            const notice =
              failure?.safeMessage ||
              'Live AI providers are temporarily unavailable. Free Shopcart catalog search remains active.';
            logAiRoutingDiagnostic({
              intent: 'general',
              selectedProvider: 'catalog-fallback',
              model: null,
              fallbackUsed: true,
              reason,
              status: failure?.status ?? null,
              geminiConfigured: providerStatus.providers.gemini.configured,
              groqConfigured: providerStatus.providers.groq.configured,
              attemptsCount: failure?.attempts.length ?? 0,
            });
            const isSimpleGreeting =
              /^(hi|hello|hey|hii+|good\s*(morning|afternoon|evening)|how\s+are\s+you|നമസ്കാരം|ഹായ്|ഹലോ)\b/i.test(
                message.trim()
              );
            return res.json({
              success: true,
              mode: 'general',
              intent: 'general',
              engine: 'unavailable',
              provider: null,
              model: null,
              aiDiagnostic: {
                provider: failure?.lastProvider || null,
                reason,
                status: failure?.status ?? null,
                code: failure?.code ?? null,
                requestId: failure?.requestId ?? null,
                attempts: failure?.attempts || [],
              },
              aiUnavailableNotice: notice,
              reply: isTimeOrDateQuery
                ? buildFallbackTimeReply(message, clock, isMalayalam)
                : isMalayalam
                  ? `${isSimpleGreeting ? 'നമസ്കാരം! ' : ''}ലൈവ് AI സംഭാഷണ സേവനം ഇപ്പോൾ താൽക്കാലികമായി ലഭ്യമല്ല. അതേസമയം, Shopcart-ലെ ഫിസിക്കൽ & ഡിജിറ്റൽ പ്രോഡക്റ്റുകൾ തിരയാനും (ഉദാ: "₹2000-ന് താഴെയുള്ള പ്രോഡക്റ്റുകൾ") WhatsApp ഓർഡർ സഹായം നേടാനും നിങ്ങൾക്ക് ഇവിടെ ചോദിക്കാം.`
                  : `${isSimpleGreeting ? 'Hello! ' : ''}Live conversational AI is temporarily busy, so I am currently running in **Shopcart Catalog Mode**.\n\nYou can still search real Shopcart physical & digital products (for example, *"Best products under ₹2000"* or *"Digital templates"*) or ask about WhatsApp ordering right here.`,
              products: [],
              digitalProducts: [],
            });
          }
        }

        const notice =
          providerStatus.unavailableMessage ||
          'GEMINI_API_KEY is not configured on the server. Free Shopcart catalog search remains active.';
        logAiRoutingDiagnostic({
          intent: 'general',
          selectedProvider: 'catalog-fallback',
          model: null,
          fallbackUsed: true,
          reason: providerStatus.unavailableReason || 'not_configured',
          status: providerStatus.lastDiagnostic?.status ?? null,
          geminiConfigured: providerStatus.providers.gemini.configured,
          groqConfigured: providerStatus.providers.groq.configured,
          attemptsCount: 0,
        });
        const isSimpleGreeting =
          /^(hi|hello|hey|hii+|good\s*(morning|afternoon|evening)|how\s+are\s+you|നമസ്കാരം|ഹായ്|ഹലോ)\b/i.test(
            message.trim()
          );
        return res.json({
          success: true,
          mode: 'general',
          intent: 'general',
          engine: 'unavailable',
          provider: null,
          model: null,
          aiDiagnostic: {
            provider: null,
            reason: providerStatus.unavailableReason || 'not_configured',
            status: providerStatus.lastDiagnostic?.status ?? null,
            code: providerStatus.lastDiagnostic?.code ?? null,
            requestId: providerStatus.lastDiagnostic?.requestId ?? null,
            attempts: [],
          },
          aiUnavailableNotice: notice,
          reply: isTimeOrDateQuery
            ? buildFallbackTimeReply(message, clock, isMalayalam)
            : isMalayalam
              ? `${isSimpleGreeting ? 'നമസ്കാരം! ' : ''}ഷോപ്പ്കാർട്ട് ഇപ്പോൾ സൗജന്യ കാറ്റലോഗ് സെർച്ച് മോഡിലാണ് പ്രവർത്തിക്കുന്നത്.\n\nShopcart-ലെ ഫിസിക്കൽ & ഡിജിറ്റൽ പ്രോഡക്റ്റുകൾ തിരയാനോ WhatsApp ഓർഡർ വിവരങ്ങൾ അറിയാനോ നിങ്ങൾക്ക് ഇവിടെ ചോദിക്കാം.`
              : `${isSimpleGreeting ? 'Hello! ' : ''}Shopcart AI is currently running in **Shopcart Catalog Mode**.\n\nYou can still search real Shopcart physical & digital products (for example, *"Best products under ₹2000"* or *"Digital templates"*) or ask about WhatsApp ordering right here.`,
          products: [],
          digitalProducts: [],
        });
      }

      // -----------------------------------------------------------------------
      // 2. SUPPORT MODE (Gemini Primary -> Groq Backup -> Optional OpenAI -> Free Fallback)
      // -----------------------------------------------------------------------
      if (resolvedIntent === 'support') {
        const verifiedFallback = buildVerifiedSupportAnswer(
          message,
          physicalCategories,
          digitalCategories
        );

        if (anyProviderConfigured) {
          try {
            const storeTruth = [
              `Store Name: Shopcart (India-first online marketplace, INR pricing).`,
              `Storefront Sections: "Shop" (Physical Products at / and /shop) and "Digital Products" (at /digital).`,
              `Ordering System: Direct WhatsApp Ordering via ${SHOPCART_WHATSAPP} (and configured purchase links on Digital Products when provided by Admin). There is NO online payment gateway or automated order backend.`,
              `Active Physical Categories: ${physicalCategories.join(', ') || 'None currently listed'}.`,
              `Active Digital Categories: ${digitalCategories.join(', ') || 'eBooks, Templates, Courses, Software'}.`,
              `Website Features: Smart Search, Product Reels (/play), Categories (/categories), Cart & Wishlist, Account (/account), Contact (/contact), Shopcart AI (/ai).`,
              `Delivery, Warranty & Returns: Confirmed directly on WhatsApp by the Shopcart team according to item & PIN code. NEVER invent delivery dates, return windows, warranty terms, or confirm orders.`,
            ].join('\n');

            const messages: RoutedChatMessage[] = [
              {
                role: 'system',
                content:
                  `You are Shopcart Customer Support.\n` +
                  `${clock.systemPromptBlock}\n\n` +
                  `LANGUAGE RULE: Reply naturally in the same language the customer uses (Malayalam, English, Hindi, Manglish, etc.).\n` +
                  `STRICT TRUTH RULES:\n` +
                  `- Answer ONLY using the verified Shopcart facts below.\n` +
                  `- Keep responses concise, helpful, and well-structured.\n` +
                  `- NEVER invent policies, delivery dates, warranties, discounts, stock, prices, or confirm orders.\n` +
                  `- If the question cannot be answered from the verified facts, state clearly that you do not have that verified policy and direct the customer to WhatsApp Support (${SHOPCART_WHATSAPP}) or the Contact page.\n\n` +
                  `Verified Shopcart Facts:\n${storeTruth}`,
              },
              ...history.map((h) => ({ role: h.role, content: h.text })),
              { role: 'user', content: message },
            ];

            const result = await runRoutedAiChat({
              endpointTag: 'assistant-support',
              messages,
              maxTokens: 450,
              temperature: 0.2,
            });

            logAiRoutingDiagnostic({
              intent: 'support',
              selectedProvider: result.provider,
              model: result.model,
              fallbackUsed: result.fallbackUsed,
              geminiConfigured: providerStatus.providers.gemini.configured,
              groqConfigured: providerStatus.providers.groq.configured,
              attemptsCount: result.attempts.length,
            });

            return res.json({
              success: true,
              mode: 'support',
              intent: 'support',
              engine: result.provider,
              provider: result.provider,
              model: result.model,
              fallbackUsed: result.fallbackUsed,
              requestId: result.requestId,
              reply: result.text,
              products: [],
              digitalProducts: [],
              supportLinks: verifiedFallback.supportLinks,
            });
          } catch (err) {
            const failure = err instanceof RoutedAiFailure ? err : null;
            logAiRoutingDiagnostic({
              intent: 'support',
              selectedProvider: 'catalog-fallback',
              model: null,
              fallbackUsed: true,
              reason: failure?.primaryReason || 'api_error',
              status: failure?.status ?? null,
              geminiConfigured: providerStatus.providers.gemini.configured,
              groqConfigured: providerStatus.providers.groq.configured,
              attemptsCount: failure?.attempts.length ?? 0,
            });
            return res.json({
              success: true,
              mode: 'support',
              intent: 'support',
              engine: 'rule-based',
              provider: null,
              model: null,
              aiDiagnostic: {
                provider: failure?.lastProvider || null,
                reason: failure?.primaryReason || 'api_error',
                status: failure?.status ?? null,
                code: failure?.code ?? null,
                requestId: failure?.requestId ?? null,
                attempts: failure?.attempts || [],
              },
              aiUnavailableNotice:
                failure?.safeMessage ||
                'AI providers are temporarily unavailable; answered using verified Shopcart support rules.',
              reply: verifiedFallback.reply,
              products: [],
              digitalProducts: [],
              supportLinks: verifiedFallback.supportLinks,
            });
          }
        }

        logAiRoutingDiagnostic({
          intent: 'support',
          selectedProvider: 'catalog-fallback',
          model: null,
          fallbackUsed: true,
          reason: providerStatus.unavailableReason || 'not_configured',
          status: providerStatus.lastDiagnostic?.status ?? null,
          geminiConfigured: providerStatus.providers.gemini.configured,
          groqConfigured: providerStatus.providers.groq.configured,
          attemptsCount: 0,
        });

        return res.json({
          success: true,
          mode: 'support',
          intent: 'support',
          engine: 'rule-based',
          provider: null,
          model: null,
          aiDiagnostic: {
            provider: null,
            reason: providerStatus.unavailableReason || 'not_configured',
            status: providerStatus.lastDiagnostic?.status ?? null,
            code: providerStatus.lastDiagnostic?.code ?? null,
            requestId: providerStatus.lastDiagnostic?.requestId ?? null,
            attempts: [],
          },
          aiUnavailableNotice:
            providerStatus.unavailableMessage || 'Answered using verified Shopcart support rules.',
          reply: verifiedFallback.reply,
          products: [],
          digitalProducts: [],
          supportLinks: verifiedFallback.supportLinks,
        });
      }

      // -----------------------------------------------------------------------
      // 3. SHOPPING / PRODUCT INTELLIGENCE MODE (STRICT DATABASE GROUNDING)
      // -----------------------------------------------------------------------
      let matchedPhysical: Product[] = [];
      let matchedDigital: DigitalProduct[] = [];
      let isExactCatalogMatch = false;
      let isDetailMode = isProductDetailQuery(message);
      const requestedAspects = detectRequestedProductAspects(message);
      let resolvedByExactId = false;

      // Priority A: Resolve follow-up references ("first product", "second one", "tell me more") by EXACT stored ID & type
      if (followUpResolution.refs.length > 0) {
        const fetchedPhysical: Product[] = [];
        const fetchedDigital: DigitalProduct[] = [];

        for (const ref of followUpResolution.refs) {
          if (ref.type === 'physical') {
            const exactProd = await loadPhysicalProductById(
              db,
              ref.id,
              mapRowToProduct,
              physicalProducts
            );
            if (exactProd) fetchedPhysical.push(exactProd);
          } else if (ref.type === 'digital') {
            const exactDig = await loadDigitalProductById(
              db,
              ref.id,
              mapRowToDigitalProduct,
              digitalProducts
            );
            if (exactDig) fetchedDigital.push(exactDig);
          }
        }

        if (fetchedPhysical.length > 0 || fetchedDigital.length > 0) {
          matchedPhysical = fetchedPhysical;
          matchedDigital = fetchedDigital;
          isExactCatalogMatch = true;
          isDetailMode = isDetailMode || followUpResolution.isDetailRequest;
          resolvedByExactId = true;
        }
      }

      // Priority B: Directly named product in current message (e.g. "Foldable Mini Mop") -> fetch exact full record by ID
      if (!resolvedByExactId && hasDirectNamedProduct) {
        const fetchedPhysical: Product[] = [];
        const fetchedDigital: DigitalProduct[] = [];

        for (const p of directNamedMatch.physical.slice(0, 3)) {
          const exactProd = await loadPhysicalProductById(
            db,
            p.id,
            mapRowToProduct,
            physicalProducts
          );
          if (exactProd) fetchedPhysical.push(exactProd);
        }
        // Never substitute digital products when physical products directly matched the named item
        if (fetchedPhysical.length === 0) {
          for (const d of directNamedMatch.digital.slice(0, 2)) {
            const exactDig = await loadDigitalProductById(
              db,
              d.id,
              mapRowToDigitalProduct,
              digitalProducts
            );
            if (exactDig) fetchedDigital.push(exactDig);
          }
        }

        if (fetchedPhysical.length > 0 || fetchedDigital.length > 0) {
          matchedPhysical = fetchedPhysical;
          matchedDigital = fetchedDigital;
          isExactCatalogMatch = true;
          resolvedByExactId = true;
        }
      }

      // Priority C: Standard catalog search / broad browse
      if (!resolvedByExactId) {
        matchedPhysical = searchRes.physical;
        matchedDigital = searchRes.digital;
        isExactCatalogMatch = matchedPhysical.length > 0 || matchedDigital.length > 0;
      }

      // Broad catalog browse request (e.g. "show me products", "show available products", "what do you sell in Shopcart?")
      const isBroadCatalogRequest =
        !isExactCatalogMatch &&
        searchRes.intent.maxPrice === undefined &&
        searchRes.intent.minPrice === undefined &&
        (/\b(what\s+do\s+you\s+sell|what\s+products?\s+(?:are\s+available|do\s+you\s+(?:have|sell))|available\s+(?:products?|items?|catalog|catalogue)|show\s+(?:me\s+)?(?:all\s+|your\s+|available\s+|some\s+|in[\s-]*stock\s+|the\s+)*(?:products?|catalog|catalogue|items?|deals?)|list\s+(?:all\s+|available\s+)?(?:products?|items?)|best\s+sellers|popular\s+products?|trending\s+products?|suggest\s+(?:a\s+)?product)\b/i.test(
          lower
        ) ||
          /പ്രോഡക്റ്റുകൾ\s*കാണിക്കൂ|ലഭ്യമായ\s*പ്രോഡക്റ്റുകൾ|എന്തൊക്കെയാണ്\s*ഉള്ളത്/i.test(message));

      let alternativePhysical: Product[] = [];
      let alternativeDigital: DigitalProduct[] = [];

      if (isBroadCatalogRequest) {
        matchedPhysical = physicalProducts.filter((p) => p.inStock).slice(0, 4);
        matchedDigital = digitalProducts.slice(0, 2);
        isExactCatalogMatch = matchedPhysical.length > 0 || matchedDigital.length > 0;
      } else if (!isExactCatalogMatch) {
        // Suggest real alternatives ONLY if a real category or budget matches
        if (searchRes.intent.categoryHint) {
          alternativePhysical = physicalProducts
            .filter(
              (p) =>
                p.category.toLowerCase().includes(searchRes.intent.categoryHint!.toLowerCase()) &&
                (searchRes.intent.maxPrice === undefined || p.price <= searchRes.intent.maxPrice)
            )
            .slice(0, 3);
        } else if (searchRes.intent.maxPrice !== undefined) {
          alternativePhysical = physicalProducts
            .filter((p) => p.inStock && p.price <= searchRes.intent.maxPrice!)
            .slice(0, 3);
          alternativeDigital = digitalProducts
            .filter((d) => d.price <= searchRes.intent.maxPrice!)
            .slice(0, 2);
        }
      }

      const comparisonRows =
        isCompareIntent && matchedPhysical.length >= 2
          ? matchedPhysical.slice(0, 3).map((p) => ({
              id: p.id,
              name: p.name,
              brand: p.brand,
              category: p.category,
              price: p.price,
              originalPrice: p.originalPrice,
              inStock: p.inStock,
              rating: p.rating,
              keyFeatures: p.features.slice(0, 3),
            }))
          : undefined;

      // Serialize ONLY complete actual stored Supabase fields (never invent or truncate away DB facts)
      const promptItems = (isExactCatalogMatch ? matchedPhysical : alternativePhysical).map(
        serializePhysicalProductForAi
      );
      const promptDigitalItems = (isExactCatalogMatch ? matchedDigital : alternativeDigital).map(
        serializeDigitalProductForAi
      );

      let fallbackFailure: RoutedAiFailure | null = null;

      if (anyProviderConfigured) {
        try {
          const catalogContext = {
            exactMatchesFound: isExactCatalogMatch,
            resolvedByExactProductId: resolvedByExactId,
            productDetailMode: isDetailMode,
            requestedQuery: message,
            requestedSpecificAspects: requestedAspects,
            requiredMissingInfoSentence: MISSING_CATALOG_INFO_EXACT_TEXT,
            availableCategories: {
              physical: physicalCategories.slice(0, 12),
              digital: digitalCategories.slice(0, 8),
            },
            matchedOrSimilarProducts: [...promptItems, ...promptDigitalItems],
          };

          // Preserve compact product ID references inside assistant history turns for full context accuracy
          const historyMessages: RoutedChatMessage[] = history.map((h) => {
            if (h.role === 'assistant' && h.shownProducts && h.shownProducts.length > 0) {
              const refLine = h.shownProducts
                .map((r) => `#${r.position} [${r.type} id=${r.id}] ${r.name}`)
                .join('; ');
              return {
                role: 'assistant',
                content: `${h.text}\n[Shown products in exact order: ${refLine}]`,
              };
            }
            return { role: h.role, content: h.text };
          });

          const messages: RoutedChatMessage[] = [
            {
              role: 'system',
              content:
                `You are Shopcart AI, a strictly factual shopping assistant for Shopcart India (INR prices, physical products + Digital Products, direct WhatsApp ordering at ${SHOPCART_WHATSAPP}).\n` +
                `${clock.systemPromptBlock}\n\n` +
                `LANGUAGE RULE: Reply naturally in the same language the customer wrote in (Malayalam, English, Hindi, Manglish, etc.).\n` +
                `ZERO-HALLUCINATION PRODUCT ACCURACY RULES (MANDATORY):\n` +
                `1. Use ONLY the actual stored database fields provided inside "matchedOrSimilarProducts" in the JSON context (product name, description, fullDescription, priceInr, originalPriceInr, category, brandOrStore, inStock/stockCount, sku, features, specifications, variants colors/sizes, and digital product license/file details).\n` +
                `2. NEVER invent, guess, extrapolate, or assume ANY product feature, specification, material (e.g., ABS plastic, PVA sponge, microfiber, stainless steel), dimension (cm/mm/inch), compatibility (e.g., marble, glass, car windshield, tiles), warranty, package/box contents, or usage/cleaning instructions that are NOT explicitly written in the provided JSON.\n` +
                `3. NEVER use generic world knowledge about similar products to fill missing information.\n` +
                `4. If the customer asks about ANY detail that is missing from the JSON (or listed under detailsNotStoredInDatabase), you MUST clearly say: "${MISSING_CATALOG_INFO_EXACT_TEXT}" (and if replying in Malayalam, state it clearly in Malayalam as well while keeping the exact meaning that this information is not currently available in our product catalogue).\n` +
                `5. When productDetailMode is true or the customer asks for more details, present ONLY the complete stored database fields for the exact resolved product(s) in matchedOrSimilarProducts. Do not add marketing claims or unstated capabilities.\n` +
                `6. NEVER substitute a digital product for a physical product (or vice versa). Discuss ONLY the exact product(s) in matchedOrSimilarProducts.\n` +
                `7. If exactMatchesFound is false, you MUST state "${UNAVAILABLE_PRODUCT_EXACT_TEXT}" (and explain in the user's language if non-English). Only mention alternatives if matchedOrSimilarProducts is non-empty.\n` +
                `8. When comparing products, compare ONLY attributes explicitly present in the JSON.\n` +
                `9. Format cleanly with Markdown above the product cards.`,
            },
            ...historyMessages,
            {
              role: 'user',
              content: `Customer message: ${message}\n\nVerified Shopcart Supabase Product Context (JSON — USE ONLY THESE STORED FIELDS):\n${JSON.stringify(
                catalogContext,
                null,
                2
              )}`,
            },
          ];

          const result = await runRoutedAiChat({
            endpointTag: 'assistant-shopping',
            messages,
            temperature: 0.1,
          });

          logAiRoutingDiagnostic({
            intent: 'shopping',
            selectedProvider: result.provider,
            model: result.model,
            fallbackUsed: result.fallbackUsed,
            geminiConfigured: providerStatus.providers.gemini.configured,
            groqConfigured: providerStatus.providers.groq.configured,
            attemptsCount: result.attempts.length,
          });

          return res.json({
            success: true,
            mode: 'shopping',
            intent: 'shopping',
            engine: result.provider,
            provider: result.provider,
            model: result.model,
            fallbackUsed: result.fallbackUsed,
            requestId: result.requestId,
            productNotFound: !isExactCatalogMatch,
            reply: result.text,
            products: (isExactCatalogMatch ? matchedPhysical : alternativePhysical).slice(0, 4),
            digitalProducts: (isExactCatalogMatch ? matchedDigital : alternativeDigital).slice(0, 3),
            comparisonRows,
          });
        } catch (err) {
          if (err instanceof RoutedAiFailure) {
            fallbackFailure = err;
          }
          logAiRoutingDiagnostic({
            intent: 'shopping',
            selectedProvider: 'catalog-fallback',
            model: null,
            fallbackUsed: true,
            reason: fallbackFailure?.primaryReason || 'api_error',
            status: fallbackFailure?.status ?? null,
            geminiConfigured: providerStatus.providers.gemini.configured,
            groqConfigured: providerStatus.providers.groq.configured,
            attemptsCount: fallbackFailure?.attempts.length ?? 0,
          });
        }
      } else {
        logAiRoutingDiagnostic({
          intent: 'shopping',
          selectedProvider: 'catalog-fallback',
          model: null,
          fallbackUsed: true,
          reason: providerStatus.unavailableReason || 'not_configured',
          status: providerStatus.lastDiagnostic?.status ?? null,
          geminiConfigured: providerStatus.providers.gemini.configured,
          groqConfigured: providerStatus.providers.groq.configured,
          attemptsCount: 0,
        });
      }

      // Honest Free Rule-Based Catalog Fallback (100% database-grounded, never claims to be AI-generated)
      let ruleReply = '';
      if (!isExactCatalogMatch) {
        const hasAlternatives = alternativePhysical.length > 0 || alternativeDigital.length > 0;
        if (isMalayalam) {
          ruleReply = hasAlternatives
            ? `${UNAVAILABLE_PRODUCT_EXACT_TEXT}\nഈ പ്രോഡക്റ്റ് നിലവിൽ Shopcart-ൽ ലഭ്യമല്ല. പകരം ലഭ്യമായ സമാന പ്രോഡക്റ്റുകൾ താഴെ കാണാം:`
            : `${UNAVAILABLE_PRODUCT_EXACT_TEXT}\nഈ പ്രോഡക്റ്റ് നിലവിൽ Shopcart-ൽ ലഭ്യമല്ല. മറ്റൊരു കീവേഡ് ഉപയോഗിച്ച് തിരയുകയോ കാറ്റഗറികൾ പരിശോധിക്കുകയോ ചെയ്യുക.`;
        } else {
          ruleReply = hasAlternatives
            ? `${UNAVAILABLE_PRODUCT_EXACT_TEXT} However, here are real available items from Shopcart within a similar category or budget:`
            : `${UNAVAILABLE_PRODUCT_EXACT_TEXT} Try searching with a broader keyword, checking Categories, or exploring Digital Products.`;
        }
      } else if (isDetailMode || resolvedByExactId) {
        ruleReply = buildStrictRuleBasedProductDetailReply({
          physical: matchedPhysical,
          digital: matchedDigital,
          requestedAspects,
          isMalayalam,
        });
      }

      if (!ruleReply && comparisonRows && comparisonRows.length >= 2) {
        ruleReply = `Here is a side-by-side comparison of ${comparisonRows.length} matching products from Shopcart's live catalog (matched using free catalog search):`;
      } else if (!ruleReply) {
        const total = matchedPhysical.length + matchedDigital.length;
        const budgetNote =
          searchRes.intent.maxPrice !== undefined
            ? ` within your budget of ${formatInr(searchRes.intent.maxPrice)}`
            : '';
        ruleReply = isMalayalam
          ? `Shopcart കാറ്റലോഗിൽ ${total} അനുയോജ്യമായ പ്രോഡക്റ്റുകൾ കണ്ടെത്തി${budgetNote}. വിശദാംശങ്ങൾ കാണാൻ "View Product" അല്ലെങ്കിൽ നേരിട്ട് ഓർഡർ ചെയ്യാൻ "Order on WhatsApp" അമർത്തുക.`
          : `Found ${total} matching ${total === 1 ? 'item' : 'items'} in Shopcart's live catalog${budgetNote}. Tap **View Product** for full details or **Order on WhatsApp** directly.`;
      }

      return res.json({
        success: true,
        mode: 'shopping',
        intent: 'shopping',
        engine: 'rule-based',
        provider: null,
        model: null,
        productNotFound: !isExactCatalogMatch,
        aiDiagnostic: {
          provider: fallbackFailure?.lastProvider || null,
          reason:
            fallbackFailure?.primaryReason || providerStatus.unavailableReason || 'not_configured',
          status: fallbackFailure?.status ?? providerStatus.lastDiagnostic?.status ?? null,
          code: fallbackFailure?.code ?? providerStatus.lastDiagnostic?.code ?? null,
          requestId: fallbackFailure?.requestId ?? providerStatus.lastDiagnostic?.requestId ?? null,
          attempts: fallbackFailure?.attempts || [],
        },
        aiUnavailableNotice:
          fallbackFailure?.safeMessage ||
          providerStatus.unavailableMessage ||
          'Answered using Shopcart free catalog search.',
        reply: ruleReply,
        products: (isExactCatalogMatch ? matchedPhysical : alternativePhysical).slice(0, 4),
        digitalProducts: (isExactCatalogMatch ? matchedDigital : alternativeDigital).slice(0, 3),
        comparisonRows,
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Shopping assistant request failed.',
      });
    }
  });

  // ---------------------------------------------------------------------------
  // PUBLIC: POST /api/ai/transcribe (Gemini Primary -> Groq Backup -> Optional OpenAI)
  // ---------------------------------------------------------------------------
  app.post('/api/ai/transcribe', async (req: Request, res: Response) => {
    try {
      const ip = getClientIp(req);
      const limitCheck = checkAiRateLimit(`transcribe:${ip}`, 12);
      if (!limitCheck.allowed) {
        return res.status(429).json({
          success: false,
          available: true,
          error: `Voice transcription rate limit reached. Please wait ${limitCheck.retryAfterSec}s.`,
        });
      }

      const status = getAiProvidersStatus();
      if (!status.aiConfigured || !status.voiceSttAvailable) {
        return res.json({
          success: true,
          available: false,
          message:
            'Voice transcription is currently unavailable. You can continue typing your message in Malayalam or English.',
        });
      }

      const body = req.body || {};
      const rawMime = String(body.mimeType || 'audio/webm').toLowerCase().split(';')[0].trim();
      const allowedAudioMimes: Record<string, { fileName: string; normalizedMime: string }> = {
        'audio/webm': { fileName: 'voice.webm', normalizedMime: 'audio/webm' },
        'video/webm': { fileName: 'voice.webm', normalizedMime: 'audio/webm' },
        'audio/mp4': { fileName: 'voice.mp4', normalizedMime: 'audio/mp4' },
        'video/mp4': { fileName: 'voice.mp4', normalizedMime: 'audio/mp4' },
        'audio/m4a': { fileName: 'voice.m4a', normalizedMime: 'audio/mp4' },
        'audio/x-m4a': { fileName: 'voice.m4a', normalizedMime: 'audio/mp4' },
        'audio/aac': { fileName: 'voice.m4a', normalizedMime: 'audio/aac' },
        'audio/mpeg': { fileName: 'voice.mp3', normalizedMime: 'audio/mpeg' },
        'audio/mp3': { fileName: 'voice.mp3', normalizedMime: 'audio/mpeg' },
        'audio/wav': { fileName: 'voice.wav', normalizedMime: 'audio/wav' },
        'audio/wave': { fileName: 'voice.wav', normalizedMime: 'audio/wav' },
        'audio/x-wav': { fileName: 'voice.wav', normalizedMime: 'audio/wav' },
        'audio/ogg': { fileName: 'voice.ogg', normalizedMime: 'audio/ogg' },
        'audio/opus': { fileName: 'voice.ogg', normalizedMime: 'audio/ogg' },
        'audio/flac': { fileName: 'voice.flac', normalizedMime: 'audio/flac' },
      };

      const matchedFormat = allowedAudioMimes[rawMime];
      if (!matchedFormat) {
        return res.status(400).json({
          success: false,
          available: true,
          error: 'Unsupported audio format. Please record using a supported browser microphone or type your message.',
        });
      }

      const base64Audio = typeof body.audioBase64 === 'string' ? body.audioBase64.trim() : '';
      if (!base64Audio) {
        return res.status(400).json({
          success: false,
          available: true,
          error: 'No recorded audio payload received.',
        });
      }

      const cleanBase64 = base64Audio.replace(
        /^data:[a-zA-Z0-9/+.-]+(?:;[^,]*)?;base64,/i,
        ''
      );
      let tempAudioBuffer: Buffer | null = Buffer.from(cleanBase64, 'base64');
      const maxAudioBytes = 8 * 1024 * 1024;
      if (!tempAudioBuffer.length || tempAudioBuffer.length > maxAudioBytes) {
        tempAudioBuffer = null;
        return res.status(400).json({
          success: false,
          available: true,
          error: 'Audio recording must be non-empty and under 8 MB.',
        });
      }

      try {
        const language = typeof body.language === 'string' ? body.language.trim() : undefined;
        const result = await runRoutedAiTranscribe({
          audioBuffer: tempAudioBuffer,
          mimeType: matchedFormat.normalizedMime,
          fileName: matchedFormat.fileName,
          language,
        });
        tempAudioBuffer = null;

        return res.json({
          success: true,
          available: true,
          provider: result.provider,
          model: result.model,
          fallbackUsed: result.fallbackUsed,
          text: result.text,
        });
      } catch (sttErr: any) {
        tempAudioBuffer = null;
        console.warn(
          '[ai/transcribe] Voice transcription failed:',
          sttErr instanceof RoutedAiFailure
            ? `${sttErr.primaryReason} (${sttErr.status ?? 'n/a'})`
            : sttErr?.message || 'Unknown error'
        );
        const msg =
          sttErr instanceof RoutedAiFailure && sttErr.primaryReason === 'rate_limited'
            ? 'Voice transcription is busy right now. Please wait a moment and try again.'
            : sttErr instanceof RoutedAiFailure && sttErr.primaryReason === 'invalid_request'
              ? 'Could not read the recorded audio format. Please try recording again or type your message.'
              : 'Voice transcription could not process the recording right now. Please try again or type your message.';
        return res.json({
          success: true,
          available: false,
          message: msg,
        });
      }
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        available: false,
        error: err?.message || 'Voice transcription failed.',
      });
    }
  });

  // ---------------------------------------------------------------------------
  // PUBLIC: POST /api/ai/speak (Gemini TTS Primary WAV -> Optional OpenAI TTS MP3)
  // ---------------------------------------------------------------------------
  app.post('/api/ai/speak', async (req: Request, res: Response) => {
    try {
      const ip = getClientIp(req);
      const limitCheck = checkAiRateLimit(`speak:${ip}`, 15);
      if (!limitCheck.allowed) {
        return res.status(429).json({
          success: false,
          available: true,
          error: `Voice playback rate limit reached. Please wait ${limitCheck.retryAfterSec}s.`,
        });
      }

      const body = req.body || {};
      const text = typeof body.text === 'string' ? body.text.trim().slice(0, 1200) : '';
      if (!text) {
        return res.status(400).json({
          success: false,
          available: true,
          error: 'Text is required for speech synthesis.',
        });
      }

      try {
        const result = await runRoutedAiSpeak({
          text,
          voice: typeof body.voice === 'string' ? body.voice : undefined,
        });
        return res.json({
          success: true,
          available: true,
          provider: result.provider,
          model: result.model,
          fallbackUsed: result.fallbackUsed,
          contentType: result.contentType,
          audioBase64: result.audioBuffer.toString('base64'),
        });
      } catch (ttsErr: any) {
        console.warn(
          '[ai/speak] Voice playback failed:',
          ttsErr instanceof RoutedAiFailure
            ? `${ttsErr.primaryReason} (${ttsErr.status ?? 'n/a'})`
            : ttsErr?.message || 'Unknown error'
        );
        return res.json({
          success: true,
          available: false,
          message: 'Voice playback is temporarily unavailable. Text responses remain fully available.',
        });
      }
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        available: false,
        error: err?.message || 'Speech synthesis failed.',
      });
    }
  });

  // ---------------------------------------------------------------------------
  // PUBLIC: POST /api/ai/image-search (Gemini Vision Primary -> Optional OpenAI Vision)
  // ---------------------------------------------------------------------------
  app.post('/api/ai/image-search', async (req: Request, res: Response) => {
    try {
      const ip = getClientIp(req);
      const limitCheck = checkAiRateLimit(`image-search:${ip}`, 10);
      if (!limitCheck.allowed) {
        return res.status(429).json({
          success: false,
          available: true,
          error: `Visual search limit reached. Please try again in ${limitCheck.retryAfterSec}s.`,
        });
      }

      const { contentType, base64Data } = req.body || {};
      const normalizedMime = String(contentType || '').toLowerCase().trim();
      const allowedMimes = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);

      if (!allowedMimes.has(normalizedMime)) {
        return res.status(400).json({
          success: false,
          error: 'Unsupported image format. Please upload a JPG, PNG, or WEBP image.',
        });
      }

      if (typeof base64Data !== 'string' || !base64Data.trim()) {
        return res.status(400).json({ success: false, error: 'Image data is required.' });
      }

      const rawBase64 = base64Data.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/i, '').trim();
      let tempBuffer: Buffer | null = Buffer.from(rawBase64, 'base64');
      const maxBytes = 4 * 1024 * 1024;
      if (!tempBuffer.length || tempBuffer.length > maxBytes) {
        tempBuffer = null;
        return res.status(400).json({
          success: false,
          error: 'Image must be between 1 byte and 4 MB.',
        });
      }

      const db = supabaseAdmin || supabaseAnon;
      const [physicalProducts, digitalProducts] = await Promise.all([
        loadActivePhysicalProducts(db),
        loadActiveDigitalProducts(db),
      ]);

      try {
        const safeMime = normalizedMime === 'image/jpg' ? 'image/jpeg' : normalizedMime;
        const visionRes = await runRoutedAiVision({
          mimeType: safeMime,
          imageBuffer: tempBuffer,
          systemPrompt:
            'Identify the main shoppable product shown in the image. Return valid JSON ONLY with keys: ' +
            '{"detectedItem": string, "category": string, "colors": string[], "keywords": string[]}.',
          userPrompt:
            'Identify the main product, likely shopping category, dominant color(s), and 4-8 concise search keywords suitable for matching against an e-commerce catalog.',
        });

        // Explicitly discard temporary image buffer right after analysis
        tempBuffer = null;

        let parsed: {
          detectedItem?: string;
          category?: string;
          colors?: string[];
          keywords?: string[];
        } = {};
        try {
          const cleanJson = (visionRes.text || '{}')
            .replace(/^```(?:json)?\s*/i, '')
            .replace(/\s*```$/i, '')
            .trim();
          parsed = JSON.parse(cleanJson);
        } catch {
          parsed = {};
        }

        const combinedQuery = [
          parsed.detectedItem || '',
          parsed.category || '',
          ...(Array.isArray(parsed.keywords) ? parsed.keywords : []),
        ]
          .filter(Boolean)
          .join(' ');

        const matched = runSmartCatalogSearch(combinedQuery, physicalProducts, digitalProducts, {
          limitPhysical: 6,
          limitDigital: 3,
        });

        return res.json({
          success: true,
          available: true,
          engine: visionRes.provider,
          provider: visionRes.provider,
          model: visionRes.model,
          detected: {
            item: parsed.detectedItem || 'Uploaded item',
            category: parsed.category || '',
            keywords: Array.isArray(parsed.keywords) ? parsed.keywords.slice(0, 6) : [],
          },
          physicalProducts: matched.physical,
          digitalProducts: matched.digital,
        });
      } catch (visionErr: any) {
        tempBuffer = null;
        return res.json({
          success: true,
          available: false,
          engine: 'unavailable',
          message:
            visionErr instanceof RoutedAiFailure
              ? visionErr.safeMessage
              : 'AI Image Search is temporarily unavailable. Please use Smart Text Search instead.',
          physicalProducts: [],
          digitalProducts: [],
        });
      }
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Image search failed.',
      });
    }
  });

  // ---------------------------------------------------------------------------
  // ADMIN-ONLY: POST /api/admin/ai/generate-description
  // (Gemini Primary -> Groq Backup -> Optional OpenAI -> Structured Template Fallback)
  // ---------------------------------------------------------------------------
  app.post('/api/admin/ai/generate-description', async (req: Request, res: Response) => {
    try {
      const body = req.body || {};
      const name = typeof body.name === 'string' ? body.name.trim().slice(0, 160) : '';
      const brand = typeof body.brand === 'string' ? body.brand.trim().slice(0, 80) : '';
      const category = typeof body.category === 'string' ? body.category.trim().slice(0, 80) : '';
      const notes = typeof body.notes === 'string' ? body.notes.trim().slice(0, 2000) : '';
      const price = Number.isFinite(Number(body.price)) ? Number(body.price) : undefined;
      const features: string[] = Array.isArray(body.features)
        ? body.features.map((f: any) => String(f || '').trim()).filter(Boolean).slice(0, 10)
        : [];

      if (!name) {
        return res.status(400).json({
          success: false,
          error: 'Product name is required to generate a description draft.',
        });
      }

      const providerStatus = getAiProvidersStatus();
      let draftFallbackNotice =
        providerStatus.unavailableMessage ||
        'Generated using structured local templates because no AI provider is configured on the server. Review and edit before saving.';

      if (providerStatus.aiConfigured) {
        try {
          const adminFacts = {
            name,
            brand: brand || undefined,
            category: category || undefined,
            priceInr: price,
            existingFeatures: features,
            adminProvidedNotes: notes,
          };

          const aiResult = await runRoutedAiChat({
            endpointTag: 'admin-generate-description',
            jsonMode: true,
            maxTokens: 600,
            temperature: 0.25,
            messages: [
              {
                role: 'system',
                content:
                  'You write clear, natural English product copy for Shopcart India (INR). ' +
                  'CRITICAL INTEGRITY RULE: NEVER invent technical specifications, battery life, materials, dimensions, certifications, warranty durations, or performance claims that were NOT provided by the admin. ' +
                  'Only organize and polish the exact facts supplied by the admin. ' +
                  'Return valid JSON ONLY with keys: ' +
                  '{"suggestedTitle": string, "shortDescription": string, "fullDescription": string, "highlights": string[], "specifications": [{"key": string, "value": string}], "seoTitle": string, "seoMetaDescription": string}.',
              },
              {
                role: 'user',
                content: `Generate an accurate e-commerce product listing draft using ONLY these admin-provided facts:\n${JSON.stringify(
                  adminFacts,
                  null,
                  2
                )}`,
              },
            ],
          });

          const cleanJson = (aiResult.text || '{}')
            .replace(/^```(?:json)?\s*/i, '')
            .replace(/\s*```$/i, '')
            .trim();
          const parsed = JSON.parse(cleanJson);
          const specsObj: Record<string, string> = {};
          if (Array.isArray(parsed.specifications)) {
            for (const entry of parsed.specifications) {
              const k = String(entry?.key || '').trim();
              const v = String(entry?.value || '').trim();
              if (k && v) specsObj[k] = v;
            }
          }

          return res.json({
            success: true,
            engine: aiResult.provider,
            provider: aiResult.provider,
            model: aiResult.model,
            fallbackUsed: aiResult.fallbackUsed,
            reviewRequired: true,
            draft: {
              suggestedTitle: String(parsed.suggestedTitle || name),
              shortDescription: String(parsed.shortDescription || ''),
              fullDescription: String(parsed.fullDescription || ''),
              highlights: Array.isArray(parsed.highlights)
                ? parsed.highlights.map(String).filter(Boolean).slice(0, 8)
                : [],
              specifications: specsObj,
              seoTitle: String(parsed.seoTitle || ''),
              seoMetaDescription: String(parsed.seoMetaDescription || ''),
            },
          });
        } catch (err) {
          draftFallbackNotice =
            err instanceof RoutedAiFailure
              ? `${err.safeMessage} Review and edit before saving.`
              : 'AI providers are temporarily unavailable; generated using structured local templates. Review and edit before saving.';
        }
      }

      const fallbackDraft = buildRuleBasedDescriptionDraft({
        name,
        brand,
        category,
        price,
        notes,
        features,
      });

      return res.json({
        success: true,
        engine: 'rule-based',
        provider: null,
        reviewRequired: true,
        notice: draftFallbackNotice,
        draft: fallbackDraft,
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Failed to generate product description draft.',
      });
    }
  });
}
