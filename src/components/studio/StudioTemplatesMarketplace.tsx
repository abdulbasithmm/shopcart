import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileCode2,
  Layers,
  Lock,
  MessageCircle,
  Sparkles,
  X,
} from 'lucide-react';
import type { PageView, StorefrontSection, StudioTemplate } from '../../types';
import { STUDIO_TEMPLATE_CATEGORIES } from '../../data/studioDefaults';
import { formatPrice } from '../../utils/format';
import { buildStudioWhatsAppUrl, openWhatsAppUrl } from '../../utils/whatsapp';
import { useToast } from '../../context/ToastContext';

interface StudioTemplatesMarketplaceProps {
  templates: StudioTemplate[];
  onNavigate: (
    page: PageView,
    params?: { digitalProductId?: string; section?: StorefrontSection }
  ) => void;
  onUsePromptInBuilder?: (promptText: string) => void;
}

export const StudioTemplatesMarketplace: React.FC<StudioTemplatesMarketplaceProps> = ({
  templates,
  onNavigate,
  onUsePromptInBuilder,
}) => {
  const { showToast } = useToast();
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [tierFilter, setTierFilter] = useState<'all' | 'free' | 'premium'>('all');
  const [previewTemplate, setPreviewTemplate] = useState<StudioTemplate | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const filteredTemplates = useMemo(() => {
    return templates.filter((tpl) => {
      const catOk = selectedCategory === 'All' || tpl.category === selectedCategory;
      const tierOk = tierFilter === 'all' || tpl.pricingTier === tierFilter;
      return catOk && tierOk;
    });
  }, [templates, selectedCategory, tierFilter]);

  const freeTemplates = useMemo(
    () => filteredTemplates.filter((t) => t.pricingTier === 'free'),
    [filteredTemplates]
  );

  const premiumTemplates = useMemo(
    () => filteredTemplates.filter((t) => t.pricingTier === 'premium'),
    [filteredTemplates]
  );

  const handleCopyPrompt = async (tpl: StudioTemplate) => {
    if (!tpl.promptContent) return;
    try {
      await navigator.clipboard.writeText(tpl.promptContent);
      setCopiedId(tpl.id);
      showToast(`Copied prompt for "${tpl.title}"`, 'success');
      window.setTimeout(() => setCopiedId(null), 2200);
    } catch {
      showToast('Unable to copy automatically. Open Preview to copy the text.', 'error');
    }
  };

  const handlePremiumPurchase = (tpl: StudioTemplate) => {
    if (tpl.linkedDigitalProduct?.id) {
      onNavigate('digital-product', {
        digitalProductId: tpl.linkedDigitalProduct.id,
        section: 'digital',
      });
      return;
    }
    if (tpl.digitalProductId) {
      onNavigate('digital-product', {
        digitalProductId: tpl.digitalProductId,
        section: 'digital',
      });
      return;
    }
    openWhatsAppUrl(
      buildStudioWhatsAppUrl({
        customMessage: `Hello Shopcart Studio, I would like to purchase the premium template "${tpl.title}" (${tpl.category}). Please share the details and pricing.`,
      })
    );
  };

  const renderTemplateCard = (tpl: StudioTemplate) => {
    const isFree = tpl.pricingTier === 'free';
    const linkedDigital = tpl.linkedDigitalProduct;

    return (
      <article
        key={tpl.id}
        className="bg-[#FFFFFF] rounded-2xl border border-neutral-200 hover:border-[#F28C28] overflow-hidden flex flex-col justify-between transition-all duration-200 hover:shadow-md"
      >
        <div>
          {/* Preview Media */}
          <div className="relative aspect-[16/10] bg-[#222222] overflow-hidden border-b border-neutral-200">
            {tpl.previewImage ? (
              <img
                src={tpl.previewImage}
                alt={tpl.title}
                className="w-full h-full object-cover"
                loading="lazy"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-gradient-to-br from-[#222222] to-[#343434] text-white">
                <FileCode2 className="w-8 h-8 text-[#F28C28] mb-2" />
                <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-neutral-300">
                  {tpl.category}
                </span>
              </div>
            )}
          </div>

          {/* Card Body */}
          <div className="p-5 space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-[0.12em]">
              <span className="text-neutral-500 truncate">{tpl.category}</span>
              <span className={isFree ? 'text-[#222222]' : 'text-[#F28C28]'}>
                {isFree
                  ? 'Free'
                  : linkedDigital && linkedDigital.price > 0
                    ? `Premium · ${formatPrice(linkedDigital.price)}`
                    : 'Premium'}
              </span>
            </div>

            <h3 className="text-base font-extrabold text-[#222222] leading-snug">
              {tpl.title}
            </h3>

            <p className="text-xs sm:text-sm text-neutral-600 leading-relaxed line-clamp-3">
              {tpl.shortDescription}
            </p>
          </div>
        </div>

        {/* Action Row */}
        <div className="px-5 pb-5 pt-2 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setPreviewTemplate(tpl)}
            className="px-3.5 py-2.5 rounded-xl bg-[#F5F5F7] hover:bg-neutral-200 text-[#222222] text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer min-h-[40px]"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Preview</span>
          </button>

          {isFree ? (
            tpl.promptContent ? (
              <button
                type="button"
                onClick={() => handleCopyPrompt(tpl)}
                className="flex-1 px-4 py-2.5 rounded-xl bg-[#222222] hover:bg-[#F28C28] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer min-h-[40px]"
              >
                {copiedId === tpl.id ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Copied Prompt</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Prompt</span>
                  </>
                )}
              </button>
            ) : tpl.downloadUrl ? (
              <a
                href={tpl.downloadUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 px-4 py-2.5 rounded-xl bg-[#222222] hover:bg-[#F28C28] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap min-h-[40px]"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download Free</span>
              </a>
            ) : (
              <button
                type="button"
                onClick={() => setPreviewTemplate(tpl)}
                className="flex-1 px-4 py-2.5 rounded-xl bg-[#222222] hover:bg-[#F28C28] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer min-h-[40px]"
              >
                <span>Open Resource</span>
              </button>
            )
          ) : (
            <button
              type="button"
              onClick={() => handlePremiumPurchase(tpl)}
              className="flex-1 px-4 py-2.5 rounded-xl bg-[#F28C28] hover:bg-[#D97716] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer min-h-[40px]"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>{linkedDigital || tpl.digitalProductId ? 'Get via Digital Store' : 'Inquire to Purchase'}</span>
            </button>
          )}
        </div>
      </article>
    );
  };

  return (
    <section id="studio-templates" className="bg-[#F5F5F7] py-12 sm:py-16 border-b border-neutral-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        {/* Heading + Tier Switcher */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#F28C28]">
              Templates &amp; Prompts Marketplace
            </p>
            <h2 className="text-3xl sm:text-4xl font-black tracking-tight text-[#222222]">
              Free &amp; Premium Studio Resources
            </h2>
            <p className="text-sm sm:text-base text-neutral-600">
              Curated, admin-published website templates, UI kits, and structured AI prompts. Free
              resources are immediately accessible; premium items use Shopcart Digital Products
              purchasing.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Filter by Free or Premium"
            className="inline-flex items-center p-1 rounded-xl bg-[#FFFFFF] border border-neutral-200 self-start md:self-auto"
          >
            {(
              [
                { id: 'all', label: 'All Resources' },
                { id: 'free', label: 'Free' },
                { id: 'premium', label: 'Premium' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={tierFilter === tab.id}
                onClick={() => setTierFilter(tab.id)}
                className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                  tierFilter === tab.id
                    ? 'bg-[#F28C28] text-white'
                    : 'text-neutral-600 hover:text-[#222222]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Category Filter Strip (All 7 Required Categories) */}
        <div
          data-no-swipe="true"
          className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1"
        >
          {['All', ...STUDIO_TEMPLATE_CATEGORIES].map((cat) => {
            const active = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#222222] text-white border-[#222222]'
                    : 'bg-[#FFFFFF] text-neutral-700 border-neutral-200 hover:border-[#F28C28]'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>

        {/* Empty State (Honest Admin-Managed Catalog — Zero Fabricated Templates or Prices) */}
        {templates.length === 0 ? (
          <div className="bg-[#FFFFFF] rounded-2xl border border-neutral-200 p-8 sm:p-10 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-[#F5F5F7] border border-neutral-200 flex items-center justify-center mx-auto text-[#F28C28]">
              <Layers className="w-6 h-6" />
            </div>
            <div className="space-y-1.5 max-w-lg mx-auto">
              <h3 className="text-lg font-extrabold text-[#222222]">
                Curated Studio Templates Are Published by Our Team
              </h3>
              <p className="text-sm text-neutral-600 leading-relaxed">
                New Free and Premium website templates, app UI kits, and AI prompt packs added by
                the Shopcart Studio team appear here automatically. Need a custom template or
                prompt right away?
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => onNavigate('digital', { section: 'digital' })}
                className="px-5 py-2.5 rounded-xl bg-[#222222] hover:bg-[#111111] text-white text-xs font-bold transition-colors cursor-pointer min-h-[42px]"
              >
                Browse Digital Products Store
              </button>
              <button
                type="button"
                onClick={() =>
                  openWhatsAppUrl(
                    buildStudioWhatsAppUrl({
                      customMessage:
                        'Hello Shopcart Studio, I am looking for website/app templates or custom build help. Please share what is currently available.',
                    })
                  )
                }
                className="px-5 py-2.5 rounded-xl bg-[#F28C28] hover:bg-[#D97716] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer min-h-[42px]"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>Request Custom Template on WhatsApp</span>
              </button>
            </div>
          </div>
        ) : filteredTemplates.length === 0 ? (
          <div className="bg-[#FFFFFF] rounded-2xl border border-neutral-200 p-8 text-center space-y-3">
            <p className="text-sm font-bold text-[#222222]">
              No templates match &ldquo;{selectedCategory}&rdquo; in this filter yet.
            </p>
            <button
              type="button"
              onClick={() => {
                setSelectedCategory('All');
                setTierFilter('all');
              }}
              className="px-4 py-2 rounded-lg bg-[#222222] text-white text-xs font-bold cursor-pointer"
            >
              Show All Published Templates
            </button>
          </div>
        ) : (
          <div className="space-y-10">
            {/* Separate Free Section */}
            {(tierFilter === 'all' || tierFilter === 'free') && freeTemplates.length > 0 && (
              <div className="space-y-4">
                <div className="flex items-center justify-between border-b border-neutral-200 pb-2.5">
                  <div>
                    <h3 className="text-lg font-black text-[#222222]">
                      Free Templates &amp; Prompts
                    </h3>
                    <p className="text-xs text-neutral-500">
                      Copy prompts or download free starter files immediately — no checkout needed.
                    </p>
                  </div>
                  <span className="text-xs font-bold text-neutral-500 tabular-nums">
                    {freeTemplates.length} Free
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                  {freeTemplates.map(renderTemplateCard)}
                </div>
              </div>
            )}

            {/* Separate Premium Section */}
            {(tierFilter === 'all' || tierFilter === 'premium') && premiumTemplates.length > 0 && (
              <div className="space-y-4">
                <div className="flex items-center justify-between border-b border-neutral-200 pb-2.5">
                  <div>
                    <h3 className="text-lg font-black text-[#222222]">
                      Premium Templates &amp; Packs
                    </h3>
                    <p className="text-xs text-neutral-500">
                      Powered by Shopcart Digital Products purchasing and instant delivery.
                    </p>
                  </div>
                  <span className="text-xs font-bold text-[#F28C28] tabular-nums">
                    {premiumTemplates.length} Premium
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                  {premiumTemplates.map(renderTemplateCard)}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Template Preview Modal */}
      {previewTemplate && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPreviewTemplate(null)}
        >
          <div
            className="bg-[#FFFFFF] rounded-2xl max-w-2xl w-full max-h-[88vh] overflow-y-auto border border-neutral-200 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sticky top-0 bg-[#FFFFFF] px-5 py-4 border-b border-neutral-200 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#F28C28]">
                  {previewTemplate.category} · {previewTemplate.pricingTier === 'free' ? 'Free' : 'Premium'}
                </p>
                <h3 className="text-lg font-black text-[#222222] truncate">
                  {previewTemplate.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPreviewTemplate(null)}
                aria-label="Close preview"
                className="p-2 rounded-lg text-neutral-500 hover:text-[#222222] hover:bg-neutral-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-5">
              {previewTemplate.previewImage && (
                <div className="rounded-xl overflow-hidden border border-neutral-200 bg-[#F5F5F7] aspect-[16/9]">
                  <img
                    src={previewTemplate.previewImage}
                    alt={previewTemplate.title}
                    className="w-full h-full object-cover"
                  />
                </div>
              )}

              <p className="text-sm text-neutral-700 leading-relaxed">
                {previewTemplate.shortDescription}
              </p>

              {previewTemplate.pricingTier === 'free' && previewTemplate.promptContent && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-neutral-500">
                      Included AI Prompt
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopyPrompt(previewTemplate)}
                      className="inline-flex items-center gap-1 text-xs font-bold text-[#F28C28] hover:text-[#D97716] cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy Prompt</span>
                    </button>
                  </div>
                  <pre className="p-4 rounded-xl bg-[#F5F5F7] border border-neutral-200 text-xs font-mono text-[#222222] whitespace-pre-wrap max-h-60 overflow-y-auto">
                    {previewTemplate.promptContent}
                  </pre>
                </div>
              )}

              {previewTemplate.pricingTier === 'premium' && (
                <div className="p-4 rounded-xl bg-[#F5F5F7] border border-neutral-200 text-xs text-neutral-700 space-y-1">
                  <p className="font-bold text-[#222222]">Premium Studio Resource</p>
                  <p>
                    {previewTemplate.linkedDigitalProduct
                      ? `Available through Shopcart Digital Products (${formatPrice(
                          previewTemplate.linkedDigitalProduct.price
                        )}).`
                      : 'Complete prompt & source package available upon purchase through Shopcart Digital Products or WhatsApp.'}
                  </p>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2.5 pt-2">
                {previewTemplate.previewUrl && (
                  <a
                    href={previewTemplate.previewUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-4 py-2.5 rounded-xl bg-[#F5F5F7] hover:bg-neutral-200 text-[#222222] text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Live Preview</span>
                  </a>
                )}

                {previewTemplate.pricingTier === 'free' &&
                  previewTemplate.promptContent &&
                  onUsePromptInBuilder && (
                    <button
                      type="button"
                      onClick={() => {
                        onUsePromptInBuilder(previewTemplate.promptContent);
                        setPreviewTemplate(null);
                      }}
                      className="px-4 py-2.5 rounded-xl bg-[#F28C28] hover:bg-[#D97716] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Customize in AI Builder</span>
                    </button>
                  )}

                {previewTemplate.pricingTier === 'free' && previewTemplate.downloadUrl && (
                  <a
                    href={previewTemplate.downloadUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-4 py-2.5 rounded-xl bg-[#222222] hover:bg-[#111111] text-white text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download Resource</span>
                  </a>
                )}

                {previewTemplate.pricingTier === 'premium' && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = previewTemplate;
                      setPreviewTemplate(null);
                      handlePremiumPurchase(target);
                    }}
                    className="px-5 py-2.5 rounded-xl bg-[#F28C28] hover:bg-[#D97716] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>
                      {previewTemplate.linkedDigitalProduct || previewTemplate.digitalProductId
                        ? 'View in Digital Products'
                        : 'Purchase via WhatsApp'}
                    </span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
