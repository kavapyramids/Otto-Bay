-- Phase 34, slice 3 (docs/handoffs/phase-34.md, owner's decisions 2, 7, 8, 9 and 14): password reset by emailed code,
-- and changing your own work email by a code sent to the new address. Needs 20261221000150_reset_and_own_email_enum.sql
-- applied first. Pure ASCII. Not written to run twice.
-- 1. A code in private.sign_in_codes now has a purpose: 'sign_in' (as before) or 'reset' (Forgot password). Still one
--    live code a person: asking for either replaces the other. The two are kept apart twice: forgot-pin hashes them in
--    different domains, and each use function accepts only its own purpose. Asking for a reset code has the same
--    outcomes, limits, locks and rows (private.pin_reset_requests) as asking for a sign-in code, so reset codes add
--    nothing to the email budgets: private.code_request does both.
-- 2. public.password_reset_use: the code, then in one transaction the new password (their own; a first-time one goes),
--    every session and unused sign-in link ended, the code used up, the wrong tries on their work email and login
--    cleared, and a password_reset logged as their own. The PIN is kept.
-- 3. public.remove_password: a manager's Reset password for a person with a work email takes their own password away
--    and ends their sessions; the PIN is kept. They choose a new one with Forgot your password. make_temp_password no
--    longer takes 'reset'.
-- 4. Own work email: set_work_email refuses everyone's own (Profile does it). public.email_change_request (current
--    password, budgets) and public.email_change_confirm (the code sent to the new address) do it; the new address is
--    held for 24 hours (staff_emails.self_set_at, for everyone now) before it can get a sign-in or reset code.
-- 5. password_reset and email_changed join the sign-in changes only a general manager and the admin read.
-- Every new function is security definer with an empty search_path and explicit grants.
--
-- Lock order, kept by every function here and those they meet: an email change's advisory lock, then the person's
-- private.email_changes row, reset-link rows, sign-in code rows, private.pin_tries locks, private.staff_passwords rows,
-- then private.lock_staff(). (email_change_request takes its row last, but under the same advisory lock as
-- email_change_confirm, password_reset_use and remove_password, and set_work_email never waits on what it holds.)
--
-- Rollback (one transaction, after rolling back forgot-pin, manage-staff and the app): drop function
-- public.password_reset_request(text, text, text, boolean, text), public.password_reset_use(text, text, text, text, text,
-- boolean), public.remove_password(uuid, text), public.email_change_request(uuid, uuid, text, text, text, text, text,
-- boolean) and public.email_change_confirm(uuid, uuid, text, text, boolean); re-run, as create or replace,
-- sign_in_code_request and sign_in_code_use from 20261204000000_email_sign_in_code.sql, and make_temp_password and set_work_email from
-- 20261221000100_teams.sql; drop function private.code_request(text, text, text, text, boolean, text); drop table
-- private.email_changes; delete from private.pin_reset_requests where ip_hash like 'email_change:%'; delete from
-- private.sign_in_codes where purpose = 'reset'; alter table private.sign_in_codes drop column purpose; drop and
-- re-create the policy "sign-in changes for gm and admin" from 20261214000000_password_sign_in.sql; delete its
-- schema_migrations row. The two revokes just below stay.

-- Applied while people use the board: wait at most 5 seconds for a table lock, then fail (and apply again).
set local lock_timeout = '5s';

-- Slice 1 review fix: add_staff and set_staff_team read auth.uid(), so they are for a signed-in person only. Supabase's
-- per-schema defaults gave service_role execute on them when they were made; no Edge Function, script or test calls
-- them as service_role (manage-staff calls add_staff as the signed-in manager).
revoke execute on function public.add_staff(uuid, text, text, public.staff_role, public.staff_team) from service_role;
revoke execute on function public.set_staff_team(uuid, public.staff_team) from service_role;

-- 1. Codes with a purpose. -------------------------------------------------------------------------------------------
alter table private.sign_in_codes add column purpose text not null default 'sign_in'
  constraint sign_in_codes_purpose check (purpose in ('sign_in', 'reset'));

-- The body of 20261204000000_email_sign_in_code.sql's sign_in_code_request, with the purpose stored. Its comment there
-- holds for both purposes: the same outcomes, limits, locks and rows (except that the own-email change's rows, ip_hash
-- 'email_change:<id>', never count toward an address's limits here, so asking to take a colleague's address can't use
-- up their sign-in and reset codes; manage-staff also hashes those addresses in their own domain); the same eligibility (an active login with this
-- work email, not the admin, not deleted or banned, and not an email they set themselves in the last 24 hours); and a
-- live code for this email asked from another address blocks a new one, whichever purpose either has.
create function private.code_request(p_purpose text, p_email text, p_email_hash text, p_ip_hash text, p_ip_unknown boolean,
  p_code_hash text)
returns table (outcome text, email text, alarm boolean)
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_email text;
begin
  if p_purpose is null or p_purpose not in ('sign_in', 'reset') or p_email is null or p_email_hash is null
     or p_ip_hash is null or p_code_hash is null then
    raise exception 'A code request needs its purpose, the email, both hashes and the code hash.' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('pin_reset:ip:' || p_ip_hash, 0));
  perform pg_advisory_xact_lock(hashtextextended('pin_reset:email:' || p_email_hash, 0));
  delete from private.pin_reset_requests where at < now() - interval '1 day';
  if (select count(*) from private.pin_reset_requests r
      where r.email_hash = p_email_hash and r.ip_hash not like 'email_change:%' and r.at > now() - interval '1 hour') >= 3
     or ((select count(*) from private.pin_reset_requests r
          where r.email_hash = p_email_hash and r.ip_hash not like 'email_change:%' and r.outcome = 'send') >= 3
         and not private.ip_trusted(p_ip_hash, p_ip_unknown))
     or (select count(*) from private.pin_reset_requests r where r.ip_hash = p_ip_hash and r.at > now() - interval '15 minutes')
        >= (case when coalesce(p_ip_unknown, true) then 3 else 5 end) then
    return query select 'too_many'::text, null::text, false;
    return;
  end if;

  select s.id, e.work_email into v_id, v_email
  from public.staff_emails e
  join public.staff s on s.id = e.staff_id
  join auth.users u on u.id = s.id
  where e.work_email = lower(trim(p_email))
    and (e.self_set_at is null or e.self_set_at <= now() - interval '24 hours')
    and s.active and s.role <> 'admin' and u.deleted_at is null and (u.banned_until is null or u.banned_until <= now());
  if v_id is null or exists (
    select 1 from private.sign_in_codes c
    where c.staff_id = v_id and c.expires_at > now() and c.email_hash = p_email_hash and c.ip_hash <> p_ip_hash
  ) then
    insert into private.pin_reset_requests (ip_hash, email_hash, outcome) values (p_ip_hash, p_email_hash, 'none');
    return query select 'none'::text, null::text, false;
    return;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('pin_reset:daily', 0));
  if (select count(*) from private.pin_reset_requests r where r.outcome = 'send' and r.at > now() - interval '1 day') >= 50 then
    insert into private.pin_reset_requests (ip_hash, email_hash, outcome) values (p_ip_hash, p_email_hash, 'capped');
    return query select 'capped'::text, null::text,
      (select count(*) from private.pin_reset_requests r where r.outcome = 'capped' and r.at > now() - interval '1 day') = 1;
    return;
  end if;
  insert into private.pin_reset_requests (ip_hash, email_hash, outcome) values (p_ip_hash, p_email_hash, 'send');
  insert into private.sign_in_codes (staff_id, code_hash, email_hash, ip_hash, expires_at, purpose)
  values (v_id, p_code_hash, p_email_hash, p_ip_hash, now() + interval '10 minutes', p_purpose)
  on conflict (staff_id) do update set code_hash = excluded.code_hash, email_hash = excluded.email_hash,
    ip_hash = excluded.ip_hash, expires_at = excluded.expires_at, tries = 0, purpose = excluded.purpose;
  return query select 'send'::text, v_email, false;
end $$;

-- Same signature and grants as before; private.code_request does the work.
create or replace function public.sign_in_code_request(p_email text, p_email_hash text, p_ip_hash text, p_ip_unknown boolean, p_code_hash text)
returns table (outcome text, email text, alarm boolean)
language sql security definer set search_path = '' as $$
  select * from private.code_request('sign_in', p_email, p_email_hash, p_ip_hash, p_ip_unknown, p_code_hash);
$$;

-- Forgot password: ask for a reset code. Exactly sign_in_code_request, for a 'reset' code.
create function public.password_reset_request(p_email text, p_email_hash text, p_ip_hash text, p_ip_unknown boolean, p_code_hash text)
returns table (outcome text, email text, alarm boolean)
language sql security definer set search_path = '' as $$
  select * from private.code_request('reset', p_email, p_email_hash, p_ip_hash, p_ip_unknown, p_code_hash);
$$;

-- As 20261204000000_email_sign_in_code.sql, with one change: only a 'sign_in' code signs in.
create or replace function public.sign_in_code_use(p_email text, p_email_hash text, p_code_hash text, p_ip_hash text, p_ip_unknown boolean)
returns table (outcome text, email text, staff_id uuid)
language plpgsql security definer set search_path = '' as $$
declare
  v_unknown boolean := coalesce(p_ip_unknown, true);
  v_staff uuid;
  v_ok boolean;
  v_tries integer;
begin
  if p_email is null or p_email_hash is null or p_code_hash is null or p_ip_hash is null then
    raise exception 'sign_in_code_use needs the email and all three hashes.' using errcode = '22023';
  end if;
  if private.pin_tries_over(p_ip_hash, v_unknown, null, null) then
    return query select 'too_many'::text, null::text, null::uuid;
    return;
  end if;
  select c.staff_id,
         c.purpose = 'sign_in' and c.email_hash = p_email_hash and c.code_hash = p_code_hash and c.expires_at > now()
           and s.active and s.role <> 'admin' and u.deleted_at is null and (u.banned_until is null or u.banned_until <= now())
    into v_staff, v_ok
  from public.staff_emails e
  join private.sign_in_codes c on c.staff_id = e.staff_id
  join public.staff s on s.id = e.staff_id
  join auth.users u on u.id = e.staff_id
  where e.work_email = lower(trim(p_email))
  for update of c;
  perform private.pin_tries_lock(p_ip_hash, null, null);
  if private.pin_tries_over(p_ip_hash, v_unknown, null, null) then
    return query select 'too_many'::text, null::text, null::uuid;
    return;
  end if;
  if coalesce(v_ok, false) then
    delete from private.sign_in_codes c where c.staff_id = v_staff;
    insert into public.task_log (staff_id, action, target_staff_id) values (v_staff, 'code_sign_in', v_staff);
    return query select 'ok'::text, u.email::text, u.id from auth.users u where u.id = v_staff;
    return;
  end if;
  insert into private.pin_tries (ip_hash) values (p_ip_hash);
  if v_staff is not null then
    update private.sign_in_codes c set tries = c.tries + 1 where c.staff_id = v_staff returning c.tries into v_tries;
    if v_tries >= 3 then
      delete from private.sign_in_codes c where c.staff_id = v_staff;
    end if;
  end if;
  return query select 'wrong'::text, null::text, null::uuid;
end $$;

-- 2. Forgot password: use the reset code. ---------------------------------------------------------------------------
-- p_new_secret is the new password's peppered secret (passwordSecret); forgot-pin has checked the password rules. Same
-- limits as sign_in_code_use (the address's tries in private.pin_tries, the code's own 3 tries). Outcome, with the
-- login's Auth email and id on 'ok' (forgot-pin then signs them in on this device, as a code sign-in does):
--   'too_many': this address is over its limit. Not counted;
--   'ok': the person's live 'reset' code, sent to the work email typed, for an active login that isn't the admin,
--     deleted or banned. In this one transaction: the new password is stored as their own (a first-time password is
--     replaced, counts cleared), the code is used up, their pending own-email change and Forgot PIN links go, every session and unused
--     one-time sign-in link of theirs ends, the wrong tries on their work email and login come off, and a
--     password_reset is logged as their own. The PIN and the Auth password are not touched;
--   'wrong': anything else. Counted against the address; a code that exists gets a wrong try, and its 3rd deletes it.
-- The bcrypt hash of the new password is made before any lock, and only when the code looks right (as
-- password_first_use); the code is then checked again under its row lock and the address lock. The person's email
-- change lock and row are taken first, in the header's lock order.
create function public.password_reset_use(p_email text, p_email_hash text, p_code_hash text, p_new_secret text,
  p_ip_hash text, p_ip_unknown boolean)
returns table (outcome text, email text, staff_id uuid)
language plpgsql security definer set search_path = '' as $$
declare
  v_unknown boolean := coalesce(p_ip_unknown, true);
  v_staff uuid;
  v_ok boolean;
  v_tries integer;
  v_new_hash text;
begin
  if p_email is null or p_email_hash is null or p_code_hash is null or p_new_secret is null or p_ip_hash is null then
    raise exception 'password_reset_use needs the email, both hashes, the new secret and the address hash.' using errcode = '22023';
  end if;
  if private.pin_tries_over(p_ip_hash, v_unknown, null, null) then
    return query select 'too_many'::text, null::text, null::uuid;
    return;
  end if;
  select e.staff_id into v_staff from public.staff_emails e where e.work_email = lower(trim(p_email));
  if v_staff is not null then
    perform pg_advisory_xact_lock(hashtextextended('email_change:' || v_staff, 0));
    perform 1 from private.email_changes c where c.staff_id = v_staff for update;
    perform 1 from private.pin_reset_tokens t where t.staff_id = v_staff for update;
  end if;
  if exists (select 1 from private.sign_in_codes c join public.staff_emails e on e.staff_id = c.staff_id
             where e.work_email = lower(trim(p_email)) and c.purpose = 'reset' and c.email_hash = p_email_hash
               and c.code_hash = p_code_hash and c.expires_at > now()) then
    v_new_hash := extensions.crypt(p_new_secret, private.password_salt());
  end if;
  select c.staff_id,
         c.purpose = 'reset' and c.email_hash = p_email_hash and c.code_hash = p_code_hash and c.expires_at > now()
           and s.active and s.role <> 'admin' and u.deleted_at is null and (u.banned_until is null or u.banned_until <= now())
           and v_new_hash is not null
    into v_staff, v_ok
  from public.staff_emails e
  join private.sign_in_codes c on c.staff_id = e.staff_id
  join public.staff s on s.id = e.staff_id
  join auth.users u on u.id = e.staff_id
  where e.work_email = lower(trim(p_email))
  for update of c;
  perform private.pin_tries_lock(p_ip_hash, null, null);
  if private.pin_tries_over(p_ip_hash, v_unknown, null, null) then
    return query select 'too_many'::text, null::text, null::uuid;
    return;
  end if;
  if coalesce(v_ok, false) then
    delete from private.sign_in_codes c where c.staff_id = v_staff;
    delete from private.email_changes c where c.staff_id = v_staff;
    delete from private.pin_reset_tokens t where t.staff_id = v_staff;
    insert into private.staff_passwords (staff_id, hash, temporary) values (v_staff, v_new_hash, false)
    on conflict on constraint staff_passwords_pkey do update
      set hash = excluded.hash, temporary = false, wrong_tries = 0, taken_tries = 0, set_at = now();
    delete from auth.sessions s where s.user_id = v_staff;
    delete from auth.one_time_tokens o where o.user_id = v_staff;
    -- Skips rows another sign-in's clean-up holds, so it never waits while this holds the address lock.
    delete from private.pin_tries where id in (
      select t.id from private.pin_tries t where t.account_key in (p_email_hash, 'staff:' || v_staff) for update skip locked);
    insert into public.task_log (staff_id, action, target_staff_id) values (v_staff, 'password_reset', v_staff);
    return query select 'ok'::text, u.email::text, u.id from auth.users u where u.id = v_staff;
    return;
  end if;
  insert into private.pin_tries (ip_hash) values (p_ip_hash);
  if v_staff is not null then
    update private.sign_in_codes c set tries = c.tries + 1 where c.staff_id = v_staff returning c.tries into v_tries;
    if v_tries >= 3 then
      delete from private.sign_in_codes c where c.staff_id = v_staff;
    end if;
  end if;
  return query select 'wrong'::text, null::text, null::uuid;
end $$;

-- 3. A manager's Reset password (Staff page; manage-staff remove_password, as the signed-in manager). ---------------
-- For a person with a work email and a password of their own: the password goes, every session and unused one-time
-- sign-in link ends, their open code and pending own-email change go, the wrong tries on their work email (p_email_hash,
-- the keyed hash manage-staff makes) and login come off, and it is logged as the manager's password_reset. The PIN is
-- kept. Same
-- people as Make temporary password: someone the caller manages, active, not themselves, not the admin, not a feedback
-- reader (unless the caller is the admin).
create function public.remove_password(p_staff uuid, p_email_hash text) returns void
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
    if me.role = 'team_manager' then raise exception 'You can only change people in your own team.'; end if;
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

-- Make temporary password: as 20261221000100_teams.sql, without the 'reset' kind (Reset password is remove_password
-- now). 'new' and 'replace' are unchanged.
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
    if me.role = 'team_manager' then raise exception 'You can only change people in your own team.'; end if;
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

-- 4. Own work email. -------------------------------------------------------------------------------------------------
-- At most one pending change a person: the new address (clean, as staff_emails holds it), the keyed hash of the code
-- sent there, when it runs out (10 minutes) and its wrong tries (the 3rd deletes it). The budgets are counted in
-- private.pin_reset_requests (so every email sent is inside the shop's 50 a day) with ip_hash 'email_change:<id>' (never
-- a real address hash) and email_hash the new address's keyed hash in its own domain (manage-staff hashes
-- 'email_change_addr:' and the address, never 'email:'), so these rows never use up an address's own limits for
-- Forgot PIN links or sign-in and reset codes (and private.code_request leaves them out as well).
create table private.email_changes (
  staff_id uuid primary key references public.staff (id) on delete cascade,
  new_email text not null,
  code_hash text not null,
  expires_at timestamptz not null,
  tries integer not null default 0,
  requested_at timestamptz not null default now()
);
alter table private.email_changes enable row level security;
revoke all on private.email_changes from public, anon, authenticated, service_role;

-- Ask for a code to the new address (Profile; manage-staff email_change_send, which has checked the caller's token).
-- p_session is that token's session, checked here as well, so a session ended since manage-staff looked can't ask.
-- p_secret is their current password's peppered secret; p_email_hash and p_code_hash are the keyed hashes of the new
-- address (in the 'email_change_addr:' domain, never the 'email:' one) and of the code. Refused with words: the admin
-- (no email), anyone with no password of their own, a new address that isn't one, or the one they have. Outcome, with
-- the clean new address and the shop alarm:
--   'wrong': p_session isn't a live session of theirs. Not counted;
--   'too_many' / 'wrong': from private.password_check (the 'staff:<id>' limits and their password, as Change
--     password). Not counted here;
--   'busy': 3 asked in the last hour or 5 in the last day by this person, or 3 in the last day for this new address.
--     Not counted;
--   'capped': the shop's 50 emails a day are used. Counted; nothing stored or sent. alarm on the first of the day;
--   'taken': the address is someone else's. Counted as a 'send' (manage-staff really does email that address that
--     nothing was changed, so it is inside the shop's 50 a day and the 3 a day for that address, in the email-change
--     domain only); nothing stored, and any pending change of theirs goes, as a 'send' replaces it, so whether an
--     earlier code still works never tells them the address is taken; manage-staff's reply is the same as for 'send';
--   'send': counted; the code (10 minutes) replaces any pending change of theirs.
create function public.email_change_request(p_staff uuid, p_session uuid, p_secret text, p_new_email text,
  p_email_hash text, p_code_hash text, p_ip_hash text, p_ip_unknown boolean)
returns table (outcome text, email text, alarm boolean)
language plpgsql security definer set search_path = '' as $$
declare
  v_email text := private.clean_work_email(p_new_email);
  v_key text := 'email_change:' || p_staff;
  c record;
begin
  if p_staff is null or p_secret is null or p_email_hash is null or p_code_hash is null or p_ip_hash is null then
    raise exception 'email_change_request needs the login, the secret, both hashes and the address hash.' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_key, 0));
  if not exists (select 1 from auth.sessions s where s.id = p_session and s.user_id = p_staff) then
    return query select 'wrong'::text, null::text, false;
    return;
  end if;
  if exists (select 1 from public.staff s where s.id = p_staff and s.role = 'admin') then
    raise exception 'This login is managed by KP Enterprise.' using errcode = '42501';
  end if;
  if not exists (select 1 from private.staff_passwords p where p.staff_id = p_staff and not p.temporary) then
    raise exception 'Set a password first, or ask your manager.';
  end if;
  if v_email is null then
    raise exception 'That doesn''t look like an email address.';
  end if;
  if exists (select 1 from public.staff_emails e where e.staff_id = p_staff and e.work_email = v_email) then
    raise exception 'That''s already your work email.';
  end if;
  c := private.password_check(p_staff, p_secret, p_ip_hash, p_ip_unknown, null, null);
  if c.v_ok <> 'ok' then
    return query select c.v_ok, null::text, false;
    return;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('pin_reset:email:' || p_email_hash, 0));
  delete from private.pin_reset_requests where at < now() - interval '1 day';
  if (select count(*) from private.pin_reset_requests r where r.ip_hash = v_key and r.at > now() - interval '1 hour') >= 3
     or (select count(*) from private.pin_reset_requests r where r.ip_hash = v_key) >= 5
     or (select count(*) from private.pin_reset_requests r
         where r.email_hash = p_email_hash and r.ip_hash like 'email_change:%') >= 3 then
    return query select 'busy'::text, null::text, false;
    return;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('pin_reset:daily', 0));
  if (select count(*) from private.pin_reset_requests r where r.outcome = 'send' and r.at > now() - interval '1 day') >= 50 then
    insert into private.pin_reset_requests (ip_hash, email_hash, outcome) values (v_key, p_email_hash, 'capped');
    return query select 'capped'::text, null::text,
      (select count(*) from private.pin_reset_requests r where r.outcome = 'capped' and r.at > now() - interval '1 day') = 1;
    return;
  end if;
  insert into private.pin_reset_requests (ip_hash, email_hash, outcome) values (v_key, p_email_hash, 'send');
  if exists (select 1 from public.staff_emails e where e.work_email = v_email) then
    delete from private.email_changes where staff_id = p_staff;
    return query select 'taken'::text, v_email, false;
    return;
  end if;
  insert into private.email_changes (staff_id, new_email, code_hash, expires_at)
  values (p_staff, v_email, p_code_hash, now() + interval '10 minutes')
  on conflict (staff_id) do update set new_email = excluded.new_email, code_hash = excluded.code_hash,
    expires_at = excluded.expires_at, tries = 0, requested_at = now();
  return query select 'send'::text, v_email, false;
end $$;

-- Confirm with the code (manage-staff email_change_confirm). p_session is the caller's token's session, which stays.
-- Limits: the 'staff:<id>' tries in private.pin_tries (5 in 15 minutes, 50 a day) and the address's, and the code's
-- own 3 tries. Outcome, with the old and new address on 'ok':
--   'wrong': p_session isn't a live session of theirs (checked here, not only by manage-staff). Not counted;
--   'too_many': a limit is reached. Not counted;
--   'ok': their live code, for an active login that isn't the admin, and the new address is still nobody's. The work
--     email changes and is held for 24 hours (self_set_at); their open sign-in or reset code and reset links go;
--     other people's pending changes to the same address go; their other sessions and unused one-time sign-in links
--     end; staff_changed and email_changed are logged as their own. When there was an old address, manage-staff emails
--     it a notice: counted here as a 'send' (the shop's 50 a day), in the email-change domain (ip_hash
--     'email_change:<id>', email_hash 'old_email_notice', never an address hash), so it uses up no address's limits;
--   'wrong': anything else, an address taken since the code was sent included (the code is used up then; the reply is
--     the same, so a taken address never shows). Counted on 'staff:<id>'; a wrong code gets a try, and its 3rd deletes
--     it.
create function public.email_change_confirm(p_staff uuid, p_session uuid, p_code_hash text, p_ip_hash text, p_ip_unknown boolean)
returns table (outcome text, old_email text, new_email text)
language plpgsql security definer set search_path = '' as $$
declare
  v_unknown boolean := coalesce(p_ip_unknown, true);
  v_change private.email_changes;
  v_ok boolean;
  v_old text;
  v_tries integer;
begin
  if p_staff is null or p_code_hash is null or p_ip_hash is null then
    raise exception 'email_change_confirm needs the login, the code hash and the address hash.' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('email_change:' || p_staff, 0));
  if not exists (select 1 from auth.sessions s where s.id = p_session and s.user_id = p_staff) then
    return query select 'wrong'::text, null::text, null::text;
    return;
  end if;
  if private.pin_tries_over(p_ip_hash, v_unknown, null, p_staff) then
    return query select 'too_many'::text, null::text, null::text;
    return;
  end if;
  select * into v_change from private.email_changes c where c.staff_id = p_staff for update;
  v_ok := coalesce(v_change.code_hash = p_code_hash and v_change.expires_at > now(), false)
    and exists (select 1 from public.staff s where s.id = p_staff and s.active and s.role <> 'admin');
  if v_ok then
    perform 1 from private.pin_reset_tokens r where r.staff_id = p_staff for update;
    perform 1 from private.sign_in_codes c where c.staff_id = p_staff for update;
  end if;
  perform private.pin_tries_lock(p_ip_hash, null, p_staff);
  if private.pin_tries_over(p_ip_hash, v_unknown, null, p_staff) then
    return query select 'too_many'::text, null::text, null::text;
    return;
  end if;
  if not v_ok then
    insert into private.pin_tries (ip_hash, account_key) values (p_ip_hash, 'staff:' || p_staff);
    if v_change.staff_id is not null then
      update private.email_changes c set tries = c.tries + 1 where c.staff_id = p_staff returning c.tries into v_tries;
      if v_tries >= 3 then
        delete from private.email_changes c where c.staff_id = p_staff;
      end if;
    end if;
    return query select 'wrong'::text, null::text, null::text;
    return;
  end if;
  delete from private.email_changes c where c.staff_id = p_staff;
  delete from private.pin_reset_tokens r where r.staff_id = p_staff;
  delete from private.sign_in_codes c where c.staff_id = p_staff;
  perform private.lock_staff();
  select e.work_email into v_old from public.staff_emails e where e.staff_id = p_staff;
  begin
    insert into public.staff_emails (staff_id, work_email, self_set_at)
    values (p_staff, v_change.new_email, now())
    on conflict (staff_id) do update set work_email = excluded.work_email, self_set_at = excluded.self_set_at;
  exception when unique_violation then
    return query select 'wrong'::text, null::text, null::text;
    return;
  end;
  delete from private.email_changes c where c.new_email = v_change.new_email;
  delete from auth.sessions s where s.user_id = p_staff and s.id is distinct from p_session;
  delete from auth.one_time_tokens o where o.user_id = p_staff;
  insert into public.task_log (staff_id, action, target_staff_id) values
    (p_staff, 'staff_changed', p_staff), (p_staff, 'email_changed', p_staff);
  -- The notice always goes (it is a security notice), so this only counts it, without the shop cap's lock: taking that
  -- lock here, after the code rows, could deadlock with a code request. It also counts toward their own email-change asks.
  if v_old is not null then
    insert into private.pin_reset_requests (ip_hash, email_hash, outcome) values ('email_change:' || p_staff, 'old_email_notice', 'send');
  end if;
  return query select 'ok'::text, v_old, v_change.new_email;
end $$;

-- As 20261221000100_teams.sql, with two changes: nobody sets their own work email here (Profile does it, by a code
-- sent to the new address), and the person's pending email change goes, first, as the other clean-ups do. A manager
-- setting someone else's email clears any 24-hour hold, as before.
create or replace function public.set_work_email(p_staff uuid, p_email text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  t public.staff;
  v_email text := private.clean_work_email(p_email);
  v_old public.staff_emails;
begin
  if me.role not in ('manager', 'gm', 'admin', 'team_manager') then perform private.deny(); end if;
  -- The admin has no work email at all: it gets the admin refusal below (check_staff_change), as before.
  if p_staff = me.id and me.role <> 'admin' then
    raise exception 'Change your own work email on your Profile.';
  end if;
  -- The person's pending change, reset links and codes go first, before every staff row is locked (the lock order in
  -- the header). A refusal below rolls this back.
  delete from private.email_changes where staff_id = p_staff;
  delete from private.pin_reset_tokens where staff_id = p_staff;
  delete from private.sign_in_codes where staff_id = p_staff;
  perform private.lock_staff();
  me := private.caller();
  select * into t from public.staff where id = p_staff;
  if not found then raise exception 'Unknown staff member.'; end if;
  perform private.check_staff_change(me, t, t.role, t.active);
  -- ADVISOR DEFAULT (reader logins): only the admin changes a feedback reader's login. To undo, remove this line and the three under it.
  if me.role <> 'admin' and exists (select 1 from private.feedback_readers r where r.staff_id = t.id) then
    raise exception 'This login is managed by KP Enterprise.' using errcode = '42501';
  end if;
  select * into v_old from public.staff_emails where staff_id = p_staff;
  if v_email is null and v_old.work_email is not null and t.role <> 'admin'
     and not exists (select 1 from auth.users u where u.id = p_staff and private.has_pin(u.encrypted_password, u.raw_app_meta_data)) then
    raise exception '% signs in with this email. Give them a new one, don''t clear it.', t.name;
  end if;
  begin
    insert into public.staff_emails (staff_id, work_email, self_set_at)
    values (p_staff, v_email, null)
    on conflict (staff_id) do update set work_email = excluded.work_email, self_set_at = null;
  exception when unique_violation then
    raise exception 'Someone else already has that email.';
  end;
  insert into public.task_log (staff_id, action, target_staff_id) values (me.id, 'staff_changed', p_staff);
end $$;

-- 5. Who reads the new sign-in changes: as 20261214000000_password_sign_in.sql, with the two new actions.
drop policy "sign-in changes for gm and admin" on public.task_log;
create policy "sign-in changes for gm and admin" on public.task_log as restrictive for select to authenticated
  using (action::text not in ('temp_password', 'password_set', 'pin_reset', 'sign_in_unlocked', 'password_reset', 'email_changed')
         or (select private.my_role()) in ('gm', 'admin'));

-- 6. Grants. ---------------------------------------------------------------------------------------------------------
revoke execute on function private.code_request(text, text, text, text, boolean, text) from public, anon, authenticated, service_role;
revoke execute on function public.password_reset_request(text, text, text, boolean, text) from public, anon, authenticated;
revoke execute on function public.password_reset_use(text, text, text, text, text, boolean) from public, anon, authenticated;
revoke execute on function public.email_change_request(uuid, uuid, text, text, text, text, text, boolean) from public, anon, authenticated;
revoke execute on function public.email_change_confirm(uuid, uuid, text, text, boolean) from public, anon, authenticated;
grant execute on function public.password_reset_request(text, text, text, boolean, text) to service_role;
grant execute on function public.password_reset_use(text, text, text, text, text, boolean) to service_role;
grant execute on function public.email_change_request(uuid, uuid, text, text, text, text, text, boolean) to service_role;
grant execute on function public.email_change_confirm(uuid, uuid, text, text, boolean) to service_role;
revoke execute on function public.remove_password(uuid, text) from public, anon, service_role;
grant execute on function public.remove_password(uuid, text) to authenticated;
