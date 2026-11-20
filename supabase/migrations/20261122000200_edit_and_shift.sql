-- Phase 4: edit and reprioritise queued tasks, and the groomer's shift status.
-- Rules mirror canEdit() and can(staff, 'setShift') in src/domain/permissions.ts and editTask() in src/domain/queue.ts.

alter type public.log_action add value if not exists 'edited';
alter type public.log_action add value if not exists 'shift_changed';

create type public.shift_status as enum ('on_shift', 'on_break', 'off');
alter table public.staff add column shift_status public.shift_status not null default 'on_shift';
alter table public.tasks add column edited_at timestamptz;

-- The person who asked, Tracy or RJ can change a queued task's details, rego, priority and time. The type stays.
-- Every field is passed, so a cleared time or rego is cleared. The row lock means a Start at the same moment
-- either goes first (and the edit is refused) or waits for the edit.
create function public.update_task(
  p_task uuid,
  p_details text,
  p_rego text,
  p_priority public.task_priority,
  p_start_by timestamptz,
  p_done_by timestamptz
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  t public.tasks;
  v_rego text := nullif(upper(trim(p_rego)), '');
begin
  if me.role = 'groomer' then perform private.deny(); end if;
  select * into t from public.tasks where id = p_task for update;
  if not found then raise exception 'Unknown task: %', p_task; end if;
  if t.created_by <> me.id and me.role not in ('manager', 'gm') then perform private.deny(); end if;
  if t.status <> 'queued' then raise exception 'Only a queued task can be changed.'; end if;
  update public.tasks
  set details = coalesce(trim(p_details), ''), rego = v_rego, priority = p_priority,
      start_by = p_start_by, done_by = p_done_by, edited_at = now()
  where id = p_task;
  insert into public.task_log (staff_id, action, task_id, rego) values (me.id, 'edited', p_task, v_rego);
end $$;

-- Only the groomer sets his own status. Information for the office, never a block on sending tasks.
create function public.set_shift_status(p_status public.shift_status) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
begin
  if me.role <> 'groomer' then perform private.deny(); end if;
  -- Only a real change is written and logged, so tapping the current status again adds nothing.
  update public.staff set shift_status = p_status where id = me.id and shift_status is distinct from p_status;
  if found then
    insert into public.task_log (staff_id, action) values (me.id, 'shift_changed');
  end if;
end $$;

-- New functions are executable by everyone by default; only signed-in staff may call these.
revoke execute on function public.update_task(uuid, text, text, public.task_priority, timestamptz, timestamptz) from public, anon;
revoke execute on function public.set_shift_status(public.shift_status) from public, anon;
grant execute on function public.update_task(uuid, text, text, public.task_priority, timestamptz, timestamptz) to authenticated;
grant execute on function public.set_shift_status(public.shift_status) to authenticated;

-- A reset also puts the groomer back on shift.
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
  update public.staff set shift_status = 'on_shift' where true;
  perform private.seed_cars();
  perform private.seed_tasks();
end $$;

-- Live updates when Eyad changes his status (reads stay staff-only under row-level security).
alter publication supabase_realtime add table public.staff;
