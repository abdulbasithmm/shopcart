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

  const handleOpenWhatsApp = () => {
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
    <section id="studio-contact" className="bg-[#222222] text-white py-14 sm:py-16">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          {/* Left Copy */}
          <div className="lg:col-span-5 space-y-5">
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#F28C28]">
              Contact Shopcart Studio
            </p>
            <h2
              className="text-3xl sm:text-4xl font-black tracking-tight leading-tight text-white"
              style={{ textWrap: 'balance' }}
            >
              Have an idea? Let&apos;s build it together.
            </h2>
            <p className="text-sm sm:text-base text-neutral-300 leading-relaxed max-w-xl">
              Select the service you need and message our development team directly on WhatsApp.
              We&apos;ll reply with a clear scope, realistic timeline, and transparent quote.
            </p>

            <div className="rounded-2xl bg-[#2C2C2C] border border-white/10 p-4 space-y-2.5">
              <div className="flex items-center gap-2.5 text-sm text-neutral-200">
                <Phone className="w-4 h-4 text-[#F28C28] shrink-0" />
                <span className="text-neutral-400">WhatsApp:</span>
                <strong className="text-white tabular-nums">
                  {SHOPCART_WHATSAPP_NUMBER_DISPLAY}
                </strong>
              </div>
              <div className="flex items-center gap-2.5 text-sm">
                <ExternalLink className="w-4 h-4 text-[#F28C28] shrink-0" />
                <a
                  href={directWhatsAppLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#F28C28] hover:text-amber-300 font-semibold underline underline-offset-4 break-all"
                >
                  {directWhatsAppLink}
                </a>
              </div>
            </div>
          </div>

          {/* Right Service-Aware WhatsApp Composer */}
          <div className="lg:col-span-7 bg-[#2C2C2C] border border-white/10 rounded-2xl p-5 sm:p-6 space-y-5">
            <div className="space-y-2">
              <label
                htmlFor="studio-contact-service"
                className="block text-xs font-bold uppercase tracking-[0.12em] text-neutral-300"
              >
                1. Choose a Service
              </label>
              <select
                id="studio-contact-service"
                value={selectedService?.id || ''}
                onChange={(e) => setSelectedServiceId(e.target.value)}
                className="w-full px-4 py-3 rounded-xl bg-[#222222] border border-white/15 focus:border-[#F28C28] focus:outline-none text-sm font-semibold text-white cursor-pointer"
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
            </div>

            {/* Quick Service Chips */}
            <div className="flex flex-wrap gap-2">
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
                        : 'bg-[#222222] border-white/10 text-neutral-300 hover:border-[#F28C28]/70 hover:text-white'
                    }`}
                  >
                    {svc.title}
                  </button>
                );
              })}
            </div>

            <div className="space-y-2">
              <label
                htmlFor="studio-whatsapp-brief"
                className="block text-xs font-bold uppercase tracking-[0.12em] text-neutral-300"
              >
                2. Project Idea or Notes (Optional)
              </label>
              <textarea
                id="studio-whatsapp-brief"
                rows={3}
                value={projectBrief}
                onChange={(e) => setProjectBrief(e.target.value)}
                placeholder="Share your business type, key features, or target launch date..."
                className="w-full px-4 py-3 rounded-xl bg-[#222222] border border-white/15 focus:border-[#F28C28] focus:outline-none text-sm text-white placeholder:text-neutral-500 resize-none"
              />
            </div>

            <div className="space-y-2">
              <button
                type="button"
                onClick={handleOpenWhatsApp}
                className="w-full py-3.5 px-6 rounded-xl bg-[#F28C28] hover:bg-[#D97716] text-white text-sm font-extrabold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer min-h-[48px]"
              >
                <MessageCircle className="w-4 h-4 shrink-0" />
                <span>Chat on WhatsApp — {selectedService?.title || 'Shopcart Studio'}</span>
                <ArrowUpRight className="w-4 h-4 shrink-0" />
              </button>
              <p className="text-[11px] text-neutral-400 text-center">
                Opens WhatsApp ({SHOPCART_WHATSAPP_NUMBER_DISPLAY}) with a prefilled inquiry for{' '}
                <span className="text-neutral-200 font-semibold">{selectedService?.title}</span>.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
