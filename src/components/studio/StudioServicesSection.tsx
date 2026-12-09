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

  const renderServiceCard = (service: StudioService) => (
    <article
      key={service.id}
      className="group bg-[#FFFFFF] rounded-2xl border border-neutral-200 hover:border-[#F28C28] p-5 sm:p-6 flex flex-col justify-between transition-all duration-200 hover:shadow-md"
    >
      <div>
        <div className="flex items-center justify-between gap-2 mb-3">
          <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-neutral-500">
            {service.category === 'website' ? 'Website Development' : 'App Development'}
          </span>
          {service.isFeatured && (
            <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#F28C28]">
              Featured
            </span>
          )}
        </div>

        <h3 className="text-lg font-extrabold text-[#222222] tracking-tight group-hover:text-[#F28C28] transition-colors">
          {service.title}
        </h3>

        <p className="text-sm text-neutral-600 leading-relaxed mt-2">
          {service.shortDescription}
        </p>

        {service.deliverables.length > 0 && (
          <ul className="mt-4 pt-4 border-t border-neutral-100 space-y-2">
            {service.deliverables.slice(0, 4).map((item, idx) => (
              <li key={idx} className="flex items-start gap-2 text-xs text-neutral-700">
                <Check className="w-3.5 h-3.5 text-[#F28C28] shrink-0 mt-0.5" strokeWidth={2.5} />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="mt-6 pt-4 border-t border-neutral-100 flex items-center justify-between gap-2">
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
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-[#F5F5F7] hover:bg-neutral-200 text-[#222222] text-xs font-bold transition-colors whitespace-nowrap cursor-pointer min-h-[42px]"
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
    <section id="studio-services" className="bg-[#F5F5F7] py-14 sm:py-16 border-b border-neutral-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
        {/* Section Heading & Filter Tabs */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#F28C28]">
              Our Services
            </p>
            <h2
              className={`${
                compactHeader ? 'text-2xl sm:text-3xl' : 'text-3xl sm:text-4xl'
              } font-black tracking-tight text-[#222222]`}
            >
              Website &amp; App Development Built by Our Team
            </h2>
            <p className="text-sm sm:text-base text-neutral-600">
              Want a production website or custom application built for you? Choose any service
              below and tap Contact Us to start a direct WhatsApp conversation.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Filter development services"
            className="inline-flex items-center p-1 rounded-xl bg-[#FFFFFF] border border-neutral-200 self-start md:self-auto"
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
                    ? 'bg-[#222222] text-white'
                    : 'text-neutral-600 hover:text-[#222222]'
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
            <div className="flex items-center justify-between gap-3 border-b border-neutral-200 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#222222] text-[#F28C28] flex items-center justify-center shrink-0">
                  <Globe className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-lg sm:text-xl font-black text-[#222222]">
                    Website Development
                  </h3>
                  <p className="text-xs text-neutral-500">
                    Business, E-commerce, Portfolio, Personal, Landing Pages &amp; Agency Websites
                  </p>
                </div>
              </div>
              <span className="text-xs font-bold text-neutral-500 tabular-nums whitespace-nowrap">
                {websiteServices.length} Services
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {websiteServices.map(renderServiceCard)}
            </div>
          </div>
        )}

        {/* App Development Group */}
        {(activeFilter === 'all' || activeFilter === 'app') && appServices.length > 0 && (
          <div className="space-y-5">
            <div className="flex items-center justify-between gap-3 border-b border-neutral-200 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#222222] text-[#F28C28] flex items-center justify-center shrink-0">
                  <Smartphone className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-lg sm:text-xl font-black text-[#222222]">
                    App Development
                  </h3>
                  <p className="text-xs text-neutral-500">
                    Android, Web Apps, Business Management, Booking, Custom Customer Portals &amp;
                    AI-powered Applications
                  </p>
                </div>
              </div>
              <span className="text-xs font-bold text-neutral-500 tabular-nums whitespace-nowrap">
                {appServices.length} Services
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {appServices.map(renderServiceCard)}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
