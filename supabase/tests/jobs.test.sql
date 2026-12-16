-- Phase 36: jobs (20261223000100_jobs.sql). The job types, what each job does to its car, Move car with a car to bring
-- back, the mechanics' queue, the refusals, the old app's signatures, and who may call what. pgTAP, run against the
-- local stack only (never live), all inside one transaction that is rolled back.
begin;
create extension if not exists pgtap with schema extensions;
set search_path to extensions, public;
select no_plan();

create function pg_temp.id(n int) returns uuid language sql immutable as $$
  select ('36000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid;
$$;
-- Runs p_sql with p_claims through the authenticated role, like the API. Returns 'ok', the value, or 'SQLSTATE: message'.
create function pg_temp.run(p_claims jsonb, p_role text, p_sql text) returns text language plpgsql as $$
declare
  v text;
begin
  perform set_config('request.jwt.claims', p_claims::text, true);
  execute 'set local role ' || p_role;
  begin
    execute p_sql into v;
  exception when others then
    execute 'reset role';
    return sqlstate || ': ' || sqlerrm;
  end;
  execute 'reset role';
  return coalesce(nullif(v, ''), 'ok');
end $$;
create function pg_temp.as_(n int, p_sql text) returns text language sql as $$
  select pg_temp.run(jsonb_build_object('sub', pg_temp.id(n), 'role', 'authenticated'), 'authenticated', p_sql);
$$;
create function pg_temp.anon(p_sql text) returns text language sql as $$
  select pg_temp.run(jsonb_build_object('role', 'anon'), 'anon', p_sql);
$$;
create function pg_temp.ended(n int, p_sql text) returns text language sql as $$
  select pg_temp.run(jsonb_build_object('sub', pg_temp.id(n), 'role', 'authenticated',
    'session_id', 'cccccccc-3600-4000-8000-0000000000ee'), 'authenticated', p_sql);
$$;

-- The jobs sent here, by name.
create temp table job (name text primary key, id text);
create function pg_temp.j(p_name text) returns uuid language sql as $$ select id::uuid from job where name = p_name; $$;
-- Sends a job with every argument of the new create_task. Returns the new id, or the refusal.
create function pg_temp.send(n int, p_type text, p_rego text, p_team text default null, p_fuel text default null,
  p_details text default 'Test job', p_yard text default null, p_place text default null, p_back text default null,
  p_back_yard text default null, p_back_place text default null, p_for uuid default null, p_choice text default null)
returns text language sql as $$
  select pg_temp.as_(n, format('select public.create_task(%L::public.task_type, %L, %L, null, null, null, %L, %L::uuid, null, '
    || '%L::public.staff_team, %L, %L, %L, %L, %L, %L)', p_type, p_details, p_rego, p_choice, p_for, p_team, p_fuel,
    p_yard, p_place, p_back, p_back_yard, p_back_place));
$$;
create function pg_temp.keep(p_name text, p_result text) returns text language plpgsql as $$
begin
  if p_result ~ '^[0-9a-f-]{36}$' then insert into job values (p_name, p_result); return 'ok'; end if;
  return p_result;
end $$;
create function pg_temp.finish(n int, p_name text, p_flagged boolean default false, p_fuel text default null,
  p_slot text default null, p_back_slot text default null) returns text language sql as $$
  select pg_temp.as_(n, format('select public.finish_task(%L::uuid, null, %L, %L, %L, %L)', pg_temp.j(p_name), p_flagged,
    p_fuel, p_slot, p_back_slot));
$$;
create function pg_temp.claim(n int, p_name text) returns text language sql as $$
  select pg_temp.as_(n, format('select public.claim_task(%L)', pg_temp.j(p_name)));
$$;
create function pg_temp.cancel(n int, p_name text) returns text language sql as $$
  select pg_temp.as_(n, format('select public.cancel_task(%L)', pg_temp.j(p_name)));
$$;
-- A car in one line: where it is (or where it went), and its status.
create function pg_temp.car(p_rego text) returns text language sql as $$
  select coalesce((select coalesce(yard_id || '/' || slot, 'away:' || away_note, 'unparked') || ' ' || status
                   from public.cars where rego = p_rego), 'gone');
$$;
create function pg_temp.logged(p_rego text) returns text language sql as $$
  select coalesce(string_agg(action::text || coalesce(':' || note, ''), ' | ' order by id), '') from public.task_log
  where rego = p_rego and action in ('car_status', 'car_moved');
$$;

insert into auth.users (id, email, created_at)
select pg_temp.id(i), 'p36staff' || i || '@groomersbay.test', now() from generate_series(1, 11) i;
insert into public.staff (id, login, name, role, rank, team)
select pg_temp.id(i), 'p36staff' || i, n, r::public.staff_role, private.rank_for(r::public.staff_role), t::public.staff_team
from (values (1, 'Gus', 'groomer', null), (2, 'Gil', 'groomer', null), (3, 'Sal', 'sales', 'new_cars'),
             (4, 'Kiz', 'mechanic', 'service'), (5, 'Tia', 'team_manager', 'service'), (6, 'Manny', 'manager', null),
             (7, 'Gemma', 'gm', null), (8, 'Karlos', 'admin', null), (9, 'Sid', 'sales', null),
             (10, 'Una', 'team_manager', 'used_cars'), (11, 'Mo', 'mechanic', 'service')) s (i, n, r, t);

insert into public.yards (id, name, sort) values ('p36-yard', 'Jobs test yard', 96), ('p36-two', 'Second test yard', 95);
insert into public.sections (id, yard_id, name, prefix, row_count, bays_per_row, facing, x, y) values
  ('36000000-0000-4000-8000-0000000000a1', 'p36-yard', 'Test rows', 'A', 1, 20, 'gate', 0, 0),
  ('36000000-0000-4000-8000-0000000000a2', 'p36-two', 'Test rows', 'B', 1, 10, 'gate', 0, 0);
insert into public.slots (yard_id, code, x, y, vertical, section_id)
select 'p36-yard', 'A1-' || n, (n - 1) * 40, 0, true, '36000000-0000-4000-8000-0000000000a1'::uuid from generate_series(1, 20) n
union all
select 'p36-two', 'B1-' || n, (n - 1) * 40, 0, true, '36000000-0000-4000-8000-0000000000a2'::uuid from generate_series(1, 10) n;
insert into public.cars (rego, make, colour, yard_id, slot, status) values
  ('P36G01', 'Test car', 'Red', 'p36-yard', 'A1-1', 'ready'),
  ('P36G02', 'Test car', 'Red', 'p36-yard', 'A1-2', 'needs_groom'),
  ('P36S01', 'Test car', 'Red', 'p36-yard', 'A1-3', 'ready'),
  ('P36S02', 'Test car', 'Red', 'p36-yard', 'A1-4', 'ready'),
  ('P36F01', 'Test car', 'Red', 'p36-yard', 'A1-5', 'ready'),
  ('P36M01', 'Test car', 'Red', 'p36-yard', 'A1-6', 'ready'),
  ('P36M02', 'Test car', 'Red', 'p36-two', 'B1-1', 'needs_groom'),
  ('P36M03', 'Test car', 'Red', 'p36-yard', 'A1-7', 'ready'),
  ('P36Q01', 'Test car', 'Red', 'p36-yard', 'A1-8', 'ready'),
  ('P36E01', 'Test car', 'Red', 'p36-yard', 'A1-11', 'ready');
insert into public.cars (rego, make, colour, status, sold_at, picked_up_at) values
  ('P36P01', 'Test car', 'Red', 'ready', now(), now());
insert into public.cars (rego, registered, stock_no, make, colour, yard_id, slot, status) values
  ('36001', false, '36001', 'Test car', 'Red', 'p36-two', 'B1-2', 'ready');

-- 1. The data design. -------------------------------------------------------------------------------------------------
select has_column('public', 'tasks', c, 'tasks has ' || c)
from unnest(array['team', 'fuel', 'move_to_yard', 'move_to_place', 'back_rego', 'back_to_yard', 'back_to_place',
  'status_before']) c;
select has_column('public', 'cars', 'away_note', 'cars has away_note');
select hasnt_column('public', 'tasks', 'work', 'a Service job says what needs doing in details, not a column of its own');
select is((select count(*)::int from public.tasks where team <> 'groomers'), 0, 'every job there was is in the groomers queue');
select throws_ok($$insert into public.tasks (type, created_by) values ('Fill tank', '36000000-0000-4000-8000-000000000003')$$,
  '23514', null, 'a Fill tank job needs a fuel level');
select throws_ok($$insert into public.tasks (type, created_by, fuel) values ('Other', '36000000-0000-4000-8000-000000000003', 'full')$$,
  '23514', null, 'only Groom and Fill tank have a fuel level');
select throws_ok($$insert into public.tasks (type, created_by, team) values ('Service', '36000000-0000-4000-8000-000000000003', 'service')$$,
  '23514', null, 'a Service job says what needs doing');
select throws_ok($$insert into public.tasks (type, created_by, details) values ('Service', '36000000-0000-4000-8000-000000000003', 'Oil')$$,
  '23514', null, 'a Service job is the mechanics''');
select throws_ok($$insert into public.tasks (type, created_by, team) values ('Groom car', '36000000-0000-4000-8000-000000000003', 'service')$$,
  '23514', null, 'a Groom job is the groomers''');
select throws_ok($$insert into public.tasks (type, created_by, rego) values ('Move car', '36000000-0000-4000-8000-000000000003', 'P36M01')$$,
  '23514', null, 'a Move car job says where the car goes');
select throws_ok($$insert into public.tasks (type, created_by, rego, move_to_yard, move_to_place)
  values ('Move car', '36000000-0000-4000-8000-000000000003', 'P36M01', 'p36-yard', 'The panel shop')$$,
  '23514', null, 'and only one place');
select throws_ok($$insert into public.tasks (type, created_by, rego, team) values ('Other', '36000000-0000-4000-8000-000000000003', 'P36M01', 'new_cars')$$,
  '23514', null, 'a job is in the groomers or the service queue');
select throws_ok($$insert into public.cars (rego, make, colour, status) values ('P36X01', 'Test car', 'Red', 'sold')$$,
  '23514', null, 'Sold still can''t be stored as a status');
select lives_ok($$insert into public.cars (rego, make, colour, status) values ('P36X02', 'Test car', 'Red', 'needs_service')$$,
  'Needs service can be stored');
select throws_ok(format($$insert into public.tasks (type, created_by) values (%L, '36000000-0000-4000-8000-000000000003')$$, t),
  'P0001', 'Move jobs are now Move car. Reload the app.', 'a new ' || t || ' job is refused')
from unnest(array['Move to storage yard', 'Drop off for work', 'Airport pickup']) t;
select throws_ok($$insert into public.tasks (type, created_by) values ('Customer pickup prep', '36000000-0000-4000-8000-000000000003')$$,
  'P0001', 'Customer pickup prep is now a Groom job. Reload the app.', 'a new Customer pickup prep job is refused');
select lives_ok($$insert into public.tasks (type, created_by, status, finished_at)
  values ('Customer pickup prep', '36000000-0000-4000-8000-000000000003', 'done', now())$$,
  'a finished row of an old type can still be written (sample data, history)');
select is((select count(*)::int from pg_trigger where tgrelid = 'public.tasks'::regclass and tgname = 'tasks_no_old_job_types'), 1,
  'the old-type trigger is on tasks');

-- 2. Who may call what. -----------------------------------------------------------------------------------------------
select function_privs_are('public', 'create_task', array['task_type', 'text', 'text', 'task_priority', 'timestamptz',
  'timestamptz', 'text', 'uuid', 'date', 'staff_team', 'text', 'text', 'text', 'text', 'text', 'text'], r, p,
  r || ' and the new create_task')
from (values ('authenticated', array['EXECUTE']), ('anon', array[]::text[]), ('service_role', array[]::text[])) v (r, p);
select function_privs_are('public', 'update_task', array['uuid', 'text', 'text', 'task_priority', 'timestamptz',
  'timestamptz', 'timestamptz', 'uuid', 'date', 'staff_team', 'text', 'text', 'text', 'text', 'text', 'text'], r, p,
  r || ' and the new update_task')
from (values ('authenticated', array['EXECUTE']), ('anon', array[]::text[]), ('service_role', array[]::text[])) v (r, p);
select function_privs_are('public', 'finish_task', array['uuid', 'text', 'boolean', 'text', 'text', 'text'], r, p,
  r || ' and the new finish_task')
from (values ('authenticated', array['EXECUTE']), ('anon', array[]::text[]), ('service_role', array[]::text[])) v (r, p);
select ok(not has_function_privilege(r, f, 'execute'), r || ' can''t run ' || f)
from unnest(array['anon', 'authenticated', 'service_role']) r,
     unnest(array['private.job_fields(public.task_type, text, public.staff_team, text, text, text, text, text, text, text)',
       'private.lock_worker(uuid, public.staff_team)', 'private.clean_job_text(text)',
       'private.job_car(public.task_type, text, uuid)', 'private.set_job_status(uuid, public.cars, public.car_status)',
       'private.move_on_finish(uuid, public.tasks, text, text)', 'private.move_one(uuid, text, text, text, text)',
       'private.works_any(public.staff)', 'private.works_team(public.staff, public.staff_team)']) f;
select ok(p.prosecdef = (p.proname not in ('job_fields', 'job_car', 'set_job_status', 'move_on_finish', 'move_one',
    'works_any', 'works_team', 'refuse_old_job_type', 'clear_away_note', 'keep_job_cars', 'rename_back_rego', 'lock_worker',
    'clean_job_text')),
  p.proname || ' is security definer only where needed')
from pg_proc p where p.oid in ('private.job_fields(public.task_type, text, public.staff_team, text, text, text, text, text, text, text)'::regprocedure,
  'private.lock_worker(uuid, public.staff_team)'::regprocedure, 'private.clean_job_text(text)'::regprocedure,
  'private.job_car(public.task_type, text, uuid)'::regprocedure, 'private.move_one(uuid, text, text, text, text)'::regprocedure,
  'private.keep_job_cars()'::regprocedure, 'public.finish_task(uuid, text, boolean, text, text, text)'::regprocedure);
select ok(p.proconfig @> array['search_path=""'], p.oid::regprocedure::text || ' has an empty search path')
from pg_proc p where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace)
  and p.proname in ('create_task', 'update_task', 'finish_task', 'claim_task', 'start_task', 'cancel_task', 'release_task',
    'set_shift_status', 'set_car_status', 'job_fields', 'job_car', 'set_job_status', 'move_on_finish', 'move_one',
    'works_any', 'works_team', 'refuse_old_job_type', 'clear_away_note', 'keep_job_cars', 'rename_back_rego', 'check_team',
    'lock_worker', 'clean_job_text');

select is(pg_temp.anon(format('select public.%s', f)), '42501: permission denied for function ' || split_part(f, '(', 1),
  'a signed-out visitor can''t run ' || split_part(f, '(', 1))
from unnest(array[
  $$create_task('Groom car', '', null, null, null, null, null, null, null, 'groomers', null, null, null, null, null, null)$$,
  $$update_task('36000000-0000-4000-8000-0000000000ff', '', null, null, null, null, null, null, null, 'groomers', null, null, null, null, null, null)$$,
  $$finish_task('36000000-0000-4000-8000-0000000000ff', null, false, null, null, null)$$,
  $$claim_task('36000000-0000-4000-8000-0000000000ff')$$, $$cancel_task('36000000-0000-4000-8000-0000000000ff')$$,
  $$set_shift_status('off')$$, $$set_car_status('P36G01', 'ready')$$]) f;
select is(pg_temp.as_(99, 'select public.create_task(''Groom car''::public.task_type, '''', null, null, null, null, null, null, null, ''groomers'', null, null, null, null, null, null)'),
  '42501: You are not signed in as a staff member.', 'a caller with no staff row can''t send a job');
select is(pg_temp.ended(3, 'select public.create_task(''Groom car''::public.task_type, '''', null, null, null, null, null, null, null, ''groomers'', null, null, null, null, null, null)'),
  '42501: You are not signed in as a staff member.', 'nor an ended session');
select is(pg_temp.ended(1, format('select public.finish_task(%L, null, false, null, null, null)', pg_temp.id(1))),
  '42501: You are not signed in as a staff member.', 'an ended session can''t finish a job');

-- Sending: every role but a groomer or a mechanic, to either side.
select is(pg_temp.send(1, 'Other', null), '42501: You are not allowed to do that.', 'a groomer can''t send a job');
select is(pg_temp.send(4, 'Other', null, 'service'), '42501: You are not allowed to do that.', 'nor a mechanic');
select is(pg_temp.keep('send-' || n, pg_temp.send(n, 'Other', null, t)), 'ok', w || ' sends a job to the ' || t || ' queue')
from (values (3, 'sales'), (5, 'the Service department manager'), (6, 'a branch manager'),
             (7, 'a general manager'), (8, 'the admin'), (9, 'sales with no department'), (10, 'a department manager')) v (n, w),
     unnest(array['groomers', 'service']) t
where t = case when n % 2 = 0 then 'service' else 'groomers' end;
select is((select string_agg(team || ' ' || n, ',' order by team) from (select team::text, count(*) n from public.tasks
  where id in (select id::uuid from job) group by team) q), 'groomers 4,service 3', 'each job is in the queue it was sent to');
select is(pg_temp.keep('send-mo', pg_temp.send(3, 'Other', null, 'service', p_for => pg_temp.id(11))), 'ok',
  'a mechanics'' job can be for a named mechanic');
select is((select assigned_to from public.tasks where id = pg_temp.j('send-mo')), pg_temp.id(11), 'it is for Mo');
select is(pg_temp.send(3, 'Other', null, 'service', p_for => pg_temp.id(1)),
  'P0001: Pick a mechanic who''s on the board, or Any mechanic.', 'a mechanics'' job is for a mechanic');
select is(pg_temp.send(3, 'Other', null, 'new_cars'), '22023: Pick the groomers or the mechanics.', 'only the two queues');
select is(pg_temp.send(3, 'Other', null, 'groomers', p_for => pg_temp.id(4)), 'P0001: Pick a groomer who''s on the board, or Any groomer.',
  'a groomers job is for a groomer');
select is(pg_temp.send(3, 'Service', 'P36S01', 'groomers'), '22023: Service jobs are for the mechanics.',
  'a Service job goes only to the mechanics');
select is(pg_temp.send(3, 'Groom car', 'P36G01', 'service'), '22023: Groom jobs are for the groomers.',
  'a Groom job goes only to the groomers');
select is(pg_temp.car('P36S01') || ', ' || pg_temp.car('P36G01'), 'p36-yard/A1-3 ready, p36-yard/A1-1 ready',
  'and those refusals change no car');
select is(pg_temp.keep('send-fill', pg_temp.send(3, 'Fill tank', 'P36F01', 'service', p_fuel => 'full', p_for => pg_temp.id(4))),
  'ok', 'Fill tank to a named mechanic');
select is(pg_temp.keep('send-move', pg_temp.send(3, 'Move car', 'P36M03', 'service', p_yard => 'p36-two')), 'ok',
  'Move car to Any mechanic');
-- Review L-C: text-direction controls come out of what people type.
select is(pg_temp.keep('send-bidi', pg_temp.send(3, 'Other', null, p_details => E'  Wash \u202Ethe\u2066 car\u2069 ')), 'ok',
  'a job whose details carry text-direction controls');
select is((select details from public.tasks where id = pg_temp.j('send-bidi')), 'Wash the car', 'they are taken out');
update public.tasks set status = 'cancelled' where id in (select id::uuid from job);
delete from job;

-- 3. Groom. -----------------------------------------------------------------------------------------------------------
select is(pg_temp.keep('g1', pg_temp.send(3, 'Groom car', 'P36G01')), 'ok', 'a Groom job for a Ready car');
select is(pg_temp.car('P36G01'), 'p36-yard/A1-1 needs_groom', 'makes it Needs groom');
select is((select status_before::text from public.tasks where id = pg_temp.j('g1')), 'ready', 'and remembers it was Ready');
select is(pg_temp.logged('P36G01'), 'car_status', 'the change is logged');
select is(pg_temp.send(6, 'Groom car', 'P36G01'), '22023: P36G01 already has a Groom job waiting.', 'the same kind twice is refused');
select is(pg_temp.keep('g1-fill', pg_temp.send(6, 'Fill tank', 'P36G01', p_fuel => 'half')), 'ok', 'a different kind is fine');
select is(pg_temp.send(3, 'Groom car', 'P36G02', p_fuel => 'lots'), '22023: Pick Half or Full.', 'a Groom fuel level is Half or Full');
select is(pg_temp.keep('g2', pg_temp.send(3, 'Groom car', 'P36G02', p_fuel => 'Full')), 'ok', 'a Groom job with Fill the tank too');
select is((select fuel from public.tasks where id = pg_temp.j('g2')), 'full', 'keeps the fuel level');
select is(pg_temp.car('P36G02'), 'p36-yard/A1-2 needs_groom', 'a Needs groom car stays Needs groom');
select is(pg_temp.claim(1, 'g1'), 'ok', 'a groomer takes it');
select is(pg_temp.car('P36G01'), 'p36-yard/A1-1 needs_groom', 'starting changes no stored status (Being groomed is derived)');
select is(pg_temp.finish(1, 'g1'), 'ok', 'and finishes it');
select is(pg_temp.car('P36G01'), 'p36-yard/A1-1 ready', 'the car is Ready');
select is(pg_temp.claim(1, 'g2'), 'ok', 'the next one');
select is(pg_temp.finish(1, 'g2', true), 'ok', 'finished with a flag');
select is(pg_temp.car('P36G02'), 'p36-yard/A1-2 needs_groom', 'a flagged Groom leaves the status where it was');
select is(pg_temp.keep('g3', pg_temp.send(3, 'Groom car', 'P36G01')), 'ok', 'another Groom for the Ready car');
select is(pg_temp.cancel(3, 'g3'), 'ok', 'cancelled by the person who sent it');
select is(pg_temp.car('P36G01'), 'p36-yard/A1-1 ready', 'puts the status back');
select is(pg_temp.logged('P36G01'), 'car_status | car_status | car_status | car_status', 'each change is logged once');
select is(pg_temp.keep('g4', pg_temp.send(3, 'Groom car', 'ZZZ999')), 'ok', 'a rego that isn''t on the Cars list takes a Groom job');
select is((select status_before from public.tasks where id = pg_temp.j('g4')), null, 'with no status to put back');
select is(pg_temp.send(3, 'Groom car', 'ZZZ999'), '22023: ZZZ999 already has a Groom job waiting.',
  'and still only one Groom at a time');
select is(pg_temp.send(3, k, 'P36P01', p_fuel => 'full', p_yard => 'p36-yard'),
  '22023: P36P01 has been picked up, so it cannot take a job.', 'a picked-up car takes no ' || k || ' job')
from unnest(array['Groom car', 'Fill tank', 'Move car', 'Service', 'Other']) k;
select is(pg_temp.keep('g5', pg_temp.send(3, 'Groom car', '36001')), 'ok', 'a stock car takes a job');
select is(pg_temp.send(3, 'Groom car', '36001'), '22023: Stock 36001 already has a Groom job waiting.', 'named Stock N in the words');
select is(pg_temp.cancel(6, 'g5'), 'ok', 'a manager cancels it');
select is(pg_temp.car('36001'), 'p36-two/B1-2 ready', 'and the stock car is Ready again');

-- 4. Service, and Service with Groom. ---------------------------------------------------------------------------------
select is(pg_temp.send(3, 'Service', 'P36S01', p_details => '  '), '22023: Say what needs doing in Job details.',
  'a Service job says what needs doing');
select is(pg_temp.send(3, 'Service', 'P36S01', p_details => repeat('x', 201)), '22023: Job details can be up to 200 characters.',
  'up to 200 characters');
select is(pg_temp.keep('s1', pg_temp.send(3, 'Service', 'P36S01', p_details => '  Brake pads ')), 'ok',
  'a Service job for Any mechanic');
select is((select team || '|' || details || '|' || status_before from public.tasks where id = pg_temp.j('s1')),
  'service|Brake pads|ready', 'in the mechanics'' queue, cleaned, and Ready remembered');
select is(pg_temp.car('P36S01'), 'p36-yard/A1-3 needs_service', 'the car is Needs service');
select is(pg_temp.keep('s1-groom', pg_temp.send(3, 'Groom car', 'P36S01')), 'ok', 'and a Groom job for it too');
select is(pg_temp.car('P36S01'), 'p36-yard/A1-3 needs_service', 'Needs service outranks Needs groom');
select is(pg_temp.claim(2, 's1-groom'), 'ok', 'the Groom is taken first');
select is(pg_temp.finish(2, 's1-groom'), 'ok', 'and finished');
select is(pg_temp.car('P36S01'), 'p36-yard/A1-3 needs_service', 'no Ready while a Service job is open');
select is(pg_temp.claim(1, 's1'), 'P0001: That job is for the mechanics.', 'a groomer can''t take a mechanics'' job');
select is(pg_temp.claim(3, 's1'), '42501: You are not allowed to do that.', 'nor sales');
select is(pg_temp.claim(5, 's1'), '42501: You are not allowed to do that.', 'nor the Service department manager');
select is(pg_temp.claim(6, 's1'), '42501: You are not allowed to do that.', 'nor a branch manager');
select is(pg_temp.claim(4, 's1'), 'ok', 'a mechanic takes it');
select is((select assigned_to from public.tasks where id = pg_temp.j('s1')), pg_temp.id(4), 'it is theirs now');
select is(pg_temp.finish(4, 's1'), 'ok', 'and finishes it');
select is(pg_temp.car('P36S01'), 'p36-yard/A1-3 ready', 'after Service the car is as it was before it: groomed meanwhile, so Ready');

select is(pg_temp.keep('s2', pg_temp.send(6, 'Service', 'P36S02', p_details => 'Oil')), 'ok', 'another Service job');
select is(pg_temp.keep('s2-groom', pg_temp.send(6, 'Groom car', 'P36S02')), 'ok', 'with a Groom');
select is((select status_before::text from public.tasks where id = pg_temp.j('s2-groom')), 'ready',
  'the Groom puts back what the Service does (Ready), not the Needs service the Service made');
select is(pg_temp.cancel(6, 's2'), 'ok', 'the Service job is cancelled');
select is(pg_temp.car('P36S02'), 'p36-yard/A1-4 needs_groom', 'an open Groom job leaves the car Needs groom');
select is(pg_temp.keep('s3', pg_temp.send(6, 'Service', 'P36S02', p_details => 'Oil')), 'ok', 'Service again');
select is(pg_temp.cancel(6, 's2-groom'), 'ok', 'now the Groom job is cancelled');
select is(pg_temp.car('P36S02'), 'p36-yard/A1-4 needs_service', 'an open Service job wins');
select is(pg_temp.claim(11, 's3'), 'ok', 'another mechanic takes it');
select is(pg_temp.finish(11, 's3', true), 'ok', 'finished with a flag');
select is(pg_temp.car('P36S02'), 'p36-yard/A1-4 needs_service', 'a flagged Service stays Needs service');

-- 5. Fill tank. -------------------------------------------------------------------------------------------------------
select is(pg_temp.send(3, 'Fill tank', 'P36F01'), '22023: Pick Half or Full.', 'Fill tank needs Half or Full');
select is(pg_temp.keep('f1', pg_temp.send(3, 'Fill tank', 'P36F01', p_fuel => 'half', p_place => 'ignored')), 'ok', 'a Fill tank job');
select is((select coalesce(move_to_place, 'no place') || ' ' || fuel from public.tasks where id = pg_temp.j('f1')), 'no place half',
  'fields its type doesn''t use are dropped');
select is(pg_temp.car('P36F01'), 'p36-yard/A1-5 ready', 'sending changes no status');
select is(pg_temp.claim(1, 'f1'), 'ok', 'taken');
select is(pg_temp.finish(1, 'f1', p_fuel => 'loads'), '22023: Pick Half or Full.', 'filled to Half or Full');
select is(pg_temp.finish(1, 'f1', p_fuel => 'full'), 'ok', 'filled to Full');
select is((select fuel from public.tasks where id = pg_temp.j('f1')), 'full', 'the job says what the tank was filled to');
select is(pg_temp.car('P36F01'), 'p36-yard/A1-5 ready', 'and the status is as it was');
select is(pg_temp.keep('f2', pg_temp.send(3, 'Fill tank', 'P36F01', p_fuel => 'half')), 'ok', 'another');
select is(pg_temp.claim(1, 'f2'), 'ok', 'taken');
select is(pg_temp.finish(1, 'f2'), 'ok', 'finished with no level picked');
select is((select fuel from public.tasks where id = pg_temp.j('f2')), 'half', 'keeps what was asked');
select is(pg_temp.claim(2, 'g1-fill'), 'ok', 'the Fill tank on a groomed car');
select is(pg_temp.finish(2, 'g1-fill'), 'ok', 'finished');

-- 6. Move car. --------------------------------------------------------------------------------------------------------
select is(pg_temp.send(3, 'Move car', 'ZZZ998', p_yard => 'p36-two'),
  '22023: Move car needs a car that is on the Cars list. ZZZ998 is not on it.', 'Move car needs a car on the list');
select is(pg_temp.send(3, 'Move car', null, p_yard => 'p36-two'), '22023: Pick a car on the Cars list.', 'and a car');
select is(pg_temp.send(3, 'Move car', 'P36M01'), '22023: Pick a yard or Another place.', 'and where it goes');
select is(pg_temp.send(3, 'Move car', 'P36M01', p_yard => 'nowhere'), '22023: Pick a yard or Another place.', 'a yard that is there');
select is(pg_temp.send(3, 'Move car', 'P36M01', p_place => repeat('x', 61)), '22023: A place can be up to 60 characters.',
  'a short place');
select is(pg_temp.send(3, 'Move car', 'P36M01', p_yard => 'p36-two', p_back => 'P36M01', p_back_yard => 'p36-yard'),
  '22023: Pick a different car to bring back.', 'the car to bring back is another car');
select is(pg_temp.send(3, 'Move car', 'P36M01', p_yard => 'p36-two', p_back => 'P36M02'),
  '22023: Pick a yard or Another place for the car to bring back.', 'it goes somewhere');
select is(pg_temp.send(3, 'Move car', 'P36M01', p_yard => 'p36-two', p_back => 'ZZZ997', p_back_yard => 'p36-yard'),
  '22023: Move car needs a car that is on the Cars list. ZZZ997 is not on it.', 'and is on the list');
-- Swap: P36M01 (yard A1-6) goes to the second yard, P36M02 (second yard B1-1) comes back.
select is(pg_temp.keep('m1', pg_temp.send(3, 'Move car', 'P36M01', p_yard => 'p36-two', p_back => 'P36M02',
  p_back_yard => 'p36-yard', p_fuel => 'full')), 'ok', 'a Move car job with a car to bring back');
select is((select coalesce(fuel, 'no fuel') || ' ' || (status_before is null)::text from public.tasks where id = pg_temp.j('m1')), 'no fuel true',
  'no fuel and no status to put back');
select is(pg_temp.car('P36M01') || ', ' || pg_temp.car('P36M02'), 'p36-yard/A1-6 ready, p36-two/B1-1 needs_groom',
  'sending moves nothing and changes no status');
select is(pg_temp.send(6, 'Move car', 'P36M02', p_yard => 'p36-yard'), '22023: P36M02 already has a Move car job waiting.',
  'the car to bring back is in a Move car job already');
select is(pg_temp.send(6, 'Move car', 'P36M03', p_yard => 'p36-yard', p_back => 'P36M01', p_back_place => 'Panel shop'),
  '22023: P36M01 already has a Move car job waiting.', 'and so is the first car');
select is(pg_temp.as_(3, $$select public.mark_picked_up('P36M02')$$), 'P0001: Only a sold car can be picked up.', 'not sold yet');
update public.cars set sold_at = now() where rego = 'P36M02';
select is(pg_temp.as_(3, $$select public.mark_picked_up('P36M02')$$), 'P0001: P36M02 still has a job waiting. Finish or remove it first.',
  'the car to bring back can''t be picked up while the job waits');
update public.cars set sold_at = null where rego = 'P36M02';
select is(pg_temp.as_(3, $$select public.remove_car('P36M01')$$), 'P0001: P36M01 still has a job waiting. Finish or remove it first.',
  'a car can''t be removed while a Move car job waits on it');
select is(pg_temp.claim(1, 'm1'), 'ok', 'a groomer takes the Move car job');
select is(pg_temp.as_(1, format('select public.finish_task(%L)', pg_temp.j('m1'))), 'P0001: Reload the app to finish this job.',
  'the old app can''t finish a Move car job');
select is(pg_temp.finish(1, 'm1'), '22023: Pick a bay in Second test yard for P36M01.', 'Finish needs the bay for the first car');
select is(pg_temp.finish(1, 'm1', p_slot => 'B1-1'), '22023: Pick a bay in Jobs test yard for P36M02.', 'and for the car to bring back');
select is(pg_temp.finish(1, 'm1', p_slot => 'B1-2', p_back_slot => 'A1-9'), 'P0001: Slot B1-2 is taken by Stock 36001.',
  'not a bay with a car in it');
select is(pg_temp.car('P36M01') || ', ' || pg_temp.car('P36M02'), 'p36-yard/A1-6 ready, p36-two/B1-1 needs_groom',
  'a refused Finish moves nothing');
select is(pg_temp.finish(1, 'm1', p_slot => 'B1-1', p_back_slot => 'A1-6'), 'ok', 'the two cars swap bays');
select is(pg_temp.car('P36M01') || ', ' || pg_temp.car('P36M02'), 'p36-two/B1-1 ready, p36-yard/A1-6 needs_groom', 'each is in its new bay');
select is(pg_temp.logged('P36M01') || ', ' || pg_temp.logged('P36M02'),
  'car_moved:Second test yard, row 1, bay 1, car_moved:Jobs test yard, row 1, bay 6', 'each move is logged with where it went');

select is(pg_temp.keep('m2', pg_temp.send(3, 'Move car', 'P36M01', p_place => E'  the panel\u202D shop ')), 'ok',
  'a Move car to another place (a text-direction control in it is taken out)');
select is(pg_temp.claim(1, 'm2'), 'ok', 'taken');
select is(pg_temp.finish(1, 'm2', p_slot => 'B1-5'), 'ok', 'finished (no bay needed; one sent is ignored)');
select is(pg_temp.car('P36M01'), 'away:the panel shop ready', 'the car left the yard map and is away');
select is(pg_temp.logged('P36M01'), 'car_moved:Second test yard, row 1, bay 1 | car_moved:the panel shop', 'logged with the place');
select is(pg_temp.as_(3, $$select public.save_car('P36M01', 'Test car', 'Red', 'p36-yard', 'A1-10')$$), 'ok', 'it is parked again');
select is(pg_temp.car('P36M01'), 'p36-yard/A1-10 ready', 'and is no longer away');

select is(pg_temp.keep('m3', pg_temp.send(3, 'Move car', 'P36M03', p_yard => 'p36-two')), 'ok', 'a Move car job');
select is(pg_temp.claim(8, 'm3'), 'ok', 'the admin takes it');
select is(pg_temp.finish(8, 'm3', true), 'ok', 'and flags it');
select is(pg_temp.car('P36M03'), 'p36-yard/A1-7 ready', 'a flagged Move car moves nothing');

-- Registering a stock car renames it as the car to bring back too.
select is(pg_temp.keep('m4', pg_temp.send(3, 'Move car', 'P36M03', p_yard => 'p36-two', p_back => '36001', p_back_place => 'Valet')),
  'ok', 'a stock car as the car to bring back');
select is(pg_temp.as_(3, $$select public.edit_car('36001', true, 'P36R01', '36001', 'Test car', 'Red', null, null, 'p36-two', 'B1-2')$$),
  'ok', 'the stock car gets its rego');
select is((select back_rego from public.tasks where id = pg_temp.j('m4')), 'P36R01', 'the job follows it');
select is(pg_temp.cancel(3, 'm4'), 'ok', 'cancelled');
select is(pg_temp.car('P36M03'), 'p36-yard/A1-7 ready', 'cancelling a Move car changes nothing');

-- 7. The mechanics' queue. -------------------------------------------------------------------------------------------
select is(pg_temp.keep('q1', pg_temp.send(3, 'Other', 'P36Q01', 'service')), 'ok', 'an Other for Any mechanic');
select is(pg_temp.keep('q2', pg_temp.send(3, 'Other', null)), 'ok', 'and an Other for the groomers');
select is(pg_temp.claim(4, 'q2'), 'P0001: That job is for the groomers.', 'a mechanic can''t take a groomers job');
select is(pg_temp.claim(1, 'q2'), 'ok', 'a groomer can');
select is(pg_temp.claim(8, 'q1'), 'ok', 'the admin works the mechanics'' queue too');
select is(pg_temp.as_(6, format('select public.release_task(%L, %L)', pg_temp.j('q1'), pg_temp.id(3))),
  'P0001: Pick a groomer or mechanic who''s on the board, or Any.', 'an Other can''t be put back for sales');
select is(pg_temp.as_(6, format('select public.release_task(%L, null)', pg_temp.j('q1'))), 'ok', 'it goes back to Any, for either team since Phase 38');
select is(pg_temp.as_(4, format('select public.release_task(%L, null)', pg_temp.j('q1'))), '42501: You are not allowed to do that.',
  'only managers put a job back');
select is(pg_temp.claim(4, 'q1'), 'ok', 'Kiz takes it');
select is(pg_temp.claim(11, 'q1'), 'P0001: Kiz''s already on it.', 'the second mechanic hears who has it');
select is(pg_temp.as_(n, $$select public.set_shift_status('on_break')$$), w, 'shift status: ' || l)
from (values (1, 'ok', 'a groomer'), (4, 'ok', 'a mechanic'), (8, 'ok', 'the admin'),
             (5, '42501: You are not allowed to do that.', 'not the Service department manager'),
             (3, '42501: You are not allowed to do that.', 'not sales'), (6, '42501: You are not allowed to do that.', 'not a branch manager'),
             (10, '42501: You are not allowed to do that.', 'not another department manager')) v (n, w, l);
select is(pg_temp.as_(4, $$select public.set_shift_status('off')$$), 'ok', 'a mechanic goes Off');
select is((select assigned_to from public.tasks where id = pg_temp.j('q1')), pg_temp.id(4), 'their job in progress stays theirs');
select is(pg_temp.as_(6, format('select public.release_task(%L, %L)', pg_temp.j('q1'), pg_temp.id(11))), 'ok',
  'a manager puts it back for another mechanic by name');
select is((select status || ' ' || team from public.tasks where id = pg_temp.j('q1') and assigned_to = pg_temp.id(11)),
  'queued service', 'it waits for Mo');
select is(pg_temp.as_(11, $$select public.set_shift_status('off')$$), 'ok', 'Mo goes Off');
select is((select coalesce(assigned_to::text, 'Any') || ' ' || team from public.tasks where id = pg_temp.j('q1')),
  'Any service', 'their waiting job goes to Any mechanic');
select is(pg_temp.as_(11, $$select public.set_shift_status('on_shift')$$), 'ok', 'Mo is back');
select is(pg_temp.claim(11, 'q1') || pg_temp.finish(11, 'q1'), 'okok', 'and takes it and finishes it');
select is(pg_temp.car('P36Q01'), 'p36-yard/A1-8 ready', 'an Other changes no status');
select is(pg_temp.finish(1, 'q2'), 'ok', 'the groomer finishes theirs');

-- 8. The old app's signatures. ----------------------------------------------------------------------------------------
select is(pg_temp.as_(3, $$select public.create_task('Groom car', 'Old app', 'P36Q01')$$) ~ '^[0-9a-f-]{36}$', true,
  'the old create_task still sends a Groom job');
select is(pg_temp.car('P36Q01'), 'p36-yard/A1-8 needs_groom', 'with the same effect on the car');
select is(pg_temp.as_(3, format('select public.create_task(%L)', t)), w, 'the old create_task refuses ' || t)
from (values ('Move to storage yard', 'P0001: Move jobs are now Move car. Reload the app.'),
             ('Airport pickup', 'P0001: Move jobs are now Move car. Reload the app.'),
             ('Customer pickup prep', 'P0001: Customer pickup prep is now a Groom job. Reload the app.')) v (t, w);
select is(pg_temp.as_(3, $$select public.create_task('Fill tank', 'Old app')$$), '22023: Pick Half or Full.',
  'and a new type it can''t fill in');
-- An old move job waiting from before the release: written as it was then (no trigger), it finishes the old way.
alter table public.tasks disable trigger tasks_no_old_job_types;
insert into public.tasks (id, type, rego, created_by, assigned_to, status) values
  ('36000000-0000-4000-8000-0000000000c2', 'Move to storage yard', 'P36M02', pg_temp.id(3), pg_temp.id(2), 'queued');
alter table public.tasks enable trigger tasks_no_old_job_types;
insert into job values ('old', '36000000-0000-4000-8000-0000000000c2');
select is(pg_temp.as_(2, format('select public.start_task(%L)', pg_temp.j('old'))), 'ok', 'an old move job still waiting starts');
select is(pg_temp.as_(2, format('select public.finish_task(%L, %L)', pg_temp.j('old'), 'Done the old way')), 'ok',
  'and finishes, from the old app');
select is(pg_temp.car('P36M02'), 'p36-yard/A1-6 needs_groom', 'and moves no car');

-- 9. Changing a queued job. -------------------------------------------------------------------------------------------
create function pg_temp.edit(n int, p_name text, p_rego text, p_team text default null, p_fuel text default null,
  p_details text default 'Changed', p_yard text default null, p_place text default null, p_back text default null,
  p_back_yard text default null, p_back_place text default null, p_for uuid default null) returns text language sql as $$
  select pg_temp.as_(n, format('select public.update_task(%L, %L, %L, null, null, null, %L, %L::uuid, null, '
    || '%L::public.staff_team, %L, %L, %L, %L, %L, %L)', pg_temp.j(p_name), p_details, p_rego,
    (select edited_at from public.tasks where id = pg_temp.j(p_name)), p_for, p_team, p_fuel, p_yard, p_place, p_back,
    p_back_yard, p_back_place));
$$;
select is(pg_temp.keep('e1', pg_temp.send(3, 'Groom car', 'P36G01')), 'ok', 'a Groom job to change');
select is(pg_temp.edit(3, 'e1', 'P36G02'), '22023: A Groom or Service job keeps its car. Cancel it and send a new one.',
  'its car can''t change');
select is(pg_temp.edit(3, 'e1', 'P36G01', 'service', 'half'), '22023: Groom jobs are for the groomers.',
  'it can''t go to the mechanics');
select is(pg_temp.edit(3, 'e1', 'P36G01', 'groomers', 'half'), 'ok', 'its fuel can change');
select is((select team || ' ' || fuel from public.tasks where id = pg_temp.j('e1')), 'groomers half', 'saved');
select is(pg_temp.edit(9, 'e1', 'P36G01'), '42501: You are not allowed to do that.', 'not by another sales person');
select is(pg_temp.as_(3, format('select public.update_task(%L, %L, %L, null, null, null, %L, null, null)', pg_temp.j('e1'),
  'Old app edit', 'P36G01', (select edited_at from public.tasks where id = pg_temp.j('e1')))), 'ok', 'the old 9-argument update');
select is((select details || ' ' || team || ' ' || fuel from public.tasks where id = pg_temp.j('e1')), 'Old app edit groomers half',
  'keeps the new fields');
select is(pg_temp.keep('e2', pg_temp.send(3, 'Move car', 'P36M03', p_yard => 'p36-two')), 'ok', 'a Move car job to change');
select is(pg_temp.edit(3, 'e2', 'ZZZ996', p_yard => 'p36-two'),
  '22023: Move car needs a car that is on the Cars list. ZZZ996 is not on it.', 'to a car that isn''t listed: refused');
select is(pg_temp.edit(3, 'e2', 'P36M01', p_place => 'Valet', p_back => 'P36M03', p_back_yard => 'p36-yard'), 'ok',
  'to another car, another place and a car to bring back');
select is((select rego || ' ' || move_to_place || ' ' || back_rego || ' ' || back_to_yard from public.tasks where id = pg_temp.j('e2')),
  'P36M01 Valet P36M03 p36-yard', 'saved');
select is(pg_temp.cancel(9, 'e2'), '42501: You are not allowed to do that.', 'another sales person can''t cancel it');
select is(pg_temp.cancel(3, 'e2'), 'ok', 'the sender can');
select is(pg_temp.cancel(3, 'e2'), 'P0001: This task is already over.', 'only once');
select is(pg_temp.keep('e3', pg_temp.send(3, 'Service', 'P36E01', p_details => 'Wipers')), 'ok', 'a Service job to change');
select is(pg_temp.edit(3, 'e3', 'P36E01', p_details => ' '), '22023: Say what needs doing in Job details.',
  'its Job details can''t be emptied');
select is(pg_temp.edit(3, 'e3', 'P36E01', p_details => 'Wipers and bulbs', p_for => pg_temp.id(1)),
  'P0001: Pick a mechanic who''s on the board, or Any mechanic.', 'nor given to a groomer');
select is(pg_temp.edit(3, 'e3', 'P36E01', p_details => 'Wipers and bulbs', p_for => pg_temp.id(11)), 'ok',
  'it can be given to a named mechanic');
select is((select details || ' ' || team from public.tasks where id = pg_temp.j('e3') and assigned_to = pg_temp.id(11)),
  'Wipers and bulbs service', 'saved');
select is(pg_temp.as_(6, format('select public.set_staff_active(%L, false)', pg_temp.id(11))), 'ok', 'Mo is turned off');
select is((select coalesce(assigned_to::text, 'Any') || ' ' || team from public.tasks where id = pg_temp.j('e3')),
  'Any service', 'their waiting job goes to Any mechanic');
select is(pg_temp.as_(6, format('select public.set_staff_active(%L, true)', pg_temp.id(11))), 'ok', 'Mo is turned back on');
select is(pg_temp.cancel(3, 'e3'), 'ok', 'cancelled');

-- 10. Nobody sets a status by hand. -----------------------------------------------------------------------------------
select is(pg_temp.as_(n, format('select public.set_car_status(%L, %L)', 'P36G01', s)), '22023: Send a job instead.',
  'nobody sets ' || s || ' by hand (staff ' || n || ')')
from generate_series(1, 11) n, unnest(array['needs_groom', 'ready', 'needs_service']) s;

-- 11. The order jobs are cancelled in doesn't change the result (review M1). -----------------------------------------
-- Every car here starts Ready. Sal sends, Manny cancels, Gus does the Groom jobs and Kiz the Service jobs.
insert into public.cars (rego, make, colour, status)
select 'P36C' || lpad(n::text, 2, '0'), 'Test car', 'Red', 'ready' from generate_series(1, 13) n;
create function pg_temp.st(p_rego text) returns text language sql as $$
  select status::text from public.cars where rego = p_rego;
$$;
create function pg_temp.g(p_name text, p_rego text) returns text language sql as $$
  select pg_temp.keep(p_name, pg_temp.send(3, 'Groom car', p_rego));
$$;
create function pg_temp.s(p_name text, p_rego text) returns text language sql as $$
  select pg_temp.keep(p_name, pg_temp.send(3, 'Service', p_rego, p_details => 'Brakes'));
$$;
create function pg_temp.puts_back(p_rego text) returns text language sql as $$
  select string_agg(type::text || ':' || coalesce(status_before::text, 'none'), ',' order by type) from public.tasks
  where rego = p_rego and status in ('queued', 'in_progress');
$$;

select is(pg_temp.g('c1g', 'P36C01') || pg_temp.s('c1s', 'P36C01'), 'okok', 'M1: Groom, then Service');
select is(pg_temp.puts_back('P36C01'), 'Groom car:ready,Service:ready', 'both jobs put back Ready');
select is(pg_temp.cancel(6, 'c1g'), 'ok', 'the Groom is cancelled first');
select is(pg_temp.st('P36C01'), 'needs_service', 'the open Service job wins');
select is(pg_temp.cancel(6, 'c1s'), 'ok', 'then the Service');
select is(pg_temp.st('P36C01'), 'ready', 'Groom then Service, cancelled in that order: Ready again');

select is(pg_temp.g('c2g', 'P36C02') || pg_temp.s('c2s', 'P36C02'), 'okok', 'Groom, then Service');
select is(pg_temp.cancel(6, 'c2s'), 'ok', 'the Service is cancelled first');
select is(pg_temp.st('P36C02'), 'needs_groom', 'the open Groom job leaves it Needs groom');
select is(pg_temp.cancel(6, 'c2g'), 'ok', 'then the Groom');
select is(pg_temp.st('P36C02'), 'ready', 'cancelled the other way round: Ready again');

select is(pg_temp.s('c3s', 'P36C03') || pg_temp.g('c3g', 'P36C03'), 'okok', 'Service, then Groom');
select is(pg_temp.puts_back('P36C03'), 'Groom car:ready,Service:ready', 'the Groom puts back what the Service does');
select is(pg_temp.cancel(6, 'c3s'), 'ok', 'the Service is cancelled first');
select is(pg_temp.st('P36C03'), 'needs_groom', 'Needs groom while the Groom is open');
select is(pg_temp.cancel(6, 'c3g'), 'ok', 'then the Groom');
select is(pg_temp.st('P36C03'), 'ready', 'Service then Groom, cancelled in that order: Ready again');

select is(pg_temp.s('c4s', 'P36C04') || pg_temp.g('c4g', 'P36C04'), 'okok', 'Service, then Groom');
select is(pg_temp.cancel(6, 'c4g'), 'ok', 'the Groom is cancelled first');
select is(pg_temp.st('P36C04'), 'needs_service', 'Needs service while the Service is open');
select is(pg_temp.cancel(6, 'c4s'), 'ok', 'then the Service');
select is(pg_temp.st('P36C04'), 'ready', 'cancelled the other way round: Ready again');

select is(pg_temp.g('c5g', 'P36C05') || pg_temp.s('c5s', 'P36C05'), 'okok', 'Groom, then Service');
select is(pg_temp.claim(1, 'c5g') || pg_temp.finish(1, 'c5g'), 'okok', 'the Groom is done');
select is(pg_temp.st('P36C05'), 'needs_service', 'Needs service while the Service is open');
select is(pg_temp.puts_back('P36C05'), 'Service:ready', 'the car was groomed, so the Service now puts back Ready');
select is(pg_temp.cancel(6, 'c5s'), 'ok', 'the Service is cancelled');
select is(pg_temp.st('P36C05'), 'ready', 'Groom finished, Service cancelled: Ready');

select is(pg_temp.s('c6s', 'P36C06'), 'ok', 'a Service job');
select is(pg_temp.claim(4, 'c6s') || pg_temp.finish(4, 'c6s'), 'okok', 'done');
select is(pg_temp.st('P36C06'), 'ready', 'the car is Ready again, as before it (Phase 38)');
select is(pg_temp.g('c6g', 'P36C06') || pg_temp.cancel(6, 'c6g'), 'okok', 'a later Groom job is sent and cancelled');
select is(pg_temp.st('P36C06'), 'ready', 'it stays Ready');

select is(pg_temp.s('c7s', 'P36C07') || pg_temp.g('c7g', 'P36C07'), 'okok', 'Service, then Groom');
select is(pg_temp.claim(4, 'c7s') || pg_temp.finish(4, 'c7s'), 'okok', 'the Service is done');
select is(pg_temp.st('P36C07'), 'needs_groom', 'the car Needs groom');
select is(pg_temp.cancel(6, 'c7g'), 'ok', 'the Groom is cancelled');
select is(pg_temp.st('P36C07'), 'ready', 'Service finished, Groom cancelled: Ready, as before both (Phase 38)');

select is(pg_temp.g('c8g', 'P36C08') || pg_temp.s('c8s', 'P36C08'), 'okok', 'three jobs: Groom, then Service');
select is(pg_temp.claim(1, 'c8g') || pg_temp.finish(1, 'c8g'), 'okok', 'the Groom is done');
select is(pg_temp.g('c8g2', 'P36C08'), 'ok', 'a second Groom while the Service is open');
select is(pg_temp.puts_back('P36C08'), 'Groom car:ready,Service:ready', 'it puts back what the Service does');
select is(pg_temp.cancel(6, 'c8s'), 'ok', 'the Service is cancelled');
select is(pg_temp.st('P36C08'), 'needs_groom', 'Needs groom while the second Groom is open');
select is(pg_temp.cancel(6, 'c8g2'), 'ok', 'the second Groom is cancelled');
select is(pg_temp.st('P36C08'), 'ready', 'Ready, as after the first Groom');

select is(pg_temp.s('c9s', 'P36C09') || pg_temp.g('c9g', 'P36C09'), 'okok', 'Service, then Groom');
select is(pg_temp.claim(1, 'c9g') || pg_temp.finish(1, 'c9g', true), 'okok', 'the Groom is finished with a flag');
select is(pg_temp.st('P36C09'), 'needs_service', 'which changes nothing');
select is(pg_temp.cancel(6, 'c9s'), 'ok', 'the Service is cancelled');
select is(pg_temp.st('P36C09'), 'needs_groom', 'the flagged Groom left it needing a groom, as it does on its own');

select is(pg_temp.g('c10g', 'P36C10') || pg_temp.s('c10s', 'P36C10'), 'okok', 'Groom, then Service');
select is(pg_temp.claim(4, 'c10s') || pg_temp.finish(4, 'c10s', true), 'okok', 'the Service is finished with a flag');
select is(pg_temp.cancel(6, 'c10g'), 'ok', 'the Groom is cancelled');
select is(pg_temp.st('P36C10'), 'needs_service', 'a flagged Service leaves the car Needs service, as it does on its own');

-- Review L-A: a Groom job sent before this release has no status to put back. Written as the old app left it: the car
-- Needs groom, the job with no status_before.
create function pg_temp.old_groom(p_name text, p_rego text) returns text language plpgsql as $$
begin
  update public.cars set status = 'needs_groom' where rego = p_rego;
  insert into job values (p_name, gen_random_uuid()::text);
  insert into public.tasks (id, type, rego, created_by, status) values (pg_temp.j(p_name), 'Groom car', p_rego, pg_temp.id(3), 'queued');
  return 'ok';
end $$;
select is(pg_temp.old_groom('c11g', 'P36C11') || pg_temp.s('c11s', 'P36C11'), 'okok', 'L-A: an old Groom job, then a Service');
select is(pg_temp.puts_back('P36C11'), 'Groom car:none,Service:needs_groom', 'the Service takes the car''s status, not the old job''s none');
select is(pg_temp.claim(1, 'c11g') || pg_temp.finish(1, 'c11g'), 'okok', 'the old Groom is done');
select is(pg_temp.puts_back('P36C11'), 'Service:ready', 'the Service now puts back Ready');
select is(pg_temp.cancel(6, 'c11s'), 'ok', 'the Service is cancelled');
select is(pg_temp.st('P36C11'), 'ready', 'old Groom done, Service cancelled: Ready');

select is(pg_temp.old_groom('c12g', 'P36C12') || pg_temp.s('c12s', 'P36C12'), 'okok', 'an old Groom job, then a Service');
select is(pg_temp.claim(4, 'c12s') || pg_temp.finish(4, 'c12s'), 'okok', 'the Service is done first');
select is(pg_temp.puts_back('P36C12'), 'Groom car:needs_groom', 'the old Groom now has a status to put back');
select is(pg_temp.st('P36C12'), 'needs_groom', 'the car Needs groom');
select is(pg_temp.cancel(6, 'c12g'), 'ok', 'the old Groom is cancelled');
select is(pg_temp.st('P36C12'), 'needs_groom', 'Service done, old Groom cancelled: Needs groom');

select is(pg_temp.old_groom('c13g', 'P36C13') || pg_temp.s('c13s', 'P36C13'), 'okok', 'an old Groom job, then a Service');
select is(pg_temp.claim(1, 'c13g') || pg_temp.finish(1, 'c13g', true), 'okok', 'the old Groom is finished with a flag');
select is(pg_temp.puts_back('P36C13'), 'Service:needs_groom', 'the Service keeps what it had');
select is(pg_temp.cancel(6, 'c13s'), 'ok', 'the Service is cancelled');
select is(pg_temp.st('P36C13'), 'needs_groom', 'a flagged old Groom left the car needing a groom');

-- 12. No car with an open job is removed (review M2). ----------------------------------------------------------------
insert into public.cars (rego, make, colour, status) values ('P36D01', 'Test car', 'Red', 'ready');
select is(pg_temp.g('d1', 'P36D01'), 'ok', 'M2: a Groom job waits on a car');
select is(pg_temp.as_(3, $$select public.remove_car('P36D01')$$),
  'P0001: P36D01 still has a job waiting. Finish or remove it first.', 'the car can''t be removed');
select is(pg_temp.cancel(3, 'd1'), 'ok', 'the job is cancelled');
select is(pg_temp.keep('d2', pg_temp.send(3, 'Fill tank', 'P36D01', p_fuel => 'full')) || pg_temp.claim(1, 'd2'), 'okok',
  'a Fill tank job is in progress');
select is(pg_temp.as_(3, $$select public.remove_car('P36D01')$$),
  'P0001: P36D01 still has a job waiting. Finish or remove it first.', 'nor while a job is in progress');
select is(pg_temp.finish(1, 'd2'), 'ok', 'it is finished');
alter table public.tasks disable trigger tasks_no_old_job_types;
insert into public.tasks (id, type, rego, created_by, status) values
  ('36000000-0000-4000-8000-0000000000d3', 'Airport pickup', 'P36D01', pg_temp.id(3), 'queued');
alter table public.tasks enable trigger tasks_no_old_job_types;
select is(pg_temp.as_(3, $$select public.remove_car('P36D01')$$),
  'P0001: P36D01 still has a job waiting. Finish or remove it first.', 'an old-type job waiting counts too');
update public.tasks set status = 'cancelled' where id = '36000000-0000-4000-8000-0000000000d3';
select is(pg_temp.as_(3, $$select public.remove_car('P36D01')$$), 'ok', 'with no job waiting, the car is removed');
select is(pg_temp.car('P36D01'), 'gone', 'gone');

-- 13. Registering a stock car can't leave two open jobs of one kind under one rego (review L4). ------------------------
insert into public.cars (rego, registered, stock_no, make, colour, status) values ('36002', false, '36002', 'Test car', 'Red', 'ready');
select is(pg_temp.g('r1', 'P36R02'), 'ok', 'L4: a Groom job for a rego that isn''t on the Cars list');
select is(pg_temp.g('r2', '36002'), 'ok', 'and one for a stock car');
select is(pg_temp.as_(3, $$select public.edit_car('36002', true, 'P36R02', '36002', 'Test car', 'Red')$$),
  '22023: P36R02 already has a Groom job waiting.', 'giving the stock car that rego is refused');
select is(pg_temp.car('36002') || ' ' || pg_temp.car('P36R02'), 'unparked needs_groom gone', 'and changes nothing');
select is(pg_temp.cancel(3, 'r2'), 'ok', 'the stock car''s Groom job is cancelled');
select is(pg_temp.keep('r3', pg_temp.send(3, 'Fill tank', '36002', p_fuel => 'half')), 'ok', 'a job of another kind');
select is(pg_temp.as_(3, $$select public.edit_car('36002', true, 'P36R02', '36002', 'Test car', 'Red')$$), 'ok',
  'and now the stock car gets the rego');
select is((select string_agg(type::text, ',' order by type) from public.tasks where rego = 'P36R02' and status = 'queued'),
  'Groom car,Fill tank', 'both jobs are under it');

select * from finish();
rollback;
