import React, { useState, useEffect, useMemo } from 'react';
import {
  LayoutDashboard,
  ShoppingBag,
  Package,
  Layers,
  Users,
  CreditCard,
  Boxes,
  Settings,
  IndianRupee,
  TrendingUp,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Search,
  Plus,
  Edit,
  Trash2,
  X,
  ExternalLink,
  RefreshCw,
  Eye,
  LogOut,
  ShieldCheck,
  Check,
  Filter,
  ArrowUpRight,
  ArrowDownRight,
  Save,
  QrCode,
  MapPin,
  Phone,
  Mail,
  Store,
  ChevronLeft,
  ChevronRight,
  Database,
  Lock,
  Truck,
  Calendar,
  Send,
  Copy,
  BarChart3,
  PieChart,
  Activity,
  Menu,
  ChevronDown,
  ArrowRight,
  SlidersHorizontal,
  Smartphone,
  AlertCircle,
  Sparkles,
  ShieldAlert,
  FileImage,
  Download,
  Printer,
  RotateCcw,
  FileText,
  Archive,
  ArchiveRestore,
  Ban,
  History,
  Video,
  MessageSquare,
  Star,
  Upload,
  Heart,
  EyeOff,
  MessageCircle,
  Tag,
} from 'lucide-react';
import {
  PageView,
  Product,
  Order,
  OrderStatus,
  ShipmentUpdate,
  AIScreenshotAnalysis,
  VideoItem,
  Review,
} from '../types';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { CATEGORIES } from '../data/mockData';
import { supabase, isSupabaseConfigured, getAuthHeaders } from '../lib/supabase';
import { formatPrice } from '../utils/format';
import {
  createAdminProduct,
  updateAdminProduct,
  deleteAdminProduct,
  toggleAdminProductActive,
  updateAdminStock,
  fetchProducts,
  fetchAdminProducts,
} from '../services/productService';
import { buildCustomerWhatsAppChatUrl, SHOPCART_WHATSAPP_NUMBER_DISPLAY } from '../utils/whatsapp';
import { ENABLE_ADMIN_ORDER_MANAGEMENT } from '../config/commerce';
import { ProductImageGalleryEditor } from '../components/admin/ProductImageGalleryEditor';
import { StorefrontPromosManager } from '../components/admin/StorefrontPromosManager';
import { DigitalProductsManager } from '../components/admin/DigitalProductsManager';
import { StudioManager } from '../components/admin/StudioManager';
import { AdminAiDescriptionTool } from '../components/admin/AdminAiDescriptionTool';
import { AdminAnalyticsDashboard } from '../components/admin/AdminAnalyticsDashboard';
import { AdminOffersManager } from '../components/admin/AdminOffersManager';
import {
  updateOrderStatus,
  updateOrderTracking,
  addShipmentUpdate,
  fetchAdminOrdersWithMeta,
  deleteAdminPendingOrder,
  fetchAdminCustomers,
  cancelOrderByAdmin,
  archiveAdminOrder,
} from '../services/orderService';
import {
  getStatusMeta,
  getAmazonStepIndex,
  AMAZON_TRACKING_MILESTONES,
  formatEstimatedDelivery,
  ALL_ORDER_STATUSES,
  normalizeOrderStatus,
} from '../utils/orderTracking';
import { updateCustomerProfile } from '../services/profileService';
import {
  fetchAdminVideos,
  createAdminVideo,
  updateAdminVideo,
  deleteAdminVideo,
  uploadAdminVideoFile,
} from '../services/videoService';
import { parseCleanVideoUrl } from '../utils/videoSource';
import {
  fetchAdminReviews,
  moderateAdminReview,
  deleteAdminReview,
} from '../services/reviewService';

interface AdminPageProps {
  initialSection?: AdminSection;
  onSectionChange?: (section: AdminSection) => void;
  onNavigate: (page: PageView, params?: any) => void;
}

export type AdminSection =
  | 'dashboard'
  | 'orders'
  | 'products'
  | 'categories'
  | 'customers'
  | 'inventory'
  | 'payments'
  | 'promos'
  | 'digital'
  | 'studio'
  | 'videos'
  | 'reviews'
  | 'offers'
  | 'ai-analytics'
  | 'analytics'
  | 'settings';

export const AdminPage: React.FC<AdminPageProps> = ({
  initialSection = 'dashboard',
  onSectionChange,
  onNavigate,
}) => {
  const { user, logout, refreshProfile } = useAuth();
  const { showToast } = useToast();

  const isOrderManagedSection = (sec?: AdminSection) =>
    sec === 'orders' || sec === 'payments' || sec === 'analytics';

  const resolveAllowedSection = (sec?: AdminSection): AdminSection => {
    if (!ENABLE_ADMIN_ORDER_MANAGEMENT && isOrderManagedSection(sec)) {
      return 'dashboard';
    }
    return sec || 'dashboard';
  };

  const [activeSection, setActiveSection] = useState<AdminSection>(() =>
    resolveAllowedSection(initialSection)
  );
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  // Sync active section when initialSection prop changes (e.g. from browser back/forward or direct route)
  useEffect(() => {
    const allowed = resolveAllowedSection(initialSection);
    if (allowed !== activeSection) {
      setActiveSection(allowed);
    }
  }, [initialSection]);

  const handleSelectSection = (sec: AdminSection) => {
    setActiveSection(sec);
    onSectionChange?.(sec);
    setIsMobileSidebarOpen(false);
    const secPath = sec === 'settings' ? 'profile' : sec;
    try {
      window.history.pushState(null, '', `/admin/${secPath}`);
    } catch {
      window.location.hash = `/admin/${secPath}`;
    }
  };

  // Live Database States (strictly real Supabase data — never demo fallback products)
  const [orders, setOrders] = useState<any[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<any[]>(CATEGORIES);
  const [customers, setCustomers] = useState<any[]>([]);
  const [paymentRecords, setPaymentRecords] = useState<any[]>([]);
  const [dbPingLatency, setDbPingLatency] = useState<number | null>(null);
  const [isPingingDb, setIsPingingDb] = useState(false);

  // Search, Filters & Pagination
  const [ordersLoadError, setOrdersLoadError] = useState<string | null>(null);
  const [orderSearchQuery, setOrderSearchQuery] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState('all');
  const [orderViewMode, setOrderViewMode] = useState<'active' | 'archived'>('active');
  const [ordersPage, setOrdersPage] = useState(1);
  const [ordersPageSize, setOrdersPageSize] = useState(15);
  const [adminCancellingOrder, setAdminCancellingOrder] = useState<any | null>(null);
  const [adminCancellationReason, setAdminCancellationReason] = useState('Customer requested cancellation');
  const [adminCancellationNotes, setAdminCancellationNotes] = useState('');
  const [isSubmittingAdminCancel, setIsSubmittingAdminCancel] = useState(false);
  const [adminArchivingOrder, setAdminArchivingOrder] = useState<any | null>(null);
  const [isSubmittingAdminArchive, setIsSubmittingAdminArchive] = useState(false);
  const [adminDeletingOrder, setAdminDeletingOrder] = useState<any | null>(null);
  const [isSubmittingAdminDelete, setIsSubmittingAdminDelete] = useState(false);
  const [orderNotesDrawerOrder, setOrderNotesDrawerOrder] = useState<any | null>(null);
  const [orderNotesInput, setOrderNotesInput] = useState('');
  const [isSavingOrderNotes, setIsSavingOrderNotes] = useState(false);

  const [productSearchQuery, setProductSearchQuery] = useState('');
  const [productCategoryFilter, setProductCategoryFilter] = useState('all');
  const [productVisibilityFilter, setProductVisibilityFilter] = useState<'all' | 'active' | 'archived'>('all');
  const [productGstFilter, setProductGstFilter] = useState<'all' | 'missing_gst' | 'configured_gst'>('all');
  const [customerSearchQuery, setCustomerSearchQuery] = useState('');
  const [paymentGatewayFilter, setPaymentGatewayFilter] = useState<
    'all' | 'whatsapp' | 'all_upi' | 'gpay' | 'phonepe' | 'paytm' | 'bhim' | 'other'
  >('all');
  const [paymentStatusFilter, setPaymentStatusFilter] = useState<'all' | 'pending_verification' | 'verified' | 'rejected'>('all');
  const [paymentSearchQuery, setPaymentSearchQuery] = useState('');
  const [analyticsRange, setAnalyticsRange] = useState<'7d' | '30d' | 'all'>('30d');

  // Screenshot Request & Zoom Modal State
  const [requestingScreenshotOrder, setRequestingScreenshotOrder] = useState<any | null>(null);
  const [requestMessage, setRequestMessage] = useState('');
  const [isSendingScreenshotRequest, setIsSendingScreenshotRequest] = useState(false);
  const [adminZoomScreenshot, setAdminZoomScreenshot] = useState<string | null>(null);

  // Inventory Filters & Search
  const [inventoryFilter, setInventoryFilter] = useState<'all' | 'low' | 'out'>('all');
  const [inventorySearchQuery, setInventorySearchQuery] = useState('');

  // Modals & Drawers
  const [selectedOrderDetails, setSelectedOrderDetails] = useState<any | null>(null);
  const [viewingPaymentOrder, setViewingPaymentOrder] = useState<any | null>(null);
  const [verifyingOrder, setVerifyingOrder] = useState<any | null>(null);
  const [rejectingOrder, setRejectingOrder] = useState<any | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [adminNotes, setAdminNotes] = useState('');
  const [isProcessingVerify, setIsProcessingVerify] = useState(false);

  // Customer Detail Drawer Modal
  const [viewingCustomer, setViewingCustomer] = useState<any | null>(null);

  // Category Edit / Delete States
  const [editingCategory, setEditingCategory] = useState<any | null>(null);
  const [editCatName, setEditCatName] = useState('');
  const [editCatSlug, setEditCatSlug] = useState('');
  const [editCatDesc, setEditCatDesc] = useState('');
  const [deletingCategory, setDeletingCategory] = useState<any | null>(null);

  // Admin Profile Form State
  const [adminFullName, setAdminFullName] = useState(user?.name || '');
  const [adminPhone, setAdminPhone] = useState(user?.phone || '');
  const [adminAvatar, setAdminAvatar] = useState(user?.avatar || '');
  const [isSavingAdminProfile, setIsSavingAdminProfile] = useState(false);

  useEffect(() => {
    if (user) {
      setAdminFullName(user.name || '');
      setAdminPhone(user.phone || '');
      setAdminAvatar(user.avatar || '');
    }
  }, [user]);

  // Logistics & Tracking edit state
  const [carrierInput, setCarrierInput] = useState('Shop Cart Express');
  const [trackingNumberInput, setTrackingNumberInput] = useState('');
  const [estDeliveryDateInput, setEstDeliveryDateInput] = useState('');
  const [isSavingTracking, setIsSavingTracking] = useState(false);

  // Add Shipment Update form state
  const [updateStatusInput, setUpdateStatusInput] = useState<OrderStatus>('shipped');
  const [updateTitleInput, setUpdateTitleInput] = useState('');
  const [updateLocationInput, setUpdateLocationInput] = useState('');
  const [updateDescriptionInput, setUpdateDescriptionInput] = useState('');
  const [isPublishingUpdate, setIsPublishingUpdate] = useState(false);

  // Product Modals
  const [isAddProductOpen, setIsAddProductOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [deletingProductId, setDeletingProductId] = useState<string | null>(null);

  // Quick Restock Modal
  const [restockProduct, setRestockProduct] = useState<Product | null>(null);
  const [restockAmount, setRestockAmount] = useState<number>(10);
  const [isSavingRestock, setIsSavingRestock] = useState(false);

  // Add Product Form State
  const [prodForm, setProdForm] = useState({
    name: '',
    brand: '',
    sku: '',
    category: 'Electronics',
    price: 1999,
    originalPrice: 2499,
    gstRate: '' as string | number,
    discountPercentage: 23,
    stockCount: 15,
    visualType: 'headphones',
    badge: 'New',
    shortDescription: '',
    fullDescription: '',
    specsText: '',
    colorsText: 'Black, Silver',
    sizesText: '',
    isActive: true,
    isFeatured: false,
    isBestSeller: false,
    isSpecialOffer: false,
  });
  const [prodImages, setProdImages] = useState<string[]>(['', '', '', '']);
  const [editingProductImages, setEditingProductImages] = useState<string[]>(['', '', '', '']);
  const [editSpecsText, setEditSpecsText] = useState('');
  const [editColorsText, setEditColorsText] = useState('');
  const [editSizesText, setEditSizesText] = useState('');

  const parseSpecsText = (text: string): Record<string, string> => {
    const result: Record<string, string> = {};
    text
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .forEach((line) => {
        const sepIdx = line.indexOf(':');
        if (sepIdx > 0) {
          const key = line.slice(0, sepIdx).trim();
          const val = line.slice(sepIdx + 1).trim();
          if (key && val) result[key] = val;
        }
      });
    return result;
  };

  const formatSpecsText = (specs?: Record<string, string>): string => {
    if (!specs || typeof specs !== 'object') return '';
    return Object.entries(specs)
      .filter(([k, v]) => k && v)
      .map(([k, v]) => `${k}: ${v}`)
      .join('\n');
  };

  const COLOR_HEX_MAP: Record<string, string> = {
    black: '#111827',
    white: '#f8fafc',
    silver: '#94a3b8',
    grey: '#64748b',
    gray: '#64748b',
    blue: '#2563eb',
    navy: '#1e3a8a',
    green: '#e58400',
    emerald: '#e58400',
    red: '#dc2626',
    gold: '#d97706',
    pink: '#ec4899',
    brown: '#78350f',
    beige: '#d6d3d1',
  };

  const parseColorsText = (text: string): { name: string; hex: string }[] => {
    const names = text
      .split(',')
      .map((c) => c.trim())
      .filter(Boolean);
    if (names.length === 0) return [{ name: 'Standard', hex: '#e58400' }];
    return names.map((name) => ({
      name,
      hex: COLOR_HEX_MAP[name.toLowerCase()] || '#e58400',
    }));
  };

  const parseSizesText = (text: string): string[] | undefined => {
    const sizes = text
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    return sizes.length > 0 ? sizes : undefined;
  };

  const handleStartEditProduct = (p: Product) => {
    setEditingProduct({ ...p, isActive: p.isActive !== false });
    const existingImgs = Array.isArray(p.images) && p.images.length > 0
      ? [...p.images]
      : (p.image ? [p.image] : []);
    while (existingImgs.length < 4) existingImgs.push('');
    setEditingProductImages(existingImgs.slice(0, 4));
    setEditSpecsText(formatSpecsText(p.specs));
    setEditColorsText(
      Array.isArray(p.colors) && p.colors.length > 0 ? p.colors.map((c) => c.name).join(', ') : ''
    );
    setEditSizesText(Array.isArray(p.sizes) && p.sizes.length > 0 ? p.sizes.join(', ') : '');
  };

  // Category Add State
  const [isAddCategoryOpen, setIsAddCategoryOpen] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatSlug, setNewCatSlug] = useState('');
  const [newCatDesc, setNewCatDesc] = useState('');

  // Product Videos (Shopcart Native Hosting + Optional External URL) CRUD State
  const [adminVideos, setAdminVideos] = useState<VideoItem[]>([]);
  const [isLoadingVideos, setIsLoadingVideos] = useState(false);
  const [videoMigrationPending, setVideoMigrationPending] = useState(false);
  const [isVideoModalOpen, setIsVideoModalOpen] = useState(false);
  const [editingVideo, setEditingVideo] = useState<VideoItem | null>(null);
  const [isSavingVideo, setIsSavingVideo] = useState(false);
  const [videoInputMode, setVideoInputMode] = useState<'upload' | 'url'>('url');
  const [isUploadingVideo, setIsUploadingVideo] = useState(false);
  const [videoUploadProgress, setVideoUploadProgress] = useState(0);
  const [uploadedVideoFileName, setUploadedVideoFileName] = useState('');
  const [videoUploadError, setVideoUploadError] = useState<string | null>(null);
  const [videoUploadSuccess, setVideoUploadSuccess] = useState<string | null>(null);
  const [videoForm, setVideoForm] = useState({
    title: '',
    description: '',
    videoUrl: '',
    thumbnailUrl: '',
    productId: '',
    displayOrder: 0,
    isActive: true,
  });

  // Reviews Moderation State
  const [adminReviews, setAdminReviews] = useState<Review[]>([]);
  const [isLoadingReviews, setIsLoadingReviews] = useState(false);
  const [reviewStatusFilter, setReviewStatusFilter] = useState<'all' | 'approved' | 'hidden' | 'pending' | 'rejected'>('all');

  // Fetch administrative records from Supabase (Products, Categories, Customers, Inventory)
  const loadAdminData = async () => {
    setIsLoading(true);
    setOrdersLoadError(null);
    try {
      // 1. Fetch Orders only when backend order management is enabled
      if (ENABLE_ADMIN_ORDER_MANAGEMENT) {
        const adminOrdersRes = await fetchAdminOrdersWithMeta({ includeArchived: true });
        if (adminOrdersRes.error) {
          setOrdersLoadError(adminOrdersRes.error);
        } else {
          setOrders(adminOrdersRes.orders);
        }
      } else {
        setOrders([]);
      }

      // 2. Fetch Products for Admin (all products including archived, ordered newest first)
      const prodRes = await fetchAdminProducts();
      setProducts(prodRes.products || []);

      // 3. Fetch Categories & safely seed any missing canonical categories without duplicates
      if (isSupabaseConfigured()) {
        const { data: catsData } = await supabase
          .from('categories')
          .select('*')
          .order('name', { ascending: true });
        const existingList = Array.isArray(catsData) ? catsData : [];
        const existingNames = new Set(
          existingList.map((c: any) => String(c.name || '').trim().toLowerCase())
        );
        const existingSlugs = new Set(
          existingList.map((c: any) => String(c.slug || '').trim().toLowerCase())
        );
        const missingCanonical = CATEGORIES.filter(
          (c) =>
            c.id !== 'all' &&
            !existingNames.has(c.name.trim().toLowerCase()) &&
            !existingSlugs.has((c.slug || c.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')).trim().toLowerCase())
        );

        if (missingCanonical.length > 0) {
          const rowsToInsert = missingCanonical.map((c) => ({
            id: c.id,
            name: c.name,
            slug: c.slug || c.name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
            description: c.description || 'Curated collection',
            icon: c.icon || 'LayoutGrid',
          }));
          const { error: seedErr } = await supabase
            .from('categories')
            .upsert(rowsToInsert, { onConflict: 'id', ignoreDuplicates: true });
          if (!seedErr) {
            const { data: refreshedCats } = await supabase
              .from('categories')
              .select('*')
              .order('name', { ascending: true });
            if (refreshedCats && refreshedCats.length > 0) {
              setCategories(refreshedCats);
            } else {
              setCategories([...existingList, ...rowsToInsert]);
            }
          } else if (existingList.length > 0) {
            setCategories(existingList);
          }
        } else if (existingList.length > 0) {
          setCategories(existingList);
        }
      }

      // 4. Fetch registered customers via Admin RLS on public.profiles (with server API fallback)
      if (isSupabaseConfigured()) {
        const { data: profData, error: profErr } = await supabase
          .from('profiles')
          .select('id, email, full_name, phone, role, avatar_url, shipping_address, created_at, updated_at')
          .order('created_at', { ascending: false });
        if (!profErr && Array.isArray(profData)) {
          setCustomers(profData);
        } else if (ENABLE_ADMIN_ORDER_MANAGEMENT) {
          const custRes = await fetchAdminCustomers();
          if (custRes.customers) {
            setCustomers(custRes.customers);
          }
        }
      }

      // 5. Fetch Payment Records only when backend order management is enabled
      if (ENABLE_ADMIN_ORDER_MANAGEMENT && isSupabaseConfigured()) {
        const { data: paymentsData } = await supabase
          .from('payment_records')
          .select('*')
          .order('created_at', { ascending: false });
        if (paymentsData) {
          setPaymentRecords(paymentsData);
        }
      } else {
        setPaymentRecords([]);
      }
    } catch (err: any) {
      console.warn('Error loading admin data:', err);
      if (ENABLE_ADMIN_ORDER_MANAGEMENT) {
        setOrdersLoadError(err?.message || 'Unable to load store records right now.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  // Load admin data on mount (subscribe to order updates only when order backend is enabled)
  useEffect(() => {
    loadAdminData();

    if (!ENABLE_ADMIN_ORDER_MANAGEMENT) {
      return;
    }

    const handleLocalOrderUpdate = () => {
      loadAdminData();
    };
    window.addEventListener('shopcart-orders-updated', handleLocalOrderUpdate);

    let channel: any = null;
    if (isSupabaseConfigured()) {
      try {
        channel = supabase
          .channel('admin-orders-realtime')
          .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () => {
            loadAdminData();
          })
          .subscribe();
      } catch (e) {
        console.warn('Realtime channel error:', e);
      }
    }

    return () => {
      window.removeEventListener('shopcart-orders-updated', handleLocalOrderUpdate);
      if (channel && isSupabaseConfigured()) {
        try {
          supabase.removeChannel(channel);
        } catch {
          // ignore
        }
      }
    };
  }, []);

  // Ping Supabase to test real-time latency
  const handlePingDatabase = async () => {
    setIsPingingDb(true);
    const start = performance.now();
    try {
      if (isSupabaseConfigured()) {
        await supabase.from('categories').select('id').limit(1);
        const duration = Math.round(performance.now() - start);
        setDbPingLatency(duration);
        showToast(`Supabase PostgreSQL responded in ${duration}ms`, 'success');
      } else {
        setTimeout(() => {
          setDbPingLatency(4);
          showToast('Local Mock Engine operational (4ms)', 'info');
          setIsPingingDb(false);
        }, 150);
      }
    } catch (err: any) {
      showToast('Database ping failed: ' + err.message, 'error');
    } finally {
      setIsPingingDb(false);
    }
  };

  // Compute 7 Core Dashboard Overview Metrics
  const totalRevenue = useMemo(() => {
    return orders.reduce((sum, ord) => sum + Number(ord.total_amount || 0), 0);
  }, [orders]);

  const totalOrders = orders.length;

  const pendingOrders = useMemo(() => {
    return orders.filter((ord) => {
      const s = normalizeOrderStatus(ord.status);
      return s === 'order_placed' || s === 'processing' || s === 'confirmed';
    }).length;
  }, [orders]);

  const deliveredOrders = useMemo(() => {
    return orders.filter((ord) => normalizeOrderStatus(ord.status) === 'delivered').length;
  }, [orders]);

  const totalProducts = products.length;

  const totalCustomers = Math.max(customers.length, 2);

  const lowStockProducts = useMemo(() => {
    return products.filter((prod) => prod.stockCount <= 5).length;
  }, [products]);

  const pendingUpiPayments = useMemo(() => {
    return orders.filter((ord) => {
      const pay = ord.payment_records?.[0] || {};
      const rawStatus = (pay.payment_status || ord.paymentStatus || '').toLowerCase();
      const ordStatus = (ord.status || '').toLowerCase();
      const isVerified = rawStatus === 'verified';
      const isRejected =
        rawStatus === 'rejected' ||
        rawStatus === 'failed' ||
        ordStatus === 'cancelled' ||
        ordStatus === 'refunded';
      return !isVerified && !isRejected;
    });
  }, [orders]);

  const activeOrdersCount = useMemo(() => orders.filter((o) => !o.is_archived_by_admin).length, [orders]);
  const archivedOrdersCount = useMemo(() => orders.filter((o) => !!o.is_archived_by_admin).length, [orders]);

  // Determine if an order is eligible for permanent deletion (unpaid Pending Confirmation orders only)
  const canPermanentlyDeleteOrder = (ord: any): boolean => {
    const rawStatus = String(ord?.status || '').trim().toLowerCase();
    const isPendingStatus =
      rawStatus === 'pending_confirmation' ||
      rawStatus === 'order_placed' ||
      rawStatus === 'pending';
    if (!isPendingStatus) return false;

    const pay = ord?.payment_records?.[0] || {};
    const payStatus = String(ord?.payment_status || ord?.paymentStatus || pay?.payment_status || '')
      .trim()
      .toLowerCase();
    const protectedPayStatuses = ['verified', 'paid', 'completed', 'refunded'];
    if (protectedPayStatuses.includes(payStatus)) return false;

    if (
      Array.isArray(ord?.payment_records) &&
      ord.payment_records.some((pr: any) =>
        protectedPayStatuses.includes(String(pr?.payment_status || '').trim().toLowerCase())
      )
    ) {
      return false;
    }

    return true;
  };

  // Filtered orders with active/archived separation, all statuses & multi-field search
  const filteredOrders = useMemo(() => {
    return orders.filter((ord) => {
      const isArchived = !!ord.is_archived_by_admin;
      if (orderViewMode === 'active' && isArchived) return false;
      if (orderViewMode === 'archived' && !isArchived) return false;

      const statusMatch =
        orderStatusFilter === 'all' ||
        normalizeOrderStatus(ord.status) === normalizeOrderStatus(orderStatusFilter);

      const q = orderSearchQuery.trim().toLowerCase();
      const itemNames = Array.isArray(ord.order_items)
        ? ord.order_items.map((it: any) => String(it.product_name || '')).join(' ').toLowerCase()
        : '';
      const searchMatch =
        !q ||
        (ord.order_number || '').toLowerCase().includes(q) ||
        (ord.customer_email || '').toLowerCase().includes(q) ||
        (ord.guest_email || '').toLowerCase().includes(q) ||
        (ord.shipping_address?.email || '').toLowerCase().includes(q) ||
        (ord.customer_name || '').toLowerCase().includes(q) ||
        (ord.customer_phone || '').toLowerCase().includes(q) ||
        (ord.tracking_number || '').toLowerCase().includes(q) ||
        (ord.carrier || '').toLowerCase().includes(q) ||
        (ord.shipping_address?.fullName || '').toLowerCase().includes(q) ||
        (ord.shipping_address?.phone || '').toLowerCase().includes(q) ||
        (ord.shipping_address?.city || '').toLowerCase().includes(q) ||
        itemNames.includes(q);

      return statusMatch && searchMatch;
    });
  }, [orders, orderStatusFilter, orderSearchQuery, orderViewMode]);

  const totalOrderPages = Math.max(1, Math.ceil(filteredOrders.length / ordersPageSize));
  const safeOrdersPage = Math.min(ordersPage, totalOrderPages);
  const paginatedOrders = useMemo(() => {
    const startIdx = (safeOrdersPage - 1) * ordersPageSize;
    return filteredOrders.slice(startIdx, startIdx + ordersPageSize);
  }, [filteredOrders, safeOrdersPage, ordersPageSize]);

  useEffect(() => {
    setOrdersPage(1);
  }, [orderSearchQuery, orderStatusFilter, orderViewMode, ordersPageSize]);

  const hasValidProductGst = (p: Product) =>
    typeof p.gstRate === 'number' && Number.isFinite(p.gstRate) && p.gstRate >= 0 && p.gstRate <= 100;

  const missingGstProducts = useMemo(() => {
    return products.filter((p) => !hasValidProductGst(p));
  }, [products]);

  // Filtered products
  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      const catMatch = productCategoryFilter === 'all' || p.category === productCategoryFilter;
      const isProdActive = p.isActive !== false;
      const visibilityMatch =
        productVisibilityFilter === 'all' ||
        (productVisibilityFilter === 'active' && isProdActive) ||
        (productVisibilityFilter === 'archived' && !isProdActive);
      const gstConfigured = hasValidProductGst(p);
      const gstMatch =
        productGstFilter === 'all' ||
        (productGstFilter === 'missing_gst' && !gstConfigured) ||
        (productGstFilter === 'configured_gst' && gstConfigured);
      const q = productSearchQuery.toLowerCase();
      const searchMatch =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q) ||
        (p.sku || '').toLowerCase().includes(q);
      return catMatch && visibilityMatch && gstMatch && searchMatch;
    });
  }, [products, productCategoryFilter, productVisibilityFilter, productGstFilter, productSearchQuery]);

  // Filtered customers
  const filteredCustomers = useMemo(() => {
    const q = customerSearchQuery.toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        (c.full_name || '').toLowerCase().includes(q) ||
        (c.email || '').toLowerCase().includes(q) ||
        (c.phone || '').toLowerCase().includes(q)
    );
  }, [customers, customerSearchQuery]);

  // Filtered payment records (Google Pay & PhonePe UPI only)
  const filteredPaymentOrders = useMemo(() => {
    return orders.filter((ord) => {
      const pay = ord.payment_records?.[0] || {};
      const method = (ord.paymentMethod || pay.payment_method || '').toLowerCase();
      const rawStatus = (pay.payment_status || ord.paymentStatus || '').toLowerCase();
      const orderStatus = (ord.status || '').toLowerCase();
      
      const isVerified = rawStatus === 'verified' || orderStatus === 'confirmed' || orderStatus === 'processing' || orderStatus === 'shipped' || orderStatus === 'delivered';
      const isRejected = rawStatus === 'rejected' || rawStatus === 'failed' || orderStatus === 'cancelled';
      const isPending = !isVerified && !isRejected;

      // 1. Filter by Checkout / Payment Method (WhatsApp Checkout & historical UPI methods)
      const isWhatsapp =
        method.includes('whatsapp') ||
        (!method && !(pay.transaction_reference || ord.transactionReference));
      if (paymentGatewayFilter === 'whatsapp') {
        if (!isWhatsapp) return false;
      } else if (paymentGatewayFilter === 'all_upi') {
        if (!method.includes('upi') && !method.includes('universal')) return false;
      } else if (paymentGatewayFilter === 'gpay') {
        if (!method.includes('gpay')) return false;
      } else if (paymentGatewayFilter === 'phonepe') {
        if (!method.includes('phonepe')) return false;
      } else if (paymentGatewayFilter === 'paytm') {
        if (!method.includes('paytm')) return false;
      } else if (paymentGatewayFilter === 'bhim') {
        if (!method.includes('bhim')) return false;
      } else if (paymentGatewayFilter === 'other') {
        if (
          isWhatsapp ||
          method.includes('gpay') ||
          method.includes('phonepe') ||
          method.includes('paytm') ||
          method.includes('bhim')
        )
          return false;
      }

      // 2. Filter by Payment Status
      if (paymentStatusFilter === 'pending_verification') {
        if (!isPending) return false;
      } else if (paymentStatusFilter === 'verified') {
        if (!isVerified) return false;
      } else if (paymentStatusFilter === 'rejected') {
        if (!isRejected) return false;
      }

      // 3. Search filter by Order ID, Customer Name, Email, or UTR number
      if (paymentSearchQuery.trim()) {
        const q = paymentSearchQuery.toLowerCase().trim();
        const orderNum = (ord.order_number || ord.id || '').toLowerCase();
        const custName = (ord.shipping_address?.fullName || ord.customer_name || '').toLowerCase();
        const email = (ord.guest_email || ord.user_id || '').toLowerCase();
        const utr = (pay.transaction_reference || ord.transactionReference || '').toLowerCase();
        if (!orderNum.includes(q) && !custName.includes(q) && !email.includes(q) && !utr.includes(q)) {
          return false;
        }
      }

      return true;
    });
  }, [orders, paymentGatewayFilter, paymentStatusFilter, paymentSearchQuery]);

  // Filtered inventory products
  const filteredInventoryProducts = useMemo(() => {
    return products.filter((p) => {
      const q = inventorySearchQuery.toLowerCase();
      const matchSearch =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q);
      if (!matchSearch) return false;
      if (inventoryFilter === 'low') return p.stockCount > 0 && p.stockCount <= 5;
      if (inventoryFilter === 'out') return p.stockCount === 0;
      return true;
    });
  }, [products, inventorySearchQuery, inventoryFilter]);

  // Real Dynamic Analytics Computations
  const periodRevenueStats = useMemo(() => {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const weekStart = Date.now() - 7 * 86400000;
    const monthStart = Date.now() - 30 * 86400000;
    const yearStart = new Date(now.getFullYear(), 0, 1).getTime();

    let todayRev = 0;
    let weekRev = 0;
    let monthRev = 0;
    let yearRev = 0;

    for (const o of orders) {
      if (o.status === 'cancelled' || o.status === 'refunded') continue;
      const amt = Number(o.total_amount || 0);
      const t = new Date(o.created_at || Date.now()).getTime();
      if (t >= todayStart) todayRev += amt;
      if (t >= weekStart) weekRev += amt;
      if (t >= monthStart) monthRev += amt;
      if (t >= yearStart) yearRev += amt;
    }

    return { todayRev, weekRev, monthRev, yearRev };
  }, [orders]);

  // Dynamic daily trajectory for 7 days
  const dailyTrajectory = useMemo(() => {
    const daysCount = 7;
    const days = [];
    const now = new Date();
    for (let i = daysCount - 1; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(d.getDate() - i);
      const dateStr = d.toISOString().split('T')[0];
      const dayLabel = i === 0 ? 'Today' : d.toLocaleDateString('en-US', { weekday: 'short' });
      days.push({ dateStr, dayLabel, total: 0, orderCount: 0 });
    }

    for (const o of orders) {
      if (o.status === 'cancelled' || o.status === 'refunded') continue;
      const oDate = (o.created_at || new Date().toISOString()).split('T')[0];
      const slot = days.find((d) => d.dateStr === oDate);
      if (slot) {
        slot.total += Number(o.total_amount || 0);
        slot.orderCount += 1;
      }
    }
    return days;
  }, [orders]);

  // Dynamic Top Selling Products
  const topSellingProducts = useMemo(() => {
    const salesMap = new Map<
      string,
      { id: string; name: string; category: string; price: number; unitsSold: number; revenue: number; stockCount: number }
    >();

    for (const o of orders) {
      if (o.status === 'cancelled' || o.status === 'refunded') continue;
      const items = o.order_items || o.items || [];
      for (const it of items) {
        const pid = it.product_id || it.id || it.product_name;
        const matchingProd = products.find((p) => p.id === it.product_id || p.name === it.product_name);
        const existing = salesMap.get(pid) || {
          id: pid,
          name: it.product_name || matchingProd?.name || 'Product',
          category: matchingProd?.category || 'General',
          price: Number(it.unit_price || matchingProd?.price || 0),
          unitsSold: 0,
          revenue: 0,
          stockCount: matchingProd?.stockCount ?? 10,
        };
        const qty = Number(it.quantity || 1);
        existing.unitsSold += qty;
        existing.revenue += Number(it.total_price || it.unit_price * qty || 0);
        salesMap.set(pid, existing);
      }
    }

    return Array.from(salesMap.values())
      .sort((a, b) => b.unitsSold - a.unitsSold)
      .slice(0, 5);
  }, [orders, products]);

  // Dynamic Department Sales Breakdown
  const categoryRevenueBreakdown = useMemo(() => {
    const catMap = new Map<string, number>();
    let totalItemSales = 0;

    for (const o of orders) {
      if (o.status === 'cancelled' || o.status === 'refunded') continue;
      const items = o.order_items || o.items || [];
      for (const it of items) {
        const matchingProd = products.find((p) => p.id === it.product_id || p.name === it.product_name);
        const catName = matchingProd?.category || 'General Catalog';
        const rev = Number(it.total_price || it.unit_price * (it.quantity || 1) || 0);
        catMap.set(catName, (catMap.get(catName) || 0) + rev);
        totalItemSales += rev;
      }
    }

    const colors = ['bg-amber-500', 'bg-blue-500', 'bg-purple-500', 'bg-amber-500', 'bg-amber-500'];
    return Array.from(catMap.entries()).map(([name, total], idx) => ({
      name,
      total,
      percentage: totalItemSales > 0 ? Math.round((total / totalItemSales) * 100) : 0,
      color: colors[idx % colors.length],
    }));
  }, [orders, products]);

  // Sync selectedOrderDetails into tracking & update forms
  useEffect(() => {
    if (selectedOrderDetails) {
      setCarrierInput(selectedOrderDetails.carrier || 'Shop Cart Express');
      setTrackingNumberInput(selectedOrderDetails.tracking_number || '');
      if (selectedOrderDetails.estimated_delivery_date) {
        try {
          const d = new Date(selectedOrderDetails.estimated_delivery_date);
          setEstDeliveryDateInput(d.toISOString().slice(0, 10));
        } catch {
          setEstDeliveryDateInput('');
        }
      } else {
        setEstDeliveryDateInput('');
      }
      setUpdateStatusInput(normalizeOrderStatus(selectedOrderDetails.status));
      setUpdateTitleInput('');
      setUpdateLocationInput('');
      setUpdateDescriptionInput('');
    }
  }, [selectedOrderDetails]);

  // Order Status Update (supports all 8 canonical statuses)
  const handleUpdateOrderStatus = async (orderId: string, newStatus: string) => {
    try {
      const canonicalStatus = normalizeOrderStatus(newStatus);
      if (canonicalStatus === 'cancelled') {
        const found = orders.find((o) => o.id === orderId || o.order_number === orderId);
        if (found) {
          setAdminCancellingOrder(found);
          setAdminCancellationReason('Cancelled by store administrator');
          setAdminCancellationNotes('');
          return;
        }
      }

      const res = await updateOrderStatus(orderId, canonicalStatus);
      if (res.success) {
        showToast(res.message, 'success');
        loadAdminData();
        if (
          selectedOrderDetails &&
          (selectedOrderDetails.id === orderId || selectedOrderDetails.order_number === orderId)
        ) {
          setSelectedOrderDetails((prev: any) => ({
            ...prev,
            status: canonicalStatus,
            shipment_updates: res.updatedOrder?.shipment_updates || prev.shipment_updates,
            status_history: res.updatedOrder?.status_history || prev.status_history,
          }));
        }
      } else {
        showToast(res.message, 'error');
      }
    } catch (err: any) {
      showToast(err.message || 'Failed to update order status', 'error');
    }
  };

  const handleConfirmAdminCancel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminCancellingOrder) return;
    const combinedReason = `${adminCancellationReason}${
      adminCancellationNotes.trim() ? ` · ${adminCancellationNotes.trim()}` : ''
    }`;
    setIsSubmittingAdminCancel(true);
    try {
      const res = await cancelOrderByAdmin(
        adminCancellingOrder.id || adminCancellingOrder.order_number,
        combinedReason
      );
      if (res.success) {
        showToast(`Order #${adminCancellingOrder.order_number} marked as Cancelled.`, 'success');
        setAdminCancellingOrder(null);
        loadAdminData();
        if (
          selectedOrderDetails &&
          (selectedOrderDetails.id === adminCancellingOrder.id ||
            selectedOrderDetails.order_number === adminCancellingOrder.order_number)
        ) {
          setSelectedOrderDetails((prev: any) => ({
            ...prev,
            status: 'cancelled',
            cancellation_reason: combinedReason,
            cancelled_at: new Date().toISOString(),
            cancelled_by: 'admin',
          }));
        }
      } else {
        showToast(res.message || 'Failed to cancel order', 'error');
      }
    } catch (err: any) {
      showToast(err.message || 'Error cancelling order', 'error');
    } finally {
      setIsSubmittingAdminCancel(false);
    }
  };

  const handleConfirmAdminArchive = async () => {
    if (!adminArchivingOrder) return;
    setIsSubmittingAdminArchive(true);
    const nextArchiveState = !Boolean(adminArchivingOrder.is_archived_by_admin);
    try {
      const res = await archiveAdminOrder(
        adminArchivingOrder.id || adminArchivingOrder.order_number,
        nextArchiveState
      );
      if (res.success) {
        showToast(
          nextArchiveState
            ? `Order #${adminArchivingOrder.order_number} archived. Financial records preserved.`
            : `Order #${adminArchivingOrder.order_number} restored to active pipeline.`,
          'success'
        );
        setAdminArchivingOrder(null);
        loadAdminData();
        if (
          selectedOrderDetails &&
          (selectedOrderDetails.id === adminArchivingOrder.id ||
            selectedOrderDetails.order_number === adminArchivingOrder.order_number)
        ) {
          setSelectedOrderDetails((prev: any) => ({ ...prev, is_archived_by_admin: nextArchiveState }));
        }
      } else {
        showToast(res.message || 'Failed to update archive status', 'error');
      }
    } catch (err: any) {
      showToast(err.message || 'Error updating archive status', 'error');
    } finally {
      setIsSubmittingAdminArchive(false);
    }
  };

  const handleConfirmPermanentDeleteOrder = async () => {
    if (!adminDeletingOrder) return;
    setIsSubmittingAdminDelete(true);
    try {
      const res = await deleteAdminPendingOrder(
        adminDeletingOrder.id || adminDeletingOrder.order_number
      );
      if (res.success) {
        showToast(
          res.message || `Pending order #${adminDeletingOrder.order_number} permanently deleted.`,
          'success'
        );
        if (
          selectedOrderDetails &&
          (selectedOrderDetails.id === adminDeletingOrder.id ||
            selectedOrderDetails.order_number === adminDeletingOrder.order_number)
        ) {
          setSelectedOrderDetails(null);
        }
        setAdminDeletingOrder(null);
        loadAdminData();
      } else {
        showToast(res.message || 'Unable to permanently delete this order.', 'error');
      }
    } catch (err: any) {
      showToast(err.message || 'Error deleting pending order', 'error');
    } finally {
      setIsSubmittingAdminDelete(false);
    }
  };

  const handleSaveAdminNotes = async (orderId: string, notes: string) => {
    setIsSavingOrderNotes(true);
    try {
      const found = orders.find((o) => o.id === orderId || o.order_number === orderId);
      const curStatus = found ? normalizeOrderStatus(found.status) : 'processing';
      const res = await updateOrderStatus(orderId, curStatus, { adminNotes: notes });
      if (res.success) {
        showToast('Internal admin notes saved!', 'success');
        loadAdminData();
        if (
          selectedOrderDetails &&
          (selectedOrderDetails.id === orderId || selectedOrderDetails.order_number === orderId)
        ) {
          setSelectedOrderDetails((prev: any) => ({
            ...prev,
            admin_notes: notes,
            status_history: res.updatedOrder?.status_history || prev.status_history,
          }));
        }
        setOrderNotesDrawerOrder(null);
      } else {
        showToast(res.message || 'Failed to save notes', 'error');
      }
    } catch (err: any) {
      showToast(err.message || 'Error saving notes', 'error');
    } finally {
      setIsSavingOrderNotes(false);
    }
  };

  // Logistics & Tracking Update Handler
  const handleSaveTracking = async () => {
    if (!selectedOrderDetails) return;
    if (!trackingNumberInput.trim()) {
      showToast('Please enter a tracking number', 'error');
      return;
    }

    setIsSavingTracking(true);
    try {
      const orderId = selectedOrderDetails.id || selectedOrderDetails.order_number;
      const res = await updateOrderTracking(orderId, {
        trackingNumber: trackingNumberInput.trim(),
        carrier: carrierInput.trim(),
        estimatedDeliveryDate: estDeliveryDateInput ? new Date(estDeliveryDateInput).toISOString() : null,
      });

      if (res.success) {
        showToast('Tracking and delivery information updated in Supabase!', 'success');
        setSelectedOrderDetails((prev: any) => ({
          ...prev,
          tracking_number: trackingNumberInput.trim(),
          carrier: carrierInput.trim(),
          estimated_delivery_date: estDeliveryDateInput
            ? new Date(estDeliveryDateInput).toISOString()
            : prev.estimated_delivery_date,
        }));
        loadAdminData();
      } else {
        showToast(res.message, 'error');
      }
    } finally {
      setIsSavingTracking(false);
    }
  };

  // Add Shipment Update Handler
  const handlePublishShipmentUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrderDetails) return;
    if (!updateTitleInput.trim()) {
      showToast('Please provide an update title (e.g. Arrived at Sort Hub)', 'error');
      return;
    }

    setIsPublishingUpdate(true);
    try {
      const orderId = selectedOrderDetails.id || selectedOrderDetails.order_number;
      const res = await addShipmentUpdate(orderId, {
        status: updateStatusInput,
        title: updateTitleInput.trim(),
        location: updateLocationInput.trim() || undefined,
        description: updateDescriptionInput.trim() || undefined,
      });

      if (res.success) {
        showToast('Shipment update published and synced with customer timeline!', 'success');
        const newEvent: ShipmentUpdate = res.update || {
          id: `upd-${Date.now()}`,
          status: updateStatusInput,
          title: updateTitleInput.trim(),
          location: updateLocationInput.trim(),
          description: updateDescriptionInput.trim(),
          timestamp: new Date().toISOString(),
        };
        setSelectedOrderDetails((prev: any) => ({
          ...prev,
          status: updateStatusInput,
          shipment_updates: [...(prev.shipment_updates || []), newEvent],
        }));
        setUpdateTitleInput('');
        setUpdateLocationInput('');
        setUpdateDescriptionInput('');
        loadAdminData();
      } else {
        showToast(res.message, 'error');
      }
    } finally {
      setIsPublishingUpdate(false);
    }
  };

  // UPI Payment Verification Handler (Reconciles 12-digit UTR with merchant bank ledger)
  const handleVerifyPendingPayment = async () => {
    if (!verifyingOrder) return;
    setIsProcessingVerify(true);
    const verifiedAt = new Date().toISOString();
    const verifiedBy = user?.email || 'admin@shopcart.com';
    const auditNotes = adminNotes.trim() || 'Verified against merchant bank statement.';

    try {
      if (isSupabaseConfigured()) {
        // Authoritative server-side verification endpoint (service_role)
        const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
        const res = await fetch('/api/admin/verify-payment', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            orderId: verifyingOrder.id,
            orderNumber: verifyingOrder.order_number,
            paymentRecordId: verifyingOrder.payment_records?.[0]?.id,
            notes: auditNotes,
          }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(json?.error || `Server verification failed (HTTP ${res.status})`);
        }
      } else {
        const local = JSON.parse(localStorage.getItem('shopcart_orders') || '[]');
        const updated = local.map((o: any) => {
          if (o.id === verifyingOrder.id || o.order_number === verifyingOrder.order_number) {
            return {
              ...o,
              status: 'confirmed',
              paymentStatus: 'verified',
              payment_records: [
                {
                  id: `pay-${Date.now()}`,
                  payment_status: 'verified',
                  payment_method: o.paymentMethod || 'gpay_upi',
                  amount: o.total_amount,
                  transaction_reference: o.transactionReference,
                  verified_at: verifiedAt,
                  verified_by: verifiedBy,
                },
              ],
            };
          }
          return o;
        });
        localStorage.setItem('shopcart_orders', JSON.stringify(updated));
      }

      if (
        selectedOrderDetails &&
        (selectedOrderDetails.id === verifyingOrder.id ||
          (verifyingOrder.order_number && selectedOrderDetails.order_number === verifyingOrder.order_number))
      ) {
        setSelectedOrderDetails((prev: any) => ({
          ...prev,
          status:
            prev.status === 'order_placed' || prev.status === 'pending'
              ? 'confirmed'
              : prev.status,
          paymentStatus: 'verified',
          payment_status: 'verified',
          verified_at: verifiedAt,
          verified_by: verifiedBy,
        }));
      }

      showToast(
        `Payment verified! Order #${verifyingOrder.order_number || verifyingOrder.id} verified & confirmed.`,
        'success'
      );
      setVerifyingOrder(null);
      setAdminNotes('');
      loadAdminData();
    } catch (err: any) {
      showToast(err.message || 'Payment verification failed', 'error');
    } finally {
      setIsProcessingVerify(false);
    }
  };

  // Refund Order & Payment Handler
  const handleRefundOrder = async (orderId: string, orderNumber?: string) => {
    const confirmed = window.confirm(
      `Issue refund for Order #${orderNumber || orderId}?\nThis will update both the order status and payment status to "Refunded".`
    );
    if (!confirmed) return;

    try {
      if (isSupabaseConfigured()) {
        const targetId = orderId || orderNumber || selectedOrderDetails?.order_number;
        const statusHeaders = await getAuthHeaders({ 'Content-Type': 'application/json' });
        const res = await fetch(`/api/admin/orders/${encodeURIComponent(targetId)}/status`, {
          method: 'PATCH',
          headers: statusHeaders,
          body: JSON.stringify({
            status: 'refunded',
            note: 'Order refunded by administrator',
            location: 'Shopcart Accounts & Audit',
          }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(json?.error || `Failed to refund order (HTTP ${res.status})`);
        }
      } else {
        const local = JSON.parse(localStorage.getItem('shopcart_orders') || '[]');
        const updated = local.map((o: any) =>
          o.id === orderId || o.order_number === orderId
            ? { ...o, status: 'refunded', paymentStatus: 'refunded' }
            : o
        );
        localStorage.setItem('shopcart_orders', JSON.stringify(updated));
      }

      showToast(`Order #${orderNumber || orderId} marked as Refunded`, 'success');
      if (
        selectedOrderDetails &&
        (selectedOrderDetails.id === orderId || selectedOrderDetails.order_number === orderId)
      ) {
        setSelectedOrderDetails((prev: any) => ({
          ...prev,
          status: 'refunded',
          paymentStatus: 'refunded',
        }));
      }
      loadAdminData();
    } catch (err: any) {
      showToast(err.message || 'Failed to refund order', 'error');
    }
  };

  // Add Product Handler
  const handleCreateProductSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prodForm.name.trim() || !prodForm.brand.trim()) {
      showToast('Please provide product name and brand', 'error');
      return;
    }

    const parsedGstRate =
      prodForm.gstRate === '' || prodForm.gstRate === null || prodForm.gstRate === undefined
        ? null
        : Number(prodForm.gstRate);

    if (parsedGstRate === null || !Number.isFinite(parsedGstRate) || parsedGstRate < 0 || parsedGstRate > 100) {
      showToast('Please select an explicit GST slab (0%, 5%, 12%, 18%, or 28%) before saving this product.', 'error');
      return;
    }

    try {
      const cleanImages = prodImages.filter(Boolean);
      const res = await createAdminProduct(
        {
          name: prodForm.name.trim(),
          brand: prodForm.brand.trim(),
          sku: prodForm.sku.trim() || undefined,
          category: prodForm.category,
          price: Number(prodForm.price),
          originalPrice: Number(prodForm.originalPrice),
          gstRate: parsedGstRate !== null && Number.isFinite(parsedGstRate) ? parsedGstRate : null,
          discountPercentage: Number(prodForm.discountPercentage),
          badge: prodForm.badge,
          shortDescription: prodForm.shortDescription || 'Curated premium product by Shop Cart.',
          fullDescription: prodForm.fullDescription || 'Crafted with precision and premium materials.',
          specs: parseSpecsText(prodForm.specsText),
          colors: parseColorsText(prodForm.colorsText),
          sizes: parseSizesText(prodForm.sizesText),
          isActive: prodForm.isActive,
          isFeatured: prodForm.isFeatured,
          isBestSeller: prodForm.isBestSeller,
          isSpecialOffer: prodForm.isSpecialOffer,
          visualType: prodForm.visualType as any,
          images: cleanImages,
          image: cleanImages[0] || undefined,
        },
        Number(prodForm.stockCount)
      );

      if (res.success && res.product) {
        showToast(`Product "${res.product.name}" created with ${res.product.gstRate}% GST and synced with Supabase!`, 'success');
        setProducts((prev) => [res.product!, ...prev.filter((p) => p.id !== res.product!.id)]);
        setIsAddProductOpen(false);
        setProdImages(['', '', '', '']);
        setProdForm({
          name: '',
          brand: '',
          sku: '',
          category: 'Electronics',
          price: 1999,
          originalPrice: 2499,
          gstRate: '',
          discountPercentage: 23,
          stockCount: 15,
          visualType: 'headphones',
          badge: 'New',
          shortDescription: '',
          fullDescription: '',
          specsText: '',
          colorsText: 'Black, Silver',
          sizesText: '',
          isActive: true,
          isFeatured: false,
          isBestSeller: false,
          isSpecialOffer: false,
        });
        window.dispatchEvent(new CustomEvent('shopcart-products-updated'));
        loadAdminData();
      } else if (res.success) {
        showToast(`Product "${prodForm.name}" created and synced with Supabase!`, 'success');
        setIsAddProductOpen(false);
        setProdImages(['', '', '', '']);
        setProdForm({
          name: '',
          brand: '',
          sku: '',
          category: 'Electronics',
          price: 1999,
          originalPrice: 2499,
          gstRate: '',
          discountPercentage: 23,
          stockCount: 15,
          visualType: 'headphones',
          badge: 'New',
          shortDescription: '',
          fullDescription: '',
          specsText: '',
          colorsText: 'Black, Silver',
          sizesText: '',
          isActive: true,
          isFeatured: false,
          isBestSeller: false,
          isSpecialOffer: false,
        });
        window.dispatchEvent(new CustomEvent('shopcart-products-updated'));
        loadAdminData();
      } else {
        showToast(res.error || 'Failed to create product in database', 'error');
      }
    } catch (err: any) {
      showToast(err.message || 'Error saving product', 'error');
    }
  };

  // Edit Product Handler
  const handleUpdateProductSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProduct) return;

    const rawEditGst = editingProduct.gstRate as any;
    const parsedEditGstRate =
      rawEditGst === undefined || rawEditGst === null || rawEditGst === ''
        ? null
        : Number(rawEditGst);

    if (parsedEditGstRate === null || !Number.isFinite(parsedEditGstRate) || parsedEditGstRate < 0 || parsedEditGstRate > 100) {
      showToast('Please enter or select a valid GST rate (0% to 100%, e.g. 0, 5, 12, 18, 28) for this product.', 'error');
      return;
    }

    try {
      const cleanImages = editingProductImages.filter(Boolean);
      const res = await updateAdminProduct(
        editingProduct.id,
        {
          name: editingProduct.name,
          brand: editingProduct.brand,
          sku: editingProduct.sku?.trim() || undefined,
          category: editingProduct.category,
          price: Number(editingProduct.price),
          originalPrice: Number(editingProduct.originalPrice),
          gstRate: parsedEditGstRate,
          discountPercentage: Number(editingProduct.discountPercentage),
          badge: editingProduct.badge,
          shortDescription: editingProduct.shortDescription,
          fullDescription: editingProduct.fullDescription,
          specs: parseSpecsText(editSpecsText),
          colors: parseColorsText(editColorsText),
          sizes: parseSizesText(editSizesText),
          isActive: editingProduct.isActive !== false,
          isFeatured: Boolean(editingProduct.isFeatured),
          isBestSeller: Boolean(editingProduct.isBestSeller),
          isSpecialOffer: Boolean(editingProduct.isSpecialOffer),
          visualType: editingProduct.visualType,
          images: cleanImages,
          image: cleanImages[0] || undefined,
        },
        Number(editingProduct.stockCount)
      );

      if (res.success && res.product) {
        showToast(`Product "${res.product.name}" updated (${res.product.gstRate}% GST saved to Supabase)!`, 'success');
        setProducts((prev) => prev.map((p) => (p.id === editingProduct.id ? res.product! : p)));
        setEditingProduct(null);
        setEditingProductImages(['', '', '', '']);
        window.dispatchEvent(new CustomEvent('shopcart-products-updated'));
        loadAdminData();
      } else {
        showToast(res.error || 'Failed to update product in Supabase', 'error');
      }
    } catch (err: any) {
      showToast(err.message || 'Error updating product', 'error');
    }
  };

  // Archive / Unarchive Product Handler
  const handleToggleProductActive = async (prod: Product) => {
    const nextActive = prod.isActive === false;
    try {
      const res = await toggleAdminProductActive(prod.id, nextActive);
      if (res.success) {
        setProducts((prev) =>
          prev.map((p) => (p.id === prod.id ? { ...p, isActive: nextActive } : p))
        );
        showToast(
          nextActive
            ? `Product "${prod.name}" restored to storefront.`
            : `Product "${prod.name}" archived and hidden from storefront.`,
          'success'
        );
        window.dispatchEvent(new CustomEvent('shopcart-products-updated'));
      } else {
        showToast(res.error || 'Failed to update product visibility', 'error');
      }
    } catch (err: any) {
      showToast(err.message || 'Error updating product visibility', 'error');
    }
  };

  // Delete Product Handler
  const handleConfirmDeleteProduct = async () => {
    if (!deletingProductId) return;
    try {
      const res = await deleteAdminProduct(deletingProductId);
      if (res.success) {
        showToast('Product removed from catalog', 'success');
        setProducts((prev) => prev.filter((p) => p.id !== deletingProductId));
        setDeletingProductId(null);
        window.dispatchEvent(new CustomEvent('shopcart-products-updated'));
        loadAdminData();
      } else {
        showToast(res.error || 'Failed to delete product', 'error');
      }
    } catch (err: any) {
      showToast(err.message || 'Error deleting product', 'error');
    }
  };

  // Quick Stock Adjustment
  const handleStockAdjust = async (productId: string, delta: number) => {
    const prod = products.find((p) => p.id === productId);
    if (!prod) return;
    const newStock = Math.max(0, prod.stockCount + delta);

    try {
      await updateAdminStock(productId, newStock);
      setProducts((prev) =>
        prev.map((p) => (p.id === productId ? { ...p, stockCount: newStock, inStock: newStock > 0 } : p))
      );
      showToast(`Stock updated to ${newStock} units`, 'info');
    } catch (err: any) {
      showToast(err.message || 'Failed to update stock', 'error');
    }
  };

  // Custom Restock Submit
  const handleSaveRestock = async () => {
    if (!restockProduct) return;
    setIsSavingRestock(true);
    try {
      const newStock = Math.max(0, restockProduct.stockCount + Number(restockAmount));
      await updateAdminStock(restockProduct.id, newStock);
      setProducts((prev) =>
        prev.map((p) => (p.id === restockProduct.id ? { ...p, stockCount: newStock, inStock: newStock > 0 } : p))
      );
      showToast(`Restocked ${restockProduct.name}. New level: ${newStock} units`, 'success');
      setRestockProduct(null);
    } catch (err: any) {
      showToast(err.message || 'Restock failed', 'error');
    } finally {
      setIsSavingRestock(false);
    }
  };

  // Add Category Handler (duplicate-safe)
  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = newCatName.trim();
    if (!trimmedName) return;

    const slug = (newCatSlug.trim() || trimmedName.toLowerCase().replace(/[^a-z0-9]+/g, '-')).toLowerCase();
    const isDuplicate = categories.some(
      (c: any) =>
        String(c.name || '').trim().toLowerCase() === trimmedName.toLowerCase() ||
        String(c.slug || '').trim().toLowerCase() === slug
    );
    if (isDuplicate) {
      showToast(`Category "${trimmedName}" already exists.`, 'error');
      return;
    }

    const newCat = {
      id: `cat-${Date.now()}`,
      name: trimmedName,
      slug,
      description: newCatDesc.trim() || 'Curated collection',
      icon: 'LayoutGrid',
      count: 0,
    };

    if (isSupabaseConfigured()) {
      const { error } = await supabase.from('categories').insert({
        id: newCat.id,
        name: newCat.name,
        slug: newCat.slug,
        description: newCat.description,
        icon: newCat.icon,
      });
      if (error) {
        showToast(error.message || 'Could not create category.', 'error');
        return;
      }
    }

    setCategories((prev) => [...prev, newCat]);
    setIsAddCategoryOpen(false);
    setNewCatName('');
    setNewCatSlug('');
    setNewCatDesc('');
    showToast(`Category "${newCat.name}" created!`, 'success');
  };

  // Edit Category Handler
  const handleUpdateCategorySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCategory || !editCatName.trim()) return;

    const slug = editCatSlug.trim() || editCatName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const updated = {
      name: editCatName.trim(),
      slug,
      description: editCatDesc.trim(),
    };

    if (isSupabaseConfigured()) {
      await supabase
        .from('categories')
        .update(updated)
        .eq('id', editingCategory.id);
    }

    setCategories((prev) =>
      prev.map((c) => (c.id === editingCategory.id ? { ...c, ...updated } : c))
    );
    setEditingCategory(null);
    showToast(`Category "${updated.name}" updated in catalog!`, 'success');
  };

  // Delete Category Handler
  const handleDeleteCategory = async (cat: any) => {
    const countInCat = products.filter(
      (p) => p.category === cat.name || (p as any).category_id === cat.id
    ).length;

    if (countInCat > 0) {
      showToast(
        `Cannot delete "${cat.name}": ${countInCat} active products belong to this category. Please reassign or delete them first.`,
        'error'
      );
      setDeletingCategory(null);
      return;
    }

    if (isSupabaseConfigured()) {
      const { error } = await supabase.from('categories').delete().eq('id', cat.id);
      if (error) {
        showToast('Failed to delete category: ' + error.message, 'error');
        setDeletingCategory(null);
        return;
      }
    }

    setCategories((prev) => prev.filter((c) => c.id !== cat.id));
    setDeletingCategory(null);
    showToast(`Category "${cat.name}" removed from catalog`, 'info');
  };

  // Reject Payment Handler (Rejects invalid/fraudulent UTR references with reasons)
  const handleRejectPendingPayment = async () => {
    const targetOrder = rejectingOrder || verifyingOrder;
    if (!targetOrder) return;
    setIsProcessingVerify(true);
    const reasonText = rejectionReason.trim() || adminNotes.trim() || '12-digit UTR not found in merchant bank ledger / unverified deposit';
    const rejectedAt = new Date().toISOString();
    const rejectedBy = user?.email || 'admin@shopcart.com';

    try {
      if (isSupabaseConfigured()) {
        // Authoritative server-side rejection endpoint (service_role)
        const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
        const res = await fetch('/api/admin/reject-payment', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            orderId: targetOrder.id,
            orderNumber: targetOrder.order_number,
            paymentRecordId: targetOrder.payment_records?.[0]?.id,
            reason: reasonText,
          }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(json?.error || `Payment rejection failed (HTTP ${res.status})`);
        }
      } else {
        const local = JSON.parse(localStorage.getItem('shopcart_orders') || '[]');
        const updated = local.map((o: any) => {
          if (o.id === targetOrder.id || o.order_number === targetOrder.order_number) {
            return {
              ...o,
              status: 'cancelled',
              paymentStatus: 'rejected',
              rejectionReason: reasonText,
              payment_records: (o.payment_records || []).map((p: any) => ({
                ...p,
                payment_status: 'rejected',
                rejection_reason: reasonText,
                rejected_at: rejectedAt,
                rejected_by: rejectedBy,
              })),
            };
          }
          return o;
        });
        localStorage.setItem('shopcart_orders', JSON.stringify(updated));
      }

      if (
        selectedOrderDetails &&
        (selectedOrderDetails.id === targetOrder.id ||
          (targetOrder.order_number && selectedOrderDetails.order_number === targetOrder.order_number))
      ) {
        setSelectedOrderDetails((prev: any) => ({
          ...prev,
          status: 'cancelled',
          paymentStatus: 'rejected',
          payment_status: 'rejected',
          rejection_reason: reasonText,
        }));
      }

      showToast(`Payment rejected for Order #${targetOrder.order_number || targetOrder.id}. Order marked Cancelled.`, 'info');
      setVerifyingOrder(null);
      setRejectingOrder(null);
      setAdminNotes('');
      setRejectionReason('');
      loadAdminData();
    } catch (err: any) {
      showToast(err.message || 'Payment rejection failed', 'error');
    } finally {
      setIsProcessingVerify(false);
    }
  };

  // Historical payment screenshot request handler

  // Request Replacement Screenshot Handler
  const handleSendScreenshotRequest = async () => {
    if (!requestingScreenshotOrder) return;
    setIsSendingScreenshotRequest(true);
    try {
      const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/admin/request-new-screenshot', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          orderNumber: requestingScreenshotOrder.order_number,
          orderId: requestingScreenshotOrder.id,
          paymentRecordId: requestingScreenshotOrder.payment_records?.[0]?.id,
          message: requestMessage.trim() || 'Please upload a clearer receipt screenshot showing full 12-digit UTR and transfer amount.',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        showToast(`Replacement receipt requested for Order #${requestingScreenshotOrder.order_number}`, 'success');
        setRequestingScreenshotOrder(null);
        setRequestMessage('');
        loadAdminData();
      } else {
        showToast(data.error || `Failed to send request (HTTP ${res.status})`, 'error');
      }
    } catch (err: any) {
      showToast(err.message || 'Error sending request', 'error');
    } finally {
      setIsSendingScreenshotRequest(false);
    }
  };

  // Admin Profile Save Handler
  const handleSaveAdminProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setIsSavingAdminProfile(true);
    try {
      if (isSupabaseConfigured()) {
        const ok = await updateCustomerProfile(user.id, {
          name: adminFullName.trim(),
          phone: adminPhone.trim(),
          avatar: adminAvatar.trim(),
        });
        if (ok) {
          await refreshProfile();
          showToast('Administrator profile updated in Supabase public.profiles!', 'success');
        } else {
          showToast('Failed to update administrator profile', 'error');
        }
      } else {
        showToast('Administrator profile saved locally', 'success');
      }
    } catch (err: any) {
      showToast(err.message || 'Profile update failed', 'error');
    } finally {
      setIsSavingAdminProfile(false);
    }
  };

  // Load Demo Videos & Reviews Moderation lists
  const loadAdminVideos = async () => {
    setIsLoadingVideos(true);
    try {
      const res = await fetchAdminVideos();
      setAdminVideos(res.videos || []);
      setVideoMigrationPending(Boolean(res.migrationPending));
      if (res.error && !res.migrationPending) {
        showToast(res.error, 'error');
      }
    } finally {
      setIsLoadingVideos(false);
    }
  };

  const loadAdminReviews = async () => {
    setIsLoadingReviews(true);
    try {
      const res = await fetchAdminReviews();
      setAdminReviews(res.reviews || []);
      if (res.error) {
        showToast(res.error, 'error');
      }
    } finally {
      setIsLoadingReviews(false);
    }
  };

  useEffect(() => {
    if (activeSection === 'videos') {
      loadAdminVideos();
    } else if (activeSection === 'reviews') {
      loadAdminReviews();
    }
  }, [activeSection]);

  const handleOpenCreateVideoModal = (initialMode: 'url' | 'upload' = 'url') => {
    const nextOrder =
      adminVideos.length > 0
        ? Math.max(...adminVideos.map((v) => Number(v.displayOrder || 0))) + 1
        : 1;
    setEditingVideo(null);
    setVideoInputMode(initialMode);
    setIsUploadingVideo(false);
    setVideoUploadProgress(0);
    setUploadedVideoFileName('');
    setVideoUploadError(null);
    setVideoUploadSuccess(null);
    setVideoForm({
      title: '',
      description: '',
      videoUrl: '',
      thumbnailUrl: '',
      productId: '',
      displayOrder: nextOrder,
      isActive: true,
    });
    setIsVideoModalOpen(true);
  };

  const handleOpenEditVideoModal = (vid: VideoItem) => {
    const parsedExisting = parseCleanVideoUrl(vid.videoUrl || '');
    setEditingVideo(vid);
    setVideoInputMode(parsedExisting.valid && parsedExisting.isNativeHosted ? 'upload' : 'url');
    setIsUploadingVideo(false);
    setVideoUploadProgress(0);
    setUploadedVideoFileName('');
    setVideoUploadError(null);
    setVideoUploadSuccess(null);
    setVideoForm({
      title: vid.title || '',
      description: vid.description || '',
      videoUrl: vid.videoUrl || '',
      thumbnailUrl: vid.thumbnailUrl || '',
      productId: vid.productId || '',
      displayOrder: Number.isFinite(Number(vid.displayOrder)) ? Number(vid.displayOrder) : 0,
      isActive: vid.isActive !== false,
    });
    setIsVideoModalOpen(true);
  };

  const handleUploadAdminVideoFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setVideoUploadError(null);
    setVideoUploadSuccess(null);
    setIsUploadingVideo(true);
    setVideoUploadProgress(2);

    const res = await uploadAdminVideoFile(file, (pct) => {
      setVideoUploadProgress(pct);
    });

    setIsUploadingVideo(false);

    if (!res.success || !res.url) {
      setVideoUploadProgress(0);
      const errMsg = res.error || 'Video upload failed.';
      setVideoUploadError(errMsg);
      showToast(errMsg, 'error');
      return;
    }

    setUploadedVideoFileName(file.name);
    setVideoUploadSuccess(`"${file.name}" uploaded to shopcart-videos. Click Publish Video to save.`);
    const derivedTitle = file.name
      .replace(/\.[^.]+$/, '')
      .replace(/[_-]+/g, ' ')
      .trim();
    setVideoForm((prev) => ({
      ...prev,
      videoUrl: res.url!,
      title: prev.title.trim() ? prev.title : derivedTitle,
    }));
    showToast('MP4 video uploaded to shopcart-videos storage!', 'success');
  };

  const handleSaveAdminVideo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!videoForm.title.trim()) {
      showToast('Video title is required.', 'error');
      return;
    }
    const parsedVideo = parseCleanVideoUrl(videoForm.videoUrl);
    if ('error' in parsedVideo) {
      showToast(parsedVideo.error, 'error');
      return;
    }

    setIsSavingVideo(true);
    try {
      const payload = {
        title: videoForm.title.trim(),
        description: videoForm.description.trim(),
        videoUrl: parsedVideo.canonicalUrl,
        thumbnailUrl: videoForm.thumbnailUrl.trim() || null,
        productId: videoForm.productId.trim() || null,
        displayOrder: Math.max(0, Math.floor(Number(videoForm.displayOrder) || 0)),
        isActive: videoForm.isActive,
      };
      const res = editingVideo
        ? await updateAdminVideo(editingVideo.id, payload)
        : await createAdminVideo(payload);

      if (res.success) {
        showToast(editingVideo ? 'Product video updated.' : 'Product video published!', 'success');
        setIsVideoModalOpen(false);
        setEditingVideo(null);
        loadAdminVideos();
      } else {
        showToast(res.error || 'Failed to save product video', 'error');
      }
    } finally {
      setIsSavingVideo(false);
    }
  };

  const handleToggleVideoActive = async (vid: VideoItem) => {
    const res = await updateAdminVideo(vid.id, { isActive: !vid.isActive });
    if (res.success) {
      showToast(`Video ${!vid.isActive ? 'activated' : 'set to inactive'}.`, 'success');
      loadAdminVideos();
    } else {
      showToast(res.error || 'Failed to update video status', 'error');
    }
  };

  const handleAdjustVideoOrder = async (vid: VideoItem, delta: number) => {
    const nextOrder = Math.max(0, Number(vid.displayOrder || 0) + delta);
    const res = await updateAdminVideo(vid.id, { displayOrder: nextOrder });
    if (res.success) {
      loadAdminVideos();
    } else {
      showToast(res.error || 'Failed to update display order', 'error');
    }
  };

  const handleDeleteVideo = async (vid: VideoItem) => {
    const res = await deleteAdminVideo(vid.id);
    if (res.success) {
      showToast('Product video deleted.', 'success');
      setAdminVideos((prev) => prev.filter((v) => v.id !== vid.id));
    } else {
      showToast(res.error || 'Failed to delete video', 'error');
    }
  };

  const handleModerateReview = async (
    reviewId: string,
    status: 'approved' | 'hidden' | 'rejected'
  ) => {
    const res = await moderateAdminReview(reviewId, status);
    if (res.success) {
      showToast(`Review marked as ${status}.`, 'success');
      setAdminReviews((prev) =>
        prev.map((r) => (r.id === reviewId ? { ...r, moderationStatus: status } : r))
      );
    } else {
      showToast(res.error || 'Failed to update review moderation status', 'error');
    }
  };

  const handleDeleteAdminReview = async (reviewId: string) => {
    const res = await deleteAdminReview(reviewId);
    if (res.success) {
      showToast('Review deleted.', 'success');
      setAdminReviews((prev) => prev.filter((r) => r.id !== reviewId));
    } else {
      showToast(res.error || 'Failed to delete review', 'error');
    }
  };

  // Navigation Item List (DB-backed Orders/Payments/Analytics hidden in Direct WhatsApp Mode)
  const navItems: Array<{
    id: AdminSection;
    label: string;
    icon: any;
    badge?: string | number | null;
    count?: number;
  }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    ...(ENABLE_ADMIN_ORDER_MANAGEMENT
      ? [{ id: 'orders' as AdminSection, label: 'Orders', icon: Package, badge: pendingOrders > 0 ? pendingOrders : null }]
      : []),
    { id: 'products', label: 'Products', icon: ShoppingBag, count: products.length },
    { id: 'categories', label: 'Categories', icon: Layers, count: categories.length },
    { id: 'customers', label: 'Customers', icon: Users, count: customers.length },
    { id: 'inventory', label: 'Inventory', icon: Boxes, badge: lowStockProducts > 0 ? `${lowStockProducts} Low` : null },
    ...(ENABLE_ADMIN_ORDER_MANAGEMENT
      ? [{ id: 'payments' as AdminSection, label: 'Payments', icon: CreditCard, badge: pendingUpiPayments.length > 0 ? `${pendingUpiPayments.length} Check` : null }]
      : []),
    { id: 'promos', label: 'Banners & Posters', icon: FileImage },
    { id: 'offers', label: 'Promotional Offers', icon: Tag },
    { id: 'digital', label: 'Digital Store', icon: Download },
    { id: 'studio', label: 'Shopcart Studio', icon: Sparkles },
    { id: 'videos', label: 'Product Videos', icon: Video, count: adminVideos.length || undefined },
    { id: 'reviews', label: 'Product Reviews', icon: MessageSquare },
    { id: 'ai-analytics', label: 'Engagement Analytics', icon: BarChart3 },
    ...(ENABLE_ADMIN_ORDER_MANAGEMENT
      ? [{ id: 'analytics' as AdminSection, label: 'Sales Analytics', icon: TrendingUp }]
      : []),
    { id: 'settings', label: 'Admin Profile', icon: ShieldCheck },
  ];

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-hidden bg-slate-50 flex flex-col md:flex-row font-sans selection:bg-amber-500 selection:text-white">
      {/* --------------------------------------------------------------------- */}
      {/* MOBILE TOP BAR (FOR SMALL SCREENS & TABLETS) */}
      {/* --------------------------------------------------------------------- */}
      <div className="md:hidden bg-slate-900 text-white px-4 py-3 flex items-center justify-between border-b border-slate-800 sticky top-0 z-40">
        <div className="flex items-center gap-2.5">
          <button
            onClick={() => setIsMobileSidebarOpen(!isMobileSidebarOpen)}
            className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
            aria-label="Toggle navigation drawer"
          >
            {isMobileSidebarOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-[#e58400] flex items-center justify-center text-white font-black text-xs shadow-xs">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <span className="text-base font-black tracking-tight text-white">
              Shop<span className="text-[#e58400]">cart</span> Admin
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => onNavigate('shop')}
            className="text-xs font-semibold px-2.5 py-1 bg-slate-800 hover:bg-slate-800/70 text-slate-300 rounded-lg flex items-center gap-1 transition-colors"
          >
            <Store className="w-3.5 h-3.5 text-amber-500" />
            <span className="text-[11px]">Store</span>
          </button>
          <button
            onClick={loadAdminData}
            className="p-1.5 bg-slate-800 text-slate-300 rounded-lg"
            title="Refresh database"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-amber-500' : ''}`} />
          </button>
        </div>
      </div>

      {/* Mobile Backdrop */}
      {isMobileSidebarOpen && (
        <div
          onClick={() => setIsMobileSidebarOpen(false)}
          className="md:hidden fixed inset-0 bg-slate-950/70 z-40 backdrop-blur-xs animate-in fade-in duration-150"
        />
      )}

      {/* --------------------------------------------------------------------- */}
      {/* SIDEBAR NAVIGATION (DARK NAVY AMAZON/ENTERPRISE MERCHANT STYLE) */}
      {/* --------------------------------------------------------------------- */}
      <aside
        className={`fixed md:static inset-y-0 left-0 z-50 w-64 bg-slate-900 border-r border-slate-800 shrink-0 flex flex-col justify-between transition-transform duration-200 ease-in-out md:translate-x-0 ${
          isMobileSidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="p-4 sm:p-5 space-y-6 overflow-y-auto">
          {/* Brand Header */}
          <div className="flex items-center justify-between pb-2 border-b border-slate-800">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-[#e58400] flex items-center justify-center text-white font-black shadow-md shadow-amber-900/10">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <span className="text-lg font-black tracking-tight text-white block leading-none">
                  Shop<span className="text-[#e58400]">cart</span>
                </span>
                <span className="text-[10px] font-mono text-slate-400 uppercase tracking-widest font-bold">
                  Merchant Console
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1.5" title="Supabase Database Status">
              <span
                className={`w-2 h-2 rounded-full ${
                  isSupabaseConfigured() ? 'bg-amber-200' : 'bg-amber-400'
                }`}
              />
              <span className="text-[10px] font-mono font-bold text-slate-400">
                {isSupabaseConfigured() ? 'LIVE' : 'DEMO'}
              </span>
            </div>
          </div>

          {/* Admin Identity Card */}
          <div className="p-3 bg-slate-950/80 rounded-2xl border border-slate-800 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-500 border border-amber-500/30 flex items-center justify-center font-bold text-xs shrink-0">
              {user?.avatar || (user?.name || 'AD').substring(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-white truncate">{user?.name || 'Administrator'}</p>
              <div className="flex items-center gap-1.5 mt-0.5">
                <span className="text-[9px] uppercase font-mono font-bold tracking-wider px-1.5 py-0.5 bg-purple-500/20 text-purple-300 rounded border border-purple-500/30">
                  {user?.role || 'Admin'}
                </span>
                <span className="text-[10px] text-slate-400 truncate">{user?.email || 'admin@shopcart.com'}</span>
              </div>
            </div>
          </div>

          {/* Navigation Links */}
          <nav className="space-y-1">
            <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-400 px-3 py-1">
              Operations &amp; Catalog
            </div>

            {navItems.map((nav) => {
              const Icon = nav.icon;
              const isActive = activeSection === nav.id;

              return (
                <button
                  key={nav.id}
                  onClick={() => {
                    handleSelectSection(nav.id as AdminSection);
                  }}
                  className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    isActive
                      ? 'bg-[#e58400] text-white shadow-md shadow-amber-900/10'
                      : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <Icon className={`w-4 h-4 ${isActive ? 'text-white' : 'text-slate-400'}`} />
                    <span>{nav.label}</span>
                  </div>

                  {nav.badge && (
                    <span
                      className={`text-[10px] font-mono font-extrabold px-2 py-0.5 rounded-full ${
                        isActive
                          ? 'bg-white text-[#c76f00]'
                          : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                      }`}
                    >
                      {nav.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Footer shortcuts */}
        <div className="p-4 border-t border-slate-800 space-y-2 bg-slate-950/40">
          <button
            onClick={() => onNavigate('shop')}
            className="w-full py-2.5 px-3 bg-slate-800 hover:bg-slate-800/70 text-slate-300 hover:text-white rounded-xl text-xs font-semibold flex items-center justify-between transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-2">
              <Store className="w-3.5 h-3.5 text-amber-500" />
              <span>Customer Storefront</span>
            </div>
            <ArrowUpRight className="w-3.5 h-3.5 text-slate-400" />
          </button>

          <button
            onClick={async () => {
              await logout();
              showToast('Signed out of Administrator Console', 'info');
              onNavigate('admin-login');
            }}
            className="w-full py-2.5 px-3 bg-rose-950/30 hover:bg-rose-900/50 text-rose-300 hover:text-rose-100 rounded-xl text-xs font-semibold flex items-center justify-between border border-rose-900/40 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-2">
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out Admin</span>
            </div>
            <span className="text-[10px] font-mono text-rose-400">Exit</span>
          </button>
        </div>
      </aside>

      {/* --------------------------------------------------------------------- */}
      {/* MAIN ADMIN WORKSPACE (CRISP WHITE AMAZON MERCHANT BACKGROUND) */}
      {/* --------------------------------------------------------------------- */}
      <main className="flex-1 overflow-y-auto max-h-screen p-4 sm:p-6 lg:p-8 space-y-6 bg-slate-50 text-slate-900">
        {/* Top Header Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-200 bg-white -mx-4 -mt-4 sm:-mx-6 sm:-mt-6 lg:-mx-8 lg:-mt-8 px-4 sm:px-6 lg:px-8 pt-5">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs uppercase font-mono font-bold tracking-wider text-[#e58400]">
                Staff Console · {activeSection.toUpperCase()}
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold tracking-wider uppercase border bg-amber-50 text-amber-800 border-amber-300">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                <span>Store Online</span>
              </span>
            </div>
            <h1 className="text-2xl font-black text-slate-900 tracking-tight mt-1 capitalize">
              {activeSection === 'dashboard'
                ? 'Store Overview & Metrics'
                : activeSection === 'promos'
                ? 'Banners & Advertising Posters'
                : activeSection === 'offers'
                ? 'Promotional Offers & Campaigns'
                : activeSection === 'digital'
                ? 'Digital Products & Categories'
                : activeSection === 'studio'
                ? 'Shopcart Studio — Services, Templates & AI Builders'
                : activeSection === 'ai-analytics'
                ? 'Engagement Analytics & AI Insights'
                : activeSection === 'analytics'
                ? 'Sales & Revenue Analytics'
                : activeSection === 'settings'
                ? 'Admin Profile & Security'
                : `${activeSection} Management`}
            </h1>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              onClick={loadAdminData}
              disabled={isLoading}
              className="px-3 py-2 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold rounded-xl border border-slate-200 shadow-2xs transition-colors flex items-center gap-2 cursor-pointer"
              title="Refresh store orders, inventory, and customers"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-[#e58400]' : 'text-slate-500'}`} />
              <span className="hidden sm:inline">Refresh Data</span>
            </button>

            {activeSection === 'products' && (
              <button
                onClick={() => setIsAddProductOpen(true)}
                className="px-4 py-2 bg-[#e58400] hover:bg-[#c76f00] text-white text-xs font-bold rounded-xl shadow-xs flex items-center gap-1.5 transition-all cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Add Product</span>
              </button>
            )}

            {activeSection === 'categories' && (
              <button
                onClick={() => setIsAddCategoryOpen(true)}
                className="px-4 py-2 bg-[#e58400] hover:bg-[#c76f00] text-white text-xs font-bold rounded-xl shadow-xs flex items-center gap-1.5 transition-all cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>New Category</span>
              </button>
            )}

            <button
              onClick={() => onNavigate('shop')}
              className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-xl shadow-2xs flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Store className="w-3.5 h-3.5 text-amber-500" />
              <span className="hidden sm:inline">View Store</span>
            </button>
          </div>
        </div>

        {/* ===================================================================== */}
        {/* 1. DASHBOARD OVERVIEW */}
        {/* ===================================================================== */}
        {activeSection === 'dashboard' && !ENABLE_ADMIN_ORDER_MANAGEMENT && (
          <div className="space-y-6">
            {/* Direct WhatsApp Ordering Mode Banner */}
            <div className="p-4 sm:p-5 bg-amber-50 rounded-2xl border border-amber-300 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-200 border border-amber-300 text-[#e58400] flex items-center justify-center shrink-0">
                  <MessageCircle className="w-5 h-5" />
                </div>
                <div className="space-y-0.5">
                  <h3 className="text-sm font-bold text-slate-900">
                    Direct WhatsApp Ordering Active ({SHOPCART_WHATSAPP_NUMBER_DISPLAY})
                  </h3>
                  <p className="text-xs text-slate-500 max-w-2xl">
                    Customer Buy Now and Cart checkouts open WhatsApp directly with product links, prices, and delivery addresses. Manage your storefront catalog, categories, images, and stock levels below.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0 flex-wrap">
                <button
                  onClick={() => handleSelectSection('promos')}
                  className="px-3.5 py-2 bg-white hover:bg-amber-100/70 text-slate-900 border border-amber-300 text-xs font-bold rounded-xl shadow-2xs transition-colors cursor-pointer flex items-center gap-1.5"
                >
                  <FileImage className="w-4 h-4 text-[#e58400]" />
                  <span>Banners &amp; Posters</span>
                </button>
                <button
                  onClick={() => handleSelectSection('digital')}
                  className="px-3.5 py-2 bg-white hover:bg-amber-100/70 text-slate-900 border border-amber-300 text-xs font-bold rounded-xl shadow-2xs transition-colors cursor-pointer flex items-center gap-1.5"
                >
                  <Download className="w-4 h-4 text-[#e58400]" />
                  <span>Digital Store</span>
                </button>
                <button
                  onClick={() => {
                    handleSelectSection('products');
                    setIsAddProductOpen(true);
                  }}
                  className="px-4 py-2 bg-[#e58400] hover:bg-[#c76f00] text-white text-xs font-bold rounded-xl shadow-xs transition-colors cursor-pointer flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Product</span>
                </button>
              </div>
            </div>

            {/* Catalog & Store KPI Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-2">
                <div className="flex items-center justify-between text-slate-500">
                  <span className="text-xs font-bold uppercase tracking-wider">Total Products</span>
                  <div className="w-8 h-8 rounded-lg bg-amber-50 text-[#e58400] flex items-center justify-center">
                    <ShoppingBag className="w-4 h-4" />
                  </div>
                </div>
                <div className="text-2xl font-black text-slate-900 tabular-nums">{totalProducts}</div>
                <div className="text-[11px] text-slate-500">
                  {products.filter((p) => p.isActive !== false).length} active ·{' '}
                  {products.filter((p) => p.isActive === false).length} archived
                </div>
              </div>

              <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-2">
                <div className="flex items-center justify-between text-slate-500">
                  <span className="text-xs font-bold uppercase tracking-wider">Categories</span>
                  <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
                    <Layers className="w-4 h-4" />
                  </div>
                </div>
                <div className="text-2xl font-black text-slate-900 tabular-nums">{categories.length}</div>
                <button
                  onClick={() => handleSelectSection('categories')}
                  className="text-[11px] text-[#e58400] font-bold hover:underline cursor-pointer"
                >
                  Manage Categories →
                </button>
              </div>

              <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-2">
                <div className="flex items-center justify-between text-slate-500">
                  <span className="text-xs font-bold uppercase tracking-wider">Registered Users</span>
                  <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center">
                    <Users className="w-4 h-4" />
                  </div>
                </div>
                <div className="text-2xl font-black text-slate-900 tabular-nums">{totalCustomers}</div>
                <button
                  onClick={() => handleSelectSection('customers')}
                  className="text-[11px] text-amber-800 font-bold hover:underline cursor-pointer"
                >
                  View Directory →
                </button>
              </div>

              <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-2">
                <div className="flex items-center justify-between text-slate-500">
                  <span className="text-xs font-bold uppercase tracking-wider">Low Stock (≤ 5)</span>
                  <div className="w-8 h-8 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center">
                    <AlertTriangle className="w-4 h-4" />
                  </div>
                </div>
                <div className="text-2xl font-black text-rose-600 tabular-nums">
                  {lowStockProducts} item{lowStockProducts === 1 ? '' : 's'}
                </div>
                <button
                  onClick={() => handleSelectSection('inventory')}
                  className="text-[11px] text-[#e58400] font-bold hover:underline cursor-pointer"
                >
                  Manage Inventory →
                </button>
              </div>
            </div>

            {/* Recent Products Quick-Manage Table */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden space-y-4 p-5 sm:p-6">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-bold text-slate-900">Recent Catalog Products</h3>
                  <p className="text-xs text-slate-500">Quick access to edit prices, images, visibility, and stock</p>
                </div>
                <button
                  onClick={() => handleSelectSection('products')}
                  className="text-xs font-bold text-[#e58400] hover:text-[#c76f00] cursor-pointer"
                >
                  Manage All Products →
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 uppercase font-mono tracking-wider text-[10px] border-y border-slate-200">
                    <tr>
                      <th className="py-3 px-4">Product</th>
                      <th className="py-3 px-4">Category</th>
                      <th className="py-3 px-4">Price</th>
                      <th className="py-3 px-4">Stock</th>
                      <th className="py-3 px-4">Visibility</th>
                      <th className="py-3 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {products.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-10 text-center text-xs text-slate-400">
                          No products found in catalog yet. Click &quot;Add Product&quot; to publish your first item.
                        </td>
                      </tr>
                    ) : (
                      products.slice(0, 6).map((prod) => (
                        <tr key={prod.id} className="hover:bg-slate-50/70 transition-colors">
                          <td className="py-3 px-4 font-bold text-slate-900 max-w-[240px] truncate">
                            {prod.name}
                          </td>
                          <td className="py-3 px-4 text-slate-500">{prod.category}</td>
                          <td className="py-3 px-4 font-bold text-[#e58400] tabular-nums">
                            {formatPrice(prod.price)}
                          </td>
                          <td className="py-3 px-4 font-mono font-bold text-slate-700">
                            {prod.stockCount} units
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                prod.isActive !== false
                                  ? 'bg-amber-50 text-[#e58400] border border-amber-300'
                                  : 'bg-slate-50 text-slate-500 border border-slate-200'
                              }`}
                            >
                              {prod.isActive !== false ? 'Active' : 'Archived'}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right">
                            <button
                              onClick={() => handleStartEditProduct(prod)}
                              className="px-2.5 py-1 bg-slate-50 hover:bg-[#c76f00] hover:text-slate-900 text-slate-700 rounded-lg font-bold text-[11px] transition-colors cursor-pointer"
                            >
                              Edit
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {activeSection === 'dashboard' && ENABLE_ADMIN_ORDER_MANAGEMENT && (
          <div className="space-y-6">
            {/* 7 Core KPI Cards Grid */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {/* 1. Total Revenue */}
              <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-2">
                <div className="flex items-center justify-between text-slate-500">
                  <span className="text-xs font-bold uppercase tracking-wider">Total Revenue</span>
                  <div className="w-8 h-8 rounded-lg bg-amber-50 text-[#e58400] flex items-center justify-center">
                    <IndianRupee className="w-4 h-4" />
                  </div>
                </div>
                <div className="text-2xl font-black text-slate-900 tabular-nums">
                  {formatPrice(totalRevenue)}
                </div>
                <div className="text-[11px] text-[#e58400] font-semibold flex items-center gap-1">
                  <TrendingUp className="w-3.5 h-3.5" />
                  <span>Gross settled transactions</span>
                </div>
              </div>

              {/* 2. Total Orders */}
              <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-2">
                <div className="flex items-center justify-between text-slate-500">
                  <span className="text-xs font-bold uppercase tracking-wider">Total Orders</span>
                  <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
                    <Package className="w-4 h-4" />
                  </div>
                </div>
                <div className="text-2xl font-black text-slate-900 tabular-nums">{totalOrders}</div>
                <div className="text-[11px] text-slate-500">All customer orders placed</div>
              </div>

              {/* 3. Pending Orders */}
              <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-2">
                <div className="flex items-center justify-between text-slate-500">
                  <span className="text-xs font-bold uppercase tracking-wider">Pending Orders</span>
                  <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center">
                    <Clock className="w-4 h-4" />
                  </div>
                </div>
                <div className="text-2xl font-black text-amber-600 tabular-nums">{pendingOrders}</div>
                <div className="text-[11px] text-amber-600 font-medium">
                  {pendingOrders > 0 ? 'Requires fulfillment or UPI check' : 'All orders clear'}
                </div>
              </div>

              {/* 4. Delivered Orders */}
              <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-2">
                <div className="flex items-center justify-between text-slate-500">
                  <span className="text-xs font-bold uppercase tracking-wider">Delivered Orders</span>
                  <div className="w-8 h-8 rounded-lg bg-purple-50 text-purple-600 flex items-center justify-center">
                    <CheckCircle2 className="w-4 h-4" />
                  </div>
                </div>
                <div className="text-2xl font-black text-slate-900 tabular-nums">{deliveredOrders}</div>
                <div className="text-[11px] text-purple-700 font-semibold">Completed &amp; delivered</div>
              </div>

              {/* 5. Total Products */}
              <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-2">
                <div className="flex items-center justify-between text-slate-500">
                  <span className="text-xs font-bold uppercase tracking-wider">Total Products</span>
                  <div className="w-8 h-8 rounded-lg bg-amber-50 text-[#e58400] flex items-center justify-center">
                    <ShoppingBag className="w-4 h-4" />
                  </div>
                </div>
                <div className="text-2xl font-black text-slate-900 tabular-nums">{totalProducts}</div>
                <div className="text-[11px] text-slate-500">Active storefront catalog</div>
              </div>

              {/* 6. Total Customers */}
              <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-2">
                <div className="flex items-center justify-between text-slate-500">
                  <span className="text-xs font-bold uppercase tracking-wider">Total Customers</span>
                  <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center">
                    <Users className="w-4 h-4" />
                  </div>
                </div>
                <div className="text-2xl font-black text-slate-900 tabular-nums">{totalCustomers}</div>
                <div className="text-[11px] text-amber-800">Registered customer accounts</div>
              </div>

              {/* 7. Low Stock Products */}
              <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-2 col-span-2 lg:col-span-2">
                <div className="flex items-center justify-between text-slate-500">
                  <span className="text-xs font-bold uppercase tracking-wider">
                    Low Stock Products (≤ 5 units)
                  </span>
                  <div className="w-8 h-8 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center">
                    <AlertTriangle className="w-4 h-4" />
                  </div>
                </div>
                <div className="flex items-baseline justify-between">
                  <div className="text-2xl font-black text-rose-600 tabular-nums">
                    {lowStockProducts} item{lowStockProducts === 1 ? '' : 's'}
                  </div>
                  <button
                    onClick={() => handleSelectSection('inventory')}
                    className="text-xs font-bold text-[#e58400] hover:text-[#c76f00] cursor-pointer"
                  >
                    Manage Inventory →
                  </button>
                </div>
                <div className="text-[11px] text-slate-500">
                  Critical threshold items requiring replenishment
                </div>
              </div>
            </div>

            {/* Quick Action Banner: Pending Order Confirmation & Verification */}
            {pendingUpiPayments.length > 0 && (
              <div className="p-4 bg-amber-50 rounded-2xl border border-amber-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-xl bg-amber-100 border border-amber-300 text-amber-800 flex items-center justify-center shrink-0">
                    <MessageCircle className="w-5 h-5" />
                  </div>
                  <div className="space-y-0.5">
                    <h3 className="text-xs font-bold text-amber-800">
                      {pendingUpiPayments.length} Order(s) Awaiting Confirmation &amp; Payment Verification
                    </h3>
                    <p className="text-[11px] text-amber-800 max-w-xl">
                      Confirm incoming WhatsApp orders and verify payment settlement before dispatching shipments.
                    </p>
                  </div>
                </div>

                <button
                  onClick={() => handleSelectSection('payments')}
                  className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold rounded-xl shadow-xs transition-colors shrink-0 cursor-pointer"
                >
                  Review Pending ({pendingUpiPayments.length})
                </button>
              </div>
            )}

            {/* Recent Orders Preview */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden space-y-4 p-5 sm:p-6">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-bold text-slate-900">Recent Customer Orders</h3>
                  <p className="text-xs text-slate-500">Latest storefront checkout transactions</p>
                </div>
                <button
                  onClick={() => handleSelectSection('orders')}
                  className="text-xs font-bold text-[#e58400] hover:text-[#c76f00] cursor-pointer"
                >
                  View All Orders →
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 uppercase font-mono tracking-wider text-[10px] border-y border-slate-200">
                    <tr>
                      <th className="py-3 px-4">Order #</th>
                      <th className="py-3 px-4">Customer</th>
                      <th className="py-3 px-4">Method &amp; Ref</th>
                      <th className="py-3 px-4">Amount</th>
                      <th className="py-3 px-4">Payment</th>
                      <th className="py-3 px-4">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {orders.slice(0, 5).map((ord) => {
                      const pay = ord.payment_records?.[0] || {};
                      const isVerified = pay.payment_status === 'verified' || ord.paymentStatus === 'verified';
                      const pMethod = (ord.paymentMethod || pay.payment_method || '').toLowerCase();
                      const ref = pay.transaction_reference || ord.transactionReference || '';
                      const isWhatsapp = pMethod.includes('whatsapp') || (!pMethod && !ref);
                      const methodLabel = isWhatsapp
                        ? 'WhatsApp Order'
                        : pMethod.includes('phonepe')
                        ? 'PhonePe'
                        : pMethod.includes('paytm')
                        ? 'Paytm'
                        : 'UPI';

                      return (
                        <tr key={ord.id || ord.order_number} className="hover:bg-slate-50/70 transition-colors">
                          <td className="py-3 px-4 font-mono font-bold text-slate-900">
                            #{ord.order_number || ord.id?.slice(0, 8)}
                          </td>
                          <td className="py-3 px-4 font-semibold text-slate-700">
                            {ord.shipping_address?.fullName || ord.guest_email || 'Customer'}
                          </td>
                          <td className="py-3 px-4 text-slate-500 font-mono text-[11px]">
                            {methodLabel}
                            {ref ? ` · ${ref}` : ''}
                          </td>
                          <td className="py-3 px-4 font-bold text-[#e58400] tabular-nums">
                            {formatPrice(ord.total_amount)}
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                                isVerified
                                  ? 'bg-amber-50 text-[#e58400] border border-amber-300'
                                  : 'bg-amber-50 text-amber-800 border border-amber-200'
                              }`}
                            >
                              {isVerified ? 'Paid' : 'Pending Confirmation'}
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            <span className="capitalize px-2 py-0.5 rounded text-[10px] font-bold bg-slate-50 text-slate-700">
                              {ord.status === 'order_placed'
                                ? 'Pending Confirmation'
                                : ord.status?.replace(/_/g, ' ') || 'pending'}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ===================================================================== */}
        {/* 2. ORDER MANAGEMENT (Active only when backend order management is enabled) */}
        {/* ===================================================================== */}
        {ENABLE_ADMIN_ORDER_MANAGEMENT && activeSection === 'orders' && (
          <div className="space-y-5">
            {/* View Mode Toggle: Active Pipeline vs Archived Records */}
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 pb-3 flex-wrap">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setOrderViewMode('active')}
                  className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer inline-flex items-center gap-2 ${
                    orderViewMode === 'active'
                      ? 'bg-[#e58400] text-white shadow-xs'
                      : 'bg-white text-slate-500 hover:text-slate-900 border border-slate-200'
                  }`}
                >
                  <Package className="w-4 h-4" />
                  <span>Active Orders Pipeline</span>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] ${
                    orderViewMode === 'active' ? 'bg-white/20 text-slate-900' : 'bg-slate-50 text-slate-500'
                  }`}>
                    {activeOrdersCount}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setOrderViewMode('archived')}
                  className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer inline-flex items-center gap-2 ${
                    orderViewMode === 'archived'
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'bg-white text-slate-500 hover:text-slate-900 border border-slate-200'
                  }`}
                >
                  <Archive className="w-4 h-4" />
                  <span>Archived Orders</span>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] ${
                    orderViewMode === 'archived' ? 'bg-white/20 text-slate-900' : 'bg-slate-50 text-slate-500'
                  }`}>
                    {archivedOrdersCount}
                  </span>
                </button>
              </div>

              {orderViewMode === 'archived' && (
                <span className="text-[11px] text-slate-500 inline-flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#e58400]" />
                  <span>Archived orders maintain permanent financial &amp; ledger integrity.</span>
                </span>
              )}
            </div>

            {/* Filter & Search Bar */}
            <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs flex flex-col sm:flex-row gap-3 justify-between items-center">
              <div className="relative w-full sm:w-72">
                <input
                  type="text"
                  placeholder="Search order #, customer, email, tracking..."
                  value={orderSearchQuery}
                  onChange={(e) => setOrderSearchQuery(e.target.value)}
                  className="w-full py-2 pl-9 pr-3 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#e58400] focus:bg-white"
                />
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              </div>

              <div className="flex items-center gap-1.5 w-full sm:w-auto overflow-x-auto pb-1 sm:pb-0">
                {[
                  { id: 'all', label: 'All Orders' },
                  { id: 'pending_confirmation', label: 'Pending Confirmation' },
                  { id: 'confirmed', label: 'Confirmed' },
                  { id: 'processing', label: 'Processing' },
                  { id: 'shipped', label: 'Shipped' },
                  { id: 'out_for_delivery', label: 'Out for Delivery' },
                  { id: 'delivered', label: 'Delivered' },
                  { id: 'cancelled', label: 'Cancelled' },
                  { id: 'refunded', label: 'Refunded' },
                ].map((st) => (
                  <button
                    key={st.id}
                    onClick={() => setOrderStatusFilter(st.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
                      orderStatusFilter === st.id
                        ? 'bg-[#e58400] text-white shadow-2xs'
                        : 'bg-slate-50 text-slate-500 hover:text-slate-900 hover:bg-slate-200'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            </div>

            {ordersLoadError && (
              <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5 text-xs text-rose-700">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">Unable to load customer orders</p>
                    <p className="text-rose-700 mt-0.5">{ordersLoadError}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={loadAdminData}
                  className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-xl shrink-0 cursor-pointer"
                >
                  Retry
                </button>
              </div>
            )}

            {/* Orders Table */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 uppercase font-mono tracking-wider text-[10px] border-b border-slate-200">
                    <tr>
                      <th className="py-3.5 px-4">Order # &amp; Date</th>
                      <th className="py-3.5 px-4">Customer &amp; Delivery</th>
                      <th className="py-3.5 px-4">Products &amp; Qty</th>
                      <th className="py-3.5 px-4">Grand Total</th>
                      <th className="py-3.5 px-4">Logistics &amp; ETA</th>
                      <th className="py-3.5 px-4">Payment Status</th>
                      <th className="py-3.5 px-4">Order Status</th>
                      <th className="py-3.5 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {isLoading && orders.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-12 text-center text-xs text-slate-500">
                          <div className="inline-flex items-center gap-2 font-medium">
                            <RefreshCw className="w-4 h-4 animate-spin text-[#e58400]" />
                            <span>Loading all customer orders...</span>
                          </div>
                        </td>
                      </tr>
                    ) : filteredOrders.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-12 text-center text-xs text-slate-500">
                          <div className="space-y-1">
                            <p className="font-bold text-slate-700">
                              {orderViewMode === 'archived'
                                ? 'No archived orders found.'
                                : orderSearchQuery || orderStatusFilter !== 'all'
                                ? 'No customer orders match your current search or status filter.'
                                : 'No customer orders have been placed yet.'}
                            </p>
                            {(orderSearchQuery || orderStatusFilter !== 'all') && (
                              <button
                                type="button"
                                onClick={() => {
                                  setOrderSearchQuery('');
                                  setOrderStatusFilter('all');
                                }}
                                className="mt-2 px-3 py-1 bg-slate-50 hover:bg-slate-200 text-slate-700 rounded-lg text-[11px] font-semibold cursor-pointer"
                              >
                                Clear Filters
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ) : (
                      paginatedOrders.map((ord) => {
                        const pay = ord.payment_records?.[0] || {};
                        const rawMethod = (ord.paymentMethod || pay.payment_method || '').toLowerCase();
                        const rawRef = pay.transaction_reference || ord.transactionReference || '';
                        const isWhatsappOrder = rawMethod.includes('whatsapp') || (!rawMethod && !rawRef);
                        const pMethod = rawMethod || (isWhatsappOrder ? 'whatsapp' : 'all_upi');
                        const pStatus = (pay.payment_status || ord.paymentStatus || 'pending_admin_verification').toLowerCase();
                        const isVerified = pStatus === 'verified';
                        const isRefunded = pStatus === 'refunded' || ord.status === 'refunded';
                        const isFailed = pStatus === 'failed' || pStatus === 'rejected';
                        const isPending = !isVerified && !isRefunded && !isFailed;
                        const ref = rawRef || (isWhatsappOrder ? '' : 'N/A');
                        const currentStatus = normalizeOrderStatus(ord.status);

                        const formattedDate = ord.created_at
                          ? new Date(ord.created_at).toLocaleDateString('en-US', {
                              month: 'short',
                              day: 'numeric',
                              year: 'numeric',
                            })
                          : 'Recent';

                        const formattedETA = ord.estimated_delivery_date
                          ? new Date(ord.estimated_delivery_date).toLocaleDateString('en-US', {
                              month: 'short',
                              day: 'numeric',
                            })
                          : 'In 3-4 days';

                        const customerName =
                          ord.customer_name ||
                          ord.shipping_address?.fullName ||
                          ord.guest_email ||
                          'Customer';
                        const customerEmail =
                          ord.customer_email || ord.shipping_address?.email || ord.guest_email || '';
                        const customerPhone =
                          ord.customer_phone || ord.shipping_address?.phone || '';

                        return (
                          <tr
                            key={ord.id || ord.order_number}
                            onClick={() => setSelectedOrderDetails(ord)}
                            className="hover:bg-amber-50/60 transition-colors cursor-pointer group"
                            title="Click row to view full order details"
                          >
                            <td className="py-3.5 px-4 font-mono">
                              <span className="font-bold text-slate-900 group-hover:text-[#e58400] transition-colors block">
                                #{ord.order_number || ord.id?.slice(0, 8)}
                              </span>
                              <span className="text-[10px] text-slate-400 font-sans block">
                                {formattedDate}
                              </span>
                            </td>
                            <td className="py-3.5 px-4">
                              <div className="font-bold text-slate-900">{customerName}</div>
                              {customerPhone && (
                                <div className="text-[11px] text-slate-500 flex items-center gap-1.5 flex-wrap">
                                  <span className="inline-flex items-center gap-1">
                                    <Phone className="w-3 h-3 text-slate-400" />
                                    <span>{customerPhone}</span>
                                  </span>
                                  {(() => {
                                    const waChatUrl = buildCustomerWhatsAppChatUrl(
                                      customerPhone,
                                      `Hello ${customerName}, regarding your Shopcart Order #${ord.order_number || ord.id?.slice(0, 8)}:`
                                    );
                                    return waChatUrl ? (
                                      <a
                                        href={waChatUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        onClick={(e) => e.stopPropagation()}
                                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-50 hover:bg-amber-200 text-[#e58400] border border-amber-300 text-[10px] font-bold transition-colors"
                                        title={`Chat with ${customerName} on WhatsApp`}
                                      >
                                        <MessageCircle className="w-2.5 h-2.5" />
                                        <span>WhatsApp</span>
                                      </a>
                                    ) : null;
                                  })()}
                                </div>
                              )}
                              {customerEmail && (
                                <div className="text-[10px] text-slate-400 truncate max-w-[160px]">
                                  {customerEmail}
                                </div>
                              )}
                              {(ord.shipping_address?.city || ord.shipping_address?.state) && (
                                <div className="text-[10px] text-slate-500 truncate max-w-[170px]">
                                  {[ord.shipping_address?.city, ord.shipping_address?.state, ord.shipping_address?.country]
                                    .filter(Boolean)
                                    .join(', ')}
                                </div>
                              )}
                            </td>
                            <td className="py-3.5 px-4">
                              {Array.isArray(ord.order_items) && ord.order_items.length > 0 ? (
                                <div className="space-y-0.5 max-w-[200px]">
                                  {ord.order_items.slice(0, 2).map((it: any, idx: number) => (
                                    <div key={it.id || idx} className="text-[11px] font-semibold text-slate-700 truncate" title={`${it.product_name} × ${it.quantity}`}>
                                      {it.product_name || 'Product'}{' '}
                                      <span className="font-mono text-[#e58400]">×{it.quantity || 1}</span>
                                    </div>
                                  ))}
                                  {ord.order_items.length > 2 && (
                                    <span className="text-[10px] text-slate-500 block">
                                      +{ord.order_items.length - 2} more item{ord.order_items.length - 2 === 1 ? '' : 's'}
                                    </span>
                                  )}
                                  <span className="text-[10px] text-slate-400 block">
                                    {isWhatsappOrder ? 'WhatsApp Order' : `Legacy UPI${ref && ref !== 'N/A' ? ` · ${ref}` : ''}`}
                                  </span>
                                </div>
                              ) : (
                                <span className="text-[11px] font-semibold text-slate-700">
                                  {isWhatsappOrder ? 'WhatsApp Order' : pMethod}
                                </span>
                              )}
                            </td>
                            <td className="py-3.5 px-4 font-extrabold text-[#e58400] tabular-nums text-sm">
                              {formatPrice(Number(ord.total_amount))}
                            </td>
                            <td className="py-3.5 px-4">
                              {ord.tracking_number ? (
                                <div>
                                  <div className="flex items-center gap-1 font-mono text-[11px] font-bold text-slate-700">
                                    <Truck className="w-3.5 h-3.5 text-[#e58400] shrink-0" />
                                    <span>{ord.tracking_number}</span>
                                  </div>
                                  <div className="text-[10px] text-slate-500">
                                    {ord.carrier || 'Shop Cart Express'} · ETA: {formattedETA}
                                  </div>
                                </div>
                              ) : (
                                <span className="text-[11px] text-slate-400 font-mono">
                                  Not Assigned
                                </span>
                              )}
                            </td>
                            <td className="py-3.5 px-4">
                              {isVerified && (
                                <span className="px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider inline-flex items-center gap-1 bg-amber-50 text-[#e58400] border border-amber-300">
                                  <CheckCircle2 className="w-3 h-3" />
                                  <span>Verified</span>
                                </span>
                              )}
                              {isPending && (
                                <span className="px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider inline-flex items-center gap-1 bg-amber-50 text-amber-800 border border-amber-200">
                                  <Clock className="w-3 h-3" />
                                  <span>{pStatus === 'not_required_yet' || isWhatsappOrder ? 'Not Required Yet' : 'Pending'}</span>
                                </span>
                              )}
                              {isFailed && (
                                <span className="px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider inline-flex items-center gap-1 bg-rose-50 text-rose-700 border border-rose-200">
                                  <AlertTriangle className="w-3 h-3" />
                                  <span>Failed</span>
                                </span>
                              )}
                              {isRefunded && (
                                <span className="px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider inline-flex items-center gap-1 bg-purple-50 text-purple-700 border border-purple-200">
                                  <RotateCcw className="w-3 h-3" />
                                  <span>Refunded</span>
                                </span>
                              )}
                            </td>
                            <td className="py-3.5 px-4" onClick={(e) => e.stopPropagation()}>
                              <select
                                value={currentStatus === 'order_placed' ? 'pending_confirmation' : currentStatus}
                                onChange={(e) => handleUpdateOrderStatus(ord.id || ord.order_number, e.target.value)}
                                className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1 text-xs text-slate-700 focus:outline-none focus:border-[#e58400] cursor-pointer font-medium"
                              >
                                <option value="pending_confirmation">Pending Confirmation</option>
                                <option value="confirmed">Confirmed</option>
                                <option value="processing">Processing</option>
                                <option value="shipped">Shipped</option>
                                <option value="out_for_delivery">Out for Delivery</option>
                                <option value="delivered">Delivered</option>
                                <option value="cancelled">Cancelled</option>
                                <option value="refunded">Refunded</option>
                              </select>
                            </td>
                            <td className="py-3.5 px-4 text-right space-x-2" onClick={(e) => e.stopPropagation()}>
                              {isPending && (
                                <button
                                  type="button"
                                  onClick={() => setVerifyingOrder(ord)}
                                  className="px-2.5 py-1 bg-amber-600 hover:bg-amber-500 text-white font-bold text-[11px] rounded-lg shadow-2xs transition-colors cursor-pointer"
                                  title={isWhatsappOrder ? 'Confirm order & mark paid' : 'Verify payment & mark paid'}
                                >
                                  {isWhatsappOrder ? 'Confirm / Mark Paid' : 'Verify Payment'}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setSelectedOrderDetails(ord)}
                                className="px-3 py-1 bg-amber-50 hover:bg-amber-200 text-[#e58400] border border-amber-300 font-bold text-[11px] rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1 shadow-2xs"
                              >
                                <Eye className="w-3.5 h-3.5 text-[#e58400]" />
                                <span>View Details</span>
                              </button>

                              {/* Archive / Restore Toggle Button */}
                              <button
                                type="button"
                                onClick={() => setAdminArchivingOrder(ord)}
                                className={`px-2.5 py-1 text-[11px] font-bold rounded-lg border transition-colors cursor-pointer inline-flex items-center gap-1 ${
                                  ord.is_archived_by_admin
                                    ? 'bg-blue-50 hover:bg-blue-100 text-blue-700 border-blue-200'
                                    : 'bg-slate-50 hover:bg-slate-200 text-slate-700 border-slate-200'
                                }`}
                                title={ord.is_archived_by_admin ? 'Restore to active pipeline' : 'Archive order from active view'}
                              >
                                {ord.is_archived_by_admin ? (
                                  <>
                                    <ArchiveRestore className="w-3.5 h-3.5" />
                                    <span>Restore</span>
                                  </>
                                ) : (
                                  <>
                                    <Archive className="w-3.5 h-3.5" />
                                    <span>Archive</span>
                                  </>
                                )}
                              </button>

                              {/* Permanent Delete Button: Strictly for unpaid Pending Confirmation orders */}
                              {canPermanentlyDeleteOrder(ord) && (
                                <button
                                  type="button"
                                  onClick={() => setAdminDeletingOrder(ord)}
                                  className="px-2.5 py-1 text-[11px] font-bold rounded-lg border bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200 transition-colors cursor-pointer inline-flex items-center gap-1"
                                  title="Permanently delete unpaid pending order and restore inventory"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>Delete</span>
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* Pagination Bar */}
              {filteredOrders.length > 0 && (
                <div className="px-4 py-3 border-t border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
                  <div className="flex items-center gap-3">
                    <span>
                      Showing{' '}
                      <strong className="text-slate-900">
                        {(safeOrdersPage - 1) * ordersPageSize + 1}
                      </strong>
                      –
                      <strong className="text-slate-900">
                        {Math.min(safeOrdersPage * ordersPageSize, filteredOrders.length)}
                      </strong>{' '}
                      of <strong className="text-slate-900">{filteredOrders.length}</strong> orders
                    </span>
                    <select
                      value={ordersPageSize}
                      onChange={(e) => setOrdersPageSize(Number(e.target.value))}
                      className="bg-white border border-slate-200 rounded-lg px-2 py-1 text-xs text-slate-700 focus:outline-none focus:border-[#e58400] cursor-pointer"
                      aria-label="Orders per page"
                    >
                      <option value={10}>10 / page</option>
                      <option value={15}>15 / page</option>
                      <option value={25}>25 / page</option>
                      <option value={50}>50 / page</option>
                    </select>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={safeOrdersPage <= 1}
                      onClick={() => setOrdersPage((p) => Math.max(1, p - 1))}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed text-slate-700 font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      <span>Prev</span>
                    </button>
                    <span className="px-3 py-1 font-mono text-[11px] font-bold text-slate-700">
                      Page {safeOrdersPage} of {totalOrderPages}
                    </span>
                    <button
                      type="button"
                      disabled={safeOrdersPage >= totalOrderPages}
                      onClick={() => setOrdersPage((p) => Math.min(totalOrderPages, p + 1))}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed text-slate-700 font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <span>Next</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ===================================================================== */}
        {/* 3. PRODUCT MANAGEMENT */}
        {/* ===================================================================== */}
        {activeSection === 'products' && (
          <div className="space-y-5">
            {missingGstProducts.length > 0 && (
              <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5 text-xs text-amber-900">
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">
                      {missingGstProducts.length} product{missingGstProducts.length === 1 ? ' is' : 's are'} missing GST Rate configuration
                    </p>
                    <p className="text-[11px] text-amber-800 mt-0.5">
                      These products do not have a GST slab configured ({missingGstProducts.slice(0, 3).map((p) => p.name).join(', ')}
                      {missingGstProducts.length > 3 ? ` +${missingGstProducts.length - 3} more` : ''}). Assign a slab if GST applies; click any &quot;Missing GST&quot; badge below to edit.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setProductGstFilter((prev) => (prev === 'missing_gst' ? 'all' : 'missing_gst'))
                  }
                  className="px-3.5 py-2 bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold rounded-xl transition-colors cursor-pointer shrink-0 self-start sm:self-auto"
                >
                  {productGstFilter === 'missing_gst'
                    ? 'Show All Products'
                    : `Filter Missing GST (${missingGstProducts.length})`}
                </button>
              </div>
            )}

            {/* Filter & Search Bar */}
            <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs flex flex-col sm:flex-row gap-3 justify-between items-center">
              <div className="relative w-full sm:w-72">
                <input
                  type="text"
                  placeholder="Search products by title, brand..."
                  value={productSearchQuery}
                  onChange={(e) => setProductSearchQuery(e.target.value)}
                  className="w-full py-2 pl-9 pr-3 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#e58400] focus:bg-white"
                />
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              </div>

              <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
                <select
                  value={productVisibilityFilter}
                  onChange={(e) => setProductVisibilityFilter(e.target.value as any)}
                  className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-700 focus:outline-none focus:border-[#e58400] cursor-pointer"
                >
                  <option value="all">All Visibility ({products.length})</option>
                  <option value="active">Active ({products.filter((p) => p.isActive !== false).length})</option>
                  <option value="archived">Archived ({products.filter((p) => p.isActive === false).length})</option>
                </select>

                <select
                  value={productGstFilter}
                  onChange={(e) => setProductGstFilter(e.target.value as any)}
                  className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-700 focus:outline-none focus:border-[#e58400] cursor-pointer"
                >
                  <option value="all">All GST Statuses</option>
                  <option value="missing_gst">Missing GST ({missingGstProducts.length})</option>
                  <option value="configured_gst">GST Configured ({products.length - missingGstProducts.length})</option>
                </select>

                <select
                  value={productCategoryFilter}
                  onChange={(e) => setProductCategoryFilter(e.target.value)}
                  className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-700 focus:outline-none focus:border-[#e58400] cursor-pointer"
                >
                  <option value="all">All Categories</option>
                  {categories.map((c) => (
                    <option key={c.id || c.name} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </select>

                <button
                  onClick={() => setIsAddProductOpen(true)}
                  className="px-4 py-2 bg-[#e58400] hover:bg-[#c76f00] text-white text-xs font-bold rounded-xl shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  <span>New Product</span>
                </button>
              </div>
            </div>

            {/* Product Table */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 uppercase font-mono tracking-wider text-[10px] border-b border-slate-200">
                    <tr>
                      <th className="py-3.5 px-4">Product</th>
                      <th className="py-3.5 px-4">Category</th>
                      <th className="py-3.5 px-4">Price / Disc.</th>
                      <th className="py-3.5 px-4">GST Slab</th>
                      <th className="py-3.5 px-4">Stock Count</th>
                      <th className="py-3.5 px-4">Rating</th>
                      <th className="py-3.5 px-4">Status</th>
                      <th className="py-3.5 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredProducts.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-12 text-center text-xs text-slate-500">
                          {products.length === 0
                            ? 'No products in Supabase yet. Click "New Product" to add your first real product.'
                            : 'No products match the current filters.'}
                        </td>
                      </tr>
                    ) : (
                    filteredProducts.map((p) => {
                      const isProdActive = p.isActive !== false;
                      return (
                      <tr key={p.id} className={`hover:bg-slate-50/70 transition-colors ${!isProdActive ? 'opacity-70 bg-slate-50/40' : ''}`}>
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-300 flex items-center justify-center font-bold text-[#e58400] text-xs shrink-0 overflow-hidden">
                              {(p.images && p.images[0]) || p.image ? (
                                <img
                                  src={p.images?.[0] || p.image}
                                  alt={p.name}
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                p.name.substring(0, 2).toUpperCase()
                              )}
                            </div>
                            <div>
                              <div className="font-bold text-slate-900 line-clamp-1">{p.name}</div>
                              <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
                                <span>{p.brand}</span>
                                {p.sku && <span className="font-mono text-[10px] text-slate-400">· SKU: {p.sku}</span>}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-slate-500">{p.category}</td>
                        <td className="py-3.5 px-4 tabular-nums">
                          <div className="font-bold text-slate-900">{formatPrice(p.price)}</div>
                          {p.originalPrice > p.price && (
                            <div className="text-[10px] text-slate-400 line-through">
                              {formatPrice(p.originalPrice)}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 tabular-nums">
                          {hasValidProductGst(p) ? (
                            <button
                              type="button"
                              onClick={() => handleStartEditProduct(p)}
                              className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-[#e58400] border border-amber-300 hover:bg-amber-200 cursor-pointer"
                              title="Edit product GST rate"
                            >
                              {p.gstRate}% GST
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleStartEditProduct(p)}
                              className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 cursor-pointer inline-flex items-center gap-1"
                              title="Click to assign GST rate"
                            >
                              <AlertCircle className="w-3 h-3" />
                              <span>Missing GST</span>
                            </button>
                          )}
                        </td>
                        <td className="py-3.5 px-4 tabular-nums">
                          <span
                            className={`font-semibold ${
                              p.stockCount <= 5 ? 'text-rose-600 font-bold' : 'text-slate-700'
                            }`}
                          >
                            {p.stockCount} units
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-amber-500 font-semibold">★ {p.rating}</td>
                        <td className="py-3.5 px-4">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                              isProdActive
                                ? 'bg-amber-50 text-[#e58400] border-amber-300'
                                : 'bg-slate-50 text-slate-500 border-slate-200'
                            }`}
                          >
                            {isProdActive ? 'Active' : 'Archived'}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right space-x-1.5 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => {
                              setRestockProduct(p);
                              setRestockAmount(10);
                            }}
                            className="p-1.5 bg-slate-50 hover:bg-slate-200 text-slate-700 rounded-lg transition-colors cursor-pointer"
                            title="Restock Inventory"
                          >
                            <Boxes className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleProductActive(p)}
                            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                              isProdActive
                                ? 'bg-amber-50 hover:bg-amber-100 text-amber-800'
                                : 'bg-amber-50 hover:bg-amber-200 text-[#e58400]'
                            }`}
                            title={isProdActive ? 'Archive Product (hide from storefront)' : 'Unarchive Product (restore to storefront)'}
                          >
                            {isProdActive ? <Archive className="w-3.5 h-3.5" /> : <ArchiveRestore className="w-3.5 h-3.5" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleStartEditProduct(p)}
                            className="p-1.5 bg-slate-50 hover:bg-slate-200 text-slate-700 rounded-lg transition-colors cursor-pointer"
                            title="Edit Product"
                          >
                            <Edit className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingProductId(p.id)}
                            className="p-1.5 bg-rose-50 hover:bg-rose-100 text-rose-600 rounded-lg transition-colors cursor-pointer"
                            title="Delete Product"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                      );
                    })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ===================================================================== */}
        {/* ===================================================================== */}
        {/* 4. CATEGORIES MANAGEMENT */}
        {/* ===================================================================== */}
        {activeSection === 'categories' && (
          <div className="space-y-5">
            <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs flex flex-col sm:flex-row gap-3 justify-between items-center">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Store Departments &amp; Catalog Taxonomy</h3>
                <p className="text-xs text-slate-500">Manage categories, URL slugs, and navigation taxonomy</p>
              </div>
              <button
                onClick={() => setIsAddCategoryOpen(true)}
                className="px-3.5 py-2 bg-[#e58400] hover:bg-[#c76f00] text-white text-xs font-bold rounded-xl flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Add Category</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {categories.map((c) => {
                const countInCat = products.filter((p) => p.category === c.name || (p as any).category_id === c.id).length;
                return (
                  <div
                    key={c.id || c.name}
                    className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <div className="w-10 h-10 rounded-xl bg-amber-50 text-[#e58400] border border-amber-300 flex items-center justify-center font-bold">
                        <Layers className="w-5 h-5" />
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => {
                            setEditingCategory(c);
                            setEditCatName(c.name || '');
                            setEditCatSlug(c.slug || '');
                            setEditCatDesc(c.description || '');
                          }}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
                          title="Edit Category"
                        >
                          <Edit className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => setDeletingCategory(c)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer"
                          title="Delete Category"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-bold text-slate-900">{c.name}</h3>
                        <span className="text-[10px] font-mono text-slate-500 bg-slate-50 px-2 py-0.5 rounded border border-slate-200">
                          /{c.slug || c.id}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-1 line-clamp-2">
                        {c.description || 'Curated storefront department'}
                      </p>
                    </div>

                    <div className="pt-2 border-t border-slate-200 flex items-center justify-between text-[11px] text-slate-500">
                      <span>{countInCat} Active Products</span>
                      <button
                        onClick={() => {
                          setProductCategoryFilter(c.name);
                          handleSelectSection('products');
                        }}
                        className="text-[#e58400] font-bold hover:underline cursor-pointer"
                      >
                        View Items →
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ===================================================================== */}
        {/* 5. CUSTOMER ACCOUNTS */}
        {/* ===================================================================== */}
        {activeSection === 'customers' && (
          <div className="space-y-5">
            <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs flex flex-col sm:flex-row gap-3 justify-between items-center">
              <div className="relative w-full sm:w-72">
                <input
                  type="text"
                  placeholder="Search customers by name, email..."
                  value={customerSearchQuery}
                  onChange={(e) => setCustomerSearchQuery(e.target.value)}
                  className="w-full py-2 pl-9 pr-3 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#e58400] focus:bg-white"
                />
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              </div>
              <span className="text-xs text-slate-500 font-mono">
                {filteredCustomers.length} Registered Customer Profiles
              </span>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 uppercase font-mono tracking-wider text-[10px] border-b border-slate-200">
                    <tr>
                      <th className="py-3 px-4">Customer Name</th>
                      <th className="py-3 px-4">Email</th>
                      <th className="py-3 px-4">Role</th>
                      <th className="py-3 px-4">Phone</th>
                      <th className="py-3 px-4">Registered Date</th>
                      {ENABLE_ADMIN_ORDER_MANAGEMENT && (
                        <>
                          <th className="py-3 px-4 text-right">Orders &amp; Spend</th>
                          <th className="py-3 px-4 text-right">Action</th>
                        </>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredCustomers.length === 0 ? (
                      <tr>
                        <td
                          colSpan={ENABLE_ADMIN_ORDER_MANAGEMENT ? 7 : 5}
                          className="py-12 text-center text-xs text-slate-400"
                        >
                          No registered customer accounts matching the search query.
                        </td>
                      </tr>
                    ) : (
                      filteredCustomers.map((c) => {
                        const custOrders = ENABLE_ADMIN_ORDER_MANAGEMENT
                          ? orders.filter((o) => o.user_id === c.id || o.guest_email === c.email)
                          : [];
                        const custSpend = custOrders.reduce(
                          (sum, o) => sum + Number(o.total_amount || 0),
                          0
                        );

                        return (
                          <tr key={c.id} className="hover:bg-slate-50/70 transition-colors">
                            <td className="py-3.5 px-4 font-bold text-slate-900">
                              {c.full_name || 'Customer'}
                            </td>
                            <td className="py-3.5 px-4 font-mono text-slate-500">{c.email}</td>
                            <td className="py-3.5 px-4">
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                                  c.role === 'admin'
                                    ? 'bg-purple-50 text-purple-700 border border-purple-200'
                                    : 'bg-slate-50 text-slate-700'
                                }`}
                              >
                                {c.role || 'customer'}
                              </span>
                            </td>
                            <td className="py-3.5 px-4 text-slate-500">{c.phone || '—'}</td>
                            <td className="py-3.5 px-4 text-slate-500">
                              {c.created_at ? new Date(c.created_at).toLocaleDateString() : 'Recent'}
                            </td>
                            {ENABLE_ADMIN_ORDER_MANAGEMENT && (
                              <>
                                <td className="py-3.5 px-4 text-right">
                                  <span className="font-bold text-slate-900 block tabular-nums">
                                    {formatPrice(custSpend)}
                                  </span>
                                  <span className="text-[10px] text-slate-500">
                                    {custOrders.length} order{custOrders.length === 1 ? '' : 's'}
                                  </span>
                                </td>
                                <td className="py-3.5 px-4 text-right">
                                  <button
                                    onClick={() => setViewingCustomer(c)}
                                    className="px-2.5 py-1 bg-slate-50 hover:bg-[#c76f00] hover:text-slate-900 text-slate-700 rounded-lg font-bold text-[11px] transition-colors cursor-pointer"
                                  >
                                    View History
                                  </button>
                                </td>
                              </>
                            )}
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ===================================================================== */}
        {/* 6. INVENTORY MANAGEMENT */}
        {/* ===================================================================== */}
        {activeSection === 'inventory' && (
          <div className="space-y-5">
            {/* Filter & Search Bar */}
            <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs flex flex-col sm:flex-row gap-3 justify-between items-center">
              <div className="relative w-full sm:w-72">
                <input
                  type="text"
                  placeholder="Search stock by product, brand, category..."
                  value={inventorySearchQuery}
                  onChange={(e) => setInventorySearchQuery(e.target.value)}
                  className="w-full py-2 pl-9 pr-3 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#e58400] focus:bg-white"
                />
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              </div>

              <div className="flex items-center gap-1.5 w-full sm:w-auto overflow-x-auto">
                {[
                  { id: 'all', label: 'All Catalog' },
                  { id: 'low', label: 'Low Stock (≤ 5 units)' },
                  { id: 'out', label: 'Out of Stock (0)' },
                ].map((f) => (
                  <button
                    key={f.id}
                    onClick={() => setInventoryFilter(f.id as any)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer shrink-0 ${
                      inventoryFilter === f.id
                        ? 'bg-[#e58400] text-white shadow-2xs'
                        : 'bg-slate-50 text-slate-500 hover:text-slate-900 hover:bg-slate-200'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="p-4 border-b border-slate-200 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Product Stock &amp; Warehouse Inventory</h3>
                  <p className="text-xs text-slate-500">
                    Live inventory counts with automated stock deduction on checkout
                  </p>
                </div>
                <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-lg font-bold flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                  <span>Low Stock Alert: ≤ 5 units</span>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 uppercase font-mono tracking-wider text-[10px] border-b border-slate-200">
                    <tr>
                      <th className="py-3.5 px-4">Product Name</th>
                      <th className="py-3.5 px-4">Category</th>
                      <th className="py-3.5 px-4">Price</th>
                      <th className="py-3.5 px-4">Stock Count</th>
                      <th className="py-3.5 px-4">Stock Status</th>
                      <th className="py-3.5 px-4 text-right">Quick Stock Adjustment</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredInventoryProducts.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-12 text-center text-xs text-slate-400">
                          No inventory items matching this filter.
                        </td>
                      </tr>
                    ) : (
                      filteredInventoryProducts.map((p) => {
                        const isLow = p.stockCount <= 5;
                        const isOut = p.stockCount === 0;

                        return (
                          <tr key={p.id} className="hover:bg-slate-50/70 transition-colors">
                            <td className="py-3.5 px-4">
                              <span className="font-bold text-slate-900 block">{p.name}</span>
                              <span className="text-[11px] text-slate-500">{p.brand}</span>
                            </td>
                            <td className="py-3.5 px-4 text-slate-500">{p.category}</td>
                            <td className="py-3.5 px-4 font-bold text-slate-700 tabular-nums">
                              {formatPrice(p.price)}
                            </td>
                            <td className="py-3.5 px-4 tabular-nums font-mono font-bold text-sm">
                              <span
                                className={
                                  isOut
                                    ? 'text-rose-600'
                                    : isLow
                                    ? 'text-amber-600'
                                    : 'text-[#e58400]'
                                }
                              >
                                {p.stockCount}
                              </span>
                            </td>
                            <td className="py-3.5 px-4">
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                                  isOut
                                    ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                    : isLow
                                    ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                    : 'bg-amber-50 text-[#e58400] border border-amber-300'
                                }`}
                              >
                                {isOut ? 'Out of Stock' : isLow ? 'Low Stock' : 'In Stock'}
                              </span>
                            </td>
                            <td className="py-3.5 px-4 text-right space-x-1.5">
                              <button
                                onClick={() => handleStockAdjust(p.id, -1)}
                                className="px-2 py-1 bg-slate-50 hover:bg-slate-200 text-slate-700 rounded font-mono font-bold cursor-pointer transition-colors"
                                title="Decrease by 1"
                              >
                                -1
                              </button>
                              <button
                                onClick={() => handleStockAdjust(p.id, 5)}
                                className="px-2.5 py-1 bg-[#e58400] hover:bg-[#c76f00] text-white rounded font-bold cursor-pointer shadow-2xs transition-colors"
                                title="Restock +5 units"
                              >
                                +5 Stock
                              </button>
                              <button
                                onClick={() => {
                                  setRestockProduct(p);
                                  setRestockAmount(20);
                                }}
                                className="px-2.5 py-1 bg-slate-900 hover:bg-slate-800 text-white rounded font-bold cursor-pointer transition-colors"
                                title="Custom Restock Modal"
                              >
                                Restock...
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ===================================================================== */}
        {/* 7. PAYMENTS & VERIFICATION (UNIVERSAL UPI & AI FRAUD SCREENING) */}
        {/* ===================================================================== */}
        {ENABLE_ADMIN_ORDER_MANAGEMENT && activeSection === 'payments' && (
          <div className="space-y-5">
            {/* Filter Tabs, Search & Guide Banner */}
            <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-amber-50 text-[#e58400] border border-amber-300 flex items-center justify-center">
                    <MessageCircle className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-bold text-sm text-slate-900">Order Confirmation &amp; Payment Hub</h3>
                    <p className="text-xs text-slate-500">
                      Confirm WhatsApp checkout orders, mark payments paid, and audit historical UPI transactions
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {/* Gateway Filter Tabs (WhatsApp primary + historical read-only audit filters) */}
                  <div className="flex flex-wrap items-center gap-1 bg-slate-50 p-1 rounded-xl text-xs">
                    {[
                      { id: 'all', label: 'All Methods' },
                      { id: 'whatsapp', label: 'WhatsApp Orders' },
                      { id: 'all_upi', label: 'Legacy UPI' },
                      { id: 'gpay', label: 'Google Pay' },
                      { id: 'phonepe', label: 'PhonePe' },
                      { id: 'paytm', label: 'Paytm' },
                      { id: 'bhim', label: 'BHIM' },
                      { id: 'other', label: 'Other' },
                    ].map((tab) => (
                      <button
                        key={tab.id}
                        onClick={() => setPaymentGatewayFilter(tab.id as any)}
                        className={`px-2.5 py-1 font-bold rounded-lg transition-colors cursor-pointer text-xs ${
                          paymentGatewayFilter === tab.id
                            ? 'bg-white text-slate-900 shadow-2xs'
                            : 'text-slate-500 hover:text-slate-900'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Status Filter & Search Bar */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-2 border-t border-slate-200">
                {/* Search Input */}
                <div className="relative flex-1 max-w-md">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={paymentSearchQuery}
                    onChange={(e) => setPaymentSearchQuery(e.target.value)}
                    placeholder="Search by Order ID, Customer, Email, or 12-digit UTR..."
                    className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:ring-1 focus:ring-[#e58400]"
                  />
                  {paymentSearchQuery && (
                    <button
                      onClick={() => setPaymentSearchQuery('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* Status Filter Pills */}
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
                  <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider font-mono mr-1">
                    Status:
                  </span>
                  {[
                    { id: 'all', label: 'All' },
                    { id: 'pending_verification', label: 'Pending Verification' },
                    { id: 'verified', label: 'Verified' },
                    { id: 'rejected', label: 'Rejected' },
                  ].map((st) => (
                    <button
                      key={st.id}
                      onClick={() => setPaymentStatusFilter(st.id as any)}
                      className={`px-2.5 py-1 text-xs rounded-lg font-semibold transition-all cursor-pointer whitespace-nowrap ${
                        paymentStatusFilter === st.id
                          ? 'bg-[#e58400] text-white shadow-2xs'
                          : 'bg-slate-50 text-slate-500 hover:bg-slate-200'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Protocol Alert */}
              <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 text-xs text-amber-800 flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  <strong>Order &amp; Payment Verification Protocol:</strong> WhatsApp checkout orders (+91 8547515968) remain in <em>Pending Confirmation</em> until an administrator confirms the customer message, collects settlement, and manually marks the order as <strong>Paid / Confirmed</strong>. Historical UPI orders still display their 12-digit UTR for audit.
                </p>
              </div>
            </div>

            {/* Payments Table */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 uppercase font-mono tracking-wider text-[10px] border-b border-slate-200">
                    <tr>
                      <th className="py-3 px-4">Customer Name</th>
                      <th className="py-3 px-4">Order ID</th>
                      <th className="py-3 px-4">Method</th>
                      <th className="py-3 px-4">Evidence</th>
                      <th className="py-3 px-4">Audit Check</th>
                      <th className="py-3 px-4">Reference / UTR</th>
                      <th className="py-3 px-4">Amount</th>
                      <th className="py-3 px-4">Date</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredPaymentOrders.length === 0 ? (
                      <tr>
                        <td colSpan={10} className="py-12 text-center text-xs text-slate-400">
                          No orders or payment records found matching the active filters.
                        </td>
                      </tr>
                    ) : (
                      filteredPaymentOrders.map((ord) => {
                        const pay = ord.payment_records?.[0] || {};
                        const pMethod = (ord.paymentMethod || pay.payment_method || '').toLowerCase();
                        const utrRef = pay.transaction_reference || ord.transactionReference || '';
                        const isWhatsapp = pMethod.includes('whatsapp') || (!pMethod && !utrRef);
                        const isPhonePe = pMethod.includes('phonepe');
                        const isGPay = pMethod.includes('gpay');
                        const isPaytm = pMethod.includes('paytm');
                        const isBhim = pMethod.includes('bhim');
                        
                        const rawStatus = (pay.payment_status || ord.paymentStatus || '').toLowerCase();
                        const ordStatus = (ord.status || '').toLowerCase();
                        const isVerified = rawStatus === 'verified' || ordStatus === 'confirmed' || ordStatus === 'processing' || ordStatus === 'shipped' || ordStatus === 'delivered';
                        const isRejected = rawStatus === 'rejected' || rawStatus === 'failed' || ordStatus === 'cancelled';
                        const isPending = !isVerified && !isRejected;

                        const displayUtr = utrRef || (isWhatsapp ? 'WhatsApp Direct' : 'N/A');
                        const custName = ord.shipping_address?.fullName || ord.customer_name || 'Customer';
                        const custEmail = ord.guest_email || ord.user_id || 'N/A';
                        const submissionDate = ord.created_at ? new Date(ord.created_at).toLocaleDateString() : 'Recent';

                        const screenshotUrl = pay.screenshot_url || ord.screenshot_url || (pay.raw_details?.screenshotUrl);
                        const aiAnalysis: AIScreenshotAnalysis | undefined = pay.ai_analysis || ord.ai_analysis || (pay.raw_details?.aiAnalysis);

                        return (
                          <tr key={ord.id || ord.order_number} className="hover:bg-slate-50/70 transition-colors">
                            {/* Customer */}
                            <td className="py-3.5 px-4">
                              <div className="font-bold text-slate-900">{custName}</div>
                              <div className="text-[11px] text-slate-500 font-mono truncate max-w-[130px]">{custEmail}</div>
                            </td>

                            {/* Order ID */}
                            <td className="py-3.5 px-4">
                              <button
                                onClick={() => setSelectedOrderDetails(ord)}
                                className="font-mono font-bold text-[#e58400] hover:underline cursor-pointer"
                              >
                                #{ord.order_number || ord.id?.slice(0, 8)}
                              </button>
                            </td>

                            {/* Payment Method */}
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              {isWhatsapp ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold bg-amber-50 text-[#e58400] border border-amber-300">
                                  <MessageCircle className="w-3 h-3 text-[#e58400]" />
                                  <span>WhatsApp</span>
                                </span>
                              ) : isPhonePe ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold bg-purple-50 text-purple-700 border border-purple-200">
                                  <Smartphone className="w-3 h-3 text-purple-600" />
                                  <span>PhonePe</span>
                                </span>
                              ) : isGPay ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                                  <QrCode className="w-3 h-3 text-blue-600" />
                                  <span>Google Pay</span>
                                </span>
                              ) : isPaytm ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold bg-sky-50 text-sky-700 border border-sky-200">
                                  <Smartphone className="w-3 h-3 text-sky-600" />
                                  <span>Paytm</span>
                                </span>
                              ) : isBhim ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                                  <QrCode className="w-3 h-3 text-amber-600" />
                                  <span>BHIM UPI</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold bg-amber-50 text-[#e58400] border border-amber-300">
                                  <QrCode className="w-3 h-3" />
                                  <span>Legacy UPI</span>
                                </span>
                              )}
                            </td>

                            {/* Screenshot Thumbnail */}
                            <td className="py-3.5 px-4">
                              {screenshotUrl ? (
                                <button
                                  type="button"
                                  onClick={() => setAdminZoomScreenshot(screenshotUrl)}
                                  className="relative group block cursor-pointer"
                                  title="Click to view full screenshot"
                                >
                                  <img
                                    src={screenshotUrl}
                                    alt="Payment Receipt"
                                    className="w-10 h-10 rounded-lg object-cover border border-slate-200 shadow-2xs group-hover:opacity-80 transition-opacity"
                                  />
                                  <span className="absolute inset-0 flex items-center justify-center bg-black/40 text-white rounded-lg opacity-0 group-hover:opacity-100 transition-opacity">
                                    <Eye className="w-3.5 h-3.5" />
                                  </span>
                                </button>
                              ) : (
                                <span className="text-[10px] text-slate-400 italic">No Image</span>
                              )}
                            </td>

                            {/* AI Fraud Screening Verdict Badge */}
                            <td className="py-3.5 px-4">
                              {aiAnalysis ? (
                                <div className="space-y-0.5">
                                  <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                                    aiAnalysis.recommended_action === 'DETAILS_MATCH'
                                      ? 'bg-amber-50 text-amber-800 border border-amber-300'
                                      : aiAnalysis.recommended_action === 'REVIEW_REQUIRED'
                                      ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                      : 'bg-rose-50 text-rose-700 border border-rose-200'
                                  }`}>
                                    <Sparkles className="w-3 h-3" />
                                    <span>
                                      {aiAnalysis.recommended_action === 'DETAILS_MATCH'
                                        ? 'Details Match'
                                        : aiAnalysis.recommended_action === 'REVIEW_REQUIRED'
                                        ? 'Review Req'
                                        : 'Fraud Risk'}
                                    </span>
                                  </span>
                                  <span className="text-[10px] text-slate-500 block font-mono">
                                    Score: {aiAnalysis.confidence_score}%
                                  </span>
                                </div>
                              ) : (
                                <span className="text-[10px] text-slate-400">Manual Check</span>
                              )}
                            </td>

                            {/* Reference / UTR with Copy button */}
                            <td className="py-3.5 px-4 font-mono font-bold text-slate-700 whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5 bg-slate-50 px-2 py-0.5 rounded border border-slate-200">
                                <span className="tracking-wide text-xs">{displayUtr}</span>
                                {!isWhatsapp && utrRef && (
                                  <button
                                    onClick={() => {
                                      navigator.clipboard?.writeText(utrRef);
                                      showToast(`Copied UTR: ${utrRef}`, 'success');
                                    }}
                                    className="text-slate-400 hover:text-slate-900 cursor-pointer p-0.5"
                                    title="Copy UTR to check bank ledger"
                                  >
                                    <Copy className="w-3 h-3" />
                                  </button>
                                )}
                              </div>
                            </td>

                            {/* Amount */}
                            <td className="py-3.5 px-4 font-extrabold text-[#e58400] tabular-nums text-sm whitespace-nowrap">
                              {formatPrice(ord.total_amount)}
                            </td>

                            {/* Submission Date */}
                            <td className="py-3.5 px-4 text-slate-500 text-[11px] whitespace-nowrap">
                              {submissionDate}
                            </td>

                            {/* Status */}
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              {isVerified ? (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-amber-50 text-[#e58400] border border-amber-300 flex items-center gap-1 w-fit">
                                  <CheckCircle2 className="w-3 h-3" />
                                  <span>Verified</span>
                                </span>
                              ) : isRejected ? (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-rose-50 text-rose-700 border border-rose-200 flex items-center gap-1 w-fit">
                                  <AlertCircle className="w-3 h-3" />
                                  <span>Rejected</span>
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-amber-50 text-amber-800 border border-amber-200 flex items-center gap-1 w-fit">
                                  <Clock className="w-3 h-3" />
                                  <span>Pending</span>
                                </span>
                              )}
                            </td>

                            {/* Actions */}
                            <td className="py-3.5 px-4 text-right whitespace-nowrap">
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  onClick={() => setViewingPaymentOrder(ord)}
                                  className="px-2.5 py-1 text-slate-500 hover:text-slate-900 bg-slate-50 hover:bg-slate-200 font-semibold text-xs rounded-lg transition-colors cursor-pointer"
                                  title="View Payment Details"
                                >
                                  View Details
                                </button>

                                {isPending && (
                                  <>
                                    <button
                                      onClick={() => {
                                        setVerifyingOrder(ord);
                                        setAdminNotes('');
                                      }}
                                      className="px-2.5 py-1 bg-amber-700 hover:bg-amber-500 text-white font-bold text-xs rounded-lg transition-colors cursor-pointer shadow-2xs"
                                      title={isWhatsapp ? 'Confirm WhatsApp order & mark paid' : 'Verify UTR against merchant ledger'}
                                    >
                                      {isWhatsapp ? 'Confirm / Mark Paid' : 'Verify UTR'}
                                    </button>
                                    {!isWhatsapp && (
                                      <button
                                        onClick={() => {
                                          setRequestingScreenshotOrder(ord);
                                          setRequestMessage('');
                                        }}
                                        className="px-2 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 font-bold text-xs rounded-lg transition-colors cursor-pointer"
                                        title="Request clearer or replacement receipt screenshot"
                                      >
                                        Req Receipt
                                      </button>
                                    )}
                                    <button
                                      onClick={() => {
                                        setRejectingOrder(ord);
                                        setRejectionReason('');
                                      }}
                                      className="px-2 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold text-xs rounded-lg transition-colors cursor-pointer"
                                      title="Reject order / payment"
                                    >
                                      Reject
                                    </button>
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ===================================================================== */}
        {/* 8. SALES ANALYTICS (REAL DATABASE AGGREGATIONS & TIME PERIODS) */}
        {/* ===================================================================== */}
        {ENABLE_ADMIN_ORDER_MANAGEMENT && activeSection === 'analytics' && (
          <div className="space-y-6">
            {/* Range Toggle & KPI Summary */}
            <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h3 className="font-bold text-base text-slate-900">Commercial Performance Analytics</h3>
                <p className="text-xs text-slate-500">Live aggregations computed directly from customer orders</p>
              </div>

              <div className="flex items-center gap-1.5 bg-slate-50 p-1 rounded-xl">
                {(['7d', '30d', 'all'] as const).map((r) => (
                  <button
                    key={r}
                    onClick={() => setAnalyticsRange(r)}
                    className={`px-3 py-1 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                      analyticsRange === r
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-500 hover:text-slate-900'
                    }`}
                  >
                    {r === '7d' ? 'Last 7 Days' : r === '30d' ? 'Last 30 Days' : 'All Time'}
                  </button>
                ))}
              </div>
            </div>

            {/* Time Period Revenue Breakdowns (Today, Week, Month, Year) */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-1">
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Today's Revenue</span>
                <div className="text-2xl font-black text-slate-900 tabular-nums">
                  {formatPrice(periodRevenueStats.todayRev)}
                </div>
                <div className="text-[10px] text-[#e58400] font-semibold">Today's settled gross</div>
              </div>

              <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-1">
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">This Week (7 Days)</span>
                <div className="text-2xl font-black text-slate-900 tabular-nums">
                  {formatPrice(periodRevenueStats.weekRev)}
                </div>
                <div className="text-[10px] text-slate-500">Trailing 7-day volume</div>
              </div>

              <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-1">
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">This Month (30 Days)</span>
                <div className="text-2xl font-black text-slate-900 tabular-nums">
                  {formatPrice(periodRevenueStats.monthRev)}
                </div>
                <div className="text-[10px] text-slate-500">Trailing 30-day volume</div>
              </div>

              <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-1">
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Year-to-Date Gross</span>
                <div className="text-2xl font-black text-[#e58400] tabular-nums">
                  {formatPrice(periodRevenueStats.yearRev)}
                </div>
                <div className="text-[10px] text-[#e58400] font-semibold">Calendar year cumulative</div>
              </div>
            </div>

            {/* Core Commercial Ratios */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-1">
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Total Revenue</span>
                <div className="text-2xl font-black text-slate-900 tabular-nums">{formatPrice(totalRevenue)}</div>
                <div className="text-[10px] text-slate-500">All-time settled orders</div>
              </div>

              <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-1">
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Average Order Value (AOV)</span>
                <div className="text-2xl font-black text-slate-900 tabular-nums">
                  {formatPrice(totalOrders > 0 ? totalRevenue / totalOrders : 0)}
                </div>
                <div className="text-[10px] text-slate-500">Mean spend per checkout</div>
              </div>

              <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-1">
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Payment Settlement Rate</span>
                <div className="text-2xl font-black text-[#e58400] tabular-nums">
                  {totalOrders > 0
                    ? Math.round(((totalOrders - pendingUpiPayments.length) / totalOrders) * 100)
                    : 100}%
                </div>
                <div className="text-[10px] text-slate-500">Confirmed &amp; captured funds</div>
              </div>

              <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-1">
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Fulfillment Rate</span>
                <div className="text-2xl font-black text-blue-600 tabular-nums">
                  {totalOrders > 0 ? Math.round((deliveredOrders / totalOrders) * 100) : 0}%
                </div>
                <div className="text-[10px] text-slate-500">Delivered customer orders</div>
              </div>
            </div>

            {/* Dynamic Charts Row */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Chart 1: Real Daily Revenue Trajectory */}
              <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="font-bold text-sm text-slate-900">Revenue Trajectory</h4>
                    <p className="text-[11px] text-slate-500">Daily gross sales distribution across the past 7 days</p>
                  </div>
                  <span className="text-xs font-mono font-bold text-[#e58400] bg-amber-50 px-2 py-0.5 rounded border border-amber-300">
                    INR (₹)
                  </span>
                </div>

                {orders.length === 0 ? (
                  <div className="h-56 flex flex-col items-center justify-center text-center p-6 bg-slate-50 rounded-xl border border-dashed border-slate-200 space-y-2">
                    <BarChart3 className="w-8 h-8 text-slate-700" />
                    <p className="text-xs font-bold text-slate-500">No Sales Transactions Recorded</p>
                    <p className="text-[11px] text-slate-400 max-w-xs">
                      When customers complete orders, daily revenue trajectories will appear here dynamically.
                    </p>
                  </div>
                ) : (
                  <div className="h-56 w-full pt-4 flex flex-col justify-between">
                    {/* SVG Bar Chart with real calculated scale */}
                    {(() => {
                      const maxDaily = Math.max(...dailyTrajectory.map((d) => d.total), 100);
                      return (
                        <div className="h-44 w-full flex items-end justify-between gap-2 px-2 pb-2 border-b border-slate-200">
                          {dailyTrajectory.map((d, i) => {
                            const barHeight = Math.max(8, Math.round((d.total / maxDaily) * 140));
                            return (
                              <div key={i} className="flex-1 flex flex-col items-center gap-1 group relative">
                                <span className="text-[9px] font-mono text-slate-500 opacity-0 group-hover:opacity-100 transition-opacity absolute -top-5 whitespace-nowrap bg-slate-900 text-white px-1.5 py-0.5 rounded z-10">
                                  {formatPrice(d.total)} ({d.orderCount} ord)
                                </span>
                                <div
                                  style={{ height: `${barHeight}px` }}
                                  className={`w-full max-w-[40px] rounded-t-lg transition-all ${
                                    d.total > 0
                                      ? 'bg-gradient-to-t from-[#e58400] to-amber-500 hover:to-amber-200'
                                      : 'bg-slate-50'
                                  }`}
                                />
                                <span className="text-[10px] font-bold text-slate-500 truncate mt-1">
                                  {d.dayLabel}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      );
                    })()}
                  </div>
                )}
              </div>

              {/* Chart 2: Dynamic Category Sales Breakdown */}
              <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-4">
                <div>
                  <h4 className="font-bold text-sm text-slate-900">Department Sales Breakdown</h4>
                  <p className="text-[11px] text-slate-500">Revenue generation across active catalog categories</p>
                </div>

                {categoryRevenueBreakdown.length === 0 ? (
                  <div className="h-56 flex flex-col items-center justify-center text-center p-6 bg-slate-50 rounded-xl border border-dashed border-slate-200 space-y-2">
                    <PieChart className="w-8 h-8 text-slate-700" />
                    <p className="text-xs font-bold text-slate-500">No Category Breakdown Yet</p>
                    <p className="text-[11px] text-slate-400 max-w-xs">
                      Category share distribution will populate once customer orders are placed.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3.5 pt-2 max-h-56 overflow-y-auto">
                    {categoryRevenueBreakdown.map((cat, i) => (
                      <div key={i} className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="font-semibold text-slate-700">{cat.name}</span>
                          <div className="space-x-2">
                            <span className="font-bold text-slate-900 tabular-nums">
                              {formatPrice(cat.total)}
                            </span>
                            <span className="text-slate-400 text-[11px]">({cat.percentage}%)</span>
                          </div>
                        </div>
                        <div className="w-full h-2 bg-slate-50 rounded-full overflow-hidden">
                          <div
                            className={`h-full ${cat.color} rounded-full transition-all`}
                            style={{ width: `${Math.max(5, cat.percentage)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Dynamic Top Selling Products Leaderboard */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-3">
              <h4 className="font-bold text-sm text-slate-900">Top Selling Products</h4>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 uppercase font-mono tracking-wider text-[10px] border-y border-slate-200">
                    <tr>
                      <th className="py-2.5 px-3">Product Name</th>
                      <th className="py-2.5 px-3">Category</th>
                      <th className="py-2.5 px-3">Price</th>
                      <th className="py-2.5 px-3">Stock Units</th>
                      <th className="py-2.5 px-3 text-right">Units Sold</th>
                      <th className="py-2.5 px-3 text-right">Gross Sales</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {topSellingProducts.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-xs text-slate-400">
                          No product checkout units recorded yet. Top sellers will dynamically rank here.
                        </td>
                      </tr>
                    ) : (
                      topSellingProducts.map((p, idx) => (
                        <tr key={p.id} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-3 font-semibold text-slate-900">
                            <span className="text-slate-400 font-mono mr-2">#{idx + 1}</span>
                            {p.name}
                          </td>
                          <td className="py-2.5 px-3 text-slate-500">{p.category}</td>
                          <td className="py-2.5 px-3 font-bold text-slate-900 tabular-nums">
                            {formatPrice(p.price)}
                          </td>
                          <td className="py-2.5 px-3 tabular-nums text-slate-500">{p.stockCount} units</td>
                          <td className="py-2.5 px-3 text-right font-bold text-[#e58400] tabular-nums">
                            {p.unitsSold} sold
                          </td>
                          <td className="py-2.5 px-3 text-right font-extrabold text-slate-900 tabular-nums">
                            {formatPrice(p.revenue)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ===================================================================== */}
        {/* 9. ADMIN PROFILE & SECURITY SETTINGS */}
        {/* ===================================================================== */}
        {activeSection === 'settings' && (
          <div className="space-y-6 max-w-4xl">
            {/* Admin Profile Card */}
            <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-xs space-y-5">
              <div className="flex items-center justify-between pb-4 border-b border-slate-200">
                <div className="flex items-center gap-3.5">
                  <div className="w-14 h-14 rounded-2xl bg-[#e58400] text-white font-black text-lg flex items-center justify-center shadow-md shadow-amber-900/10">
                    {adminAvatar || user?.avatar || (adminFullName || user?.name || 'AD').substring(0, 2).toUpperCase()}
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-slate-900">{adminFullName || user?.name || 'Administrator'}</h3>
                    <p className="text-xs text-slate-500 font-mono">{user?.email || 'admin@shopcart.com'}</p>
                    <div className="flex items-center gap-2 mt-1">
                      <span className="text-[10px] uppercase font-mono font-bold tracking-wider px-2 py-0.5 bg-purple-50 text-purple-700 rounded border border-purple-200">
                        Role: {user?.role || 'admin'}
                      </span>
                      <span className="text-[10px] text-[#e58400] bg-amber-50 px-2 py-0.5 rounded border border-amber-300 font-semibold">
                        RBAC Authorized
                      </span>
                    </div>
                  </div>
                </div>

                <button
                  onClick={async () => {
                    await logout();
                    showToast('Signed out of Administrator Console', 'info');
                    onNavigate('admin-login');
                  }}
                  className="px-4 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold rounded-xl border border-rose-200 transition-colors cursor-pointer"
                >
                  Sign Out
                </button>
              </div>

              {/* Edit Admin Profile Form */}
              <form onSubmit={handleSaveAdminProfile} className="space-y-4 pt-2">
                <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider font-mono">
                  Update Administrator Credentials
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div>
                    <label className="block text-slate-500 font-bold mb-1">Full Name</label>
                    <input
                      type="text"
                      value={adminFullName}
                      onChange={(e) => setAdminFullName(e.target.value)}
                      placeholder="e.g. Sarah Connor"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-[#e58400] focus:bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 font-bold mb-1">Phone Number</label>
                    <input
                      type="tel"
                      value={adminPhone}
                      onChange={(e) => setAdminPhone(e.target.value)}
                      placeholder="e.g. +1 (555) 234-5678"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-[#e58400] focus:bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 font-bold mb-1">Avatar Initials / Icon</label>
                    <input
                      type="text"
                      value={adminAvatar}
                      onChange={(e) => setAdminAvatar(e.target.value)}
                      placeholder="e.g. SC or URL"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-[#e58400] focus:bg-white"
                    />
                  </div>
                </div>

                <div className="flex justify-end pt-1">
                  <button
                    type="submit"
                    disabled={isSavingAdminProfile}
                    className="px-4 py-2 bg-[#e58400] hover:bg-[#c76f00] text-white font-bold text-xs rounded-xl shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {isSavingAdminProfile ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        <span>Saving...</span>
                      </>
                    ) : (
                      <>
                        <Save className="w-3.5 h-3.5" />
                        <span>Save Profile Changes</span>
                      </>
                    )}
                  </button>
                </div>
              </form>

              {/* Database Health & Ping Test */}
              <div className="space-y-3 pt-3 border-t border-slate-200">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider font-mono">
                      Supabase Database Connectivity
                    </h4>
                    <p className="text-[11px] text-slate-500">Real-time health check on public PostgreSQL tables</p>
                  </div>

                  <button
                    onClick={handlePingDatabase}
                    disabled={isPingingDb}
                    className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-lg flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Activity className={`w-3.5 h-3.5 ${isPingingDb ? 'animate-spin text-amber-500' : ''}`} />
                    <span>{isPingingDb ? 'Pinging...' : 'Test Database Latency'}</span>
                  </button>
                </div>

                <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div>
                    <span className="text-slate-500 block text-[10px] uppercase font-mono">Status</span>
                    <strong className="text-[#e58400] font-bold flex items-center gap-1 mt-0.5">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{isSupabaseConfigured() ? 'Connected & Verified' : 'Local Sandbox Mode'}</span>
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[10px] uppercase font-mono">Latency</span>
                    <span className="text-slate-900 font-mono font-bold mt-0.5 block">
                      {dbPingLatency !== null ? `${dbPingLatency} ms` : 'Not tested yet'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[10px] uppercase font-mono">Security Model</span>
                    <span className="text-slate-900 font-mono font-bold mt-0.5 block">
                      10 Tables · RLS Active
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Storefront Parameters Box */}
            <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-xs space-y-4">
              <h3 className="text-sm font-bold text-slate-900">Store Parameters &amp; Shipping Rates</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div>
                  <label className="block text-slate-500 mb-1">Store Name</label>
                  <input
                    type="text"
                    disabled
                    value="Shop Cart International"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 font-semibold cursor-not-allowed"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Default Currency</label>
                  <input
                    type="text"
                    disabled
                    value="INR (₹)"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 font-mono cursor-not-allowed"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Sales Tax Calculation</label>
                  <input
                    type="text"
                    disabled
                    value="8.0% (Automated checkout rate)"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 font-mono cursor-not-allowed"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Free Shipping Threshold</label>
                  <input
                    type="text"
                    disabled
                    value="₹499.00 INR"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 font-mono cursor-not-allowed"
                  />
                </div>
              </div>
            </div>

            {/* Supabase Security Status */}
            <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-xs space-y-3">
              <div className="flex items-center gap-2 text-[#e58400] font-bold text-sm">
                <ShieldCheck className="w-5 h-5 text-[#e58400]" />
                <span>Security &amp; Authorization Enforcements</span>
              </div>
              <ul className="text-xs text-slate-500 space-y-2 list-disc list-inside leading-relaxed">
                <li>Server-side role verification queries PostgreSQL profiles table directly.</li>
                <li>Admin credentials and sensitive service role keys are never sent to the client browser.</li>
                <li>RLS policies block customers from accessing foreign orders or administrative inventory tables.</li>
                <li>Full-stack backend enforces server-side order pricing, JWT admin verification, and manual confirmation before marking orders paid.</li>
                <li>Database trigger <code>trg_protect_user_role</code> prevents customer privilege escalation.</li>
              </ul>
            </div>
          </div>
        )}

        {/* ===================================================================== */}
        {/* 10. PRODUCT VIDEOS MANAGEMENT (CLEAN VIDEO-ONLY PLAYER)                */}
        {/* ===================================================================== */}
        {activeSection === 'videos' && (
          <div className="space-y-5">
            <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-50 text-[#e58400] border border-amber-300 flex items-center justify-center">
                  <Video className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-slate-900">Product Videos</h3>
                  <p className="text-xs text-slate-500">
                    Add Instagram / external video URLs or upload MP4 videos directly to Supabase Storage (<code>shopcart-videos</code>) for native HTML5 playback.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={loadAdminVideos}
                  className="px-3 py-2 bg-slate-50 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl cursor-pointer inline-flex items-center gap-1.5"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoadingVideos ? 'animate-spin' : ''}`} />
                  <span>Refresh</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleOpenCreateVideoModal('url')}
                  className="px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 text-xs font-bold rounded-xl cursor-pointer inline-flex items-center gap-1.5 shadow-2xs"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-[#e58400]" />
                  <span>Add Video URL</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleOpenCreateVideoModal('upload')}
                  className="px-4 py-2 bg-[#e58400] hover:bg-[#c76f00] text-white text-xs font-bold rounded-xl cursor-pointer inline-flex items-center gap-1.5 shadow-xs"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload Video</span>
                </button>
              </div>
            </div>

            {videoMigrationPending && (
              <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl text-xs text-amber-800">
                <strong>Database &amp; Storage Migration Notice:</strong> Run <code>supabase/product_videos_complete_migration.sql</code> (or <code>supabase/shopcart_videos_storage_migration.sql</code> for the <code>shopcart-videos</code> bucket) in Supabase SQL Editor to configure tables and Storage RLS policies.
              </div>
            )}

            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 uppercase font-mono tracking-wider text-[10px] border-b border-slate-200">
                    <tr>
                      <th className="py-3 px-4">Order</th>
                      <th className="py-3 px-4">Title &amp; Video Source</th>
                      <th className="py-3 px-4">Associated Product</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {isLoadingVideos ? (
                      <tr>
                        <td colSpan={5} className="py-10 text-center text-slate-400">
                          Loading product videos...
                        </td>
                      </tr>
                    ) : adminVideos.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-10 text-center text-slate-400">
                          No product videos added yet. Use &ldquo;Add Video URL&rdquo; or &ldquo;Upload Video&rdquo; to publish your first product video.
                        </td>
                      </tr>
                    ) : (
                      adminVideos.map((vid) => {
                        const sourceInfo = parseCleanVideoUrl(vid.videoUrl);
                        const matchedProduct =
                          vid.product || products.find((p) => p.id === vid.productId);
                        return (
                          <tr key={vid.id} className="hover:bg-slate-50/70">
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <span className="px-2 py-0.5 rounded-md bg-slate-50 text-slate-700 font-mono font-bold text-[11px]">
                                  #{Number(vid.displayOrder || 0)}
                                </span>
                                <div className="flex flex-col">
                                  <button
                                    type="button"
                                    onClick={() => handleAdjustVideoOrder(vid, -1)}
                                    title="Move earlier"
                                    className="text-[10px] leading-none text-slate-500 hover:text-slate-900 cursor-pointer px-1"
                                  >
                                    ▲
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleAdjustVideoOrder(vid, 1)}
                                    title="Move later"
                                    className="text-[10px] leading-none text-slate-500 hover:text-slate-900 cursor-pointer px-1"
                                  >
                                    ▼
                                  </button>
                                </div>
                              </div>
                            </td>
                            <td className="py-3.5 px-4">
                              <div className="font-bold text-slate-900">{vid.title}</div>
                              {vid.description && (
                                <div className="text-[11px] text-slate-500 line-clamp-1 max-w-sm">
                                  {vid.description}
                                </div>
                              )}
                              <div className="flex items-center gap-2 mt-1 flex-wrap">
                                <span
                                  className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${
                                    sourceInfo.valid && sourceInfo.kind === 'direct'
                                      ? 'bg-amber-50 text-[#e58400] border-amber-300'
                                      : 'bg-amber-50 text-amber-800 border-amber-200'
                                  }`}
                                >
                                  {sourceInfo.valid
                                    ? sourceInfo.kind === 'direct'
                                      ? `${sourceInfo.providerLabel} (Native Player)`
                                      : `${sourceInfo.providerLabel} (External Fallback)`
                                    : 'Unsupported URL'}
                                </span>
                                <span className="text-[10px] font-mono text-slate-600 truncate max-w-[240px]">
                                  {vid.videoUrl}
                                </span>
                              </div>
                            </td>
                            <td className="py-3.5 px-4 text-slate-700 font-medium">
                              {matchedProduct ? (
                                <div>
                                  <div className="font-semibold text-slate-900 truncate max-w-[180px]">
                                    {matchedProduct.name}
                                  </div>
                                  <div className="text-[10px] text-slate-500">
                                    {formatPrice(matchedProduct.price)}
                                  </div>
                                </div>
                              ) : (
                                <span className="text-slate-400">General Showcase</span>
                              )}
                            </td>
                            <td className="py-3.5 px-4">
                              <button
                                type="button"
                                onClick={() => handleToggleVideoActive(vid)}
                                className={`px-2.5 py-1 rounded-full text-[10px] font-bold uppercase border cursor-pointer ${
                                  vid.isActive
                                    ? 'bg-amber-50 text-[#e58400] border-amber-300'
                                    : 'bg-slate-50 text-slate-500 border-slate-200'
                                }`}
                              >
                                {vid.isActive ? 'Active' : 'Inactive'}
                              </button>
                            </td>
                            <td className="py-3.5 px-4 text-right space-x-1.5 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => handleOpenEditVideoModal(vid)}
                                className="px-2.5 py-1 bg-slate-50 hover:bg-slate-200 text-slate-700 font-semibold rounded-lg cursor-pointer"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteVideo(vid)}
                                className="px-2.5 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold rounded-lg cursor-pointer"
                              >
                                Delete
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ===================================================================== */}
        {/* 10B. BANNERS & ADVERTISING POSTERS MANAGEMENT                         */}
        {/* ===================================================================== */}
        {activeSection === 'promos' && (
          <StorefrontPromosManager products={products} categories={categories} />
        )}

        {/* ===================================================================== */}
        {/* 10C. DIGITAL PRODUCTS & CATEGORIES MANAGEMENT                         */}
        {/* ===================================================================== */}
        {activeSection === 'digital' && <DigitalProductsManager />}

        {/* ===================================================================== */}
        {/* 10C-2. SHOPCART STUDIO SERVICES, TEMPLATES & AI BUILDERS MANAGEMENT   */}
        {/* ===================================================================== */}
        {activeSection === 'studio' && <StudioManager />}

        {/* ===================================================================== */}
        {/* 10D. PROMOTIONAL OFFERS & ENGAGEMENT ANALYTICS (AI-ENHANCED)          */}
        {/* ===================================================================== */}
        {activeSection === 'offers' && <AdminOffersManager categories={categories} />}
        {activeSection === 'ai-analytics' && <AdminAnalyticsDashboard />}

        {/* ===================================================================== */}
        {/* 11. PRODUCT REVIEWS MODERATION                                        */}
        {/* ===================================================================== */}
        {activeSection === 'reviews' && (
          <div className="space-y-5">
            <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-800 border border-amber-200 flex items-center justify-center">
                  <MessageSquare className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-slate-900">Verified Product Reviews Moderation</h3>
                  <p className="text-xs text-slate-500">
                    Review customer-submitted verified purchase feedback and moderate visibility
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                {(['all', 'approved', 'hidden', 'pending', 'rejected'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setReviewStatusFilter(st)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold capitalize cursor-pointer ${
                      reviewStatusFilter === st
                        ? 'bg-[#e58400] text-white'
                        : 'bg-slate-50 text-slate-500 hover:bg-slate-200'
                    }`}
                  >
                    {st}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={loadAdminReviews}
                  className="px-3 py-1.5 bg-slate-50 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl cursor-pointer inline-flex items-center gap-1"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoadingReviews ? 'animate-spin' : ''}`} />
                  <span>Refresh</span>
                </button>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 uppercase font-mono tracking-wider text-[10px] border-b border-slate-200">
                    <tr>
                      <th className="py-3 px-4">Customer &amp; Product</th>
                      <th className="py-3 px-4">Rating</th>
                      <th className="py-3 px-4">Review</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Moderation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {isLoadingReviews ? (
                      <tr>
                        <td colSpan={5} className="py-10 text-center text-slate-400">
                          Loading verified customer reviews...
                        </td>
                      </tr>
                    ) : (
                      (() => {
                        const visible = adminReviews.filter(
                          (r) => reviewStatusFilter === 'all' || (r.moderationStatus || 'approved') === reviewStatusFilter
                        );
                        if (visible.length === 0) {
                          return (
                            <tr>
                              <td colSpan={5} className="py-10 text-center text-slate-400">
                                No product reviews match the selected filter.
                              </td>
                            </tr>
                          );
                        }
                        return visible.map((rev) => {
                          const prodName =
                            products.find((p) => p.id === rev.productId)?.name || rev.productId;
                          const st = rev.moderationStatus || 'approved';
                          return (
                            <tr key={rev.id} className="hover:bg-slate-50/70">
                              <td className="py-3.5 px-4">
                                <div className="font-bold text-slate-900">{rev.author}</div>
                                <div className="text-[11px] text-[#e58400] font-semibold truncate max-w-[180px]">
                                  {prodName}
                                </div>
                                <div className="text-[10px] text-slate-400">{rev.date}</div>
                              </td>
                              <td className="py-3.5 px-4 whitespace-nowrap">
                                <span className="inline-flex items-center gap-1 font-bold text-amber-500">
                                  <Star className="w-3.5 h-3.5 fill-amber-400" />
                                  <span>{rev.rating}/5</span>
                                </span>
                              </td>
                              <td className="py-3.5 px-4 max-w-sm">
                                {rev.title && <div className="font-bold text-slate-700">{rev.title}</div>}
                                <p className="text-slate-500 line-clamp-2">{rev.comment}</p>
                              </td>
                              <td className="py-3.5 px-4">
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase border ${
                                    st === 'approved'
                                      ? 'bg-amber-50 text-[#e58400] border-amber-300'
                                      : st === 'hidden'
                                      ? 'bg-slate-50 text-slate-500 border-slate-200'
                                      : 'bg-rose-50 text-rose-700 border-rose-200'
                                  }`}
                                >
                                  {st}
                                </span>
                              </td>
                              <td className="py-3.5 px-4 text-right whitespace-nowrap space-x-1">
                                {st !== 'approved' && (
                                  <button
                                    type="button"
                                    onClick={() => handleModerateReview(rev.id, 'approved')}
                                    className="px-2.5 py-1 bg-amber-700 hover:bg-amber-500 text-white font-bold rounded-lg cursor-pointer"
                                  >
                                    Approve
                                  </button>
                                )}
                                {st !== 'hidden' && (
                                  <button
                                    type="button"
                                    onClick={() => handleModerateReview(rev.id, 'hidden')}
                                    className="px-2.5 py-1 bg-slate-50 hover:bg-slate-200 text-slate-700 font-bold rounded-lg cursor-pointer inline-flex items-center gap-1"
                                  >
                                    <EyeOff className="w-3 h-3" />
                                    <span>Hide</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleDeleteAdminReview(rev.id)}
                                  className="px-2.5 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold rounded-lg cursor-pointer"
                                >
                                  Delete
                                </button>
                              </td>
                            </tr>
                          );
                        });
                      })()
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* --------------------------------------------------------------------- */}
      {/* MODAL 1: ORDER COMPLETE DETAILS & LOGISTICS TRACKING DRAWER */}
      {/* --------------------------------------------------------------------- */}
      {selectedOrderDetails && (() => {
        const pay = selectedOrderDetails.payment_records?.[0] || {};
        const pMethod = (selectedOrderDetails.paymentMethod || pay.payment_method || 'all_upi').toLowerCase();
        const pStatus = (pay.payment_status || selectedOrderDetails.paymentStatus || 'pending_admin_verification').toLowerCase();
        const isVerified = pStatus === 'verified';
        const isRefunded = pStatus === 'refunded' || selectedOrderDetails.status === 'refunded';
        const isFailed = pStatus === 'failed' || pStatus === 'rejected';
        const isPending = !isVerified && !isRefunded && !isFailed;
        const utrRef = pay.transaction_reference || selectedOrderDetails.transactionReference || 'N/A';
        const currentStatus = normalizeOrderStatus(selectedOrderDetails.status);
        const orderDateStr = selectedOrderDetails.created_at
          ? new Date(selectedOrderDetails.created_at).toLocaleString('en-US', {
              month: 'short',
              day: 'numeric',
              year: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            })
          : 'Recent';

        const shipAddr = selectedOrderDetails.shipping_address || {};
        const customerFullName =
          selectedOrderDetails.customer_name ||
          shipAddr.fullName ||
          shipAddr.name ||
          selectedOrderDetails.guest_email ||
          'Customer';
        const customerEmail =
          selectedOrderDetails.customer_email ||
          shipAddr.email ||
          selectedOrderDetails.guest_email ||
          '';
        const customerPhone =
          selectedOrderDetails.customer_phone ||
          shipAddr.phone ||
          shipAddr.mobile ||
          '';

        const rawItems = Array.isArray(selectedOrderDetails.order_items) ? selectedOrderDetails.order_items : [];

        // Progress step index
        const statusSteps = [
          { key: 'pending_confirmation', label: 'Pending Confirmation' },
          { key: 'confirmed', label: 'Confirmed' },
          { key: 'processing', label: 'Processing' },
          { key: 'shipped', label: 'Shipped' },
          { key: 'out_for_delivery', label: 'Out for Delivery' },
          { key: 'delivered', label: 'Delivered' },
        ];
        const normalizedForStepper = currentStatus === 'order_placed' ? 'pending_confirmation' : currentStatus;
        const currentStepIdx = statusSteps.findIndex((s) => s.key === normalizedForStepper);
        const customerWhatsAppUrl = buildCustomerWhatsAppChatUrl(
          customerPhone,
          `Hello ${customerFullName}, we received your Shopcart Order #${selectedOrderDetails.order_number || selectedOrderDetails.id}.`
        );

        return (
          <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto animate-in fade-in duration-200">
            <div className="bg-white rounded-3xl max-w-4xl w-full border border-slate-200 shadow-2xl p-6 sm:p-8 space-y-6 my-8 animate-in zoom-in-95 duration-200 text-slate-900 max-h-[94vh] overflow-y-auto">
              
              {/* Modal Top Header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#e58400] to-amber-800 flex items-center justify-center text-white shadow-md shadow-amber-900/15 shrink-0">
                    <Truck className="w-6 h-6" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[11px] font-mono uppercase text-[#e58400] font-bold bg-amber-50 px-2.5 py-0.5 rounded-full border border-amber-300">
                        Admin Order Console
                      </span>
                      <span className="text-xs text-slate-500 font-mono">
                        Date: <strong className="text-slate-700">{orderDateStr}</strong>
                      </span>
                    </div>
                    <div className="flex items-center gap-2 mt-1">
                      <h3 className="text-xl font-black text-slate-900 tracking-tight font-mono">
                        #{selectedOrderDetails.order_number || selectedOrderDetails.id}
                      </h3>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(selectedOrderDetails.order_number || selectedOrderDetails.id);
                          showToast('Order number copied to clipboard', 'info');
                        }}
                        className="text-slate-400 hover:text-slate-700 p-1 rounded-md transition-colors cursor-pointer"
                        title="Copy Order ID"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 self-end sm:self-center flex-wrap">
                  {customerWhatsAppUrl && (
                    <a
                      href={customerWhatsAppUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-1.5 bg-[#e58400] hover:bg-[#c76f00] text-white font-bold text-xs rounded-xl transition-colors flex items-center gap-1.5 shadow-2xs"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>WhatsApp Customer</span>
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="px-3 py-1.5 bg-slate-50 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer border border-slate-200"
                    title="Print Customer Invoice"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Print Receipt</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedOrderDetails(null)}
                    className="p-2 text-slate-400 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
                    aria-label="Close modal"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* Status & Payment Overview Bar */}
              <div className="p-4 bg-gradient-to-r from-slate-50 via-amber-50/20 to-slate-50 rounded-2xl border border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex items-center gap-3 flex-wrap">
                  <div>
                    <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400 block mb-0.5">Order Status</span>
                    <span className="px-3 py-1 rounded-xl text-xs font-bold uppercase tracking-wider inline-flex items-center gap-1.5 bg-slate-900 text-white shadow-2xs">
                      <Package className="w-3.5 h-3.5 text-[#e58400]" />
                      <span>{getStatusMeta(currentStatus).label}</span>
                    </span>
                  </div>

                  <div>
                    <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400 block mb-0.5">Payment Status</span>
                    {isVerified && (
                      <span className="px-3 py-1 rounded-xl text-xs font-bold uppercase tracking-wider inline-flex items-center gap-1.5 bg-amber-200 text-[#e58400] border border-amber-300">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Payment Verified</span>
                      </span>
                    )}
                    {isPending && (
                      <span className="px-3 py-1 rounded-xl text-xs font-bold uppercase tracking-wider inline-flex items-center gap-1.5 bg-amber-100 text-amber-800 border border-amber-300">
                        <Clock className="w-3.5 h-3.5" />
                        <span>{pStatus === 'not_required_yet' || pMethod.includes('whatsapp') ? 'Not Required Yet (WhatsApp)' : 'Pending Verification'}</span>
                      </span>
                    )}
                    {isFailed && (
                      <span className="px-3 py-1 rounded-xl text-xs font-bold uppercase tracking-wider inline-flex items-center gap-1.5 bg-rose-100 text-rose-700 border border-rose-300">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>Payment Failed</span>
                      </span>
                    )}
                    {isRefunded && (
                      <span className="px-3 py-1 rounded-xl text-xs font-bold uppercase tracking-wider inline-flex items-center gap-1.5 bg-purple-100 text-purple-700 border border-purple-300">
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Refunded</span>
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400 block">Grand Total</span>
                    <span className="text-xl font-black text-[#e58400] tabular-nums">
                      {formatPrice(Number(selectedOrderDetails.total_amount))}
                    </span>
                  </div>
                </div>
              </div>

              {/* Canonical Progression Stepper (6-Stage Pipeline) */}
              <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-[11px] font-mono uppercase font-bold text-slate-700 tracking-wider flex items-center gap-1.5">
                    <TrendingUp className="w-3.5 h-3.5 text-[#e58400]" />
                    <span>Order Lifecycle Progression</span>
                  </span>
                  <span className="text-[10px] text-slate-500 font-mono">
                    Step {currentStepIdx >= 0 ? currentStepIdx + 1 : 0} of 6
                  </span>
                </div>

                {currentStatus === 'cancelled' || currentStatus === 'refunded' ? (
                  <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl flex items-center gap-2 text-xs font-bold text-rose-700">
                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                    <span>This order has been marked as {currentStatus.toUpperCase()}. Normal delivery progression is paused.</span>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 pt-1">
                    {statusSteps.map((step, idx) => {
                      const isComplete = currentStepIdx >= idx;
                      const isCurrent = currentStepIdx === idx;
                      return (
                        <div
                          key={step.key}
                          className={`p-2.5 rounded-xl border text-center transition-all ${
                            isCurrent
                              ? 'bg-[#e58400] text-white border-amber-300 shadow-sm font-bold scale-[1.02]'
                              : isComplete
                              ? 'bg-amber-200 text-amber-900 border-amber-300 font-semibold'
                              : 'bg-white text-slate-400 border-slate-200'
                          }`}
                        >
                          <div className="text-[9px] font-mono uppercase mb-0.5 opacity-80">
                            Stage {idx + 1}
                          </div>
                          <div className="text-[11px] leading-tight">
                            {step.label}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Order Status Controller */}
              <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-2xs space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-700 uppercase font-mono tracking-wider flex items-center gap-1.5">
                    <SlidersHorizontal className="w-3.5 h-3.5 text-[#e58400]" />
                    <span>Status Management &amp; Audit</span>
                  </span>
                  <span className="text-[10px] text-slate-500 font-mono">Changes persist to Supabase &amp; Timeline</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1 font-medium">Change Order Status</label>
                    <select
                      value={currentStatus}
                      onChange={(e) =>
                        handleUpdateOrderStatus(
                          selectedOrderDetails.id || selectedOrderDetails.order_number,
                          e.target.value
                        )
                      }
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 font-bold focus:outline-none focus:border-[#e58400] cursor-pointer"
                    >
                      <option value="order_placed">1. Pending Confirmation</option>
                      <option value="confirmed">2. Confirmed</option>
                      <option value="processing">3. Processing</option>
                      <option value="shipped">4. Shipped</option>
                      <option value="out_for_delivery">5. Out for Delivery</option>
                      <option value="delivered">6. Delivered</option>
                      <option value="cancelled">7. Cancelled</option>
                      <option value="refunded">8. Refunded</option>
                    </select>
                  </div>

                  <div className="sm:col-span-2 text-[11px] text-slate-500 bg-slate-50 p-2.5 rounded-xl border border-slate-200 leading-relaxed">
                    <strong className="text-slate-700 block mb-0.5">Order &amp; Payment Separation Rule:</strong>
                    A pending payment does not automatically cancel an order, nor does changing delivery status automatically mark a payment as paid. Every action is audited.
                  </div>
                </div>
              </div>

              {/* 2-Column Grid: Customer Information & Payment Management */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                
                {/* CARD 1: COMPLETE CUSTOMER INFORMATION */}
                <div className="bg-slate-50 p-5 rounded-2xl border border-slate-200 space-y-4">
                  <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                    <div className="flex items-center gap-2">
                      <Users className="w-4 h-4 text-[#e58400]" />
                      <h4 className="text-xs font-bold text-slate-900 uppercase font-mono tracking-wider">
                        Customer &amp; Delivery Information
                      </h4>
                    </div>
                    <span className="text-[10px] font-mono text-amber-800 bg-amber-200 px-2 py-0.5 rounded-md font-bold">
                      {selectedOrderDetails.user_id ? 'Registered Account' : 'Guest Checkout'}
                    </span>
                  </div>

                  <div className="space-y-3 text-xs">
                    <div>
                      <span className="text-[10px] uppercase font-mono text-slate-400 block">Full Name</span>
                      <strong className="text-sm text-slate-900 block mt-0.5">{customerFullName}</strong>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <span className="text-[10px] uppercase font-mono text-slate-400 block">Email Address</span>
                        {customerEmail ? (
                          <a
                            href={`mailto:${customerEmail}`}
                            className="text-slate-700 font-semibold hover:text-[#c76f00] transition-colors flex items-center gap-1 mt-0.5 truncate"
                          >
                            <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span className="truncate">{customerEmail}</span>
                          </a>
                        ) : (
                          <span className="text-slate-400 font-mono mt-0.5 block">Not provided</span>
                        )}
                      </div>

                      <div>
                        <span className="text-[10px] uppercase font-mono text-slate-400 block">Mobile Number</span>
                        {customerPhone ? (
                          <a
                            href={`tel:${customerPhone}`}
                            className="text-slate-700 font-semibold hover:text-[#c76f00] transition-colors flex items-center gap-1 mt-0.5"
                          >
                            <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span>{customerPhone}</span>
                          </a>
                        ) : (
                          <span className="text-slate-400 font-mono mt-0.5 block">Not provided</span>
                        )}
                      </div>
                    </div>

                    <div className="pt-2 border-t border-slate-200">
                      <span className="text-[10px] uppercase font-mono text-slate-400 block mb-1">
                        Complete Delivery Address
                      </span>
                      <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-1">
                        {shipAddr.flatHouseNumber || shipAddr.buildingApartment ? (
                          <div className="space-y-0.5">
                            {shipAddr.flatHouseNumber && (
                              <p className="font-bold text-slate-900">
                                Flat / House No.: {shipAddr.flatHouseNumber}
                              </p>
                            )}
                            {shipAddr.buildingApartment && (
                              <p className="font-semibold text-slate-700">
                                Building / Apartment: {shipAddr.buildingApartment}
                              </p>
                            )}
                          </div>
                        ) : (
                          (shipAddr.houseBuilding || shipAddr.apartment) && (
                            <p className="font-bold text-slate-900">
                              {shipAddr.houseBuilding || shipAddr.apartment}
                            </p>
                          )
                        )}
                        {(shipAddr.streetArea || shipAddr.street) && (
                          <p className="text-slate-700">
                            Street / Road: {shipAddr.streetArea || shipAddr.street}
                          </p>
                        )}
                        {shipAddr.landmark && (
                          <p className="text-[11px] text-slate-500 flex items-center gap-1">
                            <MapPin className="w-3 h-3 text-amber-600 shrink-0" />
                            <span>Landmark: {shipAddr.landmark}</span>
                          </p>
                        )}
                        <p className="text-slate-700 font-semibold">
                          {shipAddr.city || 'City'}
                          {shipAddr.district ? `, District: ${shipAddr.district}` : ''}, {shipAddr.state || 'State'} —{' '}
                          <span className="font-mono text-amber-800">{shipAddr.pinCode || shipAddr.postalCode || 'PIN'}</span>
                        </p>
                        <p className="text-[11px] text-slate-500">{shipAddr.country || 'India'}</p>

                        {(shipAddr.deliveryInstructions || selectedOrderDetails.customer_notes) && (
                          <div className="mt-2 pt-2 border-t border-slate-200 text-[11px] text-slate-500 italic">
                            &quot;{shipAddr.deliveryInstructions || selectedOrderDetails.customer_notes}&quot;
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* CARD 2: PAYMENT MANAGEMENT & ORDER CONFIRMATION */}
                {(() => {
                  const isWhatsappOrder =
                    pMethod.includes('whatsapp') ||
                    (!pMethod && (!utrRef || utrRef === 'N/A'));
                  return (
                    <div className="bg-slate-50 p-5 rounded-2xl border border-slate-200 space-y-4">
                      <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                        <div className="flex items-center gap-2">
                          <CreditCard className="w-4 h-4 text-[#e58400]" />
                          <h4 className="text-xs font-bold text-slate-900 uppercase font-mono tracking-wider">
                            {isWhatsappOrder ? 'WhatsApp Order & Payment Status' : 'Payment Reconciliation & Audit'}
                          </h4>
                        </div>
                        <span className="text-[10px] font-mono text-slate-500">
                          {isWhatsappOrder ? 'WhatsApp Checkout' : 'Legacy UPI'}
                        </span>
                      </div>

                      <div className="space-y-3 text-xs">
                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <span className="text-[10px] uppercase font-mono text-slate-400 block">Checkout Method</span>
                            <div className="mt-1 font-bold text-slate-900 flex items-center gap-1.5">
                              <span
                                className={`w-2.5 h-2.5 rounded-full ${
                                  isWhatsappOrder
                                    ? 'bg-[#e58400]'
                                    : pMethod.includes('phonepe')
                                    ? 'bg-purple-600'
                                    : 'bg-amber-700'
                                }`}
                              />
                              <span>
                                {isWhatsappOrder
                                  ? 'WhatsApp Checkout'
                                  : pMethod.includes('phonepe')
                                  ? 'PhonePe (UPI)'
                                  : pMethod.includes('gpay') || pMethod.includes('google')
                                  ? 'Google Pay (UPI)'
                                  : pMethod.includes('paytm')
                                  ? 'Paytm (UPI)'
                                  : 'ShopCart UPI'}
                              </span>
                            </div>
                          </div>

                          <div>
                            <span className="text-[10px] uppercase font-mono text-slate-400 block">Payment Status</span>
                            <div className="mt-1">
                              {isVerified ? (
                                <span className="font-bold text-amber-800 flex items-center gap-1">
                                  <CheckCircle2 className="w-3.5 h-3.5 text-[#e58400]" />
                                  <span>Paid &amp; Confirmed</span>
                                </span>
                              ) : isFailed ? (
                                <span className="font-bold text-rose-700 flex items-center gap-1">
                                  <AlertTriangle className="w-3.5 h-3.5 text-rose-600" />
                                  <span>Rejected / Unpaid</span>
                                </span>
                              ) : isRefunded ? (
                                <span className="font-bold text-purple-700 flex items-center gap-1">
                                  <RotateCcw className="w-3.5 h-3.5 text-purple-600" />
                                  <span>Refunded</span>
                                </span>
                              ) : (
                                <span className="font-bold text-amber-800 flex items-center gap-1">
                                  <Clock className="w-3.5 h-3.5 text-amber-600" />
                                  <span>{isWhatsappOrder ? 'Pending Confirmation' : 'Pending Verification'}</span>
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        {isWhatsappOrder ? (
                          <div className="bg-amber-50 p-3 rounded-xl border border-amber-300 text-[11px] text-amber-900 space-y-1">
                            <span className="font-bold flex items-center gap-1.5 text-[#e58400]">
                              <MessageCircle className="w-3.5 h-3.5" />
                              <span>WhatsApp Business (+91 8547515968)</span>
                            </span>
                            <p className="text-slate-500 leading-relaxed">
                              Customer sends order details via WhatsApp. Confirm order and collect payment before marking paid.
                            </p>
                          </div>
                        ) : (
                          <div>
                            <span className="text-[10px] uppercase font-mono text-slate-400 block">12-Digit UPI UTR Reference</span>
                            <div className="mt-1 flex items-center justify-between bg-white px-3 py-2 rounded-xl border border-slate-200">
                              <span className="font-mono font-bold text-slate-900 text-sm tracking-wider">
                                {utrRef}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard.writeText(utrRef);
                                  showToast(`UTR ${utrRef} copied`, 'info');
                                }}
                                className="text-slate-400 hover:text-slate-900 p-1 rounded-md transition-colors cursor-pointer"
                                title="Copy UTR Reference"
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        )}

                        {/* Screenshot Preview (Legacy UPI) */}
                        {selectedOrderDetails.screenshot_url && (
                          <div className="pt-2 border-t border-slate-200">
                            <span className="text-[10px] uppercase font-mono text-slate-400 block mb-1">
                              Payment Screenshot Receipt
                            </span>
                            <div className="flex items-center gap-3 bg-white p-2.5 rounded-xl border border-slate-200">
                              <img
                                src={selectedOrderDetails.screenshot_url}
                                alt="Payment Receipt"
                                onClick={() => setAdminZoomScreenshot(selectedOrderDetails.screenshot_url)}
                                className="w-14 h-14 object-cover rounded-lg border border-slate-200 cursor-zoom-in hover:opacity-90 transition-opacity"
                              />
                              <div className="flex-1 min-w-0">
                                <span className="font-bold text-slate-700 block text-xs">Customer Uploaded Receipt</span>
                                <button
                                  type="button"
                                  onClick={() => setAdminZoomScreenshot(selectedOrderDetails.screenshot_url)}
                                  className="text-[11px] text-[#e58400] hover:underline mt-0.5 inline-flex items-center gap-1 font-semibold cursor-pointer"
                                >
                                  <Eye className="w-3 h-3" />
                                  <span>Click to inspect full screenshot</span>
                                </button>
                              </div>
                            </div>
                          </div>
                        )}

                        {/* Action Buttons */}
                        <div className="pt-3 border-t border-slate-200 flex items-center gap-2 flex-wrap">
                          {isPending && (
                            <>
                              <button
                                type="button"
                                onClick={() => setVerifyingOrder(selectedOrderDetails)}
                                className="flex-1 py-2 bg-gradient-to-r from-amber-700 to-[#e58400] hover:from-amber-700 hover:to-[#c76f00] text-white font-bold text-xs rounded-xl shadow-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>{isWhatsappOrder ? 'Confirm & Mark Paid' : 'Verify Bank Credit'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setRejectingOrder(selectedOrderDetails)}
                                className="px-3 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-300 font-bold text-xs rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer"
                              >
                                <AlertTriangle className="w-3.5 h-3.5" />
                                <span>{isWhatsappOrder ? 'Reject Order' : 'Mark Failed'}</span>
                              </button>
                            </>
                          )}

                      {isVerified && (
                        <button
                          type="button"
                          onClick={() => handleRefundOrder(selectedOrderDetails.id, selectedOrderDetails.order_number)}
                          className="px-3 py-1.5 bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-300 font-bold text-xs rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Issue Refund</span>
                        </button>
                      )}
                        </div>
                      </div>
                    </div>
                  );
                })()}

              </div>

              {/* CARD 3: ORDERED PRODUCT DETAILS & COST BREAKDOWN */}
              <div className="space-y-4 bg-white p-5 rounded-2xl border border-slate-200 shadow-2xs">
                <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                  <div className="flex items-center gap-2">
                    <Package className="w-4 h-4 text-[#e58400]" />
                    <h4 className="text-xs font-bold text-slate-900 uppercase font-mono tracking-wider">
                      Ordered Products ({rawItems.length} items)
                    </h4>
                  </div>
                  <span className="text-[10px] font-mono text-slate-400">All prices in INR</span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-500 font-mono text-[10px] uppercase border-b border-slate-200">
                      <tr>
                        <th className="py-2.5 px-3">Product</th>
                        <th className="py-2.5 px-3">Product ID</th>
                        <th className="py-2.5 px-3 text-center">Qty</th>
                        <th className="py-2.5 px-3 text-right">Unit Price</th>
                        <th className="py-2.5 px-3 text-right">Subtotal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {rawItems.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-6 text-center text-xs text-slate-400">
                            No product records attached to this order.
                          </td>
                        </tr>
                      ) : (
                        rawItems.map((it: any, idx: number) => {
                          const unitPrice = Number(it.unit_price || 0);
                          const qty = Number(it.quantity || 1);
                          const subtotal = Number(it.total_price || (unitPrice * qty));
                          const pImg =
                            it.product_image ||
                            it.product?.image_url ||
                            (Array.isArray(it.product?.images) ? it.product.images[0] : null) ||
                            '/placeholder-product.png';

                          return (
                            <tr key={idx} className="hover:bg-slate-50/70 transition-colors">
                              <td className="py-3 px-3">
                                <div className="flex items-center gap-3">
                                  <div className="w-12 h-12 rounded-xl bg-slate-50 border border-slate-200 overflow-hidden shrink-0 flex items-center justify-center">
                                    <img
                                      src={pImg}
                                      alt={it.product_name}
                                      className="w-full h-full object-cover"
                                      onError={(e) => {
                                        (e.target as HTMLImageElement).src =
                                          'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=120&auto=format&fit=crop&q=60';
                                      }}
                                    />
                                  </div>
                                  <div>
                                    <span className="font-bold text-slate-900 block leading-snug">
                                      {it.product_name || 'Shopcart Product'}
                                    </span>
                                    {(it.selected_color || it.selected_size) && (
                                      <span className="text-[10px] text-slate-500 font-mono block mt-0.5">
                                        {[it.selected_color, it.selected_size].filter(Boolean).join(' · ')}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </td>
                              <td className="py-3 px-3 font-mono text-slate-500 font-medium text-[11px]">
                                {it.product_id || 'N/A'}
                              </td>
                              <td className="py-3 px-3 text-center">
                                <span className="px-2 py-0.5 rounded-full bg-slate-50 font-bold text-slate-700 text-[11px] font-mono">
                                  {qty}
                                </span>
                              </td>
                              <td className="py-3 px-3 text-right font-mono font-medium text-slate-700">
                                {formatPrice(unitPrice)}
                              </td>
                              <td className="py-3 px-3 text-right font-mono font-bold text-slate-900">
                                {formatPrice(subtotal)}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Cost Breakdown Summary Card */}
                <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 max-w-sm ml-auto space-y-2 text-xs">
                  <div className="flex justify-between text-slate-500">
                    <span>Items Subtotal:</span>
                    <span className="font-mono font-semibold text-slate-700">
                      {formatPrice(Number(selectedOrderDetails.subtotal || 0))}
                    </span>
                  </div>

                  <div className="flex justify-between text-slate-500">
                    <span>Shipping Charges:</span>
                    <span className="font-mono font-semibold text-slate-700">
                      {Number(selectedOrderDetails.shipping_fee || 0) > 0
                        ? formatPrice(Number(selectedOrderDetails.shipping_fee))
                        : 'Free Delivery'}
                    </span>
                  </div>

                  {Number(selectedOrderDetails.tax_amount || 0) > 0 && (
                    <div className="flex justify-between text-slate-500">
                      <span>GST / Tax:</span>
                      <span className="font-mono font-semibold text-slate-700">
                        {formatPrice(Number(selectedOrderDetails.tax_amount))}
                      </span>
                    </div>
                  )}

                  {Number(selectedOrderDetails.discount_amount || 0) > 0 && (
                    <div className="flex justify-between text-[#e58400]">
                      <span>Discount ({selectedOrderDetails.coupon_code || 'Promo'}):</span>
                      <span className="font-mono font-semibold">
                        -{formatPrice(Number(selectedOrderDetails.discount_amount))}
                      </span>
                    </div>
                  )}

                  <div className="pt-2 border-t border-slate-200 flex justify-between items-center text-sm">
                    <span className="font-bold text-slate-900">Grand Total:</span>
                    <span className="font-black text-[#e58400] font-mono text-base">
                      {formatPrice(Number(selectedOrderDetails.total_amount))}
                    </span>
                  </div>
                </div>
              </div>

              {/* CARD 4: LOGISTICS & SHIPMENT TRACKING */}
              <div className="p-5 bg-slate-50 rounded-2xl border border-slate-200 space-y-4">
                <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                  <div className="flex items-center gap-2">
                    <Truck className="w-4 h-4 text-[#e58400]" />
                    <h4 className="text-xs font-bold text-slate-900 uppercase font-mono tracking-wider">
                      Logistics &amp; Courier Tracking
                    </h4>
                  </div>
                  <span className="text-[10px] text-slate-500 font-mono">Syncs to Customer Orders Portal</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1 font-medium">Carrier Partner</label>
                    <select
                      value={carrierInput}
                      onChange={(e) => setCarrierInput(e.target.value)}
                      className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-[#e58400]"
                    >
                      <option value="Shop Cart Express">Shop Cart Express</option>
                      <option value="BlueDart">BlueDart</option>
                      <option value="Delhivery">Delhivery</option>
                      <option value="DTDC Express">DTDC Express</option>
                      <option value="FedEx India">FedEx India</option>
                      <option value="India Post">India Post (Speed Post)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1 font-medium">Tracking Number / AWB</label>
                    <input
                      type="text"
                      value={trackingNumberInput}
                      onChange={(e) => setTrackingNumberInput(e.target.value)}
                      placeholder="e.g. SC-TRK-8492019482"
                      className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 font-mono placeholder:text-slate-400 focus:outline-none focus:border-[#e58400]"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1 font-medium">Estimated Delivery Date</label>
                    <input
                      type="date"
                      value={estDeliveryDateInput}
                      onChange={(e) => setEstDeliveryDateInput(e.target.value)}
                      className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-[#e58400]"
                    />
                  </div>
                </div>

                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    onClick={handleSaveTracking}
                    disabled={isSavingTracking}
                    className="px-4 py-2 bg-[#e58400] hover:bg-[#c76f00] text-white font-bold text-xs rounded-xl shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {isSavingTracking ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        <span>Saving in Supabase...</span>
                      </>
                    ) : (
                      <>
                        <Save className="w-3.5 h-3.5" />
                        <span>Save Tracking &amp; Delivery ETA</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* CARD 5: TIMELINE & REAL-TIME SHIPMENT MILESTONES */}
              <div className="space-y-4">
                <form onSubmit={handlePublishShipmentUpdate} className="p-5 bg-slate-50 rounded-2xl border border-slate-200 space-y-4">
                  <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                    <div className="flex items-center gap-2">
                      <Send className="w-4 h-4 text-[#e58400]" />
                      <h4 className="text-xs font-bold text-slate-900 uppercase font-mono tracking-wider">
                        Add Timeline Event / Courier Milestone
                      </h4>
                    </div>
                    <span className="text-[10px] text-amber-800 font-mono font-bold">Appends to Customer Tracker</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1 font-medium">Milestone Status</label>
                      <select
                        value={updateStatusInput}
                        onChange={(e) => setUpdateStatusInput(e.target.value as OrderStatus)}
                        className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-[#e58400] font-medium"
                      >
                        <option value="order_placed">Order Placed</option>
                        <option value="confirmed">Confirmed</option>
                        <option value="processing">Processing</option>
                        <option value="shipped">Shipped</option>
                        <option value="out_for_delivery">Out for Delivery</option>
                        <option value="delivered">Delivered</option>
                        <option value="cancelled">Cancelled</option>
                        <option value="refunded">Refunded</option>
                      </select>
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-[11px] text-slate-500 mb-1 font-medium">Event Title</label>
                      <input
                        type="text"
                        required
                        value={updateTitleInput}
                        onChange={(e) => setUpdateTitleInput(e.target.value)}
                        placeholder="e.g. Package arrived at local carrier facility in Bengaluru"
                        className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#e58400]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1 font-medium">Location (City, Facility)</label>
                      <input
                        type="text"
                        value={updateLocationInput}
                        onChange={(e) => setUpdateLocationInput(e.target.value)}
                        placeholder="e.g. Bengaluru Central Hub, Karnataka"
                        className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#e58400]"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1 font-medium">Courier Notes / Details</label>
                      <input
                        type="text"
                        value={updateDescriptionInput}
                        onChange={(e) => setUpdateDescriptionInput(e.target.value)}
                        placeholder="e.g. Loaded onto delivery vehicle for recipient address"
                        className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#e58400]"
                      />
                    </div>
                  </div>

                  <div className="flex justify-end pt-1">
                    <button
                      type="submit"
                      disabled={isPublishingUpdate}
                      className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs rounded-xl shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      {isPublishingUpdate ? (
                        <>
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                          <span>Publishing...</span>
                        </>
                      ) : (
                        <>
                          <Send className="w-3.5 h-3.5" />
                          <span>Publish Shipment Milestone</span>
                        </>
                      )}
                    </button>
                  </div>
                </form>

                {/* Timeline History List */}
                <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-700 uppercase font-mono tracking-wider">
                      Timeline Activity History ({(selectedOrderDetails.shipment_updates || []).length} Milestones)
                    </span>
                    <span className="text-[10px] text-slate-400 font-mono">Sorted by latest first</span>
                  </div>

                  <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl bg-white max-h-56 overflow-y-auto">
                    {!selectedOrderDetails.shipment_updates || selectedOrderDetails.shipment_updates.length === 0 ? (
                      <div className="p-4 text-xs text-slate-400 text-center">
                        No shipment timeline milestones logged yet.
                      </div>
                    ) : (
                      [...selectedOrderDetails.shipment_updates]
                        .sort((a: any, b: any) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
                        .map((evt: any, idx: number) => (
                          <div key={idx} className="p-3 text-xs flex items-start gap-3 hover:bg-slate-50/70 transition-colors">
                            <div className="w-7 h-7 rounded-lg bg-amber-200 text-[#e58400] flex items-center justify-center shrink-0 mt-0.5 shadow-2xs">
                              <Truck className="w-3.5 h-3.5" />
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center justify-between flex-wrap gap-1">
                                <span className="font-bold text-slate-900">{evt.title}</span>
                                <span className="text-[10px] font-mono text-slate-400">
                                  {new Date(evt.timestamp).toLocaleString()}
                                </span>
                              </div>
                              {evt.description && (
                                <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">{evt.description}</p>
                              )}
                              {evt.location && (
                                <p className="text-[10px] text-slate-500 mt-1 flex items-center gap-1 font-mono">
                                  <MapPin className="w-3 h-3 text-amber-600" />
                                  <span>{evt.location}</span>
                                </p>
                              )}
                            </div>
                          </div>
                        ))
                    )}
                  </div>
                </div>

                {/* Cancellation Details Section */}
                {(selectedOrderDetails.status === 'cancelled' || selectedOrderDetails.cancellation_reason) && (
                  <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 space-y-2">
                    <div className="flex items-center gap-2 text-rose-700 font-bold text-xs uppercase tracking-wider">
                      <Ban className="w-4 h-4" />
                      <span>Order Cancellation Details</span>
                    </div>
                    <p className="text-xs text-rose-900 font-medium">
                      Reason: <span className="font-semibold">{selectedOrderDetails.cancellation_reason || 'Administrative cancellation'}</span>
                    </p>
                    <div className="flex items-center gap-3 text-[11px] text-rose-600 font-mono">
                      <span>Cancelled By: <strong className="capitalize">{selectedOrderDetails.cancelled_by || 'Admin'}</strong></span>
                      {selectedOrderDetails.cancelled_at && (
                        <span>· {new Date(selectedOrderDetails.cancelled_at).toLocaleString()}</span>
                      )}
                    </div>
                  </div>
                )}

                {/* Internal Admin Notes Card */}
                <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5 text-amber-800 font-bold text-xs">
                      <FileText className="w-4 h-4 text-amber-800" />
                      <span>Internal Admin Notes (Private)</span>
                    </div>
                    <span className="text-[10px] text-amber-800 font-mono">Staff &amp; Ledger only</span>
                  </div>
                  <textarea
                    key={selectedOrderDetails.id || selectedOrderDetails.order_number}
                    defaultValue={selectedOrderDetails.admin_notes || ''}
                    id={`admin-notes-${selectedOrderDetails.id}`}
                    rows={2}
                    placeholder="Add internal notes, bank reconciliation remarks, logistics exceptions..."
                    className="w-full text-xs p-2.5 rounded-xl border border-amber-300 bg-white text-slate-700 placeholder:text-slate-400 focus:outline-none focus:border-amber-600 focus:ring-1 focus:ring-amber-500"
                  />
                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={isSavingOrderNotes}
                      onClick={() => {
                        const el = document.getElementById(`admin-notes-${selectedOrderDetails.id}`) as HTMLTextAreaElement;
                        if (el) {
                          handleSaveAdminNotes(selectedOrderDetails.id || selectedOrderDetails.order_number, el.value);
                        }
                      }}
                      className="px-3 py-1.5 bg-amber-700 hover:bg-amber-800 text-white rounded-lg text-xs font-bold transition-colors cursor-pointer inline-flex items-center gap-1.5 shadow-2xs"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{isSavingOrderNotes ? 'Saving...' : 'Save Notes'}</span>
                    </button>
                  </div>
                </div>

                {/* Status History Audit Trail */}
                {selectedOrderDetails.status_history && selectedOrderDetails.status_history.length > 0 && (
                  <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2.5">
                    <div className="flex items-center gap-1.5 text-slate-700 font-bold text-xs">
                      <History className="w-4 h-4 text-slate-500" />
                      <span>Status Change Audit History ({selectedOrderDetails.status_history.length})</span>
                    </div>
                    <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl bg-white max-h-48 overflow-y-auto">
                      {selectedOrderDetails.status_history.map((hist: any, hIdx: number) => (
                        <div key={hIdx} className="p-2.5 text-xs flex items-center justify-between gap-2">
                          <div>
                            <span className="font-bold text-slate-700 capitalize">
                              {hist.status?.replace('_', ' ')}
                            </span>
                            {hist.note && (
                              <p className="text-[11px] text-slate-500 mt-0.5">{hist.note}</p>
                            )}
                          </div>
                          <div className="text-right shrink-0 font-mono text-[10px] text-slate-400">
                            <div>{hist.changedBy}</div>
                            <div>{new Date(hist.changedAt).toLocaleString()}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

            </div>
          </div>
        );
      })()}

      {/* --------------------------------------------------------------------- */}
      {/* MODAL: ADMIN CANCEL ORDER WITH MANDATORY REASON */}
      {/* --------------------------------------------------------------------- */}
      {adminCancellingOrder && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl max-w-lg w-full border border-slate-200 shadow-2xl p-6 space-y-4 my-8 text-slate-900">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
                  <Ban className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-base text-slate-900">Cancel Order #{adminCancellingOrder.order_number}</h3>
                  <p className="text-xs text-slate-500">A mandatory cancellation reason is required for audit logs</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAdminCancellingOrder(null)}
                className="text-slate-400 hover:text-slate-900 p-1 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmAdminCancel} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Cancellation Reason <span className="text-rose-500">*</span>
                </label>
                <select
                  value={adminCancellationReason}
                  onChange={(e) => setAdminCancellationReason(e.target.value)}
                  className="w-full text-xs p-2.5 rounded-xl border border-slate-200 bg-slate-50 text-slate-700 focus:outline-none focus:border-rose-600 focus:bg-white"
                >
                  <option value="Customer requested cancellation">Customer requested cancellation</option>
                  <option value="Fraudulent transaction / unverified payment">Fraudulent transaction / unverified payment</option>
                  <option value="Item out of stock / inventory mismatch">Item out of stock / inventory mismatch</option>
                  <option value="Non-serviceable delivery pin code">Non-serviceable delivery pin code</option>
                  <option value="Payment verification timeout">Payment verification timeout</option>
                  <option value="Duplicate order placed by customer">Duplicate order placed by customer</option>
                  <option value="Administrative cancellation">Administrative cancellation</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Additional Internal Notes (Optional)
                </label>
                <textarea
                  value={adminCancellationNotes}
                  onChange={(e) => setAdminCancellationNotes(e.target.value)}
                  placeholder="Internal remarks for ledger reconciliation..."
                  rows={2}
                  className="w-full text-xs p-2.5 rounded-xl border border-slate-200 bg-slate-50 text-slate-700 focus:outline-none focus:border-rose-600 focus:bg-white"
                />
              </div>

              <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-800">
                Cancelling this order will update its status, notify customer history, and keep financial records intact.
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAdminCancellingOrder(null)}
                  className="px-4 py-2 bg-slate-50 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl transition-colors cursor-pointer"
                >
                  Back
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingAdminCancel}
                  className="px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs rounded-xl shadow-sm transition-colors cursor-pointer"
                >
                  {isSubmittingAdminCancel ? 'Cancelling...' : 'Confirm Order Cancellation'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* --------------------------------------------------------------------- */}
      {/* MODAL: ADMIN ARCHIVE ORDER */}
      {/* --------------------------------------------------------------------- */}
      {adminArchivingOrder && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl max-w-md w-full border border-slate-200 shadow-2xl p-6 space-y-4 my-8 text-slate-900">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-slate-50 text-slate-700 flex items-center justify-center shrink-0">
                  <Archive className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-base text-slate-900">
                    {adminArchivingOrder.is_archived_by_admin ? 'Restore Order' : 'Archive Order'} #{adminArchivingOrder.order_number}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {adminArchivingOrder.is_archived_by_admin
                      ? 'Move back into the active orders pipeline'
                      : 'Remove from active view while retaining all financial ledger records'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAdminArchivingOrder(null)}
                className="text-slate-400 hover:text-slate-900 p-1 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-xs text-slate-500 space-y-1">
              <p className="font-bold text-slate-700">
                Financial Record Preservation Guarantee:
              </p>
              <p>
                Archiving never deletes database records, revenue reports, or customer histories. You can switch between &quot;Active Orders Pipeline&quot; and &quot;Archived Orders&quot; at any time.
              </p>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAdminArchivingOrder(null)}
                className="px-4 py-2 bg-slate-50 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSubmittingAdminArchive}
                onClick={handleConfirmAdminArchive}
                className="px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs rounded-xl shadow-sm transition-colors cursor-pointer"
              >
                {isSubmittingAdminArchive
                  ? 'Processing...'
                  : adminArchivingOrder.is_archived_by_admin
                  ? 'Confirm Restore to Active'
                  : 'Confirm Archive'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* --------------------------------------------------------------------- */}
      {/* MODAL: PERMANENT DELETE UNPAID PENDING ORDER */}
      {/* --------------------------------------------------------------------- */}
      {adminDeletingOrder && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl max-w-md w-full border border-rose-200 shadow-2xl p-6 space-y-4 my-8 text-slate-900">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-base text-slate-900">
                    Permanently Delete Order #{adminDeletingOrder.order_number}
                  </h3>
                  <p className="text-xs text-slate-500">
                    Unpaid Pending Confirmation Order
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAdminDeletingOrder(null)}
                className="text-slate-400 hover:text-slate-900 p-1 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-rose-50 border border-rose-200 rounded-xl p-3.5 text-xs text-rose-700 space-y-1.5">
              <p className="font-bold">This action cannot be undone.</p>
              <p>
                Deleting this unpaid pending order will permanently remove the order record and restore its deducted product inventory. If you want to keep a historical record instead, cancel and use <strong>Archive</strong>.
              </p>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs text-slate-700 space-y-1">
              <div>
                <span className="text-slate-500">Customer:</span>{' '}
                <strong>{adminDeletingOrder.customer_name || adminDeletingOrder.shipping_address?.fullName || 'Customer'}</strong>
              </div>
              <div>
                <span className="text-slate-500">Email:</span>{' '}
                <span>{adminDeletingOrder.customer_email || adminDeletingOrder.shipping_address?.email || '—'}</span>
              </div>
              <div>
                <span className="text-slate-500">Order Total:</span>{' '}
                <strong className="text-[#e58400]">{formatPrice(Number(adminDeletingOrder.total_amount || 0))}</strong>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAdminDeletingOrder(null)}
                className="px-4 py-2 bg-slate-50 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSubmittingAdminDelete}
                onClick={handleConfirmPermanentDeleteOrder}
                className="px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs rounded-xl shadow-sm transition-colors cursor-pointer inline-flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{isSubmittingAdminDelete ? 'Deleting...' : 'Delete Permanently'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* --------------------------------------------------------------------- */}
      {/* MODAL 2A: VIEW PAYMENT DETAILS MODAL */}
      {/* --------------------------------------------------------------------- */}
      {viewingPaymentOrder && (() => {
        const pay = viewingPaymentOrder.payment_records?.[0] || {};
        const rawMethod = (viewingPaymentOrder.paymentMethod || pay.payment_method || '').toLowerCase();
        const utrRef = pay.transaction_reference || viewingPaymentOrder.transactionReference || '';
        const isWhatsapp = rawMethod.includes('whatsapp') || (!rawMethod && !utrRef);
        const pMethod = rawMethod || (isWhatsapp ? 'whatsapp' : 'gpay_upi');
        const isPhonePe = pMethod.includes('phonepe');
        const rawStatus = (pay.payment_status || viewingPaymentOrder.paymentStatus || '').toLowerCase();
        const ordStatus = (viewingPaymentOrder.status || '').toLowerCase();
        const isVerified = rawStatus === 'verified' || ordStatus === 'confirmed' || ordStatus === 'processing' || ordStatus === 'shipped' || ordStatus === 'delivered';
        const isRejected = rawStatus === 'rejected' || rawStatus === 'failed' || ordStatus === 'cancelled';
        const raw = pay.raw_details || {};
        const screenshotUrl = pay.screenshot_url || viewingPaymentOrder.screenshot_url || raw.screenshotUrl;
        const aiAnalysis: AIScreenshotAnalysis | undefined = pay.ai_analysis || viewingPaymentOrder.ai_analysis || raw.aiAnalysis;

        return (
          <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto animate-in fade-in duration-200">
            <div className="bg-white rounded-3xl max-w-2xl w-full border border-slate-200 shadow-2xl p-6 sm:p-7 space-y-5 my-8 text-slate-900 max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between pb-3 border-b border-slate-200">
                <div className="flex items-center gap-3">
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                    isPhonePe ? 'bg-purple-100 text-purple-700' : 'bg-amber-200 text-[#e58400]'
                  }`}>
                    {isWhatsapp ? <MessageCircle className="w-6 h-6" /> : <QrCode className="w-6 h-6" />}
                  </div>
                  <div>
                    <h3 className="font-bold text-base text-slate-900">
                      {isWhatsapp ? 'WhatsApp Order & Payment Details' : 'Payment Reconciliation & Fraud Audit'}
                    </h3>
                    <p className="text-xs text-slate-500">Order #{viewingPaymentOrder.order_number || viewingPaymentOrder.id}</p>
                  </div>
                </div>
                <button
                  onClick={() => setViewingPaymentOrder(null)}
                  className="text-slate-400 hover:text-slate-900 p-1 rounded-lg cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Status Banner */}
              <div className={`p-3.5 rounded-2xl border flex items-center gap-3 text-xs ${
                isVerified
                  ? 'bg-amber-50 border-amber-300 text-amber-800'
                  : isRejected
                  ? 'bg-rose-50 border-rose-200 text-rose-700'
                  : 'bg-amber-50 border-amber-200 text-amber-800'
              }`}>
                {isVerified ? (
                  <CheckCircle2 className="w-5 h-5 text-[#e58400] shrink-0" />
                ) : isRejected ? (
                  <AlertCircle className="w-5 h-5 text-rose-600 shrink-0" />
                ) : (
                  <Clock className="w-5 h-5 text-amber-600 shrink-0" />
                )}
                <div>
                  <p className="font-bold">
                    {isVerified
                      ? 'Payment Status: Paid & Confirmed'
                      : isRejected
                      ? 'Payment Status: Rejected'
                      : isWhatsapp
                      ? 'Status: Pending Confirmation (Unpaid)'
                      : 'Payment Status: Pending Administrator Ledger Reconciliation'}
                  </p>
                  <p className="text-[11px] opacity-80 mt-0.5">
                    {isVerified
                      ? 'Order confirmed and payment marked verified by administrator.'
                      : isRejected
                      ? `Order/payment rejected: ${raw.rejectionReason || viewingPaymentOrder.rejectionReason || 'Cancelled by administrator'}`
                      : isWhatsapp
                      ? 'Customer placed this order via WhatsApp Checkout (+91 8547515968). Confirm details and payment before marking paid.'
                      : 'Awaiting human administrator bank ledger verification prior to order confirmation.'}
                  </p>
                </div>
              </div>

              {/* Legacy Receipt & AI Fraud Section (Only shown when screenshot/AI data exists or non-WhatsApp) */}
              {(!isWhatsapp || screenshotUrl || aiAnalysis) && (
                <div className="bg-slate-50 rounded-2xl border border-slate-200 p-4 space-y-3.5">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-200">
                    <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-[#e58400]" />
                      <span>Receipt Screenshot &amp; Preliminary Screening</span>
                    </span>
                    {aiAnalysis && (
                      <span className="text-[10px] font-mono font-bold bg-white px-2 py-0.5 rounded border border-slate-200 text-slate-700">
                        Score: {aiAnalysis.confidence_score}%
                      </span>
                    )}
                  </div>

                  <div className="flex flex-col sm:flex-row gap-4 items-start">
                    {screenshotUrl ? (
                      <div className="shrink-0 space-y-1">
                        <div
                          onClick={() => setAdminZoomScreenshot(screenshotUrl)}
                          className="w-28 h-28 sm:w-32 sm:h-32 rounded-xl overflow-hidden border border-slate-200 relative group cursor-pointer shadow-xs bg-slate-900 flex items-center justify-center"
                        >
                          <img
                            src={screenshotUrl}
                            alt="Customer Receipt Screenshot"
                            className="w-full h-full object-cover group-hover:opacity-85 transition-opacity"
                          />
                          <div className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity text-white text-[11px] font-bold gap-1">
                            <Eye className="w-4 h-4" />
                            <span>Zoom</span>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setAdminZoomScreenshot(screenshotUrl)}
                          className="text-[10px] text-[#e58400] hover:underline block text-center w-full font-bold cursor-pointer"
                        >
                          Inspect Full Image
                        </button>
                      </div>
                    ) : (
                      <div className="w-28 h-28 rounded-xl border-2 border-dashed border-slate-200 bg-white flex flex-col items-center justify-center text-slate-400 p-2 text-center text-[10px]">
                        <FileImage className="w-6 h-6 mb-1 opacity-50" />
                        <span>No Screenshot Uploaded</span>
                      </div>
                    )}

                    <div className="flex-1 space-y-2 text-xs">
                      {aiAnalysis ? (
                        <div className="space-y-2">
                          <div className={`p-2.5 rounded-xl border flex items-center justify-between text-xs font-bold ${
                            aiAnalysis.recommended_action === 'DETAILS_MATCH'
                              ? 'bg-amber-50 border-amber-300 text-amber-900'
                              : aiAnalysis.recommended_action === 'REVIEW_REQUIRED'
                              ? 'bg-amber-50 border-amber-200 text-amber-900'
                              : 'bg-rose-50 border-rose-200 text-rose-900'
                          }`}>
                            <span>AI Recommendation: {aiAnalysis.recommended_action.replace('_', ' ')}</span>
                            <span className="font-mono">{aiAnalysis.confidence_score}%</span>
                          </div>

                          <div className="grid grid-cols-2 gap-2 text-[11px]">
                            <div className="bg-white p-2 rounded-lg border border-slate-200">
                              <span className="text-slate-500 block text-[10px] font-mono uppercase">Detected App</span>
                              <strong className="text-slate-900">{aiAnalysis.extracted_app || 'UPI App'}</strong>
                            </div>
                            <div className="bg-white p-2 rounded-lg border border-slate-200">
                              <span className="text-slate-500 block text-[10px] font-mono uppercase">Amount Verification</span>
                              <strong className={aiAnalysis.amount_matches ? 'text-[#e58400]' : 'text-rose-700 font-bold'}>
                                {aiAnalysis.amount_matches ? 'Matches Total' : `₹${aiAnalysis.extracted_amount} (Mismatch)`}
                              </strong>
                            </div>
                            <div className="bg-white p-2 rounded-lg border border-slate-200">
                              <span className="text-slate-500 block text-[10px] font-mono uppercase">Extracted UTR</span>
                              <strong className="font-mono text-slate-900 truncate block">
                                {aiAnalysis.extracted_utr || 'Not Found'}
                              </strong>
                            </div>
                            <div className="bg-white p-2 rounded-lg border border-slate-200">
                              <span className="text-slate-500 block text-[10px] font-mono uppercase">Payee Check</span>
                              <strong className={aiAnalysis.merchant_matches ? 'text-[#e58400]' : 'text-amber-800'}>
                                {aiAnalysis.merchant_matches ? 'Merchant Matches' : 'Unconfirmed Payee'}
                              </strong>
                            </div>
                          </div>

                          {aiAnalysis.ai_summary && (
                            <p className="text-[11px] text-slate-500 bg-white p-2 rounded-lg border border-slate-200 leading-relaxed">
                              <strong>AI Analysis:</strong> {aiAnalysis.ai_summary}
                            </p>
                          )}
                        </div>
                      ) : (
                        <p className="text-slate-500 text-[11px] italic bg-white p-3 rounded-xl border border-slate-200">
                          No automated screening stored for this transaction.
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Transaction Metrics */}
              <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-2.5 text-xs">
                <div className="flex justify-between items-center">
                  <span className="text-slate-500">Checkout Method:</span>
                  <span className="font-bold text-slate-900 capitalize">
                    {isWhatsapp ? 'WHATSAPP CHECKOUT (+91 8547515968)' : pMethod.replace('_', ' ').toUpperCase()}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-500">Payable Amount:</span>
                  <strong className="text-[#e58400] font-extrabold text-sm tabular-nums">
                    {formatPrice(Number(viewingPaymentOrder.total_amount))}
                  </strong>
                </div>
                {!isWhatsapp && (
                  <div className="flex justify-between items-center pt-1 border-t border-slate-200">
                    <span className="text-slate-500">12-Digit UTR Reference:</span>
                    <div className="inline-flex items-center gap-1.5 font-mono font-bold text-slate-900 bg-white px-2.5 py-1 rounded-lg border border-slate-200">
                      <span>{utrRef || 'N/A'}</span>
                      {utrRef && (
                        <button
                          onClick={() => {
                            navigator.clipboard?.writeText(utrRef);
                            showToast(`Copied UTR: ${utrRef}`, 'success');
                          }}
                          className="text-slate-400 hover:text-slate-900 cursor-pointer"
                          title="Copy UTR"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                )}
                <div className="flex justify-between items-center">
                  <span className="text-slate-500">Customer:</span>
                  <span className="font-semibold text-slate-900">
                    {viewingPaymentOrder.shipping_address?.fullName || viewingPaymentOrder.customer_name || 'Customer'}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-500">Contact Email:</span>
                  <span className="font-mono text-slate-700">
                    {viewingPaymentOrder.guest_email || viewingPaymentOrder.user_id || 'N/A'}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-500">Submitted Timestamp:</span>
                  <span className="text-slate-700">
                    {viewingPaymentOrder.created_at ? new Date(viewingPaymentOrder.created_at).toLocaleString() : 'N/A'}
                  </span>
                </div>
                {raw.verifiedAt && (
                  <div className="flex justify-between items-center pt-1 border-t border-slate-200">
                    <span className="text-slate-500">Verified At / By:</span>
                    <span className="text-slate-700 text-[11px]">
                      {new Date(raw.verifiedAt).toLocaleString()} ({raw.verifiedBy || 'Administrator'})
                    </span>
                  </div>
                )}
                {raw.adminNotes && (
                  <div className="pt-1 border-t border-slate-200 text-slate-500">
                    <span className="text-slate-500 block mb-0.5">Admin Notes:</span>
                    <p className="bg-white p-2 rounded-lg border border-slate-200 text-[11px] font-mono">{raw.adminNotes}</p>
                  </div>
                )}
              </div>

              {/* Order Items Preview */}
              <div className="space-y-2">
                <span className="text-xs font-bold text-slate-700 uppercase font-mono tracking-wider">
                  Order Items ({viewingPaymentOrder.order_items?.length || 1})
                </span>
                <div className="divide-y divide-slate-200 max-h-36 overflow-y-auto border border-slate-200 rounded-xl p-2 bg-slate-50 text-xs">
                  {(viewingPaymentOrder.order_items || []).map((it: any, idx: number) => (
                    <div key={idx} className="py-1.5 flex justify-between">
                      <span className="text-slate-700 font-medium">{it.product_name} × {it.quantity}</span>
                      <span className="font-mono text-slate-900 font-bold">{formatPrice(it.total_price || it.unit_price * it.quantity)}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setViewingPaymentOrder(null)}
                  className="px-4 py-2 bg-slate-50 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl cursor-pointer"
                >
                  Close
                </button>
                {!isVerified && !isRejected && (
                  <>
                    {!isWhatsapp && (
                      <button
                        type="button"
                        onClick={() => {
                          const target = viewingPaymentOrder;
                          setViewingPaymentOrder(null);
                          setRequestingScreenshotOrder(target);
                          setRequestMessage('');
                        }}
                        className="px-3.5 py-2 bg-amber-50 hover:bg-amber-100 text-amber-800 font-bold text-xs rounded-xl border border-amber-200 cursor-pointer"
                      >
                        Request Clearer Receipt
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        const target = viewingPaymentOrder;
                        setViewingPaymentOrder(null);
                        setRejectingOrder(target);
                        setRejectionReason('');
                      }}
                      className="px-3.5 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold text-xs rounded-xl border border-rose-200 cursor-pointer"
                    >
                      {isWhatsapp ? 'Reject Order' : 'Reject Payment'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const target = viewingPaymentOrder;
                        setViewingPaymentOrder(null);
                        setVerifyingOrder(target);
                        setAdminNotes('');
                      }}
                      className="px-4 py-2 bg-amber-700 hover:bg-amber-500 text-white font-bold text-xs rounded-xl cursor-pointer shadow-xs"
                    >
                      {isWhatsapp ? 'Confirm & Mark Paid' : 'Reconcile & Verify UTR'}
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* --------------------------------------------------------------------- */}
      {/* MODAL 2B: MANUAL ORDER CONFIRMATION & PAYMENT VERIFICATION MODAL */}
      {/* --------------------------------------------------------------------- */}
      {verifyingOrder && (() => {
        const pay = verifyingOrder.payment_records?.[0] || {};
        const rawMethod = (verifyingOrder.paymentMethod || pay.payment_method || '').toLowerCase();
        const ref = pay.transaction_reference || verifyingOrder.transactionReference || '';
        const isWhatsapp = rawMethod.includes('whatsapp') || (!rawMethod && !ref);

        return (
          <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto animate-in fade-in duration-200">
            <div className="bg-white rounded-3xl max-w-lg w-full border border-slate-200 shadow-2xl p-6 sm:p-7 space-y-5 my-8 text-slate-900">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
                  {isWhatsapp ? <MessageCircle className="w-6 h-6" /> : <QrCode className="w-6 h-6" />}
                </div>
                <div>
                  <h3 className="font-bold text-base text-slate-900">
                    {isWhatsapp ? 'Confirm WhatsApp Order & Mark Paid' : 'Manual UPI Payment Verification'}
                  </h3>
                  <p className="text-xs text-slate-500">Order #{verifyingOrder.order_number || verifyingOrder.id}</p>
                </div>
              </div>

              <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 space-y-1">
                <div className="flex items-center gap-1.5 font-bold text-rose-700">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>Manual Confirmation Required</span>
                </div>
                <p className="text-[11px] leading-relaxed">
                  {isWhatsapp
                    ? 'Confirm that the customer WhatsApp order (+91 8547515968) is verified and payment has been received before marking this order Paid & Confirmed.'
                    : 'Confirm that this 12-digit UTR reference appears in your merchant bank account statement before approving.'}
                </p>
              </div>

              <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500">Order Amount:</span>
                  <strong className="text-[#e58400] font-extrabold text-sm tabular-nums">
                    {formatPrice(Number(verifyingOrder.total_amount))}
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Checkout Method:</span>
                  <strong className="text-slate-900">
                    {isWhatsapp
                      ? 'WhatsApp Checkout'
                      : rawMethod.includes('phonepe')
                      ? 'PhonePe (UPI)'
                      : 'Google Pay (UPI)'}
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Customer:</span>
                  <strong className="text-slate-900">
                    {verifyingOrder.shipping_address?.fullName || verifyingOrder.guest_email || 'Customer'}
                  </strong>
                </div>
                {!isWhatsapp && (
                  <div className="flex justify-between items-center pt-1 border-t border-slate-200">
                    <span className="text-slate-500">Submitted 12-Digit UTR:</span>
                    <div className="inline-flex items-center gap-1.5">
                      <span className="font-mono font-bold text-amber-800 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                        {ref || 'N/A'}
                      </span>
                      {ref && (
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(ref);
                            showToast(`Copied UTR: ${ref}`, 'success');
                          }}
                          className="text-slate-400 hover:text-slate-900 p-0.5 cursor-pointer"
                          title="Copy UTR"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Admin Confirmation / Payment Notes
                </label>
                <input
                  type="text"
                  value={adminNotes}
                  onChange={(e) => setAdminNotes(e.target.value)}
                  placeholder={
                    isWhatsapp
                      ? 'e.g. Confirmed via WhatsApp & payment settled'
                      : 'e.g. Verified with Merchant UPI statement at 11:45 AM'
                  }
                  className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-amber-500 focus:bg-white"
                />
              </div>

              <div className="flex flex-col sm:flex-row gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setVerifyingOrder(null)}
                  className="px-4 py-2.5 bg-slate-50 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl cursor-pointer transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const target = verifyingOrder;
                    setVerifyingOrder(null);
                    setRejectingOrder(target);
                    setRejectionReason('');
                  }}
                  className="px-4 py-2.5 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold text-xs rounded-xl border border-rose-200 cursor-pointer transition-colors"
                >
                  {isWhatsapp ? 'Reject Order' : 'Reject Payment'}
                </button>
                <button
                  type="button"
                  onClick={handleVerifyPendingPayment}
                  disabled={isProcessingVerify}
                  className="flex-1 py-2.5 bg-amber-700 hover:bg-amber-500 text-white font-bold text-xs rounded-xl transition-all shadow-xs flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {isProcessingVerify ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Confirming...</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-4 h-4" />
                      <span>{isWhatsapp ? 'Confirm & Mark Paid' : 'Confirm Credit & Mark Verified'}</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* --------------------------------------------------------------------- */}
      {/* MODAL 2C: REJECT ORDER / PAYMENT MODAL */}
      {/* --------------------------------------------------------------------- */}
      {rejectingOrder && (() => {
        const pay = rejectingOrder.payment_records?.[0] || {};
        const rawMethod = (rejectingOrder.paymentMethod || pay.payment_method || '').toLowerCase();
        const ref = pay.transaction_reference || rejectingOrder.transactionReference || '';
        const isWhatsapp = rawMethod.includes('whatsapp') || (!rawMethod && !ref);

        return (
          <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto animate-in fade-in duration-200">
            <div className="bg-white rounded-3xl max-w-lg w-full border border-slate-200 shadow-2xl p-6 sm:p-7 space-y-5 my-8 text-slate-900">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
                  <AlertCircle className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="font-bold text-base text-slate-900">
                    {isWhatsapp ? 'Reject WhatsApp Order' : 'Reject Payment Reference'}
                  </h3>
                  <p className="text-xs text-slate-500">Order #{rejectingOrder.order_number || rejectingOrder.id}</p>
                </div>
              </div>

              <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 space-y-1">
                <p className="font-bold">Order Rejection Warning</p>
                <p className="text-[11px] leading-relaxed">
                  Rejecting will mark payment status as <strong>Rejected</strong> and cancel the associated order.
                </p>
              </div>

              <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500">Order Amount:</span>
                  <strong className="text-slate-900 font-bold">{formatPrice(Number(rejectingOrder.total_amount))}</strong>
                </div>
                {!isWhatsapp && (
                  <div className="flex justify-between">
                    <span className="text-slate-500">Submitted UTR:</span>
                    <span className="font-mono font-bold text-rose-700">{ref || 'N/A'}</span>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Rejection Reason (Required)
                </label>
                <textarea
                  rows={3}
                  required
                  value={rejectionReason}
                  onChange={(e) => setRejectionReason(e.target.value)}
                  placeholder={
                    isWhatsapp
                      ? 'e.g. Customer cancelled on WhatsApp / no response received'
                      : 'e.g. 12-digit UTR not found in merchant bank ledger / amount mismatch'
                  }
                  className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-rose-500 focus:bg-white resize-none"
                />
              </div>

            <div className="flex flex-col sm:flex-row gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRejectingOrder(null)}
                className="flex-1 py-2.5 bg-slate-50 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl cursor-pointer transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleRejectPendingPayment}
                disabled={isProcessingVerify}
                className="flex-1 py-2.5 bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs rounded-xl transition-all shadow-xs flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {isProcessingVerify ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Rejecting...</span>
                  </>
                ) : (
                  <>
                    <AlertCircle className="w-4 h-4" />
                    <span>Confirm Rejection</span>
                  </>
                )}
              </button>
            </div>
            </div>
          </div>
        );
      })()}

      {/* Online payment gateway configuration removed — WhatsApp commerce mode active */}

      {/* --------------------------------------------------------------------- */}
      {/* MODAL 2E: REQUEST REPLACEMENT RECEIPT MODAL */}
      {/* --------------------------------------------------------------------- */}
      {requestingScreenshotOrder && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl max-w-lg w-full border border-slate-200 shadow-2xl p-6 sm:p-7 space-y-4 my-8 text-slate-900">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
                <FileImage className="w-6 h-6" />
              </div>
              <div>
                <h3 className="font-bold text-base text-slate-900">Request Replacement Receipt</h3>
                <p className="text-xs text-slate-500">Order #{requestingScreenshotOrder.order_number || requestingScreenshotOrder.id}</p>
              </div>
            </div>

            <p className="text-xs text-slate-500">
              Notify the customer to upload a clearer or full payment receipt screenshot showing the 12-digit UPI UTR reference number and transfer status.
            </p>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Instructions for Customer
              </label>
              <textarea
                rows={3}
                value={requestMessage}
                onChange={(e) => setRequestMessage(e.target.value)}
                placeholder="e.g. Your uploaded receipt was cropped and the 12-digit UTR is unreadable. Please upload a full screenshot showing the bank transaction details."
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-amber-500 focus:bg-white resize-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setRequestingScreenshotOrder(null)}
                className="px-4 py-2 bg-slate-50 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSendScreenshotRequest}
                disabled={isSendingScreenshotRequest}
                className="px-4 py-2 bg-amber-600 hover:bg-amber-500 text-white font-bold text-xs rounded-xl shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {isSendingScreenshotRequest ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Sending Request...</span>
                  </>
                ) : (
                  <>
                    <Send className="w-3.5 h-3.5" />
                    <span>Send Request to Customer</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* --------------------------------------------------------------------- */}
      {/* MODAL 2F: ADMIN ZOOM SCREENSHOT PREVIEW */}
      {/* --------------------------------------------------------------------- */}
      {adminZoomScreenshot && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-2xl w-full p-5 space-y-4 shadow-2xl animate-in zoom-in-95">
            <div className="flex items-center justify-between pb-2 border-b border-slate-200">
              <h3 className="text-xs font-bold text-slate-900 flex items-center gap-2">
                <FileImage className="w-4 h-4 text-[#e58400]" />
                <span>Payment Receipt High-Resolution Inspection</span>
              </h3>
              <button
                type="button"
                onClick={() => setAdminZoomScreenshot(null)}
                className="text-slate-400 hover:text-slate-900 text-xs font-bold p-1 cursor-pointer"
              >
                ✕ Close
              </button>
            </div>
            <div className="max-h-[75vh] overflow-auto rounded-2xl bg-slate-900 flex items-center justify-center p-3 border border-slate-200">
              <img
                src={adminZoomScreenshot}
                alt="Full Resolution Payment Receipt"
                className="max-h-[70vh] w-auto object-contain rounded-lg"
              />
            </div>
          </div>
        </div>
      )}

      {/* --------------------------------------------------------------------- */}
      {/* MODAL 3: ADD PRODUCT MODAL */}
      {/* --------------------------------------------------------------------- */}
      {isAddProductOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl max-w-3xl w-full border border-slate-200 shadow-2xl p-6 sm:p-7 space-y-5 my-8 text-slate-900 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div className="flex items-center gap-2">
                <ShoppingBag className="w-5 h-5 text-[#e58400]" />
                <h3 className="text-base font-bold text-slate-900">Add New Product to Catalog</h3>
              </div>
              <button
                onClick={() => setIsAddProductOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-900 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateProductSubmit} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-slate-700 font-bold mb-1">Product Name</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Nova Wireless Studio Headphones"
                    value={prodForm.name}
                    onChange={(e) => setProdForm({ ...prodForm, name: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-[#e58400] focus:bg-white"
                  />
                </div>

                <div>
                  <label className="block text-slate-700 font-bold mb-1">Brand</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Sony, Apple, Shop Cart"
                    value={prodForm.brand}
                    onChange={(e) => setProdForm({ ...prodForm, brand: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-[#e58400] focus:bg-white"
                  />
                </div>

                <div>
                  <label className="block text-slate-700 font-bold mb-1">Category</label>
                  <select
                    value={prodForm.category}
                    onChange={(e) => setProdForm({ ...prodForm, category: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-[#e58400] cursor-pointer"
                  >
                    {categories.map((c) => (
                      <option key={c.id || c.name} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-slate-700 font-bold mb-1">Price (₹ INR)</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={prodForm.price}
                    onChange={(e) => setProdForm({ ...prodForm, price: Number(e.target.value) })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-[#e58400] font-mono focus:bg-white"
                  />
                </div>

                <div>
                  <label className="block text-slate-700 font-bold mb-1">Original Price (₹ INR)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={prodForm.originalPrice}
                    onChange={(e) => setProdForm({ ...prodForm, originalPrice: Number(e.target.value) })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-[#e58400] font-mono focus:bg-white"
                  />
                </div>

                <div>
                  <label className="block text-slate-700 font-bold mb-1">Initial Stock Count</label>
                  <input
                    type="number"
                    required
                    value={prodForm.stockCount}
                    onChange={(e) => setProdForm({ ...prodForm, stockCount: Number(e.target.value) })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-[#e58400] font-mono focus:bg-white"
                  />
                </div>

                <div>
                  <label className="block text-slate-700 font-bold mb-1">Visual Icon / Image Type</label>
                  <select
                    value={prodForm.visualType}
                    onChange={(e) => setProdForm({ ...prodForm, visualType: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-[#e58400] cursor-pointer capitalize"
                  >
                    {[
                      'headphones',
                      'smartwatch',
                      'speaker',
                      'lamp',
                      'chair',
                      'backpack',
                      'serum',
                      'cream',
                      'coffee',
                      'glasses',
                      'coat',
                    ].map((v) => (
                      <option key={v} value={v}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-slate-700 font-bold mb-1">
                    GST Rate / Slab (%) <span className="text-rose-500">*</span>
                  </label>
                  <div className="space-y-2">
                    <div className="flex flex-wrap gap-1.5">
                      {[0, 3, 5, 12, 18, 28].map((slab) => {
                        const isSelected = prodForm.gstRate !== '' && Number(prodForm.gstRate) === slab;
                        return (
                          <button
                            key={slab}
                            type="button"
                            onClick={() => setProdForm({ ...prodForm, gstRate: slab })}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                              isSelected
                                ? 'bg-[#e58400] text-white border-amber-300'
                                : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-[#e58400]'
                            }`}
                          >
                            {slab}%{slab === 0 ? ' (Exempt)' : ''}
                          </button>
                        );
                      })}
                    </div>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step="0.01"
                      required
                      placeholder="Select a slab above or enter exact GST % (0–100)"
                      value={prodForm.gstRate === '' || prodForm.gstRate === null ? '' : prodForm.gstRate}
                      onChange={(e) =>
                        setProdForm({
                          ...prodForm,
                          gstRate: e.target.value === '' ? '' : Number(e.target.value),
                        })
                      }
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-[#e58400] font-mono focus:bg-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-slate-700 font-bold mb-1">SKU (Optional)</label>
                  <input
                    type="text"
                    placeholder="e.g. SC-HEAD-001"
                    value={prodForm.sku}
                    onChange={(e) => setProdForm({ ...prodForm, sku: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 font-mono focus:outline-none focus:border-[#e58400] focus:bg-white"
                  />
                </div>

                <div>
                  <label className="block text-slate-700 font-bold mb-1">Badge (Optional)</label>
                  <input
                    type="text"
                    placeholder="e.g. New, Best Seller, Limited"
                    value={prodForm.badge}
                    onChange={(e) => setProdForm({ ...prodForm, badge: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-[#e58400] focus:bg-white"
                  />
                </div>

                <AdminAiDescriptionTool
                  productName={prodForm.name}
                  brand={prodForm.brand}
                  category={prodForm.category}
                  price={prodForm.price}
                  onApplyDraft={(draft, opts) => {
                    const specLines = Object.entries(draft.specifications || {})
                      .map(([k, v]) => `${k}: ${v}`)
                      .join('\n');
                    const highlightsBlock =
                      draft.highlights.length > 0
                        ? `\n\nKey Highlights:\n${draft.highlights.map((h) => `• ${h}`).join('\n')}`
                        : '';
                    setProdForm((prev) => ({
                      ...prev,
                      name: opts.replaceTitle && draft.suggestedTitle ? draft.suggestedTitle : prev.name,
                      shortDescription: draft.shortDescription || prev.shortDescription,
                      fullDescription: `${draft.fullDescription}${highlightsBlock}`.trim(),
                      specsText:
                        opts.appendSpecs && specLines
                          ? prev.specsText.trim()
                            ? `${prev.specsText.trim()}\n${specLines}`
                            : specLines
                          : prev.specsText,
                    }));
                    showToast('AI draft applied to product form. Review before saving.', 'success');
                  }}
                />

                <div className="sm:col-span-2">
                  <label className="block text-slate-700 font-bold mb-1">Short Description</label>
                  <input
                    type="text"
                    placeholder="Brief 1-line promotional summary"
                    value={prodForm.shortDescription}
                    onChange={(e) => setProdForm({ ...prodForm, shortDescription: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-[#e58400] focus:bg-white"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-slate-700 font-bold mb-1">Full Description</label>
                  <textarea
                    rows={3}
                    placeholder="Detailed product overview, materials, box contents, and warranty details..."
                    value={prodForm.fullDescription}
                    onChange={(e) => setProdForm({ ...prodForm, fullDescription: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-[#e58400] focus:bg-white resize-y"
                  />
                </div>

                <div>
                  <label className="block text-slate-700 font-bold mb-1">Color Variants (comma-separated)</label>
                  <input
                    type="text"
                    placeholder="e.g. Black, Silver, Emerald"
                    value={prodForm.colorsText}
                    onChange={(e) => setProdForm({ ...prodForm, colorsText: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-[#e58400] focus:bg-white"
                  />
                </div>

                <div>
                  <label className="block text-slate-700 font-bold mb-1">Size Variants (comma-separated, optional)</label>
                  <input
                    type="text"
                    placeholder="e.g. S, M, L, XL or 128GB, 256GB"
                    value={prodForm.sizesText}
                    onChange={(e) => setProdForm({ ...prodForm, sizesText: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-[#e58400] focus:bg-white"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-slate-700 font-bold mb-1">
                    Specifications (one &quot;Key: Value&quot; per line)
                  </label>
                  <textarea
                    rows={3}
                    placeholder={"Warranty: 1 Year\nConnectivity: Bluetooth 5.3\nBattery Life: 40 Hours"}
                    value={prodForm.specsText}
                    onChange={(e) => setProdForm({ ...prodForm, specsText: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 font-mono text-[11px] focus:outline-none focus:border-[#e58400] focus:bg-white resize-y"
                  />
                </div>

                <div className="sm:col-span-2 flex flex-wrap gap-4 p-3 bg-slate-50 rounded-xl border border-slate-200">
                  <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-slate-700">
                    <input
                      type="checkbox"
                      checked={prodForm.isActive}
                      onChange={(e) => setProdForm({ ...prodForm, isActive: e.target.checked })}
                      className="accent-[#e58400] w-4 h-4 cursor-pointer"
                    />
                    <span>Active on Storefront</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-slate-700">
                    <input
                      type="checkbox"
                      checked={prodForm.isFeatured}
                      onChange={(e) => setProdForm({ ...prodForm, isFeatured: e.target.checked })}
                      className="accent-[#e58400] w-4 h-4 cursor-pointer"
                    />
                    <span>Featured</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-slate-700">
                    <input
                      type="checkbox"
                      checked={prodForm.isBestSeller}
                      onChange={(e) => setProdForm({ ...prodForm, isBestSeller: e.target.checked })}
                      className="accent-[#e58400] w-4 h-4 cursor-pointer"
                    />
                    <span>Best Seller</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-slate-700">
                    <input
                      type="checkbox"
                      checked={prodForm.isSpecialOffer}
                      onChange={(e) => setProdForm({ ...prodForm, isSpecialOffer: e.target.checked })}
                      className="accent-[#e58400] w-4 h-4 cursor-pointer"
                    />
                    <span>Today&apos;s Deal / Special Offer</span>
                  </label>
                </div>
              </div>

              {/* Dedicated 4-Slot Product Image Gallery */}
              <div className="border-t border-slate-200 pt-3">
                <ProductImageGalleryEditor
                  images={prodImages}
                  onChange={setProdImages}
                  productId="new-product"
                />
              </div>

              <div className="flex gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setIsAddProductOpen(false)}
                  className="flex-1 py-2.5 bg-slate-50 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl cursor-pointer transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 bg-[#e58400] hover:bg-[#c76f00] text-white font-bold text-xs rounded-xl shadow-xs transition-colors cursor-pointer"
                >
                  Save Product to Supabase
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* --------------------------------------------------------------------- */}
      {/* MODAL 4: EDIT PRODUCT MODAL */}
      {/* --------------------------------------------------------------------- */}
      {editingProduct && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl max-w-3xl w-full border border-slate-200 shadow-2xl p-6 sm:p-7 space-y-5 my-8 text-slate-900 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div className="flex items-center gap-2">
                <Edit className="w-5 h-5 text-[#e58400]" />
                <h3 className="text-base font-bold text-slate-900">Edit Product</h3>
              </div>
              <button
                onClick={() => setEditingProduct(null)}
                className="p-1 text-slate-400 hover:text-slate-900 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleUpdateProductSubmit} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-slate-700 font-bold mb-1">Product Name</label>
                  <input
                    type="text"
                    required
                    value={editingProduct.name}
                    onChange={(e) => setEditingProduct({ ...editingProduct, name: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-[#e58400] focus:bg-white"
                  />
                </div>

                <div>
                  <label className="block text-slate-700 font-bold mb-1">Brand</label>
                  <input
                    type="text"
                    required
                    value={editingProduct.brand}
                    onChange={(e) => setEditingProduct({ ...editingProduct, brand: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-[#e58400] focus:bg-white"
                  />
                </div>

                <div>
                  <label className="block text-slate-700 font-bold mb-1">Category</label>
                  <select
                    value={editingProduct.category}
                    onChange={(e) => setEditingProduct({ ...editingProduct, category: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-[#e58400] cursor-pointer"
                  >
                    {categories.map((c) => (
                      <option key={c.id || c.name} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-slate-700 font-bold mb-1">Price (₹ INR)</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={editingProduct.price}
                    onChange={(e) => setEditingProduct({ ...editingProduct, price: Number(e.target.value) })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-[#e58400] font-mono focus:bg-white"
                  />
                </div>

                <div>
                  <label className="block text-slate-700 font-bold mb-1">Original Price (₹ INR)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={editingProduct.originalPrice}
                    onChange={(e) => setEditingProduct({ ...editingProduct, originalPrice: Number(e.target.value) })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-[#e58400] font-mono focus:bg-white"
                  />
                </div>

                <div>
                  <label className="block text-slate-700 font-bold mb-1">Stock Units</label>
                  <input
                    type="number"
                    required
                    value={editingProduct.stockCount}
                    onChange={(e) => setEditingProduct({ ...editingProduct, stockCount: Number(e.target.value) })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-[#e58400] font-mono focus:bg-white"
                  />
                </div>

                <div>
                  <label className="block text-slate-700 font-bold mb-1">Discount %</label>
                  <input
                    type="number"
                    value={editingProduct.discountPercentage || 0}
                    onChange={(e) =>
                      setEditingProduct({ ...editingProduct, discountPercentage: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-[#e58400] font-mono focus:bg-white"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-slate-700 font-bold mb-1">
                    GST Rate / Slab (%) <span className="text-rose-500">*</span>
                  </label>
                  <div className="space-y-2">
                    <div className="flex flex-wrap gap-1.5">
                      {[0, 3, 5, 12, 18, 28].map((slab) => {
                        const isSelected =
                          editingProduct.gstRate !== undefined &&
                          editingProduct.gstRate !== null &&
                          Number(editingProduct.gstRate) === slab;
                        return (
                          <button
                            key={slab}
                            type="button"
                            onClick={() => setEditingProduct({ ...editingProduct, gstRate: slab })}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                              isSelected
                                ? 'bg-[#e58400] text-white border-amber-300'
                                : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-[#e58400]'
                            }`}
                          >
                            {slab}%{slab === 0 ? ' (Exempt)' : ''}
                          </button>
                        );
                      })}
                    </div>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step="0.01"
                      required
                      placeholder="Select a slab above or enter exact GST % (0–100)"
                      value={
                        editingProduct.gstRate === undefined || editingProduct.gstRate === null
                          ? ''
                          : editingProduct.gstRate
                      }
                      onChange={(e) =>
                        setEditingProduct({
                          ...editingProduct,
                          gstRate: e.target.value === '' ? null : Number(e.target.value),
                        })
                      }
                      className={`w-full px-3 py-2 border rounded-xl text-slate-900 focus:outline-none focus:border-[#e58400] font-mono focus:bg-white ${
                        editingProduct.gstRate === undefined || editingProduct.gstRate === null
                          ? 'bg-rose-50/50 border-rose-300'
                          : 'bg-slate-50 border-slate-200'
                      }`}
                    />
                    {(editingProduct.gstRate === undefined || editingProduct.gstRate === null) && (
                      <p className="text-[11px] text-amber-800 font-semibold flex items-center gap-1">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>GST rate is not configured for this product in Supabase. Choose or enter a GST slab if applicable.</span>
                      </p>
                    )}
                  </div>
                </div>

                <div>
                  <label className="block text-slate-700 font-bold mb-1">SKU (Optional)</label>
                  <input
                    type="text"
                    placeholder="e.g. SC-HEAD-001"
                    value={editingProduct.sku || ''}
                    onChange={(e) => setEditingProduct({ ...editingProduct, sku: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 font-mono focus:outline-none focus:border-[#e58400] focus:bg-white"
                  />
                </div>

                <div>
                  <label className="block text-slate-700 font-bold mb-1">Badge (Optional)</label>
                  <input
                    type="text"
                    placeholder="e.g. New, Best Seller"
                    value={editingProduct.badge || ''}
                    onChange={(e) => setEditingProduct({ ...editingProduct, badge: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-[#e58400] focus:bg-white"
                  />
                </div>

                <AdminAiDescriptionTool
                  productName={editingProduct.name}
                  brand={editingProduct.brand}
                  category={editingProduct.category}
                  price={editingProduct.price}
                  onApplyDraft={(draft, opts) => {
                    const specLines = Object.entries(draft.specifications || {})
                      .map(([k, v]) => `${k}: ${v}`)
                      .join('\n');
                    const highlightsBlock =
                      draft.highlights.length > 0
                        ? `\n\nKey Highlights:\n${draft.highlights.map((h) => `• ${h}`).join('\n')}`
                        : '';
                    setEditingProduct((prev) =>
                      prev
                        ? {
                            ...prev,
                            name: opts.replaceTitle && draft.suggestedTitle ? draft.suggestedTitle : prev.name,
                            shortDescription: draft.shortDescription || prev.shortDescription,
                            fullDescription: `${draft.fullDescription}${highlightsBlock}`.trim(),
                          }
                        : prev
                    );
                    if (opts.appendSpecs && specLines) {
                      setEditSpecsText((prev) => (prev.trim() ? `${prev.trim()}\n${specLines}` : specLines));
                    }
                    showToast('AI draft applied to edit form. Review before saving.', 'success');
                  }}
                />

                <div className="sm:col-span-2">
                  <label className="block text-slate-700 font-bold mb-1">Short Description</label>
                  <input
                    type="text"
                    value={editingProduct.shortDescription || ''}
                    onChange={(e) => setEditingProduct({ ...editingProduct, shortDescription: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-[#e58400] focus:bg-white"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-slate-700 font-bold mb-1">Full Description</label>
                  <textarea
                    rows={3}
                    value={editingProduct.fullDescription || ''}
                    onChange={(e) => setEditingProduct({ ...editingProduct, fullDescription: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-[#e58400] focus:bg-white resize-y"
                  />
                </div>

                <div>
                  <label className="block text-slate-700 font-bold mb-1">Color Variants (comma-separated)</label>
                  <input
                    type="text"
                    placeholder="e.g. Black, Silver, Emerald"
                    value={editColorsText}
                    onChange={(e) => setEditColorsText(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-[#e58400] focus:bg-white"
                  />
                </div>

                <div>
                  <label className="block text-slate-700 font-bold mb-1">Size Variants (comma-separated, optional)</label>
                  <input
                    type="text"
                    placeholder="e.g. S, M, L, XL"
                    value={editSizesText}
                    onChange={(e) => setEditSizesText(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-[#e58400] focus:bg-white"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-slate-700 font-bold mb-1">
                    Specifications (one &quot;Key: Value&quot; per line)
                  </label>
                  <textarea
                    rows={3}
                    placeholder={"Warranty: 1 Year\nConnectivity: Bluetooth 5.3"}
                    value={editSpecsText}
                    onChange={(e) => setEditSpecsText(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 font-mono text-[11px] focus:outline-none focus:border-[#e58400] focus:bg-white resize-y"
                  />
                </div>

                <div className="sm:col-span-2 flex flex-wrap gap-4 p-3 bg-slate-50 rounded-xl border border-slate-200">
                  <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-slate-700">
                    <input
                      type="checkbox"
                      checked={editingProduct.isActive !== false}
                      onChange={(e) => setEditingProduct({ ...editingProduct, isActive: e.target.checked })}
                      className="accent-[#e58400] w-4 h-4 cursor-pointer"
                    />
                    <span>Active on Storefront</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-slate-700">
                    <input
                      type="checkbox"
                      checked={Boolean(editingProduct.isFeatured)}
                      onChange={(e) => setEditingProduct({ ...editingProduct, isFeatured: e.target.checked })}
                      className="accent-[#e58400] w-4 h-4 cursor-pointer"
                    />
                    <span>Featured</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-slate-700">
                    <input
                      type="checkbox"
                      checked={Boolean(editingProduct.isBestSeller)}
                      onChange={(e) => setEditingProduct({ ...editingProduct, isBestSeller: e.target.checked })}
                      className="accent-[#e58400] w-4 h-4 cursor-pointer"
                    />
                    <span>Best Seller</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-slate-700">
                    <input
                      type="checkbox"
                      checked={Boolean(editingProduct.isSpecialOffer)}
                      onChange={(e) => setEditingProduct({ ...editingProduct, isSpecialOffer: e.target.checked })}
                      className="accent-[#e58400] w-4 h-4 cursor-pointer"
                    />
                    <span>Today&apos;s Deal / Special Offer</span>
                  </label>
                </div>
              </div>

              {/* Dedicated 4-Slot Product Image Gallery */}
              <div className="border-t border-slate-200 pt-3">
                <ProductImageGalleryEditor
                  images={editingProductImages}
                  onChange={setEditingProductImages}
                  productId={editingProduct.id}
                />
              </div>

              <div className="flex gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setEditingProduct(null)}
                  className="flex-1 py-2.5 bg-slate-50 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl cursor-pointer transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 bg-[#e58400] hover:bg-[#c76f00] text-white font-bold text-xs rounded-xl shadow-xs transition-colors cursor-pointer"
                >
                  Save Changes to Database
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* --------------------------------------------------------------------- */}
      {/* MODAL 5: QUICK RESTOCK MODAL */}
      {/* --------------------------------------------------------------------- */}
      {restockProduct && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl max-w-sm w-full border border-slate-200 p-6 space-y-4 text-slate-900">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-amber-50 text-[#e58400] border border-amber-300 flex items-center justify-center">
                <Boxes className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-sm text-slate-900">Restock Product</h3>
                <p className="text-xs text-slate-500 truncate max-w-[200px]">{restockProduct.name}</p>
              </div>
            </div>

            <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs space-y-1">
              <div className="flex justify-between">
                <span className="text-slate-500">Current Stock:</span>
                <strong className="text-slate-900 font-mono">{restockProduct.stockCount} units</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Add Units:</span>
                <strong className="text-[#e58400] font-mono font-bold">+{restockAmount} units</strong>
              </div>
              <div className="flex justify-between pt-1 border-t border-slate-200 font-bold">
                <span className="text-slate-700">Projected Level:</span>
                <span className="text-[#e58400] font-mono">
                  {restockProduct.stockCount + Number(restockAmount)} units
                </span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Restock Units Quantity</label>
              <div className="grid grid-cols-4 gap-2 mb-2">
                {[5, 10, 25, 50].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setRestockAmount(amt)}
                    className={`py-1.5 text-xs font-bold rounded-lg cursor-pointer ${
                      restockAmount === amt
                        ? 'bg-[#e58400] text-white'
                        : 'bg-slate-50 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    +{amt}
                  </button>
                ))}
              </div>
              <input
                type="number"
                min="1"
                value={restockAmount}
                onChange={(e) => setRestockAmount(Math.max(1, Number(e.target.value)))}
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl font-mono text-slate-900 focus:outline-none focus:border-[#e58400] focus:bg-white"
              />
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRestockProduct(null)}
                className="flex-1 py-2 bg-slate-50 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold cursor-pointer transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveRestock}
                disabled={isSavingRestock}
                className="flex-1 py-2 bg-[#e58400] hover:bg-[#c76f00] text-white rounded-xl text-xs font-bold cursor-pointer shadow-xs transition-colors flex items-center justify-center gap-1.5"
              >
                {isSavingRestock ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Saving...</span>
                  </>
                ) : (
                  <span>Apply Restock</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* --------------------------------------------------------------------- */}
      {/* MODAL 6: DELETE CONFIRMATION */}
      {/* --------------------------------------------------------------------- */}
      {deletingProductId && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl max-w-sm w-full border border-slate-200 p-6 space-y-4 text-center text-slate-900">
            <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 border border-rose-200 flex items-center justify-center mx-auto">
              <Trash2 className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">Delete Product from Catalog?</h3>
              <p className="text-xs text-slate-500 mt-1">
                This will remove the product row and associated inventory record from Supabase.
              </p>
            </div>
            <div className="flex gap-2 pt-2">
              <button
                onClick={() => setDeletingProductId(null)}
                className="flex-1 py-2 bg-slate-50 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold cursor-pointer transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmDeleteProduct}
                className="flex-1 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-bold cursor-pointer shadow-xs transition-colors"
              >
                Confirm Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* --------------------------------------------------------------------- */}
      {/* MODAL 7: ADD CATEGORY MODAL */}
      {/* --------------------------------------------------------------------- */}
      {isAddCategoryOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl max-w-md w-full border border-slate-200 p-6 space-y-4 text-slate-900">
            <div className="flex items-center justify-between pb-2 border-b border-slate-200">
              <h3 className="font-bold text-sm text-slate-900">Add Store Category</h3>
              <button
                onClick={() => setIsAddCategoryOpen(false)}
                className="text-slate-400 hover:text-slate-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateCategory} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-700 font-bold mb-1">Category Title</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Smart Wearables"
                  value={newCatName}
                  onChange={(e) => setNewCatName(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-[#e58400] focus:bg-white"
                />
              </div>

              <div>
                <label className="block text-slate-700 font-bold mb-1">URL Slug (Optional)</label>
                <input
                  type="text"
                  placeholder="e.g. smart-wearables"
                  value={newCatSlug}
                  onChange={(e) => setNewCatSlug(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-[#e58400] font-mono focus:bg-white"
                />
              </div>

              <div>
                <label className="block text-slate-700 font-bold mb-1">Description</label>
                <input
                  type="text"
                  placeholder="Curated smart lifestyle accessories"
                  value={newCatDesc}
                  onChange={(e) => setNewCatDesc(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-[#e58400] focus:bg-white"
                />
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsAddCategoryOpen(false)}
                  className="flex-1 py-2 bg-slate-50 text-slate-700 rounded-xl font-bold cursor-pointer transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2 bg-[#e58400] hover:bg-[#c76f00] text-white rounded-xl font-bold cursor-pointer shadow-xs transition-colors"
                >
                  Create Category
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* --------------------------------------------------------------------- */}
      {/* MODAL 8: EDIT CATEGORY MODAL */}
      {/* --------------------------------------------------------------------- */}
      {editingCategory && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl max-w-md w-full border border-slate-200 p-6 space-y-4 text-slate-900">
            <div className="flex items-center justify-between pb-2 border-b border-slate-200">
              <h3 className="font-bold text-sm text-slate-900">Edit Store Category</h3>
              <button
                onClick={() => setEditingCategory(null)}
                className="text-slate-400 hover:text-slate-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleUpdateCategorySubmit} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-700 font-bold mb-1">Category Title</label>
                <input
                  type="text"
                  required
                  value={editCatName}
                  onChange={(e) => setEditCatName(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-[#e58400] focus:bg-white"
                />
              </div>

              <div>
                <label className="block text-slate-700 font-bold mb-1">URL Slug</label>
                <input
                  type="text"
                  value={editCatSlug}
                  onChange={(e) => setEditCatSlug(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-[#e58400] font-mono focus:bg-white"
                />
              </div>

              <div>
                <label className="block text-slate-700 font-bold mb-1">Description</label>
                <input
                  type="text"
                  value={editCatDesc}
                  onChange={(e) => setEditCatDesc(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-[#e58400] focus:bg-white"
                />
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingCategory(null)}
                  className="flex-1 py-2 bg-slate-50 text-slate-700 rounded-xl font-bold cursor-pointer transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2 bg-[#e58400] hover:bg-[#c76f00] text-white rounded-xl font-bold cursor-pointer shadow-xs transition-colors"
                >
                  Save Category
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* --------------------------------------------------------------------- */}
      {/* MODAL 9: DELETE CATEGORY CONFIRMATION MODAL */}
      {/* --------------------------------------------------------------------- */}
      {deletingCategory && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl max-w-sm w-full border border-slate-200 p-6 space-y-4 text-center text-slate-900">
            <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
              <Trash2 className="w-6 h-6" />
            </div>
            <div>
              <h3 className="font-bold text-base text-slate-900">Delete Category</h3>
              <p className="text-xs text-slate-500 mt-1">
                Are you sure you want to remove category <strong className="text-slate-700">"{deletingCategory.name}"</strong>?
              </p>
            </div>
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeletingCategory(null)}
                className="flex-1 py-2 bg-slate-50 text-slate-700 rounded-xl text-xs font-bold cursor-pointer transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleDeleteCategory(deletingCategory)}
                className="flex-1 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-bold cursor-pointer shadow-xs transition-colors"
              >
                Confirm Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* --------------------------------------------------------------------- */}
      {/* MODAL 10: CUSTOMER PROFILE & ORDER HISTORY MODAL */}
      {/* --------------------------------------------------------------------- */}
      {viewingCustomer && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl max-w-2xl w-full border border-slate-200 shadow-2xl p-6 sm:p-7 space-y-5 my-8 text-slate-900 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-xl bg-amber-50 text-amber-800 font-black text-sm flex items-center justify-center border border-amber-300">
                  {viewingCustomer.avatar_url || (viewingCustomer.full_name || 'CU').substring(0, 2).toUpperCase()}
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">{viewingCustomer.full_name || 'Customer Profile'}</h3>
                  <p className="text-xs text-slate-500 font-mono">{viewingCustomer.email}</p>
                </div>
              </div>
              <button
                onClick={() => setViewingCustomer(null)}
                className="text-slate-400 hover:text-slate-900 p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Customer Details Box */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs bg-slate-50 p-4 rounded-2xl border border-slate-200">
              <div className="space-y-1">
                <span className="text-slate-500 uppercase font-mono text-[10px] block">Customer Credentials</span>
                <p className="text-slate-900 font-bold">{viewingCustomer.full_name || 'Customer'}</p>
                <p className="text-slate-500 flex items-center gap-1 font-mono text-[11px]">
                  <Mail className="w-3.5 h-3.5 text-slate-400" />
                  <span>{viewingCustomer.email}</span>
                </p>
                <p className="text-slate-500 flex items-center gap-1">
                  <Phone className="w-3.5 h-3.5 text-slate-400" />
                  <span>{viewingCustomer.phone || 'No phone registered'}</span>
                </p>
                <span className="inline-block mt-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-slate-100 text-slate-700">
                  Role: {viewingCustomer.role || 'customer'}
                </span>
              </div>

              <div className="space-y-1">
                <span className="text-slate-500 uppercase font-mono text-[10px] block">Saved Shipping Address</span>
                {viewingCustomer.shipping_address ? (
                  <>
                    <p className="text-slate-900 font-medium">
                      {viewingCustomer.shipping_address.street || viewingCustomer.shipping_address.address || 'Street not specified'}
                    </p>
                    <p className="text-slate-500">
                      {viewingCustomer.shipping_address.city || ''}{viewingCustomer.shipping_address.state ? `, ${viewingCustomer.shipping_address.state}` : ''}{' '}
                      {viewingCustomer.shipping_address.zipCode || viewingCustomer.shipping_address.postalCode || ''}
                    </p>
                    <p className="text-slate-500">{viewingCustomer.shipping_address.country || 'India'}</p>
                  </>
                ) : (
                  <p className="text-slate-400 italic">No saved address in public.profiles yet.</p>
                )}
              </div>
            </div>

            {/* Customer Order History */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-700 uppercase font-mono tracking-wider">
                  Order History &amp; Checkout Transactions
                </span>
                <span className="text-xs text-slate-500 font-mono">
                  {orders.filter((o) => o.user_id === viewingCustomer.id || o.guest_email === viewingCustomer.email).length} Orders Placed
                </span>
              </div>

              <div className="border border-slate-200 rounded-2xl overflow-hidden max-h-56 overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 uppercase font-mono text-[10px] border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-3">Order #</th>
                      <th className="py-2.5 px-3">Date</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3">Amount</th>
                      <th className="py-2.5 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {(() => {
                      const custOrders = orders.filter(
                        (o) => o.user_id === viewingCustomer.id || o.guest_email === viewingCustomer.email
                      );
                      if (custOrders.length === 0) {
                        return (
                          <tr>
                            <td colSpan={5} className="py-6 text-center text-xs text-slate-400">
                              No orders found for this customer account.
                            </td>
                          </tr>
                        );
                      }
                      return custOrders.map((ord) => (
                        <tr key={ord.id || ord.order_number} className="hover:bg-slate-100">
                          <td className="py-2.5 px-3 font-mono font-bold text-slate-900">
                            #{ord.order_number || ord.id?.slice(0, 8)}
                          </td>
                          <td className="py-2.5 px-3 text-slate-500">
                            {ord.created_at ? new Date(ord.created_at).toLocaleDateString() : 'Recent'}
                          </td>
                          <td className="py-2.5 px-3">
                            <span className="capitalize px-2 py-0.5 rounded text-[10px] font-bold bg-slate-50 text-slate-700">
                              {ord.status?.replace('_', ' ') || 'pending'}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 font-bold text-[#e58400] tabular-nums">
                            {formatPrice(ord.total_amount)}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <button
                              onClick={() => {
                                setViewingCustomer(null);
                                setSelectedOrderDetails(ord);
                              }}
                              className="text-xs text-[#e58400] font-bold hover:underline cursor-pointer"
                            >
                              View Order →
                            </button>
                          </td>
                        </tr>
                      ));
                    })()}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setViewingCustomer(null)}
                className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold cursor-pointer transition-colors"
              >
                Close Customer Profile
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* ADD / EDIT PRODUCT VIDEO MODAL                                        */}
      {/* ===================================================================== */}
      {isVideoModalOpen && (() => {
        const liveVideoCheck = videoForm.videoUrl.trim()
          ? parseCleanVideoUrl(videoForm.videoUrl)
          : null;

        return (
          <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
            <div className="bg-white rounded-3xl max-w-lg w-full border border-slate-200 shadow-2xl p-6 space-y-4 my-8 text-slate-900">
              <div className="flex items-center justify-between pb-3 border-b border-slate-200">
                <div className="flex items-center gap-2.5">
                  <Video className="w-5 h-5 text-[#e58400]" />
                  <h3 className="font-bold text-base text-slate-900">
                    {editingVideo ? 'Edit Product Video' : 'Add Product Video'}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setIsVideoModalOpen(false)}
                  className="p-1.5 text-slate-400 hover:text-slate-900 rounded-lg cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleSaveAdminVideo} className="space-y-4 text-xs">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Video Title *</label>
                  <input
                    type="text"
                    required
                    value={videoForm.title}
                    onChange={(e) => setVideoForm((prev) => ({ ...prev, title: e.target.value }))}
                    placeholder="e.g. Unboxing & Feature Showcase"
                    className="w-full min-h-[40px] px-3 py-2 bg-white text-slate-900 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#e58400]"
                  />
                </div>

                {/* Source Selector Tabs: Existing Video URL Option vs Separate Upload Video Option */}
                <div className="space-y-2.5">
                  <label className="block font-bold text-slate-700">Video Source *</label>
                  <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl">
                    <button
                      type="button"
                      onClick={() => {
                        setVideoInputMode('url');
                        setVideoUploadError(null);
                      }}
                      className={`py-2 px-3 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                        videoInputMode === 'url'
                          ? 'bg-white text-[#e58400] shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Video URL</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setVideoInputMode('upload');
                        setVideoUploadError(null);
                      }}
                      className={`py-2 px-3 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                        videoInputMode === 'upload'
                          ? 'bg-white text-[#e58400] shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Upload Video</span>
                    </button>
                  </div>

                  {videoInputMode === 'upload' ? (
                    <div className="space-y-2.5">
                      <label className="block border-2 border-dashed border-slate-200 hover:border-[#e58400] rounded-2xl p-4 text-center cursor-pointer transition-colors bg-slate-50/60">
                        <input
                          type="file"
                          accept="video/mp4,.mp4,video/webm,video/quicktime"
                          onChange={handleUploadAdminVideoFile}
                          disabled={isUploadingVideo}
                          className="hidden"
                        />
                        <div className="flex flex-col items-center gap-1.5">
                          <div className="w-10 h-10 rounded-xl bg-amber-50 text-[#e58400] border border-amber-300 flex items-center justify-center">
                            <Upload className="w-5 h-5" />
                          </div>
                          <p className="text-xs font-bold text-slate-900">
                            {isUploadingVideo
                              ? `Uploading to shopcart-videos (${videoUploadProgress}%)...`
                              : videoForm.videoUrl && liveVideoCheck?.valid && liveVideoCheck.kind === 'direct'
                                ? 'Click to replace uploaded MP4 file'
                                : 'Choose an MP4 video file to upload'}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            MP4 supported (max 150 MB) · Uploaded to Supabase Storage bucket <code>shopcart-videos</code> for native HTML5 playback
                          </p>
                        </div>
                      </label>

                      {isUploadingVideo && (
                        <div className="space-y-1">
                          <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-[#e58400] transition-all duration-200"
                              style={{ width: `${Math.max(5, videoUploadProgress)}%` }}
                            />
                          </div>
                          <p className="text-[11px] font-semibold text-[#e58400] tabular-nums">
                            Uploading video... {videoUploadProgress}%
                          </p>
                        </div>
                      )}

                      {videoUploadError && (
                        <div className="text-[11px] font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-2 leading-relaxed">
                          {videoUploadError}
                        </div>
                      )}

                      {videoUploadSuccess && !isUploadingVideo && !videoUploadError && (
                        <div className="text-[11px] font-semibold text-[#e58400] bg-amber-50 border border-amber-300 rounded-lg px-2.5 py-2 leading-relaxed">
                          {videoUploadSuccess}
                        </div>
                      )}

                      {videoForm.videoUrl && liveVideoCheck?.valid && liveVideoCheck.kind === 'direct' && (
                        <div className="rounded-xl border border-amber-300 bg-amber-50/60 p-2.5 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-bold text-[#e58400] truncate">
                              {uploadedVideoFileName
                                ? `Uploaded: ${uploadedVideoFileName}`
                                : 'Uploaded MP4 video ready'}
                            </span>
                            <span className="text-[10px] font-semibold text-slate-500 shrink-0">
                              Native HTML5 controls enabled
                            </span>
                          </div>
                          <video
                            src={liveVideoCheck.playUrl}
                            controls
                            playsInline
                            preload="metadata"
                            className="w-full max-h-44 rounded-lg bg-slate-950 object-contain"
                          />
                        </div>
                      )}
                    </div>
                  ) : (
                    <div>
                      <input
                        type="url"
                        required
                        value={videoForm.videoUrl}
                        onChange={(e) => setVideoForm((prev) => ({ ...prev, videoUrl: e.target.value }))}
                        placeholder="https://www.instagram.com/reel/... or external / direct .mp4 URL"
                        className="w-full min-h-[40px] px-3 py-2 bg-white text-slate-900 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#e58400]"
                      />
                      {liveVideoCheck ? (
                        'error' in liveVideoCheck ? (
                          <div className="mt-1.5 text-[11px] font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-2 leading-relaxed">
                            {liveVideoCheck.error}
                          </div>
                        ) : liveVideoCheck.kind === 'direct' ? (
                          <p className="mt-1.5 text-[11px] font-semibold text-[#e58400] bg-amber-50 border border-amber-300 rounded-lg px-2.5 py-1.5">
                            {liveVideoCheck.providerLabel} · Full native HTML5 player (Play/Pause, Timeline, Seek ±10s, Volume, Mute, Fullscreen)
                          </p>
                        ) : !liveVideoCheck.embedSupported ? (
                          <div className="mt-1.5 text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-2 leading-relaxed">
                            <strong>{liveVideoCheck.providerLabel}:</strong> {liveVideoCheck.fallbackReason}
                          </div>
                        ) : (
                          <div className="mt-1.5 text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-300 rounded-lg px-2.5 py-2 leading-relaxed">
                            <strong>{liveVideoCheck.providerLabel}:</strong> Valid external video URL ready to publish.
                          </div>
                        )
                      ) : (
                        <p className="mt-1 text-[11px] text-slate-500 leading-relaxed">
                          Supports Instagram Reels, Facebook, X, Reddit, YouTube, Vimeo, or direct <code>.mp4</code> URLs. Switch to &ldquo;Upload Video&rdquo; to upload an MP4 file directly.
                        </p>
                      )}
                    </div>
                  )}
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Associated Shopcart Product
                  </label>
                  <select
                    value={videoForm.productId}
                    onChange={(e) => setVideoForm((prev) => ({ ...prev, productId: e.target.value }))}
                    className="w-full min-h-[40px] px-3 py-2 bg-white text-slate-900 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#e58400]"
                  >
                    <option value="">None (General Storefront Video)</option>
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} — {formatPrice(p.price)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Short Description (Optional)
                  </label>
                  <textarea
                    rows={2}
                    value={videoForm.description}
                    onChange={(e) => setVideoForm((prev) => ({ ...prev, description: e.target.value }))}
                    placeholder="Brief product highlight displayed beneath the video..."
                    className="w-full px-3 py-2 bg-white text-slate-900 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#e58400]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Display Order</label>
                    <input
                      type="number"
                      min={0}
                      max={99999}
                      value={videoForm.displayOrder}
                      onChange={(e) =>
                        setVideoForm((prev) => ({
                          ...prev,
                          displayOrder: Math.max(0, parseInt(e.target.value || '0', 10) || 0),
                        }))
                      }
                      className="w-full min-h-[40px] px-3 py-2 bg-white text-slate-900 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#e58400]"
                    />
                    <p className="mt-1 text-[10px] text-slate-500">Lower numbers appear first.</p>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Thumbnail URL (Optional)
                    </label>
                    <input
                      type="url"
                      value={videoForm.thumbnailUrl}
                      onChange={(e) => setVideoForm((prev) => ({ ...prev, thumbnailUrl: e.target.value }))}
                      placeholder="https://... (uses product image if empty)"
                      className="w-full min-h-[40px] px-3 py-2 bg-white text-slate-900 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#e58400]"
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={videoForm.isActive}
                    onChange={(e) => setVideoForm((prev) => ({ ...prev, isActive: e.target.checked }))}
                    className="w-4 h-4 accent-[#e58400]"
                  />
                  <span className="font-semibold text-slate-700">
                    Active (visible in Shopcart Product Videos &amp; Play)
                  </span>
                </label>

                <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={() => setIsVideoModalOpen(false)}
                    className="px-4 py-2 bg-slate-50 hover:bg-slate-200 text-slate-700 font-bold rounded-xl cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={
                      isSavingVideo ||
                      isUploadingVideo ||
                      !videoForm.videoUrl.trim() ||
                      Boolean(liveVideoCheck && !liveVideoCheck.valid)
                    }
                    className="px-5 py-2 bg-[#e58400] hover:bg-[#c76f00] disabled:opacity-50 text-white font-bold rounded-xl cursor-pointer"
                  >
                    {isSavingVideo ? 'Saving...' : editingVideo ? 'Save Changes' : 'Publish Video'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
