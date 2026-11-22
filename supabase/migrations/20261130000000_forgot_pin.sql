-- Phase 10, task 3: Forgot PIN by work email (the forgot-pin Edge Function). A request with a known, active work email
-- stores a link token (only its SHA-256, made by the Edge Function, which emails the token itself) that lasts 30 minutes
-- and works once. Every function here is for the Edge Functions (service role) only.

-- Live link tokens: only the SHA-256 of each, whose login, the keyed hash of the work email it was asked for (so a
-- successful reset can clear that email's failed sign-in tries), when it runs out, and how many new PINs it was
-- refused as taken. A row goes when it's used, after its 3rd "taken", when the same person asks again (only the
-- newest link works), or once it's a day past its expiry. No email, no PIN.
create table private.pin_reset_tokens (
  token_hash text primary key,
  staff_id uuid not null references public.staff (id) on delete cascade,
  email_hash text not null,
  expires_at timestamptz not null,
  taken_count integer not null default 0
);
create index pin_reset_tokens_staff_id on private.pin_reset_tokens (staff_id);
alter table private.pin_reset_tokens enable row level security;
revoke all on private.pin_reset_tokens from public, anon, authenticated;

-- Forgot PIN requests, for the limits: keyed hashes (HMACs made by the Edge Function) of the caller's address and of
-- the work email asked about, what came of it ('send', 'none' or 'capped'), and the time. Known and unknown emails are
-- counted the same. Rows go after a day (the shop-wide cap counts a day of sent emails).
create table private.pin_reset_requests (
  id bigint generated always as identity primary key,
  ip_hash text not null,
  email_hash text not null,
  outcome text not null check (outcome in ('send', 'none', 'capped')),
  at timestamptz not null default now()
);
create index pin_reset_requests_ip_hash_at on private.pin_reset_requests (ip_hash, at);
create index pin_reset_requests_email_hash_at on private.pin_reset_requests (email_hash, at);
create index pin_reset_requests_at on private.pin_reset_requests (at) where outcome <> 'none';
alter table private.pin_reset_requests enable row level security;
revoke all on private.pin_reset_requests from public, anon, authenticated;

-- A Forgot PIN request. Outcome, with the email to send to and an alarm flag:
--   'too_many': 3 requests on this work email in the last hour (from anywhere), or 5 from this address in 15 minutes
--     (3 for the shared bucket of callers whose address couldn't be read). Not counted;
--   'send': counted; the email belongs to an active login, whose earlier links are voided and whose new one
--     (p_token_hash, 30 minutes) is stored. `email` is the work email as stored (the Edge Function emails that, never
--     the address as typed);
--   'none': counted; the email is nobody's, or belongs to someone turned off. Nothing is stored;
--   'capped': counted; 50 reset emails have gone out in the last 24 hours (the whole shop; Resend's free plan allows
--     100 a day), so nothing is stored or sent. alarm: true on the first capped request of those 24 hours (the
--     function logs one line).
-- The caller's reply is the same for all four. Requests from one address, and on one email, take turns, and so does
-- every request at the cap check (advisory locks until the transaction ends, in that order), so a burst can't all
-- slip under the limits.
create function public.pin_reset_request(p_email text, p_email_hash text, p_ip_hash text, p_ip_unknown boolean, p_token_hash text)
returns table (outcome text, email text, alarm boolean)
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_email text;
begin
  if p_email is null or p_email_hash is null or p_ip_hash is null or p_token_hash is null then
    raise exception 'pin_reset_request needs the email, both hashes and the token hash.' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('pin_reset:ip:' || p_ip_hash, 0));
  perform pg_advisory_xact_lock(hashtextextended('pin_reset:email:' || p_email_hash, 0));
  delete from private.pin_reset_requests where at < now() - interval '1 day';
  delete from private.pin_reset_tokens where expires_at < now() - interval '1 day';
  if (select count(*) from private.pin_reset_requests r where r.email_hash = p_email_hash and r.at > now() - interval '1 hour') >= 3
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
    and s.active and u.deleted_at is null and (u.banned_until is null or u.banned_until <= now());
  if v_id is null then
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
  delete from private.pin_reset_tokens t where t.staff_id = v_id;
  insert into private.pin_reset_tokens (token_hash, staff_id, email_hash, expires_at)
  values (p_token_hash, v_id, p_email_hash, now() + interval '30 minutes');
  return query select 'send'::text, v_email, false;
end $$;

-- A reset from the link. Outcome, with the login for 'ok':
--   'too_many': the address has 5 failed PIN tries in 15 minutes (3 for unknown addresses), the same count as sign-in
--     and Change PIN (private.pin_tries). Not counted;
--   'expired': no live link has this hash (expired, used, voided by a newer one, or never made), or the login is now
--     turned off. Counted as a failed try;
--   'taken': another login has the new PIN (p_new_password, the derived password, or during the changeover p_new_pin,
--     the raw PIN; null once that's over). Counted (each "taken" confirms a PIN somebody uses); the link still works;
--   'used_up': the same, for the link's 3rd "taken": the link is deleted, so one link can confirm at most 3 PINs
--     (and a person can get at most 3 links an hour). Counted. The count and the delete happen under the row lock
--     taken by the check, so two tries at once can't both slip under it;
--   'ok': the link is used up (deleted, with any others for the same person, in this transaction, so a second try with
--     it fails even at the same moment: the row lock makes it wait, then finds nothing), the failed sign-in tries on the
--     work email the link was sent to are cleared (the owner has proved it's theirs), and the reset is logged as the
--     person's own PIN reset. The Edge Function then sets the PIN in Auth and ends their sessions.
-- Failed tries here are counted against the address only (pin_only stays false), never towards the 100 an hour that
-- close PIN-only sign-in for everyone, so one person can't close it with resets.
create function public.pin_reset_use(p_token_hash text, p_new_password text, p_new_pin text, p_ip_hash text, p_ip_unknown boolean)
returns table (outcome text, staff_id uuid)
language plpgsql security definer set search_path = '' as $$
declare
  v_staff uuid;
  v_email_hash text;
  v_taken integer;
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
    and s.active and u.deleted_at is null and (u.banned_until is null or u.banned_until <= now())
  for update of t;
  if v_staff is null then
    insert into private.pin_tries (ip_hash) values (p_ip_hash);
    return query select 'expired'::text, null::uuid;
    return;
  end if;
  if exists (select 1 from private.pin_owners(p_new_password, p_new_pin, false) o where o.id <> v_staff) then
    insert into private.pin_tries (ip_hash) values (p_ip_hash);
    update private.pin_reset_tokens t set taken_count = t.taken_count + 1
    where t.token_hash = p_token_hash
    returning t.taken_count into v_taken;
    if v_taken >= 3 then
      delete from private.pin_reset_tokens t where t.token_hash = p_token_hash;
      return query select 'used_up'::text, null::uuid;
      return;
    end if;
    return query select 'taken'::text, null::uuid;
    return;
  end if;
  delete from private.pin_reset_tokens where pin_reset_tokens.staff_id = v_staff;
  delete from private.pin_tries where account_key = v_email_hash;
  -- Their own reset, like a manager's (log_pin_reset): the person and the login are the same.
  insert into public.task_log (staff_id, action, target_staff_id) values (v_staff, 'pin_reset', v_staff);
  return query select 'ok'::text, v_staff;
end $$;

revoke execute on function public.pin_reset_request(text, text, text, boolean, text) from public, anon, authenticated;
revoke execute on function public.pin_reset_use(text, text, text, text, boolean) from public, anon, authenticated;
grant execute on function public.pin_reset_request(text, text, text, boolean, text) to service_role;
grant execute on function public.pin_reset_use(text, text, text, text, boolean) to service_role;
