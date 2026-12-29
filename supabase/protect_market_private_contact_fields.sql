-- Protect contact information on public.markets and read it only through market-scoped RLS.
revoke select on table public.markets from public, anon, authenticated;
revoke select (phone, owner_name, owner_id) on table public.markets from public, anon, authenticated;
grant select (id, n, la, lo, address, photo_url, description, created_at, updated_at) on table public.markets to anon, authenticated;

create table if not exists public.market_private_profiles (
  market_id text primary key references public.markets(id) on delete cascade,
  owner_name text,
  phone text,
  updated_at timestamptz not null default now()
);
alter table public.market_private_profiles enable row level security;
revoke all on table public.market_private_profiles from public, anon, authenticated;
grant select, insert, update on table public.market_private_profiles to authenticated;

drop policy if exists "Market admins can read own private market profile" on public.market_private_profiles;
create policy "Market admins can read own private market profile" on public.market_private_profiles for select to authenticated using (exists (select 1 from public.market_admins ma where ma.market_id=market_private_profiles.market_id and ma.user_id=(select auth.uid()) and ma.role in ('owner','manager')));
drop policy if exists "Market admins can insert own private market profile" on public.market_private_profiles;
create policy "Market admins can insert own private market profile" on public.market_private_profiles for insert to authenticated with check (exists (select 1 from public.market_admins ma where ma.market_id=market_private_profiles.market_id and ma.user_id=(select auth.uid()) and ma.role in ('owner','manager')));
drop policy if exists "Market admins can update own private market profile" on public.market_private_profiles;
create policy "Market admins can update own private market profile" on public.market_private_profiles for update to authenticated using (exists (select 1 from public.market_admins ma where ma.market_id=market_private_profiles.market_id and ma.user_id=(select auth.uid()) and ma.role in ('owner','manager'))) with check (exists (select 1 from public.market_admins ma where ma.market_id=market_private_profiles.market_id and ma.user_id=(select auth.uid()) and ma.role in ('owner','manager')));

insert into public.market_private_profiles (market_id, owner_name, phone, updated_at)
select id, owner_name, phone, now() from public.markets
on conflict (market_id) do update set owner_name=excluded.owner_name, phone=excluded.phone, updated_at=excluded.updated_at;

create or replace function public.sync_market_private_profile_from_market()
returns trigger language plpgsql security definer set search_path=''
as $function$
begin
  insert into public.market_private_profiles (market_id, owner_name, phone, updated_at)
  values (new.id, new.owner_name, new.phone, now())
  on conflict (market_id) do update set owner_name=excluded.owner_name, phone=excluded.phone, updated_at=excluded.updated_at;
  return new;
end;
$function$;
revoke all on function public.sync_market_private_profile_from_market() from public, anon, authenticated;
drop trigger if exists sync_market_private_profile_from_market on public.markets;
create trigger sync_market_private_profile_from_market after insert or update of owner_name, phone on public.markets for each row execute function public.sync_market_private_profile_from_market();
