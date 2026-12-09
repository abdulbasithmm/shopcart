import type { DigitalProduct, Product } from '../types';

const SIGNALS_STORAGE_KEY = 'shopcart_browsing_signals_v1';

export interface BrowsingSignals {
  recentProductIds: string[];
  recentDigitalIds: string[];
  categoryViews: Record<string, number>;
  recentSearches: string[];
  updatedAt: string;
}

const DEFAULT_SIGNALS: BrowsingSignals = {
  recentProductIds: [],
  recentDigitalIds: [],
  categoryViews: {},
  recentSearches: [],
  updatedAt: '',
};

export function loadBrowsingSignals(): BrowsingSignals {
  if (typeof window === 'undefined') return { ...DEFAULT_SIGNALS };
  try {
    const raw = window.localStorage.getItem(SIGNALS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SIGNALS };
    const parsed = JSON.parse(raw);
    return {
      recentProductIds: Array.isArray(parsed.recentProductIds)
        ? parsed.recentProductIds.slice(0, 12)
        : [],
      recentDigitalIds: Array.isArray(parsed.recentDigitalIds)
        ? parsed.recentDigitalIds.slice(0, 8)
        : [],
      categoryViews:
        parsed.categoryViews && typeof parsed.categoryViews === 'object'
          ? parsed.categoryViews
          : {},
      recentSearches: Array.isArray(parsed.recentSearches)
        ? parsed.recentSearches.slice(0, 8)
        : [],
      updatedAt: String(parsed.updatedAt || ''),
    };
  } catch {
    return { ...DEFAULT_SIGNALS };
  }
}

function saveBrowsingSignals(signals: BrowsingSignals): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      SIGNALS_STORAGE_KEY,
      JSON.stringify({ ...signals, updatedAt: new Date().toISOString() })
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function recordProductBrowsingSignal(productId: string, category?: string): void {
  if (!productId) return;
  const current = loadBrowsingSignals();
  const nextIds = [productId, ...current.recentProductIds.filter((id) => id !== productId)].slice(
    0,
    12
  );
  const nextCats = { ...current.categoryViews };
  if (category && category.trim() && category.toLowerCase() !== 'all') {
    const key = category.trim();
    nextCats[key] = (nextCats[key] || 0) + 1;
  }
  saveBrowsingSignals({
    ...current,
    recentProductIds: nextIds,
    categoryViews: nextCats,
  });
}

export function recordDigitalBrowsingSignal(digitalProductId: string, categoryName?: string): void {
  if (!digitalProductId) return;
  const current = loadBrowsingSignals();
  const nextIds = [
    digitalProductId,
    ...current.recentDigitalIds.filter((id) => id !== digitalProductId),
  ].slice(0, 8);
  const nextCats = { ...current.categoryViews };
  if (categoryName && categoryName.trim()) {
    const key = categoryName.trim();
    nextCats[key] = (nextCats[key] || 0) + 1;
  }
  saveBrowsingSignals({
    ...current,
    recentDigitalIds: nextIds,
    categoryViews: nextCats,
  });
}

export function recordCategoryBrowsingSignal(category: string): void {
  if (!category || category.toLowerCase() === 'all') return;
  const current = loadBrowsingSignals();
  const key = category.trim();
  const nextCats = { ...current.categoryViews, [key]: (current.categoryViews[key] || 0) + 1 };
  saveBrowsingSignals({ ...current, categoryViews: nextCats });
}

export function recordSearchBrowsingSignal(query: string): void {
  const clean = query.trim();
  if (!clean) return;
  const current = loadBrowsingSignals();
  const nextSearches = [
    clean,
    ...current.recentSearches.filter((q) => q.toLowerCase() !== clean.toLowerCase()),
  ].slice(0, 8);
  saveBrowsingSignals({ ...current, recentSearches: nextSearches });
}

export interface RecommendedProductEntry {
  product: Product;
  reason: string;
  score: number;
}

export function getRecentlyViewedProducts(allProducts: Product[], excludeId?: string): Product[] {
  const signals = loadBrowsingSignals();
  const byId = new Map(allProducts.map((p) => [p.id, p]));
  return signals.recentProductIds
    .filter((id) => id !== excludeId)
    .map((id) => byId.get(id))
    .filter((p): p is Product => Boolean(p))
    .slice(0, 8);
}

export function getTopViewedCategories(limit = 4): Array<{ name: string; views: number }> {
  const signals = loadBrowsingSignals();
  return Object.entries(signals.categoryViews)
    .filter(([, count]) => count > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([name, views]) => ({ name, views }));
}

/**
 * Transparent rule-based similar & related products for Product Detail pages.
 */
export function getSimilarProductsForItem(
  target: Product,
  allProducts: Product[],
  limit = 6
): RecommendedProductEntry[] {
  const targetTags = new Set((target.tags || []).map((t) => t.toLowerCase()));
  const targetCat = (target.category || '').toLowerCase();
  const targetBrand = (target.brand || '').toLowerCase();

  const candidates = allProducts
    .filter((p) => p.id !== target.id && p.isActive !== false)
    .map((p) => {
      let score = 0;
      const reasons: string[] = [];

      if ((p.category || '').toLowerCase() === targetCat) {
        score += 30;
        reasons.push(`Similar in ${target.category}`);
      }
      if (targetBrand && (p.brand || '').toLowerCase() === targetBrand) {
        score += 12;
        if (reasons.length === 0) reasons.push(`More from ${target.brand}`);
      }

      const sharedTags = (p.tags || []).filter((t) => targetTags.has(t.toLowerCase())).length;
      if (sharedTags > 0) {
        score += sharedTags * 8;
        if (reasons.length === 0) reasons.push('Matching attributes');
      }

      // Close price bracket similarity (+/- 35%)
      if (target.price > 0) {
        const diffRatio = Math.abs(p.price - target.price) / target.price;
        if (diffRatio <= 0.35) {
          score += 10;
          if (reasons.length === 0) reasons.push('Similar price range');
        }
      }

      if (p.inStock) score += 4;
      score += Math.min(5, p.rating || 0);

      return {
        product: p,
        score,
        reason: reasons[0] || 'Related in Shopcart',
      };
    })
    .filter((entry) => entry.score >= 12)
    .sort((a, b) => b.score - a.score);

  return candidates.slice(0, limit);
}

/**
 * Transparent personalized recommendations based strictly on local browsing/search interest
 * plus real catalog signals (never fabricates purchase history).
 */
export function getPersonalizedProductRecommendations(
  allProducts: Product[],
  limit = 8
): {
  items: RecommendedProductEntry[];
  isPersonalized: boolean;
  topCategories: string[];
} {
  const signals = loadBrowsingSignals();
  const recentSet = new Set(signals.recentProductIds);
  const topCats = getTopViewedCategories(4);
  const topCatMap = new Map(topCats.map((c, idx) => [c.name.toLowerCase(), 4 - idx]));
  const searchTerms = signals.recentSearches
    .join(' ')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3);

  const hasSignals = topCats.length > 0 || searchTerms.length > 0 || recentSet.size > 0;

  const scored = allProducts
    .filter((p) => p.isActive !== false)
    .map((p) => {
      let score = 0;
      let reason = '';

      const catRank = topCatMap.get((p.category || '').toLowerCase());
      if (catRank) {
        score += catRank * 12;
        reason = `Because you explored ${p.category}`;
      }

      const haystack = `${p.name} ${p.brand} ${p.category} ${(p.tags || []).join(' ')}`.toLowerCase();
      const matchedTerm = searchTerms.find((t) => haystack.includes(t));
      if (matchedTerm) {
        score += 15;
        if (!reason) reason = `Matches your search for "${matchedTerm}"`;
      }

      if (recentSet.has(p.id)) {
        // Keep recently viewed slightly lower so "Recommended" surfaces fresh discoveries
        score -= 8;
      }

      if (p.isFeatured) score += 6;
      if (p.isBestSeller) score += 5;
      if (p.originalPrice > p.price) score += 4;
      if (p.inStock) score += 6;
      score += Math.min(5, p.rating || 0);

      if (!reason) {
        if (p.originalPrice > p.price) reason = 'Verified catalog deal';
        else if (p.isBestSeller) reason = 'Popular in Shopcart';
        else reason = `Curated in ${p.category}`;
      }

      return { product: p, score, reason };
    })
    .sort((a, b) => b.score - a.score);

  return {
    items: scored.slice(0, limit),
    isPersonalized: hasSignals,
    topCategories: topCats.map((c) => c.name),
  };
}

export function getSuggestedDigitalProducts(
  digitalProducts: DigitalProduct[],
  limit = 3
): DigitalProduct[] {
  const signals = loadBrowsingSignals();
  const topCatSet = new Set(Object.keys(signals.categoryViews).map((k) => k.toLowerCase()));
  const sorted = [...digitalProducts].filter((d) => d.isActive !== false);
  sorted.sort((a, b) => {
    const aMatch = topCatSet.has(a.categoryName.toLowerCase()) ? 1 : 0;
    const bMatch = topCatSet.has(b.categoryName.toLowerCase()) ? 1 : 0;
    if (bMatch !== aMatch) return bMatch - aMatch;
    if (a.isFeatured !== b.isFeatured) return a.isFeatured ? -1 : 1;
    return a.displayOrder - b.displayOrder;
  });
  return sorted.slice(0, limit);
}
