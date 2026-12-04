-- ==============================================================================
-- SHOPCART – INSTAGRAM REELS PRODUCT VIDEOS MIGRATION (NON-DESTRUCTIVE, IDEMPOTENT)
-- ==============================================================================
-- Creates/upgrades public.videos and public.video_likes for Shopcart's
-- Instagram Reels showcase and Admin Product Videos management.
--
-- Guarantees:
-- - Non-destructive: never drops or recreates existing tables or rows.
-- - Preserves existing products, categories, profiles, likes, and relationships.
-- - Stores Instagram Reels strictly as external HTTP(S) URLs (never video files).
-- - Enforces Row Level Security using existing public.profiles role = 'admin'.
-- - Reloads Supabase PostgREST schema cache via NOTIFY pgrst, 'reload schema'.
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Ensure authoritative admin helper exists (matches supabase/schema.sql)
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

-- 2. Create public.videos table if missing (non-destructive)
CREATE TABLE IF NOT EXISTS public.videos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    video_url TEXT NOT NULL,
    thumbnail_url TEXT,
    product_id TEXT REFERENCES public.products(id) ON DELETE SET NULL,
    display_order INTEGER NOT NULL DEFAULT 0 CHECK (display_order >= 0),
    likes_count INTEGER NOT NULL DEFAULT 0 CHECK (likes_count >= 0),
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- Idempotently ensure all expected columns exist if public.videos already existed
ALTER TABLE public.videos ADD COLUMN IF NOT EXISTS title TEXT;
ALTER TABLE public.videos ADD COLUMN IF NOT EXISTS description TEXT DEFAULT '';
ALTER TABLE public.videos ADD COLUMN IF NOT EXISTS video_url TEXT;
ALTER TABLE public.videos ADD COLUMN IF NOT EXISTS thumbnail_url TEXT;
ALTER TABLE public.videos ADD COLUMN IF NOT EXISTS product_id TEXT;
ALTER TABLE public.videos ADD COLUMN IF NOT EXISTS display_order INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.videos ADD COLUMN IF NOT EXISTS likes_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.videos ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE public.videos ADD COLUMN IF NOT EXISTS created_by UUID;
ALTER TABLE public.videos ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now());
ALTER TABLE public.videos ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now());

-- Idempotently ensure foreign keys & constraints exist on public.videos
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.videos'::regclass
          AND contype = 'f'
          AND conname = 'videos_product_id_fkey'
    ) THEN
        ALTER TABLE public.videos
            ADD CONSTRAINT videos_product_id_fkey
            FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE SET NULL;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.videos'::regclass
          AND contype = 'f'
          AND conname = 'videos_created_by_fkey'
    ) THEN
        ALTER TABLE public.videos
            ADD CONSTRAINT videos_created_by_fkey
            FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.videos'::regclass
          AND conname = 'videos_video_url_http_check'
    ) THEN
        ALTER TABLE public.videos
            ADD CONSTRAINT videos_video_url_http_check
            CHECK (video_url ~* '^https?://');
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.videos'::regclass
          AND conname = 'videos_thumbnail_url_http_check'
    ) THEN
        ALTER TABLE public.videos
            ADD CONSTRAINT videos_thumbnail_url_http_check
            CHECK (thumbnail_url IS NULL OR thumbnail_url ~* '^https?://');
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.videos'::regclass
          AND conname = 'videos_display_order_non_negative'
    ) THEN
        ALTER TABLE public.videos
            ADD CONSTRAINT videos_display_order_non_negative
            CHECK (display_order >= 0);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.videos'::regclass
          AND conname = 'videos_likes_count_non_negative'
    ) THEN
        ALTER TABLE public.videos
            ADD CONSTRAINT videos_likes_count_non_negative
            CHECK (likes_count >= 0);
    END IF;
END;
$$;

-- Indexes for fast active storefront feed, ordering, and product lookups
CREATE INDEX IF NOT EXISTS idx_videos_is_active ON public.videos(is_active);
CREATE INDEX IF NOT EXISTS idx_videos_display_order ON public.videos(display_order ASC, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_videos_created_at ON public.videos(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_videos_product_id ON public.videos(product_id);

-- 3. Create public.video_likes table if missing (preserves persistent likes)
CREATE TABLE IF NOT EXISTS public.video_likes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    video_id UUID NOT NULL REFERENCES public.videos(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    UNIQUE (video_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_video_likes_video_id ON public.video_likes(video_id);
CREATE INDEX IF NOT EXISTS idx_video_likes_user_id ON public.video_likes(user_id);

-- 4. Keep updated_at current automatically on public.videos
CREATE OR REPLACE FUNCTION public.touch_videos_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    NEW.updated_at = timezone('utc'::text, now());
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS set_videos_updated_at ON public.videos;
CREATE TRIGGER set_videos_updated_at
    BEFORE UPDATE ON public.videos
    FOR EACH ROW
    EXECUTE FUNCTION public.touch_videos_updated_at();

-- 5. Keep public.videos.likes_count synchronized whenever public.video_likes changes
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
            SELECT COUNT(*)::INTEGER
            FROM public.video_likes vl
            WHERE vl.video_id = v_target_video_id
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

-- 6. Row Level Security for public.videos (NEVER disable RLS)
ALTER TABLE public.videos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can view active videos" ON public.videos;
DROP POLICY IF EXISTS "Admins manage videos" ON public.videos;
DROP POLICY IF EXISTS "Admins can insert videos" ON public.videos;
DROP POLICY IF EXISTS "Admins can update videos" ON public.videos;
DROP POLICY IF EXISTS "Admins can delete videos" ON public.videos;

-- Public storefront visitors & customers can view active published videos; admins can view all
CREATE POLICY "Public can view active videos" ON public.videos
    FOR SELECT
    USING (is_active = true OR public.is_admin());

-- Only authenticated administrators (public.profiles.role = 'admin') can create, modify, or delete videos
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

-- 7. Row Level Security for public.video_likes
ALTER TABLE public.video_likes ENABLE ROW LEVEL SECURITY;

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

-- 8. Local Video Comments table (public.video_comments) & comments_count sync
ALTER TABLE public.videos
    ADD COLUMN IF NOT EXISTS comments_count INTEGER NOT NULL DEFAULT 0;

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
            SELECT COUNT(*)::INTEGER
            FROM public.video_comments vc
            WHERE vc.video_id = v_target_video_id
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

ALTER TABLE public.video_comments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can read comments on active videos" ON public.video_comments;
DROP POLICY IF EXISTS "Authenticated users can comment on active videos" ON public.video_comments;
DROP POLICY IF EXISTS "Users or admins can delete comments" ON public.video_comments;

CREATE POLICY "Public can read comments on active videos" ON public.video_comments
    FOR SELECT
    USING (
        EXISTS (
            SELECT 1
            FROM public.videos v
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
            SELECT 1
            FROM public.videos v
            WHERE v.id = video_id
              AND v.is_active = true
        )
    );

CREATE POLICY "Users or admins can delete comments" ON public.video_comments
    FOR DELETE TO authenticated
    USING (auth.uid() = user_id OR public.is_admin());

-- 9. Table grants (RLS remains strictly enforced for anon & authenticated roles)
GRANT SELECT ON public.videos TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.videos TO authenticated;
GRANT ALL ON public.videos TO service_role;

GRANT SELECT ON public.video_likes TO anon, authenticated;
GRANT INSERT, DELETE ON public.video_likes TO authenticated;
GRANT ALL ON public.video_likes TO service_role;

GRANT SELECT ON public.video_comments TO anon, authenticated;
GRANT INSERT, DELETE ON public.video_comments TO authenticated;
GRANT ALL ON public.video_comments TO service_role;

-- 10. Reload Supabase PostgREST schema cache immediately
NOTIFY pgrst, 'reload schema';
