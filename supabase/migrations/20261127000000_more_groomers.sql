-- Phase 8: more than one groomer. A job is for a named groomer or for Any groomer (assigned_to null), each groomer
-- has their own one-job lock, Any-groomer jobs are claimed with "I'm on it", Tracy and RJ can put a job in progress
-- back in the queue, Off and Hide move a groomer's queued jobs to Any groomer, and car changes take a note.
-- Rules and words follow "Lead's notes" in docs/handoffs/phase-8.md, and the rules in src/domain/.
--
-- The new log actions are added here but nothing in this file inserts them: Postgres can't use a new enum value in
-- the transaction that added it. The function bodies below that mention them only run later.

alter type public.log_action add value if not exists 'claimed';
alter type public.log_action add value if not exists 'reassigned';
alter type public.log_action add value if not exists 'released';

-- Why a job moved, or what someone said about a car ("Moved to Moorhouse for the weekend").
alter table public.task_log add column note text constraint task_log_note_length check (length(note) <= 200);

-- Who a job is for. Null is Any groomer.
alter table public.tasks add column assigned_to uuid references public.staff (id);
create index tasks_assigned_to on public.tasks (assigned_to);

-- Every job so far was for the one groomer (Eyad on the live board), so his queue and history stay his. With two
-- active groomers there'd be no telling whose they were, so this stops instead of guessing.
do $$
begin
  if exists (select 1 from public.tasks)
     and (select count(*) from public.staff where role = 'groomer' and active) <> 1 then
    raise exception 'Backfill expects exactly one active groomer: apply this before adding a second groomer.';
  end if;
end $$;
update public.tasks
set assigned_to = (select id from public.staff where role = 'groomer' and active order by name limit 1)
where assigned_to is null;

-- The one-job lock is now per groomer: at most one job in progress for each, and a job in progress always has one.
drop index public.tasks_one_in_progress;
create unique index tasks_one_in_progress on public.tasks (assigned_to) where status = 'in_progress';
alter table public.tasks add constraint tasks_in_progress_has_groomer check (status <> 'in_progress' or assigned_to is not null);

-- Locks one groomer's row and checks they're an active groomer. Create, start, claim, release, Off and Hide for the
-- same groomer take turns on this row, so a job can't slip in as "Eyad is free" while Eyad starts another one, and
-- two groomers claiming the same job can't both win. Staff rows are always locked before task rows.
-- The staff locks are "no key update", not "update": a new task or log row checks its staff foreign key with a
-- key-share lock, which "for update" blocks, so two calls locking groomers in different orders could deadlock.
drop function private.lock_groomer();
create function private.lock_groomer(p_groomer uuid) returns public.staff
language plpgsql security definer set search_path = '' as $$
declare
  g public.staff;
begin
  select * into g from public.staff where id = p_groomer for no key update;
  if not found or g.role <> 'groomer' or not g.active then
    raise exception 'Pick a groomer who''s on the board, or Any groomer.';
  end if;
  return g;
end $$;

-- Every staff row's lock (staff changes and RJ's reset), in id order, "no key update" for the same reason as above.
create or replace function private.lock_staff() returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.staff order by id for no key update;
end $$;

-- A note on a car change: control characters (newlines too) become spaces, trimmed, blank is none, at most 200.
create function private.clean_note(p_note text) returns text
language plpgsql immutable set search_path = '' as $$
declare
  v text := nullif(trim(regexp_replace(coalesce(p_note, ''), '[[:cntrl:]]', ' ', 'g')), '');
begin
  if length(v) > 200 then raise exception 'A note can be up to 200 characters.'; end if;
  return v;
end $$;

-- Moves a groomer's queued jobs to Any groomer, one reassigned log row each with the reason. A job in progress stays.
create function private.move_to_any(p_groomer uuid, p_by uuid, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  with moved as (
    update public.tasks set assigned_to = null
    where assigned_to = p_groomer and status = 'queued'
    returning id, rego
  )
  insert into public.task_log (staff_id, action, task_id, rego, note)
  select p_by, 'reassigned', id, rego, p_note from moved;
end $$;

-- Create gains p_assigned_to (an active groomer, or null for Any groomer). Only a named groomer with a job in
-- progress needs a choice; Any groomer never does, the job waits on the shared list.
drop function public.create_task(public.task_type, text, text, public.task_priority, timestamptz, timestamptz, text);
create function public.create_task(
  p_type public.task_type,
  p_details text default '',
  p_rego text default null,
  p_priority public.task_priority default null,
  p_start_by timestamptz default null,
  p_done_by timestamptz default null,
  p_choice text default null,
  p_assigned_to uuid default null
) returns uuid  -- the new task id, or null for "I'll sort it myself"
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  v_rego text := nullif(upper(trim(p_rego)), '');
  g public.staff;
  v_id uuid;
begin
  if me.role = 'groomer' then perform private.deny(); end if;
  if p_choice is not null and p_choice not in ('queue', 'self') then
    raise exception 'Unknown choice: %', p_choice;
  end if;

  if p_assigned_to is not null then
    g := private.lock_groomer(p_assigned_to);
    if p_choice is null and exists (select 1 from public.tasks where assigned_to = g.id and status = 'in_progress') then
      raise exception '% is busy: choose "Add to queue" or "I''ll sort it myself".', g.name;
    end if;
  end if;

  if p_choice = 'self' then
    insert into public.task_log (staff_id, action, rego) values (me.id, 'sorted_myself', v_rego);
    return null;
  end if;

  insert into public.tasks (type, details, rego, priority, start_by, done_by, created_by, assigned_to)
  values (p_type, coalesce(trim(p_details), ''), v_rego, p_priority, p_start_by, p_done_by, me.id, p_assigned_to)
  returning id into v_id;
  insert into public.task_log (staff_id, action, task_id, rego) values (me.id, 'created', v_id, v_rego);
  return v_id;
end $$;

-- Update gains p_assigned_to, passed every time like the other fields. Changing "For" never prompts, even for a busy
-- groomer. The 6-argument stub goes; the 7-argument one becomes a stub like it, so a tab still running the old app
-- is asked to refresh instead of getting "function not found".
drop function public.update_task(uuid, text, text, public.task_priority, timestamptz, timestamptz);
create or replace function public.update_task(
  p_task uuid,
  p_details text,
  p_rego text,
  p_priority public.task_priority,
  p_start_by timestamptz,
  p_done_by timestamptz,
  p_expected_edited_at timestamptz
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  raise exception 'Groomers Bay has been updated. Refresh the page and try again.';
end $$;
create function public.update_task(
  p_task uuid,
  p_details text,
  p_rego text,
  p_priority public.task_priority,
  p_start_by timestamptz,
  p_done_by timestamptz,
  p_expected_edited_at timestamptz,
  p_assigned_to uuid
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  t public.tasks;
  v_rego text := nullif(upper(trim(p_rego)), '');
begin
  if me.role = 'groomer' then perform private.deny(); end if;
  if p_assigned_to is not null then perform private.lock_groomer(p_assigned_to); end if;
  select * into t from public.tasks where id = p_task for update;
  if not found then raise exception 'Unknown task: %', p_task; end if;
  if t.created_by <> me.id and me.role not in ('manager', 'gm') then perform private.deny(); end if;
  if t.status <> 'queued' then raise exception 'Only a queued task can be changed.'; end if;
  if t.edited_at is distinct from p_expected_edited_at then
    raise exception 'Someone just changed this job. Check it and try again.';
  end if;
  update public.tasks
  set details = coalesce(trim(p_details), ''), rego = v_rego, priority = p_priority,
      start_by = p_start_by, done_by = p_done_by, assigned_to = p_assigned_to, edited_at = now()
  where id = p_task;
  insert into public.task_log (staff_id, action, task_id, rego) values (me.id, 'edited', p_task, v_rego);
end $$;

-- A groomer starts a job in their own queue, never while they have one in progress.
create or replace function public.start_task(p_task uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
begin
  if me.role <> 'groomer' then perform private.deny(); end if;
  perform private.lock_groomer(me.id);
  if exists (select 1 from public.tasks where assigned_to = me.id and status = 'in_progress') then
    raise exception 'You already have a job in progress. Finish it first.';
  end if;
  update public.tasks set status = 'in_progress', started_at = now()
  where id = p_task and status = 'queued' and assigned_to = me.id;
  if not found then
    if not exists (select 1 from public.tasks where id = p_task) then raise exception 'Unknown task: %', p_task; end if;
    if not exists (select 1 from public.tasks where id = p_task and status = 'queued') then
      raise exception 'Only a queued task can be started.';
    end if;
    raise exception 'That job isn''t in your queue.';
  end if;
  insert into public.task_log (staff_id, action, task_id) values (me.id, 'started', p_task);
end $$;

-- "I'm on it": a groomer takes an Any-groomer job, assigning and starting it in one statement. When two groomers
-- tap at once, the second waits for the first's row lock, then finds the job taken and is told who has it.
create function public.claim_task(p_task uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  v_rego text;
  v_owner text;
  v_status public.task_status;
begin
  if me.role <> 'groomer' then perform private.deny(); end if;
  perform private.lock_groomer(me.id);
  if exists (select 1 from public.tasks where assigned_to = me.id and status = 'in_progress') then
    raise exception 'You already have a job in progress. Finish it first.';
  end if;
  update public.tasks set assigned_to = me.id, status = 'in_progress', started_at = now()
  where id = p_task and status = 'queued' and assigned_to is null
  returning rego into v_rego;
  if not found then
    select t.status, s.name into v_status, v_owner
    from public.tasks t left join public.staff s on s.id = t.assigned_to
    where t.id = p_task;
    if not found then raise exception 'Unknown task: %', p_task; end if;
    if v_status = 'in_progress' then raise exception '%''s already on it.', v_owner; end if;
    if v_status <> 'queued' then raise exception 'This task is already over.'; end if;
    -- Released to Any groomer between the update and this look: there's no one to name.
    if v_owner is null then raise exception 'That job just changed. Try again.'; end if;
    raise exception 'That job is for %.', v_owner;
  end if;
  insert into public.task_log (staff_id, action, task_id, rego) values (me.id, 'claimed', p_task, v_rego);
end $$;

-- The same as before, but a groomer finishes only their own job in progress.
create or replace function public.finish_task(p_task uuid, p_note text default null, p_flagged boolean default false)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  v_rego text;
begin
  if me.role <> 'groomer' then perform private.deny(); end if;
  update public.tasks
  set status = 'done', finished_at = now(), finish_note = nullif(trim(p_note), ''), flagged = coalesce(p_flagged, false)
  where id = p_task and status = 'in_progress' and assigned_to = me.id;
  if not found then raise exception 'Only your job in progress can be finished.'; end if;
  insert into public.task_log (staff_id, action, task_id) values (me.id, 'finished', p_task);

  update public.cars c set status = 'ready'
  from public.tasks t
  where t.id = p_task and t.type = 'Groom car' and not t.flagged and c.rego = t.rego and c.status not in ('ready', 'sold')
  returning c.rego into v_rego;
  if v_rego is not null then
    insert into public.task_log (staff_id, action, rego) values (me.id, 'car_status', v_rego);
  end if;
end $$;

-- Tracy and RJ only: a job in progress goes back to queued with its start time cleared, for the same groomer
-- ("Put back in queue"), another active groomer, or Any groomer (p_to null). This frees the groomer's lock.
create function public.release_task(p_task uuid, p_to uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  v_rego text;
begin
  if me.role not in ('manager', 'gm') then perform private.deny(); end if;
  if p_to is not null then perform private.lock_groomer(p_to); end if;
  update public.tasks set status = 'queued', started_at = null, assigned_to = p_to
  where id = p_task and status = 'in_progress'
  returning rego into v_rego;
  if not found then
    if not exists (select 1 from public.tasks where id = p_task) then raise exception 'Unknown task: %', p_task; end if;
    raise exception 'Only a job in progress can be put back.';
  end if;
  insert into public.task_log (staff_id, action, task_id, rego) values (me.id, 'released', p_task, v_rego);
end $$;

-- Each groomer sets their own status. Going Off moves their queued jobs to Any groomer; On a break moves nothing.
create or replace function public.set_shift_status(p_status public.shift_status) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
begin
  if me.role <> 'groomer' then perform private.deny(); end if;
  -- Only a real change is written and logged, so tapping the current status again adds nothing.
  update public.staff set shift_status = p_status where id = me.id and shift_status is distinct from p_status;
  if found then
    insert into public.task_log (staff_id, action) values (me.id, 'shift_changed');
    if p_status = 'off' then
      perform private.move_to_any(me.id, me.id, me.name || ' is off');
    end if;
  end if;
end $$;

-- The same as PR #10, without "only one active groomer", and the mid-job check is that groomer's own job.
create or replace function private.check_staff_change(me public.staff, t public.staff, p_role public.staff_role, p_active boolean) returns void
language plpgsql stable security definer set search_path = '' as $$
declare
  was_active_gm boolean := t.id is not null and t.active and t.role = 'gm';
  was_active_groomer boolean := t.id is not null and t.active and t.role = 'groomer';
begin
  if me.role not in ('manager', 'gm') then perform private.deny(); end if;
  if (t.id is not null and t.id <> me.id and not private.outranks(me.role, t.role))
     or (p_role is distinct from t.role and not private.outranks(me.role, p_role)) then
    raise exception 'Only a general manager can change or appoint managers.';
  end if;
  if t.id = me.id and not p_active then
    raise exception 'You can''t turn off your own login.';
  end if;
  if was_active_gm and (p_role <> 'gm' or not p_active)
     and not exists (select 1 from public.staff where role = 'gm' and active and id <> t.id) then
    raise exception 'There must always be at least one active general manager.';
  end if;
  if was_active_groomer and (p_role <> 'groomer' or not p_active)
     and exists (select 1 from public.tasks where status = 'in_progress' and assigned_to = t.id) then
    raise exception '% has a job in progress. Try again once it''s finished.', t.name;
  end if;
end $$;

-- Turn a login off or back on (manage-staff calls this for Hide). A hidden groomer's queued jobs go to Any groomer.
create or replace function public.set_staff_active(p_staff uuid, p_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  t public.staff;
begin
  if me.role not in ('manager', 'gm') then perform private.deny(); end if;
  perform private.lock_staff();
  me := private.caller();
  select * into t from public.staff where id = p_staff;
  if not found then raise exception 'Unknown staff member.'; end if;
  perform private.check_staff_change(me, t, t.role, p_active);
  update public.staff set active = p_active where id = p_staff;
  insert into public.task_log (staff_id, action, target_staff_id) values (me.id, 'staff_changed', p_staff);
  if t.role = 'groomer' and t.active and not p_active then
    perform private.move_to_any(t.id, me.id, t.name || ' is no longer on the board');
  end if;
end $$;

-- Rename someone or change their role. A groomer who becomes another role can't keep a queue, so their queued
-- jobs go to Any groomer, the same as a Hide.
create or replace function public.update_staff(p_staff uuid, p_name text, p_role public.staff_role) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  t public.staff;
  v_name text := private.clean_name(p_name);
begin
  if me.role not in ('manager', 'gm') then perform private.deny(); end if;
  perform private.lock_staff();
  me := private.caller();
  select * into t from public.staff where id = p_staff;
  if not found then raise exception 'Unknown staff member.'; end if;
  perform private.check_staff_change(me, t, p_role, t.active);
  update public.staff set name = v_name, role = p_role, rank = private.rank_for(p_role) where id = p_staff;
  insert into public.task_log (staff_id, action, target_staff_id) values (me.id, 'staff_changed', p_staff);
  if t.role = 'groomer' and t.active and p_role <> 'groomer' then
    perform private.move_to_any(t.id, me.id, t.name || ' is no longer on the board');
  end if;
end $$;

-- Car changes gain an optional note, kept on the car_saved / car_removed log row. Otherwise the same as before.
drop function public.save_car(text, text, text, text, text, boolean);
create function public.save_car(
  p_rego text, p_make text, p_colour text, p_yard text default null, p_slot text default null, p_is_new boolean default false,
  p_note text default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  v_rego text := upper(trim(p_rego));
  v_note text;
  other text;
  v_constraint text;
begin
  if me.role <> 'groomer' then perform private.deny(); end if;
  v_note := private.clean_note(p_note);
  if (p_yard is null) <> (p_slot is null) then raise exception 'A parked car needs both a yard and a slot.'; end if;
  if p_yard is not null then
    if not exists (select 1 from public.slots where yard_id = p_yard and code = p_slot) then
      raise exception 'No slot % in yard %.', p_slot, p_yard;
    end if;
    select rego into other from public.cars where yard_id = p_yard and slot = p_slot and rego <> v_rego;
    if found then raise exception 'Slot % is taken by %.', p_slot, other; end if;
  end if;
  if p_is_new then
    begin
      insert into public.cars (rego, make, colour, yard_id, slot) values (v_rego, trim(p_make), p_colour, p_yard, p_slot);
    exception when unique_violation then
      get stacked diagnostics v_constraint = constraint_name;
      if v_constraint = 'cars_pkey' then raise exception 'Rego already exists'; end if;
      raise exception 'Slot % was just taken. Pick another bay.', p_slot;
    end;
  else
    begin
      insert into public.cars (rego, make, colour, yard_id, slot)
      values (v_rego, trim(p_make), p_colour, p_yard, p_slot)
      on conflict (rego) do update set make = excluded.make, colour = excluded.colour, yard_id = excluded.yard_id, slot = excluded.slot;
    exception when unique_violation then
      raise exception 'Slot % was just taken. Pick another bay.', p_slot;
    end;
  end if;
  insert into public.task_log (staff_id, action, rego, note) values (me.id, 'car_saved', v_rego, v_note);
end $$;

drop function public.remove_car(text);
create function public.remove_car(p_rego text, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  v_rego text := upper(trim(p_rego));
  v_note text;
begin
  if me.role <> 'groomer' then perform private.deny(); end if;
  v_note := private.clean_note(p_note);
  delete from public.cars where rego = v_rego;
  if not found then raise exception 'Unknown car: %', v_rego; end if;
  insert into public.task_log (staff_id, action, rego, note) values (me.id, 'car_removed', v_rego, v_note);
end $$;

-- Push alerts also for a claimed, reassigned or released job.
create or replace function private.push_alert() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_url text;
  v_secret text;
begin
  if new.action not in ('created', 'edited', 'started', 'finished', 'claimed', 'reassigned', 'released')
     or new.at < now() - interval '2 minutes' then
    return new;
  end if;
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'send_alerts_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'send_alerts_secret';
  if v_url is null or v_secret is null then return new; end if;
  perform net.http_post(
    url := v_url,
    body := jsonb_build_object('log_id', new.id),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-alerts-secret', v_secret),
    timeout_milliseconds := 5000
  );
  return new;
exception when others then
  return new;
end $$;

-- Photos go only on the groomer's own job: before, any groomer could add photos to a job another groomer finished.
-- Otherwise the same as 20261125000000_realtime_log_only.sql.
create or replace function public.add_task_photo(p_task uuid, p_path text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  t public.tasks;
begin
  if me.role <> 'groomer' then perform private.deny(); end if;
  select * into t from public.tasks where id = p_task for update;
  if not found then raise exception 'Unknown task: %', p_task; end if;
  if t.assigned_to is distinct from me.id then perform private.deny(); end if;
  if t.status <> 'done' then raise exception 'Photos go on a finished job.'; end if;
  if p_path is null or left(p_path, 37) <> p_task::text || '/' then raise exception 'That photo is not valid.'; end if;
  if (select count(*) from public.task_photos where task_id = p_task) >= 3 then raise exception 'Up to 3 photos a job.'; end if;
  if not exists (select 1 from storage.objects where bucket_id = 'job-photos' and name = p_path) then
    raise exception 'That photo is not valid.';
  end if;
  insert into public.task_photos (path, task_id, uploaded_by) values (p_path, p_task, me.id);
  insert into public.task_log (staff_id, action, task_id) values (me.id, 'photo_added', p_task);
end $$;

-- Job history gains the groomer a job was for, for the History page's Groomer filter (null for "sorted it myself").
create or replace view public.job_history with (security_invoker = true) as
  select
    t.id::text as id,
    (case t.status when 'done' then 'done' else 'cancelled' end)::text as kind,
    case
      when t.status = 'done' then t.finished_at
      else coalesce((select max(l.at) from public.task_log l where l.task_id = t.id and l.action = 'cancelled'), t.created_at)
    end as at,
    t.type,
    t.rego,
    t.created_by as asked_by,
    t.flagged,
    t.details,
    t.finish_note as note,
    t.assigned_to
  from public.tasks t
  where t.status in ('done', 'cancelled')
  union all
  select
    'log-' || l.id::text,
    'sorted_myself',
    l.at,
    null::public.task_type,
    l.rego,
    l.staff_id,
    false,
    '',
    null,
    null::uuid
  from public.task_log l
  where l.action = 'sorted_myself';

-- Sample data a reset sets up: the same week as before, all Eyad's, plus a second groomer, Charlie.
-- Rows added in Phase 8 (src/data/seed.ts should match):
--   Charlie, finished: (3, '09:40', 10, 30, 'Groom car', null, 'Tama', 'GBA202', null, null),
--                      (2, '11:15', 15, 25, 'Move to storage yard', 'medium', 'Kiz', 'GBC727', 60, null),
--                      (1, '13:20', 12, 35, 'Groom car', 'low', 'Rosie', 'GBA525', null, null)
--                      in the same (days ago, asked at, wait min, work min, type, priority, asked by, rego, done by, note) shape;
--   Charlie, queued today: Groom car, 'Inside and out before Saturday', GBB616, no priority, from Rosie, asked 15 min ago;
--   Any groomer, queued today: Move to main yard, 'Front line for the weekend', GBC838, medium, from Martin, asked 10 min ago.
-- Every other job (the week and today's three) is Eyad's. 45 jobs in all. Staff are looked up by name; Charlie's
-- live login is made on the Staff page.
create or replace function private.seed_tasks() returns void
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
    ('Move to main yard', 'Front line for the weekend', 'GBC838', 'medium', 'Martin', 10, 'queued', null, null, null, null)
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
revoke execute on function private.seed_tasks() from public, anon, authenticated;

-- RJ's reset takes every staff row's lock (the groomer locks are per groomer now), so it can't interleave with a
-- create, start, claim or release. Otherwise the same as before.
create or replace function public.reset_demo() returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
begin
  if me.role <> 'gm' then perform private.deny(); end if;
  perform private.lock_staff();
  delete from public.task_log where target_staff_id is null;
  delete from public.tasks where true;
  delete from public.cars where true;
  update public.staff set shift_status = 'on_shift' where true;
  perform private.seed_cars();
  perform private.seed_tasks();
end $$;

-- Helpers stay out of the API; the new and re-signatured public functions are for signed-in staff only.
revoke execute on function private.lock_groomer(uuid) from public, anon, authenticated;
revoke execute on function private.lock_staff() from public, anon, authenticated;
revoke execute on function private.clean_note(text) from public, anon, authenticated;
revoke execute on function private.move_to_any(uuid, uuid, text) from public, anon, authenticated;
revoke execute on function public.create_task(public.task_type, text, text, public.task_priority, timestamptz, timestamptz, text, uuid) from public, anon;
revoke execute on function public.update_task(uuid, text, text, public.task_priority, timestamptz, timestamptz, timestamptz) from public, anon;
revoke execute on function public.update_task(uuid, text, text, public.task_priority, timestamptz, timestamptz, timestamptz, uuid) from public, anon;
revoke execute on function public.claim_task(uuid) from public, anon;
revoke execute on function public.release_task(uuid, uuid) from public, anon;
revoke execute on function public.save_car(text, text, text, text, text, boolean, text) from public, anon;
revoke execute on function public.remove_car(text, text) from public, anon;
grant execute on function public.create_task(public.task_type, text, text, public.task_priority, timestamptz, timestamptz, text, uuid) to authenticated;
grant execute on function public.update_task(uuid, text, text, public.task_priority, timestamptz, timestamptz, timestamptz) to authenticated;
grant execute on function public.update_task(uuid, text, text, public.task_priority, timestamptz, timestamptz, timestamptz, uuid) to authenticated;
grant execute on function public.claim_task(uuid) to authenticated;
grant execute on function public.release_task(uuid, uuid) to authenticated;
grant execute on function public.save_car(text, text, text, text, text, boolean, text) to authenticated;
grant execute on function public.remove_car(text, text) to authenticated;
