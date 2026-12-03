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

-- Clears the person's PIN, ends their sessions, replaces their reset links and sign-in code with one setup code
-- (p_code_hash: setupCodeHash in supabase/functions/_shared/guard.ts, 64 lower-case hex characters) for 30 minutes,
-- and logs it. Same caller rules as public.log_pin_reset (20261206000000_feedback.sql): a live, signed-in manager,
-- general manager or admin; not themselves; the person active; never an admin (42501); only people the caller outranks;
-- only the admin for a feedback reader. Run as the manager's own session, so these checks see the real caller.
-- An empty encrypted_password means "no PIN": every PIN check looks only at passwords starting '$2' (bcrypt), and Auth
-- refuses a password sign-in for an empty one (proved on the local stack, docs/handoffs/phase-24.md).
create function public.issue_setup_code(p_staff uuid, p_code_hash text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  t public.staff;
  v_had_pin boolean;
begin
  if me.role not in ('manager', 'gm', 'admin') then perform private.deny(); end if;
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
  select coalesce(u.encrypted_password, '') like '$2%' into v_had_pin from auth.users u where u.id = p_staff;
  update auth.users u
     set encrypted_password = '',
         raw_app_meta_data = coalesce(u.raw_app_meta_data, '{}'::jsonb) - 'pin_hmac' - 'pin_short',
         updated_at = now()
   where u.id = p_staff;
  -- As public.end_sessions: their refresh tokens go with the sessions.
  delete from auth.sessions where user_id = p_staff;
  insert into private.pin_reset_tokens (token_hash, staff_id, email_hash, expires_at)
  values (p_code_hash, p_staff, 'staff:' || p_staff, now() + interval '30 minutes');
  insert into public.task_log (staff_id, action, target_staff_id)
  values (me.id, case when coalesce(v_had_pin, false) then 'pin_reset' else 'setup_code' end::public.log_action, p_staff);
end $$;
revoke all on function public.issue_setup_code(uuid, text) from public, anon;
grant execute on function public.issue_setup_code(uuid, text) to authenticated;

-- Who has no PIN, for the Staff page's "Not set up": every non-admin login (turned off ones too) whose Auth password
-- isn't a bcrypt hash. Empty for anyone who can't manage staff, on an ended session or signed out.
create function public.staff_not_set_up() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select s.id from public.staff s join auth.users u on u.id = s.id
  where s.role <> 'admin' and coalesce(u.encrypted_password, '') not like '$2%'
    and private.my_role() in ('manager', 'gm', 'admin');
$$;
revoke all on function public.staff_not_set_up() from public, anon;
grant execute on function public.staff_not_set_up() to authenticated;
