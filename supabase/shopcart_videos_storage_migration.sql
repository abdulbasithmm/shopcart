-- ==============================================================================
-- SHOPCART – DEDICATED SUPABASE STORAGE BUCKET: shopcart-videos
-- ==============================================================================
-- Safe, non-destructive, idempotent SQL setup for admin MP4 video uploads.
--
-- Guarantees:
-- - Does NOT modify, migrate, or delete any existing videos, products, or tables.
-- - Reuses the existing public.profiles.role = 'admin' check via public.is_admin().
-- - Allows public read access for Shopcart storefront HTML5 playback.
-- - Restricts upload, update, and delete strictly to authenticated administrators.
-- ==============================================================================

-- 1. Ensure public.is_admin() helper exists (matches public.profiles.role = 'admin')
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, auth
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid()
      AND lower(trim(role)) = 'admin'
  );
$$;

GRANT EXECUTE ON FUNCTION public.is_admin() TO anon, authenticated, service_role;

-- 2. Create or update the dedicated 'shopcart-videos' public Storage bucket
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'shopcart-videos',
  'shopcart-videos',
  true,
  157286400, -- 150 MB limit (150 * 1024 * 1024 bytes, inclusive)
  ARRAY['video/mp4', 'video/webm', 'video/quicktime']
)
ON CONFLICT (id) DO UPDATE SET
  public = true,
  file_size_limit = 157286400,
  allowed_mime_types = ARRAY['video/mp4', 'video/webm', 'video/quicktime'];

-- 3. Strict RLS policies on storage.objects scoped exclusively to 'shopcart-videos'
DROP POLICY IF EXISTS "Public Read Shopcart Videos" ON storage.objects;
CREATE POLICY "Public Read Shopcart Videos"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'shopcart-videos');

DROP POLICY IF EXISTS "Admin Upload Shopcart Videos" ON storage.objects;
CREATE POLICY "Admin Upload Shopcart Videos"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'shopcart-videos'
    AND public.is_admin()
  );

DROP POLICY IF EXISTS "Admin Update Shopcart Videos" ON storage.objects;
CREATE POLICY "Admin Update Shopcart Videos"
  ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id = 'shopcart-videos'
    AND public.is_admin()
  )
  WITH CHECK (
    bucket_id = 'shopcart-videos'
    AND public.is_admin()
  );

DROP POLICY IF EXISTS "Admin Delete Shopcart Videos" ON storage.objects;
CREATE POLICY "Admin Delete Shopcart Videos"
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'shopcart-videos'
    AND public.is_admin()
  );
