-- Alert settings and the day-before reminders (20261210000000_alert_settings.sql). pgTAP, run against the local stack only
-- (never live), all inside one transaction that is rolled back. Run with `supabase test db`, or:
--   docker exec -i supabase_db_groomers-bay psql -U postgres -v ON_ERROR_STOP=1 -f - < supabase/tests/alert_settings.test.sql
begin;
create extension if not exists pgtap with schema extensions;
set search_path to extensions, public;
select no_plan();

-- Runs p_sql with the given JWT claims, through the authenticated role like the API does. Returns 'ok', or
-- 'SQLSTATE: message' when it is refused.
create function pg_temp.try_claims(p_claims jsonb, p_sql text) returns text language plpgsql as $$
begin
  perform set_config('request.jwt.claims', p_claims::text, true);
  execute 'set local role authenticated';
  begin
    execute p_sql;
  exception when others then
    execute 'reset role';
    return sqlstate || ': ' || sqlerrm;
  end;
  execute 'reset role';
  return 'ok';
end $$;

create function pg_temp.try_as(p_who uuid, p_sql text) returns text language sql as $$
  select pg_temp.try_claims(jsonb_build_object('sub', p_who, 'role', 'authenticated'), p_sql);
$$;

-- An ended session: a session_id that Auth doesn't have.
create function pg_temp.try_ended(p_who uuid, p_sql text) returns text language sql as $$
  select pg_temp.try_claims(jsonb_build_object('sub', p_who, 'role', 'authenticated',
    'session_id', 'cccccccc-2000-4000-8000-0000000000ee'), p_sql);
$$;

-- The first value p_sql returns, read as that staff member.
create function pg_temp.val_as(p_who uuid, p_sql text) returns text language plpgsql as $$
declare
  v text;
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_who, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  execute p_sql into v;
  execute 'reset role';
  return v;
end $$;

-- Runs p_sql as a signed-out visitor (the anon role).
create function pg_temp.try_anon(p_sql text) returns text language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '{"role": "anon"}', true);
  execute 'set local role anon';
  begin
    execute p_sql;
  exception when others then
    execute 'reset role';
    return sqlstate || ': ' || sqlerrm;
  end;
  execute 'reset role';
  return 'ok';
end $$;

-- Sets one switch as p_who; 'ok' or the refusal.
create function pg_temp.set_as(p_who uuid, p_setting text, p_on boolean) returns text language sql as $$
  select pg_temp.try_as(p_who, format('select public.set_alert_setting(%L, %L)', p_setting, p_on));
$$;

-- One stored switch of p_who's row (read as postgres), or null when they have no row.
create function pg_temp.stored(p_who uuid, p_setting text) returns boolean language plpgsql as $$
declare
  v boolean;
begin
  execute format('select %I from public.alert_settings where staff_id = %L', p_setting, p_who) into v;
  return v;
end $$;

insert into auth.users (id, email, created_at) values
  ('cccccccc-2000-4000-8000-000000000001', 'agroomer@groomersbay.test', now()),
  ('cccccccc-2000-4000-8000-000000000002', 'asales@groomersbay.test', now()),
  ('cccccccc-2000-4000-8000-000000000003', 'amanager@groomersbay.test', now()),
  ('cccccccc-2000-4000-8000-000000000005', 'aadmin@groomersbay.test', now()),
  ('cccccccc-2000-4000-8000-000000000006', 'astranger@groomersbay.test', now());
-- ...0006 has an Auth login but no staff row: signed in, but not staff.
insert into public.staff (id, login, name, role, rank) values
  ('cccccccc-2000-4000-8000-000000000001', 'agroomer', 'Gus', 'groomer', 0),
  ('cccccccc-2000-4000-8000-000000000002', 'asales', 'Sal', 'sales', 1),
  ('cccccccc-2000-4000-8000-000000000003', 'amanager', 'Mae', 'manager', 2),
  ('cccccccc-2000-4000-8000-000000000005', 'aadmin', 'Karlos', 'admin', 4);

-- 1. What the migration adds ------------------------------------------------------------------------------------------
select has_table('public', 'alert_settings', 'public.alert_settings exists');
select has_table('private', 'reminders_sent', 'private.reminders_sent exists');
select has_function('public', 'set_alert_setting', array['text', 'boolean'], 'public.set_alert_setting(text, boolean) exists');
select has_function('private', 'send_reminders', array['timestamp with time zone'], 'private.send_reminders(timestamptz) exists');
select ok((select prosecdef and proconfig = array['search_path=""'] from pg_proc where oid = p::regprocedure),
  p || ' runs as its owner with an empty search_path')
from (values ('public.set_alert_setting(text, boolean)'), ('private.send_reminders(timestamptz)')) v (p);
select ok((select relrowsecurity from pg_class where oid = t::regclass), t || ' has row-level security on')
from (values ('public.alert_settings'), ('private.reminders_sent')) v (t);
select is((select schedule || ' ' || command from cron.job where jobname = 'send-reminders'),
  '0 4,5 * * * select private.send_reminders()', 'pg_cron runs the reminders at 04:00 and 05:00 UTC');
select ok(not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'alert_settings'),
  'alert settings are never sent through Realtime');

-- 2. Defaults: no row until a switch is flipped; then phone on, email off -----------------------------------------------
select is((select count(*)::int from public.alert_settings where staff_id::text like 'cccccccc-2000-%'), 0, 'nobody has a row yet');
select is(pg_temp.set_as('cccccccc-2000-4000-8000-000000000001', 'push_new_job', false), 'ok', 'Gus turns off new-job pushes');
select results_eq(
  $$select push_new_job, push_my_requests, push_flagged, push_reminders, email_new_job, email_reminders
    from public.alert_settings where staff_id = 'cccccccc-2000-4000-8000-000000000001'$$,
  $$values (false, true, true, true, false, false)$$,
  'only that switch changed; the rest are the defaults (phone on, email off)');
select is(pg_temp.set_as('cccccccc-2000-4000-8000-000000000001', 'email_reminders', true), 'ok', 'Gus turns on reminder emails');
select is(pg_temp.set_as('cccccccc-2000-4000-8000-000000000001', 'email_reminders', true), 'ok', 'setting the same value again is fine');
select is(pg_temp.stored('cccccccc-2000-4000-8000-000000000001', 'email_reminders'), true, 'reminder emails are on');
select is(pg_temp.stored('cccccccc-2000-4000-8000-000000000001', 'push_new_job'), false, 'and new-job pushes stay off');
select is(pg_temp.set_as('cccccccc-2000-4000-8000-000000000001', 'push_new_job', true), 'ok', 'Gus turns new-job pushes back on');
select is(pg_temp.stored('cccccccc-2000-4000-8000-000000000001', 'push_new_job'), true, 'they are on again');
select is((select count(*)::int from public.alert_settings where staff_id = 'cccccccc-2000-4000-8000-000000000001'), 1, 'still one row for Gus');

-- 3. Own row only -------------------------------------------------------------------------------------------------------
select is(pg_temp.set_as('cccccccc-2000-4000-8000-000000000002', 'push_my_requests', false), 'ok', 'Sal turns off updates on her jobs');
select is(pg_temp.val_as('cccccccc-2000-4000-8000-000000000001', 'select count(*) from public.alert_settings'), '1', 'Gus reads only his own row');
select is(pg_temp.val_as('cccccccc-2000-4000-8000-000000000001',
  $$select count(*) from public.alert_settings where staff_id = 'cccccccc-2000-4000-8000-000000000002'$$), '0', 'Gus can''t read Sal''s row');
select is(pg_temp.val_as('cccccccc-2000-4000-8000-000000000003', 'select count(*) from public.alert_settings'), '0',
  'a manager reads nobody else''s switches either');
select is(pg_temp.val_as('cccccccc-2000-4000-8000-000000000006', 'select count(*) from public.alert_settings'), '0',
  'a login that isn''t staff reads nothing');
select is(pg_temp.try_as('cccccccc-2000-4000-8000-000000000003',
  $$update public.alert_settings set push_my_requests = true where staff_id = 'cccccccc-2000-4000-8000-000000000002'$$),
  '42501: permission denied for table alert_settings', 'nobody writes the table directly, not even a manager');
select is(pg_temp.try_as('cccccccc-2000-4000-8000-000000000002',
  $$insert into public.alert_settings (staff_id, push_flagged) values ('cccccccc-2000-4000-8000-000000000003', false)$$),
  '42501: permission denied for table alert_settings', 'or makes a row for someone else');
select is(pg_temp.stored('cccccccc-2000-4000-8000-000000000002', 'push_my_requests'), false, 'Sal''s switch is as she left it');
select is(pg_temp.try_anon('select count(*) from public.alert_settings'), '42501: permission denied for table alert_settings',
  'a signed-out visitor can''t read alert settings');

-- 4. Refusals -----------------------------------------------------------------------------------------------------------
select is(pg_temp.set_as('cccccccc-2000-4000-8000-000000000002', s, true), '22023: Unknown alert setting.', 'refuses ' || coalesce(s, 'no setting'))
from (values ('email_ready_alerts'), ('staff_id'), ('push_new_job; drop table public.staff'), (''), (null)) v (s);
select is(pg_temp.set_as('cccccccc-2000-4000-8000-000000000002', 'push_reminders', null), '22023: Choose on or off.', 'refuses no value');
select is(pg_temp.set_as('cccccccc-2000-4000-8000-000000000005', s, true), '22023: The admin login has no email alerts.',
  'the admin can''t turn on ' || s)
from (values ('email_new_job'), ('email_reminders')) v (s);
select is(pg_temp.set_as('cccccccc-2000-4000-8000-000000000005', 'push_flagged', false), 'ok', 'the admin switches its own phone alerts');
select is(pg_temp.stored('cccccccc-2000-4000-8000-000000000005', 'email_reminders'), false, 'and its email switches stay off');
select is(pg_temp.set_as('cccccccc-2000-4000-8000-000000000006', 'push_flagged', false), '42501: You are not signed in as a staff member.',
  'a login that isn''t staff can''t set switches');
select is(pg_temp.try_ended('cccccccc-2000-4000-8000-000000000001', $$select public.set_alert_setting('push_reminders', false)$$),
  '42501: You are not signed in as a staff member.', 'an ended session can''t set switches');
update public.staff set active = false where id = 'cccccccc-2000-4000-8000-000000000002';
select is(pg_temp.set_as('cccccccc-2000-4000-8000-000000000002', 'push_reminders', false), '42501: This login is turned off. Ask Tracy or RJ.',
  'a turned-off login can''t set switches');
select is(pg_temp.val_as('cccccccc-2000-4000-8000-000000000002', 'select count(*) from public.alert_settings'), '0',
  'or read its row');
update public.staff set active = true where id = 'cccccccc-2000-4000-8000-000000000002';
select is(pg_temp.try_anon($$select public.set_alert_setting('push_reminders', false)$$),
  '42501: permission denied for function set_alert_setting', 'a signed-out visitor can''t set switches');
select is(pg_temp.stored('cccccccc-2000-4000-8000-000000000001', 'push_reminders'), true, 'no refusal changed anything');

-- 5. Reminders ----------------------------------------------------------------------------------------------------------
-- pg_net only sends after commit, so the queue row is what shows a call to send-alerts was made. Point it nowhere.
select vault.create_secret('http://127.0.0.1:9/send-alerts', 'send_alerts_url')
where not exists (select 1 from vault.secrets where name = 'send_alerts_url');
select vault.create_secret('test-only-not-a-secret', 'send_alerts_secret')
where not exists (select 1 from vault.secrets where name = 'send_alerts_secret');
-- Jobs booked for 25 Nov (tomorrow at 5 pm on the 24th): two to do, one done, one cancelled; one for the 26th; one ready now.
insert into public.tasks (id, type, rego, created_by, assigned_to, status, scheduled_for) values
  ('dddddddd-2000-4000-8000-000000000001', 'Groom car', 'RMD201', 'cccccccc-2000-4000-8000-000000000002',
   'cccccccc-2000-4000-8000-000000000001', 'queued', '2026-11-25'),
  ('dddddddd-2000-4000-8000-000000000002', 'Groom car', 'RMD202', 'cccccccc-2000-4000-8000-000000000002', null, 'queued', '2026-11-25'),
  ('dddddddd-2000-4000-8000-000000000003', 'Groom car', 'RMD203', 'cccccccc-2000-4000-8000-000000000002', null, 'done', '2026-11-25'),
  ('dddddddd-2000-4000-8000-000000000004', 'Groom car', 'RMD204', 'cccccccc-2000-4000-8000-000000000002', null, 'cancelled', '2026-11-25'),
  ('dddddddd-2000-4000-8000-000000000005', 'Groom car', 'RMD205', 'cccccccc-2000-4000-8000-000000000002', null, 'queued', '2026-11-26'),
  ('dddddddd-2000-4000-8000-000000000006', 'Groom car', 'RMD206', 'cccccccc-2000-4000-8000-000000000002', null, 'queued', null);
create temp table queued_before on commit drop as select count(*) as n, coalesce(max(id), 0) as last_id from net.http_request_queue;

-- Not 5 pm at the yard: 4 pm, 6 pm (the 05:00 UTC run in daylight time), and 5 pm UTC.
select lives_ok(format('select private.send_reminders(%L)', t), 'a run at ' || label || ' does nothing')
from (values ('2026-11-24 16:00 Pacific/Auckland', '4 pm'), ('2026-11-24 05:00 UTC', '6 pm in daylight time'),
             ('2026-11-24 17:00 UTC', '5 pm UTC (6 am at the yard)')) v (t, label);
select is((select count(*) from net.http_request_queue), (select n from queued_before), 'nothing was sent');
select is((select count(*)::int from private.reminders_sent where task_id::text like 'dddddddd-2000-%'), 0, 'and nothing was marked');

-- The 04:00 UTC run in daylight time is 5 pm at the yard.
select lives_ok($$select private.send_reminders('2026-11-24 04:00 UTC')$$, 'the 5 pm run');
select is((select count(*) from net.http_request_queue), (select n + 1 from queued_before), 'it posts once to send-alerts');
select is((select convert_from(body, 'utf8')::jsonb from net.http_request_queue where id > (select last_id from queued_before)),
  '{"reminder_task_ids": ["dddddddd-2000-4000-8000-000000000001", "dddddddd-2000-4000-8000-000000000002"]}'::jsonb,
  'with the two jobs booked for tomorrow that are still to do (done, cancelled, later and ready-now jobs left out)');
select is((select headers ->> 'x-alerts-secret' from net.http_request_queue where id > (select last_id from queued_before)),
  (select decrypted_secret from vault.decrypted_secrets where name = 'send_alerts_secret'), 'with the shared secret, like the push trigger');
select is((select url from net.http_request_queue where id > (select last_id from queued_before)),
  (select decrypted_secret from vault.decrypted_secrets where name = 'send_alerts_url'), 'to the send-alerts address in Vault');
select results_eq($$select task_id, day from private.reminders_sent where task_id::text like 'dddddddd-2000-%' order by task_id$$,
  $$values ('dddddddd-2000-4000-8000-000000000001'::uuid, '2026-11-25'::date), ('dddddddd-2000-4000-8000-000000000002', '2026-11-25')$$,
  'both are marked as reminded for the 25th');

select lives_ok($$select private.send_reminders('2026-11-24 17:30 Pacific/Auckland')$$, 'a second run the same evening');
select is((select count(*) from net.http_request_queue), (select n + 1 from queued_before), 'sends nothing again: never twice for a job and day');

-- A job booked for tomorrow after the run gets its own reminder at the next 5 pm run, alone.
insert into public.tasks (id, type, rego, created_by, assigned_to, status, scheduled_for) values
  ('dddddddd-2000-4000-8000-000000000007', 'Groom car', 'RMD207', 'cccccccc-2000-4000-8000-000000000002', null, 'queued', '2026-11-25');
select lives_ok($$select private.send_reminders('2026-11-24 17:45 Pacific/Auckland')$$, 'another run at 5 pm');
select is((select convert_from(body, 'utf8')::jsonb from net.http_request_queue order by id desc limit 1),
  '{"reminder_task_ids": ["dddddddd-2000-4000-8000-000000000007"]}'::jsonb, 'only the new job is sent');

-- In standard time 5 pm is 05:00 UTC.
insert into public.tasks (id, type, rego, created_by, assigned_to, status, scheduled_for) values
  ('dddddddd-2000-4000-8000-000000000008', 'Groom car', 'RMD208', 'cccccccc-2000-4000-8000-000000000002', null, 'queued', '2026-06-16');
create temp table june_before on commit drop as select count(*) as n from net.http_request_queue;
select lives_ok($$select private.send_reminders('2026-06-15 04:00 UTC')$$, 'the 04:00 UTC run in standard time (4 pm)');
select is((select count(*) from net.http_request_queue), (select n from june_before), 'does nothing');
select lives_ok($$select private.send_reminders('2026-06-15 05:00 UTC')$$, 'the 05:00 UTC run in standard time (5 pm)');
select is((select convert_from(body, 'utf8')::jsonb from net.http_request_queue order by id desc limit 1),
  '{"reminder_task_ids": ["dddddddd-2000-4000-8000-000000000008"]}'::jsonb, 'sends the job booked for the 16th');

-- 6. Rights -------------------------------------------------------------------------------------------------------------
select is(has_function_privilege(r, 'public.set_alert_setting(text, boolean)', 'execute'), r = 'authenticated',
  r || (case when r = 'authenticated' then ' can' else ' can''t' end) || ' execute set_alert_setting')
from (values ('public'), ('anon'), ('authenticated'), ('service_role')) w (r);
select is(has_function_privilege(r, 'private.send_reminders(timestamptz)', 'execute'), false, r || ' can''t execute send_reminders')
from (values ('public'), ('anon'), ('authenticated'), ('service_role')) w (r);
select is(has_table_privilege(r, 'public.alert_settings', p), r in ('authenticated', 'service_role') and p = 'select',
  r || ' ' || p || ' on alert_settings')
from (values ('anon'), ('authenticated'), ('service_role')) w (r), (values ('select'), ('insert'), ('update'), ('delete')) q (p);
select is(has_table_privilege(r, 'private.reminders_sent', 'select'), false, r || ' can''t read reminders_sent')
from (values ('anon'), ('authenticated'), ('service_role')) w (r);

-- 7. The stored function bodies are pure ASCII ------------------------------------------------------------------------
select ok((select prosrc !~ '[^\x01-\x7f]' from pg_proc where oid = p::regprocedure), p || ' is pure ASCII')
from (values ('public.set_alert_setting(text, boolean)'), ('private.send_reminders(timestamptz)')) v (p);

select * from finish();
rollback;
