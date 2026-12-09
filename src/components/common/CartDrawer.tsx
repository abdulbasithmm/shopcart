import React from 'react';
import {
  X,
  Trash2,
  ArrowRight,
  ShoppingBag,
  ShieldCheck,
  MessageCircle,
  Layers,
  Zap,
} from 'lucide-react';
import { useCart } from '../../context/CartContext';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useToast } from '../../context/ToastContext';
import { PageView, StorefrontSection } from '../../types';
import { ProductImage } from './ProductImage';
import { formatPrice } from '../../utils/format';
import { buildDigitalCartWhatsAppOrderUrl, openWhatsAppUrl } from '../../utils/whatsapp';

interface CartDrawerProps {
  onNavigate: (
    page: PageView,
    params?: { digitalProductId?: string; section?: StorefrontSection }
  ) => void;
}

export const CartDrawer: React.FC<CartDrawerProps> = ({ onNavigate }) => {
  const { t } = useLanguage();
  const { user } = useAuth();
  const { showToast } = useToast();
  const {
    cart,
    isCartDrawerOpen,
    setIsCartDrawerOpen,
    cartDrawerSection,
    removeFromCart,
    updateQuantity,
    subtotal,
    shippingFee,
    cartCount,
    digitalCart,
    digitalCartCount,
    digitalSubtotal,
    removeDigitalFromCart,
    updateDigitalQuantity,
  } = useCart();

  if (!isCartDrawerOpen) return null;

  const isDigital = cartDrawerSection === 'digital';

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
      customerEmail: user?.email,
    });
    showToast('Opening WhatsApp for your Digital Cart order', 'info');
    setIsCartDrawerOpen(false);
    openWhatsAppUrl(url);
  };

  if (isDigital) {
    return (
      <div className="fixed inset-0 z-50 flex justify-end">
        {/* Backdrop */}
        <div
          className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs transition-opacity duration-300"
          onClick={() => setIsCartDrawerOpen(false)}
        />

        {/* Digital Cart Editor Drawer */}
        <div className="relative w-full max-w-md bg-[#fffcf8] border-l border-orange-200/80 h-full shadow-2xl flex flex-col z-10 animate-in slide-in-from-right duration-300">
          {/* Header */}
          <div className="p-4 border-b border-orange-200/70 flex items-center justify-between bg-white">
            <div className="flex items-center gap-2">
              <Layers className="w-5 h-5 text-[#e58400]" />
              <h2 className="text-base font-bold text-slate-900">Digital Cart</h2>
              <span className="text-xs bg-orange-50 text-[#c76800] font-semibold px-2 py-0.5 rounded-md border border-orange-200 tabular-nums">
                {digitalCartCount} {digitalCartCount === 1 ? 'item' : 'items'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setIsCartDrawerOpen(false)}
              className="p-2 text-slate-600 hover:text-slate-900 rounded-lg transition-colors cursor-pointer"
              aria-label="Close digital cart"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Instant Delivery Strip */}
          <div className="px-4 py-3 bg-orange-50/70 border-b border-orange-200/60 flex items-center gap-2 text-xs text-slate-700">
            <Zap className="w-4 h-4 text-[#e58400] shrink-0" />
            <span>
              <strong className="text-slate-900">Instant Digital Delivery</strong> · No physical
              shipping fees
            </span>
          </div>

          {/* Digital Cart Item List */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {digitalCart.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full text-center py-12">
                <div className="w-16 h-16 rounded-2xl bg-white border border-orange-200 flex items-center justify-center mb-4 text-[#e58400]">
                  <Layers className="w-8 h-8" />
                </div>
                <h3 className="text-base font-semibold text-slate-900 mb-1">
                  Your Digital Cart is empty
                </h3>
                <p className="text-xs text-slate-600 mb-6 max-w-xs">
                  Add eBooks, Notion &amp; Figma templates, courses, or creator tools to edit your
                  digital order here.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setIsCartDrawerOpen(false);
                    onNavigate('digital', { section: 'digital' });
                  }}
                  className="px-5 py-2.5 bg-[#e58400] hover:bg-[#c76f00] text-white text-xs font-bold rounded-xl transition-colors cursor-pointer"
                >
                  Browse Digital Products
                </button>
              </div>
            ) : (
              digitalCart.map((item) => (
                <div
                  key={item.product.id}
                  className="flex gap-3 p-3 rounded-xl border border-orange-200/80 hover:border-[#e58400]/60 transition-colors bg-white"
                >
                  {/* Cover thumbnail */}
                  <button
                    type="button"
                    onClick={() => {
                      setIsCartDrawerOpen(false);
                      onNavigate('digital-product', {
                        digitalProductId: item.product.id,
                        section: 'digital',
                      });
                    }}
                    className="w-20 h-16 shrink-0 rounded-lg overflow-hidden bg-slate-900 border border-slate-200 cursor-pointer"
                  >
                    <img
                      src={item.product.coverImage}
                      alt={item.product.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </button>

                  {/* Info */}
                  <div className="flex-1 flex flex-col justify-between min-w-0">
                    <div>
                      <div className="flex items-start justify-between gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setIsCartDrawerOpen(false);
                            onNavigate('digital-product', {
                              digitalProductId: item.product.id,
                              section: 'digital',
                            });
                          }}
                          className="text-left text-xs font-semibold text-slate-900 hover:text-[#e58400] line-clamp-2 cursor-pointer"
                        >
                          {item.product.title}
                        </button>
                        <button
                          type="button"
                          onClick={() => removeDigitalFromCart(item.product.id)}
                          className="text-slate-500 hover:text-rose-600 transition-colors p-1 cursor-pointer shrink-0"
                          title="Remove from Digital Cart"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <p className="text-[11px] text-[#c76800] font-semibold mt-0.5 truncate">
                        {item.product.categoryName} · {item.product.fileFormat}
                      </p>
                    </div>

                    {/* Quantity and Price */}
                    <div className="flex items-center justify-between mt-2 pt-2 border-t border-orange-100">
                      <div className="flex items-center border border-orange-200 rounded-lg bg-orange-50/40 overflow-hidden">
                        <button
                          type="button"
                          onClick={() =>
                            updateDigitalQuantity(item.product.id, item.quantity - 1)
                          }
                          className="px-2.5 py-0.5 text-xs text-slate-700 hover:bg-orange-100 hover:text-slate-900 transition-colors cursor-pointer"
                          aria-label="Decrease quantity"
                        >
                          -
                        </button>
                        <span className="px-2.5 py-0.5 text-xs font-semibold text-slate-900 tabular-nums">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            updateDigitalQuantity(item.product.id, item.quantity + 1)
                          }
                          className="px-2.5 py-0.5 text-xs text-slate-700 hover:bg-orange-100 hover:text-slate-900 transition-colors cursor-pointer"
                          aria-label="Increase quantity"
                        >
                          +
                        </button>
                      </div>

                      <div className="text-xs font-bold text-slate-900 tabular-nums">
                        {formatPrice(item.product.price * item.quantity)}
                      </div>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Footer Actions */}
          {digitalCart.length > 0 && (
            <div className="p-4 border-t border-orange-200/70 bg-white space-y-3">
              <div className="space-y-1 text-xs">
                <div className="flex justify-between text-slate-600">
                  <span>
                    Digital Subtotal ({digitalCartCount}{' '}
                    {digitalCartCount === 1 ? 'item' : 'items'}):
                  </span>
                  <span className="font-bold text-slate-900 tabular-nums text-sm">
                    {formatPrice(digitalSubtotal)}
                  </span>
                </div>
                <div className="flex justify-between text-slate-500 text-[11px]">
                  <span>Delivery</span>
                  <span className="text-[#0b5c37] font-semibold">Instant Digital (FREE)</span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setIsCartDrawerOpen(false);
                    onNavigate('cart', { section: 'digital' });
                  }}
                  className="w-full py-2.5 px-3 bg-white hover:bg-orange-50 border border-orange-200 text-slate-900 text-xs font-semibold rounded-xl transition-colors text-center cursor-pointer"
                >
                  Open Digital Cart
                </button>

                <button
                  type="button"
                  onClick={handleDigitalWhatsAppOrder}
                  className="w-full py-2.5 px-3 bg-[#0b5c37] hover:bg-[#08472a] text-white text-xs font-bold rounded-xl transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">WhatsApp Order</span>
                  <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] text-slate-500 pt-1">
                <span className="inline-flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#0b5c37]" />
                  <span>Verified Shopcart Digital Delivery</span>
                </span>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  const freeShippingThreshold = 499;
  const progressPercent = Math.min(100, Math.round((subtotal / freeShippingThreshold) * 100));
  const amountNeeded = Math.max(0, freeShippingThreshold - subtotal);

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs transition-opacity duration-300"
        onClick={() => setIsCartDrawerOpen(false)}
      />

      {/* Physical Shop Cart Drawer */}
      <div className="relative w-full max-w-md bg-slate-50 border-l border-slate-200 h-full shadow-2xl flex flex-col z-10 animate-in slide-in-from-right duration-300">
        {/* Header */}
        <div className="p-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-2">
            <ShoppingBag className="w-5 h-5 text-[#e58400]" />
            <h2 className="text-base font-bold text-slate-900">Shopping Cart</h2>
            <span className="text-xs bg-slate-100 text-slate-900 font-semibold px-2 py-0.5 rounded-md border border-slate-200">
              {cartCount} {cartCount === 1 ? 'item' : 'items'}
            </span>
          </div>
          <button
            onClick={() => setIsCartDrawerOpen(false)}
            className="p-2 text-slate-600 hover:text-slate-900 rounded-lg transition-colors cursor-pointer"
            aria-label="Close cart"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Free shipping bar */}
        <div className="p-4 bg-white border-b border-slate-200">
          <div className="flex justify-between text-xs font-medium text-slate-600 mb-1.5">
            {amountNeeded > 0 ? (
              <span>
                Add <strong className="font-bold text-slate-900">{formatPrice(amountNeeded)}</strong> more for{' '}
                <strong className="text-[#e58400]">FREE Delivery</strong>
              </span>
            ) : (
              <span className="font-bold text-[#e58400] flex items-center gap-1">
                Your order qualifies for FREE Delivery!
              </span>
            )}
            <span className="font-bold text-slate-900 tabular-nums">{progressPercent}%</span>
          </div>
          <div className="w-full bg-slate-200 h-1.5 rounded-full overflow-hidden">
            <div
              className="bg-amber-500 h-full rounded-full transition-all duration-300"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>

        {/* Cart Item List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {cart.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-center py-12">
              <div className="w-16 h-16 rounded-2xl bg-white border border-slate-200 flex items-center justify-center mb-4 text-slate-500">
                <ShoppingBag className="w-8 h-8" />
              </div>
              <h3 className="text-base font-semibold text-slate-900 mb-1">Your Shopcart is empty</h3>
              <p className="text-xs text-slate-600 mb-6 max-w-xs">
                Explore today&apos;s deals, electronics, fashion, and home essentials.
              </p>
              <button
                onClick={() => {
                  setIsCartDrawerOpen(false);
                  onNavigate('shop', { section: 'shop' });
                }}
                className="px-5 py-2.5 bg-[#e58400] hover:bg-[#c76f00] text-white text-xs font-bold rounded-xl transition-colors cursor-pointer"
              >
                Continue Shopping
              </button>
            </div>
          ) : (
            cart.map((item) => (
              <div
                key={`${item.product.id}-${item.selectedColor || ''}-${item.selectedSize || ''}`}
                className="flex gap-3 p-3 rounded-xl border border-slate-200 hover:border-slate-400 transition-colors bg-white"
              >
                {/* Product thumbnail */}
                <div className="w-20 h-20 shrink-0 rounded-lg overflow-hidden bg-slate-50">
                  <ProductImage
                    product={item.product}
                    size="sm"
                    showBadge={false}
                    selectedColor={
                      item.selectedColor
                        ? item.product.colors?.find((c) => c.name === item.selectedColor)?.hex
                        : undefined
                    }
                  />
                </div>

                {/* Info */}
                <div className="flex-1 flex flex-col justify-between min-w-0">
                  <div>
                    <div className="flex items-start justify-between gap-1">
                      <h4 className="text-xs font-semibold text-slate-900 line-clamp-2">
                        {item.product.name}
                      </h4>
                      <button
                        onClick={() =>
                          removeFromCart(item.product.id, item.selectedColor, item.selectedSize)
                        }
                        className="text-slate-500 hover:text-rose-600 transition-colors p-1 cursor-pointer"
                        title="Delete"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="flex items-center gap-2 mt-1 text-[11px] text-slate-600">
                      {item.selectedColor && (
                        <span>
                          Color: <strong className="text-slate-900">{item.selectedColor}</strong>
                        </span>
                      )}
                      {item.selectedSize && (
                        <span>
                          Size: <strong className="text-slate-900">{item.selectedSize}</strong>
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Quantity and Price */}
                  <div className="flex items-center justify-between mt-2 pt-2 border-t border-slate-200">
                    <div className="flex items-center border border-slate-200 rounded-lg bg-slate-50 overflow-hidden">
                      <button
                        onClick={() =>
                          updateQuantity(
                            item.product.id,
                            item.quantity - 1,
                            item.selectedColor,
                            item.selectedSize
                          )
                        }
                        className="px-2.5 py-0.5 text-xs text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer"
                      >
                        -
                      </button>
                      <span className="px-2.5 py-0.5 text-xs font-semibold text-slate-900 tabular-nums">
                        {item.quantity}
                      </span>
                      <button
                        onClick={() =>
                          updateQuantity(
                            item.product.id,
                            item.quantity + 1,
                            item.selectedColor,
                            item.selectedSize
                          )
                        }
                        className="px-2.5 py-0.5 text-xs text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer"
                      >
                        +
                      </button>
                    </div>

                    <div className="text-xs font-bold text-slate-900 tabular-nums">
                      {formatPrice(item.product.price * item.quantity)}
                    </div>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer Actions */}
        {cart.length > 0 && (
          <div className="p-4 border-t border-slate-200 bg-slate-50 space-y-3">
            <div className="space-y-1 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>
                  Subtotal ({cartCount} {cartCount === 1 ? 'item' : 'items'}):
                </span>
                <span className="font-bold text-slate-900 tabular-nums text-sm">
                  {formatPrice(subtotal)}
                </span>
              </div>
              <div className="flex justify-between text-slate-500 text-[11px]">
                <span>Delivery Charges</span>
                <span
                  className={
                    shippingFee === 0
                      ? 'text-[#e58400] font-semibold'
                      : 'text-slate-600 font-semibold tabular-nums'
                  }
                >
                  {shippingFee === 0 ? 'FREE' : formatPrice(shippingFee)}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                onClick={() => {
                  setIsCartDrawerOpen(false);
                  onNavigate('cart', { section: 'shop' });
                }}
                className="w-full py-2.5 px-3 bg-white hover:bg-slate-100 border border-slate-200 text-slate-900 text-xs font-semibold rounded-xl transition-colors text-center cursor-pointer"
              >
                {t.cart.goToCart}
              </button>

              <button
                onClick={() => {
                  setIsCartDrawerOpen(false);
                  onNavigate('checkout', { section: 'shop' });
                }}
                className="w-full py-2.5 px-3 bg-[#e58400] hover:bg-[#c76f00] text-white text-xs font-bold rounded-xl transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{t.cart.proceedToWhatsAppOrder}</span>
                <ArrowRight className="w-3.5 h-3.5 shrink-0" />
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] text-slate-500 pt-1">
              <span className="inline-flex items-center gap-1">
                <MessageCircle className="w-3.5 h-3.5 text-[#e58400]" />
                <span className="font-medium text-slate-600">WhatsApp Checkout</span>
              </span>
              <span className="text-slate-300">·</span>
              <span className="inline-flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-[#e58400]" />
                <span>{t.cart.sslEncrypted}</span>
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
