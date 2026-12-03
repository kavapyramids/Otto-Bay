-- Phase 24 slice 7: the two live switches go. Pure ASCII. Not written to run twice.
--
-- Demo mode: live holds real data and the pitch demo site is the separate localStorage demo build (which keeps its own
-- sample data and its own "Reset demo data"), so the database no longer has a demo reset at all: public.reset_demo()
-- and public.demo_mode() are dropped. private.seed_cars() and private.seed_tasks() stay (no grants; postgres runs them
-- on the local stack only).
--
-- Car notes: always on. Every check of private.settings.car_notes goes. private.car_notes_on() still asks for the file
-- guard trigger and the bucket as designed (20261207000000, 20261207000100), so car notes still fail closed if either is
-- ever missing. Live had car_notes = true, so nothing a person can do changes there.
--
-- With both columns gone, private.settings holds nothing, and nothing else reads it, so the table is dropped.
-- Grants are unchanged: create or replace keeps each function's rights, and drop takes a dropped function's with it.

-- Applied while people use the board: wait at most 5 seconds for a lock, then fail (and apply again).
set local lock_timeout = '5s';

-- 1. The file guard, as in 20261207000100_car_note_file_guard.sql without the switch check. Replaced in place (same
-- function, same oid), so the trigger and car_notes_on's check of it are untouched.
create or replace function private.car_note_file_guard() returns trigger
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

-- 2. Car notes are on while the guard trigger is in place and the bucket is as designed (as in 20261207000000, without
-- the switch). Anything else, or anything missing, reads as off; it never raises.
create or replace function private.car_notes_on() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from pg_catalog.pg_trigger t
                 where t.tgrelid = to_regclass('storage.objects') and t.tgname = 'car_note_file_guard'
                   and t.tgenabled in ('O', 'A') and t.tgtype = 23
                   and t.tgfoid = to_regprocedure('private.car_note_file_guard()'))
     and exists (select 1 from storage.buckets b
                 where b.id = 'car-note-photos' and b.public is false and b.file_size_limit = 2097152
                   and b.allowed_mime_types = array['image/jpeg']
                   and coalesce(to_jsonb(b) ->> 'versioning_status', 'DISABLED') = 'DISABLED'
                   and to_jsonb(b) ->> 'lifecycle_configuration' is null);
$$;

-- 3. The write functions' refusal no longer talks about a switch: it now means the guard or the bucket is broken.
create or replace function private.check_car_notes_on() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.car_notes_on() then
    raise exception 'Car notes aren''t working right now.';
  end if;
end $$;

-- 4. No demo reset on any board.
drop function public.reset_demo();
drop function public.demo_mode();

-- 5. Both switches gone, so the settings table goes with them.
drop table private.settings;
