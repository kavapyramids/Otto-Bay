-- Phase 35: cars (20261222000100_cars.sql). Sold and On hold as flags, the old statuses converted, New or Used,
-- stock cars and registering them, picked up, shared colours, Cars page columns, and the old app's save_car and
-- set_car_status. pgTAP, run against the local stack only (never live), all inside one transaction that is rolled back.
begin;
create extension if not exists pgtap with schema extensions;
set search_path to extensions, public;
select no_plan();

-- Runs p_sql as p_who through the authenticated role, like the API. Returns 'ok' or 'SQLSTATE: message'.
create function pg_temp.try_claims(p_claims jsonb, p_sql text) returns text language plpgsql as $$
begin
  perform set_config('request.jwt.claims', p_claims::text, true);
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
create function pg_temp.try_as(p_who uuid, p_sql text) returns text language sql as $$
  select pg_temp.try_claims(jsonb_build_object('sub', p_who, 'role', 'authenticated'), p_sql);
$$;
create function pg_temp.try_ended(p_who uuid, p_sql text) returns text language sql as $$
  select pg_temp.try_claims(jsonb_build_object('sub', p_who, 'role', 'authenticated',
    'session_id', 'cccccccc-3500-4000-8000-0000000000ee'), p_sql);
$$;
-- What p_sql returns to p_who (one text value), read through row-level security.
create function pg_temp.read_as(p_who uuid, p_sql text) returns text language plpgsql as $$
declare
  v text;
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_who, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  execute p_sql into v;
  execute 'reset role';
  return v;
end $$;
-- A car in one line: where it is, its status and its flags.
create function pg_temp.car(p_rego text) returns text language sql as $$
  select coalesce((select coalesce(yard_id || '/' || slot, 'unparked') || ' ' || status
                          || case when sold_at is not null then ' sold' else '' end
                          || case when unavailable then ' unavailable' else '' end
                          || case when picked_up_at is not null then ' picked-up' else '' end
                   from public.cars where rego = p_rego), 'gone');
$$;
create function pg_temp.logged(p_rego text) returns text language sql as $$
  select coalesce(string_agg(action::text || coalesce(':' || note, ''), ' | ' order by id), '') from public.task_log
  where rego = p_rego;
$$;

insert into auth.users (id, email, created_at)
select ('35000000-0000-4000-8000-00000000000' || i)::uuid, 'p35staff' || i || '@groomersbay.test', now() from generate_series(1, 7) i;
insert into public.staff (id, login, name, role, rank, team)
select ('35000000-0000-4000-8000-00000000000' || i)::uuid, 'p35staff' || i, n, r::public.staff_role,
       private.rank_for(r::public.staff_role), t::public.staff_team
from (values (1, 'Gus', 'groomer', null), (2, 'Sal', 'sales', null), (3, 'Tia', 'team_manager', 'new_cars'),
             (4, 'Manny', 'manager', null), (5, 'Gemma', 'gm', null), (6, 'Karlos', 'admin', null),
             (7, 'Gil', 'groomer', null)) s (i, n, r, t);

create temp table who (n int, id uuid, label text, flags boolean);
insert into who values
  (1, '35000000-0000-4000-8000-000000000001', 'a groomer', false),
  (2, '35000000-0000-4000-8000-000000000002', 'sales', true),
  (3, '35000000-0000-4000-8000-000000000003', 'a team manager', true),
  (4, '35000000-0000-4000-8000-000000000004', 'a branch manager', true),
  (5, '35000000-0000-4000-8000-000000000005', 'a general manager', true),
  (6, '35000000-0000-4000-8000-000000000006', 'the admin', true);
create function pg_temp.gus(p_sql text) returns text language sql as $$
  select pg_temp.try_as('35000000-0000-4000-8000-000000000001', p_sql);
$$;
create function pg_temp.sal(p_sql text) returns text language sql as $$
  select pg_temp.try_as('35000000-0000-4000-8000-000000000002', p_sql);
$$;

insert into public.yards (id, name, sort) values ('p35-yard', 'Cars test yard', 97);
insert into public.sections (id, yard_id, name, prefix, row_count, bays_per_row, facing, x, y) values
  ('35000000-0000-4000-8000-0000000000a1', 'p35-yard', 'Test rows', 'A', 1, 20, 'gate', 0, 0);
insert into public.slots (yard_id, code, x, y, vertical, section_id)
select 'p35-yard', 'A1-' || n, (n - 1) * 40, 0, true, '35000000-0000-4000-8000-0000000000a1' from generate_series(1, 20) n;

-- 1. The data design. -------------------------------------------------------------------------------------------------
select has_column('public', 'cars', c, 'cars has ' || c)
from unnest(array['registered', 'stock_no', 'new_or_used', 'sold_at', 'unavailable', 'picked_up_at', 'changed_at']) c;
select is((select count(*)::int from public.cars where status::text in ('sold', 'on_hold')), 0,
  'no car is stored as Sold or On hold after the migration');
select is((select count(*)::int from public.cars c where not exists (select 1 from public.colours k where k.name = c.colour)), 0,
  'every car''s colour is in the list');
select is((select string_agg(name, ',' order by name) from public.colours where name = paint and added_by is null),
  'Beige,Black,Blue,Brown,Dark blue,Gold,Green,Grey,Gunmetal,Maroon,Orange,Pearl white,Purple,Red,Silver,White,Yellow',
  'the 17 starting colours are their own paints');
select is(pg_temp.try_as('35000000-0000-4000-8000-000000000001',
  $$insert into public.cars (rego, make, colour) values ('P35X01', 'Test car', 'Red')$$), '42501: permission denied for table cars',
  'nobody writes cars directly');
select throws_ok($$insert into public.cars (rego, make, colour, status) values ('P35X02', 'Test car', 'Red', 'sold')$$, '23514',
  null, 'Sold can''t be stored as a status');
select throws_ok($$insert into public.cars (rego, make, colour, status) values ('P35X03', 'Test car', 'Red', 'on_hold')$$, '23514',
  null, 'nor On hold');
select throws_ok($$insert into public.cars (rego, make, colour, registered) values ('P35X04', 'Test car', 'Red', false)$$, '23514',
  null, 'a car with no rego needs its stock number as its key');
select throws_ok($$insert into public.cars (rego, make, colour, picked_up_at) values ('P35X05', 'Test car', 'Red', now())$$, '23514',
  null, 'only a sold car can be picked up');
select throws_ok($$insert into public.cars (rego, make, colour) values ('P35X06', 'Test car', 'Mauve')$$, '23503',
  null, 'a colour that isn''t in the list is refused');
select ok((select relrowsecurity from pg_class where oid = t::regclass), t || ' has row-level security')
from unnest(array['public.colours', 'public.staff_prefs']) t;
select ok(not has_table_privilege(r, t, 'select'), r || ' can''t read ' || t)
from unnest(array['anon', 'service_role']) r, unnest(array['public.colours', 'public.staff_prefs']) t;
select ok(not has_table_privilege('authenticated', t, p), 'signed-in staff can''t ' || p || ' ' || t)
from unnest(array['public.colours', 'public.staff_prefs']) t, unnest(array['insert', 'update', 'delete']) p;
select is(has_column_privilege('authenticated', 'public.colours', c, 'select'), c in ('name', 'paint'),
  'signed-in staff ' || case when c in ('name', 'paint') then 'read' else 'can''t read' end || ' colours.' || c)
from unnest(array['name', 'paint', 'added_by', 'added_at']) c;
select is(pg_temp.try_as('35000000-0000-4000-8000-000000000001', $$select added_by from public.colours limit 1$$),
  '42501: permission denied for table colours', 'nobody reads who added a colour');
-- The migration's record of the cars it converted is kept, readable by nobody signed in.
select has_table('private', 'cars_converted_20261222', 'the converted cars are recorded');
select is(array(select column_name::text from information_schema.columns
                where table_schema = 'private' and table_name = 'cars_converted_20261222' order by ordinal_position),
  array['rego', 'old_status', 'new_status', 'sold_at', 'unavailable', 'source'], 'with each car''s key, old and new status, flags and source');
select ok(not has_table_privilege(r, 'private.cars_converted_20261222', 'select'), r || ' can''t read the record')
from unnest(array['anon', 'authenticated', 'service_role']) r;

-- 2. Today's Sold and On hold cars (private.old_status_conversion, owner's answer 1). ------------------------------
-- The check is taken off inside this rolled-back transaction, so the old statuses can be set up again.
alter table public.cars drop constraint cars_status_kept;
insert into public.cars (rego, make, colour, status) values
  ('CVREADY', 'Test car', 'Red', 'sold'), ('CVNEED', 'Test car', 'Red', 'sold'), ('CVPROG', 'Test car', 'Red', 'on_hold'),
  ('CVNONE', 'Test car', 'Red', 'sold'), ('CVSEQ', 'Test car', 'Red', 'on_hold'), ('CVBACK', 'Test car', 'Red', 'sold'),
  ('CVUNLOG', 'Test car', 'Red', 'sold'), ('CVPLAIN', 'Test car', 'Red', 'ready'), ('CVGROOM', 'Test car', 'Red', 'sold'),
  ('CVFLAG', 'Test car', 'Red', 'sold'), ('CVHAND', 'Test car', 'Red', 'sold'), ('CVNOLOG', 'Test car', 'Red', 'sold'),
  ('CVLIFE', 'Test car', 'Red', 'sold');
insert into public.tasks (id, type, rego, created_by, assigned_to, status, started_at) values
  ('35000000-0000-4000-8000-0000000000b1', 'Groom car', 'CVPROG', '35000000-0000-4000-8000-000000000002',
   '35000000-0000-4000-8000-000000000001', 'in_progress', now());
-- Done grooms. The old finish_task left a Sold car as it was and logged no car_status, so only the job shows it.
insert into public.tasks (id, type, rego, created_by, assigned_to, status, started_at, finished_at, flagged)
select ('35000000-0000-4000-8000-0000000000c' || n)::uuid, 'Groom car', r, '35000000-0000-4000-8000-000000000002',
       '35000000-0000-4000-8000-000000000001', 'done', f::timestamptz - interval '30 minutes', f::timestamptz, fl
from (values (1, 'CVGROOM', '2026-12-03 09:00+13', false), (2, 'CVFLAG', '2026-12-03 09:05+13', true),
             (3, 'CVNOLOG', '2026-12-03 09:10+13', false), (4, 'CVLIFE', '2026-12-01 09:30+13', false),
             (5, 'CVUNLOG', '2026-12-01 09:20+13', false)) v (n, r, f, fl);
-- Gus finishing a groom logs finished and car_status at the same moment; Sal's changes by hand are car_status alone.
insert into public.task_log (at, staff_id, action, rego) values
  -- Ready by a groom, then marked Sold.
  ('2026-12-01 09:00+13', '35000000-0000-4000-8000-000000000001', 'finished', null),
  ('2026-12-01 09:00+13', '35000000-0000-4000-8000-000000000001', 'car_status', 'CVREADY'),
  ('2026-12-02 10:00+13', '35000000-0000-4000-8000-000000000002', 'car_status', 'CVREADY'),
  -- Ready by a groom, back to Needs groom by hand, then marked Sold.
  ('2026-12-01 09:05+13', '35000000-0000-4000-8000-000000000001', 'finished', null),
  ('2026-12-01 09:05+13', '35000000-0000-4000-8000-000000000001', 'car_status', 'CVNEED'),
  ('2026-12-01 11:00+13', '35000000-0000-4000-8000-000000000002', 'car_status', 'CVNEED'),
  ('2026-12-02 10:05+13', '35000000-0000-4000-8000-000000000002', 'car_status', 'CVNEED'),
  -- Put on hold while its groom was in progress.
  ('2026-12-02 10:10+13', '35000000-0000-4000-8000-000000000001', 'claimed', 'CVPROG'),
  ('2026-12-02 10:15+13', '35000000-0000-4000-8000-000000000002', 'car_status', 'CVPROG'),
  -- Ready by a groom, marked Sold, then put On hold.
  ('2026-12-01 09:10+13', '35000000-0000-4000-8000-000000000001', 'finished', null),
  ('2026-12-01 09:10+13', '35000000-0000-4000-8000-000000000001', 'car_status', 'CVSEQ'),
  ('2026-12-02 10:20+13', '35000000-0000-4000-8000-000000000002', 'car_status', 'CVSEQ'),
  ('2026-12-03 10:20+13', '35000000-0000-4000-8000-000000000002', 'car_status', 'CVSEQ'),
  -- Ready by a groom, removed, added again and marked Sold.
  ('2026-12-01 09:15+13', '35000000-0000-4000-8000-000000000001', 'finished', null),
  ('2026-12-01 09:15+13', '35000000-0000-4000-8000-000000000001', 'car_status', 'CVBACK'),
  ('2026-12-01 12:00+13', '35000000-0000-4000-8000-000000000002', 'car_removed', 'CVBACK'),
  ('2026-12-01 13:00+13', '35000000-0000-4000-8000-000000000002', 'car_saved', 'CVBACK'),
  ('2026-12-02 10:25+13', '35000000-0000-4000-8000-000000000002', 'car_status', 'CVBACK'),
  -- Ready by a groom; Sold set without a log row.
  ('2026-12-01 09:20+13', '35000000-0000-4000-8000-000000000001', 'finished', null),
  ('2026-12-01 09:20+13', '35000000-0000-4000-8000-000000000001', 'car_status', 'CVUNLOG'),
  -- Ready by hand, marked Sold, then groomed (the groom logged no car_status).
  ('2026-12-01 11:10+13', '35000000-0000-4000-8000-000000000002', 'car_status', 'CVGROOM'),
  ('2026-12-02 10:30+13', '35000000-0000-4000-8000-000000000002', 'car_status', 'CVGROOM'),
  ('2026-12-03 09:00+13', '35000000-0000-4000-8000-000000000001', 'finished', null),
  -- The same, but the groom was flagged.
  ('2026-12-01 11:15+13', '35000000-0000-4000-8000-000000000002', 'car_status', 'CVFLAG'),
  ('2026-12-02 10:35+13', '35000000-0000-4000-8000-000000000002', 'car_status', 'CVFLAG'),
  -- Ready by hand, then marked Sold: the log can't tell that Ready from any other change by hand.
  ('2026-12-01 11:20+13', '35000000-0000-4000-8000-000000000002', 'car_status', 'CVHAND'),
  ('2026-12-02 10:40+13', '35000000-0000-4000-8000-000000000002', 'car_status', 'CVHAND'),
  -- Sold with no car_status row at all, then groomed.
  ('2026-12-03 09:10+13', '35000000-0000-4000-8000-000000000001', 'finished', null),
  -- Groomed, removed, added again and Sold with no row: the groom was the earlier car's.
  ('2026-12-01 09:30+13', '35000000-0000-4000-8000-000000000001', 'finished', null),
  ('2026-12-01 12:00+13', '35000000-0000-4000-8000-000000000002', 'car_removed', 'CVLIFE');

create temp table conv as select * from private.old_status_conversion() where rego like 'CV%';
select is((select string_agg(rego, ',' order by rego) from conv),
  'CVBACK,CVFLAG,CVGROOM,CVHAND,CVLIFE,CVNEED,CVNOLOG,CVNONE,CVPROG,CVREADY,CVSEQ,CVUNLOG',
  'every Sold or On hold car is listed, and no other');
select is((select new_status || ' ' || coalesce(sold_at::text, '-') || ' ' || unavailable || ' ' || source from conv where rego = 'CVREADY'),
  'ready ' || '2026-12-02 10:00+13'::timestamptz::text || ' false Ready: a groom finished 2026-12-01 09:00',
  'prior Ready: it goes back to Ready, sold when it was marked');
select is((select new_status || ' ' || coalesce(sold_at::text, '-') || ' ' || source from conv where rego = 'CVNEED'),
  'needs_groom ' || '2026-12-02 10:05+13'::timestamptz::text || ' Needs groom: changed by hand 2026-12-01 11:00 to a status the log does not keep',
  'prior Needs groom (a change by hand): Needs groom');
select is((select new_status || ' ' || coalesce(sold_at::text, '-') || ' ' || unavailable || ' ' || source from conv where rego = 'CVPROG'),
  'needs_groom - true Needs groom: no change before it was marked',
  'prior in progress (Being groomed was Needs groom): Needs groom and Unavailable');
select is((select new_status || ' ' || (sold_at = now()) || ' ' || source from conv where rego = 'CVNONE'),
  'needs_groom true Needs groom: no history', 'no history at all: Needs groom, sold from now');
select is((select new_status || ' ' || coalesce(sold_at::text, '-') || ' ' || unavailable || ' ' || source from conv where rego = 'CVSEQ'),
  'needs_groom - true Needs groom: changed by hand 2026-12-02 10:20 to a status the log does not keep',
  'Sold then On hold: Unavailable only, and Sold is never brought back as its status');
select is((select new_status || ' ' || source from conv where rego = 'CVBACK'), 'needs_groom Needs groom: no change before it was marked',
  'a car removed and added again ignores the history before');
select is((select new_status || ' ' || (sold_at = now()) || ' ' || source from conv where rego = 'CVUNLOG'),
  'ready true Ready: a groom finished 2026-12-01 09:20', 'a marking that wasn''t logged: the groom before it, sold from now');
select is((select new_status || ' ' || coalesce(sold_at::text, '-') || ' ' || source from conv where rego = 'CVGROOM'),
  'ready ' || '2026-12-02 10:30+13'::timestamptz::text || ' Ready: groomed after it was marked Sold 2026-12-03 09:00',
  'groomed after it was marked Sold: Ready, sold when it was marked');
select is((select new_status || ' ' || source from conv where rego = 'CVFLAG'),
  'needs_groom Needs groom: changed by hand 2026-12-01 11:15 to a status the log does not keep',
  'a flagged groom after the marking doesn''t count');
select is((select new_status || ' ' || source from conv where rego = 'CVHAND'),
  'needs_groom Needs groom: changed by hand 2026-12-01 11:20 to a status the log does not keep',
  'Ready by hand before the marking comes back as Needs groom (the log keeps no value)');
select is((select new_status || ' ' || (sold_at = now()) || ' ' || source from conv where rego = 'CVNOLOG'),
  'ready true Ready: groomed after it was marked Sold 2026-12-03 09:10', 'no status rows but a groom: Ready, sold from now');
select is((select new_status || ' ' || source from conv where rego = 'CVLIFE'), 'needs_groom Needs groom: no history',
  'a groom before the car was removed and added again doesn''t count');
select is((select count(*)::int from conv where new_status not in ('needs_groom', 'ready')), 0, 'only ever Needs groom or Ready');
select is((select count(*)::int from conv where (old_status = 'sold') <> (sold_at is not null) or (old_status = 'on_hold') <> unavailable), 0,
  'Sold keeps Sold, On hold becomes Unavailable');

-- The migration's own step, on these cars: no car lost, no rego changed.
update public.cars c set status = v.new_status::public.car_status, sold_at = v.sold_at, unavailable = v.unavailable
from conv v where c.rego = v.rego;
alter table public.cars add constraint cars_status_kept check (status in ('needs_groom', 'ready', 'needs_service'));
select is((select count(*)::int from public.cars where rego like 'CV%'), 13, 'all 13 cars are still there');
select is(pg_temp.car('CVREADY'), 'unparked ready sold', 'CVREADY is Ready and Sold');
select is(pg_temp.car('CVPROG'), 'unparked needs_groom unavailable', 'CVPROG is Needs groom and Unavailable');
select is(pg_temp.car('CVPLAIN'), 'unparked ready', 'a car that was neither is untouched');
-- Its groom finishes: the car is Ready (finish_task's rule, now without "unless sold").
select is(pg_temp.gus($$select public.finish_task('35000000-0000-4000-8000-0000000000b1')$$), 'ok', 'Gus finishes CVPROG''s groom');
select is(pg_temp.car('CVPROG'), 'unparked ready unavailable', 'and CVPROG is Ready, still Unavailable');

-- 3. Adding a car (add_car). -----------------------------------------------------------------------------------------
select is(pg_temp.try_as(w.id, format($$select public.add_car(%L, true, null, 'used', 'Test car', 'Blue', 'needs_groom', 'ute', 'p35-yard', %L, null)$$, 'P35A0' || w.n, 'A1-' || w.n)),
  'ok', w.label || ' adds a car') from who w order by w.n;
select is(pg_temp.car('P35A0' || w.n), 'p35-yard/A1-' || w.n || ' needs_groom', w.label || '''s car is in its bay') from who w order by w.n;
select is((select new_or_used || ' ' || registered || ' ' || body_type from public.cars where rego = 'P35A01'), 'used true ute',
  'New or Used, Registered and the body type are kept');
select is(pg_temp.logged('P35A02'), 'car_saved', 'an added car is logged as a save');
select is(pg_temp.sal($$select public.add_car(' p35b01 ', null, ' s123 ', 'new', 'Test car', 'Red', 'ready', null, null, null, 'Keys in the office')$$),
  'ok', 'Sal adds a Ready car with a stock number and a note');
select is((select status || ' ' || stock_no || ' ' || new_or_used from public.cars where rego = 'P35B01'), 'ready S123 new',
  'it starts Ready, its stock number kept');
select is((select body from public.car_notes where rego = 'P35B01'), 'Keys in the office', 'its note is in Notes');
select is(pg_temp.sal($$select public.add_car(null, false, '40217', 'used', 'Test car', 'White', 'needs_groom', null, 'p35-yard', 'A1-10', null)$$),
  'ok', 'Sal adds a car with no rego yet');
select is((select rego || ' ' || registered || ' ' || stock_no from public.cars where stock_no = '40217'), '40217 false 40217',
  'its key is the stock number');
select is(pg_temp.sal($$select public.add_car('', false, '40299', 'used', 'Test car', 'Red', 'ready')$$), 'ok',
  'an empty rego counts as none, and the arguments with defaults may be left out');
select is(pg_temp.car('40299'), 'unparked ready', 'that car is added, not parked');
-- The refusals.
select is(pg_temp.sal(format($$select public.add_car('P35B02', true, null, %s, 'Test car', 'Red', 'needs_groom', null, null, null, null)$$, v)),
  '22023: Pick New or Used.', 'New or Used is required (' || v || ')') from unnest(array['null', '''old''']) v;
select is(pg_temp.sal(format($$select public.add_car('P35B02', true, null, 'new', 'Test car', 'Red', %s, null, null, null, null)$$, v)),
  '22023: A new car starts as Needs groom or Ready.', 'a new car can''t start as ' || v)
from unnest(array['''sold''', '''on_hold''', 'null']) v;
select is(pg_temp.sal($$select public.add_car(null, false, null, 'new', 'Test car', 'Red', 'needs_groom', null, null, null, null)$$),
  '22023: Type the stock number.', 'a car with no rego needs a stock number');
select is(pg_temp.sal(format($$select public.add_car('P35B02', true, %L, 'new', 'Test car', 'Red', 'needs_groom', null, null, null, null)$$, v)),
  '22023: Stock numbers are letters and numbers, up to 8.', 'stock number ' || v || ' is refused')
from unnest(array['AB-12', '123456789', 'A B']) v;
select is(pg_temp.sal(format($$select public.add_car(%L, true, null, 'new', 'Test car', 'Red', 'needs_groom', null, null, null, null)$$, v)),
  '22023: Regos are letters and numbers, up to 8.', 'rego ' || coalesce(v, 'none') || ' is refused')
from unnest(array['GB-101', 'ABCDEFGHI', null]) v;
select is(pg_temp.sal($$select public.add_car('P35B02', true, '40217', 'new', 'Test car', 'Red', 'needs_groom', null, null, null, null)$$),
  'P0001: That stock number is already used.', 'a stock number can''t be used twice');
select is(pg_temp.sal($$select public.add_car(null, false, 'P35A01', 'new', 'Test car', 'Red', 'needs_groom', null, null, null, null)$$),
  'P0001: That stock number is already used.', 'nor be a rego that is already a car''s key');
select is(pg_temp.sal($$select public.add_car('p35a01', true, null, 'new', 'Test car', 'Red', 'needs_groom', null, null, null, null)$$),
  'P0001: Rego already exists', 'a rego that exists is refused with the old words');
select is(pg_temp.sal($$select public.add_car('P35B02', true, null, 'new', 'Test car', 'Mauve', 'needs_groom', null, null, null, null)$$),
  '22023: Pick a colour from the list.', 'the colour must be in the list');
select is(pg_temp.sal($$select public.add_car('P35B02', true, null, 'new', 'Test car', 'Red', 'needs_groom', 'wagon', null, null, null)$$),
  '22023: Pick a body type from the list.', 'the body type must be in the list');
select is(pg_temp.sal($$select public.add_car('P35B02', true, null, 'new', 'Test car', 'Red', 'needs_groom', null, 'p35-yard', 'A1-10', null)$$),
  'P0001: Slot A1-10 is taken by Stock 40217.', 'a taken bay names the car in it');
select is(pg_temp.sal($$select public.add_car('P35B02', true, null, 'new', 'Test car', 'Red', 'needs_groom', null, 'p35-yard', null, null)$$),
  'P0001: A parked car needs both a yard and a slot.', 'a bay needs both parts');
select is(pg_temp.sal(format($$select public.add_car('P35B02', true, null, 'new', %s, 'Red', 'needs_groom', null, null, null, null)$$, v)),
  '22023: Type the make and model.', 'a blank make is refused (' || v || ')') from unnest(array['''   ''', 'null']) v;
select is(pg_temp.car('P35B02'), 'gone', 'none of the refusals added a car');
-- Picking up takes the job lock first, so no job can be sent to the car between the check and the pickup.
select is(pg_temp.sal($$select public.add_car('P35L01', true, null, 'used', 'Test car', 'Red', 'ready')$$), 'ok', 'Sal adds P35L01');
select is(pg_temp.sal($$select public.set_car_flag('P35L01', 'sold', true)$$), 'ok', 'and marks it Sold');
select ok(not exists (select 1 from pg_locks where pid = pg_backend_pid() and relation = 'public.tasks'::regclass
                      and mode = 'ShareRowExclusiveLock'), 'no job lock is held before the pickup');
select is(pg_temp.sal($$select public.mark_picked_up('P35L01')$$), 'ok', 'Sal marks it picked up');
select ok(exists (select 1 from pg_locks where pid = pg_backend_pid() and relation = 'public.tasks'::regclass
                  and mode = 'ShareRowExclusiveLock'), 'picking up took the job lock');

-- 4. Editing a car (edit_car) and registering a stock car. ---------------------------------------------------------
select is(pg_temp.gus($$select public.edit_car('P35A01', true, 'P35A01', 'S1', 'Test van', 'White', 'new', 'van', 'p35-yard', 'A1-1', null)$$),
  'ok', 'Gus edits a car''s details in its bay');
select is((select make || ' ' || colour || ' ' || body_type || ' ' || new_or_used || ' ' || stock_no from public.cars where rego = 'P35A01'),
  'Test van White van new S1', 'the details are saved');
select is(pg_temp.gus($$select public.edit_car('P35A01', true, 'P35A01', 'S1', 'Test van', 'White', null, 'van', 'p35-yard', 'A1-11', null)$$),
  'ok', 'Gus moves it, New or Used left blank');
select is(pg_temp.logged('P35A01'), 'car_saved | car_saved | car_moved:Cars test yard, row 1, bay 11',
  'the edit is a save and the move a move, with where it went');
select is((select new_or_used from public.cars where rego = 'P35A01'), 'new', 'blank New or Used keeps what the car had');
select is(pg_temp.car('P35A01'), 'p35-yard/A1-11 needs_groom', 'editing never touches the status');
select is(pg_temp.gus($$select public.edit_car('P35A01', true, 'P35Z01', 'S1', 'Test van', 'White', null, 'van', null, null, null)$$),
  '22023: A car''s rego can''t be changed.', 'a rego is never changed');
select is(pg_temp.gus($$select public.edit_car('P35A01', false, null, 'S1', 'Test van', 'White', null, 'van', null, null, null)$$),
  '22023: A car with a rego stays registered.', 'nor taken away');
select is(pg_temp.gus($$select public.edit_car('40217', false, null, '40218', 'Test car', 'White', null, null, 'p35-yard', 'A1-10', null)$$),
  '22023: Register the car before changing its stock number.', 'a stock car''s key stays until it is registered');
select is(pg_temp.gus($$select public.edit_car('P35A02', true, 'P35A02', 'S1', 'Test car', 'Blue', null, 'ute', 'p35-yard', 'A1-2', null)$$),
  'P0001: That stock number is already used.', 'a stock number another car has is refused');
select is(pg_temp.gus($$select public.edit_car('P35Q99', true, 'P35Q99', null, 'Test car', 'Blue', null, null, null, null, null)$$),
  'P0001: Unknown car: P35Q99', 'an unknown car is refused');
select is(pg_temp.gus($$select public.edit_car('P35A01', true, 'P35A01', 'S1', ' ', 'White', null, 'van', 'p35-yard', 'A1-11', null)$$),
  '22023: Type the make and model.', 'a blank make is refused');

-- Registering: the stock car has a job in progress, a note and history; all follow the new rego.
insert into public.tasks (id, type, rego, created_by, assigned_to, status, started_at) values
  ('35000000-0000-4000-8000-0000000000b2', 'Groom car', '40217', '35000000-0000-4000-8000-000000000002',
   '35000000-0000-4000-8000-000000000001', 'in_progress', now());
insert into public.car_notes (rego, body, created_by) values ('40217', 'Waiting on plates', '35000000-0000-4000-8000-000000000002');
-- An earlier car with the same key, removed before this one was added: its rows stay where they are.
insert into public.task_log (at, staff_id, action, rego) values
  ('2026-12-01 09:00+13', '35000000-0000-4000-8000-000000000002', 'car_saved', '40217'),
  ('2026-12-01 12:00+13', '35000000-0000-4000-8000-000000000002', 'car_removed', '40217');
insert into public.tasks (id, type, rego, created_by, created_at, status) values
  ('35000000-0000-4000-8000-0000000000b9', 'Groom car', '40217', '35000000-0000-4000-8000-000000000002',
   '2026-12-01 10:00+13', 'cancelled');
insert into public.car_notes (rego, body, created_by, created_at)
values ('40217', 'The earlier car', '35000000-0000-4000-8000-000000000002', '2026-12-01 11:00+13');
select is(pg_temp.gus($$select public.edit_car('40217', true, 'P35A03', '40217', 'Test car', 'White', 'used', null, 'p35-yard', 'A1-10', null)$$),
  'P0001: Rego already exists', 'registering with a rego another car has is refused');
select is(pg_temp.gus($$select public.edit_car('40217', true, ' p35r01 ', '40217', 'Test car', 'White', 'used', null, 'p35-yard', 'A1-10', null)$$),
  'ok', 'Gus registers the stock car');
select is((select rego || ' ' || registered || ' ' || stock_no from public.cars where stock_no = '40217'), 'P35R01 true 40217',
  'its key is the rego now, its stock number kept');
select is(pg_temp.car('40217'), 'gone', 'the stock number is no longer a key');
select is((select rego from public.tasks where id = '35000000-0000-4000-8000-0000000000b2'), 'P35R01', 'its job in progress follows');
select is((select rego from public.car_notes where body = 'Waiting on plates'), 'P35R01', 'its note follows');
select is(pg_temp.logged('P35R01'), 'car_saved | car_registered:40217', 'its history follows, and registering is logged once');
select is(pg_temp.logged('40217'), 'car_saved | car_removed', 'the earlier car''s history stays under the stock number');
select is((select rego from public.tasks where id = '35000000-0000-4000-8000-0000000000b9'), '40217', 'as does its job');
select is((select rego from public.car_notes where body = 'The earlier car'), '40217', 'and its note');
select is(pg_temp.gus($$select public.finish_task('35000000-0000-4000-8000-0000000000b2')$$), 'ok', 'its groom finishes');
select is(pg_temp.car('P35R01'), 'p35-yard/A1-10 ready', 'and makes the registered car Ready');
-- A rego that is the same as the stock number: registered, the key kept.
select is(pg_temp.sal($$select public.add_car(null, false, '40400', 'used', 'Test car', 'White', 'needs_groom', null, null, null, null)$$),
  'ok', 'Sal adds stock car 40400');
select is(pg_temp.gus($$select public.edit_car('40400', true, '40400', '40401', 'Test car', 'White', null, null, null, null, null)$$),
  '22023: The rego is the same as the stock number, so keep the stock number.',
  'registering with the stock number as the rego can''t change the stock number too');
select is(pg_temp.gus($$select public.edit_car('40400', true, '40400', null, 'Test car', 'White', null, null, null, null, null)$$),
  '22023: The rego is the same as the stock number, so keep the stock number.', 'or clear it');
select is(pg_temp.gus($$select public.edit_car('40400', true, '40400', '40400', 'Test car', 'White', null, null, null, null, null)$$),
  'ok', 'Gus registers it with the same number as its rego');
select is((select rego || ' ' || registered || ' ' || stock_no from public.cars where rego = '40400'), '40400 true 40400',
  'it is registered and keeps its key');
select is(pg_temp.logged('40400'), 'car_saved | car_registered:40400 | car_saved', 'registering is logged, then the save');
-- A rego is never another car's stock number, nor a stock number another car's rego (capitals don't matter).
select is(pg_temp.sal($$select public.add_car('s123', true, null, 'used', 'Test car', 'Red', 'ready')$$),
  'P0001: That rego is another car''s stock number.', 'a new car''s rego can''t be another car''s stock number');
select is(pg_temp.sal($$select public.add_car('P35K01', true, 'p35a02', 'used', 'Test car', 'Red', 'ready')$$),
  'P0001: That stock number is another car''s rego.', 'nor its stock number another car''s rego');
select is(pg_temp.sal($$select public.add_car('P35K01', true, '40299', 'used', 'Test car', 'Red', 'ready')$$),
  'P0001: That stock number is already used.', 'a stock car''s number is a stock number already used');
select is(pg_temp.gus($$select public.edit_car('40299', true, 'S123', '40299', 'Test car', 'Red', null, null, null, null, null)$$),
  'P0001: That rego is another car''s stock number.', 'registering under another car''s stock number is refused');
select is(pg_temp.gus($$select public.edit_car('P35B01', true, 'P35B01', 'P35A02', 'Test car', 'Red', null, null, null, null, null)$$),
  'P0001: That stock number is another car''s rego.', 'as is changing a stock number to another car''s rego');
select is(pg_temp.gus($$select public.edit_car('40400', true, '40400', '40400', 'Test car', 'White', null, null, null, null, null)$$),
  'ok', 'a car whose rego is its own stock number still saves');
select is(pg_temp.gus($$select public.edit_car('P35R01', true, 'P35R01', '40217', 'Test car', 'White', null, null, 'p35-yard', 'A1-10', null)$$),
  'ok', 'and a car keeps its own stock number');
select is(pg_temp.gus(format($$select public.save_car('S123', 'Test car', 'Red', null, null, %s)$$, v)),
  'P0001: That rego is another car''s stock number.', 'an old app can''t add a car under another car''s stock number (new: ' || v || ')')
from unnest(array['true', 'false']) v;
select is(pg_temp.car(k), 'gone', 'none of these added ' || k) from unnest(array['S123', 'P35K01']) k;
select is((select stock_no from public.cars where rego = '40299'), '40299', 'and 40299 is still a stock car');

-- 5. Sold and Unavailable (set_car_flag). --------------------------------------------------------------------------
select is(pg_temp.gus($$select public.set_car_flag('P35A02', 'sold', true)$$),
  '42501: Only sales and managers can change Sold or Unavailable.', 'a groomer can''t mark a car Sold');
select is(pg_temp.gus($$select public.set_car_flag('P35A02', 'unavailable', true)$$),
  '42501: Only sales and managers can change Sold or Unavailable.', 'or Unavailable');
select is(pg_temp.try_as(w.id, format($$select public.set_car_flag(%L, 'sold', true)$$, 'P35A0' || w.n)), 'ok',
  w.label || ' marks a car Sold') from who w where w.flags order by w.n;
select is(pg_temp.try_as(w.id, format($$select public.set_car_flag(%L, 'unavailable', true)$$, 'P35A0' || w.n)), 'ok',
  w.label || ' marks a car Unavailable') from who w where w.flags order by w.n;
select is(pg_temp.car('P35A0' || w.n), 'p35-yard/A1-' || w.n || ' needs_groom sold unavailable', w.label || '''s car has both flags')
from who w where w.flags order by w.n;
select is(pg_temp.sal($$select public.set_car_flag('P35A02', 'sold', true)$$), 'ok', 'marking it Sold again works');
select is(pg_temp.sal($$select public.set_car_flag('P35A02', 'unavailable', false)$$), 'ok', 'Sal makes it Available');
select is(pg_temp.sal($$select public.set_car_flag('P35A02', 'unavailable', false)$$), 'ok', 'twice');
select is(pg_temp.logged('P35A02'), 'car_saved | car_flag:Sold | car_flag:Unavailable | car_flag:Available',
  'only real changes are logged, with what changed');
select is(pg_temp.sal($$select public.set_car_flag('P35A02', 'reserved', true)$$), '22023: Pick Sold or Unavailable.', 'only the two flags');
select is(pg_temp.sal($$select public.set_car_flag('P35A02', 'sold', null)$$), '22023: Pick Sold or Unavailable.', 'on or off');

-- 6. The old app: set_car_status and save_car. -----------------------------------------------------------------------
-- Phase 36 (20261223000100_jobs.sql): nobody sets Needs groom or Ready by hand any more.
select is(pg_temp.try_as(w.id, format($$select public.set_car_status(%L, 'ready')$$, 'P35A0' || w.n)),
  '22023: Send a job instead.', w.label || ' can''t mark a car Ready') from who w order by w.n;
select is(pg_temp.try_as(w.id, format($$select public.set_car_status(%L, 'needs_groom')$$, 'P35A0' || w.n)),
  '22023: Send a job instead.', w.label || ' can''t mark it Needs groom') from who w order by w.n;
select is(pg_temp.gus($$select public.set_car_status('P35A01', 'sold')$$),
  '42501: Only sales and managers can change Sold or Unavailable.', 'an old app''s Sold, from a groomer, is refused');
select is(pg_temp.gus($$select public.set_car_status('P35A01', 'on_hold')$$),
  '42501: Only sales and managers can change Sold or Unavailable.', 'and its On hold');
select is(pg_temp.sal($$select public.set_car_flag('P35A02', 'sold', false)$$), 'ok', 'Sal makes P35A02 not sold');
select is(pg_temp.sal($$select public.set_car_status('P35A02', 'sold')$$), 'ok', 'an old app''s Sold, from sales');
select is(pg_temp.sal($$select public.set_car_status('P35A02', 'on_hold')$$), 'ok', 'and its On hold');
select is(pg_temp.car('P35A02'), 'p35-yard/A1-2 needs_groom sold unavailable', 'set the flags and kept the status');
select is((select string_agg(note, ',' order by id) from public.task_log where rego = 'P35A02' and action = 'car_flag'),
  'Sold,Unavailable,Available,Not sold,Sold,Unavailable', 'logged as flag changes');
select is(pg_temp.gus($$select public.save_car('P35A02', 'Test car', 'Blue', 'p35-yard', 'A1-12', false, null, 'keep')$$), 'ok',
  'an old app moves a car');
select is(pg_temp.car('P35A02'), 'p35-yard/A1-12 needs_groom sold unavailable', 'the move kept the flags');
select is(pg_temp.gus($$select public.save_car('P35C01', 'Test car', 'Blue', 'p35-yard', 'A1-13', true)$$), 'ok', 'an old app adds a car');
select is((select status || ' ' || registered || ' ' || coalesce(new_or_used, 'blank') from public.cars where rego = 'P35C01'),
  'needs_groom true blank', 'as Needs groom, registered, New or Used blank');
select is(pg_temp.gus($$select public.save_car('P35C01', 'Test car', 'Mauve')$$), '22023: Pick a colour from the list.',
  'an old app''s colour must be in the list');
select is(pg_temp.gus($$select public.save_car('P35C01', 'Test car', 'Blue', 'p35-yard', 'A1-12')$$),
  'P0001: Slot A1-12 is taken by P35A02.', 'its bay checks are as before');

-- 7. Picked up (mark_picked_up) and Remove car. --------------------------------------------------------------------
select is(pg_temp.gus($$select public.mark_picked_up('P35A01')$$), 'P0001: Only a sold car can be picked up.', 'an unsold car isn''t picked up');
select is(pg_temp.gus($$select public.remove_car('P35A02')$$), 'P0001: P35A02 is sold. Mark it picked up instead.',
  'a sold car can''t be removed');
-- A car with a job still to do isn't picked up (L10).
insert into public.tasks (id, type, rego, created_by, status) values
  ('35000000-0000-4000-8000-0000000000b5', 'Groom car', 'P35A06', '35000000-0000-4000-8000-000000000002', 'queued');
select is(pg_temp.sal($$select public.mark_picked_up('P35A06')$$),
  'P0001: P35A06 still has a job waiting. Finish or remove it first.', 'a sold car with a job waiting isn''t picked up');
update public.tasks set status = 'cancelled' where id = '35000000-0000-4000-8000-0000000000b5';
select is(pg_temp.try_as(w.id, format($$select public.mark_picked_up(%L)$$, 'P35A0' || w.n)), 'ok',
  w.label || ' marks a sold car picked up') from who w where w.flags order by w.n;
select is(pg_temp.car('P35A0' || w.n), 'unparked needs_groom sold unavailable picked-up', w.label || '''s car left its bay and is kept')
from who w where w.flags order by w.n;
select is(pg_temp.logged('P35A03'), 'car_saved | car_flag:Sold | car_flag:Unavailable | car_picked_up',
  'picking up is logged');
select is(pg_temp.sal(format($$select public.%s$$, f)), 'P0001: P35A03 has been picked up.', f || ' leaves a picked-up car alone')
from unnest(array['mark_picked_up(''P35A03'')', 'remove_car(''P35A03'')', 'set_car_flag(''P35A03'', ''sold'', false)',
  'set_car_status(''P35A03'', ''sold'')', 'edit_car(''P35A03'', true, ''P35A03'', null, ''Test car'', ''Blue'', null, null, null, null, null)',
  'save_car(''P35A03'', ''Test car'', ''Blue'')']) f;
-- Coming back (M1a): only a registered car, added again with the same rego. Any other match is refused.
select is(pg_temp.sal($$select public.add_car(null, false, 'P35A03', 'new', 'Test car', 'Red', 'ready', null, null, null, null)$$),
  'P0001: That stock number is already used.', 'a stock number equal to a picked-up car''s rego is refused');
select is(pg_temp.sal($$select public.add_car(null, false, '40300', 'used', 'Test car', 'Red', 'ready', null, null, null, null)$$),
  'ok', 'Sal adds stock car 40300');
select is(pg_temp.sal($$select public.add_car('P35E01', true, 'S900', 'used', 'Test car', 'Red', 'ready', null, null, null, null)$$),
  'ok', 'and P35E01 with stock number S900');
select is(pg_temp.sal(format($$select public.%s$$, f)), 'ok', 'Sal: ' || f)
from unnest(array['set_car_flag(''40300'', ''sold'', true)', 'mark_picked_up(''40300'')',
                  'set_car_flag(''P35E01'', ''sold'', true)', 'set_car_flag(''P35E01'', ''unavailable'', true)',
                  'mark_picked_up(''P35E01'')']) f;
select is(pg_temp.sal($$select public.add_car('40300', true, null, 'used', 'Test car', 'Red', 'ready', null, null, null, null)$$),
  'P0001: Rego already exists', 'a rego equal to a picked-up stock car''s number is refused');
select is(pg_temp.sal($$select public.add_car(null, false, '40300', 'used', 'Test car', 'Red', 'ready', null, null, null, null)$$),
  'P0001: That stock number is already used.', 'a picked-up stock car never comes back');
select is(pg_temp.gus($$select public.save_car('40300', 'Test car', 'Red', null, null, true)$$),
  'P0001: Rego already exists', 'not even from an old app');
select is(pg_temp.sal($$select public.add_car(null, false, 'S900', 'used', 'Test car', 'Red', 'ready', null, null, null, null)$$),
  'P0001: That stock number is already used.', 'a picked-up car''s stock number can''t be another car''s key');
select is(pg_temp.sal($$select public.add_car('P35E02', true, 'S900', 'used', 'Test car', 'Red', 'ready', null, null, null, null)$$),
  'P0001: That stock number is already used.', 'or another car''s stock number');
select is(pg_temp.car(k), 'unparked needs_groom sold' || case when k = 'P35E01' then ' unavailable' else '' end || ' picked-up', k || ' is still picked up')
from unnest(array['40300', 'P35E01']) k;
-- M2: a groomer brings a car back still Sold, with its date and Unavailable as they were; sales bring it back fresh.
update public.cars set sold_at = '2026-12-10 10:00+13' where rego = 'P35A03';
select is(pg_temp.gus($$select public.add_car('P35A03', true, null, 'new', 'Test car', 'Red', 'ready', 'hatch', 'p35-yard', 'A1-3', null)$$),
  'ok', 'Gus brings the car back with the same rego (open question 4)');
select is(pg_temp.car('P35A03') || ' ' || (select sold_at = '2026-12-10 10:00+13' from public.cars where rego = 'P35A03'),
  'p35-yard/A1-3 ready sold unavailable true', 'a groomer brings it back still Sold, from the same date, and Unavailable');
select is((select count(*)::int from public.task_log where rego = 'P35A03'), 5, 'and its history is kept');
select is(pg_temp.sal($$select public.add_car('P35E01', true, 'S900', 'new', 'Test car', 'Blue', 'needs_groom', null, null, null, null)$$),
  'ok', 'Sal brings P35E01 back');
select is(pg_temp.car('P35E01'), 'unparked needs_groom', 'sales bring it back fresh: not sold, not unavailable');
select is(pg_temp.gus($$select public.save_car('P35A04', 'Test car', 'Blue', null, null, true)$$), 'ok',
  'an old app adds a picked-up car again');
select is(pg_temp.car('P35A04'), 'unparked needs_groom sold unavailable', 'from a groomer it is back, Needs groom, still Sold and Unavailable');
select is(pg_temp.sal($$select public.mark_picked_up('P35A04')$$), 'ok', 'Sal marks it picked up again');
select is(pg_temp.sal($$select public.save_car('P35A04', 'Test car', 'Blue', null, null, true)$$), 'ok', 'and adds it from an old app');
select is(pg_temp.car('P35A04'), 'unparked needs_groom', 'from sales it is back with no flags');
select is(pg_temp.gus($$select public.remove_car('P35A01', 'Off to auction')$$), 'ok', 'an unsold car is still removed');
select is(pg_temp.car('P35A01'), 'gone', 'and is gone');
select is(pg_temp.sal($$select public.mark_picked_up('P35Q99')$$), 'P0001: Unknown car: P35Q99', 'an unknown car is refused');
-- A sold car's groom still finishes as Ready while it is on the board, never once it is picked up.
insert into public.tasks (id, type, rego, created_by, assigned_to, status, started_at) values
  ('35000000-0000-4000-8000-0000000000b3', 'Groom car', 'P35A05', '35000000-0000-4000-8000-000000000002',
   '35000000-0000-4000-8000-000000000001', 'in_progress', now()),
  ('35000000-0000-4000-8000-0000000000b4', 'Groom car', 'P35A02', '35000000-0000-4000-8000-000000000002',
   '35000000-0000-4000-8000-000000000007', 'in_progress', now());
select is(pg_temp.gus($$select public.finish_task('35000000-0000-4000-8000-0000000000b3')$$), 'ok', 'a picked-up car''s groom finishes');
select is(pg_temp.car('P35A05'), 'unparked needs_groom sold unavailable picked-up', 'and doesn''t touch the car');
update public.cars set picked_up_at = null, yard_id = 'p35-yard', slot = 'A1-14' where rego = 'P35A02';
select is(pg_temp.try_as('35000000-0000-4000-8000-000000000007', $$select public.finish_task('35000000-0000-4000-8000-0000000000b4')$$), 'ok',
  'a sold car''s groom finishes');
select is(pg_temp.car('P35A02'), 'p35-yard/A1-14 ready sold unavailable', 'and makes it Ready');

-- 8. Shared colours (add_colour). ----------------------------------------------------------------------------------
select is(pg_temp.gus($$select public.add_colour('  midnight   blue ', 'Dark blue')$$), 'ok', 'Gus adds a colour');
select is((select paint || ' ' || (added_by = '35000000-0000-4000-8000-000000000001') from public.colours where name = 'Midnight blue'),
  'Dark blue true', 'tidied, capitalised and kept with its paint');
select is(pg_temp.read_as('35000000-0000-4000-8000-000000000002', $$select public.add_colour('MIDNIGHT BLUE', 'Red')$$),
  'Midnight blue', 'the same name in other capitals returns the one in the list');
select is(pg_temp.read_as('35000000-0000-4000-8000-000000000002', $$select public.add_colour('pearl WHITE', 'Red')$$),
  'Pearl white', 'as does a starting colour');
select is(pg_temp.read_as('35000000-0000-4000-8000-000000000002', format($$select public.add_colour(%L, 'Yellow')$$, 'k' || chr(333) || 'whai')),
  'K' || chr(333) || 'whai', 'macrons are letters');
select is(pg_temp.read_as('35000000-0000-4000-8000-000000000001',
  format($$select count(*)::text from public.colours where name = %L$$, 'K' || chr(333) || 'whai')),
  '1', 'and everyone signed in reads the list');
select is(pg_temp.gus(format($$select public.add_colour(%L, 'Red')$$, v)),
  '22023: Colour names use letters, spaces and hyphens, 2 to 20 of them.', 'colour name ' || l || ' is refused')
from (values ('R', 'of one letter'), ('Very very very long red', 'of 23 letters'), ('Red2', 'with a number'), ('Red!', 'with a mark'),
             ('-Red', 'starting with a hyphen'), ('Red' || chr(8203) || 'dish', 'with a zero-width space'),
             ('Red' || chr(8238) || 'dish', 'with a direction mark'), ('Red' || chr(9) || 'dish', 'with a tab'),
             ('Red' || chr(12644) || 'dish', 'with a Hangul filler'), ('R' || chr(1077) || 'd', 'with a Cyrillic look-alike'),
             ('Ro' || chr(773) || 'se', 'with a combining mark'), (chr(1056) || 'ed', 'starting with a Cyrillic letter'),
             ('R' || chr(233) || 'd', 'with an accent that isn''t a macron'), (null, 'empty')) v (v, l);
select is(pg_temp.read_as('35000000-0000-4000-8000-000000000002', format($$select public.add_colour(%L, 'Yellow')$$, 'ko' || chr(772) || 'whai')),
  'K' || chr(333) || 'whai', 'a macron typed as a combining mark is the same colour');
select is(pg_temp.read_as('35000000-0000-4000-8000-000000000002', format($$select public.add_colour(%L, 'Blue')$$, chr(332) || 'cean')),
  chr(332) || 'cean', 'a capital macron vowel starts a name');
select is(pg_temp.gus(format($$select public.add_colour('Rosy', %s)$$, v)), '22023: Pick the closest paint for this colour.',
  'paint ' || v || ' is refused') from unnest(array['''Pink''', 'null']) v;
select is(pg_temp.gus(format($$select public.add_colour(%L, 'Red')$$, 'Test colour ' || c)), 'ok', 'Gus adds colour ' || c)
from unnest(array['b', 'c', 'd', 'e']) c;
select is(pg_temp.gus($$select public.add_colour('Test colour f', 'Red')$$), 'P0001: You''ve added 5 colours today. Try again tomorrow.',
  'a sixth colour in a day is refused');
select is(pg_temp.read_as('35000000-0000-4000-8000-000000000001', $$select public.add_colour('test colour B', 'Red')$$),
  'Test colour b', 'one already in the list is still found');
select is((select count(*)::int from public.task_log where action = 'colour_added' and rego is not null), 0, 'colour rows have no rego');
select is((select count(*)::int from public.task_log where staff_id = '35000000-0000-4000-8000-000000000001' and action = 'colour_added'), 5,
  'each new colour is logged once');
update public.task_log set at = at - interval '25 hours'
where staff_id = '35000000-0000-4000-8000-000000000001' and action = 'colour_added';
select is(pg_temp.gus($$select public.add_colour('Test colour f', 'Red')$$), 'ok', 'a day later Gus adds another');
insert into public.colours (name, paint, added_by)
select 'Filler ' || chr(96 + i / 26 + 1) || chr(97 + i % 26), 'Grey', '35000000-0000-4000-8000-000000000004'
from generate_series(1, 80 - (select count(*)::int from public.colours where added_by is not null)) i;
select is(pg_temp.sal($$select public.add_colour('One more', 'Red')$$), 'P0001: The colour list is full. Ask your manager.',
  'the list stops at 80 added colours');
select is(pg_temp.sal($$select public.add_colour('Midnight blue', 'Red')$$), 'ok', 'a colour in the list is still found');

-- 9. Cars page columns (set_car_columns, staff_prefs). -------------------------------------------------------------
select is(pg_temp.sal($$select public.set_car_columns(array['rego', 'colour', 'status', 'changed'])$$), 'ok', 'Sal picks columns');
select is(pg_temp.sal($$select public.set_car_columns(array['status', 'rego'])$$), 'ok', 'and changes them');
select is(pg_temp.read_as('35000000-0000-4000-8000-000000000002', $$select array_to_string(car_columns, ',') from public.staff_prefs$$),
  'status,rego', 'Sal reads her columns, in her order');
select is(pg_temp.gus($$select public.set_car_columns(array['where'])$$), 'ok', 'Gus picks one');
select is(pg_temp.read_as('35000000-0000-4000-8000-000000000001', $$select string_agg(array_to_string(car_columns, ','), ';') from public.staff_prefs$$),
  'where', 'and reads only his own');
select is(pg_temp.sal(format($$select public.set_car_columns(%s)$$, v)), '22023: Pick at least one column.', 'no columns: ' || v)
from unnest(array['array[]::text[]', 'null']) v;
select is(pg_temp.sal(format($$select public.set_car_columns(%s)$$, v)), '22023: That column isn''t on the Cars page.', 'unknown: ' || v)
from unnest(array['array[''rego'', ''price'']', 'array[''rego'', null]']) v;
select is(pg_temp.sal($$select public.set_car_columns(array['rego', 'rego'])$$), '22023: Each column can be picked once.', 'no column twice');
select is(pg_temp.sal($$select public.set_car_columns(array[['rego', 'colour'], ['status', 'notes']])$$),
  '22023: Send the columns as one list.', 'a list of lists is refused');

-- 10. The newest note per car (car_notes_latest). ------------------------------------------------------------------
insert into public.car_notes (rego, body, created_by, created_at) values
  ('P35A02', 'Older', '35000000-0000-4000-8000-000000000002', now() - interval '2 days'),
  ('P35A02', 'Newest', '35000000-0000-4000-8000-000000000006', now() - interval '1 day'),
  ('P35A04', 'Back again', '35000000-0000-4000-8000-000000000002', now()),
  ('P35A05', 'Picked up today', '35000000-0000-4000-8000-000000000002', now()),
  ('P35A06', 'Picked up long ago', '35000000-0000-4000-8000-000000000002', now());
update public.cars set picked_up_at = now() - interval '31 days' where rego = 'P35A06';
select is(pg_temp.read_as('35000000-0000-4000-8000-000000000001',
  $$select string_agg(rego || ':' || body, ',' order by rego) from public.car_notes_latest() where rego like 'P35A0%'$$),
  'P35A02:Newest,P35A04:Back again,P35A05:Picked up today', 'the newest note of each car on the board or picked up in 30 days');

-- 11. Who may call what. ---------------------------------------------------------------------------------------------
select is(has_function_privilege(r, f, 'execute'), r = 'authenticated',
  r || (case when r = 'authenticated' then ' can' else ' can''t' end) || ' run ' || f)
from unnest(array['public', 'anon', 'authenticated', 'service_role']) r,
     unnest(array['public.add_car(text, boolean, text, text, text, text, text, text, text, text, text)',
                  'public.edit_car(text, boolean, text, text, text, text, text, text, text, text, text)',
                  'public.set_car_flag(text, text, boolean)', 'public.mark_picked_up(text)', 'public.add_colour(text, text)',
                  'public.set_car_columns(text[])', 'public.car_notes_latest()', 'public.remove_car(text, text)',
                  'public.save_car(text, text, text, text, text, boolean, text, text)']) f
where r <> 'public';
select ok(not has_function_privilege(r, f, 'execute'), r || ' can''t run ' || f)
from unnest(array['anon', 'authenticated', 'service_role']) r,
     unnest(array['private.old_status_conversion()', 'private.car_label(text, boolean)', 'private.car_key(boolean, text, text)',
                  'private.board_car(text)', 'private.check_bay(text, text, text)', 'private.check_body_type(text)',
                  'private.check_colour(text)', 'private.car_note(public.staff, text)',
                  'private.log_car_save(uuid, text, boolean, text, text, text, text)',
                  'private.sets_car_flags(public.staff_role)']) f;
select ok((select bool_and(prosecdef and proconfig = array['search_path=""']) from pg_proc
           where oid in ('public.add_car(text, boolean, text, text, text, text, text, text, text, text, text)'::regprocedure,
                         'public.edit_car(text, boolean, text, text, text, text, text, text, text, text, text)'::regprocedure,
                         'public.set_car_flag(text, text, boolean)'::regprocedure, 'public.mark_picked_up(text)'::regprocedure,
                         'public.add_colour(text, text)'::regprocedure, 'public.set_car_columns(text[])'::regprocedure,
                         'public.car_notes_latest()'::regprocedure, 'public.remove_car(text, text)'::regprocedure,
                         'public.set_car_status(text, public.car_status)'::regprocedure,
                         'public.finish_task(uuid, text, boolean)'::regprocedure,
                         'public.save_car(text, text, text, text, text, boolean, text, text)'::regprocedure)),
  'every car function runs as its owner with an empty search_path');
select is(pg_temp.try_as('35000000-0000-4000-8000-0000000000ff', format($$select public.%s$$, f)),
  '42501: You are not signed in as a staff member.', 'a caller with no staff row can''t run ' || f)
from unnest(array['add_car(''P35D01'', true, null, ''new'', ''Test car'', ''Red'', ''ready'', null, null, null, null)',
                  'set_car_flag(''P35A02'', ''sold'', false)', 'mark_picked_up(''P35A02'')', 'add_colour(''Lilac'', ''Purple'')',
                  'set_car_columns(array[''rego''])']) f;
select is(pg_temp.try_ended('35000000-0000-4000-8000-000000000002', format($$select public.%s$$, f)),
  '42501: You are not signed in as a staff member.', 'an ended session can''t run ' || f)
from unnest(array['edit_car(''P35A02'', true, ''P35A02'', null, ''Test car'', ''Red'', null, null, null, null, null)',
                  'set_car_flag(''P35A02'', ''sold'', false)', 'add_colour(''Lilac'', ''Purple'')']) f;
select is(pg_temp.read_as('35000000-0000-4000-8000-0000000000ff', $$select count(*)::text from public.colours$$), '0',
  'a caller with no staff row reads no colours');
update public.staff set active = false where id = '35000000-0000-4000-8000-000000000002';
select is(pg_temp.sal(format($$select public.%s$$, f)), '42501: This login is turned off. Ask Tracy or RJ.', 'a turned-off login can''t run ' || f)
from unnest(array['set_car_flag(''P35A02'', ''sold'', false)', 'mark_picked_up(''P35A02'')', 'add_colour(''Lilac'', ''Purple'')']) f;
update public.staff set active = true where id = '35000000-0000-4000-8000-000000000002';

-- The admin's car rows stay hidden from everyone but an admin, as every admin row is (20261215000000).
select is(pg_temp.read_as('35000000-0000-4000-8000-000000000002',
  $$select count(*)::text from public.task_log where rego = 'P35A06' and action in ('car_flag', 'car_picked_up')$$), '0',
  'sales can''t read the admin''s flag and pickup rows');
select is(pg_temp.read_as('35000000-0000-4000-8000-000000000006',
  $$select count(*)::text from public.task_log where rego = 'P35A06' and action in ('car_flag', 'car_picked_up')$$), '3',
  'the admin reads them');

-- 12. The sample cars (local stack only) load with the flags. -------------------------------------------------------
delete from public.cars where true;
select private.seed_cars();
select is((select string_agg(rego || case when sold_at is not null then ' sold' else '' end || case when unavailable then ' unavailable' else '' end,
  ',' order by rego) from public.cars where sold_at is not null or unavailable), 'GBA303 sold,GBA525 unavailable,GBC727 sold,GBE441 unavailable',
  'the sample cars that were Sold or On hold have the flags');
select is((select count(*)::int from public.cars where new_or_used is null), 0, 'and every sample car is New or Used');
select is((select count(*)::int from public.cars where yard_id = 'moorhouse'), 10, 'Phase 37: Moorhouse has 10 sample cars (the demo adds two stock cars)');
select is((select count(*)::int from public.cars where yard_id = 'st-david'), 8, 'and St David St has 8');
select is((select string_agg(rego || ' ' || away_note, ',' order by rego) from public.cars where yard_id is null), 'GBH404 Panel shop,GBH515 Airport',
  'and two cars are in no yard, each with an away note');
select is((select count(*)::int from public.cars where slot is not null and yard_id is not null) , 18, 'every car with a yard is in a bay (18), none lost to a missing bay');

select * from finish();
rollback;
