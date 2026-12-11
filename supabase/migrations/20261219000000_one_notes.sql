-- Phase 30: one place for notes on a car (Karlos, 11 Dec 2026: "in the notes, that's where they put damages, the
-- photos, everything"). Before this a car had two: the optional one-line "Note" typed when a car was added, moved or
-- removed (kept on that change's task_log row, action car_saved or car_removed), and the Damage notes list
-- (public.car_notes, with photos). The app now has only the list, called Notes. Pure ASCII. Not written to run twice.
--
-- The whole migration is ONE statement (a do block), so it is one transaction however it is run: the Supabase CLI
-- runs a migration file without a transaction of its own, where a plain lock table is refused and a failure half way
-- would leave the first steps applied. Function definitions are run with execute inside it.
--
-- What it does, in order:
--   1. Locks cars and task_log against writes (reads go on), so a car save already under way finishes first and is
--      copied, and none can write a change note while this runs.
--   2. private.carry_note: puts one note into a car's Notes, cleaned the way add_car_note cleans it, and skips it when
--      that car already has a note with exactly the same text (so nothing is ever doubled, and running the copy
--      again later adds nothing). Private, no execute rights for anyone but its owner.
--   3. Copies every old change note into Notes, oldest first, under the person who typed it and the time they saved
--      it (task_log has both: staff_id and at). The same text twice on one car is copied once, at its first time.
--      Removed cars are included: a removed car's Notes still show on its History. The admin's (KP's) old notes are
--      left out: since 20261215000000_admin_actions_hidden.sql the admin's task_log rows are readable by an admin only,
--      and car_notes are read by all staff. "Admin" is private.admin_ids(), the logins whose role is admin now, the
--      same list the task_log rule uses. Those notes stay on their log rows, untouched.
--   4. save_car and remove_car keep the same signatures (so their grants, authenticated only, are kept and the app
--      already deployed keeps working), but a note sent to them now goes into the car's Notes, under the caller, at
--      the time of the save, instead of onto the log row. The log row is still written, with no note.
--
-- The old notes stay on their task_log rows (nothing is deleted); the new app no longer shows them there. task_log.note
-- is also used for other things (why a job moved, PIN and password entries), so the column stays. A later migration
-- may drop the p_note argument from save_car and remove_car once no open tab can still send it; it should run step 3
-- again first (carry_note skips what is already there).
--
-- Who may write is unchanged: save_car and remove_car are for every staff role (20261217000000), and so is
-- add_car_note. This migration does not apply add_car_note's 30-a-day cap to a note sent through save_car or
-- remove_car; 20261219000100_car_note_cap_on_save.sql, which runs straight after it, does.
--
-- Applying it: at a quiet time, as step 1 blocks every write to cars and task_log (car saves, job changes, sign-ins
-- that log) until it commits; it takes a second or two at most. Before applying it on live, count what it will copy
-- and the Notes there are now, and count Notes again afterwards (it adds at most the first number):
--   select count(*) from public.task_log l where l.action in ('car_saved', 'car_removed') and l.note is not null
--     and l.staff_id <> all (private.admin_ids());
--   select count(*) from public.car_notes;
--
-- Rollback: roll the app deployment back first, and roll back 20261219000100 first if it is applied (its header).
-- Then in ONE transaction: run lines 23 to 82 of
-- 20261217000000_everyone_moves_cars.sql (save_car and remove_car, create or replace, which keeps their grants);
-- drop function private.carry_note(text, text, uuid, timestamptz); delete the copied notes if wanted; and delete
-- this migration's row from supabase_migrations.schema_migrations (on live the migration tool records its own version
-- number, the time it was applied, so look the row up by name). About the copied notes:
--   - They are the car_notes rows whose (rego, body, created_by, created_at) match a car_saved or car_removed task_log
--     row's (rego, note, staff_id, at), where body is the note cleaned. The match is on body = note, so it misses a
--     copied note whose raw text had invisible characters or non-breaking spaces at either end (carry_note trimmed
--     them); compare body with private.clean_feedback_text(private.clean_note(l.note)) to catch those too.
--   - A note sent through p_note after this migration exists only in car_notes (its log row has no note). The rollback
--     leaves those notes on purpose: they are real notes people wrote, and deleting them would lose them.
--   - A copied note may since have gained photos. Before deleting such notes, collect their photos' storage paths
--     (car_note_photos.path) and remove those files from the car-note-photos bucket, as delete_car_note does;
--     deleting the rows alone leaves the files orphaned in the bucket.
do $migration$
declare
  r record;
begin
  perform set_config('lock_timeout', '5s', true);

  -- 1. No car writes and no new task_log rows until this commits (reads go on as usual). cars first, as save_car and
  -- remove_car touch it first. ponytail: a save that started but had not yet written anything waits here and then
  -- finishes with the old body (note on its log row); a later re-run of step 3 picks it up.
  lock table public.cars, public.task_log in share row exclusive mode;

  -- 2. One note into a car's Notes.
  execute $sql$
create function private.carry_note(p_rego text, p_body text, p_by uuid, p_at timestamptz) returns void
language plpgsql set search_path = '' as $fn$
declare
  v_body text;
begin
  if p_rego is null or p_rego !~ '^[A-Z0-9]{1,8}$' or p_by is null then return; end if;
  begin
    v_body := private.clean_feedback_text(private.clean_note(p_body));
  exception when raise_exception then
    -- Blank once invisible characters are trimmed: there is nothing to keep.
    return;
  end;
  if exists (select 1 from public.car_notes where rego = p_rego and body = v_body) then return; end if;
  insert into public.car_notes (rego, body, created_by, created_at) values (p_rego, v_body, p_by, coalesce(p_at, now()));
end $fn$
  $sql$;
  revoke execute on function private.carry_note(text, text, uuid, timestamptz) from public, anon, authenticated, service_role;

  -- 3. Every old change note, oldest first, except the admin's (readable by an admin only; they stay on the log).
  for r in
    select l.rego, l.note, l.staff_id, l.at from public.task_log l
    where l.action in ('car_saved', 'car_removed') and l.note is not null
      and l.staff_id <> all (private.admin_ids())
    order by l.at, l.id
  loop
    perform private.carry_note(r.rego, r.note, r.staff_id, r.at);
  end loop;

  -- 4. save_car and remove_car as in 20261217000000_everyone_moves_cars.sql, except where the note goes.
  execute $sql$
create or replace function public.save_car(p_rego text, p_make text, p_colour text, p_yard text default null,
  p_slot text default null, p_is_new boolean default false, p_note text default null, p_body_type text default 'keep')
returns void
language plpgsql security definer set search_path = '' as $fn$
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
  insert into public.task_log (staff_id, action, rego) values (me.id, 'car_saved', v_rego);
  if v_note is not null then perform private.carry_note(v_rego, v_note, me.id, now()); end if;
end $fn$
  $sql$;

  execute $sql$
create or replace function public.remove_car(p_rego text, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $fn$
declare
  me public.staff := private.caller();
  v_rego text := upper(trim(p_rego));
  v_note text;
begin
  if me.role not in ('groomer', 'sales', 'manager', 'gm', 'admin') then perform private.deny(); end if;
  v_note := private.clean_note(p_note);
  delete from public.cars where rego = v_rego;
  if not found then raise exception 'Unknown car: %', v_rego; end if;
  insert into public.task_log (staff_id, action, rego) values (me.id, 'car_removed', v_rego);
  if v_note is not null then perform private.carry_note(v_rego, v_note, me.id, now()); end if;
end $fn$
  $sql$;
end $migration$;
