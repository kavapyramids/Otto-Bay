-- Phase 28: every staff role may add, move, re-status and remove cars, exactly as a groomer can
-- (20261217000000_everyone_moves_cars.sql). pgTAP, run against the local stack only (never live), all inside one
-- transaction that is rolled back. Run with `supabase test db`.
begin;
create extension if not exists pgtap with schema extensions;
set search_path to extensions, public;
select no_plan();

-- Runs p_sql with the given JWT claims, through the authenticated role like the API does. Returns 'ok', or
-- 'SQLSTATE: message' when it is refused. (As alert_settings.test.sql.)
create function pg_temp.try_claims(p_claims jsonb, p_sql text) returns text language plpgsql as $$
begin
  perform set_config('request.jwt.claims', p_claims::text, true);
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

create function pg_temp.try_as(p_who uuid, p_sql text) returns text language sql as $$
  select pg_temp.try_claims(jsonb_build_object('sub', p_who, 'role', 'authenticated'), p_sql);
$$;

-- An ended session: a session_id that Auth doesn't have.
create function pg_temp.try_ended(p_who uuid, p_sql text) returns text language sql as $$
  select pg_temp.try_claims(jsonb_build_object('sub', p_who, 'role', 'authenticated',
    'session_id', 'cccccccc-2817-4000-8000-0000000000ee'), p_sql);
$$;

-- How many rows p_sql returns to p_who, read through row-level security as the API does.
create function pg_temp.count_as(p_who uuid, p_sql text) returns int language plpgsql as $$
declare
  n int;
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_who, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  execute 'select count(*)::int from (' || p_sql || ') q' into n;
  execute 'reset role';
  return n;
end $$;

create function pg_temp.where_is(p_rego text) returns text language sql as $$
  select coalesce((select coalesce(yard_id || '/' || slot, 'unparked') || ' ' || status from public.cars where rego = p_rego), 'gone');
$$;

insert into auth.users (id, email, created_at) values
  ('28170000-0000-4000-8000-000000000001', 'emcgroomer@groomersbay.test', now()),
  ('28170000-0000-4000-8000-000000000002', 'emcsales@groomersbay.test', now()),
  ('28170000-0000-4000-8000-000000000003', 'emcmanager@groomersbay.test', now()),
  ('28170000-0000-4000-8000-000000000004', 'emcgm@groomersbay.test', now()),
  ('28170000-0000-4000-8000-000000000005', 'emcadmin@groomersbay.test', now());
insert into public.staff (id, login, name, role, rank) values
  ('28170000-0000-4000-8000-000000000001', 'emcgroomer', 'Gus', 'groomer', 0),
  ('28170000-0000-4000-8000-000000000002', 'emcsales', 'Sal', 'sales', 1),
  ('28170000-0000-4000-8000-000000000003', 'emcmanager', 'Manny', 'manager', 2),
  ('28170000-0000-4000-8000-000000000004', 'emcgm', 'Gemma', 'gm', 3),
  ('28170000-0000-4000-8000-000000000005', 'emcadmin', 'Karlos', 'admin', 4);

-- A yard of its own: one row of ten bays.
insert into public.yards (id, name, sort) values ('emc-yard', 'Car test yard', 98);
insert into public.sections (id, yard_id, name, prefix, row_count, bays_per_row, facing, x, y) values
  ('28170000-0000-4000-8000-0000000000a1', 'emc-yard', 'Test rows', 'A', 1, 10, 'gate', 0, 0);
insert into public.slots (yard_id, code, x, y, vertical, section_id)
select 'emc-yard', 'A1-' || n, (n - 1) * 40, 0, true, '28170000-0000-4000-8000-0000000000a1' from generate_series(1, 10) n;

create temp table who (n int, id uuid, label text);
insert into who values
  (1, '28170000-0000-4000-8000-000000000001', 'a groomer'),
  (2, '28170000-0000-4000-8000-000000000002', 'sales'),
  (3, '28170000-0000-4000-8000-000000000003', 'a branch manager'),
  (4, '28170000-0000-4000-8000-000000000004', 'a general manager'),
  (5, '28170000-0000-4000-8000-000000000005', 'the admin');

-- 1. The functions: same signatures, definer, empty search path, signed-in only. -----------------------------------
select function_privs_are('public', 'save_car', array['text', 'text', 'text', 'text', 'text', 'boolean', 'text', 'text'],
  'authenticated', array['EXECUTE'], 'signed-in staff can run save_car');
select function_privs_are('public', 'save_car', array['text', 'text', 'text', 'text', 'text', 'boolean', 'text', 'text'],
  'anon', array[]::text[], 'signed-out visitors cannot run save_car');
select function_privs_are('public', 'remove_car', array['text', 'text'], 'authenticated', array['EXECUTE'],
  'signed-in staff can run remove_car');
select function_privs_are('public', 'remove_car', array['text', 'text'], 'anon', array[]::text[],
  'signed-out visitors cannot run remove_car');
select function_privs_are('public', 'set_car_status', array['text', 'car_status'], 'authenticated', array['EXECUTE'],
  'signed-in staff can run set_car_status');
select function_privs_are('public', 'set_car_status', array['text', 'car_status'], 'anon', array[]::text[],
  'signed-out visitors cannot run set_car_status');
select ok((select bool_and(prosecdef and proconfig = array['search_path=""']) from pg_proc
           where oid in ('public.save_car(text, text, text, text, text, boolean, text, text)'::regprocedure,
                         'public.remove_car(text, text)'::regprocedure,
                         'public.set_car_status(text, public.car_status)'::regprocedure)),
  'all three run as their owner with an empty search_path');

-- 2. Every role adds a car into a bay, moves it, sets its status and removes it. ---------------------------------------
select is(pg_temp.try_as(w.id, format($$select public.save_car(%L, 'Test car', 'Blue', 'emc-yard', %L, true, null, 'ute')$$,
            'EMC00' || w.n, 'A1-' || w.n)),
  'ok', w.label || ' adds a car into a bay') from who w order by w.n;
select is(pg_temp.where_is('EMC00' || w.n), 'emc-yard/A1-' || w.n || ' needs_groom', w.label || '''s new car is in its bay')
from who w order by w.n;
select is(pg_temp.try_as(w.id, format($$select public.save_car(%L, 'Test car', 'Blue', 'emc-yard', %L, false, 'Moved along')$$,
            'EMC00' || w.n, 'A1-' || (w.n + 5))),
  'ok', w.label || ' moves a car to another bay') from who w order by w.n;
select is(pg_temp.where_is('EMC00' || w.n), 'emc-yard/A1-' || (w.n + 5) || ' needs_groom', w.label || '''s car moved')
from who w order by w.n;
select is((select body_type from public.cars where rego = 'EMC00' || w.n), 'ute', w.label || '''s move kept the body type')
from who w order by w.n;
-- Phase 36 (20261223000100_jobs.sql): nobody sets Needs groom or Ready by hand; a job changes the status.
select is(pg_temp.try_as(w.id, format($$select public.set_car_status(%L, 'ready')$$, 'EMC00' || w.n)),
  '22023: Send a job instead.', w.label || ' can''t mark a car Ready') from who w order by w.n;
-- Since 20261222000100_cars.sql On hold is the Unavailable flag (cars.test.sql); the status goes back to Needs groom.
select is(pg_temp.try_as(w.id, format($$select public.set_car_status(%L, 'needs_groom')$$, 'EMC00' || w.n)),
  '22023: Send a job instead.', w.label || ' can''t mark a car Needs groom') from who w order by w.n;
select is(pg_temp.where_is('EMC00' || w.n), 'emc-yard/A1-' || (w.n + 5) || ' needs_groom', w.label || '''s status is saved')
from who w order by w.n;
select is(pg_temp.try_as(w.id, format($$select public.save_car(%L, 'Test car', 'Blue')$$, 'EMC00' || w.n)),
  'ok', w.label || ' takes a car out of its bay') from who w order by w.n;
select is(pg_temp.where_is('EMC00' || w.n), 'unparked needs_groom', w.label || '''s car is unparked, status kept')
from who w order by w.n;

-- Logged under the person who did it, as before.
-- Phase 33: the move into another bay is 'car_moved'; the add and taking it out of its bay stay 'car_saved'.
select is((select count(*)::int from public.task_log where staff_id = w.id and rego = 'EMC00' || w.n and action = 'car_saved'),
  2, w.label || '''s add and unparking are logged as saves') from who w order by w.n;
select is((select string_agg(note, ',') from public.task_log where staff_id = w.id and rego = 'EMC00' || w.n and action = 'car_moved'),
  'Car test yard, row 1, bay ' || (w.n + 5), w.label || '''s move is one car_moved row, with where it went') from who w order by w.n;
select is((select count(*)::int from public.task_log where staff_id = w.id and rego = 'EMC00' || w.n and action = 'car_status'),
  0, w.label || '''s refused status changes log nothing') from who w order by w.n;
-- Since 20261219000000_one_notes.sql a move's note is a Notes entry (car_notes), not text on the log row.
select is((select body from public.car_notes where created_by = w.id and rego = 'EMC00' || w.n),
  'Moved along', w.label || '''s move note is in the car''s Notes') from who w order by w.n;
-- Tapping the status a car already has still adds nothing.
select is(pg_temp.try_as('28170000-0000-4000-8000-000000000002', $$select public.set_car_status('EMC002', 'needs_groom')$$),
  '22023: Send a job instead.', 'setting the same status again is refused too');
select is((select count(*)::int from public.task_log where rego = 'EMC002' and action = 'car_status'), 0,
  'and logs nothing');

select is(pg_temp.try_as(w.id, format($$select public.remove_car(%L, 'Gone to auction')$$, 'EMC00' || w.n)),
  'ok', w.label || ' removes a car') from who w order by w.n;
select is(pg_temp.where_is('EMC00' || w.n), 'gone', w.label || '''s car is gone') from who w order by w.n;
select is((select count(*)::int from public.task_log where staff_id = w.id and rego = 'EMC00' || w.n and action = 'car_removed'),
  1, w.label || '''s removal is logged') from who w order by w.n;
select is((select body from public.car_notes where created_by = w.id and rego = 'EMC00' || w.n and body = 'Gone to auction'),
  'Gone to auction', w.label || '''s removal note is in the removed car''s Notes') from who w order by w.n;

-- The admin's car rows stay hidden (4 each since Phase 36: the refused Ready and Needs groom log nothing) from everyone but an admin, as every admin row is (20261215000000).
select is(pg_temp.count_as('28170000-0000-4000-8000-000000000002', $$select 1 from public.task_log where rego = 'EMC005'$$), 0,
  'sales can''t read the admin''s car rows');
select is(pg_temp.count_as('28170000-0000-4000-8000-000000000005', $$select 1 from public.task_log where rego = 'EMC005'$$), 4,
  'the admin reads them');
select is(pg_temp.count_as('28170000-0000-4000-8000-000000000005', $$select 1 from public.task_log where rego = 'EMC002'$$), 4,
  'everyone''s car rows are readable to the admin');

-- 3. The bay and rego refusals are as they were. -------------------------------------------------------------------------
insert into public.cars (rego, make, colour, yard_id, slot) values ('EMC099', 'Toyota', 'Red', 'emc-yard', 'A1-1');
select is(pg_temp.try_as(w.id, $$select public.save_car('EMC098', 'Test car', 'Blue', 'emc-yard', 'A1-1', true)$$),
  'P0001: Slot A1-1 is taken by EMC099.', w.label || ' can''t park in a taken bay') from who w order by w.n;
select is(pg_temp.try_as(w.id, $$select public.save_car('EMC098', 'Test car', 'Blue', 'emc-yard', 'Z9-9', true)$$),
  'P0001: No slot Z9-9 in yard emc-yard.', w.label || ' can''t park in a bay that isn''t there') from who w order by w.n;
select is(pg_temp.try_as(w.id, $$select public.save_car('EMC098', 'Test car', 'Blue', 'emc-yard', null, true)$$),
  'P0001: A parked car needs both a yard and a slot.', w.label || ' needs both a yard and a bay') from who w order by w.n;
select is(pg_temp.try_as(w.id, $$select public.save_car(' emc099 ', 'Test car', 'Blue', null, null, true)$$),
  'P0001: Rego already exists', w.label || ' can''t add a rego that exists') from who w order by w.n;
select is(pg_temp.try_as(w.id, $$select public.remove_car('EMC097')$$),
  'P0001: Unknown car: EMC097', w.label || ' can''t remove a car that isn''t there') from who w order by w.n;
select is(pg_temp.try_as(w.id, $$select public.set_car_status('EMC097', 'ready')$$),
  '22023: Send a job instead.', w.label || ' can''t set the status of a car that isn''t there') from who w order by w.n;
select is(pg_temp.where_is('EMC099'), 'emc-yard/A1-1 needs_groom', 'the refusals changed nothing');
select is(pg_temp.where_is('EMC098'), 'gone', 'and added nothing');

-- 4. Still never a signed-out caller, an ended session or a turned-off login. ------------------------------------------
select is(pg_temp.try_as('28170000-0000-4000-8000-0000000000ff', $$select public.save_car('EMC096', 'Test car', 'Blue')$$),
  '42501: You are not signed in as a staff member.', 'a caller with no staff row can''t add a car');
select is(pg_temp.try_as('28170000-0000-4000-8000-0000000000ff', $$select public.set_car_status('EMC099', 'sold')$$),
  '42501: You are not signed in as a staff member.', 'a caller with no staff row can''t set a status');
select is(pg_temp.try_as('28170000-0000-4000-8000-0000000000ff', $$select public.remove_car('EMC099')$$),
  '42501: You are not signed in as a staff member.', 'a caller with no staff row can''t remove a car');
select is(pg_temp.try_ended(w.id, $$select public.save_car('EMC096', 'Test car', 'Blue')$$),
  '42501: You are not signed in as a staff member.', w.label || ' with an ended session can''t add a car') from who w order by w.n;
select is(pg_temp.try_ended(w.id, $$select public.set_car_status('EMC099', 'ready')$$),
  '42501: You are not signed in as a staff member.', w.label || ' with an ended session can''t set a status') from who w order by w.n;
select is(pg_temp.try_ended(w.id, $$select public.remove_car('EMC099')$$),
  '42501: You are not signed in as a staff member.', w.label || ' with an ended session can''t remove a car') from who w order by w.n;
update public.staff set active = false where id in (select id from who where n between 1 and 4);
select is(pg_temp.try_as(w.id, $$select public.save_car('EMC096', 'Test car', 'Blue')$$),
  '42501: This login is turned off. Ask Tracy or RJ.', w.label || ', turned off, can''t add a car') from who w where w.n <= 4 order by w.n;
select is(pg_temp.try_as(w.id, $$select public.set_car_status('EMC099', 'sold')$$),
  '42501: This login is turned off. Ask Tracy or RJ.', w.label || ', turned off, can''t set a status') from who w where w.n <= 4 order by w.n;
select is(pg_temp.try_as(w.id, $$select public.remove_car('EMC099')$$),
  '42501: This login is turned off. Ask Tracy or RJ.', w.label || ', turned off, can''t remove a car') from who w where w.n <= 4 order by w.n;
update public.staff set active = true where id in (select id from who);
select is(pg_temp.where_is('EMC099'), 'emc-yard/A1-1 needs_groom', 'none of those changed the car');
select is(pg_temp.where_is('EMC096'), 'gone', 'or added one');

-- 5. Removing a car while a groomer is working on it: refused since Phase 36 (keep_job_cars in
-- 20261223000100_jobs.sql). Once the job is over the car goes, and its job and history stay. --------------------------
insert into public.cars (rego, make, colour) values ('EMC050', 'Toyota', 'White');
insert into public.tasks (id, type, rego, created_by, assigned_to, status, started_at) values
  ('28170000-0000-4000-8000-0000000000b1', 'Groom car', 'EMC050', '28170000-0000-4000-8000-000000000002',
   '28170000-0000-4000-8000-000000000001', 'in_progress', now());
insert into public.task_log (staff_id, action, task_id, rego) values
  ('28170000-0000-4000-8000-000000000001', 'claimed', '28170000-0000-4000-8000-0000000000b1', 'EMC050');
select is(pg_temp.try_as('28170000-0000-4000-8000-000000000002', $$select public.remove_car('EMC050')$$),
  'P0001: EMC050 still has a job waiting. Finish or remove it first.', 'sales can''t remove a car that is on a job in progress');
select is(pg_temp.where_is('EMC050'), 'unparked needs_groom', 'the car stays');
update public.tasks set status = 'done', finished_at = now() where id = '28170000-0000-4000-8000-0000000000b1';
select is(pg_temp.try_as('28170000-0000-4000-8000-000000000002', $$select public.remove_car('EMC050')$$), 'ok',
  'once the job is over, sales removes the car');
select is(pg_temp.where_is('EMC050'), 'gone', 'the car is gone');
select is((select status::text || ' ' || rego from public.tasks where id = '28170000-0000-4000-8000-0000000000b1'),
  'done EMC050', 'the job stays, with its rego');
select is((select count(*)::int from public.task_log where task_id = '28170000-0000-4000-8000-0000000000b1' and action = 'claimed'), 1,
  'and its history stays');

-- 6. Phase 33: what counts as a move (20261220000200_alert_grid.sql). -------------------------------------------------
create temp table mark as select coalesce(max(id), 0) as at from public.task_log;
create function pg_temp.logged() returns text language sql as $$
  select coalesce(string_agg(action::text || coalesce(':' || note, ''), ' | ' order by id), '') from public.task_log
  where id > (select at from mark) and rego like 'EMM%';
$$;
create function pg_temp.save(p_sql text) returns text language sql as $$
  select pg_temp.try_as('28170000-0000-4000-8000-000000000001', p_sql);
$$;
select is(pg_temp.save($$select public.save_car('EMM001', 'Test car', 'Blue', 'emc-yard', 'A1-2', true)$$), 'ok', 'a new car into a bay');
select is(pg_temp.save($$select public.save_car('EMM002', 'Test car', 'Blue', 'emc-yard', 'A1-3')$$), 'ok',
  'a car that did not exist, saved without "new"');
select is(pg_temp.logged(), 'car_saved | car_saved', 'a new car is never a move');
update mark set at = (select max(id) from public.task_log);
select is(pg_temp.save($$select public.save_car('EMM001', 'Test car', 'Red', 'emc-yard', 'A1-2')$$), 'ok', 'the same bay, a new colour');
select is(pg_temp.logged(), 'car_saved', 'a details edit in the same bay is a save');
update mark set at = (select max(id) from public.task_log);
select is(pg_temp.save($$select public.save_car('EMM001', 'Test car', 'Red', 'emc-yard', 'A1-4')$$), 'ok', 'into another bay');
select is(pg_temp.save($$select public.save_car('EMM001', 'Test car', 'Red')$$), 'ok', 'out of the yard');
select is(pg_temp.save($$select public.save_car('EMM001', 'Test car', 'Red')$$), 'ok', 'saved again while not in a yard');
select is(pg_temp.save($$select public.save_car('EMM001', 'Test car', 'Red', 'emc-yard', 'A1-2')$$), 'ok', 'from not in a yard into a bay');
select is(pg_temp.logged(), 'car_moved:Car test yard, row 1, bay 4 | car_saved | car_saved | car_moved:Car test yard, row 1, bay 2',
  'a move and parking an unparked car are moves; unparking and saving while unparked are saves');

-- The place words, as carPlace in src/lib/slots.ts.
update public.slots set name = 'Wash' where yard_id = 'emc-yard' and code = 'A1-9';
insert into public.slots (yard_id, code, x, y, vertical) values ('emc-yard', 'L-3', 0, 80, true), ('emc-yard', 'M2-7', 0, 120, true),
  ('emc-yard', 'R12-4', 0, 160, true);
select is(private.car_place('emc-yard', c), w, c || ' reads as ' || w)
from (values ('A1-9', 'Car test yard, Wash (A1-9)'), ('L-3', 'Car test yard, fence, bay 3'), ('M2-7', 'Car test yard, middle row 2, bay 7'),
             ('R12-4', 'Car test yard, row 12, bay 4'), ('A1-1', 'Car test yard, row 1, bay 1')) v (c, w);
update mark set at = (select max(id) from public.task_log);
select is(pg_temp.save($$select public.save_car('EMM001', 'Test car', 'Red', 'emc-yard', 'A1-9')$$), 'ok', 'into the named bay');
select is(pg_temp.logged(), 'car_moved:Car test yard, Wash (A1-9)', 'the note names the bay');
select ok(not has_function_privilege(r, 'private.car_place(text, text)', 'execute'), r || ' can''t run car_place')
from unnest(array['anon', 'authenticated', 'service_role']) r;

-- A move sends one push (private.push_alert); a save sends none.
select vault.create_secret('http://127.0.0.1:9/send-alerts', 'send_alerts_url')
where not exists (select 1 from vault.secrets where name = 'send_alerts_url');
select vault.create_secret('test-only-not-a-secret', 'send_alerts_secret')
where not exists (select 1 from vault.secrets where name = 'send_alerts_secret');
create temp table queued as select coalesce(max(id), 0) as at from net.http_request_queue;
select is(pg_temp.save($$select public.save_car('EMM001', 'Test car', 'Blue', 'emc-yard', 'A1-9')$$), 'ok', 'a save in the same bay');
select is((select count(*)::int from net.http_request_queue where id > (select at from queued)), 0, 'sends no push');
select is(pg_temp.save($$select public.save_car('EMM001', 'Test car', 'Blue', 'emc-yard', 'A1-8')$$), 'ok', 'a move');
select is((select convert_from(body, 'utf8')::jsonb from net.http_request_queue where id > (select at from queued)),
  jsonb_build_object('log_id', (select max(id) from public.task_log where rego = 'EMM001' and action = 'car_moved')),
  'sends one push, for the car_moved row');

select * from finish();
rollback;
