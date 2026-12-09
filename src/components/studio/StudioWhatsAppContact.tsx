import React, { useState } from 'react';
import { ArrowUpRight, MessageCircle, Phone } from 'lucide-react';
import type { StudioProjectType } from '../../types';
import { STUDIO_PROJECT_TYPES } from '../../data/studioDefaults';
import {
  buildStudioWhatsAppUrl,
  openWhatsAppUrl,
  SHOPCART_WHATSAPP_NUMBER_DISPLAY,
} from '../../utils/whatsapp';

export const StudioWhatsAppContact: React.FC = () => {
  const [selectedProjectType, setSelectedProjectType] =
    useState<StudioProjectType>('Website Development');
  const [projectBrief, setProjectBrief] = useState('');

  const handleOpenWhatsApp = () => {
    const url = buildStudioWhatsAppUrl({
      projectType: selectedProjectType,
      projectIdea: projectBrief.trim() || undefined,
    });
    openWhatsAppUrl(url);
  };

  return (
    <section id="studio-contact" className="bg-[#222222] text-white py-14 sm:py-16">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          {/* Left Copy */}
          <div className="lg:col-span-6 space-y-4">
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#F28C28]">
              Shopcart Studio Development Team
            </p>
            <h2
              className="text-3xl sm:text-4xl font-black tracking-tight leading-tight text-white"
              style={{ textWrap: 'balance' }}
            >
              Need a Website or App Built for You?
            </h2>
            <p className="text-base sm:text-lg text-neutral-300">
              Let&apos;s turn your idea into reality.
            </p>
            <p className="text-sm text-neutral-400 leading-relaxed max-w-xl">
              Select your project type and message our development team directly on WhatsApp. We
              review your requirements and share an honest scope, timeline, and custom pricing.
            </p>

            <div className="pt-2 flex items-center gap-2.5 text-sm text-neutral-300">
              <Phone className="w-4 h-4 text-[#F28C28] shrink-0" />
              <span>WhatsApp Business:</span>
              <strong className="text-white tabular-nums">
                {SHOPCART_WHATSAPP_NUMBER_DISPLAY}
              </strong>
            </div>
          </div>

          {/* Right Interactive Project Type Selector */}
          <div className="lg:col-span-6 bg-[#2C2C2C] border border-white/10 rounded-2xl p-5 sm:p-6 space-y-5">
            <div className="space-y-2.5">
              <label className="block text-xs font-bold uppercase tracking-[0.12em] text-neutral-300">
                1. Choose Project Type
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {STUDIO_PROJECT_TYPES.map((type) => {
                  const active = selectedProjectType === type;
                  return (
                    <button
                      key={type}
                      type="button"
                      onClick={() => setSelectedProjectType(type)}
                      className={`px-4 py-3 rounded-xl text-left text-xs sm:text-sm font-bold border transition-all cursor-pointer ${
                        active
                          ? 'bg-[#F28C28] border-[#F28C28] text-white'
                          : 'bg-[#222222] border-white/10 text-neutral-200 hover:border-[#F28C28]/70'
                      }`}
                    >
                      {type}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <label
                htmlFor="studio-whatsapp-brief"
                className="block text-xs font-bold uppercase tracking-[0.12em] text-neutral-300"
              >
                2. Brief Note (Optional)
              </label>
              <textarea
                id="studio-whatsapp-brief"
                rows={2}
                value={projectBrief}
                onChange={(e) => setProjectBrief(e.target.value)}
                placeholder="Tell us briefly what you want to build, key features, or your timeline..."
                className="w-full px-4 py-3 rounded-xl bg-[#222222] border border-white/10 focus:border-[#F28C28] focus:outline-none text-sm text-white placeholder:text-neutral-500 resize-none"
              />
            </div>

            <button
              type="button"
              onClick={handleOpenWhatsApp}
              className="w-full py-3.5 px-6 rounded-xl bg-[#F28C28] hover:bg-[#D97716] text-white text-sm font-extrabold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer min-h-[48px]"
            >
              <MessageCircle className="w-4 h-4 shrink-0" />
              <span>Contact Shopcart Studio on WhatsApp</span>
              <ArrowUpRight className="w-4 h-4 shrink-0" />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
