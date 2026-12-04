import { VideoComment, VideoItem } from '../types';
import { getAuthHeaders } from '../lib/supabase';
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
