import React, { useEffect, useMemo, useState } from 'react';
import { MotionConfig } from 'motion/react';
import { Loader2 } from 'lucide-react';
import type {
  AiWorkspaceMode,
  DigitalProduct,
  PageView,
  StorefrontSection,
  StudioBuilderProjectType,
  StudioService,
  StudioTemplate,
} from '../types';
import { DEFAULT_STUDIO_SERVICES, DEFAULT_STUDIO_TEMPLATES } from '../data/studioDefaults';
import { fetchStudioCatalog } from '../services/studioService';
import { fetchDigitalCatalog } from '../services/digitalService';
import { StudioHero } from '../components/studio/StudioHero';
import { StudioTemplatesMarketplace } from '../components/studio/StudioTemplatesMarketplace';
import { StudioServicesSection } from '../components/studio/StudioServicesSection';
import { StudioWhatsAppContact } from '../components/studio/StudioWhatsAppContact';
import { EditorialScrollProgress } from '../components/common/ScrollAnimations';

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
  const [digitalProducts, setDigitalProducts] = useState<DigitalProduct[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    setIsLoading(true);
    Promise.all([fetchStudioCatalog(), fetchDigitalCatalog()])
      .then(([studioRes, digitalRes]) => {
        if (!mounted) return;
        if (studioRes.services.length > 0) setServices(studioRes.services);
        if (studioRes.templates.length > 0) setTemplates(studioRes.templates);
        if (digitalRes.products.length > 0) setDigitalProducts(digitalRes.products);
      })
      .finally(() => {
        if (mounted) setIsLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const digitalProductsById = useMemo(() => {
    const map: Record<string, DigitalProduct> = {};
    for (const p of digitalProducts) {
      map[p.id] = p;
    }
    return map;
  }, [digitalProducts]);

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
    <MotionConfig reducedMotion="user">
    <div className="editorial-dark min-h-screen bg-[#060608] text-white pb-20 md:pb-0">
      <EditorialScrollProgress />
      {/* Exact 4-Panel BEAT RECORDS Editorial Flow for Studio:
          Panel 1: Hero Poster
          Panel 2: 3-Square Templates Showcase + Full Templates Catalog
          Panel 3: 3-Square Services / AI Builder Showcase + Full Services Grid
          Panel 4: Shopcart Studio Bio & Inline Connect Contact Panel */}
      {view === 'home' && (
        <>
          <StudioHero
            onCreateWithAi={() => handleLaunchAiBuilder('website')}
            onExploreTemplates={handleExploreTemplates}
            onExploreServices={handleExploreServices}
          />
          <StudioTemplatesMarketplace
            templates={templates}
            digitalProductsById={digitalProductsById}
            onNavigate={onNavigate}
            onCreateSimilarWebsite={handleCreateSimilarWebsite}
          />
          <StudioServicesSection
            services={services}
            onLaunchBuilder={handleLaunchAiBuilder}
            onSelectServiceForBrief={(title) =>
              handleLaunchAiBuilder(
                /app/i.test(title) ? 'web_app' : 'website',
                `Build a modern responsive ${title} for my business.`
              )
            }
          />
          <StudioWhatsAppContact services={services} />
        </>
      )}

      {/* Focused Services View */}
      {view === 'services' && (
        <>
          <div className="bg-[#060608] editorial-atmosphere border-b border-white/[0.08] py-10 sm:py-14">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-[#F28C28]">
                  Shopcart Studio · Our Services
                </p>
                <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-white mt-2">
                  Website &amp; App Development
                </h1>
              </div>
              {isLoading && (
                <span className="inline-flex items-center gap-1.5 text-xs text-[#A6A6A6]">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#F28C28]" />
                  <span>Syncing services...</span>
                </span>
              )}
            </div>
          </div>
          <StudioServicesSection
            services={services}
            compactHeader
            onLaunchBuilder={handleLaunchAiBuilder}
            onSelectServiceForBrief={(title) =>
              handleLaunchAiBuilder(
                /app/i.test(title) ? 'web_app' : 'website',
                `Build a modern responsive ${title} for my business.`
              )
            }
          />
          <StudioWhatsAppContact services={services} />
        </>
      )}

      {/* Focused Templates Showcase View */}
      {view === 'templates' && (
        <>
          <StudioTemplatesMarketplace
            templates={templates}
            digitalProductsById={digitalProductsById}
            onNavigate={onNavigate}
            onCreateSimilarWebsite={handleCreateSimilarWebsite}
          />
          <StudioWhatsAppContact services={services} />
        </>
      )}
    </div>
    </MotionConfig>
  );
};
