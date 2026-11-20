-- Phase 6, task 0 (review finding a): a one-tap priority bump could quietly undo someone else's edit, because
-- update_task overwrote every field from the client's possibly stale copy. The client now sends the edited_at it
-- was looking at, and a newer edit refuses the change. Mirrors editTask() in src/domain/queue.ts.

-- The old version stays for the minutes between this migration and the new app going live: a page still running
-- the old app is asked to refresh instead of getting "function not found" (and can't skip the guard).
create or replace function public.update_task(
  p_task uuid,
  p_details text,
  p_rego text,
  p_priority public.task_priority,
  p_start_by timestamptz,
  p_done_by timestamptz
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  raise exception 'Groomers Bay has been updated. Refresh the page and try again.';
end $$;

-- p_expected_edited_at has no default: null is a real value ("never edited"), so every caller must send it.
create function public.update_task(
  p_task uuid,
  p_details text,
  p_rego text,
  p_priority public.task_priority,
  p_start_by timestamptz,
  p_done_by timestamptz,
  p_expected_edited_at timestamptz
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
  if t.edited_at is distinct from p_expected_edited_at then
    raise exception 'Someone just changed this job. Check it and try again.';
  end if;
  update public.tasks
  set details = coalesce(trim(p_details), ''), rego = v_rego, priority = p_priority,
      start_by = p_start_by, done_by = p_done_by, edited_at = now()
  where id = p_task;
  insert into public.task_log (staff_id, action, task_id, rego) values (me.id, 'edited', p_task, v_rego);
end $$;

revoke execute on function public.update_task(uuid, text, text, public.task_priority, timestamptz, timestamptz, timestamptz) from public, anon;
grant execute on function public.update_task(uuid, text, text, public.task_priority, timestamptz, timestamptz, timestamptz) to authenticated;
