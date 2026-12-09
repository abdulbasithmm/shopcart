import React from 'react';
import {
  Home,
  LayoutGrid,
  Play,
  ShoppingCart,
  User,
  Sparkles,
} from 'lucide-react';
import { PageView, StorefrontSection } from '../../types';
import { useCart } from '../../context/CartContext';
import { useAuth } from '../../context/AuthContext';

interface DesktopSidebarRailProps {
  currentPage: PageView;
  activeSection: StorefrontSection;
  onNavigate: (page: PageView, params?: { section?: StorefrontSection }) => void;
}

export const DesktopSidebarRail: React.FC<DesktopSidebarRailProps> = ({
  currentPage,
  activeSection,
  onNavigate,
}) => {
  const { cartCount, digitalCartCount } = useCart();
  const { isAuthenticated } = useAuth();

  const isDigital = activeSection === 'digital';
  const activeBadgeCount = isDigital ? digitalCartCount : cartCount;

  const isHomeActive = isDigital
    ? currentPage === 'digital' || currentPage === 'digital-product'
    : currentPage === 'home' || currentPage === 'product';
  const isCategoriesActive = isDigital
    ? currentPage === 'categories'
    : currentPage === 'categories' || currentPage === 'shop';
  const isCartActive = isDigital
    ? currentPage === 'cart'
    : currentPage === 'cart' || currentPage === 'checkout';
  const isAccountActive =
    currentPage === 'account' ||
    currentPage === 'login' ||
    currentPage === 'register' ||
    currentPage === 'forgot-password' ||
    currentPage === 'reset-password';

  const items: Array<{
    id: string;
    label: string;
    active: boolean;
    badge?: number;
    highlight?: boolean;
    icon: React.ComponentType<{ className?: string }>;
    onClick: () => void;
  }> = [
    {
      id: isDigital ? 'digital-home' : 'shop-home',
      label: 'Home',
      active: isHomeActive,
      icon: Home,
      onClick: () => onNavigate(isDigital ? 'digital' : 'home', { section: activeSection }),
    },
    {
      id: isDigital ? 'digital-categories' : 'shop-categories',
      label: 'Categories',
      active: isCategoriesActive,
      icon: LayoutGrid,
      onClick: () => onNavigate('categories', { section: activeSection }),
    },
    // Play/Reels is strictly part of the physical Shop section, hidden in Digital Products
    ...(!isDigital
      ? [
          {
            id: 'play',
            label: 'Play',
            active: currentPage === 'play',
            icon: Play,
            onClick: () => onNavigate('play', { section: 'shop' }),
          },
        ]
      : []),
    {
      id: isDigital ? 'digital-cart' : 'shop-cart',
      label: 'Cart',
      active: isCartActive,
      badge: activeBadgeCount,
      icon: ShoppingCart,
      onClick: () => onNavigate('cart', { section: activeSection }),
    },
    {
      id: 'account',
      label: 'Account',
      active: isAccountActive,
      icon: User,
      onClick: () =>
        onNavigate(isAuthenticated ? 'account' : 'login', { section: activeSection }),
    },
    {
      id: 'ai',
      label: 'AI',
      active: currentPage === 'ai',
      highlight: true,
      icon: Sparkles,
      onClick: () => onNavigate('ai', { section: activeSection }),
    },
  ];

  return (
    <aside
      aria-label={isDigital ? 'Digital desktop navigation' : 'Shop desktop navigation'}
      className="hidden md:flex flex-col items-center w-[68px] shrink-0 sticky top-0 h-screen border-r border-slate-200 bg-white z-40 py-3 px-1.5 select-none"
    >
      <nav className="flex flex-col items-center gap-1 w-full">
        {items.map((item) => {
          const Icon = item.icon;
          const isAi = item.highlight;
          return (
            <button
              key={item.id}
              type="button"
              onClick={item.onClick}
              aria-current={item.active ? 'page' : undefined}
              title={item.label}
              className={`relative w-full py-2 px-1 rounded-xl flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                item.active
                  ? 'bg-amber-50 text-[#e58400]'
                  : isAi
                    ? 'text-[#c76800] hover:bg-amber-50/90 mt-1 border border-amber-200/80 bg-amber-50/40'
                    : 'text-slate-600 hover:text-slate-950 hover:bg-slate-100'
              }`}
            >
              <div className="relative">
                <Icon
                  className={`w-[18px] h-[18px] ${
                    item.active ? 'stroke-[2.3]' : 'stroke-[1.9]'
                  }`}
                />
                {item.badge !== undefined && item.badge > 0 && (
                  <span className="absolute -top-1.5 -right-2 bg-[#e58400] text-white text-[9px] font-black min-w-[15px] h-[15px] px-1 rounded-full flex items-center justify-center tabular-nums">
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                )}
              </div>
              <span
                className={`text-[10px] leading-tight truncate max-w-full ${
                  item.active || isAi ? 'font-bold' : 'font-medium'
                }`}
              >
                {item.label}
              </span>
            </button>
          );
        })}
      </nav>
    </aside>
  );
};
