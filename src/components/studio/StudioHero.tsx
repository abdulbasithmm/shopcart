import React, { useState } from 'react';
import { ArrowDown, ArrowRight, Layers, Sparkles } from 'lucide-react';

interface StudioHeroProps {
  onCreateWithAi: () => void;
  onExploreTemplates: () => void;
  onExploreServices: () => void;
}

export const StudioHero: React.FC<StudioHeroProps> = ({
  onCreateWithAi,
  onExploreTemplates,
  onExploreServices,
}) => {
  const [imageFailed, setImageFailed] = useState(false);

  return (
    <section className="relative bg-[#0B0B0D] editorial-atmosphere border-b border-white/[0.08] overflow-hidden">
      {/* Subtle architectural dark backdrop accent inspired by dark editorial posters */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#F28C28]/40 to-transparent"
      />

      {/* Subtle left editorial scroll indicator (desktop only) */}
      <div
        aria-hidden="true"
        className="hidden xl:flex flex-col items-center gap-3 absolute left-7 bottom-12 text-[10px] tracking-[0.26em] uppercase text-[#A6A6A6]/60 select-none"
      >
        <span className="h-10 w-px bg-white/15" />
        <span style={{ writingMode: 'vertical-rl' }} className="rotate-180">
          Scroll
        </span>
        <ArrowDown className="w-3 h-3 text-[#F28C28]/80" />
      </div>

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-12 pb-14 sm:pt-16 sm:pb-20 lg:pt-20 lg:pb-24">
        {/* Centered BEAT RECORDS–inspired Editorial Lockup */}
        <div className="max-w-4xl mx-auto text-center space-y-6">
          <p className="text-[11px] sm:text-xs font-bold uppercase tracking-[0.26em] text-[#F28C28]">
            Shopcart Studio · Website &amp; App Creation
          </p>

          {/* Stacked Editorial Brand Typography + Main Hero Headline */}
          <div className="space-y-3">
            <div
              aria-hidden="true"
              className="select-none flex flex-col items-center leading-none"
            >
              <span className="text-4xl sm:text-6xl lg:text-7xl font-black tracking-[-0.04em] text-white uppercase">
                SHOPCART
              </span>
              <span className="text-xl sm:text-3xl lg:text-4xl font-light tracking-[0.34em] text-white/85 uppercase mt-1 pl-[0.34em]">
                STUDIO
              </span>
            </div>

            <h1
              className="text-2xl sm:text-4xl lg:text-[46px] font-extrabold tracking-tight leading-[1.12] text-white pt-2"
              style={{ textWrap: 'balance' }}
            >
              Turn Your Ideas Into Digital Reality.
            </h1>
          </div>

          <p className="text-sm sm:text-base lg:text-lg text-[#A6A6A6] leading-relaxed max-w-2xl mx-auto">
            Create websites and apps with AI, explore ready-made editorial templates, or partner
            with our development team for custom production builds.
          </p>

          {/* Primary & Secondary Actions */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 pt-2 max-w-md sm:max-w-none mx-auto">
            <button
              type="button"
              onClick={onCreateWithAi}
              className="inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-xl bg-[#F28C28] hover:bg-[#D97716] text-white text-sm font-bold tracking-wide transition-colors whitespace-nowrap cursor-pointer min-h-[48px] shadow-[0_12px_30px_-12px_rgba(242,140,40,0.65)]"
            >
              <Sparkles className="w-4 h-4 shrink-0" />
              <span>Create with AI</span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </button>

            <button
              type="button"
              onClick={onExploreTemplates}
              className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-[#1B1B1D] hover:bg-[#242428] text-white border border-white/15 hover:border-[#F28C28]/70 text-sm font-bold tracking-wide transition-colors whitespace-nowrap cursor-pointer min-h-[48px]"
            >
              <Layers className="w-4 h-4 text-[#F28C28] shrink-0" />
              <span>Explore Templates</span>
            </button>
          </div>

          {/* Quiet Unboxed Editorial Capabilities Line */}
          <div className="pt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs text-[#A6A6A6]">
            <span>Live Sandboxed Preview</span>
            <span aria-hidden="true" className="text-white/25">
              ·
            </span>
            <span>Responsive Source Export</span>
            <span aria-hidden="true" className="text-white/25">
              ·
            </span>
            <button
              type="button"
              onClick={onExploreServices}
              className="text-white hover:text-[#F28C28] font-semibold underline decoration-white/30 hover:decoration-[#F28C28] underline-offset-4 transition-colors cursor-pointer"
            >
              Custom Website &amp; App Team
            </button>
          </div>
        </div>

        {/* Cinematic Dark-Framed Studio Showcase Visual */}
        <div className="mt-10 sm:mt-14 max-w-5xl mx-auto">
          <div className="relative rounded-2xl overflow-hidden border border-white/10 bg-[#151515] shadow-[0_30px_80px_-28px_rgba(0,0,0,0.9)]">
            <div className="aspect-[16/9] sm:aspect-[21/9] w-full overflow-hidden bg-[#151515] relative">
              {!imageFailed ? (
                <>
                  <img
                    src="/studio-assets/studio-hero.jpg"
                    alt="Shopcart Studio AI website and mobile app creation workspace"
                    referrerPolicy="no-referrer"
                    onError={() => setImageFailed(true)}
                    className="w-full h-full object-cover object-center opacity-85"
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0B0B0D] via-[#0B0B0D]/25 to-transparent"
                  />
                </>
              ) : (
                <div className="w-full h-full p-6 sm:p-10 flex flex-col justify-between bg-gradient-to-br from-[#151515] via-[#1B1B1D] to-[#0B0B0D]">
                  <div className="flex items-center justify-between border-b border-white/10 pb-4">
                    <span className="text-sm font-bold tracking-wider uppercase text-white">
                      Shopcart Studio
                    </span>
                    <span className="text-xs font-semibold text-[#F28C28]">Live Preview Ready</span>
                  </div>
                  <div className="grid grid-cols-3 gap-3 sm:gap-4 my-auto py-4">
                    <div className="h-20 sm:h-28 rounded-xl bg-[#0B0B0D] border border-white/10" />
                    <div className="h-20 sm:h-28 rounded-xl bg-[#0B0B0D] border border-[#F28C28]/40" />
                    <div className="h-20 sm:h-28 rounded-xl bg-[#0B0B0D] border border-white/10" />
                  </div>
                </div>
              )}

              {/* Subtle Editorial Bottom Caption Bar */}
              <div className="absolute inset-x-0 bottom-0 px-4 sm:px-6 py-3.5 sm:py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <span className="text-white/90 font-semibold">
                  AI Website Builder · Starter Templates · Production Engineering
                </span>
                <button
                  type="button"
                  onClick={onExploreTemplates}
                  className="inline-flex items-center gap-1.5 text-[#F28C28] hover:text-white font-bold transition-colors self-start sm:self-auto cursor-pointer"
                >
                  <span>View Featured Showcase</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
