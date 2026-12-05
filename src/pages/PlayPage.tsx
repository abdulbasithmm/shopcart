import React, { useEffect, useState } from 'react';
import { ArrowLeft, Film, Loader2, ShoppingBag } from 'lucide-react';
import { CartItem, PageView, Product, VideoItem } from '../types';
import { fetchDemoVideos } from '../services/videoService';
import { fetchProducts } from '../services/productService';
import { ReelsFeed } from '../components/common/ReelsFeed';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';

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
    <div className="min-h-screen bg-white sm:bg-slate-50 py-4 sm:py-8">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 space-y-4 sm:space-y-5">
        {/* Clean Header with Back-to-Home */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => onNavigate('home')}
              aria-label="Back to Home"
              className="w-9 h-9 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <h1 className="text-lg sm:text-2xl font-extrabold text-slate-900 tracking-tight truncate">
                {t.videos.pageTitle}
              </h1>
              <p className="text-xs text-slate-600 truncate">{t.videos.pageSubtitle}</p>
            </div>
          </div>
          <p className="text-xs font-semibold text-slate-500 tabular-nums shrink-0">
            {videos.length} {videos.length === 1 ? 'reel' : 'reels'}
          </p>
        </div>

        {/* Mobile: Vertical Reels Feed | Desktop: Responsive Multi-Column Video Card Grid */}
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
    </div>
  );
};
