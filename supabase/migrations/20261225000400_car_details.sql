-- Phase 38, "Build decisions" 1: saving a car's details never undoes a move (docs/handoffs/phase-38.md). Pure ASCII. Not
-- written to run twice. One new function; no table, row or existing function changes.
--
-- edit_car always writes the bay it is sent, so a form opened before a move put the car back. The app now calls
-- public.save_car_details(p_key, p_registered, p_rego, p_stock_no, p_make, p_colour, p_new_or_used, p_body_type) when the
-- person left the bay alone: the same save, with the bay the car has at that moment, read under the car's lock. When the
-- person did change the bay, the app calls edit_car as before and their choice wins. Older apps keep calling edit_car.
-- It takes edit_car's locks in edit_car's order, then runs edit_car, so the rules, refusals and history are the same.
--
-- Step 0 (read-only, before applying; both must be true):
--   select to_regprocedure('public.save_car_details(text,boolean,text,text,text,text,text,text)') is null as free,
--     to_regprocedure('public.edit_car(text,boolean,text,text,text,text,text,text,text,text,text)') is not null as edit;
--
-- Rollback (one transaction, after rolling back the app):
--   drop function public.save_car_details(text, boolean, text, text, text, text, text, text);
--   delete from supabase_migrations.schema_migrations where name = 'car_details';

create function public.save_car_details(p_key text, p_registered boolean, p_rego text, p_stock_no text, p_make text,
  p_colour text, p_new_or_used text, p_body_type text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  c public.cars;
begin
  if me.role not in ('groomer', 'mechanic', 'sales', 'team_manager', 'manager', 'gm', 'admin') then
    perform private.deny();
  end if;
  -- edit_car's locks, in its order: the car keys, jobs (when registering), the car.
  perform pg_advisory_xact_lock(hashtextextended('public.cars keys', 0));
  if coalesce(p_registered, false)
     and exists (select 1 from public.cars where rego = upper(trim(p_key)) and not registered) then
    lock table public.tasks in share row exclusive mode;
  end if;
  c := private.board_car(upper(trim(p_key)));
  perform public.edit_car(p_key, p_registered, p_rego, p_stock_no, p_make, p_colour, p_new_or_used, p_body_type,
    c.yard_id, c.slot, null::text);
end $$;
revoke execute on function public.save_car_details(text, boolean, text, text, text, text, text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.save_car_details(text, boolean, text, text, text, text, text, text) to authenticated;
