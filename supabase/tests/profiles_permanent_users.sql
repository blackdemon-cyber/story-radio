-- Disposable PostgreSQL CI only. Never run on live project.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"is_anonymous":false}',true);
insert into public.story_radio_profiles(user_id,username) values ('00000000-0000-4000-8000-000000000001','permanent_reader');
do $$ begin
  if (select count(*) from public.story_radio_profiles) <> 1 then raise exception 'Permanent user lost access'; end if;
end $$;
select set_config('request.jwt.claims','{"is_anonymous":true}',true);
do $$ declare changed integer; begin
  if (select count(*) from public.story_radio_profiles) <> 0 then raise exception 'Anonymous authenticated user read profile'; end if;
  update public.story_radio_profiles set username='anonymous_edit';
  get diagnostics changed=row_count;
  if changed<>0 then raise exception 'Anonymous authenticated user updated profile'; end if;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
do $$ begin
  begin
    insert into public.story_radio_profiles(user_id,username) values ('00000000-0000-4000-8000-000000000002','anonymous_new');
    raise exception 'Anonymous authenticated user inserted profile';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{}',true);
do $$ begin
  if (select count(*) from public.story_radio_profiles) <> 0 then raise exception 'Missing identity claim allowed access'; end if;
end $$;
-- A permissive future policy must not override the restrictive permanent-user gate.
reset role;
create policy fixture_permissive on public.story_radio_profiles for select to authenticated using (true);
set local role authenticated;
select set_config('request.jwt.claims','{"is_anonymous":true}',true);
do $$ begin
  if (select count(*) from public.story_radio_profiles) <> 0 then raise exception 'Permissive policy bypassed permanent-user gate'; end if;
end $$;
rollback;
