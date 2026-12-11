-- Phase 30: one place for notes on a car (20261219000000_one_notes.sql). The old change notes on task_log are carried
-- into car_notes (the admin's too), and a note sent to save_car or remove_car now lands there too, within add_car_note's
-- 30-a-day cap (20261219000100_car_note_cap_on_save.sql). pgTAP, run against the local stack
-- only (never live), all inside one transaction that is rolled back. Run with `supabase test db`.
-- The migration's copy already ran when this file runs, so step 3 is checked by running the same loop again over rows
-- made here: that is also the "run it again before a later drop" case, which must add each note once and only once.
begin;
create extension if not exists pgtap with schema extensions;
set search_path to extensions, public;
select no_plan();

-- As everyone_moves_cars.test.sql.
create function pg_temp.try_as(p_who uuid, p_sql text) returns text language plpgsql as $$
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_who, 'role', 'authenticated')::text, true);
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

-- The migration's step 3, word for word.
create function pg_temp.copy_old_notes() returns void language plpgsql as $$
declare
  r record;
begin
  for r in
    select l.rego, l.note, l.staff_id, l.at from public.task_log l
    where l.action in ('car_saved', 'car_removed') and l.note is not null
    order by l.at, l.id
  loop
    perform private.carry_note(r.rego, r.note, r.staff_id, r.at);
  end loop;
end $$;

-- A car's Notes as "body by name at", oldest first.
create function pg_temp.notes_of(p_rego text) returns text language sql as $$
  select coalesce(string_agg(n.body || ' by ' || s.name || ' at ' || to_char(n.created_at at time zone 'UTC', 'YYYY-MM-DD HH24:MI'),
                             ' | ' order by n.created_at, n.id), '')
  from public.car_notes n join public.staff s on s.id = n.created_by where n.rego = p_rego;
$$;

insert into auth.users (id, email, created_at) values
  ('30190000-0000-4000-8000-000000000001', 'onggroomer@groomersbay.test', now()),
  ('30190000-0000-4000-8000-000000000002', 'ongsales@groomersbay.test', now()),
  ('30190000-0000-4000-8000-000000000003', 'ongmanager@groomersbay.test', now()),
  ('30190000-0000-4000-8000-000000000004', 'onggm@groomersbay.test', now()),
  ('30190000-0000-4000-8000-000000000005', 'ongadmin@groomersbay.test', now());
insert into public.staff (id, login, name, role, rank) values
  ('30190000-0000-4000-8000-000000000001', 'onggroomer', 'Gus', 'groomer', 0),
  ('30190000-0000-4000-8000-000000000002', 'ongsales', 'Sal', 'sales', 1),
  ('30190000-0000-4000-8000-000000000003', 'ongmanager', 'Manny', 'manager', 2),
  ('30190000-0000-4000-8000-000000000004', 'onggm', 'Gemma', 'gm', 3),
  ('30190000-0000-4000-8000-000000000005', 'ongadmin', 'Karlos', 'admin', 4);
-- For the cap (section 4). Its login is not like 'ong%', so section 3's every-role loop doesn't include it.
insert into auth.users (id, email, created_at) values ('30190000-0000-4000-8000-000000000006', 'capper@groomersbay.test', now());
insert into public.staff (id, login, name, role, rank) values ('30190000-0000-4000-8000-000000000006', 'capper', 'Cappy', 'groomer', 0);
insert into public.cars (rego, make, colour) values ('ONG001', 'Test car', 'Blue'), ('ONG002', 'Test car', 'Red'),
  ('ONG003', 'Test car', 'White');

-- 1. The helper is private: nobody but its owner runs it. --------------------------------------------------------------
select function_privs_are('private', 'carry_note', array['text', 'text', 'uuid', 'timestamp with time zone'],
  'authenticated', array[]::text[], 'signed-in staff cannot run carry_note');
select function_privs_are('private', 'carry_note', array['text', 'text', 'uuid', 'timestamp with time zone'],
  'anon', array[]::text[], 'signed-out visitors cannot run carry_note');
select function_privs_are('private', 'carry_note', array['text', 'text', 'uuid', 'timestamp with time zone'],
  'service_role', array[]::text[], 'the service role cannot run carry_note');
select is(pg_temp.try_as('30190000-0000-4000-8000-000000000001',
  $$select private.carry_note('ONG001', 'Sneaky', '30190000-0000-4000-8000-000000000001', now())$$) like '42501:%', true,
  'calling it as staff is refused');
-- save_car and remove_car keep their signatures and grants.
select function_privs_are('public', 'save_car', array['text', 'text', 'text', 'text', 'text', 'boolean', 'text', 'text'],
  'authenticated', array['EXECUTE'], 'signed-in staff still run save_car');
select function_privs_are('public', 'remove_car', array['text', 'text'], 'authenticated', array['EXECUTE'],
  'signed-in staff still run remove_car');
select function_privs_are('public', 'save_car', array['text', 'text', 'text', 'text', 'text', 'boolean', 'text', 'text'],
  'anon', array[]::text[], 'signed-out visitors still cannot run save_car');
select function_privs_are('public', 'remove_car', array['text', 'text'], 'anon', array[]::text[],
  'signed-out visitors still cannot run remove_car');
-- 20261219000100: and neither can the service role, nor PUBLIC.
select function_privs_are('public', 'save_car', array['text', 'text', 'text', 'text', 'text', 'boolean', 'text', 'text'],
  'service_role', array[]::text[], 'the service role cannot run save_car');
select function_privs_are('public', 'remove_car', array['text', 'text'], 'service_role', array[]::text[],
  'the service role cannot run remove_car');
select ok(not has_function_privilege('public', f, 'execute'), 'PUBLIC cannot run ' || f)
from unnest(array['public.save_car(text, text, text, text, text, boolean, text, text)', 'public.remove_car(text, text)']) f;
-- add_car_note keeps its grants, and the cap helper is private.
select function_privs_are('public', 'add_car_note', array['text', 'text'], 'authenticated', array['EXECUTE'],
  'signed-in staff still run add_car_note');
select function_privs_are('private', 'check_car_note_cap', array['uuid'], r::name, array[]::text[], r || ' cannot run check_car_note_cap')
from unnest(array['authenticated', 'anon', 'service_role']) r;

-- 2. The copy: old change notes become Notes under their writer and time. -------------------------------------------
insert into public.task_log (staff_id, action, rego, note, at) values
  ('30190000-0000-4000-8000-000000000002', 'car_saved', 'ONG001', 'Came back from the panel shop', '2026-12-01 01:00+00'),
  -- The same text again later on the same car: copied once, at its first time.
  ('30190000-0000-4000-8000-000000000001', 'car_saved', 'ONG001', 'Came back from the panel shop', '2026-12-02 01:00+00'),
  ('30190000-0000-4000-8000-000000000001', 'car_saved', 'ONG001', 'Keys in the office', '2026-12-03 01:00+00'),
  -- A move with no note, and a status change: nothing to copy.
  ('30190000-0000-4000-8000-000000000001', 'car_saved', 'ONG002', null, '2026-12-03 02:00+00'),
  -- Only invisible characters: nothing to keep.
  ('30190000-0000-4000-8000-000000000001', 'car_saved', 'ONG002', U&'\200B', '2026-12-03 03:00+00'),
  -- A removed car (no cars row) keeps its note.
  ('30190000-0000-4000-8000-000000000004', 'car_removed', 'ONGGONE', 'Gone to auction', '2026-12-04 01:00+00'),
  -- Not a car note: why a job moved. Never copied.
  ('30190000-0000-4000-8000-000000000003', 'reassigned', 'ONG003', 'Gus is off', '2026-12-04 02:00+00');
insert into public.task_log (staff_id, action, rego, at) values
  ('30190000-0000-4000-8000-000000000001', 'car_status', 'ONG002', '2026-12-03 04:00+00');
-- A note already in Notes with the same text as an old change note on that car: not doubled.
insert into public.car_notes (rego, body, created_by, created_at) values
  ('ONG003', 'Scratch on bonnet', '30190000-0000-4000-8000-000000000001', '2026-12-05 01:00+00');
insert into public.task_log (staff_id, action, rego, note, at) values
  ('30190000-0000-4000-8000-000000000003', 'car_saved', 'ONG003', 'Scratch on bonnet', '2026-12-06 01:00+00'),
  -- The admin's note: copied like anyone's (Karlos's call), under the admin, at its own time. Its text is on no other
  -- row of ONG003, so the same-text rule does not skip it.
  ('30190000-0000-4000-8000-000000000005', 'car_saved', 'ONG003', 'Office only remark', '2026-12-06 02:00+00');

select lives_ok($$select pg_temp.copy_old_notes()$$, 'the copy runs');
select is(pg_temp.notes_of('ONG001'),
  'Came back from the panel shop by Sal at 2026-12-01 01:00 | Keys in the office by Gus at 2026-12-03 01:00',
  'each note under the person who typed it, at the time they saved it, the repeat copied once');
select is(pg_temp.notes_of('ONG002'), '', 'no note, an invisible note and a status change copy nothing');
select is(pg_temp.notes_of('ONGGONE'), 'Gone to auction by Gemma at 2026-12-04 01:00', 'a removed car''s note is copied');
select is(pg_temp.notes_of('ONG003'),
  'Scratch on bonnet by Gus at 2026-12-05 01:00 | Office only remark by Karlos at 2026-12-06 02:00',
  'a note already in Notes with the same text is not doubled, and the admin''s note is copied');
select is((select count(*)::int from public.car_notes where body = 'Office only remark'), 1,
  'the admin''s old note is copied once');
select is((select count(*)::int from public.car_notes where rego = 'ONG003' and body = 'Office only remark'
             and created_by = '30190000-0000-4000-8000-000000000005' and created_at = '2026-12-06 02:00+00'), 1,
  'under the admin, at the time it was saved');
select is((select count(*)::int from public.task_log where staff_id = '30190000-0000-4000-8000-000000000005'
             and rego = 'ONG003' and note = 'Office only remark'), 1, 'it is still on its log row');
select is((select count(*)::int from public.car_notes where body = 'Gus is off'), 0, 'a job-move reason is not a car note');
-- 3 on ONG001, the invisible one on ONG002, ONGGONE, the job-move reason, Manny's and the admin's on ONG003.
select is((select count(*)::int from public.task_log where rego like 'ONG%' and note is not null), 8,
  'the old notes stay on their log rows');

-- Run again (as a later migration would before dropping anything): nothing new.
-- ONG001's two, ONGGONE's, and ONG003's two (Gus's from before, the admin's copied).
select is((select count(*)::int from public.car_notes where rego like 'ONG%'), 5, 'five notes after the copy');
select lives_ok($$select pg_temp.copy_old_notes()$$, 'the copy runs a second time');
select is((select count(*)::int from public.car_notes where rego like 'ONG%'), 5, 'and adds nothing');

-- 3. A note sent to save_car or remove_car (an open tab of the app from before) lands in Notes. ----------------------
select is(pg_temp.try_as('30190000-0000-4000-8000-000000000002',
  $$select public.save_car('ONG002', 'Test car', 'Red', null, null, false, '  Wheel  alignment due ')$$), 'ok',
  'sales saves a car with a note');
select is((select body from public.car_notes where rego = 'ONG002' and created_by = '30190000-0000-4000-8000-000000000002'),
  'Wheel  alignment due', 'the note is in the car''s Notes under the caller, trimmed');
-- Within this transaction the save's time is now(). Only this path writes Sal's 'Wheel  alignment due', so a wrong
-- time (a log row's, the old notes', a fixed one) fails here.
select is((select created_at from public.car_notes where rego = 'ONG002' and body = 'Wheel  alignment due'
             and created_by = '30190000-0000-4000-8000-000000000002'), now(), 'at the time of the save');
-- (Sal's save is the only car_saved row on ONG002 written by Sal; the seeded ones are Gus's.)
select is((select count(*)::int from public.task_log where rego = 'ONG002' and action = 'car_saved'
             and staff_id = '30190000-0000-4000-8000-000000000002' and note is null), 1,
  'and the log row carries no note');
select is(pg_temp.try_as('30190000-0000-4000-8000-000000000001',
  $$select public.save_car('ONG002', 'Test car', 'Red')$$), 'ok', 'a save with no note works');
select is((select count(*)::int from public.car_notes where rego = 'ONG002'), 1, 'and adds no note');
select is(pg_temp.try_as('30190000-0000-4000-8000-000000000001',
  format($$select public.save_car('ONG002', 'Test car', 'Red', null, null, false, %L)$$, repeat('x', 201))),
  'P0001: A note can be up to 200 characters.', 'a note over 200 characters is still refused');
select is(pg_temp.try_as('30190000-0000-4000-8000-000000000003',
  $$select public.remove_car('ONG002', 'Sold to a dealer')$$), 'ok', 'a manager removes a car with a note');
-- (Both carry this transaction's now(), so they are listed by text.)
select is((select string_agg(body, ', ' order by body) from public.car_notes where rego = 'ONG002'),
  'Sold to a dealer, Wheel  alignment due', 'the removal note is in the removed car''s Notes');
select is((select count(*)::int from public.task_log where rego = 'ONG002' and action = 'car_removed' and note is null), 1,
  'and the removal''s log row carries no note');
-- Every role that may change a car gets its note kept (the same roles as add_car_note).
select is(pg_temp.try_as(s.id, format($$select public.save_car('ONG001', 'Test car', 'Blue', null, null, false, %L)$$,
            'Seen by ' || s.name)), 'ok', s.name || ' saves with a note')
from public.staff s where s.login like 'ong%' order by s.rank;
select is((select count(*)::int from public.car_notes where rego = 'ONG001' and body like 'Seen by %'), 5,
  'every role''s note is in Notes');
select is(pg_temp.try_as(s.id, format($$select public.add_car_note('ONG001', %L)$$, 'Direct from ' || s.name)), 'ok',
  s.name || ' adds a note in Notes directly too') from public.staff s where s.login like 'ong%' order by s.rank;

-- 4. 20261219000100: a note through save_car or remove_car counts towards add_car_note's 30 a day. -----------------
-- Cappy has written 29 today (made here at this transaction's now(), so they count whatever the date).
insert into public.car_notes (rego, body, created_by)
select 'ONG003', 'Cap note ' || i, '30190000-0000-4000-8000-000000000006' from generate_series(1, 29) i;
select is(pg_temp.try_as('30190000-0000-4000-8000-000000000006',
  $$select public.save_car('ONG003', 'Test car', 'White', null, null, false, 'Thirtieth note')$$), 'ok',
  'the 30th note of the day through save_car is kept');
select is((select count(*)::int from public.car_notes where created_by = '30190000-0000-4000-8000-000000000006'), 30,
  'that makes 30 today');
select is(pg_temp.try_as('30190000-0000-4000-8000-000000000006',
  $$select public.save_car('ONG003', 'Test car', 'Green', null, null, false, 'One too many')$$),
  'P0001: That''s 30 car notes for today. You can add more tomorrow.',
  'the 31st through save_car is refused with add_car_note''s words');
select is((select colour from public.cars where rego = 'ONG003'), 'White', 'the whole save is refused: the car is unchanged');
select is((select count(*)::int from public.task_log where staff_id = '30190000-0000-4000-8000-000000000006'), 1,
  'and nothing more is logged');
select is(pg_temp.try_as('30190000-0000-4000-8000-000000000006',
  $$select public.remove_car('ONG003', 'Gone too')$$),
  'P0001: That''s 30 car notes for today. You can add more tomorrow.',
  'the 31st through remove_car is refused the same way');
select ok(exists (select 1 from public.cars where rego = 'ONG003'), 'and the car is not removed');
select is(pg_temp.try_as('30190000-0000-4000-8000-000000000006',
  $$select public.add_car_note('ONG003', 'Direct one too many')$$),
  'P0001: That''s 30 car notes for today. You can add more tomorrow.', 'add_car_note still refuses the 31st');
select is(pg_temp.try_as('30190000-0000-4000-8000-000000000006',
  $$select public.save_car('ONG003', 'Test car', 'Green')$$), 'ok', 'a save with no note is never limited');
select is((select colour from public.cars where rego = 'ONG003'), 'Green', 'and it goes through');
select is((select count(*)::int from public.car_notes where created_by = '30190000-0000-4000-8000-000000000006'), 30,
  'still 30 notes');

select * from finish();
rollback;
