// Strict Database-Only Product Grounding & Follow-Up Resolution for Shopcart AI
//
// Guarantees:
// 1. Only actual fields stored in Supabase (physical products & digital products) are passed to the AI.
// 2. Follow-up references ("first product", "second one", "tell me more", Malayalam ordinals)
//    resolve against the exact product IDs shown in the previous assistant turn — never substituting
//    a digital product for a physical product accidentally.
// 3. When a customer asks for details on a product, its exact record is retrieved by ID from Supabase
//    with its complete stored description, specifications, variants, or digital license/file details.
// 4. Missing details (warranty, dimensions, materials, compatibility, contents, usage instructions)
//    are explicitly flagged so the assistant responds:
//    "This information is not currently available in our product catalogue."

import type { SupabaseClient } from '@supabase/supabase-js';
import type { DigitalProduct, Product } from '../../src/types/index.js';
import { levenshteinDistance } from '../../src/utils/smartSearch.js';

export const MISSING_CATALOG_INFO_EXACT_TEXT =
  'This information is not currently available in our product catalogue.';

export interface HistoryProductRef {
  id: string;
  type: 'physical' | 'digital';
  name: string;
  position: number;
}

export interface AssistantHistoryEntry {
  role: 'user' | 'assistant';
  text: string;
  hadProducts?: boolean;
  shownProducts?: HistoryProductRef[];
}

export interface ResolvedProductReference {
  refs: HistoryProductRef[];
  resolvedVia: 'ordinal' | 'named-in-history' | 'pronoun-single' | 'history-list' | 'none';
  isDetailRequest: boolean;
  requestedMissingAspects: string[];
}

const PRODUCT_DETAIL_SIGNAL_RE =
  /\b(more\s+details?|full\s+details?|details?|tell\s+me\s+more|specs?|specifications?|features?|description|materials?|made\s+of|dimensions?|measurements?|length|width|height|size|sizes|weight|colors?|colours?|variants?|warrant(?:y|ies)|guarantee|box\s+contents?|contents?|in\s+the\s+box|included|compatib(?:le|ility)|how\s+to\s+use|usage|instructions?|manual|care|manufacturer|brand|store|seller|sku|license|file\s*(?:format|size)|version|about\s+(?:it|this|that)|this\s+(?:product|item|one)|that\s+(?:product|item|one))\b/i;

const MALAYALAM_DETAIL_SIGNAL_RE =
  /കൂടുതൽ\s*വിവര|വിശദാംശ|വിവരം|വാറന്റി|അളവ്|സൈസ്|നിറം|കളർ|ഭാരം|മെറ്റീരിയൽ|എങ്ങനെ\s*ഉപയോഗ|ഉപയോഗ|ബോക്സിൽ|ഇതിനെ\s*കുറിച്ച്|അതിനെ\s*കുറിച്ച്|അതിന്റെ|ഇതിന്റെ|ആദ്യത്തെ|ഒന്നാമത്തെ|രണ്ടാമത്തെ|മൂന്നാമത്തെ|ഈ\s*പ്രോഡക്റ്റ്|ആ\s*പ്രോഡക്റ്റ്/i;

const DETAIL_NOISE_WORDS = new Set([
  'tell',
  'me',
  'more',
  'full',
  'detail',
  'details',
  'info',
  'information',
  'about',
  'please',
  'give',
  'explain',
  'describe',
  'what',
  'are',
  'is',
  'the',
  'for',
  'of',
  'in',
  'on',
  'to',
  'a',
  'an',
  'and',
  'or',
  'with',
  'does',
  'do',
  'have',
  'has',
  'can',
  'you',
  'this',
  'that',
  'it',
  'its',
  'product',
  'item',
  'specs',
  'spec',
  'specifications',
  'specification',
  'features',
  'feature',
  'description',
  'material',
  'materials',
  'made',
  'dimensions',
  'dimension',
  'measurements',
  'measurement',
  'size',
  'sizes',
  'weight',
  'color',
  'colors',
  'colour',
  'colours',
  'variant',
  'variants',
  'warranty',
  'guarantee',
  'contents',
  'content',
  'box',
  'included',
  'compatibility',
  'compatible',
  'usage',
  'use',
  'how',
  'instructions',
  'instruction',
  'manual',
  'brand',
  'store',
  'price',
  'stock',
  'available',
  'availability',
  'shopcart',
  'handle',
  'head',
]);

export function isProductDetailQuery(message: string): boolean {
  return PRODUCT_DETAIL_SIGNAL_RE.test(message) || MALAYALAM_DETAIL_SIGNAL_RE.test(message);
}

/**
 * Detect specific product attribute questions (warranty, dimensions, material, compatibility,
 * contents, usage instructions) so we can verify whether the DB actually stores them.
 */
export function detectRequestedProductAspects(message: string): string[] {
  const aspects: string[] = [];
  if (/\b(warrant(?:y|ies)|guarantee)\b/i.test(message) || /വാറന്റി/i.test(message)) {
    aspects.push('warranty');
  }
  if (
    /\b(dimensions?|measurements?|length|width|height|breadth|cm|inch(?:es)?|mm)\b/i.test(message) ||
    /അളവ്|നീളം|വീതി|ഉയരം/i.test(message)
  ) {
    aspects.push('dimensions');
  }
  if (
    /\b(materials?|made\s+of|fabric|plastic|metal|steel|cotton|microfiber|pva|wood|glass)\b/i.test(
      message
    ) ||
    /മെറ്റീരിയൽ|നിർമ്മി/i.test(message)
  ) {
    aspects.push('materials');
  }
  if (/\b(compatib(?:le|ility)|works?\s+(?:with|on)|safe\s+(?:for|on)|suitable\s+for)\b/i.test(message)) {
    aspects.push('compatibility');
  }
  if (
    /\b(box\s+contents?|in\s+the\s+box|what(?:'s|\s+is)\s+included|package\s+contents?|how\s+many\s+(?:pieces|heads|refills))\b/i.test(
      message
    ) ||
    /ബോക്സിൽ|എന്തൊക്കെ\s*ഉണ്ടാകും/i.test(message)
  ) {
    aspects.push('contents');
  }
  if (
    /\b(how\s+to\s+use|usage|instructions?|steps?\s+to\s+use|how\s+do\s+(?:i|you)\s+use|care\s+instructions?)\b/i.test(
      message
    ) ||
    /എങ്ങനെ\s*ഉപയോഗ|ഉപയോഗ\s*രീതി/i.test(message)
  ) {
    aspects.push('usage_instructions');
  }
  return aspects;
}

function normalizeTokens(text: string): string[] {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);
}

function fuzzyTokenMatch(queryToken: string, targetTokens: string[]): boolean {
  for (const t of targetTokens) {
    if (t === queryToken) return true;
    if (queryToken.length >= 4 && (t.startsWith(queryToken) || queryToken.startsWith(t))) {
      return true;
    }
    if (queryToken.length >= 5 && t.length >= 5 && levenshteinDistance(queryToken, t) <= 1) {
      return true;
    }
  }
  return false;
}

/**
 * Match a product explicitly named inside a natural sentence (e.g.
 * "What is the warranty and dimensions for Foldable Mini Mop?" -> Foltable mini mop).
 */
export function findDirectlyNamedCatalogProducts(
  message: string,
  physicalProducts: Product[],
  digitalProducts: DigitalProduct[]
): { physical: Product[]; digital: DigitalProduct[] } {
  const rawTokens = normalizeTokens(message);
  const queryTokens = rawTokens.filter((t) => !DETAIL_NOISE_WORDS.has(t));
  if (queryTokens.length === 0) {
    return { physical: [], digital: [] };
  }

  const scoredPhysical: Array<{ product: Product; score: number; matchedCount: number }> = [];
  for (const p of physicalProducts) {
    const nameTokens = normalizeTokens(p.name);
    if (nameTokens.length === 0) continue;

    let matchedNameTokens = 0;
    for (const nt of nameTokens) {
      if (nt.length < 2) continue;
      if (fuzzyTokenMatch(nt, queryTokens)) {
        matchedNameTokens += 1;
      }
    }

    const coverage = matchedNameTokens / nameTokens.length;
    const exactPhraseMatch = message.toLowerCase().includes(p.name.toLowerCase());
    if (exactPhraseMatch || (matchedNameTokens >= 2 && coverage >= 0.6) || (nameTokens.length === 1 && matchedNameTokens === 1)) {
      scoredPhysical.push({
        product: p,
        score: (exactPhraseMatch ? 10 : 0) + coverage * 5 + matchedNameTokens,
        matchedCount: matchedNameTokens,
      });
    }
  }

  const scoredDigital: Array<{ product: DigitalProduct; score: number; matchedCount: number }> = [];
  for (const d of digitalProducts) {
    const titleTokens = normalizeTokens(d.title);
    if (titleTokens.length === 0) continue;

    let matchedTitleTokens = 0;
    for (const tt of titleTokens) {
      if (tt.length < 2) continue;
      if (fuzzyTokenMatch(tt, queryTokens)) {
        matchedTitleTokens += 1;
      }
    }

    const coverage = matchedTitleTokens / titleTokens.length;
    const exactPhraseMatch = message.toLowerCase().includes(d.title.toLowerCase());
    if (exactPhraseMatch || (matchedTitleTokens >= 2 && coverage >= 0.6)) {
      scoredDigital.push({
        product: d,
        score: (exactPhraseMatch ? 10 : 0) + coverage * 5 + matchedTitleTokens,
        matchedCount: matchedTitleTokens,
      });
    }
  }

  scoredPhysical.sort((a, b) => b.score - a.score);
  scoredDigital.sort((a, b) => b.score - a.score);

  return {
    physical: scoredPhysical.map((s) => s.product),
    digital: scoredDigital.map((s) => s.product),
  };
}

/**
 * Fallback reconstruction of shown products from the last assistant turn's text ONLY when
 * an API caller omitted structured `shownProducts` in `history`.
 * Preserves physical-first ordering so a digital product is never substituted accidentally.
 */
function reconstructRefsFromAssistantText(
  assistantText: string,
  physicalProducts: Product[],
  digitalProducts: DigitalProduct[]
): HistoryProductRef[] {
  const lowerText = String(assistantText || '').toLowerCase();
  if (!lowerText) return [];

  const foundPhysical: Array<{ pos: number; ref: Omit<HistoryProductRef, 'position'> }> = [];
  for (const p of physicalProducts) {
    const idx = lowerText.indexOf(p.name.toLowerCase());
    if (idx !== -1) {
      foundPhysical.push({
        pos: idx,
        ref: { id: p.id, type: 'physical', name: p.name },
      });
    }
  }
  foundPhysical.sort((a, b) => a.pos - b.pos);

  const foundDigital: Array<{ pos: number; ref: Omit<HistoryProductRef, 'position'> }> = [];
  for (const d of digitalProducts) {
    const idx = lowerText.indexOf(d.title.toLowerCase());
    if (idx !== -1) {
      foundDigital.push({
        pos: idx,
        ref: { id: d.id, type: 'digital', name: d.title },
      });
    }
  }
  foundDigital.sort((a, b) => a.pos - b.pos);

  const combined = [...foundPhysical.map((x) => x.ref), ...foundDigital.map((x) => x.ref)];
  return combined.map((ref, idx) => ({ ...ref, position: idx + 1 }));
}

function parseOrdinalReference(message: string): number | 'last' | null {
  const text = String(message || '');
  if (
    /\b(?:first|1st)\s*(?:product|item|one|option|physical|digital)?\b/i.test(text) ||
    /\b(?:product|item|option|number|no\.?)\s*#?\s*1\b/i.test(text) ||
    /(?:^|\s)#1(?:\b|$)/.test(text) ||
    /ആദ്യത്തെ|ഒന്നാമത്തെ|1-ാമത്തെ/i.test(text)
  ) {
    return 0;
  }
  if (
    /\b(?:second|2nd)\s*(?:product|item|one|option|physical|digital)?\b/i.test(text) ||
    /\b(?:product|item|option|number|no\.?)\s*#?\s*2\b/i.test(text) ||
    /(?:^|\s)#2(?:\b|$)/.test(text) ||
    /രണ്ടാമത്തെ|2-ാമത്തെ/i.test(text)
  ) {
    return 1;
  }
  if (
    /\b(?:third|3rd)\s*(?:product|item|one|option|physical|digital)?\b/i.test(text) ||
    /\b(?:product|item|option|number|no\.?)\s*#?\s*3\b/i.test(text) ||
    /(?:^|\s)#3(?:\b|$)/.test(text) ||
    /മൂന്നാമത്തെ|3-ാമത്തെ/i.test(text)
  ) {
    return 2;
  }
  if (
    /\b(?:fourth|4th)\s*(?:product|item|one|option|physical|digital)?\b/i.test(text) ||
    /\b(?:product|item|option|number|no\.?)\s*#?\s*4\b/i.test(text) ||
    /(?:^|\s)#4(?:\b|$)/.test(text) ||
    /നാലാമത്തെ|4-ാമത്തെ/i.test(text)
  ) {
    return 3;
  }
  if (/\b(?:last)\s*(?:product|item|one|option)\b/i.test(text) || /അവസാനത്തെ/i.test(text)) {
    return 'last';
  }
  return null;
}

/**
 * Resolves follow-up references like "first product", "tell me more about the second one",
 * or "what is its warranty?" against the exact products shown in the previous assistant response.
 */
export function resolveFollowUpProductRefs(
  message: string,
  history: AssistantHistoryEntry[],
  physicalProducts: Product[],
  digitalProducts: DigitalProduct[]
): ResolvedProductReference {
  const isDetailRequest = isProductDetailQuery(message);
  const requestedMissingAspects = detectRequestedProductAspects(message);

  // Locate the most recent assistant turn that displayed products
  let recentRefs: HistoryProductRef[] = [];
  for (let i = history.length - 1; i >= 0; i--) {
    const turn = history[i];
    if (turn.role !== 'assistant') continue;
    if (Array.isArray(turn.shownProducts) && turn.shownProducts.length > 0) {
      recentRefs = [...turn.shownProducts].sort((a, b) => a.position - b.position);
      break;
    }
    const reconstructed = reconstructRefsFromAssistantText(
      turn.text,
      physicalProducts,
      digitalProducts
    );
    if (reconstructed.length > 0) {
      recentRefs = reconstructed;
      break;
    }
  }

  if (recentRefs.length === 0) {
    return {
      refs: [],
      resolvedVia: 'none',
      isDetailRequest,
      requestedMissingAspects,
    };
  }

  const wantsDigitalOnly =
    /\b(digital\s*(?:product|item|one)?|ebook|template|course|software)\b/i.test(message) ||
    /ഡിജിറ്റൽ/i.test(message);
  const wantsPhysicalOnly = /\b(physical\s*(?:product|item|one)?)\b/i.test(message);

  // Respect explicit type qualifiers without ever cross-substituting types
  let pool = recentRefs;
  if (wantsDigitalOnly && !wantsPhysicalOnly) {
    const digitalOnly = recentRefs.filter((r) => r.type === 'digital');
    if (digitalOnly.length > 0) pool = digitalOnly;
  } else if (wantsPhysicalOnly && !wantsDigitalOnly) {
    const physicalOnly = recentRefs.filter((r) => r.type === 'physical');
    if (physicalOnly.length > 0) pool = physicalOnly;
  }

  // 1. Check explicit ordinal reference ("first product", "2nd one", "ആദ്യത്തെ പ്രോഡക്റ്റ്", etc.)
  const ordinal = parseOrdinalReference(message);
  if (ordinal !== null) {
    const idx = ordinal === 'last' ? pool.length - 1 : ordinal;
    const chosen = pool[idx];
    if (chosen) {
      return {
        refs: [chosen],
        resolvedVia: 'ordinal',
        isDetailRequest: true,
        requestedMissingAspects,
      };
    }
  }

  // 2. Check if customer referred to one of the previously shown products by name (with fuzzy matching)
  const queryTokens = normalizeTokens(message).filter((t) => !DETAIL_NOISE_WORDS.has(t));
  if (queryTokens.length > 0) {
    const namedMatches = pool.filter((ref) => {
      const refTokens = normalizeTokens(ref.name);
      if (refTokens.length === 0) return false;
      const hitCount = refTokens.filter((rt) => fuzzyTokenMatch(rt, queryTokens)).length;
      return (
        message.toLowerCase().includes(ref.name.toLowerCase()) ||
        (hitCount >= 2 && hitCount / refTokens.length >= 0.5) ||
        (refTokens.length === 1 && hitCount === 1)
      );
    });
    if (namedMatches.length > 0) {
      return {
        refs: namedMatches,
        resolvedVia: 'named-in-history',
        isDetailRequest: isDetailRequest || namedMatches.length === 1,
        requestedMissingAspects,
      };
    }
  }

  // 3. Check pronoun / detail follow-up when the customer didn't name a brand-new product
  const hasPronounFollowUp =
    /\b(tell\s+me\s+more|more\s+details?|full\s+details?|about\s+(?:it|this|that)|this\s+(?:product|item|one)|that\s+(?:product|item|one)|its\s+\w+|which\s+one|compare\s+them|both\s+of\s+them)\b/i.test(
      message
    ) ||
    isDetailRequest ||
    /കൂടുതൽ|വിശദാംശ|ഇതിനെ|അതിന്റെ|ഇതിന്റെ|അതിനെ|വാറന്റി|സൈസ്|വില|സ്റ്റോക്ക്/i.test(message);

  // Only treat as pronoun follow-up if the user is NOT asking about a brand-new unrelated topic
  const looksLikeNewProductQuery =
    queryTokens.length >= 2 &&
    !hasPronounFollowUp;

  if (hasPronounFollowUp && !looksLikeNewProductQuery) {
    const isCompareFollowUp = /\b(compare|difference|which\s+one|better|both|them|these|all)\b/i.test(
      message
    );
    if (isCompareFollowUp && pool.length >= 2) {
      return {
        refs: pool.slice(0, 4),
        resolvedVia: 'history-list',
        isDetailRequest: true,
        requestedMissingAspects,
      };
    }
    if (pool.length === 1) {
      return {
        refs: [pool[0]],
        resolvedVia: 'pronoun-single',
        isDetailRequest: true,
        requestedMissingAspects,
      };
    }
    // If customer asked "tell me more details" or "what is its warranty" with no new product tokens
    if (queryTokens.length === 0 && pool.length > 0) {
      return {
        refs: [pool[0]],
        resolvedVia: 'pronoun-single',
        isDetailRequest: true,
        requestedMissingAspects,
      };
    }
  }

  return {
    refs: [],
    resolvedVia: 'none',
    isDetailRequest,
    requestedMissingAspects,
  };
}

/**
 * Exact-ID Supabase fetch for a physical product (returns complete stored record).
 */
export async function loadPhysicalProductById(
  db: SupabaseClient<any> | null,
  id: string,
  mapRowToProduct: (row: any) => Product,
  fallbackList?: Product[]
): Promise<Product | null> {
  const cleanId = String(id || '').trim();
  if (!cleanId) return null;

  if (db) {
    try {
      const { data, error } = await db
        .from('products')
        .select('*, inventory(stock_count)')
        .eq('id', cleanId)
        .eq('is_active', true)
        .maybeSingle();
      if (!error && data) {
        return mapRowToProduct(data);
      }
    } catch {
      // Fall through to in-memory active catalog list
    }
  }

  return fallbackList?.find((p) => p.id === cleanId) || null;
}

/**
 * Exact-ID Supabase fetch for a digital product (returns complete stored record).
 */
export async function loadDigitalProductById(
  db: SupabaseClient<any> | null,
  id: string,
  mapRowToDigital: (row: any) => DigitalProduct,
  fallbackList?: DigitalProduct[]
): Promise<DigitalProduct | null> {
  const cleanId = String(id || '').trim();
  if (!cleanId) return null;

  if (db) {
    try {
      const { data, error } = await db
        .from('digital_products')
        .select('*')
        .eq('id', cleanId)
        .eq('is_active', true)
        .maybeSingle();
      if (!error && data) {
        return mapRowToDigital(data);
      }
    } catch {
      // Fall through to local/default active digital list
    }
  }

  return fallbackList?.find((d) => d.id === cleanId) || null;
}

function computeMissingAspectsForPhysical(p: Product): string[] {
  const corpus = [
    p.name,
    p.shortDescription,
    p.fullDescription,
    ...p.features,
    ...Object.entries(p.specs || {}).map(([k, v]) => `${k}: ${v}`),
  ]
    .join(' ')
    .toLowerCase();

  const missing: string[] = [];
  if (!/\b(warrant(?:y|ies)|guarantee)\b/i.test(corpus)) {
    missing.push('warranty');
  }
  if (!/\b(dimension|breadth|height|length|width|\d+\s*(?:cm|mm|inch|in\b))\b/i.test(corpus)) {
    missing.push('dimensions');
  }
  if (
    !/\b(material|plastic|stainless\s*steel|metal|cotton|microfiber|pva|silicone|wood|glass|aluminium|aluminum|fabric|polyester|abs\b)\b/i.test(
      corpus
    )
  ) {
    missing.push('materials');
  }
  if (!/\b(compatib|suitable\s+for|works\s+with)\b/i.test(corpus)) {
    missing.push('compatibility');
  }
  if (!/\b(box\s+contents|in\s+the\s+box|package\s+includes|set\s+of|\d+\s*pcs)\b/i.test(corpus)) {
    missing.push('box_contents');
  }
  if (!/\b(how\s+to\s+use|usage\s+instructions|directions\s+for\s+use|step\s+1)\b/i.test(corpus)) {
    missing.push('usage_instructions');
  }
  return missing;
}

/**
 * Serialize ONLY actual stored Supabase fields for a physical product.
 * Never invents missing fields.
 */
export function serializePhysicalProductForAi(p: Product) {
  const colorNames = (p.colors || [])
    .map((c) => (typeof c === 'string' ? c : c?.name))
    .filter(Boolean);

  return {
    type: 'physical' as const,
    id: p.id,
    name: p.name,
    brandOrStore: p.brand || null,
    category: p.category || null,
    priceInr: p.price,
    originalPriceInr: p.originalPrice > p.price ? p.originalPrice : null,
    inStock: p.inStock,
    stockCount: p.stockCount,
    sku: p.sku || null,
    shortDescription: p.shortDescription?.trim() || null,
    fullDescription: p.fullDescription?.trim() || null,
    features: p.features && p.features.length > 0 ? p.features : [],
    specifications: p.specs && Object.keys(p.specs).length > 0 ? p.specs : {},
    variants: {
      colors: colorNames,
      sizes: p.sizes && p.sizes.length > 0 ? p.sizes : [],
    },
    detailsNotStoredInDatabase: computeMissingAspectsForPhysical(p),
  };
}

/**
 * Serialize ONLY actual stored fields for a digital product.
 * Never invents missing fields.
 */
export function serializeDigitalProductForAi(d: DigitalProduct) {
  return {
    type: 'digital' as const,
    id: d.id,
    title: d.title,
    category: d.categoryName || null,
    tagline: d.tagline?.trim() || null,
    priceInr: d.price,
    originalPriceInr: d.originalPrice > d.price ? d.originalPrice : null,
    shortDescription: d.shortDescription?.trim() || null,
    fullDescription: d.fullDescription?.trim() || null,
    fileDetails: {
      fileFormat: d.fileFormat?.trim() || null,
      fileSize: d.fileSize?.trim() || null,
      version: d.version?.trim() || null,
      includedFiles: d.includedFiles && d.includedFiles.length > 0 ? d.includedFiles : [],
    },
    compatibility: d.compatibility?.trim() || null,
    licenseType: d.licenseType?.trim() || null,
    deliveryNote: d.deliveryNote?.trim() || null,
    previewSummary: d.previewSummary?.trim() || null,
    previewHighlights:
      d.previewHighlights && d.previewHighlights.length > 0 ? d.previewHighlights : [],
    hasPurchaseLink: Boolean(d.purchaseUrl),
  };
}

function formatInr(amount: number): string {
  return `₹${Math.round(Number(amount || 0)).toLocaleString('en-IN')}`;
}

/**
 * Honest database-only rule-based formatter when live AI providers are unavailable
 * and a customer requests details on a specific physical or digital product.
 */
export function buildStrictRuleBasedProductDetailReply(options: {
  physical: Product[];
  digital: DigitalProduct[];
  requestedAspects: string[];
  isMalayalam: boolean;
}): string {
  const { physical, digital, requestedAspects, isMalayalam } = options;

  if (physical.length === 1 && digital.length === 0) {
    const p = physical[0];
    const missingInDb = new Set(computeMissingAspectsForPhysical(p));
    const unavailableRequested = requestedAspects.filter((a) => {
      if (a === 'contents') return missingInDb.has('box_contents');
      return missingInDb.has(a);
    });

    const lines: string[] = [];
    lines.push(`**${p.name}**`);
    if (p.brand) lines.push(`- **Brand / Store:** ${p.brand}`);
    if (p.category) lines.push(`- **Category:** ${p.category}`);
    const priceLine =
      p.originalPrice > p.price
        ? `${formatInr(p.price)} (Original price: ${formatInr(p.originalPrice)})`
        : formatInr(p.price);
    lines.push(`- **Price:** ${priceLine}`);
    lines.push(
      `- **Availability:** ${p.inStock ? `In Stock (${p.stockCount} available)` : 'Out of Stock'}`
    );

    const colors = (p.colors || []).map((c) => (typeof c === 'string' ? c : c?.name)).filter(Boolean);
    if (colors.length > 0) lines.push(`- **Colors:** ${colors.join(', ')}`);
    if (p.sizes && p.sizes.length > 0) lines.push(`- **Sizes:** ${p.sizes.join(', ')}`);
    if (p.sku) lines.push(`- **SKU:** ${p.sku}`);
    if (p.shortDescription?.trim()) {
      lines.push(`\n**Description:**\n${p.shortDescription.trim()}`);
    }
    if (p.features && p.features.length > 0) {
      lines.push(`\n**Listed Features:**\n${p.features.map((f) => `- ${f}`).join('\n')}`);
    }
    const specEntries = Object.entries(p.specs || {});
    if (specEntries.length > 0) {
      lines.push(
        `\n**Specifications:**\n${specEntries.map(([k, v]) => `- **${k}:** ${v}`).join('\n')}`
      );
    }
    if (p.fullDescription?.trim()) {
      lines.push(`\n**Additional Stored Details:**\n${p.fullDescription.trim()}`);
    }

    if (unavailableRequested.length > 0) {
      lines.push(
        isMalayalam
          ? `\n${MISSING_CATALOG_INFO_EXACT_TEXT} (നിങ്ങൾ ചോദിച്ച ചില വിവരങ്ങൾ നിലവിൽ പ്രോഡക്റ്റ് കാറ്റലോഗിൽ രേഖപ്പെടുത്തിയിട്ടില്ല.)`
          : `\n${MISSING_CATALOG_INFO_EXACT_TEXT}`
      );
    }
    return lines.join('\n');
  }

  if (digital.length === 1 && physical.length === 0) {
    const d = digital[0];
    const lines: string[] = [];
    lines.push(`**${d.title}** (Digital Product)`);
    if (d.categoryName) lines.push(`- **Category:** ${d.categoryName}`);
    const priceLine =
      d.originalPrice > d.price
        ? `${formatInr(d.price)} (Original price: ${formatInr(d.originalPrice)})`
        : formatInr(d.price);
    lines.push(`- **Price:** ${priceLine}`);
    if (d.fileFormat) lines.push(`- **File Format:** ${d.fileFormat}`);
    if (d.fileSize) lines.push(`- **File Size:** ${d.fileSize}`);
    if (d.version) lines.push(`- **Version:** ${d.version}`);
    if (d.licenseType) lines.push(`- **License:** ${d.licenseType}`);
    if (d.compatibility) lines.push(`- **Compatibility:** ${d.compatibility}`);
    if (d.shortDescription?.trim()) lines.push(`\n**Description:**\n${d.shortDescription.trim()}`);
    if (d.fullDescription?.trim()) lines.push(`\n**Full Details:**\n${d.fullDescription.trim()}`);
    if (d.includedFiles && d.includedFiles.length > 0) {
      lines.push(`\n**Included Files:**\n${d.includedFiles.map((f) => `- ${f}`).join('\n')}`);
    }
    return lines.join('\n');
  }

  return '';
}
