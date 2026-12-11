-- Phase 16: damage notes with photos on cars (always on since 20261212000000_remove_switches.sql). pgTAP, run against the local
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

-- Uploads a file into the bucket as p_who, through the storage policy, with p_who as its owner (as the Storage service
-- writes it). The file guard trigger (next migration) fires first, so some refusals come in its words.
create function pg_temp.upload(p_who uuid, p_name text, p_bucket text default 'car-note-photos') returns text language sql as $$
  select pg_temp.try_as(p_who, format('insert into storage.objects (bucket_id, name, owner, owner_id) values (%L, %L, %L, %L)',
    p_bucket, p_name, p_who, p_who));
$$;

-- Puts a file in the car-note bucket by SQL (this role skips row-level security, but not the file guard), owned by p_owner.
create function pg_temp.put(p_owner uuid, p_name text) returns void language sql as $$
  insert into storage.objects (bucket_id, name, owner, owner_id) values ('car-note-photos', p_name, p_owner, p_owner::text);
$$;

-- The upload policy's own answer for p_who and this name: 'true' or 'false'.
create function pg_temp.policy_ok(p_who uuid, p_name text) returns text language sql as $$
  select pg_temp.val_as(p_who, format('select private.car_note_upload_ok(%L)::text', p_name));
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
select columns_are('public', 'car_note_photos', array['id', 'note_id', 'path', 'created_at', 'added_by'], 'car_note_photos has its five columns');
select is((select confdeltype::text from pg_constraint where conrelid = 'public.car_note_photos'::regclass and contype = 'f'
           and confrelid = 'public.car_notes'::regclass), 'c', 'a note''s photo rows go with the note');
select col_not_null('public', 'car_note_photos', 'added_by', 'every photo row says who added it (20261213000000)');
select has_index('public', 'car_note_photos', 'car_note_photos_added_by', array['added_by'], 'added_by is indexed (for the staff foreign key)');
select is((select confdeltype::text from pg_constraint where conrelid = 'public.car_note_photos'::regclass and contype = 'f'
           and confrelid = 'public.staff'::regclass), 'a', 'added_by is a staff row, and a staff row with photos is never deleted');
select is((select count(*)::int from pg_constraint where conrelid = 'public.car_notes'::regclass and contype = 'f'
           and confrelid = 'public.cars'::regclass), 0, 'a note is not tied to the cars row, so it stays when the car leaves');
select ok((select relrowsecurity from pg_class where oid = 'public.car_notes'::regclass)
      and (select relrowsecurity from pg_class where oid = 'public.car_note_photos'::regclass), 'row-level security is on for both');
select is((select count(*)::int from pg_policies where schemaname = 'public' and tablename in ('car_notes', 'car_note_photos')), 0,
  'with no policies: the tables are read only through car_notes_for');
select is((select count(*)::int from pg_publication_tables where pubname = 'supabase_realtime'
           and tablename in ('car_notes', 'car_note_photos')), 0, 'neither table is in the Realtime publication');
select is((select row(public, file_size_limit, allowed_mime_types)::text from storage.buckets where id = 'car-note-photos'),
  row(false, 2097152::bigint, array['image/jpeg'])::text, 'the bucket is private, JPEG only, 2 MB at most');
select is((select pg_get_constraintdef(oid) from pg_constraint where conname = 'car_note_photos_own_folder'),
  'CHECK (("left"(path, 37) = ((note_id)::text || ''/''::text)))', 'a photo row''s path is in its own note''s folder');
select ok(exists (select 1 from pg_trigger where tgrelid = 'storage.objects'::regclass and tgname = 'car_note_file_guard'),
  'the file guard trigger is in place (20261207000100)');
select hasnt_table('private', 'settings', 'there is no switch: private.settings is gone (20261212000000)');
select ok((select prosrc !~ 'settings' from pg_proc where oid = f::regprocedure), f || ' reads no switch')
from (values ('private.car_notes_on()'), ('private.check_car_notes_on()'), ('private.car_note_file_guard()')) v (f);
select is(pg_get_function_result('public.car_notes_for(text)'::regprocedure),
  'TABLE(id uuid, body text, author_name text, created_at timestamp with time zone, mine boolean, photo_paths text[], photo_added_by text[])',
  'car_notes_for gives the note columns, with who added each photo');
select is(pg_get_function_result('public.add_car_note(text, text)'::regprocedure), 'uuid', 'add_car_note returns the new id');
select is(pg_get_function_result('public.add_car_note_photo(uuid, text)'::regprocedure), 'void', 'add_car_note_photo returns nothing');
select is(pg_get_function_result('public.delete_car_note(uuid)'::regprocedure), 'text[]', 'delete_car_note returns the photo paths');

-- 2. No switch: car notes are on for everyone signed in (20261212000000) ------------------------------------------------
select is(pg_temp.val_as(who, 'select public.car_notes_enabled()::text'), 'true', 'car_notes_enabled is true for ' || label)
from (values ('cccccccc-1600-4000-8000-000000000001'::uuid, 'a groomer'), ('cccccccc-1600-4000-8000-000000000002', 'sales'),
             ('cccccccc-1600-4000-8000-000000000003', 'a manager'), ('cccccccc-1600-4000-8000-000000000004', 'a general manager'),
             ('cccccccc-1600-4000-8000-000000000005', 'the admin')) v (who, label);
select is(pg_temp.val_as('cccccccc-1600-4000-8000-000000000008', 'select coalesce(public.car_notes_enabled()::text, ''null'')'), 'null',
  'and null for a login with no staff row');

-- 3. Everyone signed in adds a note -----------------------------------------------------------------------------------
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

-- 4. Photos: anyone who may write notes, on any note, at any time, up to 3 a note (20261213000000) --------------------
-- Uploading the file (storage policy, behind the file guard). Gus wrote "Dent on rear door"; Sal (sales), Mae (a manager)
-- and Gee (a general manager) didn't.
select is(pg_temp.policy_ok(who, pg_temp.pth('Dent on rear door', 'eeeeeeee-1600-4000-8000-0000000000' || f)), 'true',
  'the upload policy says yes to ' || label)
from (values ('cccccccc-1600-4000-8000-000000000001'::uuid, 'the author (a groomer)', '11'), ('cccccccc-1600-4000-8000-000000000002', 'sales', '12'),
             ('cccccccc-1600-4000-8000-000000000003', 'a manager', '13'), ('cccccccc-1600-4000-8000-000000000004', 'a general manager', '18'),
             ('cccccccc-1600-4000-8000-000000000005', 'the admin', '19')) v (who, label, f);
select is(pg_temp.upload(who, pg_temp.pth('Dent on rear door', 'eeeeeeee-1600-4000-8000-0000000000' || f)), 'ok', label || ' uploads a photo for the note')
from (values ('cccccccc-1600-4000-8000-000000000001'::uuid, 'the author (a groomer)', '11'), ('cccccccc-1600-4000-8000-000000000002', 'sales', '12'),
             ('cccccccc-1600-4000-8000-000000000003', 'a manager', '13'), ('cccccccc-1600-4000-8000-000000000004', 'a general manager', '18')) v (who, label, f);
select is(pg_temp.upload('cccccccc-1600-4000-8000-000000000008', pg_temp.pth('Dent on rear door', 'eeeeeeee-1600-4000-8000-000000000014')),
  '42501: That photo is not valid.', 'a login with no staff row can''t upload');
select is(pg_temp.policy_ok('cccccccc-1600-4000-8000-000000000008', pg_temp.pth('Dent on rear door', 'eeeeeeee-1600-4000-8000-000000000014')),
  'false', 'and the upload policy says no to them');
select is(pg_temp.upload('cccccccc-1600-4000-8000-000000000007', pg_temp.pth('Dent on rear door', 'eeeeeeee-1600-4000-8000-000000000014')),
  '42501: This login is turned off. Ask Tracy or RJ.', 'a turned-off login can''t upload to someone else''s note');
select is(pg_temp.policy_ok('cccccccc-1600-4000-8000-000000000007', pg_temp.pth('Dent on rear door', 'eeeeeeee-1600-4000-8000-000000000014')),
  'false', 'and the upload policy says no to them');
select is(pg_temp.upload('cccccccc-1600-4000-8000-000000000001', name), '42501: That photo is not valid.', 'a file named ' || label || ' is refused')
from (values
  (pg_temp.nid('Dent on rear door')::text || '/eeeeeeee-1600-4000-8000-000000000013.png', 'with .png'),
  (pg_temp.nid('Dent on rear door')::text || '/EEEEEEEE-1600-4000-8000-000000000013.jpg', 'in capitals'),
  (upper(pg_temp.nid('Dent on rear door')::text) || '/eeeeeeee-1600-4000-8000-000000000013.jpg', 'with a capital folder'),
  (pg_temp.nid('Dent on rear door')::text || '/x/eeeeeeee-1600-4000-8000-000000000013.jpg', 'one folder deeper'),
  (pg_temp.nid('Dent on rear door')::text || '/eeeeeeee-1600-4000-8000-000000000013.jpg/x', 'with an extra segment'),
  (pg_temp.nid('Dent on rear door')::text || '/eeeeeeee-1600-4000-8000-000000000013.jpg.', 'with a trailing dot'),
  (pg_temp.nid('Dent on rear door')::text || '/../eeeeeeee-1600-4000-8000-000000000013.jpg', 'with ..'),
  (pg_temp.nid('Dent on rear door')::text || '%2Feeeeeeee-1600-4000-8000-000000000013.jpg', 'with %2F for the slash'),
  (pg_temp.nid('Dent on rear door')::text || '/photo.jpg', 'not a random id'),
  ('TCN161/eeeeeeee-1600-4000-8000-000000000013.jpg', 'in a rego folder')) v (name, label);
select is(pg_temp.policy_ok('cccccccc-1600-4000-8000-000000000001', name), 'false', 'the upload policy says no to a name ' || label)
from (values
  (pg_temp.nid('Dent on rear door')::text || '/eeeeeeee-1600-4000-8000-000000000013.jpg.', 'with a trailing dot'),
  (pg_temp.nid('Dent on rear door')::text || '/../eeeeeeee-1600-4000-8000-000000000013.jpg', 'with ..'),
  (pg_temp.nid('Dent on rear door')::text || '/eeeeeeee-1600-4000-8000-000000000013.jpg/x', 'with an extra segment'),
  (pg_temp.nid('Dent on rear door')::text || '/EEEEEEEE-1600-4000-8000-000000000013.jpg', 'in capitals'),
  (pg_temp.nid('Dent on rear door')::text || '%2Feeeeeeee-1600-4000-8000-000000000013.jpg', 'with %2F for the slash'),
  (null, 'that is missing')) v (name, label);
select is(pg_temp.upload('cccccccc-1600-4000-8000-000000000001', 'dddddddd-1600-4000-8000-0000000000ff/eeeeeeee-1600-4000-8000-000000000013.jpg'),
  '42501: That photo is not valid.', 'a file for a note that doesn''t exist is refused');
select is(pg_temp.upload('cccccccc-1600-4000-8000-000000000001', pg_temp.pth('Dent on rear door', 'eeeeeeee-1600-4000-8000-000000000014'), 'job-photos'),
  '42501: new row violates row-level security policy for table "objects"', 'a note''s photo can''t go in the job-photos bucket');
select is(pg_temp.try_ended('cccccccc-1600-4000-8000-000000000001', format('insert into storage.objects (bucket_id, name, owner, owner_id) values (%L, %L, %L, %L)',
    'car-note-photos', pg_temp.pth('Dent on rear door', 'eeeeeeee-1600-4000-8000-000000000015'), 'cccccccc-1600-4000-8000-000000000001',
    'cccccccc-1600-4000-8000-000000000001')),
  '42501: new row violates row-level security policy for table "objects"', 'an ended session can''t upload (the policy stops it)');
select is(pg_temp.try_anon(format('insert into storage.objects (bucket_id, name) values (%L, %L)',
    'car-note-photos', pg_temp.pth('Dent on rear door', 'eeeeeeee-1600-4000-8000-000000000015'))),
  '42501: That photo is not valid.', 'a signed-out visitor can''t upload');

-- Listing it on the note: each person lists only a file they uploaded.
select is(pg_temp.attach('cccccccc-1600-4000-8000-000000000002', pg_temp.nid('Dent on rear door'), pg_temp.pth('Dent on rear door', 'eeeeeeee-1600-4000-8000-000000000011')),
  'P0001: That photo is not valid.', 'nobody lists a file someone else uploaded');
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
select throws_ok(format('insert into public.car_note_photos (note_id, path, added_by) values (%L, %L, %L)', pg_temp.nid('Lower case rego'),
    pg_temp.pth('Dent on rear door', 'eeeeeeee-1600-4000-8000-000000000019'), 'cccccccc-1600-4000-8000-000000000001'),
  '23514', null, 'a photo row can''t point outside its own note''s folder');
select is(pg_temp.attach(who, pg_temp.nid('Dent on rear door'), pg_temp.pth('Dent on rear door', 'eeeeeeee-1600-4000-8000-0000000000' || f)), 'ok',
  label || ' lists their photo on someone else''s note')
from (values ('cccccccc-1600-4000-8000-000000000002'::uuid, 'sales', '12'), ('cccccccc-1600-4000-8000-000000000003', 'a manager', '13')) v (who, label, f);
select is((select string_agg(s.name, ',' order by p.path) from public.car_note_photos p join public.staff s on s.id = p.added_by
           where p.note_id = pg_temp.nid('Dent on rear door')), 'Gus,Sal,Mae', 'each photo row records who added it');
-- The general manager's file went up while the note had room; by the time they list it, it is full.
select is(pg_temp.attach('cccccccc-1600-4000-8000-000000000004', pg_temp.nid('Dent on rear door'), pg_temp.pth('Dent on rear door', 'eeeeeeee-1600-4000-8000-000000000018')),
  'P0001: Up to 3 photos a note.', 'a fourth photo can''t be listed, whoever lists it');
select is(pg_temp.upload(who, pg_temp.pth('Dent on rear door', 'eeeeeeee-1600-4000-8000-00000000001' || f)),
  '42501: Up to 3 photos a note.', 'a fourth file can''t be uploaded once 3 are listed, by ' || label)
from (values ('cccccccc-1600-4000-8000-000000000001'::uuid, 'the author', '5'), ('cccccccc-1600-4000-8000-000000000005', 'the admin', '9')) v (who, label, f);
select is(pg_temp.policy_ok('cccccccc-1600-4000-8000-000000000005', pg_temp.pth('Dent on rear door', 'eeeeeeee-1600-4000-8000-000000000019')),
  'false', 'and the upload policy says no');
select is((select count(*)::int from public.car_note_photos where note_id = pg_temp.nid('Dent on rear door')), 3, 'the note has 3 photos');
-- Two uploads at once: add_car_note_photo locks the note's row first, so they take turns and the count can't be beaten.
-- One session can't run two at the same moment, so this checks the lock is there.
select ok((select prosrc ~ 'where id = p_note for update' from pg_proc where oid = 'public.add_car_note_photo(uuid, text)'::regprocedure),
  'add_car_note_photo locks the note before it counts');

-- Unlisted files: each person may leave up to 2 in a note's folder (an upload whose listing failed, and a retry), so a
-- failed listing doesn't block a retry, nobody's leftovers block anyone else, and the folder can't grow.
select is(pg_temp.upload('cccccccc-1600-4000-8000-000000000002', pg_temp.pth('Scratch on bonnet', 'eeeeeeee-1600-4000-8000-00000000002' || n)), 'ok',
  'an unlisted file ' || n || ' uploads')
from generate_series(1, 2) n;
select is(pg_temp.policy_ok('cccccccc-1600-4000-8000-000000000002', pg_temp.pth('Scratch on bonnet', 'eeeeeeee-1600-4000-8000-000000000025')),
  'false', 'the upload policy says no to a third unlisted file of theirs in a folder');
select is(pg_temp.upload('cccccccc-1600-4000-8000-000000000002', pg_temp.pth('Scratch on bonnet', 'eeeeeeee-1600-4000-8000-000000000025')),
  '42501: Two of your photos for this note didn''t finish today. Try again tomorrow or ask a manager.', 'and that file is refused, in its own words');
select is(pg_temp.upload(who, pg_temp.pth('Scratch on bonnet', 'eeeeeeee-1600-4000-8000-00000000002' || n)), 'ok',
  label || ' still uploads to the same folder')
from (values ('cccccccc-1600-4000-8000-000000000003'::uuid, 'a manager', 3), ('cccccccc-1600-4000-8000-000000000004', 'a general manager', 4)) v (who, label, n);
select is(pg_temp.upload('cccccccc-1600-4000-8000-000000000005', pg_temp.pth('Wing mirror cracked', 'eeeeeeee-1600-4000-8000-000000000041')), 'ok',
  'the admin uploads a photo for their own note');

-- A turned-off login: no upload and no listing, on their own note or anyone else's.
select pg_temp.put('cccccccc-1600-4000-8000-000000000006', pg_temp.pth('Sue next day', 'eeeeeeee-1600-4000-8000-000000000051'));
update public.staff set active = false where id = 'cccccccc-1600-4000-8000-000000000006';
select is(pg_temp.upload('cccccccc-1600-4000-8000-000000000006', pg_temp.pth(body, 'eeeeeeee-1600-4000-8000-000000000052')),
  '42501: This login is turned off. Ask Tracy or RJ.', 'a turned-off login can''t upload to ' || label)
from (values ('Sue next day', 'their own note'), ('Chip in windscreen', 'someone else''s')) v (body, label);
select is(pg_temp.policy_ok('cccccccc-1600-4000-8000-000000000006', pg_temp.pth('Sue next day', 'eeeeeeee-1600-4000-8000-000000000052')),
  'false', 'and the upload policy says no to them');
select is(pg_temp.attach('cccccccc-1600-4000-8000-000000000006', pg_temp.nid('Sue next day'), pg_temp.pth('Sue next day', 'eeeeeeee-1600-4000-8000-000000000051')),
  '42501: This login is turned off. Ask Tracy or RJ.', 'a turned-off login can''t list a photo');
update public.staff set active = true where id = 'cccccccc-1600-4000-8000-000000000006';

-- No window: a note of any age takes photos, from the author and from anyone else.
update public.car_notes set created_at = now() - interval '30 days' where body = 'Chip in windscreen';
select is(pg_temp.policy_ok(who, pg_temp.pth('Chip in windscreen', 'eeeeeeee-1600-4000-8000-0000000000' || f)), 'true',
  'on a 30-day-old note the upload policy says yes to ' || label)
from (values ('cccccccc-1600-4000-8000-000000000003'::uuid, 'the author (a manager)', '31'), ('cccccccc-1600-4000-8000-000000000001', 'a groomer', '32'),
             ('cccccccc-1600-4000-8000-000000000005', 'the admin', '33')) v (who, label, f);
select is(pg_temp.upload(who, pg_temp.pth('Chip in windscreen', 'eeeeeeee-1600-4000-8000-0000000000' || f)), 'ok', label || ' uploads a photo')
from (values ('cccccccc-1600-4000-8000-000000000003'::uuid, 'the author (a manager)', '31'), ('cccccccc-1600-4000-8000-000000000001', 'a groomer', '32'),
             ('cccccccc-1600-4000-8000-000000000005', 'the admin', '33')) v (who, label, f);
select is(pg_temp.try_ended('cccccccc-1600-4000-8000-000000000003', format('select public.add_car_note_photo(%L, %L)',
    pg_temp.nid('Chip in windscreen'), pg_temp.pth('Chip in windscreen', 'eeeeeeee-1600-4000-8000-000000000031'))),
  '42501: You are not signed in as a staff member.', 'an ended session can''t list its own uploaded photo');
select is(pg_temp.attach(who, pg_temp.nid('Chip in windscreen'), pg_temp.pth('Chip in windscreen', 'eeeeeeee-1600-4000-8000-0000000000' || f)), 'ok',
  label || ' lists it')
from (values ('cccccccc-1600-4000-8000-000000000003'::uuid, 'the author (a manager)', '31'), ('cccccccc-1600-4000-8000-000000000001', 'a groomer', '32'),
             ('cccccccc-1600-4000-8000-000000000005', 'the admin', '33')) v (who, label, f);
select ok((select prosrc !~ 'minutes' and prosrc !~ 'created_by' from pg_proc where oid = f::regprocedure), f || ' has no window and no author check')
from (values ('public.add_car_note_photo(uuid, text)'), ('private.car_note_upload_ok(text)'), ('private.car_note_file_guard()')) v (f);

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
  'Sal: Scratch on bonnet | Office: Wing mirror cracked | Gus: Dent on rear door',
  'newest first, with the author''s name, and the admin as Office (Phase 26)');
select is(pg_temp.val_as('cccccccc-1600-4000-8000-000000000002',
    $$select array_to_string(photo_paths, ',') from public.car_notes_for('TCN161') where body = 'Dent on rear door'$$),
  (select string_agg(path, ',' order by created_at, path) from public.car_note_photos where note_id = pg_temp.nid('Dent on rear door')),
  'with its listed photo paths in order');
select is(pg_temp.val_as('cccccccc-1600-4000-8000-000000000001',
    format($$select array_to_string(photo_added_by, ',') from public.car_notes_for('TCN161') where body = %L$$, body)), want,
  'with who added each photo, in the same order, on ' || body)
from (values ('Dent on rear door', 'Gus,Sal,Mae'), ('Chip in windscreen', 'Mae,Gus,Office'), ('Wing mirror cracked', '')) v (body, want);
select is(pg_temp.val_as('cccccccc-1600-4000-8000-000000000001',
    $$select bool_and(cardinality(photo_added_by) = cardinality(photo_paths)) from public.car_notes_for('TCN161')$$), 'true',
  'every note has one name for each photo');
-- Photos listed at the same moment (one transaction, so created_at ties) come back in path order, not listing order.
select is(pg_temp.upload('cccccccc-1600-4000-8000-000000000004', pg_temp.pth('Kerbed front wheel', 'eeeeeeee-1600-4000-8000-00000000004' || n)), 'ok',
  'the general manager uploads photo 4' || n)
from (values (3), (2)) v (n);
select is(pg_temp.attach('cccccccc-1600-4000-8000-000000000004', pg_temp.nid('Kerbed front wheel'), pg_temp.pth('Kerbed front wheel', 'eeeeeeee-1600-4000-8000-00000000004' || n)), 'ok',
  'and lists photo 4' || n || ' (43 first)')
from (values (3), (2)) v (n);
select is((select count(distinct created_at)::int from public.car_note_photos where note_id = pg_temp.nid('Kerbed front wheel')), 1,
  'setup: the two photo rows have the same time');
select is(pg_temp.val_as('cccccccc-1600-4000-8000-000000000002',
    $$select array_to_string(photo_paths, ',') from public.car_notes_for('TCN161') where body = 'Kerbed front wheel'$$),
  pg_temp.pth('Kerbed front wheel', 'eeeeeeee-1600-4000-8000-000000000042') || ',' || pg_temp.pth('Kerbed front wheel', 'eeeeeeee-1600-4000-8000-000000000043'),
  'photos with the same time come back in path order');
select is(pg_temp.val_as('cccccccc-1600-4000-8000-000000000002',
    $$select author_name from public.car_notes_for('TCN161') where body = 'Wing mirror cracked'$$),
  'Office', 'the admin is Office to sales (Phase 26)');
-- Phase 26: what the admin wrote or added is named only to the admin; every other caller, the general manager too, sees Office.
select is(pg_temp.val_as(who, $$select author_name || ' / ' || array_to_string(photo_added_by, ',') from public.car_notes_for('TCN161')
    where body = 'Chip in windscreen'$$), want, 'the admin as ' || label || ' sees it')
from (values ('cccccccc-1600-4000-8000-000000000001'::uuid, 'Mae / Mae,Gus,Office', 'a groomer'),
             ('cccccccc-1600-4000-8000-000000000003', 'Mae / Mae,Gus,Office', 'a manager'),
             ('cccccccc-1600-4000-8000-000000000004', 'Mae / Mae,Gus,Office', 'a general manager'),
             ('cccccccc-1600-4000-8000-000000000005', 'Mae / Mae,Gus,Karlos (KP)', 'the admin')) v (who, want, label);
select is(pg_temp.val_as(who, $$select author_name from public.car_notes_for('TCN161') where body = 'Wing mirror cracked'$$), want,
  'the admin''s own note is ' || want || ' to ' || label)
from (values ('cccccccc-1600-4000-8000-000000000004'::uuid, 'Office', 'a general manager'),
             ('cccccccc-1600-4000-8000-000000000005', 'Karlos (KP)', 'the admin')) v (who, want, label);
select is(pg_temp.val_as('cccccccc-1600-4000-8000-000000000002', $$select count(*) from public.car_notes_for(null)$$), '0',
  'car_notes_for(null) gives nothing');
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
update public.staff set active = false where id = 'cccccccc-1600-4000-8000-000000000003';
select is(pg_temp.try_as('cccccccc-1600-4000-8000-000000000003', format('select public.delete_car_note(%L)', pg_temp.nid('Dent on rear door'))),
  '42501: This login is turned off. Ask Tracy or RJ.', 'a turned-off manager can''t delete a note');
update public.staff set active = true where id = 'cccccccc-1600-4000-8000-000000000003';
select is(pg_temp.try_ended('cccccccc-1600-4000-8000-000000000003', format('select public.delete_car_note(%L)', pg_temp.nid('Dent on rear door'))),
  '42501: You are not signed in as a staff member.', 'an ended manager session can''t delete a note');
select ok((select prosrc ~ 'for update' and prosrc ~ 'pg_advisory_xact_lock\(hashtextextended\(''car_note_files:'''
           from pg_proc where oid = 'public.delete_car_note(uuid)'::regprocedure),
  'delete_car_note locks the note, then takes the file guard''s lock for its folder');
create temp table deleted_paths on commit drop as
  select (select string_agg(name, ',' order by created_at, name) from storage.objects
          where bucket_id = 'car-note-photos' and name like pg_temp.nid('Dent on rear door')::text || '/%') as want;
select is((select count(*)::int from storage.objects o where o.bucket_id = 'car-note-photos' and o.name like pg_temp.nid('Dent on rear door')::text || '/%'
           and not exists (select 1 from public.car_note_photos p where p.path = o.name)), 1,
  'setup: the note''s folder holds one file that isn''t listed');
select is(pg_temp.val_as('cccccccc-1600-4000-8000-000000000003',
    format('select array_to_string(public.delete_car_note(%L), %L)', pg_temp.nid('Dent on rear door'), ',')),
  (select want from deleted_paths), 'a manager deletes a note and gets every file in its folder back, listed or not');
select is(cardinality(string_to_array((select want from deleted_paths), ',')), 4, 'that is the 3 photos and the leftover');
select is((select count(*)::int from public.car_notes where body = 'Dent on rear door'), 0, 'the note is gone');
select is((select count(*)::int from public.car_note_photos p where p.path like '%' || 'eeeeeeee-1600-4000-8000-00000000001%'), 0,
  'and its photo rows went with it');
select is(pg_temp.upload('cccccccc-1600-4000-8000-000000000001', split_part((select want from deleted_paths), '/', 1) || '/eeeeeeee-1600-4000-8000-000000000019.jpg'),
  '42501: That photo is not valid.', 'nothing more can be uploaded into a deleted note''s folder');
select is(pg_temp.policy_ok('cccccccc-1600-4000-8000-000000000001', split_part((select want from deleted_paths), '/', 1) || '/eeeeeeee-1600-4000-8000-000000000019.jpg'),
  'false', 'and the upload policy says no');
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
-- Since 20261219000000_one_notes.sql the removal's note ("Sold") is one of the car's Notes. It is made at this
-- transaction's now(), like "Back again" below; car_notes_for lists newest first and breaks a tie by the random id, so
-- it is set 30 seconds back (still after "Lower case rego", at now() less a minute) to keep the order fixed.
update public.car_notes set created_at = now() - interval '30 seconds' where rego = 'TCN162' and body = 'Sold';
select is(pg_temp.notes('cccccccc-1600-4000-8000-000000000002', 'TCN162'), 'Gus: Sold #0 | Gus: Lower case rego #0',
  'its notes, the removal note among them, are still read by rego');
select is(pg_temp.add('cccccccc-1600-4000-8000-000000000001', 'TCN162', 'After it left'), 'P0001: Unknown car: TCN162',
  'a removed car takes no new note');
select is(pg_temp.try_as('cccccccc-1600-4000-8000-000000000001', $$select public.save_car('TCN162', 'Toyota', 'Red', null, null, true)$$),
  'ok', 'the car comes back');
select is(pg_temp.add('cccccccc-1600-4000-8000-000000000001', 'TCN162', 'Back again'), 'ok', 'and takes new notes');
select is(pg_temp.notes('cccccccc-1600-4000-8000-000000000002', 'TCN162'),
  'Gus: Back again #0 | Gus: Sold #0 | Gus: Lower case rego #0', 'with its old notes still there, newest first');

-- 8. The demo switch and RJ's reset are gone from the database (20261212000000) -------------------------------------------
select hasnt_function('public', 'reset_demo', 'public.reset_demo is gone');
select hasnt_function('public', 'demo_mode', 'public.demo_mode is gone');
select has_function('private', f, 'private.' || f || ' stays, for loading sample data on the local stack')
from (values ('seed_cars'), ('seed_tasks')) v (f);
select ok(not has_function_privilege(r, 'private.' || f || '()', 'execute'), r || ' can''t execute private.' || f)
from (values ('public'), ('anon'), ('authenticated')) w (r), (values ('seed_cars'), ('seed_tasks')) v (f);

-- 9. Rights --------------------------------------------------------------------------------------------------------------
select is(has_function_privilege(r, f, 'execute'), r = 'authenticated', r || (case when r = 'authenticated' then ' can' else ' can''t' end) || ' execute ' || f)
from (values ('public'), ('anon'), ('authenticated'), ('service_role')) w (r),
     (values ('public.car_notes_enabled()'), ('public.add_car_note(text, text)'), ('public.add_car_note_photo(uuid, text)'),
             ('public.delete_car_note(uuid)'), ('public.car_notes_for(text)')) v (f);
-- The upload policy runs as the caller, so it needs this one; it is in the private schema, which the API doesn't serve.
select is(has_function_privilege(r, 'private.car_note_upload_ok(text)', 'execute'), r = 'authenticated',
  r || (case when r = 'authenticated' then ' can' else ' can''t' end) || ' execute private.car_note_upload_ok')
from (values ('public'), ('anon'), ('authenticated'), ('service_role')) w (r);
select ok(not has_function_privilege(r, f, 'execute'), r || ' can''t execute ' || f)
from (values ('public'), ('anon'), ('authenticated'), ('service_role')) w (r),
     (values ('private.check_car_notes_on()'), ('private.car_notes_on()')) v (f);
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
-- The new policies are permissive (they add to what the job-photo policies allow), so each must start with its bucket.
select ok(coalesce(qual, with_check) like '((bucket_id = ''car-note-photos''::text) AND %', policyname || ' covers only the car-note bucket')
from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname like '%car note%';
select is((select count(*)::int from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname like '%car note%'), 3,
  'there are exactly three car-note file policies');
select is((select string_agg(policyname || ' | ' || cmd || ' | ' || coalesce(qual, '-') || ' | ' || coalesce(with_check, '-'), E'\n' order by policyname)
           from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname like '%car note%'),
  'managers delete car note photos | DELETE | ((bucket_id = ''car-note-photos''::text) AND COALESCE(( SELECT car_notes_enabled() AS car_notes_enabled), false) AND (( SELECT private.my_role() AS my_role) = ANY (ARRAY[''manager''::staff_role, ''gm''::staff_role, ''admin''::staff_role]))) | -' || E'\n' ||
  'staff read car note photos | SELECT | ((bucket_id = ''car-note-photos''::text) AND COALESCE(( SELECT car_notes_enabled() AS car_notes_enabled), false)) | -' || E'\n' ||
  'the author uploads car note photos | INSERT | - | ((bucket_id = ''car-note-photos''::text) AND private.car_note_upload_ok(name))',
  'the three car-note file policies are unchanged (the upload one keeps its old name; its function says who may upload)');

-- 10. The back-fill: the migration's own statement gives every photo row its note's author ---------------------------------
-- Run again here on rows made without added_by, read from the record the CLI keeps of each applied migration.
alter table public.car_note_photos alter column added_by drop not null;
insert into public.car_note_photos (note_id, path) values
  (pg_temp.nid('Scratch on bonnet'), pg_temp.pth('Scratch on bonnet', 'eeeeeeee-1600-4000-8000-000000000091')),
  (pg_temp.nid('Chip in windscreen'), pg_temp.pth('Chip in windscreen', 'eeeeeeee-1600-4000-8000-000000000092'));
select is((select count(*)::int from supabase_migrations.schema_migrations m, unnest(m.statements) s
           where m.version = '20261213000000' and s ~ 'update public\.car_note_photos p set added_by'), 1,
  'setup: the back-fill statement is on record');
do $$ begin
  execute (select s from supabase_migrations.schema_migrations m, unnest(m.statements) s
           where m.version = '20261213000000' and s ~ 'update public\.car_note_photos p set added_by');
end $$;
select is((select string_agg(s.name, ',' order by split_part(p.path, '/', 2)) from public.car_note_photos p join public.staff s on s.id = p.added_by
           where p.path ~ '0000000009[12]\.jpg$'), 'Sal,Mae', 'each row gets its note''s author');
select is((select count(*)::int from public.car_note_photos where added_by is null), 0, 'and no row is left without one');

-- 11. The stored function bodies are pure ASCII -----------------------------------------------------------------------------
select ok((select prosrc !~ '[^\x01-\x7f]' from pg_proc where oid = f::regprocedure), f || ' is pure ASCII')
from (values ('public.car_notes_enabled()'), ('public.add_car_note(text, text)'), ('public.add_car_note_photo(uuid, text)'),
             ('public.delete_car_note(uuid)'), ('public.car_notes_for(text)'), ('private.car_note_upload_ok(text)'),
             ('private.check_car_notes_on()'), ('private.car_notes_on()'), ('private.car_note_file_guard()')) v (f);

select * from finish();
rollback;
