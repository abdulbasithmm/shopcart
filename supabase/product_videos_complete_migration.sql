-- ==============================================================================
-- SHOPCART – COMPLETE PRODUCT VIDEOS, LIKES, COMMENTS & SAVED VIDEOS MIGRATION
-- ==============================================================================
-- Non-destructive, idempotent SQL migration for Shopcart's video-only product
-- showcase, local likes, local customer comments, and Saved Videos in Account.
--
-- Safety guarantees:
-- - Never drops or resets tables, products, profiles, orders, or existing data.
-- - Reuses existing public.videos and public.video_likes tables safely.
-- - Creates missing public.video_comments and public.saved_videos tables.
-- - Enforces strict Row Level Security (RLS) on all video tables & storage bucket.
-- - Ensures the 'shopcart-videos' & 'product-videos' public Supabase Storage buckets (150 MB, MP4/WebM/MOV)
--   with public read and admin-only upload/update/delete policies.
-- - Preserves all existing Instagram / external URL video records as fallback.
-- - Reloads Supabase PostgREST schema cache via NOTIFY pgrst, 'reload schema'.
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Authoritative admin helper (matches existing public.profiles.role = 'admin')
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

-- 2. Ensure public.videos table & all required columns exist (non-destructive)
CREATE TABLE IF NOT EXISTS public.videos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  video_url TEXT NOT NULL,
  thumbnail_url TEXT,
  product_id TEXT REFERENCES public.products(id) ON DELETE SET NULL,
  display_order INTEGER NOT NULL DEFAULT 0 CHECK (display_order >= 0),
  likes_count INTEGER NOT NULL DEFAULT 0 CHECK (likes_count >= 0),
  comments_count INTEGER NOT NULL DEFAULT 0 CHECK (comments_count >= 0),
  shares_count INTEGER NOT NULL DEFAULT 0 CHECK (shares_count >= 0),
  saves_count INTEGER NOT NULL DEFAULT 0 CHECK (saves_count >= 0),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

ALTER TABLE public.videos ADD COLUMN IF NOT EXISTS title TEXT;
ALTER TABLE public.videos ADD COLUMN IF NOT EXISTS description TEXT DEFAULT '';
ALTER TABLE public.videos ADD COLUMN IF NOT EXISTS video_url TEXT;
ALTER TABLE public.videos ADD COLUMN IF NOT EXISTS thumbnail_url TEXT;
ALTER TABLE public.videos ADD COLUMN IF NOT EXISTS product_id TEXT;
ALTER TABLE public.videos ADD COLUMN IF NOT EXISTS display_order INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.videos ADD COLUMN IF NOT EXISTS likes_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.videos ADD COLUMN IF NOT EXISTS comments_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.videos ADD COLUMN IF NOT EXISTS shares_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.videos ADD COLUMN IF NOT EXISTS saves_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.videos ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE public.videos ADD COLUMN IF NOT EXISTS created_by UUID;
ALTER TABLE public.videos ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now());
ALTER TABLE public.videos ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now());

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.videos'::regclass
      AND conname = 'videos_comments_count_non_negative'
  ) THEN
    ALTER TABLE public.videos
      ADD CONSTRAINT videos_comments_count_non_negative CHECK (comments_count >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.videos'::regclass
      AND conname = 'videos_shares_count_non_negative'
  ) THEN
    ALTER TABLE public.videos
      ADD CONSTRAINT videos_shares_count_non_negative CHECK (shares_count >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.videos'::regclass
      AND conname = 'videos_saves_count_non_negative'
  ) THEN
    ALTER TABLE public.videos
      ADD CONSTRAINT videos_saves_count_non_negative CHECK (saves_count >= 0);
  END IF;
END;
$$;

CREATE INDEX IF NOT EXISTS idx_videos_is_active ON public.videos(is_active);
CREATE INDEX IF NOT EXISTS idx_videos_display_order ON public.videos(display_order ASC, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_videos_product_id ON public.videos(product_id);

-- 3. Ensure public.video_likes exists (prevents duplicate likes per user)
CREATE TABLE IF NOT EXISTS public.video_likes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  video_id UUID NOT NULL REFERENCES public.videos(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  UNIQUE (video_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_video_likes_video_id ON public.video_likes(video_id);
CREATE INDEX IF NOT EXISTS idx_video_likes_user_id ON public.video_likes(user_id);

-- 4. Create public.video_comments if missing
CREATE TABLE IF NOT EXISTS public.video_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  video_id UUID NOT NULL REFERENCES public.videos(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  author_name TEXT NOT NULL CHECK (char_length(trim(author_name)) BETWEEN 1 AND 120),
  comment_text TEXT NOT NULL CHECK (char_length(trim(comment_text)) BETWEEN 1 AND 500),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_video_comments_video_id_created_at
  ON public.video_comments(video_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_video_comments_user_id
  ON public.video_comments(user_id);

-- 5. Create public.saved_videos if missing (customer Saved Videos bookmarking)
CREATE TABLE IF NOT EXISTS public.saved_videos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  video_id UUID NOT NULL REFERENCES public.videos(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  UNIQUE (video_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_saved_videos_user_id_created_at
  ON public.saved_videos(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_saved_videos_video_id
  ON public.saved_videos(video_id);

-- 5b. Create public.video_shares if missing (persists Shopcart-native share events)
CREATE TABLE IF NOT EXISTS public.video_shares (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  video_id UUID NOT NULL REFERENCES public.videos(id) ON DELETE CASCADE,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  channel TEXT NOT NULL DEFAULT 'native' CHECK (channel IN ('native', 'copy', 'whatsapp', 'telegram', 'facebook', 'x', 'email', 'modal')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_video_shares_video_id_created_at
  ON public.video_shares(video_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_video_shares_user_id
  ON public.video_shares(user_id);

-- 6. Automatic counter sync triggers (SECURITY DEFINER with fixed search_path)
CREATE OR REPLACE FUNCTION public.sync_video_likes_count()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_target_video_id UUID;
BEGIN
  v_target_video_id := COALESCE(NEW.video_id, OLD.video_id);
  IF v_target_video_id IS NOT NULL THEN
    UPDATE public.videos
    SET likes_count = (
      SELECT COUNT(*)::INTEGER FROM public.video_likes vl WHERE vl.video_id = v_target_video_id
    ),
    updated_at = timezone('utc'::text, now())
    WHERE id = v_target_video_id;
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_video_likes_count ON public.video_likes;
CREATE TRIGGER trg_sync_video_likes_count
  AFTER INSERT OR DELETE ON public.video_likes
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_video_likes_count();

CREATE OR REPLACE FUNCTION public.sync_video_comments_count()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_target_video_id UUID;
BEGIN
  v_target_video_id := COALESCE(NEW.video_id, OLD.video_id);
  IF v_target_video_id IS NOT NULL THEN
    UPDATE public.videos
    SET comments_count = (
      SELECT COUNT(*)::INTEGER FROM public.video_comments vc WHERE vc.video_id = v_target_video_id
    ),
    updated_at = timezone('utc'::text, now())
    WHERE id = v_target_video_id;
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_video_comments_count ON public.video_comments;
CREATE TRIGGER trg_sync_video_comments_count
  AFTER INSERT OR DELETE ON public.video_comments
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_video_comments_count();

CREATE OR REPLACE FUNCTION public.sync_video_saves_count()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_target_video_id UUID;
BEGIN
  v_target_video_id := COALESCE(NEW.video_id, OLD.video_id);
  IF v_target_video_id IS NOT NULL THEN
    UPDATE public.videos
    SET saves_count = (
      SELECT COUNT(*)::INTEGER FROM public.saved_videos sv WHERE sv.video_id = v_target_video_id
    ),
    updated_at = timezone('utc'::text, now())
    WHERE id = v_target_video_id;
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_video_saves_count ON public.saved_videos;
CREATE TRIGGER trg_sync_video_saves_count
  AFTER INSERT OR DELETE ON public.saved_videos
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_video_saves_count();

CREATE OR REPLACE FUNCTION public.sync_video_shares_count()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_target_video_id UUID;
BEGIN
  v_target_video_id := COALESCE(NEW.video_id, OLD.video_id);
  IF v_target_video_id IS NOT NULL THEN
    UPDATE public.videos
    SET shares_count = (
      SELECT COUNT(*)::INTEGER FROM public.video_shares vs WHERE vs.video_id = v_target_video_id
    ),
    updated_at = timezone('utc'::text, now())
    WHERE id = v_target_video_id;
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_video_shares_count ON public.video_shares;
CREATE TRIGGER trg_sync_video_shares_count
  AFTER INSERT OR DELETE ON public.video_shares
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_video_shares_count();

-- 7. Strict Row Level Security (NEVER disable RLS)
ALTER TABLE public.videos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.video_likes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.video_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.saved_videos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.video_shares ENABLE ROW LEVEL SECURITY;

-- public.videos policies
DROP POLICY IF EXISTS "Public can view active videos" ON public.videos;
DROP POLICY IF EXISTS "Admins can insert videos" ON public.videos;
DROP POLICY IF EXISTS "Admins can update videos" ON public.videos;
DROP POLICY IF EXISTS "Admins can delete videos" ON public.videos;

CREATE POLICY "Public can view active videos" ON public.videos
  FOR SELECT
  USING (is_active = true OR public.is_admin());

CREATE POLICY "Admins can insert videos" ON public.videos
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin());

CREATE POLICY "Admins can update videos" ON public.videos
  FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "Admins can delete videos" ON public.videos
  FOR DELETE TO authenticated
  USING (public.is_admin());

-- public.video_likes policies
DROP POLICY IF EXISTS "Public can count video likes" ON public.video_likes;
DROP POLICY IF EXISTS "Authenticated users can like videos once" ON public.video_likes;
DROP POLICY IF EXISTS "Authenticated users can unlike own likes" ON public.video_likes;

CREATE POLICY "Public can count video likes" ON public.video_likes
  FOR SELECT
  USING (true);

CREATE POLICY "Authenticated users can like videos once" ON public.video_likes
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Authenticated users can unlike own likes" ON public.video_likes
  FOR DELETE TO authenticated
  USING (auth.uid() = user_id OR public.is_admin());

-- public.video_comments policies
DROP POLICY IF EXISTS "Public can read comments on active videos" ON public.video_comments;
DROP POLICY IF EXISTS "Authenticated users can comment on active videos" ON public.video_comments;
DROP POLICY IF EXISTS "Users or admins can delete comments" ON public.video_comments;

CREATE POLICY "Public can read comments on active videos" ON public.video_comments
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.videos v
      WHERE v.id = video_id
        AND (v.is_active = true OR public.is_admin())
    )
  );

CREATE POLICY "Authenticated users can comment on active videos" ON public.video_comments
  FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND char_length(trim(comment_text)) BETWEEN 1 AND 500
    AND EXISTS (
      SELECT 1 FROM public.videos v
      WHERE v.id = video_id
        AND v.is_active = true
    )
  );

CREATE POLICY "Users or admins can delete comments" ON public.video_comments
  FOR DELETE TO authenticated
  USING (auth.uid() = user_id OR public.is_admin());

-- public.saved_videos policies (private per authenticated user)
DROP POLICY IF EXISTS "Users can view own saved videos" ON public.saved_videos;
DROP POLICY IF EXISTS "Users can save active videos" ON public.saved_videos;
DROP POLICY IF EXISTS "Users can unsave own videos" ON public.saved_videos;

CREATE POLICY "Users can view own saved videos" ON public.saved_videos
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id OR public.is_admin());

CREATE POLICY "Users can save active videos" ON public.saved_videos
  FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.videos v
      WHERE v.id = video_id
        AND v.is_active = true
    )
  );

CREATE POLICY "Users can unsave own videos" ON public.saved_videos
  FOR DELETE TO authenticated
  USING (auth.uid() = user_id OR public.is_admin());

-- public.video_shares policies (strict user binding; guests may share with user_id IS NULL)
DROP POLICY IF EXISTS "Users or admins can view own share records" ON public.video_shares;
DROP POLICY IF EXISTS "Shoppers can record shares on active videos" ON public.video_shares;

CREATE POLICY "Users or admins can view own share records" ON public.video_shares
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id OR public.is_admin());

CREATE POLICY "Shoppers can record shares on active videos" ON public.video_shares
  FOR INSERT TO anon, authenticated
  WITH CHECK (
    (user_id IS NULL OR auth.uid() = user_id)
    AND EXISTS (
      SELECT 1 FROM public.videos v
      WHERE v.id = video_id
        AND v.is_active = true
    )
  );

-- 8. Explicit Grants (RLS strictly enforced)
GRANT SELECT ON public.videos TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.videos TO authenticated;
GRANT ALL ON public.videos TO service_role;

GRANT SELECT ON public.video_likes TO anon, authenticated;
GRANT INSERT, DELETE ON public.video_likes TO authenticated;
GRANT ALL ON public.video_likes TO service_role;

GRANT SELECT ON public.video_comments TO anon, authenticated;
GRANT INSERT, DELETE ON public.video_comments TO authenticated;
GRANT ALL ON public.video_comments TO service_role;

GRANT SELECT, INSERT, DELETE ON public.saved_videos TO authenticated;
GRANT ALL ON public.saved_videos TO service_role;

GRANT INSERT ON public.video_shares TO anon, authenticated;
GRANT SELECT ON public.video_shares TO authenticated;
GRANT ALL ON public.video_shares TO service_role;

-- 9. Supabase Storage Buckets: shopcart-videos (primary) & product-videos (legacy compatibility)
--    Public read, Admin-only upload/update/delete
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  (
    'shopcart-videos',
    'shopcart-videos',
    true,
    157286400, -- 150 MB limit (150 * 1024 * 1024 bytes, inclusive)
    ARRAY['video/mp4', 'video/webm', 'video/quicktime']
  ),
  (
    'product-videos',
    'product-videos',
    true,
    157286400, -- 150 MB limit (150 * 1024 * 1024 bytes, inclusive)
    ARRAY['video/mp4', 'video/webm', 'video/quicktime']
  )
ON CONFLICT (id) DO UPDATE SET
  public = true,
  file_size_limit = 157286400,
  allowed_mime_types = ARRAY['video/mp4', 'video/webm', 'video/quicktime'];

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

DROP POLICY IF EXISTS "Public Read Product Videos" ON storage.objects;
CREATE POLICY "Public Read Product Videos"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'product-videos');

DROP POLICY IF EXISTS "Admin Upload Product Videos" ON storage.objects;
CREATE POLICY "Admin Upload Product Videos"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'product-videos'
    AND public.is_admin()
  );

DROP POLICY IF EXISTS "Admin Update Product Videos" ON storage.objects;
CREATE POLICY "Admin Update Product Videos"
  ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id = 'product-videos'
    AND public.is_admin()
  )
  WITH CHECK (
    bucket_id = 'product-videos'
    AND public.is_admin()
  );

DROP POLICY IF EXISTS "Admin Delete Product Videos" ON storage.objects;
CREATE POLICY "Admin Delete Product Videos"
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'product-videos'
    AND public.is_admin()
  );

-- 10. Reload Supabase PostgREST schema cache immediately
NOTIFY pgrst, 'reload schema';
