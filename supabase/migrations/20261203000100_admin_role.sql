-- Phase 13: the admin role's rules. Admin (KP's own login) can do everything a groomer, sales, Tracy and RJ can, and
-- nobody can act on an admin login from the app: not a general manager, not another admin, not the admin itself. The
-- role is set only by direct SQL with the service role (scripts/create-admin.mjs). Each function below is its latest
-- definition with the admin case added, nothing else changed. `create or replace` keeps every grant as it was.
set local lock_timeout = '5s';

-- Nobody can pass as KP in history: the admin's jobs show "<name> (KP)". After NFKC a name may have only letters,
-- combining accents (U+0300 to U+036F), spaces, hyphens and apostrophes (' and ’), so no bracket or look-alike gets
-- through. The app's staffNameProblem allows any letter and any combining mark; this is the stricter of the two:
-- [[:alpha:]] here (UTF8, ICU en-US) misses letters added in Unicode 16 and 17 and has no class for marks, so marks
-- outside that one block are refused here only. A name it accepts is never refused by the app.
create or replace function private.clean_name(p_name text) returns text
language plpgsql immutable set search_path = '' as $$
declare
  v text := trim(coalesce(p_name, ''));
begin
  if length(v) not between 1 and 30 then raise exception 'A name needs 1 to 30 characters.'; end if;
  if normalize(v, NFKC) !~ U&'^[[:alpha:]\0300-\036F ''\2019-]+$' then
    raise exception 'Names can only have letters, spaces, hyphens and apostrophes.';
  end if;
  return v;
end $$;

-- Rank 4, above the general manager. ---------------------------------------------------------------------------------
alter table public.staff drop constraint staff_rank_check;
alter table public.staff add constraint staff_rank_check check (rank between 0 and 4);

create or replace function private.rank_for(p_role public.staff_role) returns smallint
language sql immutable set search_path = '' as $$
  select case p_role when 'admin' then 4 when 'gm' then 3 when 'manager' then 2 when 'sales' then 1 else 0 end::smallint;
$$;

-- An admin outranks everyone but an admin; a general manager still outranks a general manager, never an admin.
create or replace function private.outranks(p_me public.staff_role, p_role public.staff_role) returns boolean
language sql immutable set search_path = '' as $$
  select p_role <> 'admin' and (p_me in ('gm', 'admin') or private.rank_for(p_role) < private.rank_for(p_me));
$$;

-- The Staff page checks: add_staff, update_staff, set_staff_active and set_work_email all come through here. -------
create or replace function private.check_staff_change(me public.staff, t public.staff, p_role public.staff_role, p_active boolean)
returns void language plpgsql stable security definer set search_path = '' as $$
declare
  was_active_gm boolean := t.id is not null and t.active and t.role = 'gm';
  was_active_groomer boolean := t.id is not null and t.active and t.role = 'groomer';
begin
  if me.role not in ('manager', 'gm', 'admin') then perform private.deny(); end if;
  if t.role is not distinct from 'admin' or p_role = 'admin' then
    raise exception 'This login is managed by KP Enterprise.' using errcode = '42501';
  end if;
  if (t.id is not null and t.id <> me.id and not private.outranks(me.role, t.role))
     or (p_role is distinct from t.role and not private.outranks(me.role, p_role)) then
    raise exception 'Only a general manager can change or appoint managers.';
  end if;
  if t.id = me.id and not p_active then
    raise exception 'You can''t turn off your own login.';
  end if;
  if was_active_gm and (p_role <> 'gm' or not p_active)
     and not exists (select 1 from public.staff where role = 'gm' and active and id <> t.id) then
    raise exception 'There must always be at least one active general manager.';
  end if;
  if was_active_groomer and (p_role <> 'groomer' or not p_active)
     and exists (select 1 from public.tasks where status = 'in_progress' and assigned_to = t.id) then
    raise exception '% has a job in progress. Try again once it''s finished.', t.name;
  end if;
end $$;

create or replace function public.add_staff(p_id uuid, p_login text, p_name text, p_role public.staff_role) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  v_name text := private.clean_name(p_name);
begin
  if me.role not in ('manager', 'gm', 'admin') then perform private.deny(); end if;
  perform private.lock_staff();
  me := private.caller();
  perform private.check_staff_change(me, null, p_role, true);
  if exists (select 1 from public.staff where login = p_login) then raise exception 'That login is taken.'; end if;
  if not exists (
    select 1 from auth.users
    where id = p_id and email = p_login || '@groomersbay.test' and created_at > now() - interval '5 minutes'
  ) then
    raise exception 'That login isn''t ready. Try adding them again.';
  end if;
  insert into public.staff (id, login, name, role, rank) values (p_id, p_login, v_name, p_role, private.rank_for(p_role));
  insert into public.task_log (staff_id, action, target_staff_id) values (me.id, 'staff_added', p_id);
end $$;

create or replace function public.update_staff(p_staff uuid, p_name text, p_role public.staff_role) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  t public.staff;
  v_name text := private.clean_name(p_name);
begin
  if me.role not in ('manager', 'gm', 'admin') then perform private.deny(); end if;
  perform private.lock_staff();
  me := private.caller();
  select * into t from public.staff where id = p_staff;
  if not found then raise exception 'Unknown staff member.'; end if;
  perform private.check_staff_change(me, t, p_role, t.active);
  update public.staff set name = v_name, role = p_role, rank = private.rank_for(p_role) where id = p_staff;
  insert into public.task_log (staff_id, action, target_staff_id) values (me.id, 'staff_changed', p_staff);
  if t.role = 'groomer' and t.active and p_role <> 'groomer' then
    perform private.move_to_any(t.id, me.id, t.name || ' is no longer on the board');
  end if;
end $$;

create or replace function public.set_staff_active(p_staff uuid, p_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  t public.staff;
begin
  if me.role not in ('manager', 'gm', 'admin') then perform private.deny(); end if;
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

-- A branch manager still can't set their own; an admin's own is refused by check_staff_change (it has none).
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

create or replace function public.log_pin_reset(p_staff uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  t public.staff;
begin
  if me.role not in ('manager', 'gm', 'admin') then perform private.deny(); end if;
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

-- Forgot PIN never matches an admin, even one given a work email by direct SQL. ------------------------------------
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
    select 1 from private.pin_reset_tokens t
    where t.staff_id = v_id and t.expires_at > now() and t.ip_hash is distinct from p_ip_hash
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

-- Nor can a reset link be used up for an admin: the reply is the same as for an expired link, and no pin_reset row is
-- written.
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
  -- Skips rows another sign-in's clean-up holds, so it never waits while this holds the address lock.
  delete from private.pin_tries where id in (
    select id from private.pin_tries where account_key = v_email_hash for update skip locked);
  -- Their own reset, like a manager's (log_pin_reset): the person and the login are the same.
  insert into public.task_log (staff_id, action, target_staff_id) values (v_staff, 'pin_reset', v_staff);
  return query select 'ok'::text, v_staff;
end $$;

-- Admin as a groomer: claim, start and finish with its own one-job lock, photos, shift, cars. ------------------------
-- The caller locks its own row (lock_groomer stays groomer-only: it is also the "For" check, and nobody can send a job
-- "For" the admin), and the lock re-checks it: a login turned off or given another role while the claim waited is
-- refused.
create or replace function public.claim_task(p_task uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  v_rego text;
  v_owner text;
  v_status public.task_status;
begin
  if me.role not in ('groomer', 'admin') then perform private.deny(); end if;
  perform 1 from public.staff where id = me.id and active and role = me.role for no key update;
  if not found then perform private.deny(); end if;
  if exists (select 1 from public.tasks where assigned_to = me.id and status = 'in_progress') then
    raise exception 'You already have a job in progress. Finish it first.';
  end if;
  update public.tasks set assigned_to = me.id, status = 'in_progress', started_at = now()
  where id = p_task and status = 'queued' and assigned_to is null
  returning rego into v_rego;
  if not found then
    select t.status, s.name into v_status, v_owner
    from public.tasks t left join public.staff s on s.id = t.assigned_to
    where t.id = p_task;
    if not found then raise exception 'Unknown task: %', p_task; end if;
    if v_status = 'in_progress' then raise exception '%''s already on it.', v_owner; end if;
    if v_status <> 'queued' then raise exception 'This task is already over.'; end if;
    -- Released to Any groomer between the update and this look: there's no one to name.
    if v_owner is null then raise exception 'That job just changed. Try again.'; end if;
    raise exception 'That job is for %.', v_owner;
  end if;
  insert into public.task_log (staff_id, action, task_id, rego) values (me.id, 'claimed', p_task, v_rego);
end $$;

create or replace function public.start_task(p_task uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
begin
  if me.role not in ('groomer', 'admin') then perform private.deny(); end if;
  perform 1 from public.staff where id = me.id and active and role = me.role for no key update;
  if not found then perform private.deny(); end if;
  if exists (select 1 from public.tasks where assigned_to = me.id and status = 'in_progress') then
    raise exception 'You already have a job in progress. Finish it first.';
  end if;
  update public.tasks set status = 'in_progress', started_at = now()
  where id = p_task and status = 'queued' and assigned_to = me.id;
  if not found then
    if not exists (select 1 from public.tasks where id = p_task) then raise exception 'Unknown task: %', p_task; end if;
    if not exists (select 1 from public.tasks where id = p_task and status = 'queued') then
      raise exception 'Only a queued task can be started.';
    end if;
    raise exception 'That job isn''t in your queue.';
  end if;
  insert into public.task_log (staff_id, action, task_id) values (me.id, 'started', p_task);
end $$;

create or replace function public.finish_task(p_task uuid, p_note text default null, p_flagged boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  v_rego text;
begin
  if me.role not in ('groomer', 'admin') then perform private.deny(); end if;
  update public.tasks
  set status = 'done', finished_at = now(), finish_note = nullif(trim(p_note), ''), flagged = coalesce(p_flagged, false)
  where id = p_task and status = 'in_progress' and assigned_to = me.id;
  if not found then raise exception 'Only your job in progress can be finished.'; end if;
  insert into public.task_log (staff_id, action, task_id) values (me.id, 'finished', p_task);

  update public.cars c set status = 'ready'
  from public.tasks t
  where t.id = p_task and t.type = 'Groom car' and not t.flagged and c.rego = t.rego and c.status not in ('ready', 'sold')
  returning c.rego into v_rego;
  if v_rego is not null then
    insert into public.task_log (staff_id, action, rego) values (me.id, 'car_status', v_rego);
  end if;
end $$;

create or replace function public.add_task_photo(p_task uuid, p_path text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  t public.tasks;
begin
  if me.role not in ('groomer', 'admin') then perform private.deny(); end if;
  select * into t from public.tasks where id = p_task for update;
  if not found then raise exception 'Unknown task: %', p_task; end if;
  if t.assigned_to is distinct from me.id then perform private.deny(); end if;
  if t.status <> 'done' then raise exception 'Photos go on a finished job.'; end if;
  if p_path is null or left(p_path, 37) <> p_task::text || '/' then raise exception 'That photo is not valid.'; end if;
  if (select count(*) from public.task_photos where task_id = p_task) >= 3 then raise exception 'Up to 3 photos a job.'; end if;
  if not exists (select 1 from storage.objects where bucket_id = 'job-photos' and name = p_path) then
    raise exception 'That photo is not valid.';
  end if;
  insert into public.task_photos (path, task_id, uploaded_by) values (p_path, p_task, me.id);
  insert into public.task_log (staff_id, action, task_id) values (me.id, 'photo_added', p_task);
end $$;

-- The upload policy on storage.objects ("the groomer uploads job photos") calls this, so it covers the admin too.
create or replace function private.photo_upload_ok(p_name text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  v_task uuid;
begin
  if p_name is null or p_name !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$' then
    return false;
  end if;
  v_task := split_part(p_name, '/', 1)::uuid;
  return coalesce(private.my_role() in ('groomer', 'admin'), false)
    and exists (select 1 from public.tasks t where t.id = v_task and t.assigned_to = (select auth.uid()) and t.status = 'done'
                and t.finished_at > now() - interval '1 day')
    and (select count(*) from public.task_photos p where p.task_id = v_task) < 3
    and (select count(*) from storage.objects o where o.bucket_id = 'job-photos' and o.name like v_task::text || '/%') < 6;
end $$;

create or replace function public.set_shift_status(p_status public.shift_status) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
begin
  if me.role not in ('groomer', 'admin') then perform private.deny(); end if;
  -- Only a real change is written and logged, so tapping the current status again adds nothing.
  update public.staff set shift_status = p_status where id = me.id and shift_status is distinct from p_status;
  if found then
    insert into public.task_log (staff_id, action) values (me.id, 'shift_changed');
    if p_status = 'off' then
      perform private.move_to_any(me.id, me.id, me.name || ' is off');
    end if;
  end if;
end $$;

create or replace function public.save_car(p_rego text, p_make text, p_colour text, p_yard text default null,
  p_slot text default null, p_is_new boolean default false, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  v_rego text := upper(trim(p_rego));
  v_note text;
  other text;
  v_constraint text;
begin
  if me.role not in ('groomer', 'admin') then perform private.deny(); end if;
  v_note := private.clean_note(p_note);
  if (p_yard is null) <> (p_slot is null) then raise exception 'A parked car needs both a yard and a slot.'; end if;
  if p_yard is not null then
    if not exists (select 1 from public.slots where yard_id = p_yard and code = p_slot) then
      raise exception 'No slot % in yard %.', p_slot, p_yard;
    end if;
    select rego into other from public.cars where yard_id = p_yard and slot = p_slot and rego <> v_rego;
    if found then raise exception 'Slot % is taken by %.', p_slot, other; end if;
  end if;
  if p_is_new then
    begin
      insert into public.cars (rego, make, colour, yard_id, slot) values (v_rego, trim(p_make), p_colour, p_yard, p_slot);
    exception when unique_violation then
      get stacked diagnostics v_constraint = constraint_name;
      if v_constraint = 'cars_pkey' then raise exception 'Rego already exists'; end if;
      raise exception 'Slot % was just taken. Pick another bay.', p_slot;
    end;
  else
    begin
      insert into public.cars (rego, make, colour, yard_id, slot)
      values (v_rego, trim(p_make), p_colour, p_yard, p_slot)
      on conflict (rego) do update set make = excluded.make, colour = excluded.colour, yard_id = excluded.yard_id, slot = excluded.slot;
    exception when unique_violation then
      raise exception 'Slot % was just taken. Pick another bay.', p_slot;
    end;
  end if;
  insert into public.task_log (staff_id, action, rego, note) values (me.id, 'car_saved', v_rego, v_note);
end $$;

create or replace function public.remove_car(p_rego text, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  v_rego text := upper(trim(p_rego));
  v_note text;
begin
  if me.role not in ('groomer', 'admin') then perform private.deny(); end if;
  v_note := private.clean_note(p_note);
  delete from public.cars where rego = v_rego;
  if not found then raise exception 'Unknown car: %', v_rego; end if;
  insert into public.task_log (staff_id, action, rego, note) values (me.id, 'car_removed', v_rego, v_note);
end $$;

create or replace function public.set_car_status(p_rego text, p_status public.car_status) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  v_rego text := upper(trim(p_rego));
begin
  if me.role not in ('groomer', 'admin') and p_status <> 'sold' then perform private.deny(); end if;
  if not exists (select 1 from public.cars where rego = v_rego) then raise exception 'Unknown car: %', v_rego; end if;
  -- Only a real change is written and logged, so tapping the current status again adds nothing.
  update public.cars set status = p_status where rego = v_rego and status is distinct from p_status;
  if found then
    insert into public.task_log (staff_id, action, rego) values (me.id, 'car_status', v_rego);
  end if;
end $$;

-- Admin as the office: change, cancel and put back any job, edit yards, reset the demo. ----------------------------
-- (create_task already lets every role but groomer send a job.)
create or replace function public.update_task(p_task uuid, p_details text, p_rego text, p_priority public.task_priority,
  p_start_by timestamptz, p_done_by timestamptz, p_expected_edited_at timestamptz, p_assigned_to uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  t public.tasks;
  v_rego text := nullif(upper(trim(p_rego)), '');
begin
  if me.role = 'groomer' then perform private.deny(); end if;
  if p_assigned_to is not null then perform private.lock_groomer(p_assigned_to); end if;
  select * into t from public.tasks where id = p_task for update;
  if not found then raise exception 'Unknown task: %', p_task; end if;
  if t.created_by <> me.id and me.role not in ('manager', 'gm', 'admin') then perform private.deny(); end if;
  if t.status <> 'queued' then raise exception 'Only a queued task can be changed.'; end if;
  if t.edited_at is distinct from p_expected_edited_at then
    raise exception 'Someone just changed this job. Check it and try again.';
  end if;
  update public.tasks
  set details = coalesce(trim(p_details), ''), rego = v_rego, priority = p_priority,
      start_by = p_start_by, done_by = p_done_by, assigned_to = p_assigned_to, edited_at = now()
  where id = p_task;
  insert into public.task_log (staff_id, action, task_id, rego) values (me.id, 'edited', p_task, v_rego);
end $$;

create or replace function public.cancel_task(p_task uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  t public.tasks;
begin
  select * into t from public.tasks where id = p_task for update;
  if not found then raise exception 'Unknown task: %', p_task; end if;
  if t.status in ('done', 'cancelled') then raise exception 'This task is already over.'; end if;
  if not (me.role in ('manager', 'gm', 'admin') or (t.created_by = me.id and t.status = 'queued')) then
    perform private.deny();
  end if;
  update public.tasks set status = 'cancelled' where id = p_task;
  insert into public.task_log (staff_id, action, task_id) values (me.id, 'cancelled', p_task);
end $$;

create or replace function public.release_task(p_task uuid, p_to uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  v_rego text;
begin
  if me.role not in ('manager', 'gm', 'admin') then perform private.deny(); end if;
  if p_to is not null then perform private.lock_groomer(p_to); end if;
  update public.tasks set status = 'queued', started_at = null, assigned_to = p_to
  where id = p_task and status = 'in_progress'
  returning rego into v_rego;
  if not found then
    if not exists (select 1 from public.tasks where id = p_task) then raise exception 'Unknown task: %', p_task; end if;
    raise exception 'Only a job in progress can be put back.';
  end if;
  insert into public.task_log (staff_id, action, task_id, rego) values (me.id, 'released', p_task, v_rego);
end $$;

create or replace function public.save_yard_layout(p_yard text, p_name text, p_sections jsonb, p_slots jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  v_name text := trim(p_name);
  stranded record;
begin
  if me.role not in ('groomer', 'manager', 'gm', 'admin') then perform private.deny(); end if;
  -- One save per yard at a time.
  perform 1 from public.yards where id = p_yard for update;
  if not found then raise exception 'Unknown yard: %', p_yard; end if;
  if v_name is null or length(v_name) not between 1 and 30 then raise exception 'Give the yard a name.'; end if;
  if jsonb_typeof(p_sections) is distinct from 'array' or jsonb_typeof(p_slots) is distinct from 'array'
     or jsonb_array_length(p_sections) > 50 or jsonb_array_length(p_slots) > 1000 then
    raise exception 'That layout is not valid.';
  end if;

  create temp table pg_temp.new_sections on commit drop as
    select * from jsonb_to_recordset(p_sections)
      as s(id uuid, name text, prefix text, row_count smallint, bays_per_row smallint, facing public.facing, x integer, y integer);
  create temp table pg_temp.new_slots on commit drop as
    select * from jsonb_to_recordset(p_slots) as b(code text, x integer, y integer, vertical boolean, section_id uuid);

  if exists (select 1 from pg_temp.new_sections where id is null)
     or exists (select 1 from pg_temp.new_slots where code is null or code !~ '^[A-Z][0-9]{0,2}-[0-9]{1,2}$' or x is null or y is null or vertical is null) then
    raise exception 'That layout is not valid.';
  end if;
  if (select count(*) <> count(distinct code) from pg_temp.new_slots) then raise exception 'Two bays have the same code.'; end if;
  if (select count(*) <> count(distinct prefix) from pg_temp.new_sections) then
    raise exception 'Two sections use the same letter. Give each section its own letter.';
  end if;
  -- A section id from another yard, or a bay pointing at a section that isn't in this save.
  if exists (select 1 from pg_temp.new_sections n join public.sections s on s.id = n.id where s.yard_id <> p_yard)
     or exists (select 1 from pg_temp.new_slots b where b.section_id is not null and b.section_id not in (select id from pg_temp.new_sections)) then
    raise exception 'That layout is not valid.';
  end if;

  select c.rego, c.slot into stranded
  from public.cars c
  where c.yard_id = p_yard and c.slot not in (select code from pg_temp.new_slots)
  order by c.slot
  limit 1;
  if found then raise exception 'Move % out of bay % first.', stranded.rego, stranded.slot; end if;

  delete from public.sections where yard_id = p_yard and id not in (select id from pg_temp.new_sections);
  insert into public.sections (id, yard_id, name, prefix, row_count, bays_per_row, facing, x, y)
  select id, p_yard, trim(name), prefix, row_count, bays_per_row, facing, x, y from pg_temp.new_sections
  on conflict (id) do update
  set name = excluded.name, prefix = excluded.prefix, row_count = excluded.row_count, bays_per_row = excluded.bays_per_row,
      facing = excluded.facing, x = excluded.x, y = excluded.y
  -- Never another yard's section, even if one slipped past the check above in a save running at the same time.
  where public.sections.yard_id = excluded.yard_id;

  -- The cars foreign key is a second guard: a bay a car moved into during this save still can't be deleted.
  delete from public.slots where yard_id = p_yard and code not in (select code from pg_temp.new_slots);
  insert into public.slots (yard_id, code, x, y, vertical, section_id)
  select p_yard, code, x, y, vertical, section_id from pg_temp.new_slots
  on conflict (yard_id, code) do update
  set x = excluded.x, y = excluded.y, vertical = excluded.vertical, section_id = excluded.section_id;

  update public.yards set name = v_name where id = p_yard;
  insert into public.task_log (staff_id, action) values (me.id, 'yard_edited');
end $$;

create or replace function public.reset_demo() returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
begin
  if me.role not in ('gm', 'admin') then perform private.deny(); end if;
  if not coalesce((select s.demo_mode from private.settings s), false) then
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

-- Row-level security: admin reads every work email and deletes job photos, like Tracy and RJ. ----------------------
alter policy "own email, or Tracy and RJ" on public.staff_emails
  using ((select private.is_staff()) and (staff_id = (select auth.uid()) or (select private.my_role()) in ('manager', 'gm', 'admin')));
alter policy "managers delete job photos" on storage.objects
  using (bucket_id = 'job-photos' and (select private.my_role()) in ('manager', 'gm', 'admin'));

-- Staff history about an admin login (added, changed, PIN reset: the rows scripts/create-admin.mjs writes) is for
-- admins only, so the customer's history is kept free of entries about the admin login. It does not hide the login:
-- its staff row stays readable to every signed-in person. Everything an admin did to jobs, cars, yards and other logins
-- stays visible to everyone, with the admin's name. Realtime follows this policy too.
alter policy "staff can read" on public.task_log
  using ((select private.is_staff())
         and (target_staff_id is null
              or (select private.my_role()) = 'admin'
              or not exists (select 1 from public.staff s where s.id = target_staff_id and s.role = 'admin')));
