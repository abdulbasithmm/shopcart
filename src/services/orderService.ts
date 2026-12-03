import { CartItem, User, Order, OrderStatus, ShipmentUpdate, PaymentStatus, AIScreenshotAnalysis } from '../types';
import { supabase, isSupabaseConfigured, getAuthHeaders } from '../lib/supabase';
import {
  normalizeOrderStatus,
  createInitialShipmentUpdates,
  getStatusMeta,
} from '../utils/orderTracking';

export interface CreateOrderParams {
  orderNumber: string;
  user: User | null;
  guestEmail?: string;
  cart: CartItem[];
  subtotal: number;
  discountAmount: number;
  shippingFee: number;
  taxAmount: number;
  totalAmount: number;
  couponCode?: string | null;
  shippingSpeed?: 'standard' | 'express';
  shippingAddress: {
    fullName: string;
    street: string;
    flatHouseNumber?: string;
    buildingApartment?: string;
    apartment?: string;
    houseBuilding?: string;
    streetArea?: string;
    city: string;
    district?: string;
    state: string;
    postalCode: string;
    pinCode?: string;
    country: string;
    phone: string;
    email?: string;
    landmark?: string;
    deliveryInstructions?: string;
  };
  customerNotes?: string;
  paymentMethod?: string;
  paymentStatus?: PaymentStatus;
  transactionReference?: string | null;
  screenshotUrl?: string | null;
  aiAnalysis?: AIScreenshotAnalysis | null;
}

export interface OrderResult {
  success: boolean;
  orderId?: string;
  orderNumber: string;
  errorMessage?: string;
  isStoredInSupabase: boolean;
  trackingNumber?: string;
  estimatedDeliveryDate?: string;
  screenshotUrl?: string | null;
  aiAnalysis?: AIScreenshotAnalysis | null;
  pricing?: {
    subtotal: number;
    discountAmount: number;
    shippingFee: number;
    taxAmount: number;
    hasConfiguredGst?: boolean;
    totalAmount: number;
    couponCode?: string | null;
    shippingSpeed?: 'standard' | 'express';
  };
}

/**
 * Creates order strictly via the authoritative backend API (/api/orders/create)
 * which validates product prices, coupons, shipping, taxes, customer/address details,
 * UTR uniqueness, and executes the atomic create_complete_order RPC on Supabase.
 */
export async function createOrder(params: CreateOrderParams): Promise<OrderResult> {
  const resolvedMethod = (params.paymentMethod || 'whatsapp').trim().toLowerCase();
  const isWhatsappOrder = resolvedMethod === 'whatsapp' || resolvedMethod === 'whatsapp_order';

  const initialStatus: OrderStatus = isWhatsappOrder ? 'pending_confirmation' : 'order_placed';
  const enforcedPaymentStatus: PaymentStatus = isWhatsappOrder
    ? 'not_required_yet'
    : 'pending_admin_verification';

  const estDeliveryDate = new Date();
  estDeliveryDate.setDate(estDeliveryDate.getDate() + (params.shippingSpeed === 'express' ? 2 : 4));
  const fallbackEstimatedISO = estDeliveryDate.toISOString();
  const fallbackTrackingNumber = `SC-TRK-${Math.floor(1000000000 + Math.random() * 9000000000)}`;
  const carrier = 'Shop Cart Express';

  const normalizedUtr = isWhatsappOrder
    ? null
    : (params.transactionReference || '').replace(/[\s-]+/g, '').trim().toUpperCase() || null;
  const initialShipmentUpdates = createInitialShipmentUpdates(new Date(), false);
  const requestedApiStatus = initialStatus;

  try {
    const headers = await getAuthHeaders({
      'Content-Type': 'application/json',
      Accept: 'application/json',
    });
    const payloadString = JSON.stringify({
      orderNumber: params.orderNumber,
      status: requestedApiStatus,
      paymentStatus: enforcedPaymentStatus,
      customerName: params.shippingAddress.fullName,
      customerEmail: params.guestEmail || params.shippingAddress.email || params.user?.email || '',
      customerPhone: params.shippingAddress.phone || params.user?.phone || '',
      flatHouseNumber: params.shippingAddress.flatHouseNumber || '',
      buildingApartment: params.shippingAddress.buildingApartment || '',
      houseBuilding: params.shippingAddress.houseBuilding || [params.shippingAddress.flatHouseNumber, params.shippingAddress.buildingApartment].filter(Boolean).join(', ') || params.shippingAddress.apartment || params.shippingAddress.street,
      streetArea: params.shippingAddress.streetArea || params.shippingAddress.street,
      city: params.shippingAddress.city,
      district: params.shippingAddress.district || '',
      state: params.shippingAddress.state,
      pinCode: params.shippingAddress.pinCode || params.shippingAddress.postalCode,
      landmark: params.shippingAddress.landmark || '',
      deliveryInstructions: params.shippingAddress.deliveryInstructions || params.customerNotes || '',
      country: params.shippingAddress.country || 'India',
      shippingSpeed: params.shippingSpeed || 'standard',
      cartItems: params.cart.map((item) => ({
        productId: item.product.id,
        productName: item.product.name,
        productImage: item.product.image || item.product.images?.[0] || null,
        quantity: item.quantity,
        unitPrice: item.product.price,
        totalPrice: Number((item.product.price * item.quantity).toFixed(2)),
        selectedColor: item.selectedColor || null,
        selectedSize: item.selectedSize || null,
      })),
      pricing: {
        subtotal: params.subtotal,
        discountAmount: params.discountAmount,
        shippingFee: params.shippingFee,
        taxAmount: params.taxAmount,
        totalAmount: params.totalAmount,
        couponCode: params.couponCode || null,
        shippingSpeed: params.shippingSpeed || 'standard',
      },
      paymentMethod: resolvedMethod,
      transactionReference: normalizedUtr,
      screenshotBase64: !isWhatsappOrder && params.screenshotUrl?.startsWith('data:') ? params.screenshotUrl : undefined,
      screenshotUrl: !isWhatsappOrder && !params.screenshotUrl?.startsWith('data:') ? params.screenshotUrl : undefined,
      customerNotes: params.customerNotes,
    });

    const MAX_STARTUP_RETRIES = 3;
    let res!: Response;
    let contentType = '';
    let rawBody = '';
    let isServerStartingPage = false;

    for (let attempt = 0; attempt <= MAX_STARTUP_RETRIES; attempt++) {
      res = await fetch('/api/orders/create', {
        method: 'POST',
        headers,
        body: payloadString,
      });

      contentType = res.headers.get('content-type') || '';
      rawBody = await res.text();
      const looksLikeStartupHtml =
        (contentType.toLowerCase().includes('text/html') || /^\s*</.test(rawBody)) &&
        /<title>\s*Starting Server\b/i.test(rawBody);

      isServerStartingPage = looksLikeStartupHtml;
      if (!looksLikeStartupHtml || attempt === MAX_STARTUP_RETRIES) {
        break;
      }

      await new Promise((resolve) => setTimeout(resolve, 1500 + attempt * 500));
    }

    let data: Record<string, any> | null = null;
    let jsonParseError: string | null = null;

    if (rawBody.trim()) {
      try {
        const parsed = JSON.parse(rawBody);
        if (parsed && typeof parsed === 'object') {
          data = parsed as Record<string, any>;
        }
      } catch (parseErr: any) {
        jsonParseError = parseErr?.message || 'Invalid JSON response';
      }
    }

    const apiOrderId = data?.order?.id ?? data?.orderId;
    const apiOrderNumber = data?.order?.order_number ?? data?.orderNumber ?? params.orderNumber;
    const looksLikeHtml =
      contentType.toLowerCase().includes('text/html') || /^\s*</.test(rawBody);

    if (!res.ok || data?.success !== true || !apiOrderId) {
      const logPayload = {
        status: res.status,
        statusText: res.statusText,
        url: res.url,
        contentType,
        jsonParseError,
        code: data?.code,
        details: data?.details,
        error: data?.error,
        bodyPreview: rawBody.slice(0, 500),
      };

      if (isServerStartingPage) {
        console.warn('[OrderService] /api/orders/create temporarily unavailable while server is starting up.');
      } else if (!looksLikeHtml && !jsonParseError && (data?.code === 'SERVER_CONFIG_ERROR' || (res.status >= 400 && res.status < 500))) {
        console.warn('[OrderService] /api/orders/create rejected:', logPayload);
      } else {
        console.error('[OrderService] /api/orders/create rejected or failed:', logPayload);
      }

      let friendlyError: string;
      if (isServerStartingPage) {
        friendlyError =
          'Our order service is warming up. Please wait a few seconds and click Place Order again.';
      } else if (looksLikeHtml || jsonParseError) {
        friendlyError =
          'We could not reach the order service right now. Please wait a moment and try placing your order again.';
      } else if (data?.code === 'SERVER_CONFIG_ERROR') {
        friendlyError =
          'We are temporarily unable to save orders right now. Please try again shortly or contact Shopcart support on WhatsApp.';
      } else if (typeof data?.error === 'string' && data.error.trim()) {
        friendlyError = data.error.trim();
      } else if (typeof data?.message === 'string' && data.message.trim()) {
        friendlyError = data.message.trim();
      } else {
        friendlyError = 'Unable to save your order right now. Please verify your details and try again.';
      }

      return {
        success: false,
        orderNumber: params.orderNumber,
        errorMessage: friendlyError,
        isStoredInSupabase: false,
      };
    }

    const authoritativePricing = {
      subtotal: Number(data.pricing?.subtotal ?? data.order?.subtotal ?? params.subtotal),
      discountAmount: Number(data.pricing?.discountAmount ?? data.order?.discount_amount ?? params.discountAmount),
      shippingFee: Number(data.pricing?.shippingFee ?? data.order?.shipping_fee ?? params.shippingFee),
      taxAmount: Number(data.pricing?.taxAmount ?? data.order?.tax_amount ?? params.taxAmount),
      hasConfiguredGst:
        typeof data.pricing?.hasConfiguredGst === 'boolean'
          ? data.pricing.hasConfiguredGst
          : undefined,
      totalAmount: Number(data.pricing?.totalAmount ?? data.order?.total_amount ?? params.totalAmount),
      couponCode: data.pricing?.couponCode ?? params.couponCode ?? null,
      shippingSpeed: (data.pricing?.shippingSpeed ?? params.shippingSpeed ?? 'standard') as 'standard' | 'express',
    };

    const resolvedOrderId = String(apiOrderId);
    const resolvedTracking = data.trackingNumber || data.order?.tracking_number || fallbackTrackingNumber;
    const resolvedDeliveryISO = data.estimatedDeliveryDate || data.order?.estimated_delivery_date || fallbackEstimatedISO;
    const serverAiAnalysis: AIScreenshotAnalysis | null = data.aiAnalysis || null;
    const resolvedScreenshotUrl: string | null = data.screenshotUrl || params.screenshotUrl || null;
    const resolvedOrderStatus = normalizeOrderStatus(data.order?.status || data.status || initialStatus);

    try {
      const localOrders: Order[] = JSON.parse(localStorage.getItem('shopcart_orders') || '[]');
      const newOrder: Order = {
        id: resolvedOrderId,
        order_number: apiOrderNumber,
        user_id: params.user?.id || null,
        guest_email: params.user?.id ? null : (params.guestEmail || params.shippingAddress.email || null),
        customer_name: params.shippingAddress.fullName,
        customer_email: params.guestEmail || params.shippingAddress.email || null,
        customer_phone: params.shippingAddress.phone,
        status: resolvedOrderStatus,
        subtotal: authoritativePricing.subtotal,
        discount_amount: authoritativePricing.discountAmount,
        shipping_fee: authoritativePricing.shippingFee,
        tax_amount: authoritativePricing.taxAmount,
        total_amount: authoritativePricing.totalAmount,
        coupon_code: authoritativePricing.couponCode,
        shipping_address: params.shippingAddress,
        customer_notes: params.customerNotes || null,
        tracking_number: resolvedTracking,
        carrier: data.carrier || carrier,
        estimated_delivery_date: resolvedDeliveryISO,
        shipment_updates: initialShipmentUpdates,
        paymentMethod: resolvedMethod,
        paymentStatus: enforcedPaymentStatus,
        transactionReference: data.transactionReference || normalizedUtr || null,
        screenshotUrl: resolvedScreenshotUrl,
        aiAnalysis: serverAiAnalysis,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        order_items: params.cart.map((item) => ({
          product_id: item.product.id,
          product_name: item.product.name,
          product_image: item.product.image || item.product.images?.[0] || null,
          unit_price: item.product.price,
          quantity: item.quantity,
          total_price: Number((item.product.price * item.quantity).toFixed(2)),
          line_total: Number((item.product.price * item.quantity).toFixed(2)),
          selected_color: item.selectedColor || null,
          selected_size: item.selectedSize || null,
          product: item.product,
        })),
        payment_records: [
          {
            id: `pay-${Date.now()}`,
            payment_method: resolvedMethod,
            amount: authoritativePricing.totalAmount,
            currency: 'INR',
            payment_status: enforcedPaymentStatus,
            transaction_reference: data.transactionReference || normalizedUtr || null,
            screenshot_url: resolvedScreenshotUrl,
            ai_analysis: serverAiAnalysis,
            ai_confidence_score: serverAiAnalysis?.confidence_score ?? null,
            ai_recommendation: serverAiAnalysis?.recommended_action || null,
            suspicious_indicators: serverAiAnalysis?.suspicious_indicators || [],
            created_at: new Date().toISOString(),
          },
        ],
      };
      const filtered = localOrders.filter((o) => o.order_number !== apiOrderNumber);
      filtered.unshift(newOrder);
      localStorage.setItem('shopcart_orders', JSON.stringify(filtered));
    } catch {
      // Non-fatal local mirror error
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('shopcart-orders-updated', {
          detail: { orderNumber: apiOrderNumber, orderId: resolvedOrderId },
        })
      );
    }

    return {
      success: true,
      orderId: resolvedOrderId,
      orderNumber: apiOrderNumber,
      isStoredInSupabase: data.isStoredInSupabase ?? true,
      trackingNumber: resolvedTracking,
      estimatedDeliveryDate: resolvedDeliveryISO,
      screenshotUrl: resolvedScreenshotUrl,
      aiAnalysis: serverAiAnalysis,
      pricing: authoritativePricing,
    };
  } catch (err: any) {
    console.error('Error during secure backend order placement:', err);
    return {
      success: false,
      orderNumber: params.orderNumber,
      errorMessage: err?.message || 'Unable to reach order creation service. Please try again.',
      isStoredInSupabase: false,
    };
  }
}

export const ORDERS_STORAGE_KEY = 'shopcart_orders';

export interface SyncUserOrderHistoryOptions {
  includeHidden?: boolean;
  setOrders?: (orders: Order[]) => void;
  dispatchEvent?: boolean;
}

export interface SyncUserOrderHistoryResult {
  orders: Order[];
  syncedFromSupabase: boolean;
  syncedAt: string;
  error?: string;
}

function belongsToUser(order: Order, userId: string | null | undefined): boolean {
  if (!userId) {
    return !order.user_id;
  }
  if (userId === 'usr-demo-customer' || userId.startsWith('usr-demo')) {
    return !order.user_id || order.user_id === userId;
  }
  return order.user_id === userId;
}

function sortOrdersNewestFirst(list: Order[]): Order[] {
  return [...list].sort(
    (a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
  );
}

/**
 * Reads cached orders from localStorage scoped strictly to the given user (or guest session).
 */
export function readLocalOrdersCache(
  userId?: string | null,
  options?: { includeHidden?: boolean }
): Order[] {
  const includeHidden = Boolean(options?.includeHidden);
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(ORDERS_STORAGE_KEY) : null;
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return sortOrdersNewestFirst(
      parsed
        .map((o: any) => normalizeOrderRecord(o))
        .filter((o: Order) => belongsToUser(o, userId))
        .filter((o: Order) => includeHidden || !o.is_hidden_by_customer)
    );
  } catch {
    return [];
  }
}

/**
 * Persists a user's synchronized Supabase order list into localStorage without
 * clobbering unrelated local guest orders or leaving stale copies behind.
 */
export function persistOrdersToLocalCache(
  userId: string | null | undefined,
  syncedUserOrders: Order[]
): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const raw = localStorage.getItem(ORDERS_STORAGE_KEY);
    const existing: Order[] = raw ? JSON.parse(raw) : [];
    const safeExisting = Array.isArray(existing) ? existing : [];

    // Preserve orders belonging to other sessions/users while replacing this user's records
    const preservedOtherOrders = safeExisting.filter((ord) => !belongsToUser(ord, userId));
    const mergedMap = new Map<string, Order>();

    preservedOtherOrders.forEach((ord) => {
      const key = ord.order_number || ord.id;
      if (key) mergedMap.set(key, ord);
    });
    syncedUserOrders.forEach((ord) => {
      const key = ord.order_number || ord.id;
      if (key) mergedMap.set(key, ord);
    });

    const nextStored = sortOrdersNewestFirst(Array.from(mergedMap.values()));
    localStorage.setItem(ORDERS_STORAGE_KEY, JSON.stringify(nextStored));
  } catch {
    // Non-fatal in private browsing or restricted storage environments
  }
}

/**
 * Synchronizes the user's authoritative order history from Supabase (via backend API
 * with direct Supabase RLS fallback), persists it to localStorage, and updates local
 * component 'orders' state when a setter is supplied.
 */
export async function syncUserOrderHistory(
  userId: string | null | undefined,
  options?: SyncUserOrderHistoryOptions
): Promise<SyncUserOrderHistoryResult> {
  const includeHidden = Boolean(options?.includeHidden);
  const syncedAt = new Date().toISOString();

  // Guest session: synchronize from local cache scoped to guest orders only
  if (!userId) {
    const guestOrders = readLocalOrdersCache(null, { includeHidden });
    options?.setOrders?.(guestOrders);
    return {
      orders: guestOrders,
      syncedFromSupabase: false,
      syncedAt,
    };
  }

  const localUserOrders = readLocalOrdersCache(userId, { includeHidden });
  let remoteOrders: Order[] | null = null;
  let lastError: string | undefined;

  // 1. Primary path: Authoritative backend API (/api/orders/customer/:userId)
  try {
    const headers = await getAuthHeaders({ Accept: 'application/json' });
    const res = await fetch(
      `/api/orders/customer/${encodeURIComponent(userId)}?includeHidden=${includeHidden}`,
      { headers }
    );
    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.toLowerCase().includes('application/json')) {
      const json = await res.json();
      if (json?.success && Array.isArray(json.orders)) {
        remoteOrders = json.orders
          .map((o: any) => normalizeOrderRecord(o))
          .filter((o: Order) => includeHidden || !o.is_hidden_by_customer);
      }
    } else if (!res.ok) {
      lastError = `Order sync endpoint returned HTTP ${res.status}`;
    }
  } catch (apiErr: any) {
    lastError = apiErr?.message || 'Unable to reach customer order API';
  }

  // 2. Direct Supabase query fallback (enforced by Supabase RLS: auth.uid() = user_id)
  if (
    isSupabaseConfigured() &&
    !userId.startsWith('usr-demo') &&
    (remoteOrders === null || remoteOrders.length === 0)
  ) {
    try {
      let query = supabase
        .from('orders')
        .select('*, order_items(*), payment_records(*)')
        .eq('user_id', userId);

      if (!includeHidden) {
        query = query.eq('is_hidden_by_customer', false);
      }

      const { data, error } = await query.order('created_at', { ascending: false });

      if (error) {
        console.warn('[OrderSync] Direct Supabase fetch failed:', error.message);
        lastError = error.message;
      } else if (Array.isArray(data)) {
        const directNormalized = data
          .map((row: any) => normalizeOrderRecord(row))
          .filter((o: Order) => includeHidden || !o.is_hidden_by_customer);

        if (remoteOrders === null || directNormalized.length > remoteOrders.length) {
          remoteOrders = directNormalized;
        }
      }
    } catch (supaErr: any) {
      console.warn('[OrderSync] Exception querying Supabase orders:', supaErr);
      lastError = supaErr?.message || lastError;
    }
  }

  if (remoteOrders !== null) {
    // Merge authoritative Supabase rows with any local-only unmigrated orders (id starts with 'local-')
    const mergedMap = new Map<string, Order>();
    localUserOrders
      .filter((o) => typeof o.id === 'string' && o.id.startsWith('local-'))
      .forEach((o) => mergedMap.set(o.order_number || o.id, o));
    remoteOrders.forEach((o) => mergedMap.set(o.order_number || o.id, o));

    const synchronizedOrders = sortOrdersNewestFirst(Array.from(mergedMap.values()));

    persistOrdersToLocalCache(userId, synchronizedOrders);
    options?.setOrders?.(synchronizedOrders);

    if (options?.dispatchEvent && typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('shopcart-orders-updated', {
          detail: { userId, count: synchronizedOrders.length, syncedAt },
        })
      );
    }

    return {
      orders: synchronizedOrders,
      syncedFromSupabase: true,
      syncedAt,
    };
  }

  // Fallback to locally persisted cache when offline or Supabase unreachable
  options?.setOrders?.(localUserOrders);
  return {
    orders: localUserOrders,
    syncedFromSupabase: false,
    syncedAt,
    error: lastError,
  };
}

/**
 * Subscribes to Supabase Realtime changes on public.orders for a specific customer
 * so Account and Checkout pages automatically re-sync when orders are created or updated.
 */
export function subscribeToUserOrderUpdates(
  userId: string | null | undefined,
  onRemoteChange: () => void
): () => void {
  if (!userId || userId.startsWith('usr-demo') || !isSupabaseConfigured()) {
    return () => {};
  }

  const channelName = `user-orders-sync-${userId}-${Math.random().toString(36).slice(2, 8)}`;
  const channel = supabase
    .channel(channelName)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'orders',
        filter: `user_id=eq.${userId}`,
      },
      () => {
        onRemoteChange();
      }
    )
    .subscribe();

  return () => {
    try {
      void supabase.removeChannel(channel);
    } catch {
      // Non-fatal cleanup error
    }
  };
}

/**
 * Fetch orders strictly for a specific customer.
 * Delegates to syncUserOrderHistory so fetched Supabase records are persisted locally.
 */
export async function fetchUserOrders(
  userId: string,
  options?: { includeHidden?: boolean }
): Promise<Order[]> {
  if (!userId) return [];
  const result = await syncUserOrderHistory(userId, {
    includeHidden: options?.includeHidden,
  });
  return result.orders;
}

export interface AdminOrdersQueryOptions {
  includeArchived?: boolean;
  archivedOnly?: boolean;
  status?: string;
  search?: string;
  page?: number;
  pageSize?: number;
}

export interface AdminOrdersResult {
  orders: Order[];
  totalCount: number;
  activeCount: number;
  archivedCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
  error?: string;
}

/**
 * Fetch all customer orders for the Admin Dashboard from the authoritative server-side Admin API.
 * NEVER merges browser localStorage so every customer's orders across all accounts and devices are reflected accurately.
 */
export async function fetchAdminOrdersWithMeta(
  options?: AdminOrdersQueryOptions
): Promise<AdminOrdersResult> {
  const includeArchived = Boolean(options?.includeArchived);
  const archivedOnly = Boolean(options?.archivedOnly);

  const qs = new URLSearchParams();
  qs.set('includeArchived', String(includeArchived));
  if (archivedOnly) qs.set('archivedOnly', 'true');
  if (options?.status && options.status !== 'all') qs.set('status', options.status);
  if (options?.search && options.search.trim()) qs.set('search', options.search.trim());
  if (options?.page && options.page > 0) qs.set('page', String(options.page));
  if (options?.pageSize && options.pageSize > 0) qs.set('pageSize', String(options.pageSize));

  // 1. Primary path: Authoritative server-side Admin Orders API (queries ALL customers)
  try {
    const headers = await getAuthHeaders({ Accept: 'application/json' });
    const res = await fetch(`/api/admin/orders?${qs.toString()}`, { headers });
    const contentType = res.headers.get('content-type') || '';

    if (contentType.toLowerCase().includes('application/json')) {
      const json = await res.json();
      if (res.ok && json?.success && Array.isArray(json.orders)) {
        const normalized = json.orders
          .map((o: any) => normalizeOrderRecord(o))
          .sort(
            (a: Order, b: Order) =>
              new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
          );
        return {
          orders: normalized,
          totalCount: Number(json.totalCount ?? normalized.length),
          activeCount: Number(
            json.activeCount ?? normalized.filter((o: Order) => !o.is_archived_by_admin).length
          ),
          archivedCount: Number(
            json.archivedCount ?? normalized.filter((o: Order) => Boolean(o.is_archived_by_admin)).length
          ),
          page: Number(json.page ?? 1),
          pageSize: Number(json.pageSize ?? Math.max(1, normalized.length)),
          totalPages: Number(json.totalPages ?? 1),
        };
      }

      if (res.status === 401 || res.status === 403 || res.status >= 500) {
        return {
          orders: [],
          totalCount: 0,
          activeCount: 0,
          archivedCount: 0,
          page: 1,
          pageSize: options?.pageSize || 15,
          totalPages: 1,
          error: json?.error || `Unable to load orders (HTTP ${res.status}).`,
        };
      }
    }
  } catch (apiErr) {
    console.warn('Backend /api/admin/orders unreachable, trying authenticated direct query:', apiErr);
  }

  // 2. Fallback only if API server is unreachable (never mixes localStorage)
  if (!isSupabaseConfigured()) {
    return {
      orders: [],
      totalCount: 0,
      activeCount: 0,
      archivedCount: 0,
      page: 1,
      pageSize: options?.pageSize || 15,
      totalPages: 1,
      error: 'Order service is currently unavailable.',
    };
  }

  try {
    let query = supabase
      .from('orders')
      .select('*, order_items(*), payment_records(*)')
      .order('created_at', { ascending: false });

    if (archivedOnly) {
      query = query.eq('is_archived_by_admin', true);
    } else if (!includeArchived) {
      query = query.eq('is_archived_by_admin', false);
    }

    const { data, error } = await query;

    if (error) {
      return {
        orders: [],
        totalCount: 0,
        activeCount: 0,
        archivedCount: 0,
        page: 1,
        pageSize: options?.pageSize || 15,
        totalPages: 1,
        error: error.message || 'Failed to load orders.',
      };
    }

    if (data && data.length > 0) {
      const missingProdIds = new Set<string>();
      data.forEach((o: any) => {
        (o.order_items || []).forEach((it: any) => {
          if (it.product_id && !it.product_image) missingProdIds.add(it.product_id);
        });
      });
      if (missingProdIds.size > 0) {
        try {
          const { data: prods } = await supabase
            .from('products')
            .select('id, name, price, image_url, images')
            .in('id', Array.from(missingProdIds));
          if (prods) {
            const pMap = new Map(prods.map((p) => [p.id, p]));
            data.forEach((o: any) => {
              (o.order_items || []).forEach((it: any) => {
                if (it.product_id && !it.product) {
                  it.product = pMap.get(it.product_id);
                }
              });
            });
          }
        } catch {
          // Ignore enrichment error
        }
      }
    }

    const remoteOrders = (data || [])
      .map(normalizeOrderRecord)
      .filter((o) => (archivedOnly ? Boolean(o.is_archived_by_admin) : includeArchived || !o.is_archived_by_admin))
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

    return {
      orders: remoteOrders,
      totalCount: remoteOrders.length,
      activeCount: remoteOrders.filter((o) => !o.is_archived_by_admin).length,
      archivedCount: remoteOrders.filter((o) => Boolean(o.is_archived_by_admin)).length,
      page: 1,
      pageSize: Math.max(1, remoteOrders.length),
      totalPages: 1,
    };
  } catch (err: any) {
    return {
      orders: [],
      totalCount: 0,
      activeCount: 0,
      archivedCount: 0,
      page: 1,
      pageSize: options?.pageSize || 15,
      totalPages: 1,
      error: err?.message || 'Failed to load orders.',
    };
  }
}

/**
 * Fetch all orders for administrator with archive filtering (backward-compatible wrapper)
 */
export async function fetchAllAdminOrders(options?: { includeArchived?: boolean }): Promise<Order[]> {
  const result = await fetchAdminOrdersWithMeta(options);
  return result.orders;
}

/**
 * Permanently delete an unpaid Pending Confirmation order (Admin only).
 * Confirmed, processing, shipped, delivered, cancelled, or paid orders are strictly rejected by the server.
 */
export async function deleteAdminPendingOrder(
  orderId: string
): Promise<{ success: boolean; message?: string; code?: string }> {
  try {
    const headers = await getAuthHeaders({ Accept: 'application/json' });
    const res = await fetch(`/api/admin/orders/${encodeURIComponent(orderId)}`, {
      method: 'DELETE',
      headers,
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json?.success !== true) {
      return {
        success: false,
        code: json?.code,
        message: json?.error || 'Unable to permanently delete this order.',
      };
    }

    // Clean any cached copy in browser localStorage only after confirmed server deletion
    try {
      const localOrders: Order[] = JSON.parse(localStorage.getItem('shopcart_orders') || '[]');
      const filtered = localOrders.filter(
        (o) => o.id !== orderId && o.order_number !== orderId && o.order_number !== json.orderNumber
      );
      localStorage.setItem('shopcart_orders', JSON.stringify(filtered));
    } catch {
      // Ignore storage errors
    }

    return {
      success: true,
      message: json?.message || 'Pending order permanently deleted.',
    };
  } catch (err: any) {
    return {
      success: false,
      message: err?.message || 'Unable to permanently delete order right now.',
    };
  }
}

/**
 * Fetch all registered customer profiles for Admin Dashboard via server-side Admin API
 */
export async function fetchAdminCustomers(): Promise<{ customers: any[]; error?: string }> {
  try {
    const headers = await getAuthHeaders({ Accept: 'application/json' });
    const res = await fetch('/api/admin/customers', { headers });
    const contentType = res.headers.get('content-type') || '';
    if (contentType.toLowerCase().includes('application/json')) {
      const json = await res.json();
      if (res.ok && json?.success && Array.isArray(json.customers)) {
        return { customers: json.customers };
      }
      if (res.status === 401 || res.status === 403 || res.status >= 500) {
        return { customers: [], error: json?.error || `Unable to load customers (HTTP ${res.status}).` };
      }
    }
  } catch (err) {
    console.warn('Backend /api/admin/customers unreachable, falling back to authenticated query:', err);
  }

  if (isSupabaseConfigured()) {
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .order('created_at', { ascending: false });
      if (!error && data) {
        return { customers: data };
      }
      if (error) return { customers: [], error: error.message };
    } catch (e: any) {
      return { customers: [], error: e?.message || 'Failed to load customers.' };
    }
  }

  return { customers: [] };
}


/**
 * Helper to normalize order record from database
 */
function normalizeOrderRecord(row: any): Order {
  const normStatus = normalizeOrderStatus(row.status);
  const payRecord = (row.payment_records && row.payment_records[0]) || {};
  const shipAddr = row.shipping_address || {};

  // Normalize ordered items with images, IDs, quantities, and prices
  const rawItems = Array.isArray(row.order_items) ? row.order_items : [];
  const normalizedItems = rawItems.map((it: any) => {
    const prod = it.product || {};
    const img =
      it.product_image ||
      prod.image_url ||
      (Array.isArray(prod.images) && prod.images.length > 0 ? prod.images[0] : null) ||
      null;

    const unitPrice = Number(it.unit_price || prod.price || 0);
    const qty = Number(it.quantity || 1);
    const totalPrice = Number(it.total_price || (unitPrice * qty) || 0);

    return {
      id: it.id,
      order_id: it.order_id,
      product_id: it.product_id || prod.id,
      product_name: it.product_name || prod.name || 'Product',
      product_image: img,
      unit_price: unitPrice,
      quantity: qty,
      total_price: totalPrice,
      line_total: totalPrice,
      selected_color: it.selectedColor || it.selected_color || null,
      selected_size: it.selectedSize || it.selected_size || null,
      product: prod,
    };
  });

  // Strict payment status: never automatically mark pending as verified
  const rawPayStatus = row.payment_status || row.paymentStatus || payRecord.payment_status;
  const paymentStatus = rawPayStatus || 'pending_admin_verification';

  // Normalize full customer delivery address
  const cleanAddress = {
    fullName: row.customer_name || shipAddr.fullName || shipAddr.name || row.guest_email || 'Customer',
    phone: row.customer_phone || shipAddr.phone || shipAddr.mobile || '',
    email: row.customer_email || shipAddr.email || row.guest_email || '',
    flatHouseNumber: shipAddr.flatHouseNumber || '',
    buildingApartment: shipAddr.buildingApartment || '',
    houseBuilding: shipAddr.houseBuilding || [shipAddr.flatHouseNumber, shipAddr.buildingApartment].filter(Boolean).join(', ') || shipAddr.apartment || '',
    streetArea: shipAddr.streetArea || shipAddr.street || '',
    street: shipAddr.street || shipAddr.streetArea || '',
    apartment: shipAddr.buildingApartment || shipAddr.apartment || shipAddr.houseBuilding || '',
    city: shipAddr.city || '',
    district: shipAddr.district || '',
    state: shipAddr.state || '',
    postalCode: shipAddr.pinCode || shipAddr.postalCode || '',
    pinCode: shipAddr.pinCode || shipAddr.postalCode || '',
    country: shipAddr.country || 'India',
    landmark: shipAddr.landmark || '',
    deliveryInstructions: shipAddr.deliveryInstructions || shipAddr.instructions || row.customer_notes || '',
  };

  const initialMilestones = createInitialShipmentUpdates(
    new Date(row.created_at || Date.now()),
    paymentStatus === 'verified'
  );

  return {
    ...row,
    customer_name: cleanAddress.fullName,
    customer_email: cleanAddress.email || null,
    customer_phone: cleanAddress.phone || null,
    status: normStatus,
    cancellation_reason: row.cancellation_reason || null,
    cancelled_at: row.cancelled_at || null,
    cancelled_by: row.cancelled_by || null,
    admin_notes: row.admin_notes || null,
    status_history: Array.isArray(row.status_history)
      ? row.status_history
      : [
          {
            status: normStatus,
            changedAt: row.created_at || new Date().toISOString(),
            changedBy: 'System',
            note: 'Order placed',
          },
        ],
    is_archived_by_admin: Boolean(row.is_archived_by_admin),
    is_hidden_by_customer: Boolean(row.is_hidden_by_customer),
    subtotal: Number(row.subtotal || (Number(row.total_amount || 0) - Number(row.shipping_fee || 0))),
    shipping_fee: Number(row.shipping_fee || 0),
    discount_amount: Number(row.discount_amount || 0),
    tax_amount: Number(row.tax_amount || 0),
    total_amount: Number(row.total_amount || 0),
    order_items: normalizedItems,
    paymentMethod: row.payment_method || row.paymentMethod || payRecord.payment_method || 'upi',
    paymentStatus,
    transactionReference: row.transaction_reference || row.transactionReference || payRecord.transaction_reference || null,
    screenshot_url: row.screenshot_url || payRecord.screenshot_url || null,
    ai_analysis: row.ai_analysis || payRecord.ai_analysis || null,
    ai_confidence_score: row.ai_confidence_score ?? payRecord.ai_confidence_score ?? null,
    ai_recommendation: row.ai_recommendation || payRecord.ai_recommendation || null,
    suspicious_indicators: row.suspicious_indicators || payRecord.suspicious_indicators || [],
    verified_at: row.verified_at || payRecord.verified_at || null,
    verified_by: row.verified_by || payRecord.verified_by || null,
    rejection_reason: row.rejection_reason || payRecord.rejection_reason || null,
    shipping_address: cleanAddress,
    shipment_updates: Array.isArray(row.shipment_updates) && row.shipment_updates.length > 0
      ? row.shipment_updates
      : initialMilestones,
  };
}

/**
 * Admin: Update order status to any of the 8 canonical statuses
 * Automatically appends status history and shipment update milestone
 */
export async function updateOrderStatus(
  orderId: string,
  newStatus: OrderStatus,
  options?: {
    customTitle?: string;
    customDescription?: string;
    location?: string;
    adminNotes?: string;
    cancellationReason?: string;
    cancelledBy?: 'admin' | 'customer';
  }
): Promise<{ success: boolean; message: string; updatedOrder?: Order }> {
  const meta = getStatusMeta(newStatus);
  const now = new Date();
  const timestamp = now.toISOString();

  const newUpdate: ShipmentUpdate = {
    id: `evt-${Date.now()}`,
    status: newStatus,
    title: options?.customTitle || (newStatus === 'cancelled' ? 'Order Cancelled' : meta.label),
    description: options?.cancellationReason || options?.customDescription || meta.description,
    location: options?.location || 'Shop Cart Fulfillment Network',
    timestamp,
  };

  const newHistoryItem = {
    status: newStatus,
    changedAt: timestamp,
    changedBy: options?.cancelledBy === 'customer' ? 'Customer' : 'Administrator',
    note: options?.cancellationReason || options?.adminNotes || options?.customDescription || undefined,
  };

  const isConnected = isSupabaseConfigured() && orderId && !orderId.startsWith('local-');

  // 1. Server-mediated Admin API Update (uses service_role on backend)
  let serverOk = false;
  let serverErrorMessage = '';
  try {
    const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
    const res = await fetch(`/api/admin/orders/${orderId}/status`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({
        status: newStatus,
        note: options?.customDescription || options?.cancellationReason,
        location: options?.location,
        cancellationReason: options?.cancellationReason,
        adminNotes: options?.adminNotes,
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (res.ok) {
      serverOk = true;
    } else {
      serverErrorMessage = json?.error || `Server returned HTTP ${res.status}`;
    }
  } catch (err: any) {
    serverErrorMessage = err?.message || 'Network error updating order status';
  }

  if (isConnected && !serverOk) {
    return {
      success: false,
      message: serverErrorMessage || 'Failed to update order status on server',
    };
  }

  // 2. Local Storage Mirror
  try {
    const local: Order[] = JSON.parse(localStorage.getItem('shopcart_orders') || '[]');
    let updatedOrder: Order | undefined;

    const nextOrders = local.map((ord) => {
      if (ord.id === orderId || ord.order_number === orderId) {
        const updates = [newUpdate, ...(ord.shipment_updates || [])];
        const history = [newHistoryItem, ...(ord.status_history || [])];
        updatedOrder = {
          ...ord,
          status: newStatus,
          shipment_updates: updates,
          status_history: history,
          cancellation_reason: options?.cancellationReason || (newStatus === 'cancelled' ? ord.cancellation_reason || 'Cancelled' : null),
          cancelled_at: newStatus === 'cancelled' ? timestamp : ord.cancelled_at,
          cancelled_by: options?.cancelledBy || (newStatus === 'cancelled' ? 'admin' : ord.cancelled_by),
          admin_notes: options?.adminNotes !== undefined ? options.adminNotes : ord.admin_notes,
          updated_at: timestamp,
        };
        return updatedOrder;
      }
      return ord;
    });

    localStorage.setItem('shopcart_orders', JSON.stringify(nextOrders));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('shopcart-orders-updated', { detail: { orderId, status: newStatus } }));
    }
  } catch {
    // Non-fatal
  }

  return {
    success: true,
    message: isConnected ? `Status updated to ${meta.label} in database` : `Status updated to ${meta.label}`,
  };
}

/**
 * Admin: Cancel an order with a mandatory cancellation reason
 */
export async function cancelOrderByAdmin(
  orderId: string,
  cancellationReason: string,
  adminNotes?: string
): Promise<{ success: boolean; message: string }> {
  if (!cancellationReason || !cancellationReason.trim()) {
    return { success: false, message: 'A cancellation reason is required.' };
  }

  return updateOrderStatus(orderId, 'cancelled', {
    cancellationReason: cancellationReason.trim(),
    adminNotes: adminNotes?.trim(),
    cancelledBy: 'admin',
    customTitle: 'Order Cancelled by Administrator',
    customDescription: cancellationReason.trim(),
  });
}

/**
 * Admin: Archive or unarchive a cancelled order (soft-delete / archive)
 * Keeps financial records and order history completely intact.
 */
export async function archiveAdminOrder(
  orderId: string,
  archive = true
): Promise<{ success: boolean; message: string }> {
  const timestamp = new Date().toISOString();
  const isConnected = isSupabaseConfigured() && orderId && !orderId.startsWith('local-');

  // 1. Server-mediated Admin API Update
  let serverOk = false;
  let serverError = '';
  try {
    const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
    const res = await fetch(`/api/admin/orders/${orderId}/archive`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ archive }),
    });
    const json = await res.json().catch(() => ({}));
    if (res.ok) {
      serverOk = true;
    } else {
      serverError = json?.error || `Server returned HTTP ${res.status}`;
    }
  } catch (err: any) {
    serverError = err?.message || 'Network error updating archive status';
  }

  if (isConnected && !serverOk) {
    return {
      success: false,
      message: serverError || 'Failed to update order archive state on server.',
    };
  }

  // 2. Update local storage mirror
  try {
    const local: Order[] = JSON.parse(localStorage.getItem('shopcart_orders') || '[]');
    const nextOrders = local.map((ord) => {
      if (ord.id === orderId || ord.order_number === orderId) {
        return {
          ...ord,
          is_archived_by_admin: Boolean(archive),
          updated_at: timestamp,
        };
      }
      return ord;
    });
    localStorage.setItem('shopcart_orders', JSON.stringify(nextOrders));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('shopcart-orders-updated', { detail: { orderId, isArchived: archive } }));
    }
  } catch {
    // Non-fatal
  }

  return {
    success: true,
    message: archive
      ? 'Order archived successfully. It will no longer appear in the active orders list.'
      : 'Order restored to active list.',
  };
}

/**
 * Customer: Request cancellation for an eligible order (server-mediated)
 */
export async function requestCustomerCancellation(
  orderId: string,
  reasonOrUserId: string,
  maybeReason?: string
): Promise<{ success: boolean; message: string }> {
  const cancellationReason = maybeReason ? maybeReason : reasonOrUserId;
  const userId = maybeReason ? reasonOrUserId : '';

  if (!cancellationReason || !cancellationReason.trim()) {
    return { success: false, message: 'Please provide a cancellation reason.' };
  }

  try {
    const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
    const res = await fetch(`/api/orders/${orderId}/cancel`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ cancellationReason: cancellationReason.trim(), userId }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        success: false,
        message: data?.error || 'Unable to cancel order. Please sign in and try again.',
      };
    }

    const timestamp = new Date().toISOString();
    try {
      const local: Order[] = JSON.parse(localStorage.getItem('shopcart_orders') || '[]');
      const nextOrders = local.map((ord) =>
        ord.id === orderId || ord.order_number === orderId
          ? {
              ...ord,
              status: 'cancelled' as OrderStatus,
              cancellation_reason: cancellationReason.trim(),
              cancelled_at: timestamp,
              cancelled_by: 'customer' as const,
              updated_at: timestamp,
            }
          : ord
      );
      localStorage.setItem('shopcart_orders', JSON.stringify(nextOrders));
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('shopcart-orders-updated', { detail: { orderId, status: 'cancelled' } }));
      }
    } catch {
      // Non-fatal
    }

    return { success: true, message: data.message || 'Order cancelled successfully.' };
  } catch (err: any) {
    return {
      success: false,
      message: err?.message || 'Network error requesting order cancellation.',
    };
  }
}

/**
 * Customer: Hide a cancelled/refunded order from their order history (server-mediated)
 */
export async function hideCustomerOrder(
  orderId: string,
  userId?: string
): Promise<{ success: boolean; message: string }> {
  try {
    const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
    const res = await fetch(`/api/orders/${orderId}/hide`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ userId }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        success: false,
        message: data?.error || 'Unable to hide order from history. Please sign in and try again.',
      };
    }

    const timestamp = new Date().toISOString();
    try {
      const local: Order[] = JSON.parse(localStorage.getItem('shopcart_orders') || '[]');
      const nextOrders = local.map((ord) =>
        ord.id === orderId || ord.order_number === orderId
          ? { ...ord, is_hidden_by_customer: true, updated_at: timestamp }
          : ord
      );
      localStorage.setItem('shopcart_orders', JSON.stringify(nextOrders));
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('shopcart-orders-updated', { detail: { orderId, hidden: true } }));
      }
    } catch {
      // Non-fatal
    }

    return { success: true, message: data.message || 'Order hidden from your order history.' };
  } catch (err: any) {
    return {
      success: false,
      message: err?.message || 'Network error updating order visibility.',
    };
  }
}


/**
 * Admin: Update tracking number, carrier, and estimated delivery date
 */
export async function updateOrderTracking(
  orderId: string,
  params: {
    trackingNumber: string;
    carrier: string;
    estimatedDeliveryDate?: string | null;
  }
): Promise<{ success: boolean; message: string }> {
  const isConnected = isSupabaseConfigured() && orderId && !orderId.startsWith('local-');

  if (isConnected) {
    try {
      const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch(`/api/admin/orders/${orderId}/shipping`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({
          trackingNumber: params.trackingNumber.trim(),
          carrier: params.carrier.trim(),
          estimatedDeliveryDate: params.estimatedDeliveryDate || null,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { success: false, message: json?.error || `Failed to update tracking (HTTP ${res.status})` };
      }
    } catch (err: any) {
      return { success: false, message: err?.message || 'Network error updating tracking' };
    }
  }

  try {
    const local: Order[] = JSON.parse(localStorage.getItem('shopcart_orders') || '[]');
    const updated = local.map((o) => {
      if (o.id === orderId || o.order_number === orderId) {
        return {
          ...o,
          tracking_number: params.trackingNumber.trim(),
          carrier: params.carrier.trim(),
          estimated_delivery_date: params.estimatedDeliveryDate || o.estimated_delivery_date,
          updated_at: new Date().toISOString(),
        };
      }
      return o;
    });
    localStorage.setItem('shopcart_orders', JSON.stringify(updated));
    return {
      success: true,
      message: isConnected ? 'Tracking and delivery estimate saved in Supabase.' : 'Tracking information saved locally.',
    };
  } catch (err: any) {
    return { success: false, message: err.message || 'Failed to update tracking' };
  }
}

/**
 * Admin: Add an explicit shipment update timeline event
 */
export async function addShipmentUpdate(
  orderId: string,
  update: {
    status: OrderStatus;
    title: string;
    location?: string;
    description?: string;
    timestamp?: string;
  }
): Promise<{ success: boolean; message: string; update?: ShipmentUpdate }> {
  let newEvt: ShipmentUpdate = {
    id: `evt-${Date.now()}`,
    status: update.status,
    title: update.title.trim(),
    location: update.location?.trim() || 'In Transit',
    description: update.description?.trim() || '',
    timestamp: update.timestamp || new Date().toISOString(),
  };

  const isConnected = isSupabaseConfigured() && orderId && !orderId.startsWith('local-');

  if (isConnected) {
    try {
      const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch(`/api/admin/orders/${orderId}/shipment-updates`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          status: update.status,
          title: newEvt.title,
          location: newEvt.location,
          description: newEvt.description,
          timestamp: newEvt.timestamp,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { success: false, message: json?.error || `Failed to publish shipment update (HTTP ${res.status})` };
      }
      if (json.update) {
        newEvt = json.update;
      }
    } catch (err: any) {
      return { success: false, message: err?.message || 'Network error publishing shipment update' };
    }
  }

  try {
    const local: Order[] = JSON.parse(localStorage.getItem('shopcart_orders') || '[]');
    const updated = local.map((o) => {
      if (o.id === orderId || o.order_number === orderId) {
        const updates = [...(o.shipment_updates || []), newEvt];
        return {
          ...o,
          status: update.status,
          shipment_updates: updates,
          updated_at: new Date().toISOString(),
        };
      }
      return o;
    });
    localStorage.setItem('shopcart_orders', JSON.stringify(updated));
    return {
      success: true,
      message: isConnected ? 'Shipment update published to Supabase!' : 'Shipment update posted.',
      update: newEvt,
    };
  } catch (err: any) {
    return { success: false, message: err.message || 'Failed to post update' };
  }
}

export interface TrackOrderResult {
  found: boolean;
  order?: Order;
  isFullDetails?: boolean;
  source?: 'api' | 'supabase' | 'local';
  errorMessage?: string;
}

const ORDER_LOOKUP_ID_PATTERN = /^[A-Za-z0-9_-]{3,64}$/;
const ORDER_UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function sanitizeOrderLookupId(rawOrderId: string): string {
  return String(rawOrderId || '')
    .trim()
    .replace(/^#/, '')
    .trim();
}

export function isValidOrderLookupId(cleanOrderId: string): boolean {
  return ORDER_LOOKUP_ID_PATTERN.test(cleanOrderId);
}

/**
 * Looks up a single order by order number (e.g. SC-2026-1001), order UUID,
 * or tracking number via the backend API and Supabase (with RLS fallback for
 * signed-in owners and local cache fallback when offline).
 */
export async function trackOrderById(
  rawOrderId: string,
  userId?: string | null
): Promise<TrackOrderResult> {
  const cleanId = sanitizeOrderLookupId(rawOrderId);

  if (!cleanId) {
    return {
      found: false,
      errorMessage: 'Please enter an order ID or tracking number.',
    };
  }

  if (!isValidOrderLookupId(cleanId)) {
    return {
      found: false,
      errorMessage:
        'Order IDs must be 3–64 characters and contain only letters, numbers, hyphens, or underscores.',
    };
  }

  const upperCleanId = cleanId.toUpperCase();
  const lowerCleanId = cleanId.toLowerCase();

  // 1. Primary path: Server-authoritative API (/api/orders/:orderNumber)
  try {
    const headers = await getAuthHeaders({ Accept: 'application/json' });
    const res = await fetch(`/api/orders/${encodeURIComponent(cleanId)}`, {
      headers,
    });
    const contentType = res.headers.get('content-type') || '';

    if (contentType.toLowerCase().includes('application/json')) {
      const json = await res.json();
      if (res.ok && json?.success && json.order) {
        const normalized = normalizeOrderRecord(json.order);
        const inferredFullDetails =
          typeof json.isFullDetails === 'boolean'
            ? json.isFullDetails
            : Boolean(
                json.order.total_amount !== undefined ||
                  (Array.isArray(json.order.order_items) && json.order.order_items.length > 0)
              );
        return {
          found: true,
          order: normalized,
          isFullDetails: inferredFullDetails,
          source: 'api',
        };
      }

      if (res.status === 400) {
        return {
          found: false,
          errorMessage: json?.error || 'Please enter a valid order ID.',
        };
      }
    }
  } catch (apiErr) {
    console.warn('[OrderTracking] /api/orders lookup failed, trying Supabase fallback:', apiErr);
  }

  // 2. Direct Supabase lookup (succeeds under RLS for authenticated order owner/admin)
  if (isSupabaseConfigured()) {
    try {
      const queryByField = async (
        column: 'id' | 'order_number' | 'tracking_number',
        value: string
      ) => {
        const { data, error } = await supabase
          .from('orders')
          .select('*, order_items(*), payment_records(*)')
          .eq(column, value)
          .maybeSingle();
        return !error && data ? data : null;
      };

      let foundRow: any = null;
      if (ORDER_UUID_PATTERN.test(cleanId)) {
        foundRow = await queryByField('id', lowerCleanId);
      }
      if (!foundRow) {
        foundRow = await queryByField('order_number', cleanId);
      }
      if (!foundRow && upperCleanId !== cleanId) {
        foundRow = await queryByField('order_number', upperCleanId);
      }
      if (!foundRow) {
        foundRow = await queryByField('tracking_number', cleanId);
      }
      if (!foundRow && upperCleanId !== cleanId) {
        foundRow = await queryByField('tracking_number', upperCleanId);
      }

      if (foundRow) {
        return {
          found: true,
          order: normalizeOrderRecord(foundRow),
          isFullDetails: true,
          source: 'supabase',
        };
      }
    } catch (supaErr) {
      console.warn('[OrderTracking] Direct Supabase lookup failed:', supaErr);
    }
  }

  // 3. Offline / local cache fallback scoped to current user (or guest session)
  const cachedOrders = readLocalOrdersCache(userId, { includeHidden: true });
  const localMatch = cachedOrders.find(
    (ord) =>
      String(ord.order_number || '').toLowerCase() === lowerCleanId ||
      String(ord.id || '').toLowerCase() === lowerCleanId ||
      String(ord.tracking_number || '').toLowerCase() === lowerCleanId
  );

  if (localMatch) {
    return {
      found: true,
      order: localMatch,
      isFullDetails: true,
      source: 'local',
    };
  }

  return {
    found: false,
    errorMessage:
      'We could not find an order with that ID. Double-check your order number (for example, SC-2026-1001) or tracking number and try again.',
  };
}

