import React, { useEffect, useMemo, useState } from 'react';
import { Tag, ArrowRight, Sparkles } from 'lucide-react';
import { PageView, Product } from '../../types';
import {
  fetchPublicPromotionalOffers,
  PromotionalOfferItem,
} from '../../services/aiService';
import { getTopViewedCategories } from '../../utils/recommendations';
import { ProductImage } from '../common/ProductImage';
import { formatPrice } from '../../utils/format';

interface PersonalizedOffersSectionProps {
  products: Product[];
  onNavigate: (
    page: PageView,
    params?: { productId?: string; category?: string; query?: string }
  ) => void;
}

/**
 * Displays ONLY admin-managed promotional campaigns and products with verified
 * database markdowns (originalPrice > price). Never fabricates discounts or alters prices.
 */
export const PersonalizedOffersSection: React.FC<PersonalizedOffersSectionProps> = ({
  products,
  onNavigate,
}) => {
  const [campaigns, setCampaigns] = useState<PromotionalOfferItem[]>([]);

  useEffect(() => {
    let mounted = true;
    fetchPublicPromotionalOffers()
      .then((list) => {
        if (mounted) setCampaigns(list);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  const topViewedCats = useMemo(
    () => new Set(getTopViewedCategories(4).map((c) => c.name.toLowerCase())),
    []
  );

  // Strictly real discounted products from DB (originalPrice > price)
  const verifiedDeals = useMemo(() => {
    return products
      .filter((p) => p.isActive !== false && p.inStock && p.originalPrice > p.price)
      .sort((a, b) => {
        const aCatMatch = topViewedCats.has((a.category || '').toLowerCase()) ? 1 : 0;
        const bCatMatch = topViewedCats.has((b.category || '').toLowerCase()) ? 1 : 0;
        if (bCatMatch !== aCatMatch) return bCatMatch - aCatMatch;
        const aPct = (a.originalPrice - a.price) / a.originalPrice;
        const bPct = (b.originalPrice - b.price) / b.originalPrice;
        return bPct - aPct;
      })
      .slice(0, 4);
  }, [products, topViewedCats]);

  // Prioritize active admin campaigns matching user's viewed categories
  const orderedCampaigns = useMemo(() => {
    return [...campaigns]
      .filter((c) => c.isActive)
      .sort((a, b) => {
        const aHit = a.category && topViewedCats.has(a.category.toLowerCase()) ? 1 : 0;
        const bHit = b.category && topViewedCats.has(b.category.toLowerCase()) ? 1 : 0;
        if (bHit !== aHit) return bHit - aHit;
        return a.displayOrder - b.displayOrder;
      })
      .slice(0, 3);
  }, [campaigns, topViewedCats]);

  if (orderedCampaigns.length === 0 && verifiedDeals.length === 0) {
    return null;
  }

  return (
    <section className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
      <div className="flex items-center justify-between gap-2 mb-3.5">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-[#2e3338] text-amber-400 flex items-center justify-center">
            <Tag className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900 tracking-tight">
              Verified Offers &amp; Savings
            </h2>
            <p className="text-[11px] text-slate-500">
              Admin-approved campaigns and live catalog markdowns tailored to your interests
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('shop', { query: 'deal' })}
          className="text-xs font-bold text-[#e58400] hover:underline inline-flex items-center gap-1 cursor-pointer shrink-0"
        >
          <span>All Deals</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Admin-Managed Promotional Campaigns */}
      {orderedCampaigns.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-4">
          {orderedCampaigns.map((camp) => (
            <div
              key={camp.id}
              onClick={() => {
                if (camp.productIds && camp.productIds.length === 1) {
                  onNavigate('product', { productId: camp.productIds[0] });
                } else if (camp.category) {
                  onNavigate('shop', { category: camp.category });
                } else {
                  onNavigate('shop', { query: 'deal' });
                }
              }}
              className="rounded-xl bg-gradient-to-br from-[#2e3338] to-slate-900 text-white p-4 border border-slate-700 hover:border-[#f59e0b] transition-all cursor-pointer flex flex-col justify-between gap-3 group"
            >
              <div>
                <div className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-amber-300 mb-1.5">
                  <Sparkles className="w-3 h-3" />
                  <span>{camp.category || 'Shopcart Offer'}</span>
                </div>
                <h3 className="text-sm sm:text-base font-extrabold leading-snug group-hover:text-amber-300 transition-colors">
                  {camp.title}
                </h3>
                {camp.subtitle && (
                  <p className="text-xs text-slate-300 mt-1 line-clamp-2">{camp.subtitle}</p>
                )}
              </div>
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-400">
                <span>{camp.ctaLabel || 'Explore Offer'}</span>
                <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Real Database Discounted Products */}
      {verifiedDeals.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {verifiedDeals.map((prod) => {
            const savings = prod.originalPrice - prod.price;
            const pct = Math.round((savings / prod.originalPrice) * 100);
            return (
              <div
                key={`offer-${prod.id}`}
                onClick={() => onNavigate('product', { productId: prod.id })}
                className="group bg-white border border-slate-200 hover:border-amber-300 rounded-xl overflow-hidden cursor-pointer transition-all hover:shadow-md flex flex-col"
              >
                <div className="aspect-square w-full overflow-hidden bg-slate-50 relative">
                  <ProductImage product={prod} size="md" showBadge={false} />
                  <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-[#e58400] text-white text-[10px] font-extrabold">
                    Save {pct}%
                  </span>
                </div>
                <div className="p-2.5 flex-1 flex flex-col justify-between">
                  <div>
                    <p className="text-[10px] font-semibold text-slate-500 truncate">
                      {prod.category}
                    </p>
                    <p className="text-xs font-bold text-slate-900 line-clamp-2 mt-0.5 group-hover:text-[#e58400]">
                      {prod.name}
                    </p>
                  </div>
                  <div className="mt-2">
                    <div className="flex items-baseline gap-1.5">
                      <span className="text-sm font-extrabold text-slate-900 tabular-nums">
                        {formatPrice(prod.price)}
                      </span>
                      <span className="text-[11px] text-slate-400 line-through tabular-nums">
                        {formatPrice(prod.originalPrice)}
                      </span>
                    </div>
                    <p className="text-[10px] font-semibold text-emerald-700 mt-0.5">
                      You save {formatPrice(savings)}
                    </p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
