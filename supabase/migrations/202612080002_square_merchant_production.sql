-- Preserve old test records for explicit removal; never reinterpret them as live credentials.
begin;
alter table public.portal_square_merchant_connections drop constraint if exists portal_square_merchant_connections_environment_check;
alter table public.portal_square_merchant_connections add constraint portal_square_merchant_connections_environment_check check (environment in ('sandbox','production'));
alter table public.portal_square_merchant_connections alter column environment set default 'production';
-- Invalidate pending test authorizations before switching the callback to production.
delete from public.portal_square_oauth_states;
commit;
