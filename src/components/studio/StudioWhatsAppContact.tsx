import React, { useMemo, useState } from 'react';
import { ArrowUpRight, ExternalLink, MessageCircle, Phone } from 'lucide-react';
import type { StudioService } from '../../types';
import { DEFAULT_STUDIO_SERVICES } from '../../data/studioDefaults';
import {
  buildStudioWhatsAppUrl,
  openWhatsAppUrl,
  SHOPCART_WHATSAPP_BASE_URL,
  SHOPCART_WHATSAPP_NUMBER_DISPLAY,
} from '../../utils/whatsapp';

interface StudioWhatsAppContactProps {
  services?: StudioService[];
}

export const StudioWhatsAppContact: React.FC<StudioWhatsAppContactProps> = ({ services }) => {
  const serviceOptions = useMemo(() => {
    const active = (services && services.length > 0 ? services : DEFAULT_STUDIO_SERVICES).filter(
      (s) => s.isActive !== false
    );
    return active.length > 0 ? active : DEFAULT_STUDIO_SERVICES;
  }, [services]);

  const websiteOptions = useMemo(
    () => serviceOptions.filter((s) => s.category === 'website'),
    [serviceOptions]
  );
  const appOptions = useMemo(
    () => serviceOptions.filter((s) => s.category === 'app'),
    [serviceOptions]
  );

  const [selectedServiceId, setSelectedServiceId] = useState<string>(
    serviceOptions[0]?.id || DEFAULT_STUDIO_SERVICES[0].id
  );
  const [projectBrief, setProjectBrief] = useState('');

  const selectedService = useMemo(
    () => serviceOptions.find((s) => s.id === selectedServiceId) || serviceOptions[0],
    [serviceOptions, selectedServiceId]
  );

  const directWhatsAppLink = SHOPCART_WHATSAPP_BASE_URL;

  const handleOpenWhatsApp = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const baseMessage =
      selectedService?.whatsappMessage ||
      `Hello Shopcart Studio, I would like to discuss ${selectedService?.title || 'a custom project'}.`;
    const finalMessage = projectBrief.trim()
      ? `${baseMessage}\n\nProject details: ${projectBrief.trim()}`
      : baseMessage;

    const url = buildStudioWhatsAppUrl({
      serviceName: selectedService?.title,
      customMessage: finalMessage,
    });
    openWhatsAppUrl(url);
  };

  return (
    <section
      id="studio-contact"
      className="relative bg-[#0B0B0D] editorial-contact-atmosphere text-white py-16 sm:py-24 border-t border-white/[0.08]"
    >
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Centered BEAT RECORDS–inspired Editorial Intro */}
        <div className="text-center max-w-2xl mx-auto space-y-4">
          <p className="text-[11px] font-bold uppercase tracking-[0.26em] text-[#F28C28]">
            Contact Shopcart Studio
          </p>
          <h2
            className="text-3xl sm:text-4xl lg:text-[42px] font-black tracking-[0.04em] uppercase text-white"
            style={{ textWrap: 'balance' }}
          >
            Start Your Project
          </h2>
          <p className="text-sm sm:text-base text-[#A6A6A6] leading-relaxed">
            Whether you need a custom business website, an e-commerce storefront, or a dedicated
            web or Android app, share your goals below and connect directly with our team on
            WhatsApp.
          </p>
        </div>

        {/* Sleek Dark Editorial Contact Panel */}
        <form
          onSubmit={handleOpenWhatsApp}
          className="mt-10 bg-[#151515] border border-white/10 rounded-2xl p-5 sm:p-8 space-y-6 shadow-[0_24px_60px_-28px_rgba(0,0,0,0.9)]"
        >
          <div className="text-center pb-2 border-b border-white/[0.08]">
            <h3 className="text-xs font-bold uppercase tracking-[0.24em] text-white">Contact</h3>
          </div>

          <div className="space-y-3">
            <label
              htmlFor="studio-contact-service"
              className="block text-[11px] font-bold uppercase tracking-[0.16em] text-[#A6A6A6]"
            >
              1. Select Service
            </label>
            <select
              id="studio-contact-service"
              value={selectedService?.id || ''}
              onChange={(e) => setSelectedServiceId(e.target.value)}
              className="w-full px-4 py-3 rounded-xl bg-[#0B0B0D] border border-white/15 focus:border-[#F28C28] focus:outline-none text-sm font-semibold text-white cursor-pointer"
            >
              {websiteOptions.length > 0 && (
                <optgroup label="Website Development">
                  {websiteOptions.map((svc) => (
                    <option key={svc.id} value={svc.id}>
                      {svc.title}
                    </option>
                  ))}
                </optgroup>
              )}
              {appOptions.length > 0 && (
                <optgroup label="App Development">
                  {appOptions.map((svc) => (
                    <option key={svc.id} value={svc.id}>
                      {svc.title}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>

            {/* Quick Service Selector Buttons */}
            <div className="flex flex-wrap gap-2 pt-1">
              {serviceOptions.slice(0, 6).map((svc) => {
                const active = selectedService?.id === svc.id;
                return (
                  <button
                    key={svc.id}
                    type="button"
                    onClick={() => setSelectedServiceId(svc.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#F28C28] border-[#F28C28] text-white'
                        : 'bg-[#1B1B1D] border-white/10 text-[#A6A6A6] hover:border-[#F28C28]/60 hover:text-white'
                    }`}
                  >
                    {svc.title}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <label
              htmlFor="studio-whatsapp-brief"
              className="block text-[11px] font-bold uppercase tracking-[0.16em] text-[#A6A6A6]"
            >
              2. Project Idea or Notes (Optional)
            </label>
            <textarea
              id="studio-whatsapp-brief"
              rows={3}
              value={projectBrief}
              onChange={(e) => setProjectBrief(e.target.value)}
              placeholder="Share your business type, key features, or target launch date..."
              className="w-full px-4 py-3 rounded-xl bg-[#0B0B0D] border border-white/15 focus:border-[#F28C28] focus:outline-none text-sm text-white placeholder:text-[#A6A6A6]/60 resize-none"
            />
          </div>

          <div className="space-y-2.5">
            <button
              type="submit"
              className="w-full py-3.5 px-6 rounded-xl bg-[#F28C28] hover:bg-[#D97716] text-white text-sm font-extrabold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer min-h-[48px]"
            >
              <MessageCircle className="w-4 h-4 shrink-0" />
              <span>Contact Us on WhatsApp — {selectedService?.title || 'Shopcart Studio'}</span>
              <ArrowUpRight className="w-4 h-4 shrink-0" />
            </button>
            <p className="text-[11px] text-[#A6A6A6] text-center">
              Opens WhatsApp ({SHOPCART_WHATSAPP_NUMBER_DISPLAY}) with a prefilled inquiry for{' '}
              <span className="text-white font-semibold">{selectedService?.title}</span>.
            </p>
          </div>
        </form>

        {/* Clean Centered Contact Metadata Stack (BEAT RECORDS Footer Contact Rhythm) */}
        <div className="mt-10 pt-8 border-t border-white/[0.08] grid grid-cols-1 sm:grid-cols-3 gap-6 text-center">
          <div className="space-y-1">
            <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#A6A6A6]">
              WhatsApp Support
            </p>
            <p className="text-sm font-bold text-white tabular-nums inline-flex items-center justify-center gap-1.5">
              <Phone className="w-3.5 h-3.5 text-[#F28C28]" />
              <span>{SHOPCART_WHATSAPP_NUMBER_DISPLAY}</span>
            </p>
          </div>

          <div className="space-y-1">
            <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#A6A6A6]">
              Direct Link
            </p>
            <a
              href={directWhatsAppLink}
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm font-bold text-[#F28C28] hover:text-white underline underline-offset-4 inline-flex items-center justify-center gap-1 transition-colors break-all"
            >
              <span>wa.me/918547515968</span>
              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
            </a>
          </div>

          <div className="space-y-1">
            <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#A6A6A6]">
              Capabilities
            </p>
            <p className="text-sm text-white/90">Websites · E-commerce · Apps</p>
          </div>
        </div>
      </div>
    </section>
  );
};
