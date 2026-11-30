-- Phase 18: a car's body type (null = use the guess), saved through save_car. pgTAP, run against the local stack only
-- (never live), all inside one transaction that is rolled back. Run with `supabase test db`.
begin;
create extension if not exists pgtap with schema extensions;
set search_path to extensions, public;
select no_plan();

-- Runs p_sql as p_who through the authenticated role like the API does. Returns 'ok', or 'SQLSTATE: message'.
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

create function pg_temp.try_anon(p_sql text) returns text language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '{"role": "anon"}', true);
  execute 'set local role anon';
  begin
    execute p_sql;
  exception when others then
    execute 'reset role';
    return sqlstate || ': ' || sqlerrm;
  end;
  execute 'reset role';
  return 'ok';
end $$;

create function pg_temp.body(p_rego text) returns text language sql as $$
  select coalesce(body_type, '(null)') from public.cars where rego = p_rego;
$$;

insert into auth.users (id, email, created_at) values
  ('cccccccc-1800-4000-8000-000000000001', 'bgroomer@groomersbay.test', now()),
  ('cccccccc-1800-4000-8000-000000000002', 'badmin@groomersbay.test', now()),
  ('cccccccc-1800-4000-8000-000000000003', 'bsales@groomersbay.test', now()),
  ('cccccccc-1800-4000-8000-000000000004', 'bmanager@groomersbay.test', now()),
  ('cccccccc-1800-4000-8000-000000000005', 'bgm@groomersbay.test', now());
insert into public.staff (id, login, name, role, rank) values
  ('cccccccc-1800-4000-8000-000000000001', 'bgroomer', 'Gus', 'groomer', 0),
  ('cccccccc-1800-4000-8000-000000000002', 'badmin', 'Kp', 'admin', 4),
  ('cccccccc-1800-4000-8000-000000000003', 'bsales', 'Sal', 'sales', 1),
  ('cccccccc-1800-4000-8000-000000000004', 'bmanager', 'Manny', 'manager', 2),
  ('cccccccc-1800-4000-8000-000000000005', 'bgm', 'Gee', 'gm', 3);

-- The column and its check.
select has_column('public', 'cars', 'body_type', 'cars has a body_type column');
select col_type_is('public', 'cars', 'body_type', 'text', 'body_type is text');
select col_is_null('public', 'cars', 'body_type', 'body_type can be null (use the guess)');
select col_hasnt_default('public', 'cars', 'body_type', 'body_type has no default, so a car starts on the guess');
select is((select count(*)::int from public.cars where body_type is not null), 0, 'every existing car starts on the guess');
select lives_ok($$insert into public.cars (rego, make, colour, body_type) values ('TBT001', 'Test car', 'Red', 'people_mover')$$,
  'the check takes one of the six values');
select throws_ok($$insert into public.cars (rego, make, colour, body_type) values ('TBT002', 'Test car', 'Red', 'wagon')$$,
  '23514', null, 'the check refuses anything else');
select throws_ok($$insert into public.cars (rego, make, colour, body_type) values ('TBT003', 'Test car', 'Red', 'SUV')$$,
  '23514', null, 'the check is exact (lower case only)');

-- One save_car, with the new argument; the 7-argument form is gone.
select is((select count(*)::int from pg_proc where oid::regprocedure::text like 'save_car(%'), 1, 'only one save_car exists');
select has_function('public', 'save_car', array['text', 'text', 'text', 'text', 'text', 'boolean', 'text', 'text'],
  'save_car takes the body type as an 8th argument');
select hasnt_function('public', 'save_car', array['text', 'text', 'text', 'text', 'text', 'boolean', 'text'],
  'the 7-argument save_car is gone');
select is_definer('public', 'save_car', array['text', 'text', 'text', 'text', 'text', 'boolean', 'text', 'text'],
  'save_car runs as its owner');
select function_privs_are('public', 'save_car', array['text', 'text', 'text', 'text', 'text', 'boolean', 'text', 'text'],
  'authenticated', array['EXECUTE'], 'signed-in staff can run save_car');
select function_privs_are('public', 'save_car', array['text', 'text', 'text', 'text', 'text', 'boolean', 'text', 'text'],
  'anon', array[]::text[], 'signed-out visitors cannot run save_car');
select is(pg_temp.try_anon($$select public.save_car('TBT010', 'Test car', 'Red')$$),
  '42501: permission denied for function save_car', 'a signed-out call is refused');

-- Who may add and edit cars: unchanged (groomers and the admin; nobody else).
select is(pg_temp.try_as('cccccccc-1800-4000-8000-000000000001',
  $$select public.save_car('TBT011', 'Ford Ranger', 'White', null, null, true, null, 'ute')$$), 'ok', 'a groomer adds a car with a body type');
select is(pg_temp.body('TBT011'), 'ute', 'the body type is stored');
select is(pg_temp.try_as('cccccccc-1800-4000-8000-000000000002',
  $$select public.save_car('TBT012', 'Test car', 'Blue', null, null, true, null, 'van')$$), 'ok', 'the admin adds a car with a body type');
select is(pg_temp.body('TBT012'), 'van', 'the admin''s body type is stored');
select is(pg_temp.try_as('cccccccc-1800-4000-8000-000000000003',
  $$select public.save_car('TBT013', 'Test car', 'Blue', null, null, true, null, 'van')$$),
  '42501: You are not allowed to do that.', 'sales cannot add a car');
select is(pg_temp.try_as('cccccccc-1800-4000-8000-000000000004',
  $$select public.save_car('TBT011', 'Ford Ranger', 'White', null, null, false, null, 'sedan')$$),
  '42501: You are not allowed to do that.', 'a manager cannot edit a car');
select is(pg_temp.try_as('cccccccc-1800-4000-8000-000000000005',
  $$select public.save_car('TBT011', 'Ford Ranger', 'White', null, null, false, null, 'sedan')$$),
  '42501: You are not allowed to do that.', 'a general manager cannot edit a car');
select is(pg_temp.body('TBT011'), 'ute', 'a refused edit changes nothing');
select is(pg_temp.try_as('cccccccc-1800-4000-8000-000000000003',
  $$select public.save_car('TBT011', 'Ford Ranger', 'White', null, null, false, null, 'wagon')$$),
  '42501: You are not allowed to do that.', 'someone who may not edit cars hears that first, before any check on the value');

-- Editing: a new value replaces the old, null goes back to the guess, and the old call shape still works.
select is(pg_temp.try_as('cccccccc-1800-4000-8000-000000000001',
  $$select public.save_car('TBT011', 'Ford Ranger', 'White', null, null, false, null, 'suv')$$), 'ok', 'a groomer corrects the body type');
select is(pg_temp.body('TBT011'), 'suv', 'the correction is stored');
select is(pg_temp.try_as('cccccccc-1800-4000-8000-000000000001',
  $$select public.save_car('TBT011', 'Ford Ranger', 'White', null, null, false, null, null)$$), 'ok', 'a groomer goes back to the guess');
select is(pg_temp.body('TBT011'), '(null)', 'null is stored, meaning the guess');
select is(pg_temp.try_as('cccccccc-1800-4000-8000-000000000001',
  $$select public.save_car('TBT014', 'Test car', 'Red')$$), 'ok', 'a call without the body type still saves');
select is(pg_temp.body('TBT014'), '(null)', 'and the car is on the guess');
select is(pg_temp.try_as('cccccccc-1800-4000-8000-000000000001',
  $$select public.save_car(p_rego => 'TBT015', p_make => 'Test car', p_colour => 'Red', p_is_new => true, p_body_type => 'hatch')$$),
  'ok', 'named arguments, as the API sends them');
select is(pg_temp.body('TBT015'), 'hatch', 'the named body type is stored');

-- A bad value is refused in words that reach the screen (22023), and nothing changes.
select is(pg_temp.try_as('cccccccc-1800-4000-8000-000000000001',
  $$select public.save_car('TBT015', 'Test car', 'Red', null, null, false, null, 'wagon')$$),
  '22023: Pick a body type from the list.', 'a body type not in the list is refused');
select is(pg_temp.try_as('cccccccc-1800-4000-8000-000000000001',
  $$select public.save_car('TBT015', 'Test car', 'Red', null, null, false, null, '')$$),
  '22023: Pick a body type from the list.', 'an empty body type is refused (null means the guess)');
select is(pg_temp.try_as('cccccccc-1800-4000-8000-000000000001',
  $$select public.save_car('TBT016', 'Test car', 'Red', null, null, true, null, 'Hatch')$$),
  '22023: Pick a body type from the list.', 'a value in the wrong case is refused');
select is(pg_temp.body('TBT015'), 'hatch', 'a refused save changes nothing');
select is((select count(*)::int from public.cars where rego = 'TBT016'), 0, 'a refused new car is not added');

-- The other refusals still come first or still work as before.
select is(pg_temp.try_as('cccccccc-1800-4000-8000-000000000001',
  $$select public.save_car('TBT015', 'Test car', 'Red', null, null, true, null, 'van')$$),
  'P0001: Rego already exists', 'adding a rego that exists is still refused');
select is(pg_temp.body('TBT015'), 'hatch', 'and keeps its body type');
select is((select count(*)::int from public.task_log where rego like 'TBT01%' and action = 'car_saved'), 6,
  'each saved car is logged once, refusals are not');

select * from finish();
rollback;
