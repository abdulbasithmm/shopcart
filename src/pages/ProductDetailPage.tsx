import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Star,
  ShoppingBag,
  Heart,
  Truck,
  RotateCcw,
  ShieldCheck,
  Check,
  ChevronRight,
  ArrowRight,
  Share2,
  ThumbsUp,
  MessageSquare,
  MessageCircle,
  ZoomIn,
  X,
  Maximize2,
  Sliders,
  Sparkles,
  Award,
  Layers,
  HelpCircle,
  CheckCircle2,
  LogIn,
  AlertCircle,
  Loader2,
  Edit3,
} from 'lucide-react';
import { Product, PageView, Review, ReviewEligibility, CartItem } from '../types';
import { ProductImage } from '../components/common/ProductImage';
import { ShareModal } from '../components/common/ShareModal';
import { formatPrice } from '../utils/format';
import { buildProductShareUrl, triggerNativeShare, SharePayload } from '../utils/share';
import { useCart } from '../context/CartContext';
import { useToast } from '../context/ToastContext';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { fetchProductById, fetchProducts } from '../services/productService';
import {
  fetchReviewsByProductId,
  submitProductReview,
  updateOwnProductReview,
  voteReviewHelpful,
} from '../services/reviewService';
import { applyPageSeo, buildProductJsonLd } from '../utils/seo';
import {
  getRecentlyViewedProducts,
  getSimilarProductsForItem,
  recordProductBrowsingSignal,
} from '../utils/recommendations';
import { trackStorefrontEvent } from '../services/analyticsService';

interface ProductDetailPageProps {
  productId: string;
  onNavigate: (
    page: PageView,
    params?: { productId?: string; category?: string; query?: string; buyNowItem?: CartItem | null }
  ) => void;
  onQuickView: (product: Product) => void;
}

export const ProductDetailPage: React.FC<ProductDetailPageProps> = ({
  productId,
  onNavigate,
  onQuickView,
}) => {
  const { addToCart, toggleWishlist, isInWishlist } = useCart();
  const { showToast } = useToast();
  const { t } = useLanguage();

  const [product, setProduct] = useState<Product | null>(null);
  const [isLoadingProduct, setIsLoadingProduct] = useState(true);
  const [catalogProducts, setCatalogProducts] = useState<Product[]>([]);
  const [, setIsFromSupabase] = useState(false);

  useEffect(() => {
    let isMounted = true;
    setIsLoadingProduct(true);
    async function loadProduct() {
      const [res, listRes] = await Promise.all([
        fetchProductById(productId),
        fetchProducts().catch(() => null),
      ]);
      if (!isMounted) return;
      if (listRes?.products) {
        setCatalogProducts(listRes.products);
      }
      if (res.product) {
        setProduct(res.product);
        setIsFromSupabase(res.isFromSupabase);
        if (res.product.colors && res.product.colors.length > 0) {
          setSelectedColor(res.product.colors[0].name);
        } else {
          setSelectedColor('');
        }
        if (res.product.sizes && res.product.sizes.length > 0) {
          setSelectedSize(res.product.sizes[0]);
        } else {
          setSelectedSize('');
        }
      } else {
        setProduct(null);
      }
      setIsLoadingProduct(false);
    }
    void loadProduct();
    return () => {
      isMounted = false;
    };
  }, [productId]);

  // Record browsing interest locally (for recommendations) + privacy-conscious aggregate view event
  useEffect(() => {
    if (!product) return;
    recordProductBrowsingSignal(product.id, product.category);
    trackStorefrontEvent({
      eventType: 'product_view',
      entityId: product.id,
      entityLabel: product.name,
      category: product.category,
      page: 'product',
    });
  }, [product?.id]);

  // Apply dynamic per-product SEO meta tags & Schema.org Product JSON-LD
  useEffect(() => {
    if (isLoadingProduct) return;
    if (product) {
      const description = (
        product.shortDescription ||
        product.fullDescription ||
        `Buy ${product.name} by ${product.brand} on Shopcart.`
      ).slice(0, 160);
      applyPageSeo({
        title: `${product.name} — Shopcart`,
        description,
        canonicalPath: `/product/${encodeURIComponent(product.id)}`,
        ogType: 'product',
        ogImage: product.image || product.images?.[0],
        noindex: false,
        jsonLd: [buildProductJsonLd(product)],
      });
    } else {
      applyPageSeo({
        title: 'Product Not Found — Shopcart',
        description: 'This product is no longer available on Shopcart.',
        canonicalPath: `/product/${encodeURIComponent(productId)}`,
        noindex: true,
      });
    }
  }, [product, isLoadingProduct, productId]);

  // Gallery view angles definition (supports uploaded 4 product images: Front, Back, Left Side, Right Side)
  const galleryViews = useMemo(() => {
    const slotNames = [
      { id: 'front', name: 'Front View', label: 'Front View (Main Image)' },
      { id: 'back', name: 'Back View', label: 'Back View' },
      { id: 'left', name: 'Left Side', label: 'Left Side View' },
      { id: 'right', name: 'Right Side', label: 'Right Side View' },
    ];

    if (product?.images && product.images.length > 0) {
      return product.images.map((url, idx) => ({
        id: slotNames[idx]?.id || `view-${idx}`,
        name: slotNames[idx]?.name || `Angle ${idx + 1}`,
        label: slotNames[idx]?.label || `View ${idx + 1}`,
        imageUrl: url,
        transform: 'scale(1)',
      }));
    }

    if (product?.image) {
      return [
        { id: 'front', name: 'Front View', label: 'Front View (Main Image)', imageUrl: product.image, transform: 'scale(1)' },
        { id: 'profile', name: 'Profile Angle', label: 'Side Profile', transform: 'rotate(-4deg) scale(0.98)' },
        { id: 'macro', name: 'Material Macro', label: 'Detail Focus', transform: 'scale(1.25)' },
        { id: 'lifestyle', name: 'Studio Context', label: 'Ambient View', transform: 'rotate(3deg) scale(1.02)' },
      ];
    }

    return [
      { id: 'hero', name: 'Studio Hero', label: 'Perspective View', transform: 'scale(1)' },
      { id: 'profile', name: 'Profile Angle', label: 'Side Profile', transform: 'rotate(-4deg) scale(0.98)' },
      { id: 'macro', name: 'Material Macro', label: 'Detail Focus', transform: 'scale(1.25)' },
      { id: 'lifestyle', name: 'Studio Context', label: 'Ambient View', transform: 'rotate(3deg) scale(1.02)' },
    ];
  }, [product?.images, product?.image]);

  // Component States
  const [selectedColor, setSelectedColor] = useState('');
  const [selectedSize, setSelectedSize] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [activeTab, setActiveTab] = useState<'details' | 'specs' | 'reviews' | 'shipping'>('details');
  const [activeGalleryIndex, setActiveGalleryIndex] = useState(0);

  // Interactive Image Zoom States
  const [isZooming, setIsZooming] = useState(false);
  const [zoomCoords, setZoomCoords] = useState({ x: 50, y: 50 });
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);
  const [lightboxScale, setLightboxScale] = useState(1.5);

  const { user, isAuthenticated } = useAuth();

  // Review & Share States
  const [reviews, setReviews] = useState<Review[]>([]);
  const [eligibility, setEligibility] = useState<ReviewEligibility>({
    canReview: false,
    hasPurchased: false,
    existingReview: null,
  });
  const [isReviewsLoading, setIsReviewsLoading] = useState(false);
  const [isWriteReviewOpen, setIsWriteReviewOpen] = useState(false);
  const [newReviewTitle, setNewReviewTitle] = useState('');
  const [newReviewComment, setNewReviewComment] = useState('');
  const [newReviewRating, setNewReviewRating] = useState(5);
  const [hoverRating, setHoverRating] = useState<number | null>(null);
  const [isSubmittingReview, setIsSubmittingReview] = useState(false);
  const [ratingFilter, setRatingFilter] = useState<number | null>(null);
  const [sharePayload, setSharePayload] = useState<SharePayload | null>(null);

  // Dynamic reset whenever productId shifts
  useEffect(() => {
    setSelectedColor(product?.colors?.[0]?.name || '');
    setSelectedSize(product?.sizes?.[0] || '');
    setQuantity(1);
    setActiveGalleryIndex(0);
    setIsZooming(false);
    setIsWriteReviewOpen(false);
    setRatingFilter(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [productId, product?.id]);

  // Load real reviews & verified-purchase eligibility whenever product or user changes
  useEffect(() => {
    if (!product?.id) return;
    let isMounted = true;
    async function loadReviews() {
      setIsReviewsLoading(true);
      try {
        const res = await fetchReviewsByProductId(product!.id);
        if (isMounted) {
          setReviews(res.reviews);
          setEligibility(res.eligibility);
        }
      } catch (err) {
        console.warn('Failed to load reviews:', err);
      } finally {
        if (isMounted) {
          setIsReviewsLoading(false);
        }
      }
    }
    loadReviews();
    return () => {
      isMounted = false;
    };
  }, [product?.id, user?.id]);

  const activeColorObj = product?.colors?.find((c) => c.name === selectedColor) || product?.colors?.[0];

  // Mouse Move handler for fluid cursor zoom lens
  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
    const y = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
    setZoomCoords({ x, y });
  };

  const handleAddToCart = () => {
    if (!product) return;
    if (!product.inStock || product.stockCount <= 0) {
      showToast('This product is currently out of stock.', 'error');
      return;
    }
    addToCart(product, quantity, selectedColor, selectedSize);
    showToast(`Added ${quantity}x ${product.name} (${selectedColor || 'Standard'}) to cart!`, 'success');
  };

  const handleBuyNow = () => {
    if (!product) return;
    if (!product.inStock || product.stockCount <= 0) {
      showToast('This product is currently out of stock.', 'error');
      return;
    }
    showToast(`Opening WhatsApp checkout for ${product.name}`, 'info');
    onNavigate('checkout', {
      buyNowItem: {
        product,
        quantity,
        selectedColor: selectedColor || undefined,
        selectedSize: selectedSize || undefined,
      },
    });
  };

  const handleShare = async () => {
    if (!product) return;
    const payload: SharePayload = {
      title: product.name,
      text: `${product.name} (${formatPrice(product.price)}) — ${product.shortDescription || ''}`.trim(),
      url: buildProductShareUrl(product.id),
    };
    const outcome = await triggerNativeShare(payload);
    if (outcome === 'fallback') {
      setSharePayload(payload);
    } else if (outcome === 'shared') {
      showToast(t.share.linkCopied, 'info');
    }
  };

  const handleOpenReviewForm = () => {
    if (eligibility.existingReview) {
      setNewReviewRating(eligibility.existingReview.rating || 5);
      setNewReviewTitle(eligibility.existingReview.title || '');
      setNewReviewComment(eligibility.existingReview.comment || '');
    } else {
      setNewReviewRating(5);
      setNewReviewTitle('');
      setNewReviewComment('');
    }
    setIsWriteReviewOpen((prev) => !prev);
  };

  const handleHelpfulClick = async (revId: string) => {
    try {
      const res = await voteReviewHelpful(revId);
      if (res.success && typeof res.newCount === 'number') {
        setReviews((prev) =>
          prev.map((r) => (r.id === revId ? { ...r, helpful: res.newCount } : r))
        );
      }
      showToast('Thank you for marking this review as helpful!', 'info');
    } catch {
      showToast('Thank you for your feedback!', 'info');
    }
  };

  const handleSaveReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAuthenticated) {
      showToast(t.product.reviewSignInRequired, 'error');
      onNavigate('login');
      return;
    }

    const comment = newReviewComment.trim();
    if (!comment) {
      showToast('Please enter your review comments', 'error');
      return;
    }

    if (!product) return;
    setIsSubmittingReview(true);
    try {
      const existing = eligibility.existingReview;
      const res = existing
        ? await updateOwnProductReview(existing.id, {
            rating: newReviewRating,
            title: newReviewTitle.trim() || 'Verified Customer Review',
            comment,
          })
        : await submitProductReview({
            productId: product.id,
            rating: newReviewRating,
            title: newReviewTitle.trim() || 'Verified Customer Review',
            comment,
          });

      if (res.success && res.review) {
        setReviews((prev) => {
          const withoutOld = prev.filter((r) => r.id !== res.review!.id);
          return [res.review!, ...withoutOld];
        });
        setEligibility((prev) => ({
          ...prev,
          canReview: true,
          hasPurchased: true,
          existingReview: res.review!,
        }));
        if (res.summary) {
          setProduct((prev) =>
            prev
              ? {
                  ...prev,
                  rating: res.summary!.rating,
                  reviewsCount: res.summary!.reviewsCount,
                }
              : prev
          );
        }
        setIsWriteReviewOpen(false);
        showToast(res.message || 'Review published.', 'success');
      } else {
        showToast(res.message || 'Could not save review.', 'error');
      }
    } catch (err: any) {
      showToast(err.message || 'Failed to submit review', 'error');
    } finally {
      setIsSubmittingReview(false);
    }
  };

  const ratingCounts = useMemo(() => {
    const counts: Record<number, number> = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
    reviews.forEach((r) => {
      const val = Math.min(5, Math.max(1, Math.round(r.rating)));
      counts[val] = (counts[val] || 0) + 1;
    });
    return counts;
  }, [reviews]);

  const totalReviewsCount = reviews.length;
  const computedAverageRating = useMemo(() => {
    if (totalReviewsCount === 0) return product?.rating ?? 5.0;
    const sum = reviews.reduce((acc, r) => acc + r.rating, 0);
    return Number((sum / totalReviewsCount).toFixed(1));
  }, [reviews, totalReviewsCount, product?.rating]);

  const filteredReviews = useMemo(() => {
    if (ratingFilter === null) return reviews;
    return reviews.filter((r) => Math.round(r.rating) === ratingFilter);
  }, [reviews, ratingFilter]);

  // Rule-based Similar & Related products from live Supabase catalog (category, brand, tags, price bracket)
  const relatedProducts = useMemo(() => {
    if (!product || catalogProducts.length === 0) return [];
    const similar = getSimilarProductsForItem(product, catalogProducts, 4).map((e) => e.product);
    if (similar.length >= 4) return similar;
    const seen = new Set([product.id, ...similar.map((p) => p.id)]);
    const fallback = catalogProducts.filter((p) => !seen.has(p.id));
    return [...similar, ...fallback].slice(0, 4);
  }, [catalogProducts, product]);

  const recentlyViewedProducts = useMemo(() => {
    if (!product || catalogProducts.length === 0) return [];
    return getRecentlyViewedProducts(catalogProducts, product.id).slice(0, 4);
  }, [catalogProducts, product]);

  if (isLoadingProduct) {
    return (
      <div className="bg-slate-50 min-h-[60vh]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 animate-pulse">
            <div className="lg:col-span-7 h-96 bg-white border border-slate-200 rounded-xl" />
            <div className="lg:col-span-5 space-y-4">
              <div className="h-6 bg-white rounded w-1/3" />
              <div className="h-10 bg-white rounded w-3/4" />
              <div className="h-24 bg-white rounded-xl" />
              <div className="h-14 bg-white rounded-xl" />
              <div className="h-14 bg-white rounded-xl" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!product) {
    return (
      <div className="bg-slate-50 text-slate-900 min-h-[60vh]">
        <div className="max-w-2xl mx-auto px-4 py-16 text-center space-y-5">
          <div className="w-16 h-16 rounded-xl bg-white border border-slate-200 text-slate-500 flex items-center justify-center mx-auto">
            <ShoppingBag className="w-8 h-8" />
          </div>
          <h1 className="text-2xl font-black text-slate-900">Product Not Found</h1>
          <p className="text-sm text-slate-600">
            This product may have been archived or is no longer available in our catalog.
          </p>
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => onNavigate('shop')}
              className="px-6 py-3 bg-[#e58400] hover:bg-[#c76f00] text-white text-xs font-bold rounded-lg cursor-pointer transition-colors"
            >
              {t.common.exploreCatalog}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('home')}
              className="px-6 py-3 bg-white hover:bg-slate-100 border border-slate-200 text-slate-900 text-xs font-semibold rounded-lg cursor-pointer transition-colors"
            >
              {t.nav.home}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const isInWish = isInWishlist(product.id);

  return (
    <div className="w-full max-w-full overflow-x-hidden bg-slate-50 text-slate-900">
      <div className="max-w-7xl mx-auto px-2.5 sm:px-6 lg:px-8 py-4 sm:py-8 space-y-6 sm:space-y-12 w-full">
        {/* 1. Breadcrumb Navigation */}
        <nav className="flex items-center gap-2 text-xs text-slate-500 overflow-x-auto no-scrollbar">
          <button
            onClick={() => onNavigate('home')}
            className="hover:text-slate-900 transition-colors cursor-pointer"
          >
            Home
          </button>
          <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
          <button
            onClick={() => onNavigate('shop')}
            className="hover:text-slate-900 transition-colors cursor-pointer"
          >
            Shop
          </button>
          <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
          <button
            onClick={() => onNavigate('shop', { category: product.category })}
            className="hover:text-slate-900 transition-colors cursor-pointer font-medium"
          >
            {product.category}
          </button>
          <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
          <span className="text-slate-900 font-bold truncate max-w-xs">{product.name}</span>
        </nav>

        {/* 2. Main Contiguous Product Showcase (PDP) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-10 items-start">
          {/* Left Column: Large Product Image Gallery & Zoom */}
          <div className="lg:col-span-7 space-y-4">
            <div className="flex flex-col-reverse sm:flex-row gap-3 sm:gap-4 items-start">
              {/* Gallery Thumbnails Column */}
              <div className="flex sm:flex-col gap-2.5 overflow-x-auto sm:overflow-visible w-full sm:w-24 shrink-0 pb-1 sm:pb-0">
                {galleryViews.map((view, idx) => (
                  <button
                    key={view.id}
                    onClick={() => setActiveGalleryIndex(idx)}
                    className={`p-1.5 rounded-xl border bg-white transition-all cursor-pointer text-left flex sm:flex-col items-center gap-2 sm:gap-1.5 ${
                      activeGalleryIndex === idx
                        ? 'border-[#e58400] ring-1 ring-[#e58400]/30'
                        : 'border-slate-200 hover:border-slate-400 opacity-75 hover:opacity-100'
                    }`}
                    title={view.label}
                  >
                    <div className="w-14 sm:w-full h-14 sm:h-16 rounded-lg bg-slate-50 flex items-center justify-center overflow-hidden">
                      <div style={{ transform: view.transform }} className="w-full h-full flex items-center justify-center">
                        <ProductImage
                          product={product}
                          size="sm"
                          showBadge={false}
                          selectedColor={activeColorObj?.hex}
                          imageUrl={view.imageUrl}
                          className="!h-full !w-full !rounded-none"
                        />
                      </div>
                    </div>
                    <span className="text-[10px] font-bold text-slate-600 block truncate text-center w-full px-1">
                      {view.name}
                    </span>
                  </button>
                ))}
              </div>

              {/* Main Interactive Image Canvas with Zoom Lens */}
              <div className="flex-1 w-full bg-white rounded-xl border border-slate-200 relative overflow-hidden group">
                <div
                  className="relative w-full h-72 sm:h-[480px] flex items-center justify-center cursor-crosshair overflow-hidden select-none bg-slate-50"
                  onMouseEnter={() => setIsZooming(true)}
                  onMouseLeave={() => setIsZooming(false)}
                  onMouseMove={handleMouseMove}
                  onClick={() => setIsLightboxOpen(true)}
                >
                  {/* Visual Canvas with Hover Zoom */}
                  <div
                    className="w-full h-full flex items-center justify-center transition-transform"
                    style={{
                      transformOrigin: `${zoomCoords.x}% ${zoomCoords.y}%`,
                      transform: isZooming
                        ? `scale(2.2) ${(galleryViews[activeGalleryIndex] || galleryViews[0]).transform}`
                        : (galleryViews[activeGalleryIndex] || galleryViews[0]).transform,
                      transition: isZooming ? 'transform 0.05s ease-out' : 'transform 0.3s ease-out',
                    }}
                  >
                    <ProductImage
                      product={product}
                      size="xl"
                      selectedColor={activeColorObj?.hex}
                      imageUrl={(galleryViews[activeGalleryIndex] || galleryViews[0])?.imageUrl}
                      className="!h-full !w-full !rounded-none"
                    />
                  </div>

                  {/* Zoom Helper Indicator */}
                  <div className="absolute bottom-4 right-4 flex items-center gap-2 bg-white/95 border border-slate-200 text-slate-900 text-[11px] font-semibold px-3 py-1.5 rounded-lg pointer-events-none transition-opacity duration-200 opacity-85 group-hover:opacity-100">
                    <ZoomIn className="w-3.5 h-3.5 text-[#e58400]" />
                    <span>{isZooming ? 'Zoom Active' : 'Hover to Zoom · Click to Enlarge'}</span>
                  </div>

                  {/* Discount Tag */}
                  {product.discountPercentage && product.discountPercentage > 0 && (
                    <span className="absolute top-4 left-4 bg-[#cc0c39] text-white text-xs font-black px-3 py-1 rounded">
                      -{product.discountPercentage}% OFF
                    </span>
                  )}

                  {/* Floating Action Icons: Fullscreen, Share & Wishlist */}
                  <div className="absolute top-4 right-4 flex items-center gap-2 z-10">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setIsLightboxOpen(true);
                      }}
                      className="p-2.5 rounded-lg bg-white/95 hover:bg-slate-100 border border-slate-200 text-slate-600 hover:text-slate-900 transition-colors cursor-pointer"
                      title="Fullscreen Lightbox"
                    >
                      <Maximize2 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleShare();
                      }}
                      className="p-2.5 rounded-lg bg-white/95 hover:bg-slate-100 border border-slate-200 text-slate-600 hover:text-slate-900 transition-colors cursor-pointer"
                      title="Share product"
                    >
                      <Share2 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleWishlist(product.id);
                      }}
                      className={`p-2.5 rounded-lg border transition-colors cursor-pointer ${
                        isInWish
                          ? 'bg-rose-600 border-rose-500 text-white'
                          : 'bg-white/95 hover:bg-slate-100 border-slate-200 text-slate-600 hover:text-rose-600'
                      }`}
                      title={isInWish ? 'Remove from wishlist' : 'Save to wishlist'}
                    >
                      <Heart className={`w-4 h-4 ${isInWish ? 'fill-current' : ''}`} />
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Color Palette Strip under Gallery */}
            {product.colors.length > 1 && (
              <div className="flex flex-wrap items-center justify-between gap-3 p-4 bg-white rounded-xl border border-slate-200">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-600">Available Color Finishes:</span>
                  <span className="text-xs font-extrabold text-[#e58400]">{selectedColor}</span>
                </div>
                <div className="flex items-center gap-2.5">
                  {product.colors.map((c) => (
                    <button
                      key={c.name}
                      onClick={() => setSelectedColor(c.name)}
                      className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-bold transition-all cursor-pointer ${
                        selectedColor === c.name
                          ? 'border-[#e58400] bg-slate-100 text-slate-900'
                          : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                      }`}
                    >
                      <span
                        className="w-3.5 h-3.5 rounded-full border border-slate-200"
                        style={{ backgroundColor: c.hex }}
                      />
                      <span>{c.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Right Column: Contiguous Purchase Module */}
          <div className="lg:col-span-5 bg-white p-6 sm:p-8 rounded-xl border border-slate-200 space-y-6">
            <div>
              {/* Brand & SKU Header */}
              <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
                <button
                  onClick={() => onNavigate('shop', { query: product.brand })}
                  className="font-extrabold uppercase tracking-wider text-[#e58400] hover:text-[#c76f00] transition-colors cursor-pointer"
                >
                  {product.brand}
                </button>
                <span className="text-[11px] font-mono font-medium text-slate-500">
                  SKU: {(product.sku || product.id).toUpperCase()}
                </span>
              </div>

              {/* Product Title */}
              <h1 className="text-2xl sm:text-3xl font-black text-slate-900 leading-tight">
                {product.name}
              </h1>

              {/* Ratings & Reviews Tally */}
              <div className="flex items-center gap-3 mt-3">
                <div className="flex items-center text-amber-400">
                  {[...Array(5)].map((_, i) => (
                    <Star
                      key={i}
                      className={`w-4 h-4 ${
                        i < Math.floor(computedAverageRating)
                          ? 'fill-amber-400 text-amber-400'
                          : 'text-slate-300'
                      }`}
                    />
                  ))}
                </div>
                <span className="text-xs font-black text-slate-900">{computedAverageRating}</span>
                <span className="text-slate-300">·</span>
                <button
                  onClick={() => {
                    setActiveTab('reviews');
                    const el = document.getElementById('product-tabs-section');
                    if (el) {
                      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }
                  }}
                  className="text-xs text-[#e58400] hover:underline font-bold cursor-pointer"
                >
                  {reviews.length} customer reviews
                </button>
              </div>
            </div>

            {/* Pricing Box & Savings */}
            <div className="p-4 sm:p-5 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-baseline justify-between gap-3">
              <div>
                <div className="flex items-baseline gap-2.5 sm:gap-3 flex-wrap">
                  <span className="text-2xl sm:text-4xl font-black text-slate-900 tabular-nums">
                    {formatPrice(product.price)}
                  </span>
                  {product.originalPrice > product.price && (
                    <span className="text-sm sm:text-lg text-slate-500 line-through tabular-nums font-semibold">
                      {formatPrice(product.originalPrice)}
                    </span>
                  )}
                </div>
                <p className="text-[10px] sm:text-[11px] text-slate-600 mt-1">
                  Includes all applicable taxes · Free insured courier shipping
                </p>
              </div>

              {product.discountPercentage && product.discountPercentage > 0 && (
                <div className="text-right">
                  <span className="inline-block px-2.5 sm:px-3 py-1 bg-[#e58400] text-white text-[11px] sm:text-xs font-black rounded">
                    Save {formatPrice(product.originalPrice - product.price)} ({product.discountPercentage}%)
                  </span>
                </div>
              )}
            </div>

            {/* Product Description Short Summary */}
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              {product.shortDescription}
            </p>

            {/* Color Selector */}
            {product.colors.length > 0 && (
              <div className="space-y-2">
                <div className="flex justify-between text-xs font-bold text-slate-600">
                  <span>Color Finish:</span>
                  <span className="text-[#e58400]">{selectedColor}</span>
                </div>
                <div className="flex items-center gap-3">
                  {product.colors.map((c) => (
                    <button
                      key={c.name}
                      onClick={() => setSelectedColor(c.name)}
                      className={`w-9 h-9 rounded-full flex items-center justify-center transition-all cursor-pointer border border-slate-200 ${
                        selectedColor === c.name
                          ? 'ring-2 ring-[#e58400] ring-offset-2 ring-offset-white scale-110'
                          : 'hover:scale-105 opacity-80 hover:opacity-100'
                      }`}
                      style={{ backgroundColor: c.hex }}
                      title={c.name}
                    >
                      {selectedColor === c.name && (
                        <Check className="w-4 h-4 text-slate-900 drop-shadow-sm" />
                      )}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Available Sizes Selector */}
            {product.sizes && product.sizes.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-slate-600">
                  <span>Select Size:</span>
                  <span className="text-slate-500 text-[11px] font-normal underline">
                    Size Guide & Measurements
                  </span>
                </div>
                <div className="flex items-center gap-2.5 flex-wrap">
                  {product.sizes.map((s) => (
                    <button
                      key={s}
                      onClick={() => setSelectedSize(s)}
                      className={`px-4 py-2 text-xs font-bold rounded-lg border transition-all cursor-pointer ${
                        selectedSize === s
                          ? 'border-[#e58400] bg-[#e58400] text-white'
                          : 'border-slate-200 text-slate-600 hover:border-slate-400 hover:text-slate-900 bg-slate-50'
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Stock Availability & Quantity Selector */}
            <div className="flex items-center justify-between gap-4 pt-2">
              <div>
                <span className="text-xs font-bold text-slate-600 block mb-1.5">Quantity:</span>
                <div className="flex items-center border border-slate-200 rounded-lg overflow-hidden bg-slate-50">
                  <button
                    onClick={() => setQuantity(Math.max(1, quantity - 1))}
                    className="px-3 py-2 text-slate-600 hover:bg-slate-100 hover:text-slate-900 font-bold transition-colors cursor-pointer"
                  >
                    -
                  </button>
                  <span className="px-4 py-2 text-xs font-black text-slate-900 tabular-nums">
                    {quantity}
                  </span>
                  <button
                    onClick={() => setQuantity(Math.min(product.stockCount, quantity + 1))}
                    className="px-3 py-2 text-slate-600 hover:bg-slate-100 hover:text-slate-900 font-bold transition-colors cursor-pointer"
                  >
                    +
                  </button>
                </div>
              </div>

              <div className="text-right">
                <div className={`inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded border ${
                  product.inStock
                    ? 'text-[#e58400] bg-amber-50 border-amber-300'
                    : 'text-rose-600 bg-rose-50 border-rose-200'
                }`}>
                  <span className={`w-2 h-2 rounded-full ${product.inStock ? 'bg-amber-200' : 'bg-rose-400'}`} />
                  <span>{product.inStock ? t.common.inStock : t.common.outOfStock}</span>
                </div>
                <span className="text-[11px] text-slate-500 block mt-1">
                  Only <strong className="text-slate-600">{product.stockCount} units</strong> available in warehouse
                </span>
              </div>
            </div>

            {/* Primary Action Buttons: Buy Now on WhatsApp + Add to Cart + Wishlist/Share */}
            <div className="space-y-3 pt-2">
              <button
                type="button"
                onClick={handleBuyNow}
                disabled={!product.inStock || product.stockCount <= 0}
                className="w-full py-4 px-6 bg-[#e58400] hover:bg-[#c76f00] disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs sm:text-sm font-black rounded-lg transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <MessageCircle className="w-4 h-4" />
                <span>{t.common.buyNowOnWhatsApp}</span>
              </button>

              <button
                type="button"
                onClick={handleAddToCart}
                disabled={!product.inStock || product.stockCount <= 0}
                className="w-full py-3.5 px-6 bg-slate-100 hover:bg-slate-200 border border-slate-200 disabled:opacity-50 disabled:cursor-not-allowed text-slate-900 text-xs sm:text-sm font-black rounded-lg transition-all flex items-center justify-center gap-2 group cursor-pointer"
              >
                <ShoppingBag className="w-4 h-4 group-hover:scale-110 transition-transform" />
                <span>{t.common.addToCart}</span>
              </button>

              {/* Add to Wishlist & Share Buttons */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  onClick={() => toggleWishlist(product.id)}
                  className={`w-full py-3 px-4 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-2 cursor-pointer border ${
                    isInWish
                      ? 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-300'
                      : 'bg-slate-50 hover:bg-slate-100 text-slate-600 hover:text-slate-900 border-slate-200'
                  }`}
                >
                  <Heart
                    className={`w-4 h-4 transition-transform ${
                      isInWish ? 'fill-rose-400 text-rose-600 scale-110' : 'text-slate-600'
                    }`}
                  />
                  <span>{isInWish ? t.product.inWishlist : t.product.addToWishlist}</span>
                </button>

                <button
                  type="button"
                  onClick={handleShare}
                  className="w-full py-3 px-4 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-2 cursor-pointer border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-600 hover:text-slate-900"
                >
                  <Share2 className="w-4 h-4 text-[#e58400]" />
                  <span>{t.product.shareProduct}</span>
                </button>
              </div>
            </div>

            {/* Confidence & Delivery Guarantees */}
            <div className="pt-4 border-t border-slate-200 space-y-2.5 text-xs text-slate-600">
              <div className="flex items-center gap-2.5">
                <Truck className="w-4 h-4 text-[#e58400] shrink-0" />
                <span>
                  Free express courier shipping · Arrives in <strong className="text-slate-900">2-3 Business Days</strong>
                </span>
              </div>
              <div className="flex items-center gap-2.5">
                <RotateCcw className="w-4 h-4 text-[#e58400] shrink-0" />
                <span>30-Day unconditional money-back returns with free pickup</span>
              </div>
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="w-4 h-4 text-[#e58400] shrink-0" />
                <span>Official manufacturer warranty & 24/7 dedicated customer care</span>
              </div>
            </div>
          </div>
        </div>

        {/* 3. Deep Dive Tabs: Description, Specs, Reviews, Shipping */}
        <div id="product-tabs-section" className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          {/* Tab Headers */}
          <div className="flex overflow-x-auto no-scrollbar sm:flex-wrap border-b border-slate-200 bg-slate-50">
            {[
              { id: 'details', label: 'Product Overview & Highlights' },
              { id: 'specs', label: 'Technical Specifications' },
              { id: 'reviews', label: `Customer Reviews (${reviews.length})` },
              { id: 'shipping', label: 'Shipping & Returns' },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as any)}
                className={`px-3.5 sm:px-6 py-3 sm:py-4 text-xs sm:text-sm font-bold transition-colors border-b-2 cursor-pointer whitespace-nowrap shrink-0 ${
                  activeTab === tab.id
                    ? 'border-[#e58400] text-[#e58400] bg-white'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Tab Content Panes */}
          <div className="p-4 sm:p-8">
            {/* Tab 1: Overview & Features */}
            {activeTab === 'details' && (
              <div className="space-y-8">
                <div>
                  <h3 className="text-base font-bold text-slate-900 mb-2">Detailed Overview</h3>
                  <p className="text-xs sm:text-sm text-slate-600 leading-relaxed max-w-4xl">
                    {product.fullDescription}
                  </p>
                </div>

                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900 mb-4 flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-[#e58400]" />
                    <span>Key Features & Engineering Highlights</span>
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                    {product.features.map((feature, idx) => (
                      <div
                        key={idx}
                        className="flex items-start gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600"
                      >
                        <Check className="w-4 h-4 text-[#e58400] shrink-0 mt-0.5" />
                        <span className="leading-relaxed font-semibold text-slate-900">{feature}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Tab 2: Specifications */}
            {activeTab === 'specs' && (
              <div className="space-y-6">
                <h3 className="text-base font-bold text-slate-900">Comprehensive Technical Specifications</h3>
                <div className="border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-200 max-w-3xl bg-slate-50">
                  {Object.entries(product.specs || {})
                    .filter(([specKey]) => !specKey.startsWith('_'))
                    .map(([specKey, specVal]) => (
                      <div key={specKey} className="grid grid-cols-1 sm:grid-cols-3 p-4 text-xs">
                        <span className="font-bold text-slate-500">{specKey}</span>
                        <span className="sm:col-span-2 text-slate-900 font-semibold">{specVal}</span>
                      </div>
                    ))}
                  <div className="grid grid-cols-1 sm:grid-cols-3 p-4 text-xs">
                    <span className="font-bold text-slate-500">Department</span>
                    <span className="sm:col-span-2 text-slate-900 font-semibold">{product.category}</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 p-4 text-xs">
                    <span className="font-bold text-slate-500">Brand Maker</span>
                    <span className="sm:col-span-2 text-slate-900 font-semibold">{product.brand}</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 p-4 text-xs">
                    <span className="font-bold text-slate-500">Package Contents</span>
                    <span className="sm:col-span-2 text-slate-900 font-semibold">
                      1x {product.name}, Warranty Card, User Guide, Eco-Packaging
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* Tab 3: Verified Customer Reviews */}
            {activeTab === 'reviews' && (
              <div className="space-y-8">
                {/* Rating Summary Bar */}
                <div className="grid grid-cols-1 md:grid-cols-12 gap-4 sm:gap-6 p-4 sm:p-8 bg-slate-50 rounded-xl border border-slate-200 items-center">
                  <div className="md:col-span-4 flex flex-col items-center sm:items-start text-center sm:text-left space-y-2">
                    <div className="text-5xl font-black text-slate-900 tabular-nums">
                      {totalReviewsCount > 0 ? computedAverageRating : '0.0'}
                    </div>
                    <div className="flex items-center text-amber-400">
                      {[...Array(5)].map((_, i) => (
                        <Star
                          key={i}
                          className={`w-4 h-4 ${
                            totalReviewsCount > 0 && i < Math.floor(computedAverageRating)
                              ? 'fill-amber-400 text-amber-400'
                              : 'text-slate-300'
                          }`}
                        />
                      ))}
                    </div>
                    <span className="text-xs text-slate-600 font-medium">
                      {totalReviewsCount} {t.product.verifiedReviewsCount}
                    </span>
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-bold bg-white text-[#e58400] border border-slate-200">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#e58400]" />
                      <span>{t.product.verifiedPurchaseBadge}</span>
                    </span>
                  </div>

                  {/* Rating Distribution Bars */}
                  <div className="md:col-span-4 space-y-2 text-xs">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                      {t.product.ratingBreakdown}
                    </p>
                    {[5, 4, 3, 2, 1].map((stars) => {
                      const count = ratingCounts[stars] || 0;
                      const pct = totalReviewsCount > 0 ? Math.round((count / totalReviewsCount) * 100) : 0;
                      const isSelected = ratingFilter === stars;
                      return (
                        <button
                          key={stars}
                          type="button"
                          onClick={() => setRatingFilter(isSelected ? null : stars)}
                          className={`w-full flex items-center gap-2.5 py-1 px-2 rounded-lg transition-colors cursor-pointer group ${
                            isSelected ? 'bg-slate-100 ring-1 ring-[#e58400]' : 'hover:bg-slate-100'
                          }`}
                        >
                          <span className="w-10 text-slate-600 font-semibold group-hover:text-[#e58400] text-left">
                            {stars}★
                          </span>
                          <div className="flex-1 h-2.5 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-amber-400 rounded-full transition-all duration-300"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="w-16 text-right text-slate-500 tabular-nums font-medium text-[11px]">
                            {pct}% ({count})
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Call to action: Verified Buyers Only */}
                  <div className="md:col-span-4 flex flex-col items-center md:items-end justify-center gap-2">
                    {!isAuthenticated ? (
                      <div className="text-center md:text-right space-y-2">
                        <button
                          type="button"
                          onClick={() => onNavigate('login')}
                          className="px-5 py-3 bg-[#e58400] hover:bg-[#c76f00] text-white text-xs font-bold rounded-lg transition-all flex items-center gap-2 cursor-pointer"
                        >
                          <LogIn className="w-4 h-4" />
                          <span>{t.common.signIn}</span>
                        </button>
                        <p className="text-[11px] text-slate-500 max-w-xs">{t.product.reviewSignInRequired}</p>
                      </div>
                    ) : isReviewsLoading ? (
                      <span className="text-xs text-slate-600 flex items-center gap-1.5">
                        <Loader2 className="w-4 h-4 animate-spin text-[#e58400]" />
                        <span>{t.product.reviewEligibilityChecking}</span>
                      </span>
                    ) : eligibility.canReview ? (
                      <button
                        type="button"
                        onClick={handleOpenReviewForm}
                        className="px-5 py-3 bg-[#e58400] hover:bg-[#c76f00] text-white text-xs font-bold rounded-lg transition-all flex items-center gap-2 cursor-pointer"
                      >
                        {eligibility.existingReview ? (
                          <Edit3 className="w-4 h-4" />
                        ) : (
                          <MessageSquare className="w-4 h-4" />
                        )}
                        <span>
                          {isWriteReviewOpen
                            ? t.common.cancel
                            : eligibility.existingReview
                            ? t.product.editYourReview
                            : t.product.writeReview}
                        </span>
                      </button>
                    ) : (
                      <div className="p-3.5 bg-white rounded-xl border border-slate-200 text-xs text-slate-600 max-w-xs text-center md:text-right space-y-1">
                        <div className="inline-flex items-center gap-1.5 font-bold text-slate-900">
                          <ShieldCheck className="w-4 h-4 text-[#e58400]" />
                          <span>{t.product.verifiedPurchaseBadge}</span>
                        </div>
                        <p className="text-[11px] text-slate-500 leading-relaxed">
                          {t.product.reviewOnlyVerifiedBuyers}
                        </p>
                      </div>
                    )}
                  </div>
                </div>

                {/* Verified Purchase Review Form */}
                {isWriteReviewOpen && isAuthenticated && eligibility.canReview && (
                  <div className="p-6 sm:p-7 bg-slate-50 rounded-xl border border-slate-200 space-y-5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-200">
                      <div>
                        <h4 className="text-base font-black text-slate-900">
                          {eligibility.existingReview ? t.product.editYourReview : t.product.writeReview}
                        </h4>
                        <p className="text-xs text-slate-600">{product.name}</p>
                      </div>
                      <div className="inline-flex items-center gap-2 text-xs bg-white px-3 py-1.5 rounded-lg border border-slate-200">
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#e58400]" />
                        <span className="text-slate-600 font-semibold">{t.product.verifiedPurchaseBadge}</span>
                      </div>
                    </div>

                    <form onSubmit={handleSaveReview} className="space-y-4">
                      <div>
                        <label className="block text-xs font-bold text-slate-600 mb-2">
                          {t.product.reviewRatingLabel} *
                        </label>
                        <div className="flex flex-wrap items-center gap-3">
                          <div className="flex items-center gap-1.5 p-2 bg-white rounded-lg border border-slate-200">
                            {[1, 2, 3, 4, 5].map((star) => {
                              const activeStars = hoverRating !== null ? hoverRating : newReviewRating;
                              const isFilled = star <= activeStars;
                              return (
                                <button
                                  key={star}
                                  type="button"
                                  onClick={() => setNewReviewRating(star)}
                                  onMouseEnter={() => setHoverRating(star)}
                                  onMouseLeave={() => setHoverRating(null)}
                                  className="p-1 hover:scale-125 transition-transform cursor-pointer focus:outline-none"
                                  title={`${star} Star`}
                                >
                                  <Star
                                    className={`w-6 h-6 transition-colors ${
                                      isFilled ? 'fill-amber-400 text-amber-400' : 'text-slate-300 hover:text-amber-700'
                                    }`}
                                  />
                                </button>
                              );
                            })}
                          </div>
                          <span className="text-xs font-bold text-[#e58400]">
                            {(hoverRating !== null ? hoverRating : newReviewRating)} / 5
                          </span>
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-600 mb-1">
                          {t.product.reviewTitleLabel}
                        </label>
                        <input
                          type="text"
                          placeholder={t.product.reviewTitleLabel}
                          value={newReviewTitle}
                          onChange={(e) => setNewReviewTitle(e.target.value)}
                          className="w-full px-3.5 py-2.5 text-xs bg-white text-slate-900 placeholder:text-slate-400 border border-slate-200 rounded-lg focus:outline-none focus:border-[#e58400]"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-600 mb-1">
                          {t.product.reviewCommentLabel} *
                        </label>
                        <textarea
                          rows={4}
                          placeholder={t.product.reviewCommentLabel}
                          value={newReviewComment}
                          onChange={(e) => setNewReviewComment(e.target.value)}
                          className="w-full px-3.5 py-2.5 text-xs bg-white text-slate-900 placeholder:text-slate-400 border border-slate-200 rounded-lg focus:outline-none focus:border-[#e58400]"
                          required
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                        <button
                          type="button"
                          onClick={() => setIsWriteReviewOpen(false)}
                          className="px-4 py-2 text-xs font-bold text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer"
                        >
                          {t.common.cancel}
                        </button>
                        <button
                          type="submit"
                          disabled={isSubmittingReview}
                          className="px-6 py-2.5 bg-[#e58400] hover:bg-[#c76f00] disabled:opacity-50 text-white text-xs font-bold rounded-lg cursor-pointer flex items-center gap-2"
                        >
                          {isSubmittingReview ? (
                            <>
                              <Loader2 className="w-4 h-4 animate-spin" />
                              <span>{t.common.loading}</span>
                            </>
                          ) : (
                            <>
                              <MessageSquare className="w-4 h-4" />
                              <span>
                                {eligibility.existingReview ? t.product.updateReview : t.product.submitReview}
                              </span>
                            </>
                          )}
                        </button>
                      </div>
                    </form>
                  </div>
                )}

                {/* Filter Header */}
                {totalReviewsCount > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setRatingFilter(null)}
                        className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer border ${
                          ratingFilter === null
                            ? 'bg-[#e58400] border-[#e58400] text-white'
                            : 'bg-slate-50 border-slate-200 text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {t.common.all} ({totalReviewsCount})
                      </button>
                      {[5, 4, 3, 2, 1].map((stars) => {
                        const count = ratingCounts[stars] || 0;
                        if (count === 0 && ratingFilter !== stars) return null;
                        return (
                          <button
                            key={stars}
                            type="button"
                            onClick={() => setRatingFilter(ratingFilter === stars ? null : stars)}
                            className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1 border ${
                              ratingFilter === stars
                                ? 'bg-[#e58400] border-[#e58400] text-white'
                                : 'bg-slate-50 border-slate-200 text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            <span>{stars}★</span>
                            <span className="text-[11px] opacity-80">({count})</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Reviews List */}
                {isReviewsLoading ? (
                  <div className="p-6 sm:p-12 text-center text-slate-500 flex flex-col items-center justify-center gap-2">
                    <Loader2 className="w-6 h-6 animate-spin text-[#e58400]" />
                    <span className="text-xs font-medium">{t.common.loading}</span>
                  </div>
                ) : filteredReviews.length === 0 ? (
                  <div className="p-5 sm:p-10 rounded-xl bg-slate-50 border border-slate-200 text-center space-y-2">
                    <p className="text-sm font-bold text-slate-900">{t.product.noReviewsYet}</p>
                    <p className="text-xs text-slate-600">{t.product.beFirstVerifiedBuyer}</p>
                    {ratingFilter !== null && (
                      <button
                        type="button"
                        onClick={() => setRatingFilter(null)}
                        className="mt-2 px-4 py-1.5 bg-[#e58400] text-white text-xs font-bold rounded-lg cursor-pointer"
                      >
                        {t.common.all}
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="space-y-4">
                    {filteredReviews.map((rev) => (
                      <div
                        key={rev.id}
                        className="p-5 sm:p-6 rounded-xl bg-slate-50 border border-slate-200 space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-full bg-slate-100 text-[#e58400] font-bold text-xs flex items-center justify-center shrink-0 border border-slate-200">
                              {rev.author.substring(0, 2).toUpperCase()}
                            </div>
                            <div>
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-xs font-bold text-slate-900">{rev.author}</span>
                                {rev.verified && (
                                  <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#e58400] bg-white px-2 py-0.5 rounded border border-slate-200">
                                    <CheckCircle2 className="w-3 h-3 text-[#e58400]" />
                                    <span>{t.product.verifiedPurchaseBadge}</span>
                                  </span>
                                )}
                              </div>
                              <span className="text-[11px] text-slate-500 font-medium">{rev.date}</span>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 text-amber-400">
                            {[...Array(5)].map((_, i) => (
                              <Star
                                key={i}
                                className={`w-3.5 h-3.5 ${
                                  i < rev.rating ? 'fill-amber-400 text-amber-400' : 'text-slate-300'
                                }`}
                              />
                            ))}
                          </div>
                        </div>

                        {rev.title && <h5 className="text-xs sm:text-sm font-bold text-slate-900">{rev.title}</h5>}

                        <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-line">{rev.comment}</p>

                        <div className="pt-2 border-t border-slate-200 flex items-center justify-between text-[11px] text-slate-500">
                          <span>{t.product.verifiedPurchaseBadge}</span>
                          <button
                            type="button"
                            onClick={() => handleHelpfulClick(rev.id)}
                            className="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-white hover:bg-slate-100 text-slate-600 hover:text-slate-900 border border-slate-200 transition-colors cursor-pointer font-medium"
                          >
                            <ThumbsUp className="w-3.5 h-3.5" />
                            <span>
                              {t.product.helpful} ({rev.helpful || 0})
                            </span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Tab 4: Shipping & Returns */}
            {activeTab === 'shipping' && (
              <div className="space-y-6 max-w-4xl text-xs sm:text-sm text-slate-600 leading-relaxed">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="p-5 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                    <h4 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                      <Truck className="w-4 h-4 text-[#e58400]" />
                      <span>Free Standard Shipping</span>
                    </h4>
                    <p className="text-xs text-slate-600">
                      Complimentary carbon-neutral standard delivery takes 2–4 business days. Dispatched directly from our regional fulfillment centers within 24 hours of order placement.
                    </p>
                  </div>

                  <div className="p-5 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                    <h4 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                      <RotateCcw className="w-4 h-4 text-[#e58400]" />
                      <span>30-Day Money-Back Returns</span>
                    </h4>
                    <p className="text-xs text-slate-600">
                      If this item doesn’t completely exceed your expectations, initiate a hassle-free return within 30 days for a 100% refund and prepaid courier collection label.
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* 4. Related Products Section */}
        {relatedProducts.length > 0 && (
          <section className="w-full max-w-full overflow-x-hidden space-y-6 pt-4">
            <div className="flex items-end justify-between">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-[#e58400] block mb-1">
                  You Might Also Like
                </span>
                <h2 className="text-2xl font-black text-slate-900 tracking-tight">
                  Related Products
                </h2>
              </div>
              <button
                onClick={() => onNavigate('shop', { category: product.category })}
                className="text-xs font-bold text-[#e58400] hover:text-[#c76f00] flex items-center gap-1 cursor-pointer"
              >
                <span>Explore more in {product.category}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-6">
              {relatedProducts.map((relProduct) => (
                <div
                  key={relProduct.id}
                  className="group bg-white rounded-xl border border-slate-200 hover:border-slate-300 transition-all duration-200 p-2.5 sm:p-4 flex flex-col justify-between"
                >
                  <div
                    className="cursor-pointer"
                    onClick={() => onNavigate('product', { productId: relProduct.id })}
                  >
                    <ProductImage product={relProduct} size="md" />

                    <div className="pt-3">
                      <div className="flex items-center justify-between text-[10px] mb-1">
                        <span className="font-extrabold uppercase text-[#e58400]">
                          {relProduct.brand}
                        </span>
                        <span className="flex items-center gap-1 text-slate-900 font-bold">
                          <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                          <span>{relProduct.rating}</span>
                        </span>
                      </div>

                      <h4 className="text-xs font-bold text-slate-900 group-hover:text-[#e58400] transition-colors line-clamp-1">
                        {relProduct.name}
                      </h4>

                      <p className="text-[11px] text-slate-600 line-clamp-1 mt-0.5">
                        {relProduct.shortDescription}
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-200 flex items-center justify-between">
                    <div className="flex items-baseline gap-1.5">
                      <span className="text-base font-black text-slate-900 tabular-nums">
                        {formatPrice(relProduct.price)}
                      </span>
                      {relProduct.originalPrice > relProduct.price && (
                        <span className="text-[11px] text-slate-500 line-through tabular-nums">
                          {formatPrice(relProduct.originalPrice)}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => onQuickView(relProduct)}
                        className="p-2 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-600 hover:text-slate-900 transition-colors cursor-pointer"
                        title="Quick View"
                      >
                        <ZoomIn className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => addToCart(relProduct, 1)}
                        className="p-2 rounded-lg bg-[#e58400] hover:bg-[#c76f00] text-white transition-colors cursor-pointer"
                        title="Add to Cart"
                      >
                        <ShoppingBag className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* 4B. Recently Viewed Products Strip */}
        {recentlyViewedProducts.length > 0 && (
          <section className="mt-10 pt-8 border-t border-slate-200">
            <div className="flex items-center justify-between mb-4">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#e58400]">
                  Your Browsing History
                </p>
                <h2 className="text-lg sm:text-xl font-extrabold text-slate-900">
                  Recently Viewed
                </h2>
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-5">
              {recentlyViewedProducts.map((item) => (
                <div
                  key={`rv-${item.id}`}
                  onClick={() => onNavigate('product', { productId: item.id })}
                  className="group bg-white rounded-xl border border-slate-200 hover:border-amber-300 overflow-hidden cursor-pointer transition-all hover:shadow-md flex flex-col"
                >
                  <div className="aspect-square w-full overflow-hidden bg-slate-50">
                    <ProductImage product={item} size="md" showBadge={false} />
                  </div>
                  <div className="p-2.5 flex-1 flex flex-col justify-between">
                    <div>
                      <p className="text-[10px] font-bold uppercase text-slate-500 truncate">
                        {item.brand}
                      </p>
                      <h4 className="text-xs font-bold text-slate-900 line-clamp-2 mt-0.5 group-hover:text-[#e58400]">
                        {item.name}
                      </h4>
                    </div>
                    <p className="text-sm font-black text-slate-900 mt-2 tabular-nums">
                      {formatPrice(item.price)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* 5. Fullscreen Lightbox Zoom Modal */}
        {isLightboxOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-md">
            <div className="relative w-full max-w-4xl bg-white border border-slate-200 rounded-xl p-6 sm:p-8 shadow-2xl flex flex-col items-center">
              {/* Lightbox Header */}
              <div className="w-full flex items-center justify-between pb-4 border-b border-slate-200">
                <div>
                  <span className="text-xs font-bold uppercase text-[#e58400] tracking-wider">
                    {product.brand}
                  </span>
                  <h3 className="text-base sm:text-lg font-black text-slate-900">
                    {product.name} — High Definition Inspector
                  </h3>
                </div>
                <button
                  onClick={() => setIsLightboxOpen(false)}
                  className="p-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 hover:text-slate-900 transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Lightbox Visual Area */}
              <div className="w-full h-96 sm:h-[450px] flex items-center justify-center p-8 overflow-hidden bg-slate-50 my-4 rounded-xl border border-slate-200">
                <div
                  style={{
                    transform: `scale(${lightboxScale}) ${(galleryViews[activeGalleryIndex] || galleryViews[0]).transform}`,
                    transition: 'transform 0.2s ease-out',
                  }}
                >
                  <ProductImage
                    product={product}
                    size="xl"
                    showBadge={false}
                    selectedColor={activeColorObj?.hex}
                    imageUrl={(galleryViews[activeGalleryIndex] || galleryViews[0])?.imageUrl}
                  />
                </div>
              </div>

              {/* Lightbox Zoom Controls & Color Swatches */}
              <div className="w-full pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-2 text-xs font-bold">
                  <span className="text-slate-500">Scale:</span>
                  {[1, 1.5, 2].map((s) => (
                    <button
                      key={s}
                      onClick={() => setLightboxScale(s)}
                      className={`px-3 py-1 rounded-lg border cursor-pointer ${
                        lightboxScale === s
                          ? 'border-[#e58400] bg-slate-100 text-slate-900'
                          : 'border-slate-200 bg-slate-50 text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {s * 100}%
                    </button>
                  ))}
                </div>

                {/* Color switcher inside lightbox */}
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-500">Color:</span>
                  <div className="flex items-center gap-2">
                    {product.colors.map((c) => (
                      <button
                        key={c.name}
                        onClick={() => setSelectedColor(c.name)}
                        className={`w-6 h-6 rounded-full border border-slate-200 cursor-pointer ${
                          selectedColor === c.name ? 'ring-2 ring-[#e58400] scale-110' : ''
                        }`}
                        style={{ backgroundColor: c.hex }}
                        title={c.name}
                      />
                    ))}
                  </div>
                </div>

                <button
                  onClick={() => {
                    setIsLightboxOpen(false);
                    handleAddToCart();
                  }}
                  className="px-5 py-2.5 bg-[#e58400] hover:bg-[#c76f00] text-white text-xs font-bold rounded-lg cursor-pointer flex items-center gap-1.5"
                >
                  <ShoppingBag className="w-4 h-4" />
                  <span>Add to Cart ({formatPrice(product.price)})</span>
                </button>
              </div>
            </div>
          </div>
        )}

        <ShareModal payload={sharePayload} onClose={() => setSharePayload(null)} />
      </div>
    </div>
  );
};
