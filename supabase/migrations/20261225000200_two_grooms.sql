-- Phase 38, slice 2: the two grooms (docs/handoffs/phase-38.md, the slice 2 table and "Build decisions" 6 and 7). Needs
-- 20261225000100_pause_handover.sql applied first. Pure ASCII. Not written to run twice. No car is changed by it.
--
-- A car is groomed when it arrives and again when it is sold. What people read comes from the status and the Sold flag:
--   needs_groom            Needs groom               needs_groom and sold   Sold, needs groom
--   ready                  Ready                     ready and sold         Sold, ready for pickup
-- A car's "own" status is what it has with no Groom or Service job open. While one is open, each open Groom or Service
-- job keeps it in tasks.status_before (the same on every one), as before.
-- * Marking Sold makes the own status Needs groom and keeps the old one in cars.sold_from. An open Groom job is then the
--   final groom: nothing is added. An open Service job still shows Needs service until it is finished.
-- * Taking Sold off brings sold_from back, unless the car was groomed since it was sold (sold_from is then null). A car
--   sold before this release has none either, so its status stays as it is.
-- * A finished Service job puts back the status from before it (it was always Needs groom). Needs groom only when that
--   isn't known, or was Needs service already (an earlier Service job was flagged).
-- * A finished Groom job makes the car Ready, sold or not, as before, so one groom is enough for a car sold before its
--   arrival groom. mark_picked_up is unchanged: a sold car with no job waiting, groomed or not.
-- public.mark_sold(p_rego, p_send_groom, p_done_by) marks a car sold and, if asked, sends its Groom job to Any groomer
-- in the same transaction. It returns the new job's id, or null when it wasn't asked to send one or the car has an open
-- Groom job already. set_car_flag keeps working and does the same to the status, with no job.
-- public.mark_already_groomed(p_rego): department, branch and general managers and the admin say a car that shows Needs
-- groom has had its groom. It becomes Ready; logged as already_groomed.
-- Refusals, all P0001 unless shown:
--   'Only sales and managers can change Sold or Unavailable.'  42501, mark_sold and set_car_flag
--   '% is already sold.'                                       mark_sold: someone else did it first (no second job)
--   'Only managers can say a car is already groomed.'          42501, mark_already_groomed
--   '% does not need a groom.'                                 it is Ready, or in for a service
--   '% already has a Groom job waiting.'                       22023, finish or remove that job instead
--   'Unknown car: %' and '% has been picked up.'               private.board_car
--
-- Step 0 (read-only, before applying; all must be true, and the second query shows the cars sold now, whose status and
-- flags stay exactly as they are):
--   select to_regprocedure('public.mark_sold(text,boolean,timestamptz)') is null
--       and to_regprocedure('public.mark_already_groomed(text)') is null as free,
--     not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'cars'
--                 and column_name = 'sold_from') as column_free,
--     exists (select 1 from pg_enum where enumtypid = 'public.log_action'::regtype and enumlabel = 'already_groomed')
--       as enum_ready,
--     to_regclass('public.task_handovers') is not null as pause_ready;
--   select status, count(*) from public.cars where sold_at is not null and picked_up_at is null group by status;
--
-- Rollback (one transaction, after rolling back the app; cars keep the status they have):
--   drop function public.mark_sold(text, boolean, timestamptz), public.mark_already_groomed(text);
--   run, unchanged, the create or replace of finish_task (6 arguments) from 20261223000100_jobs.sql and the create
--     function public.set_car_flag from 20261222000100_cars.sql (write create or replace for both);
--   drop function private.set_own_status(uuid, public.cars, public.car_status);
--   drop trigger cars_clear_sold_from on public.cars;
--   drop function private.clear_sold_from();
--   alter table public.cars drop column sold_from;
--   delete from supabase_migrations.schema_migrations where name = 'two_grooms';

-- Applied while people use the board: wait at most 5 seconds for a table lock, then fail (and apply again).
set local lock_timeout = '5s';

alter table public.cars add column sold_from public.car_status;
comment on column public.cars.sold_from is
  'Phase 38: a sold car''s own status from before it was sold, until it is groomed. Null: nothing to bring back.';

-- Whatever takes Sold off (add_car and save_car bring a picked-up car back unsold), nothing is left to bring back.
create function private.clear_sold_from() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.sold_from := null;
  return new;
end $$;
create trigger cars_clear_sold_from before insert or update on public.cars
  for each row when (new.sold_at is null and new.sold_from is not null)
  execute function private.clear_sold_from();

-- Gives a car its own status (see the header): kept on its open Groom and Service jobs, and shown when neither is open.
-- The caller holds the tasks lock (row exclusive) and the car's row, in that order, as finish_task.
create function private.set_own_status(p_by uuid, c public.cars, p_status public.car_status) returns void
language plpgsql set search_path = '' as $$
begin
  update public.tasks set status_before = p_status
  where rego = c.rego and type in ('Groom car', 'Service') and status in ('queued', 'in_progress');
  perform private.set_job_status(p_by, c, case
    when exists (select 1 from public.tasks o where o.rego = c.rego and o.type = 'Service'
                 and o.status in ('queued', 'in_progress')) then 'needs_service'::public.car_status
    when exists (select 1 from public.tasks o where o.rego = c.rego and o.type = 'Groom car'
                 and o.status in ('queued', 'in_progress')) then 'needs_groom'::public.car_status
    else p_status end);
end $$;
revoke all on function private.clear_sold_from(), private.set_own_status(uuid, public.cars, public.car_status)
  from public, anon, authenticated, service_role;

-- As 20261222000100_cars.sql, and Sold moves the status (see the header).
create or replace function public.set_car_flag(p_rego text, p_flag text, p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  c public.cars;
  v_note text;
  v_own public.car_status;
begin
  if not private.sets_car_flags(me.role) then
    raise exception 'Only sales and managers can change Sold or Unavailable.' using errcode = '42501';
  end if;
  if p_flag is null or p_flag not in ('sold', 'unavailable') or p_on is null then
    raise exception 'Pick Sold or Unavailable.' using errcode = '22023';
  end if;
  -- Sold writes to the car's open jobs, so jobs are taken before the car, as everywhere.
  lock table public.tasks in row exclusive mode;
  c := private.board_car(upper(trim(p_rego)));
  if p_flag = 'sold' then
    if (c.sold_at is not null) = p_on then return; end if;
    -- What the car has without its open Groom or Service job. A job from before Phase 36 saved none.
    v_own := coalesce((select t.status_before from public.tasks t where t.rego = c.rego
      and t.type in ('Groom car', 'Service') and t.status in ('queued', 'in_progress') and t.status_before is not null
      limit 1), c.status);
    update public.cars set sold_at = case when p_on then now() end, sold_from = case when p_on then v_own end,
      changed_at = now() where rego = c.rego;
    if p_on then
      perform private.set_own_status(me.id, c, 'needs_groom');
    elsif c.sold_from is not null then
      perform private.set_own_status(me.id, c, c.sold_from);
    end if;
    v_note := case when p_on then 'Sold' else 'Not sold' end;
  else
    if c.unavailable = p_on then return; end if;
    update public.cars set unavailable = p_on, changed_at = now() where rego = c.rego;
    v_note := case when p_on then 'Unavailable' else 'Available' end;
  end if;
  insert into public.task_log (staff_id, action, rego, note) values (me.id, 'car_flag', c.rego, v_note);
end $$;

create function public.mark_sold(p_rego text, p_send_groom boolean, p_done_by timestamptz) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  v_rego text := upper(trim(p_rego));
  c public.cars;
begin
  if not private.sets_car_flags(me.role) then
    raise exception 'Only sales and managers can change Sold or Unavailable.' using errcode = '42501';
  end if;
  -- create_task's locks in its order (tasks, the rego's job lock, the car), since it runs below.
  lock table public.tasks in row exclusive mode;
  perform pg_advisory_xact_lock(hashtext('job car ' || coalesce(v_rego, '')));
  c := private.board_car(v_rego);
  if c.sold_at is not null then raise exception '% is already sold.', private.car_label(c.rego, c.registered); end if;
  perform public.set_car_flag(c.rego, 'sold', true);
  if not coalesce(p_send_groom, false)
     or exists (select 1 from public.tasks t where t.rego = c.rego and t.type = 'Groom car'
                and t.status in ('queued', 'in_progress')) then
    return null;
  end if;
  return public.create_task('Groom car'::public.task_type, ''::text, c.rego, null::public.task_priority,
    null::timestamptz, p_done_by, null::text, null::uuid, null::date, 'groomers'::public.staff_team, null::text,
    null::text, null::text, null::text, null::text, null::text);
end $$;

create function public.mark_already_groomed(p_rego text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  c public.cars;
begin
  if me.role not in ('team_manager', 'manager', 'gm', 'admin') then
    raise exception 'Only managers can say a car is already groomed.' using errcode = '42501';
  end if;
  lock table public.tasks in row exclusive mode;
  c := private.board_car(upper(trim(p_rego)));
  if exists (select 1 from public.tasks t where t.rego = c.rego and t.type = 'Groom car'
             and t.status in ('queued', 'in_progress')) then
    raise exception '% already has a Groom job waiting.', private.car_label(c.rego, c.registered) using errcode = '22023';
  end if;
  if c.status <> 'needs_groom' then
    raise exception '% does not need a groom.', private.car_label(c.rego, c.registered);
  end if;
  update public.cars set status = 'ready', sold_from = null, changed_at = now() where rego = c.rego;
  insert into public.task_log (staff_id, action, rego) values (me.id, 'already_groomed', c.rego);
end $$;

-- As 20261223000100_jobs.sql, but a Service job puts back the status from before it, and the final groom of a sold car
-- leaves nothing for taking Sold off to bring back.
create or replace function public.finish_task(p_task uuid, p_note text, p_flagged boolean, p_fuel text, p_slot text,
  p_back_slot text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  v_fuel text := nullif(lower(trim(p_fuel)), '');
  t public.tasks;
  c public.cars;
begin
  if not private.works_any(me) then perform private.deny(); end if;
  if v_fuel not in ('half', 'full') then raise exception 'Pick Half or Full.' using errcode = '22023'; end if;
  -- Lock order, as cancel_task: tasks, then a Groom or Service job's car, then the jobs (this one and the car's other
  -- open Groom or Service job), so a finish and a cancel on one car can't deadlock. Under the tasks lock a Groom or
  -- Service job's car can't change (update_task refuses it, and edit_car waits for the lock).
  lock table public.tasks in row exclusive mode;
  select * into c from public.cars
  where rego = (select rego from public.tasks where id = p_task and type in ('Groom car', 'Service'))
  for no key update;
  update public.tasks
  set status = 'done', finished_at = now(), finish_note = nullif(trim(p_note), ''), flagged = coalesce(p_flagged, false),
      fuel = case when fuel is not null then coalesce(v_fuel, fuel) end
  where id = p_task and status = 'in_progress' and assigned_to = me.id
  returning * into t;
  if not found then raise exception 'Only your job in progress can be finished.'; end if;
  insert into public.task_log (staff_id, action, task_id) values (me.id, 'finished', p_task);
  if t.rego is null then return; end if;
  if t.type = 'Move car' then
    if not t.flagged then perform private.move_on_finish(me.id, t, p_slot, p_back_slot); end if;
    return;
  end if;
  if t.type not in ('Groom car', 'Service') then return; end if;
  -- The car's other open Groom or Service job now puts back what this job alone leaves: Service done, the status from
  -- before it (status_before, the same on every one); Groom done, Ready; flagged, what sending it made (Needs service,
  -- or Needs groom for a Groom on a Ready car). Also
  -- when this job was sent before the release and saved nothing; only a flagged Groom job then can't say, so the other
  -- job keeps its own (review L-A).
  update public.tasks o set status_before = case
    when t.flagged and t.type = 'Service' then 'needs_service'::public.car_status
    when t.flagged and t.status_before is null then o.status_before
    when t.flagged and t.status_before = 'ready' then 'needs_groom'::public.car_status
    when t.flagged then t.status_before
    when t.type = 'Service' then coalesce(nullif(coalesce(o.status_before, t.status_before), 'needs_service'), 'needs_groom')
    else 'ready'::public.car_status end
  where o.rego = t.rego and o.type in ('Groom car', 'Service') and o.status in ('queued', 'in_progress');
  if t.flagged then return; end if;
  if t.type = 'Groom car' then update public.cars set sold_from = null where rego = c.rego and sold_from is not null; end if;
  -- ponytail: an earlier flagged Service job leaves the car Needs service with the status before that one lost, so this
  -- one then says Needs groom, as it always did. Read the flagged job's status_before if that matters.
  perform private.set_job_status(me.id, c, case
    when t.type = 'Service' and exists (select 1 from public.tasks o where o.rego = t.rego and o.type = 'Groom car'
                 and o.status in ('queued', 'in_progress')) then 'needs_groom'::public.car_status
    when t.type = 'Service' then coalesce(nullif(t.status_before, 'needs_service'), 'needs_groom')
    when exists (select 1 from public.tasks o where o.rego = t.rego and o.type = 'Service'
                 and o.status in ('queued', 'in_progress')) then null
    else 'ready'::public.car_status end);
end $$;

revoke execute on function public.mark_sold(text, boolean, timestamptz), public.mark_already_groomed(text)
  from public, anon, authenticated, service_role;
grant execute on function public.mark_sold(text, boolean, timestamptz), public.mark_already_groomed(text)
  to authenticated;
