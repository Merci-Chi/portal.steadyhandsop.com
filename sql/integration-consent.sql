-- Run once on the portal project after the existing email and Square setup.
-- Existing grants stay usable. No acceptance is invented for a legacy connection.
begin;
-- Use the portal database, never the separate reservations database.
alter table public.portal_square_oauth_states
  add column if not exists expected_merchant_id text,
  add column if not exists expected_connected_at timestamptz;
alter table public.portal_square_merchant_connections
  add column if not exists vd_refresh_lock_id uuid,
  add column if not exists vd_refresh_lock_until timestamptz;
create table if not exists public.portal_integration_acceptances (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  project_id uuid not null,
  provider text not null check (provider in ('google','microsoft','custom','square')),
  choice text not null check (choice in ('gmail','workspace','microsoft','custom','square')),
  version text not null,
  disclosure jsonb not null,
  accepted_at timestamptz not null default now(),
  connected_at timestamptz,
  disconnected_at timestamptz,
  check (provider = case when choice in ('gmail','workspace') then 'google' else choice end),
  check (disconnected_at is null or connected_at is not null)
);
alter table public.portal_integration_acceptances enable row level security;
revoke all on public.portal_integration_acceptances from public, anon, authenticated, service_role;
grant select, insert on public.portal_integration_acceptances to service_role;
grant update (connected_at, disconnected_at) on public.portal_integration_acceptances to service_role;
create index if not exists acceptance_recent on public.portal_integration_acceptances (accepted_at desc,id);
create index if not exists acceptance_project on public.portal_integration_acceptances (project_id,provider);
alter table public.portal_email_oauth_states add column if not exists acceptance_id uuid references public.portal_integration_acceptances(id);
alter table public.portal_square_oauth_states add column if not exists acceptance_id uuid references public.portal_integration_acceptances(id);
alter table public.portal_email_connections add column if not exists acceptance_id uuid references public.portal_integration_acceptances(id);
alter table public.portal_square_merchant_connections add column if not exists acceptance_id uuid references public.portal_integration_acceptances(id);

-- Keep lifecycle changes in the same transaction as the actual connection.
-- Invoker rights only. The existing connection tables must remain service-role only.
create or replace function public.portal_record_connection_event()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  expected_provider text;
  expected_user uuid;
begin
  if tg_op = 'DELETE' then
    if old.acceptance_id is not null then
      update public.portal_integration_acceptances set disconnected_at=now()
      where id=old.acceptance_id and disconnected_at is null;
    end if;
    return old;
  end if;
  if tg_op = 'UPDATE' then
    if new.acceptance_id is not distinct from old.acceptance_id then return new; end if;
    if old.acceptance_id is not null then
      update public.portal_integration_acceptances set disconnected_at=now()
      where id=old.acceptance_id and disconnected_at is null;
    end if;
  end if;
  if tg_table_name='portal_email_connections' then
    expected_provider := new.provider;
  else
    expected_provider := 'square';
  end if;
  select p.user_id into expected_user from public.portal_website_projects p where p.id=new.project_id;
  update public.portal_integration_acceptances
    set connected_at=now()
    where id=new.acceptance_id and connected_at is null and user_id=expected_user
      and project_id=new.project_id and provider=expected_provider
      and accepted_at >= now() - interval '15 minutes';
  if not found then raise exception 'A current integration acceptance is required'; end if;
  return new;
end;
$$;
revoke all on function public.portal_record_connection_event() from public, anon, authenticated;
grant execute on function public.portal_record_connection_event() to service_role;
drop trigger if exists email_acceptance_event on public.portal_email_connections;
create trigger email_acceptance_event after insert or update of acceptance_id or delete
  on public.portal_email_connections for each row execute function public.portal_record_connection_event();
drop trigger if exists square_acceptance_event on public.portal_square_merchant_connections;
create trigger square_acceptance_event after insert or update of acceptance_id or delete
  on public.portal_square_merchant_connections for each row execute function public.portal_record_connection_event();
notify pgrst, 'reload schema';
commit;

select relrowsecurity as rls_enabled,
  has_table_privilege('anon',oid,'select') as anon_read,
  has_table_privilege('authenticated',oid,'insert') as browser_insert
from pg_class where oid='public.portal_integration_acceptances'::regclass;
