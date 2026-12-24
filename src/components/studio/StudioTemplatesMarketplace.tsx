import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  ExternalLink,
  Eye,
  Info,
  Mail,
  MessageCircle,
  Monitor,
  ShoppingCart,
  Smartphone,
  Sparkles,
  Tablet,
  X,
} from 'lucide-react';
import type {
  DigitalProduct,
  PageView,
  StorefrontSection,
  StudioBuilderProjectType,
  StudioTemplate,
} from '../../types';
import { STUDIO_TEMPLATE_CATEGORIES } from '../../data/studioDefaults';
import { buildSandboxedPreviewHtml } from '../../utils/studioSandbox';
import { formatPrice } from '../../utils/format';
import {
  buildDigitalWhatsAppOrderUrl,
  openWhatsAppUrl,
  SHOPCART_WHATSAPP_BASE_URL,
} from '../../utils/whatsapp';
import { useAuth } from '../../context/AuthContext';
import { useCart } from '../../context/CartContext';
import { useToast } from '../../context/ToastContext';
import { DeckSpreadCard, SectionHeaderReveal } from '../common/ScrollAnimations';

interface StudioTemplatesMarketplaceProps {
  templates: StudioTemplate[];
  digitalProductsById?: Record<string, DigitalProduct>;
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

function getSafeExternalUrl(raw?: string): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

function openExternalUrl(url: string) {
  const safe = getSafeExternalUrl(url);
  if (!safe || typeof document === 'undefined') return;
  const anchor = document.createElement('a');
  anchor.href = safe;
  anchor.target = '_blank';
  anchor.rel = 'noopener noreferrer';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

const TemplateArtworkFallback: React.FC<{ template: StudioTemplate }> = ({ template }) => {
  const isCentered = template.category === 'Landing Page';

  return (
    <div className="w-full h-full p-5 flex flex-col justify-between select-none bg-gradient-to-br from-[#1B1B1D] via-[#141416] to-[#060608] text-white">
      <div className="flex items-center justify-between pb-2.5 border-b border-white/10">
        <span className="text-[11px] font-extrabold tracking-wide uppercase truncate pr-2 text-white">
          {template.title}
        </span>
        <span className="text-[10px] font-bold text-[#F28C28] shrink-0">{template.category}</span>
      </div>

      <div className={`my-auto py-3 ${isCentered ? 'text-center' : 'text-left'}`}>
        <div
          className={`h-2.5 mb-2 bg-white/85 ${isCentered ? 'w-3/4 mx-auto' : 'w-4/5'}`}
        />
        <div
          className={`h-2 mb-3.5 bg-white/25 ${isCentered ? 'w-1/2 mx-auto' : 'w-3/5'}`}
        />
        <div className="inline-block h-5 w-20 bg-[#F28C28]" />
      </div>

      <div className="grid grid-cols-3 gap-2">
        {[0, 1, 2].map((col) => (
          <div
            key={col}
            className="h-11 border border-white/10 bg-white/[0.04] p-2 flex flex-col justify-end"
          >
            <div className="h-1.5 w-3/4 bg-white/35" />
          </div>
        ))}
      </div>
    </div>
  );
};

export const StudioTemplatesMarketplace: React.FC<StudioTemplatesMarketplaceProps> = ({
  templates,
  digitalProductsById = {},
  onNavigate,
  onCreateSimilarWebsite,
}) => {
  const { user } = useAuth();
  const { showToast } = useToast();
  const { addDigitalToCart, isInDigitalCart, getDigitalCartQuantity, openCartDrawer } = useCart();

  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [previewTemplate, setPreviewTemplate] = useState<StudioTemplate | null>(null);
  const [detailsTemplate, setDetailsTemplate] = useState<StudioTemplate | null>(null);
  const [previewViewport, setPreviewViewport] = useState<PreviewViewport>('desktop');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  const availableCategories = useMemo(() => {
    const present = new Set(templates.map((t) => t.category).filter(Boolean));
    const ordered = STUDIO_TEMPLATE_CATEGORIES.filter((cat) => present.has(cat));
    const extras = Array.from(present).filter(
      (cat) => !STUDIO_TEMPLATE_CATEGORIES.includes(cat as any)
    );
    return [...ordered, ...extras];
  }, [templates]);

  // Top 3 real templates for BEAT RECORDS stepped 3-square showcase
  const featuredShowcase = useMemo(() => {
    const withImage = templates.filter((t) => Boolean(t.previewImage));
    const featured = withImage.filter((t) => t.isFeatured);
    const source = featured.length >= 3 ? featured : withImage.length >= 3 ? withImage : templates;
    return source.slice(0, 3);
  }, [templates]);

  const filteredTemplates = useMemo(() => {
    if (selectedCategory === 'All') return templates;
    return templates.filter((tpl) => tpl.category === selectedCategory);
  }, [templates, selectedCategory]);

  const resolveLinkedProduct = (tpl: StudioTemplate): DigitalProduct | null => {
    const linkedId = tpl.digitalProductId || tpl.linkedDigitalProduct?.id;
    if (!linkedId) return null;
    if (digitalProductsById[linkedId]) return digitalProductsById[linkedId];
    return null;
  };

  const getTemplatePricingInfo = (tpl: StudioTemplate) => {
    const linkedFull = resolveLinkedProduct(tpl);
    const linkedSummary = tpl.linkedDigitalProduct;
    const rawPrice =
      typeof linkedFull?.price === 'number'
        ? linkedFull.price
        : typeof linkedSummary?.price === 'number'
          ? linkedSummary.price
          : null;
    const rawOriginalPrice =
      typeof linkedFull?.originalPrice === 'number'
        ? linkedFull.originalPrice
        : typeof linkedSummary?.originalPrice === 'number'
          ? linkedSummary.originalPrice
          : null;

    const isPaid =
      (rawPrice !== null && rawPrice > 0) ||
      (rawPrice === null && tpl.pricingTier === 'premium');

    return {
      linkedFull,
      linkedSummary,
      price: rawPrice,
      originalPrice: rawOriginalPrice,
      isPaid,
      label: isPaid ? 'Paid' : 'Free',
    };
  };

  const previewSrcDoc = useMemo(() => {
    if (!previewTemplate) return '';
    if (previewTemplate.previewHtml && previewTemplate.previewHtml.trim().length > 20) {
      return buildSandboxedPreviewHtml({
        title: previewTemplate.title,
        html: previewTemplate.previewHtml,
      });
    }
    const safeTitle = previewTemplate.title.replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const safeDesc = previewTemplate.shortDescription.replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const safeCat = previewTemplate.category.replace(/</g, '&lt;').replace(/>/g, '&gt;');
    return buildSandboxedPreviewHtml({
      title: previewTemplate.title,
      html: `
        <header style="border-bottom:1px solid #262629;background:#060608;color:#fff;padding:18px 28px;display:flex;justify-content:space-between;align-items:center;">
          <strong style="font-size:16px;">${safeTitle}</strong>
          <span style="font-size:12px;color:#F28C28;font-weight:700;">${safeCat}</span>
        </header>
        <main style="max-width:920px;margin:0 auto;padding:56px 24px;color:#fff;background:#060608;min-height:100vh;">
          <h1 style="font-size:38px;line-height:1.1;margin:0 0 14px;">${safeTitle}</h1>
          <p style="color:#A6A6A6;font-size:16px;line-height:1.65;max-width:620px;margin:0 0 28px;">${safeDesc}</p>
          <a href="#details" style="display:inline-block;background:#F28C28;color:#fff;padding:12px 22px;text-decoration:none;font-weight:700;font-size:14px;">Explore Layout</a>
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

  const handleViewDetails = (tpl: StudioTemplate) => {
    const linkedId = tpl.digitalProductId || tpl.linkedDigitalProduct?.id;
    if (linkedId) {
      onNavigate('digital-product', {
        digitalProductId: linkedId,
        section: 'digital',
      });
      return;
    }
    setDetailsTemplate(tpl);
  };

  const handleAddLinkedToCart = (product: DigitalProduct) => {
    if (!isInDigitalCart(product.id)) {
      addDigitalToCart(product, 1);
      showToast(`Added "${product.title}" to your Digital Cart`, 'success');
    }
    openCartDrawer('digital');
  };

  const handleBuyLinkedNow = (product: DigitalProduct) => {
    const safeUrl = getSafeExternalUrl(product.purchaseUrl);
    if (safeUrl) {
      openExternalUrl(safeUrl);
      return;
    }
    const waUrl = buildDigitalWhatsAppOrderUrl({
      productId: product.id,
      title: product.title,
      categoryName: product.categoryName,
      fileFormat: product.fileFormat,
      version: product.version,
      licenseType: product.licenseType,
      price: product.price,
      customerName: user?.name,
      customerEmail: user?.email,
    });
    showToast(`Opening WhatsApp order for ${product.title}`, 'info');
    openWhatsAppUrl(waUrl);
  };

  const scrollToElement = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <section id="studio-templates" className="bg-[#060608] border-b border-white/[0.08]">
      {/* =====================================================================
          PANEL 2: EXACT BEAT RECORDS "RECORDS" PANEL — 3-SQUARE TEMPLATES SHOWCASE
         ===================================================================== */}
      {featuredShowcase.length > 0 && (
        <div className="relative min-h-[72vh] flex flex-col justify-between bg-[#060608] editorial-atmosphere border-b border-white/[0.08] overflow-hidden">
          {/* Panel Top Bar (Templates active in Shopcart Orange) */}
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
              aria-label="Studio templates panel nav"
              className="flex items-center gap-5 sm:gap-9 text-xs sm:text-[13px] font-medium"
            >
              <button
                type="button"
                onClick={() => scrollToElement('studio-templates')}
                className="text-[#F28C28] font-semibold cursor-pointer"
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
                className="text-white/80 hover:text-white transition-colors cursor-pointer"
              >
                Contact
              </button>
            </nav>
          </div>

          <div className="relative z-10 w-full max-w-5xl mx-auto px-5 sm:px-8 py-12 sm:py-16 my-auto">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 md:gap-5 lg:gap-7 items-center">
              {featuredShowcase.map((tpl, index) => {
                const isCenter = featuredShowcase.length === 3 && index === 1;
                const showRaster = Boolean(tpl.previewImage && !failedImages[tpl.id]);
                const pricing = getTemplatePricingInfo(tpl);
                const cartQty = pricing.linkedFull
                  ? getDigitalCartQuantity(pricing.linkedFull.id)
                  : 0;

                const pos = index === 0 ? 'left' : index === 1 ? 'center' : 'right';
                return (
                  <DeckSpreadCard key={`featured-${tpl.id}`} position={pos}>
                    <article
                      className={`group relative overflow-hidden bg-[#141416] border transition-all duration-300 ${
                        isCenter
                          ? 'border-[#F28C28]/50 md:scale-[1.08] md:z-10 shadow-[0_32px_80px_-24px_rgba(0,0,0,0.98)]'
                          : 'border-white/10 hover:border-[#F28C28]/55 md:scale-[0.90] md:opacity-90 md:hover:opacity-100 shadow-[0_20px_55px_-22px_rgba(0,0,0,0.92)]'
                      }`}
                    >
                    <div className="aspect-square w-full overflow-hidden bg-[#0B0B0D] relative">
                      <button
                        type="button"
                        onClick={() => {
                          setPreviewTemplate(tpl);
                          setPreviewViewport('desktop');
                        }}
                        className="block w-full h-full cursor-pointer text-left"
                        aria-label={`Preview featured template ${tpl.title}`}
                      >
                        {showRaster ? (
                          <img
                            src={tpl.previewImage}
                            alt={`${tpl.title} website preview`}
                            referrerPolicy="no-referrer"
                            loading="lazy"
                            onError={() =>
                              setFailedImages((prev) => ({ ...prev, [tpl.id]: true }))
                            }
                            className="w-full h-full object-cover object-top transition-transform duration-500 group-hover:scale-[1.05]"
                          />
                        ) : (
                          <TemplateArtworkFallback template={tpl} />
                        )}
                      </button>

                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#060608] via-[#060608]/55 to-transparent"
                      />

                      <div className="absolute inset-x-0 bottom-0 p-3.5 sm:p-4 space-y-2.5">
                        <div>
                          <div className="flex items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-[0.14em]">
                            <span className="text-[#F28C28] truncate">{tpl.category}</span>
                            <span className="text-white font-extrabold shrink-0 tabular-nums">
                              {pricing.price !== null && pricing.price > 0
                                ? formatPrice(pricing.price)
                                : pricing.label}
                            </span>
                          </div>
                          <h3 className="text-sm sm:text-base font-extrabold text-white mt-0.5 line-clamp-1">
                            {tpl.title}
                          </h3>
                        </div>

                        <div className="flex items-center gap-1.5">
                          {pricing.linkedFull ? (
                            <button
                              type="button"
                              onClick={() => handleAddLinkedToCart(pricing.linkedFull!)}
                              className={`flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-[11px] font-bold transition-colors cursor-pointer ${
                                cartQty > 0
                                  ? 'bg-emerald-500/20 border border-emerald-400/50 text-emerald-300'
                                  : 'bg-[#F28C28] hover:bg-[#D97716] text-white'
                              }`}
                            >
                              <ShoppingCart className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">
                                {cartQty > 0 ? `In Cart (${cartQty})` : 'Add to Cart'}
                              </span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onCreateSimilarWebsite(tpl)}
                              className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-2 bg-[#F28C28] hover:bg-[#D97716] text-white text-[11px] font-bold transition-colors cursor-pointer"
                            >
                              <Sparkles className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">Create Similar</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => {
                              setPreviewTemplate(tpl);
                              setPreviewViewport('desktop');
                            }}
                            className="px-2.5 py-2 bg-[#1B1B1D]/90 hover:bg-[#2A2A2E] border border-white/15 text-white text-[11px] font-bold transition-colors cursor-pointer shrink-0 inline-flex items-center gap-1"
                          >
                            <Eye className="w-3.5 h-3.5 text-[#F28C28]" />
                            <span>Preview</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  </article>
                  </DeckSpreadCard>
                );
              })}
            </div>

            <SectionHeaderReveal className="mt-10 sm:mt-14 max-w-xl mx-auto text-center space-y-4">
              <h2 className="text-3xl sm:text-4xl lg:text-[42px] font-black tracking-[0.06em] uppercase text-white">
                TEMPLATES
              </h2>
              <p className="text-xs sm:text-sm text-[#A6A6A6] leading-relaxed">
                Explore interactive website structures built for commerce, agencies, portfolios,
                SaaS, and local businesses. Inspect live previews or generate a customized version
                with AI.
              </p>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => scrollToElement('studio-templates-catalog')}
                  className="inline-flex items-center justify-center gap-2 px-8 py-2.5 rounded-full bg-[#1B1B1D] hover:bg-[#F28C28] border border-white/15 hover:border-[#F28C28] text-white text-xs sm:text-sm font-semibold tracking-wide transition-colors cursor-pointer min-h-[42px]"
                >
                  <span>View Templates</span>
                </button>
              </div>
            </SectionHeaderReveal>
          </div>

          <div className="h-6 sm:h-8" aria-hidden="true" />

          {/* Left Scroll Cue + Right Icons */}
          <button
            type="button"
            onClick={() => scrollToElement('studio-templates-catalog')}
            aria-label="Scroll to full templates catalog"
            className="hidden lg:flex flex-col items-center gap-2.5 absolute left-7 bottom-8 text-[10px] tracking-[0.22em] lowercase text-white/45 hover:text-[#F28C28] transition-colors cursor-pointer select-none"
          >
            <span className="h-6 w-px bg-white/25" />
            <span style={{ writingMode: 'vertical-rl' }} className="rotate-180">
              scroll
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
        </div>
      )}

      {/* =====================================================================
          FULL FILTERABLE WEBSITE TEMPLATES GRID
         ===================================================================== */}
      <div
        id="studio-templates-catalog"
        className="bg-[#0A0A0C] max-w-full"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-18 space-y-8">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-white/10">
            <div className="space-y-1.5 max-w-2xl">
              <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-[#F28C28]">
                Website Templates Showcase
              </p>
              <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
                Start from a ready-made website structure.
              </h2>
            </div>

            <div className="text-xs font-semibold text-[#A6A6A6] tabular-nums shrink-0">
              Showing {filteredTemplates.length} of {templates.length} templates
            </div>
          </div>

          <div
            role="tablist"
            aria-label="Filter templates by category"
            data-no-swipe="true"
            className="flex items-center gap-2 overflow-x-auto pb-2 no-scrollbar"
          >
            {['All', ...availableCategories].map((cat) => {
              const active = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-4 py-2 text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer border min-h-[38px] ${
                    active
                      ? 'bg-[#F28C28] text-white border-[#F28C28]'
                      : 'bg-[#141416] text-[#A6A6A6] border-white/10 hover:border-[#F28C28]/60 hover:text-white'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>

          {filteredTemplates.length === 0 ? (
            <div className="bg-[#141416] border border-white/10 p-10 text-center space-y-3">
              <h3 className="text-base font-bold text-white">
                No templates found in {selectedCategory}
              </h3>
              <p className="text-sm text-[#A6A6A6] max-w-md mx-auto">
                Switch back to All categories or describe your ideal{' '}
                {selectedCategory.toLowerCase()} inside Shopcart AI Builder.
              </p>
              <button
                type="button"
                onClick={() => setSelectedCategory('All')}
                className="px-5 py-2.5 bg-[#F28C28] hover:bg-[#D97716] text-white text-xs font-bold cursor-pointer"
              >
                Show All Templates
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {filteredTemplates.map((tpl) => {
                const showRasterImage = Boolean(tpl.previewImage && !failedImages[tpl.id]);
                const pricing = getTemplatePricingInfo(tpl);
                const cartQty = pricing.linkedFull
                  ? getDigitalCartQuantity(pricing.linkedFull.id)
                  : 0;

                return (
                  <article
                    key={tpl.id}
                    className="group bg-[#141416] border border-white/10 hover:border-[#F28C28]/65 overflow-hidden flex flex-col justify-between transition-all duration-200 shadow-[0_16px_40px_-24px_rgba(0,0,0,0.85)]"
                  >
                    <div>
                      <button
                        type="button"
                        onClick={() => {
                          setPreviewTemplate(tpl);
                          setPreviewViewport('desktop');
                        }}
                        className="w-full aspect-[4/3] bg-[#0B0B0D] border-b border-white/[0.08] overflow-hidden relative text-left cursor-pointer block"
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
                            className="w-full h-full object-cover object-top transition-transform duration-500 group-hover:scale-[1.03]"
                          />
                        ) : (
                          <TemplateArtworkFallback template={tpl} />
                        )}
                      </button>

                      <div className="p-5 space-y-2.5">
                        <div className="flex items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-[0.12em]">
                          <span className="text-[#F28C28] truncate">
                            {tpl.category} · {pricing.label}
                          </span>
                          {tpl.isFeatured && (
                            <span className="text-[#A6A6A6] shrink-0">Featured</span>
                          )}
                        </div>

                        <h3 className="text-lg font-extrabold text-white leading-snug group-hover:text-[#F28C28] transition-colors">
                          {tpl.title}
                        </h3>

                        <p className="text-xs sm:text-sm text-[#A6A6A6] leading-relaxed line-clamp-3">
                          {tpl.shortDescription}
                        </p>

                        {pricing.price !== null && pricing.price > 0 && (
                          <div className="pt-2 flex items-baseline gap-2 tabular-nums">
                            <span className="text-lg font-extrabold text-white">
                              {formatPrice(pricing.price)}
                            </span>
                            {pricing.originalPrice && pricing.originalPrice > pricing.price && (
                              <span className="text-xs text-[#A6A6A6] line-through">
                                {formatPrice(pricing.originalPrice)}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="px-5 pb-5 pt-2 space-y-2">
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setPreviewTemplate(tpl);
                            setPreviewViewport('desktop');
                          }}
                          className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 bg-[#0B0B0D] hover:bg-[#1E1E22] border border-white/10 text-white text-xs font-bold transition-colors whitespace-nowrap cursor-pointer min-h-[40px]"
                        >
                          <Eye className="w-3.5 h-3.5 text-[#F28C28] shrink-0" />
                          <span>View Preview</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleViewDetails(tpl)}
                          className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 bg-[#0B0B0D] hover:bg-[#1E1E22] border border-white/10 text-white text-xs font-bold transition-colors whitespace-nowrap cursor-pointer min-h-[40px]"
                        >
                          <Info className="w-3.5 h-3.5 text-[#A6A6A6] shrink-0" />
                          <span>View Details</span>
                        </button>
                      </div>

                      {pricing.linkedFull && (
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => handleAddLinkedToCart(pricing.linkedFull!)}
                            className={`inline-flex items-center justify-center gap-1.5 px-3 py-2.5 border text-xs font-bold transition-colors whitespace-nowrap cursor-pointer min-h-[40px] ${
                              cartQty > 0
                                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/20'
                                : 'border-[#F28C28]/45 bg-[#F28C28]/10 hover:bg-[#F28C28]/20 text-[#F28C28]'
                            }`}
                          >
                            <ShoppingCart className="w-3.5 h-3.5 shrink-0" />
                            <span>{cartQty > 0 ? `In Cart (${cartQty})` : 'Add to Cart'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleBuyLinkedNow(pricing.linkedFull!)}
                            className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 bg-white hover:bg-neutral-200 text-[#060608] text-xs font-extrabold transition-colors whitespace-nowrap cursor-pointer min-h-[40px]"
                          >
                            <span>Buy Now</span>
                            <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                          </button>
                        </div>
                      )}

                      <div className="grid grid-cols-12 gap-2">
                        <button
                          type="button"
                          onClick={() => handleCopyPrompt(tpl)}
                          className="col-span-5 inline-flex items-center justify-center gap-1.5 px-2.5 py-2.5 border border-white/10 hover:border-white/25 bg-[#0B0B0D] text-[#A6A6A6] hover:text-white text-xs font-bold transition-colors whitespace-nowrap cursor-pointer min-h-[42px]"
                        >
                          {copiedId === tpl.id ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                              <span className="text-emerald-300">Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5 shrink-0" />
                              <span>Copy Prompt</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => onCreateSimilarWebsite(tpl)}
                          className="col-span-7 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 bg-[#F28C28] hover:bg-[#D97716] text-white text-xs font-bold transition-colors whitespace-nowrap cursor-pointer min-h-[42px]"
                        >
                          <Sparkles className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">Create Similar</span>
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* DARK EDITORIAL TEMPLATE DETAILS MODAL */}
      {detailsTemplate && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label={`Details for ${detailsTemplate.title}`}
          onClick={() => setDetailsTemplate(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[#141416] text-white w-full max-w-2xl max-h-[90dvh] overflow-y-auto border border-white/15 shadow-2xl"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#F28C28]">
                  {detailsTemplate.category} · {getTemplatePricingInfo(detailsTemplate).label}
                </p>
                <h3 className="text-lg sm:text-xl font-extrabold text-white truncate mt-0.5">
                  {detailsTemplate.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDetailsTemplate(null)}
                aria-label="Close template details"
                className="p-2 text-[#A6A6A6] hover:text-white hover:bg-white/10 cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 sm:p-6 space-y-5">
              <div className="aspect-[16/10] w-full overflow-hidden border border-white/10 bg-[#060608]">
                {detailsTemplate.previewImage && !failedImages[detailsTemplate.id] ? (
                  <img
                    src={detailsTemplate.previewImage}
                    alt={detailsTemplate.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover object-top"
                  />
                ) : (
                  <TemplateArtworkFallback template={detailsTemplate} />
                )}
              </div>

              <div className="space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-[0.16em] text-[#A6A6A6]">
                  Overview
                </h4>
                <p className="text-sm text-white/90 leading-relaxed">
                  {detailsTemplate.shortDescription}
                </p>
              </div>

              {detailsTemplate.promptContent && (
                <div className="space-y-2">
                  <h4 className="text-xs font-bold uppercase tracking-[0.16em] text-[#A6A6A6]">
                    Included AI Starter Prompt
                  </h4>
                  <div className="p-4 bg-[#0B0B0D] border border-white/10 text-xs sm:text-sm text-[#A6A6A6] leading-relaxed">
                    {detailsTemplate.promptContent}
                  </div>
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    const tpl = detailsTemplate;
                    setDetailsTemplate(null);
                    setPreviewTemplate(tpl);
                    setPreviewViewport('desktop');
                  }}
                  className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-3 bg-[#1B1B1D] hover:bg-[#262629] border border-white/15 text-white text-xs sm:text-sm font-bold cursor-pointer"
                >
                  <Eye className="w-4 h-4 text-[#F28C28]" />
                  <span>Open Live Preview</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleCopyPrompt(detailsTemplate)}
                  className="inline-flex items-center justify-center gap-2 px-4 py-3 bg-[#1B1B1D] hover:bg-[#262629] border border-white/15 text-white text-xs sm:text-sm font-bold cursor-pointer"
                >
                  <Copy className="w-4 h-4" />
                  <span>{copiedId === detailsTemplate.id ? 'Copied' : 'Copy Prompt'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const tpl = detailsTemplate;
                    setDetailsTemplate(null);
                    onCreateSimilarWebsite(tpl);
                  }}
                  className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-3 bg-[#F28C28] hover:bg-[#D97716] text-white text-xs sm:text-sm font-bold cursor-pointer"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>Create Similar Website</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* LIVE INTERACTIVE SANDBOXED WEBSITE PREVIEW MODAL */}
      {previewTemplate && (
        <div
          className="fixed inset-0 z-50 bg-black/90 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Live preview of ${previewTemplate.title}`}
        >
          <div className="bg-[#141416] w-full max-w-6xl h-[92dvh] flex flex-col overflow-hidden border border-white/15 shadow-2xl">
            <div className="shrink-0 px-4 sm:px-5 py-3.5 border-b border-white/10 flex flex-wrap items-center justify-between gap-3 bg-[#141416]">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs text-[#A6A6A6]">
                  <span className="font-bold text-[#F28C28]">{previewTemplate.category}</span>
                  <span aria-hidden="true">·</span>
                  <span>Interactive Template Preview</span>
                </div>
                <h3 className="text-base sm:text-lg font-extrabold text-white truncate">
                  {previewTemplate.title}
                </h3>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <div className="hidden sm:inline-flex items-center p-0.5 bg-[#060608] border border-white/10">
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
                        className={`p-1.5 transition-colors cursor-pointer ${
                          previewViewport === vp.id
                            ? 'bg-[#1B1B1D] text-[#F28C28]'
                            : 'text-[#A6A6A6] hover:text-white'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                      </button>
                    );
                  })}
                </div>

                {previewTemplate.previewUrl && getSafeExternalUrl(previewTemplate.previewUrl) && (
                  <a
                    href={getSafeExternalUrl(previewTemplate.previewUrl)!}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-3 py-2 border border-white/15 hover:border-[#F28C28] text-xs font-bold text-white whitespace-nowrap"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Live URL</span>
                  </a>
                )}

                <button
                  type="button"
                  onClick={() => handleCopyPrompt(previewTemplate)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 border border-white/15 hover:border-white/35 bg-[#1B1B1D] text-xs font-bold text-white whitespace-nowrap cursor-pointer"
                >
                  {copiedId === previewTemplate.id ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      <span className="text-emerald-300">Copied</span>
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
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#F28C28] hover:bg-[#D97716] text-white text-xs font-bold whitespace-nowrap cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Create Similar Website</span>
                </button>

                <button
                  type="button"
                  onClick={() => setPreviewTemplate(null)}
                  aria-label="Close preview"
                  className="p-2 text-[#A6A6A6] hover:text-white hover:bg-white/10 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 min-h-0 bg-[#060608] p-2 sm:p-4 flex items-center justify-center overflow-hidden">
              <div
                className={`h-full bg-[#FFFFFF] border border-white/15 overflow-hidden shadow-2xl transition-all duration-200 ${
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

            <div className="shrink-0 px-4 sm:px-5 py-3 bg-[#141416] border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#A6A6A6]">
              <p className="line-clamp-1">
                <strong className="text-white">Starter Prompt:</strong>{' '}
                {previewTemplate.promptContent}
              </p>
              <span className="text-[11px] text-[#A6A6A6]/80 shrink-0">
                Isolated sandbox preview · Starter template by Shopcart Studio
              </span>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
