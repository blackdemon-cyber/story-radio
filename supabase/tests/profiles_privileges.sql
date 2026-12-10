-- Disposable CI database only. All changes, including widened grants, roll back.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
insert into public.story_radio_profiles(user_id,username) values ('00000000-0000-4000-8000-000000000001','reader_one');
do $$ begin
  begin
    update public.story_radio_profiles set user_id='00000000-0000-4000-8000-000000000002';
    raise exception 'user_id update allowed';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.story_radio_profiles(user_id,username,created_at) values ('00000000-0000-4000-8000-000000000001','backdated','2000-01-01');
    raise exception 'created_at insert allowed';
  exception when insufficient_privilege then null; end;
  begin
    truncate public.story_radio_profiles;
    raise exception 'truncate allowed';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
grant update (user_id) on public.story_radio_profiles to authenticated;
set local role authenticated;
do $$ begin
  begin
    update public.story_radio_profiles set user_id='00000000-0000-4000-8000-000000000002';
    raise exception 'RLS allowed ownership reassignment';
  exception when insufficient_privilege then null; end;
end $$;
rollback;
