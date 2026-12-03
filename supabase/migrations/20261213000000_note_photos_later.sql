-- Phase 25: anyone who may write car notes adds a photo to any damage note, at any time (decided 4 Dec 2026). Before
-- this, only the note's author could, within 15 minutes of writing it. Pure ASCII. Not written to run twice.
--
-- The rules now:
--   - Any live staff member adds a photo to any note that exists (the same people who may add a note: everyone signed in).
--     No author check and no time window.
--   - At most 3 photos a note in total, whoever adds them. add_car_note_photo counts under the note's row lock, so two
--     people listing at once take turns and the third photo is the last (proved by scripts/check-car-note-files.mjs).
--   - Each person still adds at most 20 car-note files a yard day (the file guard counts their files in the bucket).
--   - Each person may leave at most 1 unlisted file of today (yard time) in a note's folder (an upload whose listing
--     failed): with it, they can still retry once. This replaces the old cap of 4 files a folder, which anyone could now
--     fill to block a note for everyone. Only today's count, because only managers may delete a file, so a groomer's or
--     sales person's own clean-up of a failed upload does nothing: the block ends at yard midnight, and the 20-a-day cap
--     still bounds the bucket. A folder gains at most 3 listed photos plus 2 files a person a day.
--   - Each photo row records who added it (added_by), back-filled from the note's author: before this only the author
--     could add one. car_notes_for gives their names, in photo order.
--   - Reading and deleting are unchanged: live staff read every note and photo, and managers, general managers and the
--     admin delete notes and files. Storage objects are never deleted here.
--
-- The upload policy (private.car_note_upload_ok), the file guard trigger (private.car_note_file_guard) and
-- add_car_note_photo agree: a file goes in only for a note that exists, from live staff, and is listed only by the person
-- who uploaded it. The upload policy keeps its name ("the author uploads car note photos": renaming it needs the owner of
-- storage.objects, which migrations are not) and its definition (it calls the function, which now says who may upload).
-- Functions replaced in place keep their oid and grants, so the trigger and private.car_notes_on() are untouched.

-- Applied while people use the board: wait at most 5 seconds for a lock, then fail (and apply again).
set local lock_timeout = '5s';

-- 1. Who added each photo. Every photo so far was added by its note's author.
alter table public.car_note_photos add column added_by uuid references public.staff (id);
update public.car_note_photos p set added_by = n.created_by from public.car_notes n where n.id = p.note_id;
alter table public.car_note_photos alter column added_by set not null;
create index car_note_photos_added_by on public.car_note_photos (added_by);

-- 2. The upload policy's check, before the file is written: the exact <note id>/<random id>.jpg name the app makes, a
-- note that exists, the caller live staff, the note with fewer than 3 listed photos, the caller with no more than 1
-- unlisted file of their own from today in its folder, and fewer than 20 files today. A first filter only: the file
-- guard below checks again, under a lock, as the row is written.
create or replace function private.car_note_upload_ok(p_name text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  v_note uuid;
  v_me text := (select auth.uid())::text;
begin
  if p_name is null or p_name !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$' then
    return false;
  end if;
  v_note := split_part(p_name, '/', 1)::uuid;
  return private.car_notes_on()
    and private.my_role() is not null
    and exists (select 1 from public.car_notes n where n.id = v_note)
    and (select count(*) from public.car_note_photos p where p.note_id = v_note) < 3
    and (select count(*) from storage.objects o where o.bucket_id = 'car-note-photos' and o.name like v_note::text || '/%'
         and coalesce(to_jsonb(o) ->> 'owner_id', to_jsonb(o) ->> 'owner') = v_me
         and o.created_at >= (private.yard_today()::timestamp at time zone 'Pacific/Auckland')
         and not exists (select 1 from public.car_note_photos p where p.path = o.name)) < 2
    and (select count(*) from storage.objects o where o.bucket_id = 'car-note-photos'
         and coalesce(to_jsonb(o) ->> 'owner_id', to_jsonb(o) ->> 'owner') = v_me
         and o.created_at >= (private.yard_today()::timestamp at time zone 'Pacific/Auckland')) < 20;
end $$;

-- 3. The file guard, as in 20261212000000_remove_switches.sql with the author check and the window gone. The owner is
-- whoever uploads (owner and owner_id must agree when both are there), and must be staff and turned on.
create or replace function private.car_note_file_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_note uuid;
  v_owner text;
  v_active boolean;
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
  v_owner := coalesce(v_new ->> 'owner_id', v_new ->> 'owner');
  if v_owner is null or v_owner is distinct from coalesce(v_new ->> 'owner', v_owner)
     or not exists (select 1 from public.car_notes n where n.id = v_note) then
    raise exception 'That photo is not valid.' using errcode = '42501';
  end if;
  select s.active into v_active from public.staff s where s.id::text = v_owner;
  if v_active is null then
    raise exception 'That photo is not valid.' using errcode = '42501';
  end if;
  if not v_active then
    raise exception 'This login is turned off. Ask Tracy or RJ.' using errcode = '42501';
  end if;
  -- One upload at a time for each person too, for their counts below.
  perform pg_advisory_xact_lock(hashtextextended('car_note_files_by:' || v_owner, 0));
  if (select count(*) from public.car_note_photos p where p.note_id = v_note) >= 3 then
    raise exception 'Up to 3 photos a note.' using errcode = '42501';
  end if;
  -- Unlisted files of the owner's from today only: they can't delete their own, so the block ends at yard midnight.
  if (select count(*) from storage.objects o where o.bucket_id = 'car-note-photos' and o.name like v_note::text || '/%'
      and coalesce(to_jsonb(o) ->> 'owner_id', to_jsonb(o) ->> 'owner') = v_owner
      and o.created_at >= (private.yard_today()::timestamp at time zone 'Pacific/Auckland')
      and not exists (select 1 from public.car_note_photos p where p.path = o.name)) >= 2 then
    raise exception 'Two of your photos for this note didn''t finish today. Try again tomorrow or ask a manager.' using errcode = '42501';
  end if;
  if (select count(*) from storage.objects o where o.bucket_id = 'car-note-photos'
      and coalesce(to_jsonb(o) ->> 'owner_id', to_jsonb(o) ->> 'owner') = v_owner
      and o.created_at >= (private.yard_today()::timestamp at time zone 'Pacific/Auckland')) >= 20 then
    raise exception 'That''s 20 car note photos for today. You can add more tomorrow.' using errcode = '42501';
  end if;
  return new;
end $$;

-- 4. Lists an uploaded photo on a note: any live staff member, on any note, at most 3 a note, and only a file the caller
-- uploaded that is really in the bucket under that note's folder. Records who added it.
create or replace function public.add_car_note_photo(p_note uuid, p_path text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
begin
  perform private.check_car_notes_on();
  -- The row lock makes two listings at once take turns, so the count below can't be beaten.
  perform 1 from public.car_notes where id = p_note for update;
  if not found then raise exception 'Unknown note.'; end if;
  if p_path is null or left(p_path, 37) <> p_note::text || '/'
     or p_path !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$' then
    raise exception 'That photo is not valid.';
  end if;
  if exists (select 1 from public.car_note_photos where path = p_path) then
    raise exception 'That photo is already on the note.';
  end if;
  if (select count(*) from public.car_note_photos where note_id = p_note) >= 3 then raise exception 'Up to 3 photos a note.'; end if;
  if not exists (select 1 from storage.objects o where o.bucket_id = 'car-note-photos' and o.name = p_path
                 and coalesce(to_jsonb(o) ->> 'owner_id', to_jsonb(o) ->> 'owner') = me.id::text) then
    raise exception 'That photo is not valid.';
  end if;
  insert into public.car_note_photos (note_id, path, added_by) values (p_note, p_path, me.id);
end $$;

-- 5. A car's notes, as before, plus photo_added_by: who added each photo, in the same order as photo_paths (the admin's
-- name carries " (KP)", like author_name). mine: the caller wrote the note. A new column changes the result type, so the
-- function is dropped and made again, with its grants.
drop function public.car_notes_for(text);
create function public.car_notes_for(p_rego text)
returns table (id uuid, body text, author_name text, created_at timestamptz, mine boolean, photo_paths text[], photo_added_by text[])
language sql stable security definer set search_path = '' as $$
  select n.id, n.body,
         case when s.role = 'admin' then s.name || ' (KP)' else s.name end,
         n.created_at,
         n.created_by = (select auth.uid()),
         array(select p.path from public.car_note_photos p where p.note_id = n.id order by p.created_at, p.path),
         array(select case when a.role = 'admin' then a.name || ' (KP)' else a.name end
               from public.car_note_photos p join public.staff a on a.id = p.added_by
               where p.note_id = n.id order by p.created_at, p.path)
  from public.car_notes n
  join public.staff s on s.id = n.created_by
  where (select private.is_staff())
    and (select private.car_notes_on())
    and n.rego = upper(trim(p_rego))
  order by n.created_at desc, n.id;
$$;
revoke execute on function public.car_notes_for(text) from public, anon, service_role;
grant execute on function public.car_notes_for(text) to authenticated;
