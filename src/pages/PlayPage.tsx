import React, { useEffect, useState } from 'react';
import {
  Film,
  Heart,
  Loader2,
  MessageSquare,
  Play,
  ShoppingBag,
} from 'lucide-react';
import { CartItem, PageView, Product, VideoItem } from '../types';
import { fetchDemoVideos } from '../services/videoService';
import { fetchProducts } from '../services/productService';
import { ReelsFeed } from '../components/common/ReelsFeed';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { formatPrice } from '../utils/format';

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
  const { user } = useAuth();
  const { t } = useLanguage();

  const [videos, setVideos] = useState<VideoItem[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [activeIdx, setActiveIdx] = useState(0);
  const [initialCommentsVideoId, setInitialCommentsVideoId] = useState<string | null>(null);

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
          setInitialCommentsVideoId(vidRes.videos[resolvedIdx].id);
        }
      }

      setIsLoading(false);
    };
    load();
    return () => {
      active = false;
    };
  }, [user?.id]);

  const handleSelectVideo = (index: number) => {
    const clamped = Math.max(0, Math.min(videos.length - 1, index));
    setActiveIdx(clamped);
    if (typeof window !== 'undefined' && videos[clamped]) {
      const url = new URL(window.location.href);
      url.searchParams.set('video', videos[clamped].id);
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

  if (videos.length === 0) {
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

  return (
    <div className="min-h-screen bg-white sm:bg-slate-50 py-4 sm:py-7">
      <div className="max-w-5xl mx-auto px-3 sm:px-6 space-y-4">
        {/* Clean Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div className="space-y-0.5">
            <p className="text-[11px] font-bold uppercase tracking-widest text-[#0b5c37]">
              Shopcart Reels
            </p>
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
              {t.videos.pageTitle}
            </h1>
            <p className="text-xs sm:text-sm text-slate-600">{t.videos.pageSubtitle}</p>
          </div>
        </div>

        {/* Vertical Scrollable Reels Feed + Responsive Desktop Playlist Rail */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div
            className={
              videos.length > 1
                ? 'lg:col-span-7 flex justify-center'
                : 'lg:col-span-12 flex justify-center'
            }
          >
            <ReelsFeed
              videos={videos}
              products={products}
              onVideosChange={setVideos}
              onNavigate={onNavigate}
              activeIndex={activeIdx}
              onActiveIndexChange={handleSelectVideo}
              initialOpenCommentsVideoId={initialCommentsVideoId}
              variant="fullpage"
            />
          </div>

          {/* Synced Playlist Rail (Desktop + Quick Jump) */}
          {videos.length > 1 && (
            <aside className="lg:col-span-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  More Product Reels
                </h2>
                <span className="text-xs font-semibold text-slate-500 tabular-nums">
                  {videos.length} videos
                </span>
              </div>

              <div className="space-y-2.5 lg:max-h-[calc(100dvh-210px)] lg:overflow-y-auto lg:pr-1">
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
    </div>
  );
};
