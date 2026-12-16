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
  ConversationMemoryState,
  detectRequestedProductAspects,
  findDirectlyNamedCatalogProducts,
  hasProductFollowUpReference,
  HistoryProductRef,
  isCheaperOrAlternativeFollowUp,
  isProductDetailQuery,
  loadDigitalProductById,
  loadPhysicalProductById,
  MISSING_CATALOG_INFO_EXACT_TEXT,
  reconstructMemoryFromHistory,
  resolveFollowUpProductRefs,
  serializeDigitalProductForAi,
  serializePhysicalProductForAi,
} from '../lib/productGrounding.js';
import {
  buildImageSearchReply,
  buildVisionUserPrompt,
  GEMINI_VISION_SYSTEM_PROMPT,
  ImageSearchContext,
  matchCatalogByVisualAnalysis,
  NO_IMAGE_MATCH_EXACT_TEXT,
  parseVisionJsonResponse,
  validateUploadedImage,
} from '../lib/imageSearchEngine.js';
import {
  buildFallbackTimeReply,
  buildRealTimeClockContext,
  isCurrentTimeOrDateQuery,
} from '../lib/realTimeClock.js';
import {
  normalizeVoiceLanguage,
  validateUploadedAudio,
} from '../lib/voiceValidation.js';
import {
  buildRuleBasedRecommendationReply,
  computeSmartRecommendations,
  extractAndMergePreferences,
  type RecommendationAlternativeReason,
  sanitizeShoppingPreferenceMemory,
} from '../lib/recommendationEngine.js';
import {
  buildProductComparisonPayload,
  buildRuleBasedComparisonReply,
  detectComparisonIntent,
  loadActiveComparisonProductsByIds,
  MISSING_COMPARISON_INFO_TEXT,
  type ProductComparisonPayload,
  resolveComparisonProducts,
  sanitizeComparisonProductIds,
} from '../lib/comparisonEngine.js';
import {
  buildRuleBasedCustomerSupportReply,
  buildVerifiedSupportKnowledgeBlock,
  buildWhatsAppSupportEscalation,
  detectCustomerSupportIntent,
  formatVerifiedProductForSupport,
  getSuggestedSupportFollowUps,
  getSupportActionsForTopic,
  redactSensitiveText,
  sanitizeSupportIssueMemory,
  SHOPCART_SUPPORT_WHATSAPP_DISPLAY,
  type SupportIssueMemory,
  type SupportPayload,
} from '../lib/supportEngine.js';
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
            .slice(-24)
            .map((h: any): AssistantHistoryEntry => {
              const shownProducts: HistoryProductRef[] | undefined = Array.isArray(h?.shownProducts)
                ? h.shownProducts
                    .slice(0, 12)
                    .map((ref: any, idx: number): HistoryProductRef => ({
                      id: String(ref?.id || '').trim().slice(0, 120),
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
                text: String(h?.text || h?.content || '').slice(0, 1600),
                hadProducts: Boolean(h?.hadProducts || (shownProducts && shownProducts.length > 0)),
                shownProducts: shownProducts && shownProducts.length > 0 ? shownProducts : undefined,
              };
            })
            .filter((h: AssistantHistoryEntry) => Boolean(h.text.trim()))
        : [];

      const sanitizeMemoryRef = (ref: any, fallbackPos = 1): HistoryProductRef | null => {
        if (!ref || typeof ref !== 'object') return null;
        const id = String(ref.id || '').trim().slice(0, 120);
        if (!id) return null;
        return {
          id,
          type: ref.type === 'digital' ? 'digital' : 'physical',
          name: String(ref.name || ref.title || '').trim().slice(0, 180),
          position:
            Number.isInteger(Number(ref.position)) && Number(ref.position) > 0
              ? Number(ref.position)
              : fallbackPos,
        };
      };

      const sanitizeImageSearchContext = (raw: any): ImageSearchContext | null => {
        if (!raw || typeof raw !== 'object') return null;
        const detectedItem = String(raw.detectedItem || '').trim().slice(0, 120);
        if (!detectedItem) return null;
        const toCleanArr = (v: any, max = 8) =>
          Array.isArray(v)
            ? v
                .map((x: any) => String(x || '').trim().slice(0, 60))
                .filter(Boolean)
                .slice(0, max)
            : [];
        return {
          detectedItem,
          productType: String(raw.productType || '').trim().slice(0, 100),
          category: String(raw.category || '').trim().slice(0, 80),
          colors: toCleanArr(raw.colors, 6),
          shape: String(raw.shape || '').trim().slice(0, 80),
          materials: toCleanArr(raw.materials, 6),
          visibleFeatures: toCleanArr(raw.visibleFeatures, 8),
          visualDescription: String(raw.visualDescription || '').trim().slice(0, 320),
          keywords: toCleanArr(raw.keywords, 12),
          matchedProductIds: toCleanArr(raw.matchedProductIds, 10),
        };
      };

      const rawClientMemory: Partial<ConversationMemoryState> | null =
        body.memoryContext && typeof body.memoryContext === 'object'
          ? {
              selectedProduct: sanitizeMemoryRef(body.memoryContext.selectedProduct, 1),
              lastProductList: Array.isArray(body.memoryContext.lastProductList)
                ? body.memoryContext.lastProductList
                    .slice(0, 12)
                    .map((item: any, idx: number) => sanitizeMemoryRef(item, idx + 1))
                    .filter((item: HistoryProductRef | null): item is HistoryProductRef =>
                      Boolean(item)
                    )
                : [],
              lastImageSearch: sanitizeImageSearchContext(body.memoryContext.lastImageSearch),
              userPreferences: sanitizeShoppingPreferenceMemory(body.memoryContext.userPreferences),
              comparedProductIds: sanitizeComparisonProductIds(
                body.memoryContext.comparedProductIds
              ),
              supportIssue: sanitizeSupportIssueMemory(body.memoryContext.supportIssue),
            }
          : null;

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

      // Reconstruct active session memory (selected product + last displayed product list + preferences)
      const effectiveMemory = reconstructMemoryFromHistory(
        history,
        physicalProducts,
        digitalProducts,
        rawClientMemory
      );

      // Extract & merge multilingual customer preferences (budget, category, needs) across turns
      const { preferences: mergedPreferences, signals: recommendationSignals } =
        extractAndMergePreferences(
          message,
          history,
          effectiveMemory.userPreferences,
          [...physicalCategories, ...digitalCategories]
        );
      effectiveMemory.userPreferences = mergedPreferences;

      // Resolve references to products shown earlier in the session (preserving exact Supabase IDs & types)
      const followUpResolution = resolveFollowUpProductRefs(
        message,
        history,
        physicalProducts,
        digitalProducts,
        effectiveMemory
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

      const comparisonIntent = detectComparisonIntent(message);

      // Comprehensive multilingual AI Customer Support intent & follow-up detection
      const supportAnalysis = detectCustomerSupportIntent({
        message,
        requestedMode,
        previousSupportIssue: effectiveMemory.supportIssue ?? null,
        hasResolvedProductTarget,
        isComparisonRequest: comparisonIntent.isComparisonRequest,
        isRecommendationRequest:
          recommendationSignals.isRecommendationRequest ||
          recommendationSignals.isBestForMeRequest ||
          recommendationSignals.wantsAlternatives,
        isTimeOrDateQuery,
      });

      const explicitSupportSignal = supportAnalysis.isSupportQuery;

      const explicitShoppingSignal =
        comparisonIntent.isComparisonRequest ||
        recommendationSignals.isRecommendationRequest ||
        recommendationSignals.isBestForMeRequest ||
        recommendationSignals.wantsAlternatives ||
        recommendationSignals.currentTurnBudgetMax !== undefined ||
        recommendationSignals.currentTurnBudgetMin !== undefined ||
        /\b(shopcart|buy|purchase|price|pricing|cost|budget|under\s*₹?\d|below\s*₹?\d|above\s*₹?\d|rs\.?\s*\d|₹\s*\d|inr\s*\d|in\s*stock|out\s*of\s*stock|catalog|catalogue|products?|items?|deals?|offers?|discount|cheapest|compare|vs\b|versus|digital\s*products?|ebooks?|templates?|notion\s*template|figma|courses?|categories|do\s+you\s+(?:have|sell|carry|stock)|is\s+.+\s+available|available\s+in\s+shopcart|show\s+me\s+(?:some\s+)?(?:products?|items?|deals?|headphones|watches?|shoes?|electronics|fashion|beauty|kitchen|digital))\b/i.test(
          lower
        ) ||
        /പ്രോഡക്റ്റ്|ഉൽപ്പന്ന|വില|പ്രൈസ്|വാങ്ങാൻ|വാങ്ങണം|ഡിസ്കൗണ്ട്|ഓഫർ|ലഭ്യമാണോ|ഉണ്ടോ|സ്റ്റോക്ക്|കാറ്റലോഗ്|ഷോപ്പ്കാർട്ട്|കാണിക്കൂ|സജസ്റ്റ്|നിർദ്ദേശിക്ക|ബജറ്റ്|കിച്ചൻ|അടുക്കള|താരതമ്യം|ഡിജിറ്റൽ|ഇബുക്ക്|ടെംപ്ലേറ്റ്|₹\s*\d/i.test(
          message
        );

      const hasPriorProductMemory = Boolean(
        effectiveMemory.selectedProduct ||
          effectiveMemory.lastProductList.length > 0 ||
          effectiveMemory.lastImageSearch ||
          (effectiveMemory.comparedProductIds && effectiveMemory.comparedProductIds.length > 0)
      );
      const alternativeFollowUp = isCheaperOrAlternativeFollowUp(message);
      const isShoppingFollowUp =
        followUpResolution.refs.length > 0 ||
        (hasPriorProductMemory &&
          !isTimeOrDateQuery &&
          (hasProductFollowUpReference(message) ||
            alternativeFollowUp.isAlternativeFollowUp ||
            comparisonIntent.isComparisonRequest));

      // Run smart search only to check if user explicitly mentioned a real catalog item or category
      const isCompareIntent =
        comparisonIntent.isComparisonRequest ||
        /\b(compare|vs|versus|difference|better between)\b/i.test(message) ||
        /താരതമ്യം|ഏതാണ്\s*നല്ലത്/i.test(message);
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

      // Build compact memory note for General & Support modes so the AI remembers earlier turns, image search & selected product
      const memoryNoteForNonShopping =
        effectiveMemory.selectedProduct ||
        effectiveMemory.lastProductList.length > 0 ||
        effectiveMemory.lastImageSearch
          ? [
              'ACTIVE SESSION MEMORY (FOR CONTEXT CONTINUITY ONLY):',
              effectiveMemory.lastImageSearch
                ? `- Recent uploaded image analysis: ${effectiveMemory.lastImageSearch.detectedItem}${
                    effectiveMemory.lastImageSearch.category
                      ? ` (${effectiveMemory.lastImageSearch.category})`
                      : ''
                  } — ${effectiveMemory.lastImageSearch.visualDescription || 'visual search active'}.`
                : null,
              effectiveMemory.selectedProduct
                ? `- Previously selected product in this chat: ${effectiveMemory.selectedProduct.name} (${effectiveMemory.selectedProduct.type} id=${effectiveMemory.selectedProduct.id}).`
                : null,
              effectiveMemory.lastProductList.length > 0
                ? `- Previously displayed products in exact order: ${effectiveMemory.lastProductList
                    .map((r) => `#${r.position} ${r.name} (${r.type} id=${r.id})`)
                    .join('; ')}.`
                : null,
              '- Do NOT invent product specifications, prices, or stock from memory; only mention previously discussed products if the user refers to them.',
            ]
              .filter(Boolean)
              .join('\n')
          : '';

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
                  `${clock.systemPromptBlock}\n` +
                  (memoryNoteForNonShopping ? `\n${memoryNoteForNonShopping}\n` : '') +
                  `\nCONVERSATION GUIDELINES:\n` +
                  `- Maintain full smart conversation memory across the session: remember user preferences, names, earlier questions, and previous AI answers from the chat history.\n` +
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
              memoryState: effectiveMemory,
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
              memoryState: effectiveMemory,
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
          memoryState: effectiveMemory,
        });
      }

      // -----------------------------------------------------------------------
      // 2. AI CUSTOMER SUPPORT SYSTEM (Gemini Primary -> Groq Backup -> Optional OpenAI -> Free Fallback)
      // -----------------------------------------------------------------------
      if (resolvedIntent === 'support') {
        // Resolve any directly mentioned or remembered active Supabase product for stock/usage/order guidance
        let supportPhysical: Product[] = [];
        let supportDigital: DigitalProduct[] = [];
        let productGroundingText = '';
        let resolvedSupportProductRef: HistoryProductRef | null = null;

        const directPhys = directNamedMatch.physical[0] || null;
        const directDig = directNamedMatch.digital[0] || null;
        const candidateRef: HistoryProductRef | null =
          directPhys
            ? { id: directPhys.id, type: 'physical', name: directPhys.name, position: 1 }
            : directDig
              ? { id: directDig.id, type: 'digital', name: directDig.title, position: 1 }
              : followUpResolution.refs[0] ||
                (supportAnalysis.asksAboutProductStockOrUsage ||
                hasProductFollowUpReference(message)
                  ? effectiveMemory.selectedProduct ||
                    (effectiveMemory.supportIssue?.relatedProductId
                      ? {
                          id: effectiveMemory.supportIssue.relatedProductId,
                          type: 'physical',
                          name: effectiveMemory.supportIssue.relatedProductName || '',
                          position: 1,
                        }
                      : null)
                  : null);

        if (candidateRef) {
          if (candidateRef.type === 'physical') {
            const p = await loadPhysicalProductById(
              db,
              candidateRef.id,
              mapRowToProduct,
              physicalProducts
            );
            if (p) {
              supportPhysical = [p];
              resolvedSupportProductRef = {
                id: p.id,
                type: 'physical',
                name: p.name,
                position: 1,
              };
              productGroundingText = formatVerifiedProductForSupport(p, 'physical');
            }
          } else {
            const d = await loadDigitalProductById(
              db,
              candidateRef.id,
              mapRowToDigitalProduct,
              digitalProducts
            );
            if (d) {
              supportDigital = [d];
              resolvedSupportProductRef = {
                id: d.id,
                type: 'digital',
                name: d.title,
                position: 1,
              };
              productGroundingText = formatVerifiedProductForSupport(d, 'digital');
            }
          }
        }

        const primaryProductForEscalation = supportPhysical[0]
          ? { name: supportPhysical[0].name, price: supportPhysical[0].price }
          : supportDigital[0]
            ? { name: supportDigital[0].title, price: supportDigital[0].price }
            : effectiveMemory.supportIssue?.relatedProductName
              ? { name: effectiveMemory.supportIssue.relatedProductName }
              : null;

        const safeCurrentQuery = supportAnalysis.containsSensitiveCredentials
          ? 'Account / payment support enquiry (sensitive details omitted)'
          : redactSensitiveText(message).slice(0, 260);
        const prevIssue = effectiveMemory.supportIssue;
        const mergedIssueSummary =
          supportAnalysis.isSupportFollowUp && prevIssue?.issueSummary
            ? `${prevIssue.issueSummary} | Follow-up: ${safeCurrentQuery}`.slice(0, 300)
            : safeCurrentQuery || supportAnalysis.topicLabel;

        const shouldRecommendEscalation =
          supportAnalysis.needsHumanEscalation ||
          (supportAnalysis.asksAboutProductStockOrUsage &&
            supportPhysical.length === 0 &&
            supportDigital.length === 0);

        const escalation = buildWhatsAppSupportEscalation({
          topic: supportAnalysis.topic,
          topicLabel: supportAnalysis.topicLabel,
          userMessage: message,
          previousIssueSummary:
            supportAnalysis.isSupportFollowUp ? prevIssue?.issueSummary : null,
          relatedProduct: primaryProductForEscalation,
          recommended: shouldRecommendEscalation,
          reason: supportAnalysis.escalationReason,
          language: supportAnalysis.language,
        });

        const supportActions = getSupportActionsForTopic(
          supportAnalysis.topic,
          resolvedSupportProductRef
            ? { id: resolvedSupportProductRef.id, type: resolvedSupportProductRef.type }
            : null
        );
        const suggestedFollowUps = getSuggestedSupportFollowUps(
          supportAnalysis.topic,
          supportAnalysis.language
        );

        const privacyWarning = supportAnalysis.containsSensitiveCredentials
          ? supportAnalysis.language === 'ml'
            ? 'സുരക്ഷാ മുന്നറിയിപ്പ്: പാസ്‌വേഡ്, OTP, PIN, അല്ലെങ്കിൽ കാർഡ് വിവരങ്ങൾ ചാറ്റിൽ പങ്കിടരുത്.'
            : 'Security reminder: Never share passwords, OTPs, PINs, or payment card details in chat.'
          : null;

        const supportData: SupportPayload = {
          topic: supportAnalysis.topic,
          topicLabel: supportAnalysis.topicLabel,
          language: supportAnalysis.language,
          escalation,
          actions: supportActions,
          suggestedFollowUps,
          privacyWarning,
        };

        const nextSupportIssue: SupportIssueMemory = {
          activeTopic: supportAnalysis.topic,
          topicLabel: supportAnalysis.topicLabel,
          issueSummary: mergedIssueSummary,
          relatedProductId:
            resolvedSupportProductRef?.id ?? prevIssue?.relatedProductId ?? null,
          relatedProductName:
            resolvedSupportProductRef?.name ?? prevIssue?.relatedProductName ?? null,
          lastUserQuery: safeCurrentQuery,
          needsHumanEscalation: shouldRecommendEscalation,
          language: supportAnalysis.language,
        };

        const nextSupportMemory: ConversationMemoryState = {
          selectedProduct:
            resolvedSupportProductRef ?? effectiveMemory.selectedProduct ?? null,
          lastProductList:
            resolvedSupportProductRef && effectiveMemory.lastProductList.length === 0
              ? [resolvedSupportProductRef]
              : effectiveMemory.lastProductList,
          lastImageSearch: effectiveMemory.lastImageSearch ?? null,
          userPreferences: effectiveMemory.userPreferences ?? null,
          comparedProductIds: effectiveMemory.comparedProductIds ?? [],
          supportIssue: nextSupportIssue,
        };

        const ruleSupportReply = buildRuleBasedCustomerSupportReply({
          analysis: supportAnalysis,
          physicalProduct: supportPhysical[0] || null,
          digitalProduct: supportDigital[0] || null,
        });

        // Hard privacy/security refusal (deterministic — never relies on LLM compliance for other-customer data or leaked credentials)
        if (supportAnalysis.asksOtherCustomerData || supportAnalysis.containsSensitiveCredentials) {
          return res.json({
            success: true,
            mode: 'support',
            intent: 'support',
            engine: 'rule-based',
            provider: null,
            model: null,
            reply: ruleSupportReply,
            products: [],
            digitalProducts: [],
            supportLinks: supportActions,
            supportData,
            memoryState: nextSupportMemory,
          });
        }

        if (anyProviderConfigured) {
          try {
            const storeTruth = buildVerifiedSupportKnowledgeBlock({
              physicalCategories,
              digitalCategories,
              productGroundingText,
              previousSupportIssue: prevIssue,
              analysis: supportAnalysis,
            });

            const languageDirective =
              supportAnalysis.language === 'ml'
                ? 'Reply naturally and politely in Malayalam (മലയാളം).'
                : supportAnalysis.language === 'manglish'
                  ? 'Reply naturally in friendly Manglish (Malayalam written in English letters) matching the customer’s style.'
                  : 'Reply naturally in clear, concise, customer-friendly English.';

            const messages: RoutedChatMessage[] = [
              {
                role: 'system',
                content:
                  `You are Shopcart AI Customer Support.\n` +
                  `${clock.systemPromptBlock}\n\n` +
                  `LANGUAGE RULE: ${languageDirective}\n` +
                  `MANDATORY SUPPORT, TRUTH & PRIVACY RULES:\n` +
                  `1. Use ONLY the verified Shopcart facts and live Supabase product record below.\n` +
                  `2. NEVER invent delivery dates, delivery days, Cash on Delivery promises, return periods (like 7-day/30-day), refund processing days, warranty terms, or store policies not explicitly verified below.\n` +
                  `3. If a policy or detail is unavailable, clearly say it cannot currently be verified automatically and guide the customer to tap the "Contact Shopcart Support" WhatsApp button (${SHOPCART_SUPPORT_WHATSAPP_DISPLAY}) displayed below your message.\n` +
                  `4. NEVER claim access to customer order records, shipment tracking, or payment receipts. NEVER claim that a human agent has already replied or resolved an issue.\n` +
                  `5. NEVER ask the customer for passwords, OTPs, PINs, card numbers, CVV, or sensitive credentials, and NEVER reveal another customer’s personal information.\n` +
                  `6. Use the active conversation memory below so you remember the customer's ongoing issue and product context without repeatedly asking for details already given.\n` +
                  `7. Keep answers concise, warm, and scannable (use short bullet points or numbered steps when explaining actions). Never output raw database IDs.\n\n` +
                  storeTruth,
              },
              ...history.map((h) => ({ role: h.role, content: h.text })),
              { role: 'user', content: message },
            ];

            const result = await runRoutedAiChat({
              endpointTag: 'assistant-support',
              messages,
              maxTokens: 480,
              temperature: 0.15,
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
              products: supportPhysical,
              digitalProducts: supportDigital,
              supportLinks: supportActions,
              supportData,
              memoryState: nextSupportMemory,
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
              reply: ruleSupportReply,
              products: supportPhysical,
              digitalProducts: supportDigital,
              supportLinks: supportActions,
              supportData,
              memoryState: nextSupportMemory,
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
          reply: ruleSupportReply,
          products: supportPhysical,
          digitalProducts: supportDigital,
          supportLinks: supportActions,
          supportData,
          memoryState: nextSupportMemory,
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

      // Priority A0: Cheaper / similar alternatives follow-up on previous product or image search context
      let alternativeContextNote: string | null = null;
      let alternativeReason: RecommendationAlternativeReason = null;
      let recommendationReasonsById: Record<string, string> = {};
      let recommendationPlanApplied = false;

      if (alternativeFollowUp.isAlternativeFollowUp && hasPriorProductMemory) {
        const refIds = new Set<string>([
          ...(effectiveMemory.selectedProduct ? [effectiveMemory.selectedProduct.id] : []),
          ...effectiveMemory.lastProductList.map((r) => r.id),
        ]);
        const refPhysical = physicalProducts.filter((p) => refIds.has(p.id));
        const refDigital = digitalProducts.filter((d) => refIds.has(d.id));
        const refPrices = [
          ...refPhysical.map((p) => p.price),
          ...refDigital.map((d) => d.price),
        ].filter((n) => Number.isFinite(n) && n > 0);
        const targetRefPrice =
          effectiveMemory.selectedProduct
            ? physicalProducts.find((p) => p.id === effectiveMemory.selectedProduct!.id)?.price ??
              digitalProducts.find((d) => d.id === effectiveMemory.selectedProduct!.id)?.price ??
              (refPrices.length > 0 ? Math.max(...refPrices) : undefined)
            : refPrices.length > 0
              ? Math.max(...refPrices)
              : undefined;

        const refCategories = new Set(
          [
            ...refPhysical.map((p) => p.category.toLowerCase()),
            effectiveMemory.lastImageSearch?.category?.toLowerCase() || '',
            effectiveMemory.userPreferences?.preferredCategory?.toLowerCase() || '',
          ].filter(Boolean)
        );

        const userMaxBudget = searchRes.intent.maxPrice;
        const priceCeiling =
          userMaxBudget !== undefined
            ? userMaxBudget
            : alternativeFollowUp.wantsCheaper && targetRefPrice !== undefined
              ? targetRefPrice - 0.01
              : undefined;

        const candidatePhys = physicalProducts
          .filter((p) => {
            if (p.isActive === false) return false;
            if (priceCeiling !== undefined && p.price > priceCeiling) return false;
            if (alternativeFollowUp.wantsCheaper && targetRefPrice !== undefined) {
              return p.price < targetRefPrice;
            }
            return !refIds.has(p.id);
          })
          .sort((a, b) => {
            if (a.inStock !== b.inStock) return a.inStock ? -1 : 1;
            const aCat = refCategories.has(a.category.toLowerCase()) ? 1 : 0;
            const bCat = refCategories.has(b.category.toLowerCase()) ? 1 : 0;
            if (aCat !== bCat) return bCat - aCat;
            return a.price - b.price;
          });

        if (candidatePhys.length > 0) {
          matchedPhysical = candidatePhys.slice(0, 4);
          matchedDigital = [];
          isExactCatalogMatch = true;
          resolvedByExactId = true;
          recommendationPlanApplied = true;
          alternativeReason = 'cheaper_followup';
          matchedPhysical.forEach((p) => {
            recommendationReasonsById[p.id] = alternativeFollowUp.wantsCheaper
              ? `Lower-priced option${p.originalPrice > p.price ? ` · Save ${formatInr(p.originalPrice - p.price)}` : ''}`
              : 'Similar active option';
          });
          alternativeContextNote = alternativeFollowUp.wantsCheaper
            ? `Customer asked for cheaper alternatives compared to previous item(s) (reference price ₹${targetRefPrice ?? 'N/A'}). These are actual lower-priced active Shopcart products sorted by availability, category match, and price.`
            : 'Customer asked for similar/alternative options based on the previous product/image search. These are actual active Shopcart products.';
        } else if (refPhysical.length > 0 || refDigital.length > 0) {
          // No strictly cheaper product exists in Supabase — return the exact lowest-priced active item(s)
          // and explicitly tell the AI there are no cheaper alternatives available right now!
          const sortedRefs = [...refPhysical].sort((a, b) => a.price - b.price);
          matchedPhysical = sortedRefs.slice(0, 3);
          matchedDigital = refDigital.slice(0, 2);
          isExactCatalogMatch = true;
          resolvedByExactId = true;
          recommendationPlanApplied = true;
          alternativeReason = alternativeFollowUp.wantsCheaper ? 'no_cheaper_exists' : null;
          if (sortedRefs[0] && alternativeFollowUp.wantsCheaper) {
            recommendationReasonsById[sortedRefs[0].id] = 'Lowest-priced item in Shopcart';
          }
          alternativeContextNote = alternativeFollowUp.wantsCheaper
            ? `NO CHEAPER ALTERNATIVES EXIST IN SUPABASE below ₹${targetRefPrice ?? 'N/A'}. Politely inform the customer that there are currently no lower-priced alternatives available in Shopcart's catalogue, and highlight the lowest-priced actual product shown here.`
            : `No additional similar alternatives are currently listed in Shopcart beyond the exact product(s) already shown.`;
        }
      }

      // Priority A0.2: AI Product Comparison (2 to 3 real active Supabase products)
      let comparisonData: ProductComparisonPayload | null = null;
      if (!resolvedByExactId && isCompareIntent) {
        const comparedProducts = await resolveComparisonProducts({
          db,
          message,
          physicalProducts,
          memory: effectiveMemory,
          intent: comparisonIntent,
          mapRowToProduct,
        });

        if (comparedProducts.length >= 2) {
          comparisonData = buildProductComparisonPayload(comparedProducts, mergedPreferences);
          if (comparisonData) {
            matchedPhysical = comparisonData.products;
            matchedDigital = [];
            isExactCatalogMatch = true;
            resolvedByExactId = true;
            recommendationPlanApplied = true;
            alternativeContextNote =
              `AI PRODUCT COMPARISON MODE: Comparing ${comparisonData.items.length} verified active Supabase products. ` +
              `Explain the main differences clearly, identify the cheaper option (${comparisonData.summary.cheaperProductName || 'same price'}), ` +
              `identify the best value (${comparisonData.summary.bestValueProductName}: ${comparisonData.summary.bestValueReason}), ` +
              `factor in the customer's stated budget/preferences, and give a clear recommendation. ` +
              `Do NOT draw a Markdown table because an interactive comparison table is already shown below; use concise bullet points instead. ` +
              `For ANY missing specification or attribute not in the JSON, explicitly state "${MISSING_COMPARISON_INFO_TEXT}" instead of guessing.`;
          }
        }
      }

      // Priority A0.5: "Which one is best for me?" decision request using Smart Conversation Memory & preferences
      let smartRecPlan: ReturnType<typeof computeSmartRecommendations> | null = null;
      if (!resolvedByExactId && recommendationSignals.isBestForMeRequest) {
        smartRecPlan = computeSmartRecommendations({
          message,
          physicalProducts,
          digitalProducts,
          memory: effectiveMemory,
          preferences: mergedPreferences,
          signals: recommendationSignals,
          searchRes,
        });
        if (smartRecPlan.applied) {
          matchedPhysical = smartRecPlan.physical;
          matchedDigital = smartRecPlan.digital;
          isExactCatalogMatch = smartRecPlan.exactMatchesFound;
          resolvedByExactId = true;
          recommendationPlanApplied = true;
          alternativeReason = smartRecPlan.alternativeReason;
          alternativeContextNote = smartRecPlan.recommendationNote;
          recommendationReasonsById = { ...smartRecPlan.reasonsByProductId };
          if (matchedPhysical.length >= 2) {
            comparisonData = buildProductComparisonPayload(matchedPhysical, mergedPreferences);
          }
        }
      }

      // Priority A: Resolve follow-up references ("first product", "second one", "tell me more") by EXACT stored ID & type
      if (!resolvedByExactId && followUpResolution.refs.length > 0) {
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

      // Priority C: Smart Product Recommendations & Standard Catalog Search
      let alternativePhysical: Product[] = [];
      let alternativeDigital: DigitalProduct[] = [];

      if (!resolvedByExactId) {
        smartRecPlan = computeSmartRecommendations({
          message,
          physicalProducts,
          digitalProducts,
          memory: effectiveMemory,
          preferences: mergedPreferences,
          signals: recommendationSignals,
          searchRes,
        });

        if (smartRecPlan.applied) {
          recommendationPlanApplied = true;
          alternativeReason = smartRecPlan.alternativeReason;
          alternativeContextNote = smartRecPlan.recommendationNote;
          recommendationReasonsById = { ...smartRecPlan.reasonsByProductId };
          if (smartRecPlan.exactMatchesFound) {
            matchedPhysical = smartRecPlan.physical;
            matchedDigital = smartRecPlan.digital;
            isExactCatalogMatch = matchedPhysical.length > 0 || matchedDigital.length > 0;
          } else {
            matchedPhysical = [];
            matchedDigital = [];
            alternativePhysical = smartRecPlan.physical;
            alternativeDigital = smartRecPlan.digital;
            isExactCatalogMatch = false;
          }
        } else {
          matchedPhysical = searchRes.physical;
          matchedDigital = searchRes.digital;
          isExactCatalogMatch = matchedPhysical.length > 0 || matchedDigital.length > 0;
        }
      }

      // Broad catalog browse request (e.g. "show me products", "show available products", "what do you sell in Shopcart?")
      const isBroadCatalogRequest =
        !recommendationPlanApplied &&
        !isExactCatalogMatch &&
        searchRes.intent.maxPrice === undefined &&
        searchRes.intent.minPrice === undefined &&
        (/\b(what\s+do\s+you\s+sell|what\s+products?\s+(?:are\s+available|do\s+you\s+(?:have|sell))|available\s+(?:products?|items?|catalog|catalogue)|show\s+(?:me\s+)?(?:all\s+|your\s+|available\s+|some\s+|in[\s-]*stock\s+|the\s+)*(?:products?|catalog|catalogue|items?|deals?)|list\s+(?:all\s+|available\s+)?(?:products?|items?)|best\s+sellers|popular\s+products?|trending\s+products?|suggest\s+(?:a\s+)?product)\b/i.test(
          lower
        ) ||
          /പ്രോഡക്റ്റുകൾ\s*കാണിക്കൂ|ലഭ്യമായ\s*പ്രോഡക്റ്റുകൾ|എന്തൊക്കെയാണ്\s*ഉള്ളത്/i.test(message));

      if (isBroadCatalogRequest) {
        matchedPhysical = physicalProducts.filter((p) => p.inStock).slice(0, 4);
        matchedDigital = digitalProducts.slice(0, 2);
        isExactCatalogMatch = matchedPhysical.length > 0 || matchedDigital.length > 0;
      } else if (!isExactCatalogMatch && alternativePhysical.length === 0 && alternativeDigital.length === 0) {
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
        (isCompareIntent || recommendationSignals.isBestForMeRequest) &&
        (isExactCatalogMatch ? matchedPhysical : alternativePhysical).length >= 2
          ? (isExactCatalogMatch ? matchedPhysical : alternativePhysical).slice(0, 3).map((p) => ({
              id: p.id,
              name: p.name,
              brand: p.brand,
              category: p.category,
              price: p.price,
              originalPrice: p.originalPrice,
              inStock: p.inStock,
              rating: p.reviewsCount > 0 ? p.rating : 0,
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

      const returnedPhysical = (isExactCatalogMatch ? matchedPhysical : alternativePhysical).slice(
        0,
        4
      );
      const returnedDigital = (isExactCatalogMatch ? matchedDigital : alternativeDigital).slice(
        0,
        3
      );
      const returnedRefs: HistoryProductRef[] = [
        ...returnedPhysical.map((p, idx) => ({
          id: p.id,
          type: 'physical' as const,
          name: p.name,
          position: idx + 1,
        })),
        ...returnedDigital.map((d, idx) => ({
          id: d.id,
          type: 'digital' as const,
          name: d.title,
          position: returnedPhysical.length + idx + 1,
        })),
      ];

      // Compute updated smart memory state:
      // - Selecting 1 exact product locks `selectedProduct` while preserving any multi-item `lastProductList`
      //   so the user can still switch from "second one" back to "first product"!
      // - Displaying 2+ new products updates `lastProductList` with exact Supabase IDs.
      const resolvedFromExistingMemory =
        followUpResolution.resolvedVia === 'ordinal' ||
        followUpResolution.resolvedVia === 'selected-product' ||
        followUpResolution.resolvedVia === 'named-in-history' ||
        followUpResolution.resolvedVia === 'pronoun-single';

      const activeComparedIds = comparisonData
        ? comparisonData.products.map((p) => p.id)
        : effectiveMemory.comparedProductIds || [];

      const nextShoppingMemory: ConversationMemoryState =
        returnedRefs.length === 1
          ? {
              selectedProduct: returnedRefs[0],
              lastProductList:
                resolvedFromExistingMemory && effectiveMemory.lastProductList.length >= 2
                  ? effectiveMemory.lastProductList
                  : [returnedRefs[0]],
              lastImageSearch: effectiveMemory.lastImageSearch ?? null,
              userPreferences: mergedPreferences,
              comparedProductIds: activeComparedIds,
            }
          : returnedRefs.length >= 2
            ? {
                selectedProduct:
                  followUpResolution.resolvedVia === 'history-list' &&
                  effectiveMemory.selectedProduct &&
                  returnedRefs.some(
                    (r) =>
                      r.id === effectiveMemory.selectedProduct!.id &&
                      r.type === effectiveMemory.selectedProduct!.type
                  )
                    ? effectiveMemory.selectedProduct
                    : null,
                lastProductList: returnedRefs,
                lastImageSearch: effectiveMemory.lastImageSearch ?? null,
                userPreferences: mergedPreferences,
                comparedProductIds: activeComparedIds,
              }
            : {
                ...effectiveMemory,
                userPreferences: mergedPreferences,
                comparedProductIds: activeComparedIds,
              };

      const recommendationMeta =
        Object.keys(recommendationReasonsById).length > 0 || alternativeReason
          ? {
              reasonsByProductId: recommendationReasonsById,
              isAlternativeRecommendation: Boolean(
                alternativeReason === 'over_budget' ||
                  alternativeReason === 'out_of_stock' ||
                  alternativeReason === 'category_unavailable' ||
                  alternativeReason === 'cheaper_followup'
              ),
              alternativeReason,
              activePreferences: mergedPreferences,
            }
          : undefined;

      let fallbackFailure: RoutedAiFailure | null = null;

      if (anyProviderConfigured) {
        try {
          const catalogContext = {
            exactMatchesFound: isExactCatalogMatch,
            resolvedByExactProductId: resolvedByExactId,
            resolvedVia: followUpResolution.resolvedVia,
            activeSelectedProduct: nextShoppingMemory.selectedProduct,
            recentImageSearchContext: effectiveMemory.lastImageSearch || null,
            customerPreferencesMemory: mergedPreferences,
            recommendationMode: comparisonData
              ? 'product_comparison'
              : recommendationSignals.isBestForMeRequest
                ? 'best_for_me_decision'
                : recommendationSignals.isRecommendationRequest
                  ? 'smart_recommendation'
                  : 'standard_shopping',
            comparisonSummary: comparisonData?.summary || null,
            comparisonAttributeRows: comparisonData?.attributeRows || null,
            alternativeReason,
            alternativeSearchNote: alternativeContextNote,
            recommendationReasonsByProductId: recommendationReasonsById,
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
                `LANGUAGE RULE: Reply naturally in the same language the customer wrote in (Malayalam, English, Hindi, Manglish, or mixed Malayalam-English).\n` +
                `SMART CONVERSATION MEMORY, RECOMMENDATIONS & ZERO-HALLUCINATION RULES (MANDATORY):\n` +
                `1. Use ONLY the actual stored database fields provided inside "matchedOrSimilarProducts" in the JSON context (product name, description, fullDescription, priceInr, originalPriceInr, discountAmountInr, category, brandOrStore, inStock/stockCount, isBestseller, isNewArrival, verifiedCustomerRating, sku, features, specifications, variants colors/sizes, and digital product license/file details).\n` +
                `2. Maintain conversation continuity across follow-ups using both activeSelectedProduct and customerPreferencesMemory (remembered budget, preferredCategory, shoppingNeeds). When activeSelectedProduct or resolvedByExactProductId is set for a specific product, answer strictly about THAT exact product and NEVER replace it with a different product.\n` +
                `3. NEVER invent, guess, extrapolate, or assume ANY product, price, customer rating, review count, feature, specification, material, dimension, compatibility, warranty, package/box contents, or usage/cleaning instructions that are NOT explicitly written in the provided JSON. If verifiedCustomerRating is null (reviewsCount is 0), NEVER mention or claim a star rating.\n` +
                `4. NEVER use generic world knowledge about similar products to fill missing information.\n` +
                `5. If the customer asks about ANY detail that is missing from the JSON (or listed under detailsNotStoredInDatabase), you MUST clearly say: "${MISSING_CATALOG_INFO_EXACT_TEXT}" (and if replying in Malayalam, state it clearly in Malayalam as well while keeping the exact meaning that this information is not currently available in our product catalogue).\n` +
                `6. When recommending products or answering "which one is best for me?", explain concisely WHY each real product fits the customer's stated budget, category, or need using ONLY stored descriptions, exact INR prices, discounts, and stock status — and mention they can use Add to Cart, View Product, or Order on WhatsApp right below.\n` +
                `7. When alternativeReason is set ("over_budget", "out_of_stock", "category_unavailable", "no_cheaper_exists"), honestly state that limitation FIRST (e.g., no active items under their stated budget or requested category isn't currently stocked), and THEN recommend ONLY the real active alternatives in matchedOrSimilarProducts without ever pretending they match the unavailable item.\n` +
                `8. NEVER substitute a digital product for a physical product (or vice versa). Discuss ONLY the exact product(s) in matchedOrSimilarProducts.\n` +
                `9. If exactMatchesFound is false and matchedOrSimilarProducts is empty, you MUST state "${UNAVAILABLE_PRODUCT_EXACT_TEXT}" (and explain in the user's language if non-English).\n` +
                `10. When comparing products (recommendationMode === "product_comparison" or comparisonSummary is present), clearly explain: (a) the main verified differences, (b) the cheaper option with exact INR difference, (c) the best value based strictly on available data, (d) how they fit the customer's previously stated budget and preferences, and (e) a clear recommendation with reasons. For ANY specification or detail missing in Supabase, explicitly say "${MISSING_COMPARISON_INFO_TEXT}" (and never invent specs or ratings).\n` +
                `11. Format cleanly with Markdown above the comparison table / product cards.\n` +
                `12. NEVER print internal metadata tags (such as "[Shown products in exact order: ...]") or raw database IDs (such as "eko-prod-...") in your customer-facing reply.`,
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

          const cleanedReply = String(result.text || '')
            .replace(/\n?\[Shown products? in exact order:[^\]]*\]/gi, '')
            .replace(/\n?\[Shown product:[^\]]*\]/gi, '')
            .trim();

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
            reply: cleanedReply || result.text,
            products: returnedPhysical,
            digitalProducts: returnedDigital,
            comparisonRows,
            comparisonData: comparisonData || undefined,
            recommendationMeta,
            memoryState: nextShoppingMemory,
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
      if (comparisonData) {
        ruleReply = buildRuleBasedComparisonReply(comparisonData, isMalayalam);
      }
      if (!ruleReply && smartRecPlan && smartRecPlan.applied) {
        ruleReply = buildRuleBasedRecommendationReply({
          plan: smartRecPlan,
          isMalayalam,
          unavailableText: UNAVAILABLE_PRODUCT_EXACT_TEXT,
        });
      }
      if (!ruleReply && !isExactCatalogMatch) {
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
      } else if (!ruleReply && (isDetailMode || resolvedByExactId)) {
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
        products: returnedPhysical,
        digitalProducts: returnedDigital,
        comparisonRows,
        comparisonData: comparisonData || undefined,
        recommendationMeta,
        memoryState: nextShoppingMemory,
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Shopping assistant request failed.',
      });
    }
  });

  // ---------------------------------------------------------------------------
  // PUBLIC: POST /api/ai/compare (Server-Validated 2-3 Product AI Comparison)
  // ---------------------------------------------------------------------------
  app.post('/api/ai/compare', async (req: Request, res: Response) => {
    try {
      const ip = getClientIp(req);
      const limitCheck = checkAiRateLimit(`compare:${ip}`, 20);
      if (!limitCheck.allowed) {
        return res.status(429).json({
          success: false,
          error: `Too many comparison requests. Please wait ${limitCheck.retryAfterSec}s and try again.`,
        });
      }

      const body = req.body || {};
      const productIds = sanitizeComparisonProductIds(body.productIds);
      if (productIds.length < 2 || productIds.length > 3) {
        return res.status(400).json({
          success: false,
          error: 'Please select 2 or 3 valid active Shopcart products to compare.',
        });
      }

      const languageHint = typeof body.languageHint === 'string' ? body.languageHint.trim().slice(0, 200) : '';
      const isMalayalam = hasMalayalamScript(languageHint);
      const userPreferences = sanitizeShoppingPreferenceMemory(
        body.memoryContext?.userPreferences ?? body.userPreferences
      );

      const db = supabaseAdmin || supabaseAnon;
      const activePhysical = await loadActivePhysicalProducts(db);
      const verifiedProducts = await loadActiveComparisonProductsByIds({
        db,
        productIds,
        mapRowToProduct,
        fallbackList: activePhysical,
      });

      if (verifiedProducts.length < 2) {
        return res.status(400).json({
          success: false,
          error: 'Could not find at least 2 active products matching those IDs in Shopcart.',
        });
      }

      const comparisonData = buildProductComparisonPayload(verifiedProducts, userPreferences);
      if (!comparisonData) {
        return res.status(400).json({
          success: false,
          error: 'At least 2 active products are required for comparison.',
        });
      }

      const returnedRefs: HistoryProductRef[] = comparisonData.products.map((p, idx) => ({
        id: p.id,
        type: 'physical',
        name: p.name,
        position: idx + 1,
      }));
      const nextMemory: ConversationMemoryState = {
        selectedProduct: null,
        lastProductList: returnedRefs,
        lastImageSearch: null,
        userPreferences: userPreferences || null,
        comparedProductIds: comparisonData.products.map((p) => p.id),
      };

      const providerStatus = getAiProvidersStatus();
      const clock = buildRealTimeClockContext({
        timeZone: body.timeZone,
        clientTimestamp: body.clientTimestamp,
      });

      if (providerStatus.aiConfigured) {
        try {
          const contextPayload = {
            comparedProducts: comparisonData.products.map(serializePhysicalProductForAi),
            comparisonSummary: comparisonData.summary,
            comparisonAttributeRows: comparisonData.attributeRows,
            customerPreferencesMemory: userPreferences,
          };

          const result = await runRoutedAiChat({
            endpointTag: 'assistant-compare',
            temperature: 0.1,
            messages: [
              {
                role: 'system',
                content:
                  `You are Shopcart AI, a strictly factual shopping assistant for Shopcart India (INR prices, direct WhatsApp ordering at ${SHOPCART_WHATSAPP}).\n` +
                  `${clock.systemPromptBlock}\n\n` +
                  `LANGUAGE RULE: Reply naturally in ${isMalayalam ? 'Malayalam' : 'clear, concise English'}.\n` +
                  `COMPARISON RULES (MANDATORY):\n` +
                  `1. Use ONLY the verified Supabase product fields provided in JSON.\n` +
                  `2. Clearly cover: main differences, the cheaper option (exact INR savings), the best value based strictly on available data, fit with customer's stated budget/preferences (if any), and a clear recommendation with reasons.\n` +
                  `3. NEVER invent prices, ratings (if verifiedCustomerRating is null, never mention star ratings), specifications, materials, or stock numbers. For any missing detail, explicitly write "${MISSING_COMPARISON_INFO_TEXT}".\n` +
                  `4. Do NOT draw a Markdown table (an interactive comparison table is already displayed directly below your reply). Keep the analysis concise and scannable with bullet points. Never print raw database IDs.`,
              },
              {
                role: 'user',
                content: `Compare these ${comparisonData.products.length} verified Shopcart products:\n${JSON.stringify(contextPayload, null, 2)}`,
              },
            ],
          });

          return res.json({
            success: true,
            mode: 'shopping',
            intent: 'shopping',
            engine: result.provider,
            provider: result.provider,
            model: result.model,
            fallbackUsed: result.fallbackUsed,
            reply: String(result.text || '').trim(),
            products: comparisonData.products,
            digitalProducts: [],
            comparisonData,
            memoryState: nextMemory,
          });
        } catch {
          // Fall through to honest rule-based comparison summary
        }
      }

      return res.json({
        success: true,
        mode: 'shopping',
        intent: 'shopping',
        engine: 'rule-based',
        provider: null,
        model: null,
        reply: buildRuleBasedComparisonReply(comparisonData, isMalayalam),
        products: comparisonData.products,
        digitalProducts: [],
        comparisonData,
        memoryState: nextMemory,
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Product comparison failed.',
      });
    }
  });

  // ---------------------------------------------------------------------------
  // PUBLIC: POST /api/ai/transcribe (Gemini Primary -> Groq Backup -> Optional OpenAI)
  // ---------------------------------------------------------------------------
  app.post('/api/ai/transcribe', async (req: Request, res: Response) => {
    let tempAudioBuffer: Buffer | null = null;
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
      const audioValidation = validateUploadedAudio(body.mimeType, body.audioBase64);
      if (audioValidation.ok === false) {
        return res.status(400).json({
          success: false,
          available: true,
          error: audioValidation.error,
        });
      }

      tempAudioBuffer = audioValidation.buffer;
      const safeLanguage = normalizeVoiceLanguage(body.language);

      try {
        const result = await runRoutedAiTranscribe({
          audioBuffer: tempAudioBuffer,
          mimeType: audioValidation.mimeType,
          fileName: audioValidation.fileName,
          language: safeLanguage,
        });
        tempAudioBuffer = null;

        return res.json({
          success: true,
          available: true,
          provider: result.provider,
          model: result.model,
          fallbackUsed: result.fallbackUsed,
          detectedLanguage: result.detectedLanguage,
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
      tempAudioBuffer = null;
      return res.status(500).json({
        success: false,
        available: false,
        error: err?.message || 'Voice transcription failed.',
      });
    } finally {
      tempAudioBuffer = null;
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

      const safeLanguage = normalizeVoiceLanguage(body.language);

      try {
        const result = await runRoutedAiSpeak({
          text,
          voice: typeof body.voice === 'string' ? body.voice : undefined,
          language: safeLanguage,
        });
        return res.json({
          success: true,
          available: true,
          provider: result.provider,
          model: result.model,
          fallbackUsed: result.fallbackUsed,
          detectedLanguage: result.detectedLanguage,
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
  // PUBLIC: POST /api/ai/image-search (Gemini Vision Primary -> Groq Vision Fallback -> Optional OpenAI Vision)
  // ---------------------------------------------------------------------------
  app.post('/api/ai/image-search', async (req: Request, res: Response) => {
    let tempBuffer: Buffer | null = null;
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

      const { contentType, base64Data, caption } = req.body || {};
      const cleanCaption = typeof caption === 'string' ? caption.trim().slice(0, 240) : '';
      const isMalayalam = hasMalayalamScript(cleanCaption);

      // Strict MIME, size (<= 5 MB), and binary magic-byte validation on the server
      const validation = validateUploadedImage(contentType, base64Data);
      if (validation.ok === false) {
        return res.status(400).json({
          success: false,
          available: true,
          error: validation.error,
          physicalProducts: [],
          digitalProducts: [],
        });
      }

      tempBuffer = validation.buffer;

      const db = supabaseAdmin || supabaseAnon;
      const [physicalProducts, digitalProducts] = await Promise.all([
        loadActivePhysicalProducts(db),
        loadActiveDigitalProducts(db),
      ]);

      try {
        const visionRes = await runRoutedAiVision({
          mimeType: validation.mimeType,
          imageBuffer: tempBuffer,
          systemPrompt: GEMINI_VISION_SYSTEM_PROMPT,
          userPrompt: buildVisionUserPrompt(cleanCaption),
        });

        // Explicitly discard temporary image buffer right after analysis (never persisted)
        tempBuffer = null;

        const analysis = parseVisionJsonResponse(visionRes.text);
        if (!analysis) {
          return res.json({
            success: false,
            available: false,
            engine: visionRes.provider,
            provider: visionRes.provider,
            model: visionRes.model,
            error:
              'Could not clearly identify a product from that image. Please try a clearer photo or search by text.',
            physicalProducts: [],
            digitalProducts: [],
          });
        }

        const matched = matchCatalogByVisualAnalysis(
          analysis,
          physicalProducts,
          digitalProducts,
          cleanCaption
        );

        const matchedRefs: HistoryProductRef[] = [
          ...matched.physical.map((p, idx) => ({
            id: p.id,
            type: 'physical' as const,
            name: p.name,
            position: idx + 1,
          })),
          ...matched.digital.map((d, idx) => ({
            id: d.id,
            type: 'digital' as const,
            name: d.title,
            position: matched.physical.length + idx + 1,
          })),
        ];

        const imageSearchContext: ImageSearchContext = {
          detectedItem: analysis.detectedItem,
          productType: analysis.productType,
          category: analysis.category,
          colors: analysis.colors,
          shape: analysis.shape,
          materials: analysis.materials,
          visibleFeatures: analysis.visibleFeatures,
          visualDescription: analysis.visualDescription,
          keywords: analysis.keywords,
          matchedProductIds: matchedRefs.map((r) => r.id),
        };

        const memoryState: ConversationMemoryState = {
          selectedProduct: matchedRefs.length === 1 ? matchedRefs[0] : null,
          lastProductList: matchedRefs,
          lastImageSearch: imageSearchContext,
        };

        const reply = buildImageSearchReply({
          analysis,
          physicalProducts: matched.physical,
          digitalProducts: matched.digital,
          isMalayalam,
        });

        const totalMatches = matched.physical.length + matched.digital.length;

        return res.json({
          success: true,
          available: true,
          engine: visionRes.provider,
          provider: visionRes.provider,
          model: visionRes.model,
          fallbackUsed: visionRes.fallbackUsed,
          reply,
          noMatchMessage: totalMatches === 0 ? NO_IMAGE_MATCH_EXACT_TEXT : undefined,
          detected: {
            item: analysis.detectedItem,
            productType: analysis.productType,
            category: analysis.category,
            colors: analysis.colors,
            shape: analysis.shape,
            materials: analysis.materials,
            visibleFeatures: analysis.visibleFeatures,
            visualDescription: analysis.visualDescription,
            keywords: analysis.keywords.slice(0, 8),
          },
          imageSearchContext,
          memoryState,
          physicalProducts: matched.physical,
          digitalProducts: matched.digital,
        });
      } catch (visionErr: any) {
        tempBuffer = null;
        return res.json({
          success: false,
          available: false,
          engine: 'unavailable',
          error:
            visionErr instanceof RoutedAiFailure
              ? visionErr.safeMessage
              : 'AI Image Search is temporarily unavailable. You can still search Shopcart products by typing below.',
          message:
            visionErr instanceof RoutedAiFailure
              ? visionErr.safeMessage
              : 'AI Image Search is temporarily unavailable. You can still search Shopcart products by typing below.',
          physicalProducts: [],
          digitalProducts: [],
        });
      }
    } catch (err: any) {
      tempBuffer = null;
      return res.status(500).json({
        success: false,
        available: false,
        error: err?.message || 'Image search failed.',
        physicalProducts: [],
        digitalProducts: [],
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
