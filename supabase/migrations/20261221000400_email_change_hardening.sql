-- Phase 34, final review (docs/handoffs/phase-34.md): two small fixes to the own-email functions from
-- 20261221000200_reset_and_own_email.sql, which is already applied on the test copy, so they are re-created here.
-- Pure ASCII. Safe to run twice (create or replace only).
-- 1. email_change_confirm (L1): the statement that deletes other people's pending changes to the same address skips
--    any row another transaction holds (for update skip locked), so two people confirming the same new address at
--    once can't deadlock (each holds their own row, then waits on the other's after private.lock_staff()). A skipped
--    change is harmless: staff_emails.work_email is unique (20261128000000_work_emails.sql), so when that person
--    confirms, the insert fails with unique_violation and they get 'wrong' (their code is used up), the same as an
--    address taken since the code was sent.
-- 2. email_change_request and email_change_confirm (L3): the session check also needs the session's not_after to be
--    unset or in the future, as private.session_live() does, so a session past its time limit can't ask or confirm.
-- Nothing else changes: the bodies and comments are as 20261221000200 left them. create or replace keeps each
-- function's owner, grants (service_role only; not public, anon or authenticated), security definer and empty
-- search_path; supabase/tests/reset_and_own_email.test.sql checks all four after this migration.
-- Order: after 20261221000200 (it replaces two of its functions). It doesn't touch what 20261221000300 changes, so it
-- can go before or after that one; apply it with the first four, before the Edge Functions are deployed.
--
-- Rollback (one transaction): re-run the two create function statements for public.email_change_request and
-- public.email_change_confirm from 20261221000200_reset_and_own_email.sql as create or replace (grants stay), then
-- delete this migration's schema_migrations row.

-- Ask for a code to the new address (Profile; manage-staff email_change_send, which has checked the caller's token).
-- p_session is that token's session, checked here as well, so a session ended since manage-staff looked can't ask.
-- p_secret is their current password's peppered secret; p_email_hash and p_code_hash are the keyed hashes of the new
-- address (in the 'email_change_addr:' domain, never the 'email:' one) and of the code. Refused with words: the admin
-- (no email), anyone with no password of their own, a new address that isn't one, or the one they have. Outcome, with
-- the clean new address and the shop alarm:
--   'wrong': p_session isn't a live session of theirs (it exists and is not past its not_after). Not counted;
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
create or replace function public.email_change_request(p_staff uuid, p_session uuid, p_secret text, p_new_email text,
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
  if not exists (select 1 from auth.sessions s where s.id = p_session and s.user_id = p_staff
                   and (s.not_after is null or s.not_after > now())) then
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
--   'wrong': p_session isn't a live session of theirs (it exists and is not past its not_after; checked here, not
--     only by manage-staff). Not counted;
--   'too_many': a limit is reached. Not counted;
--   'ok': their live code, for an active login that isn't the admin, and the new address is still nobody's. The work
--     email changes and is held for 24 hours (self_set_at); their open sign-in or reset code goes;
--     other people's pending changes to the same address go (any that another transaction holds is skipped; see the
--     header); their other sessions and unused one-time sign-in links
--     end; staff_changed and email_changed are logged as their own. When there was an old address, manage-staff emails
--     it a notice: counted here as a 'send' (the shop's 50 a day), in the email-change domain (ip_hash
--     'email_change:<id>', email_hash 'old_email_notice', never an address hash), so it uses up no address's limits;
--   'wrong': anything else, an address taken since the code was sent included (the code is used up then; the reply is
--     the same, so a taken address never shows). Counted on 'staff:<id>'; a wrong code gets a try, and its 3rd deletes
--     it.
create or replace function public.email_change_confirm(p_staff uuid, p_session uuid, p_code_hash text, p_ip_hash text, p_ip_unknown boolean)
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
  if not exists (select 1 from auth.sessions s where s.id = p_session and s.user_id = p_staff
                   and (s.not_after is null or s.not_after > now())) then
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
  -- Skips a row another transaction holds (L1, see the header): waiting here, under private.lock_staff(), could deadlock.
  delete from private.email_changes where staff_id in (
    select c.staff_id from private.email_changes c
    where c.new_email = v_change.new_email and c.staff_id <> p_staff for update skip locked);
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
