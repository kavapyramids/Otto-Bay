-- Phase 16: the guard on car-note photo files.
--
-- THIS GUARD MUST BE ON LIVE BEFORE CAR NOTES ARE EVER SWITCHED ON. (private.car_notes_on needs it, so until it is in
-- place car notes stay off whatever the switch says.)
--
-- Why: the storage policies in 20261207000000_car_notes.sql are checked before a file is written. The Storage service
-- tests the insert policy in a step it rolls back and then writes the storage.objects row with its own rights, without
-- row-level security; and a signed upload link is checked once, when it is made, and then works for up to two hours:
-- after the 15 minutes, after car notes are switched off, after the login is turned off, and (made with upsert) over a
-- photo already on the note. A trigger fires for every write, whoever makes it, so this one checks every rule again as
-- the row goes in, under a lock, and refuses any change to a car-note file once it is there.
--
-- It is a separate migration on purpose: a trigger on storage.objects (owned by the Storage service) needs the TRIGGER
-- privilege on that table. If live refuses this migration, the car notes migration still applies and the feature stays
-- off. Check first, read only, as the role that applies migrations:
--   select has_table_privilege(current_user, 'storage.objects', 'TRIGGER');
-- Not written to run twice.
--
-- The trigger fires for every write to storage.objects, job photos too, so nothing it does before its bucket test may
-- depend on anything that can go away: it declares only plain values and reads the car-notes tables only after that
-- test. DROP THE TRIGGER BEFORE EVER DROPPING OR RENAMING THE CAR-NOTES TABLES (turn car notes off first:
--   update private.settings set car_notes = false;  then  drop trigger car_note_file_guard on storage.objects;).
-- Never replace the guard function with a stub: car_notes_on() would still see the trigger and call car notes on.

set local lock_timeout = '5s';

-- Every other bucket (job photos too) goes straight through: the bucket test is the first thing the guard does. For a
-- car-note file:
-- UPDATE: refused if it changes the file's id, bucket, name, version or owner (what an overwrite, a move or a rename
--   changes). Other columns may change, so a Storage upgrade that fills in a column for every row still runs.
-- INSERT: the exact <note id>/<random id>.jpg name; a JPEG of 2 MB at most when the row says what it holds (a copy
--   ignores the bucket's own limits); then, one at a time for the note and for the author: car notes are on; the note
--   exists and the file's owner is its author (one answer for both, so nobody can probe for notes); that login is still
--   on; the note was written less than 20 minutes ago (the 15 the app gives, and 5 for a slow upload); its folder has
--   fewer than 4 files; and the author has fewer than 20 files in the bucket this yard day.
-- The type and size are read from metadata only when it has a size: on this Storage version (v1.84) every row that is
-- really written has one, and the rows without one are its rolled-back permission tests (an upload's carries only the
-- type and the request length, and making a signed upload link's carries application/json).
-- The owner is read through to_jsonb, so it works whether this Storage version has owner (uuid), owner_id (text) or both.
-- ponytail: the daily count scans the bucket's rows; index the owner if the bucket grows large.
create function private.car_note_file_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_note uuid;
  v_author uuid;
  v_written timestamptz;
  v_new jsonb;
begin
  if tg_op = 'UPDATE' then
    if old.bucket_id is distinct from 'car-note-photos' and new.bucket_id is distinct from 'car-note-photos' then
      return new;
    end if;
  elsif new.bucket_id is distinct from 'car-note-photos' then
    return new;
  end if;
  v_new := to_jsonb(new);

  if tg_op = 'UPDATE' then
    if exists (select 1 from unnest(array['id', 'bucket_id', 'name', 'version', 'owner', 'owner_id']) k
               where v_new -> k is distinct from to_jsonb(old) -> k) then
      raise exception 'A car note photo can''t be changed or replaced.' using errcode = '42501';
    end if;
    return new;
  end if;

  if new.name is null or new.name !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$' then
    raise exception 'That photo is not valid.' using errcode = '42501';
  end if;
  if v_new #> '{metadata,size}' is not null
     and (v_new #>> '{metadata,mimetype}' is distinct from 'image/jpeg'
          or case when v_new #>> '{metadata,size}' ~ '^[0-9]{1,15}$' then (v_new #>> '{metadata,size}')::bigint > 2097152 else true end) then
    raise exception 'That photo is not valid.' using errcode = '42501';
  end if;
  v_note := split_part(new.name, '/', 1)::uuid;
  -- delete_car_note takes the same lock, so a file can't land in a note that is being deleted.
  perform pg_advisory_xact_lock(hashtextextended('car_note_files:' || v_note::text, 0));
  if not coalesce((select s.car_notes from private.settings s), false) then
    raise exception 'Car notes aren''t switched on yet.' using errcode = '42501';
  end if;
  select n.created_by, n.created_at into v_author, v_written from public.car_notes n where n.id = v_note;
  if v_author is null
     or coalesce(v_new ->> 'owner_id', v_new ->> 'owner') is null
     or coalesce(v_new ->> 'owner_id', v_author::text) <> v_author::text
     or coalesce(v_new ->> 'owner', v_author::text) <> v_author::text then
    raise exception 'That photo is not valid.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.staff s where s.id = v_author and s.active) then
    raise exception 'This login is turned off. Ask Tracy or RJ.' using errcode = '42501';
  end if;
  -- One upload at a time for the author too, for the daily count.
  perform pg_advisory_xact_lock(hashtextextended('car_note_files_by:' || v_author::text, 0));
  if v_written <= now() - interval '20 minutes' then
    raise exception 'Photos can be added for 15 minutes after the note is written.' using errcode = '42501';
  end if;
  if (select count(*) from storage.objects o where o.bucket_id = 'car-note-photos' and o.name like v_note::text || '/%') >= 4 then
    raise exception 'Up to 3 photos a note.' using errcode = '42501';
  end if;
  if (select count(*) from storage.objects o where o.bucket_id = 'car-note-photos'
      and coalesce(to_jsonb(o) ->> 'owner_id', to_jsonb(o) ->> 'owner') = v_author::text
      and o.created_at >= (private.yard_today()::timestamp at time zone 'Pacific/Auckland')) >= 20 then
    raise exception 'That''s 20 car note photos for today. You can add more tomorrow.' using errcode = '42501';
  end if;
  return new;
end $$;

revoke execute on function private.car_note_file_guard() from public, anon, authenticated, service_role;

create trigger car_note_file_guard before insert or update on storage.objects
  for each row execute function private.car_note_file_guard();
