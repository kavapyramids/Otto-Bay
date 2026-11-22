-- Phase 10, task 7: PIN-only sign-in (Karlos, 22 Nov 2026). No list of names before sign-in: the pin-sign-in Edge
-- Function finds the one active login whose PIN matches (or checks the PIN of the one login with a given work email),
-- and manage-staff keeps every PIN unique.
-- A login's Supabase Auth password is not its PIN but base64url(HMAC-SHA-256(PIN_PEPPER, PIN)), made by the Edge
-- Functions with a secret the database never sees (pinPassword in supabase/functions/_shared/guard.ts), so a raw PIN
-- sent straight to Auth's own password sign-in never matches. Auth keeps only its bcrypt hash. These functions get that
-- derived value (p_password and the like) and compare it with the hashes (extensions.crypt); nothing here stores a PIN.
-- Changeover: logins set up before this still have the raw PIN as their password. While LEGACY_RAW_PINS is on in
-- guard.ts, the functions also send the raw PIN (the p_*_pin arguments, null once it's off) and a match on either form
-- counts; pin-sign-in then sets that login to the derived password. Drop the legacy arguments with that constant.
-- Every function here is for the Edge Functions (service role) only. A missing argument the Edge Function always
-- sends raises errcode 22023 (a bug, not a refusal to show anyone).

-- Failed PIN tries, for the rate limits (Edge Functions keep no memory between calls). Only a keyed hash (HMAC made
-- by the Edge Function) of the caller's address, the account the try was on (account_key: the keyed hash of the work
-- email tried, 'staff:<staff id>' for a Change PIN try, or null for a PIN-only try or a Forgot PIN reset), whether it
-- was a PIN-only try, and the time: no PIN, no IP, no email. Rows go after an hour.
create table private.pin_tries (
  id bigint generated always as identity primary key,
  ip_hash text not null,
  account_key text,
  pin_only boolean not null default false,
  at timestamptz not null default now()
);
create index pin_tries_ip_hash_at on private.pin_tries (ip_hash, at);
create index pin_tries_account_key_at on private.pin_tries (account_key, at) where account_key is not null;
create index pin_tries_pin_only_at on private.pin_tries (at) where pin_only;
create index pin_tries_at on private.pin_tries (at);
alter table private.pin_tries enable row level security;
revoke all on private.pin_tries from public, anon, authenticated;

-- The staff logins whose Auth hash matches the derived password p_password, or (changeover) the raw PIN p_legacy_pin,
-- with legacy true when only the raw form matched. Each value is hashed with each candidate's own bcrypt salt and
-- compared with that candidate's Auth hash. The candidates are picked first (materialized, so a login that is turned
-- off is never hashed on the sign-in path), then every candidate is hashed with both values (materialized again, so
-- neither compare is skipped), whichever (if any) matches, so the time taken depends on how many candidates there are,
-- never on the PIN. p_active_only: only logins that can sign in (sign-in); otherwise every staff login (keeping PINs
-- unique, so a login turned back on can't clash).
-- ponytail: one bcrypt compare per login (~50-100 ms each), and during the changeover two (p_legacy_pin set), so each
-- PIN-only try costs two compares per active login until LEGACY_RAW_PINS goes off, which halves it. Fine for a yard's
-- staff, slow past a few dozen logins.
create function private.pin_owners(p_password text, p_legacy_pin text, p_active_only boolean)
returns table (id uuid, legacy boolean)
language sql stable security definer set search_path = '' as $$
  with candidates as materialized (
    select s.id, u.encrypted_password as hash
    from public.staff s
    join auth.users u on u.id = s.id
    where u.deleted_at is null
      and u.encrypted_password like '$2%'
      and (not p_active_only or (s.active and (u.banned_until is null or u.banned_until <= now())))
  ), hashed as materialized (
    select c.id, c.hash,
      extensions.crypt(p_password, c.hash) as derived,
      case when p_legacy_pin is null then null else extensions.crypt(p_legacy_pin, c.hash) end as raw
    from candidates c
  )
  select h.id, h.derived <> h.hash from hashed h where h.derived = h.hash or h.raw = h.hash;
$$;

-- The hard limits on failed tries: true when one is reached. Also clears rows over an hour old.
--   Every try: 5 from this address in 15 minutes (3 for the one shared bucket of callers whose address couldn't be
--     read, p_ip_unknown).
--   With a work email (p_email_hash): 5 on that email from this address in 15 minutes, and 30 on that email from
--     anywhere in an hour. Not 5 from anywhere, so somebody who knows a work email can't lock its owner out with 5
--     tries. A successful Forgot PIN reset clears that email's tries (public.pin_reset_use).
--   Change PIN (p_staff): 5 for that person in 15 minutes from anywhere ('staff:<id>' in account_key).
-- Tries from one address, and on one account, take turns (advisory locks until the calling transaction ends, always
-- the address first), so a burst of tries at once can't all slip under a limit.
create function private.pin_tries_over(p_ip_hash text, p_ip_unknown boolean, p_email_hash text, p_staff uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_key text := coalesce(p_email_hash, 'staff:' || p_staff);
begin
  perform pg_advisory_xact_lock(hashtextextended('pin_tries:ip:' || coalesce(p_ip_hash, ''), 0));
  if v_key is not null then
    perform pg_advisory_xact_lock(hashtextextended('pin_tries:account:' || v_key, 0));
  end if;
  delete from private.pin_tries where at < now() - interval '1 hour';
  return (select count(*) from private.pin_tries where ip_hash = p_ip_hash and at > now() - interval '15 minutes')
           >= (case when p_ip_unknown then 3 else 5 end)
      or (p_email_hash is not null and (
            (select count(*) from private.pin_tries
             where account_key = p_email_hash and ip_hash = p_ip_hash and at > now() - interval '15 minutes') >= 5
         or (select count(*) from private.pin_tries where account_key = p_email_hash) >= 30))
      or (p_email_hash is null and p_staff is not null
          and (select count(*) from private.pin_tries where account_key = v_key and at > now() - interval '15 minutes') >= 5);
end $$;

-- Failed PIN-only tries in the last hour from every address. At 100, PIN-only sign-in closes until the count falls
-- back (an outsider can fill it, so it closes only the PIN-only way in: work email and PIN stays open, guarded by its
-- own limits). Email tries don't count towards it.
-- ponytail: the closing check isn't locked, so tries from many addresses at the same moment can pass 100 by a few.
create function private.pin_only_failures() returns bigint
language sql stable security definer set search_path = '' as $$
  select count(*) from private.pin_tries where pin_only and at > now() - interval '1 hour';
$$;

-- Sign-in, with the PIN alone (p_email null) or a work email and PIN. Outcome:
--   'ok' with the login's Auth email: exactly one active login has this PIN (or the login with this email does);
--   'wrong': none does, or the email is unknown, belongs to someone turned off, or isn't anyone's;
--   'shared': PIN only, and two or more logins have it, with their logins (never the PIN) in `email` for the
--     function's log, so Tracy or RJ can reset them. The caller gets the same reply as 'wrong';
--   'too_many': a hard limit (address, or email; see private.pin_tries_over) is reached (not counted);
--   'pin_only_closed': PIN only, and 100 PIN-only tries have failed in the last hour (not counted).
-- legacy: true with 'ok' when the login matched on its raw PIN (changeover); pin-sign-in then sets it to the derived
-- password. staff_id: the login, with 'ok'.
-- 'wrong' and 'shared' count as failed tries, against the address, the email hash (if any) and, for PIN only, the
-- PIN-only total. alarm: true on the failed try that takes the PIN-only total from below 100 to 100 or more (logged
-- once by the function). PIN-only failures are counted one at a time (an advisory lock until the transaction ends),
-- so two at once can't both miss the moment it reaches 100.
-- An unknown email still costs the same bcrypt compares (on a throwaway hash), so it takes as long as a wrong PIN.
create function public.pin_sign_in(p_password text, p_legacy_pin text, p_ip_hash text, p_ip_unknown boolean, p_email text default null, p_email_hash text default null)
returns table (outcome text, email text, alarm boolean, legacy boolean, staff_id uuid)
language plpgsql security definer set search_path = '' as $$
declare
  v_email text := nullif(lower(trim(coalesce(p_email, ''))), '');
  v_email_hash text := case when v_email is null then null else p_email_hash end;
  v_id uuid;
  v_hash text;
  v_before bigint;
  v_derived boolean;
  v_raw boolean;
  owners uuid[] := '{}';
  v_legacy boolean := false;
begin
  if p_ip_hash is null or p_password is null then
    raise exception 'pin_sign_in needs the address hash and the password.' using errcode = '22023';
  end if;
  if v_email is not null and v_email_hash is null then
    raise exception 'pin_sign_in needs the email hash with an email.' using errcode = '22023';
  end if;
  if private.pin_tries_over(p_ip_hash, coalesce(p_ip_unknown, true), v_email_hash, null) then
    return query select 'too_many'::text, null::text, false, false, null::uuid;
    return;
  end if;
  if v_email is null then
    if private.pin_only_failures() >= 100 then
      return query select 'pin_only_closed'::text, null::text, false, false, null::uuid;
      return;
    end if;
    select coalesce(array_agg(o.id), '{}'), coalesce(bool_or(o.legacy), false) into owners, v_legacy
    from private.pin_owners(p_password, p_legacy_pin, true) o;
  else
    select s.id, u.encrypted_password into v_id, v_hash
    from public.staff_emails e
    join public.staff s on s.id = e.staff_id
    join auth.users u on u.id = s.id
    where e.work_email = v_email
      and s.active and u.deleted_at is null and (u.banned_until is null or u.banned_until <= now())
      and u.encrypted_password like '$2%';
    if v_id is null then
      -- Same work as a real check: Supabase Auth hashes with bcrypt cost 10, and a known email gets one compare for
      -- each form sent.
      v_hash := extensions.gen_salt('bf', 10);
    end if;
    v_derived := extensions.crypt(p_password, v_hash) = v_hash;
    v_raw := case when p_legacy_pin is null then false else extensions.crypt(p_legacy_pin, v_hash) = v_hash end;
    if v_id is not null and (v_derived or v_raw) then
      owners := array[v_id];
      v_legacy := not v_derived;
    end if;
  end if;
  if cardinality(owners) = 1 then
    return query select 'ok'::text, u.email::text, false, v_legacy, u.id from auth.users u where u.id = owners[1];
    return;
  end if;
  if v_email is null then
    perform pg_advisory_xact_lock(hashtextextended('pin_tries:pin_only', 0));
    v_before := private.pin_only_failures();
  end if;
  insert into private.pin_tries (ip_hash, account_key, pin_only) values (p_ip_hash, v_email_hash, v_email is null);
  return query select
    (case when cardinality(owners) > 1 then 'shared' else 'wrong' end)::text,
    (select string_agg(s.login, ', ' order by s.login) from public.staff s where s.id = any (owners) and cardinality(owners) > 1),
    v_email is null and v_before < 100 and private.pin_only_failures() >= 100,
    false,
    null::uuid;
end $$;

-- Change PIN, for the signed-in person (p_staff, from their verified token). p_old and p_new are the derived passwords,
-- p_old_pin and p_new_pin the raw PINs (changeover only, else null). Outcome: 'ok', 'wrong' (their PIN now matches
-- neither form), 'taken' (another login has the new PIN in either form) or 'too_many' (5 failed tries from the
-- address, or for this person from anywhere, in 15 minutes). 'wrong' and 'taken' count as failed tries against the
-- address and the person: each "taken" confirms a PIN somebody uses. manage-staff sets the new PIN in Auth after 'ok'.
create function public.pin_change_check(p_staff uuid, p_old text, p_old_pin text, p_new text, p_new_pin text, p_ip_hash text, p_ip_unknown boolean) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if p_ip_hash is null or p_old is null or p_new is null then
    raise exception 'pin_change_check needs the address hash and both passwords.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.staff where id = p_staff and active) then
    raise exception 'This login is turned off. Ask Tracy or RJ.' using errcode = '42501';
  end if;
  if private.pin_tries_over(p_ip_hash, coalesce(p_ip_unknown, true), null, p_staff) then return 'too_many'; end if;
  if not exists (
    select 1 from auth.users u
    where u.id = p_staff and u.encrypted_password like '$2%'
      and (extensions.crypt(p_old, u.encrypted_password) = u.encrypted_password
        or (p_old_pin is not null and extensions.crypt(p_old_pin, u.encrypted_password) = u.encrypted_password))
  ) then
    insert into private.pin_tries (ip_hash, account_key) values (p_ip_hash, 'staff:' || p_staff);
    return 'wrong';
  end if;
  if exists (select 1 from private.pin_owners(p_new, p_new_pin, false) o where o.id <> p_staff) then
    insert into private.pin_tries (ip_hash, account_key) values (p_ip_hash, 'staff:' || p_staff);
    return 'taken';
  end if;
  return 'ok';
end $$;
-- For a new or reset PIN made by manage-staff: does any staff login already have it, in either form? p_password is the
-- derived password, p_pin the raw PIN (changeover only, else null).
create function public.pin_in_use(p_password text, p_pin text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_password is null then
    raise exception 'pin_in_use needs the password.' using errcode = '22023';
  end if;
  return exists (select 1 from private.pin_owners(p_password, p_pin, false));
end $$;

-- The old sign-in picker's list of names. Nothing uses it now, and staff names are no longer readable signed out.
drop function if exists public.sign_in_list();

revoke execute on function private.pin_owners(text, text, boolean) from public, anon, authenticated;
revoke execute on function private.pin_tries_over(text, boolean, text, uuid) from public, anon, authenticated;
revoke execute on function private.pin_only_failures() from public, anon, authenticated;
revoke execute on function public.pin_sign_in(text, text, text, boolean, text, text) from public, anon, authenticated;
revoke execute on function public.pin_change_check(uuid, text, text, text, text, text, boolean) from public, anon, authenticated;
revoke execute on function public.pin_in_use(text, text) from public, anon, authenticated;
grant execute on function public.pin_sign_in(text, text, text, boolean, text, text) to service_role;
grant execute on function public.pin_change_check(uuid, text, text, text, text, text, boolean) to service_role;
grant execute on function public.pin_in_use(text, text) to service_role;
