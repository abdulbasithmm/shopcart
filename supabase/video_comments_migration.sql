-- ==============================================================================
-- SHOPCART – LOCAL VIDEO COMMENTS MIGRATION (NON-DESTRUCTIVE, IDEMPOTENT)
-- ==============================================================================
-- Adds persistent local customer comments for Shopcart product videos
-- (public.video_comments) and keeps public.videos.comments_count synchronized.
--
-- Guarantees:
-- - Non-destructive: preserves existing public.videos, public.video_likes,
--   public.products, public.profiles, and all existing data.
-- - Enforces Row Level Security (RLS):
--     * Public users can read comments on active published videos.
--     * Authenticated users can insert their own validated comments (1–500 chars).
--     * Comment authors and administrators can delete comments.
-- - Reloads Supabase PostgREST schema cache via NOTIFY pgrst, 'reload schema'.
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Ensure public.videos has comments_count column (non-destructive)
ALTER TABLE public.videos
  ADD COLUMN IF NOT EXISTS comments_count INTEGER NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.videos'::regclass
      AND conname = 'videos_comments_count_non_negative'
  ) THEN
    ALTER TABLE public.videos
      ADD CONSTRAINT videos_comments_count_non_negative
      CHECK (comments_count >= 0);
  END IF;
END;
$$;

-- 2. Create public.video_comments table if missing
CREATE TABLE IF NOT EXISTS public.video_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  video_id UUID NOT NULL REFERENCES public.videos(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  author_name TEXT NOT NULL CHECK (char_length(trim(author_name)) BETWEEN 1 AND 120),
  comment_text TEXT NOT NULL CHECK (char_length(trim(comment_text)) BETWEEN 1 AND 500),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- Indexes for fast comment feeds and user ownership queries
CREATE INDEX IF NOT EXISTS idx_video_comments_video_id_created_at
  ON public.video_comments(video_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_video_comments_user_id
  ON public.video_comments(user_id);

-- 3. Keep public.videos.comments_count synchronized automatically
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

-- 4. Row Level Security for public.video_comments (NEVER disable RLS)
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

-- 5. Table grants (RLS remains strictly enforced)
GRANT SELECT ON public.video_comments TO anon, authenticated;
GRANT INSERT, DELETE ON public.video_comments TO authenticated;
GRANT ALL ON public.video_comments TO service_role;

-- 6. Reload Supabase PostgREST schema cache immediately
NOTIFY pgrst, 'reload schema';
