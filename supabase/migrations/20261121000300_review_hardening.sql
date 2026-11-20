-- Small fixes from the Phase 3 security review.

-- Supabase's default grants include TRUNCATE, which row-level security does not cover. Not reachable through the API,
-- but nothing needs it, so take it away.
revoke truncate, references, trigger on all tables in schema public from anon, authenticated;

-- reset_demo takes the groomer lock too, so a reset can't interleave with a create or a start.
create or replace function public.reset_demo() returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
begin
  if me.role <> 'gm' then perform private.deny(); end if;
  perform private.lock_groomer();
  delete from public.task_log where true;
  delete from public.tasks where true;
  delete from public.cars where true;
  perform private.seed_cars();
end $$;

-- remove_car accepts a rego in any case, like save_car.
create or replace function public.remove_car(p_rego text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  v_rego text := upper(trim(p_rego));
begin
  if me.role <> 'groomer' then perform private.deny(); end if;
  delete from public.cars where rego = v_rego;
  if not found then raise exception 'Unknown car: %', v_rego; end if;
  insert into public.task_log (staff_id, action, rego) values (me.id, 'car_removed', v_rego);
end $$;
