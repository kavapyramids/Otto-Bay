-- Only a GM manages managers (Karlos, 21 Nov 2026). A manager changes, resets the PIN of and turns off sales and
-- groomers only, never another manager or a GM, and gives only those roles. A GM manages everyone, other GMs too.
-- Everyone can still rename themselves. Same rule as outranks() in src/domain/permissions.ts.

create function private.outranks(p_me public.staff_role, p_role public.staff_role) returns boolean
language sql immutable set search_path = '' as $$
  select p_me = 'gm' or private.rank_for(p_role) < private.rank_for(p_me);
$$;
revoke execute on function private.outranks(public.staff_role, public.staff_role) from public, anon, authenticated;

-- Raises the reason a change to `t` (new role and active) isn't allowed. t is null for someone new.
create or replace function private.check_staff_change(me public.staff, t public.staff, p_role public.staff_role, p_active boolean) returns void
language plpgsql stable security definer set search_path = '' as $$
declare
  was_active_gm boolean := t.id is not null and t.active and t.role = 'gm';
  was_active_groomer boolean := t.id is not null and t.active and t.role = 'groomer';
begin
  if me.role not in ('manager', 'gm') then perform private.deny(); end if;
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
     and exists (select 1 from public.tasks where status = 'in_progress') then
    raise exception '% has a job in progress. Try again once it''s finished.', t.name;
  end if;
  if p_role = 'groomer' and p_active and not was_active_groomer
     and exists (select 1 from public.staff where role = 'groomer' and active and id is distinct from t.id) then
    raise exception 'There can only be one active groomer for now.';
  end if;
end $$;

-- Checks a manager may reset this person's PIN, and logs it. The Edge Function then sets the new PIN.
-- A reset PIN is a way into that login, so only for yourself or someone you outrank.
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
  if not found or not t.active then
    raise exception 'Only an active login can get a new PIN.';
  end if;
  if t.id <> me.id and not private.outranks(me.role, t.role) then
    raise exception 'Only a general manager can reset a manager''s PIN.';
  end if;
  insert into public.task_log (staff_id, action, target_staff_id) values (me.id, 'pin_reset', p_staff);
end $$;
