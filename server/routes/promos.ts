import express, { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import type { SupabaseClient } from '@supabase/supabase-js';

export type PromoPlacement = 'hero_banner' | 'ad_poster';

export interface StoredPromoRecord {
  id: string;
  placement: PromoPlacement;
  title: string;
  imageUrl: string;
  productId: string | null;
  category: string | null;
  fit: 'cover' | 'ambient-contain';
  bgClass: string | null;
  displayOrder: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

const DEFAULT_PROMOS: StoredPromoRecord[] = [
  {
    id: 'banner-winter-collection',
    placement: 'hero_banner',
    title: 'Winter Collection — Featured Fashion Arrivals',
    imageUrl: '/assets/aistudio/0a89140509cd5c3d268cfbf5f220f5a5_9e08ce68.jpg',
    productId: null,
    category: 'Fashion',
    fit: 'cover',
    bgClass: null,
    displayOrder: 1,
    isActive: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'banner-electronics-offers',
    placement: 'hero_banner',
    title: 'Exclusive Electronics & Gaming Deals',
    imageUrl: '/assets/aistudio/22e9707022c7f280eba0d32b9407eac0_e0b1caf1.jpg',
    productId: null,
    category: 'Electronics',
    fit: 'ambient-contain',
    bgClass: 'bg-gradient-to-r from-[#ff7a00] via-[#ff9200] to-[#ff6b00]',
    displayOrder: 2,
    isActive: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'banner-dropshoulder-tees',
    placement: 'hero_banner',
    title: 'Premium Drop-Shoulder T-Shirts Collection',
    imageUrl: '/assets/aistudio/bda7541d2ee3ee4718aad13e3a96701e__1__acc74d3a.jpg',
    productId: null,
    category: 'Fashion',
    fit: 'cover',
    bgClass: null,
    displayOrder: 3,
    isActive: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'banner-spring-glow-beauty',
    placement: 'hero_banner',
    title: 'Spring Glow Must-Haves — Beauty & Skincare',
    imageUrl: '/assets/aistudio/bdc5a5460c006fdc29993715f8f92c19_a6691014.jpg',
    productId: null,
    category: 'Beauty',
    fit: 'cover',
    bgClass: null,
    displayOrder: 4,
    isActive: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'poster-ugreen-powerbank',
    placement: 'ad_poster',
    title: 'UGREEN 100W 12000mAh Power Bank',
    imageUrl: '/assets/aistudio/2f019cce94a92e5a3f75716f08476ed5_50cf977a.jpg',
    productId: null,
    category: 'Electronics',
    fit: 'cover',
    bgClass: null,
    displayOrder: 1,
    isActive: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'poster-jetex-tg101',
    placement: 'ad_poster',
    title: 'JETE X TG101 Series Gaming Earbuds',
    imageUrl: '/assets/aistudio/a3ab6b078222c101def3486e2c069109_d358bca4.jpg',
    productId: null,
    category: 'Electronics',
    fit: 'cover',
    bgClass: null,
    displayOrder: 2,
    isActive: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'poster-ps5-headset',
    placement: 'ad_poster',
    title: 'PlayStation 5 DualSense Gaming Headset',
    imageUrl: '/assets/aistudio/5de2ed8347afed7ac12f76b6c5f5a642_828bde3a.jpg',
    productId: null,
    category: 'Electronics',
    fit: 'cover',
    bgClass: null,
    displayOrder: 3,
    isActive: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'poster-qarvion-pocket4',
    placement: 'ad_poster',
    title: 'Qarvion Pocket 4 — 4K Action Cam',
    imageUrl: '/assets/aistudio/1ba061319e869bb25a0c15cc1d7a49ab_5467af9c.jpg',
    productId: null,
    category: 'Electronics',
    fit: 'cover',
    bgClass: null,
    displayOrder: 4,
    isActive: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'poster-vozol-neon',
    placement: 'ad_poster',
    title: 'Vozol Neon Plug Max',
    imageUrl: '/assets/aistudio/1347e0bd5f4cf69209d9158037906155_f9009d96.jpg',
    productId: null,
    category: 'Electronics',
    fit: 'cover',
    bgClass: null,
    displayOrder: 5,
    isActive: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'poster-jbl-220tws',
    placement: 'ad_poster',
    title: 'JBL 220 TWS Bluetooth Earbuds',
    imageUrl: '/assets/aistudio/d74522d3ede36669dc267d1f22ac10dd_db7fec45.jpg',
    productId: null,
    category: 'Electronics',
    fit: 'cover',
    bgClass: null,
    displayOrder: 6,
    isActive: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'poster-ps5-controller',
    placement: 'ad_poster',
    title: 'Sony PlayStation 5 DualSense Controller',
    imageUrl: '/assets/aistudio/3620393d2cb1b0adbc0b3f2f0b2c7784_d299ab46.jpg',
    productId: null,
    category: 'Electronics',
    fit: 'cover',
    bgClass: null,
    displayOrder: 7,
    isActive: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
];

const PROMOS_DISK_FILE = path.join(process.cwd(), 'data', 'storefront_promos.json');
const PROMO_UPLOADS_DIR = path.join(process.cwd(), 'public', 'uploads', 'promos');

const isServerlessRuntime = Boolean(
  process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.NOW_REGION
);

let memoryPromosCache: StoredPromoRecord[] | null = null;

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

function mapDbRowToPromo(row: any): StoredPromoRecord {
  return {
    id: String(row.id),
    placement: row.placement === 'ad_poster' ? 'ad_poster' : 'hero_banner',
    title: String(row.title || ''),
    imageUrl: String(row.image_url || ''),
    productId: row.product_id ? String(row.product_id) : null,
    category: row.category ? String(row.category) : null,
    fit: row.fit === 'ambient-contain' ? 'ambient-contain' : 'cover',
    bgClass: row.bg_class ? String(row.bg_class) : null,
    displayOrder: Number.isFinite(Number(row.display_order)) ? Number(row.display_order) : 0,
    isActive: row.is_active !== false,
    createdAt: row.created_at || new Date().toISOString(),
    updatedAt: row.updated_at || new Date().toISOString(),
  };
}

function sortPromos(items: StoredPromoRecord[]): StoredPromoRecord[] {
  return [...items].sort((a, b) => {
    if (a.placement !== b.placement) {
      return a.placement === 'hero_banner' ? -1 : 1;
    }
    const orderDiff = (Number(a.displayOrder) || 0) - (Number(b.displayOrder) || 0);
    if (orderDiff !== 0) return orderDiff;
    return String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
  });
}

function readDiskPromos(): StoredPromoRecord[] {
  if (memoryPromosCache) {
    return sortPromos(memoryPromosCache);
  }
  try {
    if (fs.existsSync(PROMOS_DISK_FILE)) {
      const raw = fs.readFileSync(PROMOS_DISK_FILE, 'utf8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        memoryPromosCache = parsed;
        return sortPromos(parsed);
      }
    }
  } catch (err) {
    console.warn('[promos] Could not read disk promos file, initializing defaults:', err);
  }
  const seeded = DEFAULT_PROMOS.map((p) => ({ ...p }));
  memoryPromosCache = seeded;
  writeDiskPromos(seeded);
  return sortPromos(seeded);
}

function writeDiskPromos(items: StoredPromoRecord[]): void {
  memoryPromosCache = sortPromos(items);
  if (isServerlessRuntime) return;
  try {
    const dir = path.dirname(PROMOS_DISK_FILE);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(PROMOS_DISK_FILE, JSON.stringify(memoryPromosCache, null, 2), 'utf8');
  } catch (err) {
    console.warn('[promos] Could not write disk promos file:', err);
  }
}

async function enrichWithProducts(
  items: StoredPromoRecord[],
  db: SupabaseClient<any> | null
): Promise<Array<StoredPromoRecord & { product: any | null }>> {
  const productIds = Array.from(
    new Set(items.map((item) => item.productId).filter((id): id is string => Boolean(id)))
  );
  const productMap = new Map<string, any>();

  if (db && productIds.length > 0) {
    try {
      const { data: prodRows } = await db
        .from('products')
        .select('id, name, price, original_price, image_url, images, category_name')
        .in('id', productIds);
      if (Array.isArray(prodRows)) {
        for (const p of prodRows) {
          const imgs = Array.isArray(p.images) ? p.images : p.image_url ? [p.image_url] : [];
          productMap.set(String(p.id), {
            id: String(p.id),
            name: String(p.name || ''),
            price: Number(p.price || 0),
            originalPrice: Number(p.original_price || p.price || 0),
            image: p.image_url || imgs[0] || null,
            category: p.category_name || undefined,
          });
        }
      }
    } catch (err) {
      console.warn('[promos] Product enrichment warning:', err);
    }
  }

  return items.map((item) => ({
    ...item,
    product: item.productId ? productMap.get(item.productId) || null : null,
  }));
}

export function registerPromoRoutes(
  app: express.Express,
  deps: {
    supabaseAnon: SupabaseClient<any> | null;
    supabaseAdmin: SupabaseClient<any> | null;
  }
) {
  const { supabaseAnon, supabaseAdmin } = deps;

  async function loadAllPromos(
    db: SupabaseClient<any> | null
  ): Promise<{ items: StoredPromoRecord[]; storageSource: 'supabase' | 'local' }> {
    if (db) {
      const { data, error } = await db
        .from('storefront_promos')
        .select('*')
        .order('display_order', { ascending: true });

      if (!error && Array.isArray(data)) {
        if (data.length > 0) {
          return {
            items: sortPromos(data.map(mapDbRowToPromo)),
            storageSource: 'supabase',
          };
        }
        // Table exists but is empty — return empty or seed defaults only if untouched
        return {
          items: [],
          storageSource: 'supabase',
        };
      }

      if (error && !isMissingTableError(error)) {
        console.warn('[promos] Supabase query error, falling back to local store:', error.message);
      }
    }

    return {
      items: readDiskPromos(),
      storageSource: 'local',
    };
  }

  // ---------------------------------------------------------------------------
  // PUBLIC: GET /api/promos (active banners & advertising posters for storefront)
  // ---------------------------------------------------------------------------
  app.get('/api/promos', async (req: Request, res: Response) => {
    try {
      const db = supabaseAdmin || supabaseAnon;
      const placementParam = typeof req.query.placement === 'string' ? req.query.placement.trim() : '';
      const { items, storageSource } = await loadAllPromos(db);

      const activeItems = items.filter((item) => {
        if (!item.isActive) return false;
        if (placementParam === 'hero_banner' || placementParam === 'ad_poster') {
          return item.placement === placementParam;
        }
        return true;
      });

      const enriched = await enrichWithProducts(activeItems, db);
      return res.json({
        promos: enriched,
        banners: enriched.filter((p) => p.placement === 'hero_banner'),
        posters: enriched.filter((p) => p.placement === 'ad_poster'),
        storageSource,
      });
    } catch (err: any) {
      return res.status(500).json({
        error: err?.message || 'Failed to load storefront promos.',
      });
    }
  });

  // ---------------------------------------------------------------------------
  // ADMIN: GET /api/admin/promos (all banners & posters including inactive)
  // ---------------------------------------------------------------------------
  app.get('/api/admin/promos', async (req: Request, res: Response) => {
    try {
      const db = (req as any).adminSupabase || supabaseAdmin || supabaseAnon;
      const { items, storageSource } = await loadAllPromos(db);
      const enriched = await enrichWithProducts(items, db);
      return res.json({
        promos: enriched,
        banners: enriched.filter((p) => p.placement === 'hero_banner'),
        posters: enriched.filter((p) => p.placement === 'ad_poster'),
        storageSource,
        migrationPending: storageSource === 'local',
      });
    } catch (err: any) {
      return res.status(500).json({
        error: err?.message || 'Failed to load admin promos.',
      });
    }
  });

  // ---------------------------------------------------------------------------
  // ADMIN: POST /api/admin/promos (create hero banner or advertising poster)
  // ---------------------------------------------------------------------------
  app.post('/api/admin/promos', async (req: Request, res: Response) => {
    try {
      const db = (req as any).adminSupabase || supabaseAdmin;
      const {
        placement,
        title,
        imageUrl,
        productId = null,
        category = null,
        fit = 'cover',
        bgClass = null,
        displayOrder,
        isActive = true,
      } = req.body || {};

      const cleanPlacement: PromoPlacement = placement === 'ad_poster' ? 'ad_poster' : 'hero_banner';
      const cleanTitle = typeof title === 'string' ? title.trim() : '';
      const cleanImageUrl = typeof imageUrl === 'string' ? imageUrl.trim() : '';
      const cleanProductId = typeof productId === 'string' && productId.trim() ? productId.trim() : null;
      const cleanCategory = typeof category === 'string' && category.trim() ? category.trim() : null;
      const cleanFit: 'cover' | 'ambient-contain' = fit === 'ambient-contain' ? 'ambient-contain' : 'cover';
      const cleanBgClass = typeof bgClass === 'string' && bgClass.trim() ? bgClass.trim() : null;

      if (!cleanTitle) {
        return res.status(400).json({ error: 'Title is required.' });
      }
      if (!isSafeImageUrl(cleanImageUrl)) {
        return res.status(400).json({ error: 'A valid image URL or uploaded image is required.' });
      }

      const now = new Date().toISOString();
      const newId = `${cleanPlacement === 'hero_banner' ? 'banner' : 'poster'}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
      const numericOrder = Number.isFinite(Number(displayOrder))
        ? Math.max(0, Math.floor(Number(displayOrder)))
        : 0;

      // Try Supabase first
      if (db) {
        const { data, error } = await db
          .from('storefront_promos')
          .insert({
            id: newId,
            placement: cleanPlacement,
            title: cleanTitle,
            image_url: cleanImageUrl,
            product_id: cleanProductId,
            category: cleanCategory,
            fit: cleanFit,
            bg_class: cleanBgClass,
            display_order: numericOrder,
            is_active: Boolean(isActive),
            created_at: now,
            updated_at: now,
          })
          .select('*')
          .single();

        if (!error && data) {
          const [enriched] = await enrichWithProducts([mapDbRowToPromo(data)], db);
          return res.status(201).json({ success: true, promo: enriched, storageSource: 'supabase' });
        }

        if (error && !isMissingTableError(error)) {
          return res.status(400).json({ error: error.message });
        }
      }

      // Seamless fallback to persistent local JSON store when Supabase table isn't migrated yet
      const current = readDiskPromos();
      const nextOrder =
        numericOrder > 0
          ? numericOrder
          : current.filter((p) => p.placement === cleanPlacement).length + 1;

      const record: StoredPromoRecord = {
        id: newId,
        placement: cleanPlacement,
        title: cleanTitle,
        imageUrl: cleanImageUrl,
        productId: cleanProductId,
        category: cleanCategory,
        fit: cleanFit,
        bgClass: cleanBgClass,
        displayOrder: nextOrder,
        isActive: Boolean(isActive),
        createdAt: now,
        updatedAt: now,
      };
      writeDiskPromos([...current, record]);
      const [enriched] = await enrichWithProducts([record], db || supabaseAnon);
      return res.status(201).json({ success: true, promo: enriched, storageSource: 'local' });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to create promo.' });
    }
  });

  // ---------------------------------------------------------------------------
  // ADMIN: PATCH /api/admin/promos/:id (update banner or advertising poster)
  // ---------------------------------------------------------------------------
  app.patch('/api/admin/promos/:id', async (req: Request, res: Response) => {
    try {
      const db = (req as any).adminSupabase || supabaseAdmin;
      const promoId = String(req.params.id || '').trim();
      if (!promoId) {
        return res.status(400).json({ error: 'Promo ID is required.' });
      }

      const body = req.body || {};
      const now = new Date().toISOString();

      if (body.imageUrl !== undefined && !isSafeImageUrl(String(body.imageUrl || ''))) {
        return res.status(400).json({ error: 'A valid image URL or uploaded image is required.' });
      }

      // Try Supabase first
      if (db) {
        const updatePayload: Record<string, any> = { updated_at: now };
        if (body.placement !== undefined) {
          updatePayload.placement = body.placement === 'ad_poster' ? 'ad_poster' : 'hero_banner';
        }
        if (body.title !== undefined) {
          const cleanTitle = String(body.title || '').trim();
          if (!cleanTitle) return res.status(400).json({ error: 'Title cannot be empty.' });
          updatePayload.title = cleanTitle;
        }
        if (body.imageUrl !== undefined) {
          updatePayload.image_url = String(body.imageUrl).trim();
        }
        if (body.productId !== undefined) {
          updatePayload.product_id =
            typeof body.productId === 'string' && body.productId.trim() ? body.productId.trim() : null;
        }
        if (body.category !== undefined) {
          updatePayload.category =
            typeof body.category === 'string' && body.category.trim() ? body.category.trim() : null;
        }
        if (body.fit !== undefined) {
          updatePayload.fit = body.fit === 'ambient-contain' ? 'ambient-contain' : 'cover';
        }
        if (body.bgClass !== undefined) {
          updatePayload.bg_class =
            typeof body.bgClass === 'string' && body.bgClass.trim() ? body.bgClass.trim() : null;
        }
        if (body.displayOrder !== undefined && Number.isFinite(Number(body.displayOrder))) {
          updatePayload.display_order = Math.max(0, Math.floor(Number(body.displayOrder)));
        }
        if (body.isActive !== undefined) {
          updatePayload.is_active = Boolean(body.isActive);
        }

        const { data, error } = await db
          .from('storefront_promos')
          .update(updatePayload)
          .eq('id', promoId)
          .select('*')
          .single();

        if (!error && data) {
          const [enriched] = await enrichWithProducts([mapDbRowToPromo(data)], db);
          return res.json({ success: true, promo: enriched, storageSource: 'supabase' });
        }

        if (error && !isMissingTableError(error)) {
          return res.status(400).json({ error: error.message });
        }
      }

      // Fallback local store
      const current = readDiskPromos();
      const idx = current.findIndex((item) => item.id === promoId);
      if (idx === -1) {
        return res.status(404).json({ error: 'Promo item not found.' });
      }

      const existing = current[idx];
      const updated: StoredPromoRecord = {
        ...existing,
        placement:
          body.placement !== undefined
            ? body.placement === 'ad_poster'
              ? 'ad_poster'
              : 'hero_banner'
            : existing.placement,
        title: body.title !== undefined ? String(body.title).trim() || existing.title : existing.title,
        imageUrl: body.imageUrl !== undefined ? String(body.imageUrl).trim() : existing.imageUrl,
        productId:
          body.productId !== undefined
            ? typeof body.productId === 'string' && body.productId.trim()
              ? body.productId.trim()
              : null
            : existing.productId,
        category:
          body.category !== undefined
            ? typeof body.category === 'string' && body.category.trim()
              ? body.category.trim()
              : null
            : existing.category,
        fit:
          body.fit !== undefined
            ? body.fit === 'ambient-contain'
              ? 'ambient-contain'
              : 'cover'
            : existing.fit,
        bgClass:
          body.bgClass !== undefined
            ? typeof body.bgClass === 'string' && body.bgClass.trim()
              ? body.bgClass.trim()
              : null
            : existing.bgClass,
        displayOrder:
          body.displayOrder !== undefined && Number.isFinite(Number(body.displayOrder))
            ? Math.max(0, Math.floor(Number(body.displayOrder)))
            : existing.displayOrder,
        isActive: body.isActive !== undefined ? Boolean(body.isActive) : existing.isActive,
        updatedAt: now,
      };

      const nextList = [...current];
      nextList[idx] = updated;
      writeDiskPromos(nextList);

      const [enriched] = await enrichWithProducts([updated], db || supabaseAnon);
      return res.json({ success: true, promo: enriched, storageSource: 'local' });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to update promo.' });
    }
  });

  // ---------------------------------------------------------------------------
  // ADMIN: DELETE /api/admin/promos/:id
  // ---------------------------------------------------------------------------
  app.delete('/api/admin/promos/:id', async (req: Request, res: Response) => {
    try {
      const db = (req as any).adminSupabase || supabaseAdmin;
      const promoId = String(req.params.id || '').trim();
      if (!promoId) {
        return res.status(400).json({ error: 'Promo ID is required.' });
      }

      if (db) {
        const { error } = await db.from('storefront_promos').delete().eq('id', promoId);
        if (!error) {
          return res.json({ success: true, id: promoId, storageSource: 'supabase' });
        }
        if (!isMissingTableError(error)) {
          return res.status(400).json({ error: error.message });
        }
      }

      const current = readDiskPromos();
      const filtered = current.filter((item) => item.id !== promoId);
      if (filtered.length === current.length) {
        return res.status(404).json({ error: 'Promo item not found.' });
      }
      writeDiskPromos(filtered);
      return res.json({ success: true, id: promoId, storageSource: 'local' });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to delete promo.' });
    }
  });

  // ---------------------------------------------------------------------------
  // ADMIN: POST /api/admin/promos/upload-image (Supabase Storage + local fallback)
  // ---------------------------------------------------------------------------
  app.post('/api/admin/promos/upload-image', async (req: Request, res: Response) => {
    try {
      const { fileName, contentType, base64Data, placement = 'ad_poster' } = req.body || {};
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
      const folder = placement === 'hero_banner' ? 'banners' : 'posters';
      const uniqueFileName = `${folder}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}.${ext}`;
      const objectPath = `promos/${folder}/${uniqueFileName}`;

      // 1. Primary path: Supabase Storage ('product-images' bucket)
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
          console.warn('[promos/upload-image] Supabase storage fallback triggered:', storageErr);
        }
      }

      // 2. Fallback path: local public/uploads/promos/ directory
      if (!isServerlessRuntime) {
        if (!fs.existsSync(PROMO_UPLOADS_DIR)) {
          fs.mkdirSync(PROMO_UPLOADS_DIR, { recursive: true });
        }
        const diskPath = path.join(PROMO_UPLOADS_DIR, uniqueFileName);
        fs.writeFileSync(diskPath, fileBuffer);
        return res.json({
          success: true,
          url: `/uploads/promos/${uniqueFileName}`,
          path: diskPath,
          storageSource: 'local',
        });
      }

      return res.status(500).json({
        success: false,
        error: 'Could not upload promo image to storage. Please paste a hosted image URL instead.',
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Unexpected error uploading promo image.',
      });
    }
  });
}
