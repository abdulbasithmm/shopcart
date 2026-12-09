import React, { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import type {
  PageView,
  StorefrontSection,
  StudioAiBuilder as StudioAiBuilderItem,
  StudioService,
  StudioTemplate,
} from '../types';
import {
  DEFAULT_STUDIO_AI_BUILDERS,
  DEFAULT_STUDIO_SERVICES,
  DEFAULT_STUDIO_TEMPLATES,
} from '../data/studioDefaults';
import { fetchStudioCatalog } from '../services/studioService';
import { StudioHero } from '../components/studio/StudioHero';
import { StudioServicesSection } from '../components/studio/StudioServicesSection';
import { StudioAiBuilder } from '../components/studio/StudioAiBuilder';
import { StudioTemplatesMarketplace } from '../components/studio/StudioTemplatesMarketplace';
import { StudioWhatsAppContact } from '../components/studio/StudioWhatsAppContact';

interface StudioPageProps {
  view: 'home' | 'services' | 'builder' | 'templates';
  onNavigate: (
    page: PageView,
    params?: { digitalProductId?: string; section?: StorefrontSection }
  ) => void;
}

export const StudioPage: React.FC<StudioPageProps> = ({ view, onNavigate }) => {
  const [services, setServices] = useState<StudioService[]>(DEFAULT_STUDIO_SERVICES);
  const [templates, setTemplates] = useState<StudioTemplate[]>(DEFAULT_STUDIO_TEMPLATES);
  const [builders, setBuilders] = useState<StudioAiBuilderItem[]>(DEFAULT_STUDIO_AI_BUILDERS);
  const [isLoading, setIsLoading] = useState(true);
  const [builderSeedIdea, setBuilderSeedIdea] = useState('');

  useEffect(() => {
    let mounted = true;
    setIsLoading(true);
    fetchStudioCatalog()
      .then((res) => {
        if (!mounted) return;
        if (res.services.length > 0) setServices(res.services);
        setTemplates(res.templates);
        if (res.builders.length > 0) setBuilders(res.builders);
      })
      .finally(() => {
        if (mounted) setIsLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const handleExploreServices = () => {
    if (view === 'home') {
      const el = document.getElementById('studio-services');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
    }
    onNavigate('studio-services', { section: 'studio' });
  };

  const handleStartAiBuilder = () => {
    if (view === 'home') {
      const el = document.getElementById('studio-ai-builder');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
    }
    onNavigate('studio-builder', { section: 'studio' });
  };

  const handleSelectServiceForBrief = (serviceTitle: string) => {
    setBuilderSeedIdea(`I want to plan a ${serviceTitle} project.`);
    if (view === 'home') {
      const el = document.getElementById('studio-ai-builder');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
    }
    onNavigate('studio-builder', { section: 'studio' });
  };

  const handleUseTemplatePrompt = (promptText: string) => {
    setBuilderSeedIdea(promptText.slice(0, 1200));
    onNavigate('studio-builder', { section: 'studio' });
  };

  return (
    <div className="min-h-screen bg-[#FFFFFF] text-[#222222] pb-20 md:pb-0">
      {/* Studio Home shows the complete curated agency + AI + templates experience */}
      {view === 'home' && (
        <>
          <StudioHero
            onExploreServices={handleExploreServices}
            onStartAiBuilder={handleStartAiBuilder}
          />
          <StudioServicesSection
            services={services}
            onSelectServiceForBrief={handleSelectServiceForBrief}
          />
          <StudioAiBuilder builders={builders} initialIdea={builderSeedIdea} />
          <StudioTemplatesMarketplace
            templates={templates}
            onNavigate={onNavigate}
            onUsePromptInBuilder={handleUseTemplatePrompt}
          />
          <StudioWhatsAppContact />
        </>
      )}

      {/* Focused Services View */}
      {view === 'services' && (
        <>
          <div className="bg-[#FFFFFF] border-b border-neutral-200 py-8 sm:py-10">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#F28C28]">
                  Shopcart Studio · Services
                </p>
                <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-[#222222] mt-1">
                  Website &amp; App Development
                </h1>
              </div>
              {isLoading && (
                <span className="inline-flex items-center gap-1.5 text-xs text-neutral-500">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#F28C28]" />
                  <span>Syncing services...</span>
                </span>
              )}
            </div>
          </div>
          <StudioServicesSection
            services={services}
            compactHeader
            onSelectServiceForBrief={handleSelectServiceForBrief}
          />
          <StudioWhatsAppContact />
        </>
      )}

      {/* Focused AI Creation Studio View */}
      {view === 'builder' && (
        <>
          <StudioAiBuilder builders={builders} initialIdea={builderSeedIdea} />
          <StudioWhatsAppContact />
        </>
      )}

      {/* Focused Templates Marketplace View */}
      {view === 'templates' && (
        <>
          <StudioTemplatesMarketplace
            templates={templates}
            onNavigate={onNavigate}
            onUsePromptInBuilder={handleUseTemplatePrompt}
          />
          <StudioWhatsAppContact />
        </>
      )}
    </div>
  );
};
