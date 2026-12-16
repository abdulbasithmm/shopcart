// AI Product Comparison Engine for Shopcart AI
//
// Guarantees:
// 1. Retrieves and compares ONLY active physical products stored in Supabase (2 to 3 items).
// 2. Validates and sanitizes all product IDs strictly on the server (never trusts client product fields).
// 3. Computes deterministic, verified differences (cheaper option, best value, stock, specs, budget fit).
// 4. Uses "Information not available" explicitly for any missing attribute — never guesses or invents specs/ratings.
// 5. Supports English, Malayalam, and mixed Malayalam-English (Manglish) comparison queries & ordinal selection.

import type { SupabaseClient } from '@supabase/supabase-js';
import type { Product } from '../../src/types/index.js';
import {
  findDirectlyNamedCatalogProducts,
  loadPhysicalProductById,
  type ConversationMemoryState,
  type HistoryProductRef,
} from './productGrounding.js';
import type { ShoppingPreferenceMemory } from './recommendationEngine.js';

export const MISSING_COMPARISON_INFO_TEXT = 'Information not available';

export interface ProductComparisonItem {
  id: string;
  name: string;
  brand: string;
  category: string;
  image: string;
  images: string[];
  price: number;
  originalPrice: number;
  discountAmount: number;
  discountPercent: number;
  inStock: boolean;
  stockCount: number;
  verifiedRating: number | null;
  reviewsCount: number;
  shortDescription: string;
  verifiedDetails: string[];
  specifications: Record<string, string>;
  variantsSummary: string;
  sku: string;
  isBestSeller: boolean;
  isNewArrival: boolean;
  fitsUserBudget: boolean | null;
}

export interface ProductComparisonAttributeRow {
  key: string;
  label: string;
  values: string[];
  hasDifference: boolean;
}

export interface ProductComparisonSummary {
  cheaperProductId: string | null;
  cheaperProductName: string | null;
  priceDifferenceInr: number;
  bestValueProductId: string | null;
  bestValueProductName: string | null;
  bestValueReason: string;
  keyDifferences: string[];
  budgetNote: string | null;
}

export interface ProductComparisonPayload {
  products: Product[];
  items: ProductComparisonItem[];
  attributeRows: ProductComparisonAttributeRow[];
  summary: ProductComparisonSummary;
}

export interface ComparisonIntentDetection {
  isComparisonRequest: boolean;
  requestedOrdinals: number[];
  mentionsMultipleExplicitly: boolean;
}

const VALID_PRODUCT_ID_RE = /^[A-Za-z0-9._:-]{1,120}$/;

function formatInr(amount: number): string {
  return `₹${Math.round(Number(amount || 0)).toLocaleString('en-IN')}`;
}

/**
 * Strictly validate and deduplicate 2–3 product IDs provided by untrusted clients.
 */
export function sanitizeComparisonProductIds(rawIds: unknown): string[] {
  if (!Array.isArray(rawIds)) return [];
  const seen = new Set<string>();
  const valid: string[] = [];
  for (const item of rawIds) {
    const id = String(item ?? '').trim();
    if (!id || !VALID_PRODUCT_ID_RE.test(id) || seen.has(id)) continue;
    seen.add(id);
    valid.push(id);
    if (valid.length >= 3) break;
  }
  return valid;
}

/**
 * Parse multiple ordinals from a comparison prompt such as:
 * "Compare the first and second products." -> [0, 1]
 * "Compare 1st, 2nd and 3rd" -> [0, 1, 2]
 * "ഒന്നാമത്തെയും രണ്ടാമത്തെയും പ്രോഡക്റ്റ് compare ചെയ്യൂ" -> [0, 1]
 */
export function parseMultipleOrdinalReferences(message: string): number[] {
  const text = String(message || '').trim();
  if (!text) return [];

  const found: Array<{ idx: number; pos: number }> = [];
  const patterns: Array<{ idx: number; regex: RegExp }> = [
    {
      idx: 0,
      regex:
        /\b(?:first|1st)\b|\b(?:product|item|option|no\.?|number)\s*#?\s*1\b|(?:^|\s)#1(?:\b|$)|ആദ്യത്തെ|ആദ്യത്തേ|ഒന്നാമത്തെ|ഒന്നാമത്തേ|1-ാമത്തെ|\b(?:aadyathe|adyathe|onnamathe|onnamathum)\b/i,
    },
    {
      idx: 1,
      regex:
        /\b(?:second|2nd)\b|\b(?:product|item|option|no\.?|number)\s*#?\s*2\b|(?:^|\s)#2(?:\b|$)|രണ്ടാമത്തെ|രണ്ടാമത്തേ|2-ാമത്തെ|\b(?:randamathe|randamathum)\b/i,
    },
    {
      idx: 2,
      regex:
        /\b(?:third|3rd)\b|\b(?:product|item|option|no\.?|number)\s*#?\s*3\b|(?:^|\s)#3(?:\b|$)|മൂന്നാമത്തെ|മൂന്നാമത്തേ|3-ാമത്തെ|\b(?:moonnamathe|moonamathe|moonnamathum)\b/i,
    },
    {
      idx: 3,
      regex:
        /\b(?:fourth|4th)\b|\b(?:product|item|option|no\.?|number)\s*#?\s*4\b|(?:^|\s)#4(?:\b|$)|നാലാമത്തെ|നാലാമത്തേ|4-ാമത്തെ|\b(?:nalamathe|naalamathe)\b/i,
    },
  ];

  for (const p of patterns) {
    const m = p.regex.exec(text);
    if (m) {
      found.push({ idx: p.idx, pos: m.index });
    }
  }

  found.sort((a, b) => a.pos - b.pos);
  return Array.from(new Set(found.map((f) => f.idx))).slice(0, 3);
}

/**
 * Detect English, Malayalam, and Manglish product comparison requests.
 */
export function detectComparisonIntent(message: string): ComparisonIntentDetection {
  const text = String(message || '').trim();
  const lower = text.toLowerCase();
  const requestedOrdinals = parseMultipleOrdinalReferences(text);

  const explicitCompareKeyword =
    /\b(compare|comparison|side\s*by\s*side|vs\.?|versus|difference(?:s)?\s+between|which\s+one\s+is\s+better|which\s+is\s+better|better\s+between|better\s+among|better\s+of\s+(?:the\s+)?(?:two|these|both)|compare\s+(?:these|them|both|the\s+two|the\s+three))\b/i.test(
      lower
    ) ||
    /താരതമ്യം|രണ്ടും\s*തമ്മിൽ|ഇവ\s*(?:രണ്ടും|മൂന്നും)|ഇതിൽ\s*ഏതാണ്\s*(?:നല്ലത്|മികച്ചത്|ബെസ്റ്റ്)|ഇവയിൽ\s*ഏതാണ്\s*(?:നല്ലത്|മികച്ചത്|ബെസ്റ്റ്)|വ്യത്യാസം\s*(?:എന്താണ്|പറയൂ)|ഏതാണ്\s*(?:കൂടുതൽ\s*)?(?:നല്ലത്|മികച്ചത്)/i.test(
      text
    ) ||
    /\b(randum\s*(?:thammil\s*)?(?:compare|vyathyasam|nallathu)|ithil\s+(?:ethanu|ethaanu|ethu)\s+(?:nallathu|best|better)|ee\s+randu(?:m)?\s+(?:products?\s+)?compare|compare\s+cheyy(?:oo|u|amo|am))\b/i.test(
      lower
    );

  const mentionsMultipleExplicitly =
    requestedOrdinals.length >= 2 ||
    /\b(these\s+two|these\s+three|both\s+(?:of\s+them|products?|items?)|first\s+and\s+second|1st\s+and\s+2nd)\b/i.test(
      lower
    ) ||
    /രണ്ടും|മൂന്നും|ആദ്യത്തെയും\s*രണ്ടാമത്തെയും|ഒന്നാമത്തെയും\s*രണ്ടാമത്തെയും/i.test(text) ||
    /\b(randum|ee\s+randum|onnamathum\s+randamathum)\b/i.test(lower);

  const isComparisonRequest =
    explicitCompareKeyword || (requestedOrdinals.length >= 2 && /\b(and|or|with)\b|ഉം/i.test(text));

  return {
    isComparisonRequest,
    requestedOrdinals,
    mentionsMultipleExplicitly,
  };
}

/**
 * Resolve 2 to 3 real active physical products from Supabase for comparison.
 * Priority:
 * 1. Explicit 2+ named catalog products in current message
 * 2. Explicit 2+ ordinal references against lastProductList (e.g. "first and second products")
 * 3. Active comparison memory (`memory.comparedProductIds`) when follow-up compares them again
 * 4. Previously displayed products (`memory.lastProductList`) (physical items, 2–3)
 * 5. Active in-stock Shopcart products when user asks to compare available products from a fresh chat
 */
export async function resolveComparisonProducts(params: {
  db: SupabaseClient<any> | null;
  message: string;
  physicalProducts: Product[];
  memory: ConversationMemoryState;
  intent: ComparisonIntentDetection;
  mapRowToProduct: (row: any) => Product;
}): Promise<Product[]> {
  const { db, message, physicalProducts, memory, intent, mapRowToProduct } = params;
  const activePhysical = physicalProducts.filter((p) => p.isActive !== false);
  const candidateIds: string[] = [];

  const pushUniqueId = (id: string) => {
    const clean = String(id || '').trim();
    if (!clean || candidateIds.includes(clean)) return;
    if (candidateIds.length < 3) candidateIds.push(clean);
  };

  // 1. Directly named physical products in message (e.g. "Compare Foltable mini mop and Jars & containers")
  const directNamed = findDirectlyNamedCatalogProducts(message, activePhysical, []);
  if (directNamed.physical.length >= 2) {
    directNamed.physical.slice(0, 3).forEach((p) => pushUniqueId(p.id));
  }

  // 2. Explicit multiple ordinals ("first and second products", "1st, 2nd and 3rd")
  const physicalHistoryPool: HistoryProductRef[] = memory.lastProductList.filter(
    (r) => r.type === 'physical'
  );
  if (candidateIds.length < 2 && intent.requestedOrdinals.length >= 2 && physicalHistoryPool.length >= 2) {
    for (const ord of intent.requestedOrdinals) {
      const ref = physicalHistoryPool[ord];
      if (ref) pushUniqueId(ref.id);
    }
  }

  // 3. Previously shown physical product list in Smart Conversation Memory
  if (candidateIds.length < 2 && physicalHistoryPool.length >= 2) {
    physicalHistoryPool.slice(0, 3).forEach((r) => pushUniqueId(r.id));
  }

  // 4. Existing active comparison context IDs
  if (candidateIds.length < 2 && Array.isArray(memory.comparedProductIds) && memory.comparedProductIds.length >= 2) {
    memory.comparedProductIds.slice(0, 3).forEach((id) => pushUniqueId(id));
  }

  // 5. If 1 product is named or selected + another active catalog item exists
  if (candidateIds.length === 1) {
    const first = activePhysical.find((p) => p.id === candidateIds[0]);
    const sameCatPeer = activePhysical.find(
      (p) =>
        p.id !== candidateIds[0] &&
        p.inStock &&
        first &&
        p.category.toLowerCase() === first.category.toLowerCase()
    );
    const anyPeer = sameCatPeer || activePhysical.find((p) => p.id !== candidateIds[0]);
    if (anyPeer) pushUniqueId(anyPeer.id);
  }

  // 6. Fresh chat comparison request (e.g. "Compare these products" / "Compare available products")
  if (candidateIds.length < 2 && activePhysical.length >= 2) {
    const preferredCat = memory.userPreferences?.preferredCategory?.toLowerCase() || '';
    const sorted = [...activePhysical].sort((a, b) => {
      if (a.inStock !== b.inStock) return a.inStock ? -1 : 1;
      if (preferredCat) {
        const aCat = a.category.toLowerCase().includes(preferredCat) ? 1 : 0;
        const bCat = b.category.toLowerCase().includes(preferredCat) ? 1 : 0;
        if (aCat !== bCat) return bCat - aCat;
      }
      return a.price - b.price;
    });
    sorted.slice(0, 3).forEach((p) => pushUniqueId(p.id));
  }

  return loadActiveComparisonProductsByIds({
    db,
    productIds: candidateIds,
    mapRowToProduct,
    fallbackList: activePhysical,
  });
}

/**
 * Fetch exact active Supabase records by validated IDs (never trusts client-supplied product attributes).
 */
export async function loadActiveComparisonProductsByIds(params: {
  db: SupabaseClient<any> | null;
  productIds: string[];
  mapRowToProduct: (row: any) => Product;
  fallbackList?: Product[];
}): Promise<Product[]> {
  const { db, productIds, mapRowToProduct, fallbackList } = params;
  const cleanIds = sanitizeComparisonProductIds(productIds);
  const fetched: Product[] = [];

  for (const id of cleanIds) {
    const prod = await loadPhysicalProductById(db, id, mapRowToProduct, fallbackList);
    if (prod && prod.isActive !== false) {
      fetched.push(prod);
    }
  }
  return fetched;
}

function buildVariantsSummary(p: Product): string {
  const parts: string[] = [];
  const colors = (p.colors || [])
    .map((c) => (typeof c === 'string' ? c : c?.name))
    .map((s) => String(s || '').trim())
    .filter(Boolean);
  if (colors.length > 0) parts.push(`Colors: ${colors.join(', ')}`);
  if (Array.isArray(p.sizes) && p.sizes.length > 0) {
    const cleanSizes = p.sizes.map((s) => String(s || '').trim()).filter(Boolean);
    if (cleanSizes.length > 0) parts.push(`Sizes: ${cleanSizes.join(', ')}`);
  }
  return parts.length > 0 ? parts.join(' · ') : MISSING_COMPARISON_INFO_TEXT;
}

function extractVerifiedDetails(p: Product): string[] {
  const details: string[] = [];
  if (p.shortDescription?.trim()) {
    details.push(p.shortDescription.trim());
  }
  if (Array.isArray(p.features) && p.features.length > 0) {
    for (const f of p.features.slice(0, 4)) {
      const clean = String(f || '').trim();
      if (clean && !details.includes(clean)) details.push(clean);
    }
  }
  // Extract factual weight/net quantity if present in fullDescription without pulling legal boilerplate
  const full = String(p.fullDescription || '');
  const weightMatch = full.match(/Net\s*Weight\s*(?:\(g\))?\s*[:\n\r]+\s*(\d+(?:\.\d+)?(?:\s*(?:g|kg|ml|l))?)/i);
  if (weightMatch) {
    const rawVal = weightMatch[1].trim();
    const formatted = /[a-z]/i.test(rawVal) ? rawVal : `${rawVal} g`;
    details.push(`Net Weight: ${formatted}`);
  }
  return details;
}

function buildSpecificationsSummary(p: Product): {
  specsMap: Record<string, string>;
  displayString: string;
} {
  const specsMap: Record<string, string> = {};
  if (p.specs && typeof p.specs === 'object') {
    for (const [k, v] of Object.entries(p.specs)) {
      const cleanK = String(k || '').trim();
      const cleanV = String(v || '').trim();
      if (cleanK && cleanV) specsMap[cleanK] = cleanV;
    }
  }

  const full = String(p.fullDescription || '');
  const weightMatch = full.match(/Net\s*Weight\s*(?:\(g\))?\s*[:\n\r]+\s*(\d+(?:\.\d+)?(?:\s*(?:g|kg|ml|l))?)/i);
  if (weightMatch && !specsMap['Net Weight']) {
    const rawVal = weightMatch[1].trim();
    specsMap['Net Weight'] = /[a-z]/i.test(rawVal) ? rawVal : `${rawVal} g`;
  }

  if (p.sku?.trim() && !specsMap['SKU']) {
    specsMap['SKU'] = p.sku.trim();
  }

  const parts: string[] = Object.entries(specsMap).map(([k, v]) => `${k}: ${v}`);
  const variants = buildVariantsSummary(p);
  if (variants !== MISSING_COMPARISON_INFO_TEXT) {
    parts.push(variants);
  }
  if (Array.isArray(p.features) && p.features.length > 0) {
    parts.push(...p.features.slice(0, 3).map((f) => String(f || '').trim()).filter(Boolean));
  }

  return {
    specsMap,
    displayString: parts.length > 0 ? parts.join(' | ') : MISSING_COMPARISON_INFO_TEXT,
  };
}

/**
 * Build a complete, strictly database-verified comparison payload for 2–3 real active products.
 */
export function buildProductComparisonPayload(
  products: Product[],
  userPreferences?: ShoppingPreferenceMemory | null
): ProductComparisonPayload | null {
  const valid = products.filter((p) => p && p.isActive !== false).slice(0, 3);
  if (valid.length < 2) return null;

  const maxBudget =
    userPreferences?.maxBudget && userPreferences.maxBudget > 0 ? userPreferences.maxBudget : null;

  const items: ProductComparisonItem[] = valid.map((p) => {
    const discountAmount =
      p.originalPrice > p.price ? Math.round(p.originalPrice - p.price) : 0;
    const discountPercent =
      p.originalPrice > p.price
        ? Math.round(((p.originalPrice - p.price) / p.originalPrice) * 100)
        : 0;
    const { specsMap } = buildSpecificationsSummary(p);
    const verifiedDetails = extractVerifiedDetails(p);

    return {
      id: p.id,
      name: p.name,
      brand: p.brand?.trim() || MISSING_COMPARISON_INFO_TEXT,
      category: p.category?.trim() || MISSING_COMPARISON_INFO_TEXT,
      image: p.image || p.images?.[0] || '',
      images: Array.isArray(p.images) ? p.images : p.image ? [p.image] : [],
      price: p.price,
      originalPrice: p.originalPrice > p.price ? p.originalPrice : p.price,
      discountAmount,
      discountPercent,
      inStock: Boolean(p.inStock),
      stockCount: Number(p.stockCount || 0),
      verifiedRating: p.reviewsCount > 0 && p.rating > 0 ? Number(p.rating) : null,
      reviewsCount: Number(p.reviewsCount || 0),
      shortDescription: p.shortDescription?.trim() || MISSING_COMPARISON_INFO_TEXT,
      verifiedDetails,
      specifications: specsMap,
      variantsSummary: buildVariantsSummary(p),
      sku: p.sku?.trim() || MISSING_COMPARISON_INFO_TEXT,
      isBestSeller: Boolean(p.isBestSeller),
      isNewArrival: Boolean(p.isNewArrival),
      fitsUserBudget: maxBudget !== null ? p.price <= maxBudget : null,
    };
  });

  // Deterministic comparison attribute rows (explicit "Information not available" for missing fields)
  const priceValues = items.map((i) =>
    i.discountAmount > 0
      ? `${formatInr(i.price)} (MRP ${formatInr(i.originalPrice)}, Save ${formatInr(i.discountAmount)})`
      : formatInr(i.price)
  );
  const stockValues = items.map((i) =>
    i.inStock
      ? i.stockCount > 0
        ? `In Stock (${i.stockCount} available)`
        : 'In Stock'
      : 'Out of Stock'
  );
  const categoryValues = items.map((i) => i.category || MISSING_COMPARISON_INFO_TEXT);
  const brandValues = items.map((i) => i.brand || MISSING_COMPARISON_INFO_TEXT);
  const detailValues = items.map((i) =>
    i.shortDescription !== MISSING_COMPARISON_INFO_TEXT
      ? i.shortDescription
      : MISSING_COMPARISON_INFO_TEXT
  );
  const specValues = valid.map((p) => buildSpecificationsSummary(p).displayString);
  const ratingValues = items.map((i) =>
    i.verifiedRating !== null
      ? `${i.verifiedRating.toFixed(1)} / 5 (${i.reviewsCount} ${i.reviewsCount === 1 ? 'review' : 'reviews'})`
      : MISSING_COMPARISON_INFO_TEXT
  );

  const hasDiff = (vals: string[]) => new Set(vals.map((v) => v.toLowerCase())).size > 1;

  const attributeRows: ProductComparisonAttributeRow[] = [
    {
      key: 'price',
      label: 'Selling Price',
      values: priceValues,
      hasDifference: new Set(items.map((i) => i.price)).size > 1,
    },
    {
      key: 'availability',
      label: 'Availability & Stock',
      values: stockValues,
      hasDifference: hasDiff(stockValues),
    },
    {
      key: 'category',
      label: 'Category',
      values: categoryValues,
      hasDifference: hasDiff(categoryValues),
    },
    {
      key: 'brand',
      label: 'Brand / Store',
      values: brandValues,
      hasDifference: hasDiff(brandValues),
    },
    {
      key: 'details',
      label: 'Verified Details',
      values: detailValues,
      hasDifference: hasDiff(detailValues),
    },
    {
      key: 'specifications',
      label: 'Specifications & Variants',
      values: specValues,
      hasDifference: hasDiff(specValues),
    },
    {
      key: 'rating',
      label: 'Customer Rating',
      values: ratingValues,
      hasDifference: hasDiff(ratingValues),
    },
  ];

  // Identify cheaper option deterministically
  const sortedByPrice = [...items].sort((a, b) => a.price - b.price);
  const lowestPriceItem = sortedByPrice[0];
  const highestPriceItem = sortedByPrice[sortedByPrice.length - 1];
  const priceDifferenceInr = Math.round(highestPriceItem.price - lowestPriceItem.price);
  const hasCheaperWinner = priceDifferenceInr > 0;

  // Identify best value strictly from available DB data + customer budget/needs
  const valueScores = items.map((item) => {
    let score = 0;
    if (item.inStock) score += 25;
    if (maxBudget !== null && item.price <= maxBudget) score += 20;
    if (item.discountPercent > 0) score += Math.min(20, Math.round(item.discountPercent / 2));
    if (item.isBestSeller) score += 8;
    if (item.verifiedRating !== null) score += Math.round(item.verifiedRating * 3);
    if (userPreferences?.prioritizeBudget && item.id === lowestPriceItem.id) score += 14;

    const corpus = `${item.name} ${item.category} ${item.shortDescription}`.toLowerCase();
    for (const need of userPreferences?.shoppingNeeds || []) {
      if (need === 'cleaning' && /mop|clean|sponge|wipe/.test(corpus)) score += 18;
      if (need === 'storage' && /jar|container|storage|box|set/.test(corpus)) score += 18;
    }

    return { item, score };
  });
  valueScores.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.item.price - b.item.price;
  });
  const bestValueWinner = valueScores[0]?.item || lowestPriceItem;

  const bestValueReasons: string[] = [];
  if (bestValueWinner.inStock) bestValueReasons.push('currently in stock');
  if (maxBudget !== null && bestValueWinner.price <= maxBudget) {
    bestValueReasons.push(`fits your ${formatInr(maxBudget)} budget`);
  }
  if (bestValueWinner.discountAmount > 0) {
    bestValueReasons.push(
      `offers ${formatInr(bestValueWinner.discountAmount)} (${bestValueWinner.discountPercent}%) savings off MRP`
    );
  }
  if (hasCheaperWinner && bestValueWinner.id === lowestPriceItem.id) {
    bestValueReasons.push(`lowest selling price at ${formatInr(bestValueWinner.price)}`);
  }
  if (bestValueWinner.isBestSeller) {
    bestValueReasons.push('listed as a bestseller');
  }
  const bestValueReason =
    bestValueReasons.length > 0
      ? bestValueReasons.slice(0, 3).join(', ')
      : `available at ${formatInr(bestValueWinner.price)}`;

  // Compute factual key differences
  const keyDifferences: string[] = [];
  if (hasCheaperWinner) {
    keyDifferences.push(
      `${lowestPriceItem.name} (${formatInr(lowestPriceItem.price)}) is ${formatInr(priceDifferenceInr)} cheaper than ${highestPriceItem.name} (${formatInr(highestPriceItem.price)}).`
    );
  } else {
    keyDifferences.push(`All compared items are priced equally at ${formatInr(lowestPriceItem.price)}.`);
  }

  const maxDiscountItem = [...items].sort((a, b) => b.discountAmount - a.discountAmount)[0];
  if (maxDiscountItem && maxDiscountItem.discountAmount > 0) {
    const otherHasLess = items.some((i) => i.discountAmount < maxDiscountItem.discountAmount);
    if (otherHasLess) {
      keyDifferences.push(
        `${maxDiscountItem.name} carries the highest listed savings (${formatInr(maxDiscountItem.discountAmount)} off MRP, ${maxDiscountItem.discountPercent}%).`
      );
    }
  }

  if (hasDiff(stockValues)) {
    const stockParts = items.map((i) =>
      i.inStock ? `${i.name}: ${i.stockCount > 0 ? `${i.stockCount} in stock` : 'In Stock'}` : `${i.name}: Out of Stock`
    );
    keyDifferences.push(`Stock availability differs (${stockParts.join(' vs ')}).`);
  }

  if (hasDiff(brandValues)) {
    keyDifferences.push(
      `Brand / Store differs (${items.map((i) => `${i.name}: ${i.brand}`).join(' vs ')}).`
    );
  }

  if (hasDiff(categoryValues)) {
    keyDifferences.push(
      `Categories differ (${items.map((i) => `${i.name}: ${i.category}`).join(' vs ')}).`
    );
  }

  if (hasDiff(detailValues)) {
    keyDifferences.push('Each item serves a distinct listed purpose based on its verified catalogue description.');
  }

  let budgetNote: string | null = null;
  if (maxBudget !== null) {
    const within = items.filter((i) => i.price <= maxBudget);
    if (within.length === items.length) {
      budgetNote = `All compared items fit within your ${formatInr(maxBudget)} budget.`;
    } else if (within.length > 0) {
      budgetNote = `Within your ${formatInr(maxBudget)} budget: ${within.map((i) => `${i.name} (${formatInr(i.price)})`).join(', ')}.`;
    } else {
      budgetNote = `None of these items are under ${formatInr(maxBudget)}; the closest option is ${lowestPriceItem.name} at ${formatInr(lowestPriceItem.price)}.`;
    }
  }

  return {
    products: valid,
    items,
    attributeRows,
    summary: {
      cheaperProductId: hasCheaperWinner ? lowestPriceItem.id : null,
      cheaperProductName: hasCheaperWinner ? lowestPriceItem.name : null,
      priceDifferenceInr,
      bestValueProductId: bestValueWinner.id,
      bestValueProductName: bestValueWinner.name,
      bestValueReason,
      keyDifferences: keyDifferences.slice(0, 5),
      budgetNote,
    },
  };
}

/**
 * Honest database-grounded fallback comparison summary when live AI providers are unavailable.
 */
export function buildRuleBasedComparisonReply(
  payload: ProductComparisonPayload,
  isMalayalam: boolean
): string {
  const { items, summary } = payload;
  const names = items.map((i) => `**${i.name}** (${formatInr(i.price)})`).join(' vs ');

  if (isMalayalam) {
    const lines: string[] = [];
    lines.push(`${names} എന്നിവയുടെ താരതമ്യം താഴെ നൽകുന്നു:`);
    if (summary.cheaperProductName) {
      lines.push(
        `- **വില കുറഞ്ഞ ഓപ്ഷൻ:** **${summary.cheaperProductName}** (${formatInr(summary.priceDifferenceInr)} കുറവ്).`
      );
    }
    if (summary.bestValueProductName) {
      lines.push(
        `- **മികച്ച മൂല്യം (Best Value):** **${summary.bestValueProductName}** — ${summary.bestValueReason}.`
      );
    }
    if (summary.budgetNote) {
      lines.push(`- **ബജറ്റ്:** ${summary.budgetNote}`);
    }
    lines.push(
      `\nമുഴുവൻ വിശദാംശങ്ങളും കാർട്ടിൽ ചേർക്കാനും WhatsApp വഴി വാങ്ങാനും താഴെയുള്ള താരതമ്യ പട്ടിക ഉപയോഗിക്കാം.`
    );
    return lines.join('\n');
  }

  const lines: string[] = [];
  lines.push(`Here is a side-by-side comparison of ${names} based on verified Shopcart catalogue records:`);
  if (summary.cheaperProductName) {
    lines.push(
      `- **Cheaper Option:** **${summary.cheaperProductName}** (saves ${formatInr(summary.priceDifferenceInr)} compared to the highest-priced item).`
    );
  }
  if (summary.bestValueProductName) {
    lines.push(
      `- **Best Value:** **${summary.bestValueProductName}** — ${summary.bestValueReason}.`
    );
  }
  if (summary.budgetNote) {
    lines.push(`- **Budget Fit:** ${summary.budgetNote}`);
  }
  if (summary.keyDifferences.length > 0) {
    lines.push(`\n**Main Differences:**\n${summary.keyDifferences.map((d) => `- ${d}`).join('\n')}`);
  }
  return lines.join('\n');
}
