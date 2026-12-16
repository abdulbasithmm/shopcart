import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  FileCode2,
  FileText,
  Layers,
  Maximize2,
  MessageCircle,
  Share2,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import { DigitalProduct, PageView, StorefrontSection } from '../types';
import { fetchDigitalCatalog, fetchDigitalProductById } from '../services/digitalService';
import { DEFAULT_DIGITAL_PRODUCTS } from '../data/digitalStoreDefaults';
import { formatPrice } from '../utils/format';
import {
  buildDigitalWhatsAppOrderUrl,
  openWhatsAppUrl,
  SHOPCART_WHATSAPP_NUMBER_DISPLAY,
} from '../utils/whatsapp';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useCart } from '../context/CartContext';
import { recordDigitalBrowsingSignal } from '../utils/recommendations';
import { trackStorefrontEvent } from '../services/analyticsService';

interface DigitalProductDetailPageProps {
  productId: string;
  onNavigate: (
    page: PageView,
    params?: {
      digitalProductId?: string;
      section?: StorefrontSection;
    }
  ) => void;
}

type DetailTab = 'overview' | 'files' | 'specs';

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

export const DigitalProductDetailPage: React.FC<DigitalProductDetailPageProps> = ({
  productId,
  onNavigate,
}) => {
  const { user } = useAuth();
  const { showToast } = useToast();
  const { addDigitalToCart, isInDigitalCart, getDigitalCartQuantity, openCartDrawer } = useCart();

  const [product, setProduct] = useState<DigitalProduct | null>(
    () => DEFAULT_DIGITAL_PRODUCTS.find((p) => p.id === productId || p.slug === productId) || null
  );
  const [allProducts, setAllProducts] = useState<DigitalProduct[]>(DEFAULT_DIGITAL_PRODUCTS);
  const [isLoading, setIsLoading] = useState(true);
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [activeTab, setActiveTab] = useState<DetailTab>('overview');
  const [deliveryEmail, setDeliveryEmail] = useState(user?.email || '');
  const [lightboxOpen, setLightboxOpen] = useState(false);

  useEffect(() => {
    if (user?.email && !deliveryEmail) {
      setDeliveryEmail(user.email);
    }
  }, [user?.email, deliveryEmail]);

  useEffect(() => {
    let active = true;
    setIsLoading(true);
    setActiveImageIdx(0);
    setActiveTab('overview');

    Promise.all([fetchDigitalProductById(productId), fetchDigitalCatalog()])
      .then(([found, catalog]) => {
        if (!active) return;
        setAllProducts(catalog.products);
        if (found) {
          setProduct(found);
        } else {
          const fallbackMatch =
            catalog.products.find((p) => p.id === productId || p.slug === productId) || null;
          setProduct(fallbackMatch);
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [productId]);

  useEffect(() => {
    if (!product) return;
    recordDigitalBrowsingSignal(product.id, product.categoryName);
    trackStorefrontEvent({
      eventType: 'digital_view',
      entityId: product.id,
      entityLabel: product.title,
      category: product.categoryName,
      page: 'digital-product',
    });
  }, [product?.id]);

  const galleryImages = useMemo(() => {
    if (!product) return [];
    const list = product.previewImages?.filter(Boolean) || [];
    return list.length > 0 ? list : [product.coverImage].filter(Boolean);
  }, [product]);

  const relatedProducts = useMemo(() => {
    if (!product) return [];
    const sameCategory = allProducts.filter(
      (p) => p.id !== product.id && p.categoryId === product.categoryId
    );
    const others = allProducts.filter(
      (p) => p.id !== product.id && p.categoryId !== product.categoryId
    );
    return [...sameCategory, ...others].slice(0, 3);
  }, [allProducts, product]);

  const validPurchaseUrl = useMemo(
    () => getValidatedPurchaseUrl(product?.purchaseUrl),
    [product?.purchaseUrl]
  );

  const handleOpenPurchaseLink = () => {
    if (!product || !validPurchaseUrl) return;
    openExternalPurchaseUrl(validPurchaseUrl);
  };

  const handleAddToCart = () => {
    if (!product) return;
    if (!isInDigitalCart(product.id)) {
      addDigitalToCart(product, 1);
      showToast(`Added "${product.title}" to Digital Cart`, 'success');
    }
    openCartDrawer('digital');
  };

  const handleOrderOnWhatsApp = () => {
    if (!product) return;
    trackStorefrontEvent({
      eventType: 'whatsapp_click',
      entityId: product.id,
      entityLabel: product.title,
      category: product.categoryName,
      page: 'digital-product',
    });
    const url = buildDigitalWhatsAppOrderUrl({
      productId: product.id,
      title: product.title,
      categoryName: product.categoryName,
      fileFormat: product.fileFormat,
      version: product.version,
      licenseType: product.licenseType,
      price: product.price,
      customerName: user?.name,
      customerEmail: deliveryEmail.trim() || user?.email,
    });
    showToast(`Opening WhatsApp enquiry for ${product.title}`, 'info');
    openWhatsAppUrl(url);
  };

  const handleShare = async () => {
    if (!product) return;
    const shareUrl =
      typeof window !== 'undefined'
        ? `${window.location.origin}/digital/${encodeURIComponent(product.id)}`
        : '';
    try {
      if (navigator.share) {
        await navigator.share({
          title: product.title,
          text: product.tagline || product.shortDescription,
          url: shareUrl,
        });
        return;
      }
      if (navigator.clipboard && shareUrl) {
        await navigator.clipboard.writeText(shareUrl);
        showToast('Digital product link copied!', 'success');
      }
    } catch {
      // User dismissed share sheet
    }
  };

  if (isLoading && !product) {
    return (
      <div className="editorial-dark min-h-screen bg-[#0B0B0D]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 animate-pulse space-y-6">
          <div className="h-5 w-44 bg-white/10 rounded-lg" />
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            <div className="lg:col-span-7 aspect-[4/3] bg-[#1B1B1D] rounded-2xl" />
            <div className="lg:col-span-5 h-96 bg-[#1B1B1D] rounded-2xl" />
          </div>
        </div>
      </div>
    );
  }

  if (!product) {
    return (
      <div className="editorial-dark min-h-screen bg-[#0B0B0D] text-white">
        <div className="max-w-xl mx-auto px-4 py-20 text-center">
          <Layers className="w-12 h-12 text-[#F28C28]/70 mx-auto mb-3" />
          <h1 className="text-2xl font-bold text-white">Digital product not found</h1>
          <p className="text-sm text-[#A6A6A6] mt-2">
            This digital item may have been moved or removed.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('digital', { section: 'digital' })}
            className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#F28C28] text-white text-sm font-bold hover:bg-[#D97716] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Digital Products</span>
          </button>
        </div>
      </div>
    );
  }

  const savingsPct =
    product.originalPrice > product.price && product.price > 0
      ? Math.round(((product.originalPrice - product.price) / product.originalPrice) * 100)
      : 0;
  const cartQty = getDigitalCartQuantity(product.id);

  return (
    <div className="editorial-dark min-h-screen bg-[#0B0B0D] text-white pb-24 md:pb-20 overflow-x-hidden">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-5 sm:pt-8">
        {/* Clean Editorial Breadcrumb */}
        <div className="flex items-center justify-between gap-2 mb-6 min-w-0">
          <button
            type="button"
            onClick={() => onNavigate('digital', { section: 'digital' })}
            className="inline-flex items-center gap-1.5 sm:gap-2 text-xs sm:text-sm font-semibold text-[#A6A6A6] hover:text-white transition-colors cursor-pointer min-w-0 truncate"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span className="truncate">Digital Products</span>
            <span className="text-white/25 shrink-0">/</span>
            <span className="text-[#F28C28] truncate">{product.categoryName}</span>
          </button>

          <button
            type="button"
            onClick={handleShare}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#151515] border border-white/15 hover:border-[#F28C28]/60 text-xs font-semibold text-white cursor-pointer shrink-0 transition-colors"
          >
            <Share2 className="w-3.5 h-3.5 text-[#F28C28]" />
            <span>Share</span>
          </button>
        </div>

        {/* Main Detail Split Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-start">
          {/* LEFT: Large Cover Gallery + Tabbed Contents & Specs */}
          <div className="lg:col-span-7 space-y-5 sm:space-y-6 min-w-0">
            <div className="bg-[#1B1B1D] rounded-2xl border border-white/10 overflow-hidden shadow-[0_24px_60px_-28px_rgba(0,0,0,0.9)]">
              <div className="relative aspect-[4/3] w-full bg-[#151515] overflow-hidden">
                <img
                  src={galleryImages[activeImageIdx] || product.coverImage}
                  alt={product.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <button
                  type="button"
                  onClick={() => setLightboxOpen(true)}
                  className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0B0B0D]/90 hover:bg-[#F28C28] border border-white/15 hover:border-[#F28C28] text-white text-xs font-semibold backdrop-blur-xs transition-colors cursor-pointer"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                  <span>Full Preview</span>
                </button>
              </div>

              {galleryImages.length > 1 && (
                <div
                  data-no-swipe="true"
                  className="p-3 bg-[#151515] border-t border-white/10 flex items-center gap-2.5 overflow-x-auto no-scrollbar"
                >
                  {galleryImages.map((url, idx) => (
                    <button
                      key={`gallery-${idx}`}
                      type="button"
                      onClick={() => setActiveImageIdx(idx)}
                      className={`w-16 sm:w-20 aspect-[4/3] rounded-lg overflow-hidden border-2 shrink-0 cursor-pointer transition-all ${
                        activeImageIdx === idx
                          ? 'border-[#F28C28]'
                          : 'border-white/10 opacity-70 hover:opacity-100'
                      }`}
                    >
                      <img
                        src={url}
                        alt={`Preview ${idx + 1}`}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Structured Content Tabs */}
            <div className="bg-[#151515] rounded-2xl border border-white/10 overflow-hidden">
              <div
                data-no-swipe="true"
                className="flex border-b border-white/10 bg-[#1B1B1D] overflow-x-auto no-scrollbar"
              >
                {(
                  [
                    { id: 'overview', label: 'Overview' },
                    {
                      id: 'files',
                      label: `Included Files (${product.includedFiles.length})`,
                    },
                    { id: 'specs', label: 'Format & License' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`shrink-0 px-4 sm:px-6 py-3.5 text-xs sm:text-sm font-bold border-b-2 whitespace-nowrap transition-colors cursor-pointer ${
                      activeTab === tab.id
                        ? 'border-[#F28C28] text-white bg-[#151515]'
                        : 'border-transparent text-[#A6A6A6] hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="p-5 sm:p-7 min-w-0">
                {activeTab === 'overview' && (
                  <div className="space-y-5 min-w-0">
                    <p className="text-sm sm:text-base text-white/90 leading-relaxed break-words whitespace-pre-line">
                      {product.fullDescription || product.shortDescription}
                    </p>

                    {product.previewSummary && (
                      <div className="bg-[#0B0B0D] border border-[#F28C28]/30 rounded-xl p-4 text-xs sm:text-sm text-[#A6A6A6] break-words">
                        <span className="font-bold text-[#F28C28]">Preview Note: </span>
                        {product.previewSummary}
                      </div>
                    )}

                    {product.previewHighlights.length > 0 && (
                      <div>
                        <h3 className="text-xs font-bold uppercase tracking-wider text-[#A6A6A6] mb-3">
                          What You Get Inside
                        </h3>
                        <ul className="space-y-2.5">
                          {product.previewHighlights.map((item, idx) => (
                            <li
                              key={idx}
                              className="flex items-start gap-2.5 text-xs sm:text-sm text-white/85 break-words"
                            >
                              <CheckCircle2 className="w-4 h-4 text-[#F28C28] shrink-0 mt-0.5" />
                              <span className="min-w-0">{item}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}

                {activeTab === 'files' && (
                  <div className="space-y-3 min-w-0">
                    <p className="text-xs sm:text-sm text-[#A6A6A6]">
                      Included digital files in this release:
                    </p>
                    {product.includedFiles.length > 0 ? (
                      <ul className="space-y-2">
                        {product.includedFiles.map((fileItem, idx) => (
                          <li
                            key={idx}
                            className="flex items-start gap-2.5 text-xs sm:text-sm font-mono text-white/90 bg-[#0B0B0D] border border-white/[0.08] rounded-xl px-3.5 py-2.5 min-w-0"
                          >
                            <FileText className="w-4 h-4 text-[#F28C28] shrink-0 mt-0.5" />
                            <span className="break-all min-w-0">{fileItem}</span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-sm text-[#A6A6A6]">
                        Digital bundle packaged in {product.fileFormat} format.
                      </p>
                    )}
                  </div>
                )}

                {activeTab === 'specs' && (
                  <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-sm">
                    <div className="bg-[#0B0B0D] rounded-xl p-3.5 border border-white/[0.08] min-w-0">
                      <dt className="text-[11px] uppercase tracking-wider text-[#A6A6A6] font-semibold">
                        File Format
                      </dt>
                      <dd className="font-semibold text-white mt-1 break-words">
                        {product.fileFormat}
                      </dd>
                    </div>
                    <div className="bg-[#0B0B0D] rounded-xl p-3.5 border border-white/[0.08] min-w-0">
                      <dt className="text-[11px] uppercase tracking-wider text-[#A6A6A6] font-semibold">
                        Package Size
                      </dt>
                      <dd className="font-semibold text-white mt-1 tabular-nums break-words">
                        {product.fileSize || 'Cloud Digital Package'}
                      </dd>
                    </div>
                    <div className="bg-[#0B0B0D] rounded-xl p-3.5 border border-white/[0.08] min-w-0">
                      <dt className="text-[11px] uppercase tracking-wider text-[#A6A6A6] font-semibold">
                        Release Version
                      </dt>
                      <dd className="font-semibold text-white mt-1 break-words">
                        {product.version}
                      </dd>
                    </div>
                    <div className="bg-[#0B0B0D] rounded-xl p-3.5 border border-white/[0.08] min-w-0">
                      <dt className="text-[11px] uppercase tracking-wider text-[#A6A6A6] font-semibold">
                        License Type
                      </dt>
                      <dd className="font-semibold text-white mt-1 break-words">
                        {product.licenseType}
                      </dd>
                    </div>
                    <div className="sm:col-span-2 bg-[#0B0B0D] rounded-xl p-3.5 border border-white/[0.08] min-w-0">
                      <dt className="text-[11px] uppercase tracking-wider text-[#A6A6A6] font-semibold">
                        Compatibility
                      </dt>
                      <dd className="font-medium text-white/90 mt-1 break-words">
                        {product.compatibility || 'Desktop & Mobile'}
                      </dd>
                    </div>
                  </dl>
                )}
              </div>
            </div>
          </div>

          {/* RIGHT: Sticky Digital Purchase & Verified Access Card */}
          <aside className="lg:col-span-5 lg:sticky lg:top-24 min-w-0">
            <div className="bg-[#1B1B1D] rounded-2xl border border-white/10 shadow-[0_24px_60px_-28px_rgba(0,0,0,0.9)] p-5 sm:p-7 space-y-5">
              <div className="min-w-0">
                <div className="inline-flex items-center gap-1.5 text-[11px] sm:text-xs font-bold uppercase tracking-[0.14em] text-[#F28C28] flex-wrap">
                  <FileCode2 className="w-3.5 h-3.5 shrink-0" />
                  <span className="break-words">
                    {product.categoryName} · {product.fileFormat}
                    {product.version ? ` · ${product.version}` : ''} ·{' '}
                    {product.price === 0 ? 'Free' : 'Paid'}
                  </span>
                </div>
                <h1 className="text-xl sm:text-3xl font-black text-white mt-2 leading-snug break-words">
                  {product.title}
                </h1>
                {product.tagline && (
                  <p className="text-xs sm:text-sm text-[#A6A6A6] mt-2 leading-relaxed break-words">
                    {product.tagline}
                  </p>
                )}
              </div>

              {/* Tabular Price Row */}
              <div className="flex flex-wrap items-baseline gap-2.5 sm:gap-3 pt-3 border-t border-white/10 tabular-nums">
                <span className="text-2xl sm:text-3xl font-extrabold text-white">
                  {product.price === 0 ? 'Free' : formatPrice(product.price)}
                </span>
                {product.originalPrice > product.price && product.price > 0 && (
                  <span className="text-sm sm:text-base text-[#A6A6A6] line-through">
                    {formatPrice(product.originalPrice)}
                  </span>
                )}
                {savingsPct > 0 && (
                  <span className="text-xs sm:text-sm font-bold text-[#F28C28]">
                    Save {savingsPct}%
                  </span>
                )}
              </div>

              {/* PRIMARY PURCHASE ACTION */}
              {validPurchaseUrl ? (
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={handleOpenPurchaseLink}
                    className="w-full inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl bg-[#F28C28] hover:bg-[#D97716] text-white text-sm sm:text-base font-bold transition-colors cursor-pointer min-h-[48px]"
                  >
                    <Sparkles className="w-4 h-4 shrink-0" />
                    <span>Buy Now / Get Product</span>
                    <ExternalLink className="w-4 h-4 shrink-0" />
                  </button>
                  <p className="text-[11px] text-[#A6A6A6] text-center">
                    Opens the verified product purchase link in a new tab.
                  </p>
                </div>
              ) : (
                <div className="p-3.5 rounded-xl bg-[#0B0B0D] border border-white/10 text-xs text-[#A6A6A6] flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 text-[#F28C28] shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <p className="font-bold text-white">Direct WhatsApp Ordering Available</p>
                    <p className="mt-0.5 leading-relaxed">
                      Add this release to your Digital Cart or place an instant order with our team
                      on WhatsApp below.
                    </p>
                  </div>
                </div>
              )}

              {/* ADD TO CART ACTION */}
              <button
                type="button"
                onClick={handleAddToCart}
                className={`w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl border text-sm font-bold transition-colors cursor-pointer min-h-[46px] ${
                  cartQty > 0
                    ? 'border-emerald-500/40 bg-emerald-500/15 hover:bg-emerald-500/20 text-emerald-300'
                    : 'border-[#F28C28]/50 bg-[#F28C28]/10 hover:bg-[#F28C28]/20 text-[#F28C28]'
                }`}
              >
                <ShoppingCart className="w-4 h-4 shrink-0" />
                <span>
                  {cartQty > 0 ? `In Digital Cart (${cartQty}) — Edit Cart` : 'Add to Cart'}
                </span>
              </button>

              {/* WhatsApp Order Section */}
              <div className="pt-3 border-t border-white/10 space-y-3">
                <div className="space-y-1.5">
                  <label
                    htmlFor="digital-delivery-email"
                    className="block text-xs font-semibold text-[#A6A6A6]"
                  >
                    Email for Digital Delivery / Enquiry (optional)
                  </label>
                  <input
                    id="digital-delivery-email"
                    type="email"
                    value={deliveryEmail}
                    onChange={(e) => setDeliveryEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0B0D] border border-white/15 text-sm text-white placeholder:text-[#A6A6A6]/60 focus:outline-none focus:border-[#F28C28]"
                  />
                </div>

                <button
                  type="button"
                  onClick={handleOrderOnWhatsApp}
                  className={`w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl text-sm font-bold transition-colors cursor-pointer min-h-[46px] ${
                    validPurchaseUrl
                      ? 'bg-[#151515] hover:bg-[#242428] text-white border border-white/15'
                      : 'bg-[#F28C28] hover:bg-[#D97716] text-white'
                  }`}
                >
                  <MessageCircle className="w-4 h-4 shrink-0" />
                  <span>{validPurchaseUrl ? 'Enquire on WhatsApp' : 'Buy Now via WhatsApp'}</span>
                </button>

                <p className="text-[11px] text-[#A6A6A6] text-center tabular-nums">
                  WhatsApp support &amp; enquiries: {SHOPCART_WHATSAPP_NUMBER_DISPLAY}
                </p>
              </div>

              {/* Digital Release Details */}
              <div className="pt-4 border-t border-white/10 space-y-2.5 text-xs sm:text-sm text-[#A6A6A6]">
                <div className="flex items-start gap-2.5">
                  <Zap className="w-4 h-4 text-[#F28C28] shrink-0 mt-0.5" />
                  <span className="break-words">{product.deliveryNote}</span>
                </div>
                <div className="flex items-start gap-2.5">
                  <Layers className="w-4 h-4 text-[#F28C28] shrink-0 mt-0.5" />
                  <span className="break-words">
                    Digital product · No physical shipping · Format: {product.fileFormat}
                  </span>
                </div>
                <div className="flex items-start gap-2.5">
                  <ShieldCheck className="w-4 h-4 text-[#F28C28] shrink-0 mt-0.5" />
                  <span className="break-words">License: {product.licenseType}</span>
                </div>
              </div>
            </div>
          </aside>
        </div>

        {/* Related Digital Releases */}
        {relatedProducts.length > 0 && (
          <section className="mt-14 pt-10 border-t border-white/10">
            <div className="flex items-center justify-between gap-4 mb-6">
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#F28C28]">
                  More Digital Releases
                </p>
                <h2 className="text-lg sm:text-2xl font-black text-white mt-1">
                  Continue Exploring
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('digital', { section: 'digital' })}
                className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-[#F28C28] hover:text-white transition-colors cursor-pointer shrink-0"
              >
                <span>View All</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {relatedProducts.map((rel) => (
                <article
                  key={rel.id}
                  onClick={() =>
                    onNavigate('digital-product', {
                      digitalProductId: rel.id,
                      section: 'digital',
                    })
                  }
                  className="group bg-[#1B1B1D] rounded-2xl border border-white/10 hover:border-[#F28C28]/60 overflow-hidden cursor-pointer transition-all min-w-0"
                >
                  <div className="aspect-[4/3] w-full overflow-hidden bg-[#151515]">
                    <img
                      src={rel.coverImage}
                      alt={rel.title}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                    />
                  </div>
                  <div className="p-4 min-w-0">
                    <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#F28C28] truncate">
                      {rel.categoryName} · {rel.fileFormat}
                    </p>
                    <h3 className="text-base font-extrabold text-white mt-1 line-clamp-1 group-hover:text-[#F28C28] transition-colors">
                      {rel.title}
                    </h3>
                    <div className="mt-2 flex items-baseline gap-2 tabular-nums">
                      <span className="text-base font-extrabold text-white">
                        {rel.price === 0 ? 'Free' : formatPrice(rel.price)}
                      </span>
                      {rel.originalPrice > rel.price && rel.price > 0 && (
                        <span className="text-xs text-[#A6A6A6] line-through">
                          {formatPrice(rel.originalPrice)}
                        </span>
                      )}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}
      </div>

      {/* Fullscreen Lightbox */}
      {lightboxOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={product.title}
          onClick={() => setLightboxOpen(false)}
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-xs flex items-center justify-center p-4 sm:p-8"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-4xl w-full bg-[#151515] rounded-2xl overflow-hidden border border-white/15 shadow-2xl"
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-white/10 gap-2 bg-[#1B1B1D]">
              <span className="text-sm font-semibold text-white truncate">{product.title}</span>
              <button
                type="button"
                onClick={() => setLightboxOpen(false)}
                aria-label="Close preview"
                className="p-1.5 rounded-lg text-[#A6A6A6] hover:text-white hover:bg-white/10 cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="aspect-[4/3] w-full bg-[#0B0B0D]">
              <img
                src={galleryImages[activeImageIdx] || product.coverImage}
                alt={product.title}
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
