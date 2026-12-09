import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Star,
  Truck,
  ShieldCheck,
  Award,
  Headphones,
  Play,
  Tag,
  ShoppingBag,
  Film,
  MessageCircle,
} from 'lucide-react';
import { Product, PageView, VideoItem, CartItem, StorefrontPromoItem } from '../types';
import {
  CategorySummary,
  fetchCategories,
  fetchProducts,
  getActiveHomepageCategories,
} from '../services/productService';
import { fetchDemoVideos } from '../services/videoService';
import { fetchStorefrontPromos } from '../services/promoService';
import { DEFAULT_AD_POSTERS, DEFAULT_HERO_BANNERS } from '../data/storefrontPromos';
import { HomeReelsGrid } from '../components/common/HomeReelsGrid';
import { AdPostersShowcase } from '../components/home/AdPostersShowcase';
import { ProductImage } from '../components/common/ProductImage';
import { useCart } from '../context/CartContext';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useLanguage } from '../context/LanguageContext';
import { formatPrice } from '../utils/format';
import { ScrollReveal } from '../components/common/ScrollReveal';
import { PWAInstallButton } from '../components/common/PWAInstallButton';
import { RecommendationsSection } from '../components/home/RecommendationsSection';
import { PersonalizedOffersSection } from '../components/home/PersonalizedOffersSection';

interface HomePageProps {
  onNavigate: (
    page: PageView,
    params?: {
      productId?: string;
      category?: string;
      query?: string;
      buyNowItem?: CartItem | null;
      videoId?: string;
    }
  ) => void;
  onQuickView: (product: Product) => void;
}

export const HomePage: React.FC<HomePageProps> = ({ onNavigate, onQuickView }) => {
  const { addToCart } = useCart();
  const { user } = useAuth();
  const { showToast } = useToast();
  const { t } = useLanguage();

  // Dynamic Hero Banners & Advertising Posters (managed from Admin Dashboard)
  const [heroBanners, setHeroBanners] = useState<StorefrontPromoItem[]>(DEFAULT_HERO_BANNERS);
  const [adPosters, setAdPosters] = useState<StorefrontPromoItem[]>(DEFAULT_AD_POSTERS);

  // Hero Banner Carousel State (4000ms auto-slide + native touch swipe & mouse drag)
  const [heroSlide, setHeroSlide] = useState(0);
  const [isHeroPaused, setIsHeroPaused] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const [heroDragOffsetPx, setHeroDragOffsetPx] = useState(0);
  const [isHeroDragging, setIsHeroDragging] = useState(false);
  const heroViewportRef = useRef<HTMLDivElement | null>(null);
  const heroPointerModeRef = useRef<'none' | 'mouse' | 'touch'>('none');
  const heroStartXRef = useRef(0);
  const heroStartYRef = useRef(0);
  const heroLastDxRef = useRef(0);
  const heroDragStartTimeRef = useRef(0);
  const heroSwipeLockRef = useRef<'undecided' | 'horizontal' | 'vertical'>('undecided');
  const heroDidDragRef = useRef(false);

  // Today's Deals pagination state
  const [dealsPage, setDealsPage] = useState(0);

  // Live Supabase products, categories & demo videos (strictly real catalog — never demo fallbacks)
  const [allProducts, setAllProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<CategorySummary[]>([]);
  const [isLoadingProducts, setIsLoadingProducts] = useState(true);
  const [demoVideos, setDemoVideos] = useState<VideoItem[]>([]);
  const [isLoadingVideos, setIsLoadingVideos] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setPrefersReducedMotion(mq.matches);
    const onMotionChange = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
    mq.addEventListener?.('change', onMotionChange);
    return () => {
      mq.removeEventListener?.('change', onMotionChange);
    };
  }, []);

  // Load managed Hero Banners & Advertising Posters
  useEffect(() => {
    let isMounted = true;
    fetchStorefrontPromos().then((res) => {
      if (!isMounted) return;
      if (res.banners.length > 0) {
        setHeroBanners(res.banners);
      }
      if (res.posters.length > 0) {
        setAdPosters(res.posters);
      }
    });
    return () => {
      isMounted = false;
    };
  }, []);

  // Keep active slide index in bounds if banner count changes
  useEffect(() => {
    if (heroSlide >= heroBanners.length && heroBanners.length > 0) {
      setHeroSlide(0);
    }
  }, [heroSlide, heroBanners.length]);

  // Auto-play hero banner slider every 4 seconds unless paused, dragging, or reduced motion
  useEffect(() => {
    if (isHeroPaused || isHeroDragging || prefersReducedMotion || heroBanners.length <= 1) return;
    const interval = setInterval(() => {
      setHeroSlide((prev) => (prev + 1) % heroBanners.length);
    }, 4000);
    return () => clearInterval(interval);
  }, [isHeroPaused, isHeroDragging, prefersReducedMotion, heroBanners.length, heroSlide]);

  useEffect(() => {
    let isMounted = true;
    async function loadLiveCatalog() {
      setIsLoadingProducts(true);
      try {
        const [res, cats] = await Promise.all([fetchProducts(), fetchCategories()]);
        if (isMounted) {
          setAllProducts(res.products || []);
          setCategories(cats || []);
        }
      } catch (err) {
        console.warn('Could not fetch live products for homepage:', err);
        if (isMounted) {
          setAllProducts([]);
          setCategories([]);
        }
      } finally {
        if (isMounted) {
          setIsLoadingProducts(false);
        }
      }
    }
    loadLiveCatalog();
    return () => {
      isMounted = false;
    };
  }, []);

  const loadVideos = useCallback(async () => {
    setIsLoadingVideos(true);
    try {
      const res = await fetchDemoVideos();
      setDemoVideos(res.videos || []);
    } finally {
      setIsLoadingVideos(false);
    }
  }, []);

  useEffect(() => {
    loadVideos();
  }, [loadVideos, user?.id]);

  // Today's Deals from live products
  const specialOffers = allProducts.filter((p) => p.isSpecialOffer);
  const todaysDeals = specialOffers.length > 0 ? specialOffers : allProducts.slice(0, 8);
  const dealsPerPage = 5;
  const totalDealsPages = Math.max(1, Math.ceil(todaysDeals.length / dealsPerPage));
  const currentDeals = todaysDeals.slice(dealsPage * dealsPerPage, (dealsPage + 1) * dealsPerPage);

  // Only display categories that actually have active products on the customer homepage
  const activeHomepageCategories = getActiveHomepageCategories(categories, allProducts);

  const handleAddToCart = (e: React.MouseEvent, prod: Product) => {
    e.stopPropagation();
    addToCart(prod, 1);
    showToast(`Added ${prod.name} to cart`, 'success');
  };

  const handleBuyNowOnWhatsApp = (e: React.MouseEvent, prod: Product) => {
    e.stopPropagation();
    if (!prod.inStock) return;
    onNavigate('checkout', {
      buyNowItem: {
        product: prod,
        quantity: 1,
        selectedColor: prod.colors?.[0]?.name,
        selectedSize: prod.sizes?.[0],
      },
    });
  };

  const handlePrevSlide = useCallback(() => {
    if (heroBanners.length <= 1) return;
    setHeroSlide((prev) => (prev > 0 ? prev - 1 : heroBanners.length - 1));
  }, [heroBanners.length]);

  const handleNextSlide = useCallback(() => {
    if (heroBanners.length <= 1) return;
    setHeroSlide((prev) => (prev + 1) % heroBanners.length);
  }, [heroBanners.length]);

  const finalizeHeroDrag = useCallback(
    (rawDx: number) => {
      const elapsed = Math.max(1, performance.now() - heroDragStartTimeRef.current);
      const velocity = Math.abs(rawDx) / elapsed; // px per ms
      const viewportWidth = heroViewportRef.current?.clientWidth || 360;
      const distanceThreshold = Math.min(72, Math.max(36, viewportWidth * 0.16));
      const isQuickFlick = Math.abs(rawDx) >= 28 && velocity >= 0.35;

      if (heroBanners.length > 1 && (Math.abs(rawDx) >= distanceThreshold || isQuickFlick)) {
        if (rawDx < 0) {
          handleNextSlide();
        } else {
          handlePrevSlide();
        }
      }

      heroPointerModeRef.current = 'none';
      heroSwipeLockRef.current = 'undecided';
      heroLastDxRef.current = 0;
      setIsHeroDragging(false);
      setHeroDragOffsetPx(0);

      if (heroDidDragRef.current) {
        window.setTimeout(() => {
          heroDidDragRef.current = false;
        }, 60);
      }
    },
    [heroBanners.length, handleNextSlide, handlePrevSlide]
  );

  // Keep desktop mouse drag responsive even if pointer leaves the carousel bounds
  useEffect(() => {
    if (!isHeroDragging || heroPointerModeRef.current !== 'mouse') return;

    const handleWindowMouseMove = (e: MouseEvent) => {
      if (heroPointerModeRef.current !== 'mouse') return;
      const dx = e.clientX - heroStartXRef.current;
      if (Math.abs(dx) > 6) {
        heroDidDragRef.current = true;
      }
      heroLastDxRef.current = dx;
      const isAtEdge =
        (heroSlide === 0 && dx > 0) ||
        (heroSlide === heroBanners.length - 1 && dx < 0);
      setHeroDragOffsetPx(isAtEdge ? dx * 0.38 : dx);
    };

    const handleWindowMouseUp = (e: MouseEvent) => {
      if (heroPointerModeRef.current !== 'mouse') return;
      const rect = heroViewportRef.current?.getBoundingClientRect();
      if (
        !rect ||
        e.clientX < rect.left ||
        e.clientX > rect.right ||
        e.clientY < rect.top ||
        e.clientY > rect.bottom
      ) {
        setIsHeroPaused(false);
      }
      finalizeHeroDrag(heroLastDxRef.current);
    };

    window.addEventListener('mousemove', handleWindowMouseMove);
    window.addEventListener('mouseup', handleWindowMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleWindowMouseMove);
      window.removeEventListener('mouseup', handleWindowMouseUp);
    };
  }, [isHeroDragging, heroSlide, heroBanners.length, finalizeHeroDrag]);

  const handleHeroMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0 || heroBanners.length <= 1) return;
    if ((e.target as HTMLElement).closest('[data-carousel-control="true"]')) return;
    e.preventDefault();
    heroPointerModeRef.current = 'mouse';
    heroStartXRef.current = e.clientX;
    heroStartYRef.current = e.clientY;
    heroLastDxRef.current = 0;
    heroDragStartTimeRef.current = performance.now();
    heroDidDragRef.current = false;
    setIsHeroPaused(true);
    setIsHeroDragging(true);
  };

  const handleHeroTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (heroBanners.length <= 1 || e.touches.length !== 1) return;
    if ((e.target as HTMLElement).closest('[data-carousel-control="true"]')) return;
    const touch = e.touches[0];
    heroPointerModeRef.current = 'touch';
    heroSwipeLockRef.current = 'undecided';
    heroStartXRef.current = touch.clientX;
    heroStartYRef.current = touch.clientY;
    heroLastDxRef.current = 0;
    heroDragStartTimeRef.current = performance.now();
    heroDidDragRef.current = false;
    setIsHeroPaused(true);
  };

  const handleHeroTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (heroPointerModeRef.current !== 'touch' || e.touches.length !== 1) return;
    const touch = e.touches[0];
    const dx = touch.clientX - heroStartXRef.current;
    const dy = touch.clientY - heroStartYRef.current;

    if (heroSwipeLockRef.current === 'undecided') {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      if (Math.abs(dy) > Math.abs(dx)) {
        // User is scrolling vertically — yield cleanly to page scroll
        heroSwipeLockRef.current = 'vertical';
        heroPointerModeRef.current = 'none';
        setIsHeroDragging(false);
        setHeroDragOffsetPx(0);
        return;
      }
      heroSwipeLockRef.current = 'horizontal';
      setIsHeroDragging(true);
    }

    if (heroSwipeLockRef.current === 'horizontal') {
      if (Math.abs(dx) > 6) {
        heroDidDragRef.current = true;
      }
      heroLastDxRef.current = dx;
      const isAtEdge =
        (heroSlide === 0 && dx > 0) ||
        (heroSlide === heroBanners.length - 1 && dx < 0);
      setHeroDragOffsetPx(isAtEdge ? dx * 0.38 : dx);
    }
  };

  const handleHeroTouchEnd = () => {
    setIsHeroPaused(false);
    if (heroPointerModeRef.current !== 'touch') {
      heroSwipeLockRef.current = 'undecided';
      return;
    }
    if (heroSwipeLockRef.current === 'horizontal') {
      finalizeHeroDrag(heroLastDxRef.current);
    } else {
      heroPointerModeRef.current = 'none';
      heroSwipeLockRef.current = 'undecided';
      setIsHeroDragging(false);
      setHeroDragOffsetPx(0);
    }
  };

  const handleHeroKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      handlePrevSlide();
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      handleNextSlide();
    }
  };

  const handlePrevDeals = () => {
    setDealsPage((prev) => (prev > 0 ? prev - 1 : totalDealsPages - 1));
  };

  const handleNextDeals = () => {
    setDealsPage((prev) => (prev < totalDealsPages - 1 ? prev + 1 : 0));
  };

  return (
    <div className="bg-slate-50 text-white space-y-6 sm:space-y-8 pb-4 sm:pb-8 selection:bg-[#e58400] selection:text-white w-full max-w-full overflow-x-hidden">
      {/* --------------------------------------------------------------------- */}
      {/* 1. HERO BANNER CAROUSEL + VALUE PROPOSITION FEATURE BAR               */}
      {/* --------------------------------------------------------------------- */}
      <div className="w-full max-w-full overflow-x-hidden space-y-4 sm:space-y-6">
        <section
          aria-roledescription="carousel"
          aria-label="Featured promotional banners"
          data-no-swipe="true"
          onMouseEnter={() => setIsHeroPaused(true)}
          onMouseLeave={() => {
            if (!isHeroDragging) setIsHeroPaused(false);
          }}
          onFocusCapture={() => setIsHeroPaused(true)}
          onBlurCapture={() => setIsHeroPaused(false)}
          onKeyDown={handleHeroKeyDown}
          className="w-full max-w-full"
        >
          <div
            ref={heroViewportRef}
            onMouseDown={handleHeroMouseDown}
            onTouchStart={handleHeroTouchStart}
            onTouchMove={handleHeroTouchMove}
            onTouchEnd={handleHeroTouchEnd}
            onTouchCancel={handleHeroTouchEnd}
            className={`relative w-full h-[215px] sm:h-[330px] md:h-[410px] lg:h-[485px] xl:h-[540px] 2xl:h-[580px] overflow-hidden bg-slate-900 group select-none touch-pan-y ${
              heroBanners.length > 1
                ? isHeroDragging
                  ? 'cursor-grabbing'
                  : 'cursor-grab'
                : ''
            }`}
          >
            {/* Horizontal Smooth Slide Track (live 1:1 tracking while swiping/dragging) */}
            <div
              className={`flex h-full w-full will-change-transform ${
                prefersReducedMotion || isHeroDragging
                  ? ''
                  : 'transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)]'
              }`}
              style={{
                transform: `translate3d(calc(-${heroSlide * 100}% + ${heroDragOffsetPx}px), 0, 0)`,
              }}
            >
              {heroBanners.map((banner, idx) => (
                <button
                  key={banner.id}
                  type="button"
                  onDragStart={(e) => e.preventDefault()}
                  onClick={() => {
                    if (heroDidDragRef.current) {
                      heroDidDragRef.current = false;
                      return;
                    }
                    if (banner.productId) {
                      onNavigate('product', { productId: banner.productId });
                    } else if (banner.category) {
                      onNavigate('shop', { category: banner.category });
                    } else {
                      onNavigate('shop');
                    }
                  }}
                  aria-label={`View ${banner.title}`}
                  className={`relative w-full h-full shrink-0 overflow-hidden focus:outline-none focus-visible:ring-2 focus-visible:ring-[#e58400] focus-visible:ring-inset ${
                    isHeroDragging ? 'cursor-grabbing' : 'cursor-grab'
                  } ${banner.bgClass || 'bg-slate-900'}`}
                >
                  <img
                    src={banner.imageUrl}
                    alt={banner.title}
                    loading={idx === 0 ? 'eager' : 'lazy'}
                    draggable={false}
                    className="w-full h-full object-cover object-center block select-none pointer-events-none"
                  />
                </button>
              ))}
            </div>

            {/* Left Arrow (Tablet & Desktop) */}
            {heroBanners.length > 1 && (
              <button
                type="button"
                data-carousel-control="true"
                onClick={(e) => {
                  e.stopPropagation();
                  handlePrevSlide();
                }}
                className="hidden sm:flex absolute left-4 lg:left-6 top-1/2 -translate-y-1/2 z-20 w-10 h-10 lg:w-12 lg:h-12 rounded-full bg-white/90 hover:bg-white shadow-lg border border-slate-200/80 backdrop-blur-xs items-center justify-center text-slate-800 hover:text-[#e58400] cursor-pointer transition-all duration-200 hover:scale-105 active:scale-95"
                aria-label="Previous banner"
              >
                <ChevronLeft className="w-5 h-5 lg:w-6 lg:h-6" />
              </button>
            )}

            {/* Right Arrow (Tablet & Desktop) */}
            {heroBanners.length > 1 && (
              <button
                type="button"
                data-carousel-control="true"
                onClick={(e) => {
                  e.stopPropagation();
                  handleNextSlide();
                }}
                className="hidden sm:flex absolute right-4 lg:right-6 top-1/2 -translate-y-1/2 z-20 w-10 h-10 lg:w-12 lg:h-12 rounded-full bg-white/90 hover:bg-white shadow-lg border border-slate-200/80 backdrop-blur-xs items-center justify-center text-slate-800 hover:text-[#e58400] cursor-pointer transition-all duration-200 hover:scale-105 active:scale-95"
                aria-label="Next banner"
              >
                <ChevronRight className="w-5 h-5 lg:w-6 lg:h-6" />
              </button>
            )}

            {/* High-Contrast Indicator Pill (Visible over both light & dark banners) */}
            {heroBanners.length > 1 && (
              <div
                data-carousel-control="true"
                className="absolute bottom-3 sm:bottom-4 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 sm:gap-2 px-3 py-1.5 rounded-full bg-slate-950/50 backdrop-blur-sm border border-white/15"
              >
                {heroBanners.map((banner, idx) => (
                  <button
                    key={banner.id}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setHeroSlide(idx);
                    }}
                    className={`transition-all duration-300 rounded-full cursor-pointer ${
                      heroSlide === idx
                        ? 'w-7 sm:w-8 h-2 bg-[#f59e0b]'
                        : 'w-2 h-2 bg-white/75 hover:bg-white'
                    }`}
                    aria-label={`Go to banner ${idx + 1}`}
                    aria-current={heroSlide === idx ? 'true' : undefined}
                  />
                ))}
              </div>
            )}
          </div>
        </section>

        {/* --------------------------------------------------------------------- */}
        {/* 2. VALUE PROPOSITION STRIP (FULL-WIDTH COMPACT BAR)                  */}
        {/* --------------------------------------------------------------------- */}
        <ScrollReveal animation="fade-up" delay={50} className="w-full px-3 sm:px-6 lg:px-10 xl:px-14">
          <div className="bg-white rounded-xl border border-slate-200 px-3 py-3 sm:px-5 sm:py-4 lg:px-6 lg:py-4 grid grid-cols-2 lg:grid-cols-4 gap-x-3 gap-y-3 sm:gap-x-5 sm:gap-y-4 lg:gap-6 lg:divide-x divide-slate-200 items-center">
            <div className="flex items-start sm:items-center gap-2 sm:gap-3 min-w-0">
              <div className="text-[#e58400] shrink-0 mt-0.5 sm:mt-0">
                <Truck className="w-5 h-5 sm:w-6 sm:h-6 lg:w-7 lg:h-7 stroke-[1.8]" />
              </div>
              <div className="min-w-0">
                <h4 className="text-xs sm:text-sm font-bold text-slate-900 leading-tight">{t.home.pillarFastDeliveryTitle}</h4>
                <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">{t.home.pillarFastDeliverySub}</p>
              </div>
            </div>

            <div className="flex items-start sm:items-center gap-2 sm:gap-3 lg:pl-6 min-w-0">
              <div className="text-[#e58400] shrink-0 mt-0.5 sm:mt-0">
                <ShieldCheck className="w-5 h-5 sm:w-6 sm:h-6 lg:w-7 lg:h-7 stroke-[1.8]" />
              </div>
              <div className="min-w-0">
                <h4 className="text-xs sm:text-sm font-bold text-slate-900 leading-tight">{t.home.pillarUpiTitle}</h4>
                <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">{t.home.pillarUpiSub}</p>
              </div>
            </div>

            <div className="flex items-start sm:items-center gap-2 sm:gap-3 lg:pl-6 min-w-0">
              <div className="text-[#e58400] shrink-0 mt-0.5 sm:mt-0">
                <Award className="w-5 h-5 sm:w-6 sm:h-6 lg:w-7 lg:h-7 stroke-[1.8]" />
              </div>
              <div className="min-w-0">
                <h4 className="text-xs sm:text-sm font-bold text-slate-900 leading-tight">{t.home.pillarBrandsTitle}</h4>
                <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">{t.home.pillarBrandsSub}</p>
              </div>
            </div>

            <div className="flex items-start sm:items-center gap-2 sm:gap-3 lg:pl-6 min-w-0">
              <div className="text-[#e58400] shrink-0 mt-0.5 sm:mt-0">
                <Headphones className="w-5 h-5 sm:w-6 sm:h-6 lg:w-7 lg:h-7 stroke-[1.8]" />
              </div>
              <div className="min-w-0">
                <h4 className="text-xs sm:text-sm font-bold text-slate-900 leading-tight">{t.home.pillarSupportTitle}</h4>
                <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">{t.home.pillarSupportSub}</p>
              </div>
            </div>
          </div>
        </ScrollReveal>
      </div>

      {/* --------------------------------------------------------------------- */}
      {/* 3. SHOP BY CATEGORY (only displays categories with active products)   */}
      {/* --------------------------------------------------------------------- */}
      {!isLoadingProducts && activeHomepageCategories.length > 0 && (
        <section className="w-full max-w-full overflow-x-hidden">
          <div className="max-w-7xl mx-auto px-2.5 sm:px-6 lg:px-8 space-y-3 sm:space-y-4">
            <ScrollReveal animation="fade-in" className="flex items-center justify-between">
              <h2 className="text-lg sm:text-xl font-bold text-slate-900">{t.home.shopByCategory}</h2>
              <button
                onClick={() => onNavigate('categories')}
                className="text-xs sm:text-sm font-bold text-[#e58400] hover:text-[#c76f00] hover:underline flex items-center gap-1 cursor-pointer"
              >
                <span>{t.home.seeAll}</span>
                <span>&rarr;</span>
              </button>
            </ScrollReveal>

            <div
              data-no-swipe="true"
              className="flex flex-nowrap sm:flex-wrap gap-4 sm:gap-6 overflow-x-auto no-scrollbar touch-pan-x pb-2 sm:pb-0 justify-start"
            >
              {activeHomepageCategories.map((cat, idx) => (
                <ScrollReveal
                  key={cat.id}
                  animation="zoom-in"
                  delay={idx * 60}
                  className="flex flex-col items-center gap-2 cursor-pointer group select-none text-center shrink-0 w-24 sm:w-28"
                >
                  <button
                    type="button"
                    onClick={() => onNavigate('shop', { category: cat.name })}
                    className="w-20 h-20 sm:w-24 sm:h-24 md:w-28 md:h-28 rounded-full bg-white border border-slate-200 flex items-center justify-center p-0 group-hover:scale-105 group-hover:border-[#e58400] transition-all duration-200 cursor-pointer overflow-hidden"
                  >
                    <ProductImage
                      product={cat.sampleProduct}
                      size="sm"
                      showBadge={false}
                      className="!h-full !w-full !rounded-full !p-0 !bg-transparent"
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('shop', { category: cat.name })}
                    className="text-xs font-semibold text-slate-700 group-hover:text-[#e58400] transition-colors leading-tight line-clamp-2 cursor-pointer"
                  >
                    {cat.name}
                  </button>
                </ScrollReveal>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* --------------------------------------------------------------------- */}
      {/* 4. TODAY'S DEALS CAROUSEL */}
      {/* --------------------------------------------------------------------- */}
      <section className="w-full max-w-full overflow-x-hidden">
        <div className="max-w-7xl mx-auto px-2.5 sm:px-6 lg:px-8 space-y-3 sm:space-y-4">
          <ScrollReveal animation="fade-in" className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <h2 className="text-lg sm:text-xl font-bold text-slate-900">{t.home.todaysDeals}</h2>
              <span className="text-xs font-semibold px-2 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200">
                {todaysDeals.length} Offers
              </span>
            </div>

            <div className="flex items-center gap-3">
              <div className="flex items-center gap-1.5">
                <button
                  onClick={handlePrevDeals}
                  className="p-2 rounded-full bg-white hover:bg-slate-100 border border-slate-200 text-slate-600 hover:text-slate-900 transition-colors cursor-pointer"
                  aria-label="Previous deals"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  onClick={handleNextDeals}
                  className="p-2 rounded-full bg-white hover:bg-slate-100 border border-slate-200 text-slate-600 hover:text-slate-900 transition-colors cursor-pointer"
                  aria-label="Next deals"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              <button
                onClick={() => onNavigate('shop')}
                className="text-xs sm:text-sm font-bold text-[#e58400] hover:text-[#c76f00] hover:underline flex items-center gap-1 cursor-pointer"
              >
                <span>{t.home.seeAll}</span>
                <span>&rarr;</span>
              </button>
            </div>
          </ScrollReveal>

          {isLoadingProducts ? (
            <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-2 sm:gap-4">
              {[0, 1, 2, 3, 4].map((skeleton) => (
                <div
                  key={skeleton}
                  className="bg-white rounded-lg border border-slate-200 p-3 h-64 animate-pulse flex flex-col justify-between"
                >
                  <div className="aspect-square bg-slate-50 rounded-md" />
                  <div className="space-y-2 pt-2">
                    <div className="h-3 bg-slate-100 rounded w-1/2" />
                    <div className="h-3 bg-slate-100 rounded w-3/4" />
                  </div>
                </div>
              ))}
            </div>
          ) : currentDeals.length === 0 ? (
            <div className="bg-white rounded-xl border border-dashed border-slate-200 p-8 text-center space-y-2">
              <ShoppingBag className="w-8 h-8 text-slate-500 mx-auto" />
              <p className="text-sm font-bold text-slate-900">{t.shop.emptyCatalogTitle}</p>
              <p className="text-xs text-slate-600 max-w-md mx-auto">{t.shop.emptyCatalogSubtitle}</p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-2 sm:gap-4">
              {currentDeals.map((deal, idx) => (
                <ScrollReveal
                  key={deal.id}
                  animation="fade-up"
                  delay={idx * 70}
                  className="bg-white rounded-lg border border-slate-200 hover:border-slate-300 p-2 sm:p-3.5 flex flex-col justify-between transition-all duration-200 cursor-pointer group"
                >
                  <div onClick={() => onNavigate('product', { productId: deal.id })}>
                    <div className="relative aspect-square w-full bg-slate-50 rounded-md overflow-hidden">
                      <ProductImage
                        product={deal}
                        size="md"
                        showBadge={false}
                        className="!h-full !w-full !rounded-none"
                      />
                    </div>

                    <div className="pt-3 space-y-1.5">
                      {deal.discountPercentage && deal.discountPercentage > 0 ? (
                        <div>
                          <span className="inline-block bg-[#cc0c39] text-white text-[11px] font-black px-2 py-0.5 rounded-sm">
                            {deal.discountPercentage}% {t.home.dealBadgeOff}
                          </span>
                        </div>
                      ) : null}

                      <div className="flex items-baseline gap-2">
                        <span className="text-base sm:text-lg font-extrabold text-slate-900 tabular-nums">
                          {formatPrice(deal.price)}
                        </span>
                        {deal.originalPrice > deal.price && (
                          <span className="text-xs text-slate-500 line-through tabular-nums">
                            {formatPrice(deal.originalPrice)}
                          </span>
                        )}
                      </div>

                      <h3 className="text-xs font-semibold text-slate-900 line-clamp-2 group-hover:text-[#e58400] transition-colors leading-snug">
                        {deal.name}
                      </h3>

                      <div className="flex items-center gap-1 pt-1 text-xs text-slate-600">
                        <div className="flex items-center text-amber-400">
                          {[...Array(5)].map((_, i) => (
                            <Star
                              key={i}
                              className={`w-3 h-3 ${
                                i < Math.round(deal.rating || 5)
                                  ? 'fill-amber-400 text-amber-400'
                                  : 'fill-slate-200 text-slate-300'
                              }`}
                            />
                          ))}
                        </div>
                        <span className="text-[11px] font-mono tabular-nums text-slate-500">
                          {deal.reviewsCount.toLocaleString()}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="pt-2.5 grid grid-cols-2 gap-1.5">
                    <button
                      onClick={(e) => handleAddToCart(e, deal)}
                      disabled={!deal.inStock}
                      className="py-2 bg-[#2e3338] hover:bg-[#1d2125] text-white disabled:opacity-50 rounded text-[11px] font-bold transition-colors flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <ShoppingBag className="w-3 h-3 shrink-0" />
                      <span className="truncate">{t.common.addToCart}</span>
                    </button>
                    <button
                      onClick={(e) => handleBuyNowOnWhatsApp(e, deal)}
                      disabled={!deal.inStock}
                      title={t.common.buyNowOnWhatsApp}
                      className="py-2 bg-[#e58400] hover:bg-[#c76f00] text-white disabled:opacity-50 rounded text-[11px] font-bold transition-colors flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <MessageCircle className="w-3 h-3 shrink-0" />
                      <span className="truncate">WhatsApp</span>
                    </button>
                  </div>
                </ScrollReveal>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* --------------------------------------------------------------------- */}
      {/* 4B. FEATURED ADVERTISING POSTERS (SWIPEABLE / MOUSE-DRAGGABLE RAIL)   */}
      {/* --------------------------------------------------------------------- */}
      <AdPostersShowcase
        posters={adPosters}
        products={allProducts}
        onSelectProduct={(productId) => onNavigate('product', { productId })}
        onSelectCategory={(category) =>
          onNavigate('shop', category ? { category } : undefined)
        }
      />

      {/* --------------------------------------------------------------------- */}
      {/* 5. REAL SUPABASE DEMO VIDEOS & LIKES SECTION */}
      {/* --------------------------------------------------------------------- */}
      <section className="w-full max-w-full overflow-x-hidden">
        <div className="max-w-7xl mx-auto px-2.5 sm:px-6 lg:px-8 space-y-3 sm:space-y-4">
          <ScrollReveal animation="fade-in" className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-lg sm:text-xl font-bold text-slate-900 flex items-center gap-2">
                <Film className="w-5 h-5 text-[#e58400]" />
                <span>{t.home.demoVideosTitle}</span>
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">{t.home.demoVideosSubtitle}</p>
            </div>
            <button
              onClick={() => onNavigate('play')}
              className="text-xs sm:text-sm font-bold text-[#e58400] hover:text-[#c76f00] hover:underline flex items-center gap-1 cursor-pointer shrink-0"
            >
              <span>{t.home.watchAllVideos}</span>
              <span>&rarr;</span>
            </button>
          </ScrollReveal>

          {isLoadingVideos ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {[0, 1, 2].map((skeleton) => (
                <div
                  key={skeleton}
                  className="bg-white rounded-xl border border-slate-200 p-4 h-72 flex items-center justify-center text-xs text-slate-500"
                >
                  {t.common.loading}
                </div>
              ))}
            </div>
          ) : demoVideos.length === 0 ? (
            <div className="bg-white rounded-xl border border-dashed border-slate-200 p-8 text-center space-y-2">
              <Film className="w-8 h-8 text-slate-500 mx-auto" />
              <p className="text-sm font-bold text-slate-900">{t.home.noVideosYet}</p>
              <button
                onClick={() => onNavigate('play')}
                className="mt-1 inline-flex items-center gap-1.5 px-4 py-2 bg-[#e58400] hover:bg-[#c76f00] text-white text-xs font-bold rounded-lg transition-colors cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                <span>{t.home.watchAllVideos}</span>
              </button>
            </div>
          ) : (
            <HomeReelsGrid
              videos={demoVideos}
              products={allProducts}
              onOpenReel={(videoId) => onNavigate('play', { videoId })}
              maxItems={8}
            />
          )}
        </div>
      </section>

      {/* --------------------------------------------------------------------- */}
      {/* 6. SHOP CART MEMBERSHIP BANNER */}
      {/* --------------------------------------------------------------------- */}
      <section className="w-full max-w-full overflow-x-hidden">
        <ScrollReveal animation="fade-up" className="max-w-7xl mx-auto px-2.5 sm:px-6 lg:px-8">
          <div className="rounded-xl overflow-hidden bg-slate-50 border border-slate-200 relative">
            <div className="grid grid-cols-1 lg:grid-cols-12 items-center">
              <div className="lg:col-span-6 bg-white p-5 sm:p-10 lg:border-r border-slate-200 space-y-3 sm:space-y-4 z-10">
                <div className="flex items-center gap-1.5">
                  <span className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
                    shop cart
                  </span>
                  <span className="text-xl sm:text-2xl font-bold text-[#e58400] tracking-tight italic">
                    plus
                  </span>
                </div>

                <div className="space-y-1">
                  <h3 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight leading-tight">
                    {t.home.membershipTitle}
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-600 font-medium pt-1">
                    {t.home.membershipSubtitle}
                  </p>
                </div>

                <div>
                  <button
                    onClick={() => onNavigate('shop')}
                    className="px-5 py-2.5 min-h-[42px] bg-[#e58400] hover:bg-[#c76f00] text-white font-bold text-xs sm:text-sm rounded-md transition-colors cursor-pointer"
                  >
                    {t.home.membershipCta}
                  </button>
                </div>
              </div>

              {/* Delivery Boxes & ShopCart Play Card */}
              <div className="lg:col-span-6 p-5 sm:p-8 flex items-center justify-center relative sm:min-h-[220px]">
                <div className="flex items-center justify-center gap-5 sm:gap-7 flex-wrap">
                  <div className="flex flex-col items-center">
                    <div className="w-20 h-16 sm:w-28 sm:h-20 bg-[#d4a373] rounded-sm border border-[#bc8a5f] shadow-md p-2 flex flex-col justify-between">
                      <span className="text-[8px] font-mono font-bold text-slate-900">shop cart</span>
                      <div className="h-0.5 bg-[#bc8a5f] w-full" />
                    </div>
                    <div className="w-28 h-20 sm:w-36 sm:h-24 bg-[#cca379] rounded-sm border border-[#bc8a5f] shadow-lg -mt-3 p-2.5 flex flex-col justify-between">
                      <div className="flex justify-between items-center">
                        <span className="text-[10px] font-bold text-slate-900">shop cart</span>
                        <span className="text-[8px] font-mono bg-slate-50 text-slate-900 px-1 rounded">express</span>
                      </div>
                      <div className="h-1 bg-[#e58400] w-12 rounded" />
                    </div>
                  </div>

                  <div
                    onClick={() => onNavigate('play')}
                    className="w-48 sm:w-56 aspect-[16/10] bg-slate-50 rounded-xl p-3 border border-slate-200 hover:border-[#e58400] shadow-xl flex flex-col justify-between overflow-hidden relative cursor-pointer group transition-colors"
                  >
                    <div className="flex justify-between items-center">
                      <span className="text-[10px] font-bold text-[#e58400]">ShopCart Play</span>
                      <Film className="w-3.5 h-3.5 text-[#e58400]" />
                    </div>
                    <div className="text-left space-y-0.5">
                      <h4 className="text-xs sm:text-sm font-extrabold text-slate-900 tracking-tight">
                        {t.home.demoVideosTitle}
                      </h4>
                      <p className="text-[10px] text-slate-500 line-clamp-1">
                        {demoVideos.length > 0
                          ? `${demoVideos.length} ${t.home.watchAllVideos}`
                          : t.home.demoVideosSubtitle}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#e58400]">
                      <Play className="w-3 h-3 fill-amber-200" />
                      <span>{t.home.watchAllVideos}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="bg-white border-t border-slate-200 py-3 px-3 sm:px-6 grid grid-cols-2 md:grid-cols-4 gap-2.5 sm:gap-4 text-xs font-semibold text-slate-600">
              <div className="flex items-center justify-center gap-2">
                <Truck className="w-4 h-4 text-[#e58400]" />
                <span>{t.home.membershipBenefitDelivery}</span>
              </div>
              <div className="flex items-center justify-center gap-2">
                <Play className="w-4 h-4 text-[#e58400]" />
                <span>{t.home.membershipBenefitVideos}</span>
              </div>
              <div className="flex items-center justify-center gap-2">
                <Tag className="w-4 h-4 text-[#e58400]" />
                <span>{t.home.membershipBenefitDeals}</span>
              </div>
              <div className="flex items-center justify-center gap-2">
                <Headphones className="w-4 h-4 text-[#e58400]" />
                <span>{t.home.membershipBenefitSupport}</span>
              </div>
            </div>
          </div>
        </ScrollReveal>
      </section>

      {/* --------------------------------------------------------------------- */}
      {/* 7. BEST SELLERS / POPULAR PRODUCTS GRID */}
      {/* --------------------------------------------------------------------- */}
      <section className="w-full max-w-full overflow-x-hidden">
        <div className="max-w-7xl mx-auto px-2.5 sm:px-6 lg:px-8 space-y-3 sm:space-y-4">
          <ScrollReveal animation="fade-in" className="flex items-center justify-between">
            <h2 className="text-lg sm:text-xl font-bold text-slate-900">{t.home.featuredBestSellers}</h2>
            <button
              onClick={() => onNavigate('shop')}
              className="text-xs sm:text-sm font-bold text-[#e58400] hover:text-[#c76f00] hover:underline flex items-center gap-1 cursor-pointer"
            >
              <span>{t.home.exploreFullCatalog}</span>
              <span>&rarr;</span>
            </button>
          </ScrollReveal>

          {isLoadingProducts ? (
            <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2 sm:gap-5">
              {[0, 1, 2, 3].map((skeleton) => (
                <div
                  key={skeleton}
                  className="bg-white rounded-lg border border-slate-200 p-4 h-72 animate-pulse flex flex-col justify-between"
                >
                  <div className="aspect-square bg-slate-50 rounded-md" />
                  <div className="space-y-2 pt-2">
                    <div className="h-3 bg-slate-100 rounded w-1/3" />
                    <div className="h-3 bg-slate-100 rounded w-2/3" />
                  </div>
                </div>
              ))}
            </div>
          ) : allProducts.length === 0 ? (
            <div className="bg-white rounded-xl border border-dashed border-slate-200 p-10 text-center space-y-2">
              <ShoppingBag className="w-9 h-9 text-slate-500 mx-auto" />
              <p className="text-sm font-bold text-slate-900">{t.shop.emptyCatalogTitle}</p>
              <p className="text-xs text-slate-600 max-w-md mx-auto">{t.shop.emptyCatalogSubtitle}</p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2 sm:gap-5">
              {allProducts.slice(0, 12).map((prod, idx) => (
                <ScrollReveal
                  key={prod.id}
                  animation="fade-up"
                  delay={idx * 50}
                  className="bg-white rounded-lg border border-slate-200 hover:border-slate-300 p-2 sm:p-4 flex flex-col justify-between transition-all cursor-pointer group"
                >
                  <div onClick={() => onNavigate('product', { productId: prod.id })}>
                    <div className="relative aspect-square w-full bg-slate-50 rounded-md overflow-hidden">
                      <ProductImage
                        product={prod}
                        size="md"
                        showBadge={false}
                        className="!h-full !w-full !rounded-none"
                      />
                      {prod.badge && (
                        <span className="absolute top-1.5 left-1.5 sm:top-2 sm:left-2 bg-slate-50 border border-slate-200 text-slate-900 text-[9px] sm:text-[10px] font-bold px-1.5 sm:px-2 py-0.5 rounded-sm uppercase tracking-wider">
                          {prod.badge}
                        </span>
                      )}
                    </div>

                    <div className="pt-2.5 sm:pt-3 space-y-1">
                      <span className="text-[10px] sm:text-[11px] font-medium text-slate-500 uppercase tracking-wider">
                        {prod.brand}
                      </span>
                      <h3 className="text-xs sm:text-sm font-semibold text-slate-900 line-clamp-2 group-hover:text-[#e58400] transition-colors leading-snug">
                        {prod.name}
                      </h3>

                      <div className="flex items-center gap-1 text-xs text-slate-600 pt-0.5">
                        <div className="flex items-center text-amber-400">
                          {[...Array(5)].map((_, i) => (
                            <Star
                              key={i}
                              className={`w-3 h-3 ${
                                i < Math.round(prod.rating || 5)
                                  ? 'fill-amber-400 text-amber-400'
                                  : 'fill-slate-200 text-slate-300'
                              }`}
                            />
                          ))}
                        </div>
                        <span className="text-[10px] sm:text-[11px] font-mono text-slate-500">
                          ({prod.reviewsCount})
                        </span>
                      </div>

                      <div className="flex items-baseline gap-1.5 sm:gap-2 pt-1">
                        <span className="text-sm sm:text-lg font-bold text-slate-900 tabular-nums">
                          {formatPrice(prod.price)}
                        </span>
                        {prod.originalPrice > prod.price && (
                          <span className="text-[11px] sm:text-xs text-slate-500 line-through tabular-nums">
                            {formatPrice(prod.originalPrice)}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="pt-2.5 sm:pt-3 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    <button
                      onClick={(e) => handleAddToCart(e, prod)}
                      disabled={!prod.inStock}
                      className="w-full py-2 bg-[#2e3338] hover:bg-[#1d2125] text-white disabled:opacity-50 text-[11px] sm:text-xs font-bold rounded-md transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{t.common.addToCart}</span>
                    </button>
                    <button
                      onClick={(e) => handleBuyNowOnWhatsApp(e, prod)}
                      disabled={!prod.inStock}
                      title={t.common.buyNowOnWhatsApp}
                      className="w-full py-2 bg-[#e58400] hover:bg-[#c76f00] text-white disabled:opacity-50 text-[11px] sm:text-xs font-bold rounded-md transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">WhatsApp</span>
                    </button>
                  </div>
                </ScrollReveal>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Verified Offers & Personalized Campaigns */}
      {!isLoadingProducts && allProducts.length > 0 && (
        <PersonalizedOffersSection products={allProducts} onNavigate={onNavigate} />
      )}

      {/* Recently Viewed & Personalized Recommendations */}
      {!isLoadingProducts && allProducts.length > 0 && (
        <RecommendationsSection
          products={allProducts}
          onNavigate={onNavigate}
          onQuickView={onQuickView}
        />
      )}

      {/* PWA Mobile App Download / Install Banner */}
      <section className="w-full max-w-full overflow-x-hidden">
        <div className="max-w-7xl mx-auto px-2.5 sm:px-6 lg:px-8 pb-2">
          <PWAInstallButton variant="banner" />
        </div>
      </section>
    </div>
  );
};
