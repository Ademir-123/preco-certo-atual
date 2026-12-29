revoke select on table public.markets from public,anon,authenticated;
revoke select (phone,owner_name,owner_id) on table public.markets from public,anon,authenticated;
grant select (id,n,la,lo,address,photo_url,description,created_at,updated_at) on table public.markets to anon,authenticated;
create or replace function public.get_my_market_private_profile(p_market_id text) returns jsonb language sql stable security definer set search_path=''
as $function$
 select jsonb_build_object('owner_name',m.owner_name,'phone',m.phone) from public.markets as m
 where m.id=p_market_id and exists(select 1 from public.market_admins as ma where ma.market_id=m.id and ma.user_id=(select auth.uid()) and ma.role in('owner','manager')) limit 1;
$function$;
revoke all on function public.get_my_market_private_profile(text) from public,anon;
grant execute on function public.get_my_market_private_profile(text) to authenticated;
