-- Phase 35 review fix (20261222000200_remove_car_flags.sql): Remove car refuses an Unavailable car for anyone who may
-- not clear the flag, so a groomer can't clear Unavailable by removing the car and adding it again. pgTAP, run against
-- the local stack only (never live), all inside one transaction that is rolled back.
begin;
create extension if not exists pgtap with schema extensions;
set search_path to extensions, public;
select plan(22);

-- Runs p_sql as p_who through the authenticated role, like the API. Returns 'ok' or 'SQLSTATE: message'.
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
create function pg_temp.gus(p_sql text) returns text language sql as $$
  select pg_temp.try_as('35100000-0000-4000-8000-000000000001', p_sql);
$$;
create function pg_temp.sal(p_sql text) returns text language sql as $$
  select pg_temp.try_as('35100000-0000-4000-8000-000000000002', p_sql);
$$;

insert into auth.users (id, email, created_at)
select ('35100000-0000-4000-8000-00000000000' || i)::uuid, 'p35rstaff' || i || '@groomersbay.test', now() from generate_series(1, 6) i;
insert into public.staff (id, login, name, role, rank, team)
select ('35100000-0000-4000-8000-00000000000' || i)::uuid, 'p35rstaff' || i, n, r::public.staff_role,
       private.rank_for(r::public.staff_role), t::public.staff_team
from (values (1, 'Gus', 'groomer', null), (2, 'Sal', 'sales', null), (3, 'Tia', 'team_manager', 'new_cars'),
             (4, 'Manny', 'manager', null), (5, 'Gemma', 'gm', null), (6, 'Karlos', 'admin', null)) s (i, n, r, t);

-- U0n: Unavailable cars, one for each person; S01: Sold and Unavailable; S02: Sold; F01: no flag; 40501: a stock car.
insert into public.cars (rego, make, colour, unavailable, sold_at, registered, stock_no) values
  ('P35U01', 'Test car', 'Red', true, null, true, null), ('P35U02', 'Test car', 'Red', true, null, true, null),
  ('P35U03', 'Test car', 'Red', true, null, true, null), ('P35U04', 'Test car', 'Red', true, null, true, null),
  ('P35U05', 'Test car', 'Red', true, null, true, null), ('P35U06', 'Test car', 'Red', true, null, true, null),
  ('P35S01', 'Test car', 'Red', true, now(), true, null), ('P35S02', 'Test car', 'Red', false, now(), true, null),
  ('P35F01', 'Test car', 'Red', false, null, true, null), ('40501', 'Test car', 'Red', true, null, false, '40501');

-- A groomer can't remove an Unavailable car.
select is(pg_temp.gus($$select public.remove_car('p35u01')$$),
  '42501: P35U01 is unavailable. Ask sales or a manager to remove it.', 'a groomer can''t remove an Unavailable car');
select is(pg_temp.gus($$select public.remove_car('P35U01', 'Gone to auction')$$),
  '42501: P35U01 is unavailable. Ask sales or a manager to remove it.', 'not with a note either');
select ok(exists (select 1 from public.cars where rego = 'P35U01' and unavailable), 'the car stays, still Unavailable');
select is((select count(*)::int from public.task_log where rego = 'P35U01'), 0, 'nothing is logged');
select is((select count(*)::int from public.car_notes where rego = 'P35U01'), 0, 'and the note isn''t kept');
select is(pg_temp.gus($$select public.remove_car('40501')$$),
  '42501: Stock 40501 is unavailable. Ask sales or a manager to remove it.', 'a stock car is named by its stock number');

-- The sold refusal is unchanged, and comes first.
select is(pg_temp.gus($$select public.remove_car('P35S01')$$), 'P0001: P35S01 is sold. Mark it picked up instead.',
  'a car that is Sold and Unavailable gets the sold words');
select is(pg_temp.gus($$select public.remove_car('P35S02')$$), 'P0001: P35S02 is sold. Mark it picked up instead.',
  'a groomer still can''t remove a sold car');
select is(pg_temp.sal($$select public.remove_car('P35S02')$$), 'P0001: P35S02 is sold. Mark it picked up instead.',
  'nor can sales');

-- Those who may clear the flag remove an Unavailable car.
select is(pg_temp.try_as(('35100000-0000-4000-8000-00000000000' || n)::uuid, format($$select public.remove_car(%L)$$, 'P35U0' || n)),
  'ok', l || ' removes an Unavailable car')
from (values (2, 'sales'), (3, 'a team manager'), (4, 'a branch manager'), (5, 'a general manager'), (6, 'the admin')) v (n, l)
order by n;
select is((select count(*)::int from public.cars where rego in ('P35U02', 'P35U03', 'P35U04', 'P35U05', 'P35U06')), 0,
  'and those cars are gone');

-- A groomer still removes a car with no flag.
select is(pg_temp.gus($$select public.remove_car('P35F01')$$), 'ok', 'a groomer removes a car with no flag');
select is((select count(*)::int from public.cars where rego = 'P35F01'), 0, 'and it is gone');

-- Who may run it, and how it runs.
select ok(not exists (select 1 from pg_proc p, aclexplode(p.proacl) a
                      where p.oid = 'public.remove_car(text, text)'::regprocedure and a.grantee = 0),
  'PUBLIC can''t run remove_car');
select is(has_function_privilege(r, 'public.remove_car(text, text)', 'execute'), r = 'authenticated',
  r || case when r = 'authenticated' then ' can' else ' can''t' end || ' run remove_car')
from unnest(array['anon', 'authenticated', 'service_role']) r order by r;
select ok((select prosecdef and proconfig = array['search_path=""'] from pg_proc
           where oid = 'public.remove_car(text, text)'::regprocedure),
  'remove_car runs as its owner with an empty search_path');

select * from finish();
rollback;
