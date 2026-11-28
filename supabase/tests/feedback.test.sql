-- Phase 15: feedback. pgTAP, run against the local stack only (never live), all inside one transaction that is rolled
-- back. Run with `supabase test db`, or:
--   docker exec -i supabase_db_groomers-bay psql -U postgres -v ON_ERROR_STOP=1 -f - < supabase/tests/feedback.test.sql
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

-- The first value p_sql returns, read as that staff member.
create function pg_temp.val_as(p_who uuid, p_sql text) returns text language plpgsql as $$
declare
  v text;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_who, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  execute p_sql into v;
  execute 'reset role';
  return v;
end $$;

-- Sends feedback as p_who; 'ok' or the refusal.
create function pg_temp.send(p_who uuid, p_body text, p_anonymous boolean, p_kind text default null) returns text language sql as $$
  select pg_temp.try_as(p_who, format('select public.send_feedback(%L, %L, %L)', p_body, p_anonymous, p_kind));
$$;

create function pg_temp.fid(p_body text) returns uuid language sql as $$
  select id from public.feedback where body = p_body;
$$;

insert into auth.users (id, email, created_at) values
  ('cccccccc-1500-4000-8000-000000000001', 'fgm@groomersbay.test', now()),
  ('cccccccc-1500-4000-8000-000000000002', 'fmanager@groomersbay.test', now()),
  ('cccccccc-1500-4000-8000-000000000003', 'fsales@groomersbay.test', now()),
  ('cccccccc-1500-4000-8000-000000000004', 'fsalestwo@groomersbay.test', now()),
  ('cccccccc-1500-4000-8000-000000000005', 'freader@groomersbay.test', now()),
  ('cccccccc-1500-4000-8000-000000000006', 'fsalesthree@groomersbay.test', now()),
  ('cccccccc-1500-4000-8000-000000000007', 'fgroomer@groomersbay.test', now()),
  ('cccccccc-1500-4000-8000-000000000008', 'fsalesfour@groomersbay.test', now()),
  ('cccccccc-1500-4000-8000-000000000009', 'fadmin@groomersbay.test', now());
insert into public.staff (id, login, name, role, rank) values
  ('cccccccc-1500-4000-8000-000000000001', 'fgm', 'Gee', 'gm', 3),
  ('cccccccc-1500-4000-8000-000000000002', 'fmanager', 'Mae', 'manager', 2),
  ('cccccccc-1500-4000-8000-000000000003', 'fsales', 'Sal', 'sales', 1),
  ('cccccccc-1500-4000-8000-000000000004', 'fsalestwo', 'Sue', 'sales', 1),
  ('cccccccc-1500-4000-8000-000000000005', 'freader', 'Ed', 'groomer', 0),
  ('cccccccc-1500-4000-8000-000000000006', 'fsalesthree', 'Tom', 'sales', 1),
  ('cccccccc-1500-4000-8000-000000000007', 'fgroomer', 'Ann', 'groomer', 0),
  ('cccccccc-1500-4000-8000-000000000008', 'fsalesfour', 'Bea', 'sales', 1),
  ('cccccccc-1500-4000-8000-000000000009', 'fadmin', 'Karlos', 'admin', 4);
-- The reader flag is set only from the database, like this.
insert into private.feedback_readers (staff_id) values ('cccccccc-1500-4000-8000-000000000005');

-- 1. The tables ------------------------------------------------------------------------------------------------------
select has_table('public', 'feedback', 'public.feedback exists');
select has_table('public', 'feedback_replies', 'public.feedback_replies exists');
select has_table('private', 'feedback_readers', 'private.feedback_readers exists');
select columns_are('private', 'feedback_sends', array['staff_id', 'day', 'n'],
  'the daily counter has only who, the day and the count: no feedback id, no time');
select columns_are('private', 'feedback_readers', array['staff_id'], 'the reader flag is just the person');
select is((select count(*)::int from pg_publication_tables
           where pubname = 'supabase_realtime' and tablename in ('feedback', 'feedback_replies', 'feedback_readers', 'feedback_sends')),
  0, 'no feedback table is in the Realtime publication');

-- 2. A named send --------------------------------------------------------------------------------------------------
create temp table log_before as select count(*) as n from public.task_log;
select ok(pg_temp.val_as('cccccccc-1500-4000-8000-000000000003',
  $$select public.send_feedback('  The map is slow on my phone  ', false, 'bug')$$)::uuid = pg_temp.fid('The map is slow on my phone'),
  'a named send returns the new id');
select is((select row(staff_id, status::text, kind::text, created_on)::text from public.feedback where body = 'The map is slow on my phone'),
  row('cccccccc-1500-4000-8000-000000000003'::uuid, 'received', 'bug', (now() at time zone 'Pacific/Auckland')::date)::text,
  'it stores the sender, status Received, the type and the yard day; the text is trimmed');
select ok((select created_at is not null from public.feedback where body = 'The map is slow on my phone'), 'and the time it was sent');
select is(pg_temp.send('cccccccc-1500-4000-8000-000000000003', 'Love the new calendar', false), 'ok', 'the type can be left out');
select is((select kind from public.feedback where body = 'Love the new calendar'), null, 'and is then null');
select is(pg_temp.send('cccccccc-1500-4000-8000-000000000003', E'\n\t Tabs and new lines trimmed too \n', false), 'ok',
  'a send with tabs and new lines round it works');
select ok(pg_temp.fid('Tabs and new lines trimmed too') is not null, 'and they are trimmed off');

-- 3. An anonymous send -----------------------------------------------------------------------------------------------
select is(pg_temp.val_as('cccccccc-1500-4000-8000-000000000003',
  $$select public.send_feedback('Sal''s anonymous note', true, 'idea')$$), null, 'an anonymous send returns no id');
select is((select row(staff_id, created_at, status::text, kind::text, created_on)::text from public.feedback where body = 'Sal''s anonymous note'),
  row(null::uuid, null::timestamptz, 'received', 'idea', (now() at time zone 'Pacific/Auckland')::date)::text,
  'it stores no sender and no time, only the yard day');
select is((select count(*) from public.task_log), (select n from log_before), 'sending feedback writes no task_log row');
select is((select n from private.feedback_sends where staff_id = 'cccccccc-1500-4000-8000-000000000003'), 4,
  'the counter holds only a count for the day (named and anonymous together)');
select is(pg_temp.send('cccccccc-1500-4000-8000-000000000004', 'Sue''s named note', false), 'ok', 'Sue sends one with her name');
select is(pg_temp.send('cccccccc-1500-4000-8000-000000000004', 'Sue''s anonymous note', true), 'ok', 'and one anonymously');
select is(pg_temp.send('cccccccc-1500-4000-8000-000000000009', 'Karlos''s own note', false), 'ok', 'the admin can send feedback too');
select is(pg_temp.try_as('cccccccc-1500-4000-8000-000000000003', $$select public.send_feedback('Choose', null)$$),
  'P0001: Choose whether to send it with your name or anonymously.', 'named or anonymous must be chosen');

-- 4. Who reads what --------------------------------------------------------------------------------------------------
select is(pg_temp.val_as('cccccccc-1500-4000-8000-000000000003', 'select string_agg(body, '' | '' order by body) from public.feedback'),
  'Love the new calendar | Tabs and new lines trimmed too | The map is slow on my phone',
  'a sender reads only their own named feedback, not their own anonymous one');
select is(pg_temp.val_as('cccccccc-1500-4000-8000-000000000003', 'select string_agg(body, '' | '' order by body) from public.feedback_list'),
  'Love the new calendar | Tabs and new lines trimmed too | The map is slow on my phone', 'the same through feedback_list');
select is(pg_temp.val_as('cccccccc-1500-4000-8000-000000000004', 'select string_agg(body, '' | '' order by body) from public.feedback_list'),
  'Sue''s named note', 'another sender sees only their own');
select is(pg_temp.val_as('cccccccc-1500-4000-8000-000000000003', 'select bool_and(mine)::text from public.feedback_list'), 'true',
  'a sender''s rows are marked mine');
select is(pg_temp.val_as('cccccccc-1500-4000-8000-000000000003', 'select public.can_read_feedback()::text'), 'false', 'Sal is not a reader');
select is(pg_temp.val_as('cccccccc-1500-4000-8000-000000000002', 'select public.can_read_feedback()::text'), 'false',
  'Tracy (a manager) is not a reader');
select is(pg_temp.val_as('cccccccc-1500-4000-8000-000000000001', 'select public.can_read_feedback()::text'), 'false',
  'RJ (a general manager) is not a reader');
select is(pg_temp.val_as('cccccccc-1500-4000-8000-000000000001', 'select count(*)::text from public.feedback'), '0',
  'RJ reads no one''s feedback');
select is(pg_temp.val_as('cccccccc-1500-4000-8000-000000000009', 'select public.can_read_feedback()::text'), 'true', 'the admin is a reader');
select is(pg_temp.val_as('cccccccc-1500-4000-8000-000000000005', 'select public.can_read_feedback()::text'), 'true', 'a flagged reader is one');
select is(pg_temp.val_as('cccccccc-1500-4000-8000-000000000009', 'select count(*)::text from public.feedback_list'),
  (select count(*)::text from public.feedback), 'the admin reads all of it, anonymous too');
select is(pg_temp.val_as('cccccccc-1500-4000-8000-000000000005', 'select count(*)::text from public.feedback_list where anonymous'),
  (select count(*)::text from public.feedback where staff_id is null), 'the flagged reader reads the anonymous ones');
select is(pg_temp.val_as('cccccccc-1500-4000-8000-000000000005',
  'select string_agg(coalesce(sender_name, ''-''), '','' order by body) from public.feedback_list where body in (''Sal''''s anonymous note'', ''Sue''''s named note'', ''Karlos''''s own note'')'),
  'Karlos (KP),-,Sue', 'the inbox names named senders (the admin as Karlos (KP)) and nobody for anonymous ones');
select is(pg_temp.val_as('cccccccc-1500-4000-8000-000000000005', 'select count(*)::text from public.feedback_list where mine'), '0',
  'a reader''s inbox marks nothing as mine unless they sent it');
select is(pg_temp.try_as('cccccccc-1500-4000-8000-000000000005', 'select xmin from public.feedback'),
  '42501: permission denied for table feedback', 'nobody can read the row''s transaction number, which would hint at when it was sent');

-- 5. Replies and status: readers only --------------------------------------------------------------------------------
select is(pg_temp.try_as('cccccccc-1500-4000-8000-000000000002',
  format('select public.reply_feedback(%L, %L)', pg_temp.fid('The map is slow on my phone'), 'On it')),
  '42501: Only feedback readers can do that.', 'a non-reader can''t reply, with words people see');
select is(pg_temp.try_as('cccccccc-1500-4000-8000-000000000003',
  format('select public.reply_feedback(%L, %L)', pg_temp.fid('The map is slow on my phone'), 'Me again')),
  '42501: Only feedback readers can do that.', 'the sender can''t answer a reply');
select is(pg_temp.try_as('cccccccc-1500-4000-8000-000000000001',
  format('select public.set_feedback_status(%L, %L)', pg_temp.fid('The map is slow on my phone'), 'fixed')),
  '42501: Only feedback readers can do that.', 'a non-reader can''t set the status');
select is(pg_temp.try_as('cccccccc-1500-4000-8000-000000000009',
  format('select public.reply_feedback(%L, %L)', pg_temp.fid('The map is slow on my phone'), '  We''re looking at it.  ')), 'ok',
  'the admin replies');
select is(pg_temp.try_as('cccccccc-1500-4000-8000-000000000005',
  format('select public.reply_feedback(%L, %L)', pg_temp.fid('The map is slow on my phone'), 'Fixed, please let us know.')), 'ok',
  'the flagged reader replies');
select is((select row(body, author_id, seen_at)::text from public.feedback_replies where body like 'We''re looking%'),
  row('We''re looking at it.', 'cccccccc-1500-4000-8000-000000000009'::uuid, null::timestamptz)::text,
  'the reply is trimmed, has its author and is unseen');
select is(pg_temp.try_as('cccccccc-1500-4000-8000-000000000009',
  format('select public.reply_feedback(%L, %L)', pg_temp.fid('Sal''s anonymous note'), 'Thanks')),
  'P0001: We can''t reply to anonymous feedback.', 'a reply to anonymous feedback is refused');
select is(pg_temp.try_as('cccccccc-1500-4000-8000-000000000009',
  format('select public.reply_feedback(%L, %L)', 'cccccccc-1500-4000-8000-0000000000ff', 'Thanks')),
  'P0001: Unknown feedback.', 'a reply to feedback that doesn''t exist is refused');
select is(pg_temp.try_as('cccccccc-1500-4000-8000-000000000005',
  format('select public.set_feedback_status(%L, %L)', pg_temp.fid('The map is slow on my phone'), 'working')), 'ok',
  'the flagged reader sets Working on it');
select is((select status::text from public.feedback where body = 'The map is slow on my phone'), 'working', 'it is stored');
select is(pg_temp.try_as('cccccccc-1500-4000-8000-000000000009',
  format('select public.set_feedback_status(%L, %L)', pg_temp.fid('Sal''s anonymous note'), 'fixed')), 'ok',
  'the admin sets an anonymous row to Fixed');
select is((select status::text from public.feedback where body = 'Sal''s anonymous note'), 'fixed', 'that is stored too');
select is(pg_temp.try_as('cccccccc-1500-4000-8000-000000000009',
  format('select public.set_feedback_status(%L, %L)', pg_temp.fid('Sal''s anonymous note'), 'received')), 'ok',
  'and back to Received');
select is(pg_temp.try_as('cccccccc-1500-4000-8000-000000000009',
  format('select public.set_feedback_status(%L, %L)', pg_temp.fid('Sal''s anonymous note'), 'done')),
  'P0001: Pick Received, Working on it or Fixed.', 'an unknown status is refused');
select is(pg_temp.try_as('cccccccc-1500-4000-8000-000000000009',
  format('select public.set_feedback_status(%L, null)', pg_temp.fid('Sal''s anonymous note'))),
  'P0001: Pick Received, Working on it or Fixed.', 'a missing status is refused');
select is(pg_temp.try_as('cccccccc-1500-4000-8000-000000000009',
  format('select public.set_feedback_status(%L, %L)', 'cccccccc-1500-4000-8000-0000000000ff', 'fixed')),
  'P0001: Unknown feedback.', 'a status for feedback that doesn''t exist is refused');

-- What the sender sees of the replies: their own only, the admin named Karlos (KP).
select is(pg_temp.val_as('cccccccc-1500-4000-8000-000000000003',
  'select string_agg(author_name || '': '' || body, '' | '' order by created_at, author_name) from public.feedback_reply_list'),
  'Ed: Fixed, please let us know. | Karlos (KP): We''re looking at it.', 'the sender reads the replies, the admin''s as Karlos (KP)');
select is(pg_temp.val_as('cccccccc-1500-4000-8000-000000000003', 'select bool_and(mine)::text from public.feedback_reply_list'), 'true',
  'they are marked as replies to the sender''s own feedback');
select is(pg_temp.val_as('cccccccc-1500-4000-8000-000000000003', 'select status::text from public.feedback_list where body = ''The map is slow on my phone'''),
  'working', 'the sender sees the status');
select is(pg_temp.try_as('cccccccc-1500-4000-8000-000000000009',
  format('select public.reply_feedback(%L, %L)', pg_temp.fid('Sue''s named note'), 'Thanks Sue')), 'ok', 'the admin replies to Sue');
select is(pg_temp.val_as('cccccccc-1500-4000-8000-000000000003', 'select count(*)::text from public.feedback_replies'), '2',
  'Sal doesn''t see the reply to Sue');
select is(pg_temp.val_as('cccccccc-1500-4000-8000-000000000002', 'select count(*)::text from public.feedback_reply_list'), '0',
  'a non-reader who sent nothing sees no replies');
select is(pg_temp.val_as('cccccccc-1500-4000-8000-000000000005', 'select count(*)::text from public.feedback_reply_list'), '3',
  'a reader sees every reply');

-- 6. Seen ------------------------------------------------------------------------------------------------------------
select is(pg_temp.try_as('cccccccc-1500-4000-8000-000000000003', 'select public.mark_feedback_seen()'), 'ok', 'Sal marks his replies seen');
select is((select count(*)::int from public.feedback_replies r join public.feedback f on f.id = r.feedback_id
           where f.staff_id = 'cccccccc-1500-4000-8000-000000000003' and r.seen_at is null), 0, 'Sal''s replies are seen');
select is((select seen_at from public.feedback_replies where body = 'Thanks Sue'), null, 'Sue''s is still unseen');
select is(pg_temp.try_as('cccccccc-1500-4000-8000-000000000009', 'select public.mark_feedback_seen()'), 'ok',
  'a reader marking their own seen');
select is((select seen_at from public.feedback_replies where body = 'Thanks Sue'), null, 'touches nobody else''s');

-- 7. Text rules ------------------------------------------------------------------------------------------------------
select is(pg_temp.send('cccccccc-1500-4000-8000-000000000004', E'   \n ', false), 'P0001: Write something first.', 'blank feedback is refused');
select is(pg_temp.send('cccccccc-1500-4000-8000-000000000004', null, true), 'P0001: Write something first.', 'missing feedback is refused');
select is(pg_temp.send('cccccccc-1500-4000-8000-000000000004', repeat('a', 1001), false),
  'P0001: Keep it to 1000 characters or fewer.', 'feedback over 1000 characters is refused');
select is(pg_temp.send('cccccccc-1500-4000-8000-000000000004', '  ' || repeat('b', 1000) || '  ', false), 'ok',
  '1000 characters (after trimming) is fine');
select is(pg_temp.send('cccccccc-1500-4000-8000-000000000004', 'Kind test', false, 'dislike'),
  'P0001: Pick Bug, Idea or Like, or leave it blank.', 'an unknown type is refused');
select is(pg_temp.try_as('cccccccc-1500-4000-8000-000000000009',
  format('select public.reply_feedback(%L, %L)', pg_temp.fid('Sue''s named note'), ' ')), 'P0001: Write something first.',
  'a blank reply is refused');
select is(pg_temp.try_as('cccccccc-1500-4000-8000-000000000009',
  format('select public.reply_feedback(%L, %L)', pg_temp.fid('Sue''s named note'), repeat('c', 1001))),
  'P0001: Keep it to 1000 characters or fewer.', 'a reply over 1000 characters is refused');
select is(pg_temp.try_as('cccccccc-1500-4000-8000-000000000009',
  format('select public.reply_feedback(%L, %L)', pg_temp.fid('Sue''s named note'), repeat('c', 1000))), 'ok',
  'a 1000-character reply is fine');

-- 8. At most 10 a yard day -------------------------------------------------------------------------------------------
select is(pg_temp.send('cccccccc-1500-4000-8000-000000000006', 'Tom named ' || i, false), 'ok', 'Tom''s named send ' || i)
from generate_series(1, 10) i;
select is(pg_temp.send('cccccccc-1500-4000-8000-000000000006', 'Tom named 11', false),
  'P0001: That''s 10 for today. You can send more tomorrow.', 'the 11th named send in a day is refused');
select is(pg_temp.send('cccccccc-1500-4000-8000-000000000006', 'Tom anonymous 11', true),
  'P0001: That''s 10 for today. You can send more tomorrow.', 'and so is an anonymous one after 10 named');
select is(pg_temp.send('cccccccc-1500-4000-8000-000000000007', 'Ann anonymous ' || i, true), 'ok', 'Ann''s anonymous send ' || i)
from generate_series(1, 10) i;
select is(pg_temp.send('cccccccc-1500-4000-8000-000000000007', 'Ann anonymous 11', true),
  'P0001: That''s 10 for today. You can send more tomorrow.', 'the 11th anonymous send in a day is refused');
select is(pg_temp.send('cccccccc-1500-4000-8000-000000000008', 'Bea ' || i, i % 2 = 0), 'ok', 'Bea''s mixed send ' || i)
from generate_series(1, 10) i;
select is(pg_temp.send('cccccccc-1500-4000-8000-000000000008', 'Bea 11', true),
  'P0001: That''s 10 for today. You can send more tomorrow.', 'the 11th of a mix is refused (anonymous)');
select is(pg_temp.send('cccccccc-1500-4000-8000-000000000008', 'Bea 12', false),
  'P0001: That''s 10 for today. You can send more tomorrow.', 'the 11th of a mix is refused (named)');
select is((select count(*)::int from public.feedback where body in ('Tom named 11', 'Tom anonymous 11', 'Ann anonymous 11', 'Bea 11', 'Bea 12')), 0,
  'a refused send stores nothing');
select is((select n from private.feedback_sends where staff_id = 'cccccccc-1500-4000-8000-000000000006'), 10,
  'and doesn''t add to the count');
-- A new yard day: Tom's count is moved to yesterday, as if the day had turned.
update private.feedback_sends set day = day - 1 where staff_id = 'cccccccc-1500-4000-8000-000000000006';
select is(pg_temp.send('cccccccc-1500-4000-8000-000000000006', 'Tom new day', false), 'ok', 'a new yard day starts a new count');
select is((select string_agg(day::text || '=' || n, ',') from private.feedback_sends where staff_id = 'cccccccc-1500-4000-8000-000000000006'),
  (now() at time zone 'Pacific/Auckland')::date::text || '=1', 'and yesterday''s count is cleared away');

-- 9. Nobody writes directly; anon gets nothing -----------------------------------------------------------------------
select ok(not has_table_privilege(r, t, p), r || ' has no ' || p || ' on ' || t)
from (values ('anon'), ('authenticated'), ('public')) w (r),
     (values ('public.feedback'), ('public.feedback_replies'), ('private.feedback_readers'), ('private.feedback_sends')) v (t),
     (values ('insert'), ('update'), ('delete'), ('truncate')) p (p);
select ok(not has_any_column_privilege(r, t, 'select'), r || ' can''t read ' || t)
from (values ('anon'), ('public')) w (r),
     (values ('public.feedback'), ('public.feedback_replies'), ('private.feedback_readers'), ('private.feedback_sends'),
             ('public.feedback_list'), ('public.feedback_reply_list')) v (t);
select ok(not has_any_column_privilege('authenticated', t, 'select'), 'authenticated can''t read ' || t)
from (values ('private.feedback_readers'), ('private.feedback_sends')) v (t);
select ok(has_any_column_privilege('authenticated', t, 'select'), 'authenticated reads ' || t || ' (row-level security decides which rows)')
from (values ('public.feedback'), ('public.feedback_replies'), ('public.feedback_list'), ('public.feedback_reply_list')) v (t);
select ok(not has_table_privilege('authenticated', t, 'select'), 'authenticated has no whole-table select on ' || t || ' (no system columns)')
from (values ('public.feedback'), ('public.feedback_replies')) v (t);
select is(pg_temp.try_as('cccccccc-1500-4000-8000-000000000009',
  $$insert into public.feedback (body, created_on) values ('Direct', current_date)$$),
  '42501: permission denied for table feedback', 'even the admin can''t insert feedback directly');
select is(pg_temp.try_as('cccccccc-1500-4000-8000-000000000005', $$update public.feedback set status = 'fixed'$$),
  '42501: permission denied for table feedback', 'a reader can''t update feedback directly');
select is(pg_temp.try_as('cccccccc-1500-4000-8000-000000000005', $$delete from public.feedback_replies$$),
  '42501: permission denied for table feedback_replies', 'a reader can''t delete replies');
select is(pg_temp.try_as('cccccccc-1500-4000-8000-000000000003', $$update public.feedback_replies set seen_at = now()$$),
  '42501: permission denied for table feedback_replies', 'a sender can''t update replies directly');

-- Nobody can add a reader: no direct write, and no function writes the flag.
select is(pg_temp.try_as('cccccccc-1500-4000-8000-000000000009',
  $$insert into private.feedback_readers values ('cccccccc-1500-4000-8000-000000000003')$$),
  '42501: permission denied for table feedback_readers', 'not even the admin can add a reader directly');
select is(pg_temp.try_as('cccccccc-1500-4000-8000-000000000003', 'select count(*) from private.feedback_readers'),
  '42501: permission denied for table feedback_readers', 'nobody reads the reader list');
select is((select count(*)::int from pg_proc where prosrc ~* 'feedback_readers' and prosrc ~* '(insert|update|delete|merge|truncate)[^;]*feedback_readers'),
  0, 'no function writes the reader list');
select is((select count(*)::int from private.feedback_readers), 1, 'the list still has only the flagged reader');

-- 10. Signed-out, ended and turned-off callers ------------------------------------------------------------------------
select is(pg_temp.try_claims('{"role": "authenticated"}', $$select public.send_feedback('Nobody', false)$$),
  '42501: You are not signed in as a staff member.', 'a caller who isn''t signed in can''t send');
select is(pg_temp.try_claims(jsonb_build_object('sub', 'cccccccc-1500-4000-8000-000000000009', 'role', 'authenticated',
    'session_id', 'cccccccc-1500-4000-8000-0000000000ee'), $$select public.send_feedback('Ended', true)$$),
  '42501: You are not signed in as a staff member.', 'an ended session can''t send');
select is(pg_temp.try_claims(jsonb_build_object('sub', 'cccccccc-1500-4000-8000-000000000009', 'role', 'authenticated',
    'session_id', 'cccccccc-1500-4000-8000-0000000000ee'),
    format('select public.set_feedback_status(%L, %L)', pg_temp.fid('Sue''s named note'), 'fixed')),
  '42501: You are not signed in as a staff member.', 'an ended session can''t set a status');
create function pg_temp.val_ended(p_sql text) returns text language plpgsql as $$
declare
  v text;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', 'cccccccc-1500-4000-8000-000000000009', 'role', 'authenticated',
    'session_id', 'cccccccc-1500-4000-8000-0000000000ee')::text, true);
  execute 'set local role authenticated';
  execute p_sql into v;
  execute 'reset role';
  return v;
end $$;
select is(pg_temp.val_ended($$select (select count(*) from public.feedback_list) || '/' || (select count(*) from public.feedback_reply_list)
      || '/' || public.can_read_feedback()$$), '0/0/false', 'an ended session reads nothing and is not a reader');
select is(pg_temp.try_as('cccccccc-1500-4000-8000-000000000001',
  $$select public.set_staff_active('cccccccc-1500-4000-8000-000000000005', false)$$), 'ok', 'RJ turns the flagged reader''s login off');
select is(pg_temp.val_as('cccccccc-1500-4000-8000-000000000005', 'select public.can_read_feedback()::text'), 'false',
  'a turned-off reader is no longer a reader');
select is(pg_temp.val_as('cccccccc-1500-4000-8000-000000000005', 'select count(*)::text from public.feedback'), '0', 'and reads nothing');
select is(pg_temp.try_as('cccccccc-1500-4000-8000-000000000005',
  format('select public.reply_feedback(%L, %L)', pg_temp.fid('Sue''s named note'), 'Hi')),
  '42501: This login is turned off. Ask Tracy or RJ.', 'nor replies');
select is(pg_temp.send('cccccccc-1500-4000-8000-000000000005', 'Off', true), '42501: This login is turned off. Ask Tracy or RJ.',
  'a turned-off login can''t send');
select is(pg_temp.try_as('cccccccc-1500-4000-8000-000000000001',
  $$select public.set_staff_active('cccccccc-1500-4000-8000-000000000003', false)$$), 'ok', 'RJ turns Sal''s login off');
select is(pg_temp.val_as('cccccccc-1500-4000-8000-000000000009',
  'select string_agg(sender_name || '': '' || body, '' | '' order by body) from public.feedback_list where sender_name = ''Sal'''),
  'Sal: Love the new calendar | Sal: Tabs and new lines trimmed too | Sal: The map is slow on my phone',
  'a turned-off sender''s feedback is still in the inbox, with their name');
select is(pg_temp.val_as('cccccccc-1500-4000-8000-000000000009',
  'select count(*)::text from public.feedback_reply_list r join public.feedback_list f on f.id = r.feedback_id where f.sender_name = ''Sal'''),
  '2', 'and so are the replies to it');

-- 11. RJ's demo reset leaves feedback alone ---------------------------------------------------------------------------
create temp table before_reset as
  select (select md5(string_agg(f::text, ',' order by f.id)) from public.feedback f) as f,
         (select md5(string_agg(r::text, ',' order by r.id)) from public.feedback_replies r) as r,
         (select md5(string_agg(x::text, ',' order by x.staff_id)) from private.feedback_readers x) as x;
insert into auth.users (id, email, created_at)
select ('eeeeeeee-1500-4000-8000-00000000000' || i)::uuid, 'fsample' || i || '@groomersbay.test', now() from generate_series(1, 9) i;
insert into public.staff (id, login, name, role, rank)
select ('eeeeeeee-1500-4000-8000-00000000000' || i)::uuid, 'fsample' || i, n, r::public.staff_role, private.rank_for(r::public.staff_role)
from (values (1, 'RJ', 'gm'), (2, 'Tracy', 'manager'), (3, 'Rosie', 'sales'), (4, 'Martin', 'sales'), (5, 'Kiz', 'sales'),
             (6, 'Jean', 'sales'), (7, 'Tama', 'sales'), (8, 'Eyad', 'groomer'), (9, 'Charlie', 'groomer')) s (i, n, r);
select is(pg_temp.try_as('eeeeeeee-1500-4000-8000-000000000001', $$select public.reset_demo()$$), 'ok', 'RJ''s demo reset runs');
select is((select row(
    (select md5(string_agg(f::text, ',' order by f.id)) from public.feedback f),
    (select md5(string_agg(r::text, ',' order by r.id)) from public.feedback_replies r),
    (select md5(string_agg(x::text, ',' order by x.staff_id)) from private.feedback_readers x))::text),
  (select row(f, r, x)::text from before_reset), 'and leaves feedback, replies and readers exactly as they were');

-- 12. Execute rights ---------------------------------------------------------------------------------------------------
select is(has_function_privilege(r, f, 'execute'), r = 'authenticated', r || (case when r = 'authenticated' then ' can' else ' can''t' end) || ' execute ' || f)
from (values ('public'), ('anon'), ('authenticated')) w (r),
     (values
  ('public.send_feedback(text, boolean, text)'),
  ('public.reply_feedback(uuid, text)'),
  ('public.set_feedback_status(uuid, text)'),
  ('public.mark_feedback_seen()'),
  ('public.can_read_feedback()')) v (f);
select ok(not has_function_privilege(r, 'private.clean_feedback_text(text)', 'execute'), r || ' can''t execute private.clean_feedback_text')
from (values ('public'), ('anon'), ('authenticated')) w (r);

select * from finish();
rollback;
