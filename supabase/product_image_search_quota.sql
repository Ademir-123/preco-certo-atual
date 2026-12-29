alter table public.offers add column if not exists img_source_url text,add column if not exists img_license text,add column if not exists img_license_url text,add column if not exists img_author text,add column if not exists img_provider text;
create table if not exists public.product_image_search_usage(id bigint generated always as identity primary key,user_id uuid not null references auth.users(id) on delete cascade,market_id text not null references public.markets(id) on delete cascade,created_at timestamptz not null default now());
alter table public.product_image_search_usage enable row level security;
revoke all on table public.product_image_search_usage from anon,authenticated;
grant all on table public.product_image_search_usage to service_role;
create index if not exists product_image_search_usage_user_created_idx on public.product_image_search_usage(user_id,created_at desc);
create index if not exists product_image_search_usage_market_created_idx on public.product_image_search_usage(market_id,created_at desc);
drop policy if exists "Service role manages product image search usage" on public.product_image_search_usage;
create policy "Service role manages product image search usage" on public.product_image_search_usage for all to service_role using(true) with check(true);
create or replace function public.reserve_product_image_search(p_user_id uuid,p_market_id text,p_max_per_hour integer default 10,p_max_per_market_day integer default 50) returns jsonb language plpgsql security definer set search_path=''
as $function$
declare v_user_count integer;v_market_count integer;
begin
 if p_user_id is null or p_market_id is null or length(trim(p_market_id))=0 then return jsonb_build_object('allowed',false,'limit_reason','invalid_request');end if;
 perform pg_advisory_xact_lock(hashtext(p_user_id::text),0);perform pg_advisory_xact_lock(hashtext(p_market_id),1);
 select count(*)::integer into v_user_count from public.product_image_search_usage where user_id=p_user_id and created_at>=now()-interval '1 hour';
 if v_user_count>=greatest(1,least(coalesce(p_max_per_hour,10),100)) then return jsonb_build_object('allowed',false,'limit_reason','user_hourly_limit','retry_after_seconds',3600);end if;
 select count(*)::integer into v_market_count from public.product_image_search_usage where market_id=p_market_id and created_at>=date_trunc('day',now());
 if v_market_count>=greatest(1,least(coalesce(p_max_per_market_day,50),1000)) then return jsonb_build_object('allowed',false,'limit_reason','market_daily_limit','retry_after_seconds',greatest(1,extract(epoch from(date_trunc('day',now())+interval '1 day'-now()))::integer));end if;
 insert into public.product_image_search_usage(user_id,market_id) values(p_user_id,p_market_id);return jsonb_build_object('allowed',true);
end;$function$;
revoke all on function public.reserve_product_image_search(uuid,text,integer,integer) from public,anon,authenticated;
grant execute on function public.reserve_product_image_search(uuid,text,integer,integer) to service_role;
