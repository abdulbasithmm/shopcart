// Smart Product Recommendation Engine for Shopcart AI
//
// Strictly grounded in real, active Supabase catalog records.
// Never invents products, prices, ratings (reviewsCount === 0), stock, or specifications.
// Extracts and remembers customer preferences (budget, category, shopping needs)
// across English, Malayalam, and mixed Malayalam-English (Manglish) conversations.

import type { DigitalProduct, Product } from '../../src/types/index.js';
import {
  parseNaturalLanguageQuery,
  runSmartCatalogSearch,
  type ParsedSearchIntent,
  type SmartSearchResult,
} from '../../src/utils/smartSearch.js';
import type { AssistantHistoryEntry, ConversationMemoryState } from './productGrounding.js';

export interface ShoppingPreferenceMemory {
  maxBudget?: number | null;
  minBudget?: number | null;
  preferredCategory?: string | null;
  shoppingNeeds?: string[];
  prioritizeBudget?: boolean;
  prioritizeBestValue?: boolean;
  preferDigital?: boolean;
}

export type RecommendationAlternativeReason =
  | 'over_budget'
  | 'out_of_stock'
  | 'category_unavailable'
  | 'cheaper_followup'
  | 'no_cheaper_exists'
  | null;

export interface RecommendationSignals {
  isRecommendationRequest: boolean;
  isBestForMeRequest: boolean;
  wantsCheaper: boolean;
  wantsAlternatives: boolean;
  currentTurnBudgetMax?: number;
  currentTurnBudgetMin?: number;
  currentTurnCategory?: string;
  currentTurnNeeds: string[];
}

export interface SmartRecommendationPlan {
  applied: boolean;
  exactMatchesFound: boolean;
  physical: Product[];
  digital: DigitalProduct[];
  alternativeReason: RecommendationAlternativeReason;
  recommendationNote: string | null;
  reasonsByProductId: Record<string, string>;
  updatedPreferences: ShoppingPreferenceMemory;
  signals: RecommendationSignals;
}

const MAX_BUDGET_CAP = 10_000_000;

const SHOPPING_NEED_RULES: Array<{ need: string; pattern: RegExp }> = [
  {
    need: 'cleaning',
    pattern:
      /\b(clean|cleaning|mop|sponge|wipe|wash|floor|table|small\s+spaces?|wet|dry|squeeze)\b|ക്ലീനിംഗ്|വൃത്തിയാക്ക|തുടക്ക|മോപ്പ്|മോപ്/i,
  },
  {
    need: 'storage',
    pattern:
      /\b(storage|store|jar|jars|container|containers|organize|organizer|spice|masala|pantry|box|boxes|airtight)\b|സ്റ്റോറേജ്|ജാർ|കണ്ടെയ്നർ|പാത്രം|സൂക്ഷിക്ക/i,
  },
  {
    need: 'kitchen',
    pattern: /\b(kitchen|cooking|cookware|adukkala|kichen)\b|കിച്ചൻ|കിച്ചൺ|അടുക്കള/i,
  },
  {
    need: 'home',
    pattern: /\b(home|house|household|room|daily\s+use|veedu)\b|വീട്|വീട്ടിലെ|ഹോം/i,
  },
  {
    need: 'gift',
    pattern: /\b(gift|gifting|present|birthday|wedding|anniversary)\b|സമ്മാനം|ഗിഫ്റ്റ്/i,
  },
  {
    need: 'budget',
    pattern:
      /\b(cheap|cheaper|budget|affordable|low\s+price|economical|value\s+for\s+money|kuranja\s+vila|vila\s+kuranja)\b|വില\s*കുറഞ്ഞ|കുറഞ്ഞ\s*വില|ബജറ്റ്/i,
  },
  {
    need: 'digital',
    pattern: /\b(digital|ebook|template|course|software|download|pdf)\b|ഡിജിറ്റൽ|ഇബുക്ക്|ടെംപ്ലേറ്റ്/i,
  },
];

function sanitizeCleanString(value: unknown, maxLen: number): string {
  return String(value ?? '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .trim()
    .slice(0, maxLen);
}

/**
 * Strictly validate and sanitize untrusted client-provided shopping preference memory.
 */
export function sanitizeShoppingPreferenceMemory(raw: unknown): ShoppingPreferenceMemory | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;

  const parseBoundedNum = (val: unknown): number | null => {
    if (val === null || val === undefined || val === '') return null;
    const n = Number(val);
    if (!Number.isFinite(n) || n <= 0 || n > MAX_BUDGET_CAP) return null;
    return Math.round(n);
  };

  const maxBudget = parseBoundedNum(obj.maxBudget);
  const minBudget = parseBoundedNum(obj.minBudget);
  const allowedNeeds = new Set(SHOPPING_NEED_RULES.map((r) => r.need));
  const preferredCategory =
    sanitizeCleanString(obj.preferredCategory, 64).replace(/[<>`"'\\{}[\]]/g, '').trim() || null;
  const shoppingNeeds = Array.isArray(obj.shoppingNeeds)
    ? Array.from(
        new Set(
          obj.shoppingNeeds
            .map((item) => sanitizeCleanString(item, 32).toLowerCase())
            .filter((item) => allowedNeeds.has(item))
        )
      ).slice(0, 8)
    : [];

  const cleaned: ShoppingPreferenceMemory = {
    maxBudget,
    minBudget: minBudget !== null && (maxBudget === null || minBudget <= maxBudget) ? minBudget : null,
    preferredCategory,
    shoppingNeeds,
    prioritizeBudget: Boolean(obj.prioritizeBudget),
    prioritizeBestValue: Boolean(obj.prioritizeBestValue),
    preferDigital: Boolean(obj.preferDigital),
  };

  const hasAny =
    cleaned.maxBudget !== null ||
    cleaned.minBudget !== null ||
    Boolean(cleaned.preferredCategory) ||
    (cleaned.shoppingNeeds && cleaned.shoppingNeeds.length > 0) ||
    cleaned.prioritizeBudget ||
    cleaned.prioritizeBestValue ||
    cleaned.preferDigital;

  return hasAny ? cleaned : null;
}

export function detectRecommendationSignals(
  message: string,
  parsedIntent?: ParsedSearchIntent
): RecommendationSignals {
  const text = String(message || '').trim();
  const lower = text.toLowerCase();
  const intent = parsedIntent || parseNaturalLanguageQuery(text);

  const isBestForMeRequest =
    /\b(which\s+(?:one|product|item)\s+(?:is\s+)?(?:best|better|good|right|suitable)\s*(?:for\s+me)?|what(?:'s|\s+is)\s+best\s+for\s+me|which\s+should\s+i\s+(?:buy|choose|pick|get|order)|help\s+me\s+(?:choose|pick|decide)|recommend\s+the\s+best\s+one)\b/i.test(
      lower
    ) ||
    /ഏതാണ്\s*(?:എനിക്ക്\s*)?(?:ഏറ്റവും\s*)?(?:നല്ലത്|ബെസ്റ്റ്|അനുയോജ്യം)|ഏത്\s*വാങ്ങണം|ഏതാണ്\s*മികച്ചത്/i.test(
      text
    ) ||
    /\b(ethanu|ethaanu|ethu)\s+(?:enikku\s+)?(?:ettavum\s+)?(?:nallathu|best|vaangendathu|vangam)\b/i.test(
      lower
    );

  const wantsCheaper =
    /\b(cheaper|less\s+expensive|lower\s+price|more\s+affordable|budget\s+(?:option|options|alternative|alternatives|friendly)|low\s+price)\b/i.test(
      lower
    ) ||
    /വില\s*കുറഞ്ഞ|കുറഞ്ഞ\s*വില|കുറവ്\s*വില/i.test(text) ||
    /\b(vila\s*kuranja|kuranja\s*vila|cheaper\s*(?:alternatives?|options?|undo))\b/i.test(lower);

  const wantsAlternatives =
    wantsCheaper ||
    /\b(alternatives?|similar\s+(?:products?|items?|options?|ones?)|other\s+(?:options?|products?|items?)|something\s+(?:else|cheaper|similar))\b/i.test(
      lower
    ) ||
    /ഇതുപോലെയുള്ള|സാമ്യമുള്ള|മറ്റ്\s*ഓപ്ഷ|വേറെ\s*(?:ഓപ്ഷ|പ്രോഡക്റ്റ്)/i.test(text) ||
    /\b(vere\s*(?:options?|products?)|ithupole)\b/i.test(lower);

  const isRecommendationRequest =
    isBestForMeRequest ||
    wantsAlternatives ||
    /\b(suggest|recommend|recommendations?|best\s+(?:products?|items?|options?|picks?|deals?)|good\s+(?:products?|items?)|what\s+(?:should|can)\s+i\s+buy|looking\s+for\s+(?:a|some|good|best)?|need\s+(?:a|some)\s+(?:good|best)?|show\s+(?:me\s+)?(?:some\s+|good\s+|best\s+|budget\s+|cheaper\s+)?(?:products?|items?|options?|alternatives?))\b/i.test(
      lower
    ) ||
    /സജസ്റ്റ്|നിർദ്ദേശിക്ക|നല്ല\s*(?:പ്രോഡക്റ്റ്|ഉൽപ്പന്ന)|വാങ്ങാൻ\s*നല്ല|എന്താണ്\s*നല്ലത്|ഏതാണ്\s*നല്ലത്/i.test(
      text
    ) ||
    /\b(nalla\s+\w+\s*(?:products?|items?)?\s*(?:suggest|parayamo|kanikko|undo)|suggest\s+cheyyamo|recommend\s+cheyyamo|products?\s+suggest\s+cheyyamo)\b/i.test(
      lower
    );

  const currentTurnNeeds: string[] = [];
  for (const rule of SHOPPING_NEED_RULES) {
    if (rule.pattern.test(text)) {
      currentTurnNeeds.push(rule.need);
    }
  }

  return {
    isRecommendationRequest,
    isBestForMeRequest,
    wantsCheaper,
    wantsAlternatives,
    currentTurnBudgetMax: intent.maxPrice,
    currentTurnBudgetMin: intent.minPrice,
    currentTurnCategory: intent.categoryHint,
    currentTurnNeeds,
  };
}

/**
 * Extract customer preferences from the current turn + recent user history and merge with
 * existing structured session preference memory.
 */
export function extractAndMergePreferences(
  message: string,
  history: AssistantHistoryEntry[],
  existingPrefs?: ShoppingPreferenceMemory | null,
  availableCategories?: string[]
): { preferences: ShoppingPreferenceMemory; signals: RecommendationSignals } {
  const merged: ShoppingPreferenceMemory = {
    maxBudget: existingPrefs?.maxBudget ?? null,
    minBudget: existingPrefs?.minBudget ?? null,
    preferredCategory: existingPrefs?.preferredCategory ?? null,
    shoppingNeeds: [...(existingPrefs?.shoppingNeeds || [])],
    prioritizeBudget: Boolean(existingPrefs?.prioritizeBudget),
    prioritizeBestValue: Boolean(existingPrefs?.prioritizeBestValue),
    preferDigital: Boolean(existingPrefs?.preferDigital),
  };

  // Backfill from recent user history if client did not supply structured preferences yet
  if (!existingPrefs && history.length > 0) {
    const recentUserTurns = history.filter((h) => h.role === 'user').slice(-6);
    for (const turn of recentUserTurns) {
      const turnParsed = parseNaturalLanguageQuery(turn.text);
      const turnSignals = detectRecommendationSignals(turn.text, turnParsed);
      if (turnParsed.maxPrice !== undefined) merged.maxBudget = turnParsed.maxPrice;
      if (turnParsed.minPrice !== undefined) merged.minBudget = turnParsed.minPrice;
      if (turnParsed.categoryHint) merged.preferredCategory = turnParsed.categoryHint;
      if (turnParsed.preferBudget || turnSignals.wantsCheaper) merged.prioritizeBudget = true;
      if (turnParsed.preferOffers || turnParsed.preferBestRated) merged.prioritizeBestValue = true;
      if (turnParsed.preferDigital) merged.preferDigital = true;
      for (const need of turnSignals.currentTurnNeeds) {
        if (!merged.shoppingNeeds!.includes(need)) {
          merged.shoppingNeeds!.push(need);
        }
      }
    }
  }

  const currentParsed = parseNaturalLanguageQuery(message);
  const signals = detectRecommendationSignals(message, currentParsed);

  if (currentParsed.maxPrice !== undefined) {
    merged.maxBudget = currentParsed.maxPrice;
  }
  if (currentParsed.minPrice !== undefined) {
    merged.minBudget = currentParsed.minPrice;
  }

  // Match against actual live catalog categories if explicitly named in message
  const lowerMsg = message.toLowerCase();
  const matchedLiveCat = (availableCategories || []).find(
    (c) => c && lowerMsg.includes(c.toLowerCase())
  );
  if (matchedLiveCat) {
    merged.preferredCategory = matchedLiveCat;
  } else if (currentParsed.categoryHint) {
    merged.preferredCategory = currentParsed.categoryHint;
  }

  if (currentParsed.preferBudget || signals.wantsCheaper) {
    merged.prioritizeBudget = true;
  }
  if (currentParsed.preferOffers || currentParsed.preferBestRated || signals.isBestForMeRequest) {
    merged.prioritizeBestValue = true;
  }
  if (currentParsed.preferDigital) {
    merged.preferDigital = true;
  }

  for (const need of signals.currentTurnNeeds) {
    if (!merged.shoppingNeeds!.includes(need)) {
      merged.shoppingNeeds!.push(need);
    }
  }
  merged.shoppingNeeds = merged.shoppingNeeds!.slice(-8);

  return { preferences: merged, signals };
}

function formatInr(amount: number): string {
  return `₹${Math.round(Number(amount || 0)).toLocaleString('en-IN')}`;
}

function buildProductCorpus(p: Product): string {
  return [
    p.name,
    p.brand,
    p.category,
    p.shortDescription,
    p.fullDescription,
    ...(p.tags || []),
    ...(p.features || []),
    ...Object.entries(p.specs || {}).map(([k, v]) => `${k} ${v}`),
  ]
    .join(' ')
    .toLowerCase();
}

function scoreProductForPreferences(
  p: Product,
  prefs: ShoppingPreferenceMemory,
  queryIntent: ParsedSearchIntent
): { score: number; matchedNeeds: string[]; matchedCategory: boolean; withinBudget: boolean } {
  const corpus = buildProductCorpus(p);
  const catLower = String(p.category || '').toLowerCase();
  let score = 0;

  if (p.inStock) score += 20;
  else score -= 35;

  const activeMax = queryIntent.maxPrice ?? prefs.maxBudget ?? null;
  const activeMin = queryIntent.minPrice ?? prefs.minBudget ?? null;
  const withinBudget =
    (activeMax === null || p.price <= activeMax) && (activeMin === null || p.price >= activeMin);

  if (withinBudget && activeMax !== null) {
    score += 18;
  }

  const targetCat = (queryIntent.categoryHint || prefs.preferredCategory || '').toLowerCase();
  const matchedCategory = Boolean(
    targetCat &&
      (catLower.includes(targetCat) ||
        targetCat.includes(catLower) ||
        targetCat.split(/[&\s]+/).some((w) => w.length >= 4 && catLower.includes(w)))
  );
  if (matchedCategory) {
    score += 16;
  }

  const matchedNeeds: string[] = [];
  for (const need of prefs.shoppingNeeds || []) {
    if (need === 'budget' || need === 'digital') continue;
    const rule = SHOPPING_NEED_RULES.find((r) => r.need === need);
    if (rule && rule.pattern.test(corpus)) {
      matchedNeeds.push(need);
      score += 14;
    } else if (corpus.includes(need)) {
      matchedNeeds.push(need);
      score += 10;
    }
  }

  for (const kw of queryIntent.cleanedKeywords) {
    if (corpus.includes(kw)) score += 9;
  }

  if (p.originalPrice > p.price) {
    const savingsRatio = (p.originalPrice - p.price) / p.originalPrice;
    score += prefs.prioritizeBestValue ? Math.round(savingsRatio * 15) : Math.round(savingsRatio * 6);
  }
  if (p.isBestSeller) score += 6;
  if (p.isFeatured) score += 4;
  if (p.reviewsCount > 0 && p.rating > 0) {
    score += Math.round(p.rating * 2);
  }

  // Slight preference for lower price when budget-focused
  if (prefs.prioritizeBudget) {
    score += Math.max(0, 10 - Math.floor(p.price / 200));
  }

  return { score, matchedNeeds, matchedCategory, withinBudget };
}

function buildFactualReasonForProduct(
  p: Product,
  options: {
    maxBudget?: number | null;
    isAlternative?: boolean;
    alternativeReason?: RecommendationAlternativeReason;
    isTopPick?: boolean;
    matchedNeeds?: string[];
  }
): string {
  const parts: string[] = [];

  if (options.isAlternative && options.alternativeReason === 'over_budget') {
    parts.push('Closest available price');
  } else if (options.isAlternative && options.alternativeReason === 'cheaper_followup') {
    parts.push('Lower-priced option');
  } else if (options.isAlternative && options.alternativeReason === 'category_unavailable') {
    parts.push('Available in Shopcart');
  } else if (options.isTopPick) {
    parts.push('Top match for your needs');
  }

  if (!options.isAlternative && options.maxBudget && p.price <= options.maxBudget) {
    parts.push(`Within ${formatInr(options.maxBudget)} budget`);
  }

  if (options.matchedNeeds && options.matchedNeeds.length > 0) {
    const label = options.matchedNeeds[0];
    if (label === 'cleaning') parts.push('For cleaning');
    else if (label === 'storage') parts.push('For storage');
  }

  if (p.originalPrice > p.price) {
    parts.push(`Save ${formatInr(p.originalPrice - p.price)}`);
  }

  if (p.isBestSeller && parts.length < 3) {
    parts.push('Bestseller');
  }

  return parts.slice(0, 2).join(' · ');
}

/**
 * Compute grounded Smart Product Recommendations from real active Supabase products.
 * Handles budget queries, category/need suggestions, "which one is best for me?" follow-ups,
 * out-of-budget closest alternatives, out-of-stock alternatives, and unavailable-category alternatives.
 */
export function computeSmartRecommendations(params: {
  message: string;
  physicalProducts: Product[];
  digitalProducts: DigitalProduct[];
  memory: ConversationMemoryState;
  preferences: ShoppingPreferenceMemory;
  signals: RecommendationSignals;
  searchRes: SmartSearchResult;
}): SmartRecommendationPlan {
  const { message, physicalProducts, digitalProducts, memory, preferences, signals, searchRes } =
    params;

  const activePhysical = physicalProducts.filter((p) => p.isActive !== false);
  const activeDigital = digitalProducts.filter((d) => d.isActive !== false);
  const inStockPhysical = activePhysical.filter((p) => p.inStock);

  const reasonsByProductId: Record<string, string> = {};
  const currentMaxBudget = signals.currentTurnBudgetMax ?? null;
  const effectiveMaxBudget = currentMaxBudget ?? preferences.maxBudget ?? null;

  // ---------------------------------------------------------------------------
  // CASE 1: "Which one is best for me?" / Decision follow-up on shown products or remembered prefs
  // ---------------------------------------------------------------------------
  if (signals.isBestForMeRequest) {
    const rememberedIds = new Set<string>([
      ...(memory.selectedProduct ? [memory.selectedProduct.id] : []),
      ...memory.lastProductList.map((r) => r.id),
    ]);

    const poolPhysical =
      rememberedIds.size > 0
        ? activePhysical.filter((p) => rememberedIds.has(p.id))
        : inStockPhysical;
    const poolDigital =
      rememberedIds.size > 0
        ? activeDigital.filter((d) => rememberedIds.has(d.id))
        : activeDigital;

    const candidatePhysical = poolPhysical.length > 0 ? poolPhysical : inStockPhysical;
    const ranked = candidatePhysical
      .map((p) => ({
        product: p,
        evalRes: scoreProductForPreferences(p, preferences, searchRes.intent),
      }))
      .sort((a, b) => {
        if (b.evalRes.score !== a.evalRes.score) return b.evalRes.score - a.evalRes.score;
        return a.product.price - b.product.price;
      });

    const chosenPhysical = ranked.slice(0, 4).map((r) => r.product);
    const chosenDigital = poolDigital.slice(0, 2);

    ranked.slice(0, 4).forEach((entry, idx) => {
      const reason = buildFactualReasonForProduct(entry.product, {
        maxBudget: effectiveMaxBudget,
        isTopPick: idx === 0 && (preferences.shoppingNeeds?.length || 0) > 0,
        matchedNeeds: entry.evalRes.matchedNeeds,
      });
      if (reason) reasonsByProductId[entry.product.id] = reason;
    });

    const prefParts: string[] = [];
    if (preferences.maxBudget) prefParts.push(`budget up to ${formatInr(preferences.maxBudget)}`);
    if (preferences.preferredCategory) prefParts.push(`category: ${preferences.preferredCategory}`);
    if (preferences.shoppingNeeds && preferences.shoppingNeeds.length > 0) {
      prefParts.push(`needs: ${preferences.shoppingNeeds.join(', ')}`);
    }

    const prefSummary =
      prefParts.length > 0
        ? `Remembered customer preferences: ${prefParts.join(' | ')}.`
        : 'Customer has not yet specified a narrow use-case; clearly compare the actual stored purposes, exact prices, discounts, and stock availability of each product so the customer can pick the right one for their need, and offer to narrow it down if they share their preference.';

    return {
      applied: chosenPhysical.length > 0 || chosenDigital.length > 0,
      exactMatchesFound: chosenPhysical.length > 0 || chosenDigital.length > 0,
      physical: chosenPhysical,
      digital: chosenDigital,
      alternativeReason: null,
      recommendationNote:
        `BEST-FOR-ME DECISION MODE: Recommend from ONLY the exact active products provided. ${prefSummary} Compare ONLY real stored fields (purpose from shortDescription, exact price/discount, stock). NEVER invent ratings when reviewsCount is 0.`,
      reasonsByProductId,
      updatedPreferences: preferences,
      signals,
    };
  }

  // ---------------------------------------------------------------------------
  // CASE 2: Explicit Budget or Category or Need Recommendation Query
  // ---------------------------------------------------------------------------
  const hasDirectMatches = searchRes.physical.length > 0 || searchRes.digital.length > 0;

  // Check if direct matches exist, and whether ALL direct matches are out of stock
  if (hasDirectMatches && searchRes.physical.length > 0) {
    const inStockMatches = searchRes.physical.filter((p) => p.inStock);
    if (inStockMatches.length === 0 && inStockPhysical.length > 0) {
      // Requested item is out of stock -> show the item's status + recommend real in-stock alternatives!
      const alternatives = inStockPhysical
        .filter((p) => !searchRes.physical.some((m) => m.id === p.id))
        .map((p) => ({
          product: p,
          evalRes: scoreProductForPreferences(p, preferences, searchRes.intent),
        }))
        .sort((a, b) => b.evalRes.score - a.evalRes.score)
        .slice(0, 3);

      const combined = [...searchRes.physical.slice(0, 1), ...alternatives.map((a) => a.product)];
      alternatives.forEach((a) => {
        reasonsByProductId[a.product.id] = buildFactualReasonForProduct(a.product, {
          maxBudget: effectiveMaxBudget,
          isAlternative: true,
          alternativeReason: 'out_of_stock',
        });
      });

      return {
        applied: true,
        exactMatchesFound: false,
        physical: combined.slice(0, 4),
        digital: searchRes.digital.slice(0, 2),
        alternativeReason: 'out_of_stock',
        recommendationNote:
          `The requested product "${searchRes.physical[0].name}" is currently Out of Stock. Clearly state that it is out of stock and recommend ONLY the real in-stock active alternatives provided in matchedOrSimilarProducts.`,
        reasonsByProductId,
        updatedPreferences: preferences,
        signals,
      };
    }

    // Re-rank direct matches using customer preferences & memory (in-stock first, preference fit)
    const rankedMatches = searchRes.physical
      .map((p) => ({
        product: p,
        evalRes: scoreProductForPreferences(p, preferences, searchRes.intent),
      }))
      .sort((a, b) => {
        if (a.product.inStock !== b.product.inStock) return a.product.inStock ? -1 : 1;
        if (preferences.prioritizeBudget && b.evalRes.score === a.evalRes.score) {
          return a.product.price - b.product.price;
        }
        if (b.evalRes.score !== a.evalRes.score) return b.evalRes.score - a.evalRes.score;
        return a.product.price - b.product.price;
      });

    const topPhysical = rankedMatches.slice(0, 4).map((r) => r.product);
    rankedMatches.slice(0, 4).forEach((entry, idx) => {
      const reason = buildFactualReasonForProduct(entry.product, {
        maxBudget: effectiveMaxBudget,
        isTopPick: signals.isRecommendationRequest && idx === 0 && topPhysical.length >= 2,
        matchedNeeds: entry.evalRes.matchedNeeds,
      });
      if (reason) reasonsByProductId[entry.product.id] = reason;
    });

    if (signals.isRecommendationRequest || currentMaxBudget !== null) {
      const budgetText = effectiveMaxBudget ? ` under ${formatInr(effectiveMaxBudget)}` : '';
      const catText = preferences.preferredCategory ? ` in ${preferences.preferredCategory}` : '';
      return {
        applied: true,
        exactMatchesFound: true,
        physical: topPhysical,
        digital: searchRes.digital.slice(0, 2),
        alternativeReason: null,
        recommendationNote:
          `SMART RECOMMENDATION MODE: Customer asked for product suggestions${catText}${budgetText}. Recommend ONLY these real, active Supabase products with their exact names, INR prices, discounts (if originalPriceInr > priceInr), stock status, and brief factual reasons from stored descriptions. NEVER invent ratings (ignore rating if reviewsCount is 0).`,
        reasonsByProductId,
        updatedPreferences: preferences,
        signals,
      };
    }
  }

  // ---------------------------------------------------------------------------
  // CASE 3: Zero Direct Matches — Check Outside-Budget OR Unavailable Category Alternatives!
  // ---------------------------------------------------------------------------
  if (!hasDirectMatches) {
    // 3A: Check if products DO match the category/keywords (or pure budget query), just OUTSIDE the customer's stated budget!
    if (currentMaxBudget !== null) {
      const hasSpecificKeywords = searchRes.intent.cleanedKeywords.length > 0;
      const noBudgetSearch = hasSpecificKeywords
        ? runSmartCatalogSearch(
            searchRes.intent.cleanedKeywords.join(' '),
            inStockPhysical,
            activeDigital,
            { limitPhysical: 4, limitDigital: 2 }
          )
        : null;

      const matchedWithoutBudget = Boolean(
        !hasSpecificKeywords ||
          (noBudgetSearch && (noBudgetSearch.physical.length > 0 || noBudgetSearch.digital.length > 0))
      );

      if (matchedWithoutBudget) {
        const overBudgetCandidates =
          noBudgetSearch && noBudgetSearch.physical.length > 0
            ? noBudgetSearch.physical
            : [...inStockPhysical].sort((a, b) => a.price - b.price).slice(0, 3);

        const closestOverBudget = [...overBudgetCandidates]
          .sort((a, b) => a.price - b.price)
          .slice(0, 3);

        const closestDigital =
          noBudgetSearch && noBudgetSearch.digital.length > 0
            ? noBudgetSearch.digital.slice(0, 2)
            : [...activeDigital].sort((a, b) => a.price - b.price).slice(0, 2);

        closestOverBudget.forEach((p) => {
          reasonsByProductId[p.id] = buildFactualReasonForProduct(p, {
            maxBudget: currentMaxBudget,
            isAlternative: true,
            alternativeReason: 'over_budget',
          });
        });

        if (closestOverBudget.length > 0 || closestDigital.length > 0) {
          const lowestPrice = closestOverBudget[0]?.price ?? closestDigital[0]?.price;
          return {
            applied: true,
            exactMatchesFound: false,
            physical: closestOverBudget,
            digital: closestDigital,
            alternativeReason: 'over_budget',
            recommendationNote:
              `OUTSIDE BUDGET ALTERNATIVES: There are currently NO active products in Shopcart priced at or under ${formatInr(currentMaxBudget)} (the lowest available active item starts at ${formatInr(lowestPrice)}). Politely inform the customer that no products are currently available under ${formatInr(currentMaxBudget)}, and recommend these closest affordable active alternatives from Shopcart's live catalogue with their exact INR prices.`,
            reasonsByProductId,
            updatedPreferences: preferences,
            signals,
          };
        }
      }
    }

    // 3B: Customer asked for a recommendation / suggestion for an unavailable item or category
    if (signals.isRecommendationRequest && inStockPhysical.length > 0) {
      // First try matching remembered category/budget if current turn had no explicit category
      const fallbackRanked = inStockPhysical
        .map((p) => ({
          product: p,
          evalRes: scoreProductForPreferences(p, preferences, {
            ...searchRes.intent,
            cleanedKeywords: [],
          }),
        }))
        .sort((a, b) => {
          if (b.evalRes.score !== a.evalRes.score) return b.evalRes.score - a.evalRes.score;
          return a.product.price - b.product.price;
        });

      const availableAlternatives = fallbackRanked.slice(0, 3).map((r) => r.product);
      availableAlternatives.forEach((p) => {
        reasonsByProductId[p.id] = buildFactualReasonForProduct(p, {
          maxBudget: effectiveMaxBudget,
          isAlternative: true,
          alternativeReason: 'category_unavailable',
        });
      });

      return {
        applied: true,
        exactMatchesFound: false,
        physical: availableAlternatives,
        digital: activeDigital.slice(0, 2),
        alternativeReason: 'category_unavailable',
        recommendationNote:
          `UNAVAILABLE PRODUCT / CATEGORY WITH REAL ALTERNATIVES: The specific item or category the customer asked for ("${message.slice(0, 120)}") is NOT currently available in Shopcart's catalogue. You MUST clearly inform the customer that this specific product/category is currently not available in Shopcart, and THEN honestly present the real active products currently available in Shopcart (listed in matchedOrSimilarProducts) as alternative options — NEVER pretend they are the unavailable product!`,
        reasonsByProductId,
        updatedPreferences: preferences,
        signals,
      };
    }
  }

  return {
    applied: false,
    exactMatchesFound: hasDirectMatches,
    physical: searchRes.physical,
    digital: searchRes.digital,
    alternativeReason: null,
    recommendationNote: null,
    reasonsByProductId,
    updatedPreferences: preferences,
    signals,
  };
}

/**
 * Honest database-only fallback formatter for Smart Product Recommendations
 * when live AI providers are unavailable.
 */
export function buildRuleBasedRecommendationReply(options: {
  plan: SmartRecommendationPlan;
  isMalayalam: boolean;
  unavailableText: string;
}): string {
  const { plan, isMalayalam, unavailableText } = options;
  const items = plan.physical;
  const maxBudget = plan.signals.currentTurnBudgetMax ?? plan.updatedPreferences.maxBudget;

  if (plan.alternativeReason === 'over_budget' && maxBudget) {
    if (isMalayalam) {
      return `${formatInr(maxBudget)}-ൽ താഴെ നിലവിൽ Shopcart-ൽ പ്രോഡക്റ്റുകൾ ലഭ്യമല്ല. എന്നാൽ ലഭ്യമായ ഏറ്റവും വില കുറഞ്ഞ യഥാർത്ഥ പ്രോഡക്റ്റുകൾ താഴെ കാണാം:`;
    }
    return `We currently don't have products priced under ${formatInr(maxBudget)} in Shopcart. Here are the closest affordable active products currently available in our catalogue:`;
  }

  if (plan.alternativeReason === 'out_of_stock') {
    if (isMalayalam) {
      return `നിങ്ങൾ തിരഞ്ഞ പ്രോഡക്റ്റ് നിലവിൽ സ്റ്റോക്കിൽ ഇല്ല. പകരം ഇപ്പോൾ സ്റ്റോക്കിൽ ലഭ്യമായ യഥാർത്ഥ പ്രോഡക്റ്റുകൾ താഴെ കാണാം:`;
    }
    return `The requested item is currently out of stock. Here are real in-stock alternatives available in Shopcart right now:`;
  }

  if (plan.alternativeReason === 'category_unavailable') {
    if (isMalayalam) {
      return `${unavailableText}\nനിങ്ങൾ ചോദിച്ച വിഭാഗത്തിലെ പ്രോഡക്റ്റ് നിലവിൽ Shopcart-ൽ ലഭ്യമല്ല. പകരം ഇപ്പോൾ ലഭ്യമായ യഥാർത്ഥ Shopcart പ്രോഡക്റ്റുകൾ താഴെ കാണാം:`;
    }
    return `${unavailableText} However, here are real active products currently available in Shopcart that you can explore:`;
  }

  if (plan.signals.isBestForMeRequest && items.length > 0) {
    const lines = items.map(
      (p, idx) =>
        `${idx + 1}. **${p.name}** — ${formatInr(p.price)} (${p.inStock ? 'In Stock' : 'Out of Stock'})${
          p.shortDescription ? `: ${p.shortDescription}` : ''
        }`
    );
    if (isMalayalam) {
      return `ലഭ്യമായ പ്രോഡക്റ്റുകളുടെ യഥാർത്ഥ വിവരങ്ങൾ താഴെ നൽകുന്നു — നിങ്ങളുടെ ആവശ്യത്തിനും ബജറ്റിനും അനുസരിച്ച് തിരഞ്ഞെടുക്കാം:\n\n${lines.join('\n')}`;
    }
    return `Here is how our real available options compare so you can pick the best fit for your needs:\n\n${lines.join('\n')}`;
  }

  if (items.length > 0) {
    const budgetSuffix = maxBudget ? ` under ${formatInr(maxBudget)}` : '';
    if (isMalayalam) {
      return `Shopcart-ൽ ലഭ്യമായ ${items.length} മികച്ച പ്രോഡക്റ്റുകൾ താഴെ നൽകുന്നു. കാർട്ടിൽ ചേർക്കാനോ WhatsApp വഴി ഓർഡർ ചെയ്യാനോ താഴെയുള്ള ബട്ടണുകൾ ഉപയോഗിക്കാം:`;
    }
    return `Here are ${items.length} real active Shopcart product recommendations${budgetSuffix}. You can add them to Cart, view full details, or order directly on WhatsApp:`;
  }

  return '';
}
