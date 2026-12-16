-- Phase 37, slice 3a: moving a car on the Map (docs/handoffs/phase-37.md). Needs 20261223000200_departments.sql (the
-- mechanic role) applied first. Pure ASCII. Not written to run twice. One new function; no table, row or existing
-- function changes.
--
-- public.move_car(p_rego, p_from_yard, p_from_slot, p_yard, p_slot) moves one car on the board (p_rego is its key: its
-- rego, or its stock number while it has none) from the bay the screen showed to another one, in any yard. Null yard
-- and bay together mean "not in a yard", on either side, as in edit_car. Anyone signed in, mechanics included.
-- Refused, all P0001 unless shown:
--   'Unknown car: %' and '% has been picked up.'  (private.board_car, which also locks the car)
--   '% has moved since. Look again.'              the car is not where p_from_yard and p_from_slot say
--   'A parked car needs both a yard and a slot.', 'No slot % in yard %.', 'Slot % is taken by %.'  (private.check_bay)
--   'Slot % was just taken. Pick another bay.'    someone took the bay while this ran
--   'Slot % is no longer on the map. Pick another bay.'  a layout save removed the bay while this ran
--   42501, private.caller() and private.deny()    not signed in, turned off, or no role that may
-- A taken bay is never swapped. It writes yard_id, slot and changed_at only, never the status, flags or jobs, and logs
-- through private.log_car_save: one car_moved row (or car_saved when the car is taken out of its yard, as edit_car).
-- A "move" to where the car already is writes and logs nothing.
--
-- Step 0 (read-only, before applying; all three must be true):
--   select to_regprocedure('public.move_car(text,text,text,text,text)') is null as free,
--     to_regprocedure('private.board_car(text)') is not null
--       and to_regprocedure('private.check_bay(text,text,text)') is not null
--       and to_regprocedure('private.log_car_save(uuid,text,boolean,text,text,text,text)') is not null
--       and to_regprocedure('private.car_label(text,boolean)') is not null as helpers,
--     exists (select 1 from pg_enum where enumtypid = 'public.staff_role'::regtype and enumlabel = 'mechanic') as mechanic;
--
-- Rollback (one transaction, after rolling back the app; cars stay where they were moved, and the log rows stay):
--   drop function public.move_car(text, text, text, text, text);
--   delete from supabase_migrations.schema_migrations where name = 'move_car';

create function public.move_car(p_rego text, p_from_yard text, p_from_slot text, p_yard text, p_slot text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  c public.cars;
begin
  if me.role not in ('groomer', 'mechanic', 'sales', 'team_manager', 'manager', 'gm', 'admin') then
    perform private.deny();
  end if;
  c := private.board_car(upper(trim(p_rego)));
  if c.yard_id is distinct from p_from_yard or c.slot is distinct from p_from_slot then
    raise exception '% has moved since. Look again.', private.car_label(c.rego, c.registered);
  end if;
  if c.yard_id is not distinct from p_yard and c.slot is not distinct from p_slot then return; end if;
  perform private.check_bay(c.rego, p_yard, p_slot);
  begin
    update public.cars set yard_id = p_yard, slot = p_slot, changed_at = now() where rego = c.rego;
  exception when unique_violation then
    raise exception 'Slot % was just taken. Pick another bay.', p_slot;
  when foreign_key_violation then
    raise exception 'Slot % is no longer on the map. Pick another bay.', p_slot;
  end;
  perform private.log_car_save(me.id, c.rego, true, c.yard_id, c.slot, p_yard, p_slot);
end $$;

revoke execute on function public.move_car(text, text, text, text, text) from public, anon, authenticated, service_role;
grant execute on function public.move_car(text, text, text, text, text) to authenticated;
