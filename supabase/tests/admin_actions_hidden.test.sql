-- Phase 26: what the admin login did is for the admin only; staff see "Office" where it must still show (Karlos,
-- 8 Dec 2026). pgTAP, run against the local stack only (never live), all inside one transaction that is rolled back.
-- Run with `supabase test db`. (car_notes_for's names are checked in car_notes.test.sql.)
begin;
create extension if not exists pgtap with schema extensions;
set search_path to extensions, public;
select no_plan();

-- Runs p_sql as a signed-in staff member, through the authenticated role like the API does. Returns 'ok', or
-- 'SQLSTATE: message' when it is refused.
create function pg_temp.try_as(p_who uuid, p_sql text) returns text language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_who, 'role', 'authenticated')::text, true);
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

-- The first value p_sql returns, read as that staff member.
create function pg_temp.val_as(p_who uuid, p_sql text) returns text language plpgsql as $$
declare
  v text;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_who, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  execute p_sql into v;
  execute 'reset role';
  return v;
end $$;

-- How many of this test's log rows p_who reads, of those p_actor did.
create function pg_temp.seen(p_who uuid, p_actor uuid) returns int language sql as $$
  select pg_temp.val_as(p_who, format('select count(*) from public.task_log where note = %L and staff_id = %L', 'p26', p_actor))::int;
$$;

insert into auth.users (id, email, created_at) values
  ('cccccccc-2600-4000-8000-000000000001', 'hadmin@groomersbay.test', now()),
  ('cccccccc-2600-4000-8000-000000000002', 'hadmintwo@groomersbay.test', now()),
  ('cccccccc-2600-4000-8000-000000000003', 'hgm@groomersbay.test', now()),
  ('cccccccc-2600-4000-8000-000000000004', 'hmanager@groomersbay.test', now()),
  ('cccccccc-2600-4000-8000-000000000005', 'hsales@groomersbay.test', now()),
  ('cccccccc-2600-4000-8000-000000000006', 'hgroomer@groomersbay.test', now()),
  ('cccccccc-2600-4000-8000-000000000007', 'hgroomertwo@groomersbay.test', now());
insert into public.staff (id, login, name, role, rank) values
  ('cccccccc-2600-4000-8000-000000000001', 'hadmin', 'Karlos', 'admin', 4),
  ('cccccccc-2600-4000-8000-000000000002', 'hadmintwo', 'Kp', 'admin', 4),
  ('cccccccc-2600-4000-8000-000000000003', 'hgm', 'Gee', 'gm', 3),
  ('cccccccc-2600-4000-8000-000000000004', 'hmanager', 'Manny', 'manager', 2),
  ('cccccccc-2600-4000-8000-000000000005', 'hsales', 'Sal', 'sales', 1),
  ('cccccccc-2600-4000-8000-000000000006', 'hgroomer', 'Gus', 'groomer', 0),
  ('cccccccc-2600-4000-8000-000000000007', 'hgroomertwo', 'Ann', 'groomer', 0);
-- j1: the admin's job in progress. j2: queued for the admin. j3: Ann's job in progress.
insert into public.tasks (id, type, created_by, assigned_to, status, started_at) values
  ('dddddddd-2600-4000-8000-000000000001', 'Groom car', 'cccccccc-2600-4000-8000-000000000005', 'cccccccc-2600-4000-8000-000000000001', 'in_progress', now()),
  ('dddddddd-2600-4000-8000-000000000002', 'Groom car', 'cccccccc-2600-4000-8000-000000000005', 'cccccccc-2600-4000-8000-000000000001', 'queued', null),
  ('dddddddd-2600-4000-8000-000000000003', 'Groom car', 'cccccccc-2600-4000-8000-000000000005', 'cccccccc-2600-4000-8000-000000000007', 'in_progress', now());
-- Three rows the admin did, one Gus did, and a PIN reset the general manager did for Gus (a Phase 27 sign-in change).
insert into public.task_log (staff_id, action, task_id, rego, target_staff_id, note) values
  ('cccccccc-2600-4000-8000-000000000001', 'claimed', 'dddddddd-2600-4000-8000-000000000001', 'TAH261', null, 'p26'),
  ('cccccccc-2600-4000-8000-000000000001', 'sorted_myself', null, 'TAH262', null, 'p26'),
  ('cccccccc-2600-4000-8000-000000000001', 'staff_changed', null, null, 'cccccccc-2600-4000-8000-000000000006', 'p26'),
  ('cccccccc-2600-4000-8000-000000000006', 'claimed', 'dddddddd-2600-4000-8000-000000000003', 'TAH263', null, 'p26'),
  ('cccccccc-2600-4000-8000-000000000003', 'pin_reset', null, null, 'cccccccc-2600-4000-8000-000000000006', 'p26');

-- 1. The rule ---------------------------------------------------------------------------------------------------------
select is((select permissive || ' ' || cmd || ' ' || array_to_string(roles, ',') from pg_policies
           where schemaname = 'public' and tablename = 'task_log' and policyname = 'admin actions for admin'),
  'RESTRICTIVE SELECT authenticated', 'a restrictive read rule on task_log, so it only narrows what staff read');

-- 2. What the admin did is for an admin only, the general manager included -------------------------------------------
select is(pg_temp.seen(who, 'cccccccc-2600-4000-8000-000000000001'), 0, label || ' reads nothing the admin did')
from (values ('cccccccc-2600-4000-8000-000000000003'::uuid, 'a general manager'), ('cccccccc-2600-4000-8000-000000000004', 'a manager'),
             ('cccccccc-2600-4000-8000-000000000005', 'sales'), ('cccccccc-2600-4000-8000-000000000006', 'a groomer')) v (who, label);
select is(pg_temp.seen('cccccccc-2600-4000-8000-000000000001', 'cccccccc-2600-4000-8000-000000000001'), 3, 'the admin reads its own rows');
select is(pg_temp.seen('cccccccc-2600-4000-8000-000000000002', 'cccccccc-2600-4000-8000-000000000001'), 3, 'another admin reads them too');
select is(pg_temp.val_as('cccccccc-2600-4000-8000-000000000006',
    $$select count(*) from public.job_history where rego = 'TAH262'$$), '0', 'a groomer''s History has no "sorted it myself" by the admin');
select is(pg_temp.val_as('cccccccc-2600-4000-8000-000000000001',
    $$select count(*) from public.job_history where rego = 'TAH262'$$), '1', 'the admin''s History has it');

-- 3. Everyone else's rows read as before -------------------------------------------------------------------------------
select is(pg_temp.seen(who, 'cccccccc-2600-4000-8000-000000000006'), 1, label || ' still reads what Gus did')
from (values ('cccccccc-2600-4000-8000-000000000001'::uuid, 'the admin'), ('cccccccc-2600-4000-8000-000000000003', 'a general manager'),
             ('cccccccc-2600-4000-8000-000000000004', 'a manager'), ('cccccccc-2600-4000-8000-000000000005', 'sales'),
             ('cccccccc-2600-4000-8000-000000000006', 'a groomer')) v (who, label);
-- Phase 27's rule still holds: a sign-in change is for a general manager and the admin.
select is(pg_temp.seen(who, 'cccccccc-2600-4000-8000-000000000003'), want, label || ' and a PIN reset the general manager did')
from (values ('cccccccc-2600-4000-8000-000000000001'::uuid, 1, 'the admin'), ('cccccccc-2600-4000-8000-000000000003', 1, 'a general manager'),
             ('cccccccc-2600-4000-8000-000000000004', 0, 'not a manager'), ('cccccccc-2600-4000-8000-000000000006', 0, 'not a groomer')) v (who, want, label);
select is((select count(*)::int from pg_policies where schemaname = 'public' and tablename = 'task_log'
           and policyname = 'sign-in changes for gm and admin' and permissive = 'RESTRICTIVE'), 1, 'Phase 27''s rule is still there');

-- 4. A claim refused for a job the admin has says Office, unless the caller is an admin ------------------------------
select is(pg_temp.try_as('cccccccc-2600-4000-8000-000000000006', $$select public.claim_task('dddddddd-2600-4000-8000-000000000001')$$),
  'P0001: Office''s already on it.', 'a groomer is told Office is on the admin''s job');
select is(pg_temp.try_as('cccccccc-2600-4000-8000-000000000006', $$select public.claim_task('dddddddd-2600-4000-8000-000000000002')$$),
  'P0001: That job is for Office.', 'and that a job queued for the admin is for Office');
select is(pg_temp.try_as('cccccccc-2600-4000-8000-000000000006', $$select public.claim_task('dddddddd-2600-4000-8000-000000000003')$$),
  'P0001: Ann''s already on it.', 'another groomer is still named');
select is(pg_temp.try_as('cccccccc-2600-4000-8000-000000000002', $$select public.claim_task('dddddddd-2600-4000-8000-000000000001')$$),
  'P0001: Karlos''s already on it.', 'an admin is told the admin''s name');
select is(pg_temp.try_as('cccccccc-2600-4000-8000-000000000002', $$select public.claim_task('dddddddd-2600-4000-8000-000000000002')$$),
  'P0001: That job is for Karlos.', 'and whose a queued job is');
select is((select count(*)::int from public.task_log where task_id in ('dddddddd-2600-4000-8000-000000000001', 'dddddddd-2600-4000-8000-000000000002')
           and action = 'claimed' and staff_id <> 'cccccccc-2600-4000-8000-000000000001'), 0, 'no refused claim was logged');

select * from finish();
rollback;
