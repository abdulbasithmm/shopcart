import { Product } from '../types';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { CATEGORIES } from '../data/mockData';

// Helper to map Supabase database row to domain Product interface
export function mapSupabaseProductToDomain(row: any, inventoryCount?: number): Product {
  let parsedImages: string[] = [];
  if (Array.isArray(row.images) && row.images.length > 0) {
    parsedImages = row.images.filter(Boolean);
  } else if (typeof row.images === 'string' && row.images.trim().startsWith('[')) {
    try {
      const parsed = JSON.parse(row.images);
      if (Array.isArray(parsed)) parsedImages = parsed.filter(Boolean);
    } catch {
      parsedImages = [];
    }
  } else if (Array.isArray(row.specs?._gallery_images) && row.specs._gallery_images.length > 0) {
    parsedImages = row.specs._gallery_images.filter(Boolean);
  } else if (row.image_url) {
    parsedImages = [row.image_url];
  }

  const cleanSpecs: Record<string, string> = {};
  if (row.specs && typeof row.specs === 'object') {
    for (const [k, v] of Object.entries(row.specs)) {
      if (k !== '_gallery_images' && v !== undefined && v !== null) {
        cleanSpecs[k] = String(v);
      }
    }
  }

  const resolvedStock =
    inventoryCount !== undefined && Number.isFinite(Number(inventoryCount))
      ? Number(inventoryCount)
      : 0;

  return {
    id: row.id,
    name: row.name,
    brand: row.brand,
    category: row.category_name || row.category_id || 'General',
    price: Number(row.price),
    originalPrice: Number(row.original_price || row.price),
    gstRate:
      row.gst_rate !== null && row.gst_rate !== undefined && Number.isFinite(Number(row.gst_rate))
        ? Number(row.gst_rate)
        : undefined,
    rating: Number(row.rating || 5.0),
    reviewsCount: Number(row.reviews_count || 0),
    inStock: resolvedStock > 0,
    stockCount: resolvedStock,
    isFeatured: Boolean(row.is_featured),
    isBestSeller: Boolean(row.is_bestseller),
    isSpecialOffer: Boolean(row.is_special_offer),
    isNewArrival: Boolean(row.is_new_arrival),
    isActive: row.is_active !== false,
    sku: row.sku || undefined,
    claimedPercentage: Number(row.claimed_percentage || 0),
    discountPercentage: Number(row.discount_percentage || 0),
    badge: row.badge || undefined,
    shortDescription: row.short_description || '',
    fullDescription: row.full_description || '',
    features: Array.isArray(row.features) ? row.features : [],
    specs: cleanSpecs,
    colors: Array.isArray(row.colors) ? row.colors : [],
    sizes: Array.isArray(row.sizes) ? row.sizes : [],
    visualType: row.visual_type || 'headphones',
    accentColor: row.accent_color || '#e58400',
    tags: Array.isArray(row.tags) ? row.tags : [],
    images: parsedImages,
    image: parsedImages[0] || row.image_url || undefined,
  };
}

export interface FetchProductsFilter {
  category?: string;
  searchQuery?: string;
  minPrice?: number;
  maxPrice?: number;
  sortBy?: 'featured' | 'price-low' | 'price-high' | 'rating' | 'newest';
  inStockOnly?: boolean;
}

export interface CategorySummary {
  id: string;
  name: string;
  slug: string;
  description: string;
  count: number;
  icon: string;
}

/**
 * Merges database categories with canonical Shopcart categories while guaranteeing
 * zero duplicates (case-insensitive by name/id) and preserving all custom DB categories.
 */
export function mergeAndDeduplicateCategories(
  dbCategories: Array<{ id: string; name: string; slug?: string; description?: string; icon?: string }>
): CategorySummary[] {
  const seenNames = new Set<string>();
  const merged: CategorySummary[] = [];

  const pushUnique = (cat: {
    id: string;
    name: string;
    slug?: string;
    description?: string;
    icon?: string;
  }) => {
    const cleanName = String(cat.name || '').trim();
    if (!cleanName) return;
    const key = cleanName.toLowerCase();
    if (seenNames.has(key)) return;
    seenNames.add(key);
    merged.push({
      id: cat.id || cleanName,
      name: cleanName,
      slug: cat.slug || cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      description: cat.description || 'Curated collection',
      count: 0,
      icon: cat.icon || 'LayoutGrid',
    });
  };

  // Preserve DB records first so any custom icon/description/id from Supabase takes priority
  for (const row of dbCategories) {
    pushUnique(row);
  }

  // Ensure all canonical categories are available without creating duplicates
  for (const canonical of CATEGORIES) {
    pushUnique(canonical);
  }

  // Keep 'All Categories' first, followed by alphabetical category list
  const allEntry = merged.find((c) => c.id === 'all' || c.name.toLowerCase() === 'all categories');
  const rest = merged
    .filter((c) => c !== allEntry)
    .sort((a, b) => a.name.localeCompare(b.name));

  return allEntry ? [allEntry, ...rest] : rest;
}

/**
 * Returns only categories that currently contain at least one active product,
 * so empty categories are never displayed unnecessarily on the customer homepage.
 */
export function getActiveHomepageCategories(
  categories: CategorySummary[],
  products: Product[]
): Array<CategorySummary & { productCount: number; sampleProduct: Product }> {
  const result: Array<CategorySummary & { productCount: number; sampleProduct: Product }> = [];
  for (const cat of categories) {
    if (cat.id === 'all' || cat.name.toLowerCase() === 'all categories') continue;
    const catNameLower = cat.name.trim().toLowerCase();
    const catIdLower = cat.id.trim().toLowerCase();
    const matching = products.filter((p) => {
      const pCat = String(p.category || '').trim().toLowerCase();
      return pCat === catNameLower || pCat === catIdLower;
    });
    if (matching.length > 0) {
      result.push({
        ...cat,
        count: matching.length,
        productCount: matching.length,
        sampleProduct: matching[0],
      });
    }
  }
  return result;
}

/**
 * Fetch all categories from Supabase and merge safely with canonical categories (zero duplicates).
 */
export async function fetchCategories(): Promise<CategorySummary[]> {
  if (!isSupabaseConfigured()) {
    return mergeAndDeduplicateCategories([]);
  }

  try {
    const { data, error } = await supabase
      .from('categories')
      .select('*')
      .order('name', { ascending: true });

    if (error || !data || data.length === 0) {
      return mergeAndDeduplicateCategories([]);
    }

    return mergeAndDeduplicateCategories(
      data.map((cat: any) => ({
        id: cat.id,
        name: cat.name,
        slug: cat.slug,
        description: cat.description,
        icon: cat.icon || 'LayoutGrid',
      }))
    );
  } catch (err) {
    console.warn('Unexpected error in fetchCategories:', err);
    return mergeAndDeduplicateCategories([]);
  }
}

/**
 * Fetch real active products strictly from Supabase with relational inventory and filters.
 * Never returns hardcoded demo fallback products.
 */
export async function fetchProducts(filters?: FetchProductsFilter): Promise<{
  products: Product[];
  isFromSupabase: boolean;
}> {
  if (!isSupabaseConfigured()) {
    return { products: [], isFromSupabase: false };
  }

  try {
    const { data, error } = await supabase
      .from('products')
      .select('*, inventory(stock_count)')
      .eq('is_active', true)
      .order('created_at', { ascending: false });

    if (error) {
      console.warn('Supabase products fetch failed:', error.message);
      return { products: [], isFromSupabase: false };
    }

    if (!data || data.length === 0) {
      return { products: [], isFromSupabase: true };
    }

    let mapped: Product[] = data.map((item: any) => {
      const invCount = Array.isArray(item.inventory)
        ? item.inventory[0]?.stock_count
        : item.inventory?.stock_count;
      return mapSupabaseProductToDomain(item, invCount);
    });

    if (filters) {
      if (filters.category && filters.category !== 'all') {
        mapped = mapped.filter(
          (p) => p.category.toLowerCase() === filters.category!.toLowerCase()
        );
      }
      if (filters.searchQuery) {
        const q = filters.searchQuery.toLowerCase();
        mapped = mapped.filter(
          (p) =>
            p.name.toLowerCase().includes(q) ||
            p.brand.toLowerCase().includes(q) ||
            (p.sku && p.sku.toLowerCase().includes(q)) ||
            p.shortDescription.toLowerCase().includes(q) ||
            p.tags.some((t) => t.toLowerCase().includes(q))
        );
      }
      if (filters.minPrice !== undefined) {
        mapped = mapped.filter((p) => p.price >= filters.minPrice!);
      }
      if (filters.maxPrice !== undefined) {
        mapped = mapped.filter((p) => p.price <= filters.maxPrice!);
      }
      if (filters.inStockOnly) {
        mapped = mapped.filter((p) => p.inStock);
      }
      if (filters.sortBy) {
        switch (filters.sortBy) {
          case 'price-low':
            mapped.sort((a, b) => a.price - b.price);
            break;
          case 'price-high':
            mapped.sort((a, b) => b.price - a.price);
            break;
          case 'rating':
            mapped.sort((a, b) => b.rating - a.rating);
            break;
          case 'newest':
            mapped.sort((a, b) => (b.isNewArrival ? 1 : 0) - (a.isNewArrival ? 1 : 0));
            break;
          default:
            mapped.sort((a, b) => (b.isFeatured ? 1 : 0) - (a.isFeatured ? 1 : 0));
        }
      }
    }

    return { products: mapped, isFromSupabase: true };
  } catch (err) {
    console.warn('Error fetching products from Supabase:', err);
    return { products: [], isFromSupabase: false };
  }
}

export interface SearchProductsParams {
  query: string;
  category?: string;
  sortBy?: 'featured' | 'price-low' | 'price-high' | 'rating' | 'newest';
  limit?: number;
  signal?: AbortSignal;
}

/**
 * Live server-side / Supabase product search across active products (name, brand, category, SKU).
 * Avoids loading the full catalog into the browser for search-bar autocomplete.
 */
export async function searchProducts(params: SearchProductsParams): Promise<{
  products: Product[];
  total: number;
}> {
  const cleanQuery = (params.query || '').trim();
  const cleanCategory = params.category && params.category !== 'all' ? params.category.trim() : '';
  const limit = Math.max(1, Math.min(50, params.limit || 24));
  const sortBy = params.sortBy || 'featured';

  // 1. Primary path: server-side /api/products/search endpoint
  try {
    const urlParams = new URLSearchParams();
    if (cleanQuery) urlParams.set('q', cleanQuery);
    if (cleanCategory) urlParams.set('category', cleanCategory);
    urlParams.set('sort', sortBy);
    urlParams.set('limit', String(limit));

    const res = await fetch(`/api/products/search?${urlParams.toString()}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: params.signal,
    });

    if (res.ok) {
      const json = await res.json();
      if (json?.success && Array.isArray(json.products)) {
        const mapped = json.products.map((item: any) => {
          const invCount = Array.isArray(item.inventory)
            ? item.inventory[0]?.stock_count
            : item.inventory?.stock_count;
          return mapSupabaseProductToDomain(item, invCount);
        });
        return { products: mapped, total: Number(json.total ?? mapped.length) };
      }
    }
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      throw err;
    }
  }

  // 2. Fallback: direct targeted Supabase query (never fetches entire catalog)
  if (!isSupabaseConfigured()) {
    return { products: [], total: 0 };
  }

  try {
    const sanitized = cleanQuery.replace(/[,()*%\\'"]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
    const runDirectQuery = (includeSku: boolean) => {
      let qBuilder = supabase
        .from('products')
        .select('*, inventory(stock_count)')
        .eq('is_active', true);

      if (cleanCategory) {
        qBuilder = qBuilder.ilike('category_name', cleanCategory);
      }

      if (sanitized) {
        const pattern = `%${sanitized}%`;
        const clauses = [
          `name.ilike.${pattern}`,
          `brand.ilike.${pattern}`,
          `category_name.ilike.${pattern}`,
        ];
        if (includeSku) clauses.push(`sku.ilike.${pattern}`);
        qBuilder = qBuilder.or(clauses.join(','));
      }

      return qBuilder.order('created_at', { ascending: false }).limit(limit);
    };

    let result = await runDirectQuery(true);
    if (result.error && /sku/i.test(result.error.message || '')) {
      result = await runDirectQuery(false);
    }

    if (result.error || !Array.isArray(result.data)) {
      return { products: [], total: 0 };
    }

    const mapped = result.data.map((item: any) => {
      const invCount = Array.isArray(item.inventory)
        ? item.inventory[0]?.stock_count
        : item.inventory?.stock_count;
      return mapSupabaseProductToDomain(item, invCount);
    });
    return { products: mapped, total: mapped.length };
  } catch {
    return { products: [], total: 0 };
  }
}

/**
 * Fetch all administrative products (active & archived) strictly from Supabase, ordered newest first.
 */
export async function fetchAdminProducts(): Promise<{ products: Product[]; isFromSupabase: boolean }> {
  if (!isSupabaseConfigured()) {
    return { products: [], isFromSupabase: false };
  }

  try {
    const { data, error } = await supabase
      .from('products')
      .select('*, inventory(stock_count)')
      .order('created_at', { ascending: false });

    if (error) {
      console.warn('Supabase admin products query failed:', error.message);
      return { products: [], isFromSupabase: false };
    }

    if (!data || data.length === 0) {
      return { products: [], isFromSupabase: true };
    }

    const mapped = data.map((item: any) => {
      const invCount = Array.isArray(item.inventory)
        ? item.inventory[0]?.stock_count
        : item.inventory?.stock_count;
      return mapSupabaseProductToDomain(item, invCount);
    });

    return { products: mapped, isFromSupabase: true };
  } catch (err) {
    console.warn('Exception in fetchAdminProducts:', err);
    return { products: [], isFromSupabase: false };
  }
}

/**
 * Fetch a single real product by ID strictly from Supabase.
 */
export async function fetchProductById(productId: string): Promise<{ product: Product | null; isFromSupabase: boolean }> {
  if (!productId || !isSupabaseConfigured()) {
    return { product: null, isFromSupabase: false };
  }

  try {
    const { data, error } = await supabase
      .from('products')
      .select('*, inventory(stock_count)')
      .eq('id', productId)
      .maybeSingle();

    if (error || !data) {
      return { product: null, isFromSupabase: !error };
    }

    const invCount = Array.isArray(data.inventory)
      ? data.inventory[0]?.stock_count
      : data.inventory?.stock_count;

    return { product: mapSupabaseProductToDomain(data, invCount), isFromSupabase: true };
  } catch (err) {
    console.warn('Error fetching product from Supabase:', err);
    return { product: null, isFromSupabase: false };
  }
}

/**
 * Batch-fetch authoritative product records (price, gst_rate, stock) from Supabase by IDs.
 */
export async function fetchProductsByIds(
  productIds: string[]
): Promise<{ productsById: Record<string, Product>; isFromSupabase: boolean }> {
  const uniqueIds = Array.from(new Set(productIds.filter(Boolean)));
  if (uniqueIds.length === 0 || !isSupabaseConfigured()) {
    return { productsById: {}, isFromSupabase: false };
  }

  try {
    const { data, error } = await supabase
      .from('products')
      .select('*, inventory(stock_count)')
      .in('id', uniqueIds);

    if (error || !data) {
      console.warn('Batch product refresh failed:', error?.message);
      return { productsById: {}, isFromSupabase: false };
    }

    const map: Record<string, Product> = {};
    for (const row of data) {
      const invCount = Array.isArray(row.inventory)
        ? row.inventory[0]?.stock_count
        : row.inventory?.stock_count;
      map[row.id] = mapSupabaseProductToDomain(row, invCount);
    }

    return { productsById: map, isFromSupabase: true };
  } catch (err) {
    console.warn('Exception in fetchProductsByIds:', err);
    return { productsById: {}, isFromSupabase: false };
  }
}

/**
 * Validate and upload a product image strictly to Supabase Storage bucket 'product-images'.
 * Returns a permanent public Supabase Storage URL — NEVER falls back to Base64 or localStorage.
 */
export async function uploadProductImage(
  file: File,
  productId: string,
  slotIndex: number
): Promise<{ url: string; error?: string }> {
  // 1. Validation: Allowed formats
  const validMimes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
  const fileExt = (file.name.split('.').pop() || '').toLowerCase();
  const validExts = ['jpg', 'jpeg', 'png', 'webp'];

  if (!validMimes.includes(file.type.toLowerCase()) && !validExts.includes(fileExt)) {
    return {
      url: '',
      error: `Invalid file format: "${file.type || fileExt || 'unknown'}". Please upload JPG, JPEG, PNG, or WEBP images.`,
    };
  }

  // 2. Validation: Max 5MB file size
  const maxBytes = 5 * 1024 * 1024;
  if (file.size <= 0 || file.size > maxBytes) {
    const sizeInMB = (file.size / (1024 * 1024)).toFixed(1);
    return {
      url: '',
      error: file.size <= 0
        ? 'Selected image file is empty.'
        : `File is too large (${sizeInMB} MB). Maximum allowed size is 5 MB.`,
    };
  }

  if (!isSupabaseConfigured()) {
    return {
      url: '',
      error: 'Supabase Storage is not configured. Please verify VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.',
    };
  }

  const resolvedMime = validMimes.includes(file.type.toLowerCase())
    ? file.type.toLowerCase()
    : fileExt === 'png'
      ? 'image/png'
      : fileExt === 'webp'
        ? 'image/webp'
        : 'image/jpeg';

  // 3. Primary Path: Direct Supabase Storage upload to 'product-images' bucket
  let directError = '';
  try {
    const cleanExt = validExts.includes(fileExt) ? fileExt : 'jpg';
    const safeProdId = (productId || 'catalog').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
    const filePath = `products/${safeProdId}/slot-${slotIndex}-${Date.now()}.${cleanExt}`;

    const { data: uploadData, error: uploadErr } = await supabase.storage
      .from('product-images')
      .upload(filePath, file, {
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

    directError = uploadErr?.message || 'Direct Supabase Storage upload did not return a public URL.';
  } catch (err: any) {
    directError = err?.message || 'Supabase Storage upload failed.';
  }

  // 4. Secondary Path: Authenticated Admin Server Upload to Supabase Storage ('product-images')
  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();

    if (session?.access_token) {
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read image file for upload.'));
        reader.readAsDataURL(file);
      });

      const apiRes = await fetch('/api/admin/products/upload-image', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          fileName: file.name,
          contentType: resolvedMime,
          base64Data,
          productId,
          slotIndex,
        }),
      });

      const apiJson = await apiRes.json().catch(() => null);
      if (apiRes.ok && apiJson?.success && typeof apiJson.url === 'string' && apiJson.url.startsWith('http')) {
        return { url: apiJson.url };
      }

      const serverMsg = apiJson?.error || `Server image upload failed (HTTP ${apiRes.status}).`;
      return {
        url: '',
        error: `Could not upload image to Supabase Storage ('product-images' bucket). ${serverMsg}`,
      };
    }
  } catch (serverErr: any) {
    return {
      url: '',
      error: `Supabase Storage upload failed: ${serverErr?.message || directError}`,
    };
  }

  return {
    url: '',
    error: `Supabase Storage upload failed: ${directError}. Ensure the "product-images" bucket and admin upload policy exist in Supabase.`,
  };
}

async function verifyAdminSession(): Promise<{
  authorized: boolean;
  accessToken?: string;
  error?: string;
}> {
  if (!isSupabaseConfigured()) {
    return {
      authorized: false,
      error: 'Supabase database is not configured. Please verify VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.',
    };
  }
  try {
    const {
      data: { session },
      error: sessionErr,
    } = await supabase.auth.getSession();
    if (sessionErr || !session?.user) {
      return {
        authorized: false,
        error: 'Unauthorized: A valid authenticated administrator session is required.',
      };
    }

    const { data: profileData } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', session.user.id)
      .maybeSingle();

    const normalizedRole = String(profileData?.role || '').trim().toLowerCase();
    if (!profileData || normalizedRole !== 'admin') {
      return {
        authorized: false,
        error: 'Unauthorized: Account does not have administrator privileges in public.profiles.',
      };
    }
    return { authorized: true, accessToken: session.access_token };
  } catch (authCheckErr: any) {
    return {
      authorized: false,
      error: authCheckErr.message || 'Failed to verify administrator authentication session.',
    };
  }
}

/**
 * Admin: Add a new product to Supabase with full multi-image gallery, SKU, specs, variants, visibility, and GST validation
 */
export async function createAdminProduct(
  productData: Partial<Product>,
  stock = 10
): Promise<{ success: boolean; product?: Product; error?: string }> {
  const prodId = productData.id || `eko-prod-${Date.now()}`;
  const images = Array.isArray(productData.images)
    ? productData.images.filter((u) => Boolean(u) && !String(u).startsWith('data:'))
    : [];
  const mainImage = images[0] || (productData.image && !productData.image.startsWith('data:') ? productData.image : null);

  const numericGst =
    productData.gstRate === undefined || productData.gstRate === null
      ? null
      : Number(productData.gstRate);

  if (numericGst === null || !Number.isFinite(numericGst) || numericGst < 0 || numericGst > 100) {
    return {
      success: false,
      error: 'An explicit GST rate between 0% and 100% is required for every product.',
    };
  }

  const authCheck = await verifyAdminSession();
  if (!authCheck.authorized) {
    return { success: false, error: authCheck.error };
  }

  try {
    const productRow: any = {
      id: prodId,
      name: productData.name,
      brand: productData.brand || 'Shop Cart',
      category_name: productData.category || 'Electronics',
      price: productData.price,
      original_price: productData.originalPrice || productData.price,
      gst_rate: numericGst,
      rating: 5.0,
      reviews_count: 0,
      is_active: productData.isActive !== false,
      is_featured: Boolean(productData.isFeatured),
      is_bestseller: Boolean(productData.isBestSeller),
      is_special_offer: Boolean(productData.isSpecialOffer),
      is_new_arrival: true,
      discount_percentage: productData.discountPercentage || 0,
      badge: productData.badge || 'New',
      short_description: productData.shortDescription || 'Curated by Shop Cart',
      full_description: productData.fullDescription || 'Premium craftsmanship and durable design.',
      features: productData.features || [],
      specs: productData.specs || {},
      colors: productData.colors && productData.colors.length > 0 ? productData.colors : [{ name: 'Default', hex: '#334155' }],
      sizes: productData.sizes || [],
      visual_type: productData.visualType || 'headphones',
      accent_color: productData.accentColor || '#e58400',
      tags: productData.tags || ['New'],
      images,
      image_url: mainImage,
    };

    if (productData.sku && productData.sku.trim()) {
      productRow.sku = productData.sku.trim();
    }

    let insertedRow: any = null;
    let { data: primaryData, error: prodErr } = await supabase
      .from('products')
      .insert(productRow)
      .select('*, inventory(stock_count)')
      .maybeSingle();

    if (!prodErr && primaryData) {
      insertedRow = primaryData;
    }

    // Retry gracefully if optional sku column isn't migrated yet
    if (prodErr && /'sku'|column "sku"/i.test(prodErr.message || '') && 'sku' in productRow) {
      const noSkuRow = { ...productRow };
      delete noSkuRow.sku;
      const retrySku = await supabase
        .from('products')
        .insert(noSkuRow)
        .select('*, inventory(stock_count)')
        .maybeSingle();
      if (!retrySku.error && retrySku.data) {
        insertedRow = retrySku.data;
        prodErr = null;
      } else {
        prodErr = retrySku.error;
      }
    }

    // Handle missing optional 'images' column or stale schema cache WITHOUT ever dropping gst_rate
    if (
      prodErr &&
      prodErr.message &&
      (prodErr.message.toLowerCase().includes("'images' column") ||
        prodErr.message.toLowerCase().includes("'gst_rate' column") ||
        (prodErr as any).code === 'PGRST204')
    ) {
      try {
        await supabase.rpc('refresh_schema_cache');
      } catch {
        // ignore
      }

      const retryRes = await supabase
        .from('products')
        .insert(productRow)
        .select('*, inventory(stock_count)')
        .maybeSingle();

      if (!retryRes.error && retryRes.data) {
        insertedRow = retryRes.data;
        prodErr = null;
      } else if (retryRes.error?.message?.toLowerCase().includes('images')) {
        const fallbackRow = { ...productRow };
        delete fallbackRow.images;
        fallbackRow.image_url = mainImage;
        fallbackRow.specs = {
          ...(fallbackRow.specs || {}),
          _gallery_images: images,
        };
        const fallbackRes = await supabase
          .from('products')
          .insert(fallbackRow)
          .select('*, inventory(stock_count)')
          .maybeSingle();
        if (!fallbackRes.error && fallbackRes.data) {
          insertedRow = fallbackRes.data;
          prodErr = null;
        } else {
          prodErr = fallbackRes.error || retryRes.error;
        }
      } else {
        prodErr = retryRes.error;
      }
    }

    if ((prodErr || !insertedRow) && authCheck.accessToken) {
      try {
        const apiRes = await fetch('/api/admin/products', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authCheck.accessToken}`,
          },
          body: JSON.stringify({ productRow, stock }),
        });
        if (apiRes.ok) {
          const apiData = await apiRes.json().catch(() => null);
          if (apiData?.success && apiData.product) {
            insertedRow = apiData.product;
            prodErr = null;
          }
        }
      } catch {
        // keep original prodErr
      }
    }

    if (prodErr) {
      if (prodErr.message?.toLowerCase().includes('gst_rate')) {
        return {
          success: false,
          error:
            'Database column public.products.gst_rate is missing or schema cache needs reload. Run supabase/schema.sql or NOTIFY pgrst, "reload schema"; in Supabase SQL Editor.',
        };
      }
      return { success: false, error: prodErr.message };
    }

    if (!insertedRow) {
      return {
        success: false,
        error: 'Product insert could not be confirmed in Supabase. Please check admin RLS permissions.',
      };
    }

    const { error: invErr } = await supabase.from('inventory').upsert(
      {
        product_id: prodId,
        stock_count: stock,
        low_stock_threshold: 5,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'product_id' }
    );

    if (invErr) {
      console.warn('Inventory record upsert warning:', invErr.message);
    }

    const finalProduct = mapSupabaseProductToDomain(insertedRow, stock);
    return { success: true, product: finalProduct };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

/**
 * Admin: Update product details (including SKU, specs, variants, visibility, GST rate) and inventory in Supabase
 */
export async function updateAdminProduct(
  productId: string,
  updates: Partial<Product>,
  stock?: number
): Promise<{ success: boolean; product?: Product; error?: string }> {
  const authCheck = await verifyAdminSession();
  if (!authCheck.authorized) {
    return { success: false, error: authCheck.error || 'Database is not connected.' };
  }

  if (updates.gstRate !== undefined) {
    const numGst = updates.gstRate === null ? null : Number(updates.gstRate);
    if (numGst === null || !Number.isFinite(numGst) || numGst < 0 || numGst > 100) {
      return {
        success: false,
        error: 'GST rate must be a valid percentage between 0% and 100%.',
      };
    }
  }

  try {
    const payload: any = { updated_at: new Date().toISOString() };
    if (updates.name !== undefined) payload.name = updates.name;
    if (updates.brand !== undefined) payload.brand = updates.brand;
    if (updates.category !== undefined) payload.category_name = updates.category;
    if (updates.price !== undefined) payload.price = updates.price;
    if (updates.originalPrice !== undefined) payload.original_price = updates.originalPrice;
    if (updates.gstRate !== undefined) {
      payload.gst_rate = Number(updates.gstRate);
    }
    if (updates.discountPercentage !== undefined) payload.discount_percentage = updates.discountPercentage;
    if (updates.badge !== undefined) payload.badge = updates.badge;
    if (updates.shortDescription !== undefined) payload.short_description = updates.shortDescription;
    if (updates.fullDescription !== undefined) payload.full_description = updates.fullDescription;
    if (updates.visualType !== undefined) payload.visual_type = updates.visualType;
    if (updates.isActive !== undefined) payload.is_active = Boolean(updates.isActive);
    if (updates.isFeatured !== undefined) payload.is_featured = Boolean(updates.isFeatured);
    if (updates.isBestSeller !== undefined) payload.is_bestseller = Boolean(updates.isBestSeller);
    if (updates.isSpecialOffer !== undefined) payload.is_special_offer = Boolean(updates.isSpecialOffer);
    if (updates.specs !== undefined) payload.specs = updates.specs;
    if (updates.colors !== undefined) payload.colors = updates.colors;
    if (updates.sizes !== undefined) payload.sizes = updates.sizes;
    if (updates.features !== undefined) payload.features = updates.features;
    if (updates.sku !== undefined) payload.sku = updates.sku.trim() || null;
    if (updates.images !== undefined) {
      const cleanImages = updates.images.filter((u) => Boolean(u) && !String(u).startsWith('data:'));
      payload.images = cleanImages;
      payload.image_url = cleanImages[0] || null;
    }

    let updatedRow: any = null;
    let { data: primaryUpdated, error } = await supabase
      .from('products')
      .update(payload)
      .eq('id', productId)
      .select('*, inventory(stock_count)')
      .maybeSingle();

    if (!error && primaryUpdated) {
      updatedRow = primaryUpdated;
    }

    if (error && /'sku'|column "sku"/i.test(error.message || '') && 'sku' in payload) {
      const noSkuPayload = { ...payload };
      delete noSkuPayload.sku;
      const retrySku = await supabase
        .from('products')
        .update(noSkuPayload)
        .eq('id', productId)
        .select('*, inventory(stock_count)')
        .maybeSingle();
      if (!retrySku.error && retrySku.data) {
        updatedRow = retrySku.data;
        error = null;
      } else {
        error = retrySku.error;
      }
    }

    if (
      error &&
      error.message &&
      (error.message.toLowerCase().includes("'images' column") ||
        error.message.toLowerCase().includes("'gst_rate' column") ||
        (error as any).code === 'PGRST204')
    ) {
      try {
        await supabase.rpc('refresh_schema_cache');
      } catch {
        // ignore
      }

      const retryRes = await supabase
        .from('products')
        .update(payload)
        .eq('id', productId)
        .select('*, inventory(stock_count)')
        .maybeSingle();

      if (!retryRes.error && retryRes.data) {
        updatedRow = retryRes.data;
        error = null;
      } else if (retryRes.error?.message?.toLowerCase().includes('images')) {
        const fallbackPayload = { ...payload };
        delete fallbackPayload.images;
        const cleanImgs = (updates.images || []).filter((u) => Boolean(u) && !String(u).startsWith('data:'));
        fallbackPayload.image_url = cleanImgs[0] || null;
        if (updates.images) {
          fallbackPayload.specs = {
            ...(updates.specs || {}),
            _gallery_images: cleanImgs,
          };
        }
        const fallbackRes = await supabase
          .from('products')
          .update(fallbackPayload)
          .eq('id', productId)
          .select('*, inventory(stock_count)')
          .maybeSingle();
        if (!fallbackRes.error && fallbackRes.data) {
          updatedRow = fallbackRes.data;
          error = null;
        } else {
          error = fallbackRes.error || retryRes.error;
        }
      } else {
        error = retryRes.error;
      }
    }

    if ((error || !updatedRow) && authCheck.accessToken) {
      try {
        const apiRes = await fetch(`/api/admin/products/${encodeURIComponent(productId)}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authCheck.accessToken}`,
          },
          body: JSON.stringify({ productRow: payload, stock }),
        });
        if (apiRes.ok) {
          const apiData = await apiRes.json().catch(() => null);
          if (apiData?.success && apiData.product) {
            updatedRow = apiData.product;
            error = null;
          }
        }
      } catch {
        // keep original error
      }
    }

    if (error) {
      if (error.message?.toLowerCase().includes('gst_rate')) {
        return {
          success: false,
          error:
            'Unable to save GST rate: public.products.gst_rate column or schema cache needs updating in Supabase.',
        };
      }
      return { success: false, error: error.message };
    }

    if (!updatedRow) {
      return {
        success: false,
        error: 'Product update did not persist in Supabase. Check administrator RLS permissions or reload schema cache.',
      };
    }

    if (stock !== undefined) {
      await supabase.from('inventory').upsert(
        {
          product_id: productId,
          stock_count: stock,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'product_id' }
      );
    }

    const invCount =
      stock !== undefined
        ? stock
        : Array.isArray(updatedRow.inventory)
          ? updatedRow.inventory[0]?.stock_count
          : updatedRow.inventory?.stock_count;

    const domainProduct = mapSupabaseProductToDomain(updatedRow, invCount);
    return { success: true, product: domainProduct };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

/**
 * Admin: Archive or Unarchive a product (toggles is_active cleanly without deleting historical order references)
 */
export async function toggleAdminProductActive(
  productId: string,
  isActive: boolean
): Promise<{ success: boolean; product?: Product; error?: string }> {
  return updateAdminProduct(productId, { isActive });
}

/**
 * On-demand reload of Supabase / PostgREST schema cache
 */
export async function refreshSupabaseSchemaCache(): Promise<{ success: boolean; message: string }> {
  if (!isSupabaseConfigured()) {
    return { success: false, message: 'Supabase is not configured' };
  }

  try {
    const { error: rpcErr } = await supabase.rpc('refresh_schema_cache');
    if (!rpcErr) {
      return { success: true, message: 'Schema cache refreshed successfully via NOTIFY pgrst, "reload schema"!' };
    }
  } catch {
    // ignore
  }

  try {
    const { error: pingErr } = await supabase.from('products').select('id, name, image_url').limit(1);
    if (!pingErr) {
      return {
        success: true,
        message: 'Supabase products table connection verified. Run NOTIFY pgrst, "reload schema"; in SQL Editor if columns were recently modified.',
      };
    }
    return { success: false, message: pingErr.message };
  } catch (err: any) {
    return { success: false, message: err.message || 'Failed to ping Supabase' };
  }
}

/**
 * Admin: Permanently delete a product from Supabase
 */
export async function deleteAdminProduct(productId: string): Promise<{ success: boolean; error?: string }> {
  if (!isSupabaseConfigured()) {
    return { success: false, error: 'Supabase database is not configured.' };
  }

  const authCheck = await verifyAdminSession();
  if (!authCheck.authorized) {
    return { success: false, error: authCheck.error };
  }

  try {
    try {
      await supabase.from('inventory').delete().eq('product_id', productId);
    } catch {
      // cascade handles if table foreign key has on delete cascade
    }
    const { error } = await supabase.from('products').delete().eq('id', productId);
    if (error) {
      return { success: false, error: error.message };
    }
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

/**
 * Admin: Update stock count directly in Supabase
 */
export async function updateAdminStock(productId: string, stockCount: number): Promise<{ success: boolean; error?: string }> {
  if (stockCount < 0 || !Number.isFinite(stockCount)) {
    return { success: false, error: 'Stock count cannot be negative.' };
  }

  if (!isSupabaseConfigured()) {
    return { success: false, error: 'Supabase database is not configured.' };
  }

  const authCheck = await verifyAdminSession();
  if (!authCheck.authorized) {
    return { success: false, error: authCheck.error };
  }

  try {
    const { error } = await supabase
      .from('inventory')
      .upsert(
        {
          product_id: productId,
          stock_count: Math.floor(stockCount),
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'product_id' }
      );

    if (error) return { success: false, error: error.message };
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}
