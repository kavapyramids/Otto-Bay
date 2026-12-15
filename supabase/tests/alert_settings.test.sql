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
select has_function('public', 'claim_reminders', array['uuid[]'], 'public.claim_reminders(uuid[]) exists');
select has_function('private', 'claim_reminders_at', array['uuid[]', 'timestamp with time zone'], 'private.claim_reminders_at(uuid[], timestamptz) exists');
select has_function('private', 'reminder_jobs', array['date', 'uuid[]'], 'private.reminder_jobs(date, uuid[]) exists');
select ok((select prosecdef and proconfig = array['search_path=""'] from pg_proc where oid = p::regprocedure),
  p || ' runs as its owner with an empty search_path')
from (values ('public.set_alert_setting(text, boolean)'), ('public.claim_reminders(uuid[])'), ('private.claim_reminders_at(uuid[], timestamptz)'),
             ('private.send_reminders(timestamptz)'), ('private.reminder_jobs(date, uuid[])')) v (p);
select ok((select relrowsecurity from pg_class where oid = t::regclass), t || ' has row-level security on')
from (values ('public.alert_settings'), ('private.reminders_sent')) v (t);
select is((select schedule || ' ' || command from cron.job where jobname = 'send-reminders'),
  '*/10 4,5 * * * select private.send_reminders()', 'pg_cron runs the reminders every 10 minutes from 04:00 to 05:50 UTC');
select is((select username::text from cron.job where jobname = 'send-reminders'), 'postgres', 'as postgres');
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

-- The ids the latest post after queue row p_after sent, or null when nothing was posted since.
create function pg_temp.posted_after(p_after bigint) returns jsonb language sql as $$
  select convert_from(body, 'utf8')::jsonb -> 'reminder_task_ids' from net.http_request_queue where id > p_after order by id desc limit 1;
$$;
create function pg_temp.last_post() returns bigint language sql as $$ select coalesce(max(id), 0) from net.http_request_queue $$;
-- Claims jobs as send-alerts does (public.claim_reminders is this at now()), at p_now. The ids it won, or the refusal.
create function pg_temp.claim(p_ids uuid[], p_now timestamptz) returns text language plpgsql as $$
begin
  return private.claim_reminders_at(p_ids, p_now)::text;
exception when others then
  return sqlstate || ': ' || sqlerrm;
end $$;
-- Calls public.claim_reminders as the service role (send-alerts' key). The ids it won, or the refusal.
create function pg_temp.claim_as_service(p_ids uuid[]) returns text language plpgsql as $$
declare
  v uuid[];
begin
  execute 'set local role service_role';
  begin
    v := public.claim_reminders(p_ids);
  exception when others then
    execute 'reset role';
    return sqlstate || ': ' || sqlerrm;
  end;
  execute 'reset role';
  return v::text;
end $$;
-- Job n's id.
create function pg_temp.job(p_n int) returns text language sql as $$
  select format('dddddddd-2000-4000-8000-%s', lpad(p_n::text, 12, '0'));
$$;
-- Job n, booked for p_day by Sal, for Gus (p_for) or Any groomer.
create function pg_temp.book(p_n int, p_day date, p_status public.task_status default 'queued', p_for uuid default null) returns uuid
language sql as $$
  insert into public.tasks (id, type, rego, created_by, assigned_to, status, scheduled_for)
  values (pg_temp.job(p_n)::uuid, 'Groom car', 'RMD' || p_n, 'cccccccc-2000-4000-8000-000000000002', p_for, p_status, p_day)
  returning id;
$$;

-- Jobs booked for 25 Nov (tomorrow at 5 pm on the 24th): two to do, one done, one cancelled; one for the 26th; one ready now.
select pg_temp.book(1, '2026-11-25', 'queued', 'cccccccc-2000-4000-8000-000000000001');
select pg_temp.book(2, '2026-11-25', 'in_progress', 'cccccccc-2000-4000-8000-000000000001');
select pg_temp.book(3, '2026-11-25', 'done');
select pg_temp.book(4, '2026-11-25', 'cancelled');
select pg_temp.book(5, '2026-11-26');
select pg_temp.book(6, null);
create temp table mark on commit drop as select pg_temp.last_post() as at;

-- Not 5 pm at the yard: 4:59 pm, 6 pm (05:00 UTC in daylight time), and 5 pm UTC.
select lives_ok(format('select private.send_reminders(%L)', t), 'a run at ' || label || ' does nothing')
from (values ('2026-11-24 16:59 Pacific/Auckland', '4:59 pm'), ('2026-11-24 05:00 UTC', '6 pm in daylight time'),
             ('2026-11-24 17:00 UTC', '5 pm UTC (6 am at the yard)')) v (t, label);
select is(pg_temp.posted_after((select at from mark)), null, 'nothing was posted');

-- 04:00 UTC in daylight time is 5 pm at the yard.
select lives_ok($$select private.send_reminders('2026-11-24 04:00 UTC')$$, 'the 5 pm run');
select is(pg_temp.posted_after((select at from mark)), to_jsonb(array[pg_temp.job(1), pg_temp.job(2)]),
  'posts the two jobs booked for tomorrow that are still to do (done, cancelled, later and ready-now jobs left out)');
select is((select count(*) from net.http_request_queue where id > (select at from mark)), 1::bigint, 'in one post');
select is((select headers ->> 'x-alerts-secret' from net.http_request_queue where id > (select at from mark)),
  (select decrypted_secret from vault.decrypted_secrets where name = 'send_alerts_secret'), 'with the shared secret, like the push trigger');
select is((select url from net.http_request_queue where id > (select at from mark)),
  (select decrypted_secret from vault.decrypted_secrets where name = 'send_alerts_url'), 'to the send-alerts address in Vault');
select is((select timeout_milliseconds from net.http_request_queue where id > (select at from mark)), 30000, 'with a 30 second timeout');
select is((select count(*)::int from private.reminders_sent where task_id::text like 'dddddddd-2000-%'), 0, 'the cron run claims nothing itself');

-- That post never arrived: the next run in the hour posts the same jobs again.
update mark set at = pg_temp.last_post();
select lives_ok($$select private.send_reminders('2026-11-24 04:10 UTC')$$, 'the 5:10 pm run');
select is(pg_temp.posted_after((select at from mark)), to_jsonb(array[pg_temp.job(1), pg_temp.job(2)]), 'posts the unclaimed jobs again');

-- send-alerts claims them: exactly once, however often the post is replayed.
select is(pg_temp.claim(array[pg_temp.job(1), pg_temp.job(2), pg_temp.job(3), pg_temp.job(5), pg_temp.job(6)]::uuid[], '2026-11-24 04:12 UTC'),
  array[pg_temp.job(1), pg_temp.job(2)]::uuid[]::text, 'the first claim wins only tomorrow''s jobs still to do');
select is(pg_temp.claim(array[pg_temp.job(1), pg_temp.job(2)]::uuid[], '2026-11-24 04:13 UTC'), '{}', 'a replay wins nothing');
select is(pg_temp.claim(array[pg_temp.job(1)]::uuid[], '2026-11-24 05:13 UTC'), '22023: Reminders go out at 5 pm at the yard.',
  'a claim outside the 5 pm hour is refused');
select is(pg_temp.claim(null, '2026-11-24 04:13 UTC'), '22023: Send 1 to 100 job ids.', 'a claim with no ids is refused');
select is(pg_temp.claim('{}', '2026-11-24 04:13 UTC'), '22023: Send 1 to 100 job ids.', 'a claim with an empty list is refused');
select results_eq($$select task_id, day from private.reminders_sent where task_id::text like 'dddddddd-2000-%' order by task_id$$,
  $$values ('dddddddd-2000-4000-8000-000000000001'::uuid, '2026-11-25'::date), ('dddddddd-2000-4000-8000-000000000002', '2026-11-25')$$,
  'both are marked as reminded for the 25th');
update mark set at = pg_temp.last_post();
select lives_ok($$select private.send_reminders('2026-11-24 04:20 UTC')$$, 'the 5:20 pm run');
select is(pg_temp.posted_after((select at from mark)), null, 'posts nothing: every job is claimed');

-- A job booked for tomorrow later in the hour goes out with the next run in the hour, alone.
select pg_temp.book(7, '2026-11-25');
select lives_ok($$select private.send_reminders('2026-11-24 04:30 UTC')$$, 'the 5:30 pm run');
select is(pg_temp.posted_after((select at from mark)), to_jsonb(array[pg_temp.job(7)]), 'posts only the new job');

-- A marker goes with its job.
select is(pg_temp.claim(array[pg_temp.job(7)]::uuid[], '2026-11-24 04:31 UTC'), array[pg_temp.job(7)]::uuid[]::text, 'job 7 is claimed');
delete from public.tasks where id = pg_temp.job(7)::uuid;
select is((select count(*)::int from private.reminders_sent where task_id = pg_temp.job(7)::uuid), 0, 'deleting a job deletes its marker');

-- Daylight saving changeover days. 5 Apr 2026: NZ goes back to standard time at 3 am, so 5 pm is 05:00 UTC.
select pg_temp.book(10, '2026-04-06');
update mark set at = pg_temp.last_post();
select lives_ok($$select private.send_reminders('2026-04-05 04:00 UTC')$$, '04:00 UTC on 5 Apr (4 pm)');
select is(pg_temp.posted_after((select at from mark)), null, 'does nothing');
select lives_ok($$select private.send_reminders('2026-04-05 05:00 UTC')$$, '05:00 UTC on 5 Apr (5 pm)');
select is(pg_temp.posted_after((select at from mark)), to_jsonb(array[pg_temp.job(10)]), 'posts the job booked for 6 Apr');
-- 27 Sep 2026: NZ goes forward to daylight time at 2 am, so 5 pm is 04:00 UTC.
select pg_temp.book(11, '2026-09-28');
update mark set at = pg_temp.last_post();
select lives_ok($$select private.send_reminders('2026-09-27 04:00 UTC')$$, '04:00 UTC on 27 Sep (5 pm)');
select is(pg_temp.posted_after((select at from mark)), to_jsonb(array[pg_temp.job(11)]), 'posts the job booked for 28 Sep');

-- At most 100 jobs a post, lowest id first; once those are claimed, the next run in the hour posts the next 100.
select pg_temp.book(n, '2026-10-21') from generate_series(100, 304) n;
update mark set at = pg_temp.last_post();
select lives_ok($$select private.send_reminders('2026-10-20 17:00 Pacific/Auckland')$$, 'a run with 205 jobs for tomorrow');
select is(jsonb_array_length(pg_temp.posted_after((select at from mark))), 100, 'posts 100');
select is(pg_temp.posted_after((select at from mark)) ->> 99, pg_temp.job(199), 'the first 100 by id');
select is(cardinality(pg_temp.claim(array(select jsonb_array_elements_text(pg_temp.posted_after((select at from mark))))::uuid[],
  '2026-10-20 17:01 Pacific/Auckland')::uuid[]), 100, 'send-alerts claims all 100');
update mark set at = pg_temp.last_post();
select lives_ok($$select private.send_reminders('2026-10-20 17:10 Pacific/Auckland')$$, 'the next run');
select is(pg_temp.posted_after((select at from mark)), to_jsonb(array(select pg_temp.job(n) from generate_series(200, 299) n)),
  'posts the next 100');
select is(cardinality(pg_temp.claim(array(select jsonb_array_elements_text(pg_temp.posted_after((select at from mark))))::uuid[],
  '2026-10-20 17:11 Pacific/Auckland')::uuid[]), 100, 'which are claimed too');
update mark set at = pg_temp.last_post();
select lives_ok($$select private.send_reminders('2026-10-20 17:20 Pacific/Auckland')$$, 'the run after');
select is(pg_temp.posted_after((select at from mark)), to_jsonb(array(select pg_temp.job(n) from generate_series(300, 304) n)),
  'posts the last 5');
select is(pg_temp.claim(array(select pg_temp.job(n)::uuid from generate_series(1, 101) n), '2026-10-20 17:21 Pacific/Auckland'),
  '22023: Send 1 to 100 job ids.', 'a claim of more than 100 ids is refused');

-- Without both Vault secrets nothing is posted (or claimed: only send-alerts claims).
select vault.update_secret(id, decrypted_secret, 'send_alerts_secret_off') from vault.decrypted_secrets where name = 'send_alerts_secret';
select pg_temp.book(12, '2026-12-11');
update mark set at = pg_temp.last_post();
select lives_ok($$select private.send_reminders('2026-12-10 17:00 Pacific/Auckland')$$, 'a 5 pm run with no secret');
select is(pg_temp.posted_after((select at from mark)), null, 'posts nothing');
select is((select count(*)::int from private.reminders_sent where task_id = pg_temp.job(12)::uuid), 0, 'and claims nothing');

-- 6. Rights -------------------------------------------------------------------------------------------------------------
select is(has_function_privilege(r, 'public.set_alert_setting(text, boolean)', 'execute'), r = 'authenticated',
  r || (case when r = 'authenticated' then ' can' else ' can''t' end) || ' execute set_alert_setting')
from (values ('public'), ('anon'), ('authenticated'), ('service_role')) w (r);
select is(has_function_privilege(r, 'public.claim_reminders(uuid[])', 'execute'), r = 'service_role',
  r || (case when r = 'service_role' then ' can' else ' can''t' end) || ' execute claim_reminders')
from (values ('public'), ('anon'), ('authenticated'), ('service_role')) w (r);
select is(has_function_privilege(r, f, 'execute'), false, r || ' can''t execute ' || f)
from (values ('public'), ('anon'), ('authenticated'), ('service_role')) w (r),
     (values ('private.send_reminders(timestamptz)'), ('private.reminder_jobs(date, uuid[])'), ('private.claim_reminders_at(uuid[], timestamptz)')) g (f);
select is(pg_temp.try_as('cccccccc-2000-4000-8000-000000000003', format('select public.claim_reminders(array[%L]::uuid[])', pg_temp.job(1))),
  '42501: permission denied for function claim_reminders', 'a signed-in manager can''t claim reminders');
-- The service role reaches the claim through the wrapper, at the real time: refused outside 5 pm at the yard, and job 1
-- (booked for a past day) is never won.
select ok(pg_temp.claim_as_service(array[pg_temp.job(1)]::uuid[]) in ('22023: Reminders go out at 5 pm at the yard.', '{}'),
  'the service role can call claim_reminders, which claims at the current time');
select is(has_table_privilege(r, 'public.alert_settings', p), r in ('authenticated', 'service_role') and p = 'select',
  r || ' ' || p || ' on alert_settings')
from (values ('anon'), ('authenticated'), ('service_role')) w (r), (values ('select'), ('insert'), ('update'), ('delete')) q (p);
select is(has_table_privilege(r, 'private.reminders_sent', 'select'), false, r || ' can''t read reminders_sent')
from (values ('anon'), ('authenticated'), ('service_role')) w (r);

-- 7. The stored function bodies are pure ASCII ------------------------------------------------------------------------
select ok((select prosrc !~ '[^\x01-\x7f]' from pg_proc where oid = p::regprocedure), p || ' is pure ASCII')
from (values ('public.set_alert_setting(text, boolean)'), ('public.claim_reminders(uuid[])'), ('private.claim_reminders_at(uuid[], timestamptz)'),
             ('private.send_reminders(timestamptz)'), ('private.reminder_jobs(date, uuid[])')) v (p);

-- Phase 33 (20261220000200_alert_grid.sql): the grid's new switches ------------------------------------------------------
select is(pg_temp.stored('cccccccc-2000-4000-8000-000000000002', s), v, 'a row made before has ' || s || ' = ' || coalesce(v::text, 'null'))
from (values ('push_car_ready', true), ('push_car_moved', null), ('email_my_requests', false), ('email_flagged', false),
             ('email_car_moved', false)) x (s, v);
select is(pg_temp.set_as('cccccccc-2000-4000-8000-000000000002', s, true), 'ok', 'Sal can switch ' || s)
from (values ('push_car_ready'), ('push_car_moved'), ('email_my_requests'), ('email_flagged'), ('email_car_moved')) v (s);
select is(pg_temp.stored('cccccccc-2000-4000-8000-000000000002', s), true, s || ' is stored on')
from (values ('push_car_ready'), ('push_car_moved'), ('email_my_requests'), ('email_flagged'), ('email_car_moved')) v (s);
select is(pg_temp.set_as('cccccccc-2000-4000-8000-000000000002', 'push_car_moved', false), 'ok', 'and off again');
select is(pg_temp.stored('cccccccc-2000-4000-8000-000000000002', 'push_car_moved'), false, 'an explicit off is stored, not null');
select is(pg_temp.stored('cccccccc-2000-4000-8000-000000000002', 'push_my_requests'), false, 'her old choice is untouched');
select is(pg_temp.set_as('cccccccc-2000-4000-8000-000000000005', s, true), '22023: The admin login has no email alerts.',
  'the admin can''t turn on ' || s)
from (values ('email_my_requests'), ('email_flagged'), ('email_car_moved')) v (s);
select is(pg_temp.set_as('cccccccc-2000-4000-8000-000000000005', 'push_car_moved', true), 'ok', 'the admin can turn car-move pushes on');
select col_default_is('public', 'alert_settings', c, d, c || ' defaults to ' || d)
from (values ('push_car_ready', 'true'), ('email_my_requests', 'false'), ('email_flagged', 'false'), ('email_car_moved', 'false')) v (c, d);
select col_is_null('public', 'alert_settings', 'push_car_moved', 'push_car_moved may be null (the role default)');
select col_hasnt_default('public', 'alert_settings', 'push_car_moved', 'push_car_moved has no default: null until picked');

select * from finish();
rollback;
