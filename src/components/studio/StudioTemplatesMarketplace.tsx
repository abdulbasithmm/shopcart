import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Eye,
  Monitor,
  Smartphone,
  Sparkles,
  Tablet,
  X,
} from 'lucide-react';
import type {
  PageView,
  StorefrontSection,
  StudioBuilderProjectType,
  StudioTemplate,
} from '../../types';
import { STUDIO_TEMPLATE_CATEGORIES } from '../../data/studioDefaults';
import { buildSandboxedPreviewHtml } from '../../utils/studioSandbox';
import { useToast } from '../../context/ToastContext';

interface StudioTemplatesMarketplaceProps {
  templates: StudioTemplate[];
  onNavigate: (
    page: PageView,
    params?: {
      digitalProductId?: string;
      section?: StorefrontSection;
      builderType?: StudioBuilderProjectType;
      builderSeed?: string;
    }
  ) => void;
  onCreateSimilarWebsite: (template: StudioTemplate) => void;
}

type PreviewViewport = 'desktop' | 'tablet' | 'mobile';

/**
 * Clean architectural thumbnail fallback when a template has no uploaded raster image
 * (e.g. Personal Website, Landing Page, Agency Website starter templates).
 */
const TemplateArtworkFallback: React.FC<{ template: StudioTemplate }> = ({ template }) => {
  const isDarkHero = template.category === 'Agency Website';
  const isCentered = template.category === 'Landing Page';

  return (
    <div
      className={`w-full h-full p-4 flex flex-col justify-between select-none ${
        isDarkHero
          ? 'bg-[#222222] text-white'
          : 'bg-gradient-to-br from-[#FFFFFF] via-[#FAFAFB] to-[#FFF4E8] text-[#222222]'
      }`}
    >
      {/* Top Miniature Browser Header */}
      <div
        className={`flex items-center justify-between pb-2.5 border-b ${
          isDarkHero ? 'border-white/15' : 'border-neutral-200'
        }`}
      >
        <span className="text-[11px] font-extrabold tracking-tight truncate pr-2">
          {template.title}
        </span>
        <span className="text-[10px] font-bold text-[#F28C28] shrink-0">
          {template.category}
        </span>
      </div>

      {/* Miniature Layout Composition */}
      <div className={`my-auto py-3 ${isCentered ? 'text-center' : 'text-left'}`}>
        <div
          className={`h-2.5 rounded-sm mb-2 ${
            isDarkHero ? 'bg-white/90' : 'bg-[#222222]'
          } ${isCentered ? 'w-3/4 mx-auto' : 'w-4/5'}`}
        />
        <div
          className={`h-2 rounded-sm mb-3 ${
            isDarkHero ? 'bg-white/35' : 'bg-neutral-300'
          } ${isCentered ? 'w-1/2 mx-auto' : 'w-3/5'}`}
        />
        <div className={`inline-block h-5 w-20 rounded-md bg-[#F28C28]`} />
      </div>

      {/* Bottom Wireframe Grid */}
      <div className="grid grid-cols-3 gap-2">
        {[0, 1, 2].map((col) => (
          <div
            key={col}
            className={`h-11 rounded-lg border p-2 flex flex-col justify-end ${
              isDarkHero
                ? 'bg-white/5 border-white/10'
                : 'bg-white border-neutral-200'
            }`}
          >
            <div
              className={`h-1.5 w-3/4 rounded-sm ${
                isDarkHero ? 'bg-white/40' : 'bg-neutral-300'
              }`}
            />
          </div>
        ))}
      </div>
    </div>
  );
};

export const StudioTemplatesMarketplace: React.FC<StudioTemplatesMarketplaceProps> = ({
  templates,
  onCreateSimilarWebsite,
}) => {
  const { showToast } = useToast();
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [previewTemplate, setPreviewTemplate] = useState<StudioTemplate | null>(null);
  const [previewViewport, setPreviewViewport] = useState<PreviewViewport>('desktop');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  const filteredTemplates = useMemo(() => {
    if (selectedCategory === 'All') return templates;
    return templates.filter((tpl) => tpl.category === selectedCategory);
  }, [templates, selectedCategory]);

  const previewSrcDoc = useMemo(() => {
    if (!previewTemplate) return '';
    if (previewTemplate.previewHtml && previewTemplate.previewHtml.trim().length > 20) {
      return buildSandboxedPreviewHtml({
        title: previewTemplate.title,
        html: previewTemplate.previewHtml,
      });
    }
    // Synthesize a clean interactive fallback preview if an admin created a template without custom previewHtml yet
    const safeTitle = previewTemplate.title.replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const safeDesc = previewTemplate.shortDescription.replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const safeCat = previewTemplate.category.replace(/</g, '&lt;').replace(/>/g, '&gt;');
    return buildSandboxedPreviewHtml({
      title: previewTemplate.title,
      html: `
        <header style="border-bottom:1px solid #ececec;padding:18px 28px;display:flex;justify-content:space-between;align-items:center;">
          <strong style="font-size:16px;">${safeTitle}</strong>
          <span style="font-size:12px;color:#F28C28;font-weight:700;">${safeCat}</span>
        </header>
        <main style="max-width:920px;margin:0 auto;padding:56px 24px;">
          <h1 style="font-size:38px;line-height:1.1;margin:0 0 14px;">${safeTitle}</h1>
          <p style="color:#555;font-size:16px;line-height:1.65;max-width:620px;margin:0 0 28px;">${safeDesc}</p>
          <a href="#details" style="display:inline-block;background:#F28C28;color:#fff;padding:12px 22px;border-radius:10px;text-decoration:none;font-weight:700;font-size:14px;">Explore Layout</a>
        </main>
      `,
    });
  }, [previewTemplate]);

  const handleCopyPrompt = async (tpl: StudioTemplate) => {
    const promptText =
      tpl.promptContent?.trim() ||
      `Create a responsive ${tpl.category} inspired by "${tpl.title}". ${tpl.shortDescription}`;
    try {
      await navigator.clipboard.writeText(promptText);
      setCopiedId(tpl.id);
      showToast(`Copied prompt for "${tpl.title}"`, 'success');
      window.setTimeout(() => setCopiedId(null), 2200);
    } catch {
      showToast('Unable to copy automatically. Open Preview to copy the prompt.', 'error');
    }
  };

  return (
    <section
      id="studio-templates"
      className="bg-[#FFFFFF] border-b border-neutral-200 py-14 sm:py-16"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        {/* Section Heading */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <div className="text-xs font-semibold text-[#F28C28]">
              Website Templates Showcase
            </div>
            <h2
              className="text-3xl sm:text-4xl font-black tracking-tight text-[#222222]"
              style={{ textWrap: 'balance' }}
            >
              Start from a ready-made website structure.
            </h2>
            <p className="text-sm sm:text-base text-neutral-600 leading-relaxed">
              Explore starter templates across 8 website categories. Open a live interactive
              preview, copy the build prompt, or launch our full-screen AI Builder to generate your
              own customized version.
            </p>
          </div>

          <div className="text-xs font-semibold text-neutral-500 tabular-nums">
            Showing {filteredTemplates.length} of {templates.length} starter templates
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div
          role="tablist"
          aria-label="Filter templates by category"
          className="flex items-center gap-2 overflow-x-auto pb-2"
        >
          {['All', ...STUDIO_TEMPLATE_CATEGORIES].map((cat) => {
            const active = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelectedCategory(cat)}
                className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                  active
                    ? 'bg-[#222222] text-white border-[#222222]'
                    : 'bg-[#FFFFFF] text-neutral-600 border-neutral-200 hover:border-[#F28C28] hover:text-[#222222]'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>

        {/* Templates Grid */}
        {filteredTemplates.length === 0 ? (
          <div className="bg-[#FAFAFB] border border-neutral-200 rounded-2xl p-10 text-center space-y-3">
            <h3 className="text-base font-bold text-[#222222]">
              No templates found in {selectedCategory}
            </h3>
            <p className="text-sm text-neutral-600 max-w-md mx-auto">
              Switch back to All categories or describe your ideal {selectedCategory.toLowerCase()}{' '}
              inside the AI Builder.
            </p>
            <button
              type="button"
              onClick={() => setSelectedCategory('All')}
              className="px-4 py-2 rounded-lg bg-[#222222] text-white text-xs font-bold cursor-pointer"
            >
              Show All Templates
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {filteredTemplates.map((tpl) => {
              const showRasterImage = Boolean(tpl.previewImage && !failedImages[tpl.id]);
              return (
                <article
                  key={tpl.id}
                  className="group bg-[#FFFFFF] rounded-2xl border border-neutral-200 hover:border-[#F28C28] overflow-hidden flex flex-col justify-between transition-all duration-200"
                >
                  <div>
                    {/* Template Preview Visual (4:3) */}
                    <button
                      type="button"
                      onClick={() => {
                        setPreviewTemplate(tpl);
                        setPreviewViewport('desktop');
                      }}
                      className="w-full aspect-[4/3] bg-[#F5F5F7] border-b border-neutral-200 overflow-hidden relative text-left cursor-pointer block"
                      aria-label={`Preview ${tpl.title}`}
                    >
                      {showRasterImage ? (
                        <img
                          src={tpl.previewImage}
                          alt={`${tpl.title} website template preview`}
                          referrerPolicy="no-referrer"
                          loading="lazy"
                          onError={() =>
                            setFailedImages((prev) => ({ ...prev, [tpl.id]: true }))
                          }
                          className="w-full h-full object-cover object-top transition-transform duration-300 group-hover:scale-[1.03]"
                        />
                      ) : (
                        <TemplateArtworkFallback template={tpl} />
                      )}
                    </button>

                    {/* Card Details */}
                    <div className="p-4 sm:p-5 space-y-2">
                      <div className="flex items-center justify-between gap-2 text-xs text-neutral-500">
                        <span className="truncate">{tpl.category}</span>
                        {tpl.isFeatured && (
                          <span className="text-[#F28C28] font-semibold shrink-0">Featured</span>
                        )}
                      </div>

                      <h3 className="text-base font-extrabold text-[#222222] leading-snug">
                        {tpl.title}
                      </h3>

                      <p className="text-xs sm:text-[13px] text-neutral-600 leading-relaxed line-clamp-3">
                        {tpl.shortDescription}
                      </p>
                    </div>
                  </div>

                  {/* Required 3 Actions: View Preview, Copy Prompt, Create Similar Website */}
                  <div className="px-4 sm:px-5 pb-4 sm:pb-5 pt-2 space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setPreviewTemplate(tpl);
                          setPreviewViewport('desktop');
                        }}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#F5F5F7] hover:bg-neutral-200 text-[#222222] text-xs font-bold transition-colors whitespace-nowrap cursor-pointer min-h-[38px]"
                      >
                        <Eye className="w-3.5 h-3.5 shrink-0" />
                        <span>View Preview</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleCopyPrompt(tpl)}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-neutral-200 hover:border-[#222222] bg-[#FFFFFF] text-[#222222] text-xs font-bold transition-colors whitespace-nowrap cursor-pointer min-h-[38px]"
                      >
                        {copiedId === tpl.id ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5 shrink-0" />
                            <span>Copy Prompt</span>
                          </>
                        )}
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => onCreateSimilarWebsite(tpl)}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-lg bg-[#F28C28] hover:bg-[#D97716] text-white text-xs font-bold transition-colors whitespace-nowrap cursor-pointer min-h-[40px]"
                    >
                      <Sparkles className="w-3.5 h-3.5 shrink-0" />
                      <span>Create Similar Website</span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* LIVE INTERACTIVE SANDBOXED WEBSITE PREVIEW MODAL */}
      {previewTemplate && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Live preview of ${previewTemplate.title}`}
        >
          <div className="bg-[#FFFFFF] rounded-2xl w-full max-w-6xl h-[92dvh] flex flex-col overflow-hidden border border-neutral-200 shadow-2xl">
            {/* Modal Top Bar */}
            <div className="shrink-0 px-4 sm:px-5 py-3 border-b border-neutral-200 flex flex-wrap items-center justify-between gap-3 bg-[#FFFFFF]">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs text-neutral-500">
                  <span className="font-semibold text-[#F28C28]">{previewTemplate.category}</span>
                  <span aria-hidden="true">·</span>
                  <span>Interactive Template Preview</span>
                </div>
                <h3 className="text-base sm:text-lg font-extrabold text-[#222222] truncate">
                  {previewTemplate.title}
                </h3>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {/* Desktop / Tablet / Mobile Switcher */}
                <div className="hidden sm:inline-flex items-center p-0.5 rounded-lg bg-neutral-100 border border-neutral-200">
                  {(
                    [
                      { id: 'desktop', icon: Monitor, label: 'Desktop' },
                      { id: 'tablet', icon: Tablet, label: 'Tablet' },
                      { id: 'mobile', icon: Smartphone, label: 'Mobile' },
                    ] as const
                  ).map((vp) => {
                    const Icon = vp.icon;
                    return (
                      <button
                        key={vp.id}
                        type="button"
                        onClick={() => setPreviewViewport(vp.id)}
                        aria-label={`${vp.label} viewport`}
                        title={`${vp.label} viewport`}
                        className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                          previewViewport === vp.id
                            ? 'bg-white text-[#F28C28] shadow-xs'
                            : 'text-neutral-500 hover:text-[#222222]'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                      </button>
                    );
                  })}
                </div>

                {previewTemplate.previewUrl && (
                  <a
                    href={previewTemplate.previewUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-neutral-200 hover:border-[#222222] text-xs font-bold text-[#222222] whitespace-nowrap"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Live URL</span>
                  </a>
                )}

                <button
                  type="button"
                  onClick={() => handleCopyPrompt(previewTemplate)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-neutral-200 hover:border-[#222222] text-xs font-bold text-[#222222] whitespace-nowrap cursor-pointer"
                >
                  {copiedId === previewTemplate.id ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Copy Prompt</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const selected = previewTemplate;
                    setPreviewTemplate(null);
                    onCreateSimilarWebsite(selected);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#F28C28] hover:bg-[#D97716] text-white text-xs font-bold whitespace-nowrap cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Create Similar Website</span>
                </button>

                <button
                  type="button"
                  onClick={() => setPreviewTemplate(null)}
                  aria-label="Close preview"
                  className="p-2 rounded-lg text-neutral-500 hover:text-[#222222] hover:bg-neutral-100 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Sandboxed Live Interactive Website Preview Frame */}
            <div className="flex-1 min-h-0 bg-[#F2F2F4] p-2 sm:p-4 flex items-center justify-center overflow-hidden">
              <div
                className={`h-full bg-[#FFFFFF] rounded-xl border border-neutral-300 overflow-hidden shadow-md transition-all duration-200 ${
                  previewViewport === 'mobile'
                    ? 'w-[390px] max-w-full'
                    : previewViewport === 'tablet'
                      ? 'w-[768px] max-w-full'
                      : 'w-full'
                }`}
              >
                <iframe
                  title={`${previewTemplate.title} interactive preview`}
                  srcDoc={previewSrcDoc}
                  sandbox="allow-scripts allow-forms"
                  referrerPolicy="no-referrer"
                  className="w-full h-full border-0 bg-[#FFFFFF]"
                />
              </div>
            </div>

            {/* Footer Prompt Reference Strip */}
            <div className="shrink-0 px-4 sm:px-5 py-3 bg-[#FAFAFB] border-t border-neutral-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-neutral-600">
              <p className="line-clamp-1">
                <strong className="text-[#222222]">Starter Prompt:</strong>{' '}
                {previewTemplate.promptContent}
              </p>
              <span className="text-[11px] text-neutral-500 shrink-0">
                Isolated sandbox preview · Starter template by Shopcart Studio
              </span>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
