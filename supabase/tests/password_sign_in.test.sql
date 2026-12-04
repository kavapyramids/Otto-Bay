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
  perform public.issue_temp_password(pg_temp.id(n), p_email, p_secret, p_reissue);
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

-- Test logins: 01 Gina (gm), 02 Mia and 03 Max (managers), 04 Rosie (groomer), 05 Sid (sales), 06 Ted (groomer,
-- turned off), 07 Kp (admin), 08 Nora, 09 Nell, 10 Rhea (a feedback reader), 11 Jo, 12 Una, 13 Ivy, 14 Sam (groomers;
-- Sam's Auth login is deleted). A PIN is a bcrypt hash of 'pin-pwNN' with the pin_hmac mark.
insert into auth.users (id, email, created_at, encrypted_password, raw_app_meta_data)
select pg_temp.id(n), 'pw' || lpad(n::text, 2, '0') || '@example.com', now(),
       case when n in (1, 2, 3, 4, 7, 10) then pg_temp.bf('pin-pw' || lpad(n::text, 2, '0')) else '' end,
       case when n in (1, 2, 3, 4, 7, 10) then '{"provider":"email","pin_hmac":true}' else '{"provider":"email"}' end::jsonb
from generate_series(1, 14) n;
update auth.users set deleted_at = now() where id = pg_temp.id(14);
insert into public.staff (id, login, name, role, rank, active)
select pg_temp.id(n), 'pw' || lpad(n::text, 2, '0'), name, role::public.staff_role, rank, active
from (values (1, 'Gina', 'gm', 3, true), (2, 'Mia', 'manager', 2, true), (3, 'Max', 'manager', 2, true),
             (4, 'Rosie', 'groomer', 0, true), (5, 'Sid', 'sales', 1, true), (6, 'Ted', 'groomer', 0, false),
             (7, 'Kp', 'admin', 4, true), (8, 'Nora', 'groomer', 0, true), (9, 'Nell', 'groomer', 0, true),
             (10, 'Rhea', 'groomer', 0, true), (11, 'Jo', 'groomer', 0, true), (12, 'Una', 'groomer', 0, true),
             (13, 'Ivy', 'groomer', 0, true), (14, 'Sam', 'groomer', 0, true)) v (n, name, role, rank, active);
insert into private.feedback_readers (staff_id) values (pg_temp.id(10));
-- Nora, Nell, Max, Sid, Rhea and Ivy have no work email yet. The admin's is set by SQL (the app can't).
insert into public.staff_emails (staff_id, work_email)
select pg_temp.id(n), e || '@example.com'
from (values (1, 'gina'), (2, 'mia'), (4, 'rosie'), (6, 'ted'), (7, 'kp'), (11, 'jo'), (12, 'una'), (14, 'sam')) v (n, e);
-- Passwords of their own, set straight in the table: Gina, Ted (turned off), Sam (deleted), and the admin (by SQL only:
-- the functions never give the admin one).
insert into private.staff_passwords (staff_id, hash, temporary)
select pg_temp.id(n), pg_temp.bf(p), false from (values (1, 'own-gina'), (6, 'own-ted'), (7, 'own-kp'), (14, 'own-sam')) v (n, p);

-- 1. Who can call what --------------------------------------------------------------------------------------------------
select ok(not has_function_privilege(r, f, 'execute'), r || ' cannot run ' || f)
from unnest(array['anon', 'authenticated']) r,
     unnest(array['public.password_sign_in(text, text, text, text, boolean)',
                  'public.password_first_use(text, text, text, text, text, text, boolean)',
                  'public.password_change(uuid, uuid, text, text, text, boolean)',
                  'public.password_pin_check(uuid, text, text, text, boolean)',
                  'public.issue_temp_password(uuid, text, text, boolean)',
                  'public.password_states()']) f;
select ok(has_function_privilege('service_role', f, 'execute'), 'the Edge Functions and the script (service role) run ' || f)
from unnest(array['public.password_sign_in(text, text, text, text, boolean)',
                  'public.password_first_use(text, text, text, text, text, text, boolean)',
                  'public.password_change(uuid, uuid, text, text, text, boolean)',
                  'public.password_pin_check(uuid, text, text, text, boolean)',
                  'public.issue_temp_password(uuid, text, text, boolean)',
                  'public.password_states()']) f;
select ok(not has_function_privilege('anon', f, 'execute') and has_function_privilege('authenticated', f, 'execute'),
  'a signed-in caller can try ' || f || ' (the function decides); anon cannot')
from unnest(array['public.clear_pin(uuid)', 'public.my_sign_in_ways()', 'public.staff_not_set_up()']) f;
select ok(not has_function_privilege(r, f, 'execute'), 'nobody outside the database runs ' || f || ' (' || r || ')')
from unnest(array['anon', 'authenticated', 'service_role']) r,
     unnest(array['private.temp_password_expires_after()', 'private.temp_password_removed_after()', 'private.temp_password_wrong_limit()',
                  'private.password_usable(boolean, timestamptz)', 'private.password_account(text)',
                  'private.temp_password_wrong(uuid, text)', 'private.record_sign_in(text, uuid)',
                  'private.password_check(uuid, text, text, boolean)',
                  'private.remove_old_temp_passwords()']) f;
select ok(not has_table_privilege(r, 'private.staff_passwords', p), r || ' has no ' || p || ' on staff_passwords')
from unnest(array['anon', 'authenticated', 'service_role']) r, unnest(array['select', 'insert', 'update', 'delete']) p;
select is((select relrowsecurity from pg_class where oid = 'private.staff_passwords'::regclass), true, 'row-level security is on');

-- The two durations, in one place (Karlos, 4 Dec 2026).
select is(private.temp_password_expires_after(), interval '48 hours', 'a first-time password works for 48 hours');
select is(private.temp_password_removed_after(), interval '72 hours', 'and its row goes 72 hours after it was issued');
select is(private.temp_password_wrong_limit(), 5, 'and 5 wrong tries delete it (Karlos, 4 Dec 2026)');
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
select is(public.issue_temp_password(pg_temp.id(9), 'nell@example.com', 'tmp-nell', false), now() + interval '48 hours',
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
select is(pg_temp.issue(3, '  ', 'tmp-max'), '22023: issue_temp_password needs the login, a work email and the secret.', 'a blank email is a bug');
select is(pg_temp.issue(3, 'max@example.com', null), '22023: issue_temp_password needs the login, a work email and the secret.', 'so is no secret');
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
update private.staff_passwords set set_at = now() - interval '49 hours' where staff_id = pg_temp.id(12);
select is(pg_temp.issue(11, 'jo@example.com', 'tmp-jo'), 'ok', 'Jo gets one');
select is(pg_temp.issue(13, 'ivy@example.com', 'tmp-ivy'), 'ok', 'Ivy gets one');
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
select is(pg_temp.change(2, null, null, 'x', 'ip-c13'), '22023: password_change needs the login, both secrets and the address hash.', 'a missing argument is a bug');

-- 6. Set or change a PIN with the password (Profile) --------------------------------------------------------------------
select is(pg_temp.pin_check(8, 'new-nora', 'pin-free', 'ip-p1'), 'ok', 'the right password and a free PIN');
select is((select encrypted_password from auth.users where id = pg_temp.id(8)), '', 'changes nothing here: the Edge Function sets the PIN');
select is(pg_temp.pin_check(8, 'new-nora', 'pin-pw04', 'ip-p2'), 'taken', 'someone else''s PIN is taken');
select is(pg_temp.pin_check(8, 'bad', 'pin-free', 'ip-p3'), 'wrong', 'a wrong password is wrong');
select is((select count(*)::int from private.pin_tries where account_key = 'staff:' || pg_temp.id(8)), 2, 'both counted against her login');
select is(pg_temp.pin_check(4, 'own-rosie', 'pin-pw04', 'ip-p4'), 'ok', 'your own PIN isn''t taken by you');
select is(pg_temp.pin_check(7, 'own-kp', 'pin-free', 'ip-p5'), 'wrong', 'the admin keeps the old-PIN form');
select is(pg_temp.pin_check(1, 'own-gina-2', 'pin-free', 'ip-p6'), 'too_many', 'and it shares the login''s limit with Change password');
select is(pg_temp.pin_check(6, 'own-ted', 'pin-free', 'ip-p7'), '42501: This login is turned off. Ask Tracy or RJ.', 'a turned-off login is refused');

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
select is((select count(*)::int from auth.users where id in (pg_temp.id(1), pg_temp.id(2), pg_temp.id(3), pg_temp.id(7), pg_temp.id(10))
           and private.has_pin(encrypted_password, raw_app_meta_data)), 5, 'the refused resets left every PIN');
select is(pg_temp.clear(1, 3), 'ok', 'the general manager resets a manager''s PIN');
select is(pg_temp.clear(7, 10), 'ok', 'the admin resets a feedback reader''s PIN');
select is((select count(*)::int from auth.users where id in (pg_temp.id(3), pg_temp.id(10)) and encrypted_password = ''), 2, 'both cleared');

-- 8. Which ways in Profile shows ----------------------------------------------------------------------------------------
select is(pg_temp.ways(1), '(t,t)', 'Gina has a password and a PIN');
select is(pg_temp.ways(4), '(t,f)', 'Rosie has a password and, after the reset, no PIN');
select is(pg_temp.ways(5), '(t,f)', 'a live first-time password counts as a password');
select is(pg_temp.ways(12), '(f,f)', 'an expired one doesn''t');
select is(pg_temp.ways(3), '(f,f)', 'Max has neither');
select is(pg_temp.try_claims('{"role":"authenticated"}', 'select * from public.my_sign_in_ways()'),
  '42501: You are not signed in as a staff member.', 'signed out, there is nothing to ask');

-- 9. Not set up: no password of their own yet -----------------------------------------------------------------------------
create function pg_temp.not_set_up(n int) returns text language sql as $$
  select pg_temp.val_claims(jsonb_build_object('sub', pg_temp.id(n), 'role', 'authenticated'),
    $q$select coalesce(string_agg(s.name, ',' order by s.name), '') from public.staff_not_set_up() n
       join public.staff s on s.id = n where s.login like 'pw%'$q$);
$$;
select is(pg_temp.not_set_up(2), 'Ivy,Jo,Max,Mia,Rhea,Sid,Una',
  'a manager sees everyone without a password of their own (a first-time one doesn''t count), never the admin');
select is(pg_temp.not_set_up(7), 'Ivy,Jo,Max,Mia,Rhea,Sid,Una', 'so does the admin');
select is(pg_temp.not_set_up(4), '', 'empty for a groomer');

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
  '(pw01,t,gina@example.com,own,);(pw03,t,,none,);(pw06,f,ted@example.com,own,);(pw12,t,una@example.com,expired,t)',
  'each non-admin login''s state, work email and first-time expiry; never the admin');

select * from finish();
rollback;
