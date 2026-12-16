-- Phase 38, slice 1: pause a job and hand it over (docs/handoffs/phase-38.md, "Build decisions" 4, 5, 8 and 9). Needs
-- 20261225000000_pause_enum.sql applied first. Pure ASCII. Not written to run twice. It only adds: no job is changed.
--
-- Paused: a job stays status 'queued' with paused_at set and its started_at kept, so there is no new status value.
-- start_task and claim_task pause whatever the person is on and start the other job in one transaction. Starting a
-- paused job again (Resume) keeps its first started_at: the clock ran while it was paused.
-- public.hand_over(p_task, p_to, p_note): the person on a job, or a branch manager, general manager or the admin, gives
-- a job in progress or paused to a named person or to Any (null). A Groom job goes to a groomer, a Service job to a
-- mechanic, Move car, Fill tank and Other to either. started_at is cleared and the job waits for the new person. Each
-- one is a row in public.task_handovers (who it came from, who to, when they started, when, the note).
-- tasks.either_team: a Move car, Fill tank or Other job handed over (or put back) to Any waits for both teams; whoever
-- claims it brings it into their own team. An older app shows it to the team it was sent to.
-- release_task (Put back) follows the same team rule and takes a paused job too. A paused job can be edited, but not
-- given to someone else or booked for another day, and only a manager can cancel it (it has been started). Going Off
-- leaves it with its person, and a login can't be turned off or change role while it has one, as with a job in progress.
-- Every signature stays, so an app from before this release keeps working: it shows a paused job as waiting, and Start
-- resumes it.
-- Refusals, all P0001 unless shown:
--   'You''re already on it.'                                        start_task, claim_task: a second tap
--   'Only a job that has been started can be handed over.'         hand_over: nobody has started it
--   'This task is already over.'                                   hand_over: finished or cancelled meanwhile
--   'That job is already theirs. Pick someone else, or Any.'       hand_over: to the person who has it
--   'Pick a groomer who''s on the board, or Any groomer.' and 'Pick a mechanic who''s on the board, or Any mechanic.'
--   'Pick a groomer or mechanic who''s on the board, or Any.'      Move car, Fill tank and Other
--   'A note can be up to 200 characters.'                          private.clean_note
--   'This job is paused. Hand it over instead of changing who it is for.'   update_task
--   'A paused job can''t be booked for another day.'                update_task
--   42501, private.caller() and private.deny()                     not signed in, or not theirs to hand over
--
-- Step 0 (read-only, before applying; all must be true):
--   select to_regclass('public.task_handovers') is null as free,
--     not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tasks'
--                 and column_name in ('paused_at', 'either_team')) as columns_free,
--     (select count(*) = 3 from pg_enum where enumtypid = 'public.log_action'::regtype
--      and enumlabel in ('paused', 'resumed', 'handed_over')) as enum_ready,
--     (select pg_get_functiondef('private.push_alert'::regproc) like '%''finished'', ''car_moved'')%') as push_known;
--
-- Rollback (one transaction, after rolling back the app; paused jobs go back to waiting and the handovers are lost):
--   drop function public.hand_over(uuid, uuid, text);
--   update public.tasks set paused_at = null, started_at = null where paused_at is not null;
--   run, unchanged, the create or replace of claim_task, start_task, cancel_task, release_task, set_shift_status and
--     update_task (16 arguments; it says create function there, so write create or replace) from 20261223000100_jobs.sql,
--     private.check_staff_change from 20261223000200_departments.sql, private.move_to_any from
--     20261127000000_more_groomers.sql (as create or replace) and private.push_alert from 20261220000200_alert_grid.sql;
--   drop function private.pause_current(uuid, uuid), private.lock_taker(uuid, uuid),
--     private.either_team_type(public.task_type);
--   drop table public.task_handovers;
--   alter table public.tasks drop column paused_at, drop column either_team;
--   delete from supabase_migrations.schema_migrations where name = 'pause_handover';

-- Applied while people use the board: wait at most 5 seconds for a table lock, then fail (and apply again).
set local lock_timeout = '5s';

-- 1. The data. -------------------------------------------------------------------------------------------------------
alter table public.tasks
  add column paused_at timestamptz,
  add column either_team boolean not null default false,
  add constraint tasks_paused_fits check (paused_at is null
    or (status = 'queued' and started_at is not null and assigned_to is not null)),
  add constraint tasks_either_team_fits check (not either_team
    or (assigned_to is null and type in ('Move car', 'Fill tank', 'Other')));
comment on column public.tasks.paused_at is 'Phase 38: set while a started job waits for its person to resume it.';
comment on column public.tasks.either_team is 'Phase 38: handed over or put back to Any, for groomers and mechanics both.';

create table public.task_handovers (
  id bigint generated always as identity primary key,
  task_id uuid not null references public.tasks (id) on delete cascade,
  by_id uuid not null references public.staff (id),
  from_id uuid not null references public.staff (id),
  to_id uuid references public.staff (id),
  started_at timestamptz not null,
  at timestamptz not null default now(),
  note text check (length(note) between 1 and 200)
);
create index task_handovers_task_id on public.task_handovers (task_id);
create index task_handovers_by_id on public.task_handovers (by_id);
create index task_handovers_from_id on public.task_handovers (from_id);
create index task_handovers_to_id on public.task_handovers (to_id);
comment on table public.task_handovers is
  'Phase 38: a started job given to someone else. by_id tapped Hand over, from_id was on it. Written only by hand_over.';
alter table public.task_handovers enable row level security;
create policy "staff can read" on public.task_handovers for select to authenticated using ((select private.is_staff()));
revoke all on public.task_handovers from public, anon, authenticated, service_role;
grant select on public.task_handovers to authenticated;

-- 2. Helpers. --------------------------------------------------------------------------------------------------------
-- Pauses the job a person is on, other than p_except, and logs it. The caller holds that person's staff row.
create function private.pause_current(p_staff uuid, p_except uuid) returns void
language sql set search_path = '' as $$
  with paused as (
    update public.tasks set status = 'queued', paused_at = now()
    where assigned_to = p_staff and status = 'in_progress' and id <> p_except
    returning id, rego
  )
  insert into public.task_log (staff_id, action, task_id, rego) select p_staff, 'paused', id, rego from paused;
$$;

create function private.either_team_type(p_type public.task_type) returns boolean
language sql immutable set search_path = '' as $$
  select p_type in ('Move car', 'Fill tank', 'Other');
$$;

-- The team a started job goes to when it is given to p_to (null: Any, so it keeps its team). Locks p_to's staff row, so
-- it is called before the job is locked (lock order: staff, then tasks). A job's type never changes, so it is read here.
create function private.lock_taker(p_task uuid, p_to uuid) returns public.staff_team
language plpgsql set search_path = '' as $$
declare
  v_type public.task_type;
  v_team public.staff_team;
  g public.staff;
begin
  select type, team into v_type, v_team from public.tasks where id = p_task;
  if not found then raise exception 'Unknown task: %', p_task; end if;
  if p_to is null then return v_team; end if;
  if not private.either_team_type(v_type) then
    perform private.lock_worker(p_to, v_team);
    return v_team;
  end if;
  select * into g from public.staff where id = p_to for no key update;
  if not found or not g.active or g.role not in ('groomer', 'mechanic') then
    raise exception 'Pick a groomer or mechanic who''s on the board, or Any.';
  end if;
  return (case g.role when 'mechanic' then 'service' else 'groomers' end)::public.staff_team;
end $$;

revoke all on function private.pause_current(uuid, uuid), private.either_team_type(public.task_type),
  private.lock_taker(uuid, uuid) from public, anon, authenticated, service_role;

-- 3. Starting a job pauses the one in hand. --------------------------------------------------------------------------
-- As 20261223000100_jobs.sql, but a person who is on a job has it paused instead of being refused. If the new job can't be
-- started, the refusal rolls the pause back too.
create or replace function public.claim_task(p_task uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  v_rego text;
  v_owner text;
  v_status public.task_status;
  v_day date;
  v_team public.staff_team;
begin
  if not private.works_any(me) then perform private.deny(); end if;
  perform 1 from public.staff where id = me.id and active and role = me.role and team is not distinct from me.team
    for no key update;
  if not found then perform private.deny(); end if;
  perform private.pause_current(me.id, p_task);
  update public.tasks set assigned_to = me.id, status = 'in_progress', started_at = now(), either_team = false,
    team = case when either_team and me.role = 'mechanic' then 'service'::public.staff_team
                when either_team and me.role = 'groomer' then 'groomers'::public.staff_team else team end
  where id = p_task and status = 'queued' and assigned_to is null and (either_team or private.works_team(me, team))
    and (scheduled_for is null or scheduled_for <= private.yard_today())
  returning rego into v_rego;
  if not found then
    select t.status, case when s.role = 'admin' and me.role <> 'admin' then 'Office' else s.name end, t.scheduled_for,
      t.team
    into v_status, v_owner, v_day, v_team
    from public.tasks t left join public.staff s on s.id = t.assigned_to
    where t.id = p_task;
    if not found then raise exception 'Unknown task: %', p_task; end if;
    if exists (select 1 from public.tasks where id = p_task and status = 'in_progress' and assigned_to = me.id) then
      raise exception 'You''re already on it.';
    end if;
    if v_status = 'in_progress' then raise exception '%''s already on it.', v_owner; end if;
    if v_status <> 'queued' then raise exception 'This task is already over.'; end if;
    if v_owner is not null then raise exception 'That job is for %.', v_owner; end if;
    if not private.works_team(me, v_team) then
      raise exception 'That job is for %.', case v_team when 'service' then 'the mechanics' else 'the groomers' end;
    end if;
    if v_day > private.yard_today() then
      raise exception 'This job is booked for %. It can''t be started before then.', to_char(v_day, 'FMDay FMDD FMMonth');
    end if;
    raise exception 'That job just changed. Try again.';
  end if;
  insert into public.task_log (staff_id, action, task_id, rego) values (me.id, 'claimed', p_task, v_rego);
end $$;

create or replace function public.start_task(p_task uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  v_day date;
  v_paused boolean;
  v_rego text;
begin
  if not private.works_any(me) then perform private.deny(); end if;
  perform 1 from public.staff where id = me.id and active and role = me.role and team is not distinct from me.team
    for no key update;
  if not found then perform private.deny(); end if;
  perform private.pause_current(me.id, p_task);
  -- Read for the log only. The person's own jobs change under the staff lock above, or a manager's hand over, which the
  -- update below then sees.
  select paused_at is not null, rego into v_paused, v_rego from public.tasks where id = p_task;
  update public.tasks set status = 'in_progress', paused_at = null,
    started_at = case when paused_at is null then now() else started_at end
  where id = p_task and status = 'queued' and assigned_to = me.id
    and (scheduled_for is null or scheduled_for <= private.yard_today());
  if not found then
    if not exists (select 1 from public.tasks where id = p_task) then raise exception 'Unknown task: %', p_task; end if;
    if exists (select 1 from public.tasks where id = p_task and status = 'in_progress' and assigned_to = me.id) then
      raise exception 'You''re already on it.';
    end if;
    if not exists (select 1 from public.tasks where id = p_task and status = 'queued') then
      raise exception 'Only a queued task can be started.';
    end if;
    select scheduled_for into v_day from public.tasks where id = p_task and assigned_to = me.id;
    if v_day > private.yard_today() then
      raise exception 'This job is booked for %. It can''t be started before then.', to_char(v_day, 'FMDay FMDD FMMonth');
    end if;
    raise exception 'That job isn''t in your queue.';
  end if;
  if v_paused then
    insert into public.task_log (staff_id, action, task_id, rego) values (me.id, 'resumed', p_task, v_rego);
  else
    insert into public.task_log (staff_id, action, task_id) values (me.id, 'started', p_task);
  end if;
end $$;

-- 4. Handing over. ---------------------------------------------------------------------------------------------------
create function public.hand_over(p_task uuid, p_to uuid, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  v_note text := private.clean_note(p_note);
  v_team public.staff_team;
  t public.tasks;
begin
  -- Cleaned as a car note is; blank is no note.
  if v_note is not null then v_note := private.clean_feedback_text(v_note); end if;
  v_team := private.lock_taker(p_task, p_to);
  -- Under the job's lock: a finish, a pause or another hand over that got in first is seen here.
  select * into t from public.tasks where id = p_task for update;
  if me.role not in ('manager', 'gm', 'admin') and t.assigned_to is distinct from me.id then perform private.deny(); end if;
  if t.status in ('done', 'cancelled') then raise exception 'This task is already over.'; end if;
  if t.status <> 'in_progress' and t.paused_at is null then
    raise exception 'Only a job that has been started can be handed over.';
  end if;
  if p_to = t.assigned_to then raise exception 'That job is already theirs. Pick someone else, or Any.'; end if;
  update public.tasks set status = 'queued', started_at = null, paused_at = null, assigned_to = p_to, team = v_team,
    either_team = p_to is null and private.either_team_type(type)
  where id = p_task;
  insert into public.task_handovers (task_id, by_id, from_id, to_id, started_at, note)
  values (p_task, me.id, t.assigned_to, p_to, t.started_at, v_note);
  insert into public.task_log (staff_id, action, task_id, rego, target_staff_id)
  values (me.id, 'handed_over', p_task, t.rego, p_to);
end $$;
revoke execute on function public.hand_over(uuid, uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.hand_over(uuid, uuid, text) to authenticated;

-- Put back: as 20261223000100_jobs.sql, for a paused job too, with hand_over's team rule.
create or replace function public.release_task(p_task uuid, p_to uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  v_rego text;
  v_team public.staff_team;
begin
  if me.role not in ('manager', 'gm', 'admin') then perform private.deny(); end if;
  v_team := private.lock_taker(p_task, p_to);
  update public.tasks set status = 'queued', started_at = null, paused_at = null, assigned_to = p_to, team = v_team,
    either_team = p_to is null and private.either_team_type(type)
  where id = p_task and (status = 'in_progress' or paused_at is not null)
  returning rego into v_rego;
  if not found then
    if not exists (select 1 from public.tasks where id = p_task) then raise exception 'Unknown task: %', p_task; end if;
    raise exception 'Only a job in progress can be put back.';
  end if;
  insert into public.task_log (staff_id, action, task_id, rego) values (me.id, 'released', p_task, v_rego);
end $$;

-- 5. Changing and cancelling a paused job. ---------------------------------------------------------------------------
create or replace function public.update_task(
  p_task uuid,
  p_details text,
  p_rego text,
  p_priority public.task_priority,
  p_start_by timestamptz,
  p_done_by timestamptz,
  p_expected_edited_at timestamptz,
  p_assigned_to uuid,
  p_scheduled_for date,
  p_team public.staff_team,
  p_fuel text,
  p_move_to_yard text,
  p_move_to_place text,
  p_back_rego text,
  p_back_to_yard text,
  p_back_to_place text
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  t public.tasks;
  j public.tasks;
  v_type public.task_type;
  v_rego text := nullif(upper(trim(p_rego)), '');
  v_car text;
begin
  if me.role in ('groomer', 'mechanic') then perform private.deny(); end if;
  -- The fields are checked first, from the job's type (which never changes), so the named person can be locked for the
  -- right queue before the job is (lock order: staff, then tasks, as create_task and claim_task).
  select type into v_type from public.tasks where id = p_task;
  if not found then raise exception 'Unknown task: %', p_task; end if;
  j := private.job_fields(v_type, v_rego, p_team, p_details, p_fuel, p_move_to_yard, p_move_to_place, p_back_rego,
    p_back_to_yard, p_back_to_place);
  if p_assigned_to is not null then perform private.lock_worker(p_assigned_to, j.team); end if;
  lock table public.tasks in row exclusive mode;
  select * into t from public.tasks where id = p_task for update;
  if t.created_by <> me.id and me.role not in ('manager', 'gm', 'admin') then perform private.deny(); end if;
  if t.status <> 'queued' then raise exception 'Only a queued task can be changed.'; end if;
  if t.edited_at is distinct from p_expected_edited_at then
    raise exception 'Someone just changed this job. Check it and try again.';
  end if;
  if p_scheduled_for is distinct from t.scheduled_for then perform private.check_booked_day(p_scheduled_for); end if;
  if v_rego is distinct from t.rego and t.type in ('Groom car', 'Service') then
    raise exception 'A Groom or Service job keeps its car. Cancel it and send a new one.' using errcode = '22023';
  end if;
  -- A paused job has been started: it stays with its person and its day (hand_over moves it). The rest can change.
  if t.paused_at is not null then
    if p_assigned_to is distinct from t.assigned_to or j.team <> t.team then
      raise exception 'This job is paused. Hand it over instead of changing who it is for.';
    end if;
    if p_scheduled_for is distinct from t.scheduled_for then
      raise exception 'A paused job can''t be booked for another day.';
    end if;
  end if;
  -- The cars that change are locked in rego order, as create_task and move_on_finish lock them.
  for v_car in select k from unnest(array[case when v_rego is distinct from t.rego then v_rego end,
                 case when j.back_rego is distinct from t.back_rego then j.back_rego end]) k
               where k is not null order by k loop
    perform private.job_car(case when v_car = v_rego then t.type else 'Move car' end, v_car, p_task);
  end loop;
  update public.tasks
  set details = j.details, rego = v_rego, priority = p_priority, start_by = p_start_by,
      done_by = p_done_by, assigned_to = p_assigned_to, scheduled_for = p_scheduled_for, team = j.team, fuel = j.fuel,
      move_to_yard = j.move_to_yard, move_to_place = j.move_to_place, back_rego = j.back_rego,
      back_to_yard = j.back_to_yard, back_to_place = j.back_to_place, edited_at = now(),
      either_team = either_team and p_assigned_to is null and team = j.team
  where id = p_task;
  insert into public.task_log (staff_id, action, task_id, rego) values (me.id, 'edited', p_task, v_rego);
end $$;

-- As 20261223000100_jobs.sql, but the sender can't cancel a paused job: it has been started.
create or replace function public.cancel_task(p_task uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  t public.tasks;
  c public.cars;
begin
  -- finish_task's lock order: tasks, then the car, then the job.
  lock table public.tasks in row exclusive mode;
  select * into c from public.cars
  where rego = (select rego from public.tasks where id = p_task and type in ('Groom car', 'Service'))
  for no key update;
  select * into t from public.tasks where id = p_task for update;
  if not found then raise exception 'Unknown task: %', p_task; end if;
  if t.status in ('done', 'cancelled') then raise exception 'This task is already over.'; end if;
  if not (me.role in ('manager', 'gm', 'admin') or (t.created_by = me.id and t.status = 'queued' and t.paused_at is null)) then
    perform private.deny();
  end if;
  update public.tasks set status = 'cancelled', paused_at = null where id = p_task;
  insert into public.task_log (staff_id, action, task_id) values (me.id, 'cancelled', p_task);
  if t.status_before is null or t.rego is null then return; end if;
  perform private.set_job_status(me.id, c, case
    when exists (select 1 from public.tasks o where o.rego = t.rego and o.type = 'Service'
                 and o.status in ('queued', 'in_progress')) then 'needs_service'::public.car_status
    when exists (select 1 from public.tasks o where o.rego = t.rego and o.type = 'Groom car'
                 and o.status in ('queued', 'in_progress')) then 'needs_groom'::public.car_status
    else t.status_before end);
end $$;

-- 6. Going Off, turning a login off, changing a role. ----------------------------------------------------------------
-- Off leaves a paused job with its person (Karlos, 17 Dec 2026).
create or replace function public.set_shift_status(p_status public.shift_status) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
begin
  if not private.works_any(me) then perform private.deny(); end if;
  update public.staff set shift_status = p_status where id = me.id and shift_status is distinct from p_status;
  if found then
    insert into public.task_log (staff_id, action) values (me.id, 'shift_changed');
    if p_status = 'off' then
      with moved as (
        update public.tasks set assigned_to = null
        where assigned_to = me.id and status = 'queued' and paused_at is null
          and (scheduled_for is null or scheduled_for <= private.yard_today())
        returning id, rego
      )
      insert into public.task_log (staff_id, action, task_id, rego, note)
      select me.id, 'reassigned', id, rego, me.name || ' is off' from moved;
    end if;
  end if;
end $$;

-- A paused job never gets here (check_staff_change refuses first); if one did, it would stay rather than lose its start.
create or replace function private.move_to_any(p_groomer uuid, p_by uuid, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  with moved as (
    update public.tasks set assigned_to = null
    where assigned_to = p_groomer and status = 'queued' and paused_at is null
    returning id, rego
  )
  insert into public.task_log (staff_id, action, task_id, rego, note)
  select p_by, 'reassigned', id, rego, p_note from moved;
end $$;

-- As 20261223000200_departments.sql, with a paused job counted as one in progress, in the same words.
create or replace function private.check_staff_change(me public.staff, t public.staff, p_role public.staff_role, p_active boolean)
returns void language plpgsql stable security definer set search_path = '' as $$
declare
  was_active_gm boolean := t.id is not null and t.active and t.role = 'gm';
  was_active_worker boolean := t.id is not null and t.active and private.works_any(t);
begin
  if me.role not in ('manager', 'gm', 'admin', 'team_manager') then perform private.deny(); end if;
  if t.role is not distinct from 'admin' or p_role = 'admin' then
    raise exception 'This login is managed by KP Enterprise.' using errcode = '42501';
  end if;
  if me.role = 'team_manager' then
    if (t.id is null and p_role not in ('groomer', 'sales', 'mechanic')) or (t.id is not null and p_role is distinct from t.role) then
      perform private.deny();
    end if;
    if t.id is not null and not private.manages(me, t) then
      raise exception 'You can only change people in your own department.';
    end if;
  end if;
  if (t.id is not null and t.id <> me.id and not private.manages(me, t))
     or (me.role <> 'team_manager' and p_role is distinct from t.role and not private.outranks(me.role, p_role)) then
    raise exception 'Only a general manager can change or appoint managers.';
  end if;
  if t.id = me.id and not p_active then
    raise exception 'You can''t turn off your own login.';
  end if;
  if was_active_gm and (p_role <> 'gm' or not p_active)
     and not exists (select 1 from public.staff where role = 'gm' and active and id <> t.id) then
    raise exception 'There must always be at least one active general manager.';
  end if;
  if was_active_worker and (p_role <> t.role or not p_active)
     and exists (select 1 from public.tasks where (status = 'in_progress' or paused_at is not null) and assigned_to = t.id) then
    raise exception '% has a job in progress. Try again once it''s finished.', t.name;
  end if;
end $$;

-- 7. The alert for the new person. A send-alerts from before this release knows no handed_over and sends nothing. ----
create or replace function private.push_alert() returns trigger
language plpgsql security definer set search_path = '' as $fn$
declare
  v_url text;
  v_secret text;
begin
  if new.action not in ('created', 'edited', 'finished', 'car_moved', 'handed_over')
     or new.at < now() - interval '2 minutes'
     or (new.action = 'created'
         and exists (select 1 from public.tasks t where t.id = new.task_id and t.scheduled_for > private.yard_today())) then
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
end $fn$;
