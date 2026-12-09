-- =============================================================================
-- Shopcart Engagement Analytics & Admin Promotional Offers Migration
-- Idempotent, RLS-protected, privacy-conscious (no PII stored).
-- Does NOT modify existing products, categories, customers, videos, or orders.
-- =============================================================================

create table if not exists public.storefront_analytics_events (
  id uuid primary key default gen_random_uuid(),
  event_type text not null check (
    event_type in (
      'product_view',
      'digital_view',
      'category_view',
      'search_query',
      'reel_view',
      'page_view',
      'whatsapp_click'
    )
  ),
  entity_id text,
  entity_label text,
  category text,
  search_query text,
  page text,
  created_at timestamptz not null default now()
);

create index if not exists idx_analytics_events_type_created
  on public.storefront_analytics_events (event_type, created_at desc);

create index if not exists idx_analytics_events_created
  on public.storefront_analytics_events (created_at desc);

alter table public.storefront_analytics_events enable row level security;

drop policy if exists "Public can log aggregate storefront events" on public.storefront_analytics_events;
create policy "Public can log aggregate storefront events"
  on public.storefront_analytics_events
  for insert
  with check (
    event_type in (
      'product_view',
      'digital_view',
      'category_view',
      'search_query',
      'reel_view',
      'page_view',
      'whatsapp_click'
    )
  );

drop policy if exists "Admins can read storefront analytics" on public.storefront_analytics_events;
create policy "Admins can read storefront analytics"
  on public.storefront_analytics_events
  for select
  using (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role = 'admin'
    )
  );

-- -----------------------------------------------------------------------------
-- Admin-Managed Promotional Campaigns (never alters product prices automatically)
-- -----------------------------------------------------------------------------
create table if not exists public.promotional_offers (
  id text primary key,
  title text not null,
  subtitle text not null default '',
  category text,
  product_ids jsonb not null default '[]'::jsonb,
  cta_label text not null default 'Explore Collection',
  display_order integer not null default 0,
  is_active boolean not null default true,
  starts_at timestamptz,
  ends_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_promotional_offers_active_order
  on public.promotional_offers (is_active, display_order asc);

alter table public.promotional_offers enable row level security;

drop policy if exists "Public can read active promotional offers" on public.promotional_offers;
create policy "Public can read active promotional offers"
  on public.promotional_offers
  for select
  using (is_active = true);

drop policy if exists "Admins manage promotional offers" on public.promotional_offers;
create policy "Admins manage promotional offers"
  on public.promotional_offers
  for all
  using (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role = 'admin'
    )
  )
  with check (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role = 'admin'
    )
  );
