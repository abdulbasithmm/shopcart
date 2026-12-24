import React from 'react';
import { ArrowRight, Layers, Mail, MessageCircle, Sparkles } from 'lucide-react';
import { SHOPCART_WHATSAPP_BASE_URL } from '../../utils/whatsapp';
import {
  AmbientEditorialGlow,
  HeroEntrance,
  HeroScrollParallax,
} from '../common/ScrollAnimations';

interface StudioHeroProps {
  onCreateWithAi: () => void;
  onExploreTemplates: () => void;
  onExploreServices: () => void;
  onJumpContact?: () => void;
}

export const StudioHero: React.FC<StudioHeroProps> = ({
  onCreateWithAi,
  onExploreTemplates,
  onExploreServices,
  onJumpContact,
}) => {
  const scrollToContact = () => {
    if (onJumpContact) {
      onJumpContact();
      return;
    }
    const el = document.getElementById('studio-contact');
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <section className="relative min-h-[72vh] sm:min-h-[78vh] flex flex-col justify-between bg-[#060608] editorial-atmosphere border-b border-white/[0.08] overflow-hidden">
      <AmbientEditorialGlow className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[560px] h-[360px] rounded-full bg-[#F28C28]/[0.075] blur-[110px]" />
      {/* BEAT RECORDS Internal Editorial Top Bar */}
      <div className="w-full max-w-6xl mx-auto px-5 sm:px-8 pt-6 sm:pt-8 flex items-center justify-between">
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          className="flex flex-col text-left leading-[0.88] font-black text-[13px] tracking-[0.14em] text-white hover:text-[#F28C28] transition-colors cursor-pointer select-none"
          aria-label="Shopcart Studio top"
        >
          <span>SC</span>
          <span className="text-[#F28C28]">ST</span>
        </button>

        <nav
          aria-label="Studio sections"
          className="flex items-center gap-5 sm:gap-9 text-xs sm:text-[13px] font-medium"
        >
          <button
            type="button"
            onClick={onExploreTemplates}
            className="text-white/80 hover:text-[#F28C28] transition-colors cursor-pointer"
          >
            Templates
          </button>
          <button
            type="button"
            onClick={onExploreServices}
            className="text-white/80 hover:text-[#F28C28] transition-colors cursor-pointer"
          >
            Services
          </button>
          <button
            type="button"
            onClick={scrollToContact}
            className="text-white/80 hover:text-[#F28C28] transition-colors cursor-pointer"
          >
            Contact
          </button>
        </nav>
      </div>

      {/* Centered BEAT RECORDS Hero Poster Typography */}
      <HeroScrollParallax className="relative z-10 max-w-4xl mx-auto px-5 sm:px-8 py-16 sm:py-20 text-center space-y-6 my-auto">
        <div className="space-y-6">
        <HeroEntrance delay={0.04}>
          <div className="flex flex-col items-center leading-none select-none">
            <h1 className="text-5xl sm:text-7xl lg:text-[92px] font-black tracking-[-0.04em] text-white uppercase">
              SHOPCART
            </h1>
            <span className="text-2xl sm:text-4xl lg:text-[46px] font-light tracking-[0.36em] text-white/90 uppercase mt-2 pl-[0.36em]">
              STUDIO
            </span>
          </div>
        </HeroEntrance>

        <HeroEntrance delay={0.14}>
          <p className="text-xs sm:text-sm lg:text-base text-[#A6A6A6] tracking-wide max-w-xl mx-auto">
            Turn Your Ideas Into Digital Reality — AI Website Builder, Starter Templates &amp; Custom
            Apps
          </p>
        </HeroEntrance>

        {/* Focused Primary & Secondary Actions */}
        <HeroEntrance delay={0.24}>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 pt-3 max-w-md sm:max-w-none mx-auto">
            <button
              type="button"
              onClick={onCreateWithAi}
              className="inline-flex items-center justify-center gap-2 px-7 py-3 bg-[#F28C28] hover:bg-[#D97716] text-white text-xs sm:text-sm font-bold tracking-wide transition-colors whitespace-nowrap cursor-pointer min-h-[44px]"
            >
              <Sparkles className="w-4 h-4 shrink-0" />
              <span>Create with AI</span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </button>

            <button
              type="button"
              onClick={onExploreTemplates}
              className="inline-flex items-center justify-center gap-2 px-6 py-3 bg-[#141416] hover:bg-[#1E1E22] text-white border border-white/15 hover:border-[#F28C28] text-xs sm:text-sm font-bold tracking-wide transition-colors whitespace-nowrap cursor-pointer min-h-[44px]"
            >
              <Layers className="w-4 h-4 text-[#F28C28] shrink-0" />
              <span>Explore Templates</span>
            </button>
          </div>
        </HeroEntrance>
        </div>
      </HeroScrollParallax>

      <div className="h-8 sm:h-10" aria-hidden="true" />

      {/* Left Vertical Scroll Cue */}
      <button
        type="button"
        onClick={onExploreTemplates}
        aria-label="Scroll to templates"
        className="hidden lg:flex flex-col items-center gap-2.5 absolute left-7 bottom-8 text-[10px] tracking-[0.22em] lowercase text-white/45 hover:text-[#F28C28] transition-colors cursor-pointer select-none"
      >
        <span className="h-6 w-px bg-white/25" />
        <span style={{ writingMode: 'vertical-rl' }} className="rotate-180">
          scroll
        </span>
        <span className="h-6 w-px bg-white/25" />
      </button>

      {/* Right Subtle Quick Action Icons */}
      <div className="hidden lg:flex flex-col items-center gap-3.5 absolute right-7 bottom-8 text-white/55">
        <a
          href={SHOPCART_WHATSAPP_BASE_URL}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="WhatsApp Shopcart Studio"
          className="hover:text-[#F28C28] transition-colors"
        >
          <MessageCircle className="w-3.5 h-3.5" />
        </a>
        <button
          type="button"
          onClick={onCreateWithAi}
          aria-label="Open AI Website Builder"
          className="hover:text-[#F28C28] transition-colors cursor-pointer"
        >
          <Sparkles className="w-3.5 h-3.5" />
        </button>
        <a
          href="mailto:basithmm08@gmail.com"
          aria-label="Email Shopcart Studio"
          className="hover:text-[#F28C28] transition-colors"
        >
          <Mail className="w-3.5 h-3.5" />
        </a>
      </div>
    </section>
  );
};
