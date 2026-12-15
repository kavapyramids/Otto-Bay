-- Phase 34, slice 3: password reset by emailed code, and changing your own work email by a code sent to the new
-- address (20261221000150_reset_and_own_email_enum.sql, 20261221000200_reset_and_own_email.sql,
-- docs/handoffs/phase-34.md). pgTAP, run against the local stack only (never live), all inside one transaction that is
-- rolled back. Run with `supabase test db`, or:
--   docker exec -i supabase_db_groomers-bay psql -U postgres -v ON_ERROR_STOP=1 -f - < supabase/tests/reset_and_own_email.test.sql
-- The hashes stand in for the Edge Functions' keyed hashes: 'eh:' plus the trimmed, lower-case email ('ech:' for an
-- own-email change's new address, which manage-staff hashes in its own domain); codes are plain labels (forgot-pin and
-- manage-staff hash each kind of code in its own domain).
begin;
create extension if not exists pgtap with schema extensions;
set search_path to extensions, public;
select no_plan();

-- Start from empty limits, so rows left on the local stack don't count.
delete from private.pin_reset_requests;
delete from private.pin_tries;
delete from private.pin_ok;
delete from private.sign_in_codes;
delete from private.email_changes;

create function pg_temp.id(n int) returns uuid language sql as $$
  select ('e5000000-3400-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid $$;
-- Each login's own live session (the own-email functions check it themselves).
create function pg_temp.sid(n int) returns uuid language sql as $$
  select ('5e550000-3400-4000-8000-0000000001' || lpad(n::text, 2, '0'))::uuid $$;
create function pg_temp.bf(p text) returns text language sql as $$ select extensions.crypt(p, extensions.gen_salt('bf', 4)) $$;
create function pg_temp.pw_is(n int, p text) returns boolean language sql as $$
  select extensions.crypt(p, hash) = hash from private.staff_passwords where staff_id = pg_temp.id(n) $$;
create function pg_temp.reqr(p_email text, p_ip text, p_code text) returns text language sql as $$
  select row(r.outcome, r.email, r.alarm)::text
  from public.password_reset_request(p_email, 'eh:' || lower(trim(p_email)), p_ip, false, p_code) r $$;
create function pg_temp.reqs(p_email text, p_ip text, p_code text) returns text language sql as $$
  select row(r.outcome, r.email, r.alarm)::text
  from public.sign_in_code_request(p_email, 'eh:' || lower(trim(p_email)), p_ip, false, p_code) r $$;
create function pg_temp.reset(p_email text, p_code text, p_new text, p_ip text) returns text language sql as $$
  select row(r.outcome, r.email, r.staff_id)::text
  from public.password_reset_use(p_email, 'eh:' || lower(trim(p_email)), p_code, p_new, p_ip, false) r $$;
create function pg_temp.usesign(p_email text, p_code text, p_ip text) returns text language sql as $$
  select row(r.outcome, r.email, r.staff_id)::text
  from public.sign_in_code_use(p_email, 'eh:' || lower(trim(p_email)), p_code, p_ip, false) r $$;
create function pg_temp.ok_row(n int) returns text language sql as $$
  select format('(ok,rp%s@groomersbay.test,%s)', lpad(n::text, 2, '0'), pg_temp.id(n)) $$;
-- Ask for an own-email code: (outcome,email,alarm), or 'SQLSTATE: message' when refused with words.
create function pg_temp.ecr(n int, p_secret text, p_email text, p_code text, p_ip text) returns text language plpgsql as $$
declare
  v text;
begin
  select row(r.outcome, r.email, r.alarm)::text into v
  from public.email_change_request(pg_temp.id(n), pg_temp.sid(n), p_secret, p_email, 'ech:' || lower(trim(p_email)), p_code, p_ip, false) r;
  return v;
exception when others then
  return sqlstate || ': ' || sqlerrm;
end $$;
create function pg_temp.ecc(n int, p_session uuid, p_code text, p_ip text) returns text language sql as $$
  select row(r.outcome, r.old_email, r.new_email)::text
  from public.email_change_confirm(pg_temp.id(n), p_session, p_code, p_ip, false) r $$;
-- Runs p_sql as login n, through the authenticated role like the API does: 'ok', or 'SQLSTATE: message'.
create function pg_temp.as_(n int, p_sql text) returns text language plpgsql as $$
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', pg_temp.id(n), 'role', 'authenticated')::text, true);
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
create function pg_temp.count_as(n int, p_sql text) returns int language plpgsql as $$
declare
  v int;
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', pg_temp.id(n), 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  execute p_sql into v;
  execute 'reset role';
  return v;
end $$;

-- Test logins: 01 Gina (gm), 02 Tracy (manager), 03 Nate (team manager, new cars), 04 Rosie (groomer, with a PIN),
-- 05 Sid (sales, a first-time password only: Not set up), 06 Ned (groomer, turned off), 07 Kp (admin, an email and
-- password set by SQL), 08 Dan (groomer, no work email), 09 Cara (sales, banned), 10 Hana (groomer, no password at all),
-- 11 Ivy, 12 Jo, 13 Lee, 14 Mo, 16 Oli, 17 Quin, 18 Rua (groomers), 15 Pat (sales), 19 Tui (groomer, set her own email a
-- moment ago), 20 Una (sales, a first-time password only).
insert into auth.users (id, email, created_at, banned_until, encrypted_password, raw_app_meta_data)
select pg_temp.id(n), 'rp' || lpad(n::text, 2, '0') || '@groomersbay.test', now(),
       case when n = 9 then now() + interval '1 day' end,
       case when n = 4 then pg_temp.bf('pin-rosie') else '' end,
       case when n = 4 then '{"provider":"email","pin_hmac":true}' else '{"provider":"email"}' end::jsonb
from generate_series(1, 20) n;
insert into public.staff (id, login, name, role, rank, active, team)
select pg_temp.id(n), 'rp' || lpad(n::text, 2, '0'), name, role::public.staff_role, private.rank_for(role::public.staff_role),
       n <> 6, team::public.staff_team
from (values (1, 'Gina', 'gm', null), (2, 'Tracy', 'manager', null), (3, 'Nate', 'team_manager', 'new_cars'),
             (4, 'Rosie', 'groomer', null), (5, 'Sid', 'sales', 'new_cars'), (6, 'Ned', 'groomer', null),
             (7, 'Kp', 'admin', null), (8, 'Dan', 'groomer', null), (9, 'Cara', 'sales', null), (10, 'Hana', 'groomer', null),
             (11, 'Ivy', 'groomer', null), (12, 'Jo', 'groomer', null), (13, 'Lee', 'groomer', null), (14, 'Mo', 'groomer', null),
             (15, 'Pat', 'sales', 'new_cars'), (16, 'Oli', 'groomer', null), (17, 'Quin', 'groomer', null),
             (18, 'Rua', 'groomer', null), (19, 'Tui', 'groomer', null), (20, 'Una', 'sales', null)) v (n, name, role, team);
insert into public.staff_emails (staff_id, work_email, self_set_at)
select pg_temp.id(n), e || '@yard.test', case when n = 19 then now() end
from (values (1, 'gina'), (2, 'tracy'), (3, 'nate'), (4, 'rosie'), (5, 'sid'), (6, 'ned'), (7, 'kp'), (9, 'cara'),
             (10, 'hana'), (11, 'ivy'), (12, 'jo'), (13, 'lee'), (14, 'mo'), (15, 'pat'), (16, 'oli'), (17, 'quin'),
             (18, 'rua'), (19, 'tui'), (20, 'una')) v (n, e);
insert into private.staff_passwords (staff_id, hash, temporary)
select pg_temp.id(n), pg_temp.bf('own-' || lower(s.name)), n in (5, 20)
from generate_series(1, 20) n join public.staff s on s.id = pg_temp.id(n)
where n not in (8, 10);
insert into auth.sessions (id, user_id, created_at) select pg_temp.sid(n), pg_temp.id(n), now() from generate_series(1, 20) n;

-- 1. Asking for a reset code ----------------------------------------------------------------------------------------
select is(pg_temp.reqr(' Rosie@Yard.test ', 'ip-r1', 'rc-r1'), '(send,rosie@yard.test,f)', 'a known work email gets a reset code');
select is((select row(c.code_hash, c.purpose, c.expires_at = now() + interval '10 minutes', c.tries)::text
           from private.sign_in_codes c where c.staff_id = pg_temp.id(4)),
  '(rc-r1,reset,t,0)', 'stored (its hash only) as a reset code, for 10 minutes');
select is(pg_temp.reqr(v.e, 'ip-n', 'rc-x'), '(none,,f)', 'the same reply, and nothing sent, for ' || v.label)
from (values ('nobody@yard.test', 'an unknown email'), ('ned@yard.test', 'a turned-off login'),
             ('cara@yard.test', 'a banned login'), ('kp@yard.test', 'the admin, even with an email set by SQL')) v (e, label);
select is((select count(*)::int from private.sign_in_codes where code_hash = 'rc-x'), 0, 'nothing is stored for any of them');
select is((select count(*)::int from private.pin_reset_requests where ip_hash = 'ip-n' and outcome = 'none'), 4,
  'each is counted against the budget, as for a sign-in code');
select is(pg_temp.reqr('sid@yard.test', 'ip-s1', 'rc-s1'), '(send,sid@yard.test,f)', 'someone Not set up (a first-time password only) gets one');
select is(pg_temp.reqr('hana@yard.test', 'ip-h1', 'rc-h1'), '(send,hana@yard.test,f)', 'and so does someone with no password at all');
select is(pg_temp.reqr('tui@yard.test', 'ip-t1', 'rc-t1'), '(none,,f)', 'a groomer''s own new email gets no reset code for 24 hours');
select is(pg_temp.reqs('tui@yard.test', 'ip-t2', 'sc-t1'), '(none,,f)', 'nor a sign-in code (the hold is for everyone now)');
update public.staff_emails set self_set_at = now() - interval '25 hours' where staff_id = pg_temp.id(19);
select is(pg_temp.reqr('tui@yard.test', 'ip-t3', 'rc-t2'), '(send,tui@yard.test,f)', 'after 24 hours it does');

-- 2. A sign-in code and a reset code never stand in for each other ----------------------------------------------------
select is(pg_temp.usesign('rosie@yard.test', 'rc-r1', 'ip-u1'), '(wrong,,)', 'a reset code never signs in, even with the same hash');
select is((select tries from private.sign_in_codes where staff_id = pg_temp.id(4)), 1, 'and it costs the code a try');
select is(pg_temp.reqs('mo@yard.test', 'ip-m1', 'sc-m1'), '(send,mo@yard.test,f)', 'Mo gets a sign-in code');
select is(pg_temp.reset('mo@yard.test', 'sc-m1', 'new-mo', 'ip-u2'), '(wrong,,)', 'a sign-in code never resets a password');
select is(pg_temp.pw_is(14, 'own-mo'), true, 'Mo''s password is unchanged');
select is(pg_temp.reqr('mo@yard.test', 'ip-m1', 'rc-m1'), '(send,mo@yard.test,f)', 'Mo asks for a reset code from the same address');
select is((select row(code_hash, purpose, tries)::text from private.sign_in_codes where staff_id = pg_temp.id(14)), '(rc-m1,reset,0)',
  'it replaces the sign-in code: one live code a person');
select is(pg_temp.reqs('mo@yard.test', 'ip-m1', 'sc-m2'), '(send,mo@yard.test,f)', 'and a sign-in code replaces it back');
select is((select purpose from private.sign_in_codes where staff_id = pg_temp.id(14)), 'sign_in', 'with its own purpose');
select is(pg_temp.usesign('mo@yard.test', 'sc-m2', 'ip-u2'), pg_temp.ok_row(14), 'which signs in');
select is(pg_temp.reqr('mo@yard.test', 'ip-m2', 'rc-m2'), '(too_many,,f)',
  'the 4th request on one email in an hour, sign-in and reset codes together, is too_many: no extra emails');
select is(pg_temp.reqr('rosie@yard.test', 'ip-r2', 'rc-r2'), '(none,,f)',
  'and a live code asked for from another address still blocks a new one');

-- 3. Using a reset code -------------------------------------------------------------------------------------------------
-- Rosie: two sessions, an unused one-time link, wrong tries on her email, her login and someone else's email.
insert into auth.sessions (id, user_id, created_at) values
  ('5e550000-3400-4000-8000-0000000000a3', pg_temp.id(4), now()), ('5e550000-3400-4000-8000-0000000000a4', pg_temp.id(4), now());
insert into auth.one_time_tokens (id, user_id, token_type, token_hash, relates_to)
values ('07700000-3400-4000-8000-000000000004', pg_temp.id(4), 'recovery_token', 'rp-otp-rosie', 'rp04@groomersbay.test');
insert into private.pin_tries (ip_hash, account_key) values
  ('ip-r9', 'eh:rosie@yard.test'), ('ip-r9', 'staff:' || pg_temp.id(4)), ('ip-r9', 'eh:other@yard.test');
create temp table rosie_pin as select encrypted_password from auth.users where id = pg_temp.id(4);
-- And a pending own-email change (made by SQL).
insert into private.email_changes (staff_id, new_email, code_hash, expires_at)
values (pg_temp.id(4), 'rosie.new@yard.test', 'ec-rosie', now() + interval '10 minutes');
select is(pg_temp.reset('rosie@yard.test', 'rc-wrong', 'new-rosie', 'ip-u3'), '(wrong,,)', 'a wrong reset code is wrong');
select is((select tries from private.sign_in_codes where staff_id = pg_temp.id(4)), 2, 'and costs a try');
select is(pg_temp.reset(' Rosie@Yard.test ', 'rc-r1', 'new-rosie', 'ip-u4'), pg_temp.ok_row(4),
  'the right code resets it, with the login''s auth email for the sign-in link');
select is((select row(p.temporary, p.hash like '$2a$10$%', p.wrong_tries, p.taken_tries, p.set_at = now())::text
           from private.staff_passwords p where p.staff_id = pg_temp.id(4)), '(f,t,0,0,t)', 'the new password is her own (bcrypt, cost 10)');
select is(pg_temp.pw_is(4, 'new-rosie'), true, 'of the secret sent');
select is((select count(*)::int from auth.sessions where user_id = pg_temp.id(4)), 0, 'every session ends (decision 7)');
select is((select count(*)::int from auth.one_time_tokens where user_id = pg_temp.id(4)), 0, 'and her unused one-time link');
select is((select count(*)::int from private.sign_in_codes where staff_id = pg_temp.id(4)), 0, 'the code is used up');
select is((select count(*)::int from private.email_changes where staff_id = pg_temp.id(4)), 0,
  'her pending own-email change goes too (security review)');
select is((select string_agg(account_key, ',') from private.pin_tries where ip_hash = 'ip-r9'), 'eh:other@yard.test',
  'the wrong tries on her email and login come off, no one else''s');
select is((select u.encrypted_password = r.encrypted_password and private.has_pin(u.encrypted_password, u.raw_app_meta_data)
           from auth.users u, rosie_pin r where u.id = pg_temp.id(4)), true, 'her PIN is kept (decision 7)');
select is((select string_agg(row(l.staff_id = pg_temp.id(4), l.target_staff_id = pg_temp.id(4))::text, ',') from public.task_log l
           where l.action::text = 'password_reset' and l.target_staff_id = pg_temp.id(4)), '(t,t)', 'logged as her own password_reset');
select is((select r.outcome from public.password_sign_in('rosie@yard.test', 'eh:rosie@yard.test', 'own-rosie', 'ip-u4', false) r), 'wrong',
  'her old password no longer works');
select is((select r.outcome from public.password_sign_in('rosie@yard.test', 'eh:rosie@yard.test', 'new-rosie', 'ip-u4b', false) r), 'ok',
  'her new one does');
select is(pg_temp.reset('rosie@yard.test', 'rc-r1', 'again', 'ip-u4'), '(wrong,,)', 'a second use is wrong');

select is(pg_temp.reset('sid@yard.test', 'rc-s1', 'new-sid', 'ip-u5'), pg_temp.ok_row(5), 'Sid, Not set up, resets with his code');
select is((select row(temporary, wrong_tries)::text from private.staff_passwords where staff_id = pg_temp.id(5)), '(f,0)',
  'his first-time password is replaced by his own');
select is(pg_temp.reset('hana@yard.test', 'rc-h1', 'new-hana', 'ip-u5'), pg_temp.ok_row(10), 'Hana, with no password, sets one');
select is(pg_temp.pw_is(10, 'new-hana'), true, 'her own');

select is(pg_temp.reqr('oli@yard.test', 'ip-o1', 'rc-o1'), '(send,oli@yard.test,f)', 'Oli gets a reset code');
update private.sign_in_codes set expires_at = now() - interval '1 second' where staff_id = pg_temp.id(16);
select is(pg_temp.reset('oli@yard.test', 'rc-o1', 'new-oli', 'ip-u6'), '(wrong,,)', 'an expired reset code is wrong');
select is(pg_temp.reqr('oli@yard.test', 'ip-o1', 'rc-o2'), '(send,oli@yard.test,f)', 'Oli asks again');
select is(pg_temp.reset('oli@yard.test', 'nope', 'new-oli', 'ip-u7'), '(wrong,,)', 'wrong try ' || n) from generate_series(1, 2) n;
select is((select tries from private.sign_in_codes where staff_id = pg_temp.id(16)), 2, 'wrong tries are counted on the code');
select is(pg_temp.reset('oli@yard.test', 'nope', 'new-oli', 'ip-u7'), '(wrong,,)', 'wrong try 3');
select is((select count(*)::int from private.sign_in_codes where staff_id = pg_temp.id(16)), 0, 'the 3rd wrong try kills the code');
select is(pg_temp.reset('oli@yard.test', 'rc-o2', 'new-oli', 'ip-u8'), '(wrong,,)', 'so the right code is then wrong');
select is(pg_temp.pw_is(16, 'own-oli'), true, 'and Oli''s password is unchanged');

select is(pg_temp.reqr('quin@yard.test', 'ip-q1', 'rc-q1'), '(send,quin@yard.test,f)', 'Quin gets a reset code');
select is(pg_temp.reset('nobody@yard.test', 'x', 'y', 'ip-u9'), '(wrong,,)', 'wrong try ' || n || ' from one address') from generate_series(1, 5) n;
select is(pg_temp.reset('quin@yard.test', 'rc-q1', 'new-quin', 'ip-u9'), '(too_many,,)',
  'after 5 wrong tries from one address, too_many, even with the right code (shared with code and PIN tries)');
select is((select tries from private.sign_in_codes where staff_id = pg_temp.id(17)), 0, 'too_many isn''t counted on the code');
update public.staff set active = false where id = pg_temp.id(17);
select is(pg_temp.reset('quin@yard.test', 'rc-q1', 'new-quin', 'ip-u10'), '(wrong,,)', 'a login turned off after the send can''t reset');
select is(pg_temp.pw_is(17, 'own-quin'), true, 'and keeps its password');
insert into private.sign_in_codes (staff_id, code_hash, email_hash, ip_hash, expires_at, purpose)
values (pg_temp.id(7), 'rc-kp', 'eh:kp@yard.test', 'ip-k', now() + interval '10 minutes', 'reset');
select is(pg_temp.reset('kp@yard.test', 'rc-kp', 'new-kp', 'ip-u11'), '(wrong,,)', 'an admin''s reset code (made by SQL) is wrong');
select is(pg_temp.pw_is(7, 'own-kp'), true, 'and the admin keeps its password');

-- 4. Asking to change your own work email -------------------------------------------------------------------------------
-- An old session of Ivy's, past its time limit (20261221000400: it is not live, as private.session_live() has it).
insert into auth.sessions (id, user_id, created_at, not_after)
values ('5e550000-3400-4000-8000-0000000000e1', pg_temp.id(11), now() - interval '2 days', now() - interval '1 second');
create temp table ask_counts as
  select (select count(*) from private.pin_tries) t, (select count(*) from private.pin_reset_requests) r;
select is(row(r.outcome, r.email, r.alarm)::text, '(wrong,,f)', 'asking with ' || v.label || ' is wrong (security review)')
from (values (null::uuid, 'no session'), (pg_temp.sid(12), 'someone else''s session'),
             ('5e550000-3400-4000-8000-0000000001ff'::uuid, 'an ended session'),
             ('5e550000-3400-4000-8000-0000000000e1'::uuid, 'her own session past its not_after')) v (s, label),
     public.email_change_request(pg_temp.id(11), v.s, 'own-ivy', 'ivy.x@yard.test', 'ech:ivy.x@yard.test', 'ec-x', 'ip-e0', false) r;
select is((select row(count(*) - a.t)::text from private.pin_tries, ask_counts a group by a.t)
          || (select row(count(*) - a.r)::text from private.pin_reset_requests, ask_counts a group by a.r), '(0)(0)',
  'and nothing is counted or stored');
select is(pg_temp.ecr(11, 'bad', 'ivy.new@yard.test', 'ec-i1', 'ip-e1'), '(wrong,,f)', 'a wrong current password is wrong');
select is((select account_key from private.pin_tries where ip_hash = 'ip-e1'), 'staff:' || pg_temp.id(11), 'counted against her login');
select is(pg_temp.ecr(11, 'own-ivy', ' Ivy.New@Yard.test ', 'ec-i1', 'ip-e1'), '(send,ivy.new@yard.test,f)',
  'with the right one a code goes to the new address, as stored clean');
select is((select row(new_email, code_hash, expires_at = now() + interval '10 minutes', tries)::text
           from private.email_changes where staff_id = pg_temp.id(11)),
  '(ivy.new@yard.test,ec-i1,t,0)', 'only the code''s hash is kept, for 10 minutes');
select is((select work_email from public.staff_emails where staff_id = pg_temp.id(11)), 'ivy@yard.test', 'her work email is unchanged until she confirms');
select is(pg_temp.ecr(11, 'own-ivy', ' IVY@yard.test ', 'ec-x', 'ip-e1'), 'P0001: That''s already your work email.', 'her own address is refused');
select is(pg_temp.ecr(11, 'own-ivy', 'not-an-email', 'ec-x', 'ip-e1'), 'P0001: That doesn''t look like an email address.', 'so is a non-address');
select is(pg_temp.ecr(20, 'own-una', 'una.new@yard.test', 'ec-x', 'ip-e1'), 'P0001: Set a password first, or ask your manager.',
  'someone with only a first-time password is refused');
select is(pg_temp.ecr(8, 'x', 'dan@yard.test', 'ec-x', 'ip-e1'), 'P0001: Set a password first, or ask your manager.', 'and so is someone with none');
select is(pg_temp.ecr(7, 'own-kp', 'kp.new@yard.test', 'ec-x', 'ip-e1'), '42501: This login is managed by KP Enterprise.', 'the admin is refused');
select is(pg_temp.ecr(6, 'own-ned', 'ned.new@yard.test', 'ec-x', 'ip-e1'), '42501: This login is turned off. Ask Tracy or RJ.',
  'and a turned-off login');
select is(pg_temp.ecr(11, 'own-ivy', 'jo@yard.test', 'ec-i2', 'ip-e1'), '(taken,jo@yard.test,f)',
  'someone else''s address: taken (the caller''s reply is the same as for send; the owner is told nothing changed)');
select is((select count(*)::int from private.email_changes where staff_id = pg_temp.id(11)), 0,
  'nothing is stored, and her pending change goes too, as a send replaces it (security review)');
select is(pg_temp.ecc(11, pg_temp.sid(11), 'ec-i1', 'ip-e1'), '(wrong,,)',
  'so her first code no longer confirms: whether it still works never shows the address is taken');
select is(pg_temp.ecr(11, 'own-ivy', 'ivy.new@yard.test', 'ec-i1', 'ip-e1'), '(send,ivy.new@yard.test,f)', 'Ivy asks again');
insert into private.pin_tries (ip_hash, account_key) select 'ip-e2', 'staff:' || pg_temp.id(12) from generate_series(1, 5);
select is(pg_temp.ecr(12, 'own-jo', 'jo.new@yard.test', 'ec-j1', 'ip-e3'), '(too_many,,f)', '5 wrong tries on her login in 15 minutes: too_many');

-- Budgets: 3 an hour and 5 a day a person, 3 a day for one new address.
select is(pg_temp.ecr(13, 'own-lee', 'lee' || n || '@yard.test', 'ec-l' || n, 'ip-e4'), format('(send,lee%s@yard.test,f)', n),
  'Lee asks for code ' || n) from generate_series(1, 3) n;
select is(pg_temp.ecr(13, 'own-lee', 'lee4@yard.test', 'ec-l4', 'ip-e4'), '(busy,,f)', 'a 4th in an hour is busy');
update private.pin_reset_requests set at = now() - interval '2 hours' where ip_hash = 'email_change:' || pg_temp.id(13);
select is(pg_temp.ecr(13, 'own-lee', 'lee' || n || '@yard.test', 'ec-l' || n, 'ip-e4'), format('(send,lee%s@yard.test,f)', n),
  'Lee asks for code ' || n || ' later that day') from generate_series(4, 5) n;
update private.pin_reset_requests set at = now() - interval '2 hours' where ip_hash = 'email_change:' || pg_temp.id(13);
select is(pg_temp.ecr(13, 'own-lee', 'lee6@yard.test', 'ec-l6', 'ip-e4'), '(busy,,f)', 'a 6th in a day is busy');
select is((select count(*)::int from private.pin_reset_requests where ip_hash = 'email_change:' || pg_temp.id(13)), 5,
  'busy isn''t counted, and the rows never use an address''s own limits');
select is(pg_temp.ecr(v.n, 'own-' || v.p, 'shared@yard.test', 'ec-sh' || v.n, 'ip-e5'), '(send,shared@yard.test,f)',
  v.p || ' asks for shared@yard.test') from (values (1, 'gina'), (2, 'tracy'), (3, 'nate')) v (n, p);
select is(pg_temp.ecr(15, 'own-pat', 'shared@yard.test', 'ec-sh15', 'ip-e5'), '(busy,,f)', 'a 4th ask in a day for one new address is busy');

-- 5. Confirming with the code ---------------------------------------------------------------------------------------------
insert into auth.sessions (id, user_id, created_at) values
  ('5e550000-3400-4000-8000-0000000000a1', pg_temp.id(11), now()), ('5e550000-3400-4000-8000-0000000000a2', pg_temp.id(11), now());
insert into auth.one_time_tokens (id, user_id, token_type, token_hash, relates_to)
values ('07700000-3400-4000-8000-000000000011', pg_temp.id(11), 'recovery_token', 'rp-otp-ivy', 'rp11@groomersbay.test');
insert into private.sign_in_codes (staff_id, code_hash, email_hash, ip_hash, expires_at, purpose)
values (pg_temp.id(11), 'rc-ivy', 'eh:ivy@yard.test', 'ip-i', now() + interval '10 minutes', 'reset');
-- Nate's pending change is to the same address (made by SQL).
update private.email_changes set new_email = 'ivy.new@yard.test' where staff_id = pg_temp.id(3);
select is(pg_temp.ecc(1, pg_temp.sid(1), 'bad', 'ip-c1'), '(wrong,,)', 'Gina''s wrong code ' || n) from generate_series(1, 2) n;
select is((select tries from private.email_changes where staff_id = pg_temp.id(1)), 2, 'wrong codes are counted on her change');
select is((select count(*)::int from private.pin_tries where account_key = 'staff:' || pg_temp.id(1)), 2, 'and against her login');
select is(pg_temp.ecc(1, pg_temp.sid(1), 'bad', 'ip-c1'), '(wrong,,)', 'wrong code 3');
select is((select count(*)::int from private.email_changes where staff_id = pg_temp.id(1)), 0, 'the 3rd kills the change');
select is(pg_temp.ecc(1, pg_temp.sid(1), 'ec-sh1', 'ip-c1'), '(wrong,,)', 'so the right code is then wrong');
update private.email_changes set expires_at = now() - interval '1 second' where staff_id = pg_temp.id(2);
select is(pg_temp.ecc(2, pg_temp.sid(2), 'ec-sh2', 'ip-c2'), '(wrong,,)', 'an expired code is wrong');
select is(pg_temp.ecc(20, pg_temp.sid(20), 'ec-sh2', 'ip-c2'), '(wrong,,)', 'someone with no pending change gets the same wrong');
select is(pg_temp.ecc(11, v.s, 'ec-i1', 'ip-c3'), '(wrong,,)', 'Ivy''s right code with ' || v.label || ' is wrong (security review)')
from (values (null::uuid, 'no session'), (pg_temp.sid(12), 'someone else''s session'),
             ('5e550000-3400-4000-8000-0000000001ff'::uuid, 'an ended session'),
             ('5e550000-3400-4000-8000-0000000000e1'::uuid, 'her own session past its not_after')) v (s, label);
select is((select row(c.tries, (select count(*) from private.pin_tries t where t.ip_hash = 'ip-c3'))::text
           from private.email_changes c where c.staff_id = pg_temp.id(11)), '(0,0)', 'not counted, and her change stays');
create temp table sends as select count(*) n from private.pin_reset_requests where outcome = 'send';

select is(pg_temp.ecc(11, '5e550000-3400-4000-8000-0000000000a1', 'ec-i1', 'ip-c3'), '(ok,ivy@yard.test,ivy.new@yard.test)',
  'Ivy''s right code changes her work email, with the old address for the notice');
select is((select string_agg(row(r.ip_hash = 'email_change:' || pg_temp.id(11), r.email_hash, r.outcome)::text, ',')
           from private.pin_reset_requests r where r.email_hash = 'old_email_notice'), '(t,old_email_notice,send)',
  'the old address''s notice is counted in the shop''s 50 a day, in the email-change domain (security review)');
select is((select count(*) - s.n from private.pin_reset_requests, sends s where outcome = 'send' group by s.n), 1::bigint,
  'one send for the notice (the code''s send was counted when it was asked for)');
select is((select row(work_email, self_set_at = now())::text from public.staff_emails where staff_id = pg_temp.id(11)),
  '(ivy.new@yard.test,t)', 'the new address is stored and held for 24 hours (self_set_at)');
select is((select string_agg(id::text, ',') from auth.sessions where user_id = pg_temp.id(11)), '5e550000-3400-4000-8000-0000000000a1',
  'her other sessions end; this one stays');
select is((select count(*)::int from auth.one_time_tokens where user_id = pg_temp.id(11)), 0, 'and her unused one-time link');
select is((select count(*)::int from private.sign_in_codes where staff_id = pg_temp.id(11)), 0, 'her open code goes');
select is((select string_agg(s.name, ',' order by s.name) from private.email_changes c join public.staff s on s.id = c.staff_id),
  'Lee,Tracy', 'her change and Nate''s to the same address go; others stay');
select is((select string_agg(l.action::text, ',' order by l.action::text) from public.task_log l
           where l.staff_id = pg_temp.id(11) and l.target_staff_id = pg_temp.id(11)), 'email_changed,staff_changed',
  'logged as her own staff_changed and email_changed');
select is(pg_temp.reqs('ivy.new@yard.test', 'ip-c4', 'sc-i1'), '(none,,f)', 'no sign-in code to the new address for 24 hours');
select is(pg_temp.reqr('ivy.new@yard.test', 'ip-c5', 'rc-i1'), '(none,,f)', 'nor a reset code');
select is((select r.outcome from public.password_sign_in('ivy.new@yard.test', 'eh:ivy.new@yard.test', 'own-ivy', 'ip-c6', false) r), 'ok',
  'she signs in with her password at the new address');
select is(pg_temp.ecc(11, '5e550000-3400-4000-8000-0000000000a1', 'ec-i1', 'ip-c3'), '(wrong,,)', 'a second use is wrong');

-- Taken between the ask and the confirm: the same wrong, and the code is used up.
select is(pg_temp.ecr(15, 'own-pat', 'pat.new@yard.test', 'ec-p1', 'ip-e6'), '(send,pat.new@yard.test,f)', 'Pat asks for pat.new');
select is(pg_temp.as_(1, format('select public.set_work_email(%L, %L)', pg_temp.id(12), 'pat.new@yard.test')), 'ok',
  'meanwhile Gina gives Jo that address');
select is(pg_temp.ecc(15, pg_temp.sid(15), 'ec-p1', 'ip-c7'), '(wrong,,)', 'Pat''s right code gets the one wrong reply');
select is((select work_email from public.staff_emails where staff_id = pg_temp.id(15)), 'pat@yard.test', 'her email is unchanged');
select is((select count(*)::int from private.email_changes where staff_id = pg_temp.id(15)), 0, 'and the code is used up');
select is(pg_temp.as_(1, format('select public.set_work_email(%L, %L)', pg_temp.id(13), 'lee.boss@yard.test')), 'ok',
  'a manager sets Lee''s email');
select is((select count(*)::int from private.email_changes where staff_id = pg_temp.id(13)), 0, 'which voids her pending change');
insert into private.pin_tries (ip_hash, account_key) select 'ip-c8', 'staff:' || pg_temp.id(2) from generate_series(1, 5);
select is(pg_temp.ecc(2, pg_temp.sid(2), 'ec-sh2', 'ip-c9'), '(too_many,,)', '5 wrong tries on her login in 15 minutes: too_many');
-- A manager's Reset password voids a pending own-email change too (security review).
insert into private.email_changes (staff_id, new_email, code_hash, expires_at)
values (pg_temp.id(10), 'hana.new@yard.test', 'ec-hana', now() + interval '10 minutes');
select is(pg_temp.as_(2, format('select public.remove_password(%L, %L)', pg_temp.id(10), md5('hana') || md5('hana'))), 'ok',
  'Tracy resets Hana''s password');
select is((select count(*)::int from private.email_changes where staff_id = pg_temp.id(10)), 0, 'which voids Hana''s pending change');

-- 6. Nobody sets their own work email on the Staff page -----------------------------------------------------------------
select is(pg_temp.as_(v.n, format('select public.set_work_email(%L, %L)', pg_temp.id(v.n), 'me' || v.n || '@yard.test')),
  'P0001: Change your own work email on your Profile.', v.label || ' can''t set their own work email there')
from (values (1, 'a general manager'), (2, 'a branch manager'), (3, 'a team manager')) v (n, label);
select is(pg_temp.as_(7, format('select public.set_work_email(%L, %L)', pg_temp.id(7), 'me7@yard.test')),
  '42501: This login is managed by KP Enterprise.', 'the admin gets the admin refusal (it has no work email)');
select is(pg_temp.as_(4, format('select public.set_work_email(%L, %L)', pg_temp.id(4), 'me4@yard.test')),
  '42501: You are not allowed to do that.', 'nor a groomer');

-- 7. Who reads the new sign-in changes ------------------------------------------------------------------------------------
create temp table reads (n int, label text);
insert into reads values (4, 'a groomer'), (15, 'sales'), (3, 'a team manager'), (2, 'a branch manager');
select is(pg_temp.count_as(r.n, $$select count(*)::int from public.task_log where action::text in ('password_reset', 'email_changed')$$), 0,
  r.label || ' reads no password reset or email change')
from reads r;
select is(pg_temp.count_as(n, $$select count(*)::int from public.task_log where action::text in ('password_reset', 'email_changed')$$),
  (select count(*)::int from public.task_log where action::text in ('password_reset', 'email_changed')),
  'a general manager and the admin read them all (' || n || ')')
from unnest(array[1, 7]) n;
select ok((select count(*) from public.task_log where action::text in ('password_reset', 'email_changed')) >= 4, 'and there are some to read');

-- 7b. Asking to take a colleague's address never uses up their sign-in and reset codes (security review). Made here with
-- the colleague's own 'eh:' hash, the worst case: private.code_request leaves email-change rows out of its counts.
select is(row(r.outcome, r.email, r.alarm)::text, '(taken,pat@yard.test,f)', v.p || ' asks to take Pat''s address')
from (values (1, 'gina'), (3, 'nate'), (18, 'rua')) v (n, p),
     public.email_change_request(pg_temp.id(v.n), pg_temp.sid(v.n), 'own-' || v.p, 'pat@yard.test', 'eh:pat@yard.test', 'ec-pat' || v.n, 'ip-x' || v.n, false) r;
select is(pg_temp.reqs('pat@yard.test', 'ip-p1', 'sc-p1'), '(send,pat@yard.test,f)', 'Pat still gets a sign-in code');
select is(pg_temp.reqr('pat@yard.test', 'ip-p1', 'rc-p1'), '(send,pat@yard.test,f)', 'and a reset code');
select is(pg_temp.reqs('pat@yard.test', 'ip-p1', 'sc-p2'), '(send,pat@yard.test,f)', 'and another sign-in code: her own 3 an hour are hers');
select is((select count(*)::int from private.pin_reset_requests where email_hash = 'eh:pat@yard.test' and ip_hash like 'email_change:%' and outcome = 'send'), 3,
  'each taken notice is counted as a send, in the email-change domain');

-- 8. The shop's 50 emails a day hold for own-email codes too --------------------------------------------------------------
insert into private.pin_reset_requests (ip_hash, email_hash, outcome)
select 'ip-fill-' || g, 'eh-fill-' || g, 'send'
from generate_series(1, 49 - (select count(*)::int from private.pin_reset_requests where outcome = 'send' and at > now() - interval '1 day')) g;
select is(pg_temp.ecr(16, 'own-oli', 'oli.new@yard.test', 'ec-o1', 'ip-e7'), '(send,oli.new@yard.test,f)', 'the 50th email of the day goes');
select is(pg_temp.ecr(18, 'own-rua', 'rua.new@yard.test', 'ec-r1', 'ip-e7'), '(capped,,t)', 'then an own-email code is capped, with the alarm');
select is(pg_temp.ecr(14, 'own-mo', 'mo.new@yard.test', 'ec-m1', 'ip-e7'), '(capped,,f)', 'no second alarm');
select is((select count(*)::int from private.email_changes where staff_id in (pg_temp.id(18), pg_temp.id(14))), 0, 'nothing capped is stored');
select is(pg_temp.reqr('una@yard.test', 'ip-e8', 'rc-u1'), '(capped,,f)', 'and reset codes share the cap');

-- 9. Bad calls, grants and shapes -----------------------------------------------------------------------------------------
select throws_ok($$select * from private.code_request('other', 'a@yard.test', 'e', 'ip', false, 'c')$$, '22023', null, 'a code has a purpose');
select throws_ok($$select * from public.password_reset_use('a@yard.test', 'e', 'c', null, 'ip', false)$$, '22023', null,
  'a reset needs the new secret');
select throws_ok($$select * from public.email_change_request('e5000000-3400-4000-8000-000000000011', null, null, 'x@yard.test', 'e', 'c', 'ip', false)$$,
  '22023', null, 'an email change needs the password');
select throws_ok($$select * from public.email_change_confirm('e5000000-3400-4000-8000-000000000011', null, null, 'ip', false)$$,
  '22023', null, 'a confirm needs the code');
select throws_ok($$insert into private.sign_in_codes (staff_id, code_hash, email_hash, ip_hash, expires_at, purpose)
  values ('e5000000-3400-4000-8000-000000000012', 'c', 'e', 'ip', now(), 'other')$$, '23514', null, 'a code''s purpose is sign_in or reset');
-- These run after 20261221000400, which re-creates email_change_request and email_change_confirm: their owner, grants,
-- security definer and empty search_path must be as 20261221000200 made them.
select is(pg_get_userbyid(p.proowner)::text, 'postgres', p.oid::regprocedure || ' is still owned by postgres')
from pg_proc p
where p.oid in ('public.email_change_request(uuid,uuid,text,text,text,text,text,boolean)'::regprocedure,
                'public.email_change_confirm(uuid,uuid,text,text,boolean)'::regprocedure);
select is(has_function_privilege(r, f, 'execute'), r = 'service_role',
  r || (case when r = 'service_role' then ' can' else ' can''t' end) || ' execute ' || f)
from (values ('public'), ('anon'), ('authenticated'), ('service_role')) v (r),
     (values ('public.password_reset_request(text,text,text,boolean,text)'),
             ('public.password_reset_use(text,text,text,text,text,boolean)'),
             ('public.email_change_request(uuid,uuid,text,text,text,text,text,boolean)'),
             ('public.email_change_confirm(uuid,uuid,text,text,boolean)'),
             ('public.sign_in_code_request(text,text,text,boolean,text)'),
             ('public.sign_in_code_use(text,text,text,text,boolean)')) w (f);
select is(has_function_privilege(r, 'public.remove_password(uuid,text)', 'execute'), r = 'authenticated',
  r || (case when r = 'authenticated' then ' can' else ' can''t' end) || ' execute remove_password')
from (values ('public'), ('anon'), ('authenticated'), ('service_role')) v (r);
select ok(not has_function_privilege(r, 'private.code_request(text,text,text,text,boolean,text)', 'execute'),
  r || ' can''t execute private.code_request')
from (values ('public'), ('anon'), ('authenticated'), ('service_role')) v (r);
select ok(not has_table_privilege(r, 'private.email_changes', p), r || ' can''t ' || p || ' the email changes')
from (values ('anon'), ('authenticated'), ('service_role')) v (r), (values ('select'), ('insert'), ('update'), ('delete')) w (p);
select ok((select relrowsecurity from pg_class where oid = 'private.email_changes'::regclass), 'the email changes table has row-level security');
select ok(p.prosecdef and p.proconfig @> array['search_path=""'], p.oid::regprocedure || ' is security definer with an empty search_path')
from pg_proc p
where p.oid in ('private.code_request(text,text,text,text,boolean,text)'::regprocedure,
                'public.password_reset_request(text,text,text,boolean,text)'::regprocedure,
                'public.password_reset_use(text,text,text,text,text,boolean)'::regprocedure,
                'public.remove_password(uuid,text)'::regprocedure,
                'public.email_change_request(uuid,uuid,text,text,text,text,text,boolean)'::regprocedure,
                'public.email_change_confirm(uuid,uuid,text,text,boolean)'::regprocedure,
                'public.sign_in_code_request(text,text,text,boolean,text)'::regprocedure,
                'public.set_work_email(uuid,text)'::regprocedure);

select * from finish();
rollback;
