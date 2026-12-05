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
} from 'lucide-react';
import { PageView, Product } from '../types';
import { CATEGORIES } from '../data/mockData';
import { CategorySummary, fetchCategories, fetchProducts } from '../services/productService';
import { ProductImage } from '../components/common/ProductImage';
import { formatPrice } from '../utils/format';
import { useLanguage } from '../context/LanguageContext';

interface CategoriesPageProps {
  onNavigate: (page: PageView, params?: { category?: string; productId?: string }) => void;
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

export const CategoriesPage: React.FC<CategoriesPageProps> = ({ onNavigate }) => {
  const { t } = useLanguage();
  const [selectedCategory, setSelectedCategory] = useState<string>('Electronics');
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<CategorySummary[]>(CATEGORIES);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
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
  }, []);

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
              <LayoutGrid className="w-5 h-5 sm:w-6 sm:h-6 text-[#0b5c37]" />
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
            <ChevronRight className="w-4 h-4 text-[#0b5c37]" />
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
                    ? 'bg-[#0b5c37] text-white border-[#0b5c37] shadow-sm'
                    : 'bg-white hover:bg-slate-100 border-slate-200 text-slate-900'
                }`}
              >
                <div
                  className={`w-12 h-12 rounded-xl flex items-center justify-center transition-transform group-hover:scale-105 ${
                    isSelected
                      ? 'bg-white/15 text-white'
                      : 'bg-slate-50 text-slate-600 group-hover:text-[#0b5c37]'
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
                      isSelected ? 'text-emerald-100' : 'text-slate-500'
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
              <span className="px-2.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-slate-100 border border-slate-200 text-[#0b5c37]">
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
            className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-[#0b5c37] hover:bg-[#08482b] text-white rounded-lg text-xs font-bold transition-all cursor-pointer"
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
                <div className="relative aspect-4/3 bg-slate-50 p-2 sm:p-4 flex items-center justify-center overflow-hidden">
                  <ProductImage
                    product={prod}
                    size="md"
                    showBadge={false}
                    className="max-h-full max-w-full group-hover:scale-105 transition-transform duration-300"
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
                    <h3 className="text-xs font-bold text-slate-900 group-hover:text-[#0b5c37] transition-colors line-clamp-2 mt-0.5">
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
                    <span className="text-[11px] font-bold text-[#0b5c37] group-hover:translate-x-0.5 transition-transform inline-flex items-center gap-0.5">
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
