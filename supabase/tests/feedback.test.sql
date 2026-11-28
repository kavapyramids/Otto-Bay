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

create function pg_temp.val_as(p_who uuid, p_sql text) returns text language sql as $$
  select pg_temp.val_claims(jsonb_build_object('sub', p_who, 'role', 'authenticated'), p_sql);
$$;

-- An ended session: a session_id that Auth doesn't have.
create function pg_temp.val_ended(p_who uuid, p_sql text) returns text language sql as $$
  select pg_temp.val_claims(jsonb_build_object('sub', p_who, 'role', 'authenticated',
    'session_id', 'cccccccc-1500-4000-8000-0000000000ee'), p_sql);
$$;
create function pg_temp.try_ended(p_who uuid, p_sql text) returns text language sql as $$
  select pg_temp.try_claims(jsonb_build_object('sub', p_who, 'role', 'authenticated',
    'session_id', 'cccccccc-1500-4000-8000-0000000000ee'), p_sql);
$$;

-- Sends feedback as p_who; 'ok' or the refusal.
create function pg_temp.send(p_who uuid, p_body text, p_anonymous boolean, p_kind text default null) returns text language sql as $$
  select pg_temp.try_as(p_who, format('select public.send_feedback(%L, %L, %L)', p_body, p_anonymous, p_kind));
$$;

-- What feedback_items(p_mine) gives p_who, in the order it gives it ('' for nothing), rows filtered by p_where.
create function pg_temp.bodies(p_who uuid, p_mine boolean, p_where text default 'true') returns text language plpgsql as $$
begin
  return coalesce(pg_temp.val_as(p_who, format(
    'select string_agg(body, %L order by ordinality) from public.feedback_items(%L) with ordinality where %s', ' | ', p_mine, p_where)), '');
end $$;

-- The same, sorted by text, for "which rows" checks.
create function pg_temp.body_set(p_who uuid, p_mine boolean, p_where text default 'true') returns text language plpgsql as $$
begin
  return coalesce(pg_temp.val_as(p_who, format(
    'select string_agg(body, %L order by body) from public.feedback_items(%L) where %s', ' | ', p_mine, p_where)), '');
end $$;

-- What feedback_reply_items(p_mine) gives p_who, in its order: "author: text", with " (seen)" when seen.
create function pg_temp.replies(p_who uuid, p_mine boolean, p_where text default 'true') returns text language plpgsql as $$
begin
  return coalesce(pg_temp.val_as(p_who, format(
    'select string_agg(author_name || %L || body || case when seen then %L else %L end, %L order by ordinality) '
    'from public.feedback_reply_items(%L) with ordinality where %s', ': ', ' (seen)', '', ' | ', p_mine, p_where)), '');
end $$;

create function pg_temp.fid(p_body text) returns uuid language sql as $$
  select id from public.feedback where body = p_body;
$$;

create function pg_temp.anon_today() returns integer language sql as $$
  select coalesce((select n from private.feedback_anonymous_sends where day = private.yard_today()), 0);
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

-- 1. The objects -----------------------------------------------------------------------------------------------------
select has_table('public', 'feedback', 'public.feedback exists');
select has_table('public', 'feedback_replies', 'public.feedback_replies exists');
select has_table('private', 'feedback_readers', 'private.feedback_readers exists');
select columns_are('private', 'feedback_readers', array['staff_id'], 'the reader flag is just the person');
select columns_are('private', 'feedback_anonymous_sends', array['day', 'n'],
  'the shop-wide anonymous counter has only the day and the count: no person, no feedback id, no time');
select hasnt_table('private', 'feedback_sends', 'the per-person counter is gone');
select hasnt_view('public', 'feedback_list', 'no feedback_list view');
select hasnt_view('public', 'feedback_reply_list', 'no feedback_reply_list view');
select hasnt_index('public', 'feedback', 'feedback_created_on', 'no index whose order differs from the read');
select is((select count(*)::int from pg_policies where schemaname = 'public' and tablename in ('feedback', 'feedback_replies')), 0,
  'no policies on the feedback tables: nobody signed in reads them directly');
select ok((select bool_and(relrowsecurity) from pg_class where oid in ('public.feedback'::regclass, 'public.feedback_replies'::regclass)),
  'row-level security stays on');
select is((select confdeltype::text from pg_constraint where conrelid = 'public.feedback_replies'::regclass and contype = 'f'
           and confrelid = 'public.feedback'::regclass), 'c', 'a reply goes with its feedback (on delete cascade)');
select is((select count(*)::int from pg_publication_tables
           where pubname = 'supabase_realtime' and tablename in ('feedback', 'feedback_replies', 'feedback_readers', 'feedback_anonymous_sends')),
  0, 'no feedback table is in the Realtime publication');
select is(pg_get_function_result('public.feedback_items(boolean)'::regprocedure),
  'TABLE(id uuid, body text, kind feedback_kind, status feedback_status, created_on date, created_at timestamp with time zone, anonymous boolean, mine boolean, sender_name text)',
  'feedback_items gives the inbox columns');
select is(pg_get_function_result('public.feedback_reply_items(boolean)'::regprocedure),
  'TABLE(id uuid, feedback_id uuid, body text, created_at timestamp with time zone, seen boolean, mine boolean, author_name text)',
  'feedback_reply_items gives seen as yes or no, never the time it was seen');

-- 2. A named send --------------------------------------------------------------------------------------------------
create temp table log_before as select count(*) as n from public.task_log;
select ok(pg_temp.val_as('cccccccc-1500-4000-8000-000000000003',
  $$select public.send_feedback('  The map is slow on my phone  ', false, 'bug')$$)::uuid = pg_temp.fid('The map is slow on my phone'),
  'a named send returns the new id');
select is((select row(staff_id, status::text, kind::text, created_on)::text from public.feedback where body = 'The map is slow on my phone'),
  row('cccccccc-1500-4000-8000-000000000003'::uuid, 'received', 'bug', private.yard_today())::text,
  'it stores the sender, status Received, the type and the yard day; the text is trimmed');
select ok((select created_at is not null from public.feedback where body = 'The map is slow on my phone'), 'and the time it was sent');
select is(pg_temp.send('cccccccc-1500-4000-8000-000000000003', 'Love the new calendar', false), 'ok', 'the type can be left out');
select is((select kind from public.feedback where body = 'Love the new calendar'), null, 'and is then null');
select is(pg_temp.send('cccccccc-1500-4000-8000-000000000003', E'\n\t Tabs and new lines trimmed too \n', false, ''), 'ok',
  'a send with tabs and new lines round it and an empty type works');
select ok(pg_temp.fid('Tabs and new lines trimmed too') is not null, 'the text is trimmed');
select is((select kind from public.feedback where body = 'Tabs and new lines trimmed too'), null, 'an empty type is stored as none');

-- 3. An anonymous send -----------------------------------------------------------------------------------------------
select is(pg_temp.val_as('cccccccc-1500-4000-8000-000000000003',
  $$select public.send_feedback('Sal''s anonymous note', true, 'idea')$$), null, 'an anonymous send returns no id');
select is((select row(staff_id, created_at, status::text, kind::text, created_on)::text from public.feedback where body = 'Sal''s anonymous note'),
  row(null::uuid, null::timestamptz, 'received', 'idea', private.yard_today())::text,
  'it stores no sender and no time, only the yard day');
select is((select count(*) from public.task_log), (select n from log_before), 'sending feedback writes no task_log row');
select is(pg_temp.anon_today(), 1, 'the shop-wide counter counts it: one anonymous send today');
select is(pg_temp.send('cccccccc-1500-4000-8000-000000000004', 'Sue''s named note', false), 'ok', 'Sue sends one with her name');
select is(pg_temp.send('cccccccc-1500-4000-8000-000000000004', 'Sue''s anonymous note', true), 'ok', 'and one anonymously');
select is(pg_temp.send('cccccccc-1500-4000-8000-000000000009', 'Karlos''s own note', false), 'ok', 'the admin can send feedback too');
select is(pg_temp.send('cccccccc-1500-4000-8000-000000000005', 'Ed''s anonymous note', true), 'ok', 'a reader can send anonymously');
select is(pg_temp.try_as('cccccccc-1500-4000-8000-000000000003', $$select public.send_feedback('Choose', null)$$),
  'P0001: Choose whether to send it with your name or anonymously.', 'named or anonymous must be chosen');

-- 4. Who reads what, only through the read functions ------------------------------------------------------------------
select is(pg_temp.body_set('cccccccc-1500-4000-8000-000000000003', true),
  'Love the new calendar | Tabs and new lines trimmed too | The map is slow on my phone',
  'a sender reads only their own named feedback, not their own anonymous one');
select is(pg_temp.body_set('cccccccc-1500-4000-8000-000000000003', false),
  'Love the new calendar | Tabs and new lines trimmed too | The map is slow on my phone',
  'a non-reader asking for everything still gets only their own named rows');
select is(pg_temp.body_set('cccccccc-1500-4000-8000-000000000004', false), 'Sue''s named note', 'another sender sees only their own');
select is(pg_temp.val_as('cccccccc-1500-4000-8000-000000000003', 'select bool_and(mine)::text from public.feedback_items(true)'), 'true',
  'a sender''s rows are marked mine');
select is(pg_temp.val_as('cccccccc-1500-4000-8000-000000000003', 'select public.can_read_feedback()::text'), 'false', 'Sal is not a reader');
select is(pg_temp.val_as('cccccccc-1500-4000-8000-000000000002', 'select public.can_read_feedback()::text'), 'false',
  'Tracy (a manager) is not a reader');
select is(pg_temp.val_as('cccccccc-1500-4000-8000-000000000001', 'select public.can_read_feedback()::text'), 'false',
  'RJ (a general manager) is not a reader');
select is(pg_temp.val_as('cccccccc-1500-4000-8000-000000000001', 'select count(*)::text from public.feedback_items(false)'), '0',
  'RJ reads no one''s feedback');
select is(pg_temp.val_as('cccccccc-1500-4000-8000-000000000009', 'select public.can_read_feedback()::text'), 'true', 'the admin is a reader');
select is(pg_temp.val_as('cccccccc-1500-4000-8000-000000000005', 'select public.can_read_feedback()::text'), 'true', 'a flagged reader is one');

-- Advisor default (item 2): anonymous feedback reaches the readers only from the yard day after it was sent.
select is(pg_temp.val_as('cccccccc-1500-4000-8000-000000000005', 'select count(*)::text from public.feedback_items(false) where anonymous'), '0',
  'a reader doesn''t see today''s anonymous feedback');
select is(pg_temp.val_as('cccccccc-1500-4000-8000-000000000005', 'select count(*)::text from public.feedback_items(false)'),
  (select count(*)::text from public.feedback where staff_id is not null), 'but sees today''s named feedback at once');
select is(pg_temp.val_as('cccccccc-1500-4000-8000-000000000009', 'select count(*)::text from public.feedback_items(false) where anonymous'), '0',
  'nor does the admin see today''s anonymous feedback');
update public.feedback set created_on = created_on - 1 where staff_id is null;
select is(pg_temp.val_as('cccccccc-1500-4000-8000-000000000005', 'select count(*)::text from public.feedback_items(false) where anonymous'),
  (select count(*)::text from public.feedback where staff_id is null), 'and sees yesterday''s anonymous feedback');
select is(pg_temp.val_as('cccccccc-1500-4000-8000-000000000009', 'select count(*)::text from public.feedback_items(false)'),
  (select count(*)::text from public.feedback), 'the admin reads all of it, anonymous too');
select is(pg_temp.val_as('cccccccc-1500-4000-8000-000000000005',
  'select string_agg(coalesce(sender_name, ''-''), '','' order by body) from public.feedback_items(false) where body in (''Sal''''s anonymous note'', ''Sue''''s named note'', ''Karlos''''s own note'')'),
  'Karlos (KP),-,Sue', 'the inbox names named senders (the admin as Karlos (KP)) and nobody for anonymous ones');
select is(pg_temp.val_as('cccccccc-1500-4000-8000-000000000005', 'select count(*)::text from public.feedback_items(false) where mine'), '0',
  'a reader''s inbox marks nothing as mine unless they sent it');
select is(pg_temp.val_as('cccccccc-1500-4000-8000-000000000005',
  $$select row(anonymous, mine, sender_name)::text from public.feedback_items(false) where body = 'Ed''s anonymous note'$$),
  '(t,f,)', 'a reader''s own anonymous send is not theirs: not mine, no name');
select is(pg_temp.body_set('cccccccc-1500-4000-8000-000000000005', true), '', 'and is not in their own list');
select is(pg_temp.body_set('cccccccc-1500-4000-8000-000000000009', null), 'Karlos''s own note',
  'p_mine null reads like true: the admin gets only their own feedback');

-- No direct reads: not the rows, not the system columns (xmin, ctid, tableoid would hint at when a row was sent).
select is(pg_temp.try_as(w, format('select %s from %s', c, t)), '42501: permission denied for table ' || split_part(t, '.', 2),
  'a ' || n || ' can''t select ' || c || ' from ' || t)
from (values ('cccccccc-1500-4000-8000-000000000005'::uuid, 'reader'), ('cccccccc-1500-4000-8000-000000000003'::uuid, 'sender')) w (w, n),
     (values ('public.feedback'), ('public.feedback_replies')) v (t),
     (values ('body'), ('count(*)'), ('xmin'), ('ctid'), ('tableoid')) c (c);

-- 5. Order: newest day first; within a day the named rows by time, then the anonymous rows by their random id -------
insert into public.feedback (id, body, staff_id, created_on, created_at) values
  ('dddddddd-1500-4000-8000-000000000003', 'Order anon 3', null, private.yard_today() - 5, null),
  ('dddddddd-1500-4000-8000-000000000001', 'Order anon 1', null, private.yard_today() - 5, null),
  (gen_random_uuid(), 'Order named early', 'cccccccc-1500-4000-8000-000000000004', private.yard_today() - 5, now() - interval '5 days 2 hours'),
  ('dddddddd-1500-4000-8000-000000000002', 'Order anon 2', null, private.yard_today() - 5, null),
  (gen_random_uuid(), 'Order named late', 'cccccccc-1500-4000-8000-000000000004', private.yard_today() - 5, now() - interval '5 days 1 hour');
select is(pg_temp.bodies('cccccccc-1500-4000-8000-000000000005', false, format('created_on = %L', private.yard_today() - 5)),
  'Order named late | Order named early | Order anon 1 | Order anon 2 | Order anon 3',
  'within a day: named rows newest first, then anonymous rows in id order, whatever order they were stored in');
select is(pg_temp.bodies('cccccccc-1500-4000-8000-000000000004', true, 'body like ''Order%'''), 'Order named late | Order named early',
  'a sender''s own list is newest first');
select ok(pg_temp.val_as('cccccccc-1500-4000-8000-000000000009',
  'select bool_and(created_on <= coalesce(before, created_on))::text from (select created_on, lag(created_on) over (order by ordinality) before
   from public.feedback_items(false) with ordinality) x')::boolean, 'the newest day comes first');

-- 6. Replies and status: readers only --------------------------------------------------------------------------------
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

-- What the sender sees of the replies: their own only, newest first, the admin named Karlos (KP).
update public.feedback_replies set created_at = created_at - interval '1 hour' where body = 'We''re looking at it.';
select is(pg_temp.replies('cccccccc-1500-4000-8000-000000000003', true),
  'Ed: Fixed, please let us know. | Karlos (KP): We''re looking at it.', 'the sender reads the replies, newest first, the admin''s as Karlos (KP)');
select is(pg_temp.val_as('cccccccc-1500-4000-8000-000000000003', 'select bool_and(mine)::text from public.feedback_reply_items(true)'), 'true',
  'they are marked as replies to the sender''s own feedback');
select is(pg_temp.val_as('cccccccc-1500-4000-8000-000000000003', 'select status::text from public.feedback_items(true) where body = ''The map is slow on my phone'''),
  'working', 'the sender sees the status');
select is(pg_temp.try_as('cccccccc-1500-4000-8000-000000000009',
  format('select public.reply_feedback(%L, %L)', pg_temp.fid('Sue''s named note'), 'Thanks Sue')), 'ok', 'the admin replies to Sue');
select is(pg_temp.val_as('cccccccc-1500-4000-8000-000000000003', 'select count(*)::text from public.feedback_reply_items(false)'), '2',
  'Sal doesn''t see the reply to Sue, even asking for everything');
select is(pg_temp.val_as('cccccccc-1500-4000-8000-000000000002', 'select count(*)::text from public.feedback_reply_items(false)'), '0',
  'a non-reader who sent nothing sees no replies');
select is(pg_temp.val_as('cccccccc-1500-4000-8000-000000000005', 'select count(*)::text from public.feedback_reply_items(false)'), '3',
  'a reader sees every reply');
select is(pg_temp.val_as('cccccccc-1500-4000-8000-000000000005', 'select count(*)::text from public.feedback_reply_items(false) where mine'), '0',
  'none of them marked as replies to the reader''s own feedback');
select is(pg_temp.val_as('cccccccc-1500-4000-8000-000000000005', 'select count(*)::text from public.feedback_reply_items(null)'), '0',
  'p_mine null reads like true: a reader gets only replies to their own feedback');

-- An anonymous row the readers can't see yet (sent today) is unknown to reply_feedback and set_feedback_status too.
select is(pg_temp.send('cccccccc-1500-4000-8000-000000000003', 'Fresh anonymous note', true), 'ok', 'Sal sends one anonymously today');
select is(pg_temp.try_as(w, format('select public.reply_feedback(%L, %L)', pg_temp.fid('Fresh anonymous note'), 'Thanks')),
  'P0001: Unknown feedback.', 'a reply to today''s anonymous row is unknown feedback, for the ' || n)
from (values ('cccccccc-1500-4000-8000-000000000005'::uuid, 'reader'), ('cccccccc-1500-4000-8000-000000000009'::uuid, 'admin')) v (w, n);
select is(pg_temp.try_as(w, format('select public.set_feedback_status(%L, %L)', pg_temp.fid('Fresh anonymous note'), 'fixed')),
  'P0001: Unknown feedback.', 'so is setting its status, for the ' || n)
from (values ('cccccccc-1500-4000-8000-000000000005'::uuid, 'reader'), ('cccccccc-1500-4000-8000-000000000009'::uuid, 'admin')) v (w, n);
select is((select status::text from public.feedback where body = 'Fresh anonymous note'), 'received', 'and its status is unchanged');
update public.feedback set created_on = created_on - 1 where body = 'Fresh anonymous note';
select is(pg_temp.try_as('cccccccc-1500-4000-8000-000000000005',
  format('select public.set_feedback_status(%L, %L)', pg_temp.fid('Fresh anonymous note'), 'working')), 'ok',
  'from the next yard day the reader sets its status');
select is(pg_temp.try_as('cccccccc-1500-4000-8000-000000000005',
  format('select public.reply_feedback(%L, %L)', pg_temp.fid('Fresh anonymous note'), 'Thanks')),
  'P0001: We can''t reply to anonymous feedback.', 'and gets the ordinary anonymous refusal for a reply');

-- A reply you wrote to your own feedback is not new to you.
select is(pg_temp.send('cccccccc-1500-4000-8000-000000000005', 'Ed''s named note', false), 'ok', 'the reader sends one with his name');
select is(pg_temp.try_as('cccccccc-1500-4000-8000-000000000005',
  format('select public.reply_feedback(%L, %L)', pg_temp.fid('Ed''s named note'), 'Note to self')), 'ok', 'and replies to it himself');
select is(pg_temp.replies('cccccccc-1500-4000-8000-000000000005', true), 'Ed: Note to self (seen)',
  'his own reply to his own feedback counts as seen for him');

-- 7. Seen ------------------------------------------------------------------------------------------------------------
select is(pg_temp.replies('cccccccc-1500-4000-8000-000000000005', false, 'body = ''Thanks Sue'''), 'Karlos (KP): Thanks Sue',
  'a reader sees that Sue hasn''t seen her reply');
select is(pg_temp.try_as('cccccccc-1500-4000-8000-000000000003', 'select public.mark_feedback_seen()'), 'ok', 'Sal marks his replies seen');
select is(pg_temp.val_as('cccccccc-1500-4000-8000-000000000003', 'select bool_and(seen)::text from public.feedback_reply_items(true)'), 'true',
  'Sal''s replies are seen');
select is((select seen_at from public.feedback_replies where body = 'Thanks Sue'), null, 'Sue''s is still unseen');
select is(pg_temp.try_as('cccccccc-1500-4000-8000-000000000009', 'select public.mark_feedback_seen()'), 'ok',
  'a reader marking their own seen');
select is((select seen_at from public.feedback_replies where body = 'Thanks Sue'), null, 'touches nobody else''s');
select is(pg_temp.replies('cccccccc-1500-4000-8000-000000000005', false, 'body like ''Fixed, please%'''), 'Ed: Fixed, please let us know. (seen)',
  'a reader sees that Sal has seen it, as a yes, never when');

-- 8. Text rules ------------------------------------------------------------------------------------------------------
select is(pg_temp.send('cccccccc-1500-4000-8000-000000000004', E'   \n ', false), 'P0001: Write something first.', 'blank feedback is refused');
select is(pg_temp.send('cccccccc-1500-4000-8000-000000000004', null, true), 'P0001: Write something first.', 'missing feedback is refused');
select is(pg_temp.send('cccccccc-1500-4000-8000-000000000004', E'\u200B\u200B\u2060', false), 'P0001: Write something first.',
  'zero-width characters only is refused');
select is(pg_temp.send('cccccccc-1500-4000-8000-000000000004', E' \u00A0\uFEFF\u200D\u3000\u2800\u3164 ', true), 'P0001: Write something first.',
  'any mix of spaces and invisible characters is refused');
select is(pg_temp.send('cccccccc-1500-4000-8000-000000000004', E'\u200B\uFEFFVisible words\u00A0\u200B', false), 'ok',
  'text with invisible characters round it is fine');
select ok(pg_temp.fid('Visible words') is not null, 'and they are trimmed off');
select is(pg_temp.send('cccccccc-1500-4000-8000-000000000004', repeat('a', 1001), false),
  'P0001: Keep it to 1000 characters or fewer.', 'feedback over 1000 characters is refused');
select is(pg_temp.send('cccccccc-1500-4000-8000-000000000004', repeat(' ', 100000) || 'a', false),
  'P0001: Keep it to 1000 characters or fewer.', 'a huge input is refused before the text is cleaned');
select is(pg_temp.send('cccccccc-1500-4000-8000-000000000004', '  ' || repeat('b', 1000) || '  ', false), 'ok',
  '1000 characters (after trimming) is fine');
select is(pg_temp.send('cccccccc-1500-4000-8000-000000000004', repeat(U&'\+01F600', 1000), false), 'ok',
  '1000 four-byte characters is fine');
select is(pg_temp.send('cccccccc-1500-4000-8000-000000000004', 'Kind test', false, 'dislike'),
  'P0001: Pick Bug, Idea or Like, or leave it blank.', 'an unknown type is refused');
select is(pg_temp.try_as('cccccccc-1500-4000-8000-000000000009',
  format('select public.reply_feedback(%L, %L)', pg_temp.fid('Sue''s named note'), E' \u200B')), 'P0001: Write something first.',
  'a blank reply is refused');
select is(pg_temp.try_as('cccccccc-1500-4000-8000-000000000009',
  format('select public.reply_feedback(%L, %L)', pg_temp.fid('Sue''s named note'), repeat('c', 1001))),
  'P0001: Keep it to 1000 characters or fewer.', 'a reply over 1000 characters is refused');
select is(pg_temp.try_as('cccccccc-1500-4000-8000-000000000009',
  format('select public.reply_feedback(%L, %L)', pg_temp.fid('Sue''s named note'), repeat('c', 1000))), 'ok',
  'a 1000-character reply is fine');

-- 9. Limits: 10 named a person a yard day, counted from the feedback; 50 anonymous for the whole shop ---------------
select is(pg_temp.send('cccccccc-1500-4000-8000-000000000006', 'Tom named ' || i, false), 'ok', 'Tom''s named send ' || i)
from generate_series(1, 10) i;
select is(pg_temp.send('cccccccc-1500-4000-8000-000000000006', 'Tom named 11', false),
  'P0001: That''s 10 for today. You can send more tomorrow.', 'the 11th named send in a day is refused');
select is(pg_temp.send('cccccccc-1500-4000-8000-000000000006', 'Tom anonymous', true), 'ok',
  'an anonymous send after 10 named still goes: the limits are separate');
select is((select count(*)::int from public.feedback where body = 'Tom named 11'), 0, 'a refused send stores nothing');
-- A new yard day: Tom's named rows are moved to yesterday, as if the day had turned.
update public.feedback set created_on = created_on - 1 where staff_id = 'cccccccc-1500-4000-8000-000000000006';
select is(pg_temp.send('cccccccc-1500-4000-8000-000000000006', 'Tom new day', false), 'ok', 'a new yard day starts a new count');

create temp table anon_before as select pg_temp.anon_today() as n;
select is(pg_temp.send('cccccccc-1500-4000-8000-000000000007', 'Ann anonymous ' || i, true), 'ok', 'anonymous send ' || i)
from generate_series((select n from anon_before) + 1, 50) i;
select is(pg_temp.anon_today(), 50, 'the shop has sent 50 anonymous today');
select is(pg_temp.send('cccccccc-1500-4000-8000-000000000008', 'Bea anonymous 51', true),
  'P0001: That''s enough anonymous feedback for today. Send it with your name, or try again tomorrow.',
  'the 51st anonymous send in the shop is refused, whoever sends it');
select is((select count(*)::int from public.feedback where body = 'Bea anonymous 51'), 0, 'and stores nothing');
select is(pg_temp.anon_today(), 50, 'nor adds to the count');
select is(pg_temp.send('cccccccc-1500-4000-8000-000000000008', 'Bea named', false), 'ok', 'a named send still goes after the shop cap');
-- A new yard day: the counter is moved to yesterday.
update private.feedback_anonymous_sends set day = day - 1;
select is(pg_temp.send('cccccccc-1500-4000-8000-000000000008', 'Bea anonymous new day', true), 'ok', 'a new yard day starts a new shop count');
select is((select string_agg(day::text || '=' || n, ',') from private.feedback_anonymous_sends), private.yard_today()::text || '=1',
  'and yesterday''s count is cleared away');

-- 10. Nobody signed in writes or reads the tables directly; the service role reads them ------------------------------
select ok(not has_any_column_privilege(r, t, p), r || ' has no ' || p || ' on ' || t)
from (values ('anon'), ('authenticated'), ('public')) w (r),
     (values ('public.feedback'), ('public.feedback_replies'), ('private.feedback_readers'), ('private.feedback_anonymous_sends')) v (t),
     (values ('select'), ('insert'), ('update'), ('references')) p (p);
select ok(not has_table_privilege(r, t, p), r || ' has no ' || p || ' on ' || t)
from (values ('anon'), ('authenticated'), ('public')) w (r),
     (values ('public.feedback'), ('public.feedback_replies'), ('private.feedback_readers'), ('private.feedback_anonymous_sends')) v (t),
     (values ('delete'), ('truncate'), ('trigger')) p (p);
select ok(has_table_privilege('service_role', t, 'select'), 'the service role can read ' || t || ' (for a later email function)')
from (values ('public.feedback'), ('public.feedback_replies')) v (t);
select ok(not has_table_privilege('service_role', t, p), 'the service role has no ' || p || ' on ' || t)
from (values ('public.feedback'), ('public.feedback_replies')) v (t),
     (values ('insert'), ('update'), ('delete'), ('truncate'), ('references'), ('trigger')) p (p);
create function pg_temp.try_service(p_sql text) returns text language plpgsql as $$
begin
  execute 'set local role service_role';
  begin
    execute p_sql;
  exception when others then
    execute 'reset role';
    return sqlstate || ': ' || sqlerrm;
  end;
  execute 'reset role';
  return 'ok';
end $$;
select is(pg_temp.try_service($$insert into public.feedback (body, created_on) values ('Service', current_date)$$),
  '42501: permission denied for table feedback', 'the service role can''t insert feedback');
select is(pg_temp.try_service($$update public.feedback set status = 'fixed'$$),
  '42501: permission denied for table feedback', 'nor update it');
select is(pg_temp.try_service($$delete from public.feedback_replies$$),
  '42501: permission denied for table feedback_replies', 'nor delete replies');
create function pg_temp.count_as_service(p_table text) returns bigint language plpgsql as $$
declare
  v bigint;
begin
  execute 'set local role service_role';
  execute format('select count(*) from %s', p_table) into v;
  execute 'reset role';
  return v;
end $$;
select is(pg_temp.count_as_service('public.feedback'), (select count(*) from public.feedback), 'and does read every feedback row');
select is(pg_temp.count_as_service('public.feedback_replies'), (select count(*) from public.feedback_replies), 'and every reply');
select is(pg_temp.try_as('cccccccc-1500-4000-8000-000000000009',
  $$insert into public.feedback (body, created_on) values ('Direct', current_date)$$),
  '42501: permission denied for table feedback', 'even the admin can''t insert feedback directly');
select is(pg_temp.try_as('cccccccc-1500-4000-8000-000000000005', $$update public.feedback set status = 'fixed'$$),
  '42501: permission denied for table feedback', 'a reader can''t update feedback directly');
select is(pg_temp.try_as('cccccccc-1500-4000-8000-000000000005', $$delete from public.feedback_replies$$),
  '42501: permission denied for table feedback_replies', 'a reader can''t delete replies');
select is(pg_temp.try_as('cccccccc-1500-4000-8000-000000000003', $$update public.feedback_replies set seen_at = now()$$),
  '42501: permission denied for table feedback_replies', 'a sender can''t update replies directly');
select is(pg_temp.try_as('cccccccc-1500-4000-8000-000000000003', 'select count(*) from private.feedback_anonymous_sends'),
  '42501: permission denied for table feedback_anonymous_sends', 'nobody reads the shop counter');

-- Nobody can add a reader: no direct write, and no function writes the flag.
select is(pg_temp.try_as('cccccccc-1500-4000-8000-000000000009',
  $$insert into private.feedback_readers values ('cccccccc-1500-4000-8000-000000000003')$$),
  '42501: permission denied for table feedback_readers', 'not even the admin can add a reader directly');
select is((select count(*)::int from pg_proc where prosrc ~* 'feedback_readers' and prosrc ~* '(insert|update|delete|merge|truncate)[^;]*feedback_readers'),
  0, 'no function writes the reader list');
select is((select count(*)::int from private.feedback_readers), 1, 'the list still has only the flagged reader');

-- 11. The table's own checks, on a direct insert by the owner -------------------------------------------------------
select throws_ok($$insert into public.feedback (body, staff_id, created_on) values ('No time', 'cccccccc-1500-4000-8000-000000000003', current_date)$$,
  '23514', null, 'named feedback must have a time');
select throws_ok($$insert into public.feedback (body, created_on, created_at) values ('A time', current_date, now())$$,
  '23514', null, 'anonymous feedback must not have a time');
select throws_ok($$insert into public.feedback (body, created_on) values ('', current_date)$$, '23514', null, 'feedback can''t be empty');
select throws_ok(format('insert into public.feedback (body, created_on) values (%L, current_date)', repeat('x', 1001)),
  '23514', null, 'feedback can''t be over 1000 characters');
select throws_ok(format('insert into public.feedback_replies (feedback_id, body, author_id) values (%L, %L, %L)',
  pg_temp.fid('Sue''s named note'), repeat('x', 1001), 'cccccccc-1500-4000-8000-000000000009'), '23514', null, 'a reply can''t be over 1000 characters');
create temp table sue_reply_count as
  select count(*) as n from public.feedback_replies where feedback_id = pg_temp.fid('Sue''s named note');
select ok((select n from sue_reply_count) > 0, 'Sue''s note has replies');
delete from public.feedback where body = 'Sue''s named note';
select is((select count(*)::int from public.feedback_replies r where not exists (select 1 from public.feedback f where f.id = r.feedback_id)), 0,
  'deleting feedback deletes its replies');

-- 12. Signed-out, ended and turned-off callers -----------------------------------------------------------------------
select is(pg_temp.try_claims('{"role": "authenticated"}', $$select public.send_feedback('Nobody', false)$$),
  '42501: You are not signed in as a staff member.', 'a caller who isn''t signed in can''t send');
select is(pg_temp.val_claims('{"role": "authenticated"}',
  'select (select count(*) from public.feedback_items(false)) || ''/'' || (select count(*) from public.feedback_reply_items(false)) || ''/'' || public.can_read_feedback()'),
  '0/0/false', 'a caller who isn''t signed in reads nothing');
select is(pg_temp.try_ended('cccccccc-1500-4000-8000-000000000009', f),
  '42501: You are not signed in as a staff member.', 'an ended session can''t run ' || split_part(f, '(', 1))
from (values
  ($$select public.send_feedback('Ended', true)$$),
  (format('select public.reply_feedback(%L, %L)', pg_temp.fid('The map is slow on my phone'), 'Ended')),
  (format('select public.set_feedback_status(%L, %L)', pg_temp.fid('The map is slow on my phone'), 'fixed')),
  ('select public.mark_feedback_seen()')) v (f);
select is(pg_temp.val_ended('cccccccc-1500-4000-8000-000000000009',
  $$select (select count(*) from public.feedback_items(false)) || '/' || (select count(*) from public.feedback_items(true))
      || '/' || (select count(*) from public.feedback_reply_items(false)) || '/' || (select count(*) from public.feedback_reply_items(true))
      || '/' || public.can_read_feedback()$$), '0/0/0/0/false', 'an ended session reads nothing and is not a reader');
select is(pg_temp.val_ended('cccccccc-1500-4000-8000-000000000003',
  $$select (select count(*) from public.feedback_items(true)) || '/' || (select count(*) from public.feedback_reply_items(true))$$), '0/0',
  'an ended session of a sender doesn''t read their own feedback either');

-- 13. A manager can't take over a reader's login (advisor default, item 3); the admin can -----------------------------
select is(pg_temp.try_as(w, 'select public.log_pin_reset(''cccccccc-1500-4000-8000-000000000005'')'),
  '42501: This login is managed by KP Enterprise.', 'a ' || n || ' can''t reset a reader''s PIN')
from (values ('cccccccc-1500-4000-8000-000000000002'::uuid, 'manager'), ('cccccccc-1500-4000-8000-000000000001'::uuid, 'general manager')) v (w, n);
select is(pg_temp.try_as(w, 'select public.set_work_email(''cccccccc-1500-4000-8000-000000000005'', ''boss@example.test'')'),
  '42501: This login is managed by KP Enterprise.', 'a ' || n || ' can''t set a reader''s work email')
from (values ('cccccccc-1500-4000-8000-000000000002'::uuid, 'manager'), ('cccccccc-1500-4000-8000-000000000001'::uuid, 'general manager')) v (w, n);
select is(pg_temp.try_as('cccccccc-1500-4000-8000-000000000001', 'select public.set_work_email(''cccccccc-1500-4000-8000-000000000005'', null)'),
  '42501: This login is managed by KP Enterprise.', 'nor clear it');
select is((select count(*)::int from public.staff_emails where staff_id = 'cccccccc-1500-4000-8000-000000000005'), 0, 'nothing was stored');
select is(pg_temp.try_as('cccccccc-1500-4000-8000-000000000009', 'select public.log_pin_reset(''cccccccc-1500-4000-8000-000000000005'')'), 'ok',
  'the admin can reset a reader''s PIN');
select is(pg_temp.try_as('cccccccc-1500-4000-8000-000000000009', 'select public.set_work_email(''cccccccc-1500-4000-8000-000000000005'', ''ed@example.test'')'), 'ok',
  'and set a reader''s work email');
select is(pg_temp.try_as('cccccccc-1500-4000-8000-000000000002', 'select public.log_pin_reset(''cccccccc-1500-4000-8000-000000000007'')'), 'ok',
  'a manager still resets a groomer who isn''t a reader');
select is(pg_temp.try_as('cccccccc-1500-4000-8000-000000000002', 'select public.set_work_email(''cccccccc-1500-4000-8000-000000000007'', ''ann@example.test'')'), 'ok',
  'and sets their work email');
-- A general manager who is a reader (Gil): their own work email is under the ordinary rules, and a caller who
-- couldn't manage them anyway gets the ordinary refusal, so it doesn't learn that they read feedback.
insert into auth.users (id, email, created_at) values ('cccccccc-1500-4000-8000-00000000000a', 'fgmreader@groomersbay.test', now());
insert into public.staff (id, login, name, role, rank) values ('cccccccc-1500-4000-8000-00000000000a', 'fgmreader', 'Gil', 'gm', 3);
insert into private.feedback_readers (staff_id) values ('cccccccc-1500-4000-8000-00000000000a');
select is(pg_temp.try_as('cccccccc-1500-4000-8000-00000000000a', 'select public.set_work_email(''cccccccc-1500-4000-8000-00000000000a'', ''gil@example.test'')'), 'ok',
  'a general manager who is a reader sets their own work email');
select is((select work_email from public.staff_emails where staff_id = 'cccccccc-1500-4000-8000-00000000000a'), 'gil@example.test', 'and it is stored');
select is(pg_temp.try_as('cccccccc-1500-4000-8000-000000000002', 'select public.log_pin_reset(''cccccccc-1500-4000-8000-00000000000a'')'),
  'P0001: Only a general manager can reset a manager''s PIN.', 'a manager resetting a reader who is a general manager gets the ordinary rank refusal');
select is(pg_temp.try_as('cccccccc-1500-4000-8000-000000000002', 'select public.set_work_email(''cccccccc-1500-4000-8000-00000000000a'', ''boss@example.test'')'),
  'P0001: Only a general manager can change or appoint managers.', 'and setting their work email gets the ordinary refusal too');
select is(pg_temp.try_as('cccccccc-1500-4000-8000-000000000001', 'select public.log_pin_reset(''cccccccc-1500-4000-8000-00000000000a'')'),
  '42501: This login is managed by KP Enterprise.', 'another general manager still can''t reset their PIN');
select is(pg_temp.try_as('cccccccc-1500-4000-8000-000000000001', 'select public.set_work_email(''cccccccc-1500-4000-8000-00000000000a'', ''boss@example.test'')'),
  '42501: This login is managed by KP Enterprise.', 'nor set their work email');
select is((select work_email from public.staff_emails where staff_id = 'cccccccc-1500-4000-8000-00000000000a'), 'gil@example.test', 'which is unchanged');
select is(has_function_privilege(r, f, 'execute'), r = 'authenticated', r || ' keeps its execute right on ' || f)
from (values ('anon'), ('authenticated')) w (r), (values ('public.log_pin_reset(uuid)'), ('public.set_work_email(uuid, text)')) v (f);

-- Turning a reader off and on, and changing their role.
select is(pg_temp.try_as('cccccccc-1500-4000-8000-000000000001',
  $$select public.set_staff_active('cccccccc-1500-4000-8000-000000000005', false)$$), 'ok', 'RJ turns the flagged reader''s login off');
select is(pg_temp.val_as('cccccccc-1500-4000-8000-000000000005',
  $$select (select count(*) from public.feedback_items(false)) || '/' || (select count(*) from public.feedback_reply_items(false)) || '/' || public.can_read_feedback()$$),
  '0/0/false', 'a turned-off reader reads nothing and is no longer a reader');
select is(pg_temp.try_as('cccccccc-1500-4000-8000-000000000005', f), '42501: This login is turned off. Ask Tracy or RJ.',
  'a turned-off reader can''t run ' || split_part(f, '(', 1))
from (values
  (format('select public.reply_feedback(%L, %L)', pg_temp.fid('The map is slow on my phone'), 'Hi')),
  (format('select public.set_feedback_status(%L, %L)', pg_temp.fid('The map is slow on my phone'), 'fixed')),
  ($$select public.send_feedback('Off', true)$$),
  ('select public.mark_feedback_seen()')) v (f);
select is(pg_temp.try_as('cccccccc-1500-4000-8000-000000000001',
  $$select public.set_staff_active('cccccccc-1500-4000-8000-000000000005', true)$$), 'ok', 'RJ turns it back on');
select is(pg_temp.val_as('cccccccc-1500-4000-8000-000000000005', 'select public.can_read_feedback()::text'), 'true', 'a reader again');
select is(pg_temp.val_as('cccccccc-1500-4000-8000-000000000005', 'select count(*)::text from public.feedback_items(false)'),
  (select count(*)::text from public.feedback where staff_id is not null or created_on < private.yard_today()),
  'who reads everything again (but today''s anonymous rows)');
select is(pg_temp.try_as('cccccccc-1500-4000-8000-000000000005',
  format('select public.reply_feedback(%L, %L)', pg_temp.fid('The map is slow on my phone'), 'Back again')), 'ok', 'replies again');
select is(pg_temp.try_as('cccccccc-1500-4000-8000-000000000005',
  format('select public.set_feedback_status(%L, %L)', pg_temp.fid('The map is slow on my phone'), 'fixed')), 'ok', 'and sets the status again');
select is(pg_temp.try_as('cccccccc-1500-4000-8000-000000000001',
  $$select public.update_staff('cccccccc-1500-4000-8000-000000000005', 'Ed', 'sales')$$), 'ok', 'RJ makes the reader a salesperson');
select is(pg_temp.val_as('cccccccc-1500-4000-8000-000000000005', 'select public.can_read_feedback()::text'), 'true',
  'the reader flag survives a role change');
select is(pg_temp.try_as('cccccccc-1500-4000-8000-000000000001',
  $$select public.set_staff_active('cccccccc-1500-4000-8000-000000000003', false)$$), 'ok', 'RJ turns Sal''s login off');
select is(pg_temp.val_as('cccccccc-1500-4000-8000-000000000009',
  'select string_agg(sender_name || '': '' || body, '' | '' order by body) from public.feedback_items(false) where sender_name = ''Sal'''),
  'Sal: Love the new calendar | Sal: Tabs and new lines trimmed too | Sal: The map is slow on my phone',
  'a turned-off sender''s feedback is still in the inbox, with their name');
select is(pg_temp.val_as('cccccccc-1500-4000-8000-000000000009',
  'select count(*)::text from public.feedback_reply_items(false) r join public.feedback_items(false) f on f.id = r.feedback_id where f.sender_name = ''Sal'''),
  '3', 'and so are the replies to it');

-- 14. RJ's demo reset leaves feedback alone ---------------------------------------------------------------------------
create temp table before_reset as
  select (select md5(string_agg(f::text, ',' order by f.id)) from public.feedback f) as f,
         (select md5(string_agg(r::text, ',' order by r.id)) from public.feedback_replies r) as r,
         (select md5(string_agg(x::text, ',' order by x.staff_id)) from private.feedback_readers x) as x,
         (select md5(string_agg(a::text, ',' order by a.day)) from private.feedback_anonymous_sends a) as a;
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
    (select md5(string_agg(x::text, ',' order by x.staff_id)) from private.feedback_readers x),
    (select md5(string_agg(a::text, ',' order by a.day)) from private.feedback_anonymous_sends a))::text),
  (select row(f, r, x, a)::text from before_reset), 'and leaves feedback, replies, readers and the counter exactly as they were');

-- 15. Execute rights ---------------------------------------------------------------------------------------------------
select is(has_function_privilege(r, f, 'execute'), r = 'authenticated', r || (case when r = 'authenticated' then ' can' else ' can''t' end) || ' execute ' || f)
from (values ('public'), ('anon'), ('authenticated')) w (r),
     (values
  ('public.send_feedback(text, boolean, text)'),
  ('public.reply_feedback(uuid, text)'),
  ('public.set_feedback_status(uuid, text)'),
  ('public.mark_feedback_seen()'),
  ('public.can_read_feedback()'),
  ('public.feedback_items(boolean)'),
  ('public.feedback_reply_items(boolean)')) v (f);
select ok(not has_function_privilege(r, 'private.clean_feedback_text(text)', 'execute'), r || ' can''t execute private.clean_feedback_text')
from (values ('public'), ('anon'), ('authenticated')) w (r);

-- 16. The exact set of characters trimmed ----------------------------------------------------------------------------
-- The regex is written with \u escapes so the migration is pure ASCII. A one-character body made of any of these 63
-- code points (measured over U+0001 to U+2FFFF before the escapes replaced the literal characters) counts as blank.
create function pg_temp.strips(cp integer) returns boolean language plpgsql as $$
begin
  perform private.clean_feedback_text(chr(cp));
  return false;
exception when others then
  if sqlerrm = 'Write something first.' then return true; end if;
  raise;
end $$;
select is((select count(*)::integer from generate_series(1, 196607) cp where cp not between 55296 and 57343 and pg_temp.strips(cp)),
  63, 'exactly 63 code points from U+0001 to U+2FFFF are trimmed');
select ok(pg_temp.strips(160) and pg_temp.strips(8203) and pg_temp.strips(65279), 'U+00A0, U+200B and U+FEFF are trimmed');
select ok(not pg_temp.strips(97), 'an ordinary letter is kept');
select is(private.clean_feedback_text(E'\u200B two words \uFEFF'), 'two words', 'a space between words is kept');
select ok((select prosrc !~ '[^\x01-\x7f]' from pg_proc where oid = 'private.clean_feedback_text(text)'::regprocedure),
  'the stored function body is pure ASCII');

select * from finish();
rollback;
