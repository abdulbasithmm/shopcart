import express, { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  DEFAULT_DIGITAL_CATEGORIES,
  DEFAULT_DIGITAL_PRODUCTS,
} from '../../src/data/digitalStoreDefaults.js';
import type { DigitalCategory, DigitalProduct } from '../../src/types/index.js';

interface DiskDigitalStore {
  categories: DigitalCategory[];
  products: DigitalProduct[];
}

const DIGITAL_DISK_FILE = path.join(process.cwd(), 'data', 'digital_store.json');
const DIGITAL_UPLOADS_DIR = path.join(process.cwd(), 'public', 'uploads', 'digital');

const isServerlessRuntime = Boolean(
  process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.NOW_REGION
);

let memoryDigitalCache: DiskDigitalStore | null = null;

function isMissingTableError(error: any): boolean {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('relation') ||
    msg.includes('does not exist') ||
    msg.includes('schema cache')
  );
}

function slugify(value: string): string {
  const cleaned = value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || `item-${Date.now()}`;
}

function isSafeImageUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/')) {
    return !trimmed.startsWith('//') && !trimmed.includes('..');
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function validateOptionalPurchaseUrl(raw: unknown): { valid: boolean; value: string } {
  if (raw === undefined || raw === null) return { valid: true, value: '' };
  const trimmed = String(raw).trim();
  if (!trimmed) return { valid: true, value: '' };
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return { valid: true, value: parsed.toString() };
    }
    return { valid: false, value: '' };
  } catch {
    return { valid: false, value: '' };
  }
}

function isMissingPurchaseUrlColumnError(error: any): boolean {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '').toLowerCase();
  return (code === '42703' || msg.includes('column')) && msg.includes('purchase_url');
}

function normalizeStringList(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((item) => String(item || '').trim()).filter(Boolean);
  }
  if (typeof raw === 'string') {
    return raw
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
  }
  return [];
}

function sortCategories(categories: DigitalCategory[]): DigitalCategory[] {
  return [...categories].sort((a, b) => {
    const orderDiff = (Number(a.displayOrder) || 0) - (Number(b.displayOrder) || 0);
    if (orderDiff !== 0) return orderDiff;
    return a.name.localeCompare(b.name);
  });
}

function sortProducts(products: DigitalProduct[]): DigitalProduct[] {
  return [...products].sort((a, b) => {
    const orderDiff = (Number(a.displayOrder) || 0) - (Number(b.displayOrder) || 0);
    if (orderDiff !== 0) return orderDiff;
    return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
  });
}

function mapDbRowToCategory(row: any): DigitalCategory {
  return {
    id: String(row.id),
    name: String(row.name || ''),
    slug: String(row.slug || slugify(String(row.name || ''))),
    description: String(row.description || ''),
    displayOrder: Number.isFinite(Number(row.display_order)) ? Number(row.display_order) : 0,
    isActive: row.is_active !== false,
    createdAt: row.created_at || new Date().toISOString(),
    updatedAt: row.updated_at || new Date().toISOString(),
  };
}

function mapDbRowToProduct(row: any, categoryLookup: Map<string, DigitalCategory>): DigitalProduct {
  const categoryId = String(row.category_id || '');
  const resolvedCategoryName =
    categoryLookup.get(categoryId)?.name || String(row.category_name || 'Digital');
  const coverImage = String(row.cover_image || '');
  const rawPreviews = normalizeStringList(row.preview_images);
  const previewImages = rawPreviews.length > 0 ? rawPreviews : coverImage ? [coverImage] : [];

  return {
    id: String(row.id),
    title: String(row.title || ''),
    slug: String(row.slug || slugify(String(row.title || ''))),
    categoryId,
    categoryName: resolvedCategoryName,
    tagline: String(row.tagline || ''),
    shortDescription: String(row.short_description || ''),
    fullDescription: String(row.full_description || ''),
    price: Number.isFinite(Number(row.price)) ? Number(row.price) : 0,
    originalPrice: Number.isFinite(Number(row.original_price))
      ? Number(row.original_price)
      : Number(row.price || 0),
    coverImage,
    previewImages,
    fileFormat: String(row.file_format || 'Digital Download'),
    fileSize: String(row.file_size || ''),
    version: String(row.version || 'v1.0'),
    compatibility: String(row.compatibility || ''),
    licenseType: String(row.license_type || 'Standard License'),
    deliveryNote: String(
      row.delivery_note || 'Instant download link delivered via WhatsApp & email.'
    ),
    purchaseUrl: validateOptionalPurchaseUrl(row.purchase_url).value,
    previewSummary: String(row.preview_summary || ''),
    includedFiles: normalizeStringList(row.included_files),
    previewHighlights: normalizeStringList(row.preview_highlights),
    isFeatured: Boolean(row.is_featured),
    isActive: row.is_active !== false,
    displayOrder: Number.isFinite(Number(row.display_order)) ? Number(row.display_order) : 0,
    createdAt: row.created_at || new Date().toISOString(),
    updatedAt: row.updated_at || new Date().toISOString(),
  };
}

function readDiskDigitalStore(): DiskDigitalStore {
  if (memoryDigitalCache) {
    return {
      categories: sortCategories(memoryDigitalCache.categories),
      products: sortProducts(memoryDigitalCache.products),
    };
  }

  try {
    if (fs.existsSync(DIGITAL_DISK_FILE)) {
      const raw = fs.readFileSync(DIGITAL_DISK_FILE, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.categories) && Array.isArray(parsed.products)) {
        memoryDigitalCache = {
          categories: sortCategories(parsed.categories),
          products: sortProducts(parsed.products),
        };
        return memoryDigitalCache;
      }
    }
  } catch (err) {
    console.warn('[digital] Could not read disk digital store, initializing defaults:', err);
  }

  const seeded: DiskDigitalStore = {
    categories: DEFAULT_DIGITAL_CATEGORIES.map((c) => ({ ...c })),
    products: DEFAULT_DIGITAL_PRODUCTS.map((p) => ({
      ...p,
      previewImages: [...p.previewImages],
      includedFiles: [...p.includedFiles],
      previewHighlights: [...p.previewHighlights],
    })),
  };
  memoryDigitalCache = seeded;
  writeDiskDigitalStore(seeded);
  return {
    categories: sortCategories(seeded.categories),
    products: sortProducts(seeded.products),
  };
}

function writeDiskDigitalStore(store: DiskDigitalStore): void {
  memoryDigitalCache = {
    categories: sortCategories(store.categories),
    products: sortProducts(store.products),
  };
  if (isServerlessRuntime) return;
  try {
    const dir = path.dirname(DIGITAL_DISK_FILE);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(DIGITAL_DISK_FILE, JSON.stringify(memoryDigitalCache, null, 2), 'utf8');
  } catch (err) {
    console.warn('[digital] Could not write disk digital store:', err);
  }
}

export function registerDigitalRoutes(
  app: express.Express,
  deps: {
    supabaseAnon: SupabaseClient<any> | null;
    supabaseAdmin: SupabaseClient<any> | null;
  }
) {
  const { supabaseAnon, supabaseAdmin } = deps;

  async function loadDigitalCatalog(db: SupabaseClient<any> | null): Promise<{
    categories: DigitalCategory[];
    products: DigitalProduct[];
    storageSource: 'supabase' | 'local';
  }> {
    if (db) {
      const [catRes, prodRes] = await Promise.all([
        db.from('digital_categories').select('*').order('display_order', { ascending: true }),
        db.from('digital_products').select('*').order('display_order', { ascending: true }),
      ]);

      if (!catRes.error && !prodRes.error && Array.isArray(catRes.data) && Array.isArray(prodRes.data)) {
        const categories = sortCategories(catRes.data.map(mapDbRowToCategory));
        const lookup = new Map(categories.map((c) => [c.id, c]));
        const products = sortProducts(prodRes.data.map((row) => mapDbRowToProduct(row, lookup)));
        return { categories, products, storageSource: 'supabase' };
      }

      if (
        (catRes.error && !isMissingTableError(catRes.error)) ||
        (prodRes.error && !isMissingTableError(prodRes.error))
      ) {
        console.warn(
          '[digital] Supabase query error, falling back to local store:',
          catRes.error?.message || prodRes.error?.message
        );
      }
    }

    const disk = readDiskDigitalStore();
    const lookup = new Map(disk.categories.map((c) => [c.id, c]));
    const products = disk.products.map((p) => ({
      ...p,
      categoryName: lookup.get(p.categoryId)?.name || p.categoryName,
    }));
    return {
      categories: disk.categories,
      products,
      storageSource: 'local',
    };
  }

  // ---------------------------------------------------------------------------
  // PUBLIC: GET /api/digital (active categories + active digital products)
  // ---------------------------------------------------------------------------
  app.get('/api/digital', async (req: Request, res: Response) => {
    try {
      const db = supabaseAdmin || supabaseAnon;
      const categoryQuery =
        typeof req.query.category === 'string' ? req.query.category.trim().toLowerCase() : '';
      const { categories, products, storageSource } = await loadDigitalCatalog(db);

      const activeCategories = categories.filter((c) => c.isActive);
      const activeCategoryIds = new Set(activeCategories.map((c) => c.id));
      let activeProducts = products.filter(
        (p) => p.isActive && (activeCategoryIds.size === 0 || activeCategoryIds.has(p.categoryId))
      );

      if (categoryQuery && categoryQuery !== 'all') {
        activeProducts = activeProducts.filter(
          (p) =>
            p.categoryId.toLowerCase() === categoryQuery ||
            p.categoryName.toLowerCase() === categoryQuery ||
            slugify(p.categoryName) === categoryQuery
        );
      }

      return res.json({
        categories: activeCategories,
        products: activeProducts,
        storageSource,
      });
    } catch (err: any) {
      return res.status(500).json({
        error: err?.message || 'Failed to load digital storefront catalog.',
      });
    }
  });

  // ---------------------------------------------------------------------------
  // PUBLIC: GET /api/digital/products/:id
  // ---------------------------------------------------------------------------
  app.get('/api/digital/products/:id', async (req: Request, res: Response) => {
    try {
      const db = supabaseAdmin || supabaseAnon;
      const target = String(req.params.id || '').trim();
      if (!target) {
        return res.status(400).json({ error: 'Digital product ID is required.' });
      }

      const { products, storageSource } = await loadDigitalCatalog(db);
      const found = products.find(
        (p) => p.isActive && (p.id === target || p.slug === target)
      );
      if (!found) {
        return res.status(404).json({ error: 'Digital product not found.' });
      }

      return res.json({ product: found, storageSource });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to load digital product.' });
    }
  });

  // ---------------------------------------------------------------------------
  // ADMIN: GET /api/admin/digital (all categories + products including inactive)
  // ---------------------------------------------------------------------------
  app.get('/api/admin/digital', async (req: Request, res: Response) => {
    try {
      const db = (req as any).adminSupabase || supabaseAdmin || supabaseAnon;
      const { categories, products, storageSource } = await loadDigitalCatalog(db);
      return res.json({
        categories,
        products,
        storageSource,
        migrationPending: storageSource === 'local',
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to load admin digital store.' });
    }
  });

  // ---------------------------------------------------------------------------
  // ADMIN: POST /api/admin/digital/categories
  // ---------------------------------------------------------------------------
  app.post('/api/admin/digital/categories', async (req: Request, res: Response) => {
    try {
      const db = (req as any).adminSupabase || supabaseAdmin;
      const { name, description = '', displayOrder, isActive = true } = req.body || {};
      const cleanName = typeof name === 'string' ? name.trim() : '';
      if (!cleanName) {
        return res.status(400).json({ error: 'Category name is required.' });
      }

      const now = new Date().toISOString();
      const cleanSlug = slugify(cleanName);
      const newId = `dcat-${cleanSlug}-${crypto.randomBytes(2).toString('hex')}`;
      const numericOrder = Number.isFinite(Number(displayOrder))
        ? Math.max(0, Math.floor(Number(displayOrder)))
        : 0;

      if (db) {
        const { data, error } = await db
          .from('digital_categories')
          .insert({
            id: newId,
            name: cleanName,
            slug: cleanSlug,
            description: String(description || '').trim(),
            display_order: numericOrder,
            is_active: Boolean(isActive),
            created_at: now,
            updated_at: now,
          })
          .select('*')
          .single();

        if (!error && data) {
          return res.status(201).json({
            success: true,
            category: mapDbRowToCategory(data),
            storageSource: 'supabase',
          });
        }
        if (error && !isMissingTableError(error)) {
          return res.status(400).json({ error: error.message });
        }
      }

      const store = readDiskDigitalStore();
      if (store.categories.some((c) => c.name.toLowerCase() === cleanName.toLowerCase())) {
        return res.status(409).json({ error: `Category "${cleanName}" already exists.` });
      }
      const record: DigitalCategory = {
        id: newId,
        name: cleanName,
        slug: cleanSlug,
        description: String(description || '').trim(),
        displayOrder: numericOrder > 0 ? numericOrder : store.categories.length + 1,
        isActive: Boolean(isActive),
        createdAt: now,
        updatedAt: now,
      };
      writeDiskDigitalStore({
        categories: [...store.categories, record],
        products: store.products,
      });
      return res.status(201).json({ success: true, category: record, storageSource: 'local' });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to create digital category.' });
    }
  });

  // ---------------------------------------------------------------------------
  // ADMIN: PATCH /api/admin/digital/categories/:id
  // ---------------------------------------------------------------------------
  app.patch('/api/admin/digital/categories/:id', async (req: Request, res: Response) => {
    try {
      const db = (req as any).adminSupabase || supabaseAdmin;
      const catId = String(req.params.id || '').trim();
      const body = req.body || {};
      const now = new Date().toISOString();

      if (!catId) return res.status(400).json({ error: 'Category ID is required.' });

      if (db) {
        const updatePayload: Record<string, any> = { updated_at: now };
        if (body.name !== undefined) {
          const cleanName = String(body.name || '').trim();
          if (!cleanName) return res.status(400).json({ error: 'Category name cannot be empty.' });
          updatePayload.name = cleanName;
          updatePayload.slug = slugify(cleanName);
        }
        if (body.description !== undefined) updatePayload.description = String(body.description || '').trim();
        if (body.displayOrder !== undefined && Number.isFinite(Number(body.displayOrder))) {
          updatePayload.display_order = Math.max(0, Math.floor(Number(body.displayOrder)));
        }
        if (body.isActive !== undefined) updatePayload.is_active = Boolean(body.isActive);

        const { data, error } = await db
          .from('digital_categories')
          .update(updatePayload)
          .eq('id', catId)
          .select('*')
          .single();

        if (!error && data) {
          if (updatePayload.name) {
            await db
              .from('digital_products')
              .update({ category_name: updatePayload.name, updated_at: now })
              .eq('category_id', catId);
          }
          return res.json({
            success: true,
            category: mapDbRowToCategory(data),
            storageSource: 'supabase',
          });
        }
        if (error && !isMissingTableError(error)) {
          return res.status(400).json({ error: error.message });
        }
      }

      const store = readDiskDigitalStore();
      const idx = store.categories.findIndex((c) => c.id === catId);
      if (idx === -1) return res.status(404).json({ error: 'Digital category not found.' });

      const existing = store.categories[idx];
      const nextName =
        body.name !== undefined ? String(body.name || '').trim() || existing.name : existing.name;
      const updated: DigitalCategory = {
        ...existing,
        name: nextName,
        slug: body.name !== undefined ? slugify(nextName) : existing.slug,
        description:
          body.description !== undefined ? String(body.description || '').trim() : existing.description,
        displayOrder:
          body.displayOrder !== undefined && Number.isFinite(Number(body.displayOrder))
            ? Math.max(0, Math.floor(Number(body.displayOrder)))
            : existing.displayOrder,
        isActive: body.isActive !== undefined ? Boolean(body.isActive) : existing.isActive,
        updatedAt: now,
      };
      const nextCategories = [...store.categories];
      nextCategories[idx] = updated;
      const nextProducts = store.products.map((p) =>
        p.categoryId === catId ? { ...p, categoryName: updated.name, updatedAt: now } : p
      );
      writeDiskDigitalStore({ categories: nextCategories, products: nextProducts });
      return res.json({ success: true, category: updated, storageSource: 'local' });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to update digital category.' });
    }
  });

  // ---------------------------------------------------------------------------
  // ADMIN: DELETE /api/admin/digital/categories/:id
  // ---------------------------------------------------------------------------
  app.delete('/api/admin/digital/categories/:id', async (req: Request, res: Response) => {
    try {
      const db = (req as any).adminSupabase || supabaseAdmin;
      const catId = String(req.params.id || '').trim();
      if (!catId) return res.status(400).json({ error: 'Category ID is required.' });

      if (db) {
        const { count } = await db
          .from('digital_products')
          .select('id', { count: 'exact', head: true })
          .eq('category_id', catId);
        if ((count || 0) > 0) {
          return res.status(400).json({
            error: 'Move or delete digital products inside this category before removing it.',
          });
        }
        const { error } = await db.from('digital_categories').delete().eq('id', catId);
        if (!error) return res.json({ success: true, id: catId, storageSource: 'supabase' });
        if (!isMissingTableError(error)) return res.status(400).json({ error: error.message });
      }

      const store = readDiskDigitalStore();
      if (store.products.some((p) => p.categoryId === catId)) {
        return res.status(400).json({
          error: 'Move or delete digital products inside this category before removing it.',
        });
      }
      const nextCategories = store.categories.filter((c) => c.id !== catId);
      if (nextCategories.length === store.categories.length) {
        return res.status(404).json({ error: 'Digital category not found.' });
      }
      writeDiskDigitalStore({ categories: nextCategories, products: store.products });
      return res.json({ success: true, id: catId, storageSource: 'local' });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to delete digital category.' });
    }
  });

  // ---------------------------------------------------------------------------
  // ADMIN: POST /api/admin/digital/products
  // ---------------------------------------------------------------------------
  app.post('/api/admin/digital/products', async (req: Request, res: Response) => {
    try {
      const db = (req as any).adminSupabase || supabaseAdmin;
      const body = req.body || {};
      const cleanTitle = typeof body.title === 'string' ? body.title.trim() : '';
      const cleanCover = typeof body.coverImage === 'string' ? body.coverImage.trim() : '';
      const cleanCategoryId = typeof body.categoryId === 'string' ? body.categoryId.trim() : '';
      const price = Number(body.price);
      const originalPrice = Number.isFinite(Number(body.originalPrice))
        ? Number(body.originalPrice)
        : price;

      if (!cleanTitle) return res.status(400).json({ error: 'Digital product title is required.' });
      if (!cleanCategoryId) return res.status(400).json({ error: 'Please select a digital category.' });
      if (!isSafeImageUrl(cleanCover)) {
        return res.status(400).json({ error: 'A valid cover image URL or uploaded image is required.' });
      }
      if (!Number.isFinite(price) || price < 0) {
        return res.status(400).json({ error: 'Price must be a valid non-negative number.' });
      }
      const parsedPurchaseUrl = validateOptionalPurchaseUrl(body.purchaseUrl);
      if (!parsedPurchaseUrl.valid) {
        return res.status(400).json({
          error: 'Purchase URL must be a valid http:// or https:// web link.',
        });
      }

      const now = new Date().toISOString();
      const cleanSlug = `${slugify(cleanTitle)}-${crypto.randomBytes(2).toString('hex')}`;
      const newId = `dig-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
      const previewImages = normalizeStringList(body.previewImages).filter(isSafeImageUrl);
      const finalPreviewImages = previewImages.length > 0 ? previewImages : [cleanCover];
      const includedFiles = normalizeStringList(body.includedFiles);
      const previewHighlights = normalizeStringList(body.previewHighlights);
      const displayOrder = Number.isFinite(Number(body.displayOrder))
        ? Math.max(0, Math.floor(Number(body.displayOrder)))
        : 0;

      if (db) {
        const { data: catRow } = await db
          .from('digital_categories')
          .select('id, name')
          .eq('id', cleanCategoryId)
          .maybeSingle();

        const resolvedCategoryName =
          catRow?.name || String(body.categoryName || 'Digital').trim();

        const insertRow: Record<string, any> = {
          id: newId,
          title: cleanTitle,
          slug: cleanSlug,
          category_id: cleanCategoryId,
          category_name: resolvedCategoryName,
          tagline: String(body.tagline || '').trim(),
          short_description: String(body.shortDescription || '').trim(),
          full_description: String(body.fullDescription || body.shortDescription || '').trim(),
          price,
          original_price: Math.max(price, originalPrice),
          cover_image: cleanCover,
          preview_images: finalPreviewImages,
          file_format: String(body.fileFormat || 'PDF / Digital Pack').trim(),
          file_size: String(body.fileSize || '').trim(),
          version: String(body.version || 'v1.0').trim(),
          compatibility: String(body.compatibility || 'Desktop & Mobile').trim(),
          license_type: String(body.licenseType || 'Personal License').trim(),
          delivery_note: String(
            body.deliveryNote || 'Instant download link delivered via WhatsApp & email.'
          ).trim(),
          purchase_url: parsedPurchaseUrl.value,
          preview_summary: String(body.previewSummary || '').trim(),
          included_files: includedFiles,
          preview_highlights: previewHighlights,
          is_featured: Boolean(body.isFeatured),
          is_active: body.isActive !== false,
          display_order: displayOrder,
          created_at: now,
          updated_at: now,
        };

        let { data, error } = await db
          .from('digital_products')
          .insert(insertRow)
          .select('*')
          .single();

        if (error && isMissingPurchaseUrlColumnError(error)) {
          const { purchase_url: _omit, ...withoutPurchaseUrl } = insertRow;
          const retry = await db
            .from('digital_products')
            .insert(withoutPurchaseUrl)
            .select('*')
            .single();
          data = retry.data;
          error = retry.error;
        }

        if (!error && data) {
          return res.status(201).json({
            success: true,
            product: mapDbRowToProduct(data, new Map()),
            storageSource: 'supabase',
          });
        }
        if (error && !isMissingTableError(error)) {
          return res.status(400).json({ error: error.message });
        }
      }

      const store = readDiskDigitalStore();
      const cat = store.categories.find((c) => c.id === cleanCategoryId);
      const record: DigitalProduct = {
        id: newId,
        title: cleanTitle,
        slug: cleanSlug,
        categoryId: cleanCategoryId,
        categoryName: cat?.name || String(body.categoryName || 'Digital').trim(),
        tagline: String(body.tagline || '').trim(),
        shortDescription: String(body.shortDescription || '').trim(),
        fullDescription: String(body.fullDescription || body.shortDescription || '').trim(),
        price,
        originalPrice: Math.max(price, originalPrice),
        coverImage: cleanCover,
        previewImages: finalPreviewImages,
        fileFormat: String(body.fileFormat || 'PDF / Digital Pack').trim(),
        fileSize: String(body.fileSize || '').trim(),
        version: String(body.version || 'v1.0').trim(),
        compatibility: String(body.compatibility || 'Desktop & Mobile').trim(),
        licenseType: String(body.licenseType || 'Personal License').trim(),
        deliveryNote: String(
          body.deliveryNote || 'Instant download link delivered via WhatsApp & email.'
        ).trim(),
        purchaseUrl: parsedPurchaseUrl.value,
        previewSummary: String(body.previewSummary || '').trim(),
        includedFiles,
        previewHighlights,
        isFeatured: Boolean(body.isFeatured),
        isActive: body.isActive !== false,
        displayOrder: displayOrder > 0 ? displayOrder : store.products.length + 1,
        createdAt: now,
        updatedAt: now,
      };
      writeDiskDigitalStore({
        categories: store.categories,
        products: [...store.products, record],
      });
      return res.status(201).json({ success: true, product: record, storageSource: 'local' });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to create digital product.' });
    }
  });

  // ---------------------------------------------------------------------------
  // ADMIN: PATCH /api/admin/digital/products/:id
  // ---------------------------------------------------------------------------
  app.patch('/api/admin/digital/products/:id', async (req: Request, res: Response) => {
    try {
      const db = (req as any).adminSupabase || supabaseAdmin;
      const productId = String(req.params.id || '').trim();
      const body = req.body || {};
      const now = new Date().toISOString();

      if (!productId) return res.status(400).json({ error: 'Product ID is required.' });
      if (body.coverImage !== undefined && !isSafeImageUrl(String(body.coverImage || ''))) {
        return res.status(400).json({ error: 'A valid cover image URL is required.' });
      }
      let validatedPatchPurchaseUrl: string | undefined;
      if (body.purchaseUrl !== undefined) {
        const parsed = validateOptionalPurchaseUrl(body.purchaseUrl);
        if (!parsed.valid) {
          return res.status(400).json({
            error: 'Purchase URL must be a valid http:// or https:// web link.',
          });
        }
        validatedPatchPurchaseUrl = parsed.value;
      }

      if (db) {
        const updatePayload: Record<string, any> = { updated_at: now };
        if (body.title !== undefined) {
          const cleanTitle = String(body.title || '').trim();
          if (!cleanTitle) return res.status(400).json({ error: 'Title cannot be empty.' });
          updatePayload.title = cleanTitle;
        }
        if (body.categoryId !== undefined) {
          const catId = String(body.categoryId || '').trim();
          updatePayload.category_id = catId;
          const { data: catRow } = await db
            .from('digital_categories')
            .select('name')
            .eq('id', catId)
            .maybeSingle();
          if (catRow?.name) updatePayload.category_name = catRow.name;
        }
        if (body.tagline !== undefined) updatePayload.tagline = String(body.tagline || '').trim();
        if (body.shortDescription !== undefined) {
          updatePayload.short_description = String(body.shortDescription || '').trim();
        }
        if (body.fullDescription !== undefined) {
          updatePayload.full_description = String(body.fullDescription || '').trim();
        }
        if (body.price !== undefined && Number.isFinite(Number(body.price))) {
          updatePayload.price = Math.max(0, Number(body.price));
        }
        if (body.originalPrice !== undefined && Number.isFinite(Number(body.originalPrice))) {
          updatePayload.original_price = Math.max(0, Number(body.originalPrice));
        }
        if (body.coverImage !== undefined) updatePayload.cover_image = String(body.coverImage).trim();
        if (body.previewImages !== undefined) {
          updatePayload.preview_images = normalizeStringList(body.previewImages).filter(isSafeImageUrl);
        }
        if (body.fileFormat !== undefined) updatePayload.file_format = String(body.fileFormat || '').trim();
        if (body.fileSize !== undefined) updatePayload.file_size = String(body.fileSize || '').trim();
        if (body.version !== undefined) updatePayload.version = String(body.version || '').trim();
        if (body.compatibility !== undefined) {
          updatePayload.compatibility = String(body.compatibility || '').trim();
        }
        if (body.licenseType !== undefined) {
          updatePayload.license_type = String(body.licenseType || '').trim();
        }
        if (body.deliveryNote !== undefined) {
          updatePayload.delivery_note = String(body.deliveryNote || '').trim();
        }
        if (validatedPatchPurchaseUrl !== undefined) {
          updatePayload.purchase_url = validatedPatchPurchaseUrl;
        }
        if (body.previewSummary !== undefined) {
          updatePayload.preview_summary = String(body.previewSummary || '').trim();
        }
        if (body.includedFiles !== undefined) {
          updatePayload.included_files = normalizeStringList(body.includedFiles);
        }
        if (body.previewHighlights !== undefined) {
          updatePayload.preview_highlights = normalizeStringList(body.previewHighlights);
        }
        if (body.isFeatured !== undefined) updatePayload.is_featured = Boolean(body.isFeatured);
        if (body.isActive !== undefined) updatePayload.is_active = Boolean(body.isActive);
        if (body.displayOrder !== undefined && Number.isFinite(Number(body.displayOrder))) {
          updatePayload.display_order = Math.max(0, Math.floor(Number(body.displayOrder)));
        }

        let { data, error } = await db
          .from('digital_products')
          .update(updatePayload)
          .eq('id', productId)
          .select('*')
          .single();

        if (error && isMissingPurchaseUrlColumnError(error)) {
          const { purchase_url: _omit, ...withoutPurchaseUrl } = updatePayload;
          const retry = await db
            .from('digital_products')
            .update(withoutPurchaseUrl)
            .eq('id', productId)
            .select('*')
            .single();
          data = retry.data;
          error = retry.error;
        }

        if (!error && data) {
          return res.json({
            success: true,
            product: mapDbRowToProduct(data, new Map()),
            storageSource: 'supabase',
          });
        }
        if (error && !isMissingTableError(error)) {
          return res.status(400).json({ error: error.message });
        }
      }

      const store = readDiskDigitalStore();
      const idx = store.products.findIndex((p) => p.id === productId);
      if (idx === -1) return res.status(404).json({ error: 'Digital product not found.' });

      const existing = store.products[idx];
      const nextCategoryId =
        body.categoryId !== undefined ? String(body.categoryId || '').trim() : existing.categoryId;
      const cat = store.categories.find((c) => c.id === nextCategoryId);
      const nextCover =
        body.coverImage !== undefined ? String(body.coverImage).trim() : existing.coverImage;
      const nextPreviews =
        body.previewImages !== undefined
          ? normalizeStringList(body.previewImages).filter(isSafeImageUrl)
          : existing.previewImages;

      const updated: DigitalProduct = {
        ...existing,
        title: body.title !== undefined ? String(body.title).trim() || existing.title : existing.title,
        categoryId: nextCategoryId,
        categoryName: cat?.name || existing.categoryName,
        tagline: body.tagline !== undefined ? String(body.tagline).trim() : existing.tagline,
        shortDescription:
          body.shortDescription !== undefined
            ? String(body.shortDescription).trim()
            : existing.shortDescription,
        fullDescription:
          body.fullDescription !== undefined
            ? String(body.fullDescription).trim()
            : existing.fullDescription,
        price:
          body.price !== undefined && Number.isFinite(Number(body.price))
            ? Math.max(0, Number(body.price))
            : existing.price,
        originalPrice:
          body.originalPrice !== undefined && Number.isFinite(Number(body.originalPrice))
            ? Math.max(0, Number(body.originalPrice))
            : existing.originalPrice,
        coverImage: nextCover,
        previewImages: nextPreviews.length > 0 ? nextPreviews : [nextCover],
        fileFormat:
          body.fileFormat !== undefined ? String(body.fileFormat).trim() : existing.fileFormat,
        fileSize: body.fileSize !== undefined ? String(body.fileSize).trim() : existing.fileSize,
        version: body.version !== undefined ? String(body.version).trim() : existing.version,
        compatibility:
          body.compatibility !== undefined
            ? String(body.compatibility).trim()
            : existing.compatibility,
        licenseType:
          body.licenseType !== undefined ? String(body.licenseType).trim() : existing.licenseType,
        deliveryNote:
          body.deliveryNote !== undefined ? String(body.deliveryNote).trim() : existing.deliveryNote,
        purchaseUrl:
          validatedPatchPurchaseUrl !== undefined
            ? validatedPatchPurchaseUrl
            : existing.purchaseUrl || '',
        previewSummary:
          body.previewSummary !== undefined
            ? String(body.previewSummary).trim()
            : existing.previewSummary,
        includedFiles:
          body.includedFiles !== undefined
            ? normalizeStringList(body.includedFiles)
            : existing.includedFiles,
        previewHighlights:
          body.previewHighlights !== undefined
            ? normalizeStringList(body.previewHighlights)
            : existing.previewHighlights,
        isFeatured: body.isFeatured !== undefined ? Boolean(body.isFeatured) : existing.isFeatured,
        isActive: body.isActive !== undefined ? Boolean(body.isActive) : existing.isActive,
        displayOrder:
          body.displayOrder !== undefined && Number.isFinite(Number(body.displayOrder))
            ? Math.max(0, Math.floor(Number(body.displayOrder)))
            : existing.displayOrder,
        updatedAt: now,
      };

      const nextProducts = [...store.products];
      nextProducts[idx] = updated;
      writeDiskDigitalStore({ categories: store.categories, products: nextProducts });
      return res.json({ success: true, product: updated, storageSource: 'local' });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to update digital product.' });
    }
  });

  // ---------------------------------------------------------------------------
  // ADMIN: DELETE /api/admin/digital/products/:id
  // ---------------------------------------------------------------------------
  app.delete('/api/admin/digital/products/:id', async (req: Request, res: Response) => {
    try {
      const db = (req as any).adminSupabase || supabaseAdmin;
      const productId = String(req.params.id || '').trim();
      if (!productId) return res.status(400).json({ error: 'Product ID is required.' });

      if (db) {
        const { error } = await db.from('digital_products').delete().eq('id', productId);
        if (!error) return res.json({ success: true, id: productId, storageSource: 'supabase' });
        if (!isMissingTableError(error)) return res.status(400).json({ error: error.message });
      }

      const store = readDiskDigitalStore();
      const nextProducts = store.products.filter((p) => p.id !== productId);
      if (nextProducts.length === store.products.length) {
        return res.status(404).json({ error: 'Digital product not found.' });
      }
      writeDiskDigitalStore({ categories: store.categories, products: nextProducts });
      return res.json({ success: true, id: productId, storageSource: 'local' });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to delete digital product.' });
    }
  });

  // ---------------------------------------------------------------------------
  // ADMIN: POST /api/admin/digital/upload-image (Supabase Storage + local fallback)
  // ---------------------------------------------------------------------------
  app.post('/api/admin/digital/upload-image', async (req: Request, res: Response) => {
    try {
      const { fileName, contentType, base64Data } = req.body || {};
      const normalizedMime = String(contentType || '').toLowerCase().trim();
      const allowedMimes: Record<string, string> = {
        'image/jpeg': 'jpg',
        'image/jpg': 'jpg',
        'image/png': 'png',
        'image/webp': 'webp',
      };

      if (!allowedMimes[normalizedMime]) {
        return res.status(400).json({
          success: false,
          error: `Unsupported image format "${normalizedMime || 'unknown'}". Only JPG, PNG, and WEBP are allowed.`,
        });
      }

      if (typeof base64Data !== 'string' || !base64Data.trim()) {
        return res.status(400).json({ success: false, error: 'Image file payload is required.' });
      }

      const rawBase64 = base64Data.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/i, '').trim();
      const fileBuffer = Buffer.from(rawBase64, 'base64');
      const maxBytes = 8 * 1024 * 1024;
      if (!fileBuffer.length || fileBuffer.length > maxBytes) {
        return res.status(400).json({
          success: false,
          error: 'Image size must be between 1 byte and 8 MB.',
        });
      }

      const extFromName = String(fileName || '').split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '');
      const ext =
        extFromName && ['jpg', 'jpeg', 'png', 'webp'].includes(extFromName)
          ? extFromName
          : allowedMimes[normalizedMime];
      const uniqueFileName = `digital-${Date.now()}-${crypto.randomBytes(3).toString('hex')}.${ext}`;
      const objectPath = `digital/covers/${uniqueFileName}`;

      const storageClient = supabaseAdmin || (req as any).adminSupabase;
      if (storageClient) {
        try {
          const { data: uploaded, error: uploadErr } = await storageClient.storage
            .from('product-images')
            .upload(objectPath, fileBuffer, {
              cacheControl: '3600',
              upsert: true,
              contentType: normalizedMime,
            });
          if (!uploadErr && uploaded?.path) {
            const { data: pubData } = storageClient.storage
              .from('product-images')
              .getPublicUrl(uploaded.path);
            if (pubData?.publicUrl) {
              return res.json({
                success: true,
                url: pubData.publicUrl,
                path: uploaded.path,
                storageSource: 'supabase',
              });
            }
          }
        } catch (storageErr) {
          console.warn('[digital/upload-image] Supabase storage fallback triggered:', storageErr);
        }
      }

      if (!isServerlessRuntime) {
        if (!fs.existsSync(DIGITAL_UPLOADS_DIR)) {
          fs.mkdirSync(DIGITAL_UPLOADS_DIR, { recursive: true });
        }
        const diskPath = path.join(DIGITAL_UPLOADS_DIR, uniqueFileName);
        fs.writeFileSync(diskPath, fileBuffer);
        return res.json({
          success: true,
          url: `/uploads/digital/${uniqueFileName}`,
          path: diskPath,
          storageSource: 'local',
        });
      }

      return res.status(500).json({
        success: false,
        error: 'Could not upload cover image. Please paste a hosted image URL instead.',
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Unexpected error uploading cover image.',
      });
    }
  });
}
