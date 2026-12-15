-- Phase 34, slice 1: teams in the database (docs/handoffs/phase-34.md, decisions 1, 3, 4, 6, 10, 11 and 12).
-- Needs 20261221000000_team_manager_enum.sql applied first, in its own transaction. Pure ASCII. Not written to run
-- twice. One statement (a do block), so one transaction however it is run.
--
-- 1. public.staff.team: new cars, used cars, service or groomers. A groomer is always in the groomers team (filled in
--    by a trigger); the general manager, branch manager and admin have none; a team manager is in new cars or used
--    cars; a sales person may have none yet (every sales person on live has none until a manager enters it).
-- 2. private.manages(me, t) decides who may act on whom: nobody on the admin; the general manager and admin on
--    everyone else (another general manager included, as today); a branch manager on groomers, sales and team
--    managers; a team manager only on the sales people in their own team, never themselves. Anything else, a team
--    manager with no team included, manages nobody.
-- 3. The Staff page (check_staff_change, add_staff, update_staff, the new set_staff_team) and Reset PIN, Make temporary
--    password and Unlock sign-in use it in place of private.outranks. A team manager may rename the sales people in
--    their own team, set their work email, reset their PIN or password and unlock their sign-in; never add anyone,
--    turn a login off or on, change a role or move anyone between teams. Only a branch manager, general manager or
--    admin sets a team. New refusal: "You can only change people in your own team."
-- 4. A team manager uses the app like sales: the four functions that list every role (save_car, remove_car,
--    set_car_status, save_yard_layout) list team_manager too. They are not added to any manager-only list.
-- 5. Work emails and "Not set up": a team manager reads those of the sales people in their own team.
--
-- Rank: team_manager is rank 1, the same as sales, so no stored rank changes. Rank orders the job queue (the asker's
-- rank) and the Staff page list; who may act on whom is private.manages. Existing grants are kept (create or replace);
-- the new functions get theirs below. Every own-email rule is unchanged in this slice.
--
-- Rollback (one transaction, after rolling back any app or Edge Function that uses team or team_manager): first
-- update public.staff set role = 'sales' where role = 'team_manager'; (direct SQL: the rank stays 1 and the team is
-- kept until the column goes); then re-run the staff_emails alter policy from 20261203000100_admin_role.sql; re-run, as
-- create or
-- replace, the latest definitions of save_car (20261220000200_alert_grid.sql), remove_car
-- (20261219000100_car_note_cap_on_save.sql), set_car_status (20261217000000_everyone_moves_cars.sql), save_yard_layout
-- (20261216000000_bay_names.sql), clear_pin, make_temp_password, unlock_sign_in, set_work_email and staff_not_set_up
-- (20261214000000_password_sign_in.sql), rank_for, check_staff_change and update_staff
-- (20261203000100_admin_role.sql); drop function public.set_staff_team(uuid, public.staff_team) and
-- public.add_staff(uuid, text, text, public.staff_role, public.staff_team), then re-create add_staff from
-- 20261203000100_admin_role.sql with its grants (revoke from public, anon; grant to authenticated); drop function
-- private.manages_id(uuid), private.manages(public.staff,
-- public.staff), private.check_team(public.staff_role, public.staff_team); drop trigger staff_fill_team on
-- public.staff, drop function private.fill_team(), drop constraint staff_team_fits_role, drop column team; delete
-- its schema_migrations row.
do $migration$
begin
  perform set_config('lock_timeout', '5s', true);

-- 1. The team column. ----------------------------------------------------------------------------------------------
alter table public.staff add column team public.staff_team;

-- Groomers are put in the groomers team, and the roles with no team lose any, whoever writes the row (the Staff page
-- functions, the scripts, or a role change). A sales person can't keep the groomers team.
execute $sql$
create function private.fill_team() returns trigger
language plpgsql set search_path = '' as $fn$
begin
  new.team := case
    when new.role = 'groomer' then 'groomers'::public.staff_team
    when new.role in ('manager', 'gm', 'admin') or new.team = 'groomers' then null
    else new.team end;
  return new;
end $fn$
$sql$;
create trigger staff_fill_team before insert or update of role, team on public.staff
  for each row execute function private.fill_team();

update public.staff set team = 'groomers' where role = 'groomer';

alter table public.staff add constraint staff_team_fits_role check (coalesce(case role
  when 'groomer' then team = 'groomers'
  when 'sales' then team is null or team in ('new_cars', 'used_cars', 'service')
  when 'team_manager' then team in ('new_cars', 'used_cars')
  else team is null end, false));

-- 2. Rank and who manages whom. -------------------------------------------------------------------------------------
execute $sql$
create or replace function private.rank_for(p_role public.staff_role) returns smallint
language sql immutable set search_path = '' as $fn$
  select case p_role when 'admin' then 4 when 'gm' then 3 when 'manager' then 2 when 'team_manager' then 1
    when 'sales' then 1 else 0 end::smallint;
$fn$
$sql$;

execute $sql$
create function private.manages(me public.staff, t public.staff) returns boolean
language sql immutable set search_path = '' as $fn$
  select coalesce(t.role <> 'admin' and case me.role
    when 'gm' then true
    when 'admin' then true
    when 'manager' then t.role in ('groomer', 'sales', 'team_manager')
    when 'team_manager' then t.role = 'sales' and t.team = me.team and t.id <> me.id
    else false end, false);
$fn$
$sql$;

-- For row-level security and staff_not_set_up: whether the signed-in caller manages this person. False when signed
-- out, turned off or on an ended session.
execute $sql$
create function private.manages_id(p_staff uuid) returns boolean
language sql stable security definer set search_path = '' as $fn$
  select coalesce((select private.manages(me, t) from public.staff me, public.staff t
                   where me.id = (select auth.uid()) and me.active and t.id = p_staff), false)
     and private.session_live();
$fn$
$sql$;

-- Whether a team fits a role, with the words to show. A groomer's team is filled in by the trigger, so none is fine.
execute $sql$
create function private.check_team(p_role public.staff_role, p_team public.staff_team) returns void
language plpgsql immutable set search_path = '' as $fn$
begin
  if p_role = 'team_manager' and (p_team is null or p_team not in ('new_cars', 'used_cars')) then
    raise exception 'A team manager needs the new cars or used cars team.';
  end if;
  if p_team is not null and not (case p_role
       when 'groomer' then p_team = 'groomers'
       when 'sales' then p_team <> 'groomers'
       when 'team_manager' then true
       else false end) then
    raise exception 'That team doesn''t fit their role.';
  end if;
end $fn$
$sql$;

-- 3. The Staff page. ------------------------------------------------------------------------------------------------
-- As 20261203000100_admin_role.sql, with private.manages for the person changed, and a team manager's limits: a sales
-- person in their own team, same role, same on or off, never themselves, never someone new.
execute $sql$
create or replace function private.check_staff_change(me public.staff, t public.staff, p_role public.staff_role, p_active boolean)
returns void language plpgsql stable security definer set search_path = '' as $fn$
declare
  was_active_gm boolean := t.id is not null and t.active and t.role = 'gm';
  was_active_groomer boolean := t.id is not null and t.active and t.role = 'groomer';
begin
  if me.role not in ('manager', 'gm', 'admin', 'team_manager') then perform private.deny(); end if;
  if t.role is not distinct from 'admin' or p_role = 'admin' then
    raise exception 'This login is managed by KP Enterprise.' using errcode = '42501';
  end if;
  if me.role = 'team_manager' then
    if t.id is null or p_role is distinct from t.role or p_active is distinct from t.active then
      perform private.deny();
    end if;
    if not private.manages(me, t) then
      raise exception 'You can only change people in your own team.';
    end if;
  end if;
  if (t.id is not null and t.id <> me.id and not private.manages(me, t))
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
end $fn$
$sql$;

-- As 20261203000100_admin_role.sql, plus the team (none for a groomer: the trigger fills it in). A new argument, so
-- the old function goes and the new one gets the same grants. Callers that leave p_team out still work.
drop function public.add_staff(uuid, text, text, public.staff_role);
execute $sql$
create function public.add_staff(p_id uuid, p_login text, p_name text, p_role public.staff_role,
  p_team public.staff_team default null) returns void
language plpgsql security definer set search_path = '' as $fn$
declare
  me public.staff := private.caller();
  v_name text := private.clean_name(p_name);
begin
  if me.role not in ('manager', 'gm', 'admin') then perform private.deny(); end if;
  perform private.lock_staff();
  me := private.caller();
  perform private.check_staff_change(me, null, p_role, true);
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
end $fn$
$sql$;

-- As 20261203000100_admin_role.sql, open to a team manager (check_staff_change keeps them to renaming their own team's
-- sales people). A sales person keeps their team on becoming a team manager or going back; a team manager needs new
-- cars or used cars first (set_staff_team).
execute $sql$
create or replace function public.update_staff(p_staff uuid, p_name text, p_role public.staff_role) returns void
language plpgsql security definer set search_path = '' as $fn$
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
  v_team := case when p_role in ('sales', 'team_manager') and t.team <> 'groomers' then t.team end;
  perform private.check_team(p_role, v_team);
  update public.staff set name = v_name, role = p_role, rank = private.rank_for(p_role), team = v_team where id = p_staff;
  insert into public.task_log (staff_id, action, target_staff_id) values (me.id, 'staff_changed', p_staff);
  if t.role = 'groomer' and t.active and p_role <> 'groomer' then
    perform private.move_to_any(t.id, me.id, t.name || ' is no longer on the board');
  end if;
end $fn$
$sql$;

-- Puts a sales person or team manager in a team (none clears a sales person's). Branch manager, general manager and
-- admin only, with the same checks as every Staff page change. Logged as staff_changed.
execute $sql$
create function public.set_staff_team(p_staff uuid, p_team public.staff_team) returns void
language plpgsql security definer set search_path = '' as $fn$
declare
  me public.staff := private.caller();
  t public.staff;
begin
  if me.role not in ('manager', 'gm', 'admin') then perform private.deny(); end if;
  perform private.lock_staff();
  me := private.caller();
  if me.role not in ('manager', 'gm', 'admin') then perform private.deny(); end if;
  select * into t from public.staff where id = p_staff;
  if not found then raise exception 'Unknown staff member.'; end if;
  perform private.check_staff_change(me, t, t.role, t.active);
  if t.role not in ('sales', 'team_manager') then
    raise exception 'Only sales people and team managers have a team to choose.';
  end if;
  perform private.check_team(t.role, p_team);
  update public.staff set team = p_team where id = p_staff;
  insert into public.task_log (staff_id, action, target_staff_id) values (me.id, 'staff_changed', p_staff);
end $fn$
$sql$;

-- 4. Reset PIN, Make temporary password, Unlock sign-in and work emails: as 20261214000000_password_sign_in.sql, open
-- to a team manager, with private.manages in place of private.outranks (the same answer for every other role).
execute $sql$
create or replace function public.clear_pin(p_staff uuid) returns void
language plpgsql security definer set search_path = '' as $fn$
declare
  me public.staff := private.caller();
  t public.staff;
begin
  if me.role not in ('manager', 'gm', 'admin', 'team_manager') then perform private.deny(); end if;
  delete from private.pin_reset_tokens where staff_id = p_staff;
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
    if me.role = 'team_manager' then raise exception 'You can only change people in your own team.'; end if;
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
end $fn$
$sql$;

execute $sql$
create or replace function public.make_temp_password(p_staff uuid, p_secret text, p_email_hash text, p_kind text) returns timestamptz
language plpgsql security definer set search_path = '' as $fn$
declare
  me public.staff := private.caller();
  t public.staff;
  v_hash text;
  v_had boolean;
  v_temp boolean;
  v_set_at timestamptz;
  v_own boolean;
  v_pin boolean;
begin
  if me.role not in ('manager', 'gm', 'admin', 'team_manager') then perform private.deny(); end if;
  if p_secret is null or p_secret !~ '^[A-Za-z0-9_-]{43}$' or p_email_hash is null or p_email_hash !~ '^[0-9a-f]{64}$'
     or p_kind is null or p_kind not in ('new', 'replace', 'reset') then
    raise exception 'make_temp_password needs the 43-character secret, the 64-hex email hash and new, replace or reset.' using errcode = '22023';
  end if;
  v_hash := extensions.crypt(p_secret, private.password_salt());
  perform pg_advisory_xact_lock(hashtextextended('staff_password:' || p_staff::text, 0));
  select true, p.temporary, p.set_at into v_had, v_temp, v_set_at from private.staff_passwords p where p.staff_id = p_staff for update;
  if p_kind = 'reset' then
    delete from private.pin_reset_tokens where staff_id = p_staff;
    delete from private.sign_in_codes where staff_id = p_staff;
  end if;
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
    if me.role = 'team_manager' then raise exception 'You can only change people in your own team.'; end if;
    raise exception 'Only a general manager can give a manager a temporary password.';
  end if;
  if me.role <> 'admin' and exists (select 1 from private.feedback_readers r where r.staff_id = t.id) then
    raise exception 'This login is managed by KP Enterprise.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.staff_emails e where e.staff_id = p_staff and e.work_email is not null) then
    raise exception '% has no work email yet. Add their work email first.', t.name;
  end if;
  v_own := coalesce(v_had and not v_temp, false);
  if v_own and p_kind <> 'reset' then
    raise exception '% has set their own password.', t.name;
  end if;
  if p_kind = 'reset' and not v_own then
    raise exception '% has no password of their own to reset. Use Make temporary password.', t.name;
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
  insert into public.task_log (staff_id, action, target_staff_id, note)
  values (me.id, 'temp_password', p_staff, case when p_kind = 'reset' then 'Password reset' end);
  if p_kind = 'reset' then
    v_pin := exists (select 1 from auth.users u where u.id = p_staff and private.has_pin(u.encrypted_password, u.raw_app_meta_data));
    perform private.drop_pin(p_staff, null);
    if v_pin then
      insert into public.task_log (staff_id, action, target_staff_id) values (me.id, 'pin_reset', p_staff);
    end if;
  end if;
  return now() + private.temp_password_expires_after();
end $fn$
$sql$;

execute $sql$
create or replace function public.unlock_sign_in(p_staff uuid, p_email_hash text) returns void
language plpgsql security definer set search_path = '' as $fn$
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
    if me.role = 'team_manager' then raise exception 'You can only change people in your own team.'; end if;
    raise exception 'Only a general manager can unlock a manager''s sign-in.';
  end if;
  if me.role <> 'admin' and exists (select 1 from private.feedback_readers r where r.staff_id = t.id) then
    raise exception 'This login is managed by KP Enterprise.' using errcode = '42501';
  end if;
  update private.pin_tries set account_key = null where id in (
    select id from private.pin_tries where account_key in (p_email_hash, 'staff:' || p_staff) for update skip locked);
  insert into public.task_log (staff_id, action, target_staff_id) values (me.id, 'sign_in_unlocked', p_staff);
end $fn$
$sql$;

execute $sql$
create or replace function public.set_work_email(p_staff uuid, p_email text) returns void
language plpgsql security definer set search_path = '' as $fn$
declare
  me public.staff := private.caller();
  t public.staff;
  v_email text := private.clean_work_email(p_email);
  v_old public.staff_emails;
begin
  if me.role not in ('manager', 'gm', 'admin', 'team_manager') then perform private.deny(); end if;
  -- The person's reset links go first, before every staff row is locked: a link being used at this moment holds its
  -- token row and then needs a share lock on the staff row (its task_log row), so taking them the other way round could
  -- deadlock. A refusal below rolls this back.
  delete from private.pin_reset_tokens where staff_id = p_staff;
  delete from private.sign_in_codes where staff_id = p_staff;
  perform private.lock_staff();
  me := private.caller();
  select * into t from public.staff where id = p_staff;
  if not found then raise exception 'Unknown staff member.'; end if;
  if t.id = me.id and me.role = 'manager' then
    raise exception 'Ask RJ to change your own work email.';
  end if;
  perform private.check_staff_change(me, t, t.role, t.active);
  -- ADVISOR DEFAULT (reader logins): only the admin changes a feedback reader's login. To undo, remove this line and the three under it.
  if me.role <> 'admin' and t.id <> me.id and exists (select 1 from private.feedback_readers r where r.staff_id = t.id) then
    raise exception 'This login is managed by KP Enterprise.' using errcode = '42501';
  end if;
  select * into v_old from public.staff_emails where staff_id = p_staff;
  if v_email is null and v_old.work_email is not null and t.role <> 'admin'
     and not exists (select 1 from auth.users u where u.id = p_staff and private.has_pin(u.encrypted_password, u.raw_app_meta_data)) then
    raise exception '% signs in with this email. Give them a new one, don''t clear it.', t.name;
  end if;
  begin
    insert into public.staff_emails (staff_id, work_email, self_set_at)
    values (p_staff, v_email, case
      when p_staff <> me.id then null
      when v_old.work_email is distinct from v_email then now()
      else v_old.self_set_at end)
    on conflict (staff_id) do update set work_email = excluded.work_email, self_set_at = excluded.self_set_at;
  exception when unique_violation then
    raise exception 'Someone else already has that email.';
  end;
  insert into public.task_log (staff_id, action, target_staff_id) values (me.id, 'staff_changed', p_staff);
end $fn$
$sql$;

-- "Not set up": a team manager sees their own team's.
execute $sql$
create or replace function public.staff_not_set_up() returns setof uuid
language sql stable security definer set search_path = '' as $fn$
  select s.id from public.staff s
  where s.role <> 'admin'
    and not exists (select 1 from private.staff_passwords p where p.staff_id = s.id and not p.temporary)
    and (private.my_role() in ('manager', 'gm', 'admin') or private.manages_id(s.id));
$fn$
$sql$;

-- 5. Team managers use the app like sales. Each as its latest definition with team_manager added to the list.
execute $sql$
create or replace function public.save_car(p_rego text, p_make text, p_colour text, p_yard text default null,
  p_slot text default null, p_is_new boolean default false, p_note text default null, p_body_type text default 'keep')
returns void
language plpgsql security definer set search_path = '' as $fn$
declare
  me public.staff := private.caller();
  v_rego text := upper(trim(p_rego));
  v_note text;
  other text;
  v_constraint text;
  v_existed boolean;
  v_old_yard text;
  v_old_slot text;
begin
  if me.role not in ('groomer', 'sales', 'team_manager', 'manager', 'gm', 'admin') then perform private.deny(); end if;
  v_note := private.clean_note(p_note);
  if v_note is not null then
    perform private.check_car_notes_on();
    perform private.check_car_note_cap(me.id);
  end if;
  if p_body_type is not null and p_body_type not in ('hatch', 'sedan', 'suv', 'ute', 'van', 'people_mover', 'keep') then
    raise exception 'Pick a body type from the list.' using errcode = '22023';
  end if;
  if (p_yard is null) <> (p_slot is null) then raise exception 'A parked car needs both a yard and a slot.'; end if;
  if p_yard is not null then
    if not exists (select 1 from public.slots where yard_id = p_yard and code = p_slot) then
      raise exception 'No slot % in yard %.', p_slot, p_yard;
    end if;
    select rego into other from public.cars where yard_id = p_yard and slot = p_slot and rego <> v_rego;
    if found then raise exception 'Slot % is taken by %.', p_slot, other; end if;
  end if;
  -- Where the car was, read under a lock, so two saves of one car can't both count as the move.
  select yard_id, slot into v_old_yard, v_old_slot from public.cars where rego = v_rego for update;
  v_existed := found;
  if p_is_new then
    begin
      insert into public.cars (rego, make, colour, yard_id, slot, body_type)
      values (v_rego, trim(p_make), p_colour, p_yard, p_slot, nullif(p_body_type, 'keep'));
    exception when unique_violation then
      get stacked diagnostics v_constraint = constraint_name;
      if v_constraint = 'cars_pkey' then raise exception 'Rego already exists'; end if;
      raise exception 'Slot % was just taken. Pick another bay.', p_slot;
    end;
  else
    begin
      insert into public.cars (rego, make, colour, yard_id, slot, body_type)
      values (v_rego, trim(p_make), p_colour, p_yard, p_slot, nullif(p_body_type, 'keep'))
      on conflict (rego) do update set make = excluded.make, colour = excluded.colour, yard_id = excluded.yard_id,
        slot = excluded.slot,
        body_type = case when p_body_type = 'keep' then public.cars.body_type else excluded.body_type end;
    exception when unique_violation then
      raise exception 'Slot % was just taken. Pick another bay.', p_slot;
    end;
  end if;
  -- Phase 33: an existing car put into a different bay or yard is a move (it alerts; private.push_alert). A new car,
  -- the same bay, a details edit or taking it out of a yard is a save. Phase 36 hook: a move's other effects go here.
  if v_existed and p_yard is not null and (v_old_yard is distinct from p_yard or v_old_slot is distinct from p_slot) then
    insert into public.task_log (staff_id, action, rego, note)
    values (me.id, 'car_moved', v_rego, left(private.car_place(p_yard, p_slot), 200));
  else
    insert into public.task_log (staff_id, action, rego) values (me.id, 'car_saved', v_rego);
  end if;
  if v_note is not null then perform private.carry_note(v_rego, v_note, me.id, now()); end if;
end $fn$
$sql$;

execute $sql$
create or replace function public.remove_car(p_rego text, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $fn$
declare
  me public.staff := private.caller();
  v_rego text := upper(trim(p_rego));
  v_note text;
begin
  if me.role not in ('groomer', 'sales', 'team_manager', 'manager', 'gm', 'admin') then perform private.deny(); end if;
  v_note := private.clean_note(p_note);
  if v_note is not null then
    perform private.check_car_notes_on();
    perform private.check_car_note_cap(me.id);
  end if;
  delete from public.cars where rego = v_rego;
  if not found then raise exception 'Unknown car: %', v_rego; end if;
  insert into public.task_log (staff_id, action, rego) values (me.id, 'car_removed', v_rego);
  if v_note is not null then perform private.carry_note(v_rego, v_note, me.id, now()); end if;
end $fn$
$sql$;

execute $sql$
create or replace function public.set_car_status(p_rego text, p_status public.car_status) returns void
language plpgsql security definer set search_path = '' as $fn$
declare
  me public.staff := private.caller();
  v_rego text := upper(trim(p_rego));
begin
  if me.role not in ('groomer', 'sales', 'team_manager', 'manager', 'gm', 'admin') and p_status <> 'sold' then perform private.deny(); end if;
  if not exists (select 1 from public.cars where rego = v_rego) then raise exception 'Unknown car: %', v_rego; end if;
  -- Only a real change is written and logged, so tapping the current status again adds nothing.
  update public.cars set status = p_status where rego = v_rego and status is distinct from p_status;
  if found then
    insert into public.task_log (staff_id, action, rego) values (me.id, 'car_status', v_rego);
  end if;
end $fn$
$sql$;

execute $sql$
create or replace function public.save_yard_layout(p_yard text, p_name text, p_sections jsonb, p_slots jsonb) returns void
language plpgsql security definer set search_path = '' as $fn$
declare
  me public.staff := private.caller();
  v_name text := trim(p_name);
  v_upper text := chr(256) || chr(274) || chr(298) || chr(332) || chr(362);
  v_lower text := chr(257) || chr(275) || chr(299) || chr(333) || chr(363);
  -- C0 controls, DEL and C1 controls, zero-width and direction marks, word joiners and invisible operators, and the
  -- byte-order mark. Built with chr() so this file stays ASCII.
  v_hidden text := '[' || chr(1) || '-' || chr(31) || chr(127) || '-' || chr(159) || chr(8203) || '-' || chr(8207)
                   || chr(8234) || '-' || chr(8238) || chr(8288) || '-' || chr(8297) || chr(65279) || ']';
  v_bay text;
  stranded record;
  v_before jsonb;
  v_after jsonb;
  v_log bigint;
begin
  if me.role not in ('groomer', 'sales', 'team_manager', 'manager', 'gm', 'admin') then perform private.deny(); end if;
  -- One save per yard at a time.
  perform 1 from public.yards where id = p_yard for update;
  if not found then raise exception 'Unknown yard: %', p_yard; end if;
  if v_name is null or length(v_name) not between 1 and 30 then raise exception 'Give the yard a name.'; end if;
  if trim(normalize(v_name, NFKC)) ~ v_hidden then raise exception 'Names can''t have hidden characters.'; end if;
  -- The request's size first, before anything in it is parsed (the largest layout the rules allow is about 163 kB).
  if jsonb_typeof(p_sections) is distinct from 'array' or jsonb_typeof(p_slots) is distinct from 'array'
     or octet_length(p_sections::text) + octet_length(p_slots::text) > 262144
     or jsonb_array_length(p_sections) > 50 or jsonb_array_length(p_slots) > 1000 then
    raise exception 'That layout is not valid.';
  end if;

  create temp table pg_temp.new_sections on commit drop as
    select * from jsonb_to_recordset(p_sections)
      as s(id uuid, name text, prefix text, row_count smallint, bays_per_row smallint, facing public.facing, x integer, y integer);
  create temp table pg_temp.new_slots on commit drop as
    select b.*, e ? 'name' as has_name
    from jsonb_array_elements(p_slots) e,
         jsonb_to_record(e) as b(code text, x integer, y integer, vertical boolean, section_id uuid, name text);

  if exists (select 1 from pg_temp.new_sections where id is null)
     or exists (select 1 from pg_temp.new_slots where code is null or code !~ '^[A-Z][0-9]{0,2}-[0-9]{1,2}$' or x is null or y is null or vertical is null) then
    raise exception 'That layout is not valid.';
  end if;
  if exists (select 1 from pg_temp.new_sections where trim(normalize(name, NFKC)) ~ v_hidden) then
    raise exception 'Names can''t have hidden characters.';
  end if;
  if (select count(*) <> count(distinct code) from pg_temp.new_slots) then raise exception 'Two bays have the same code.'; end if;
  if (select count(*) <> count(distinct prefix) from pg_temp.new_sections) then
    raise exception 'Two sections use the same letter. Give each section its own letter.';
  end if;
  -- A section id from another yard, or a bay pointing at a section that isn't in this save.
  if exists (select 1 from pg_temp.new_sections n join public.sections s on s.id = n.id where s.yard_id <> p_yard)
     or exists (select 1 from pg_temp.new_slots b where b.section_id is not null and b.section_id not in (select id from pg_temp.new_sections)) then
    raise exception 'That layout is not valid.';
  end if;

  -- Bay names: a bay with no "name" key keeps its saved one; then NFKC, spaces trimmed, empty is none; then the rules
  -- in the header, in the app's order, over every name the yard will have (kept ones too).
  update pg_temp.new_slots n set name = s.name
  from public.slots s
  where not n.has_name and s.yard_id = p_yard and s.code = n.code;
  update pg_temp.new_slots set name = nullif(trim(normalize(name, NFKC)), '') where name is not null;
  if exists (select 1 from pg_temp.new_slots where length(name) > 10) then
    raise exception 'A bay name can be at most 10 characters.';
  end if;
  if exists (select 1 from pg_temp.new_slots where name !~ ('^[A-Za-z0-9 ' || v_upper || v_lower || '-]+$')) then
    raise exception 'Bay names can only have letters, numbers, spaces and hyphens.';
  end if;
  if exists (select 1 from pg_temp.new_slots where name !~ ('[A-Za-z' || v_upper || v_lower || ']')) then
    raise exception 'A bay name needs at least one letter.';
  end if;
  select a.name into v_bay
  from pg_temp.new_slots a join pg_temp.new_slots b
    on b.code > a.code
       and lower(translate(b.name, v_upper, v_lower) collate "C") = lower(translate(a.name, v_upper, v_lower) collate "C")
  order by a.code, b.code limit 1;
  if found then raise exception 'Another bay in this yard is already called %.', v_bay; end if;
  select o.code into v_bay
  from pg_temp.new_slots n join pg_temp.new_slots o
    on o.code <> n.code and lower(o.code collate "C") = lower(translate(n.name, v_upper, v_lower) collate "C")
  order by n.code limit 1;
  if found then raise exception 'Another bay in this yard has the code %. Pick another name.', v_bay; end if;
  -- Shaped like a bay code (header, 1; the same test as slots_name_not_code_like).
  if exists (select 1 from pg_temp.new_slots
             where lower(name collate "C") <> lower(code collate "C")
               and lower(translate(name, v_upper || v_lower, 'AEIOUaeiou') collate "C") ~ '^[a-z] *[0-9ilo]{0,2} *- *[0-9ilo]{1,2}$') then
    raise exception 'That name looks like a bay code. Pick another name.';
  end if;

  select c.rego, c.slot into stranded
  from public.cars c
  where c.yard_id = p_yard and c.slot not in (select code from pg_temp.new_slots)
  order by c.slot
  limit 1;
  if found then raise exception 'Move % out of bay % first.', stranded.rego, stranded.slot; end if;

  -- The yard as it was, from the tables, under the lock taken above.
  v_before := private.yard_snapshot(p_yard);

  delete from public.sections where yard_id = p_yard and id not in (select id from pg_temp.new_sections);
  insert into public.sections (id, yard_id, name, prefix, row_count, bays_per_row, facing, x, y)
  select id, p_yard, trim(name), prefix, row_count, bays_per_row, facing, x, y from pg_temp.new_sections
  on conflict (id) do update
  set name = excluded.name, prefix = excluded.prefix, row_count = excluded.row_count, bays_per_row = excluded.bays_per_row,
      facing = excluded.facing, x = excluded.x, y = excluded.y
  -- Never another yard's section, even if one slipped past the check above in a save running at the same time.
  where public.sections.yard_id = excluded.yard_id;

  -- The cars foreign key is a second guard: a bay a car moved into during this save still can't be deleted.
  delete from public.slots where yard_id = p_yard and code not in (select code from pg_temp.new_slots);
  insert into public.slots (yard_id, code, x, y, vertical, section_id, name)
  select p_yard, code, x, y, vertical, section_id, name from pg_temp.new_slots
  on conflict (yard_id, code) do update
  set x = excluded.x, y = excluded.y, vertical = excluded.vertical, section_id = excluded.section_id, name = excluded.name;

  update public.yards set name = v_name where id = p_yard;
  insert into public.task_log (staff_id, action) values (me.id, 'yard_edited') returning id into v_log;
  -- The layout history keeps only a save that changed something, as the tables now have it.
  v_after := private.yard_snapshot(p_yard);
  if v_after is distinct from v_before then
    insert into public.yard_layout_changes (log_id, yard_id, before, after) values (v_log, p_yard, v_before, v_after);
    -- Keep this yard's newest 200 (the app's LAYOUT_HISTORY_KEEP); their task_log rows stay.
    delete from public.yard_layout_changes c
    where c.yard_id = p_yard
      and c.log_id < (select k.log_id from public.yard_layout_changes k where k.yard_id = p_yard
                      order by k.log_id desc offset 199 limit 1);
  end if;
end $fn$
$sql$;

-- 6. Work emails: a team manager reads their own team's. -------------------------------------------------------------
alter policy "own email, or Tracy and RJ" on public.staff_emails
  using ((select private.is_staff())
         and (staff_id = (select auth.uid())
              or (select private.my_role()) in ('manager', 'gm', 'admin')
              or private.manages_id(staff_id)));

-- 7. Grants. ---------------------------------------------------------------------------------------------------------
revoke execute on function private.fill_team() from public, anon, authenticated, service_role;
revoke execute on function private.manages(public.staff, public.staff) from public, anon, authenticated, service_role;
revoke execute on function private.check_team(public.staff_role, public.staff_team) from public, anon, authenticated, service_role;
revoke execute on function private.manages_id(uuid) from public, anon, service_role;
grant execute on function private.manages_id(uuid) to authenticated;
revoke execute on function public.add_staff(uuid, text, text, public.staff_role, public.staff_team) from public, anon;
grant execute on function public.add_staff(uuid, text, text, public.staff_role, public.staff_team) to authenticated;
revoke execute on function public.set_staff_team(uuid, public.staff_team) from public, anon;
grant execute on function public.set_staff_team(uuid, public.staff_team) to authenticated;
end $migration$;
