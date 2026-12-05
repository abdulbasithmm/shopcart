import React from 'react';
import {
  Play,
  LayoutGrid,
  Home,
  ShoppingCart,
  User,
} from 'lucide-react';
import { PageView } from '../../types';
import { useCart } from '../../context/CartContext';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';

interface MobileBottomNavProps {
  currentPage: PageView;
  onNavigate: (page: PageView) => void;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  currentPage,
  onNavigate,
}) => {
  const { cartCount } = useCart();
  const { isAuthenticated } = useAuth();
  const { t } = useLanguage();

  const isAdminRoute =
    currentPage === 'admin' ||
    currentPage === 'admin-login' ||
    currentPage === 'access-denied';

  if (isAdminRoute) {
    return null;
  }

  const navItems = [
    {
      id: 'play' as PageView,
      label: t.nav.play,
      icon: Play,
      badge: null,
      isCenter: false,
    },
    {
      id: 'categories' as PageView,
      label: t.nav.categories,
      icon: LayoutGrid,
      badge: null,
      isCenter: false,
    },
    {
      id: 'home' as PageView,
      label: t.nav.home,
      icon: Home,
      badge: null,
      isCenter: true,
    },
    {
      id: 'cart' as PageView,
      label: t.nav.cart,
      icon: ShoppingCart,
      badge: cartCount > 0 ? (cartCount > 99 ? '99+' : cartCount) : null,
      isCenter: false,
    },
    {
      id: 'account' as PageView,
      label: t.nav.account,
      icon: User,
      badge: null,
      isCenter: false,
    },
  ];

  const handleItemClick = (id: PageView) => {
    if (id === 'account') {
      onNavigate(isAuthenticated ? 'account' : 'login');
      return;
    }
    onNavigate(id);
  };

  const isPlayPage = currentPage === 'play';

  return (
    <nav
      aria-label="Mobile Bottom Navigation"
      data-no-swipe="true"
      className={`md:hidden fixed bottom-0 left-0 right-0 z-40 border-t pb-[env(safe-area-inset-bottom,0px)] transition-colors duration-200 ${
        isPlayPage
          ? 'bg-slate-950/95 backdrop-blur-md border-slate-800 shadow-[0_-4px_20px_rgba(0,0,0,0.45)]'
          : 'bg-white border-slate-200 shadow-[0_-4px_20px_rgba(15,23,42,0.08)]'
      }`}
    >
      <div className="grid grid-cols-5 h-14 items-center px-1 w-full">
        {navItems.map((item) => {
          const isAccountActive =
            currentPage === 'account' ||
            (!isAuthenticated &&
              (currentPage === 'login' ||
                currentPage === 'register' ||
                currentPage === 'forgot-password' ||
                currentPage === 'reset-password'));

          const isActive = item.id === 'account' ? isAccountActive : currentPage === item.id;
          const IconComponent = item.icon;

          if (item.isCenter) {
            return (
              <button
                key={item.id}
                onClick={() => handleItemClick(item.id)}
                className="relative flex flex-col items-center justify-center -mt-4 group cursor-pointer focus:outline-none"
                aria-label={item.label}
              >
                <div
                  className={`w-12 h-12 rounded-full flex items-center justify-center transition-all duration-200 shadow-lg ${
                    isActive
                      ? 'bg-[#e58400] text-white scale-105 shadow-amber-900/25'
                      : isPlayPage
                        ? 'bg-[#2e3338] text-white border border-slate-700 hover:bg-[#e58400]'
                        : 'bg-[#2e3338] text-white border border-[#1d2125] hover:bg-[#e58400]'
                  }`}
                >
                  <IconComponent className={`w-5 h-5 stroke-[2.2] transition-transform ${isActive ? 'scale-110' : ''}`} />
                </div>
                <span
                  className={`text-[10px] font-bold mt-0.5 tracking-tight transition-colors ${
                    isActive
                      ? isPlayPage
                        ? 'text-amber-400'
                        : 'text-[#e58400]'
                      : isPlayPage
                        ? 'text-slate-400'
                        : 'text-slate-500'
                  }`}
                >
                  {item.label}
                </span>
              </button>
            );
          }

          return (
            <button
              key={item.id}
              onClick={() => handleItemClick(item.id)}
              className="relative flex flex-col items-center justify-center py-1 transition-colors duration-150 cursor-pointer focus:outline-none min-h-[48px]"
              aria-label={item.label}
            >
              <div className="relative">
                <IconComponent
                  className={`w-5 h-5 stroke-[1.8] transition-all duration-200 ${
                    isActive
                      ? isPlayPage
                        ? 'text-amber-400 stroke-[2.3] scale-105'
                        : 'text-[#e58400] stroke-[2.3] scale-105'
                      : isPlayPage
                        ? 'text-slate-400 hover:text-white'
                        : 'text-slate-500 hover:text-slate-800'
                  }`}
                />
                {item.badge !== null && (
                  <span className="absolute -top-1.5 -right-2.5 min-w-[17px] h-[17px] px-1 bg-[#e58400] text-white font-black text-[9px] rounded-full flex items-center justify-center">
                    {item.badge}
                  </span>
                )}
              </div>
              <span
                className={`text-[10px] font-semibold tracking-tight transition-colors mt-0.5 ${
                  isActive
                    ? isPlayPage
                      ? 'text-amber-400 font-bold'
                      : 'text-[#e58400] font-bold'
                    : isPlayPage
                      ? 'text-slate-400'
                      : 'text-slate-500'
                }`}
              >
                {item.label}
              </span>
              {isActive && (
                <span
                  className={`absolute bottom-0 w-6 h-0.5 rounded-full ${
                    isPlayPage ? 'bg-amber-400' : 'bg-[#e58400]'
                  }`}
                />
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
};
