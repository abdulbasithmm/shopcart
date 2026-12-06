import { PromoPlacement, StorefrontPromoItem } from '../types';
import { getAuthHeaders, isSupabaseConfigured, supabase } from '../lib/supabase';
import { DEFAULT_AD_POSTERS, DEFAULT_HERO_BANNERS } from '../data/storefrontPromos';

export interface StorefrontPromosResponse {
  banners: StorefrontPromoItem[];
  posters: StorefrontPromoItem[];
  promos: StorefrontPromoItem[];
  storageSource?: 'supabase' | 'local' | 'default';
  migrationPending?: boolean;
}

export async function fetchStorefrontPromos(): Promise<StorefrontPromosResponse> {
  try {
    const res = await fetch('/api/promos');
    if (res.ok) {
      const data = await res.json();
      const banners = Array.isArray(data.banners) ? data.banners : [];
      const posters = Array.isArray(data.posters) ? data.posters : [];
      const promos = Array.isArray(data.promos) ? data.promos : [...banners, ...posters];
      return {
        banners: banners.length > 0 ? banners : DEFAULT_HERO_BANNERS,
        posters: posters.length > 0 ? posters : DEFAULT_AD_POSTERS,
        promos: promos.length > 0 ? promos : [...DEFAULT_HERO_BANNERS, ...DEFAULT_AD_POSTERS],
        storageSource: data.storageSource || 'local',
      };
    }
  } catch (err) {
    console.warn('Could not fetch storefront promos from API, using defaults:', err);
  }

  return {
    banners: DEFAULT_HERO_BANNERS,
    posters: DEFAULT_AD_POSTERS,
    promos: [...DEFAULT_HERO_BANNERS, ...DEFAULT_AD_POSTERS],
    storageSource: 'default',
  };
}

export async function fetchAdminPromos(): Promise<StorefrontPromosResponse & { error?: string }> {
  try {
    const headers = await getAuthHeaders();
    const res = await fetch('/api/admin/promos', { headers });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        banners: DEFAULT_HERO_BANNERS,
        posters: DEFAULT_AD_POSTERS,
        promos: [...DEFAULT_HERO_BANNERS, ...DEFAULT_AD_POSTERS],
        error: data.error || `HTTP ${res.status}`,
      };
    }
    const banners = Array.isArray(data.banners) ? data.banners : [];
    const posters = Array.isArray(data.posters) ? data.posters : [];
    const promos = Array.isArray(data.promos) ? data.promos : [...banners, ...posters];
    return {
      banners,
      posters,
      promos,
      storageSource: data.storageSource,
      migrationPending: Boolean(data.migrationPending),
    };
  } catch (err: any) {
    return {
      banners: DEFAULT_HERO_BANNERS,
      posters: DEFAULT_AD_POSTERS,
      promos: [...DEFAULT_HERO_BANNERS, ...DEFAULT_AD_POSTERS],
      error: err?.message || 'Could not load promos.',
    };
  }
}

export interface SavePromoPayload {
  placement: PromoPlacement;
  title: string;
  imageUrl: string;
  productId?: string | null;
  category?: string | null;
  fit?: 'cover' | 'ambient-contain';
  bgClass?: string | null;
  displayOrder?: number;
  isActive?: boolean;
}

export async function createAdminPromo(
  payload: SavePromoPayload
): Promise<{ success: boolean; promo?: StorefrontPromoItem; error?: string }> {
  try {
    const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
    const res = await fetch('/api/admin/promos', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { success: false, error: data.error || `Failed to create item (HTTP ${res.status}).` };
    }
    return { success: true, promo: data.promo };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Network error while creating item.' };
  }
}

export async function updateAdminPromo(
  id: string,
  payload: Partial<SavePromoPayload>
): Promise<{ success: boolean; promo?: StorefrontPromoItem; error?: string }> {
  try {
    const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
    const res = await fetch(`/api/admin/promos/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { success: false, error: data.error || `Failed to update item (HTTP ${res.status}).` };
    }
    return { success: true, promo: data.promo };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Network error while updating item.' };
  }
}

export async function deleteAdminPromo(
  id: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const headers = await getAuthHeaders();
    const res = await fetch(`/api/admin/promos/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { success: false, error: data.error || `Failed to delete item (HTTP ${res.status}).` };
    }
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Network error while deleting item.' };
  }
}

export async function uploadAdminPromoImage(
  file: File,
  placement: PromoPlacement
): Promise<{ url: string; error?: string }> {
  const validMimes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
  const fileExt = (file.name.split('.').pop() || '').toLowerCase();
  const validExts = ['jpg', 'jpeg', 'png', 'webp'];

  if (!validMimes.includes(file.type.toLowerCase()) && !validExts.includes(fileExt)) {
    return {
      url: '',
      error: `Invalid file format (${file.type || fileExt || 'unknown'}). Only JPG, PNG, and WEBP images are allowed.`,
    };
  }

  const maxBytes = 8 * 1024 * 1024;
  if (file.size <= 0 || file.size > maxBytes) {
    const sizeMB = (file.size / (1024 * 1024)).toFixed(1);
    return {
      url: '',
      error:
        file.size <= 0
          ? 'Selected image file is empty.'
          : `Image is too large (${sizeMB} MB). Maximum size is 8 MB.`,
    };
  }

  const resolvedMime = validMimes.includes(file.type.toLowerCase())
    ? file.type.toLowerCase()
    : fileExt === 'png'
      ? 'image/png'
      : fileExt === 'webp'
        ? 'image/webp'
        : 'image/jpeg';

  // 1. Direct Supabase Storage upload to 'product-images' bucket (promos/ folder)
  if (isSupabaseConfigured()) {
    try {
      const cleanExt = validExts.includes(fileExt) ? fileExt : 'jpg';
      const folder = placement === 'hero_banner' ? 'banners' : 'posters';
      const objectPath = `promos/${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${cleanExt}`;
      const { data: uploadData, error: uploadErr } = await supabase.storage
        .from('product-images')
        .upload(objectPath, file, {
          cacheControl: '3600',
          upsert: true,
          contentType: resolvedMime,
        });

      if (!uploadErr && uploadData?.path) {
        const { data: pubData } = supabase.storage
          .from('product-images')
          .getPublicUrl(uploadData.path);
        if (pubData?.publicUrl) {
          return { url: pubData.publicUrl };
        }
      }
    } catch {
      // Fall through to authenticated server upload
    }
  }

  // 2. Authenticated server upload (Supabase Storage admin client + local disk fallback)
  try {
    const base64Data = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Failed to read selected image file.'));
      reader.readAsDataURL(file);
    });

    const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
    const res = await fetch('/api/admin/promos/upload-image', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        fileName: file.name,
        contentType: resolvedMime,
        base64Data,
        placement,
      }),
    });

    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.success && typeof data.url === 'string' && data.url) {
      return { url: data.url };
    }
    return {
      url: '',
      error: data?.error || `Upload failed (HTTP ${res.status}).`,
    };
  } catch (err: any) {
    return {
      url: '',
      error: err?.message || 'Unexpected error uploading image.',
    };
  }
}
