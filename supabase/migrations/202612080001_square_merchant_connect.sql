-- Dedicated merchant OAuth storage; never use these tables for Steady Hands billing.
begin;
create table if not exists public.portal_square_oauth_states (
  state_hash text primary key,
  project_id uuid not null unique references public.portal_website_projects(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  expires_at timestamptz not null,
  consumed_at timestamptz
);
create table if not exists public.portal_square_merchant_connections (
  project_id uuid primary key references public.portal_website_projects(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete restrict,
  merchant_id text not null unique,
  encrypted_tokens text not null,
  expires_at timestamptz not null,
  connected_at timestamptz not null default now(),
  environment text not null default 'sandbox' check (environment = 'sandbox')
);
alter table public.portal_square_oauth_states enable row level security;
alter table public.portal_square_merchant_connections enable row level security;
revoke all on public.portal_square_oauth_states, public.portal_square_merchant_connections from public, anon, authenticated;
grant select, insert, update, delete on public.portal_square_oauth_states, public.portal_square_merchant_connections to service_role;
commit;
