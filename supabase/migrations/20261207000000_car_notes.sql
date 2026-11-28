-- Phase 16: damage notes on cars, with photos ("dent on rear door", "scratch on bonnet"), so they can go to the
-- mechanic. A new kind of note, separate from the one-line note typed when a car is moved, added or removed. Anyone
-- signed in adds one to a car in the yard; its author adds up to 3 photos within 15 minutes of writing it; nobody edits
-- one; a manager, general manager or the admin deletes one. Not written to run twice.
--
-- Switched off by default (private.settings.car_notes): while off, car_notes_for and the storage read policy show
-- nothing, and every write function and storage policy refuses. Karlos turns it on with one approved statement:
--   update private.settings set car_notes = true;
--
-- The car key is the rego, the same key the cars table and the car history (task_log.rego) use. It is not a foreign
-- key, so a note stays with the car's history after the car leaves the yard, and is there again if the rego comes back.
--
-- Reads go through car_notes_for only (row-level security on, no policies, no select granted), like feedback: one call
-- gives the notes with the author's name and the photo paths in a fixed order, and nothing shows while switched off.
-- The photo files are read with signed links, which need only the storage read policy below.
--
-- Not in the supabase_realtime publication, and no task_log row: the app loads a car's notes when it opens the car and
-- after each change. Not touched by reset_demo: demo mode is still on while the board holds real data, so a reset must
-- never take a real damage record with it.
--
-- Files: delete_car_note removes the rows and returns every file in the note's folder (listed or not), and the app then
-- deletes those files (the storage delete policy lets the same roles). A note's folder holds at most 4 files (3 photos
-- and one retry), uploaded within the window.
--
-- The storage policies below are checked before a file is written (and for a signed upload link only when the link is
-- made), so they are a first filter only. The file guard trigger in 20261207000100_car_note_file_guard.sql re-checks
-- every rule as the row is written, and is what enforces the limits. Car notes count as on only while that trigger is in
-- place and the bucket is as designed (private.car_notes_on), so otherwise the feature stays off whatever the switch says.

set local lock_timeout = '5s';

-- The switch. Off until the paid Supabase plan (the free plan has 1 GB of file storage).
alter table private.settings add column car_notes boolean not null default false;

-- Car notes are on: the switch is on; the file guard trigger (next migration) is on storage.objects, enabled, and of its
-- kind (tgtype 23: for each row, before insert or update); and the bucket is as designed (private, 2 MB, JPEG only, no
-- versioning, no lifecycle rules). Versioning and lifecycle are read through to_jsonb, so a Storage version without those
-- columns counts them as off. Anything else, or anything missing, reads as off; it never raises.
create function private.car_notes_on() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select s.car_notes from private.settings s), false)
     and exists (select 1 from pg_catalog.pg_trigger t
                 where t.tgrelid = to_regclass('storage.objects') and t.tgname = 'car_note_file_guard'
                   and t.tgenabled in ('O', 'A') and t.tgtype = 23
                   and t.tgfoid = to_regprocedure('private.car_note_file_guard()'))
     and exists (select 1 from storage.buckets b
                 where b.id = 'car-note-photos' and b.public is false and b.file_size_limit = 2097152
                   and b.allowed_mime_types = array['image/jpeg']
                   and coalesce(to_jsonb(b) ->> 'versioning_status', 'DISABLED') = 'DISABLED'
                   and to_jsonb(b) ->> 'lifecycle_configuration' is null);
$$;

-- For the app: whether to show car notes (null for anyone who isn't signed-in staff).
create function public.car_notes_enabled() returns boolean
language sql stable security definer set search_path = '' as $$
  select private.car_notes_on() where (select private.is_staff());
$$;

-- For the write functions: refuses while car notes are switched off.
create function private.check_car_notes_on() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.car_notes_on() then
    raise exception 'Car notes aren''t switched on yet.';
  end if;
end $$;

create table public.car_notes (
  -- Random (v4, gen_random_uuid).
  id uuid primary key default gen_random_uuid(),
  -- Not a foreign key (see the top): the note outlives the cars row.
  rego text not null check (rego ~ '^[A-Z0-9]{1,8}$'),
  body text not null check (length(body) between 1 and 200),
  -- No "on delete": a staff row is never deleted once it has history.
  created_by uuid not null references public.staff (id),
  created_at timestamptz not null default now()
);
create index car_notes_rego on public.car_notes (rego, created_at);
create index car_notes_created_by on public.car_notes (created_by, created_at);

create table public.car_note_photos (
  id uuid primary key default gen_random_uuid(),
  note_id uuid not null references public.car_notes (id) on delete cascade,
  -- <note id>/<random id>.jpg, the file's name in the car-note-photos bucket.
  path text not null unique check (path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$'),
  created_at timestamptz not null default now(),
  -- The file is in its own note's folder.
  constraint car_note_photos_own_folder check (left(path, 37) = note_id::text || '/')
);
create index car_note_photos_note_id on public.car_note_photos (note_id);

revoke all on public.car_notes, public.car_note_photos from public, anon, authenticated;
-- For a later clean-up job (service role, which bypasses row-level security): it reads, and writes nothing.
revoke all on public.car_notes, public.car_note_photos from service_role;
grant select on public.car_notes, public.car_note_photos to service_role;
alter table public.car_notes enable row level security;
alter table public.car_note_photos enable row level security;

-- Private, JPEG only, 2 MB at most (the app sends 1600px JPEGs, usually under 1 MB). On conflict this keeps a bucket
-- that is already there, whatever its limits; car_notes_on() then reads off unless they are exactly these.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('car-note-photos', 'car-note-photos', false, 2097152, array['image/jpeg'])
on conflict (id) do nothing;

-- The upload policy. Car notes switched on; the exact <note id>/<random id>.jpg name the app makes; the caller is live
-- staff and wrote that note in the last 15 minutes; the note has fewer than 3 listed photos, its folder fewer than 4
-- files (so a file left by a failed listing doesn't block a retry, and the folder can't grow), and the caller fewer than
-- 20 files in the bucket this yard day. The same shape as private.photo_upload_ok for job photos.
-- This is checked before the file is written, so on its own it can be raced or outlived (a signed upload link is checked
-- only when it is made). The file guard trigger in the next migration checks again, under a lock, as the row is
-- written: it is what enforces these limits.
-- ponytail: the daily count scans the bucket's rows; index the owner if the bucket grows large.
create function private.car_note_upload_ok(p_name text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  v_note uuid;
begin
  if p_name is null or p_name !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$' then
    return false;
  end if;
  v_note := split_part(p_name, '/', 1)::uuid;
  return private.car_notes_on()
    and private.my_role() is not null
    and exists (select 1 from public.car_notes n where n.id = v_note and n.created_by = (select auth.uid())
                and n.created_at > now() - interval '15 minutes')
    and (select count(*) from public.car_note_photos p where p.note_id = v_note) < 3
    and (select count(*) from storage.objects o where o.bucket_id = 'car-note-photos' and o.name like v_note::text || '/%') < 4
    and (select count(*) from storage.objects o where o.bucket_id = 'car-note-photos'
         and coalesce(to_jsonb(o) ->> 'owner_id', to_jsonb(o) ->> 'owner') = (select auth.uid())::text
         and o.created_at >= (private.yard_today()::timestamp at time zone 'Pacific/Auckland')) < 20;
end $$;

create policy "staff read car note photos" on storage.objects for select to authenticated
  using (bucket_id = 'car-note-photos' and coalesce((select public.car_notes_enabled()), false));
create policy "the author uploads car note photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'car-note-photos' and private.car_note_upload_ok(name));
create policy "managers delete car note photos" on storage.objects for delete to authenticated
  using (bucket_id = 'car-note-photos' and coalesce((select public.car_notes_enabled()), false)
         and (select private.my_role()) in ('manager', 'gm', 'admin'));
-- No update policy: a photo can't be swapped for another once it's up.

-- Adds a damage note to a car in the yard. Text cleaned like the car note (control characters and new lines become
-- spaces, at most 200 characters), then blank and invisible characters trimmed off both ends, and blank is refused. At
-- most 30 a person a yard day, counted from the notes under a per-person lock. Returns the new note's id.
create function public.add_car_note(p_rego text, p_body text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  v_rego text := upper(trim(p_rego));
  v_body text;
  v_id uuid;
begin
  perform private.check_car_notes_on();
  v_body := private.clean_feedback_text(private.clean_note(p_body));
  if not exists (select 1 from public.cars where rego = v_rego) then
    raise exception 'Unknown car: %', coalesce(v_rego, '');
  end if;
  perform pg_advisory_xact_lock(hashtextextended('car_notes:' || me.id::text, 0));
  if (select count(*) from public.car_notes n where n.created_by = me.id
      and n.created_at >= (private.yard_today()::timestamp at time zone 'Pacific/Auckland')) >= 30 then
    raise exception 'That''s 30 car notes for today. You can add more tomorrow.';
  end if;
  insert into public.car_notes (rego, body, created_by) values (v_rego, v_body, me.id) returning id into v_id;
  return v_id;
end $$;

-- Lists an uploaded photo on a note. Only the note's author, within 15 minutes of writing it, at most 3 a note, and
-- only a file that is really in the bucket under that note's folder.
create function public.add_car_note_photo(p_note uuid, p_path text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  n public.car_notes;
begin
  perform private.check_car_notes_on();
  -- The row lock makes two uploads at once take turns, so the count below can't be beaten.
  select * into n from public.car_notes where id = p_note for update;
  if not found then raise exception 'Unknown note.'; end if;
  if n.created_by <> me.id then raise exception 'Only the person who wrote the note can add its photos.'; end if;
  if n.created_at <= now() - interval '15 minutes' then
    raise exception 'Photos can be added for 15 minutes after the note is written.';
  end if;
  if p_path is null or left(p_path, 37) <> p_note::text || '/'
     or p_path !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$' then
    raise exception 'That photo is not valid.';
  end if;
  if exists (select 1 from public.car_note_photos where path = p_path) then
    raise exception 'That photo is already on the note.';
  end if;
  if (select count(*) from public.car_note_photos where note_id = p_note) >= 3 then raise exception 'Up to 3 photos a note.'; end if;
  if not exists (select 1 from storage.objects where bucket_id = 'car-note-photos' and name = p_path) then
    raise exception 'That photo is not valid.';
  end if;
  insert into public.car_note_photos (note_id, path) values (p_note, p_path);
end $$;

-- Deletes a note and its photo rows (managers, general managers and the admin). Returns every file in the note's
-- folder, listed or not, so the app can delete the files and any leftovers.
create function public.delete_car_note(p_note uuid) returns text[]
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  v_paths text[];
begin
  perform private.check_car_notes_on();
  if me.role not in ('manager', 'gm', 'admin') then perform private.deny(); end if;
  perform 1 from public.car_notes where id = p_note for update;
  if not found then raise exception 'Unknown note.'; end if;
  -- The file guard takes this lock for each upload into the folder: an upload still being written finishes first (and
  -- is in the list), and one that comes after finds the note gone.
  perform pg_advisory_xact_lock(hashtextextended('car_note_files:' || p_note::text, 0));
  v_paths := array(select o.name from storage.objects o where o.bucket_id = 'car-note-photos' and o.name like p_note::text || '/%'
                   order by o.created_at, o.name);
  delete from public.car_notes where id = p_note;
  return v_paths;
end $$;

-- A car's notes, newest first, for live staff while car notes are switched on (nothing otherwise). author_name follows
-- displayName in src/domain/permissions.ts: the admin's carries " (KP)". mine: the caller wrote it (only the author adds
-- photos). photo_paths: the listed photos, oldest first, '{}' for none.
create function public.car_notes_for(p_rego text)
returns table (id uuid, body text, author_name text, created_at timestamptz, mine boolean, photo_paths text[])
language sql stable security definer set search_path = '' as $$
  select n.id, n.body,
         case when s.role = 'admin' then s.name || ' (KP)' else s.name end,
         n.created_at,
         n.created_by = (select auth.uid()),
         array(select p.path from public.car_note_photos p where p.note_id = n.id order by p.created_at, p.path)
  from public.car_notes n
  join public.staff s on s.id = n.created_by
  where (select private.is_staff())
    and (select private.car_notes_on())
    and n.rego = upper(trim(p_rego))
  order by n.created_at desc, n.id;
$$;

-- The service role too: these are for signed-in staff only.
revoke execute on function private.car_notes_on() from public, anon, authenticated, service_role;
revoke execute on function private.check_car_notes_on() from public, anon, authenticated, service_role;
revoke execute on function private.car_note_upload_ok(text) from public, anon, service_role;
revoke execute on function public.car_notes_enabled() from public, anon, service_role;
revoke execute on function public.add_car_note(text, text) from public, anon, service_role;
revoke execute on function public.add_car_note_photo(uuid, text) from public, anon, service_role;
revoke execute on function public.delete_car_note(uuid) from public, anon, service_role;
revoke execute on function public.car_notes_for(text) from public, anon, service_role;
-- The upload policy runs as the caller, so it needs this one (the private schema isn't served by the API).
grant execute on function private.car_note_upload_ok(text) to authenticated;
grant execute on function public.car_notes_enabled() to authenticated;
grant execute on function public.add_car_note(text, text) to authenticated;
grant execute on function public.add_car_note_photo(uuid, text) to authenticated;
grant execute on function public.delete_car_note(uuid) to authenticated;
grant execute on function public.car_notes_for(text) to authenticated;
