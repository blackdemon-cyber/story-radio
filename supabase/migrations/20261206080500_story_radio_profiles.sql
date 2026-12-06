-- Private Story Radio user profiles. Deploy only to the owner's development project.
begin;
create table public.story_radio_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique,
  created_at timestamptz not null default now(),
  constraint story_radio_username_format check (username ~ '^[a-z0-9_]{3,24}$')
);
alter table public.story_radio_profiles enable row level security;
revoke all on table public.story_radio_profiles from public, anon, authenticated;
grant select on table public.story_radio_profiles to authenticated;
grant insert (user_id, username) on table public.story_radio_profiles to authenticated;
grant update (username) on table public.story_radio_profiles to authenticated;
create policy story_radio_profile_read_own on public.story_radio_profiles
  for select to authenticated using ((select auth.uid()) = user_id);
create policy story_radio_profile_create_own on public.story_radio_profiles
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy story_radio_profile_update_own on public.story_radio_profiles
  for update to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
comment on table public.story_radio_profiles is 'Private account profile; no story text, credentials or public directory. Account deletion is handled by Auth.';
commit;
