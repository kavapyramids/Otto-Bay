-- Phase 33: the alert grid (every alert with an Email and a Phone switch), "car moved" alerts, and fewer job-update
-- alerts (Karlos, 15 Dec 2026). Pure ASCII. Not written to run twice. One statement (a do block), so one transaction
-- however it is run. Needs 20261220000100_car_moved_enum.sql applied first (in its own transaction).
--
-- What it does:
--   1. public.alert_settings gets five switches. push_car_ready (on by default) is set from each row's
--      push_my_requests, so nobody's "car is ready" phone alerts change. push_car_moved is null until the person picks:
--      null means their role's default (on for manager, gm and groomer; off for sales and the admin; see alertSettings
--      in supabase/functions/_shared/alertRules.ts). email_my_requests, email_flagged and email_car_moved are off by
--      default. Every existing choice is kept.
--   2. set_alert_setting takes the five new names. Same signature, so create or replace keeps its grants. The admin
--      still has no email switches.
--   3. private.car_place(yard, bay code): where a car is, in the same words as carPlace in src/lib/slots.ts
--      ("Moorhouse, row 2, bay 4", or "Moorhouse, Wash (M1-3)" for a named bay). Private.
--   4. save_car: as 20261219000100_car_note_cap_on_save.sql, except that a save that puts an existing car into a
--      different bay or yard (including from not in a yard) logs 'car_moved' with the place as its note, instead of
--      'car_saved'. A new car, a save in the same bay, a details edit or taking a car out of a yard stays 'car_saved'.
--      Same signature, so create or replace keeps its grants; execute is revoked again as before.
--   5. private.push_alert pushes for 'created', 'edited', 'finished' and 'car_moved' only. 'started', 'claimed',
--      'reassigned' and 'released' no longer push (they no longer alert anyone). A booked job's 'created' row still
--      sends nothing before its day. The 2-minute age check stays.
--
-- Rollback: roll the app deployment back and redeploy send-alerts and forgot-pin from the previous commit first. Then
-- in ONE transaction: run save_car from 20261219000100_car_note_cap_on_save.sql (step 3, as create or replace) and the
-- revoke after it; run private.push_alert from 20261205000000_booked_jobs.sql (lines 226 to 250); run
-- set_alert_setting from 20261210000000_alert_settings.sql (lines 41 to 63), written as create or replace (the old file
-- says create function, which would fail because the function exists); drop function private.car_place(text,
-- text); alter table public.alert_settings drop column push_car_ready, drop column push_car_moved, drop column
-- email_my_requests, drop column email_flagged, drop column email_car_moved; and delete this migration's row from
-- supabase_migrations.schema_migrations (look it up by name). The 'car_moved' rows already in task_log can stay: the
-- old app shows them as plain log rows.
do $migration$
begin
  perform set_config('lock_timeout', '5s', true);

  -- 1. The new switches. Existing choices kept; "car is ready" follows each person's old "job I asked for" choice.
  alter table public.alert_settings
    add column push_car_ready boolean not null default true,
    add column push_car_moved boolean,
    add column email_my_requests boolean not null default false,
    add column email_flagged boolean not null default false,
    add column email_car_moved boolean not null default false;
  update public.alert_settings set push_car_ready = push_my_requests;

  -- 2. The same function with the new names.
  execute $sql$
create or replace function public.set_alert_setting(p_setting text, p_on boolean) returns void
language plpgsql security definer set search_path = '' as $fn$
declare
  me public.staff := private.caller();
begin
  if p_setting is null or p_setting not in
     ('push_new_job', 'push_my_requests', 'push_flagged', 'push_reminders', 'push_car_ready', 'push_car_moved',
      'email_new_job', 'email_reminders', 'email_my_requests', 'email_flagged', 'email_car_moved') then
    raise exception 'Unknown alert setting.' using errcode = '22023';
  end if;
  if p_on is null then raise exception 'Choose on or off.' using errcode = '22023'; end if;
  if me.role = 'admin' and p_setting like 'email\_%' then
    raise exception 'The admin login has no email alerts.' using errcode = '22023';
  end if;
  insert into public.alert_settings (staff_id) values (me.id) on conflict (staff_id) do nothing;
  update public.alert_settings set
    push_new_job = case when p_setting = 'push_new_job' then p_on else push_new_job end,
    push_my_requests = case when p_setting = 'push_my_requests' then p_on else push_my_requests end,
    push_flagged = case when p_setting = 'push_flagged' then p_on else push_flagged end,
    push_reminders = case when p_setting = 'push_reminders' then p_on else push_reminders end,
    push_car_ready = case when p_setting = 'push_car_ready' then p_on else push_car_ready end,
    push_car_moved = case when p_setting = 'push_car_moved' then p_on else push_car_moved end,
    email_new_job = case when p_setting = 'email_new_job' then p_on else email_new_job end,
    email_reminders = case when p_setting = 'email_reminders' then p_on else email_reminders end,
    email_my_requests = case when p_setting = 'email_my_requests' then p_on else email_my_requests end,
    email_flagged = case when p_setting = 'email_flagged' then p_on else email_flagged end,
    email_car_moved = case when p_setting = 'email_car_moved' then p_on else email_car_moved end
  where staff_id = me.id;
end $fn$
  $sql$;

  -- 3. Where a car is, in the app's words (carPlace and slotLabel in src/lib/slots.ts).
  execute $sql$
create function private.car_place(p_yard text, p_code text) returns text
language sql stable set search_path = '' as $fn$
  select coalesce((select y.name from public.yards y where y.id = p_yard), p_yard) || ', ' || coalesce(
    (select s.name || ' (' || s.code || ')' from public.slots s where s.yard_id = p_yard and s.code = p_code and s.name is not null),
    case
      when split_part(p_code, '-', 1) = 'L' then 'fence, bay ' || split_part(p_code, '-', 2)
      when p_code like 'M%' then 'middle row ' || substr(split_part(p_code, '-', 1), 2) || ', bay ' || split_part(p_code, '-', 2)
      else 'row ' || substr(split_part(p_code, '-', 1), 2) || ', bay ' || split_part(p_code, '-', 2)
    end);
$fn$
  $sql$;
  revoke execute on function private.car_place(text, text) from public, anon, authenticated, service_role;

  -- 4. save_car: a move into a different bay or yard logs 'car_moved'.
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
  v_existed boolean;
  v_old_yard text;
  v_old_slot text;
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
  -- Where the car was, read under a lock, so two saves of one car can't both count as the move.
  select yard_id, slot into v_old_yard, v_old_slot from public.cars where rego = v_rego for update;
  v_existed := found;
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
  -- Phase 33: an existing car put into a different bay or yard is a move (it alerts; private.push_alert). A new car,
  -- the same bay, a details edit or taking it out of a yard is a save. Phase 36 hook: a move's other effects go here.
  if v_existed and p_yard is not null and (v_old_yard is distinct from p_yard or v_old_slot is distinct from p_slot) then
    insert into public.task_log (staff_id, action, rego, note)
    values (me.id, 'car_moved', v_rego, left(private.car_place(p_yard, p_slot), 200));
  else
    insert into public.task_log (staff_id, action, rego) values (me.id, 'car_saved', v_rego);
  end if;
  if v_note is not null then perform private.carry_note(v_rego, v_note, me.id, now()); end if;
end $fn$
  $sql$;
  revoke execute on function public.save_car(text, text, text, text, text, boolean, text, text) from public, anon, service_role;

  -- 5. The pushes: no more started, claimed, reassigned or released; a car move pushes.
  execute $sql$
create or replace function private.push_alert() returns trigger
language plpgsql security definer set search_path = '' as $fn$
declare
  v_url text;
  v_secret text;
begin
  if new.action not in ('created', 'edited', 'finished', 'car_moved')
     or new.at < now() - interval '2 minutes'
     or (new.action = 'created'
         and exists (select 1 from public.tasks t where t.id = new.task_id and t.scheduled_for > private.yard_today())) then
    return new;
  end if;
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'send_alerts_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'send_alerts_secret';
  if v_url is null or v_secret is null then return new; end if;
  perform net.http_post(
    url := v_url,
    body := jsonb_build_object('log_id', new.id),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-alerts-secret', v_secret),
    timeout_milliseconds := 5000
  );
  return new;
exception when others then
  return new;
end $fn$
  $sql$;
end $migration$;
