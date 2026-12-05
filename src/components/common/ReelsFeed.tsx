import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Heart,
  MessageSquare,
  Share2,
  ShoppingBag,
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
  /** Visual variant: 'homepage' embeds neatly inside HomePage; 'fullpage' gives full PlayPage height on mobile */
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
 * - Mobile (< 768px): Smooth vertical snap-scrolling Reels feed.
 * - Desktop (>= 768px): Clean responsive multi-column video card grid (never forces mobile vertical Reels scroll).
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
  const slideRefs = useRef<Array<HTMLDivElement | null>>([]);
  const desktopCardRefs = useRef<Array<HTMLDivElement | null>>([]);
  const isProgrammaticScrollRef = useRef(false);
  const hasInitialSyncedRef = useRef(false);

  const [internalIndex, setInternalIndex] = useState(0);
  const activeIdx = typeof controlledIndex === 'number' ? controlledIndex : internalIndex;

  const [likingId, setLikingId] = useState<string | null>(null);
  const [openCommentsIds, setOpenCommentsIds] = useState<Record<string, boolean>>(() =>
    initialOpenCommentsVideoId ? { [initialOpenCommentsVideoId]: true } : {}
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
        let bestRatio = 0.5;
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
        threshold: [0.25, 0.5, 0.75],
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

  // Shared card renderer used in BOTH Mobile Vertical Reels Feed and Desktop Responsive Grid
  // Guarantees ONLY Shopcart's 3 native buttons (Like, Comment, Share) + linked product + ORDER NOW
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
        {/* Native HTML5 Video Player (or clean fallback for legacy URLs) */}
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
                <div className="w-14 h-14 rounded-lg bg-white border border-slate-200 p-1 flex items-center justify-center shrink-0 overflow-hidden">
                  <ProductImage
                    product={linkedProduct}
                    size="sm"
                    showBadge={false}
                    className="max-h-full max-w-full !bg-transparent !p-0"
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

  // DESKTOP LAYOUT (>= 768px): Clean responsive multi-column video card grid (no forced mobile Reels scroll)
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

  // MOBILE LAYOUT (< 768px): Smooth vertical snap-scrolling Reels-style feed
  const hasAnyCommentsOpen = Object.values(openCommentsIds).some(Boolean);
  const viewportHeightClass =
    variant === 'homepage'
      ? 'h-[82dvh] min-h-[580px] max-h-[860px]'
      : 'h-[calc(100dvh-138px)] min-h-[580px] max-h-[920px]';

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
        className={`w-full max-w-[420px] ${viewportHeightClass} overflow-y-auto snap-y ${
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
