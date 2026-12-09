import React from 'react';
import { ArrowRight, Code2, Cpu, Smartphone, Sparkles } from 'lucide-react';
import studioHeroImg from '../../assets/images/studio_hero_workspace_1796820961217.jpg';

interface StudioHeroProps {
  onExploreServices: () => void;
  onStartAiBuilder: () => void;
}

export const StudioHero: React.FC<StudioHeroProps> = ({
  onExploreServices,
  onStartAiBuilder,
}) => {
  return (
    <section className="relative bg-[#FFFFFF] border-b border-neutral-200 overflow-hidden">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 lg:py-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          {/* Left Copy Column */}
          <div className="lg:col-span-6 space-y-6">
            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.16em] text-[#F28C28]">
              <span>Shopcart Studio</span>
              <span className="text-neutral-300">·</span>
              <span className="text-neutral-500">Web · Apps · AI Creation</span>
            </div>

            <div className="space-y-4">
              <h1
                className="text-4xl sm:text-5xl lg:text-[56px] font-black tracking-tight text-[#222222] leading-[1.06]"
                style={{ textWrap: 'balance' }}
              >
                Build Your Digital Future.
              </h1>
              <p className="text-base sm:text-lg text-neutral-600 leading-relaxed max-w-xl">
                Websites, Apps and AI-powered creations — made simple.
              </p>
            </div>

            {/* Three Core Capability Highlights */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              <div className="p-3.5 rounded-xl bg-[#F5F5F7] border border-neutral-200/80">
                <Code2 className="w-4 h-4 text-[#F28C28] mb-2" strokeWidth={2.2} />
                <p className="text-xs font-bold text-[#222222] leading-snug">
                  Build Websites with AI
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-[#F5F5F7] border border-neutral-200/80">
                <Smartphone className="w-4 h-4 text-[#F28C28] mb-2" strokeWidth={2.2} />
                <p className="text-xs font-bold text-[#222222] leading-snug">
                  Create Apps with AI
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-[#F5F5F7] border border-neutral-200/80">
                <Cpu className="w-4 h-4 text-[#F28C28] mb-2" strokeWidth={2.2} />
                <p className="text-xs font-bold text-[#222222] leading-snug">
                  Built by Our Team
                </p>
              </div>
            </div>

            <p className="text-xs sm:text-sm text-neutral-500 leading-relaxed">
              Generate structured website and app prompts with our AI Creation Studio, explore
              curated templates, or get professional websites and apps built directly by the
              Shopcart Studio team.
            </p>

            {/* Primary CTAs */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1">
              <button
                type="button"
                onClick={onExploreServices}
                className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-[#222222] hover:bg-[#111111] text-white text-sm font-bold transition-colors whitespace-nowrap cursor-pointer min-h-[46px]"
              >
                <span>Explore Services</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>

              <button
                type="button"
                onClick={onStartAiBuilder}
                className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-[#F28C28] hover:bg-[#D97716] text-white text-sm font-bold transition-colors whitespace-nowrap cursor-pointer min-h-[46px]"
              >
                <Sparkles className="w-4 h-4 shrink-0" />
                <span>Start Creating with AI</span>
              </button>
            </div>
          </div>

          {/* Right Architectural Visual */}
          <div className="lg:col-span-6">
            <div className="relative rounded-2xl overflow-hidden bg-[#F5F5F7] border border-neutral-200 shadow-sm aspect-[16/10]">
              <img
                src={studioHeroImg}
                alt="Shopcart Studio digital workspace for website, app, and AI product creation"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#222222]/85 via-[#222222]/35 to-transparent p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2 text-white">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#F28C28]">
                      Design · Engineering · AI Prompts
                    </p>
                    <p className="text-sm sm:text-base font-bold mt-0.5">
                      From first concept to launch-ready build specification
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
