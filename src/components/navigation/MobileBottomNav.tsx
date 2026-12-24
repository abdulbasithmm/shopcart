import React from 'react';
import {
  Briefcase,
  Home,
  Layers,
  LayoutGrid,
  Play,
  ShoppingCart,
  Sparkles,
  User,
} from 'lucide-react';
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
  const isStudio = activeSection === 'studio';
  const activeCartBadgeCount = isDigital ? digitalCartCount : cartCount;

  const isPlayActive = !isDigital && !isStudio && currentPage === 'play';
  const isCategoriesActive = isDigital
    ? currentPage === 'categories'
    : currentPage === 'categories' || currentPage === 'shop';
  const isHomeActive = isStudio
    ? currentPage === 'studio'
    : isDigital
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
  const isAiActive = !isStudio && currentPage === 'ai';

  // Use dark chrome on Play/Reels and dark editorial Studio / Digital Products sections
  const isDarkTheme = isPlayActive || isStudio || isDigital;
  const isSixCol = !isStudio && !isDigital;
  const isAvatarUrl = Boolean(user?.avatar && /^https?:\/\//i.test(user.avatar));

  type NavItem = {
    id: string;
    label: string;
    active: boolean;
    isAiAccent?: boolean;
    onClick: () => void;
    renderIcon: (active: boolean) => React.ReactNode;
  };

  // Context-aware bottom navigation:
  // Shop section (6 items): 1. Home, 2. Categories, 3. Play, 4. Cart, 5. Account, 6. AI
  // Digital Products section (5 items, NO Play): 1. Home, 2. Categories, 3. Cart, 4. Account, 5. AI
  // Studio section (5 items, NO Play): 1. Home, 2. Services, 3. AI Builder, 4. Templates, 5. Account
  const navItems: NavItem[] = isStudio
    ? [
        {
          id: 'studio-home',
          label: 'Home',
          active: currentPage === 'studio',
          onClick: () => onNavigate('studio', { section: 'studio' }),
          renderIcon: (active) => (
            <Home className={`w-[20px] h-[20px] ${active ? 'stroke-[2.4]' : 'stroke-[1.9]'}`} />
          ),
        },
        {
          id: 'studio-services',
          label: 'Services',
          active: currentPage === 'studio-services',
          onClick: () => onNavigate('studio-services', { section: 'studio' }),
          renderIcon: (active) => (
            <Briefcase
              className={`w-[20px] h-[20px] ${active ? 'stroke-[2.4]' : 'stroke-[1.9]'}`}
            />
          ),
        },
        {
          id: 'studio-builder',
          label: 'AI Builder',
          active: currentPage === 'studio-builder' || currentPage === 'ai',
          onClick: () => onNavigate('studio-builder', { section: 'studio' }),
          renderIcon: (active) => (
            <Sparkles
              className={`w-[20px] h-[20px] ${active ? 'stroke-[2.4]' : 'stroke-[1.9]'}`}
            />
          ),
        },
        {
          id: 'studio-templates',
          label: 'Templates',
          active: currentPage === 'studio-templates',
          onClick: () => onNavigate('studio-templates', { section: 'studio' }),
          renderIcon: (active) => (
            <Layers
              className={`w-[20px] h-[20px] ${active ? 'stroke-[2.4]' : 'stroke-[1.9]'}`}
            />
          ),
        },
        {
          id: 'studio-account',
          label: 'Account',
          active: isAccountActive,
          onClick: () =>
            onNavigate(isAuthenticated ? 'account' : 'login', { section: 'studio' }),
          renderIcon: (active) =>
            isAuthenticated && isAvatarUrl ? (
              <img
                src={user!.avatar}
                alt={user!.name}
                className={`w-[21px] h-[21px] rounded-full object-cover border ${
                  active ? 'border-[#F28C28] ring-1 ring-[#F28C28]' : 'border-neutral-300'
                }`}
                referrerPolicy="no-referrer"
              />
            ) : (
              <User className={`w-[20px] h-[20px] ${active ? 'stroke-[2.4]' : 'stroke-[1.9]'}`} />
            ),
        },
      ]
    : isDigital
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
          {
            id: 'digital-ai',
            label: 'AI',
            active: isAiActive,
            isAiAccent: true,
            onClick: () => onNavigate('ai', { section: 'digital' }),
            renderIcon: (active) => (
              <span
                className={`inline-flex items-center justify-center w-[26px] h-[22px] rounded-lg transition-colors ${
                  active
                    ? 'bg-[#e58400]/15 text-[#e58400]'
                    : 'bg-amber-50 text-[#c76800]'
                }`}
              >
                <Sparkles
                  className={`w-[18px] h-[18px] ${active ? 'stroke-[2.4]' : 'stroke-[2]'}`}
                />
              </span>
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
              <Home className={`w-[19px] h-[19px] ${active ? 'stroke-[2.4]' : 'stroke-[1.9]'}`} />
            ),
          },
          {
            id: 'shop-categories',
            label: t.nav.categories || 'Categories',
            active: isCategoriesActive,
            onClick: () => onNavigate('categories', { section: 'shop' }),
            renderIcon: (active) => (
              <LayoutGrid
                className={`w-[19px] h-[19px] ${active ? 'stroke-[2.4]' : 'stroke-[1.9]'}`}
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
                className={`w-[19px] h-[19px] ${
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
                  className={`w-[19px] h-[19px] ${active ? 'stroke-[2.4]' : 'stroke-[1.9]'}`}
                />
                {activeCartBadgeCount > 0 && (
                  <span className="absolute -top-1.5 -right-2 bg-[#e58400] text-white text-[9px] font-black min-w-[15px] h-[15px] px-1 rounded-full flex items-center justify-center shadow-sm tabular-nums">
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
                  className={`w-[20px] h-[20px] rounded-full object-cover border ${
                    active ? 'border-[#e58400] ring-1 ring-[#e58400]' : 'border-slate-300'
                  }`}
                  referrerPolicy="no-referrer"
                />
              ) : (
                <User className={`w-[19px] h-[19px] ${active ? 'stroke-[2.4]' : 'stroke-[1.9]'}`} />
              ),
          },
          {
            id: 'shop-ai',
            label: 'AI',
            active: isAiActive,
            isAiAccent: true,
            onClick: () => onNavigate('ai', { section: 'shop' }),
            renderIcon: (active) => (
              <span
                className={`inline-flex items-center justify-center w-[24px] h-[21px] rounded-lg transition-colors ${
                  isDarkTheme
                    ? active
                      ? 'bg-[#f59e0b]/25 text-[#f59e0b]'
                      : 'bg-white/10 text-amber-300'
                    : active
                      ? 'bg-[#e58400]/15 text-[#e58400]'
                      : 'bg-amber-50 text-[#c76800]'
                }`}
              >
                <Sparkles
                  className={`w-[17px] h-[17px] ${active ? 'stroke-[2.4]' : 'stroke-[2]'}`}
                />
              </span>
            ),
          },
        ];

  return (
    <nav
      aria-label={
        isStudio
          ? 'Shopcart Studio navigation'
          : isDigital
            ? 'Digital products navigation'
            : 'Shop navigation'
      }
      data-section={activeSection}
      className={`md:hidden fixed bottom-0 left-0 right-0 z-40 overflow-x-hidden transition-colors duration-200 ${
        isDarkTheme
          ? 'bg-black/90 backdrop-blur-md border-t border-white/15 text-white'
          : isStudio
            ? 'bg-[#FFFFFF]/95 backdrop-blur-md border-t border-neutral-200 text-[#222222] shadow-[0_-4px_16px_rgba(0,0,0,0.06)]'
            : 'bg-white/95 backdrop-blur-md border-t border-slate-200 text-slate-700 shadow-[0_-4px_16px_rgba(0,0,0,0.06)]'
      }`}
      style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
    >
      <div
        className={`grid ${
          isStudio || isDigital ? 'grid-cols-5 px-1' : 'grid-cols-6 px-0.5'
        } items-center h-[60px] max-w-lg mx-auto transition-all duration-200`}
      >
        {navItems.map((item) => {
          const activeClass = isDarkTheme
            ? 'text-[#f59e0b]'
            : isStudio
              ? 'text-[#F28C28]'
              : 'text-[#e58400]';
          const inactiveClass = item.isAiAccent
            ? isDarkTheme
              ? 'text-amber-300 hover:text-amber-200'
              : 'text-[#c76800] hover:text-[#e58400]'
            : isDarkTheme
              ? 'text-white/75 hover:text-white'
              : isStudio
                ? 'text-neutral-500 hover:text-[#222222]'
                : 'text-slate-500 hover:text-slate-900';

          return (
            <button
              key={item.id}
              type="button"
              onClick={item.onClick}
              aria-current={item.active ? 'page' : undefined}
              aria-label={item.isAiAccent ? 'Open Shopcart AI Assistant' : item.label}
              className={`relative flex flex-col items-center justify-center gap-0.5 h-full ${
                isSixCol ? 'px-0.5' : 'px-1'
              } transition-colors duration-150 active:scale-95 cursor-pointer min-w-0 ${
                item.active ? activeClass : inactiveClass
              }`}
            >
              {item.active && (
                <span
                  className={`absolute top-0 left-1/2 -translate-x-1/2 ${
                    isSixCol ? 'w-6' : 'w-7'
                  } h-[3px] rounded-b-full transition-all duration-200 ${
                    isDarkTheme ? 'bg-[#f59e0b]' : isStudio ? 'bg-[#F28C28]' : 'bg-[#e58400]'
                  }`}
                />
              )}
              {item.renderIcon(item.active)}
              <span
                className={`${
                  isSixCol ? 'text-[9.5px] sm:text-[10px]' : 'text-[10px]'
                } leading-tight truncate max-w-full ${
                  item.active || item.isAiAccent ? 'font-bold' : 'font-medium'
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
