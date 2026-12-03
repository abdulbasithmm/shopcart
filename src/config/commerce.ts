/**
 * Shopcart Commerce Architecture Configuration
 *
 * Current phase: Direct WhatsApp Ordering without an order backend.
 * Flipping ENABLE_ORDER_BACKEND / ENABLE_ORDER_TRACKING later allows plugging in
 * an online payment gateway and backend order persistence without rebuilding the storefront.
 */

export type CommerceMode = 'direct_whatsapp' | 'backend_orders';

export const COMMERCE_MODE: CommerceMode = 'direct_whatsapp';

/** Controls whether customer checkout calls backend order creation / Supabase order RPCs. */
export const ENABLE_ORDER_BACKEND = false;

/** Controls whether database-backed customer order history and order tracking UI are shown. */
export const ENABLE_ORDER_TRACKING = false;

/** Controls whether database-backed Admin Orders / Payments / Sales Analytics views are active. */
export const ENABLE_ADMIN_ORDER_MANAGEMENT = false;
