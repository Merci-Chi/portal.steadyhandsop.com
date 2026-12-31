create table if not exists public.portal_gbp_requests (
 user_id uuid primary key references auth.users(id) on delete cascade,
 business_name text not null check (char_length(business_name) between 1 and 160),
 status text not null default 'requested' check(status in ('requested','invited','manager_confirmed','closed')),
 updated_at timestamptz not null default now()
);
create table if not exists public.portal_gbp_connections (
 user_id uuid primary key references auth.users(id) on delete cascade,
 nonce uuid,
 encrypted_refresh_token text,
 selected_profiles jsonb not null default '[]'::jsonb check(jsonb_typeof(selected_profiles)='array'),
 authorized_at timestamptz,
 updated_at timestamptz not null default now()
);
create table if not exists public.portal_gbp_oauth_states (
 state_hash text primary key,
 user_id uuid not null references auth.users(id) on delete cascade,
 nonce uuid not null,
 verifier text not null,
 expires_at timestamptz not null
);
create index if not exists portal_gbp_states_user_idx on public.portal_gbp_oauth_states(user_id);
create index if not exists portal_gbp_states_expiry_idx on public.portal_gbp_oauth_states(expires_at);
alter table public.portal_gbp_requests enable row level security;
alter table public.portal_gbp_connections enable row level security;
alter table public.portal_gbp_oauth_states enable row level security;
revoke all on public.portal_gbp_requests,public.portal_gbp_connections,public.portal_gbp_oauth_states from public,anon,authenticated;
grant select,insert,update,delete on public.portal_gbp_requests,public.portal_gbp_connections,public.portal_gbp_oauth_states to service_role;