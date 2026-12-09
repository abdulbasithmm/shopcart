import { DigitalCategory, DigitalProduct } from '../types';
import { getAuthHeaders, isSupabaseConfigured, supabase } from '../lib/supabase';
import {
  DEFAULT_DIGITAL_CATEGORIES,
  DEFAULT_DIGITAL_PRODUCTS,
} from '../data/digitalStoreDefaults';

export interface DigitalCatalogResponse {
  categories: DigitalCategory[];
  products: DigitalProduct[];
  storageSource?: 'supabase' | 'local' | 'default';
  migrationPending?: boolean;
  error?: string;
}

export async function fetchDigitalCatalog(): Promise<DigitalCatalogResponse> {
  try {
    const res = await fetch('/api/digital');
    if (res.ok) {
      const data = await res.json();
      const categories = Array.isArray(data.categories) ? data.categories : [];
      const products = Array.isArray(data.products) ? data.products : [];
      if (categories.length > 0 || products.length > 0) {
        return {
          categories,
          products,
          storageSource: data.storageSource || 'local',
        };
      }
    }
  } catch (err) {
    console.warn('Could not fetch digital catalog from API, using defaults:', err);
  }

  return {
    categories: DEFAULT_DIGITAL_CATEGORIES,
    products: DEFAULT_DIGITAL_PRODUCTS,
    storageSource: 'default',
  };
}

export async function fetchDigitalProductById(id: string): Promise<DigitalProduct | null> {
  try {
    const res = await fetch(`/api/digital/products/${encodeURIComponent(id)}`);
    if (res.ok) {
      const data = await res.json();
      if (data?.product) return data.product;
    }
  } catch (err) {
    console.warn('Could not fetch digital product detail from API:', err);
  }
  return DEFAULT_DIGITAL_PRODUCTS.find((p) => p.id === id || p.slug === id) || null;
}

export async function fetchAdminDigitalCatalog(): Promise<DigitalCatalogResponse> {
  try {
    const headers = await getAuthHeaders();
    const res = await fetch('/api/admin/digital', { headers });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        categories: DEFAULT_DIGITAL_CATEGORIES,
        products: DEFAULT_DIGITAL_PRODUCTS,
        error: data.error || `HTTP ${res.status}`,
      };
    }
    return {
      categories: Array.isArray(data.categories) ? data.categories : [],
      products: Array.isArray(data.products) ? data.products : [],
      storageSource: data.storageSource,
      migrationPending: Boolean(data.migrationPending),
    };
  } catch (err: any) {
    return {
      categories: DEFAULT_DIGITAL_CATEGORIES,
      products: DEFAULT_DIGITAL_PRODUCTS,
      error: err?.message || 'Could not load digital catalog.',
    };
  }
}

export async function createAdminDigitalCategory(payload: {
  name: string;
  description?: string;
  displayOrder?: number;
  isActive?: boolean;
}): Promise<{ success: boolean; category?: DigitalCategory; error?: string }> {
  try {
    const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
    const res = await fetch('/api/admin/digital/categories', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { success: false, error: data.error || `HTTP ${res.status}` };
    }
    return { success: true, category: data.category };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Network error creating category.' };
  }
}

export async function updateAdminDigitalCategory(
  id: string,
  payload: Partial<{ name: string; description: string; displayOrder: number; isActive: boolean }>
): Promise<{ success: boolean; category?: DigitalCategory; error?: string }> {
  try {
    const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
    const res = await fetch(`/api/admin/digital/categories/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { success: false, error: data.error || `HTTP ${res.status}` };
    }
    return { success: true, category: data.category };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Network error updating category.' };
  }
}

export async function deleteAdminDigitalCategory(
  id: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const headers = await getAuthHeaders();
    const res = await fetch(`/api/admin/digital/categories/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { success: false, error: data.error || `HTTP ${res.status}` };
    }
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Network error deleting category.' };
  }
}

export interface SaveDigitalProductPayload {
  title: string;
  categoryId: string;
  categoryName?: string;
  tagline?: string;
  shortDescription: string;
  fullDescription?: string;
  price: number;
  originalPrice?: number;
  coverImage: string;
  previewImages?: string[];
  fileFormat: string;
  fileSize?: string;
  version?: string;
  compatibility?: string;
  licenseType?: string;
  deliveryNote?: string;
  purchaseUrl?: string;
  previewSummary?: string;
  includedFiles?: string[];
  previewHighlights?: string[];
  isFeatured?: boolean;
  isActive?: boolean;
  displayOrder?: number;
}

export async function createAdminDigitalProduct(
  payload: SaveDigitalProductPayload
): Promise<{ success: boolean; product?: DigitalProduct; error?: string }> {
  try {
    const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
    const res = await fetch('/api/admin/digital/products', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { success: false, error: data.error || `HTTP ${res.status}` };
    }
    return { success: true, product: data.product };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Network error creating digital product.' };
  }
}

export async function updateAdminDigitalProduct(
  id: string,
  payload: Partial<SaveDigitalProductPayload>
): Promise<{ success: boolean; product?: DigitalProduct; error?: string }> {
  try {
    const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
    const res = await fetch(`/api/admin/digital/products/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { success: false, error: data.error || `HTTP ${res.status}` };
    }
    return { success: true, product: data.product };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Network error updating digital product.' };
  }
}

export async function deleteAdminDigitalProduct(
  id: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const headers = await getAuthHeaders();
    const res = await fetch(`/api/admin/digital/products/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { success: false, error: data.error || `HTTP ${res.status}` };
    }
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Network error deleting digital product.' };
  }
}

export async function uploadAdminDigitalCoverImage(
  file: File
): Promise<{ url: string; error?: string }> {
  const validMimes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
  const fileExt = (file.name.split('.').pop() || '').toLowerCase();
  const validExts = ['jpg', 'jpeg', 'png', 'webp'];

  if (!validMimes.includes(file.type.toLowerCase()) && !validExts.includes(fileExt)) {
    return { url: '', error: 'Only JPG, PNG, and WEBP images are supported.' };
  }

  const maxBytes = 8 * 1024 * 1024;
  if (file.size <= 0 || file.size > maxBytes) {
    return { url: '', error: 'Image must be between 1 byte and 8 MB.' };
  }

  const resolvedMime = validMimes.includes(file.type.toLowerCase())
    ? file.type.toLowerCase()
    : fileExt === 'png'
      ? 'image/png'
      : fileExt === 'webp'
        ? 'image/webp'
        : 'image/jpeg';

  if (isSupabaseConfigured()) {
    try {
      const cleanExt = validExts.includes(fileExt) ? fileExt : 'jpg';
      const objectPath = `digital/covers/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${cleanExt}`;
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
        if (pubData?.publicUrl) return { url: pubData.publicUrl };
      }
    } catch {
      // Fall through to server upload
    }
  }

  try {
    const base64Data = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Failed to read selected image file.'));
      reader.readAsDataURL(file);
    });

    const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
    const res = await fetch('/api/admin/digital/upload-image', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        fileName: file.name,
        contentType: resolvedMime,
        base64Data,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.success && typeof data.url === 'string' && data.url) {
      return { url: data.url };
    }
    return { url: '', error: data?.error || `Upload failed (HTTP ${res.status}).` };
  } catch (err: any) {
    return { url: '', error: err?.message || 'Unexpected error uploading cover image.' };
  }
}
