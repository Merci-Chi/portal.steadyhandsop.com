-- Internal ownership only. Install after reviewing existing payments and deploying
-- the reservation integration in the current square-subscriptions function.
begin;
create table if not exists public.website_payment_assignments (
 website_key text primary key,
 assigned_user_id uuid not null,
 assigned_project_id uuid not null,
 first_checkout_id text not null,
 first_payment_kind text not null check(first_payment_kind in ('development','hosting')),
 assigned_at timestamptz not null default now()
);
create table if not exists public.website_payment_reservations (
 website_key text primary key,
 user_id uuid not null,
 project_id uuid not null,
 reserved_at timestamptz not null default now()
);
alter table public.website_payment_assignments enable row level security;
alter table public.website_payment_reservations enable row level security;
revoke all on public.website_payment_assignments,public.website_payment_reservations from public,anon,authenticated;
grant all on public.website_payment_assignments,public.website_payment_reservations to service_role;
grant select on public.website_payment_assignments,public.website_payment_reservations to authenticated;
drop policy if exists website_assignments_admin_read on public.website_payment_assignments;
create policy website_assignments_admin_read on public.website_payment_assignments for select to authenticated using(exists(select 1 from public.team_permissions t where t.user_id=auth.uid() and t.role='ADMIN' and t.active=true));
drop policy if exists website_reservations_admin_read on public.website_payment_reservations;
create policy website_reservations_admin_read on public.website_payment_reservations for select to authenticated using(exists(select 1 from public.team_permissions t where t.user_id=auth.uid() and t.role='ADMIN' and t.active=true));
-- Normalize legacy direct site URLs and new wrapper URLs to the same identity.
-- The payment backend must independently validate the approved preview against its
-- authoritative catalog before reserving. This helper is not proof of authorization.
create or replace function public.website_payment_key(p_project_id uuid)
returns text language plpgsql stable security invoker set search_path=public,pg_temp as $$
declare p public.portal_website_projects%rowtype; u text; slug text; k text;
begin
 select * into p from public.portal_website_projects where id=p_project_id;
 if not found then raise exception 'Website not found'; end if;
 u:=p.details->'__approved_preview'->>'preview_url';
 if u ~ '^https://steadyhandsop[.]com/sites/preview[.]html[?]' then
  slug:=substring(u from '[?&]site=([A-Za-z0-9_-]+)(&|$)');
 elsif u ~ '^https://steadyhandsop[.]com/sites/[A-Za-z0-9_-]+(/|$)' then
  slug:=substring(u from '^https://steadyhandsop[.]com/sites/([A-Za-z0-9_-]+)');
 end if;
 if slug is not null then return 'site:'||lower(slug); end if;
 if u ~ '^https://steadyhandsop[.]com/Previews/generic[.]html[?]' then
  k:=substring(u from '[?&]sitekey=([A-Za-z0-9_-]+)(&|$)');
  if k is not null then return 'key:'||k; end if;
 end if;
 if u is not null and u<>'' then raise exception 'Preview identity requires review before payment'; end if;
 if p.details->>'__design_approved_at' is not null or p.preview_code is not null then raise exception 'Approved preview identity missing'; end if;
 return 'project:'||p.id::text;
end;$$;
-- Reserve BEFORE asking Square to create a payable link. No automatic expiration:
-- old links must be revoked and reconciled first.
create or replace function public.reserve_website_payment(p_project_id uuid,p_user_id uuid,p_verified_key text)
returns text language plpgsql security invoker set search_path=public,pg_temp as $$
declare k text; a public.website_payment_assignments%rowtype; r public.website_payment_reservations%rowtype;
begin
 if not exists(select 1 from public.portal_website_projects where id=p_project_id and user_id=p_user_id and status::text='awaiting_payment') then raise exception 'Website unavailable'; end if;
 k:=public.website_payment_key(p_project_id);
 if k is distinct from p_verified_key then raise exception 'Preview identity mismatch'; end if;
 perform pg_advisory_xact_lock(hashtextextended(k,0));
 select * into a from public.website_payment_assignments where website_key=k;
 if found and (a.assigned_user_id<>p_user_id or a.assigned_project_id<>p_project_id) then return 'unavailable'; end if;
 select * into r from public.website_payment_reservations where website_key=k;
 if found and (r.user_id<>p_user_id or r.project_id<>p_project_id) then return 'unavailable'; end if;
 insert into public.website_payment_reservations(website_key,user_id,project_id) values(k,p_user_id,p_project_id) on conflict do nothing;
 return 'ok';
end;$$;
-- Called only after server verifies a positive actual Square payment, with the
-- original persisted checkout identity. Never call on agreement or promo waiver.
create or replace function public.assign_website_after_payment(p_project_id uuid,p_user_id uuid,p_website_key text,p_checkout_id text,p_kind text)
returns text language plpgsql security invoker set search_path=public,pg_temp as $$
declare a public.website_payment_assignments%rowtype; r public.website_payment_reservations%rowtype;
begin
 if p_kind not in ('development','hosting') or coalesce(p_checkout_id,'')='' then raise exception 'Invalid payment reference'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_website_key,0));
 select * into a from public.website_payment_assignments where website_key=p_website_key;
 if found then
  if a.assigned_user_id=p_user_id and a.assigned_project_id=p_project_id then return 'ok'; end if;
  return 'conflict';
 end if;
 select * into r from public.website_payment_reservations where website_key=p_website_key;
 if not found or r.user_id<>p_user_id or r.project_id<>p_project_id then return 'missing_reservation'; end if;
 insert into public.website_payment_assignments(website_key,assigned_user_id,assigned_project_id,first_checkout_id,first_payment_kind) values(p_website_key,p_user_id,p_project_id,p_checkout_id,p_kind);
 return 'ok';
end;$$;
revoke all on function public.website_payment_key(uuid),public.reserve_website_payment(uuid,uuid,text),public.assign_website_after_payment(uuid,uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.website_payment_key(uuid),public.reserve_website_payment(uuid,uuid,text),public.assign_website_after_payment(uuid,uuid,text,text,text) to service_role;
commit;
