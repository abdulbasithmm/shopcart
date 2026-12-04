import React, { useState, useEffect, useCallback } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ArrowRight,
  Star,
  Truck,
  ShieldCheck,
  Award,
  Headphones,
  Check,
  RotateCcw,
  Percent,
  Play,
  Tag,
  ShoppingBag,
  Sparkles,
  Zap,
  Heart,
  Share2,
  Film,
  MessageCircle,
  MessageSquare,
  Bookmark,
} from 'lucide-react';
import { Product, PageView, VideoItem, CartItem } from '../types';
import { fetchProducts } from '../services/productService';
import { fetchDemoVideos, toggleVideoLike, toggleVideoSave } from '../services/videoService';
import { ProductVideoPlayer } from '../components/common/ProductVideoPlayer';
import { VideoCommentsPanel } from '../components/common/VideoCommentsPanel';
import { ProductImage } from '../components/common/ProductImage';
import { useCart } from '../context/CartContext';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useLanguage } from '../context/LanguageContext';
import { formatPrice } from '../utils/format';
import { ScrollReveal } from '../components/common/ScrollReveal';
import { PWAInstallButton } from '../components/common/PWAInstallButton';
import { ShareModal } from '../components/common/ShareModal';
import { SharePayload, buildVideoSharePayload, triggerNativeShare } from '../utils/share';

interface HomePageProps {
  onNavigate: (
    page: PageView,
    params?: { productId?: string; category?: string; query?: string; buyNowItem?: CartItem | null }
  ) => void;
  onQuickView: (product: Product) => void;
}

export const HomePage: React.FC<HomePageProps> = ({ onNavigate }) => {
  const { addToCart } = useCart();
  const { user, isAuthenticated } = useAuth();
  const { showToast } = useToast();
  const { t } = useLanguage();

  // Hero Slider State (3000ms auto-slide)
  const [heroSlide, setHeroSlide] = useState(0);
  const [isHeroPaused, setIsHeroPaused] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  // Today's Deals pagination state
  const [dealsPage, setDealsPage] = useState(0);

  // Live Supabase products & demo videos (strictly real catalog — never demo fallbacks)
  const [allProducts, setAllProducts] = useState<Product[]>([]);
  const [isLoadingProducts, setIsLoadingProducts] = useState(true);
  const [demoVideos, setDemoVideos] = useState<VideoItem[]>([]);
  const [isLoadingVideos, setIsLoadingVideos] = useState(false);
  const [savingVideoId, setSavingVideoId] = useState<string | null>(null);
  const [openVideoComments, setOpenVideoComments] = useState<Record<string, boolean>>({});
  const [sharePayload, setSharePayload] = useState<SharePayload | null>(null);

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

  // Auto-play hero slider every 3 seconds (3000ms) unless hovered, focused, touched, or reduced motion
  useEffect(() => {
    if (isHeroPaused || prefersReducedMotion) return;
    const interval = setInterval(() => {
      setHeroSlide((prev) => (prev + 1) % 3);
    }, 3000);
    return () => clearInterval(interval);
  }, [isHeroPaused, prefersReducedMotion]);

  useEffect(() => {
    let isMounted = true;
    async function loadLiveProducts() {
      setIsLoadingProducts(true);
      try {
        const res = await fetchProducts();
        if (isMounted) {
          setAllProducts(res.products || []);
        }
      } catch (err) {
        console.warn('Could not fetch live products for homepage:', err);
        if (isMounted) {
          setAllProducts([]);
        }
      } finally {
        if (isMounted) {
          setIsLoadingProducts(false);
        }
      }
    }
    loadLiveProducts();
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

  const categoryList = [
    { name: 'Mobiles', visualType: 'mobile', label: 'Mobiles' },
    { name: 'Electronics', visualType: 'laptop', label: 'Electronics' },
    { name: 'Fashion', visualType: 'coat', label: 'Fashion' },
    { name: 'Home & Kitchen', visualType: 'chair', label: 'Home & Kitchen' },
    { name: 'Beauty', visualType: 'beauty', label: 'Beauty' },
    { name: 'Toys & Games', visualType: 'toys', label: 'Toys & Games' },
    { name: 'Sports', visualType: 'sports', label: 'Sports' },
  ];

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

  const handlePrevSlide = () => {
    setHeroSlide((prev) => (prev > 0 ? prev - 1 : 2));
  };

  const handleNextSlide = () => {
    setHeroSlide((prev) => (prev < 2 ? prev + 1 : 0));
  };

  const handlePrevDeals = () => {
    setDealsPage((prev) => (prev > 0 ? prev - 1 : totalDealsPages - 1));
  };

  const handleNextDeals = () => {
    setDealsPage((prev) => (prev < totalDealsPages - 1 ? prev + 1 : 0));
  };

  const handleLikeVideo = async (video: VideoItem) => {
    if (!isAuthenticated) {
      showToast(t.videos.signInToLike, 'info');
      onNavigate('login');
      return;
    }

    const res = await toggleVideoLike(video.id);
    if (res.requiresAuth) {
      showToast(t.videos.signInToLike, 'info');
      onNavigate('login');
      return;
    }
    if (!res.success) {
      showToast(res.error || 'Could not update like', 'error');
      return;
    }

    setDemoVideos((prev) =>
      prev.map((v) =>
        v.id === video.id
          ? { ...v, userHasLiked: Boolean(res.liked), likesCount: Number(res.likesCount ?? v.likesCount) }
          : v
      )
    );
  };

  const handleShareVideo = async (video: VideoItem, linkedProduct?: Product | null) => {
    const payload = buildVideoSharePayload({
      videoId: video.id,
      title: video.title,
      description: video.description,
      productId: linkedProduct?.id || video.productId,
      productName: linkedProduct?.name,
    });
    const outcome = await triggerNativeShare(payload);
    if (outcome === 'fallback') {
      setSharePayload(payload);
    }
  };

  const handleToggleHomeComments = (videoId: string) => {
    setOpenVideoComments((prev) => ({
      ...prev,
      [videoId]: !prev[videoId],
    }));
  };

  const handleHomeCommentsCountChange = (videoId: string, nextCount: number) => {
    setDemoVideos((prev) =>
      prev.map((v) => (v.id === videoId ? { ...v, commentsCount: nextCount } : v))
    );
  };

  const handleSaveVideo = async (video: VideoItem) => {
    if (!isAuthenticated) {
      showToast('Please sign in to save videos to your account.', 'info');
      onNavigate('login');
      return;
    }

    if (savingVideoId === video.id) return;
    setSavingVideoId(video.id);

    const res = await toggleVideoSave(video.id);
    setSavingVideoId(null);

    if (res.requiresAuth) {
      showToast('Please sign in to save videos to your account.', 'info');
      onNavigate('login');
      return;
    }

    if (!res.success) {
      showToast(res.error || 'Could not save video to your account.', 'error');
      return;
    }

    setDemoVideos((prev) =>
      prev.map((v) =>
        v.id === video.id
          ? {
              ...v,
              userHasSaved: Boolean(res.saved),
              savesCount:
                typeof res.savesCount === 'number'
                  ? res.savesCount
                  : Math.max(0, Number(v.savesCount || 0) + (res.saved ? 1 : -1)),
            }
          : v
      )
    );
    showToast(
      res.saved ? 'Saved to your account under Saved Videos.' : 'Removed from Saved Videos.',
      'success'
    );
  };

  // Hero showcase items resolved from live catalog
  const heroHeadphones =
    allProducts.find((p) => p.visualType === 'headphones' || p.id === 'deal-prod-1') || allProducts[0];
  const heroWatch =
    allProducts.find((p) => p.visualType === 'watch' || p.id === 'deal-prod-2') || allProducts[1] || allProducts[0];
  const heroBlender =
    allProducts.find((p) => p.visualType === 'blender' || p.id === 'hero-prod-blender') || allProducts[7] || allProducts[0];
  const slide1Left =
    allProducts.find((p) => p.visualType === 'earbuds' || p.id === 'deal-prod-1') || allProducts[0];
  const slide1Right =
    allProducts.find((p) => p.visualType === 'watch' || p.id === 'deal-prod-2') || allProducts[1] || allProducts[0];
  const slide2Left =
    allProducts.find((p) => p.id === 'deal-prod-5' || p.category === 'Home & Kitchen') || allProducts[4] || allProducts[0];
  const slide2Right =
    allProducts.find((p) => p.id === 'deal-prod-3' || p.visualType === 'backpack' || p.category === 'Fashion') ||
    allProducts[2] ||
    allProducts[0];

  return (
    <div className="bg-slate-50 text-white space-y-6 sm:space-y-8 pb-4 sm:pb-8 selection:bg-[#0b5c37] selection:text-white w-full max-w-full overflow-x-hidden">
      {/* --------------------------------------------------------------------- */}
      {/* 1. HERO BANNER + VALUE PROPOSITION FEATURE BAR (FULL-WIDTH GROUP)     */}
      {/* --------------------------------------------------------------------- */}
      <div className="w-full max-w-full overflow-x-hidden space-y-4 sm:space-y-6">
        <section
          aria-roledescription="carousel"
          aria-label="Featured collections"
          onMouseEnter={() => setIsHeroPaused(true)}
          onMouseLeave={() => setIsHeroPaused(false)}
          onFocusCapture={() => setIsHeroPaused(true)}
          onBlurCapture={() => setIsHeroPaused(false)}
          onTouchStart={() => setIsHeroPaused(true)}
          onTouchEnd={() => setIsHeroPaused(false)}
          className="relative overflow-x-hidden bg-slate-50 border-b border-slate-200 w-full max-w-full"
        >
          {/* Full-width Carousel Container */}
          <div className="w-full px-3 sm:px-14 lg:px-16 xl:px-20 pt-6 pb-12 sm:py-9 lg:py-10 relative sm:min-h-[410px] lg:min-h-[440px] flex items-center">
            {/* Left Arrow */}
            <button
              type="button"
              onClick={handlePrevSlide}
              className="hidden sm:flex absolute left-2 sm:left-3 lg:left-4 top-1/2 -translate-y-1/2 z-20 w-10 h-10 lg:w-11 lg:h-11 rounded-full bg-white hover:bg-slate-100 shadow-lg border border-slate-200 items-center justify-center text-slate-600 hover:text-slate-900 cursor-pointer transition-all duration-200 hover:scale-105 active:scale-95"
              aria-label="Previous slide"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>

            {/* Right Arrow */}
            <button
              type="button"
              onClick={handleNextSlide}
              className="hidden sm:flex absolute right-2 sm:right-3 lg:right-4 top-1/2 -translate-y-1/2 z-20 w-10 h-10 lg:w-11 lg:h-11 rounded-full bg-white hover:bg-slate-100 shadow-lg border border-slate-200 items-center justify-center text-slate-600 hover:text-slate-900 cursor-pointer transition-all duration-200 hover:scale-105 active:scale-95"
              aria-label="Next slide"
            >
              <ChevronRight className="w-5 h-5" />
            </button>

            {/* Horizontal Smooth Slide Track */}
            <div className="overflow-hidden w-full">
              <div
                className={`flex ${prefersReducedMotion ? '' : 'transition-transform duration-500 ease-out'}`}
                style={{ transform: `translateX(-${heroSlide * 100}%)` }}
              >
                {/* SLIDE 0 */}
                <div className="w-full shrink-0 grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-8 lg:gap-10 xl:gap-14 items-center">
                  <div className="lg:col-span-6 xl:col-span-5 space-y-4 sm:space-y-5 z-10 min-w-0">
                    <div className="space-y-1">
                      <h1 className="text-2xl sm:text-4xl lg:text-[2.75rem] xl:text-5xl font-extrabold text-slate-900 tracking-tight leading-tight">
                        {t.home.heroSlide1TitleTop}
                      </h1>
                      <div className="text-3xl sm:text-5xl lg:text-6xl font-black text-[#0b5c37] tracking-tight leading-none">
                        {t.home.heroSlide1TitleAccent}
                      </div>
                    </div>

                    <p className="text-sm sm:text-base text-slate-600 max-w-xl font-medium leading-relaxed">
                      {t.home.heroSlide1Subtitle}
                    </p>

                    <div className="flex items-center gap-3 flex-wrap">
                      <button
                        onClick={() => onNavigate('shop')}
                        className="px-6 py-2.5 min-h-[42px] bg-[#0b5c37] hover:bg-[#08482b] text-white font-bold text-xs sm:text-sm rounded-md shadow-md transition-all cursor-pointer inline-flex items-center gap-2"
                      >
                        <span>{t.common.shopNow}</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => onNavigate('shop', { category: 'Electronics' })}
                        className="px-4 py-2.5 min-h-[42px] bg-white hover:bg-slate-100 text-slate-900 font-bold text-xs sm:text-sm rounded-md border border-slate-200 transition-colors cursor-pointer"
                      >
                        {t.home.heroSlide1SecondaryCta}
                      </button>
                    </div>

                    <div className="pt-3.5 flex flex-wrap items-center gap-x-4 gap-y-2 sm:gap-6 text-xs text-slate-600 font-semibold border-t border-slate-200">
                      <div className="flex items-center gap-1.5">
                        <div className="w-5 h-5 rounded-full bg-white border border-slate-200 text-[#0b5c37] flex items-center justify-center text-[10px] shrink-0">
                          <Percent className="w-3 h-3 stroke-[2.5]" />
                        </div>
                        <span>{t.home.heroBadgePrices}</span>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <div className="w-5 h-5 rounded-full bg-white border border-slate-200 text-[#0b5c37] flex items-center justify-center text-[10px] shrink-0">
                          <Check className="w-3 h-3 stroke-[3]" />
                        </div>
                        <span>{t.home.heroBadgeOriginal}</span>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <div className="w-5 h-5 rounded-full bg-white border border-slate-200 text-[#0b5c37] flex items-center justify-center text-[10px] shrink-0">
                          <RotateCcw className="w-3 h-3 stroke-[2.5]" />
                        </div>
                        <span>{t.home.heroBadgeReturns}</span>
                      </div>
                    </div>
                  </div>

                  {/* Right Column: Dark Studio Pedestal Showcase */}
                  <div className="lg:col-span-6 xl:col-span-7 relative flex items-center justify-center lg:justify-end min-w-0">
                    <div className="relative w-full max-w-2xl xl:max-w-[740px] aspect-[3/2] flex items-center justify-center">
                      <svg viewBox="0 0 600 400" className="w-full h-full" fill="none">
                        <ellipse cx="180" cy="330" rx="90" ry="24" fill="#0f172a" opacity="0.08" />
                        <ellipse cx="330" cy="315" rx="80" ry="22" fill="#0f172a" opacity="0.1" />
                        <ellipse cx="460" cy="340" rx="95" ry="25" fill="#0f172a" opacity="0.08" />

                        <path d="M 90 290 L 90 325 C 90 340, 270 340, 270 325 L 270 290 Z" fill="#e2e8f0" />
                        <ellipse cx="180" cy="290" rx="90" ry="20" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1" />

                        <path d="M 250 270 L 250 310 C 250 324, 410 324, 410 310 L 410 270 Z" fill="#e2e8f0" />
                        <ellipse cx="330" cy="270" rx="80" ry="18" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1" />

                        <path d="M 370 300 L 370 335 C 370 350, 550 350, 550 335 L 550 300 Z" fill="#e2e8f0" />
                        <ellipse cx="460" cy="300" rx="90" ry="20" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1" />
                      </svg>

                      {heroHeadphones && (
                        <div
                          onClick={() => onNavigate('product', { productId: heroHeadphones.id })}
                          className="absolute left-[8%] bottom-[26%] w-[30%] max-w-[180px] cursor-pointer hover:scale-105 transition-transform duration-300 drop-shadow-2xl"
                          title={heroHeadphones.name}
                        >
                          <ProductImage product={heroHeadphones} size="sm" showBadge={false} className="!h-auto aspect-square p-1.5 sm:p-2.5 bg-white border border-slate-200" />
                        </div>
                      )}

                      {heroWatch && (
                        <div
                          onClick={() => onNavigate('product', { productId: heroWatch.id })}
                          className="absolute left-[36.5%] bottom-[32%] w-[26%] max-w-[155px] cursor-pointer hover:scale-105 transition-transform duration-300 drop-shadow-2xl z-10"
                          title={heroWatch.name}
                        >
                          <ProductImage product={heroWatch} size="sm" showBadge={false} className="!h-auto aspect-square p-1.5 sm:p-2.5 bg-white border border-slate-200" />
                        </div>
                      )}

                      {heroBlender && (
                        <div
                          onClick={() => onNavigate('product', { productId: heroBlender.id })}
                          className="absolute right-[8%] bottom-[24%] w-[29%] max-w-[175px] cursor-pointer hover:scale-105 transition-transform duration-300 drop-shadow-2xl"
                          title={heroBlender.name}
                        >
                          <ProductImage product={heroBlender} size="sm" showBadge={false} className="!h-auto aspect-square p-1.5 sm:p-2.5 bg-white border border-slate-200" />
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* SLIDE 1 */}
                <div className="w-full shrink-0 grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-8 lg:gap-10 xl:gap-14 items-center">
                  <div className="lg:col-span-6 xl:col-span-5 space-y-4 sm:space-y-5 z-10 min-w-0">
                    <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-white border border-slate-200 text-[#0b5c37] rounded-md text-xs font-bold uppercase tracking-wider">
                      <Zap className="w-3.5 h-3.5 fill-current" />
                      <span>{t.home.heroSlide2Badge}</span>
                    </div>

                    <div className="space-y-1">
                      <h2 className="text-2xl sm:text-4xl lg:text-[2.75rem] xl:text-5xl font-extrabold text-slate-900 tracking-tight leading-tight">
                        {t.home.heroSlide2TitleTop}
                      </h2>
                      <div className="text-3xl sm:text-5xl lg:text-6xl font-black text-[#0b5c37] tracking-tight leading-none">
                        {t.home.heroSlide2TitleAccent}
                      </div>
                    </div>

                    <p className="text-sm sm:text-base text-slate-600 max-w-xl font-medium leading-relaxed">
                      {t.home.heroSlide2Subtitle}
                    </p>

                    <div className="flex items-center gap-3 flex-wrap">
                      <button
                        onClick={() => onNavigate('shop', { category: 'Electronics' })}
                        className="px-6 py-2.5 min-h-[42px] bg-[#0b5c37] hover:bg-[#08482b] text-white font-bold text-xs sm:text-sm rounded-md shadow-md transition-all cursor-pointer inline-flex items-center gap-2"
                      >
                        <span>{t.home.heroSlide2PrimaryCta}</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => onNavigate('shop', { category: 'Mobiles' })}
                        className="px-4 py-2.5 min-h-[42px] bg-white hover:bg-slate-100 text-slate-900 font-bold text-xs sm:text-sm rounded-md border border-slate-200 transition-colors cursor-pointer"
                      >
                        {t.home.heroSlide2SecondaryCta}
                      </button>
                    </div>

                    <div className="pt-3.5 flex flex-wrap items-center gap-x-4 gap-y-2 sm:gap-6 text-xs text-slate-600 font-semibold border-t border-slate-200">
                      <div className="flex items-center gap-1.5">
                        <Truck className="w-4 h-4 text-[#0b5c37] shrink-0" />
                        <span>{t.home.pillarFastDeliveryTitle}</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Award className="w-4 h-4 text-[#0b5c37] shrink-0" />
                        <span>1-Yr Warranty</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <ShieldCheck className="w-4 h-4 text-[#0b5c37] shrink-0" />
                        <span>{t.home.heroBadgeOriginal}</span>
                      </div>
                    </div>
                  </div>

                  <div className="lg:col-span-6 xl:col-span-7 relative flex items-center justify-center lg:justify-end min-w-0">
                    {slide1Left || slide1Right ? (
                      <div className="grid grid-cols-2 gap-3 sm:gap-5 lg:gap-6 w-full max-w-2xl xl:max-w-[680px]">
                        {slide1Left && (
                          <div
                            onClick={() => onNavigate('product', { productId: slide1Left.id })}
                            className="p-3 sm:p-5 lg:p-6 bg-white rounded-xl border border-slate-200 hover:border-slate-400 transition-all cursor-pointer group flex flex-col items-center text-center justify-between space-y-2.5"
                          >
                            <div className="w-24 h-24 sm:w-32 sm:h-32 lg:w-36 lg:h-36 flex items-center justify-center group-hover:scale-105 transition-transform">
                              <ProductImage product={slide1Left} size="sm" showBadge={false} className="!h-full" />
                            </div>
                            <div className="space-y-1 w-full">
                              <span className="block text-xs sm:text-sm font-bold text-slate-900 group-hover:text-[#0b5c37] line-clamp-1">
                                {slide1Left.name}
                              </span>
                              <span className="block text-xs sm:text-sm font-black text-[#0b5c37]">
                                {formatPrice(slide1Left.price)}
                              </span>
                            </div>
                          </div>
                        )}

                        {slide1Right && (
                          <div
                            onClick={() => onNavigate('product', { productId: slide1Right.id })}
                            className="p-3 sm:p-5 lg:p-6 bg-white rounded-xl border border-slate-200 hover:border-slate-400 transition-all cursor-pointer group flex flex-col items-center text-center justify-between space-y-2.5"
                          >
                            <div className="w-24 h-24 sm:w-32 sm:h-32 lg:w-36 lg:h-36 flex items-center justify-center group-hover:scale-105 transition-transform">
                              <ProductImage product={slide1Right} size="sm" showBadge={false} className="!h-full" />
                            </div>
                            <div className="space-y-1 w-full">
                              <span className="block text-xs sm:text-sm font-bold text-slate-900 group-hover:text-[#0b5c37] line-clamp-1">
                                {slide1Right.name}
                              </span>
                              <span className="block text-xs sm:text-sm font-black text-[#0b5c37]">
                                {formatPrice(slide1Right.price)}
                              </span>
                            </div>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="w-full max-w-xl bg-white rounded-xl border border-slate-200 p-6 sm:p-8 text-center space-y-2">
                        <div className="w-12 h-12 rounded-xl bg-slate-100 text-[#0b5c37] flex items-center justify-center mx-auto">
                          <MessageCircle className="w-6 h-6" />
                        </div>
                        <p className="text-sm font-extrabold text-slate-900">{t.shop.emptyCatalogTitle}</p>
                        <p className="text-xs text-slate-600">{t.shop.emptyCatalogSubtitle}</p>
                      </div>
                    )}
                  </div>
                </div>

                {/* SLIDE 2 */}
                <div className="w-full shrink-0 grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-8 lg:gap-10 xl:gap-14 items-center">
                  <div className="lg:col-span-6 xl:col-span-5 space-y-4 sm:space-y-5 z-10 min-w-0">
                    <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-white border border-slate-200 text-amber-400 rounded-md text-xs font-bold uppercase tracking-wider">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>{t.home.heroSlide3Badge}</span>
                    </div>

                    <div className="space-y-1">
                      <h2 className="text-2xl sm:text-4xl lg:text-[2.75rem] xl:text-5xl font-extrabold text-slate-900 tracking-tight leading-tight">
                        {t.home.heroSlide3TitleTop}
                      </h2>
                      <div className="text-3xl sm:text-5xl lg:text-6xl font-black text-[#0b5c37] tracking-tight leading-none">
                        {t.home.heroSlide3TitleAccent}
                      </div>
                    </div>

                    <p className="text-sm sm:text-base text-slate-600 max-w-xl font-medium leading-relaxed">
                      {t.home.heroSlide3Subtitle}
                    </p>

                    <div className="flex items-center gap-3 flex-wrap">
                      <button
                        onClick={() => onNavigate('shop', { category: 'Home & Kitchen' })}
                        className="px-6 py-2.5 min-h-[42px] bg-[#0b5c37] hover:bg-[#08482b] text-white font-bold text-xs sm:text-sm rounded-md shadow-md transition-all cursor-pointer inline-flex items-center gap-2"
                      >
                        <span>{t.home.heroSlide3PrimaryCta}</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => onNavigate('shop', { category: 'Fashion' })}
                        className="px-4 py-2.5 min-h-[42px] bg-white hover:bg-slate-100 text-slate-900 font-bold text-xs sm:text-sm rounded-md border border-slate-200 transition-colors cursor-pointer"
                      >
                        {t.home.heroSlide3SecondaryCta}
                      </button>
                    </div>

                    <div className="pt-3.5 flex flex-wrap items-center gap-x-4 gap-y-2 sm:gap-6 text-xs text-slate-600 font-semibold border-t border-slate-200">
                      <div className="flex items-center gap-1.5">
                        <Check className="w-4 h-4 text-[#0b5c37] shrink-0" />
                        <span>Food-Grade Safe</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <RotateCcw className="w-4 h-4 text-[#0b5c37] shrink-0" />
                        <span>10-Day Exchange</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Percent className="w-4 h-4 text-[#0b5c37] shrink-0" />
                        <span>Special Bundles</span>
                      </div>
                    </div>
                  </div>

                  <div className="lg:col-span-6 xl:col-span-7 relative flex items-center justify-center lg:justify-end min-w-0">
                    {slide2Left || slide2Right ? (
                      <div className="grid grid-cols-2 gap-3 sm:gap-5 lg:gap-6 w-full max-w-2xl xl:max-w-[680px]">
                        {slide2Left && (
                          <div
                            onClick={() => onNavigate('product', { productId: slide2Left.id })}
                            className="p-3 sm:p-5 lg:p-6 bg-white rounded-xl border border-slate-200 hover:border-slate-400 transition-all cursor-pointer group flex flex-col items-center text-center justify-between space-y-2.5"
                          >
                            <div className="w-24 h-24 sm:w-32 sm:h-32 lg:w-36 lg:h-36 flex items-center justify-center group-hover:scale-105 transition-transform">
                              <ProductImage product={slide2Left} size="sm" showBadge={false} className="!h-full" />
                            </div>
                            <div className="space-y-1 w-full">
                              <span className="block text-xs sm:text-sm font-bold text-slate-900 group-hover:text-[#0b5c37] line-clamp-1">
                                {slide2Left.name}
                              </span>
                              <span className="block text-xs sm:text-sm font-black text-[#0b5c37]">
                                {formatPrice(slide2Left.price)}
                              </span>
                            </div>
                          </div>
                        )}

                        {slide2Right && (
                          <div
                            onClick={() => onNavigate('product', { productId: slide2Right.id })}
                            className="p-3 sm:p-5 lg:p-6 bg-white rounded-xl border border-slate-200 hover:border-slate-400 transition-all cursor-pointer group flex flex-col items-center text-center justify-between space-y-2.5"
                          >
                            <div className="w-24 h-24 sm:w-32 sm:h-32 lg:w-36 lg:h-36 flex items-center justify-center group-hover:scale-105 transition-transform">
                              <ProductImage product={slide2Right} size="sm" showBadge={false} className="!h-full" />
                            </div>
                            <div className="space-y-1 w-full">
                              <span className="block text-xs sm:text-sm font-bold text-slate-900 group-hover:text-[#0b5c37] line-clamp-1">
                                {slide2Right.name}
                              </span>
                              <span className="block text-xs sm:text-sm font-black text-[#0b5c37]">
                                {formatPrice(slide2Right.price)}
                              </span>
                            </div>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="w-full max-w-xl bg-white rounded-xl border border-slate-200 p-6 sm:p-8 text-center space-y-2">
                        <div className="w-12 h-12 rounded-xl bg-slate-100 text-amber-400 flex items-center justify-center mx-auto">
                          <Sparkles className="w-6 h-6" />
                        </div>
                        <p className="text-sm font-extrabold text-slate-900">{t.shop.emptyCatalogTitle}</p>
                        <p className="text-xs text-slate-600">{t.shop.emptyCatalogSubtitle}</p>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Dots & mobile prev/next navigation */}
            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-2.5 z-20">
              <button
                type="button"
                onClick={handlePrevSlide}
                className="sm:hidden w-7 h-7 rounded-full bg-white border border-slate-200 flex items-center justify-center text-slate-600 cursor-pointer"
                aria-label="Previous slide"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <div className="flex items-center gap-2">
                {[0, 1, 2].map((idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setHeroSlide(idx)}
                    className={`transition-all duration-300 rounded-full cursor-pointer ${
                      heroSlide === idx
                        ? 'w-7 h-2.5 bg-emerald-400'
                        : 'w-2.5 h-2.5 bg-slate-200 hover:bg-slate-400'
                    }`}
                    aria-label={`Go to slide ${idx + 1}`}
                  />
                ))}
              </div>
              <button
                type="button"
                onClick={handleNextSlide}
                className="sm:hidden w-7 h-7 rounded-full bg-white border border-slate-200 flex items-center justify-center text-slate-600 cursor-pointer"
                aria-label="Next slide"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </section>

        {/* --------------------------------------------------------------------- */}
        {/* 2. VALUE PROPOSITION STRIP (FULL-WIDTH COMPACT BAR)                  */}
        {/* --------------------------------------------------------------------- */}
        <ScrollReveal animation="fade-up" delay={50} className="w-full px-3 sm:px-6 lg:px-10 xl:px-14">
          <div className="bg-white rounded-xl border border-slate-200 px-3 py-3 sm:px-5 sm:py-4 lg:px-6 lg:py-4 grid grid-cols-2 lg:grid-cols-4 gap-x-3 gap-y-3 sm:gap-x-5 sm:gap-y-4 lg:gap-6 lg:divide-x divide-slate-200 items-center">
            <div className="flex items-start sm:items-center gap-2 sm:gap-3 min-w-0">
              <div className="text-[#0b5c37] shrink-0 mt-0.5 sm:mt-0">
                <Truck className="w-5 h-5 sm:w-6 sm:h-6 lg:w-7 lg:h-7 stroke-[1.8]" />
              </div>
              <div className="min-w-0">
                <h4 className="text-xs sm:text-sm font-bold text-slate-900 leading-tight">{t.home.pillarFastDeliveryTitle}</h4>
                <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">{t.home.pillarFastDeliverySub}</p>
              </div>
            </div>

            <div className="flex items-start sm:items-center gap-2 sm:gap-3 lg:pl-6 min-w-0">
              <div className="text-[#0b5c37] shrink-0 mt-0.5 sm:mt-0">
                <ShieldCheck className="w-5 h-5 sm:w-6 sm:h-6 lg:w-7 lg:h-7 stroke-[1.8]" />
              </div>
              <div className="min-w-0">
                <h4 className="text-xs sm:text-sm font-bold text-slate-900 leading-tight">{t.home.pillarUpiTitle}</h4>
                <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">{t.home.pillarUpiSub}</p>
              </div>
            </div>

            <div className="flex items-start sm:items-center gap-2 sm:gap-3 lg:pl-6 min-w-0">
              <div className="text-[#0b5c37] shrink-0 mt-0.5 sm:mt-0">
                <Award className="w-5 h-5 sm:w-6 sm:h-6 lg:w-7 lg:h-7 stroke-[1.8]" />
              </div>
              <div className="min-w-0">
                <h4 className="text-xs sm:text-sm font-bold text-slate-900 leading-tight">{t.home.pillarBrandsTitle}</h4>
                <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">{t.home.pillarBrandsSub}</p>
              </div>
            </div>

            <div className="flex items-start sm:items-center gap-2 sm:gap-3 lg:pl-6 min-w-0">
              <div className="text-[#0b5c37] shrink-0 mt-0.5 sm:mt-0">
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
      {/* 3. SHOP BY CATEGORY */}
      {/* --------------------------------------------------------------------- */}
      <section className="w-full max-w-full overflow-x-hidden">
        <div className="max-w-7xl mx-auto px-2.5 sm:px-6 lg:px-8 space-y-3 sm:space-y-4">
          <ScrollReveal animation="fade-in" className="flex items-center justify-between">
            <h2 className="text-lg sm:text-xl font-bold text-slate-900">{t.home.shopByCategory}</h2>
            <button
              onClick={() => onNavigate('shop')}
              className="text-xs sm:text-sm font-bold text-[#0b5c37] hover:text-[#08482b] hover:underline flex items-center gap-1 cursor-pointer"
            >
              <span>{t.home.seeAll}</span>
              <span>&rarr;</span>
            </button>
          </ScrollReveal>

          <div className="flex md:grid md:grid-cols-7 gap-4 sm:gap-6 overflow-x-auto no-scrollbar touch-pan-x pb-2 md:pb-0 justify-start md:justify-center">
            {categoryList.map((cat, idx) => (
              <ScrollReveal
                key={idx}
                animation="zoom-in"
                delay={idx * 60}
                className="flex flex-col items-center gap-2.5 cursor-pointer group select-none text-center shrink-0 w-20 sm:w-24 md:w-auto"
              >
                <div
                  onClick={() => onNavigate('shop', { category: cat.name })}
                  className="w-20 h-20 sm:w-24 sm:h-24 md:w-28 md:h-28 rounded-full bg-white border border-slate-200 flex items-center justify-center p-3 group-hover:scale-105 group-hover:border-[#0b5c37] group-hover:bg-slate-100 transition-all duration-200"
                >
                  <ProductImage
                    product={{
                      id: `temp-${cat.name}`,
                      name: cat.name,
                      brand: 'Shop Cart',
                      category: cat.name,
                      price: 0,
                      originalPrice: 0,
                      rating: 5,
                      reviewsCount: 0,
                      inStock: true,
                      stockCount: 10,
                      shortDescription: '',
                      fullDescription: '',
                      features: [],
                      specs: {},
                      colors: [{ name: 'Default', hex: '#0b5c37' }],
                      visualType: cat.visualType,
                      accentColor: '#0b5c37',
                      tags: [],
                    }}
                    size="sm"
                    showBadge={false}
                    className="!h-full !p-0 !bg-transparent"
                  />
                </div>
                <span
                  onClick={() => onNavigate('shop', { category: cat.name })}
                  className="text-xs font-semibold text-slate-600 group-hover:text-[#0b5c37] transition-colors"
                >
                  {cat.label}
                </span>
              </ScrollReveal>
            ))}
          </div>
        </div>
      </section>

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
                className="text-xs sm:text-sm font-bold text-[#0b5c37] hover:text-[#08482b] hover:underline flex items-center gap-1 cursor-pointer"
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
                    <div className="relative aspect-square flex items-center justify-center p-1.5 bg-slate-50 rounded-md">
                      <ProductImage product={deal} size="md" showBadge={false} />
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

                      <h3 className="text-xs font-semibold text-slate-900 line-clamp-2 group-hover:text-[#0b5c37] transition-colors leading-snug">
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
                      className="py-2 bg-slate-100 hover:bg-slate-200 text-slate-900 border border-slate-200 disabled:opacity-50 rounded text-[11px] font-bold transition-colors flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <ShoppingBag className="w-3 h-3 shrink-0" />
                      <span className="truncate">{t.common.addToCart}</span>
                    </button>
                    <button
                      onClick={(e) => handleBuyNowOnWhatsApp(e, deal)}
                      disabled={!deal.inStock}
                      title={t.common.buyNowOnWhatsApp}
                      className="py-2 bg-[#0b5c37] hover:bg-[#08482b] text-white disabled:opacity-50 rounded text-[11px] font-bold transition-colors flex items-center justify-center gap-1 cursor-pointer"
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
      {/* 5. REAL SUPABASE DEMO VIDEOS & LIKES SECTION */}
      {/* --------------------------------------------------------------------- */}
      <section className="w-full max-w-full overflow-x-hidden">
        <div className="max-w-7xl mx-auto px-2.5 sm:px-6 lg:px-8 space-y-3 sm:space-y-4">
          <ScrollReveal animation="fade-in" className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-lg sm:text-xl font-bold text-slate-900 flex items-center gap-2">
                <Film className="w-5 h-5 text-[#0b5c37]" />
                <span>{t.home.demoVideosTitle}</span>
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">{t.home.demoVideosSubtitle}</p>
            </div>
            <button
              onClick={() => onNavigate('play')}
              className="text-xs sm:text-sm font-bold text-[#0b5c37] hover:text-[#08482b] hover:underline flex items-center gap-1 cursor-pointer shrink-0"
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
                className="mt-1 inline-flex items-center gap-1.5 px-4 py-2 bg-[#0b5c37] hover:bg-[#08482b] text-white text-xs font-bold rounded-lg transition-colors cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                <span>{t.home.watchAllVideos}</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 items-start">
              {demoVideos.slice(0, 6).map((video) => {
                const linkedProduct =
                  video.product ||
                  (video.productId ? allProducts.find((p) => p.id === video.productId) : undefined);
                const linkedProductImage =
                  linkedProduct?.image || linkedProduct?.images?.[0] || null;
                const discountPct =
                  linkedProduct && linkedProduct.originalPrice > linkedProduct.price && linkedProduct.originalPrice > 0
                    ? Math.round(
                        ((linkedProduct.originalPrice - linkedProduct.price) /
                          linkedProduct.originalPrice) *
                          100
                      )
                    : 0;
                const isCommentsOpen = Boolean(openVideoComments[video.id]);
                const commentsCount = Number(video.commentsCount ?? 0);

                return (
                  <article
                    key={video.id}
                    className="w-full max-w-[390px] sm:max-w-none mx-auto bg-white rounded-2xl border border-slate-200 overflow-hidden hover:border-slate-300 transition-colors flex flex-col"
                  >
                    {/* Clean White 9:16 Video Container */}
                    <div className="bg-white">
                      <ProductVideoPlayer
                        url={video.videoUrl}
                        title={video.title}
                        thumbnailUrl={video.thumbnailUrl}
                        productImageUrl={linkedProductImage}
                        autoLoadWhenVisible={true}
                      />
                    </div>

                    {/* Shopcart-Native Interactions: Like, Comment, Share + Save */}
                    <div className="px-3 py-2.5 bg-white border-t border-slate-200 flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleLikeVideo(video)}
                        aria-pressed={video.userHasLiked}
                        className={`flex-1 min-h-[38px] px-2 py-1 rounded-lg border text-xs font-bold inline-flex items-center justify-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
                          video.userHasLiked
                            ? 'bg-rose-50 border-rose-300 text-rose-700'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <Heart
                          className={`w-3.5 h-3.5 shrink-0 ${
                            video.userHasLiked ? 'fill-rose-500 text-rose-600' : 'text-slate-600'
                          }`}
                        />
                        <span>{video.userHasLiked ? 'Liked' : 'Like'}</span>
                        <span className="tabular-nums text-[11px] opacity-80">{video.likesCount}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleToggleHomeComments(video.id)}
                        aria-expanded={isCommentsOpen}
                        className={`flex-1 min-h-[38px] px-2 py-1 rounded-lg border text-xs font-bold inline-flex items-center justify-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
                          isCommentsOpen
                            ? 'bg-emerald-50 border-[#0b5c37] text-[#0b5c37]'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                        <span>Comment</span>
                        <span className="tabular-nums text-[11px] opacity-80">{commentsCount}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleShareVideo(video, linkedProduct || null)}
                        className="flex-1 min-h-[38px] px-2 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 inline-flex items-center justify-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Share2 className="w-3.5 h-3.5 shrink-0 text-[#0b5c37]" />
                        <span>{t.common.share}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleSaveVideo(video)}
                        disabled={savingVideoId === video.id}
                        aria-pressed={Boolean(video.userHasSaved)}
                        aria-label={video.userHasSaved ? 'Remove from saved videos' : 'Save video'}
                        title={video.userHasSaved ? 'Saved' : 'Save video'}
                        className={`w-9 min-h-[38px] rounded-lg border inline-flex items-center justify-center transition-colors cursor-pointer shrink-0 disabled:opacity-60 ${
                          video.userHasSaved
                            ? 'bg-emerald-50 border-[#0b5c37] text-[#0b5c37]'
                            : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <Bookmark
                          className={`w-3.5 h-3.5 ${
                            video.userHasSaved ? 'fill-[#0b5c37] text-[#0b5c37]' : ''
                          }`}
                        />
                      </button>
                    </div>

                    {/* Video Title, Linked Product Info & ORDER NOW CTA */}
                    <div className="px-3.5 pb-3.5 space-y-3">
                      <div className="space-y-0.5">
                        <h3 className="text-sm font-bold text-slate-900 line-clamp-2 leading-snug">
                          {video.title}
                        </h3>
                        {video.description && (
                          <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                            {video.description}
                          </p>
                        )}
                      </div>

                      {linkedProduct && (
                        <div
                          onClick={() => onNavigate('product', { productId: linkedProduct.id })}
                          className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 hover:border-[#0b5c37] transition-colors flex items-center gap-3 cursor-pointer"
                        >
                          <div className="w-12 h-12 rounded-lg bg-white border border-slate-200 p-1 flex items-center justify-center shrink-0 overflow-hidden">
                            <ProductImage
                              product={linkedProduct}
                              size="sm"
                              showBadge={false}
                              className="max-h-full max-w-full !bg-transparent !p-0"
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-[#0b5c37] block">
                              {t.videos.featuredProduct}
                            </span>
                            <p className="text-xs font-bold text-slate-900 truncate">
                              {linkedProduct.name}
                            </p>
                            <div className="flex items-baseline flex-wrap gap-x-1.5 gap-y-0.5 mt-0.5">
                              <span className="text-sm font-extrabold text-slate-900 tabular-nums">
                                {formatPrice(linkedProduct.price)}
                              </span>
                              {linkedProduct.originalPrice > linkedProduct.price && (
                                <span className="text-[11px] text-slate-500 line-through tabular-nums">
                                  {formatPrice(linkedProduct.originalPrice)}
                                </span>
                              )}
                              {discountPct > 0 && (
                                <span className="text-[11px] font-bold text-[#0b5c37] tabular-nums">
                                  {discountPct}% off
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          if (!linkedProduct) {
                            onNavigate('shop');
                          } else if (linkedProduct.inStock) {
                            onNavigate('checkout', {
                              buyNowItem: {
                                product: linkedProduct,
                                quantity: 1,
                                selectedColor: linkedProduct.colors?.[0]?.name,
                                selectedSize: linkedProduct.sizes?.[0],
                              },
                            });
                          } else {
                            onNavigate('product', { productId: linkedProduct.id });
                          }
                        }}
                        className="w-full min-h-[42px] px-4 py-2.5 rounded-lg bg-[#0b5c37] hover:bg-[#08482b] text-white text-xs font-extrabold uppercase tracking-wider inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                      >
                        <ShoppingBag className="w-4 h-4" />
                        <span>ORDER NOW</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {/* Inline Local Comments Panel Directly Below Video */}
                    <VideoCommentsPanel
                      videoId={video.id}
                      isOpen={isCommentsOpen}
                      compact={true}
                      onRequireSignIn={() => onNavigate('login')}
                      onCommentsCountChange={handleHomeCommentsCountChange}
                    />
                  </article>
                );
              })}
            </div>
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
                  <span className="text-xl sm:text-2xl font-bold text-[#0b5c37] tracking-tight italic">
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
                    className="px-5 py-2.5 min-h-[42px] bg-[#0b5c37] hover:bg-[#08482b] text-white font-bold text-xs sm:text-sm rounded-md transition-colors cursor-pointer"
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
                      <div className="h-1 bg-[#0b5c37] w-12 rounded" />
                    </div>
                  </div>

                  <div
                    onClick={() => onNavigate('play')}
                    className="w-48 sm:w-56 aspect-[16/10] bg-slate-50 rounded-xl p-3 border border-slate-200 hover:border-[#0b5c37] shadow-xl flex flex-col justify-between overflow-hidden relative cursor-pointer group transition-colors"
                  >
                    <div className="flex justify-between items-center">
                      <span className="text-[10px] font-bold text-[#0b5c37]">ShopCart Play</span>
                      <Film className="w-3.5 h-3.5 text-[#0b5c37]" />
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
                    <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#0b5c37]">
                      <Play className="w-3 h-3 fill-emerald-400" />
                      <span>{t.home.watchAllVideos}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="bg-white border-t border-slate-200 py-3 px-3 sm:px-6 grid grid-cols-2 md:grid-cols-4 gap-2.5 sm:gap-4 text-xs font-semibold text-slate-600">
              <div className="flex items-center justify-center gap-2">
                <Truck className="w-4 h-4 text-[#0b5c37]" />
                <span>{t.home.membershipBenefitDelivery}</span>
              </div>
              <div className="flex items-center justify-center gap-2">
                <Play className="w-4 h-4 text-[#0b5c37]" />
                <span>{t.home.membershipBenefitVideos}</span>
              </div>
              <div className="flex items-center justify-center gap-2">
                <Tag className="w-4 h-4 text-[#0b5c37]" />
                <span>{t.home.membershipBenefitDeals}</span>
              </div>
              <div className="flex items-center justify-center gap-2">
                <Headphones className="w-4 h-4 text-[#0b5c37]" />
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
              className="text-xs sm:text-sm font-bold text-[#0b5c37] hover:text-[#08482b] hover:underline flex items-center gap-1 cursor-pointer"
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
                    <div className="relative aspect-square flex items-center justify-center bg-slate-50 rounded-md p-1.5 sm:p-2">
                      <ProductImage product={prod} size="md" showBadge={false} />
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
                      <h3 className="text-xs sm:text-sm font-semibold text-slate-900 line-clamp-2 group-hover:text-[#0b5c37] transition-colors leading-snug">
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
                      className="w-full py-2 bg-slate-100 hover:bg-slate-200 text-slate-900 border border-slate-200 disabled:opacity-50 text-[11px] sm:text-xs font-bold rounded-md transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{t.common.addToCart}</span>
                    </button>
                    <button
                      onClick={(e) => handleBuyNowOnWhatsApp(e, prod)}
                      disabled={!prod.inStock}
                      title={t.common.buyNowOnWhatsApp}
                      className="w-full py-2 bg-[#0b5c37] hover:bg-[#08482b] text-white disabled:opacity-50 text-[11px] sm:text-xs font-bold rounded-md transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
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

      {/* PWA Mobile App Download / Install Banner */}
      <section className="w-full max-w-full overflow-x-hidden">
        <div className="max-w-7xl mx-auto px-2.5 sm:px-6 lg:px-8 pb-2">
          <PWAInstallButton variant="banner" />
        </div>
      </section>

      {/* Social Share Fallback Modal */}
      <ShareModal payload={sharePayload} onClose={() => setSharePayload(null)} />
    </div>
  );
};
