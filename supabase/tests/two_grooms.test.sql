-- Phase 38, slice 2: the two grooms (20261225000200_two_grooms.sql).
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

insert into public.cars (rego, make, colour, status) select 'P38C0' || n, 'Test car', 'Red', 'ready' from generate_series(1, 9) n;
insert into public.cars (rego, make, colour, status, sold_at) values ('P38OLD', 'Test car', 'Red', 'needs_groom', now());
update public.cars set status = 'needs_groom' where rego in ('P38C02', 'P38C07');
create function pg_temp.sold(n int, p_rego text, p_on boolean) returns text language sql as $$
  select pg_temp.as_(n, format('select public.set_car_flag(%L, %L, %L)', p_rego, 'sold', p_on));
$$;
-- A job sent, started and finished by its worker in one go.
create function pg_temp.done(p_name text, p_type text, p_rego text, p_flagged boolean default false) returns text language plpgsql as $$
declare
  n int := case p_type when 'Service' then 4 else 1 end;
begin
  return pg_temp.send(p_name, p_type, p_rego, n) || ' ' || pg_temp.start(n, p_name) || ' ' || pg_temp.finish(n, p_name, p_flagged);
end $$;

-- Sold and back. -------------------------------------------------------------------------------------------------------
select is(pg_temp.sold(3, 'P38C01', true), 'ok', 'a Ready car is marked sold');
select is(pg_temp.car('P38C01'), 'needs_groom sold from ready', 'it needs its final groom and remembers Ready');
select is(pg_temp.sold(3, 'P38C01', true), 'ok', 'marked again');
select is(pg_temp.car('P38C01'), 'needs_groom sold from ready', 'nothing changes');
select is(pg_temp.sold(3, 'P38C01', false), 'ok', 'Sold is taken off');
select is(pg_temp.car('P38C01'), 'ready', 'and it is Ready again');
select is(pg_temp.sold(3, 'P38C02', true), 'ok', 'a car that still needs its arrival groom is sold');
select is(pg_temp.sold(3, 'P38C02', false), 'ok', 'and not sold');
select is(pg_temp.car('P38C02'), 'needs_groom', 'it still needs its groom');
select is(pg_temp.sold(3, 'P38OLD', false), 'ok', 'a car sold before this release');
select is(pg_temp.car('P38OLD'), 'needs_groom', 'keeps its status');
select is(pg_temp.sold(3, 'P38C02', true), 'ok', 'sold before its arrival groom');
select is(pg_temp.done('one', 'Groom car', 'P38C02'), 'ok ok ok', 'groomed once');
select is(pg_temp.car('P38C02'), 'ready sold', 'one groom is enough');

-- The final groom. -----------------------------------------------------------------------------------------------------
select is(pg_temp.sold(3, 'P38C01', true), 'ok', 'sold again');
select is(pg_temp.done('g', 'Groom car', 'P38C01'), 'ok ok ok', 'and groomed');
select is(pg_temp.car('P38C01'), 'ready sold', 'ready for pickup');
select is(pg_temp.sold(3, 'P38C01', false), 'ok', 'Sold comes off after the groom');
select is(pg_temp.car('P38C01'), 'ready', 'it was groomed since, so Ready stays');
select is(pg_temp.sold(3, 'P38C01', true), 'ok', 'sold once more');
select is(pg_temp.as_(1, $$select public.mark_picked_up('P38C01')$$), 'ok', 'an ungroomed sold car can still be picked up, as before');

-- One call marks it sold and sends the groom. --------------------------------------------------------------------------
create function pg_temp.mark(n int, p_rego text, p_send boolean) returns text language sql as $$
  select pg_temp.as_(n, format('select public.mark_sold(%L, %L, %L)', p_rego, p_send, now() + interval '3 hours'));
$$;
select is(pg_temp.mark(1, 'P38C03', true), '42501: Only sales and managers can change Sold or Unavailable.', 'a groomer can''t');
select is(pg_temp.mark(4, 'P38C03', true), '42501: Only sales and managers can change Sold or Unavailable.', 'nor a mechanic');
select matches(pg_temp.mark(3, ' p38c03 ', true), '^[0-9a-f-]{36}$', 'sales can, and gets the job''s id');
select is(pg_temp.car('P38C03'), 'needs_groom sold from ready', 'the car is sold and needs its groom');
select results_eq($$select type::text, status::text, assigned_to, done_by, created_by, team::text from public.tasks where rego = 'P38C03'$$,
  $$select 'Groom car', 'queued', null::uuid, now() + interval '3 hours', pg_temp.id(3), 'groomers'$$, 'one Groom job for Any groomer, with the Done by time');
select is(pg_temp.mark(5, 'P38C03', true), 'P0001: P38C03 is already sold.', 'a second person is told');
select is((select count(*)::int from public.tasks where rego = 'P38C03'), 1, 'and sends no second job');
insert into job select 'g3', id from public.tasks where rego = 'P38C03';
select is(pg_temp.cancel(3, 'g3'), 'ok', 'the job is removed');
select is(pg_temp.car('P38C03'), 'needs_groom sold from ready', 'the sold car still needs a groom, not Ready');
select is(pg_temp.mark(3, 'P38C04', false), 'ok', 'sold with no job');
select is((select count(*)::int from public.tasks where rego = 'P38C04'), 0, 'sends none');
-- An open Groom job is the final groom.
select is(pg_temp.send('g5', 'Groom car', 'P38C05', 1), 'ok', 'a Groom job is open');
select is(pg_temp.mark(6, 'P38C05', true), 'ok', 'the car is sold, with a Groom asked for');
select is((select count(*)::int from public.tasks where rego = 'P38C05'), 1, 'no second one is sent');
select is(pg_temp.sold(6, 'P38C05', false), 'ok', 'not sold after all');
select is(pg_temp.car('P38C05'), 'needs_groom', 'the Groom job is still open');
select is(pg_temp.cancel(6, 'g5'), 'ok', 'it is removed');
select is(pg_temp.car('P38C05'), 'ready', 'and the car is Ready, as it was');

-- A Service job puts back the status from before it. -------------------------------------------------------------------
select is(pg_temp.send('s1', 'Service', 'P38C06', 4), 'ok', 'a Ready car goes in for a service');
select is(pg_temp.car('P38C06'), 'needs_service', 'Needs service');
select is(pg_temp.start(4, 's1'), 'ok', 'started');
select is(pg_temp.finish(4, 's1'), 'ok', 'done');
select is(pg_temp.car('P38C06'), 'ready', 'Ready again');
select is(pg_temp.done('s2', 'Service', 'P38C07'), 'ok ok ok', 'a car that needed its groom is serviced');
select is(pg_temp.car('P38C07'), 'needs_groom', 'and still needs it');
select is(pg_temp.send('s3', 'Service', 'P38C06', 4), 'ok', 'in for a service');
select is(pg_temp.sold(3, 'P38C06', true), 'ok', 'and sold meanwhile');
select is(pg_temp.car('P38C06'), 'needs_service sold from ready', 'the service is still open');
select is(pg_temp.start(4, 's3'), 'ok', 'started');
select is(pg_temp.finish(4, 's3'), 'ok', 'done');
select is(pg_temp.car('P38C06'), 'needs_groom sold from ready', 'now its final groom');
select is(pg_temp.send('s4', 'Service', 'P38C06', 4), 'ok', 'another service');
select is(pg_temp.sold(3, 'P38C06', false), 'ok', 'Sold comes off while it waits');
select is(pg_temp.car('P38C06'), 'needs_service', 'the service shows');
select is(pg_temp.cancel(6, 's4'), 'ok', 'and is removed');
select is(pg_temp.car('P38C06'), 'ready', 'the car is Ready, as before it was sold');
-- Both open at once, the service finished first; then a flagged service.
select is(pg_temp.send('g8', 'Groom car', 'P38C08', 1), 'ok', 'a Groom job');
select is(pg_temp.done('s8', 'Service', 'P38C08'), 'ok ok ok', 'serviced while it waits');
select is(pg_temp.car('P38C08'), 'needs_groom', 'the Groom job still shows');
select is(pg_temp.cancel(6, 'g8'), 'ok', 'it is removed');
select is(pg_temp.car('P38C08'), 'ready', 'and the car is Ready');
select is(pg_temp.done('s9', 'Service', 'P38C08', true), 'ok ok ok', 'a service with a problem flagged');
select is(pg_temp.car('P38C08'), 'needs_service', 'still Needs service');
select is(pg_temp.done('s10', 'Service', 'P38C08'), 'ok ok ok', 'the next one is fine');
select is(pg_temp.car('P38C08'), 'needs_groom', 'Needs groom, since Needs service isn''t a status to go back to');
-- A paused Groom job leaves the car showing its stored status.
select is(pg_temp.send('p', 'Groom car', 'P38C09', 1), 'ok', 'a Groom job');
select is(pg_temp.send('q', 'Other', null, 1), 'ok', 'and another job');
select is(pg_temp.start(1, 'p'), 'ok', 'the Groom is started');
select is(pg_temp.start(1, 'q'), 'ok', 'and paused');
select is(pg_temp.job('p') || ', ' || pg_temp.car('P38C09'), 'queued Gus groomers started paused, needs_groom', 'the car says Needs groom');

-- Already groomed. -----------------------------------------------------------------------------------------------------
create function pg_temp.already(n int, p_rego text) returns text language sql as $$
  select pg_temp.as_(n, format('select public.mark_already_groomed(%L)', p_rego));
$$;
select is(pg_temp.already(1, 'P38C07'), '42501: Only managers can say a car is already groomed.', 'not a groomer');
select is(pg_temp.already(3, 'P38C07'), '42501: Only managers can say a car is already groomed.', 'not sales');
select is(pg_temp.already(4, 'P38C07'), '42501: Only managers can say a car is already groomed.', 'not a mechanic');
select is(pg_temp.already(5, 'P38C07'), 'ok', 'a department manager can');
select is(pg_temp.car('P38C07'), 'ready', 'the car is Ready');
select is((select string_agg(action::text, ' ' order by id) from public.task_log where rego = 'P38C07' and staff_id = pg_temp.id(5)), 'already_groomed', 'logged once, as that');
select is(pg_temp.already(6, 'P38C07'), 'P0001: P38C07 does not need a groom.', 'a Ready car doesn''t need it');
select is(pg_temp.already(7, 'P38C09'), '22023: P38C09 already has a Groom job waiting.', 'nor one with a Groom job');
select is(pg_temp.already(8, 'P38C03'), 'ok', 'the admin, on a sold car');
select is(pg_temp.car('P38C03'), 'ready sold', 'it is ready for pickup');
select is(pg_temp.sold(8, 'P38C03', false), 'ok', 'not sold after all');
select is(pg_temp.car('P38C03'), 'ready', 'still Ready');

-- A picked-up car brought back unsold has nothing to bring back, and the old app's calls. ------------------------------
select is(pg_temp.as_(6, $$select public.add_car('P38C01', true, '', 'used', 'Test car', 'Red', 'needs_groom')$$), 'ok', 'the first car comes back');
select is(pg_temp.car('P38C01'), 'needs_groom', 'with no old status kept');
select is(pg_temp.as_(3, $$select public.set_car_status('P38C05', 'sold')$$), 'ok', 'an old app''s Sold');
select is(pg_temp.car('P38C05'), 'needs_groom sold from ready', 'does the same');
-- Sold from Ready, picked up without its final groom, then brought back by a groomer (who can't take Sold off): taking Sold
-- off later doesn't call it groomed.
select is(pg_temp.as_(6, $$select public.mark_picked_up('P38C05')$$), 'ok', 'picked up, not groomed');
select is((select sold_from::text from public.cars where rego = 'P38C05'), null, 'the old status goes with it');
select is(pg_temp.as_(1, $$select public.add_car('P38C05', true, '', 'used', 'Test car', 'Red', 'needs_groom')$$), 'ok', 'a groomer brings it back');
select is(pg_temp.car('P38C05'), 'needs_groom sold', 'still sold');
select is(pg_temp.sold(3, 'P38C05', false), 'ok', 'not sold after all');
select is(pg_temp.car('P38C05'), 'needs_groom', 'and it still needs its groom');
select is(pg_temp.anon($$select public.mark_sold('P38C05', true, null)$$), '42501: permission denied for function mark_sold', 'not signed in: no');
select is(pg_temp.anon($$select public.mark_already_groomed('P38C05')$$), '42501: permission denied for function mark_already_groomed', 'nor this');

select * from finish();
rollback;
