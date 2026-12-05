import { VideoComment, VideoItem } from '../types';
import { getAuthHeaders, supabase } from '../lib/supabase';
import { parseCleanVideoUrl } from '../utils/videoSource';

export async function fetchDemoVideos(): Promise<{ videos: VideoItem[]; migrationPending?: boolean }> {
  try {
    const headers = await getAuthHeaders();
    const res = await fetch('/api/videos', { headers });
    if (res.ok) {
      const data = await res.json();
      return {
        videos: Array.isArray(data.videos) ? data.videos : [],
        migrationPending: Boolean(data.migrationPending),
      };
    }
  } catch (err) {
    console.warn('Could not load product videos from API:', err);
  }
  return { videos: [] };
}

export async function fetchSavedVideos(): Promise<{
  videos: VideoItem[];
  migrationPending?: boolean;
  requiresAuth?: boolean;
  error?: string;
}> {
  try {
    const headers = await getAuthHeaders();
    if (!headers.Authorization) {
      return { videos: [], requiresAuth: true };
    }
    const res = await fetch('/api/videos/saved', { headers });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        videos: [],
        requiresAuth: res.status === 401,
        error: data.error || `HTTP ${res.status}`,
      };
    }
    return {
      videos: Array.isArray(data.videos) ? data.videos : [],
      migrationPending: Boolean(data.migrationPending),
    };
  } catch (err: any) {
    return { videos: [], error: err?.message || 'Could not load saved videos.' };
  }
}

export async function toggleVideoLike(
  videoId: string
): Promise<{ success: boolean; liked?: boolean; likesCount?: number; error?: string; requiresAuth?: boolean }> {
  try {
    const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
    if (!headers.Authorization) {
      return { success: false, requiresAuth: true, error: 'Please sign in to like product videos.' };
    }

    const res = await fetch(`/api/videos/${encodeURIComponent(videoId)}/like`, {
      method: 'POST',
      headers,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        success: false,
        requiresAuth: res.status === 401,
        error: data.error || 'Failed to update like.',
      };
    }
    return {
      success: true,
      liked: Boolean(data.liked),
      likesCount: Number(data.likesCount ?? 0),
    };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Network error while updating like.' };
  }
}

export async function toggleVideoSave(
  videoId: string
): Promise<{
  success: boolean;
  saved?: boolean;
  savesCount?: number;
  error?: string;
  requiresAuth?: boolean;
  migrationPending?: boolean;
}> {
  try {
    const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
    if (!headers.Authorization) {
      return { success: false, requiresAuth: true, error: 'Please sign in to save product videos.' };
    }

    const res = await fetch(`/api/videos/${encodeURIComponent(videoId)}/save`, {
      method: 'POST',
      headers,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        success: false,
        requiresAuth: res.status === 401,
        migrationPending: data.code === 'SAVED_VIDEOS_MIGRATION_REQUIRED',
        error: data.error || 'Failed to update saved video.',
      };
    }
    return {
      success: true,
      saved: Boolean(data.saved),
      savesCount: typeof data.savesCount === 'number' ? data.savesCount : undefined,
    };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Network error while saving video.' };
  }
}

export async function recordVideoShare(
  videoId: string,
  channel: 'native' | 'copy' | 'whatsapp' | 'telegram' | 'facebook' | 'x' | 'email' | 'modal' = 'native'
): Promise<{ success: boolean; sharesCount?: number; migrationPending?: boolean; error?: string }> {
  try {
    const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
    const res = await fetch(`/api/videos/${encodeURIComponent(videoId)}/share`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ channel }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        success: false,
        migrationPending: data.code === 'SHARES_MIGRATION_REQUIRED',
        error: data.error || `HTTP ${res.status}`,
      };
    }
    return {
      success: true,
      sharesCount: typeof data.sharesCount === 'number' ? data.sharesCount : undefined,
    };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Network error while recording share.' };
  }
}

export async function fetchVideoComments(
  videoId: string
): Promise<{ comments: VideoComment[]; migrationPending?: boolean; error?: string }> {
  try {
    const headers = await getAuthHeaders();
    const res = await fetch(`/api/videos/${encodeURIComponent(videoId)}/comments`, { headers });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { comments: [], error: data.error || `HTTP ${res.status}` };
    }
    return {
      comments: Array.isArray(data.comments) ? data.comments : [],
      migrationPending: Boolean(data.migrationPending),
    };
  } catch (err: any) {
    return { comments: [], error: err?.message || 'Could not load comments.' };
  }
}

export async function createVideoComment(
  videoId: string,
  commentText: string
): Promise<{
  success: boolean;
  comment?: VideoComment;
  commentsCount?: number;
  error?: string;
  requiresAuth?: boolean;
  migrationPending?: boolean;
}> {
  const trimmed = String(commentText || '').trim();
  if (!trimmed) {
    return { success: false, error: 'Please write a comment before posting.' };
  }
  if (trimmed.length > 500) {
    return { success: false, error: 'Comments must be 500 characters or fewer.' };
  }

  try {
    const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
    if (!headers.Authorization) {
      return { success: false, requiresAuth: true, error: 'Please sign in to post a comment.' };
    }

    const res = await fetch(`/api/videos/${encodeURIComponent(videoId)}/comments`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ commentText: trimmed }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        success: false,
        requiresAuth: res.status === 401,
        migrationPending: data.code === 'COMMENTS_MIGRATION_REQUIRED',
        error: data.error || 'Failed to post comment.',
      };
    }
    return {
      success: true,
      comment: data.comment,
      commentsCount: Number(data.commentsCount ?? 0),
    };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Network error while posting comment.' };
  }
}

export async function deleteVideoComment(
  videoId: string,
  commentId: string
): Promise<{ success: boolean; commentsCount?: number; error?: string; requiresAuth?: boolean }> {
  try {
    const headers = await getAuthHeaders();
    if (!headers.Authorization) {
      return { success: false, requiresAuth: true, error: 'Please sign in to delete your comment.' };
    }

    const res = await fetch(
      `/api/videos/${encodeURIComponent(videoId)}/comments/${encodeURIComponent(commentId)}`,
      {
        method: 'DELETE',
        headers,
      }
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        success: false,
        requiresAuth: res.status === 401,
        error: data.error || 'Failed to delete comment.',
      };
    }
    return {
      success: true,
      commentsCount: Number(data.commentsCount ?? 0),
    };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Network error while deleting comment.' };
  }
}

export async function fetchAdminVideos(): Promise<{ videos: VideoItem[]; migrationPending?: boolean; error?: string }> {
  try {
    const headers = await getAuthHeaders();
    const res = await fetch('/api/admin/videos', { headers });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { videos: [], error: data.error || `Server returned HTTP ${res.status}` };
    }
    return {
      videos: Array.isArray(data.videos) ? data.videos : [],
      migrationPending: Boolean(data.migrationPending),
    };
  } catch (err: any) {
    return { videos: [], error: err?.message || 'Failed to load admin videos.' };
  }
}

export async function createAdminVideo(input: {
  title: string;
  description?: string;
  videoUrl: string;
  thumbnailUrl?: string | null;
  productId?: string | null;
  displayOrder?: number;
  isActive?: boolean;
}): Promise<{ success: boolean; video?: VideoItem; error?: string }> {
  const parsed = parseCleanVideoUrl(input.videoUrl);
  if ('error' in parsed) {
    return { success: false, error: parsed.error };
  }

  try {
    const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
    const res = await fetch('/api/admin/videos', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        ...input,
        videoUrl: parsed.canonicalUrl,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { success: false, error: data.error || `HTTP ${res.status}` };
    }
    return { success: true, video: data.video };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to save product video.' };
  }
}

export async function updateAdminVideo(
  videoId: string,
  updates: Partial<{
    title: string;
    description: string;
    videoUrl: string;
    thumbnailUrl: string | null;
    productId: string | null;
    displayOrder: number;
    isActive: boolean;
  }>
): Promise<{ success: boolean; video?: VideoItem; error?: string }> {
  const payload = { ...updates };
  if (payload.videoUrl !== undefined) {
    const parsed = parseCleanVideoUrl(payload.videoUrl);
    if ('error' in parsed) {
      return { success: false, error: parsed.error };
    }
    payload.videoUrl = parsed.canonicalUrl;
  }

  try {
    const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
    const res = await fetch(`/api/admin/videos/${encodeURIComponent(videoId)}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { success: false, error: data.error || `HTTP ${res.status}` };
    }
    return { success: true, video: data.video };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to update product video.' };
  }
}

export async function deleteAdminVideo(videoId: string): Promise<{ success: boolean; error?: string }> {
  try {
    const headers = await getAuthHeaders();
    const res = await fetch(`/api/admin/videos/${encodeURIComponent(videoId)}`, {
      method: 'DELETE',
      headers,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { success: false, error: data.error || `HTTP ${res.status}` };
    }
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to delete product video.' };
  }
}

const ALLOWED_VIDEO_MIMES = new Set(['video/mp4', 'video/webm', 'video/quicktime']);
export const MAX_ADMIN_VIDEO_MB = 150;
export const MAX_ADMIN_VIDEO_BYTES = MAX_ADMIN_VIDEO_MB * 1024 * 1024; // 150 MB (157,286,400 bytes, inclusive)

function inferVideoContentType(file: Pick<File, 'name' | 'type'>): string {
  const mime = String(file.type || '').toLowerCase().trim();
  if (ALLOWED_VIDEO_MIMES.has(mime)) return mime;
  const lowerName = String(file.name || '').toLowerCase();
  if (lowerName.endsWith('.mp4') || lowerName.endsWith('.m4v')) return 'video/mp4';
  if (lowerName.endsWith('.webm')) return 'video/webm';
  if (lowerName.endsWith('.mov')) return 'video/quicktime';
  return mime;
}

export function validateAdminVideoFile(
  file: Pick<File, 'name' | 'type' | 'size'>
): { valid: true; contentType: string } | { valid: false; error: string } {
  const contentType = inferVideoContentType(file);
  if (!ALLOWED_VIDEO_MIMES.has(contentType)) {
    return {
      valid: false,
      error: 'Unsupported video format. Please upload an MP4 (recommended), WebM, or MOV video file.',
    };
  }
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return {
      valid: false,
      error: 'Video file cannot be empty.',
    };
  }
  if (file.size > MAX_ADMIN_VIDEO_BYTES) {
    return {
      valid: false,
      error: `Video file size must be ${MAX_ADMIN_VIDEO_MB} MB or less.`,
    };
  }
  return { valid: true, contentType };
}

function uploadFileViaSignedXhr(
  signedUrl: string,
  file: File,
  contentType: string,
  onProgress?: (percent: number) => void
): Promise<{ ok: boolean; error?: string }> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', signedUrl, true);
    xhr.setRequestHeader('Content-Type', contentType);
    xhr.setRequestHeader('x-upsert', 'false');

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && evt.total > 0) {
        const pct = Math.min(99, Math.max(1, Math.round((evt.loaded / evt.total) * 100)));
        onProgress?.(pct);
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.(100);
        resolve({ ok: true });
      } else {
        let msg = `Storage upload failed (HTTP ${xhr.status}).`;
        try {
          const parsed = JSON.parse(xhr.responseText || '{}');
          if (parsed?.message || parsed?.error) {
            msg = String(parsed.message || parsed.error);
          }
        } catch {
          // keep default message
        }
        const lower = msg.toLowerCase();
        if (xhr.status === 413 || lower.includes('maximum allowed size') || lower.includes('payload too large')) {
          msg =
            "Supabase Storage rejected this file size. Run supabase/shopcart_videos_storage_migration.sql (sets 150 MB bucket limit) and ensure your Supabase project's global Storage upload limit is at least 150 MB.";
        }
        resolve({ ok: false, error: msg });
      }
    };

    xhr.onerror = () => {
      resolve({ ok: false, error: 'Network error while uploading video to storage.' });
    };

    xhr.send(file);
  });
}

export async function uploadAdminVideoFile(
  file: File,
  onProgress?: (percent: number) => void
): Promise<{ success: boolean; url?: string; path?: string; error?: string }> {
  const validation = validateAdminVideoFile(file);
  if ('error' in validation) {
    return {
      success: false,
      error: validation.error,
    };
  }
  const { contentType } = validation;

  try {
    onProgress?.(5);
    const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
    if (!headers.Authorization) {
      return { success: false, error: 'Admin sign-in is required to upload videos.' };
    }

    const initRes = await fetch('/api/admin/videos/upload-url', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        fileName: file.name,
        contentType,
        fileSize: file.size,
      }),
    });
    const initData = await initRes.json().catch(() => ({}));
    if (!initRes.ok || !initData?.success) {
      return {
        success: false,
        error: initData?.error || `Could not prepare video upload (HTTP ${initRes.status}).`,
      };
    }

    onProgress?.(12);

    if (initData.mode === 'signed' && initData.signedUrl) {
      const putResult = await uploadFileViaSignedXhr(
        initData.signedUrl,
        file,
        contentType,
        onProgress
      );
      if (!putResult.ok) {
        return { success: false, error: putResult.error || 'Video upload failed.' };
      }
      return {
        success: true,
        url: initData.publicUrl,
        path: initData.path,
      };
    }

    onProgress?.(30);
    const targetBucket = initData.bucket || 'shopcart-videos';
    const { data: uploaded, error: uploadErr } = await supabase.storage
      .from(targetBucket)
      .upload(initData.path, file, {
        cacheControl: '3600',
        upsert: false,
        contentType,
      });

    if (uploadErr || !uploaded?.path) {
      const msg = uploadErr?.message || 'Failed to upload video to Supabase Storage.';
      const lowerMsg = msg.toLowerCase();
      if (lowerMsg.includes('maximum allowed size') || lowerMsg.includes('payload too large') || lowerMsg.includes('413')) {
        return {
          success: false,
          error:
            "Supabase Storage rejected this file size. Run supabase/shopcart_videos_storage_migration.sql (sets 150 MB bucket limit) and ensure your Supabase project's global Storage upload limit is at least 150 MB.",
        };
      }
      if (
        lowerMsg.includes('bucket') ||
        lowerMsg.includes('not found') ||
        lowerMsg.includes('row-level security') ||
        lowerMsg.includes('policy')
      ) {
        return {
          success: false,
          error:
            "Supabase Storage bucket 'shopcart-videos' or its admin upload policy is not configured yet. Run supabase/shopcart_videos_storage_migration.sql in Supabase SQL Editor and retry.",
        };
      }
      return { success: false, error: msg };
    }

    onProgress?.(100);
    const { data: pub } = supabase.storage
      .from(targetBucket)
      .getPublicUrl(uploaded.path);

    return {
      success: true,
      url: pub?.publicUrl || initData.publicUrl,
      path: uploaded.path,
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Unexpected error while uploading video.',
    };
  }
}
