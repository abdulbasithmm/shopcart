import React, { useState, useId, useRef, useMemo, useEffect } from 'react';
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
  Pencil,
  Save,
} from 'lucide-react';
import { PageView, CartItem, SavedAddress } from '../types';
import { useCart } from '../context/CartContext';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useLanguage } from '../context/LanguageContext';
import { ProductImage } from '../components/common/ProductImage';
import { GoogleSignInButton } from '../components/common/GoogleSignInButton';
import { formatPrice } from '../utils/format';
import {
  addCustomerSavedAddress,
  updateCustomerSavedAddress,
} from '../services/profileService';
import { buildProductShareUrl } from '../utils/share';
import { savePendingCheckoutIntent } from '../utils/checkoutRedirect';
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

export interface WhatsAppHandoffState {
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
  subtotal: number;
  shippingFee: number;
  taxAmount: number;
  hasConfiguredGst: boolean;
  discountAmount: number;
  totalAmount: number;
  items: CartItem[];
  isSingleBuyNow: boolean;
  preparedAt: string;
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

const DARK_INPUT_BASE =
  'w-full px-3.5 py-2.5 min-h-[44px] text-sm text-slate-900 placeholder:text-slate-400 bg-slate-50 border rounded-xl transition-colors focus:outline-none focus:ring-2';
const DARK_INPUT_NORMAL = 'border-slate-200 focus:border-[#0b5c37] focus:ring-[#0b5c37]/20';
const DARK_INPUT_ERROR = 'border-rose-500 focus:border-rose-500 focus:ring-rose-500/20 bg-rose-50';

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

  const { user, isAuthenticated, isLoading: isAuthLoading, signInWithGoogle, refreshProfile } = useAuth();
  const { showToast } = useToast();
  const { t } = useLanguage();

  const isSingleBuyNow = Boolean(buyNowItem);
  const activeItems = useMemo<CartItem[]>(
    () => (buyNowItem ? [buyNowItem] : cart),
    [buyNowItem, cart]
  );

  const submittingRef = useRef(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSavingAddressNow, setIsSavingAddressNow] = useState(false);
  const [isGoogleGateLoading, setIsGoogleGateLoading] = useState(false);
  const [submissionError, setSubmissionError] = useState<string | null>(null);
  const [whatsappHandoff, setWhatsappHandoff] = useState<WhatsAppHandoffState | null>(null);
  const [copiedMessage, setCopiedMessage] = useState(false);

  const couponInputId = useId();
  const hydratedUserIdRef = useRef<string | null>(null);

  const [selectedAddressId, setSelectedAddressId] = useState<string>('default');
  const [editingAddressId, setEditingAddressId] = useState<string | null>(null);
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

  useEffect(() => {
    if (touchedFields.pinCode || dirtyFields.pinCode || touchedFields.phone || dirtyFields.phone) {
      void trigger(['pinCode', 'phone']);
    }
  }, [
    watchedCountry,
    trigger,
    touchedFields.pinCode,
    dirtyFields.pinCode,
    touchedFields.phone,
    dirtyFields.phone,
  ]);

  const [savedAddressValidationVisible, setSavedAddressValidationVisible] = useState(false);

  // Auto-fill Google/Supabase profile (Full Name, Email) and Saved Address on checkout load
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
      const isSavedIndia = (defaultSaved.country || 'India').trim().toLowerCase() === 'india';
      const rawPin =
        current.pinCode ||
        defaultSaved.pinCode ||
        defaultSaved.postalCode ||
        user.address?.zipCode ||
        '';
      const hydratedPin = isSavedIndia ? rawPin.replace(/\D/g, '').slice(0, 6) : rawPin.slice(0, 12);
      reset({
        fullName: current.fullName || defaultSaved.fullName || user.name || '',
        email: current.email || user.email || defaultSaved.email || '',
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

  const handleSelectSavedAddress = async (addr: SavedAddress, startEditing = false) => {
    setSelectedAddressId(addr.id);
    setEditingAddressId(startEditing ? addr.id : null);
    setSavedAddressValidationVisible(true);
    const savedFlat = addr.flatHouseNumber || addr.houseBuilding || '';
    const savedBuilding = addr.buildingApartment || addr.apartment || '';
    const isAddrIndia = (addr.country || 'India').trim().toLowerCase() === 'india';
    const rawPin = addr.pinCode || addr.postalCode || '';
    const pin = isAddrIndia ? rawPin.replace(/\D/g, '').slice(0, 6) : rawPin.slice(0, 12);
    const current = getValues();
    reset(
      {
        fullName: addr.fullName || current.fullName || user?.name || '',
        email: current.email || addr.email || user?.email || '',
        phone: addr.phone || current.phone || user?.phone || '',
        flatHouseNumber: savedFlat,
        buildingApartment: savedBuilding,
        streetArea: addr.streetArea || addr.street || '',
        landmark: addr.landmark || '',
        city: addr.city || '',
        district: addr.district || '',
        state: addr.state || '',
        pinCode: pin,
        deliveryInstructions: addr.deliveryInstructions || '',
        country: addr.country || 'India',
        paymentMethod: 'whatsapp',
      },
      { keepDirty: false, keepTouched: false }
    );
    await trigger();
  };

  const handleSelectNewAddress = () => {
    setSelectedAddressId('new');
    setEditingAddressId(null);
    setSavedAddressValidationVisible(false);
    const current = getValues();
    reset({
      fullName: current.fullName || user?.name || '',
      email: current.email || user?.email || '',
      phone: current.phone || user?.phone || '',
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

  // Explicit Save / Update Saved Address button right inside Checkout
  const handleSaveAddressNow = async () => {
    if (!user || user.id.startsWith('usr-demo')) return;
    const valid = await trigger();
    if (!valid || !isPostalCodeValid) {
      showToast('Please complete all required delivery address fields before saving.', 'error');
      return;
    }

    const vals = getValues();
    const cleanCountry = (vals.country || 'India').trim();
    const countryIsIndia = cleanCountry.toLowerCase() === 'india';
    const rawPhoneDigits = vals.phone.replace(/[\s\-\+\(\)]/g, '');
    const cleanPhone = countryIsIndia
      ? rawPhoneDigits.replace(/^91(?=\d{10}$)/, '')
      : rawPhoneDigits;
    const cleanFlat = vals.flatHouseNumber.trim();
    const cleanBuilding = vals.buildingApartment.trim();
    const composedHouse = [cleanFlat, cleanBuilding].filter(Boolean).join(', ');

    setIsSavingAddressNow(true);
    try {
      if (editingAddressId) {
        const existingTarget = user.savedAddresses?.find((a) => a.id === editingAddressId);
        const res = await updateCustomerSavedAddress(user.id, {
          id: editingAddressId,
          isDefault: existingTarget?.isDefault ?? true,
          label: existingTarget?.label || 'Home',
          fullName: vals.fullName.trim(),
          phone: cleanPhone,
          email: vals.email.trim(),
          flatHouseNumber: cleanFlat,
          buildingApartment: cleanBuilding,
          houseBuilding: composedHouse,
          streetArea: vals.streetArea.trim(),
          landmark: (vals.landmark || '').trim(),
          city: vals.city.trim(),
          district: (vals.district || '').trim(),
          state: vals.state.trim(),
          pinCode: vals.pinCode.trim(),
          country: cleanCountry,
          deliveryInstructions: (vals.deliveryInstructions || '').trim(),
        });
        if (res.success) {
          await refreshProfile();
          setEditingAddressId(null);
          showToast('Saved address updated in your profile!', 'success');
        } else {
          showToast(res.error || 'Could not update saved address.', 'error');
        }
      } else {
        const res = await addCustomerSavedAddress(user.id, {
          isDefault: (user.savedAddresses?.length || 0) === 0 || selectedAddressId === 'default',
          label: 'Home',
          fullName: vals.fullName.trim(),
          phone: cleanPhone,
          email: vals.email.trim(),
          flatHouseNumber: cleanFlat,
          buildingApartment: cleanBuilding,
          houseBuilding: composedHouse,
          streetArea: vals.streetArea.trim(),
          landmark: (vals.landmark || '').trim(),
          city: vals.city.trim(),
          district: (vals.district || '').trim(),
          state: vals.state.trim(),
          pinCode: vals.pinCode.trim(),
          country: cleanCountry,
          deliveryInstructions: (vals.deliveryInstructions || '').trim(),
        });
        if (res.success && res.address) {
          await refreshProfile();
          setSelectedAddressId(res.address.id);
          showToast('Address saved to your profile for faster future checkouts!', 'success');
        } else {
          showToast(res.error || 'Could not save address.', 'error');
        }
      }
    } finally {
      setIsSavingAddressNow(false);
    }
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

  // DIRECT WHATSAPP ORDER HANDLER (Zero order backend, zero database order insertion, zero inventory deduction)
  const handleWhatsAppOrderSubmit: SubmitHandler<CheckoutFormState> = async (formData) => {
    if (submittingRef.current || isSubmitting) {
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

      const waPayload = {
        items: orderedItemsSnapshot.map((item) => ({
          productId: item.product.id,
          name: item.product.name,
          quantity: item.quantity,
          unitPrice: item.product.price,
          lineTotal: Number((item.product.price * item.quantity).toFixed(2)),
          productUrl: buildProductShareUrl(item.product.id) || undefined,
          productImageUrl: item.product.image || item.product.images?.[0] || null,
          selectedColor: item.selectedColor,
          selectedSize: item.selectedSize,
        })),
        subtotal,
        shippingFee: computedShippingFee,
        taxAmount: hasConfiguredGst ? taxAmount : undefined,
        discountAmount,
        grandTotal: finalPayableTotal,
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

      // Persist address in customer's own Supabase profile via RLS (non-blocking)
      if (user && saveAddressToProfile && !user.id.startsWith('usr-demo')) {
        const addrPayload = {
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
        };

        const persistPromise = editingAddressId
          ? updateCustomerSavedAddress(user.id, { ...addrPayload, id: editingAddressId })
          : addCustomerSavedAddress(user.id, addrPayload);

        persistPromise
          .then((res) => {
            if (res.success) {
              void refreshProfile();
            }
          })
          .catch((e) => console.warn('Non-blocking address save to profile error:', e));
      }

      // Open the native WhatsApp deep link directly
      openWhatsAppUrl(whatsappUrl);

      setWhatsappHandoff({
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
        subtotal,
        shippingFee: computedShippingFee,
        taxAmount,
        hasConfiguredGst,
        discountAmount,
        totalAmount: finalPayableTotal,
        items: orderedItemsSnapshot,
        isSingleBuyNow,
        preparedAt: new Date().toLocaleTimeString(),
        whatsappUrl,
        whatsappMessage,
      });

      showToast('Opening WhatsApp with your pre-filled order message.', 'info');
    } catch (err: any) {
      const message =
        err?.message ||
        'Unable to prepare your WhatsApp order message. Please verify your details and try again.';
      setSubmissionError(message);
      showToast(message, 'error');
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handleCopyWhatsAppMessage = () => {
    if (!whatsappHandoff?.whatsappMessage || !navigator?.clipboard) return;
    navigator.clipboard.writeText(whatsappHandoff.whatsappMessage);
    setCopiedMessage(true);
    showToast('WhatsApp order message copied! Paste it into your chat with Shopcart.', 'success');
    setTimeout(() => setCopiedMessage(false), 2500);
  };

  const handleCheckoutGateGoogleSignIn = async () => {
    savePendingCheckoutIntent(buyNowItem || null);
    setIsGoogleGateLoading(true);
    try {
      const res = await signInWithGoogle('/checkout');
      if (!res.success) {
        showToast(res.message || 'Could not start Google Sign-In. Please try again.', 'error');
        setIsGoogleGateLoading(false);
      }
    } catch (err: any) {
      showToast(err?.message || 'Google Sign-In failed.', 'error');
      setIsGoogleGateLoading(false);
    }
  };

  // Loading auth state check before rendering checkout gate
  if (isAuthLoading) {
    return (
      <div className="min-h-[65vh] bg-slate-50 flex items-center justify-center px-4 py-16">
        <div className="flex items-center gap-3 text-sm text-slate-600">
          <RefreshCw className="w-4 h-4 animate-spin text-slate-900" />
          <span>Loading your Shopcart profile...</span>
        </div>
      </div>
    );
  }

  // AUTHENTICATION GATE: Require sign-in before showing checkout form
  if (!isAuthenticated) {
    return (
      <div className="min-h-[75vh] bg-slate-50 flex items-center justify-center px-3 sm:px-4 py-10 sm:py-16 w-full max-w-full overflow-x-hidden">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-2xl space-y-5 text-center">
          <div className="w-14 h-14 rounded-2xl bg-slate-50 border border-slate-200 text-[#0b5c37] flex items-center justify-center mx-auto">
            <Lock className="w-7 h-7" />
          </div>

          <div className="space-y-2">
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900">Sign In to Continue Checkout</h1>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Sign in with Google or your Shopcart account to auto-fill your name, email, and saved delivery address before placing your WhatsApp order.
            </p>
          </div>

          {buyNowItem && (
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center gap-3 text-left">
              <div className="w-12 h-12 rounded-lg bg-slate-50 overflow-hidden shrink-0">
                <ProductImage product={buyNowItem.product} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-slate-900 truncate">{buyNowItem.product.name}</p>
                <p className="text-[11px] text-slate-600">
                  Qty: {buyNowItem.quantity} · {formatPrice(buyNowItem.product.price * buyNowItem.quantity)}
                </p>
              </div>
            </div>
          )}

          <div className="space-y-3 pt-1">
            <GoogleSignInButton
              onClick={handleCheckoutGateGoogleSignIn}
              isLoading={isGoogleGateLoading}
            />

            <button
              type="button"
              onClick={() => {
                savePendingCheckoutIntent(buyNowItem || null);
                onNavigate('login');
              }}
              className="w-full min-h-[46px] py-3 bg-slate-100 hover:bg-slate-200 text-slate-900 font-semibold text-sm rounded-xl border border-slate-200 transition-colors cursor-pointer"
            >
              Sign In with Email &amp; Password
            </button>

            <button
              type="button"
              onClick={() => {
                savePendingCheckoutIntent(buyNowItem || null);
                onNavigate('register');
              }}
              className="w-full py-2 text-xs text-slate-600 hover:text-slate-900 transition-colors cursor-pointer"
            >
              New to Shopcart? <span className="font-bold text-slate-900 underline">Create an Account</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // DIRECT WHATSAPP HANDOFF VIEW
  if (whatsappHandoff) {
    return (
      <div className="bg-slate-50 min-h-[75vh] py-6 sm:py-12 w-full max-w-full overflow-x-hidden">
        <div className="max-w-3xl mx-auto px-3 sm:px-6 space-y-6">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl p-5 sm:p-8 space-y-6">
            {/* Status Header */}
            <div className="text-center space-y-3">
              <div className="w-16 h-16 rounded-2xl bg-emerald-50 border border-emerald-300 text-[#0b5c37] flex items-center justify-center mx-auto">
                <MessageCircle className="w-8 h-8" />
              </div>

              <div className="space-y-1.5">
                <p className="text-[11px] font-mono font-bold uppercase tracking-wider text-[#0b5c37]">
                  Direct WhatsApp Checkout
                </p>

                <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
                  Send Your Order on WhatsApp
                </h1>
                <p className="text-xs sm:text-sm text-slate-600 max-w-lg mx-auto leading-relaxed">
                  WhatsApp has been opened with your pre-filled order message. Send the message to{' '}
                  <span className="font-mono font-bold text-slate-900">{WHATSAPP_BUSINESS_DISPLAY}</span>{' '}
                  to confirm stock, payment options, and delivery directly with Shopcart.
                </p>
              </div>
            </div>

            {/* Primary WhatsApp Order Action Card */}
            <div className="p-4 sm:p-5 bg-slate-50 rounded-xl border border-slate-200 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <MessageCircle className="w-4 h-4 text-[#0b5c37]" />
                    <span>Didn&apos;t see WhatsApp open?</span>
                  </h2>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Tap the button below to launch WhatsApp directly, or copy your formatted order message.
                  </p>
                </div>
                <span className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-white text-slate-600 border border-slate-200 self-start sm:self-auto shrink-0">
                  No Online Payment Charged
                </span>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5">
                <a
                  href={whatsappHandoff.whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 py-3.5 px-5 bg-[#0b5c37] hover:bg-[#08482b] text-white font-bold text-sm rounded-xl transition-colors flex items-center justify-center gap-2"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Open WhatsApp ({WHATSAPP_BUSINESS_DISPLAY})</span>
                  <ExternalLink className="w-3.5 h-3.5 opacity-80" />
                </a>

                <button
                  type="button"
                  onClick={handleCopyWhatsAppMessage}
                  className="py-3.5 px-4 bg-slate-100 hover:bg-slate-200 text-slate-900 font-semibold text-xs rounded-xl border border-slate-200 transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {copiedMessage ? (
                    <>
                      <Check className="w-4 h-4 text-[#0b5c37]" />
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
              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                <h3 className="font-bold text-slate-900 uppercase font-mono text-[11px] tracking-wider flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-[#0b5c37]" />
                  <span>Customer &amp; Delivery Address</span>
                </h3>
                <div className="space-y-1 text-slate-600">
                  <p className="font-bold text-slate-900">{whatsappHandoff.customerName}</p>
                  <p className="flex items-center gap-1.5">
                    <Phone className="w-3 h-3 text-slate-500" />
                    <span>{whatsappHandoff.customerPhone}</span>
                  </p>
                  {whatsappHandoff.customerEmail && (
                    <p className="flex items-center gap-1.5">
                      <Mail className="w-3 h-3 text-slate-500" />
                      <span className="truncate">{whatsappHandoff.customerEmail}</span>
                    </p>
                  )}
                  <div className="pt-1.5 border-t border-slate-200 space-y-0.5">
                    <p>{whatsappHandoff.houseBuilding}</p>
                    <p>{whatsappHandoff.street}</p>
                    {whatsappHandoff.landmark && (
                      <p className="text-slate-500">Landmark: {whatsappHandoff.landmark}</p>
                    )}
                    <p className="font-semibold text-slate-900">
                      {whatsappHandoff.city}
                      {whatsappHandoff.district ? `, ${whatsappHandoff.district}` : ''}
                    </p>
                    <p>
                      {whatsappHandoff.state} —{' '}
                      <span className="font-mono font-bold text-slate-900">{whatsappHandoff.pinCode}</span>
                      {whatsappHandoff.country ? ` (${whatsappHandoff.country})` : ''}
                    </p>
                    {whatsappHandoff.deliveryInstructions && (
                      <p className="text-[11px] text-slate-500 pt-1">
                        Instructions: {whatsappHandoff.deliveryInstructions}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                <h3 className="font-bold text-slate-900 uppercase font-mono text-[11px] tracking-wider flex items-center gap-1.5">
                  <ShoppingBag className="w-3.5 h-3.5 text-[#0b5c37]" />
                  <span>Price Summary</span>
                </h3>
                <div className="space-y-1.5 text-slate-600">
                  <div className="flex justify-between">
                    <span>Items ({whatsappHandoff.items.reduce((s, i) => s + i.quantity, 0)}):</span>
                    <span className="font-semibold text-slate-900 tabular-nums">
                      {formatPrice(whatsappHandoff.subtotal)}
                    </span>
                  </div>
                  {whatsappHandoff.discountAmount > 0 && (
                    <div className="flex justify-between text-[#0b5c37] font-semibold">
                      <span>Discount:</span>
                      <span className="tabular-nums">-{formatPrice(whatsappHandoff.discountAmount)}</span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span>Delivery Charge:</span>
                    <span className="font-semibold text-slate-900 tabular-nums">
                      {whatsappHandoff.shippingFee === 0 ? 'FREE' : formatPrice(whatsappHandoff.shippingFee)}
                    </span>
                  </div>
                  {whatsappHandoff.hasConfiguredGst && (
                    <div className="flex justify-between">
                      <span>GST / Tax:</span>
                      <span className="font-semibold text-slate-900 tabular-nums">
                        {formatPrice(whatsappHandoff.taxAmount)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between pt-2 border-t border-slate-200 text-sm font-black text-slate-900">
                    <span>Final Total:</span>
                    <span className="text-[#0b5c37] tabular-nums">
                      {formatPrice(whatsappHandoff.totalAmount)}
                    </span>
                  </div>
                  <div className="pt-2 flex items-center gap-1.5 text-[11px] text-slate-500">
                    <Clock className="w-3.5 h-3.5 shrink-0" />
                    <span>Order is finalized once you send the WhatsApp message</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Ordered Items */}
            <div className="border border-slate-200 rounded-xl divide-y divide-slate-200 overflow-hidden">
              {whatsappHandoff.items.map((item, idx) => (
                <div
                  key={`${item.product.id}-${idx}`}
                  className="p-3.5 flex items-center justify-between gap-3 text-xs bg-slate-50"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-lg bg-slate-50 overflow-hidden shrink-0">
                      <ProductImage product={item.product} />
                    </div>
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900 truncate">{item.product.name}</p>
                      <p className="text-[11px] text-slate-600">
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
                onClick={() => setWhatsappHandoff(null)}
                className="flex-1 py-3 bg-slate-100 hover:bg-slate-200 text-slate-900 font-semibold text-xs rounded-xl border border-slate-200 transition-colors cursor-pointer flex items-center justify-center gap-2"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Edit Delivery Details</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const wasSingle = whatsappHandoff.isSingleBuyNow;
                  setWhatsappHandoff(null);
                  if (wasSingle) {
                    onClearBuyNow?.();
                  } else {
                    clearCart();
                  }
                  if (coupon) {
                    removeCoupon();
                  }
                  onNavigate('shop');
                }}
                className="flex-1 py-3 bg-[#0b5c37] hover:bg-[#08482b] text-white font-bold text-xs rounded-xl transition-colors cursor-pointer flex items-center justify-center gap-2"
              >
                <span>Done · Continue Shopping</span>
                <ChevronRight className="w-4 h-4" />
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
      <div className="bg-slate-50 min-h-[65vh] w-full max-w-full overflow-x-hidden px-3 sm:px-4 py-12 sm:py-20">
        <div className="w-full sm:max-w-lg sm:mx-auto text-center space-y-5 bg-white border border-slate-200 rounded-2xl p-8">
          <div className="w-16 h-16 bg-slate-50 border border-slate-200 rounded-2xl flex items-center justify-center mx-auto text-slate-600">
            <ShoppingBag className="w-8 h-8" />
          </div>
          <div className="space-y-2">
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Your Cart is Empty</h1>
            <p className="text-sm text-slate-600">
              Add products to your cart or use Buy Now on any product page to start WhatsApp checkout.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-3 justify-center items-center pt-2">
            <button
              onClick={() => onNavigate('shop')}
              className="w-full sm:w-auto px-6 py-3 bg-[#0b5c37] hover:bg-[#08482b] text-white text-xs font-bold rounded-xl transition-colors cursor-pointer"
            >
              Explore Catalog
            </button>
            <button
              onClick={() => onNavigate('home')}
              className="w-full sm:w-auto px-6 py-3 bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-900 text-xs font-semibold rounded-xl transition-colors cursor-pointer"
            >
              Go to Homepage
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-slate-50 min-h-screen py-4 sm:py-8 w-full max-w-full overflow-x-hidden">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 space-y-5 sm:space-y-7">
        {/* Navigation Breadcrumb */}
        <nav className="flex items-center gap-2 text-xs text-slate-500">
          <button
            onClick={() => onNavigate('home')}
            className="hover:text-slate-900 transition-colors cursor-pointer"
          >
            Home
          </button>
          <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
          <button
            onClick={() => onNavigate('cart')}
            className="hover:text-slate-900 transition-colors cursor-pointer"
          >
            Cart
          </button>
          <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
          <span className="text-slate-900 font-semibold">WhatsApp Checkout</span>
        </nav>

        {/* Page Header */}
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-7 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2.5 mb-1.5">
              <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-[#0b5c37]">
                Shopcart WhatsApp Checkout
              </span>
              <span className="text-xs text-slate-500">·</span>
              <span className="text-xs text-slate-600 flex items-center gap-1">
                <Lock className="w-3 h-3 text-[#0b5c37]" /> Signed in as {user?.email}
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
              {t.checkout.title}
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 mt-1">
              {t.checkout.whatsappCheckoutSubtitle}
            </p>
          </div>

          <div className="flex items-center gap-2.5 self-start md:self-auto">
            <button
              type="button"
              onClick={() => onNavigate('cart')}
              className="text-xs px-3.5 py-2.5 bg-slate-100 hover:bg-slate-200 border border-slate-200 font-semibold rounded-xl text-slate-900 transition-colors cursor-pointer flex items-center gap-1.5"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{t.checkout.backToCart}</span>
            </button>
          </div>
        </div>

        {/* Two-Column Checkout Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-8 items-start">
          {/* Left Column: Customer Info, Delivery Address & WhatsApp Checkout */}
          <form
            onSubmit={handleSubmit(handleWhatsAppOrderSubmit, handleInvalidOrderSubmit)}
            noValidate
            className="lg:col-span-7 space-y-5"
          >
            {/* SECTION 1: Customer Information */}
            <section className="w-full max-w-full bg-white rounded-2xl border border-slate-200 p-4 sm:p-7 space-y-4">
              <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-200">
                <div className="flex items-center gap-3">
                  <div className="w-7 h-7 rounded-lg bg-slate-100 border border-slate-200 text-slate-900 font-bold text-xs flex items-center justify-center">
                    1
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-slate-900">Customer Information</h2>
                    <p className="text-xs text-slate-600">
                      Auto-filled from your account — edit any field if needed
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                <div className="sm:col-span-2">
                  <label htmlFor="checkout-fullname" className="block text-xs font-semibold text-slate-600 mb-1.5">
                    {t.checkout.fullName} <span className="text-rose-600">*</span>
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
                    className={`${DARK_INPUT_BASE} ${
                      errors.fullName && (touchedFields.fullName || dirtyFields.fullName || isSubmitted)
                        ? DARK_INPUT_ERROR
                        : DARK_INPUT_NORMAL
                    }`}
                  />
                  {errors.fullName && (touchedFields.fullName || dirtyFields.fullName || isSubmitted) && (
                    <p className="mt-1 text-[11px] text-rose-600 font-medium flex items-center gap-1">
                      <AlertCircle className="w-3 h-3 shrink-0" /> {errors.fullName.message}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="checkout-email" className="block text-xs font-semibold text-slate-600 mb-1.5">
                    {t.checkout.emailAddress} <span className="text-rose-600">*</span>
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
                    className={`${DARK_INPUT_BASE} ${
                      errors.email && (touchedFields.email || dirtyFields.email || isSubmitted)
                        ? DARK_INPUT_ERROR
                        : DARK_INPUT_NORMAL
                    }`}
                  />
                  {errors.email && (touchedFields.email || dirtyFields.email || isSubmitted) && (
                    <p className="mt-1 text-[11px] text-rose-600 font-medium flex items-center gap-1">
                      <AlertCircle className="w-3 h-3 shrink-0" /> {errors.email.message}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="checkout-phone" className="block text-xs font-semibold text-slate-600 mb-1.5">
                    {isIndiaSelected ? t.checkout.mobileNumber : 'Mobile Number'}{' '}
                    <span className="text-rose-600">*</span>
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
                    className={`${DARK_INPUT_BASE} ${
                      errors.phone && (touchedFields.phone || dirtyFields.phone || isSubmitted)
                        ? DARK_INPUT_ERROR
                        : DARK_INPUT_NORMAL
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
            <section className="w-full max-w-full bg-white rounded-2xl border border-slate-200 p-4 sm:p-7 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-slate-200 gap-2">
                <div className="flex items-center gap-3">
                  <div className="w-7 h-7 rounded-lg bg-slate-100 border border-slate-200 text-slate-900 font-bold text-xs flex items-center justify-center">
                    2
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-slate-900">Delivery Address</h2>
                    <p className="text-xs text-slate-600">
                      Saved addresses auto-fill automatically on every visit
                    </p>
                  </div>
                </div>

                {user && (
                  <span className="text-[11px] font-medium text-[#0b5c37] flex items-center gap-1.5 self-start sm:self-auto">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Profile Sync Active</span>
                  </span>
                )}
              </div>

              {/* Saved Addresses Selector */}
              {user?.savedAddresses && user.savedAddresses.length > 0 && (
                <div className="space-y-2.5">
                  <label className="block text-xs font-semibold text-slate-600">
                    Choose or Edit a Saved Address:
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {user.savedAddresses.map((addr) => {
                      const isSelected = selectedAddressId === addr.id;
                      const isEditing = editingAddressId === addr.id;
                      return (
                        <div
                          key={addr.id}
                          onClick={() => void handleSelectSavedAddress(addr, false)}
                          className={`p-3.5 rounded-xl border text-xs cursor-pointer transition-all flex flex-col justify-between gap-2 ${
                            isSelected
                              ? 'border-[#0b5c37] bg-slate-100'
                              : 'border-slate-200 bg-slate-50 hover:border-slate-400'
                          }`}
                        >
                          <div>
                            <div className="flex items-center justify-between mb-1.5">
                              <span className="font-bold text-slate-900 flex items-center gap-1.5">
                                <MapPin className="w-3.5 h-3.5 text-[#0b5c37]" />
                                <span>{addr.label || 'Home'}</span>
                                {addr.isDefault && (
                                  <span className="text-[10px] text-[#0b5c37] font-semibold">
                                    · Default
                                  </span>
                                )}
                              </span>
                              <input
                                type="radio"
                                name="savedAddressSelect"
                                checked={isSelected}
                                onChange={() => void handleSelectSavedAddress(addr, false)}
                                className="accent-[#0b5c37] cursor-pointer"
                              />
                            </div>
                            <p className="text-white/90 font-medium truncate">
                              {addr.fullName || user.name} · {addr.phone || user.phone}
                            </p>
                            <p className="text-[11px] text-slate-600 line-clamp-2 mt-0.5 leading-relaxed">
                              {[addr.flatHouseNumber, addr.buildingApartment].filter(Boolean).join(', ') ||
                              addr.houseBuilding
                                ? `${[addr.flatHouseNumber, addr.buildingApartment].filter(Boolean).join(', ') || addr.houseBuilding}, `
                                : ''}
                              {addr.streetArea ? `${addr.streetArea}, ` : ''}
                              {addr.city}
                              {addr.district ? `, ${addr.district}` : ''}, {addr.state} - {addr.pinCode}
                            </p>
                          </div>

                          <div className="flex items-center justify-between pt-1.5 border-t border-slate-200">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleSelectSavedAddress(addr, true);
                              }}
                              className="text-[11px] font-semibold text-slate-600 hover:text-slate-900 flex items-center gap-1 cursor-pointer"
                            >
                              <Pencil className="w-3 h-3" />
                              <span>{isEditing ? 'Editing below' : 'Edit address'}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}

                    <div
                      onClick={handleSelectNewAddress}
                      className={`p-3.5 rounded-xl border border-dashed text-xs cursor-pointer transition-all flex flex-col items-center justify-center min-h-[100px] text-center ${
                        selectedAddressId === 'new'
                          ? 'border-[#0b5c37] bg-slate-100 text-slate-900'
                          : 'border-slate-200 bg-slate-50 hover:border-slate-400 text-slate-600'
                      }`}
                    >
                      <Plus className="w-4 h-4 mb-1" />
                      <span className="font-bold text-slate-900">Add New Delivery Address</span>
                      <span className="text-[11px] text-slate-500">Enter a different location</span>
                    </div>
                  </div>
                </div>
              )}

              {/* Delivery Address Input Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                <div>
                  <label htmlFor="checkout-flat-house" className="block text-xs font-semibold text-slate-600 mb-1.5">
                    {t.checkout.flatHouseNumber} <span className="text-rose-600">*</span>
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
                    className={`${DARK_INPUT_BASE} ${
                      errors.flatHouseNumber &&
                      (touchedFields.flatHouseNumber || dirtyFields.flatHouseNumber || isSubmitted)
                        ? DARK_INPUT_ERROR
                        : DARK_INPUT_NORMAL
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
                  <label htmlFor="checkout-building" className="block text-xs font-semibold text-slate-600 mb-1.5">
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
                    className={`${DARK_INPUT_BASE} ${DARK_INPUT_NORMAL}`}
                  />
                  {errors.buildingApartment && (
                    <p className="mt-1 text-[11px] text-rose-600 font-medium flex items-center gap-1">
                      <AlertCircle className="w-3 h-3 shrink-0" /> {errors.buildingApartment.message}
                    </p>
                  )}
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="checkout-street" className="block text-xs font-semibold text-slate-600 mb-1.5">
                    {t.checkout.streetRoad} <span className="text-rose-600">*</span>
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
                    className={`${DARK_INPUT_BASE} ${
                      errors.streetArea &&
                      (touchedFields.streetArea || dirtyFields.streetArea || isSubmitted)
                        ? DARK_INPUT_ERROR
                        : DARK_INPUT_NORMAL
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
                  <label htmlFor="checkout-landmark" className="block text-xs font-semibold text-slate-600 mb-1.5">
                    {t.checkout.landmark} <span className="text-slate-500 font-normal">(Optional)</span>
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
                    className={`${DARK_INPUT_BASE} ${DARK_INPUT_NORMAL}`}
                  />
                </div>

                <div>
                  <label htmlFor="checkout-city" className="block text-xs font-semibold text-slate-600 mb-1.5">
                    {t.checkout.townCity} <span className="text-rose-600">*</span>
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
                    className={`${DARK_INPUT_BASE} ${
                      errors.city &&
                      (touchedFields.city || dirtyFields.city || isSubmitted || savedAddressValidationVisible)
                        ? DARK_INPUT_ERROR
                        : DARK_INPUT_NORMAL
                    }`}
                  />
                  {errors.city &&
                    (touchedFields.city || dirtyFields.city || isSubmitted || savedAddressValidationVisible) && (
                      <p className="mt-1 text-[11px] text-rose-600 font-medium flex items-center gap-1">
                        <AlertCircle className="w-3 h-3 shrink-0" /> {errors.city.message}
                      </p>
                    )}
                </div>

                <div>
                  <label htmlFor="checkout-district" className="block text-xs font-semibold text-slate-600 mb-1.5">
                    {t.checkout.districtLabel} <span className="text-slate-500 font-normal">(Optional)</span>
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
                    className={`${DARK_INPUT_BASE} ${DARK_INPUT_NORMAL}`}
                  />
                </div>

                <div>
                  <label htmlFor="checkout-state" className="block text-xs font-semibold text-slate-600 mb-1.5">
                    {t.checkout.stateLabel} <span className="text-rose-600">*</span>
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
                    className={`${DARK_INPUT_BASE} ${
                      errors.state &&
                      (touchedFields.state || dirtyFields.state || isSubmitted || savedAddressValidationVisible)
                        ? DARK_INPUT_ERROR
                        : DARK_INPUT_NORMAL
                    }`}
                  />
                  {errors.state &&
                    (touchedFields.state || dirtyFields.state || isSubmitted || savedAddressValidationVisible) && (
                      <p className="mt-1 text-[11px] text-rose-600 font-medium flex items-center gap-1">
                        <AlertCircle className="w-3 h-3 shrink-0" /> {errors.state.message}
                      </p>
                    )}
                </div>

                <div>
                  <label htmlFor="checkout-pincode" className="block text-xs font-semibold text-slate-600 mb-1.5">
                    {isIndiaSelected ? t.checkout.pinCode : 'Postal / ZIP Code'}{' '}
                    <span className="text-rose-600">*</span>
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
                          className={`${DARK_INPUT_BASE} font-semibold font-mono tracking-wider ${
                            showPinError
                              ? DARK_INPUT_ERROR
                              : isPostalCodeValid
                                ? 'border-[#0b5c37] focus:border-[#0b5c37] focus:ring-[#0b5c37]/20'
                                : DARK_INPUT_NORMAL
                          }`}
                        />
                        {showPinError ? (
                          <p className="mt-1 text-[11px] text-rose-600 font-medium flex items-center gap-1">
                            <AlertCircle className="w-3 h-3 shrink-0" /> {errors.pinCode?.message}
                          </p>
                        ) : isPostalCodeValid ? (
                          <p className="mt-1 text-[11px] text-[#0b5c37] font-medium flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3 shrink-0" />{' '}
                            {isIndiaSelected ? 'Valid 6-digit PIN code' : 'Valid postal code'}
                          </p>
                        ) : null}
                      </>
                    );
                  })()}
                </div>

                <div>
                  <label htmlFor="checkout-country" className="block text-xs font-semibold text-slate-600 mb-1.5">
                    {t.checkout.countryLabel}
                  </label>
                  <select
                    id="checkout-country"
                    {...register('country')}
                    className={`${DARK_INPUT_BASE} ${DARK_INPUT_NORMAL}`}
                  >
                    {COUNTRIES.map((c) => (
                      <option key={c} value={c} className="bg-slate-50 text-slate-900">
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="checkout-notes" className="block text-xs font-semibold text-slate-600 mb-1.5">
                    {t.checkout.deliveryInstructions}
                  </label>
                  <input
                    id="checkout-notes"
                    type="text"
                    placeholder="e.g. Please call on arrival; leave with security if unavailable"
                    {...register('deliveryInstructions')}
                    className={`${DARK_INPUT_BASE} ${DARK_INPUT_NORMAL}`}
                  />
                </div>

                {user && (
                  <div className="sm:col-span-2 pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-slate-200">
                    <label className="flex items-center gap-2.5 cursor-pointer text-xs text-slate-600 select-none">
                      <input
                        type="checkbox"
                        checked={saveAddressToProfile}
                        onChange={(e) => setSaveAddressToProfile(e.target.checked)}
                        className="w-4 h-4 rounded bg-slate-50 border-slate-200 accent-[#0b5c37] cursor-pointer"
                      />
                      <span className="font-medium flex items-center gap-1.5 text-slate-900">
                        <Bookmark className="w-3.5 h-3.5 text-[#0b5c37]" />
                        <span>{t.checkout.saveAddressToProfile}</span>
                      </span>
                    </label>

                    <button
                      type="button"
                      onClick={() => void handleSaveAddressNow()}
                      disabled={isSavingAddressNow}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-900 text-xs font-semibold rounded-xl border border-slate-200 transition-colors cursor-pointer self-start sm:self-auto"
                    >
                      {isSavingAddressNow ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Save className="w-3.5 h-3.5 text-[#0b5c37]" />
                      )}
                      <span>{editingAddressId ? 'Update Saved Address' : 'Save Address Now'}</span>
                    </button>
                  </div>
                )}
              </div>
            </section>

            {/* SECTION 3: WHATSAPP CHECKOUT CONFIRMATION */}
            <section className="w-full max-w-full bg-white rounded-2xl border border-slate-200 p-4 sm:p-7 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-200 gap-2">
                <div className="flex items-center gap-3">
                  <div className="w-7 h-7 rounded-lg bg-slate-100 border border-slate-200 text-slate-900 font-bold text-xs flex items-center justify-center">
                    3
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-slate-900">{t.checkout.whatsappCheckoutTitle}</h2>
                    <p className="text-xs text-slate-600">{t.checkout.whatsappCheckoutSubtitle}</p>
                  </div>
                </div>
                <span className="text-[11px] font-mono font-semibold text-[#0b5c37] flex items-center gap-1.5 self-start sm:self-auto">
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>Direct WhatsApp Order</span>
                </span>
              </div>

              <div className="bg-slate-50 rounded-xl border border-slate-200 p-4 sm:p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200">
                  <div className="flex items-center gap-2.5">
                    <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 text-[#0b5c37] flex items-center justify-center shrink-0">
                      <MessageCircle className="w-5 h-5" />
                    </div>
                    <div>
                      <span className="text-[10px] font-semibold uppercase text-slate-500 block tracking-wider">
                        {t.checkout.whatsappBusinessNumberLabel}
                      </span>
                      <span className="text-sm font-mono font-bold text-slate-900">
                        {WHATSAPP_BUSINESS_DISPLAY}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 bg-white px-3.5 py-2 rounded-xl border border-slate-200 self-start sm:self-auto">
                    <span className="text-[10px] font-semibold text-slate-600 uppercase tracking-wider">
                      {t.checkout.payableTotal}:
                    </span>
                    <span className="text-base font-black text-[#0b5c37] font-mono tabular-nums">
                      {formatPrice(finalPayableTotal)}
                    </span>
                  </div>
                </div>

                <div className="p-3.5 bg-white rounded-xl border border-slate-200 text-xs space-y-1.5">
                  <h4 className="font-bold text-slate-900 text-xs">How WhatsApp Checkout Works:</h4>
                  <ol className="list-decimal list-inside space-y-1 text-slate-600 text-[11px] leading-relaxed">
                    <li>{t.checkout.whatsappStep1}</li>
                    <li>{t.checkout.whatsappStep2}</li>
                    <li>{t.checkout.whatsappStep3}</li>
                  </ol>
                </div>

                <div className="space-y-2.5">
                  {submissionError && !isSubmitting && (
                    <div
                      role="alert"
                      className="p-3 rounded-xl bg-rose-50 border border-rose-300 text-rose-800 text-xs font-medium flex items-start gap-2"
                    >
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                      <span>{submissionError}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={!canPlaceOrder}
                    aria-busy={isSubmitting}
                    className="w-full min-h-[48px] py-3.5 bg-[#0b5c37] hover:bg-[#08482b] disabled:opacity-45 disabled:cursor-not-allowed text-white font-bold text-sm rounded-xl transition-colors flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {isSubmitting ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin" />
                        <span>{t.checkout.processingOrder}</span>
                      </>
                    ) : (
                      <>
                        <MessageCircle className="w-4 h-4" />
                        <span>
                          {t.checkout.placeOrderOnWhatsApp} ({formatPrice(finalPayableTotal)})
                        </span>
                      </>
                    )}
                  </button>

                  {!canPlaceOrder && !isSubmitting && (
                    <p className="text-[11px] font-medium flex items-center gap-1.5 px-1 text-amber-800">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0 text-amber-400" />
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
          <div className="lg:col-span-5 space-y-5">
            {/* Ordered Products */}
            <section className="w-full max-w-full bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-200">
                <div className="flex items-center gap-3">
                  <div className="w-7 h-7 rounded-lg bg-slate-100 border border-slate-200 text-slate-900 font-bold text-xs flex items-center justify-center">
                    <ShoppingBag className="w-3.5 h-3.5" />
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      {isSingleBuyNow ? 'Buy Now on WhatsApp' : 'Ordered Products'}
                    </h2>
                    <p className="text-xs text-slate-600">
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
                    className="text-xs text-slate-600 hover:text-slate-900 hover:underline font-semibold cursor-pointer"
                  >
                    Back to Product
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onNavigate('cart')}
                    className="text-xs text-slate-600 hover:text-slate-900 hover:underline font-semibold cursor-pointer"
                  >
                    Edit Cart
                  </button>
                )}
              </div>

              <div className="divide-y divide-slate-200 max-h-72 overflow-y-auto pr-1">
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
                        <div className="w-12 h-12 rounded-xl bg-slate-50 overflow-hidden shrink-0">
                          <ProductImage product={item.product} />
                        </div>
                        <div className="min-w-0 space-y-0.5">
                          <h4 className="font-bold text-slate-900 line-clamp-1">{item.product.name}</h4>
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600">
                            <span>
                              Qty: {item.quantity} · {formatPrice(item.product.price)} each
                            </span>
                            {item.selectedColor && <span>· {item.selectedColor}</span>}
                            {item.selectedSize && <span>· {item.selectedSize}</span>}
                            {hasValidGst && (
                              <span className="px-1.5 py-0.2 bg-slate-50 border border-slate-200 text-slate-600 font-semibold rounded text-[10px]">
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
            <section className="w-full max-w-full bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                <Tag className="w-4 h-4 text-[#0b5c37]" />
                <span>Coupon Code / Voucher</span>
              </div>

              {coupon ? (
                <div className="bg-slate-50 border border-emerald-300 rounded-xl p-3 flex items-center justify-between text-xs">
                  <div>
                    <span className="font-mono font-bold text-slate-900">{coupon.code}</span>
                    <span className="text-[#0b5c37] text-[11px] ml-2">(-{formatPrice(discountAmount)})</span>
                  </div>
                  <button
                    type="button"
                    onClick={removeCoupon}
                    className="text-rose-600 hover:text-rose-700 text-[11px] font-bold cursor-pointer"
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
                    className="flex-1 px-3 py-2.5 text-xs uppercase bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#0b5c37] font-mono"
                  />
                  <button
                    type="button"
                    onClick={handleApplyCoupon}
                    disabled={isApplyingCoupon || !couponInput.trim()}
                    className="px-4 py-2.5 bg-[#0b5c37] hover:bg-[#08482b] disabled:opacity-40 text-white font-bold text-xs rounded-xl transition-colors cursor-pointer"
                  >
                    Apply
                  </button>
                </div>
              )}
            </section>

            {/* Order Summary & Grand Total */}
            <section className="w-full max-w-full bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 space-y-4">
              <div className="flex items-center gap-3 pb-3 border-b border-slate-200">
                <div className="w-7 h-7 rounded-lg bg-slate-100 border border-slate-200 text-[#0b5c37] font-bold text-xs flex items-center justify-center">
                  <ShieldCheck className="w-3.5 h-3.5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900">Order Summary &amp; Total</h2>
                  <p className="text-xs text-slate-600">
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
                    <div className="flex justify-between items-center text-[#0b5c37] font-semibold">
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
                      <span className="text-[#0b5c37] font-bold">FREE</span>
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
                      <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 space-y-1 text-[11px] text-slate-600">
                        {gstBreakdown.map((entry) => (
                          <div key={entry.gstRate} className="flex justify-between items-center gap-2">
                            <span>
                              GST @ {entry.gstRate}%{' '}
                              <span className="text-slate-500">({formatPrice(entry.taxableAmount)} taxable)</span>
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
                        Note: GST is calculated only for items with a configured slab ({unconfiguredGstProducts.join(', ')} excluded).
                      </p>
                    )}
                  </>
                )}

                <div className="pt-3 border-t border-slate-200 flex justify-between items-baseline">
                  <div>
                    <span className="text-sm font-extrabold text-slate-900 block">Final Payable Total</span>
                    <span className="text-[11px] text-slate-500">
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

              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-[11px] text-slate-600 flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-[#0b5c37]" />
                  <span>Direct WhatsApp Support</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Truck className="w-4 h-4 text-slate-600" />
                  <span>Tracked Delivery</span>
                </div>
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
};
