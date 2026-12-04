-- ==============================================================================
-- SHOPCART – INSTAGRAM REELS PRODUCT VIDEOS MIGRATION (NON-DESTRUCTIVE)
-- ==============================================================================
-- Extends public.videos with display_order for ordered Instagram Reel showcases.
-- Preserves all existing tables, products, customers, authentication, and RLS.
-- Does NOT create or require video file storage uploads.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.videos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title TEXT NOT NULL,
    description TEXT,
    video_url TEXT NOT NULL,
    thumbnail_url TEXT,
    product_id TEXT REFERENCES public.products(id) ON DELETE SET NULL,
    display_order INTEGER NOT NULL DEFAULT 0,
    likes_count INTEGER NOT NULL DEFAULT 0 CHECK (likes_count >= 0),
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

ALTER TABLE public.videos
    ADD COLUMN IF NOT EXISTS display_order INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_videos_is_active ON public.videos(is_active);
CREATE INDEX IF NOT EXISTS idx_videos_display_order ON public.videos(display_order ASC, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_videos_product_id ON public.videos(product_id);

CREATE TABLE IF NOT EXISTS public.video_likes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    video_id UUID NOT NULL REFERENCES public.videos(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    UNIQUE (video_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_video_likes_video_id ON public.video_likes(video_id);
CREATE INDEX IF NOT EXISTS idx_video_likes_user_id ON public.video_likes(user_id);

ALTER TABLE public.videos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can view active videos" ON public.videos;
CREATE POLICY "Public can view active videos" ON public.videos
    FOR SELECT
    USING (is_active = true OR public.is_admin());

DROP POLICY IF EXISTS "Admins manage videos" ON public.videos;
CREATE POLICY "Admins manage videos" ON public.videos
    FOR ALL TO authenticated
    USING (public.is_admin())
    WITH CHECK (public.is_admin());

ALTER TABLE public.video_likes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can count video likes" ON public.video_likes;
CREATE POLICY "Public can count video likes" ON public.video_likes
    FOR SELECT
    USING (true);

DROP POLICY IF EXISTS "Authenticated users can like videos once" ON public.video_likes;
CREATE POLICY "Authenticated users can like videos once" ON public.video_likes
    FOR INSERT TO authenticated
    WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Authenticated users can unlike own likes" ON public.video_likes;
CREATE POLICY "Authenticated users can unlike own likes" ON public.video_likes
    FOR DELETE TO authenticated
    USING (auth.uid() = user_id OR public.is_admin());

GRANT SELECT ON public.videos TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.videos TO authenticated;
GRANT ALL ON public.videos TO service_role;

GRANT SELECT ON public.video_likes TO anon, authenticated;
GRANT INSERT, DELETE ON public.video_likes TO authenticated;
GRANT ALL ON public.video_likes TO service_role;
