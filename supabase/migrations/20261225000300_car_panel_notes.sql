-- Phase 38, slice 2b: every note and photo of a car in one list (docs/handoffs/phase-38.md). Needs
-- 20261225000100_pause_handover.sql applied first. Pure ASCII. Not written to run twice. Read functions only, plus the
-- Photo column: nothing is copied or moved, so a deleted note or photo leaves every list at once.
--
-- public.car_panel_notes(p_rego): the car's notes of every kind, newest first. source says which:
--   'car'       a car note, with its photos (bucket car-note-photos). id is the note's, for delete_car_note.
--   'finish'    a finished job with a finish note or photos (bucket job-photos, deleted one at a time by path with
--               delete_task_photo). id is the job's.
--   'handover'  a handover note. id is the job's. It has no photos.
-- job_type and job_id are null for a car note. body is null for a finished job with photos and no note. The author is
-- whoever wrote it: "Karlos (KP)" to the admin and "Office" to everyone else when that is the admin, as car_notes_for.
-- Jobs are found by tasks.rego, which edit_car moves to the new rego when a stock car gets one, so its job notes and
-- photos follow it.
-- public.car_panel_latest(): for the Cars page, one row for each car with any: its newest note of any kind (with its
-- source, job type and author), its newest photo (path and bucket) and how many photos it has. The cars on the board and
-- those picked up in the last 30 days, as car_notes_latest.
-- public.set_car_columns also takes 'photo'.
-- Both reads return nothing to anyone who isn't active staff, and car_notes_for and car_notes_latest stay for older apps.
--
-- Step 0 (read-only, before applying; all must be true):
--   select to_regprocedure('public.car_panel_notes(text)') is null
--       and to_regprocedure('public.car_panel_latest()') is null as free,
--     to_regclass('public.task_handovers') is not null as pause_ready,
--     position('mechanic' in pg_get_functiondef('public.set_car_columns(text[])'::regprocedure)) > 0 as mechanic;
--
-- Rollback (one transaction, after rolling back the app):
--   drop function public.car_panel_notes(text), public.car_panel_latest();
--   drop view private.car_panel;
--   drop function private.shown_name(public.staff);
--   update public.staff_prefs set car_columns = array_remove(car_columns, 'photo') where 'photo' = any (car_columns)
--     and cardinality(car_columns) > 1;
--   delete from public.staff_prefs where car_columns = array['photo'];
--   run the create function public.set_car_columns from 20261222000100_cars.sql as create or replace, with 'mechanic'
--     added to its role list;
--   delete from supabase_migrations.schema_migrations where name = 'car_panel_notes';

set local lock_timeout = '5s';

-- A name as the person asking may see it (Phase 26), as car_notes_for has it inline.
create function private.shown_name(s public.staff) returns text
language sql stable set search_path = '' as $$
  select case when s.role <> 'admin' then s.name
              when (select private.my_role()) = 'admin' then s.name || ' (KP)'
              else 'Office' end;
$$;

-- One row for each note, with its photos as a list. Read only through the two functions below.
create view private.car_panel as
  select n.rego, 'car'::text as source, n.id, null::uuid as job_id, null::public.task_type as job_type, n.body,
    n.created_by as author_id, n.created_at as at
  from public.car_notes n
  where private.car_notes_on()
  union all
  select t.rego, 'finish', t.id, t.id, t.type, t.finish_note, t.assigned_to, t.finished_at
  from public.tasks t
  where t.status = 'done' and t.rego is not null
    and (t.finish_note is not null or exists (select 1 from public.task_photos p where p.task_id = t.id))
  union all
  select t.rego, 'handover', t.id, t.id, t.type, h.note, h.by_id, h.at
  from public.task_handovers h
  join public.tasks t on t.id = h.task_id
  where h.note is not null and t.rego is not null;
revoke all on private.car_panel from public, anon, authenticated, service_role;
revoke all on function private.shown_name(public.staff) from public, anon, authenticated, service_role;

create function public.car_panel_notes(p_rego text)
returns table (source text, id uuid, job_id uuid, job_type public.task_type, body text, author_name text, mine boolean,
  at timestamptz, photo_paths text[], photo_added_by text[])
language sql stable security definer set search_path = '' as $$
  select n.source, n.id, n.job_id, n.job_type, n.body, private.shown_name(s), n.author_id = (select auth.uid()), n.at,
    coalesce(ph.paths, '{}'), coalesce(ph.names, '{}')
  from private.car_panel n
  left join public.staff s on s.id = n.author_id
  left join lateral (
    select array_agg(p.path order by p.at, p.path) as paths, array_agg(private.shown_name(a) order by p.at, p.path) as names
    from (select c.path, c.added_by as by_id, c.created_at as at from public.car_note_photos c
          where n.source = 'car' and c.note_id = n.id
          union all
          select t.path, t.uploaded_by, t.uploaded_at from public.task_photos t
          where n.source = 'finish' and t.task_id = n.id) p
    join public.staff a on a.id = p.by_id
  ) ph on true
  where (select private.is_staff()) and n.rego = upper(trim(p_rego))
  order by n.at desc, n.source, n.id;
$$;

create function public.car_panel_latest()
returns table (rego text, source text, job_type public.task_type, body text, author_name text, at timestamptz,
  photo_path text, photo_bucket text, photo_count integer)
language sql stable security definer set search_path = '' as $$
  with shown as (
    select c.rego from public.cars c
    where (select private.is_staff()) and (c.picked_up_at is null or c.picked_up_at > now() - interval '30 days')
  ), note as (
    select distinct on (n.rego) n.* from private.car_panel n join shown on shown.rego = n.rego
    where n.body is not null
    order by n.rego, n.at desc, n.source, n.id desc
  ), photo as (
    select n.rego, 'car-note-photos' as bucket, p.path, p.created_at as at
    from public.car_notes n join public.car_note_photos p on p.note_id = n.id
    where (select private.car_notes_on())
    union all
    select t.rego, 'job-photos', p.path, p.uploaded_at
    from public.tasks t join public.task_photos p on p.task_id = t.id
    where t.status = 'done'
  ), newest_photo as (
    select distinct on (p.rego) p.rego, p.path, p.bucket, count(*) over (partition by p.rego)::integer as photos
    from photo p join shown on shown.rego = p.rego
    order by p.rego, p.at desc, p.path desc
  )
  select shown.rego, note.source, note.job_type, note.body, private.shown_name(s), note.at,
    newest_photo.path, newest_photo.bucket, coalesce(newest_photo.photos, 0)
  from shown
  left join note on note.rego = shown.rego
  left join public.staff s on s.id = note.author_id
  left join newest_photo on newest_photo.rego = shown.rego
  where note.rego is not null or newest_photo.rego is not null
  order by shown.rego;
$$;
revoke execute on function public.car_panel_notes(text), public.car_panel_latest()
  from public, anon, authenticated, service_role;
grant execute on function public.car_panel_notes(text), public.car_panel_latest() to authenticated;

-- As 20261222000100_cars.sql (with the mechanic 20261223000200_departments.sql added), plus 'photo'.
create or replace function public.set_car_columns(p_columns text[]) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
begin
  if me.role not in ('groomer', 'mechanic', 'sales', 'team_manager', 'manager', 'gm', 'admin') then perform private.deny(); end if;
  if coalesce(cardinality(p_columns), 0) = 0 then raise exception 'Pick at least one column.' using errcode = '22023'; end if;
  if array_ndims(p_columns) <> 1 then raise exception 'Send the columns as one list.' using errcode = '22023'; end if;
  if exists (select 1 from unnest(p_columns) c
             where c is null or c not in ('rego', 'stock', 'colour', 'model', 'body', 'status', 'notes', 'photo', 'where',
                            'changed')) then
    raise exception 'That column isn''t on the Cars page.' using errcode = '22023';
  end if;
  if cardinality(p_columns) <> (select count(distinct c) from unnest(p_columns) c) then
    raise exception 'Each column can be picked once.' using errcode = '22023';
  end if;
  insert into public.staff_prefs (staff_id, car_columns) values (me.id, p_columns)
  on conflict (staff_id) do update set car_columns = excluded.car_columns;
end $$;
