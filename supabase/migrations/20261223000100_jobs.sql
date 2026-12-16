-- Phase 36, slice 2: jobs (docs/handoffs/phase-36.md, "Database as built"). Needs 20261223000000_jobs_enum.sql
-- applied first, in its own transaction. Pure ASCII. Not written to run twice. One transaction.
--
-- 1. The jobs people send are Groom car, Fill tank, Move car, Service and Other. Move to storage yard, Drop off for
--    work, Airport pickup and Customer pickup prep can't be sent any more (a trigger refuses a new open one); rows of
--    those types keep their names, and the open ones finish as they always did (no car moves).
-- 2. New tasks columns: team (the queue: groomers or service, the mechanics'), fuel (half or full: Fill tank, or
--    Groom's "Fill the tank too"; on a finished job, what the tank was filled to), move_to_yard or move_to_place (Move
--    car), back_rego with back_to_yard or back_to_place (one car to bring back in the same job), and status_before
--    (the car's status when a Groom or Service job was sent, put back when it is cancelled). A Service job says what
--    needs doing in details ("Job details", required for Service). Service jobs are the mechanics', Groom jobs the
--    groomers'; Fill tank, Move car and Other go to either.
--    cars.away_note: where a car went that isn't a yard ("the panel shop"); cleared when the car gets a bay.
-- 3. What a job does to its car's status (the table in the handoff): Groom sent makes a Ready car Needs groom, Service
--    sent makes the car Needs service; finished unflagged, Groom makes it Ready (not while a Service job is open) and
--    Service makes it Needs groom; a flagged finish changes nothing; cancelling the last open Groom or Service job puts
--    back the status from before the first of them was sent, whatever order they are cancelled in. Move car finished
--    unflagged moves the car (and the car to bring back) to the bay the driver picked, or to Another place.
-- 4. The mechanics' queue works as the groomers' does: a job goes to Any mechanic (whoever is free takes it) or to a
--    named mechanic. Mechanics (the role from 20261223000000_jobs_enum.sql) work it, groomers work theirs, the admin
--    works both. A team manager may now be in the service team.
-- 5. Re-created: create_task and update_task (new signatures; the old ones stay for an open old app), finish_task
--    (new signature; the old one refuses a Move car job), claim_task, start_task, cancel_task, release_task,
--    set_shift_status, set_car_status (refuses Needs groom and Ready: "Send a job instead."; a mechanic may call it as
--    a groomer can), check_team. New: private.lock_worker (a named groomer or mechanic for the job's queue), in place
--    of private.lock_groomer in create_task, update_task and release_task.
--
-- Rollback (one transaction, after rolling back the app and send-alerts), in this order:
--   update public.tasks set status = 'cancelled' where status in ('queued', 'in_progress')
--     and (type in ('Fill tank', 'Move car', 'Service') or team = 'service');
--     (an old app can't show or finish these; the finished ones stay, as rows of a type it doesn't know)
--   update public.cars set status = 'needs_groom' where status = 'needs_service';
--   update public.staff set team = 'new_cars' where role = 'team_manager' and team = 'service';
--     (or make that person sales first on the Staff page)
--   drop trigger tasks_no_old_job_types on public.tasks; drop trigger cars_clear_away_note on public.cars;
--   drop trigger cars_keep_job_cars on public.cars; drop trigger cars_rename_back_rego on public.cars;
--   drop function public.create_task(public.task_type, text, text, public.task_priority, timestamptz, timestamptz, text,
--     uuid, date, public.staff_team, text, text, text, text, text, text),
--     public.update_task(uuid, text, text, public.task_priority, timestamptz, timestamptz, timestamptz, uuid, date,
--     public.staff_team, text, text, text, text, text, text),
--     public.finish_task(uuid, text, boolean, text, text, text),
--     private.refuse_old_job_type(), private.clear_away_note(), private.keep_job_cars(), private.rename_back_rego(),
--     private.works_any(public.staff), private.works_team(public.staff, public.staff_team),
--     private.lock_worker(uuid, public.staff_team), private.clean_job_text(text),
--     private.job_fields(public.task_type, text, public.staff_team, text, text, text, text, text, text, text),
--     private.job_car(public.task_type, text, uuid), private.set_job_status(uuid, public.cars, public.car_status),
--     private.move_on_finish(uuid, public.tasks, text, text), private.move_one(uuid, text, text, text, text);
--   then run, unchanged, the create or replace of: create_task (9 arguments; it says create function there, so write
--     create or replace), update_task (9 arguments, the same), start_task and set_shift_status from
--     20261205000000_booked_jobs.sql; claim_task from 20261215000000_admin_actions_hidden.sql; cancel_task and
--     release_task from 20261203000100_admin_role.sql; finish_task (3 arguments) and set_car_status from the latest
--     Phase 35 cars migration; check_team from 20261221000100_teams.sql (the text of its execute $sql$ ... $sql$);
--     create or replace keeps each function's grants;
--   alter table public.staff drop constraint staff_team_fits_role, add constraint staff_team_fits_role check (coalesce(
--     case role when 'groomer' then team = 'groomers' when 'sales' then team is null or team in ('new_cars',
--     'used_cars', 'service') when 'team_manager' then team in ('new_cars', 'used_cars') else team is null end, false));
--   alter table public.cars drop constraint cars_status_kept, add constraint cars_status_kept
--     check (status in ('needs_groom', 'ready')), drop column away_note;
--   alter table public.tasks drop constraint tasks_service_details, drop constraint tasks_team_fits, drop column team,
--     drop column fuel, drop column move_to_yard, drop column move_to_place, drop column back_rego,
--     drop column back_to_yard, drop column back_to_place, drop column status_before;
--   delete from supabase_migrations.schema_migrations where version = '20261223000100';
-- The enum values from 20261223000000_jobs_enum.sql stay (Postgres can't drop one); finished rows of the new types
-- keep them.

-- Applied while people use the board: wait at most 5 seconds for a table lock, then fail (and apply again).
set local lock_timeout = '5s';

-- 1. The data design. -----------------------------------------------------------------------------------------------
-- Every new column is null on the jobs there are now (team is groomers), so every row already passes every check.
alter table public.tasks
  add column team public.staff_team not null default 'groomers'
    constraint tasks_team check (team in ('groomers', 'service')),
  add column fuel text constraint tasks_fuel check (fuel in ('half', 'full')),
  add column move_to_yard text references public.yards (id),
  add column move_to_place text constraint tasks_move_to_place check (length(move_to_place) between 1 and 60),
  add column back_rego text constraint tasks_back_rego check (back_rego ~ '^[A-Z0-9]{1,8}$'),
  add column back_to_yard text references public.yards (id),
  add column back_to_place text constraint tasks_back_to_place check (length(back_to_place) between 1 and 60),
  add column status_before public.car_status,
  add constraint tasks_fuel_fits check (case when type = 'Fill tank' then fuel is not null
                                             else fuel is null or type = 'Groom car' end),
  add constraint tasks_service_details check (type <> 'Service' or btrim(details) <> ''),
  add constraint tasks_team_fits check (case type when 'Service' then team = 'service'
                                                  when 'Groom car' then team = 'groomers' else true end),
  add constraint tasks_move_fits check (case when type = 'Move car' then rego is not null
      and num_nonnulls(move_to_yard, move_to_place) = 1
      and (back_rego is null and back_to_yard is null and back_to_place is null
           or back_rego <> rego and num_nonnulls(back_to_yard, back_to_place) = 1)
    else num_nonnulls(move_to_yard, move_to_place, back_rego, back_to_yard, back_to_place) = 0 end),
  add constraint tasks_status_before_fits check (status_before is null or type in ('Groom car', 'Service'));

alter table public.cars
  add column away_note text constraint cars_away_note check (length(away_note) between 1 and 60),
  drop constraint cars_status_kept,
  add constraint cars_status_kept check (status in ('needs_groom', 'ready', 'needs_service'));

-- A team manager may lead the service team.
alter table public.staff drop constraint staff_team_fits_role,
  add constraint staff_team_fits_role check (coalesce(case role
    when 'groomer' then team = 'groomers'
    when 'sales' then team is null or team in ('new_cars', 'used_cars', 'service')
    when 'team_manager' then team in ('new_cars', 'used_cars', 'service')
    else team is null end, false));

-- The same rule with words, for the Staff page functions (as 20261221000100_teams.sql otherwise).
create or replace function private.check_team(p_role public.staff_role, p_team public.staff_team) returns void
language plpgsql immutable set search_path = '' as $$
begin
  if p_role = 'team_manager' and (p_team is null or p_team not in ('new_cars', 'used_cars', 'service')) then
    raise exception 'A team manager needs the new cars, used cars or service department.';
  end if;
  if p_team is not null and not (case p_role
       when 'groomer' then p_team = 'groomers'
       when 'sales' then p_team <> 'groomers'
       when 'team_manager' then true
       else false end) then
    raise exception 'That team doesn''t fit their role.';
  end if;
end $$;

-- 2. Triggers. ------------------------------------------------------------------------------------------------------
-- The retired job types can't be sent (an open job of one is refused); finished and cancelled rows keep their names.
create function private.refuse_old_job_type() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.type = 'Customer pickup prep' then
    raise exception 'Customer pickup prep is now a Groom job. Reload the app.';
  end if;
  raise exception 'Move jobs are now Move car. Reload the app.';
end $$;
create trigger tasks_no_old_job_types before insert or update of type on public.tasks
  for each row when (new.type in ('Move to main yard', 'Move to storage yard', 'Drop off for work', 'Airport pickup',
                                 'Customer pickup prep')
                     and new.status in ('queued', 'in_progress'))
  execute function private.refuse_old_job_type();

-- A car that gets a bay is no longer away, however it got there (a Move car job, the car form, an old app).
create function private.clear_away_note() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.away_note := null;
  return new;
end $$;
create trigger cars_clear_away_note before insert or update on public.cars
  for each row when (new.yard_id is not null and new.away_note is not null)
  execute function private.clear_away_note();

-- A car can't be picked up or removed while any job waits on it or is in progress (the car to bring back included,
-- jobs of the old types too), so a job never outlives its car. Same words as mark_picked_up.
create function private.keep_job_cars() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.picked_up_at is null then return new; end if;
  if exists (select 1 from public.tasks t where t.status in ('queued', 'in_progress')
             and (t.rego = old.rego or t.back_rego = old.rego)) then
    raise exception '% still has a job waiting. Finish or remove it first.', private.car_label(old.rego, old.registered);
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger cars_keep_job_cars before delete or update of picked_up_at on public.cars
  for each row when (old.picked_up_at is null)
  execute function private.keep_job_cars();

-- Registering a stock car (edit_car) renames its key in tasks.rego; the car to bring back is renamed here, with the
-- same rule: only rows since the car was last added under that key. A job already open under the new rego (sent while
-- that rego wasn't on the Cars list) can't end up beside an open job of the same kind (job_car's rule, same words).
-- edit_car holds the tasks lock while it registers, so no job is sent in between.
create function private.rename_back_rego() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_since timestamptz := coalesce((select max(at) from public.task_log where rego = old.rego and action = 'car_removed'),
                                  '-infinity');
  v_type public.task_type;
begin
  select a.type into v_type from public.tasks a join public.tasks b on b.type = a.type
  where a.status in ('queued', 'in_progress') and (a.rego = old.rego or a.back_rego = old.rego) and a.created_at > v_since
    and b.status in ('queued', 'in_progress') and (b.rego = new.rego or b.back_rego = new.rego)
  limit 1;
  if found then
    raise exception '% already has a % job waiting.', private.car_label(new.rego, new.registered),
      case v_type when 'Groom car' then 'Groom' else v_type::text end using errcode = '22023';
  end if;
  update public.tasks set back_rego = new.rego where back_rego = old.rego and created_at > v_since;
  return new;
end $$;
create trigger cars_rename_back_rego after update of rego on public.cars
  for each row when (old.rego <> new.rego)
  execute function private.rename_back_rego();

-- 3. Helpers (run only inside the functions below, as their owner). -----------------------------------------------
-- Who works jobs at all: groomers, mechanics and the admin.
create function private.works_any(me public.staff) returns boolean
language sql immutable set search_path = '' as $$
  select me.role in ('groomer', 'mechanic', 'admin');
$$;

-- Who works one queue: groomers the groomers', mechanics the mechanics' (team service). The admin works both.
create function private.works_team(me public.staff, p_team public.staff_team) returns boolean
language sql immutable set search_path = '' as $$
  select me.role = 'admin' or case p_team
    when 'groomers' then me.role = 'groomer'
    when 'service' then me.role = 'mechanic'
    else false end is true;
$$;

-- The person a job is sent or put back to, locked while it is: an active groomer for the groomers' queue, an active
-- mechanic for the mechanics'. As private.lock_groomer, which stays for the old functions.
create function private.lock_worker(p_worker uuid, p_team public.staff_team) returns public.staff
language plpgsql set search_path = '' as $$
declare
  g public.staff;
begin
  select * into g from public.staff where id = p_worker for no key update;
  if not found or not g.active or g.role is distinct from (case p_team when 'service' then 'mechanic' else 'groomer'
                                                           end)::public.staff_role then
    if p_team = 'service' then raise exception 'Pick a mechanic who''s on the board, or Any mechanic.'; end if;
    raise exception 'Pick a groomer who''s on the board, or Any groomer.';
  end if;
  return g;
end $$;

-- Free text people type, cleaned: the text-direction controls (U+202A to U+202E, U+2066 to U+2069) that could make it
-- read differently from what it says come out, written as escapes so this file stays ASCII.
create function private.clean_job_text(p_text text) returns text
language sql immutable set search_path = '' as $$
  select trim(regexp_replace(p_text, '[\u202A-\u202E\u2066-\u2069]', '', 'g'));
$$;

-- A job's fields, checked and cleaned for its type, in a tasks row (only these fields are set). Fields a type doesn't
-- use are dropped. The words are the app's (cleanJobFields in src/domain/jobs.ts). Service jobs are the mechanics',
-- Groom jobs the groomers'; the others go to either (no team means the groomers', or the mechanics' for Service).
create function private.job_fields(p_type public.task_type, p_rego text, p_team public.staff_team, p_details text,
  p_fuel text, p_move_to_yard text, p_move_to_place text, p_back_rego text, p_back_to_yard text,
  p_back_to_place text) returns public.tasks
language plpgsql stable set search_path = '' as $$
declare
  j public.tasks;
  clean_place text;
begin
  j.team := coalesce(p_team, case when p_type = 'Service' then 'service' else 'groomers' end::public.staff_team);
  if j.team not in ('groomers', 'service') then
    raise exception 'Pick the groomers or the mechanics.' using errcode = '22023';
  end if;
  if p_type = 'Service' and j.team <> 'service' then
    raise exception 'Service jobs are for the mechanics.' using errcode = '22023';
  end if;
  if p_type = 'Groom car' and j.team <> 'groomers' then
    raise exception 'Groom jobs are for the groomers.' using errcode = '22023';
  end if;
  j.details := coalesce(private.clean_job_text(p_details), '');
  if length(j.details) > 200 then
    raise exception 'Job details can be up to 200 characters.' using errcode = '22023';
  end if;
  if p_type = 'Service' and j.details = '' then
    raise exception 'Say what needs doing in Job details.' using errcode = '22023';
  end if;
  if p_type in ('Groom car', 'Fill tank') then
    j.fuel := nullif(lower(trim(p_fuel)), '');
    if (j.fuel is null and p_type = 'Fill tank') or j.fuel not in ('half', 'full') then
      raise exception 'Pick Half or Full.' using errcode = '22023';
    end if;
  end if;
  if p_type <> 'Move car' then return j; end if;
  if p_rego is null then raise exception 'Pick a car on the Cars list.' using errcode = '22023'; end if;
  j.move_to_yard := nullif(trim(p_move_to_yard), '');
  j.move_to_place := nullif(private.clean_job_text(regexp_replace(coalesce(p_move_to_place, ''), '[[:cntrl:]]', ' ',
    'g')), '');
  j.back_rego := nullif(upper(trim(p_back_rego)), '');
  if j.back_rego is not null then
    if j.back_rego !~ '^[A-Z0-9]{1,8}$' then
      raise exception 'Regos are letters and numbers, up to 8.' using errcode = '22023';
    end if;
    if j.back_rego = p_rego then raise exception 'Pick a different car to bring back.' using errcode = '22023'; end if;
    j.back_to_yard := nullif(trim(p_back_to_yard), '');
    j.back_to_place := nullif(private.clean_job_text(regexp_replace(coalesce(p_back_to_place, ''), '[[:cntrl:]]', ' ',
      'g')), '');
  end if;
  foreach clean_place in array array[j.move_to_place, j.back_to_place] loop
    if length(clean_place) > 60 then raise exception 'A place can be up to 60 characters.' using errcode = '22023'; end if;
  end loop;
  if num_nonnulls(j.move_to_yard, j.move_to_place) <> 1
     or (j.move_to_yard is not null and not exists (select 1 from public.yards where id = j.move_to_yard)) then
    raise exception 'Pick a yard or Another place.' using errcode = '22023';
  end if;
  if j.back_rego is not null and (num_nonnulls(j.back_to_yard, j.back_to_place) <> 1
     or (j.back_to_yard is not null and not exists (select 1 from public.yards where id = j.back_to_yard))) then
    raise exception 'Pick a yard or Another place for the car to bring back.' using errcode = '22023';
  end if;
  return j;
end $$;

-- The car a job is for, locked while the job is sent or changed: a picked-up car takes no job, Move car needs a car on
-- the Cars list, and a car has at most one open job of each kind (the car to bring back counts for Move car). A rego
-- that isn't on the list comes back as an empty row. The advisory lock keeps two sends of the same kind for a rego
-- that isn't a car from both getting in. Call it after locking tasks (lock order: tasks, then car).
create function private.job_car(p_type public.task_type, p_rego text, p_task uuid) returns public.cars
language plpgsql set search_path = '' as $$
declare
  c public.cars;
  v_label text;
begin
  if p_rego is null then return c; end if;
  perform pg_advisory_xact_lock(hashtext('job car ' || p_rego));
  -- No key update, not share: a Groom or Service job writes the car's status straight after.
  select * into c from public.cars where rego = p_rego for no key update;
  v_label := coalesce(private.car_label(c.rego, c.registered), p_rego);
  if c.picked_up_at is not null then
    raise exception '% has been picked up, so it cannot take a job.', v_label using errcode = '22023';
  end if;
  if c.rego is null and p_type = 'Move car' then
    raise exception 'Move car needs a car that is on the Cars list. % is not on it.', p_rego using errcode = '22023';
  end if;
  if exists (select 1 from public.tasks t where t.status in ('queued', 'in_progress') and t.id is distinct from p_task
             and t.type = p_type and (t.rego = p_rego or t.back_rego = p_rego)) then
    raise exception '% already has a % job waiting.', v_label,
      case p_type when 'Groom car' then 'Groom' else p_type::text end using errcode = '22023';
  end if;
  return c;
end $$;

-- Writes a car's new status and logs car_status, only for a car on the board whose status really changes.
create function private.set_job_status(p_by uuid, c public.cars, p_status public.car_status) returns void
language plpgsql set search_path = '' as $$
begin
  if c.rego is null or c.picked_up_at is not null or p_status is null or c.status = p_status then return; end if;
  update public.cars set status = p_status, changed_at = now() where rego = c.rego;
  insert into public.task_log (staff_id, action, rego) values (p_by, 'car_status', c.rego);
end $$;

-- Puts one unparked car (its row already locked) in the bay picked in a yard, or at another place, and logs the move:
-- car_moved with where it went (the place as typed for another place).
create function private.move_one(p_by uuid, p_rego text, p_yard text, p_place text, p_slot text) returns void
language plpgsql set search_path = '' as $$
declare
  v_slot text := nullif(trim(p_slot), '');
  c public.cars;
begin
  select * into c from public.cars where rego = p_rego;
  if p_yard is not null and v_slot is null then
    raise exception 'Pick a bay in % for %.', (select name from public.yards where id = p_yard),
      private.car_label(c.rego, c.registered) using errcode = '22023';
  end if;
  if p_yard is null then v_slot := null; end if;
  perform private.check_bay(p_rego, p_yard, v_slot);
  begin
    update public.cars set yard_id = p_yard, slot = v_slot, away_note = p_place, changed_at = now() where rego = p_rego;
  exception when unique_violation then
    raise exception 'Slot % was just taken. Pick another bay.', v_slot;
  end;
  insert into public.task_log (staff_id, action, rego, note)
  values (p_by, 'car_moved', p_rego, left(coalesce(p_place, private.car_place(p_yard, v_slot)), 200));
end $$;

-- A finished, unflagged Move car job: the car (and the car to bring back) go where the job says, each to the bay the
-- driver picked. Both cars are unparked first, so two cars can swap bays.
create function private.move_on_finish(p_by uuid, t public.tasks, p_slot text, p_back_slot text) returns void
language plpgsql set search_path = '' as $$
begin
  perform 1 from public.cars where rego in (t.rego, t.back_rego) order by rego for update;
  if not exists (select 1 from public.cars where rego = t.rego) then raise exception 'Unknown car: %', t.rego; end if;
  if t.back_rego is not null and not exists (select 1 from public.cars where rego = t.back_rego) then
    raise exception 'Unknown car: %', t.back_rego;
  end if;
  update public.cars set yard_id = null, slot = null where rego in (t.rego, t.back_rego);
  perform private.move_one(p_by, t.rego, t.move_to_yard, t.move_to_place, p_slot);
  if t.back_rego is not null then
    perform private.move_one(p_by, t.back_rego, t.back_to_yard, t.back_to_place, p_back_slot);
  end if;
end $$;

revoke all on function private.refuse_old_job_type(), private.clear_away_note(), private.keep_job_cars(),
  private.rename_back_rego(), private.works_any(public.staff), private.works_team(public.staff, public.staff_team),
  private.lock_worker(uuid, public.staff_team), private.clean_job_text(text),
  private.job_fields(public.task_type, text, public.staff_team, text, text, text, text, text, text, text),
  private.job_car(public.task_type, text, uuid), private.set_job_status(uuid, public.cars, public.car_status),
  private.move_one(uuid, text, text, text, text), private.move_on_finish(uuid, public.tasks, text, text)
  from public, anon, authenticated, service_role;

-- 4. Sending and changing a job. ------------------------------------------------------------------------------------
-- Every argument, no defaults, so an old app's call (9 named arguments) still reaches the old signature below.
-- Groomers and mechanics don't send jobs. A named groomer or mechanic who is busy needs "Add to queue" or "I'll sort it
-- myself", as before.
create function public.create_task(
  p_type public.task_type,
  p_details text,
  p_rego text,
  p_priority public.task_priority,
  p_start_by timestamptz,
  p_done_by timestamptz,
  p_choice text,
  p_assigned_to uuid,
  p_scheduled_for date,
  p_team public.staff_team,
  p_fuel text,
  p_move_to_yard text,
  p_move_to_place text,
  p_back_rego text,
  p_back_to_yard text,
  p_back_to_place text
) returns uuid  -- the new task id, or null for "I'll sort it myself"
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  v_rego text := nullif(upper(trim(p_rego)), '');
  j public.tasks;
  g public.staff;
  c public.cars;
  v_status public.car_status;
  v_id uuid;
begin
  if me.role in ('groomer', 'mechanic') then perform private.deny(); end if;
  if p_choice is not null and p_choice not in ('queue', 'self') then
    raise exception 'Unknown choice: %', p_choice;
  end if;
  perform private.check_booked_day(p_scheduled_for);
  j := private.job_fields(p_type, v_rego, p_team, p_details, p_fuel, p_move_to_yard, p_move_to_place, p_back_rego,
    p_back_to_yard, p_back_to_place);

  if p_assigned_to is not null then
    g := private.lock_worker(p_assigned_to, j.team);
    if p_choice is null and (p_scheduled_for is null or p_scheduled_for <= private.yard_today())
       and exists (select 1 from public.tasks where assigned_to = g.id and status = 'in_progress') then
      raise exception '% is busy: choose "Add to queue" or "I''ll sort it myself".', g.name;
    end if;
  end if;

  if p_choice = 'self' then
    insert into public.task_log (staff_id, action, rego) values (me.id, 'sorted_myself', v_rego);
    return null;
  end if;

  lock table public.tasks in row exclusive mode;
  -- The two cars of a Move car job are locked in rego order, as move_on_finish and update_task lock them.
  if j.back_rego < v_rego then perform private.job_car('Move car', j.back_rego, null); end if;
  c := private.job_car(p_type, v_rego, null);
  if j.back_rego > v_rego then perform private.job_car('Move car', j.back_rego, null); end if;
  if c.rego is not null and p_type in ('Groom car', 'Service') then
    -- What a cancel puts back is the same for every open Groom or Service job on the car: the status from before the
    -- first of them was sent (finish_task moves it on when one is finished). So the order they are cancelled in
    -- doesn't matter. A job sent before this release saved none, so only a saved one is copied (review L-A).
    j.status_before := coalesce((select o.status_before from public.tasks o where o.rego = c.rego
      and o.type in ('Groom car', 'Service') and o.status in ('queued', 'in_progress') and o.status_before is not null
      limit 1), c.status);
    v_status := case when p_type = 'Service' then 'needs_service'::public.car_status
                     when c.status = 'ready' then 'needs_groom'::public.car_status end;
  end if;

  insert into public.tasks (type, details, rego, priority, start_by, done_by, created_by, assigned_to, scheduled_for,
    team, fuel, move_to_yard, move_to_place, back_rego, back_to_yard, back_to_place, status_before)
  values (p_type, j.details, v_rego, p_priority, p_start_by, p_done_by, me.id, p_assigned_to, p_scheduled_for, j.team,
    j.fuel, j.move_to_yard, j.move_to_place, j.back_rego, j.back_to_yard, j.back_to_place, j.status_before)
  returning id into v_id;
  insert into public.task_log (staff_id, action, task_id, rego) values (me.id, 'created', v_id, v_rego);
  perform private.set_job_status(me.id, c, v_status);
  return v_id;
end $$;

-- The old app's create_task: a job for the groomers, with none of the new fields. Its grants stay.
create or replace function public.create_task(
  p_type public.task_type,
  p_details text default '',
  p_rego text default null,
  p_priority public.task_priority default null,
  p_start_by timestamptz default null,
  p_done_by timestamptz default null,
  p_choice text default null,
  p_assigned_to uuid default null,
  p_scheduled_for date default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
begin
  return public.create_task(p_type, p_details, p_rego, p_priority, p_start_by, p_done_by, p_choice, p_assigned_to,
    p_scheduled_for, 'groomers'::public.staff_team, null::text, null::text, null::text, null::text, null::text,
    null::text);
end $$;

-- Change a queued job: as before (the person who sent it, a branch or general manager, or the admin; the stale-edit
-- check; the booked day checked only when it changes), plus the new fields. The type never changes. The car of a Groom
-- or Service job can't change, since sending it changed that car's status.
create function public.update_task(
  p_task uuid,
  p_details text,
  p_rego text,
  p_priority public.task_priority,
  p_start_by timestamptz,
  p_done_by timestamptz,
  p_expected_edited_at timestamptz,
  p_assigned_to uuid,
  p_scheduled_for date,
  p_team public.staff_team,
  p_fuel text,
  p_move_to_yard text,
  p_move_to_place text,
  p_back_rego text,
  p_back_to_yard text,
  p_back_to_place text
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  t public.tasks;
  j public.tasks;
  v_type public.task_type;
  v_rego text := nullif(upper(trim(p_rego)), '');
  v_car text;
begin
  if me.role in ('groomer', 'mechanic') then perform private.deny(); end if;
  -- The fields are checked first, from the job's type (which never changes), so the named person can be locked for the
  -- right queue before the job is (lock order: staff, then tasks, as create_task and claim_task).
  select type into v_type from public.tasks where id = p_task;
  if not found then raise exception 'Unknown task: %', p_task; end if;
  j := private.job_fields(v_type, v_rego, p_team, p_details, p_fuel, p_move_to_yard, p_move_to_place, p_back_rego,
    p_back_to_yard, p_back_to_place);
  if p_assigned_to is not null then perform private.lock_worker(p_assigned_to, j.team); end if;
  lock table public.tasks in row exclusive mode;
  select * into t from public.tasks where id = p_task for update;
  if t.created_by <> me.id and me.role not in ('manager', 'gm', 'admin') then perform private.deny(); end if;
  if t.status <> 'queued' then raise exception 'Only a queued task can be changed.'; end if;
  if t.edited_at is distinct from p_expected_edited_at then
    raise exception 'Someone just changed this job. Check it and try again.';
  end if;
  if p_scheduled_for is distinct from t.scheduled_for then perform private.check_booked_day(p_scheduled_for); end if;
  if v_rego is distinct from t.rego and t.type in ('Groom car', 'Service') then
    raise exception 'A Groom or Service job keeps its car. Cancel it and send a new one.' using errcode = '22023';
  end if;
  -- The cars that change are locked in rego order, as create_task and move_on_finish lock them.
  for v_car in select k from unnest(array[case when v_rego is distinct from t.rego then v_rego end,
                 case when j.back_rego is distinct from t.back_rego then j.back_rego end]) k
               where k is not null order by k loop
    perform private.job_car(case when v_car = v_rego then t.type else 'Move car' end, v_car, p_task);
  end loop;
  update public.tasks
  set details = j.details, rego = v_rego, priority = p_priority, start_by = p_start_by,
      done_by = p_done_by, assigned_to = p_assigned_to, scheduled_for = p_scheduled_for, team = j.team, fuel = j.fuel,
      move_to_yard = j.move_to_yard, move_to_place = j.move_to_place, back_rego = j.back_rego,
      back_to_yard = j.back_to_yard, back_to_place = j.back_to_place, edited_at = now()
  where id = p_task;
  insert into public.task_log (staff_id, action, task_id, rego) values (me.id, 'edited', p_task, v_rego);
end $$;

-- The old app's 9-argument update keeps the new fields as they are. Its grants stay; the 8-argument one calls it.
create or replace function public.update_task(
  p_task uuid,
  p_details text,
  p_rego text,
  p_priority public.task_priority,
  p_start_by timestamptz,
  p_done_by timestamptz,
  p_expected_edited_at timestamptz,
  p_assigned_to uuid,
  p_scheduled_for date
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  t public.tasks;
begin
  -- Read before the lock: if it changes in between, so does edited_at, and the stale-edit check refuses.
  select * into t from public.tasks where id = p_task;
  perform public.update_task(p_task, p_details, p_rego, p_priority, p_start_by, p_done_by, p_expected_edited_at,
    p_assigned_to, p_scheduled_for, t.team, t.fuel, t.move_to_yard, t.move_to_place, t.back_rego, t.back_to_yard,
    t.back_to_place);
end $$;

-- 5. Working a job. -------------------------------------------------------------------------------------------------
-- "I'm on it": anyone who works the job's queue (groomers for the groomers', mechanics for the mechanics', the admin
-- for both) with nothing in progress. As 20261215000000_admin_actions_hidden.sql otherwise; the words for the wrong queue
-- come after whose job it is, before its day.
create or replace function public.claim_task(p_task uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  v_rego text;
  v_owner text;
  v_status public.task_status;
  v_day date;
  v_team public.staff_team;
begin
  if not private.works_any(me) then perform private.deny(); end if;
  perform 1 from public.staff where id = me.id and active and role = me.role and team is not distinct from me.team
    for no key update;
  if not found then perform private.deny(); end if;
  if exists (select 1 from public.tasks where assigned_to = me.id and status = 'in_progress') then
    raise exception 'You already have a job in progress. Finish it first.';
  end if;
  update public.tasks set assigned_to = me.id, status = 'in_progress', started_at = now()
  where id = p_task and status = 'queued' and assigned_to is null and private.works_team(me, team)
    and (scheduled_for is null or scheduled_for <= private.yard_today())
  returning rego into v_rego;
  if not found then
    select t.status, case when s.role = 'admin' and me.role <> 'admin' then 'Office' else s.name end, t.scheduled_for,
      t.team
    into v_status, v_owner, v_day, v_team
    from public.tasks t left join public.staff s on s.id = t.assigned_to
    where t.id = p_task;
    if not found then raise exception 'Unknown task: %', p_task; end if;
    if v_status = 'in_progress' then raise exception '%''s already on it.', v_owner; end if;
    if v_status <> 'queued' then raise exception 'This task is already over.'; end if;
    if v_owner is not null then raise exception 'That job is for %.', v_owner; end if;
    if not private.works_team(me, v_team) then
      raise exception 'That job is for %.', case v_team when 'service' then 'the mechanics' else 'the groomers' end;
    end if;
    if v_day > private.yard_today() then
      raise exception 'This job is booked for %. It can''t be started before then.', to_char(v_day, 'FMDay FMDD FMMonth');
    end if;
    raise exception 'That job just changed. Try again.';
  end if;
  insert into public.task_log (staff_id, action, task_id, rego) values (me.id, 'claimed', p_task, v_rego);
end $$;

-- Start your own queued job: anyone who works jobs. As 20261205000000_booked_jobs.sql otherwise.
create or replace function public.start_task(p_task uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  v_day date;
begin
  if not private.works_any(me) then perform private.deny(); end if;
  perform 1 from public.staff where id = me.id and active and role = me.role and team is not distinct from me.team
    for no key update;
  if not found then perform private.deny(); end if;
  if exists (select 1 from public.tasks where assigned_to = me.id and status = 'in_progress') then
    raise exception 'You already have a job in progress. Finish it first.';
  end if;
  update public.tasks set status = 'in_progress', started_at = now()
  where id = p_task and status = 'queued' and assigned_to = me.id
    and (scheduled_for is null or scheduled_for <= private.yard_today());
  if not found then
    if not exists (select 1 from public.tasks where id = p_task) then raise exception 'Unknown task: %', p_task; end if;
    if not exists (select 1 from public.tasks where id = p_task and status = 'queued') then
      raise exception 'Only a queued task can be started.';
    end if;
    select scheduled_for into v_day from public.tasks where id = p_task and assigned_to = me.id;
    if v_day > private.yard_today() then
      raise exception 'This job is booked for %. It can''t be started before then.', to_char(v_day, 'FMDay FMDD FMMonth');
    end if;
    raise exception 'That job isn''t in your queue.';
  end if;
  insert into public.task_log (staff_id, action, task_id) values (me.id, 'started', p_task);
end $$;

-- Finish your own job in progress, with a note and the flag as before, plus: what the tank was filled to (a job with
-- fuel keeps what was asked when this is blank), and for Move car the bay picked for the car and for the car to bring
-- back. What it does to the cars is the table in the handoff. Every argument, no defaults (the old one is below).
create function public.finish_task(p_task uuid, p_note text, p_flagged boolean, p_fuel text, p_slot text,
  p_back_slot text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  v_fuel text := nullif(lower(trim(p_fuel)), '');
  t public.tasks;
  c public.cars;
begin
  if not private.works_any(me) then perform private.deny(); end if;
  if v_fuel not in ('half', 'full') then raise exception 'Pick Half or Full.' using errcode = '22023'; end if;
  -- Lock order, as cancel_task: tasks, then a Groom or Service job's car, then the jobs (this one and the car's other
  -- open Groom or Service job), so a finish and a cancel on one car can't deadlock. Under the tasks lock a Groom or
  -- Service job's car can't change (update_task refuses it, and edit_car waits for the lock).
  lock table public.tasks in row exclusive mode;
  select * into c from public.cars
  where rego = (select rego from public.tasks where id = p_task and type in ('Groom car', 'Service'))
  for no key update;
  update public.tasks
  set status = 'done', finished_at = now(), finish_note = nullif(trim(p_note), ''), flagged = coalesce(p_flagged, false),
      fuel = case when fuel is not null then coalesce(v_fuel, fuel) end
  where id = p_task and status = 'in_progress' and assigned_to = me.id
  returning * into t;
  if not found then raise exception 'Only your job in progress can be finished.'; end if;
  insert into public.task_log (staff_id, action, task_id) values (me.id, 'finished', p_task);
  if t.rego is null then return; end if;
  if t.type = 'Move car' then
    if not t.flagged then perform private.move_on_finish(me.id, t, p_slot, p_back_slot); end if;
    return;
  end if;
  if t.type not in ('Groom car', 'Service') then return; end if;
  -- The car's other open Groom or Service job now puts back what this job alone leaves: Service done, Needs groom;
  -- Groom done, Ready; flagged, what sending it made (Needs service, or Needs groom for a Groom on a Ready car). Also
  -- when this job was sent before the release and saved nothing; only a flagged Groom job then can't say, so the other
  -- job keeps its own (review L-A).
  update public.tasks o set status_before = case
    when t.flagged and t.type = 'Service' then 'needs_service'::public.car_status
    when t.flagged and t.status_before is null then o.status_before
    when t.flagged and t.status_before = 'ready' then 'needs_groom'::public.car_status
    when t.flagged then t.status_before
    when t.type = 'Service' then 'needs_groom'::public.car_status
    else 'ready'::public.car_status end
  where o.rego = t.rego and o.type in ('Groom car', 'Service') and o.status in ('queued', 'in_progress');
  if t.flagged then return; end if;
  perform private.set_job_status(me.id, c, case
    when t.type = 'Service' then 'needs_groom'::public.car_status
    when exists (select 1 from public.tasks o where o.rego = t.rego and o.type = 'Service'
                 and o.status in ('queued', 'in_progress')) then null
    else 'ready'::public.car_status end);
end $$;

-- The old app's finish_task: as the new one with nothing new, but a Move car job needs the bay, so it is refused.
-- create or replace keeps its grants.
create or replace function public.finish_task(p_task uuid, p_note text default null, p_flagged boolean default false)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.tasks where id = p_task and type = 'Move car') then
    raise exception 'Reload the app to finish this job.';
  end if;
  perform public.finish_task(p_task, p_note, p_flagged, null::text, null::text, null::text);
end $$;

-- Cancel: as 20261203000100_admin_role.sql, and a Groom or Service job puts its car's status back: an open Service job
-- on the car wins (Needs service), then an open Groom job (Needs groom), else the status saved on the job (the same on
-- every open Groom or Service job on the car; see create_task). Jobs from before this release saved no status, so
-- cancelling them changes none.
create or replace function public.cancel_task(p_task uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  t public.tasks;
  c public.cars;
begin
  -- finish_task's lock order: tasks, then the car, then the job.
  lock table public.tasks in row exclusive mode;
  select * into c from public.cars
  where rego = (select rego from public.tasks where id = p_task and type in ('Groom car', 'Service'))
  for no key update;
  select * into t from public.tasks where id = p_task for update;
  if not found then raise exception 'Unknown task: %', p_task; end if;
  if t.status in ('done', 'cancelled') then raise exception 'This task is already over.'; end if;
  if not (me.role in ('manager', 'gm', 'admin') or (t.created_by = me.id and t.status = 'queued')) then
    perform private.deny();
  end if;
  update public.tasks set status = 'cancelled' where id = p_task;
  insert into public.task_log (staff_id, action, task_id) values (me.id, 'cancelled', p_task);
  if t.status_before is null or t.rego is null then return; end if;
  perform private.set_job_status(me.id, c, case
    when exists (select 1 from public.tasks o where o.rego = t.rego and o.type = 'Service'
                 and o.status in ('queued', 'in_progress')) then 'needs_service'::public.car_status
    when exists (select 1 from public.tasks o where o.rego = t.rego and o.type = 'Groom car'
                 and o.status in ('queued', 'in_progress')) then 'needs_groom'::public.car_status
    else t.status_before end);
end $$;

-- Put a job in progress back: as 20261203000100_admin_role.sql, to Any or a named person of the job's queue (a groomer
-- for the groomers', a mechanic for the mechanics'). The queue only changes while a job waits, so it is read unlocked.
create or replace function public.release_task(p_task uuid, p_to uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  v_rego text;
begin
  if me.role not in ('manager', 'gm', 'admin') then perform private.deny(); end if;
  if p_to is not null then
    perform private.lock_worker(p_to, coalesce((select team from public.tasks where id = p_task), 'groomers'));
  end if;
  update public.tasks set status = 'queued', started_at = null, assigned_to = p_to
  where id = p_task and status = 'in_progress'
  returning rego into v_rego;
  if not found then
    if not exists (select 1 from public.tasks where id = p_task) then raise exception 'Unknown task: %', p_task; end if;
    raise exception 'Only a job in progress can be put back.';
  end if;
  insert into public.task_log (staff_id, action, task_id, rego) values (me.id, 'released', p_task, v_rego);
end $$;

-- On shift, On break or Off: anyone who works jobs (groomers, mechanics, the admin). As 20261205000000_booked_jobs.sql
-- otherwise: Off moves your live queued jobs to the shared list of their queue (Any groomer, or Any mechanic).
create or replace function public.set_shift_status(p_status public.shift_status) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
begin
  if not private.works_any(me) then perform private.deny(); end if;
  update public.staff set shift_status = p_status where id = me.id and shift_status is distinct from p_status;
  if found then
    insert into public.task_log (staff_id, action) values (me.id, 'shift_changed');
    if p_status = 'off' then
      with moved as (
        update public.tasks set assigned_to = null
        where assigned_to = me.id and status = 'queued'
          and (scheduled_for is null or scheduled_for <= private.yard_today())
        returning id, rego
      )
      insert into public.task_log (staff_id, action, task_id, rego, note)
      select me.id, 'reassigned', id, rego, me.name || ' is off' from moved;
    end if;
  end if;
end $$;

-- 6. Nobody sets a status by hand. An old app's Sold and On hold still set the flag (set_car_flag's rules).
create or replace function public.set_car_status(p_rego text, p_status public.car_status)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
begin
  if me.role not in ('groomer', 'mechanic', 'sales', 'team_manager', 'manager', 'gm', 'admin') then
    perform private.deny();
  end if;
  if p_status::text in ('sold', 'on_hold') then
    perform public.set_car_flag(upper(trim(p_rego)), case when p_status::text = 'sold' then 'sold' else 'unavailable' end,
      true);
    return;
  end if;
  raise exception 'Send a job instead.' using errcode = '22023';
end $$;

-- 7. The new signatures are for signed-in staff only, like the ones they sit beside.
revoke execute on function
  public.create_task(public.task_type, text, text, public.task_priority, timestamptz, timestamptz, text, uuid, date,
    public.staff_team, text, text, text, text, text, text),
  public.update_task(uuid, text, text, public.task_priority, timestamptz, timestamptz, timestamptz, uuid, date,
    public.staff_team, text, text, text, text, text, text),
  public.finish_task(uuid, text, boolean, text, text, text)
  from public, anon, authenticated, service_role;
grant execute on function
  public.create_task(public.task_type, text, text, public.task_priority, timestamptz, timestamptz, text, uuid, date,
    public.staff_team, text, text, text, text, text, text),
  public.update_task(uuid, text, text, public.task_priority, timestamptz, timestamptz, timestamptz, uuid, date,
    public.staff_team, text, text, text, text, text, text),
  public.finish_task(uuid, text, boolean, text, text, text)
  to authenticated;
