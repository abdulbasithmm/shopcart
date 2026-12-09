import React, { useState, useEffect } from 'react';
import {
  ShoppingBag,
  Trash2,
  ArrowRight,
  ShieldCheck,
  Tag,
  Check,
  ChevronRight,
  ArrowLeft,
  Bookmark,
  RotateCcw,
  Truck,
  Star,
  Plus,
  Minus,
  MessageCircle,
  Layers,
  Zap,
  ExternalLink,
} from 'lucide-react';
import { PageView, CartItem, Product, StorefrontSection } from '../types';
import { useCart } from '../context/CartContext';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useToast } from '../context/ToastContext';
import { ProductImage } from '../components/common/ProductImage';
import { fetchProducts } from '../services/productService';
import { formatPrice } from '../utils/format';
import {
  buildDigitalCartWhatsAppOrderUrl,
  openWhatsAppUrl,
  SHOPCART_WHATSAPP_NUMBER_DISPLAY,
} from '../utils/whatsapp';

interface CartPageProps {
  activeSection?: StorefrontSection;
  onNavigate: (
    page: PageView,
    params?: {
      productId?: string;
      digitalProductId?: string;
      category?: string;
      section?: StorefrontSection;
    }
  ) => void;
}

function getSafePurchaseUrl(raw?: string): string | null {
  if (!raw || typeof raw !== 'string') return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

export const CartPage: React.FC<CartPageProps> = ({ activeSection = 'shop', onNavigate }) => {
  const { t } = useLanguage();
  const { user } = useAuth();
  const { showToast } = useToast();
  const {
    cart,
    savedForLater,
    removeFromCart,
    updateQuantity,
    saveForLater,
    moveToCart,
    removeSavedForLater,
    clearCart,
    addToCart,
    subtotal,
    discountAmount,
    taxableSubtotal,
    shippingFee,
    taxAmount,
    gstBreakdown,
    hasConfiguredGst,
    hasUnconfiguredGst,
    unconfiguredGstProducts,
    total,
    coupon,
    applyCoupon,
    removeCoupon,
    refreshCartProducts,
    digitalCart,
    digitalCartCount,
    digitalSubtotal,
    removeDigitalFromCart,
    updateDigitalQuantity,
    clearDigitalCart,
  } = useCart();

  const isDigitalSection = activeSection === 'digital';
  const [digitalDeliveryEmail, setDigitalDeliveryEmail] = useState(user?.email || '');

  useEffect(() => {
    if (user?.email && !digitalDeliveryEmail) {
      setDigitalDeliveryEmail(user.email);
    }
  }, [user?.email, digitalDeliveryEmail]);

  useEffect(() => {
    if (!isDigitalSection) {
      void refreshCartProducts();
    }
  }, [refreshCartProducts, isDigitalSection]);

  const [couponInput, setCouponInput] = useState('');
  const [showClearConfirm, setShowClearConfirm] = useState(false);

  const freeShippingThreshold = 499;
  const progressPercent = Math.min(100, Math.round((subtotal / freeShippingThreshold) * 100));
  const amountNeeded = Math.max(0, freeShippingThreshold - subtotal);

  const handleApplyPromo = (e: React.FormEvent) => {
    e.preventDefault();
    if (couponInput.trim()) {
      applyCoupon(couponInput.trim());
      setCouponInput('');
    }
  };

  const handleQuickApply = (code: string) => {
    applyCoupon(code);
  };

  const handleQuantityInputChange = (
    item: CartItem,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const val = parseInt(e.target.value, 10);
    if (!isNaN(val)) {
      updateQuantity(item.product.id, val, item.selectedColor, item.selectedSize);
    }
  };

  const [recommendedProducts, setRecommendedProducts] = useState<Product[]>([]);

  useEffect(() => {
    if (isDigitalSection) return;
    let mounted = true;
    fetchProducts()
      .then((res) => {
        if (mounted) {
          setRecommendedProducts((res.products || []).slice(0, 4));
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [isDigitalSection]);

  const handleDigitalWhatsAppOrder = () => {
    if (digitalCart.length === 0) return;
    const url = buildDigitalCartWhatsAppOrderUrl({
      items: digitalCart.map((item) => ({
        productId: item.product.id,
        title: item.product.title,
        categoryName: item.product.categoryName,
        fileFormat: item.product.fileFormat,
        version: item.product.version,
        licenseType: item.product.licenseType,
        price: item.product.price,
        quantity: item.quantity,
      })),
      total: digitalSubtotal,
      customerName: user?.name,
      customerEmail: digitalDeliveryEmail.trim() || user?.email,
    });
    showToast('Opening WhatsApp to complete your Digital Cart order', 'info');
    openWhatsAppUrl(url);
  };

  if (isDigitalSection) {
    return (
      <div className="w-full max-w-full overflow-x-hidden bg-[#fffcf8] min-h-screen pb-24 md:pb-14">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-5 sm:py-8 space-y-6 sm:space-y-8 w-full">
          {/* Breadcrumb */}
          <nav className="flex items-center gap-2 text-xs text-slate-500">
            <button
              type="button"
              onClick={() => onNavigate('digital', { section: 'digital' })}
              className="hover:text-slate-900 transition-colors cursor-pointer"
            >
              Digital Products
            </button>
            <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
            <span className="text-slate-900 font-semibold">Digital Cart</span>
          </nav>

          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-baseline justify-between border-b border-orange-200/70 pb-4 gap-2">
            <div>
              <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight flex items-center gap-3">
                <span>Digital Products Cart</span>
                {digitalCart.length > 0 && (
                  <span className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-white text-[#c76800] border border-orange-200 tabular-nums">
                    {digitalCartCount} {digitalCartCount === 1 ? 'item' : 'items'}
                  </span>
                )}
              </h1>
              <p className="text-xs text-slate-600 mt-1">
                Review your selected digital downloads, edit quantities, or order instantly via
                WhatsApp.
              </p>
            </div>

            {digitalCart.length > 0 && (
              <div className="flex items-center gap-3">
                {showClearConfirm ? (
                  <div className="flex items-center gap-2 bg-rose-50 border border-rose-300 px-3 py-1.5 rounded-xl">
                    <span className="text-xs text-rose-800 font-semibold">
                      Clear digital cart?
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        clearDigitalCart();
                        setShowClearConfirm(false);
                      }}
                      className="text-xs font-bold text-rose-600 hover:text-rose-700 underline cursor-pointer"
                    >
                      Yes, clear
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowClearConfirm(false)}
                      className="text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer ml-1"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowClearConfirm(true)}
                    className="text-xs font-semibold text-rose-600 hover:text-rose-700 hover:underline flex items-center gap-1.5 cursor-pointer py-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Clear Cart</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {digitalCart.length === 0 ? (
            <div className="bg-white rounded-2xl p-6 sm:p-14 text-center border border-orange-200/80 w-full sm:max-w-2xl sm:mx-auto">
              <div className="w-20 h-20 rounded-2xl bg-orange-50 border border-orange-200 flex items-center justify-center mx-auto mb-5 text-[#e58400]">
                <Layers className="w-10 h-10 stroke-[1.75]" />
              </div>
              <h2 className="text-2xl font-bold text-slate-900 mb-2">
                Your digital cart is empty
              </h2>
              <p className="text-sm text-slate-600 mb-7 max-w-md mx-auto leading-relaxed">
                Explore eBooks, Notion &amp; Figma templates, courses, and creator tools. Tap
                &ldquo;Edit Cart&rdquo; on any digital product to add and manage items here.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => onNavigate('digital', { section: 'digital' })}
                  className="px-6 py-3 bg-[#e58400] hover:bg-[#c76f00] text-white font-bold text-sm rounded-xl transition-colors inline-flex items-center gap-2 cursor-pointer"
                >
                  <span>Browse Digital Products</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('categories', { section: 'digital' })}
                  className="px-5 py-3 bg-orange-50 hover:bg-orange-100 border border-orange-200 text-[#c76800] font-semibold text-sm rounded-xl transition-colors cursor-pointer"
                >
                  Digital Categories
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
              {/* Left Column: Digital Cart Items */}
              <div className="lg:col-span-8 space-y-5">
                <div className="p-4 bg-white rounded-2xl border border-orange-200/80 flex items-center gap-3 text-xs sm:text-sm text-slate-700">
                  <Zap className="w-5 h-5 text-[#e58400] shrink-0" />
                  <span>
                    <strong className="text-slate-900">Instant Digital Delivery</strong> — Digital
                    products carry zero shipping fees and are separate from your physical Shop
                    cart.
                  </span>
                </div>

                <div className="bg-white rounded-2xl border border-orange-200/80 overflow-hidden divide-y divide-orange-100">
                  {digitalCart.map((item) => {
                    const purchaseUrl = getSafePurchaseUrl(item.product.purchaseUrl);
                    return (
                      <div
                        key={item.product.id}
                        className="p-4 sm:p-6 flex flex-col sm:flex-row gap-4 sm:gap-5 items-start sm:items-center justify-between hover:bg-orange-50/30 transition-colors"
                      >
                        <div className="flex items-start sm:items-center gap-4 w-full sm:w-auto flex-1 min-w-0">
                          <button
                            type="button"
                            onClick={() =>
                              onNavigate('digital-product', {
                                digitalProductId: item.product.id,
                                section: 'digital',
                              })
                            }
                            className="w-24 h-20 sm:w-28 sm:h-20 rounded-xl overflow-hidden shrink-0 bg-slate-900 border border-slate-200 cursor-pointer"
                          >
                            <img
                              src={item.product.coverImage}
                              alt={item.product.title}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          </button>

                          <div className="space-y-1 flex-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2 text-[11px]">
                              <span className="font-bold uppercase tracking-wider text-[#e58400]">
                                {item.product.categoryName}
                              </span>
                              <span className="text-slate-500">· {item.product.fileFormat}</span>
                              {item.product.version && (
                                <span className="text-slate-500">· {item.product.version}</span>
                              )}
                            </div>

                            <h3
                              onClick={() =>
                                onNavigate('digital-product', {
                                  digitalProductId: item.product.id,
                                  section: 'digital',
                                })
                              }
                              className="text-sm font-bold text-slate-900 hover:text-[#e58400] transition-colors cursor-pointer line-clamp-1"
                            >
                              {item.product.title}
                            </h3>

                            {item.product.licenseType && (
                              <p className="text-xs text-slate-600">
                                License: <strong className="text-slate-800">{item.product.licenseType}</strong>
                              </p>
                            )}

                            <div className="text-xs font-bold text-slate-900 sm:hidden pt-1 tabular-nums">
                              {formatPrice(item.product.price)} / license
                            </div>

                            <div className="flex flex-wrap items-center gap-4 pt-2">
                              {purchaseUrl && (
                                <a
                                  href={purchaseUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-xs font-semibold text-[#c76800] hover:underline inline-flex items-center gap-1"
                                >
                                  <span>Direct Purchase Link</span>
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              )}

                              <button
                                type="button"
                                onClick={() => removeDigitalFromCart(item.product.id)}
                                className="text-xs font-semibold text-rose-600 hover:text-rose-700 transition-colors flex items-center gap-1 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Remove</span>
                              </button>
                            </div>
                          </div>
                        </div>

                        {/* Quantity Stepper & Line Total */}
                        <div className="flex items-center justify-between w-full sm:w-auto sm:gap-6 pt-3 sm:pt-0 border-t sm:border-t-0 border-orange-100">
                          <div className="flex items-center border border-orange-200 rounded-xl overflow-hidden bg-orange-50/40">
                            <button
                              type="button"
                              onClick={() =>
                                updateDigitalQuantity(item.product.id, item.quantity - 1)
                              }
                              className="p-2 text-slate-700 hover:bg-orange-100 hover:text-slate-900 transition-colors cursor-pointer"
                              title="Decrease quantity"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>

                            <input
                              type="number"
                              min="1"
                              max="99"
                              value={item.quantity}
                              onChange={(e) => {
                                const val = parseInt(e.target.value, 10);
                                if (!isNaN(val)) {
                                  updateDigitalQuantity(item.product.id, val);
                                }
                              }}
                              className="w-12 text-center text-xs font-bold text-slate-900 bg-transparent py-1.5 focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                              title="Direct quantity entry"
                            />

                            <button
                              type="button"
                              onClick={() =>
                                updateDigitalQuantity(item.product.id, item.quantity + 1)
                              }
                              className="p-2 text-slate-700 hover:bg-orange-100 hover:text-slate-900 transition-colors cursor-pointer"
                              title="Increase quantity"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <div className="text-right min-w-24">
                            <div className="text-base font-extrabold text-slate-900 tabular-nums">
                              {formatPrice(item.product.price * item.quantity)}
                            </div>
                            <div className="text-[11px] text-slate-500 hidden sm:block tabular-nums">
                              ({formatPrice(item.product.price)} / item)
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="flex items-center justify-between pt-1">
                  <button
                    type="button"
                    onClick={() => onNavigate('digital', { section: 'digital' })}
                    className="text-xs font-semibold text-slate-600 hover:text-slate-900 transition-colors flex items-center gap-1.5 cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Continue Browsing Digital Products</span>
                  </button>
                </div>
              </div>

              {/* Right Column: Digital Order Summary */}
              <div className="lg:col-span-4 space-y-6 lg:sticky lg:top-24">
                <div className="bg-white p-5 sm:p-6 rounded-2xl border border-orange-200/80 space-y-5">
                  <h2 className="text-base font-bold text-slate-900 pb-3 border-b border-orange-100 flex items-center justify-between">
                    <span>Digital Order Summary</span>
                    <span className="text-xs text-slate-500 font-normal">
                      {digitalCart.length} {digitalCart.length === 1 ? 'release' : 'releases'}
                    </span>
                  </h2>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="digital-cart-email"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Delivery Email for WhatsApp Order (optional)
                    </label>
                    <input
                      id="digital-cart-email"
                      type="email"
                      value={digitalDeliveryEmail}
                      onChange={(e) => setDigitalDeliveryEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full px-3.5 py-2.5 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#e58400]"
                    />
                  </div>

                  <div className="space-y-3 pt-3 border-t border-orange-100 text-xs">
                    <div className="flex justify-between text-slate-600">
                      <span>Digital Subtotal ({digitalCartCount} items)</span>
                      <span className="font-semibold text-slate-900 tabular-nums">
                        {formatPrice(digitalSubtotal)}
                      </span>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span>Digital Delivery</span>
                      <span className="font-bold text-[#0b5c37]">FREE · Instant</span>
                    </div>
                    <div className="flex justify-between items-baseline pt-4 border-t border-orange-100 text-slate-900 font-extrabold text-base">
                      <span>Order Total</span>
                      <span className="text-2xl text-[#e58400] tabular-nums font-black">
                        {formatPrice(digitalSubtotal)}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleDigitalWhatsAppOrder}
                    className="w-full py-3.5 bg-[#0b5c37] hover:bg-[#08472a] text-white text-sm font-bold rounded-xl transition-colors flex items-center justify-center gap-2 group cursor-pointer"
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span>Order Digital Cart on WhatsApp</span>
                    <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                  </button>

                  <div className="space-y-2.5 pt-3 border-t border-orange-100">
                    <div className="flex items-center gap-2 text-xs text-slate-600">
                      <Zap className="w-4 h-4 text-[#e58400] shrink-0" />
                      <span>Instant access &amp; download guidance after confirmation</span>
                    </div>
                    <div className="flex items-center gap-2 text-xs text-slate-600">
                      <ShieldCheck className="w-4 h-4 text-[#0b5c37] shrink-0" />
                      <span>Direct Shopcart Digital Support · {SHOPCART_WHATSAPP_NUMBER_DISPLAY}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-full overflow-x-hidden bg-slate-50 min-h-screen">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-5 sm:py-8 space-y-6 sm:space-y-8 w-full">
        {/* Breadcrumb Navigation */}
        <nav className="flex items-center gap-2 text-xs text-slate-500">
          <button
            onClick={() => onNavigate('home')}
            className="hover:text-slate-900 transition-colors cursor-pointer"
          >
            Home
          </button>
          <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
          <span className="text-slate-900 font-semibold">Shopping Cart</span>
        </nav>

        {/* Page Title & Actions */}
        <div className="flex flex-col sm:flex-row sm:items-baseline justify-between border-b border-slate-200 pb-4 gap-2">
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight flex items-center gap-3">
              <span>Shopping Cart</span>
              {cart.length > 0 && (
                <span className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-white text-slate-600 border border-slate-200">
                  {cart.reduce((sum, item) => sum + item.quantity, 0)} {cart.length === 1 ? 'item' : 'items'}
                </span>
              )}
            </h1>
            <p className="text-xs text-slate-600 mt-1">
              Review your selected products, adjust quantities, and proceed to WhatsApp checkout.
            </p>
          </div>

          {cart.length > 0 && (
            <div className="flex items-center gap-3">
              {showClearConfirm ? (
                <div className="flex items-center gap-2 bg-rose-50 border border-rose-300 px-3 py-1.5 rounded-xl">
                  <span className="text-xs text-rose-800 font-semibold">Clear all items?</span>
                  <button
                    onClick={() => {
                      clearCart();
                      setShowClearConfirm(false);
                    }}
                    className="text-xs font-bold text-rose-600 hover:text-rose-700 underline cursor-pointer"
                  >
                    Yes, clear
                  </button>
                  <button
                    onClick={() => setShowClearConfirm(false)}
                    className="text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer ml-1"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => setShowClearConfirm(true)}
                  className="text-xs font-semibold text-rose-600 hover:text-rose-700 hover:underline flex items-center gap-1.5 cursor-pointer py-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear Cart</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Cart Content */}
        {cart.length === 0 ? (
          <div className="space-y-8 sm:space-y-12">
            {/* Empty Cart Banner */}
            <div className="bg-white rounded-2xl p-6 sm:p-14 text-center border border-slate-200 w-full sm:max-w-2xl sm:mx-auto">
              <div className="w-20 h-20 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-center mx-auto mb-5 text-slate-600">
                <ShoppingBag className="w-10 h-10 stroke-[1.75]" />
              </div>
              <h2 className="text-2xl font-bold text-slate-900 mb-2">
                Your shopping cart is empty
              </h2>
              <p className="text-sm text-slate-600 mb-7 max-w-md mx-auto leading-relaxed">
                Looks like you haven&apos;t added any products yet. Browse our catalog to find what you need.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  onClick={() => onNavigate('shop')}
                  className="px-6 py-3 bg-[#e58400] hover:bg-[#c76f00] text-white font-bold text-sm rounded-xl transition-colors inline-flex items-center gap-2 cursor-pointer"
                >
                  <span>Start Shopping</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  onClick={() => onNavigate('shop', { category: 'Electronics' })}
                  className="px-5 py-3 bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-900 font-semibold text-sm rounded-xl transition-colors cursor-pointer"
                >
                  Browse Top Deals
                </button>
              </div>
            </div>

            {/* Saved for Later section */}
            {savedForLater.length > 0 && (
              <div className="space-y-4 pt-6 border-t border-slate-200">
                <div>
                  <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                    <Bookmark className="w-5 h-5 text-[#e58400]" />
                    <span>Saved for Later ({savedForLater.length})</span>
                  </h3>
                  <p className="text-xs text-slate-600">
                    Items you saved while shopping. Move them back to your cart anytime.
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {savedForLater.map((item) => (
                    <div
                      key={`saved-${item.product.id}-${item.selectedColor || ''}-${item.selectedSize || ''}`}
                      className="p-4 bg-white rounded-2xl border border-slate-200 flex gap-4 items-center"
                    >
                      <div
                        className="w-20 h-20 rounded-xl overflow-hidden shrink-0 bg-slate-50 cursor-pointer"
                        onClick={() => onNavigate('product', { productId: item.product.id })}
                      >
                        <ProductImage
                          product={item.product}
                          size="sm"
                          showBadge={false}
                          selectedColor={
                            item.selectedColor
                              ? item.product.colors.find((c) => c.name === item.selectedColor)?.hex
                              : undefined
                          }
                        />
                      </div>
                      <div className="flex-1 min-w-0">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-[#e58400]">
                          {item.product.brand}
                        </span>
                        <h4
                          onClick={() => onNavigate('product', { productId: item.product.id })}
                          className="text-xs font-bold text-slate-900 truncate hover:text-[#e58400] cursor-pointer"
                        >
                          {item.product.name}
                        </h4>
                        <div className="text-xs font-black text-slate-900 mt-1 tabular-nums">
                          {formatPrice(item.product.price)}
                        </div>
                        <div className="flex items-center gap-2 mt-2">
                          <button
                            onClick={() => moveToCart(item)}
                            className="px-2.5 py-1 bg-[#e58400] hover:bg-[#c76f00] text-white text-[11px] font-bold rounded-lg transition-colors cursor-pointer"
                          >
                            Move to Cart
                          </button>
                          <button
                            onClick={() =>
                              removeSavedForLater(
                                item.product.id,
                                item.selectedColor,
                                item.selectedSize
                              )
                            }
                            className="p-1 text-slate-500 hover:text-rose-600 transition-colors cursor-pointer"
                            title="Remove item"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Popular Recommendations */}
            {recommendedProducts.length > 0 && (
              <div className="space-y-4 pt-6 border-t border-slate-200">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                      <Star className="w-5 h-5 text-amber-400 fill-amber-400" />
                      <span>Popular Recommendations</span>
                    </h3>
                    <p className="text-xs text-slate-600">
                      Frequently purchased products from our catalog.
                    </p>
                  </div>
                  <button
                    onClick={() => onNavigate('shop')}
                    className="text-xs font-semibold text-slate-600 hover:text-slate-900 flex items-center gap-1 cursor-pointer"
                  >
                    <span>View Full Catalog</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5">
                  {recommendedProducts.map((prod) => (
                    <div
                      key={prod.id}
                      className="bg-white rounded-2xl border border-slate-200 hover:border-slate-400 overflow-hidden transition-colors flex flex-col group"
                    >
                      <div
                        className="h-44 bg-slate-50 cursor-pointer overflow-hidden relative"
                        onClick={() => onNavigate('product', { productId: prod.id })}
                      >
                        <ProductImage product={prod} size="sm" showBadge={false} />
                        {prod.originalPrice > prod.price && (
                          <span className="absolute top-2 left-2 px-2 py-0.5 bg-white/95 border border-slate-200 text-[#e58400] text-[10px] font-bold rounded-md">
                            {Math.round(((prod.originalPrice - prod.price) / prod.originalPrice) * 100)}% OFF
                          </span>
                        )}
                      </div>
                      <div className="p-4 flex flex-col flex-1">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-600">
                          {prod.brand}
                        </span>
                        <h4
                          onClick={() => onNavigate('product', { productId: prod.id })}
                          className="text-xs font-bold text-slate-900 hover:text-[#e58400] cursor-pointer line-clamp-1 mt-0.5"
                        >
                          {prod.name}
                        </h4>
                        <div className="flex items-center gap-1 text-[11px] text-amber-400 font-bold mt-1">
                          <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                          <span>{prod.rating}</span>
                          <span className="text-slate-500 font-normal">({prod.reviewsCount})</span>
                        </div>
                        <div className="mt-auto pt-3 flex items-center justify-between gap-2">
                          <div className="text-sm font-extrabold text-slate-900 tabular-nums">
                            {formatPrice(prod.price)}
                          </div>
                          <button
                            onClick={() => addToCart(prod, 1)}
                            className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-900 text-xs font-semibold rounded-lg transition-colors cursor-pointer"
                          >
                            Add
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
            {/* Left Column: Cart Items List & Saved for Later */}
            <div className="lg:col-span-8 space-y-5">
              {/* Free shipping bar indicator */}
              <div className="p-4 bg-white rounded-2xl border border-slate-200">
                <div className="flex justify-between items-center text-xs font-semibold text-slate-600 mb-2">
                  <span className="flex items-center gap-1.5">
                    <Truck className="w-4 h-4 text-[#e58400] shrink-0" />
                    {amountNeeded > 0 ? (
                      <span>
                        Add <strong className="text-slate-900">{formatPrice(amountNeeded)}</strong> more to unlock{' '}
                        <strong className="text-[#e58400]">FREE Express Shipping</strong>
                      </span>
                    ) : (
                      <span className="text-[#e58400] font-bold flex items-center gap-1">
                        <Check className="w-4 h-4" />
                        Congratulations! You unlocked FREE Express Delivery!
                      </span>
                    )}
                  </span>
                  <span className="text-slate-900 tabular-nums">{progressPercent}%</span>
                </div>
                <div className="w-full bg-slate-200 h-1.5 rounded-full overflow-hidden">
                  <div
                    className="bg-amber-500 h-full rounded-full transition-all duration-300"
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>
              </div>

              {/* Itemized Cards */}
              <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden divide-y divide-slate-200">
                {cart.map((item) => {
                  const maxStock = item.product.stockCount || 99;
                  const isMaxReached = item.quantity >= maxStock;

                  return (
                    <div
                      key={`${item.product.id}-${item.selectedColor || ''}-${item.selectedSize || ''}`}
                      className="p-4 sm:p-6 flex flex-col sm:flex-row gap-4 sm:gap-5 items-start sm:items-center justify-between hover:bg-slate-100/60 transition-colors"
                    >
                      {/* Product Visual & Info */}
                      <div className="flex items-start sm:items-center gap-4 w-full sm:w-auto flex-1">
                        <div
                          className="w-20 h-20 sm:w-24 sm:h-24 rounded-xl overflow-hidden shrink-0 bg-slate-50 border border-slate-200 cursor-pointer"
                          onClick={() => onNavigate('product', { productId: item.product.id })}
                        >
                          <ProductImage
                            product={item.product}
                            size="sm"
                            showBadge={false}
                            selectedColor={
                              item.selectedColor
                                ? item.product.colors.find((c) => c.name === item.selectedColor)?.hex
                                : undefined
                            }
                          />
                        </div>

                        <div className="space-y-1 flex-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-[11px]">
                            <span className="font-bold uppercase tracking-wider text-[#e58400]">
                              {item.product.brand}
                            </span>
                            {item.product.inStock && (
                              <span className="text-slate-600">· In Stock ({maxStock} left)</span>
                            )}
                            {typeof item.product.gstRate === 'number' &&
                              Number.isFinite(item.product.gstRate) &&
                              item.product.gstRate >= 0 &&
                              item.product.gstRate <= 100 && (
                                <span className="text-slate-500">· GST {item.product.gstRate}%</span>
                              )}
                          </div>

                          <h3
                            onClick={() => onNavigate('product', { productId: item.product.id })}
                            className="text-sm font-bold text-slate-900 hover:text-[#e58400] transition-colors cursor-pointer line-clamp-1"
                          >
                            {item.product.name}
                          </h3>

                          {/* Selected Variants */}
                          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 pt-0.5">
                            {item.selectedColor && (
                              <span className="inline-flex items-center gap-1 bg-slate-50 border border-slate-200 px-2 py-0.5 rounded-md text-[11px]">
                                Color: <strong className="text-slate-900">{item.selectedColor}</strong>
                              </span>
                            )}
                            {item.selectedSize && (
                              <span className="inline-flex items-center gap-1 bg-slate-50 border border-slate-200 px-2 py-0.5 rounded-md text-[11px]">
                                Size: <strong className="text-slate-900">{item.selectedSize}</strong>
                              </span>
                            )}
                          </div>

                          {/* Mobile unit price */}
                          <div className="text-xs font-bold text-slate-900 sm:hidden pt-1 tabular-nums">
                            {formatPrice(item.product.price)} / unit
                          </div>

                          {/* Inline Actions */}
                          <div className="flex items-center gap-4 pt-2">
                            <button
                              onClick={() =>
                                saveForLater(
                                  item.product.id,
                                  item.selectedColor,
                                  item.selectedSize
                                )
                              }
                              className="text-xs font-semibold text-slate-600 hover:text-slate-900 transition-colors flex items-center gap-1 cursor-pointer"
                            >
                              <Bookmark className="w-3.5 h-3.5" />
                              <span>Save for later</span>
                            </button>

                            <button
                              onClick={() =>
                                removeFromCart(
                                  item.product.id,
                                  item.selectedColor,
                                  item.selectedSize
                                )
                              }
                              className="text-xs font-semibold text-rose-600 hover:text-rose-700 transition-colors flex items-center gap-1 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Remove</span>
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Quantity Stepper & Line Total */}
                      <div className="flex items-center justify-between w-full sm:w-auto sm:gap-6 pt-3 sm:pt-0 border-t sm:border-t-0 border-slate-200">
                        <div className="flex flex-col items-center">
                          <div className="flex items-center border border-slate-200 rounded-xl overflow-hidden bg-slate-50">
                            <button
                              onClick={() =>
                                updateQuantity(
                                  item.product.id,
                                  item.quantity - 1,
                                  item.selectedColor,
                                  item.selectedSize
                                )
                              }
                              className="p-2 text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer"
                              title="Decrease quantity"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>

                            <input
                              type="number"
                              min="1"
                              max={maxStock}
                              value={item.quantity}
                              onChange={(e) => handleQuantityInputChange(item, e)}
                              className="w-12 text-center text-xs font-bold text-slate-900 bg-transparent py-1.5 focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                              title="Direct quantity entry"
                            />

                            <button
                              onClick={() =>
                                updateQuantity(
                                  item.product.id,
                                  item.quantity + 1,
                                  item.selectedColor,
                                  item.selectedSize
                                )
                              }
                              disabled={isMaxReached}
                              className={`p-2 transition-colors ${
                                isMaxReached
                                  ? 'text-slate-300 cursor-not-allowed'
                                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer'
                              }`}
                              title={isMaxReached ? 'Max stock reached' : 'Increase quantity'}
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          {isMaxReached && (
                            <span className="text-[10px] text-amber-400 font-semibold mt-1">
                              Max limit ({maxStock})
                            </span>
                          )}
                        </div>

                        {/* Line Total */}
                        <div className="text-right min-w-24">
                          <div className="text-base font-extrabold text-slate-900 tabular-nums">
                            {formatPrice(item.product.price * item.quantity)}
                          </div>
                          <div className="text-[11px] text-slate-500 hidden sm:block tabular-nums">
                            ({formatPrice(item.product.price)} / unit)
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Continue shopping button */}
              <div className="flex items-center justify-between pt-1">
                <button
                  onClick={() => onNavigate('shop')}
                  className="text-xs font-semibold text-slate-600 hover:text-slate-900 transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Continue Browsing Products</span>
                </button>

                <div className="text-xs text-slate-500 flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#e58400]" />
                  <span>Safe &amp; Direct WhatsApp Ordering</span>
                </div>
              </div>

              {/* Saved For Later Section */}
              {savedForLater.length > 0 && (
                <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4 mt-6">
                  <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                    <div className="flex items-center gap-2">
                      <Bookmark className="w-5 h-5 text-[#e58400]" />
                      <h3 className="text-base font-bold text-slate-900">
                        Saved for Later ({savedForLater.length})
                      </h3>
                    </div>
                    <span className="text-xs text-slate-500">
                      Move to cart anytime
                    </span>
                  </div>

                  <div className="divide-y divide-slate-200">
                    {savedForLater.map((item) => (
                      <div
                        key={`saved-${item.product.id}-${item.selectedColor || ''}-${item.selectedSize || ''}`}
                        className="py-4 flex flex-col sm:flex-row items-center justify-between gap-4"
                      >
                        <div className="flex items-center gap-4 w-full sm:w-auto">
                          <div
                            className="w-16 h-16 rounded-xl bg-slate-50 border border-slate-200 overflow-hidden shrink-0 cursor-pointer"
                            onClick={() => onNavigate('product', { productId: item.product.id })}
                          >
                            <ProductImage
                              product={item.product}
                              size="sm"
                              showBadge={false}
                              selectedColor={
                                item.selectedColor
                                  ? item.product.colors.find((c) => c.name === item.selectedColor)?.hex
                                  : undefined
                              }
                            />
                          </div>
                          <div>
                            <span className="text-[10px] font-bold uppercase tracking-wider text-[#e58400]">
                              {item.product.brand}
                            </span>
                            <h4
                              onClick={() => onNavigate('product', { productId: item.product.id })}
                              className="text-xs font-bold text-slate-900 hover:text-[#e58400] cursor-pointer line-clamp-1"
                            >
                              {item.product.name}
                            </h4>
                            <div className="flex items-center gap-2 text-[11px] text-slate-600">
                              <span>{formatPrice(item.product.price)}</span>
                              {item.selectedColor && <span>· Color: {item.selectedColor}</span>}
                              {item.selectedSize && <span>· Size: {item.selectedSize}</span>}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-3 w-full sm:w-auto justify-end">
                          <button
                            onClick={() => moveToCart(item)}
                            className="px-3.5 py-2 bg-[#e58400] hover:bg-[#c76f00] text-white text-xs font-bold rounded-xl transition-colors cursor-pointer"
                          >
                            Move to Cart
                          </button>
                          <button
                            onClick={() =>
                              removeSavedForLater(
                                item.product.id,
                                item.selectedColor,
                                item.selectedSize
                              )
                            }
                            className="p-1.5 text-slate-500 hover:text-rose-600 transition-colors cursor-pointer"
                            title="Remove from saved for later"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Right Column: Order Summary & Coupon */}
            <div className="lg:col-span-4 space-y-6 lg:sticky lg:top-24">
              <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 space-y-6">
                <h2 className="text-base font-bold text-slate-900 pb-3 border-b border-slate-200 flex items-center justify-between">
                  <span>Order Summary</span>
                  <span className="text-xs text-slate-500 font-normal">
                    {cart.length} distinct {cart.length === 1 ? 'item' : 'items'}
                  </span>
                </h2>

                {/* Coupon Form */}
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-slate-600">
                    Have a Promo Code?
                  </label>
                  {coupon ? (
                    <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-amber-300 text-xs">
                      <div className="flex items-center gap-2">
                        <Tag className="w-4 h-4 text-[#e58400] shrink-0" />
                        <div>
                          <strong className="text-slate-900 font-bold">{coupon.code}</strong>
                          <span className="block text-[11px] text-[#e58400]">
                            {coupon.description}
                          </span>
                        </div>
                      </div>
                      <button
                        onClick={removeCoupon}
                        className="text-rose-600 hover:text-rose-700 font-bold text-xs cursor-pointer ml-2"
                      >
                        Remove
                      </button>
                    </div>
                  ) : (
                    <form onSubmit={handleApplyPromo} className="flex gap-2">
                      <input
                        type="text"
                        placeholder="e.g. SHOPCART10"
                        value={couponInput}
                        onChange={(e) => setCouponInput(e.target.value)}
                        className="flex-1 px-3.5 py-2.5 text-xs bg-slate-50 border border-slate-200 text-slate-900 placeholder:text-slate-400 rounded-xl uppercase tracking-wider font-mono focus:outline-none focus:border-[#e58400] transition-colors"
                      />
                      <button
                        type="submit"
                        disabled={!couponInput.trim()}
                        className="px-4 py-2.5 bg-[#e58400] hover:bg-[#c76f00] disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-bold rounded-xl transition-colors cursor-pointer"
                      >
                        Apply
                      </button>
                    </form>
                  )}

                  {!coupon && (
                    <div className="pt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                      <span>Available:</span>
                      <button
                        onClick={() => handleQuickApply('SHOPCART10')}
                        className="px-2 py-0.5 bg-slate-50 hover:bg-slate-100 text-[#e58400] font-mono font-bold rounded-md border border-slate-200 cursor-pointer transition-colors"
                      >
                        SHOPCART10
                      </button>
                      <button
                        onClick={() => handleQuickApply('SAVE20')}
                        className="px-2 py-0.5 bg-slate-50 hover:bg-slate-100 text-[#e58400] font-mono font-bold rounded-md border border-slate-200 cursor-pointer transition-colors"
                      >
                        SAVE20
                      </button>
                    </div>
                  )}
                </div>

                {/* Cost Breakdown */}
                <div className="space-y-3 pt-4 border-t border-slate-200 text-xs">
                  <div className="flex justify-between text-slate-600">
                    <span>Subtotal</span>
                    <span className="font-semibold text-slate-900 tabular-nums">
                      {formatPrice(subtotal)}
                    </span>
                  </div>

                  {discountAmount > 0 && (
                    <div className="flex justify-between text-[#e58400] font-semibold">
                      <span className="flex items-center gap-1">
                        <Tag className="w-3.5 h-3.5" />
                        Discount ({coupon?.code})
                      </span>
                      <span className="tabular-nums">-{formatPrice(discountAmount)}</span>
                    </div>
                  )}

                  <div className="flex justify-between text-slate-600">
                    <span>Estimated Shipping</span>
                    <span className="font-semibold tabular-nums text-slate-900">
                      {shippingFee === 0 ? (
                        <strong className="text-[#e58400] font-bold">FREE</strong>
                      ) : (
                        formatPrice(shippingFee)
                      )}
                    </span>
                  </div>

                  {discountAmount > 0 && hasConfiguredGst && (
                    <div className="flex justify-between text-slate-600">
                      <span>Taxable Value</span>
                      <span className="font-semibold text-slate-900 tabular-nums">
                        {formatPrice(taxableSubtotal)}
                      </span>
                    </div>
                  )}

                  {hasConfiguredGst && (
                    <>
                      <div className="flex justify-between text-slate-600">
                        <span>GST / Tax</span>
                        <span className="font-semibold text-slate-900 tabular-nums">
                          {formatPrice(taxAmount)}
                        </span>
                      </div>

                      {gstBreakdown.length > 0 && (
                        <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 space-y-1 text-[11px] text-slate-600">
                          {gstBreakdown.map((entry) => (
                            <div key={entry.gstRate} className="flex justify-between items-center gap-2">
                              <span>
                                GST @ {entry.gstRate}%{' '}
                                <span className="text-slate-500">
                                  ({formatPrice(entry.taxableAmount)} taxable)
                                </span>
                              </span>
                              <span className="font-semibold text-slate-900 tabular-nums">
                                {formatPrice(entry.taxAmount)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}

                      {hasUnconfiguredGst && (
                        <p className="text-[11px] text-slate-500 leading-relaxed">
                          Note: GST is calculated only for items with a configured slab (
                          {unconfiguredGstProducts.join(', ')} excluded).
                        </p>
                      )}
                    </>
                  )}

                  <div className="flex justify-between items-baseline pt-4 border-t border-slate-200 text-slate-900 font-extrabold text-base">
                    <span>{t.cart.orderTotal}</span>
                    <div className="text-right">
                      <span className="text-2xl text-[#e58400] tabular-nums font-black block">
                        {formatPrice(total)}
                      </span>
                      <span className="text-[10px] text-slate-500 font-normal">
                        {hasConfiguredGst
                          ? 'Includes applicable GST and shipping'
                          : 'Includes product prices and shipping'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Checkout CTA Button */}
                <button
                  onClick={() => onNavigate('checkout')}
                  className="w-full py-3.5 bg-[#e58400] hover:bg-[#c76f00] text-white text-sm font-bold rounded-xl transition-colors flex items-center justify-center gap-2 group cursor-pointer"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>{t.cart.proceedToWhatsAppOrder}</span>
                  <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                </button>

                {/* Trust Guarantees */}
                <div className="space-y-2.5 pt-3 border-t border-slate-200">
                  <div className="flex items-center gap-2 text-xs text-slate-600">
                    <ShieldCheck className="w-4 h-4 text-[#e58400] shrink-0" />
                    <span>{t.cart.sslEncrypted}</span>
                  </div>
                  <div className="flex items-center gap-2 text-xs text-slate-600">
                    <RotateCcw className="w-4 h-4 text-slate-600 shrink-0" />
                    <span>30-Day hassle-free return guarantee</span>
                  </div>
                  <div className="flex items-center gap-2 text-xs text-slate-600">
                    <Truck className="w-4 h-4 text-slate-600 shrink-0" />
                    <span>Free tracked express shipping on orders over ₹499</span>
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-200 text-center text-[11px] text-slate-500">
                  WhatsApp Checkout · <span className="font-mono text-slate-600">+91 8547515968</span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
