import React, { useState } from 'react';
import {
  ArrowUpRight,
  Check,
  Globe,
  Mail,
  MessageCircle,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import type { StudioBuilderProjectType, StudioService } from '../../types';
import {
  buildStudioWhatsAppUrl,
  openWhatsAppUrl,
  SHOPCART_WHATSAPP_BASE_URL,
} from '../../utils/whatsapp';
import { ParallaxPillarCard, SectionHeaderReveal } from '../common/ScrollAnimations';

interface StudioServicesSectionProps {
  services: StudioService[];
  compactHeader?: boolean;
  onSelectServiceForBrief?: (serviceTitle: string) => void;
  onLaunchBuilder?: (projectType: StudioBuilderProjectType, seedPrompt?: string) => void;
}

export const StudioServicesSection: React.FC<StudioServicesSectionProps> = ({
  services,
  compactHeader = false,
  onSelectServiceForBrief,
  onLaunchBuilder,
}) => {
  const [activeFilter, setActiveFilter] = useState<'all' | 'website' | 'app'>('all');

  const websiteServices = services.filter((s) => s.category === 'website');
  const appServices = services.filter((s) => s.category === 'app');

  const handleContactUs = (service: StudioService) => {
    const url = buildStudioWhatsAppUrl({
      serviceName: service.title,
      customMessage: service.whatsappMessage || undefined,
    });
    openWhatsAppUrl(url);
  };

  const scrollToElement = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // BEAT RECORDS Panel 3 ("ARTISTS" 3-Square Showcase) mapped to Shopcart Studio's 3 real build pillars
  const studioPillars = [
    {
      id: 'pillar-websites',
      kicker: 'Website Engineering',
      title: 'Business Websites',
      image: '/studio-assets/tpl-corporate.jpg',
      primaryLabel: 'Contact Us',
      onPrimary: () =>
        openWhatsAppUrl(
          buildStudioWhatsAppUrl({
            serviceName: 'Business Website Development',
          })
        ),
      secondaryLabel: 'AI Draft',
      onSecondary: () => onLaunchBuilder?.('website'),
    },
    {
      id: 'pillar-ai-builder',
      kicker: 'Instant AI Creation',
      title: 'AI Web & App Builder',
      image: '/studio-assets/studio-hero.jpg',
      primaryLabel: 'Create with AI',
      onPrimary: () => onLaunchBuilder?.('website'),
      secondaryLabel: 'App Mode',
      onSecondary: () => onLaunchBuilder?.('web_app'),
      isCenter: true,
    },
    {
      id: 'pillar-commerce-apps',
      kicker: 'Commerce & Mobile',
      title: 'E-commerce & Apps',
      image: '/studio-assets/tpl-ecommerce.jpg',
      primaryLabel: 'Contact Us',
      onPrimary: () =>
        openWhatsAppUrl(
          buildStudioWhatsAppUrl({
            serviceName: 'E-commerce Website & Mobile App Development',
          })
        ),
      secondaryLabel: 'App AI',
      onSecondary: () =>
        onLaunchBuilder?.(
          'android_app',
          'Build a modern mobile e-commerce and customer ordering app for my business.'
        ),
    },
  ];

  const renderServiceCard = (service: StudioService, idx: number) => (
    <article
      key={service.id}
      className="group bg-[#141416] border border-white/10 hover:border-[#F28C28]/65 p-5 sm:p-6 flex flex-col justify-between transition-all duration-200 shadow-[0_14px_36px_-22px_rgba(0,0,0,0.85)]"
    >
      <div>
        <div className="flex items-center justify-between gap-2 mb-3.5">
          <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#A6A6A6]">
            {service.category === 'website' ? 'Website Development' : 'App Development'}
          </span>
          <span className="text-[11px] font-bold uppercase tracking-[0.14em] tabular-nums text-[#F28C28]">
            {service.isFeatured ? 'Featured' : String(idx + 1).padStart(2, '0')}
          </span>
        </div>

        <h3 className="text-lg font-extrabold text-white tracking-tight group-hover:text-[#F28C28] transition-colors">
          {service.title}
        </h3>

        <p className="text-sm text-[#A6A6A6] leading-relaxed mt-2">
          {service.shortDescription}
        </p>

        {service.deliverables.length > 0 && (
          <ul className="mt-4 pt-4 border-t border-white/[0.08] space-y-2">
            {service.deliverables.slice(0, 4).map((item, itemIdx) => (
              <li key={itemIdx} className="flex items-start gap-2 text-xs text-white/85">
                <Check className="w-3.5 h-3.5 text-[#F28C28] shrink-0 mt-0.5" strokeWidth={2.5} />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="mt-6 pt-4 border-t border-white/[0.08] flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => handleContactUs(service)}
          className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#F28C28] hover:bg-[#D97716] text-white text-xs font-bold transition-colors whitespace-nowrap cursor-pointer min-h-[42px]"
        >
          <MessageCircle className="w-3.5 h-3.5 shrink-0" />
          <span>Contact Us</span>
          <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
        </button>

        {onSelectServiceForBrief && (
          <button
            type="button"
            onClick={() => onSelectServiceForBrief(service.title)}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 bg-[#0B0B0D] hover:bg-[#1E1E22] border border-white/10 text-white text-xs font-bold transition-colors whitespace-nowrap cursor-pointer min-h-[42px]"
            title="Start with Shopcart AI Builder"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#F28C28] shrink-0" />
            <span>AI Draft</span>
          </button>
        )}
      </div>
    </article>
  );

  return (
    <section id="studio-services" className="bg-[#060608] border-b border-white/[0.08]">
      {/* =====================================================================
          PANEL 3: EXACT BEAT RECORDS "ARTISTS" PANEL — 3-SQUARE STUDIO SERVICES
         ===================================================================== */}
      {!compactHeader && (
        <div className="relative min-h-[72vh] flex flex-col justify-between bg-[#060608] editorial-atmosphere border-b border-white/[0.08] overflow-hidden">
          {/* Panel Top Bar (Services active in Shopcart Orange) */}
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
              aria-label="Studio services panel nav"
              className="flex items-center gap-5 sm:gap-9 text-xs sm:text-[13px] font-medium"
            >
              <button
                type="button"
                onClick={() => scrollToElement('studio-templates')}
                className="text-white/80 hover:text-white transition-colors cursor-pointer"
              >
                Templates
              </button>
              <button
                type="button"
                onClick={() => scrollToElement('studio-services')}
                className="text-[#F28C28] font-semibold cursor-pointer"
              >
                Services
              </button>
              <button
                type="button"
                onClick={() => scrollToElement('studio-contact')}
                className="text-white/80 hover:text-white transition-colors cursor-pointer"
              >
                Contact
              </button>
            </nav>
          </div>

          <div className="relative z-10 w-full max-w-5xl mx-auto px-5 sm:px-8 py-12 sm:py-16 my-auto">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 md:gap-5 lg:gap-7 items-center">
              {studioPillars.map((pillar, idx) => (
                <ParallaxPillarCard
                  key={pillar.id}
                  offset={idx === 1 ? -16 : 16}
                  delay={idx * 0.08}
                >
                  <article
                    className={`group relative overflow-hidden bg-[#141416] border transition-all duration-300 ${
                      pillar.isCenter
                        ? 'border-[#F28C28]/50 md:scale-[1.08] md:z-10 shadow-[0_32px_80px_-24px_rgba(0,0,0,0.98)]'
                        : 'border-white/10 hover:border-[#F28C28]/55 md:scale-[0.90] md:opacity-90 md:hover:opacity-100 shadow-[0_20px_55px_-22px_rgba(0,0,0,0.92)]'
                    }`}
                  >
                  <div className="aspect-square w-full overflow-hidden bg-[#0B0B0D] relative">
                    <img
                      src={pillar.image}
                      alt={pillar.title}
                      referrerPolicy="no-referrer"
                      loading="lazy"
                      className="w-full h-full object-cover object-top transition-transform duration-500 group-hover:scale-[1.05]"
                    />
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#060608] via-[#060608]/55 to-transparent"
                    />

                    <div className="absolute inset-x-0 bottom-0 p-3.5 sm:p-4 space-y-2.5">
                      <div>
                        <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#F28C28]">
                          {pillar.kicker}
                        </p>
                        <h3 className="text-sm sm:text-base font-extrabold text-white mt-0.5 line-clamp-1">
                          {pillar.title}
                        </h3>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={pillar.onPrimary}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-2 bg-[#F28C28] hover:bg-[#D97716] text-white text-[11px] font-bold transition-colors cursor-pointer"
                        >
                          {pillar.isCenter ? (
                            <Sparkles className="w-3.5 h-3.5 shrink-0" />
                          ) : (
                            <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span className="truncate">{pillar.primaryLabel}</span>
                        </button>

                        {onLaunchBuilder && (
                          <button
                            type="button"
                            onClick={pillar.onSecondary}
                            className="px-2.5 py-2 bg-[#1B1B1D]/90 hover:bg-[#2A2A2E] border border-white/15 text-white text-[11px] font-bold transition-colors cursor-pointer shrink-0"
                          >
                            {pillar.secondaryLabel}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </article>
                </ParallaxPillarCard>
              ))}
            </div>

            <SectionHeaderReveal className="mt-10 sm:mt-14 max-w-xl mx-auto text-center space-y-4">
              <h2 className="text-3xl sm:text-4xl lg:text-[42px] font-black tracking-[0.06em] uppercase text-white">
                SERVICES
              </h2>
              <p className="text-xs sm:text-sm text-[#A6A6A6] leading-relaxed">
                From instant AI website and app generation to full custom engineering for business
                sites, online stores, and Android apps — Shopcart Studio builds end to end.
              </p>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => scrollToElement('studio-services-grid')}
                  className="inline-flex items-center justify-center gap-2 px-8 py-2.5 rounded-full bg-[#1B1B1D] hover:bg-[#F28C28] border border-white/15 hover:border-[#F28C28] text-white text-xs sm:text-sm font-semibold tracking-wide transition-colors cursor-pointer min-h-[42px]"
                >
                  <span>View Services</span>
                </button>
              </div>
            </SectionHeaderReveal>
          </div>

          <div className="h-6 sm:h-8" aria-hidden="true" />

          <button
            type="button"
            onClick={() => scrollToElement('studio-services-grid')}
            aria-label="Scroll to services list"
            className="hidden lg:flex flex-col items-center gap-2.5 absolute left-7 bottom-8 text-[10px] tracking-[0.22em] lowercase text-white/45 hover:text-[#F28C28] transition-colors cursor-pointer select-none"
          >
            <span className="h-6 w-px bg-white/25" />
            <span style={{ writingMode: 'vertical-rl' }} className="rotate-180">
              scroll
            </span>
            <span className="h-6 w-px bg-white/25" />
          </button>

          <div className="hidden lg:flex flex-col items-center gap-3.5 absolute right-7 bottom-8 text-white/55">
            <a
              href={SHOPCART_WHATSAPP_BASE_URL}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="WhatsApp Support"
              className="hover:text-[#F28C28] transition-colors"
            >
              <MessageCircle className="w-3.5 h-3.5" />
            </a>
            <a
              href="mailto:basithmm08@gmail.com"
              aria-label="Email Shopcart"
              className="hover:text-[#F28C28] transition-colors"
            >
              <Mail className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      )}

      {/* =====================================================================
          FULL FILTERABLE STUDIO SERVICES GRID (12 Real Services)
         ===================================================================== */}
      <div id="studio-services-grid" className="bg-[#0A0A0C] py-14 sm:py-18">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-5 pb-5 border-b border-white/10">
            <div className="space-y-2 max-w-2xl">
              <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-[#F28C28]">
                Our Capabilities
              </p>
              <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
                Website &amp; App Development Built by Our Team
              </h2>
            </div>

            <div
              role="tablist"
              aria-label="Filter development services"
              data-no-swipe="true"
              className="inline-flex items-center p-1 bg-[#141416] border border-white/10 self-start md:self-auto overflow-x-auto max-w-full no-scrollbar"
            >
              {(
                [
                  { id: 'all', label: 'All Services' },
                  { id: 'website', label: 'Website Development' },
                  { id: 'app', label: 'App Development' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={activeFilter === tab.id}
                  onClick={() => setActiveFilter(tab.id)}
                  className={`px-3.5 py-2 text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                    activeFilter === tab.id
                      ? 'bg-[#F28C28] text-white'
                      : 'text-[#A6A6A6] hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {(activeFilter === 'all' || activeFilter === 'website') && websiteServices.length > 0 && (
            <div className="space-y-5">
              <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-3.5">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-[#141416] border border-white/10 text-[#F28C28] flex items-center justify-center shrink-0">
                    <Globe className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-lg sm:text-xl font-black text-white">
                      Website Development
                    </h3>
                    <p className="text-xs text-[#A6A6A6]">
                      Business, E-commerce, Portfolio, Personal, Landing Pages &amp; Agency Websites
                    </p>
                  </div>
                </div>
                <span className="text-xs font-bold text-[#A6A6A6] tabular-nums whitespace-nowrap">
                  {websiteServices.length} Services
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-6">
                {websiteServices.map((svc, idx) => renderServiceCard(svc, idx))}
              </div>
            </div>
          )}

          {(activeFilter === 'all' || activeFilter === 'app') && appServices.length > 0 && (
            <div className="space-y-5">
              <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-3.5">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-[#141416] border border-white/10 text-[#F28C28] flex items-center justify-center shrink-0">
                    <Smartphone className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-lg sm:text-xl font-black text-white">App Development</h3>
                    <p className="text-xs text-[#A6A6A6]">
                      Android, Web Apps, Business Management, Booking, Custom Customer Portals &amp;
                      AI-powered Applications
                    </p>
                  </div>
                </div>
                <span className="text-xs font-bold text-[#A6A6A6] tabular-nums whitespace-nowrap">
                  {appServices.length} Services
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-6">
                {appServices.map((svc, idx) => renderServiceCard(svc, idx))}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
