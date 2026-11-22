-- Phase 11: fixes from the security audit (docs/handoffs/phase-11.md, "Audit findings (22 Nov 2026)"). The finding
-- IDs are in the comments. Every function here replaces one from an earlier migration with the same arguments, so its
-- grants stay; only what changed is described.

-- M1. A token keeps working for up to an hour after its session is ended (a PIN reset, Change PIN, Forgot PIN, a
-- sign-out). Now every read policy (is_staff), every write (caller) and the photo policies (my_role) also need the
-- token's session to still exist. Tokens with no session_id claim (the service role, or a token made with the JWT
-- secret by hand) are judged as before: Supabase Auth puts session_id in every token it issues.
create function private.session_live() returns boolean
language sql stable security definer set search_path = '' as $$
  select (select auth.jwt() ->> 'session_id') is null
      or exists (select 1 from auth.sessions where id = (select auth.jwt() ->> 'session_id')::uuid);
$$;
revoke execute on function private.session_live() from public, anon, authenticated;

create or replace function private.caller() returns public.staff
language plpgsql stable security definer set search_path = '' as $$
declare
  me public.staff;
begin
  select * into me from public.staff where id = (select auth.uid());
  if not found or not private.session_live() then
    raise exception 'You are not signed in as a staff member.' using errcode = '42501';
  end if;
  if not me.active then
    raise exception 'This login is turned off. Ask Tracy or RJ.' using errcode = '42501';
  end if;
  return me;
end $$;

create or replace function private.is_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.staff where id = (select auth.uid()) and active) and private.session_live();
$$;

create or replace function private.my_role() returns public.staff_role
language sql stable security definer set search_path = '' as $$
  select role from public.staff where id = (select auth.uid()) and active and private.session_live();
$$;

-- H1 and M6: the per-address limit is 20 wrong tries in 15 minutes (not 5) for an address that has signed someone in
-- within 30 days (the yard's shared internet), so a few wrong PINs there don't lock the whole yard out. The shared
-- bucket for unreadable addresses stays at 3. Only the keyed address hash and the time of its last sign-in.
create table private.pin_ok (
  ip_hash text primary key,
  at timestamptz not null default now()
);
alter table private.pin_ok enable row level security;
revoke all on private.pin_ok from public, anon, authenticated;

-- Same limits as before, plus the trusted-address 20. PIN-only rows are now kept a day (for the daily PIN-only budget
-- below); every other row still goes after an hour.
create or replace function private.pin_tries_over(p_ip_hash text, p_ip_unknown boolean, p_email_hash text, p_staff uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_key text := coalesce(p_email_hash, 'staff:' || p_staff);
begin
  perform pg_advisory_xact_lock(hashtextextended('pin_tries:ip:' || coalesce(p_ip_hash, ''), 0));
  if v_key is not null then
    perform pg_advisory_xact_lock(hashtextextended('pin_tries:account:' || v_key, 0));
  end if;
  delete from private.pin_tries where at < now() - interval '1 day' or (not pin_only and at < now() - interval '1 hour');
  delete from private.pin_ok where at < now() - interval '30 days';
  return (select count(*) from private.pin_tries where ip_hash = p_ip_hash and at > now() - interval '15 minutes')
           >= (case when p_ip_unknown then 3
                    when exists (select 1 from private.pin_ok o where o.ip_hash = p_ip_hash) then 20
                    else 5 end)
      or (p_email_hash is not null and (
            (select count(*) from private.pin_tries
             where account_key = p_email_hash and ip_hash = p_ip_hash and at > now() - interval '15 minutes') >= 5
         or (select count(*) from private.pin_tries where account_key = p_email_hash and at > now() - interval '1 hour') >= 30))
      or (p_email_hash is null and p_staff is not null
          and (select count(*) from private.pin_tries where account_key = v_key and at > now() - interval '15 minutes') >= 5);
end $$;

-- H1. The PIN-only budget, shop-wide: closed at 30 failed PIN-only tries in the last hour or 150 in the last day (was
-- 100 an hour, about 2,400 guesses a day). Replaces private.pin_only_failures.
create function private.pin_only_closed() returns boolean
language sql stable security definer set search_path = '' as $$
  select (select count(*) from private.pin_tries where pin_only and at > now() - interval '1 hour') >= 30
      or (select count(*) from private.pin_tries where pin_only and at > now() - interval '1 day') >= 150;
$$;
revoke execute on function private.pin_only_closed() from public, anon, authenticated;

-- M2. A login whose password the PIN functions set (app_metadata.pin_hmac) never matches on the raw form: a person who
-- sets their own Auth password to a number through Auth itself doesn't get a PIN that skips the unique-PIN and
-- 8-number rules. The raw compare still runs for every candidate (its result is ignored for marked logins), so the
-- time taken still depends only on how many candidates there are.
create or replace function private.pin_owners(p_password text, p_legacy_pin text, p_active_only boolean)
returns table (id uuid, legacy boolean)
language sql stable security definer set search_path = '' as $$
  with candidates as materialized (
    select s.id, u.encrypted_password as hash, coalesce(u.raw_app_meta_data ->> 'pin_hmac' = 'true', false) as marked
    from public.staff s
    join auth.users u on u.id = s.id
    where u.deleted_at is null
      and u.encrypted_password like '$2%'
      and (not p_active_only or (s.active and (u.banned_until is null or u.banned_until <= now())))
  ), hashed as materialized (
    select c.id, c.hash, c.marked,
      extensions.crypt(p_password, c.hash) as derived,
      case when p_legacy_pin is null then null else extensions.crypt(p_legacy_pin, c.hash) end as raw
    from candidates c
  )
  select h.id, h.derived <> h.hash from hashed h where h.derived = h.hash or (h.raw = h.hash and not h.marked);
$$;

-- H1, M2, M5, M6. Changes from 20261129000000_pin_sign_in.sql:
--   PIN only: the budget is private.pin_only_closed, and the shop-wide lock is now taken before the final budget check
--     (it was taken only to count a failure), so a burst of tries from many addresses can't all pass the check at
--     once. The lock is taken after the bcrypt compares, not before: holding it through them made PIN-only sign-ins
--     take turns shop-wide (one to two seconds each), and 5 people signing in at once hit the API's 8-second cut-off
--     (proved on a local stack). A cheap unlocked check first skips the compares when it's already closed.
--   Work email: the raw form doesn't match a marked login (M2).
--   'ok' records the address as trusted for 30 days (M6, private.pin_ok).
--   alarm: true on the failed try that closes PIN-only sign-in.
create or replace function public.pin_sign_in(p_password text, p_legacy_pin text, p_ip_hash text, p_ip_unknown boolean, p_email text default null, p_email_hash text default null)
returns table (outcome text, email text, alarm boolean, legacy boolean, staff_id uuid)
language plpgsql security definer set search_path = '' as $$
declare
  v_email text := nullif(lower(trim(coalesce(p_email, ''))), '');
  v_email_hash text := case when v_email is null then null else p_email_hash end;
  v_id uuid;
  v_hash text;
  v_marked boolean := false;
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
    -- Closed already: answer at once, no bcrypt work.
    if private.pin_only_closed() then
      return query select 'pin_only_closed'::text, null::text, false, false, null::uuid;
      return;
    end if;
    select coalesce(array_agg(o.id), '{}'), coalesce(bool_or(o.legacy), false) into owners, v_legacy
    from private.pin_owners(p_password, p_legacy_pin, true) o;
    -- Then the outcome is decided under the shop-wide lock, held until this transaction ends: tries that were in
    -- flight when the budget filled get 'pin_only_closed' even on a right PIN, so no guess past the budget is ever
    -- answered or counted.
    perform pg_advisory_xact_lock(hashtextextended('pin_tries:pin_only', 0));
    if private.pin_only_closed() then
      return query select 'pin_only_closed'::text, null::text, false, false, null::uuid;
      return;
    end if;
  else
    select s.id, u.encrypted_password, coalesce(u.raw_app_meta_data ->> 'pin_hmac' = 'true', false) into v_id, v_hash, v_marked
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
    if v_id is not null and (v_derived or (v_raw and not v_marked)) then
      owners := array[v_id];
      v_legacy := not v_derived;
    end if;
  end if;
  if cardinality(owners) = 1 then
    insert into private.pin_ok (ip_hash) values (p_ip_hash) on conflict (ip_hash) do update set at = now();
    return query select 'ok'::text, u.email::text, false, v_legacy, u.id from auth.users u where u.id = owners[1];
    return;
  end if;
  insert into private.pin_tries (ip_hash, account_key, pin_only) values (p_ip_hash, v_email_hash, v_email is null);
  return query select
    (case when cardinality(owners) > 1 then 'shared' else 'wrong' end)::text,
    (select string_agg(s.login, ', ' order by s.login) from public.staff s where s.id = any (owners) and cardinality(owners) > 1),
    v_email is null and private.pin_only_closed(),
    false,
    null::uuid;
end $$;
drop function private.pin_only_failures();

-- M2. Change PIN: their PIN now matches on the raw form only if the PIN functions haven't marked the login.
create or replace function public.pin_change_check(p_staff uuid, p_old text, p_old_pin text, p_new text, p_new_pin text, p_ip_hash text, p_ip_unknown boolean) returns text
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
        or (p_old_pin is not null and not coalesce(u.raw_app_meta_data ->> 'pin_hmac' = 'true', false)
            and extensions.crypt(p_old_pin, u.encrypted_password) = u.encrypted_password))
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

-- M5. Forgot PIN: each link remembers the address it was asked from (null for links made before this).
alter table private.pin_reset_tokens add column ip_hash text;

-- M3. When a person last changed their own work email (null: set by someone else, or before this). For 24 hours after
-- that, Forgot PIN treats the email as nobody's (pin_reset_request), so an unlocked office screen can't be used to
-- point a manager's email at another inbox and take a new PIN without the old one. Only set_work_email writes it (no
-- table grants for writes; the read policy shows it only to the person and to Tracy and RJ).
alter table public.staff_emails add column self_set_at timestamptz;

-- M5 and M3. Changes from 20261130000000_forgot_pin.sql:
--   'too_many' also when 3 reset emails have gone to this work email in the last day (as well as the shop's 50),
--     except from an address that signed someone in within 30 days (private.pin_ok), so an outsider who knows the
--     email can't use up the owner's three; the hourly limit and the shop's 50 still apply there;
--   'none' (counted, nothing sent) when the person has a link under 5 minutes old asked from another address, so an
--     outsider can't keep cancelling the link the owner is about to use. From the same address a new link replaces it;
--   'none' too, the same as an unknown email, for 24 hours after the person changed their own work email (M3).
create or replace function public.pin_reset_request(p_email text, p_email_hash text, p_ip_hash text, p_ip_unknown boolean, p_token_hash text)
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
     or ((select count(*) from private.pin_reset_requests r where r.email_hash = p_email_hash and r.outcome = 'send') >= 3
         and not (not coalesce(p_ip_unknown, true)
                  and exists (select 1 from private.pin_ok o where o.ip_hash = p_ip_hash and o.at > now() - interval '30 days')))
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
    and s.active and u.deleted_at is null and (u.banned_until is null or u.banned_until <= now());
  if v_id is null or exists (
    select 1 from private.pin_reset_tokens t
    where t.staff_id = v_id and t.expires_at > now() + interval '25 minutes' and t.ip_hash is distinct from p_ip_hash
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
  delete from private.pin_reset_tokens t where t.staff_id = v_id;
  insert into private.pin_reset_tokens (token_hash, staff_id, email_hash, expires_at, ip_hash)
  values (p_token_hash, v_id, p_email_hash, now() + interval '30 minutes', p_ip_hash);
  return query select 'send'::text, v_email, false;
end $$;

-- Low (and M3). A changed work email voids that person's outstanding reset links, so a link sent to the old address
-- stops working. Tracy and RJ still set their own work email here (the Staff page is where they do it, their Profile
-- says to ask them, and RJ has nobody else to do it), so self stays allowed, but a changed own email is marked
-- (self_set_at) and Forgot PIN won't use it for 24 hours. Set by someone else, the mark is cleared.
create or replace function public.set_work_email(p_staff uuid, p_email text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  t public.staff;
  v_email text := private.clean_work_email(p_email);
  v_old public.staff_emails;
begin
  if me.role not in ('manager', 'gm') then perform private.deny(); end if;
  perform private.lock_staff();
  me := private.caller();
  select * into t from public.staff where id = p_staff;
  if not found then raise exception 'Unknown staff member.'; end if;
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
  delete from private.pin_reset_tokens where staff_id = p_staff;
  insert into public.task_log (staff_id, action, target_staff_id) values (me.id, 'staff_changed', p_staff);
end $$;

-- M3. Nobody resets their own PIN on the Staff page: an unlocked office tablet would be enough to take over a
-- manager's login. Change PIN (which needs the PIN now) is the way to change your own.
create or replace function public.log_pin_reset(p_staff uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  t public.staff;
begin
  if me.role not in ('manager', 'gm') then perform private.deny(); end if;
  perform private.lock_staff();
  me := private.caller();
  if me.role not in ('manager', 'gm') then perform private.deny(); end if;
  select * into t from public.staff where id = p_staff;
  if found and t.id = me.id then
    raise exception 'Use Change PIN on your Profile.';
  end if;
  if not found or not t.active then
    raise exception 'Only an active login can get a new PIN.';
  end if;
  if not private.outranks(me.role, t.role) then
    raise exception 'Only a general manager can reset a manager''s PIN.';
  end if;
  insert into public.task_log (staff_id, action, target_staff_id) values (me.id, 'pin_reset', p_staff);
end $$;

-- M4. A groomer uploads only into the folder of their own finished job, fewer than 3 files there, with the exact
-- <task id>/<random id>.jpg name the app makes. Was: any groomer, any folder, no limit.
-- ponytail: two uploads at the same instant can both see 2 files and make 4; add_task_photo still lists at most 3.
create function private.photo_upload_ok(p_name text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  v_task uuid;
begin
  if p_name is null or p_name !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$' then
    return false;
  end if;
  v_task := split_part(p_name, '/', 1)::uuid;
  return private.my_role() is not distinct from 'groomer'
    and exists (select 1 from public.tasks t where t.id = v_task and t.assigned_to = (select auth.uid()) and t.status = 'done')
    and (select count(*) from storage.objects o where o.bucket_id = 'job-photos' and o.name like v_task::text || '/%') < 3;
end $$;
revoke execute on function private.photo_upload_ok(text) from public, anon;
grant execute on function private.photo_upload_ok(text) to authenticated;

drop policy "the groomer uploads job photos" on storage.objects;
create policy "the groomer uploads job photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'job-photos' and private.photo_upload_ok(name));

-- M7. No table in public takes a direct write from the API roles (every write goes through a function that checks
-- the caller), and signed-out visitors read nothing. Signed-in staff keep select (row-level security decides what they
-- see). New tables and functions start the same way.
-- (MAINTAIN is Postgres 17's VACUUM, ANALYZE, REINDEX and LOCK TABLE right: not needed by the API roles either.)
revoke all on all tables in schema public from anon;
revoke insert, update, delete, truncate, references, trigger, maintain on all tables in schema public from authenticated;
alter default privileges for role postgres in schema public revoke all on tables from anon;
alter default privileges for role postgres in schema public revoke insert, update, delete, truncate, references, trigger, maintain on tables from authenticated;
alter default privileges for role postgres in schema public revoke execute on functions from anon;
-- Execute for everyone (PUBLIC) comes from the global default, which a per-schema one can't take away, so this one is
-- for every schema: a new function postgres makes runs only for the roles it is granted to (in public, authenticated
-- and service_role still are, by Supabase's own per-schema defaults; every private helper here already revokes it).
alter default privileges for role postgres revoke execute on functions from public;

-- H3. The demo switch. On (the default) while the board holds sample data; Karlos turns it off with SQL before Miles
-- uses the board for real: update private.settings set demo_mode = false;
create table private.settings (
  id boolean primary key default true check (id),
  demo_mode boolean not null default true
);
insert into private.settings default values;
alter table private.settings enable row level security;
revoke all on private.settings from public, anon, authenticated;

-- For the app: whether to show "Reset demo data" (null for anyone who isn't signed-in staff).
create function public.demo_mode() returns boolean
language sql stable security definer set search_path = '' as $$
  select s.demo_mode from private.settings s where (select private.is_staff());
$$;
revoke execute on function public.demo_mode() from public, anon;
grant execute on function public.demo_mode() to authenticated;

-- H3. RJ's reset refuses once demo mode is off. Otherwise the same as 20261127000000_more_groomers.sql.
create or replace function public.reset_demo() returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
begin
  if me.role <> 'gm' then perform private.deny(); end if;
  if not (select s.demo_mode from private.settings s) then
    raise exception 'Demo reset is off on this board.';
  end if;
  perform private.lock_staff();
  delete from public.task_log where target_staff_id is null;
  delete from public.tasks where true;
  delete from public.cars where true;
  update public.staff set shift_status = 'on_shift' where true;
  perform private.seed_cars();
  perform private.seed_tasks();
end $$;

-- H2. Supabase Auth's own password sign-in is refused for everyone: the app signs in only with one-time links made by
-- the PIN functions (verifyOtp with a token hash), so a password sign-in is always someone going round the robot check
-- and the PIN limits. Every other way a token is issued (the link, a refresh) gets its claims back unchanged.
-- Enabled as a Custom Access Token hook: locally in supabase/config.toml; on live in the dashboard (Authentication,
-- Hooks). Only Supabase Auth runs it.
grant usage on schema public to supabase_auth_admin;
create function public.refuse_password_sign_in(event jsonb) returns jsonb
language sql stable set search_path = '' as $$
  select case
    when event ->> 'authentication_method' = 'password'
      then jsonb_build_object('error', jsonb_build_object('http_code', 403, 'message', 'Sign in with your PIN on the sign-in screen.'))
    else jsonb_build_object('claims', event -> 'claims')
  end;
$$;
revoke execute on function public.refuse_password_sign_in(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.refuse_password_sign_in(jsonb) to supabase_auth_admin;

-- Low. The History page and the activity feed read task_log newest first.
create index task_log_at on public.task_log (at desc);
