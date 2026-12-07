-- Phase 26: staff can't see what the admin login (KP) did; they only see people on site (Karlos, 8 Dec 2026).
-- 1. task_log rows the admin did are for an admin only. Not the general manager either.
-- 2. car_notes_for names the admin "Office" to everyone but an admin (an admin still sees "Karlos (KP)").
-- 3. claim_task's refusals name the job's owner "Office" when that is the admin and the caller isn't.
-- Feedback keeps "Karlos (KP)": staff write to KP there on purpose. The app follows the same rule (displayName and
-- seenBy in src/domain/permissions.ts). Rollback: docs/handoffs/phase-26.md.
-- The admin's staff row and tasks.created_by stay readable to signed-in staff: the name is no longer shown, not secret.

-- 1. A restrictive rule, so it only narrows "staff can read" and "sign-in changes for gm and admin". The caller's role is
-- read once per query, and the admin ids once per query too (an uncorrelated array, as an InitPlan), so it stays cheap on
-- the board's 7-day load. staff_id is never null. Realtime follows it: staff devices don't hear the admin's inserts.
create policy "admin actions for admin" on public.task_log as restrictive for select to authenticated
  using ((select private.my_role()) = 'admin'
         or staff_id <> all (array(select s.id from public.staff s where s.role = 'admin')));

-- 2. As 20261213000000_note_photos_later.sql, but the admin is "Office" unless the caller is an admin. Same signature,
-- so create or replace keeps its grants (authenticated only).
create or replace function public.car_notes_for(p_rego text)
returns table (id uuid, body text, author_name text, created_at timestamptz, mine boolean, photo_paths text[], photo_added_by text[])
language sql stable security definer set search_path = '' as $$
  select n.id, n.body,
         case when s.role <> 'admin' then s.name
              when (select private.my_role()) = 'admin' then s.name || ' (KP)'
              else 'Office' end,
         n.created_at,
         n.created_by = (select auth.uid()),
         array(select p.path from public.car_note_photos p where p.note_id = n.id order by p.created_at, p.path),
         array(select case when a.role <> 'admin' then a.name
                           when (select private.my_role()) = 'admin' then a.name || ' (KP)'
                           else 'Office' end
               from public.car_note_photos p join public.staff a on a.id = p.added_by
               where p.note_id = n.id order by p.created_at, p.path)
  from public.car_notes n
  join public.staff s on s.id = n.created_by
  where (select private.is_staff())
    and (select private.car_notes_on())
    and n.rego = upper(trim(p_rego))
  order by n.created_at desc, n.id;
$$;

-- 3. As 20261205000000_booked_jobs.sql, but "Office's already on it." and "That job is for Office." when the owner is the
-- admin and the caller isn't (the app's words: claimTask in src/domain/queue.ts). create or replace keeps its grants.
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
    select t.status, case when s.role = 'admin' and me.role <> 'admin' then 'Office' else s.name end, t.scheduled_for
    into v_status, v_owner, v_day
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
