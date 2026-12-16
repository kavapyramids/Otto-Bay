-- Phase 35, review fix (docs/handoffs/phase-35.md, "Final review"). Needs 20261222000100_cars.sql applied first.
-- Pure ASCII. Safe to run twice (create or replace, then the same grants).
--
-- Only sales, team managers, branch and general managers and the admin may set or clear Unavailable
-- (private.sets_car_flags). Remove car let anyone else delete an Unavailable car, and adding it again made a fresh car
-- with the flag off, so a groomer could clear Unavailable that way. public.remove_car now also refuses an Unavailable
-- car for a caller whose role fails private.sets_car_flags, with 42501 "<car> is unavailable. Ask sales or a manager
-- to remove it." (the car label as in the sold refusal: the rego, or "Stock 40217"). A sold car is refused first, as
-- before, with the same words. Everything else is the function from 20261222000100_cars.sql, unchanged.
-- The other ways a flag could be lost were checked and are closed already (listed in docs/handoffs/phase-35.md).
--
-- Rollback (one transaction): run, unchanged, the create or replace of public.remove_car from section 7 of
-- 20261222000100_cars.sql (from "create or replace function public.remove_car" to "end $$;"; create or replace
-- keeps the grants), then
--   delete from supabase_migrations.schema_migrations where version = '20261222000200';

create or replace function public.remove_car(p_rego text, p_note text default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  v_rego text := upper(trim(p_rego));
  v_note text;
  c public.cars;
begin
  if me.role not in ('groomer', 'sales', 'team_manager', 'manager', 'gm', 'admin') then perform private.deny(); end if;
  v_note := private.car_note(me, p_note);
  c := private.board_car(v_rego);
  if c.sold_at is not null then
    raise exception '% is sold. Mark it picked up instead.', private.car_label(c.rego, c.registered);
  end if;
  -- Removing and adding the car again would clear the flag, so only those who may clear it remove the car.
  if c.unavailable and not private.sets_car_flags(me.role) then
    raise exception '% is unavailable. Ask sales or a manager to remove it.', private.car_label(c.rego, c.registered)
      using errcode = '42501';
  end if;
  delete from public.cars where rego = v_rego;
  insert into public.task_log (staff_id, action, rego) values (me.id, 'car_removed', v_rego);
  if v_note is not null then perform private.carry_note(v_rego, v_note, me.id, now()); end if;
end $$;

-- The same grants it has had since 20261219000100_car_note_cap_on_save.sql: signed-in staff only.
revoke execute on function public.remove_car(text, text) from public, anon, authenticated, service_role;
grant execute on function public.remove_car(text, text) to authenticated;
