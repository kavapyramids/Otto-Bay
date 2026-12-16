-- Phase 37: moving a car on the Map (20261224000000_move_car.sql). Every role moves a car; a stale screen, a taken bay
-- and a picked-up car are refused; a real move is logged once and nothing else about the car changes. pgTAP, local
-- stack only (never live), all in one transaction that is rolled back.
begin;
create extension if not exists pgtap with schema extensions;
set search_path to extensions, public;
select no_plan();

create function pg_temp.id(n int) returns uuid language sql immutable as $$
  select ('37a00000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid;
$$;
create function pg_temp.run(p_claims jsonb, p_role text, p_sql text) returns text language plpgsql as $$
begin
  perform set_config('request.jwt.claims', p_claims::text, true);
  execute 'set local role ' || p_role;
  begin
    execute p_sql;
  exception when others then
    execute 'reset role';
    return sqlstate || ': ' || sqlerrm;
  end;
  execute 'reset role';
  return 'ok';
end $$;
-- Person n moves a car ("yard/bay", or null for not in a yard).
create function pg_temp.move(n int, p_rego text, p_from text, p_to text, p_extra jsonb default '{}') returns text
language sql as $$
  select pg_temp.run(jsonb_build_object('sub', pg_temp.id(n), 'role', 'authenticated') || p_extra, 'authenticated',
    format('select public.move_car(%L, %L, %L, %L, %L)', p_rego, split_part(p_from, '/', 1), split_part(p_from, '/', 2),
      split_part(p_to, '/', 1), split_part(p_to, '/', 2)));
$$;
create function pg_temp.at(p_rego text) returns text language sql as $$
  select coalesce((select coalesce(yard_id || '/' || slot, 'no yard') from public.cars where rego = p_rego), 'gone');
$$;
create function pg_temp.logged(p_rego text) returns text language sql as $$
  select coalesce(string_agg(action || ' ' || coalesce(note, '-'), '; ' order by id), 'nothing')
  from public.task_log where rego = p_rego;
$$;

insert into auth.users (id, email, created_at)
select pg_temp.id(i), 'p37a' || i || '@groomersbay.test', now() - interval '1 day' from generate_series(1, 7) i;
insert into public.staff (id, login, name, role, rank, team)
select pg_temp.id(i), 'p37a' || i, n, r::public.staff_role, private.rank_for(r::public.staff_role), t::public.staff_team
from (values (1, 'Gus', 'groomer', 'used_cars'), (2, 'Kiz', 'mechanic', 'service'), (3, 'Sal', 'sales', 'new_cars'),
             (4, 'Una', 'team_manager', 'used_cars'), (5, 'Manny', 'manager', null), (6, 'Gemma', 'gm', null),
             (7, 'Karlos', 'admin', null)) s (i, n, r, t);
insert into public.yards (id, name, sort) values ('mv-a', 'Move yard A', 96), ('mv-b', 'Move yard B', 97);
insert into public.slots (yard_id, code, x, y, vertical)
select y, 'R1-' || n, n * 40, 0, true from unnest(array['mv-a', 'mv-b']) y, generate_series(1, 10) n;
insert into public.cars (rego, make, colour, status, yard_id, slot, changed_at)
select 'P37C' || i, 'Test car', 'Red', 'needs_groom', 'mv-a', 'R1-' || i, now() - interval '1 day' from generate_series(1, 7) i;
insert into public.cars (rego, make, colour, status, changed_at, body_type, unavailable, sold_at, new_or_used)
values ('P37FULL', 'Test ute', 'Blue', 'ready', now() - interval '1 day', 'ute', true, now() - interval '2 days', 'used');
insert into public.cars (rego, make, colour, status, registered, stock_no, yard_id, slot)
values ('P37S1', 'Test van', 'White', 'ready', false, 'P37S1', 'mv-a', 'R1-8');
insert into public.cars (rego, make, colour, status, sold_at, picked_up_at)
values ('P37GONE', 'Test car', 'Red', 'ready', now(), now());

-- 1. Who may run it. ---------------------------------------------------------------------------------------------------
select function_privs_are('public', 'move_car', array['text', 'text', 'text', 'text', 'text'], r, p, r || ' and move_car')
from (values ('authenticated', array['EXECUTE']), ('anon', array[]::text[]), ('service_role', array[]::text[])) v (r, p);
select ok((select prosecdef and proconfig = array['search_path=""']
    and not exists (select 1 from aclexplode(proacl) a where a.grantee = 0)
  from pg_proc where oid = 'public.move_car(text,text,text,text,text)'::regprocedure),
  'it runs as its owner with an empty search_path, and PUBLIC has no right to it');
select is(pg_temp.run(jsonb_build_object('role', r), r, $$select public.move_car('P37C1', 'mv-a', 'R1-1', 'mv-a', 'R1-9')$$),
  '42501: permission denied for function move_car', r || ' is refused') from unnest(array['anon', 'service_role']) r;
select is(pg_temp.move(99, 'P37C1', 'mv-a/R1-1', 'mv-a/R1-9'), '42501: You are not signed in as a staff member.',
  'someone with no staff row is refused');
select is(pg_temp.move(1, 'P37C1', 'mv-a/R1-1', 'mv-a/R1-9', '{"session_id": "cccccccc-3700-4000-8000-0000000000ee"}'),
  '42501: You are not signed in as a staff member.', 'an ended session is refused');
update public.staff set active = false where id = pg_temp.id(1);
select is(pg_temp.move(1, 'P37C1', 'mv-a/R1-1', 'mv-a/R1-9'), '42501: This login is turned off. Ask Tracy or RJ.',
  'a turned-off login is refused');
update public.staff set active = true where id = pg_temp.id(1);
select is(pg_temp.at('P37C1') || ', ' || pg_temp.logged('P37C1'), 'mv-a/R1-1, nothing', 'none of those moved or logged anything');

-- 2. Every role moves a car, here to the other yard, and each move is logged once, by them. --------------------------
select is(pg_temp.move(i, 'P37C' || i, 'mv-a/R1-' || i, 'mv-b/R1-' || i), 'ok', 'a ' || s.role || ' moves a car to another yard')
from generate_series(1, 7) i join public.staff s on s.id = pg_temp.id(i) order by i;
select is(pg_temp.at('P37C' || i) || ', ' || pg_temp.logged('P37C' || i), 'mv-b/R1-' || i || ', car_moved Move yard B, row 1, bay ' || i,
  'car ' || i || ' is there, logged once') from generate_series(1, 7) i;
select is((select count(*)::int from public.task_log l where l.rego like 'P37C%'
           and l.staff_id = pg_temp.id(right(l.rego, 1)::int)), 7, 'each by the person who moved it');
select ok((select bool_and(changed_at = now()) from public.cars where rego like 'P37C%'), 'and changed_at is now');

-- 3. In its own yard, into a yard and out of one; nothing else about the car changes. ----------------------------------
select is(pg_temp.move(1, ' p37c1 ', 'mv-b/R1-1', 'mv-b/R1-10'), 'ok', 'a move inside one yard, the rego typed loosely');
select is(pg_temp.at('P37C1'), 'mv-b/R1-10', 'it moved');
create temp table was as select to_jsonb(c) - array['yard_id', 'slot', 'changed_at'] as car from public.cars c where rego = 'P37FULL';
select is(pg_temp.move(1, 'P37FULL', null, 'mv-a/R1-1'), 'ok', 'a car that was not in a yard goes into a bay');
select is(pg_temp.logged('P37FULL'), 'car_moved Move yard A, row 1, bay 1', 'logged as a move');
select is(pg_temp.move(1, 'P37FULL', 'mv-a/R1-1', null), 'ok', 'and can be taken out of its yard');
select is(pg_temp.at('P37FULL') || ', ' || pg_temp.logged('P37FULL'), 'no yard, car_moved Move yard A, row 1, bay 1; car_saved -',
  'logged as edit_car logs it');
select is((select to_jsonb(c) - array['yard_id', 'slot', 'changed_at'] from public.cars c where rego = 'P37FULL'),
  (select car from was), 'its status, Sold, Unavailable and details are untouched');

-- 4. No real change: nothing written, nothing logged. ------------------------------------------------------------------
update public.cars set changed_at = now() - interval '1 day' where rego in ('P37C2', 'P37FULL');
create temp table before4 as select count(*) as logs from public.task_log;
select is(pg_temp.move(1, 'P37C2', 'mv-b/R1-2', 'mv-b/R1-2'), 'ok', 'moving a car to its own bay is fine');
select is(pg_temp.move(1, 'P37FULL', null, null), 'ok', 'and so is no yard to no yard');
select is((select count(*) from public.task_log), (select logs from before4), 'but neither logs anything');
select ok((select bool_and(changed_at < now()) from public.cars where rego in ('P37C2', 'P37FULL')), 'or touches changed_at');

-- 5. Every refusal, each leaving the cars and the log as they were. ------------------------------------------------------
create temp table before5 as select (select jsonb_agg(to_jsonb(c) order by rego) from public.cars c) as cars,
  (select count(*) from public.task_log) as logs;
select is(pg_temp.move(1, 'P37C3', 'mv-a/R1-3', 'mv-a/R1-9'), 'P0001: P37C3 has moved since. Look again.', 'the screen''s yard is stale');
select is(pg_temp.move(1, 'P37C3', 'mv-b/R1-9', 'mv-a/R1-9'), 'P0001: P37C3 has moved since. Look again.', 'or its bay');
select is(pg_temp.move(1, 'P37C3', null, 'mv-a/R1-9'), 'P0001: P37C3 has moved since. Look again.', 'or it showed it in no yard');
select is(pg_temp.move(1, 'P37FULL', 'mv-a/R1-1', 'mv-a/R1-9'), 'P0001: P37FULL has moved since. Look again.', 'or in a yard it has left');
select is(pg_temp.move(1, 'P37C3', 'mv-a/R1-3', 'mv-b/R1-3'), 'P0001: P37C3 has moved since. Look again.',
  'stale is refused even when the car is already where it is being sent');
select is(pg_temp.move(1, 'P37S1', 'mv-a/R1-9', 'mv-a/R1-10'), 'P0001: Stock P37S1 has moved since. Look again.', 'a stock car is named as one');
select is(pg_temp.move(1, 'P37C3', 'mv-b/R1-3', 'mv-b/R1-4'), 'P0001: Slot R1-4 is taken by P37C4.', 'a taken bay is refused, not swapped');
select is(pg_temp.move(1, 'P37C3', 'mv-b/R1-3', 'mv-b/Z9-9'), 'P0001: No slot Z9-9 in yard mv-b.', 'a bay that does not exist');
select is(pg_temp.move(1, 'P37C3', 'mv-b/R1-3', 'mv-x/R1-3'), 'P0001: No slot R1-3 in yard mv-x.', 'a yard that does not exist');
select is(pg_temp.run(jsonb_build_object('sub', pg_temp.id(1), 'role', 'authenticated'), 'authenticated', q),
  'P0001: A parked car needs both a yard and a slot.', 'a yard and a bay go together')
from unnest(array[$$select public.move_car('P37C3', 'mv-b', 'R1-3', 'mv-b', null)$$,
                  $$select public.move_car('P37C3', 'mv-b', 'R1-3', null, 'R1-9')$$]) q;
select is(pg_temp.move(1, 'P37GONE', null, 'mv-a/R1-9'), 'P0001: P37GONE has been picked up.', 'a picked-up car');
select is(pg_temp.move(1, 'NOSUCH', null, 'mv-a/R1-9'), 'P0001: Unknown car: NOSUCH', 'a car that does not exist');
select is(pg_temp.move(1, null, null, 'mv-a/R1-9'), 'P0001: Unknown car: ', 'or no car');
select is((select jsonb_agg(to_jsonb(c) order by rego) from public.cars c), (select cars from before5), 'no refusal changed a car');
select is((select count(*) from public.task_log), (select logs from before5), 'or logged anything');

-- 6. A bay taken between the check and the write: the unique key refuses it, in words. check_bay is made to see
-- nothing, for this transaction only.
create or replace function private.check_bay(p_rego text, p_yard text, p_slot text) returns void
language plpgsql stable set search_path = '' as $$ begin return; end $$;
select is(pg_temp.move(1, 'P37C3', 'mv-b/R1-3', 'mv-b/R1-4'), 'P0001: Slot R1-4 was just taken. Pick another bay.',
  'a bay someone took a moment ago');
select is(pg_temp.at('P37C3') || ' ' || pg_temp.at('P37C4'), 'mv-b/R1-3 mv-b/R1-4', 'both cars stay put');

select * from finish();
rollback;
