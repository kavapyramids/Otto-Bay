-- Phase 38, slice 2b: the notes and photos of a car in one list (20261225000300_car_panel_notes.sql).
-- pgTAP, run against a local stack only (never live), all inside one transaction that is rolled back.
begin;
create extension if not exists pgtap with schema extensions;
set search_path to extensions, public;
select no_plan();

create function pg_temp.id(n int) returns uuid language sql immutable as $$
  select ('38000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid;
$$;
-- Runs p_sql as person n through the authenticated role, like the API. Returns 'ok', the value, or 'SQLSTATE: message'.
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
-- The jobs sent here, by name, and one line on a job: status, whose, its team, and what is set on it.
create temp table job (name text primary key, id uuid);
create function pg_temp.j(p_name text) returns uuid language sql as $$ select id from job where name = p_name; $$;
create function pg_temp.send(p_name text, p_type text, p_rego text, p_for int default null, p_by int default 6)
returns text language plpgsql as $$
declare
  v text := pg_temp.as_(p_by, format('select public.create_task(%L::public.task_type, %L, %L, null, null, null, %L, %L::uuid, '
    || 'null, %L::public.staff_team, %L, null, %L, null, null, null)', p_type, 'Test job', p_rego, 'queue', pg_temp.id(p_for),
    case p_type when 'Service' then 'service' else 'groomers' end, case p_type when 'Fill tank' then 'full' end,
    case p_type when 'Move car' then 'Panel shop' end));
begin
  if v !~ '^[0-9a-f-]{36}$' then return v; end if;
  insert into job values (p_name, v::uuid);
  return 'ok';
end $$;
create function pg_temp.start(n int, p_name text) returns text language sql as $$
  select pg_temp.as_(n, format('select public.start_task(%L)', pg_temp.j(p_name)));
$$;
create function pg_temp.claim(n int, p_name text) returns text language sql as $$
  select pg_temp.as_(n, format('select public.claim_task(%L)', pg_temp.j(p_name)));
$$;
create function pg_temp.hand(n int, p_name text, p_to int, p_note text default null) returns text language sql as $$
  select pg_temp.as_(n, format('select public.hand_over(%L, %L, %L)', pg_temp.j(p_name), pg_temp.id(p_to), p_note));
$$;
create function pg_temp.finish(n int, p_name text, p_flagged boolean default false, p_note text default null)
returns text language sql as $$
  select pg_temp.as_(n, format('select public.finish_task(%L::uuid, %L, %L, null, null, null)', pg_temp.j(p_name), p_note, p_flagged));
$$;
create function pg_temp.cancel(n int, p_name text) returns text language sql as $$
  select pg_temp.as_(n, format('select public.cancel_task(%L)', pg_temp.j(p_name)));
$$;
create function pg_temp.job(p_name text) returns text language sql as $$
  select t.status || ' ' || coalesce(s.name, 'Any') || ' ' || t.team || case when t.either_team then ' either' else '' end
    || case when t.started_at is not null then ' started' else '' end || case when t.paused_at is not null then ' paused' else '' end
  from public.tasks t left join public.staff s on s.id = t.assigned_to where t.id = pg_temp.j(p_name);
$$;
create function pg_temp.car(p_rego text) returns text language sql as $$
  select status || case when sold_at is not null then ' sold' else '' end || coalesce(' from ' || sold_from, '')
  from public.cars where rego = p_rego;
$$;
create function pg_temp.logged(p_name text) returns text language sql as $$
  select string_agg(l.action::text, ' ' order by l.id) from public.task_log l where l.task_id = pg_temp.j(p_name);
$$;

insert into auth.users (id, email, created_at)
select pg_temp.id(i), 'p38staff' || i || '@groomersbay.test', now() from generate_series(1, 11) i;
insert into public.staff (id, login, name, role, rank, team)
select pg_temp.id(i), 'p38staff' || i, n, r::public.staff_role, private.rank_for(r::public.staff_role), t::public.staff_team
from (values (1, 'Gus', 'groomer', null), (2, 'Gil', 'groomer', null), (3, 'Sal', 'sales', 'new_cars'),
             (4, 'Kiz', 'mechanic', 'service'), (5, 'Tia', 'team_manager', 'used_cars'), (6, 'Manny', 'manager', null),
             (7, 'Gemma', 'gm', null), (8, 'Karlos', 'admin', null), (11, 'Mo', 'mechanic', 'service')) s (i, n, r, t);
insert into public.yards (id, name, sort) values ('p38-yard', 'Test yard', 96);
insert into public.sections (id, yard_id, name, prefix, row_count, bays_per_row, facing, x, y)
values ('38000000-0000-4000-8000-0000000000a1', 'p38-yard', 'Test rows', 'A', 1, 9, 'gate', 0, 0);
insert into public.slots (yard_id, code, x, y, vertical, section_id)
select 'p38-yard', 'A1-' || n, (n - 1) * 40, 0, true, '38000000-0000-4000-8000-0000000000a1'::uuid from generate_series(1, 9) n;

insert into public.cars (rego, make, colour, status) select 'P38C0' || n, 'Test car', 'Red', 'ready' from generate_series(1, 3) n;
insert into public.cars (rego, registered, stock_no, make, colour, status) values ('38001', false, '38001', 'Test car', 'Red', 'ready');
create function pg_temp.photo(n int) returns text language sql immutable as $$
  select pg_temp.id(n) || '/' || pg_temp.id(n + 1) || '.jpg';
$$;
-- One line for each row a person sees: source, job type, words, author, mine, photos and who added them.
create function pg_temp.seen(n int, p_rego text) returns text language sql as $$
  select pg_temp.as_(n, format('select string_agg(concat_ws(%L, source, job_type, body, author_name, mine, nullif(array_to_string(photo_added_by, %L), '''')), %L) '
    || 'from public.car_panel_notes(%L)', '/', '+', ' | ', p_rego));
$$;

-- A car note with a photo, a finished job with a note and photos, one with a photo only, one with neither, a handover. --
insert into public.car_notes (id, rego, body, created_by, created_at) values
  (pg_temp.id(101), 'P38C01', 'Dent on the rear door.', pg_temp.id(8), now() - interval '2 hours');
insert into public.car_note_photos (note_id, path, created_at, added_by) values
  (pg_temp.id(101), pg_temp.id(101) || '/' || pg_temp.id(102) || '.jpg', now() - interval '2 hours', pg_temp.id(3));
select is(pg_temp.send('s', 'Service', 'P38C01', 4), 'ok', 'a Service job');
select is(pg_temp.start(4, 's'), 'ok', 'started');
select is(pg_temp.finish(4, 's', false, 'New wiper blades.'), 'ok', 'finished with a note');
select is(pg_temp.send('g', 'Groom car', 'P38C01', 1), 'ok', 'a Groom job');
select is(pg_temp.start(1, 'g'), 'ok', 'started');
select is(pg_temp.hand(1, 'g', 2, 'Interior done.'), 'ok', 'handed over with a note');
select is(pg_temp.start(2, 'g'), 'ok', 'started by the next person');
select is(pg_temp.finish(2, 'g'), 'ok', 'finished with no note');
select is(pg_temp.send('o', 'Other', 'P38C01', 1), 'ok', 'another job');
select is(pg_temp.start(1, 'o'), 'ok', 'started');
select is(pg_temp.finish(1, 'o'), 'ok', 'finished with nothing to say');
update public.tasks set finished_at = now() - interval '3 hours' where id = pg_temp.j('s');
update public.tasks set finished_at = now() - interval '30 minutes' where id = pg_temp.j('g');
update public.task_handovers set at = now() - interval '1 hour';
insert into public.task_photos (path, task_id, uploaded_by, uploaded_at) values
  (pg_temp.j('g') || '/' || pg_temp.id(103) || '.jpg', pg_temp.j('g'), pg_temp.id(2), now() - interval '29 minutes'),
  (pg_temp.j('g') || '/' || pg_temp.id(104) || '.jpg', pg_temp.j('g'), pg_temp.id(8), now() - interval '28 minutes');

select is(pg_temp.seen(1, 'p38c01'),
  'finish/Groom car/Gil/f/Gil+Office | handover/Groom car/Interior done./Gus/t | car/Dent on the rear door./Office/f/Sal | finish/Service/New wiper blades./Kiz/f',
  'newest first, each with where it came from, and the admin is Office to a groomer');
select is(pg_temp.seen(8, 'P38C01'),
  'finish/Groom car/Gil/f/Gil+Karlos (KP) | handover/Groom car/Interior done./Gus/f | car/Dent on the rear door./Karlos (KP)/t/Sal | finish/Service/New wiper blades./Kiz/f',
  'and Karlos (KP) to the admin');
select is(pg_temp.as_(1, $$select id::text || ' ' || photo_paths[1] from public.car_panel_notes('P38C01') where source = 'car'$$),
  pg_temp.id(101) || ' ' || pg_temp.id(101) || '/' || pg_temp.id(102) || '.jpg', 'a car note''s own id, to delete it by');
select is(pg_temp.as_(1, $$select string_agg(distinct job_id::text, ',') from public.car_panel_notes('P38C01') where source = 'handover'$$),
  pg_temp.j('g')::text, 'a handover note says which job');
select is(pg_temp.as_(1, $$select string_agg(id::text, ',') from public.car_panel_notes('P38C01') where source = 'handover'$$),
  (select id::text from public.task_handovers where task_id = pg_temp.j('g')), 'its id is the handover''s own, so two of one job stay apart');
select is(pg_temp.seen(1, 'P38C02'), 'ok', 'a car with none has none');

-- The Cars page: one row a car. ----------------------------------------------------------------------------------------
create function pg_temp.latest(n int) returns text language sql as $$
  select pg_temp.as_(n, $s$select string_agg(concat_ws('/', rego, source, job_type, body, author_name, photo_bucket, right(photo_path, 6), photo_count), ' | ' order by rego)
    from public.car_panel_latest() where rego like 'P38%' or rego like '38%'$s$);
$$;
select is(pg_temp.latest(3), 'P38C01/handover/Groom car/Interior done./Gus/job-photos/04.jpg/3',
  'the newest note with words, the newest photo and its bucket, and the count of both kinds');
insert into public.car_notes (rego, body, created_by) values ('P38C02', 'Keys in the office.', pg_temp.id(3));
select is(pg_temp.latest(3), 'P38C01/handover/Groom car/Interior done./Gus/job-photos/04.jpg/3 | P38C02/car/Keys in the office./Sal/0', 'a car with a note and no photo');

-- A stock car that gets its rego keeps its job notes and photos. --------------------------------------------------------
select is(pg_temp.send('k', 'Groom car', '38001', 1), 'ok', 'a Groom job on a stock car');
select is(pg_temp.start(1, 'k'), 'ok', 'started');
select is(pg_temp.finish(1, 'k', false, 'Seats shampooed.'), 'ok', 'finished');
insert into public.task_photos (path, task_id, uploaded_by) values (pg_temp.j('k') || '/' || pg_temp.id(105) || '.jpg', pg_temp.j('k'), pg_temp.id(1));
select is(pg_temp.as_(3, $$select public.edit_car('38001', true, 'P38NEW', '38001', 'Test car', 'Red')$$), 'ok', 'it is registered');
select is(pg_temp.seen(3, 'P38NEW'), 'finish/Groom car/Seats shampooed./Gus/f/Gus', 'the note and the photo followed it');
select is(pg_temp.seen(3, '38001'), 'ok', 'and nothing is left under the stock number');

-- Deleting one takes it out of both. -----------------------------------------------------------------------------------
select is(pg_temp.as_(6, format('select cardinality(public.delete_task_photo(%L)) >= 0', pg_temp.j('g') || '/' || pg_temp.id(104) || '.jpg')), 'true', 'a manager deletes a job photo');
select is(pg_temp.as_(6, format('select cardinality(public.delete_car_note(%L)) >= 0', pg_temp.id(101))), 'true', 'and a car note');
select is(pg_temp.seen(1, 'P38C01'),
  'finish/Groom car/Gil/f/Gil | handover/Groom car/Interior done./Gus/t | finish/Service/New wiper blades./Kiz/f', 'both are gone from the car');
select is(split_part(pg_temp.latest(3), ' | ', 1), 'P38C01/handover/Groom car/Interior done./Gus/job-photos/03.jpg/1', 'and from the Cars page');

-- A car picked up more than 30 days ago is left out; one picked up lately is not. ---------------------------------------
update public.cars set sold_at = now(), picked_up_at = now() - interval '31 days' where rego = 'P38C01';
update public.cars set sold_at = now(), picked_up_at = now() - interval '29 days' where rego = 'P38C02';
select is(pg_temp.latest(3), 'P38C02/car/Keys in the office./Sal/0 | P38NEW/finish/Groom car/Seats shampooed./Gus/job-photos/05.jpg/1', 'as for the notes column before');

-- Who may read, and the Photo column. ----------------------------------------------------------------------------------
select is(pg_temp.anon($$select count(*) from public.car_panel_notes('P38C02')$$), '42501: permission denied for function car_panel_notes', 'not signed in: no');
select is(pg_temp.anon('select count(*) from public.car_panel_latest()'), '42501: permission denied for function car_panel_latest', 'nor this');
select is(has_table_privilege('authenticated', 'private.car_panel', 'select'), false, 'the view behind them is private');
select is(pg_temp.as_(4, $$select public.set_car_columns(array['rego', 'notes', 'photo'])$$), 'ok', 'a mechanic picks the Photo column');
select is(pg_temp.as_(1, $$select public.set_car_columns(array['rego', 'pictures'])$$), '22023: That column isn''t on the Cars page.', 'not one that isn''t there');
update public.staff set active = false where id = pg_temp.id(3);
select is(pg_temp.seen(3, 'P38C02'), 'ok', 'a login turned off reads nothing');
select is(pg_temp.as_(3, 'select count(*) from public.car_panel_latest()'), '0', 'from either');

select * from finish();
rollback;
