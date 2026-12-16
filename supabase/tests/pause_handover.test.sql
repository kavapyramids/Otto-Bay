-- Phase 38, slice 1: pausing and handing over (20261225000100_pause_handover.sql).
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

-- 1. Starting a job pauses the one in hand, and Resume keeps its first start. ------------------------------------------
select is(pg_temp.send('a', 'Groom car', 'P38C01', 1), 'ok', 'a Groom job for Gus');
select is(pg_temp.send('b', 'Groom car', 'P38C02', 1), 'ok', 'and another');
select is(pg_temp.send('c', 'Fill tank', 'P38C03'), 'ok', 'and a Fill tank for Any groomer');
select is(pg_temp.start(1, 'a'), 'ok', 'Gus starts the first');
update public.tasks set started_at = now() - interval '12 minutes' where id = pg_temp.j('a');
select is(pg_temp.start(1, 'b'), 'ok', 'and starts the second without a refusal');
select is(pg_temp.job('a'), 'queued Gus groomers started paused', 'the first is paused and still his');
select is(pg_temp.job('b'), 'in_progress Gus groomers started', 'the second is on the go');
select is(pg_temp.claim(1, 'c'), 'ok', 'he takes an Any job too');
select is(pg_temp.job('b'), 'queued Gus groomers started paused', 'which pauses the second');
select is((select count(*)::int from public.tasks where assigned_to = pg_temp.id(1) and status = 'in_progress'), 1, 'one job on the go');
select is(pg_temp.claim(1, 'c'), 'P0001: You''re already on it.', 'a second tap on I''m on it changes nothing');
select is(pg_temp.start(1, 'c'), 'P0001: You''re already on it.', 'nor does a second tap on Start');
select is(pg_temp.job('c'), 'in_progress Gus groomers started', 'the job is still on the go, not paused');
select is(pg_temp.start(1, 'a'), 'ok', 'Resume is starting it again');
select is((select started_at from public.tasks where id = pg_temp.j('a')), now() - interval '12 minutes', 'it keeps its first start');
select is(pg_temp.job('a'), 'in_progress Gus groomers started', 'and is not paused any more');
select is(pg_temp.logged('a'), 'created started paused resumed', 'the history says started, paused, resumed');
select is(pg_temp.logged('c'), 'created claimed paused', 'and claimed, paused');
select is(pg_temp.start(1, 'b'), 'ok', 'he resumes the second');
select is(pg_temp.start(2, 'b'), 'P0001: Only a queued task can be started.', 'nobody else starts his job');
select is(pg_temp.start(2, 'a'), 'P0001: That job isn''t in your queue.', 'nor his paused one');
select is(pg_temp.claim(2, 'a'), 'P0001: That job is for Gus.', 'nor takes it');
-- A start that is refused leaves the job in hand alone.
select is(pg_temp.send('d', 'Service', 'P38C04'), 'ok', 'a Service job');
select is(pg_temp.claim(1, 'd'), 'P0001: That job is for the mechanics.', 'a groomer can''t take it');
select is(pg_temp.job('b'), 'in_progress Gus groomers started', 'and his job in hand is not paused by the try');
select throws_ok($$update public.tasks set paused_at = now() where id = pg_temp.j('d')$$, '23514', null, 'a job nobody started can''t be paused');

-- 2. Off, editing, cancelling, the person's login, the car. ------------------------------------------------------------
select is(pg_temp.send('wait', 'Groom car', 'P38C05', 1), 'ok', 'a job waiting for Gus');
select is(pg_temp.as_(1, $$select public.set_shift_status('off')$$), 'ok', 'Gus goes off');
select is(pg_temp.job('a'), 'queued Gus groomers started paused', 'his paused job stays his');
select is(pg_temp.job('wait'), 'queued Any groomers', 'a job he never started goes to Any');
create function pg_temp.edit(n int, p_name text, p_for int, p_day date, p_details text) returns text language sql as $$
  select pg_temp.as_(n, format('select public.update_task(%L, %L, rego, null, null, null, edited_at, %L::uuid, %L::date) from public.tasks where id = %L',
    pg_temp.j(p_name), p_details, pg_temp.id(p_for), p_day, pg_temp.j(p_name)));
$$;
select is(pg_temp.edit(6, 'a', 1, null, 'Boot as well'), 'ok', 'a paused job can be edited');
select is((select details from public.tasks where id = pg_temp.j('a')), 'Boot as well', 'the words changed');
select is(pg_temp.job('a'), 'queued Gus groomers started paused', 'and it is still paused');
select is(pg_temp.edit(6, 'a', 2, null, 'x'), 'P0001: This job is paused. Hand it over instead of changing who it is for.', 'but not given to someone else');
select is(pg_temp.edit(6, 'a', null, null, 'x'), 'P0001: This job is paused. Hand it over instead of changing who it is for.', 'or to Any');
select is(pg_temp.edit(6, 'a', 1, private.yard_today() + 1, 'x'), 'P0001: A paused job can''t be booked for another day.', 'or booked');
create function pg_temp.off(n int) returns text language sql as $$
  select pg_temp.as_(6, format('select private.check_staff_change(m, t, t.role, false) from public.staff m, public.staff t where m.id = %L and t.id = %L', pg_temp.id(6), pg_temp.id(n)));
$$;
grant usage on schema private to authenticated;
grant execute on function private.check_staff_change(public.staff, public.staff, public.staff_role, boolean) to authenticated;
select is(pg_temp.off(1), 'P0001: Gus has a job in progress. Try again once it''s finished.', 'with a job on the go his login can''t be turned off');
select is(pg_temp.finish(1, 'b'), 'ok', 'he finishes it');
select is(pg_temp.off(1), 'P0001: Gus has a job in progress. Try again once it''s finished.', 'nor with only paused ones');
select is(pg_temp.as_(6, format('select public.update_staff(%L, %L, %L)', pg_temp.id(1), 'Gus', 'sales')),
  'P0001: Gus has a job in progress. Try again once it''s finished.', 'nor his role changed');
select is(pg_temp.as_(6, format('select public.update_staff(%L, %L, %L)', pg_temp.id(1), 'Guss', 'groomer')), 'ok', 'a rename is fine');
update public.staff set name = 'Gus' where id = pg_temp.id(1);
select is(pg_temp.off(2), 'ok', 'someone with no started job can be turned off');
update public.cars set sold_at = now() where rego = 'P38C01';
select is(pg_temp.as_(6, $$select public.mark_picked_up('P38C01')$$), 'P0001: P38C01 still has a job waiting. Finish or remove it first.', 'a car with a paused job can''t be picked up');
update public.cars set sold_at = null where rego = 'P38C01';
select is(pg_temp.as_(6, $$select public.remove_car('P38C01')$$), 'P0001: P38C01 still has a job waiting. Finish or remove it first.', 'or removed');
select is(pg_temp.send('s', 'Other', 'P38C06', 2, 3), 'ok', 'Sal sends a job to Gil');
select is(pg_temp.start(2, 's'), 'ok', 'who starts it');
select is(pg_temp.send('s2', 'Other', 'P38C07', 2, 3), 'ok', 'and another');
select is(pg_temp.start(2, 's2'), 'ok', 'which pauses it');
select is(pg_temp.cancel(3, 's'), '42501: You are not allowed to do that.', 'Sal can''t cancel a job that was started');
select is(pg_temp.cancel(6, 's'), 'ok', 'a manager can');
select is(pg_temp.job('s'), 'cancelled Gil groomers started', 'and it isn''t paused any more');

-- 3. Handing over. -----------------------------------------------------------------------------------------------------
select is(pg_temp.send('h', 'Groom car', 'P38C08', 1), 'ok', 'a Groom job');
select is(pg_temp.start(1, 'h'), 'ok', 'Gus is on it');
update public.tasks set started_at = now() - interval '20 minutes' where id = pg_temp.j('h');
select is(pg_temp.hand(2, 'h', 2), '42501: You are not allowed to do that.', 'Gil can''t take it over');
select is(pg_temp.hand(3, 'h', 2), '42501: You are not allowed to do that.', 'nor can sales give it to him');
select is(pg_temp.hand(5, 'h', 2), '42501: You are not allowed to do that.', 'nor a department manager, as with Put back');
select is(pg_temp.hand(1, 'h', 4), 'P0001: Pick a groomer who''s on the board, or Any groomer.', 'a Groom job never goes to a mechanic');
select is(pg_temp.hand(1, 'h', 6), 'P0001: Pick a groomer who''s on the board, or Any groomer.', 'or a manager');
select is(pg_temp.hand(1, 'h', 1), 'P0001: That job is already theirs. Pick someone else, or Any.', 'or to himself');
select is(pg_temp.hand(1, 'h', 2, repeat('x', 201)), 'P0001: A note can be up to 200 characters.', 'a long note is refused');
select is(pg_temp.hand(1, 'h', 2, E'  Interior done.\nOutside still to wash. '), 'ok', 'to Gil, with a note');
select is(pg_temp.job('h'), 'queued Gil groomers', 'it waits for Gil, with no start time');
select results_eq(format('select by_id, from_id, to_id, started_at, at, note from public.task_handovers where task_id = %L', pg_temp.j('h')),
  $$select pg_temp.id(1), pg_temp.id(1), pg_temp.id(2), now() - interval '20 minutes', now(), 'Interior done. Outside still to wash.'$$,
  'the handover keeps who, when they started, when and the cleaned note');
select is((select target_staff_id from public.task_log where task_id = pg_temp.j('h') and action = 'handed_over'), pg_temp.id(2), 'the history says who to');
select is(pg_temp.start(2, 'h'), 'ok', 'Gil starts it');
select is((select started_at from public.tasks where id = pg_temp.j('h')), now(), 'and his time starts then');
select is(pg_temp.logged('h'), 'created started handed_over started', 'the history has both');
select is(pg_temp.finish(2, 'h'), 'ok', 'he finishes it');
select is(pg_temp.hand(6, 'h', 1), 'P0001: This task is already over.', 'a finished job can''t be handed over');
select is(pg_temp.hand(6, 'wait', 1), 'P0001: Only a job that has been started can be handed over.', 'nor one nobody started');
select is(pg_temp.hand(6, 'a', null, '  '), 'ok', 'a manager hands Gus''s paused job to Any');
select is(pg_temp.job('a'), 'queued Any groomers', 'any groomer, not either team, for a Groom job');
select is((select note is null and by_id = pg_temp.id(6) and from_id = pg_temp.id(1) and to_id is null from public.task_handovers
           where task_id = pg_temp.j('a')), true, 'from Gus, by the manager, with no note');
select is(pg_temp.claim(4, 'a'), 'P0001: That job is for the groomers.', 'a mechanic still can''t take it');
-- Service stays with the mechanics.
select is(pg_temp.claim(4, 'd'), 'ok', 'Kiz takes the Service job');
select is(pg_temp.hand(4, 'd', 1), 'P0001: Pick a mechanic who''s on the board, or Any mechanic.', 'not to a groomer');
select is(pg_temp.hand(4, 'd', 11), 'ok', 'to Mo');
select is(pg_temp.job('d'), 'queued Mo service', 'it is Mo''s');
-- Move car, Fill tank and Other go to either team.
select is(pg_temp.send('m', 'Move car', 'P38C09', 1), 'ok', 'a Move car job');
select is(pg_temp.start(1, 'm'), 'ok', 'Gus is on it');
select is(pg_temp.hand(1, 'm', 3), 'P0001: Pick a groomer or mechanic who''s on the board, or Any.', 'not to sales');
select is(pg_temp.hand(1, 'm', 4), 'ok', 'to Kiz, a mechanic');
select is(pg_temp.job('m'), 'queued Kiz service', 'it is in the mechanics'' queue');
select is(pg_temp.start(4, 'm'), 'ok', 'Kiz starts it');
select is(pg_temp.hand(4, 'm', null), 'ok', 'and hands it to anyone');
select is(pg_temp.job('m'), 'queued Any service either', 'either team may take it');
select is(pg_temp.edit(6, 'm', null, null, 'Keys in the office'), 'ok', 'an edit that leaves it at Any');
select is(pg_temp.job('m'), 'queued Any service either', 'leaves it for either team');
select is(pg_temp.claim(1, 'm'), 'ok', 'Gus takes it');
select is(pg_temp.job('m'), 'in_progress Gus groomers started', 'into the groomers'' queue');
-- Put back, with the same team rule, for a paused job too.
create function pg_temp.back(p_name text, p_to int) returns text language sql as $$
  select pg_temp.as_(6, format('select public.release_task(%L, %L)', pg_temp.j(p_name), pg_temp.id(p_to)));
$$;
select is(pg_temp.back('m', 4), 'ok', 'a manager puts it back for a mechanic');
select is(pg_temp.job('m'), 'queued Kiz service', 'in the mechanics'' queue');
select is(pg_temp.back('m', null), 'P0001: Only a job in progress can be put back.', 'a waiting job isn''t put back');
select is(pg_temp.start(4, 'm'), 'ok', 'Kiz is on it');
select is(pg_temp.back('m', null), 'ok', 'put back for anyone');
select is(pg_temp.job('m'), 'queued Any service either', 'either team');
select is(pg_temp.job('c'), 'queued Gus groomers started paused', 'Gus still has his paused Fill tank');
select is(pg_temp.back('c', 1), 'ok', 'a paused job is put back for him');
select is(pg_temp.job('c'), 'queued Gus groomers', 'with no start time');
select is((select count(*)::int from public.task_handovers where task_id = pg_temp.j('c')), 0, 'Put back is not a handover');

-- 4. Who may call and read it. -----------------------------------------------------------------------------------------
select is(pg_temp.anon('select public.hand_over(null, null, null)'), '42501: permission denied for function hand_over', 'not signed in: no');
select is(has_function_privilege('service_role', 'public.hand_over(uuid, uuid, text)', 'execute'), false, 'nor the service role');
select is(pg_temp.as_(3, 'select count(*) > 0 from public.task_handovers'), 'true', 'staff read the handovers');
select is(pg_temp.anon('select count(*) from public.task_handovers'), '42501: permission denied for table task_handovers', 'nobody else does');
select is(pg_temp.as_(6, 'delete from public.task_handovers'), '42501: permission denied for table task_handovers', 'and nobody writes them directly');
update public.staff set active = false where id = pg_temp.id(3);
select is(pg_temp.as_(3, 'select count(*) from public.task_handovers'), '0', 'a login turned off reads none');
select is((select count(*)::int from pg_proc where oid in ('private.pause_current(uuid,uuid)'::regprocedure, 'private.lock_taker(uuid,uuid)'::regprocedure)
  and has_function_privilege('authenticated', oid, 'execute')), 0, 'the helpers are private');

select * from finish();
rollback;
