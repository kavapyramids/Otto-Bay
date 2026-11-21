-- Phase 10, task 7: PIN-only sign-in (Karlos, 22 Nov 2026). No list of names before sign-in: the pin-sign-in Edge
-- Function finds the one active login whose PIN matches (or checks the PIN of the one login with a given work email),
-- and manage-staff keeps every PIN unique.
-- PINs stay hashed by Supabase Auth (bcrypt in auth.users.encrypted_password). These functions only compare a PIN
-- with those hashes (extensions.crypt); no PIN, reversible PIN or fast hash of one is stored anywhere.
-- Every function here is for the Edge Functions (service role) only.

-- Failed PIN tries, for the rate limits (Edge Functions keep no memory between calls). Only keyed hashes (HMACs made
-- by the Edge Function) of the caller's IP and of the work email tried, if any, and the time: no PIN, no IP, no email,
-- no login. Rows go after an hour.
create table private.pin_tries (
  id bigint generated always as identity primary key,
  ip_hash text not null,
  email_hash text,
  at timestamptz not null default now()
);
create index pin_tries_ip_hash_at on private.pin_tries (ip_hash, at);
create index pin_tries_email_hash_at on private.pin_tries (email_hash, at) where email_hash is not null;
create index pin_tries_at on private.pin_tries (at);
alter table private.pin_tries enable row level security;
revoke all on private.pin_tries from public, anon, authenticated;

-- The staff logins whose Auth hash matches p_pin. Every candidate login is compared, whichever (if any) matches, so
-- the time taken says nothing about the PIN. p_active_only: only logins that can sign in (sign-in); otherwise every
-- staff login (keeping PINs unique, so a login turned back on can't clash).
-- ponytail: one bcrypt compare per login (~50-100 ms each); fine for a yard's staff, slow past a few dozen logins.
create function private.pin_owners(p_pin text, p_active_only boolean) returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(s.id), '{}')
  from public.staff s
  join auth.users u on u.id = s.id
  where u.deleted_at is null
    and u.encrypted_password like '$2%'
    and (not p_active_only or (s.active and (u.banned_until is null or u.banned_until <= now())))
    and extensions.crypt(p_pin, u.encrypted_password) = u.encrypted_password;
$$;

-- True when there have been too many failed tries: 5 from this IP in 15 minutes, or 5 on this work email in 15
-- minutes from anywhere (so one account can't be hammered from many addresses). Also clears rows over an hour old.
-- Tries from one IP, and on one email, take turns (advisory locks until the calling transaction ends, always IP
-- first), so a burst of tries at once can't all slip under the limit.
-- There is deliberately no hard limit across all addresses: anyone could fill it and lock the whole yard out. Every
-- try already needs a fresh robot check; pin_sign_in raises an alarm (in the function's logs) at 100 an hour instead.
create function private.pin_tries_over(p_ip_hash text, p_email_hash text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('pin_tries:ip:' || coalesce(p_ip_hash, ''), 0));
  if p_email_hash is not null then
    perform pg_advisory_xact_lock(hashtextextended('pin_tries:email:' || p_email_hash, 0));
  end if;
  delete from private.pin_tries where at < now() - interval '1 hour';
  return (select count(*) from private.pin_tries where ip_hash = p_ip_hash and at > now() - interval '15 minutes') >= 5
      or (p_email_hash is not null
          and (select count(*) from private.pin_tries where email_hash = p_email_hash and at > now() - interval '15 minutes') >= 5);
end $$;

-- Sign-in, with the PIN alone (p_email null) or a work email and PIN. Outcome:
--   'ok' with the login's Auth email: exactly one active login has this PIN (or the login with this email does);
--   'wrong': none does, or the email is unknown, belongs to someone turned off, or isn't anyone's;
--   'shared': PIN only, and two or more logins have it, with their logins (never the PIN) in `email` for the
--     function's log, so Tracy or RJ can reset them. The caller gets the same reply as 'wrong';
--   'too_many': rate limited (not counted).
-- 'wrong' and 'shared' count as failed tries, against the IP and the email hash (if any).
-- alarm: 100 or more failed tries in the last hour from everywhere (logged, never a lockout).
-- An unknown email still costs one bcrypt compare (on a throwaway hash), so it takes as long as a wrong PIN.
create function public.pin_sign_in(p_pin text, p_ip_hash text, p_email text default null, p_email_hash text default null)
returns table (outcome text, email text, alarm boolean)
language plpgsql security definer set search_path = '' as $$
declare
  v_email text := nullif(lower(trim(coalesce(p_email, ''))), '');
  v_email_hash text := case when v_email is null then null else p_email_hash end;
  v_id uuid;
  v_hash text;
  owners uuid[] := '{}';
begin
  if v_email is not null and v_email_hash is null then
    raise exception 'pin_sign_in needs the email hash with an email.';
  end if;
  if private.pin_tries_over(p_ip_hash, v_email_hash) then
    return query select 'too_many'::text, null::text, false;
    return;
  end if;
  if v_email is null then
    owners := private.pin_owners(p_pin, true);
  else
    select s.id, u.encrypted_password into v_id, v_hash
    from public.staff_emails e
    join public.staff s on s.id = e.staff_id
    join auth.users u on u.id = s.id
    where e.work_email = v_email
      and s.active and u.deleted_at is null and (u.banned_until is null or u.banned_until <= now())
      and u.encrypted_password like '$2%';
    if v_id is null then
      -- Same work as a real compare: Supabase Auth hashes with bcrypt cost 10.
      perform extensions.crypt(p_pin, extensions.gen_salt('bf', 10));
    elsif extensions.crypt(p_pin, v_hash) = v_hash then
      owners := array[v_id];
    end if;
  end if;
  if cardinality(owners) = 1 then
    return query select 'ok'::text, u.email::text, false from auth.users u where u.id = owners[1];
    return;
  end if;
  insert into private.pin_tries (ip_hash, email_hash) values (p_ip_hash, v_email_hash);
  return query select
    (case when cardinality(owners) > 1 then 'shared' else 'wrong' end)::text,
    (select string_agg(s.login, ', ' order by s.login) from public.staff s where s.id = any (owners) and cardinality(owners) > 1),
    (select count(*) from private.pin_tries) >= 100;
end $$;

-- Change PIN, for the signed-in person (p_staff, from their verified token). Outcome: 'ok', 'wrong' (their PIN now
-- doesn't match), 'taken' (another login has the new PIN) or 'too_many'. 'wrong' and 'taken' count as failed
-- tries: each "taken" confirms a PIN somebody uses. manage-staff sets the new PIN in Auth after 'ok'.
create function public.pin_change_check(p_staff uuid, p_old text, p_new text, p_ip_hash text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.staff where id = p_staff and active) then
    raise exception 'This login is turned off. Ask Tracy or RJ.' using errcode = '42501';
  end if;
  if private.pin_tries_over(p_ip_hash, null) then return 'too_many'; end if;
  if not exists (
    select 1 from auth.users u
    where u.id = p_staff and u.encrypted_password like '$2%' and extensions.crypt(p_old, u.encrypted_password) = u.encrypted_password
  ) then
    insert into private.pin_tries (ip_hash) values (p_ip_hash);
    return 'wrong';
  end if;
  if exists (select 1 from unnest(private.pin_owners(p_new, false)) o where o <> p_staff) then
    insert into private.pin_tries (ip_hash) values (p_ip_hash);
    return 'taken';
  end if;
  return 'ok';
end $$;

-- For a new or reset PIN made by manage-staff: does any staff login already have it?
create function public.pin_in_use(p_pin text) returns boolean
language sql stable security definer set search_path = '' as $$
  select cardinality(private.pin_owners(p_pin, false)) > 0;
$$;

-- The old sign-in picker's list of names. Nothing uses it now, and staff names are no longer readable signed out.
drop function public.sign_in_list();

revoke execute on function private.pin_owners(text, boolean) from public, anon, authenticated;
revoke execute on function private.pin_tries_over(text, text) from public, anon, authenticated;
revoke execute on function public.pin_sign_in(text, text, text, text) from public, anon, authenticated;
revoke execute on function public.pin_change_check(uuid, text, text, text) from public, anon, authenticated;
revoke execute on function public.pin_in_use(text) from public, anon, authenticated;
grant execute on function public.pin_sign_in(text, text, text, text) to service_role;
grant execute on function public.pin_change_check(uuid, text, text, text) to service_role;
grant execute on function public.pin_in_use(text) to service_role;
