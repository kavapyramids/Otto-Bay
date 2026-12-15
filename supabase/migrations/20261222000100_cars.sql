-- Phase 35, slice 1: cars (docs/handoffs/phase-35.md). Needs 20261222000000_cars_enum.sql applied first, in its own
-- transaction. Pure ASCII. Not written to run twice. One transaction.
--
-- 1. Sold and On hold stop being statuses. A car's status is Needs groom or Ready; Sold (cars.sold_at, with its date)
--    and Unavailable (cars.unavailable, the old On hold) are flags beside it. Each car that is Sold or On hold today
--    keeps that as its flag and goes back to the status it had before it was marked (owner's answer 1, 15 Dec 2026),
--    read from task_log by private.old_status_conversion() (its comment has the rule). No car is deleted and no rego
--    changes; each converted car is kept in private.cars_converted_20261222. The car_status type keeps its old values (Postgres can't drop one);
--    the cars_status_kept check stops them being stored.
-- 2. New car details: registered (off: no rego yet, the key is the stock number), stock_no, new_or_used (blank on the
--    cars there are now), picked_up_at (a sold car that left the yard; the row stays for the Cars page) and
--    changed_at (the Cars page's Last change).
-- 3. Colours are a shared list (public.colours) that anyone signed in can add to (add_colour, with caps); a car's
--    colour must be in it. The cars' colours are tidied first (spaces trimmed, runs of spaces made one).
-- 4. Each person's Cars page columns (public.staff_prefs, set_car_columns).
-- 5. New functions: add_car, edit_car (registering a stock car renames its key in cars, tasks, task_log and
--    car_notes), set_car_flag (sales, team managers, branch and general managers and the admin), mark_picked_up,
--    add_colour, set_car_columns, car_notes_latest. Re-created: remove_car (refuses a sold car), finish_task (a groom
--    makes a sold car Ready too), and, for an app from before this release, save_car (same signature) and
--    set_car_status (Needs groom and Ready as before; Sold and On hold set the matching flag, for the roles that may).
--    Every write sets changed_at. private.seed_cars() (local stack only) uses the flags.
--
-- Rollback (one transaction, after rolling back the app and send-alerts), in this order:
--   alter table public.cars drop constraint cars_status_kept, drop constraint cars_key_fits,
--     drop constraint cars_picked_up_fits, drop constraint cars_colour_fkey;
--   update public.cars set status = 'on_hold' where unavailable;
--   update public.cars set status = 'sold' where sold_at is not null;
--     (a car with both becomes Sold; the status each had before is lost again)
--   delete from public.cars where picked_up_at is not null or not registered;
--     (or keep them by giving each a rego first; their jobs, history and notes stay, as for any removed car)
--   drop function public.add_car(text, boolean, text, text, text, text, text, text, text, text, text),
--     public.edit_car(text, boolean, text, text, text, text, text, text, text, text, text),
--     public.set_car_flag(text, text, boolean), public.mark_picked_up(text), public.add_colour(text, text),
--     public.set_car_columns(text[]), public.car_notes_latest(), private.old_status_conversion(),
--     private.car_key(boolean, text, text), private.car_label(text, boolean), private.board_car(text),
--     private.check_bay(text, text, text), private.check_body_type(text), private.check_colour(text),
--     private.car_note(public.staff, text), private.log_car_save(uuid, text, boolean, text, text, text, text),
--     private.sets_car_flags(public.staff_role);
--   drop table private.cars_converted_20261222;
--   then run, unchanged, the create or replace of save_car, set_car_status and remove_car from
--     20261221000100_teams.sql (there each is the text of an execute $sql$ ... $sql$; inside its do block: run that
--     text, from create or replace to end $fn$, followed by a semicolon), finish_task from
--     20261203000100_admin_role.sql and seed_cars from 20261202000000_two_yards.sql (those files hold the latest of
--     each; create or replace keeps each function's grants, so no grant is needed);
--   alter table public.cars drop column registered, drop column stock_no, drop column new_or_used,
--     drop column sold_at, drop column unavailable, drop column picked_up_at, drop column changed_at;
--   drop table public.staff_prefs, public.colours;
--   delete from supabase_migrations.schema_migrations where version = '20261222000100';
-- The log rows with the new actions stay (the enum values from 20261222000000_cars_enum.sql can't be dropped), and so
-- do the tidied colour names (the old columns take them as they are).

-- Applied while people use the board: wait at most 5 seconds for a table lock, then fail (and apply again).
set local lock_timeout = '5s';

-- 1. The shared colours. -------------------------------------------------------------------------------------------
-- The 17 starting colours are their own paints (their hex values live in src/lib/paint.ts). A colour someone adds
-- takes the closest of them. Nothing deletes a colour, and a colour on a car can't go (cars_colour_fkey).
create table public.colours (
  name text primary key,
  paint text not null constraint colours_paint check (paint in ('White', 'Pearl white', 'Silver', 'Grey', 'Gunmetal',
    'Black', 'Red', 'Maroon', 'Blue', 'Dark blue', 'Green', 'Yellow', 'Orange', 'Brown', 'Beige', 'Gold', 'Purple')),
  added_by uuid references public.staff (id),
  added_at timestamptz not null default now()
);
create unique index colours_name_lower on public.colours (lower(name));
revoke all on public.colours from public, anon, authenticated, service_role;
-- Staff read the name and paint only, not who added a colour or when.
grant select (name, paint) on public.colours to authenticated;
alter table public.colours enable row level security;
create policy "staff can read" on public.colours for select to authenticated using ((select private.is_staff()));

insert into public.colours (name, paint)
select v, v from unnest(array['White', 'Pearl white', 'Silver', 'Grey', 'Gunmetal', 'Black', 'Red', 'Maroon', 'Blue',
  'Dark blue', 'Green', 'Yellow', 'Orange', 'Brown', 'Beige', 'Gold', 'Purple']) v;
-- From the first read of cars to the end, no car is written: otherwise an old app's save_car could commit a car with a
-- colour that isn't in the list yet, and cars_colour_fkey below would fail and roll everything back. Access exclusive,
-- the lock the first alter table below takes anyway, so this never has to be raised later (raising a weaker lock
-- could deadlock with a save that read the car before and writes it after). Taken here, after colours is made, so
-- staff (locked by the colours foreign key) then cars is the same order as before. In a do block because the
-- Supabase CLI refuses a plain lock table outside one (20261219000000_one_notes.sql); it is held to the end all the
-- same. Reads of cars wait too, a moment longer than the alter table alone would make them.
do $$ begin lock table public.cars in access exclusive mode; end $$;
-- Each car's colour is tidied first, as add_colour tidies a name: spaces trimmed and runs of spaces made one, so
-- "White " and "White" are one colour. A name that is only spaces is left as it is.
update public.cars set colour = regexp_replace(trim(colour), ' {2,}', ' ', 'g')
where colour <> regexp_replace(trim(colour), ' {2,}', ' ', 'g') and trim(colour) <> '';
-- Two spellings of one colour that differ only in capitals (among the cars, or a car's and a listed one) stop the
-- migration, changing nothing: no spelling wins silently. Step 0 of docs/handoffs/phase-35-db-fixes.md lists them
-- first, so a manager can make them one spelling before the migration is applied.
do $$
declare
  v_clash text;
begin
  select string_agg(distinct c.colour, ', ' order by c.colour) into v_clash
  from public.cars c
  where exists (select 1 from (select colour as name from public.cars union select name from public.colours) o
                where lower(o.name) = lower(c.colour) and o.name <> c.colour);
  if v_clash is not null then
    raise exception 'Cars have colours that differ only in capitals: %. Make each one spelling first.', v_clash;
  end if;
end $$;
-- Any other colour a car has now joins the list with the Grey paint (how the map draws an unknown colour today).
insert into public.colours (name, paint)
select distinct c.colour, 'Grey' from public.cars c where not exists (select 1 from public.colours k where k.name = c.colour);

-- 2. The new car columns. ------------------------------------------------------------------------------------------
alter table public.cars
  add column registered boolean not null default true,
  add column stock_no text constraint cars_stock_no_format check (stock_no ~ '^[A-Z0-9]{1,8}$'),
  add column new_or_used text constraint cars_new_or_used check (new_or_used in ('new', 'used')),
  add column sold_at timestamptz,
  add column unavailable boolean not null default false,
  add column picked_up_at timestamptz,
  add column changed_at timestamptz not null default now(),
  add constraint cars_stock_no_key unique (stock_no);

-- 3. Sold and On hold become flags. --------------------------------------------------------------------------------
-- Owner's answer 1: each car that is Sold or On hold goes back to the status it had before it was marked, or Needs
-- groom when there is no usable record; it keeps Sold (sold_at, the time it was marked, or now) or Unavailable.
-- The only record of a status change is a car_status row in task_log (kept for good; nothing prunes it). It holds no
-- value: a change by hand (set_car_status) could have been to any status. One kind is certain: finish_task logs it
-- in the same transaction (same time, same person) as the finished row, and it only ever makes a car Ready. So, for
-- each car, counting only rows since it was last removed (a car added again starts as Needs groom):
-- - the marking is its newest car_status row, when that row was a change by hand;
-- - before it: the row before the marking (or the newest row, when that is a groom, so the marking wasn't logged);
-- - Ready when that row is a finished groom; Needs groom when it is a change by hand (its value isn't recorded and
--   could even have been Sold or On hold, which is never brought back), and Needs groom when there is no such row
--   (every car is added as Needs groom). Being groomed was never a stored status: a car with a groom in progress was
--   Needs groom, and finishing that job now makes it Ready.
-- - But Ready when an unflagged Groom job for the car was done after that (after the marking; with no logged marking,
--   after the row before it or the life start): the old finish_task left a Sold car Sold and logged no car_status, so
--   only the job shows the groom.
-- The read-only preview query in docs/handoffs/phase-35-db-fixes.md is this function's body, run on live before the
-- migration. Kept after the migration for the pgTAP tests (supabase/tests/cars.test.sql); it returns nothing once no
-- car is Sold or On hold. Drop it in Phase 36.
create function private.old_status_conversion()
returns table (rego text, old_status text, new_status text, sold_at timestamptz, unavailable boolean, source text)
language sql stable set search_path = '' as $$
  with marked as (
    select c.rego, c.status::text as old_status,
           (select max(r.at) from public.task_log r where r.rego = c.rego and r.action = 'car_removed') as life_start
    from public.cars c
    where c.status::text in ('sold', 'on_hold')
  ), changes as (
    select l.rego, l.at,
           exists (select 1 from public.task_log f where f.action = 'finished' and f.at = l.at and f.staff_id = l.staff_id)
             as groom,
           row_number() over (partition by l.rego order by l.at desc, l.id desc) as back
    from marked m
    join public.task_log l on l.rego = m.rego and l.action = 'car_status'
      and l.at > coalesce(m.life_start, '-infinity'::timestamptz)
  ), picked as (
    select m.rego, m.old_status, m.life_start,
           case when not last.groom then last.at end as marked_at,
           case when last.groom then last.at else prev.at end as before_at,
           case when last.groom then true else prev.groom end as before_groom
    from marked m
    left join changes last on last.rego = m.rego and last.back = 1
    left join changes prev on prev.rego = m.rego and prev.back = 2
  ), groomed as (
    select p.*,
           (select max(t.finished_at) from public.tasks t
            where t.rego = p.rego and t.type = 'Groom car' and t.status = 'done' and not t.flagged
              and t.finished_at > coalesce(p.marked_at, p.before_at, p.life_start, '-infinity'::timestamptz)) as groomed_at
    from picked p
  )
  select g.rego, g.old_status,
         case when g.groomed_at is not null or g.before_groom then 'ready' else 'needs_groom' end,
         case when g.old_status = 'sold' then coalesce(g.marked_at, now()) end,
         g.old_status = 'on_hold',
         case when g.groomed_at is not null
                then 'Ready: groomed after it was marked ' || case when g.old_status = 'sold' then 'Sold ' else 'On hold ' end
                     || to_char(g.groomed_at at time zone 'Pacific/Auckland', 'YYYY-MM-DD HH24:MI')
              when g.before_groom
                then 'Ready: a groom finished ' || to_char(g.before_at at time zone 'Pacific/Auckland', 'YYYY-MM-DD HH24:MI')
              when g.before_at is not null
                then 'Needs groom: changed by hand ' || to_char(g.before_at at time zone 'Pacific/Auckland', 'YYYY-MM-DD HH24:MI')
                     || ' to a status the log does not keep'
              when g.marked_at is not null then 'Needs groom: no change before it was marked'
              else 'Needs groom: no history' end
  from groomed g
  order by g.rego;
$$;
revoke all on function private.old_status_conversion() from public, anon, authenticated, service_role;

-- The record of each converted car, kept after the run (the CLI shows no notices), readable by nobody signed in.
-- Drop it in Phase 36 with old_status_conversion().
create table private.cars_converted_20261222 as select * from private.old_status_conversion();
revoke all on private.cars_converted_20261222 from public, anon, authenticated, service_role;
update public.cars c set status = v.new_status::public.car_status, sold_at = v.sold_at, unavailable = v.unavailable
from private.cars_converted_20261222 v
where c.rego = v.rego;

-- Last change: the newest history row for the car, or now.
update public.cars c set changed_at = coalesce((select max(l.at) from public.task_log l where l.rego = c.rego), now());

alter table public.cars
  add constraint cars_status_kept check (status in ('needs_groom', 'ready')),
  add constraint cars_key_fits check (registered or (stock_no is not null and rego = stock_no)),
  add constraint cars_picked_up_fits check (picked_up_at is null or (sold_at is not null and yard_id is null)),
  add constraint cars_colour_fkey foreign key (colour) references public.colours (name);

-- 4. Each person's Cars page columns. No row means every column. --------------------------------------------------
create table public.staff_prefs (
  staff_id uuid primary key references public.staff (id) on delete cascade,
  car_columns text[] not null
);
revoke all on public.staff_prefs from public, anon, authenticated, service_role;
grant select on public.staff_prefs to authenticated;
alter table public.staff_prefs enable row level security;
create policy "own prefs" on public.staff_prefs for select to authenticated
  using (staff_id = (select auth.uid()) and (select private.is_staff()));

-- 5. Helpers (run only inside the functions below, as their owner). -----------------------------------------------
-- A car as people see it: the rego, or "Stock 40217" for a car with no rego yet.
create function private.car_label(p_rego text, p_registered boolean) returns text
language sql immutable set search_path = '' as $$
  select case when coalesce(p_registered, true) then p_rego else 'Stock ' || p_rego end;
$$;

-- The car's key: its rego, or its stock number while it has no rego. Checks both.
create function private.car_key(p_registered boolean, p_rego text, p_stock text) returns text
language plpgsql immutable set search_path = '' as $$
declare
  v_rego text := nullif(upper(trim(coalesce(p_rego, ''))), '');
begin
  if p_stock is not null and p_stock !~ '^[A-Z0-9]{1,8}$' then
    raise exception 'Stock numbers are letters and numbers, up to 8.' using errcode = '22023';
  end if;
  if coalesce(p_registered, true) then
    if v_rego is null or v_rego !~ '^[A-Z0-9]{1,8}$' then
      raise exception 'Regos are letters and numbers, up to 8.' using errcode = '22023';
    end if;
    return v_rego;
  end if;
  if p_stock is null then raise exception 'Type the stock number.' using errcode = '22023'; end if;
  return p_stock;
end $$;

-- A car on the board (not picked up), locked for the change.
create function private.board_car(p_rego text) returns public.cars
language plpgsql set search_path = '' as $$
declare
  c public.cars;
begin
  select * into c from public.cars where rego = p_rego for update;
  if not found then raise exception 'Unknown car: %', coalesce(p_rego, ''); end if;
  if c.picked_up_at is not null then
    raise exception '% has been picked up.', private.car_label(c.rego, c.registered);
  end if;
  return c;
end $$;

-- The bay checks save_car has always made: both or neither, a bay that exists, and nobody else in it.
create function private.check_bay(p_rego text, p_yard text, p_slot text) returns void
language plpgsql stable set search_path = '' as $$
declare
  other public.cars;
begin
  if (p_yard is null) <> (p_slot is null) then raise exception 'A parked car needs both a yard and a slot.'; end if;
  if p_yard is null then return; end if;
  if not exists (select 1 from public.slots where yard_id = p_yard and code = p_slot) then
    raise exception 'No slot % in yard %.', p_slot, p_yard;
  end if;
  select * into other from public.cars where yard_id = p_yard and slot = p_slot and rego <> p_rego;
  if found then raise exception 'Slot % is taken by %.', p_slot, private.car_label(other.rego, other.registered); end if;
end $$;

create function private.check_body_type(p_body_type text) returns void
language plpgsql immutable set search_path = '' as $$
begin
  if p_body_type is not null and p_body_type not in ('hatch', 'sedan', 'suv', 'ute', 'van', 'people_mover') then
    raise exception 'Pick a body type from the list.' using errcode = '22023';
  end if;
end $$;

create function private.check_colour(p_colour text) returns void
language plpgsql stable set search_path = '' as $$
begin
  if not exists (select 1 from public.colours where name = p_colour) then
    raise exception 'Pick a colour from the list.' using errcode = '22023';
  end if;
end $$;

-- A note sent with a car change: cleaned, and within add_car_note's limits (as save_car and remove_car did).
create function private.car_note(me public.staff, p_note text) returns text
language plpgsql set search_path = '' as $$
declare
  v_note text := private.clean_note(p_note);
begin
  if v_note is not null then
    perform private.check_car_notes_on();
    perform private.check_car_note_cap(me.id);
  end if;
  return v_note;
end $$;

-- Phase 33's rule: a car on the board put into a different bay or yard is a move (it alerts); anything else is a save.
create function private.log_car_save(p_by uuid, p_rego text, p_existed boolean, p_old_yard text, p_old_slot text,
  p_yard text, p_slot text) returns void
language plpgsql set search_path = '' as $$
begin
  if p_existed and p_yard is not null and (p_old_yard is distinct from p_yard or p_old_slot is distinct from p_slot) then
    insert into public.task_log (staff_id, action, rego, note)
    values (p_by, 'car_moved', p_rego, left(private.car_place(p_yard, p_slot), 200));
  else
    insert into public.task_log (staff_id, action, rego) values (p_by, 'car_saved', p_rego);
  end if;
end $$;

-- Who may set Sold and Unavailable, and so bring a picked-up car back fresh: sales, team managers, branch and general
-- managers and the admin.
create function private.sets_car_flags(p_role public.staff_role) returns boolean
language sql immutable set search_path = '' as $$
  select p_role in ('sales', 'team_manager', 'manager', 'gm', 'admin');
$$;

revoke all on function private.car_label(text, boolean), private.car_key(boolean, text, text),
  private.board_car(text), private.check_bay(text, text, text), private.check_body_type(text),
  private.check_colour(text), private.car_note(public.staff, text),
  private.log_car_save(uuid, text, boolean, text, text, text, text), private.sets_car_flags(public.staff_role)
  from public, anon, authenticated, service_role;

-- 6. Adding and editing a car. --------------------------------------------------------------------------------------
-- Anyone signed in adds a car: New or Used, Needs groom or Ready, and a rego or (Registered off) a stock number as its
-- key. An empty rego or stock number counts as none. The arguments with defaults may be left out; a car left out of a
-- yard is not parked. A registered car picked up before comes back when it is added again, registered, with the same
-- rego (open question 4): its history and notes are kept and its pickup cleared. Someone who may set flags brings it
-- back fresh (not sold, not unavailable); anyone else brings it back still Sold, from the same date, and Unavailable as
-- it was, so only sales and managers un-sell a car. Any other match with a car's key (a picked-up stock car, a stock
-- number equal to a picked-up car's rego, or the reverse) is refused like a key in use. A rego is never another car's
-- stock number, nor a stock number another registered car's rego (both are kept in capitals, so case never matters).
create function public.add_car(p_rego text, p_registered boolean, p_stock_no text, p_new_or_used text, p_make text,
  p_colour text, p_status text, p_body_type text default null, p_yard text default null, p_slot text default null,
  p_note text default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  v_stock text := nullif(upper(trim(coalesce(p_stock_no, ''))), '');
  v_registered boolean := coalesce(p_registered, true);
  v_key text;
  v_note text;
  v_constraint text;
  was public.cars;
begin
  if me.role not in ('groomer', 'sales', 'team_manager', 'manager', 'gm', 'admin') then perform private.deny(); end if;
  -- Taken before any other lock (as in edit_car and save_car), so the rego and stock number checks below can't race.
  -- ponytail: one lock for every car add and edit; each takes milliseconds. Per-key locks if it ever waits.
  perform pg_advisory_xact_lock(hashtextextended('public.cars keys', 0));
  v_key := private.car_key(v_registered, p_rego, v_stock);
  if coalesce(trim(p_make), '') = '' then raise exception 'Type the make and model.' using errcode = '22023'; end if;
  if p_new_or_used is null or p_new_or_used not in ('new', 'used') then
    raise exception 'Pick New or Used.' using errcode = '22023';
  end if;
  if p_status is null or p_status not in ('needs_groom', 'ready') then
    raise exception 'A new car starts as Needs groom or Ready.' using errcode = '22023';
  end if;
  perform private.check_body_type(p_body_type);
  perform private.check_colour(p_colour);
  v_note := private.car_note(me, p_note);
  perform private.check_bay(v_key, p_yard, p_slot);
  select * into was from public.cars where rego = v_key for update;
  if was.rego is not null and (was.picked_up_at is null or not was.registered or not v_registered) then
    if v_registered then raise exception 'Rego already exists'; end if;
    raise exception 'That stock number is already used.';
  end if;
  if v_registered and exists (select 1 from public.cars where stock_no = v_key and rego <> v_key) then
    raise exception 'That rego is another car''s stock number.';
  end if;
  if exists (select 1 from public.cars where rego = v_stock and registered and rego <> v_key) then
    raise exception 'That stock number is another car''s rego.';
  end if;
  begin
    if was.rego is null then
      insert into public.cars (rego, registered, stock_no, new_or_used, make, colour, body_type, yard_id, slot, status)
      values (v_key, v_registered, v_stock, p_new_or_used, trim(p_make), p_colour, p_body_type, p_yard, p_slot,
              p_status::public.car_status);
    else
      update public.cars set stock_no = v_stock, new_or_used = p_new_or_used,
        make = trim(p_make), colour = p_colour, body_type = p_body_type, yard_id = p_yard, slot = p_slot,
        status = p_status::public.car_status, picked_up_at = null, changed_at = now(),
        sold_at = case when private.sets_car_flags(me.role) then null else sold_at end,
        unavailable = unavailable and not private.sets_car_flags(me.role)
      where rego = v_key;
    end if;
  exception when unique_violation then
    get stacked diagnostics v_constraint = constraint_name;
    if v_constraint = 'cars_pkey' then
      if v_registered then raise exception 'Rego already exists'; end if;
      raise exception 'That stock number is already used.';
    end if;
    if v_constraint = 'cars_stock_no_key' then raise exception 'That stock number is already used.'; end if;
    raise exception 'Slot % was just taken. Pick another bay.', p_slot;
  end;
  insert into public.task_log (staff_id, action, rego) values (me.id, 'car_saved', v_key);
  if v_note is not null then perform private.carry_note(v_key, v_note, me.id, now()); end if;
end $$;

-- Anyone signed in edits a car on the board: its details, its bay (a move logs car_moved as before), and, for a car
-- with no rego yet, its rego (Registered on). Registering logs car_registered with the old stock number as its note
-- (open question 5). When the rego differs from the stock number it renames the key in cars, tasks, task_log and
-- car_notes in this one transaction, moving only this car's own rows: those since it was last added under that key,
-- that is after the newest car_removed for the key. That is exact for a stock car: a picked-up stock car never comes
-- back (add_car), its row is never deleted, so an earlier car with the key can only have ended with remove_car, which
-- logs car_removed as it deletes. A rego the same as the stock number keeps the key (and then the stock number too).
-- A rego is never changed or taken away here. Never touches the status or the flags. New or Used left blank keeps
-- what the car has.
create function public.edit_car(p_key text, p_registered boolean, p_rego text, p_stock_no text, p_make text,
  p_colour text, p_new_or_used text default null, p_body_type text default null, p_yard text default null,
  p_slot text default null, p_note text default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  v_stock text := nullif(upper(trim(coalesce(p_stock_no, ''))), '');
  v_key text;
  v_note text;
  v_constraint text;
  v_since timestamptz;
  c public.cars;
begin
  if me.role not in ('groomer', 'sales', 'team_manager', 'manager', 'gm', 'admin') then perform private.deny(); end if;
  if coalesce(trim(p_make), '') = '' then raise exception 'Type the make and model.' using errcode = '22023'; end if;
  -- add_car's lock, first, for the rego and stock number checks below.
  perform pg_advisory_xact_lock(hashtextextended('public.cars keys', 0));
  -- Registering rewrites the car's jobs and notes. Nothing locks the car to add a job (create_task) or a note
  -- (add_car_note), so one written under the old key while this runs would be left behind. So job writes, and below
  -- note writes, wait until this commits, and two registrations queue. Jobs are taken before the car, in
  -- finish_task's order (job, then car); notes after the car, in remove_car's and carry_note's order (car, then note),
  -- so neither deadlocks with this. Still possible: a job sent to the old stock number after this commits (from a
  -- screen not yet refreshed) stays under that number, as a job for any rego that isn't a car does today.
  -- ponytail: blocks every job and note write for the few milliseconds a registration takes; registering is rare.
  if coalesce(p_registered, false)
     and exists (select 1 from public.cars where rego = upper(trim(p_key)) and not registered) then
    lock table public.tasks in share row exclusive mode;
  end if;
  c := private.board_car(upper(trim(p_key)));
  if c.registered then
    if not coalesce(p_registered, true) then raise exception 'A car with a rego stays registered.' using errcode = '22023'; end if;
    v_key := private.car_key(true, p_rego, v_stock);
    if v_key <> c.rego then raise exception 'A car''s rego can''t be changed.' using errcode = '22023'; end if;
  elsif coalesce(p_registered, false) then
    v_key := private.car_key(true, p_rego, v_stock);
    if v_key = c.rego and v_stock is distinct from c.stock_no then
      raise exception 'The rego is the same as the stock number, so keep the stock number.' using errcode = '22023';
    end if;
  else
    v_key := private.car_key(false, null, v_stock);
    if v_key <> c.rego then
      raise exception 'Register the car before changing its stock number.' using errcode = '22023';
    end if;
  end if;
  -- As in add_car; the car's own stock number and rego don't count (a rego the same as its stock number is fine).
  if exists (select 1 from public.cars where stock_no = v_key and rego <> c.rego) then
    raise exception 'That rego is another car''s stock number.';
  end if;
  if exists (select 1 from public.cars where rego = v_stock and registered and rego <> c.rego) then
    raise exception 'That stock number is another car''s rego.';
  end if;
  if p_new_or_used is not null and p_new_or_used not in ('new', 'used') then
    raise exception 'Pick New or Used.' using errcode = '22023';
  end if;
  perform private.check_body_type(p_body_type);
  perform private.check_colour(p_colour);
  v_note := private.car_note(me, p_note);
  perform private.check_bay(c.rego, p_yard, p_slot);
  begin
    if v_key <> c.rego then
      lock table public.car_notes in share row exclusive mode;
      v_since := coalesce((select max(at) from public.task_log where rego = c.rego and action = 'car_removed'),
                          '-infinity');
      update public.cars set rego = v_key, registered = true where rego = c.rego;
      update public.tasks set rego = v_key where rego = c.rego and created_at > v_since;
      update public.task_log set rego = v_key where rego = c.rego and at > v_since;
      update public.car_notes set rego = v_key where rego = c.rego and created_at > v_since;
    end if;
    if not c.registered and coalesce(p_registered, false) then
      insert into public.task_log (staff_id, action, rego, note) values (me.id, 'car_registered', v_key, c.rego);
    end if;
    update public.cars set registered = registered or coalesce(p_registered, false), stock_no = v_stock,
      new_or_used = coalesce(p_new_or_used, new_or_used), make = trim(p_make), colour = p_colour,
      body_type = p_body_type, yard_id = p_yard, slot = p_slot, changed_at = now()
    where rego = v_key;
  exception when unique_violation then
    get stacked diagnostics v_constraint = constraint_name;
    if v_constraint = 'cars_pkey' then raise exception 'Rego already exists'; end if;
    if v_constraint = 'cars_stock_no_key' then raise exception 'That stock number is already used.'; end if;
    raise exception 'Slot % was just taken. Pick another bay.', p_slot;
  end;
  -- Registering on its own is logged once (car_registered); with a move, the move is logged too.
  if v_key = c.rego or (p_yard is not null and (c.yard_id is distinct from p_yard or c.slot is distinct from p_slot)) then
    perform private.log_car_save(me.id, v_key, true, c.yard_id, c.slot, p_yard, p_slot);
  end if;
  if v_note is not null then perform private.carry_note(v_key, v_note, me.id, now()); end if;
end $$;

revoke execute on function public.add_car(text, boolean, text, text, text, text, text, text, text, text, text),
  public.edit_car(text, boolean, text, text, text, text, text, text, text, text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.add_car(text, boolean, text, text, text, text, text, text, text, text, text),
  public.edit_car(text, boolean, text, text, text, text, text, text, text, text, text) to authenticated;

-- 7. Flags, picking up and removing. --------------------------------------------------------------------------------
-- Sold (with the date) and Unavailable, on or off: sales, team managers, branch and general managers and the admin.
-- Only a real change is written and logged (car_flag, note Sold, Not sold, Unavailable or Available).
create function public.set_car_flag(p_rego text, p_flag text, p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  c public.cars;
  v_note text;
begin
  if not private.sets_car_flags(me.role) then
    raise exception 'Only sales and managers can change Sold or Unavailable.' using errcode = '42501';
  end if;
  if p_flag is null or p_flag not in ('sold', 'unavailable') or p_on is null then
    raise exception 'Pick Sold or Unavailable.' using errcode = '22023';
  end if;
  c := private.board_car(upper(trim(p_rego)));
  if p_flag = 'sold' then
    if (c.sold_at is not null) = p_on then return; end if;
    update public.cars set sold_at = case when p_on then now() end, changed_at = now() where rego = c.rego;
    v_note := case when p_on then 'Sold' else 'Not sold' end;
  else
    if c.unavailable = p_on then return; end if;
    update public.cars set unavailable = p_on, changed_at = now() where rego = c.rego;
    v_note := case when p_on then 'Unavailable' else 'Available' end;
  end if;
  insert into public.task_log (staff_id, action, rego, note) values (me.id, 'car_flag', c.rego, v_note);
end $$;

-- Owner's answer 3: anyone signed in marks a sold car picked up. It leaves the yard (its bay is freed) and the row
-- stays, so the Cars page can show it for 30 days. Nothing deletes it. Not while it has a job that isn't done or
-- cancelled.
create function public.mark_picked_up(p_rego text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  c public.cars;
begin
  if me.role not in ('groomer', 'sales', 'team_manager', 'manager', 'gm', 'admin') then perform private.deny(); end if;
  -- No job is written while this runs, so none can be added to the car between the check below and the pickup. The
  -- same lock as edit_car, in the same order (jobs, then the car); see edit_car. Picking up is rare.
  lock table public.tasks in share row exclusive mode;
  c := private.board_car(upper(trim(p_rego)));
  if c.sold_at is null then raise exception 'Only a sold car can be picked up.'; end if;
  -- A picked-up car is never on the board again, so a job left on it would never be done.
  if exists (select 1 from public.tasks where rego = c.rego and status not in ('done', 'cancelled')) then
    raise exception '% still has a job waiting. Finish or remove it first.', private.car_label(c.rego, c.registered);
  end if;
  update public.cars set picked_up_at = now(), yard_id = null, slot = null, changed_at = now() where rego = c.rego;
  insert into public.task_log (staff_id, action, rego) values (me.id, 'car_picked_up', c.rego);
end $$;

revoke execute on function public.set_car_flag(text, text, boolean), public.mark_picked_up(text)
  from public, anon, authenticated, service_role;
grant execute on function public.set_car_flag(text, text, boolean), public.mark_picked_up(text) to authenticated;

-- As 20261221000100_teams.sql, but a sold car is picked up, not removed, and a picked-up car stays.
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
  delete from public.cars where rego = v_rego;
  insert into public.task_log (staff_id, action, rego) values (me.id, 'car_removed', v_rego);
  if v_note is not null then perform private.carry_note(v_rego, v_note, me.id, now()); end if;
end $$;

-- 8. For an app from before this release (until Phase 36 drops them). ----------------------------------------------
-- Owner's answer 2: until Phase 36 a person sets the status by hand only as Needs groom or Ready (the Map pop-up's
-- pair). Sold and On hold from an old app set the matching flag, for the roles that may; anyone else gets
-- set_car_flag's refusal. Only a real change is written and logged, as before.
create or replace function public.set_car_status(p_rego text, p_status public.car_status)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  v_rego text := upper(trim(p_rego));
  c public.cars;
begin
  if me.role not in ('groomer', 'sales', 'team_manager', 'manager', 'gm', 'admin') then perform private.deny(); end if;
  if p_status::text in ('sold', 'on_hold') then
    perform public.set_car_flag(v_rego, case when p_status::text = 'sold' then 'sold' else 'unavailable' end, true);
    return;
  end if;
  c := private.board_car(v_rego);
  if c.status = p_status then return; end if;
  update public.cars set status = p_status, changed_at = now() where rego = v_rego;
  insert into public.task_log (staff_id, action, rego) values (me.id, 'car_status', v_rego);
end $$;

-- The latest save_car (20261221000100_teams.sql), same signature and refusals, for an app from before this release:
-- the colour must be in the list, Changed is kept, a picked-up car is only brought back by adding it again, and only
-- a registered one, with add_car's rule for Sold and Unavailable, the bay checks are the shared helper's, and a new
-- car's rego can't be another car's stock number.
create or replace function public.save_car(p_rego text, p_make text, p_colour text, p_yard text default null,
  p_slot text default null, p_is_new boolean default false, p_note text default null, p_body_type text default 'keep')
returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  v_rego text := upper(trim(p_rego));
  v_note text;
  v_constraint text;
  c public.cars;
begin
  if me.role not in ('groomer', 'sales', 'team_manager', 'manager', 'gm', 'admin') then perform private.deny(); end if;
  -- add_car's lock, first, for the stock number check below.
  perform pg_advisory_xact_lock(hashtextextended('public.cars keys', 0));
  v_note := private.car_note(me, p_note);
  if p_body_type is distinct from 'keep' then perform private.check_body_type(p_body_type); end if;
  perform private.check_colour(p_colour);
  perform private.check_bay(v_rego, p_yard, p_slot);
  -- Where the car was, read under a lock, so two saves of one car can't both count as the move.
  select * into c from public.cars where rego = v_rego for update;
  if c.rego is null and exists (select 1 from public.cars where stock_no = v_rego) then
    raise exception 'That rego is another car''s stock number.';
  end if;
  if c.picked_up_at is not null then
    if not p_is_new then raise exception '% has been picked up.', private.car_label(c.rego, c.registered); end if;
    -- An old app adds only registered cars, so a picked-up stock car with this key is another car.
    if not c.registered then raise exception 'Rego already exists'; end if;
    begin
      update public.cars set make = trim(p_make), colour = p_colour, yard_id = p_yard, slot = p_slot,
        body_type = case when p_body_type = 'keep' then body_type else p_body_type end,
        status = 'needs_groom', picked_up_at = null, changed_at = now(),
        sold_at = case when private.sets_car_flags(me.role) then null else sold_at end,
        unavailable = unavailable and not private.sets_car_flags(me.role)
      where rego = v_rego;
    exception when unique_violation then
      raise exception 'Slot % was just taken. Pick another bay.', p_slot;
    end;
  elsif p_is_new then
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
        slot = excluded.slot, changed_at = now(),
        body_type = case when p_body_type = 'keep' then public.cars.body_type else excluded.body_type end;
    exception when unique_violation then
      raise exception 'Slot % was just taken. Pick another bay.', p_slot;
    end;
  end if;
  perform private.log_car_save(me.id, v_rego, c.rego is not null and c.picked_up_at is null, c.yard_id, c.slot,
    p_yard, p_slot);
  if v_note is not null then perform private.carry_note(v_rego, v_note, me.id, now()); end if;
end $$;

-- 9. A finished, unflagged Groom job makes its car Ready, sold or not, while it is on the board. ---------------------
create or replace function public.finish_task(p_task uuid, p_note text default null, p_flagged boolean default false)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  v_rego text;
begin
  if me.role not in ('groomer', 'admin') then perform private.deny(); end if;
  update public.tasks
  set status = 'done', finished_at = now(), finish_note = nullif(trim(p_note), ''), flagged = coalesce(p_flagged, false)
  where id = p_task and status = 'in_progress' and assigned_to = me.id;
  if not found then raise exception 'Only your job in progress can be finished.'; end if;
  insert into public.task_log (staff_id, action, task_id) values (me.id, 'finished', p_task);

  update public.cars c set status = 'ready', changed_at = now()
  from public.tasks t
  where t.id = p_task and t.type = 'Groom car' and not t.flagged and c.rego = t.rego and c.status <> 'ready'
    and c.picked_up_at is null
  returning c.rego into v_rego;
  if v_rego is not null then
    insert into public.task_log (staff_id, action, rego) values (me.id, 'car_status', v_rego);
  end if;
end $$;

-- 10. Colours, columns and the newest notes. ------------------------------------------------------------------------
-- Anyone signed in adds a colour, with the closest paint. The name is NFKC-normalised, trimmed, its runs of spaces
-- made one and its first letter a capital; A to Z, the macron vowels, spaces and hyphens only, 2 to 20 of them, so no
-- hidden character gets in. A name already in the list (any capitals) returns that name and adds nothing. At most 5
-- new colours a person in 24 hours (counted from their colour_added rows) and 80 added colours in all, since there are
-- no permissions on it. Returns the name stored.
create function public.add_colour(p_name text, p_paint text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  v text := regexp_replace(trim(normalize(coalesce(p_name, ''), NFKC)), ' {2,}', ' ', 'g');
  v_macrons constant text := chr(256) || chr(274) || chr(298) || chr(332) || chr(362) || chr(257) || chr(275)
    || chr(299) || chr(333) || chr(363);
  v_found text;
begin
  if me.role not in ('groomer', 'sales', 'team_manager', 'manager', 'gm', 'admin') then perform private.deny(); end if;
  -- The bay names' letters (20261216000000_bay_names.sql): A to Z and the ten macron vowels, nothing else that
  -- looks like a letter.
  if length(v) not between 2 and 20
     or v !~ ('^[A-Za-z' || v_macrons || '][A-Za-z' || v_macrons || ' -]+$') then
    raise exception 'Colour names use letters, spaces and hyphens, 2 to 20 of them.' using errcode = '22023';
  end if;
  v := upper(left(v, 1)) || substr(v, 2);
  -- ponytail: one lock for every colour added; a few a day at most, so it never waits long.
  perform pg_advisory_xact_lock(hashtextextended('public.add_colour', 0));
  select name into v_found from public.colours where lower(name) = lower(v);
  if found then return v_found; end if;
  if (select count(*) from public.task_log
      where staff_id = me.id and action = 'colour_added' and at > now() - interval '24 hours') >= 5 then
    raise exception 'You''ve added 5 colours today. Try again tomorrow.';
  end if;
  if (select count(*) from public.colours where added_by is not null) >= 80 then
    raise exception 'The colour list is full. Ask your manager.';
  end if;
  begin
    insert into public.colours (name, paint, added_by) values (v, p_paint, me.id);
  exception when check_violation or not_null_violation then
    raise exception 'Pick the closest paint for this colour.' using errcode = '22023';
  end;
  insert into public.task_log (staff_id, action, note) values (me.id, 'colour_added', v);
  return v;
end $$;

-- The signed-in person's Cars page columns, in their order: at least one, each once, from the page's list.
create function public.set_car_columns(p_columns text[]) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
begin
  if me.role not in ('groomer', 'sales', 'team_manager', 'manager', 'gm', 'admin') then perform private.deny(); end if;
  if coalesce(cardinality(p_columns), 0) = 0 then raise exception 'Pick at least one column.' using errcode = '22023'; end if;
  if array_ndims(p_columns) <> 1 then raise exception 'Send the columns as one list.' using errcode = '22023'; end if;
  if exists (select 1 from unnest(p_columns) c
             where c is null or c not in ('rego', 'stock', 'colour', 'model', 'body', 'status', 'notes', 'where', 'changed')) then
    raise exception 'That column isn''t on the Cars page.' using errcode = '22023';
  end if;
  if cardinality(p_columns) <> (select count(distinct c) from unnest(p_columns) c) then
    raise exception 'Each column can be picked once.' using errcode = '22023';
  end if;
  insert into public.staff_prefs (staff_id, car_columns) values (me.id, p_columns)
  on conflict (staff_id) do update set car_columns = excluded.car_columns;
end $$;

-- The Cars page's Notes column: each car's newest note (no author; open question 7), for the cars on the board and
-- those picked up in the last 30 days.
create function public.car_notes_latest() returns table (rego text, body text, at timestamptz)
language sql stable security definer set search_path = '' as $$
  select distinct on (n.rego) n.rego, n.body, n.created_at
  from public.car_notes n
  join public.cars c on c.rego = n.rego
  where (select private.is_staff()) and (select private.car_notes_on())
    and (c.picked_up_at is null or c.picked_up_at > now() - interval '30 days')
  order by n.rego, n.created_at desc, n.id desc;
$$;

revoke execute on function public.add_colour(text, text), public.set_car_columns(text[]), public.car_notes_latest()
  from public, anon, authenticated, service_role;
grant execute on function public.add_colour(text, text), public.set_car_columns(text[]), public.car_notes_latest()
  to authenticated;

-- 11. Sample cars (local stack only): the sold and on-hold ones as flags, every car New or Used. --------------------
create or replace function private.seed_cars() returns void
language sql security definer set search_path = '' as $$
  insert into public.cars (rego, make, colour, yard_id, slot, status, new_or_used, sold_at, unavailable)
  select v.rego, v.make, v.colour, s.yard_id, s.code, v.status::public.car_status, v.new_or_used,
         case when v.sold then now() end, v.unavailable
  from (values
    ('GBA101', 'Toyota RAV4', 'White', 'moorhouse', 'L-1', 'ready', 'used', false, false),
    ('GBA202', 'Toyota Corolla', 'Red', 'moorhouse', 'M1-2', 'needs_groom', 'used', false, false),
    ('GBA303', 'Toyota Hilux', 'Black', 'moorhouse', 'R2-4', 'ready', 'used', true, false),
    ('GBA414', 'Toyota C-HR', 'White', 'moorhouse', 'L-3', 'ready', 'new', false, false),
    ('GBA525', 'Toyota Highlander', 'Grey', 'st-david', 'M2-3', 'needs_groom', 'used', false, true),
    ('GBB404', 'Toyota Yaris', 'Blue', 'moorhouse', 'M1-1', 'needs_groom', 'new', false, false),
    ('GBB505', 'Toyota Land Cruiser', 'Silver', 'moorhouse', 'R1-3', 'ready', 'used', false, false),
    ('GBB616', 'Toyota Prius', 'Silver', 'moorhouse', 'R2-2', 'needs_groom', 'used', false, false),
    ('GBC606', 'Toyota Camry', 'Grey', 'st-david', 'R1-2', 'ready', 'new', false, false),
    ('GBC727', 'Toyota Hiace', 'White', 'st-david', 'M1-1', 'needs_groom', 'used', true, false),
    ('GBC838', 'Toyota bZ4X', 'Blue', 'st-david', 'R1-5', 'needs_groom', 'new', false, false)
  ) v (rego, make, colour, yard_id, slot, status, new_or_used, sold, unavailable)
  left join public.slots s on s.yard_id = v.yard_id and s.code = v.slot;
$$;
