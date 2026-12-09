-- ============================================================================
-- SHOPCART STUDIO DATABASE MIGRATION (Additive & Idempotent)
-- Safe to run multiple times without modifying existing Shop or Digital tables.
-- ============================================================================

-- 1. Studio Services (Website Development & App Development)
create table if not exists public.studio_services (
  id text primary key,
  slug text not null unique,
  category text not null check (category in ('website', 'app')),
  title text not null,
  short_description text not null default '',
  deliverables jsonb not null default '[]'::jsonb,
  whatsapp_message text not null default '',
  is_featured boolean not null default false,
  is_active boolean not null default true,
  display_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_studio_services_cat_active_order
  on public.studio_services (category, is_active, display_order);

-- 2. Studio Templates Showcase (Admin-Managed with Live Preview HTML & Prompts)
create table if not exists public.studio_templates (
  id text primary key,
  slug text not null unique,
  title text not null,
  category text not null check (
    category in (
      'E-commerce Website',
      'Business Website',
      'Portfolio Website',
      'Personal Website',
      'Landing Page',
      'Agency Website',
      'SaaS Website',
      'Restaurant Website',
      'Website Templates',
      'E-commerce Templates',
      'Portfolio Templates',
      'App UI Templates',
      'Dashboard Templates',
      'AI Prompts',
      'Business Website Prompts'
    )
  ),
  short_description text not null default '',
  preview_image text not null default '',
  preview_url text not null default '',
  preview_html text not null default '',
  pricing_tier text not null default 'free' check (pricing_tier in ('free', 'premium')),
  prompt_content text not null default '',
  download_url text not null default '',
  digital_product_id text not null default '',
  is_featured boolean not null default false,
  is_active boolean not null default true,
  display_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Additive upgrade for existing installations (never drops or resets existing rows)
alter table public.studio_templates
  add column if not exists preview_html text not null default '';

create index if not exists idx_studio_templates_tier_active_order
  on public.studio_templates (pricing_tier, is_active, display_order);

create index if not exists idx_studio_templates_category
  on public.studio_templates (category, is_active);

-- 3. External AI Builder Links (Admin-Configurable)
create table if not exists public.studio_ai_builders (
  id text primary key,
  slug text not null unique,
  name text not null,
  tagline text not null default '',
  description text not null default '',
  launch_url text not null,
  usage_note text not null default '',
  display_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_studio_ai_builders_active_order
  on public.studio_ai_builders (is_active, display_order);

-- 4. Enable Row Level Security (RLS)
alter table public.studio_services enable row level security;
alter table public.studio_templates enable row level security;
alter table public.studio_ai_builders enable row level security;

-- Public read access (active records only)
drop policy if exists "Public read active studio services" on public.studio_services;
create policy "Public read active studio services"
  on public.studio_services
  for select
  using (is_active = true);

drop policy if exists "Public read active studio templates" on public.studio_templates;
create policy "Public read active studio templates"
  on public.studio_templates
  for select
  using (is_active = true);

drop policy if exists "Public read active studio ai builders" on public.studio_ai_builders;
create policy "Public read active studio ai builders"
  on public.studio_ai_builders
  for select
  using (is_active = true);

-- Admin full management policies (authoritative profiles.role = 'admin' check)
drop policy if exists "Admins manage studio services" on public.studio_services;
create policy "Admins manage studio services"
  on public.studio_services
  for all
  using (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and lower(coalesce(p.role, '')) = 'admin'
    )
  )
  with check (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and lower(coalesce(p.role, '')) = 'admin'
    )
  );

drop policy if exists "Admins manage studio templates" on public.studio_templates;
create policy "Admins manage studio templates"
  on public.studio_templates
  for all
  using (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and lower(coalesce(p.role, '')) = 'admin'
    )
  )
  with check (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and lower(coalesce(p.role, '')) = 'admin'
    )
  );

drop policy if exists "Admins manage studio ai builders" on public.studio_ai_builders;
create policy "Admins manage studio ai builders"
  on public.studio_ai_builders
  for all
  using (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and lower(coalesce(p.role, '')) = 'admin'
    )
  )
  with check (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and lower(coalesce(p.role, '')) = 'admin'
    )
  );

-- 5. Seed Core Studio Services (No fabricated pricing; inquiries route to WhatsApp)
insert into public.studio_services
  (id, slug, category, title, short_description, deliverables, whatsapp_message, is_featured, is_active, display_order)
values
  ('svc-web-business', 'business-websites', 'website', 'Business Websites',
   'Clean, mobile-first company websites designed to showcase services, build credibility, and convert leads via WhatsApp and contact forms.',
   '["Responsive mobile-first design", "Service & company profile pages", "WhatsApp & lead capture forms", "On-page SEO structure"]'::jsonb,
   'Hello Shopcart Studio, I want to build a Business Website. Please share the details and pricing.',
   true, true, 1),
  ('svc-web-ecommerce', 'ecommerce-websites', 'website', 'E-commerce Websites',
   'Complete online storefronts with product catalogs, category filters, cart workflows, admin management, and direct checkout or WhatsApp ordering.',
   '["Product catalog & category filtering", "Shopping cart & order workflow", "Admin inventory management", "Fast mobile shopping experience"]'::jsonb,
   'Hello Shopcart Studio, I want to build an E-commerce Website. Please share the details and pricing.',
   true, true, 2),
  ('svc-web-portfolio', 'portfolio-websites', 'website', 'Portfolio Websites',
   'Editorial showcase websites for designers, developers, photographers, and creators to present work clearly across desktop and mobile.',
   '["Project gallery & case studies", "Custom brand typography & layout", "Direct inquiry & social links", "Fast image loading"]'::jsonb,
   'Hello Shopcart Studio, I want to build a Portfolio Website. Please share the details and pricing.',
   false, true, 3),
  ('svc-web-landing', 'landing-pages', 'website', 'Landing Pages',
   'Focused single-page websites built for product launches, campaigns, events, and high-intent customer conversions.',
   '["Clear offer & hero hierarchy", "Conversion-focused CTA sections", "Mobile-optimized speed", "Lead capture or WhatsApp handoff"]'::jsonb,
   'Hello Shopcart Studio, I want to build a Landing Page. Please share the details and pricing.',
   false, true, 4),
  ('svc-web-agency', 'agency-websites', 'website', 'Agency Websites',
   'Structured digital agency and studio websites highlighting capabilities, process, case studies, and direct consultation booking.',
   '["Multi-section service architecture", "Work showcase & process layout", "Consultation & brief intake", "Modern studio visual identity"]'::jsonb,
   'Hello Shopcart Studio, I want to build an Agency Website. Please share the details and pricing.',
   false, true, 5),
  ('svc-web-personal', 'personal-websites', 'website', 'Personal Websites',
   'Clean personal brand hubs for founders, consultants, educators, and speakers with bio, links, writing, and contact options.',
   '["Personal brand profile & bio", "Featured links & media hub", "Contact & booking links", "Easy future updates"]'::jsonb,
   'Hello Shopcart Studio, I want to build a Personal Website. Please share the details and pricing.',
   false, true, 6),
  ('svc-app-android', 'android-applications', 'app', 'Android Applications',
   'Dedicated Android mobile apps built for customer engagement, commerce, utilities, and streamlined mobile workflows.',
   '["Android-first navigation & UI", "Account & notification readiness", "Backend & database integration", "Play Store preparation guidance"]'::jsonb,
   'Hello Shopcart Studio, I want to build an Android Application. Please share the details and pricing.',
   true, true, 7),
  ('svc-app-web', 'web-applications', 'app', 'Web Applications',
   'Interactive browser-based SaaS and utility apps that work smoothly on desktop and mobile with secure authentication and cloud databases.',
   '["Modern React & TypeScript architecture", "User accounts & role permissions", "Cloud database & API backend", "Installable mobile web support"]'::jsonb,
   'Hello Shopcart Studio, I want to build a Web Application. Please share the details and pricing.',
   true, true, 8),
  ('svc-app-business', 'business-management-apps', 'app', 'Business Management Apps',
   'Internal dashboards and operations tools for managing inventory, staff tasks, orders, customers, and daily business workflows.',
   '["Role-based staff & admin access", "Inventory, billing or task modules", "Searchable records & exports", "Real-time cloud sync"]'::jsonb,
   'Hello Shopcart Studio, I want to build a Business Management App. Please share the details and pricing.',
   false, true, 9),
  ('svc-app-booking', 'booking-applications', 'app', 'Booking Applications',
   'Appointment, slot, and reservation apps for clinics, salons, rentals, events, and local service providers.',
   '["Service & time-slot selection", "Customer booking confirmations", "Admin schedule management", "WhatsApp reminder handoff"]'::jsonb,
   'Hello Shopcart Studio, I want to build a Booking Application. Please share the details and pricing.',
   false, true, 10),
  ('svc-app-portal', 'customer-portals', 'app', 'Customer Portals',
   'Authenticated client dashboards where customers can view orders, download files, submit requests, and track updates securely.',
   '["Private customer login & profiles", "Order, file or ticket history", "Row-level data isolation", "Mobile-friendly account workspace"]'::jsonb,
   'Hello Shopcart Studio, I want to build a Customer Portal. Please share the details and pricing.',
   false, true, 11),
  ('svc-app-ai', 'ai-powered-applications', 'app', 'AI-powered Applications',
   'Custom applications integrating AI chat, document or image analysis, smart search, and automated customer workflows.',
   '["Server-side AI API integration", "Grounded knowledge & catalog search", "Safe fallback & quota handling", "Custom prompt & workflow design"]'::jsonb,
   'Hello Shopcart Studio, I want to build an AI-powered Application. Please share the details and pricing.',
   true, true, 12)
on conflict (id) do nothing;

-- 6. Seed Default External AI Builders (Admin-Editable; honest usage notes)
insert into public.studio_ai_builders
  (id, slug, name, tagline, description, launch_url, usage_note, display_order, is_active)
values
  ('builder-google-ai-studio', 'google-ai-studio', 'Google AI Studio',
   'Build web apps & prototypes with Gemini',
   'Paste your Shopcart Studio build prompt directly into Google AI Studio Build to generate interactive React web apps and AI features.',
   'https://aistudio.google.com/',
   'External platform managed by Google. Account sign-in and platform usage/rate limits apply.',
   1, true),
  ('builder-lovable', 'lovable', 'Lovable',
   'Prompt-to-full-stack web app builder',
   'Use your structured website or app prompt in Lovable to scaffold UI layouts, pages, and full-stack workflows visually.',
   'https://lovable.dev/',
   'Third-party platform. Check Lovable plans for current free tier allowances and paid limits.',
   2, true),
  ('builder-replit', 'replit', 'Replit',
   'Cloud IDE & AI Agent workspace',
   'Bring your detailed Shopcart Studio specification into Replit Agent to build, edit code, and host web or backend projects.',
   'https://replit.com/',
   'Third-party platform. Usage quotas and hosting plans are governed by Replit.',
   3, true)
on conflict (id) do nothing;
