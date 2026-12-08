-- Phase 26: staff can't see what the admin login (KP) did; they only see people on site (Karlos, 8 Dec 2026).
-- This supersedes the note in 20261203000100_admin_role.sql that "everything an admin did ... stays visible to
-- everyone, with the admin's name": from here on it is for an admin only, and staff see "Office" where it must show.
-- 1. task_log rows the admin did are for an admin only. Not the general manager either. Hiding follows the actor's
--    current role: rows a login did are hidden while it is an admin (turned off or not), and shown again if it ever
--    stops being one.
-- 2. Boards still reload when the admin acts: every task_log insert adds a board_pings row (a number and a time, no
--    name, no rego), and the app listens to those instead of the log.
-- 3. job_history dates a job the admin cancelled by when it was cancelled (private.cancelled_at), not when it was made.
-- 4. car_notes_for names the admin "Office" to everyone but an admin (an admin still sees "Karlos (KP)").
-- 5. claim_task's refusals name the job's owner "Office" when that is the admin and the caller isn't.
-- 6. Nobody else can be named Office (private.clean_name).
-- Feedback keeps "Karlos (KP)": staff write to KP there on purpose. The app follows the same rules (displayName and
-- seenBy in src/domain/permissions.ts). Rollback: docs/handoffs/phase-26.md.
-- Accepted: the admin's staff row, tasks.created_by and assigned_to, task_photos.uploaded_by and storage object owners
-- stay readable to signed-in staff. The name is no longer shown there, but the ids are not secret.
set local lock_timeout = '5s';

-- 0. Nobody may already be named Office, or staff couldn't tell them from the admin. ----------------------------------
do $$
begin
  if exists (select 1 from public.staff where regexp_replace(lower(normalize(name, NFKC)), U&'[ ''\2019-]', '', 'g') = 'office') then
    raise exception 'A login is already named Office (in some case or spacing). Rename it on the Staff page first.';
  end if;
end $$;

-- 1. The admin ids, read as the owner, so no rule on public.staff can ever empty the list and show the admin's rows. -
create function private.admin_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(id), '{}') from public.staff where role = 'admin';
$$;
revoke execute on function private.admin_ids() from public, anon;
grant execute on function private.admin_ids() to authenticated;

-- A restrictive rule, so it only narrows "staff can read" and "sign-in changes for gm and admin". The caller's role and
-- the admin ids are each read once per query (InitPlans), so it stays cheap on the board's 7-day load. staff_id is
-- never null. Realtime follows it: staff devices don't hear the admin's inserts (hence the pings below).
create policy "admin actions for admin" on public.task_log as restrictive for select to authenticated
  using ((select private.my_role()) = 'admin' or staff_id <> all ((select private.admin_ids())::uuid[]));
comment on policy "admin actions for admin" on public.task_log is
  'Phase 26: rows a login with role admin did (by its current role) are read only by an admin. Staff see Office instead.';

-- 2. Board pings. task_log stays in the Realtime publication as it was; the app just listens here instead. ----------
create table public.board_pings (
  id bigint generated always as identity primary key,
  at timestamptz not null default now()
);
alter table public.board_pings enable row level security;
revoke all on public.board_pings from anon, authenticated;
grant select on public.board_pings to authenticated;
create policy "staff can read" on public.board_pings for select to authenticated using ((select private.is_staff()));

-- One ping per statement that logs, whoever did it. Insert only, so it never waits on another write.
create function private.board_ping() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.board_pings default values;
  return null;
end $$;
revoke execute on function private.board_ping() from public, anon, authenticated;
create trigger task_log_board_ping after insert on public.task_log for each statement execute function private.board_ping();
alter publication supabase_realtime add table public.board_pings;

-- A ping is only needed for a moment: pg_cron clears those over a day old, every hour (as postgres, like the others).
select cron.schedule('remove-old-board-pings', '37 * * * *', 'delete from public.board_pings where at < now() - interval ''1 day''');

-- 3. When a job was cancelled, read as the owner: only that time, for one job. ----------------------------------------
create function private.cancelled_at(p_task uuid) returns timestamptz
language sql stable security definer set search_path = '' as $$
  select max(at) from public.task_log where task_id = p_task and action = 'cancelled';
$$;
revoke execute on function private.cancelled_at(uuid) from public, anon;
grant execute on function private.cancelled_at(uuid) to authenticated;

-- As 20261127000000_more_groomers.sql, the same columns, but the cancel time comes from private.cancelled_at. Still
-- security_invoker, so "sorted it myself" rows the admin did stay hidden. create or replace keeps its grants.
create or replace view public.job_history with (security_invoker = true) as
  select
    t.id::text as id,
    (case t.status when 'done' then 'done' else 'cancelled' end)::text as kind,
    case
      when t.status = 'done' then t.finished_at
      else coalesce(private.cancelled_at(t.id), t.created_at)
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

-- 4. As 20261213000000_note_photos_later.sql, but the admin is "Office" unless the caller is an admin. Same signature,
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

-- 5. As 20261205000000_booked_jobs.sql, but "Office's already on it." and "That job is for Office." when the owner is the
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

-- 6. As 20261203000100_admin_role.sql, plus: not Office in any case, with spaces, hyphens and apostrophes taken out
-- (staffNameProblem in the app, same words). create or replace keeps its grants (none: only the staff functions call it).
create or replace function private.clean_name(p_name text) returns text
language plpgsql immutable set search_path = '' as $$
declare
  v text := trim(coalesce(p_name, ''));
begin
  if length(v) not between 1 and 30 then raise exception 'A name needs 1 to 30 characters.'; end if;
  if normalize(v, NFKC) !~ U&'^[[:alpha:]\0300-\036F ''\2019-]+$' then
    raise exception 'Names can only have letters, spaces, hyphens and apostrophes.';
  end if;
  if regexp_replace(lower(normalize(v, NFKC)), U&'[ ''\2019-]', '', 'g') = 'office' then
    raise exception 'Office is the name staff see for KP Enterprise. Pick another name.';
  end if;
  return v;
end $$;
