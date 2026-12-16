-- Phase 36: History on live (20261223000300_job_history.sql). Who reads public.job_history, that the hidden admin's
-- rows stay hidden as before, and that the new columns carry the right values for each job type. pgTAP, run against
-- the local stack only (never live), all inside one transaction that is rolled back.
begin;
create extension if not exists pgtap with schema extensions;
set search_path to extensions, public;
select no_plan();

create function pg_temp.id(n int) returns uuid language sql immutable as $$
  select ('36300000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid;
$$;
-- Runs p_sql with p_claims through p_role, like the API. Returns the first value, 'ok', or 'SQLSTATE: message'.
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

create temp table job (name text primary key, id uuid);
grant select on job to authenticated;
create function pg_temp.j(p_name text) returns uuid language sql as $$ select id from job where name = p_name; $$;
-- Sends a job with every argument of Phase 36 create_task and keeps its id under p_name. Returns 'ok' or the refusal.
create function pg_temp.send(p_name text, n int, p_type text, p_rego text, p_team text default null,
  p_fuel text default null, p_details text default 'History test', p_yard text default null, p_place text default null,
  p_back text default null, p_back_yard text default null, p_back_place text default null, p_choice text default null)
returns text language plpgsql as $$
declare
  v text := pg_temp.as_(n, format('select public.create_task(%L::public.task_type, %L, %L, null, null, null, %L, null, null, '
    || '%L::public.staff_team, %L, %L, %L, %L, %L, %L)', p_type, p_details, p_rego, p_choice, p_team, p_fuel,
    p_yard, p_place, p_back, p_back_yard, p_back_place));
begin
  if v ~ '^[0-9a-f-]{36}$' then insert into job values (p_name, v::uuid); return 'ok'; end if;
  return v;
end $$;
create function pg_temp.claim(n int, p_name text) returns text language sql as $$
  select pg_temp.as_(n, format('select public.claim_task(%L)', pg_temp.j(p_name)));
$$;
create function pg_temp.finish(n int, p_name text, p_fuel text default null, p_slot text default null,
  p_back_slot text default null) returns text language sql as $$
  select pg_temp.as_(n, format('select public.finish_task(%L::uuid, null, false, %L, %L, %L)', pg_temp.j(p_name), p_fuel,
    p_slot, p_back_slot));
$$;
-- A job's History row as reader n sees it: details and the new columns in one line ('-' for null), or 'no row'.
create function pg_temp.row_as(n int, p_name text) returns text language sql as $$
  select coalesce(nullif(pg_temp.as_(n, format($q$select concat_ws(' | ', kind, coalesce(team::text, '-'),
      coalesce(sender_team::text, '-'), coalesce(fuel, '-'), details, coalesce(move_to_yard, '-'),
      coalesce(move_to_place, '-'), coalesce(back_rego, '-'), coalesce(back_to_yard, '-'), coalesce(back_to_place, '-'),
      coalesce(moved::text, '-')) from public.job_history where id = %L$q$, pg_temp.j(p_name)::text)), 'ok'), 'no row');
$$;

insert into auth.users (id, email, created_at)
select pg_temp.id(i), 'p36hist' || i || '@groomersbay.test', now() from generate_series(1, 8) i;
insert into public.staff (id, login, name, role, rank, team)
select pg_temp.id(i), 'p36hist' || i, n, r::public.staff_role, private.rank_for(r::public.staff_role), t::public.staff_team
from (values (1, 'Gus', 'groomer', 'used_cars'), (2, 'Sal', 'sales', 'new_cars'), (3, 'Kiz', 'mechanic', 'service'),
             (4, 'Tia', 'team_manager', 'service'), (5, 'Manny', 'manager', null), (6, 'Gemma', 'gm', null),
             (7, 'Karlos', 'admin', null), (8, 'Gil', 'groomer', null)) s (i, n, r, t);
insert into public.yards (id, name, sort) values ('p36h-one', 'History test one', 94), ('p36h-two', 'History test two', 93);
insert into public.sections (id, yard_id, name, prefix, row_count, bays_per_row, facing, x, y) values
  ('36300000-0000-4000-8000-0000000000a1', 'p36h-one', 'Test rows', 'A', 1, 10, 'gate', 0, 0),
  ('36300000-0000-4000-8000-0000000000a2', 'p36h-two', 'Test rows', 'B', 1, 10, 'gate', 0, 0);
insert into public.slots (yard_id, code, x, y, vertical, section_id)
select 'p36h-one', 'A1-' || n, (n - 1) * 40, 0, true, '36300000-0000-4000-8000-0000000000a1'::uuid from generate_series(1, 10) n
union all
select 'p36h-two', 'B1-' || n, (n - 1) * 40, 0, true, '36300000-0000-4000-8000-0000000000a2'::uuid from generate_series(1, 10) n;
insert into public.cars (rego, make, colour, yard_id, slot, status)
select 'H36C0' || n, 'Test car', 'Red', 'p36h-one', 'A1-' || n, 'ready' from generate_series(1, 7) n;

-- 1. The view: same rules as before. ----------------------------------------------------------------------------------
select ok((select 'security_invoker=true' = any(reloptions) from pg_class where oid = 'public.job_history'::regclass),
  'still security_invoker, so each reader''s own row rules apply');
select ok(has_table_privilege('authenticated', 'public.job_history', 'select'), 'signed-in people may read it');
select ok(not has_table_privilege('anon', 'public.job_history', 'select'), 'signed-out people may not');
select ok(not has_table_privilege('public', 'public.job_history', 'select'), 'nor may public');
select ok(not has_table_privilege('authenticated', 'public.job_history', 'insert, update, delete'), 'nobody writes through it');
select matches(pg_temp.run(jsonb_build_object('role', 'anon'), 'anon', 'select count(*) from public.job_history'), '^42501: ',
  'a signed-out read is refused');
select is((select string_agg(attname, ',' order by attnum) from pg_attribute
           where attrelid = 'public.job_history'::regclass and attnum > 0 and not attisdropped),
  'id,kind,at,type,rego,asked_by,flagged,details,note,assigned_to,team,sender_team,fuel,move_to_yard,move_to_place,'
  || 'back_rego,back_to_yard,back_to_place,moved', 'the old columns keep their places; the new ones come after');

-- 2. The jobs. --------------------------------------------------------------------------------------------------------
select is(pg_temp.send('fill', 2, 'Fill tank', 'H36C01', p_fuel => 'half'), 'ok', 'Sal (New cars) sends a Fill tank, Half');
select is(pg_temp.claim(1, 'fill'), 'ok', 'Gus takes it');
select is(pg_temp.finish(1, 'fill', p_fuel => 'full'), 'ok', 'and fills it to Full');
select is(pg_temp.send('groom', 2, 'Groom car', 'H36C02', p_fuel => 'half'), 'ok', 'a Groom with the tank too');
select is(pg_temp.claim(1, 'groom'), 'ok', 'taken');
select is(pg_temp.finish(1, 'groom'), 'ok', 'finished with no level picked');
select is(pg_temp.send('service', 2, 'Service', 'H36C03', p_details => 'Replace wiper blades'), 'ok',
  'a Service job to Any mechanic');
select is(pg_temp.claim(3, 'service'), 'ok', 'Kiz, a mechanic, takes it');
select is(pg_temp.finish(3, 'service'), 'ok', 'and finishes it');
select is(pg_temp.send('move', 5, 'Move car', 'H36C04', p_yard => 'p36h-two', p_back => 'H36C05',
  p_back_place => 'Panel shop'), 'ok', 'Manny (no department) sends a Move car with a car to bring back');
select is(pg_temp.claim(1, 'move'), 'ok', 'Gus drives');
select is(pg_temp.finish(1, 'move', p_slot => 'B1-3'), 'ok', 'and parks it in bay B1-3');
select is(pg_temp.send('gone', 2, 'Move car', 'H36C06', p_yard => 'p36h-two'), 'ok', 'a Move car to cancel');
select is(pg_temp.as_(2, format('select public.cancel_task(%L)', pg_temp.j('gone'))), 'ok', 'cancelled');
select is(pg_temp.send('kp', 2, 'Move car', 'H36C07', p_place => 'Car wash'), 'ok', 'a Move car the admin will drive');
select is(pg_temp.claim(7, 'kp'), 'ok', 'the admin takes it');
select is(pg_temp.finish(7, 'kp'), 'ok', 'and drives it to the car wash');
select is(pg_temp.send('self-sal', 2, 'Other', 'H36S01', p_choice => 'self'), 'ok', 'Sal sorts one himself');
select is(pg_temp.send('self-kp', 7, 'Other', 'H36S02', p_choice => 'self'), 'ok', 'and so does the admin');

-- 3. The values each job type carries. --------------------------------------------------------------------------------
select is(pg_temp.row_as(1, 'fill'), 'done | groomers | new_cars | full | History test | - | - | - | - | - | -',
  'Fill tank: the queue, the sender''s department and what the tank was filled to');
select is(pg_temp.row_as(1, 'groom'), 'done | groomers | new_cars | half | History test | - | - | - | - | - | -',
  'Groom with the tank too: what was asked');
select is(pg_temp.row_as(1, 'service'), 'done | service | new_cars | - | Replace wiper blades | - | - | - | - | - | -',
  'Service: the mechanics'' queue and its Job details');
select is(pg_temp.row_as(1, 'move'),
  'done | groomers | - | - | History test | p36h-two | - | H36C05 | - | Panel shop | {"History test two, row 1, bay 3","Panel shop"}',
  'Move car: no department for the sender, both destinations, and where each car went (the bay Gus picked)');
select is(pg_temp.row_as(1, 'gone'), 'cancelled | groomers | new_cars | - | History test | p36h-two | - | - | - | - | -',
  'a cancelled Move car says where it was to go, and nothing moved');
select is(pg_temp.row_as(7, 'kp'), 'done | groomers | new_cars | - | History test | - | Car wash | - | - | - | {"Car wash"}',
  'the admin reads where the car it drove went');

-- 4. Each role reads it; the hidden admin's rows are hidden as before. ------------------------------------------------
select is(pg_temp.as_(n, $$select count(*) from public.job_history where rego like 'H36C0%'$$), '6', label || ' reads every job')
from (values (1, 'a groomer'), (8, 'a groomer with no department'), (2, 'sales'), (3, 'a mechanic'),
             (4, 'a department manager'), (5, 'a branch manager'), (6, 'the general manager'), (7, 'the admin')) v (n, label);
select is(pg_temp.row_as(n, 'move'), pg_temp.row_as(1, 'move'), label || ' reads the same Move car row')
from (values (2, 'sales'), (4, 'a department manager'), (6, 'the general manager'), (7, 'the admin')) v (n, label);
select is(pg_temp.as_(n, format('select moved::text from public.job_history where id = %L', pg_temp.j('kp')::text)), '{""}',
  label || ' sees the admin''s job but not its car_moved row (as the app shows it: where it was to go)')
from (values (1, 'a groomer'), (2, 'sales'), (6, 'the general manager')) v (n, label);
select is(pg_temp.as_(n, $$select count(*) from public.job_history where rego = 'H36S02'$$), '0',
  label || ' still doesn''t see the admin''s "sorted it myself"')
from (values (1, 'a groomer'), (4, 'a department manager'), (6, 'the general manager')) v (n, label);
select is(pg_temp.as_(7, $$select count(*) from public.job_history where rego = 'H36S02'$$), '1', 'the admin does');
select is(pg_temp.as_(1, $$select concat_ws(' | ', kind, coalesce(team::text, '-'), coalesce(sender_team::text, '-'),
    coalesce(fuel, '-'), coalesce(moved::text, '-')) from public.job_history where rego = 'H36S01'$$),
  'sorted_myself | - | - | - | -', 'a "sorted it myself" row has nothing in the new columns');

select * from finish();
rollback;
