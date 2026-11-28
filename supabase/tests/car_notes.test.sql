-- Phase 16: damage notes with photos on cars, behind a switch that is off by default. pgTAP, run against the local
-- stack only (never live), all inside one transaction that is rolled back. Run with `supabase test db`, or:
--   docker exec -i supabase_db_groomers-bay psql -U postgres -v ON_ERROR_STOP=1 -f - < supabase/tests/car_notes.test.sql
begin;
create extension if not exists pgtap with schema extensions;
set search_path to extensions, public;
select no_plan();

-- Runs p_sql with the given JWT claims, through the authenticated role like the API does. Returns 'ok', or
-- 'SQLSTATE: message' when it is refused.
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

-- An ended session: a session_id that Auth doesn't have.
create function pg_temp.try_ended(p_who uuid, p_sql text) returns text language sql as $$
  select pg_temp.try_claims(jsonb_build_object('sub', p_who, 'role', 'authenticated',
    'session_id', 'cccccccc-1600-4000-8000-0000000000ee'), p_sql);
$$;

-- The first value p_sql returns, read with the given claims.
create function pg_temp.val_claims(p_claims jsonb, p_sql text) returns text language plpgsql as $$
declare
  v text;
begin
  perform set_config('request.jwt.claims', p_claims::text, true);
  execute 'set local role authenticated';
  execute p_sql into v;
  execute 'reset role';
  return v;
end $$;

create function pg_temp.val_as(p_who uuid, p_sql text) returns text language sql as $$
  select pg_temp.val_claims(jsonb_build_object('sub', p_who, 'role', 'authenticated'), p_sql);
$$;

create function pg_temp.val_ended(p_who uuid, p_sql text) returns text language sql as $$
  select pg_temp.val_claims(jsonb_build_object('sub', p_who, 'role', 'authenticated',
    'session_id', 'cccccccc-1600-4000-8000-0000000000ee'), p_sql);
$$;

-- Runs p_sql as a signed-out visitor (the anon role).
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

-- Adds a note as p_who; 'ok' or the refusal.
create function pg_temp.add(p_who uuid, p_rego text, p_body text) returns text language sql as $$
  select pg_temp.try_as(p_who, format('select public.add_car_note(%L, %L)', p_rego, p_body));
$$;

-- The id of the note with this text.
create function pg_temp.nid(p_body text) returns uuid language sql as $$
  select id from public.car_notes where body = p_body;
$$;

-- A photo path in a note's folder: <note id>/<the given random id>.jpg.
create function pg_temp.pth(p_body text, p_file text) returns text language sql as $$
  select pg_temp.nid(p_body)::text || '/' || p_file || '.jpg';
$$;

-- Uploads a file into the bucket as p_who, through the storage policy.
create function pg_temp.upload(p_who uuid, p_name text, p_bucket text default 'car-note-photos') returns text language sql as $$
  select pg_temp.try_as(p_who, format('insert into storage.objects (bucket_id, name) values (%L, %L)', p_bucket, p_name));
$$;

-- Lists an uploaded file on a note as p_who.
create function pg_temp.attach(p_who uuid, p_note uuid, p_path text) returns text language sql as $$
  select pg_temp.try_as(p_who, format('select public.add_car_note_photo(%L, %L)', p_note, p_path));
$$;

-- What car_notes_for(p_rego) gives p_who, in its order: "author: text [paths]" ('' for nothing).
create function pg_temp.notes(p_who uuid, p_rego text) returns text language sql as $$
  select coalesce(pg_temp.val_as(p_who, format(
    'select string_agg(author_name || %L || body || %L || cardinality(photo_paths)::text, %L order by ordinality) '
    'from public.car_notes_for(%L) with ordinality', ': ', ' #', ' | ', p_rego)), '');
$$;

-- How many car-note files p_who can see in the bucket.
create function pg_temp.files_seen(p_who uuid) returns integer language sql as $$
  select pg_temp.val_as(p_who, $q$select count(*) from storage.objects where bucket_id = 'car-note-photos'$q$)::integer;
$$;

create function pg_temp.file_count(p_name text) returns integer language sql as $$
  select count(*)::integer from storage.objects where bucket_id = 'car-note-photos' and name = p_name;
$$;

insert into auth.users (id, email, created_at) values
  ('cccccccc-1600-4000-8000-000000000001', 'ngroomer@groomersbay.test', now()),
  ('cccccccc-1600-4000-8000-000000000002', 'nsales@groomersbay.test', now()),
  ('cccccccc-1600-4000-8000-000000000003', 'nmanager@groomersbay.test', now()),
  ('cccccccc-1600-4000-8000-000000000004', 'ngm@groomersbay.test', now()),
  ('cccccccc-1600-4000-8000-000000000005', 'nadmin@groomersbay.test', now()),
  ('cccccccc-1600-4000-8000-000000000006', 'nsalestwo@groomersbay.test', now()),
  ('cccccccc-1600-4000-8000-000000000007', 'ngroomertwo@groomersbay.test', now()),
  ('cccccccc-1600-4000-8000-000000000008', 'nstranger@groomersbay.test', now());
-- ...0008 has an Auth login but no staff row: signed in, but not staff.
insert into public.staff (id, login, name, role, rank) values
  ('cccccccc-1600-4000-8000-000000000001', 'ngroomer', 'Gus', 'groomer', 0),
  ('cccccccc-1600-4000-8000-000000000002', 'nsales', 'Sal', 'sales', 1),
  ('cccccccc-1600-4000-8000-000000000003', 'nmanager', 'Mae', 'manager', 2),
  ('cccccccc-1600-4000-8000-000000000004', 'ngm', 'Gee', 'gm', 3),
  ('cccccccc-1600-4000-8000-000000000005', 'nadmin', 'Karlos', 'admin', 4),
  ('cccccccc-1600-4000-8000-000000000006', 'nsalestwo', 'Sue', 'sales', 1),
  ('cccccccc-1600-4000-8000-000000000007', 'ngroomertwo', 'Ann', 'groomer', 0);
-- Made-up regos, not in a bay.
insert into public.cars (rego, make, colour) values ('TCN161', 'Toyota', 'White'), ('TCN162', 'Toyota', 'Red');

-- 1. What the migration adds ----------------------------------------------------------------------------------------
select has_table('public', 'car_notes', 'public.car_notes exists');
select has_table('public', 'car_note_photos', 'public.car_note_photos exists');
select columns_are('public', 'car_notes', array['id', 'rego', 'body', 'created_by', 'created_at'], 'car_notes has its five columns');
select columns_are('public', 'car_note_photos', array['id', 'note_id', 'path', 'created_at'], 'car_note_photos has its four columns');
select is((select confdeltype::text from pg_constraint where conrelid = 'public.car_note_photos'::regclass and contype = 'f'),
  'c', 'a note''s photo rows go with the note');
select is((select count(*)::int from pg_constraint where conrelid = 'public.car_notes'::regclass and contype = 'f'
           and confrelid = 'public.cars'::regclass), 0, 'a note is not tied to the cars row, so it stays when the car leaves');
select ok((select relrowsecurity from pg_class where oid = 'public.car_notes'::regclass)
      and (select relrowsecurity from pg_class where oid = 'public.car_note_photos'::regclass), 'row-level security is on for both');
select is((select count(*)::int from pg_policies where schemaname = 'public' and tablename in ('car_notes', 'car_note_photos')), 0,
  'with no policies: the tables are read only through car_notes_for');
select is((select count(*)::int from pg_publication_tables where pubname = 'supabase_realtime'
           and tablename in ('car_notes', 'car_note_photos')), 0, 'neither table is in the Realtime publication');
select is((select row(public, file_size_limit, allowed_mime_types)::text from storage.buckets where id = 'car-note-photos'),
  row(false, 5242880::bigint, array['image/jpeg'])::text, 'the bucket is private, JPEG only, 5 MB at most');
select is((select column_default from information_schema.columns where table_schema = 'private' and table_name = 'settings'
           and column_name = 'car_notes'), 'false', 'the switch defaults to off');
select is((select car_notes from private.settings), false, 'and is off');
select is(pg_get_function_result('public.car_notes_for(text)'::regprocedure),
  'TABLE(id uuid, body text, author_name text, created_at timestamp with time zone, mine boolean, photo_paths text[])',
  'car_notes_for gives the note columns');
select is(pg_get_function_result('public.add_car_note(text, text)'::regprocedure), 'uuid', 'add_car_note returns the new id');
select is(pg_get_function_result('public.add_car_note_photo(uuid, text)'::regprocedure), 'void', 'add_car_note_photo returns nothing');
select is(pg_get_function_result('public.delete_car_note(uuid)'::regprocedure), 'text[]', 'delete_car_note returns the photo paths');

-- 2. Switched off: nothing works and nothing shows -----------------------------------------------------------------
-- A note and a file put there by SQL, so there is something to hide.
insert into public.car_notes (id, rego, body, created_by) values
  ('dddddddd-1600-4000-8000-000000000001', 'TCN161', 'Hidden while off', 'cccccccc-1600-4000-8000-000000000001');
insert into storage.objects (bucket_id, name) values
  ('car-note-photos', 'dddddddd-1600-4000-8000-000000000001/eeeeeeee-1600-4000-8000-000000000001.jpg');
select is(pg_temp.val_as(who, 'select public.car_notes_enabled()::text'), 'false', 'car_notes_enabled is false for ' || label)
from (values ('cccccccc-1600-4000-8000-000000000001'::uuid, 'a groomer'), ('cccccccc-1600-4000-8000-000000000005', 'the admin')) v (who, label);
select is(pg_temp.add(who, 'TCN161', 'Dent on rear door'), 'P0001: Car notes aren''t switched on yet.', 'off: ' || label || ' can''t add a note')
from (values ('cccccccc-1600-4000-8000-000000000001'::uuid, 'a groomer'), ('cccccccc-1600-4000-8000-000000000002', 'sales'),
             ('cccccccc-1600-4000-8000-000000000003', 'a manager'), ('cccccccc-1600-4000-8000-000000000004', 'a general manager'),
             ('cccccccc-1600-4000-8000-000000000005', 'the admin')) v (who, label);
select is(pg_temp.attach('cccccccc-1600-4000-8000-000000000001', 'dddddddd-1600-4000-8000-000000000001',
    'dddddddd-1600-4000-8000-000000000001/eeeeeeee-1600-4000-8000-000000000001.jpg'),
  'P0001: Car notes aren''t switched on yet.', 'off: the author can''t list a photo');
select is(pg_temp.try_as(who, $$select public.delete_car_note('dddddddd-1600-4000-8000-000000000001')$$),
  'P0001: Car notes aren''t switched on yet.', 'off: ' || label || ' can''t delete a note')
from (values ('cccccccc-1600-4000-8000-000000000003'::uuid, 'a manager'), ('cccccccc-1600-4000-8000-000000000005', 'the admin')) v (who, label);
select is(pg_temp.upload('cccccccc-1600-4000-8000-000000000001', 'dddddddd-1600-4000-8000-000000000001/eeeeeeee-1600-4000-8000-000000000002.jpg'),
  '42501: new row violates row-level security policy for table "objects"', 'off: the author can''t upload a file');
select is(pg_temp.notes(who, 'TCN161'), '', 'off: ' || label || ' reads no notes')
from (values ('cccccccc-1600-4000-8000-000000000001'::uuid, 'the author'), ('cccccccc-1600-4000-8000-000000000005', 'the admin')) v (who, label);
select is(pg_temp.files_seen('cccccccc-1600-4000-8000-000000000005'), 0, 'off: nobody sees the files');
set local storage.allow_delete_query = 'true';
select is(pg_temp.try_as('cccccccc-1600-4000-8000-000000000005',
  $$delete from storage.objects where bucket_id = 'car-note-photos'$$), 'ok', 'off: the admin''s file delete runs');
select is(pg_temp.file_count('dddddddd-1600-4000-8000-000000000001/eeeeeeee-1600-4000-8000-000000000001.jpg'), 1,
  'but deletes nothing');
reset storage.allow_delete_query;
select is((select count(*)::int from public.car_notes), 1, 'off: no note was added');
delete from public.car_notes;

-- 3. Switched on: everyone signed in adds a note ---------------------------------------------------------------------
-- The one statement that turns it on.
update private.settings set car_notes = true;
select is(pg_temp.val_as('cccccccc-1600-4000-8000-000000000002', 'select public.car_notes_enabled()::text'), 'true', 'on: car_notes_enabled is true');
select is(pg_temp.add(who, 'TCN161', body), 'ok', label || ' adds a note')
from (values ('cccccccc-1600-4000-8000-000000000001'::uuid, 'a groomer', 'Dent on rear door'),
             ('cccccccc-1600-4000-8000-000000000002', 'sales', 'Scratch on bonnet'),
             ('cccccccc-1600-4000-8000-000000000003', 'a manager', 'Chip in windscreen'),
             ('cccccccc-1600-4000-8000-000000000004', 'a general manager', 'Kerbed front wheel'),
             ('cccccccc-1600-4000-8000-000000000005', 'the admin', 'Wing mirror cracked')) v (who, label, body);
select is((select row(rego, created_by)::text from public.car_notes where body = 'Dent on rear door'),
  row('TCN161', 'cccccccc-1600-4000-8000-000000000001'::uuid)::text, 'the note keeps the rego and the author');
select set_config('t.new_id', pg_temp.val_as('cccccccc-1600-4000-8000-000000000001',
  $$select public.add_car_note(' tcn162 ', 'Lower case rego')$$), true);
select is(current_setting('t.new_id'), (select id::text from public.car_notes where body = 'Lower case rego'),
  'add_car_note returns the new note''s id');
select is((select rego from public.car_notes where body = 'Lower case rego'), 'TCN162', 'the rego is trimmed and upper-cased');

-- Who can't.
select is(pg_temp.add('cccccccc-1600-4000-8000-000000000008', 'TCN161', 'Not staff'),
  '42501: You are not signed in as a staff member.', 'a login with no staff row can''t add a note');
select is(pg_temp.try_ended('cccccccc-1600-4000-8000-000000000001', $$select public.add_car_note('TCN161', 'Ended session')$$),
  '42501: You are not signed in as a staff member.', 'an ended session can''t add a note');
update public.staff set active = false where id = 'cccccccc-1600-4000-8000-000000000007';
select is(pg_temp.add('cccccccc-1600-4000-8000-000000000007', 'TCN161', 'Turned off'),
  '42501: This login is turned off. Ask Tracy or RJ.', 'a turned-off login can''t add a note');
select is(pg_temp.try_anon($$select public.add_car_note('TCN161', 'Signed out')$$),
  '42501: permission denied for function add_car_note', 'a signed-out visitor can''t add a note');
select is(pg_temp.add('cccccccc-1600-4000-8000-000000000001', 'NOPE99', 'No such car'),
  'P0001: Unknown car: NOPE99', 'a rego not in the yard is refused');
select is(pg_temp.add('cccccccc-1600-4000-8000-000000000001', null, 'No rego'),
  'P0001: Unknown car: ', 'no rego is refused');

-- The text: cleaned like the car note, and invisible-only is blank.
select is(pg_temp.add('cccccccc-1600-4000-8000-000000000001', 'TCN161', '   '), 'P0001: Write something first.', 'a blank note is refused');
select is(pg_temp.add('cccccccc-1600-4000-8000-000000000001', 'TCN161', null), 'P0001: Write something first.', 'no text is refused');
select is(pg_temp.add('cccccccc-1600-4000-8000-000000000001', 'TCN161', chr(8203) || chr(65279) || chr(160)),
  'P0001: Write something first.', 'a note of only invisible characters is refused');
select is(pg_temp.add('cccccccc-1600-4000-8000-000000000001', 'TCN161',
    chr(8203) || chr(1) || chr(8203) || chr(10) || chr(8203)),
  'P0001: Write something first.', 'invisible characters between control characters are blank too');
select is(pg_temp.add('cccccccc-1600-4000-8000-000000000001', 'TCN161', repeat('x', 201)),
  'P0001: A note can be up to 200 characters.', 'a note over 200 characters is refused');
select is(pg_temp.add('cccccccc-1600-4000-8000-000000000001', 'TCN161', repeat('y', 200)), 'ok', 'a note of 200 characters is fine');
select is(pg_temp.add('cccccccc-1600-4000-8000-000000000001', 'TCN161',
    chr(8203) || chr(9) || ' Scuff on' || chr(10) || 'rear bumper ' || chr(65279)), 'ok', 'a note with new lines and edges');
select ok(pg_temp.nid('Scuff on rear bumper') is not null, 'is stored with new lines as spaces and the edges trimmed');

-- The daily limit: 30 a person a yard day, counted from the notes. Sue has 29 today and one from yesterday.
insert into public.car_notes (rego, body, created_by, created_at)
select 'TCN161', 'Sue today ' || i, 'cccccccc-1600-4000-8000-000000000006', now() from generate_series(1, 29) i;
insert into public.car_notes (rego, body, created_by, created_at) values
  ('TCN161', 'Sue yesterday', 'cccccccc-1600-4000-8000-000000000006',
   (private.yard_today()::timestamp at time zone 'Pacific/Auckland') - interval '1 minute');
select is(pg_temp.add('cccccccc-1600-4000-8000-000000000006', 'TCN161', 'Sue 30th'), 'ok', 'the 30th note today is fine (yesterday''s doesn''t count)');
select is(pg_temp.add('cccccccc-1600-4000-8000-000000000006', 'TCN161', 'Sue 31st'),
  'P0001: That''s 30 car notes for today. You can add more tomorrow.', 'the 31st note today is refused');
select is(pg_temp.add('cccccccc-1600-4000-8000-000000000002', 'TCN161', 'Sal still can'), 'ok', 'someone else still adds notes');
update public.car_notes set created_at = created_at - interval '1 day' where created_by = 'cccccccc-1600-4000-8000-000000000006';
select is(pg_temp.add('cccccccc-1600-4000-8000-000000000006', 'TCN161', 'Sue next day'), 'ok', 'a new yard day starts a new count');

-- 4. Photos: the author, at or just after the note, up to 3 ------------------------------------------------------------
-- Uploading the file (storage policy).
select is(pg_temp.upload('cccccccc-1600-4000-8000-000000000001', pg_temp.pth('Dent on rear door', 'eeeeeeee-1600-4000-8000-000000000011')),
  'ok', 'the author uploads a photo for their note');
select is(pg_temp.upload('cccccccc-1600-4000-8000-000000000002', pg_temp.pth('Dent on rear door', 'eeeeeeee-1600-4000-8000-000000000012')),
  '42501: new row violates row-level security policy for table "objects"', 'someone else can''t upload to that note');
select is(pg_temp.upload('cccccccc-1600-4000-8000-000000000003', pg_temp.pth('Dent on rear door', 'eeeeeeee-1600-4000-8000-000000000012')),
  '42501: new row violates row-level security policy for table "objects"', 'nor can a manager');
select is(pg_temp.upload('cccccccc-1600-4000-8000-000000000001', name),
  '42501: new row violates row-level security policy for table "objects"', 'a file named ' || label || ' is refused')
from (values
  (pg_temp.nid('Dent on rear door')::text || '/eeeeeeee-1600-4000-8000-000000000013.png', 'with .png'),
  (pg_temp.nid('Dent on rear door')::text || '/EEEEEEEE-1600-4000-8000-000000000013.jpg', 'in capitals'),
  (pg_temp.nid('Dent on rear door')::text || '/x/eeeeeeee-1600-4000-8000-000000000013.jpg', 'one folder deeper'),
  (pg_temp.nid('Dent on rear door')::text || '/photo.jpg', 'not a random id'),
  ('TCN161/eeeeeeee-1600-4000-8000-000000000013.jpg', 'in a rego folder'),
  ('dddddddd-1600-4000-8000-0000000000ff/eeeeeeee-1600-4000-8000-000000000013.jpg', 'for a note that doesn''t exist')) v (name, label);
select is(pg_temp.upload('cccccccc-1600-4000-8000-000000000001', pg_temp.pth('Dent on rear door', 'eeeeeeee-1600-4000-8000-000000000014'), 'job-photos'),
  '42501: new row violates row-level security policy for table "objects"', 'a note''s photo can''t go in the job-photos bucket');
select is(pg_temp.upload('cccccccc-1600-4000-8000-000000000008', pg_temp.pth('Dent on rear door', 'eeeeeeee-1600-4000-8000-000000000015')),
  '42501: new row violates row-level security policy for table "objects"', 'a login with no staff row can''t upload');
select is(pg_temp.try_ended('cccccccc-1600-4000-8000-000000000001', format('insert into storage.objects (bucket_id, name) values (%L, %L)',
    'car-note-photos', pg_temp.pth('Dent on rear door', 'eeeeeeee-1600-4000-8000-000000000015'))),
  '42501: new row violates row-level security policy for table "objects"', 'an ended session can''t upload');
select is(pg_temp.try_anon(format('insert into storage.objects (bucket_id, name) values (%L, %L)',
    'car-note-photos', pg_temp.pth('Dent on rear door', 'eeeeeeee-1600-4000-8000-000000000015'))),
  '42501: new row violates row-level security policy for table "objects"', 'a signed-out visitor can''t upload');

-- Listing it on the note.
select is(pg_temp.attach('cccccccc-1600-4000-8000-000000000002', pg_temp.nid('Dent on rear door'), pg_temp.pth('Dent on rear door', 'eeeeeeee-1600-4000-8000-000000000011')),
  'P0001: Only the person who wrote the note can add its photos.', 'someone else can''t list a photo on the note');
select is(pg_temp.attach('cccccccc-1600-4000-8000-000000000001', 'dddddddd-1600-4000-8000-0000000000ff', 'dddddddd-1600-4000-8000-0000000000ff/eeeeeeee-1600-4000-8000-000000000011.jpg'),
  'P0001: Unknown note.', 'an unknown note is refused');
select is(pg_temp.attach('cccccccc-1600-4000-8000-000000000001', pg_temp.nid('Dent on rear door'), pg_temp.pth('Lower case rego', 'eeeeeeee-1600-4000-8000-000000000011')),
  'P0001: That photo is not valid.', 'a path in another note''s folder is refused');
select is(pg_temp.attach('cccccccc-1600-4000-8000-000000000001', pg_temp.nid('Dent on rear door'), pg_temp.nid('Dent on rear door')::text || '/photo.jpg'),
  'P0001: That photo is not valid.', 'a path not shaped <note id>/<random id>.jpg is refused');
select is(pg_temp.attach('cccccccc-1600-4000-8000-000000000001', pg_temp.nid('Dent on rear door'), null),
  'P0001: That photo is not valid.', 'no path is refused');
select is(pg_temp.attach('cccccccc-1600-4000-8000-000000000001', pg_temp.nid('Dent on rear door'), pg_temp.pth('Dent on rear door', 'eeeeeeee-1600-4000-8000-000000000016')),
  'P0001: That photo is not valid.', 'a file that isn''t in the bucket is refused');
insert into storage.objects (bucket_id, name) values ('job-photos', pg_temp.pth('Dent on rear door', 'eeeeeeee-1600-4000-8000-000000000017'));
select is(pg_temp.attach('cccccccc-1600-4000-8000-000000000001', pg_temp.nid('Dent on rear door'), pg_temp.pth('Dent on rear door', 'eeeeeeee-1600-4000-8000-000000000017')),
  'P0001: That photo is not valid.', 'a file in the wrong bucket is refused');
select is(pg_temp.attach('cccccccc-1600-4000-8000-000000000001', pg_temp.nid('Dent on rear door'), pg_temp.pth('Dent on rear door', 'eeeeeeee-1600-4000-8000-000000000011')),
  'ok', 'the author lists the uploaded photo');
select is(pg_temp.attach('cccccccc-1600-4000-8000-000000000001', pg_temp.nid('Dent on rear door'), pg_temp.pth('Dent on rear door', 'eeeeeeee-1600-4000-8000-000000000011')),
  'P0001: That photo is already on the note.', 'the same photo can''t be listed twice');
select is(pg_temp.upload('cccccccc-1600-4000-8000-000000000001', pg_temp.pth('Dent on rear door', 'eeeeeeee-1600-4000-8000-00000000001' || n)), 'ok',
  'the author uploads photo ' || n)
from generate_series(2, 3) n;
select is(pg_temp.attach('cccccccc-1600-4000-8000-000000000001', pg_temp.nid('Dent on rear door'), pg_temp.pth('Dent on rear door', 'eeeeeeee-1600-4000-8000-00000000001' || n)), 'ok',
  'and lists photo ' || n)
from generate_series(2, 3) n;
select is(pg_temp.upload('cccccccc-1600-4000-8000-000000000001', pg_temp.pth('Dent on rear door', 'eeeeeeee-1600-4000-8000-000000000018')),
  '42501: new row violates row-level security policy for table "objects"', 'a fourth file can''t be uploaded once 3 are listed');
insert into storage.objects (bucket_id, name) values ('car-note-photos', pg_temp.pth('Dent on rear door', 'eeeeeeee-1600-4000-8000-000000000018'));
select is(pg_temp.attach('cccccccc-1600-4000-8000-000000000001', pg_temp.nid('Dent on rear door'), pg_temp.pth('Dent on rear door', 'eeeeeeee-1600-4000-8000-000000000018')),
  'P0001: Up to 3 photos a note.', 'a fourth photo can''t be listed');
select is((select count(*)::int from public.car_note_photos where note_id = pg_temp.nid('Dent on rear door')), 3, 'the note has 3 photos');
-- Two uploads at once: add_car_note_photo locks the note's row first, so they take turns and the count can't be beaten.
-- One session can't run two at the same moment, so this checks the lock is there.
select ok((select prosrc ~ 'where id = p_note for update' from pg_proc where oid = 'public.add_car_note_photo(uuid, text)'::regprocedure),
  'add_car_note_photo locks the note before it counts');

-- Unlisted files: up to 6 in a note's folder, so a failed listing doesn't block a retry, but the folder can't grow.
select is(pg_temp.upload('cccccccc-1600-4000-8000-000000000002', pg_temp.pth('Scratch on bonnet', 'eeeeeeee-1600-4000-8000-00000000002' || n)), 'ok',
  'an unlisted file ' || n || ' uploads')
from generate_series(1, 6) n;
select is(pg_temp.upload('cccccccc-1600-4000-8000-000000000002', pg_temp.pth('Scratch on bonnet', 'eeeeeeee-1600-4000-8000-000000000027')),
  '42501: new row violates row-level security policy for table "objects"', 'a seventh file in a folder is refused');
select is(pg_temp.upload(who, pg_temp.pth(body, 'eeeeeeee-1600-4000-8000-000000000041')), 'ok', label || ' uploads a photo for their own note')
from (values ('cccccccc-1600-4000-8000-000000000004'::uuid, 'a general manager', 'Kerbed front wheel'),
             ('cccccccc-1600-4000-8000-000000000005', 'the admin', 'Wing mirror cracked')) v (who, label, body);

-- The window: photos go on within 15 minutes of writing the note.
update public.car_notes set created_at = now() - interval '16 minutes' where body = 'Chip in windscreen';
select is(pg_temp.upload('cccccccc-1600-4000-8000-000000000003', pg_temp.pth('Chip in windscreen', 'eeeeeeee-1600-4000-8000-000000000031')),
  '42501: new row violates row-level security policy for table "objects"', 'a file can''t be uploaded after the window');
insert into storage.objects (bucket_id, name) values ('car-note-photos', pg_temp.pth('Chip in windscreen', 'eeeeeeee-1600-4000-8000-000000000031'));
select is(pg_temp.attach('cccccccc-1600-4000-8000-000000000003', pg_temp.nid('Chip in windscreen'), pg_temp.pth('Chip in windscreen', 'eeeeeeee-1600-4000-8000-000000000031')),
  'P0001: Photos can be added for 15 minutes after the note is written.', 'a photo can''t be listed after the window');
update public.car_notes set created_at = now() - interval '14 minutes' where body = 'Chip in windscreen';
select is(pg_temp.attach('cccccccc-1600-4000-8000-000000000003', pg_temp.nid('Chip in windscreen'), pg_temp.pth('Chip in windscreen', 'eeeeeeee-1600-4000-8000-000000000031')),
  'ok', 'inside the window a manager lists a photo on their own note');

-- No update: a file can't be swapped or renamed.
select is(pg_temp.try_as(who, format('update storage.objects set name = %L where bucket_id = %L and name = %L',
    pg_temp.pth('Dent on rear door', 'eeeeeeee-1600-4000-8000-000000000099'), 'car-note-photos', pg_temp.pth('Dent on rear door', 'eeeeeeee-1600-4000-8000-000000000011'))),
  'ok', label || '''s update runs')
from (values ('cccccccc-1600-4000-8000-000000000001'::uuid, 'the author'), ('cccccccc-1600-4000-8000-000000000005', 'the admin')) v (who, label);
select is(pg_temp.file_count(pg_temp.pth('Dent on rear door', 'eeeeeeee-1600-4000-8000-000000000011')), 1, 'but changes no file');

-- Reading files: live staff, any role.
select is(pg_temp.files_seen(who), (select count(*)::int from storage.objects where bucket_id = 'car-note-photos'), label || ' sees every file')
from (values ('cccccccc-1600-4000-8000-000000000001'::uuid, 'a groomer'), ('cccccccc-1600-4000-8000-000000000002', 'sales'),
             ('cccccccc-1600-4000-8000-000000000003', 'a manager'), ('cccccccc-1600-4000-8000-000000000004', 'a general manager'),
             ('cccccccc-1600-4000-8000-000000000005', 'the admin')) v (who, label);
select is(pg_temp.files_seen('cccccccc-1600-4000-8000-000000000007'), 0, 'a turned-off login sees no files');
select is(pg_temp.files_seen('cccccccc-1600-4000-8000-000000000008'), 0, 'a login with no staff row sees no files');
select is(pg_temp.val_ended('cccccccc-1600-4000-8000-000000000001', $$select count(*) from storage.objects where bucket_id = 'car-note-photos'$$),
  '0', 'an ended session sees no files');

-- 5. Reading notes -----------------------------------------------------------------------------------------------------
update public.car_notes set created_at = now() - interval '3 minutes' where body = 'Dent on rear door';
update public.car_notes set created_at = now() - interval '2 minutes' where body = 'Wing mirror cracked';
update public.car_notes set created_at = now() - interval '1 minute' where body = 'Lower case rego';
select is(pg_temp.notes('cccccccc-1600-4000-8000-000000000002', 'tcn162'), 'Gus: Lower case rego #0',
  'a note is read by its rego, in any case');
select is(pg_temp.val_as('cccccccc-1600-4000-8000-000000000002',
    $$select string_agg(author_name || ': ' || body, ' | ' order by ordinality) from public.car_notes_for('TCN161') with ordinality
      where body in ('Dent on rear door', 'Wing mirror cracked', 'Scratch on bonnet')$$),
  'Sal: Scratch on bonnet | Karlos (KP): Wing mirror cracked | Gus: Dent on rear door',
  'newest first, with the author''s name, and the admin''s with (KP)');
select is(pg_temp.val_as('cccccccc-1600-4000-8000-000000000002',
    $$select array_to_string(photo_paths, ',') from public.car_notes_for('TCN161') where body = 'Dent on rear door'$$),
  (select string_agg(path, ',' order by created_at, path) from public.car_note_photos where note_id = pg_temp.nid('Dent on rear door')),
  'with its listed photo paths in order');
select is(pg_temp.val_as('cccccccc-1600-4000-8000-000000000002',
    $$select array_length(photo_paths, 1) is null and photo_paths = '{}' from public.car_notes_for('TCN161') where body = 'Wing mirror cracked'$$),
  'true', 'a note with no photos has an empty list');
select is(pg_temp.val_as(who, $$select string_agg(mine::text, ',' order by body) from public.car_notes_for('TCN161')
    where body in ('Dent on rear door', 'Scratch on bonnet')$$), want, 'mine is true only for ' || label || '''s own note')
from (values ('cccccccc-1600-4000-8000-000000000001'::uuid, 'true,false', 'the groomer'),
             ('cccccccc-1600-4000-8000-000000000002', 'false,true', 'sales')) v (who, want, label);
select is(pg_temp.val_as(who, $$select count(*) from public.car_notes_for('TCN161')$$),
  (select count(*)::text from public.car_notes where rego = 'TCN161'), label || ' reads every note on the car')
from (values ('cccccccc-1600-4000-8000-000000000001'::uuid, 'a groomer'), ('cccccccc-1600-4000-8000-000000000002', 'sales'),
             ('cccccccc-1600-4000-8000-000000000003', 'a manager'), ('cccccccc-1600-4000-8000-000000000004', 'a general manager'),
             ('cccccccc-1600-4000-8000-000000000005', 'the admin')) v (who, label);
select is(pg_temp.notes('cccccccc-1600-4000-8000-000000000007', 'TCN161'), '', 'a turned-off login reads nothing');
select is(pg_temp.notes('cccccccc-1600-4000-8000-000000000008', 'TCN161'), '', 'a login with no staff row reads nothing');
select is(pg_temp.val_ended('cccccccc-1600-4000-8000-000000000001', $$select count(*) from public.car_notes_for('TCN161')$$),
  '0', 'an ended session reads nothing');
select is(pg_temp.try_anon($$select * from public.car_notes_for('TCN161')$$),
  '42501: permission denied for function car_notes_for', 'a signed-out visitor can''t read notes');
select is(pg_temp.try_as('cccccccc-1600-4000-8000-000000000001', $$select * from public.car_notes$$),
  '42501: permission denied for table car_notes', 'nobody reads the notes table directly');
select is(pg_temp.try_as('cccccccc-1600-4000-8000-000000000001', $$select * from public.car_note_photos$$),
  '42501: permission denied for table car_note_photos', 'nor the photos table');

-- 6. Deleting a note: managers, general managers and the admin -------------------------------------------------------
select is(pg_temp.try_as(who, format('select public.delete_car_note(%L)', pg_temp.nid('Dent on rear door'))),
  '42501: You are not allowed to do that.', label || ' can''t delete a note')
from (values ('cccccccc-1600-4000-8000-000000000001'::uuid, 'the groomer who wrote it'), ('cccccccc-1600-4000-8000-000000000002', 'sales')) v (who, label);
select is(pg_temp.try_as('cccccccc-1600-4000-8000-000000000003', $$select public.delete_car_note('dddddddd-1600-4000-8000-0000000000ff')$$),
  'P0001: Unknown note.', 'an unknown note can''t be deleted');
create temp table deleted_paths on commit drop as
  select (select string_agg(path, ',' order by created_at, path) from public.car_note_photos where note_id = pg_temp.nid('Dent on rear door')) as want;
select is(pg_temp.val_as('cccccccc-1600-4000-8000-000000000003',
    format('select array_to_string(public.delete_car_note(%L), %L)', pg_temp.nid('Dent on rear door'), ',')),
  (select want from deleted_paths), 'a manager deletes a note and gets its photo paths back, for the files');
select is((select count(*)::int from public.car_notes where body = 'Dent on rear door'), 0, 'the note is gone');
select is((select count(*)::int from public.car_note_photos p where p.path like '%' || 'eeeeeeee-1600-4000-8000-00000000001%'), 0,
  'and its photo rows went with it');
select is(pg_temp.try_as(who, format('select public.delete_car_note(%L)', pg_temp.nid(body))), 'ok', label || ' deletes a note')
from (values ('cccccccc-1600-4000-8000-000000000004'::uuid, 'a general manager', 'Kerbed front wheel'),
             ('cccccccc-1600-4000-8000-000000000005', 'the admin', 'Wing mirror cracked')) v (who, label, body);
select is(pg_temp.val_as('cccccccc-1600-4000-8000-000000000003',
    format('select array_length(public.delete_car_note(%L), 1)', pg_temp.nid('Sal still can'))), null, 'a note with no photos gives an empty list');

-- The files: managers, general managers and the admin delete them (the app does, with the paths it got back).
set local storage.allow_delete_query = 'true';
select is(pg_temp.try_as(who, format('delete from storage.objects where bucket_id = %L and name = %L', 'car-note-photos',
    pg_temp.pth('Scratch on bonnet', 'eeeeeeee-1600-4000-8000-000000000021'))), 'ok', label || '''s file delete runs')
from (values ('cccccccc-1600-4000-8000-000000000001'::uuid, 'a groomer'), ('cccccccc-1600-4000-8000-000000000002', 'the author (sales)')) v (who, label);
select is(pg_temp.file_count(pg_temp.pth('Scratch on bonnet', 'eeeeeeee-1600-4000-8000-000000000021')), 1, 'but a groomer or sales can''t delete a file');
select is(pg_temp.try_as(who, format('delete from storage.objects where bucket_id = %L and name = %L', 'car-note-photos',
    pg_temp.pth('Scratch on bonnet', 'eeeeeeee-1600-4000-8000-00000000002' || n))), 'ok', label || ' deletes a file')
from (values ('cccccccc-1600-4000-8000-000000000003'::uuid, 'a manager', 1), ('cccccccc-1600-4000-8000-000000000004', 'a general manager', 2),
             ('cccccccc-1600-4000-8000-000000000005', 'the admin', 3)) v (who, label, n);
select is((select count(*)::int from storage.objects where bucket_id = 'car-note-photos' and name like pg_temp.nid('Scratch on bonnet')::text || '/%'
           and name ~ '2[123]\.jpg$'), 0, 'and the files are gone');
select is(pg_temp.try_ended('cccccccc-1600-4000-8000-000000000003', format('delete from storage.objects where bucket_id = %L and name = %L', 'car-note-photos',
    pg_temp.pth('Scratch on bonnet', 'eeeeeeee-1600-4000-8000-000000000024'))), 'ok', 'an ended manager session''s delete runs');
select is(pg_temp.file_count(pg_temp.pth('Scratch on bonnet', 'eeeeeeee-1600-4000-8000-000000000024')), 1, 'but deletes nothing');
reset storage.allow_delete_query;

-- 7. Notes stay with the car's history after it leaves the yard; a new one needs the car back -------------------------
select is(pg_temp.try_as('cccccccc-1600-4000-8000-000000000001', $$select public.remove_car('TCN162', 'Sold')$$), 'ok', 'the car is removed');
select is(pg_temp.notes('cccccccc-1600-4000-8000-000000000002', 'TCN162'), 'Gus: Lower case rego #0', 'its notes are still read by rego');
select is(pg_temp.add('cccccccc-1600-4000-8000-000000000001', 'TCN162', 'After it left'), 'P0001: Unknown car: TCN162',
  'a removed car takes no new note');
select is(pg_temp.try_as('cccccccc-1600-4000-8000-000000000001', $$select public.save_car('TCN162', 'Toyota', 'Red', null, null, true)$$),
  'ok', 'the car comes back');
select is(pg_temp.add('cccccccc-1600-4000-8000-000000000001', 'TCN162', 'Back again'), 'ok', 'and takes new notes');
select is(pg_temp.notes('cccccccc-1600-4000-8000-000000000002', 'TCN162'), 'Gus: Back again #0 | Gus: Lower case rego #0',
  'with its old note still there');

-- 8. RJ's demo reset leaves notes and photos alone (they may be real while demo mode is on) -------------------------------
create temp table before_reset on commit drop as
  select (select md5(string_agg(n::text, ',' order by n.id)) from public.car_notes n) as n,
         (select md5(string_agg(p::text, ',' order by p.id)) from public.car_note_photos p) as p,
         (select count(*) from storage.objects where bucket_id = 'car-note-photos') as f;
-- The sample data needs its nine staff logins, as in feedback.test.sql.
insert into auth.users (id, email, created_at)
select ('eeeeeeee-1600-4000-8000-00000000000' || i)::uuid, 'nsample' || i || '@groomersbay.test', now() from generate_series(1, 9) i;
insert into public.staff (id, login, name, role, rank)
select ('eeeeeeee-1600-4000-8000-00000000000' || i)::uuid, 'nsample' || i, n, r::public.staff_role, private.rank_for(r::public.staff_role)
from (values (1, 'RJ', 'gm'), (2, 'Tracy', 'manager'), (3, 'Rosie', 'sales'), (4, 'Martin', 'sales'), (5, 'Kiz', 'sales'),
             (6, 'Jean', 'sales'), (7, 'Tama', 'sales'), (8, 'Eyad', 'groomer'), (9, 'Charlie', 'groomer')) s (i, n, r);
update private.settings set demo_mode = true;
select is(pg_temp.try_as('eeeeeeee-1600-4000-8000-000000000001', $$select public.reset_demo()$$), 'ok', 'RJ''s demo reset runs');
select is((select row(
    (select md5(string_agg(n::text, ',' order by n.id)) from public.car_notes n),
    (select md5(string_agg(p::text, ',' order by p.id)) from public.car_note_photos p),
    (select count(*) from storage.objects where bucket_id = 'car-note-photos'))::text),
  (select row(n, p, f)::text from before_reset), 'and notes, photo rows and files are exactly as they were');

-- 9. Rights --------------------------------------------------------------------------------------------------------------
select is(has_function_privilege(r, f, 'execute'), r = 'authenticated', r || (case when r = 'authenticated' then ' can' else ' can''t' end) || ' execute ' || f)
from (values ('public'), ('anon'), ('authenticated')) w (r),
     (values ('public.car_notes_enabled()'), ('public.add_car_note(text, text)'), ('public.add_car_note_photo(uuid, text)'),
             ('public.delete_car_note(uuid)'), ('public.car_notes_for(text)')) v (f);
-- The upload policy runs as the caller, so it needs this one; it is in the private schema, which the API doesn't serve.
select is(has_function_privilege(r, 'private.car_note_upload_ok(text)', 'execute'), r = 'authenticated',
  r || (case when r = 'authenticated' then ' can' else ' can''t' end) || ' execute private.car_note_upload_ok')
from (values ('public'), ('anon'), ('authenticated')) w (r);
select ok(not has_function_privilege(r, 'private.check_car_notes_on()', 'execute'), r || ' can''t execute private.check_car_notes_on')
from (values ('public'), ('anon'), ('authenticated')) w (r);
select ok(not has_any_column_privilege(r, t, p), r || ' has no ' || p || ' on ' || t)
from (values ('anon'), ('authenticated'), ('public')) w (r),
     (values ('public.car_notes'), ('public.car_note_photos')) v (t),
     (values ('select'), ('insert'), ('update'), ('references')) p (p);
select ok(not has_table_privilege(r, t, p), r || ' has no ' || p || ' on ' || t)
from (values ('anon'), ('authenticated'), ('public')) w (r),
     (values ('public.car_notes'), ('public.car_note_photos')) v (t),
     (values ('delete'), ('truncate'), ('trigger')) p (p);
select ok(has_table_privilege('service_role', t, 'select'), 'the service role can read ' || t || ' (for a later clean-up job)')
from (values ('public.car_notes'), ('public.car_note_photos')) v (t);
select ok(not has_table_privilege('service_role', t, p), 'the service role has no ' || p || ' on ' || t)
from (values ('public.car_notes'), ('public.car_note_photos')) v (t),
     (values ('insert'), ('update'), ('delete'), ('truncate'), ('references'), ('trigger')) p (p);
select is((select count(*)::int from pg_policies where schemaname = 'storage' and tablename = 'objects'
           and (qual like '%car-note-photos%' or with_check like '%car-note-photos%') and cmd = 'UPDATE'), 0, 'no update policy on car-note files');
select is((select string_agg(distinct array_to_string(roles, ','), ';') from pg_policies where schemaname = 'storage' and tablename = 'objects'
           and (qual like '%car-note-photos%' or with_check like '%car-note-photos%')), 'authenticated',
  'every car-note file policy is for signed-in callers only');

-- 10. Switched off again: hidden and refused once more -------------------------------------------------------------------
update private.settings set car_notes = false;
select is(pg_temp.notes('cccccccc-1600-4000-8000-000000000005', 'TCN162'), '', 'off again: notes are hidden');
select is(pg_temp.files_seen('cccccccc-1600-4000-8000-000000000005'), 0, 'off again: files are hidden');
select is(pg_temp.add('cccccccc-1600-4000-8000-000000000001', 'TCN162', 'Off again'), 'P0001: Car notes aren''t switched on yet.',
  'off again: no new note');
select is(pg_temp.try_as('cccccccc-1600-4000-8000-000000000005', format('select public.delete_car_note(%L)', pg_temp.nid('Back again'))),
  'P0001: Car notes aren''t switched on yet.', 'off again: no delete');
select is((select count(*)::int from public.car_notes where body = 'Back again'), 1, 'and the note is kept');

-- 11. The stored function bodies are pure ASCII ----------------------------------------------------------------------------
select ok((select prosrc !~ '[^\x01-\x7f]' from pg_proc where oid = f::regprocedure), f || ' is pure ASCII')
from (values ('public.car_notes_enabled()'), ('public.add_car_note(text, text)'), ('public.add_car_note_photo(uuid, text)'),
             ('public.delete_car_note(uuid)'), ('public.car_notes_for(text)'), ('private.car_note_upload_ok(text)'),
             ('private.check_car_notes_on()')) v (f);

select * from finish();
rollback;
