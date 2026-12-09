import React from 'react';
import { Layers, ShoppingBag } from 'lucide-react';
import type { StorefrontSection } from '../../types';

export type { StorefrontSection };

interface StorefrontSectionSwitcherProps {
  activeSection: StorefrontSection;
  onSelectSection: (section: StorefrontSection) => void;
}

export const StorefrontSectionSwitcher: React.FC<StorefrontSectionSwitcherProps> = ({
  activeSection,
  onSelectSection,
}) => {
  const isShop = activeSection === 'shop';
  const isDigital = activeSection === 'digital';

  return (
    <div
      data-no-swipe="true"
      className="w-full bg-[#fffaf3] border-b border-orange-200/75"
    >
      <div className="max-w-7xl mx-auto px-2.5 sm:px-6 lg:px-8 py-1.5">
        <div
          role="tablist"
          aria-label="Storefront sections"
          className="w-full max-w-md sm:max-w-lg mx-auto bg-orange-100/70 p-1 rounded-2xl border border-orange-200/80 grid grid-cols-2 gap-1"
        >
          {/* LEFT: SHOP (Physical Products Storefront) */}
          <button
            type="button"
            role="tab"
            aria-selected={isShop}
            onClick={() => onSelectSection('shop')}
            className={`flex items-center justify-center gap-1.5 sm:gap-2 min-h-[36px] sm:min-h-[38px] px-3 sm:px-4 rounded-xl border transition-all duration-150 active:scale-[0.985] cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#e58400] ${
              isShop
                ? 'bg-gradient-to-r from-[#f59e0b] to-[#e58400] border-[#dd7400] text-white shadow-xs'
                : 'bg-white/90 hover:bg-white border-transparent hover:border-orange-200 text-slate-700 hover:text-slate-950'
            }`}
          >
            <ShoppingBag
              className={`w-4 h-4 shrink-0 ${isShop ? 'text-white' : 'text-[#e58400]'}`}
              strokeWidth={2.2}
            />
            <span className="text-xs sm:text-[13px] font-bold tracking-wide truncate">
              Shop
            </span>
          </button>

          {/* RIGHT: DIGITAL PRODUCTS */}
          <button
            type="button"
            role="tab"
            aria-selected={isDigital}
            onClick={() => onSelectSection('digital')}
            className={`flex items-center justify-center gap-1.5 sm:gap-2 min-h-[36px] sm:min-h-[38px] px-3 sm:px-4 rounded-xl border transition-all duration-150 active:scale-[0.985] cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#e58400] ${
              isDigital
                ? 'bg-gradient-to-r from-[#f59e0b] to-[#e58400] border-[#dd7400] text-white shadow-xs'
                : 'bg-white/90 hover:bg-white border-transparent hover:border-orange-200 text-slate-700 hover:text-slate-950'
            }`}
          >
            <Layers
              className={`w-4 h-4 shrink-0 ${isDigital ? 'text-white' : 'text-[#e58400]'}`}
              strokeWidth={2.2}
            />
            <span className="text-xs sm:text-[13px] font-bold tracking-wide truncate">
              Digital Products
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
