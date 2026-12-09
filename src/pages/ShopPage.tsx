import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Filter,
  Grid,
  List,
  Star,
  ShoppingBag,
  Heart,
  Eye,
  RotateCcw,
  SlidersHorizontal,
  ChevronRight,
  ChevronLeft,
  X,
  Search,
  Zap,
  Check,
  ArrowUpDown,
  Sparkles,
  MessageCircle,
} from 'lucide-react';
import { Product, PageView, CartItem } from '../types';
import { CATEGORIES as FALLBACK_CATEGORIES } from '../data/mockData';
import { ProductImage } from '../components/common/ProductImage';
import { formatPrice } from '../utils/format';
import { useCart } from '../context/CartContext';
import { useToast } from '../context/ToastContext';
import { useLanguage } from '../context/LanguageContext';
import { fetchProducts, fetchCategories } from '../services/productService';
import { isSupabaseConfigured } from '../lib/supabase';
import { runSmartCatalogSearch } from '../utils/smartSearch';
import { trackStorefrontEvent } from '../services/analyticsService';

interface ShopPageProps {
  initialCategory?: string;
  initialQuery?: string;
  onNavigate: (
    page: PageView,
    params?: { productId?: string; category?: string; buyNowItem?: CartItem | null }
  ) => void;
  onQuickView: (product: Product) => void;
}

export const ShopPage: React.FC<ShopPageProps> = ({
  initialCategory = 'all',
  initialQuery = '',
  onNavigate,
  onQuickView,
}) => {
  const { addToCart, toggleWishlist, isInWishlist } = useCart();
  const { showToast } = useToast();
  const { t } = useLanguage();

  // Filter States
  const [selectedCategory, setSelectedCategory] = useState(initialCategory);
  const [selectedBrands, setSelectedBrands] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState(initialQuery);
  const [minPrice, setMinPrice] = useState(0);
  const [maxPrice, setMaxPrice] = useState(200000);
  const [minRating, setMinRating] = useState(0);
  const [inStockOnly, setInStockOnly] = useState(false);
  const [sortBy, setSortBy] = useState<'popularity' | 'price-low' | 'price-high' | 'rating' | 'newest'>('popularity');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [isMobileFiltersOpen, setIsMobileFiltersOpen] = useState(false);

  // Pagination & Load More States
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(9);
  const [visibleCount, setVisibleCount] = useState(9);

  const productGridRef = useRef<HTMLDivElement>(null);

  // Sync props when user searches or clicks category externally
  useEffect(() => {
    if (initialCategory) {
      setSelectedCategory(initialCategory);
      setCurrentPage(1);
      setVisibleCount(itemsPerPage);
    }
  }, [initialCategory]);

  useEffect(() => {
    if (initialQuery !== undefined) {
      setSearchQuery(initialQuery);
      setCurrentPage(1);
      setVisibleCount(itemsPerPage);
    }
  }, [initialQuery]);

  // Supabase real-time data state (strictly real products — no hardcoded demo fallback)
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState(FALLBACK_CATEGORIES);
  const [isLiveFromSupabase, setIsLiveFromSupabase] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let isMounted = true;
    async function loadShopData() {
      setIsLoading(true);
      try {
        const [res, cats] = await Promise.all([fetchProducts(), fetchCategories()]);
        if (isMounted) {
          setProducts(res.products || []);
          setIsLiveFromSupabase(res.isFromSupabase);
          if (cats && cats.length > 0) {
            setCategories(cats);
          }
        }
      } catch (err) {
        console.warn('Could not load shop catalog:', err);
        if (isMounted) {
          setProducts([]);
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    }
    loadShopData();
    return () => {
      isMounted = false;
    };
  }, []);

  // Extract all unique brands dynamically
  const allBrands = useMemo(() => {
    const brandsSet = new Set<string>();
    products.forEach((p) => brandsSet.add(p.brand));
    return Array.from(brandsSet).sort();
  }, [products]);

  // Track category views for privacy-conscious aggregate analytics
  useEffect(() => {
    if (selectedCategory && selectedCategory !== 'all') {
      trackStorefrontEvent({
        eventType: 'category_view',
        category: selectedCategory,
        entityLabel: selectedCategory,
        page: 'shop',
      });
    }
  }, [selectedCategory]);

  // Filter products by Smart Search (natural language, INR budget, typos, synonyms), category, brands, price range, rating, in-stock
  const filteredProducts = useMemo(() => {
    const trimmedQuery = searchQuery.trim();
    const lowerQuery = trimmedQuery.toLowerCase();
    const isSpecialQuickToken =
      lowerQuery === 'deal' ||
      lowerQuery === 'deals' ||
      lowerQuery === 'trending' ||
      lowerQuery === 'bestseller' ||
      lowerQuery === 'best seller' ||
      lowerQuery === 'new' ||
      lowerQuery === 'new arrival';

    // When a natural-language or text search query is active, run Smart Search ranking first
    let baseList = products;
    if (trimmedQuery && !isSpecialQuickToken) {
      const smart = runSmartCatalogSearch(trimmedQuery, products, [], {
        category: selectedCategory,
        limitPhysical: products.length || 200,
        limitDigital: 0,
      });
      baseList = smart.physical;
    }

    return baseList.filter((product) => {
      // 1. Category Filter
      if (selectedCategory !== 'all' && product.category !== selectedCategory) {
        return false;
      }

      // 2. Curated Quick-Nav Token Filter (deal, trending, bestseller, new)
      if (trimmedQuery && isSpecialQuickToken) {
        const matchesSpecialToken =
          ((lowerQuery === 'deal' || lowerQuery === 'deals') &&
            (product.isSpecialOffer || (product.discountPercentage || 0) > 0 || product.originalPrice > product.price)) ||
          (lowerQuery === 'trending' &&
            (product.isFeatured || product.isBestSeller || product.rating >= 4.5)) ||
          ((lowerQuery === 'bestseller' || lowerQuery === 'best seller') && product.isBestSeller) ||
          ((lowerQuery === 'new' || lowerQuery === 'new arrival') && product.isNewArrival);

        if (!matchesSpecialToken) {
          return false;
        }
      }

      // 3. Brand Filter (Multi-select)
      if (selectedBrands.length > 0 && !selectedBrands.includes(product.brand)) {
        return false;
      }

      // 4. Price Range
      if (product.price < minPrice || product.price > maxPrice) {
        return false;
      }

      // 5. Rating Filter
      if (minRating > 0 && product.rating < minRating) {
        return false;
      }

      // 6. In Stock Filter
      if (inStockOnly && !product.inStock) {
        return false;
      }

      return true;
    }).sort((a, b) => {
      // Sorting Options
      if (sortBy === 'price-low') {
        return a.price - b.price;
      }
      if (sortBy === 'price-high') {
        return b.price - a.price;
      }
      if (sortBy === 'rating') {
        return b.rating - a.rating;
      }
      if (sortBy === 'newest') {
        const aNew = a.isNewArrival ? 1 : 0;
        const bNew = b.isNewArrival ? 1 : 0;
        if (bNew !== aNew) return bNew - aNew;
        return b.id.localeCompare(a.id);
      }
      // 'popularity' (Default)
      const aScore = (a.isBestSeller ? 100 : 0) + (a.isNewArrival ? 80 : 0) + (a.isFeatured ? 50 : 0) + a.rating * 10 + a.reviewsCount * 0.1;
      const bScore = (b.isBestSeller ? 100 : 0) + (b.isNewArrival ? 80 : 0) + (b.isFeatured ? 50 : 0) + b.rating * 10 + b.reviewsCount * 0.1;
      if (bScore !== aScore) return bScore - aScore;
      return b.id.localeCompare(a.id);
    });
  }, [products, selectedCategory, searchQuery, selectedBrands, minPrice, maxPrice, minRating, inStockOnly, sortBy]);

  // Reset page when filters change
  useEffect(() => {
    setCurrentPage(1);
    setVisibleCount(itemsPerPage);
  }, [selectedCategory, searchQuery, selectedBrands, minPrice, maxPrice, minRating, inStockOnly, sortBy, itemsPerPage]);

  // Paginated slices
  const totalPages = Math.ceil(filteredProducts.length / itemsPerPage);
  const paginatedProducts = useMemo(() => {
    const startIndex = (currentPage - 1) * itemsPerPage;
    return filteredProducts.slice(startIndex, startIndex + itemsPerPage);
  }, [filteredProducts, currentPage, itemsPerPage]);

  // For Load More view
  const loadMoreProducts = useMemo(() => {
    return filteredProducts.slice(0, visibleCount);
  }, [filteredProducts, visibleCount]);

  const handlePageChange = (newPage: number) => {
    setCurrentPage(newPage);
    if (productGridRef.current) {
      productGridRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleLoadMore = () => {
    setVisibleCount((prev) => Math.min(prev + itemsPerPage, filteredProducts.length));
  };

  const handleToggleBrand = (brand: string) => {
    setSelectedBrands((prev) =>
      prev.includes(brand) ? prev.filter((b) => b !== brand) : [...prev, brand]
    );
  };

  const resetFilters = () => {
    setSelectedCategory('all');
    setSelectedBrands([]);
    setSearchQuery('');
    setMinPrice(0);
    setMaxPrice(200000);
    setMinRating(0);
    setInStockOnly(false);
    setSortBy('popularity');
    setCurrentPage(1);
    setVisibleCount(itemsPerPage);
  };

  const handleBuyNow = (product: Product) => {
    if (!product.inStock) {
      showToast('This product is currently out of stock.', 'error');
      return;
    }
    onNavigate('checkout', {
      buyNowItem: {
        product,
        quantity: 1,
        selectedColor: product.colors?.[0]?.name,
        selectedSize: product.sizes?.[0],
      },
    });
  };

  const hasActiveFilters =
    selectedCategory !== 'all' ||
    selectedBrands.length > 0 ||
    searchQuery.trim() !== '' ||
    minPrice > 0 ||
    maxPrice < 200000 ||
    minRating > 0 ||
    inStockOnly;

  return (
    <div className="w-full max-w-full overflow-x-hidden bg-slate-50 text-slate-900">
      <div className="max-w-7xl mx-auto px-2.5 sm:px-6 lg:px-8 py-4 sm:py-8 space-y-4 sm:space-y-6 w-full">
        {/* Breadcrumb Navigation */}
        <nav className="flex items-center gap-2 text-xs text-slate-500">
          <button
            onClick={() => onNavigate('home')}
            className="hover:text-slate-900 transition-colors cursor-pointer"
          >
            Home
          </button>
          <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
          <span className="text-slate-900 font-semibold">Shop Catalog</span>
          {selectedCategory !== 'all' && (
            <>
              <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
              <span className="text-[#e58400] font-semibold">{selectedCategory}</span>
            </>
          )}
        </nav>

        {/* Page Header Strip & Toolbar */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-200">
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
                {selectedCategory === 'all' ? t.shop.allProducts : selectedCategory}
              </h1>
              <span className="px-2.5 py-0.5 rounded bg-white border border-slate-200 text-[#e58400] font-bold text-xs">
                {filteredProducts.length} items
              </span>
            </div>
            <p className="text-xs text-slate-600 mt-1">
              Browse our hand-picked inventory with free insured shipping on orders over ₹499.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* In-page Search Bar */}
            <div className="relative flex-1 sm:w-64">
              <input
                type="text"
                placeholder="Search in catalog or SKU..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full py-2 pl-8 pr-7 text-xs bg-slate-50 hover:bg-slate-100 focus:bg-white text-slate-900 placeholder:text-slate-400 rounded-lg border border-slate-200 focus:outline-none focus:border-[#e58400] transition-all"
              />
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-900 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Mobile Filter Trigger Button */}
            <button
              onClick={() => setIsMobileFiltersOpen(true)}
              className="lg:hidden flex items-center gap-2 px-3.5 py-2 bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-900 cursor-pointer hover:bg-slate-100"
            >
              <Filter className="w-4 h-4 text-[#e58400]" />
              <span>{t.shop.filters}</span>
              {hasActiveFilters && (
                <span className="w-2 h-2 rounded-full bg-amber-200" />
              )}
            </button>

            {/* Sorting Dropdown */}
            <div className="flex items-center gap-2 text-xs">
              <span className="text-slate-500 hidden xl:inline font-medium">{t.shop.sortBy}:</span>
              <div className="relative">
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as any)}
                  className="pl-3 pr-8 py-2 bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-900 focus:outline-none focus:border-[#e58400] appearance-none cursor-pointer"
                >
                  <option value="popularity">{t.shop.sortFeatured}</option>
                  <option value="price-low">{t.shop.sortPriceLow}</option>
                  <option value="price-high">{t.shop.sortPriceHigh}</option>
                  <option value="rating">{t.shop.sortRating}</option>
                  <option value="newest">{t.shop.sortNewest}</option>
                </select>
                <ArrowUpDown className="w-3 h-3 text-slate-500 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>

            {/* Grid / List Layout Switcher */}
            <div className="flex items-center p-1 bg-slate-50 border border-slate-200 rounded-lg">
              <button
                onClick={() => setViewMode('grid')}
                className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                  viewMode === 'grid'
                    ? 'bg-slate-100 text-slate-900 font-bold'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
                title="Grid View"
              >
                <Grid className="w-4 h-4" />
              </button>
              <button
                onClick={() => setViewMode('list')}
                className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                  viewMode === 'list'
                    ? 'bg-slate-100 text-slate-900 font-bold'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
                title="List View"
              >
                <List className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Main Shop Layout: Sidebar Filters + Products Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-8 items-start">
          {/* Desktop Sidebar Filters */}
          <aside className="hidden lg:block space-y-6 sticky top-24">
            <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-6">
              <div className="flex items-center justify-between pb-3 border-b border-slate-200">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-900 flex items-center gap-2">
                  <SlidersHorizontal className="w-4 h-4 text-[#e58400]" />
                  <span>Filters</span>
                </span>
                {hasActiveFilters && (
                  <button
                    onClick={resetFilters}
                    className="text-[11px] font-bold text-[#e58400] hover:text-[#c76f00] flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Reset All</span>
                  </button>
                )}
              </div>

              {/* 1. Category Filter */}
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-2.5">
                  Categories
                </h4>
                <div className="space-y-1">
                  {categories.map((cat) => {
                    const count =
                      cat.id === 'all'
                        ? products.length
                        : products.filter((p) => p.category === cat.id).length;
                    const isSelected = selectedCategory === cat.id;

                    return (
                      <button
                        key={cat.id}
                        onClick={() => setSelectedCategory(cat.id)}
                        className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-[#e58400] text-white font-bold'
                            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                        }`}
                      >
                        <span>{cat.name}</span>
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded tabular-nums ${
                            isSelected
                              ? 'bg-black/25 text-white'
                              : 'bg-slate-50 text-slate-500'
                          }`}
                        >
                          {count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 2. Brand Filter (Multi-select) */}
              <div className="pt-4 border-t border-slate-200">
                <div className="flex items-center justify-between mb-2.5">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                    Brands
                  </h4>
                  {selectedBrands.length > 0 && (
                    <button
                      onClick={() => setSelectedBrands([])}
                      className="text-[10px] text-[#e58400] hover:underline font-semibold cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                  {allBrands.map((brand) => {
                    const count = products.filter((p) => p.brand === brand).length;
                    const isChecked = selectedBrands.includes(brand);

                    return (
                      <label
                        key={brand}
                        className="flex items-center justify-between p-1.5 rounded-lg text-xs hover:bg-slate-100 cursor-pointer transition-colors"
                      >
                        <div className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => handleToggleBrand(brand)}
                            className="w-4 h-4 rounded border-slate-200 bg-slate-50 accent-[#e58400] cursor-pointer"
                          />
                          <span className={`text-xs ${isChecked ? 'font-bold text-slate-900' : 'text-slate-600'}`}>
                            {brand}
                          </span>
                        </div>
                        <span className="text-[10px] text-slate-500 tabular-nums">({count})</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* 3. Price Filter */}
              <div className="pt-4 border-t border-slate-200">
                <div className="flex items-center justify-between mb-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                    Price Range
                  </h4>
                  <span className="text-xs font-extrabold text-[#e58400] tabular-nums">
                    {formatPrice(minPrice)} — {formatPrice(maxPrice)}
                  </span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="200000"
                  step="500"
                  value={maxPrice}
                  onChange={(e) => setMaxPrice(Number(e.target.value))}
                  className="w-full accent-[#e58400] cursor-pointer"
                />
                <div className="flex justify-between text-[11px] text-slate-500 mt-1">
                  <span>₹0</span>
                  <span>₹2,00,000+</span>
                </div>

                {/* Quick price brackets */}
                <div className="grid grid-cols-2 gap-1.5 mt-3">
                  {[
                    { label: 'Under ₹1,000', min: 0, max: 1000 },
                    { label: '₹1,000 to ₹5,000', min: 1000, max: 5000 },
                    { label: '₹5,000 to ₹15,000', min: 5000, max: 15000 },
                    { label: '₹15,000 & Above', min: 15000, max: 200000 },
                  ].map((tier) => (
                    <button
                      key={tier.label}
                      onClick={() => {
                        setMinPrice(tier.min);
                        setMaxPrice(tier.max);
                      }}
                      className={`px-2 py-1 text-[11px] rounded-lg border text-center transition-colors cursor-pointer ${
                        minPrice === tier.min && maxPrice === tier.max
                          ? 'border-[#e58400] bg-slate-100 text-slate-900 font-bold'
                          : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      {tier.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* 4. Minimum Rating Filter */}
              <div className="pt-4 border-t border-slate-200">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
                  Minimum Rating
                </h4>
                <div className="space-y-1.5">
                  {[4, 3, 0].map((star) => (
                    <label
                      key={star}
                      className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer hover:text-slate-900"
                    >
                      <input
                        type="radio"
                        name="rating"
                        checked={minRating === star}
                        onChange={() => setMinRating(star)}
                        className="accent-[#e58400] cursor-pointer"
                      />
                      {star === 0 ? (
                        <span>All Ratings</span>
                      ) : (
                        <span className="flex items-center gap-1">
                          <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                          <span>{star} Stars & Above</span>
                        </span>
                      )}
                    </label>
                  ))}
                </div>
              </div>

              {/* 5. In Stock Filter */}
              <div className="pt-4 border-t border-slate-200">
                <label className="flex items-center justify-between cursor-pointer">
                  <span className="text-xs font-semibold text-slate-600">In Stock Items Only</span>
                  <input
                    type="checkbox"
                    checked={inStockOnly}
                    onChange={(e) => setInStockOnly(e.target.checked)}
                    className="w-4 h-4 rounded accent-[#e58400] cursor-pointer"
                  />
                </label>
              </div>
            </div>
          </aside>

          {/* Main Content: Products Grid / List */}
          <main className="lg:col-span-3 space-y-6" ref={productGridRef}>
            {/* Active Filters Bar */}
            {hasActiveFilters && (
              <div className="flex flex-wrap items-center gap-2 p-3 bg-slate-50 rounded-xl border border-slate-200">
                <span className="text-xs text-slate-500 font-medium">Applied:</span>

                {selectedCategory !== 'all' && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white border border-slate-200 text-[#e58400] text-xs font-semibold">
                    <span>Category: {selectedCategory}</span>
                    <button onClick={() => setSelectedCategory('all')} className="cursor-pointer">
                      <X className="w-3 h-3 text-slate-600 hover:text-slate-900" />
                    </button>
                  </span>
                )}

                {searchQuery.trim() && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white border border-slate-200 text-slate-900 text-xs font-semibold">
                    <span>Search: &quot;{searchQuery}&quot;</span>
                    <button onClick={() => setSearchQuery('')} className="cursor-pointer">
                      <X className="w-3 h-3 text-slate-600 hover:text-slate-900" />
                    </button>
                  </span>
                )}

                {selectedBrands.map((b) => (
                  <span
                    key={b}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white border border-slate-200 text-slate-900 text-xs font-semibold"
                  >
                    <span>Brand: {b}</span>
                    <button onClick={() => handleToggleBrand(b)} className="cursor-pointer">
                      <X className="w-3 h-3 text-slate-600 hover:text-slate-900" />
                    </button>
                  </span>
                ))}

                {(minPrice > 0 || maxPrice < 200000) && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white border border-slate-200 text-slate-900 text-xs font-semibold">
                    <span>Price: {formatPrice(minPrice)} – {formatPrice(maxPrice)}</span>
                    <button
                      onClick={() => {
                        setMinPrice(0);
                        setMaxPrice(200000);
                      }}
                      className="cursor-pointer"
                    >
                      <X className="w-3 h-3 text-slate-600 hover:text-slate-900" />
                    </button>
                  </span>
                )}

                {minRating > 0 && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white border border-slate-200 text-slate-900 text-xs font-semibold">
                    <span>{minRating}+ Stars</span>
                    <button onClick={() => setMinRating(0)} className="cursor-pointer">
                      <X className="w-3 h-3 text-slate-600 hover:text-slate-900" />
                    </button>
                  </span>
                )}

                {inStockOnly && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white border border-slate-200 text-slate-900 text-xs font-semibold">
                    <span>In Stock Only</span>
                    <button onClick={() => setInStockOnly(false)} className="cursor-pointer">
                      <X className="w-3 h-3 text-slate-600 hover:text-slate-900" />
                    </button>
                  </span>
                )}

                <button
                  onClick={resetFilters}
                  className="text-xs font-bold text-[#e58400] hover:text-[#c76f00] hover:underline ml-auto cursor-pointer"
                >
                  Clear all
                </button>
              </div>
            )}

            {/* Loading / Empty State */}
            {isLoading ? (
              <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 gap-2 sm:gap-6">
                {[0, 1, 2, 3, 4, 5].map((skeleton) => (
                  <div
                    key={skeleton}
                    className="bg-white rounded-xl border border-slate-200 p-4 h-72 animate-pulse flex flex-col justify-between"
                  >
                    <div className="aspect-square bg-slate-50 rounded-lg" />
                    <div className="space-y-2 pt-3">
                      <div className="h-3 bg-slate-100 rounded w-1/3" />
                      <div className="h-3.5 bg-slate-100 rounded w-3/4" />
                    </div>
                  </div>
                ))}
              </div>
            ) : products.length === 0 ? (
              <div className="bg-white rounded-xl p-8 sm:p-12 text-center border border-slate-200 space-y-4">
                <div className="w-16 h-16 rounded-full bg-slate-50 border border-slate-200 text-[#e58400] flex items-center justify-center mx-auto">
                  <ShoppingBag className="w-8 h-8" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-slate-900">{t.shop.emptyCatalogTitle}</h3>
                  <p className="text-xs text-slate-600 max-w-sm mx-auto mt-1">
                    {t.shop.emptyCatalogSubtitle}
                  </p>
                </div>
              </div>
            ) : filteredProducts.length === 0 ? (
              <div className="bg-white rounded-xl p-6 sm:p-12 text-center border border-slate-200 space-y-4">
                <div className="w-16 h-16 rounded-full bg-slate-50 border border-slate-200 text-[#e58400] flex items-center justify-center mx-auto">
                  <ShoppingBag className="w-8 h-8" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-slate-900">
                    {searchQuery.trim()
                      ? `No Products Found for "${searchQuery.trim()}"`
                      : 'No Products Found'}
                  </h3>
                  <p className="text-xs text-slate-600 max-w-sm mx-auto mt-1">
                    Try searching by another product name, brand, category, or SKU, or reset your active filters.
                  </p>
                </div>
                <button
                  onClick={resetFilters}
                  className="px-6 py-2.5 bg-[#e58400] hover:bg-[#c76f00] text-white text-xs font-bold rounded-lg transition-colors cursor-pointer"
                >
                  Reset All Filters
                </button>
              </div>
            ) : viewMode === 'grid' ? (
              /* Responsive Product Grid */
              <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-3 gap-2 sm:gap-6">
                {paginatedProducts.map((product) => {
                  const inWish = isInWishlist(product.id);
                  return (
                    <div
                      key={product.id}
                      className="group bg-white rounded-xl border border-slate-200 hover:border-slate-300 transition-all duration-200 flex flex-col justify-between overflow-hidden"
                    >
                      {/* Image Area with Badges & Action Buttons */}
                      <div
                        className="relative aspect-square w-full overflow-hidden bg-slate-50 cursor-pointer"
                        onClick={() => onNavigate('product', { productId: product.id })}
                      >
                        <ProductImage
                          product={product}
                          size="md"
                          className="!h-full !w-full !rounded-none"
                        />

                        {/* Floating Action Buttons */}
                        <div className="absolute top-2.5 right-2.5 flex flex-col gap-1.5 sm:gap-2 z-10">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleWishlist(product.id);
                            }}
                            className={`w-7 h-7 sm:w-9 sm:h-9 rounded-lg border flex items-center justify-center transition-all cursor-pointer ${
                              inWish
                                ? 'bg-rose-600 border-rose-500 text-white'
                                : 'bg-white/95 border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-rose-600'
                            }`}
                            title={inWish ? 'Remove from Wishlist' : 'Add to Wishlist'}
                          >
                            <Heart className={`w-3.5 h-3.5 sm:w-4 sm:h-4 ${inWish ? 'fill-current' : ''}`} />
                          </button>

                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onQuickView(product);
                            }}
                            className="w-7 h-7 sm:w-9 sm:h-9 rounded-lg bg-white/95 hover:bg-slate-100 border border-slate-200 text-slate-600 hover:text-slate-900 flex items-center justify-center transition-all cursor-pointer hidden xs:flex"
                            title="Quick View"
                          >
                            <Eye className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                          </button>
                        </div>

                        {/* Stock Indicator */}
                        <div className="absolute bottom-2.5 sm:bottom-4 left-3 sm:left-6">
                          <span className="inline-flex items-center gap-1 px-1.5 sm:px-2 py-0.5 rounded text-[9px] sm:text-[10px] font-bold bg-white/95 text-slate-600 border border-slate-200">
                            <span className={`w-1.5 h-1.5 rounded-full ${product.inStock ? 'bg-amber-200' : 'bg-rose-400'}`} />
                            <span className="hidden sm:inline">{product.inStock ? `In Stock (${product.stockCount})` : 'Out of Stock'}</span>
                            <span className="sm:hidden">{product.inStock ? 'In Stock' : 'Out'}</span>
                          </span>
                        </div>
                      </div>

                      {/* Product Metadata & Actions */}
                      <div className="p-3 sm:p-5 pt-1 sm:pt-2 flex-1 flex flex-col justify-between space-y-3 sm:space-y-4">
                        <div>
                          <div className="flex items-center justify-between text-[10px] sm:text-[11px] mb-1">
                            <span className="uppercase tracking-wider font-extrabold text-[#e58400] truncate max-w-[90px] sm:max-w-none">
                              {product.brand}
                            </span>
                            <span className="flex items-center gap-0.5 sm:gap-1 text-slate-900 font-bold shrink-0">
                              <Star className="w-3 h-3 sm:w-3.5 sm:h-3.5 fill-amber-400 text-amber-400" />
                              <span>{product.rating}</span>
                              <span className="text-slate-500 text-[9px] sm:text-[10px] hidden sm:inline">({product.reviewsCount})</span>
                            </span>
                          </div>

                          <h3
                            onClick={() => onNavigate('product', { productId: product.id })}
                            className="text-xs sm:text-sm font-bold text-slate-900 group-hover:text-[#e58400] transition-colors line-clamp-1 cursor-pointer leading-snug"
                          >
                            {product.name}
                          </h3>

                          <p className="text-[11px] sm:text-xs text-slate-600 mt-1 line-clamp-2 leading-relaxed hidden sm:block">
                            {product.shortDescription}
                          </p>
                        </div>

                        {/* Pricing Breakdown */}
                        <div className="pt-2 sm:pt-3 border-t border-slate-200">
                          <div className="flex items-baseline justify-between mb-2 sm:mb-3 flex-wrap gap-1">
                            <div className="flex items-baseline gap-1.5 sm:gap-2">
                              <span className="text-sm sm:text-lg font-black text-slate-900 tabular-nums">
                                {formatPrice(product.price)}
                              </span>
                              {product.originalPrice > product.price && (
                                <span className="text-[10px] sm:text-xs text-slate-500 line-through tabular-nums">
                                  {formatPrice(product.originalPrice)}
                                </span>
                              )}
                            </div>
                            {product.discountPercentage && product.discountPercentage > 0 && (
                              <span className="text-[9px] sm:text-[11px] font-extrabold text-[#e58400] bg-slate-50 border border-slate-200 px-1.5 py-0.5 rounded">
                                {product.discountPercentage}% OFF
                              </span>
                            )}
                          </div>

                          {/* Dual Action Buttons */}
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 sm:gap-2">
                            <button
                              onClick={() => addToCart(product, 1)}
                              className="py-1.5 sm:py-2.5 px-2 sm:px-3 bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-900 text-[11px] sm:text-xs font-bold rounded-lg transition-colors flex items-center justify-center gap-1 sm:gap-1.5 cursor-pointer min-h-[34px] sm:min-h-[40px]"
                            >
                              <ShoppingBag className="w-3.5 h-3.5" />
                              <span>Add</span>
                            </button>

                            <button
                              onClick={() => handleBuyNow(product)}
                              disabled={!product.inStock}
                              title={t.common.buyNowOnWhatsApp}
                              className="py-1.5 sm:py-2.5 px-2 sm:px-3 bg-[#e58400] hover:bg-[#c76f00] disabled:opacity-50 text-white text-[11px] sm:text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1 cursor-pointer min-h-[34px] sm:min-h-[40px]"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                              <span>WhatsApp</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
            /* List View */
            <div className="space-y-4">
              {paginatedProducts.map((product) => {
                const inWish = isInWishlist(product.id);
                return (
                  <div
                    key={product.id}
                    className="group bg-white rounded-3xl border border-slate-200 hover:border-slate-400 hover:shadow-xl transition-all p-4 sm:p-5 flex flex-col sm:flex-row gap-5 items-center justify-between"
                  >
                    <div
                      className="w-full sm:w-48 h-48 shrink-0 rounded-2xl overflow-hidden cursor-pointer bg-slate-50"
                      onClick={() => onNavigate('product', { productId: product.id })}
                    >
                      <ProductImage
                        product={product}
                        size="md"
                        className="!h-full !w-full !rounded-none"
                      />
                    </div>

                    <div className="flex-1 flex flex-col justify-between w-full h-full space-y-3">
                      <div>
                        <div className="flex items-center gap-2 text-[11px] text-slate-500 mb-1">
                          <span className="uppercase tracking-wider font-extrabold text-[#e58400]">
                            {product.brand}
                          </span>
                          <span>·</span>
                          <span className="font-semibold text-slate-600">{product.category}</span>
                          <span>·</span>
                          <span className="flex items-center gap-1 text-slate-900 font-bold">
                            <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                            <span>{product.rating}</span>
                            <span className="text-slate-500 text-[10px]">({product.reviewsCount})</span>
                          </span>
                        </div>

                        <h3
                          onClick={() => onNavigate('product', { productId: product.id })}
                          className="text-base font-bold text-slate-900 hover:text-[#e58400] transition-colors cursor-pointer"
                        >
                          {product.name}
                        </h3>

                        <p className="text-xs text-slate-600 mt-1 line-clamp-2 leading-relaxed">
                          {product.fullDescription}
                        </p>
                      </div>

                      <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-baseline gap-2">
                          <span className="text-xl font-black text-slate-900 tabular-nums">
                            {formatPrice(product.price)}
                          </span>
                          {product.originalPrice > product.price && (
                            <span className="text-xs text-slate-500 line-through tabular-nums">
                              {formatPrice(product.originalPrice)}
                            </span>
                          )}
                          {product.discountPercentage && product.discountPercentage > 0 && (
                            <span className="text-[11px] font-bold text-[#e58400] bg-amber-50 border border-amber-300 px-2 py-0.5 rounded">
                              Save {product.discountPercentage}%
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => toggleWishlist(product.id)}
                            className={`p-2.5 rounded-xl border transition-colors cursor-pointer ${
                              inWish
                                ? 'bg-rose-600 border-rose-600 text-white'
                                : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-rose-600'
                            }`}
                            title="Wishlist"
                          >
                            <Heart className={`w-4 h-4 ${inWish ? 'fill-current' : ''}`} />
                          </button>

                          <button
                            onClick={() => onQuickView(product)}
                            className="px-3.5 py-2.5 bg-slate-50 border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-bold rounded-xl transition-colors cursor-pointer"
                          >
                            Quick View
                          </button>

                          <button
                            onClick={() => addToCart(product, 1)}
                            className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-900 text-xs font-bold rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer"
                          >
                            <ShoppingBag className="w-3.5 h-3.5" />
                            <span>Add to Cart</span>
                          </button>

                          <button
                            onClick={() => handleBuyNow(product)}
                            disabled={!product.inStock}
                            className="px-4 py-2.5 bg-[#e58400] hover:bg-[#c76f00] disabled:opacity-50 text-white text-xs font-bold rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer shadow-md"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            <span>{t.common.buyNowOnWhatsApp}</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Pagination & Load More Footer */}
          {filteredProducts.length > 0 && (
            <div className="pt-6 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-4">
              <div className="text-xs text-slate-500">
                Showing{' '}
                <strong className="text-slate-900 font-bold">
                  {(currentPage - 1) * itemsPerPage + 1}–
                  {Math.min(currentPage * itemsPerPage, filteredProducts.length)}
                </strong>{' '}
                of <strong className="text-slate-900 font-bold">{filteredProducts.length}</strong> items
              </div>

              {/* Numbered Pagination Buttons */}
              {totalPages > 1 && (
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => handlePageChange(currentPage - 1)}
                    disabled={currentPage === 1}
                    className="p-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed text-slate-700 cursor-pointer"
                    title="Previous page"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>

                  {Array.from({ length: totalPages }, (_, i) => i + 1).map((pageNum) => (
                    <button
                      key={pageNum}
                      onClick={() => handlePageChange(pageNum)}
                      className={`w-9 h-9 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                        currentPage === pageNum
                          ? 'bg-[#e58400] text-white shadow-md'
                          : 'bg-white border border-slate-200 hover:bg-slate-100 text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {pageNum}
                    </button>
                  ))}

                  <button
                    onClick={() => handlePageChange(currentPage + 1)}
                    disabled={currentPage === totalPages}
                    className="p-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed text-slate-700 cursor-pointer"
                    title="Next page"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* Items Per Page Selector */}
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <span>Per Page:</span>
                <select
                  value={itemsPerPage}
                  onChange={(e) => {
                    const newCount = Number(e.target.value);
                    setItemsPerPage(newCount);
                    setCurrentPage(1);
                  }}
                  className="px-2 py-1 bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-900 focus:outline-none cursor-pointer"
                >
                  <option value={6}>6</option>
                  <option value={9}>9</option>
                  <option value={12}>12</option>
                  <option value={24}>All</option>
                </select>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Mobile Filters Drawer Modal */}
      {isMobileFiltersOpen && (
        <div className="fixed inset-0 z-50 flex justify-end lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs transition-opacity"
            onClick={() => setIsMobileFiltersOpen(false)}
          />
          <div className="relative w-full max-w-xs bg-slate-50 border-l border-slate-200 h-full p-6 shadow-2xl flex flex-col justify-between overflow-y-auto z-10 animate-in slide-in-from-right duration-200">
            <div className="space-y-6">
              <div className="flex items-center justify-between pb-3 border-b border-slate-200">
                <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                  <SlidersHorizontal className="w-4 h-4 text-[#e58400]" />
                  <span>Filter Catalog</span>
                </h3>
                <button
                  onClick={() => setIsMobileFiltersOpen(false)}
                  className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Department Categories */}
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
                  Categories
                </h4>
                <div className="space-y-1">
                  {categories.map((cat) => (
                    <button
                      key={cat.id}
                      onClick={() => {
                        setSelectedCategory(cat.id);
                        setIsMobileFiltersOpen(false);
                      }}
                      className={`w-full text-left px-3 py-2 rounded-xl text-xs flex justify-between items-center cursor-pointer ${
                        selectedCategory === cat.id
                          ? 'bg-[#e58400] text-white font-bold'
                          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                      }`}
                    >
                      <span>{cat.name}</span>
                      <span className="text-[10px] opacity-80">
                        {cat.id === 'all'
                          ? products.length
                          : products.filter((p) => p.category === cat.id).length}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Brands */}
              <div className="pt-4 border-t border-slate-200">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
                  Brands
                </h4>
                <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                  {allBrands.map((brand) => (
                    <label key={brand} className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedBrands.includes(brand)}
                        onChange={() => handleToggleBrand(brand)}
                        className="rounded text-[#e58400] accent-[#e58400]"
                      />
                      <span>{brand}</span>
                    </label>
                  ))}
                </div>
              </div>

              {/* Price */}
              <div className="pt-4 border-t border-slate-200">
                <div className="flex justify-between text-xs font-bold mb-2 text-slate-700">
                  <span>Max Price:</span>
                  <span className="text-[#e58400]">{formatPrice(maxPrice)}</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="200000"
                  step="500"
                  value={maxPrice}
                  onChange={(e) => setMaxPrice(Number(e.target.value))}
                  className="w-full accent-[#e58400]"
                />
              </div>

              {/* In stock */}
              <div className="pt-4 border-t border-slate-200">
                <label className="flex items-center justify-between text-xs font-bold text-slate-700 cursor-pointer">
                  <span>In Stock Only</span>
                  <input
                    type="checkbox"
                    checked={inStockOnly}
                    onChange={(e) => setInStockOnly(e.target.checked)}
                    className="accent-[#e58400]"
                  />
                </label>
              </div>
            </div>

            <div className="pt-6 border-t border-slate-200 space-y-2">
              <button
                onClick={() => setIsMobileFiltersOpen(false)}
                className="w-full py-3 bg-[#e58400] hover:bg-[#c76f00] text-white text-xs font-bold rounded-xl shadow-md cursor-pointer"
              >
                Show Results ({filteredProducts.length})
              </button>
              <button
                onClick={() => {
                  resetFilters();
                  setIsMobileFiltersOpen(false);
                }}
                className="w-full py-2.5 text-slate-600 hover:text-slate-900 text-xs font-bold hover:bg-slate-100 rounded-xl cursor-pointer"
              >
                Reset All Filters
              </button>
            </div>
          </div>
        </div>
      )}
      </div>
    </div>
  );
};
