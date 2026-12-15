-- Phase 24: Not set up and has_pin (20261211000000_onboarding.sql, docs/handoffs/phase-24.md). The setup codes it also
-- made, and the old Forgot PIN links, are gone since Phase 34 (20261221000300_remove_reset_links.sql). pgTAP, run
-- against the local stack only (never live), all inside one transaction that is rolled back. Run with
-- `supabase test db`, or:
--   docker exec -i supabase_db_groomers-bay psql -U postgres -v ON_ERROR_STOP=1 -f - < supabase/tests/onboarding.test.sql
begin;
create extension if not exists pgtap with schema extensions;
set search_path to extensions, public;
select no_plan();

-- Start from empty limits and codes, so rows left on the local stack don't count.
delete from private.pin_reset_requests;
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

-- 1. Who can call them, and what is gone ------------------------------------------------------------------------------
select hasnt_function('public', 'issue_setup_code', array['uuid', 'text'], 'setup codes are gone (Phase 34)');
select hasnt_function('public', 'pin_reset_request', array['text', 'text', 'text', 'boolean', 'text'], 'so is asking for a Forgot PIN link');
select hasnt_function('public', 'pin_reset_use', array['text', 'text', 'text', 'text', 'boolean'], 'and using one');
select hasnt_table('private', 'pin_reset_tokens', 'and the table that held both');
select ok(not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                      where n.nspname in ('public', 'private') and p.prosrc like '%pin_reset_tokens%'),
  'no function still touches it');
select ok(not has_function_privilege('anon', 'public.staff_not_set_up()', 'execute'), 'anon cannot list who is not set up');
select ok(has_function_privilege('authenticated', 'public.staff_not_set_up()', 'execute'), 'a signed-in caller can ask (empty unless a manager)');
select ok(not has_function_privilege('authenticated', 'private.has_pin(text, jsonb)', 'execute')
  and not has_function_privilege('anon', 'private.has_pin(text, jsonb)', 'execute'), 'nobody outside the database calls has_pin');
select hasnt_function('public', 'log_pin_reset', array['uuid'], 'log_pin_reset is gone: the Staff page resets through clear_pin');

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


-- 3. Turning a login off and on still works without the links ----------------------------------------------------------
select is(pg_temp.try_as('0b000000-2400-4000-8000-000000000002',
  $$select public.set_staff_active('0b000000-2400-4000-8000-000000000004', false)$$), 'ok', 'a manager turns Rosie off');
select is(pg_temp.try_as('0b000000-2400-4000-8000-000000000002',
  $$select public.set_staff_active('0b000000-2400-4000-8000-000000000004', true)$$), 'ok', 'and back on');
select is(pg_temp.try_as('0b000000-2400-4000-8000-000000000002',
  $$select public.set_staff_active('0b000000-2400-4000-8000-000000000003', true)$$),
  'P0001: Only a general manager can change or appoint managers.', 'a refused turn-on is just refused');

select * from finish();
rollback;
