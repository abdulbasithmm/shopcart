import { VideoItem } from '../types';
import { getAuthHeaders } from '../lib/supabase';
import { parseInstagramReelUrl, isSafeHttpUrl } from '../utils/instagram';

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
  const parsed = parseInstagramReelUrl(input.videoUrl);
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
    return { success: false, error: err?.message || 'Failed to save Instagram Reel.' };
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
    const parsed = parseInstagramReelUrl(payload.videoUrl);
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

export function getEmbeddableVideoInfo(url: string): {
  type: 'instagram' | 'youtube' | 'vimeo' | 'unavailable';
  src: string;
  canonicalUrl?: string;
} {
  const clean = String(url || '').trim();
  const ig = parseInstagramReelUrl(clean);
  if (ig.valid) {
    return {
      type: 'instagram',
      src: ig.embedUrl,
      canonicalUrl: ig.canonicalUrl,
    };
  }
  const ytMatch = clean.match(
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/
  );
  if (ytMatch && ytMatch[1]) {
    return {
      type: 'youtube',
      src: `https://www.youtube.com/embed/${ytMatch[1]}?rel=0`,
      canonicalUrl: `https://www.youtube.com/watch?v=${ytMatch[1]}`,
    };
  }
  const vimeoMatch = clean.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  if (vimeoMatch && vimeoMatch[1]) {
    return {
      type: 'vimeo',
      src: `https://player.vimeo.com/video/${vimeoMatch[1]}`,
      canonicalUrl: `https://vimeo.com/${vimeoMatch[1]}`,
    };
  }
  return {
    type: 'unavailable',
    src: isSafeHttpUrl(clean) ? clean : '',
    canonicalUrl: isSafeHttpUrl(clean) ? clean : undefined,
  };
}
