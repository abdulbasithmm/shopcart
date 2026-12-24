import React, { useState, useEffect, useCallback } from 'react';
import {
  AiWorkspaceMode,
  CartItem,
  PageView,
  Product,
  StorefrontSection,
  StudioBuilderProjectType,
} from './types';
import { ToastProvider, useToast } from './context/ToastContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { LanguageProvider } from './context/LanguageContext';
import { CartProvider } from './context/CartContext';
import { Header } from './components/common/Header';
import { Footer } from './components/common/Footer';
import { CartDrawer } from './components/common/CartDrawer';
import { QuickViewModal } from './components/common/QuickViewModal';
import { AdminGuard } from './components/AdminGuard';
import { FloatingAiButton } from './components/common/FloatingAiButton';
import { useHorizontalSwipeNav } from './hooks/useHorizontalSwipeNav';
import { OfflineIndicator } from './components/common/OfflineIndicator';
import { applyPageSeo } from './utils/seo';
import { PRIVATE_NOINDEX_PAGES, SITE_BRAND } from './config/seo';
import {
  savePendingCheckoutIntent,
  consumePendingCheckoutIntent,
} from './utils/checkoutRedirect';

// Pages
import { HomePage } from './pages/HomePage';
import { ShopPage } from './pages/ShopPage';
import { ProductDetailPage } from './pages/ProductDetailPage';
import { CartPage } from './pages/CartPage';
import { CheckoutPage } from './pages/CheckoutPage';
import { ContactPage } from './pages/ContactPage';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { AccountPage } from './pages/AccountPage';
import { CategoriesPage } from './pages/CategoriesPage';
import { PlayPage } from './pages/PlayPage';
import { MobileBottomNav } from './components/navigation/MobileBottomNav';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { AdminPage, AdminSection } from './pages/AdminPage';
import { AdminLoginPage } from './pages/AdminLoginPage';
import { AccessDeniedPage } from './pages/AccessDeniedPage';
import { OrderTrackingPage } from './pages/OrderTrackingPage';
import { DigitalStorePage } from './pages/DigitalStorePage';
import { DigitalProductDetailPage } from './pages/DigitalProductDetailPage';
import { StudioPage } from './pages/StudioPage';
import { StorefrontSectionSwitcher } from './components/navigation/StorefrontSectionSwitcher';
import { AiAssistantPage } from './pages/AiAssistantPage';
import { ImageSearchModal } from './components/ai/ImageSearchModal';
import { trackStorefrontEvent } from './services/analyticsService';

// Helper to parse current browser URL (supporting single-domain /admin/*, hash fallbacks, query search params, and admin.* subdomains)
function parseCurrentRoute(): {
  page: PageView;
  section?: StorefrontSection;
  productId?: string;
  digitalProductId?: string;
  digitalCategoryId?: string;
  orderId?: string;
  adminSection?: AdminSection;
  searchQuery?: string;
  category?: string;
} {
  if (typeof window === 'undefined') return { page: 'home', section: 'shop' };

  const hostname = window.location.hostname.toLowerCase();
  const isAdminSubdomain = hostname.startsWith('admin.');
  const rawPath = window.location.pathname.toLowerCase();
  const pathname = rawPath.split('?')[0].replace(/\/+$/, '') || '/';
  const rawHash = window.location.hash.toLowerCase();
  const hash = rawHash.split('?')[0].replace(/^#\/?/, '').replace(/\/+$/, '');
  const urlSearch = new URLSearchParams(window.location.search);

  // 1. Password recovery
  if (hash.includes('type=recovery') || hash.startsWith('reset-password') || pathname.startsWith('/reset-password')) {
    return { page: 'reset-password' };
  }

  // 2. Admin subdomain routing (e.g. admin.shopcart.com)
  if (isAdminSubdomain) {
    if (pathname === '/login' || hash === 'login') {
      return { page: 'admin-login' };
    }
    const cleanSub = pathname.replace(/^\//, '') || hash;
    if (!cleanSub || cleanSub === 'dashboard') {
      return { page: 'admin', adminSection: 'dashboard' };
    }
    const subSectionMap: Record<string, AdminSection> = {
      orders: 'orders',
      products: 'products',
      categories: 'categories',
      customers: 'customers',
      inventory: 'inventory',
      payments: 'payments',
      promos: 'promos',
      banners: 'promos',
      posters: 'promos',
      offers: 'offers',
      digital: 'digital',
      studio: 'studio',
      videos: 'videos',
      reviews: 'reviews',
      'ai-analytics': 'ai-analytics',
      analytics: 'ai-analytics',
      profile: 'settings',
      settings: 'settings',
    };
    if (subSectionMap[cleanSub]) {
      return { page: 'admin', adminSection: subSectionMap[cleanSub] };
    }
    return { page: 'admin', adminSection: 'dashboard' };
  }

  // 3. Admin Login route
  if (
    pathname === '/admin/login' ||
    pathname === '/admin-login' ||
    hash === 'admin/login' ||
    hash === '/admin/login' ||
    hash === 'admin-login' ||
    hash.includes('admin/login') ||
    hash.includes('admin-login')
  ) {
    return { page: 'admin-login' };
  }

  // 4. Admin section routes helper
  const checkAdminSection = (pathStr: string): AdminSection | null => {
    const clean = pathStr.replace(/^#\/?/, '').replace(/^\//, '').replace(/\/+$/, '');
    if (clean === 'admin' || clean === 'admin/dashboard') return 'dashboard';
    if (clean === 'admin/orders') return 'orders';
    if (clean === 'admin/products') return 'products';
    if (clean === 'admin/categories') return 'categories';
    if (clean === 'admin/customers') return 'customers';
    if (clean === 'admin/inventory') return 'inventory';
    if (clean === 'admin/payments') return 'payments';
    if (clean === 'admin/promos' || clean === 'admin/banners' || clean === 'admin/posters') return 'promos';
    if (clean === 'admin/offers') return 'offers';
    if (clean === 'admin/digital') return 'digital';
    if (clean === 'admin/studio') return 'studio';
    if (clean === 'admin/videos') return 'videos';
    if (clean === 'admin/reviews') return 'reviews';
    if (clean === 'admin/ai-analytics' || clean === 'admin/engagement-analytics') return 'ai-analytics';
    if (clean === 'admin/analytics') return 'ai-analytics';
    if (clean === 'admin/profile' || clean === 'admin/settings') return 'settings';
    return null;
  };

  const parsedAdminSec = checkAdminSection(pathname) || checkAdminSection(hash);
  if (parsedAdminSec) {
    return { page: 'admin', adminSection: parsedAdminSec };
  }

  // 5. Access Denied route
  if (
    pathname === '/access-denied' ||
    pathname === '/admin/unauthorized' ||
    hash === 'access-denied' ||
    hash === 'admin/unauthorized'
  ) {
    return { page: 'access-denied' };
  }

  // 6. Product Detail check (preserve exact product ID casing & URL decoding)
  const originalPath = window.location.pathname.replace(/\/+$/, '') || '/';
  const originalHash = window.location.hash.split('?')[0].replace(/^#\/?/, '').replace(/\/+$/, '');
  if (hash.startsWith('product-')) {
    const rawProdId = originalHash.slice('product-'.length).trim();
    return { page: 'product', productId: rawProdId ? decodeURIComponent(rawProdId) : '' };
  }
  if (pathname.startsWith('/product/')) {
    const rawProdId = originalPath.slice('/product/'.length).trim();
    return { page: 'product', productId: rawProdId ? decodeURIComponent(rawProdId) : '' };
  }

  // 6a. Digital Storefront, Digital Categories, Digital Cart & Digital Product Detail routes
  if (pathname === '/digital/categories' || hash === 'digital/categories') {
    return { page: 'categories', section: 'digital' };
  }
  if (pathname === '/digital/cart' || hash === 'digital/cart') {
    return { page: 'cart', section: 'digital' };
  }
  if (pathname === '/digital' || hash === 'digital') {
    return {
      page: 'digital',
      section: 'digital',
      digitalCategoryId: urlSearch.get('category')?.trim() || 'all',
    };
  }
  if (pathname.startsWith('/digital/')) {
    const rawDigitalId = originalPath.slice('/digital/'.length).trim();
    return {
      page: 'digital-product',
      section: 'digital',
      digitalProductId: rawDigitalId ? decodeURIComponent(rawDigitalId) : '',
    };
  }
  if (hash.startsWith('digital-')) {
    const rawDigitalId = originalHash.slice('digital-'.length).trim();
    return {
      page: 'digital-product',
      section: 'digital',
      digitalProductId: rawDigitalId ? decodeURIComponent(rawDigitalId) : '',
    };
  }

  // 6a-2. Shopcart Studio routes
  if (pathname === '/studio' || hash === 'studio') {
    return { page: 'studio', section: 'studio' };
  }
  if (pathname === '/studio/services' || hash === 'studio/services' || hash === 'studio-services') {
    return { page: 'studio-services', section: 'studio' };
  }
  if (
    pathname === '/studio/ai-builder' ||
    pathname === '/studio/builder' ||
    hash === 'studio/ai-builder' ||
    hash === 'studio-builder'
  ) {
    return { page: 'studio-builder', section: 'studio' };
  }
  if (pathname === '/studio/templates' || hash === 'studio/templates' || hash === 'studio-templates') {
    return { page: 'studio-templates', section: 'studio' };
  }

  // 6b. Order Tracking routes
  const queryOrderId = urlSearch.get('order')?.trim() || undefined;
  if (
    pathname === '/track-order' ||
    pathname === '/order-tracking' ||
    hash === 'track-order' ||
    hash === 'order-tracking'
  ) {
    return { page: 'track-order', orderId: queryOrderId };
  }
  if (pathname.startsWith('/track-order/')) {
    const rawOrderParam = originalPath.slice('/track-order/'.length).trim();
    const decodedOrderId = rawOrderParam ? decodeURIComponent(rawOrderParam) : queryOrderId;
    return { page: 'track-order', orderId: decodedOrderId };
  }
  if (pathname.startsWith('/order-tracking/')) {
    const rawOrderParam = originalPath.slice('/order-tracking/'.length).trim();
    const decodedOrderId = rawOrderParam ? decodeURIComponent(rawOrderParam) : queryOrderId;
    return { page: 'track-order', orderId: decodedOrderId };
  }

  // 7. Common storefront pages
  const candidate = (hash || pathname.replace(/^\//, '')) as PageView;
  const sectionParam = urlSearch.get('section')?.trim().toLowerCase();
  const parsedSection: StorefrontSection =
    sectionParam === 'studio'
      ? 'studio'
      : sectionParam === 'digital'
        ? 'digital'
        : 'shop';

  if (
    [
      'home',
      'ai',
      'digital',
      'studio',
      'studio-services',
      'studio-builder',
      'studio-templates',
      'shop',
      'categories',
      'play',
      'cart',
      'checkout',
      'contact',
      'track-order',
      'login',
      'register',
      'account',
      'forgot-password',
      'reset-password',
    ].includes(candidate)
  ) {
    return {
      page: candidate,
      section:
        candidate === 'studio' ||
        candidate === 'studio-services' ||
        candidate === 'studio-builder' ||
        candidate === 'studio-templates'
          ? 'studio'
          : candidate === 'digital'
            ? 'digital'
            : parsedSection,
      searchQuery: urlSearch.get('q')?.trim() || undefined,
      category: urlSearch.get('category')?.trim() || undefined,
    };
  }

  return { page: 'home', section: 'shop' };
}

function AppContent() {
  const { isPasswordRecovery, isAuthenticated, isLoading: authLoading, oauthError, clearOauthError } = useAuth();
  const { showToast } = useToast();
  const initialRoute = parseCurrentRoute();
  const [currentPage, setCurrentPage] = useState<PageView>(initialRoute.page);
  const [activeSection, setActiveSection] = useState<StorefrontSection>(
    initialRoute.section ||
      (initialRoute.page === 'studio' ||
      initialRoute.page === 'studio-services' ||
      initialRoute.page === 'studio-builder' ||
      initialRoute.page === 'studio-templates'
        ? 'studio'
        : initialRoute.page === 'digital' || initialRoute.page === 'digital-product'
          ? 'digital'
          : 'shop')
  );
  const [adminSection, setAdminSection] = useState<AdminSection>(initialRoute.adminSection || 'dashboard');
  const [selectedProductId, setSelectedProductId] = useState<string>(initialRoute.productId || 'deal-prod-1');
  const [selectedDigitalProductId, setSelectedDigitalProductId] = useState<string>(
    initialRoute.digitalProductId || 'dig-modern-commerce-playbook'
  );
  const [digitalCategoryId, setDigitalCategoryId] = useState<string>(
    initialRoute.digitalCategoryId || 'all'
  );
  const [aiWorkspaceMode, setAiWorkspaceMode] = useState<AiWorkspaceMode>(
    initialRoute.page === 'studio-builder' ? 'builder' : 'assistant'
  );
  const [aiBuilderType, setAiBuilderType] = useState<StudioBuilderProjectType>('website');
  const [aiBuilderSeed, setAiBuilderSeed] = useState<string>('');
  const [trackingOrderId, setTrackingOrderId] = useState<string | undefined>(initialRoute.orderId);
  const [shopCategory, setShopCategory] = useState<string>(initialRoute.category || 'all');
  const [shopSearchQuery, setShopSearchQuery] = useState<string>(initialRoute.searchQuery || '');
  const [quickViewProduct, setQuickViewProduct] = useState<Product | null>(null);
  const [accountTab, setAccountTab] = useState<'profile' | 'orders' | 'wishlist' | 'saved-videos' | 'security'>('profile');
  const [accessDeniedReason, setAccessDeniedReason] = useState<string | null>(null);
  const [buyNowItem, setBuyNowItem] = useState<CartItem | null>(null);
  const [isImageSearchOpen, setIsImageSearchOpen] = useState(false);

  // Privacy-conscious aggregate page_view tracking on public storefront pages
  useEffect(() => {
    if (
      currentPage === 'admin' ||
      currentPage === 'admin-login' ||
      currentPage === 'access-denied'
    ) {
      return;
    }
    trackStorefrontEvent({
      eventType: 'page_view',
      page: currentPage,
      entityLabel: currentPage,
    });
  }, [currentPage]);

  // Surface OAuth cancellation or errors gracefully via toast
  useEffect(() => {
    if (oauthError) {
      showToast(oauthError, 'error');
      clearOauthError();
    }
  }, [oauthError, showToast, clearOauthError]);

  // Synchronize with URL pathname and hash for browser back/forward and direct links
  useEffect(() => {
    const normalizeUrl = () => {
      try {
        const rawHash = (window.location.hash || '').toLowerCase();
        const rawPath = (window.location.pathname || '/').toLowerCase();
        const rawSearch = window.location.search || '';

        if (rawHash.includes('admin/login') || rawHash.includes('admin-login')) {
          if (window.location.pathname !== '/admin/login' || rawHash || rawSearch) {
            window.history.replaceState(null, '', '/admin/login');
          }
        } else if (
          rawHash.includes('admin/dashboard') ||
          rawHash === '#admin' ||
          rawHash === '#/admin' ||
          (rawPath.startsWith('/admin') && rawHash.includes('admin'))
        ) {
          const target = rawPath.startsWith('/admin') && rawPath !== '/admin' ? rawPath : '/admin/dashboard';
          window.history.replaceState(null, '', target);
        } else if (rawHash.includes('admin/')) {
          const secMatch = rawHash.match(/admin\/([a-z-]+)/);
          if (secMatch && secMatch[1]) {
            window.history.replaceState(null, '', `/admin/${secMatch[1]}`);
          }
        }
      } catch {
        // Ignore in restricted iframes
      }
    };

    normalizeUrl();

    const handleLocationChange = () => {
      normalizeUrl();
      const route = parseCurrentRoute();
      setCurrentPage(route.page);
      if (route.section) {
        setActiveSection(route.section);
      } else if (
        route.page === 'studio' ||
        route.page === 'studio-services' ||
        route.page === 'studio-builder' ||
        route.page === 'studio-templates'
      ) {
        setActiveSection('studio');
      } else if (route.page === 'digital' || route.page === 'digital-product') {
        setActiveSection('digital');
      } else if (
        route.page === 'home' ||
        route.page === 'shop' ||
        route.page === 'product' ||
        route.page === 'play' ||
        route.page === 'checkout'
      ) {
        setActiveSection('shop');
      }
      if (route.productId) {
        setSelectedProductId(route.productId);
      }
      if (route.digitalProductId) {
        setSelectedDigitalProductId(route.digitalProductId);
      }
      if (route.digitalCategoryId !== undefined) {
        setDigitalCategoryId(route.digitalCategoryId);
      }
      if (route.page === 'track-order') {
        setTrackingOrderId(route.orderId);
      }
      if (route.adminSection) {
        setAdminSection(route.adminSection);
      }
      if (route.page === 'shop') {
        if (route.searchQuery !== undefined) setShopSearchQuery(route.searchQuery);
        if (route.category !== undefined) setShopCategory(route.category);
      }
    };

    window.addEventListener('hashchange', handleLocationChange);
    window.addEventListener('popstate', handleLocationChange);
    return () => {
      window.removeEventListener('hashchange', handleLocationChange);
      window.removeEventListener('popstate', handleLocationChange);
    };
  }, []);

  // If auth state triggers password recovery from Supabase redirect
  useEffect(() => {
    if (isPasswordRecovery) {
      setCurrentPage('reset-password');
    }
  }, [isPasswordRecovery]);

  // After Google OAuth or Email/Password login completes, automatically restore any pending checkout intent
  useEffect(() => {
    if (authLoading || !isAuthenticated) return;
    const pending = consumePendingCheckoutIntent();
    if (pending && pending.returnTo === 'checkout') {
      if (pending.buyNowItem) {
        setBuyNowItem(pending.buyNowItem);
      }
      setCurrentPage('checkout');
      try {
        if (window.location.pathname !== '/checkout') {
          window.history.replaceState(null, '', '/checkout');
        }
      } catch {
        // Ignore history errors
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [authLoading, isAuthenticated]);

  // Dynamic SEO metadata, canonical URLs, noindex on private pages, and structured data
  useEffect(() => {
    if (currentPage === 'product') {
      // ProductDetailPage applies exact per-product SEO & Product JSON-LD once loaded
      return;
    }

    const isNoindex = PRIVATE_NOINDEX_PAGES.has(currentPage);

    const seoMap: Record<string, { title: string; description: string; path: string }> = {
      home: {
        title: SITE_BRAND.defaultTitle,
        description: SITE_BRAND.defaultDescription,
        path: '/',
      },
      ai: {
        title: 'Shopcart AI Shopping Assistant — Malayalam & English',
        description:
          'Chat or speak with Shopcart AI in Malayalam or English to find real physical products, Digital Products, compare prices in INR, and order via WhatsApp.',
        path: '/ai',
      },
      digital: {
        title: 'Digital Products & Instant Downloads — Shopcart',
        description:
          'Explore curated eBooks, Notion & Figma templates, masterclasses, and creator software on Shopcart Digital with instant WhatsApp delivery.',
        path: '/digital',
      },
      'digital-product': {
        title: 'Digital Product Preview — Shopcart',
        description:
          'Inspect included files, format details, and order instant digital downloads directly via Shopcart WhatsApp.',
        path: `/digital/${encodeURIComponent(selectedDigitalProductId)}`,
      },
      studio: {
        title: 'Shopcart Studio — Build Your Digital Future',
        description:
          'Websites, Apps and AI-powered creations — made simple. Explore Website & App Development services, AI Creation Studio, and Templates.',
        path: '/studio',
      },
      'studio-services': {
        title: 'Website & App Development Services — Shopcart Studio',
        description:
          'Professional business websites, e-commerce storefronts, Android apps, web applications, and AI-powered applications built by Shopcart Studio.',
        path: '/studio/services',
      },
      'studio-builder': {
        title: 'AI Creation Studio — Shopcart Studio',
        description:
          'Turn your website or app idea into a structured, copy-ready build prompt for Google AI Studio, Lovable, or Replit.',
        path: '/studio/ai-builder',
      },
      'studio-templates': {
        title: 'Templates & AI Prompts Marketplace — Shopcart Studio',
        description:
          'Explore curated Free and Premium website templates, app UI kits, and structured AI prompts on Shopcart Studio.',
        path: '/studio/templates',
      },
      shop: {
        title: shopSearchQuery
          ? `Search "${shopSearchQuery}" — Shopcart`
          : shopCategory && shopCategory !== 'all'
            ? `${shopCategory} — Shopcart`
            : 'Shop All Products — Shopcart',
        description:
          'Browse verified electronics, mobiles, fashion, audio, and home essentials on Shopcart with direct WhatsApp ordering across India.',
        path: '/shop',
      },
      categories:
        activeSection === 'digital'
          ? {
              title: 'Digital Product Categories — Shopcart',
              description:
                'Explore eBooks, Notion & Figma templates, courses, and digital creator tools by category on Shopcart Digital.',
              path: '/digital/categories',
            }
          : {
              title: 'Product Categories — Shopcart',
              description:
                'Explore all product departments and curated categories available on Shopcart.',
              path: '/categories',
            },
      play: {
        title: 'Product Videos & Reels — Shopcart',
        description: 'Watch short product showcase reels and order featured items directly on Shopcart.',
        path: '/play',
      },
      contact: {
        title: 'Customer Support & Contact — Shopcart',
        description: 'Contact Shopcart support via WhatsApp, phone, or email for fast shopping assistance.',
        path: '/contact',
      },
      cart:
        activeSection === 'digital'
          ? {
              title: 'Digital Products Cart — Shopcart',
              description:
                'Review your selected Shopcart digital downloads before ordering via WhatsApp.',
              path: '/digital/cart',
            }
          : {
              title: 'Shopping Cart — Shopcart',
              description:
                'Review your selected Shopcart items before proceeding to WhatsApp checkout.',
              path: '/cart',
            },
      checkout: {
        title: 'WhatsApp Checkout — Shopcart',
        description: 'Confirm your delivery details and complete your Shopcart order via WhatsApp.',
        path: '/checkout',
      },
      login: {
        title: 'Sign In — Shopcart',
        description: 'Sign in to your Shopcart account with Google or email.',
        path: '/login',
      },
      register: {
        title: 'Create Account — Shopcart',
        description: 'Create a Shopcart customer account for faster checkout and saved addresses.',
        path: '/register',
      },
      account: {
        title: 'Your Account — Shopcart',
        description: 'Manage your Shopcart profile, saved delivery addresses, and wishlist.',
        path: '/account',
      },
      admin: {
        title: 'Admin Dashboard — Shopcart',
        description: 'Shopcart administrative workspace.',
        path: '/admin/dashboard',
      },
      'admin-login': {
        title: 'Admin Sign In — Shopcart',
        description: 'Shopcart administrator authentication.',
        path: '/admin/login',
      },
    };

    const meta = seoMap[currentPage] || {
      title: SITE_BRAND.defaultTitle,
      description: SITE_BRAND.defaultDescription,
      path: '/',
    };

    applyPageSeo({
      title: meta.title,
      description: meta.description,
      canonicalPath: meta.path,
      noindex: isNoindex,
    });
  }, [currentPage, activeSection, shopSearchQuery, shopCategory, selectedDigitalProductId]);

  const handleNavigate = useCallback((
    page: PageView,
    params?: {
      productId?: string;
      digitalProductId?: string;
      digitalCategoryId?: string;
      category?: string;
      query?: string;
      tab?: string;
      orderId?: string;
      adminSection?: AdminSection;
      reason?: string;
      buyNowItem?: CartItem | null;
      videoId?: string;
      section?: StorefrontSection;
      aiMode?: AiWorkspaceMode;
      builderType?: StudioBuilderProjectType;
      builderSeed?: string;
    }
  ) => {
    if (params?.tab) {
      setAccountTab(params.tab as any);
    }
    if (params?.builderType) {
      setAiBuilderType(params.builderType);
    }
    if (params?.builderSeed !== undefined) {
      setAiBuilderSeed(params.builderSeed);
    }
    if (params?.aiMode) {
      setAiWorkspaceMode(params.aiMode);
    } else if (page === 'studio-builder') {
      setAiWorkspaceMode('builder');
    } else if (page === 'ai') {
      setAiWorkspaceMode(params?.section === 'studio' ? 'builder' : 'assistant');
    }

    // Resolve section context cleanly:
    // - Digital-only pages switch to 'digital'
    // - Shop-only pages switch to 'shop'
    // - Shared pages (Categories, Cart, Account, Auth, Contact, AI) preserve activeSection unless overridden
    const nextSection: StorefrontSection = params?.section
      ? params.section
      : page === 'studio' ||
          page === 'studio-services' ||
          page === 'studio-builder' ||
          page === 'studio-templates'
        ? 'studio'
        : page === 'digital' || page === 'digital-product'
          ? 'digital'
          : page === 'home' ||
              page === 'shop' ||
              page === 'product' ||
              page === 'play' ||
              page === 'checkout'
            ? 'shop'
            : activeSection;

    if (nextSection !== activeSection) {
      setActiveSection(nextSection);
    }

    if (params?.digitalCategoryId !== undefined) {
      setDigitalCategoryId(params.digitalCategoryId);
    }

    // Require authentication before accessing Checkout (both Buy Now and Cart Checkout)
    if (page === 'checkout' && !authLoading && !isAuthenticated) {
      const nextBuyNow = params && 'buyNowItem' in params ? (params.buyNowItem ?? null) : null;
      savePendingCheckoutIntent(nextBuyNow);
      setBuyNowItem(nextBuyNow);
      showToast('Please sign in with Google or email to continue to checkout.', 'info');
      try {
        window.history.pushState(null, '', '/login');
      } catch {
        window.location.hash = 'login';
      }
      setCurrentPage('login');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    if (page === 'checkout') {
      if (params && 'buyNowItem' in params) {
        setBuyNowItem(params.buyNowItem ?? null);
      } else {
        setBuyNowItem(null);
      }
    } else if (page !== 'product' && page !== 'login' && page !== 'register') {
      setBuyNowItem(null);
    }

    if (page === 'access-denied') {
      setAccessDeniedReason(params?.reason || null);
    } else {
      setAccessDeniedReason(null);
    }

    const hostname = typeof window !== 'undefined' ? window.location.hostname.toLowerCase() : '';
    const isAdminSubdomain = hostname.startsWith('admin.');

    let targetPath = '/';
    let targetHash = '';

    if (params?.digitalProductId || page === 'digital-product') {
      const targetDigitalId = params?.digitalProductId || selectedDigitalProductId;
      if (params?.digitalProductId) {
        setSelectedDigitalProductId(params.digitalProductId);
      }
      targetPath = `/digital/${encodeURIComponent(targetDigitalId)}`;
      targetHash = `digital-${targetDigitalId}`;
    } else if (page === 'digital') {
      const catId = params?.digitalCategoryId;
      targetPath =
        catId && catId !== 'all'
          ? `/digital?category=${encodeURIComponent(catId)}`
          : '/digital';
      targetHash = 'digital';
    } else if (page === 'studio') {
      targetPath = '/studio';
      targetHash = 'studio';
    } else if (page === 'studio-services') {
      targetPath = '/studio/services';
      targetHash = 'studio/services';
    } else if (page === 'studio-builder') {
      targetPath = '/studio/ai-builder';
      targetHash = 'studio/ai-builder';
    } else if (page === 'studio-templates') {
      targetPath = '/studio/templates';
      targetHash = 'studio/templates';
    } else if (page === 'categories' && nextSection === 'digital') {
      targetPath = '/digital/categories';
      targetHash = 'digital/categories';
    } else if (page === 'cart' && nextSection === 'digital') {
      targetPath = '/digital/cart';
      targetHash = 'digital/cart';
    } else if (params?.productId) {
      setSelectedProductId(params.productId);
      targetPath = `/product/${params.productId}`;
      targetHash = `product-${params.productId}`;
    } else if (page === 'shop') {
      const qParams = new URLSearchParams();
      if (params?.query && params.query.trim()) qParams.set('q', params.query.trim());
      if (params?.category && params.category !== 'all') qParams.set('category', params.category);
      const qStr = qParams.toString();
      targetPath = qStr ? `/shop?${qStr}` : '/shop';
      targetHash = 'shop';
    } else if (page === 'track-order') {
      const cleanOrderId = params?.orderId?.trim();
      setTrackingOrderId(cleanOrderId);
      targetPath = cleanOrderId ? `/track-order/${encodeURIComponent(cleanOrderId)}` : '/track-order';
      targetHash = 'track-order';
    } else if (page === 'admin-login') {
      targetPath = isAdminSubdomain ? '/login' : '/admin/login';
      targetHash = isAdminSubdomain ? '/login' : '/admin/login';
    } else if (page === 'admin') {
      const sec = params?.adminSection || 'dashboard';
      const secPath = sec === 'settings' ? 'profile' : sec;
      targetPath = isAdminSubdomain ? `/${secPath}` : `/admin/${secPath}`;
      targetHash = isAdminSubdomain ? `/${secPath}` : `/admin/${secPath}`;
      setAdminSection(sec);
    } else if (page === 'access-denied') {
      targetPath = '/access-denied';
      targetHash = '/access-denied';
    } else if (page === 'play') {
      targetPath = params?.videoId ? `/play?video=${encodeURIComponent(params.videoId)}` : '/play';
      targetHash = 'play';
    } else if (page === 'home') {
      targetPath = '/';
      targetHash = '';
    } else {
      targetPath = `/${page}`;
      targetHash = page;
    }

    try {
      window.history.pushState(null, '', targetPath);
    } catch {
      window.location.hash = targetHash;
    }

    if (params?.category !== undefined) {
      setShopCategory(params.category);
    }

    if (params?.query !== undefined) {
      setShopSearchQuery(params.query);
    }

    setCurrentPage(page);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [activeSection, authLoading, isAuthenticated, selectedDigitalProductId, showToast]);

  const handleSearchFromHeader = useCallback((query: string, category: string) => {
    const cleanQ = query.trim();
    const cleanCat = category || 'all';
    setActiveSection('shop');
    setShopSearchQuery(cleanQ);
    setShopCategory(cleanCat);
    setCurrentPage('shop');
    const qParams = new URLSearchParams();
    if (cleanQ) qParams.set('q', cleanQ);
    if (cleanCat !== 'all') qParams.set('category', cleanCat);
    const qStr = qParams.toString();
    try {
      window.history.pushState(null, '', qStr ? `/shop?${qStr}` : '/shop');
    } catch {
      window.location.hash = 'shop';
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const isAdminRoute = currentPage === 'admin' || currentPage === 'admin-login' || currentPage === 'access-denied';
  const isPlayPage = currentPage === 'play';
  const isAiPage = currentPage === 'ai' || currentPage === 'studio-builder';

  const horizontalSwipeHandlers = useHorizontalSwipeNav({
    currentPage,
    activeSection,
    isAuthenticated,
    onNavigate: handleNavigate,
    disabled: isAdminRoute || isAiPage || Boolean(quickViewProduct),
  });

  const showStorefrontChrome = !isAdminRoute && !isPlayPage && !isAiPage;

  const isDarkEditorialSection =
    !isAdminRoute &&
    !isPlayPage &&
    !isAiPage &&
    (activeSection === 'studio' || activeSection === 'digital');

  return (
    <div
      className={`min-h-screen flex flex-col ${
        isPlayPage
          ? 'bg-black md:bg-slate-50'
          : isDarkEditorialSection
            ? 'bg-[#060608] text-white'
            : 'bg-white text-slate-900'
      } selection:bg-[#F28C28] selection:text-white overflow-x-hidden w-full max-w-full`}
    >
      <div className="flex-1 min-w-0 flex flex-col min-h-screen">
        {/* Very-Top Compact Three-Section Storefront Switcher (SHOP | DIGITAL PRODUCTS | STUDIO) */}
        {showStorefrontChrome && (
          <StorefrontSectionSwitcher
            activeSection={activeSection}
            onSelectSection={(section) => {
              if (section === 'studio') {
                handleNavigate('studio', { section: 'studio' });
              } else if (section === 'digital') {
                handleNavigate('digital', { section: 'digital', digitalCategoryId: 'all' });
              } else {
                handleNavigate('home', { section: 'shop' });
              }
            }}
          />
        )}

        {/* Top Header - Hidden on Admin portal views, immersive Play/Reels, and dedicated AI conversation page */}
        {showStorefrontChrome && (
          <Header
            currentPage={currentPage}
            activeSection={activeSection}
            onNavigate={handleNavigate}
            onSearch={handleSearchFromHeader}
            onOpenImageSearch={() => setIsImageSearchOpen(true)}
          />
        )}

        {/* Main Viewport Content with guarded horizontal touch swipe between main pages */}
        <main
          {...horizontalSwipeHandlers}
          className={`flex-1 w-full max-w-full overflow-x-hidden ${
            isAdminRoute ? 'pb-16 md:pb-0' : isPlayPage ? 'pb-0' : 'pb-0'
          }`}
        >
        {currentPage === 'home' && (
          <HomePage
            onNavigate={handleNavigate}
            onQuickView={(prod) => setQuickViewProduct(prod)}
          />
        )}

        {(currentPage === 'ai' || currentPage === 'studio-builder') && (
          <AiAssistantPage
            activeSection={activeSection}
            initialMode={currentPage === 'studio-builder' ? 'builder' : aiWorkspaceMode}
            initialBuilderType={aiBuilderType}
            initialBuilderSeed={aiBuilderSeed}
            onClearBuilderSeed={() => setAiBuilderSeed('')}
            onNavigate={handleNavigate}
            onOpenImageSearch={() => setIsImageSearchOpen(true)}
          />
        )}

        {currentPage === 'digital' && (
          <DigitalStorePage
            initialCategoryId={digitalCategoryId}
            onNavigate={handleNavigate}
          />
        )}

        {currentPage === 'digital-product' && (
          <DigitalProductDetailPage
            productId={selectedDigitalProductId}
            onNavigate={handleNavigate}
          />
        )}

        {currentPage === 'studio' && (
          <StudioPage view="home" onNavigate={handleNavigate} />
        )}

        {currentPage === 'studio-services' && (
          <StudioPage view="services" onNavigate={handleNavigate} />
        )}

        {currentPage === 'studio-templates' && (
          <StudioPage view="templates" onNavigate={handleNavigate} />
        )}

        {currentPage === 'categories' && (
          <CategoriesPage
            activeSection={activeSection}
            onNavigate={handleNavigate}
          />
        )}

        {currentPage === 'play' && (
          <PlayPage onNavigate={handleNavigate} />
        )}

        {currentPage === 'shop' && (
          <ShopPage
            initialCategory={shopCategory}
            initialQuery={shopSearchQuery}
            onNavigate={handleNavigate}
            onQuickView={(prod) => setQuickViewProduct(prod)}
          />
        )}

        {currentPage === 'product' && (
          <ProductDetailPage
            productId={selectedProductId}
            onNavigate={handleNavigate}
            onQuickView={(prod) => setQuickViewProduct(prod)}
          />
        )}

        {currentPage === 'cart' && (
          <CartPage
            activeSection={activeSection}
            onNavigate={handleNavigate}
          />
        )}

        {currentPage === 'checkout' && (
          <CheckoutPage
            onNavigate={handleNavigate}
            buyNowItem={buyNowItem}
            onClearBuyNow={() => setBuyNowItem(null)}
          />
        )}

        {currentPage === 'contact' && <ContactPage onNavigate={handleNavigate} />}

        {currentPage === 'track-order' && (
          <OrderTrackingPage
            initialOrderId={trackingOrderId}
            onNavigate={handleNavigate}
          />
        )}

        {currentPage === 'login' && <LoginPage onNavigate={handleNavigate} />}

        {currentPage === 'register' && <RegisterPage onNavigate={handleNavigate} />}

        {currentPage === 'account' && (
          <AccountPage onNavigate={handleNavigate} initialTab={accountTab} />
        )}

        {currentPage === 'reset-password' && <ResetPasswordPage onNavigate={handleNavigate} />}

        {currentPage === 'forgot-password' && <LoginPage onNavigate={handleNavigate} />}

        {currentPage === 'admin-login' && (
          <AdminLoginPage onNavigate={handleNavigate} />
        )}

        {currentPage === 'access-denied' && (
          <AccessDeniedPage onNavigate={handleNavigate} reason={accessDeniedReason} />
        )}

        {currentPage === 'admin' && (
          <AdminGuard onNavigate={handleNavigate}>
            <AdminPage
              initialSection={adminSection}
              onSectionChange={(sec) => {
                setAdminSection(sec);
                const secPath = sec === 'settings' ? 'profile' : sec;
                try {
                  window.history.pushState(null, '', `/admin/${secPath}`);
                } catch {
                  window.location.hash = `/admin/${secPath}`;
                }
              }}
              onNavigate={handleNavigate}
            />
          </AdminGuard>
        )}
      </main>

      {/* Footer - Hidden on dedicated Admin portal views, Play/Reels, and full-screen AI chat */}
      {showStorefrontChrome && (
        <Footer
          onNavigate={handleNavigate}
          darkMode={isDarkEditorialSection}
        />
      )}
      </div>

      {/* Slide-out Cart Drawer - Active only on Storefront */}
      {!isAdminRoute && <CartDrawer onNavigate={handleNavigate} />}

      {/* Quick View Modal */}
      <QuickViewModal
        product={quickViewProduct}
        onClose={() => setQuickViewProduct(null)}
        onViewFullDetails={(prodId) => {
          setQuickViewProduct(null);
          handleNavigate('product', { productId: prodId });
        }}
      />

      {/* Offline Connectivity Notification */}
      <OfflineIndicator />

      {/* Floating AI Chatbot Button (replaces scroll-to-top arrow) */}
      {!isPlayPage && !isAiPage && !isAdminRoute && (
        <FloatingAiButton
          darkMode={isDarkEditorialSection}
          onClick={() =>
            handleNavigate('ai', {
              section: activeSection,
              aiMode: 'assistant',
            })
          }
        />
      )}

      {/* AI Visual Product Search Modal */}
      <ImageSearchModal
        isOpen={isImageSearchOpen}
        onClose={() => setIsImageSearchOpen(false)}
        onNavigate={handleNavigate}
      />

      {/* Context-Aware Mobile Bottom Navigation (5 items in Shop, 4 items in Digital) */}
      <MobileBottomNav
        currentPage={currentPage}
        activeSection={activeSection}
        onNavigate={handleNavigate}
      />
    </div>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <LanguageProvider>
          <CartProvider>
            <AppContent />
          </CartProvider>
        </LanguageProvider>
      </AuthProvider>
    </ToastProvider>
  );
}
