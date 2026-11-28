-- Phase 14: booked jobs. pgTAP, run against the local stack only (never live), all inside one transaction that is
-- rolled back. Run with `supabase test db`, or:
--   docker exec -i supabase_db_groomers-bay psql -U postgres -v ON_ERROR_STOP=1 -f - < supabase/tests/booked_jobs.test.sql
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

-- The yard's date p_days from today, worked out here so the test doesn't lean on the migration's own helper.
create function pg_temp.d(p_days integer) returns date language sql as $$
  select (now() at time zone 'Pacific/Auckland')::date + p_days;
$$;

-- Edits a queued job as p_who with every field as it is, except the booked day (9 arguments).
create function pg_temp.set_day(p_who uuid, p_task uuid, p_day date) returns text language plpgsql as $$
declare
  t public.tasks;
begin
  select * into t from public.tasks where id = p_task;
  return pg_temp.try_as(p_who, format('select public.update_task(%L, %L, %L, %L, %L, %L, %L, %L, %L)',
    t.id, t.details, t.rego, t.priority, t.start_by, t.done_by, t.edited_at, t.assigned_to, p_day));
end $$;

insert into auth.users (id, email, created_at) values
  ('bbbbbbbb-1400-4000-8000-000000000001', 'bgm@groomersbay.test', now()),
  ('bbbbbbbb-1400-4000-8000-000000000003', 'bsales@groomersbay.test', now()),
  ('bbbbbbbb-1400-4000-8000-000000000004', 'bgroomer@groomersbay.test', now()),
  ('bbbbbbbb-1400-4000-8000-000000000005', 'bgroomertwo@groomersbay.test', now());
insert into public.staff (id, login, name, role, rank) values
  ('bbbbbbbb-1400-4000-8000-000000000001', 'bgm', 'Gee', 'gm', 3),
  ('bbbbbbbb-1400-4000-8000-000000000003', 'bsales', 'Sal', 'sales', 1),
  ('bbbbbbbb-1400-4000-8000-000000000004', 'bgroomer', 'Gus', 'groomer', 0),
  ('bbbbbbbb-1400-4000-8000-000000000005', 'bgroomertwo', 'Gil', 'groomer', 0);

-- 1. The column ------------------------------------------------------------------------------------------------------
select has_column('public', 'tasks', 'scheduled_for', 'tasks has scheduled_for');
select col_type_is('public', 'tasks', 'scheduled_for', 'date', 'scheduled_for is a date');
select col_is_null('public', 'tasks', 'scheduled_for', 'scheduled_for may be null (ready now)');

-- 2. create_task stores the day and checks it -----------------------------------------------------------------------
create temp table booked (name text primary key, id uuid);
insert into booked values ('week', pg_temp.val_as('bbbbbbbb-1400-4000-8000-000000000003',
  format('select public.create_task(%L, %L, %L, null, null, null, null, null, %L)', 'Groom car', 'For a pickup', 'GBZ101', pg_temp.d(7)))::uuid);
select is((select scheduled_for from public.tasks where id = (select id from booked where name = 'week')), pg_temp.d(7),
  'create_task stores the booked day');
select is(pg_temp.try_as('bbbbbbbb-1400-4000-8000-000000000003',
  format('select public.create_task(%L, %L, null, null, null, null, null, null, %L)', 'Groom car', '', pg_temp.d(-1))),
  'P0001: A job can''t be booked for a day that has passed.', 'create_task refuses yesterday');
select is(pg_temp.try_as('bbbbbbbb-1400-4000-8000-000000000003',
  format('select public.create_task(%L, %L, null, null, null, null, null, null, %L)', 'Groom car', '', pg_temp.d(91))),
  'P0001: A job can be booked up to 90 days ahead.', 'create_task refuses 91 days ahead');
select is(pg_temp.try_as('bbbbbbbb-1400-4000-8000-000000000003',
  format('select public.create_task(%L, %L, null, null, null, null, null, null, %L)', 'Groom car', '', pg_temp.d(90))),
  'ok', 'create_task takes 90 days ahead');
select is(pg_temp.try_as('bbbbbbbb-1400-4000-8000-000000000003',
  format('select public.create_task(%L, %L, null, null, null, null, null, null, %L)', 'Groom car', '', pg_temp.d(0))),
  'ok', 'create_task takes today');
insert into booked values ('now', pg_temp.val_as('bbbbbbbb-1400-4000-8000-000000000003',
  $$select public.create_task('Groom car', 'Old app', 'GBZ102', null, null, null, null, null)$$)::uuid);
select is((select scheduled_for from public.tasks where id = (select id from booked where name = 'now')), null::date,
  'create_task without the day (an open tab on the old app) makes a job that is ready now');
select is(pg_temp.try_as('bbbbbbbb-1400-4000-8000-000000000004',
  format('select public.create_task(%L, %L, null, null, null, null, null, null, %L)', 'Groom car', '', pg_temp.d(3))),
  '42501: You are not allowed to do that.', 'a groomer still can''t create a job, booked or not');

-- 3. No busy question for a job that isn't live yet -----------------------------------------------------------------
insert into public.tasks (id, type, created_by, assigned_to, status, started_at) values
  ('dddddddd-1400-4000-8000-000000000001', 'Other', 'bbbbbbbb-1400-4000-8000-000000000001', 'bbbbbbbb-1400-4000-8000-000000000004', 'in_progress', now());
select is(pg_temp.try_as('bbbbbbbb-1400-4000-8000-000000000003',
  $$select public.create_task('Groom car', '', null, null, null, null, null, 'bbbbbbbb-1400-4000-8000-000000000004')$$),
  'P0001: Gus is busy: choose "Add to queue" or "I''ll sort it myself".', 'a live job for a busy groomer still asks');
select is(pg_temp.try_as('bbbbbbbb-1400-4000-8000-000000000003',
  format('select public.create_task(%L, %L, null, null, null, null, null, %L, %L)', 'Groom car', '', 'bbbbbbbb-1400-4000-8000-000000000004', pg_temp.d(0))),
  'P0001: Gus is busy: choose "Add to queue" or "I''ll sort it myself".', 'a job booked for today is live, so it asks too');
select is(pg_temp.try_as('bbbbbbbb-1400-4000-8000-000000000003',
  format('select public.create_task(%L, %L, null, null, null, null, null, %L, %L)', 'Groom car', '', 'bbbbbbbb-1400-4000-8000-000000000004', pg_temp.d(2))),
  'ok', 'a job booked for a later day goes to a busy groomer without asking');
select is(pg_temp.try_as('bbbbbbbb-1400-4000-8000-000000000003',
  format('select public.create_task(%L, %L, null, null, null, null, null, %L, %L)', 'Groom car', '', 'bbbbbbbb-1400-4000-8000-000000000001', pg_temp.d(2))),
  'P0001: Pick a groomer who''s on the board, or Any groomer.', 'a booked job still has to be for a groomer on the board');
update public.tasks set status = 'done', finished_at = now() where id = 'dddddddd-1400-4000-8000-000000000001';

-- 4. update_task keeps, changes and clears the day ------------------------------------------------------------------
select is(pg_temp.set_day('bbbbbbbb-1400-4000-8000-000000000003', (select id from booked where name = 'week'), pg_temp.d(7)), 'ok',
  'an edit sending the same day is fine');
select is((select scheduled_for from public.tasks where id = (select id from booked where name = 'week')), pg_temp.d(7), 'the day is kept');
select is(pg_temp.set_day('bbbbbbbb-1400-4000-8000-000000000003', (select id from booked where name = 'week'), pg_temp.d(10)), 'ok',
  'an edit can move the day');
select is((select scheduled_for from public.tasks where id = (select id from booked where name = 'week')), pg_temp.d(10), 'the day moved');
select is(pg_temp.set_day('bbbbbbbb-1400-4000-8000-000000000003', (select id from booked where name = 'week'), pg_temp.d(-2)),
  'P0001: A job can''t be booked for a day that has passed.', 'an edit can''t move the day into the past');
select is(pg_temp.set_day('bbbbbbbb-1400-4000-8000-000000000003', (select id from booked where name = 'week'), pg_temp.d(91)),
  'P0001: A job can be booked up to 90 days ahead.', 'an edit can''t move the day past 90 days');
select is(pg_temp.set_day('bbbbbbbb-1400-4000-8000-000000000003', (select id from booked where name = 'week'), null), 'ok',
  'an edit can clear the day');
select is((select scheduled_for from public.tasks where id = (select id from booked where name = 'week')), null::date,
  'the job is ready now');
select is(pg_temp.set_day('bbbbbbbb-1400-4000-8000-000000000003', (select id from booked where name = 'week'), pg_temp.d(7)), 'ok',
  'and can book it again');

-- A job whose day has come (or gone) while it waited can still be edited without changing the day.
insert into public.tasks (id, type, created_by, scheduled_for) values
  ('dddddddd-1400-4000-8000-000000000002', 'Groom car', 'bbbbbbbb-1400-4000-8000-000000000003', pg_temp.d(-3));
select is(pg_temp.set_day('bbbbbbbb-1400-4000-8000-000000000003', 'dddddddd-1400-4000-8000-000000000002', pg_temp.d(-3)), 'ok',
  'an unchanged day that has passed is not checked again');
select is(pg_temp.set_day('bbbbbbbb-1400-4000-8000-000000000003', 'dddddddd-1400-4000-8000-000000000002', pg_temp.d(-1)),
  'P0001: A job can''t be booked for a day that has passed.', 'but moving it to another past day is refused');

-- The old signatures: 8 arguments (an open tab on the old app) keeps the day; 7 arguments still asks for a refresh.
select is(pg_temp.try_as('bbbbbbbb-1400-4000-8000-000000000003', format('select public.update_task(%L, %L, null, null, null, null, %L, null)',
    (select id from booked where name = 'week'), 'Changed on the old app', (select edited_at from public.tasks where id = (select id from booked where name = 'week')))),
  'ok', 'the 8-argument update_task still works');
select is((select row(details, scheduled_for)::text from public.tasks where id = (select id from booked where name = 'week')),
  row('Changed on the old app', pg_temp.d(7))::text, 'and keeps the booked day');
select is(pg_temp.try_as('bbbbbbbb-1400-4000-8000-000000000003', format('select public.update_task(%L, %L, null, null, null, null, %L, null)',
    (select id from booked where name = 'week'), 'Stale', '2000-01-01')),
  'P0001: Someone just changed this job. Check it and try again.', 'the 8-argument update_task still checks for a stale edit');
select ok(pg_temp.try_as('bbbbbbbb-1400-4000-8000-000000000003', format('select public.update_task(%L, %L, null, null, null, null, null)',
    (select id from booked where name = 'week'), 'Very old app')) like 'P0001: %Refresh the page%', 'the 7-argument update_task still asks for a refresh');
select is(to_regprocedure('public.create_task(public.task_type, text, text, public.task_priority, timestamptz, timestamptz, text, uuid)'), null,
  'the 8-argument create_task is replaced (its calls reach the new one through the default)');

-- 5. claim_task and start_task refuse a job before its day ----------------------------------------------------------
insert into public.tasks (id, type, created_by, assigned_to, scheduled_for) values
  ('dddddddd-1400-4000-8000-000000000011', 'Groom car', 'bbbbbbbb-1400-4000-8000-000000000003', null, '2030-01-01'),
  ('dddddddd-1400-4000-8000-000000000012', 'Groom car', 'bbbbbbbb-1400-4000-8000-000000000003', null, pg_temp.d(1)),
  ('dddddddd-1400-4000-8000-000000000013', 'Groom car', 'bbbbbbbb-1400-4000-8000-000000000003', null, pg_temp.d(0)),
  ('dddddddd-1400-4000-8000-000000000014', 'Groom car', 'bbbbbbbb-1400-4000-8000-000000000003', null, pg_temp.d(-1)),
  ('dddddddd-1400-4000-8000-000000000021', 'Groom car', 'bbbbbbbb-1400-4000-8000-000000000003', 'bbbbbbbb-1400-4000-8000-000000000005', '2030-01-01'),
  ('dddddddd-1400-4000-8000-000000000022', 'Groom car', 'bbbbbbbb-1400-4000-8000-000000000003', 'bbbbbbbb-1400-4000-8000-000000000005', pg_temp.d(1)),
  ('dddddddd-1400-4000-8000-000000000023', 'Groom car', 'bbbbbbbb-1400-4000-8000-000000000003', 'bbbbbbbb-1400-4000-8000-000000000005', pg_temp.d(0)),
  ('dddddddd-1400-4000-8000-000000000024', 'Groom car', 'bbbbbbbb-1400-4000-8000-000000000003', 'bbbbbbbb-1400-4000-8000-000000000005', pg_temp.d(-1));

select is(pg_temp.try_as('bbbbbbbb-1400-4000-8000-000000000004', $$select public.claim_task('dddddddd-1400-4000-8000-000000000011')$$),
  'P0001: This job is booked for Tuesday 1 January. It can''t be started before then.', 'claim refuses a booked job, with the app''s words');
select is(pg_temp.try_as('bbbbbbbb-1400-4000-8000-000000000004', $$select public.claim_task('dddddddd-1400-4000-8000-000000000012')$$),
  format('P0001: This job is booked for %s. It can''t be started before then.', to_char(pg_temp.d(1), 'FMDay FMDD FMMonth')),
  'claim refuses a job booked for tomorrow');
select is((select row(status, assigned_to)::text from public.tasks where id = 'dddddddd-1400-4000-8000-000000000012'), '(queued,)',
  'the booked job is still queued for Any groomer');
select is(pg_temp.try_as('bbbbbbbb-1400-4000-8000-000000000004', $$select public.start_task('dddddddd-1400-4000-8000-000000000022')$$),
  'P0001: That job isn''t in your queue.', 'another groomer''s booked job is still "not in your queue"');
select is(pg_temp.try_as('bbbbbbbb-1400-4000-8000-000000000004', $$select public.claim_task('dddddddd-1400-4000-8000-000000000013')$$), 'ok',
  'claim takes a job booked for today');
select is(pg_temp.try_as('bbbbbbbb-1400-4000-8000-000000000004', $$select public.finish_task('dddddddd-1400-4000-8000-000000000013')$$), 'ok',
  'and it can be finished');
select is(pg_temp.try_as('bbbbbbbb-1400-4000-8000-000000000004', $$select public.claim_task('dddddddd-1400-4000-8000-000000000014')$$), 'ok',
  'claim takes a job booked for yesterday');

select is(pg_temp.try_as('bbbbbbbb-1400-4000-8000-000000000005', $$select public.start_task('dddddddd-1400-4000-8000-000000000021')$$),
  'P0001: This job is booked for Tuesday 1 January. It can''t be started before then.', 'start refuses a booked job, with the app''s words');
select is(pg_temp.try_as('bbbbbbbb-1400-4000-8000-000000000005', $$select public.start_task('dddddddd-1400-4000-8000-000000000022')$$),
  format('P0001: This job is booked for %s. It can''t be started before then.', to_char(pg_temp.d(1), 'FMDay FMDD FMMonth')),
  'start refuses a job booked for tomorrow');
select is(pg_temp.try_as('bbbbbbbb-1400-4000-8000-000000000005', $$select public.start_task('dddddddd-1400-4000-8000-000000000023')$$), 'ok',
  'start takes a job booked for today');
select is(pg_temp.try_as('bbbbbbbb-1400-4000-8000-000000000005', $$select public.finish_task('dddddddd-1400-4000-8000-000000000023')$$), 'ok',
  'and it can be finished');
select is(pg_temp.try_as('bbbbbbbb-1400-4000-8000-000000000005', $$select public.start_task('dddddddd-1400-4000-8000-000000000024')$$), 'ok',
  'start takes a job booked for yesterday');

-- 6. No push for a booked job's "created" row; everything else as before -----------------------------------------------
-- private.push_alert queues the call to send-alerts with pg_net, which only sends after commit, so the queue row is
-- the seam: it is there inside this transaction and rolled back with it.
select vault.create_secret('http://127.0.0.1:9/send-alerts', 'send_alerts_url')
where not exists (select 1 from vault.secrets where name = 'send_alerts_url');
select vault.create_secret('test-only-not-a-secret', 'send_alerts_secret')
where not exists (select 1 from vault.secrets where name = 'send_alerts_secret');
create temp table queued_before as select count(*) as n from net.http_request_queue;
insert into public.task_log (staff_id, action, task_id) values
  ('bbbbbbbb-1400-4000-8000-000000000003', 'created', 'dddddddd-1400-4000-8000-000000000011');
select is((select count(*) from net.http_request_queue), (select n from queued_before), 'a booked job''s "created" row sends no push');
insert into public.task_log (staff_id, action, task_id) values
  ('bbbbbbbb-1400-4000-8000-000000000003', 'created', (select id from booked where name = 'now'));
select is((select count(*) from net.http_request_queue), (select n + 1 from queued_before), 'a live job''s "created" row still sends one');
insert into public.task_log (staff_id, action, task_id) values
  ('bbbbbbbb-1400-4000-8000-000000000003', 'created', 'dddddddd-1400-4000-8000-000000000014');
select is((select count(*) from net.http_request_queue), (select n + 2 from queued_before), 'a job booked for a day that has come is live too');
insert into public.task_log (staff_id, action, task_id) values
  ('bbbbbbbb-1400-4000-8000-000000000003', 'edited', 'dddddddd-1400-4000-8000-000000000011');
select is((select count(*) from net.http_request_queue), (select n + 3 from queued_before),
  'other rows are unchanged (send-alerts decides who hears about them)');

-- 7. Execute rights are as before -------------------------------------------------------------------------------------
select is(has_function_privilege(r, f, 'execute'), r = 'authenticated', r || (case when r = 'authenticated' then ' can' else ' can''t' end) || ' execute ' || f)
from (values ('public'), ('anon'), ('authenticated')) w (r),
     (values
  ('public.create_task(public.task_type, text, text, public.task_priority, timestamptz, timestamptz, text, uuid, date)'),
  ('public.update_task(uuid, text, text, public.task_priority, timestamptz, timestamptz, timestamptz, uuid, date)'),
  ('public.update_task(uuid, text, text, public.task_priority, timestamptz, timestamptz, timestamptz, uuid)'),
  ('public.update_task(uuid, text, text, public.task_priority, timestamptz, timestamptz, timestamptz)'),
  ('public.claim_task(uuid)'),
  ('public.start_task(uuid)')) v (f);
select ok(not has_function_privilege(r, f, 'execute'), r || ' can''t execute ' || f)
from (values ('private.yard_today()'), ('private.check_booked_day(date)')) v (f),
     (values ('public'), ('anon'), ('authenticated')) w (r);

-- 8. RJ's demo reset still works, and every sample job is ready now -------------------------------------------------
insert into auth.users (id, email, created_at)
select ('eeeeeeee-1400-4000-8000-00000000000' || i)::uuid, 'bsample' || i || '@groomersbay.test', now() from generate_series(1, 9) i;
insert into public.staff (id, login, name, role, rank)
select ('eeeeeeee-1400-4000-8000-00000000000' || i)::uuid, 'bsample' || i, n, r::public.staff_role, private.rank_for(r::public.staff_role)
from (values (1, 'RJ', 'gm'), (2, 'Tracy', 'manager'), (3, 'Rosie', 'sales'), (4, 'Martin', 'sales'), (5, 'Kiz', 'sales'),
             (6, 'Jean', 'sales'), (7, 'Tama', 'sales'), (8, 'Eyad', 'groomer'), (9, 'Charlie', 'groomer')) s (i, n, r);
select is(pg_temp.try_as('eeeeeeee-1400-4000-8000-000000000001', $$select public.reset_demo()$$), 'ok', 'RJ''s demo reset runs');
select is((select count(*)::int from public.tasks), 45, 'the sample jobs are back');
select is((select count(*)::int from public.tasks where scheduled_for is not null), 0, 'and none of them is booked');

select * from finish();
rollback;
