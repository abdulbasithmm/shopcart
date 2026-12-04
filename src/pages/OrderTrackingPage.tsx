import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  Search,
  Package,
  Truck,
  Check,
  CheckCircle2,
  Clock,
  MapPin,
  Copy,
  RefreshCw,
  AlertCircle,
  XCircle,
  RotateCcw,
  ShieldCheck,
  ChevronRight,
  X,
  Lock,
  ArrowRight,
  Loader2,
} from 'lucide-react';
import { Order, OrderStatus, PageView } from '../types';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import {
  trackOrderById,
  sanitizeOrderLookupId,
  syncUserOrderHistory,
  readLocalOrdersCache,
  subscribeToUserOrderUpdates,
} from '../services/orderService';
import {
  AMAZON_TRACKING_MILESTONES,
  getAmazonStepIndex,
  getStatusMeta,
  formatEstimatedDelivery,
  normalizeOrderStatus,
} from '../utils/orderTracking';
import { formatPrice } from '../utils/format';
import { ENABLE_ORDER_TRACKING } from '../config/commerce';
import { SHOPCART_WHATSAPP_BASE_URL, SHOPCART_WHATSAPP_NUMBER_DISPLAY } from '../utils/whatsapp';
import { MessageCircle, ExternalLink } from 'lucide-react';

interface OrderTrackingPageProps {
  initialOrderId?: string;
  onNavigate: (
    page: PageView,
    params?: { productId?: string; category?: string; query?: string; tab?: string; orderId?: string }
  ) => void;
}

function renderStatusIcon(status: OrderStatus, className = 'w-4 h-4') {
  switch (status) {
    case 'delivered':
      return <CheckCircle2 className={className} />;
    case 'out_for_delivery':
    case 'shipped':
      return <Truck className={className} />;
    case 'cancelled':
      return <XCircle className={className} />;
    case 'refunded':
      return <RotateCcw className={className} />;
    case 'confirmed':
    case 'processing':
      return <Package className={className} />;
    default:
      return <Clock className={className} />;
  }
}

function formatDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatShortDate(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export const OrderTrackingPage: React.FC<OrderTrackingPageProps> = ({
  initialOrderId,
  onNavigate,
}) => {
  const { user, isAuthenticated } = useAuth();
  const { showToast } = useToast();

  const [orderIdInput, setOrderIdInput] = useState<string>(initialOrderId || '');
  const [trackedOrder, setTrackedOrder] = useState<Order | null>(null);
  const [isFullDetails, setIsFullDetails] = useState<boolean>(false);
  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState<boolean>(false);
  const [copiedField, setCopiedField] = useState<'order' | 'tracking' | null>(null);
  const [recentOrders, setRecentOrders] = useState<Order[]>(() =>
    readLocalOrdersCache(user?.id).slice(0, 4)
  );

  const lastSearchedIdRef = useRef<string>('');

  // Keep signed-in user's recent orders hydrated from Supabase only when order tracking backend is enabled
  useEffect(() => {
    if (!ENABLE_ORDER_TRACKING) return;
    let active = true;
    setRecentOrders(readLocalOrdersCache(user?.id).slice(0, 4));

    if (!user?.id) {
      return () => {
        active = false;
      };
    }

    syncUserOrderHistory(user.id)
      .then((res) => {
        if (active) {
          setRecentOrders(res.orders.slice(0, 4));
        }
      })
      .catch(() => {
        // Non-fatal: manual Order ID lookup still works
      });

    return () => {
      active = false;
    };
  }, [user?.id]);

  const performLookup = useCallback(
    async (rawId: string, options?: { silent?: boolean; updateUrl?: boolean }) => {
      if (!ENABLE_ORDER_TRACKING) return;
      const clean = sanitizeOrderLookupId(rawId);
      if (!clean) {
        setLookupError('Please enter an order ID or tracking number to check your order status.');
        setTrackedOrder(null);
        setHasSearched(true);
        return;
      }

      if (options?.silent) {
        setIsRefreshing(true);
      } else {
        setIsSearching(true);
        setLookupError(null);
      }

      lastSearchedIdRef.current = clean;
      setHasSearched(true);

      const result = await trackOrderById(clean, user?.id);

      if (result.found && result.order) {
        setTrackedOrder(result.order);
        setIsFullDetails(Boolean(result.isFullDetails));
        setLookupError(null);

        if (options?.updateUrl !== false && typeof window !== 'undefined') {
          try {
            const targetPath = `/track-order/${encodeURIComponent(result.order.order_number || clean)}`;
            if (window.location.pathname !== targetPath) {
              window.history.replaceState(null, '', targetPath);
            }
          } catch {
            // Ignore in restricted iframe contexts
          }
        }
      } else {
        if (!options?.silent) {
          setTrackedOrder(null);
          setIsFullDetails(false);
        }
        setLookupError(
          result.errorMessage ||
            'No order was found with that ID. Double-check the number and try again.'
        );
      }

      setIsSearching(false);
      setIsRefreshing(false);
    },
    [user?.id]
  );

  // Auto-lookup when opened via deep-link (/track-order/:orderId or ?order=...)
  useEffect(() => {
    if (initialOrderId && sanitizeOrderLookupId(initialOrderId)) {
      const cleanInitial = sanitizeOrderLookupId(initialOrderId);
      setOrderIdInput(cleanInitial);
      void performLookup(cleanInitial, { updateUrl: false });
    }
  }, [initialOrderId, performLookup]);

  // Real-time Supabase updates when the displayed order belongs to the signed-in customer
  useEffect(() => {
    if (!user?.id || !trackedOrder || trackedOrder.user_id !== user.id) {
      return;
    }
    const orderNum = trackedOrder.order_number || trackedOrder.id;
    const unsubscribe = subscribeToUserOrderUpdates(user.id, () => {
      if (orderNum) {
        void performLookup(orderNum, { silent: true, updateUrl: false });
      }
    });
    return unsubscribe;
  }, [user?.id, trackedOrder?.id, trackedOrder?.order_number, trackedOrder?.user_id, performLookup]);

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void performLookup(orderIdInput, { updateUrl: true });
  };

  const handleQuickSelect = (orderNumber: string) => {
    setOrderIdInput(orderNumber);
    void performLookup(orderNumber, { updateUrl: true });
  };

  const handleClearInput = () => {
    setOrderIdInput('');
    setLookupError(null);
    setTrackedOrder(null);
    setHasSearched(false);
    lastSearchedIdRef.current = '';
    if (typeof window !== 'undefined') {
      try {
        window.history.replaceState(null, '', '/track-order');
      } catch {
        // Ignore in restricted iframe contexts
      }
    }
  };

  const handleCopy = (value: string, field: 'order' | 'tracking', label: string) => {
    if (!value) return;
    navigator.clipboard
      ?.writeText(value)
      .then(() => {
        setCopiedField(field);
        showToast(`${label} copied to clipboard`, 'success');
        setTimeout(() => setCopiedField(null), 2000);
      })
      .catch(() => {
        showToast('Could not copy to clipboard', 'error');
      });
  };

  const normalizedStatus: OrderStatus | null = trackedOrder
    ? normalizeOrderStatus(trackedOrder.status)
    : null;
  const statusMeta = normalizedStatus ? getStatusMeta(normalizedStatus) : null;
  const stepIndex = normalizedStatus ? getAmazonStepIndex(normalizedStatus) : -1;
  const isCancelledOrRefunded =
    normalizedStatus === 'cancelled' || normalizedStatus === 'refunded';
  const isDelivered = normalizedStatus === 'delivered';

  const sortedTimeline = useMemo(() => {
    const raw = Array.isArray(trackedOrder?.shipment_updates)
      ? trackedOrder!.shipment_updates
      : [];
    return [...raw].sort(
      (a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime()
    );
  }, [trackedOrder]);

  const deliveryHeadline = useMemo(() => {
    if (!trackedOrder || !normalizedStatus) return '';
    if (normalizedStatus === 'delivered') {
      const deliveredEvt = sortedTimeline.find((u) => normalizeOrderStatus(u.status) === 'delivered');
      return deliveredEvt
        ? `Delivered on ${formatShortDate(deliveredEvt.timestamp)}`
        : 'Package delivered';
    }
    if (normalizedStatus === 'cancelled') {
      return 'Order cancelled';
    }
    if (normalizedStatus === 'refunded') {
      return 'Order refunded';
    }
    if (normalizedStatus === 'out_for_delivery') {
      return 'Out for delivery today';
    }
    if (trackedOrder.estimated_delivery_date) {
      return `Estimated delivery ${formatEstimatedDelivery(trackedOrder.estimated_delivery_date)}`;
    }
    return statusMeta?.label || 'In progress';
  }, [trackedOrder, normalizedStatus, sortedTimeline, statusMeta]);

  if (!ENABLE_ORDER_TRACKING) {
    return (
      <div className="min-h-[65vh] bg-slate-50 py-10 sm:py-16 px-4">
        <div className="max-w-xl mx-auto bg-white rounded-3xl border border-slate-200 shadow-xl p-6 sm:p-10 text-center space-y-5">
          <div className="w-14 h-14 rounded-2xl bg-emerald-50 border border-emerald-200 text-[#0b5c37] flex items-center justify-center mx-auto">
            <MessageCircle className="w-7 h-7" />
          </div>
          <div className="space-y-2">
            <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
              WhatsApp Order Support
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Shopcart currently handles all orders and delivery updates directly on WhatsApp. Message us at{' '}
              <span className="font-mono font-bold text-slate-900">{SHOPCART_WHATSAPP_NUMBER_DISPLAY}</span>{' '}
              for instant assistance with your order.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-3 justify-center pt-2">
            <a
              href={SHOPCART_WHATSAPP_BASE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="px-6 py-3 bg-[#0b5c37] hover:bg-[#08482b] text-white text-xs font-bold rounded-xl shadow-sm transition-colors inline-flex items-center justify-center gap-2"
            >
              <MessageCircle className="w-4 h-4" />
              <span>Chat on WhatsApp</span>
              <ExternalLink className="w-3.5 h-3.5 opacity-80" />
            </a>
            <button
              type="button"
              onClick={() => onNavigate('shop')}
              className="px-6 py-3 bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 text-xs font-bold rounded-xl transition-colors cursor-pointer"
            >
              Continue Shopping
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[75vh] bg-slate-50 pb-16">
      {/* Top Lookup Band */}
      <section className="bg-slate-50 border-b border-slate-200">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-8 sm:pt-8 sm:pb-10">
          {/* Breadcrumb */}
          <nav
            aria-label="Breadcrumb"
            className="flex items-center gap-1.5 text-xs text-slate-500 mb-5"
          >
            <button
              type="button"
              onClick={() => onNavigate('home')}
              className="hover:text-[#0b5c37] transition-colors cursor-pointer"
            >
              Home
            </button>
            <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
            <span className="text-slate-900 font-medium">Track Order</span>
          </nav>

          <div className="max-w-2xl">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
              Track your order
            </h1>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              Enter your Shop Cart order ID or courier tracking number to check live fulfillment status and delivery updates.
            </p>
          </div>

          {/* Search Form */}
          <form onSubmit={handleFormSubmit} className="mt-6 max-w-2xl" noValidate>
            <label
              htmlFor="order-tracking-id-input"
              className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-2"
            >
              Order ID or Tracking Number
            </label>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search
                  className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="order-tracking-id-input"
                  type="text"
                  value={orderIdInput}
                  onChange={(e) => {
                    setOrderIdInput(e.target.value);
                    if (lookupError) setLookupError(null);
                  }}
                  placeholder="e.g. SC-2026-1042 or SC-TRK-..."
                  autoComplete="off"
                  spellCheck={false}
                  className="w-full min-h-[46px] pl-10 pr-10 py-2.5 bg-slate-50 text-sm text-slate-900 placeholder:text-slate-400 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b5c37] focus:ring-2 focus:ring-[#0b5c37]/20 transition-all font-mono"
                />
                {orderIdInput && (
                  <button
                    type="button"
                    onClick={handleClearInput}
                    aria-label="Clear order ID"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-500 hover:text-slate-900 rounded-md cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              <button
                type="submit"
                disabled={isSearching}
                className="min-h-[46px] px-6 py-2.5 bg-[#0b5c37] hover:bg-[#08482b] disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors flex items-center justify-center gap-2 shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 focus-visible:ring-offset-2 focus-visible:ring-offset-white"
              >
                {isSearching ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Checking...</span>
                  </>
                ) : (
                  <>
                    <span>Track Order</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
          </form>

          {/* Recent Orders Quick-Select for Signed-in / Local Orders */}
          {recentOrders.length > 0 && (
            <div className="mt-5 pt-4 border-t border-slate-200">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-medium text-slate-600 mr-1">Your recent orders:</span>
                {recentOrders.map((ord) => {
                  const isActive =
                    trackedOrder?.order_number &&
                    trackedOrder.order_number === ord.order_number;
                  const meta = getStatusMeta(ord.status);
                  return (
                    <button
                      key={ord.id || ord.order_number}
                      type="button"
                      onClick={() => handleQuickSelect(ord.order_number)}
                      className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-md border text-xs transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                        isActive
                          ? 'bg-[#0b5c37] border-[#0b5c37] text-white font-semibold'
                          : 'bg-white border-slate-200 text-slate-700 hover:border-slate-400 hover:bg-slate-100 font-medium'
                      }`}
                    >
                      <span className="font-mono">{ord.order_number}</span>
                      <span className={isActive ? 'text-emerald-800' : 'text-slate-500'}>·</span>
                      <span className={isActive ? 'text-emerald-50' : 'text-slate-600'}>
                        {meta.badgeLabel}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Main Content Area */}
      <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-8">
        {/* Loading Skeleton */}
        {isSearching && (
          <div
            className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6 animate-pulse"
            aria-busy="true"
            aria-label="Loading order tracking status"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-2.5">
                <div className="h-4 w-32 bg-slate-100 rounded" />
                <div className="h-7 w-64 bg-slate-100 rounded" />
                <div className="h-3.5 w-80 max-w-full bg-slate-50 rounded" />
              </div>
              <div className="h-10 w-32 bg-slate-100 rounded-lg" />
            </div>
            <div className="pt-6 border-t border-slate-200 grid grid-cols-5 gap-4">
              {Array.from({ length: 5 }).map((_, idx) => (
                <div key={idx} className="space-y-2">
                  <div className="h-8 w-8 rounded-full bg-slate-100 mx-auto" />
                  <div className="h-3 w-16 bg-slate-50 rounded mx-auto" />
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Error / Not Found State */}
        {!isSearching && lookupError && (
          <div
            role="alert"
            className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8"
          >
            <div className="flex items-start gap-4">
              <div className="w-10 h-10 rounded-lg bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center shrink-0">
                <AlertCircle className="w-5 h-5" />
              </div>
              <div className="flex-1 min-w-0">
                <h2 className="text-base font-semibold text-slate-900">
                  Order could not be found
                </h2>
                <p className="mt-1 text-sm text-slate-600 leading-relaxed">
                  {lookupError}
                </p>
                <div className="mt-5 flex flex-wrap items-center gap-3">
                  {isAuthenticated ? (
                    <button
                      type="button"
                      onClick={() => onNavigate('account', { tab: 'orders' })}
                      className="min-h-[42px] px-4 py-2 bg-[#0b5c37] hover:bg-[#08482b] text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer"
                    >
                      View My Order History
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onNavigate('login')}
                      className="min-h-[42px] px-4 py-2 bg-[#0b5c37] hover:bg-[#08482b] text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer"
                    >
                      Sign In to View Your Orders
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onNavigate('contact')}
                    className="min-h-[42px] px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 text-xs font-semibold rounded-lg transition-colors cursor-pointer"
                  >
                    Contact Customer Support
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Order Tracking Result */}
        {!isSearching && trackedOrder && normalizedStatus && statusMeta && (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {/* 1. Status Header */}
            <div className="p-6 sm:p-8 border-b border-slate-200">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div className="space-y-1.5 min-w-0">
                  <div
                    className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                      isCancelledOrRefunded
                        ? 'text-rose-600'
                        : isDelivered
                          ? 'text-[#0b5c37]'
                          : 'text-[#0b5c37]'
                    }`}
                  >
                    {renderStatusIcon(normalizedStatus, 'w-4 h-4')}
                    <span>{statusMeta.label}</span>
                  </div>

                  <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
                    {deliveryHeadline}
                  </h2>

                  {/* Unboxed scannable metadata strip */}
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600 pt-1">
                    <span className="inline-flex items-center gap-1">
                      <span>Order</span>
                      <span className="font-mono font-semibold text-slate-900">
                        {trackedOrder.order_number}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopy(trackedOrder.order_number, 'order', 'Order ID')
                        }
                        aria-label="Copy order number"
                        className="p-1 text-slate-500 hover:text-slate-900 transition-colors cursor-pointer"
                      >
                        {copiedField === 'order' ? (
                          <Check className="w-3.5 h-3.5 text-[#0b5c37]" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </span>
                    <span className="text-slate-400" aria-hidden="true">·</span>
                    <span className="tabular-nums">
                      Placed {formatShortDate(trackedOrder.created_at)}
                    </span>
                    {trackedOrder.carrier && (
                      <>
                        <span className="text-slate-400" aria-hidden="true">·</span>
                        <span>{trackedOrder.carrier}</span>
                      </>
                    )}
                    {trackedOrder.tracking_number && (
                      <>
                        <span className="text-slate-400" aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1">
                          <span>Tracking</span>
                          <span className="font-mono text-slate-900">
                            {trackedOrder.tracking_number}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              handleCopy(
                                trackedOrder.tracking_number || '',
                                'tracking',
                                'Tracking number'
                              )
                            }
                            aria-label="Copy tracking number"
                            className="p-1 text-slate-500 hover:text-slate-900 transition-colors cursor-pointer"
                          >
                            {copiedField === 'tracking' ? (
                              <Check className="w-3.5 h-3.5 text-[#0b5c37]" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      void performLookup(
                        trackedOrder.order_number || lastSearchedIdRef.current,
                        { silent: true, updateUrl: false }
                      )
                    }
                    disabled={isRefreshing}
                    className="min-h-[42px] px-3.5 py-2 bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 text-xs font-semibold rounded-lg transition-colors inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`}
                    />
                    <span>{isRefreshing ? 'Refreshing' : 'Refresh status'}</span>
                  </button>
                </div>
              </div>

              {/* 2. Progress Stepper or Halted Notice */}
              <div className="mt-8">
                {isCancelledOrRefunded ? (
                  <div className="p-4 rounded-lg bg-rose-50 border border-rose-200 flex items-start gap-3">
                    {renderStatusIcon(normalizedStatus, 'w-5 h-5 text-rose-600 shrink-0 mt-0.5')}
                    <div className="text-sm text-rose-800">
                      <p className="font-semibold text-slate-900">
                        {normalizedStatus === 'refunded'
                          ? 'This order has been refunded.'
                          : 'This order was cancelled and will not be shipped.'}
                      </p>
                      {isFullDetails && trackedOrder.cancellation_reason && (
                        <p className="mt-1 text-xs text-rose-700">
                          Reason: {trackedOrder.cancellation_reason}
                        </p>
                      )}
                    </div>
                  </div>
                ) : (
                  <ol
                    aria-label="Order fulfillment milestones"
                    className="grid grid-cols-1 sm:grid-cols-5 gap-4 sm:gap-2 relative"
                  >
                    {AMAZON_TRACKING_MILESTONES.map((milestone, idx) => {
                      const isCompleted = stepIndex > idx || (isDelivered && idx === stepIndex);
                      const isCurrent = stepIndex === idx && !isDelivered;
                      const isUpcoming = stepIndex < idx;

                      return (
                        <li
                          key={milestone.key}
                          className="relative flex sm:flex-col items-center sm:items-center gap-3 sm:gap-2.5"
                        >
                          {/* Desktop horizontal connector */}
                          {idx < AMAZON_TRACKING_MILESTONES.length - 1 && (
                            <div
                              aria-hidden="true"
                              className={`hidden sm:block absolute top-4 left-[calc(50%+16px)] right-[calc(-50%+16px)] h-0.5 ${
                                stepIndex > idx ? 'bg-[#0b5c37]' : 'bg-slate-200'
                              }`}
                            />
                          )}

                          <div
                            className={`relative z-10 w-8 h-8 rounded-full flex items-center justify-center shrink-0 border-2 transition-colors ${
                              isCompleted
                                ? 'bg-[#0b5c37] border-[#0b5c37] text-white'
                                : isCurrent
                                  ? 'bg-slate-50 border-[#0b5c37] text-[#0b5c37]'
                                  : 'bg-slate-50 border-slate-200 text-slate-500'
                            }`}
                          >
                            {isCompleted ? (
                              <Check className="w-4 h-4 stroke-[2.5]" />
                            ) : (
                              <span className="text-xs font-semibold tabular-nums">
                                {idx + 1}
                              </span>
                            )}
                          </div>

                          <div className="sm:text-center min-w-0">
                            <p
                              className={`text-xs font-semibold ${
                                isUpcoming ? 'text-slate-500' : 'text-slate-900'
                              }`}
                            >
                              {milestone.label}
                            </p>
                            {isCurrent && (
                              <p className="text-[11px] text-[#0b5c37] font-medium mt-0.5">
                                Current stage
                              </p>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                )}
              </div>
            </div>

            {/* 3. Detail Body: Shipment Timeline + Order Details / Privacy Note */}
            <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
              {/* Left Column: Shipment Activity Log */}
              <div className="lg:col-span-7 p-6 sm:p-8">
                <div className="flex items-center justify-between gap-2 mb-5">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Shipment activity
                  </h3>
                  <span className="text-xs text-slate-500 tabular-nums">
                    {sortedTimeline.length}{' '}
                    {sortedTimeline.length === 1 ? 'update' : 'updates'}
                  </span>
                </div>

                {sortedTimeline.length === 0 ? (
                  <p className="text-sm text-slate-600">
                    Your order has been received. Detailed carrier scan updates will appear here as soon as the parcel leaves our fulfillment center.
                  </p>
                ) : (
                  <ol className="space-y-5">
                    {sortedTimeline.map((evt, index) => {
                      const isLatest = index === 0;
                      const evtStatus = normalizeOrderStatus(evt.status);
                      return (
                        <li
                          key={evt.id || `${evt.timestamp}-${index}`}
                          className="relative pl-6"
                        >
                          {index < sortedTimeline.length - 1 && (
                            <span
                              aria-hidden="true"
                              className="absolute left-[7px] top-4 bottom-[-24px] w-px bg-slate-200"
                            />
                          )}
                          <span
                            aria-hidden="true"
                            className={`absolute left-0 top-1 w-3.5 h-3.5 rounded-full border-2 ${
                              isLatest
                                ? evtStatus === 'cancelled' || evtStatus === 'refunded'
                                  ? 'bg-rose-500 border-rose-500'
                                  : 'bg-[#0b5c37] border-[#0b5c37]'
                                : 'bg-slate-50 border-slate-300'
                            }`}
                          />

                          <div className="space-y-0.5">
                            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                              <p
                                className={`text-sm ${
                                  isLatest
                                    ? 'font-semibold text-slate-900'
                                    : 'font-medium text-slate-700'
                                }`}
                              >
                                {evt.title || getStatusMeta(evtStatus).label}
                              </p>
                              <time className="text-xs text-slate-500 tabular-nums">
                                {formatDateTime(evt.timestamp)}
                              </time>
                            </div>
                            {evt.description && (
                              <p className="text-xs text-slate-600 leading-relaxed">
                                {evt.description}
                              </p>
                            )}
                            {evt.location && (
                              <p className="text-xs text-slate-500 inline-flex items-center gap-1 pt-0.5">
                                <MapPin className="w-3 h-3 text-slate-500 shrink-0" />
                                <span>{evt.location}</span>
                              </p>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                )}
              </div>

              {/* Right Column: Order Summary (Owner/Admin) OR Privacy Notice (Guest) */}
              <div className="lg:col-span-5 p-6 sm:p-8 bg-slate-50">
                {isFullDetails ? (
                  <div className="space-y-6">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900 mb-3">
                        Order summary
                      </h3>
                      {Array.isArray(trackedOrder.order_items) &&
                      trackedOrder.order_items.length > 0 ? (
                        <ul className="divide-y divide-slate-200 border-t border-b border-slate-200">
                          {trackedOrder.order_items.map((item, i) => (
                            <li
                              key={item.id || `${item.product_name}-${i}`}
                              className="py-3 flex items-center gap-3"
                            >
                              {item.product_image ? (
                                <img
                                  src={item.product_image}
                                  alt={item.product_name}
                                  className="w-11 h-11 rounded-md object-cover bg-slate-50 border border-slate-200 shrink-0"
                                />
                              ) : (
                                <div className="w-11 h-11 rounded-md bg-white border border-slate-200 flex items-center justify-center text-slate-500 shrink-0">
                                  <Package className="w-4 h-4" />
                                </div>
                              )}
                              <div className="flex-1 min-w-0">
                                <p className="text-xs font-semibold text-slate-900 truncate">
                                  {item.product_name}
                                </p>
                                <p className="text-[11px] text-slate-600 tabular-nums mt-0.5">
                                  Qty {item.quantity}
                                  {item.selected_color ? ` · ${item.selected_color}` : ''}
                                  {item.selected_size ? ` · ${item.selected_size}` : ''}
                                </p>
                              </div>
                              <span className="text-xs font-semibold text-slate-900 tabular-nums shrink-0">
                                {formatPrice(item.total_price || item.unit_price * item.quantity)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-xs text-slate-600">
                          Item breakdown is available in your account order history.
                        </p>
                      )}

                      <dl className="mt-4 space-y-1.5 text-xs">
                        <div className="flex items-center justify-between text-slate-600">
                          <dt>Subtotal</dt>
                          <dd className="tabular-nums font-medium text-slate-900">
                            {formatPrice(trackedOrder.subtotal)}
                          </dd>
                        </div>
                        <div className="flex items-center justify-between text-slate-600">
                          <dt>Shipping</dt>
                          <dd className="tabular-nums font-medium text-slate-900">
                            {trackedOrder.shipping_fee > 0
                              ? formatPrice(trackedOrder.shipping_fee)
                              : 'Free'}
                          </dd>
                        </div>
                        {trackedOrder.discount_amount > 0 && (
                          <div className="flex items-center justify-between text-[#0b5c37]">
                            <dt>Discount</dt>
                            <dd className="tabular-nums font-medium">
                              −{formatPrice(trackedOrder.discount_amount)}
                            </dd>
                          </div>
                        )}
                        <div className="flex items-center justify-between pt-2 border-t border-slate-200 text-sm font-bold text-slate-900">
                          <dt>Total</dt>
                          <dd className="tabular-nums text-[#0b5c37]">
                            {formatPrice(trackedOrder.total_amount)}
                          </dd>
                        </div>
                      </dl>
                    </div>

                    {/* Shipping Destination */}
                    {trackedOrder.shipping_address &&
                      (trackedOrder.shipping_address.city ||
                        trackedOrder.shipping_address.street) && (
                        <div className="pt-5 border-t border-slate-200">
                          <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
                            Delivery address
                          </h4>
                          <p className="text-xs font-semibold text-slate-900">
                            {trackedOrder.shipping_address.fullName}
                          </p>
                          <p className="text-xs text-slate-600 leading-relaxed mt-0.5">
                            {[
                              trackedOrder.shipping_address.houseBuilding ||
                                trackedOrder.shipping_address.apartment,
                              trackedOrder.shipping_address.streetArea ||
                                trackedOrder.shipping_address.street,
                              trackedOrder.shipping_address.city,
                              trackedOrder.shipping_address.state,
                              trackedOrder.shipping_address.postalCode ||
                                trackedOrder.shipping_address.pinCode,
                            ]
                              .filter(Boolean)
                              .join(', ')}
                          </p>
                        </div>
                      )}

                    <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => onNavigate('account', { tab: 'orders' })}
                        className="font-semibold text-[#0b5c37] hover:text-[#08482b] hover:underline cursor-pointer"
                      >
                        Manage in Your Orders
                      </button>
                      <button
                        type="button"
                        onClick={() => onNavigate('contact')}
                        className="text-slate-600 hover:text-slate-900 cursor-pointer"
                      >
                        Need help?
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="flex items-start gap-3">
                      <Lock className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                      <div>
                        <h3 className="text-sm font-semibold text-slate-900">
                          Customer details protected
                        </h3>
                        <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                          To protect your privacy, delivery addresses, contact numbers, and itemized receipts are hidden during public order ID lookups.
                        </p>
                      </div>
                    </div>

                    <div className="pt-2 flex flex-col gap-2">
                      {!isAuthenticated ? (
                        <button
                          type="button"
                          onClick={() => onNavigate('login')}
                          className="w-full min-h-[42px] px-4 py-2 bg-[#0b5c37] hover:bg-[#08482b] text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer"
                        >
                          Sign In to View Full Order Receipt
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onNavigate('account', { tab: 'orders' })}
                          className="w-full min-h-[42px] px-4 py-2 bg-[#0b5c37] hover:bg-[#08482b] text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer"
                        >
                          Open Your Order History
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onNavigate('contact')}
                        className="w-full min-h-[42px] px-4 py-2 bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 text-xs font-semibold rounded-lg transition-colors cursor-pointer"
                      >
                        Contact Support About This Order
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Idle Guidance Strip (Before First Search) */}
        {!isSearching && !hasSearched && !trackedOrder && (
          <div className="bg-white border border-slate-200 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200 grid grid-cols-1 sm:grid-cols-3">
            <div className="p-6">
              <Package className="w-5 h-5 text-[#0b5c37] mb-3" />
              <h2 className="text-sm font-semibold text-slate-900">
                Where to find your Order ID
              </h2>
              <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                Look for the reference starting with <span className="font-mono font-medium text-slate-900">SC-</span> in your checkout confirmation screen, WhatsApp receipt, or Account order history.
              </p>
            </div>
            <div className="p-6">
              <Truck className="w-5 h-5 text-[#0b5c37] mb-3" />
              <h2 className="text-sm font-semibold text-slate-900">
                Live milestone updates
              </h2>
              <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                Every stage from order confirmation and dispatch to out-for-delivery scans syncs directly from our fulfillment database.
              </p>
            </div>
            <div className="p-6">
              <ShieldCheck className="w-5 h-5 text-[#0b5c37] mb-3" />
              <h2 className="text-sm font-semibold text-slate-900">
                Privacy-first lookup
              </h2>
              <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                Public lookups show shipment progress only. Sign in with the account that placed the order to view your full receipt and delivery address.
              </p>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
