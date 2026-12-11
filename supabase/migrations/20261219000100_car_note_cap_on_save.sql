-- Phase 30, from the security review of 20261219000000_one_notes.sql: a note sent through save_car's or remove_car's
-- p_note goes into car_notes, but skipped add_car_note's limits, so a person could add notes past 30 a day that way.
-- Pure ASCII. Not written to run twice. One statement (a do block), so one transaction however it is run.
-- Apply 20261219000000 and this one back to back in the same sitting: between them a note sent through the old save
-- path (save_car or remove_car p_note) is not capped.
--
-- What it does:
--   1. private.check_car_note_cap(p_by uuid): add_car_note's 30-a-day check, moved word for word into one place (the
--      same per-person lock, the same count from Auckland midnight, the same words, SQLSTATE P0001). Private, no
--      execute rights for anyone but its owner.
--   2. add_car_note: as 20261207000000_car_notes.sql, with its cap lines replaced by a call to that check. Same
--      checks in the same order, so it behaves exactly as before.
--   3. save_car and remove_car: as 20261219000000_one_notes.sql, plus, only when a note is sent (not blank once
--      cleaned), the same two checks add_car_note makes: car notes working (private.check_car_notes_on) and the cap.
--      Over the cap, or with car notes not working, the WHOLE save or removal is refused with that message: nothing
--      about the car changes and nothing is logged. (The new app never sends p_note; only a tab of the app from before
--      Phase 30 does, for minutes after the release, and an honest refusal is simpler than a half save.) A save or
--      removal with no note is never limited. Same signatures, so create or replace keeps their grants.
--   4. Takes execute on save_car and remove_car away from service_role (Supabase's defaults gave it): both read the
--      caller's sign-in (private.caller), and no Edge Function, script or test calls them as the service role. public
--      and anon are revoked again too, which changes nothing (they have none) and keeps it so. authenticated keeps it.
--
-- Rollback: roll the app deployment back first. Then in ONE transaction: run the two save_car and remove_car
-- definitions (step 4 of 20261219000000_one_notes.sql, inside a do block or with the $fn$ bodies run directly);
-- run add_car_note from 20261207000000_car_notes.sql (lines 145 to 165, as create or replace, which keeps its
-- grants); drop function private.check_car_note_cap(uuid); grant execute on both car functions to service_role only
-- if wanted (nothing needs it); and delete this migration's row from supabase_migrations.schema_migrations (on live
-- the migration tool records its own version number, the time it was applied, so look the row up by name).
do $migration$
begin
  perform set_config('lock_timeout', '5s', true);

  -- 1. The cap, in one place.
  execute $sql$
create function private.check_car_note_cap(p_by uuid) returns void
language plpgsql set search_path = '' as $fn$
begin
  perform pg_advisory_xact_lock(hashtextextended('car_notes:' || p_by::text, 0));
  if (select count(*) from public.car_notes n where n.created_by = p_by
      and n.created_at >= (private.yard_today()::timestamp at time zone 'Pacific/Auckland')) >= 30 then
    raise exception 'That''s 30 car notes for today. You can add more tomorrow.';
  end if;
end $fn$
  $sql$;
  revoke execute on function private.check_car_note_cap(uuid) from public, anon, authenticated, service_role;

  -- 2. add_car_note, using it.
  execute $sql$
create or replace function public.add_car_note(p_rego text, p_body text) returns uuid
language plpgsql security definer set search_path = '' as $fn$
declare
  me public.staff := private.caller();
  v_rego text := upper(trim(p_rego));
  v_body text;
  v_id uuid;
begin
  perform private.check_car_notes_on();
  v_body := private.clean_feedback_text(private.clean_note(p_body));
  if not exists (select 1 from public.cars where rego = v_rego) then
    raise exception 'Unknown car: %', coalesce(v_rego, '');
  end if;
  perform private.check_car_note_cap(me.id);
  insert into public.car_notes (rego, body, created_by) values (v_rego, v_body, me.id) returning id into v_id;
  return v_id;
end $fn$
  $sql$;

  -- 3. save_car and remove_car as in 20261219000000_one_notes.sql, plus the two checks when a note is sent.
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
  if v_note is not null then
    perform private.check_car_notes_on();
    perform private.check_car_note_cap(me.id);
  end if;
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
  if v_note is not null then
    perform private.check_car_notes_on();
    perform private.check_car_note_cap(me.id);
  end if;
  delete from public.cars where rego = v_rego;
  if not found then raise exception 'Unknown car: %', v_rego; end if;
  insert into public.task_log (staff_id, action, rego) values (me.id, 'car_removed', v_rego);
  if v_note is not null then perform private.carry_note(v_rego, v_note, me.id, now()); end if;
end $fn$
  $sql$;

  -- 4. Signed-in people only.
  revoke execute on function public.save_car(text, text, text, text, text, boolean, text, text) from public, anon, service_role;
  revoke execute on function public.remove_car(text, text) from public, anon, service_role;
end $migration$;
