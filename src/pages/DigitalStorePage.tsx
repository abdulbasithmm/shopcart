import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  Eye,
  FileText,
  Layers,
  Maximize2,
  MessageCircle,
  Search,
  ShieldCheck,
  ShoppingCart,
  SlidersHorizontal,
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
import { buildDigitalWhatsAppOrderUrl, openWhatsAppUrl } from '../utils/whatsapp';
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

  // Interactive Digital Product Preview Area state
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

  const visibleCategories = useMemo(
    () => categories.filter((c) => c.isActive && (categoryCounts.get(c.id) || 0) > 0),
    [categories, categoryCounts]
  );

  const featuredSpotlight = useMemo(() => {
    return products.find((p) => p.isFeatured) || products[0] || null;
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

  const handleEditCart = (product: DigitalProduct) => {
    if (!isInDigitalCart(product.id)) {
      addDigitalToCart(product, 1);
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

  const previewGallery = useMemo(() => {
    if (!activePreviewProduct) return [];
    const imgs = activePreviewProduct.previewImages?.filter(Boolean) || [];
    return imgs.length > 0 ? imgs : [activePreviewProduct.coverImage].filter(Boolean);
  }, [activePreviewProduct]);

  return (
    <div className="min-h-screen bg-[#fffcf8] text-slate-900 pb-20">
      {/* 1. SHOPCART ORANGE-THEMED CURVED DIGITAL HERO */}
      <section className="max-w-7xl mx-auto px-2.5 sm:px-6 lg:px-8 pt-4 sm:pt-6">
        <div className="relative rounded-[24px] sm:rounded-[30px] bg-gradient-to-br from-[#f59e0b] via-[#e58400] to-[#cc6800] text-white overflow-hidden shadow-[0_18px_42px_-16px_rgba(229,132,0,0.55)] border border-orange-400/40">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              backgroundImage:
                'radial-gradient(circle at 86% 14%, rgba(255, 255, 255, 0.24), transparent 44%), radial-gradient(circle at 10% 92%, rgba(255, 237, 213, 0.18), transparent 42%)',
            }}
          />

          <div className="relative px-4 sm:px-8 lg:px-10 py-7 sm:py-10 lg:py-12">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 lg:gap-9 items-center">
              {/* Left Editorial Copy + Curved Search */}
              <div className="lg:col-span-7 space-y-4 sm:space-y-5">
                <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-[0.16em] text-orange-50">
                  <Layers className="w-4 h-4" />
                  <span>Shopcart Digital · Instant Access</span>
                </div>

                <h1 className="text-2xl sm:text-4xl lg:text-[44px] font-extrabold tracking-tight leading-[1.12] text-white">
                  Curated digital products built for creators, founders &amp; teams.
                </h1>

                <p className="text-sm sm:text-base text-orange-50/95 max-w-2xl leading-relaxed">
                  Explore eBooks, modular Notion &amp; Figma templates, masterclasses, and desktop
                  utilities. Preview what&apos;s inside and get instant delivery directly on
                  WhatsApp.
                </p>

                {/* Curved White Search Bar aligned with Shopcart orange theme */}
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-1 max-w-2xl">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-[#c76800] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search eBooks, templates, courses, software..."
                      aria-label="Search digital products"
                      className="w-full pl-10 pr-9 py-3 rounded-2xl bg-white text-sm text-slate-900 placeholder:text-slate-400 border border-white/80 shadow-sm focus:outline-none focus:ring-2 focus:ring-white/80"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        aria-label="Clear digital search"
                        className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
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
                    className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl bg-white hover:bg-orange-50 text-[#c76800] text-sm font-extrabold shadow-sm transition-colors shrink-0 cursor-pointer"
                  >
                    <span>Browse Catalog</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>

                {/* Unboxed Value Line */}
                <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-2 text-xs font-semibold text-orange-50 border-t border-white/20">
                  <span className="inline-flex items-center gap-1.5">
                    <Zap className="w-3.5 h-3.5 text-white" />
                    Instant Digital Delivery
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Eye className="w-3.5 h-3.5 text-white" />
                    Interactive File Preview
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-white" />
                    Direct WhatsApp Ordering
                  </span>
                </div>
              </div>

              {/* Right Featured Spotlight Card (Crisp Curved White Card over Orange Hero) */}
              {featuredSpotlight && (
                <div className="lg:col-span-5">
                  <div className="bg-white text-slate-900 rounded-[22px] sm:rounded-[24px] overflow-hidden shadow-xl border border-orange-100">
                    <div
                      onClick={() =>
                        onNavigate('digital-product', { digitalProductId: featuredSpotlight.id })
                      }
                      className="relative aspect-[4/3] w-full overflow-hidden bg-slate-900 cursor-pointer group"
                    >
                      <img
                        src={featuredSpotlight.coverImage}
                        alt={featuredSpotlight.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                      />
                    </div>
                    <div className="p-4 sm:p-5 space-y-3">
                      <div>
                        <p className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-[#e58400]">
                          Featured Release · {featuredSpotlight.categoryName} ·{' '}
                          {featuredSpotlight.fileFormat}
                        </p>
                        <h2 className="text-base sm:text-lg font-bold text-slate-900 leading-snug mt-1 line-clamp-1">
                          {featuredSpotlight.title}
                        </h2>
                        <p className="text-xs sm:text-sm text-slate-600 mt-1 line-clamp-2">
                          {featuredSpotlight.tagline || featuredSpotlight.shortDescription}
                        </p>
                      </div>
                      <div className="flex items-center justify-between gap-3 pt-1">
                        <div className="flex items-baseline gap-2 tabular-nums">
                          <span className="text-xl font-extrabold text-slate-900">
                            {formatPrice(featuredSpotlight.price)}
                          </span>
                          {featuredSpotlight.originalPrice > featuredSpotlight.price && (
                            <span className="text-xs text-slate-400 line-through">
                              {formatPrice(featuredSpotlight.originalPrice)}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleEditCart(featuredSpotlight)}
                            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                              getDigitalCartQuantity(featuredSpotlight.id) > 0
                                ? 'border-[#0b5c37] bg-emerald-50 text-[#0b5c37] hover:bg-emerald-100'
                                : 'border-orange-200 bg-orange-50/70 hover:bg-orange-100/80 text-[#c76800]'
                            }`}
                          >
                            <ShoppingCart className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              {getDigitalCartQuantity(featuredSpotlight.id) > 0
                                ? `Edit Cart (${getDigitalCartQuantity(featuredSpotlight.id)})`
                                : 'Edit Cart'}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onNavigate('digital-product', {
                                digitalProductId: featuredSpotlight.id,
                                section: 'digital',
                              })
                            }
                            className="px-3.5 py-2 rounded-xl bg-[#e58400] hover:bg-[#cf7700] text-xs font-bold text-white transition-colors cursor-pointer"
                          >
                            Details
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* 2. DYNAMIC CATEGORY STRIP & LARGE-COVER DIGITAL CATALOG */}
      <section
        ref={catalogSectionRef}
        className="max-w-7xl mx-auto px-2.5 sm:px-6 lg:px-8 pt-8 sm:pt-10"
      >
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-4 border-b border-orange-200/70">
          <div>
            <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-[#e58400]">
              Digital Library
            </p>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 mt-1">
              Explore Digital Releases
            </h2>
          </div>

          <div className="flex items-center gap-2.5 self-start md:self-auto">
            <SlidersHorizontal className="w-4 h-4 text-[#e58400] shrink-0" />
            <label htmlFor="digital-sort" className="text-xs font-semibold text-slate-600">
              Sort
            </label>
            <select
              id="digital-sort"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              className="text-xs sm:text-sm font-semibold bg-white border border-orange-200 rounded-xl px-3 py-2 text-slate-800 focus:outline-none focus:border-[#e58400]"
            >
              <option value="featured">Featured First</option>
              <option value="newest">Newest Releases</option>
              <option value="price-low">Price: Low to High</option>
              <option value="price-high">Price: High to Low</option>
            </select>
          </div>
        </div>

        {/* Dynamic Category Tabs (Orange Theme + Smooth Curves) */}
        <div
          data-no-swipe="true"
          className="flex items-center gap-2 overflow-x-auto py-4 scrollbar-hide"
        >
          <button
            type="button"
            onClick={() => setSelectedCategoryId('all')}
            className={`shrink-0 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold border transition-all cursor-pointer ${
              selectedCategoryId === 'all'
                ? 'bg-[#e58400] text-white border-[#e58400] shadow-sm'
                : 'bg-white text-slate-700 border-orange-200/80 hover:border-[#e58400] hover:text-[#c76800]'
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
                onClick={() => setSelectedCategoryId(cat.id)}
                className={`shrink-0 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold border transition-all cursor-pointer ${
                  isActive
                    ? 'bg-[#e58400] text-white border-[#e58400] shadow-sm'
                    : 'bg-white text-slate-700 border-orange-200/80 hover:border-[#e58400] hover:text-[#c76800]'
                }`}
              >
                {cat.name}{' '}
                <span className="ml-1 opacity-80 tabular-nums">({count})</span>
              </button>
            );
          })}
        </div>

        {/* Large-Cover Digital Product Grid */}
        {isLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-6 mt-2">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="bg-white rounded-[22px] border border-orange-100 overflow-hidden animate-pulse"
              >
                <div className="aspect-[4/3] bg-orange-100/60" />
                <div className="p-5 space-y-3">
                  <div className="h-3 w-1/3 bg-orange-100 rounded" />
                  <div className="h-5 w-3/4 bg-slate-200 rounded" />
                  <div className="h-4 w-full bg-slate-100 rounded" />
                  <div className="h-10 w-full bg-orange-100/70 rounded-xl mt-4" />
                </div>
              </div>
            ))}
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="bg-white rounded-[22px] border border-orange-200/80 p-10 text-center mt-2">
            <Layers className="w-10 h-10 text-orange-300 mx-auto mb-3" />
            <h3 className="text-lg font-bold text-slate-900">
              No digital products match your filter
            </h3>
            <p className="text-sm text-slate-500 mt-1">
              Try switching categories or clearing your search query.
            </p>
            <button
              type="button"
              onClick={() => {
                setSelectedCategoryId('all');
                setSearchQuery('');
              }}
              className="mt-4 px-5 py-2.5 rounded-xl bg-[#e58400] hover:bg-[#cf7700] text-white text-sm font-bold transition-colors cursor-pointer"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-6 mt-2">
            {filteredProducts.map((item) => {
              const savingsPct =
                item.originalPrice > item.price
                  ? Math.round(((item.originalPrice - item.price) / item.originalPrice) * 100)
                  : 0;
              const isSelectedForPreview = activePreviewProduct?.id === item.id;

              return (
                <article
                  key={item.id}
                  className={`group bg-white rounded-[22px] border overflow-hidden flex flex-col transition-all duration-200 hover:shadow-lg ${
                    isSelectedForPreview
                      ? 'border-[#e58400] ring-2 ring-[#e58400]/20'
                      : 'border-orange-200/70 hover:border-[#e58400]/60'
                  }`}
                >
                  {/* Full-bleed large 4:3 cover image */}
                  <div
                    onClick={() =>
                      onNavigate('digital-product', { digitalProductId: item.id })
                    }
                    className="relative aspect-[4/3] w-full overflow-hidden bg-slate-900 cursor-pointer"
                  >
                    <img
                      src={item.coverImage}
                      alt={item.title}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                    />
                  </div>

                  {/* Clean editorial card content */}
                  <div className="p-4 sm:p-5 flex-1 flex flex-col">
                    <p className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-[#e58400] truncate">
                      {item.categoryName} · {item.fileFormat}
                      {item.version ? ` · ${item.version}` : ''}
                    </p>

                    <h3
                      onClick={() =>
                        onNavigate('digital-product', { digitalProductId: item.id })
                      }
                      className="text-lg font-bold text-slate-900 mt-1.5 leading-snug cursor-pointer group-hover:text-[#e58400] transition-colors line-clamp-2"
                    >
                      {item.title}
                    </h3>

                    <p className="text-sm text-slate-600 mt-2 leading-relaxed line-clamp-2 flex-1">
                      {item.shortDescription}
                    </p>

                    {/* Price & File Size Row */}
                    <div className="mt-4 pt-3.5 border-t border-orange-100 flex items-center justify-between gap-2">
                      <div className="flex items-baseline gap-2 tabular-nums">
                        <span className="text-xl font-extrabold text-slate-900">
                          {formatPrice(item.price)}
                        </span>
                        {item.originalPrice > item.price && (
                          <span className="text-xs text-slate-400 line-through">
                            {formatPrice(item.originalPrice)}
                          </span>
                        )}
                        {savingsPct > 0 && (
                          <span className="text-xs font-bold text-[#e58400]">
                            Save {savingsPct}%
                          </span>
                        )}
                      </div>
                      {item.fileSize && (
                        <span className="text-xs text-slate-500 tabular-nums shrink-0">
                          {item.fileSize}
                        </span>
                      )}
                    </div>

                    {/* Curved Action Row (Edit Cart + View Details) */}
                    <div className="mt-4 grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => handleEditCart(item)}
                        className={`inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
                          getDigitalCartQuantity(item.id) > 0
                            ? 'border-[#0b5c37] bg-emerald-50 text-[#0b5c37] hover:bg-emerald-100'
                            : 'border-orange-200 bg-orange-50/70 hover:bg-orange-100/80 text-[#c76800]'
                        }`}
                      >
                        <ShoppingCart className="w-4 h-4 shrink-0" />
                        <span className="truncate">
                          {getDigitalCartQuantity(item.id) > 0
                            ? `Edit Cart (${getDigitalCartQuantity(item.id)})`
                            : 'Edit Cart'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onNavigate('digital-product', {
                            digitalProductId: item.id,
                            section: 'digital',
                          })
                        }
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-[#e58400] hover:bg-[#cf7700] text-xs sm:text-sm font-bold text-white transition-colors cursor-pointer"
                      >
                        <span>View Details</span>
                        <ArrowRight className="w-4 h-4 shrink-0" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* 3. DEDICATED INTERACTIVE DIGITAL PRODUCT PREVIEW AREA (CURVED ORANGE THEME) */}
      {activePreviewProduct && (
        <section
          ref={previewSectionRef}
          className="max-w-7xl mx-auto px-2.5 sm:px-6 lg:px-8 pt-10 sm:pt-14"
        >
          <div className="bg-white rounded-[24px] sm:rounded-[28px] border border-orange-200/90 shadow-sm overflow-hidden">
            {/* Warm Orange Header Bar */}
            <div className="px-5 sm:px-8 py-5 bg-gradient-to-r from-[#e58400] via-[#ee8f00] to-[#f59e0b] text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-orange-50">
                  Interactive Preview Area
                </p>
                <h2 className="text-xl sm:text-2xl font-extrabold mt-0.5">
                  Inspect Inside Before You Download
                </h2>
              </div>
              <p className="text-xs sm:text-sm text-orange-50/95 max-w-md">
                Switch between digital items below to inspect artwork, included files, format
                compatibility, and licensing.
              </p>
            </div>

            {/* Quick Product Switcher Rail */}
            <div
              data-no-swipe="true"
              className="px-4 sm:px-8 py-3.5 bg-orange-50/60 border-b border-orange-200/70 flex items-center gap-2.5 overflow-x-auto scrollbar-hide"
            >
              {products.map((prod) => {
                const selected = prod.id === activePreviewProduct.id;
                return (
                  <button
                    key={prod.id}
                    type="button"
                    onClick={() => handleSelectPreview(prod.id, false)}
                    className={`shrink-0 flex items-center gap-2.5 px-3 py-2 rounded-2xl border text-left transition-all cursor-pointer ${
                      selected
                        ? 'bg-white border-[#e58400] shadow-xs text-slate-900 ring-1 ring-[#e58400]/25'
                        : 'bg-white/60 border-transparent hover:bg-white hover:border-orange-200 text-slate-600'
                    }`}
                  >
                    <img
                      src={prod.coverImage}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="w-10 h-8 rounded-lg object-cover shrink-0 bg-slate-200"
                    />
                    <div className="min-w-0 max-w-[180px]">
                      <div className="text-xs font-bold truncate">{prod.title}</div>
                      <div className="text-[10px] text-slate-500 truncate">
                        {prod.categoryName} · {prod.fileFormat}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Preview Content Split */}
            <div className="p-4 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-7 lg:gap-9 items-start">
              {/* Visual Artwork Previewer */}
              <div className="lg:col-span-6 space-y-3">
                <div className="relative aspect-[4/3] w-full rounded-2xl overflow-hidden bg-slate-900 border border-orange-200/70 group">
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
                    className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#e58400]/95 hover:bg-[#cf7700] text-white text-xs font-bold shadow-md transition-colors cursor-pointer"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                    <span>Expand Preview</span>
                  </button>
                </div>

                {previewGallery.length > 1 && (
                  <div className="flex items-center gap-2.5 overflow-x-auto">
                    {previewGallery.map((imgUrl, idx) => (
                      <button
                        key={`${activePreviewProduct.id}-thumb-${idx}`}
                        type="button"
                        onClick={() => setPreviewImageIdx(idx)}
                        className={`relative w-20 aspect-[4/3] rounded-xl overflow-hidden border-2 shrink-0 cursor-pointer transition-all ${
                          previewImageIdx === idx
                            ? 'border-[#e58400]'
                            : 'border-orange-100 opacity-75 hover:opacity-100'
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
                  <p className="text-xs sm:text-sm text-slate-700 bg-orange-50/70 border border-orange-200/70 rounded-2xl px-4 py-3 leading-relaxed">
                    {activePreviewProduct.previewSummary}
                  </p>
                )}
              </div>

              {/* Right Manifest, Specs & Instant Action */}
              <div className="lg:col-span-6 space-y-5">
                <div>
                  <p className="text-xs font-extrabold uppercase tracking-[0.14em] text-[#e58400]">
                    {activePreviewProduct.categoryName} · {activePreviewProduct.fileFormat} ·{' '}
                    {activePreviewProduct.version}
                  </p>
                  <h3 className="text-2xl font-extrabold text-slate-900 mt-1">
                    {activePreviewProduct.title}
                  </h3>
                  <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                    {activePreviewProduct.fullDescription || activePreviewProduct.shortDescription}
                  </p>
                </div>

                {/* Structured Specs Grid */}
                <div className="grid grid-cols-2 gap-3 text-xs sm:text-sm bg-orange-50/50 rounded-2xl p-4 border border-orange-200/70">
                  <div>
                    <div className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold">
                      Format &amp; Size
                    </div>
                    <div className="font-bold text-slate-900 mt-0.5 tabular-nums">
                      {activePreviewProduct.fileFormat}
                      {activePreviewProduct.fileSize ? ` (${activePreviewProduct.fileSize})` : ''}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold">
                      License
                    </div>
                    <div className="font-bold text-slate-900 mt-0.5">
                      {activePreviewProduct.licenseType}
                    </div>
                  </div>
                  <div className="col-span-2 pt-2 border-t border-orange-200/70">
                    <div className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold">
                      Compatibility
                    </div>
                    <div className="font-medium text-slate-800 mt-0.5">
                      {activePreviewProduct.compatibility}
                    </div>
                  </div>
                </div>

                {/* Included Files Manifest */}
                {activePreviewProduct.includedFiles.length > 0 && (
                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 mb-2.5 flex items-center gap-1.5">
                      <FileText className="w-4 h-4 text-[#e58400]" />
                      Included Download Files
                    </h4>
                    <ul className="space-y-1.5">
                      {activePreviewProduct.includedFiles.map((fileEntry, idx) => (
                        <li
                          key={idx}
                          className="text-xs sm:text-sm text-slate-700 flex items-start gap-2 font-mono bg-orange-50/40 px-3.5 py-2 rounded-xl border border-orange-200/60"
                        >
                          <Check className="w-4 h-4 text-[#e58400] shrink-0 mt-0.5" />
                          <span className="break-all">{fileEntry}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Preview Highlights */}
                {activePreviewProduct.previewHighlights.length > 0 && (
                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 mb-2">
                      Inside Highlights
                    </h4>
                    <ul className="space-y-1.5">
                      {activePreviewProduct.previewHighlights.map((hl, idx) => (
                        <li
                          key={idx}
                          className="text-xs sm:text-sm text-slate-700 flex items-start gap-2"
                        >
                          <span className="w-1.5 h-1.5 rounded-full bg-[#e58400] mt-2 shrink-0" />
                          <span>{hl}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Price + Direct Order / Detail CTAs */}
                <div className="pt-4 border-t border-orange-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-baseline gap-2.5 tabular-nums">
                    <span className="text-2xl font-extrabold text-slate-900">
                      {formatPrice(activePreviewProduct.price)}
                    </span>
                    {activePreviewProduct.originalPrice > activePreviewProduct.price && (
                      <span className="text-sm text-slate-400 line-through">
                        {formatPrice(activePreviewProduct.originalPrice)}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => handleEditCart(activePreviewProduct)}
                      className={`inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border text-sm font-bold transition-colors cursor-pointer ${
                        getDigitalCartQuantity(activePreviewProduct.id) > 0
                          ? 'border-[#0b5c37] bg-emerald-50 text-[#0b5c37] hover:bg-emerald-100'
                          : 'border-orange-300 bg-orange-50/70 hover:bg-orange-100/80 text-[#c76800]'
                      }`}
                    >
                      <ShoppingCart className="w-4 h-4" />
                      <span>
                        {getDigitalCartQuantity(activePreviewProduct.id) > 0
                          ? `Edit Cart (${getDigitalCartQuantity(activePreviewProduct.id)})`
                          : 'Edit Cart'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleWhatsAppOrder(activePreviewProduct)}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0b5c37] hover:bg-[#08472a] text-white text-sm font-bold shadow-xs transition-colors cursor-pointer"
                    >
                      <MessageCircle className="w-4 h-4" />
                      <span>Order via WhatsApp</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onNavigate('digital-product', {
                          digitalProductId: activePreviewProduct.id,
                          section: 'digital',
                        })
                      }
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#e58400] hover:bg-[#cf7700] text-white text-sm font-bold transition-colors cursor-pointer"
                    >
                      <span>Full Details</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Lightbox Modal for Full-Resolution Preview */}
      {lightboxImage && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={lightboxImage.title}
          onClick={() => setLightboxImage(null)}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 sm:p-8"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-4xl w-full bg-white rounded-3xl overflow-hidden border border-orange-200 shadow-2xl"
          >
            <div className="flex items-center justify-between px-5 py-3.5 bg-gradient-to-r from-[#e58400] to-[#f59e0b] text-white">
              <span className="text-sm font-bold truncate">{lightboxImage.title}</span>
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                aria-label="Close preview"
                className="p-1.5 rounded-xl text-white hover:bg-white/20 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="aspect-[4/3] w-full bg-slate-950">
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
