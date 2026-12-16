-- Phase 37, slice 4a: blocks on a yard's layout (docs/handoffs/phase-37.md). Needs 20261223000200_departments.sql
-- applied first. Pure ASCII. Not written to run twice. Only adds: no car, yard, section or bay row changes.
--
-- 1. public.yard_blocks: roads, footpaths, buildings and fences, drawing only. Each is a box (no turning) inside the
--    square -10000 to 10000 that sections start in, at least 4 wide and 4 high, with an optional name of 1 to 20
--    characters from the bay names' set (A to Z, the Maori macron vowels, 0 to 9, spaces and hyphens). Nothing stops
--    two blocks, or a block and a bay, overlapping. Staff read it; only save_yard_layout writes it. Not in the
--    Realtime publication: screens reload on the save's yard_edited row, as they do for bays.
-- 2. save_yard_layout(p_yard, p_name, p_sections, p_slots, p_blocks) saves the yard and replaces its blocks with
--    p_blocks: [{id, kind, name, x, y, w, h}], at most 200. It calls the 4-argument save_yard_layout for everything
--    else, so every rule and refusal of that one holds. The 4-argument one is not changed: the app from before this
--    release still saves through it and never touches a block. p_blocks has no default, so a call names one function
--    or the other and is never ambiguous; null p_blocks is refused (it must never wipe a yard's blocks).
--    Refused, all P0001: 'That layout is not valid.' (not a list, over 65536 bytes, a missing or repeated id, another
--    yard's block, an element that is not an object, an unknown kind, a missing number), 'A yard can have at most 200 blocks.', 'A block is too small.',
--    'A block is too far out.', 'A block name can be at most 20 characters.', 'Block names can only have letters,
--    numbers, spaces and hyphens.'.
-- 3. private.yard_snapshot (the layout history) adds "blocks": [{id, kind, name, x, y, w, h}, ...] by id. A history row
--    from before this has no "blocks" key: read that as none. A full yard's 200 blocks add at most about 35 kB to a
--    snapshot.
-- 4. Sample data (local stack only; never run on live, and nothing here calls it): private.seed_cars() has 20 cars
--    (the 11 from before, unchanged, and 9 more: per-yard, every status, two in no yard) and private.seed_tasks() adds
--    four jobs in progress (49 jobs, was 45), made again as create or replace so their security settings and grants
--    stay. See section 4 at the end of this file.
--
-- Step 0 (read-only, before applying; all four must be true):
--   select to_regclass('public.yard_blocks') is null as free,
--     (select count(*) from pg_proc where proname = 'save_yard_layout' and pronamespace = 'public'::regnamespace) = 1 as one_save,
--     (select prosrc like '%''mechanic''%' from pg_proc where oid = 'public.save_yard_layout(text,text,jsonb,jsonb)'::regprocedure) as mechanic,
--     to_regprocedure('private.yard_snapshot(text)') is not null as snapshot;
--
-- Rollback (one transaction, after rolling back the app; every block is lost, and history rows keep a "blocks" key
-- that the old app ignores):
--   set local lock_timeout = '5s';
--   drop function public.save_yard_layout(text, text, jsonb, jsonb, jsonb);
--   run the create function private.yard_snapshot from 20261216000000_bay_names.sql as create or replace;
--   drop table public.yard_blocks;
--   run the create or replace function private.seed_cars() from 20261222000100_cars.sql and private.seed_tasks() from
--     20261202000000_two_yards.sql again (the sample data goes back to 11 cars and 45 jobs; only matters on the local
--     stack and test copies);
--   delete from supabase_migrations.schema_migrations where name = 'yard_blocks';

-- Applied while people use the board: wait at most 5 seconds for a table lock, then fail (and apply again).
set local lock_timeout = '5s';

-- 1. The table. It refuses what breaks the rules even if a later function forgets them. ------------------------------
create table public.yard_blocks (
  id uuid primary key,
  yard_id text not null references public.yards (id) on delete cascade,
  kind text not null check (kind in ('road', 'footpath', 'building', 'fence')),
  name text check (length(name) between 1 and 20 and name = trim(name)
                   and name ~ ('^[A-Za-z0-9 ' || chr(256) || chr(274) || chr(298) || chr(332) || chr(362)
                               || chr(257) || chr(275) || chr(299) || chr(333) || chr(363) || '-]+$')),
  x integer not null check (x >= -10000),
  y integer not null check (y >= -10000),
  w integer not null check (w >= 4),
  h integer not null check (h >= 4),
  constraint yard_blocks_inside check (x::bigint + w <= 10000 and y::bigint + h <= 10000)
);
create index yard_blocks_yard_id on public.yard_blocks (yard_id);
comment on table public.yard_blocks is
  'Phase 37: roads, footpaths, buildings and fences drawn under the bays. Written only by save_yard_layout.';
alter table public.yard_blocks enable row level security;
create policy "staff can read" on public.yard_blocks for select to authenticated using ((select private.is_staff()));
revoke all on public.yard_blocks from public, anon, authenticated, service_role;
grant select on public.yard_blocks to authenticated;

-- 2. The snapshot, as 20261216000000_bay_names.sql plus "blocks". create or replace keeps it without grants. ---------
create or replace function private.yard_snapshot(p_yard text) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'yard', (select y.name from public.yards y where y.id = p_yard),
    'sections', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'letter', s.prefix,
                                             'rows', s.row_count, 'perRow', s.bays_per_row, 'facing', s.facing,
                                             'x', s.x, 'y', s.y) order by s.id)
                          from public.sections s where s.yard_id = p_yard), '[]'::jsonb),
    'bays', coalesce((select jsonb_object_agg(b.code, b.name) from public.slots b where b.yard_id = p_yard), '{}'::jsonb),
    'blocks', coalesce((select jsonb_agg(to_jsonb(k) - 'yard_id' order by k.id)
                        from public.yard_blocks k where k.yard_id = p_yard), '[]'::jsonb));
$$;

-- 3. Saving a yard with its blocks. -----------------------------------------------------------------------------------
create function public.save_yard_layout(p_yard text, p_name text, p_sections jsonb, p_slots jsonb, p_blocks jsonb)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  v_chars text := '^[A-Za-z0-9 ' || chr(256) || chr(274) || chr(298) || chr(332) || chr(362)
                  || chr(257) || chr(275) || chr(299) || chr(333) || chr(363) || '-]+$';
  v_before jsonb;
  v_after jsonb;
  v_log bigint;
  b record;
begin
  if me.role not in ('groomer', 'mechanic', 'sales', 'team_manager', 'manager', 'gm', 'admin') then
    perform private.deny();
  end if;
  -- The request's size first, before anything in it is parsed (200 blocks within the rules are about 35 kB).
  if jsonb_typeof(p_blocks) is distinct from 'array' or octet_length(p_blocks::text) > 65536 then
    raise exception 'That layout is not valid.';
  end if;
  if jsonb_array_length(p_blocks) > 200 then raise exception 'A yard can have at most 200 blocks.'; end if;
  -- Every block is an object (a number or null in the list would show Postgres's own words further down).
  if exists (select 1 from jsonb_array_elements(p_blocks) e where jsonb_typeof(e) is distinct from 'object') then
    raise exception 'That layout is not valid.';
  end if;

  -- The 4-argument save's own lock, taken now so the "before" is read under it.
  perform 1 from public.yards where id = p_yard for update;
  v_before := private.yard_snapshot(p_yard);
  -- The yard, its sections and its bays, with every check, and the save's one yard_edited row. The sequence's last
  -- value in this session is that row: nothing that runs on a task_log insert writes another.
  perform public.save_yard_layout(p_yard, p_name, p_sections, p_slots);
  v_log := currval(pg_get_serial_sequence('public.task_log', 'id'));

  delete from public.yard_blocks where yard_id = p_yard;
  for b in
    select s.id, s.kind, nullif(trim(normalize(s.name, NFKC)), '') as name, s.x, s.y, s.w, s.h
    from jsonb_to_recordset(p_blocks) as s(id uuid, kind text, name text, x integer, y integer, w integer, h integer)
  loop
    if b.id is null or b.kind is null or b.kind not in ('road', 'footpath', 'building', 'fence')
       or b.x is null or b.y is null or b.w is null or b.h is null then
      raise exception 'That layout is not valid.';
    end if;
    if b.w < 4 or b.h < 4 then raise exception 'A block is too small.'; end if;
    if b.x < -10000 or b.y < -10000 or b.x::bigint + b.w > 10000 or b.y::bigint + b.h > 10000 then
      raise exception 'A block is too far out.';
    end if;
    if length(b.name) > 20 then raise exception 'A block name can be at most 20 characters.'; end if;
    if b.name !~ v_chars then
      raise exception 'Block names can only have letters, numbers, spaces and hyphens.';
    end if;
    -- An id already there is one sent twice, or another yard's block: nothing is written for it and the save is refused
    -- (the other yard's row is never touched).
    insert into public.yard_blocks (id, yard_id, kind, name, x, y, w, h)
    values (b.id, p_yard, b.kind, b.name, b.x, b.y, b.w, b.h)
    on conflict (id) do nothing;
    if not found then raise exception 'That layout is not valid.'; end if;
  end loop;

  -- One history entry per save: finish the one the 4-argument save made, or make it when only blocks changed.
  v_after := private.yard_snapshot(p_yard);
  if v_after is distinct from v_before then
    insert into public.yard_layout_changes (log_id, yard_id, before, after) values (v_log, p_yard, v_before, v_after)
    on conflict (log_id) do update set after = excluded.after;
    -- Keep this yard's newest 200, as the 4-argument save does.
    delete from public.yard_layout_changes c
    where c.yard_id = p_yard
      and c.log_id < (select k.log_id from public.yard_layout_changes k where k.yard_id = p_yard
                      order by k.log_id desc offset 199 limit 1);
  end if;
end $$;

revoke execute on function public.save_yard_layout(text, text, jsonb, jsonb, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.save_yard_layout(text, text, jsonb, jsonb, jsonb) to authenticated;

-- 4. Sample data (local stack only; never run on live, and nothing here calls it): per-yard sample cars. private.seed_cars()
-- and private.seed_tasks() are made again, as create or replace, so their grants and security settings stay. Every car
-- from 20261222000100_cars.sql keeps its rego, bay and details; nine are added: Moorhouse 10 cars in 22 bays and
-- St David St 8 in 12, two cars in no yard (with an away note), mixed makes. The jobs in progress (seed_tasks) make
-- Being groomed, Being serviced, Being filled and On the move; Needs service, Sold and Unavailable are stored. The
-- demo adds two stock cars to Moorhouse's L-2 and L-4 (src/data/seed.ts), so those two bays are left free here.
-- Same cars and jobs as CARS and sampleTasks() in src/data/seed.ts (src/data/demoStore.test.ts checks they match).
create or replace function private.seed_cars() returns void
language sql security definer set search_path = '' as $$
  insert into public.cars (rego, make, colour, yard_id, slot, status, new_or_used, sold_at, unavailable, away_note)
  select v.rego, v.make, v.colour, s.yard_id, s.code, v.status::public.car_status, v.new_or_used,
         case when v.sold then now() end, v.unavailable, v.away_note
  from (values
    ('GBA101', 'Toyota RAV4', 'White', 'moorhouse', 'L-1', 'ready', 'used', false, false, null),
    ('GBA202', 'Toyota Corolla', 'Red', 'moorhouse', 'M1-2', 'needs_groom', 'used', false, false, null),
    ('GBA303', 'Toyota Hilux', 'Black', 'moorhouse', 'R2-4', 'ready', 'used', true, false, null),
    ('GBA414', 'Toyota C-HR', 'White', 'moorhouse', 'L-3', 'ready', 'new', false, false, null),
    ('GBA525', 'Toyota Highlander', 'Grey', 'st-david', 'M2-3', 'needs_groom', 'used', false, true, null),
    ('GBB404', 'Toyota Yaris', 'Blue', 'moorhouse', 'M1-1', 'needs_groom', 'new', false, false, null),
    ('GBB505', 'Toyota Land Cruiser', 'Silver', 'moorhouse', 'R1-3', 'ready', 'used', false, false, null),
    ('GBB616', 'Toyota Prius', 'Silver', 'moorhouse', 'R2-2', 'needs_groom', 'used', false, false, null),
    ('GBC606', 'Toyota Camry', 'Grey', 'st-david', 'R1-2', 'ready', 'new', false, false, null),
    ('GBC727', 'Toyota Hiace', 'White', 'st-david', 'M1-1', 'needs_groom', 'used', true, false, null),
    ('GBC838', 'Toyota bZ4X', 'Blue', 'st-david', 'R1-5', 'needs_groom', 'new', false, false, null),
    ('GBD115', 'Ford Ranger', 'Black', 'moorhouse', 'M2-1', 'needs_service', 'used', false, false, null),
    ('GBE330', 'Hyundai Tucson', 'Green', 'moorhouse', 'R1-5', 'needs_groom', 'new', false, false, null),
    ('GBE441', 'Subaru Outback', 'Brown', 'moorhouse', 'R2-5', 'ready', 'used', false, true, null),
    ('GBC318', 'Mazda CX-5', 'Grey', 'st-david', 'M1-3', 'ready', 'new', false, false, null),
    ('GBC440', 'Kia Sportage', 'Blue', 'st-david', 'M2-1', 'needs_service', 'used', false, false, null),
    ('GBC612', 'Mitsubishi Outlander', 'Red', 'st-david', 'R1-4', 'ready', 'used', false, false, null),
    ('GBC700', 'Suzuki Swift', 'White', 'st-david', 'R1-1', 'ready', 'used', false, false, null),
    ('GBH404', 'Suzuki Swift', 'White', null, null, 'ready', 'used', false, false, 'Panel shop'),
    ('GBH515', 'Honda Jazz', 'Blue', null, null, 'needs_groom', 'new', false, false, 'Airport')
  ) v (rego, make, colour, yard_id, slot, status, new_or_used, sold, unavailable, away_note)
  left join public.slots s on s.yard_id = v.yard_id and s.code = v.slot;
$$;

-- The past week's jobs are as before; the four in progress are new, and the check at the end counts 49 jobs.
create or replace function private.seed_tasks() returns void
language plpgsql security definer set search_path = '' as $$
declare
  -- Same as TODAY_SPAN_MIN in src/data/seed.ts.
  v_squeeze double precision := least(1, extract(epoch from now() - private.nz_day_at(0, '00:00')) / (120 * 60));
begin
  -- The past week: (days ago, asked at, wait min, work min, type, priority, asked by, rego, done by min after asking, flag note).
  with history (days_ago, asked_at, wait_min, work_min, type, priority, asker, rego, due_min, note) as (values
    (6, '08:10', 8, 35, 'Groom car', null, 'Rosie', 'GBA202', null, null),
    (6, '09:05', 20, 25, 'Move to storage yard', 'medium', 'Tracy', 'GBB505', null, null),
    (6, '10:30', 12, 40, 'Customer pickup prep', 'high', 'Martin', 'GBA414', 90, null),
    (6, '13:15', 35, 20, 'Drop off for work', null, 'Kiz', 'GBC606', null, null),
    (6, '15:40', 10, 30, 'Groom car', 'low', 'Jean', 'GBB616', null, null),
    (5, '07:55', 5, 45, 'Groom car', 'high', 'RJ', 'GBA525', 60, null),
    (5, '08:40', 25, 15, 'Airport pickup', null, 'Tama', 'GBC727', null, null),
    (5, '09:20', 40, 30, 'Customer pickup prep', 'high', 'Rosie', 'GBA101', 45, null),
    (5, '11:00', 15, 35, 'Move to storage yard', 'medium', 'Tracy', 'GBA303', null, null),
    (5, '12:10', 18, 25, 'Groom car', null, 'Martin', 'GBB404', null, 'Car not where the map says. It was in row 2.'),
    (5, '14:30', 22, 40, 'Groom car', 'low', 'Kiz', 'GBC838', null, null),
    (5, '16:05', 8, 20, 'Other', null, 'Jean', 'GBA202', null, null),
    (4, '08:15', 10, 30, 'Groom car', null, 'Tama', 'GBA414', null, null),
    (4, '09:00', 30, 25, 'Move to storage yard', 'medium', 'Rosie', 'GBB616', null, null),
    (4, '10:45', 12, 45, 'Customer pickup prep', 'high', 'Tracy', 'GBC606', 120, null),
    (4, '11:30', 45, 20, 'Drop off for work', null, 'Martin', 'GBA525', 60, null),
    (4, '13:50', 15, 35, 'Groom car', null, 'Jean', 'GBB505', null, null),
    (4, '15:20', 20, 30, 'Airport pickup', 'high', 'RJ', 'GBC727', 90, null),
    (3, '08:05', 6, 40, 'Groom car', 'high', 'Kiz', 'GBA101', 60, null),
    (3, '09:10', 25, 20, 'Move to storage yard', 'low', 'Tama', 'GBA303', null, null),
    (3, '10:00', 35, 30, 'Customer pickup prep', null, 'Rosie', 'GBB404', 50, null),
    (3, '11:45', 10, 25, 'Groom car', 'medium', 'Tracy', 'GBC838', null, null),
    (3, '13:05', 20, 45, 'Groom car', null, 'Martin', 'GBA202', null, 'Scratch on the rear bumper, already there. Photo sent to Tracy.'),
    (3, '14:40', 15, 20, 'Other', 'low', 'Jean', 'GBB616', null, null),
    (3, '16:15', 8, 30, 'Drop off for work', null, 'Kiz', 'GBC606', null, null),
    (2, '07:50', 12, 35, 'Groom car', null, 'Rosie', 'GBA414', null, null),
    (2, '08:55', 18, 25, 'Move to storage yard', 'medium', 'RJ', 'GBB505', null, null),
    (2, '10:20', 10, 40, 'Customer pickup prep', 'high', 'Martin', 'GBA525', 75, null),
    (2, '12:00', 30, 20, 'Airport pickup', null, 'Tama', 'GBC727', null, null),
    (2, '13:30', 25, 35, 'Groom car', 'low', 'Jean', 'GBA101', null, null),
    (2, '15:10', 40, 25, 'Groom car', 'high', 'Tracy', 'GBA303', 45, null),
    (1, '08:20', 8, 30, 'Groom car', null, 'Kiz', 'GBB404', null, null),
    (1, '09:30', 15, 40, 'Customer pickup prep', 'high', 'Rosie', 'GBC838', 90, null),
    (1, '11:10', 22, 20, 'Move to storage yard', null, 'Tracy', 'GBA202', null, null),
    (1, '12:45', 35, 30, 'Groom car', 'medium', 'Martin', 'GBB616', null, null),
    (1, '14:00', 10, 25, 'Drop off for work', 'low', 'Tama', 'GBC606', null, null),
    (1, '15:30', 20, 35, 'Groom car', null, 'Jean', 'GBA414', null, null)
  ), charlie (days_ago, asked_at, wait_min, work_min, type, priority, asker, rego, due_min, note) as (values
    (3, '09:40', 10, 30, 'Groom car', null, 'Tama', 'GBA202', null, null),
    (2, '11:15', 15, 25, 'Move to storage yard', 'medium', 'Kiz', 'GBC727', 60, null),
    (1, '13:20', 12, 35, 'Groom car', 'low', 'Rosie', 'GBA525', null, null)
  ), timed as (
    select h.*, 'Eyad' as groomer, private.nz_day_at(h.days_ago, h.asked_at) as asked from history h
    union all
    select c.*, 'Charlie', private.nz_day_at(c.days_ago, c.asked_at) from charlie c
  )
  insert into public.tasks (type, details, rego, priority, done_by, created_by, assigned_to, created_at, status, started_at, finished_at, finish_note, flagged)
  select t.type::public.task_type, '', t.rego, t.priority::public.task_priority,
    t.asked + make_interval(mins => t.due_min), s.id, g.id, t.asked, 'done',
    t.asked + make_interval(mins => t.wait_min), t.asked + make_interval(mins => t.wait_min + t.work_min),
    t.note, t.note is not null
  from timed t
  join public.staff s on s.name = t.asker
  join public.staff g on g.name = t.groomer;

  -- Today: two jobs done and one low job from Jean waiting, all Eyad's; one queued for Charlie; one for Any groomer.
  insert into public.tasks (type, details, rego, priority, created_by, assigned_to, created_at, status, started_at, finished_at, finish_note)
  select v.type::public.task_type, v.details, v.rego, v.priority::public.task_priority, s.id, g.id,
    now() - v.asked_ago * v_squeeze * interval '1 minute', v.status::public.task_status,
    now() - v.started_ago * v_squeeze * interval '1 minute', now() - v.finished_ago * v_squeeze * interval '1 minute', v.note
  from (values
    ('Groom car', 'Front line for a test drive', 'GBA101', null, 'Rosie', 110, 'done', 100, 80, 'Tyres shined too.', 'Eyad'),
    ('Customer pickup prep', 'Hilux handover, keys at reception', 'GBA303', 'high', 'Tracy', 70, 'done', 60, 35, null, 'Eyad'),
    ('Groom car', 'Wash and vac when you get a chance', 'GBB404', 'low', 'Jean', 20, 'queued', null, null, null, 'Eyad'),
    ('Groom car', 'Inside and out before Saturday', 'GBB616', null, 'Rosie', 15, 'queued', null, null, null, 'Charlie'),
    ('Groom car', 'Front line for the weekend', 'GBC838', 'medium', 'Martin', 10, 'queued', null, null, null, null)
  ) v (type, details, rego, priority, asker, asked_ago, status, started_ago, finished_ago, note, groomer)
  join public.staff s on s.name = v.asker
  left join public.staff g on g.name = v.groomer;

  -- Phase 37: four jobs in progress, one each, so every "Being" status shows on the map: Charlie grooms, Kiz services,
  -- Hemi fills a tank and Priya moves a car. Eyad has none, so he can still start a job. Same as sampleTasks() in
  -- src/data/seed.ts. A Groom or Service job keeps the car's status from before it was sent (status_before).
  insert into public.tasks (type, details, rego, created_by, assigned_to, created_at, status, started_at, team, fuel,
                            move_to_yard, status_before)
  select v.type::public.task_type, v.details, v.rego, s.id, g.id,
    now() - v.asked_ago * v_squeeze * interval '1 minute', 'in_progress',
    now() - v.started_ago * v_squeeze * interval '1 minute', v.team::public.staff_team, v.fuel, v.move_to_yard,
    v.status_before::public.car_status
  from (values
    ('Groom car', 'Full detail before the weekend', 'GBE330', 'Martin', 55, 40, 'Charlie', 'groomers', null, null, 'needs_groom'),
    ('Service', 'Brake pads and a warrant of fitness check', 'GBD115', 'Tracy', 90, 45, 'Kiz', 'service', null, null, 'ready'),
    ('Fill tank', 'Full tank before it goes out', 'GBC318', 'Jean', 40, 25, 'Hemi', 'service', 'full', null, null),
    ('Move car', 'To the Moorhouse yard for the weekend', 'GBC612', 'Rosie', 30, 12, 'Priya', 'service', null, 'moorhouse', null)
  ) v (type, details, rego, asker, asked_ago, started_ago, worker, team, fuel, move_to_yard, status_before)
  join public.staff s on s.name = v.asker
  join public.staff g on g.name = v.worker;

  -- "Sorted it myself" choices from the same week: (days ago, at, who, rego).
  insert into public.task_log (at, staff_id, action, rego)
  select private.nz_day_at(l.days_ago, l.at_time), s.id, 'sorted_myself', l.rego
  from (values
    (5, '09:35', 'Tama', 'GBA303'),
    (3, '10:20', 'Kiz', 'GBC727'),
    (1, '12:55', 'Rosie', 'GBB505')
  ) l (days_ago, at_time, who, rego)
  join public.staff s on s.name = l.who;

  -- Charlie's jobs and the four in progress need their logins (inner joins), so a missing one shows up here too.
  if (select count(*) from public.tasks) <> 49 then
    raise exception 'Sample data needs all 11 staff logins (Hemi and Priya are mechanics): run scripts/create-logins.mjs, then add Charlie (a groomer) on the Staff page.';
  end if;
end $$;
