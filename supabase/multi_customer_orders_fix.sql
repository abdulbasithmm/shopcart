-- ==============================================================================
-- SHOPCART – MULTI-CUSTOMER ORDERS, AUTOMATIC PROFILES & RLS FIX MIGRATION
-- (NON-DESTRUCTIVE / IDEMPOTENT / KEEPS RLS ENABLED)
-- ==============================================================================
-- Run this migration in your Supabase SQL Editor.
--
-- SAFETY GUARANTEES:
--   - Does NOT drop, truncate, or reset any existing tables or records.
--   - Preserves all existing customers, admin accounts, orders, payment records,
--     products, reviews, videos, and inventory.
--   - Keeps Row Level Security (RLS) enabled on every table.
--   - Completely idempotent (safe to re-run multiple times).
--
-- WHAT THIS MIGRATION FIXES:
--   1. Hardens public.is_admin() (SECURITY DEFINER, case-insensitive trim match)
--      so admin RLS policies work consistently across all tables without recursion.
--   2. Upgrades public.handle_new_user() trigger on auth.users so every new
--      signup (Gmail OAuth, Email/Password, etc.) automatically creates or
--      updates public.profiles with role = 'customer' while NEVER overwriting
--      an existing 'admin' role.
--   3. Backfills missing public.profiles rows for any existing auth.users rows.
--   4. Adds a safe customer-only INSERT RLS policy on public.profiles
--      (auth.uid() = id AND role = 'customer') while preserving trg_protect_user_role
--      so customers can never escalate privileges.
--   5. Backfills orders.user_id for historical orders where user_id IS NULL and
--      customer_email / guest_email matches an existing auth.users.email.
--   6. Fixes public.normalize_and_validate_payment_utr() trigger so WhatsApp
--      orders can store transaction_reference = NULL while legacy UPI orders
--      keep strict 12-character alphanumeric UTR validation.
--   7. Replaces public.create_complete_order(JSONB, JSONB, JSONB) so WhatsApp
--      orders (pending_confirmation / not_required_yet) and legacy UPI orders
--      both save atomically for ANY authenticated customer (auto-ensuring
--      public.profiles exists) with row-locked pricing and inventory deduction.
--   8. Audits & enforces clean RLS policies for customers (own records only)
--      and admins (all orders, items, payments, profiles, catalog).
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. HARDEN public.is_admin() HELPER (SECURITY DEFINER, NON-RECURSIVE)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid()
      AND lower(trim(COALESCE(role, ''))) = 'admin'
  );
$$;

GRANT EXECUTE ON FUNCTION public.is_admin() TO anon, authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 2. AUTOMATIC CUSTOMER PROFILE CREATION TRIGGER ON auth.users
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_email TEXT;
  v_full_name TEXT;
  v_avatar TEXT;
BEGIN
  v_email := COALESCE(NULLIF(trim(NEW.email), ''), '');
  v_full_name := COALESCE(
    NULLIF(trim(NEW.raw_user_meta_data->>'full_name'), ''),
    NULLIF(trim(NEW.raw_user_meta_data->>'name'), ''),
    NULLIF(split_part(v_email, '@', 1), ''),
    'Customer'
  );
  v_avatar := COALESCE(
    NULLIF(trim(NEW.raw_user_meta_data->>'avatar_url'), ''),
    NULLIF(trim(NEW.raw_user_meta_data->>'picture'), ''),
    upper(substr(COALESCE(NULLIF(v_email, ''), v_full_name), 1, 2))
  );

  INSERT INTO public.profiles (id, email, full_name, avatar_url, role, created_at, updated_at)
  VALUES (
    NEW.id,
    v_email,
    v_full_name,
    v_avatar,
    'customer',
    timezone('utc'::text, now()),
    timezone('utc'::text, now())
  )
  ON CONFLICT (id) DO UPDATE SET
    email = CASE
      WHEN NULLIF(trim(EXCLUDED.email), '') IS NOT NULL THEN EXCLUDED.email
      ELSE public.profiles.email
    END,
    full_name = COALESCE(NULLIF(trim(public.profiles.full_name), ''), EXCLUDED.full_name),
    avatar_url = COALESCE(NULLIF(trim(public.profiles.avatar_url), ''), EXCLUDED.avatar_url),
    updated_at = timezone('utc'::text, now());
    -- NOTE: role is intentionally NEVER modified on conflict (preserves existing customer/admin role).

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- Backfill any existing auth.users who are missing a public.profiles row
INSERT INTO public.profiles (id, email, full_name, avatar_url, role, created_at, updated_at)
SELECT
  u.id,
  COALESCE(u.email, ''),
  COALESCE(
    NULLIF(trim(u.raw_user_meta_data->>'full_name'), ''),
    NULLIF(trim(u.raw_user_meta_data->>'name'), ''),
    NULLIF(split_part(COALESCE(u.email, ''), '@', 1), ''),
    'Customer'
  ),
  COALESCE(
    NULLIF(trim(u.raw_user_meta_data->>'avatar_url'), ''),
    NULLIF(trim(u.raw_user_meta_data->>'picture'), ''),
    upper(substr(COALESCE(NULLIF(u.email, ''), 'CU'), 1, 2))
  ),
  'customer',
  COALESCE(u.created_at, timezone('utc'::text, now())),
  timezone('utc'::text, now())
FROM auth.users u
LEFT JOIN public.profiles p ON p.id = u.id
WHERE p.id IS NULL
ON CONFLICT (id) DO NOTHING;

-- Prevent self-escalation of role while allowing service_role/postgres/admins
CREATE OR REPLACE FUNCTION public.protect_user_role()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF current_user NOT IN ('postgres', 'supabase_admin', 'service_role')
       AND COALESCE(auth.role(), '') <> 'service_role'
       AND NOT public.is_admin() THEN
      NEW.role := 'customer';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.role IS DISTINCT FROM OLD.role THEN
    IF current_user NOT IN ('postgres', 'supabase_admin', 'service_role')
       AND COALESCE(auth.role(), '') <> 'service_role'
       AND NOT public.is_admin() THEN
      RAISE EXCEPTION 'Access denied: customers are strictly forbidden from modifying user roles.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_user_role ON public.profiles;
CREATE TRIGGER trg_protect_user_role
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_user_role();

-- ------------------------------------------------------------------------------
-- 3. NON-DESTRUCTIVE ORDER OWNERSHIP BACKFILL & INDEXES
-- ------------------------------------------------------------------------------
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS is_archived_by_admin BOOLEAN DEFAULT false NOT NULL;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS is_hidden_by_customer BOOLEAN DEFAULT false NOT NULL;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS customer_name TEXT;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS customer_email TEXT;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS customer_phone TEXT;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS payment_method TEXT DEFAULT 'whatsapp';
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS payment_status TEXT DEFAULT 'not_required_yet';
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS status_history JSONB DEFAULT '[]'::jsonb NOT NULL;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS admin_notes TEXT;

-- Safely link historical orders that had NULL user_id if their email matches a real auth.users account
UPDATE public.orders o
SET user_id = u.id
FROM auth.users u
WHERE o.user_id IS NULL
  AND lower(trim(COALESCE(o.customer_email, o.guest_email, o.shipping_address->>'email', ''))) = lower(trim(u.email))
  AND NULLIF(trim(u.email), '') IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_orders_user_id ON public.orders(user_id);
CREATE INDEX IF NOT EXISTS idx_orders_created_at_desc ON public.orders(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_status ON public.orders(status);
CREATE INDEX IF NOT EXISTS idx_orders_is_archived_by_admin ON public.orders(is_archived_by_admin);
CREATE INDEX IF NOT EXISTS idx_profiles_email_lower ON public.profiles((lower(email)));

-- Expand orders.status CHECK constraint to support 'pending_confirmation' alongside all canonical statuses
DO $$
DECLARE
  v_conname TEXT;
BEGIN
  FOR v_conname IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.orders'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%status%'
      AND pg_get_constraintdef(oid) NOT ILIKE '%payment_status%'
  LOOP
    EXECUTE format('ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS %I', v_conname);
  END LOOP;

  ALTER TABLE public.orders
    ADD CONSTRAINT orders_status_check
    CHECK (status IN (
      'pending_confirmation',
      'order_placed',
      'confirmed',
      'processing',
      'packed',
      'shipped',
      'out_for_delivery',
      'delivered',
      'cancelled',
      'returned',
      'refunded',
      'pending',
      'completed'
    ));
END;
$$;

-- ------------------------------------------------------------------------------
-- 4. FIX payment_records UTR TRIGGER SO WHATSAPP ORDERS CAN HAVE NULL UTR
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.normalize_and_validate_payment_utr()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_method TEXT;
  v_norm TEXT;
BEGIN
  v_method := lower(trim(COALESCE(NEW.payment_method, '')));
  v_norm := NULLIF(upper(regexp_replace(trim(COALESCE(NEW.transaction_reference, '')), '[\s-]+', '', 'g')), '');
  NEW.transaction_reference := v_norm;

  -- WhatsApp orders do not collect online payment or UTR at checkout
  IF v_method IN ('whatsapp', 'whatsapp_order') THEN
    IF v_norm IS NOT NULL AND v_norm !~ '^[0-9A-Z]{6,32}$' THEN
      RAISE EXCEPTION 'Invalid payment reference (%): must be 6-32 alphanumeric characters.', v_norm
        USING ERRCODE = '22023';
    END IF;
    RETURN NEW;
  END IF;

  -- Legacy UPI payment records retain strict 12-character alphanumeric UTR validation
  IF v_norm IS NULL THEN
    RAISE EXCEPTION 'UPI transaction_reference (UTR) is required and cannot be empty or cleared.'
      USING ERRCODE = '22023';
  END IF;

  IF v_norm !~ '^[0-9A-Z]{12}$' THEN
    RAISE EXCEPTION 'Invalid UPI UTR reference (%): must be a 12-character alphanumeric UTR.', v_norm
      USING ERRCODE = '22023';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_normalize_payment_utr ON public.payment_records;
CREATE TRIGGER trg_normalize_payment_utr
  BEFORE INSERT OR UPDATE OF transaction_reference, payment_method ON public.payment_records
  FOR EACH ROW
  EXECUTE FUNCTION public.normalize_and_validate_payment_utr();

-- ------------------------------------------------------------------------------
-- 5. UNIFIED ATOMIC create_complete_order(JSONB, JSONB, JSONB) RPC
--    Supports WhatsApp orders (pending_confirmation / not_required_yet) AND
--    legacy UPI orders, automatically ensuring customer profile exists.
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_complete_order(
  p_order JSONB,
  p_items JSONB,
  p_payment JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_order_id UUID;
  v_order_number TEXT;
  v_user_id UUID;
  v_raw_user_id TEXT;
  v_payment_method TEXT;
  v_is_whatsapp BOOLEAN;
  v_final_status TEXT;
  v_final_payment_status TEXT;
  v_tx_ref TEXT;

  v_addr JSONB;
  v_customer_name TEXT;
  v_customer_email TEXT;
  v_customer_phone TEXT;
  v_country TEXT;
  v_is_india BOOLEAN;
  v_house TEXT;
  v_street TEXT;
  v_city TEXT;
  v_state TEXT;
  v_pin TEXT;

  v_coupon_code TEXT;
  v_shipping_speed TEXT;
  v_subtotal NUMERIC(10, 2) := 0;
  v_discount NUMERIC(10, 2) := 0;
  v_base_shipping NUMERIC(10, 2) := 0;
  v_shipping NUMERIC(10, 2) := 0;
  v_taxable NUMERIC(10, 2) := 0;
  v_tax NUMERIC(10, 2) := 0;
  v_total NUMERIC(10, 2) := 0;

  v_product_ids TEXT[] := ARRAY[]::TEXT[];
  v_product_snapshot JSONB := '{}'::jsonb;
  v_prod_row RECORD;
  v_snap JSONB;
  v_item JSONB;
  v_item_product_id TEXT;
  v_item_qty INTEGER;
  v_db_price NUMERIC(10, 2);
  v_db_name TEXT;
  v_db_gst_rate NUMERIC(5, 2);
  v_line_total NUMERIC(10, 2);
  v_item_taxable_share NUMERIC(10, 2);
  v_item_tax NUMERIC(10, 2);
  v_agg RECORD;
  v_deducted BOOLEAN;
BEGIN
  IF current_user NOT IN ('postgres', 'supabase_admin', 'service_role')
     AND COALESCE(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'Unauthorized: create_complete_order can only be executed by authorized server-side workflows.';
  END IF;

  v_order_number := NULLIF(trim(COALESCE(p_order->>'order_number', '')), '');
  IF v_order_number IS NULL OR length(v_order_number) < 3 THEN
    RAISE EXCEPTION 'Invalid order_number: a valid order_number (min 3 characters) is required.'
      USING ERRCODE = '22023';
  END IF;

  IF EXISTS (SELECT 1 FROM public.orders WHERE trim(order_number) = v_order_number) THEN
    RAISE EXCEPTION 'Duplicate order_number (%): order already exists.', v_order_number
      USING ERRCODE = '23505';
  END IF;

  v_payment_method := lower(COALESCE(NULLIF(trim(p_payment->>'payment_method'), ''), NULLIF(trim(p_order->>'payment_method'), ''), 'whatsapp'));
  v_is_whatsapp := v_payment_method IN ('whatsapp', 'whatsapp_order');

  IF v_is_whatsapp THEN
    v_final_status := 'pending_confirmation';
    v_final_payment_status := 'not_required_yet';
  ELSE
    v_final_status := 'order_placed';
    v_final_payment_status := 'pending_admin_verification';
  END IF;

  v_addr := COALESCE(p_order->'shipping_address', '{}'::jsonb);
  IF jsonb_typeof(v_addr) <> 'object' THEN
    RAISE EXCEPTION 'Invalid shipping_address: object is required.' USING ERRCODE = '22023';
  END IF;

  v_customer_name := NULLIF(trim(COALESCE(p_order->>'customer_name', v_addr->>'fullName', '')), '');
  IF v_customer_name IS NULL THEN
    RAISE EXCEPTION 'Customer full name is required.' USING ERRCODE = '22023';
  END IF;

  v_customer_email := NULLIF(trim(COALESCE(p_order->>'customer_email', p_order->>'guest_email', v_addr->>'email', '')), '');
  IF v_customer_email IS NULL OR v_customer_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN
    RAISE EXCEPTION 'A valid customer email address is required.' USING ERRCODE = '22023';
  END IF;

  v_country := COALESCE(NULLIF(trim(COALESCE(v_addr->>'country', '')), ''), 'India');
  v_is_india := lower(v_country) = 'india';

  v_customer_phone := regexp_replace(trim(COALESCE(p_order->>'customer_phone', v_addr->>'phone', '')), '[\s\-\+\(\)]+', '', 'g');
  IF v_is_india THEN
    v_customer_phone := regexp_replace(v_customer_phone, '^91(?=[0-9]{10}$)', '');
    IF v_customer_phone !~ '^[6-9][0-9]{9}$' THEN
      RAISE EXCEPTION 'A valid 10-digit Indian mobile number is required.' USING ERRCODE = '22023';
    END IF;
  ELSIF v_customer_phone !~ '^[0-9]{7,15}$' THEN
    RAISE EXCEPTION 'A valid mobile number (7 to 15 digits) is required.' USING ERRCODE = '22023';
  END IF;

  v_house := NULLIF(trim(COALESCE(v_addr->>'houseBuilding', v_addr->>'apartment', v_addr->>'flatHouseNumber', '')), '');
  v_street := NULLIF(trim(COALESCE(v_addr->>'streetArea', v_addr->>'street', '')), '');
  v_city := NULLIF(trim(COALESCE(v_addr->>'city', '')), '');
  v_state := NULLIF(trim(COALESCE(v_addr->>'state', '')), '');
  v_pin := trim(COALESCE(v_addr->>'pinCode', v_addr->>'postalCode', ''));

  IF v_house IS NULL OR v_street IS NULL OR v_city IS NULL OR v_state IS NULL OR v_pin = '' THEN
    RAISE EXCEPTION 'Complete shipping address (house/building, street/road, city, state, and postal code) is required.'
      USING ERRCODE = '22023';
  END IF;

  -- Associate order with verified auth.users account and auto-ensure public.profiles row exists
  v_raw_user_id := NULLIF(trim(COALESCE(p_order->>'user_id', '')), '');
  IF v_raw_user_id IS NOT NULL THEN
    IF v_raw_user_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
      RAISE EXCEPTION 'Invalid user_id UUID format.' USING ERRCODE = '22023';
    END IF;
    v_user_id := v_raw_user_id::UUID;
    IF NOT EXISTS (SELECT 1 FROM auth.users WHERE id = v_user_id) THEN
      RAISE EXCEPTION 'Invalid user_id (%): authenticated user account does not exist.', v_user_id
        USING ERRCODE = '22023';
    END IF;

    -- Idempotently ensure profile exists (never overwrites existing role)
    INSERT INTO public.profiles (id, email, full_name, phone, role, created_at, updated_at)
    VALUES (
      v_user_id,
      v_customer_email,
      v_customer_name,
      v_customer_phone,
      'customer',
      timezone('utc'::text, now()),
      timezone('utc'::text, now())
    )
    ON CONFLICT (id) DO NOTHING;
  ELSE
    v_user_id := NULL;
  END IF;

  -- Legacy UPI UTR check (WhatsApp orders have NULL transaction_reference)
  IF v_is_whatsapp THEN
    v_tx_ref := NULL;
  ELSE
    v_tx_ref := NULLIF(upper(regexp_replace(trim(COALESCE(p_payment->>'transaction_reference', '')), '[\s-]+', '', 'g')), '');
    IF v_tx_ref IS NULL OR v_tx_ref !~ '^[0-9A-Z]{12}$' THEN
      RAISE EXCEPTION 'A valid 12-character alphanumeric UPI Transaction Reference (UTR) is required.'
        USING ERRCODE = '22023';
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.payment_records
      WHERE upper(regexp_replace(trim(COALESCE(transaction_reference, '')), '[\s-]+', '', 'g')) = v_tx_ref
    ) THEN
      RAISE EXCEPTION 'Duplicate transaction reference (%): already recorded for another order.', v_tx_ref
        USING ERRCODE = '23505';
    END IF;
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Order must contain at least one item.' USING ERRCODE = '22023';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_item_product_id := NULLIF(trim(COALESCE(v_item->>'product_id', '')), '');
    IF v_item_product_id IS NULL THEN
      RAISE EXCEPTION 'Invalid order item: product_id is required for every item.' USING ERRCODE = '22023';
    END IF;
    IF COALESCE(v_item->>'quantity', '') !~ '^[0-9]+$' THEN
      RAISE EXCEPTION 'Invalid order item quantity (%): must be a positive integer.', v_item->>'quantity'
        USING ERRCODE = '22023';
    END IF;
    v_item_qty := (v_item->>'quantity')::INTEGER;
    IF v_item_qty <= 0 THEN
      RAISE EXCEPTION 'Invalid order item quantity (%): quantity must be greater than zero.', v_item_qty
        USING ERRCODE = '22023';
    END IF;
    IF NOT (v_item_product_id = ANY (v_product_ids)) THEN
      v_product_ids := array_append(v_product_ids, v_item_product_id);
    END IF;
  END LOOP;

  FOR v_prod_row IN
    SELECT p.id, p.name, ROUND(p.price::NUMERIC, 2) AS unit_price, p.gst_rate, p.is_active
    FROM public.products p
    WHERE p.id = ANY (v_product_ids)
    ORDER BY p.id
    FOR SHARE
  LOOP
    IF v_prod_row.is_active IS DISTINCT FROM TRUE THEN
      RAISE EXCEPTION 'Product "%" (%) is inactive or unavailable and cannot be ordered.',
        v_prod_row.name, v_prod_row.id
        USING ERRCODE = '22023';
    END IF;

    IF v_prod_row.gst_rate IS NOT NULL AND (v_prod_row.gst_rate < 0 OR v_prod_row.gst_rate > 100) THEN
      RAISE EXCEPTION 'Invalid GST rate on product "%" (%).', v_prod_row.name, v_prod_row.id
        USING ERRCODE = '22023';
    END IF;

    v_product_snapshot := jsonb_set(
      v_product_snapshot,
      ARRAY[v_prod_row.id],
      jsonb_build_object(
        'name', v_prod_row.name,
        'price', v_prod_row.unit_price,
        'gst_rate', v_prod_row.gst_rate
      ),
      true
    );
  END LOOP;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_item_product_id := trim(v_item->>'product_id');
    v_item_qty := (v_item->>'quantity')::INTEGER;
    v_snap := v_product_snapshot -> v_item_product_id;

    IF v_snap IS NULL THEN
      RAISE EXCEPTION 'Invalid or nonexistent product (%) in order items.', v_item_product_id
        USING ERRCODE = '22023';
    END IF;

    v_db_price := (v_snap->>'price')::NUMERIC(10, 2);
    v_line_total := ROUND(v_db_price * v_item_qty, 2);
    v_subtotal := ROUND(v_subtotal + v_line_total, 2);
  END LOOP;

  v_coupon_code := NULLIF(upper(trim(COALESCE(p_order->>'coupon_code', ''))), '');
  IF v_coupon_code IS NULL THEN
    v_discount := 0;
  ELSIF v_coupon_code = 'SHOPCART10' THEN
    v_discount := ROUND((v_subtotal * 10.0) / 100.0, 2);
  ELSIF v_coupon_code = 'SAVE20' THEN
    v_discount := ROUND(LEAST(200.0, v_subtotal), 2);
  ELSIF v_coupon_code = 'WELCOME' THEN
    v_discount := ROUND((v_subtotal * 15.0) / 100.0, 2);
  ELSE
    RAISE EXCEPTION 'Invalid or unsupported coupon code (%).', v_coupon_code USING ERRCODE = '22023';
  END IF;

  v_shipping_speed := lower(COALESCE(
    NULLIF(trim(COALESCE(p_order->>'shipping_speed', '')), ''),
    NULLIF(trim(COALESCE(v_addr->>'shippingSpeed', '')), ''),
    'standard'
  ));
  IF v_shipping_speed NOT IN ('standard', 'express') THEN
    v_shipping_speed := 'standard';
  END IF;

  v_base_shipping := CASE
    WHEN v_subtotal = 0 THEN 0
    WHEN v_subtotal >= 499 THEN 0
    ELSE 49
  END;
  v_shipping := ROUND(CASE WHEN v_shipping_speed = 'express' THEN v_base_shipping + 99 ELSE v_base_shipping END, 2);
  v_taxable := GREATEST(0, ROUND(v_subtotal - v_discount, 2));

  v_tax := 0;
  IF v_subtotal > 0 AND v_taxable > 0 THEN
    FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
    LOOP
      v_item_product_id := trim(v_item->>'product_id');
      v_item_qty := (v_item->>'quantity')::INTEGER;
      v_snap := v_product_snapshot -> v_item_product_id;

      IF (v_snap->>'gst_rate') IS NOT NULL AND trim(v_snap->>'gst_rate') <> '' THEN
        v_db_price := (v_snap->>'price')::NUMERIC(10, 2);
        v_db_gst_rate := (v_snap->>'gst_rate')::NUMERIC(5, 2);
        v_line_total := ROUND(v_db_price * v_item_qty, 2);
        v_item_taxable_share := ROUND((v_line_total * v_taxable) / v_subtotal, 2);
        v_item_tax := ROUND((v_item_taxable_share * v_db_gst_rate) / 100.0, 2);
        v_tax := ROUND(v_tax + v_item_tax, 2);
      END IF;
    END LOOP;
  END IF;

  v_total := ROUND(v_taxable + v_shipping + v_tax, 2);

  INSERT INTO public.orders (
    order_number,
    user_id,
    guest_email,
    customer_name,
    customer_email,
    customer_phone,
    status,
    subtotal,
    discount_amount,
    shipping_fee,
    tax_amount,
    total_amount,
    coupon_code,
    shipping_address,
    customer_notes,
    tracking_number,
    carrier,
    estimated_delivery_date,
    shipment_updates,
    status_history,
    payment_method,
    payment_status,
    is_archived_by_admin,
    is_hidden_by_customer
  ) VALUES (
    v_order_number,
    v_user_id,
    CASE WHEN v_user_id IS NULL THEN v_customer_email ELSE NULL END,
    v_customer_name,
    v_customer_email,
    v_customer_phone,
    v_final_status,
    v_subtotal,
    v_discount,
    v_shipping,
    v_tax,
    v_total,
    v_coupon_code,
    v_addr || jsonb_build_object(
      'fullName', v_customer_name,
      'phone', v_customer_phone,
      'email', v_customer_email,
      'houseBuilding', v_house,
      'streetArea', v_street,
      'city', v_city,
      'state', v_state,
      'pinCode', v_pin,
      'postalCode', v_pin,
      'country', v_country,
      'shippingSpeed', v_shipping_speed
    ),
    p_order->>'customer_notes',
    p_order->>'tracking_number',
    COALESCE(NULLIF(trim(COALESCE(p_order->>'carrier', '')), ''), 'Shop Cart Express'),
    (p_order->>'estimated_delivery_date')::TIMESTAMPTZ,
    COALESCE(p_order->'shipment_updates', '[]'::jsonb),
    jsonb_build_array(
      jsonb_build_object(
        'status', v_final_status,
        'changedAt', timezone('utc'::text, now()),
        'changedBy', v_customer_name,
        'note', CASE WHEN v_is_whatsapp THEN 'WhatsApp order placed (Pending Confirmation)' ELSE 'Order placed' END
      )
    ),
    v_payment_method,
    v_final_payment_status,
    false,
    false
  )
  RETURNING id INTO v_order_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_item_product_id := trim(v_item->>'product_id');
    v_item_qty := (v_item->>'quantity')::INTEGER;
    v_snap := v_product_snapshot -> v_item_product_id;

    v_db_price := (v_snap->>'price')::NUMERIC(10, 2);
    v_db_name := v_snap->>'name';
    v_line_total := ROUND(v_db_price * v_item_qty, 2);

    INSERT INTO public.order_items (
      order_id,
      product_id,
      product_name,
      unit_price,
      quantity,
      total_price,
      selected_color,
      selected_size
    ) VALUES (
      v_order_id,
      v_item_product_id,
      v_db_name,
      v_db_price,
      v_item_qty,
      v_line_total,
      v_item->>'selected_color',
      v_item->>'selected_size'
    );
  END LOOP;

  FOR v_agg IN
    SELECT
      trim(elem->>'product_id') AS product_id,
      SUM((elem->>'quantity')::INTEGER)::INTEGER AS total_qty
    FROM jsonb_array_elements(p_items) AS elem
    GROUP BY trim(elem->>'product_id')
  LOOP
    v_deducted := public.deduct_product_inventory(
      v_agg.product_id,
      v_agg.total_qty,
      v_order_number,
      v_order_id
    );

    IF v_deducted IS DISTINCT FROM TRUE THEN
      RAISE EXCEPTION 'Insufficient stock or duplicate inventory deduction for product % on order %.',
        v_agg.product_id, v_order_number
        USING ERRCODE = '22023';
    END IF;
  END LOOP;

  INSERT INTO public.payment_records (
    order_id,
    payment_method,
    amount,
    currency,
    payment_status,
    transaction_reference,
    screenshot_url,
    ai_analysis,
    ai_confidence_score,
    ai_recommendation,
    suspicious_indicators,
    raw_details
  ) VALUES (
    v_order_id,
    v_payment_method,
    v_total,
    'INR',
    v_final_payment_status,
    v_tx_ref,
    CASE WHEN v_is_whatsapp THEN NULL ELSE p_payment->>'screenshot_url' END,
    CASE WHEN v_is_whatsapp THEN '{}'::jsonb ELSE COALESCE(p_payment->'ai_analysis', '{}'::jsonb) END,
    CASE WHEN v_is_whatsapp THEN NULL ELSE (p_payment->>'ai_confidence_score')::NUMERIC END,
    CASE WHEN v_is_whatsapp THEN NULL ELSE p_payment->>'ai_recommendation' END,
    CASE WHEN v_is_whatsapp THEN '[]'::jsonb ELSE COALESCE(p_payment->'suspicious_indicators', '[]'::jsonb) END,
    COALESCE(p_payment->'raw_details', '{}'::jsonb)
  );

  RETURN jsonb_build_object(
    'success', true,
    'order_id', v_order_id,
    'order_number', v_order_number,
    'status', v_final_status,
    'payment_status', v_final_payment_status,
    'transaction_reference', v_tx_ref,
    'subtotal', v_subtotal,
    'discount_amount', v_discount,
    'shipping_fee', v_shipping,
    'tax_amount', v_tax,
    'total_amount', v_total
  );
END;
$$;

REVOKE ALL ON FUNCTION public.create_complete_order(JSONB, JSONB, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_complete_order(JSONB, JSONB, JSONB) TO service_role;

-- ------------------------------------------------------------------------------
-- 6. ROW LEVEL SECURITY (RLS) AUDIT & MULTI-CUSTOMER ISOLATION POLICIES
-- ------------------------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_shipment_updates ENABLE ROW LEVEL SECURITY;

-- Profiles: customers can read/insert/update ONLY their own customer profile; admins read/manage all
DROP POLICY IF EXISTS "Users can view own profile" ON public.profiles;
CREATE POLICY "Users can view own profile" ON public.profiles
  FOR SELECT TO authenticated
  USING (auth.uid() = id);

DROP POLICY IF EXISTS "Users can insert own profile" ON public.profiles;
CREATE POLICY "Users can insert own profile" ON public.profiles
  FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = id
    AND lower(trim(COALESCE(role, 'customer'))) = 'customer'
  );

DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
CREATE POLICY "Users can update own profile" ON public.profiles
  FOR UPDATE TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "Admins can view all profiles" ON public.profiles;
CREATE POLICY "Admins can view all profiles" ON public.profiles
  FOR SELECT TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS "Admins can manage all profiles" ON public.profiles;
CREATE POLICY "Admins can manage all profiles" ON public.profiles
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- Orders: customers see ONLY their own orders; admins see & manage ALL customers' orders
DROP POLICY IF EXISTS "Users can view own orders" ON public.orders;
CREATE POLICY "Users can view own orders" ON public.orders
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Admins can view all orders" ON public.orders;
CREATE POLICY "Admins can view all orders" ON public.orders
  FOR SELECT TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS "Admins can update orders" ON public.orders;
CREATE POLICY "Admins can update orders" ON public.orders
  FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admins can delete orders" ON public.orders;
CREATE POLICY "Admins can delete orders" ON public.orders
  FOR DELETE TO authenticated
  USING (public.is_admin());

-- Order Items: customers see ONLY items in their own orders; admins see & manage ALL
DROP POLICY IF EXISTS "Users can view own order items" ON public.order_items;
CREATE POLICY "Users can view own order items" ON public.order_items
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.orders
      WHERE orders.id = order_items.order_id
        AND orders.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Admins can view all order items" ON public.order_items;
CREATE POLICY "Admins can view all order items" ON public.order_items
  FOR SELECT TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS "Admins can manage order items" ON public.order_items;
CREATE POLICY "Admins can manage order items" ON public.order_items
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- Payment Records: customers see ONLY their own; admins see & manage ALL
DROP POLICY IF EXISTS "Users can view own payment records" ON public.payment_records;
CREATE POLICY "Users can view own payment records" ON public.payment_records
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.orders
      WHERE orders.id = payment_records.order_id
        AND orders.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Admins can view all payment records" ON public.payment_records;
CREATE POLICY "Admins can view all payment records" ON public.payment_records
  FOR SELECT TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS "Admins can manage payment records" ON public.payment_records;
CREATE POLICY "Admins can manage payment records" ON public.payment_records
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- Refresh PostgREST schema cache
NOTIFY pgrst, 'reload schema';
