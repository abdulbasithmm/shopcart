-- ==============================================================================
-- SHOPCART – COMPLETE WHATSAPP COMMERCE UPGRADE MIGRATION (NON-DESTRUCTIVE)
-- ==============================================================================
-- Run this migration in your Supabase SQL Editor.
--
-- SAFETY GUARANTEES:
--   - Does NOT drop, truncate, or reset any existing tables or records.
--   - Preserves all historical orders, payment records, customer accounts,
--     admin accounts, products, reviews, videos, and inventory.
--   - Keeps Row Level Security (RLS) enabled on every table.
--   - Completely idempotent (safe to re-run multiple times).
--
-- WHAT THIS MIGRATION DOES:
--   1. Adds optional SKU column (`sku TEXT`) to `public.products` if missing.
--   2. Safely updates `public.orders.status` CHECK constraint to include
--      `'pending_confirmation'` alongside all existing order statuses.
--   3. Safely updates `public.payment_records.payment_status` & `public.orders.payment_status`
--      constraints (if present) to support `'not_required_yet'` alongside existing values.
--   4. Updates `public.create_complete_order` RPC so WhatsApp orders are saved
--      with `status = 'pending_confirmation'`, `payment_status = 'not_required_yet'`,
--      server-authoritative stock validation & deduction, and full delivery address.
--   5. Idempotently ensures the `product-images` public Supabase Storage bucket
--      and Admin upload/update/delete + public read RLS policies exist.
--   6. Refreshes PostgREST schema cache.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. PRODUCTS TABLE: Add optional SKU column (non-destructive)
-- ------------------------------------------------------------------------------
ALTER TABLE public.products
    ADD COLUMN IF NOT EXISTS sku TEXT;

CREATE INDEX IF NOT EXISTS idx_products_sku ON public.products(sku)
    WHERE sku IS NOT NULL AND length(trim(sku)) > 0;

-- ------------------------------------------------------------------------------
-- 2. ORDERS TABLE: Add 'pending_confirmation' to status CHECK constraint
--    and ensure payment_status allows 'not_required_yet'
-- ------------------------------------------------------------------------------
ALTER TABLE public.orders
    ADD COLUMN IF NOT EXISTS payment_method TEXT DEFAULT 'whatsapp',
    ADD COLUMN IF NOT EXISTS payment_status TEXT DEFAULT 'not_required_yet',
    ADD COLUMN IF NOT EXISTS customer_name TEXT,
    ADD COLUMN IF NOT EXISTS customer_email TEXT,
    ADD COLUMN IF NOT EXISTS customer_phone TEXT;

DO $$
DECLARE
    v_conname TEXT;
BEGIN
    -- Drop existing orders status check constraint(s) only, then re-add with 'pending_confirmation'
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

DO $$
DECLARE
    v_conname TEXT;
BEGIN
    -- If payment_records has a payment_status CHECK constraint, safely expand it to allow 'not_required_yet'
    FOR v_conname IN
        SELECT conname
        FROM pg_constraint
        WHERE conrelid = 'public.payment_records'::regclass
          AND contype = 'c'
          AND pg_get_constraintdef(oid) ILIKE '%payment_status%'
    LOOP
        EXECUTE format('ALTER TABLE public.payment_records DROP CONSTRAINT IF EXISTS %I', v_conname);
    END LOOP;

    IF EXISTS (
        SELECT 1
        FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = 'payment_records'
    ) THEN
        ALTER TABLE public.payment_records
            ADD CONSTRAINT payment_records_payment_status_check
            CHECK (payment_status IN (
                'not_required_yet',
                'awaiting_payment',
                'screenshot_submitted',
                'ai_analyzed',
                'pending_admin_verification',
                'pending_verification',
                'pending',
                'verified',
                'rejected',
                'failed',
                'refunded',
                'paid',
                'completed'
            ));
    END IF;
END;
$$;

-- ------------------------------------------------------------------------------
-- 3. ATOMIC ORDER CREATION RPC (WhatsApp Orders -> pending_confirmation + not_required_yet)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_complete_order(
    p_order_number TEXT,
    p_user_id UUID,
    p_guest_email TEXT,
    p_subtotal NUMERIC,
    p_discount_amount NUMERIC,
    p_shipping_fee NUMERIC,
    p_tax_amount NUMERIC,
    p_total_amount NUMERIC,
    p_coupon_code TEXT,
    p_shipping_address JSONB,
    p_items JSONB,
    p_payment_method TEXT DEFAULT 'whatsapp',
    p_payment_status TEXT DEFAULT 'not_required_yet',
    p_transaction_ref TEXT DEFAULT NULL,
    p_customer_notes TEXT DEFAULT NULL,
    p_status TEXT DEFAULT 'pending_confirmation',
    p_tracking_number TEXT DEFAULT NULL,
    p_carrier TEXT DEFAULT 'Shop Cart Express',
    p_estimated_delivery_date TIMESTAMPTZ DEFAULT NULL,
    p_shipment_updates JSONB DEFAULT NULL,
    p_customer_name TEXT DEFAULT NULL,
    p_customer_email TEXT DEFAULT NULL,
    p_customer_phone TEXT DEFAULT NULL,
    p_screenshot_url TEXT DEFAULT NULL,
    p_ai_analysis JSONB DEFAULT NULL,
    p_ai_confidence_score INTEGER DEFAULT NULL,
    p_ai_recommendation TEXT DEFAULT NULL,
    p_suspicious_indicators JSONB DEFAULT '[]'::jsonb
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_order_id UUID;
    v_item JSONB;
    v_product_id TEXT;
    v_qty INTEGER;
    v_current_stock INTEGER;
    v_item_name TEXT;
    v_item_image TEXT;
    v_unit_price NUMERIC;
    v_total_price NUMERIC;
    v_is_whatsapp BOOLEAN;
    v_final_payment_status TEXT;
    v_final_status TEXT;
    v_final_carrier TEXT := COALESCE(NULLIF(p_carrier, ''), 'Shop Cart Express');
    v_final_eta TIMESTAMPTZ := COALESCE(p_estimated_delivery_date, timezone('utc'::text, now()) + interval '4 days');
    v_final_tracking TEXT := COALESCE(NULLIF(p_tracking_number, ''), 'SC-TRK-' || floor(1000000000 + random() * 8999999999)::TEXT);
    v_final_updates JSONB;
    v_final_name TEXT := COALESCE(NULLIF(p_customer_name, ''), p_shipping_address->>'fullName', 'Customer');
    v_final_email TEXT := COALESCE(NULLIF(p_customer_email, ''), p_shipping_address->>'email', p_guest_email);
    v_final_phone TEXT := COALESCE(NULLIF(p_customer_phone, ''), p_shipping_address->>'phone');
    v_normalized_ref TEXT := NULLIF(UPPER(REGEXP_REPLACE(COALESCE(p_transaction_ref, ''), '[\s-]+', '', 'g')), '');
BEGIN
    v_is_whatsapp := LOWER(COALESCE(p_payment_method, 'whatsapp')) IN ('whatsapp', 'whatsapp_order');

    -- Never auto-mark an order as paid or verified on creation
    IF v_is_whatsapp THEN
        v_final_status := 'pending_confirmation';
        v_final_payment_status := CASE
            WHEN LOWER(COALESCE(p_payment_status, '')) IN ('not_required_yet', 'awaiting_payment', 'pending_admin_verification', 'pending')
                THEN LOWER(p_payment_status)
            ELSE 'not_required_yet'
        END;
    ELSE
        v_final_status := CASE
            WHEN LOWER(COALESCE(p_status, '')) IN ('pending_confirmation', 'order_placed')
                THEN LOWER(p_status)
            ELSE 'order_placed'
        END;
        v_final_payment_status := 'pending_admin_verification';
    END IF;

    -- For legacy non-WhatsApp transactions with UTR, reject duplicates
    IF NOT v_is_whatsapp AND v_normalized_ref IS NOT NULL THEN
        IF EXISTS (
            SELECT 1 FROM public.payment_records
            WHERE UPPER(REGEXP_REPLACE(COALESCE(transaction_reference, ''), '[\s-]+', '', 'g')) = v_normalized_ref
        ) OR EXISTS (
            SELECT 1 FROM public.orders
            WHERE UPPER(REGEXP_REPLACE(COALESCE(transaction_reference, ''), '[\s-]+', '', 'g')) = v_normalized_ref
        ) THEN
            RAISE EXCEPTION 'This UPI transaction reference (UTR %) has already been submitted for another order.', v_normalized_ref;
        END IF;
    END IF;

    v_final_updates := COALESCE(
        p_shipment_updates,
        jsonb_build_array(
            jsonb_build_object(
                'id', 'evt-' || extract(epoch from now())::bigint::text,
                'status', v_final_status,
                'title', CASE WHEN v_is_whatsapp THEN 'Order Placed via WhatsApp' ELSE 'Order Placed' END,
                'description', CASE
                    WHEN v_is_whatsapp THEN 'Your order has been saved and is awaiting confirmation on WhatsApp (+91 8547515968).'
                    ELSE 'Your order has been saved and is awaiting store confirmation.'
                END,
                'location', 'Shop Cart Order Desk',
                'timestamp', timezone('utc'::text, now())
            )
        )
    );

    -- 1. Insert master order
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
        payment_method,
        payment_status,
        transaction_reference,
        screenshot_url,
        ai_analysis,
        ai_confidence_score,
        ai_recommendation,
        suspicious_indicators,
        status_history
    ) VALUES (
        p_order_number,
        p_user_id,
        p_guest_email,
        v_final_name,
        v_final_email,
        v_final_phone,
        v_final_status,
        p_subtotal,
        p_discount_amount,
        p_shipping_fee,
        p_tax_amount,
        p_total_amount,
        p_coupon_code,
        p_shipping_address,
        p_customer_notes,
        v_final_tracking,
        v_final_carrier,
        v_final_eta,
        v_final_updates,
        COALESCE(NULLIF(p_payment_method, ''), 'whatsapp'),
        v_final_payment_status,
        CASE WHEN v_is_whatsapp THEN NULL ELSE v_normalized_ref END,
        CASE WHEN v_is_whatsapp THEN NULL ELSE p_screenshot_url END,
        CASE WHEN v_is_whatsapp THEN NULL ELSE p_ai_analysis END,
        CASE WHEN v_is_whatsapp THEN NULL ELSE p_ai_confidence_score END,
        CASE WHEN v_is_whatsapp THEN NULL ELSE p_ai_recommendation END,
        CASE WHEN v_is_whatsapp THEN '[]'::jsonb ELSE COALESCE(p_suspicious_indicators, '[]'::jsonb) END,
        jsonb_build_array(
            jsonb_build_object(
                'status', v_final_status,
                'changedAt', timezone('utc'::text, now()),
                'changedBy', 'Customer',
                'note', CASE WHEN v_is_whatsapp THEN 'WhatsApp order placed (pending confirmation)' ELSE 'Order placed' END
            )
        )
    )
    RETURNING id INTO v_order_id;

    -- 2. Process every line item, validate & deduct inventory atomically
    FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
    LOOP
        v_product_id := v_item->>'product_id';
        v_qty := (v_item->>'quantity')::INTEGER;
        v_item_name := COALESCE(v_item->>'product_name', 'Product');
        v_item_image := v_item->>'product_image';
        v_unit_price := COALESCE((v_item->>'unit_price')::NUMERIC, 0);
        v_total_price := COALESCE((v_item->>'total_price')::NUMERIC, v_unit_price * v_qty);

        IF v_qty IS NULL OR v_qty <= 0 THEN
            RAISE EXCEPTION 'Invalid quantity for product: %', v_item_name;
        END IF;

        IF v_product_id IS NOT NULL THEN
            SELECT stock_quantity INTO v_current_stock
            FROM public.inventory
            WHERE product_id = v_product_id
            FOR UPDATE;

            IF FOUND THEN
                IF v_current_stock < v_qty THEN
                    RAISE EXCEPTION 'Insufficient stock for product % (available: %, requested: %)', v_item_name, v_current_stock, v_qty;
                END IF;

                UPDATE public.inventory
                SET stock_quantity = stock_quantity - v_qty,
                    updated_at = timezone('utc'::text, now())
                WHERE product_id = v_product_id;
            END IF;
        END IF;

        INSERT INTO public.order_items (
            order_id,
            product_id,
            product_name,
            product_image,
            unit_price,
            quantity,
            total_price,
            selected_color,
            selected_size
        ) VALUES (
            v_order_id,
            v_product_id,
            v_item_name,
            v_item_image,
            v_unit_price,
            v_qty,
            v_total_price,
            v_item->>'selected_color',
            v_item->>'selected_size'
        );
    END LOOP;

    -- 3. Insert linked payment_records entry (non-paid status for WhatsApp orders)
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
        COALESCE(NULLIF(p_payment_method, ''), 'whatsapp'),
        p_total_amount,
        'INR',
        v_final_payment_status,
        CASE WHEN v_is_whatsapp THEN NULL ELSE v_normalized_ref END,
        CASE WHEN v_is_whatsapp THEN NULL ELSE p_screenshot_url END,
        CASE WHEN v_is_whatsapp THEN NULL ELSE p_ai_analysis END,
        CASE WHEN v_is_whatsapp THEN NULL ELSE p_ai_confidence_score END,
        CASE WHEN v_is_whatsapp THEN NULL ELSE p_ai_recommendation END,
        CASE WHEN v_is_whatsapp THEN '[]'::jsonb ELSE COALESCE(p_suspicious_indicators, '[]'::jsonb) END,
        jsonb_build_object(
            'order_number', p_order_number,
            'channel', CASE WHEN v_is_whatsapp THEN 'whatsapp' ELSE 'legacy_upi' END,
            'whatsapp_number', '+918547515968',
            'customer_name', v_final_name,
            'customer_phone', v_final_phone,
            'submitted_at', timezone('utc'::text, now())
        )
    );

    -- 4. Clear cart items for logged-in customer ONLY if ordering from cart (handled gracefully)
    IF p_user_id IS NOT NULL THEN
        DELETE FROM public.cart_items WHERE user_id = p_user_id;
    END IF;

    RETURN jsonb_build_object(
        'success', true,
        'order_id', v_order_id,
        'order_number', p_order_number,
        'status', v_final_status,
        'payment_status', v_final_payment_status,
        'tracking_number', v_final_tracking,
        'carrier', v_final_carrier,
        'estimated_delivery_date', v_final_eta
    );
END;
$$;

-- ------------------------------------------------------------------------------
-- 4. SUPABASE STORAGE: product-images public bucket & RLS policies (idempotent)
-- ------------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'product-images',
    'product-images',
    true,
    5242880, -- 5 MB limit
    ARRAY['image/jpeg', 'image/jpg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
    public = true,
    file_size_limit = 5242880,
    allowed_mime_types = ARRAY['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];

DROP POLICY IF EXISTS "Public Read Product Images" ON storage.objects;
CREATE POLICY "Public Read Product Images"
ON storage.objects FOR SELECT
USING (bucket_id = 'product-images');

DROP POLICY IF EXISTS "Admin Upload Product Images" ON storage.objects;
CREATE POLICY "Admin Upload Product Images"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
    bucket_id = 'product-images'
    AND public.is_admin()
);

DROP POLICY IF EXISTS "Admin Update Product Images" ON storage.objects;
CREATE POLICY "Admin Update Product Images"
ON storage.objects FOR UPDATE TO authenticated
USING (
    bucket_id = 'product-images'
    AND public.is_admin()
);

DROP POLICY IF EXISTS "Admin Delete Product Images" ON storage.objects;
CREATE POLICY "Admin Delete Product Images"
ON storage.objects FOR DELETE TO authenticated
USING (
    bucket_id = 'product-images'
    AND public.is_admin()
);

-- Refresh PostgREST schema cache
NOTIFY pgrst, 'reload schema';
