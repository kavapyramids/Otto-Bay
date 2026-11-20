-- Sample data a reset sets up, the same as src/data/seed.ts (CARS, HISTORY, SORTED_MYSELF and sampleTasks):
-- 11 cars across the three yards, about a week of finished jobs for the reports, two jobs finished today and
-- one low job from Jean waiting, plus a few "sorted it myself" log entries. Made-up regos only.
-- Times count back from the reset, in New Zealand time. The live board changes the next time RJ taps Reset demo data.
-- Today's jobs go back at most 120 minutes; just after midnight they squeeze into the minutes since, so they stay today.
create or replace function private.seed_cars() returns void
language sql security definer set search_path = '' as $$
  insert into public.cars (rego, make, colour, yard_id, slot) values
    ('GBA101', 'Toyota RAV4', 'White', 'main', 'L-1'),
    ('GBA202', 'Toyota Corolla', 'Red', 'main', 'M1-2'),
    ('GBA303', 'Toyota Hilux', 'Black', 'main', 'R2-4'),
    ('GBA414', 'Toyota C-HR', 'White', 'main', 'L-3'),
    ('GBA525', 'Toyota Highlander', 'Grey', 'main', 'M2-3'),
    ('GBB404', 'Toyota Yaris', 'Blue', 'moorhouse', 'M1-1'),
    ('GBB505', 'Toyota Land Cruiser', 'Silver', 'moorhouse', 'R1-3'),
    ('GBB616', 'Toyota Prius', 'Silver', 'moorhouse', 'R2-2'),
    ('GBC606', 'Toyota Camry', 'Grey', 'st-david', 'R1-2'),
    ('GBC727', 'Toyota Hiace', 'White', 'st-david', 'M1-1'),
    ('GBC838', 'Toyota bZ4X', 'Blue', 'st-david', 'R1-5');
$$;

-- Staff are looked up by name because their ids are the Auth user ids made by scripts/create-logins.mjs.
-- Local NZ time on a day before now(), e.g. (2, '09:30') is 9.30am two days ago.
create function private.nz_day_at(p_days_ago integer, p_at text) returns timestamptz
language sql stable set search_path = '' as $$
  select ((date_trunc('day', now() at time zone 'Pacific/Auckland') - make_interval(days => p_days_ago) + p_at::time)
    at time zone 'Pacific/Auckland');
$$;

create function private.seed_tasks() returns void
language plpgsql security definer set search_path = '' as $$
declare
  -- Same as TODAY_SPAN_MIN in src/data/seed.ts.
  v_squeeze double precision := least(1, extract(epoch from now() - private.nz_day_at(0, '00:00')) / (120 * 60));
begin
  -- The past week: (days ago, asked at, wait min, work min, type, priority, asked by, rego, done by min after asking, flag note).
  with history (days_ago, asked_at, wait_min, work_min, type, priority, asker, rego, due_min, note) as (values
    (6, '08:10', 8, 35, 'Groom car', null, 'Rosie', 'GBA202', null, null),
    (6, '09:05', 20, 25, 'Move to main yard', 'medium', 'Tracy', 'GBB505', null, null),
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
    (4, '09:00', 30, 25, 'Move to main yard', 'medium', 'Rosie', 'GBB616', null, null),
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
    (2, '08:55', 18, 25, 'Move to main yard', 'medium', 'RJ', 'GBB505', null, null),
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
  ), timed as (
    select h.*, private.nz_day_at(h.days_ago, h.asked_at) as asked from history h
  )
  insert into public.tasks (type, details, rego, priority, done_by, created_by, created_at, status, started_at, finished_at, finish_note, flagged)
  select t.type::public.task_type, '', t.rego, t.priority::public.task_priority,
    t.asked + make_interval(mins => t.due_min), s.id, t.asked, 'done',
    t.asked + make_interval(mins => t.wait_min), t.asked + make_interval(mins => t.wait_min + t.work_min),
    t.note, t.note is not null
  from timed t join public.staff s on s.name = t.asker;

  -- Today: two jobs done and one low job from Jean waiting.
  insert into public.tasks (type, details, rego, priority, created_by, created_at, status, started_at, finished_at, finish_note)
  select v.type::public.task_type, v.details, v.rego, v.priority::public.task_priority, s.id,
    now() - v.asked_ago * v_squeeze * interval '1 minute', v.status::public.task_status,
    now() - v.started_ago * v_squeeze * interval '1 minute', now() - v.finished_ago * v_squeeze * interval '1 minute', v.note
  from (values
    ('Groom car', 'Front line for a test drive', 'GBA101', null, 'Rosie', 110, 'done', 100, 80, 'Tyres shined too.'),
    ('Customer pickup prep', 'Hilux handover, keys at reception', 'GBA303', 'high', 'Tracy', 70, 'done', 60, 35, null),
    ('Groom car', 'Wash and vac when you get a chance', 'GBB404', 'low', 'Jean', 20, 'queued', null, null, null)
  ) v (type, details, rego, priority, asker, asked_ago, status, started_ago, finished_ago, note)
  join public.staff s on s.name = v.asker;

  -- "Sorted it myself" choices from the same week: (days ago, at, who, rego).
  insert into public.task_log (at, staff_id, action, rego)
  select private.nz_day_at(l.days_ago, l.at_time), s.id, 'sorted_myself', l.rego
  from (values
    (5, '09:35', 'Tama', 'GBA303'),
    (3, '10:20', 'Kiz', 'GBC727'),
    (1, '12:55', 'Rosie', 'GBB505')
  ) l (days_ago, at_time, who, rego)
  join public.staff s on s.name = l.who;

  if (select count(*) from public.tasks) <> 40 then
    raise exception 'Sample data needs all 8 staff logins. Run scripts/create-logins.mjs first.';
  end if;
end $$;
revoke execute on function private.seed_tasks() from public, anon, authenticated;
revoke execute on function private.nz_day_at(integer, text) from public, anon, authenticated;

create or replace function public.reset_demo() returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
begin
  if me.role <> 'gm' then perform private.deny(); end if;
  perform private.lock_groomer();
  delete from public.task_log where true;
  delete from public.tasks where true;
  delete from public.cars where true;
  perform private.seed_cars();
  perform private.seed_tasks();
end $$;
