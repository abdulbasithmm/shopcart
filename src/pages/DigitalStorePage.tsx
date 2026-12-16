import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  ExternalLink,
  Eye,
  FileText,
  Layers,
  Maximize2,
  MessageCircle,
  Phone,
  Search,
  ShieldCheck,
  ShoppingCart,
  SlidersHorizontal,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import { DigitalCategory, DigitalProduct, PageView, StorefrontSection } from '../types';
import { fetchDigitalCatalog } from '../services/digitalService';
import {
  DEFAULT_DIGITAL_CATEGORIES,
  DEFAULT_DIGITAL_PRODUCTS,
} from '../data/digitalStoreDefaults';
import { formatPrice } from '../utils/format';
import {
  buildDigitalWhatsAppOrderUrl,
  openWhatsAppUrl,
  SHOPCART_WHATSAPP_BASE_URL,
  SHOPCART_WHATSAPP_NUMBER_DISPLAY,
} from '../utils/whatsapp';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useCart } from '../context/CartContext';

interface DigitalStorePageProps {
  initialCategoryId?: string;
  onNavigate: (
    page: PageView,
    params?: {
      digitalProductId?: string;
      digitalCategoryId?: string;
      category?: string;
      section?: StorefrontSection;
    }
  ) => void;
}

type SortOption = 'featured' | 'price-low' | 'price-high' | 'newest';

function getValidatedPurchaseUrl(raw?: string): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

function openExternalPurchaseUrl(url: string) {
  const safe = getValidatedPurchaseUrl(url);
  if (!safe || typeof document === 'undefined') return;
  const anchor = document.createElement('a');
  anchor.href = safe;
  anchor.target = '_blank';
  anchor.rel = 'noopener noreferrer';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

export const DigitalStorePage: React.FC<DigitalStorePageProps> = ({
  initialCategoryId = 'all',
  onNavigate,
}) => {
  const { user } = useAuth();
  const { showToast } = useToast();
  const { addDigitalToCart, isInDigitalCart, getDigitalCartQuantity, openCartDrawer } = useCart();

  const [categories, setCategories] = useState<DigitalCategory[]>(DEFAULT_DIGITAL_CATEGORIES);
  const [products, setProducts] = useState<DigitalProduct[]>(DEFAULT_DIGITAL_PRODUCTS);
  const [isLoading, setIsLoading] = useState(true);

  const [selectedCategoryId, setSelectedCategoryId] = useState<string>(initialCategoryId || 'all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('featured');

  useEffect(() => {
    setSelectedCategoryId(initialCategoryId || 'all');
  }, [initialCategoryId]);

  const [previewProductId, setPreviewProductId] = useState<string>(
    DEFAULT_DIGITAL_PRODUCTS[0]?.id || ''
  );
  const [previewImageIdx, setPreviewImageIdx] = useState(0);
  const [lightboxImage, setLightboxImage] = useState<{ url: string; title: string } | null>(null);

  const previewSectionRef = useRef<HTMLElement | null>(null);
  const catalogSectionRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    let active = true;
    setIsLoading(true);
    fetchDigitalCatalog()
      .then((res) => {
        if (!active) return;
        setCategories(res.categories);
        setProducts(res.products);
        if (res.products.length > 0) {
          setPreviewProductId((prev) =>
            res.products.some((p) => p.id === prev) ? prev : res.products[0].id
          );
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of products) {
      counts.set(p.categoryId, (counts.get(p.categoryId) || 0) + 1);
    }
    return counts;
  }, [products]);

  // Only render categories that actually have active products
  const visibleCategories = useMemo(
    () => categories.filter((c) => c.isActive && (categoryCounts.get(c.id) || 0) > 0),
    [categories, categoryCounts]
  );

  // Featured 3-card BEAT RECORDS-style editorial showcase (strictly real active products)
  const featuredReleases = useMemo(() => {
    const prioritized = [...products].sort((a, b) => {
      const aTemplate = /website|template/i.test(a.categoryName) ? 1 : 0;
      const bTemplate = /website|template/i.test(b.categoryName) ? 1 : 0;
      if (a.isFeatured !== b.isFeatured) return a.isFeatured ? -1 : 1;
      if (aTemplate !== bTemplate) return bTemplate - aTemplate;
      return a.displayOrder - b.displayOrder;
    });
    return prioritized.slice(0, 3);
  }, [products]);

  const activePreviewProduct = useMemo(() => {
    return products.find((p) => p.id === previewProductId) || products[0] || null;
  }, [products, previewProductId]);

  useEffect(() => {
    setPreviewImageIdx(0);
  }, [activePreviewProduct?.id]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = products.filter((item) => {
      if (selectedCategoryId !== 'all' && item.categoryId !== selectedCategoryId) {
        return false;
      }
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.tagline.toLowerCase().includes(q) ||
        item.shortDescription.toLowerCase().includes(q) ||
        item.categoryName.toLowerCase().includes(q) ||
        item.fileFormat.toLowerCase().includes(q)
      );
    });

    const sorted = [...list];
    if (sortBy === 'price-low') {
      sorted.sort((a, b) => a.price - b.price);
    } else if (sortBy === 'price-high') {
      sorted.sort((a, b) => b.price - a.price);
    } else if (sortBy === 'newest') {
      sorted.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    } else {
      sorted.sort((a, b) => {
        if (a.isFeatured !== b.isFeatured) return a.isFeatured ? -1 : 1;
        return a.displayOrder - b.displayOrder;
      });
    }
    return sorted;
  }, [products, selectedCategoryId, searchQuery, sortBy]);

  const handleSelectPreview = (productId: string, scrollToPreview = false) => {
    setPreviewProductId(productId);
    setPreviewImageIdx(0);
    if (scrollToPreview && previewSectionRef.current) {
      previewSectionRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleAddToCart = (product: DigitalProduct) => {
    if (!isInDigitalCart(product.id)) {
      addDigitalToCart(product, 1);
      showToast(`Added "${product.title}" to Digital Cart`, 'success');
    }
    openCartDrawer('digital');
  };

  const handleWhatsAppOrder = (product: DigitalProduct) => {
    const url = buildDigitalWhatsAppOrderUrl({
      productId: product.id,
      title: product.title,
      categoryName: product.categoryName,
      fileFormat: product.fileFormat,
      version: product.version,
      licenseType: product.licenseType,
      price: product.price,
      customerName: user?.name,
      customerEmail: user?.email,
    });
    showToast(`Opening WhatsApp order for ${product.title}`, 'info');
    openWhatsAppUrl(url);
  };

  const handleBuyNow = (product: DigitalProduct) => {
    const validUrl = getValidatedPurchaseUrl(product.purchaseUrl);
    if (validUrl) {
      openExternalPurchaseUrl(validUrl);
      return;
    }
    handleWhatsAppOrder(product);
  };

  const previewGallery = useMemo(() => {
    if (!activePreviewProduct) return [];
    const imgs = activePreviewProduct.previewImages?.filter(Boolean) || [];
    return imgs.length > 0 ? imgs : [activePreviewProduct.coverImage].filter(Boolean);
  }, [activePreviewProduct]);

  return (
    <div className="editorial-dark min-h-screen bg-[#0B0B0D] text-white pb-24 md:pb-16">
      {/* 1. CINEMATIC DARK EDITORIAL HERO */}
      <section className="relative bg-[#0B0B0D] editorial-atmosphere border-b border-white/[0.08] overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#F28C28]/40 to-transparent"
        />

        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-12 pb-14 sm:pt-16 sm:pb-20">
          <div className="max-w-4xl mx-auto text-center space-y-6">
            <p className="text-[11px] sm:text-xs font-bold uppercase tracking-[0.26em] text-[#F28C28]">
              Shopcart Digital · Website Templates &amp; Digital Releases
            </p>

            {/* Stacked Editorial Display Lockup matching Shopcart Studio & BEAT RECORDS */}
            <div className="space-y-3">
              <div
                aria-hidden="true"
                className="select-none flex flex-col items-center leading-none"
              >
                <span className="text-4xl sm:text-6xl lg:text-7xl font-black tracking-[-0.04em] text-white uppercase">
                  SHOPCART
                </span>
                <span className="text-xl sm:text-3xl lg:text-4xl font-light tracking-[0.3em] text-white/85 uppercase mt-1 pl-[0.3em]">
                  DIGITAL
                </span>
              </div>

              <h1
                className="text-2xl sm:text-4xl lg:text-[44px] font-extrabold tracking-tight leading-[1.12] text-white pt-2"
                style={{ textWrap: 'balance' }}
              >
                Website Templates &amp; Curated Digital Products.
              </h1>
            </div>

            <p className="text-sm sm:text-base lg:text-lg text-[#A6A6A6] max-w-2xl mx-auto leading-relaxed">
              Inspect real product previews, explore modular website &amp; workspace templates,
              eBooks, courses, and utilities, and order directly with instant digital delivery.
            </p>

            {/* Sleek Dark Editorial Search + Primary CTA */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-2 max-w-2xl mx-auto">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#F28C28] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search website templates, eBooks, courses, software..."
                  aria-label="Search digital products"
                  className="w-full pl-11 pr-9 py-3.5 rounded-xl bg-[#151515] text-sm text-white placeholder:text-[#A6A6A6]/70 border border-white/15 focus:border-[#F28C28] focus:outline-none transition-colors"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear digital search"
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-[#A6A6A6] hover:text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() =>
                  catalogSectionRef.current?.scrollIntoView({
                    behavior: 'smooth',
                    block: 'start',
                  })
                }
                className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-[#F28C28] hover:bg-[#D97716] text-white text-sm font-bold transition-colors shrink-0 cursor-pointer min-h-[48px]"
              >
                <span>Explore Catalog</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>
            </div>

            {/* Quiet Unboxed Value Line + Studio Link */}
            <div className="pt-4 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs text-[#A6A6A6]">
              <span className="inline-flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5 text-[#F28C28]" />
                Instant Digital Delivery
              </span>
              <span aria-hidden="true" className="text-white/20">
                ·
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Eye className="w-3.5 h-3.5 text-[#F28C28]" />
                Interactive Preview Area
              </span>
              <span aria-hidden="true" className="text-white/20">
                ·
              </span>
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[#F28C28]" />
                Direct WhatsApp Support
              </span>
              <span aria-hidden="true" className="text-white/20">
                ·
              </span>
              <button
                type="button"
                onClick={() => onNavigate('studio', { section: 'studio' })}
                className="inline-flex items-center gap-1 text-white hover:text-[#F28C28] font-semibold underline decoration-white/30 hover:decoration-[#F28C28] underline-offset-4 transition-colors cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#F28C28]" />
                <span>Build Custom in Studio</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 2. BEAT RECORDS–INSPIRED 3-CARD FEATURED DIGITAL RELEASES SHOWCASE */}
      {featuredReleases.length > 0 && (
        <section className="bg-[#151515] border-b border-white/[0.08] py-16 sm:py-22">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5 sm:gap-6 lg:gap-8 items-center max-w-5xl mx-auto">
              {featuredReleases.map((item, idx) => {
                const isCenter = featuredReleases.length === 3 && idx === 1;
                const priceLabel = item.price === 0 ? 'Free' : formatPrice(item.price);

                return (
                  <article
                    key={`spotlight-${item.id}`}
                    className={`group relative rounded-2xl overflow-hidden bg-[#1B1B1D] border transition-all duration-300 ${
                      isCenter
                        ? 'border-[#F28C28]/45 md:scale-[1.06] md:z-10 shadow-[0_28px_70px_-24px_rgba(0,0,0,0.95)]'
                        : 'border-white/10 hover:border-[#F28C28]/50 md:opacity-90 md:hover:opacity-100 shadow-[0_18px_45px_-20px_rgba(0,0,0,0.85)]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        onNavigate('digital-product', {
                          digitalProductId: item.id,
                          section: 'digital',
                        })
                      }
                      className="block w-full text-left cursor-pointer"
                      aria-label={`View ${item.title}`}
                    >
                      <div className="aspect-[4/3] sm:aspect-square w-full overflow-hidden bg-[#0B0B0D] relative">
                        <img
                          src={item.coverImage}
                          alt={item.title}
                          referrerPolicy="no-referrer"
                          loading="lazy"
                          className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                        />
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0B0B0D]/95 via-[#0B0B0D]/35 to-transparent"
                        />
                        <div className="absolute inset-x-0 bottom-0 p-4 sm:p-5">
                          <div className="flex items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-[0.14em]">
                            <span className="text-[#F28C28] truncate">{item.categoryName}</span>
                            <span className="text-white font-extrabold tabular-nums shrink-0">
                              {priceLabel}
                            </span>
                          </div>
                          <h2 className="text-base sm:text-lg font-extrabold text-white mt-1 line-clamp-1">
                            {item.title}
                          </h2>
                          <p className="text-xs text-[#A6A6A6] mt-0.5 line-clamp-1">
                            {item.fileFormat}
                            {item.version ? ` · ${item.version}` : ''}
                          </p>
                        </div>
                      </div>
                    </button>
                  </article>
                );
              })}
            </div>

            <div className="mt-10 sm:mt-14 max-w-2xl mx-auto text-center space-y-4">
              <p className="text-[11px] font-bold uppercase tracking-[0.24em] text-[#F28C28]">
                Curated Spotlight
              </p>
              <h2
                className="text-3xl sm:text-4xl font-black tracking-[0.04em] uppercase text-white"
                style={{ textWrap: 'balance' }}
              >
                Featured Releases
              </h2>
              <p className="text-sm sm:text-base text-[#A6A6A6] leading-relaxed">
                Production-ready templates, playbooks, masterclasses, and digital tools crafted for
                immediate download and real commercial use.
              </p>
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() =>
                    catalogSectionRef.current?.scrollIntoView({
                      behavior: 'smooth',
                      block: 'start',
                    })
                  }
                  className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[#1B1B1D] hover:bg-[#F28C28] text-white border border-white/15 hover:border-[#F28C28] text-xs sm:text-sm font-bold tracking-wide transition-colors cursor-pointer min-h-[44px]"
                >
                  <span>View Full Catalog</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* 3. DYNAMIC CATEGORY TABS & EDITORIAL DIGITAL PRODUCTS GRID */}
      <section
        ref={catalogSectionRef}
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-14 sm:pt-18"
      >
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-white/10">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-[#F28C28]">
              Digital Library
            </p>
            <h2 className="text-2xl sm:text-3xl lg:text-4xl font-black tracking-tight text-white mt-1.5">
              Explore Digital Products &amp; Templates
            </h2>
          </div>

          <div className="flex items-center gap-2.5 self-start md:self-auto">
            <SlidersHorizontal className="w-4 h-4 text-[#F28C28] shrink-0" />
            <label htmlFor="digital-sort" className="text-xs font-semibold text-[#A6A6A6]">
              Sort
            </label>
            <select
              id="digital-sort"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              className="text-xs sm:text-sm font-semibold bg-[#151515] border border-white/15 rounded-xl px-3.5 py-2 text-white focus:outline-none focus:border-[#F28C28] cursor-pointer"
            >
              <option value="featured">Featured First</option>
              <option value="newest">Newest Releases</option>
              <option value="price-low">Price: Low to High</option>
              <option value="price-high">Price: High to Low</option>
            </select>
          </div>
        </div>

        {/* Dynamic Category Tabs (Only Categories with Real Active Products) */}
        <div
          role="tablist"
          aria-label="Filter digital products by category"
          data-no-swipe="true"
          className="flex items-center gap-2 overflow-x-auto py-5 no-scrollbar"
        >
          <button
            type="button"
            role="tab"
            aria-selected={selectedCategoryId === 'all'}
            onClick={() => setSelectedCategoryId('all')}
            className={`shrink-0 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold border transition-colors cursor-pointer min-h-[40px] ${
              selectedCategoryId === 'all'
                ? 'bg-[#F28C28] text-white border-[#F28C28]'
                : 'bg-[#151515] text-[#A6A6A6] border-white/10 hover:border-[#F28C28]/60 hover:text-white'
            }`}
          >
            All Digital{' '}
            <span className="ml-1 opacity-80 tabular-nums">({products.length})</span>
          </button>

          {visibleCategories.map((cat) => {
            const count = categoryCounts.get(cat.id) || 0;
            const isActive = selectedCategoryId === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setSelectedCategoryId(cat.id)}
                className={`shrink-0 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold border transition-colors cursor-pointer min-h-[40px] ${
                  isActive
                    ? 'bg-[#F28C28] text-white border-[#F28C28]'
                    : 'bg-[#151515] text-[#A6A6A6] border-white/10 hover:border-[#F28C28]/60 hover:text-white'
                }`}
              >
                {cat.name} <span className="ml-1 opacity-80 tabular-nums">({count})</span>
              </button>
            );
          })}
        </div>

        {/* Large-Cover Dark Editorial Product Grid */}
        {isLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 mt-2">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="bg-[#1B1B1D] rounded-2xl border border-white/10 overflow-hidden animate-pulse"
              >
                <div className="aspect-[4/3] bg-white/[0.06]" />
                <div className="p-5 space-y-3">
                  <div className="h-3 w-1/3 bg-white/10 rounded" />
                  <div className="h-5 w-3/4 bg-white/15 rounded" />
                  <div className="h-4 w-full bg-white/[0.08] rounded" />
                  <div className="h-10 w-full bg-white/10 rounded-xl mt-4" />
                </div>
              </div>
            ))}
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="bg-[#151515] rounded-2xl border border-white/10 p-10 text-center mt-2 space-y-3">
            <Layers className="w-10 h-10 text-[#F28C28]/70 mx-auto" />
            <h3 className="text-lg font-bold text-white">
              No digital products match your filter
            </h3>
            <p className="text-sm text-[#A6A6A6]">
              Try switching categories or clearing your search query.
            </p>
            <button
              type="button"
              onClick={() => {
                setSelectedCategoryId('all');
                setSearchQuery('');
              }}
              className="mt-2 px-5 py-2.5 rounded-xl bg-[#F28C28] hover:bg-[#D97716] text-white text-sm font-bold transition-colors cursor-pointer"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 mt-2">
            {filteredProducts.map((item) => {
              const savingsPct =
                item.originalPrice > item.price && item.price > 0
                  ? Math.round(((item.originalPrice - item.price) / item.originalPrice) * 100)
                  : 0;
              const isSelectedForPreview = activePreviewProduct?.id === item.id;
              const tierLabel = item.price === 0 ? 'Free' : 'Paid';
              const cartQty = getDigitalCartQuantity(item.id);

              return (
                <article
                  key={item.id}
                  className={`group bg-[#1B1B1D] rounded-2xl border overflow-hidden flex flex-col transition-all duration-200 shadow-[0_16px_40px_-24px_rgba(0,0,0,0.85)] ${
                    isSelectedForPreview
                      ? 'border-[#F28C28]/75'
                      : 'border-white/10 hover:border-[#F28C28]/60'
                  }`}
                >
                  {/* Full-bleed large 4:3 cover image */}
                  <button
                    type="button"
                    onClick={() =>
                      onNavigate('digital-product', {
                        digitalProductId: item.id,
                        section: 'digital',
                      })
                    }
                    className="relative aspect-[4/3] w-full overflow-hidden bg-[#151515] border-b border-white/[0.08] cursor-pointer block text-left"
                    aria-label={`View details for ${item.title}`}
                  >
                    <img
                      src={item.coverImage}
                      alt={item.title}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                    />
                  </button>

                  {/* Clean Editorial Card Body */}
                  <div className="p-5 flex-1 flex flex-col">
                    {/* Zero-pill crisp metadata */}
                    <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#F28C28] truncate">
                      {item.categoryName} · {item.fileFormat} · {tierLabel}
                    </p>

                    <h3
                      onClick={() =>
                        onNavigate('digital-product', {
                          digitalProductId: item.id,
                          section: 'digital',
                        })
                      }
                      className="text-lg font-extrabold text-white mt-1.5 leading-snug cursor-pointer group-hover:text-[#F28C28] transition-colors line-clamp-2"
                    >
                      {item.title}
                    </h3>

                    <p className="text-sm text-[#A6A6A6] mt-2 leading-relaxed line-clamp-2 flex-1">
                      {item.shortDescription}
                    </p>

                    {/* Real Price & Availability Row */}
                    <div className="mt-4 pt-3.5 border-t border-white/[0.08] flex items-center justify-between gap-2">
                      <div className="flex items-baseline gap-2 tabular-nums">
                        <span className="text-xl font-extrabold text-white">
                          {item.price === 0 ? 'Free' : formatPrice(item.price)}
                        </span>
                        {item.originalPrice > item.price && item.price > 0 && (
                          <span className="text-xs text-[#A6A6A6] line-through">
                            {formatPrice(item.originalPrice)}
                          </span>
                        )}
                        {savingsPct > 0 && (
                          <span className="text-xs font-bold text-[#F28C28]">
                            Save {savingsPct}%
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] font-semibold text-[#A6A6A6] shrink-0">
                        Available
                      </span>
                    </div>

                    {/* Action Row 1: View Preview & View Details */}
                    <div className="mt-4 grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => handleSelectPreview(item.id, true)}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-[#151515] hover:bg-[#242428] border border-white/10 text-white text-xs font-bold transition-colors cursor-pointer min-h-[40px]"
                      >
                        <Eye className="w-3.5 h-3.5 text-[#F28C28] shrink-0" />
                        <span>View Preview</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          onNavigate('digital-product', {
                            digitalProductId: item.id,
                            section: 'digital',
                          })
                        }
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-[#151515] hover:bg-[#242428] border border-white/10 text-white text-xs font-bold transition-colors cursor-pointer min-h-[40px]"
                      >
                        <span>View Details</span>
                        <ArrowRight className="w-3.5 h-3.5 text-[#A6A6A6] shrink-0" />
                      </button>
                    </div>

                    {/* Action Row 2: Add to Cart & Buy Now */}
                    <div className="mt-2 grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => handleAddToCart(item)}
                        className={`inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border text-xs font-bold transition-colors cursor-pointer min-h-[42px] ${
                          cartQty > 0
                            ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/20'
                            : 'border-[#F28C28]/45 bg-[#F28C28]/10 hover:bg-[#F28C28]/20 text-[#F28C28]'
                        }`}
                      >
                        <ShoppingCart className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">
                          {cartQty > 0 ? `In Cart (${cartQty})` : 'Add to Cart'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleBuyNow(item)}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-[#F28C28] hover:bg-[#D97716] text-xs font-bold text-white transition-colors cursor-pointer min-h-[42px]"
                      >
                        <span>Buy Now</span>
                        <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* 4. DARK EDITORIAL INTERACTIVE DIGITAL PREVIEW AREA */}
      {activePreviewProduct && (
        <section
          ref={previewSectionRef}
          className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-14 sm:pt-20"
        >
          <div className="bg-[#151515] rounded-2xl border border-white/10 overflow-hidden shadow-[0_24px_60px_-28px_rgba(0,0,0,0.9)]">
            {/* Editorial Dark Header Bar */}
            <div className="px-5 sm:px-8 py-6 bg-[#1B1B1D] border-b border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-[#F28C28]">
                  Interactive Preview Area
                </p>
                <h2 className="text-xl sm:text-2xl font-black text-white mt-1">
                  Inspect Inside Before You Order
                </h2>
              </div>
              <p className="text-xs sm:text-sm text-[#A6A6A6] max-w-md">
                Switch between real digital releases below to inspect preview screens, included
                files, format compatibility, and licensing.
              </p>
            </div>

            {/* Quick Product Switcher Rail */}
            <div
              data-no-swipe="true"
              className="px-4 sm:px-8 py-3.5 bg-[#0B0B0D]/70 border-b border-white/[0.08] flex items-center gap-2.5 overflow-x-auto no-scrollbar"
            >
              {products.map((prod) => {
                const selected = prod.id === activePreviewProduct.id;
                return (
                  <button
                    key={prod.id}
                    type="button"
                    onClick={() => handleSelectPreview(prod.id, false)}
                    className={`shrink-0 flex items-center gap-2.5 px-3 py-2 rounded-xl border text-left transition-colors cursor-pointer ${
                      selected
                        ? 'bg-[#1B1B1D] border-[#F28C28] text-white'
                        : 'bg-[#151515] border-white/[0.08] hover:border-white/25 text-[#A6A6A6] hover:text-white'
                    }`}
                  >
                    <img
                      src={prod.coverImage}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="w-10 h-8 rounded-lg object-cover shrink-0 bg-[#0B0B0D]"
                    />
                    <div className="min-w-0 max-w-[180px]">
                      <div className="text-xs font-bold truncate">{prod.title}</div>
                      <div className="text-[10px] text-[#A6A6A6] truncate">
                        {prod.categoryName} · {prod.fileFormat}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Preview Content Split */}
            <div className="p-5 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-7 lg:gap-9 items-start">
              {/* Visual Artwork Previewer */}
              <div className="lg:col-span-6 space-y-3.5">
                <div className="relative aspect-[4/3] w-full rounded-2xl overflow-hidden bg-[#0B0B0D] border border-white/10 group">
                  <img
                    src={previewGallery[previewImageIdx] || activePreviewProduct.coverImage}
                    alt={activePreviewProduct.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setLightboxImage({
                        url: previewGallery[previewImageIdx] || activePreviewProduct.coverImage,
                        title: activePreviewProduct.title,
                      })
                    }
                    className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0B0B0D]/90 hover:bg-[#F28C28] border border-white/15 hover:border-[#F28C28] text-white text-xs font-bold backdrop-blur-xs transition-colors cursor-pointer"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                    <span>Expand Preview</span>
                  </button>
                </div>

                {previewGallery.length > 1 && (
                  <div className="flex items-center gap-2.5 overflow-x-auto no-scrollbar">
                    {previewGallery.map((imgUrl, idx) => (
                      <button
                        key={`${activePreviewProduct.id}-thumb-${idx}`}
                        type="button"
                        onClick={() => setPreviewImageIdx(idx)}
                        className={`relative w-20 aspect-[4/3] rounded-xl overflow-hidden border-2 shrink-0 cursor-pointer transition-all ${
                          previewImageIdx === idx
                            ? 'border-[#F28C28]'
                            : 'border-white/10 opacity-70 hover:opacity-100'
                        }`}
                      >
                        <img
                          src={imgUrl}
                          alt={`Preview ${idx + 1}`}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      </button>
                    ))}
                  </div>
                )}

                {activePreviewProduct.previewSummary && (
                  <p className="text-xs sm:text-sm text-[#A6A6A6] bg-[#0B0B0D] border border-white/10 rounded-xl px-4 py-3 leading-relaxed">
                    {activePreviewProduct.previewSummary}
                  </p>
                )}
              </div>

              {/* Right Manifest, Specs & Instant Action */}
              <div className="lg:col-span-6 space-y-5">
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.14em] text-[#F28C28]">
                    {activePreviewProduct.categoryName} · {activePreviewProduct.fileFormat}
                    {activePreviewProduct.version ? ` · ${activePreviewProduct.version}` : ''}
                  </p>
                  <h3 className="text-2xl font-extrabold text-white mt-1.5">
                    {activePreviewProduct.title}
                  </h3>
                  <p className="text-sm text-[#A6A6A6] mt-2 leading-relaxed">
                    {activePreviewProduct.fullDescription || activePreviewProduct.shortDescription}
                  </p>
                </div>

                {/* Structured Specs Grid */}
                <div className="grid grid-cols-2 gap-3 text-xs sm:text-sm bg-[#0B0B0D] rounded-xl p-4 border border-white/10">
                  <div>
                    <div className="text-[11px] uppercase tracking-wider text-[#A6A6A6] font-semibold">
                      Format &amp; Size
                    </div>
                    <div className="font-bold text-white mt-0.5 tabular-nums">
                      {activePreviewProduct.fileFormat}
                      {activePreviewProduct.fileSize ? ` (${activePreviewProduct.fileSize})` : ''}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] uppercase tracking-wider text-[#A6A6A6] font-semibold">
                      License
                    </div>
                    <div className="font-bold text-white mt-0.5">
                      {activePreviewProduct.licenseType}
                    </div>
                  </div>
                  <div className="col-span-2 pt-2.5 border-t border-white/[0.08]">
                    <div className="text-[11px] uppercase tracking-wider text-[#A6A6A6] font-semibold">
                      Compatibility
                    </div>
                    <div className="font-medium text-white/90 mt-0.5">
                      {activePreviewProduct.compatibility}
                    </div>
                  </div>
                </div>

                {/* Included Files Manifest */}
                {activePreviewProduct.includedFiles.length > 0 && (
                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wider text-[#A6A6A6] mb-2.5 flex items-center gap-1.5">
                      <FileText className="w-4 h-4 text-[#F28C28]" />
                      Included Download Files
                    </h4>
                    <ul className="space-y-1.5">
                      {activePreviewProduct.includedFiles.map((fileEntry, idx) => (
                        <li
                          key={idx}
                          className="text-xs sm:text-sm text-white/85 flex items-start gap-2 font-mono bg-[#0B0B0D] px-3.5 py-2 rounded-xl border border-white/[0.08]"
                        >
                          <Check className="w-4 h-4 text-[#F28C28] shrink-0 mt-0.5" />
                          <span className="break-all">{fileEntry}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Preview Highlights */}
                {activePreviewProduct.previewHighlights.length > 0 && (
                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wider text-[#A6A6A6] mb-2">
                      Inside Highlights
                    </h4>
                    <ul className="space-y-1.5">
                      {activePreviewProduct.previewHighlights.map((hl, idx) => (
                        <li
                          key={idx}
                          className="text-xs sm:text-sm text-[#A6A6A6] flex items-start gap-2"
                        >
                          <Check className="w-3.5 h-3.5 text-[#F28C28] mt-1 shrink-0" />
                          <span>{hl}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Price + Direct Order / Detail CTAs */}
                <div className="pt-4 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-baseline gap-2.5 tabular-nums">
                    <span className="text-2xl font-extrabold text-white">
                      {activePreviewProduct.price === 0
                        ? 'Free'
                        : formatPrice(activePreviewProduct.price)}
                    </span>
                    {activePreviewProduct.originalPrice > activePreviewProduct.price &&
                      activePreviewProduct.price > 0 && (
                        <span className="text-sm text-[#A6A6A6] line-through">
                          {formatPrice(activePreviewProduct.originalPrice)}
                        </span>
                      )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => handleAddToCart(activePreviewProduct)}
                      className={`inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
                        getDigitalCartQuantity(activePreviewProduct.id) > 0
                          ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/20'
                          : 'border-[#F28C28]/50 bg-[#F28C28]/10 hover:bg-[#F28C28]/20 text-[#F28C28]'
                      }`}
                    >
                      <ShoppingCart className="w-4 h-4 shrink-0" />
                      <span>
                        {getDigitalCartQuantity(activePreviewProduct.id) > 0
                          ? `In Cart (${getDigitalCartQuantity(activePreviewProduct.id)})`
                          : 'Add to Cart'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleBuyNow(activePreviewProduct)}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#F28C28] hover:bg-[#D97716] text-white text-xs sm:text-sm font-bold transition-colors cursor-pointer"
                    >
                      <MessageCircle className="w-4 h-4 shrink-0" />
                      <span>Buy Now</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        onNavigate('digital-product', {
                          digitalProductId: activePreviewProduct.id,
                          section: 'digital',
                        })
                      }
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#1B1B1D] hover:bg-[#262629] border border-white/15 text-white text-xs sm:text-sm font-bold transition-colors cursor-pointer"
                    >
                      <span>Full Details</span>
                      <ArrowRight className="w-4 h-4 shrink-0" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* 5. DARK EDITORIAL CONTACT STRIP */}
      <section className="mt-16 sm:mt-22 border-t border-white/[0.08] editorial-contact-atmosphere py-14 sm:py-20">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center space-y-5">
          <p className="text-[11px] font-bold uppercase tracking-[0.24em] text-[#F28C28]">
            Custom Templates &amp; Digital Support
          </p>
          <h2
            className="text-2xl sm:text-3xl lg:text-4xl font-black tracking-[0.03em] uppercase text-white"
            style={{ textWrap: 'balance' }}
          >
            Need a Custom Website Template?
          </h2>
          <p className="text-sm sm:text-base text-[#A6A6A6] max-w-xl mx-auto leading-relaxed">
            Message Shopcart on WhatsApp for tailored template customization, bundle questions, or
            to commission a bespoke storefront through Shopcart Studio.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
            <a
              href={SHOPCART_WHATSAPP_BASE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-[#F28C28] hover:bg-[#D97716] text-white text-sm font-bold transition-colors min-h-[48px]"
            >
              <MessageCircle className="w-4 h-4 shrink-0" />
              <span>Contact Us on WhatsApp</span>
              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
            </a>
            <button
              type="button"
              onClick={() => onNavigate('studio', { section: 'studio' })}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-[#1B1B1D] hover:bg-[#262629] border border-white/15 hover:border-[#F28C28]/60 text-white text-sm font-bold transition-colors cursor-pointer min-h-[48px]"
            >
              <Sparkles className="w-4 h-4 text-[#F28C28] shrink-0" />
              <span>Explore Shopcart Studio</span>
            </button>
          </div>
          <p className="text-xs text-[#A6A6A6] inline-flex items-center justify-center gap-1.5 pt-2 tabular-nums">
            <Phone className="w-3.5 h-3.5 text-[#F28C28]" />
            <span>WhatsApp Support: {SHOPCART_WHATSAPP_NUMBER_DISPLAY}</span>
          </p>
        </div>
      </section>

      {/* Lightbox Modal for Full-Resolution Preview */}
      {lightboxImage && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={lightboxImage.title}
          onClick={() => setLightboxImage(null)}
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-xs flex items-center justify-center p-4 sm:p-8"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-4xl w-full bg-[#151515] rounded-2xl overflow-hidden border border-white/15 shadow-2xl"
          >
            <div className="flex items-center justify-between px-5 py-3.5 bg-[#1B1B1D] border-b border-white/10 text-white">
              <span className="text-sm font-bold truncate">{lightboxImage.title}</span>
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                aria-label="Close preview"
                className="p-1.5 rounded-lg text-[#A6A6A6] hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="aspect-[4/3] w-full bg-[#0B0B0D]">
              <img
                src={lightboxImage.url}
                alt={lightboxImage.title}
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
