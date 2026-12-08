-- Client-initiated deletion of unused drafts only. Preserve submitted and financial records.
begin;
create or replace function public.delete_unsubmitted_portal_website(p_project_id uuid)
returns boolean language plpgsql security definer set search_path=public,pg_temp as $$
declare v_user uuid := auth.uid(); v_project public.portal_website_projects%rowtype;
begin
 if v_user is null then return false; end if;
 select * into v_project from public.portal_website_projects where id=p_project_id and user_id=v_user for update;
 if not found or v_project.status::text <> 'draft' or v_project.details->>'__design_approved_at' is not null or v_project.submitted_at is not null then return false; end if;
 if exists(select 1 from public.portal_project_agreements where project_id=p_project_id)
 or exists(select 1 from public.portal_square_merchant_connections where project_id=p_project_id)
 or exists(select 1 from public.portal_square_oauth_states where project_id=p_project_id)
 then return false; end if;
 -- Do not silently delete any related records: reject any referencing foreign-key rows.
 declare r record; has_rows boolean;
 begin
 for r in select c.conrelid::regclass as tbl, a.attname as col from pg_constraint c join pg_attribute a on a.attrelid=c.conrelid and a.attnum=c.conkey[1] where c.contype='f' and c.confrelid='public.portal_website_projects'::regclass and cardinality(c.conkey)=1
 loop
 execute format('select exists(select 1 from %s where %I=$1)',r.tbl,r.col) into has_rows using p_project_id;
 if has_rows then return false; end if;
 end loop;
 end;
 delete from public.portal_website_projects where id=p_project_id and user_id=v_user and status::text='draft';
 return found;
end;$$;
revoke all on function public.delete_unsubmitted_portal_website(uuid) from public,anon;
grant execute on function public.delete_unsubmitted_portal_website(uuid) to authenticated;
commit;