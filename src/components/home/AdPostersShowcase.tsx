import React, { useRef, useState, useEffect, useCallback } from 'react';
import { ChevronLeft, ChevronRight, ArrowUpRight, ImageOff } from 'lucide-react';
import { Product, StorefrontPromoItem } from '../../types';
import { formatPrice } from '../../utils/format';
import { ScrollReveal } from '../common/ScrollReveal';

interface AdPostersShowcaseProps {
  posters: StorefrontPromoItem[];
  products: Product[];
  onSelectProduct: (productId: string) => void;
  onSelectCategory: (category?: string) => void;
}

export const AdPostersShowcase: React.FC<AdPostersShowcaseProps> = ({
  posters,
  products,
  onSelectProduct,
  onSelectCategory,
}) => {
  const railRef = useRef<HTMLDivElement | null>(null);

  // Desktop mouse click-and-drag scrolling state
  const isPointerDownRef = useRef(false);
  const startXRef = useRef(0);
  const startScrollLeftRef = useRef(0);
  const didDragRef = useRef(false);
  const [isDragging, setIsDragging] = useState(false);

  // Scroll arrow availability
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(true);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});

  const updateScrollButtons = useCallback(() => {
    const el = railRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 8);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 8);
  }, []);

  useEffect(() => {
    updateScrollButtons();
    window.addEventListener('resize', updateScrollButtons);
    return () => window.removeEventListener('resize', updateScrollButtons);
  }, [posters.length, updateScrollButtons]);

  if (!posters || posters.length === 0) {
    return null;
  }

  const handleScrollBy = (direction: 'left' | 'right') => {
    const el = railRef.current;
    if (!el) return;
    const step = Math.max(280, Math.round(el.clientWidth * 0.72));
    el.scrollBy({
      left: direction === 'left' ? -step : step,
      behavior: 'smooth',
    });
  };

  // Mouse click-and-drag handlers for desktop horizontal scrolling
  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return; // Left mouse button only
    const el = railRef.current;
    if (!el) return;
    isPointerDownRef.current = true;
    didDragRef.current = false;
    startXRef.current = e.pageX - el.offsetLeft;
    startScrollLeftRef.current = el.scrollLeft;
    setIsDragging(true);
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isPointerDownRef.current) return;
    const el = railRef.current;
    if (!el) return;
    const currentX = e.pageX - el.offsetLeft;
    const delta = currentX - startXRef.current;
    if (Math.abs(delta) > 6) {
      didDragRef.current = true;
      e.preventDefault();
    }
    el.scrollLeft = startScrollLeftRef.current - delta * 1.15;
    updateScrollButtons();
  };

  const endMouseDrag = () => {
    if (!isPointerDownRef.current) return;
    isPointerDownRef.current = false;
    setIsDragging(false);
    // Keep didDragRef truthy through the immediate click event, then clear
    setTimeout(() => {
      didDragRef.current = false;
    }, 40);
  };

  const handleCardClick = (poster: StorefrontPromoItem, linkedProduct: Product | null) => {
    if (didDragRef.current) {
      didDragRef.current = false;
      return;
    }

    const targetProductId = linkedProduct?.id || poster.productId || poster.product?.id;
    if (targetProductId) {
      onSelectProduct(targetProductId);
      return;
    }

    onSelectCategory(poster.category || undefined);
  };

  return (
    <section
      aria-label="Featured promotional campaigns"
      data-no-swipe="true"
      className="w-full max-w-full overflow-x-hidden"
    >
      <div className="max-w-7xl mx-auto px-2.5 sm:px-6 lg:px-8 space-y-3 sm:space-y-4">
        {/* Section Header */}
        <ScrollReveal animation="fade-in" className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight">
              Featured Campaigns
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Swipe or drag sideways to browse spotlight offers
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden sm:flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleScrollBy('left')}
                disabled={!canScrollLeft}
                className="w-9 h-9 rounded-full bg-white hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed border border-slate-200 text-slate-700 hover:text-[#e58400] flex items-center justify-center transition-colors cursor-pointer"
                aria-label="Scroll posters left"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => handleScrollBy('right')}
                disabled={!canScrollRight}
                className="w-9 h-9 rounded-full bg-white hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed border border-slate-200 text-slate-700 hover:text-[#e58400] flex items-center justify-center transition-colors cursor-pointer"
                aria-label="Scroll posters right"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => onSelectCategory(undefined)}
              className="text-xs sm:text-sm font-bold text-[#e58400] hover:text-[#c76f00] hover:underline flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <span>Shop All</span>
              <span aria-hidden="true">&rarr;</span>
            </button>
          </div>
        </ScrollReveal>

        {/* Horizontal Draggable / Swipeable Poster Rail */}
        <div className="relative group/rail">
          <div
            ref={railRef}
            data-no-swipe="true"
            onScroll={updateScrollButtons}
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={endMouseDrag}
            onMouseLeave={endMouseDrag}
            className={`flex flex-nowrap gap-3 sm:gap-4 overflow-x-auto no-scrollbar touch-pan-x pb-2 pt-1 select-none ${
              isDragging
                ? 'cursor-grabbing'
                : 'cursor-grab snap-x snap-proximity sm:snap-none'
            }`}
          >
            {posters.map((poster) => {
              const matchedCatalogProduct = poster.productId
                ? products.find((p) => p.id === poster.productId) || null
                : null;
              const linkedName = matchedCatalogProduct?.name || poster.product?.name || null;
              const linkedPrice =
                matchedCatalogProduct?.price ??
                (poster.product ? poster.product.price : null);
              const hasLinkedProduct = Boolean(
                matchedCatalogProduct?.id || poster.productId || poster.product?.id
              );
              const isBroken = Boolean(brokenImages[poster.id]);

              return (
                <button
                  key={poster.id}
                  type="button"
                  onClick={() => handleCardClick(poster, matchedCatalogProduct)}
                  onDragStart={(e) => e.preventDefault()}
                  aria-label={
                    linkedName
                      ? `Shop ${linkedName}`
                      : `Explore ${poster.title}`
                  }
                  className="group relative shrink-0 snap-start w-[68vw] max-w-[248px] sm:w-[228px] md:w-[244px] lg:w-[260px] aspect-[4/5] rounded-xl sm:rounded-2xl overflow-hidden bg-slate-900 border border-slate-200/90 shadow-sm hover:shadow-xl hover:-translate-y-1 transition-all duration-200 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#e58400] cursor-pointer"
                >
                  {isBroken ? (
                    <div className="w-full h-full flex flex-col items-center justify-center gap-2 p-5 bg-gradient-to-br from-slate-800 to-slate-900 text-slate-300 text-center">
                      <ImageOff className="w-7 h-7 text-slate-400" />
                      <span className="text-xs font-bold text-white line-clamp-2">
                        {poster.title}
                      </span>
                    </div>
                  ) : (
                    <img
                      src={poster.imageUrl}
                      alt={poster.title}
                      loading="lazy"
                      draggable={false}
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setBrokenImages((prev) => ({ ...prev, [poster.id]: true }))
                      }
                      className="w-full h-full object-cover object-center block select-none pointer-events-none transition-transform duration-300 ease-out group-hover:scale-[1.03]"
                    />
                  )}

                  {/* Bottom Product Action Bar (shown prominently when a product is linked, or subtly on hover otherwise) */}
                  {hasLinkedProduct && linkedName ? (
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/92 via-slate-950/65 to-transparent pt-10 pb-3 px-3.5 flex items-end justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs sm:text-[13px] font-bold text-white line-clamp-1 leading-snug">
                          {linkedName}
                        </p>
                        {linkedPrice !== null && Number.isFinite(Number(linkedPrice)) && (
                          <p className="text-xs font-extrabold text-[#f59e0b] tabular-nums mt-0.5">
                            {formatPrice(Number(linkedPrice))}
                          </p>
                        )}
                      </div>
                      <span className="shrink-0 w-7 h-7 rounded-full bg-[#e58400] group-hover:bg-[#f59e0b] text-white flex items-center justify-center shadow-md transition-colors">
                        <ArrowUpRight className="w-4 h-4" />
                      </span>
                    </div>
                  ) : (
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/80 via-slate-950/30 to-transparent pt-8 pb-2.5 px-3 opacity-0 group-hover:opacity-100 transition-opacity duration-200 flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-white line-clamp-1">
                        {poster.title}
                      </span>
                      <span className="shrink-0 w-6 h-6 rounded-full bg-[#e58400] text-white flex items-center justify-center">
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </span>
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
};
