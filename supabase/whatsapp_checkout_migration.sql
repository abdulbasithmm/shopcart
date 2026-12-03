-- ============================================================================
-- SHOPCART WHATSAPP CHECKOUT COMPATIBLE SQL MIGRATION
-- Safe, backward-compatible migration preserving all existing orders,
-- customers, payment records, inventory, triggers, and RLS policies.
-- Run this in Supabase SQL Editor.
-- ============================================================================

-- 1. Allow NULL transaction_reference for WhatsApp Checkout orders while
-- continuing to enforce strict 12-character alphanumeric UTR for legacy UPI payments.
CREATE OR REPLACE FUNCTION public.normalize_and_validate_payment_utr()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_method TEXT := lower(btrim(COALESCE(NEW.payment_method, '')));
BEGIN
  IF v_method IN ('whatsapp', 'whatsapp_order') THEN
    IF NEW.transaction_reference IS NOT NULL THEN
      NEW.transaction_reference := upper(regexp_replace(btrim(NEW.transaction_reference), '[\s-]+', '', 'g'));
      IF NEW.transaction_reference = '' THEN
        NEW.transaction_reference := NULL;
      END IF;
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.transaction_reference IS NULL THEN
    RAISE EXCEPTION 'A valid 12-character alphanumeric UPI transaction reference (UTR) is required.'
      USING ERRCODE = '22023';
  END IF;

  NEW.transaction_reference := upper(regexp_replace(btrim(NEW.transaction_reference), '[\s-]+', '', 'g'));

  IF length(NEW.transaction_reference) <> 12 OR NEW.transaction_reference !~ '^[0-9A-Z]{12}$' THEN
    RAISE EXCEPTION 'Invalid UPI UTR "%": must be exactly 12 alphanumeric characters.', NEW.transaction_reference
      USING ERRCODE = '22023';
  END IF;

  RETURN NEW;
END;
$$;

-- 2. Update create_complete_order to support WhatsApp Checkout ('whatsapp', 'whatsapp_order')
-- without requiring a 12-character UTR or online gateway confirmation, while preserving
-- server-authoritative pricing, GST computation, stock deduction, and all legacy UPI checks.
CREATE OR REPLACE FUNCTION public.create_complete_order(
  p_order JSONB,
  p_items JSONB,
  p_payment JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order_id UUID;
  v_auth_uid UUID := auth.uid();
  v_caller_role TEXT := COALESCE(auth.role(), '');
  v_is_service_role BOOLEAN := (v_caller_role = 'service_role' OR current_user IN ('postgres', 'supabase_admin'));
  v_order_number TEXT;
  v_requested_status TEXT;
  v_requested_payment_status TEXT;
  v_user_id UUID;
  v_guest_email TEXT;
  v_customer_email TEXT;
  v_shipping_speed TEXT;
  v_coupon_code TEXT;
  v_payment_method TEXT;
  v_is_whatsapp_order BOOLEAN := false;
  v_utr TEXT;
  v_item JSONB;
  v_product RECORD;
  v_qty INTEGER;
  v_line_total NUMERIC(12,2);
  v_subtotal NUMERIC(12,2) := 0;
  v_discount NUMERIC(12,2) := 0;
  v_taxable_subtotal NUMERIC(12,2) := 0;
  v_shipping_fee NUMERIC(12,2) := 0;
  v_tax_amount NUMERIC(12,2) := 0;
  v_total_amount NUMERIC(12,2) := 0;
  v_item_taxable_share NUMERIC(12,2);
  v_line_tax NUMERIC(12,2);
  v_client_unit_price NUMERIC(12,2);
  v_client_total_price NUMERIC(12,2);
  v_client_subtotal NUMERIC(12,2);
  v_client_discount NUMERIC(12,2);
  v_client_shipping NUMERIC(12,2);
  v_client_tax NUMERIC(12,2);
  v_client_total NUMERIC(12,2);
  v_resolved_items JSONB := '[]'::jsonb;
  v_resolved_item JSONB;
  v_agg RECORD;
  v_deducted BOOLEAN;
BEGIN
  IF p_order IS NULL OR p_payment IS NULL THEN
    RAISE EXCEPTION 'Order and payment payloads are required' USING ERRCODE = '22023';
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'At least one cart item is required to place an order' USING ERRCODE = '22023';
  END IF;

  v_order_number := NULLIF(btrim(COALESCE(p_order->>'order_number', '')), '');
  IF v_order_number IS NULL OR length(v_order_number) < 3 THEN
    RAISE EXCEPTION 'A valid order_number is required' USING ERRCODE = '22023';
  END IF;

  -- Enforce caller identity ownership for browser callers
  v_user_id := NULLIF(p_order->>'user_id', '')::uuid;
  IF NOT v_is_service_role THEN
    IF v_auth_uid IS NOT NULL THEN
      IF v_user_id IS NULL THEN
        v_user_id := v_auth_uid;
      ELSIF v_user_id IS DISTINCT FROM v_auth_uid THEN
        RAISE EXCEPTION 'Forbidden: order user_id must match authenticated caller' USING ERRCODE = '42501';
      END IF;
    ELSE
      IF v_user_id IS NOT NULL THEN
        RAISE EXCEPTION 'Unauthorized: guest checkout cannot attach another user_id' USING ERRCODE = '42501';
      END IF;
    END IF;
  END IF;

  -- Initial statuses always start pending confirmation / unpaid
  v_requested_status := lower(btrim(COALESCE(p_order->>'status', 'order_placed')));
  IF v_requested_status NOT IN ('order_placed', 'pending_confirmation', 'pending') THEN
    RAISE EXCEPTION 'Invalid initial order status "%": new orders must begin in pending confirmation state.', v_requested_status USING ERRCODE = '22023';
  END IF;

  v_requested_payment_status := lower(btrim(COALESCE(p_order->>'payment_status', COALESCE(p_payment->>'payment_status', 'pending_admin_verification'))));
  IF v_requested_payment_status NOT IN ('pending_admin_verification', 'pending_confirmation', 'pending') THEN
    RAISE EXCEPTION 'Invalid initial payment status "%": new orders must start as pending_admin_verification.', v_requested_payment_status USING ERRCODE = '22023';
  END IF;

  -- Support WhatsApp Checkout as well as historical UPI methods
  v_payment_method := lower(btrim(COALESCE(p_payment->>'payment_method', 'whatsapp')));
  v_is_whatsapp_order := v_payment_method IN ('whatsapp', 'whatsapp_order');

  IF NOT v_is_whatsapp_order AND v_payment_method NOT IN ('google_pay', 'phonepe', 'paytm', 'bhim', 'all_upi', 'gpay_upi') THEN
    RAISE EXCEPTION 'Unsupported payment method "%".', v_payment_method USING ERRCODE = '22023';
  END IF;

  IF v_is_whatsapp_order THEN
    v_utr := NULLIF(upper(regexp_replace(btrim(COALESCE(p_payment->>'transaction_reference', '')), '[\s-]+', '', 'g')), '');
  ELSE
    v_utr := upper(regexp_replace(btrim(COALESCE(p_payment->>'transaction_reference', '')), '[\s-]+', '', 'g'));
    IF length(v_utr) <> 12 OR v_utr !~ '^[0-9A-Z]{12}$' THEN
      RAISE EXCEPTION 'Invalid UPI UTR "%": must be exactly 12 alphanumeric characters.', COALESCE(v_utr, '') USING ERRCODE = '22023';
    END IF;
  END IF;

  -- Aggregate quantities per product & compute authoritative subtotal with row locking
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_qty := COALESCE((v_item->>'quantity')::integer, 0);
    IF v_qty <= 0 THEN
      RAISE EXCEPTION 'Invalid quantity for product "%"', COALESCE(v_item->>'product_id', 'unknown') USING ERRCODE = '22023';
    END IF;

    SELECT p.id, p.name, p.price, p.gst_rate, p.is_active, COALESCE(i.stock_count, 0) AS stock_count
    INTO v_product
    FROM public.products p
    LEFT JOIN public.inventory i ON i.product_id = p.id
    WHERE p.id = (v_item->>'product_id')
    FOR UPDATE OF p;

    IF NOT FOUND OR v_product.is_active IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'Product "%" is inactive or does not exist.', COALESCE(v_item->>'product_id', 'unknown') USING ERRCODE = '22023';
    END IF;

    IF v_product.gst_rate IS NOT NULL AND (v_product.gst_rate < 0 OR v_product.gst_rate > 100) THEN
      RAISE EXCEPTION 'GST configuration error: product "%" has an invalid GST rate (%).', v_product.name, v_product.gst_rate USING ERRCODE = '22023';
    END IF;

    IF v_product.stock_count < v_qty THEN
      RAISE EXCEPTION 'Insufficient stock for product "%" (requested %, available %)',
        v_product.name, v_qty, v_product.stock_count USING ERRCODE = 'P0001';
    END IF;

    v_line_total := round(v_product.price * v_qty, 2);

    IF v_item ? 'unit_price' AND (v_item->>'unit_price') IS NOT NULL THEN
      v_client_unit_price := round((v_item->>'unit_price')::numeric, 2);
      IF abs(v_client_unit_price - round(v_product.price, 2)) > 0.01 THEN
        RAISE EXCEPTION 'Price verification failed for product "%"', v_product.name USING ERRCODE = '22023';
      END IF;
    END IF;

    IF v_item ? 'total_price' AND (v_item->>'total_price') IS NOT NULL THEN
      v_client_total_price := round((v_item->>'total_price')::numeric, 2);
      IF abs(v_client_total_price - v_line_total) > 0.01 THEN
        RAISE EXCEPTION 'Line total verification failed for product "%"', v_product.name USING ERRCODE = '22023';
      END IF;
    END IF;

    v_subtotal := round(v_subtotal + v_line_total, 2);

    v_resolved_item := jsonb_build_object(
      'product_id', v_product.id,
      'product_name', v_product.name,
      'unit_price', round(v_product.price, 2),
      'gst_rate', v_product.gst_rate,
      'quantity', v_qty,
      'total_price', v_line_total,
      'selected_color', NULLIF(btrim(COALESCE(v_item->>'selected_color', '')), ''),
      'selected_size', NULLIF(btrim(COALESCE(v_item->>'selected_size', '')), '')
    );
    v_resolved_items := v_resolved_items || jsonb_build_array(v_resolved_item);
  END LOOP;

  -- Authoritative coupon computation
  v_coupon_code := upper(NULLIF(btrim(COALESCE(p_order->>'coupon_code', '')), ''));
  IF v_coupon_code IS NOT NULL THEN
    IF v_coupon_code = 'SHOPCART10' THEN
      v_discount := round(v_subtotal * 0.10, 2);
    ELSIF v_coupon_code = 'SAVE20' THEN
      v_discount := round(LEAST(200::numeric, v_subtotal), 2);
    ELSIF v_coupon_code = 'WELCOME' THEN
      v_discount := round(v_subtotal * 0.15, 2);
    ELSE
      RAISE EXCEPTION 'Invalid or unsupported coupon code "%"', v_coupon_code USING ERRCODE = '22023';
    END IF;
  ELSE
    v_discount := 0;
  END IF;

  -- Authoritative shipping fee calculation
  v_shipping_speed := lower(btrim(COALESCE(p_order->>'shipping_speed', 'standard')));
  IF v_shipping_speed NOT IN ('standard', 'express') THEN
    RAISE EXCEPTION 'Invalid shipping_speed "%": must be standard or express.', v_shipping_speed USING ERRCODE = '22023';
  END IF;

  v_shipping_fee := CASE WHEN v_subtotal = 0 THEN 0 WHEN v_subtotal >= 499 THEN 0 ELSE 49 END;
  IF v_shipping_speed = 'express' THEN
    v_shipping_fee := round(v_shipping_fee + 99, 2);
  END IF;

  v_taxable_subtotal := GREATEST(0, round(v_subtotal - v_discount, 2));

  -- Authoritative per-line GST calculation
  IF v_subtotal > 0 AND v_taxable_subtotal > 0 THEN
    FOR v_item IN SELECT * FROM jsonb_array_elements(v_resolved_items)
    LOOP
      IF (v_item->>'gst_rate') IS NOT NULL THEN
        v_line_total := (v_item->>'total_price')::numeric;
        v_item_taxable_share := round((v_line_total * v_taxable_subtotal) / v_subtotal, 2);
        v_line_tax := round((v_item_taxable_share * (v_item->>'gst_rate')::numeric) / 100.0, 2);
        v_tax_amount := round(v_tax_amount + v_line_tax, 2);
      END IF;
    END LOOP;
  ELSE
    v_tax_amount := 0;
  END IF;

  v_total_amount := round(v_taxable_subtotal + v_shipping_fee + v_tax_amount, 2);

  IF p_order ? 'subtotal' AND (p_order->>'subtotal') IS NOT NULL THEN
    v_client_subtotal := round((p_order->>'subtotal')::numeric, 2);
    IF abs(v_client_subtotal - v_subtotal) > 0.01 THEN
      RAISE EXCEPTION 'Subtotal mismatch (submitted %, authoritative %)', v_client_subtotal, v_subtotal USING ERRCODE = '22023';
    END IF;
  END IF;
  IF p_order ? 'discount_amount' AND (p_order->>'discount_amount') IS NOT NULL THEN
    v_client_discount := round((p_order->>'discount_amount')::numeric, 2);
    IF abs(v_client_discount - v_discount) > 0.01 THEN
      RAISE EXCEPTION 'Discount mismatch (submitted %, authoritative %)', v_client_discount, v_discount USING ERRCODE = '22023';
    END IF;
  END IF;
  IF p_order ? 'shipping_fee' AND (p_order->>'shipping_fee') IS NOT NULL THEN
    v_client_shipping := round((p_order->>'shipping_fee')::numeric, 2);
    IF abs(v_client_shipping - v_shipping_fee) > 0.01 THEN
      RAISE EXCEPTION 'Shipping fee mismatch (submitted %, authoritative %)', v_client_shipping, v_shipping_fee USING ERRCODE = '22023';
    END IF;
  END IF;
  IF p_order ? 'tax_amount' AND (p_order->>'tax_amount') IS NOT NULL THEN
    v_client_tax := round((p_order->>'tax_amount')::numeric, 2);
    IF abs(v_client_tax - v_tax_amount) > 0.01 THEN
      RAISE EXCEPTION 'Tax amount mismatch (submitted %, authoritative %)', v_client_tax, v_tax_amount USING ERRCODE = '22023';
    END IF;
  END IF;
  IF p_order ? 'total_amount' AND (p_order->>'total_amount') IS NOT NULL THEN
    v_client_total := round((p_order->>'total_amount')::numeric, 2);
    IF abs(v_client_total - v_total_amount) > 0.01 THEN
      RAISE EXCEPTION 'Grand total mismatch (submitted %, authoritative %)', v_client_total, v_total_amount USING ERRCODE = '22023';
    END IF;
  END IF;

  v_customer_email := NULLIF(btrim(COALESCE(p_order->>'customer_email', '')), '');
  v_guest_email := CASE
    WHEN v_user_id IS NULL THEN COALESCE(NULLIF(btrim(COALESCE(p_order->>'guest_email', '')), ''), v_customer_email)
    ELSE NULL
  END;

  INSERT INTO public.orders (
    order_number,
    user_id,
    guest_email,
    customer_name,
    customer_email,
    customer_phone,
    status,
    payment_status,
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
    shipment_updates
  ) VALUES (
    v_order_number,
    v_user_id,
    v_guest_email,
    NULLIF(btrim(COALESCE(p_order->>'customer_name', '')), ''),
    v_customer_email,
    NULLIF(btrim(COALESCE(p_order->>'customer_phone', '')), ''),
    'order_placed',
    'pending_admin_verification',
    v_subtotal,
    v_discount,
    v_shipping_fee,
    v_tax_amount,
    v_total_amount,
    v_coupon_code,
    COALESCE(p_order->'shipping_address', '{}'::jsonb),
    NULLIF(p_order->>'customer_notes', ''),
    p_order->>'tracking_number',
    COALESCE(p_order->>'carrier', 'Shop Cart Express'),
    NULLIF(p_order->>'estimated_delivery_date', '')::timestamptz,
    COALESCE(p_order->'shipment_updates', '[]'::jsonb)
  )
  RETURNING id INTO v_order_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(v_resolved_items)
  LOOP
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
      v_item->>'product_id',
      v_item->>'product_name',
      (v_item->>'unit_price')::numeric,
      (v_item->>'quantity')::integer,
      (v_item->>'total_price')::numeric,
      NULLIF(v_item->>'selected_color', ''),
      NULLIF(v_item->>'selected_size', '')
    );
  END LOOP;

  -- Aggregated atomic inventory deduction per distinct product_id
  FOR v_agg IN
    SELECT
      elem->>'product_id' AS product_id,
      SUM((elem->>'quantity')::integer)::integer AS total_qty
    FROM jsonb_array_elements(v_resolved_items) AS elem
    GROUP BY elem->>'product_id'
  LOOP
    v_deducted := public.deduct_product_inventory(
      v_agg.product_id,
      v_agg.total_qty,
      v_order_number,
      v_order_id
    );

    IF v_deducted IS DISTINCT FROM TRUE THEN
      RAISE EXCEPTION 'Insufficient stock or duplicate inventory deduction for product "%" on order "%".',
        v_agg.product_id, v_order_number
        USING ERRCODE = 'P0001';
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
    v_total_amount,
    'INR',
    'pending_admin_verification',
    v_utr,
    NULLIF(p_payment->>'screenshot_url', ''),
    p_payment->'ai_analysis',
    NULLIF(p_payment->>'ai_confidence_score', '')::integer,
    NULLIF(p_payment->>'ai_recommendation', ''),
    COALESCE(p_payment->'suspicious_indicators', '[]'::jsonb),
    COALESCE(p_payment->'raw_details', '{}'::jsonb)
  );

  RETURN jsonb_build_object(
    'success', true,
    'order_id', v_order_id,
    'order_number', v_order_number,
    'subtotal', v_subtotal,
    'discount_amount', v_discount,
    'shipping_fee', v_shipping_fee,
    'tax_amount', v_tax_amount,
    'total_amount', v_total_amount
  );
END;
$$;
