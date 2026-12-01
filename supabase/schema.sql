-- Portfolio Builder: one row per person, readable and writable only by that person.
-- Run once in Supabase → SQL Editor → New query → paste → Run.

create table if not exists public.profiles (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

-- Each signed-in person sees and changes only their own row.
drop policy if exists "own row: select" on public.profiles;
drop policy if exists "own row: insert" on public.profiles;
drop policy if exists "own row: update" on public.profiles;
drop policy if exists "own row: delete" on public.profiles;
create policy "own row: select" on public.profiles for select to authenticated using ((select auth.uid()) = user_id);
create policy "own row: insert" on public.profiles for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "own row: update" on public.profiles for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own row: delete" on public.profiles for delete to authenticated using ((select auth.uid()) = user_id);

-- If a person has turned on 2FA, their data is reachable only after the 2FA code was entered (aal2).
-- The check runs in a SECURITY DEFINER function because signed-in users cannot read auth.mfa_factors directly.
create or replace function public.aal_ok() returns boolean
  language sql stable security definer set search_path = ''
as $$
  select coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
      or not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified');
$$;
revoke all on function public.aal_ok() from public, anon;
grant execute on function public.aal_ok() to authenticated;

drop policy if exists "2fa required when enrolled" on public.profiles;
create policy "2fa required when enrolled" on public.profiles as restrictive for all to authenticated
  using (public.aal_ok()) with check (public.aal_ok());

-- Nobody who is not signed in can touch the table.
revoke all on public.profiles from anon;
grant select, insert, update, delete on public.profiles to authenticated;

-- Size guard: a profile is small; refuse anything absurd.
alter table public.profiles drop constraint if exists profiles_data_size;
alter table public.profiles add constraint profiles_data_size check (pg_column_size(data) < 200000);
