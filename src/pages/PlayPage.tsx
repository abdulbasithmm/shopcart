import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Film,
  Heart,
  Loader2,
  MessageSquare,
  Play,
  Share2,
  ShoppingBag,
} from 'lucide-react';
import { CartItem, PageView, Product, VideoItem } from '../types';
import {
  fetchDemoVideos,
  toggleVideoLike,
  toggleVideoSave,
} from '../services/videoService';
import { fetchProducts } from '../services/productService';
import { ProductImage } from '../components/common/ProductImage';
import { ProductVideoPlayer } from '../components/common/ProductVideoPlayer';
import { VideoCommentsPanel } from '../components/common/VideoCommentsPanel';
import { ShareModal } from '../components/common/ShareModal';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useLanguage } from '../context/LanguageContext';
import { formatPrice } from '../utils/format';
import {
  SharePayload,
  buildVideoSharePayload,
  triggerNativeShare,
} from '../utils/share';

interface PlayPageProps {
  onNavigate: (
    page: PageView,
    params?: {
      productId?: string;
      category?: string;
      tab?: string;
      buyNowItem?: CartItem | null;
    }
  ) => void;
}

function getDiscountPercent(price: number, originalPrice: number): number {
  if (!Number.isFinite(price) || !Number.isFinite(originalPrice) || originalPrice <= price || originalPrice <= 0) {
    return 0;
  }
  return Math.round(((originalPrice - price) / originalPrice) * 100);
}

export const PlayPage: React.FC<PlayPageProps> = ({ onNavigate }) => {
  const { isAuthenticated, user } = useAuth();
  const { showToast } = useToast();
  const { t } = useLanguage();

  const [videos, setVideos] = useState<VideoItem[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [activeIdx, setActiveIdx] = useState(0);
  const [likingId, setLikingId] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [openCommentsIds, setOpenCommentsIds] = useState<Record<string, boolean>>({});
  const [sharePayload, setSharePayload] = useState<SharePayload | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setIsLoading(true);
      const [vidRes, prodRes] = await Promise.all([
        fetchDemoVideos(),
        fetchProducts().catch(() => ({ products: [] as Product[], isFromSupabase: false })),
      ]);
      if (!active) return;

      setVideos(vidRes.videos);
      setProducts(Array.isArray(prodRes.products) ? prodRes.products : []);

      if (typeof window !== 'undefined' && vidRes.videos.length > 0) {
        const params = new URLSearchParams(window.location.search);
        const targetVideoId = params.get('video');
        const shouldOpenComments = params.get('comments') === '1';
        let resolvedIdx = 0;

        if (targetVideoId) {
          const foundIdx = vidRes.videos.findIndex((v) => v.id === targetVideoId);
          if (foundIdx >= 0) {
            resolvedIdx = foundIdx;
          }
        }
        setActiveIdx(resolvedIdx);
        if (shouldOpenComments && vidRes.videos[resolvedIdx]) {
          setOpenCommentsIds({ [vidRes.videos[resolvedIdx].id]: true });
        }
      }

      setIsLoading(false);
    };
    load();
    return () => {
      active = false;
    };
  }, [user?.id]);

  const currentVideo = videos[activeIdx] || null;
  const linkedProduct: Product | null =
    currentVideo?.product ||
    (currentVideo?.productId ? products.find((p) => p.id === currentVideo.productId) || null : null);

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
      setVideos((prev) =>
        prev.map((v) =>
          v.id === video.id ? { ...v, userHasLiked: prevLiked, likesCount: prevCount } : v
        )
      );
      showToast(res.error || 'Could not update like in database.', 'error');
      return;
    }

    setVideos((prev) =>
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

  const handleToggleSave = async (video: VideoItem) => {
    if (!isAuthenticated) {
      showToast('Please sign in to save videos to your account.', 'info');
      onNavigate('login');
      return;
    }

    if (savingId === video.id) return;
    setSavingId(video.id);

    const res = await toggleVideoSave(video.id);
    setSavingId(null);

    if (res.requiresAuth) {
      showToast('Please sign in to save videos to your account.', 'info');
      onNavigate('login');
      return;
    }

    if (!res.success) {
      showToast(res.error || 'Could not save video to your account.', 'error');
      return;
    }

    setVideos((prev) =>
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

  const handleToggleComments = (videoId: string) => {
    setOpenCommentsIds((prev) => ({
      ...prev,
      [videoId]: !prev[videoId],
    }));
  };

  const handleCommentsCountChange = (videoId: string, nextCount: number) => {
    setVideos((prev) =>
      prev.map((v) => (v.id === videoId ? { ...v, commentsCount: nextCount } : v))
    );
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
    if (outcome === 'fallback') {
      setSharePayload(payload);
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

  const handleSelectVideo = (index: number) => {
    setActiveIdx(index);
    if (typeof window !== 'undefined' && videos[index]) {
      const url = new URL(window.location.href);
      url.searchParams.set('video', videos[index].id);
      window.history.replaceState({}, '', url.toString());
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-[65vh] bg-slate-50 flex flex-col items-center justify-center gap-3 px-4">
        <Loader2 className="w-7 h-7 animate-spin text-[#0b5c37]" />
        <p className="text-sm text-slate-600 font-medium">{t.common.loading}</p>
      </div>
    );
  }

  if (videos.length === 0 || !currentVideo) {
    return (
      <div className="min-h-[65vh] bg-slate-50 py-14 px-4">
        <div className="max-w-lg mx-auto bg-white rounded-2xl border border-slate-200 p-8 sm:p-10 text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-slate-100 text-[#0b5c37] flex items-center justify-center mx-auto">
            <Film className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold text-slate-900">{t.videos.emptyTitle}</h1>
          <p className="text-sm text-slate-600 leading-relaxed">{t.videos.emptySubtitle}</p>
          <button
            type="button"
            onClick={() => onNavigate('shop')}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0b5c37] hover:bg-[#08482b] text-white text-sm font-bold rounded-lg transition-colors cursor-pointer"
          >
            <ShoppingBag className="w-4 h-4" />
            <span>{t.common.shopNow}</span>
          </button>
        </div>
      </div>
    );
  }

  const linkedProductImage = linkedProduct?.image || linkedProduct?.images?.[0] || null;
  const discountPct = linkedProduct
    ? getDiscountPercent(linkedProduct.price, linkedProduct.originalPrice)
    : 0;
  const isCommentsOpen = Boolean(openCommentsIds[currentVideo.id]);
  const commentsCount = Number(currentVideo.commentsCount ?? 0);

  return (
    <div className="min-h-screen bg-white sm:bg-slate-50 py-5 sm:py-8">
      <div className="max-w-5xl mx-auto px-3 sm:px-6 space-y-5">
        {/* Clean Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div className="space-y-0.5">
            <p className="text-[11px] font-bold uppercase tracking-widest text-[#0b5c37]">
              Shopcart Showcase
            </p>
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
              {t.videos.pageTitle}
            </h1>
            <p className="text-xs sm:text-sm text-slate-600">{t.videos.pageSubtitle}</p>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-auto">
            {isAuthenticated && (
              <button
                type="button"
                onClick={() => onNavigate('account', { tab: 'saved-videos' })}
                className="h-9 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-bold text-slate-700 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Bookmark className="w-3.5 h-3.5 text-[#0b5c37]" />
                <span>Saved Videos</span>
              </button>
            )}

            {videos.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={() => handleSelectVideo((activeIdx - 1 + videos.length) % videos.length)}
                  aria-label="Previous video"
                  className="w-9 h-9 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 flex items-center justify-center transition-colors cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="text-xs font-bold text-slate-700 tabular-nums min-w-[44px] text-center">
                  {activeIdx + 1} / {videos.length}
                </span>
                <button
                  type="button"
                  onClick={() => handleSelectVideo((activeIdx + 1) % videos.length)}
                  aria-label="Next video"
                  className="w-9 h-9 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 flex items-center justify-center transition-colors cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </>
            )}
          </div>
        </div>

        {/* Focused 9:16 Video Card + Side Showcase Rail */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className={videos.length > 1 ? 'lg:col-span-7 flex justify-center' : 'lg:col-span-12 flex justify-center'}>
            <article className="w-full max-w-[390px] sm:max-w-[410px] mx-auto bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
              {/* Clean White 9:16 Video Container */}
              <div className="bg-white">
                <ProductVideoPlayer
                  url={currentVideo.videoUrl}
                  title={currentVideo.title}
                  thumbnailUrl={currentVideo.thumbnailUrl}
                  productImageUrl={linkedProductImage}
                  autoLoadWhenVisible={true}
                />
              </div>

              {/* Shopcart-Native Interactions: Like, Comment, Share + Save */}
              <div className="px-3.5 py-2.5 bg-white border-t border-slate-200 flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleToggleLike(currentVideo)}
                  disabled={likingId === currentVideo.id}
                  aria-pressed={currentVideo.userHasLiked}
                  className={`flex-1 min-h-[40px] px-2.5 py-1.5 rounded-lg border text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60 ${
                    currentVideo.userHasLiked
                      ? 'bg-rose-50 border-rose-300 text-rose-700'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <Heart
                    className={`w-4 h-4 shrink-0 ${
                      currentVideo.userHasLiked ? 'fill-rose-500 text-rose-600' : 'text-slate-600'
                    }`}
                  />
                  <span>{currentVideo.userHasLiked ? 'Liked' : 'Like'}</span>
                  <span className="tabular-nums text-[11px] opacity-80">{currentVideo.likesCount}</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleToggleComments(currentVideo.id)}
                  aria-expanded={isCommentsOpen}
                  className={`flex-1 min-h-[40px] px-2.5 py-1.5 rounded-lg border text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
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
                  onClick={() => handleShareVideo(currentVideo, linkedProduct)}
                  className="flex-1 min-h-[40px] px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Share2 className="w-4 h-4 shrink-0 text-[#0b5c37]" />
                  <span>{t.common.share}</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleToggleSave(currentVideo)}
                  disabled={savingId === currentVideo.id}
                  aria-pressed={Boolean(currentVideo.userHasSaved)}
                  aria-label={currentVideo.userHasSaved ? 'Remove from saved videos' : 'Save video'}
                  title={currentVideo.userHasSaved ? 'Saved' : 'Save video'}
                  className={`w-10 min-h-[40px] rounded-lg border inline-flex items-center justify-center transition-colors cursor-pointer shrink-0 disabled:opacity-60 ${
                    currentVideo.userHasSaved
                      ? 'bg-emerald-50 border-[#0b5c37] text-[#0b5c37]'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <Bookmark
                    className={`w-4 h-4 ${
                      currentVideo.userHasSaved ? 'fill-[#0b5c37] text-[#0b5c37]' : ''
                    }`}
                  />
                </button>
              </div>

              {/* Video Caption & Linked Shopcart Product Card */}
              <div className="px-4 pb-4 space-y-3.5">
                <div className="space-y-1">
                  <h2 className="text-base font-bold text-slate-900 leading-snug">
                    {currentVideo.title}
                  </h2>
                  {currentVideo.description && (
                    <p className="text-xs sm:text-sm text-slate-600 leading-relaxed line-clamp-3">
                      {currentVideo.description}
                    </p>
                  )}
                </div>

                {linkedProduct ? (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-3">
                    <div
                      onClick={() => onNavigate('product', { productId: linkedProduct.id })}
                      className="flex items-center gap-3 cursor-pointer group"
                    >
                      <div className="w-16 h-16 rounded-lg bg-white border border-slate-200 p-1.5 flex items-center justify-center shrink-0 overflow-hidden">
                        <ProductImage
                          product={linkedProduct}
                          size="sm"
                          showBadge={false}
                          className="max-h-full max-w-full !bg-transparent !p-0"
                        />
                      </div>

                      <div className="min-w-0 flex-1 space-y-0.5">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-[#0b5c37] block">
                          {t.videos.featuredProduct}
                        </span>
                        <h3 className="text-sm font-bold text-slate-900 group-hover:text-[#0b5c37] transition-colors line-clamp-1">
                          {linkedProduct.name}
                        </h3>
                        <div className="flex items-baseline flex-wrap gap-x-2 gap-y-0.5 pt-0.5">
                          <span className="text-base font-extrabold text-slate-900 tabular-nums">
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

                    <button
                      type="button"
                      onClick={() => handleOrderNow(linkedProduct)}
                      className="w-full min-h-[44px] px-4 py-2.5 rounded-lg bg-[#0b5c37] hover:bg-[#08482b] text-white text-xs sm:text-sm font-extrabold uppercase tracking-wider inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      <ShoppingBag className="w-4 h-4" />
                      <span>ORDER NOW</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleOrderNow(null)}
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-lg bg-[#0b5c37] hover:bg-[#08482b] text-white text-xs sm:text-sm font-extrabold uppercase tracking-wider inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <ShoppingBag className="w-4 h-4" />
                    <span>ORDER NOW</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                )}
              </div>

              {/* Local Comments Section */}
              <VideoCommentsPanel
                videoId={currentVideo.id}
                isOpen={isCommentsOpen}
                onRequireSignIn={() => onNavigate('login')}
                onCommentsCountChange={handleCommentsCountChange}
              />
            </article>
          </div>

          {/* Playlist Rail */}
          {videos.length > 1 && (
            <aside className="lg:col-span-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  More Product Videos
                </h2>
                <span className="text-xs font-semibold text-slate-500 tabular-nums">
                  {videos.length} videos
                </span>
              </div>

              <div className="space-y-2.5">
                {videos.map((v, idx) => {
                  const isActive = idx === activeIdx;
                  const itemProduct =
                    v.product || (v.productId ? products.find((p) => p.id === v.productId) : null);
                  const previewThumb =
                    v.thumbnailUrl || itemProduct?.image || itemProduct?.images?.[0] || null;
                  const itemDiscount = itemProduct
                    ? getDiscountPercent(itemProduct.price, itemProduct.originalPrice)
                    : 0;

                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => handleSelectVideo(idx)}
                      className={`w-full text-left p-2.5 rounded-xl border transition-all flex items-center gap-3 cursor-pointer ${
                        isActive
                          ? 'bg-white border-[#0b5c37] ring-1 ring-[#0b5c37]/20 shadow-xs'
                          : 'bg-white border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className="relative w-14 aspect-[9/16] rounded-lg overflow-hidden bg-slate-100 shrink-0 flex items-center justify-center">
                        {previewThumb ? (
                          <img
                            src={previewThumb}
                            alt={v.title}
                            loading="lazy"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <Film className="w-5 h-5 text-slate-400" />
                        )}
                        <span className="absolute inset-0 bg-slate-950/20 flex items-center justify-center">
                          <Play
                            className={`w-4 h-4 ${
                              isActive ? 'text-white fill-white' : 'text-white/90 fill-white/80'
                            }`}
                          />
                        </span>
                      </div>

                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="text-sm font-bold text-slate-900 line-clamp-2 leading-snug">
                          {v.title}
                        </p>

                        {itemProduct && (
                          <div className="flex items-baseline gap-1.5 flex-wrap">
                            <span className="text-xs font-extrabold text-slate-900 tabular-nums">
                              {formatPrice(itemProduct.price)}
                            </span>
                            {itemProduct.originalPrice > itemProduct.price && (
                              <span className="text-[11px] text-slate-500 line-through tabular-nums">
                                {formatPrice(itemProduct.originalPrice)}
                              </span>
                            )}
                            {itemDiscount > 0 && (
                              <span className="text-[11px] font-bold text-[#0b5c37] tabular-nums">
                                {itemDiscount}% off
                              </span>
                            )}
                          </div>
                        )}

                        <div className="flex items-center gap-3 text-[11px] text-slate-500 tabular-nums">
                          <span className="inline-flex items-center gap-1">
                            <Heart className="w-3 h-3" />
                            {v.likesCount}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <MessageSquare className="w-3 h-3" />
                            {Number(v.commentsCount ?? 0)}
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </aside>
          )}
        </div>
      </div>

      <ShareModal payload={sharePayload} onClose={() => setSharePayload(null)} />
    </div>
  );
};
