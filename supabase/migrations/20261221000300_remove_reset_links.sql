-- Phase 34, slice 4b (docs/handoffs/phase-34.md): the old Forgot PIN links and setup codes go. Since Phase 27 the app
-- asks for neither (Forgot your PIN? signs in with email and password or an emailed code; setup codes were refused by
-- manage-staff, so none can be live). The old forgot-pin still answers 'request' and 'reset' to a direct call that
-- passes the robot check, so a link (30 minutes) could be live when this runs; it then stops working: the new
-- forgot-pin answers the old /reset-pin page "That request didn't make sense." and the person uses Forgot your
-- password. No security impact. Needs 20261221000200_reset_and_own_email.sql
-- applied first: its functions no longer touch private.pin_reset_tokens. Pure ASCII. Not written to run twice.
-- 1. clear_pin (Reset PIN) and set_staff_active (turn on or off) are re-created exactly as before, without the line that
--    deleted the person's reset links. They are the last functions that touch the table, so they go first.
-- 2. public.pin_reset_request, public.pin_reset_use and public.issue_setup_code are dropped, then the table.
-- private.pin_reset_requests (the email budgets) stays: the sign-in, reset and own-email codes use it.
-- Deploy forgot-pin (no link or setup actions) and manage-staff with or before this migration: the old forgot-pin's
-- link actions would fail (500) once the functions are gone. Nothing in the live app calls them.
--
-- Rollback (one transaction): re-run, in order, the create table, index, row-level security and revoke for
-- private.pin_reset_tokens from 20261130000000_forgot_pin.sql (with the ip_hash column from
-- 20261201000000_audit_hardening.sql); public.pin_reset_request from 20261203000100_admin_role.sql and
-- public.pin_reset_use from 20261204000000_email_sign_in_code.sql (the latest that made each);
-- public.issue_setup_code from 20261211000000_onboarding.sql; clear_pin from 20261221000100_teams.sql and
-- set_staff_active from 20261214000000_password_sign_in.sql; then delete this migration's schema_migrations row.
-- Grants, in the same transaction and before anything else: a new function in public gets execute for authenticated
-- and service_role by Supabase's per-schema defaults (see 20261201000000_audit_hardening.sql, the default privileges
-- block), so after re-creating the three dropped functions run
--   revoke execute on function public.pin_reset_request(text, text, text, boolean, text) from public, anon, authenticated;
--   revoke execute on function public.pin_reset_use(text, text, text, text, boolean) from public, anon, authenticated;
--   revoke execute on function public.issue_setup_code(uuid, text) from public, anon, authenticated;
--   grant execute on function public.pin_reset_request(text, text, text, boolean, text) to service_role;
--   grant execute on function public.pin_reset_use(text, text, text, text, boolean) to service_role;
-- (as 20261130000000_forgot_pin.sql and 20261214000000_password_sign_in.sql left them; issue_setup_code ended with no
-- grant to authenticated, so only its owner and service_role). Without the revokes a signed-in person could call
-- pin_reset_use and reset a colleague's PIN. clear_pin and set_staff_active are create or replace, so they keep
-- their grants. No row is lost: the table holds only expired links.

-- Applied while people use the board: wait at most 5 seconds for a table lock, then fail (and apply again).
set local lock_timeout = '5s';

-- 1. As 20261221000100_teams.sql, without the reset-link delete.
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
end $$;

-- As 20261214000000_password_sign_in.sql, without the reset-link delete.
create or replace function public.set_staff_active(p_staff uuid, p_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  t public.staff;
begin
  if me.role not in ('manager', 'gm', 'admin') then perform private.deny(); end if;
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
  update public.staff set active = p_active where id = p_staff;
  insert into public.task_log (staff_id, action, target_staff_id) values (me.id, 'staff_changed', p_staff);
  if not p_active then
    delete from private.pin_ok where staff_id = p_staff;
  end if;
  if t.role = 'groomer' and t.active and not p_active then
    perform private.move_to_any(t.id, me.id, t.name || ' is no longer on the board');
  end if;
end $$;

-- 2. The link and setup-code functions, then the table.
drop function public.pin_reset_request(text, text, text, boolean, text);
drop function public.pin_reset_use(text, text, text, text, boolean);
drop function public.issue_setup_code(uuid, text);
drop table private.pin_reset_tokens;
