-- Deleting a photo from a job: managers, general managers and the admin. pgTAP, run against the local stack only (never
-- live), all inside one transaction that is rolled back. Run with `supabase test db`, or:
--   docker exec -i supabase_db_groomers-bay psql -U postgres -v ON_ERROR_STOP=1 -f - < supabase/tests/task_photo_delete.test.sql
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
    'session_id', 'cccccccc-1900-4000-8000-0000000000ee'), p_sql);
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

-- A photo path: <job n's id>/<random id n>.jpg.
create function pg_temp.pth(p_task int, p_file int) returns text language sql as $$
  select format('dddddddd-1900-4000-8000-%s/eeeeeeee-1900-4000-8000-%s.jpg', lpad(p_task::text, 12, '0'), lpad(p_file::text, 12, '0'));
$$;

-- Deletes a photo as p_who; 'ok' or the refusal.
create function pg_temp.del(p_who uuid, p_path text) returns text language sql as $$
  select pg_temp.try_as(p_who, format('select public.delete_task_photo(%L)', p_path));
$$;

-- Gus uploads a file for job n through the storage policy, then lists it on the job, as the app does.
create function pg_temp.add(p_task int, p_file int) returns text language sql as $$
  select pg_temp.try_as('cccccccc-1900-4000-8000-000000000001', format('insert into storage.objects (bucket_id, name) values (%L, %L)',
    'job-photos', pg_temp.pth(p_task, p_file)))
    || ' ' || pg_temp.try_as('cccccccc-1900-4000-8000-000000000001', format('select public.add_task_photo(%L, %L)',
    split_part(pg_temp.pth(p_task, p_file), '/', 1), pg_temp.pth(p_task, p_file)));
$$;

-- Deletes a photo as p_who and returns what the function hands back (the files for the app to remove).
create function pg_temp.del_files(p_who uuid, p_path text) returns text[] language plpgsql as $$
declare
  v text[];
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_who, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  v := public.delete_task_photo(p_path);
  execute 'reset role';
  return v;
end $$;

-- Puts a file straight into a bucket, made p_age ago: a file the app left behind.
create function pg_temp.leftover(p_bucket text, p_name text, p_age interval) returns void language sql as $$
  insert into storage.objects (bucket_id, name, created_at) values (p_bucket, p_name, now() - p_age);
$$;

create function pg_temp.photos(p_task int) returns integer language sql as $$
  select count(*)::integer from public.task_photos where task_id = split_part(pg_temp.pth(p_task, 0), '/', 1)::uuid;
$$;

insert into auth.users (id, email, created_at) values
  ('cccccccc-1900-4000-8000-000000000001', 'pgroomer@groomersbay.test', now()),
  ('cccccccc-1900-4000-8000-000000000002', 'psales@groomersbay.test', now()),
  ('cccccccc-1900-4000-8000-000000000003', 'pmanager@groomersbay.test', now()),
  ('cccccccc-1900-4000-8000-000000000004', 'pgm@groomersbay.test', now()),
  ('cccccccc-1900-4000-8000-000000000005', 'padmin@groomersbay.test', now()),
  ('cccccccc-1900-4000-8000-000000000006', 'pstranger@groomersbay.test', now()),
  ('cccccccc-1900-4000-8000-000000000007', 'pgroomertwo@groomersbay.test', now());
-- ...0006 has an Auth login but no staff row: signed in, but not staff.
insert into public.staff (id, login, name, role, rank) values
  ('cccccccc-1900-4000-8000-000000000001', 'pgroomer', 'Gus', 'groomer', 0),
  ('cccccccc-1900-4000-8000-000000000002', 'psales', 'Sal', 'sales', 1),
  ('cccccccc-1900-4000-8000-000000000003', 'pmanager', 'Mae', 'manager', 2),
  ('cccccccc-1900-4000-8000-000000000004', 'pgm', 'Gee', 'gm', 3),
  ('cccccccc-1900-4000-8000-000000000005', 'padmin', 'Karlos', 'admin', 4),
  ('cccccccc-1900-4000-8000-000000000007', 'pgroomertwo', 'Ann', 'groomer', 0);
-- Two of Gus's finished jobs, made-up regos.
insert into public.tasks (id, type, rego, created_by, assigned_to, status, started_at, finished_at) values
  ('dddddddd-1900-4000-8000-000000000001', 'Groom car', 'TPD191', 'cccccccc-1900-4000-8000-000000000002',
   'cccccccc-1900-4000-8000-000000000001', 'done', now() - interval '1 hour', now() - interval '10 minutes'),
  ('dddddddd-1900-4000-8000-000000000002', 'Groom car', 'TPD192', 'cccccccc-1900-4000-8000-000000000002',
   'cccccccc-1900-4000-8000-000000000001', 'done', now() - interval '1 hour', now() - interval '10 minutes');

-- 1. What the migration adds ------------------------------------------------------------------------------------------
select has_function('public', 'delete_task_photo', array['text'], 'public.delete_task_photo(text) exists');
select is(pg_get_function_result('public.delete_task_photo(text)'::regprocedure), 'text[]',
  'it returns the files to remove: the deleted photo''s first, then any leftovers');
select ok((select prosecdef and proconfig = array['search_path=""'] from pg_proc where oid = 'public.delete_task_photo(text)'::regprocedure),
  'it runs as its owner with an empty search_path');
select ok('photo_removed' = any(enum_range(null::public.log_action)::text[]), 'job history has a photo_removed action');

-- 2. Setup: three photos on job 1, one on job 2, through the app's own path ----------------------------------------------
select is(pg_temp.add(1, n), 'ok ok', 'Gus adds photo ' || n || ' to job 1') from generate_series(1, 3) n;
select is(pg_temp.add(2, 4), 'ok ok', 'Gus adds a photo to job 2');
select is(pg_temp.try_as('cccccccc-1900-4000-8000-000000000001', format('select public.add_task_photo(%L, %L)',
    'dddddddd-1900-4000-8000-000000000001', pg_temp.pth(1, 5))),
  'P0001: Up to 3 photos a job.', 'setup: job 1 is full');
create temp table log_before on commit drop as select count(*) as n, max(id) as last_id from public.task_log;
-- The four photos were taken an hour ago.
update storage.objects set created_at = now() - interval '1 hour' where bucket_id = 'job-photos' and name like 'dddddddd-1900-%';
-- Files on no job: in job 1's folder one from 10 minutes ago (an upload whose attach failed) and one from 4 minutes 59
-- seconds ago (an upload that may still be attached); one in job 2's folder; and one with job 1's folder name in
-- another bucket.
insert into storage.buckets (id, name) values ('pgtap-other', 'pgtap-other');
select pg_temp.leftover('job-photos', pg_temp.pth(1, 6), '10 minutes');
select pg_temp.leftover('job-photos', pg_temp.pth(1, 7), '4 minutes 59 seconds');
select pg_temp.leftover('job-photos', pg_temp.pth(2, 8), '10 minutes');
select pg_temp.leftover('pgtap-other', pg_temp.pth(1, 10), '1 hour');

-- 3. Who can't delete ---------------------------------------------------------------------------------------------------
select is(pg_temp.del(who, pg_temp.pth(1, 1)), '42501: You are not allowed to do that.', label || ' can''t delete a job photo')
from (values ('cccccccc-1900-4000-8000-000000000001'::uuid, 'the groomer who took it'),
             ('cccccccc-1900-4000-8000-000000000007', 'another groomer'),
             ('cccccccc-1900-4000-8000-000000000002', 'sales')) v (who, label);
-- The role is checked before the photo is looked up: a made-up path gets the same answer, so nothing is learnt.
select is(pg_temp.del('cccccccc-1900-4000-8000-000000000001', p), '42501: You are not allowed to do that.',
  'a groomer deleting ' || label || ' gets the same refusal')
from (values (pg_temp.pth(1, 9), 'a photo that isn''t there'), ('not a path', 'a made-up path')) v (p, label);
select is(pg_temp.try_anon(format('select public.delete_task_photo(%L)', pg_temp.pth(1, 1))),
  '42501: permission denied for function delete_task_photo', 'a signed-out visitor can''t delete a job photo');
select is(pg_temp.del('cccccccc-1900-4000-8000-000000000006', pg_temp.pth(1, 1)),
  '42501: You are not signed in as a staff member.', 'a login that isn''t staff can''t delete a job photo');
select is(pg_temp.try_ended('cccccccc-1900-4000-8000-000000000003', format('select public.delete_task_photo(%L)', pg_temp.pth(1, 1))),
  '42501: You are not signed in as a staff member.', 'an ended manager session can''t delete a job photo');
update public.staff set active = false where id = 'cccccccc-1900-4000-8000-000000000003';
select is(pg_temp.del('cccccccc-1900-4000-8000-000000000003', pg_temp.pth(1, 1)),
  '42501: This login is turned off. Ask Tracy or RJ.', 'a turned-off manager can''t delete a job photo');
update public.staff set active = true where id = 'cccccccc-1900-4000-8000-000000000003';
select is(pg_temp.photos(1), 3, 'and job 1 still has its three photos');
select is(pg_temp.try_as('cccccccc-1900-4000-8000-000000000003', 'delete from public.task_photos'),
  '42501: permission denied for table task_photos', 'nobody deletes photo rows directly');

-- 4. Unknown photos -------------------------------------------------------------------------------------------------------
select is(pg_temp.del('cccccccc-1900-4000-8000-000000000003', p), 'P0001: Unknown photo.', 'a manager gets a plain refusal for ' || label)
from (values (pg_temp.pth(1, 9), 'a photo that isn''t there'), ('not a path', 'a made-up path'), (null, 'no path')) v (p, label);
select is((select count(*) from public.task_log), (select n from log_before), 'a refused delete writes no history row');

-- 5. Managers, general managers and the admin delete -------------------------------------------------------------------
-- private.push_alert queues the call to send-alerts with pg_net (which only sends after commit), so the queue row is
-- what shows a push (and any ready email send-alerts would send) was asked for. Point it somewhere that answers nothing.
select vault.create_secret('http://127.0.0.1:9/send-alerts', 'send_alerts_url')
where not exists (select 1 from vault.secrets where name = 'send_alerts_url');
select vault.create_secret('test-only-not-a-secret', 'send_alerts_secret')
where not exists (select 1 from vault.secrets where name = 'send_alerts_secret');
create temp table queued_before on commit drop as select count(*) as n from net.http_request_queue;
-- Returns the deleted photo's file, then the 10-minute-old leftover. Not the job's listed photos, not the upload from
-- 4 minutes 59 seconds ago, not job 2's files and not the other bucket's.
select is(pg_temp.del_files('cccccccc-1900-4000-8000-000000000003', pg_temp.pth(1, 1)),
  array[pg_temp.pth(1, 1), pg_temp.pth(1, 6)], 'a manager deletes a job photo and gets its file and the old leftover back');
select is(pg_temp.photos(1), 2, 'job 1 has two photos left');
select is((select count(*)::int from public.task_photos where path = pg_temp.pth(1, 1)), 0, 'the deleted one is gone');
select is(pg_temp.photos(2), 1, 'job 2 is untouched');
select is((select count(*)::int from storage.objects where bucket_id = 'job-photos' and name = pg_temp.pth(1, 1)), 1,
  'the file stays in the bucket for the app to delete with the path it got back');
select is(pg_temp.del('cccccccc-1900-4000-8000-000000000003', pg_temp.pth(1, 1)), 'P0001: Unknown photo.',
  'deleting the same photo again gets the plain refusal');
-- The app's remove didn't happen (the tab closed): the next delete on the job hands those files back again, oldest first.
select is(pg_temp.del_files('cccccccc-1900-4000-8000-000000000004', pg_temp.pth(1, 2)),
  array[pg_temp.pth(1, 2), pg_temp.pth(1, 1), pg_temp.pth(1, 6)],
  'a general manager deletes a job photo and also gets back the earlier delete''s file and the leftover');
-- Gus uploads to job 2 and hasn't listed it yet: never swept, however the clock reads.
select is(pg_temp.try_as('cccccccc-1900-4000-8000-000000000001', format('insert into storage.objects (bucket_id, name) values (%L, %L)',
  'job-photos', pg_temp.pth(2, 9))), 'ok', 'setup: Gus uploads a photo to job 2 and has not listed it yet');
select is(pg_temp.del_files('cccccccc-1900-4000-8000-000000000005', pg_temp.pth(2, 4)),
  array[pg_temp.pth(2, 4), pg_temp.pth(2, 8)], 'the admin deletes a job photo; Gus''s new upload is not in the list');
select is(pg_temp.photos(1) + pg_temp.photos(2), 1, 'one photo is left across both jobs');
select is((select count(*) from public.task_log), (select n + 3 from log_before),
  'each of the three deletes writes one history row, and the repeat delete none');
-- Shaped like the photo_added row: who, which job, nothing else (no rego, note or staff target).
select results_eq(
  format($$select staff_id, action::text, task_id, rego, note, target_staff_id from public.task_log where id > %s order by id$$,
    (select last_id from log_before)),
  $$values ('cccccccc-1900-4000-8000-000000000003'::uuid, 'photo_removed', 'dddddddd-1900-4000-8000-000000000001'::uuid, null::text, null::text, null::uuid),
           ('cccccccc-1900-4000-8000-000000000004', 'photo_removed', 'dddddddd-1900-4000-8000-000000000001', null, null, null),
           ('cccccccc-1900-4000-8000-000000000005', 'photo_removed', 'dddddddd-1900-4000-8000-000000000002', null, null, null)$$,
  'each delete logs photo_removed with the remover and the job');
select is((select count(*) from net.http_request_queue), (select n from queued_before), 'a removed photo sends no push or email');
insert into public.task_log (staff_id, action, task_id) values
  ('cccccccc-1900-4000-8000-000000000001', 'finished', 'dddddddd-1900-4000-8000-000000000001');
select is((select count(*) from net.http_request_queue), (select n + 1 from queued_before),
  'control: a finished row does queue one, so the push trigger was live');

-- 6. A deleted photo frees its place: Gus can add a new one -------------------------------------------------------------
select is(pg_temp.add(1, 5), 'ok ok', 'Gus adds a photo to job 1 again');
select is(pg_temp.photos(1), 2, 'job 1 has two photos');

-- 7. The age rule: a file on no photo is swept once it is more than 5 minutes old -------------------------------------
update storage.objects set created_at = now() - interval '5 minutes 1 second' where bucket_id = 'job-photos' and name = pg_temp.pth(1, 7);
select is(pg_temp.del_files('cccccccc-1900-4000-8000-000000000003', pg_temp.pth(1, 3)),
  array[pg_temp.pth(1, 3), pg_temp.pth(1, 1), pg_temp.pth(1, 2), pg_temp.pth(1, 6), pg_temp.pth(1, 7)],
  'past 5 minutes the unlisted upload is swept too; Gus''s photo just listed is not');
select is(pg_temp.photos(1), 1, 'job 1 keeps the photo Gus just listed');

-- 8. Rights ---------------------------------------------------------------------------------------------------------------
select is(has_function_privilege(r, 'public.delete_task_photo(text)', 'execute'), r = 'authenticated',
  r || (case when r = 'authenticated' then ' can' else ' can''t' end) || ' execute delete_task_photo')
from (values ('public'), ('anon'), ('authenticated'), ('service_role')) w (r);

-- 9. The stored function body is pure ASCII ----------------------------------------------------------------------------
select ok((select prosrc !~ '[^\x01-\x7f]' from pg_proc where oid = 'public.delete_task_photo(text)'::regprocedure),
  'delete_task_photo is pure ASCII');

select * from finish();
rollback;
