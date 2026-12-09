import React from 'react';
import { Home, LayoutGrid, Play, ShoppingCart, User } from 'lucide-react';
import { PageView, StorefrontSection } from '../../types';
import { useCart } from '../../context/CartContext';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';

interface MobileBottomNavProps {
  currentPage: PageView;
  activeSection: StorefrontSection;
  onNavigate: (page: PageView, params?: { section?: StorefrontSection }) => void;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  currentPage,
  activeSection,
  onNavigate,
}) => {
  const { cartCount, digitalCartCount } = useCart();
  const { isAuthenticated, user } = useAuth();
  const { t } = useLanguage();

  // Hide on Admin portal views
  if (
    currentPage === 'admin' ||
    currentPage === 'admin-login' ||
    currentPage === 'access-denied'
  ) {
    return null;
  }

  const isDigital = activeSection === 'digital';
  const activeCartBadgeCount = isDigital ? digitalCartCount : cartCount;

  const isPlayActive = !isDigital && currentPage === 'play';
  const isCategoriesActive = isDigital
    ? currentPage === 'categories'
    : currentPage === 'categories' || currentPage === 'shop';
  const isHomeActive = isDigital
    ? currentPage === 'digital' || currentPage === 'digital-product'
    : currentPage === 'home' || currentPage === 'product';
  const isCartActive = isDigital
    ? currentPage === 'cart'
    : currentPage === 'cart' || currentPage === 'checkout';
  const isAccountActive =
    currentPage === 'account' ||
    currentPage === 'login' ||
    currentPage === 'register' ||
    currentPage === 'forgot-password' ||
    currentPage === 'reset-password';

  // Use dark translucent chrome on Play/Reels for seamless vertical video viewing
  const isDarkTheme = isPlayActive;
  const isAvatarUrl = Boolean(user?.avatar && /^https?:\/\//i.test(user.avatar));

  type NavItem = {
    id: string;
    label: string;
    active: boolean;
    onClick: () => void;
    renderIcon: (active: boolean) => React.ReactNode;
  };

  // Context-aware bottom navigation:
  // Shop section (5 items): 1. Home, 2. Categories, 3. Play, 4. Cart, 5. Account
  // Digital Products section (4 items, NO Play): 1. Home, 2. Categories, 3. Cart, 4. Account
  const navItems: NavItem[] = isDigital
    ? [
        {
          id: 'digital-home',
          label: t.nav.home || 'Home',
          active: isHomeActive,
          onClick: () => onNavigate('digital', { section: 'digital' }),
          renderIcon: (active) => (
            <Home className={`w-[20px] h-[20px] ${active ? 'stroke-[2.4]' : 'stroke-[1.9]'}`} />
          ),
        },
        {
          id: 'digital-categories',
          label: t.nav.categories || 'Categories',
          active: isCategoriesActive,
          onClick: () => onNavigate('categories', { section: 'digital' }),
          renderIcon: (active) => (
            <LayoutGrid
              className={`w-[20px] h-[20px] ${active ? 'stroke-[2.4]' : 'stroke-[1.9]'}`}
            />
          ),
        },
        {
          id: 'digital-cart',
          label: t.nav.cart || 'Cart',
          active: isCartActive,
          onClick: () => onNavigate('cart', { section: 'digital' }),
          renderIcon: (active) => (
            <div className="relative">
              <ShoppingCart
                className={`w-[20px] h-[20px] ${active ? 'stroke-[2.4]' : 'stroke-[1.9]'}`}
              />
              {activeCartBadgeCount > 0 && (
                <span className="absolute -top-1.5 -right-2 bg-[#e58400] text-white text-[9px] font-black min-w-[16px] h-[16px] px-1 rounded-full flex items-center justify-center shadow-sm tabular-nums">
                  {activeCartBadgeCount > 99 ? '99+' : activeCartBadgeCount}
                </span>
              )}
            </div>
          ),
        },
        {
          id: 'digital-account',
          label: t.nav.account || 'Account',
          active: isAccountActive,
          onClick: () => onNavigate(isAuthenticated ? 'account' : 'login', { section: 'digital' }),
          renderIcon: (active) =>
            isAuthenticated && isAvatarUrl ? (
              <img
                src={user!.avatar}
                alt={user!.name}
                className={`w-[21px] h-[21px] rounded-full object-cover border ${
                  active ? 'border-[#e58400] ring-1 ring-[#e58400]' : 'border-slate-300'
                }`}
                referrerPolicy="no-referrer"
              />
            ) : (
              <User className={`w-[20px] h-[20px] ${active ? 'stroke-[2.4]' : 'stroke-[1.9]'}`} />
            ),
        },
      ]
    : [
        {
          id: 'shop-home',
          label: t.nav.home || 'Home',
          active: isHomeActive,
          onClick: () => onNavigate('home', { section: 'shop' }),
          renderIcon: (active) => (
            <Home className={`w-[20px] h-[20px] ${active ? 'stroke-[2.4]' : 'stroke-[1.9]'}`} />
          ),
        },
        {
          id: 'shop-categories',
          label: t.nav.categories || 'Categories',
          active: isCategoriesActive,
          onClick: () => onNavigate('categories', { section: 'shop' }),
          renderIcon: (active) => (
            <LayoutGrid
              className={`w-[20px] h-[20px] ${active ? 'stroke-[2.4]' : 'stroke-[1.9]'}`}
            />
          ),
        },
        {
          id: 'shop-play',
          label: t.nav.play || 'Play',
          active: isPlayActive,
          onClick: () => onNavigate('play', { section: 'shop' }),
          renderIcon: (active) => (
            <Play
              className={`w-[20px] h-[20px] ${
                active ? 'stroke-[2.4] fill-current' : 'stroke-[1.9]'
              }`}
            />
          ),
        },
        {
          id: 'shop-cart',
          label: t.nav.cart || 'Cart',
          active: isCartActive,
          onClick: () => onNavigate('cart', { section: 'shop' }),
          renderIcon: (active) => (
            <div className="relative">
              <ShoppingCart
                className={`w-[20px] h-[20px] ${active ? 'stroke-[2.4]' : 'stroke-[1.9]'}`}
              />
              {activeCartBadgeCount > 0 && (
                <span className="absolute -top-1.5 -right-2 bg-[#e58400] text-white text-[9px] font-black min-w-[16px] h-[16px] px-1 rounded-full flex items-center justify-center shadow-sm tabular-nums">
                  {activeCartBadgeCount > 99 ? '99+' : activeCartBadgeCount}
                </span>
              )}
            </div>
          ),
        },
        {
          id: 'shop-account',
          label: t.nav.account || 'Account',
          active: isAccountActive,
          onClick: () => onNavigate(isAuthenticated ? 'account' : 'login', { section: 'shop' }),
          renderIcon: (active) =>
            isAuthenticated && isAvatarUrl ? (
              <img
                src={user!.avatar}
                alt={user!.name}
                className={`w-[21px] h-[21px] rounded-full object-cover border ${
                  active ? 'border-[#e58400] ring-1 ring-[#e58400]' : 'border-slate-300'
                }`}
                referrerPolicy="no-referrer"
              />
            ) : (
              <User className={`w-[20px] h-[20px] ${active ? 'stroke-[2.4]' : 'stroke-[1.9]'}`} />
            ),
        },
      ];

  return (
    <nav
      aria-label={isDigital ? 'Digital products navigation' : 'Shop navigation'}
      data-section={activeSection}
      className={`md:hidden fixed bottom-0 left-0 right-0 z-40 transition-colors duration-200 ${
        isDarkTheme
          ? 'bg-black/90 backdrop-blur-md border-t border-white/15 text-white'
          : 'bg-white/95 backdrop-blur-md border-t border-slate-200 text-slate-700 shadow-[0_-4px_16px_rgba(0,0,0,0.06)]'
      }`}
      style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
    >
      <div
        className={`grid ${
          isDigital ? 'grid-cols-4' : 'grid-cols-5'
        } items-center h-[60px] max-w-lg mx-auto px-1 transition-all duration-200`}
      >
        {navItems.map((item) => {
          const activeClass = isDarkTheme ? 'text-[#f59e0b]' : 'text-[#e58400]';
          const inactiveClass = isDarkTheme
            ? 'text-white/75 hover:text-white'
            : 'text-slate-500 hover:text-slate-900';

          return (
            <button
              key={item.id}
              type="button"
              onClick={item.onClick}
              aria-current={item.active ? 'page' : undefined}
              className={`relative flex flex-col items-center justify-center gap-0.5 h-full px-1 transition-colors duration-150 active:scale-95 cursor-pointer min-w-0 ${
                item.active ? activeClass : inactiveClass
              }`}
            >
              {item.active && (
                <span
                  className={`absolute top-0 left-1/2 -translate-x-1/2 w-7 h-[3px] rounded-b-full transition-all duration-200 ${
                    isDarkTheme ? 'bg-[#f59e0b]' : 'bg-[#e58400]'
                  }`}
                />
              )}
              {item.renderIcon(item.active)}
              <span
                className={`text-[10px] leading-tight truncate max-w-full ${
                  item.active ? 'font-bold' : 'font-medium'
                }`}
              >
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
