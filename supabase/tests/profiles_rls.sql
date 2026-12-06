-- Run against a disposable PostgreSQL instance with the CI fixture installed.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
insert into public.story_radio_profiles(user_id,username) values ('00000000-0000-4000-8000-000000000001','reader_one');
do $$ begin
  if (select count(*) from public.story_radio_profiles) <> 1 then raise exception 'Own profile not visible'; end if;
  begin
    insert into public.story_radio_profiles(user_id,username) values ('00000000-0000-4000-8000-000000000002','forged');
    raise exception 'Cross-user insert allowed';
  exception when insufficient_privilege then null; end;
  begin
    update public.story_radio_profiles set username='Invalid Name';
    raise exception 'Invalid username allowed';
  exception when check_violation then null; end;
  begin
    update public.story_radio_profiles set created_at=now();
    raise exception 'Immutable column update allowed';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
do $$ declare affected integer; begin
  if (select count(*) from public.story_radio_profiles) <> 0 then raise exception 'Cross-user read allowed'; end if;
  update public.story_radio_profiles set username='stolen' where user_id='00000000-0000-4000-8000-000000000001';
  get diagnostics affected=row_count;
  if affected<>0 then raise exception 'Cross-user update allowed'; end if;
  begin
    insert into public.story_radio_profiles(user_id,username) values ('00000000-0000-4000-8000-000000000002','reader_one');
    raise exception 'Duplicate username allowed';
  exception when unique_violation then null; end;
end $$;
insert into public.story_radio_profiles(user_id,username) values ('00000000-0000-4000-8000-000000000002','reader_two');
update public.story_radio_profiles set username='reader_updated';
do $$ begin
  if (select count(*) from public.story_radio_profiles where username='reader_updated') <> 1 then raise exception 'Own profile update failed'; end if;
  begin
    delete from public.story_radio_profiles;
    raise exception 'Client deletion allowed';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role anon;
select set_config('request.jwt.claim.sub','',true);
do $$ begin
  begin
    perform * from public.story_radio_profiles;
    raise exception 'Anonymous read allowed';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.story_radio_profiles(user_id,username) values ('00000000-0000-4000-8000-000000000001','anonymous');
    raise exception 'Anonymous insert allowed';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
delete from auth.users where id='00000000-0000-4000-8000-000000000001';
do $$ begin
  if exists(select 1 from public.story_radio_profiles where user_id='00000000-0000-4000-8000-000000000001') then raise exception 'Profile cascade failed'; end if;
end $$;
rollback;
