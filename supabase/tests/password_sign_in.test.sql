-- Phase 27: work email and password first, PIN second (20261214000000_password_sign_in.sql, docs/handoffs/phase-27.md).
-- pgTAP, run against the local stack only (never live), all inside one transaction that is rolled back. Run with
-- `supabase test db`. The "secrets" here stand in for the Edge Function's peppered values (pinPassword of
-- 'password:' plus the password): any text, obviously fake. Email hashes stand in as 'eh:' plus the clean email.
begin;
create extension if not exists pgtap with schema extensions;
set search_path to extensions, public;
select no_plan();

-- Start from empty limits and passwords, so rows left on the local stack don't count.
delete from private.pin_reset_requests;
delete from private.pin_reset_tokens;
delete from private.pin_tries;
delete from private.pin_ok;
delete from private.staff_passwords;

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
-- The first value p_sql returns, read with the given claims.
create function pg_temp.val_claims(p_claims jsonb, p_sql text) returns text language plpgsql as $$
declare
  v text;
begin
  perform set_config('request.jwt.claims', p_claims::text, true);
  execute 'set local role authenticated';
  execute p_sql into v;
  execute 'reset role';
  return v;
end $$;

-- Test login n: a7000000-2700-4000-8000-0000000000nn.
create function pg_temp.id(n int) returns uuid language sql as $$
  select ('a7000000-2700-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid $$;
create function pg_temp.bf(p text) returns text language sql as $$ select extensions.crypt(p, extensions.gen_salt('bf', 4)) $$;
-- Whether p matches the person's stored password hash.
create function pg_temp.pw_is(n int, p text) returns boolean language sql as $$
  select extensions.crypt(p, hash) = hash from private.staff_passwords where staff_id = pg_temp.id(n) $$;

-- The service-role calls, as (outcome,email,staff_id) or 'SQLSTATE: message'.
create function pg_temp.sign(p_email text, p_secret text, p_ip text, p_unknown boolean default false) returns text language plpgsql as $$
declare v text;
begin
  select row(r.outcome, r.email, r.staff_id)::text into v
  from public.password_sign_in(p_email, 'eh:' || lower(trim(p_email)), p_secret, p_ip, p_unknown) r;
  return v;
exception when others then return sqlstate || ': ' || sqlerrm;
end $$;
create function pg_temp.first(p_email text, p_secret text, p_new text, p_pin text, p_ip text) returns text language plpgsql as $$
declare v text;
begin
  select row(r.outcome, r.email, r.staff_id)::text into v
  from public.password_first_use(p_email, 'eh:' || lower(trim(coalesce(p_email, ''))), p_secret, p_new, p_pin, p_ip, false) r;
  return v;
exception when others then return sqlstate || ': ' || sqlerrm;
end $$;
create function pg_temp.issue(n int, p_email text, p_secret text, p_reissue boolean default false) returns text language plpgsql as $$
begin
  perform public.issue_temp_password(pg_temp.id(n), p_email, 'eh:' || lower(trim(coalesce(p_email, ''))), p_secret, p_reissue);
  return 'ok';
exception when others then return sqlstate || ': ' || sqlerrm;
end $$;
create function pg_temp.change(n int, p_session uuid, p_old text, p_new text, p_ip text) returns text language plpgsql as $$
begin
  return public.password_change(pg_temp.id(n), p_session, p_old, p_new, p_ip, false);
exception when others then return sqlstate || ': ' || sqlerrm;
end $$;
create function pg_temp.pin_check(n int, p_secret text, p_pin text, p_ip text) returns text language plpgsql as $$
begin
  return public.password_pin_check(pg_temp.id(n), p_secret, p_pin, p_ip, false);
exception when others then return sqlstate || ': ' || sqlerrm;
end $$;
create function pg_temp.clear(p_who int, n int) returns text language sql as $$
  select pg_temp.try_as(pg_temp.id(p_who), format('select public.clear_pin(%L::uuid)', pg_temp.id(n))) $$;
create function pg_temp.ways(n int) returns text language sql as $$
  select pg_temp.val_claims(jsonb_build_object('sub', pg_temp.id(n), 'role', 'authenticated'),
    'select row(w.has_password, w.has_pin)::text from public.my_sign_in_ways() w') $$;
-- The Staff page's Make temporary password, as the manager. The secret is any 43 characters; the email hash any 64 hex.
create function pg_temp.hx(p text) returns text language sql as $$ select encode(extensions.digest(p, 'sha256'), 'hex') $$;
create function pg_temp.sec(p text) returns text language sql as $$ select rpad(p, 43, 'x') $$;
create function pg_temp.make(p_who int, n int, p_secret text, p_email_hash text, p_kind text default 'new') returns text language sql as $$
  select pg_temp.try_as(pg_temp.id(p_who), format('select public.make_temp_password(%L::uuid, %L, %L, %L)', pg_temp.id(n), p_secret, p_email_hash, p_kind)) $$;
-- The hint on a refused Make temporary password ('temp_password_live' when the Staff page may offer to replace it).
create function pg_temp.make_hint(p_who int, n int, p_secret text, p_email_hash text) returns text language plpgsql as $$
declare
  v text;
  v_staff uuid := pg_temp.id(n);
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', pg_temp.id(p_who), 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin
    perform public.make_temp_password(v_staff, p_secret, p_email_hash, 'new');
  exception when others then
    get stacked diagnostics v = pg_exception_hint;
  end;
  execute 'reset role';
  return v;
end $$;
-- Expiry words as the refusal gives them, yard time.
create function pg_temp.until(p_at timestamptz) returns text language sql as $$
  select to_char(p_at at time zone 'Pacific/Auckland', 'Dy FMDD Mon "at" FMHH12:MI am') $$;
-- The alarm column of a password sign-in (review fix B2).
create function pg_temp.sign_alarm(p_email text, p_secret text, p_ip text) returns boolean language sql as $$
  select r.alarm from public.password_sign_in(p_email, 'eh:' || lower(trim(p_email)), p_secret, p_ip, false) r $$;
create function pg_temp.remove_pin(n int, p_session uuid, p_secret text, p_ip text) returns text language plpgsql as $$
begin
  return public.remove_my_pin(pg_temp.id(n), p_session, p_secret, p_ip, false);
exception when others then return sqlstate || ': ' || sqlerrm;
end $$;
create function pg_temp.active(p_who int, n int, p_on boolean) returns text language sql as $$
  select pg_temp.try_as(pg_temp.id(p_who), format('select public.set_staff_active(%L::uuid, %L)', pg_temp.id(n), p_on)) $$;
-- A work email and PIN try through public.pin_sign_in (the existing path), as (outcome).
create function pg_temp.email_pin(p_email text, p_ip text) returns text language sql as $$
  select row(r.outcome)::text from public.pin_sign_in('not-a-pin', null, p_ip, false, p_email, 'eh:' || p_email) r $$;
-- Makes an address trusted: two active logins signed in from it.
create function pg_temp.trust(p_ip text) returns void language sql as $$
  insert into private.pin_ok (ip_hash, staff_id) values (p_ip, pg_temp.id(1)), (p_ip, pg_temp.id(2)) $$;

-- Test logins: 01 Gina (gm), 02 Mia and 03 Max (managers), 04 Rosie (groomer), 05 Sid (sales), 06 Ted (groomer,
-- turned off), 07 Kp (admin), 08 Nora, 09 Nell, 10 Rhea (a feedback reader), 11 Jo, 12 Una, 13 Ivy, 14 Sam (groomers;
-- Sam's Auth login is deleted), 15 Gwen (a second gm), 16 Kai (a new hire: a work email, nothing else). A PIN is a
-- bcrypt hash of 'pin-pwNN' with the pin_hmac mark.
insert into auth.users (id, email, created_at, encrypted_password, raw_app_meta_data)
select pg_temp.id(n), 'pw' || lpad(n::text, 2, '0') || '@example.com', now(),
       case when n in (1, 2, 3, 4, 7, 10, 15) then pg_temp.bf('pin-pw' || lpad(n::text, 2, '0')) else '' end,
       case when n in (1, 2, 3, 4, 7, 10, 15) then '{"provider":"email","pin_hmac":true}' else '{"provider":"email"}' end::jsonb
from generate_series(1, 16) n;
update auth.users set deleted_at = now() where id = pg_temp.id(14);
insert into public.staff (id, login, name, role, rank, active)
select pg_temp.id(n), 'pw' || lpad(n::text, 2, '0'), name, role::public.staff_role, rank, active
from (values (1, 'Gina', 'gm', 3, true), (2, 'Mia', 'manager', 2, true), (3, 'Max', 'manager', 2, true),
             (4, 'Rosie', 'groomer', 0, true), (5, 'Sid', 'sales', 1, true), (6, 'Ted', 'groomer', 0, false),
             (7, 'Kp', 'admin', 4, true), (8, 'Nora', 'groomer', 0, true), (9, 'Nell', 'groomer', 0, true),
             (10, 'Rhea', 'groomer', 0, true), (11, 'Jo', 'groomer', 0, true), (12, 'Una', 'groomer', 0, true),
             (13, 'Ivy', 'groomer', 0, true), (14, 'Sam', 'groomer', 0, true), (15, 'Gwen', 'gm', 3, true),
             (16, 'Kai', 'groomer', 0, true)) v (n, name, role, rank, active);
insert into private.feedback_readers (staff_id) values (pg_temp.id(10));
-- Nora, Nell, Max, Sid, Rhea and Ivy have no work email yet. The admin's is set by SQL (the app can't).
insert into public.staff_emails (staff_id, work_email)
select pg_temp.id(n), e || '@example.com'
from (values (1, 'gina'), (2, 'mia'), (4, 'rosie'), (6, 'ted'), (7, 'kp'), (11, 'jo'), (12, 'una'), (14, 'sam'),
             (15, 'gwen'), (16, 'kai')) v (n, e);
-- Passwords of their own, set straight in the table: Gina, Ted (turned off), Sam (deleted), Gwen, and the admin (by SQL
-- only: the functions never give the admin one).
insert into private.staff_passwords (staff_id, hash, temporary)
select pg_temp.id(n), pg_temp.bf(p), false
from (values (1, 'own-gina'), (6, 'own-ted'), (7, 'own-kp'), (14, 'own-sam'), (15, 'own-gwen')) v (n, p);

-- 1. Who can call what --------------------------------------------------------------------------------------------------
select ok(not has_function_privilege(r, f, 'execute'), r || ' cannot run ' || f)
from unnest(array['anon', 'authenticated']) r,
     unnest(array['public.password_sign_in(text, text, text, text, boolean)',
                  'public.password_first_use(text, text, text, text, text, text, boolean)',
                  'public.password_change(uuid, uuid, text, text, text, boolean)',
                  'public.password_pin_check(uuid, text, text, text, boolean)',
                  'public.issue_temp_password(uuid, text, text, text, boolean)',
                  'public.password_states()', 'public.remove_my_pin(uuid, uuid, text, text, boolean)']) f;
select ok(has_function_privilege('service_role', f, 'execute'), 'the Edge Functions and the script (service role) run ' || f)
from unnest(array['public.password_sign_in(text, text, text, text, boolean)',
                  'public.password_first_use(text, text, text, text, text, text, boolean)',
                  'public.password_change(uuid, uuid, text, text, text, boolean)',
                  'public.password_pin_check(uuid, text, text, text, boolean)',
                  'public.issue_temp_password(uuid, text, text, text, boolean)',
                  'public.password_states()', 'public.remove_my_pin(uuid, uuid, text, text, boolean)']) f;
select ok(not has_function_privilege('anon', f, 'execute') and has_function_privilege('authenticated', f, 'execute'),
  'a signed-in caller can try ' || f || ' (the function decides); anon cannot')
from unnest(array['public.clear_pin(uuid)', 'public.my_sign_in_ways()', 'public.staff_not_set_up()',
                  'public.make_temp_password(uuid, text, text, text)', 'public.set_staff_active(uuid, boolean)']) f;
select ok(not has_function_privilege(r, 'public.issue_setup_code(uuid, text)', 'execute'),
  'nothing calls issue_setup_code any more, so ' || r || ' cannot (A4)')
from unnest(array['anon', 'authenticated']) r;
select ok(not has_function_privilege(r, f, 'execute'), 'nobody outside the database runs ' || f || ' (' || r || ')')
from unnest(array['anon', 'authenticated', 'service_role']) r,
     unnest(array['private.temp_password_expires_after()', 'private.temp_password_removed_after()', 'private.temp_password_wrong_limit()',
                  'private.password_salt()', 'private.email_budget_closed(text, boolean)', 'private.drop_pin(uuid, uuid)',
                  'private.password_usable(boolean, timestamptz)', 'private.password_account(text)',
                  'private.temp_password_wrong(uuid, text)', 'private.record_sign_in(text, uuid)',
                  'private.password_check(uuid, text, text, boolean, text, text)',
                  'private.remove_old_temp_passwords()']) f;
select ok(not has_function_privilege(r, 'private.pin_tries_over(text, boolean, text, uuid)', 'execute'),
  'pin_tries_over keeps no grants after its create or replace (' || r || ')')
from unnest(array['anon', 'authenticated']) r;
select ok(not has_table_privilege(r, 'private.staff_passwords', p), r || ' has no ' || p || ' on staff_passwords')
from unnest(array['anon', 'authenticated', 'service_role']) r, unnest(array['select', 'insert', 'update', 'delete']) p;
select is((select relrowsecurity from pg_class where oid = 'private.staff_passwords'::regclass), true, 'row-level security is on');

-- The two durations, in one place (Karlos, 4 Dec 2026).
select is(private.temp_password_expires_after(), interval '48 hours', 'a first-time password works for 48 hours');
select is(private.temp_password_removed_after(), interval '72 hours', 'and its row goes 72 hours after it was issued');
select is(private.temp_password_wrong_limit(), 5, 'and 5 wrong tries delete it (Karlos, 4 Dec 2026)');
select is((select string_agg(proname || '=' || provolatile::text, ',' order by proname) from pg_proc
           where pronamespace = 'private'::regnamespace and proname like 'temp_password_%'
             and proname in ('temp_password_expires_after', 'temp_password_removed_after', 'temp_password_wrong_limit')),
  'temp_password_expires_after=s,temp_password_removed_after=s,temp_password_wrong_limit=s', 'all three are stable, not immutable (L3)');
select is((select string_agg(distinct substr(private.password_salt(), 1, 7), ',') from generate_series(1, 3)), '$2a$10$',
  'one helper gives the bcrypt cost (10) for every hash and dummy compare (L6)');
select is((select schedule || ' ' || command || ' ' || username from cron.job where jobname = 'remove-old-temp-passwords'),
  '7 * * * * select private.remove_old_temp_passwords() postgres', 'an hourly job removes them, as postgres');

-- 2. Issuing a first-time password (Karlos's script) ---------------------------------------------------------------------
select is(pg_temp.issue(8, ' Nora@Example.com ', 'tmp-nora'), 'ok', 'Nora, with no work email yet, gets a first-time password');
select is((select row(work_email, self_set_at)::text from public.staff_emails where staff_id = pg_temp.id(8)), '(nora@example.com,)',
  'her work email is stored clean, as set by someone else');
select is((select row(p.temporary, p.hash like '$2a$10$%', p.hash <> 'tmp-nora', p.wrong_tries, p.taken_tries, p.set_at = now())::text
           from private.staff_passwords p where p.staff_id = pg_temp.id(8)),
  '(t,t,t,0,0,t)', 'only a bcrypt hash (cost 10) is stored, marked temporary, issued now');
select is(pg_temp.pw_is(8, 'tmp-nora'), true, 'and it is the hash of the secret sent');
select is((select string_agg(row(l.staff_id = pg_temp.id(8), l.action)::text, ',') from public.task_log l where l.target_staff_id = pg_temp.id(8)),
  '(t,temp_password)', 'logged on her own login (the script has no caller)');
select is(public.issue_temp_password(pg_temp.id(9), 'nell@example.com', 'eh:nell@example.com', 'tmp-nell', false), now() + interval '48 hours',
  'the reply is when it runs out, for the script''s file');
select is(pg_temp.issue(8, 'nora@example.com', 'tmp-nora-2'), 'P0001: This person already has a password. Reissue it to replace it.',
  'a live first-time password is not replaced by accident');
select is(pg_temp.issue(1, 'gina@example.com', 'tmp-gina'), 'P0001: This person already has a password. Reissue it to replace it.',
  'nor is a password of their own');
select is(pg_temp.pw_is(1, 'own-gina'), true, 'Gina keeps hers');
select is(pg_temp.issue(7, 'kp@example.com', 'tmp-kp'), '42501: This login is managed by KP Enterprise.', 'the admin never gets one');
select is(pg_temp.issue(6, 'ted@example.com', 'tmp-ted', true), 'P0001: Only an active login can get a first-time password.',
  'nor does a turned-off login, even on purpose');
select is(pg_temp.issue(99, 'x@example.com', 'tmp-x'), 'P0001: Only an active login can get a first-time password.', 'nor nobody');
select is(pg_temp.issue(2, 'other@example.com', 'tmp-mia'),
  'P0001: This login has a different work email. Change it on the Staff page first.', 'a different email than the stored one is refused');
select is(pg_temp.issue(3, 'mia@example.com', 'tmp-max'), 'P0001: Someone else already has that email.', 'so is someone else''s email');
select is(pg_temp.issue(3, 'not-an-email', 'tmp-max'), 'P0001: That doesn''t look like an email address.', 'and a malformed one');
select is(pg_temp.issue(3, '  ', 'tmp-max'), '22023: issue_temp_password needs the login, a work email, its hash and the secret.', 'a blank email is a bug');
select is(pg_temp.issue(3, 'max@example.com', null), '22023: issue_temp_password needs the login, a work email, its hash and the secret.', 'so is no secret');
select throws_ok(format('select public.issue_temp_password(%L::uuid, %L, null, %L, false)', pg_temp.id(3), 'max@example.com', 'tmp-max'),
  '22023', 'issue_temp_password needs the login, a work email, its hash and the secret.', 'and so is no email hash');
select is((select count(*)::int from public.staff_emails where staff_id = pg_temp.id(3) and work_email is not null)
       + (select count(*)::int from private.staff_passwords where staff_id in (pg_temp.id(2), pg_temp.id(3))), 0,
  'the refusals stored no email and no password');

-- Reissue: replaces what she had and ends her sessions; her PIN stays.
insert into auth.sessions (id, user_id, created_at) values ('5e550000-2700-4000-8000-000000000004', pg_temp.id(4), now());
select is(pg_temp.issue(4, 'rosie@example.com', 'tmp-rosie'), 'ok', 'Rosie (with a PIN) gets one');
select is((select count(*)::int from auth.sessions where user_id = pg_temp.id(4)), 1, 'a first issue leaves her sessions');
select is(pg_temp.issue(4, 'rosie@example.com', 'tmp-rosie-2', true), 'ok', 'reissued on purpose');
select is(pg_temp.pw_is(4, 'tmp-rosie-2'), true, 'the new one replaced the old');
select is((select count(*)::int from auth.sessions where user_id = pg_temp.id(4)), 0, 'and her sessions are ended');
select is((select private.has_pin(encrypted_password, raw_app_meta_data) from auth.users where id = pg_temp.id(4)), true, 'her PIN is left alone');
-- An expired one is replaced without asking.
select is(pg_temp.issue(12, 'una@example.com', 'tmp-una-old'), 'ok', 'Una gets one');
update private.staff_passwords set set_at = now() - interval '49 hours' where staff_id = pg_temp.id(12);
select is(pg_temp.issue(12, 'una@example.com', 'tmp-una'), 'ok', 'after 48 hours it is replaced without reissuing');
select is(pg_temp.pw_is(12, 'tmp-una'), true, 'with the new one');
-- L7: an issue clears the wrong tries counted on that work email (as a Forgot PIN reset does), and only those.
insert into private.pin_tries (ip_hash, account_key)
select 'ip-l7', k from (values ('eh:una@example.com'), ('eh:una@example.com'), ('eh:jo@example.com'), ('staff:' || pg_temp.id(12))) v (k);
select is(pg_temp.issue(12, 'una@example.com', 'tmp-una', true), 'ok', 'Una''s is reissued');
select is((select string_agg(account_key, ',' order by account_key) from private.pin_tries where ip_hash = 'ip-l7'),
  'eh:jo@example.com,staff:' || pg_temp.id(12), 'her email''s wrong tries are cleared; others'' and her login''s stay');
delete from private.pin_tries where ip_hash = 'ip-l7';
-- A wrong try still under way against her old first-time password (it read the old hash) doesn't count on the new one.
select is((select wrong_tries from private.staff_passwords where staff_id = pg_temp.id(12)), 0, 'the new one starts at 0 wrong tries');
select lives_ok(format('select private.temp_password_wrong(%L::uuid, %L)', pg_temp.id(12), pg_temp.bf('tmp-una')),
  'a wrong try recorded against an older hash');
select is((select wrong_tries from private.staff_passwords where staff_id = pg_temp.id(12)), 0, 'is not counted on the reissued one');
-- L5: a work email set by someone else at the same moment is never replaced. (Here the other email is already stored,
-- as it would be once that write commits; the insert finds it and the read-back refuses.)
select is(pg_temp.issue(3, 'max@example.com', 'tmp-max'), 'ok', 'Max, with no work email, gets one with his email');
delete from private.staff_passwords where staff_id = pg_temp.id(3);
delete from public.staff_emails where staff_id = pg_temp.id(3);
insert into public.staff_emails (staff_id, work_email) values (pg_temp.id(3), 'max.new@example.com');
select is(pg_temp.issue(3, 'max@example.com', 'tmp-max'),
  'P0001: This login has a different work email. Change it on the Staff page first.', 'one stored meanwhile is not replaced');
select is((select work_email from public.staff_emails where staff_id = pg_temp.id(3)), 'max.new@example.com', 'it stays');
delete from public.staff_emails where staff_id = pg_temp.id(3);
-- The hourly clean-up leaves a first-time password reissued just now, even if the one before it was old.
update private.staff_passwords set set_at = now() - interval '73 hours' where staff_id = pg_temp.id(12);
select is(pg_temp.issue(12, 'una@example.com', 'tmp-una-new', true), 'ok', 'an old one reissued');
select lives_ok('select private.remove_old_temp_passwords()', 'the clean-up runs');
select is(pg_temp.pw_is(12, 'tmp-una-new'), true, 'and leaves the reissued one');
select is(pg_temp.issue(12, 'una@example.com', 'tmp-una', true), 'ok', 'back to tmp-una for the tests below');
update private.staff_passwords set set_at = now() - interval '49 hours' where staff_id = pg_temp.id(12);
select is(pg_temp.issue(11, 'jo@example.com', 'tmp-jo'), 'ok', 'Jo gets one');
-- A1: the ready-email switch makes a row with no email; that still counts as no email.
insert into public.staff_emails (staff_id, email_ready_alerts) values (pg_temp.id(13), true);
select is(pg_temp.issue(13, 'ivy@example.com', 'tmp-ivy'), 'ok', 'Ivy, with a ready-email row but no email, gets one (A1)');
select is((select row(work_email, email_ready_alerts)::text from public.staff_emails where staff_id = pg_temp.id(13)), '(ivy@example.com,t)',
  'her email is stored on that row and her ready-email choice stays');
select is(pg_temp.issue(5, 'sid@example.com', 'tmp-sid'), 'ok', 'Sid gets one');

-- 3. Signing in with email and password ---------------------------------------------------------------------------------
select is(pg_temp.sign('gina@example.com', 'own-gina', 'ip-g1'), format('(ok,pw01@example.com,%s)', pg_temp.id(1)),
  'her own password signs Gina in: the reply has her Auth email and id, for the one-time link');
select is((select count(*)::int from private.pin_ok where ip_hash = 'ip-g1' and staff_id = pg_temp.id(1)), 1,
  'and records the sign-in from that address (for trusted addresses)');
select is(pg_temp.sign(' GINA@Example.com ', 'own-gina', 'ip-g2'), format('(ok,pw01@example.com,%s)', pg_temp.id(1)),
  'the email is matched trimmed and in lower case');
select is(pg_temp.sign('gina@example.com', 'nope', 'ip-g3'), '(wrong,,)', 'a wrong password is wrong');
select is((select row(account_key, pin_only)::text from private.pin_tries where ip_hash = 'ip-g3'), '(eh:gina@example.com,f)',
  'and counts against the address and the email, like a work email and PIN try');
select is(pg_temp.sign('nobody@example.com', 'own-gina', 'ip-g3'), '(wrong,,)', 'an unknown email gets the same reply');
select is(pg_temp.sign('gina@example.com', 'pin-pw01', 'ip-g3'), '(wrong,,)', 'her PIN is not her password');
select is(pg_temp.sign('nora@example.com', 'tmp-nora', 'ip-n1'), '(first_time,,)',
  'the right first-time password gets first_time, never a session');
select is((select count(*)::int from private.pin_tries where ip_hash = 'ip-n1') + (select count(*)::int from private.pin_ok where staff_id = pg_temp.id(8)), 0,
  'not counted as a wrong try, and no sign-in recorded');
select is(pg_temp.sign('ted@example.com', 'own-ted', 'ip-t1'), '(wrong,,)', 'a turned-off login is wrong');
select is(pg_temp.sign('kp@example.com', 'own-kp', 'ip-t2'), '(wrong,,)', 'the admin never signs in with a password');
select is(pg_temp.sign('sam@example.com', 'own-sam', 'ip-t3'), '(wrong,,)', 'nor does a deleted login');
select is(pg_temp.sign('una@example.com', 'tmp-una', 'ip-u1'), '(wrong,,)', 'a first-time password past 48 hours is wrong');
select is((select wrong_tries from private.staff_passwords where staff_id = pg_temp.id(12)), 0, 'and an expired one isn''t counted on');
select is(pg_temp.sign(null, 'x', 'ip-t1'), '22023: password_sign_in needs the email, its hash, the secret and the address hash.',
  'a missing argument is a bug');
-- The address limit: 5 wrong tries in 15 minutes, then even the right password is refused.
select is(pg_temp.sign('nobody2@example.com', 'x', 'ip-g3') || pg_temp.sign('nobody3@example.com', 'x', 'ip-g3'), '(wrong,,)(wrong,,)', 'two more wrong');
select is(pg_temp.sign('gina@example.com', 'own-gina', 'ip-g3'), '(too_many,,)', 'the 6th try from that address is refused, right or not');
select is((select count(*)::int from private.pin_tries where ip_hash = 'ip-g3'), 5, 'and a refused try isn''t counted');
select is((select string_agg(pg_temp.sign('gina@example.com', 'x', 'ip-unk', true), '') from generate_series(1, 3)), '(wrong,,)(wrong,,)(wrong,,)',
  'three wrong from the unknown-address bucket');
select is(pg_temp.sign('gina@example.com', 'own-gina', 'ip-unk', true), '(too_many,,)', 'the unknown-address bucket closes at 3');
-- A first-time password goes after 5 wrong tries, counted on it from any address. From one address the 5 fit inside
-- the address limit (5 in 15 minutes) and the email-and-address limit (also 5), so all 5 get the plain reply, the 5th
-- deletes it, and the 6th from there gets too_many, as anything does after 5 wrong tries from one address.
select is((select string_agg(pg_temp.sign('jo@example.com', 'bad', 'ip-j1'), '') from generate_series(1, 4) i), repeat('(wrong,,)', 4),
  'four wrong tries on Jo''s first-time password from one address');
select is((select wrong_tries from private.staff_passwords where staff_id = pg_temp.id(11)), 4, 'are counted on it');
select is(pg_temp.sign('jo@example.com', 'bad', 'ip-j1'), '(wrong,,)', 'the fifth gets the same plain reply');
select is((select count(*)::int from private.staff_passwords where staff_id = pg_temp.id(11)), 0, 'and deletes it');
select is(pg_temp.sign('jo@example.com', 'tmp-jo', 'ip-j1'), '(too_many,,)', 'a sixth try from that address is refused by the address limit');
select is(pg_temp.sign('jo@example.com', 'tmp-jo', 'ip-j2'), '(wrong,,)', 'and from anywhere else the right one no longer works');
-- Wrong tries from different addresses add up on the row too.
select is(pg_temp.issue(11, 'jo@example.com', 'tmp-jo', true), 'ok', 'Jo gets a new one');
select is((select string_agg(pg_temp.sign('jo@example.com', 'bad', 'ip-jj' || i), '') from generate_series(1, 5) i), repeat('(wrong,,)', 5),
  'five wrong tries, each from a different address');
select is((select count(*)::int from private.staff_passwords where staff_id = pg_temp.id(11)), 0, 'delete it as well');
-- A password of their own is never locked out by wrong tries; the time limits do that job.
select is((select string_agg(pg_temp.sign('gina@example.com', 'bad', 'ip-k' || i), '') from generate_series(1, 10) i), repeat('(wrong,,)', 10),
  'ten wrong tries on Gina''s own password');
select is(pg_temp.sign('gina@example.com', 'own-gina', 'ip-k11'), format('(ok,pw01@example.com,%s)', pg_temp.id(1)), 'she still signs in');
-- A6: the compare runs before the locks, so the row is read again once they are held. Here a stand-in pin_tries_lock
-- replaces the person's hash right after taking its locks (as a Reset password or reissue landing in between would).
create temp table saved_lock as select pg_get_functiondef('private.pin_tries_lock(text, text, uuid)'::regprocedure) d;
create or replace function private.pin_tries_lock(p_ip_hash text, p_email_hash text, p_staff uuid) returns void
language plpgsql security definer set search_path = '' as $f$
begin
  if coalesce(current_setting('test.race', true), '') <> '' then
    update private.staff_passwords set hash = 'replaced mid-call' where staff_id = current_setting('test.race')::uuid;
  end if;
end $f$;
select set_config('test.race', pg_temp.id(15)::text, true);
select is(pg_temp.sign('gwen@example.com', 'own-gwen', 'ip-race1'), '(wrong,,)', 'a password replaced between the compare and the locks is wrong, never a session (A6)');
select set_config('test.race', pg_temp.id(8)::text, true);
select is(pg_temp.sign('nora@example.com', 'tmp-nora', 'ip-race2'), '(wrong,,)', 'and a first-time password replaced meanwhile is wrong, not first_time');
select set_config('test.race', '', true);
do $$ begin execute (select d from saved_lock); end $$;
update private.staff_passwords set hash = pg_temp.bf('own-gwen') where staff_id = pg_temp.id(15);
update private.staff_passwords set hash = pg_temp.bf('tmp-nora'), wrong_tries = 0 where staff_id = pg_temp.id(8);
select is(pg_temp.sign('gwen@example.com', 'own-gwen', 'ip-race3'), format('(ok,pw15@example.com,%s)', pg_temp.id(15)), 'with the lock back, she signs in');
-- No readable address (p_ip_unknown null) is the unknown-address bucket: 3 wrong tries close it.
select is((select string_agg(pg_temp.sign('pz@example.com', 'x', 'ip-nul', null), '') from generate_series(1, 3)), repeat('(wrong,,)', 3),
  'three wrong with p_ip_unknown null');
select is(pg_temp.sign('gina@example.com', 'own-gina', 'ip-nul', null), '(too_many,,)', 'then refused, as the unknown-address bucket');

-- 3b. The per-email limits on the password path (review M3) -------------------------------------------------------------
select pg_temp.trust('ip-yard');
select is(pg_temp.sign('pa@example.com', 'x', 'ip-yard'), '(wrong,,)', 'a wrong try from the yard (a trusted address)');
select is((select string_agg(trusted::text, ',') from private.pin_tries where ip_hash = 'ip-yard'), 'true', 'is stored as trusted');
select is(pg_temp.sign('pa@example.com', 'x', 'ip-out'), '(wrong,,)', 'one from elsewhere');
select is((select string_agg(trusted::text, ',') from private.pin_tries where ip_hash = 'ip-out'), 'false', 'is not');
-- 5 tries on one email from one address in 15 minutes. At the yard the address allows 20, so this limit shows alone.
select is((select string_agg(pg_temp.sign('pa@example.com', 'x', 'ip-yard'), '') from generate_series(1, 4)), repeat('(wrong,,)', 4),
  'four more on that email from the yard');
select is(pg_temp.sign('pa@example.com', 'x', 'ip-yard'), '(too_many,,)', 'the sixth on one email from one address is refused');
select is(pg_temp.sign('pb@example.com', 'x', 'ip-yard'), '(wrong,,)', 'another email from the yard still gets an answer');
-- Password tries and work email and PIN tries share one email budget.
select pg_temp.trust('ip-yard2');
select is((select string_agg(pg_temp.sign('pc@example.com', 'x', 'ip-yard2'), '') from generate_series(1, 4)), repeat('(wrong,,)', 4),
  'four wrong passwords on one email');
select is(pg_temp.email_pin('pc@example.com', 'ip-yard2'), '(wrong)', 'and a wrong work email and PIN on it');
select is(pg_temp.sign('pc@example.com', 'x', 'ip-yard2'), '(too_many,,)', 'share one budget: the next password try is refused');
select is(pg_temp.email_pin('pc@example.com', 'ip-yard2'), '(too_many)', 'and so is the next PIN try');
-- 30 an hour from anywhere, kept per trust group: each group closes only itself.
insert into private.pin_tries (ip_hash, account_key, trusted) select 'ip-pdy' || i, 'eh:pd@example.com', true from generate_series(1, 29) i;
select is(pg_temp.sign('pd@example.com', 'x', 'ip-pd0'), '(wrong,,)', '29 wrong tries from trusted addresses don''t count against an outside caller');
insert into private.pin_tries (ip_hash, account_key, trusted) select 'ip-pd' || i, 'eh:pd@example.com', false from generate_series(1, 28) i;
select is(pg_temp.sign('pd@example.com', 'x', 'ip-pd29'), '(wrong,,)', 'the 30th untrusted wrong try in an hour is still answered');
select is(pg_temp.sign('pd@example.com', 'x', 'ip-pd30'), '(too_many,,)', 'then the email is closed for outside callers, from anywhere');
select is(pg_temp.sign('pd@example.com', 'x', 'ip-pd31', true), '(too_many,,)', 'the unknown-address bucket included');
select pg_temp.trust('ip-yard3');
select is(pg_temp.sign('pd@example.com', 'x', 'ip-yard3'), '(wrong,,)', 'but the yard still gets an answer: the flood can''t lock the person out');
select is(pg_temp.sign('pd@example.com', 'x', 'ip-yard3'), '(too_many,,)', 'and the yard''s own 30 close it only for the yard');
-- A9: the same split on the existing work email and PIN path (public.pin_sign_in).
insert into private.pin_tries (ip_hash, account_key, trusted) select 'ip-pe' || i, 'eh:pe@example.com', false from generate_series(1, 30) i;
select is(pg_temp.email_pin('pe@example.com', 'ip-pe31'), '(too_many)', 'a flood from outside closes a work email and PIN for outside callers');
select pg_temp.trust('ip-yard4');
select is(pg_temp.email_pin('pe@example.com', 'ip-yard4'), '(wrong)', 'but a work email and PIN try from the yard still gets an answer (A9)');
-- B2: the wrong try that closes an email's hourly budget says so (alarm), once; others don't.
insert into private.pin_tries (ip_hash, account_key, trusted) select 'ip-pg' || i, 'eh:pg@example.com', false from generate_series(1, 28) i;
select is(pg_temp.sign_alarm('pg@example.com', 'x', 'ip-pg29'), false, 'the 29th wrong try in an hour raises no alarm');
select is(pg_temp.sign_alarm('pg@example.com', 'x', 'ip-pg30'), true, 'the 30th, which closes the email, does (B2)');
select is(pg_temp.sign_alarm('pg@example.com', 'x', 'ip-pg31'), false, 'the next is refused (too_many) with no second alarm');
-- A8: 100 wrong tries a day on one work email per trust group. Tries on a work email are now kept a day.
insert into private.pin_tries (ip_hash, account_key, trusted, at)
select 'ip-pf' || i, 'eh:pf@example.com', false, now() - interval '2 hours' from generate_series(1, 98) i;
select is(pg_temp.sign_alarm('pf@example.com', 'x', 'ip-pf99'), false, '98 untrusted wrong tries earlier today: the 99th is answered');
select is((select count(*)::int from private.pin_tries where account_key = 'eh:pf@example.com'), 99,
  'tries on a work email from two hours ago are kept (they used to go after an hour)');
select is(pg_temp.sign_alarm('pf@example.com', 'x', 'ip-pf100'), true, 'the 100th closes it for the day, with an alarm');
select is(pg_temp.sign('pf@example.com', 'x', 'ip-pf101'), '(too_many,,)', 'then the work email is closed to outside callers (A8)');
select is(pg_temp.email_pin('pf@example.com', 'ip-pf102'), '(too_many)', 'for work email and PIN too');
select pg_temp.trust('ip-yard5');
select is(pg_temp.sign('pf@example.com', 'x', 'ip-yard5'), '(wrong,,)', 'the yard still gets an answer');
-- And 50 a day on one login's own tries (Change password, Set PIN, Remove my PIN, Change PIN).
insert into private.pin_tries (ip_hash, account_key, at)
select 'ip-sd' || i, 'staff:' || pg_temp.id(15), now() - interval '2 hours' from generate_series(1, 50) i;
select is(pg_temp.change(15, null, 'own-gwen', 'x', 'ip-sd51'), 'too_many', '50 wrong tries on one login in a day close it for the day (A8)');
delete from private.pin_tries where account_key = 'staff:' || pg_temp.id(15);
select is(pg_temp.change(15, null, 'bad', 'x', 'ip-sd52'), 'wrong', 'with 49 or fewer it answers');
delete from private.pin_tries where account_key = 'staff:' || pg_temp.id(15);

-- 4. The first-time step ------------------------------------------------------------------------------------------------
select is(pg_temp.first('nell@example.com', 'bad', 'new-nell', 'pin-new-nell', 'ip-f1'), '(wrong,,)', 'a wrong first-time password is wrong');
select is((select wrong_tries from private.staff_passwords where staff_id = pg_temp.id(9)), 1, 'and counts on it');
select is(pg_temp.first('nell@example.com', 'tmp-nell', 'tmp-nell', null, 'ip-f1'),
  'P0001: Choose a new password, not your first-time password.', 'the new password can''t be the first-time one');
select is(pg_temp.first('ivy@example.com', 'tmp-ivy', 'new-ivy', 'pin-pw04', 'ip-f2'), '(taken,,)', 'a PIN someone has is taken');
select is((select row(temporary, taken_tries)::text from private.staff_passwords where staff_id = pg_temp.id(13)), '(t,1)',
  'her first-time password still works, with one taken try');
select is(pg_temp.first('ivy@example.com', 'tmp-ivy', 'new-ivy', 'pin-pw01', 'ip-f3'), '(taken,,)', 'a second taken PIN');
select is(pg_temp.first('ivy@example.com', 'tmp-ivy', 'new-ivy', 'pin-pw10', 'ip-f4'), '(used_up,,)', 'the third uses her first-time password up');
select is((select count(*)::int from private.staff_passwords where staff_id = pg_temp.id(13)), 0, 'it is deleted (so nobody can keep probing for PINs)');
select is(pg_temp.first('ivy@example.com', 'tmp-ivy', 'new-ivy', null, 'ip-f5'), '(wrong,,)', 'and no longer works');
select is((select count(*)::int from private.pin_tries where ip_hash in ('ip-f2', 'ip-f3', 'ip-f4')), 3, 'each taken PIN counted as a try');
-- The right first-time password, a new password and a PIN.
select is(pg_temp.first('nell@example.com', 'tmp-nell', 'new-nell', 'pin-new-nell', 'ip-f6'), format('(ok,pw09@example.com,%s)', pg_temp.id(9)),
  'Nell chooses her password and a PIN: the reply has her Auth email and id');
select is((select row(p.temporary, p.wrong_tries, p.taken_tries, p.hash like '$2a$10$%')::text from private.staff_passwords p where p.staff_id = pg_temp.id(9)),
  '(f,0,0,t)', 'her password is now her own, its counts cleared');
select is(pg_temp.pw_is(9, 'new-nell'), true, 'and is the new one');
select is((select encrypted_password from auth.users where id = pg_temp.id(9)), '', 'the PIN is not set here: the Edge Function sets it afterwards');
select is((select string_agg(row(l.staff_id = pg_temp.id(9), l.action)::text, ',' order by l.id) from public.task_log l where l.target_staff_id = pg_temp.id(9)),
  '(t,temp_password),(t,password_set)', 'logged as her own password_set');
select is((select count(*)::int from private.pin_ok where ip_hash = 'ip-f6' and staff_id = pg_temp.id(9)), 1, 'and the sign-in from that address is recorded');
select is(pg_temp.sign('nell@example.com', 'new-nell', 'ip-f7'), format('(ok,pw09@example.com,%s)', pg_temp.id(9)), 'her new password signs her in');
select is(pg_temp.sign('nell@example.com', 'tmp-nell', 'ip-f7'), '(wrong,,)', 'the first-time one no longer does');
select is(pg_temp.first('nell@example.com', 'tmp-nell', 'other', null, 'ip-f7'), '(wrong,,)', 'nor can it be used again');
select is(pg_temp.first('nell@example.com', 'new-nell', 'other', null, 'ip-f8'), '(wrong,,)', 'and her own password is no first-time one');
select is(pg_temp.first('nora@example.com', 'tmp-nora', 'new-nora', null, 'ip-f9'), format('(ok,pw08@example.com,%s)', pg_temp.id(8)),
  'the PIN is optional: Nora skips it');
select is(pg_temp.first('una@example.com', 'tmp-una', 'new-una', null, 'ip-f10'), '(wrong,,)', 'an expired first-time password is wrong here too');
select is((select string_agg(pg_temp.sign('nobody4@example.com', 'x', 'ip-f11'), '') from generate_series(1, 5)), repeat('(wrong,,)', 5), 'five wrong from one address');
select is(pg_temp.first('sid@example.com', 'tmp-sid', 'new-sid', null, 'ip-f11'), '(too_many,,)', 'then the first-time step is refused there too');
select is((select temporary from private.staff_passwords where staff_id = pg_temp.id(5)), true, 'and Sid''s first-time password is unchanged');
select is(pg_temp.first(null, 'tmp-sid', 'new-sid', null, 'ip-f12'),
  '22023: password_first_use needs the email, its hash, both secrets and the address hash.', 'a missing argument is a bug');

-- 5. Change password (Profile) ------------------------------------------------------------------------------------------
insert into auth.sessions (id, user_id, created_at) values
  ('5e550000-2700-4000-8000-000000000011', pg_temp.id(1), now()), ('5e550000-2700-4000-8000-000000000012', pg_temp.id(1), now()),
  ('5e550000-2700-4000-8000-000000000021', pg_temp.id(2), now());
insert into auth.one_time_tokens (id, user_id, token_type, token_hash, relates_to)
values ('07700000-2700-4000-8000-000000000001', pg_temp.id(1), 'recovery_token', 'pw-otp-gina', 'pw01@example.com');
select is(pg_temp.change(1, '5e550000-2700-4000-8000-000000000011', 'bad', 'own-gina-2', 'ip-c1'), 'wrong', 'a wrong current password is wrong');
select is((select account_key from private.pin_tries where ip_hash = 'ip-c1'), 'staff:' || pg_temp.id(1), 'counted against her login');
select is(pg_temp.change(1, '5e550000-2700-4000-8000-000000000011', 'own-gina', 'own-gina-2', 'ip-c2'), 'ok', 'the right one changes it');
select is(pg_temp.pw_is(1, 'own-gina-2'), true, 'to the new one');
select is((select string_agg(id::text, ',') from auth.sessions where user_id = pg_temp.id(1)), '5e550000-2700-4000-8000-000000000011',
  'her other sessions are ended, this one stays');
select is((select count(*)::int from auth.one_time_tokens where user_id = pg_temp.id(1)), 0, 'and an unused one-time sign-in link goes');
select is((select count(*)::int from auth.sessions where user_id = pg_temp.id(2)), 1, 'someone else''s session stays');
select is((select count(*)::int from public.task_log where staff_id = pg_temp.id(1) and target_staff_id = pg_temp.id(1) and action = 'password_set'), 1,
  'logged as her password_set');
select is(pg_temp.sign('gina@example.com', 'own-gina-2', 'ip-c3'), format('(ok,pw01@example.com,%s)', pg_temp.id(1)), 'the new password signs in');
select is(pg_temp.sign('gina@example.com', 'own-gina', 'ip-c3'), '(wrong,,)', 'the old one doesn''t');
select is((select string_agg(pg_temp.change(1, null, 'bad', 'x', 'ip-c' || i), ',') from generate_series(4, 7) i), 'wrong,wrong,wrong,wrong', 'four more wrong');
select is(pg_temp.change(1, null, 'own-gina-2', 'x', 'ip-c8'), 'too_many', 'five in 15 minutes on her login (from anywhere) closes it');
select is(pg_temp.change(6, null, 'own-ted', 'x', 'ip-c9'), '42501: This login is turned off. Ask Tracy or RJ.', 'a turned-off login is refused');
select is(pg_temp.change(4, null, 'tmp-rosie-2', 'own-rosie', 'ip-c10'), 'ok', 'a live first-time password works as the current one');
select is((select temporary from private.staff_passwords where staff_id = pg_temp.id(4)), false, 'and the new password is her own');
select is(pg_temp.change(7, null, 'own-kp', 'x', 'ip-c11'), 'wrong', 'the admin has no password to change');
select is(pg_temp.change(12, null, 'tmp-una', 'x', 'ip-c12'), 'wrong', 'nor does an expired first-time password count');
select is(pg_temp.change(5, null, 'bad', 'x', 'ip-c14'), 'wrong', 'a wrong current password against Sid''s live first-time one');
select is((select wrong_tries from private.staff_passwords where staff_id = pg_temp.id(5)), 1, 'is a wrong try on it too (L2)');
select is(pg_temp.change(2, null, null, 'x', 'ip-c13'), '22023: password_change needs the login, both secrets and the address hash.', 'a missing argument is a bug');

-- 6. Set or change a PIN with the password (Profile) --------------------------------------------------------------------
select is(pg_temp.pin_check(8, 'new-nora', 'pin-free', 'ip-p1'), 'ok', 'the right password and a free PIN');
select is((select encrypted_password from auth.users where id = pg_temp.id(8)), '', 'changes nothing here: the Edge Function sets the PIN');
select is(pg_temp.pin_check(8, 'new-nora', 'pin-pw04', 'ip-p2'), 'taken', 'someone else''s PIN is taken');
select is(pg_temp.pin_check(8, 'bad', 'pin-free', 'ip-p3'), 'wrong', 'a wrong password is wrong');
select is((select count(*)::int from private.pin_tries where account_key = 'staff:' || pg_temp.id(8)), 2, 'both counted against her login');
select is(pg_temp.pin_check(8, 'bad', 'pin-pw04', 'ip-p3b'), 'wrong', 'with a wrong password a taken PIN is just wrong (no PIN probing)');
select is(pg_temp.pin_check(4, 'own-rosie', 'pin-pw04', 'ip-p4'), 'ok', 'your own PIN isn''t taken by you');
select is(pg_temp.pin_check(7, 'own-kp', 'pin-free', 'ip-p5'), 'wrong', 'the admin keeps the old-PIN form');
select is(pg_temp.pin_check(1, 'own-gina-2', 'pin-free', 'ip-p6'), 'too_many', 'and it shares the login''s limit with Change password');
select is(pg_temp.pin_check(6, 'own-ted', 'pin-free', 'ip-p7'), '42501: This login is turned off. Ask Tracy or RJ.', 'a turned-off login is refused');

-- 6b. Remove my PIN (Profile, review fix B3) --------------------------------------------------------------------------
-- Nell has her own password and a work email; she gets a PIN here, two sessions and a one-time link.
update auth.users set encrypted_password = pg_temp.bf('pin-pw09'), raw_app_meta_data = '{"provider":"email","pin_hmac":true}'
where id = pg_temp.id(9);
insert into auth.sessions (id, user_id, created_at) values
  ('5e550000-2700-4000-8000-000000000091', pg_temp.id(9), now()), ('5e550000-2700-4000-8000-000000000092', pg_temp.id(9), now());
insert into auth.one_time_tokens (id, user_id, token_type, token_hash, relates_to)
values ('07700000-2700-4000-8000-000000000009', pg_temp.id(9), 'recovery_token', 'pw-otp-nell', 'pw09@example.com');
select is(pg_temp.remove_pin(9, '5e550000-2700-4000-8000-000000000091', 'bad', 'ip-rp1'), 'wrong', 'a wrong password is wrong');
select is((select account_key from private.pin_tries where ip_hash = 'ip-rp1'), 'staff:' || pg_temp.id(9), 'counted against her login');
update public.staff_emails set work_email = null where staff_id = pg_temp.id(9);
select is(pg_temp.remove_pin(9, null, 'new-nell', 'ip-rp2'), 'P0001: You need a work email before you can remove your PIN. Ask Tracy or RJ.',
  'not without a work email: the PIN would be her only way in');
update public.staff_emails set work_email = 'nell@example.com' where staff_id = pg_temp.id(9);
select is(pg_temp.remove_pin(9, '5e550000-2700-4000-8000-000000000091', 'new-nell', 'ip-rp3'), 'ok', 'her own password removes her PIN');
select is((select row(encrypted_password, raw_app_meta_data ? 'pin_hmac', raw_app_meta_data ->> 'provider')::text from auth.users where id = pg_temp.id(9)),
  '("",f,email)', 'her PIN and its mark are cleared');
select is((select string_agg(id::text, ',') from auth.sessions where user_id = pg_temp.id(9)), '5e550000-2700-4000-8000-000000000091',
  'her other sessions end, this one stays');
select is((select count(*)::int from auth.one_time_tokens where user_id = pg_temp.id(9)), 0, 'and an unused one-time sign-in link goes');
select is(pg_temp.pw_is(9, 'new-nell'), true, 'her password stays');
select is((select string_agg(row(l.staff_id = pg_temp.id(9), l.action, l.note)::text, ',') from public.task_log l
           where l.target_staff_id = pg_temp.id(9) and l.action = 'pin_reset'), '(t,pin_reset,"PIN removed")', 'logged as her own PIN reset, noted PIN removed');
select is(pg_temp.remove_pin(9, null, 'new-nell', 'ip-rp4'), 'P0001: You have no PIN to remove.', 'a second time there is nothing to remove');
select is(pg_temp.remove_pin(3, null, 'x', 'ip-rp5'), 'P0001: You need a password of your own before you can remove your PIN.',
  'not for Max, with a PIN and no password');
select is(pg_temp.remove_pin(7, null, 'own-kp', 'ip-rp6'), '42501: This login is managed by KP Enterprise.', 'never the admin');
select is(pg_temp.remove_pin(9, null, null, 'ip-rp7'), '22023: remove_my_pin needs the login, the secret and the address hash.', 'a missing argument is a bug');
select is((select count(*)::int from auth.users where id in (pg_temp.id(3), pg_temp.id(7)) and private.has_pin(encrypted_password, raw_app_meta_data)), 2,
  'the refusals left their PINs');

-- 7. Reset PIN on the Staff page: clears the PIN only -------------------------------------------------------------------
insert into auth.sessions (id, user_id, created_at) values ('5e550000-2700-4000-8000-000000000041', pg_temp.id(4), now());
insert into private.sign_in_codes (staff_id, code_hash, email_hash, ip_hash, expires_at)
values (pg_temp.id(4), 'code', 'eh', 'ip', now() + interval '10 minutes');
insert into private.pin_reset_tokens (token_hash, staff_id, email_hash, expires_at)
values ('pw-old-link', pg_temp.id(4), 'eh', now() + interval '30 minutes');
select is(pg_temp.clear(2, 4), 'ok', 'a manager resets a groomer''s PIN');
select is((select row(encrypted_password, raw_app_meta_data ? 'pin_hmac', raw_app_meta_data ->> 'provider')::text from auth.users where id = pg_temp.id(4)),
  '("",f,email)', 'her PIN and its mark are cleared, the rest of app_metadata stays');
select is((select count(*)::int from auth.sessions where user_id = pg_temp.id(4)) + (select count(*)::int from private.sign_in_codes where staff_id = pg_temp.id(4))
       + (select count(*)::int from private.pin_reset_tokens where staff_id = pg_temp.id(4)), 0,
  'her sessions, sign-in code and reset link are gone');
select is(pg_temp.pw_is(4, 'own-rosie'), true, 'her password is untouched, so she signs in with it and sets a new PIN');
select is((select string_agg(action::text, ',') from public.task_log where staff_id = pg_temp.id(2) and target_staff_id = pg_temp.id(4)), 'pin_reset',
  'logged as the manager''s PIN reset');
select is(pg_temp.clear(2, 4), 'P0001: They have no PIN to reset.', 'a second reset is refused');
select is(pg_temp.clear(2, 2), 'P0001: Use Change PIN on your Profile.', 'nobody resets their own PIN');
select is(pg_temp.clear(1, 1), 'P0001: Use Change PIN on your Profile.', 'not the general manager either');
select is(pg_temp.clear(2, 7), '42501: This login is managed by KP Enterprise.', 'nobody resets the admin');
select is(pg_temp.clear(1, 7), '42501: This login is managed by KP Enterprise.', 'not the general manager either');
select is(pg_temp.clear(2, 3), 'P0001: Only a general manager can reset a manager''s PIN.', 'a manager can''t reset another manager');
select is(pg_temp.clear(2, 1), 'P0001: Only a general manager can reset a manager''s PIN.', 'nor the general manager');
select is(pg_temp.clear(2, 10), '42501: This login is managed by KP Enterprise.', 'only the admin resets a feedback reader');
select is(pg_temp.clear(2, 6), 'P0001: Only an active login can have its PIN reset.', 'not a turned-off login');
select is(pg_temp.clear(2, 99), 'P0001: Only an active login can have its PIN reset.', 'nor nobody');
select is(pg_temp.clear(4, 8), '42501: You are not allowed to do that.', 'a groomer can''t reset PINs');
select is(pg_temp.clear(5, 8), '42501: You are not allowed to do that.', 'nor can sales');
select is(pg_temp.try_claims('{"role":"authenticated"}', format('select public.clear_pin(%L::uuid)', pg_temp.id(8))),
  '42501: You are not signed in as a staff member.', 'nor a signed-out caller');
select is(pg_temp.try_claims(jsonb_build_object('sub', pg_temp.id(1), 'role', 'authenticated', 'session_id', 'cccccccc-2700-4000-8000-0000000000ee'),
    format('select public.clear_pin(%L::uuid)', pg_temp.id(3))),
  '42501: You are not signed in as a staff member.', 'nor the general manager on an ended session');
-- M2: never for someone without a password of their own, or they'd have no way in.
select is(pg_temp.clear(1, 3), 'P0001: Max has no password yet. Make a temporary password first.', 'not for Max: a PIN but no password');
select is(pg_temp.clear(7, 10), 'P0001: Rhea has no password yet. Make a temporary password first.', 'nor Rhea, even by the admin');
select is(pg_temp.issue(2, 'mia@example.com', 'tmp-mia'), 'ok', 'Mia gets a first-time password');
select is(pg_temp.clear(1, 2), 'P0001: Mia has no password yet. Make a temporary password first.', 'a first-time password doesn''t count');
select is(pg_temp.clear(2, 15), 'P0001: Only a general manager can reset a manager''s PIN.', 'a manager can''t reset a general manager');
select is(pg_temp.clear(2, 5), 'P0001: They have no PIN to reset.', 'a manager may reset sales (Sid simply has no PIN)');
select is((select count(*)::int from auth.users where id in (pg_temp.id(1), pg_temp.id(2), pg_temp.id(3), pg_temp.id(7), pg_temp.id(10), pg_temp.id(15))
           and private.has_pin(encrypted_password, raw_app_meta_data)), 6, 'the refused resets left every PIN');
select is(pg_temp.clear(1, 15), 'ok', 'a general manager resets another general manager''s PIN (private.outranks)');
update auth.users set encrypted_password = pg_temp.bf('pin-pw15'), raw_app_meta_data = '{"provider":"email","pin_hmac":true}'
where id = pg_temp.id(15);
-- With passwords of their own, the resets go through.
insert into private.staff_passwords (staff_id, hash, temporary)
select pg_temp.id(n), pg_temp.bf('own-' || n), false from (values (3), (10)) v (n);
select is(pg_temp.change(2, null, 'tmp-mia', 'own-mia', 'ip-c20'), 'ok', 'Mia sets her own with Change password');
select is(pg_temp.clear(1, 2), 'ok', 'the general manager resets a manager''s PIN');
select is(pg_temp.clear(7, 3), 'P0001: Max has no work email yet. Add their work email first.',
  'not for Max yet: a password but no work email to sign in with (A3)');
select is(pg_temp.clear(7, 10), 'P0001: Rhea has no work email yet. Add their work email first.', 'nor Rhea');
insert into public.staff_emails (staff_id, work_email) values (pg_temp.id(3), 'max@example.com'), (pg_temp.id(10), 'rhea@example.com');
select is(pg_temp.clear(7, 3), 'ok', 'the admin resets a manager''s PIN');
select is(pg_temp.clear(7, 15), 'ok', 'and a general manager''s');
select is(pg_temp.clear(7, 10), 'ok', 'the admin resets a feedback reader''s PIN');
select is((select count(*)::int from auth.users where id in (pg_temp.id(2), pg_temp.id(3), pg_temp.id(10), pg_temp.id(15)) and encrypted_password = ''), 4,
  'all four cleared');
delete from public.staff_emails where staff_id in (pg_temp.id(3), pg_temp.id(10));

-- 7b. Make temporary password on the Staff page (decision 13) -----------------------------------------------------------
insert into auth.sessions (id, user_id, created_at) values ('5e550000-2700-4000-8000-000000000161', pg_temp.id(16), now());
insert into private.pin_tries (ip_hash, account_key) values ('ip-m1', pg_temp.hx('kai')), ('ip-m1', pg_temp.hx('other'));
select is(pg_temp.make(2, 16, pg_temp.sec('tmp-kai'), pg_temp.hx('kai')), 'ok', 'a manager makes one for Kai, a new groomer');
select is((select row(p.temporary, p.wrong_tries, p.hash like '$2a$10$%')::text from private.staff_passwords p where p.staff_id = pg_temp.id(16)),
  '(t,0,t)', 'stored as a first-time password (bcrypt, cost 10)');
select is(pg_temp.pw_is(16, pg_temp.sec('tmp-kai')), true, 'of the secret sent');
select is(pg_temp.sign('kai@example.com', pg_temp.sec('tmp-kai'), 'ip-m2'), '(first_time,,)', 'it opens the first-time step');
select is((select string_agg(row(l.staff_id = pg_temp.id(2), l.action)::text, ',') from public.task_log l where l.target_staff_id = pg_temp.id(16)),
  '(t,temp_password)', 'logged as the manager''s temp_password');
select is((select count(*)::int from auth.sessions where user_id = pg_temp.id(16)), 1, 'a first one leaves his sessions');
select is((select string_agg(account_key, ',') from private.pin_tries where ip_hash = 'ip-m1'), pg_temp.hx('other'),
  'the wrong tries on his email are cleared, no others (L7)');
-- A7: a second tap doesn't replace a live one; it says until when it lasts, and the Staff page asks before replacing it.
select is(pg_temp.make(2, 16, pg_temp.sec('tmp-kai-2'), pg_temp.hx('kai')),
  format('P0001: Kai already has a temporary password. It lasts until %s.', pg_temp.until(now() + interval '48 hours')),
  'a live temporary password is not replaced by Make temporary password (A7)');
select is(pg_temp.make_hint(2, 16, pg_temp.sec('tmp-kai-2'), pg_temp.hx('kai')), 'temp_password_live', 'the refusal carries the hint the Staff page reads');
select is(pg_temp.pw_is(16, pg_temp.sec('tmp-kai')), true, 'Kai keeps the first');
select is((select count(*)::int from auth.sessions where user_id = pg_temp.id(16)), 1, 'and his sessions');
select is(pg_temp.make(2, 16, pg_temp.sec('tmp-kai-2'), pg_temp.hx('kai'), 'replace'), 'ok', 'Make a new temporary password replaces it when asked');
select is(pg_temp.pw_is(16, pg_temp.sec('tmp-kai-2')), true, 'with the new one');
select is((select count(*)::int from auth.sessions where user_id = pg_temp.id(16)), 0, 'and ends his sessions');
select is(pg_temp.val_claims(jsonb_build_object('sub', pg_temp.id(2), 'role', 'authenticated'),
    format('select public.make_temp_password(%L::uuid, %L, %L, ''replace'')::text', pg_temp.id(16), pg_temp.sec('tmp-kai-3'), pg_temp.hx('kai'))),
  (now() + interval '48 hours')::text, 'the reply is when it runs out');
select is(pg_temp.make(2, 2, pg_temp.sec('t'), pg_temp.hx('m')), 'P0001: Use Change password on your Profile.', 'never for yourself');
select is(pg_temp.make(2, 7, pg_temp.sec('t'), pg_temp.hx('k')), '42501: This login is managed by KP Enterprise.', 'never for the admin');
select is(pg_temp.make(1, 7, pg_temp.sec('t'), pg_temp.hx('k')), '42501: This login is managed by KP Enterprise.', 'not even by the general manager');
select is(pg_temp.make(2, 3, pg_temp.sec('t'), pg_temp.hx('x')), 'P0001: Only a general manager can give a manager a temporary password.',
  'a manager can''t for another manager');
select is(pg_temp.make(2, 10, pg_temp.sec('t'), pg_temp.hx('r')), '42501: This login is managed by KP Enterprise.', 'only the admin for a feedback reader');
select is(pg_temp.make(7, 10, pg_temp.sec('t'), pg_temp.hx('r')), 'P0001: Rhea has no work email yet. Add their work email first.',
  'the admin gets past that, but she needs a work email first');
select is(pg_temp.make(1, 3, pg_temp.sec('t'), pg_temp.hx('x')), 'P0001: Max has no work email yet. Add their work email first.', 'so does Max');
select is(pg_temp.make(2, 8, pg_temp.sec('t'), pg_temp.hx('n')), 'P0001: Nora has set their own password.', 'never for someone with their own');
select is(pg_temp.make(2, 6, pg_temp.sec('t'), pg_temp.hx('t')), 'P0001: Only an active login can get a temporary password.', 'nor a turned-off login');
select is(pg_temp.make(2, 99, pg_temp.sec('t'), pg_temp.hx('t')), 'P0001: Only an active login can get a temporary password.', 'nor nobody');
select is(pg_temp.make(4, 16, pg_temp.sec('t'), pg_temp.hx('kai')), '42501: You are not allowed to do that.', 'a groomer can''t');
select is(pg_temp.make(5, 16, pg_temp.sec('t'), pg_temp.hx('kai')), '42501: You are not allowed to do that.', 'nor sales');
select is(pg_temp.try_claims('{"role":"authenticated"}',
    format('select public.make_temp_password(%L::uuid, %L, %L, ''new'')', pg_temp.id(16), pg_temp.sec('t'), pg_temp.hx('kai'))),
  '42501: You are not signed in as a staff member.', 'nor a signed-out caller');
select is(pg_temp.try_claims(jsonb_build_object('sub', pg_temp.id(1), 'role', 'authenticated', 'session_id', 'cccccccc-2700-4000-8000-0000000000ee'),
    format('select public.make_temp_password(%L::uuid, %L, %L, ''new'')', pg_temp.id(16), pg_temp.sec('t'), pg_temp.hx('kai'))),
  '42501: You are not signed in as a staff member.', 'nor the general manager on an ended session');
select is(pg_temp.make(2, 16, 'too-short', pg_temp.hx('kai')),
  '22023: make_temp_password needs the 43-character secret, the 64-hex email hash and new, replace or reset.', 'the secret must have the peppered value''s shape');
select is(pg_temp.make(2, 16, pg_temp.sec('t'), 'staff:' || pg_temp.id(16)),
  '22023: make_temp_password needs the 43-character secret, the 64-hex email hash and new, replace or reset.', 'and the hash an email hash''s (never a login''s tries)');
select is(pg_temp.make(2, 16, pg_temp.sec('t'), pg_temp.hx('kai'), 'again'),
  '22023: make_temp_password needs the 43-character secret, the 64-hex email hash and new, replace or reset.', 'and the kind one of the three');
select is(pg_temp.pw_is(16, pg_temp.sec('tmp-kai-3')), true, 'the refusals changed nothing');
-- A9: an expired one is replaced by plain Make temporary password, without asking.
update private.staff_passwords set set_at = now() - interval '49 hours' where staff_id = pg_temp.id(16);
select is(pg_temp.make(2, 16, pg_temp.sec('tmp-kai-4'), pg_temp.hx('kai')), 'ok', 'an expired temporary password is replaced without asking (A9)');
select is(pg_temp.pw_is(16, pg_temp.sec('tmp-kai-4')), true, 'with the new one');

-- 7c. Turning a login off deletes a first-time password, not their own (L1) ---------------------------------------------
select is(pg_temp.make(1, 11, pg_temp.sec('tmp-jo-3'), pg_temp.hx('jo')), 'ok', 'Jo gets a first-time password');
select is(pg_temp.active(1, 11, false), 'ok', 'Jo is turned off');
select is((select count(*)::int from private.staff_passwords where staff_id = pg_temp.id(11)), 0, 'his first-time password is gone');
select is(pg_temp.active(1, 11, true), 'ok', 'and he is turned back on');
select is(pg_temp.sign('jo@example.com', pg_temp.sec('tmp-jo-3'), 'ip-l1'), '(wrong,,)', 'the old first-time password doesn''t come back');
select is(pg_temp.active(1, 9, false) || pg_temp.active(1, 9, true), 'okok', 'Nell is turned off and on');
select is(pg_temp.pw_is(9, 'new-nell'), true, 'her own password stays');

-- 8. Which ways in Profile shows ----------------------------------------------------------------------------------------
select is(pg_temp.ways(1), '(t,t)', 'Gina has a password and a PIN');
select is(pg_temp.ways(4), '(t,f)', 'Rosie has a password and, after the reset, no PIN');
select is(pg_temp.ways(5), '(t,f)', 'a live first-time password counts as a password');
select is(pg_temp.ways(12), '(f,f)', 'an expired one doesn''t');
select is(pg_temp.ways(3), '(t,f)', 'Max has a password and, after his reset, no PIN');
select is(pg_temp.ways(13), '(f,f)', 'Ivy has neither');
select is(pg_temp.try_claims('{"role":"authenticated"}', 'select * from public.my_sign_in_ways()'),
  '42501: You are not signed in as a staff member.', 'signed out, there is nothing to ask');
select is(pg_temp.try_claims(jsonb_build_object('sub', pg_temp.id(1), 'role', 'authenticated', 'session_id', 'cccccccc-2700-4000-8000-0000000000ee'),
    'select * from public.my_sign_in_ways()'),
  '42501: You are not signed in as a staff member.', 'nor on an ended session');

-- 9. Not set up: no password of their own yet -----------------------------------------------------------------------------
create function pg_temp.not_set_up(n int) returns text language sql as $$
  select pg_temp.val_claims(jsonb_build_object('sub', pg_temp.id(n), 'role', 'authenticated'),
    $q$select coalesce(string_agg(s.name, ',' order by s.name), '') from public.staff_not_set_up() n
       join public.staff s on s.id = n where s.login like 'pw%'$q$);
$$;
select is(pg_temp.not_set_up(2), 'Ivy,Jo,Kai,Sid,Una',
  'a manager sees everyone without a password of their own (a first-time one doesn''t count), never the admin');
select is(pg_temp.not_set_up(7), 'Ivy,Jo,Kai,Sid,Una', 'so does the admin');
select is(pg_temp.not_set_up(4), '', 'empty for a groomer');
select is(pg_temp.val_claims(jsonb_build_object('sub', pg_temp.id(1), 'role', 'authenticated', 'session_id', 'cccccccc-2700-4000-8000-0000000000ee'),
    'select count(*)::text from public.staff_not_set_up()'), '0', 'and empty on an ended session');

-- 9b. Reset password on the Staff page (a forgotten password; Claude's design call, for Karlos to confirm) -------------
-- Rosie has her own password. She gets her PIN back, a session and a wrong try on her email, to see what a reset touches.
update auth.users set encrypted_password = pg_temp.bf('pin-pw04'), raw_app_meta_data = '{"provider":"email","pin_hmac":true}'
where id = pg_temp.id(4);
insert into auth.sessions (id, user_id, created_at) values ('5e550000-2700-4000-8000-000000000042', pg_temp.id(4), now());
insert into private.pin_tries (ip_hash, account_key) values ('ip-r1', pg_temp.hx('rosie')), ('ip-r1', pg_temp.hx('other'));
insert into private.sign_in_codes (staff_id, code_hash, email_hash, ip_hash, expires_at)
values (pg_temp.id(4), 'code-r', 'eh', 'ip', now() + interval '10 minutes');
insert into private.pin_reset_tokens (token_hash, staff_id, email_hash, expires_at)
values ('pw-old-link-r', pg_temp.id(4), 'eh', now() + interval '30 minutes');
select is(pg_temp.make(2, 4, pg_temp.sec('tmp-rosie'), pg_temp.hx('rosie')), 'P0001: Rosie has set their own password.',
  'Make temporary password never replaces her own: a mis-tap changes nothing');
select is(pg_temp.make(2, 4, pg_temp.sec('tmp-rosie'), pg_temp.hx('rosie'), 'replace'), 'P0001: Rosie has set their own password.',
  'nor does Make a new temporary password');
select is(pg_temp.pw_is(4, 'own-rosie'), true, 'her own password is still there');
select is(pg_temp.make(2, 4, pg_temp.sec('tmp-rosie'), pg_temp.hx('rosie'), 'reset'), 'ok', 'a manager resets her password when asked to');
select is((select row(p.temporary, p.wrong_tries)::text from private.staff_passwords p where p.staff_id = pg_temp.id(4)), '(t,0)',
  'she now has a first-time password');
select is(pg_temp.pw_is(4, pg_temp.sec('tmp-rosie')), true, 'of the secret sent');
select is((select count(*)::int from auth.sessions where user_id = pg_temp.id(4)), 0, 'she is signed out everywhere');
select is((select string_agg(account_key, ',') from private.pin_tries where ip_hash = 'ip-r1'), pg_temp.hx('other'),
  'the wrong tries on her email are cleared, no others');
select is((select row(encrypted_password, raw_app_meta_data ? 'pin_hmac', raw_app_meta_data ->> 'provider')::text from auth.users where id = pg_temp.id(4)),
  '("",f,email)', 'her PIN goes too, as Reset PIN clears it (A5): she chooses a new one at the first-time step or in Profile');
select is((select count(*)::int from private.sign_in_codes where staff_id = pg_temp.id(4)) + (select count(*)::int from private.pin_reset_tokens where staff_id = pg_temp.id(4)), 0,
  'and her sign-in code and reset link go, as Reset PIN''s do');
select is((select string_agg(row(l.action, l.note)::text, ',') from public.task_log l
           where l.staff_id = pg_temp.id(2) and l.target_staff_id = pg_temp.id(4) and l.action = 'temp_password'),
  '(temp_password,"Password reset")', 'logged as the manager''s temp_password, marked as a password reset');
select is((select count(*)::int from public.task_log l where l.staff_id = pg_temp.id(2) and l.target_staff_id = pg_temp.id(4) and l.action = 'pin_reset'), 2,
  'and as a PIN reset (her second from Mia)');
select is(pg_temp.sign('rosie@example.com', 'own-rosie', 'ip-r2'), '(wrong,,)', 'her old password no longer works');
select is(pg_temp.sign('rosie@example.com', pg_temp.sec('tmp-rosie'), 'ip-r3'), '(first_time,,)', 'the new one opens the first-time step');
select is(pg_temp.not_set_up(2), 'Ivy,Jo,Kai,Rosie,Sid,Una', 'and she shows as Not set up');
select is(pg_temp.make(2, 4, pg_temp.sec('tmp-rosie-2'), pg_temp.hx('rosie'), 'reset'),
  'P0001: Rosie has no password of their own to reset. Use Make temporary password.', 'a reset needs a password of their own');
select is(pg_temp.make(2, 16, pg_temp.sec('t'), pg_temp.hx('kai'), 'reset'),
  'P0001: Kai has no password of their own to reset. Use Make temporary password.', 'so Kai, with a first-time one, can''t be reset');
select is(pg_temp.make(1, 1, pg_temp.sec('t'), pg_temp.hx('gina'), 'reset'), 'P0001: Use Change password on your Profile.', 'nobody resets their own');
select is(pg_temp.make(1, 7, pg_temp.sec('t'), pg_temp.hx('kp'), 'reset'), '42501: This login is managed by KP Enterprise.', 'nobody resets the admin');
select is(pg_temp.make(2, 15, pg_temp.sec('t'), pg_temp.hx('gwen'), 'reset'), 'P0001: Only a general manager can give a manager a temporary password.',
  'a manager can''t reset a general manager');
select is(pg_temp.make(4, 15, pg_temp.sec('t'), pg_temp.hx('gwen'), 'reset'), '42501: You are not allowed to do that.', 'nor can a groomer');
select is(pg_temp.make(2, 4, pg_temp.sec('t'), pg_temp.hx('rosie'), null),
  '22023: make_temp_password needs the 43-character secret, the 64-hex email hash and new, replace or reset.', 'the kind must be said');
select is(pg_temp.make(1, 15, pg_temp.sec('tmp-gwen'), pg_temp.hx('gwen'), 'reset'), 'ok', 'a general manager resets another general manager');
select is(pg_temp.pw_is(4, pg_temp.sec('tmp-rosie')) and pg_temp.pw_is(15, pg_temp.sec('tmp-gwen')), true, 'the refusals changed nothing');
-- A2: turning someone off takes the same per-person lock first. A refused turn-off changes nothing.
select matches(pg_temp.active(2, 15, false), '^(P0001|42501): ','a manager can''t turn off a general manager');
select is(pg_temp.pw_is(15, pg_temp.sec('tmp-gwen')), true, 'and the refused turn-off leaves her temporary password in place (A2)');

-- 10. Old first-time passwords go ----------------------------------------------------------------------------------------
update private.staff_passwords set set_at = now() - interval '73 hours' where staff_id = pg_temp.id(5);
update private.staff_passwords set set_at = now() - interval '1000 hours' where staff_id = pg_temp.id(1);
select lives_ok('select private.remove_old_temp_passwords()', 'the clean-up runs');
select is((select string_agg(s.name, ',' order by s.name) from private.staff_passwords p join public.staff s on s.id = p.staff_id
           where s.login in ('pw01', 'pw05', 'pw12')), 'Gina,Una',
  'a first-time password 72 hours after issue is removed; one only expired (49 hours) stays, and so does an old own password');

-- 11. What the script reads ------------------------------------------------------------------------------------------------
select is((select string_agg(row(p.login, p.active, p.work_email, p.state, p.expires_at = now() - interval '1 hour')::text, ';' order by p.login)
           from public.password_states() p where p.login in ('pw01', 'pw03', 'pw06', 'pw07', 'pw12')),
  '(pw01,t,gina@example.com,own,);(pw03,t,,own,);(pw06,f,ted@example.com,own,);(pw12,t,una@example.com,expired,t)',
  'each non-admin login''s state, work email and first-time expiry; never the admin');

-- 12. Unlock sign-in on the Staff page (Phase 27 fix) --------------------------------------------------------------------
create function pg_temp.unlock(p_who int, n int, p_hash text) returns text language sql as $$
  select pg_temp.try_as(pg_temp.id(p_who), format('select public.unlock_sign_in(%L::uuid, %L)', pg_temp.id(n), p_hash)) $$;
select ok(not has_function_privilege('anon', 'public.unlock_sign_in(uuid, text)', 'execute')
  and has_function_privilege('authenticated', 'public.unlock_sign_in(uuid, text)', 'execute'),
  'a signed-in caller can try unlock_sign_in (the function decides); anon cannot');
-- Jo's work email has wrong tries in both trust groups and on his login; others have theirs.
insert into private.pin_tries (ip_hash, account_key, trusted) values
  ('ip-unl1', pg_temp.hx('jo'), false), ('ip-unl1', pg_temp.hx('jo'), false), ('ip-unl1', pg_temp.hx('jo'), true),
  ('ip-unl1', 'staff:' || pg_temp.id(11), false), ('ip-unl1', pg_temp.hx('other'), false), ('ip-unl1', 'staff:' || pg_temp.id(12), false),
  ('ip-unl2', 'staff:' || pg_temp.id(3), false);
select is(pg_temp.unlock(2, 11, pg_temp.hx('jo')), 'ok', 'a manager unlocks Jo''s sign-in');
select is((select string_agg(coalesce(account_key, '-'), ',' order by account_key nulls first) from private.pin_tries where ip_hash = 'ip-unl1'),
  '-,-,-,-,' || pg_temp.hx('other') || ',staff:' || pg_temp.id(12),
  'his email''s tries (both groups) and his login''s are taken off him, no one else''s');
select is((select count(*)::int from private.pin_tries where ip_hash = 'ip-unl1'), 6, 'the rows stay, so the address limit still counts them');
select is((select string_agg(action::text, ',') from public.task_log where staff_id = pg_temp.id(2) and target_staff_id = pg_temp.id(11)),
  'sign_in_unlocked', 'logged as the manager''s sign_in_unlocked');
select is(pg_temp.unlock(2, 2, pg_temp.hx('mia')), 'P0001: Ask someone else to unlock your sign-in.', 'nobody unlocks themselves');
select is(pg_temp.unlock(1, 7, pg_temp.hx('kp')), '42501: This login is managed by KP Enterprise.', 'nobody unlocks the admin');
select is(pg_temp.unlock(2, 3, pg_temp.hx('max')), 'P0001: Only a general manager can unlock a manager''s sign-in.', 'a manager can''t unlock another manager');
select is(pg_temp.unlock(2, 15, pg_temp.hx('gwen')), 'P0001: Only a general manager can unlock a manager''s sign-in.', 'nor a general manager');
select is(pg_temp.unlock(2, 10, pg_temp.hx('rhea')), '42501: This login is managed by KP Enterprise.', 'only the admin unlocks a feedback reader');
select is(pg_temp.unlock(2, 6, pg_temp.hx('ted')), 'P0001: Only an active login can be unlocked.', 'not a turned-off login');
select is(pg_temp.unlock(2, 99, pg_temp.hx('x')), 'P0001: Only an active login can be unlocked.', 'nor nobody');
select is(pg_temp.unlock(4, 11, pg_temp.hx('jo')), '42501: You are not allowed to do that.', 'a groomer can''t unlock anyone');
select is(pg_temp.unlock(2, 11, 'eh:jo'), '22023: unlock_sign_in needs the 64-hex email hash.', 'the email hash must be one (a bug otherwise)');
select is(pg_temp.try_claims(jsonb_build_object('sub', pg_temp.id(1), 'role', 'authenticated', 'session_id', 'cccccccc-2700-4000-8000-0000000000ee'),
    format('select public.unlock_sign_in(%L::uuid, %L)', pg_temp.id(11), pg_temp.hx('jo'))),
  '42501: You are not signed in as a staff member.', 'nor on an ended session');
select is((select account_key from private.pin_tries where ip_hash = 'ip-unl2'), 'staff:' || pg_temp.id(3), 'the refusals changed nothing');
select is(pg_temp.unlock(1, 3, pg_temp.hx('max')), 'ok', 'a general manager unlocks a manager');
select is(pg_temp.unlock(7, 10, pg_temp.hx('rhea')), 'ok', 'the admin unlocks a feedback reader');
select is((select account_key from private.pin_tries where ip_hash = 'ip-unl2'), null, 'Max''s login tries are off him');

-- 13. Set PIN with the password: the re-check under the locks, and the check after the PIN is set (Phase 27 fix) ------
-- Lou, a groomer with a password of his own and a work email.
insert into auth.users (id, email, created_at, encrypted_password, raw_app_meta_data)
values (pg_temp.id(17), 'pw17@example.com', now(), '', '{"provider":"email"}');
insert into public.staff (id, login, name, role, rank, active) values (pg_temp.id(17), 'pw17', 'Lou', 'groomer', 0, true);
insert into public.staff_emails (staff_id, work_email) values (pg_temp.id(17), 'lou@example.com');
insert into private.staff_passwords (staff_id, hash, temporary) values (pg_temp.id(17), pg_temp.bf('own-lou'), false);
create function pg_temp.confirm(n int, p_secret text) returns text language plpgsql as $$
begin
  return public.password_pin_confirm(pg_temp.id(n), p_secret)::text;
exception when others then return sqlstate || ': ' || sqlerrm;
end $$;
select ok(has_function_privilege('service_role', 'public.password_pin_confirm(uuid, text)', 'execute'), 'the Edge Function (service role) runs password_pin_confirm');
select ok(not has_function_privilege(r, 'public.password_pin_confirm(uuid, text)', 'execute'), r || ' cannot run password_pin_confirm')
from unnest(array['anon', 'authenticated']) r;
create or replace function private.pin_tries_lock(p_ip_hash text, p_email_hash text, p_staff uuid) returns void
language plpgsql security definer set search_path = '' as $f$
begin
  if coalesce(current_setting('test.race', true), '') <> '' then
    update private.staff_passwords set hash = 'replaced mid-call' where staff_id = current_setting('test.race')::uuid;
  end if;
end $f$;
select set_config('test.race', pg_temp.id(17)::text, true);
select is(pg_temp.pin_check(17, 'own-lou', 'pin-lou', 'ip-q1'), 'wrong', 'a password replaced between the compare and the locks is wrong, never ok');
select set_config('test.race', '', true);
do $$ begin execute (select d from saved_lock); end $$;
update private.staff_passwords set hash = pg_temp.bf('own-lou') where staff_id = pg_temp.id(17);
select is(pg_temp.pin_check(17, 'own-lou', 'pin-lou', 'ip-q2'), 'ok', 'with the lock back, his PIN check passes');
-- The Edge Function then sets the PIN on the Auth login, and asks again.
update auth.users set encrypted_password = pg_temp.bf('pin-lou'), raw_app_meta_data = '{"provider":"email","pin_hmac":true}' where id = pg_temp.id(17);
insert into auth.sessions (id, user_id, created_at) values ('5e550000-2700-4000-8000-000000000171', pg_temp.id(17), now());
select is(pg_temp.confirm(17, 'own-lou'), 'true', 'his password is still his: the PIN stays');
select is((select count(*)::int from auth.users where id = pg_temp.id(17) and private.has_pin(encrypted_password, raw_app_meta_data)), 1, 'he has his PIN');
-- A Reset password lands between the check and the PIN going on.
update private.staff_passwords set hash = pg_temp.bf('reset-by-manager'), temporary = true, set_at = now() where staff_id = pg_temp.id(17);
select is(pg_temp.confirm(17, 'own-lou'), 'false', 'his password changed meanwhile: refused');
select is((select row(encrypted_password, raw_app_meta_data ? 'pin_hmac')::text from auth.users where id = pg_temp.id(17)), '("",f)',
  'and the PIN just set is dropped');
select is((select count(*)::int from auth.sessions where user_id = pg_temp.id(17)), 0, 'with his sessions');
select is(pg_temp.confirm(7, 'own-kp'), '42501: This login is managed by KP Enterprise.', 'never the admin');
select is((select count(*)::int from auth.users where id = pg_temp.id(7) and private.has_pin(encrypted_password, raw_app_meta_data)), 1, 'whose PIN stays');
select is(pg_temp.confirm(17, null), '22023: password_pin_confirm needs the login and the secret.', 'a missing argument is a bug');

-- 14. A work email can't be cleared into a dead end (Phase 27 fix) -------------------------------------------------------
create function pg_temp.email(p_who int, n int, p_email text) returns text language sql as $$
  select pg_temp.try_as(pg_temp.id(p_who), format('select public.set_work_email(%L::uuid, %L)', pg_temp.id(n), p_email)) $$;
select is(pg_temp.email(1, 16, null), 'P0001: Kai signs in with this email. Give them a new one, don''t clear it.',
  'Kai has no PIN, so his work email can''t be cleared');
select is(pg_temp.email(1, 16, '   '), 'P0001: Kai signs in with this email. Give them a new one, don''t clear it.', 'nor blanked');
select is(pg_temp.email(1, 11, null), 'P0001: Jo signs in with this email. Give them a new one, don''t clear it.', 'nor Jo''s (no PIN, no password yet)');
select is((select work_email from public.staff_emails where staff_id = pg_temp.id(16)), 'kai@example.com', 'his email stays');
select is(pg_temp.email(1, 16, 'kai2@example.com'), 'ok', 'a new one is fine');
select is(pg_temp.email(1, 3, null), 'ok', 'clearing nothing (Max has no work email now) is fine');
update auth.users set encrypted_password = pg_temp.bf('pin-lou'), raw_app_meta_data = '{"provider":"email","pin_hmac":true}' where id = pg_temp.id(17);
select is(pg_temp.email(1, 17, null), 'ok', 'someone with a PIN can have it cleared');
select is((select work_email from public.staff_emails where staff_id = pg_temp.id(17)), null, 'and it is cleared');

-- 15. Sign-in changes in the log are for general managers and the admin only (Karlos, 4 Dec 2026) -----------------------
-- Four sign-in changes and one ordinary row about Rosie, and a sign-in change and an ordinary row about the admin.
insert into public.task_log (staff_id, action, target_staff_id, note)
select pg_temp.id(s), a::public.log_action, pg_temp.id(t), 'c15'
from (values (2, 'temp_password', 4), (4, 'password_set', 4), (2, 'pin_reset', 4), (2, 'sign_in_unlocked', 4),
             (2, 'staff_changed', 4), (7, 'pin_reset', 7), (1, 'staff_changed', 7)) v (s, a, t);
create function pg_temp.c15(n int) returns int language sql as $$
  select pg_temp.val_claims(jsonb_build_object('sub', pg_temp.id(n), 'role', 'authenticated'),
    'select count(*) from public.task_log where note = ''c15''')::int $$;
select is(pg_temp.c15(4), 1, 'a groomer sees only the ordinary row about Rosie');
select is(pg_temp.c15(5), 1, 'so does sales');
select is(pg_temp.c15(2), 1, 'so does a branch manager');
select is(pg_temp.c15(1), 5, 'a general manager sees the sign-in changes too, and still nothing about the admin');
select is(pg_temp.c15(7), 7, 'the admin sees everything');
select is((select permissive || ' ' || cmd from pg_policies where schemaname = 'public' and tablename = 'task_log'
           and policyname = 'sign-in changes for gm and admin'), 'RESTRICTIVE SELECT', 'the new rule only narrows reads');
select is(pg_temp.val_claims(jsonb_build_object('sub', pg_temp.id(2), 'role', 'authenticated'),
  'select count(*) from public.task_log where note = ''c15'' and action = ''staff_changed'''), '1',
  'ordinary rows still read the same for a branch manager');

-- 16. The first round on live: the admin sets each manager's work email and makes their temporary password on the
-- Staff page (Karlos, 4 Dec 2026). Ruth, a general manager, and Bea, a branch manager, have only a PIN and no work email.
insert into auth.users (id, email, created_at, encrypted_password, raw_app_meta_data)
values (pg_temp.id(18), 'pw18@example.com', now(), pg_temp.bf('pin-pw18'), '{"provider":"email","pin_hmac":true}'),
       (pg_temp.id(19), 'pw19@example.com', now(), pg_temp.bf('pin-pw19'), '{"provider":"email","pin_hmac":true}');
insert into public.staff (id, login, name, role, rank, active)
values (pg_temp.id(18), 'pw18', 'Ruth', 'gm', 3, true), (pg_temp.id(19), 'pw19', 'Bea', 'manager', 2, true);
select is(pg_temp.email(7, 18, 'ruth@example.com'), 'ok', 'the admin sets a general manager''s work email');
select is(pg_temp.email(7, 19, 'bea@example.com'), 'ok', 'and a branch manager''s');
select is(pg_temp.make(7, 18, pg_temp.sec('tmp-ruth'), pg_temp.hx('ruth')), 'ok', 'then makes the general manager a temporary password');
select is(pg_temp.make(7, 19, pg_temp.sec('tmp-bea'), pg_temp.hx('bea')), 'ok', 'and the branch manager');
select is(pg_temp.sign('ruth@example.com', pg_temp.sec('tmp-ruth'), 'ip-r16'), '(first_time,,)', 'Ruth''s opens the first-time step');
select is(pg_temp.sign('bea@example.com', pg_temp.sec('tmp-bea'), 'ip-r16'), '(first_time,,)', 'so does Bea''s');
select is((select count(*)::int from public.task_log where staff_id = pg_temp.id(7) and action = 'temp_password'
           and target_staff_id in (pg_temp.id(18), pg_temp.id(19))), 2, 'both logged as the admin''s');

select * from finish();
rollback;
