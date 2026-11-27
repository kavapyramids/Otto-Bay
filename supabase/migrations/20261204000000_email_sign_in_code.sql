-- Emailed one-time sign-in code (docs/handoffs/email-code-sign-in.md). On the sign-in screen a person asks for a
-- random 8-number code sent to their work email (10 minutes, single use, dead after 3 wrong tries) and signs in with it.
-- The forgot-pin Edge Function (service role) makes the code, emails it and sends only its keyed hash here; both
-- functions are for the service role only. The admin never gets a code.

-- Applied while people use the board: wait at most 5 seconds for a table lock, then fail (and apply again).
set local lock_timeout = '5s';

-- Every code sign-in is logged as the person's own (staff_id and target_staff_id both them), so a work email pointed at
-- someone else's inbox can't be used to sign in as them without a trace. Added in this same file: the value is only used
-- inside a function body at run time, which Postgres allows in the transaction that adds it (Phase 13 split its enum
-- add into its own file because it used the value while the migration ran).
alter type public.log_action add value if not exists 'code_sign_in';

-- At most one live code per person: the keyed hashes of the code, of the work email it was sent to (so a changed work
-- email voids it) and of the address it was asked from, when it runs out, and its wrong tries. No code, no email.
create table private.sign_in_codes (
  staff_id uuid primary key references public.staff (id) on delete cascade,
  code_hash text not null,
  email_hash text not null,
  ip_hash text not null,
  expires_at timestamptz not null,
  tries integer not null default 0
);
alter table private.sign_in_codes enable row level security;
revoke all on private.sign_in_codes from public, anon, authenticated;

-- Ask for a code. Same outcomes, limits and locks as public.pin_reset_request (20261203000100_admin_role.sql), and the
-- same rows in private.pin_reset_requests, so codes and reset links share one budget:
--   'too_many': 3 requests on this work email in the last hour, or 3 sent to it in the last day from an address that
--     isn't trusted (private.ip_trusted), or 5 from this address in 15 minutes (3 for the unknown-address bucket).
--     Not counted;
--   'none': counted, nothing stored: the email is nobody's, or the login is turned off, an admin, deleted or banned,
--     or a general manager changed it themselves in the last 24 hours, or the person has a live code for this same
--     work email asked from another address (so an outsider can't keep replacing the code the owner is about to type;
--     a code for an email since changed doesn't block the new one);
--   'capped': counted, nothing stored: the shop has sent 50 reset emails and codes in the last day. alarm: true on the
--     first capped request of that day;
--   'send': counted; the code (p_code_hash, 10 minutes) replaces any earlier one. `email` is the work email as stored.
--     The 10 minutes must match CODE_MINUTES in supabase/functions/forgot-pin/logic.ts (the email and the screen say it).
create function public.sign_in_code_request(p_email text, p_email_hash text, p_ip_hash text, p_ip_unknown boolean, p_code_hash text)
returns table (outcome text, email text, alarm boolean)
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_email text;
begin
  if p_email is null or p_email_hash is null or p_ip_hash is null or p_code_hash is null then
    raise exception 'sign_in_code_request needs the email, both hashes and the code hash.' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('pin_reset:ip:' || p_ip_hash, 0));
  perform pg_advisory_xact_lock(hashtextextended('pin_reset:email:' || p_email_hash, 0));
  delete from private.pin_reset_requests where at < now() - interval '1 day';
  if (select count(*) from private.pin_reset_requests r where r.email_hash = p_email_hash and r.at > now() - interval '1 hour') >= 3
     or ((select count(*) from private.pin_reset_requests r where r.email_hash = p_email_hash and r.outcome = 'send') >= 3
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
  insert into private.sign_in_codes (staff_id, code_hash, email_hash, ip_hash, expires_at)
  values (v_id, p_code_hash, p_email_hash, p_ip_hash, now() + interval '10 minutes')
  on conflict (staff_id) do update set code_hash = excluded.code_hash, email_hash = excluded.email_hash,
    ip_hash = excluded.ip_hash, expires_at = excluded.expires_at, tries = 0;
  return query select 'send'::text, v_email, false;
end $$;

-- Sign in with a code. Outcome, with the login's Auth email (for the one-time link) and id on 'ok':
--   'too_many': this address has 5 failed tries in 15 minutes (20 if trusted, 3 for the unknown bucket), counted
--     together with PIN tries (private.pin_tries). Not counted. The per-email PIN lock isn't checked: the code's own
--     3 tries cover the email;
--   'ok': the code is the person's live one, sent to the work email typed (same hash), and the login is still active,
--     not an admin, not deleted or banned. The code is deleted (a second use at the same moment waits on the row lock,
--     then finds nothing) and a code_sign_in row is logged for the person. The address is not recorded in
--     private.pin_ok: only PIN sign-ins make an address trusted. Other sessions are left alone;
--   'wrong': anything else (wrong, expired or no code, unknown email, an ineligible login). Counted against the address;
--     a code that exists gets a wrong try, and its 3rd deletes it.
-- Checked once without a lock, then decided under the code's row lock and the address lock, like pin_reset_use.
create function public.sign_in_code_use(p_email text, p_email_hash text, p_code_hash text, p_ip_hash text, p_ip_unknown boolean)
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
         c.email_hash = p_email_hash and c.code_hash = p_code_hash and c.expires_at > now()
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

revoke execute on function public.sign_in_code_request(text, text, text, boolean, text) from public, anon, authenticated;
revoke execute on function public.sign_in_code_use(text, text, text, text, boolean) from public, anon, authenticated;
grant execute on function public.sign_in_code_request(text, text, text, boolean, text) to service_role;
grant execute on function public.sign_in_code_use(text, text, text, text, boolean) to service_role;

-- Open codes are cancelled by the same clean-up steps that cancel reset links. Each body below is its latest one
-- (20261203000100_admin_role.sql) with only the sign_in_codes lines added. In the three a manager calls, the delete
-- comes before private.lock_staff(), for the same deadlock reason as the reset links in set_work_email: a code being
-- used holds its row and then needs a share lock on the staff row (its code_sign_in log row).
-- Turning a login off (or on again) cancels its code.
create or replace function public.set_staff_active(p_staff uuid, p_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  t public.staff;
begin
  if me.role not in ('manager', 'gm', 'admin') then perform private.deny(); end if;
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

-- A work email change cancels the code, even one changed and changed back (A to B to A).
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
  select * into v_old from public.staff_emails where staff_id = p_staff;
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

-- A PIN reset on the Staff page cancels the code.
create or replace function public.log_pin_reset(p_staff uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  t public.staff;
begin
  if me.role not in ('manager', 'gm', 'admin') then perform private.deny(); end if;
  delete from private.sign_in_codes where staff_id = p_staff;
  perform private.lock_staff();
  me := private.caller();
  if me.role not in ('manager', 'gm', 'admin') then perform private.deny(); end if;
  select * into t from public.staff where id = p_staff;
  if found and t.id = me.id then
    raise exception 'Use Change PIN on your Profile.';
  end if;
  if not found or not t.active then
    raise exception 'Only an active login can get a new PIN.';
  end if;
  if t.role = 'admin' then
    raise exception 'This login is managed by KP Enterprise.' using errcode = '42501';
  end if;
  if not private.outranks(me.role, t.role) then
    raise exception 'Only a general manager can reset a manager''s PIN.';
  end if;
  insert into public.task_log (staff_id, action, target_staff_id) values (me.id, 'pin_reset', p_staff);
end $$;

-- A Forgot PIN reset cancels the code.
create or replace function public.pin_reset_use(p_token_hash text, p_new_password text, p_new_pin text, p_ip_hash text, p_ip_unknown boolean)
returns table (outcome text, staff_id uuid)
language plpgsql security definer set search_path = '' as $$
declare
  v_staff uuid;
  v_email_hash text;
  v_taken boolean := false;
  v_count integer;
begin
  if p_ip_hash is null or p_new_password is null then
    raise exception 'pin_reset_use needs the address hash and the password.' using errcode = '22023';
  end if;
  if private.pin_tries_over(p_ip_hash, coalesce(p_ip_unknown, true), null, null) then
    return query select 'too_many'::text, null::uuid;
    return;
  end if;
  select t.staff_id, t.email_hash into v_staff, v_email_hash
  from private.pin_reset_tokens t
  join public.staff s on s.id = t.staff_id
  join auth.users u on u.id = s.id
  where t.token_hash = p_token_hash and t.expires_at > now()
    and s.active and s.role <> 'admin' and u.deleted_at is null and (u.banned_until is null or u.banned_until <= now())
  for update of t;
  if v_staff is not null then
    -- The person's open sign-in code is locked now, before the address lock, in the same order sign_in_code_use takes
    -- them, and deleted below when the reset goes through.
    perform 1 from private.sign_in_codes c where c.staff_id = v_staff for update;
    v_taken := exists (select 1 from private.pin_owners(p_new_password, p_new_pin, false) o where o.id <> v_staff);
  end if;
  perform private.pin_tries_lock(p_ip_hash, null, null);
  if private.pin_tries_over(p_ip_hash, coalesce(p_ip_unknown, true), null, null) then
    return query select 'too_many'::text, null::uuid;
    return;
  end if;
  if v_staff is null then
    insert into private.pin_tries (ip_hash) values (p_ip_hash);
    return query select 'expired'::text, null::uuid;
    return;
  end if;
  if v_taken then
    insert into private.pin_tries (ip_hash) values (p_ip_hash);
    update private.pin_reset_tokens t set taken_count = t.taken_count + 1
    where t.token_hash = p_token_hash
    returning t.taken_count into v_count;
    if v_count >= 3 then
      delete from private.pin_reset_tokens t where t.token_hash = p_token_hash;
      return query select 'used_up'::text, null::uuid;
      return;
    end if;
    return query select 'taken'::text, null::uuid;
    return;
  end if;
  delete from private.pin_reset_tokens where pin_reset_tokens.staff_id = v_staff;
  delete from private.sign_in_codes c where c.staff_id = v_staff;
  -- Skips rows another sign-in's clean-up holds, so it never waits while this holds the address lock.
  delete from private.pin_tries where id in (
    select id from private.pin_tries where account_key = v_email_hash for update skip locked);
  -- Their own reset, like a manager's (log_pin_reset): the person and the login are the same.
  insert into public.task_log (staff_id, action, target_staff_id) values (v_staff, 'pin_reset', v_staff);
  return query select 'ok'::text, v_staff;
end $$;
