-- Phase 34, slice 1: teams and team managers (20261221000000_team_manager_enum.sql, 20261221000100_teams.sql,
-- docs/handoffs/phase-34.md). pgTAP, run against the local stack only (never live), all inside one transaction that
-- is rolled back. Run with `supabase test db`, or:
--   docker exec -i supabase_db_groomers-bay psql -U postgres -v ON_ERROR_STOP=1 -f - < supabase/tests/teams.test.sql
begin;
create extension if not exists pgtap with schema extensions;
set search_path to extensions, public;
select no_plan();

-- Runs p_sql as the given login, through the authenticated role like the API does. Returns 'ok', or
-- 'SQLSTATE: message' when it is refused.
create function pg_temp.id(n int) returns uuid language sql as $$
  select ('34000000-3400-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid $$;
create function pg_temp.as_(n int, p_sql text) returns text language plpgsql as $$
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', pg_temp.id(n), 'role', 'authenticated')::text, true);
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
-- The test logins (numbers) p_sql returns, read as login n, in order.
create function pg_temp.ids_as(n int, p_sql text) returns int[] language plpgsql as $$
declare
  v int[];
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', pg_temp.id(n), 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  execute 'select coalesce(array_agg(right(x::text, 2)::int order by x), ''{}'') from (' || p_sql || ') q(x)'
    || ' where x::text like ''34000000-3400-%''' into v;
  execute 'reset role';
  return v;
end $$;
create function pg_temp.team(n int) returns text language sql as $$
  select coalesce(team::text, 'none') || ' ' || role || ' ' || rank from public.staff where id = pg_temp.id(n) $$;
create function pg_temp.hx(p text) returns text language sql as $$ select encode(extensions.digest(p, 'sha256'), 'hex') $$;
create function pg_temp.sec(p text) returns text language sql as $$ select rpad(p, 43, 'x') $$;

-- Test logins: 01 Gina (gm), 02 Tracy (manager), 03 Nate (team manager, new cars), 04 Una (team manager, used cars),
-- 05 Sid (sales, new cars), 06 Sue (sales, used cars), 07 Sam (mechanic, service), 08 Sal (sales, no team yet, like every
-- sales person on live today), 09 Rosie (groomer), 10 Kp (admin), 11 Max (a second manager), 12 Gwen (a second gm),
-- 13 Ned (sales, new cars, turned off), 14 Rhea (sales, new cars, a feedback reader), 15 Sean (sales, new cars), 16 Sky
-- (sales, new cars, a new hire with a work email and no password). Sid, Sue and Sean have a PIN and a password of
-- their own.
insert into auth.users (id, email, created_at, encrypted_password, raw_app_meta_data)
select pg_temp.id(n), 'tm' || lpad(n::text, 2, '0') || '@example.com', now(),
       case when n in (5, 6, 15) then extensions.crypt('pin-tm' || n, extensions.gen_salt('bf', 4)) else '' end,
       case when n in (5, 6, 15) then '{"provider":"email","pin_hmac":true}' else '{"provider":"email"}' end::jsonb
from generate_series(1, 16) n;
insert into public.staff (id, login, name, role, rank, active, team)
select pg_temp.id(n), 'tm' || lpad(n::text, 2, '0'), name, role::public.staff_role, private.rank_for(role::public.staff_role),
       active, team::public.staff_team
from (values (1, 'Gina', 'gm', true, null), (2, 'Tracy', 'manager', true, null), (3, 'Nate', 'team_manager', true, 'new_cars'),
             (4, 'Una', 'team_manager', true, 'used_cars'), (5, 'Sid', 'sales', true, 'new_cars'),
             (6, 'Sue', 'sales', true, 'used_cars'), (7, 'Sam', 'mechanic', true, 'service'), (8, 'Sal', 'sales', true, null),
             (9, 'Rosie', 'groomer', true, null), (10, 'Kp', 'admin', true, null), (11, 'Max', 'manager', true, null),
             (12, 'Gwen', 'gm', true, null), (13, 'Ned', 'sales', false, 'new_cars'), (14, 'Rhea', 'sales', true, 'new_cars'),
             (15, 'Sean', 'sales', true, 'new_cars'), (16, 'Sky', 'sales', true, 'new_cars')) v (n, name, role, active, team);
insert into private.feedback_readers (staff_id) values (pg_temp.id(14));
insert into public.staff_emails (staff_id, work_email)
select pg_temp.id(n), 'tm' || n || '@example.com' from unnest(array[2, 3, 4, 5, 6, 7, 8, 14, 15, 16]) n;
insert into private.staff_passwords (staff_id, hash, temporary)
select pg_temp.id(n), extensions.crypt('pw-tm' || n, extensions.gen_salt('bf', 4)), false from unnest(array[1, 2, 3, 5, 6, 15]) n;

-- 1. The new types, column and functions. ------------------------------------------------------------------------------
select enum_has_labels('public', 'staff_team', array['new_cars', 'used_cars', 'service', 'groomers'], 'the four teams');
select ok('team_manager' = any (enum_range(null::public.staff_role)::text[]), 'team_manager is a role');
select col_type_is('public', 'staff', 'team', 'staff_team', 'staff.team is a staff_team');
select col_is_null('public', 'staff', 'team', 'staff.team may be empty (sales people have none yet)');
select is(array[private.rank_for('admin'), private.rank_for('gm'), private.rank_for('manager'),
                private.rank_for('team_manager'), private.rank_for('sales'), private.rank_for('groomer')],
          array[4, 3, 2, 1, 1, 0]::smallint[], 'rank: no stored rank changes; a team manager ranks with sales');
select hasnt_function('public', 'add_staff', array['uuid', 'text', 'text', 'staff_role'], 'the four-argument add_staff is gone');
select ok(has_function_privilege('authenticated', 'public.add_staff(uuid, text, text, public.staff_role, public.staff_team)', 'execute')
          and not has_function_privilege('anon', 'public.add_staff(uuid, text, text, public.staff_role, public.staff_team)', 'execute'),
          'add_staff: signed in only');
select ok(has_function_privilege('authenticated', 'public.set_staff_team(uuid, public.staff_team)', 'execute')
          and not has_function_privilege('anon', 'public.set_staff_team(uuid, public.staff_team)', 'execute'),
          'set_staff_team: signed in only');
select ok(not has_function_privilege(r, f, 'execute'), r || ' can''t execute ' || f)
from (values ('public'), ('anon'), ('service_role')) v (r),
     (values ('public.add_staff(uuid, text, text, public.staff_role, public.staff_team)'),
             ('public.set_staff_team(uuid, public.staff_team)')) w (f);
select ok(not has_function_privilege('authenticated', 'private.manages(public.staff, public.staff)', 'execute')
          and not has_function_privilege('authenticated', 'private.check_team(public.staff_role, public.staff_team)', 'execute')
          and has_function_privilege('authenticated', 'private.manages_id(uuid)', 'execute')
          and not has_function_privilege('anon', 'private.manages_id(uuid)', 'execute'),
          'private helpers: only manages_id (for row-level security) is callable, and only signed in');
select is((select count(*)::int from pg_proc
           where oid in ('public.set_staff_team(uuid, public.staff_team)'::regprocedure,
                         'public.add_staff(uuid, text, text, public.staff_role, public.staff_team)'::regprocedure,
                         'private.manages_id(uuid)'::regprocedure)
             and prosecdef and proconfig = array['search_path=""']), 3,
          'the new definer functions have an empty search path');

-- 2. Who has a team. -----------------------------------------------------------------------------------------------------
-- Phase 36 (departments): there is no Groomers team; a groomer has a department or none (departments.test.sql).
select is((select count(*)::int from public.staff where team = 'groomers'), 0, 'nobody is in the groomers team (Phase 36)');
select is(pg_temp.team(9), 'none groomer 0', 'a groomer added with no team has none (Phase 36)');
select is((select count(*)::int from public.staff where role in ('manager', 'gm', 'admin') and team is not null), 0,
          'no general manager, branch manager or admin has a team');
update public.staff set team = 'new_cars' where id = pg_temp.id(2);
select is(pg_temp.team(2), 'none manager 2', 'a branch manager given a team keeps none');
select throws_ok($$update public.staff set team = 'groomers' where id = '$$ || pg_temp.id(8) || $$'$$, '22023', null,
  'the groomers team is refused (Phase 36)');
select is(pg_temp.team(8), 'none sales 1', 'and the sales person keeps none');
select throws_ok($$insert into public.staff (id, login, name, role, rank) values (gen_random_uuid(), 'tmbad', 'Bad', 'team_manager', 1)$$,
  '23514', null, 'a team manager with no team can''t be saved');
-- Phase 36: a team manager may lead the service department too.
select lives_ok($$update public.staff set team = 'service' where login = 'tm03'$$, 'a team manager can be in the service team (Phase 36)');
update public.staff set team = 'new_cars' where login = 'tm03';

-- 3. Who manages whom. -----------------------------------------------------------------------------------------------
create temp table want (me int, t int);
insert into want select m, t from unnest(array[1, 10, 12]) m, generate_series(1, 16) t where t <> 10;
insert into want select m, t from unnest(array[2, 11]) m, unnest(array[3, 4, 5, 6, 7, 8, 9, 13, 14, 15, 16]) t;
insert into want values (3, 5), (3, 13), (3, 14), (3, 15), (3, 16), (4, 6);
select set_eq(
  $$select right(m.id::text, 2)::int as me, right(t.id::text, 2)::int as t from public.staff m, public.staff t
    where m.id::text like '34000000-3400-%' and t.id::text like '34000000-3400-%' and private.manages(m, t)$$,
  'select me, t from want',
  'manages: a gm and the admin everyone but the admin; a branch manager groomers, sales and team managers; a team '
  'manager only the sales people in their own team; groomers and sales nobody');
create function pg_temp.no_team_manages() returns int language plpgsql as $$
declare
  m public.staff;
begin
  select * into m from public.staff where id = pg_temp.id(3);
  m.team := null;
  return (select count(*) from public.staff t where private.manages(m, t));
end $$;
select is(pg_temp.no_team_manages(), 0, 'fail closed: a team manager with no team manages nobody');

-- 4. What a team manager (Nate, new cars) sees. ------------------------------------------------------------------------
select is(pg_temp.ids_as(3, 'select staff_id from public.staff_emails'), array[3, 5, 14, 15, 16],
          'work emails: a team manager reads their own and their own team''s');
select is(pg_temp.ids_as(5, 'select staff_id from public.staff_emails'), array[5], 'work emails: sales reads only their own');
select is(pg_temp.ids_as(2, 'select staff_id from public.staff_emails'), array[2, 3, 4, 5, 6, 7, 8, 14, 15, 16],
          'work emails: a branch manager reads everyone''s, as before');
select is(pg_temp.ids_as(3, 'select * from public.staff_not_set_up()'), array[13, 14, 16],
          'not set up: a team manager sees their own team''s');
select is(pg_temp.ids_as(2, 'select * from public.staff_not_set_up()'), array[4, 7, 8, 9, 11, 12, 13, 14, 16],
          'not set up: a branch manager sees everyone''s but the admin''s, as before');
select is(pg_temp.ids_as(5, 'select * from public.staff_not_set_up()'), '{}'::int[], 'not set up: sales sees nobody');

-- 5. What a team manager can change: the sales people in their own team, and only these things. --------------------
select is(pg_temp.as_(3, format('select public.update_staff(%L, %L, %L)', pg_temp.id(5), 'Sidney', 'sales')), 'ok',
          'a team manager renames a sales person in their own team');
select is((select name from public.staff where id = pg_temp.id(5)) || ' ' || pg_temp.team(5), 'Sidney new_cars sales 1',
          'the new name is saved and the team kept');
select is(pg_temp.as_(3, format('select public.set_work_email(%L, %L)', pg_temp.id(5), 'sidney@example.com')), 'ok',
          'a team manager sets the work email of a sales person in their own team');
select is(pg_temp.as_(3, format('select public.unlock_sign_in(%L, %L)', pg_temp.id(5), pg_temp.hx('sidney@example.com'))), 'ok',
          'a team manager unlocks the sign-in of a sales person in their own team');
select is(pg_temp.as_(3, format('select public.clear_pin(%L)', pg_temp.id(5))), 'ok',
          'a team manager resets the PIN of a sales person in their own team');
select is(pg_temp.as_(3, format('select public.remove_password(%L, %L)', pg_temp.id(15), pg_temp.hx('tm15@example.com'))), 'ok',
          'a team manager resets the password of a sales person in their own team');
select is(pg_temp.as_(3, format('select public.make_temp_password(%L, %L, %L, %L)', pg_temp.id(16), pg_temp.sec('b'),
          pg_temp.hx('tm16@example.com'), 'new')), 'ok',
          'a team manager makes a temporary password for a new hire in their own team');
select is((select count(*)::int from public.task_log where staff_id = pg_temp.id(3)
           and action::text in ('staff_changed', 'sign_in_unlocked', 'pin_reset', 'temp_password', 'password_reset')), 6,
          'each of those is in the staff history under the team manager');

-- Other teams, other roles, and themselves: the new words.
create temp table other_team (n int, label text);
insert into other_team values (6, 'sales in another team'), (7, 'a mechanic'), (8, 'sales with no team yet'),
  (9, 'a groomer'), (4, 'another team manager'), (2, 'a branch manager'), (1, 'a general manager');
select is(pg_temp.as_(3, format('select public.update_staff(%L, %L, %L)', pg_temp.id(o.n), 'Someone',
            case o.n when 7 then 'mechanic' else 'sales' end)),
          'P0001: You can only change people in your own department.', 'a team manager can''t rename ' || o.label)
from other_team o where o.n in (6, 7, 8);
select is(pg_temp.as_(3, format('select public.set_work_email(%L, %L)', pg_temp.id(o.n), 'x' || o.n || '@example.com')),
          'P0001: You can only change people in your own department.', 'a team manager can''t set the work email of ' || o.label)
from other_team o;
select is(pg_temp.as_(3, format('select public.clear_pin(%L)', pg_temp.id(o.n))),
          'P0001: You can only change people in your own department.', 'a team manager can''t reset the PIN of ' || o.label)
from other_team o;
select is(pg_temp.as_(3, format('select public.remove_password(%L, %L)', pg_temp.id(o.n), pg_temp.hx('tm' || o.n || '@example.com'))),
          'P0001: You can only change people in your own department.', 'a team manager can''t reset the password of ' || o.label)
from other_team o;
select is(pg_temp.as_(3, format('select public.unlock_sign_in(%L, %L)', pg_temp.id(o.n), pg_temp.hx('x'))),
          'P0001: You can only change people in your own department.', 'a team manager can''t unlock ' || o.label)
from other_team o;
select is(pg_temp.as_(3, format('select public.update_staff(%L, %L, %L)', pg_temp.id(3), 'Nathan', 'team_manager')),
          'P0001: You can only change people in your own department.', 'a team manager can''t rename themselves');
select is(pg_temp.as_(3, format('select public.set_work_email(%L, %L)', pg_temp.id(3), 'nate@example.com')),
          'P0001: Change your own work email on your Profile.', 'a team manager can''t set their own work email here (Profile does it, by code)');
select is(pg_temp.as_(3, format('select public.update_staff(%L, %L, %L)', pg_temp.id(10), 'Kp', 'admin')),
          '42501: This login is managed by KP Enterprise.', 'a team manager can''t touch the admin');
select is(pg_temp.as_(3, format('select public.set_work_email(%L, %L)', pg_temp.id(14), 'rhea@example.com')),
          '42501: This login is managed by KP Enterprise.', 'a feedback reader in their team is still the admin''s to change');
select is(pg_temp.as_(3, format('select public.clear_pin(%L)', pg_temp.id(13))),
          'P0001: Only an active login can have its PIN reset.', 'a turned-off login in their team still can''t be reset');
-- Phase 36 (owner, 16 Dec 2026): a department manager adds into their own department and turns their own people off
-- or on (departments.test.sql has the rest). Never: change a role, move between departments.
select is(pg_temp.as_(3, format('select public.add_staff(%L, %L, %L, %L, %L)', gen_random_uuid(), 'tmx', 'Newbie', 'sales', 'new_cars')),
          'P0001: That login isn''t ready. Try adding them again.', 'a team manager gets past the add checks for their own department (Phase 36)');
select is(pg_temp.as_(3, format('select public.set_staff_active(%L, false)', pg_temp.id(5)))
          || pg_temp.as_(3, format('select public.set_staff_active(%L, true)', pg_temp.id(5))), 'okok',
          'a team manager turns their own sales person off and on (Phase 36)');
select is(pg_temp.as_(3, format('select public.set_staff_active(%L, true)', pg_temp.id(13)))
          || pg_temp.as_(3, format('select public.set_staff_active(%L, false)', pg_temp.id(13))), 'okok',
          'and a turned-off one on and off again (Phase 36)');
select is(pg_temp.as_(3, format('select public.update_staff(%L, %L, %L)', pg_temp.id(5), 'Sidney', 'team_manager')),
          '42501: You are not allowed to do that.', 'a team manager can''t change a role');
select is(pg_temp.as_(3, format('select public.set_staff_team(%L, %L)', pg_temp.id(5), 'used_cars')),
          '42501: You are not allowed to do that.', 'a team manager can''t move anyone between teams');
select is(pg_temp.team(5), 'new_cars sales 1', 'so Sid is still sales in new cars');

-- 6. A team manager works like sales: cars, notes, jobs, the yard map. No boss powers. --------------------------------
select is(pg_temp.as_(3, $$select public.save_car('TMZ341', 'Toyota', 'White', null, null, false, null, 'keep')$$), 'ok',
          'a team manager saves a car');
select is(pg_temp.as_(3, $$select public.set_car_status('TMZ341', 'ready')$$), '22023: Send a job instead.',
          'a team manager, like everyone, sends a job instead of setting a status (Phase 36)');
-- Since 20261222000100_cars.sql an old app's On hold is the Unavailable flag, which a team manager may set.
select is(pg_temp.as_(3, $$select public.set_car_status('TMZ341', 'on_hold')$$), 'ok', 'a team manager puts a car on hold');
select is((select status || ' ' || unavailable from public.cars where rego = 'TMZ341'), 'needs_groom true', 'which marks it Unavailable');
select is(pg_temp.as_(3, $$select public.add_car_note('TMZ341', 'Scratch on the back bumper')$$), 'ok', 'a team manager adds a car note');
select is(pg_temp.as_(3, $$select public.create_task('Groom car', 'For a pickup', 'TMZ341')$$), 'ok', 'a team manager asks for a job');
select is(pg_temp.as_(3, $$select public.save_yard_layout('tm-no-yard', 'Nowhere', '[]', '[]')$$),
          'P0001: Unknown yard: tm-no-yard', 'a team manager gets past save_yard_layout''s role check, as sales does');
select is(pg_temp.as_(3, $$select public.save_car('TMZ343', 'Honda', 'Blue', null, null, false, null, 'keep')$$)
          || pg_temp.as_(3, $$select public.remove_car('TMZ343')$$), 'okok', 'a team manager removes a car');
select is(pg_temp.as_(5, $$select public.create_task('Groom car', 'Sid''s job')$$), 'ok', 'Sid asks for a job');
select is(pg_temp.as_(3, format('select public.cancel_task(%L)', (select id from public.tasks where details = 'Sid''s job'))),
          '42501: You are not allowed to do that.', 'no boss powers: a team manager can''t cancel someone else''s job');
select is(pg_temp.as_(5, $$select public.add_car_note('TMZ341', 'Dent on the door')$$), 'ok', 'Sid adds a car note');
select is(pg_temp.as_(3, format('select public.delete_car_note(%L)', (select id from public.car_notes where body = 'Dent on the door'))),
          '42501: You are not allowed to do that.', 'no boss powers: a team manager can''t delete a car note');

-- 7. Branch managers and general managers set teams. ------------------------------------------------------------------
select is(pg_temp.as_(2, format('select public.update_staff(%L, %L, %L)', pg_temp.id(8), 'Sally', 'sales')), 'ok',
          'a sales person with no team yet can still be changed');
select is(pg_temp.as_(2, format('select public.set_work_email(%L, %L)', pg_temp.id(8), 'sally@example.com')), 'ok',
          'and can still have their work email set');
select is(pg_temp.as_(2, format('select public.set_staff_team(%L, %L)', pg_temp.id(8), 'service')),
          'P0001: The Service department is for mechanics and its department manager.',
          'a sales person can''t be put in Service (Phase 36, mechanics)');
select is(pg_temp.as_(2, format('select public.set_staff_team(%L, %L)', pg_temp.id(8), 'used_cars')), 'ok',
          'a branch manager puts a sales person in a team');
select is(pg_temp.team(8), 'used_cars sales 1', 'Sally is in used cars');
select is((select count(*)::int from public.task_log where staff_id = pg_temp.id(2) and action = 'staff_changed'
           and target_staff_id = pg_temp.id(8)), 3, 'each change is in the staff history');
select is(pg_temp.as_(2, format('select public.set_staff_team(%L, null)', pg_temp.id(8))), 'ok',
          'a branch manager can take a sales person out of a team');
select is(pg_temp.team(8), 'none sales 1', 'so Sally has no team yet again');
select is(pg_temp.as_(2, format('select public.set_staff_team(%L, %L)', pg_temp.id(9), 'new_cars'))
          || pg_temp.as_(2, format('select public.set_staff_team(%L, null)', pg_temp.id(9))), 'okok',
          'a groomer''s department can be chosen and cleared (Phase 36)');
select is(pg_temp.as_(2, format('select public.set_staff_team(%L, null)', pg_temp.id(3))),
          'P0001: A department manager needs a department: New cars, Used cars or Service.', 'a team manager can''t be left with no team');
-- Phase 36: a team manager may lead the service team.
select is(pg_temp.as_(2, format('select public.set_staff_team(%L, %L)', pg_temp.id(3), 'service')), 'ok',
          'a team manager can lead the service team');
select is(pg_temp.team(3), 'service team_manager 1', 'Nate leads the service team');
select is(pg_temp.as_(2, format('select public.set_staff_team(%L, %L)', pg_temp.id(3), 'new_cars')), 'ok',
          'and goes back to new cars');
select is(pg_temp.as_(2, format('select public.set_staff_team(%L, %L)', pg_temp.id(5), 'groomers')),
          '22023: There is no Groomers department any more. Pick New cars, Used cars or Service.', 'nobody is put in the groomers team (Phase 36)');
select is(pg_temp.as_(2, format('select public.set_staff_team(%L, %L)', pg_temp.id(11), 'new_cars')),
          'P0001: Only a general manager can change or appoint managers.', 'a branch manager can''t change another branch manager');
select is(pg_temp.as_(2, format('select public.set_staff_team(%L, %L)', pg_temp.id(10), 'new_cars')),
          '42501: This login is managed by KP Enterprise.', 'nobody sets the admin''s team');
select is(pg_temp.as_(5, format('select public.set_staff_team(%L, %L)', pg_temp.id(6), 'new_cars')),
          '42501: You are not allowed to do that.', 'sales can''t set a team');
select is(pg_temp.as_(2, format('select public.set_staff_team(%L, %L)', pg_temp.id(4), 'new_cars')), 'ok',
          'a branch manager moves a team manager to the other team');
select is(pg_temp.as_(2, format('select public.set_staff_team(%L, %L)', pg_temp.id(4), 'used_cars')), 'ok', 'and back');

-- Roles and teams together.
select is(pg_temp.as_(2, format('select public.update_staff(%L, %L, %L)', pg_temp.id(7), 'Sam', 'team_manager')), 'ok',
          'a mechanic can be made the Service department''s manager (Phase 36)');
select is(pg_temp.team(7), 'service team_manager 1', 'Sam keeps the service team');
select is(pg_temp.as_(2, format('select public.update_staff(%L, %L, %L)', pg_temp.id(7), 'Sam', 'mechanic')), 'ok', 'and back to mechanic');
select is(pg_temp.team(7), 'service mechanic 0', 'still in Service');
select is(pg_temp.as_(2, format('select public.update_staff(%L, %L, %L)', pg_temp.id(6), 'Sue', 'team_manager')), 'ok',
          'a branch manager makes a used-cars sales person a team manager');
select is(pg_temp.team(6), 'used_cars team_manager 1', 'she keeps her team');
select is(pg_temp.as_(2, format('select public.update_staff(%L, %L, %L)', pg_temp.id(6), 'Sue', 'sales')), 'ok', 'and back to sales');
select is(pg_temp.team(6), 'used_cars sales 1', 'still in used cars');
select is(pg_temp.as_(2, format('select public.update_staff(%L, %L, %L)', pg_temp.id(9), 'Rosie', 'sales')), 'ok',
          'a groomer made sales');
select is(pg_temp.team(9), 'none sales 1', 'leaves the groomers team');
select is(pg_temp.as_(2, format('select public.update_staff(%L, %L, %L)', pg_temp.id(9), 'Rosie', 'groomer')), 'ok', 'and back');
select is(pg_temp.team(9), 'none groomer 0', 'and has no department yet (Phase 36)');
select is(pg_temp.as_(2, format('select public.update_staff(%L, %L, %L)', pg_temp.id(3), 'Nate', 'manager')),
          'P0001: Only a general manager can change or appoint managers.', 'a branch manager can''t appoint a branch manager');
select is(pg_temp.as_(1, format('select public.update_staff(%L, %L, %L)', pg_temp.id(3), 'Nate', 'manager')), 'ok',
          'a general manager makes a team manager a branch manager');
select is(pg_temp.team(3), 'none manager 2', 'who then has no team');

-- Adding people.
insert into auth.users (id, email, created_at)
select pg_temp.id(n), 'tmnew' || n || '@groomersbay.test', now() from generate_series(21, 24) n;
select is(pg_temp.as_(2, format('select public.add_staff(%L, %L, %L, %L, %L)', pg_temp.id(21), 'tmnew21', 'Newt', 'sales', 'used_cars')),
          'ok', 'a branch manager adds a sales person to a team');
select is(pg_temp.team(21), 'used_cars sales 1', 'in that team');
select is(pg_temp.as_(2, format('select public.add_staff(%L, %L, %L, %L)', pg_temp.id(22), 'tmnew22', 'Nell', 'team_manager')),
          'P0001: A department manager needs a department: New cars, Used cars or Service.', 'a team manager can''t be added with no team');
select is(pg_temp.as_(2, format('select public.add_staff(%L, %L, %L, %L, %L)', pg_temp.id(22), 'tmnew22', 'Nell', 'team_manager', 'new_cars')),
          'ok', 'a branch manager adds a team manager to new cars');
select is(pg_temp.team(22), 'new_cars team_manager 1', 'with rank 1');
select is(pg_temp.as_(2, format('select public.add_staff(%L, %L, %L, %L)', pg_temp.id(23), 'tmnew23', 'Gus', 'groomer')), 'ok',
          'add_staff still takes four arguments (the Staff page today)');
select is(pg_temp.team(23), 'none groomer 0', 'a new groomer added with none has no department yet (Phase 36)');
select is(pg_temp.as_(2, format('select public.add_staff(%L, %L, %L, %L, %L)', pg_temp.id(24), 'tmnew24', 'Nora', 'sales', 'groomers')),
          '22023: There is no Groomers department any more. Pick New cars, Used cars or Service.', 'nobody is added to the groomers team (Phase 36)');
select is(pg_temp.as_(1, format('select public.add_staff(%L, %L, %L, %L, %L)', pg_temp.id(24), 'tmnew24', 'Nora', 'manager', 'new_cars')),
          'P0001: That department doesn''t fit their role.', 'a new branch manager can''t have a team');

-- 8. A team manager's powers follow their role, team and login at once. ---------------------------------------------
-- Una (used cars) manages Sue (sales, used cars) and sees Newt, the used-cars new hire, as not set up.
select is(pg_temp.ids_as(4, 'select staff_id from public.staff_emails'), array[4, 6], 'Una reads her own work email and Sue''s');
select is(pg_temp.ids_as(4, 'select * from public.staff_not_set_up()'), array[21], 'and sees Newt as not set up');
select is(pg_temp.as_(2, format('select public.set_staff_team(%L, %L)', pg_temp.id(4), 'new_cars')), 'ok', 'Tracy moves Una to new cars');
select is(pg_temp.ids_as(4, 'select staff_id from public.staff_emails'), array[4, 5, 14, 15, 16],
          'at once Una reads new cars'' work emails, not Sue''s');
select is(pg_temp.ids_as(4, 'select * from public.staff_not_set_up()'), array[13, 14, 15, 16], 'and new cars'' not set up, not Newt');
select is(pg_temp.as_(4, format('select public.update_staff(%L, %L, %L)', pg_temp.id(6), 'Sue', 'sales')),
          'P0001: You can only change people in your own department.', 'and can no longer change Sue');
select is(pg_temp.as_(2, format('select public.set_staff_team(%L, %L)', pg_temp.id(4), 'used_cars')), 'ok', 'Una goes back to used cars');
select is(pg_temp.as_(2, format('select public.update_staff(%L, %L, %L)', pg_temp.id(4), 'Una', 'sales')), 'ok', 'Tracy makes Una sales');
select is(pg_temp.ids_as(4, 'select staff_id from public.staff_emails'), array[4], 'as sales she reads only her own work email');
select is(pg_temp.ids_as(4, 'select * from public.staff_not_set_up()'), '{}'::int[], 'and sees nobody as not set up');
select is(pg_temp.as_(4, format('select public.update_staff(%L, %L, %L)', pg_temp.id(6), 'Sue', 'sales')),
          '42501: You are not allowed to do that.', 'and changes nobody');
select is(pg_temp.as_(2, format('select public.update_staff(%L, %L, %L)', pg_temp.id(4), 'Una', 'team_manager')), 'ok',
          'Una is a team manager again');
select is(pg_temp.as_(4, format('select public.update_staff(%L, %L, %L)', pg_temp.id(6), 'Sue', 'sales')), 'ok', 'and changes Sue again');
select is(pg_temp.as_(2, format('select public.set_staff_active(%L, false)', pg_temp.id(4))), 'ok', 'Tracy turns Una off');
select is(pg_temp.ids_as(4, 'select staff_id from public.staff_emails'), '{}'::int[], 'turned off, she reads no work email, her own included');
select is(pg_temp.ids_as(4, 'select * from public.staff_not_set_up()'), '{}'::int[], 'and sees nobody as not set up');
select is(pg_temp.as_(4, format('select public.update_staff(%L, %L, %L)', pg_temp.id(6), 'Sue', 'sales')),
          '42501: This login is turned off. Ask Tracy or RJ.', 'and changes nobody');
select is(pg_temp.as_(2, format('select public.set_staff_active(%L, true)', pg_temp.id(4))), 'ok', 'Tracy turns Una on again');

-- Two team managers in one team can't act on each other.
select is(pg_temp.as_(2, format('select public.update_staff(%L, %L, %L)', pg_temp.id(6), 'Sue', 'team_manager')), 'ok',
          'Tracy makes Sue a second used-cars team manager');
select is(pg_temp.ids_as(4, 'select staff_id from public.staff_emails'), array[4], 'Una no longer reads Sue''s work email');
create temp table peer_acts (label text, stmt text);
insert into peer_acts values
  ('rename', 'select public.update_staff(%1$L, ''Someone'', ''team_manager'')'),
  ('set the work email of', 'select public.set_work_email(%1$L, ''peer'' || left(%1$L, 8) || ''@example.com'')'),
  ('reset the PIN of', 'select public.clear_pin(%1$L)'),
  ('reset the password of', 'select public.remove_password(%1$L, ''' || pg_temp.hx('peer') || ''')'),
  ('unlock', 'select public.unlock_sign_in(%1$L, ''' || pg_temp.hx('peer') || ''')');
select is(pg_temp.as_(m.me, format(a.stmt, pg_temp.id(m.t))), 'P0001: You can only change people in your own department.',
          'a team manager can''t ' || a.label || ' another team manager in their team (' || m.me || ' on ' || m.t || ')')
from peer_acts a, (values (4, 6), (6, 4)) m (me, t);

select is(pg_temp.as_(2, format('select public.update_staff(%L, %L, %L)', pg_temp.id(11), 'Max', 'sales')),
          'P0001: Only a general manager can change or appoint managers.', 'a branch manager still can''t change another');
select is(pg_temp.as_(1, format('select public.set_staff_active(%L, false)', pg_temp.id(1))),
          'P0001: You can''t turn off your own login.', 'nobody turns their own login off');
select is(pg_temp.as_(2, format('select public.set_work_email(%L, %L)', pg_temp.id(2), 'tracy@example.com')),
          'P0001: Change your own work email on your Profile.', 'a branch manager can''t set their own work email here');

select * from finish();
rollback;
