-- Phase 18: a car's body type, for its icon. The app guesses it from the make and model text (src/domain/bodyType.ts);
-- staff can correct it on the car form, and a stored correction always wins. Null means "use the guess".
-- Same six values as BODY_TYPES in src/domain/bodyType.ts.
set local lock_timeout = '5s';

alter table public.cars add column body_type text
  constraint cars_body_type_check check (body_type in ('hatch', 'sedan', 'suv', 'ute', 'van', 'people_mover'));

-- save_car takes the body type as an 8th argument. The 7-argument form is dropped so only one exists (it takes its
-- grants with it). An open tab on an older app still reaches this one by name, without p_body_type: the default 'keep'
-- then leaves the stored body type as it is (a new car starts on the guess). The app always sends it, and an explicit
-- null goes back to the guess. 'keep' is never stored (mapped to null on insert, and the check refuses it anyway).
-- Everything else is unchanged from 20261203000100_admin_role.sql.
drop function public.save_car(text, text, text, text, text, boolean, text);

create function public.save_car(p_rego text, p_make text, p_colour text, p_yard text default null,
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
  if me.role not in ('groomer', 'admin') then perform private.deny(); end if;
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

-- Same rights as the 7-argument form had (20261127000000_more_groomers.sql): signed-in staff; the function decides who.
revoke execute on function public.save_car(text, text, text, text, text, boolean, text, text) from public, anon;
grant execute on function public.save_car(text, text, text, text, text, boolean, text, text) to authenticated;
