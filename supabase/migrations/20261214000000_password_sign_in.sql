-- Phase 27: sign in with work email and password first, PIN second (docs/handoffs/phase-27.md). Mostly additive: the
-- PIN paths keep working (their limits gain the daily caps of review fix A8), the setup-code tables and functions stay
-- (issue_setup_code loses its grant to signed-in callers, review fix A4), and the Auth hook stays as it is.
-- A password lives in its own table, private.staff_passwords, as a bcrypt hash of a peppered value made by the Edge
-- Functions (pinPassword of 'password:' plus the password, with PIN_PEPPER), so the database never sees a password and
-- a stolen copy of the table can't be guessed offline without the pepper. The Supabase Auth password stays the PIN.
-- Each person's first password is a temporary ("first-time") one from Karlos's script: it works only for the
-- first-time step (it never opens a session), for 48 hours, and goes after 5 wrong tries.
-- Every function is security definer with an empty search_path. Deliberate refusals use P0001, 22023 or 42501 with
-- written words; a missing argument the caller always sends raises 22023 (a bug, not a refusal to show anyone).
-- Pure ASCII.

-- Applied while people use the board: wait at most 5 seconds for a table lock, then fail (and apply again).
set local lock_timeout = '5s';

-- Logged only inside function bodies at run time, which Postgres allows in the transaction that adds them (as
-- 20261204000000_email_sign_in_code.sql). The app lists only the actions it knows, so they stay hidden there.
alter type public.log_action add value if not exists 'temp_password';
alter type public.log_action add value if not exists 'password_set';
alter type public.log_action add value if not exists 'sign_in_unlocked';

-- How long a first-time password works, and when its row is removed (both counted from when it was issued). The one
-- place for both (Karlos, 4 Dec 2026). Between the two it is expired: it gets the plain "wrong" reply, and the script
-- replaces it without --reissue.
-- Stable, not immutable (review L3): a later create or replace of one of these must not leave an old value folded
-- into a plan.
create function private.temp_password_expires_after() returns interval
language sql stable set search_path = '' as $$ select interval '48 hours' $$;
create function private.temp_password_removed_after() returns interval
language sql stable set search_path = '' as $$ select interval '72 hours' $$;
-- How many wrong tries delete a first-time password, counted on its row from any address (Karlos, 4 Dec 2026: 5, not
-- 10). The one place for the number.
create function private.temp_password_wrong_limit() returns integer
language sql stable set search_path = '' as $$ select 5 $$;

-- The bcrypt salt for every stored password and every dummy compare (review L6): cost 10, as Supabase Auth uses for
-- PINs, so a compare takes the same time on every path. The one place for the cost.
create function private.password_salt() returns text
language sql volatile set search_path = '' as $$ select extensions.gen_salt('bf', 10) $$;

-- Review M3. The per-email budget "30 wrong tries an hour from anywhere" is now kept per trust group, as H1 keeps the
-- PIN-only budget: a caller at a trusted address (private.ip_trusted: the yard) counts only tries from trusted
-- addresses, every other caller (the unknown-address bucket included) only tries from untrusted ones. So a flood from
-- outside closes that work email for outside callers only, and the person at the yard keeps signing in (with the
-- yard's own limits: 20 an address and 5 an email an address in 15 minutes). For an outside caller nothing is looser:
-- they can't make trusted rows, so they still meet the same 30. Only email-keyed rows feed this count, and every insert
-- of one sets trusted: public.pin_sign_in (since H1) and the password functions below.
-- Review fix A8: two daily caps on top, so a slow guesser who stays under the hourly numbers still meets a wall: 100
-- wrong tries a day on one work email per trust group (private.email_budget_closed), and 50 a day on one login's
-- 'staff:<id>' tries (Change PIN, Change password, Set PIN, Remove my PIN). They apply to the work email and PIN path
-- and to Change PIN too: tighter, never looser. To count them, rows with an account key are now kept a day (they were
-- kept an hour); every other read of those rows has its own window of an hour or less, so no other number changes.
-- Every other limit is exactly as 20261201000000_audit_hardening.sql.
create function private.email_budget_closed(p_email_hash text, p_trusted boolean) returns boolean
language sql security definer set search_path = '' as $$
  select count(*) filter (where t.at > now() - interval '1 hour') >= 30 or count(*) >= 100
  from private.pin_tries t
  where t.account_key = p_email_hash and t.trusted = p_trusted and t.at > now() - interval '1 day';
$$;

create or replace function private.pin_tries_over(p_ip_hash text, p_ip_unknown boolean, p_email_hash text, p_staff uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_key text := coalesce(p_email_hash, 'staff:' || p_staff);
  v_trusted boolean := private.ip_trusted(p_ip_hash, p_ip_unknown);
begin
  delete from private.pin_tries where id in (
    select id from private.pin_tries
    where at < now() - interval '1 day' or (not pin_only and account_key is null and at < now() - interval '1 hour')
    for update skip locked);
  return (select count(*) from private.pin_tries where ip_hash = p_ip_hash and at > now() - interval '15 minutes')
           >= (case when p_ip_unknown then 3
                    when v_trusted then 20
                    else 5 end)
      or (p_email_hash is not null and (
            (select count(*) from private.pin_tries
             where account_key = p_email_hash and ip_hash = p_ip_hash and at > now() - interval '15 minutes') >= 5
         or private.email_budget_closed(p_email_hash, v_trusted)))
      or (p_email_hash is null and p_staff is not null and (
            (select count(*) from private.pin_tries where account_key = v_key and at > now() - interval '15 minutes') >= 5
         or (select count(*) from private.pin_tries where account_key = v_key and at > now() - interval '1 day') >= 50));
end $$;

-- One row per person: their own password (temporary false) or a first-time one (temporary true, issued at set_at).
-- wrong_tries and taken_tries count only on a first-time password (private.temp_password_wrong_limit() wrong tries, or
-- 3 taken PINs at the first-time step, delete it). A password of their own is never locked out: the time limits in private.pin_tries do that job.
-- A later automatic reissue only needs to call issue_temp_password again: the row is replaced in place.
create table private.staff_passwords (
  staff_id uuid primary key references public.staff (id) on delete cascade,
  hash text not null,
  temporary boolean not null,
  wrong_tries integer not null default 0,
  taken_tries integer not null default 0,
  set_at timestamptz not null default now()
);
alter table private.staff_passwords enable row level security;
revoke all on private.staff_passwords from public, anon, authenticated, service_role;

-- Whether a stored password can be used now: their own always, a first-time one until it expires.
create function private.password_usable(p_temporary boolean, p_set_at timestamptz) returns boolean
language sql stable set search_path = '' as $$
  select not p_temporary or p_set_at > now() - private.temp_password_expires_after();
$$;

-- The password behind a work email, for a login that may sign in with one: active, not the admin, not deleted or
-- banned. No row for anyone else.
create function private.password_account(p_email text)
returns table (staff_id uuid, hash text, temporary boolean, usable boolean)
language sql stable security definer set search_path = '' as $$
  select s.id, p.hash, p.temporary, private.password_usable(p.temporary, p.set_at)
  from public.staff_emails e
  join public.staff s on s.id = e.staff_id
  join auth.users u on u.id = s.id
  join private.staff_passwords p on p.staff_id = s.id
  where e.work_email = lower(trim(p_email))
    and s.active and s.role <> 'admin' and u.deleted_at is null and (u.banned_until is null or u.banned_until <= now());
$$;

-- A wrong try on a first-time password (only the one that was checked, p_hash): the 5th
-- (private.temp_password_wrong_limit()) deletes it. The caller still gives the plain 'wrong' reply.
create function private.temp_password_wrong(p_staff uuid, p_hash text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_tries integer;
begin
  update private.staff_passwords p set wrong_tries = p.wrong_tries + 1
   where p.staff_id = p_staff and p.hash = p_hash and p.temporary
  returning p.wrong_tries into v_tries;
  if v_tries >= private.temp_password_wrong_limit() then
    delete from private.staff_passwords p where p.staff_id = p_staff and p.hash = p_hash;
  end if;
end $$;

-- Who signed in from an address (for trusted addresses), as public.pin_sign_in records it, then the clean-up of rows
-- past 30 days, skipping any another sign-in holds.
create function private.record_sign_in(p_ip_hash text, p_staff uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into private.pin_ok as o (ip_hash, staff_id) values (p_ip_hash, p_staff)
  on conflict on constraint pin_ok_pkey do update set at = now();
  delete from private.pin_ok o where (o.ip_hash, o.staff_id) in (
    select p.ip_hash, p.staff_id from private.pin_ok p where p.at < now() - interval '30 days' for update skip locked);
end $$;

-- Sign in with work email and password. Shares the limits of a work email and PIN try (private.pin_tries with the
-- email's keyed hash, pin_only false): checked once without a lock (a refused try costs no bcrypt work), then the
-- compare, then the address and account locks, the recount, and the decision. Outcomes, with the login's Auth email
-- and id on 'ok':
--   'too_many': a limit is reached. Not counted;
--   'ok': their own password. The address is recorded as a sign-in (private.pin_ok);
--   'first_time': the right first-time password. No session, nothing counted or recorded: only the first-time step
--     (password_first_use) can use it;
--   'wrong': anything else (unknown email, wrong or expired password, turned-off, deleted or banned login, the
--     admin). Counted; a live first-time password also gets a wrong try. An unknown email still costs one compare.
-- alarm is true on the wrong try that closes the email's budget for its trust group (30 an hour or 100 a day), so
-- pin-sign-in can log a warning once (review fix B2); false otherwise.
-- Review fix A6: the compare runs before the locks, so once they are held the row must still hold the hash that
-- matched (a Reset password or a reissue can land in between); if not, the try is 'wrong'.
create function public.password_sign_in(p_email text, p_email_hash text, p_secret text, p_ip_hash text, p_ip_unknown boolean)
returns table (outcome text, email text, staff_id uuid, alarm boolean)
language plpgsql security definer set search_path = '' as $$
declare
  v_unknown boolean := coalesce(p_ip_unknown, true);
  v_trusted boolean;
  v_id uuid;
  v_hash text;
  v_temp boolean;
  v_usable boolean;
  v_match boolean;
begin
  if p_email is null or p_email_hash is null or p_secret is null or p_ip_hash is null then
    raise exception 'password_sign_in needs the email, its hash, the secret and the address hash.' using errcode = '22023';
  end if;
  if private.pin_tries_over(p_ip_hash, v_unknown, p_email_hash, null) then
    return query select 'too_many'::text, null::text, null::uuid, false;
    return;
  end if;
  select a.staff_id, a.hash, a.temporary, a.usable into v_id, v_hash, v_temp, v_usable from private.password_account(p_email) a;
  v_match := coalesce(extensions.crypt(p_secret, coalesce(v_hash, private.password_salt())) = v_hash and v_usable, false);
  perform private.pin_tries_lock(p_ip_hash, p_email_hash, null);
  if private.pin_tries_over(p_ip_hash, v_unknown, p_email_hash, null) then
    return query select 'too_many'::text, null::text, null::uuid, false;
    return;
  end if;
  if v_match then
    perform 1 from private.staff_passwords p
     where p.staff_id = v_id and p.hash = v_hash and private.password_usable(p.temporary, p.set_at) for share;
    v_match := found;
  end if;
  if v_match and v_temp then
    return query select 'first_time'::text, null::text, null::uuid, false;
    return;
  end if;
  if v_match then
    perform private.record_sign_in(p_ip_hash, v_id);
    return query select 'ok'::text, u.email::text, u.id, false from auth.users u where u.id = v_id;
    return;
  end if;
  v_trusted := private.ip_trusted(p_ip_hash, v_unknown);
  insert into private.pin_tries (ip_hash, account_key, trusted) values (p_ip_hash, p_email_hash, v_trusted);
  if v_temp and v_usable then
    perform private.temp_password_wrong(v_id, v_hash);
  end if;
  return query select 'wrong'::text, null::text, null::uuid, private.email_budget_closed(p_email_hash, v_trusted);
end $$;

-- The first-time step: the first-time password (p_secret), the person's own new password (p_new_secret) and, if they
-- chose one, their PIN (p_pin_password, the PIN's derived Auth password; null to skip). Same limits and locks as
-- password_sign_in. Outcomes, with the login's Auth email and id on 'ok':
--   'too_many': a limit is reached. Not counted;
--   'wrong': not a live first-time password for that email (as password_sign_in's 'wrong'; counted, and a live one
--     gets a wrong try);
--   'taken': the PIN is someone else's (any login, turned off too, so a login turned back on can't clash). Counted;
--   'used_up': the third taken PIN: the first-time password is deleted, so nobody can keep probing for PINs;
--   'ok': the new password is stored as their own (counts cleared), logged as their password_set, and the sign-in is
--     recorded. The Edge Function then sets the PIN on the Auth login and signs them in. If two first-time steps for
--     one person race, only the first wins; the other gets 'wrong'.
-- A new password equal to the first-time one is refused (the Edge Function checks the words first; this is the
-- backstop). alarm as password_sign_in's, on every counted outcome.
create function public.password_first_use(p_email text, p_email_hash text, p_secret text, p_new_secret text, p_pin_password text,
  p_ip_hash text, p_ip_unknown boolean)
returns table (outcome text, email text, staff_id uuid, alarm boolean)
language plpgsql security definer set search_path = '' as $$
declare
  v_unknown boolean := coalesce(p_ip_unknown, true);
  v_trusted boolean := private.ip_trusted(p_ip_hash, coalesce(p_ip_unknown, true));
  v_id uuid;
  v_hash text;
  v_temp boolean;
  v_usable boolean;
  v_match boolean;
  v_taken boolean := false;
  v_count integer;
  v_new_hash text;
begin
  if p_email is null or p_email_hash is null or p_secret is null or p_new_secret is null or p_ip_hash is null then
    raise exception 'password_first_use needs the email, its hash, both secrets and the address hash.' using errcode = '22023';
  end if;
  if private.pin_tries_over(p_ip_hash, v_unknown, p_email_hash, null) then
    return query select 'too_many'::text, null::text, null::uuid, false;
    return;
  end if;
  select a.staff_id, a.hash, a.temporary, a.usable into v_id, v_hash, v_temp, v_usable from private.password_account(p_email) a;
  v_match := coalesce(extensions.crypt(p_secret, coalesce(v_hash, private.password_salt())) = v_hash and v_temp and v_usable, false);
  -- All the bcrypt work (the new hash and the PIN compares) happens here, before the locks (review M1).
  if v_match then
    if extensions.crypt(p_new_secret, v_hash) = v_hash then
      raise exception 'Choose a new password, not your first-time password.';
    end if;
    if p_pin_password is not null then
      v_taken := exists (select 1 from private.pin_owners(p_pin_password, null, false) o where o.id <> v_id);
    end if;
    if not v_taken then
      v_new_hash := extensions.crypt(p_new_secret, private.password_salt());
    end if;
  end if;
  perform private.pin_tries_lock(p_ip_hash, p_email_hash, null);
  if private.pin_tries_over(p_ip_hash, v_unknown, p_email_hash, null) then
    return query select 'too_many'::text, null::text, null::uuid, false;
    return;
  end if;
  if not v_match then
    insert into private.pin_tries (ip_hash, account_key, trusted) values (p_ip_hash, p_email_hash, v_trusted);
    if v_temp and v_usable then
      perform private.temp_password_wrong(v_id, v_hash);
    end if;
    return query select 'wrong'::text, null::text, null::uuid, private.email_budget_closed(p_email_hash, v_trusted);
    return;
  end if;
  if v_taken then
    insert into private.pin_tries (ip_hash, account_key, trusted) values (p_ip_hash, p_email_hash, v_trusted);
    update private.staff_passwords p set taken_tries = p.taken_tries + 1
     where p.staff_id = v_id and p.hash = v_hash and p.temporary
    returning p.taken_tries into v_count;
    if v_count >= 3 then
      delete from private.staff_passwords p where p.staff_id = v_id and p.hash = v_hash;
      return query select 'used_up'::text, null::text, null::uuid, private.email_budget_closed(p_email_hash, v_trusted);
      return;
    end if;
    return query select 'taken'::text, null::text, null::uuid, private.email_budget_closed(p_email_hash, v_trusted);
    return;
  end if;
  update private.staff_passwords p
     set hash = v_new_hash, temporary = false, wrong_tries = 0, taken_tries = 0, set_at = now()
   where p.staff_id = v_id and p.hash = v_hash and p.temporary;
  if not found then
    return query select 'wrong'::text, null::text, null::uuid, false;
    return;
  end if;
  insert into public.task_log (staff_id, action, target_staff_id) values (v_id, 'password_set', v_id);
  perform private.record_sign_in(p_ip_hash, v_id);
  return query select 'ok'::text, u.email::text, u.id, false from auth.users u where u.id = v_id;
end $$;

-- The current password, for Profile's Change password and Set or Change PIN: whether p_secret is the person's usable
-- password (their own, or a live first-time one), with the limits of Change PIN (private.pin_tries with
-- 'staff:<id>': 5 in 15 minutes from anywhere, plus the address limits). As public.pin_change_check (review M1): the
-- limits are checked once without a lock, then all the bcrypt work runs with no lock held (the compare, then on a
-- match the new password's hash, p_new_secret, and whether the new PIN, p_pin_password, is someone else's), then
-- the address and login locks, the recount and the decision. Returns v_ok 'too_many', 'wrong' (counted; a wrong
-- compare against a live first-time password is also a wrong try on it, review L2), 'taken' (counted) or 'ok' (the
-- caller goes on under the same locks), with the stored hash and the new one. The admin has no password: always
-- 'wrong'.
create function private.password_check(p_staff uuid, p_secret text, p_ip_hash text, p_ip_unknown boolean,
  p_new_secret text, p_pin_password text, out v_ok text, out v_hash text, out v_new_hash text)
language plpgsql security definer set search_path = '' as $$
declare
  v_unknown boolean := coalesce(p_ip_unknown, true);
  v_temp boolean;
  v_usable boolean;
  v_match boolean;
  v_taken boolean := false;
begin
  if not exists (select 1 from public.staff where id = p_staff and active) then
    raise exception 'This login is turned off. Ask Tracy or RJ.' using errcode = '42501';
  end if;
  if private.pin_tries_over(p_ip_hash, v_unknown, null, p_staff) then
    v_ok := 'too_many';
    return;
  end if;
  select p.hash, p.temporary, private.password_usable(p.temporary, p.set_at) into v_hash, v_temp, v_usable
  from private.staff_passwords p join public.staff s on s.id = p.staff_id
  where p.staff_id = p_staff and s.role <> 'admin';
  v_match := coalesce(extensions.crypt(p_secret, coalesce(v_hash, private.password_salt())) = v_hash and v_usable, false);
  if v_match then
    if p_pin_password is not null then
      v_taken := exists (select 1 from private.pin_owners(p_pin_password, null, false) o where o.id <> p_staff);
    end if;
    if p_new_secret is not null and not v_taken then
      v_new_hash := extensions.crypt(p_new_secret, private.password_salt());
    end if;
  end if;
  perform private.pin_tries_lock(p_ip_hash, null, p_staff);
  if private.pin_tries_over(p_ip_hash, v_unknown, null, p_staff) then
    v_ok := 'too_many';
    return;
  end if;
  if not v_match or v_taken then
    insert into private.pin_tries (ip_hash, account_key) values (p_ip_hash, 'staff:' || p_staff);
    if not v_match and v_temp and v_usable then
      perform private.temp_password_wrong(p_staff, v_hash);
    end if;
    v_ok := case when v_match then 'taken' else 'wrong' end;
    return;
  end if;
  v_ok := 'ok';
end $$;

-- Change password (Profile; manage-staff change_password, which has checked the caller's token). On 'ok' the new
-- password is their own, their other sessions and any unused one-time sign-in link end (p_session, the token's
-- session, stays; null ends them all), and it is logged as their password_set. The Auth password (the PIN) is not
-- touched, so the session needs no swap.
create function public.password_change(p_staff uuid, p_session uuid, p_old_secret text, p_new_secret text, p_ip_hash text, p_ip_unknown boolean)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  c record;
begin
  if p_staff is null or p_old_secret is null or p_new_secret is null or p_ip_hash is null then
    raise exception 'password_change needs the login, both secrets and the address hash.' using errcode = '22023';
  end if;
  c := private.password_check(p_staff, p_old_secret, p_ip_hash, p_ip_unknown, p_new_secret, null);
  if c.v_ok <> 'ok' then return c.v_ok; end if;
  update private.staff_passwords p
     set hash = c.v_new_hash, temporary = false, wrong_tries = 0, taken_tries = 0, set_at = now()
   where p.staff_id = p_staff and p.hash = c.v_hash;
  if not found then return 'wrong'; end if;
  delete from auth.sessions where user_id = p_staff and id is distinct from p_session;
  delete from auth.one_time_tokens where user_id = p_staff;
  insert into public.task_log (staff_id, action, target_staff_id) values (p_staff, 'password_set', p_staff);
  return 'ok';
end $$;

-- Set or change a PIN with the password (Profile; manage-staff change_pin with a password). 'ok' when the password is
-- right and the new PIN (p_pin_password, its derived Auth password) is nobody else's; 'taken' (counted) when it is
-- someone else's; else as private.password_check (which does the PIN compares before its locks, review M1). Changes
-- nothing: the Edge Function then sets the PIN on the Auth login and hands back a fresh session, as Change PIN does.
create function public.password_pin_check(p_staff uuid, p_secret text, p_pin_password text, p_ip_hash text, p_ip_unknown boolean)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  c record;
begin
  if p_staff is null or p_secret is null or p_pin_password is null or p_ip_hash is null then
    raise exception 'password_pin_check needs the login, the secret, the PIN and the address hash.' using errcode = '22023';
  end if;
  c := private.password_check(p_staff, p_secret, p_ip_hash, p_ip_unknown, null, p_pin_password);
  if c.v_ok <> 'ok' then return c.v_ok; end if;
  -- The password that matched must still be usable now the locks are held (as A6 and remove_my_pin).
  perform 1 from private.staff_passwords p
   where p.staff_id = p_staff and p.hash = c.v_hash and private.password_usable(p.temporary, p.set_at) for share;
  if not found then return 'wrong'; end if;
  return 'ok';
end $$;

-- Phase 27 fix: after manage-staff has set the PIN on the Auth login (between password_pin_check and this call a
-- Reset password could have replaced the password and cleared the PIN), whether p_secret is still the person's usable
-- password. If not, the new PIN is dropped (private.drop_pin, sessions and links with it) and false comes back, so
-- the function refuses with the wrong-password words. The bcrypt compare runs with no lock held; the row is then read
-- again under a share lock, so a reset still running is waited for. Any order of a reset and this ends with no PIN:
-- a reset that lands after this call clears the PIN itself. Never the admin.
create function public.password_pin_confirm(p_staff uuid, p_secret text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_hash text;
begin
  if p_staff is null or p_secret is null then
    raise exception 'password_pin_confirm needs the login and the secret.' using errcode = '22023';
  end if;
  if exists (select 1 from public.staff s where s.id = p_staff and s.role = 'admin') then
    raise exception 'This login is managed by KP Enterprise.' using errcode = '42501';
  end if;
  select p.hash into v_hash from private.staff_passwords p where p.staff_id = p_staff;
  if v_hash is not null and extensions.crypt(p_secret, v_hash) = v_hash then
    perform 1 from private.staff_passwords p
     where p.staff_id = p_staff and p.hash = v_hash and private.password_usable(p.temporary, p.set_at) for share;
    if found then return true; end if;
  end if;
  perform private.drop_pin(p_staff, null);
  return false;
end $$;

-- Clears a login's PIN (the Auth password, its marks and GoTrue's token columns), ends its sessions but p_keep_session
-- and its unused one-time sign-in links. The one place for it: Reset PIN, Reset password and Remove my PIN.
create function private.drop_pin(p_staff uuid, p_keep_session uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update auth.users u
     set encrypted_password = '',
         raw_app_meta_data = coalesce(u.raw_app_meta_data, '{}'::jsonb) - 'pin_hmac' - 'pin_short',
         recovery_token = '', confirmation_token = '', reauthentication_token = '',
         email_change_token_new = '', email_change_token_current = '', phone_change_token = '',
         updated_at = now()
   where u.id = p_staff;
  delete from auth.sessions where user_id = p_staff and id is distinct from p_keep_session;
  delete from auth.one_time_tokens where user_id = p_staff;
end $$;

-- Review fix B3: Remove my PIN (Profile; manage-staff remove_my_pin, which has checked the caller's token). The
-- password is checked as Change password checks it (private.password_check: the 'staff:<id>' limits, no bcrypt under
-- a lock). Refused for the admin (it signs in by PIN only), and for anyone the PIN is the only way in for: no password
-- of their own (a first-time one can't sign in) or no work email. On 'ok' the PIN goes, their other sessions end
-- (p_session, the token's session, stays) and it is logged as their own pin_reset.
create function public.remove_my_pin(p_staff uuid, p_session uuid, p_secret text, p_ip_hash text, p_ip_unknown boolean)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  c record;
begin
  if p_staff is null or p_secret is null or p_ip_hash is null then
    raise exception 'remove_my_pin needs the login, the secret and the address hash.' using errcode = '22023';
  end if;
  if exists (select 1 from public.staff s where s.id = p_staff and s.role = 'admin') then
    raise exception 'This login is managed by KP Enterprise.' using errcode = '42501';
  end if;
  if not exists (select 1 from private.staff_passwords p where p.staff_id = p_staff and not p.temporary) then
    raise exception 'You need a password of your own before you can remove your PIN.';
  end if;
  if not exists (select 1 from public.staff_emails e where e.staff_id = p_staff and e.work_email is not null) then
    raise exception 'You need a work email before you can remove your PIN. Ask Tracy or RJ.';
  end if;
  if not exists (select 1 from auth.users u where u.id = p_staff and private.has_pin(u.encrypted_password, u.raw_app_meta_data)) then
    raise exception 'You have no PIN to remove.';
  end if;
  c := private.password_check(p_staff, p_secret, p_ip_hash, p_ip_unknown, null, null);
  if c.v_ok <> 'ok' then return c.v_ok; end if;
  -- The password that matched must still be their own now the locks are held (as A6).
  perform 1 from private.staff_passwords p where p.staff_id = p_staff and p.hash = c.v_hash and not p.temporary for share;
  if not found then return 'wrong'; end if;
  perform private.drop_pin(p_staff, p_session);
  -- The note tells it apart from a Forgot PIN link's reset (also the person's own pin_reset) on the History page.
  insert into public.task_log (staff_id, action, target_staff_id, note) values (p_staff, 'pin_reset', p_staff, 'PIN removed');
  return 'ok';
end $$;

-- Karlos's script (service role) issues a first-time password (p_secret, the peppered value of it) and returns when it
-- runs out. Sets the person's work email if they have none (an email used by someone else, or different from the one
-- stored, is refused: change it on the Staff page first). Refuses the admin and a turned-off login. Refuses to replace
-- their own password or a live first-time one unless p_reissue; an expired one is replaced. A reissue ends their
-- sessions and unused one-time sign-in links; their PIN is left alone. Every issue clears the wrong tries counted on
-- that work email (p_email_hash, the Edge Functions' keyed hash of the clean email), as a Forgot PIN reset does
-- (review L7), so a new first-time password isn't refused for tries made before it. Logged as temp_password on the
-- person's own login (the script has no caller). A work email set by someone else at the same moment is never
-- replaced (review L5): the email goes in only if they still have none, then is read again. A row with no email (made by
-- the ready-email switch) counts as none (review fix A1).
create function public.issue_temp_password(p_staff uuid, p_email text, p_email_hash text, p_secret text, p_reissue boolean)
returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  v_email text := private.clean_work_email(p_email);
  t public.staff;
  v_old text;
  v_usable boolean;
  v_hash text;
begin
  if p_staff is null or v_email is null or p_email_hash is null or p_secret is null then
    raise exception 'issue_temp_password needs the login, a work email, its hash and the secret.' using errcode = '22023';
  end if;
  v_hash := extensions.crypt(p_secret, private.password_salt());
  -- One issue at a time for a person. Then their password row (if any) before any staff row, the order
  -- set_staff_active and make_temp_password use, so they can't wait on each other.
  perform pg_advisory_xact_lock(hashtextextended('staff_password:' || p_staff::text, 0));
  perform 1 from private.staff_passwords p where p.staff_id = p_staff for update;
  select * into t from public.staff where id = p_staff;
  if not found or not t.active then
    raise exception 'Only an active login can get a first-time password.';
  end if;
  if t.role = 'admin' then
    raise exception 'This login is managed by KP Enterprise.' using errcode = '42501';
  end if;
  select e.work_email into v_old from public.staff_emails e where e.staff_id = p_staff;
  if v_old is not null and v_old <> v_email then
    raise exception 'This login has a different work email. Change it on the Staff page first.';
  end if;
  select private.password_usable(p.temporary, p.set_at) into v_usable from private.staff_passwords p where p.staff_id = p_staff;
  if coalesce(v_usable, false) and not coalesce(p_reissue, false) then
    raise exception 'This person already has a password. Reissue it to replace it.';
  end if;
  if v_old is null then
    begin
      insert into public.staff_emails (staff_id, work_email) values (p_staff, v_email)
      on conflict (staff_id) do update set work_email = excluded.work_email where public.staff_emails.work_email is null;
    exception when unique_violation then
      raise exception 'Someone else already has that email.';
    end;
    if (select e.work_email from public.staff_emails e where e.staff_id = p_staff) is distinct from v_email then
      raise exception 'This login has a different work email. Change it on the Staff page first.';
    end if;
  end if;
  insert into private.staff_passwords (staff_id, hash, temporary)
  values (p_staff, v_hash, true)
  on conflict (staff_id) do update set hash = excluded.hash, temporary = true, wrong_tries = 0, taken_tries = 0, set_at = now();
  if coalesce(p_reissue, false) then
    delete from auth.sessions where user_id = p_staff;
    delete from auth.one_time_tokens where user_id = p_staff;
  end if;
  delete from private.pin_tries where id in (
    select id from private.pin_tries where account_key = p_email_hash for update skip locked);
  insert into public.task_log (staff_id, action, target_staff_id) values (p_staff, 'temp_password', p_staff);
  return now() + private.temp_password_expires_after();
end $$;

-- For the script's --dry-run and its skip decisions: every non-admin login, whether it is active, its work email, and
-- its password state: 'own', 'temporary' (live, with expires_at), 'expired' (with expires_at) or 'none'.
create function public.password_states()
returns table (login text, active boolean, work_email text, state text, expires_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select s.login, s.active, e.work_email,
         case when p.staff_id is null then 'none'
              when not p.temporary then 'own'
              when private.password_usable(p.temporary, p.set_at) then 'temporary'
              else 'expired' end,
         case when p.temporary then p.set_at + private.temp_password_expires_after() end
  from public.staff s
  left join public.staff_emails e on e.staff_id = s.id
  left join private.staff_passwords p on p.staff_id = s.id
  where s.role <> 'admin'
  order by s.login;
$$;

-- Reset PIN on the Staff page: clears only the person's PIN (their password stays, so they sign in with it and set a
-- new PIN on Profile), ends their sessions and unused one-time sign-in links, cancels their reset links and sign-in
-- code, and logs pin_reset. Refused for someone without a password of their own (review M2). The caller rules of
-- public.issue_setup_code (20261211000000_onboarding.sql): a live, signed-in manager, general manager or admin; not
-- themselves; the person active; never an admin (42501); only people the caller outranks; only the admin for a
-- feedback reader. Same lock order: the person's links and code first, then every staff row.
create function public.clear_pin(p_staff uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  t public.staff;
begin
  if me.role not in ('manager', 'gm', 'admin') then perform private.deny(); end if;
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
    raise exception 'Only an active login can have its PIN reset.';
  end if;
  if t.role = 'admin' then
    raise exception 'This login is managed by KP Enterprise.' using errcode = '42501';
  end if;
  if not private.outranks(me.role, t.role) then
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

-- "Make temporary password" on the Staff page (Karlos, 4 Dec 2026, decision 13): the manage-staff Edge Function makes
-- the password (newTempPassword), sends its peppered value (p_secret, 43 characters) and the keyed hash of the
-- person's work email (p_email_hash, 64 hex), and calls this as the manager. The caller rules of public.clear_pin.
-- Only for someone with a work email. p_kind says which button it is, so a mis-tap never replaces a password:
--   'new' (Make temporary password): only for someone with no password of their own, and not over a live first-time
--     one (review fix A7: refused with when it runs out, and the hint 'temp_password_live', so the Staff page can offer
--     to replace it); an expired one is replaced;
--   'replace' (Make a new temporary password, after that refusal and a question): as 'new', over a live one too;
--   'reset' (Reset password, for a forgotten password): only for someone with a password of their own, which it
--     replaces. Their PIN goes too (review fix A5), exactly as Reset PIN clears it, so whoever knew the old password
--     and PIN keeps neither; they choose a new PIN at the first-time step or in Profile.
-- Replacing anything ends their sessions and unused one-time sign-in links. Clears the wrong tries on that email
-- (review L7). Logged as the manager's temp_password, with the note 'Password reset' for a reset (and a pin_reset when
-- a PIN went). Returns when it runs out. Lock order: the per-person lock issue_temp_password takes, the person's
-- password row, for a reset their reset links and sign-in code (as clear_pin, before the staff rows), then every staff
-- row (set_staff_active takes the row before the staff rows too). The new hash is made before any lock.
create function public.make_temp_password(p_staff uuid, p_secret text, p_email_hash text, p_kind text) returns timestamptz
language plpgsql security definer set search_path = '' as $$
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
  if me.role not in ('manager', 'gm', 'admin') then perform private.deny(); end if;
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
  if me.role not in ('manager', 'gm', 'admin') then perform private.deny(); end if;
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
  if not private.outranks(me.role, t.role) then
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
end $$;

-- Review L1: turning a login off also deletes their first-time password (a password of their own stays), so one made
-- before can't be used if the login is turned back on. As 20261211000000_onboarding.sql with only that delete added,
-- before every staff row is locked (the password row first, as make_temp_password and issue_temp_password take it).
-- Review fix A2: turning off first takes the per-person lock those two take, so it waits for one under way instead of
-- deleting the row underneath it.
create or replace function public.set_staff_active(p_staff uuid, p_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  t public.staff;
begin
  if me.role not in ('manager', 'gm', 'admin') then perform private.deny(); end if;
  if not p_active then
    perform pg_advisory_xact_lock(hashtextextended('staff_password:' || p_staff::text, 0));
    delete from private.pin_reset_tokens where staff_id = p_staff;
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

-- For Profile: which ways in the caller has (a usable password; a PIN).
create function public.my_sign_in_ways() returns table (has_password boolean, has_pin boolean)
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.staff_passwords p
                 where p.staff_id = me.id and private.password_usable(p.temporary, p.set_at)),
         private.has_pin(u.encrypted_password, u.raw_app_meta_data)
  from (select (private.caller()).id) me
  join auth.users u on u.id = me.id;
$$;

-- "Not set up" on the Staff page now means no password of their own yet (a first-time one doesn't count): every
-- non-admin login, turned off ones too. Empty for anyone who can't manage staff, on an ended session or signed out.
-- Same arguments as before, so its grants stay.
create or replace function public.staff_not_set_up() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select s.id from public.staff s
  where s.role <> 'admin'
    and not exists (select 1 from private.staff_passwords p where p.staff_id = s.id and not p.temporary)
    and private.my_role() in ('manager', 'gm', 'admin');
$$;

-- Phase 27 fix: Unlock sign-in on the Staff page. Takes the person's wrong tries off their work email (p_email_hash, the
-- Edge Function's keyed hash of it, both trust groups) and off their login ('staff:<id>'), so the per-email and
-- per-login limits (the daily caps included) let them in again. Changes no password, PIN or session. The rows stay
-- with no account key, so every address limit still counts them until they age out. Logged as the caller's
-- sign_in_unlocked. The caller rules of public.clear_pin: never yourself, never the admin, only people you outrank,
-- only the admin for a feedback reader.
create function public.unlock_sign_in(p_staff uuid, p_email_hash text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  t public.staff;
begin
  if me.role not in ('manager', 'gm', 'admin') then perform private.deny(); end if;
  if p_email_hash is null or p_email_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'unlock_sign_in needs the 64-hex email hash.' using errcode = '22023';
  end if;
  perform private.lock_staff();
  me := private.caller();
  if me.role not in ('manager', 'gm', 'admin') then perform private.deny(); end if;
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
  if not private.outranks(me.role, t.role) then
    raise exception 'Only a general manager can unlock a manager''s sign-in.';
  end if;
  if me.role <> 'admin' and exists (select 1 from private.feedback_readers r where r.staff_id = t.id) then
    raise exception 'This login is managed by KP Enterprise.' using errcode = '42501';
  end if;
  update private.pin_tries set account_key = null where id in (
    select id from private.pin_tries where account_key in (p_email_hash, 'staff:' || p_staff) for update skip locked);
  insert into public.task_log (staff_id, action, target_staff_id) values (me.id, 'sign_in_unlocked', p_staff);
end $$;

-- Phase 27 fix: public.set_work_email exactly as 20261206000000_feedback.sql, with one refusal added: a work email
-- can't be cleared from someone (not the admin) who has no PIN, since it is their only way in (password sign-in). A new
-- email is fine. create or replace keeps its grants.
create or replace function public.set_work_email(p_staff uuid, p_email text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  t public.staff;
  v_email text := private.clean_work_email(p_email);
  v_old public.staff_emails;
begin
  if me.role not in ('manager', 'gm', 'admin') then perform private.deny(); end if;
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
end $$;

-- Removes first-time passwords 72 hours after they were issued, every hour (pg_cron, as postgres, like send-reminders).
create function private.remove_old_temp_passwords() returns void
language sql security definer set search_path = '' as $$
  delete from private.staff_passwords where temporary and set_at < now() - private.temp_password_removed_after();
$$;
select cron.schedule('remove-old-temp-passwords', '7 * * * *', 'select private.remove_old_temp_passwords()');

revoke execute on function private.email_budget_closed(text, boolean) from public, anon, authenticated, service_role;
revoke execute on function private.drop_pin(uuid, uuid) from public, anon, authenticated, service_role;
revoke execute on function private.temp_password_expires_after() from public, anon, authenticated, service_role;
revoke execute on function private.temp_password_removed_after() from public, anon, authenticated, service_role;
revoke execute on function private.temp_password_wrong_limit() from public, anon, authenticated, service_role;
revoke execute on function private.password_salt() from public, anon, authenticated, service_role;
revoke execute on function private.password_usable(boolean, timestamptz) from public, anon, authenticated, service_role;
revoke execute on function private.password_account(text) from public, anon, authenticated, service_role;
revoke execute on function private.temp_password_wrong(uuid, text) from public, anon, authenticated, service_role;
revoke execute on function private.record_sign_in(text, uuid) from public, anon, authenticated, service_role;
revoke execute on function private.password_check(uuid, text, text, boolean, text, text) from public, anon, authenticated, service_role;
revoke execute on function private.remove_old_temp_passwords() from public, anon, authenticated, service_role;

revoke execute on function public.password_sign_in(text, text, text, text, boolean) from public, anon, authenticated;
revoke execute on function public.password_first_use(text, text, text, text, text, text, boolean) from public, anon, authenticated;
revoke execute on function public.password_change(uuid, uuid, text, text, text, boolean) from public, anon, authenticated;
revoke execute on function public.password_pin_check(uuid, text, text, text, boolean) from public, anon, authenticated;
revoke execute on function public.issue_temp_password(uuid, text, text, text, boolean) from public, anon, authenticated;
revoke execute on function public.password_states() from public, anon, authenticated;
revoke execute on function public.remove_my_pin(uuid, uuid, text, text, boolean) from public, anon, authenticated;
grant execute on function public.remove_my_pin(uuid, uuid, text, text, boolean) to service_role;
grant execute on function public.password_sign_in(text, text, text, text, boolean) to service_role;
grant execute on function public.password_first_use(text, text, text, text, text, text, boolean) to service_role;
grant execute on function public.password_change(uuid, uuid, text, text, text, boolean) to service_role;
grant execute on function public.password_pin_check(uuid, text, text, text, boolean) to service_role;
revoke execute on function public.password_pin_confirm(uuid, text) from public, anon, authenticated;
grant execute on function public.password_pin_confirm(uuid, text) to service_role;
grant execute on function public.issue_temp_password(uuid, text, text, text, boolean) to service_role;
grant execute on function public.password_states() to service_role;

revoke execute on function public.clear_pin(uuid) from public, anon;
revoke execute on function public.my_sign_in_ways() from public, anon;
revoke execute on function public.make_temp_password(uuid, text, text, text) from public, anon;
grant execute on function public.clear_pin(uuid) to authenticated;
grant execute on function public.my_sign_in_ways() to authenticated;
grant execute on function public.make_temp_password(uuid, text, text, text) to authenticated;
revoke execute on function public.unlock_sign_in(uuid, text) from public, anon;
grant execute on function public.unlock_sign_in(uuid, text) to authenticated;

-- Review fix A4: nothing in the app or the Edge Functions calls issue_setup_code any more (forgot-pin included), so a
-- signed-in caller can't either. The function itself goes in the later tidy (docs/handoffs/phase-27.md section 23).
revoke execute on function public.issue_setup_code(uuid, text) from authenticated;

-- Sign-in changes in the log (temporary passwords, own passwords chosen, PIN resets and removals, sign-ins unlocked)
-- are for general managers and the admin only (Karlos, 4 Dec 2026), in the database as well as on History. A
-- restrictive rule, so it only narrows "staff can read" (which keeps rows about the admin from everyone else). The
-- role is read once per query, as that rule does; action is compared as text because sign_in_unlocked is new in this
-- migration. Reads only: the write functions log as before, and Realtime follows the same rules.
create policy "sign-in changes for gm and admin" on public.task_log as restrictive for select to authenticated
  using (action::text not in ('temp_password', 'password_set', 'pin_reset', 'sign_in_unlocked')
         or (select private.my_role()) in ('gm', 'admin'));
