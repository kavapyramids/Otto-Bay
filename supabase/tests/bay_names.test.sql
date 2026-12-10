-- Phase 28: bay names, and every staff role (sales too) may save a yard layout. pgTAP, run against the local stack
-- only (never live), all inside one transaction that is rolled back. Run with `supabase test db`.
begin;
create extension if not exists pgtap with schema extensions;
set search_path to extensions, public;
select no_plan();

-- Runs p_sql with the given JWT claims, through the authenticated role like the API does. Returns 'ok', or
-- 'SQLSTATE: message' when it is refused. (As alert_settings.test.sql.)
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
  -- save_yard_layout's work tables go at commit; this test saves many times in one transaction, so drop them here.
  drop table if exists pg_temp.new_sections, pg_temp.new_slots;
  return 'ok';
end $$;

create function pg_temp.try_as(p_who uuid, p_sql text) returns text language sql as $$
  select pg_temp.try_claims(jsonb_build_object('sub', p_who, 'role', 'authenticated'), p_sql);
$$;

-- An ended session: a session_id that Auth doesn't have.
create function pg_temp.try_ended(p_who uuid, p_sql text) returns text language sql as $$
  select pg_temp.try_claims(jsonb_build_object('sub', p_who, 'role', 'authenticated',
    'session_id', 'cccccccc-2800-4000-8000-0000000000ee'), p_sql);
$$;

-- p_yard's bays as save_yard_layout takes them, with the bay names in p_names (code -> name, sent as the JSON value
-- given, so a number stays a number; a bay not listed is sent with "name": null) and without the bay p_drop. The bays
-- in p_keep, or every bay when p_names is null, are sent with no "name" key at all, as an app from before Phase 28 does.
create function pg_temp.slots_json(p_yard text, p_names jsonb, p_drop text default null, p_keep text[] default '{}')
returns jsonb language sql as $$
  select coalesce(jsonb_agg(jsonb_build_object('code', code, 'x', x, 'y', y, 'vertical', vertical, 'section_id', section_id)
                            || case when p_names is null or code = any (p_keep) then '{}'::jsonb
                                    else jsonb_build_object('name', p_names -> code) end), '[]')
  from public.slots where yard_id = p_yard and code is distinct from p_drop;
$$;

-- The save_yard_layout call that saves p_yard's name and sections as they are now, with the bays p_slots. Built as the
-- test owner, so the caller only runs the call.
create function pg_temp.raw_sql(p_yard text, p_slots jsonb) returns text language sql as $$
  select format('select public.save_yard_layout(%L, %L, %L::jsonb, %L::jsonb)', p_yard,
    (select name from public.yards where id = p_yard),
    (select coalesce(jsonb_agg(to_jsonb(s) - 'yard_id'), '[]') from public.sections s where s.yard_id = p_yard),
    p_slots);
$$;

-- The save of p_yard as it is now, with the names, dropped bay and kept names as in slots_json.
create function pg_temp.save_sql(p_yard text, p_names jsonb, p_drop text default null, p_keep text[] default '{}')
returns text language sql as $$
  select pg_temp.raw_sql(p_yard, pg_temp.slots_json(p_yard, p_names, p_drop, p_keep));
$$;

-- The save an app tab from before Phase 28 sends after changing every section's letter to p_to: the same bays under
-- their new codes, with no "name" keys.
create function pg_temp.relettered_sql(p_yard text, p_to text) returns text language sql as $$
  select format('select public.save_yard_layout(%L, %L, %L::jsonb, %L::jsonb)', p_yard,
    (select name from public.yards where id = p_yard),
    (select jsonb_agg((to_jsonb(s) - 'yard_id') || jsonb_build_object('prefix', p_to)) from public.sections s where s.yard_id = p_yard),
    (select jsonb_agg(jsonb_build_object('code', p_to || substr(code, 2), 'x', x, 'y', y, 'vertical', vertical,
                                         'section_id', section_id))
     from public.slots where yard_id = p_yard));
$$;

create function pg_temp.bay_name(p_yard text, p_code text) returns text language sql as $$
  select name from public.slots where yard_id = p_yard and code = p_code;
$$;

insert into auth.users (id, email, created_at) values
  ('28280000-0000-4000-8000-000000000001', 'tbnsales@groomersbay.test', now()),
  ('28280000-0000-4000-8000-000000000002', 'tbngroomer@groomersbay.test', now()),
  ('28280000-0000-4000-8000-000000000003', 'tbnmanager@groomersbay.test', now()),
  ('28280000-0000-4000-8000-000000000004', 'tbngm@groomersbay.test', now());
insert into public.staff (id, login, name, role, rank) values
  ('28280000-0000-4000-8000-000000000001', 'tbnsales', 'Sal', 'sales', 1),
  ('28280000-0000-4000-8000-000000000002', 'tbngroomer', 'Gus', 'groomer', 0),
  ('28280000-0000-4000-8000-000000000003', 'tbnmanager', 'Manny', 'manager', 2),
  ('28280000-0000-4000-8000-000000000004', 'tbngm', 'Gemma', 'gm', 3);

-- 1. Sales may save a layout now (Karlos, 8 Dec 2026), and the name is saved trimmed. ------------------------------
select is(pg_temp.try_as('28280000-0000-4000-8000-000000000001', pg_temp.save_sql('st-david', '{"M1-1": "  Wash bay "}')),
  'ok', 'sales can save a yard layout');
select is(pg_temp.bay_name('st-david', 'M1-1'), 'Wash bay', 'the bay name is saved and read back, trimmed');
select is((select count(*)::int from public.task_log where staff_id = '28280000-0000-4000-8000-000000000001' and action = 'yard_edited'),
  1, 'the save is logged as yard_edited');
select is(pg_temp.try_as('28280000-0000-4000-8000-000000000002', pg_temp.save_sql('st-david', '{"M1-1": "Wash bay"}')),
  'ok', 'a groomer can still save a yard layout');
select is(pg_temp.try_as('28280000-0000-4000-8000-000000000003', pg_temp.save_sql('st-david', '{"M1-1": "Wash bay"}')),
  'ok', 'a branch manager can still save a yard layout');
select is(pg_temp.try_as('28280000-0000-4000-8000-000000000004', pg_temp.save_sql('st-david', '{"M1-1": "Wash bay"}')),
  'ok', 'a general manager can still save a yard layout');

-- 2. Empty or spaces only means no name. A bay left out of the names has none. -------------------------------------
select is(pg_temp.try_as('28280000-0000-4000-8000-000000000001', pg_temp.save_sql('st-david', '{"M1-1": "   ", "M1-2": ""}')),
  'ok', 'a blank name saves');
select is(pg_temp.bay_name('st-david', 'M1-1'), null, 'spaces only becomes no name');
select is(pg_temp.bay_name('st-david', 'M1-2'), null, 'an empty name becomes no name');

-- 3. At most 10 characters, after trimming. --------------------------------------------------------------------------
select is(pg_temp.try_as('28280000-0000-4000-8000-000000000001', pg_temp.save_sql('st-david', '{"M1-1": " ABCDEFGHIJ "}')),
  'ok', '10 characters (with spaces round them) is fine');
select is(pg_temp.bay_name('st-david', 'M1-1'), 'ABCDEFGHIJ', 'the 10-character name is saved');
select is(pg_temp.try_as('28280000-0000-4000-8000-000000000001', pg_temp.save_sql('st-david', '{"M1-1": "ABCDEFGHIJK"}')),
  'P0001: A bay name can be at most 10 characters.', '11 characters is refused');
select is(pg_temp.bay_name('st-david', 'M1-1'), 'ABCDEFGHIJ', 'a refused save changes nothing');

-- 3b. At least one letter: the map shows a name in place of the code, so a bay named "3" would read as bay 3. ------
select is(pg_temp.try_as('28280000-0000-4000-8000-000000000001', pg_temp.save_sql('st-david', '{"M1-1": "3"}')),
  'P0001: A bay name needs at least one letter.', 'a name of digits only is refused');
select is(pg_temp.try_as('28280000-0000-4000-8000-000000000001', pg_temp.save_sql('st-david', '{"M1-1": "--"}')),
  'P0001: A bay name needs at least one letter.', 'a name of hyphens only is refused');
select is(pg_temp.try_as('28280000-0000-4000-8000-000000000001', pg_temp.save_sql('st-david', '{"M1-1": "3!"}')),
  'P0001: Bay names can only have letters, numbers, spaces and hyphens.', 'the characters are checked before the letter');
select is(pg_temp.try_as('28280000-0000-4000-8000-000000000001', pg_temp.save_sql('st-david', '{"M1-1": "Bay 3", "M1-2": "A1"}')),
  'ok', 'a name with a letter and numbers is fine');
select is(pg_temp.bay_name('st-david', 'M1-2'), 'A1', 'and is saved');
-- A JSON number is read as its digits, so it has no letter. An object or array is read as its JSON text and refused.
select is(pg_temp.try_as('28280000-0000-4000-8000-000000000001', pg_temp.save_sql('st-david', jsonb_build_object('M1-1', 123))),
  'P0001: A bay name needs at least one letter.', 'a name that is a JSON number is refused');
select is(pg_temp.try_as('28280000-0000-4000-8000-000000000001', pg_temp.save_sql('st-david', jsonb_build_object('M1-1', '{}'::jsonb))),
  'P0001: Bay names can only have letters, numbers, spaces and hyphens.', 'a name that is a JSON object is refused');
select is(pg_temp.try_as('28280000-0000-4000-8000-000000000001', pg_temp.save_sql('st-david', jsonb_build_object('M1-1', '["Wash"]'::jsonb))),
  'P0001: Bay names can only have letters, numbers, spaces and hyphens.', 'a name that is a JSON array is refused');
-- A bay that is not a JSON object.
select is(left(pg_temp.try_as('28280000-0000-4000-8000-000000000001',
    pg_temp.raw_sql('st-david', pg_temp.slots_json('st-david', '{}') || '[1]'::jsonb)), 5),
  '22023', 'a bay that is not an object is refused');

-- 4. No two bays in one yard share a name, in any case. Another yard may use it. ---------------------------------------
select is(pg_temp.try_as('28280000-0000-4000-8000-000000000001', pg_temp.save_sql('st-david', '{"M1-1": "Wash", "M1-2": "Wash"}')),
  'P0001: Another bay in this yard is already called Wash.', 'the same name twice in a yard is refused');
select is(pg_temp.try_as('28280000-0000-4000-8000-000000000001', pg_temp.save_sql('st-david', '{"M1-1": "Wash", "M1-2": "wASH"}')),
  'P0001: Another bay in this yard is already called Wash.', 'the same name in another case is refused');
select is(pg_temp.try_as('28280000-0000-4000-8000-000000000001', pg_temp.save_sql('st-david', '{"M1-1": "Wash", "M1-2": " Wash "}')),
  'P0001: Another bay in this yard is already called Wash.', 'the same name with spaces round it is refused');
select is(pg_temp.try_as('28280000-0000-4000-8000-000000000001', pg_temp.save_sql('st-david', '{"M1-1": "Wash"}')),
  'ok', 'one bay called Wash in St David St');
select is(pg_temp.try_as('28280000-0000-4000-8000-000000000001', pg_temp.save_sql('moorhouse', '{"M1-1": "Wash"}')),
  'ok', 'a bay in another yard may have the same name');
select is(pg_temp.bay_name('moorhouse', 'M1-1'), 'Wash', 'and it is saved');
-- Two bays swapping names in one save is fine (the database rule is checked at the end of the transaction).
select is(pg_temp.try_as('28280000-0000-4000-8000-000000000001', pg_temp.save_sql('st-david', '{"M1-1": "Wash", "M1-2": "Dry"}')),
  'ok', 'two names');
select is(pg_temp.try_as('28280000-0000-4000-8000-000000000001', pg_temp.save_sql('st-david', '{"M1-1": "Dry", "M1-2": "Wash"}')),
  'ok', 'two bays can swap names in one save');
select is(pg_temp.bay_name('st-david', 'M1-2'), 'Wash', 'the swap is saved');
select lives_ok('set constraints public.slots_name_unique immediate', 'the swapped names keep the table rule too');
set constraints public.slots_name_unique deferred;

-- 5. A name can't be another bay's code in that yard (any case). Its own code is fine. --------------------------------
select is(pg_temp.try_as('28280000-0000-4000-8000-000000000001', pg_temp.save_sql('st-david', '{"M1-1": "m1-2"}')),
  'P0001: Another bay in this yard has the code M1-2. Pick another name.', 'a name that is another bay''s code is refused');
select is(pg_temp.try_as('28280000-0000-4000-8000-000000000001', pg_temp.save_sql('st-david', '{"M1-1": "R1-1"}')),
  'P0001: Another bay in this yard has the code R1-1. Pick another name.', 'any other bay''s code, in any section');
select is(pg_temp.try_as('28280000-0000-4000-8000-000000000001', pg_temp.save_sql('st-david', '{"M1-1": "M1-1"}')),
  'ok', 'a bay may be named its own code');
select is(pg_temp.try_as('28280000-0000-4000-8000-000000000001', pg_temp.save_sql('st-david', '{"M1-1": "m1-1"}')),
  'ok', 'and so is its own code in another case');
select is(pg_temp.try_as('28280000-0000-4000-8000-000000000001', pg_temp.save_sql('st-david', '{"M1-1": "L-1"}')),
  'P0001: That name looks like a bay code. Pick another name.',
  'a code no bay in this yard has is still shaped like a code (St David St has no fence)');

-- 5b. A name shaped like a bay code is refused (Phase 28 review): one letter, up to two row digits, a hyphen and one or
-- two bay digits, with I, i and l read as 1, O and o as 0, a macron vowel as its plain vowel, spaces round the hyphen.
create temp table code_like (name text, label text);
insert into code_like values
  ('Ml-2', 'Ml-2 (a small L for the 1)'), ('MI-2', 'MI-2 (a capital I for the 1)'), ('mi-2', 'mi-2'),
  ('MO-1o', 'MO-1o (O and o for 0)'), ('Ol-12', 'Ol-12'), ('Al-1', 'Al-1'), ('Lo-1', 'Lo-1'), ('Z9-9', 'Z9-9'),
  ('A-1', 'A-1 (a fence-style code)'), ('x-l', 'x-l'), ('M1 - 2', 'M1 - 2 (spaces round the hyphen)'),
  ('B 1-2', 'B 1-2'), ('M12-34', 'M12-34'), (chr(256) || 'l-2', 'a macron A then l-2'), ('M' || chr(299) || '-2', 'M, a macron i, -2'),
  ('Ml-1', 'Ml-1 on bay M1-1 (a look-alike of its own code)');
select is(pg_temp.try_as('28280000-0000-4000-8000-000000000001', pg_temp.save_sql('st-david', jsonb_build_object('M1-1', c.name))),
  'P0001: That name looks like a bay code. Pick another name.', c.label || ' is refused') from code_like c;
create temp table not_code_like (name text);
insert into not_code_like values ('Wash'), ('Bay 12'), ('Front-1'), ('Row-12'), ('AB-12'), ('Lot-1'), ('Pool-1'), ('Bay 7 - A'),
  ('A1'), ('M12'), ('M1-2a'), ('M1-234'), ('T' || chr(257) || 'ne-1');
select is(pg_temp.try_as('28280000-0000-4000-8000-000000000001', pg_temp.save_sql('st-david', jsonb_build_object('M1-1', c.name))),
  'ok', c.name || ' is fine (a word of two or more letters, or not a code''s shape)') from not_code_like c;

-- 6. Letters, numbers, spaces and hyphens only (after NFKC), so no control, invisible or look-alike characters. -------
select is(pg_temp.try_as('28280000-0000-4000-8000-000000000001', pg_temp.save_sql('st-david', '{"M1-1": "Wash!"}')),
  'P0001: Bay names can only have letters, numbers, spaces and hyphens.', 'punctuation is refused');
select is(pg_temp.try_as('28280000-0000-4000-8000-000000000001', pg_temp.save_sql('st-david', '{"M1-1": "<b>"}')),
  'P0001: Bay names can only have letters, numbers, spaces and hyphens.', 'markup is refused');
select is(pg_temp.try_as('28280000-0000-4000-8000-000000000001',
    pg_temp.save_sql('st-david', jsonb_build_object('M1-1', 'Wa' || chr(8203) || 'sh'))),
  'P0001: Bay names can only have letters, numbers, spaces and hyphens.', 'a zero-width space is refused');
select is(pg_temp.try_as('28280000-0000-4000-8000-000000000001',
    pg_temp.save_sql('st-david', jsonb_build_object('M1-1', 'Wa' || chr(10) || 'sh'))),
  'P0001: Bay names can only have letters, numbers, spaces and hyphens.', 'a control character is refused');
select is(pg_temp.try_as('28280000-0000-4000-8000-000000000001',
    pg_temp.save_sql('st-david', jsonb_build_object('M1-1', 'Wash' || chr(10)))),
  'P0001: Bay names can only have letters, numbers, spaces and hyphens.', 'a newline at the end is refused, not trimmed');
select is(pg_temp.try_as('28280000-0000-4000-8000-000000000001',
    pg_temp.save_sql('st-david', jsonb_build_object('M1-1', chr(9) || 'Wash'))),
  'P0001: Bay names can only have letters, numbers, spaces and hyphens.', 'a tab at the start is refused, not trimmed');
-- A Cyrillic capital Em looks like M: "M1-2" spelt with it is not another bay's code, so it must be refused here.
select is(pg_temp.try_as('28280000-0000-4000-8000-000000000001',
    pg_temp.save_sql('st-david', jsonb_build_object('M1-1', chr(1052) || '1-2'))),
  'P0001: Bay names can only have letters, numbers, spaces and hyphens.', 'a look-alike letter is refused');
select is(pg_temp.try_as('28280000-0000-4000-8000-000000000001',
    pg_temp.save_sql('st-david', jsonb_build_object('M1-1', 'Caf' || chr(233)))),
  'P0001: Bay names can only have letters, numbers, spaces and hyphens.', 'letters outside A to Z are refused');
-- Full-width letters are the plain ones after NFKC, and are saved plain.
select is(pg_temp.try_as('28280000-0000-4000-8000-000000000001',
    pg_temp.save_sql('st-david', jsonb_build_object('M1-1', chr(65335) || 'ash', 'M1-2', chr(160) || 'Dry' || chr(160)))),
  'ok', 'full-width letters and no-break spaces are made plain');
select is(pg_temp.bay_name('st-david', 'M1-1'), 'Wash', 'saved as plain letters');
select is(pg_temp.bay_name('st-david', 'M1-2'), 'Dry', 'no-break spaces round a name are trimmed');
select is(pg_temp.try_as('28280000-0000-4000-8000-000000000001', pg_temp.save_sql('st-david', '{"M1-1": "Bay 7 - A"}')),
  'ok', 'letters, numbers, spaces and hyphens are fine');

-- 6a. The Maori macron vowels are letters (Karlos, 8 Dec 2026): chr(256) 274 298 332 362 upper, chr(257) 275 299 333
-- 363 lower. Other accented letters stay refused.
create function pg_temp.macrons() returns text language sql as $$
  select chr(256) || chr(274) || chr(298) || chr(332) || chr(362) || chr(257) || chr(275) || chr(299) || chr(333) || chr(363);
$$;
select is(pg_temp.try_as('28280000-0000-4000-8000-000000000001',
    pg_temp.save_sql('st-david', jsonb_build_object('M1-1', 'Wh' || chr(257) || 'nau', 'M1-2', substr(pg_temp.macrons(), 1, 5)))),
  'ok', 'macron vowels, lower and upper case, are fine');
select is(pg_temp.bay_name('st-david', 'M1-1'), 'Wh' || chr(257) || 'nau', 'a lower-case macron vowel is saved');
select is(pg_temp.bay_name('st-david', 'M1-2'), substr(pg_temp.macrons(), 1, 5), 'upper-case ones are saved');
select is(pg_temp.try_as('28280000-0000-4000-8000-000000000001',
    pg_temp.save_sql('st-david', jsonb_build_object('M1-1', 'Wha' || chr(772) || 'nau'))),
  'ok', 'a vowel with a combining macron');
select is(pg_temp.bay_name('st-david', 'M1-1'), 'Wh' || chr(257) || 'nau', 'is saved as the one macron vowel (NFKC)');
select is(pg_temp.try_as('28280000-0000-4000-8000-000000000001',
    pg_temp.save_sql('st-david', jsonb_build_object('M1-1', pg_temp.macrons()))),
  'ok', 'ten macron vowels are ten characters, not twenty bytes');
select is(length(pg_temp.bay_name('st-david', 'M1-1')), 10, 'all ten are saved');
select is(pg_temp.try_as('28280000-0000-4000-8000-000000000001',
    pg_temp.save_sql('st-david', jsonb_build_object('M1-1', repeat('a' || chr(772), 10)))),
  'ok', 'ten vowels typed with combining macrons are ten characters once composed');
select is(pg_temp.try_as('28280000-0000-4000-8000-000000000001',
    pg_temp.save_sql('st-david', jsonb_build_object('M1-1', pg_temp.macrons() || 'a'))),
  'P0001: A bay name can be at most 10 characters.', 'eleven characters with macron vowels is refused');
select is(pg_temp.try_as('28280000-0000-4000-8000-000000000001',
    pg_temp.save_sql('st-david', jsonb_build_object('M1-1', '1 ' || chr(275)))),
  'ok', 'a macron vowel is the letter a name needs');
select is(pg_temp.try_as('28280000-0000-4000-8000-000000000001',
    pg_temp.save_sql('st-david', jsonb_build_object('M1-1', 'B' || chr(259) || 'y'))),
  'P0001: Bay names can only have letters, numbers, spaces and hyphens.', 'an a with a breve is refused');
select is(pg_temp.try_as('28280000-0000-4000-8000-000000000001',
    pg_temp.save_sql('st-david', jsonb_build_object('M1-1', 'B' || chr(563)))),
  'P0001: Bay names can only have letters, numbers, spaces and hyphens.', 'a y with a macron is refused');
select is(pg_temp.try_as('28280000-0000-4000-8000-000000000001',
    pg_temp.save_sql('st-david', jsonb_build_object('M1-1', chr(257) || chr(769)))),
  'P0001: Bay names can only have letters, numbers, spaces and hyphens.', 'a macron vowel with another accent on it is refused');
select is(pg_temp.try_as('28280000-0000-4000-8000-000000000001',
    pg_temp.save_sql('st-david', jsonb_build_object('M1-1', 'T' || chr(257) || 'ne', 'M1-2', 'T' || chr(256) || 'NE'))),
  'P0001: Another bay in this yard is already called T' || chr(257) || 'ne.', 'an upper and a lower macron vowel are the same name');
select is(pg_temp.try_as('28280000-0000-4000-8000-000000000001',
    pg_temp.save_sql('st-david', jsonb_build_object('M1-1', 'T' || chr(257) || 'ne', 'M1-2', 'Tane'))),
  'ok', 'a macron vowel and the plain vowel are different names');

-- 6b. An app from before Phase 28 sends no "name" key: each bay keeps its saved name. A null name clears it. -------
select is(pg_temp.try_as('28280000-0000-4000-8000-000000000001', pg_temp.save_sql('st-david', '{"M1-1": "Wash", "M1-2": "Dry"}')),
  'ok', 'two names');
select is(pg_temp.try_as('28280000-0000-4000-8000-000000000001', pg_temp.save_sql('st-david', null)),
  'ok', 'a save with no name keys works');
select is(pg_temp.bay_name('st-david', 'M1-1'), 'Wash', 'a bay sent with no name key keeps its name');
select is(pg_temp.bay_name('st-david', 'M1-2'), 'Dry', 'and so does every other one');
select is(pg_temp.try_as('28280000-0000-4000-8000-000000000001', pg_temp.save_sql('st-david', '{"M1-2": "Rinse"}', null, '{M1-1}')),
  'ok', 'some bays sent with no name key, others with one');
select is(pg_temp.bay_name('st-david', 'M1-1'), 'Wash', 'the bay with no name key keeps its name');
select is(pg_temp.bay_name('st-david', 'M1-2'), 'Rinse', 'the bay with a name key gets the new name');
select is(pg_temp.try_as('28280000-0000-4000-8000-000000000001', pg_temp.save_sql('st-david', '{"M1-2": "wASH"}', null, '{M1-1}')),
  'P0001: Another bay in this yard is already called Wash.', 'a kept name still counts: another bay can''t take it');
select is(pg_temp.try_as('28280000-0000-4000-8000-000000000001', pg_temp.save_sql('st-david', '{"M1-2": "M1-1"}', null, '{M1-1}')),
  'P0001: Another bay in this yard has the code M1-1. Pick another name.', 'and the code rule still runs with kept names');
select is(pg_temp.try_as('28280000-0000-4000-8000-000000000001',
    pg_temp.save_sql('st-david', jsonb_build_object('M1-1', null, 'M1-2', 'Rinse'))),
  'ok', 'a name key that is null');
select is(pg_temp.bay_name('st-david', 'M1-1'), null, 'clears the name');
select is(pg_temp.bay_name('st-david', 'M1-2'), 'Rinse', 'and leaves the others as sent');

-- 6c. An app from before Phase 28 that changes a section's letter: names are matched by code, so that section's
-- names go (the migration's header says so). A yard of its own, with no cars.
insert into public.yards (id, name, sort) values ('tbn-yard', 'Test yard', 99);
insert into public.sections (id, yard_id, name, prefix, row_count, bays_per_row, facing, x, y) values
  ('28280000-0000-4000-8000-0000000000a1', 'tbn-yard', 'Test rows', 'A', 1, 2, 'gate', 0, 0);
insert into public.slots (yard_id, code, x, y, vertical, section_id, name) values
  ('tbn-yard', 'A1-1', 0, 0, true, '28280000-0000-4000-8000-0000000000a1', 'Wash'),
  ('tbn-yard', 'A1-2', 40, 0, true, '28280000-0000-4000-8000-0000000000a1', 'Dry');
select is(pg_temp.try_as('28280000-0000-4000-8000-000000000001', pg_temp.relettered_sql('tbn-yard', 'B')),
  'ok', 'an old-app save that changes a section letter works');
select is((select string_agg(code || '=' || coalesce(name, '-'), ',' order by code) from public.slots where yard_id = 'tbn-yard'),
  'B1-1=-,B1-2=-', 'and that section''s bays lose their names');

-- 6d. The code of a bay removed in the same save is no other bay's code, but it is still shaped like one.
create temp table gone as
select s.code from public.slots s
where s.yard_id = 'st-david' and s.code not in ('M1-1', 'M1-2')
  and not exists (select 1 from public.cars c where c.yard_id = s.yard_id and c.slot = s.code)
order by s.code desc limit 1;
select is(pg_temp.try_as('28280000-0000-4000-8000-000000000001',
    pg_temp.save_sql('st-david', jsonb_build_object('M1-1', (select code from gone)), (select code from gone))),
  'P0001: That name looks like a bay code. Pick another name.',
  'a name that is the code of a bay removed in the same save is refused as shaped like a code');
select is(pg_temp.bay_name('st-david', 'M1-1'), null, 'and nothing is saved');

-- 7. Who may save: still never a signed-out caller or a turned-off login. --------------------------------------------
select is(pg_temp.try_as('28280000-0000-4000-8000-0000000000ff', pg_temp.save_sql('st-david', '{}')),
  '42501: You are not signed in as a staff member.', 'a caller with no staff row is refused');
select is(pg_temp.try_ended('28280000-0000-4000-8000-000000000001', pg_temp.save_sql('st-david', '{}')),
  '42501: You are not signed in as a staff member.', 'an ended session is refused');
select is(has_function_privilege('anon', 'public.save_yard_layout(text,text,jsonb,jsonb)', 'execute'), false,
  'a signed-out visitor can''t call it at all');
select is(has_function_privilege('service_role', 'public.save_yard_layout(text,text,jsonb,jsonb)', 'execute'), false,
  'and neither can the service role (20261218000000_revoke_service_role_save_yard_layout.sql)');
select is(pg_temp.try_as('28280000-0000-4000-8000-000000000001', $$select public.save_car('TBN002', 'Test car', 'Blue')$$),
  'ok', 'sales can add a car too (20261217000000_everyone_moves_cars.sql)');
update public.staff set active = false where id = '28280000-0000-4000-8000-000000000001';
select is(pg_temp.try_as('28280000-0000-4000-8000-000000000001', pg_temp.save_sql('st-david', '{}')),
  '42501: This login is turned off. Ask Tracy or RJ.', 'a turned-off sales login is refused');
update public.staff set active = true where id = '28280000-0000-4000-8000-000000000001';

-- 8. A car in a bay the layout no longer has is still refused. -------------------------------------------------------
insert into public.cars (rego, make, colour, yard_id, slot)
select 'TBN001', 'Toyota', 'Red', 'st-david', s.code
from public.slots s
where s.yard_id = 'st-david' and not exists (select 1 from public.cars c where c.yard_id = s.yard_id and c.slot = s.code)
order by s.code limit 1;
select is(pg_temp.try_as('28280000-0000-4000-8000-000000000001',
    pg_temp.save_sql('st-david', '{}', (select slot from public.cars where rego = 'TBN001'))),
  'P0001: Move TBN001 out of bay ' || (select slot from public.cars where rego = 'TBN001') || ' first.',
  'sales can''t remove a bay with a car in it');

-- 9. The table's own rules back the function up. ---------------------------------------------------------------------
select throws_ok($$update public.slots set name = 'Wash!' where yard_id = 'st-david' and code = 'M1-1'$$,
  '23514', null, 'the table refuses a disallowed name');
select throws_ok($$update public.slots set name = ' Wash' where yard_id = 'st-david' and code = 'M1-1'$$,
  '23514', null, 'the table refuses an untrimmed name');
select throws_ok($$update public.slots set name = 'ABCDEFGHIJK' where yard_id = 'st-david' and code = 'M1-1'$$,
  '23514', null, 'the table refuses an 11-character name');
select throws_ok($$update public.slots set name = '3' where yard_id = 'st-david' and code = 'M1-1'$$,
  '23514', null, 'the table refuses a name with no letter');
select throws_ok($$update public.slots set name = 'Wash' || chr(10) where yard_id = 'st-david' and code = 'M1-1'$$,
  '23514', null, 'the table refuses a newline at the end');
select throws_ok($$update public.slots set name = '' where yard_id = 'st-david' and code = 'M1-1'$$,
  '23514', null, 'the table refuses an empty name');
select is((select (contype, condeferrable, condeferred)::text from pg_constraint
           where conname = 'slots_name_unique' and conrelid = 'public.slots'::regclass),
  '(x,t,t)', 'slots_name_unique is an exclusion constraint, deferrable and initially deferred');
-- Deferred: a duplicate made by two plain updates raises nothing until the rule is checked.
update public.slots set name = null where yard_id = 'st-david';
select lives_ok($$update public.slots set name = 'Rinse' where yard_id = 'st-david' and code = 'M1-1'$$, 'one bay called Rinse');
select lives_ok($$update public.slots set name = 'rINSE' where yard_id = 'st-david' and code = 'M1-2'$$,
  'a second one in another case raises nothing yet');
select throws_ok('set constraints public.slots_name_unique immediate', '23P01', null,
  'and is refused when the rule is checked');
update public.slots set name = null where yard_id = 'st-david' and code = 'M1-2';
select lives_ok('set constraints public.slots_name_unique immediate', 'with the second name gone, the rule holds');
update public.slots set name = null where yard_id = 'st-david';
update public.slots set name = 'Wash' where yard_id = 'st-david' and code = 'M1-1';
select throws_ok($$update public.slots set name = 'wash' where yard_id = 'st-david' and code = 'M1-2'$$,
  '23P01', null, 'the table refuses a second bay with the same name in a yard');
update public.slots set name = null where yard_id = 'moorhouse';
select lives_ok($$update public.slots set name = 'wash' where yard_id = 'moorhouse' and code = 'M1-2'$$,
  'the table allows the name in another yard');
set constraints public.slots_name_unique deferred;

-- The table refuses a name shaped like a bay code too, but not the bay's own code.
select throws_ok($$update public.slots set name = 'Ml-2' where yard_id = 'st-david' and code = 'M1-1'$$,
  '23514', null, 'the table refuses a name shaped like a bay code');
select throws_ok($$update public.slots set name = chr(256) || 'l-2' where yard_id = 'st-david' and code = 'M1-1'$$,
  '23514', null, 'with a macron vowel read as its plain vowel');
select lives_ok($$update public.slots set name = 'm1-1' where yard_id = 'st-david' and code = 'M1-1'$$,
  'the table takes the bay''s own code');
select lives_ok($$update public.slots set name = 'Front-1' where yard_id = 'st-david' and code = 'M1-1'$$,
  'and a word before the number');
select ok((select pg_get_constraintdef(oid) ~ 'lower\(\(translate\(.*\) COLLATE "C"\)\) WITH =' from pg_constraint
           where conname = 'slots_name_unique' and conrelid = 'public.slots'::regclass),
  'slots_name_unique runs lower() itself in the "C" collation, so the fold never depends on the locale');

-- The table folds the macron vowels' case too, and takes no other accent.
update public.slots set name = null where yard_id = 'st-david';
set constraints public.slots_name_unique immediate;
select lives_ok($$update public.slots set name = 'T' || chr(257) || 'ne' where yard_id = 'st-david' and code = 'M1-1'$$,
  'the table takes a macron vowel');
select throws_ok($$update public.slots set name = 'T' || chr(256) || 'NE' where yard_id = 'st-david' and code = 'M1-2'$$,
  '23P01', null, 'the table refuses the same name with an upper-case macron vowel');
select lives_ok($$update public.slots set name = 'Tane' where yard_id = 'st-david' and code = 'M1-2'$$,
  'the table takes the plain-vowel name as another name');
select throws_ok($$update public.slots set name = 'B' || chr(259) || 'y' where yard_id = 'st-david' and code = 'M1-1'$$,
  '23514', null, 'the table refuses another accented letter');
select throws_ok($$update public.slots set name = 'Wa' || chr(772) || 'sh' where yard_id = 'st-david' and code = 'M1-1'$$,
  '23514', null, 'the table refuses a combining macron that was not composed');
set constraints public.slots_name_unique deferred;

-- 10. Yard and section names: no hidden characters after NFKC and trimming (Phase 28 review). ------------------------
-- The save of p_yard with the yard name p_name and, when p_section is given, its first section (by letter) renamed.
create function pg_temp.names_sql(p_yard text, p_name text, p_section text default null) returns text language sql as $$
  select format('select public.save_yard_layout(%L, %L, %L::jsonb, %L::jsonb)', p_yard, p_name,
    (select jsonb_agg(case when p_section is not null and s.prefix = (select min(prefix) from public.sections where yard_id = p_yard)
                           then (to_jsonb(s) - 'yard_id') || jsonb_build_object('name', p_section)
                           else to_jsonb(s) - 'yard_id' end)
     from public.sections s where s.yard_id = p_yard),
    pg_temp.slots_json(p_yard, null));
$$;
create temp table hidden (ch text, label text);
insert into hidden values (chr(8203), 'a zero-width space'), (chr(7), 'a bell (C0 control)'), (chr(127), 'DEL'),
  (chr(133), 'a C1 control'), (chr(8206), 'a left-to-right mark'), (chr(8238), 'a right-to-left override'),
  (chr(8294), 'a direction isolate'), (chr(65279), 'a byte-order mark');
select is(pg_temp.try_as('28280000-0000-4000-8000-000000000001', pg_temp.names_sql('st-david', 'St' || h.ch || ' David')),
  'P0001: Names can''t have hidden characters.', 'a yard name with ' || h.label || ' is refused') from hidden h;
select is(pg_temp.try_as('28280000-0000-4000-8000-000000000001',
    pg_temp.names_sql('st-david', (select name from public.yards where id = 'st-david'), 'Rows' || h.ch)),
  'P0001: Names can''t have hidden characters.', 'a section name with ' || h.label || ' is refused') from hidden h;
select is(pg_temp.try_as('28280000-0000-4000-8000-000000000001', pg_temp.names_sql('st-david', 'St David' || chr(9))),
  'P0001: Names can''t have hidden characters.', 'a tab at the end of the yard name is refused, not trimmed');
select is(pg_temp.try_as('28280000-0000-4000-8000-000000000001',
    pg_temp.names_sql('st-david', ' Wh' || chr(257) || 'nau yard ', chr(65335) || 'ash rows')),
  'ok', 'macron vowels, full-width letters and spaces round a name are fine');
select is((select name from public.yards where id = 'st-david'), 'Wh' || chr(257) || 'nau yard', 'the yard name is saved trimmed');

-- 11. The request's size: over 262144 bytes of JSON text is refused before anything is parsed (Phase 28 review). -----
select is(pg_temp.try_as('28280000-0000-4000-8000-000000000001',
    pg_temp.save_sql('st-david', jsonb_build_object('M1-1', repeat('a', 300000)))),
  'P0001: That layout is not valid.', 'an oversized request is refused as not valid, not by the bay name rule');
-- The largest request the other rules could let through: 50 sections with 40-character names of 2-byte letters and
-- 1000 bays with 10 such letters each, every number as long as an integer gets. (It can't be saved: 26 letters only.)
create temp table worst as
select (select jsonb_agg(jsonb_build_object('id', gen_random_uuid(), 'name', repeat(chr(257), 40), 'prefix', 'M',
          'row_count', 20, 'bays_per_row', 40, 'facing', 'right', 'x', -10000, 'y', -10000)) from generate_series(1, 50)) s,
       (select jsonb_agg(jsonb_build_object('code', 'M20-40', 'x', -2147483648, 'y', -2147483648, 'vertical', false,
          'section_id', gen_random_uuid(), 'name', repeat(chr(257), 10))) from generate_series(1, 1000)) b;
select diag('Largest request the rules allow: ' || (select octet_length(s::text) + octet_length(b::text) from worst) || ' bytes');
select ok((select octet_length(s::text) + octet_length(b::text) < 262144 * 0.75 from worst),
  'the largest request the rules allow is well under the cap');
-- A full-size layout that saves: 26 sections (every letter) with 40-character names, 1000 bays with 10-character names.
insert into public.yards (id, name, sort) values ('tbn-big', 'Big yard', 96);
create temp table big_sections as
select gen_random_uuid() id, chr(64 + n) prefix, n from generate_series(1, 26) n;
create temp table big as
select (select jsonb_agg(jsonb_build_object('id', id, 'name', 'Section ' || prefix || ' ' || repeat(chr(257), 30), 'prefix', prefix,
          'row_count', 20, 'bays_per_row', 2, 'facing', 'right', 'x', -10000 + n * 300, 'y', -10000)) from big_sections) s,
       (select jsonb_agg(jsonb_build_object('code', prefix || r || '-' || b, 'x', -2000000000 - k, 'y', -2000000000 - k,
          'vertical', false, 'section_id', id, 'name', repeat(chr(257), 6) || lpad(k::text, 4, '0')))
        from (select s.id, s.prefix, r, b, row_number() over (order by s.n, r, b) k
              from big_sections s, generate_series(1, 20) r, generate_series(1, 2) b) q where k <= 1000) b;
select diag('Full-size layout that saves: ' || (select octet_length(s::text) + octet_length(b::text) from big) || ' bytes');
select is(pg_temp.try_as('28280000-0000-4000-8000-000000000001',
    (select format('select public.save_yard_layout(%L, %L, %L::jsonb, %L::jsonb)', 'tbn-big', 'Big yard', s, b) from big)),
  'ok', 'a full-size layout (26 sections, 1000 named bays) still saves');
select is((select count(*)::int from public.slots where yard_id = 'tbn-big' and name is not null), 1000, 'with all 1000 names');

select * from finish();
rollback;
