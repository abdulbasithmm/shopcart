import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Film,
  Home,
  LayoutGrid,
  Loader2,
  ShoppingBag,
  ShoppingCart,
  User as UserIcon,
} from 'lucide-react';
import { CartItem, PageView, Product, VideoItem } from '../types';
import { fetchDemoVideos } from '../services/videoService';
import { fetchProducts } from '../services/productService';
import { ReelsFeed } from '../components/common/ReelsFeed';
import { AmazonLogo } from '../components/common/AmazonLogo';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { useLanguage } from '../context/LanguageContext';
import { trackStorefrontEvent } from '../services/analyticsService';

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
  const { user, isAuthenticated } = useAuth();
  const { cartCount } = useCart();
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

  useEffect(() => {
    const activeVideo = videos[activeIdx];
    if (!activeVideo) return;
    trackStorefrontEvent({
      eventType: 'reel_view',
      entityId: activeVideo.id,
      entityLabel: activeVideo.title || 'Product Reel',
      page: 'play',
    });
  }, [videos, activeIdx]);

  const handleSelectVideo = (index: number) => {
    const clamped = Math.max(0, Math.min(videos.length - 1, index));
    setActiveIdx(clamped);
    if (typeof window !== 'undefined' && videos[clamped]) {
      const url = new URL(window.location.href);
      url.searchParams.set('video', videos[clamped].id);
      window.history.replaceState({}, '', url.toString());
    }
  };

  // Compact desktop-only navigation strip (no search bar, keeps desktop Play accessible while mobile stays 100% immersive)
  const desktopNavBar = (
    <div className="hidden md:block sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200">
      <div className="max-w-7xl mx-auto px-6 lg:px-8 h-14 flex items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="cursor-pointer focus:outline-none"
            aria-label="Shopcart Home"
          >
            <AmazonLogo variant="dark" size="sm" />
          </button>
          <span className="h-5 w-px bg-slate-200" aria-hidden="true" />
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onNavigate('home')}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-100 hover:text-[#e58400] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Home className="w-3.5 h-3.5" />
              <span>{t.nav.home}</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('categories')}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-100 hover:text-[#e58400] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>{t.nav.categories}</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('shop')}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-100 hover:text-[#e58400] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span>{t.common.shopNow}</span>
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('cart')}
            className="relative px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <ShoppingCart className="w-3.5 h-3.5 text-[#e58400]" />
            <span>{t.nav.cart}</span>
            {cartCount > 0 && (
              <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#e58400] text-white text-[10px] font-extrabold flex items-center justify-center">
                {cartCount > 99 ? '99+' : cartCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => onNavigate(isAuthenticated ? 'account' : 'login')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <UserIcon className="w-3.5 h-3.5 text-[#e58400]" />
            <span>{isAuthenticated && user ? user.name.split(' ')[0] : t.nav.account}</span>
          </button>
        </div>
      </div>
    </div>
  );

  if (isLoading) {
    return (
      <div className="min-h-[calc(100dvh-3.5rem)] md:min-h-screen bg-black md:bg-slate-50 flex flex-col">
        {desktopNavBar}
        <div className="flex-1 flex flex-col items-center justify-center gap-3 px-4">
          <Loader2 className="w-7 h-7 animate-spin text-amber-200 md:text-[#e58400]" />
          <p className="text-sm text-slate-300 md:text-slate-600 font-medium">{t.common.loading}</p>
        </div>
      </div>
    );
  }

  if (videos.length === 0) {
    return (
      <div className="min-h-[calc(100dvh-3.5rem)] md:min-h-screen bg-slate-950 md:bg-slate-50 flex flex-col">
        {desktopNavBar}
        <div className="flex-1 flex items-center justify-center py-12 px-4">
          <div className="max-w-lg w-full bg-white rounded-2xl border border-slate-200 p-8 sm:p-10 text-center space-y-4">
            <div className="w-12 h-12 rounded-xl bg-slate-100 text-[#e58400] flex items-center justify-center mx-auto">
              <Film className="w-6 h-6" />
            </div>
            <h1 className="text-xl font-bold text-slate-900">{t.videos.emptyTitle}</h1>
            <p className="text-sm text-slate-600 leading-relaxed">{t.videos.emptySubtitle}</p>
            <button
              type="button"
              onClick={() => onNavigate('shop')}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#e58400] hover:bg-[#c76f00] text-white text-sm font-bold rounded-lg transition-colors cursor-pointer"
            >
              <ShoppingBag className="w-4 h-4" />
              <span>{t.common.shopNow}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-black md:bg-slate-50">
      {/* Desktop-only top navigation (no search bar) */}
      {desktopNavBar}

      {/* Desktop Header + Responsive Video Grid | Mobile: Edge-to-edge full-screen Reels */}
      <div className="md:max-w-7xl md:mx-auto md:px-6 lg:px-8 md:py-8 md:space-y-6">
        <div className="hidden md:flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => onNavigate('home')}
              aria-label="Back to Home"
              className="w-9 h-9 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight truncate">
                {t.videos.pageTitle}
              </h1>
              <p className="text-xs text-slate-600 truncate">{t.videos.pageSubtitle}</p>
            </div>
          </div>
          <p className="text-xs font-semibold text-slate-500 tabular-nums shrink-0">
            {videos.length} {videos.length === 1 ? 'reel' : 'reels'}
          </p>
        </div>

        {/* Mobile: Full-screen Vertical Reels Feed | Desktop: Responsive Multi-Column Video Card Grid */}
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
