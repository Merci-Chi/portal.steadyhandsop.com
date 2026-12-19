-- Steady Hands portal only. No historical backfill.
create schema if not exists sh_receipts;
revoke all on schema sh_receipts from public, anon, authenticated;
create table if not exists sh_receipts.jobs (
 payment_id text primary key, queued_at timestamptz not null default now(),
 next_try timestamptz default now(), attempts int not null default 0,
 state text not null default 'pending', provider_id text, reason text,
 accepted_at timestamptz
);
alter table sh_receipts.jobs enable row level security;
create or replace function public.sh_receipt_job(op text, pid text default null, detail text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare j sh_receipts.jobs; a jsonb; r jsonb; uid uuid; addr text;
begin
 if op='queue' then
  insert into sh_receipts.jobs(payment_id) values(pid) on conflict do nothing;
 elsif op='claim' then
  update sh_receipts.jobs set state='review',reason='check_sent_folder',next_try=null
   where state='sending' and next_try<=now();
  update sh_receipts.jobs set state='review',reason='retry_limit',next_try=null
   where state in ('pending','working') and next_try<=now() and (attempts>=8 or queued_at<now()-interval '20 hours');
  update sh_receipts.jobs set state='working',attempts=attempts+1,next_try=now()+interval '3 minutes'
   where payment_id=(select payment_id from sh_receipts.jobs where state in ('pending','working')
    and next_try<=now() order by next_try for update skip locked limit 1) returning * into j;
  return to_jsonb(j);
 elsif op='lookup' then
  if to_regclass('public.sh_private_setup') is not null then
   select to_jsonb(s) into a from public.sh_private_setup s where s.square_order=pid limit 1;
   if a is not null then
    if a->>'kind'='ein' then
     select answers->>'email' into addr from public.sh_private_setup where id=(a->>'parent_id')::uuid and owner_id=(a->>'owner_id')::uuid;
    else addr:=a#>>'{answers,email}'; end if;
    return jsonb_build_object('email',addr,'kind',a->>'kind','amount',a->'amount','reg',a#>'{answers,reg}','local',a#>'{answers,local}','agent',a#>'{answers,agent}');
   end if;
  end if;
  if to_regclass('public.resource_orders') is not null then
   select to_jsonb(o) into r from public.resource_orders o
    where to_jsonb(o)->>'square_order_id'=pid or to_jsonb(o)->>'square_order'=pid limit 1;
   if r is not null then
    uid:=(r->>'user_id')::uuid;
    select email into addr from auth.users where id=uid;
    return jsonb_build_object('kind','digital','email',addr,'amount',r->'total_cents',
      'names',(select jsonb_agg(i->>'name') from jsonb_array_elements(case when jsonb_typeof(r->'items')='array' then r->'items' else '[]'::jsonb end) i));
   end if;
  end if;
  return '{}'::jsonb;
 elsif op='rotate' then
  a:=detail::jsonb;
  update public.portal_email_connections set encrypted_credentials=a->>'current'
   where project_id::text=pid and lower(email)='kiara@steadyhandsop.com'
    and provider=a->>'provider' and encrypted_credentials=a->>'previous';
  return jsonb_build_object('ok',found);
 elsif op='dispatch' then
  update sh_receipts.jobs set state='sending',next_try=now()+interval '3 minutes'
   where payment_id=pid and state='working' and next_try>now();
  return jsonb_build_object('ok',found);
 elsif op='accepted' then
  update sh_receipts.jobs set state='accepted',provider_id=detail,accepted_at=now(),next_try=null,reason=null where payment_id=pid and state='sending';
 elsif op in ('review','retry','ignored') then
  update sh_receipts.jobs set state=case when op='retry' then 'pending' else op end,reason=detail,
   next_try=case when op='retry' then now()+make_interval(mins=>least(120,2^attempts::int)::int) end
   where payment_id=pid and (state='working' or (state='sending' and op='review'));
 else raise exception 'Invalid receipt operation';
 end if;
 return '{}'::jsonb;
end $$;
revoke all on function public.sh_receipt_job(text,text,text) from public,anon,authenticated;
grant execute on function public.sh_receipt_job(text,text,text) to service_role;

create extension if not exists pg_net;
create extension if not exists pg_cron;
-- The worker key is generated in Vault. Copy the result below into the matching Edge secret.
do $$ begin
 if not exists(select 1 from vault.secrets where name='sh_receipt_worker') then
  perform vault.create_secret(gen_random_uuid()::text||gen_random_uuid()::text,'sh_receipt_worker');
 end if;
end $$;
select cron.schedule('sh-receipt-worker','* * * * *',$job$
 select net.http_post(url:='https://glonbvrcudwuzjundrii.supabase.co/functions/v1/purchase-receipts',
 headers:=jsonb_build_object('Content-Type','application/json','x-receipt-worker',(select decrypted_secret from vault.decrypted_secrets where name='sh_receipt_worker')),
 body:='{}'::jsonb,timeout_milliseconds:=50000)
 where exists(select 1 from sh_receipts.jobs where next_try<=now());
$job$);
select decrypted_secret as "RECEIPT_WORKER_KEY" from vault.decrypted_secrets where name='sh_receipt_worker';
