-- Emailed one-time sign-in code (docs/handoffs/email-code-sign-in.md). pgTAP, run against the local stack only (never
-- live), all inside one transaction that is rolled back. Run with `supabase test db`, or:
--   docker exec -i supabase_db_groomers-bay psql -U postgres -v ON_ERROR_STOP=1 -f - < supabase/tests/sign_in_code.test.sql
-- The hashes here stand in for the Edge Function's keyed hashes: 'eh:' plus the trimmed, lower-case email.
begin;
create extension if not exists pgtap with schema extensions;
set search_path to extensions, public;
select no_plan();
-- Phase 27 (review fix A4) took issue_setup_code from signed-in callers; the checks below still prove its rules, so
-- this test gives the right back for itself (rolled back with everything else).
grant execute on function public.issue_setup_code(uuid, text) to authenticated;

-- Start from empty limits, so rows left on the local stack don't count.
delete from private.pin_reset_requests;
delete from private.pin_reset_tokens;
delete from private.pin_tries;
delete from private.pin_ok;

-- Ask for a code: the reply as (outcome,email,alarm).
create function pg_temp.req(p_email text, p_ip text, p_code text, p_unknown boolean default false) returns text language sql as $$
  select row(r.outcome, r.email, r.alarm)::text
  from public.sign_in_code_request(p_email, 'eh:' || lower(trim(p_email)), p_ip, p_unknown, p_code) r $$;
-- Ask for a Forgot PIN link, for the shared limits.
create function pg_temp.link(p_email text, p_ip text, p_unknown boolean default false) returns text language sql as $$
  select row(r.outcome, r.email, r.alarm)::text
  from public.pin_reset_request(p_email, 'eh:' || lower(trim(p_email)), p_ip, p_unknown, 'tok:' || gen_random_uuid()) r $$;
-- Use a code: the reply as (outcome,email,staff_id).
create function pg_temp.use(p_email text, p_code text, p_ip text, p_unknown boolean default false) returns text language sql as $$
  select row(r.outcome, r.email, r.staff_id)::text
  from public.sign_in_code_use(p_email, 'eh:' || lower(trim(p_email)), p_code, p_ip, p_unknown) r $$;

insert into auth.users (id, email, created_at, banned_until) values
  ('c0de0000-0000-4000-8000-000000000001', 'tcanna@groomersbay.test', now(), null),
  ('c0de0000-0000-4000-8000-000000000002', 'tcben@groomersbay.test', now(), null),
  ('c0de0000-0000-4000-8000-000000000003', 'tccara@groomersbay.test', now(), now() + interval '1 day'),
  ('c0de0000-0000-4000-8000-000000000004', 'tckp@groomersbay.test', now(), null),
  ('c0de0000-0000-4000-8000-000000000005', 'tcdan@groomersbay.test', now(), null),
  ('c0de0000-0000-4000-8000-000000000006', 'tcgee@groomersbay.test', now(), null),
  ('c0de0000-0000-4000-8000-000000000007', 'tceve@groomersbay.test', now(), null),
  ('c0de0000-0000-4000-8000-000000000008', 'tcfay@groomersbay.test', now(), null),
  ('c0de0000-0000-4000-8000-000000000009', 'tchana@groomersbay.test', now(), null),
  ('c0de0000-0000-4000-8000-000000000010', 'tcivy@groomersbay.test', now(), null),
  ('c0de0000-0000-4000-8000-000000000011', 'tcjo@groomersbay.test', now(), null),
  ('c0de0000-0000-4000-8000-000000000012', 'tckim@groomersbay.test', now(), null),
  ('c0de0000-0000-4000-8000-000000000013', 'tclee@groomersbay.test', now(), null),
  ('c0de0000-0000-4000-8000-000000000014', 'tcmo@groomersbay.test', now(), null),
  ('c0de0000-0000-4000-8000-000000000015', 'tcnia@groomersbay.test', now(), null),
  ('c0de0000-0000-4000-8000-000000000016', 'tcoli@groomersbay.test', now(), null),
  ('c0de0000-0000-4000-8000-000000000017', 'tcpat@groomersbay.test', now(), null),
  ('c0de0000-0000-4000-8000-000000000018', 'tcquin@groomersbay.test', now(), null),
  ('c0de0000-0000-4000-8000-000000000019', 'tcrua@groomersbay.test', now(), null),
  ('c0de0000-0000-4000-8000-000000000020', 'tcsam@groomersbay.test', now(), null),
  ('c0de0000-0000-4000-8000-000000000021', 'tctui@groomersbay.test', now(), null);
-- Sam's login is deleted.
update auth.users set deleted_at = now() where id = 'c0de0000-0000-4000-8000-000000000020';
insert into public.staff (id, login, name, role, rank, active) values
  ('c0de0000-0000-4000-8000-000000000001', 'tcanna', 'Anna', 'groomer', 0, true),
  ('c0de0000-0000-4000-8000-000000000002', 'tcben', 'Ben', 'groomer', 0, false),
  ('c0de0000-0000-4000-8000-000000000003', 'tccara', 'Cara', 'sales', 1, true),
  ('c0de0000-0000-4000-8000-000000000004', 'tckp', 'Kp', 'admin', 4, true),
  ('c0de0000-0000-4000-8000-000000000005', 'tcdan', 'Dan', 'groomer', 0, true),
  ('c0de0000-0000-4000-8000-000000000006', 'tcgee', 'Gee', 'gm', 3, true),
  ('c0de0000-0000-4000-8000-000000000007', 'tceve', 'Eve', 'manager', 2, true),
  ('c0de0000-0000-4000-8000-000000000008', 'tcfay', 'Fay', 'groomer', 0, true),
  ('c0de0000-0000-4000-8000-000000000009', 'tchana', 'Hana', 'groomer', 0, true),
  ('c0de0000-0000-4000-8000-000000000010', 'tcivy', 'Ivy', 'groomer', 0, true),
  ('c0de0000-0000-4000-8000-000000000011', 'tcjo', 'Jo', 'groomer', 0, true),
  ('c0de0000-0000-4000-8000-000000000012', 'tckim', 'Kim', 'groomer', 0, true),
  ('c0de0000-0000-4000-8000-000000000013', 'tclee', 'Lee', 'groomer', 0, true),
  ('c0de0000-0000-4000-8000-000000000014', 'tcmo', 'Mo', 'groomer', 0, true),
  ('c0de0000-0000-4000-8000-000000000015', 'tcnia', 'Nia', 'groomer', 0, true),
  ('c0de0000-0000-4000-8000-000000000016', 'tcoli', 'Oli', 'groomer', 0, true),
  ('c0de0000-0000-4000-8000-000000000017', 'tcpat', 'Pat', 'groomer', 0, true),
  ('c0de0000-0000-4000-8000-000000000018', 'tcquin', 'Quin', 'groomer', 0, true),
  ('c0de0000-0000-4000-8000-000000000019', 'tcrua', 'Rua', 'groomer', 0, true),
  ('c0de0000-0000-4000-8000-000000000020', 'tcsam', 'Sam', 'groomer', 0, true),
  ('c0de0000-0000-4000-8000-000000000021', 'tctui', 'Tui', 'groomer', 0, true);
-- Dan has no work email. The admin's is set by SQL (the app can't). Gee changed his own a moment ago.
insert into public.staff_emails (staff_id, work_email, self_set_at)
select ('c0de0000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid, e || '@yard.test', case when e = 'gee' then now() end
from (values (1, 'anna'), (2, 'ben'), (3, 'cara'), (4, 'kp'), (6, 'gee'), (7, 'eve'), (8, 'fay'), (9, 'hana'), (10, 'ivy'),
             (11, 'jo'), (12, 'kim'), (13, 'lee'), (14, 'mo'), (15, 'nia'), (16, 'oli'), (17, 'pat'), (18, 'quin'),
             (19, 'rua'), (20, 'sam'), (21, 'tui')) v (n, e);

-- 1. Asking for a code -----------------------------------------------------------------------------------------------
select is(pg_temp.req(' Anna@Yard.test ', 'ip-a', 'code-a1'), '(send,anna@yard.test,f)', 'a known work email gets a code, sent to the email as stored');
select is((select row(c.code_hash, c.email_hash, c.ip_hash, c.expires_at = now() + interval '10 minutes', c.tries)::text
           from private.sign_in_codes c where c.staff_id = 'c0de0000-0000-4000-8000-000000000001'),
  '(code-a1,eh:anna@yard.test,ip-a,t,0)', 'only the hashes are stored, for 10 minutes');
select is(pg_temp.req('nobody@yard.test', 'ip-b', 'code-x'), '(none,,f)', 'an unknown email gets none');
select is(pg_temp.req('ben@yard.test', 'ip-b', 'code-x'), '(none,,f)', 'a turned-off login gets none');
select is(pg_temp.req('cara@yard.test', 'ip-b', 'code-x'), '(none,,f)', 'a banned login gets none');
select is(pg_temp.req('kp@yard.test', 'ip-c', 'code-x'), '(none,,f)', 'an admin given a work email by SQL gets none');
select is(pg_temp.req('dan@yard.test', 'ip-c', 'code-x'), '(none,,f)', 'a login with no work email gets none');
select is(pg_temp.req('gee@yard.test', 'ip-c', 'code-x'), '(none,,f)', 'a general manager''s own new email gets none for 24 hours');
select is((select count(*)::int from private.sign_in_codes where code_hash = 'code-x'), 0, 'nothing is stored for any of them');
select is((select count(*)::int from private.pin_reset_requests where ip_hash in ('ip-b', 'ip-c') and outcome = 'none'), 6,
  'each is counted against the shared budget');
select is(pg_temp.req('anna@yard.test', 'ip-a', 'code-a2'), '(send,anna@yard.test,f)', 'from the same address a new code is sent');
select is((select string_agg(code_hash, ',') from private.sign_in_codes where staff_id = 'c0de0000-0000-4000-8000-000000000001'),
  'code-a2', 'and replaces the old one');
select is(pg_temp.req('anna@yard.test', 'ip-d', 'code-a3'), '(none,,f)', 'from another address, while a code is live, none');
select is((select code_hash from private.sign_in_codes where staff_id = 'c0de0000-0000-4000-8000-000000000001'),
  'code-a2', 'and the live code is untouched');

-- 2. Using a code ----------------------------------------------------------------------------------------------------
select is(pg_temp.use('anna@yard.test', 'code-a1', 'ip-u1'), '(wrong,,)', 'the replaced code is wrong');
select is(pg_temp.use('anna@yard.test', 'code-a2', 'ip-u1'), '(ok,tcanna@groomersbay.test,c0de0000-0000-4000-8000-000000000001)',
  'the right code signs in, with the login''s auth email');
select ok(not exists (select 1 from private.pin_ok where ip_hash = 'ip-u1'),
  'a code sign-in doesn''t make the address trusted (only PIN sign-ins do)');
select is((select string_agg(row(l.staff_id, l.target_staff_id)::text, ',') from public.task_log l where l.action::text = 'code_sign_in'),
  '(c0de0000-0000-4000-8000-000000000001,c0de0000-0000-4000-8000-000000000001)',
  'the sign-in is logged as the person''s own code_sign_in, and the wrong tries before it aren''t');
select is((select count(*)::int from private.sign_in_codes where staff_id = 'c0de0000-0000-4000-8000-000000000001'), 0, 'the code is used up');
select is(pg_temp.use('anna@yard.test', 'code-a2', 'ip-u1'), '(wrong,,)', 'a second use is wrong');

select is(pg_temp.req('fay@yard.test', 'ip-e', 'code-f1'), '(send,fay@yard.test,f)', 'Fay gets a code');
select is(pg_temp.use('fay@yard.test', 'nope', 'ip-u2'), '(wrong,,)', 'wrong try ' || n) from generate_series(1, 2) n;
select is((select tries from private.sign_in_codes where staff_id = 'c0de0000-0000-4000-8000-000000000008'), 2, 'wrong tries are counted on the code');
select is(pg_temp.use('fay@yard.test', 'nope', 'ip-u2'), '(wrong,,)', 'wrong try 3');
select is((select count(*)::int from private.sign_in_codes where staff_id = 'c0de0000-0000-4000-8000-000000000008'), 0, 'the 3rd wrong try kills the code');
select is(pg_temp.use('fay@yard.test', 'code-f1', 'ip-u2'), '(wrong,,)', 'so the right code is then wrong');

select is(pg_temp.req('fay@yard.test', 'ip-e', 'code-f2'), '(send,fay@yard.test,f)', 'Fay gets another');
update private.sign_in_codes set expires_at = now() - interval '1 second' where staff_id = 'c0de0000-0000-4000-8000-000000000008';
select is(pg_temp.use('fay@yard.test', 'code-f2', 'ip-u3'), '(wrong,,)', 'an expired code is wrong');
select is(pg_temp.req('fay@yard.test', 'ip-e2', 'code-f3'), '(send,fay@yard.test,f)', 'once it has expired, another address gets a code');

select is(pg_temp.req('oli@yard.test', 'ip-o', 'code-o1'), '(send,oli@yard.test,f)', 'Oli gets a code');
select is(pg_temp.use('oli@yard.test', 'nope', 'ip-u7'), '(wrong,,)', 'Oli wrong try ' || n) from generate_series(1, 2) n;
select is(pg_temp.req('oli@yard.test', 'ip-o', 'code-o2'), '(send,oli@yard.test,f)', 'after 2 wrong tries Oli asks again from the same address');
select is((select row(code_hash, tries)::text from private.sign_in_codes where staff_id = 'c0de0000-0000-4000-8000-000000000016'),
  '(code-o2,0)', 'the replacement starts with no wrong tries');

insert into private.sign_in_codes (staff_id, code_hash, email_hash, ip_hash, expires_at) values
  ('c0de0000-0000-4000-8000-000000000003', 'code-cara', 'eh:cara@yard.test', 'ip-c', now() + interval '10 minutes'),
  ('c0de0000-0000-4000-8000-000000000020', 'code-sam', 'eh:sam@yard.test', 'ip-c', now() + interval '10 minutes');
select is(pg_temp.use('cara@yard.test', 'code-cara', 'ip-u8'), '(wrong,,)', 'a banned login''s code (made by SQL) is wrong');
select is(pg_temp.use('sam@yard.test', 'code-sam', 'ip-u8'), '(wrong,,)', 'a deleted login''s code (made by SQL) is wrong');

select is(pg_temp.req('hana@yard.test', 'ip-f', 'code-h1'), '(send,hana@yard.test,f)', 'Hana gets a code');
update public.staff set active = false where id = 'c0de0000-0000-4000-8000-000000000009';
select is(pg_temp.use('hana@yard.test', 'code-h1', 'ip-u3'), '(wrong,,)', 'turned off after the send: wrong');

select is(pg_temp.req('eve@yard.test', 'ip-g', 'code-e1'), '(send,eve@yard.test,f)', 'Eve gets a code');
update public.staff_emails set work_email = 'eve2@yard.test' where staff_id = 'c0de0000-0000-4000-8000-000000000007';
select is(pg_temp.use('eve@yard.test', 'code-e1', 'ip-u3'), '(wrong,,)', 'work email changed: the old address is wrong');
select is(pg_temp.use('eve2@yard.test', 'code-e1', 'ip-u3'), '(wrong,,)', 'work email changed: the new address is wrong');
select is(pg_temp.req('eve2@yard.test', 'ip-g2', 'code-e2'), '(send,eve2@yard.test,f)',
  'work email changed: the new email gets a code from another address (the old email''s code doesn''t block it)');

insert into private.sign_in_codes (staff_id, code_hash, email_hash, ip_hash, expires_at)
values ('c0de0000-0000-4000-8000-000000000004', 'code-kp', 'eh:kp@yard.test', 'ip-c', now() + interval '10 minutes');
select is(pg_temp.use('kp@yard.test', 'code-kp', 'ip-u6'), '(wrong,,)', 'an admin''s code (made by SQL) is wrong');

-- The address limits, shared with PIN tries: 5 wrong in 15 minutes, 3 for the unknown-address bucket.
select is(pg_temp.req('ivy@yard.test', 'ip-h', 'code-i1'), '(send,ivy@yard.test,f)', 'Ivy gets a code');
select is(pg_temp.use('nobody@yard.test', 'x', 'ip-u4'), '(wrong,,)', 'wrong try ' || n || ' from one address') from generate_series(1, 5) n;
select is(pg_temp.use('ivy@yard.test', 'code-i1', 'ip-u4'), '(too_many,,)', 'after 5 wrong tries the address gets too_many, even with the right code');
select is(pg_temp.use('nobody@yard.test', 'x', 'ip-shared', true), '(wrong,,)', 'wrong try ' || n || ' from the unknown bucket') from generate_series(1, 3) n;
select is(pg_temp.use('ivy@yard.test', 'code-i1', 'ip-shared', true), '(too_many,,)', 'the unknown bucket gets too_many after 3');
select is((select tries from private.sign_in_codes where staff_id = 'c0de0000-0000-4000-8000-000000000010'), 0, 'too_many isn''t counted on the code');
select is(pg_temp.use('ivy@yard.test', 'code-i1', 'ip-u5'), '(ok,tcivy@groomersbay.test,c0de0000-0000-4000-8000-000000000010)',
  'the code still works from another address');

-- 3. Limits shared with Forgot PIN -----------------------------------------------------------------------------------
select is(pg_temp.link('jo@yard.test', 'ip-j1'), '(send,jo@yard.test,f)', 'Jo asks for a reset link');
select is(pg_temp.req('jo@yard.test', 'ip-j2', 'code-j1'), '(send,jo@yard.test,f)', 'then a code');
select is(pg_temp.link('jo@yard.test', 'ip-j3'), '(none,,f)', 'then a link from a third address (none: a live link)');
select is(pg_temp.req('jo@yard.test', 'ip-j1', 'code-j2'), '(too_many,,f)', 'the 4th request on one email in an hour, links and codes together, is too_many');

select is(pg_temp.link('n' || n || '@nowhere.test', 'ip-k'), '(none,,f)', 'link request ' || n || ' from one address') from generate_series(1, 3) n;
select is(pg_temp.req('n' || n || '@nowhere.test', 'ip-k', 'code-x'), '(none,,f)', 'code request ' || n || ' from one address') from generate_series(4, 5) n;
select is(pg_temp.req('kim@yard.test', 'ip-k', 'code-k1'), '(too_many,,f)', 'the 6th request from one address, links and codes together, is too_many');
select is(pg_temp.link('kim@yard.test', 'ip-k'), '(too_many,,f)', 'for a link too');
select is(pg_temp.link('n6@nowhere.test', 'ip-s2', true), '(none,,f)', 'unknown bucket: a link');
select is(pg_temp.req('n7@nowhere.test', 'ip-s2', 'code-x', true), '(none,,f)', 'unknown bucket: a code');
select is(pg_temp.link('n8@nowhere.test', 'ip-s2', true), '(none,,f)', 'unknown bucket: a link');
select is(pg_temp.req('kim@yard.test', 'ip-s2', 'code-k1', true), '(too_many,,f)', 'the unknown bucket gets too_many after 3');
select is(pg_temp.req('kim@yard.test', 'ip-k2', 'code-k1'), '(send,kim@yard.test,f)', 'Kim still gets a code from another address');

-- 3 sent a day to one email, except from a trusted address.
select is(pg_temp.link('lee@yard.test', 'ip-l1'), '(send,lee@yard.test,f)', 'Lee: a link');
select is(pg_temp.req('lee@yard.test', 'ip-l1', 'code-l1'), '(send,lee@yard.test,f)', 'Lee: a code');
select is(pg_temp.link('lee@yard.test', 'ip-l1'), '(send,lee@yard.test,f)', 'Lee: another link');
update private.pin_reset_requests set at = now() - interval '2 hours' where email_hash = 'eh:lee@yard.test';
select is(pg_temp.req('lee@yard.test', 'ip-l2', 'code-l2'), '(too_many,,f)', 'a 4th send in a day from an untrusted address is too_many');
insert into private.pin_ok (ip_hash, staff_id) values
  ('ip-l1', 'c0de0000-0000-4000-8000-000000000011'), ('ip-l1', 'c0de0000-0000-4000-8000-000000000012');
select is(pg_temp.req('lee@yard.test', 'ip-l1', 'code-l3'), '(send,lee@yard.test,f)', 'but allowed from a trusted address');

-- The shop's 50 sent a day, links and codes together, with the alarm once.
insert into private.pin_reset_requests (ip_hash, email_hash, outcome)
select 'ip-fill-' || g, 'eh-fill-' || g, 'send'
from generate_series(1, 49 - (select count(*)::int from private.pin_reset_requests where outcome = 'send' and at > now() - interval '1 day')) g;
select is(pg_temp.link('mo@yard.test', 'ip-m1'), '(send,mo@yard.test,f)', 'the 50th send of the day is a link');
select is(pg_temp.req('nia@yard.test', 'ip-m2', 'code-n1'), '(capped,,t)', 'then a code is capped, with the alarm');
select is(pg_temp.link('nia@yard.test', 'ip-m3'), '(capped,,f)', 'then a link is capped, no second alarm');
select is(pg_temp.req('mo@yard.test', 'ip-m4', 'code-m1'), '(capped,,f)', 'then a code is capped, no second alarm');
select is((select count(*)::int from private.sign_in_codes where staff_id in
  ('c0de0000-0000-4000-8000-000000000014', 'c0de0000-0000-4000-8000-000000000015')), 0, 'no capped code is stored');

-- 4. Bad calls and grants --------------------------------------------------------------------------------------------
select throws_ok($$select * from public.sign_in_code_request('a@yard.test', null, 'ip', false, 'c')$$, '22023', null, 'request refuses a null email hash');
select throws_ok($$select * from public.sign_in_code_request('a@yard.test', 'e', null, false, 'c')$$, '22023', null, 'request refuses a null address hash');
select throws_ok($$select * from public.sign_in_code_request('a@yard.test', 'e', 'ip', false, null)$$, '22023', null, 'request refuses a null code hash');
select throws_ok($$select * from public.sign_in_code_use('a@yard.test', null, 'c', 'ip', false)$$, '22023', null, 'use refuses a null email hash');
select throws_ok($$select * from public.sign_in_code_use('a@yard.test', 'e', null, 'ip', false)$$, '22023', null, 'use refuses a null code hash');
select throws_ok($$select * from public.sign_in_code_use('a@yard.test', 'e', 'c', null, false)$$, '22023', null, 'use refuses a null address hash');
-- authenticated gets execute on a new public function by default, so this one fails without the revoke. (anon, PUBLIC
-- and service_role aren't checked: the defaults already decide those, so such a check couldn't fail.)
select ok(not has_function_privilege('authenticated', f, 'execute'), 'authenticated can''t execute ' || f)
from (values ('public.sign_in_code_request(text,text,text,boolean,text)'), ('public.sign_in_code_use(text,text,text,text,boolean)')) w (f);
select ok(p.prosecdef and p.proconfig @> array['search_path=""'], p.oid::regprocedure || ' is security definer with an empty search_path')
from pg_proc p
where p.oid in ('public.sign_in_code_request(text,text,text,boolean,text)'::regprocedure, 'public.sign_in_code_use(text,text,text,text,boolean)'::regprocedure);
select ok(not has_table_privilege(r, 'private.sign_in_codes', p), r || ' can''t ' || p || ' the codes')
from (values ('anon'), ('authenticated')) v (r), (values ('select'), ('insert'), ('update'), ('delete')) w (p);
select ok((select relrowsecurity from pg_class where oid = 'private.sign_in_codes'::regclass), 'the codes table has row-level security');

-- 5. Clean-up steps cancel open codes --------------------------------------------------------------------------------
-- The codes are made by SQL here: the shop's daily cap is used up above.
insert into private.sign_in_codes (staff_id, code_hash, email_hash, ip_hash, expires_at)
select ('c0de0000-0000-4000-8000-0000000000' || n)::uuid, 'code-cl', 'eh:' || e || '@yard.test', 'ip-cl', now() + interval '10 minutes'
from (values (17, 'pat'), (18, 'quin'), (19, 'rua'), (21, 'tui')) v (n, e);
-- Runs p_sql as Gee (a general manager), through the authenticated role like the API does: 'ok', or the refusal.
create function pg_temp.as_gee(p_sql text) returns text language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', 'c0de0000-0000-4000-8000-000000000006', 'role', 'authenticated')::text, true);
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
create function pg_temp.has_code(p_staff uuid) returns boolean language sql as $$
  select exists (select 1 from private.sign_in_codes where staff_id = p_staff) $$;

select is(pg_temp.as_gee($$select public.set_staff_active('c0de0000-0000-4000-8000-000000000017', false)$$), 'ok', 'Gee turns Pat off');
select is(pg_temp.as_gee($$select public.set_staff_active('c0de0000-0000-4000-8000-000000000017', true)$$), 'ok', 'and on again');
select ok(not pg_temp.has_code('c0de0000-0000-4000-8000-000000000017'), 'turning a login off and on again cancels its code');
select is(pg_temp.use('pat@yard.test', 'code-cl', 'ip-cl1'), '(wrong,,)', 'so it no longer signs in');

select is(pg_temp.as_gee($$select public.set_work_email('c0de0000-0000-4000-8000-000000000018', 'quin2@yard.test')$$), 'ok', 'Gee changes Quin''s work email');
select is(pg_temp.as_gee($$select public.set_work_email('c0de0000-0000-4000-8000-000000000018', 'quin@yard.test')$$), 'ok', 'and back');
select ok(not pg_temp.has_code('c0de0000-0000-4000-8000-000000000018'), 'changing a work email and back cancels the code');
select is(pg_temp.use('quin@yard.test', 'code-cl', 'ip-cl1'), '(wrong,,)', 'so it no longer signs in');

select is(pg_temp.as_gee($$select public.issue_setup_code('c0de0000-0000-4000-8000-000000000019', repeat('a', 64))$$), 'ok', 'Gee resets Rua''s PIN on the Staff page');
select ok(not pg_temp.has_code('c0de0000-0000-4000-8000-000000000019'), 'a PIN reset on the Staff page cancels the code');

insert into private.pin_reset_tokens (token_hash, staff_id, email_hash, expires_at, ip_hash)
values ('tok-tui', 'c0de0000-0000-4000-8000-000000000021', 'eh:tui@yard.test', now() + interval '30 minutes', 'ip-cl2');
select is((select r.outcome from public.pin_reset_use('tok-tui', 'tui-new-password', '83920571', 'ip-cl2', false) r), 'ok',
  'Tui resets their PIN with a Forgot PIN link');
select ok(not pg_temp.has_code('c0de0000-0000-4000-8000-000000000021'), 'a Forgot PIN reset cancels the code');

select * from finish();
rollback;
