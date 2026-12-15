-- Phase 13: the admin role. pgTAP, run against the local stack only (never live), all inside one transaction that is
-- rolled back. Run with `supabase test db`, or:
--   docker exec -i supabase_db_groomers-bay psql -U postgres -v ON_ERROR_STOP=1 -f - < supabase/tests/admin_role.test.sql
begin;
create extension if not exists pgtap with schema extensions;
set search_path to extensions, public;
select no_plan();
-- Phase 27 (review fix A4) took issue_setup_code from signed-in callers; the checks below still prove its rules, so
-- this test gives the right back for itself (rolled back with everything else).
grant execute on function public.issue_setup_code(uuid, text) to authenticated;

-- Runs p_sql as a signed-in staff member, through the authenticated role like the API does. Returns 'ok', or
-- 'SQLSTATE: message' when it is refused.
create function pg_temp.try_as(p_who uuid, p_sql text) returns text language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_who, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin
    execute p_sql;
  exception when others then
    execute 'reset role';
    return sqlstate || ': ' || sqlerrm;
  end;
  execute 'reset role';
  return 'ok';
end $$;

-- The first value p_sql returns, read as that staff member.
create function pg_temp.val_as(p_who uuid, p_sql text) returns text language plpgsql as $$
declare
  v text;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_who, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  execute p_sql into v;
  execute 'reset role';
  return v;
end $$;

-- Test logins. Two admins, so "another admin" can be tried too.
insert into auth.users (id, email, created_at) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'tadmin@groomersbay.test', now()),
  ('aaaaaaaa-0000-4000-8000-000000000002', 'tadmintwo@groomersbay.test', now()),
  ('bbbbbbbb-0000-4000-8000-000000000001', 'tgm@groomersbay.test', now()),
  ('bbbbbbbb-0000-4000-8000-000000000002', 'tmanager@groomersbay.test', now()),
  ('bbbbbbbb-0000-4000-8000-000000000003', 'tsales@groomersbay.test', now()),
  ('bbbbbbbb-0000-4000-8000-000000000004', 'tgroomer@groomersbay.test', now()),
  ('cccccccc-0000-4000-8000-000000000001', 'tnewone@groomersbay.test', now()),
  ('cccccccc-0000-4000-8000-000000000002', 'tnewtwo@groomersbay.test', now());
insert into public.staff (id, login, name, role, rank) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'tadmin', 'Karlos', 'admin', 4),
  ('aaaaaaaa-0000-4000-8000-000000000002', 'tadmintwo', 'Kp', 'admin', 4),
  ('bbbbbbbb-0000-4000-8000-000000000001', 'tgm', 'Gee', 'gm', 3),
  ('bbbbbbbb-0000-4000-8000-000000000002', 'tmanager', 'Manny', 'manager', 2),
  ('bbbbbbbb-0000-4000-8000-000000000003', 'tsales', 'Sal', 'sales', 1),
  ('bbbbbbbb-0000-4000-8000-000000000004', 'tgroomer', 'Gus', 'groomer', 0);
-- t1, t2: Any groomer. t3: queued for the admin (only SQL can do that). t4: the GM's. t5: Gus's job in progress.
insert into public.tasks (id, type, created_by, assigned_to, status, started_at) values
  ('dddddddd-0000-4000-8000-000000000001', 'Groom car', 'bbbbbbbb-0000-4000-8000-000000000003', null, 'queued', null),
  ('dddddddd-0000-4000-8000-000000000002', 'Groom car', 'bbbbbbbb-0000-4000-8000-000000000003', null, 'queued', null),
  ('dddddddd-0000-4000-8000-000000000003', 'Groom car', 'bbbbbbbb-0000-4000-8000-000000000003', 'aaaaaaaa-0000-4000-8000-000000000001', 'queued', null),
  ('dddddddd-0000-4000-8000-000000000004', 'Other', 'bbbbbbbb-0000-4000-8000-000000000001', null, 'queued', null),
  ('dddddddd-0000-4000-8000-000000000005', 'Other', 'bbbbbbbb-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000004', 'in_progress', now()),
  ('dddddddd-0000-4000-8000-000000000006', 'Groom car', 'bbbbbbbb-0000-4000-8000-000000000003', null, 'queued', null);

-- 1. The role and its rank ------------------------------------------------------------------------------------------
select ok('admin' = any (enum_range(null::public.staff_role)::text[]), 'staff_role has admin');
select is(private.rank_for('admin'), 4::smallint, 'admin has rank 4');
select is(private.rank_for('gm'), 3::smallint, 'gm still has rank 3');
select ok(private.outranks('admin', 'gm'), 'admin outranks a general manager');
select ok(private.outranks('admin', 'groomer'), 'admin outranks a groomer');
select ok(not private.outranks('admin', 'admin'), 'admin does not outrank another admin');
select ok(not private.outranks('gm', 'admin'), 'a general manager does not outrank an admin');
select ok(private.outranks('gm', 'gm'), 'a general manager still outranks a general manager');
select ok(not private.outranks('manager', 'manager'), 'a manager still does not outrank a manager');
select is(pg_temp.val_as('aaaaaaaa-0000-4000-8000-000000000001', 'select private.my_role()::text'), 'admin', 'my_role is admin');

-- 2. Admin can do what every role can ------------------------------------------------------------------------------
-- As a groomer: claim, one-job lock, finish, photos, start its own queued job, shift, cars, yard.
select is(pg_temp.try_as('aaaaaaaa-0000-4000-8000-000000000001',
  $$select public.claim_task('dddddddd-0000-4000-8000-000000000001')$$), 'ok', 'admin claims an Any groomer job');
select is((select assigned_to from public.tasks where id = 'dddddddd-0000-4000-8000-000000000001'),
  'aaaaaaaa-0000-4000-8000-000000000001'::uuid, 'the claimed job is the admin''s');
select is(pg_temp.try_as('aaaaaaaa-0000-4000-8000-000000000001',
  $$select public.claim_task('dddddddd-0000-4000-8000-000000000002')$$),
  'P0001: You already have a job in progress. Finish it first.', 'admin has its own one-job lock (claim)');
select is(pg_temp.try_as('aaaaaaaa-0000-4000-8000-000000000001',
  $$select public.start_task('dddddddd-0000-4000-8000-000000000003')$$),
  'P0001: You already have a job in progress. Finish it first.', 'admin has its own one-job lock (start)');
select is(pg_temp.try_as('aaaaaaaa-0000-4000-8000-000000000001',
  $$select public.finish_task('dddddddd-0000-4000-8000-000000000001', 'Done by KP')$$), 'ok', 'admin finishes its job');
select is(pg_temp.try_as('aaaaaaaa-0000-4000-8000-000000000001',
  $$insert into storage.objects (bucket_id, name) values ('job-photos', 'dddddddd-0000-4000-8000-000000000001/eeeeeeee-0000-4000-8000-000000000001.jpg')$$),
  'ok', 'admin uploads a photo for its own finished job (storage policy)');
select is(pg_temp.try_as('aaaaaaaa-0000-4000-8000-000000000001',
  $$select public.add_task_photo('dddddddd-0000-4000-8000-000000000001', 'dddddddd-0000-4000-8000-000000000001/eeeeeeee-0000-4000-8000-000000000001.jpg')$$),
  'ok', 'admin adds the photo to its own job');
select is(pg_temp.try_as('aaaaaaaa-0000-4000-8000-000000000002',
  $$insert into storage.objects (bucket_id, name) values ('job-photos', 'dddddddd-0000-4000-8000-000000000001/eeeeeeee-0000-4000-8000-000000000002.jpg')$$),
  '42501: new row violates row-level security policy for table "objects"', 'another admin can''t upload to someone else''s job');
select is(pg_temp.try_as('aaaaaaaa-0000-4000-8000-000000000001',
  $$select public.start_task('dddddddd-0000-4000-8000-000000000003')$$), 'ok', 'admin starts a job in its own queue');
select is(pg_temp.try_as('aaaaaaaa-0000-4000-8000-000000000001',
  $$select public.finish_task('dddddddd-0000-4000-8000-000000000003')$$), 'ok', 'admin finishes that one too');
select is(pg_temp.try_as('aaaaaaaa-0000-4000-8000-000000000001',
  $$select public.set_shift_status('on_break')$$), 'ok', 'admin sets its shift status');
select is(pg_temp.try_as('aaaaaaaa-0000-4000-8000-000000000001',
  $$select public.save_car('TADM01', 'Test car', 'White')$$), 'ok', 'admin saves a car');
select is(pg_temp.try_as('aaaaaaaa-0000-4000-8000-000000000001',
  $$select public.set_car_status('TADM01', 'on_hold')$$), 'ok', 'admin sets a car status');
select is(pg_temp.try_as('aaaaaaaa-0000-4000-8000-000000000001',
  $$select public.remove_car('TADM01')$$), 'ok', 'admin removes a car');
select is(pg_temp.try_as('aaaaaaaa-0000-4000-8000-000000000001', $$select public.save_yard_layout('st-david',
    (select name from public.yards where id = 'st-david'),
    (select coalesce(jsonb_agg(to_jsonb(s) - 'yard_id'), '[]') from public.sections s where s.yard_id = 'st-david'),
    (select coalesce(jsonb_agg(jsonb_build_object('code', code, 'x', x, 'y', y, 'vertical', vertical, 'section_id', section_id)), '[]')
     from public.slots where yard_id = 'st-david'))$$), 'ok', 'admin saves a yard layout');

-- As the office: send, change, cancel and put back jobs.
select is(pg_temp.try_as('aaaaaaaa-0000-4000-8000-000000000001',
  $$select public.create_task('Groom car', 'From KP')$$), 'ok', 'admin sends a job');
select is(pg_temp.try_as('aaaaaaaa-0000-4000-8000-000000000001',
  $$select public.update_task('dddddddd-0000-4000-8000-000000000004', 'Changed by KP', null, null, null, null, null, null)$$),
  'ok', 'admin changes someone else''s job');
select is(pg_temp.try_as('aaaaaaaa-0000-4000-8000-000000000001',
  $$select public.cancel_task('dddddddd-0000-4000-8000-000000000004')$$), 'ok', 'admin cancels someone else''s job');
select is(pg_temp.try_as('bbbbbbbb-0000-4000-8000-000000000001',
  $$select public.release_task('dddddddd-0000-4000-8000-000000000005', 'aaaaaaaa-0000-4000-8000-000000000001')$$),
  'P0001: Pick a groomer who''s on the board, or Any groomer.', 'a job can''t be put back "For" the admin');
select is(pg_temp.try_as('aaaaaaaa-0000-4000-8000-000000000001',
  $$select public.release_task('dddddddd-0000-4000-8000-000000000005', null)$$), 'ok', 'admin puts a job back');
select is(pg_temp.try_as('bbbbbbbb-0000-4000-8000-000000000001',
  $$select public.create_task('Groom car', '', null, null, null, null, null, 'aaaaaaaa-0000-4000-8000-000000000001')$$),
  'P0001: Pick a groomer who''s on the board, or Any groomer.', 'a job can''t be sent "For" the admin');
select is(pg_temp.try_as('bbbbbbbb-0000-4000-8000-000000000001',
  $$select public.update_task('dddddddd-0000-4000-8000-000000000002', '', null, null, null, null, null, 'aaaaaaaa-0000-4000-8000-000000000001')$$),
  'P0001: Pick a groomer who''s on the board, or Any groomer.', 'a job can''t be changed to "For" the admin');

-- As Tracy and RJ: the Staff page and the demo reset.
select is(pg_temp.try_as('aaaaaaaa-0000-4000-8000-000000000001',
  $$select public.set_work_email('bbbbbbbb-0000-4000-8000-000000000003', 'tsales@example.com')$$), 'ok', 'admin sets someone''s work email');
select is(pg_temp.val_as('aaaaaaaa-0000-4000-8000-000000000001',
  $$select count(*) from public.staff_emails where staff_id = 'bbbbbbbb-0000-4000-8000-000000000003'$$), '1', 'admin reads work emails');
select is(pg_temp.try_as('aaaaaaaa-0000-4000-8000-000000000001',
  $$select public.set_staff_active('bbbbbbbb-0000-4000-8000-000000000003', false)$$), 'ok', 'admin turns a login off');
select is(pg_temp.try_as('aaaaaaaa-0000-4000-8000-000000000001',
  $$select public.set_staff_active('bbbbbbbb-0000-4000-8000-000000000003', true)$$), 'ok', 'admin turns it back on');
select is(pg_temp.try_as('aaaaaaaa-0000-4000-8000-000000000001',
  $$select public.update_staff('bbbbbbbb-0000-4000-8000-000000000003', 'Sally', 'sales')$$), 'ok', 'admin renames a login');
select is(pg_temp.try_as('aaaaaaaa-0000-4000-8000-000000000001',
  $$select public.update_staff('bbbbbbbb-0000-4000-8000-000000000001', 'Gee Two', 'gm')$$), 'ok', 'admin changes a general manager');
select is(pg_temp.try_as('aaaaaaaa-0000-4000-8000-000000000001',
  $$select public.issue_setup_code('bbbbbbbb-0000-4000-8000-000000000001', repeat('a', 64))$$), 'ok', 'admin resets a general manager''s PIN');
select is(pg_temp.try_as('aaaaaaaa-0000-4000-8000-000000000001',
  $$select public.add_staff('cccccccc-0000-4000-8000-000000000001', 'tnewone', 'Newbie', 'manager')$$), 'ok', 'admin adds a manager');
-- The Storage API sets this before it deletes; the delete policy then decides.
set local storage.allow_delete_query = 'true';
select is(pg_temp.try_as('bbbbbbbb-0000-4000-8000-000000000004',
  $$delete from storage.objects where bucket_id = 'job-photos' and name = 'dddddddd-0000-4000-8000-000000000001/eeeeeeee-0000-4000-8000-000000000001.jpg'$$),
  'ok', 'a groomer''s delete runs');
select is((select count(*)::int from storage.objects where name = 'dddddddd-0000-4000-8000-000000000001/eeeeeeee-0000-4000-8000-000000000001.jpg'), 1,
  'but a groomer can''t delete a job photo');
select is(pg_temp.try_as('aaaaaaaa-0000-4000-8000-000000000001',
  $$delete from storage.objects where bucket_id = 'job-photos' and name = 'dddddddd-0000-4000-8000-000000000001/eeeeeeee-0000-4000-8000-000000000001.jpg'$$),
  'ok', 'admin deletes a job photo');
select is((select count(*)::int from storage.objects where name = 'dddddddd-0000-4000-8000-000000000001/eeeeeeee-0000-4000-8000-000000000001.jpg'), 0,
  'the job photo is gone');
reset storage.allow_delete_query;

-- The other roles are unchanged.
select is(pg_temp.try_as('bbbbbbbb-0000-4000-8000-000000000003',
  $$select public.claim_task('dddddddd-0000-4000-8000-000000000002')$$), '42501: You are not allowed to do that.', 'sales still can''t claim');
select is(pg_temp.try_as('bbbbbbbb-0000-4000-8000-000000000002',
  $$select public.update_staff('bbbbbbbb-0000-4000-8000-000000000001', 'Gee', 'gm')$$),
  'P0001: Only a general manager can change or appoint managers.', 'a manager still can''t change a general manager');
select is(pg_temp.try_as('bbbbbbbb-0000-4000-8000-000000000001',
  $$select public.issue_setup_code('bbbbbbbb-0000-4000-8000-000000000002', repeat('b', 64))$$), 'ok', 'a general manager still resets a manager''s PIN');
select is(pg_temp.try_as('bbbbbbbb-0000-4000-8000-000000000004',
  $$select public.claim_task('dddddddd-0000-4000-8000-000000000002')$$), 'ok', 'a groomer still claims an Any groomer job');
select is(pg_temp.try_as('bbbbbbbb-0000-4000-8000-000000000004',
  $$select public.claim_task('dddddddd-0000-4000-8000-000000000006')$$), 'P0001: You already have a job in progress. Finish it first.',
  'a groomer''s lock still holds');
insert into public.tasks (id, type, created_by, assigned_to, status) values
  ('dddddddd-0000-4000-8000-000000000007', 'Other', 'bbbbbbbb-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000004', 'queued');
select is(pg_temp.try_as('bbbbbbbb-0000-4000-8000-000000000004',
  $$select public.start_task('dddddddd-0000-4000-8000-000000000007')$$), 'P0001: You already have a job in progress. Finish it first.',
  'a groomer''s lock still holds (start)');
select is(pg_temp.try_as('bbbbbbbb-0000-4000-8000-000000000004',
  $$select public.finish_task('dddddddd-0000-4000-8000-000000000002')$$), 'ok', 'a groomer still finishes their job');
select is(pg_temp.try_as('bbbbbbbb-0000-4000-8000-000000000004',
  $$insert into storage.objects (bucket_id, name) values ('job-photos', 'dddddddd-0000-4000-8000-000000000002/eeeeeeee-0000-4000-8000-000000000003.jpg')$$),
  'ok', 'a groomer still uploads a photo for their finished job (storage policy)');
select is(pg_temp.try_as('bbbbbbbb-0000-4000-8000-000000000004',
  $$select public.start_task('dddddddd-0000-4000-8000-000000000007')$$), 'ok', 'a groomer still starts a job in their queue');
select is(pg_temp.try_as('bbbbbbbb-0000-4000-8000-000000000004', $$select public.save_car('TGRM01', 'Test car', 'Blue')$$), 'ok',
  'a groomer still saves a car');
select is(pg_temp.try_as('bbbbbbbb-0000-4000-8000-000000000003', $$select public.save_car('TSAL01', 'Test car', 'Blue')$$),
  'ok', 'sales saves a car too (20261217000000_everyone_moves_cars.sql)');
select is(pg_temp.try_as('bbbbbbbb-0000-4000-8000-000000000002',
  $$select public.set_work_email('bbbbbbbb-0000-4000-8000-000000000002', 'tmanager@example.com')$$),
  'P0001: Change your own work email on your Profile.', 'a branch manager can''t set their own work email here (Phase 34: Profile, by code)');
select is(pg_temp.try_as('bbbbbbbb-0000-4000-8000-000000000001',
  $$select public.set_work_email('bbbbbbbb-0000-4000-8000-000000000001', 'tgm@example.com')$$),
  'P0001: Change your own work email on your Profile.', 'nor can a general manager (Phase 34)');

-- 3. Nobody can act on an admin from the app: a general manager, another admin, or the admin itself -----------------
select is(pg_temp.try_as(who, format('select public.update_staff(%L, %L, %L)', 'aaaaaaaa-0000-4000-8000-000000000001', 'Renamed', 'admin')),
  '42501: This login is managed by KP Enterprise.', 'update_staff refuses an admin target: ' || label)
from (values ('bbbbbbbb-0000-4000-8000-000000000001'::uuid, 'gm'), ('bbbbbbbb-0000-4000-8000-000000000002', 'a branch manager'),
             ('aaaaaaaa-0000-4000-8000-000000000002', 'another admin'),
             ('aaaaaaaa-0000-4000-8000-000000000001', 'itself')) v (who, label);
select is(pg_temp.try_as(who, format('select public.update_staff(%L, %L, %L)', 'aaaaaaaa-0000-4000-8000-000000000001', 'Karlos', 'gm')),
  '42501: This login is managed by KP Enterprise.', 'update_staff refuses changing an admin''s role: ' || label)
from (values ('bbbbbbbb-0000-4000-8000-000000000001'::uuid, 'gm'), ('bbbbbbbb-0000-4000-8000-000000000002', 'a branch manager'),
             ('aaaaaaaa-0000-4000-8000-000000000002', 'another admin'),
             ('aaaaaaaa-0000-4000-8000-000000000001', 'itself')) v (who, label);
select is(pg_temp.try_as(who, format('select public.set_staff_active(%L, %s)', 'aaaaaaaa-0000-4000-8000-000000000001', on_off)),
  '42501: This login is managed by KP Enterprise.', 'set_staff_active refuses an admin: ' || label || ' ' || on_off)
from (values ('bbbbbbbb-0000-4000-8000-000000000001'::uuid, 'gm'), ('bbbbbbbb-0000-4000-8000-000000000002', 'a branch manager'),
             ('aaaaaaaa-0000-4000-8000-000000000002', 'another admin'),
             ('aaaaaaaa-0000-4000-8000-000000000001', 'itself')) v (who, label),
     (values ('false'), ('true')) o (on_off);
select is(pg_temp.try_as(who, format('select public.set_work_email(%L, %L)', 'aaaaaaaa-0000-4000-8000-000000000001', 'karlos@example.com')),
  '42501: This login is managed by KP Enterprise.', 'set_work_email refuses an admin: ' || label)
from (values ('bbbbbbbb-0000-4000-8000-000000000001'::uuid, 'gm'), ('bbbbbbbb-0000-4000-8000-000000000002', 'a branch manager'),
             ('aaaaaaaa-0000-4000-8000-000000000002', 'another admin'),
             ('aaaaaaaa-0000-4000-8000-000000000001', 'itself')) v (who, label);
select is(pg_temp.try_as(who, format('select public.issue_setup_code(%L, repeat(%L, 64))', 'aaaaaaaa-0000-4000-8000-000000000001', 'a')),
  '42501: This login is managed by KP Enterprise.', 'issue_setup_code refuses an admin: ' || label)
from (values ('bbbbbbbb-0000-4000-8000-000000000001'::uuid, 'gm'), ('bbbbbbbb-0000-4000-8000-000000000002', 'a branch manager'),
             ('aaaaaaaa-0000-4000-8000-000000000002', 'another admin')) v (who, label);
select is(pg_temp.try_as('aaaaaaaa-0000-4000-8000-000000000001', $$select public.issue_setup_code('aaaaaaaa-0000-4000-8000-000000000001', repeat('a', 64))$$),
  'P0001: Use Change PIN on your Profile.', 'issue_setup_code refuses the admin itself');
select is(pg_temp.try_as(who, format('select public.update_staff(%L, %L, %L)', 'bbbbbbbb-0000-4000-8000-000000000003', 'Sal', 'admin')),
  '42501: This login is managed by KP Enterprise.', 'update_staff refuses making someone an admin: ' || label)
from (values ('bbbbbbbb-0000-4000-8000-000000000001'::uuid, 'gm'), ('aaaaaaaa-0000-4000-8000-000000000001', 'an admin')) v (who, label);
select is(pg_temp.try_as(who, format('select public.add_staff(%L, %L, %L, %L)', 'cccccccc-0000-4000-8000-000000000002', 'tnewtwo', 'New', 'admin')),
  '42501: This login is managed by KP Enterprise.', 'add_staff refuses a new admin: ' || label)
from (values ('bbbbbbbb-0000-4000-8000-000000000001'::uuid, 'gm'), ('aaaaaaaa-0000-4000-8000-000000000001', 'an admin')) v (who, label);
select is((select row(name, role, active)::text from public.staff where id = 'aaaaaaaa-0000-4000-8000-000000000001'),
  '(Karlos,admin,t)', 'the admin login is unchanged');
select is((select count(*)::int from public.staff_emails where staff_id = 'aaaaaaaa-0000-4000-8000-000000000001'), 0,
  'the admin still has no work email');

-- Nobody can pass as KP in history: after NFKC a name may have only letters, combining marks, spaces, hyphens and
-- apostrophes, so no bracket or look-alike of any kind gets through.
select is(pg_temp.try_as(who, format('select public.update_staff(%L, %L, %L)', 'bbbbbbbb-0000-4000-8000-000000000003', nm, 'sales')),
  'P0001: Names can only have letters, spaces, hyphens and apostrophes.', 'update_staff refuses the name ' || quote_literal(nm) || ' from ' || label)
from (values ('bbbbbbbb-0000-4000-8000-000000000001'::uuid, 'gm'), ('aaaaaaaa-0000-4000-8000-000000000001', 'an admin')) v (who, label),
     (values ('Sal (KP)'), ('sal (kp)   '), ('Sal (KP)' || U&'\200B'), ('Sal ' || U&'\FF08' || 'KP' || U&'\FF09'),
             ('Sal [KP]'), ('Sal {KP}'), ('Sal <KP>'), ('(Sal'),
             -- Look-alikes that NFKC leaves alone: ornament, mathematical, tortoise-shell and angle brackets.
             ('Sal ' || U&'\2768' || 'KP' || U&'\2769'), ('Sal ' || U&'\27EE' || 'KP' || U&'\27EF'),
             ('Sal ' || U&'\2E28' || 'KP' || U&'\2E29'), ('Sal ' || U&'\2985' || 'KP' || U&'\2986'),
             ('Sal ' || U&'\3014' || 'KP' || U&'\3015'), ('Sal ' || U&'\2329' || 'KP' || U&'\232A'),
             ('Sal ' || U&'\2039' || 'KP' || U&'\203A'),
             -- A zero-width space, digits, an emoji, an underscore and a full stop.
             ('Sal' || U&'\200B' || 'KP'), ('Sal2'), ('Sal ' || U&'\+01F600'), ('Sal_KP'), ('Sal.KP')) n (nm);
select is(pg_temp.try_as('bbbbbbbb-0000-4000-8000-000000000001',
  format('select public.add_staff(%L, %L, %L, %L)', 'cccccccc-0000-4000-8000-000000000002', 'tnewtwo', 'New (KP) ', 'groomer')),
  'P0001: Names can only have letters, spaces, hyphens and apostrophes.', 'add_staff refuses a name with brackets');
select is(pg_temp.try_as('bbbbbbbb-0000-4000-8000-000000000001',
  format('select public.update_staff(%L, %L, %L)', 'bbbbbbbb-0000-4000-8000-000000000003', nm, 'sales')),
  'ok', 'a name like ' || quote_literal(nm) || ' is fine')
from (values ('Sal KP'), ('M' || U&'\0101' || 'rama'), ('Mary-Jane'), ('O''Brien'), ('O' || U&'\2019' || 'Brien'), ('Zo' || U&'\00EB'),
             ('Nguy' || U&'\1EC5' || 'n'), ('Nguye' || U&'\0302\0303' || 'n')) n (nm);
-- The length rule and the value returned are unchanged: trimmed, as typed (not normalised).
select is(private.clean_name('  Nguye' || U&'\0302\0303' || 'n  '), 'Nguye' || U&'\0302\0303' || 'n', 'clean_name returns the trimmed name as typed');
select throws_ok($$select private.clean_name(repeat('a', 31))$$, 'P0001', 'A name needs 1 to 30 characters.', 'a name over 30 characters is refused');
select throws_ok($$select private.clean_name('   ')$$, 'P0001', 'A name needs 1 to 30 characters.', 'a blank name is refused');
-- Every sample name passes.
select is(private.clean_name(nm), nm, 'the sample name ' || nm || ' passes')
from (values ('Charlie'), ('Eyad'), ('Jean'), ('Kiz'), ('Martin'), ('RJ'), ('Rosie'), ('Tama'), ('Tracy'), ('Karlos')) n (nm);

-- 4. Names on the admin's jobs still resolve for everyone ---------------------------------------------------------
-- (The staff table stays readable to every signed-in person; the lists that hide the admin are filtered in the app.)
select is(pg_temp.val_as('bbbbbbbb-0000-4000-8000-000000000003',
  $$select name from public.staff where id = 'aaaaaaaa-0000-4000-8000-000000000001'$$), 'Karlos', 'sales can resolve the admin''s name');

-- 5. Forgot PIN never matches an admin, even one given a work email by direct SQL ----------------------------------
insert into public.staff_emails (staff_id, work_email) values ('aaaaaaaa-0000-4000-8000-000000000001', 'karlos@example.com');
select is((select outcome from public.pin_reset_request('karlos@example.com', 'test-email-a', 'test-ip', false, 'test-token-a')),
  'none', 'Forgot PIN does not match an admin''s work email');
select is((select outcome from public.pin_reset_request('tsales@example.com', 'test-email-s', 'test-ip', false, 'test-token-s')),
  'send', 'Forgot PIN still matches anyone else''s');
-- A link for an admin (only direct SQL could make one) can't be used: same reply as an expired link, nothing logged.
insert into private.pin_reset_tokens (token_hash, staff_id, email_hash, expires_at, ip_hash)
values ('test-token-admin', 'aaaaaaaa-0000-4000-8000-000000000001', 'test-email-a', now() + interval '30 minutes', 'test-ip');
select is((select row(outcome, staff_id)::text from public.pin_reset_use('test-token-admin', 'not-a-real-password', null, 'test-ip-2', false)),
  '(expired,)', 'a reset link can''t be used for an admin');
select is((select row(outcome, staff_id)::text from public.pin_reset_use('no-such-token', 'not-a-real-password', null, 'test-ip-2', false)),
  '(expired,)', 'the reply is the same as for an unknown link');

-- 6. scripts/create-admin.mjs: the service role can still add an admin and its staff history row ------------------
insert into auth.users (id, email, created_at) values ('aaaaaaaa-0000-4000-8000-000000000003', 'tadminthree@groomersbay.test', now());
set local role service_role;
insert into public.staff (id, login, name, role, rank)
values ('aaaaaaaa-0000-4000-8000-000000000003', 'tadminthree', 'Kp3', 'admin', 4);
insert into public.task_log (staff_id, action, target_staff_id) values
  ('aaaaaaaa-0000-4000-8000-000000000003', 'staff_added', 'aaaaaaaa-0000-4000-8000-000000000003'),
  ('aaaaaaaa-0000-4000-8000-000000000003', 'pin_reset', 'aaaaaaaa-0000-4000-8000-000000000003');
reset role;
select is((select rank from public.staff where id = 'aaaaaaaa-0000-4000-8000-000000000003'), 4::smallint,
  'the service role adds an admin with rank 4');

-- 7. Staff history about an admin login is for admins only, and since Phase 26 so is what an admin did -------------
select is(pg_temp.val_as(who, $$select count(*) from public.task_log where target_staff_id in
    ('aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000003')$$), '0',
  'staff history about an admin is hidden from ' || label)
from (values ('bbbbbbbb-0000-4000-8000-000000000001'::uuid, 'a general manager'), ('bbbbbbbb-0000-4000-8000-000000000002', 'a manager'),
             ('bbbbbbbb-0000-4000-8000-000000000003', 'sales'), ('bbbbbbbb-0000-4000-8000-000000000004', 'a groomer')) v (who, label);
select is(pg_temp.val_as('aaaaaaaa-0000-4000-8000-000000000001', $$select count(*) from public.task_log
    where target_staff_id = 'aaaaaaaa-0000-4000-8000-000000000003'$$), '2', 'an admin reads staff history about an admin');
select is(pg_temp.val_as('bbbbbbbb-0000-4000-8000-000000000003', $$select count(*) from public.task_log
    where staff_id = 'aaaaaaaa-0000-4000-8000-000000000001' and action in ('claimed', 'finished', 'car_saved')$$), '0',
  'sales no longer sees the jobs and cars the admin did (Phase 26)');
select ok(pg_temp.val_as('aaaaaaaa-0000-4000-8000-000000000002', $$select count(*) from public.task_log
    where staff_id = 'aaaaaaaa-0000-4000-8000-000000000001' and action in ('claimed', 'finished', 'car_saved')$$)::int >= 3,
  'an admin still sees them');
select is(pg_temp.val_as('bbbbbbbb-0000-4000-8000-000000000001', $$select count(*) from public.task_log
    where staff_id = 'aaaaaaaa-0000-4000-8000-000000000001' and target_staff_id = 'bbbbbbbb-0000-4000-8000-000000000001'$$), '0',
  'nor does a general manager see what the admin did to them (Phase 26)');
select is((select count(*)::int from public.task_log where action = 'pin_reset' and target_staff_id = 'aaaaaaaa-0000-4000-8000-000000000001'), 0,
  'no PIN reset was ever logged for the first admin');

select * from finish();
rollback;
