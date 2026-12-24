import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  Search,
  ShoppingCart,
  User as UserIcon,
  Heart,
  Menu,
  X,
  ChevronDown,
  LogOut,
  ArrowRight,
  Clock,
  Loader2,
  PackageSearch,
  Camera,
  Sparkles,
  Download,
  Layers,
  ShoppingBag,
} from 'lucide-react';
import { useCart } from '../../context/CartContext';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { DigitalCategory, DigitalProduct, PageView, Product, StorefrontSection } from '../../types';
import { CATEGORIES } from '../../data/mockData';
import { CategorySummary, fetchCategories, searchProducts } from '../../services/productService';
import { fetchDigitalCatalog } from '../../services/digitalService';
import { DEFAULT_DIGITAL_CATEGORIES } from '../../data/digitalStoreDefaults';
import { runServerSmartSearch } from '../../services/aiService';
import { ParsedSearchIntent } from '../../utils/smartSearch';
import { recordSearchBrowsingSignal } from '../../utils/recommendations';
import { trackStorefrontEvent } from '../../services/analyticsService';
import { AmazonLogo } from './AmazonLogo';
import { ProductImage } from './ProductImage';
import { formatPrice } from '../../utils/format';
import { PWAInstallButton } from './PWAInstallButton';
import { LanguageSwitcher } from '../navigation/LanguageSwitcher';
import { ENABLE_ORDER_TRACKING } from '../../config/commerce';

const RECENT_SEARCHES_KEY = 'shopcart_recent_searches_v1';
const MAX_RECENT_SEARCHES = 5;

function loadRecentSearches(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(RECENT_SEARCHES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((s) => String(s || '').trim()).filter(Boolean).slice(0, MAX_RECENT_SEARCHES);
  } catch {
    return [];
  }
}

function persistRecentSearch(term: string): string[] {
  const clean = term.trim();
  if (!clean) return loadRecentSearches();
  const prev = loadRecentSearches();
  const next = [clean, ...prev.filter((item) => item.toLowerCase() !== clean.toLowerCase())].slice(
    0,
    MAX_RECENT_SEARCHES
  );
  try {
    window.localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota issues
  }
  return next;
}

interface HeaderProps {
  currentPage: PageView;
  activeSection?: StorefrontSection;
  onNavigate: (
    page: PageView,
    params?: {
      productId?: string;
      digitalProductId?: string;
      digitalCategoryId?: string;
      category?: string;
      query?: string;
      tab?: string;
      orderId?: string;
      section?: StorefrontSection;
    }
  ) => void;
  onSearch: (query: string, category: string) => void;
  onOpenImageSearch?: () => void;
}

const DEFAULT_SMART_SUGGESTIONS = [
  'Best headphones under ₹2000',
  'Smartwatch under ₹3000',
  'Digital templates & eBooks',
  'Gaming accessories',
];

/**
 * Search bar is strictly visible on physical Shop Home and Shop Categories pages only
 * (hidden on Digital Products which has its own dedicated digital search, Cart, Account, Play, Checkout).
 */
export function shouldShowHeaderSearch(
  page: PageView,
  activeSection: StorefrontSection = 'shop'
): boolean {
  if (activeSection === 'digital' || activeSection === 'studio') return false;
  return page === 'home' || page === 'categories';
}

export const Header: React.FC<HeaderProps> = ({
  currentPage,
  activeSection = 'shop',
  onNavigate,
  onSearch,
  onOpenImageSearch,
}) => {
  const { cartCount, digitalCartCount, openCartDrawer, wishlist } = useCart();
  const { user, isAuthenticated, logout } = useAuth();
  const { t } = useLanguage();

  const isDigitalSection = activeSection === 'digital';
  const isStudioSection = activeSection === 'studio';
  const isDarkEditorial = isDigitalSection || isStudioSection;
  const activeCartCount = isDigitalSection ? digitalCartCount : cartCount;

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [navCategories, setNavCategories] = useState<CategorySummary[]>(CATEGORIES);
  const [digitalCategories, setDigitalCategories] = useState<DigitalCategory[]>(
    DEFAULT_DIGITAL_CATEGORIES
  );
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [suggestions, setSuggestions] = useState<Product[]>([]);
  const [digitalSuggestions, setDigitalSuggestions] = useState<DigitalProduct[]>([]);
  const [parsedIntent, setParsedIntent] = useState<ParsedSearchIntent | null>(null);
  const [smartSuggestions, setSmartSuggestions] = useState<string[]>(DEFAULT_SMART_SUGGESTIONS);
  const [recentSearches, setRecentSearches] = useState<string[]>(() => loadRecentSearches());
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);

  const showSearchBar = shouldShowHeaderSearch(currentPage, activeSection);

  useEffect(() => {
    let mounted = true;
    fetchCategories()
      .then((cats) => {
        if (mounted && cats.length > 0) setNavCategories(cats);
      })
      .catch(() => {});
    fetchDigitalCatalog()
      .then((res) => {
        if (mounted && res.categories.length > 0) {
          setDigitalCategories(res.categories.filter((c) => c.isActive));
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  const searchContainerRef = useRef<HTMLDivElement>(null);
  const userMenuRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Live debounced Smart Search (natural language, INR budgets, typos, synonyms, physical + digital)
  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      setSuggestions([]);
      setDigitalSuggestions([]);
      setParsedIntent(null);
      setIsSearching(false);
      return;
    }

    const controller = new AbortController();
    setIsSearching(true);
    const timer = window.setTimeout(async () => {
      try {
        const smartRes = await runServerSmartSearch({
          query: trimmed,
          category: selectedCategory,
          limitPhysical: 5,
          limitDigital: 3,
          signal: controller.signal,
        });

        if (smartRes && smartRes.success) {
          setSuggestions(smartRes.physicalProducts || []);
          setDigitalSuggestions(smartRes.digitalProducts || []);
          setParsedIntent(smartRes.intent || null);
          if (smartRes.suggestedQueries && smartRes.suggestedQueries.length > 0) {
            setSmartSuggestions(smartRes.suggestedQueries);
          }
        } else {
          // Graceful fallback to direct catalog query
          const fallbackRes = await searchProducts({
            query: trimmed,
            category: selectedCategory,
            limit: 6,
            signal: controller.signal,
          });
          setSuggestions(fallbackRes.products || []);
          setDigitalSuggestions([]);
          setParsedIntent(null);
        }
      } catch (err: any) {
        if (err?.name !== 'AbortError') {
          setSuggestions([]);
          setDigitalSuggestions([]);
          setParsedIntent(null);
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsSearching(false);
        }
      }
    }, 240);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery, selectedCategory]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target as Node)) {
        setIsSearchFocused(false);
      }
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setIsUserMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const executeSearch = useCallback(
    (term: string, cat = selectedCategory) => {
      const clean = term.trim();
      if (clean) {
        setRecentSearches(persistRecentSearch(clean));
        recordSearchBrowsingSignal(clean);
        trackStorefrontEvent({
          eventType: 'search_query',
          searchQuery: clean,
          category: cat !== 'all' ? cat : undefined,
          page: currentPage,
        });
      }
      setIsSearchFocused(false);
      onSearch(clean, cat);
    },
    [onSearch, selectedCategory, currentPage]
  );

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    executeSearch(searchQuery, selectedCategory);
  };

  const handleClearSearch = () => {
    setSearchQuery('');
    setSuggestions([]);
    setDigitalSuggestions([]);
    setParsedIntent(null);
    searchInputRef.current?.focus();
  };

  const handleRemoveRecent = (term: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const next = recentSearches.filter((r) => r !== term);
    setRecentSearches(next);
    try {
      window.localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
  };

  const isAvatarUrl = Boolean(user?.avatar && /^https?:\/\//i.test(user.avatar));
  const totalSmartMatches = suggestions.length + digitalSuggestions.length;
  const showDropdown = isSearchFocused;

  return (
    <header
      className={`sticky top-0 z-40 border-b shadow-xs transition-colors ${
        isDarkEditorial
          ? 'bg-[#0B0B0D] border-white/[0.08] text-white'
          : 'bg-white border-slate-200 text-slate-900'
      }`}
    >
      {/* 1. TOP ANNOUNCEMENT BAR */}
      <div
        className={`${
          isDarkEditorial ? 'bg-[#121215] border-b border-white/[0.06]' : 'bg-[#2e3338]'
        } text-white text-[11px] sm:text-xs py-1.5 px-2.5 sm:px-4 font-medium`}
      >
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 overflow-hidden text-ellipsis whitespace-nowrap min-w-0">
            <span className="tracking-wide truncate text-[10px] sm:text-xs text-slate-100">
              {isStudioSection
                ? 'Shopcart Studio · Websites, Apps & AI-Powered Creations'
                : isDigitalSection
                  ? 'Shopcart Digital · Website Templates & Curated Digital Releases'
                  : t.nav.announcement}
            </span>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0 ml-auto">
            <span className="hidden sm:inline text-[10px] text-[#F28C28] font-semibold">
              {isStudioSection
                ? 'Custom Build & AI Builder'
                : isDigitalSection
                  ? 'Instant Digital Delivery'
                  : t.nav.freeDeliveryBanner}
            </span>
            <button
              onClick={() =>
                onNavigate(
                  isStudioSection ? 'studio-builder' : isDigitalSection ? 'digital' : 'shop',
                  { section: activeSection }
                )
              }
              className={`px-2.5 sm:px-3 py-0.5 sm:py-1 text-[10px] sm:text-[11px] font-extrabold rounded-md transition-colors shrink-0 cursor-pointer ${
                isDarkEditorial
                  ? 'bg-[#F28C28] hover:bg-[#D97716] text-white'
                  : 'bg-[#f59e0b] hover:bg-[#e58400] text-slate-950'
              }`}
            >
              {isStudioSection
                ? 'Start with AI'
                : isDigitalSection
                  ? 'Explore Digital'
                  : t.common.shopNow}
            </button>
          </div>
        </div>
      </div>

      {/* 2. MAIN HEADER BAR */}
      <div
        className={`max-w-7xl mx-auto px-2.5 sm:px-6 lg:px-8 py-2.5 sm:py-3 ${
          isDarkEditorial ? 'bg-[#0B0B0D]' : 'bg-white'
        }`}
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5 md:gap-6">
          {/* Top Row on Mobile: Hamburger + Logo on left, AI + Account Triggers on right */}
          <div className="flex items-center justify-between w-full md:w-auto gap-2">
            <div className="flex items-center gap-2 sm:gap-3 shrink-0">
              <button
                onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
                className={`p-2 rounded-lg transition-colors cursor-pointer min-w-[40px] min-h-[40px] flex items-center justify-center ${
                  isDarkEditorial
                    ? 'text-white/80 hover:text-[#F28C28] hover:bg-white/[0.06]'
                    : 'text-slate-700 hover:text-[#F28C28] hover:bg-slate-100'
                }`}
                aria-label="Toggle navigation"
              >
                <Menu className="w-5 h-5 stroke-[2]" />
              </button>

              {isStudioSection ? (
                <button
                  type="button"
                  onClick={() => onNavigate('studio', { section: 'studio' })}
                  className="flex items-center gap-2 text-left cursor-pointer group"
                >
                  <span className="w-8 h-8 rounded-lg bg-[#1B1B1D] border border-white/10 text-[#F28C28] flex items-center justify-center font-black text-xs shrink-0">
                    <Sparkles className="w-4 h-4" />
                  </span>
                  <span className="text-lg sm:text-xl font-black tracking-tight text-white leading-none">
                    Shopcart <span className="text-[#F28C28]">Studio</span>
                  </span>
                </button>
              ) : (
                <div
                  onClick={() =>
                    onNavigate(isDigitalSection ? 'digital' : 'home', { section: activeSection })
                  }
                >
                  <AmazonLogo variant={isDarkEditorial ? 'light' : 'dark'} size="md" />
                </div>
              )}
            </div>

            {/* Mobile Quick Studio AI Builder + Account / Sign-In controls */}
            <div className="flex items-center gap-1.5 md:hidden">
              {isStudioSection && (
                <button
                  type="button"
                  onClick={() => onNavigate('studio-builder', { section: 'studio' })}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 min-h-[38px] cursor-pointer border active:scale-95 transition-all bg-[#F28C28] hover:bg-[#D97716] text-white border-[#F28C28]"
                  aria-label="Open Studio AI Builder"
                >
                  <Sparkles className="w-3.5 h-3.5 text-white shrink-0" />
                  <span className="text-[11px] font-bold">AI Builder</span>
                </button>
              )}

              <button
                onClick={() =>
                  onNavigate(isAuthenticated ? 'account' : 'login', { section: activeSection })
                }
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 min-h-[38px] cursor-pointer border active:scale-95 transition-all ${
                  isDarkEditorial
                    ? 'bg-[#151515] hover:bg-[#1B1B1D] text-white border-white/15'
                    : 'bg-slate-50 hover:bg-slate-100 text-slate-800 border-slate-200'
                }`}
                aria-label={isAuthenticated ? 'Your Account' : 'Sign In to Shopcart'}
              >
                {isAuthenticated && isAvatarUrl ? (
                  <img
                    src={user!.avatar}
                    alt={user!.name}
                    className="w-5 h-5 rounded-full object-cover border border-white/20"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <UserIcon className="w-4 h-4 text-[#F28C28] shrink-0" />
                )}
                <span
                  className={`text-[11px] font-semibold max-w-[72px] truncate ${
                    isDarkEditorial ? 'text-white' : 'text-slate-800'
                  }`}
                >
                  {isAuthenticated && user ? user.name.split(' ')[0] : 'Sign In'}
                </span>
              </button>
            </div>
          </div>

          {/* Center Search Bar — strictly shown on Home and Categories pages only */}
          {showSearchBar && (
          <div ref={searchContainerRef} className="w-full md:flex-1 md:max-w-2xl relative">
            <form onSubmit={handleSearchSubmit} className="relative flex items-center w-full">
              {/* Category selector (Desktop) */}
              <div className="relative hidden md:block shrink-0">
                <select
                  aria-label="Filter search by category"
                  value={selectedCategory}
                  onChange={(e) => setSelectedCategory(e.target.value)}
                  className="bg-slate-100 hover:bg-slate-200/80 text-xs font-semibold text-slate-700 hover:text-slate-900 pl-3 pr-7 py-2.5 rounded-l-lg border border-r-0 border-slate-300 focus:outline-none appearance-none cursor-pointer transition-colors min-h-[42px]"
                >
                  <option value="all">{t.common.all}</option>
                  {navCategories
                    .filter((c) => c.id !== 'all')
                    .map((cat) => (
                      <option key={cat.id} value={cat.name}>
                        {cat.name}
                      </option>
                    ))}
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-slate-500 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>

              {/* Search Input with inline clear button */}
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none md:hidden" />
                <input
                  ref={searchInputRef}
                  type="text"
                  role="searchbox"
                  aria-label="Search products by name, brand, category, or SKU"
                  placeholder={t.common.searchPlaceholder || 'Search products, brands, categories, or SKU...'}
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setIsSearchFocused(true);
                  }}
                  onFocus={() => setIsSearchFocused(true)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      setIsSearchFocused(false);
                    }
                  }}
                  className="w-full py-2 sm:py-2.5 pl-9 md:pl-3.5 pr-9 text-xs sm:text-sm bg-slate-50 focus:bg-white text-slate-900 placeholder:text-slate-400 border border-slate-300 focus:outline-none focus:border-[#e58400] md:rounded-l-none rounded-l-lg transition-all min-h-[42px]"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={handleClearSearch}
                    aria-label="Clear search"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 rounded-md transition-colors cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Visual Image Search Trigger */}
              {onOpenImageSearch && (
                <button
                  type="button"
                  onClick={() => {
                    setIsSearchFocused(false);
                    onOpenImageSearch();
                  }}
                  title="Search by product photo"
                  aria-label="Search by product photo"
                  className="px-2.5 sm:px-3 bg-slate-100 hover:bg-amber-50 text-slate-600 hover:text-[#e58400] border-y border-r border-slate-300 transition-colors flex items-center justify-center shrink-0 cursor-pointer min-h-[42px]"
                >
                  <Camera className="w-4 h-4" />
                </button>
              )}

              {/* Submit Search Button */}
              <button
                type="submit"
                className="px-3.5 sm:px-4 bg-[#e58400] hover:bg-[#c76f00] text-white rounded-r-lg border border-[#e58400] transition-colors flex items-center justify-center shrink-0 cursor-pointer min-h-[42px] min-w-[44px]"
                title="Search products"
                aria-label="Search"
              >
                {isSearching ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Search className="w-4 h-4 stroke-[2.5]" />
                )}
              </button>
            </form>

            {/* Live Smart Search Dropdown (Natural Language, Physical + Digital Results, Suggestions & Recent Searches) */}
            {showDropdown && (
              <div className="absolute left-0 right-0 top-full mt-1.5 bg-white rounded-xl shadow-xl border border-slate-200 overflow-hidden z-50 max-h-[72vh] overflow-y-auto">
                {searchQuery.trim().length === 0 ? (
                  <div>
                    {recentSearches.length > 0 && (
                      <div>
                        <div className="px-3.5 py-2 text-[10px] font-bold uppercase tracking-wider text-slate-500 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                          <span>Recent Searches</span>
                          <button
                            type="button"
                            onClick={() => {
                              setRecentSearches([]);
                              try {
                                window.localStorage.removeItem(RECENT_SEARCHES_KEY);
                              } catch {
                                // Ignore
                              }
                            }}
                            className="text-[10px] text-slate-500 hover:text-slate-900 cursor-pointer font-medium normal-case"
                          >
                            Clear all
                          </button>
                        </div>
                        <div className="divide-y divide-slate-100">
                          {recentSearches.map((term) => (
                            <div
                              key={term}
                              onClick={() => {
                                setSearchQuery(term);
                                executeSearch(term, selectedCategory);
                              }}
                              className="px-3.5 py-2.5 hover:bg-slate-50 cursor-pointer flex items-center justify-between gap-2 transition-colors"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                <span className="text-xs text-slate-800 truncate">{term}</span>
                              </div>
                              <button
                                type="button"
                                onClick={(e) => handleRemoveRecent(term, e)}
                                aria-label={`Remove ${term}`}
                                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Smart Suggested Queries */}
                    <div className="p-3 bg-slate-50/70 border-t border-slate-100">
                      <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-2">
                        <Sparkles className="w-3 h-3 text-[#e58400]" />
                        <span>Smart Search Examples</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {smartSuggestions.map((item) => (
                          <button
                            key={item}
                            type="button"
                            onClick={() => {
                              setSearchQuery(item);
                              executeSearch(item, selectedCategory);
                            }}
                            className="px-2.5 py-1 rounded-lg bg-white hover:bg-amber-50 border border-slate-200 hover:border-amber-300 text-[11px] font-medium text-slate-700 transition-colors cursor-pointer"
                          >
                            {item}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div>
                    <div className="px-3.5 py-2 text-[10px] font-bold uppercase tracking-wider text-slate-500 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
                      <span className="truncate">
                        {isSearching
                          ? 'Smart searching catalog...'
                          : totalSmartMatches > 0
                            ? `Smart Matches (${totalSmartMatches})`
                            : 'Search Results'}
                      </span>
                      <button
                        type="button"
                        onClick={() => executeSearch(searchQuery, selectedCategory)}
                        className="text-[11px] text-[#e58400] hover:underline font-semibold normal-case cursor-pointer shrink-0"
                      >
                        View all results
                      </button>
                    </div>

                    {/* Parsed Natural Language Intent Indicators */}
                    {!isSearching &&
                      parsedIntent &&
                      (parsedIntent.maxPrice !== undefined ||
                        parsedIntent.minPrice !== undefined ||
                        parsedIntent.preferOffers ||
                        parsedIntent.preferDigital) && (
                        <div className="px-3.5 py-1.5 bg-amber-50/70 border-b border-amber-100 flex flex-wrap items-center gap-1.5 text-[10px]">
                          <span className="font-bold text-amber-800 flex items-center gap-1">
                            <Sparkles className="w-3 h-3" />
                            Smart Filter:
                          </span>
                          {parsedIntent.minPrice !== undefined && (
                            <span className="px-1.5 py-0.5 rounded bg-white border border-amber-200 text-slate-800 font-semibold">
                              Above ₹{parsedIntent.minPrice.toLocaleString('en-IN')}
                            </span>
                          )}
                          {parsedIntent.maxPrice !== undefined && (
                            <span className="px-1.5 py-0.5 rounded bg-white border border-amber-200 text-slate-800 font-semibold">
                              Under ₹{parsedIntent.maxPrice.toLocaleString('en-IN')}
                            </span>
                          )}
                          {parsedIntent.preferOffers && (
                            <span className="px-1.5 py-0.5 rounded bg-white border border-amber-200 text-slate-800 font-semibold">
                              Offers &amp; Deals
                            </span>
                          )}
                          {parsedIntent.preferDigital && (
                            <span className="px-1.5 py-0.5 rounded bg-white border border-amber-200 text-slate-800 font-semibold">
                              Digital Products
                            </span>
                          )}
                        </div>
                      )}

                    {isSearching ? (
                      <div className="p-5 flex items-center justify-center gap-2 text-xs text-slate-500">
                        <Loader2 className="w-4 h-4 animate-spin text-[#e58400]" />
                        <span>Finding products for &ldquo;{searchQuery.trim()}&rdquo;...</span>
                      </div>
                    ) : totalSmartMatches === 0 ? (
                      <div className="p-5 text-center space-y-2">
                        <PackageSearch className="w-6 h-6 text-slate-400 mx-auto" />
                        <p className="text-xs font-semibold text-slate-900">
                          No products found for &ldquo;{searchQuery.trim()}&rdquo;
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Try natural queries like &ldquo;headphones under ₹2000&rdquo;, brand names, or browse digital downloads.
                        </p>
                      </div>
                    ) : (
                      <div>
                        {/* Physical Product Matches */}
                        {suggestions.length > 0 && (
                          <div className="divide-y divide-slate-100">
                            {suggestions.map((prod) => (
                              <button
                                key={prod.id}
                                type="button"
                                onClick={() => {
                                  const clean = searchQuery.trim();
                                  setRecentSearches(persistRecentSearch(clean));
                                  recordSearchBrowsingSignal(clean);
                                  setIsSearchFocused(false);
                                  onNavigate('product', { productId: prod.id });
                                }}
                                className="w-full text-left p-2.5 sm:px-3.5 hover:bg-slate-50 cursor-pointer flex items-center gap-3 transition-colors"
                              >
                                <div className="w-11 h-11 rounded-lg overflow-hidden bg-slate-50 border border-slate-200 shrink-0">
                                  <ProductImage product={prod} size="sm" showBadge={false} />
                                </div>
                                <div className="flex-1 min-w-0">
                                  <p className="text-xs font-semibold text-slate-900 truncate">{prod.name}</p>
                                  <div className="flex items-center gap-2 text-[11px] text-slate-500 mt-0.5 truncate">
                                    <span className="text-slate-700 font-medium">{prod.brand}</span>
                                    <span>·</span>
                                    <span className="truncate">{prod.category}</span>
                                  </div>
                                </div>
                                <div className="text-right shrink-0">
                                  <p className="text-xs font-bold text-slate-900 tabular-nums">
                                    {formatPrice(prod.price)}
                                  </p>
                                  <p
                                    className={`text-[10px] font-semibold mt-0.5 ${
                                      prod.inStock ? 'text-[#e58400]' : 'text-rose-600'
                                    }`}
                                  >
                                    {prod.inStock ? 'In Stock' : 'Out of Stock'}
                                  </p>
                                </div>
                              </button>
                            ))}
                          </div>
                        )}

                        {/* Digital Product Matches */}
                        {digitalSuggestions.length > 0 && (
                          <div className="border-t border-slate-200">
                            <div className="px-3.5 py-1.5 bg-amber-50/60 text-[10px] font-bold uppercase tracking-wider text-amber-800 flex items-center gap-1.5">
                              <Download className="w-3 h-3" />
                              <span>Digital Products ({digitalSuggestions.length})</span>
                            </div>
                            <div className="divide-y divide-slate-100">
                              {digitalSuggestions.map((item) => (
                                <button
                                  key={item.id}
                                  type="button"
                                  onClick={() => {
                                    const clean = searchQuery.trim();
                                    setRecentSearches(persistRecentSearch(clean));
                                    recordSearchBrowsingSignal(clean);
                                    setIsSearchFocused(false);
                                    onNavigate('digital-product', { digitalProductId: item.id });
                                  }}
                                  className="w-full text-left p-2.5 sm:px-3.5 hover:bg-amber-50/40 cursor-pointer flex items-center gap-3 transition-colors"
                                >
                                  <img
                                    src={item.coverImage}
                                    alt={item.title}
                                    className="w-11 h-11 rounded-lg object-cover border border-amber-200 shrink-0 bg-slate-900"
                                  />
                                  <div className="flex-1 min-w-0">
                                    <p className="text-xs font-semibold text-slate-900 truncate">{item.title}</p>
                                    <div className="flex items-center gap-2 text-[11px] text-slate-500 mt-0.5 truncate">
                                      <span className="text-amber-700 font-semibold">{item.categoryName}</span>
                                      <span>·</span>
                                      <span className="truncate">{item.fileFormat}</span>
                                    </div>
                                  </div>
                                  <div className="text-right shrink-0">
                                    <p className="text-xs font-bold text-slate-900 tabular-nums">
                                      {formatPrice(item.price)}
                                    </p>
                                    <p className="text-[10px] font-semibold text-amber-700 mt-0.5">
                                      Instant Digital
                                    </p>
                                  </div>
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
          )}

          {/* Desktop Right Action Cluster */}
          <div
            className={`hidden md:flex items-center gap-2 sm:gap-3 shrink-0 ${
              isDarkEditorial ? 'text-white' : 'text-slate-800'
            }`}
          >
            <PWAInstallButton variant="header" />
            <LanguageSwitcher variant="header" />

            {/* Account & Lists Menu */}
            <div ref={userMenuRef} className="relative">
              <button
                onClick={() => setIsUserMenuOpen(!isUserMenuOpen)}
                className={`text-left px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer flex items-center gap-2 leading-tight border border-transparent ${
                  isDarkEditorial
                    ? 'hover:bg-white/[0.06] hover:border-white/10'
                    : 'hover:bg-slate-100 hover:border-slate-200'
                }`}
              >
                {isAuthenticated && isAvatarUrl && (
                  <img
                    src={user!.avatar}
                    alt={user!.name}
                    className="w-7 h-7 rounded-full object-cover border border-slate-200 shrink-0"
                    referrerPolicy="no-referrer"
                  />
                )}
                <div className="flex flex-col">
                  <span
                    className={`text-[10px] font-normal ${
                      isDarkEditorial ? 'text-[#A6A6A6]' : 'text-slate-500'
                    }`}
                  >
                    {isAuthenticated && user
                      ? `${t.nav.helloUser}, ${user.name.split(' ')[0]}`
                      : t.nav.helloSignIn}
                  </span>
                  <span
                    className={`text-xs font-bold flex items-center gap-0.5 ${
                      isDarkEditorial ? 'text-white' : 'text-slate-900'
                    }`}
                  >
                    <span>{t.nav.accountLists}</span>
                    <ChevronDown
                      className={`w-3 h-3 ${isDarkEditorial ? 'text-[#A6A6A6]' : 'text-slate-400'}`}
                    />
                  </span>
                </div>
              </button>

              {/* User Dropdown Menu */}
              {isUserMenuOpen && (
                <div className="absolute right-0 top-full mt-2 w-64 max-w-[calc(100vw-24px)] bg-white rounded-xl shadow-xl border border-slate-200 p-4 z-50 text-slate-900">
                  {!isAuthenticated ? (
                    <div className="pb-3 border-b border-slate-200 text-center">
                      <button
                        onClick={() => {
                          setIsUserMenuOpen(false);
                          onNavigate('login');
                        }}
                        className="w-full py-2 bg-[#e58400] hover:bg-[#c76f00] text-white text-xs font-bold rounded-lg transition-colors cursor-pointer"
                      >
                        Sign in
                      </button>
                      <p className="text-[11px] text-slate-500 mt-2">
                        New customer?{' '}
                        <button
                          onClick={() => {
                            setIsUserMenuOpen(false);
                            onNavigate('register');
                          }}
                          className="text-[#e58400] font-semibold hover:underline cursor-pointer"
                        >
                          Start here.
                        </button>
                      </p>
                    </div>
                  ) : (
                    <div className="pb-3 border-b border-slate-200 flex items-center gap-2.5">
                      {isAvatarUrl ? (
                        <img
                          src={user!.avatar}
                          alt={user!.name}
                          className="w-9 h-9 rounded-full object-cover border border-slate-200 shrink-0"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <div className="w-9 h-9 rounded-full bg-amber-50 border border-amber-300 text-[#e58400] text-xs font-bold flex items-center justify-center shrink-0">
                          {user?.name?.substring(0, 2).toUpperCase() || 'SC'}
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 truncate">{user?.name}</p>
                        <p className="text-[11px] text-slate-500 truncate">{user?.email}</p>
                      </div>
                    </div>
                  )}

                  <div className="py-2 space-y-1 text-xs">
                    <button
                      onClick={() => {
                        setIsUserMenuOpen(false);
                        onNavigate('account');
                      }}
                      className="w-full text-left px-2.5 py-1.5 hover:bg-slate-100 rounded-md font-medium text-slate-700 hover:text-slate-900 cursor-pointer"
                    >
                      Your Account &amp; Addresses
                    </button>
                    {ENABLE_ORDER_TRACKING && (
                      <>
                        <button
                          onClick={() => {
                            setIsUserMenuOpen(false);
                            onNavigate('account', { tab: 'orders' });
                          }}
                          className="w-full text-left px-2.5 py-1.5 hover:bg-slate-100 rounded-md font-medium text-slate-700 hover:text-slate-900 cursor-pointer"
                        >
                          Your Orders &amp; Tracking
                        </button>
                        <button
                          onClick={() => {
                            setIsUserMenuOpen(false);
                            onNavigate('track-order');
                          }}
                          className="w-full text-left px-2.5 py-1.5 hover:bg-slate-100 rounded-md font-medium text-slate-700 hover:text-slate-900 cursor-pointer"
                        >
                          Track Order by ID
                        </button>
                      </>
                    )}
                    <button
                      onClick={() => {
                        setIsUserMenuOpen(false);
                        onNavigate('account', { tab: 'wishlist' });
                      }}
                      className="w-full text-left px-2.5 py-1.5 hover:bg-slate-100 rounded-md font-medium text-slate-700 hover:text-slate-900 flex items-center justify-between cursor-pointer"
                    >
                      <span className="flex items-center gap-1.5">
                        <Heart className="w-3.5 h-3.5 text-rose-500 fill-rose-500" />
                        <span>Your Wishlist</span>
                      </span>
                      {wishlist.length > 0 && (
                        <span className="px-1.5 py-0.5 text-[10px] font-bold bg-slate-100 text-slate-800 rounded border border-slate-200">
                          {wishlist.length}
                        </span>
                      )}
                    </button>
                  </div>

                  {isAuthenticated && (
                    <div className="pt-2 border-t border-slate-200">
                      <button
                        onClick={async () => {
                          setIsUserMenuOpen(false);
                          await logout();
                          onNavigate('home');
                        }}
                        className="w-full text-left px-2.5 py-1.5 text-xs text-rose-600 hover:bg-rose-50 rounded-md font-semibold flex items-center gap-1.5 cursor-pointer"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        <span>Sign Out</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Support / Orders */}
            {ENABLE_ORDER_TRACKING ? (
              <button
                onClick={() => onNavigate(isAuthenticated ? 'account' : 'login')}
                className={`hidden lg:flex flex-col text-left px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer leading-tight ${
                  isDarkEditorial ? 'hover:bg-white/[0.06]' : 'hover:bg-slate-100'
                }`}
              >
                <span
                  className={`text-[10px] font-normal ${
                    isDarkEditorial ? 'text-[#A6A6A6]' : 'text-slate-500'
                  }`}
                >
                  {t.nav.returns}
                </span>
                <span
                  className={`text-xs font-bold ${
                    isDarkEditorial ? 'text-white' : 'text-slate-900'
                  }`}
                >
                  {t.nav.andOrders}
                </span>
              </button>
            ) : (
              <button
                onClick={() => onNavigate('contact')}
                className={`hidden lg:flex flex-col text-left px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer leading-tight ${
                  isDarkEditorial ? 'hover:bg-white/[0.06]' : 'hover:bg-slate-100'
                }`}
              >
                <span
                  className={`text-[10px] font-normal ${
                    isDarkEditorial ? 'text-[#A6A6A6]' : 'text-slate-500'
                  }`}
                >
                  WhatsApp
                </span>
                <span
                  className={`text-xs font-bold ${
                    isDarkEditorial ? 'text-white' : 'text-slate-900'
                  }`}
                >
                  Support
                </span>
              </button>
            )}

            {/* Section-Aware Right Action: Studio AI Builder CTA vs Shopping / Digital Cart */}
            {isStudioSection ? (
              <button
                type="button"
                onClick={() => onNavigate('studio-builder', { section: 'studio' })}
                className="flex items-center gap-1.5 px-3.5 py-2 bg-[#F28C28] hover:bg-[#D97716] text-white rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <Sparkles className="w-4 h-4 shrink-0" />
                <span className="text-xs font-bold">Start with AI</span>
              </button>
            ) : (
              <button
                onClick={() => openCartDrawer(activeSection)}
                className={`flex items-center gap-1.5 px-2.5 py-2 rounded-lg transition-colors cursor-pointer relative border border-transparent ${
                  isDarkEditorial
                    ? 'hover:bg-white/[0.06] hover:border-white/10'
                    : 'hover:bg-slate-100 hover:border-slate-200'
                }`}
                aria-label={isDigitalSection ? 'Digital Products Cart' : t.nav.cart}
              >
                <div className="relative">
                  <ShoppingCart
                    className={`w-5 h-5 stroke-[2] ${
                      isDarkEditorial ? 'text-white' : 'text-slate-800'
                    }`}
                  />
                  <span className="absolute -top-2 -right-2 bg-[#F28C28] text-white text-[10px] font-black min-w-[17px] h-[17px] px-1 rounded-full flex items-center justify-center tabular-nums">
                    {activeCartCount}
                  </span>
                </div>
                <span
                  className={`text-xs font-bold hidden sm:inline ml-1 ${
                    isDarkEditorial ? 'text-white' : 'text-slate-900'
                  }`}
                >
                  {isDigitalSection ? 'Digital Cart' : t.nav.cart}
                </span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 3. CONTEXT-AWARE SUB-NAVIGATION STRIP */}
      <div
        data-no-swipe="true"
        className={`${
          isDarkEditorial
            ? 'bg-[#121215] border-white/[0.08] text-[#A6A6A6]'
            : 'bg-slate-50 border-slate-200 text-slate-700'
        } border-t px-2.5 sm:px-6 lg:px-8 py-1.5 text-xs font-medium overflow-x-auto no-scrollbar touch-pan-x`}
      >
        <div className="max-w-7xl mx-auto flex items-center gap-4 sm:gap-6 whitespace-nowrap">
          {isStudioSection ? (
            <>
              <button
                onClick={() => onNavigate('studio', { section: 'studio' })}
                className={`flex items-center gap-1.5 font-bold transition-colors cursor-pointer py-1 ${
                  currentPage === 'studio' ? 'text-[#F28C28]' : 'text-white hover:text-[#F28C28]'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5 text-[#F28C28]" />
                <span>Studio Home</span>
              </button>

              <button
                onClick={() => onNavigate('studio-services', { section: 'studio' })}
                className={`transition-colors cursor-pointer py-1 ${
                  currentPage === 'studio-services'
                    ? 'font-bold text-[#F28C28]'
                    : 'hover:text-white'
                }`}
              >
                Website &amp; App Services
              </button>

              <button
                onClick={() => onNavigate('studio-builder', { section: 'studio' })}
                className={`transition-colors cursor-pointer py-1 ${
                  currentPage === 'studio-builder'
                    ? 'font-bold text-[#F28C28]'
                    : 'font-semibold text-[#F28C28] hover:text-amber-300'
                }`}
              >
                AI Creation Studio
              </button>

              <button
                onClick={() => onNavigate('studio-templates', { section: 'studio' })}
                className={`transition-colors cursor-pointer py-1 ${
                  currentPage === 'studio-templates'
                    ? 'font-bold text-[#F28C28]'
                    : 'hover:text-white'
                }`}
              >
                Templates &amp; Prompts
              </button>

              <button
                onClick={() => onNavigate(isAuthenticated ? 'account' : 'login', { section: 'studio' })}
                className="hover:text-white transition-colors cursor-pointer py-1"
              >
                Account
              </button>
            </>
          ) : isDigitalSection ? (
            <>
              <button
                onClick={() =>
                  onNavigate('digital', { section: 'digital', digitalCategoryId: 'all' })
                }
                className="flex items-center gap-1.5 font-bold text-white hover:text-[#F28C28] transition-colors cursor-pointer py-1"
              >
                <Layers className="w-4 h-4 text-[#F28C28]" />
                <span>All Digital</span>
              </button>

              <button
                onClick={() => onNavigate('categories', { section: 'digital' })}
                className="hover:text-white transition-colors cursor-pointer font-semibold text-[#F28C28] py-1"
              >
                Digital Categories
              </button>

              {digitalCategories.slice(0, 5).map((dCat) => (
                <button
                  key={dCat.id}
                  onClick={() =>
                    onNavigate('digital', { section: 'digital', digitalCategoryId: dCat.id })
                  }
                  className="hover:text-white transition-colors cursor-pointer py-1"
                >
                  {dCat.name}
                </button>
              ))}

              <button
                onClick={() => onNavigate('cart', { section: 'digital' })}
                className="hover:text-white transition-colors cursor-pointer py-1"
              >
                Digital Cart ({digitalCartCount})
              </button>

              <button
                onClick={() => onNavigate('contact', { section: 'digital' })}
                className="hover:text-white transition-colors cursor-pointer py-1"
              >
                {t.nav.customerService}
              </button>
            </>
          ) : (
            <>
              <button
                onClick={() => onNavigate('shop', { section: 'shop' })}
                className="flex items-center gap-1.5 font-bold text-slate-900 hover:text-[#e58400] transition-colors cursor-pointer py-1"
              >
                <Menu className="w-4 h-4" />
                <span>{t.common.all}</span>
              </button>

              <button onClick={() => onNavigate('shop', { category: 'Home & Kitchen', section: 'shop' })} className="hover:text-[#e58400] transition-colors cursor-pointer py-1">
                {t.nav.fresh}
              </button>
              <button onClick={() => onNavigate('play', { section: 'shop' })} className="hover:text-[#c76f00] transition-colors cursor-pointer font-semibold text-[#e58400] py-1">
                {t.nav.play}
              </button>
              <button onClick={() => onNavigate('shop', { query: 'trending', section: 'shop' })} className="hover:text-[#e58400] transition-colors cursor-pointer py-1">
                {t.nav.trendingDeals}
              </button>
              <button onClick={() => onNavigate('shop', { query: 'bestseller', section: 'shop' })} className="hover:text-[#e58400] transition-colors cursor-pointer py-1">
                {t.nav.bestSellers}
              </button>
              <button onClick={() => onNavigate('shop', { category: 'Electronics', section: 'shop' })} className="hover:text-[#e58400] transition-colors cursor-pointer py-1">
                Electronics
              </button>
              <button onClick={() => onNavigate('shop', { query: 'deal', section: 'shop' })} className="hover:text-amber-700 transition-colors cursor-pointer font-semibold text-amber-600 py-1">
                {t.nav.todaysDeals}
              </button>
              <button onClick={() => onNavigate('categories', { section: 'shop' })} className="hover:text-[#e58400] transition-colors cursor-pointer py-1">
                {t.nav.categories}
              </button>
              <button onClick={() => onNavigate('shop', { query: 'new', section: 'shop' })} className="hover:text-[#e58400] transition-colors cursor-pointer py-1">
                {t.nav.newReleases}
              </button>
              <button onClick={() => onNavigate('contact', { section: 'shop' })} className="hover:text-[#e58400] transition-colors cursor-pointer py-1">
                {t.nav.customerService}
              </button>
            </>
          )}
        </div>
      </div>

      {/* Mobile Drawer Navigation */}
      {isMobileMenuOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex md:hidden">
          <div className="w-[85vw] max-w-sm bg-white border-r border-slate-200 h-full shadow-2xl p-5 overflow-y-auto space-y-6 text-slate-900">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <AmazonLogo variant="dark" size="md" />
              <button
                onClick={() => setIsMobileMenuOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                aria-label="Close menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Quick 3-Section Switcher */}
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  onNavigate('home', { section: 'shop' });
                  setIsMobileMenuOpen(false);
                }}
                className={`flex items-center justify-center gap-1 py-2.5 px-2 rounded-xl text-[11px] font-bold border transition-colors cursor-pointer ${
                  !isDigitalSection && !isStudioSection
                    ? 'bg-[#e58400] text-white border-[#e58400]'
                    : 'bg-slate-50 text-slate-700 border-slate-200'
                }`}
              >
                <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
                <span>Shop</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onNavigate('digital', { section: 'digital', digitalCategoryId: 'all' });
                  setIsMobileMenuOpen(false);
                }}
                className={`flex items-center justify-center gap-1 py-2.5 px-2 rounded-xl text-[11px] font-bold border transition-colors cursor-pointer ${
                  isDigitalSection
                    ? 'bg-[#e58400] text-white border-[#e58400]'
                    : 'bg-slate-50 text-slate-700 border-slate-200'
                }`}
              >
                <Layers className="w-3.5 h-3.5 shrink-0" />
                <span>Digital</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onNavigate('studio', { section: 'studio' });
                  setIsMobileMenuOpen(false);
                }}
                className={`flex items-center justify-center gap-1 py-2.5 px-2 rounded-xl text-[11px] font-bold border transition-colors cursor-pointer ${
                  isStudioSection
                    ? 'bg-[#222222] text-white border-[#222222]'
                    : 'bg-slate-50 text-slate-700 border-slate-200'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0 text-[#F28C28]" />
                <span>Studio</span>
              </button>
            </div>

            {isStudioSection && (
              <button
                type="button"
                onClick={() => {
                  onNavigate('studio-builder', { section: 'studio' });
                  setIsMobileMenuOpen(false);
                }}
                className="w-full py-2.5 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 cursor-pointer bg-[#F28C28] hover:bg-[#D97716] border-[#F28C28] text-white"
              >
                <Sparkles className="w-4 h-4 text-white" />
                <span>Open AI Creation Studio</span>
              </button>
            )}

            <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
              <PWAInstallButton variant="compact" />
            </div>

            <LanguageSwitcher variant="drawer" />

            <div className="space-y-1.5">
              <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                {isStudioSection
                  ? 'Shopcart Studio'
                  : isDigitalSection
                    ? 'Digital Categories'
                    : t.nav.shopByCategory}
              </h4>
              {isStudioSection ? (
                <>
                  {(
                    [
                      { page: 'studio', label: 'Studio Overview' },
                      { page: 'studio-services', label: 'Website & App Development' },
                      { page: 'studio-builder', label: 'AI Creation Studio' },
                      { page: 'studio-templates', label: 'Templates & Prompts' },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.page}
                      onClick={() => {
                        onNavigate(item.page, { section: 'studio' });
                        setIsMobileMenuOpen(false);
                      }}
                      className="w-full text-left py-2 px-2.5 hover:bg-neutral-100 rounded-lg text-sm font-medium text-[#222222] flex items-center justify-between cursor-pointer"
                    >
                      <span>{item.label}</span>
                      <ArrowRight className="w-3.5 h-3.5 text-[#F28C28]" />
                    </button>
                  ))}
                </>
              ) : isDigitalSection
                ? digitalCategories.map((cat) => (
                    <button
                      key={cat.id}
                      onClick={() => {
                        onNavigate('digital', { section: 'digital', digitalCategoryId: cat.id });
                        setIsMobileMenuOpen(false);
                      }}
                      className="w-full text-left py-2 px-2.5 hover:bg-slate-100 rounded-lg text-sm font-medium text-slate-700 hover:text-slate-900 flex items-center justify-between cursor-pointer"
                    >
                      <span>{cat.name}</span>
                      <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                    </button>
                  ))
                : navCategories
                    .filter((c) => c.id !== 'all')
                    .map((cat) => (
                      <button
                        key={cat.id}
                        onClick={() => {
                          onNavigate('shop', { category: cat.name, section: 'shop' });
                          setIsMobileMenuOpen(false);
                        }}
                        className="w-full text-left py-2 px-2.5 hover:bg-slate-100 rounded-lg text-sm font-medium text-slate-700 hover:text-slate-900 flex items-center justify-between cursor-pointer"
                      >
                        <span>{cat.name}</span>
                        <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                      </button>
                    ))}
            </div>

            <div className="pt-4 border-t border-slate-200 space-y-2">
              <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{t.nav.accountSettings}</h4>
              {isAuthenticated ? (
                <>
                  <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 mb-2 flex items-center gap-2.5">
                    {isAvatarUrl ? (
                      <img
                        src={user!.avatar}
                        alt={user!.name}
                        className="w-8 h-8 rounded-full object-cover border border-slate-200"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <div className="w-8 h-8 rounded-full bg-amber-50 border border-amber-300 text-[#e58400] text-xs font-bold flex items-center justify-center">
                        {user?.name?.substring(0, 2).toUpperCase() || 'SC'}
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 truncate">{user?.name}</p>
                      <p className="text-[11px] text-slate-500 truncate">{user?.email}</p>
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      onNavigate('account');
                      setIsMobileMenuOpen(false);
                    }}
                    className="w-full text-left py-2 px-2.5 hover:bg-slate-100 rounded-lg text-sm font-medium text-slate-700 hover:text-slate-900 cursor-pointer"
                  >
                    Your Profile &amp; Addresses
                  </button>
                  <button
                    onClick={() => {
                      onNavigate('account', { tab: 'wishlist' });
                      setIsMobileMenuOpen(false);
                    }}
                    className="w-full text-left py-2 px-2.5 hover:bg-slate-100 rounded-lg text-sm font-medium text-slate-700 hover:text-slate-900 cursor-pointer"
                  >
                    Your Wishlist
                  </button>
                  <button
                    onClick={async () => {
                      setIsMobileMenuOpen(false);
                      await logout();
                      onNavigate('home');
                    }}
                    className="w-full text-left py-2 px-2.5 text-sm text-rose-600 hover:bg-rose-50 rounded-lg font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>Sign Out</span>
                  </button>
                </>
              ) : (
                <>
                  <button
                    onClick={() => {
                      onNavigate('login');
                      setIsMobileMenuOpen(false);
                    }}
                    className="w-full py-2.5 px-3 bg-[#e58400] hover:bg-[#c76f00] text-white text-xs font-bold rounded-xl text-center transition-colors cursor-pointer"
                  >
                    Sign In to Shopcart
                  </button>
                  <button
                    onClick={() => {
                      onNavigate('register');
                      setIsMobileMenuOpen(false);
                    }}
                    className="w-full py-2.5 px-3 bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-800 text-xs font-bold rounded-xl text-center transition-colors cursor-pointer"
                  >
                    Create Free Account
                  </button>
                </>
              )}

              <button
                onClick={() => {
                  onNavigate('contact');
                  setIsMobileMenuOpen(false);
                }}
                className="w-full text-left py-2 px-2.5 text-sm text-slate-700 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                Customer Service
              </button>
            </div>
          </div>
        </div>
      )}
    </header>
  );
};
