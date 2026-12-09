import React from 'react';
import {
  Home,
  LayoutGrid,
  Play,
  ShoppingCart,
  User,
  Sparkles,
  Layers,
} from 'lucide-react';
import { PageView } from '../../types';
import { useCart } from '../../context/CartContext';
import { useAuth } from '../../context/AuthContext';

interface DesktopSidebarRailProps {
  currentPage: PageView;
  onNavigate: (page: PageView) => void;
}

export const DesktopSidebarRail: React.FC<DesktopSidebarRailProps> = ({
  currentPage,
  onNavigate,
}) => {
  const { cartCount } = useCart();
  const { isAuthenticated } = useAuth();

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
      id: 'home',
      label: 'Home',
      active: currentPage === 'home',
      icon: Home,
      onClick: () => onNavigate('home'),
    },
    {
      id: 'categories',
      label: 'Shop',
      active: currentPage === 'categories' || currentPage === 'shop' || currentPage === 'product',
      icon: LayoutGrid,
      onClick: () => onNavigate('categories'),
    },
    {
      id: 'digital',
      label: 'Digital',
      active: currentPage === 'digital' || currentPage === 'digital-product',
      icon: Layers,
      onClick: () => onNavigate('digital'),
    },
    {
      id: 'play',
      label: 'Play',
      active: currentPage === 'play',
      icon: Play,
      onClick: () => onNavigate('play'),
    },
    {
      id: 'cart',
      label: 'Cart',
      active: currentPage === 'cart' || currentPage === 'checkout',
      badge: cartCount,
      icon: ShoppingCart,
      onClick: () => onNavigate('cart'),
    },
    {
      id: 'account',
      label: 'Account',
      active:
        currentPage === 'account' ||
        currentPage === 'login' ||
        currentPage === 'register' ||
        currentPage === 'forgot-password' ||
        currentPage === 'reset-password',
      icon: User,
      onClick: () => onNavigate(isAuthenticated ? 'account' : 'login'),
    },
    {
      id: 'ai',
      label: 'AI',
      active: currentPage === 'ai',
      highlight: true,
      icon: Sparkles,
      onClick: () => onNavigate('ai'),
    },
  ];

  return (
    <aside
      aria-label="Desktop quick navigation"
      className="hidden md:flex flex-col items-center w-[64px] shrink-0 sticky top-0 h-screen border-r border-slate-200 bg-white z-40 py-3 px-1.5 select-none"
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
                <Icon className={`w-[18px] h-[18px] ${item.active ? 'stroke-[2.3]' : 'stroke-[1.9]'}`} />
                {item.badge !== undefined && item.badge > 0 && (
                  <span className="absolute -top-1.5 -right-2 bg-[#e58400] text-white text-[9px] font-black min-w-[15px] h-[15px] px-1 rounded-full flex items-center justify-center">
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
