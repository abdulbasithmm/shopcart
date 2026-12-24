import React, { useEffect, useMemo, useRef, useState } from 'react';
import { MotionConfig } from 'motion/react';
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  Eye,
  FileText,
  Layers,
  Mail,
  Maximize2,
  MessageCircle,
  Search,
  ShoppingCart,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import {
  AiWorkspaceMode,
  DigitalCategory,
  DigitalProduct,
  PageView,
  StorefrontSection,
  StudioBuilderProjectType,
} from '../types';
import { fetchDigitalCatalog } from '../services/digitalService';
import {
  DEFAULT_DIGITAL_CATEGORIES,
  DEFAULT_DIGITAL_PRODUCTS,
} from '../data/digitalStoreDefaults';
import { formatPrice } from '../utils/format';
import {
  buildDigitalWhatsAppOrderUrl,
  openWhatsAppUrl,
  SHOPCART_WHATSAPP_BASE_URL,
  SHOPCART_WHATSAPP_NUMBER_DISPLAY,
} from '../utils/whatsapp';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useCart } from '../context/CartContext';
import { DigitalInteractiveDemos } from '../components/digital/DigitalInteractiveDemos';
import {
  AmbientEditorialGlow,
  CurvedSectionDivider,
  DeckSpreadCard,
  EditorialScrollProgress,
  FocusSettlePanel,
  HeroEntrance,
  HeroScrollParallax,
  ParallaxPillarCard,
  ScrollRevealBand,
  SectionHeaderReveal,
} from '../components/common/ScrollAnimations';

interface DigitalStorePageProps {
  initialCategoryId?: string;
  onNavigate: (
    page: PageView,
    params?: {
      digitalProductId?: string;
      digitalCategoryId?: string;
      category?: string;
      section?: StorefrontSection;
      aiMode?: AiWorkspaceMode;
      builderType?: StudioBuilderProjectType;
      builderSeed?: string;
    }
  ) => void;
}

type SortOption = 'featured' | 'price-low' | 'price-high' | 'newest';
type EditorialPanelKey = 'hero' | 'products' | 'featured' | 'contact';

function getValidatedPurchaseUrl(raw?: string): string | null {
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

function openExternalPurchaseUrl(url: string) {
  const safe = getValidatedPurchaseUrl(url);
  if (!safe || typeof document === 'undefined') return;
  const anchor = document.createElement('a');
  anchor.href = safe;
  anchor.target = '_blank';
  anchor.rel = 'noopener noreferrer';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

export const DigitalStorePage: React.FC<DigitalStorePageProps> = ({
  initialCategoryId = 'all',
  onNavigate,
}) => {
  const { user } = useAuth();
  const { showToast } = useToast();
  const { addDigitalToCart, isInDigitalCart, getDigitalCartQuantity, openCartDrawer } = useCart();

  const [categories, setCategories] = useState<DigitalCategory[]>(DEFAULT_DIGITAL_CATEGORIES);
  const [products, setProducts] = useState<DigitalProduct[]>(DEFAULT_DIGITAL_PRODUCTS);
  const [isLoading, setIsLoading] = useState(true);

  const [selectedCategoryId, setSelectedCategoryId] = useState<string>(initialCategoryId || 'all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('featured');
  const [contactInput, setContactInput] = useState('');

  useEffect(() => {
    setSelectedCategoryId(initialCategoryId || 'all');
  }, [initialCategoryId]);

  const [previewProductId, setPreviewProductId] = useState<string>(
    DEFAULT_DIGITAL_PRODUCTS[0]?.id || ''
  );
  const [previewImageIdx, setPreviewImageIdx] = useState(0);
  const [lightboxImage, setLightboxImage] = useState<{ url: string; title: string } | null>(null);

  const productsPanelRef = useRef<HTMLElement | null>(null);
  const catalogSectionRef = useRef<HTMLElement | null>(null);
  const featuredPanelRef = useRef<HTMLElement | null>(null);
  const previewSectionRef = useRef<HTMLElement | null>(null);
  const contactPanelRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    let active = true;
    setIsLoading(true);
    fetchDigitalCatalog()
      .then((res) => {
        if (!active) return;
        setCategories(res.categories);
        setProducts(res.products);
        if (res.products.length > 0) {
          setPreviewProductId((prev) =>
            res.products.some((p) => p.id === prev) ? prev : res.products[0].id
          );
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of products) {
      counts.set(p.categoryId, (counts.get(p.categoryId) || 0) + 1);
    }
    return counts;
  }, [products]);

  const visibleCategories = useMemo(
    () => categories.filter((c) => c.isActive && (categoryCounts.get(c.id) || 0) > 0),
    [categories, categoryCounts]
  );

  // Panel 2 (BEAT RECORDS "RECORDS" 3-Square Showcase): Top 3 real active digital products
  const primaryShowcase = useMemo(() => {
    const sorted = [...products].sort((a, b) => {
      if (a.isFeatured !== b.isFeatured) return a.isFeatured ? -1 : 1;
      return a.displayOrder - b.displayOrder;
    });
    return sorted.slice(0, 3);
  }, [products]);

  // Panel 3 (BEAT RECORDS "ARTISTS" 3-Square Showcase): Next 3 real digital products (or remaining)
  const secondaryShowcase = useMemo(() => {
    const sorted = [...products].sort((a, b) => {
      if (a.isFeatured !== b.isFeatured) return a.isFeatured ? -1 : 1;
      return a.displayOrder - b.displayOrder;
    });
    if (sorted.length >= 6) return sorted.slice(3, 6);
    if (sorted.length > 3) return sorted.slice(sorted.length - 3);
    return sorted.slice(0, 3);
  }, [products]);

  const activePreviewProduct = useMemo(() => {
    return products.find((p) => p.id === previewProductId) || products[0] || null;
  }, [products, previewProductId]);

  useEffect(() => {
    setPreviewImageIdx(0);
  }, [activePreviewProduct?.id]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = products.filter((item) => {
      if (selectedCategoryId !== 'all' && item.categoryId !== selectedCategoryId) {
        return false;
      }
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.tagline.toLowerCase().includes(q) ||
        item.shortDescription.toLowerCase().includes(q) ||
        item.categoryName.toLowerCase().includes(q) ||
        item.fileFormat.toLowerCase().includes(q)
      );
    });

    const sorted = [...list];
    if (sortBy === 'price-low') {
      sorted.sort((a, b) => a.price - b.price);
    } else if (sortBy === 'price-high') {
      sorted.sort((a, b) => b.price - a.price);
    } else if (sortBy === 'newest') {
      sorted.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    } else {
      sorted.sort((a, b) => {
        if (a.isFeatured !== b.isFeatured) return a.isFeatured ? -1 : 1;
        return a.displayOrder - b.displayOrder;
      });
    }
    return sorted;
  }, [products, selectedCategoryId, searchQuery, sortBy]);

  const scrollToRef = (ref: React.RefObject<HTMLElement | null>) => {
    ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleSelectPreview = (productId: string, scrollToPreview = false) => {
    setPreviewProductId(productId);
    setPreviewImageIdx(0);
    if (scrollToPreview && previewSectionRef.current) {
      previewSectionRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleAddToCart = (product: DigitalProduct) => {
    if (!isInDigitalCart(product.id)) {
      addDigitalToCart(product, 1);
      showToast(`Added "${product.title}" to Digital Cart`, 'success');
    }
    openCartDrawer('digital');
  };

  const handleWhatsAppOrder = (product: DigitalProduct) => {
    const url = buildDigitalWhatsAppOrderUrl({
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
    openWhatsAppUrl(url);
  };

  const handleBuyNow = (product: DigitalProduct) => {
    const validUrl = getValidatedPurchaseUrl(product.purchaseUrl);
    if (validUrl) {
      openExternalPurchaseUrl(validUrl);
      return;
    }
    handleWhatsAppOrder(product);
  };

  const handleConnectSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const note = contactInput.trim();
    const message = note
      ? `Hello Shopcart Digital, I would like to connect regarding: ${note}`
      : 'Hello Shopcart Digital, I would like to know more about your digital products and website templates.';
    openWhatsAppUrl(`${SHOPCART_WHATSAPP_BASE_URL}?text=${encodeURIComponent(message)}`);
  };

  const previewGallery = useMemo(() => {
    if (!activePreviewProduct) return [];
    const imgs = activePreviewProduct.previewImages?.filter(Boolean) || [];
    return imgs.length > 0 ? imgs : [activePreviewProduct.coverImage].filter(Boolean);
  }, [activePreviewProduct]);

  /**
   * BEAT RECORDS signature panel top bar: stacked monogram on left, 3 links on right
   * with active panel highlighted in Shopcart Orange (#F28C28).
   */
  const renderPanelTopBar = (active: EditorialPanelKey) => (
    <div className="w-full max-w-6xl mx-auto px-5 sm:px-8 pt-6 sm:pt-8 flex items-center justify-between">
      <button
        type="button"
        onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
        className="flex flex-col text-left leading-[0.88] font-black text-[13px] tracking-[0.14em] text-white hover:text-[#F28C28] transition-colors cursor-pointer select-none"
        aria-label="Shopcart Digital top"
      >
        <span>SC</span>
        <span className="text-[#F28C28]">DG</span>
      </button>

      <nav aria-label="Digital sections" className="flex items-center gap-5 sm:gap-9 text-xs sm:text-[13px] font-medium">
        <button
          type="button"
          onClick={() => scrollToRef(productsPanelRef)}
          className={`transition-colors cursor-pointer ${
            active === 'products' ? 'text-[#F28C28] font-semibold' : 'text-white/80 hover:text-white'
          }`}
        >
          Products
        </button>
        <button
          type="button"
          onClick={() => scrollToRef(featuredPanelRef)}
          className={`transition-colors cursor-pointer ${
            active === 'featured' ? 'text-[#F28C28] font-semibold' : 'text-white/80 hover:text-white'
          }`}
        >
          Featured
        </button>
        <button
          type="button"
          onClick={() => scrollToRef(contactPanelRef)}
          className={`transition-colors cursor-pointer ${
            active === 'contact' ? 'text-[#F28C28] font-semibold' : 'text-white/80 hover:text-white'
          }`}
        >
          Contact
        </button>
      </nav>
    </div>
  );

  /**
   * BEAT RECORDS signature left vertical scroll cue + right social/action icons.
   */
  const renderPanelSideRails = (onScrollNext?: () => void) => (
    <>
      <button
        type="button"
        onClick={onScrollNext}
        aria-label="Scroll to next section"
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
        <button
          type="button"
          onClick={() => onNavigate('studio', { section: 'studio' })}
          aria-label="Shopcart Studio"
          className="hover:text-[#F28C28] transition-colors cursor-pointer"
        >
          <Sparkles className="w-3.5 h-3.5" />
        </button>
        <a
          href="mailto:basithmm08@gmail.com"
          aria-label="Email Shopcart"
          className="hover:text-[#F28C28] transition-colors"
        >
          <Mail className="w-3.5 h-3.5" />
        </a>
      </div>
    </>
  );

  /**
   * BEAT RECORDS square showcase card replaced with real Shopcart digital product artwork
   * + direct Add to Cart & Preview/Details controls.
   */
  const renderSquareShowcaseCard = (
    item: DigitalProduct,
    isCenter: boolean,
    mode: 'details' | 'preview'
  ) => {
    const priceLabel = item.price === 0 ? 'Free' : formatPrice(item.price);
    const cartQty = getDigitalCartQuantity(item.id);

    return (
      <article
        key={`${mode}-${item.id}`}
        className={`group relative overflow-hidden rounded-3xl bg-[#141416] border transition-all duration-300 ${
          isCenter
            ? 'border-[#F28C28]/55 md:scale-[1.08] md:z-10 shadow-[0_32px_80px_-24px_rgba(0,0,0,0.98)]'
            : 'border-white/10 hover:border-[#F28C28]/60 md:scale-[0.90] md:opacity-90 md:hover:opacity-100 shadow-[0_20px_55px_-22px_rgba(0,0,0,0.92)]'
        }`}
      >
        <div className="aspect-square w-full overflow-hidden bg-[#0B0B0D] relative">
          <button
            type="button"
            onClick={() =>
              mode === 'preview'
                ? handleSelectPreview(item.id, true)
                : onNavigate('digital-product', { digitalProductId: item.id, section: 'digital' })
            }
            className="block w-full h-full cursor-pointer"
            aria-label={mode === 'preview' ? `Preview ${item.title}` : `View ${item.title}`}
          >
            <img
              src={item.coverImage}
              alt={item.title}
              referrerPolicy="no-referrer"
              loading="lazy"
              className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.05]"
            />
          </button>

          {/* Deep dark bottom editorial scrim for crisp typography & controls */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#060608] via-[#060608]/55 to-transparent"
          />

          <div className="absolute inset-x-0 bottom-0 p-3.5 sm:p-4 space-y-2.5">
            <div>
              <div className="flex items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-[0.14em]">
                <span className="text-[#F28C28] truncate">{item.categoryName}</span>
                <span className="text-white font-extrabold tabular-nums shrink-0">
                  {priceLabel}
                </span>
              </div>
              <h3
                onClick={() =>
                  onNavigate('digital-product', { digitalProductId: item.id, section: 'digital' })
                }
                className="text-sm sm:text-base font-extrabold text-white mt-0.5 line-clamp-1 cursor-pointer hover:text-[#F28C28] transition-colors"
              >
                {item.title}
              </h3>
            </div>

            {/* Direct Product Actions on the Square Card */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleAddToCart(item)}
                className={`flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl text-[11px] font-bold transition-colors cursor-pointer ${
                  cartQty > 0
                    ? 'bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 hover:bg-emerald-500/30'
                    : 'bg-[#F28C28] hover:bg-[#D97716] text-white'
                }`}
              >
                <ShoppingCart className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{cartQty > 0 ? `In Cart (${cartQty})` : 'Add to Cart'}</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  mode === 'preview'
                    ? handleSelectPreview(item.id, true)
                    : onNavigate('digital-product', { digitalProductId: item.id, section: 'digital' })
                }
                aria-label={mode === 'preview' ? `Preview ${item.title}` : `View details for ${item.title}`}
                className="px-2.5 py-2 rounded-xl bg-[#1B1B1D]/90 hover:bg-[#2A2A2E] border border-white/15 text-white text-[11px] font-bold transition-colors cursor-pointer shrink-0 inline-flex items-center gap-1"
              >
                {mode === 'preview' ? (
                  <>
                    <Eye className="w-3.5 h-3.5 text-[#F28C28]" />
                    <span>Preview</span>
                  </>
                ) : (
                  <>
                    <span>Details</span>
                    <ArrowUpRight className="w-3 h-3 text-[#F28C28]" />
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </article>
    );
  };

  return (
    <MotionConfig reducedMotion="user">
    <div className="editorial-dark min-h-screen bg-[#060608] text-white pb-24 md:pb-0">
      <EditorialScrollProgress />
      {/* =====================================================================
          PANEL 1: BEAT RECORDS HERO (Pure Black Centered Poster)
         ===================================================================== */}
      <section className="relative min-h-[72vh] sm:min-h-[78vh] flex flex-col justify-between bg-[#060608] editorial-atmosphere border-b border-white/[0.08] overflow-hidden">
        <AmbientEditorialGlow className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[560px] h-[360px] rounded-full bg-[#F28C28]/[0.07] blur-[110px]" />
        {renderPanelTopBar('hero')}

        <HeroScrollParallax className="relative z-10 max-w-4xl mx-auto px-5 sm:px-8 py-16 sm:py-20 text-center space-y-6 my-auto">
          <div className="space-y-6">
          <HeroEntrance delay={0.04}>
            <div className="flex flex-col items-center leading-none select-none">
              <h1 className="text-5xl sm:text-7xl lg:text-[92px] font-black tracking-[-0.04em] text-white uppercase">
                SHOPCART
              </h1>
              <span className="text-2xl sm:text-4xl lg:text-[46px] font-light tracking-[0.34em] text-white/90 uppercase mt-2 pl-[0.34em]">
                DIGITAL
              </span>
            </div>
          </HeroEntrance>

          <HeroEntrance delay={0.14}>
            <p className="text-xs sm:text-sm lg:text-base text-[#A6A6A6] tracking-wide max-w-xl mx-auto">
              Website Templates, Playbooks &amp; Instant Digital Releases
            </p>
          </HeroEntrance>

          {/* Compact Minimal Search + Explore Action */}
          <HeroEntrance delay={0.22}>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5 pt-3 max-w-lg mx-auto">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#F28C28] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') scrollToRef(catalogSectionRef);
                }}
                placeholder="Search templates, eBooks, courses..."
                aria-label="Search digital products"
                className="w-full pl-11 pr-9 py-3 rounded-2xl bg-white/[0.04] backdrop-blur-sm border border-white/15 focus:border-[#F28C28] focus:outline-none text-xs sm:text-sm text-white placeholder:text-[#A6A6A6]/70 transition-colors"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-full text-[#A6A6A6] hover:text-white hover:bg-white/10 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => scrollToRef(catalogSectionRef)}
              className="px-6 py-3 rounded-2xl bg-[#F28C28] hover:bg-[#D97716] text-white text-xs sm:text-sm font-bold tracking-wide transition-all hover:scale-[1.02] active:scale-[0.98] shrink-0 cursor-pointer shadow-[0_10px_30px_-10px_rgba(242,140,40,0.65)]"
            >
              Explore Products
            </button>
          </div>
          </HeroEntrance>
          </div>
        </HeroScrollParallax>

        <div className="h-8 sm:h-10" aria-hidden="true" />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#060608] to-transparent"
        />
        {renderPanelSideRails(() => scrollToRef(productsPanelRef))}
      </section>

      {/* =====================================================================
          PANEL 2: BEAT RECORDS "RECORDS" PANEL — 3-SQUARE REAL PRODUCTS SHOWCASE
         ===================================================================== */}
      {primaryShowcase.length > 0 && (
        <section
          ref={productsPanelRef}
          className="relative min-h-[72vh] flex flex-col justify-between bg-[#060608] editorial-atmosphere border-b border-white/[0.08] overflow-hidden"
        >
          {renderPanelTopBar('products')}

          <div className="relative z-10 w-full max-w-5xl mx-auto px-5 sm:px-8 py-12 sm:py-16 my-auto">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 md:gap-5 lg:gap-7 items-center">
              {primaryShowcase.map((item, idx) => {
                const pos = idx === 0 ? 'left' : idx === 1 ? 'center' : 'right';
                return (
                  <DeckSpreadCard key={`deck-${item.id}`} position={pos}>
                    {renderSquareShowcaseCard(item, primaryShowcase.length === 3 && idx === 1, 'details')}
                  </DeckSpreadCard>
                );
              })}
            </div>

            <SectionHeaderReveal className="mt-10 sm:mt-14 max-w-xl mx-auto text-center space-y-4">
              <h2 className="text-3xl sm:text-4xl lg:text-[42px] font-black tracking-[0.06em] uppercase text-white">
                PRODUCTS
              </h2>
              <p className="text-xs sm:text-sm text-[#A6A6A6] leading-relaxed">
                Curated website templates, eBooks, creator toolkits, and digital downloads built for
                immediate delivery. Add any release straight to your cart or open full details.
              </p>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => scrollToRef(catalogSectionRef)}
                  className="inline-flex items-center justify-center gap-2 px-8 py-2.5 rounded-full bg-[#1B1B1D] hover:bg-[#F28C28] border border-white/15 hover:border-[#F28C28] text-white text-xs sm:text-sm font-semibold tracking-wide transition-colors cursor-pointer min-h-[42px]"
                >
                  <span>View Products</span>
                </button>
              </div>
            </SectionHeaderReveal>
          </div>

          <CurvedSectionDivider fill="#0A0A0C" className="relative z-10 -mb-px" />
          {renderPanelSideRails(() => scrollToRef(catalogSectionRef))}
        </section>
      )}

      {/* =====================================================================
          FULL FILTERABLE DIGITAL CATALOG GRID (Real Active Products)
         ===================================================================== */}
      <section
        ref={catalogSectionRef}
        id="digital-catalog"
        className="bg-[#0A0A0C] border-b border-white/[0.08] py-14 sm:py-18"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <ScrollRevealBand>
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-white/10">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-[#F28C28]">
                Digital Library
              </p>
              <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-white mt-1">
                All Digital Products &amp; Templates
              </h2>
            </div>

            <div className="flex items-center gap-2.5 self-start md:self-auto">
              <SlidersHorizontal className="w-4 h-4 text-[#F28C28] shrink-0" />
              <label htmlFor="digital-sort" className="text-xs font-semibold text-[#A6A6A6]">
                Sort
              </label>
              <select
                id="digital-sort"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                className="text-xs sm:text-sm font-semibold rounded-xl bg-[#141416] border border-white/15 px-3.5 py-2 text-white focus:outline-none focus:border-[#F28C28] cursor-pointer"
              >
                <option value="featured">Featured First</option>
                <option value="newest">Newest Releases</option>
                <option value="price-low">Price: Low to High</option>
                <option value="price-high">Price: High to Low</option>
              </select>
            </div>
          </div>

          {/* Dynamic Category Filter Bar */}
          <div
            role="tablist"
            aria-label="Filter digital products by category"
            data-no-swipe="true"
            className="flex items-center gap-2 overflow-x-auto py-5 no-scrollbar"
          >
            <button
              type="button"
              role="tab"
              aria-selected={selectedCategoryId === 'all'}
              onClick={() => setSelectedCategoryId('all')}
              className={`shrink-0 px-4 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer min-h-[38px] ${
                selectedCategoryId === 'all'
                  ? 'bg-[#F28C28] text-white border-[#F28C28] shadow-[0_8px_24px_-10px_rgba(242,140,40,0.75)]'
                  : 'bg-[#141416] text-[#A6A6A6] border-white/10 hover:border-[#F28C28]/60 hover:text-white'
              }`}
            >
              All Digital <span className="ml-1 opacity-80 tabular-nums">({products.length})</span>
            </button>

            {visibleCategories.map((cat) => {
              const count = categoryCounts.get(cat.id) || 0;
              const isActive = selectedCategoryId === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setSelectedCategoryId(cat.id)}
                  className={`shrink-0 px-4 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer min-h-[38px] ${
                    isActive
                      ? 'bg-[#F28C28] text-white border-[#F28C28] shadow-[0_8px_24px_-10px_rgba(242,140,40,0.75)]'
                      : 'bg-[#141416] text-[#A6A6A6] border-white/10 hover:border-[#F28C28]/60 hover:text-white'
                  }`}
                >
                  {cat.name} <span className="ml-1 opacity-80 tabular-nums">({count})</span>
                </button>
              );
            })}
          </div>
          </ScrollRevealBand>

          {/* Product Grid */}
          {isLoading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 mt-2">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="rounded-3xl bg-[#141416] border border-white/10 overflow-hidden animate-pulse"
                >
                  <div className="aspect-[4/3] bg-white/[0.06]" />
                  <div className="p-5 space-y-3">
                    <div className="h-3 w-1/3 rounded-full bg-white/10" />
                    <div className="h-5 w-3/4 rounded-full bg-white/15" />
                    <div className="h-4 w-full rounded-full bg-white/[0.08]" />
                    <div className="h-10 w-full rounded-xl bg-white/10 mt-4" />
                  </div>
                </div>
              ))}
            </div>
          ) : filteredProducts.length === 0 ? (
            <div className="rounded-3xl bg-[#141416] border border-white/10 p-10 text-center mt-2 space-y-3">
              <Layers className="w-10 h-10 text-[#F28C28]/70 mx-auto" />
              <h3 className="text-lg font-bold text-white">No digital products match your filter</h3>
              <p className="text-sm text-[#A6A6A6]">
                Try switching categories or clearing your search query.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSelectedCategoryId('all');
                  setSearchQuery('');
                }}
                className="mt-2 px-5 py-2.5 rounded-xl bg-[#F28C28] hover:bg-[#D97716] text-white text-sm font-bold transition-colors cursor-pointer"
              >
                Reset Filters
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 mt-2">
              {filteredProducts.map((item) => {
                const savingsPct =
                  item.originalPrice > item.price && item.price > 0
                    ? Math.round(((item.originalPrice - item.price) / item.originalPrice) * 100)
                    : 0;
                const isSelectedForPreview = activePreviewProduct?.id === item.id;
                const tierLabel = item.price === 0 ? 'Free' : 'Paid';
                const cartQty = getDigitalCartQuantity(item.id);

                return (
                  <article
                    key={item.id}
                    className={`group rounded-3xl bg-[#141416] border overflow-hidden flex flex-col transition-all duration-300 hover:-translate-y-1.5 shadow-[0_18px_46px_-24px_rgba(0,0,0,0.95)] ${
                      isSelectedForPreview
                        ? 'border-[#F28C28]/80 shadow-[0_22px_54px_-22px_rgba(242,140,40,0.28)]'
                        : 'border-white/10 hover:border-[#F28C28]/60'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        onNavigate('digital-product', {
                          digitalProductId: item.id,
                          section: 'digital',
                        })
                      }
                      className="relative aspect-[4/3] w-full overflow-hidden bg-[#0B0B0D] border-b border-white/[0.08] cursor-pointer block text-left"
                      aria-label={`View details for ${item.title}`}
                    >
                      <img
                        src={item.coverImage}
                        alt={item.title}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                      />
                    </button>

                    <div className="p-5 flex-1 flex flex-col">
                      <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#F28C28] truncate">
                        {item.categoryName} · {item.fileFormat} · {tierLabel}
                      </p>

                      <h3
                        onClick={() =>
                          onNavigate('digital-product', {
                            digitalProductId: item.id,
                            section: 'digital',
                          })
                        }
                        className="text-lg font-extrabold text-white mt-1.5 leading-snug cursor-pointer group-hover:text-[#F28C28] transition-colors line-clamp-2"
                      >
                        {item.title}
                      </h3>

                      <p className="text-sm text-[#A6A6A6] mt-2 leading-relaxed line-clamp-2 flex-1">
                        {item.shortDescription}
                      </p>

                      <div className="mt-4 pt-3.5 border-t border-white/[0.08] flex items-center justify-between gap-2">
                        <div className="flex items-baseline gap-2 tabular-nums">
                          <span className="text-xl font-extrabold text-white">
                            {item.price === 0 ? 'Free' : formatPrice(item.price)}
                          </span>
                          {item.originalPrice > item.price && item.price > 0 && (
                            <span className="text-xs text-[#A6A6A6] line-through">
                              {formatPrice(item.originalPrice)}
                            </span>
                          )}
                          {savingsPct > 0 && (
                            <span className="text-xs font-bold text-[#F28C28]">
                              Save {savingsPct}%
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] font-semibold text-[#A6A6A6] shrink-0">
                          Available
                        </span>
                      </div>

                      <div className="mt-4 grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => handleSelectPreview(item.id, true)}
                          className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-[#0B0B0D] hover:bg-[#1E1E22] border border-white/10 text-white text-xs font-bold transition-colors cursor-pointer min-h-[40px]"
                        >
                          <Eye className="w-3.5 h-3.5 text-[#F28C28] shrink-0" />
                          <span>View Preview</span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            onNavigate('digital-product', {
                              digitalProductId: item.id,
                              section: 'digital',
                            })
                          }
                          className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-[#0B0B0D] hover:bg-[#1E1E22] border border-white/10 text-white text-xs font-bold transition-colors cursor-pointer min-h-[40px]"
                        >
                          <span>View Details</span>
                          <ArrowRight className="w-3.5 h-3.5 text-[#A6A6A6] shrink-0" />
                        </button>
                      </div>

                      <div className="mt-2 grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => handleAddToCart(item)}
                          className={`inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border text-xs font-bold transition-colors cursor-pointer min-h-[42px] ${
                            cartQty > 0
                              ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/20'
                              : 'border-[#F28C28]/50 bg-[#F28C28]/10 hover:bg-[#F28C28]/20 text-[#F28C28]'
                          }`}
                        >
                          <ShoppingCart className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">
                            {cartQty > 0 ? `In Cart (${cartQty})` : 'Add to Cart'}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleBuyNow(item)}
                          className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-[#F28C28] hover:bg-[#D97716] text-xs font-bold text-white transition-colors cursor-pointer min-h-[42px]"
                        >
                          <span>Buy Now</span>
                          <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* =====================================================================
          PANEL 3: BEAT RECORDS "ARTISTS" PANEL — 3-SQUARE FEATURED SHOWCASE
         ===================================================================== */}
      {secondaryShowcase.length > 0 && (
        <section
          ref={featuredPanelRef}
          className="relative min-h-[72vh] flex flex-col justify-between bg-[#060608] editorial-atmosphere border-b border-white/[0.08] overflow-hidden"
        >
          {renderPanelTopBar('featured')}

          <div className="relative z-10 w-full max-w-5xl mx-auto px-5 sm:px-8 py-12 sm:py-16 my-auto">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 md:gap-5 lg:gap-7 items-center">
              {secondaryShowcase.map((item, idx) => (
                <ParallaxPillarCard
                  key={`parallax-${item.id}`}
                  offset={idx === 1 ? -16 : 16}
                  delay={idx * 0.08}
                >
                  {renderSquareShowcaseCard(item, secondaryShowcase.length === 3 && idx === 1, 'preview')}
                </ParallaxPillarCard>
              ))}
            </div>

            <SectionHeaderReveal className="mt-10 sm:mt-14 max-w-xl mx-auto text-center space-y-4">
              <h2 className="text-3xl sm:text-4xl lg:text-[42px] font-black tracking-[0.06em] uppercase text-white">
                FEATURED
              </h2>
              <p className="text-xs sm:text-sm text-[#A6A6A6] leading-relaxed">
                Explore interactive previews, included download manifests, format compatibility, and
                commercial licensing across Shopcart&apos;s featured digital catalog.
              </p>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => scrollToRef(previewSectionRef)}
                  className="inline-flex items-center justify-center gap-2 px-8 py-2.5 rounded-full bg-[#1B1B1D] hover:bg-[#F28C28] border border-white/15 hover:border-[#F28C28] text-white text-xs sm:text-sm font-semibold tracking-wide transition-colors cursor-pointer min-h-[42px]"
                >
                  <span>Inspect Preview</span>
                </button>
              </div>
            </SectionHeaderReveal>
          </div>

          <CurvedSectionDivider fill="#0A0A0C" className="relative z-10 -mb-px" />
          {renderPanelSideRails(() => scrollToRef(previewSectionRef))}
        </section>
      )}

      {/* =====================================================================
          INTERACTIVE DIGITAL PREVIEW INSPECTOR
         ===================================================================== */}
      {activePreviewProduct && (
        <section
          ref={previewSectionRef}
          className="bg-[#0A0A0C] border-b border-white/[0.08] py-14 sm:py-18"
        >
          <ScrollRevealBand className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="editorial-curved-surface border border-white/10 overflow-hidden shadow-[0_28px_72px_-28px_rgba(0,0,0,0.95)]">
              <div className="px-5 sm:px-8 py-6 bg-[#18181B] border-b border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-[#F28C28]">
                    Interactive Preview Area
                  </p>
                  <h2 className="text-xl sm:text-2xl font-black text-white mt-1">
                    Inspect Inside Before You Order
                  </h2>
                </div>
                <p className="text-xs sm:text-sm text-[#A6A6A6] max-w-md">
                  Switch between real digital releases below to inspect preview screens, included
                  files, format compatibility, and licensing.
                </p>
              </div>

              {/* Switcher Rail */}
              <div
                data-no-swipe="true"
                className="px-4 sm:px-8 py-3.5 bg-[#08080A] border-b border-white/[0.08] flex items-center gap-2.5 overflow-x-auto no-scrollbar"
              >
                {products.map((prod) => {
                  const selected = prod.id === activePreviewProduct.id;
                  return (
                    <button
                      key={prod.id}
                      type="button"
                      onClick={() => handleSelectPreview(prod.id, false)}
                      className={`shrink-0 flex items-center gap-2.5 px-3 py-2 rounded-2xl border text-left transition-all cursor-pointer ${
                        selected
                          ? 'bg-[#18181B] border-[#F28C28] text-white'
                          : 'bg-[#111114] border-white/[0.08] hover:border-white/25 text-[#A6A6A6] hover:text-white'
                      }`}
                    >
                      <img
                        src={prod.coverImage}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="w-10 h-8 rounded-lg object-cover shrink-0 bg-[#060608]"
                      />
                      <div className="min-w-0 max-w-[180px]">
                        <div className="text-xs font-bold truncate">{prod.title}</div>
                        <div className="text-[10px] text-[#A6A6A6] truncate">
                          {prod.categoryName} · {prod.fileFormat}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Preview Split */}
              <div className="p-5 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-7 lg:gap-9 items-start">
                <div className="lg:col-span-6 space-y-3.5">
                  <div className="relative aspect-[4/3] w-full rounded-2xl overflow-hidden bg-[#060608] border border-white/10">
                    <img
                      src={previewGallery[previewImageIdx] || activePreviewProduct.coverImage}
                      alt={activePreviewProduct.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setLightboxImage({
                          url: previewGallery[previewImageIdx] || activePreviewProduct.coverImage,
                          title: activePreviewProduct.title,
                        })
                      }
                      className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#060608]/90 hover:bg-[#F28C28] border border-white/15 hover:border-[#F28C28] text-white text-xs font-bold transition-colors cursor-pointer"
                    >
                      <Maximize2 className="w-3.5 h-3.5" />
                      <span>Expand Preview</span>
                    </button>
                  </div>

                  {previewGallery.length > 1 && (
                    <div className="flex items-center gap-2.5 overflow-x-auto no-scrollbar">
                      {previewGallery.map((imgUrl, idx) => (
                        <button
                          key={`${activePreviewProduct.id}-thumb-${idx}`}
                          type="button"
                          onClick={() => setPreviewImageIdx(idx)}
                          className={`relative w-20 aspect-[4/3] rounded-xl overflow-hidden border-2 shrink-0 cursor-pointer transition-all ${
                            previewImageIdx === idx
                              ? 'border-[#F28C28]'
                              : 'border-white/10 opacity-70 hover:opacity-100'
                          }`}
                        >
                          <img
                            src={imgUrl}
                            alt={`Preview ${idx + 1}`}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        </button>
                      ))}
                    </div>
                  )}

                  {activePreviewProduct.previewSummary && (
                    <p className="text-xs sm:text-sm text-[#A6A6A6] rounded-2xl bg-[#0B0B0D] border border-white/10 px-4 py-3 leading-relaxed">
                      {activePreviewProduct.previewSummary}
                    </p>
                  )}
                </div>

                <div className="lg:col-span-6 space-y-5">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-[0.14em] text-[#F28C28]">
                      {activePreviewProduct.categoryName} · {activePreviewProduct.fileFormat}
                      {activePreviewProduct.version ? ` · ${activePreviewProduct.version}` : ''}
                    </p>
                    <h3 className="text-2xl font-extrabold text-white mt-1.5">
                      {activePreviewProduct.title}
                    </h3>
                    <p className="text-sm text-[#A6A6A6] mt-2 leading-relaxed">
                      {activePreviewProduct.fullDescription || activePreviewProduct.shortDescription}
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-3 text-xs sm:text-sm rounded-2xl bg-[#0B0B0D] p-4 border border-white/10">
                    <div>
                      <div className="text-[11px] uppercase tracking-wider text-[#A6A6A6] font-semibold">
                        Format &amp; Size
                      </div>
                      <div className="font-bold text-white mt-0.5 tabular-nums">
                        {activePreviewProduct.fileFormat}
                        {activePreviewProduct.fileSize ? ` (${activePreviewProduct.fileSize})` : ''}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] uppercase tracking-wider text-[#A6A6A6] font-semibold">
                        License
                      </div>
                      <div className="font-bold text-white mt-0.5">
                        {activePreviewProduct.licenseType}
                      </div>
                    </div>
                    <div className="col-span-2 pt-2.5 border-t border-white/[0.08]">
                      <div className="text-[11px] uppercase tracking-wider text-[#A6A6A6] font-semibold">
                        Compatibility
                      </div>
                      <div className="font-medium text-white/90 mt-0.5">
                        {activePreviewProduct.compatibility}
                      </div>
                    </div>
                  </div>

                  {activePreviewProduct.includedFiles.length > 0 && (
                    <div>
                      <h4 className="text-xs font-bold uppercase tracking-wider text-[#A6A6A6] mb-2.5 flex items-center gap-1.5">
                        <FileText className="w-4 h-4 text-[#F28C28]" />
                        Included Download Files
                      </h4>
                      <ul className="space-y-1.5">
                        {activePreviewProduct.includedFiles.map((fileEntry, idx) => (
                          <li
                            key={idx}
                            className="text-xs sm:text-sm text-white/85 flex items-start gap-2 font-mono rounded-xl bg-[#0B0B0D] px-3.5 py-2 border border-white/[0.08]"
                          >
                            <Check className="w-4 h-4 text-[#F28C28] shrink-0 mt-0.5" />
                            <span className="break-all">{fileEntry}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {activePreviewProduct.previewHighlights.length > 0 && (
                    <div>
                      <h4 className="text-xs font-bold uppercase tracking-wider text-[#A6A6A6] mb-2">
                        Inside Highlights
                      </h4>
                      <ul className="space-y-1.5">
                        {activePreviewProduct.previewHighlights.map((hl, idx) => (
                          <li
                            key={idx}
                            className="text-xs sm:text-sm text-[#A6A6A6] flex items-start gap-2"
                          >
                            <Check className="w-3.5 h-3.5 text-[#F28C28] mt-1 shrink-0" />
                            <span>{hl}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <div className="pt-4 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-baseline gap-2.5 tabular-nums">
                      <span className="text-2xl font-extrabold text-white">
                        {activePreviewProduct.price === 0
                          ? 'Free'
                          : formatPrice(activePreviewProduct.price)}
                      </span>
                      {activePreviewProduct.originalPrice > activePreviewProduct.price &&
                        activePreviewProduct.price > 0 && (
                          <span className="text-sm text-[#A6A6A6] line-through">
                            {formatPrice(activePreviewProduct.originalPrice)}
                          </span>
                        )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => handleAddToCart(activePreviewProduct)}
                        className={`inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
                          getDigitalCartQuantity(activePreviewProduct.id) > 0
                            ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/20'
                            : 'border-[#F28C28]/50 bg-[#F28C28]/10 hover:bg-[#F28C28]/20 text-[#F28C28]'
                        }`}
                      >
                        <ShoppingCart className="w-4 h-4 shrink-0" />
                        <span>
                          {getDigitalCartQuantity(activePreviewProduct.id) > 0
                            ? `In Cart (${getDigitalCartQuantity(activePreviewProduct.id)})`
                            : 'Add to Cart'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleBuyNow(activePreviewProduct)}
                        className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#F28C28] hover:bg-[#D97716] text-white text-xs sm:text-sm font-bold transition-colors cursor-pointer"
                      >
                        <MessageCircle className="w-4 h-4 shrink-0" />
                        <span>Buy Now</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          onNavigate('digital-product', {
                            digitalProductId: activePreviewProduct.id,
                            section: 'digital',
                          })
                        }
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#1B1B1D] hover:bg-[#262629] border border-white/15 text-white text-xs sm:text-sm font-bold transition-colors cursor-pointer"
                      >
                        <span>Full Details</span>
                        <ArrowRight className="w-4 h-4 shrink-0" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </ScrollRevealBand>
        </section>
      )}

      {/* Interactive Working Live Demos */}
      <DigitalInteractiveDemos
        onLaunchBuilder={(prompt, type = 'website') =>
          onNavigate('studio-builder', {
            section: 'studio',
            aiMode: 'builder',
            builderType: type,
            builderSeed: prompt,
          })
        }
      />

      {/* =====================================================================
          PANEL 4: EXACT BEAT RECORDS "BEAT ME / CONTACT" PANEL
         ===================================================================== */}
      <section
        ref={contactPanelRef}
        className="relative min-h-[72vh] flex flex-col justify-between bg-[#060608] editorial-contact-atmosphere overflow-hidden"
      >
        {renderPanelTopBar('contact')}

        <FocusSettlePanel className="relative z-10 max-w-2xl mx-auto px-5 sm:px-8 py-14 sm:py-20 text-center my-auto space-y-8">
          <div className="space-y-4">
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-[0.12em] uppercase text-white">
              SHOPCART DIGITAL
            </h2>
            <p className="text-xs sm:text-sm text-[#A6A6A6] leading-relaxed">
              Shopcart Digital is our curated catalog of website templates, creator playbooks,
              masterclasses, and instant-download software assets crafted for real business and
              creative workflows.
            </p>
            <p className="text-xs sm:text-sm text-[#A6A6A6] leading-relaxed">
              Need custom template modifications, bundle recommendations, or direct order support?
              Send your enquiry below to connect straight with our team on WhatsApp, or explore{' '}
              <button
                type="button"
                onClick={() => onNavigate('studio', { section: 'studio' })}
                className="text-[#F28C28] hover:underline font-semibold cursor-pointer"
              >
                Shopcart Studio
              </button>{' '}
              for custom website builds.
            </p>
          </div>

          {/* Exact BEAT RECORDS CONTACT Inline Bar */}
          <div className="space-y-4 pt-2">
            <h3 className="text-sm sm:text-base font-bold tracking-[0.18em] uppercase text-white">
              CONTACT
            </h3>
            <form
              onSubmit={handleConnectSubmit}
              className="flex flex-col sm:flex-row items-stretch justify-center gap-3 max-w-md mx-auto"
            >
              <input
                type="text"
                value={contactInput}
                onChange={(e) => setContactInput(e.target.value)}
                placeholder="Enter your email or enquiry..."
                aria-label="Enter your email or enquiry"
                className="flex-1 px-5 py-2.5 rounded-full bg-white/[0.03] border border-white/20 focus:border-[#F28C28] focus:outline-none text-xs sm:text-sm text-white placeholder:text-[#A6A6A6]/65 transition-colors"
              />
              <button
                type="submit"
                className="px-7 py-2.5 rounded-full bg-[#F28C28]/15 hover:bg-[#F28C28] border border-[#F28C28] text-white text-xs sm:text-sm font-semibold tracking-wide transition-colors cursor-pointer shrink-0"
              >
                Connect
              </button>
            </form>
          </div>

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
        {renderPanelSideRails(() => window.scrollTo({ top: 0, behavior: 'smooth' }))}
      </section>

      {/* Lightbox Modal for Full-Resolution Preview */}
      {lightboxImage && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={lightboxImage.title}
          onClick={() => setLightboxImage(null)}
          className="fixed inset-0 z-50 bg-black/90 backdrop-blur-xs flex items-center justify-center p-4 sm:p-8"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-4xl w-full rounded-3xl bg-[#141416] overflow-hidden border border-white/15 shadow-2xl"
          >
            <div className="flex items-center justify-between px-5 py-3.5 bg-[#18181B] border-b border-white/10 text-white">
              <span className="text-sm font-bold truncate">{lightboxImage.title}</span>
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                aria-label="Close preview"
                className="p-1.5 rounded-full text-[#A6A6A6] hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="aspect-[4/3] w-full bg-[#060608]">
              <img
                src={lightboxImage.url}
                alt={lightboxImage.title}
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
    </MotionConfig>
  );
};
