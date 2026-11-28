-- Phase 14: booked jobs. A job can be booked for a later day at the yard (tasks.scheduled_for). It is live from
-- midnight yard time on that day: before then it is only on the calendar, and the database refuses to start or claim
-- it. The same rule as isLive in supabase/functions/_shared/alertRules.ts. No pushes for booked jobs for now.
-- Not written to run twice.

-- The booked day at the yard. Null is ready now (every job before this, and the sample data).
alter table public.tasks add column scheduled_for date;

-- Today's date at the yard.
create function private.yard_today() returns date
language sql stable set search_path = '' as $$
  select (now() at time zone 'Pacific/Auckland')::date;
$$;

-- A day a job can be booked for: today at the yard up to 90 days ahead. Null (ready now) is always fine.
create function private.check_booked_day(p_day date) returns void
language plpgsql stable set search_path = '' as $$
begin
  if p_day < private.yard_today() then raise exception 'A job can''t be booked for a day that has passed.'; end if;
  if p_day > private.yard_today() + 90 then raise exception 'A job can be booked up to 90 days ahead.'; end if;
end $$;

-- Create gains p_scheduled_for. A job that isn't live yet never asks "is busy" (the groomer may be free by then); the
-- "For" check still runs. The old signature goes: with the default, an open tab on the old app still reaches this one
-- and makes a job that is ready now. Otherwise the same as 20261127000000_more_groomers.sql.
drop function public.create_task(public.task_type, text, text, public.task_priority, timestamptz, timestamptz, text, uuid);
create function public.create_task(
  p_type public.task_type,
  p_details text default '',
  p_rego text default null,
  p_priority public.task_priority default null,
  p_start_by timestamptz default null,
  p_done_by timestamptz default null,
  p_choice text default null,
  p_assigned_to uuid default null,
  p_scheduled_for date default null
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
  perform private.check_booked_day(p_scheduled_for);

  if p_assigned_to is not null then
    g := private.lock_groomer(p_assigned_to);
    if p_choice is null and (p_scheduled_for is null or p_scheduled_for <= private.yard_today())
       and exists (select 1 from public.tasks where assigned_to = g.id and status = 'in_progress') then
      raise exception '% is busy: choose "Add to queue" or "I''ll sort it myself".', g.name;
    end if;
  end if;

  if p_choice = 'self' then
    insert into public.task_log (staff_id, action, rego) values (me.id, 'sorted_myself', v_rego);
    return null;
  end if;

  insert into public.tasks (type, details, rego, priority, start_by, done_by, created_by, assigned_to, scheduled_for)
  values (p_type, coalesce(trim(p_details), ''), v_rego, p_priority, p_start_by, p_done_by, me.id, p_assigned_to, p_scheduled_for)
  returning id into v_id;
  insert into public.task_log (staff_id, action, task_id, rego) values (me.id, 'created', v_id, v_rego);
  return v_id;
end $$;

-- Update gains p_scheduled_for, passed every time like the other fields (null clears it). The day is checked only
-- when it changes, so a job whose day has come can still be edited. No default: the 8-argument version below stays.
-- Otherwise the same as 20261203000100_admin_role.sql.
create function public.update_task(
  p_task uuid,
  p_details text,
  p_rego text,
  p_priority public.task_priority,
  p_start_by timestamptz,
  p_done_by timestamptz,
  p_expected_edited_at timestamptz,
  p_assigned_to uuid,
  p_scheduled_for date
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
  if t.created_by <> me.id and me.role not in ('manager', 'gm', 'admin') then perform private.deny(); end if;
  if t.status <> 'queued' then raise exception 'Only a queued task can be changed.'; end if;
  if t.edited_at is distinct from p_expected_edited_at then
    raise exception 'Someone just changed this job. Check it and try again.';
  end if;
  if p_scheduled_for is distinct from t.scheduled_for then perform private.check_booked_day(p_scheduled_for); end if;
  update public.tasks
  set details = coalesce(trim(p_details), ''), rego = v_rego, priority = p_priority,
      start_by = p_start_by, done_by = p_done_by, assigned_to = p_assigned_to, scheduled_for = p_scheduled_for, edited_at = now()
  where id = p_task;
  insert into public.task_log (staff_id, action, task_id, rego) values (me.id, 'edited', p_task, v_rego);
end $$;

-- The 8-argument update (an open tab on the old app) keeps the job's booked day instead of clearing it. It isn't a
-- "refresh" stub: the admin pgTAP checks still call it. The day is read before the lock, which is safe: if it changed
-- since, so did edited_at, and the stale-edit check refuses. The 7-argument stub stays as it is. Its grants stay.
create or replace function public.update_task(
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
begin
  perform public.update_task(p_task, p_details, p_rego, p_priority, p_start_by, p_done_by, p_expected_edited_at, p_assigned_to,
    (select t.scheduled_for from public.tasks t where t.id = p_task));
end $$;

-- "I'm on it" refuses a job before its day, with the app's words (src/domain/queue.ts). Otherwise the same as
-- 20261203000100_admin_role.sql (create or replace keeps its grants).
create or replace function public.claim_task(p_task uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  v_rego text;
  v_owner text;
  v_status public.task_status;
  v_day date;
begin
  if me.role not in ('groomer', 'admin') then perform private.deny(); end if;
  perform 1 from public.staff where id = me.id and active and role = me.role for no key update;
  if not found then perform private.deny(); end if;
  if exists (select 1 from public.tasks where assigned_to = me.id and status = 'in_progress') then
    raise exception 'You already have a job in progress. Finish it first.';
  end if;
  update public.tasks set assigned_to = me.id, status = 'in_progress', started_at = now()
  where id = p_task and status = 'queued' and assigned_to is null
    and (scheduled_for is null or scheduled_for <= private.yard_today())
  returning rego into v_rego;
  if not found then
    select t.status, s.name, t.scheduled_for into v_status, v_owner, v_day
    from public.tasks t left join public.staff s on s.id = t.assigned_to
    where t.id = p_task;
    if not found then raise exception 'Unknown task: %', p_task; end if;
    if v_status = 'in_progress' then raise exception '%''s already on it.', v_owner; end if;
    if v_status <> 'queued' then raise exception 'This task is already over.'; end if;
    -- The same order as claimTask in the app: whose job it is comes before its day.
    if v_owner is not null then raise exception 'That job is for %.', v_owner; end if;
    if v_day > private.yard_today() then
      raise exception 'This job is booked for %. It can''t be started before then.', to_char(v_day, 'FMDay FMDD FMMonth');
    end if;
    -- Released to Any groomer between the update and this look: there's no one to name.
    raise exception 'That job just changed. Try again.';
  end if;
  insert into public.task_log (staff_id, action, task_id, rego) values (me.id, 'claimed', p_task, v_rego);
end $$;

-- Start refuses a job before its day too. Otherwise the same as 20261203000100_admin_role.sql.
create or replace function public.start_task(p_task uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  v_day date;
begin
  if me.role not in ('groomer', 'admin') then perform private.deny(); end if;
  perform 1 from public.staff where id = me.id and active and role = me.role for no key update;
  if not found then perform private.deny(); end if;
  if exists (select 1 from public.tasks where assigned_to = me.id and status = 'in_progress') then
    raise exception 'You already have a job in progress. Finish it first.';
  end if;
  update public.tasks set status = 'in_progress', started_at = now()
  where id = p_task and status = 'queued' and assigned_to = me.id
    and (scheduled_for is null or scheduled_for <= private.yard_today());
  if not found then
    if not exists (select 1 from public.tasks where id = p_task) then raise exception 'Unknown task: %', p_task; end if;
    if not exists (select 1 from public.tasks where id = p_task and status = 'queued') then
      raise exception 'Only a queued task can be started.';
    end if;
    select scheduled_for into v_day from public.tasks where id = p_task and assigned_to = me.id;
    if v_day > private.yard_today() then
      raise exception 'This job is booked for %. It can''t be started before then.', to_char(v_day, 'FMDay FMDD FMMonth');
    end if;
    raise exception 'That job isn''t in your queue.';
  end if;
  insert into public.task_log (staff_id, action, task_id) values (me.id, 'started', p_task);
end $$;

-- Going Off moves only the groomer's live queued jobs to Any groomer: a job booked for a later day stays with the
-- groomer it names (Karlos, 28 Nov 2026), and goes live in their queue on its day. Hiding a groomer, a role change
-- and turning a login off still call private.move_to_any, which moves every queued job: the person is gone. The same
-- rule as moveQueuedToAny in src/domain/queue.ts. Otherwise the same as 20261203000100_admin_role.sql (grants stay).
create or replace function public.set_shift_status(p_status public.shift_status) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
begin
  if me.role not in ('groomer', 'admin') then perform private.deny(); end if;
  -- Only a real change is written and logged, so tapping the current status again adds nothing.
  update public.staff set shift_status = p_status where id = me.id and shift_status is distinct from p_status;
  if found then
    insert into public.task_log (staff_id, action) values (me.id, 'shift_changed');
    if p_status = 'off' then
      with moved as (
        update public.tasks set assigned_to = null
        where assigned_to = me.id and status = 'queued'
          and (scheduled_for is null or scheduled_for <= private.yard_today())
        returning id, rego
      )
      insert into public.task_log (staff_id, action, task_id, rego, note)
      select me.id, 'reassigned', id, rego, me.name || ' is off' from moved;
    end if;
  end if;
end $$;

-- No push when a booked job is created or moved before its day (Karlos, 28 Nov 2026): nothing at booking, nothing
-- on the day, nothing when Hide moves it. A job booked for today is live and still pushes. send-alerts applies the
-- same rule (alertRules.ts); this saves the call. Otherwise the same as 20261127000000_more_groomers.sql.
create or replace function private.push_alert() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_url text;
  v_secret text;
begin
  if new.action not in ('created', 'edited', 'started', 'finished', 'claimed', 'reassigned', 'released')
     or new.at < now() - interval '2 minutes'
     or (new.action in ('created', 'reassigned')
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
end $$;

-- Helpers stay out of the API; the new signatures are for signed-in staff only, like the ones they replace.
revoke execute on function private.yard_today() from public, anon, authenticated;
revoke execute on function private.check_booked_day(date) from public, anon, authenticated;
revoke execute on function public.create_task(public.task_type, text, text, public.task_priority, timestamptz, timestamptz, text, uuid, date) from public, anon;
revoke execute on function public.update_task(uuid, text, text, public.task_priority, timestamptz, timestamptz, timestamptz, uuid, date) from public, anon;
grant execute on function public.create_task(public.task_type, text, text, public.task_priority, timestamptz, timestamptz, text, uuid, date) to authenticated;
grant execute on function public.update_task(uuid, text, text, public.task_priority, timestamptz, timestamptz, timestamptz, uuid, date) to authenticated;
