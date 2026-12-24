import React, { useMemo, useState } from 'react';
import { Mail, MessageCircle } from 'lucide-react';
import type { StudioService } from '../../types';
import { DEFAULT_STUDIO_SERVICES } from '../../data/studioDefaults';
import {
  buildStudioWhatsAppUrl,
  openWhatsAppUrl,
  SHOPCART_WHATSAPP_BASE_URL,
  SHOPCART_WHATSAPP_NUMBER_DISPLAY,
} from '../../utils/whatsapp';
import { FocusSettlePanel } from '../common/ScrollAnimations';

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

  const [selectedServiceId, setSelectedServiceId] = useState<string>(
    serviceOptions[0]?.id || DEFAULT_STUDIO_SERVICES[0].id
  );
  const [projectBrief, setProjectBrief] = useState('');

  const selectedService = useMemo(
    () => serviceOptions.find((s) => s.id === selectedServiceId) || serviceOptions[0],
    [serviceOptions, selectedServiceId]
  );

  const scrollToElement = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleOpenWhatsApp = (e: React.FormEvent) => {
    e.preventDefault();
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
      className="relative min-h-[72vh] flex flex-col justify-between bg-[#060608] editorial-contact-atmosphere text-white overflow-hidden"
    >
      {/* Panel Top Bar (Contact active in Shopcart Orange) */}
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
          aria-label="Studio contact panel nav"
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
            className="text-white/80 hover:text-white transition-colors cursor-pointer"
          >
            Services
          </button>
          <button
            type="button"
            onClick={() => scrollToElement('studio-contact')}
            className="text-[#F28C28] font-semibold cursor-pointer"
          >
            Contact
          </button>
        </nav>
      </div>

      {/* Exact BEAT RECORDS "BEAT ME" + "CONTACT" Center Column */}
      <FocusSettlePanel className="relative z-10 max-w-2xl mx-auto px-5 sm:px-8 py-14 sm:py-20 text-center my-auto space-y-8">
        <div className="space-y-4">
          <h2 className="text-2xl sm:text-3xl font-extrabold tracking-[0.12em] uppercase text-white">
            SHOPCART STUDIO
          </h2>
          <p className="text-xs sm:text-sm text-[#A6A6A6] leading-relaxed">
            Shopcart Studio combines our interactive AI Website &amp; App Builder with dedicated
            engineering for custom business websites, high-converting e-commerce storefronts, and
            Android mobile applications.
          </p>
          <p className="text-xs sm:text-sm text-[#A6A6A6] leading-relaxed">
            Choose a service below and share your project note or email — clicking Connect opens a
            direct prefilled WhatsApp consultation with our team.
          </p>
        </div>

        {/* CONTACT Form matching BEAT RECORDS inline input + Connect button */}
        <form onSubmit={handleOpenWhatsApp} className="space-y-4 pt-2 max-w-md mx-auto">
          <h3 className="text-sm sm:text-base font-bold tracking-[0.18em] uppercase text-white">
            CONTACT
          </h3>

          {/* Compact Service Selector */}
          <select
            id="studio-contact-service"
            aria-label="Select Studio service"
            value={selectedService?.id || ''}
            onChange={(e) => setSelectedServiceId(e.target.value)}
            className="w-full px-4 py-2.5 bg-[#0E0E11] border border-white/15 focus:border-[#F28C28] focus:outline-none text-xs sm:text-sm text-white/90 cursor-pointer"
          >
            {serviceOptions.map((svc) => (
              <option key={svc.id} value={svc.id} className="bg-[#0B0B0D] text-white">
                {svc.title}
              </option>
            ))}
          </select>

          {/* Exact BEAT RECORDS inline input beside Connect button */}
          <div className="flex flex-col sm:flex-row items-stretch justify-center gap-3">
            <input
              type="text"
              value={projectBrief}
              onChange={(e) => setProjectBrief(e.target.value)}
              placeholder="Enter your email or project note..."
              aria-label="Enter your email or project note"
              className="flex-1 px-4 py-2.5 bg-transparent border border-white/20 focus:border-[#F28C28] focus:outline-none text-xs sm:text-sm text-white placeholder:text-[#A6A6A6]/65 transition-colors"
            />
            <button
              type="submit"
              className="px-7 py-2.5 bg-[#F28C28]/15 hover:bg-[#F28C28] border border-[#F28C28] text-white text-xs sm:text-sm font-semibold tracking-wide transition-colors cursor-pointer shrink-0"
            >
              Connect
            </button>
          </div>
        </form>

        {/* Exact BEAT RECORDS Centered Vertical Contact Details Stack */}
        <div className="pt-4 space-y-5 text-center">
          <div>
            <p className="text-xs font-semibold text-white/90 tracking-wide">WhatsApp</p>
            <p className="text-xs text-[#A6A6A6] mt-0.5 tabular-nums">
              {SHOPCART_WHATSAPP_NUMBER_DISPLAY}
            </p>
          </div>
          <div>
            <p className="text-xs font-semibold text-white/90 tracking-wide">Direct Link</p>
            <a
              href={SHOPCART_WHATSAPP_BASE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs text-[#F28C28] hover:text-white transition-colors mt-0.5 inline-block"
            >
              wa.me/918547515968
            </a>
          </div>
          <div>
            <p className="text-xs font-semibold text-white/90 tracking-wide">Email</p>
            <a
              href="mailto:basithmm08@gmail.com"
              className="text-xs text-[#A6A6A6] hover:text-[#F28C28] transition-colors mt-0.5 inline-block"
            >
              basithmm08@gmail.com
            </a>
          </div>
        </div>
      </FocusSettlePanel>

      <div className="h-6 sm:h-8" aria-hidden="true" />

      <button
        type="button"
        onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
        aria-label="Scroll back to top"
        className="hidden lg:flex flex-col items-center gap-2.5 absolute left-7 bottom-8 text-[10px] tracking-[0.22em] lowercase text-white/45 hover:text-[#F28C28] transition-colors cursor-pointer select-none"
      >
        <span className="h-6 w-px bg-white/25" />
        <span style={{ writingMode: 'vertical-rl' }} className="rotate-180">
          top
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
    </section>
  );
};
