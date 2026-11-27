-- Emailed one-time sign-in code (docs/handoffs/email-code-sign-in.md). On the sign-in screen a person asks for a
-- random 8-number code sent to their work email (10 minutes, single use, dead after 3 wrong tries) and signs in with it.
-- The forgot-pin Edge Function (service role) makes the code, emails it and sends only its keyed hash here; both
-- functions are for the service role only. The admin never gets a code.

-- Applied while people use the board: wait at most 5 seconds for a table lock, then fail (and apply again).
set local lock_timeout = '5s';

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
--     or a general manager changed it themselves in the last 24 hours, or the person has a live code asked from
--     another address (so an outsider can't keep replacing the code the owner is about to type);
--   'capped': counted, nothing stored: the shop has sent 50 reset emails and codes in the last day. alarm: true on the
--     first capped request of that day;
--   'send': counted; the code (p_code_hash, 10 minutes) replaces any earlier one. `email` is the work email as stored.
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
    where c.staff_id = v_id and c.expires_at > now() and c.ip_hash <> p_ip_hash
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
--     then finds nothing) and the address is recorded as one the person signed in from (private.pin_ok), as
--     pin_sign_in does. Other sessions are left alone;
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
    -- (The constraint by name: staff_id is also this function's output column.)
    insert into private.pin_ok as o (ip_hash, staff_id) values (p_ip_hash, v_staff)
    on conflict on constraint pin_ok_pkey do update set at = now();
    delete from private.pin_ok o where (o.ip_hash, o.staff_id) in (
      select p.ip_hash, p.staff_id from private.pin_ok p where p.at < now() - interval '30 days' for update skip locked);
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
