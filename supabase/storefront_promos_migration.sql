-- ==============================================================================
-- SHOPCART STOREFRONT PROMOS MIGRATION (HERO BANNERS & ADVERTISING POSTERS)
-- ==============================================================================
-- Idempotent migration that creates public.storefront_promos for managing:
--   1. Homepage Hero Carousel Banners (placement = 'hero_banner')
--   2. Homepage Advertising Posters Rail (placement = 'ad_poster')
-- Supports direct product linking (product_id -> public.products.id) and
-- optional fallback category linking.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.storefront_promos (
  id TEXT PRIMARY KEY,
  placement TEXT NOT NULL CHECK (placement IN ('hero_banner', 'ad_poster')),
  title TEXT NOT NULL,
  image_url TEXT NOT NULL,
  product_id TEXT REFERENCES public.products(id) ON DELETE SET NULL,
  category TEXT,
  fit TEXT NOT NULL DEFAULT 'cover' CHECK (fit IN ('cover', 'ambient-contain')),
  bg_class TEXT,
  display_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_storefront_promos_placement_order
  ON public.storefront_promos(placement, is_active, display_order);

CREATE INDEX IF NOT EXISTS idx_storefront_promos_product_id
  ON public.storefront_promos(product_id);

ALTER TABLE public.storefront_promos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public Read Active Storefront Promos" ON public.storefront_promos;
CREATE POLICY "Public Read Active Storefront Promos"
  ON public.storefront_promos
  FOR SELECT
  USING (is_active = true);

DROP POLICY IF EXISTS "Admin Manage Storefront Promos" ON public.storefront_promos;
CREATE POLICY "Admin Manage Storefront Promos"
  ON public.storefront_promos
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND role = 'admin'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND role = 'admin'
    )
  );

-- Seed default Hero Banners (idempotent)
INSERT INTO public.storefront_promos
  (id, placement, title, image_url, product_id, category, fit, bg_class, display_order, is_active)
VALUES
  (
    'banner-winter-collection',
    'hero_banner',
    'Winter Collection — Featured Fashion Arrivals',
    '/assets/aistudio/0a89140509cd5c3d268cfbf5f220f5a5_9e08ce68.jpg',
    NULL,
    'Fashion',
    'cover',
    NULL,
    1,
    true
  ),
  (
    'banner-electronics-offers',
    'hero_banner',
    'Exclusive Electronics & Gaming Deals',
    '/assets/aistudio/22e9707022c7f280eba0d32b9407eac0_e0b1caf1.jpg',
    NULL,
    'Electronics',
    'ambient-contain',
    'bg-gradient-to-r from-[#ff7a00] via-[#ff9200] to-[#ff6b00]',
    2,
    true
  ),
  (
    'banner-dropshoulder-tees',
    'hero_banner',
    'Premium Drop-Shoulder T-Shirts Collection',
    '/assets/aistudio/bda7541d2ee3ee4718aad13e3a96701e__1__acc74d3a.jpg',
    NULL,
    'Fashion',
    'cover',
    NULL,
    3,
    true
  ),
  (
    'banner-spring-glow-beauty',
    'hero_banner',
    'Spring Glow Must-Haves — Beauty & Skincare',
    '/assets/aistudio/bdc5a5460c006fdc29993715f8f92c19_a6691014.jpg',
    NULL,
    'Beauty',
    'cover',
    NULL,
    4,
    true
  )
ON CONFLICT (id) DO NOTHING;

-- Seed default Advertising Posters (idempotent)
INSERT INTO public.storefront_promos
  (id, placement, title, image_url, product_id, category, fit, bg_class, display_order, is_active)
VALUES
  (
    'poster-ugreen-powerbank',
    'ad_poster',
    'UGREEN 100W 12000mAh Power Bank',
    '/assets/aistudio/2f019cce94a92e5a3f75716f08476ed5_50cf977a.jpg',
    NULL,
    'Electronics',
    'cover',
    NULL,
    1,
    true
  ),
  (
    'poster-jetex-tg101',
    'ad_poster',
    'JETE X TG101 Series Gaming Earbuds',
    '/assets/aistudio/a3ab6b078222c101def3486e2c069109_d358bca4.jpg',
    NULL,
    'Electronics',
    'cover',
    NULL,
    2,
    true
  ),
  (
    'poster-ps5-headset',
    'ad_poster',
    'PlayStation 5 DualSense Gaming Headset',
    '/assets/aistudio/5de2ed8347afed7ac12f76b6c5f5a642_828bde3a.jpg',
    NULL,
    'Electronics',
    'cover',
    NULL,
    3,
    true
  ),
  (
    'poster-qarvion-pocket4',
    'ad_poster',
    'Qarvion Pocket 4 — 4K Action Cam',
    '/assets/aistudio/1ba061319e869bb25a0c15cc1d7a49ab_5467af9c.jpg',
    NULL,
    'Electronics',
    'cover',
    NULL,
    4,
    true
  ),
  (
    'poster-vozol-neon',
    'ad_poster',
    'Vozol Neon Plug Max',
    '/assets/aistudio/1347e0bd5f4cf69209d9158037906155_f9009d96.jpg',
    NULL,
    'Electronics',
    'cover',
    NULL,
    5,
    true
  ),
  (
    'poster-jbl-220tws',
    'ad_poster',
    'JBL 220 TWS Bluetooth Earbuds',
    '/assets/aistudio/d74522d3ede36669dc267d1f22ac10dd_db7fec45.jpg',
    NULL,
    'Electronics',
    'cover',
    NULL,
    6,
    true
  ),
  (
    'poster-ps5-controller',
    'ad_poster',
    'Sony PlayStation 5 DualSense Controller',
    '/assets/aistudio/3620393d2cb1b0adbc0b3f2f0b2c7784_d299ab46.jpg',
    NULL,
    'Electronics',
    'cover',
    NULL,
    7,
    true
  )
ON CONFLICT (id) DO NOTHING;

NOTIFY pgrst, 'reload schema';
