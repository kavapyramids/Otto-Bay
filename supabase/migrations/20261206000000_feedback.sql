-- Phase 15: feedback. Anyone signed in sends feedback (a bug, an idea, something they like), with their name or
-- anonymously. Only the feedback readers read it: the admin (always) and the people in private.feedback_readers,
-- which is set only by direct SQL, never through a function or the app. Readers reply to named feedback and set its
-- status; the sender sees their own named feedback, its status and the replies. Not in the supabase_realtime
-- publication, not touched by reset_demo (real feedback is kept while demo mode is on), no push and no email yet: a
-- later Edge Function can read the tables with the service role. Not written to run twice.
--
-- Anonymity: an anonymous row has no sender and no time, only the yard day, and send_feedback returns no id for it.
-- Nobody signed in reads the tables: row-level security is on with no policies and no select is granted, so neither
-- the rows' storage order nor system columns (xmin, ctid) can hint at when an anonymous row was sent. Everything is
-- read through feedback_items and feedback_reply_items, which always give a full order. Anonymous sends are limited
-- for the whole shop (a day and a count, nobody's name); named sends are counted per person from the feedback itself.

create type public.feedback_kind as enum ('bug', 'idea', 'like');
create type public.feedback_status as enum ('received', 'working', 'fixed');

create table public.feedback (
  -- Random (v4, gen_random_uuid). Must stay random: the read order's last tie-break is the id, so it carries no time.
  id uuid primary key default gen_random_uuid(),
  body text not null check (length(body) between 1 and 1000),
  -- Bug, Idea or Like; null when the sender didn't pick one.
  kind public.feedback_kind,
  -- Null for anonymous feedback. No "on delete": a staff row is never deleted once it has history (task_log has the
  -- same rule), and turning a login off keeps every row it sent.
  staff_id uuid references public.staff (id),
  status public.feedback_status not null default 'received',
  -- The yard day it was sent. created_at is the time, for named feedback only.
  created_on date not null,
  created_at timestamptz,
  check ((staff_id is null) = (created_at is null))
);
create index feedback_staff_id on public.feedback (staff_id);

create table public.feedback_replies (
  id uuid primary key default gen_random_uuid(),
  feedback_id uuid not null references public.feedback (id) on delete cascade,
  body text not null check (length(body) between 1 and 1000),
  author_id uuid not null references public.staff (id),
  created_at timestamptz not null default now(),
  -- Null until the sender has seen it: the "unseen reply" dot. Read only as seen or not, never the time.
  seen_at timestamptz
);
create index feedback_replies_feedback_id on public.feedback_replies (feedback_id);

-- Who reads feedback besides the admin. Set only by direct SQL with Karlos's OK.
create table private.feedback_readers (
  staff_id uuid primary key references public.staff (id) on delete cascade
);

-- Anonymous sends today, for the whole shop: the day and the count, nothing else. Past days are cleared on each send.
create table private.feedback_anonymous_sends (
  day date primary key,
  n integer not null
);

revoke all on public.feedback, public.feedback_replies, private.feedback_readers, private.feedback_anonymous_sends
  from public, anon, authenticated;
-- For a later email function (service role, which bypasses row-level security): it reads, and writes nothing.
revoke all on public.feedback, public.feedback_replies from service_role;
grant select on public.feedback, public.feedback_replies to service_role;
alter table public.feedback enable row level security;
alter table public.feedback_replies enable row level security;
alter table private.feedback_readers enable row level security;
alter table private.feedback_anonymous_sends enable row level security;

-- The caller reads feedback: an active admin, or an active person in feedback_readers, on a live session.
create function public.can_read_feedback() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.staff s
                 where s.id = (select auth.uid()) and s.active
                   and (s.role = 'admin' or exists (select 1 from private.feedback_readers r where r.staff_id = s.id)))
     and private.session_live();
$$;

-- Feedback and reply text: spaces, new lines and invisible characters (zero-width, joiners, the byte order mark, blank
-- fillers) trimmed off both ends (the middle is left alone), not blank, at most 1000 characters. Input over 16000 bytes is refused before the regex runs.
create function private.clean_feedback_text(p_text text) returns text
language plpgsql immutable set search_path = '' as $$
declare
  v text;
begin
  if octet_length(p_text) > 16000 then raise exception 'Keep it to 1000 characters or fewer.'; end if;
  v := regexp_replace(coalesce(p_text, ''),
    '^[\s\u00A0\u00AD\u034F\u115F\u1160\u1680\u180E\u2000-\u200F\u2028-\u202F\u205F-\u2064\u2066-\u206F\u2800\u3000\u3164\uFEFF\uFFA0]+'
    '|[\s\u00A0\u00AD\u034F\u115F\u1160\u1680\u180E\u2000-\u200F\u2028-\u202F\u205F-\u2064\u2066-\u206F\u2800\u3000\u3164\uFEFF\uFFA0]+$',
    '', 'g');
  if v = '' then raise exception 'Write something first.'; end if;
  if length(v) > 1000 then raise exception 'Keep it to 1000 characters or fewer.'; end if;
  return v;
end $$;

-- Sends feedback. Returns the new id for named feedback and null for anonymous feedback, so nothing the sender's
-- client holds can tie them to the row later. Named: at most 10 a person a yard day, counted from the feedback.
-- Anonymous: at most 50 a yard day for the whole shop, counted under one lock so two sends can't both pass. A refused
-- send stores nothing.
create function public.send_feedback(p_body text, p_anonymous boolean, p_kind text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  v_body text := private.clean_feedback_text(p_body);
  v_kind public.feedback_kind;
  v_day date := private.yard_today();
  v_n integer;
  v_id uuid;
begin
  if p_anonymous is null then raise exception 'Choose whether to send it with your name or anonymously.'; end if;
  begin
    v_kind := nullif(p_kind, '')::public.feedback_kind;
  exception when invalid_text_representation then
    raise exception 'Pick Bug, Idea or Like, or leave it blank.';
  end;
  if p_anonymous then
    -- ponytail: one shop-wide lock for anonymous sends; fine at a few sends a day.
    perform pg_advisory_xact_lock(hashtextextended('feedback:anonymous', 0));
    delete from private.feedback_anonymous_sends where day < v_day;
    insert into private.feedback_anonymous_sends (day, n) values (v_day, 1)
    on conflict (day) do update set n = private.feedback_anonymous_sends.n + 1
    returning n into v_n;
    if v_n > 50 then
      raise exception 'That''s enough anonymous feedback for today. Send it with your name, or try again tomorrow.';
    end if;
    insert into public.feedback (body, kind, created_on) values (v_body, v_kind, v_day);
    return null;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('feedback:named:' || me.id::text, 0));
  if (select count(*) from public.feedback f where f.staff_id = me.id and f.created_on = v_day) >= 10 then
    raise exception 'That''s 10 for today. You can send more tomorrow.';
  end if;
  insert into public.feedback (body, kind, staff_id, created_on, created_at)
  values (v_body, v_kind, me.id, v_day, now())
  returning id into v_id;
  return v_id;
end $$;

-- A reader replies to named feedback. One way: the sender can't answer (they send new feedback instead).
create function public.reply_feedback(p_feedback uuid, p_body text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  v_body text;
  v_sender uuid;
begin
  if not public.can_read_feedback() then
    raise exception 'Only feedback readers can do that.' using errcode = '42501';
  end if;
  v_body := private.clean_feedback_text(p_body);
  select staff_id into v_sender from public.feedback where id = p_feedback
    -- ADVISOR DEFAULT (anonymous delay): an anonymous row readers can't see yet is unknown here too. Remove the line under this one.
    and (staff_id is not null or created_on < private.yard_today())
  ;
  if not found then raise exception 'Unknown feedback.'; end if;
  if v_sender is null then raise exception 'We can''t reply to anonymous feedback.'; end if;
  insert into public.feedback_replies (feedback_id, body, author_id) values (p_feedback, v_body, me.id);
end $$;

-- A reader sets Received, Working on it or Fixed, on named or anonymous feedback.
create function public.set_feedback_status(p_feedback uuid, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  v_status public.feedback_status;
begin
  if not public.can_read_feedback() then
    raise exception 'Only feedback readers can do that.' using errcode = '42501';
  end if;
  begin
    v_status := p_status::public.feedback_status;
  exception when invalid_text_representation then
    v_status := null;
  end;
  if v_status is null then raise exception 'Pick Received, Working on it or Fixed.'; end if;
  update public.feedback set status = v_status where id = p_feedback
    -- ADVISOR DEFAULT (anonymous delay): an anonymous row readers can't see yet is unknown here too. Remove the line under this one.
    and (staff_id is not null or created_on < private.yard_today())
  ;
  if not found then raise exception 'Unknown feedback.'; end if;
end $$;

-- The sender has looked at "My feedback": every unseen reply to their own feedback is now seen. Nobody else's.
create function public.mark_feedback_seen() returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
begin
  update public.feedback_replies r set seen_at = now()
  from public.feedback f
  where f.id = r.feedback_id and f.staff_id = me.id and r.seen_at is null;
end $$;

-- What the inbox (p_mine false, readers) and "My feedback" (p_mine true) read. Rows: the caller is live staff and the
-- row is their own named feedback, or they read feedback and asked for all of it. Anyone else asking for all of it
-- gets only their own. mine: the caller sent it (never true for anonymous feedback). Names follow displayName in
-- src/domain/permissions.ts: the admin's carries " (KP)". Order: newest day first, named rows newest first, then the
-- anonymous rows (no time) by their random id.
create function public.feedback_items(p_mine boolean)
returns table (id uuid, body text, kind public.feedback_kind, status public.feedback_status, created_on date,
               created_at timestamptz, anonymous boolean, mine boolean, sender_name text)
language sql stable security definer set search_path = '' as $$
  select f.id, f.body, f.kind, f.status, f.created_on, f.created_at,
         f.staff_id is null,
         coalesce(f.staff_id = (select auth.uid()), false),
         case when s.role = 'admin' then s.name || ' (KP)' else s.name end
  from public.feedback f
  left join public.staff s on s.id = f.staff_id
  where (select private.is_staff())
    and (f.staff_id = (select auth.uid()) or (not coalesce(p_mine, true) and (select public.can_read_feedback())))
    -- ADVISOR DEFAULT (anonymous delay), awaiting Karlos: anonymous rows reach the readers from the yard day after they
    -- were sent, so watching the inbox can't time them. Remove this one line, and the marked line in reply_feedback
    -- and in set_feedback_status, to show them at once.
    and (f.staff_id is not null or f.created_on < private.yard_today())
  order by f.created_on desc, f.created_at desc nulls last, f.id;
$$;

-- The replies, with the author's name, on the same rule, newest first. seen: the sender has seen it, as a yes or no,
-- never when; a reply you wrote to your own feedback counts as seen. mine: a reply to the caller's own feedback;
-- unseen ones are the dot on the name menu.
create function public.feedback_reply_items(p_mine boolean)
returns table (id uuid, feedback_id uuid, body text, created_at timestamptz, seen boolean, mine boolean, author_name text)
language sql stable security definer set search_path = '' as $$
  select r.id, r.feedback_id, r.body, r.created_at,
         r.seen_at is not null or r.author_id = f.staff_id,
         coalesce(f.staff_id = (select auth.uid()), false),
         case when a.role = 'admin' then a.name || ' (KP)' else a.name end
  from public.feedback_replies r
  join public.feedback f on f.id = r.feedback_id
  join public.staff a on a.id = r.author_id
  where (select private.is_staff())
    and (f.staff_id = (select auth.uid()) or (not coalesce(p_mine, true) and (select public.can_read_feedback())))
  order by r.created_at desc, r.id;
$$;

revoke execute on function private.clean_feedback_text(text) from public, anon, authenticated;
revoke execute on function public.can_read_feedback() from public, anon;
revoke execute on function public.send_feedback(text, boolean, text) from public, anon;
revoke execute on function public.reply_feedback(uuid, text) from public, anon;
revoke execute on function public.set_feedback_status(uuid, text) from public, anon;
revoke execute on function public.mark_feedback_seen() from public, anon;
revoke execute on function public.feedback_items(boolean) from public, anon;
revoke execute on function public.feedback_reply_items(boolean) from public, anon;
grant execute on function public.can_read_feedback() to authenticated;
grant execute on function public.send_feedback(text, boolean, text) to authenticated;
grant execute on function public.reply_feedback(uuid, text) to authenticated;
grant execute on function public.set_feedback_status(uuid, text) to authenticated;
grant execute on function public.mark_feedback_seen() to authenticated;
grant execute on function public.feedback_items(boolean) to authenticated;
grant execute on function public.feedback_reply_items(boolean) to authenticated;

-- ADVISOR DEFAULT (reader logins), awaiting Karlos: a manager or general manager could take over a reader's login (reset
-- their PIN, or point their work email at themselves and use Forgot PIN or an emailed code) and then read every piece
-- of feedback. So only the admin resets a reader's PIN or sets their work email; anyone else gets the admin refusal.
-- A reader still changes their own PIN with Change PIN, sets their own work email under the ordinary rules (a general
-- manager can), and Forgot PIN works with the work email they have. The check comes after the rank checks, so a caller
-- who couldn't manage that person anyway gets the ordinary refusal and doesn't learn who reads feedback. Both bodies
-- are the latest ones (20261204000000_email_sign_in_code.sql) with only the four ADVISOR DEFAULT lines added;
-- create or replace keeps their grants. To undo: remove those four lines from each.
create or replace function public.set_work_email(p_staff uuid, p_email text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  t public.staff;
  v_email text := private.clean_work_email(p_email);
  v_old public.staff_emails;
begin
  if me.role not in ('manager', 'gm', 'admin') then perform private.deny(); end if;
  -- The person's reset links go first, before every staff row is locked: a link being used at this moment holds its
  -- token row and then needs a share lock on the staff row (its task_log row), so taking them the other way round could
  -- deadlock. A refusal below rolls this back.
  delete from private.pin_reset_tokens where staff_id = p_staff;
  delete from private.sign_in_codes where staff_id = p_staff;
  perform private.lock_staff();
  me := private.caller();
  select * into t from public.staff where id = p_staff;
  if not found then raise exception 'Unknown staff member.'; end if;
  if t.id = me.id and me.role = 'manager' then
    raise exception 'Ask RJ to change your own work email.';
  end if;
  perform private.check_staff_change(me, t, t.role, t.active);
  -- ADVISOR DEFAULT (reader logins): only the admin changes a feedback reader's login. To undo, remove this line and the three under it.
  if me.role <> 'admin' and t.id <> me.id and exists (select 1 from private.feedback_readers r where r.staff_id = t.id) then
    raise exception 'This login is managed by KP Enterprise.' using errcode = '42501';
  end if;
  select * into v_old from public.staff_emails where staff_id = p_staff;
  begin
    insert into public.staff_emails (staff_id, work_email, self_set_at)
    values (p_staff, v_email, case
      when p_staff <> me.id then null
      when v_old.work_email is distinct from v_email then now()
      else v_old.self_set_at end)
    on conflict (staff_id) do update set work_email = excluded.work_email, self_set_at = excluded.self_set_at;
  exception when unique_violation then
    raise exception 'Someone else already has that email.';
  end;
  insert into public.task_log (staff_id, action, target_staff_id) values (me.id, 'staff_changed', p_staff);
end $$;

create or replace function public.log_pin_reset(p_staff uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  t public.staff;
begin
  if me.role not in ('manager', 'gm', 'admin') then perform private.deny(); end if;
  delete from private.sign_in_codes where staff_id = p_staff;
  perform private.lock_staff();
  me := private.caller();
  if me.role not in ('manager', 'gm', 'admin') then perform private.deny(); end if;
  select * into t from public.staff where id = p_staff;
  if found and t.id = me.id then
    raise exception 'Use Change PIN on your Profile.';
  end if;
  if not found or not t.active then
    raise exception 'Only an active login can get a new PIN.';
  end if;
  if t.role = 'admin' then
    raise exception 'This login is managed by KP Enterprise.' using errcode = '42501';
  end if;
  if not private.outranks(me.role, t.role) then
    raise exception 'Only a general manager can reset a manager''s PIN.';
  end if;
  -- ADVISOR DEFAULT (reader logins): only the admin changes a feedback reader's login. To undo, remove this line and the three under it.
  if me.role <> 'admin' and exists (select 1 from private.feedback_readers r where r.staff_id = t.id) then
    raise exception 'This login is managed by KP Enterprise.' using errcode = '42501';
  end if;
  insert into public.task_log (staff_id, action, target_staff_id) values (me.id, 'pin_reset', p_staff);
end $$;
