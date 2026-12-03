import React, { useState, useId, useRef, useMemo, useEffect, useCallback } from 'react';
import { useForm, SubmitHandler, SubmitErrorHandler } from 'react-hook-form';
import {
  ShieldCheck,
  Truck,
  Lock,
  ChevronRight,
  ShoppingBag,
  AlertCircle,
  CheckCircle2,
  Copy,
  Check,
  Tag,
  ArrowLeft,
  Clock,
  ExternalLink,
  RefreshCw,
  MapPin,
  Plus,
  Bookmark,
  MessageCircle,
  Phone,
  Mail,
  Package,
} from 'lucide-react';
import { PageView, CartItem, SavedAddress, Order } from '../types';
import { useCart } from '../context/CartContext';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useLanguage } from '../context/LanguageContext';
import { ProductImage } from '../components/common/ProductImage';
import { formatPrice } from '../utils/format';
import {
  ORDERS_STORAGE_KEY,
  createOrder,
  readLocalOrdersCache,
  syncUserOrderHistory,
  subscribeToUserOrderUpdates,
} from '../services/orderService';
import { addCustomerSavedAddress } from '../services/profileService';
import { getStatusMeta } from '../utils/orderTracking';
import {
  WHATSAPP_BUSINESS_DISPLAY,
  buildWhatsAppOrderUrl,
  formatWhatsAppOrderMessage,
  openWhatsAppUrl,
} from '../utils/whatsapp';

interface CheckoutPageProps {
  onNavigate: (
    page: PageView,
    params?: { productId?: string; category?: string; query?: string; tab?: string }
  ) => void;
  buyNowItem?: CartItem | null;
  onClearBuyNow?: () => void;
}

export type PaymentMethodType = 'whatsapp' | 'whatsapp_order';

export interface CheckoutFormState {
  fullName: string;
  phone: string;
  email: string;
  flatHouseNumber: string;
  buildingApartment: string;
  streetArea: string;
  landmark: string;
  city: string;
  district: string;
  state: string;
  pinCode: string;
  country: string;
  deliveryInstructions: string;
  paymentMethod: PaymentMethodType;
}

export interface CompletedOrderState {
  orderNumber: string;
  orderId?: string;
  trackingNumber?: string;
  estimatedDeliveryDate?: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  country: string;
  houseBuilding: string;
  street: string;
  landmark?: string;
  city: string;
  district?: string;
  state: string;
  pinCode: string;
  deliveryInstructions?: string;
  paymentMethod: PaymentMethodType;
  paymentStatus: 'not_required_yet' | 'pending_admin_verification' | 'verified';
  subtotal: number;
  shippingFee: number;
  taxAmount: number;
  hasConfiguredGst: boolean;
  discountAmount: number;
  totalAmount: number;
  items: CartItem[];
  isStoredInSupabase: boolean;
  placedAt: string;
  whatsappUrl: string;
  whatsappMessage: string;
}

const COUNTRIES = [
  'India',
  'United States',
  'Canada',
  'United Kingdom',
  'Australia',
  'Germany',
  'France',
  'Japan',
  'Singapore',
  'United Arab Emirates',
  'Other International',
];

export const CheckoutPage: React.FC<CheckoutPageProps> = ({
  onNavigate,
  buyNowItem = null,
  onClearBuyNow,
}) => {
  const {
    cart,
    subtotal: cartSubtotal,
    discountAmount: cartDiscountAmount,
    taxableSubtotal: cartTaxableSubtotal,
    shippingFee: cartShippingFee,
    taxAmount: cartTaxAmount,
    gstBreakdown: cartGstBreakdown,
    hasConfiguredGst: cartHasConfiguredGst,
    hasUnconfiguredGst: cartHasUnconfiguredGst,
    unconfiguredGstProducts: cartUnconfiguredGstProducts,
    coupon,
    applyCoupon,
    removeCoupon,
    clearCart,
    refreshCartProducts,
  } = useCart();

  React.useEffect(() => {
    void refreshCartProducts();
  }, [refreshCartProducts]);
  const { user } = useAuth();
  const { showToast } = useToast();
  const { t } = useLanguage();

  const isSingleBuyNow = Boolean(buyNowItem);
  const activeItems = useMemo<CartItem[]>(
    () => (buyNowItem ? [buyNowItem] : cart),
    [buyNowItem, cart]
  );

  const [currentOrderNumber, setCurrentOrderNumber] = useState(
    () => `SC-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`
  );

  // Local orders state synchronized with Supabase for persistence across Checkout and Account views
  const [orders, setOrders] = useState<Order[]>(() => readLocalOrdersCache(user?.id));
  const syncRequestIdRef = useRef(0);

  const synchronizeCheckoutOrders = useCallback(async () => {
    const requestId = ++syncRequestIdRef.current;
    try {
      await syncUserOrderHistory(user?.id, {
        setOrders: (nextOrders) => {
          if (syncRequestIdRef.current === requestId) {
            setOrders(nextOrders);
          }
        },
      });
    } catch (err) {
      console.warn('Error synchronizing checkout order history:', err);
    }
  }, [user?.id]);

  useEffect(() => {
    setOrders(readLocalOrdersCache(user?.id));
    void synchronizeCheckoutOrders();

    const handleOrdersUpdated = () => {
      void synchronizeCheckoutOrders();
    };
    const handleStorageChange = (event: StorageEvent) => {
      if (event.key === ORDERS_STORAGE_KEY) {
        void synchronizeCheckoutOrders();
      }
    };

    window.addEventListener('shopcart-orders-updated', handleOrdersUpdated);
    window.addEventListener('storage', handleStorageChange);
    const unsubscribeRealtime = subscribeToUserOrderUpdates(user?.id, () => {
      void synchronizeCheckoutOrders();
    });

    return () => {
      window.removeEventListener('shopcart-orders-updated', handleOrdersUpdated);
      window.removeEventListener('storage', handleStorageChange);
      unsubscribeRealtime();
    };
  }, [user?.id, synchronizeCheckoutOrders]);

  const submittingRef = useRef(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submissionError, setSubmissionError] = useState<string | null>(null);
  const [completedOrder, setCompletedOrder] = useState<CompletedOrderState | null>(null);
  const [copiedMessage, setCopiedMessage] = useState(false);
  const [copiedOrderNum, setCopiedOrderNum] = useState(false);

  const couponInputId = useId();
  const hydratedUserIdRef = useRef<string | null>(null);

  const [selectedAddressId, setSelectedAddressId] = useState<string>('default');
  const [saveAddressToProfile, setSaveAddressToProfile] = useState<boolean>(true);
  const [couponInput, setCouponInput] = useState('');
  const [isApplyingCoupon, setIsApplyingCoupon] = useState(false);
  const [shippingSpeed] = useState<'standard' | 'express'>('standard');

  // Compute authoritative checkout totals for either single-product Buy Now or full Cart
  const pricingSummary = useMemo(() => {
    if (!isSingleBuyNow || !buyNowItem) {
      const resolvedShip = shippingSpeed === 'express' ? cartShippingFee + 99 : cartShippingFee;
      const resolvedTotal = Number(
        Math.max(0, cartSubtotal - cartDiscountAmount + resolvedShip + cartTaxAmount).toFixed(2)
      );
      return {
        subtotal: cartSubtotal,
        discountAmount: cartDiscountAmount,
        taxableSubtotal: cartTaxableSubtotal,
        shippingFee: resolvedShip,
        taxAmount: cartTaxAmount,
        gstBreakdown: cartGstBreakdown,
        hasConfiguredGst: cartHasConfiguredGst,
        hasUnconfiguredGst: cartHasUnconfiguredGst,
        unconfiguredGstProducts: cartUnconfiguredGstProducts,
        finalPayableTotal: resolvedTotal,
      };
    }

    const round2 = (n: number) => Number(n.toFixed(2));
    const singleSubtotal = round2(buyNowItem.product.price * buyNowItem.quantity);
    let singleDiscount = 0;
    if (coupon) {
      if (coupon.percentOff) {
        singleDiscount = round2((singleSubtotal * coupon.percentOff) / 100);
      } else if (coupon.fixedOff) {
        singleDiscount = round2(Math.min(coupon.fixedOff, singleSubtotal));
      }
    }
    const singleTaxable = Math.max(0, round2(singleSubtotal - singleDiscount));
    const baseShip = singleSubtotal === 0 ? 0 : singleSubtotal >= 499 ? 0 : 49;
    const singleShip = round2(shippingSpeed === 'express' ? baseShip + 99 : baseShip);
    const hasGst =
      typeof buyNowItem.product.gstRate === 'number' &&
      Number.isFinite(buyNowItem.product.gstRate) &&
      buyNowItem.product.gstRate >= 0 &&
      buyNowItem.product.gstRate <= 100;
    const singleTax = hasGst ? round2((singleTaxable * Number(buyNowItem.product.gstRate)) / 100) : 0;
    const singleBreakdown = hasGst
      ? [
          {
            gstRate: Number(buyNowItem.product.gstRate),
            taxableAmount: singleTaxable,
            taxAmount: singleTax,
            productNames: [buyNowItem.product.name],
          },
        ]
      : [];
    const singleTotal = round2(singleTaxable + singleShip + singleTax);

    return {
      subtotal: singleSubtotal,
      discountAmount: singleDiscount,
      taxableSubtotal: singleTaxable,
      shippingFee: singleShip,
      taxAmount: singleTax,
      gstBreakdown: singleBreakdown,
      hasConfiguredGst: hasGst,
      hasUnconfiguredGst: !hasGst,
      unconfiguredGstProducts: hasGst ? [] : [buyNowItem.product.name],
      finalPayableTotal: singleTotal,
    };
  }, [
    isSingleBuyNow,
    buyNowItem,
    shippingSpeed,
    coupon,
    cartSubtotal,
    cartDiscountAmount,
    cartTaxableSubtotal,
    cartShippingFee,
    cartTaxAmount,
    cartGstBreakdown,
    cartHasConfiguredGst,
    cartHasUnconfiguredGst,
    cartUnconfiguredGstProducts,
  ]);

  const {
    subtotal,
    discountAmount,
    taxableSubtotal,
    shippingFee: computedShippingFee,
    taxAmount,
    gstBreakdown,
    hasConfiguredGst,
    hasUnconfiguredGst,
    unconfiguredGstProducts,
    finalPayableTotal,
  } = pricingSummary;

  const initialDefaultValues = useMemo<CheckoutFormState>(() => {
    const defaultSaved =
      user?.savedAddresses?.find((a) => a.isDefault) ||
      user?.savedAddresses?.[0] ||
      user?.shippingAddress;
    return {
      fullName: defaultSaved?.fullName || user?.name || '',
      phone: defaultSaved?.phone || user?.phone || '',
      email: defaultSaved?.email || user?.email || '',
      flatHouseNumber: defaultSaved?.flatHouseNumber || defaultSaved?.houseBuilding || '',
      buildingApartment: defaultSaved?.buildingApartment || defaultSaved?.apartment || '',
      streetArea: defaultSaved?.streetArea || defaultSaved?.street || user?.address?.street || '',
      landmark: defaultSaved?.landmark || '',
      city: defaultSaved?.city || user?.address?.city || '',
      district: defaultSaved?.district || '',
      state: defaultSaved?.state || user?.address?.state || '',
      pinCode: defaultSaved?.pinCode || defaultSaved?.postalCode || user?.address?.zipCode || '',
      country: defaultSaved?.country || 'India',
      deliveryInstructions: defaultSaved?.deliveryInstructions || '',
      paymentMethod: 'whatsapp',
    };
  }, [user]);

  const {
    register,
    handleSubmit,
    reset,
    watch,
    trigger,
    getValues,
    formState: { errors, isValid, touchedFields, dirtyFields, isSubmitted },
  } = useForm<CheckoutFormState>({
    mode: 'onChange',
    reValidateMode: 'onChange',
    shouldFocusError: true,
    defaultValues: initialDefaultValues,
  });

  const watchedCountry = watch('country') || 'India';
  const isIndiaSelected = watchedCountry.trim().toLowerCase() === 'india';
  const watchedPinCode = watch('pinCode') || '';
  const isPostalCodeValid = isIndiaSelected
    ? /^\d{6}$/.test(watchedPinCode.trim())
    : /^[a-zA-Z0-9\-\s]{3,12}$/.test(watchedPinCode.trim());
  const canPlaceOrder = isValid && isPostalCodeValid && !isSubmitting;

  // Re-validate phone & postal code cleanly when switching countries
  useEffect(() => {
    if (touchedFields.pinCode || dirtyFields.pinCode || touchedFields.phone || dirtyFields.phone) {
      void trigger(['pinCode', 'phone']);
    }
  }, [watchedCountry, trigger, touchedFields.pinCode, dirtyFields.pinCode, touchedFields.phone, dirtyFields.phone]);

  const [savedAddressValidationVisible, setSavedAddressValidationVisible] = useState(false);

  // Sync user profile & saved addresses once per signed-in user session
  React.useEffect(() => {
    if (!user) {
      hydratedUserIdRef.current = null;
      return;
    }
    if (hydratedUserIdRef.current === user.id) {
      return;
    }
    hydratedUserIdRef.current = user.id;

    const defaultSaved =
      user.savedAddresses?.find((a) => a.isDefault) ||
      user.savedAddresses?.[0] ||
      user.shippingAddress;

    const current = getValues();
    if (defaultSaved) {
      setSelectedAddressId(defaultSaved.id || 'default');
      const savedFlat = defaultSaved.flatHouseNumber || defaultSaved.houseBuilding || '';
      const savedBuilding = defaultSaved.buildingApartment || defaultSaved.apartment || '';
      const hydratedPin = (
        current.pinCode ||
        defaultSaved.pinCode ||
        defaultSaved.postalCode ||
        user.address?.zipCode ||
        ''
      )
        .replace(/\D/g, '')
        .slice(0, 6);
      reset({
        fullName: current.fullName || defaultSaved.fullName || user.name || '',
        email: current.email || user.email || '',
        phone: current.phone || defaultSaved.phone || user.phone || '',
        flatHouseNumber: current.flatHouseNumber || savedFlat,
        buildingApartment: current.buildingApartment || savedBuilding,
        streetArea: current.streetArea || defaultSaved.streetArea || defaultSaved.street || '',
        landmark: current.landmark || defaultSaved.landmark || '',
        city: current.city || defaultSaved.city || user.address?.city || '',
        district: current.district || defaultSaved.district || '',
        state: current.state || defaultSaved.state || user.address?.state || '',
        pinCode: hydratedPin,
        deliveryInstructions: current.deliveryInstructions || defaultSaved.deliveryInstructions || '',
        country: defaultSaved.country || 'India',
        paymentMethod: 'whatsapp',
      });
    } else {
      const hydratedPin = (current.pinCode || user.address?.zipCode || '')
        .replace(/\D/g, '')
        .slice(0, 6);
      reset({
        ...current,
        fullName: current.fullName || user.name || '',
        email: current.email || user.email || '',
        phone: current.phone || user.phone || '',
        streetArea: current.streetArea || user.address?.street || '',
        city: current.city || user.address?.city || '',
        state: current.state || user.address?.state || '',
        pinCode: hydratedPin,
        country: current.country || 'India',
        paymentMethod: 'whatsapp',
      });
    }
    void trigger();
  }, [user, reset, getValues, trigger]);

  const handleSelectSavedAddress = async (addr: SavedAddress) => {
    setSelectedAddressId(addr.id);
    setSavedAddressValidationVisible(true);
    const savedFlat = addr.flatHouseNumber || addr.houseBuilding || '';
    const savedBuilding = addr.buildingApartment || addr.apartment || '';
    const pin = (addr.pinCode || addr.postalCode || '').replace(/\D/g, '').slice(0, 6);
    const current = getValues();
    reset(
      {
        fullName: addr.fullName || current.fullName,
        email: current.email || addr.email || user?.email || '',
        phone: addr.phone || current.phone,
        flatHouseNumber: savedFlat,
        buildingApartment: savedBuilding,
        streetArea: addr.streetArea || addr.street || '',
        landmark: addr.landmark || '',
        city: addr.city || '',
        district: addr.district || '',
        state: addr.state || '',
        pinCode: pin,
        deliveryInstructions: addr.deliveryInstructions || current.deliveryInstructions || '',
        country: addr.country || 'India',
        paymentMethod: 'whatsapp',
      },
      { keepDirty: false, keepTouched: false }
    );
    await trigger();
  };

  const handleSelectNewAddress = () => {
    setSelectedAddressId('new');
    setSavedAddressValidationVisible(false);
    const current = getValues();
    reset({
      fullName: current.fullName,
      email: current.email,
      phone: current.phone,
      flatHouseNumber: '',
      buildingApartment: '',
      streetArea: '',
      landmark: '',
      city: '',
      district: '',
      state: '',
      pinCode: '',
      country: current.country || 'India',
      deliveryInstructions: '',
      paymentMethod: 'whatsapp',
    });
  };

  const handleApplyCoupon = (e: React.FormEvent) => {
    e.preventDefault();
    if (!couponInput.trim()) return;

    setIsApplyingCoupon(true);
    setTimeout(() => {
      const result = applyCoupon(couponInput);
      setIsApplyingCoupon(false);
      if (result.success) {
        setCouponInput('');
      }
    }, 300);
  };

  const handleInvalidOrderSubmit: SubmitErrorHandler<CheckoutFormState> = () => {
    showToast(
      isIndiaSelected
        ? 'Please complete all required customer and delivery address fields, including a valid 6-digit PIN code.'
        : 'Please complete all required customer and delivery address fields, including a valid postal code.',
      'error'
    );
  };

  // WHATSAPP ORDER SUBMISSION HANDLER (Saves to Supabase first, then opens WhatsApp)
  const handleWhatsAppOrderSubmit: SubmitHandler<CheckoutFormState> = async (formData) => {
    if (submittingRef.current || isSubmitting || completedOrder) {
      return;
    }

    submittingRef.current = true;
    setIsSubmitting(true);
    setSubmissionError(null);

    try {
      const cleanCountry = (formData.country || 'India').trim();
      const countryIsIndia = cleanCountry.toLowerCase() === 'india';
      const rawPhoneDigits = formData.phone.replace(/[\s\-\+\(\)]/g, '');
      const cleanPhone = countryIsIndia
        ? rawPhoneDigits.replace(/^91(?=\d{10}$)/, '')
        : rawPhoneDigits;
      const cleanFlat = formData.flatHouseNumber.trim();
      const cleanBuilding = formData.buildingApartment.trim();
      const composedHouse = [cleanFlat, cleanBuilding].filter(Boolean).join(', ');
      const cleanStreet = formData.streetArea.trim();
      const cleanLandmark = (formData.landmark || '').trim();
      const cleanCity = formData.city.trim();
      const cleanDistrict = (formData.district || '').trim();
      const cleanState = formData.state.trim();
      const cleanPin = formData.pinCode.trim();
      const cleanName = formData.fullName.trim();
      const cleanEmail = formData.email.trim();
      const cleanInstructions = (formData.deliveryInstructions || '').trim();
      const orderedItemsSnapshot = [...activeItems];

      // 1. Persist the order securely in Supabase before opening WhatsApp
      const orderRes = await createOrder({
        orderNumber: currentOrderNumber,
        user,
        guestEmail: cleanEmail,
        cart: orderedItemsSnapshot,
        subtotal,
        discountAmount,
        shippingFee: computedShippingFee,
        taxAmount,
        totalAmount: finalPayableTotal,
        couponCode: coupon ? coupon.code : undefined,
        shippingSpeed,
        shippingAddress: {
          fullName: cleanName,
          phone: cleanPhone,
          email: cleanEmail,
          flatHouseNumber: cleanFlat,
          buildingApartment: cleanBuilding,
          houseBuilding: composedHouse,
          streetArea: cleanStreet,
          street: [composedHouse, cleanStreet].filter(Boolean).join(', '),
          apartment: cleanBuilding || composedHouse,
          city: cleanCity,
          district: cleanDistrict,
          state: cleanState,
          postalCode: cleanPin,
          pinCode: cleanPin,
          landmark: cleanLandmark,
          deliveryInstructions: cleanInstructions,
          country: cleanCountry,
        },
        customerNotes: cleanInstructions || undefined,
        paymentMethod: 'whatsapp',
        paymentStatus: 'not_required_yet',
        transactionReference: null,
      });

      if (!orderRes.success) {
        // Generate a fresh order number only if the server reported a duplicate order number collision
        if (/duplicate order number/i.test(orderRes.errorMessage || '')) {
          setCurrentOrderNumber(
            `SC-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`
          );
        }
        throw new Error(orderRes.errorMessage || 'Failed to save your order in the database. Please verify your details and retry.');
      }

      const confirmedOrderNumber = orderRes.orderNumber || currentOrderNumber;
      const authPricing = orderRes.pricing;
      const finalSubtotal = authPricing?.subtotal ?? subtotal;
      const finalShipping = authPricing?.shippingFee ?? computedShippingFee;
      const finalTax = authPricing?.taxAmount ?? taxAmount;
      const finalHasConfiguredGst = authPricing?.hasConfiguredGst ?? hasConfiguredGst;
      const finalDiscount = authPricing?.discountAmount ?? discountAmount;
      const finalTotal = authPricing?.totalAmount ?? finalPayableTotal;

      const waPayload = {
        orderNumber: confirmedOrderNumber,
        items: orderedItemsSnapshot.map((item) => ({
          productId: item.product.id,
          name: item.product.name,
          quantity: item.quantity,
          unitPrice: item.product.price,
          lineTotal: Number((item.product.price * item.quantity).toFixed(2)),
          selectedColor: item.selectedColor,
          selectedSize: item.selectedSize,
        })),
        subtotal: finalSubtotal,
        shippingFee: finalShipping,
        taxAmount: finalHasConfiguredGst ? finalTax : undefined,
        discountAmount: finalDiscount,
        grandTotal: finalTotal,
        customerName: cleanName,
        customerEmail: cleanEmail,
        customerPhone: cleanPhone,
        country: cleanCountry,
        houseBuilding: composedHouse,
        streetRoad: cleanStreet,
        landmark: cleanLandmark,
        city: cleanCity,
        district: cleanDistrict,
        state: cleanState,
        pinCode: cleanPin,
        deliveryInstructions: cleanInstructions,
      };

      const whatsappUrl = buildWhatsAppOrderUrl(waPayload);
      const whatsappMessage = formatWhatsAppOrderMessage(waPayload);

      // Save address to customer profile (non-blocking)
      if (user && saveAddressToProfile && !user.id.startsWith('usr-demo')) {
        addCustomerSavedAddress(user.id, {
          isDefault: selectedAddressId === 'default' || (user.savedAddresses?.length || 0) === 0,
          label: 'Home',
          fullName: cleanName,
          phone: cleanPhone,
          email: cleanEmail,
          flatHouseNumber: cleanFlat,
          buildingApartment: cleanBuilding,
          houseBuilding: composedHouse,
          streetArea: cleanStreet,
          landmark: cleanLandmark,
          city: cleanCity,
          district: cleanDistrict,
          state: cleanState,
          pinCode: cleanPin,
          country: cleanCountry,
          deliveryInstructions: cleanInstructions,
        }).catch((e) => console.warn('Non-blocking address save to profile error:', e));
      }

      // 2. Store confirmation state, clear active order source, and ONLY NOW launch WhatsApp
      setCompletedOrder({
        orderNumber: confirmedOrderNumber,
        orderId: orderRes.orderId,
        trackingNumber: orderRes.trackingNumber,
        estimatedDeliveryDate: orderRes.estimatedDeliveryDate,
        customerName: cleanName,
        customerEmail: cleanEmail,
        customerPhone: cleanPhone,
        country: cleanCountry,
        houseBuilding: composedHouse,
        street: cleanStreet,
        landmark: cleanLandmark,
        city: cleanCity,
        district: cleanDistrict,
        state: cleanState,
        pinCode: cleanPin,
        deliveryInstructions: cleanInstructions,
        paymentMethod: 'whatsapp',
        paymentStatus: 'not_required_yet',
        subtotal: finalSubtotal,
        shippingFee: finalShipping,
        taxAmount: finalTax,
        hasConfiguredGst: finalHasConfiguredGst,
        discountAmount: finalDiscount,
        totalAmount: finalTotal,
        items: orderedItemsSnapshot,
        isStoredInSupabase: orderRes.isStoredInSupabase,
        placedAt: new Date().toLocaleTimeString(),
        whatsappUrl,
        whatsappMessage,
      });

      if (isSingleBuyNow) {
        onClearBuyNow?.();
      } else {
        clearCart();
      }
      if (coupon) {
        removeCoupon();
      }

      // Synchronize local orders state and persistent cache immediately with Supabase
      void syncUserOrderHistory(user?.id, { setOrders });

      openWhatsAppUrl(whatsappUrl);
      showToast('Order saved in Supabase! Opening WhatsApp to confirm your order with Shopcart.', 'success');
    } catch (err: any) {
      const message = err?.message || 'Unable to save your order. Please verify your details and try again.';
      setSubmissionError(message);
      showToast(message, 'error');
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  // Sample auto-fill helper with Indian delivery address
  const handleLoadDemoProfile = async () => {
    reset(
      {
        fullName: 'Rahul Sharma',
        phone: '9876543210',
        email: 'rahul.sharma@example.in',
        flatHouseNumber: 'Flat 402',
        buildingApartment: 'Lotus Tower, 4th Floor',
        streetArea: '100 Feet Road, Indiranagar',
        landmark: 'Near Indiranagar Metro Station',
        city: 'Bengaluru',
        district: 'Bengaluru Urban',
        state: 'Karnataka',
        pinCode: '560038',
        deliveryInstructions: 'Please call on arrival; leave with building security if unavailable.',
        country: 'India',
        paymentMethod: 'whatsapp',
      },
      { keepDirty: false, keepTouched: false }
    );
    await trigger();
    showToast('Applied sample Indian delivery details', 'info');
  };

  const handleCopyWhatsAppMessage = () => {
    if (!completedOrder?.whatsappMessage || !navigator?.clipboard) return;
    navigator.clipboard.writeText(completedOrder.whatsappMessage);
    setCopiedMessage(true);
    showToast('Order message copied! You can paste it directly into WhatsApp.', 'success');
    setTimeout(() => setCopiedMessage(false), 2500);
  };

  const handleCopyOrderNumber = () => {
    if (!completedOrder?.orderNumber || !navigator?.clipboard) return;
    navigator.clipboard.writeText(completedOrder.orderNumber);
    setCopiedOrderNum(true);
    showToast(`Order #${completedOrder.orderNumber} copied`, 'info');
    setTimeout(() => setCopiedOrderNum(false), 2000);
  };

  // ORDER CONFIRMATION VIEW (Shown immediately after saving order to Supabase)
  if (completedOrder) {
    return (
      <div className="bg-slate-50/60 py-6 sm:py-12 w-full max-w-full overflow-x-hidden">
        <div className="max-w-3xl mx-auto px-3 sm:px-6 space-y-6">
          <div className="bg-white rounded-3xl border border-slate-200/90 shadow-lg p-5 sm:p-8 space-y-6">
            {/* Status Header */}
            <div className="text-center space-y-3">
              <div className="w-16 h-16 rounded-2xl bg-emerald-50 border-2 border-emerald-200 text-[#0b5c37] flex items-center justify-center mx-auto shadow-sm">
                <MessageCircle className="w-8 h-8" />
              </div>

              <div className="space-y-1.5">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider bg-amber-100 text-amber-800 border border-amber-200">
                  <Clock className="w-3.5 h-3.5" />
                  <span>{t.checkout.pendingConfirmationBadge}</span>
                </span>

                <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight pt-1">
                  {t.checkout.orderPlacedTitle}
                </h1>
                <p className="text-xs sm:text-sm text-slate-600 max-w-lg mx-auto">
                  {t.checkout.orderPlacedSubtitle}
                </p>

                <div className="inline-flex items-center gap-2 bg-slate-100 px-3.5 py-1.5 rounded-xl border border-slate-200 mt-1">
                  <span className="text-xs text-slate-500">Order Number:</span>
                  <strong className="font-mono font-bold text-slate-900 text-sm">
                    #{completedOrder.orderNumber}
                  </strong>
                  <button
                    type="button"
                    onClick={handleCopyOrderNumber}
                    className="text-slate-400 hover:text-slate-700 cursor-pointer p-0.5"
                    title="Copy Order Number"
                  >
                    {copiedOrderNum ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>
            </div>

            {/* Primary WhatsApp Order Action Card */}
            <div className="p-4 sm:p-5 bg-emerald-50/70 rounded-2xl border border-emerald-200 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <MessageCircle className="w-4 h-4 text-[#0b5c37]" />
                    <span>Complete Confirmation on WhatsApp</span>
                  </h2>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Send your pre-filled order message to{' '}
                    <span className="font-mono font-bold text-slate-900">{WHATSAPP_BUSINESS_DISPLAY}</span>{' '}
                    to confirm delivery &amp; payment instructions.
                  </p>
                </div>
                <span className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-white text-amber-800 border border-amber-200 self-start sm:self-auto shrink-0">
                  Payment: Unpaid · Pending Confirmation
                </span>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5">
                <a
                  href={completedOrder.whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 py-3.5 px-5 bg-[#0b5c37] hover:bg-[#08482b] text-white font-bold text-sm rounded-xl shadow-md transition-all flex items-center justify-center gap-2"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>{t.checkout.whatsappOrderBtn}</span>
                  <ExternalLink className="w-3.5 h-3.5 opacity-80" />
                </a>

                <button
                  type="button"
                  onClick={handleCopyWhatsAppMessage}
                  className="py-3.5 px-4 bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs rounded-xl border border-slate-300 transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {copiedMessage ? (
                    <>
                      <Check className="w-4 h-4 text-emerald-600" />
                      <span>Copied Message</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" />
                      <span>Copy Order Message</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Order Summary & Delivery Details */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-2">
                <h3 className="font-bold text-slate-900 uppercase font-mono text-[11px] tracking-wider flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-[#0b5c37]" />
                  <span>Customer &amp; Delivery Address</span>
                </h3>
                <div className="space-y-1 text-slate-700">
                  <p className="font-bold text-slate-900">{completedOrder.customerName}</p>
                  <p className="flex items-center gap-1.5 text-slate-600">
                    <Phone className="w-3 h-3 text-slate-400" />
                    <span>{completedOrder.customerPhone}</span>
                  </p>
                  <p className="flex items-center gap-1.5 text-slate-600">
                    <Mail className="w-3 h-3 text-slate-400" />
                    <span className="truncate">{completedOrder.customerEmail}</span>
                  </p>
                  <div className="pt-1.5 border-t border-slate-200/80 space-y-0.5">
                    <p>{completedOrder.houseBuilding}</p>
                    <p>{completedOrder.street}</p>
                    {completedOrder.landmark && (
                      <p className="text-slate-500">Landmark: {completedOrder.landmark}</p>
                    )}
                    <p className="font-semibold text-slate-900">
                      {completedOrder.city}
                      {completedOrder.district ? `, ${completedOrder.district}` : ''}
                    </p>
                    <p>
                      {completedOrder.state} —{' '}
                      <span className="font-mono font-bold">{completedOrder.pinCode}</span>
                      {completedOrder.country ? ` (${completedOrder.country})` : ''}
                    </p>
                    {completedOrder.deliveryInstructions && (
                      <p className="text-[11px] text-slate-500 pt-1">
                        Instructions: {completedOrder.deliveryInstructions}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-2">
                <h3 className="font-bold text-slate-900 uppercase font-mono text-[11px] tracking-wider flex items-center gap-1.5">
                  <ShoppingBag className="w-3.5 h-3.5 text-[#0b5c37]" />
                  <span>Order Totals</span>
                </h3>
                <div className="space-y-1.5 text-slate-600">
                  <div className="flex justify-between">
                    <span>Items ({completedOrder.items.reduce((s, i) => s + i.quantity, 0)}):</span>
                    <span className="font-semibold text-slate-900 tabular-nums">
                      {formatPrice(completedOrder.subtotal)}
                    </span>
                  </div>
                  {completedOrder.discountAmount > 0 && (
                    <div className="flex justify-between text-emerald-700 font-semibold">
                      <span>Discount:</span>
                      <span className="tabular-nums">-{formatPrice(completedOrder.discountAmount)}</span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span>Delivery Charge:</span>
                    <span className="font-semibold text-slate-900 tabular-nums">
                      {completedOrder.shippingFee === 0 ? 'FREE' : formatPrice(completedOrder.shippingFee)}
                    </span>
                  </div>
                  {completedOrder.hasConfiguredGst && (
                    <div className="flex justify-between">
                      <span>GST / Tax:</span>
                      <span className="font-semibold text-slate-900 tabular-nums">
                        {formatPrice(completedOrder.taxAmount)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between pt-2 border-t border-slate-200 text-sm font-black text-slate-900">
                    <span>Grand Total:</span>
                    <span className="text-[#0b5c37] tabular-nums">
                      {formatPrice(completedOrder.totalAmount)}
                    </span>
                  </div>
                  <div className="pt-2 flex items-center gap-1.5 text-[11px] text-emerald-700 font-semibold">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>Saved in Shopcart Order History</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Ordered Items */}
            <div className="border border-slate-200 rounded-2xl divide-y divide-slate-100 overflow-hidden">
              {completedOrder.items.map((item, idx) => (
                <div
                  key={`${item.product.id}-${idx}`}
                  className="p-3.5 flex items-center justify-between gap-3 text-xs bg-white"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-xl bg-slate-100 overflow-hidden shrink-0">
                      <ProductImage product={item.product} />
                    </div>
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900 truncate">{item.product.name}</p>
                      <p className="text-[11px] text-slate-500">
                        Qty: {item.quantity} · {formatPrice(item.product.price)} each
                      </p>
                    </div>
                  </div>
                  <span className="font-extrabold text-slate-900 tabular-nums shrink-0">
                    {formatPrice(item.product.price * item.quantity)}
                  </span>
                </div>
              ))}
            </div>

            {/* Footer Navigation */}
            <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => {
                  setCompletedOrder(null);
                  onNavigate('account', { tab: 'orders' });
                }}
                className="flex-1 py-3 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs rounded-xl transition-all cursor-pointer flex items-center justify-center gap-2"
              >
                <span>View Order in Customer Account{orders.length > 0 ? ` (${orders.length})` : ''}</span>
                <ChevronRight className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setCompletedOrder(null);
                  onNavigate('shop');
                }}
                className="flex-1 py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl transition-all cursor-pointer"
              >
                Continue Shopping
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Empty checkout items fallback
  if (activeItems.length === 0) {
    return (
      <div className="w-full max-w-full overflow-x-hidden px-2.5 sm:px-4 py-8 sm:py-16">
        <div className="w-full sm:max-w-2xl sm:mx-auto space-y-8">
          <div className="text-center space-y-5">
            <div className="w-20 h-20 bg-emerald-50 border border-emerald-200/60 rounded-2xl flex items-center justify-center mx-auto text-[#0b5c37]">
              <ShoppingBag className="w-10 h-10" />
            </div>
            <div className="space-y-2">
              <h1 className="text-2xl font-black text-slate-900 tracking-tight">Your Cart is Empty</h1>
              <p className="text-sm text-slate-500 max-w-md mx-auto">
                You cannot proceed to checkout without any items. Explore our catalog to add products to your cart.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-3 justify-center items-center pt-2">
              <button
                onClick={() => onNavigate('shop')}
                className="w-full sm:w-auto px-6 py-3 bg-[#0b5c37] hover:bg-[#08482b] text-white text-xs font-bold rounded-lg shadow-sm transition-colors cursor-pointer"
              >
                Explore Catalog
              </button>
              <button
                onClick={() => onNavigate('home')}
                className="w-full sm:w-auto px-6 py-3 border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg transition-colors cursor-pointer"
              >
                Go to Homepage
              </button>
            </div>
          </div>

          {/* Persisted Recent Orders synced from Supabase */}
          {orders.length > 0 && (
            <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-4 sm:p-6 space-y-4">
              <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-emerald-50 border border-emerald-200/70 text-[#0b5c37] flex items-center justify-center">
                    <Package className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">Your Recent Orders</h2>
                    <p className="text-[11px] text-slate-500">
                      Synced with your order history ({orders.length})
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('account', { tab: 'orders' })}
                  className="text-xs font-bold text-[#0b5c37] hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <span>View All</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="divide-y divide-slate-100">
                {orders.slice(0, 3).map((ord) => {
                  const statusMeta = getStatusMeta(ord.status);
                  const placedDate = new Date(ord.created_at).toLocaleDateString('en-US', {
                    month: 'short',
                    day: 'numeric',
                    year: 'numeric',
                  });
                  return (
                    <div
                      key={ord.id || ord.order_number}
                      className="py-3 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-mono font-bold text-slate-900 truncate">
                          #{ord.order_number}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {placedDate} · {(ord.order_items || []).reduce((sum, i) => sum + (i.quantity || 1), 0)} item(s)
                        </p>
                      </div>
                      <div className="text-right shrink-0 space-y-1">
                        <p className="font-extrabold text-slate-900 tabular-nums">
                          {formatPrice(ord.total_amount || 0)}
                        </p>
                        <span className="inline-block text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                          {statusMeta.label}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="bg-slate-50/60 py-3 sm:py-8 w-full max-w-full overflow-x-hidden">
      <div className="max-w-7xl mx-auto px-2 sm:px-6 lg:px-8 space-y-4 sm:space-y-8">
        {/* Navigation Breadcrumb */}
        <nav className="flex items-center gap-2 text-xs text-slate-500">
          <button
            onClick={() => onNavigate('home')}
            className="hover:text-[#0b5c37] transition-colors cursor-pointer"
          >
            Home
          </button>
          <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
          <button
            onClick={() => onNavigate('cart')}
            className="hover:text-[#0b5c37] transition-colors cursor-pointer"
          >
            Cart
          </button>
          <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
          <span className="text-slate-900 font-bold">WhatsApp Checkout</span>
        </nav>

        {/* Page Header */}
        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5 mb-1.5">
              <span className="text-xs font-mono font-bold uppercase tracking-wider text-[#0b5c37] bg-emerald-50 border border-emerald-200/70 px-2 py-0.5 rounded">
                Shop Cart WhatsApp Checkout
              </span>
              <span className="text-xs text-slate-400">·</span>
              <span className="text-xs text-slate-500 flex items-center gap-1">
                <Lock className="w-3 h-3 text-emerald-600" /> 256-Bit SSL Encrypted
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
              {t.checkout.title}
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-1">
              {t.checkout.whatsappCheckoutSubtitle}
            </p>
          </div>

          <div className="flex items-center gap-3 self-start md:self-auto">
            <button
              type="button"
              onClick={handleLoadDemoProfile}
              className="text-xs px-3.5 py-2 border border-slate-300 hover:border-[#0b5c37] hover:text-[#0b5c37] bg-white font-semibold rounded-lg text-slate-700 transition-colors cursor-pointer flex items-center gap-1.5"
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-[#0b5c37]" />
              <span>Auto-Fill Sample Info</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('cart')}
              className="text-xs px-3.5 py-2 border border-slate-200 hover:bg-slate-50 font-semibold rounded-lg text-slate-700 transition-colors cursor-pointer flex items-center gap-1.5"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{t.checkout.backToCart}</span>
            </button>
          </div>
        </div>

        {/* Two-Column Checkout Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-8 items-start">
          {/* Left Column: Customer Info, Delivery Address & WhatsApp Checkout (React Hook Form) */}
          <form
            onSubmit={handleSubmit(handleWhatsAppOrderSubmit, handleInvalidOrderSubmit)}
            noValidate
            className="lg:col-span-7 space-y-4 sm:space-y-6"
          >
            {/* SECTION 1: Customer Information */}
            <section className="w-full max-w-full overflow-x-hidden bg-white rounded-2xl border border-slate-200/90 p-3.5 sm:p-7 shadow-xs space-y-4">
              <div className="flex items-center gap-3 pb-3 border-b border-slate-100">
                <div className="w-7 h-7 rounded-lg bg-[#0b5c37] text-white font-black text-xs flex items-center justify-center">
                  1
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900">Customer Information</h2>
                  <p className="text-xs text-slate-500">Contact details for your WhatsApp order confirmation</p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                <div className="sm:col-span-2">
                  <label htmlFor="checkout-fullname" className="block text-xs font-bold text-slate-800 mb-1.5">
                    {t.checkout.fullName} <span className="text-rose-500">*</span>
                  </label>
                  <input
                    id="checkout-fullname"
                    type="text"
                    autoComplete="name"
                    placeholder="e.g. Aarav Sharma"
                    aria-invalid={Boolean(errors.fullName)}
                    {...register('fullName', {
                      required: t.checkout.errNameRequired,
                      validate: (val) => val.trim().length >= 2 || t.checkout.errNameRequired,
                    })}
                    className={`w-full px-3.5 py-2.5 min-h-[42px] text-sm text-slate-900 placeholder:text-slate-400 bg-white border rounded-lg transition-colors focus:outline-none focus:ring-2 ${
                      errors.fullName && (touchedFields.fullName || dirtyFields.fullName || isSubmitted)
                        ? 'border-rose-400 focus:ring-rose-200 bg-rose-50/30'
                        : 'border-slate-300 focus:ring-emerald-200 focus:border-[#0b5c37]'
                    }`}
                  />
                  {errors.fullName && (touchedFields.fullName || dirtyFields.fullName || isSubmitted) && (
                    <p className="mt-1 text-[11px] text-rose-600 font-medium flex items-center gap-1">
                      <AlertCircle className="w-3 h-3 shrink-0" /> {errors.fullName.message}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="checkout-email" className="block text-xs font-bold text-slate-800 mb-1.5">
                    {t.checkout.emailAddress} <span className="text-rose-500">*</span>
                  </label>
                  <input
                    id="checkout-email"
                    type="email"
                    autoComplete="email"
                    placeholder="aarav@example.in"
                    aria-invalid={Boolean(errors.email)}
                    {...register('email', {
                      required: t.checkout.errEmailRequired,
                      validate: (val) =>
                        /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val.trim()) || t.checkout.errEmailInvalid,
                    })}
                    className={`w-full px-3.5 py-2.5 min-h-[42px] text-sm text-slate-900 placeholder:text-slate-400 bg-white border rounded-lg transition-colors focus:outline-none focus:ring-2 ${
                      errors.email && (touchedFields.email || dirtyFields.email || isSubmitted)
                        ? 'border-rose-400 focus:ring-rose-200 bg-rose-50/30'
                        : 'border-slate-300 focus:ring-emerald-200 focus:border-[#0b5c37]'
                    }`}
                  />
                  {errors.email && (touchedFields.email || dirtyFields.email || isSubmitted) && (
                    <p className="mt-1 text-[11px] text-rose-600 font-medium flex items-center gap-1">
                      <AlertCircle className="w-3 h-3 shrink-0" /> {errors.email.message}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="checkout-phone" className="block text-xs font-bold text-slate-800 mb-1.5">
                    {isIndiaSelected ? t.checkout.mobileNumber : 'Mobile Number'} <span className="text-rose-500">*</span>
                  </label>
                  <input
                    id="checkout-phone"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    placeholder={isIndiaSelected ? '9876543210' : '+1 555 019 2834'}
                    aria-invalid={Boolean(errors.phone)}
                    {...register('phone', {
                      required: t.checkout.errPhoneRequired,
                      validate: (val) => {
                        const raw = val.replace(/[\s\-\+\(\)]/g, '');
                        if (isIndiaSelected) {
                          const clean = raw.replace(/^91(?=\d{10}$)/, '');
                          return (
                            (clean.length === 10 && /^[6-9]\d{9}$/.test(clean)) ||
                            t.checkout.errPhoneInvalid
                          );
                        }
                        return /^\d{7,15}$/.test(raw) || 'Please enter a valid mobile number (7–15 digits)';
                      },
                    })}
                    className={`w-full px-3.5 py-2.5 min-h-[42px] text-sm text-slate-900 placeholder:text-slate-400 bg-white border rounded-lg transition-colors focus:outline-none focus:ring-2 ${
                      errors.phone && (touchedFields.phone || dirtyFields.phone || isSubmitted)
                        ? 'border-rose-400 focus:ring-rose-200 bg-rose-50/30'
                        : 'border-slate-300 focus:ring-emerald-200 focus:border-[#0b5c37]'
                    }`}
                  />
                  {errors.phone && (touchedFields.phone || dirtyFields.phone || isSubmitted) && (
                    <p className="mt-1 text-[11px] text-rose-600 font-medium flex items-center gap-1">
                      <AlertCircle className="w-3 h-3 shrink-0" /> {errors.phone.message}
                    </p>
                  )}
                </div>
              </div>
            </section>

            {/* SECTION 2: Delivery Address */}
            <section className="w-full max-w-full overflow-x-hidden bg-white rounded-2xl border border-slate-200/90 p-3.5 sm:p-7 shadow-xs space-y-4 sm:space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-slate-100 gap-2">
                <div className="flex items-center gap-3">
                  <div className="w-7 h-7 rounded-lg bg-[#0b5c37] text-white font-black text-xs flex items-center justify-center">
                    2
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-slate-900">Delivery Address</h2>
                    <p className="text-xs text-slate-500">Destination address for package shipping and dispatch</p>
                  </div>
                </div>

                {user && (
                  <span className="text-[11px] font-medium text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-lg border border-emerald-200 flex items-center gap-1 self-start sm:self-auto">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Auto-Saved Profile Sync Active</span>
                  </span>
                )}
              </div>

              {/* Saved Addresses Selector */}
              {user?.savedAddresses && user.savedAddresses.length > 0 && (
                <div className="space-y-2">
                  <label className="block text-xs font-bold text-slate-700">
                    Deliver to a Saved Address:
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {user.savedAddresses.map((addr) => {
                      const isSelected = selectedAddressId === addr.id;
                      return (
                        <div
                          key={addr.id}
                          onClick={() => void handleSelectSavedAddress(addr)}
                          className={`p-3 rounded-xl border text-xs cursor-pointer transition-all flex flex-col justify-between ${
                            isSelected
                              ? 'border-[#0b5c37] bg-emerald-50/60 ring-2 ring-[#0b5c37]/20 shadow-xs'
                              : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center justify-between mb-1">
                            <span className="font-bold text-slate-900 flex items-center gap-1.5">
                              <MapPin className="w-3.5 h-3.5 text-[#0b5c37]" />
                              <span>{addr.label || 'Home'}</span>
                              {addr.isDefault && (
                                <span className="text-[10px] bg-emerald-100 text-emerald-800 font-bold px-1.5 py-0.2 rounded">
                                  Default
                                </span>
                              )}
                            </span>
                            <input
                              type="radio"
                              name="savedAddressSelect"
                              checked={isSelected}
                              onChange={() => void handleSelectSavedAddress(addr)}
                              className="accent-[#0b5c37] cursor-pointer"
                            />
                          </div>
                          <p className="text-slate-700 font-medium truncate">
                            {addr.fullName || user.name} · {addr.phone || user.phone}
                          </p>
                          <p className="text-[11px] text-slate-500 line-clamp-2 mt-0.5">
                            {[addr.flatHouseNumber, addr.buildingApartment].filter(Boolean).join(', ') || addr.houseBuilding
                              ? `${[addr.flatHouseNumber, addr.buildingApartment].filter(Boolean).join(', ') || addr.houseBuilding}, `
                              : ''}
                            {addr.streetArea ? `${addr.streetArea}, ` : ''}
                            {addr.city}
                            {addr.district ? `, ${addr.district}` : ''}, {addr.state} - {addr.pinCode}
                          </p>
                        </div>
                      );
                    })}

                    <div
                      onClick={handleSelectNewAddress}
                      className={`p-3 rounded-xl border-2 border-dashed text-xs cursor-pointer transition-all flex flex-col items-center justify-center min-h-[90px] text-center ${
                        selectedAddressId === 'new'
                          ? 'border-[#0b5c37] bg-emerald-50/40 text-[#0b5c37]'
                          : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50 text-slate-600'
                      }`}
                    >
                      <Plus className="w-4 h-4 mb-1" />
                      <span className="font-bold">Deliver to a Different Address</span>
                      <span className="text-[10px] text-slate-400">Enter new location details</span>
                    </div>
                  </div>
                </div>
              )}

              {/* Delivery Address Input Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                <div>
                  <label htmlFor="checkout-flat-house" className="block text-xs font-bold text-slate-800 mb-1.5">
                    {t.checkout.flatHouseNumber} <span className="text-rose-500">*</span>
                  </label>
                  <input
                    id="checkout-flat-house"
                    type="text"
                    autoComplete="address-line1"
                    placeholder={t.checkout.flatHousePlaceholder}
                    aria-invalid={Boolean(errors.flatHouseNumber)}
                    {...register('flatHouseNumber', {
                      required: t.checkout.errFlatHouseRequired,
                      validate: (val) => val.trim().length >= 1 || t.checkout.errFlatHouseRequired,
                    })}
                    className={`w-full px-3.5 py-2.5 min-h-[42px] text-sm text-slate-900 placeholder:text-slate-400 bg-white border rounded-lg transition-colors focus:outline-none focus:ring-2 ${
                      errors.flatHouseNumber &&
                      (touchedFields.flatHouseNumber || dirtyFields.flatHouseNumber || isSubmitted)
                        ? 'border-rose-400 focus:ring-rose-200 bg-rose-50/30'
                        : 'border-slate-300 focus:ring-emerald-200 focus:border-[#0b5c37]'
                    }`}
                  />
                  {errors.flatHouseNumber &&
                    (touchedFields.flatHouseNumber || dirtyFields.flatHouseNumber || isSubmitted) && (
                      <p className="mt-1 text-[11px] text-rose-600 font-medium flex items-center gap-1">
                        <AlertCircle className="w-3 h-3 shrink-0" /> {errors.flatHouseNumber.message}
                      </p>
                    )}
                </div>

                <div>
                  <label htmlFor="checkout-building" className="block text-xs font-bold text-slate-800 mb-1.5">
                    {t.checkout.buildingApartment}
                  </label>
                  <input
                    id="checkout-building"
                    type="text"
                    autoComplete="address-line2"
                    placeholder={t.checkout.buildingPlaceholder}
                    {...register('buildingApartment', {
                      maxLength: {
                        value: 120,
                        message: 'Building / Apartment name must be 120 characters or fewer',
                      },
                    })}
                    className="w-full px-3.5 py-2.5 min-h-[42px] text-sm text-slate-900 placeholder:text-slate-400 bg-white border border-slate-300 rounded-lg transition-colors focus:outline-none focus:ring-2 focus:ring-emerald-200 focus:border-[#0b5c37]"
                  />
                  {errors.buildingApartment && (
                    <p className="mt-1 text-[11px] text-rose-600 font-medium flex items-center gap-1">
                      <AlertCircle className="w-3 h-3 shrink-0" /> {errors.buildingApartment.message}
                    </p>
                  )}
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="checkout-street" className="block text-xs font-bold text-slate-800 mb-1.5">
                    {t.checkout.streetRoad} <span className="text-rose-500">*</span>
                  </label>
                  <input
                    id="checkout-street"
                    type="text"
                    autoComplete="street-address"
                    placeholder={t.checkout.streetPlaceholder}
                    aria-invalid={Boolean(errors.streetArea)}
                    {...register('streetArea', {
                      required: t.checkout.errStreetRequired,
                      validate: (val) => val.trim().length >= 2 || t.checkout.errStreetRequired,
                    })}
                    className={`w-full px-3.5 py-2.5 min-h-[42px] text-sm text-slate-900 placeholder:text-slate-400 bg-white border rounded-lg transition-colors focus:outline-none focus:ring-2 ${
                      errors.streetArea &&
                      (touchedFields.streetArea || dirtyFields.streetArea || isSubmitted)
                        ? 'border-rose-400 focus:ring-rose-200 bg-rose-50/30'
                        : 'border-slate-300 focus:ring-emerald-200 focus:border-[#0b5c37]'
                    }`}
                  />
                  {errors.streetArea &&
                    (touchedFields.streetArea || dirtyFields.streetArea || isSubmitted) && (
                      <p className="mt-1 text-[11px] text-rose-600 font-medium flex items-center gap-1">
                        <AlertCircle className="w-3 h-3 shrink-0" /> {errors.streetArea.message}
                      </p>
                    )}
                </div>

                <div>
                  <label htmlFor="checkout-landmark" className="block text-xs font-bold text-slate-800 mb-1.5">
                    {t.checkout.landmark} <span className="text-slate-400 font-normal">(Optional)</span>
                  </label>
                  <input
                    id="checkout-landmark"
                    type="text"
                    placeholder={t.checkout.landmarkPlaceholder}
                    {...register('landmark', {
                      maxLength: {
                        value: 120,
                        message: 'Landmark must be 120 characters or fewer',
                      },
                    })}
                    className="w-full px-3.5 py-2.5 min-h-[42px] text-sm text-slate-900 placeholder:text-slate-400 bg-white border border-slate-300 rounded-lg transition-colors focus:outline-none focus:ring-2 focus:ring-emerald-200 focus:border-[#0b5c37]"
                  />
                </div>

                <div>
                  <label htmlFor="checkout-city" className="block text-xs font-bold text-slate-800 mb-1.5">
                    {t.checkout.townCity} <span className="text-rose-500">*</span>
                  </label>
                  <input
                    id="checkout-city"
                    type="text"
                    autoComplete="address-level2"
                    placeholder={t.checkout.cityPlaceholder}
                    aria-invalid={Boolean(errors.city)}
                    {...register('city', {
                      required: t.checkout.errCityRequired,
                      validate: (val) => val.trim().length >= 2 || t.checkout.errCityRequired,
                    })}
                    className={`w-full px-3.5 py-2.5 min-h-[42px] text-sm text-slate-900 placeholder:text-slate-400 bg-white border rounded-lg transition-colors focus:outline-none focus:ring-2 ${
                      errors.city && (touchedFields.city || dirtyFields.city || isSubmitted || savedAddressValidationVisible)
                        ? 'border-rose-400 focus:ring-rose-200 bg-rose-50/30'
                        : 'border-slate-300 focus:ring-emerald-200 focus:border-[#0b5c37]'
                    }`}
                  />
                  {errors.city && (touchedFields.city || dirtyFields.city || isSubmitted || savedAddressValidationVisible) && (
                    <p className="mt-1 text-[11px] text-rose-600 font-medium flex items-center gap-1">
                      <AlertCircle className="w-3 h-3 shrink-0" /> {errors.city.message}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="checkout-district" className="block text-xs font-bold text-slate-800 mb-1.5">
                    {t.checkout.districtLabel} <span className="text-slate-400 font-normal">(Optional)</span>
                  </label>
                  <input
                    id="checkout-district"
                    type="text"
                    placeholder={t.checkout.districtPlaceholder}
                    {...register('district', {
                      maxLength: {
                        value: 80,
                        message: 'District must be 80 characters or fewer',
                      },
                    })}
                    className="w-full px-3.5 py-2.5 min-h-[42px] text-sm text-slate-900 placeholder:text-slate-400 bg-white border border-slate-300 rounded-lg transition-colors focus:outline-none focus:ring-2 focus:ring-emerald-200 focus:border-[#0b5c37]"
                  />
                </div>

                <div>
                  <label htmlFor="checkout-state" className="block text-xs font-bold text-slate-800 mb-1.5">
                    {t.checkout.stateLabel} <span className="text-rose-500">*</span>
                  </label>
                  <input
                    id="checkout-state"
                    type="text"
                    autoComplete="address-level1"
                    placeholder={t.checkout.statePlaceholder}
                    aria-invalid={Boolean(errors.state)}
                    {...register('state', {
                      required: t.checkout.errStateRequired,
                      validate: (val) => val.trim().length >= 2 || t.checkout.errStateRequired,
                    })}
                    className={`w-full px-3.5 py-2.5 min-h-[42px] text-sm text-slate-900 placeholder:text-slate-400 bg-white border rounded-lg transition-colors focus:outline-none focus:ring-2 ${
                      errors.state && (touchedFields.state || dirtyFields.state || isSubmitted || savedAddressValidationVisible)
                        ? 'border-rose-400 focus:ring-rose-200 bg-rose-50/30'
                        : 'border-slate-300 focus:ring-emerald-200 focus:border-[#0b5c37]'
                    }`}
                  />
                  {errors.state && (touchedFields.state || dirtyFields.state || isSubmitted || savedAddressValidationVisible) && (
                    <p className="mt-1 text-[11px] text-rose-600 font-medium flex items-center gap-1">
                      <AlertCircle className="w-3 h-3 shrink-0" /> {errors.state.message}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="checkout-pincode" className="block text-xs font-bold text-slate-800 mb-1.5">
                    {isIndiaSelected ? t.checkout.pinCode : 'Postal / ZIP Code'} <span className="text-rose-500">*</span>
                  </label>
                  {(() => {
                    const pinRegister = register('pinCode', {
                      required: t.checkout.errPinRequired,
                      validate: (val) => {
                        const trimmed = val.trim();
                        if (isIndiaSelected) {
                          return /^\d{6}$/.test(trimmed) || t.checkout.errPinInvalid;
                        }
                        return (
                          /^[a-zA-Z0-9\-\s]{3,12}$/.test(trimmed) ||
                          'Please enter a valid postal / ZIP code (3–12 characters)'
                        );
                      },
                    });
                    const showPinError = Boolean(
                      errors.pinCode &&
                        (touchedFields.pinCode ||
                          dirtyFields.pinCode ||
                          isSubmitted ||
                          savedAddressValidationVisible ||
                          watchedPinCode.length > 0)
                    );
                    return (
                      <>
                        <input
                          id="checkout-pincode"
                          type="text"
                          inputMode={isIndiaSelected ? 'numeric' : 'text'}
                          autoComplete="postal-code"
                          maxLength={isIndiaSelected ? 6 : 12}
                          placeholder={isIndiaSelected ? t.checkout.pinCodePlaceholder : 'e.g. 10001 / SW1A 1AA'}
                          aria-invalid={Boolean(errors.pinCode)}
                          {...pinRegister}
                          onChange={(e) => {
                            if (isIndiaSelected) {
                              const digitsOnly = e.target.value.replace(/\D/g, '').slice(0, 6);
                              if (e.target.value !== digitsOnly) {
                                e.target.value = digitsOnly;
                              }
                            }
                            pinRegister.onChange(e);
                          }}
                          className={`w-full px-3.5 py-2.5 min-h-[42px] text-sm font-semibold text-slate-900 placeholder:text-slate-400 bg-white border rounded-lg font-mono tracking-wider transition-colors focus:outline-none focus:ring-2 ${
                            showPinError
                              ? 'border-rose-400 focus:ring-rose-200 bg-rose-50/30'
                              : isPostalCodeValid
                                ? 'border-emerald-400 focus:ring-emerald-200 focus:border-[#0b5c37]'
                                : 'border-slate-300 focus:ring-emerald-200 focus:border-[#0b5c37]'
                          }`}
                        />
                        {showPinError ? (
                          <p className="mt-1 text-[11px] text-rose-600 font-medium flex items-center gap-1">
                            <AlertCircle className="w-3 h-3 shrink-0" /> {errors.pinCode?.message}
                          </p>
                        ) : isPostalCodeValid ? (
                          <p className="mt-1 text-[11px] text-emerald-700 font-medium flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3 shrink-0" />{' '}
                            {isIndiaSelected ? 'Valid 6-digit PIN code' : 'Valid postal code'}
                          </p>
                        ) : null}
                      </>
                    );
                  })()}
                </div>

                <div>
                  <label htmlFor="checkout-country" className="block text-xs font-bold text-slate-800 mb-1.5">
                    {t.checkout.countryLabel}
                  </label>
                  <select
                    id="checkout-country"
                    {...register('country')}
                    className="w-full px-3.5 py-2.5 min-h-[42px] text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-200 focus:border-[#0b5c37]"
                  >
                    {COUNTRIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="checkout-notes" className="block text-xs font-bold text-slate-800 mb-1.5">
                    {t.checkout.deliveryInstructions}
                  </label>
                  <input
                    id="checkout-notes"
                    type="text"
                    placeholder="e.g. Please ring doorbell twice; leave with security if unavailable"
                    {...register('deliveryInstructions')}
                    className="w-full px-3.5 py-2.5 min-h-[42px] text-sm text-slate-900 placeholder:text-slate-400 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-200 focus:border-[#0b5c37]"
                  />
                </div>

                {user && (
                  <div className="sm:col-span-2 pt-2">
                    <label className="flex items-center gap-2 cursor-pointer text-xs text-slate-700 select-none">
                      <input
                        type="checkbox"
                        checked={saveAddressToProfile}
                        onChange={(e) => setSaveAddressToProfile(e.target.checked)}
                        className="w-4 h-4 rounded text-[#0b5c37] accent-[#0b5c37] cursor-pointer"
                      />
                      <span className="font-medium flex items-center gap-1.5">
                        <Bookmark className="w-3.5 h-3.5 text-[#0b5c37]" />
                        <span>{t.checkout.saveAddressToProfile}</span>
                      </span>
                    </label>
                  </div>
                )}
              </div>
            </section>

            {/* SECTION 3: WHATSAPP CHECKOUT CONFIRMATION */}
            <section className="w-full max-w-full overflow-x-hidden bg-white rounded-2xl border border-slate-200/90 p-3.5 sm:p-7 shadow-xs space-y-4 sm:space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-100 gap-2">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-[#0b5c37] text-white font-black text-xs flex items-center justify-center">
                    3
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-slate-900">{t.checkout.whatsappCheckoutTitle}</h2>
                    <p className="text-xs text-slate-500">{t.checkout.whatsappCheckoutSubtitle}</p>
                  </div>
                </div>
                <span className="text-[11px] font-mono font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-lg border border-emerald-200 flex items-center gap-1.5 self-start sm:self-auto">
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>Direct WhatsApp Order</span>
                </span>
              </div>

              <div className="bg-slate-50 rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200/80">
                  <div className="flex items-center gap-2.5">
                    <div className="w-10 h-10 rounded-xl bg-emerald-100 text-[#0b5c37] flex items-center justify-center shrink-0">
                      <MessageCircle className="w-5 h-5" />
                    </div>
                    <div>
                      <span className="text-[10px] font-semibold uppercase text-slate-400 block tracking-wider">
                        {t.checkout.whatsappBusinessNumberLabel}
                      </span>
                      <span className="text-sm font-mono font-bold text-slate-900">
                        {WHATSAPP_BUSINESS_DISPLAY}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 bg-white px-3 py-1.5 rounded-xl border border-slate-200 shadow-2xs self-start sm:self-auto">
                    <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">
                      {t.checkout.payableTotal}:
                    </span>
                    <span className="text-base font-black text-[#0b5c37] font-mono tabular-nums">
                      {formatPrice(finalPayableTotal)}
                    </span>
                  </div>
                </div>

                <div className="p-3.5 bg-white rounded-xl border border-slate-200 text-slate-700 text-xs space-y-1.5 shadow-2xs">
                  <h4 className="font-bold text-slate-900 text-xs">How WhatsApp Checkout Works:</h4>
                  <ol className="list-decimal list-inside space-y-1 text-slate-600 text-[11px] leading-relaxed">
                    <li>{t.checkout.whatsappStep1}</li>
                    <li>{t.checkout.whatsappStep2}</li>
                    <li>{t.checkout.whatsappStep3}</li>
                  </ol>
                </div>

                <div className="space-y-2">
                  {submissionError && !isSubmitting && (
                    <div
                      role="alert"
                      className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium flex items-start gap-2"
                    >
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                      <span>{submissionError}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={!canPlaceOrder}
                    aria-busy={isSubmitting}
                    className="w-full py-3.5 bg-[#0b5c37] hover:bg-[#08482b] disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold text-sm rounded-xl shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {isSubmitting ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin" />
                        <span>{t.checkout.processingOrder}</span>
                      </>
                    ) : (
                      <>
                        <MessageCircle className="w-4 h-4 text-emerald-200" />
                        <span>
                          {t.checkout.placeOrderOnWhatsApp} ({formatPrice(finalPayableTotal)})
                        </span>
                      </>
                    )}
                  </button>

                  {!canPlaceOrder && !isSubmitting && (
                    <p className="text-[11px] font-medium flex items-center gap-1.5 px-1 text-amber-700">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0 text-amber-600" />
                      <span>
                        {!isPostalCodeValid
                          ? isIndiaSelected
                            ? 'Enter a valid 6-digit PIN code and complete all required address fields to place your WhatsApp order.'
                            : 'Enter a valid postal code and complete all required address fields to place your WhatsApp order.'
                          : 'Complete all required contact and delivery address fields to place your WhatsApp order.'}
                      </span>
                    </p>
                  )}
                </div>
              </div>
            </section>
          </form>

          {/* Right Column: Order Summary */}
          <div className="lg:col-span-5 space-y-6">
            {/* Ordered Products */}
            <section className="w-full max-w-full overflow-x-hidden bg-white rounded-2xl border border-slate-200/90 p-3.5 sm:p-6 shadow-xs space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div className="flex items-center gap-3">
                  <div className="w-7 h-7 rounded-lg bg-[#0b5c37] text-white font-black text-xs flex items-center justify-center">
                    <ShoppingBag className="w-3.5 h-3.5" />
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      {isSingleBuyNow ? 'Buy Now on WhatsApp' : 'Ordered Products'}
                    </h2>
                    <p className="text-xs text-slate-500">
                      {isSingleBuyNow
                        ? 'Direct single-product WhatsApp checkout'
                        : `${activeItems.length} ${activeItems.length === 1 ? 'item' : 'items'} ready for WhatsApp order`}
                    </p>
                  </div>
                </div>
                {isSingleBuyNow ? (
                  <button
                    type="button"
                    onClick={() => {
                      onClearBuyNow?.();
                      onNavigate('product', { productId: buyNowItem?.product.id });
                    }}
                    className="text-xs text-[#0b5c37] hover:underline font-semibold cursor-pointer"
                  >
                    Back to Product
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onNavigate('cart')}
                    className="text-xs text-[#0b5c37] hover:underline font-semibold cursor-pointer"
                  >
                    Edit Cart
                  </button>
                )}
              </div>

              <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto pr-1">
                {activeItems.map((item) => {
                  const hasValidGst =
                    typeof item.product.gstRate === 'number' &&
                    Number.isFinite(item.product.gstRate) &&
                    item.product.gstRate >= 0 &&
                    item.product.gstRate <= 100;
                  return (
                    <div
                      key={`${item.product.id}-${item.selectedColor || ''}-${item.selectedSize || ''}`}
                      className="py-3 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-12 h-12 rounded-xl bg-slate-100 overflow-hidden shrink-0">
                          <ProductImage product={item.product} />
                        </div>
                        <div className="min-w-0 space-y-0.5">
                          <h4 className="font-bold text-slate-900 line-clamp-1">{item.product.name}</h4>
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                            <span>
                              Qty: {item.quantity} · {formatPrice(item.product.price)} each
                            </span>
                            {item.selectedColor && (
                              <span className="text-slate-500">· {item.selectedColor}</span>
                            )}
                            {item.selectedSize && (
                              <span className="text-slate-500">· {item.selectedSize}</span>
                            )}
                            {hasValidGst && (
                              <span className="px-1.5 py-0.2 bg-slate-100 border border-slate-200 text-slate-700 font-semibold rounded text-[10px]">
                                GST {item.product.gstRate}%
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      <span className="font-extrabold text-slate-900 tabular-nums shrink-0">
                        {formatPrice(item.product.price * item.quantity)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Coupons & Vouchers */}
            <section className="w-full max-w-full overflow-x-hidden bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
                <Tag className="w-4 h-4 text-[#0b5c37]" />
                <span>Coupon Code / Voucher</span>
              </div>

              {coupon ? (
                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 flex items-center justify-between text-xs">
                  <div>
                    <span className="font-mono font-bold text-emerald-950">{coupon.code}</span>
                    <span className="text-emerald-700 text-[11px] ml-2">(-{formatPrice(discountAmount)})</span>
                  </div>
                  <button
                    type="button"
                    onClick={removeCoupon}
                    className="text-rose-600 hover:text-rose-800 text-[11px] font-bold cursor-pointer"
                  >
                    Remove
                  </button>
                </div>
              ) : (
                <div className="flex gap-2">
                  <input
                    id={couponInputId}
                    type="text"
                    value={couponInput}
                    onChange={(e) => setCouponInput(e.target.value)}
                    placeholder="e.g. SHOPCART10"
                    className="flex-1 px-3 py-2 text-xs uppercase bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:ring-1 focus:ring-[#0b5c37] font-mono"
                  />
                  <button
                    type="button"
                    onClick={handleApplyCoupon}
                    disabled={isApplyingCoupon || !couponInput.trim()}
                    className="px-4 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-bold text-xs rounded-xl transition-colors cursor-pointer"
                  >
                    Apply
                  </button>
                </div>
              )}
            </section>

            {/* Order Summary & Grand Total */}
            <section className="w-full max-w-full overflow-x-hidden bg-white rounded-2xl border border-slate-200/90 p-3.5 sm:p-6 shadow-xs space-y-4">
              <div className="flex items-center gap-3 pb-3 border-b border-slate-100">
                <div className="w-7 h-7 rounded-lg bg-[#0b5c37] text-white font-black text-xs flex items-center justify-center">
                  <ShieldCheck className="w-3.5 h-3.5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900">Order Summary &amp; Total</h2>
                  <p className="text-xs text-slate-500">
                    {hasConfiguredGst ? 'Includes delivery and applicable GST' : 'Includes product prices and delivery'}
                  </p>
                </div>
              </div>

              <div className="space-y-2.5 text-xs text-slate-600">
                <div className="flex justify-between items-center">
                  <span>Subtotal</span>
                  <span className="font-semibold text-slate-900 tabular-nums">{formatPrice(subtotal)}</span>
                </div>

                {discountAmount > 0 && (
                  <>
                    <div className="flex justify-between items-center text-emerald-600 font-semibold">
                      <span>Discount Savings</span>
                      <span className="tabular-nums">-{formatPrice(discountAmount)}</span>
                    </div>
                    {hasConfiguredGst && (
                      <div className="flex justify-between items-center">
                        <span>Taxable Value</span>
                        <span className="font-semibold text-slate-900 tabular-nums">
                          {formatPrice(taxableSubtotal)}
                        </span>
                      </div>
                    )}
                  </>
                )}

                <div className="flex justify-between items-center">
                  <span>Delivery Charges</span>
                  <span className="font-semibold text-slate-900 tabular-nums">
                    {computedShippingFee === 0 ? (
                      <span className="text-emerald-600 font-bold">FREE</span>
                    ) : (
                      formatPrice(computedShippingFee)
                    )}
                  </span>
                </div>

                {hasConfiguredGst && (
                  <>
                    <div className="flex justify-between items-center">
                      <span>Total GST / Tax</span>
                      <span className="font-semibold text-slate-900 tabular-nums">
                        {formatPrice(taxAmount)}
                      </span>
                    </div>

                    {gstBreakdown.length > 0 && (
                      <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-2.5 space-y-1 text-[11px] text-slate-600">
                        {gstBreakdown.map((entry) => (
                          <div key={entry.gstRate} className="flex justify-between items-center gap-2">
                            <span>
                              GST @ {entry.gstRate}%{' '}
                              <span className="text-slate-400">({formatPrice(entry.taxableAmount)} taxable)</span>
                            </span>
                            <span className="font-semibold text-slate-800 tabular-nums">
                              {formatPrice(entry.taxAmount)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    {hasUnconfiguredGst && (
                      <p className="text-[11px] text-slate-500 leading-relaxed">
                        Note: GST is calculated only for items with a configured slab ({unconfiguredGstProducts.join(', ')} excluded).
                      </p>
                    )}
                  </>
                )}

                <div className="pt-3 border-t border-slate-200 flex justify-between items-baseline">
                  <div>
                    <span className="text-sm font-extrabold text-slate-900 block">Final Payable Total</span>
                    <span className="text-[11px] text-slate-400">
                      {hasConfiguredGst
                        ? 'Includes delivery & applicable GST · INR (₹)'
                        : 'Includes product prices & delivery · INR (₹)'}
                    </span>
                  </div>
                  <span className="text-2xl font-black text-[#0b5c37] tabular-nums">
                    {formatPrice(finalPayableTotal)}
                  </span>
                </div>
              </div>

              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200/80 text-[11px] text-slate-500 flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  <span>Buyer Protection Guaranteed</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Truck className="w-4 h-4 text-blue-600" />
                  <span>Insured Shipping</span>
                </div>
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
};
