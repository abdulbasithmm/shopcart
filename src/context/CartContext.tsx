import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { Product, CartItem, DigitalProduct, DigitalCartItem, StorefrontSection } from '../types';
import { useToast } from './ToastContext';
import { useAuth } from './AuthContext';
import { isSupabaseConfigured } from '../lib/supabase';
import { fetchUserCartFromSupabase, syncCartWithSupabase } from '../services/cartService';
import { fetchProductsByIds } from '../services/productService';
import {
  fetchUserWishlistFromSupabase,
  addToWishlistSupabase,
  removeFromWishlistSupabase,
  syncWishlistWithSupabase,
} from '../services/wishlistService';

export interface Coupon {
  code: string;
  percentOff?: number;
  fixedOff?: number;
  description: string;
}

export interface GstBreakdownEntry {
  gstRate: number;
  taxableAmount: number;
  taxAmount: number;
  productNames: string[];
}

export interface CartContextType {
  cart: CartItem[];
  savedForLater: CartItem[];
  addToCart: (product: Product, quantity?: number, color?: string, size?: string) => void;
  removeFromCart: (productId: string, color?: string, size?: string) => void;
  updateQuantity: (productId: string, quantity: number, color?: string, size?: string) => void;
  saveForLater: (productId: string, color?: string, size?: string) => void;
  moveToCart: (item: CartItem) => void;
  removeSavedForLater: (productId: string, color?: string, size?: string) => void;
  clearCart: () => void;
  wishlist: string[];
  toggleWishlist: (productId: string) => void;
  addToWishlist: (productId: string) => void;
  removeFromWishlist: (productId: string) => void;
  isInWishlist: (productId: string) => boolean;
  coupon: Coupon | null;
  applyCoupon: (code: string) => { success: boolean; message: string };
  removeCoupon: () => void;
  subtotal: number;
  discountAmount: number;
  taxableSubtotal: number;
  shippingFee: number;
  taxAmount: number;
  gstBreakdown: GstBreakdownEntry[];
  hasConfiguredGst: boolean;
  hasUnconfiguredGst: boolean;
  unconfiguredGstProducts: string[];
  total: number;
  cartCount: number;
  isCartDrawerOpen: boolean;
  setIsCartDrawerOpen: (open: boolean) => void;
  cartDrawerSection: StorefrontSection;
  openCartDrawer: (section?: StorefrontSection) => void;
  digitalCart: DigitalCartItem[];
  digitalCartCount: number;
  digitalSubtotal: number;
  addDigitalToCart: (product: DigitalProduct, quantity?: number) => void;
  removeDigitalFromCart: (productId: string) => void;
  updateDigitalQuantity: (productId: string, quantity: number) => void;
  clearDigitalCart: () => void;
  isInDigitalCart: (productId: string) => boolean;
  getDigitalCartQuantity: (productId: string) => number;
  syncWithSupabase: () => Promise<void>;
  refreshCartProducts: () => Promise<void>;
  isRefreshingCartProducts: boolean;
}

const CartContext = createContext<CartContextType | undefined>(undefined);

export const VALID_COUPONS: Record<string, Coupon> = {
  'SHOPCART10': { code: 'SHOPCART10', percentOff: 10, description: '10% off entire order' },
  'SAVE20': { code: 'SAVE20', fixedOff: 200, description: '₹200 flat instant discount' },
  'WELCOME': { code: 'WELCOME', percentOff: 15, description: '15% exclusive welcome discount' },
};

export const CartProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { showToast } = useToast();
  const { user } = useAuth();

  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem('shopcart_cart');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [savedForLater, setSavedForLater] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem('shopcart_saved_for_later');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [wishlist, setWishlist] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('shopcart_wishlist');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [coupon, setCoupon] = useState<Coupon | null>(() => {
    try {
      const saved = localStorage.getItem('shopcart_coupon');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const [digitalCart, setDigitalCart] = useState<DigitalCartItem[]>(() => {
    try {
      const saved = localStorage.getItem('shopcart_digital_cart');
      const parsed = saved ? JSON.parse(saved) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  const [isCartDrawerOpen, setIsCartDrawerOpen] = useState(false);
  const [cartDrawerSection, setCartDrawerSection] = useState<StorefrontSection>('shop');
  const [isRefreshingCartProducts, setIsRefreshingCartProducts] = useState(false);

  const openCartDrawer = useCallback((section: StorefrontSection = 'shop') => {
    setCartDrawerSection(section);
    setIsCartDrawerOpen(true);
  }, []);

  const cartIdsKey = cart.map((i) => i.product.id).sort().join(',');
  const savedIdsKey = savedForLater.map((i) => i.product.id).sort().join(',');
  const latestIdsRef = useRef<string[]>([]);
  latestIdsRef.current = Array.from(
    new Set([...cart.map((i) => i.product.id), ...savedForLater.map((i) => i.product.id)])
  );

  const refreshCartProducts = useCallback(async () => {
    const ids = latestIdsRef.current;
    if (!isSupabaseConfigured() || ids.length === 0) return;

    setIsRefreshingCartProducts(true);
    try {
      const { productsById, isFromSupabase } = await fetchProductsByIds(ids);
      if (!isFromSupabase || Object.keys(productsById).length === 0) return;

      const applyUpdates = (items: CartItem[]): CartItem[] => {
        let changed = false;
        const next = items.map((item) => {
          const fresh = productsById[item.product.id];
          if (!fresh) return item;
          if (
            item.product.gstRate !== fresh.gstRate ||
            item.product.price !== fresh.price ||
            item.product.originalPrice !== fresh.originalPrice ||
            item.product.stockCount !== fresh.stockCount ||
            item.product.inStock !== fresh.inStock ||
            item.product.name !== fresh.name
          ) {
            changed = true;
            return {
              ...item,
              product: {
                ...item.product,
                ...fresh,
              },
            };
          }
          return item;
        });
        return changed ? next : items;
      };

      setCart((prev) => applyUpdates(prev));
      setSavedForLater((prev) => applyUpdates(prev));
    } catch (err) {
      console.warn('Cart product GST refresh warning:', err);
    } finally {
      setIsRefreshingCartProducts(false);
    }
  }, []);

  // Refresh cart products from Supabase on mount, when distinct cart IDs change, and when admin updates products
  useEffect(() => {
    if (cartIdsKey || savedIdsKey) {
      void refreshCartProducts();
    }
  }, [cartIdsKey, savedIdsKey, refreshCartProducts]);

  useEffect(() => {
    const handleProductsUpdated = () => {
      void refreshCartProducts();
    };
    window.addEventListener('shopcart-products-updated', handleProductsUpdated);
    return () => {
      window.removeEventListener('shopcart-products-updated', handleProductsUpdated);
    };
  }, [refreshCartProducts]);

  // Sync with Supabase on user sign-in
  useEffect(() => {
    let isCancelled = false;
    async function loadRemoteCart() {
      if (user && isSupabaseConfigured() && !user.id.startsWith('usr-demo')) {
        const remote = await fetchUserCartFromSupabase(user.id);
        if (!isCancelled && remote) {
          const allRemoteIds = Array.from(
            new Set([
              ...remote.cart.map((i) => i.product.id),
              ...remote.savedForLater.map((i) => i.product.id),
            ])
          );
          const { productsById } =
            allRemoteIds.length > 0
              ? await fetchProductsByIds(allRemoteIds)
              : { productsById: {} as Record<string, Product> };

          if (!isCancelled) {
            if (remote.cart.length > 0) {
              setCart(
                remote.cart.map((item) =>
                  productsById[item.product.id]
                    ? { ...item, product: { ...item.product, ...productsById[item.product.id] } }
                    : item
                )
              );
            } else if (cart.length > 0) {
              // Push local cart to Supabase for the signed-in user
              syncCartWithSupabase(user.id, cart, savedForLater);
            }

            if (remote.savedForLater.length > 0) {
              setSavedForLater(
                remote.savedForLater.map((item) =>
                  productsById[item.product.id]
                    ? { ...item, product: { ...item.product, ...productsById[item.product.id] } }
                    : item
                )
              );
            }
          }
        }

        // Fetch customer's private wishlist from Supabase
        const remoteWishlist = await fetchUserWishlistFromSupabase(user.id);
        if (!isCancelled && remoteWishlist) {
          if (remoteWishlist.productIds.length > 0) {
            setWishlist(remoteWishlist.productIds);
          } else if (wishlist.length > 0) {
            syncWishlistWithSupabase(user.id, wishlist);
          }
        }
      }
    }
    loadRemoteCart();
    return () => {
      isCancelled = true;
    };
  }, [user?.id]);

  // Synchronize cart changes locally and to Supabase
  useEffect(() => {
    try {
      localStorage.setItem('shopcart_cart', JSON.stringify(cart));
    } catch (e) {
      console.warn('Storage error', e);
    }

    if (user && isSupabaseConfigured() && !user.id.startsWith('usr-demo')) {
      const timer = setTimeout(() => {
        syncCartWithSupabase(user.id, cart, savedForLater);
      }, 500);
      return () => clearTimeout(timer);
    }
  }, [cart, user?.id]);

  useEffect(() => {
    try {
      localStorage.setItem('shopcart_saved_for_later', JSON.stringify(savedForLater));
    } catch (e) {
      console.warn('Storage error', e);
    }

    if (user && isSupabaseConfigured() && !user.id.startsWith('usr-demo')) {
      const timer = setTimeout(() => {
        syncCartWithSupabase(user.id, cart, savedForLater);
      }, 500);
      return () => clearTimeout(timer);
    }
  }, [savedForLater, user?.id]);

  useEffect(() => {
    try {
      localStorage.setItem('shopcart_wishlist', JSON.stringify(wishlist));
    } catch (e) {
      console.warn('Storage error', e);
    }
  }, [wishlist]);

  useEffect(() => {
    try {
      if (coupon) {
        localStorage.setItem('shopcart_coupon', JSON.stringify(coupon));
      } else {
        localStorage.removeItem('shopcart_coupon');
      }
    } catch (e) {
      console.warn('Storage error', e);
    }
  }, [coupon]);

  useEffect(() => {
    try {
      localStorage.setItem('shopcart_digital_cart', JSON.stringify(digitalCart));
    } catch (e) {
      console.warn('Digital cart storage error', e);
    }
  }, [digitalCart]);

  const syncWithSupabase = async () => {
    if (user && isSupabaseConfigured()) {
      await syncCartWithSupabase(user.id, cart, savedForLater);
      showToast('Shopping cart synced with Supabase!', 'success');
    }
  };

  const addToCart = (product: Product, quantity = 1, color?: string, size?: string) => {
    const selectedColor = color || (product.colors && product.colors.length > 0 ? product.colors[0].name : undefined);
    const selectedSize = size || (product.sizes && product.sizes.length > 0 ? product.sizes[0] : undefined);
    const maxStock = product.stockCount !== undefined ? product.stockCount : 99;

    setCart((prev) => {
      const existingIndex = prev.findIndex(
        (item) =>
          item.product.id === product.id &&
          item.selectedColor === selectedColor &&
          item.selectedSize === selectedSize
      );

      if (existingIndex > -1) {
        const next = [...prev];
        const currentQty = next[existingIndex].quantity;
        const newQty = Math.min(currentQty + quantity, maxStock);
        if (currentQty + quantity > maxStock) {
          showToast(`Maximum available stock (${maxStock}) reached for "${product.name}"`, 'warning');
        } else {
          showToast(`Updated quantity in cart (${newQty})`, 'success');
        }
        next[existingIndex] = {
          ...next[existingIndex],
          quantity: newQty,
        };
        return next;
      } else {
        const initialQty = Math.min(quantity, maxStock);
        showToast(`Added "${product.name}" to cart!`, 'success');
        return [...prev, { product, quantity: initialQty, selectedColor, selectedSize }];
      }
    });
  };

  const removeFromCart = (productId: string, color?: string, size?: string) => {
    setCart((prev) =>
      prev.filter(
        (item) =>
          !(
            item.product.id === productId &&
            (!color || item.selectedColor === color) &&
            (!size || item.selectedSize === size)
          )
      )
    );
    showToast('Item removed from cart', 'info');
  };

  const updateQuantity = (productId: string, quantity: number, color?: string, size?: string) => {
    if (isNaN(quantity) || quantity <= 0) {
      removeFromCart(productId, color, size);
      return;
    }

    setCart((prev) =>
      prev.map((item) => {
        if (
          item.product.id === productId &&
          (!color || item.selectedColor === color) &&
          (!size || item.selectedSize === size)
        ) {
          const maxStock = item.product.stockCount !== undefined ? item.product.stockCount : 99;
          if (quantity > maxStock) {
            showToast(`Only ${maxStock} units currently available in stock.`, 'warning');
            return { ...item, quantity: maxStock };
          }
          return { ...item, quantity: Math.max(1, Math.floor(quantity)) };
        }
        return item;
      })
    );
  };

  const saveForLater = (productId: string, color?: string, size?: string) => {
    const itemToSave = cart.find(
      (item) =>
        item.product.id === productId &&
        (!color || item.selectedColor === color) &&
        (!size || item.selectedSize === size)
    );

    if (!itemToSave) return;

    setCart((prev) =>
      prev.filter(
        (item) =>
          !(
            item.product.id === productId &&
            (!color || item.selectedColor === color) &&
            (!size || item.selectedSize === size)
          )
      )
    );

    setSavedForLater((prev) => {
      const exists = prev.some(
        (item) =>
          item.product.id === productId &&
          item.selectedColor === itemToSave.selectedColor &&
          item.selectedSize === itemToSave.selectedSize
      );
      if (exists) return prev;
      return [...prev, itemToSave];
    });

    showToast(`Saved "${itemToSave.product.name}" for later!`, 'info');
  };

  const moveToCart = (item: CartItem) => {
    setSavedForLater((prev) =>
      prev.filter(
        (saved) =>
          !(
            saved.product.id === item.product.id &&
            saved.selectedColor === item.selectedColor &&
            saved.selectedSize === item.selectedSize
          )
      )
    );
    addToCart(item.product, item.quantity, item.selectedColor, item.selectedSize);
  };

  const removeSavedForLater = (productId: string, color?: string, size?: string) => {
    setSavedForLater((prev) =>
      prev.filter(
        (item) =>
          !(
            item.product.id === productId &&
            (!color || item.selectedColor === color) &&
            (!size || item.selectedSize === size)
          )
      )
    );
    showToast('Item removed from Saved for Later', 'info');
  };

  const clearCart = () => {
    setCart([]);
    showToast('Shopping cart cleared', 'info');
  };

  // Dedicated Digital Products Cart actions (strictly separate from physical Shop cart)
  const addDigitalToCart = (product: DigitalProduct, quantity = 1) => {
    const safeAddQty = Math.max(1, Math.floor(quantity || 1));
    setDigitalCart((prev) => {
      const existingIndex = prev.findIndex((item) => item.product.id === product.id);
      if (existingIndex > -1) {
        const next = [...prev];
        const newQty = Math.min(next[existingIndex].quantity + safeAddQty, 99);
        next[existingIndex] = {
          product,
          quantity: newQty,
        };
        showToast(`Updated "${product.title}" in Digital Cart (${newQty})`, 'success');
        return next;
      }
      showToast(`Added "${product.title}" to Digital Cart`, 'success');
      return [...prev, { product, quantity: Math.min(safeAddQty, 99) }];
    });
  };

  const removeDigitalFromCart = (productId: string) => {
    setDigitalCart((prev) => prev.filter((item) => item.product.id !== productId));
    showToast('Removed item from Digital Cart', 'info');
  };

  const updateDigitalQuantity = (productId: string, quantity: number) => {
    if (isNaN(quantity) || quantity <= 0) {
      removeDigitalFromCart(productId);
      return;
    }
    const clamped = Math.min(99, Math.max(1, Math.floor(quantity)));
    setDigitalCart((prev) =>
      prev.map((item) =>
        item.product.id === productId ? { ...item, quantity: clamped } : item
      )
    );
  };

  const clearDigitalCart = () => {
    setDigitalCart([]);
    showToast('Digital cart cleared', 'info');
  };

  const isInDigitalCart = (productId: string) =>
    digitalCart.some((item) => item.product.id === productId);

  const getDigitalCartQuantity = (productId: string) =>
    digitalCart.find((item) => item.product.id === productId)?.quantity || 0;

  const toggleWishlist = (productId: string) => {
    setWishlist((prev) => {
      const isSaved = prev.includes(productId);
      if (isSaved) {
        removeFromWishlistSupabase(user?.id, productId).catch(console.warn);
        showToast('Removed from your Wishlist', 'info');
        return prev.filter((id) => id !== productId);
      } else {
        addToWishlistSupabase(user?.id, productId).catch(console.warn);
        showToast('Saved to your private Wishlist!', 'success');
        return [...prev, productId];
      }
    });
  };

  const addToWishlist = (productId: string) => {
    setWishlist((prev) => {
      if (prev.includes(productId)) return prev;
      addToWishlistSupabase(user?.id, productId).catch(console.warn);
      showToast('Saved to your private Wishlist!', 'success');
      return [...prev, productId];
    });
  };

  const removeFromWishlist = (productId: string) => {
    setWishlist((prev) => {
      if (!prev.includes(productId)) return prev;
      removeFromWishlistSupabase(user?.id, productId).catch(console.warn);
      showToast('Removed from your Wishlist', 'info');
      return prev.filter((id) => id !== productId);
    });
  };

  const isInWishlist = (productId: string) => wishlist.includes(productId);

  const applyCoupon = (code: string) => {
    const cleanCode = code.trim().toUpperCase();
    const matched = VALID_COUPONS[cleanCode];
    if (matched) {
      setCoupon(matched);
      showToast(`Promo code applied: ${matched.description}`, 'success');
      return { success: true, message: `Applied ${matched.code}` };
    } else {
      showToast('Invalid coupon code. Try SHOPCART10 or SAVE20', 'error');
      return { success: false, message: 'Invalid promo code' };
    }
  };

  const removeCoupon = () => {
    setCoupon(null);
    showToast('Coupon removed', 'info');
  };

  const roundCurrency = (val: number) =>
    Number((Math.round((Number(val) + Number.EPSILON) * 100) / 100).toFixed(2));

  // Cost Computations
  const subtotal = roundCurrency(
    cart.reduce((acc, item) => acc + roundCurrency(item.product.price * item.quantity), 0)
  );

  let discountAmount = 0;
  if (coupon) {
    if (coupon.percentOff) {
      discountAmount = roundCurrency((subtotal * coupon.percentOff) / 100);
    } else if (coupon.fixedOff) {
      discountAmount = Math.min(coupon.fixedOff, subtotal);
    }
  }

  const shippingFee = subtotal === 0 ? 0 : subtotal >= 499 ? 0 : 49;
  const taxableSubtotal = Math.max(0, roundCurrency(subtotal - discountAmount));
  const hasValidGstRate = (rate: number | null | undefined): rate is number =>
    typeof rate === 'number' && Number.isFinite(rate) && rate >= 0 && rate <= 100;

  const hasConfiguredGst = cart.some((item) => hasValidGstRate(item.product.gstRate));
  const unconfiguredGstProducts = Array.from(
    new Set(
      cart
        .filter((item) => !hasValidGstRate(item.product.gstRate))
        .map((item) => item.product.name)
    )
  );
  const hasUnconfiguredGst = unconfiguredGstProducts.length > 0;

  const gstBreakdownMap = new Map<
    number,
    { gstRate: number; taxableAmount: number; taxAmount: number; productNames: Set<string> }
  >();

  let taxAmount = 0;
  if (subtotal > 0 && taxableSubtotal > 0) {
    for (const item of cart) {
      if (hasValidGstRate(item.product.gstRate)) {
        const lineTotal = roundCurrency(item.product.price * item.quantity);
        const taxableShare = roundCurrency((lineTotal * taxableSubtotal) / subtotal);
        const gstRate = item.product.gstRate;
        const lineTax = roundCurrency((taxableShare * gstRate) / 100);
        taxAmount = roundCurrency(taxAmount + lineTax);

        const existing = gstBreakdownMap.get(gstRate) || {
          gstRate,
          taxableAmount: 0,
          taxAmount: 0,
          productNames: new Set<string>(),
        };
        existing.taxableAmount = roundCurrency(existing.taxableAmount + taxableShare);
        existing.taxAmount = roundCurrency(existing.taxAmount + lineTax);
        existing.productNames.add(item.product.name);
        gstBreakdownMap.set(gstRate, existing);
      }
    }
  }

  const gstBreakdown: GstBreakdownEntry[] = Array.from(gstBreakdownMap.values())
    .sort((a, b) => a.gstRate - b.gstRate)
    .map((entry) => ({
      gstRate: entry.gstRate,
      taxableAmount: entry.taxableAmount,
      taxAmount: entry.taxAmount,
      productNames: Array.from(entry.productNames),
    }));

  const total = roundCurrency(taxableSubtotal + shippingFee + taxAmount);
  const cartCount = cart.reduce((acc, item) => acc + item.quantity, 0);
  const digitalSubtotal = roundCurrency(
    digitalCart.reduce((acc, item) => acc + roundCurrency(item.product.price * item.quantity), 0)
  );
  const digitalCartCount = digitalCart.reduce((acc, item) => acc + item.quantity, 0);

  return (
    <CartContext.Provider
      value={{
        cart,
        savedForLater,
        addToCart,
        removeFromCart,
        updateQuantity,
        saveForLater,
        moveToCart,
        removeSavedForLater,
        clearCart,
        wishlist,
        toggleWishlist,
        addToWishlist,
        removeFromWishlist,
        isInWishlist,
        coupon,
        applyCoupon,
        removeCoupon,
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
        cartCount,
        isCartDrawerOpen,
        setIsCartDrawerOpen,
        cartDrawerSection,
        openCartDrawer,
        digitalCart,
        digitalCartCount,
        digitalSubtotal,
        addDigitalToCart,
        removeDigitalFromCart,
        updateDigitalQuantity,
        clearDigitalCart,
        isInDigitalCart,
        getDigitalCartQuantity,
        syncWithSupabase,
        refreshCartProducts,
        isRefreshingCartProducts,
      }}
    >
      {children}
    </CartContext.Provider>
  );
};

export const useCart = () => {
  const context = useContext(CartContext);
  if (!context) {
    throw new Error('useCart must be used within a CartProvider');
  }
  return context;
};
