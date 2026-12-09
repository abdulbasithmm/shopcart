-- =============================================================================
-- Shopcart Digital Products Storefront Migration (Idempotent)
-- Separate from physical `categories` and `products` tables so zero existing
-- physical catalog records are modified or duplicated.
-- =============================================================================

create table if not exists public.digital_categories (
  id text primary key,
  name text not null,
  slug text not null unique,
  description text not null default '',
  display_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.digital_products (
  id text primary key,
  title text not null,
  slug text not null unique,
  category_id text not null references public.digital_categories(id) on delete restrict,
  category_name text not null,
  tagline text not null default '',
  short_description text not null default '',
  full_description text not null default '',
  price numeric(12,2) not null default 0,
  original_price numeric(12,2) not null default 0,
  cover_image text not null,
  preview_images jsonb not null default '[]'::jsonb,
  file_format text not null default 'PDF',
  file_size text not null default '',
  version text not null default 'v1.0',
  compatibility text not null default '',
  license_type text not null default 'Personal License',
  delivery_note text not null default 'Instant download delivered via WhatsApp & email.',
  purchase_url text not null default '',
  preview_summary text not null default '',
  included_files jsonb not null default '[]'::jsonb,
  preview_highlights jsonb not null default '[]'::jsonb,
  is_featured boolean not null default false,
  is_active boolean not null default true,
  display_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.digital_products
  add column if not exists purchase_url text not null default '';

create index if not exists idx_digital_categories_order
  on public.digital_categories (display_order asc, name asc);

create index if not exists idx_digital_products_category_order
  on public.digital_products (category_id, display_order asc);

alter table public.digital_categories enable row level security;
alter table public.digital_products enable row level security;

drop policy if exists "Public can read active digital categories" on public.digital_categories;
create policy "Public can read active digital categories"
  on public.digital_categories
  for select
  using (is_active = true);

drop policy if exists "Public can read active digital products" on public.digital_products;
create policy "Public can read active digital products"
  on public.digital_products
  for select
  using (is_active = true);

drop policy if exists "Admins manage digital categories" on public.digital_categories;
create policy "Admins manage digital categories"
  on public.digital_categories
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

drop policy if exists "Admins manage digital products" on public.digital_products;
create policy "Admins manage digital products"
  on public.digital_products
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
