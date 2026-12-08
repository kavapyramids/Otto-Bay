-- Phase 28: the quiet layout history (20261216000000_bay_names.sql, part 3). Each layout save that changed something
-- keeps a before and after of the yard from the database's own tables; every staff role reads them through
-- yard_layout_history, with the admin shown as "Office" to everyone but an admin. pgTAP, run against the local stack
-- only (never live), all inside one transaction that is rolled back. Run with `supabase test db`.
begin;
create extension if not exists pgtap with schema extensions;
set search_path to extensions, public;
select no_plan();

-- Runs p_sql with the given JWT claims, through the authenticated role like the API does. Returns 'ok', or
-- 'SQLSTATE: message' when it is refused. (As bay_names.test.sql.)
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
  drop table if exists pg_temp.new_sections, pg_temp.new_slots;
  return 'ok';
end $$;

create function pg_temp.try_as(p_who uuid, p_sql text) returns text language sql as $$
  select pg_temp.try_claims(jsonb_build_object('sub', p_who, 'role', 'authenticated'), p_sql);
$$;

create function pg_temp.try_ended(p_who uuid, p_sql text) returns text language sql as $$
  select pg_temp.try_claims(jsonb_build_object('sub', p_who, 'role', 'authenticated',
    'session_id', 'cccccccc-2816-4000-8000-0000000000ee'), p_sql);
$$;

-- The text p_sql returns to p_who (one value), read as the API does.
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

-- The test yard's sections and bays as save_yard_layout takes them.
create function pg_temp.cur_sections() returns jsonb language sql as $$
  select coalesce(jsonb_agg(to_jsonb(s) - 'yard_id' order by s.prefix), '[]') from public.sections s where s.yard_id = 'lh-yard';
$$;
create function pg_temp.cur_slots() returns jsonb language sql as $$
  select coalesce(jsonb_agg(jsonb_build_object('code', code, 'x', x, 'y', y, 'vertical', vertical, 'section_id', section_id,
                                               'name', name) order by code), '[]')
  from public.slots where yard_id = 'lh-yard';
$$;
create function pg_temp.save_sql(p_sections jsonb, p_slots jsonb, p_name text default null) returns text language sql as $$
  select format('select public.save_yard_layout(%L, %L, %L::jsonb, %L::jsonb)', 'lh-yard',
    coalesce(p_name, (select name from public.yards where id = 'lh-yard')), p_sections, p_slots);
$$;
-- The sections with one key of the section with letter p_letter set to p_value.
create function pg_temp.set_section(p_letter text, p_key text, p_value jsonb) returns jsonb language sql as $$
  select jsonb_agg(case when e ->> 'prefix' = p_letter then jsonb_set(e, array[p_key], p_value) else e end)
  from jsonb_array_elements(pg_temp.cur_sections()) e;
$$;

create function pg_temp.changes() returns int language sql as $$
  select count(*)::int from public.yard_layout_changes where yard_id = 'lh-yard';
$$;
create function pg_temp.last_before() returns jsonb language sql as $$
  select before from public.yard_layout_changes order by log_id desc limit 1;
$$;
create function pg_temp.last_after() returns jsonb language sql as $$
  select after from public.yard_layout_changes order by log_id desc limit 1;
$$;
create function pg_temp.section_of(p_snapshot jsonb, p_letter text) returns jsonb language sql as $$
  select e from jsonb_array_elements(p_snapshot -> 'sections') e where e ->> 'letter' = p_letter;
$$;

insert into auth.users (id, email, created_at) values
  ('28160000-0000-4000-8000-000000000001', 'lhgroomer@groomersbay.test', now()),
  ('28160000-0000-4000-8000-000000000002', 'lhsales@groomersbay.test', now()),
  ('28160000-0000-4000-8000-000000000003', 'lhmanager@groomersbay.test', now()),
  ('28160000-0000-4000-8000-000000000004', 'lhgm@groomersbay.test', now()),
  ('28160000-0000-4000-8000-000000000005', 'lhadmin@groomersbay.test', now());
insert into public.staff (id, login, name, role, rank) values
  ('28160000-0000-4000-8000-000000000001', 'lhgroomer', 'Gus', 'groomer', 0),
  ('28160000-0000-4000-8000-000000000002', 'lhsales', 'Sal', 'sales', 1),
  ('28160000-0000-4000-8000-000000000003', 'lhmanager', 'Manny', 'manager', 2),
  ('28160000-0000-4000-8000-000000000004', 'lhgm', 'Gemma', 'gm', 3),
  ('28160000-0000-4000-8000-000000000005', 'lhadmin', 'Karlos', 'admin', 4);

-- A yard of its own: Middle rows (M, 2 rows of 3, facing the gate) and Left fence (L, 4 bays, facing left).
insert into public.yards (id, name, sort) values ('lh-yard', 'History yard', 97);
insert into public.sections (id, yard_id, name, prefix, row_count, bays_per_row, facing, x, y) values
  ('28160000-0000-4000-8000-0000000000a1', 'lh-yard', 'Middle rows', 'M', 2, 3, 'gate', 0, 0),
  ('28160000-0000-4000-8000-0000000000a2', 'lh-yard', 'Left fence', 'L', 1, 4, 'left', 500, 0);
insert into public.slots (yard_id, code, x, y, vertical, section_id)
select 'lh-yard', 'M' || r || '-' || b, (b - 1) * 40, (r - 1) * 150, true, '28160000-0000-4000-8000-0000000000a1'
from generate_series(1, 2) r, generate_series(1, 3) b;
insert into public.slots (yard_id, code, x, y, vertical, section_id)
select 'lh-yard', 'L-' || b, 500, (b - 1) * 62, false, '28160000-0000-4000-8000-0000000000a2' from generate_series(1, 4) b;

-- 1. The pieces: a table nobody reads directly, a read function for signed-in staff only. ---------------------------
select is((select relrowsecurity from pg_class where oid = 'public.yard_layout_changes'::regclass), true,
  'yard_layout_changes has row-level security on');
select is((select count(*)::int from pg_policies where tablename = 'yard_layout_changes'), 0, 'and no policies');
select table_privs_are('public', 'yard_layout_changes', 'authenticated', array[]::text[], 'signed-in staff have no rights on the table');
select table_privs_are('public', 'yard_layout_changes', 'anon', array[]::text[], 'signed-out visitors have none');
select ok(not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'yard_layout_changes'),
  'the table is not sent through Realtime');
select function_privs_are('public', 'yard_layout_history', array['bigint', 'integer'], 'authenticated', array['EXECUTE'],
  'signed-in staff can run yard_layout_history');
select function_privs_are('public', 'yard_layout_history', array['bigint', 'integer'], 'anon', array[]::text[],
  'signed-out visitors cannot');
select is_definer('public', 'yard_layout_history', array['bigint', 'integer'], 'yard_layout_history runs as its owner');
select ok((select proconfig = array['search_path=""'] from pg_proc
  where oid = 'public.yard_layout_history(bigint, integer)'::regprocedure), 'with an empty search_path');
select function_privs_are('private', 'yard_snapshot', array['text'], 'authenticated', array[]::text[],
  'nobody signed in can run private.yard_snapshot');
select function_privs_are('private', 'yard_snapshot', array['text'], 'anon', array[]::text[],
  'signed-out visitors can''t run private.yard_snapshot');
select function_privs_are('public', 'yard_layout_history', array['bigint', 'integer'], 'service_role', array[]::text[],
  'the service role can''t run yard_layout_history');
-- PUBLIC is no role of its own: read it from the functions' access lists (a null list would mean PUBLIC may run it).
create function pg_temp.public_runs(p_fn regprocedure) returns boolean language sql as $$
  select proacl is null or exists (select 1 from aclexplode(proacl) a where a.grantee = 0 and a.privilege_type = 'EXECUTE')
  from pg_proc where oid = p_fn;
$$;
select is(pg_temp.public_runs('public.yard_layout_history(bigint, integer)'), false, 'PUBLIC can''t run yard_layout_history');
select is(pg_temp.public_runs('private.yard_snapshot(text)'), false, 'PUBLIC can''t run private.yard_snapshot');
select has_index('public', 'yard_layout_changes', 'yard_layout_changes_yard_log', array['yard_id', 'log_id'],
  'yard_layout_changes has an index on (yard_id, log_id) for the 200-a-yard cap');

-- 2. A move, a resize, a bay name and a removed bay are each kept with the right before and after. ------------------
select is(pg_temp.try_as('28160000-0000-4000-8000-000000000001',
    pg_temp.save_sql(pg_temp.set_section('M', 'x', '100'), pg_temp.cur_slots())), 'ok', 'a groomer moves Middle rows');
select is(pg_temp.changes(), 1, 'one history entry');
select is((pg_temp.section_of(pg_temp.last_before(), 'M') ->> 'x')::int, 0, 'before: where it was');
select is((pg_temp.section_of(pg_temp.last_after(), 'M') ->> 'x')::int, 100, 'after: where it went');
select is((select l.action::text || ' by ' || s.name from public.yard_layout_changes c join public.task_log l on l.id = c.log_id
           join public.staff s on s.id = l.staff_id order by c.log_id desc limit 1), 'yard_edited by Gus',
  'keyed to the save''s own yard_edited row');
select is(pg_temp.section_of(pg_temp.last_after(), 'M'),
  jsonb_build_object('id', '28160000-0000-4000-8000-0000000000a1', 'name', 'Middle rows', 'letter', 'M', 'rows', 2, 'perRow', 3,
                     'facing', 'gate', 'x', 100, 'y', 0), 'a section is kept as id, name, letter, rows, bays a row, facing and place');
select is(pg_temp.last_after() ->> 'yard', 'History yard', 'the yard''s name is kept');

select is(pg_temp.try_as('28160000-0000-4000-8000-000000000002',
    pg_temp.save_sql(pg_temp.set_section('L', 'bays_per_row', '5'),
      pg_temp.cur_slots() || jsonb_build_array(jsonb_build_object('code', 'L-5', 'x', 500, 'y', 248, 'vertical', false,
                                                                  'section_id', '28160000-0000-4000-8000-0000000000a2')))),
  'ok', 'sales makes Left fence one bay longer');
select is(pg_temp.changes(), 2, 'a second entry');
select is((pg_temp.section_of(pg_temp.last_before(), 'L') ->> 'perRow')::int, 4, 'before: 4 bays');
select is((pg_temp.section_of(pg_temp.last_after(), 'L') ->> 'perRow')::int, 5, 'after: 5 bays');
select is(pg_temp.last_before() -> 'bays' ? 'L-5', false, 'before: no bay L-5');
select is(pg_temp.last_after() -> 'bays' ? 'L-5', true, 'after: bay L-5');

select is(pg_temp.try_as('28160000-0000-4000-8000-000000000003',
    pg_temp.save_sql(pg_temp.cur_sections(),
      (select jsonb_agg(case when e ->> 'code' = 'M1-1' then jsonb_set(e, '{name}', '"Wash"') else e end)
       from jsonb_array_elements(pg_temp.cur_slots()) e))),
  'ok', 'a branch manager names bay M1-1');
select is(pg_temp.changes(), 3, 'a third entry');
select is(pg_temp.last_before() -> 'bays' -> 'M1-1', 'null'::jsonb, 'before: M1-1 had no name');
select is(pg_temp.last_after() -> 'bays' ->> 'M1-1', 'Wash', 'after: M1-1 is Wash');

select is(pg_temp.try_as('28160000-0000-4000-8000-000000000004',
    pg_temp.save_sql(pg_temp.cur_sections(),
      (select jsonb_agg(e) from jsonb_array_elements(pg_temp.cur_slots()) e where e ->> 'code' <> 'L-2'))),
  'ok', 'a general manager removes bay L-2');
select is(pg_temp.changes(), 4, 'a fourth entry');
select is(pg_temp.last_before() -> 'bays' ? 'L-2', true, 'before: bay L-2');
select is(pg_temp.last_after() -> 'bays' ? 'L-2', false, 'after: no bay L-2');
select is((pg_temp.section_of(pg_temp.last_after(), 'L') ->> 'perRow')::int, 5, 'the section itself is unchanged');

-- What the app sends is never kept as it was sent: the snapshot is read back from the tables.
select is(pg_temp.try_as('28160000-0000-4000-8000-000000000005',
    pg_temp.save_sql(pg_temp.set_section('M', 'name', '"  Middle bays  "'), pg_temp.cur_slots(), '  Yard B  ')),
  'ok', 'the admin renames the yard and a section, with spaces round both');
select is(pg_temp.changes(), 5, 'a fifth entry');
select is(pg_temp.section_of(pg_temp.last_after(), 'M') ->> 'name', 'Middle bays', 'the section name is kept as saved, trimmed');
select is(pg_temp.last_after() ->> 'yard', 'Yard B', 'and so is the yard name');
select is(pg_temp.last_before() ->> 'yard', 'History yard', 'with the old yard name before');

-- 3. A save that changes nothing keeps no history entry; its yard_edited row is still written, as before. -----------
create temp table logged as select count(*)::int n from public.task_log where action = 'yard_edited';
select is(pg_temp.try_as('28160000-0000-4000-8000-000000000001', pg_temp.save_sql(pg_temp.cur_sections(), pg_temp.cur_slots())),
  'ok', 'a save with no change works');
select is(pg_temp.changes(), 5, 'and adds no history entry');
select is((select count(*)::int from public.task_log where action = 'yard_edited'), (select n + 1 from logged),
  'its yard_edited row is still logged (the board ping is unchanged)');
-- Sections and bays sent in another order, with spaces round the yard name, are still no change.
select is(pg_temp.try_as('28160000-0000-4000-8000-000000000002',
    pg_temp.save_sql((select jsonb_agg(e order by e ->> 'prefix' desc) from jsonb_array_elements(pg_temp.cur_sections()) e),
                     (select jsonb_agg(e order by e ->> 'code' desc) from jsonb_array_elements(pg_temp.cur_slots()) e), ' Yard B ')),
  'ok', 'the same layout in another order');
select is(pg_temp.changes(), 5, 'is no change either');
-- A refused save keeps nothing.
select is(pg_temp.try_as('28160000-0000-4000-8000-000000000002',
    pg_temp.save_sql(pg_temp.set_section('M', 'x', '700'), pg_temp.cur_slots(), '')), 'P0001: Give the yard a name.',
  'a refused save');
select is(pg_temp.changes(), 5, 'keeps no history entry');

-- 4. Every role reads every entry, newest first; the admin is "Office" to everyone but an admin. --------------------
create temp table who (n int, id uuid, label text);
insert into who values
  (1, '28160000-0000-4000-8000-000000000001', 'a groomer'),
  (2, '28160000-0000-4000-8000-000000000002', 'sales'),
  (3, '28160000-0000-4000-8000-000000000003', 'a branch manager'),
  (4, '28160000-0000-4000-8000-000000000004', 'a general manager'),
  (5, '28160000-0000-4000-8000-000000000005', 'the admin');
select is(pg_temp.read_as(w.id, $$select string_agg(who, ',' order by id desc) from public.yard_layout_history()
                                  where yard_id = 'lh-yard'$$),
  'Office,Gemma,Manny,Sal,Gus', w.label || ' reads every entry, newest first, the admin as Office')
from who w where w.n <= 4 order by w.n;
select is(pg_temp.read_as('28160000-0000-4000-8000-000000000005',
    $$select string_agg(who, ',' order by id desc) from public.yard_layout_history() where yard_id = 'lh-yard'$$),
  'Karlos (KP),Gemma,Manny,Sal,Gus', 'the admin reads its own entry by name');
select is(pg_temp.read_as('28160000-0000-4000-8000-000000000002',
    $$select (after ->> 'yard') || ' was ' || (before ->> 'yard') from public.yard_layout_history() where yard_id = 'lh-yard' limit 1$$),
  'Yard B was History yard', 'each entry carries its before and after');
select is(pg_temp.read_as('28160000-0000-4000-8000-000000000002',
    $$select count(*)::text from public.yard_layout_history() where who like '%Karlos%'$$),
  '0', 'the admin''s name never reaches anyone else');
-- The admin's yard_edited row itself stays hidden from staff, as every admin row is; only this history shows it.
select is(pg_temp.read_as('28160000-0000-4000-8000-000000000002',
    $$select count(*)::text from public.task_log l join public.staff s on s.id = l.staff_id where s.role = 'admin'$$),
  '0', 'sales still can''t read the admin''s task_log rows');

-- Paging: p_limit rows older than p_before; at least 1 and at most 50.
create temp table ids as select log_id from public.yard_layout_changes where yard_id = 'lh-yard' order by log_id desc;
select is(pg_temp.read_as('28160000-0000-4000-8000-000000000001',
    $$select string_agg(who, ',' order by id desc) from public.yard_layout_history(null, 2)$$),
  'Office,Gemma', 'p_limit gives the newest few');
select is(pg_temp.read_as('28160000-0000-4000-8000-000000000001',
    format($$select string_agg(who, ',' order by id desc) from public.yard_layout_history(%s, 2)$$,
           (select log_id from ids offset 1 limit 1))),
  'Manny,Sal', 'p_before gives the next page');
select is(pg_temp.read_as('28160000-0000-4000-8000-000000000001', $$select count(*)::text from public.yard_layout_history(null, 0)$$),
  '1', 'a limit under 1 gives 1');
insert into public.task_log (staff_id, action) select '28160000-0000-4000-8000-000000000001', 'yard_edited' from generate_series(1, 60);
insert into public.yard_layout_changes (log_id, yard_id, before, after)
select id, 'lh-yard', '{}', '{}' from public.task_log
where action = 'yard_edited' and id not in (select log_id from public.yard_layout_changes) order by id desc limit 60;
select is(pg_temp.read_as('28160000-0000-4000-8000-000000000001', $$select count(*)::text from public.yard_layout_history(null, 1000)$$),
  '50', 'a limit over 50 gives 50');
select is(pg_temp.read_as('28160000-0000-4000-8000-000000000001', $$select count(*)::text from public.yard_layout_history()$$),
  '20', 'no limit gives 20');

-- 5. Never a signed-out caller, an ended session or a turned-off login; nobody reads the table directly. -----------
select is(pg_temp.try_as('28160000-0000-4000-8000-0000000000ff', $$select * from public.yard_layout_history()$$),
  '42501: You are not signed in as a staff member.', 'a caller with no staff row is refused');
select is(pg_temp.try_ended(w.id, $$select * from public.yard_layout_history()$$),
  '42501: You are not signed in as a staff member.', w.label || ' with an ended session is refused') from who w order by w.n;
update public.staff set active = false where id in (select id from who where n <= 4);
select is(pg_temp.try_as(w.id, $$select * from public.yard_layout_history()$$),
  '42501: This login is turned off. Ask Tracy or RJ.', w.label || ', turned off, is refused') from who w where w.n <= 4 order by w.n;
update public.staff set active = true where id in (select id from who);
select is(pg_temp.try_as('28160000-0000-4000-8000-000000000001', $$select * from public.yard_layout_changes$$),
  '42501: permission denied for table yard_layout_changes', 'staff can''t read the table directly');

-- 6. Only the newest 200 entries a yard has are kept; their log rows stay, and other yards are untouched. --------
insert into public.yards (id, name, sort) values ('lh-cap', 'Cap yard', 95);
insert into public.sections (id, yard_id, name, prefix, row_count, bays_per_row, facing, x, y) values
  ('28160000-0000-4000-8000-0000000000a3', 'lh-cap', 'Cap rows', 'A', 1, 1, 'gate', 0, 0);
insert into public.slots (yard_id, code, x, y, vertical, section_id) values
  ('lh-cap', 'A1-1', 0, 0, true, '28160000-0000-4000-8000-0000000000a3');
create function pg_temp.cap_sql(p_name text) returns text language sql as $$
  select format('select public.save_yard_layout(%L, %L, %L::jsonb, %L::jsonb)', 'lh-cap', p_name,
    (select jsonb_agg(to_jsonb(s) - 'yard_id') from public.sections s where s.yard_id = 'lh-cap'),
    (select jsonb_agg(jsonb_build_object('code', code, 'x', x, 'y', y, 'vertical', vertical, 'section_id', section_id))
     from public.slots where yard_id = 'lh-cap'));
$$;
create temp table other_yard as select count(*)::int n from public.yard_layout_changes where yard_id = 'lh-yard';
select is(pg_temp.try_as('28160000-0000-4000-8000-000000000002', pg_temp.cap_sql('Cap 1')), 'ok', 'the first save of a new yard');
create temp table first_entry as select log_id from public.yard_layout_changes where yard_id = 'lh-cap';
select is((select count(*)::int from first_entry), 1, 'keeps one entry');
-- 200 more saves, each renaming the yard, so each changes something: 201 in all.
select is((select count(*)::int from generate_series(2, 201) n
           where pg_temp.try_as('28160000-0000-4000-8000-000000000002', pg_temp.cap_sql('Cap ' || n)) = 'ok'), 200,
  '200 more saves that each change the yard');
select is((select count(*)::int from public.yard_layout_changes where yard_id = 'lh-cap'), 200, 'the yard keeps 200 entries');
select is((select count(*)::int from public.yard_layout_changes where log_id = (select log_id from first_entry)), 0,
  'the oldest is gone');
select is((select count(*)::int from public.task_log where id = (select log_id from first_entry) and action = 'yard_edited'), 1,
  'its yard_edited log row stays');
select is((select after ->> 'yard' from public.yard_layout_changes where yard_id = 'lh-cap' order by log_id desc limit 1), 'Cap 201',
  'the newest is the last save');
select is((select before ->> 'yard' from public.yard_layout_changes where yard_id = 'lh-cap' order by log_id limit 1), 'Cap 1',
  'the oldest kept is the second save (from Cap 1)');
select is((select count(*)::int from public.yard_layout_changes where yard_id = 'lh-yard'), (select n from other_yard),
  'another yard''s entries are untouched');

-- 7. An entry goes with its log row (the foreign key cascades). -----------------------------------------------------
delete from public.task_log where id = (select log_id from ids limit 1);
select is((select count(*)::int from public.yard_layout_changes where log_id = (select log_id from ids limit 1)), 0,
  'deleting the log row deletes its history entry');

select * from finish();
rollback;
