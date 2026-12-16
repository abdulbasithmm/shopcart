import React, { useState } from 'react';
import {
  ArrowUpRight,
  Check,
  Globe,
  MessageCircle,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import type { StudioService } from '../../types';
import { buildStudioWhatsAppUrl, openWhatsAppUrl } from '../../utils/whatsapp';

interface StudioServicesSectionProps {
  services: StudioService[];
  compactHeader?: boolean;
  onSelectServiceForBrief?: (serviceTitle: string) => void;
}

export const StudioServicesSection: React.FC<StudioServicesSectionProps> = ({
  services,
  compactHeader = false,
  onSelectServiceForBrief,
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

  const renderServiceCard = (service: StudioService, idx: number) => (
    <article
      key={service.id}
      className="group bg-[#1B1B1D] rounded-2xl border border-white/10 hover:border-[#F28C28]/65 p-5 sm:p-6 flex flex-col justify-between transition-all duration-200 shadow-[0_14px_36px_-22px_rgba(0,0,0,0.85)]"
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
          className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#F28C28] hover:bg-[#D97716] text-white text-xs font-bold transition-colors whitespace-nowrap cursor-pointer min-h-[42px]"
        >
          <MessageCircle className="w-3.5 h-3.5 shrink-0" />
          <span>Contact Us</span>
          <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
        </button>

        {onSelectServiceForBrief && (
          <button
            type="button"
            onClick={() => onSelectServiceForBrief(service.title)}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-[#151515] hover:bg-[#242428] border border-white/10 text-white text-xs font-bold transition-colors whitespace-nowrap cursor-pointer min-h-[42px]"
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
    <section
      id="studio-services"
      className="bg-[#151515] py-16 sm:py-20 border-b border-white/[0.08]"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
        {/* Section Heading & Filter Tabs */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-5">
          <div className="space-y-2.5 max-w-2xl">
            <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-[#F28C28]">
              Our Services
            </p>
            <h2
              className={`${
                compactHeader ? 'text-2xl sm:text-3xl' : 'text-3xl sm:text-4xl'
              } font-black tracking-tight text-white`}
              style={{ textWrap: 'balance' }}
            >
              Website &amp; App Development Built by Our Team
            </h2>
            <p className="text-sm sm:text-base text-[#A6A6A6] leading-relaxed">
              Need a custom production website, online store, or mobile app built end to end?
              Select any capability below to start a direct WhatsApp consultation.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Filter development services"
            data-no-swipe="true"
            className="inline-flex items-center p-1 rounded-xl bg-[#0B0B0D] border border-white/10 self-start md:self-auto overflow-x-auto max-w-full no-scrollbar"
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
                className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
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

        {/* Website Development Group */}
        {(activeFilter === 'all' || activeFilter === 'website') && websiteServices.length > 0 && (
          <div className="space-y-5">
            <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-3.5">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#1B1B1D] border border-white/10 text-[#F28C28] flex items-center justify-center shrink-0">
                  <Globe className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-lg sm:text-xl font-black text-white">Website Development</h3>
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

        {/* App Development Group */}
        {(activeFilter === 'all' || activeFilter === 'app') && appServices.length > 0 && (
          <div className="space-y-5">
            <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-3.5">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#1B1B1D] border border-white/10 text-[#F28C28] flex items-center justify-center shrink-0">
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
    </section>
  );
};
