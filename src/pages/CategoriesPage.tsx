import React, { useState, useEffect } from 'react';
import {
  Smartphone,
  Laptop,
  Headphones,
  Shirt,
  Home,
  Sparkles,
  Smile,
  Activity,
  BookOpen,
  Coffee,
  HeartPulse,
  Gamepad2,
  Baby,
  Car,
  PawPrint,
  LayoutGrid,
  ChevronRight,
  ArrowRight,
  Sparkle,
  ShoppingBag,
  Layers,
  ShoppingCart,
} from 'lucide-react';
import { DigitalCategory, DigitalProduct, PageView, Product, StorefrontSection } from '../types';
import { CATEGORIES } from '../data/mockData';
import { CategorySummary, fetchCategories, fetchProducts } from '../services/productService';
import { fetchDigitalCatalog } from '../services/digitalService';
import {
  DEFAULT_DIGITAL_CATEGORIES,
  DEFAULT_DIGITAL_PRODUCTS,
} from '../data/digitalStoreDefaults';
import { ProductImage } from '../components/common/ProductImage';
import { formatPrice } from '../utils/format';
import { useLanguage } from '../context/LanguageContext';
import { useCart } from '../context/CartContext';

interface CategoriesPageProps {
  activeSection?: StorefrontSection;
  onNavigate: (
    page: PageView,
    params?: {
      category?: string;
      productId?: string;
      digitalProductId?: string;
      digitalCategoryId?: string;
      section?: StorefrontSection;
    }
  ) => void;
}

const iconMap: Record<string, React.ReactNode> = {
  Smartphone: <Smartphone className="w-6 h-6" />,
  Laptop: <Laptop className="w-6 h-6" />,
  Headphones: <Headphones className="w-6 h-6" />,
  Shirt: <Shirt className="w-6 h-6" />,
  Home: <Home className="w-6 h-6" />,
  Sparkles: <Sparkles className="w-6 h-6" />,
  Smile: <Smile className="w-6 h-6" />,
  Activity: <Activity className="w-6 h-6" />,
  BookOpen: <BookOpen className="w-6 h-6" />,
  Coffee: <Coffee className="w-6 h-6" />,
  HeartPulse: <HeartPulse className="w-6 h-6" />,
  Gamepad2: <Gamepad2 className="w-6 h-6" />,
  Baby: <Baby className="w-6 h-6" />,
  Car: <Car className="w-6 h-6" />,
  PawPrint: <PawPrint className="w-6 h-6" />,
  LayoutGrid: <LayoutGrid className="w-6 h-6" />,
};

export const CategoriesPage: React.FC<CategoriesPageProps> = ({
  activeSection = 'shop',
  onNavigate,
}) => {
  const { t } = useLanguage();
  const { addDigitalToCart, isInDigitalCart, getDigitalCartQuantity, openCartDrawer } = useCart();

  const isDigitalSection = activeSection === 'digital';

  // Physical Shop categories state
  const [selectedCategory, setSelectedCategory] = useState<string>('Electronics');
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<CategorySummary[]>(CATEGORIES);
  const [isLoading, setIsLoading] = useState(true);

  // Digital Products categories state (strictly separated from physical products)
  const [digitalCategories, setDigitalCategories] = useState<DigitalCategory[]>(
    DEFAULT_DIGITAL_CATEGORIES
  );
  const [digitalProducts, setDigitalProducts] = useState<DigitalProduct[]>(
    DEFAULT_DIGITAL_PRODUCTS
  );
  const [selectedDigitalCategoryId, setSelectedDigitalCategoryId] = useState<string>('all');
  const [isDigitalLoading, setIsDigitalLoading] = useState(true);

  useEffect(() => {
    if (isDigitalSection) return;
    let mounted = true;
    setIsLoading(true);
    Promise.all([fetchCategories(), fetchProducts()])
      .then(([catsRes, prodsRes]) => {
        if (!mounted) return;
        const loadedCats = catsRes && catsRes.length > 0 ? catsRes : CATEGORIES;
        const loadedProds = prodsRes.products || [];
        setCategories(loadedCats);
        setProducts(loadedProds);

        // Auto-select the first category that currently has products
        const nonAllCats = loadedCats.filter((c) => c.id !== 'all');
        const firstPopulated = nonAllCats.find((cat) =>
          loadedProds.some(
            (p) =>
              p.category.toLowerCase() === cat.name.toLowerCase() ||
              p.category.toLowerCase() === cat.id.toLowerCase()
          )
        );
        if (firstPopulated) {
          setSelectedCategory(firstPopulated.name);
        }
      })
      .catch(() => {
        if (mounted) setProducts([]);
      })
      .finally(() => {
        if (mounted) setIsLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [isDigitalSection]);

  useEffect(() => {
    if (!isDigitalSection) return;
    let mounted = true;
    setIsDigitalLoading(true);
    fetchDigitalCatalog()
      .then((res) => {
        if (!mounted) return;
        const activeCats = res.categories.filter((c) => c.isActive);
        setDigitalCategories(activeCats);
        setDigitalProducts(res.products);
        const firstPopulated = activeCats.find((cat) =>
          res.products.some((p) => p.categoryId === cat.id)
        );
        if (firstPopulated) {
          setSelectedDigitalCategoryId(firstPopulated.id);
        } else {
          setSelectedDigitalCategoryId('all');
        }
      })
      .catch(() => {
        if (mounted) setDigitalProducts(DEFAULT_DIGITAL_PRODUCTS);
      })
      .finally(() => {
        if (mounted) setIsDigitalLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [isDigitalSection]);

  const handleEditDigitalCart = (item: DigitalProduct) => {
    if (!isInDigitalCart(item.id)) {
      addDigitalToCart(item, 1);
    }
    openCartDrawer('digital');
  };

  if (isDigitalSection) {
    const activeDigitalCategories = digitalCategories.filter((c) => c.isActive);
    const activeDigitalCategoryObj = activeDigitalCategories.find(
      (c) => c.id === selectedDigitalCategoryId
    );
    const filteredDigitalProducts =
      selectedDigitalCategoryId === 'all'
        ? digitalProducts
        : digitalProducts.filter((p) => p.categoryId === selectedDigitalCategoryId);

    return (
      <div className="bg-[#fffcf8] text-slate-900 pb-24 md:pb-12 w-full max-w-full overflow-x-hidden min-h-screen">
        {/* Digital Categories Banner */}
        <div className="bg-white border-b border-orange-200/70 px-2.5 sm:px-6 lg:px-8 py-3.5 sm:py-4">
          <div className="max-w-7xl mx-auto flex items-center justify-between gap-2">
            <div>
              <h1 className="text-lg sm:text-2xl font-black text-slate-900 tracking-tight flex items-center gap-2">
                <Layers className="w-5 h-5 sm:w-6 sm:h-6 text-[#e58400]" />
                <span>Digital Product Categories</span>
              </h1>
              <p className="text-xs text-slate-600 mt-0.5">
                Browse eBooks, templates, courses, and digital creator tools by category
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                onNavigate('digital', { section: 'digital', digitalCategoryId: 'all' })
              }
              className="text-xs font-bold text-slate-900 hover:bg-orange-50 flex items-center gap-1 cursor-pointer bg-white px-3 py-1.5 rounded-lg border border-orange-200 shrink-0 transition-colors"
            >
              <span>Digital Store</span>
              <ChevronRight className="w-4 h-4 text-[#e58400]" />
            </button>
          </div>
        </div>

        <div className="max-w-7xl mx-auto px-2.5 sm:px-6 lg:px-8 py-4 sm:py-6">
          {/* Digital Categories Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2.5 sm:gap-3 mb-5 sm:mb-8">
            <button
              type="button"
              onClick={() => setSelectedDigitalCategoryId('all')}
              className={`p-3.5 rounded-xl border text-center transition-all cursor-pointer flex flex-col items-center justify-center gap-2 group ${
                selectedDigitalCategoryId === 'all'
                  ? 'bg-[#e58400] text-white border-[#e58400] shadow-sm'
                  : 'bg-white hover:bg-orange-50/70 border-orange-200/80 text-slate-900'
              }`}
            >
              <div
                className={`w-11 h-11 rounded-xl flex items-center justify-center transition-transform group-hover:scale-105 ${
                  selectedDigitalCategoryId === 'all'
                    ? 'bg-white/15 text-white'
                    : 'bg-orange-50 text-[#e58400]'
                }`}
              >
                <Layers className="w-5 h-5" />
              </div>
              <div>
                <span
                  className={`text-xs font-bold block leading-snug ${
                    selectedDigitalCategoryId === 'all' ? 'text-white' : 'text-slate-900'
                  }`}
                >
                  All Digital
                </span>
                <span
                  className={`text-[10px] tabular-nums ${
                    selectedDigitalCategoryId === 'all' ? 'text-amber-100' : 'text-slate-500'
                  }`}
                >
                  {digitalProducts.length} {digitalProducts.length === 1 ? 'item' : 'items'}
                </span>
              </div>
            </button>

            {activeDigitalCategories.map((cat) => {
              const isSelected = selectedDigitalCategoryId === cat.id;
              const liveCount = digitalProducts.filter((p) => p.categoryId === cat.id).length;

              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedDigitalCategoryId(cat.id)}
                  className={`p-3.5 rounded-xl border text-center transition-all cursor-pointer flex flex-col items-center justify-center gap-2 group ${
                    isSelected
                      ? 'bg-[#e58400] text-white border-[#e58400] shadow-sm'
                      : 'bg-white hover:bg-orange-50/70 border-orange-200/80 text-slate-900'
                  }`}
                >
                  <div
                    className={`w-11 h-11 rounded-xl flex items-center justify-center transition-transform group-hover:scale-105 ${
                      isSelected
                        ? 'bg-white/15 text-white'
                        : 'bg-orange-50 text-[#e58400]'
                    }`}
                  >
                    <BookOpen className="w-5 h-5" />
                  </div>
                  <div>
                    <span
                      className={`text-xs font-bold block leading-snug ${
                        isSelected ? 'text-white' : 'text-slate-900'
                      }`}
                    >
                      {cat.name}
                    </span>
                    <span
                      className={`text-[10px] tabular-nums ${
                        isSelected ? 'text-amber-100' : 'text-slate-500'
                      }`}
                    >
                      {liveCount} {liveCount === 1 ? 'item' : 'items'}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Selected Digital Category Header */}
          <div className="bg-white rounded-xl p-3.5 sm:p-5 border border-orange-200/80 mb-4 sm:mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
            <div>
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-orange-50 border border-orange-200 text-[#c76800]">
                  Digital Library
                </span>
                <span className="text-xs text-slate-500 tabular-nums">
                  {filteredDigitalProducts.length} digital{' '}
                  {filteredDigitalProducts.length === 1 ? 'release' : 'releases'}
                </span>
              </div>
              <h2 className="text-lg sm:text-xl font-black text-slate-900 mt-1">
                {activeDigitalCategoryObj
                  ? activeDigitalCategoryObj.name
                  : 'All Digital Products'}
              </h2>
            </div>
            <button
              type="button"
              onClick={() =>
                onNavigate('digital', {
                  section: 'digital',
                  digitalCategoryId: selectedDigitalCategoryId,
                })
              }
              className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-[#e58400] hover:bg-[#c76f00] text-white rounded-lg text-xs font-bold transition-all cursor-pointer"
            >
              <span>Open in Digital Store</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          {/* Digital Products Grid */}
          {isDigitalLoading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {[0, 1, 2].map((idx) => (
                <div
                  key={idx}
                  className="bg-white rounded-2xl border border-orange-100 p-4 h-72 animate-pulse flex flex-col justify-between"
                >
                  <div className="aspect-[4/3] bg-orange-50 rounded-xl" />
                  <div className="h-3 bg-slate-100 rounded w-2/3" />
                </div>
              ))}
            </div>
          ) : filteredDigitalProducts.length === 0 ? (
            <div className="bg-white rounded-2xl border border-dashed border-orange-200 p-10 text-center space-y-2">
              <Layers className="w-8 h-8 text-orange-300 mx-auto" />
              <h3 className="text-sm font-bold text-slate-900">
                No digital products in this category yet
              </h3>
              <p className="text-xs text-slate-600 max-w-md mx-auto">
                Select another digital category or view all digital releases.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
              {filteredDigitalProducts.map((item) => {
                const inCartQty = getDigitalCartQuantity(item.id);
                return (
                  <article
                    key={item.id}
                    className="bg-white rounded-2xl border border-orange-200/80 hover:border-[#e58400]/60 transition-all overflow-hidden flex flex-col group hover:shadow-md"
                  >
                    <div
                      onClick={() =>
                        onNavigate('digital-product', {
                          digitalProductId: item.id,
                          section: 'digital',
                        })
                      }
                      className="relative aspect-[4/3] w-full bg-slate-900 overflow-hidden cursor-pointer"
                    >
                      <img
                        src={item.coverImage}
                        alt={item.title}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                      />
                    </div>
                    <div className="p-4 flex-1 flex flex-col justify-between">
                      <div>
                        <span className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-[#e58400] block truncate">
                          {item.categoryName} · {item.fileFormat}
                        </span>
                        <h3
                          onClick={() =>
                            onNavigate('digital-product', {
                              digitalProductId: item.id,
                              section: 'digital',
                            })
                          }
                          className="text-base font-bold text-slate-900 group-hover:text-[#e58400] transition-colors line-clamp-2 mt-1 cursor-pointer"
                        >
                          {item.title}
                        </h3>
                        <p className="text-xs text-slate-600 mt-1.5 line-clamp-2">
                          {item.shortDescription}
                        </p>
                      </div>

                      <div className="mt-4 pt-3 border-t border-orange-100 space-y-3">
                        <div className="flex items-baseline gap-2 tabular-nums">
                          <span className="text-lg font-extrabold text-slate-900">
                            {formatPrice(item.price)}
                          </span>
                          {item.originalPrice > item.price && (
                            <span className="text-xs text-slate-400 line-through">
                              {formatPrice(item.originalPrice)}
                            </span>
                          )}
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => handleEditDigitalCart(item)}
                            className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                              inCartQty > 0
                                ? 'border-[#0b5c37] bg-emerald-50 text-[#0b5c37] hover:bg-emerald-100'
                                : 'border-orange-200 bg-orange-50/70 hover:bg-orange-100/80 text-[#c76800]'
                            }`}
                          >
                            <ShoppingCart className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">
                              {inCartQty > 0 ? `Edit Cart (${inCartQty})` : 'Edit Cart'}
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
                            className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl bg-[#e58400] hover:bg-[#cf7700] text-xs font-bold text-white transition-colors cursor-pointer"
                          >
                            <span>View Details</span>
                            <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  const filteredCategories = categories.filter((c) => c.id !== 'all');
  const activeCategoryProducts = products.filter(
    (p) =>
      selectedCategory === 'all' ||
      p.category.toLowerCase() === selectedCategory.toLowerCase()
  );

  return (
    <div className="bg-slate-50 text-slate-900 pb-6 sm:pb-10 w-full max-w-full overflow-x-hidden">
      {/* Top Header Banner */}
      <div className="bg-slate-50 border-b border-slate-200 px-2.5 sm:px-6 lg:px-8 py-3.5 sm:py-4">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-2">
          <div>
            <h1 className="text-lg sm:text-2xl font-black text-slate-900 tracking-tight flex items-center gap-2">
              <LayoutGrid className="w-5 h-5 sm:w-6 sm:h-6 text-[#e58400]" />
              <span>{t.nav.shopByCategory}</span>
            </h1>
            <p className="text-xs text-slate-600 mt-0.5">
              {t.home.featuredBestSellers}
            </p>
          </div>
          <button
            onClick={() => onNavigate('shop', { category: 'all' })}
            className="text-xs font-bold text-slate-900 hover:bg-slate-100 flex items-center gap-1 cursor-pointer bg-white px-3 py-1.5 rounded-lg border border-slate-200 shrink-0 transition-colors"
          >
            <span>{t.common.exploreCatalog}</span>
            <ChevronRight className="w-4 h-4 text-[#e58400]" />
          </button>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-2.5 sm:px-6 lg:px-8 py-4 sm:py-6">
        {/* Categories Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5 sm:gap-3 mb-5 sm:mb-8">
          {filteredCategories.map((cat) => {
            const isSelected =
              selectedCategory.toLowerCase() === cat.name.toLowerCase() ||
              selectedCategory.toLowerCase() === cat.id.toLowerCase();
            const liveCount = products.filter(
              (p) =>
                p.category.toLowerCase() === cat.name.toLowerCase() ||
                p.category.toLowerCase() === cat.id.toLowerCase()
            ).length;

            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.name)}
                className={`p-3.5 rounded-xl border text-center transition-all cursor-pointer flex flex-col items-center justify-center gap-2 group ${
                  isSelected
                    ? 'bg-[#e58400] text-white border-[#e58400] shadow-sm'
                    : 'bg-white hover:bg-slate-100 border-slate-200 text-slate-900'
                }`}
              >
                <div
                  className={`w-12 h-12 rounded-xl flex items-center justify-center transition-transform group-hover:scale-105 ${
                    isSelected
                      ? 'bg-white/15 text-white'
                      : 'bg-slate-50 text-slate-600 group-hover:text-[#e58400]'
                  }`}
                >
                  {iconMap[cat.icon] || <LayoutGrid className="w-6 h-6" />}
                </div>
                <div>
                  <span
                    className={`text-xs font-bold block leading-snug ${
                      isSelected ? 'text-white' : 'text-slate-900'
                    }`}
                  >
                    {cat.name}
                  </span>
                  <span
                    className={`text-[10px] ${
                      isSelected ? 'text-amber-200' : 'text-slate-500'
                    }`}
                  >
                    {liveCount} {liveCount === 1 ? 'item' : 'items'}
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Selected Category Header & Deep Link */}
        <div className="bg-white rounded-xl p-3.5 sm:p-5 border border-slate-200 mb-4 sm:mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-slate-100 border border-slate-200 text-[#e58400]">
                Curated Showcase
              </span>
              <span className="text-xs text-slate-500">
                {activeCategoryProducts.length} items available
              </span>
            </div>
            <h2 className="text-lg sm:text-xl font-black text-slate-900 mt-1">
              Top Picks in {selectedCategory}
            </h2>
          </div>
          <button
            onClick={() => onNavigate('shop', { category: selectedCategory })}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-[#e58400] hover:bg-[#c76f00] text-white rounded-lg text-xs font-bold transition-all cursor-pointer"
          >
            <span>Open in Full Shop Filter</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        {/* Products in Category */}
        {isLoading ? (
          <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-4">
            {[0, 1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="bg-white rounded-xl border border-slate-200 p-4 h-64 animate-pulse flex flex-col justify-between"
              >
                <div className="aspect-4/3 bg-slate-50 rounded-lg" />
                <div className="h-3 bg-slate-100 rounded w-2/3" />
              </div>
            ))}
          </div>
        ) : activeCategoryProducts.length === 0 ? (
          <div className="bg-white rounded-xl border border-dashed border-slate-200 p-10 text-center space-y-2">
            <ShoppingBag className="w-8 h-8 text-slate-500 mx-auto" />
            <h3 className="text-sm font-bold text-slate-900">{t.shop.emptyCatalogTitle}</h3>
            <p className="text-xs text-slate-600 max-w-md mx-auto">
              {products.length === 0
                ? t.shop.emptyCatalogSubtitle
                : `No active products currently listed in ${selectedCategory}.`}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-4">
            {activeCategoryProducts.map((prod) => (
              <div
                key={prod.id}
                onClick={() => onNavigate('product', { productId: prod.id })}
                className="bg-white rounded-xl border border-slate-200 hover:border-slate-300 transition-all overflow-hidden flex flex-col cursor-pointer group"
              >
                <div className="relative aspect-4/3 w-full bg-slate-50 overflow-hidden">
                  <ProductImage
                    product={prod}
                    size="md"
                    showBadge={false}
                    className="!h-full !w-full !rounded-none group-hover:scale-105 transition-transform duration-300"
                  />
                  {prod.discountPercentage && (
                    <span className="absolute top-2 left-2 px-1.5 sm:px-2 py-0.5 rounded bg-rose-600 text-white text-[9px] sm:text-[10px] font-black uppercase tracking-wider">
                      {prod.discountPercentage}% OFF
                    </span>
                  )}
                  {prod.isFeatured && (
                    <span className="absolute top-2 right-2 px-1.5 sm:px-2 py-0.5 rounded bg-amber-500 text-slate-900 text-[9px] sm:text-[10px] font-bold flex items-center gap-0.5">
                      <Sparkle className="w-3 h-3 fill-current" />
                      <span className="hidden sm:inline">Featured</span>
                    </span>
                  )}
                </div>
                <div className="p-2.5 sm:p-4 flex-1 flex flex-col justify-between">
                  <div>
                    <span className="text-[10px] font-mono text-slate-500 uppercase tracking-wider block">
                      {prod.brand}
                    </span>
                    <h3 className="text-xs font-bold text-slate-900 group-hover:text-[#e58400] transition-colors line-clamp-2 mt-0.5">
                      {prod.name}
                    </h3>
                  </div>
                  <div className="mt-3 pt-3 border-t border-slate-200 flex items-center justify-between">
                    <div>
                      <span className="text-sm font-black text-slate-900">
                        {formatPrice(prod.price)}
                      </span>
                      {prod.originalPrice > prod.price && (
                        <span className="text-xs text-slate-500 line-through ml-1.5">
                          {formatPrice(prod.originalPrice)}
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] font-bold text-[#e58400] group-hover:translate-x-0.5 transition-transform inline-flex items-center gap-0.5">
                      View <ChevronRight className="w-3 h-3" />
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
