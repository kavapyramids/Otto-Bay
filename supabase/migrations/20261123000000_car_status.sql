-- Phase 5: car status on the yard maps.
-- Rules mirror canSetCarStatus() in src/domain/permissions.ts and readyAfterFinish() in src/domain/cars.ts.
-- "Being groomed" isn't stored: the app reads it from the Groom job in progress, so it can't go stale.

alter type public.log_action add value if not exists 'car_status';

create type public.car_status as enum ('needs_groom', 'ready', 'sold', 'on_hold');
alter table public.cars add column status public.car_status not null default 'needs_groom';

-- Eyad sets any status. Office staff can only mark a car sold (they know when it sells); Eyad changes it from there.
create function public.set_car_status(p_rego text, p_status public.car_status) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  v_rego text := upper(trim(p_rego));
begin
  if me.role <> 'groomer' and p_status <> 'sold' then perform private.deny(); end if;
  if not exists (select 1 from public.cars where rego = v_rego) then raise exception 'Unknown car: %', v_rego; end if;
  -- Only a real change is written and logged, so tapping the current status again adds nothing.
  update public.cars set status = p_status where rego = v_rego and status is distinct from p_status;
  if found then
    insert into public.task_log (staff_id, action, rego) values (me.id, 'car_status', v_rego);
  end if;
end $$;

revoke execute on function public.set_car_status(text, public.car_status) from public, anon;
grant execute on function public.set_car_status(text, public.car_status) to authenticated;

-- The same as before, plus: a finished Groom job makes the car Ready, unless Eyad flagged a problem
-- or the car is sold (that matters more). The change is logged as car_status.
create or replace function public.finish_task(p_task uuid, p_note text default null, p_flagged boolean default false)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  v_rego text;
begin
  if me.role <> 'groomer' then perform private.deny(); end if;
  update public.tasks
  set status = 'done', finished_at = now(), finish_note = nullif(trim(p_note), ''), flagged = coalesce(p_flagged, false)
  where id = p_task and status = 'in_progress';
  if not found then raise exception 'Only the task in progress can be finished.'; end if;
  insert into public.task_log (staff_id, action, task_id) values (me.id, 'finished', p_task);

  update public.cars c set status = 'ready'
  from public.tasks t
  where t.id = p_task and t.type = 'Groom car' and not t.flagged and c.rego = t.rego and c.status not in ('ready', 'sold')
  returning c.rego into v_rego;
  if v_rego is not null then
    insert into public.task_log (staff_id, action, rego) values (me.id, 'car_status', v_rego);
  end if;
end $$;

-- Sample cars with a mix of statuses, the same as CARS in src/data/seed.ts (a test checks they match).
create or replace function private.seed_cars() returns void
language sql security definer set search_path = '' as $$
  insert into public.cars (rego, make, colour, yard_id, slot, status) values
    ('GBA101', 'Toyota RAV4', 'White', 'main', 'L-1', 'ready'),
    ('GBA202', 'Toyota Corolla', 'Red', 'main', 'M1-2', 'needs_groom'),
    ('GBA303', 'Toyota Hilux', 'Black', 'main', 'R2-4', 'sold'),
    ('GBA414', 'Toyota C-HR', 'White', 'main', 'L-3', 'ready'),
    ('GBA525', 'Toyota Highlander', 'Grey', 'main', 'M2-3', 'on_hold'),
    ('GBB404', 'Toyota Yaris', 'Blue', 'moorhouse', 'M1-1', 'needs_groom'),
    ('GBB505', 'Toyota Land Cruiser', 'Silver', 'moorhouse', 'R1-3', 'ready'),
    ('GBB616', 'Toyota Prius', 'Silver', 'moorhouse', 'R2-2', 'needs_groom'),
    ('GBC606', 'Toyota Camry', 'Grey', 'st-david', 'R1-2', 'ready'),
    ('GBC727', 'Toyota Hiace', 'White', 'st-david', 'M1-1', 'sold'),
    ('GBC838', 'Toyota bZ4X', 'Blue', 'st-david', 'R1-5', 'needs_groom');
$$;
revoke execute on function private.seed_cars() from public, anon, authenticated;

-- The cars already on the live board get the sample statuses too (any other car keeps Needs groom).
update public.cars c set status = s.status::public.car_status
from (values
  ('GBA101', 'ready'), ('GBA303', 'sold'), ('GBA414', 'ready'), ('GBA525', 'on_hold'),
  ('GBB505', 'ready'), ('GBC606', 'ready'), ('GBC727', 'sold')
) s (rego, status)
where c.rego = s.rego;
