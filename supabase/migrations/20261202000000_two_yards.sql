-- Phase 12, slice A: two yards only, and groomers lay out the yards (Karlos, 26 Nov 2026, for the iPad trial).
-- Not written to run twice.

-- 1. No Main yard. A car still parked there leaves the yards ("Not in a yard") instead of being deleted, so real data
-- can't go with it. Deleting the yard takes its sections and bays with it (on delete cascade).
update public.cars set yard_id = null, slot = null where yard_id = 'main';
delete from public.yards where id = 'main';

-- 2. No "Move to main yard" job type. Postgres can't easily drop an enum value, so it stays in public.task_type, old
-- jobs become "Move to storage yard", and a trigger refuses it on every write to tasks.type (create_task, the sample
-- data, anything later) with words the app shows (P0001).
update public.tasks set type = 'Move to storage yard' where type = 'Move to main yard';

create function private.refuse_main_yard_job() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'There is no main yard now. Pick another job type.';
end $$;
revoke execute on function private.refuse_main_yard_job() from public, anon, authenticated;

create trigger tasks_no_main_yard_job before insert or update of type on public.tasks
  for each row when (new.type = 'Move to main yard') execute function private.refuse_main_yard_job();

-- 3. Groomers lay out the yards too; sales still can't. Same as canEditYards() in src/domain/permissions.ts.
-- Otherwise the same as 20261124000100_yard_layouts.sql (create or replace keeps its grants).
create or replace function public.save_yard_layout(p_yard text, p_name text, p_sections jsonb, p_slots jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  v_name text := trim(p_name);
  stranded record;
begin
  if me.role not in ('groomer', 'manager', 'gm') then perform private.deny(); end if;
  -- One save per yard at a time.
  perform 1 from public.yards where id = p_yard for update;
  if not found then raise exception 'Unknown yard: %', p_yard; end if;
  if v_name is null or length(v_name) not between 1 and 30 then raise exception 'Give the yard a name.'; end if;
  if jsonb_typeof(p_sections) is distinct from 'array' or jsonb_typeof(p_slots) is distinct from 'array'
     or jsonb_array_length(p_sections) > 50 or jsonb_array_length(p_slots) > 1000 then
    raise exception 'That layout is not valid.';
  end if;

  create temp table pg_temp.new_sections on commit drop as
    select * from jsonb_to_recordset(p_sections)
      as s(id uuid, name text, prefix text, row_count smallint, bays_per_row smallint, facing public.facing, x integer, y integer);
  create temp table pg_temp.new_slots on commit drop as
    select * from jsonb_to_recordset(p_slots) as b(code text, x integer, y integer, vertical boolean, section_id uuid);

  if exists (select 1 from pg_temp.new_sections where id is null)
     or exists (select 1 from pg_temp.new_slots where code is null or code !~ '^[A-Z][0-9]{0,2}-[0-9]{1,2}$' or x is null or y is null or vertical is null) then
    raise exception 'That layout is not valid.';
  end if;
  if (select count(*) <> count(distinct code) from pg_temp.new_slots) then raise exception 'Two bays have the same code.'; end if;
  if (select count(*) <> count(distinct prefix) from pg_temp.new_sections) then
    raise exception 'Two sections use the same letter. Give each section its own letter.';
  end if;
  -- A section id from another yard, or a bay pointing at a section that isn't in this save.
  if exists (select 1 from pg_temp.new_sections n join public.sections s on s.id = n.id where s.yard_id <> p_yard)
     or exists (select 1 from pg_temp.new_slots b where b.section_id is not null and b.section_id not in (select id from pg_temp.new_sections)) then
    raise exception 'That layout is not valid.';
  end if;

  select c.rego, c.slot into stranded
  from public.cars c
  where c.yard_id = p_yard and c.slot not in (select code from pg_temp.new_slots)
  order by c.slot
  limit 1;
  if found then raise exception 'Move % out of bay % first.', stranded.rego, stranded.slot; end if;

  delete from public.sections where yard_id = p_yard and id not in (select id from pg_temp.new_sections);
  insert into public.sections (id, yard_id, name, prefix, row_count, bays_per_row, facing, x, y)
  select id, p_yard, trim(name), prefix, row_count, bays_per_row, facing, x, y from pg_temp.new_sections
  on conflict (id) do update
  set name = excluded.name, prefix = excluded.prefix, row_count = excluded.row_count, bays_per_row = excluded.bays_per_row,
      facing = excluded.facing, x = excluded.x, y = excluded.y
  -- Never another yard's section, even if one slipped past the check above in a save running at the same time.
  where public.sections.yard_id = excluded.yard_id;

  -- The cars foreign key is a second guard: a bay a car moved into during this save still can't be deleted.
  delete from public.slots where yard_id = p_yard and code not in (select code from pg_temp.new_slots);
  insert into public.slots (yard_id, code, x, y, vertical, section_id)
  select p_yard, code, x, y, vertical, section_id from pg_temp.new_slots
  on conflict (yard_id, code) do update
  set x = excluded.x, y = excluded.y, vertical = excluded.vertical, section_id = excluded.section_id;

  update public.yards set name = v_name where id = p_yard;
  insert into public.task_log (staff_id, action) values (me.id, 'yard_edited');
end $$;

-- 4. Sample data without the Main yard: its five cars move to free Moorhouse and St David St bays (same bay codes),
-- and the "Move to main yard" jobs become "Move to storage yard", or "Groom car" for the job waiting for Any groomer.
-- Same cars as CARS and jobs as sampleTasks() in src/data/seed.ts (a test checks they match). reset_demo
-- (20261201000000_audit_hardening.sql) calls these two and is unchanged; create or replace keeps their grants.
create or replace function private.seed_cars() returns void
language sql security definer set search_path = '' as $$
  insert into public.cars (rego, make, colour, yard_id, slot, status)
  select v.rego, v.make, v.colour, s.yard_id, s.code, v.status::public.car_status
  from (values
    ('GBA101', 'Toyota RAV4', 'White', 'moorhouse', 'L-1', 'ready'),
    ('GBA202', 'Toyota Corolla', 'Red', 'moorhouse', 'M1-2', 'needs_groom'),
    ('GBA303', 'Toyota Hilux', 'Black', 'moorhouse', 'R2-4', 'sold'),
    ('GBA414', 'Toyota C-HR', 'White', 'moorhouse', 'L-3', 'ready'),
    ('GBA525', 'Toyota Highlander', 'Grey', 'st-david', 'M2-3', 'on_hold'),
    ('GBB404', 'Toyota Yaris', 'Blue', 'moorhouse', 'M1-1', 'needs_groom'),
    ('GBB505', 'Toyota Land Cruiser', 'Silver', 'moorhouse', 'R1-3', 'ready'),
    ('GBB616', 'Toyota Prius', 'Silver', 'moorhouse', 'R2-2', 'needs_groom'),
    ('GBC606', 'Toyota Camry', 'Grey', 'st-david', 'R1-2', 'ready'),
    ('GBC727', 'Toyota Hiace', 'White', 'st-david', 'M1-1', 'sold'),
    ('GBC838', 'Toyota bZ4X', 'Blue', 'st-david', 'R1-5', 'needs_groom')
  ) v (rego, make, colour, yard_id, slot, status)
  left join public.slots s on s.yard_id = v.yard_id and s.code = v.slot;
$$;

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

  -- "Sorted it myself" choices from the same week: (days ago, at, who, rego).
  insert into public.task_log (at, staff_id, action, rego)
  select private.nz_day_at(l.days_ago, l.at_time), s.id, 'sorted_myself', l.rego
  from (values
    (5, '09:35', 'Tama', 'GBA303'),
    (3, '10:20', 'Kiz', 'GBC727'),
    (1, '12:55', 'Rosie', 'GBB505')
  ) l (days_ago, at_time, who, rego)
  join public.staff s on s.name = l.who;

  -- Charlie's finished jobs need his login (an inner join), so a missing Charlie shows up here too.
  if (select count(*) from public.tasks) <> 45 then
    raise exception 'Sample data needs all 9 staff logins: run scripts/create-logins.mjs, then add Charlie (a groomer) on the Staff page.';
  end if;
end $$;
