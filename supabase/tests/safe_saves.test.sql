-- Phase 38: car details and yard layouts saved from an old copy (20261225000400 and 20261225000500).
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

insert into public.cars (rego, make, colour, status, yard_id, slot) values ('P38C01', 'Test car', 'Red', 'ready', 'p38-yard', 'A1-1');
insert into public.cars (rego, registered, stock_no, make, colour, status, yard_id, slot) values ('38001', false, '38001', 'Test car', 'Red', 'ready', 'p38-yard', 'A1-2');
create function pg_temp.at(p_rego text) returns text language sql as $$
  select coalesce(slot, 'unparked') || ' ' || make || ' ' || colour from public.cars where rego = p_rego;
$$;

-- 1. Saving details leaves the bay alone (20261225000400_car_details.sql). ----------------------------------------------
select is(pg_temp.as_(1, $$select public.move_car('P38C01', 'p38-yard', 'A1-1', 'p38-yard', 'A1-5')$$), 'ok', 'the car is moved while a form is open');
select is(pg_temp.as_(3, $$select public.save_car_details('p38c01', true, 'P38C01', '', 'Better name', 'Blue', null, null)$$), 'ok', 'the details are saved');
select is(pg_temp.at('P38C01'), 'A1-5 Better name Blue', 'the car stays where it was moved to');
select is(pg_temp.as_(3, $$select public.edit_car('P38C01', true, 'P38C01', '', 'Old app', 'Blue', null, null, 'p38-yard', 'A1-1')$$), 'ok', 'edit_car still takes a bay');
select is(pg_temp.at('P38C01'), 'A1-1 Old app Blue', 'and moves the car there');
select is(pg_temp.as_(4, $$select public.save_car_details('38001', true, 'P38NEW', '38001', 'Test car', 'Red', 'new', null)$$), 'ok', 'a mechanic registers a stock car');
select is(pg_temp.at('P38NEW'), 'A1-2 Test car Red', 'and it stays in its bay');
select is(pg_temp.as_(3, $$select public.save_car_details('P38C01', true, 'P38C01', '', ' ', 'Blue', null, null)$$), '22023: Type the make and model.', 'edit_car''s rules hold');
select is(pg_temp.as_(3, $$select public.save_car_details('NOPE', true, 'NOPE', '', 'x', 'Blue', null, null)$$), 'P0001: Unknown car: NOPE', 'and its words');
update public.cars set yard_id = null, slot = null, away_note = 'Panel shop' where rego = 'P38C01';
select is(pg_temp.as_(3, $$select public.save_car_details('P38C01', true, 'P38C01', '', 'Away', 'Blue', null, null)$$), 'ok', 'a car that isn''t in a yard');
select is((select away_note || ' ' || make from public.cars where rego = 'P38C01'), 'Panel shop Away', 'stays away, where it was');
select is(pg_temp.anon($$select public.save_car_details('P38C01', true, 'P38C01', '', 'x', 'Blue', null, null)$$), '42501: permission denied for function save_car_details', 'not signed in: no');

-- 2. A layout save says which version it started from (20261225000500_layout_version.sql). ------------------------------
-- p_version 'old' is the 5-argument call an older app makes; 'any' is replacing on purpose (null).
-- The save's own temporary tables go at commit; here every save is in one transaction, so they are dropped first.
create function pg_temp.save(n int, p_name text, p_version text) returns text language sql as $$
  drop table if exists pg_temp.new_sections, pg_temp.new_slots, pg_temp.new_blocks;
  select pg_temp.as_(n, format('select public.save_yard_layout(%L, %L, %L::jsonb, %L::jsonb, %L::jsonb%s)', 'p38-yard', p_name,
    (select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'prefix', prefix, 'row_count', row_count, 'bays_per_row', bays_per_row,
       'facing', facing, 'x', x, 'y', y)) from public.sections where yard_id = 'p38-yard'),
    (select jsonb_agg(jsonb_build_object('code', code, 'x', x, 'y', y, 'vertical', vertical, 'section_id', section_id, 'name', name))
       from public.slots where yard_id = 'p38-yard'), '[]',
    case p_version when 'old' then '' when 'any' then ', null::bigint' else ', ' || p_version || '::bigint' end));
$$;
create function pg_temp.v() returns text language sql as $$ select layout_version::text from public.yards where id = 'p38-yard'; $$;
create temp table opened (v text);
select is(pg_temp.v(), '0', 'no save yet');
select is(pg_temp.save(1, 'One', '0'), 'ok', 'a save from the version that was opened');
select isnt(pg_temp.v(), '0', 'makes a new version');
insert into opened select pg_temp.v();
select is(pg_temp.save(1, 'One', (select v from opened)), 'ok', 'a save that changes nothing');
select is(pg_temp.v(), (select v from opened), 'doesn''t');
select is(pg_temp.save(2, 'Two', 'old'), 'ok', 'an older app saves without a version');
select isnt(pg_temp.v(), (select v from opened), 'that counts too');
select is(pg_temp.save(1, 'Three', (select v from opened)),
  'P0001: Someone else saved this yard after you opened it. Look again, or save yours anyway.', 'so a save from the first version is refused');
select is((select name from public.yards where id = 'p38-yard'), 'Two', 'and nothing is written');
select is(pg_temp.save(4, 'Three', 'any'), 'ok', 'saving anyway, on purpose');
select is((select name from public.yards where id = 'p38-yard'), 'Three', 'replaces it');
select is(pg_temp.as_(1, $$select layout_version > 0 from public.yards where id = 'p38-yard'$$), 'true', 'staff read the version');
select is(pg_temp.anon($$select public.save_yard_layout('p38-yard', 'x', '[]', '[]', '[]', null)$$), '42501: permission denied for function save_yard_layout', 'not signed in: no');

select * from finish();
rollback;
