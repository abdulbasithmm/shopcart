import React, { useState, useRef } from 'react';
import {
  Camera,
  Upload,
  X,
  Loader2,
  AlertCircle,
  ShieldCheck,
  ExternalLink,
  MessageCircle,
  Layers,
  Search,
} from 'lucide-react';
import { DigitalProduct, PageView, Product } from '../../types';
import { ImageSearchResponse, runImageProductSearch } from '../../services/aiService';
import { ProductImage } from '../common/ProductImage';
import { formatPrice } from '../../utils/format';
import {
  buildDigitalWhatsAppOrderUrl,
  openWhatsAppUrl,
  resolveProductPageUrl,
  SHOPCART_WHATSAPP_BASE_URL,
} from '../../utils/whatsapp';
import { trackStorefrontEvent } from '../../services/analyticsService';

interface ImageSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigate: (
    page: PageView,
    params?: { productId?: string; digitalProductId?: string; query?: string }
  ) => void;
}

export const ImageSearchModal: React.FC<ImageSearchModalProps> = ({
  isOpen,
  onClose,
  onNavigate,
}) => {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [result, setResult] = useState<ImageSearchResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  const resetState = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setResult(null);
    setErrorMsg(null);
    setIsAnalyzing(false);
  };

  const handleClose = () => {
    resetState();
    onClose();
  };

  const processFile = async (file: File) => {
    setErrorMsg(null);
    setResult(null);

    const allowed = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    if (!allowed.includes(file.type.toLowerCase()) && !['jpg', 'jpeg', 'png', 'webp'].includes(ext)) {
      setErrorMsg('Please upload a JPG, PNG, or WEBP image.');
      return;
    }
    if (file.size <= 0 || file.size > 4 * 1024 * 1024) {
      setErrorMsg('Image must be 4 MB or smaller.');
      return;
    }

    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(URL.createObjectURL(file));
    setIsAnalyzing(true);

    try {
      const response = await runImageProductSearch(file);
      setResult(response);
      if (!response.success && response.error) {
        setErrorMsg(response.error);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to analyze this image right now.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) processFile(file);
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) processFile(file);
  };

  const handleWhatsAppPhysical = (prod: Product) => {
    trackStorefrontEvent({
      eventType: 'whatsapp_click',
      entityId: prod.id,
      entityLabel: prod.name,
      category: prod.category,
      page: 'image-search',
    });
    const productUrl = resolveProductPageUrl({ productId: prod.id });
    const msg = [
      'SHOPCART – VISUAL SEARCH ENQUIRY',
      '',
      `Product: ${prod.name}`,
      `Price: ${formatPrice(prod.price)}`,
      `Product Link: ${productUrl}`,
      '',
      'Please confirm availability and ordering details.',
    ].join('\n');
    openWhatsAppUrl(`${SHOPCART_WHATSAPP_BASE_URL}?text=${encodeURIComponent(msg)}`);
  };

  const handleWhatsAppDigital = (item: DigitalProduct) => {
    trackStorefrontEvent({
      eventType: 'whatsapp_click',
      entityId: item.id,
      entityLabel: item.title,
      category: item.categoryName,
      page: 'image-search',
    });
    openWhatsAppUrl(
      buildDigitalWhatsAppOrderUrl({
        productId: item.id,
        title: item.title,
        categoryName: item.categoryName,
        fileFormat: item.fileFormat,
        version: item.version,
        licenseType: item.licenseType,
        price: item.price,
      })
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
      onClick={handleClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl max-h-[90vh] bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden"
      >
        {/* Modal Header */}
        <div className="px-4 sm:px-5 py-3.5 bg-[#2e3338] text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#e58400] flex items-center justify-center">
              <Camera className="w-4 h-4 text-white" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold leading-tight">
                AI Visual Product Search
              </h2>
              <p className="text-[11px] text-slate-300">
                Upload a photo to find similar items in Shopcart
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close visual search"
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-4">
          {/* Privacy Notice */}
          <div className="flex items-start gap-2 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-600">
            <ShieldCheck className="w-4 h-4 text-[#e58400] shrink-0 mt-0.5" />
            <span>
              Privacy-first: Uploaded photos (JPG, PNG, WEBP up to 4 MB) are analyzed temporarily in memory and immediately discarded—never permanently stored.
            </span>
          </div>

          {/* Upload / Drag-and-Drop Zone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            className={`border-2 border-dashed rounded-xl p-5 text-center transition-colors cursor-pointer ${
              isDragging
                ? 'border-[#e58400] bg-amber-50/70'
                : 'border-slate-300 hover:border-[#e58400] bg-slate-50/50'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleFileChange}
              className="hidden"
            />

            {previewUrl ? (
              <div className="flex flex-col sm:flex-row items-center gap-4 text-left">
                <img
                  src={previewUrl}
                  alt="Uploaded search preview"
                  className="w-24 h-24 rounded-xl object-cover border border-slate-200 shrink-0 bg-white"
                />
                <div className="flex-1 min-w-0 space-y-1.5">
                  <p className="text-xs font-bold text-slate-900">
                    {isAnalyzing ? 'Analyzing your photo...' : 'Photo uploaded'}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Click here or drop another image to run a new search.
                  </p>
                  {isAnalyzing && (
                    <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#e58400]">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Matching with Shopcart catalog...</span>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-2 py-2">
                <div className="w-11 h-11 rounded-full bg-amber-50 border border-amber-200 text-[#e58400] mx-auto flex items-center justify-center">
                  <Upload className="w-5 h-5" />
                </div>
                <p className="text-sm font-bold text-slate-900">
                  Tap to upload or drop a product photo
                </p>
                <p className="text-xs text-slate-500">
                  Supports JPG, PNG, or WEBP · Max 4 MB
                </p>
              </div>
            )}
          </div>

          {/* Error Notice */}
          {errorMsg && (
            <div className="flex items-start gap-2.5 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Honest Unavailable Notice (Never Fakes Visual Matches) */}
          {result && result.available === false && (
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 space-y-2.5">
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div>
                  <p className="text-xs font-bold text-slate-900">
                    AI Image Search is currently unavailable
                  </p>
                  <p className="text-xs text-slate-700 mt-1 leading-relaxed">
                    {result.message ||
                      'Visual search requires server-side AI vision to be configured. You can use Smart Text Search in the header to find products by name, category, or INR budget.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  handleClose();
                  onNavigate('shop');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#e58400] hover:bg-[#c76f00] text-white text-xs font-bold cursor-pointer"
              >
                <Search className="w-3.5 h-3.5" />
                <span>Browse Shop Catalog</span>
              </button>
            </div>
          )}

          {/* Real Vision Results */}
          {result && result.available && result.success && (
            <div className="space-y-3">
              {result.detected && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-bold text-slate-900">Detected:</span>
                    <span className="text-slate-700">{result.detected.item}</span>
                    {result.detected.category && (
                      <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                        {result.detected.category}
                      </span>
                    )}
                  </div>
                  {result.detected.keywords.length > 0 && (
                    <p className="text-[11px] text-slate-500">
                      Keywords: {result.detected.keywords.join(', ')}
                    </p>
                  )}
                </div>
              )}

              {result.physicalProducts.length === 0 && result.digitalProducts.length === 0 ? (
                <div className="p-4 text-center bg-slate-50 rounded-xl border border-slate-200 space-y-1.5">
                  <p className="text-xs font-bold text-slate-900">
                    No close matches found in our current catalog
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Try uploading a clearer product photo or use Smart Search by category or budget.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Matching Shopcart Products ({result.physicalProducts.length + result.digitalProducts.length})
                  </h3>

                  {result.physicalProducts.map((prod) => (
                    <div
                      key={prod.id}
                      className="flex items-center gap-3 p-2.5 rounded-xl border border-slate-200 hover:border-amber-300 bg-white"
                    >
                      <div className="w-16 h-16 rounded-lg overflow-hidden bg-slate-50 border border-slate-200 shrink-0">
                        <ProductImage product={prod} size="sm" showBadge={false} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-bold text-slate-900 line-clamp-1">{prod.name}</p>
                        <p className="text-[11px] text-slate-500 truncate">
                          {prod.brand} · {prod.category}
                        </p>
                        <p className="text-xs font-extrabold text-slate-900 mt-0.5 tabular-nums">
                          {formatPrice(prod.price)}
                        </p>
                        <div className="mt-1.5 flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              handleClose();
                              onNavigate('product', { productId: prod.id });
                            }}
                            className="px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-50 text-[11px] font-bold text-slate-800 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <ExternalLink className="w-3 h-3" />
                            <span>View</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleWhatsAppPhysical(prod)}
                            className="px-2.5 py-1 rounded-lg bg-[#e58400] hover:bg-[#c76f00] text-[11px] font-bold text-white inline-flex items-center gap-1 cursor-pointer"
                          >
                            <MessageCircle className="w-3 h-3" />
                            <span>Order on WhatsApp</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}

                  {result.digitalProducts.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center gap-3 p-2.5 rounded-xl border border-amber-200 bg-white"
                    >
                      <img
                        src={item.coverImage}
                        alt={item.title}
                        className="w-16 h-16 rounded-lg object-cover shrink-0 bg-slate-900"
                      />
                      <div className="flex-1 min-w-0">
                        <span className="text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">
                          Digital · {item.fileFormat}
                        </span>
                        <p className="text-xs font-bold text-slate-900 line-clamp-1 mt-0.5">
                          {item.title}
                        </p>
                        <p className="text-xs font-extrabold text-slate-900 tabular-nums">
                          {formatPrice(item.price)}
                        </p>
                        <div className="mt-1.5 flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              handleClose();
                              onNavigate('digital-product', { digitalProductId: item.id });
                            }}
                            className="px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-50 text-[11px] font-bold text-slate-800 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Layers className="w-3 h-3" />
                            <span>View Digital</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleWhatsAppDigital(item)}
                            className="px-2.5 py-1 rounded-lg bg-[#e58400] hover:bg-[#c76f00] text-[11px] font-bold text-white inline-flex items-center gap-1 cursor-pointer"
                          >
                            <MessageCircle className="w-3 h-3" />
                            <span>WhatsApp</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
