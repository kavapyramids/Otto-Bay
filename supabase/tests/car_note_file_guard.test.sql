-- Phase 16: the file guard trigger on storage.objects (20261207000100_car_note_file_guard.sql). pgTAP, local stack only
-- (never live), all inside one transaction that is rolled back. This role (postgres) skips row-level security, so its
-- writes here stand for the Storage service's own writes (the ones that never meet a policy). The guard against the
-- real Storage API (signed upload links, upserts, moves, copies, races) is proved by scripts/check-car-note-files.mjs.
--   docker exec -i supabase_db_groomers-bay psql -U postgres -v ON_ERROR_STOP=1 -f - < supabase/tests/car_note_file_guard.test.sql
begin;
create extension if not exists pgtap with schema extensions;
set search_path to extensions, public;
select no_plan();

-- Runs p_sql as this role (no row-level security, the guard still fires); 'ok' or 'SQLSTATE: message'.
create function pg_temp.try(p_sql text) returns text language plpgsql as $$
begin
  execute p_sql;
  return 'ok';
exception when others then
  return sqlstate || ': ' || sqlerrm;
end $$;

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

create function pg_temp.val_as(p_who uuid, p_sql text) returns text language plpgsql as $$
declare
  v text;
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_who, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  execute p_sql into v;
  execute 'reset role';
  return v;
end $$;

-- private.car_notes_on() just after p_sql, which is then undone (the change is made and rolled back in a subtransaction).
create function pg_temp.on_after(p_sql text) returns boolean language plpgsql as $$
begin
  execute p_sql;
  raise exception using errcode = 'P0099', message = private.car_notes_on()::text;
exception when sqlstate 'P0099' then
  return sqlerrm::boolean;
end $$;

-- A car-note file written with this owner (uuid) and owner_id (text), as the Storage service writes one.
create function pg_temp.put(p_name text, p_owner uuid, p_owner_id text default null) returns text language sql as $$
  select pg_temp.try(format('insert into storage.objects (bucket_id, name, owner, owner_id) values (%L, %L, %L, %L)',
    'car-note-photos', p_name, p_owner, coalesce(p_owner_id, p_owner::text)));
$$;

-- The name of file p_file (a number) in note p_note's folder.
create function pg_temp.f(p_note uuid, p_file int) returns text language sql as $$
  select p_note::text || '/' || 'eeeeeeee-1610-4000-8000-' || lpad(p_file::text, 12, '0') || '.jpg';
$$;

create function pg_temp.files(p_note uuid) returns int language sql as $$
  select count(*)::int from storage.objects where bucket_id = 'car-note-photos' and name like p_note::text || '/%';
$$;

insert into auth.users (id, email, created_at) values
  ('cccccccc-1610-4000-8000-000000000001', 'gguard@groomersbay.test', now()),
  ('cccccccc-1610-4000-8000-000000000002', 'gguardtwo@groomersbay.test', now()),
  ('cccccccc-1610-4000-8000-000000000003', 'gguardoff@groomersbay.test', now());
insert into public.staff (id, login, name, role, rank) values
  ('cccccccc-1610-4000-8000-000000000001', 'gguard', 'Gina', 'groomer', 0),
  ('cccccccc-1610-4000-8000-000000000002', 'gguardtwo', 'Hal', 'sales', 1),
  ('cccccccc-1610-4000-8000-000000000003', 'gguardoff', 'Ivy', 'groomer', 0);
insert into public.cars (rego, make, colour) values ('TCG161', 'Toyota', 'Blue');
-- Gina's notes 1 to 7, Hal's note 8, Ivy's note 9 (Ivy is turned off below), Hal's notes 101 to 106 for Gina's
-- photos (anyone adds photos to any note since 20261213000000), and Hal's note 107 for yesterday's leftovers.
insert into public.car_notes (id, rego, body, created_by)
select ('dddddddd-1610-4000-8000-' || lpad(i::text, 12, '0'))::uuid, 'TCG161', 'Guard note ' || i,
       case when i = 8 or i > 100 then 'cccccccc-1610-4000-8000-000000000002'::uuid when i = 9 then 'cccccccc-1610-4000-8000-000000000003'::uuid
            else 'cccccccc-1610-4000-8000-000000000001'::uuid end
from (select generate_series(1, 9) union all select generate_series(101, 107)) v (i);
create temp table ids on commit drop as select
  'dddddddd-1610-4000-8000-000000000001'::uuid n1, 'dddddddd-1610-4000-8000-000000000002'::uuid n2,
  'dddddddd-1610-4000-8000-000000000003'::uuid n3, 'dddddddd-1610-4000-8000-000000000004'::uuid n4,
  'dddddddd-1610-4000-8000-000000000005'::uuid n5, 'dddddddd-1610-4000-8000-000000000006'::uuid n6,
  'dddddddd-1610-4000-8000-000000000007'::uuid n7, 'dddddddd-1610-4000-8000-000000000008'::uuid n8,
  'dddddddd-1610-4000-8000-000000000009'::uuid n9,
  'cccccccc-1610-4000-8000-000000000001'::uuid gina, 'cccccccc-1610-4000-8000-000000000002'::uuid hal,
  'cccccccc-1610-4000-8000-000000000003'::uuid ivy;

-- 0. Job photos never depend on the car-notes tables -------------------------------------------------------------------
-- Nothing above writes to storage.objects, so the guard is compiled for this session here, with public.car_notes renamed
-- away. A job-photos insert and update still go through; only a car-note file is refused. (Before the fix the guard
-- declared a public.car_notes row variable, which is resolved when the function is compiled, so with the table gone every
-- insert and update on storage.objects failed, in every bucket.)
alter table public.car_notes rename to car_notes_gone;
select is(pg_temp.try($$insert into storage.objects (bucket_id, name) values ('job-photos', 'no-car-notes-table.jpg')$$), 'ok',
  'no car_notes table: a job-photos insert goes through');
select is(pg_temp.try($$update storage.objects set name = 'no-car-notes-table-2.jpg', version = 'v2'
    where bucket_id = 'job-photos' and name = 'no-car-notes-table.jpg'$$), 'ok', 'and so does a job-photos update');
select is((select count(*)::int from storage.objects where bucket_id = 'job-photos' and name = 'no-car-notes-table-2.jpg' and version = 'v2'), 1,
  'and the job photo is there, changed');
select is(left(pg_temp.put(pg_temp.f(n1, 1), gina), 5), '42P01', 'while a car-note file is refused (its table is missing)') from ids;
alter table public.car_notes_gone rename to car_notes;

-- 1. The trigger and its function -------------------------------------------------------------------------------------
select ok((select rolbypassrls from pg_roles where rolname = current_user), 'setup: this role skips row-level security');
select is((select pg_get_triggerdef(oid) from pg_trigger where tgrelid = 'storage.objects'::regclass and tgname = 'car_note_file_guard'),
  'CREATE TRIGGER car_note_file_guard BEFORE INSERT OR UPDATE ON storage.objects FOR EACH ROW EXECUTE FUNCTION private.car_note_file_guard()',
  'one row trigger, before every insert and update on storage.objects');
select is((select tgenabled::text from pg_trigger where tgrelid = 'storage.objects'::regclass and tgname = 'car_note_file_guard'), 'O', 'and it is on');
select is((select tgtype::int from pg_trigger where tgrelid = 'storage.objects'::regclass and tgname = 'car_note_file_guard'), 23,
  'its kind is 23 (row 1 + before 2 + insert 4 + update 16), the number car_notes_on asks for');
select ok((select prosecdef and proconfig = array['search_path=""'] from pg_proc where oid = 'private.car_note_file_guard()'::regprocedure),
  'the guard runs as its owner with an empty search_path');
select ok(not has_function_privilege(r, 'private.car_note_file_guard()', 'execute'), r || ' can''t execute the guard')
from (values ('public'), ('anon'), ('authenticated'), ('service_role')) v (r);
select ok((select prosrc !~ '[^\x01-\x7f]' from pg_proc where oid = 'private.car_note_file_guard()'::regprocedure), 'the guard is pure ASCII');
select ok((select prosrc ~ 'pg_advisory_xact_lock\(hashtextextended\(''car_note_files:''' from pg_proc where oid = 'private.car_note_file_guard()'::regprocedure),
  'the guard takes the same per-note lock as delete_car_note');

-- 2. Car notes count as on only with this trigger in place and the bucket as designed (no switch since 20261212000000) ---
select is(private.car_notes_on(), true, 'guard in place, bucket as designed: car notes are on');
select ok((select prosrc ~ 'car_note_file_guard' from pg_proc where oid = 'private.car_notes_on()'::regprocedure),
  'car_notes_on asks for the guard trigger (dropping or disabling it turns car notes off: proved by check-car-note-files.mjs)');
select is(pg_temp.on_after('drop trigger car_note_file_guard on storage.objects'), false, 'no guard trigger: off');
-- A trigger of the same name but the wrong kind, or the bucket not as designed: off.
select is(pg_temp.on_after('drop trigger car_note_file_guard on storage.objects; ' || ddl), false, 'a guard trigger ' || label || ': off')
from (values
  ('create trigger car_note_file_guard before insert on storage.objects for each row execute function private.car_note_file_guard()',
   'for inserts only'),
  ('create trigger car_note_file_guard after insert or update on storage.objects for each row execute function private.car_note_file_guard()',
   'that runs after the write'),
  ('create trigger car_note_file_guard before insert or update on storage.objects for each statement execute function private.car_note_file_guard()',
   'for each statement')) v (ddl, label);
select is(pg_temp.on_after('update storage.buckets set ' || change || ' where id = ''car-note-photos'''), false, 'a bucket ' || label || ': off')
from (values ('public = true', 'that is public'), ('file_size_limit = 5242880', 'that takes 5 MB'), ('file_size_limit = null', 'with no size limit'),
             ('allowed_mime_types = array[''image/jpeg'', ''image/png'']', 'that takes PNGs too'), ('allowed_mime_types = null', 'that takes any type'),
             ('versioning_status = ''ENABLED''', 'with versioning on')) v (change, label);
select is(pg_temp.on_after('set local storage.allow_delete_query = ''true''; delete from storage.buckets where id = ''car-note-photos'''), false,
  'no bucket: off');
select is(private.car_notes_on(), true, 'and after each of those is undone, on again');
select is(pg_temp.val_as((select gina from ids), 'select public.car_notes_enabled()::text'), 'true', 'and the app is told they are on');

-- 3. Inserts that go round the policies are checked anyway ----------------------------------------------------------------
select is(pg_temp.put(name, (select gina from ids)), '42501: That photo is not valid.', 'a name ' || label || ' is refused')
from ids, lateral (values
  (n1::text || '/eeeeeeee-1610-4000-8000-000000000001.png', 'with .png'),
  (n1::text || '/EEEEEEEE-1610-4000-8000-000000000001.jpg', 'in capitals'),
  (upper(n1::text) || '/eeeeeeee-1610-4000-8000-000000000001.jpg', 'with a capital folder'),
  (n1::text || '/x/eeeeeeee-1610-4000-8000-000000000001.jpg', 'one folder deeper'),
  (n1::text || '/eeeeeeee-1610-4000-8000-000000000001.jpg/x', 'with an extra segment'),
  (n1::text || '/eeeeeeee-1610-4000-8000-000000000001.jpg.', 'with a trailing dot'),
  (n1::text || '/../eeeeeeee-1610-4000-8000-000000000001.jpg', 'with ..'),
  (n1::text || '%2Feeeeeeee-1610-4000-8000-000000000001.jpg', 'with %2F for the slash'),
  (n1::text || '/photo.jpg', 'not a random id'),
  ('TCG161/eeeeeeee-1610-4000-8000-000000000001.jpg', 'in a rego folder'),
  (null, 'that is missing')) v (name, label);
-- An unknown note and someone else's file get the same answer, so nobody can probe for notes.
select is(pg_temp.put(pg_temp.f('dddddddd-1610-4000-8000-0000000000ff', 1), gina), '42501: That photo is not valid.', 'a note that doesn''t exist is refused') from ids;
select is(pg_temp.try(format('insert into storage.objects (bucket_id, name) values (%L, %L)', 'car-note-photos', pg_temp.f(n1, 1))),
  '42501: That photo is not valid.', 'a file with no owner is refused') from ids;
select is(pg_temp.try(format('insert into storage.objects (bucket_id, name, owner_id) values (%L, %L, %L)', 'car-note-photos', pg_temp.f(n1, 1),
    'cccccccc-1610-4000-8000-0000000000ff')), '42501: That photo is not valid.', 'a file whose owner is not staff is refused') from ids;
select is(pg_temp.try(format('insert into storage.objects (bucket_id, name, owner_id) values (%L, %L, %L)', 'car-note-photos', pg_temp.f(n1, 1),
    'not a uuid')), '42501: That photo is not valid.', 'and so is one whose owner_id is not an id') from ids;
select is(pg_temp.put(pg_temp.f(n1, 5), hal), 'ok', 'someone else''s file on Gina''s note is fine (20261213000000)') from ids;
select is(pg_temp.put(pg_temp.f(n1, 1), gina, hal::text), '42501: That photo is not valid.',
  'owner one person but owner_id another: refused') from ids;
select is(pg_temp.try(format('insert into storage.objects (bucket_id, name, owner, owner_id) values (%L, %L, %L, %L)',
    'car-note-photos', pg_temp.f(n1, 1), hal, gina)),
  '42501: That photo is not valid.', 'owner_id one person but owner another: refused') from ids;
-- What the file is, when the row says (a copy goes round the bucket's own 2 MB and JPEG limits).
select is(pg_temp.try(format('insert into storage.objects (bucket_id, name, owner, owner_id, metadata) values (%L, %L, %L, %L, %L)',
    'car-note-photos', pg_temp.f(n1, 1), gina, gina, meta)), '42501: That photo is not valid.', 'a file ' || label || ' is refused')
from ids, lateral (values ('{"size": 3000, "mimetype": "image/png"}', 'that says it is a PNG'),
                          ('{"size": 3000}', 'with a size and no type'),
                          ('{"size": 3000, "mimetype": "image/jpeg; x=1"}', 'with a type that is not exactly image/jpeg'),
                          ('{"size": 2097153, "mimetype": "image/jpeg"}', 'one byte over 2 MB'),
                          ('{"size": 5242880, "mimetype": "image/jpeg"}', 'of 5 MB (a job photo''s limit)'),
                          ('{"size": "big", "mimetype": "image/jpeg"}', 'whose size is not a number'),
                          ('{"size": -1, "mimetype": "image/jpeg"}', 'whose size is negative'),
                          ('{"size": null, "mimetype": "image/jpeg"}', 'whose size is null')) v (meta, label);
select is(pg_temp.try(format('insert into storage.objects (bucket_id, name, owner, owner_id, metadata) values (%L, %L, %L, %L, %L)',
    'car-note-photos', pg_temp.f(n1, 1), gina, gina, '{"size": 2097152, "mimetype": "image/jpeg"}')), 'ok', 'a JPEG of exactly 2 MB is fine') from ids;
-- Storage's rolled-back permission tests carry no size yet (an upload's: the type and the request length; making a signed
-- upload link's: application/json), so they are not judged on type or size: the row that is really written is.
select is(pg_temp.try(format('insert into storage.objects (bucket_id, name, owner, owner_id, metadata) values (%L, %L, %L, %L, %L)',
    'car-note-photos', pg_temp.f(n1, i), who, who, meta)), 'ok', 'a permission test row ' || label || ' is not refused for it')
from ids, lateral (values (3, gina, '{"mimetype": "image/jpeg", "contentLength": 3259}', 'for an upload'),
                          (4, hal, '{"mimetype": "application/json", "contentLength": 2}', 'for a signed upload link')) v (i, who, meta, label);
set local storage.allow_delete_query = 'true';
delete from storage.objects where bucket_id = 'car-note-photos' and name like (select n1 from ids)::text || '/%';
reset storage.allow_delete_query;
select is(pg_temp.try(format('insert into storage.objects (bucket_id, name, owner_id) values (%L, %L, %L)', 'car-note-photos', pg_temp.f(n1, 1), gina)),
  'ok', 'the author as owner_id alone (text) is fine') from ids;
select is(pg_temp.try(format('insert into storage.objects (bucket_id, name, owner) values (%L, %L, %L)', 'car-note-photos', pg_temp.f(n1, 2), gina)),
  'ok', 'the author as owner alone (uuid) is fine') from ids;
update public.staff set active = false where id = (select ivy from ids);
select is(pg_temp.put(pg_temp.f(n9, 1), ivy), '42501: This login is turned off. Ask Tracy or RJ.', 'a turned-off login''s file on their own note is refused') from ids;
select is(pg_temp.put(pg_temp.f(n1, 6), ivy), '42501: This login is turned off. Ask Tracy or RJ.', 'and on someone else''s note') from ids;

-- No window since 20261213000000: a note of any age takes photos, from anyone.
update public.car_notes set created_at = now() - interval '30 days' where id = (select n2 from ids);
select is(pg_temp.put(pg_temp.f(n2, 1), gina), 'ok', 'the author adds a file to a 30-day-old note') from ids;
select is(pg_temp.put(pg_temp.f(n2, 2), hal), 'ok', 'and so does someone else') from ids;
select ok((select prosrc !~ 'interval ''20 minutes''' and prosrc !~ 'created_by' from pg_proc where oid = 'private.car_note_file_guard()'::regprocedure),
  'the guard has no window and no author check') from ids;

-- The folder: each person may leave up to 2 unlisted files in it (an upload, and one whose listing failed); someone
-- else's leftovers never block them, and a listed photo isn't a leftover.
select is(pg_temp.put(pg_temp.f(n3, i), gina), 'ok', 'Gina''s unlisted file ' || i || ' in a folder is fine') from ids, generate_series(1, 2) i;
select is(pg_temp.put(pg_temp.f(n3, 3), gina), '42501: Two of your photos for this note didn''t finish today. Try again tomorrow or ask a manager.',
  'her third unlisted file in the folder today is refused, in its own words') from ids;
select is(pg_temp.val_as(gina, format('select private.car_note_upload_ok(%L)::text', pg_temp.f(n3, 3))), 'false',
  'and the upload policy says no to it') from ids;
select is(pg_temp.put(pg_temp.f(n3, 3), hal), 'ok', 'Hal still adds a file to the same folder') from ids;
insert into public.car_note_photos (note_id, path, added_by) select n3, pg_temp.f(n3, 1), gina from ids;
select is(pg_temp.put(pg_temp.f(n3, 4), gina), 'ok', 'once one of hers is listed, Gina adds another') from ids;
select is(pg_temp.files(n3), 4, 'the folder holds 4') from ids;
-- Only today's leftovers count (yard time), so the block ends at yard midnight: only a manager can delete a file, and a
-- groomer's or sales person's own clean-up does nothing. Hal has 2 unlisted files from yesterday on note 107.
select is(pg_temp.try(format('insert into storage.objects (bucket_id, name, owner, owner_id, created_at) values (%L, %L, %L, %L, %L)',
    'car-note-photos', pg_temp.f('dddddddd-1610-4000-8000-000000000107', i), hal, hal,
    (private.yard_today()::timestamp at time zone 'Pacific/Auckland') - interval '1 minute')), 'ok', 'setup: Hal''s unlisted file ' || i || ' from yesterday')
from ids, generate_series(1, 2) i;
select is(pg_temp.val_as(hal, format('select private.car_note_upload_ok(%L)::text', pg_temp.f('dddddddd-1610-4000-8000-000000000107', 3))), 'true',
  'yesterday''s 2 leftovers don''t block the upload policy') from ids;
select is(pg_temp.put(pg_temp.f('dddddddd-1610-4000-8000-000000000107', i), hal), 'ok', 'nor the guard: Hal''s file ' || i || ' today goes in')
from ids, generate_series(3, 4) i;
select is(pg_temp.val_as(hal, format('select private.car_note_upload_ok(%L)::text', pg_temp.f('dddddddd-1610-4000-8000-000000000107', 5))), 'false',
  'two of today''s leftovers do block the upload policy') from ids;
select is(pg_temp.put(pg_temp.f('dddddddd-1610-4000-8000-000000000107', 5), hal),
  '42501: Two of your photos for this note didn''t finish today. Try again tomorrow or ask a manager.', 'and the guard, in its own words') from ids;

-- The note: 3 listed photos at most, whoever lists them.
insert into public.car_note_photos (note_id, path, added_by) select n6, pg_temp.f(n6, i), hal from ids, generate_series(1, 3) i;
select is(pg_temp.put(pg_temp.f(n6, 4), hal), '42501: Up to 3 photos a note.', 'a note with 3 listed photos takes no more files') from ids;
select is(pg_temp.put(pg_temp.f(n6, 4), gina), '42501: Up to 3 photos a note.', 'from anyone') from ids;
select is(pg_temp.val_as(gina, format('select private.car_note_upload_ok(%L)::text', pg_temp.f(n6, 4))), 'false',
  'and the upload policy says no') from ids;

-- The day: 20 files a person a yard day in the bucket, on anyone's notes. Gina has 2 (note 1) + 1 (note 2) + 3 (note 3)
-- = 6; one from yesterday doesn't count.
select is(pg_temp.try(format('insert into storage.objects (bucket_id, name, owner, owner_id, created_at) values (%L, %L, %L, %L, %L)',
    'car-note-photos', pg_temp.f(n4, 1), gina, gina,
    (private.yard_today()::timestamp at time zone 'Pacific/Auckland') - interval '1 minute')), 'ok', 'setup: a file from yesterday') from ids;
select is(pg_temp.put(pg_temp.f(n, i), gina), 'ok', 'file ' || i || ' on note ' || n)
from ids, lateral (values (n4, 2), ('dddddddd-1610-4000-8000-000000000101', 1), ('dddddddd-1610-4000-8000-000000000101', 2),
                          ('dddddddd-1610-4000-8000-000000000102', 1), ('dddddddd-1610-4000-8000-000000000102', 2),
                          ('dddddddd-1610-4000-8000-000000000103', 1), ('dddddddd-1610-4000-8000-000000000103', 2),
                          ('dddddddd-1610-4000-8000-000000000104', 1), ('dddddddd-1610-4000-8000-000000000104', 2),
                          ('dddddddd-1610-4000-8000-000000000105', 1), ('dddddddd-1610-4000-8000-000000000105', 2),
                          ('dddddddd-1610-4000-8000-000000000106', 1)) v (n, i);
select is((select count(*)::int from storage.objects where bucket_id = 'car-note-photos' and coalesce(owner_id, owner::text) = (select gina from ids)::text
           and created_at >= (private.yard_today()::timestamp at time zone 'Pacific/Auckland')), 18, 'setup: Gina has 18 files today');
select is(pg_temp.val_as(gina, format('select private.car_note_upload_ok(%L)::text', pg_temp.f(n7, 1))), 'true',
  'at 18 the upload policy still says yes') from ids;
select is(pg_temp.put(pg_temp.f(n7, i), gina), 'ok', 'file ' || (18 + i) || ' today is fine') from ids, generate_series(1, 2) i;
select is(pg_temp.val_as(gina, format('select private.car_note_upload_ok(%L)::text', pg_temp.f(n5, 1))), 'false',
  'at 20 the upload policy says no, on an empty note') from ids;
select is(pg_temp.put(pg_temp.f(n5, 1), gina), '42501: That''s 20 car note photos for today. You can add more tomorrow.',
  'and the 21st file today is refused') from ids;
select is(pg_temp.put(pg_temp.f(n8, 1), hal), 'ok', 'someone else still adds files') from ids;

-- 4. Updates: a car-note file can't be changed, moved, renamed or overwritten -----------------------------------------
select is(pg_temp.try(format('update storage.objects set %s where bucket_id = %L and name = %L', change, 'car-note-photos', pg_temp.f(n8, 1))),
  '42501: A car note photo can''t be changed or replaced.', 'an update that changes ' || label || ' is refused')
from ids, lateral (values
  ('id = gen_random_uuid()', 'the id'),
  (format('name = %L', pg_temp.f(n8, 9)), 'the name'),
  ('bucket_id = ''job-photos''', 'the bucket (a move out)'),
  ('version = ''v2''', 'the version (new bytes)'),
  (format('owner = %L', gina), 'the owner'),
  (format('owner_id = %L', gina), 'the owner_id')) v (change, label);
-- Only those six are kept: a Storage upgrade that fills in another column for every row must not stall on these rows.
select is(pg_temp.try(format('update storage.objects set %s where bucket_id = %L and name = %L', change, 'car-note-photos', pg_temp.f(n8, 1))),
  'ok', 'an update that changes only ' || label || ' is fine')
from ids, lateral (values
  ('last_accessed_at = now() - interval ''1 minute''', 'the times'),
  ('metadata = ''{"size": 1}''', 'the metadata'),
  ('user_metadata = ''{"a": 1}''', 'the user metadata'),
  ('is_versioned = false', 'is_versioned')) v (change, label);
-- The overwrite the Storage service makes for an upsert.
select is(pg_temp.try(format('insert into storage.objects (bucket_id, name, owner, owner_id, version, metadata) values (%L, %L, %L, %L, %L, %L)
    on conflict (bucket_id, name collate "C") where archived_at is null
    do update set version = excluded.version, metadata = excluded.metadata, owner = excluded.owner, owner_id = excluded.owner_id',
    'car-note-photos', pg_temp.f(n8, 1), hal, hal, 'v-new', '{"size": 2, "mimetype": "image/jpeg"}')),
  '42501: A car note photo can''t be changed or replaced.', 'an upsert over a file is refused (the guard''s insert check passes, its update check stops it)') from ids;
-- A move into the bucket from job-photos.
insert into storage.objects (bucket_id, name) values ('job-photos', 'dddddddd-1610-4000-8000-0000000000aa/eeeeeeee-1610-4000-8000-0000000000aa.jpg');
select is(pg_temp.try(format('update storage.objects set bucket_id = %L, name = %L, owner = %L, owner_id = %L where bucket_id = %L and name = %L',
    'car-note-photos', pg_temp.f(n8, 2), hal, hal, 'job-photos', 'dddddddd-1610-4000-8000-0000000000aa/eeeeeeee-1610-4000-8000-0000000000aa.jpg')),
  '42501: A car note photo can''t be changed or replaced.', 'a move into the car-note bucket is refused') from ids;
select is((select row(version, owner, name)::text from storage.objects where bucket_id = 'car-note-photos' and name like (select n8 from ids)::text || '/%'),
  row(null::text, (select hal from ids), pg_temp.f(n8, 1))::text,
  'and the file is as it was') from ids;

-- 5. Every other bucket is untouched ---------------------------------------------------------------------------------------
select is(pg_temp.try(format('insert into storage.objects (bucket_id, name) values (%L, %L)', 'job-photos', name)), 'ok',
  'a job-photos file ' || label || ' goes in as before')
from (values ('dddddddd-1610-4000-8000-0000000000bb/eeeeeeee-1610-4000-8000-0000000000bb.jpg', 'with no owner'),
             ('anything at all.png', 'with any name')) v (name, label);
select is(pg_temp.try($$update storage.objects set name = 'renamed.png', metadata = '{"size": 3}', version = 'v9', owner_id = 'x'
    where bucket_id = 'job-photos' and name = 'anything at all.png'$$), 'ok', 'a job-photos file is updated as before');
select is((select count(*)::int from storage.objects where bucket_id = 'job-photos' and name = 'renamed.png' and version = 'v9'), 1, 'and the change is there');
insert into storage.buckets (id, name) values ('guard-other', 'guard-other');
select is(pg_temp.try($$insert into storage.objects (bucket_id, name) values ('guard-other', 'x/y/z.bin')$$), 'ok', 'so is any other bucket');

-- A groomer's normal job photo through the job-photos policy, with the guard in place.
insert into public.tasks (id, type, created_by, assigned_to, status, finished_at) values
  ('ffffffff-1610-4000-8000-000000000001', 'Other', (select hal from ids), (select gina from ids), 'done', now());
select is(pg_temp.try_as((select gina from ids), format('insert into storage.objects (bucket_id, name, owner, owner_id) values (%L, %L, %L, %L)',
    'job-photos', 'ffffffff-1610-4000-8000-000000000001/eeeeeeee-1610-4000-8000-0000000000cc.jpg', (select gina from ids), (select gina from ids))),
  'ok', 'a groomer uploads a job photo as before');
select is(pg_temp.try_as((select gina from ids), $$select public.add_task_photo('ffffffff-1610-4000-8000-000000000001',
    'ffffffff-1610-4000-8000-000000000001/eeeeeeee-1610-4000-8000-0000000000cc.jpg')$$), 'ok', 'and lists it on the job');

-- 6. The job-photo policies, exactly as on live. Any change to them must change this test too. -------------------------
select is((select string_agg(policyname || ' | ' || cmd || ' | ' || array_to_string(roles, ',') || ' | ' || coalesce(qual, '-') || ' | ' || coalesce(with_check, '-'),
                             E'\n' order by policyname)
           from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname like '%job photos%'),
  'managers delete job photos | DELETE | authenticated | ((bucket_id = ''job-photos''::text) AND (( SELECT private.my_role() AS my_role) = ANY (ARRAY[''manager''::staff_role, ''gm''::staff_role, ''admin''::staff_role]))) | -' || E'\n' ||
  'staff read job photos | SELECT | authenticated | ((bucket_id = ''job-photos''::text) AND ( SELECT private.is_staff() AS is_staff)) | -' || E'\n' ||
  'the groomer uploads job photos | INSERT | authenticated | - | ((bucket_id = ''job-photos''::text) AND private.photo_upload_ok(name))',
  'the three job-photo policies are unchanged');

select * from finish();
rollback;
