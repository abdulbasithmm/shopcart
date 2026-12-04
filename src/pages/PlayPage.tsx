import React, { useState, useEffect, useMemo } from 'react';
import {
  Play,
  Heart,
  Share2,
  ShoppingBag,
  ChevronLeft,
  ChevronRight,
  Video,
  ArrowRight,
  Loader2,
  ExternalLink,
  Film,
} from 'lucide-react';
import { PageView, Product, VideoItem } from '../types';
import { fetchDemoVideos, toggleVideoLike, getEmbeddableVideoInfo } from '../services/videoService';
import { fetchProducts } from '../services/productService';
import { ProductImage } from '../components/common/ProductImage';
import { InstagramReelEmbed } from '../components/common/InstagramReelEmbed';
import { ShareModal } from '../components/common/ShareModal';
import { formatPrice } from '../utils/format';
import { buildVideoShareUrl, triggerNativeShare, SharePayload } from '../utils/share';
import { parseInstagramReelUrl } from '../utils/instagram';
import { useToast } from '../context/ToastContext';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';

interface PlayPageProps {
  onNavigate: (page: PageView, params?: { productId?: string }) => void;
}

export const PlayPage: React.FC<PlayPageProps> = ({ onNavigate }) => {
  const { showToast } = useToast();
  const { isAuthenticated } = useAuth();
  const { t } = useLanguage();

  const [videos, setVideos] = useState<VideoItem[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [activeIndex, setActiveIndex] = useState(0);
  const [likingId, setLikingId] = useState<string | null>(null);
  const [sharePayload, setSharePayload] = useState<SharePayload | null>(null);

  useEffect(() => {
    let mounted = true;
    setIsLoading(true);

    Promise.all([fetchDemoVideos(), fetchProducts().catch(() => ({ products: [] }))])
      .then(([vidRes, prodRes]) => {
        if (!mounted) return;
        const loadedVideos = vidRes.videos || [];
        setVideos(loadedVideos);
        if (prodRes?.products) {
          setProducts(prodRes.products);
        }

        // Support deep linking via ?video=<id>
        try {
          const urlParams = new URLSearchParams(window.location.search);
          const targetVideoId = urlParams.get('video');
          if (targetVideoId && loadedVideos.length > 0) {
            const foundIndex = loadedVideos.findIndex((v) => v.id === targetVideoId);
            if (foundIndex >= 0) {
              setActiveIndex(foundIndex);
            }
          }
        } catch {
          // Ignore URL parse issues
        }
      })
      .finally(() => {
        if (mounted) setIsLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, []);

  const currentVideo = videos[activeIndex] || null;

  const resolveLinkedProduct = (video: VideoItem | null): Product | null => {
    if (!video) return null;
    if (video.product) return video.product;
    if (video.productId) {
      return products.find((p) => p.id === video.productId) || null;
    }
    return null;
  };

  const linkedProduct = useMemo(
    () => resolveLinkedProduct(currentVideo),
    [currentVideo, products]
  );

  const currentEmbedInfo = useMemo(() => {
    if (!currentVideo) return null;
    return getEmbeddableVideoInfo(currentVideo.videoUrl);
  }, [currentVideo]);

  const handleToggleLike = async (video: VideoItem) => {
    if (!isAuthenticated) {
      showToast(t.videos.signInToLike, 'info');
      onNavigate('login');
      return;
    }
    if (likingId === video.id) return;

    setLikingId(video.id);
    try {
      const res = await toggleVideoLike(video.id);
      if (res.requiresAuth) {
        showToast(t.videos.signInToLike, 'info');
        onNavigate('login');
        return;
      }
      if (!res.success) {
        showToast(res.error || 'Could not update like.', 'error');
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
    } finally {
      setLikingId(null);
    }
  };

  const handleShareVideo = async (video: VideoItem) => {
    const payload: SharePayload = {
      title: video.title,
      text: video.description || t.videos.pageSubtitle,
      url: buildVideoShareUrl(video.id),
    };
    const outcome = await triggerNativeShare(payload);
    if (outcome === 'fallback') {
      setSharePayload(payload);
    } else if (outcome === 'shared') {
      showToast(t.share.linkCopied, 'success');
    }
  };

  const handleOrderNow = (product: Product | null) => {
    if (product?.id) {
      onNavigate('product', { productId: product.id });
    } else {
      onNavigate('shop');
    }
  };

  const nextVideo = () => {
    if (videos.length === 0) return;
    setActiveIndex((prev) => (prev + 1) % videos.length);
  };

  const prevVideo = () => {
    if (videos.length === 0) return;
    setActiveIndex((prev) => (prev - 1 + videos.length) % videos.length);
  };

  return (
    <div className="bg-slate-50 text-slate-900 pb-8 sm:pb-12 w-full max-w-full overflow-x-hidden">
      <div className="max-w-6xl mx-auto px-3 sm:px-6 pt-4 sm:pt-6 space-y-6">
        {/* Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#0b5c37]">
              <Film className="w-3.5 h-3.5" />
              <span>ShopCart Play · Instagram Reels</span>
            </span>
            <h1 className="text-xl sm:text-2xl font-black text-slate-900 mt-0.5">{t.videos.pageTitle}</h1>
            <p className="text-xs text-slate-600 mt-0.5">{t.videos.pageSubtitle}</p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('shop')}
            className="self-start sm:self-auto px-4 py-2 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-xs font-bold text-slate-900 transition-colors inline-flex items-center gap-1.5 cursor-pointer"
          >
            <span>{t.common.exploreCatalog}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {isLoading ? (
          <div className="min-h-[280px] sm:min-h-[380px] flex flex-col items-center justify-center gap-3 bg-slate-50 rounded-xl border border-slate-200">
            <Loader2 className="w-7 h-7 animate-spin text-[#0b5c37]" />
            <span className="text-xs text-slate-600">{t.common.loading}</span>
          </div>
        ) : !currentVideo ? (
          <div className="min-h-[280px] sm:min-h-[380px] flex flex-col items-center justify-center text-center p-6 sm:p-10 bg-slate-50 rounded-xl border border-slate-200 space-y-4">
            <div className="w-16 h-16 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-[#0b5c37]">
              <Video className="w-8 h-8" />
            </div>
            <div className="max-w-md space-y-1.5">
              <h2 className="text-lg font-bold text-slate-900">{t.videos.emptyTitle}</h2>
              <p className="text-xs text-slate-600 leading-relaxed">{t.videos.emptySubtitle}</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('shop')}
              className="px-5 py-2.5 bg-[#0b5c37] hover:bg-[#08482b] text-white text-xs font-bold rounded-lg transition-colors cursor-pointer inline-flex items-center gap-2"
            >
              <span>{t.common.exploreCatalog}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Active Featured Reel Card */}
            <div className="lg:col-span-6 flex flex-col items-center w-full">
              <div className="w-full max-w-md bg-white rounded-xl overflow-hidden shadow-2xl border border-slate-200">
                {/* Top Strip */}
                <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-[10px] font-bold uppercase tracking-wider bg-[#0b5c37] text-white px-2.5 py-1 rounded shrink-0">
                      Featured Reel
                    </span>
                    <span className="text-xs text-slate-600 font-mono">
                      {activeIndex + 1} / {videos.length}
                    </span>
                  </div>

                  {videos.length > 1 && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={prevVideo}
                        aria-label="Previous video"
                        className="w-8 h-8 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-900 cursor-pointer"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={nextVideo}
                        aria-label="Next video"
                        className="w-8 h-8 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-900 cursor-pointer"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Lazy-loaded Official Instagram Reel Embed (or legacy YT/Vimeo if present) */}
                {currentEmbedInfo?.type === 'youtube' || currentEmbedInfo?.type === 'vimeo' ? (
                  <div className="aspect-[9/14] max-h-[520px] w-full bg-black">
                    <iframe
                      src={currentEmbedInfo.src}
                      title={currentVideo.title}
                      loading="lazy"
                      className="w-full h-full border-0"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                    />
                  </div>
                ) : (
                  <InstagramReelEmbed
                    url={currentVideo.videoUrl}
                    title={currentVideo.title}
                    thumbnailUrl={currentVideo.thumbnailUrl}
                    productImageUrl={linkedProduct?.image || linkedProduct?.images?.[0] || null}
                    autoLoadWhenVisible={true}
                    theme="dark"
                  />
                )}

                {/* Details, Linked Product & Prominent ORDER NOW */}
                <div className="p-4 sm:p-5 space-y-4">
                  <div className="space-y-1.5">
                    <h2 className="text-base font-bold text-slate-900 leading-snug">
                      {currentVideo.title}
                    </h2>
                    {currentVideo.description && (
                      <p className="text-xs text-slate-600 leading-relaxed">
                        {currentVideo.description}
                      </p>
                    )}
                  </div>

                  {linkedProduct && (
                    <div
                      onClick={() => handleOrderNow(linkedProduct)}
                      className="p-3 bg-slate-50 hover:bg-slate-100 rounded-xl border border-slate-200 flex items-center gap-3 cursor-pointer transition-colors"
                    >
                      <div className="w-14 h-14 rounded-lg bg-white border border-slate-200 p-1 flex items-center justify-center shrink-0 overflow-hidden">
                        <ProductImage
                          product={linkedProduct}
                          size="sm"
                          showBadge={false}
                          className="max-h-full max-w-full !bg-transparent !p-0"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <span className="text-[10px] uppercase font-mono text-[#0b5c37] tracking-wider block">
                          {t.videos.featuredProduct}
                        </span>
                        <h4 className="text-sm font-bold text-slate-900 truncate">{linkedProduct.name}</h4>
                        <div className="flex items-baseline gap-2 mt-0.5">
                          <span className="text-sm font-black text-amber-400">
                            {formatPrice(linkedProduct.price)}
                          </span>
                          {linkedProduct.originalPrice > linkedProduct.price && (
                            <span className="text-xs text-slate-500 line-through">
                              {formatPrice(linkedProduct.originalPrice)}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => handleOrderNow(linkedProduct)}
                    className="w-full min-h-[46px] px-4 py-3 bg-[#0b5c37] hover:bg-[#08482b] text-white rounded-lg text-xs sm:text-sm font-extrabold uppercase tracking-wider transition-colors cursor-pointer flex items-center justify-center gap-2"
                  >
                    <ShoppingBag className="w-4 h-4" />
                    <span>ORDER NOW</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleToggleLike(currentVideo)}
                        disabled={likingId === currentVideo.id}
                        aria-label={currentVideo.userHasLiked ? t.videos.liked : t.videos.like}
                        className={`px-3 py-1.5 rounded-lg border text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                          currentVideo.userHasLiked
                            ? 'bg-rose-50 border-rose-300 text-rose-700'
                            : 'bg-slate-100 border-slate-200 text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <Heart className={`w-3.5 h-3.5 ${currentVideo.userHasLiked ? 'fill-current' : ''}`} />
                        <span>{currentVideo.likesCount}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleShareVideo(currentVideo)}
                        aria-label={t.videos.shareVideo}
                        className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-200 text-xs font-bold text-slate-600 hover:text-slate-900 inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                        <span>{t.common.share}</span>
                      </button>
                    </div>

                    {(() => {
                      const ig = parseInstagramReelUrl(currentVideo.videoUrl);
                      if (!ig.valid) return null;
                      return (
                        <a
                          href={ig.canonicalUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs font-semibold text-[#0b5c37] hover:text-[#08482b] inline-flex items-center gap-1"
                        >
                          <span>Instagram</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      );
                    })()}
                  </div>
                </div>
              </div>
            </div>

            {/* All Product Reels Selector & Quick Order Rail */}
            <div className="lg:col-span-6 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">All Product Reels</h3>
                <span className="text-xs text-slate-500 font-mono">{videos.length} videos</span>
              </div>

              <div className="space-y-3 max-h-[760px] overflow-y-auto pr-1">
                {videos.map((vid, idx) => {
                  const isActive = idx === activeIndex;
                  const vidProduct = resolveLinkedProduct(vid);
                  const previewThumb =
                    vid.thumbnailUrl || vidProduct?.image || vidProduct?.images?.[0] || null;

                  return (
                    <div
                      key={vid.id}
                      onClick={() => setActiveIndex(idx)}
                      className={`p-3.5 rounded-xl border transition-all cursor-pointer flex items-center gap-3.5 ${
                        isActive
                          ? 'bg-slate-100 border-[#0b5c37]'
                          : 'bg-white border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className="w-16 h-20 rounded-lg bg-slate-50 overflow-hidden shrink-0 flex items-center justify-center relative">
                        {previewThumb ? (
                          <img
                            src={previewThumb}
                            alt={vid.title}
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <Film className="w-5 h-5 text-slate-500" />
                        )}
                        <span className="absolute inset-0 bg-black/35 flex items-center justify-center">
                          <Play className="w-4 h-4 text-slate-900 fill-white/85" />
                        </span>
                      </div>

                      <div className="flex-1 min-w-0 space-y-1">
                        <h4 className="text-xs sm:text-sm font-bold text-slate-900 line-clamp-1">
                          {vid.title}
                        </h4>
                        {vid.description && (
                          <p className="text-[11px] text-slate-600 line-clamp-2">{vid.description}</p>
                        )}
                        {vidProduct && (
                          <div className="flex items-center gap-2 text-[11px] pt-0.5">
                            <span className="text-[#0b5c37] font-semibold truncate max-w-[160px]">
                              {vidProduct.name}
                            </span>
                            <span className="text-amber-400 font-bold shrink-0">
                              {formatPrice(vidProduct.price)}
                            </span>
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOrderNow(vidProduct);
                        }}
                        className="shrink-0 px-3 py-2 rounded-lg bg-[#0b5c37] hover:bg-[#08482b] text-white text-[11px] font-extrabold uppercase tracking-wide cursor-pointer transition-colors"
                      >
                        Order Now
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      <ShareModal payload={sharePayload} onClose={() => setSharePayload(null)} />
    </div>
  );
};
