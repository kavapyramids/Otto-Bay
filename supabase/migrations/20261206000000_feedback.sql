-- Phase 15: feedback. Anyone signed in sends feedback (a bug, an idea, something they like), with their name or
-- anonymously. Only the feedback readers read it: the admin (always) and the people in private.feedback_readers,
-- which is set only by direct SQL, never through a function or the app. Readers reply to named feedback and set its
-- status; the sender sees their own named feedback, its status and the replies. Modelled on staff_emails: tables of
-- their own, row-level security for reads, writes only through the functions below. Not in the supabase_realtime
-- publication, not touched by reset_demo (real feedback is kept while demo mode is on), no push and no email yet: a
-- later Edge Function can read the replies with the service role. Not written to run twice.
--
-- Anonymity: an anonymous row has no sender and no time, only the yard day, and send_feedback returns no id for it.
-- The daily counter (private.feedback_sends) has only the person, the day and a count, never a feedback id or a time.
-- Signed-in staff get select on the feedback columns only, not the whole table, so they can't read system columns such
-- as xmin, whose transaction number would hint at when a row was sent. Ordering: newest day first, then the named
-- rows by time; anonymous rows within a day have no order (their ids are random).

create type public.feedback_kind as enum ('bug', 'idea', 'like');
create type public.feedback_status as enum ('received', 'working', 'fixed');

create table public.feedback (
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
create index feedback_created_on on public.feedback (created_on desc, created_at desc);

create table public.feedback_replies (
  id uuid primary key default gen_random_uuid(),
  feedback_id uuid not null references public.feedback (id),
  body text not null check (length(body) between 1 and 1000),
  author_id uuid not null references public.staff (id),
  created_at timestamptz not null default now(),
  -- Null until the sender has seen it: the "unseen reply" dot.
  seen_at timestamptz
);
create index feedback_replies_feedback_id on public.feedback_replies (feedback_id);

-- Who reads feedback besides the admin. Set only by direct SQL with Karlos's OK.
create table private.feedback_readers (
  staff_id uuid primary key references public.staff (id) on delete cascade
);

-- Sends per person per yard day, named and anonymous together. Past days are cleared on each send.
create table private.feedback_sends (
  staff_id uuid not null references public.staff (id) on delete cascade,
  day date not null,
  n integer not null,
  primary key (staff_id, day)
);

revoke all on public.feedback, public.feedback_replies, private.feedback_readers, private.feedback_sends
  from public, anon, authenticated;
grant select (id, body, kind, staff_id, status, created_on, created_at) on public.feedback to authenticated;
grant select (id, feedback_id, body, author_id, created_at, seen_at) on public.feedback_replies to authenticated;
alter table public.feedback enable row level security;
alter table public.feedback_replies enable row level security;
alter table private.feedback_readers enable row level security;
alter table private.feedback_sends enable row level security;

-- The caller reads feedback: an active admin, or an active person in feedback_readers, on a live session.
create function public.can_read_feedback() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.staff s
                 where s.id = (select auth.uid()) and s.active
                   and (s.role = 'admin' or exists (select 1 from private.feedback_readers r where r.staff_id = s.id)))
     and private.session_live();
$$;

create policy "own named feedback, or the readers" on public.feedback for select to authenticated
  using ((select private.is_staff()) and (staff_id = (select auth.uid()) or (select public.can_read_feedback())));
create policy "replies to own feedback, or the readers" on public.feedback_replies for select to authenticated
  using ((select private.is_staff()) and ((select public.can_read_feedback())
         or exists (select 1 from public.feedback f where f.id = feedback_replies.feedback_id and f.staff_id = (select auth.uid()))));

-- Feedback and reply text: trimmed (spaces, tabs, new lines), not blank, at most 1000 characters.
create function private.clean_feedback_text(p_text text) returns text
language plpgsql immutable set search_path = '' as $$
declare
  v text := regexp_replace(coalesce(p_text, ''), '^\s+|\s+$', '', 'g');
begin
  if v = '' then raise exception 'Write something first.'; end if;
  if length(v) > 1000 then raise exception 'Keep it to 1000 characters or fewer.'; end if;
  return v;
end $$;

-- Sends feedback. Returns the new id for named feedback and null for anonymous feedback, so nothing the sender's
-- client holds can tie them to the row later. At most 10 sends a yard day per person; a refused send stores nothing.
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
  delete from private.feedback_sends where day < v_day;
  insert into private.feedback_sends (staff_id, day, n) values (me.id, v_day, 1)
  on conflict (staff_id, day) do update set n = private.feedback_sends.n + 1
  returning n into v_n;
  if v_n > 10 then raise exception 'That''s 10 for today. You can send more tomorrow.'; end if;
  if p_anonymous then
    insert into public.feedback (body, kind, created_on) values (v_body, v_kind, v_day);
    return null;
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
  select staff_id into v_sender from public.feedback where id = p_feedback;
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
  update public.feedback set status = v_status where id = p_feedback;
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

-- What the inbox and "My feedback" read. security_invoker: row-level security decides the rows (a sender gets their
-- own named feedback, a reader gets all of it). Names follow displayName in src/domain/permissions.ts: the admin's
-- carries " (KP)". mine: the caller sent it (never true for anonymous feedback).
create view public.feedback_list with (security_invoker = true) as
  select f.id, f.body, f.kind, f.status, f.created_on, f.created_at,
         f.staff_id is null as anonymous,
         coalesce(f.staff_id = (select auth.uid()), false) as mine,
         case when s.role = 'admin' then s.name || ' (KP)' else s.name end as sender_name
  from public.feedback f
  left join public.staff s on s.id = f.staff_id;

-- The replies, with the author's name. mine: a reply to the caller's own feedback; unseen ones (seen_at null) are the
-- dot on the name menu.
create view public.feedback_reply_list with (security_invoker = true) as
  select r.id, r.feedback_id, r.body, r.created_at, r.seen_at,
         coalesce(f.staff_id = (select auth.uid()), false) as mine,
         case when a.role = 'admin' then a.name || ' (KP)' else a.name end as author_name
  from public.feedback_replies r
  join public.feedback f on f.id = r.feedback_id
  join public.staff a on a.id = r.author_id;

revoke all on public.feedback_list, public.feedback_reply_list from public, anon, authenticated;
grant select on public.feedback_list, public.feedback_reply_list to authenticated;

revoke execute on function private.clean_feedback_text(text) from public, anon, authenticated;
revoke execute on function public.can_read_feedback() from public, anon;
revoke execute on function public.send_feedback(text, boolean, text) from public, anon;
revoke execute on function public.reply_feedback(uuid, text) from public, anon;
revoke execute on function public.set_feedback_status(uuid, text) from public, anon;
revoke execute on function public.mark_feedback_seen() from public, anon;
grant execute on function public.can_read_feedback() to authenticated;
grant execute on function public.send_feedback(text, boolean, text) to authenticated;
grant execute on function public.reply_feedback(uuid, text) to authenticated;
grant execute on function public.set_feedback_status(uuid, text) to authenticated;
grant execute on function public.mark_feedback_seen() to authenticated;
