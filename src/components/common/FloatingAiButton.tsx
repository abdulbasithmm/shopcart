import React from 'react';
import { motion } from 'motion/react';
import { Sparkles } from 'lucide-react';

interface FloatingAiButtonProps {
  onClick: () => void;
  darkMode?: boolean;
}

/**
 * Floating AI Chatbot trigger anchored at the bottom-right corner,
 * replacing the old scroll-to-top arrow with a stylized "A / AI" emblem.
 */
export const FloatingAiButton: React.FC<FloatingAiButtonProps> = ({
  onClick,
  darkMode = false,
}) => {
  return (
    <motion.button
      type="button"
      onClick={onClick}
      initial={{ opacity: 0, scale: 0.82, y: 12 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
      whileHover={{ scale: 1.07, y: -2 }}
      whileTap={{ scale: 0.94 }}
      aria-label="Open Shopcart AI Chatbot"
      title="Shopcart AI Assistant"
      className={`group fixed bottom-[calc(4.9rem+env(safe-area-inset-bottom))] md:bottom-6 right-4 md:right-6 z-40 flex items-center gap-0 hover:gap-2.5 h-14 px-0 w-14 hover:w-auto hover:px-4 rounded-full cursor-pointer transition-all duration-300 shadow-[0_14px_34px_-10px_rgba(242,140,40,0.65)] hover:shadow-[0_18px_40px_-10px_rgba(242,140,40,0.85)] border ${
        darkMode
          ? 'bg-gradient-to-br from-[#F28C28] to-[#D97716] border-white/25 text-white'
          : 'bg-gradient-to-br from-[#F28C28] to-[#c76f00] border-amber-200/50 text-white'
      } flex justify-center overflow-hidden`}
    >
      {/* Subtle animated ring glow */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-full ring-2 ring-[#F28C28]/45 opacity-0 group-hover:opacity-100 group-hover:scale-110 transition-all duration-300"
      />

      {/* Stylized A / AI Icon Emblem */}
      <span className="relative flex items-center justify-center w-10 h-10 shrink-0">
        <span className="text-[22px] font-black tracking-tighter leading-none select-none text-white">
          A
        </span>
        <Sparkles
          className="w-3.5 h-3.5 text-white absolute -top-0.5 -right-0.5 drop-shadow-sm"
          strokeWidth={2.5}
        />
      </span>

      {/* Expandable label on hover (desktop) */}
      <span className="hidden md:inline-block max-w-0 group-hover:max-w-[120px] opacity-0 group-hover:opacity-100 overflow-hidden whitespace-nowrap text-xs font-extrabold tracking-wide transition-all duration-300 pr-0 group-hover:pr-1">
        AI Support
      </span>
    </motion.button>
  );
};
