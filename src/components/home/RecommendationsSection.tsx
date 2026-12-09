import React, { useMemo } from 'react';
import { Clock, Sparkles, ChevronRight, Star, Eye } from 'lucide-react';
import { PageView, Product } from '../../types';
import { ProductImage } from '../common/ProductImage';
import { formatPrice } from '../../utils/format';
import {
  getPersonalizedProductRecommendations,
  getRecentlyViewedProducts,
} from '../../utils/recommendations';

interface RecommendationsSectionProps {
  products: Product[];
  onNavigate: (page: PageView, params?: { productId?: string; category?: string }) => void;
  onQuickView?: (product: Product) => void;
}

export const RecommendationsSection: React.FC<RecommendationsSectionProps> = ({
  products,
  onNavigate,
  onQuickView,
}) => {
  const recentlyViewed = useMemo(() => getRecentlyViewedProducts(products), [products]);
  const personalized = useMemo(
    () => getPersonalizedProductRecommendations(products, 8),
    [products]
  );

  if (products.length === 0) return null;

  return (
    <div className="space-y-8">
      {/* Recently Viewed Strip — only renders when customer actually viewed products */}
      {recentlyViewed.length > 0 && (
        <section className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between gap-2 mb-3.5">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center">
                <Clock className="w-4 h-4 text-[#e58400]" />
              </div>
              <div>
                <h2 className="text-base sm:text-lg font-extrabold text-slate-900 tracking-tight">
                  Recently Viewed
                </h2>
                <p className="text-[11px] text-slate-500">
                  Pick up right where you left off on this device
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('shop')}
              className="text-xs font-bold text-[#e58400] hover:underline inline-flex items-center gap-0.5 cursor-pointer shrink-0"
            >
              <span>Explore Shop</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5 sm:gap-3.5">
            {recentlyViewed.slice(0, 6).map((prod) => (
              <div
                key={`recent-${prod.id}`}
                onClick={() => onNavigate('product', { productId: prod.id })}
                className="group bg-white border border-slate-200 hover:border-amber-300 rounded-xl overflow-hidden cursor-pointer transition-all hover:shadow-md flex flex-col"
              >
                <div className="aspect-square w-full overflow-hidden bg-slate-50 relative">
                  <ProductImage product={prod} size="md" showBadge={false} />
                </div>
                <div className="p-2.5 flex-1 flex flex-col justify-between">
                  <div>
                    <p className="text-[10px] font-semibold text-slate-500 truncate">{prod.brand}</p>
                    <p className="text-xs font-bold text-slate-900 line-clamp-2 mt-0.5 group-hover:text-[#e58400] transition-colors">
                      {prod.name}
                    </p>
                  </div>
                  <div className="mt-2 flex items-baseline gap-1.5">
                    <span className="text-xs sm:text-sm font-extrabold text-slate-900 tabular-nums">
                      {formatPrice(prod.price)}
                    </span>
                    {prod.originalPrice > prod.price && (
                      <span className="text-[10px] text-slate-400 line-through tabular-nums">
                        {formatPrice(prod.originalPrice)}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Recommended For You — Transparent Rule-Based Browsing & Catalog Signals */}
      {personalized.items.length > 0 && (
        <section className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between gap-2 mb-3.5">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-center">
                <Sparkles className="w-4 h-4 text-[#e58400]" />
              </div>
              <div>
                <h2 className="text-base sm:text-lg font-extrabold text-slate-900 tracking-tight">
                  {personalized.isPersonalized ? 'Recommended For You' : 'Curated Shopcart Picks'}
                </h2>
                <p className="text-[11px] text-slate-500">
                  {personalized.isPersonalized && personalized.topCategories.length > 0
                    ? `Matched to your browsing in ${personalized.topCategories.slice(0, 2).join(' & ')}`
                    : 'Selected from verified ratings, availability, and catalog highlights'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('shop')}
              className="text-xs font-bold text-[#e58400] hover:underline inline-flex items-center gap-0.5 cursor-pointer shrink-0"
            >
              <span>View All</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
            {personalized.items.slice(0, 8).map(({ product: prod, reason }) => {
              const hasRealDiscount = prod.originalPrice > prod.price;
              const discountPct = hasRealDiscount
                ? Math.round(((prod.originalPrice - prod.price) / prod.originalPrice) * 100)
                : 0;
              return (
                <div
                  key={`rec-${prod.id}`}
                  onClick={() => onNavigate('product', { productId: prod.id })}
                  className="group bg-white border border-slate-200 hover:border-amber-300 rounded-xl overflow-hidden cursor-pointer transition-all hover:shadow-md flex flex-col"
                >
                  <div className="aspect-square w-full overflow-hidden bg-slate-50 relative">
                    <ProductImage product={prod} size="md" showBadge={false} />
                    {hasRealDiscount && discountPct > 0 && (
                      <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-[#2e3338] text-amber-300 text-[10px] font-extrabold">
                        {discountPct}% OFF
                      </span>
                    )}
                    {onQuickView && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onQuickView(prod);
                        }}
                        aria-label={`Quick view ${prod.name}`}
                        className="absolute bottom-2 right-2 p-2 rounded-lg bg-white/95 hover:bg-[#e58400] text-slate-700 hover:text-white shadow-sm opacity-0 group-hover:opacity-100 transition-all cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <div className="p-3 flex-1 flex flex-col justify-between">
                    <div>
                      <p className="text-[10px] font-semibold text-[#e58400] truncate">{reason}</p>
                      <h3 className="text-xs sm:text-sm font-bold text-slate-900 line-clamp-2 mt-0.5 group-hover:text-[#e58400] transition-colors">
                        {prod.name}
                      </h3>
                    </div>
                    <div className="mt-2.5 flex items-center justify-between gap-2">
                      <div className="flex items-baseline gap-1.5 min-w-0">
                        <span className="text-sm font-extrabold text-slate-900 tabular-nums">
                          {formatPrice(prod.price)}
                        </span>
                        {hasRealDiscount && (
                          <span className="text-[11px] text-slate-400 line-through tabular-nums truncate">
                            {formatPrice(prod.originalPrice)}
                          </span>
                        )}
                      </div>
                      {prod.rating > 0 && (
                        <span className="inline-flex items-center gap-0.5 text-[11px] font-bold text-slate-700 shrink-0">
                          <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                          {prod.rating.toFixed(1)}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
