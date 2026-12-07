-- Phase 26: what the admin login did is for the admin only; staff see "Office" where it must still show (Karlos,
-- 8 Dec 2026). pgTAP, run against the local stack only (never live), all inside one transaction that is rolled back.
-- Run with `supabase test db`. (car_notes_for's names are checked in car_notes.test.sql.)
begin;
create extension if not exists pgtap with schema extensions;
set search_path to extensions, public;
select no_plan();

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

-- What p_sql's first value is when signed out (the anon role), or 'SQLSTATE: message' when it is refused.
create function pg_temp.anon_read(p_sql text) returns text language plpgsql as $$
declare
  v text;
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  execute 'set local role anon';
  begin
    execute p_sql into v;
  exception when others then
    execute 'reset role';
    return sqlstate || ': ' || sqlerrm;
  end;
  execute 'reset role';
  return v;
end $$;

-- How many of this test's log rows p_who reads, of those p_actor did.
create function pg_temp.seen(p_who uuid, p_actor uuid) returns int language sql as $$
  select pg_temp.val_as(p_who, format('select count(*) from public.task_log where note = %L and staff_id = %L', 'p26', p_actor))::int;
$$;

insert into auth.users (id, email, created_at) values
  ('cccccccc-2600-4000-8000-000000000001', 'hadmin@groomersbay.test', now()),
  ('cccccccc-2600-4000-8000-000000000002', 'hadmintwo@groomersbay.test', now()),
  ('cccccccc-2600-4000-8000-000000000003', 'hgm@groomersbay.test', now()),
  ('cccccccc-2600-4000-8000-000000000004', 'hmanager@groomersbay.test', now()),
  ('cccccccc-2600-4000-8000-000000000005', 'hsales@groomersbay.test', now()),
  ('cccccccc-2600-4000-8000-000000000006', 'hgroomer@groomersbay.test', now()),
  ('cccccccc-2600-4000-8000-000000000007', 'hgroomertwo@groomersbay.test', now()),
  ('cccccccc-2600-4000-8000-000000000008', 'hnobody@groomersbay.test', now());
insert into public.staff (id, login, name, role, rank) values
  ('cccccccc-2600-4000-8000-000000000001', 'hadmin', 'Karlos', 'admin', 4),
  ('cccccccc-2600-4000-8000-000000000002', 'hadmintwo', 'Kp', 'admin', 4),
  ('cccccccc-2600-4000-8000-000000000003', 'hgm', 'Gee', 'gm', 3),
  ('cccccccc-2600-4000-8000-000000000004', 'hmanager', 'Manny', 'manager', 2),
  ('cccccccc-2600-4000-8000-000000000005', 'hsales', 'Sal', 'sales', 1),
  ('cccccccc-2600-4000-8000-000000000006', 'hgroomer', 'Gus', 'groomer', 0),
  ('cccccccc-2600-4000-8000-000000000007', 'hgroomertwo', 'Ann', 'groomer', 0);
-- j1: the admin's job in progress. j2: queued for the admin. j3: Ann's job in progress.
insert into public.tasks (id, type, created_by, assigned_to, status, started_at) values
  ('dddddddd-2600-4000-8000-000000000001', 'Groom car', 'cccccccc-2600-4000-8000-000000000005', 'cccccccc-2600-4000-8000-000000000001', 'in_progress', now()),
  ('dddddddd-2600-4000-8000-000000000002', 'Groom car', 'cccccccc-2600-4000-8000-000000000005', 'cccccccc-2600-4000-8000-000000000001', 'queued', null),
  ('dddddddd-2600-4000-8000-000000000003', 'Groom car', 'cccccccc-2600-4000-8000-000000000005', 'cccccccc-2600-4000-8000-000000000007', 'in_progress', now());
-- Three rows the admin did, one Gus did, and a PIN reset the general manager did for Gus (a Phase 27 sign-in change).
insert into public.task_log (staff_id, action, task_id, rego, target_staff_id, note) values
  ('cccccccc-2600-4000-8000-000000000001', 'claimed', 'dddddddd-2600-4000-8000-000000000001', 'TAH261', null, 'p26'),
  ('cccccccc-2600-4000-8000-000000000001', 'sorted_myself', null, 'TAH262', null, 'p26'),
  ('cccccccc-2600-4000-8000-000000000001', 'staff_changed', null, null, 'cccccccc-2600-4000-8000-000000000006', 'p26'),
  ('cccccccc-2600-4000-8000-000000000006', 'claimed', 'dddddddd-2600-4000-8000-000000000003', 'TAH263', null, 'p26'),
  ('cccccccc-2600-4000-8000-000000000003', 'pin_reset', null, null, 'cccccccc-2600-4000-8000-000000000006', 'p26'),
  -- A sign-in change the admin made: a PIN reset for Gus.
  ('cccccccc-2600-4000-8000-000000000001', 'pin_reset', null, null, 'cccccccc-2600-4000-8000-000000000006', 'p26');
-- j4: made two hours ago, cancelled by the admin an hour ago.
insert into public.tasks (id, type, created_by, status, created_at) values
  ('dddddddd-2600-4000-8000-000000000004', 'Groom car', 'cccccccc-2600-4000-8000-000000000005', 'cancelled', now() - interval '2 hours');
insert into public.task_log (staff_id, action, task_id, at, note) values
  ('cccccccc-2600-4000-8000-000000000001', 'cancelled', 'dddddddd-2600-4000-8000-000000000004', now() - interval '1 hour', 'p26-cancel');

-- 1. The rule ---------------------------------------------------------------------------------------------------------
select is((select permissive || ' ' || cmd || ' ' || array_to_string(roles, ',') from pg_policies
           where schemaname = 'public' and tablename = 'task_log' and policyname = 'admin actions for admin'),
  'RESTRICTIVE SELECT authenticated', 'a restrictive read rule on task_log, so it only narrows what staff read');

-- 2. What the admin did is for an admin only, the general manager included -------------------------------------------
select is(pg_temp.seen(who, 'cccccccc-2600-4000-8000-000000000001'), 0, label || ' reads nothing the admin did')
from (values ('cccccccc-2600-4000-8000-000000000003'::uuid, 'a general manager'), ('cccccccc-2600-4000-8000-000000000004', 'a manager'),
             ('cccccccc-2600-4000-8000-000000000005', 'sales'), ('cccccccc-2600-4000-8000-000000000006', 'a groomer')) v (who, label);
select is(pg_temp.seen('cccccccc-2600-4000-8000-000000000001', 'cccccccc-2600-4000-8000-000000000001'), 4, 'the admin reads its own rows');
select is(pg_temp.seen('cccccccc-2600-4000-8000-000000000002', 'cccccccc-2600-4000-8000-000000000001'), 4, 'another admin reads them too');
select is(pg_temp.val_as('cccccccc-2600-4000-8000-000000000003', $$select count(*) from public.task_log
    where staff_id = 'cccccccc-2600-4000-8000-000000000001' and action = 'pin_reset' and note = 'p26'$$), '0',
  'a general manager doesn''t read a PIN reset the admin did, though sign-in changes are theirs to read');
select is(pg_temp.val_as('cccccccc-2600-4000-8000-000000000001', $$select count(*) from public.task_log
    where staff_id = 'cccccccc-2600-4000-8000-000000000001' and action = 'pin_reset' and note = 'p26'$$), '1', 'the admin does');
select is(pg_temp.val_as(who, $$select count(*) from public.job_history where rego = 'TAH262'$$), '0',
  label || '''s History has no "sorted it myself" by the admin')
from (values ('cccccccc-2600-4000-8000-000000000003'::uuid, 'a general manager'), ('cccccccc-2600-4000-8000-000000000004', 'a manager'),
             ('cccccccc-2600-4000-8000-000000000005', 'sales'), ('cccccccc-2600-4000-8000-000000000006', 'a groomer')) v (who, label);
select is(pg_temp.val_as('cccccccc-2600-4000-8000-000000000001',
    $$select count(*) from public.job_history where rego = 'TAH262'$$), '1', 'the admin''s History has it');

-- 3. Everyone else's rows read as before -------------------------------------------------------------------------------
select is(pg_temp.seen(who, 'cccccccc-2600-4000-8000-000000000006'), 1, label || ' still reads what Gus did')
from (values ('cccccccc-2600-4000-8000-000000000001'::uuid, 'the admin'), ('cccccccc-2600-4000-8000-000000000003', 'a general manager'),
             ('cccccccc-2600-4000-8000-000000000004', 'a manager'), ('cccccccc-2600-4000-8000-000000000005', 'sales'),
             ('cccccccc-2600-4000-8000-000000000006', 'a groomer')) v (who, label);
-- Phase 27's rule still holds: a sign-in change is for a general manager and the admin.
select is(pg_temp.seen(who, 'cccccccc-2600-4000-8000-000000000003'), want, label || ' and a PIN reset the general manager did')
from (values ('cccccccc-2600-4000-8000-000000000001'::uuid, 1, 'the admin'), ('cccccccc-2600-4000-8000-000000000003', 1, 'a general manager'),
             ('cccccccc-2600-4000-8000-000000000004', 0, 'not a manager'), ('cccccccc-2600-4000-8000-000000000006', 0, 'not a groomer')) v (who, want, label);
select is((select count(*)::int from pg_policies where schemaname = 'public' and tablename = 'task_log'
           and policyname = 'sign-in changes for gm and admin' and permissive = 'RESTRICTIVE'), 1, 'Phase 27''s rule is still there');

-- A job the admin cancelled is dated when it was cancelled, though staff can't read that log row (private.cancelled_at).
select is(pg_temp.val_as(who, $$select at = now() - interval '1 hour' from public.job_history where id = 'dddddddd-2600-4000-8000-000000000004'$$),
  'true', label || ' sees when the admin cancelled a job, not when it was made')
from (values ('cccccccc-2600-4000-8000-000000000003'::uuid, 'a general manager'), ('cccccccc-2600-4000-8000-000000000005', 'sales'),
             ('cccccccc-2600-4000-8000-000000000001', 'the admin')) v (who, label);
select is(pg_temp.val_as('cccccccc-2600-4000-8000-000000000003', $$select count(*) from public.task_log where note = 'p26-cancel'$$), '0',
  'while the cancel row itself stays hidden');
select ok(has_function_privilege('authenticated', 'private.cancelled_at(uuid)', 'execute')
      and not has_function_privilege('anon', 'private.cancelled_at(uuid)', 'execute'), 'cancelled_at is for signed-in people only');
select is(pg_get_function_result('private.cancelled_at(uuid)'::regprocedure), 'timestamp with time zone', 'and gives back only a time');

-- 4. A claim refused for a job the admin has says Office, unless the caller is an admin ------------------------------
select is(pg_temp.try_as('cccccccc-2600-4000-8000-000000000006', $$select public.claim_task('dddddddd-2600-4000-8000-000000000001')$$),
  'P0001: Office''s already on it.', 'a groomer is told Office is on the admin''s job');
select is(pg_temp.try_as('cccccccc-2600-4000-8000-000000000006', $$select public.claim_task('dddddddd-2600-4000-8000-000000000002')$$),
  'P0001: That job is for Office.', 'and that a job queued for the admin is for Office');
select is(pg_temp.try_as('cccccccc-2600-4000-8000-000000000006', $$select public.claim_task('dddddddd-2600-4000-8000-000000000003')$$),
  'P0001: Ann''s already on it.', 'another groomer is still named');
select is(pg_temp.try_as('cccccccc-2600-4000-8000-000000000002', $$select public.claim_task('dddddddd-2600-4000-8000-000000000001')$$),
  'P0001: Karlos''s already on it.', 'an admin is told the admin''s name');
select is(pg_temp.try_as('cccccccc-2600-4000-8000-000000000002', $$select public.claim_task('dddddddd-2600-4000-8000-000000000002')$$),
  'P0001: That job is for Karlos.', 'and whose a queued job is');
select is((select count(*)::int from public.task_log where task_id in ('dddddddd-2600-4000-8000-000000000001', 'dddddddd-2600-4000-8000-000000000002')
           and action = 'claimed' and staff_id <> 'cccccccc-2600-4000-8000-000000000001'), 0, 'no refused claim was logged');

-- 5. The rule can't fail open: the admin ids come from private.admin_ids(), read as the owner ---------------------------
select ok(has_function_privilege('authenticated', 'private.admin_ids()', 'execute')
      and not has_function_privilege('anon', 'private.admin_ids()', 'execute'), 'admin_ids is for signed-in people only');
-- Even if a rule on public.staff hid the admin's row from staff, its log rows stay hidden.
create policy "p26 hides admins" on public.staff as restrictive for select to authenticated using (role <> 'admin');
select is(pg_temp.val_as('cccccccc-2600-4000-8000-000000000003', $$select count(*) from public.staff where role = 'admin'$$), '0',
  'with a rule that hides the admin''s staff row from a general manager');
select is(pg_temp.seen('cccccccc-2600-4000-8000-000000000003', 'cccccccc-2600-4000-8000-000000000001'), 0,
  'they still read nothing the admin did');
drop policy "p26 hides admins" on public.staff;

-- A turned-off admin's rows stay hidden: hiding follows the role, not whether the login is on.
update public.staff set active = false where id = 'cccccccc-2600-4000-8000-000000000001';
select is(pg_temp.seen(who, 'cccccccc-2600-4000-8000-000000000001'), want, label)
from (values ('cccccccc-2600-4000-8000-000000000003'::uuid, 0, 'a turned-off admin''s rows stay hidden from a general manager'),
             ('cccccccc-2600-4000-8000-000000000006', 0, 'and from a groomer'),
             ('cccccccc-2600-4000-8000-000000000002', 4, 'another admin still reads them')) v (who, want, label);
update public.staff set active = true where id = 'cccccccc-2600-4000-8000-000000000001';

-- With no admin at all, nothing is hidden by this rule.
update public.staff set role = 'gm', rank = 3 where id in ('cccccccc-2600-4000-8000-000000000001', 'cccccccc-2600-4000-8000-000000000002');
select is(pg_temp.seen('cccccccc-2600-4000-8000-000000000006', 'cccccccc-2600-4000-8000-000000000001'), 3,
  'with no admin, a groomer reads every row that login did (all but its PIN reset, a sign-in change)');
select is(pg_temp.seen('cccccccc-2600-4000-8000-000000000003', 'cccccccc-2600-4000-8000-000000000001'), 4,
  'and a general manager reads all of them');
update public.staff set role = 'admin', rank = 4 where id in ('cccccccc-2600-4000-8000-000000000001', 'cccccccc-2600-4000-8000-000000000002');

-- Signed out, the log can't be read at all.
select matches(pg_temp.anon_read($$select count(*) from public.task_log$$), '^(0|42501:)', 'signed out reads nothing from task_log');

-- 6. Board pings: the boards still reload when the admin acts ---------------------------------------------------------
select is((select array_agg(column_name::text order by ordinal_position) from information_schema.columns
           where table_schema = 'public' and table_name = 'board_pings'), array['id', 'at'], 'a ping is only a number and a time: nobody''s name');
select ok(exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'board_pings')
      and exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'task_log'),
  'board_pings is in the Realtime publication, and task_log still is');
select ok((select relrowsecurity from pg_class where oid = 'public.board_pings'::regclass), 'board_pings has row-level security on');
select ok(not has_table_privilege('authenticated', 'public.board_pings', 'insert') and not has_table_privilege('authenticated', 'public.board_pings', 'delete')
      and not has_table_privilege('anon', 'public.board_pings', 'select'), 'nobody signed in writes pings, and signed out reads none');
select ok(not has_function_privilege('authenticated', 'private.board_ping()', 'execute'), 'nobody calls the ping function directly');
select is((select schedule || ' ' || command || ' ' || username from cron.job where jobname = 'remove-old-board-pings'),
  '37 * * * * delete from public.board_pings where at < now() - interval ''1 day'' postgres', 'pg_cron clears pings over a day old every hour');
create temp table p26_ping as select coalesce(max(id), 0) as before from public.board_pings;
insert into public.task_log (staff_id, action, rego, note) values ('cccccccc-2600-4000-8000-000000000001', 'sorted_myself', 'TAH269', 'p26-ping');
select is(pg_temp.val_as('cccccccc-2600-4000-8000-000000000006', format('select count(*) from public.board_pings where id > %s', (select before from p26_ping))),
  '1', 'something the admin did adds one ping a groomer can read');
select is(pg_temp.val_as('cccccccc-2600-4000-8000-000000000006', $$select count(*) from public.task_log where note = 'p26-ping'$$), '0',
  'though the groomer can''t read the log row itself');
select is(pg_temp.val_as('cccccccc-2600-4000-8000-000000000008', 'select count(*) from public.board_pings'), '0',
  'someone signed in who isn''t staff reads no pings');
select matches(pg_temp.anon_read('select count(*) from public.board_pings'), '^(0|42501:)', 'signed out reads no pings');
-- One statement adding two log rows is one ping (the trigger is per statement, not per row).
update p26_ping set before = (select max(id) from public.board_pings);
insert into public.task_log (staff_id, action, rego, note) values
  ('cccccccc-2600-4000-8000-000000000006', 'sorted_myself', 'TAH270', 'p26-two'),
  ('cccccccc-2600-4000-8000-000000000006', 'sorted_myself', 'TAH271', 'p26-two');
select is((select count(*)::int from public.board_pings where id > (select before from p26_ping)), 1, 'one statement adding two log rows adds exactly one ping');
-- Signed in, nobody can write to pings (the real attempt, not just the grant).
select ok(pg_temp.try_as('cccccccc-2600-4000-8000-000000000003', 'insert into public.board_pings default values') like '42501:%', 'a general manager can''t insert a ping');
select ok(pg_temp.try_as('cccccccc-2600-4000-8000-000000000003', 'update public.board_pings set at = now()') like '42501:%', 'or update one');
select ok(pg_temp.try_as('cccccccc-2600-4000-8000-000000000003', 'delete from public.board_pings') like '42501:%', 'or delete one');
select ok(not has_table_privilege('authenticated', 'public.board_pings', 'update'), 'and has no update privilege on board_pings');

-- 7. Nobody else can be named Office ----------------------------------------------------------------------------------
select throws_ok(format('select private.clean_name(%L)', n), 'P0001', 'Office is the name staff see for KP Enterprise. Pick another name.',
  n || ' is refused')
from unnest(array['Office', ' office ', 'OFF-ICE', 'O''ffice', 'Off ice', U&'O\fb03ce', U&'\ff2f\ff46\ff46\ff49\ff43\ff45']) n;
select is(private.clean_name(n), n, n || ' is fine') from unnest(array['Officer', 'Ofice']) n;

select * from finish();
rollback;
