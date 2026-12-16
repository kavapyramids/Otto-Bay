-- Phase 38, security review finding 3: a picked-up car forgets the status it had before it was sold. Needs
-- 20261225000200_two_grooms.sql applied first. Pure ASCII. Not written to run twice. No car is changed by it.
--
-- A groomer or mechanic who brings a picked-up car back leaves it sold, so its old status stayed, and taking Sold off later
-- could show a car as Ready that had no groom.
--
-- Step 0 (read-only, before applying; must be true):
--   select exists (select 1 from pg_trigger where tgname = 'cars_clear_sold_from' and tgrelid = 'public.cars'::regclass)
--     as trigger_there;
--
-- Rollback (before 20261225000200's): drop the trigger and run the create trigger from 20261225000200_two_grooms.sql, then
--   delete from supabase_migrations.schema_migrations where name = 'sold_from_pickup';

set local lock_timeout = '5s';

drop trigger cars_clear_sold_from on public.cars;
create trigger cars_clear_sold_from before insert or update on public.cars
  for each row when (new.sold_from is not null and (new.sold_at is null or new.picked_up_at is not null))
  execute function private.clear_sold_from();
