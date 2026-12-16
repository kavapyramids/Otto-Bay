-- Phase 37: blocks on a yard's layout (20261224000100_yard_blocks.sql): the table, the 5-argument save_yard_layout, the
-- 4-argument one leaving blocks alone, and blocks in the layout history. pgTAP, local stack only (never live), all in
-- one transaction that is rolled back.
begin;
create extension if not exists pgtap with schema extensions;
set search_path to extensions, public;
select no_plan();

create function pg_temp.id(n int) returns uuid language sql immutable as $$
  select ('37b00000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid;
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
  -- save_yard_layout's work tables go at commit; this test saves many times in one transaction.
  drop table if exists pg_temp.new_sections, pg_temp.new_slots;
  return coalesce(nullif(v, ''), 'ok');
end $$;
create function pg_temp.as_(n int, p_sql text) returns text language sql as $$
  select pg_temp.run(jsonb_build_object('sub', pg_temp.id(n), 'role', 'authenticated'), 'authenticated', p_sql);
$$;
-- The save that keeps p_yard's sections and bays as they are. With p_new, through the 5-argument function.
create function pg_temp.save_sql(p_yard text, p_name text, p_new boolean, p_blocks jsonb) returns text language sql as $$
  select format('select public.save_yard_layout(%L, %L, %L::jsonb, %L::jsonb', p_yard, p_name,
    (select coalesce(jsonb_agg(to_jsonb(s) - 'yard_id'), '[]') from public.sections s where s.yard_id = p_yard),
    (select coalesce(jsonb_agg(to_jsonb(b) - 'yard_id'), '[]') from public.slots b where b.yard_id = p_yard))
    || case when p_new then format(', %L::jsonb)', p_blocks) else ')' end;
$$;
create function pg_temp.save(n int, p_blocks jsonb, p_name text default 'Block yard', p_yard text default 'bl-yard') returns text
language sql as $$ select pg_temp.as_(n, pg_temp.save_sql(p_yard, p_name, true, p_blocks)); $$;
create function pg_temp.old_save(n int, p_name text) returns text
language sql as $$ select pg_temp.as_(n, pg_temp.save_sql('bl-yard', p_name, false, null)); $$;
-- One good block, with p_with's keys on top.
create function pg_temp.block(n int, p_with jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('id', pg_temp.id(1000 + n), 'kind', 'road', 'name', null, 'x', 0, 'y', 0, 'w', 100, 'h', 40) || p_with;
$$;
create function pg_temp.blocks(p_yard text default 'bl-yard') returns jsonb language sql as $$
  select coalesce(jsonb_agg(to_jsonb(k) - 'yard_id' order by id), '[]') from public.yard_blocks k where yard_id = p_yard;
$$;
create function pg_temp.entries() returns int language sql as $$
  select count(*)::int from public.yard_layout_changes where yard_id = 'bl-yard';
$$;

insert into auth.users (id, email, created_at)
select pg_temp.id(i), 'p37b' || i || '@groomersbay.test', now() - interval '1 day' from generate_series(1, 7) i;
insert into public.staff (id, login, name, role, rank, team)
select pg_temp.id(i), 'p37b' || i, n, r::public.staff_role, private.rank_for(r::public.staff_role), t::public.staff_team
from (values (1, 'Gus', 'groomer', 'used_cars'), (2, 'Kiz', 'mechanic', 'service'), (3, 'Sal', 'sales', 'new_cars'),
             (4, 'Una', 'team_manager', 'used_cars'), (5, 'Manny', 'manager', null), (6, 'Gemma', 'gm', null),
             (7, 'Karlos', 'admin', null)) s (i, n, r, t);
insert into public.yards (id, name, sort) values ('bl-yard', 'Block yard', 96), ('bl-other', 'Other yard', 97);
insert into public.sections (id, yard_id, name, prefix, row_count, bays_per_row, facing, x, y)
values (pg_temp.id(500), 'bl-yard', 'Test rows', 'A', 1, 3, 'gate', 0, 0);
insert into public.slots (yard_id, code, x, y, vertical, section_id)
select 'bl-yard', 'A1-' || n, (n - 1) * 40, 0, true, pg_temp.id(500) from generate_series(1, 3) n;
insert into public.cars (rego, make, colour, status, yard_id, slot) values ('P37B1', 'Test car', 'Red', 'ready', 'bl-yard', 'A1-1');

-- 1. Who may read and write. -------------------------------------------------------------------------------------------
select is((select relrowsecurity from pg_class where oid = 'public.yard_blocks'::regclass), true, 'row-level security is on');
select table_privs_are('public', 'yard_blocks', r, p, r || ' and the table')
from (values ('authenticated', array['SELECT']), ('anon', array[]::text[]), ('service_role', array[]::text[])) v (r, p);
select ok(not exists (select 1 from pg_publication_tables where tablename = 'yard_blocks'), 'not sent through Realtime');
select function_privs_are('public', 'save_yard_layout', array['text', 'text', 'jsonb', 'jsonb', 'jsonb'], r, p, r || ' and the new save')
from (values ('authenticated', array['EXECUTE']), ('anon', array[]::text[]), ('service_role', array[]::text[])) v (r, p);
select function_privs_are('public', 'save_yard_layout', array['text', 'text', 'jsonb', 'jsonb'], r, p, r || ' and the old save')
from (values ('authenticated', array['EXECUTE']), ('anon', array[]::text[]), ('service_role', array[]::text[])) v (r, p);
select ok((select prosecdef and proconfig = array['search_path=""'] and pronargdefaults = 0
    and not exists (select 1 from aclexplode(proacl) a where a.grantee = 0)
  from pg_proc where oid = 'public.save_yard_layout(text,text,jsonb,jsonb,jsonb)'::regprocedure),
  'the new save runs as its owner, empty search_path, no defaults, nothing for PUBLIC');
select function_privs_are('private', 'yard_snapshot', array['text'], r, array[]::text[], r || ' can''t run private.yard_snapshot')
from unnest(array['authenticated', 'anon', 'service_role']) r;
select is(pg_temp.run(jsonb_build_object('role', r), r, pg_temp.save_sql('bl-yard', 'Block yard', true, '[]')),
  '42501: permission denied for function save_yard_layout', r || ' is refused') from unnest(array['anon', 'service_role']) r;
select is(pg_temp.save(99, '[]'), '42501: You are not signed in as a staff member.', 'someone with no staff row is refused');
update public.staff set active = false where id = pg_temp.id(1);
select is(pg_temp.save(1, '[]'), '42501: This login is turned off. Ask Tracy or RJ.', 'a turned-off login is refused');
update public.staff set active = true where id = pg_temp.id(1);

-- 2. Every role saves blocks; each save replaces the yard's blocks, logs once and keeps one history entry. -------------
select is(pg_temp.save(i, jsonb_build_array(pg_temp.block(i, jsonb_build_object('w', 100 + i)))), 'ok', 'a ' || s.role || ' saves a block')
from generate_series(1, 7) i join public.staff s on s.id = pg_temp.id(i) order by i;
select is(pg_temp.blocks(), jsonb_build_array(pg_temp.block(7, '{"w": 107}')), 'the yard has only the last save''s block');
select is((select count(*)::int from public.task_log where action = 'yard_edited' and staff_id = pg_temp.id(i)), 1,
  'person ' || i || '''s save is logged once') from generate_series(1, 7) i;
select is(pg_temp.entries(), 7, 'and each kept one history entry');
select is((select string_agg(s.login, ',' order by c.log_id) from public.yard_layout_changes c join public.task_log l on l.id = c.log_id
           join public.staff s on s.id = l.staff_id where c.yard_id = 'bl-yard'),
  'p37b1,p37b2,p37b3,p37b4,p37b5,p37b6,p37b7', 'each entry is on its own save''s log row');
select is((select (before -> 'blocks') || (after -> 'blocks') from public.yard_layout_changes where yard_id = 'bl-yard' order by log_id desc limit 1),
  jsonb_build_array(pg_temp.block(6, '{"w": 106}'), pg_temp.block(7, '{"w": 107}')), 'with the blocks before and after');

-- All four kinds, named or not, over each other and over bays; every staff role reads them.
create temp table four as select jsonb_build_array(
  pg_temp.block(1, '{"name": "  Main road "}'),
  pg_temp.block(2, jsonb_build_object('kind', 'footpath', 'name', 'M' || chr(257) || 'ngere walk-way 2')),
  pg_temp.block(3, '{"kind": "building", "name": "12345678901234567890"}'),
  pg_temp.block(4, '{"kind": "fence", "name": "   ", "w": 4, "h": 300}')) as b;
select is(pg_temp.save(1, b), 'ok', 'a road, a footpath, a building and a fence') from four;
select is((select string_agg(kind || ':' || coalesce(name, '-'), ', ' order by id) from public.yard_blocks where yard_id = 'bl-yard'),
  'road:Main road, footpath:M' || chr(257) || 'ngere walk-way 2, building:12345678901234567890, fence:-',
  'names are trimmed, a macron is kept, 20 characters fit and spaces alone are no name');
select is(pg_temp.save(1, jsonb_build_array(pg_temp.block(2, jsonb_build_object('name', 'Ma' || chr(772) || 'ngere')))), 'ok', 'a combining macron');
select is((select name from public.yard_blocks where yard_id = 'bl-yard'), 'M' || chr(257) || 'ngere', 'is stored as the one letter');
select is(pg_temp.save(1, b), 'ok', 'back to the four') from four;
select is(pg_temp.as_(i, $$select count(*)::text from public.yard_blocks where yard_id = 'bl-yard'$$), '4', 'person ' || i || ' reads them')
from generate_series(1, 7) i;
select is(pg_temp.as_(99, $$select count(*)::text from public.yard_blocks$$), '0', 'someone who is not staff reads none');
select is(pg_temp.run('{"role": "anon"}', 'anon', $$select count(*)::text from public.yard_blocks$$),
  '42501: permission denied for table yard_blocks', 'nor a signed-out visitor');
select is(pg_temp.as_(7, q), '42501: permission denied for table yard_blocks', 'nobody writes the table directly')
from unnest(array[$$insert into public.yard_blocks values (gen_random_uuid(), 'bl-yard', 'road', null, 0, 0, 9, 9)$$,
                  $$update public.yard_blocks set x = 1$$, $$delete from public.yard_blocks$$]) q;

-- 3. The 4-argument save (the app from before this release) leaves the blocks alone. -----------------------------------
create temp table kept as select pg_temp.blocks() as b, pg_temp.entries() as n;
select is(pg_temp.old_save(1, 'Old app yard'), 'ok', 'the 4-argument save still works');
select is(pg_temp.blocks(), (select b from kept), 'and the blocks are exactly as they were');
select is(pg_temp.entries(), (select n + 1 from kept), 'it keeps its history entry');
select ok((select before -> 'blocks' = k.b and after -> 'blocks' = k.b and before ->> 'yard' = 'Block yard' and after ->> 'yard' = 'Old app yard'
           from public.yard_layout_changes, kept k where yard_id = 'bl-yard' order by log_id desc limit 1),
  'which shows the new name and the same blocks before and after');
select is(pg_temp.old_save(1, 'Old app yard'), 'ok', 'again, changing nothing');
select is(pg_temp.entries(), (select n + 1 from kept), 'adds no entry');

-- 4. The history: a save that changes nothing, one that changes both, and rows from before this migration. -------------
select is(pg_temp.save(1, b, 'Old app yard'), 'ok', 'the same blocks again') from four;
select is(pg_temp.entries(), (select n + 1 from kept), 'is no change, so no entry');
select is(pg_temp.save(1, '[]', 'Block yard'), 'ok', 'a new yard name and no blocks, in one save');
select is(pg_temp.blocks(), '[]'::jsonb, 'an empty list clears the blocks');
select is(pg_temp.entries(), (select n + 2 from kept), 'is one entry');
select ok((select before ->> 'yard' = 'Old app yard' and after ->> 'yard' = 'Block yard'
                  and jsonb_array_length(before -> 'blocks') = 4 and after -> 'blocks' = '[]'
           from public.yard_layout_changes where yard_id = 'bl-yard' order by log_id desc limit 1), 'with both changes in it');
update public.yard_layout_changes set before = before - 'blocks', after = after - 'blocks'
where log_id = (select min(log_id) from public.yard_layout_changes where yard_id = 'bl-yard');
select is(pg_temp.as_(2, $$select (count(*) filter (where after ? 'blocks'))::text || ' with, '
    || (count(*) filter (where not after ? 'blocks'))::text || ' without'
    from public.yard_layout_history(null, 50) where yard_id = 'bl-yard'$$),
  (select (n + 1) || ' with, 1 without' from kept), 'an entry from before this still reads beside the new ones');
-- The 200 a yard keeps, when only blocks change.
insert into public.task_log (staff_id, action) select pg_temp.id(1), 'yard_edited' from generate_series(1, 200);
insert into public.yard_layout_changes (log_id, yard_id, before, after)
select id, 'bl-yard', '{}', '{}' from public.task_log where action = 'yard_edited' order by id desc limit 200;
select is(pg_temp.save(1, jsonb_build_array(pg_temp.block(1))), 'ok', 'one more save past 200');
select is(pg_temp.entries(), 200, 'and the yard still keeps 200');

-- 5. Every refusal; each leaves the yard's blocks, name, log and history as they were. ----------------------------------
select is(pg_temp.save(1, jsonb_build_array(pg_temp.block(900)), 'Other yard', 'bl-other'), 'ok', 'another yard has a block');
create temp table before5 as select pg_temp.blocks() as b, (select count(*) from public.task_log) as logs,
  (select max(log_id) from public.yard_layout_changes) as last;
create temp table other_before as select to_jsonb(k) as j from public.yard_blocks k where k.yard_id = 'bl-other';
create temp table bad (label text, blocks jsonb, words text);
insert into bad values
  ('null blocks never wipe a yard', null, 'That layout is not valid.'),
  ('JSON null neither', 'null', 'That layout is not valid.'),
  ('an object is not a list', '{}', 'That layout is not valid.'),
  ('too much JSON', jsonb_build_array(pg_temp.block(1, jsonb_build_object('junk', repeat('x', 65536)))), 'That layout is not valid.'),
  ('201 blocks', (select jsonb_agg(pg_temp.block(n)) from generate_series(1, 201) n), 'A yard can have at most 200 blocks.'),
  ('no id', jsonb_build_array(pg_temp.block(1) - 'id'), 'That layout is not valid.'),
  ('a number in the list', '[1]', 'That layout is not valid.'),
  ('a null in the list', '[null]', 'That layout is not valid.'),
  ('a string in the list', '["x"]', 'That layout is not valid.'),
  ('a list in the list', '[[]]', 'That layout is not valid.'),
  ('a good block then a number', jsonb_build_array(pg_temp.block(1), 1), 'That layout is not valid.'),
  ('one id twice', jsonb_build_array(pg_temp.block(1), pg_temp.block(1)), 'That layout is not valid.'),
  ('another yard''s block', jsonb_build_array(pg_temp.block(900)), 'That layout is not valid.'),
  ('an unknown kind', jsonb_build_array(pg_temp.block(1, '{"kind": "tree"}')), 'That layout is not valid.'),
  ('no kind', jsonb_build_array(pg_temp.block(1) - 'kind'), 'That layout is not valid.'),
  ('no x', jsonb_build_array(pg_temp.block(1) - 'x'), 'That layout is not valid.'),
  ('no y', jsonb_build_array(pg_temp.block(1) - 'y'), 'That layout is not valid.'),
  ('no width', jsonb_build_array(pg_temp.block(1) - 'w'), 'That layout is not valid.'),
  ('no height', jsonb_build_array(pg_temp.block(1) - 'h'), 'That layout is not valid.'),
  ('3 wide', jsonb_build_array(pg_temp.block(1, '{"w": 3}')), 'A block is too small.'),
  ('3 high', jsonb_build_array(pg_temp.block(1, '{"h": 3}')), 'A block is too small.'),
  ('a negative width', jsonb_build_array(pg_temp.block(1, '{"w": -100}')), 'A block is too small.'),
  ('off the left', jsonb_build_array(pg_temp.block(1, '{"x": -10001}')), 'A block is too far out.'),
  ('off the top', jsonb_build_array(pg_temp.block(1, '{"y": -10001}')), 'A block is too far out.'),
  ('past the right', jsonb_build_array(pg_temp.block(1, '{"x": 9901}')), 'A block is too far out.'),
  ('past the bottom', jsonb_build_array(pg_temp.block(1, '{"y": 9961}')), 'A block is too far out.'),
  ('the widest number there is', jsonb_build_array(pg_temp.block(1, '{"x": 9000, "w": 2147483647}')), 'A block is too far out.'),
  ('a 21 character name', jsonb_build_array(pg_temp.block(1, '{"name": "123456789012345678901"}')),
    'A block name can be at most 20 characters.');
-- Punctuation, markup, another accent, a zero-width space, a line break and a Cyrillic letter.
insert into bad select 'a bad name, ' || n, jsonb_build_array(pg_temp.block(1, jsonb_build_object('name', t))),
  'Block names can only have letters, numbers, spaces and hyphens.'
from unnest(array['Road!', 'A_b', '<b>', 'Caf' || chr(233), 'A' || chr(8203) || 'b', 'A' || chr(10) || 'b', chr(1052) || 'ain'])
  with ordinality t (t, n);
select is(pg_temp.save(1, blocks, 'Renamed'), 'P0001: ' || words, label) from bad;
select is(pg_temp.save(1, '[]', ''), 'P0001: Give the yard a name.', 'the 4-argument save''s own refusals still come through');
select is(pg_temp.as_(1, $$select public.save_yard_layout('bl-yard', 'Renamed', '[]', '[]', '[]')$$),
  'P0001: Move P37B1 out of bay A1-1 first.', 'a bay with a car in it still can''t go');
select is(pg_temp.save(1, '[]', 'Nowhere', 'bl-none'), 'P0001: Unknown yard: bl-none', 'an unknown yard');
select is(pg_temp.blocks(), (select b from before5), 'no refusal changed the blocks');
select is((select jsonb_agg(to_jsonb(k)) from public.yard_blocks k where k.yard_id = 'bl-other'), (select jsonb_agg(j) from other_before),
  'and the other yard''s block, whose id was sent, is exactly as it was (same yard, kind, position and name)');
select is((select name from public.yards where id = 'bl-yard'), 'Block yard', 'or the yard');
select is((select count(*) from public.task_log), (select logs from before5), 'or logged anything');
select is((select max(log_id) from public.yard_layout_changes), (select last from before5), 'or added to the history');
select is(pg_temp.blocks('bl-other'), jsonb_build_array(pg_temp.block(900)), 'the other yard''s block is untouched');

-- The most that fits: 200 blocks, corner to corner, with the longest macron names.
select is(pg_temp.save(1, (select jsonb_agg(pg_temp.block(n, jsonb_build_object('kind', 'footpath', 'name', repeat(chr(256), 20),
    'x', -10000, 'y', -10000, 'w', 20000, 'h', 20000))) from generate_series(1, 200) n)), 'ok', '200 of the largest blocks fit');
select is(jsonb_array_length(pg_temp.blocks()), 200, 'all 200 are there');
select cmp_ok(octet_length(pg_temp.blocks()::text), '<', 36000, 'in under 36 kB');

-- 6. The table says the same, whoever writes it, and a yard takes its blocks with it. ------------------------------------
select throws_ok(format('insert into public.yard_blocks (id, yard_id, kind, name, x, y, w, h) values (gen_random_uuid(), %L, %s)', 'bl-other', v),
  '23514', null, 'the table refuses ' || v)
from unnest(array[$$'tree', null, 0, 0, 10, 10$$, $$'road', '', 0, 0, 10, 10$$, $$'road', ' a', 0, 0, 10, 10$$,
  $$'road', '123456789012345678901', 0, 0, 10, 10$$, $$'road', 'a!', 0, 0, 10, 10$$, $$'road', null, 0, 0, 3, 10$$,
  $$'road', null, 0, 0, 10, 3$$, $$'road', null, -10001, 0, 10, 10$$, $$'road', null, 0, -10001, 10, 10$$,
  $$'road', null, 9991, 0, 10, 10$$, $$'road', null, 0, 9991, 10, 2147483647$$]) v;
delete from public.yards where id = 'bl-other';
select is(pg_temp.blocks('bl-other'), '[]'::jsonb, 'a yard''s blocks go with it');

select * from finish();
rollback;
