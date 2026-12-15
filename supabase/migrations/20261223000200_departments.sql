-- Phase 36, departments (owner's answers of 16 Dec 2026, docs/handoffs/phase-36.md). Needs 20261223000100_jobs.sql
-- applied first. Pure ASCII. Not written to run twice. Database names stay (staff_team, staff.team, team_manager);
-- only the words people read say "department".
--
-- 1. Departments are New cars, Used cars and Service, separate from role: a groomer, a sales person and a department
--    manager (role team_manager) can each be in any of the three, or (not a department manager) none yet. There is no
--    Groomers department any more: the enum keeps the value (one can't be dropped) but every write of it is refused
--    (22023), and every person whose team is 'groomers' gets none, to be set by hand on the Staff page. Branch
--    managers, general managers and the admin have none, as before.
-- 2. A department manager manages the groomers and sales people in their own department (never themselves): they add
--    them (into their own department only), rename them, set their work email, reset their PIN or password, unlock
--    their sign-in and turn them off or on. They never change a role or move anyone between departments; only a
--    branch manager, general manager or admin does (set_staff_team, update_staff), as before.
-- 3. Turning a login off, or a role change, waits while the person has a job in progress: groomers as before, and now
--    the service department too (private.works_any). So does a move into or out of Service that changes whether they
--    work the Service queue.
-- 4. Every job records the sender's department when it was sent (tasks.sender_team, null for a sender with none), and
--    public.department_report(from, to) counts jobs by sending and receiving department for Reports.
-- 5. The refusal "You can only change people in your own team." now says "department": unlock_sign_in, clear_pin,
--    make_temp_password and remove_password are re-created exactly as their latest definitions with only that word
--    changed (as listed below each).
--
-- Rollback (one transaction, before the rollback of 20261223000100_jobs.sql; proved on the dev stack, see the handoff):
-- drop function public.department_report(date, date); drop trigger tasks_sender_team on public.tasks; drop function
-- private.fill_sender_team(); alter table public.tasks drop column sender_team; alter table public.staff drop constraint
-- staff_team_fits_role; re-run, as create or replace, private.fill_team, private.manages, private.check_staff_change,
-- public.add_staff, public.update_staff, public.set_staff_team and public.unlock_sign_in from 20261221000100_teams.sql,
-- public.make_temp_password and public.remove_password from 20261221000200_reset_and_own_email.sql (remove_password
-- was made with create function there: write create or replace), public.clear_pin and public.set_staff_active from
-- 20261221000300_remove_reset_links.sql, and private.check_team from 20261223000100_jobs.sql; then
--   update public.staff set team = 'groomers' where role = 'groomer';
-- and add staff_team_fits_role back as in 20261223000100_jobs.sql; delete this migration's schema_migrations row.
-- Every function here is create or replace except department_report and fill_sender_team, so grants are kept.
--
-- Step 0 (read-only, before applying): who changes and what the jobs report would start from.
--   select id, name, role, team from public.staff where team = 'groomers' order by name;  -- each becomes no department
--   select count(*) from public.staff where team = 'groomers' and role <> 'groomer';     -- must be 0 (the old check)

-- Applied while people use the board: wait at most 5 seconds for a table lock, then fail (and apply again).
set local lock_timeout = '5s';

-- 1. Departments. ----------------------------------------------------------------------------------------------------
alter table public.staff drop constraint staff_team_fits_role;

-- The roles with no department lose any, whoever writes the row; the Groomers team is refused for every write.
create or replace function private.fill_team() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.team = 'groomers' then
    raise exception 'There is no Groomers department any more. Pick New cars, Used cars or Service.' using errcode = '22023';
  end if;
  if new.role in ('manager', 'gm', 'admin') then new.team := null; end if;
  return new;
end $$;

update public.staff set team = null where team = 'groomers';

alter table public.staff add constraint staff_team_fits_role check (coalesce(team is distinct from 'groomers' and case role
  when 'team_manager' then team is not null
  when 'groomer' then true
  when 'sales' then true
  else team is null end, false));

-- Whether a department fits a role, with the words to show.
create or replace function private.check_team(p_role public.staff_role, p_team public.staff_team) returns void
language plpgsql immutable set search_path = '' as $$
begin
  if p_team = 'groomers' then
    raise exception 'There is no Groomers department any more. Pick New cars, Used cars or Service.' using errcode = '22023';
  end if;
  if p_role = 'team_manager' and p_team is null then
    raise exception 'A department manager needs a department: New cars, Used cars or Service.';
  end if;
  if p_team is not null and p_role not in ('groomer', 'sales', 'team_manager') then
    raise exception 'That department doesn''t fit their role.';
  end if;
end $$;

-- 2. Who manages whom: a department manager, the groomers and sales people in their own department.
create or replace function private.manages(me public.staff, t public.staff) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(t.role <> 'admin' and case me.role
    when 'gm' then true
    when 'admin' then true
    when 'manager' then t.role in ('groomer', 'sales', 'team_manager')
    when 'team_manager' then t.role in ('groomer', 'sales') and t.team = me.team and t.id <> me.id
    else false end, false);
$$;

-- As 20261221000100_teams.sql, with a department manager's new limits: they add a groomer or sales person (add_staff
-- keeps it to their own department) and turn their own department's people off or on, never change a role. A job in
-- progress holds back turning off or a role change for everyone who works jobs (private.works_any), not only groomers.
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
    if (t.id is null and p_role not in ('groomer', 'sales')) or (t.id is not null and p_role is distinct from t.role) then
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
     and exists (select 1 from public.tasks where status = 'in_progress' and assigned_to = t.id) then
    raise exception '% has a job in progress. Try again once it''s finished.', t.name;
  end if;
end $$;

-- As 20261221000100_teams.sql, open to a department manager, who adds into their own department only.
create or replace function public.add_staff(p_id uuid, p_login text, p_name text, p_role public.staff_role,
  p_team public.staff_team default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  v_name text := private.clean_name(p_name);
begin
  if me.role not in ('manager', 'gm', 'admin', 'team_manager') then perform private.deny(); end if;
  perform private.lock_staff();
  me := private.caller();
  perform private.check_staff_change(me, null, p_role, true);
  if me.role = 'team_manager' and p_team is distinct from me.team then
    raise exception 'You can only add people to your own department.';
  end if;
  perform private.check_team(p_role, p_team);
  if exists (select 1 from public.staff where login = p_login) then raise exception 'That login is taken.'; end if;
  if not exists (
    select 1 from auth.users
    where id = p_id and email = p_login || '@groomersbay.test' and created_at > now() - interval '5 minutes'
  ) then
    raise exception 'That login isn''t ready. Try adding them again.';
  end if;
  insert into public.staff (id, login, name, role, rank, team)
  values (p_id, p_login, v_name, p_role, private.rank_for(p_role), p_team);
  insert into public.task_log (staff_id, action, target_staff_id) values (me.id, 'staff_added', p_id);
end $$;

-- As 20261221000100_teams.sql: a groomer now keeps their department through a role change too.
create or replace function public.update_staff(p_staff uuid, p_name text, p_role public.staff_role) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  t public.staff;
  v_name text := private.clean_name(p_name);
  v_team public.staff_team;
begin
  if me.role not in ('manager', 'gm', 'admin', 'team_manager') then perform private.deny(); end if;
  perform private.lock_staff();
  me := private.caller();
  select * into t from public.staff where id = p_staff;
  if not found then raise exception 'Unknown staff member.'; end if;
  perform private.check_staff_change(me, t, p_role, t.active);
  v_team := case when p_role in ('groomer', 'sales', 'team_manager') then t.team end;
  perform private.check_team(p_role, v_team);
  update public.staff set name = v_name, role = p_role, rank = private.rank_for(p_role), team = v_team where id = p_staff;
  insert into public.task_log (staff_id, action, target_staff_id) values (me.id, 'staff_changed', p_staff);
  if t.role = 'groomer' and t.active and p_role <> 'groomer' then
    perform private.move_to_any(t.id, me.id, t.name || ' is no longer on the board');
  end if;
end $$;

-- As 20261221000100_teams.sql: groomers have a department to choose too. Branch manager, general manager and admin only.
create or replace function public.set_staff_team(p_staff uuid, p_team public.staff_team) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  t public.staff;
  v_moved public.staff;
begin
  if me.role not in ('manager', 'gm', 'admin') then perform private.deny(); end if;
  perform private.lock_staff();
  me := private.caller();
  if me.role not in ('manager', 'gm', 'admin') then perform private.deny(); end if;
  select * into t from public.staff where id = p_staff;
  if not found then raise exception 'Unknown staff member.'; end if;
  perform private.check_staff_change(me, t, t.role, t.active);
  if t.role not in ('groomer', 'sales', 'team_manager') then
    raise exception 'Only groomers, sales people and department managers have a department.';
  end if;
  perform private.check_team(t.role, p_team);
  -- Moving into or out of Service changes whether they work the Service queue, so it waits for a job in progress, as
  -- turning a login off does (check_staff_change). claim_task's lock on their row keeps a claim from slipping in.
  v_moved := t;
  v_moved.team := p_team;
  if private.works_any(t) <> private.works_any(v_moved)
     and exists (select 1 from public.tasks where status = 'in_progress' and assigned_to = t.id) then
    raise exception '% has a job in progress. Try again once it''s finished.', t.name;
  end if;
  update public.staff set team = p_team where id = p_staff;
  insert into public.task_log (staff_id, action, target_staff_id) values (me.id, 'staff_changed', p_staff);
end $$;

-- As 20261221000300_remove_reset_links.sql, open to a department manager (check_staff_change keeps them to their own
-- department's groomers and sales people). A department manager can't turn a feedback reader's login off or on (the
-- reader-logins refusal of clear_pin and the others); a branch or general manager still can, as before.
create or replace function public.set_staff_active(p_staff uuid, p_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  t public.staff;
begin
  if me.role not in ('manager', 'gm', 'admin', 'team_manager') then perform private.deny(); end if;
  if not p_active then
    perform pg_advisory_xact_lock(hashtextextended('staff_password:' || p_staff::text, 0));
    delete from private.staff_passwords where staff_id = p_staff and temporary;
  end if;
  delete from private.sign_in_codes where staff_id = p_staff;
  perform private.lock_staff();
  me := private.caller();
  select * into t from public.staff where id = p_staff;
  if not found then raise exception 'Unknown staff member.'; end if;
  perform private.check_staff_change(me, t, t.role, p_active);
  if me.role = 'team_manager' and exists (select 1 from private.feedback_readers r where r.staff_id = t.id) then
    raise exception 'This login is managed by KP Enterprise.' using errcode = '42501';
  end if;
  update public.staff set active = p_active where id = p_staff;
  insert into public.task_log (staff_id, action, target_staff_id) values (me.id, 'staff_changed', p_staff);
  if not p_active then
    delete from private.pin_ok where staff_id = p_staff;
  end if;
  if t.role = 'groomer' and t.active and not p_active then
    perform private.move_to_any(t.id, me.id, t.name || ' is no longer on the board');
  end if;
end $$;

-- As 20261221000100_teams.sql, with only "team" in the refusal changed to "department".
create or replace function public.unlock_sign_in(p_staff uuid, p_email_hash text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  t public.staff;
begin
  if me.role not in ('manager', 'gm', 'admin', 'team_manager') then perform private.deny(); end if;
  if p_email_hash is null or p_email_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'unlock_sign_in needs the 64-hex email hash.' using errcode = '22023';
  end if;
  perform private.lock_staff();
  me := private.caller();
  if me.role not in ('manager', 'gm', 'admin', 'team_manager') then perform private.deny(); end if;
  select * into t from public.staff where id = p_staff;
  if found and t.id = me.id then
    raise exception 'Ask someone else to unlock your sign-in.';
  end if;
  if not found or not t.active then
    raise exception 'Only an active login can be unlocked.';
  end if;
  if t.role = 'admin' then
    raise exception 'This login is managed by KP Enterprise.' using errcode = '42501';
  end if;
  if not private.manages(me, t) then
    if me.role = 'team_manager' then raise exception 'You can only change people in your own department.'; end if;
    raise exception 'Only a general manager can unlock a manager''s sign-in.';
  end if;
  if me.role <> 'admin' and exists (select 1 from private.feedback_readers r where r.staff_id = t.id) then
    raise exception 'This login is managed by KP Enterprise.' using errcode = '42501';
  end if;
  update private.pin_tries set account_key = null where id in (
    select id from private.pin_tries where account_key in (p_email_hash, 'staff:' || p_staff) for update skip locked);
  insert into public.task_log (staff_id, action, target_staff_id) values (me.id, 'sign_in_unlocked', p_staff);
end $$;

-- As 20261221000300_remove_reset_links.sql, with only "team" in the refusal changed to "department".
create or replace function public.clear_pin(p_staff uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  t public.staff;
begin
  if me.role not in ('manager', 'gm', 'admin', 'team_manager') then perform private.deny(); end if;
  delete from private.sign_in_codes where staff_id = p_staff;
  perform private.lock_staff();
  me := private.caller();
  if me.role not in ('manager', 'gm', 'admin', 'team_manager') then perform private.deny(); end if;
  select * into t from public.staff where id = p_staff;
  if found and t.id = me.id then
    raise exception 'Use Change PIN on your Profile.';
  end if;
  if not found or not t.active then
    raise exception 'Only an active login can have its PIN reset.';
  end if;
  if t.role = 'admin' then
    raise exception 'This login is managed by KP Enterprise.' using errcode = '42501';
  end if;
  if not private.manages(me, t) then
    if me.role = 'team_manager' then raise exception 'You can only change people in your own department.'; end if;
    raise exception 'Only a general manager can reset a manager''s PIN.';
  end if;
  if me.role <> 'admin' and exists (select 1 from private.feedback_readers r where r.staff_id = t.id) then
    raise exception 'This login is managed by KP Enterprise.' using errcode = '42501';
  end if;
  if not exists (select 1 from auth.users u where u.id = p_staff and private.has_pin(u.encrypted_password, u.raw_app_meta_data)) then
    raise exception 'They have no PIN to reset.';
  end if;
  -- Review M2: never leave someone with no way in. A first-time password doesn't count (it can't sign in), and nor does
  -- a password with no work email to sign in with (review fix A3).
  if not exists (select 1 from private.staff_passwords p where p.staff_id = p_staff and not p.temporary) then
    raise exception '% has no password yet. Make a temporary password first.', t.name;
  end if;
  if not exists (select 1 from public.staff_emails e where e.staff_id = p_staff and e.work_email is not null) then
    raise exception '% has no work email yet. Add their work email first.', t.name;
  end if;
  perform private.drop_pin(p_staff, null);
  insert into public.task_log (staff_id, action, target_staff_id) values (me.id, 'pin_reset', p_staff);
end $$;

-- As 20261221000200_reset_and_own_email.sql, with only "team" in the refusal changed to "department".
create or replace function public.remove_password(p_staff uuid, p_email_hash text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  t public.staff;
begin
  if me.role not in ('manager', 'gm', 'admin', 'team_manager') then perform private.deny(); end if;
  if p_email_hash is null or p_email_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'remove_password needs the 64-hex email hash.' using errcode = '22023';
  end if;
  -- In the header's lock order: the email change lock and row, then the code.
  perform pg_advisory_xact_lock(hashtextextended('email_change:' || p_staff, 0));
  delete from private.email_changes where staff_id = p_staff;
  delete from private.sign_in_codes where staff_id = p_staff;
  perform 1 from private.staff_passwords p where p.staff_id = p_staff for update;
  perform private.lock_staff();
  me := private.caller();
  if me.role not in ('manager', 'gm', 'admin', 'team_manager') then perform private.deny(); end if;
  select * into t from public.staff where id = p_staff;
  if found and t.id = me.id then
    raise exception 'Use Change password on your Profile.';
  end if;
  if not found or not t.active then
    raise exception 'Only an active login can have its password reset.';
  end if;
  if t.role = 'admin' then
    raise exception 'This login is managed by KP Enterprise.' using errcode = '42501';
  end if;
  if not private.manages(me, t) then
    if me.role = 'team_manager' then raise exception 'You can only change people in your own department.'; end if;
    raise exception 'Only a general manager can reset a manager''s password.';
  end if;
  if me.role <> 'admin' and exists (select 1 from private.feedback_readers r where r.staff_id = t.id) then
    raise exception 'This login is managed by KP Enterprise.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.staff_emails e where e.staff_id = p_staff and e.work_email is not null) then
    raise exception '% has no work email yet. Add their work email first.', t.name;
  end if;
  if not exists (select 1 from private.staff_passwords p where p.staff_id = p_staff and not p.temporary) then
    raise exception '% has no password of their own to reset.', t.name;
  end if;
  delete from private.staff_passwords p where p.staff_id = p_staff;
  delete from auth.sessions s where s.user_id = p_staff;
  delete from auth.one_time_tokens o where o.user_id = p_staff;
  delete from private.pin_tries where id in (
    select x.id from private.pin_tries x where x.account_key in (p_email_hash, 'staff:' || p_staff) for update skip locked);
  insert into public.task_log (staff_id, action, target_staff_id) values (me.id, 'password_reset', p_staff);
end $$;

-- As 20261221000200_reset_and_own_email.sql, with only "team" in the refusal changed to "department".
create or replace function public.make_temp_password(p_staff uuid, p_secret text, p_email_hash text, p_kind text) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  t public.staff;
  v_hash text;
  v_had boolean;
  v_temp boolean;
  v_set_at timestamptz;
begin
  if me.role not in ('manager', 'gm', 'admin', 'team_manager') then perform private.deny(); end if;
  if p_secret is null or p_secret !~ '^[A-Za-z0-9_-]{43}$' or p_email_hash is null or p_email_hash !~ '^[0-9a-f]{64}$'
     or p_kind is null or p_kind not in ('new', 'replace') then
    raise exception 'make_temp_password needs the 43-character secret, the 64-hex email hash and new or replace.' using errcode = '22023';
  end if;
  v_hash := extensions.crypt(p_secret, private.password_salt());
  perform pg_advisory_xact_lock(hashtextextended('staff_password:' || p_staff::text, 0));
  select true, p.temporary, p.set_at into v_had, v_temp, v_set_at from private.staff_passwords p where p.staff_id = p_staff for update;
  perform private.lock_staff();
  me := private.caller();
  if me.role not in ('manager', 'gm', 'admin', 'team_manager') then perform private.deny(); end if;
  select * into t from public.staff where id = p_staff;
  if found and t.id = me.id then
    raise exception 'Use Change password on your Profile.';
  end if;
  if not found or not t.active then
    raise exception 'Only an active login can get a temporary password.';
  end if;
  if t.role = 'admin' then
    raise exception 'This login is managed by KP Enterprise.' using errcode = '42501';
  end if;
  if not private.manages(me, t) then
    if me.role = 'team_manager' then raise exception 'You can only change people in your own department.'; end if;
    raise exception 'Only a general manager can give a manager a temporary password.';
  end if;
  if me.role <> 'admin' and exists (select 1 from private.feedback_readers r where r.staff_id = t.id) then
    raise exception 'This login is managed by KP Enterprise.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.staff_emails e where e.staff_id = p_staff and e.work_email is not null) then
    raise exception '% has no work email yet. Add their work email first.', t.name;
  end if;
  if coalesce(v_had and not v_temp, false) then
    raise exception '% has set their own password.', t.name;
  end if;
  if p_kind = 'new' and coalesce(v_temp and private.password_usable(v_temp, v_set_at), false) then
    raise exception '% already has a temporary password. It lasts until %.', t.name,
      to_char((v_set_at + private.temp_password_expires_after()) at time zone 'Pacific/Auckland', 'Dy FMDD Mon "at" FMHH12:MI am')
      using hint = 'temp_password_live';
  end if;
  insert into private.staff_passwords (staff_id, hash, temporary) values (p_staff, v_hash, true)
  on conflict (staff_id) do update set hash = excluded.hash, temporary = true, wrong_tries = 0, taken_tries = 0, set_at = now();
  if coalesce(v_had, false) then
    delete from auth.sessions where user_id = p_staff;
    delete from auth.one_time_tokens where user_id = p_staff;
  end if;
  delete from private.pin_tries where id in (
    select id from private.pin_tries where account_key = p_email_hash for update skip locked);
  insert into public.task_log (staff_id, action, target_staff_id) values (me.id, 'temp_password', p_staff);
  return now() + private.temp_password_expires_after();
end $$;

-- 3. The sending department on every job, and the Reports table. ----------------------------------------------------
alter table public.tasks add column sender_team public.staff_team;

-- Whoever writes a job (create_task, the old app's signature, the sample data), it records the sender's department
-- then. Set on insert only; nothing else writes it.
create function private.fill_sender_team() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.sender_team := (select s.team from public.staff s where s.id = new.created_by);
  return new;
end $$;
create trigger tasks_sender_team before insert on public.tasks
  for each row execute function private.fill_sender_team();
revoke all on function private.fill_sender_team() from public, anon, authenticated, service_role;

-- Jobs sent between from and to (days at the yard, both included), cancelled ones left out, counted by the sending
-- department (as recorded when sent) and the receiving one: the department of the person the job is for or who took
-- it, as they are now; for a job still in a queue, Service for the Service team's and none for Any groomer. Null is
-- "no department". The branch manager, general manager and admin only, as the Reports page.
create function public.department_report(p_from date, p_to date)
returns table (sender_team public.staff_team, receiver_team public.staff_team, jobs integer)
language plpgsql stable security definer set search_path = '' as $$
begin
  if private.my_role() is null or private.my_role() not in ('manager', 'gm', 'admin') then perform private.deny(); end if;
  if p_from is null or p_to is null or p_from > p_to then
    raise exception 'Pick a first day on or before the last day.' using errcode = '22023';
  end if;
  if p_to - p_from > 366 then raise exception 'Pick a year or less.' using errcode = '22023'; end if;
  return query
    select t.sender_team, coalesce(a.team, case when t.assigned_to is null and t.team = 'service'
                                               then 'service'::public.staff_team end), count(*)::integer
    from public.tasks t left join public.staff a on a.id = t.assigned_to
    where t.status <> 'cancelled'
      and (t.created_at at time zone 'Pacific/Auckland')::date between p_from and p_to
    group by 1, 2
    order by 1 nulls last, 2 nulls last;
end $$;
revoke all on function public.department_report(date, date) from public, anon, service_role;
grant execute on function public.department_report(date, date) to authenticated;
