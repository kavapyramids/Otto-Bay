-- Phase 24: setup codes (20261211000000_onboarding.sql, docs/handoffs/phase-24.md). pgTAP, run against the local stack
-- only (never live), all inside one transaction that is rolled back. Run with `supabase test db`, or:
--   docker exec -i supabase_db_groomers-bay psql -U postgres -v ON_ERROR_STOP=1 -f - < supabase/tests/onboarding.test.sql
-- The code hashes here stand in for the Edge Function's keyed hashes: any 64 lower-case hex characters.
begin;
create extension if not exists pgtap with schema extensions;
set search_path to extensions, public;
select no_plan();

-- Start from empty limits and codes, so rows left on the local stack don't count.
delete from private.pin_reset_requests;
delete from private.pin_reset_tokens;
delete from private.pin_tries;
delete from private.pin_ok;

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
    'session_id', 'cccccccc-2400-4000-8000-0000000000ee'), p_sql);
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

-- Gives a code: issue_setup_code(person, hash) as the caller.
create function pg_temp.issue(p_who uuid, p_staff uuid, p_hash text) returns text language sql as $$
  select pg_temp.try_as(p_who, format('select public.issue_setup_code(%L::uuid, %L)', p_staff, p_hash));
$$;

-- A code hash: 64 lower-case hex characters made from a word.
create function pg_temp.h(p_word text) returns text language sql as $$ select md5(p_word) || md5(p_word || '2') $$;

-- Who the Staff page shows as Not set up, for these test logins only, as first names in order.
create function pg_temp.not_set_up(p_claims jsonb) returns text language sql as $$
  select pg_temp.val_claims(p_claims,
    $q$select coalesce(string_agg(s.name, ',' order by s.name), '') from public.staff_not_set_up() n
       join public.staff s on s.id = n where s.login like 'ob%'$q$);
$$;

-- A bcrypt-shaped password, as Auth stores one. The PIN checks look only at the '$2' start.
create function pg_temp.bcrypt() returns text language sql as $$ select '$2a$10$' || repeat('a', 53) $$;

-- Test logins: ob01 Gina (gm), ob02 Mia and ob03 Max (managers), ob04 Rosie (groomer), ob05 Sid (sales), ob06 Ted
-- (groomer, turned off), ob07 Kp (admin), ob08 Nora (groomer, no PIN: ''), ob09 Nell (groomer, no PIN: null),
-- ob10 Rhea (groomer, a feedback reader), ob11 Ada (admin, no PIN), ob12 Una (groomer, turned off, no PIN),
-- ob13 Fay (groomer), ob14 Neo (groomer, just added: Auth gave him a random bcrypt password but no PIN mark, as
-- createUser with no password does).
insert into auth.users (id, email, created_at, encrypted_password, raw_app_meta_data)
select ('0b000000-2400-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid, l || '@groomersbay.test', now(), p,
       case when n = 14 then '{"provider":"email"}' else '{"provider":"email","pin_hmac":true,"pin_short":false}' end::jsonb
from (values (1, 'ob01', pg_temp.bcrypt()), (2, 'ob02', pg_temp.bcrypt()), (3, 'ob03', pg_temp.bcrypt()),
             (4, 'ob04', pg_temp.bcrypt()), (5, 'ob05', pg_temp.bcrypt()), (6, 'ob06', pg_temp.bcrypt()),
             (7, 'ob07', pg_temp.bcrypt()), (8, 'ob08', ''), (9, 'ob09', null), (10, 'ob10', pg_temp.bcrypt()),
             (11, 'ob11', ''), (12, 'ob12', ''), (13, 'ob13', pg_temp.bcrypt()),
             (14, 'ob14', pg_temp.bcrypt())) v (n, l, p);
insert into public.staff (id, login, name, role, rank, active) values
  ('0b000000-2400-4000-8000-000000000001', 'ob01', 'Gina', 'gm', 3, true),
  ('0b000000-2400-4000-8000-000000000002', 'ob02', 'Mia', 'manager', 2, true),
  ('0b000000-2400-4000-8000-000000000003', 'ob03', 'Max', 'manager', 2, true),
  ('0b000000-2400-4000-8000-000000000004', 'ob04', 'Rosie', 'groomer', 0, true),
  ('0b000000-2400-4000-8000-000000000005', 'ob05', 'Sid', 'sales', 1, true),
  ('0b000000-2400-4000-8000-000000000006', 'ob06', 'Ted', 'groomer', 0, false),
  ('0b000000-2400-4000-8000-000000000007', 'ob07', 'Kp', 'admin', 4, true),
  ('0b000000-2400-4000-8000-000000000008', 'ob08', 'Nora', 'groomer', 0, true),
  ('0b000000-2400-4000-8000-000000000009', 'ob09', 'Nell', 'groomer', 0, true),
  ('0b000000-2400-4000-8000-000000000010', 'ob10', 'Rhea', 'groomer', 0, true),
  ('0b000000-2400-4000-8000-000000000011', 'ob11', 'Ada', 'admin', 4, true),
  ('0b000000-2400-4000-8000-000000000012', 'ob12', 'Una', 'groomer', 0, false),
  ('0b000000-2400-4000-8000-000000000013', 'ob13', 'Fay', 'groomer', 0, true),
  ('0b000000-2400-4000-8000-000000000014', 'ob14', 'Neo', 'groomer', 0, true);
insert into private.feedback_readers (staff_id) values ('0b000000-2400-4000-8000-000000000010');

-- 1. Who can call them -------------------------------------------------------------------------------------------------
select ok(not has_function_privilege('anon', 'public.issue_setup_code(uuid, text)', 'execute'), 'anon cannot make a setup code');
select ok(not has_function_privilege('authenticated', 'public.issue_setup_code(uuid, text)', 'execute'),
  'since Phase 27 (review fix A4) a signed-in caller can''t either: nothing calls it');
select ok(not has_function_privilege('anon', 'public.staff_not_set_up()', 'execute'), 'anon cannot list who is not set up');
select ok(has_function_privilege('authenticated', 'public.staff_not_set_up()', 'execute'), 'a signed-in caller can ask (empty unless a manager)');
select ok(not has_function_privilege('authenticated', 'private.has_pin(text, jsonb)', 'execute')
  and not has_function_privilege('anon', 'private.has_pin(text, jsonb)', 'execute'), 'nobody outside the database calls has_pin');
select hasnt_function('public', 'log_pin_reset', array['uuid'], 'log_pin_reset is gone: the Staff page resets through issue_setup_code');
-- The checks below still prove issue_setup_code's rules, so this test gives the right back for itself (rolled back).
grant execute on function public.issue_setup_code(uuid, text) to authenticated;

-- has_pin reads the mark as the PIN checks do: only pin_hmac = true counts.
select is(private.has_pin(pg_temp.bcrypt(), '{"pin_hmac":true}'), true, 'a bcrypt password with the mark is a PIN');
select is(private.has_pin(pg_temp.bcrypt(), '{"pin_hmac":false}'), false, 'the mark stored as false is no mark');
select is(private.has_pin(pg_temp.bcrypt(), '{"pin_hmac":null}'), false, 'the mark stored as JSON null is no mark');
select is(private.has_pin(pg_temp.bcrypt(), '{}'), false, 'no mark, no PIN');
select is(private.has_pin(pg_temp.bcrypt(), null), false, 'no app_metadata, no PIN');
select is(private.has_pin('', '{"pin_hmac":true}'), false, 'an empty password is no PIN, mark or not');
select is(private.has_pin(null, '{"pin_hmac":true}'), false, 'nor is no password');

-- 2. Not set up ----------------------------------------------------------------------------------------------------------
-- Since Phase 27 (20261214000000_password_sign_in.sql) Not set up means no password of their own, whatever the PIN;
-- none of these logins has one. supabase/tests/password_sign_in.test.sql covers the password side.
select is(pg_temp.not_set_up('{"sub":"0b000000-2400-4000-8000-000000000002","role":"authenticated"}'), 'Fay,Gina,Max,Mia,Nell,Neo,Nora,Rhea,Rosie,Sid,Ted,Una',
  'a manager sees every non-admin login with no password of their own (PIN or not, turned off too), never an admin');
select is(pg_temp.not_set_up('{"sub":"0b000000-2400-4000-8000-000000000001","role":"authenticated"}'), 'Fay,Gina,Max,Mia,Nell,Neo,Nora,Rhea,Rosie,Sid,Ted,Una', 'so does the general manager');
select is(pg_temp.not_set_up('{"sub":"0b000000-2400-4000-8000-000000000007","role":"authenticated"}'), 'Fay,Gina,Max,Mia,Nell,Neo,Nora,Rhea,Rosie,Sid,Ted,Una', 'so does the admin');
select is(pg_temp.not_set_up('{"sub":"0b000000-2400-4000-8000-000000000004","role":"authenticated"}'), '', 'empty for a groomer');
select is(pg_temp.not_set_up('{"sub":"0b000000-2400-4000-8000-000000000005","role":"authenticated"}'), '', 'empty for sales');
select is(pg_temp.not_set_up('{"sub":"0b000000-2400-4000-8000-000000000002","role":"authenticated","session_id":"cccccccc-2400-4000-8000-0000000000ee"}'), '',
  'empty on an ended session');
select is(pg_temp.not_set_up('{"role":"authenticated"}'), '', 'empty when signed out');

-- 3. A manager gives a code to a groomer who has a PIN (Reset PIN) ---------------------------------------------------
insert into auth.sessions (id, user_id, created_at) values
  ('5e550000-2400-4000-8000-000000000004', '0b000000-2400-4000-8000-000000000004', now()),
  ('5e550000-2400-4000-8000-000000000005', '0b000000-2400-4000-8000-000000000005', now());
insert into auth.refresh_tokens (token, user_id, session_id, revoked, created_at) values
  ('ob-refresh-rosie', '0b000000-2400-4000-8000-000000000004', '5e550000-2400-4000-8000-000000000004', false, now());
insert into private.sign_in_codes (staff_id, code_hash, email_hash, ip_hash, expires_at)
values ('0b000000-2400-4000-8000-000000000004', 'code', 'eh', 'ip', now() + interval '10 minutes');
insert into private.pin_reset_tokens (token_hash, staff_id, email_hash, expires_at)
values ('old-link', '0b000000-2400-4000-8000-000000000004', 'eh', now() + interval '30 minutes');
-- A one-time sign-in link Auth made for her before (the PIN functions sign in with these).
insert into auth.one_time_tokens (id, user_id, token_type, token_hash, relates_to)
values ('07700000-2400-4000-8000-000000000004', '0b000000-2400-4000-8000-000000000004', 'recovery_token', 'ob-otp-rosie', 'rosie@groomersbay.test');
update auth.users set recovery_token = 'ob-otp-rosie', confirmation_token = 'ob-confirm-rosie'
 where id = '0b000000-2400-4000-8000-000000000004';

select is(pg_temp.issue('0b000000-2400-4000-8000-000000000002', '0b000000-2400-4000-8000-000000000004', pg_temp.h('rosie1')), 'ok',
  'a manager gives a groomer a setup code');
select is((select row(u.encrypted_password, u.raw_app_meta_data ? 'pin_hmac', u.raw_app_meta_data ? 'pin_short', u.raw_app_meta_data ->> 'provider')::text
           from auth.users u where u.id = '0b000000-2400-4000-8000-000000000004'),
  '("",f,f,email)', 'her PIN is cleared to an empty password, the PIN marks go and the rest of app_metadata stays');
select is((select count(*)::int from auth.sessions where user_id = '0b000000-2400-4000-8000-000000000004'), 0, 'her sessions are ended');
select is((select count(*)::int from auth.refresh_tokens where token = 'ob-refresh-rosie'), 0, 'and their refresh tokens go with them');
select is((select count(*)::int from auth.sessions where user_id = '0b000000-2400-4000-8000-000000000005'), 1, 'someone else''s session stays');
select is((select count(*)::int from private.sign_in_codes where staff_id = '0b000000-2400-4000-8000-000000000004'), 0, 'her emailed sign-in code is cancelled');
select is((select count(*)::int from auth.one_time_tokens where user_id = '0b000000-2400-4000-8000-000000000004'), 0,
  'a one-time sign-in link made before the reset is gone');
select is((select row(recovery_token, confirmation_token)::text from auth.users where id = '0b000000-2400-4000-8000-000000000004'), '("","")',
  'and so are the token columns Auth also checks');
select is((select string_agg(row(t.token_hash = pg_temp.h('rosie1'), t.email_hash, t.expires_at = now() + interval '30 minutes', t.taken_count, t.ip_hash is null)::text, ';')
           from private.pin_reset_tokens t where t.staff_id = '0b000000-2400-4000-8000-000000000004'),
  '(t,staff:0b000000-2400-4000-8000-000000000004,t,0,t)', 'one token: the code hash, for 30 minutes, replacing her open reset link');
select is((select string_agg(l.action::text, ',') from public.task_log l
           where l.staff_id = '0b000000-2400-4000-8000-000000000002' and l.target_staff_id = '0b000000-2400-4000-8000-000000000004'),
  'pin_reset', 'logged as a PIN reset, because she had a PIN');

-- 4. A code for someone with no PIN yet (Setup code) -------------------------------------------------------------------
select is(pg_temp.issue('0b000000-2400-4000-8000-000000000002', '0b000000-2400-4000-8000-000000000008', pg_temp.h('nora1')), 'ok', 'a code for a groomer with an empty password');
select is(pg_temp.issue('0b000000-2400-4000-8000-000000000002', '0b000000-2400-4000-8000-000000000009', pg_temp.h('nell1')), 'ok', 'and for one with no password at all');
select is((select encrypted_password from auth.users where id = '0b000000-2400-4000-8000-000000000009'), '', 'a null password becomes empty too');
select is((select string_agg(l.action::text, ',' order by l.target_staff_id) from public.task_log l
           where l.staff_id = '0b000000-2400-4000-8000-000000000002'
             and l.target_staff_id in ('0b000000-2400-4000-8000-000000000008', '0b000000-2400-4000-8000-000000000009')),
  'setup_code,setup_code', 'logged as a setup code, because they had no PIN');
select is(pg_temp.issue('0b000000-2400-4000-8000-000000000002', '0b000000-2400-4000-8000-000000000014', pg_temp.h('neo1')), 'ok',
  'a code for someone just added (a random bcrypt password from Auth, no PIN mark)');
select is((select row(u.encrypted_password, l.action)::text from auth.users u join public.task_log l on l.target_staff_id = u.id
           where u.id = '0b000000-2400-4000-8000-000000000014'),
  '("",setup_code)', 'his random password is cleared and it is logged as a setup code, not a PIN reset');

-- 5. A second code replaces the first ----------------------------------------------------------------------------------
select is(pg_temp.issue('0b000000-2400-4000-8000-000000000002', '0b000000-2400-4000-8000-000000000004', pg_temp.h('rosie2')), 'ok', 'a second code for Rosie');
select is((select string_agg((t.token_hash = pg_temp.h('rosie2'))::text, ',') from private.pin_reset_tokens t where t.staff_id = '0b000000-2400-4000-8000-000000000004'),
  'true', 'only the newest code is live');
select is((select string_agg(l.action::text, ',' order by l.at, l.action) from public.task_log l
           where l.target_staff_id = '0b000000-2400-4000-8000-000000000004'),
  'pin_reset,setup_code', 'the second is a setup code: her PIN was already cleared by the first');

-- 6. Refusals, and a refusal changes nothing ---------------------------------------------------------------------------
-- Max has an open Forgot PIN link and an emailed sign-in code; a refused code (a manager for a manager, refused after
-- the deletes) must leave both.
insert into private.pin_reset_tokens (token_hash, staff_id, email_hash, expires_at)
values ('max-link', '0b000000-2400-4000-8000-000000000003', 'eh:max', now() + interval '30 minutes');
insert into private.sign_in_codes (staff_id, code_hash, email_hash, ip_hash, expires_at)
values ('0b000000-2400-4000-8000-000000000003', 'max-code', 'eh:max', 'ip', now() + interval '10 minutes');
select is(pg_temp.issue('0b000000-2400-4000-8000-000000000002', '0b000000-2400-4000-8000-000000000002', pg_temp.h('x')),
  'P0001: Use Change PIN on your Profile.', 'a manager cannot give herself a code');
select is(pg_temp.issue('0b000000-2400-4000-8000-000000000001', '0b000000-2400-4000-8000-000000000001', pg_temp.h('x')),
  'P0001: Use Change PIN on your Profile.', 'nor can the general manager');
select is(pg_temp.issue('0b000000-2400-4000-8000-000000000007', '0b000000-2400-4000-8000-000000000007', pg_temp.h('x')),
  'P0001: Use Change PIN on your Profile.', 'nor the admin');
select is(pg_temp.issue('0b000000-2400-4000-8000-000000000002', '0b000000-2400-4000-8000-000000000006', pg_temp.h('x')),
  'P0001: Only an active login can get a setup code.', 'no code for a turned-off login');
select is(pg_temp.issue('0b000000-2400-4000-8000-000000000002', '0b000000-2400-4000-8000-0000000000ff', pg_temp.h('x')),
  'P0001: Only an active login can get a setup code.', 'nor for nobody');
select is(pg_temp.issue('0b000000-2400-4000-8000-000000000002', '0b000000-2400-4000-8000-000000000007', pg_temp.h('x')),
  '42501: This login is managed by KP Enterprise.', 'a manager gets no code for the admin');
select is(pg_temp.issue('0b000000-2400-4000-8000-000000000001', '0b000000-2400-4000-8000-000000000007', pg_temp.h('x')),
  '42501: This login is managed by KP Enterprise.', 'nor does the general manager');
select is(pg_temp.issue('0b000000-2400-4000-8000-000000000007', '0b000000-2400-4000-8000-000000000011', pg_temp.h('x')),
  '42501: This login is managed by KP Enterprise.', 'nor does an admin for another admin');
select is(pg_temp.issue('0b000000-2400-4000-8000-000000000002', '0b000000-2400-4000-8000-000000000003', pg_temp.h('x')),
  'P0001: Only a general manager can give a manager a setup code.', 'a manager gets no code for another manager');
select is(pg_temp.issue('0b000000-2400-4000-8000-000000000002', '0b000000-2400-4000-8000-000000000001', pg_temp.h('x')),
  'P0001: Only a general manager can give a manager a setup code.', 'nor for the general manager');
select is((select count(*)::int from private.pin_reset_tokens where token_hash = 'max-link')
       || '/' || (select count(*) from private.sign_in_codes where staff_id = '0b000000-2400-4000-8000-000000000003'), '1/1',
  'the refused code left Max''s reset link and sign-in code as they were');
select is(pg_temp.issue('0b000000-2400-4000-8000-000000000002', '0b000000-2400-4000-8000-000000000010', pg_temp.h('x')),
  '42501: This login is managed by KP Enterprise.', 'only the admin gives a feedback reader a code');
select is(pg_temp.issue('0b000000-2400-4000-8000-000000000004', '0b000000-2400-4000-8000-000000000013', pg_temp.h('x')),
  '42501: You are not allowed to do that.', 'a groomer cannot give codes');
select is(pg_temp.issue('0b000000-2400-4000-8000-000000000005', '0b000000-2400-4000-8000-000000000013', pg_temp.h('x')),
  '42501: You are not allowed to do that.', 'nor can sales');
select is(pg_temp.try_claims('{"role":"authenticated"}',
    format('select public.issue_setup_code(%L::uuid, %L)', '0b000000-2400-4000-8000-000000000013', pg_temp.h('x'))),
  '42501: You are not signed in as a staff member.', 'nor can a signed-out caller');
select is(pg_temp.try_ended('0b000000-2400-4000-8000-000000000002',
    format('select public.issue_setup_code(%L::uuid, %L)', '0b000000-2400-4000-8000-000000000013', pg_temp.h('x'))),
  '42501: You are not signed in as a staff member.', 'nor a manager on an ended session');
select is(pg_temp.issue('0b000000-2400-4000-8000-000000000002', '0b000000-2400-4000-8000-000000000013', null),
  '22023: A setup code hash is 64 lower-case hex characters.', 'no hash is refused');
select is(pg_temp.issue('0b000000-2400-4000-8000-000000000002', '0b000000-2400-4000-8000-000000000013', 'K7QM3XWP'),
  '22023: A setup code hash is 64 lower-case hex characters.', 'a raw code is refused: only its keyed hash is stored');
select is(pg_temp.issue('0b000000-2400-4000-8000-000000000002', '0b000000-2400-4000-8000-000000000013', upper(pg_temp.h('x'))),
  '22023: A setup code hash is 64 lower-case hex characters.', 'an upper-case hash is refused');
select is((select count(*)::int from auth.users u
           where u.id in ('0b000000-2400-4000-8000-000000000001', '0b000000-2400-4000-8000-000000000003', '0b000000-2400-4000-8000-000000000006',
                          '0b000000-2400-4000-8000-000000000007', '0b000000-2400-4000-8000-000000000010', '0b000000-2400-4000-8000-000000000013')
             and u.encrypted_password = pg_temp.bcrypt() and u.raw_app_meta_data ? 'pin_hmac'),
  6, 'the refused people keep their PINs and marks');
select is((select count(*)::int from private.pin_reset_tokens where staff_id in ('0b000000-2400-4000-8000-000000000003',
           '0b000000-2400-4000-8000-000000000013', '0b000000-2400-4000-8000-000000000007', '0b000000-2400-4000-8000-000000000010',
           '0b000000-2400-4000-8000-000000000006', '0b000000-2400-4000-8000-000000000001') and token_hash <> 'max-link'), 0, 'and get no code');

-- 7. Who may: the general manager for a manager, the admin for the general manager, a manager and a reader -----------
select is(pg_temp.issue('0b000000-2400-4000-8000-000000000001', '0b000000-2400-4000-8000-000000000003', pg_temp.h('max1')), 'ok', 'the general manager gives a manager a code');
select is(pg_temp.issue('0b000000-2400-4000-8000-000000000007', '0b000000-2400-4000-8000-000000000001', pg_temp.h('gina1')), 'ok', 'the admin gives the general manager a code');
select is(pg_temp.issue('0b000000-2400-4000-8000-000000000007', '0b000000-2400-4000-8000-000000000002', pg_temp.h('mia1')), 'ok', 'the admin gives a manager a code');
select is(pg_temp.issue('0b000000-2400-4000-8000-000000000007', '0b000000-2400-4000-8000-000000000010', pg_temp.h('rhea1')), 'ok', 'the admin gives a feedback reader a code');
select is((select count(*)::int from auth.users where id in ('0b000000-2400-4000-8000-000000000001',
           '0b000000-2400-4000-8000-000000000002', '0b000000-2400-4000-8000-000000000003') and encrypted_password = ''), 3,
  'their PINs are cleared');
select is((select encrypted_password = pg_temp.bcrypt() from auth.users where id = '0b000000-2400-4000-8000-000000000007'), true,
  'the admin''s own PIN is untouched');

-- 8. Using a code (pin_reset_use, as forgot-pin will) ---------------------------------------------------------------
-- Wrong tries against Nora's login (as a wrong code at Forgot PIN would leave) are cleared when her code is used.
insert into private.pin_tries (ip_hash, account_key) values ('ob-ip-9', 'staff:0b000000-2400-4000-8000-000000000008'),
  ('ob-ip-9', 'staff:0b000000-2400-4000-8000-000000000008'), ('ob-ip-9', 'staff:0b000000-2400-4000-8000-000000000009');
select is((select row(r.outcome, r.staff_id)::text from public.pin_reset_use(pg_temp.h('nora1'), 'derived-pw', null, 'ob-ip-1', false) r),
  '(ok,0b000000-2400-4000-8000-000000000008)', 'a setup code works once through the Forgot PIN reset path');
select is((select count(*)::int from private.pin_tries where account_key = 'staff:0b000000-2400-4000-8000-000000000008'), 0,
  'using it clears the wrong tries against her login');
select is((select count(*)::int from private.pin_tries where account_key = 'staff:0b000000-2400-4000-8000-000000000009'), 1,
  'and only hers');
select is((select encrypted_password from auth.users where id = '0b000000-2400-4000-8000-000000000008'), '',
  'the database stores no password: the Edge Function sets it through the admin API afterwards');
select is((select row(r.outcome, r.staff_id)::text from public.pin_reset_use(pg_temp.h('nora1'), 'derived-pw', null, 'ob-ip-1', false) r),
  '(expired,)', 'and never again');
update private.pin_reset_tokens set expires_at = now() - interval '1 second' where staff_id = '0b000000-2400-4000-8000-000000000009';
select is((select row(r.outcome, r.staff_id)::text from public.pin_reset_use(pg_temp.h('nell1'), 'derived-pw', null, 'ob-ip-2', false) r),
  '(expired,)', 'a code past its 30 minutes is refused');
select is((select row(r.outcome, r.staff_id)::text from public.pin_reset_use(pg_temp.h('rosie1'), 'derived-pw', null, 'ob-ip-2', false) r),
  '(expired,)', 'a replaced code is refused');
select is(pg_temp.issue('0b000000-2400-4000-8000-000000000002', '0b000000-2400-4000-8000-000000000013', pg_temp.h('fay1')), 'ok', 'a code for Fay');
update public.staff set active = false where id = '0b000000-2400-4000-8000-000000000013';
select is((select row(r.outcome, r.staff_id)::text from public.pin_reset_use(pg_temp.h('fay1'), 'derived-pw', null, 'ob-ip-3', false) r),
  '(expired,)', 'a code for a login turned off since is refused');
select is((select count(*)::int from private.pin_tries where ip_hash in ('ob-ip-1', 'ob-ip-2', 'ob-ip-3')), 4,
  'every refused code counts as a wrong try for its address');

-- Turning a login off cancels their setup code (and reset links), so it can't be used once they are back on.
select is(pg_temp.try_as('0b000000-2400-4000-8000-000000000002',
  $$select public.set_staff_active('0b000000-2400-4000-8000-000000000004', false)$$), 'ok', 'a manager turns Rosie off');
select is((select count(*)::int from private.pin_reset_tokens where staff_id = '0b000000-2400-4000-8000-000000000004'), 0,
  'her setup code is gone');
select is(pg_temp.try_as('0b000000-2400-4000-8000-000000000002',
  $$select public.set_staff_active('0b000000-2400-4000-8000-000000000004', true)$$), 'ok', 'and back on');
select is((select row(r.outcome, r.staff_id)::text from public.pin_reset_use(pg_temp.h('rosie2'), 'derived-pw', null, 'ob-ip-4', false) r),
  '(expired,)', 'so the old code no longer works');
select is(pg_temp.try_as('0b000000-2400-4000-8000-000000000002',
  $$select public.set_staff_active('0b000000-2400-4000-8000-000000000003', true)$$),
  'P0001: Only a general manager can change or appoint managers.', 'a refused turn-on is just refused');

-- 9. After the codes: Not set up still follows passwords of their own (Phase 27), not PINs ------------------------------
select is(pg_temp.not_set_up('{"sub":"0b000000-2400-4000-8000-000000000007","role":"authenticated"}'),
  'Fay,Gina,Max,Mia,Nell,Neo,Nora,Rhea,Rosie,Sid,Ted,Una', 'a setup code doesn''t change who is Not set up; the admins never are');

select * from finish();
rollback;
