
-- Run in the portal project only after verifying portal_website_projects.id is UUID.
begin;
create table if not exists public.portal_email_connections (
 project_id uuid not null references public.portal_website_projects(id) on delete cascade,
 provider text not null check (provider in ('google','microsoft','custom')),
 email text not null,
 encrypted_credentials text not null,
 connected_at timestamptz not null default now(),
 primary key(project_id,provider)
);
create table if not exists public.portal_email_oauth_states (
 state_hash text primary key,
 project_id uuid not null references public.portal_website_projects(id) on delete cascade,
 owner_id uuid not null,
 provider text not null check (provider in ('google','microsoft')),
 verifier text not null,
 expires_at timestamptz not null
);
create index if not exists portal_email_oauth_states_expiry on public.portal_email_oauth_states(expires_at);
alter table public.portal_email_connections enable row level security;
alter table public.portal_email_oauth_states enable row level security;
revoke all on public.portal_email_connections,public.portal_email_oauth_states from public,anon,authenticated;
grant select,insert,update,delete on public.portal_email_connections,public.portal_email_oauth_states to service_role;
commit;
