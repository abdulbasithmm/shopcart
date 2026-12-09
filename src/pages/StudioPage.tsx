import React, { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import type {
  AiWorkspaceMode,
  PageView,
  StorefrontSection,
  StudioBuilderProjectType,
  StudioService,
  StudioTemplate,
} from '../types';
import { DEFAULT_STUDIO_SERVICES, DEFAULT_STUDIO_TEMPLATES } from '../data/studioDefaults';
import { fetchStudioCatalog } from '../services/studioService';
import { StudioHero } from '../components/studio/StudioHero';
import { StudioCreateWithAiCta } from '../components/studio/StudioCreateWithAiCta';
import { StudioTemplatesMarketplace } from '../components/studio/StudioTemplatesMarketplace';
import { StudioServicesSection } from '../components/studio/StudioServicesSection';
import { StudioWhatsAppContact } from '../components/studio/StudioWhatsAppContact';

interface StudioPageProps {
  view: 'home' | 'services' | 'templates';
  onNavigate: (
    page: PageView,
    params?: {
      digitalProductId?: string;
      section?: StorefrontSection;
      aiMode?: AiWorkspaceMode;
      builderType?: StudioBuilderProjectType;
      builderSeed?: string;
    }
  ) => void;
}

export const StudioPage: React.FC<StudioPageProps> = ({ view, onNavigate }) => {
  const [services, setServices] = useState<StudioService[]>(DEFAULT_STUDIO_SERVICES);
  const [templates, setTemplates] = useState<StudioTemplate[]>(DEFAULT_STUDIO_TEMPLATES);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    setIsLoading(true);
    fetchStudioCatalog()
      .then((res) => {
        if (!mounted) return;
        if (res.services.length > 0) setServices(res.services);
        if (res.templates.length > 0) setTemplates(res.templates);
      })
      .finally(() => {
        if (mounted) setIsLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const handleLaunchAiBuilder = (
    projectType: StudioBuilderProjectType = 'website',
    seedPrompt?: string
  ) => {
    onNavigate('studio-builder', {
      section: 'studio',
      aiMode: 'builder',
      builderType: projectType,
      builderSeed: seedPrompt || '',
    });
  };

  const handleExploreTemplates = () => {
    if (view === 'home') {
      const el = document.getElementById('studio-templates');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
    }
    onNavigate('studio-templates', { section: 'studio' });
  };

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

  const handleCreateSimilarWebsite = (tpl: StudioTemplate) => {
    const seed =
      tpl.promptContent?.trim() ||
      `Create a modern responsive ${tpl.category} inspired by "${tpl.title}". ${tpl.shortDescription}`;
    handleLaunchAiBuilder('website', seed);
  };

  return (
    <div className="min-h-screen bg-[#FFFFFF] text-[#222222] pb-20 md:pb-0">
      {/* Studio Homepage — Exact requested section order:
          1. Hero section
          2. Create with AI CTA
          3. Website Templates Showcase
          4. Our Services
          5. Contact section
          (6. Footer rendered immediately below by App shell) */}
      {view === 'home' && (
        <>
          <StudioHero
            onCreateWithAi={() => handleLaunchAiBuilder('website')}
            onExploreTemplates={handleExploreTemplates}
            onExploreServices={handleExploreServices}
          />
          <StudioCreateWithAiCta onLaunchBuilder={handleLaunchAiBuilder} />
          <StudioTemplatesMarketplace
            templates={templates}
            onNavigate={onNavigate}
            onCreateSimilarWebsite={handleCreateSimilarWebsite}
          />
          <StudioServicesSection services={services} />
          <StudioWhatsAppContact services={services} />
        </>
      )}

      {/* Focused Services View */}
      {view === 'services' && (
        <>
          <div className="bg-[#FFFFFF] border-b border-neutral-200 py-8 sm:py-10">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div>
                <p className="text-xs font-semibold text-[#F28C28]">
                  Shopcart Studio · Our Services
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
          <StudioServicesSection services={services} compactHeader />
          <StudioWhatsAppContact services={services} />
        </>
      )}

      {/* Focused Templates Showcase View */}
      {view === 'templates' && (
        <>
          <StudioTemplatesMarketplace
            templates={templates}
            onNavigate={onNavigate}
            onCreateSimilarWebsite={handleCreateSimilarWebsite}
          />
          <StudioWhatsAppContact services={services} />
        </>
      )}
    </div>
  );
};
