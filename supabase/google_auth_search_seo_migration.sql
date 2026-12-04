-- ==============================================================================
-- SHOPCART – GOOGLE AUTH, SMART PROFILES & PRODUCT SEARCH MIGRATION
-- (NON-DESTRUCTIVE / IDEMPOTENT / RLS-PRESERVING)
-- ==============================================================================
-- Safe to run multiple times on existing production Supabase databases.
-- Preserves all existing customers, admin accounts, products, inventory,
-- reviews, videos, and historical order records.
-- ==============================================================================

-- 1. Ensure public.profiles has all columns needed for Google OAuth & Address Auto-Fill
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS full_name TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS phone TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS avatar_url TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS shipping_address JSONB DEFAULT '{}'::jsonb;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS saved_addresses JSONB DEFAULT '[]'::jsonb NOT NULL;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS district TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS pin_code TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS house_building TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS street_area TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS landmark TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL;

-- Index lowercase email on public.profiles for fast lookup & duplicate prevention diagnostics
CREATE INDEX IF NOT EXISTS idx_profiles_email_lower
    ON public.profiles (lower(trim(email)))
    WHERE email IS NOT NULL AND length(trim(email)) > 0;

-- 2. Upgrade handle_new_user() trigger to capture Google OAuth profile metadata
--    (full_name / name, email, avatar_url / picture) without creating duplicates
--    and without ever auto-granting admin privileges.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_email TEXT;
    v_full_name TEXT;
    v_phone TEXT;
    v_avatar_url TEXT;
BEGIN
    v_email := COALESCE(trim(NEW.email), '');
    v_full_name := COALESCE(
        NULLIF(trim(NEW.raw_user_meta_data->>'full_name'), ''),
        NULLIF(trim(NEW.raw_user_meta_data->>'name'), ''),
        CASE
            WHEN v_email <> '' THEN split_part(v_email, '@', 1)
            ELSE 'Customer'
        END
    );
    v_phone := COALESCE(
        NULLIF(trim(NEW.phone), ''),
        NULLIF(trim(NEW.raw_user_meta_data->>'phone'), ''),
        NULL
    );
    v_avatar_url := COALESCE(
        NULLIF(trim(NEW.raw_user_meta_data->>'avatar_url'), ''),
        NULLIF(trim(NEW.raw_user_meta_data->>'picture'), ''),
        NULL
    );

    INSERT INTO public.profiles (
        id,
        email,
        full_name,
        phone,
        avatar_url,
        role,
        shipping_address,
        saved_addresses,
        updated_at
    )
    VALUES (
        NEW.id,
        v_email,
        v_full_name,
        v_phone,
        v_avatar_url,
        'customer',
        '{}'::jsonb,
        '[]'::jsonb,
        timezone('utc'::text, now())
    )
    ON CONFLICT (id) DO UPDATE SET
        email = CASE
            WHEN EXCLUDED.email <> '' THEN EXCLUDED.email
            ELSE public.profiles.email
        END,
        full_name = COALESCE(NULLIF(trim(public.profiles.full_name), ''), EXCLUDED.full_name),
        phone = COALESCE(NULLIF(trim(public.profiles.phone), ''), EXCLUDED.phone),
        avatar_url = COALESCE(NULLIF(trim(public.profiles.avatar_url), ''), EXCLUDED.avatar_url),
        updated_at = timezone('utc'::text, now());

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_new_user();

-- 3. Enforce strict Row Level Security on public.profiles
--    Customers can ONLY view, insert, and update their own profile & saved addresses,
--    and can NEVER escalate their own role to 'admin'. Admins can view all profiles.
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own profile" ON public.profiles;
CREATE POLICY "Users can view own profile"
    ON public.profiles
    FOR SELECT
    TO authenticated
    USING (auth.uid() = id OR public.is_admin());

DROP POLICY IF EXISTS "Users can insert own customer profile" ON public.profiles;
CREATE POLICY "Users can insert own customer profile"
    ON public.profiles
    FOR INSERT
    TO authenticated
    WITH CHECK (auth.uid() = id AND COALESCE(role, 'customer') = 'customer');

DROP POLICY IF EXISTS "Users can update own profile safely" ON public.profiles;
CREATE POLICY "Users can update own profile safely"
    ON public.profiles
    FOR UPDATE
    TO authenticated
    USING (auth.uid() = id OR public.is_admin())
    WITH CHECK (
        (
            auth.uid() = id
            AND role = (SELECT p.role FROM public.profiles p WHERE p.id = auth.uid())
        )
        OR public.is_admin()
    );

-- 4. Product Search Performance Indexes & SKU column safety
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS sku TEXT;

CREATE INDEX IF NOT EXISTS idx_products_active_name_lower
    ON public.products (lower(name))
    WHERE is_active = true;

CREATE INDEX IF NOT EXISTS idx_products_active_brand_lower
    ON public.products (lower(brand))
    WHERE is_active = true;

CREATE INDEX IF NOT EXISTS idx_products_active_category_lower
    ON public.products (lower(category_name))
    WHERE is_active = true;

CREATE INDEX IF NOT EXISTS idx_products_active_sku_lower
    ON public.products (lower(sku))
    WHERE is_active = true AND sku IS NOT NULL AND length(trim(sku)) > 0;

NOTIFY pgrst, 'reload schema';
