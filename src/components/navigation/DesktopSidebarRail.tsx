import React from 'react';
import {
  Briefcase,
  Home,
  Layers,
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
  const isStudio = activeSection === 'studio';
  const activeBadgeCount = isDigital ? digitalCartCount : cartCount;

  const isHomeActive = isStudio
    ? currentPage === 'studio'
    : isDigital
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
  }> = isStudio
    ? [
        {
          id: 'studio-home',
          label: 'Home',
          active: currentPage === 'studio',
          icon: Home,
          onClick: () => onNavigate('studio', { section: 'studio' }),
        },
        {
          id: 'studio-services',
          label: 'Services',
          active: currentPage === 'studio-services',
          icon: Briefcase,
          onClick: () => onNavigate('studio-services', { section: 'studio' }),
        },
        {
          id: 'studio-builder',
          label: 'AI Builder',
          active: currentPage === 'studio-builder' || currentPage === 'ai',
          highlight: true,
          icon: Sparkles,
          onClick: () => onNavigate('studio-builder', { section: 'studio' }),
        },
        {
          id: 'studio-templates',
          label: 'Templates',
          active: currentPage === 'studio-templates',
          icon: Layers,
          onClick: () => onNavigate('studio-templates', { section: 'studio' }),
        },
        {
          id: 'studio-account',
          label: 'Account',
          active: isAccountActive,
          icon: User,
          onClick: () =>
            onNavigate(isAuthenticated ? 'account' : 'login', { section: 'studio' }),
        },
      ]
    : [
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
        // Play/Reels is strictly part of the physical Shop section, hidden in Digital Products & Studio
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
      aria-label={
        isStudio
          ? 'Studio desktop navigation'
          : isDigital
            ? 'Digital desktop navigation'
            : 'Shop desktop navigation'
      }
      className={`hidden md:flex flex-col items-center w-[68px] shrink-0 sticky top-0 h-screen border-r z-40 py-3 px-1.5 select-none ${
        isStudio ? 'border-neutral-200 bg-[#FFFFFF]' : 'border-slate-200 bg-white'
      }`}
    >
      <nav className="flex flex-col items-center gap-1 w-full">
        {items.map((item) => {
          const Icon = item.icon;
          const isHighlight = item.highlight;
          return (
            <button
              key={item.id}
              type="button"
              onClick={item.onClick}
              aria-current={item.active ? 'page' : undefined}
              title={item.label}
              className={`relative w-full py-2 px-1 rounded-xl flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                item.active
                  ? isStudio
                    ? 'bg-[#222222] text-[#F28C28]'
                    : 'bg-amber-50 text-[#e58400]'
                  : isHighlight
                    ? isStudio
                      ? 'text-[#F28C28] hover:bg-[#F5F5F7] mt-1 border border-neutral-200 bg-[#F5F5F7]'
                      : 'text-[#c76800] hover:bg-amber-50/90 mt-1 border border-amber-200/80 bg-amber-50/40'
                    : isStudio
                      ? 'text-neutral-600 hover:text-[#222222] hover:bg-[#F5F5F7]'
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
                  item.active || isHighlight ? 'font-bold' : 'font-medium'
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
