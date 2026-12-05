import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Heart,
  MessageSquare,
  Share2,
  ShoppingBag,
  X,
} from 'lucide-react';
import { CartItem, PageView, Product, VideoItem } from '../../types';
import { recordVideoShare, toggleVideoLike } from '../../services/videoService';
import { ProductImage } from './ProductImage';
import { ProductVideoPlayer } from './ProductVideoPlayer';
import { VideoCommentsPanel } from './VideoCommentsPanel';
import { ShareModal } from './ShareModal';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useLanguage } from '../../context/LanguageContext';
import { formatPrice } from '../../utils/format';
import {
  SharePayload,
  buildVideoSharePayload,
  triggerNativeShare,
} from '../../utils/share';

interface ReelsFeedProps {
  videos: VideoItem[];
  products: Product[];
  onVideosChange: React.Dispatch<React.SetStateAction<VideoItem[]>>;
  onNavigate: (
    page: PageView,
    params?: {
      productId?: string;
      category?: string;
      tab?: string;
      buyNowItem?: CartItem | null;
    }
  ) => void;
  /** Optional controlled active index (used for URL ?video=... sync on mobile) */
  activeIndex?: number;
  onActiveIndexChange?: (index: number) => void;
  /** Initial video id to open comments on if ?comments=1 is set */
  initialOpenCommentsVideoId?: string | null;
  /** Visual variant: 'homepage' embeds neatly inside HomePage; 'fullpage' gives full-screen mobile Reels */
  variant?: 'homepage' | 'fullpage';
  /** Optional cap on items shown on homepage desktop grid (defaults to all) */
  desktopMaxItems?: number;
}

function getDiscountPercent(price: number, originalPrice: number): number {
  if (!Number.isFinite(price) || !Number.isFinite(originalPrice) || originalPrice <= price || originalPrice <= 0) {
    return 0;
  }
  return Math.round(((originalPrice - price) / originalPrice) * 100);
}

/**
 * Matches mobile (< 768px) vs desktop (>= 768px) so ONLY ONE video DOM tree mounts at a time:
 * - Mobile (< 768px): Full-screen vertical snap-scrolling Reels experience.
 * - Desktop (>= 768px): Clean responsive multi-column video card grid (never forces mobile Reels scroll).
 */
function useIsMobileViewport(): boolean {
  const [isMobile, setIsMobile] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(max-width: 767px)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(max-width: 767px)');
    setIsMobile(mq.matches);
    const handler = (e: MediaQueryListEvent) => setIsMobile(e.matches);
    mq.addEventListener?.('change', handler);
    return () => mq.removeEventListener?.('change', handler);
  }, []);

  return isMobile;
}

export const ReelsFeed: React.FC<ReelsFeedProps> = ({
  videos,
  products,
  onVideosChange,
  onNavigate,
  activeIndex: controlledIndex,
  onActiveIndexChange,
  initialOpenCommentsVideoId = null,
  variant = 'fullpage',
  desktopMaxItems,
}) => {
  const { isAuthenticated } = useAuth();
  const { showToast } = useToast();
  const { t } = useLanguage();
  const isMobile = useIsMobileViewport();

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const slideRefs = useRef<Array<HTMLElement | null>>([]);
  const desktopCardRefs = useRef<Array<HTMLDivElement | null>>([]);
  const isProgrammaticScrollRef = useRef(false);
  const hasInitialSyncedRef = useRef(false);

  const [internalIndex, setInternalIndex] = useState(0);
  const activeIdx = typeof controlledIndex === 'number' ? controlledIndex : internalIndex;

  const [likingId, setLikingId] = useState<string | null>(null);
  const [openCommentsIds, setOpenCommentsIds] = useState<Record<string, boolean>>(() =>
    initialOpenCommentsVideoId ? { [initialOpenCommentsVideoId]: true } : {}
  );
  const [mobileCommentsVideoId, setMobileCommentsVideoId] = useState<string | null>(
    initialOpenCommentsVideoId
  );
  const [shareState, setShareState] = useState<{ videoId: string; payload: SharePayload } | null>(null);

  const setActive = (nextIdx: number) => {
    const clamped = Math.max(0, Math.min(videos.length - 1, nextIdx));
    if (typeof controlledIndex !== 'number') {
      setInternalIndex(clamped);
    }
    onActiveIndexChange?.(clamped);
  };

  useEffect(() => {
    if (initialOpenCommentsVideoId) {
      setOpenCommentsIds((prev) => ({ ...prev, [initialOpenCommentsVideoId]: true }));
      setMobileCommentsVideoId(initialOpenCommentsVideoId);
    }
  }, [initialOpenCommentsVideoId]);

  const scrollToIndex = (index: number, behavior: ScrollBehavior = 'smooth') => {
    const target = slideRefs.current[index];
    const root = scrollContainerRef.current;
    if (!target || !root) return;
    isProgrammaticScrollRef.current = true;
    root.scrollTo({
      top: target.offsetTop - root.offsetTop,
      behavior,
    });
    window.setTimeout(() => {
      isProgrammaticScrollRef.current = false;
    }, 450);
  };

  useEffect(() => {
    if (typeof controlledIndex !== 'number' || videos.length === 0) return;
    if (isMobile) {
      const root = scrollContainerRef.current;
      const target = slideRefs.current[controlledIndex];
      if (!root || !target) return;
      const delta = Math.abs(root.scrollTop - (target.offsetTop - root.offsetTop));
      if (delta > 40) {
        const behavior: ScrollBehavior = hasInitialSyncedRef.current ? 'smooth' : 'auto';
        scrollToIndex(controlledIndex, behavior);
      }
      hasInitialSyncedRef.current = true;
    } else if (!hasInitialSyncedRef.current && controlledIndex > 0) {
      const card = desktopCardRefs.current[controlledIndex];
      if (card) {
        card.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      hasInitialSyncedRef.current = true;
    }
  }, [isMobile, controlledIndex, videos.length]);

  // Mobile vertical Reels IntersectionObserver: auto-play visible Reel, pause inactive Reels
  useEffect(() => {
    if (!isMobile) return;
    const root = scrollContainerRef.current;
    if (!root || videos.length === 0 || typeof IntersectionObserver === 'undefined') return;

    const ratios = new Map<number, number>();
    const observer = new IntersectionObserver(
      (entries) => {
        if (isProgrammaticScrollRef.current) return;
        for (const entry of entries) {
          const idx = Number((entry.target as HTMLElement).dataset.reelIndex);
          if (Number.isFinite(idx)) {
            ratios.set(idx, entry.isIntersecting ? entry.intersectionRatio : 0);
          }
        }
        let bestIdx = -1;
        let bestRatio = 0.55;
        ratios.forEach((ratio, idx) => {
          if (ratio >= bestRatio) {
            bestRatio = ratio;
            bestIdx = idx;
          }
        });
        if (bestIdx >= 0 && bestIdx !== activeIdx) {
          setActive(bestIdx);
        }
      },
      {
        root,
        threshold: [0.25, 0.55, 0.75],
      }
    );

    slideRefs.current.forEach((el) => {
      if (el) observer.observe(el);
    });

    return () => observer.disconnect();
  }, [isMobile, videos.length, activeIdx]);

  const handleStep = (delta: number) => {
    if (videos.length <= 1) return;
    const next = Math.max(0, Math.min(videos.length - 1, activeIdx + delta));
    setActive(next);
    scrollToIndex(next, 'smooth');
  };

  const handleToggleLike = async (video: VideoItem) => {
    if (!isAuthenticated) {
      showToast(t.videos.signInToLike, 'info');
      onNavigate('login');
      return;
    }
    if (likingId === video.id) return;
    setLikingId(video.id);

    const prevLiked = video.userHasLiked;
    const prevCount = video.likesCount;

    const res = await toggleVideoLike(video.id);
    setLikingId(null);

    if (res.requiresAuth) {
      showToast(t.videos.signInToLike, 'info');
      onNavigate('login');
      return;
    }
    if (!res.success) {
      onVideosChange((prev) =>
        prev.map((v) =>
          v.id === video.id ? { ...v, userHasLiked: prevLiked, likesCount: prevCount } : v
        )
      );
      showToast(res.error || 'Could not update like in database.', 'error');
      return;
    }

    onVideosChange((prev) =>
      prev.map((v) =>
        v.id === video.id
          ? {
              ...v,
              userHasLiked: Boolean(res.liked),
              likesCount: Number(res.likesCount ?? v.likesCount),
            }
          : v
      )
    );
  };

  const handleToggleComments = (videoId: string) => {
    setOpenCommentsIds((prev) => ({
      ...prev,
      [videoId]: !prev[videoId],
    }));
  };

  const handleCommentsCountChange = (videoId: string, nextCount: number) => {
    onVideosChange((prev) =>
      prev.map((v) => (v.id === videoId ? { ...v, commentsCount: nextCount } : v))
    );
  };

  const persistShareEvent = async (
    videoId: string,
    channel: 'native' | 'copy' | 'whatsapp' | 'telegram' | 'facebook' | 'x' | 'email' | 'modal'
  ) => {
    const res = await recordVideoShare(videoId, channel);
    if (res.success && typeof res.sharesCount === 'number') {
      onVideosChange((prev) =>
        prev.map((v) => (v.id === videoId ? { ...v, sharesCount: res.sharesCount } : v))
      );
    }
  };

  const handleShareVideo = async (video: VideoItem, product?: Product | null) => {
    const payload = buildVideoSharePayload({
      videoId: video.id,
      title: video.title,
      description: video.description,
      productId: product?.id || video.productId,
      productName: product?.name,
    });
    const outcome = await triggerNativeShare(payload);
    if (outcome === 'shared') {
      void persistShareEvent(video.id, 'native');
    } else if (outcome === 'fallback') {
      setShareState({ videoId: video.id, payload });
    }
  };

  const handleOrderNow = (product: Product | null) => {
    if (!product) {
      onNavigate('shop');
      return;
    }
    if (product.inStock) {
      onNavigate('checkout', {
        buyNowItem: {
          product,
          quantity: 1,
          selectedColor: product.colors?.[0]?.name,
          selectedSize: product.sizes?.[0],
        },
      });
    } else {
      onNavigate('product', { productId: product.id });
    }
  };

  // Shared card renderer used in Desktop Responsive Grid (and embedded homepage variant)
  const renderVideoCard = (
    video: VideoItem,
    opts: { isSlideActive: boolean; autoPlayWhenActive: boolean; isDesktopGrid: boolean }
  ) => {
    const linkedProduct: Product | null =
      video.product || (video.productId ? products.find((p) => p.id === video.productId) || null : null);
    const linkedProductImage = linkedProduct?.image || linkedProduct?.images?.[0] || null;
    const discountPct = linkedProduct
      ? getDiscountPercent(linkedProduct.price, linkedProduct.originalPrice)
      : 0;
    const isCommentsOpen = Boolean(openCommentsIds[video.id]);
    const commentsCount = Number(video.commentsCount ?? 0);

    return (
      <article className="w-full bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs flex flex-col">
        {/* Native HTML5 Video Player (or clean YouTube/external embed) */}
        <div className="bg-slate-950">
          <ProductVideoPlayer
            url={video.videoUrl}
            title={video.title}
            thumbnailUrl={video.thumbnailUrl}
            productImageUrl={linkedProductImage}
            isActive={opts.isSlideActive}
            autoPlayWhenActive={opts.autoPlayWhenActive}
            autoLoadWhenVisible={true}
          />
        </div>

        {/* ONLY Shopcart's 3 Native Interactions: Like, Comment, Share */}
        <div className="px-3 py-2.5 bg-white border-t border-slate-200 grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => handleToggleLike(video)}
            disabled={likingId === video.id}
            aria-pressed={video.userHasLiked}
            className={`min-h-[40px] px-2 py-1.5 rounded-lg border text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60 ${
              video.userHasLiked
                ? 'bg-rose-50 border-rose-300 text-rose-700'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Heart
              className={`w-4 h-4 shrink-0 ${
                video.userHasLiked ? 'fill-rose-500 text-rose-600' : 'text-slate-600'
              }`}
            />
            <span>{video.userHasLiked ? 'Liked' : 'Like'}</span>
            <span className="tabular-nums text-[11px] opacity-80">{video.likesCount}</span>
          </button>

          <button
            type="button"
            onClick={() => handleToggleComments(video.id)}
            aria-expanded={isCommentsOpen}
            className={`min-h-[40px] px-2 py-1.5 rounded-lg border text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              isCommentsOpen
                ? 'bg-emerald-50 border-[#0b5c37] text-[#0b5c37]'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <MessageSquare className="w-4 h-4 shrink-0" />
            <span>Comment</span>
            <span className="tabular-nums text-[11px] opacity-80">{commentsCount}</span>
          </button>

          <button
            type="button"
            onClick={() => handleShareVideo(video, linkedProduct)}
            className="min-h-[40px] px-2 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Share2 className="w-4 h-4 shrink-0 text-[#0b5c37]" />
            <span>{t.common.share}</span>
            {Number(video.sharesCount || 0) > 0 && (
              <span className="tabular-nums text-[11px] opacity-80">
                {video.sharesCount}
              </span>
            )}
          </button>
        </div>

        {/* Video Caption, Associated Shopcart Product & ORDER NOW CTA */}
        <div className="px-3.5 pb-3.5 space-y-3 flex-1 flex flex-col justify-between">
          <div className="space-y-3">
            <div className="space-y-0.5">
              <h3 className="text-sm sm:text-base font-bold text-slate-900 leading-snug line-clamp-2">
                {video.title}
              </h3>
              {video.description && (
                <p className="text-xs text-slate-600 leading-relaxed line-clamp-2">
                  {video.description}
                </p>
              )}
            </div>

            {linkedProduct && (
              <div
                onClick={() => onNavigate('product', { productId: linkedProduct.id })}
                className="rounded-xl border border-slate-200 bg-slate-50 hover:border-[#0b5c37] transition-colors p-2.5 flex items-center gap-3 cursor-pointer group"
              >
                <div className="w-14 h-14 rounded-lg bg-white border border-slate-200 flex items-center justify-center shrink-0 overflow-hidden">
                  <ProductImage
                    product={linkedProduct}
                    size="sm"
                    showBadge={false}
                    className="!h-full !w-full !rounded-none !bg-transparent !p-0"
                  />
                </div>

                <div className="min-w-0 flex-1 space-y-0.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#0b5c37] block">
                    {t.videos.featuredProduct}
                  </span>
                  <p className="text-xs sm:text-sm font-bold text-slate-900 group-hover:text-[#0b5c37] transition-colors line-clamp-1">
                    {linkedProduct.name}
                  </p>
                  <div className="flex items-baseline flex-wrap gap-x-2 gap-y-0.5">
                    <span className="text-sm sm:text-base font-extrabold text-slate-900 tabular-nums">
                      {formatPrice(linkedProduct.price)}
                    </span>
                    {linkedProduct.originalPrice > linkedProduct.price && (
                      <span className="text-xs text-slate-500 line-through tabular-nums">
                        {formatPrice(linkedProduct.originalPrice)}
                      </span>
                    )}
                    {discountPct > 0 && (
                      <span className="text-xs font-bold text-[#0b5c37] tabular-nums">
                        {discountPct}% off
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => handleOrderNow(linkedProduct)}
            className="w-full min-h-[42px] px-4 py-2 rounded-lg bg-[#0b5c37] hover:bg-[#08482b] text-white text-xs sm:text-sm font-extrabold uppercase tracking-wider inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <ShoppingBag className="w-4 h-4" />
            <span>ORDER NOW</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        {/* Inline Shopcart Comments Panel Directly Below Video */}
        <VideoCommentsPanel
          videoId={video.id}
          isOpen={isCommentsOpen}
          compact={opts.isDesktopGrid || variant === 'homepage'}
          onRequireSignIn={() => onNavigate('login')}
          onCommentsCountChange={handleCommentsCountChange}
        />
      </article>
    );
  };

  // =========================================================================
  // DESKTOP LAYOUT (>= 768px): Clean responsive multi-column video card grid
  // Never forces mobile full-screen vertical Reels scrolling on desktop.
  // =========================================================================
  if (!isMobile) {
    const displayedDesktopVideos =
      typeof desktopMaxItems === 'number' && desktopMaxItems > 0
        ? videos.slice(0, desktopMaxItems)
        : videos;

    return (
      <div className="w-full">
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-6 items-start">
          {displayedDesktopVideos.map((video, idx) => (
            <div
              key={video.id}
              ref={(el) => {
                desktopCardRefs.current[idx] = el;
              }}
              className="w-full"
            >
              {renderVideoCard(video, {
                isSlideActive: true,
                autoPlayWhenActive: false,
                isDesktopGrid: true,
              })}
            </div>
          ))}
        </div>

        <ShareModal
          payload={shareState?.payload || null}
          onClose={() => setShareState(null)}
          onShareComplete={(channel) => {
            if (shareState?.videoId) {
              void persistShareEvent(shareState.videoId, channel);
            }
          }}
        />
      </div>
    );
  }

  // =========================================================================
  // MOBILE FULL-SCREEN REELS EXPERIENCE (< 768px on Play page)
  // Full available screen above MobileBottomNav, vertical snap-scroll,
  // right-side vertical Like/Comment/Share column, bottom product + ORDER NOW.
  // =========================================================================
  if (variant === 'fullpage') {
    const activeCommentVideo = mobileCommentsVideoId
      ? videos.find((v) => v.id === mobileCommentsVideoId) || null
      : null;

    return (
      <div className="fixed inset-x-0 top-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom,0px))] z-30 bg-black overflow-hidden">
        <div
          ref={scrollContainerRef}
          data-reels-scroll="true"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              handleStep(1);
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              handleStep(-1);
            }
          }}
          aria-label="Shopcart full-screen vertical Reels feed"
          className="h-full w-full overflow-y-auto snap-y snap-mandatory scroll-smooth overscroll-y-contain no-scrollbar focus:outline-none"
        >
          {videos.map((video, idx) => {
            const linkedProduct: Product | null =
              video.product ||
              (video.productId ? products.find((p) => p.id === video.productId) || null : null);
            const linkedProductImage = linkedProduct?.image || linkedProduct?.images?.[0] || null;
            const discountPct = linkedProduct
              ? getDiscountPercent(linkedProduct.price, linkedProduct.originalPrice)
              : 0;
            const commentsCount = Number(video.commentsCount ?? 0);
            const isSlideActive = idx === activeIdx;

            return (
              <section
                key={video.id}
                data-reel-index={idx}
                ref={(el) => {
                  slideRefs.current[idx] = el;
                }}
                className="relative w-full h-full shrink-0 snap-start snap-always flex flex-col bg-black overflow-hidden"
              >
                {/* Full-bleed Video Stage — unobstructed video controls + floating right-side Shopcart actions */}
                <div className="relative flex-1 min-h-0 w-full bg-black overflow-hidden">
                  <ProductVideoPlayer
                    url={video.videoUrl}
                    title={video.title}
                    thumbnailUrl={video.thumbnailUrl}
                    productImageUrl={linkedProductImage}
                    isActive={isSlideActive}
                    autoPlayWhenActive={true}
                    autoLoadWhenVisible={true}
                    fullBleed={true}
                  />

                  {/* Subtle top-left reel counter */}
                  {videos.length > 1 && (
                    <div className="pointer-events-none absolute top-[calc(0.75rem+env(safe-area-inset-top,0px))] left-3 z-20 px-2.5 py-1 rounded-full bg-black/55 backdrop-blur-xs border border-white/10 text-white/95 text-[11px] font-bold tabular-nums">
                      {idx + 1} / {videos.length}
                    </div>
                  )}

                  {/* Right-Side Vertical Shopcart Action Column (Like, Comment, Share — no duplicates) */}
                  <div
                    data-no-swipe="true"
                    className="absolute right-2.5 bottom-24 z-30 flex flex-col items-center gap-4"
                  >
                    <button
                      type="button"
                      onClick={() => handleToggleLike(video)}
                      disabled={likingId === video.id}
                      aria-label={video.userHasLiked ? 'Unlike video' : 'Like video'}
                      aria-pressed={video.userHasLiked}
                      className="flex flex-col items-center gap-1 cursor-pointer disabled:opacity-60 focus:outline-none group"
                    >
                      <span
                        className={`w-11 h-11 rounded-full flex items-center justify-center backdrop-blur-md border transition-transform active:scale-90 shadow-lg ${
                          video.userHasLiked
                            ? 'bg-rose-600/90 border-rose-400/60 text-white'
                            : 'bg-black/55 border-white/20 text-white group-hover:bg-black/75'
                        }`}
                      >
                        <Heart
                          className={`w-5 h-5 ${
                            video.userHasLiked ? 'fill-white text-white' : 'text-white'
                          }`}
                        />
                      </span>
                      <span className="text-[11px] font-bold text-white tabular-nums drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
                        {video.likesCount}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setMobileCommentsVideoId(video.id)}
                      aria-label="Open comments"
                      className="flex flex-col items-center gap-1 cursor-pointer focus:outline-none group"
                    >
                      <span className="w-11 h-11 rounded-full bg-black/55 group-hover:bg-black/75 backdrop-blur-md border border-white/20 text-white flex items-center justify-center transition-transform active:scale-90 shadow-lg">
                        <MessageSquare className="w-5 h-5 text-white" />
                      </span>
                      <span className="text-[11px] font-bold text-white tabular-nums drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
                        {commentsCount}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleShareVideo(video, linkedProduct)}
                      aria-label="Share video"
                      className="flex flex-col items-center gap-1 cursor-pointer focus:outline-none group"
                    >
                      <span className="w-11 h-11 rounded-full bg-black/55 group-hover:bg-black/75 backdrop-blur-md border border-white/20 text-white flex items-center justify-center transition-transform active:scale-90 shadow-lg">
                        <Share2 className="w-5 h-5 text-white" />
                      </span>
                      <span className="text-[11px] font-bold text-white tabular-nums drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
                        {Number(video.sharesCount || 0) > 0 ? video.sharesCount : t.common.share}
                      </span>
                    </button>
                  </div>
                </div>

                {/* Bottom Product Details + ORDER NOW Strip (cleanly below video controls, above MobileBottomNav) */}
                <div
                  data-no-swipe="true"
                  className="shrink-0 bg-slate-950/95 border-t border-white/10 px-3 py-2.5 space-y-2"
                >
                  <div className="min-w-0">
                    <h2 className="text-xs font-bold text-white leading-snug line-clamp-1">
                      {video.title}
                    </h2>
                    {video.description && (
                      <p className="text-[11px] text-slate-300 leading-snug line-clamp-1 mt-0.5">
                        {video.description}
                      </p>
                    )}
                  </div>

                  {linkedProduct ? (
                    <div className="flex items-center justify-between gap-2.5">
                      <button
                        type="button"
                        onClick={() => onNavigate('product', { productId: linkedProduct.id })}
                        className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer group"
                      >
                        <div className="w-11 h-11 rounded-lg bg-white border border-white/15 flex items-center justify-center shrink-0 overflow-hidden">
                          <ProductImage
                            product={linkedProduct}
                            size="sm"
                            showBadge={false}
                            className="!h-full !w-full !rounded-none !bg-transparent !p-0"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-white group-hover:text-emerald-300 transition-colors line-clamp-1">
                            {linkedProduct.name}
                          </p>
                          <div className="flex items-baseline gap-1.5 flex-wrap">
                            <span className="text-sm font-extrabold text-emerald-400 tabular-nums">
                              {formatPrice(linkedProduct.price)}
                            </span>
                            {linkedProduct.originalPrice > linkedProduct.price && (
                              <span className="text-[11px] text-slate-400 line-through tabular-nums">
                                {formatPrice(linkedProduct.originalPrice)}
                              </span>
                            )}
                            {discountPct > 0 && (
                              <span className="text-[10px] font-bold text-emerald-300 tabular-nums">
                                {discountPct}% off
                              </span>
                            )}
                          </div>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleOrderNow(linkedProduct)}
                        className="shrink-0 min-h-[40px] px-3.5 py-2 rounded-lg bg-[#0b5c37] hover:bg-[#08482b] active:scale-95 text-white text-xs font-extrabold uppercase tracking-wider inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-md"
                      >
                        <ShoppingBag className="w-3.5 h-3.5" />
                        <span>Order Now</span>
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleOrderNow(null)}
                      className="w-full min-h-[40px] px-4 py-2 rounded-lg bg-[#0b5c37] hover:bg-[#08482b] text-white text-xs font-extrabold uppercase tracking-wider inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <ShoppingBag className="w-3.5 h-3.5" />
                      <span>Order Now</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </section>
            );
          })}
        </div>

        {/* Slide-up Comments Bottom Sheet (reuses existing Supabase VideoCommentsPanel) */}
        {activeCommentVideo && (
          <div
            data-no-swipe="true"
            onClick={() => setMobileCommentsVideoId(null)}
            className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[1px] flex items-end"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-h-[72dvh] rounded-t-2xl bg-white text-slate-900 shadow-2xl flex flex-col overflow-hidden pb-[env(safe-area-inset-bottom,0px)]"
            >
              <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
                <div className="min-w-0">
                  <h3 className="text-sm font-extrabold text-slate-900 truncate">
                    Comments ({Number(activeCommentVideo.commentsCount ?? 0)})
                  </h3>
                  <p className="text-[11px] text-slate-500 truncate">{activeCommentVideo.title}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileCommentsVideoId(null)}
                  aria-label="Close comments"
                  className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="overflow-y-auto flex-1">
                <VideoCommentsPanel
                  videoId={activeCommentVideo.id}
                  isOpen={true}
                  compact={false}
                  onRequireSignIn={() => {
                    setMobileCommentsVideoId(null);
                    onNavigate('login');
                  }}
                  onCommentsCountChange={handleCommentsCountChange}
                />
              </div>
            </div>
          </div>
        )}

        <ShareModal
          payload={shareState?.payload || null}
          onClose={() => setShareState(null)}
          onShareComplete={(channel) => {
            if (shareState?.videoId) {
              void persistShareEvent(shareState.videoId, channel);
            }
          }}
        />
      </div>
    );
  }

  // MOBILE EMBEDDED HOMEPAGE FALLBACK (< 768px when variant === 'homepage')
  const hasAnyCommentsOpen = Object.values(openCommentsIds).some(Boolean);

  return (
    <div className="relative w-full flex flex-col items-center">
      {videos.length > 1 && (
        <div className="w-full max-w-[420px] mb-2.5 flex items-center justify-between gap-2 px-1">
          <span className="text-xs font-semibold text-slate-600">
            Swipe or scroll for next video
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => handleStep(-1)}
              disabled={activeIdx <= 0}
              aria-label="Previous reel"
              className="w-8 h-8 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 text-slate-700 flex items-center justify-center transition-colors cursor-pointer"
            >
              <ChevronUp className="w-4 h-4" />
            </button>
            <span className="text-xs font-bold text-slate-700 tabular-nums min-w-[42px] text-center">
              {activeIdx + 1} / {videos.length}
            </span>
            <button
              type="button"
              onClick={() => handleStep(1)}
              disabled={activeIdx >= videos.length - 1}
              aria-label="Next reel"
              className="w-8 h-8 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 text-slate-700 flex items-center justify-center transition-colors cursor-pointer"
            >
              <ChevronDown className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      <div
        ref={scrollContainerRef}
        data-reels-scroll="true"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            handleStep(1);
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            handleStep(-1);
          }
        }}
        aria-label="Product videos reels feed"
        className={`w-full max-w-[420px] h-[82dvh] min-h-[580px] max-h-[860px] overflow-y-auto snap-y ${
          hasAnyCommentsOpen ? 'snap-proximity' : 'snap-mandatory'
        } scroll-smooth overscroll-y-contain space-y-5 pr-0.5 focus:outline-none`}
      >
        {videos.map((video, idx) => (
          <div
            key={video.id}
            data-reel-index={idx}
            ref={(el) => {
              slideRefs.current[idx] = el;
            }}
            className="snap-start snap-always w-full pb-2"
          >
            {renderVideoCard(video, {
              isSlideActive: idx === activeIdx,
              autoPlayWhenActive: true,
              isDesktopGrid: false,
            })}
          </div>
        ))}
      </div>

      <ShareModal
        payload={shareState?.payload || null}
        onClose={() => setShareState(null)}
        onShareComplete={(channel) => {
          if (shareState?.videoId) {
            void persistShareEvent(shareState.videoId, channel);
          }
        }}
      />
    </div>
  );
};
