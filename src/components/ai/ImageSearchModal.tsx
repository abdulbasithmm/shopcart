import React, { useState, useRef, useEffect } from 'react';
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
  ShoppingCart,
  RefreshCw,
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
import { useCart } from '../../context/CartContext';

interface ImageSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigate: (
    page: PageView,
    params?: { productId?: string; digitalProductId?: string; query?: string }
  ) => void;
}

const NO_MATCH_EXACT_TEXT = "I couldn't find a matching product in Shopcart right now.";

export const ImageSearchModal: React.FC<ImageSearchModalProps> = ({
  isOpen,
  onClose,
  onNavigate,
}) => {
  const { addToCart, addDigitalToCart } = useCart();
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisStage, setAnalysisStage] = useState<'uploading' | 'analyzing' | null>(null);
  const [progressPercent, setProgressPercent] = useState(0);
  const [result, setResult] = useState<ImageSearchResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  if (!isOpen) return null;

  const resetState = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(null);
    setPreviewUrl(null);
    setResult(null);
    setErrorMsg(null);
    setIsAnalyzing(false);
    setAnalysisStage(null);
    setProgressPercent(0);
  };

  const handleClose = () => {
    resetState();
    onClose();
  };

  const stageFileForPreview = (file: File) => {
    setErrorMsg(null);
    setResult(null);

    const allowed = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    if (!allowed.includes(file.type.toLowerCase()) && !['jpg', 'jpeg', 'png', 'webp'].includes(ext)) {
      setErrorMsg('Please upload a JPG, JPEG, PNG, or WEBP image.');
      return;
    }
    if (file.size <= 0 || file.size > 5 * 1024 * 1024) {
      setErrorMsg('Image must be 5 MB or smaller.');
      return;
    }

    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const runSearch = async () => {
    if (!selectedFile || isAnalyzing) return;
    setErrorMsg(null);
    setResult(null);
    setIsAnalyzing(true);
    setAnalysisStage('uploading');
    setProgressPercent(20);

    try {
      const response = await runImageProductSearch(selectedFile, {
        onProgress: (stage, pct) => {
          setAnalysisStage(stage);
          setProgressPercent(pct);
        },
      });
      setResult(response);
      if (!response.success && response.error && response.available !== false) {
        setErrorMsg(response.error);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to analyze this image right now.');
    } finally {
      setIsAnalyzing(false);
      setAnalysisStage(null);
      setProgressPercent(0);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) stageFileForPreview(file);
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) stageFileForPreview(file);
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
                Search by Image
              </h2>
              <p className="text-[11px] text-slate-300">
                Upload or take a photo to find matching products in Shopcart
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
              Privacy-first: Uploaded photos (JPG, JPEG, PNG, WEBP up to 5 MB) are analyzed temporarily in memory and immediately discarded—never permanently stored.
            </span>
          </div>

          {/* Hidden Inputs (File Gallery + Mobile Camera Capture) */}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
            onChange={handleFileChange}
            className="hidden"
          />
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            capture="environment"
            onChange={handleFileChange}
            className="hidden"
          />

          {/* Preview Before Sending OR Upload Zone */}
          {previewUrl && selectedFile ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
              <div className="flex flex-col sm:flex-row items-center gap-3.5 text-left">
                <img
                  src={previewUrl}
                  alt="Selected product preview"
                  className="w-24 h-24 rounded-xl object-cover border border-slate-200 shrink-0 bg-white"
                />
                <div className="flex-1 min-w-0 space-y-1.5 w-full">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold text-slate-900 truncate">{selectedFile.name}</p>
                    <button
                      type="button"
                      onClick={resetState}
                      disabled={isAnalyzing}
                      title="Remove image"
                      aria-label="Remove selected image"
                      className="p-1 rounded-md text-slate-500 hover:text-rose-600 hover:bg-rose-50 cursor-pointer disabled:opacity-40"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    {(selectedFile.size / 1024).toFixed(0)} KB · Ready for visual analysis
                  </p>

                  {isAnalyzing ? (
                    <div className="space-y-1.5 pt-1">
                      <div className="flex items-center justify-between text-[11px] font-semibold text-[#e58400]">
                        <span className="inline-flex items-center gap-1.5">
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>
                            {analysisStage === 'uploading'
                              ? 'Uploading image...'
                              : 'Analyzing image & searching Shopcart catalogue...'}
                          </span>
                        </span>
                        <span className="tabular-nums">{progressPercent}%</span>
                      </div>
                      <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#e58400] transition-all duration-300"
                          style={{ width: `${progressPercent}%` }}
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => void runSearch()}
                        className="px-3.5 py-1.5 rounded-lg bg-[#e58400] hover:bg-[#c76f00] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Search className="w-3.5 h-3.5" />
                        <span>Search Shopcart</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-300 hover:bg-white text-slate-700 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <RefreshCw className="w-3 h-3" />
                        <span>Replace</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => cameraInputRef.current?.click()}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-300 hover:bg-white text-slate-700 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Camera className="w-3 h-3" />
                        <span>Retake</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={`border-2 border-dashed rounded-xl p-5 text-center transition-colors ${
                isDragging
                  ? 'border-[#e58400] bg-amber-50/70'
                  : 'border-slate-300 hover:border-[#e58400] bg-slate-50/50'
              }`}
            >
              <div className="space-y-2.5 py-1">
                <div className="w-11 h-11 rounded-full bg-amber-50 border border-amber-200 text-[#e58400] mx-auto flex items-center justify-center">
                  <Upload className="w-5 h-5" />
                </div>
                <p className="text-sm font-bold text-slate-900">
                  Upload or capture a product photo
                </p>
                <p className="text-xs text-slate-500">
                  Supports JPG, JPEG, PNG, or WEBP · Max 5 MB
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="px-3.5 py-2 rounded-xl bg-[#e58400] hover:bg-[#c76f00] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload Image</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => cameraInputRef.current?.click()}
                    className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>Take Photo</span>
                  </button>
                </div>
              </div>
            </div>
          )}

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
                    {result.error ||
                      result.message ||
                      'Visual analysis is temporarily unavailable. You can still use normal Shopcart catalogue search.'}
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
                  {result.detected.visualDescription && (
                    <p className="text-[11px] text-slate-600 leading-relaxed">
                      {result.detected.visualDescription}
                    </p>
                  )}
                </div>
              )}

              {result.physicalProducts.length === 0 && result.digitalProducts.length === 0 ? (
                <div className="p-4 text-center bg-slate-50 rounded-xl border border-slate-200 space-y-1.5">
                  <p className="text-xs font-bold text-slate-900">
                    {result.noMatchMessage || NO_MATCH_EXACT_TEXT}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Try uploading another photo or use text search by category or budget.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Matching Shopcart Products (
                    {result.physicalProducts.length + result.digitalProducts.length})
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
                          {prod.category} ·{' '}
                          <span className={prod.inStock ? 'text-emerald-600 font-medium' : 'text-rose-600 font-medium'}>
                            {prod.inStock ? 'In Stock' : 'Out of Stock'}
                          </span>
                        </p>
                        <p className="text-xs font-extrabold text-slate-900 mt-0.5 tabular-nums">
                          {formatPrice(prod.price)}
                        </p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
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
                            disabled={!prod.inStock}
                            onClick={() => addToCart(prod, 1)}
                            className="px-2.5 py-1 rounded-lg bg-[#00482b] hover:bg-[#003a22] text-[11px] font-bold text-white inline-flex items-center gap-1 cursor-pointer disabled:opacity-45"
                          >
                            <ShoppingCart className="w-3 h-3" />
                            <span>Add to Cart</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleWhatsAppPhysical(prod)}
                            className="px-2.5 py-1 rounded-lg bg-[#e58400] hover:bg-[#c76f00] text-[11px] font-bold text-white inline-flex items-center gap-1 cursor-pointer"
                          >
                            <MessageCircle className="w-3 h-3" />
                            <span>WhatsApp</span>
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
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              handleClose();
                              onNavigate('digital-product', { digitalProductId: item.id });
                            }}
                            className="px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-50 text-[11px] font-bold text-slate-800 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Layers className="w-3 h-3" />
                            <span>View</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => addDigitalToCart(item, 1)}
                            className="px-2.5 py-1 rounded-lg bg-[#00482b] hover:bg-[#003a22] text-[11px] font-bold text-white inline-flex items-center gap-1 cursor-pointer"
                          >
                            <ShoppingCart className="w-3 h-3" />
                            <span>Add to Cart</span>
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
