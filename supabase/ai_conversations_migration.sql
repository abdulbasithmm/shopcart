-- =============================================================================
-- Shopcart AI — Consent-Based Private Conversation Storage Migration
-- Strict PostgreSQL Row Level Security (RLS):
--   - Customers can ONLY read, create, update, and delete their own conversations.
--   - Anonymous / public access is completely revoked.
--   - Explicit user consent (consent_given = true) is enforced by CHECK constraint & RLS.
-- Does NOT modify existing products, categories, customers, videos, or orders.
-- =============================================================================

create table if not exists public.ai_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'New Conversation' check (char_length(title) <= 160),
  messages jsonb not null default '[]'::jsonb check (jsonb_typeof(messages) = 'array'),
  consent_given boolean not null default true check (consent_given = true),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_ai_conversations_user_updated
  on public.ai_conversations (user_id, updated_at desc);

alter table public.ai_conversations enable row level security;

revoke all on table public.ai_conversations from anon;
revoke all on table public.ai_conversations from public;
grant select, insert, update, delete on table public.ai_conversations to authenticated;

drop policy if exists "Customers can read own AI conversations" on public.ai_conversations;
create policy "Customers can read own AI conversations"
  on public.ai_conversations
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Customers can insert own consented AI conversations" on public.ai_conversations;
create policy "Customers can insert own consented AI conversations"
  on public.ai_conversations
  for insert
  to authenticated
  with check (auth.uid() = user_id and consent_given = true);

drop policy if exists "Customers can update own consented AI conversations" on public.ai_conversations;
create policy "Customers can update own consented AI conversations"
  on public.ai_conversations
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id and consent_given = true);

drop policy if exists "Customers can delete own AI conversations" on public.ai_conversations;
create policy "Customers can delete own AI conversations"
  on public.ai_conversations
  for delete
  to authenticated
  using (auth.uid() = user_id);
