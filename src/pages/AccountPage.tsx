import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  User as UserIcon,
  Package,
  MapPin,
  Lock,
  Mail,
  Phone,
  CheckCircle2,
  AlertCircle,
  LogOut,
  Save,
  ShoppingBag,
  Clock,
  ChevronRight,
  ShieldAlert,
  ShieldCheck,
  RefreshCw,
  ExternalLink,
  Truck,
  Copy,
  Check,
  RotateCcw,
  Eye,
  Heart,
  Trash2,
  Plus,
  Edit2,
  X,
  EyeOff,
  Ban,
  AlertTriangle,
  Building,
  Home,
  Briefcase,
  MessageCircle,
  Bookmark,
  Film,
  Play,
  ArrowRight,
} from 'lucide-react';
import { PageView, Order, OrderItem, Product, SavedAddress, VideoItem, CartItem } from '../types';
import { fetchProducts } from '../services/productService';
import { fetchSavedVideos, toggleVideoSave } from '../services/videoService';
import { ProductVideoPlayer } from '../components/common/ProductVideoPlayer';
import { formatPrice } from '../utils/format';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useCart } from '../context/CartContext';
import { useLanguage } from '../context/LanguageContext';
import {
  ORDERS_STORAGE_KEY,
  readLocalOrdersCache,
  syncUserOrderHistory,
  subscribeToUserOrderUpdates,
  requestCustomerCancellation,
  hideCustomerOrder,
} from '../services/orderService';
import {
  addCustomerSavedAddress,
  updateCustomerSavedAddress,
  deleteCustomerSavedAddress,
} from '../services/profileService';
import { OrderTrackingModal } from '../components/orders/OrderTrackingModal';
import { ProductImage } from '../components/common/ProductImage';
import {
  getStatusMeta,
  getAmazonStepIndex,
  formatEstimatedDelivery,
  AMAZON_TRACKING_MILESTONES,
} from '../utils/orderTracking';
import { buildWhatsAppOrderUrl } from '../utils/whatsapp';
import { ENABLE_ORDER_TRACKING } from '../config/commerce';

interface AccountPageProps {
  onNavigate: (
    page: PageView,
    params?: {
      productId?: string;
      category?: string;
      query?: string;
      tab?: string;
      videoId?: string;
      buyNowItem?: CartItem | null;
    }
  ) => void;
  initialTab?: 'profile' | 'orders' | 'wishlist' | 'saved-videos' | 'security';
}

export const AccountPage: React.FC<AccountPageProps> = ({ onNavigate, initialTab }) => {
  const {
    user,
    isAuthenticated,
    isAdmin,
    logout,
    updateProfile,
    resendVerificationEmail,
    resetPassword,
    refreshProfile,
    isSupabaseBackend,
  } = useAuth();
  const { showToast } = useToast();
  const { addToCart, wishlist, toggleWishlist } = useCart();
  const { t } = useLanguage();

  const [activeTab, setActiveTab] = useState<'profile' | 'orders' | 'wishlist' | 'saved-videos' | 'security'>(
    !ENABLE_ORDER_TRACKING && initialTab === 'orders' ? 'profile' : initialTab || 'profile'
  );

  // Saved Videos state (persisted in Supabase public.saved_videos)
  const [savedVideos, setSavedVideos] = useState<VideoItem[]>([]);
  const [isLoadingSavedVideos, setIsLoadingSavedVideos] = useState(false);
  const [savedVideosMigrationPending, setSavedVideosMigrationPending] = useState(false);
  const [removingSavedVideoId, setRemovingSavedVideoId] = useState<string | null>(null);

  const loadSavedVideos = useCallback(async () => {
    if (!isAuthenticated) {
      setSavedVideos([]);
      return;
    }
    setIsLoadingSavedVideos(true);
    try {
      const res = await fetchSavedVideos();
      setSavedVideos(res.videos || []);
      setSavedVideosMigrationPending(Boolean(res.migrationPending));
    } finally {
      setIsLoadingSavedVideos(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    loadSavedVideos();
  }, [loadSavedVideos, user?.id]);

  const handleRemoveSavedVideo = async (videoId: string) => {
    setRemovingSavedVideoId(videoId);
    const res = await toggleVideoSave(videoId);
    setRemovingSavedVideoId(null);
    if (!res.success) {
      showToast(res.error || 'Could not remove saved video.', 'error');
      return;
    }
    setSavedVideos((prev) => prev.filter((v) => v.id !== videoId));
    showToast('Removed from Saved Videos.', 'success');
  };

  useEffect(() => {
    if (initialTab) {
      setActiveTab(!ENABLE_ORDER_TRACKING && initialTab === 'orders' ? 'profile' : initialTab);
    }
  }, [initialTab]);

  // Profile Form state
  const [name, setName] = useState(user?.name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [street, setStreet] = useState(user?.address?.street || '');
  const [city, setCity] = useState(user?.address?.city || '');
  const [state, setState] = useState(user?.address?.state || '');
  const [zipCode, setZipCode] = useState(user?.address?.zipCode || '');
  const [country, setCountry] = useState(user?.address?.country || 'India');
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [catalogProducts, setCatalogProducts] = useState<Product[]>([]);

  useEffect(() => {
    let mounted = true;
    fetchProducts()
      .then((res) => {
        if (mounted) {
          setCatalogProducts(res.products || []);
        }
      })
      .catch(() => {
        if (mounted) setCatalogProducts([]);
      });
    return () => {
      mounted = false;
    };
  }, []);

  // Security Form state
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);

  // Orders state (hydrated immediately from local cache, then synchronized with Supabase)
  const [orders, setOrders] = useState<Order[]>(() => readLocalOrdersCache(user?.id));
  const [isLoadingOrders, setIsLoadingOrders] = useState(true);
  const [isSyncingOrders, setIsSyncingOrders] = useState(false);
  const syncRequestIdRef = useRef(0);
  const [trackingModalOrder, setTrackingModalOrder] = useState<Order | null>(null);
  const [orderFilterTab, setOrderFilterTab] = useState<'all' | 'in_progress' | 'delivered' | 'cancelled'>('all');
  const [copiedOrderId, setCopiedOrderId] = useState<string | null>(null);

  // Cancellation Modal state
  const [cancellingOrder, setCancellingOrder] = useState<Order | null>(null);
  const [cancellationReason, setCancellationReason] = useState<string>('Ordered by mistake');
  const [cancellationDetails, setCustomCancellationNotes] = useState<string>('');
  const [isSubmittingCancel, setIsSubmittingCancel] = useState<boolean>(false);

  // Hide Order Modal state
  const [hidingOrder, setHidingOrder] = useState<Order | null>(null);
  const [isSubmittingHide, setIsSubmittingHide] = useState<boolean>(false);

  // Saved Addresses state
  const [addressModalOpen, setAddressModalOpen] = useState<boolean>(false);
  const [editingAddress, setEditingAddress] = useState<SavedAddress | null>(null);
  const [addressForm, setAddressForm] = useState<Omit<SavedAddress, 'id'>>({
    label: 'Home',
    fullName: '',
    phone: '',
    email: '',
    country: 'India',
    flatHouseNumber: '',
    buildingApartment: '',
    houseBuilding: '',
    streetArea: '',
    landmark: '',
    city: '',
    district: '',
    state: '',
    pinCode: '',
    isDefault: false,
    deliveryInstructions: '',
  });
  const [isSavingAddress, setIsSavingAddress] = useState<boolean>(false);

  const handleCopyOrderId = (idStr: string) => {
    navigator.clipboard.writeText(idStr);
    setCopiedOrderId(idStr);
    setTimeout(() => setCopiedOrderId(null), 2000);
    showToast(`Order ID #${idStr} copied!`, 'info');
  };

  const handleReorderItem = (item: OrderItem) => {
    const matched =
      (item.product && (item.product as any).id ? item.product : null) ||
      catalogProducts.find((p) => p.id === item.product_id || p.name === item.product_name);

    const productToAdd: Product = matched || {
      id: item.product_id || `reorder-${Date.now()}`,
      name: item.product_name || 'Shopcart Product',
      brand: 'Shop Cart',
      category: 'Electronics',
      price: Number(item.unit_price || 0),
      originalPrice: Number(item.unit_price || 0),
      rating: 4.5,
      reviewsCount: 1,
      image: item.product_image || undefined,
      images: item.product_image ? [item.product_image] : undefined,
      shortDescription: item.product_name || 'Shopcart product',
      fullDescription: item.product_name || 'Shopcart product',
      features: [],
      specs: {},
      visualType: 'headphones',
      accentColor: '#0b5c37',
      colors: [{ name: item.selected_color || 'Standard', hex: '#0b5c37' }],
      sizes: item.selected_size ? [item.selected_size] : undefined,
      inStock: true,
      stockCount: 10,
      tags: [],
    };

    addToCart(productToAdd, item.quantity || 1, item.selected_color || undefined, item.selected_size || undefined);
    showToast(`Added ${productToAdd.name} to cart!`, 'success');
  };

  const handleOpenAddAddress = () => {
    setEditingAddress(null);
    setAddressForm({
      label: 'Home',
      fullName: user?.name || '',
      phone: user?.phone || '',
      email: user?.email || '',
      country: 'India',
      flatHouseNumber: '',
      buildingApartment: '',
      houseBuilding: '',
      streetArea: '',
      landmark: '',
      city: user?.address?.city || '',
      district: '',
      state: user?.address?.state || '',
      pinCode: user?.address?.zipCode || '',
      isDefault: (user?.savedAddresses?.length || 0) === 0,
      deliveryInstructions: '',
    });
    setAddressModalOpen(true);
  };

  const handleOpenEditAddress = (addr: SavedAddress) => {
    setEditingAddress(addr);
    const flat = addr.flatHouseNumber || addr.houseBuilding || '';
    const building = addr.buildingApartment || addr.apartment || '';
    setAddressForm({
      label: addr.label || 'Home',
      fullName: addr.fullName || '',
      phone: addr.phone || '',
      email: addr.email || user?.email || '',
      country: addr.country || 'India',
      flatHouseNumber: flat,
      buildingApartment: building,
      houseBuilding: [flat, building].filter(Boolean).join(', '),
      streetArea: addr.streetArea || addr.street || '',
      landmark: addr.landmark || '',
      city: addr.city || '',
      district: addr.district || '',
      state: addr.state || '',
      pinCode: addr.pinCode || addr.postalCode || '',
      isDefault: !!addr.isDefault,
      deliveryInstructions: addr.deliveryInstructions || '',
    });
    setAddressModalOpen(true);
  };

  const handleSaveAddressForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const cleanFlat = (addressForm.flatHouseNumber || '').trim();
    const cleanBuilding = (addressForm.buildingApartment || '').trim();
    const composedHouse = [cleanFlat, cleanBuilding].filter(Boolean).join(', ');
    if (
      !addressForm.fullName.trim() ||
      !addressForm.phone.trim() ||
      !cleanFlat ||
      !addressForm.streetArea.trim() ||
      !addressForm.city.trim() ||
      !/^\d{6}$/.test((addressForm.pinCode || '').trim())
    ) {
      showToast('Please complete all required address fields and enter a 6-digit PIN code.', 'error');
      return;
    }

    const payload: Omit<SavedAddress, 'id'> = {
      ...addressForm,
      flatHouseNumber: cleanFlat,
      buildingApartment: cleanBuilding,
      houseBuilding: composedHouse,
      apartment: cleanBuilding || undefined,
      pinCode: (addressForm.pinCode || '').trim(),
    };

    setIsSavingAddress(true);
    try {
      if (editingAddress) {
        const res = await updateCustomerSavedAddress(user.id, {
          ...payload,
          id: editingAddress.id,
        });
        if (res.success) {
          showToast('Delivery address updated successfully!', 'success');
          await refreshProfile();
          setAddressModalOpen(false);
        } else {
          showToast(res.error || 'Failed to update address', 'error');
        }
      } else {
        const res = await addCustomerSavedAddress(user.id, payload);
        if (res.success) {
          showToast('New delivery address added successfully!', 'success');
          await refreshProfile();
          setAddressModalOpen(false);
        } else {
          showToast(res.error || 'Failed to add address', 'error');
        }
      }
    } catch (err: any) {
      showToast(err.message || 'Error saving address', 'error');
    } finally {
      setIsSavingAddress(false);
    }
  };

  const handleDeleteAddress = async (addressId: string) => {
    if (!user) return;
    if (!confirm('Are you sure you want to delete this saved address?')) return;

    try {
      const res = await deleteCustomerSavedAddress(user.id, addressId);
      if (res.success) {
        showToast('Address deleted successfully', 'info');
        await refreshProfile();
      } else {
        showToast(res.error || 'Failed to delete address', 'error');
      }
    } catch (err: any) {
      showToast(err.message || 'Error deleting address', 'error');
    }
  };

  const handleSetDefaultAddress = async (addr: SavedAddress) => {
    if (!user) return;
    try {
      const res = await updateCustomerSavedAddress(user.id, {
        ...addr,
        isDefault: true,
      });
      if (res.success) {
        showToast(`"${addr.label || 'Address'}" set as default delivery address`, 'success');
        await refreshProfile();
      }
    } catch (err: any) {
      showToast(err.message || 'Failed to set default address', 'error');
    }
  };

  const handleSubmitCancellation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancellingOrder) return;
    const combinedReason = `${cancellationReason}${
      cancellationDetails.trim() ? `: ${cancellationDetails.trim()}` : ''
    }`;

    setIsSubmittingCancel(true);
    try {
      const res = await requestCustomerCancellation(cancellingOrder.id, combinedReason);
      if (res.success) {
        showToast(`Order #${cancellingOrder.order_number} cancelled successfully.`, 'success');
        setOrders((prev) =>
          prev.map((o) =>
            o.id === cancellingOrder.id
              ? {
                  ...o,
                  status: 'cancelled',
                  cancellation_reason: combinedReason,
                  cancelled_at: new Date().toISOString(),
                  cancelled_by: 'customer',
                }
              : o
          )
        );
        setCancellingOrder(null);
        setCustomCancellationNotes('');
        if (user?.id) {
          void syncUserOrderHistory(user.id, { setOrders });
        }
      } else {
        showToast(res.message || 'Unable to cancel order. Please contact support.', 'error');
      }
    } catch (err: any) {
      showToast(err.message || 'Cancellation request failed', 'error');
    } finally {
      setIsSubmittingCancel(false);
    }
  };

  const handleSubmitHideOrder = async () => {
    if (!hidingOrder) return;
    setIsSubmittingHide(true);
    try {
      const res = await hideCustomerOrder(hidingOrder.id);
      if (res.success) {
        showToast(`Order #${hidingOrder.order_number} hidden from your history.`, 'info');
        setOrders((prev) => prev.filter((o) => o.id !== hidingOrder.id));
        setHidingOrder(null);
        if (user?.id) {
          void syncUserOrderHistory(user.id, { setOrders });
        }
      } else {
        showToast(res.message || 'Failed to hide order', 'error');
      }
    } catch (err: any) {
      showToast(err.message || 'Failed to hide order', 'error');
    } finally {
      setIsSubmittingHide(false);
    }
  };

  // Verification email resend
  const [isResending, setIsResending] = useState(false);

  // Sync profile form when user object updates
  useEffect(() => {
    if (user) {
      setName(user.name || '');
      setPhone(user.phone || '');
      setStreet(user.address?.street || '');
      setCity(user.address?.city || '');
      setState(user.address?.state || '');
      setZipCode(user.address?.zipCode || '');
      setCountry(user.address?.country || 'India');
    }
  }, [user]);

  // Synchronize user's Supabase order history with local 'orders' state & persistent storage
  const synchronizeOrders = useCallback(
    async (options?: { showInitialLoader?: boolean }) => {
      const requestId = ++syncRequestIdRef.current;
      if (!isAuthenticated || !user?.id) {
        setOrders([]);
        setIsLoadingOrders(false);
        return;
      }
      if (options?.showInitialLoader) {
        setIsLoadingOrders(true);
      } else {
        setIsSyncingOrders(true);
      }
      try {
        await syncUserOrderHistory(user.id, {
          setOrders: (nextOrders) => {
            if (syncRequestIdRef.current === requestId) {
              setOrders(nextOrders);
            }
          },
        });
      } catch (err) {
        console.warn('Error synchronizing orders from Supabase:', err);
      } finally {
        if (syncRequestIdRef.current === requestId) {
          setIsLoadingOrders(false);
          setIsSyncingOrders(false);
        }
      }
    },
    [isAuthenticated, user?.id]
  );

  // Initial sync on mount/auth change + live listeners (active only when order backend is enabled)
  useEffect(() => {
    if (!ENABLE_ORDER_TRACKING || !isAuthenticated || !user?.id) {
      setOrders([]);
      setIsLoadingOrders(false);
      return;
    }

    // Hydrate immediately from persisted cache for instant UI continuity, then reconcile with Supabase
    const cached = readLocalOrdersCache(user.id);
    if (cached.length > 0) {
      setOrders(cached);
    }
    void synchronizeOrders({ showInitialLoader: cached.length === 0 });

    const handleOrdersUpdated = () => {
      void synchronizeOrders();
    };
    const handleStorageChange = (event: StorageEvent) => {
      if (event.key === ORDERS_STORAGE_KEY) {
        void synchronizeOrders();
      }
    };

    window.addEventListener('shopcart-orders-updated', handleOrdersUpdated);
    window.addEventListener('storage', handleStorageChange);
    const unsubscribeRealtime = subscribeToUserOrderUpdates(user.id, () => {
      void synchronizeOrders();
    });

    return () => {
      window.removeEventListener('shopcart-orders-updated', handleOrdersUpdated);
      window.removeEventListener('storage', handleStorageChange);
      unsubscribeRealtime();
    };
  }, [isAuthenticated, user?.id, synchronizeOrders]);

  if (!isAuthenticated || !user) {
    return (
      <div className="min-h-[70vh] bg-slate-50 flex items-center justify-center px-2.5 sm:px-4 py-8 sm:py-16 w-full max-w-full overflow-x-hidden">
        <div className="w-full sm:max-w-md bg-white rounded-2xl sm:rounded-3xl p-5 sm:p-8 border border-slate-200 shadow-2xl text-center space-y-5">
          <div className="w-16 h-16 bg-emerald-50 border border-emerald-200 text-[#0b5c37] rounded-2xl flex items-center justify-center mx-auto">
            <Lock className="w-8 h-8" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-slate-900">Protected Customer Portal</h2>
            <p className="text-xs text-slate-600 mt-1">
              Please sign in to view your orders, shipping details, and account settings.
            </p>
          </div>
          <div className="flex gap-3">
            <button
              onClick={() => onNavigate('login')}
              className="flex-1 py-2.5 bg-[#0b5c37] hover:bg-[#08482b] text-white font-bold text-xs rounded-xl transition-all shadow-md cursor-pointer"
            >
              Sign In
            </button>
            <button
              onClick={() => onNavigate('register')}
              className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 font-bold text-xs rounded-xl transition-all cursor-pointer"
            >
              Register
            </button>
          </div>
        </div>
      </div>
    );
  }

  const handleProfileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingProfile(true);

    try {
      const res = await updateProfile({
        name: name.trim(),
        phone: phone.trim(),
        address: {
          street: street.trim(),
          city: city.trim(),
          state: state.trim(),
          zipCode: zipCode.trim(),
          country: country.trim(),
        },
      });

      if (res.success) {
        showToast('Profile updated successfully!', 'success');
      } else {
        showToast(res.message || 'Failed to update profile', 'error');
      }
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 6) {
      showToast('Password must be at least 6 characters long', 'error');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      showToast('New passwords do not match', 'error');
      return;
    }

    setIsUpdatingPassword(true);
    try {
      const res = await resetPassword(newPassword);
      if (res.success) {
        showToast('Password updated securely!', 'success');
        setNewPassword('');
        setConfirmNewPassword('');
      } else {
        showToast(res.message || 'Failed to update password', 'error');
      }
    } finally {
      setIsUpdatingPassword(false);
    }
  };

  const handleResendEmail = async () => {
    setIsResending(true);
    try {
      const res = await resendVerificationEmail(user.email);
      if (res.success) {
        showToast('Verification email resent! Check your inbox.', 'success');
      } else {
        showToast(res.message || 'Failed to resend email', 'error');
      }
    } finally {
      setIsResending(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 w-full max-w-full overflow-x-hidden">
      <div className="max-w-6xl mx-auto px-2.5 sm:px-6 lg:px-8 py-4 sm:py-10 space-y-5 sm:space-y-8 w-full">
      {/* 1. Header Profile Banner */}
      <div className="bg-white border border-slate-200 rounded-2xl sm:rounded-3xl p-4 sm:p-8 text-slate-900 shadow-xl relative overflow-hidden">
        <div className="absolute right-0 top-0 bottom-0 w-1/3 bg-gradient-to-l from-emerald-50 to-transparent pointer-events-none" />

        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6 relative z-10">
          <div className="flex items-center gap-4">
            {user.avatar && /^https?:\/\//i.test(user.avatar) ? (
              <img
                src={user.avatar}
                alt={user.name}
                referrerPolicy="no-referrer"
                className="w-16 h-16 rounded-2xl object-cover border border-slate-200 bg-slate-50 shrink-0"
              />
            ) : (
              <div className="w-16 h-16 rounded-2xl bg-slate-100 border border-slate-200 text-slate-900 font-extrabold text-2xl flex items-center justify-center shrink-0">
                {user.avatar || user.name.substring(0, 2).toUpperCase()}
              </div>
            )}
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">{user.name}</h1>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-emerald-50 text-[#0b5c37] border border-emerald-200">
                  {user.role === 'admin' ? 'Administrator' : 'VIP Member'}
                </span>
                {user.emailConfirmed ? (
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold text-[#0b5c37] bg-emerald-50 border border-emerald-200 flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" />
                    <span>Verified</span>
                  </span>
                ) : (
                  <button
                    onClick={handleResendEmail}
                    disabled={isResending}
                    className="px-2.5 py-0.5 rounded-full text-[10px] font-bold text-amber-800 bg-amber-50 border border-amber-200 flex items-center gap-1 hover:bg-amber-100 transition-colors cursor-pointer"
                    title="Click to resend verification email"
                  >
                    <AlertCircle className="w-3 h-3" />
                    <span>{isResending ? 'Resending...' : 'Unverified · Verify Now'}</span>
                  </button>
                )}
              </div>
              <p className="text-xs text-slate-600 mt-1 flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5 text-slate-500" />
                <span>{user.email}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <button
              onClick={() => onNavigate('shop')}
              className="px-4 py-2 bg-[#0b5c37] hover:bg-[#08482b] text-white text-xs font-bold rounded-xl transition-all shadow-md flex items-center gap-1.5 cursor-pointer"
            >
              <ShoppingBag className="w-4 h-4" />
              <span>Shop More</span>
            </button>
            <button
              onClick={async () => {
                await logout();
                showToast('Signed out of Shop Cart', 'info');
                onNavigate('home');
              }}
              className="px-3 py-2 bg-slate-100 hover:bg-rose-50 text-slate-700 hover:text-rose-700 text-xs font-semibold rounded-xl transition-all border border-slate-200 hover:border-rose-300 flex items-center gap-1.5 cursor-pointer"
              title="Sign Out"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>
      </div>

      {/* 2. Navigation Tabs */}
      <div className="flex border-b border-slate-200 gap-2 sm:gap-6 overflow-x-auto pb-px">
        <button
          onClick={() => setActiveTab('profile')}
          className={`pb-3 px-2 text-xs font-bold border-b-2 transition-all flex items-center gap-2 cursor-pointer shrink-0 ${
            activeTab === 'profile'
              ? 'border-[#0b5c37] text-[#0b5c37]'
              : 'border-transparent text-slate-600 hover:text-slate-900'
          }`}
        >
          <UserIcon className="w-4 h-4" />
          <span>{t.account.profileTab}</span>
        </button>

        {ENABLE_ORDER_TRACKING && (
          <button
            onClick={() => setActiveTab('orders')}
            className={`pb-3 px-2 text-xs font-bold border-b-2 transition-all flex items-center gap-2 cursor-pointer shrink-0 ${
              activeTab === 'orders'
                ? 'border-[#0b5c37] text-[#0b5c37]'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <Package className="w-4 h-4" />
            <span>{t.account.ordersTab} ({orders.length})</span>
          </button>
        )}

        <button
          onClick={() => setActiveTab('wishlist')}
          className={`pb-3 px-2 text-xs font-bold border-b-2 transition-all flex items-center gap-2 cursor-pointer shrink-0 ${
            activeTab === 'wishlist'
              ? 'border-[#0b5c37] text-[#0b5c37]'
              : 'border-transparent text-slate-600 hover:text-slate-900'
          }`}
        >
          <Heart className="w-4 h-4 text-rose-600" />
          <span>{t.account.wishlistTab} ({wishlist.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('saved-videos')}
          className={`pb-3 px-2 text-xs font-bold border-b-2 transition-all flex items-center gap-2 cursor-pointer shrink-0 ${
            activeTab === 'saved-videos'
              ? 'border-[#0b5c37] text-[#0b5c37]'
              : 'border-transparent text-slate-600 hover:text-slate-900'
          }`}
        >
          <Bookmark className="w-4 h-4 text-[#0b5c37]" />
          <span>Saved Videos ({savedVideos.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('security')}
          className={`pb-3 px-2 text-xs font-bold border-b-2 transition-all flex items-center gap-2 cursor-pointer shrink-0 ${
            activeTab === 'security'
              ? 'border-[#0b5c37] text-[#0b5c37]'
              : 'border-transparent text-slate-600 hover:text-slate-900'
          }`}
        >
          <Lock className="w-4 h-4" />
          <span>{t.account.securityTab}</span>
        </button>
      </div>

      {/* 3. Tab Contents */}

      {/* TAB 1: Profile & Shipping */}
      {activeTab === 'profile' && (
        <div className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-8 border border-slate-200 shadow-sm space-y-5 sm:space-y-6">
          <div>
            <h2 className="text-base font-bold text-slate-900">Personal Information &amp; Default Shipping</h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Updates made here are saved automatically to your Shopcart account.
            </p>
          </div>

          <form onSubmit={handleProfileSubmit} className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Full Name
                </label>
                <div className="relative">
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full py-2.5 pl-9 pr-3 text-xs bg-slate-50 text-slate-900 placeholder:text-slate-400 border border-slate-200 rounded-xl focus:outline-none focus:border-[#0b5c37] focus:ring-1 focus:ring-[#0b5c37]/30"
                  />
                  <UserIcon className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Email Address (Auth ID)
                </label>
                <div className="relative">
                  <input
                    type="email"
                    disabled
                    value={user.email}
                    className="w-full py-2.5 pl-9 pr-3 text-xs bg-slate-50 text-slate-500 border border-slate-200 rounded-xl cursor-not-allowed"
                  />
                  <Mail className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Phone Number
                </label>
                <div className="relative">
                  <input
                    type="tel"
                    placeholder="+91 98765 43210"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full py-2.5 pl-9 pr-3 text-xs bg-slate-50 text-slate-900 placeholder:text-slate-400 border border-slate-200 rounded-xl focus:outline-none focus:border-[#0b5c37] focus:ring-1 focus:ring-[#0b5c37]/30"
                  />
                  <Phone className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Country / Region
                </label>
                <input
                  type="text"
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  className="w-full py-2.5 px-3 text-xs bg-slate-50 text-slate-900 placeholder:text-slate-400 border border-slate-200 rounded-xl focus:outline-none focus:border-[#0b5c37] focus:ring-1 focus:ring-[#0b5c37]/30"
                />
              </div>
            </div>

            <div className="pt-2 border-t border-slate-200">
              <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-3">
                Default Shipping Address
              </h3>
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">
                    Street Address
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      placeholder="e.g. 42 Indiranagar 100 Feet Road"
                      value={street}
                      onChange={(e) => setStreet(e.target.value)}
                      className="w-full py-2.5 pl-9 pr-3 text-xs bg-slate-50 text-slate-900 placeholder:text-slate-400 border border-slate-200 rounded-xl focus:outline-none focus:border-[#0b5c37] focus:ring-1 focus:ring-[#0b5c37]/30"
                    />
                    <MapPin className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1.5">
                      City
                    </label>
                    <input
                      type="text"
                      placeholder="Bengaluru"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="w-full py-2.5 px-3 text-xs bg-slate-50 text-slate-900 placeholder:text-slate-400 border border-slate-200 rounded-xl focus:outline-none focus:border-[#0b5c37] focus:ring-1 focus:ring-[#0b5c37]/30"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1.5">
                      State / Province
                    </label>
                    <input
                      type="text"
                      placeholder="Karnataka"
                      value={state}
                      onChange={(e) => setState(e.target.value)}
                      className="w-full py-2.5 px-3 text-xs bg-slate-50 text-slate-900 placeholder:text-slate-400 border border-slate-200 rounded-xl focus:outline-none focus:border-[#0b5c37] focus:ring-1 focus:ring-[#0b5c37]/30"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1.5">
                      PIN / Postal Code
                    </label>
                    <input
                      type="text"
                      placeholder="560038"
                      value={zipCode}
                      onChange={(e) => setZipCode(e.target.value)}
                      className="w-full py-2.5 px-3 text-xs bg-slate-50 text-slate-900 placeholder:text-slate-400 border border-slate-200 rounded-xl focus:outline-none focus:border-[#0b5c37] focus:ring-1 focus:ring-[#0b5c37]/30"
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="flex justify-end pt-4 border-t border-slate-200">
              <button
                type="submit"
                disabled={isSavingProfile}
                className="px-6 py-2.5 bg-[#0b5c37] hover:bg-[#08482b] text-white font-bold text-xs rounded-xl transition-all shadow-md flex items-center gap-2 cursor-pointer"
              >
                {isSavingProfile ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Saving to Database...</span>
                  </>
                ) : (
                  <>
                    <Save className="w-4 h-4" />
                    <span>Save Profile Changes</span>
                  </>
                )}
              </button>
            </div>
          </form>

          {/* Saved Delivery Addresses Section */}
          <div className="pt-8 border-t border-slate-200 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-[#0b5c37]" />
                  <span>Saved Delivery Addresses</span>
                </h3>
                <p className="text-xs text-slate-600">
                  Manage multiple shipping destinations for fast checkout on web &amp; mobile.
                </p>
              </div>
              <button
                type="button"
                onClick={handleOpenAddAddress}
                className="px-4 py-2 bg-[#0b5c37] hover:bg-[#08482b] text-white text-xs font-bold rounded-xl transition-all shadow-md flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add New Address</span>
              </button>
            </div>

            {(!user?.savedAddresses || user.savedAddresses.length === 0) ? (
              <div className="p-6 bg-slate-50 rounded-2xl border border-dashed border-slate-200 text-center space-y-2">
                <MapPin className="w-8 h-8 text-slate-500 mx-auto" />
                <p className="text-xs font-semibold text-slate-900">No saved delivery addresses</p>
                <p className="text-[11px] text-slate-600 max-w-sm mx-auto">
                  Add your home, office, or family delivery addresses so you won't need to re-type them during checkout.
                </p>
                <button
                  type="button"
                  onClick={handleOpenAddAddress}
                  className="mt-2 text-xs font-bold text-[#0b5c37] hover:text-[#08482b] hover:underline cursor-pointer"
                >
                  + Add your first address
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {user.savedAddresses.map((addr) => (
                  <div
                    key={addr.id}
                    className={`p-4 rounded-2xl border transition-all flex flex-col justify-between ${
                      addr.isDefault
                        ? 'bg-emerald-50 border-emerald-300 ring-1 ring-[#0b5c37]/20'
                        : 'bg-slate-50 border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-900 text-xs flex items-center gap-1.5">
                          {addr.label?.toLowerCase() === 'work' ? (
                            <Briefcase className="w-3.5 h-3.5 text-slate-600" />
                          ) : (
                            <Home className="w-3.5 h-3.5 text-[#0b5c37]" />
                          )}
                          <span>{addr.label || 'Home'}</span>
                          {addr.isDefault && (
                            <span className="text-[10px] bg-emerald-50 text-[#0b5c37] border border-emerald-200 font-bold px-2 py-0.5 rounded-full">
                              Default
                            </span>
                          )}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleOpenEditAddress(addr)}
                            className="p-1.5 text-slate-500 hover:text-[#0b5c37] transition-colors rounded-lg hover:bg-slate-100 cursor-pointer"
                            title="Edit Address"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteAddress(addr.id)}
                            className="p-1.5 text-slate-500 hover:text-rose-600 transition-colors rounded-lg hover:bg-slate-100 cursor-pointer"
                            title="Delete Address"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="text-xs space-y-0.5">
                        <p className="font-bold text-slate-900">{addr.fullName || user.name}</p>
                        <p className="text-slate-600">
                          {[addr.flatHouseNumber, addr.buildingApartment].filter(Boolean).join(', ') || addr.houseBuilding
                            ? `${[addr.flatHouseNumber, addr.buildingApartment].filter(Boolean).join(', ') || addr.houseBuilding}, `
                            : ''}
                          {addr.streetArea || ''}
                        </p>
                        {addr.landmark && (
                          <p className="text-slate-500 text-[11px]">Landmark: {addr.landmark}</p>
                        )}
                        <p className="text-slate-600">
                          {addr.city}
                          {addr.district ? `, ${addr.district}` : ''}, {addr.state} -{' '}
                          <span className="font-mono font-semibold text-slate-900">{addr.pinCode}</span>
                        </p>
                        <p className="text-slate-500 text-[11px]">{addr.country || 'India'}</p>
                        <p className="text-slate-700 font-mono text-[11px] pt-1">
                          Phone: {addr.phone || user.phone}
                        </p>
                      </div>
                    </div>

                    {!addr.isDefault && (
                      <div className="pt-3 mt-3 border-t border-slate-200">
                        <button
                          type="button"
                          onClick={() => handleSetDefaultAddress(addr)}
                          className="text-[11px] font-bold text-[#0b5c37] hover:text-[#08482b] hover:underline cursor-pointer"
                        >
                          Set as Default Address
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: Orders (Enabled only when order backend is active) */}
      {ENABLE_ORDER_TRACKING && activeTab === 'orders' && (
        <div className="space-y-6">
          {/* Header & Filter Controls */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold text-slate-900">Your Orders &amp; Package Tracking</h2>
              <p className="text-xs text-slate-600">
                Live order status, real-time shipment updates, and fast re-ordering.
              </p>
            </div>

            {/* Filter Tabs & Manual Sync */}
            <div className="flex items-center gap-2 overflow-x-auto">
              <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 p-1 rounded-xl text-xs overflow-x-auto">
                {[
                  { id: 'all', label: `All (${orders.length})` },
                  {
                    id: 'in_progress',
                    label: `In Progress (${orders.filter((o) => ['order_placed', 'confirmed', 'processing', 'shipped', 'out_for_delivery'].includes(o.status)).length})`,
                  },
                  {
                    id: 'delivered',
                    label: `Delivered (${orders.filter((o) => o.status === 'delivered').length})`,
                  },
                  {
                    id: 'cancelled',
                    label: `Cancelled (${orders.filter((o) => o.status === 'cancelled' || o.status === 'refunded').length})`,
                  },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    onClick={() => setOrderFilterTab(tab.id as any)}
                    className={`px-3 py-1.5 font-bold rounded-lg transition-all cursor-pointer whitespace-nowrap text-xs ${
                      orderFilterTab === tab.id
                        ? 'bg-slate-100 text-slate-900 border border-slate-300'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => void synchronizeOrders()}
                disabled={isLoadingOrders || isSyncingOrders}
                className="p-2 bg-white border border-slate-200 hover:border-[#0b5c37] text-slate-600 hover:text-[#0b5c37] rounded-xl transition-colors disabled:opacity-50 cursor-pointer shrink-0"
                title="Refresh order history"
                aria-label="Refresh order history"
              >
                <RefreshCw className={`w-4 h-4 ${isSyncingOrders ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {isLoadingOrders ? (
            <div className="bg-white rounded-2xl sm:rounded-3xl p-6 sm:p-12 border border-slate-200 text-center space-y-3">
              <RefreshCw className="w-6 h-6 animate-spin text-[#0b5c37] mx-auto" />
              <p className="text-xs text-slate-600 font-medium">Loading your order history...</p>
            </div>
          ) : orders.length === 0 ? (
            <div className="bg-white rounded-2xl sm:rounded-3xl p-6 sm:p-12 border border-slate-200 text-center space-y-4">
              <div className="w-16 h-16 bg-slate-50 border border-slate-200 rounded-2xl flex items-center justify-center text-slate-500 mx-auto">
                <Package className="w-8 h-8" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">No Orders Placed Yet</h3>
                <p className="text-xs text-slate-600 max-w-sm mx-auto mt-1">
                  When you check out and complete a purchase, your verified order records will automatically appear here.
                </p>
              </div>
              <button
                onClick={() => onNavigate('shop')}
                className="px-5 py-2.5 bg-[#0b5c37] hover:bg-[#08482b] text-white text-xs font-bold rounded-xl transition-colors shadow-md cursor-pointer"
              >
                Start Shopping Now
              </button>
            </div>
          ) : (
            <div className="space-y-4 sm:space-y-6">
              {orders
                .filter((ord) => {
                  if (orderFilterTab === 'in_progress') {
                    return ['order_placed', 'confirmed', 'processing', 'shipped', 'out_for_delivery'].includes(ord.status);
                  }
                  if (orderFilterTab === 'delivered') return ord.status === 'delivered';
                  if (orderFilterTab === 'cancelled') return ord.status === 'cancelled' || ord.status === 'refunded';
                  return true;
                })
                .map((ord) => {
                  const items = ord.order_items || [];
                  const orderDate = new Date(ord.created_at).toLocaleDateString('en-US', {
                    month: 'short',
                    day: 'numeric',
                    year: 'numeric',
                  });
                  const total = ord.total_amount || 0;
                  const statusMeta = getStatusMeta(ord.status);
                  const isDelivered = ord.status === 'delivered';
                  const isCancelled = ord.status === 'cancelled';
                  const isRefunded = ord.status === 'refunded';
                  const stepIndex = getAmazonStepIndex(ord.status);
                  const deliveryInfo = formatEstimatedDelivery(
                    ord.estimated_delivery_date,
                    ord.created_at,
                    isDelivered
                  );

                  return (
                    <div
                      key={ord.id || ord.order_number}
                      className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden transition-all hover:border-slate-300"
                    >
                      {/* 1. Order Header Ribbon */}
                      <div className="bg-slate-50 px-3.5 sm:px-6 py-3 sm:py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 sm:gap-4 text-xs">
                        <div className="flex flex-wrap items-center gap-3.5 sm:gap-6 text-slate-600">
                          <div>
                            <span className="block uppercase text-[10px] font-mono text-slate-500">Order Placed</span>
                            <span className="font-semibold text-slate-900">{orderDate}</span>
                          </div>

                          <div>
                            <span className="block uppercase text-[10px] font-mono text-slate-500">Total</span>
                            <span className="font-extrabold text-slate-900 tabular-nums">{formatPrice(Number(total))}</span>
                          </div>

                          <div>
                            <span className="block uppercase text-[10px] font-mono text-slate-500">Ship To</span>
                            <span className="font-semibold text-slate-700 underline decoration-dotted cursor-help" title={`${ord.shipping_address?.street}, ${ord.shipping_address?.city}, ${ord.shipping_address?.state}`}>
                              {ord.shipping_address?.fullName || user.name}
                            </span>
                          </div>
                        </div>

                        {/* Order ID & Payment info */}
                        <div className="flex items-center gap-3">
                          <div className="text-right">
                            <span className="block uppercase text-[10px] font-mono text-slate-500">Order #</span>
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono font-bold text-slate-900">#{ord.order_number}</span>
                              <button
                                type="button"
                                onClick={() => handleCopyOrderId(ord.order_number)}
                                className="p-0.5 text-slate-500 hover:text-slate-900 transition-colors cursor-pointer"
                                title="Copy Order ID"
                              >
                                {copiedOrderId === ord.order_number ? (
                                  <Check className="w-3.5 h-3.5 text-[#0b5c37]" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>
                          </div>

                          {/* Payment status badge */}
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider shrink-0 ${
                              ord.paymentStatus === 'verified'
                                ? 'bg-emerald-50 text-[#0b5c37] border border-emerald-200'
                                : ord.paymentStatus === 'rejected'
                                ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                : 'bg-amber-50 text-amber-800 border border-amber-200'
                            }`}
                          >
                            {(() => {
                              const pm = (ord.paymentMethod || '').toLowerCase();
                              const isWhatsapp = pm.includes('whatsapp') || (!pm && !ord.transactionReference);
                              const pmLabel = isWhatsapp
                                ? 'WhatsApp Order'
                                : pm.includes('phonepe')
                                ? 'PhonePe'
                                : pm.includes('paytm')
                                ? 'Paytm'
                                : pm.includes('bhim')
                                ? 'BHIM UPI'
                                : pm.includes('gpay') || pm.includes('google')
                                ? 'Google Pay'
                                : 'UPI';
                              const statusLabel =
                                ord.paymentStatus === 'verified'
                                  ? 'Paid & Verified'
                                  : ord.paymentStatus === 'rejected'
                                  ? 'Rejected'
                                  : isWhatsapp
                                  ? 'Pending Confirmation'
                                  : 'Waiting for Verification';
                              return `${pmLabel}: ${statusLabel}`;
                            })()}
                          </span>
                        </div>
                      </div>

                      {/* 2. Order Body */}
                      <div className="p-3.5 sm:p-6 space-y-4 sm:space-y-6">
                        {/* Delivery Status & Primary Action Row */}
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                          <div>
                            <div className="flex items-center gap-2">
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                                  isDelivered
                                    ? 'bg-emerald-50 text-[#0b5c37] border border-emerald-200'
                                    : isCancelled || isRefunded
                                    ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                    : 'bg-emerald-50 text-[#0b5c37] border border-emerald-200'
                                }`}
                              >
                                {statusMeta.label}
                              </span>

                              {ord.carrier && (
                                <span className="text-[11px] text-slate-500">
                                  via {ord.carrier}
                                </span>
                              )}
                            </div>

                            <h3 className="text-lg font-bold text-slate-900 mt-1 flex items-center gap-2">
                              <Truck className="w-5 h-5 text-[#0b5c37]" />
                              <span>{isCancelled ? 'Order Cancelled' : isRefunded ? 'Payment Refunded' : deliveryInfo.headline}</span>
                            </h3>
                            <p className="text-xs text-slate-600 mt-0.5">
                              {isCancelled || isRefunded ? statusMeta.description : deliveryInfo.subtext}
                            </p>

                            {/* Cancellation Details Banner */}
                            {isCancelled && (
                              <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 mt-2.5 flex items-start gap-2.5 text-left">
                                <AlertCircle className="w-4 h-4 text-rose-600 mt-0.5 shrink-0" />
                                <div className="text-xs space-y-0.5">
                                  <span className="font-bold text-slate-900 block">Cancellation Reason:</span>
                                  <p className="text-rose-800">{ord.cancellation_reason || 'Cancelled at customer request'}</p>
                                  {ord.cancelled_at && (
                                    <span className="text-[10px] text-rose-700 font-mono block">
                                      {new Date(ord.cancelled_at).toLocaleString()}
                                    </span>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>

                          <div className="flex items-center gap-2 shrink-0 flex-wrap">
                            {/* WhatsApp Order confirmation link for pending WhatsApp orders */}
                            {(() => {
                              const pm = (ord.paymentMethod || '').toLowerCase();
                              const isWhatsapp = pm.includes('whatsapp') || (!pm && !ord.transactionReference);
                              if (!isWhatsapp || ord.paymentStatus === 'verified' || isCancelled || isRefunded) {
                                return null;
                              }
                              const ship = ord.shipping_address;
                              const houseBuilding =
                                [ship?.flatHouseNumber, ship?.buildingApartment].filter(Boolean).join(', ') ||
                                ship?.houseBuilding ||
                                ship?.apartment ||
                                ship?.street ||
                                'N/A';
                              const waUrl = buildWhatsAppOrderUrl({
                                orderNumber: ord.order_number,
                                items: (ord.order_items || []).map((it) => ({
                                  name: it.product_name,
                                  quantity: Number(it.quantity || 1),
                                  unitPrice: Number(it.unit_price || 0),
                                  selectedColor: it.selected_color,
                                  selectedSize: it.selected_size,
                                })),
                                subtotal: Number(ord.subtotal || ord.total_amount || 0),
                                deliveryCharge: Number(ord.shipping_fee || 0),
                                taxAmount: Number(ord.tax_amount || 0),
                                discountAmount: Number(ord.discount_amount || 0),
                                grandTotal: Number(ord.total_amount || 0),
                                customerName: ship?.fullName || ord.customer_name || user.name || 'Customer',
                                customerEmail: ship?.email || ord.guest_email || user.email || '',
                                customerPhone: ship?.phone || ord.customer_phone || user.phone || '',
                                houseBuilding,
                                street: ship?.streetArea || ship?.street || 'N/A',
                                landmark: ship?.landmark || '',
                                city: ship?.city || 'N/A',
                                district: ship?.district || ship?.city || 'N/A',
                                state: ship?.state || 'N/A',
                                pinCode: ship?.pinCode || ship?.postalCode || 'N/A',
                              });
                              return (
                                <a
                                  href={waUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="px-3.5 py-2 bg-emerald-50 hover:bg-emerald-100 text-[#0b5c37] border border-emerald-200 font-bold text-xs rounded-xl transition-colors flex items-center gap-1.5"
                                >
                                  <MessageCircle className="w-3.5 h-3.5" />
                                  <span>WhatsApp Order</span>
                                </a>
                              );
                            })()}

                            {/* Eligible Customer Cancellation Button */}
                            {['order_placed', 'pending', 'confirmed', 'processing'].includes(ord.status?.toLowerCase()) && (
                              <button
                                type="button"
                                onClick={() => setCancellingOrder(ord)}
                                className="px-3.5 py-2 bg-rose-50 border border-rose-200 hover:bg-rose-100 text-rose-700 font-bold text-xs rounded-xl transition-colors cursor-pointer flex items-center gap-1.5"
                              >
                                <Ban className="w-3.5 h-3.5" />
                                <span>Cancel Order</span>
                              </button>
                            )}

                            {/* Soft-Hide Cancelled Order from View */}
                            {(isCancelled || isRefunded) && (
                              <button
                                type="button"
                                onClick={() => setHidingOrder(ord)}
                                className="px-3 py-2 bg-slate-50 border border-slate-200 hover:bg-slate-100 text-slate-600 hover:text-slate-900 font-semibold text-xs rounded-xl transition-colors cursor-pointer flex items-center gap-1.5"
                                title="Hide from your order history"
                              >
                                <EyeOff className="w-3.5 h-3.5 text-slate-500" />
                                <span>Hide Order</span>
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => setTrackingModalOrder(ord)}
                              className="px-4 py-2 bg-[#0b5c37] hover:bg-[#08482b] text-white font-bold text-xs rounded-xl shadow-md transition-all flex items-center gap-1.5 cursor-pointer"
                            >
                              <Truck className="w-3.5 h-3.5" />
                              <span>Track Package</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => setTrackingModalOrder(ord)}
                              className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 font-semibold text-xs rounded-xl transition-colors cursor-pointer"
                            >
                              View Details
                            </button>
                          </div>
                        </div>

                        {/* Mini 5-Stage Timeline Bar */}
                        {!isCancelled && !isRefunded && (
                          <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                            <div className="relative pt-1 pb-1">
                              {/* Background Bar */}
                              <div className="absolute top-3.5 left-3 right-3 h-1 bg-slate-200 -translate-y-1/2 z-0" />

                              {/* Active Colored Fill Line */}
                              <div
                                className="absolute top-3.5 left-3 h-1 bg-gradient-to-r from-[#0b5c37] to-[#0b5c37] -translate-y-1/2 z-0 transition-all duration-300"
                                style={{
                                  width: `${Math.min(100, Math.max(0, (stepIndex / (AMAZON_TRACKING_MILESTONES.length - 1)) * 94))}%`,
                                }}
                              />

                              {/* Milestone Nodes */}
                              <div className="relative z-10 flex justify-between">
                                {AMAZON_TRACKING_MILESTONES.map((step, idx) => {
                                  const isDone = stepIndex > idx;
                                  const isCurrent = stepIndex === idx;

                                  return (
                                    <div key={step.key} className="flex flex-col items-center text-center">
                                      <div
                                        className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold ${
                                          isDone
                                            ? 'bg-[#0b5c37] text-white'
                                            : isCurrent
                                            ? 'bg-[#0b5c37] text-white ring-2 ring-[#0b5c37]/30'
                                            : 'bg-white text-slate-500 border border-slate-200'
                                        }`}
                                      >
                                        {isDone ? <Check className="w-3 h-3 stroke-[3]" /> : idx + 1}
                                      </div>
                                      <span
                                        className={`text-[10px] font-semibold mt-1 hidden sm:block ${
                                          isCurrent
                                            ? 'text-[#0b5c37] font-bold'
                                            : isDone
                                            ? 'text-slate-900'
                                            : 'text-slate-500'
                                        }`}
                                      >
                                        {step.label}
                                      </span>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          </div>
                        )}

                        {/* Ordered Items List */}
                        <div className="divide-y divide-slate-200 border-t border-slate-200 pt-3">
                          {items.map((it: any, idx: number) => {
                            const matchedProd =
                              (it.product && (it.product as any).id ? it.product : null) ||
                              catalogProducts.find((p) => p.id === it.product_id || p.name === it.product_name);
                            const validImage =
                              it.product_image && it.product_image !== '/placeholder-product.png'
                                ? it.product_image
                                : undefined;
                            const thumbProd = matchedProd || (validImage
                              ? ({
                                  id: it.product_id || `item-${idx}`,
                                  name: it.product_name || 'Shopcart Product',
                                  brand: 'Shop Cart',
                                  category: 'Electronics',
                                  price: Number(it.unit_price || 0),
                                  originalPrice: Number(it.unit_price || 0),
                                  rating: 4.5,
                                  reviewsCount: 0,
                                  image: validImage,
                                  images: [validImage],
                                  shortDescription: '',
                                  fullDescription: '',
                                  features: [],
                                  specs: {},
                                  visualType: 'headphones',
                                  accentColor: '#0b5c37',
                                  colors: [],
                                  inStock: true,
                                  stockCount: 1,
                                  tags: [],
                                } as Product)
                              : null);
                            return (
                              <div key={idx} className="py-3 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
                                <div className="flex items-center gap-3">
                                  <div className="w-12 h-12 rounded-xl bg-slate-50 border border-slate-200 overflow-hidden flex items-center justify-center shrink-0">
                                    {thumbProd ? (
                                      <ProductImage
                                        product={thumbProd}
                                        size="sm"
                                        showBadge={false}
                                        className="w-full h-full object-cover"
                                      />
                                    ) : (
                                      <span className="font-mono font-bold text-xs text-slate-500">
                                        {(it.product_name || 'Item').substring(0, 2).toUpperCase()}
                                      </span>
                                    )}
                                  </div>

                                <div>
                                  <h4 className="font-bold text-slate-900">{it.product_name}</h4>
                                  <div className="text-[11px] text-slate-500 mt-0.5">
                                    Qty: {it.quantity} {it.selected_color ? `· Color: ${it.selected_color}` : ''}
                                  </div>
                                </div>
                              </div>

                              <div className="flex items-center gap-4 w-full sm:w-auto justify-between sm:justify-end">
                                <span className="font-bold text-slate-900 tabular-nums">
                                  {formatPrice(Number(it.total_price || it.unit_price * it.quantity || 0))}
                                </span>

                                <button
                                  type="button"
                                  onClick={() => handleReorderItem(it)}
                                  className="px-3 py-1 bg-emerald-50 hover:bg-emerald-100 text-[#0b5c37] font-bold text-xs rounded-lg border border-emerald-200 transition-colors flex items-center gap-1.5 cursor-pointer"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  <span>Buy Again</span>
                                </button>
                              </div>
                            </div>
                          );
                        })}
                        </div>
                      </div>
                    </div>
                  );
                })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: Customer Wishlist */}
      {activeTab === 'wishlist' && (
        <div className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-8 border border-slate-200 shadow-sm space-y-5 sm:space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
            <div>
              <div className="flex items-center gap-2">
                <Heart className="w-5 h-5 text-rose-600 fill-rose-400" />
                <h2 className="text-base font-bold text-slate-900">Your Private Wishlist</h2>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-rose-50 text-rose-700 border border-rose-200">
                  {wishlist.length} item{wishlist.length === 1 ? '' : 's'}
                </span>
              </div>
              <p className="text-xs text-slate-600 mt-1">
                Products saved to your private wishlist are automatically synced across your devices.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-emerald-50 text-[#0b5c37] border border-emerald-200 rounded-full text-xs font-semibold">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Saved to Account</span>
              </span>
            </div>
          </div>

          {wishlist.length === 0 ? (
            <div className="text-center py-16 space-y-4 max-w-md mx-auto">
              <div className="w-16 h-16 bg-rose-50 border border-rose-200 text-rose-600 rounded-full flex items-center justify-center mx-auto">
                <Heart className="w-8 h-8" />
              </div>
              <h3 className="text-base font-bold text-slate-900">Your Wishlist is Empty</h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                Save products you love while shopping so you can easily compare, track prices, or purchase them later. Click the "Add to Wishlist" button on any product page.
              </p>
              <button
                onClick={() => onNavigate('shop')}
                className="px-6 py-2.5 bg-[#0b5c37] hover:bg-[#08482b] text-white text-xs font-bold rounded-xl transition-all shadow-md cursor-pointer inline-flex items-center gap-2"
              >
                <ShoppingBag className="w-4 h-4" />
                <span>Explore Products</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {wishlist.map((productId) => {
                const prod = catalogProducts.find((p) => p.id === productId);
                if (!prod) return null;
                return (
                  <div
                    key={prod.id}
                    className="p-4 rounded-2xl border border-slate-200 hover:border-slate-300 transition-all bg-slate-50 flex flex-col sm:flex-row gap-4 items-center sm:items-start"
                  >
                    <div
                      onClick={() => onNavigate('product', { productId: prod.id })}
                      className="w-24 h-24 rounded-xl bg-slate-50 border border-slate-200 overflow-hidden shrink-0 flex items-center justify-center cursor-pointer group"
                    >
                      <ProductImage
                        product={prod}
                        className="w-full h-full p-2 group-hover:scale-105 transition-transform"
                      />
                    </div>

                    <div className="flex-1 min-w-0 space-y-1.5 text-center sm:text-left w-full">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold uppercase text-[#0b5c37] tracking-wider">
                          {prod.brand}
                        </span>
                        <span className="text-[11px] text-[#0b5c37] bg-emerald-50 border border-emerald-200 font-bold px-2 py-0.5 rounded-full">
                          In Stock ({prod.stockCount})
                        </span>
                      </div>

                      <h4
                        onClick={() => onNavigate('product', { productId: prod.id })}
                        className="text-xs sm:text-sm font-bold text-slate-900 truncate hover:text-[#0b5c37] cursor-pointer"
                        title={prod.name}
                      >
                        {prod.name}
                      </h4>

                      <div className="flex items-baseline justify-center sm:justify-start gap-2">
                        <span className="text-sm font-black text-slate-900 tabular-nums">
                          {formatPrice(prod.price)}
                        </span>
                        {prod.originalPrice > prod.price && (
                          <span className="text-xs text-slate-500 line-through tabular-nums">
                            {formatPrice(prod.originalPrice)}
                          </span>
                        )}
                      </div>

                      <div className="pt-2 flex flex-wrap items-center justify-center sm:justify-start gap-2">
                        <button
                          onClick={() => {
                            addToCart(prod, 1);
                            showToast(`Added ${prod.name} to cart!`, 'success');
                          }}
                          className="px-3.5 py-1.5 bg-[#0b5c37] hover:bg-[#08482b] text-white text-xs font-bold rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <ShoppingBag className="w-3.5 h-3.5" />
                          <span>Move to Cart</span>
                        </button>

                        <button
                          onClick={() => toggleWishlist(prod.id)}
                          className="px-3 py-1.5 bg-white hover:bg-rose-50 text-slate-600 hover:text-rose-700 border border-slate-200 hover:border-rose-300 text-xs font-semibold rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer"
                          title="Remove from wishlist"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Remove</span>
                        </button>

                        <button
                          onClick={() => onNavigate('product', { productId: prod.id })}
                          className="px-2.5 py-1.5 text-xs text-slate-600 hover:text-slate-900 font-medium cursor-pointer"
                        >
                          View Details &rarr;
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3B: Saved Videos */}
      {activeTab === 'saved-videos' && (
        <div className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-8 border border-slate-200 shadow-sm space-y-5 sm:space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
            <div>
              <div className="flex items-center gap-2">
                <Bookmark className="w-5 h-5 text-[#0b5c37]" />
                <h2 className="text-base font-bold text-slate-900">Saved Product Videos</h2>
                <span className="text-xs font-bold text-slate-500 tabular-nums">
                  ({savedVideos.length})
                </span>
              </div>
              <p className="text-xs text-slate-600 mt-1">
                Product videos you bookmarked inside Shopcart are synced to your account.
              </p>
            </div>

            <button
              type="button"
              onClick={loadSavedVideos}
              className="self-start sm:self-auto px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoadingSavedVideos ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>

          {isLoadingSavedVideos ? (
            <div className="py-12 text-center text-xs text-slate-500">
              Loading your saved videos...
            </div>
          ) : savedVideosMigrationPending ? (
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800">
              Saved Videos storage is being enabled. Once the database migration is applied, all videos you bookmark will appear here.
            </div>
          ) : savedVideos.length === 0 ? (
            <div className="text-center py-14 space-y-4 max-w-md mx-auto">
              <div className="w-14 h-14 bg-slate-100 border border-slate-200 text-[#0b5c37] rounded-full flex items-center justify-center mx-auto">
                <Film className="w-7 h-7" />
              </div>
              <h3 className="text-base font-bold text-slate-900">No Saved Videos Yet</h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                Tap Save on any Shopcart product video to bookmark it here so you can watch and order anytime.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('play')}
                className="px-5 py-2.5 bg-[#0b5c37] hover:bg-[#08482b] text-white text-xs font-bold rounded-xl transition-colors cursor-pointer inline-flex items-center gap-2"
              >
                <Play className="w-4 h-4" />
                <span>Explore Product Videos</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 items-start">
              {savedVideos.map((vid) => {
                const linkedProduct =
                  vid.product ||
                  (vid.productId ? catalogProducts.find((p) => p.id === vid.productId) : undefined);
                const linkedProductImage =
                  linkedProduct?.image || linkedProduct?.images?.[0] || null;
                const discountPct =
                  linkedProduct &&
                  linkedProduct.originalPrice > linkedProduct.price &&
                  linkedProduct.originalPrice > 0
                    ? Math.round(
                        ((linkedProduct.originalPrice - linkedProduct.price) /
                          linkedProduct.originalPrice) *
                          100
                      )
                    : 0;

                return (
                  <article
                    key={vid.id}
                    className="rounded-2xl border border-slate-200 bg-white overflow-hidden flex flex-col"
                  >
                    <ProductVideoPlayer
                      url={vid.videoUrl}
                      title={vid.title}
                      thumbnailUrl={vid.thumbnailUrl}
                      productImageUrl={linkedProductImage}
                      autoLoadWhenVisible={false}
                    />

                    <div className="p-3.5 space-y-3">
                      <div className="space-y-0.5">
                        <h3 className="text-sm font-bold text-slate-900 line-clamp-2 leading-snug">
                          {vid.title}
                        </h3>
                        {vid.description && (
                          <p className="text-xs text-slate-600 line-clamp-2">{vid.description}</p>
                        )}
                      </div>

                      {linkedProduct && (
                        <div
                          onClick={() => onNavigate('product', { productId: linkedProduct.id })}
                          className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 hover:border-[#0b5c37] transition-colors flex items-center gap-2.5 cursor-pointer"
                        >
                          <div className="w-11 h-11 rounded-lg bg-white border border-slate-200 p-1 flex items-center justify-center shrink-0 overflow-hidden">
                            <ProductImage
                              product={linkedProduct}
                              size="sm"
                              showBadge={false}
                              className="max-h-full max-w-full !bg-transparent !p-0"
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-bold text-slate-900 truncate">
                              {linkedProduct.name}
                            </p>
                            <div className="flex items-baseline gap-1.5 flex-wrap">
                              <span className="text-xs font-extrabold text-slate-900 tabular-nums">
                                {formatPrice(linkedProduct.price)}
                              </span>
                              {linkedProduct.originalPrice > linkedProduct.price && (
                                <span className="text-[11px] text-slate-500 line-through tabular-nums">
                                  {formatPrice(linkedProduct.originalPrice)}
                                </span>
                              )}
                              {discountPct > 0 && (
                                <span className="text-[11px] font-bold text-[#0b5c37] tabular-nums">
                                  {discountPct}% off
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          if (!linkedProduct) {
                            onNavigate('play', { videoId: vid.id });
                          } else if (linkedProduct.inStock) {
                            onNavigate('checkout', {
                              buyNowItem: {
                                product: linkedProduct,
                                quantity: 1,
                                selectedColor: linkedProduct.colors?.[0]?.name,
                                selectedSize: linkedProduct.sizes?.[0],
                              },
                            });
                          } else {
                            onNavigate('product', { productId: linkedProduct.id });
                          }
                        }}
                        className="w-full min-h-[40px] px-3 py-2 rounded-lg bg-[#0b5c37] hover:bg-[#08482b] text-white text-xs font-extrabold uppercase tracking-wider inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <ShoppingBag className="w-3.5 h-3.5" />
                        <span>ORDER NOW</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>

                      <div className="flex items-center justify-between gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => onNavigate('play', { videoId: vid.id })}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Play className="w-3.5 h-3.5 text-[#0b5c37]" />
                          <span>Open in Play</span>
                        </button>

                        <button
                          type="button"
                          disabled={removingSavedVideoId === vid.id}
                          onClick={() => handleRemoveSavedVideo(vid.id)}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-rose-50 hover:border-rose-300 text-xs font-semibold text-slate-600 hover:text-rose-700 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Remove</span>
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: Security & Password */}
      {activeTab === 'security' && (
        <div className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-8 border border-slate-200 shadow-sm space-y-5 sm:space-y-6">
          <div>
            <h2 className="text-base font-bold text-slate-900">Security &amp; Account Password</h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Change your password or review your authentication security credentials.
            </p>
          </div>

          <form onSubmit={handlePasswordSubmit} className="max-w-md space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                New Password
              </label>
              <div className="relative">
                <input
                  type="password"
                  required
                  placeholder="At least 6 characters"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full py-2.5 pl-9 pr-3 text-xs bg-slate-50 text-slate-900 placeholder:text-slate-400 border border-slate-200 rounded-xl focus:outline-none focus:border-[#0b5c37] focus:ring-1 focus:ring-[#0b5c37]/30 font-mono"
                />
                <Lock className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Confirm New Password
              </label>
              <div className="relative">
                <input
                  type="password"
                  required
                  placeholder="Repeat new password"
                  value={confirmNewPassword}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                  className="w-full py-2.5 pl-9 pr-3 text-xs bg-slate-50 text-slate-900 placeholder:text-slate-400 border border-slate-200 rounded-xl focus:outline-none focus:border-[#0b5c37] focus:ring-1 focus:ring-[#0b5c37]/30 font-mono"
                />
                <Lock className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>

            <button
              type="submit"
              disabled={isUpdatingPassword}
              className="py-2.5 px-5 bg-[#0b5c37] hover:bg-[#08482b] text-white font-bold text-xs rounded-xl transition-all shadow-md flex items-center gap-2 cursor-pointer"
            >
              {isUpdatingPassword ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>Updating Password...</span>
                </>
              ) : (
                <span>Update Password</span>
              )}
            </button>
          </form>

          <div className="pt-6 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#0b5c37]" />
              <span>Your account session is active and protected.</span>
            </div>
          </div>
        </div>
      )}

      {/* Order Tracking & Details Modal */}
      <OrderTrackingModal
        order={trackingModalOrder}
        isOpen={!!trackingModalOrder}
        onClose={() => setTrackingModalOrder(null)}
        onBuyAgain={handleReorderItem}
      />

      {/* 1. CUSTOMER ORDER CANCELLATION MODAL */}
      {cancellingOrder && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl animate-in zoom-in-95">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center">
                  <Ban className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Cancel Order #{cancellingOrder.order_number}</h3>
                  <p className="text-[11px] text-slate-600">Total: {formatPrice(Number(cancellingOrder.total_amount || 0))}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCancellingOrder(null)}
                className="text-slate-500 hover:text-slate-900 text-xs font-bold p-1 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSubmitCancellation} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Select Reason for Cancellation <span className="text-rose-600">*</span>
                </label>
                <select
                  value={cancellationReason}
                  onChange={(e) => setCancellationReason(e.target.value)}
                  className="w-full py-2.5 px-3 text-xs bg-slate-50 text-slate-900 border border-slate-200 rounded-xl focus:outline-none focus:border-rose-500 focus:ring-1 focus:ring-rose-500 cursor-pointer"
                >
                  <option value="Ordered by mistake">Ordered by mistake</option>
                  <option value="Item delivery time is too long">Item delivery time is too long</option>
                  <option value="Need to change delivery address or phone">Need to change delivery address or phone</option>
                  <option value="Found a better price elsewhere">Found a better price elsewhere</option>
                  <option value="Order confirmation / payment question">Order confirmation / payment question</option>
                  <option value="Changed mind / No longer needed">Changed mind / No longer needed</option>
                  <option value="Other reason">Other reason</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Additional Notes (Optional)
                </label>
                <textarea
                  rows={2}
                  value={cancellationDetails}
                  onChange={(e) => setCustomCancellationNotes(e.target.value)}
                  placeholder="Provide more context for our operations team..."
                  className="w-full py-2 px-3 text-xs bg-slate-50 text-slate-900 placeholder:text-slate-400 border border-slate-200 rounded-xl focus:outline-none focus:border-rose-500 focus:ring-1 focus:ring-rose-500"
                />
              </div>

              <div className="bg-amber-50 p-3 rounded-xl border border-amber-200 text-[11px] text-amber-900 space-y-1">
                <span className="font-bold flex items-center gap-1 text-amber-800">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>Cancellation Policy:</span>
                </span>
                <p>
                  Orders that have not yet been dispatched can be cancelled immediately. If payment has already been settled, our team will coordinate and initiate your refund.
                </p>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setCancellingOrder(null)}
                  disabled={isSubmittingCancel}
                  className="px-4 py-2 bg-slate-100 border border-slate-200 hover:bg-slate-200 text-slate-700 font-semibold text-xs rounded-xl transition-colors cursor-pointer"
                >
                  Keep Order
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingCancel}
                  className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs rounded-xl shadow-md transition-all flex items-center gap-1.5 cursor-pointer"
                >
                  {isSubmittingCancel ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Cancelling Order...</span>
                    </>
                  ) : (
                    <>
                      <Ban className="w-3.5 h-3.5" />
                      <span>Confirm Cancellation</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 2. CUSTOMER HIDE CANCELLED ORDER CONFIRMATION MODAL */}
      {hidingOrder && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-sm w-full p-6 space-y-4 shadow-2xl animate-in zoom-in-95">
            <div className="w-12 h-12 bg-slate-50 border border-slate-200 text-slate-600 rounded-2xl flex items-center justify-center mx-auto">
              <EyeOff className="w-6 h-6" />
            </div>
            <div className="text-center space-y-1">
              <h3 className="text-base font-bold text-slate-900">Hide Cancelled Order?</h3>
              <p className="text-xs text-slate-600">
                Order <span className="font-mono font-bold text-slate-900">#{hidingOrder.order_number}</span> will be removed from your order history list.
              </p>
            </div>
            <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 text-[11px] text-slate-600">
              <p>
                Financial, invoice, and warranty audit records remain safely retained in the official database.
              </p>
            </div>
            <div className="flex items-center justify-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => setHidingOrder(null)}
                disabled={isSubmittingHide}
                className="flex-1 py-2.5 bg-slate-100 border border-slate-200 hover:bg-slate-200 text-slate-700 font-semibold text-xs rounded-xl transition-colors cursor-pointer"
              >
                Keep in List
              </button>
              <button
                type="button"
                onClick={handleSubmitHideOrder}
                disabled={isSubmittingHide}
                className="flex-1 py-2.5 bg-[#0b5c37] hover:bg-[#08482b] text-white font-bold text-xs rounded-xl shadow-md transition-all flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {isSubmittingHide ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <>
                    <EyeOff className="w-3.5 h-3.5" />
                    <span>Hide Order</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 3. ADD / EDIT SAVED DELIVERY ADDRESS MODAL */}
      {addressModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl animate-in zoom-in-95 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-emerald-50 border border-emerald-200 text-[#0b5c37] flex items-center justify-center">
                  <MapPin className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    {editingAddress ? 'Edit Delivery Address' : 'Add New Delivery Address'}
                  </h3>
                  <p className="text-[11px] text-slate-600">Save complete Indian postal address for 1-click checkout</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAddressModalOpen(false)}
                className="text-slate-500 hover:text-slate-900 text-xs font-bold p-1 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveAddressForm} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Address Label <span className="text-rose-600">*</span>
                  </label>
                  <select
                    value={addressForm.label || 'Home'}
                    onChange={(e) => setAddressForm({ ...addressForm, label: e.target.value as any })}
                    className="w-full py-2 px-3 text-xs bg-slate-50 text-slate-900 border border-slate-200 rounded-xl focus:outline-none focus:border-[#0b5c37] focus:ring-1 focus:ring-[#0b5c37]/30"
                  >
                    <option value="Home">Home</option>
                    <option value="Work">Work / Office</option>
                    <option value="Other">Other</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Contact Full Name <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={addressForm.fullName}
                    onChange={(e) => setAddressForm({ ...addressForm, fullName: e.target.value })}
                    placeholder="Recipient's name"
                    className="w-full py-2 px-3 text-xs bg-slate-50 text-slate-900 placeholder:text-slate-400 border border-slate-200 rounded-xl focus:outline-none focus:border-[#0b5c37] focus:ring-1 focus:ring-[#0b5c37]/30"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    10-Digit Mobile Number <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="tel"
                    required
                    value={addressForm.phone}
                    onChange={(e) => setAddressForm({ ...addressForm, phone: e.target.value })}
                    placeholder="e.g. 9876543210"
                    className="w-full py-2 px-3 text-xs bg-slate-50 text-slate-900 placeholder:text-slate-400 border border-slate-200 rounded-xl focus:outline-none focus:border-[#0b5c37] focus:ring-1 focus:ring-[#0b5c37]/30"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Email Address (Optional)
                  </label>
                  <input
                    type="email"
                    value={addressForm.email || ''}
                    onChange={(e) => setAddressForm({ ...addressForm, email: e.target.value })}
                    placeholder="For delivery updates"
                    className="w-full py-2 px-3 text-xs bg-slate-50 text-slate-900 placeholder:text-slate-400 border border-slate-200 rounded-xl focus:outline-none focus:border-[#0b5c37] focus:ring-1 focus:ring-[#0b5c37]/30"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {t.checkout.flatHouseNumber} <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={addressForm.flatHouseNumber || ''}
                    onChange={(e) => setAddressForm({ ...addressForm, flatHouseNumber: e.target.value })}
                    placeholder={t.checkout.flatHousePlaceholder}
                    className="w-full py-2.5 px-3 min-h-[40px] text-xs text-slate-900 placeholder:text-slate-400 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-[#0b5c37] focus:ring-1 focus:ring-[#0b5c37]/30"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {t.checkout.buildingApartment}
                  </label>
                  <input
                    type="text"
                    value={addressForm.buildingApartment || ''}
                    onChange={(e) => setAddressForm({ ...addressForm, buildingApartment: e.target.value })}
                    placeholder={t.checkout.buildingPlaceholder}
                    className="w-full py-2.5 px-3 min-h-[40px] text-xs text-slate-900 placeholder:text-slate-400 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-[#0b5c37] focus:ring-1 focus:ring-[#0b5c37]/30"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {t.checkout.streetRoad} <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={addressForm.streetArea}
                    onChange={(e) => setAddressForm({ ...addressForm, streetArea: e.target.value })}
                    placeholder={t.checkout.streetPlaceholder}
                    className="w-full py-2.5 px-3 min-h-[40px] text-xs text-slate-900 placeholder:text-slate-400 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-[#0b5c37] focus:ring-1 focus:ring-[#0b5c37]/30"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {t.checkout.landmark}
                  </label>
                  <input
                    type="text"
                    value={addressForm.landmark || ''}
                    onChange={(e) => setAddressForm({ ...addressForm, landmark: e.target.value })}
                    placeholder={t.checkout.landmarkPlaceholder}
                    className="w-full py-2.5 px-3 min-h-[40px] text-xs text-slate-900 placeholder:text-slate-400 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-[#0b5c37] focus:ring-1 focus:ring-[#0b5c37]/30"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {t.checkout.townCity} <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={addressForm.city}
                    onChange={(e) => setAddressForm({ ...addressForm, city: e.target.value })}
                    placeholder={t.checkout.cityPlaceholder}
                    className="w-full py-2.5 px-3 min-h-[40px] text-xs text-slate-900 placeholder:text-slate-400 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-[#0b5c37] focus:ring-1 focus:ring-[#0b5c37]/30"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {t.checkout.districtLabel}
                  </label>
                  <input
                    type="text"
                    value={addressForm.district || ''}
                    onChange={(e) => setAddressForm({ ...addressForm, district: e.target.value })}
                    placeholder={t.checkout.districtPlaceholder}
                    className="w-full py-2.5 px-3 min-h-[40px] text-xs text-slate-900 placeholder:text-slate-400 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-[#0b5c37] focus:ring-1 focus:ring-[#0b5c37]/30"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {t.checkout.stateLabel} <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={addressForm.state}
                    onChange={(e) => setAddressForm({ ...addressForm, state: e.target.value })}
                    placeholder={t.checkout.statePlaceholder}
                    className="w-full py-2.5 px-3 min-h-[40px] text-xs text-slate-900 placeholder:text-slate-400 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-[#0b5c37] focus:ring-1 focus:ring-[#0b5c37]/30"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {t.checkout.pinCode} <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    required
                    maxLength={6}
                    value={addressForm.pinCode}
                    onChange={(e) => setAddressForm({ ...addressForm, pinCode: e.target.value.replace(/\D/g, '').slice(0, 6) })}
                    placeholder={t.checkout.pinCodePlaceholder}
                    className="w-full py-2.5 px-3 min-h-[40px] text-xs text-slate-900 placeholder:text-slate-400 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-[#0b5c37] focus:ring-1 focus:ring-[#0b5c37]/30 font-mono tracking-wider"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="flex items-center gap-2 cursor-pointer text-xs text-slate-700 pt-1">
                    <input
                      type="checkbox"
                      checked={addressForm.isDefault}
                      onChange={(e) => setAddressForm({ ...addressForm, isDefault: e.target.checked })}
                      className="w-4 h-4 rounded text-[#0b5c37] accent-[#0b5c37] cursor-pointer"
                    />
                    <span className="font-semibold">Make this my default shipping address</span>
                  </label>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setAddressModalOpen(false)}
                  disabled={isSavingAddress}
                  className="px-4 py-2 bg-slate-100 border border-slate-200 hover:bg-slate-200 text-slate-700 font-semibold text-xs rounded-xl transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingAddress}
                  className="px-5 py-2 bg-[#0b5c37] hover:bg-[#08482b] text-white font-bold text-xs rounded-xl shadow-md transition-all flex items-center gap-1.5 cursor-pointer"
                >
                  {isSavingAddress ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Saving Address...</span>
                    </>
                  ) : (
                    <>
                      <Save className="w-3.5 h-3.5" />
                      <span>Save Address</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      </div>
    </div>
  );
};
