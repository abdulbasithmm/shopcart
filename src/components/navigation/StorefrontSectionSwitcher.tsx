import React from 'react';
import { Layers, ShoppingBag, Sparkles } from 'lucide-react';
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
  const isStudio = activeSection === 'studio';

  const isDarkEditorial = isDigital || isStudio;

  return (
    <div
      data-no-swipe="true"
      className={`w-full border-b transition-colors ${
        isDarkEditorial
          ? 'bg-[#08080A] border-white/[0.08]'
          : 'bg-[#fffaf3] border-orange-200/75'
      }`}
    >
      <div className="max-w-7xl mx-auto px-2.5 sm:px-6 lg:px-8 py-1.5">
        <div
          role="tablist"
          aria-label="Storefront sections"
          className={`w-full max-w-xl mx-auto p-1 rounded-2xl border grid grid-cols-3 gap-1 ${
            isDarkEditorial
              ? 'bg-[#141416] border-white/10'
              : 'bg-orange-100/70 border-orange-200/80'
          }`}
        >
          {/* 1. SHOP (Physical Products Storefront) */}
          <button
            type="button"
            role="tab"
            aria-selected={isShop}
            onClick={() => onSelectSection('shop')}
            className={`flex items-center justify-center gap-1.5 min-h-[36px] sm:min-h-[38px] px-2 sm:px-3.5 rounded-xl border transition-all duration-150 active:scale-[0.985] cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F28C28] ${
              isShop
                ? 'bg-gradient-to-r from-[#f59e0b] to-[#e58400] border-[#dd7400] text-white shadow-xs'
                : isDarkEditorial
                  ? 'bg-transparent hover:bg-white/[0.06] border-transparent text-[#A6A6A6] hover:text-white'
                  : 'bg-white/95 hover:bg-white border-transparent hover:border-neutral-300 text-slate-700 hover:text-slate-950'
            }`}
          >
            <ShoppingBag
              className={`w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 ${
                isShop ? 'text-white' : isDarkEditorial ? 'text-[#F28C28]' : 'text-[#e58400]'
              }`}
              strokeWidth={2.2}
            />
            <span className="text-[11px] sm:text-[13px] font-bold tracking-wide truncate">
              Shop
            </span>
          </button>

          {/* 2. DIGITAL PRODUCTS */}
          <button
            type="button"
            role="tab"
            aria-selected={isDigital}
            onClick={() => onSelectSection('digital')}
            className={`flex items-center justify-center gap-1.5 min-h-[36px] sm:min-h-[38px] px-2 sm:px-3.5 rounded-xl border transition-all duration-150 active:scale-[0.985] cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F28C28] ${
              isDigital
                ? 'bg-[#F28C28] border-[#F28C28] text-white shadow-xs'
                : isDarkEditorial
                  ? 'bg-transparent hover:bg-white/[0.06] border-transparent text-[#A6A6A6] hover:text-white'
                  : 'bg-white/95 hover:bg-white border-transparent hover:border-neutral-300 text-slate-700 hover:text-slate-950'
            }`}
          >
            <Layers
              className={`w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 ${
                isDigital ? 'text-white' : isDarkEditorial ? 'text-[#F28C28]' : 'text-[#e58400]'
              }`}
              strokeWidth={2.2}
            />
            <span className="text-[11px] sm:text-[13px] font-bold tracking-wide truncate">
              Digital
              <span className="hidden sm:inline"> Products</span>
            </span>
          </button>

          {/* 3. SHOPCART STUDIO */}
          <button
            type="button"
            role="tab"
            aria-selected={isStudio}
            onClick={() => onSelectSection('studio')}
            className={`flex items-center justify-center gap-1.5 min-h-[36px] sm:min-h-[38px] px-2 sm:px-3.5 rounded-xl border transition-all duration-150 active:scale-[0.985] cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F28C28] ${
              isStudio
                ? 'bg-[#F28C28] border-[#F28C28] text-white shadow-xs'
                : isDarkEditorial
                  ? 'bg-transparent hover:bg-white/[0.06] border-transparent text-[#A6A6A6] hover:text-white'
                  : 'bg-white/95 hover:bg-white border-transparent hover:border-neutral-300 text-slate-700 hover:text-[#222222]'
            }`}
          >
            <Sparkles
              className={`w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 ${
                isStudio ? 'text-white' : 'text-[#F28C28]'
              }`}
              strokeWidth={2.2}
            />
            <span className="text-[11px] sm:text-[13px] font-bold tracking-wide truncate">
              Studio
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
