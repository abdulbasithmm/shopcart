import React from 'react';
import { ArrowRight, Globe, Layers, Smartphone, Sparkles } from 'lucide-react';
import type { StudioBuilderProjectType } from '../../types';

interface StudioCreateWithAiCtaProps {
  onLaunchBuilder: (projectType: StudioBuilderProjectType, seedPrompt?: string) => void;
}

const BUILD_MODES: Array<{
  id: StudioBuilderProjectType;
  step: string;
  title: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'website',
    step: '01',
    title: 'Create a Website',
    description:
      'Generate responsive business, portfolio, restaurant, or storefront HTML, CSS, and JavaScript with instant live preview.',
    icon: Globe,
  },
  {
    id: 'web_app',
    step: '02',
    title: 'Create a Web App',
    description:
      'Build interactive browser tools, booking interfaces, trackers, and dashboards you can iterate on through chat.',
    icon: Layers,
  },
  {
    id: 'android_app',
    step: '03',
    title: 'Create an Android App',
    description:
      'Prototype mobile-screen Android UI with interactive tabs plus exportable Kotlin starter code and build guidance.',
    icon: Smartphone,
  },
];

export const StudioCreateWithAiCta: React.FC<StudioCreateWithAiCtaProps> = ({
  onLaunchBuilder,
}) => {
  return (
    <section
      id="studio-create-ai"
      className="bg-[#151515] border-b border-white/[0.08] py-14 sm:py-20"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="bg-[#1B1B1D] border border-white/10 rounded-2xl p-6 sm:p-8 lg:p-10">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-8 border-b border-white/10">
            <div className="space-y-2.5 max-w-2xl">
              <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-[#F28C28]">
                Full-Screen AI Builder
              </p>
              <h2
                className="text-2xl sm:text-3xl lg:text-4xl font-black tracking-tight text-white"
                style={{ textWrap: 'balance' }}
              >
                Describe your idea. Preview real code in seconds.
              </h2>
              <p className="text-sm sm:text-base text-[#A6A6A6] leading-relaxed">
                Open our full-screen AI workspace to plan pages, generate responsive code, test it
                inside an isolated preview, request edits in chat, and download the source files.
              </p>
            </div>

            <button
              type="button"
              onClick={() => onLaunchBuilder('website')}
              className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-[#F28C28] hover:bg-[#D97716] text-white text-sm font-bold transition-colors whitespace-nowrap cursor-pointer min-h-[48px] self-start lg:self-auto shrink-0"
            >
              <Sparkles className="w-4 h-4 shrink-0" />
              <span>Create with AI</span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5 pt-8">
            {BUILD_MODES.map((mode) => {
              const Icon = mode.icon;
              return (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => onLaunchBuilder(mode.id)}
                  className="group text-left p-5 sm:p-6 rounded-xl bg-[#121214] hover:bg-[#0B0B0D] border border-white/[0.08] hover:border-[#F28C28]/70 transition-all duration-200 flex flex-col justify-between gap-5 cursor-pointer"
                >
                  <div className="space-y-3.5">
                    <div className="flex items-center justify-between">
                      <div className="w-10 h-10 rounded-lg bg-[#1B1B1D] border border-white/10 group-hover:bg-[#F28C28] group-hover:border-[#F28C28] text-[#F28C28] group-hover:text-white flex items-center justify-center transition-colors">
                        <Icon className="w-4 h-4" />
                      </div>
                      <span className="text-xs font-bold text-[#A6A6A6]/70 group-hover:text-[#F28C28] tabular-nums transition-colors">
                        {mode.step}
                      </span>
                    </div>
                    <h3 className="text-base sm:text-lg font-extrabold text-white group-hover:text-[#F28C28] transition-colors">
                      {mode.title}
                    </h3>
                    <p className="text-xs sm:text-sm text-[#A6A6A6] leading-relaxed">
                      {mode.description}
                    </p>
                  </div>

                  <div className="inline-flex items-center gap-1.5 text-xs font-bold text-white group-hover:text-[#F28C28] transition-colors">
                    <span>Open Full-Screen Builder</span>
                    <ArrowRight className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
};
