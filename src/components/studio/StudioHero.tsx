import React, { useState } from 'react';
import { ArrowRight, Layers, Sparkles } from 'lucide-react';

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
    <section className="bg-[#FFFFFF] border-b border-neutral-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 lg:py-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
          {/* Left Editorial Copy Column */}
          <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
            <div className="flex items-center gap-2 text-xs font-semibold text-neutral-500">
              <span className="text-[#F28C28] font-bold">Shopcart Studio</span>
              <span aria-hidden="true">·</span>
              <span>AI Website &amp; App Creation Platform</span>
            </div>

            <h1
              className="text-4xl sm:text-5xl lg:text-[56px] font-black tracking-tight leading-[1.06] text-[#222222]"
              style={{ textWrap: 'balance' }}
            >
              Turn Your Ideas Into Digital Reality.
            </h1>

            <p className="text-base sm:text-lg text-neutral-600 leading-relaxed max-w-xl">
              Create websites and apps with AI, explore ready-made templates, or let our team build
              it for you.
            </p>

            {/* Primary & Secondary Actions */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-3 pt-1">
              <button
                type="button"
                onClick={onCreateWithAi}
                className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-[#F28C28] hover:bg-[#D97716] text-white text-sm font-bold transition-colors whitespace-nowrap cursor-pointer min-h-[48px]"
              >
                <Sparkles className="w-4 h-4 shrink-0" />
                <span>Create with AI</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>

              <button
                type="button"
                onClick={onExploreTemplates}
                className="inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl bg-[#FFFFFF] hover:bg-[#F7F7F8] text-[#222222] border border-neutral-300 text-sm font-bold transition-colors whitespace-nowrap cursor-pointer min-h-[48px]"
              >
                <Layers className="w-4 h-4 text-[#F28C28] shrink-0" />
                <span>Explore Templates</span>
              </button>
            </div>

            {/* Quiet Unboxed Capabilities Strip */}
            <div className="pt-4 border-t border-neutral-200 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-neutral-500">
              <span>Live Sandboxed Preview</span>
              <span aria-hidden="true">·</span>
              <span>Responsive Code Export</span>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={onExploreServices}
                className="text-[#222222] hover:text-[#F28C28] font-semibold underline underline-offset-4 transition-colors cursor-pointer"
              >
                Custom Website &amp; App Team
              </button>
            </div>
          </div>

          {/* Right High-Fidelity Visual Frame */}
          <div className="lg:col-span-6 flex">
            <div className="w-full rounded-2xl overflow-hidden border border-neutral-200 bg-[#F7F7F8] min-h-[260px] sm:min-h-[340px] lg:min-h-full relative">
              {!imageFailed ? (
                <img
                  src="/studio-assets/studio-hero.jpg"
                  alt="Shopcart Studio AI website and mobile app creation workspace"
                  referrerPolicy="no-referrer"
                  onError={() => setImageFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full min-h-[280px] p-8 flex flex-col justify-between bg-gradient-to-br from-[#FFFFFF] via-[#F7F7F8] to-[#FFF3E6]">
                  <div className="flex items-center justify-between border-b border-neutral-200 pb-4">
                    <span className="text-sm font-bold text-[#222222]">Shopcart Studio</span>
                    <span className="text-xs font-semibold text-[#F28C28]">Live Preview Ready</span>
                  </div>
                  <div className="space-y-2 py-6">
                    <div className="h-3 w-2/3 rounded bg-[#222222]" />
                    <div className="h-2.5 w-1/2 rounded bg-neutral-300" />
                    <div className="grid grid-cols-3 gap-3 pt-4">
                      <div className="h-20 rounded-xl bg-white border border-neutral-200" />
                      <div className="h-20 rounded-xl bg-white border border-neutral-200" />
                      <div className="h-20 rounded-xl bg-[#F28C28]/15 border border-[#F28C28]/30" />
                    </div>
                  </div>
                  <div className="text-xs text-neutral-500">
                    Idea to generated code, isolated preview, and exportable source files.
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
