-- Phase 28: every staff role may do with cars what a groomer can (Karlos, 8 Dec 2026: "a salesperson should be able
-- to add or move a car, just like the groomers and the admins and the managers"). Before this only groomers and the
-- admin could. Exactly the groomer's car powers are opened, no more:
--   save_car        add a car, edit its make, colour and body type, park it in a bay, move it, or take it out of a bay.
--   remove_car      delete a car. This works even while the car is on a job (the app only asks to confirm).
--   set_car_status  any status (Needs groom, Ready, On hold, Sold); before, everyone but groomers could only mark Sold.
-- Not changed here: car notes (adding was already open to every role; deleting stays with managers), task photos and
-- every job action (still groomers and the admin).
-- Each function is its newest definition (save_car from 20261208000100_car_body_type.sql, remove_car and
-- set_car_status from 20261203000100_admin_role.sql) with only the role list changed; everything else, the caller and
-- session checks (private.caller), the taken-bay refusals and the logging, is as it was. Same signatures, so
-- create or replace keeps their grants (authenticated only). set_car_status keeps its "and p_status <> 'sold'": with
-- every role listed it no longer refuses anyone, and it is left as it was on purpose.
-- Rollback: roll the app deployment back first. Then in ONE transaction (they put the role lists back to groomer and
-- admin): save_car's earlier definition is a plain create function, so first
--   drop function public.save_car(text, text, text, text, text, boolean, text, text);
-- then run lines 16 to 65 of 20261208000100_car_body_type.sql (the create function and its revoke and grant; the drop
-- took the grants, so they must run too; not line 14, whose 7-argument form no longer exists); then remove_car (lines
-- 479 to 491) and set_car_status (lines 493 to 506) from 20261203000100_admin_role.sql, both create or replace, which
-- keeps their grants; and delete version 20261217000000 from supabase_migrations.schema_migrations.
set local lock_timeout = '5s';

create or replace function public.save_car(p_rego text, p_make text, p_colour text, p_yard text default null,
  p_slot text default null, p_is_new boolean default false, p_note text default null, p_body_type text default 'keep')
returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  v_rego text := upper(trim(p_rego));
  v_note text;
  other text;
  v_constraint text;
begin
  if me.role not in ('groomer', 'sales', 'manager', 'gm', 'admin') then perform private.deny(); end if;
  v_note := private.clean_note(p_note);
  if p_body_type is not null and p_body_type not in ('hatch', 'sedan', 'suv', 'ute', 'van', 'people_mover', 'keep') then
    raise exception 'Pick a body type from the list.' using errcode = '22023';
  end if;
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
      insert into public.cars (rego, make, colour, yard_id, slot, body_type)
      values (v_rego, trim(p_make), p_colour, p_yard, p_slot, nullif(p_body_type, 'keep'));
    exception when unique_violation then
      get stacked diagnostics v_constraint = constraint_name;
      if v_constraint = 'cars_pkey' then raise exception 'Rego already exists'; end if;
      raise exception 'Slot % was just taken. Pick another bay.', p_slot;
    end;
  else
    begin
      insert into public.cars (rego, make, colour, yard_id, slot, body_type)
      values (v_rego, trim(p_make), p_colour, p_yard, p_slot, nullif(p_body_type, 'keep'))
      on conflict (rego) do update set make = excluded.make, colour = excluded.colour, yard_id = excluded.yard_id,
        slot = excluded.slot,
        body_type = case when p_body_type = 'keep' then public.cars.body_type else excluded.body_type end;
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
  if me.role not in ('groomer', 'sales', 'manager', 'gm', 'admin') then perform private.deny(); end if;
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
  if me.role not in ('groomer', 'sales', 'manager', 'gm', 'admin') and p_status <> 'sold' then perform private.deny(); end if;
  if not exists (select 1 from public.cars where rego = v_rego) then raise exception 'Unknown car: %', v_rego; end if;
  -- Only a real change is written and logged, so tapping the current status again adds nothing.
  update public.cars set status = p_status where rego = v_rego and status is distinct from p_status;
  if found then
    insert into public.task_log (staff_id, action, rego) values (me.id, 'car_status', v_rego);
  end if;
end $$;
