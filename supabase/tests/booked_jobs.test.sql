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
  ('bbbbbbbb-1400-4000-8000-000000000005', 'bgroomertwo@groomersbay.test', now()),
  ('bbbbbbbb-1400-4000-8000-000000000002', 'bmanager@groomersbay.test', now()),
  ('bbbbbbbb-1400-4000-8000-000000000006', 'bsalestwo@groomersbay.test', now()),
  ('bbbbbbbb-1400-4000-8000-000000000009', 'badmin@groomersbay.test', now());
insert into public.staff (id, login, name, role, rank) values
  ('bbbbbbbb-1400-4000-8000-000000000001', 'bgm', 'Gee', 'gm', 3),
  ('bbbbbbbb-1400-4000-8000-000000000003', 'bsales', 'Sal', 'sales', 1),
  ('bbbbbbbb-1400-4000-8000-000000000004', 'bgroomer', 'Gus', 'groomer', 0),
  ('bbbbbbbb-1400-4000-8000-000000000005', 'bgroomertwo', 'Gil', 'groomer', 0),
  ('bbbbbbbb-1400-4000-8000-000000000002', 'bmanager', 'Mae', 'manager', 2),
  ('bbbbbbbb-1400-4000-8000-000000000006', 'bsalestwo', 'Sue', 'sales', 1),
  ('bbbbbbbb-1400-4000-8000-000000000009', 'badmin', 'Kay', 'admin', 4);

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
select is(pg_temp.set_day('bbbbbbbb-1400-4000-8000-000000000003', (select id from booked where name = 'week'), pg_temp.d(90)), 'ok',
  'an edit can move the day to exactly 90 days ahead');
select is(pg_temp.set_day('bbbbbbbb-1400-4000-8000-000000000003', (select id from booked where name = 'week'), pg_temp.d(7)), 'ok',
  'and can book it again');

-- Who may change the day through the 9-argument update_task: the asker and Tracy or RJ, not another sales person or a groomer.
select is(pg_temp.set_day('bbbbbbbb-1400-4000-8000-000000000006', (select id from booked where name = 'week'), pg_temp.d(8)),
  '42501: You are not allowed to do that.', 'a sales person can''t change the day on someone else''s job');
select is(pg_temp.set_day('bbbbbbbb-1400-4000-8000-000000000004', (select id from booked where name = 'week'), pg_temp.d(8)),
  '42501: You are not allowed to do that.', 'a groomer can''t change the day');
select is(pg_temp.set_day('bbbbbbbb-1400-4000-8000-000000000002', (select id from booked where name = 'week'), pg_temp.d(8)), 'ok',
  'a manager can change the day on someone else''s job');
select is((select scheduled_for from public.tasks where id = (select id from booked where name = 'week')), pg_temp.d(8), 'the manager''s day is kept');
select is(pg_temp.set_day('bbbbbbbb-1400-4000-8000-000000000003', (select id from booked where name = 'week'), pg_temp.d(7)), 'ok',
  'the asker moves it back');

-- Only a queued job's day can change: not one in progress, done or cancelled.
insert into public.tasks (id, type, created_by, assigned_to, status, started_at, finished_at, scheduled_for) values
  ('dddddddd-1400-4000-8000-000000000031', 'Groom car', 'bbbbbbbb-1400-4000-8000-000000000003', 'bbbbbbbb-1400-4000-8000-000000000005', 'in_progress', now(), null, pg_temp.d(0)),
  ('dddddddd-1400-4000-8000-000000000032', 'Groom car', 'bbbbbbbb-1400-4000-8000-000000000003', 'bbbbbbbb-1400-4000-8000-000000000005', 'done', now(), now(), pg_temp.d(0)),
  ('dddddddd-1400-4000-8000-000000000033', 'Groom car', 'bbbbbbbb-1400-4000-8000-000000000003', null, 'cancelled', null, null, pg_temp.d(5));
select is(pg_temp.set_day('bbbbbbbb-1400-4000-8000-000000000003', ('dddddddd-1400-4000-8000-00000000003' || i)::uuid, pg_temp.d(9)),
  'P0001: Only a queued task can be changed.', 'a job that is ' || w || ' keeps its day')
from (values (1, 'in progress'), (2, 'done'), (3, 'cancelled')) v (i, w);
select is((select count(*)::int from public.tasks where id::text like 'dddddddd-1400-4000-8000-00000000003%' and scheduled_for = pg_temp.d(9)), 0,
  'none of them moved');
delete from public.tasks where id::text like 'dddddddd-1400-4000-8000-00000000003%';

-- The 8-argument wrapper keeps every check of the full update_task.
create function pg_temp.old_update(p_who uuid, p_task uuid) returns text language plpgsql as $$
begin
  return pg_temp.try_as(p_who, format('select public.update_task(%L, %L, null, null, null, null, %L, null)', p_task, 'Old app',
    (select edited_at from public.tasks where id = p_task)));
end $$;
select is(pg_temp.old_update('bbbbbbbb-1400-4000-8000-000000000006', (select id from booked where name = 'week')),
  '42501: You are not allowed to do that.', 'the 8-argument update_task refuses another sales person');
select is(pg_temp.old_update('bbbbbbbb-1400-4000-8000-000000000004', (select id from booked where name = 'week')),
  '42501: You are not allowed to do that.', 'the 8-argument update_task refuses a groomer');
select is(pg_temp.old_update('bbbbbbbb-1400-4000-8000-000000000003', 'dddddddd-1400-4000-8000-0000000000ff'),
  'P0001: Unknown task: dddddddd-1400-4000-8000-0000000000ff', 'the 8-argument update_task refuses an unknown task');

-- Calls in named form (as supabase-js sends them) reach the right signature: 8 names keep the day, 9 names set it.
select is(pg_temp.try_as('bbbbbbbb-1400-4000-8000-000000000003', format(
  'select public.update_task(p_task => %L, p_details => %L, p_rego => ''GBZ101'', p_priority => null, p_start_by => null, p_done_by => null, p_expected_edited_at => %L, p_assigned_to => null)',
  (select id from booked where name = 'week'), 'Named, 8', (select edited_at from public.tasks where id = (select id from booked where name = 'week')))),
  'ok', 'update_task with 8 names resolves');
select is((select row(details, scheduled_for)::text from public.tasks where id = (select id from booked where name = 'week')),
  row('Named, 8', pg_temp.d(7))::text, 'and keeps the booked day');
select is(pg_temp.try_as('bbbbbbbb-1400-4000-8000-000000000003', format(
  'select public.update_task(p_task => %L, p_details => %L, p_rego => ''GBZ101'', p_priority => null, p_start_by => null, p_done_by => null, p_expected_edited_at => %L, p_assigned_to => null, p_scheduled_for => %L)',
  (select id from booked where name = 'week'), 'Named, 9', (select edited_at from public.tasks where id = (select id from booked where name = 'week')), pg_temp.d(6))),
  'ok', 'update_task with 9 names resolves');
select is((select row(details, scheduled_for)::text from public.tasks where id = (select id from booked where name = 'week')),
  row('Named, 9', pg_temp.d(6))::text, 'and sets the booked day');
insert into booked values ('named', pg_temp.val_as('bbbbbbbb-1400-4000-8000-000000000003', format(
  'select public.create_task(p_type => %L, p_details => %L, p_scheduled_for => %L)', 'Groom car', 'Named create', pg_temp.d(4)))::uuid);
select is((select scheduled_for from public.tasks where id = (select id from booked where name = 'named')), pg_temp.d(4),
  'create_task in named form stores the booked day');
select is(pg_temp.set_day('bbbbbbbb-1400-4000-8000-000000000003', (select id from booked where name = 'week'), pg_temp.d(7)), 'ok',
  'back to a week ahead');

-- A job whose day has come (or gone) while it waited can still be edited without changing the day.
insert into public.tasks (id, type, created_by, scheduled_for) values
  ('dddddddd-1400-4000-8000-000000000002', 'Groom car', 'bbbbbbbb-1400-4000-8000-000000000003', pg_temp.d(-3));
select is(pg_temp.set_day('bbbbbbbb-1400-4000-8000-000000000003', 'dddddddd-1400-4000-8000-000000000002', pg_temp.d(-3)), 'ok',
  'an unchanged day that has passed is not checked again');
select is(pg_temp.set_day('bbbbbbbb-1400-4000-8000-000000000003', 'dddddddd-1400-4000-8000-000000000002', pg_temp.d(-1)),
  'P0001: A job can''t be booked for a day that has passed.', 'but moving it to another past day is refused');

-- The old signatures: 8 arguments (an open tab on the old app) keeps the day; the 7-argument stub is gone (Phase 17).
-- (Phase 36: a Groom job keeps its car, so these send the job's rego.)
select is(pg_temp.try_as('bbbbbbbb-1400-4000-8000-000000000003', format('select public.update_task(%L, %L, %L, null, null, null, %L, null)',
    (select id from booked where name = 'week'), 'Changed on the old app', 'GBZ101', (select edited_at from public.tasks where id = (select id from booked where name = 'week')))),
  'ok', 'the 8-argument update_task still works');
select is((select row(details, scheduled_for)::text from public.tasks where id = (select id from booked where name = 'week')),
  row('Changed on the old app', pg_temp.d(7))::text, 'and keeps the booked day');
select is(pg_temp.try_as('bbbbbbbb-1400-4000-8000-000000000003', format('select public.update_task(%L, %L, null, null, null, null, %L, null)',
    (select id from booked where name = 'week'), 'Stale', '2000-01-01')),
  'P0001: Someone just changed this job. Check it and try again.', 'the 8-argument update_task still checks for a stale edit');
select is(to_regprocedure('public.update_task(uuid, text, text, public.task_priority, timestamptz, timestamptz, timestamptz)'), null,
  'the 7-argument update_task is dropped');
select is(count(*)::int, 3, 'update_task has three versions left, with 8, 9 and (Phase 36) 16 arguments')
from pg_proc where pronamespace = 'public'::regnamespace and proname = 'update_task' and pronargs in (8, 9, 16);
select is(count(*)::int, 0, 'and no other update_task')
from pg_proc where pronamespace = 'public'::regnamespace and proname = 'update_task' and pronargs not in (8, 9, 16);
-- A 7-argument call, in place or with the 7 names as supabase-js sends them, finds no function: neither remaining
-- version has a default, so it can't land on the 8- or 9-argument one by accident.
select ok(pg_temp.try_as('bbbbbbbb-1400-4000-8000-000000000003', format('select public.update_task(%L, %L, null, null, null, null, null)',
    (select id from booked where name = 'week'), 'Very old app')) like '42883: function public.update_task(%) does not exist',
  'a 7-argument call finds no function');
select ok(pg_temp.try_as('bbbbbbbb-1400-4000-8000-000000000003', format(
    'select public.update_task(p_task => %L, p_details => %L, p_rego => null, p_priority => null, p_start_by => null, p_done_by => null, p_expected_edited_at => null)',
    (select id from booked where name = 'week'), 'Very old app, named')) like '42883: function public.update_task(%) does not exist',
  'a call with the 7 names finds no function');
select is((select details from public.tasks where id = (select id from booked where name = 'week')), 'Changed on the old app',
  'and the job is unchanged');
select is(pronargdefaults::int, 0, 'the ' || pronargs || '-argument update_task has no defaults')
from pg_proc where pronamespace = 'public'::regnamespace and proname = 'update_task';
select is(to_regprocedure('public.create_task(public.task_type, text, text, public.task_priority, timestamptz, timestamptz, text, uuid)'), null,
  'the 8-argument create_task is replaced (its calls reach the new one through the default)');

-- 5. claim_task and start_task refuse a job before its day ----------------------------------------------------------
insert into public.tasks (id, type, created_by, assigned_to, scheduled_for) values
  ('dddddddd-1400-4000-8000-000000000011', 'Groom car', 'bbbbbbbb-1400-4000-8000-000000000003', null, '2099-12-01'),
  ('dddddddd-1400-4000-8000-000000000012', 'Groom car', 'bbbbbbbb-1400-4000-8000-000000000003', null, pg_temp.d(1)),
  ('dddddddd-1400-4000-8000-000000000013', 'Groom car', 'bbbbbbbb-1400-4000-8000-000000000003', null, pg_temp.d(0)),
  ('dddddddd-1400-4000-8000-000000000014', 'Groom car', 'bbbbbbbb-1400-4000-8000-000000000003', null, pg_temp.d(-1)),
  ('dddddddd-1400-4000-8000-000000000021', 'Groom car', 'bbbbbbbb-1400-4000-8000-000000000003', 'bbbbbbbb-1400-4000-8000-000000000005', '2099-12-01'),
  ('dddddddd-1400-4000-8000-000000000022', 'Groom car', 'bbbbbbbb-1400-4000-8000-000000000003', 'bbbbbbbb-1400-4000-8000-000000000005', pg_temp.d(1)),
  ('dddddddd-1400-4000-8000-000000000023', 'Groom car', 'bbbbbbbb-1400-4000-8000-000000000003', 'bbbbbbbb-1400-4000-8000-000000000005', pg_temp.d(0)),
  ('dddddddd-1400-4000-8000-000000000024', 'Groom car', 'bbbbbbbb-1400-4000-8000-000000000003', 'bbbbbbbb-1400-4000-8000-000000000005', pg_temp.d(-1));

select is(pg_temp.try_as('bbbbbbbb-1400-4000-8000-000000000004', $$select public.claim_task('dddddddd-1400-4000-8000-000000000011')$$),
  'P0001: This job is booked for Tuesday 1 December. It can''t be started before then.', 'claim refuses a booked job, with the app''s words');
select is(pg_temp.try_as('bbbbbbbb-1400-4000-8000-000000000004', $$select public.claim_task('dddddddd-1400-4000-8000-000000000012')$$),
  format('P0001: This job is booked for %s. It can''t be started before then.', to_char(pg_temp.d(1), 'FMDay FMDD FMMonth')),
  'claim refuses a job booked for tomorrow');
select is((select row(status, assigned_to)::text from public.tasks where id = 'dddddddd-1400-4000-8000-000000000012'), '(queued,)',
  'the booked job is still queued for Any groomer');
select is(pg_temp.try_as('bbbbbbbb-1400-4000-8000-000000000004', $$select public.start_task('dddddddd-1400-4000-8000-000000000022')$$),
  'P0001: That job isn''t in your queue.', 'another groomer''s booked job is still "not in your queue"');
select is(pg_temp.try_as('bbbbbbbb-1400-4000-8000-000000000004', $$select public.claim_task('dddddddd-1400-4000-8000-000000000022')$$),
  'P0001: That job is for Gil.', 'claiming another groomer''s booked job names them first, as the app does');
select is(pg_temp.try_as('bbbbbbbb-1400-4000-8000-000000000004', $$select public.claim_task('dddddddd-1400-4000-8000-000000000013')$$), 'ok',
  'claim takes a job booked for today');
select is(pg_temp.try_as('bbbbbbbb-1400-4000-8000-000000000004', $$select public.finish_task('dddddddd-1400-4000-8000-000000000013')$$), 'ok',
  'and it can be finished');
select is(pg_temp.try_as('bbbbbbbb-1400-4000-8000-000000000004', $$select public.claim_task('dddddddd-1400-4000-8000-000000000014')$$), 'ok',
  'claim takes a job booked for yesterday');

select is(pg_temp.try_as('bbbbbbbb-1400-4000-8000-000000000005', $$select public.start_task('dddddddd-1400-4000-8000-000000000021')$$),
  'P0001: This job is booked for Tuesday 1 December. It can''t be started before then.', 'start refuses a booked job, with the app''s words');
select is(pg_temp.try_as('bbbbbbbb-1400-4000-8000-000000000005', $$select public.start_task('dddddddd-1400-4000-8000-000000000022')$$),
  format('P0001: This job is booked for %s. It can''t be started before then.', to_char(pg_temp.d(1), 'FMDay FMDD FMMonth')),
  'start refuses a job booked for tomorrow');
select is(pg_temp.try_as('bbbbbbbb-1400-4000-8000-000000000005', $$select public.start_task('dddddddd-1400-4000-8000-000000000023')$$), 'ok',
  'start takes a job booked for today');
select is(pg_temp.try_as('bbbbbbbb-1400-4000-8000-000000000005', $$select public.finish_task('dddddddd-1400-4000-8000-000000000023')$$), 'ok',
  'and it can be finished');
select is(pg_temp.try_as('bbbbbbbb-1400-4000-8000-000000000005', $$select public.start_task('dddddddd-1400-4000-8000-000000000024')$$), 'ok',
  'start takes a job booked for yesterday');

select is(pg_temp.try_as('bbbbbbbb-1400-4000-8000-000000000004', $$select public.finish_task('dddddddd-1400-4000-8000-000000000014')$$), 'ok',
  'Gus finishes yesterday''s job');
select is(pg_temp.try_as('bbbbbbbb-1400-4000-8000-000000000005', $$select public.finish_task('dddddddd-1400-4000-8000-000000000024')$$), 'ok',
  'Gil finishes yesterday''s job');

-- The admin (Phase 13) claims and starts like a groomer: not before the job's day, and on it.
insert into public.tasks (id, type, created_by, assigned_to, scheduled_for) values
  ('dddddddd-1400-4000-8000-000000000041', 'Groom car', 'bbbbbbbb-1400-4000-8000-000000000003', null, pg_temp.d(1)),
  ('dddddddd-1400-4000-8000-000000000042', 'Groom car', 'bbbbbbbb-1400-4000-8000-000000000003', null, pg_temp.d(0)),
  ('dddddddd-1400-4000-8000-000000000043', 'Groom car', 'bbbbbbbb-1400-4000-8000-000000000003', 'bbbbbbbb-1400-4000-8000-000000000009', pg_temp.d(1)),
  ('dddddddd-1400-4000-8000-000000000044', 'Groom car', 'bbbbbbbb-1400-4000-8000-000000000003', 'bbbbbbbb-1400-4000-8000-000000000009', pg_temp.d(0));
select is(pg_temp.try_as('bbbbbbbb-1400-4000-8000-000000000009', $$select public.claim_task('dddddddd-1400-4000-8000-000000000041')$$),
  format('P0001: This job is booked for %s. It can''t be started before then.', to_char(pg_temp.d(1), 'FMDay FMDD FMMonth')),
  'the admin can''t claim a job before its day');
select is(pg_temp.try_as('bbbbbbbb-1400-4000-8000-000000000009', $$select public.start_task('dddddddd-1400-4000-8000-000000000043')$$),
  format('P0001: This job is booked for %s. It can''t be started before then.', to_char(pg_temp.d(1), 'FMDay FMDD FMMonth')),
  'the admin can''t start its own job before its day');
select is(pg_temp.try_as('bbbbbbbb-1400-4000-8000-000000000009', $$select public.claim_task('dddddddd-1400-4000-8000-000000000042')$$), 'ok',
  'the admin claims a job on its day');
select is(pg_temp.try_as('bbbbbbbb-1400-4000-8000-000000000009', $$select public.finish_task('dddddddd-1400-4000-8000-000000000042')$$), 'ok',
  'and finishes it');
select is(pg_temp.try_as('bbbbbbbb-1400-4000-8000-000000000009', $$select public.start_task('dddddddd-1400-4000-8000-000000000044')$$), 'ok',
  'the admin starts its own job on its day');
select is(pg_temp.try_as('bbbbbbbb-1400-4000-8000-000000000009', $$select public.finish_task('dddddddd-1400-4000-8000-000000000044')$$), 'ok',
  'and finishes it');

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
insert into public.task_log (staff_id, action, task_id) values
  ('bbbbbbbb-1400-4000-8000-000000000003', 'created', 'dddddddd-1400-4000-8000-000000000013');
select is((select count(*) from net.http_request_queue), (select n + 4 from queued_before), 'a job booked for today sends its "created" push');
-- Phase 33: started, claimed, reassigned and released rows alert nobody, so they push nothing.
insert into public.task_log (staff_id, action, task_id)
select 'bbbbbbbb-1400-4000-8000-000000000003', a::public.log_action, (select id from booked where name = 'now')
from unnest(array['started', 'claimed', 'reassigned', 'released']) a;
select is((select count(*) from net.http_request_queue), (select n + 4 from queued_before), 'started, claimed, reassigned and released push nothing');

-- 6b. Going Off, Hide and a role change, with a job booked for a later day that names the groomer --------------------
-- Off moves only live jobs: the booked one stays with Gil (no row, no push). Hide (turning a login off) and a role
-- change move every queued job. Since Phase 33 no "reassigned" row sends a push.
insert into public.tasks (id, type, rego, created_by, assigned_to, scheduled_for) values
  ('dddddddd-1400-4000-8000-000000000051', 'Groom car', 'GBZ151', 'bbbbbbbb-1400-4000-8000-000000000003', 'bbbbbbbb-1400-4000-8000-000000000005', null),
  ('dddddddd-1400-4000-8000-000000000052', 'Groom car', 'GBZ152', 'bbbbbbbb-1400-4000-8000-000000000003', 'bbbbbbbb-1400-4000-8000-000000000005', pg_temp.d(0)),
  ('dddddddd-1400-4000-8000-000000000053', 'Groom car', 'GBZ153', 'bbbbbbbb-1400-4000-8000-000000000003', 'bbbbbbbb-1400-4000-8000-000000000005', pg_temp.d(3)),
  ('dddddddd-1400-4000-8000-000000000054', 'Groom car', 'GBZ154', 'bbbbbbbb-1400-4000-8000-000000000003', 'bbbbbbbb-1400-4000-8000-000000000004', pg_temp.d(3));
create temp table off_before as select count(*) as n from net.http_request_queue;
select is(pg_temp.try_as('bbbbbbbb-1400-4000-8000-000000000005', $$select public.set_shift_status('off')$$), 'ok', 'Gil goes Off');
select is((select string_agg(rego || '=' || coalesce(s.name, 'Any groomer'), ', ' order by rego)
           from public.tasks t left join public.staff s on s.id = t.assigned_to where rego in ('GBZ151', 'GBZ152', 'GBZ153')),
  'GBZ151=Any groomer, GBZ152=Any groomer, GBZ153=Gil',
  'Off moves the ready-now job and the one booked for today, and leaves the one booked for a later day with Gil');
select is((select string_agg(rego || ': ' || note, ', ' order by rego) from public.task_log where action = 'reassigned' and rego like 'GBZ15%'),
  'GBZ151: Gil is off, GBZ152: Gil is off', 'one reassigned row for each job that moved, none for the booked one');
select is((select count(*) from net.http_request_queue), (select n from off_before), 'Phase 33: a reassigned row no longer pushes, even for a live job');
insert into public.tasks (id, type, rego, created_by, assigned_to, scheduled_for) values
  ('dddddddd-1400-4000-8000-000000000055', 'Groom car', 'GBZ155', 'bbbbbbbb-1400-4000-8000-000000000003', 'bbbbbbbb-1400-4000-8000-000000000005', null);
select is(pg_temp.try_as('bbbbbbbb-1400-4000-8000-000000000001', $$select public.set_staff_active('bbbbbbbb-1400-4000-8000-000000000005', false)$$), 'ok',
  'RJ hides Gil (turns the login off)');
select is((select assigned_to from public.tasks where rego = 'GBZ153'), null::uuid, 'Hide moves the booked job to Any groomer');
select is((select note from public.task_log where action = 'reassigned' and rego = 'GBZ153'), 'Gil is no longer on the board', 'with its reason');
select is((select assigned_to from public.tasks where rego = 'GBZ155'), null::uuid, 'Hide moves a ready-now job to Any groomer too');
select is((select count(*) from net.http_request_queue), (select n from off_before), 'Hide pushes nothing either');
select is(pg_temp.try_as('bbbbbbbb-1400-4000-8000-000000000001', $$select public.update_staff('bbbbbbbb-1400-4000-8000-000000000004', 'Gus', 'sales')$$), 'ok',
  'RJ makes Gus a sales person');
select is((select assigned_to from public.tasks where rego = 'GBZ154'), null::uuid, 'a role change moves the booked job too');
select is((select count(*) from net.http_request_queue), (select n from off_before), 'still no push for a booked job');

-- 7. Execute rights are as before -------------------------------------------------------------------------------------
select is(has_function_privilege(r, f, 'execute'), r = 'authenticated', r || (case when r = 'authenticated' then ' can' else ' can''t' end) || ' execute ' || f)
from (values ('public'), ('anon'), ('authenticated')) w (r),
     (values
  ('public.create_task(public.task_type, text, text, public.task_priority, timestamptz, timestamptz, text, uuid, date)'),
  ('public.update_task(uuid, text, text, public.task_priority, timestamptz, timestamptz, timestamptz, uuid, date)'),
  ('public.update_task(uuid, text, text, public.task_priority, timestamptz, timestamptz, timestamptz, uuid)'),
  ('public.claim_task(uuid)'),
  ('public.start_task(uuid)')) v (f);
select ok(not has_table_privilege('authenticated', 'public.tasks', p), 'authenticated has no ' || p || ' on public.tasks')
from (values ('insert'), ('update'), ('delete')) v (p);
select ok(not has_function_privilege(r, f, 'execute'), r || ' can''t execute ' || f)
from (values ('private.yard_today()'), ('private.check_booked_day(date)')) v (f),
     (values ('public'), ('anon'), ('authenticated')) w (r);

-- 8. Every sample job (private.seed_tasks, local stack only since 20261212000000) is ready now ------------------------
insert into auth.users (id, email, created_at)
select ('eeeeeeee-1400-4000-8000-0000000000' || lpad(i::text, 2, '0'))::uuid, 'bsample' || i || '@groomersbay.test', now() from generate_series(1, 11) i;
insert into public.staff (id, login, name, role, rank, team)
select ('eeeeeeee-1400-4000-8000-0000000000' || lpad(i::text, 2, '0'))::uuid, 'bsample' || i, n, r::public.staff_role, private.rank_for(r::public.staff_role),
  case when r = 'mechanic' then 'service'::public.staff_team end
from (values (1, 'RJ', 'gm'), (2, 'Tracy', 'manager'), (3, 'Rosie', 'sales'), (4, 'Martin', 'sales'), (5, 'Kiz', 'mechanic'),
             (6, 'Jean', 'sales'), (7, 'Tama', 'sales'), (8, 'Eyad', 'groomer'), (9, 'Charlie', 'groomer'), (10, 'Hemi', 'mechanic'), (11, 'Priya', 'mechanic')) s (i, n, r);
delete from public.task_log where target_staff_id is null;
delete from public.tasks where true;
delete from public.cars where true;
select private.seed_cars();
select private.seed_tasks();
select is((select count(*)::int from public.tasks), 48, 'the sample jobs are back (45 as before, and Phase 37''s three in progress)');
select is((select count(*)::int from public.tasks where scheduled_for is not null), 0, 'and none of them is booked');

select * from finish();
rollback;
