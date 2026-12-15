-- Phase 36: departments (20261223000200_departments.sql). No Groomers department; a department is separate from role;
-- a department manager looks after the groomers and sales people in their own department; every job records the
-- sender's department, and the Reports table counts jobs by sending and receiving department. pgTAP, local stack only
-- (never live), all in one transaction that is rolled back.
begin;
create extension if not exists pgtap with schema extensions;
set search_path to extensions, public;
select no_plan();

create function pg_temp.id(n int) returns uuid language sql immutable as $$
  select ('36d00000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid;
$$;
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
create function pg_temp.who(n int) returns text language sql as $$
  select coalesce((select name || ' ' || role || ' ' || coalesce(team::text, 'none') || ' ' || active::text
                   from public.staff where id = pg_temp.id(n)), 'gone');
$$;
-- An Auth login made a moment ago, as manage-staff makes one before add_staff.
create function pg_temp.login(n int) returns void language sql as $$
  insert into auth.users (id, email, created_at) values (pg_temp.id(n), 'p36d' || n || '@groomersbay.test', now());
$$;
create function pg_temp.add(by_n int, n int, p_role text, p_team text) returns text language sql as $$
  select pg_temp.as_(by_n, format('select public.add_staff(%L, %L, %L, %L::public.staff_role, %L::public.staff_team)',
    pg_temp.id(n), 'p36d' || n, 'New Person', p_role, p_team));
$$;
create function pg_temp.send(n int, p_team text default 'groomers', p_for uuid default null) returns text language sql as $$
  select pg_temp.as_(n, format('select public.create_task(''Other''::public.task_type, %L, null, null, null, null, null, %L::uuid, '
    || 'null, %L::public.staff_team, null, null, null, null, null, null, null)', 'Department test', p_for, p_team));
$$;

insert into auth.users (id, email, created_at)
select pg_temp.id(i), 'p36d' || i || '@groomersbay.test', now() - interval '1 day' from generate_series(1, 12) i;
insert into public.staff (id, login, name, role, rank, team)
select pg_temp.id(i), 'p36d' || i, n, r::public.staff_role, private.rank_for(r::public.staff_role), t::public.staff_team
from (values (1, 'Gus', 'groomer', 'used_cars'), (2, 'Gil', 'groomer', 'new_cars'), (3, 'Una', 'team_manager', 'used_cars'),
             (4, 'Sal', 'sales', 'used_cars'), (5, 'Sam', 'sales', 'new_cars'), (6, 'Manny', 'manager', null),
             (7, 'Gemma', 'gm', null), (8, 'Karlos', 'admin', null), (9, 'Tia', 'team_manager', 'service'),
             (10, 'Kiz', 'sales', 'service'), (11, 'Gary', 'groomer', null), (12, 'Nate', 'team_manager', 'new_cars')) s (i, n, r, t);

-- 1. No Groomers department; a department is separate from role. ------------------------------------------------------
select is((select count(*)::int from public.staff where team = 'groomers'), 0, 'nobody is in the Groomers team any more');
select throws_ok($$update public.staff set team = 'groomers' where login = 'p36d1'$$, '22023',
  'There is no Groomers department any more. Pick New cars, Used cars or Service.', 'the Groomers team can''t be written');
select throws_ok($$insert into public.staff (id, login, name, role, rank, team) values (gen_random_uuid(), 'p36dx', 'Bad', 'groomer', 0, 'groomers')$$,
  '22023', 'There is no Groomers department any more. Pick New cars, Used cars or Service.', 'nor added');
select lives_ok(format('update public.staff set team = %L where login = %L', d, 'p36d11'), 'a groomer can be in ' || d)
from unnest(array['new_cars', 'used_cars', 'service']) d;
update public.staff set team = null where login = 'p36d11';
select is(pg_temp.who(11), 'Gary groomer none true', 'or in none yet');
select throws_ok($$insert into public.staff (id, login, name, role, rank) values (gen_random_uuid(), 'p36dy', 'Bad', 'team_manager', 1)$$,
  '23514', null, 'a department manager needs a department');
update public.staff set team = 'service' where login = 'p36d6';
select is(pg_temp.who(6), 'Manny manager none true', 'a branch manager has none, whatever is written');
select is(pg_temp.as_(6, format('select public.set_staff_team(%L, %L)', pg_temp.id(11), 'groomers')), '22023: There is no Groomers department any more. Pick New cars, Used cars or Service.',
  'the Staff page can''t pick Groomers');
select is(pg_temp.as_(6, format('select public.set_staff_team(%L, %L)', pg_temp.id(11), 'service')), 'ok', 'a branch manager puts a groomer in a department');
select is(pg_temp.who(11), 'Gary groomer service true', 'saved');
select is(pg_temp.as_(7, format('select public.set_staff_team(%L, null)', pg_temp.id(11))), 'ok', 'a general manager takes it away');
select is(pg_temp.as_(n, format('select public.set_staff_team(%L, %L)', pg_temp.id(1), 'new_cars')), '42501: You are not allowed to do that.',
  'only a branch or general manager moves someone between departments (staff ' || n || ')')
from unnest(array[1, 3, 4]) n;
select is(pg_temp.as_(6, format('select public.set_staff_team(%L, %L)', pg_temp.id(6), 'new_cars')),
  'P0001: Only groomers, sales people and department managers have a department.', 'a branch manager has none to choose');
select is(pg_temp.as_(6, format('select public.set_staff_team(%L, null)', pg_temp.id(3))),
  'P0001: A department manager needs a department: New cars, Used cars or Service.', 'a department manager keeps one');
select is(pg_temp.as_(6, format('select public.update_staff(%L, %L, %L)', pg_temp.id(4), 'Sal', 'groomer')), 'ok',
  'a branch manager makes a sales person a groomer');
select is(pg_temp.who(4), 'Sal groomer used_cars true', 'who keeps their department');
select is(pg_temp.as_(6, format('select public.update_staff(%L, %L, %L)', pg_temp.id(4), 'Sal', 'sales')), 'ok', 'and back');
select is(pg_temp.as_(6, format('select public.update_staff(%L, %L, %L)', pg_temp.id(11), 'Gary', 'team_manager')),
  'P0001: A department manager needs a department: New cars, Used cars or Service.', 'a groomer with none can''t be made a department manager');

-- 2. A department manager looks after their own department's groomers and sales people. --------------------------------
select is(private.manages(m, t), want, m.name || ' manages ' || t.name || ': ' || want::text)
from (values (3, 1, true), (3, 4, true), (3, 2, false), (3, 5, false), (3, 3, false), (3, 9, false), (9, 10, true),
             (9, 1, false), (12, 2, true), (12, 5, true), (6, 1, true), (4, 1, false), (1, 4, false)) v (mi, ti, want),
     public.staff m, public.staff t
where m.id = pg_temp.id(mi) and t.id = pg_temp.id(ti);
select is(pg_temp.as_(3, format('select public.update_staff(%L, %L, %L)', pg_temp.id(1), 'Gussie', 'groomer')), 'ok',
  'Una renames a groomer in her department');
select is(pg_temp.who(1), 'Gussie groomer used_cars true', 'saved');
select is(pg_temp.as_(3, format('select public.update_staff(%L, %L, %L)', pg_temp.id(2), 'Gilly', 'groomer')),
  'P0001: You can only change people in your own department.', 'not a groomer in another department');
select is(pg_temp.as_(3, format('select public.update_staff(%L, %L, %L)', pg_temp.id(1), 'Gus', 'sales')),
  '42501: You are not allowed to do that.', 'and never changes a role');
select is(pg_temp.as_(3, format('select public.set_staff_active(%L, false)', pg_temp.id(1))), 'ok', 'she turns her department''s groomer off');
select is(pg_temp.who(1), 'Gussie groomer used_cars false', 'off');
select is(pg_temp.as_(3, format('select public.set_staff_active(%L, true)', pg_temp.id(1))), 'ok', 'and on again');
select is(pg_temp.as_(3, format('select public.set_staff_active(%L, false)', pg_temp.id(2))),
  'P0001: You can only change people in your own department.', 'not someone in another department');
select is(pg_temp.as_(3, format('select public.set_staff_active(%L, false)', pg_temp.id(3))),
  'P0001: You can only change people in your own department.', 'nor herself');
select is(pg_temp.as_(4, format('select public.set_staff_active(%L, false)', pg_temp.id(1))), '42501: You are not allowed to do that.',
  'a sales person turns nobody off');
select is(pg_temp.as_(n, format('select public.%s', f)), 'P0001: You can only change people in your own department.',
  'the reset refusals say department: ' || split_part(f, '(', 1))
from (values (3)) v (n), unnest(array[
  format('clear_pin(%L)', pg_temp.id(2)),
  format('unlock_sign_in(%L, %L)', pg_temp.id(2), repeat('a', 64)),
  format('make_temp_password(%L, %L, %L, %L)', pg_temp.id(2), repeat('a', 43), repeat('a', 64), 'new'),
  format('remove_password(%L, %L)', pg_temp.id(2), repeat('a', 64))]) f;
select is(pg_temp.as_(3, format('select public.unlock_sign_in(%L, %L)', pg_temp.id(1), repeat('a', 64))), 'ok',
  'and work for her own department''s groomer');

-- Adding: into her own department, a groomer or a sales person only.
select pg_temp.login(n) from generate_series(21, 25) n;
select is(pg_temp.add(3, 21, 'groomer', 'used_cars'), 'ok', 'Una adds a groomer to her department');
select is(pg_temp.who(21), 'New Person groomer used_cars true', 'saved');
select is(pg_temp.add(3, 22, 'sales', 'used_cars'), 'ok', 'and a sales person');
select is(pg_temp.add(3, 23, 'groomer', 'new_cars'), 'P0001: You can only add people to your own department.', 'not into another department');
select is(pg_temp.add(3, 23, 'groomer', null), 'P0001: You can only add people to your own department.', 'nor with none');
select is(pg_temp.add(3, 23, r, 'used_cars'), '42501: You are not allowed to do that.', 'nor a ' || r)
from unnest(array['team_manager', 'manager', 'gm']) r;
select is(pg_temp.add(4, 23, 'groomer', 'used_cars'), '42501: You are not allowed to do that.', 'a sales person adds nobody');
select is(pg_temp.add(6, 23, 'groomer', 'groomers'), '22023: There is no Groomers department any more. Pick New cars, Used cars or Service.',
  'nobody adds anyone to Groomers');
select is(pg_temp.add(6, 23, 'groomer', null), 'ok', 'a branch manager adds a groomer with no department yet');

-- A job in progress holds back turning off, for the service department too (private.works_any).
select is(pg_temp.send(4, 'service') ~ '^[0-9a-f-]{36}$', true, 'Sal sends a Service team job');
select is(pg_temp.as_(10, format('select public.claim_task(%L)', (select id from public.tasks where details = 'Department test' order by created_at desc limit 1))),
  'ok', 'Kiz takes it');
select is(pg_temp.as_(9, format('select public.set_staff_active(%L, false)', pg_temp.id(10))),
  'P0001: Kiz has a job in progress. Try again once it''s finished.', 'Tia can''t turn Kiz off mid-job');
select is(pg_temp.as_(6, format('select public.set_staff_team(%L, %L)', pg_temp.id(10), 'new_cars')),
  'P0001: Kiz has a job in progress. Try again once it''s finished.', 'L2: nor can Kiz leave the Service department mid-job');
select is(pg_temp.who(10), 'Kiz sales service true', 'Kiz is still in Service');
insert into public.tasks (type, details, created_by, assigned_to, status, started_at)
values ('Other', 'L2 groomer job', pg_temp.id(6), pg_temp.id(2), 'in_progress', now());
select is(pg_temp.as_(6, format('select public.set_staff_team(%L, %L)', pg_temp.id(2), 'service')), 'ok',
  'a groomer mid-job can change department (groomers work Any groomer in every department)');
select is(pg_temp.as_(6, format('select public.set_staff_team(%L, %L)', pg_temp.id(2), 'new_cars')), 'ok', 'and back');

-- A department manager can't turn off a feedback reader's login (review L3); a branch manager still can.
insert into private.feedback_readers (staff_id) values (pg_temp.id(5));
select is(pg_temp.as_(12, format('select public.set_staff_active(%L, false)', pg_temp.id(5))),
  '42501: This login is managed by KP Enterprise.', 'L3: Nate can''t turn off Sam, a feedback reader in his department');
select is(pg_temp.who(5), 'Sam sales new_cars true', 'Sam is still on');
select is(pg_temp.as_(6, format('select public.set_staff_active(%L, false)', pg_temp.id(5)))
          || pg_temp.as_(6, format('select public.set_staff_active(%L, true)', pg_temp.id(5))), 'okok',
  'a branch manager turns a reader off and on, as in feedback.test.sql');
delete from private.feedback_readers where staff_id = pg_temp.id(5);

-- 3. The sending department on every job. ------------------------------------------------------------------------------
select has_column('public', 'tasks', 'sender_team', 'tasks has sender_team');
select is((select sender_team::text from public.tasks where details = 'Department test' order by created_at desc limit 1), 'used_cars',
  'a job records the sender''s department');
select is(pg_temp.send(6) ~ '^[0-9a-f-]{36}$', true, 'Manny sends one');
select is((select coalesce(sender_team::text, 'none') from public.tasks where created_by = pg_temp.id(6) order by created_at desc limit 1),
  'none', 'a sender with no department records none');
update public.staff set team = 'new_cars' where login = 'p36d4';
select is((select string_agg(sender_team::text, ',') from public.tasks where created_by = pg_temp.id(4)), 'used_cars',
  'moving the sender later leaves the job as it was');
update public.staff set team = 'used_cars' where login = 'p36d4';
select ok(not has_function_privilege(r, 'private.fill_sender_team()', 'execute'), r || ' can''t run fill_sender_team')
from unnest(array['anon', 'authenticated', 'service_role']) r;

-- 4. The Reports table. ------------------------------------------------------------------------------------------------
-- Only this test's jobs in the window (the rollback puts the rest back).
delete from public.task_photos; delete from public.tasks;
select pg_temp.send(4) from generate_series(1, 2);                        -- used cars to Any groomer, twice
select pg_temp.send(4, 'groomers', pg_temp.id(2));                       -- used cars to Gil (new cars)
select pg_temp.send(5, 'service');                                       -- new cars to the Service team
select pg_temp.send(6, 'service');                                       -- no department to the Service team
update public.tasks set status = 'cancelled' where id = (select id from public.tasks where created_by = pg_temp.id(6) and team = 'service');
select is(pg_temp.as_(6, $q$select string_agg(coalesce(sender_team::text, 'none') || '>' || coalesce(receiver_team::text, 'none') || '=' || jobs, ' '
    order by coalesce(sender_team::text, 'none'), coalesce(receiver_team::text, 'none'))
  from public.department_report((now() at time zone 'Pacific/Auckland')::date - 1, (now() at time zone 'Pacific/Auckland')::date)$q$),
  'new_cars>service=1 used_cars>new_cars=1 used_cars>none=2',
  'counts jobs by sending and receiving department (Any groomer has none, the Service queue is Service); cancelled left out');
select is(pg_temp.as_(n, $$select count(*)::text from public.department_report(current_date, current_date)$$) ~ '^[0-9]+$', true,
  'staff ' || n || ' reads the Reports table') from unnest(array[6, 7, 8]) n;
select is(pg_temp.as_(n, $$select count(*)::text from public.department_report(current_date, current_date)$$),
  '42501: You are not allowed to do that.', 'staff ' || n || ' can''t') from unnest(array[1, 3, 4, 9, 10]) n;
select is(pg_temp.anon($$select count(*)::text from public.department_report(current_date, current_date)$$),
  '42501: permission denied for function department_report', 'nor a signed-out visitor');
select is(pg_temp.as_(6, $$select count(*)::text from public.department_report(current_date, current_date - 1)$$),
  '22023: Pick a first day on or before the last day.', 'the days the right way round');
select is(pg_temp.as_(6, $$select count(*)::text from public.department_report(current_date - 400, current_date)$$),
  '22023: Pick a year or less.', 'a year at most');
select function_privs_are('public', 'department_report', array['date', 'date'], r, p, r || ' and department_report')
from (values ('authenticated', array['EXECUTE']), ('anon', array[]::text[]), ('service_role', array[]::text[])) v (r, p);

select * from finish();
rollback;
