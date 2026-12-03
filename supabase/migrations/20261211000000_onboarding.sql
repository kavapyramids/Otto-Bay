-- Phase 24: first-time sign-in with a setup code (docs/handoffs/phase-24.md). A manager (or the admin) gets a single-use,
-- 30-minute setup code for a person on the Staff page ("Setup code" the first time, "Reset PIN" after that; the same
-- call). This clears the person's PIN, ends their sessions and stores only the code's keyed hash as a row in
-- private.pin_reset_tokens, so the existing Forgot PIN path (public.pin_reset_use) sets their new PIN. The manager never
-- sees anyone's PIN. The manage-staff Edge Function makes the code and calls issue_setup_code as the manager.
-- Pure ASCII.

-- Applied while people use the board: wait at most 5 seconds for a table lock, then fail (and apply again).
set local lock_timeout = '5s';

-- A code for someone who had no PIN is logged as 'setup_code'; for someone who had one, as 'pin_reset'. Added in this
-- same file: the value is only used inside a function body at run time, which Postgres allows in the transaction that
-- adds it (as 20261204000000_email_sign_in_code.sql). The app lists only the actions it knows, so it stays hidden.
alter type public.log_action add value if not exists 'setup_code';

-- A login has a PIN once a PIN function or script set one: a bcrypt password and the pin_hmac mark set to true. A login
-- made with no password gets a random bcrypt one from Auth (proved on the local stack) but no mark, so it counts as not
-- set up. The mark is read as the other PIN checks read it (->> 'pin_hmac' = 'true'), so a mark stored as false or as
-- JSON null is no mark. Only for the Staff page and the log label: every PIN check still looks at the password alone.
-- Takes the two columns, not the whole row, so it doesn't depend on auth.users' row type.
create function private.has_pin(p_encrypted_password text, p_app_meta jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(p_encrypted_password, '') like '$2%' and coalesce(p_app_meta ->> 'pin_hmac' = 'true', false);
$$;
revoke all on function private.has_pin(text, jsonb) from public, anon, authenticated;

-- Clears the person's PIN, ends their sessions, replaces their reset links and sign-in code with one setup code
-- (p_code_hash: setupCodeHash in supabase/functions/_shared/guard.ts, 64 lower-case hex characters) for 30 minutes,
-- and logs it. Same caller rules as the old public.log_pin_reset (20261206000000_feedback.sql; dropped below): a live, signed-in manager,
-- general manager or admin; not themselves; the person active; never an admin (42501); only people the caller outranks;
-- only the admin for a feedback reader. Run as the manager's own session, so these checks see the real caller.
-- An empty encrypted_password means "no PIN": every PIN check looks only at passwords starting '$2' (bcrypt), and Auth
-- refuses a password sign-in for an empty one (proved on the local stack, docs/handoffs/phase-24.md).
-- "Had a PIN" (for the log label only) also needs the pin_hmac mark, which only the PIN functions and scripts set (in
-- app_metadata, which only the service role can change): a login just made by manage-staff's add has a random bcrypt
-- password from Auth and no mark, so its first code is a 'setup_code', not a 'pin_reset'.
create function public.issue_setup_code(p_staff uuid, p_code_hash text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  t public.staff;
  v_had_pin boolean;
begin
  if me.role not in ('manager', 'gm', 'admin') then perform private.deny(); end if;
  -- One issue at a time for a person, so two at once can't leave two live codes: the second waits here, holding
  -- nothing else yet, and its deletes below then see (and remove) the first one's committed code. Only this function
  -- takes this lock, and it takes it before any row lock, so it can't deadlock with pin_reset_use or the Staff page.
  perform pg_advisory_xact_lock(hashtextextended('setup_code:' || p_staff::text, 0));
  if p_code_hash is null or p_code_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'A setup code hash is 64 lower-case hex characters.' using errcode = '22023';
  end if;
  -- The person's links and code go first, before every staff row is locked, in the order set_work_email and
  -- set_staff_active use, so this never deadlocks with pin_reset_use. A refusal below rolls this back.
  delete from private.pin_reset_tokens where staff_id = p_staff;
  delete from private.sign_in_codes where staff_id = p_staff;
  perform private.lock_staff();
  me := private.caller();
  if me.role not in ('manager', 'gm', 'admin') then perform private.deny(); end if;
  select * into t from public.staff where id = p_staff;
  if found and t.id = me.id then
    raise exception 'Use Change PIN on your Profile.';
  end if;
  if not found or not t.active then
    raise exception 'Only an active login can get a setup code.';
  end if;
  if t.role = 'admin' then
    raise exception 'This login is managed by KP Enterprise.' using errcode = '42501';
  end if;
  if not private.outranks(me.role, t.role) then
    raise exception 'Only a general manager can give a manager a setup code.';
  end if;
  if me.role <> 'admin' and exists (select 1 from private.feedback_readers r where r.staff_id = t.id) then
    raise exception 'This login is managed by KP Enterprise.' using errcode = '42501';
  end if;
  select private.has_pin(u.encrypted_password, u.raw_app_meta_data) into v_had_pin from auth.users u where u.id = p_staff;
  update auth.users u
     set encrypted_password = '',
         raw_app_meta_data = coalesce(u.raw_app_meta_data, '{}'::jsonb) - 'pin_hmac' - 'pin_short',
         recovery_token = '', confirmation_token = '', reauthentication_token = '',
         email_change_token_new = '', email_change_token_current = '', phone_change_token = '',
         updated_at = now()
   where u.id = p_staff;
  -- As public.end_sessions: their refresh tokens go with the sessions. Any one-time sign-in link Auth made for them
  -- before now (the PIN functions sign in with these) goes too, so it can't sign in after the reset. Auth keeps these
  -- in auth.one_time_tokens and in the *_token columns above (checked on the local stack, Supabase CLI 3.5.0).
  delete from auth.sessions where user_id = p_staff;
  delete from auth.one_time_tokens where user_id = p_staff;
  insert into private.pin_reset_tokens (token_hash, staff_id, email_hash, expires_at)
  values (p_code_hash, p_staff, 'staff:' || p_staff, now() + interval '30 minutes');
  insert into public.task_log (staff_id, action, target_staff_id)
  values (me.id, case when coalesce(v_had_pin, false) then 'pin_reset' else 'setup_code' end::public.log_action, p_staff);
end $$;
revoke all on function public.issue_setup_code(uuid, text) from public, anon;
grant execute on function public.issue_setup_code(uuid, text) to authenticated;

-- Who has no PIN, for the Staff page's "Not set up": every non-admin login (turned off ones too) without one
-- (private.has_pin). Empty for anyone who can't manage staff, on an ended session or signed out.
create function public.staff_not_set_up() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select s.id from public.staff s join auth.users u on u.id = s.id
  where s.role <> 'admin' and not private.has_pin(u.encrypted_password, u.raw_app_meta_data)
    and private.my_role() in ('manager', 'gm', 'admin');
$$;
revoke all on function public.staff_not_set_up() from public, anon;
grant execute on function public.staff_not_set_up() to authenticated;

-- Turning a login off also cancels their reset links and setup code (as it already cancels their sign-in code), so a
-- code made before can't set a PIN on a login that is turned back on later. As 20261204000000_email_sign_in_code.sql
-- with only the pin_reset_tokens line added. Reset links first, then sign-in codes, then every staff row locked: the
-- order issue_setup_code, set_work_email and pin_reset_use use, so two of them can't wait on each other.
create or replace function public.set_staff_active(p_staff uuid, p_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  t public.staff;
begin
  if me.role not in ('manager', 'gm', 'admin') then perform private.deny(); end if;
  if not p_active then
    delete from private.pin_reset_tokens where staff_id = p_staff;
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

-- The Staff page's reset now goes through issue_setup_code, and nothing else calls log_pin_reset (it only logged a
-- reset that manage-staff had already made), so it goes rather than staying callable by every signed-in person.
drop function public.log_pin_reset(uuid);
