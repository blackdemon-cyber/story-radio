-- Apply only to the owner-approved development Supabase project after tests.
-- Supabase anonymous Auth users use the authenticated role. Local guest mode
-- does not create a Supabase user and does not require any database access.
begin;
create policy story_radio_profile_permanent_only
  on public.story_radio_profiles
  as restrictive
  for all
  to authenticated
  using ((select auth.jwt()->'is_anonymous') = 'false'::jsonb)
  with check ((select auth.jwt()->'is_anonymous') = 'false'::jsonb);
comment on policy story_radio_profile_permanent_only on public.story_radio_profiles
  is 'Require a signed permanent-user JWT claim; missing or anonymous claims fail closed. Existing ownership policies remain required.';
commit;
