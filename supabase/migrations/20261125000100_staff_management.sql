-- Phase 7, task 2: Tracy and RJ manage staff and PINs. Rules mirror staffChangeProblem() in src/domain/permissions.ts.
-- Rename and role changes are plain functions below. Adding someone, turning a login off or on, and resetting a PIN
-- also need the Auth admin API, so the manage-staff Edge Function calls add_staff, set_staff_active and
-- log_pin_reset *as the manager* (these check the rules), then does the Auth part with the service-role key.

alter type public.log_action add value if not exists 'staff_added';
alter type public.log_action add value if not exists 'staff_changed';
alter type public.log_action add value if not exists 'pin_reset';

-- Who a staff change was about (staff_id stays the person who did it).
alter table public.task_log add column target_staff_id uuid references public.staff (id);
create index task_log_target_staff_id on public.task_log (target_staff_id);

-- login: the part before @groomersbay.test in the Auth email (rj, tracy, rosie2). active: off means no sign-in,
-- no reads and no writes, while their history stays.
alter table public.staff
  add column login text,
  add column active boolean not null default true;
update public.staff s set login = split_part(u.email, '@', 1) from auth.users u where u.id = s.id;
alter table public.staff
  alter column login set not null,
  add constraint staff_login_format check (login ~ '^[a-z][a-z0-9]{0,23}$'),
  add constraint staff_login_unique unique (login),
  add constraint staff_name_length check (length(trim(name)) between 1 and 30);

-- A turned-off login can't do anything: every write starts with caller(), every read policy with is_staff().
create or replace function private.caller() returns public.staff
language plpgsql stable security definer set search_path = '' as $$
declare
  me public.staff;
begin
  select * into me from public.staff where id = (select auth.uid());
  if not found then
    raise exception 'You are not signed in as a staff member.' using errcode = '42501';
  end if;
  if not me.active then
    raise exception 'This login is turned off. Ask Tracy or RJ.' using errcode = '42501';
  end if;
  return me;
end $$;

create or replace function private.is_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.staff where id = (select auth.uid()) and active);
$$;

create or replace function private.my_role() returns public.staff_role
language sql stable security definer set search_path = '' as $$
  select role from public.staff where id = (select auth.uid()) and active;
$$;

-- 3 GM, 2 manager, 1 sales, 0 groomer (rankForRole in src/domain/permissions.ts).
create function private.rank_for(p_role public.staff_role) returns smallint
language sql immutable set search_path = '' as $$
  select case p_role when 'gm' then 3 when 'manager' then 2 when 'sales' then 1 else 0 end::smallint;
$$;

-- Staff changes take turns with each other and with start_task (which locks the groomer's row).
create function private.lock_staff() returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.staff for update;
end $$;

-- Raises the reason a change to `t` (new role and active) isn't allowed. t is null for someone new.
create function private.check_staff_change(me public.staff, t public.staff, p_role public.staff_role, p_active boolean) returns void
language plpgsql stable security definer set search_path = '' as $$
declare
  was_active_gm boolean := t.id is not null and t.active and t.role = 'gm';
  was_active_groomer boolean := t.id is not null and t.active and t.role = 'groomer';
begin
  if me.role not in ('manager', 'gm') then perform private.deny(); end if;
  -- Tracy can't change RJ, or make anyone a GM: that would let a manager take over the top login.
  if (t.id is not null and private.rank_for(t.role) > private.rank_for(me.role)) or private.rank_for(p_role) > private.rank_for(me.role) then
    raise exception 'Only a general manager can change or appoint a general manager.';
  end if;
  if t.id = me.id and not p_active then
    raise exception 'You can''t turn off your own login.';
  end if;
  if was_active_gm and (p_role <> 'gm' or not p_active)
     and not exists (select 1 from public.staff where role = 'gm' and active and id <> t.id) then
    raise exception 'There must always be at least one active general manager.';
  end if;
  if was_active_groomer and (p_role <> 'groomer' or not p_active)
     and exists (select 1 from public.tasks where status = 'in_progress') then
    raise exception '% has a job in progress. Try again once it''s finished.', t.name;
  end if;
  if p_role = 'groomer' and p_active and not was_active_groomer
     and exists (select 1 from public.staff where role = 'groomer' and active and id is distinct from t.id) then
    raise exception 'There can only be one active groomer for now.';
  end if;
end $$;

create function private.clean_name(p_name text) returns text
language plpgsql immutable set search_path = '' as $$
declare
  v text := trim(coalesce(p_name, ''));
begin
  if length(v) not between 1 and 30 then raise exception 'A name needs 1 to 30 characters.'; end if;
  return v;
end $$;

-- Rename someone or change their role (rank follows the role).
create function public.update_staff(p_staff uuid, p_name text, p_role public.staff_role) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  t public.staff;
  v_name text := private.clean_name(p_name);
begin
  if me.role not in ('manager', 'gm') then perform private.deny(); end if;
  perform private.lock_staff();
  me := private.caller();
  select * into t from public.staff where id = p_staff;
  if not found then raise exception 'Unknown staff member.'; end if;
  perform private.check_staff_change(me, t, p_role, t.active);
  update public.staff set name = v_name, role = p_role, rank = private.rank_for(p_role) where id = p_staff;
  insert into public.task_log (staff_id, action, target_staff_id) values (me.id, 'staff_changed', p_staff);
end $$;

-- Turn a login off or back on. The Edge Function also bans or unbans the Auth user.
create function public.set_staff_active(p_staff uuid, p_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  t public.staff;
begin
  if me.role not in ('manager', 'gm') then perform private.deny(); end if;
  perform private.lock_staff();
  me := private.caller();
  select * into t from public.staff where id = p_staff;
  if not found then raise exception 'Unknown staff member.'; end if;
  perform private.check_staff_change(me, t, t.role, p_active);
  update public.staff set active = p_active where id = p_staff;
  insert into public.task_log (staff_id, action, target_staff_id) values (me.id, 'staff_changed', p_staff);
end $$;

-- The staff row for an Auth user the Edge Function has just made. If this refuses, the function deletes that user.
create function public.add_staff(p_id uuid, p_login text, p_name text, p_role public.staff_role) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  v_name text := private.clean_name(p_name);
begin
  if me.role not in ('manager', 'gm') then perform private.deny(); end if;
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

-- Checks a manager may reset this person's PIN, and logs it. The Edge Function then sets the new PIN.
-- Nobody resets the PIN of someone ranked above them (a reset PIN is a way into that login).
create function public.log_pin_reset(p_staff uuid) returns void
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
  if not found or not t.active then
    raise exception 'Only an active login can get a new PIN.';
  end if;
  if private.rank_for(t.role) > private.rank_for(me.role) then
    raise exception 'Only a general manager can reset a general manager''s PIN.';
  end if;
  insert into public.task_log (staff_id, action, target_staff_id) values (me.id, 'pin_reset', p_staff);
end $$;

-- Ends every session a login has, so a reset PIN or a turned-off login can't stay signed in on some other
-- device. Only the manage-staff Edge Function (service role) calls this, after its own checks.
create function public.end_sessions(p_user uuid) returns void
language sql security definer set search_path = '' as $$
  delete from auth.sessions where user_id = p_user;
$$;

-- RJ's reset clears the board and the job log, but keeps the record of staff changes and PIN resets.
create or replace function public.reset_demo() returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
begin
  if me.role <> 'gm' then perform private.deny(); end if;
  perform private.lock_groomer();
  delete from public.task_log where target_staff_id is null;
  delete from public.tasks where true;
  delete from public.cars where true;
  update public.staff set shift_status = 'on_shift' where true;
  perform private.seed_cars();
  perform private.seed_tasks();
end $$;

-- The sign-in picker, before anyone is signed in: active staff's first names and roles, nothing else.
create function public.sign_in_list() returns table (login text, name text, role public.staff_role)
language sql stable security definer set search_path = '' as $$
  select login, name, role from public.staff where active order by rank desc, name;
$$;

revoke execute on function private.rank_for(public.staff_role) from public, anon, authenticated;
revoke execute on function private.lock_staff() from public, anon, authenticated;
revoke execute on function private.check_staff_change(public.staff, public.staff, public.staff_role, boolean) from public, anon, authenticated;
revoke execute on function private.clean_name(text) from public, anon, authenticated;
revoke execute on function public.update_staff(uuid, text, public.staff_role) from public, anon;
revoke execute on function public.set_staff_active(uuid, boolean) from public, anon;
revoke execute on function public.add_staff(uuid, text, text, public.staff_role) from public, anon;
revoke execute on function public.log_pin_reset(uuid) from public, anon;
revoke execute on function public.sign_in_list() from public;
revoke execute on function public.end_sessions(uuid) from public, anon, authenticated;
grant execute on function public.end_sessions(uuid) to service_role;
grant execute on function public.update_staff(uuid, text, public.staff_role) to authenticated;
grant execute on function public.set_staff_active(uuid, boolean) to authenticated;
grant execute on function public.add_staff(uuid, text, text, public.staff_role) to authenticated;
grant execute on function public.log_pin_reset(uuid) to authenticated;
grant execute on function public.sign_in_list() to anon, authenticated;
