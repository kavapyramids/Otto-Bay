-- Phase 3 security review: adding a new car checked "does the rego exist?" and then upserted, so two adds of
-- the same rego at once could both pass the check and the second would overwrite the first.
-- Now a new car is a plain insert: the second add hits the primary key and fails with "Rego already exists".
-- Editing or moving an existing car (p_is_new false) still upserts, as before. Either way, a bay taken at the
-- same moment gives a plain message instead of a raw constraint error.

create or replace function public.save_car(
  p_rego text, p_make text, p_colour text, p_yard text default null, p_slot text default null, p_is_new boolean default false
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  v_rego text := upper(trim(p_rego));
  other text;
  v_constraint text;
begin
  if me.role <> 'groomer' then perform private.deny(); end if;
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
      -- Another move took this bay after the check above.
      raise exception 'Slot % was just taken. Pick another bay.', p_slot;
    end;
  end if;
  insert into public.task_log (staff_id, action, rego) values (me.id, 'car_saved', v_rego);
end $$;
