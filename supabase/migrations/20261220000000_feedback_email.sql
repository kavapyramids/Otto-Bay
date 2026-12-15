-- Phase 33, Slice A: every piece of feedback is emailed to the owners at once, and shows in the inbox at once (Karlos,
-- 15 Dec 2026). Pure ASCII. Not written to run twice.
--
-- 1. feedback_items, reply_feedback and set_feedback_status: as in 20261206000000_feedback.sql with the "ADVISOR
--    DEFAULT (anonymous delay)" line taken out of each, so an anonymous row reaches the readers (and can be marked) the
--    moment it is sent. Same signatures, so create or replace keeps their grants. Anonymous feedback still can't be
--    replied to, and still stores no sender and no time.
-- 2. set_feedback_status's refusal now names the statuses as the app shows them: "Working on it" is shown as
--    "Reviewed". The stored value stays 'working'.
-- 3. private.push_feedback, a trigger on public.feedback: on every insert it posts { "feedback_id": <id> } to
--    send-alerts, with the same Vault address and secret as private.push_alert. Only the id: send-alerts reads the row
--    with the service role and emails it to FEEDBACK_EMAIL_TO. The post is queued by pg_net and sent after the
--    transaction commits, so a refused send posts nothing. Until both Vault secrets exist nothing is posted, and any
--    error here is swallowed, so sending feedback never fails because of the email. No record is kept of what was
--    emailed (a "sent" table would add a timed row for each anonymous piece of feedback). Two other records do exist:
--    pg_net keeps a row per post in net._http_response for a few hours, with a time, and Supabase keeps its own function
--    logs. Neither holds the feedback id, and both need database or dashboard access.
--
-- Rollback: roll the app deployment back first. Then in one transaction: drop trigger feedback_email on public.feedback;
-- drop function private.push_feedback(); run the three functions from 20261206000000_feedback.sql (lines 136 to 177
-- and 195 to 212, as create or replace); delete this migration's row from supabase_migrations.schema_migrations.

-- 1. The three readers' functions, with no anonymous delay.
create or replace function public.reply_feedback(p_feedback uuid, p_body text) returns void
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

-- 2. A reader sets Received, Reviewed (stored as 'working') or Fixed, on named or anonymous feedback.
create or replace function public.set_feedback_status(p_feedback uuid, p_status text) returns void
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
  if v_status is null then raise exception 'Pick Received, Reviewed or Fixed.'; end if;
  update public.feedback set status = v_status where id = p_feedback;
  if not found then raise exception 'Unknown feedback.'; end if;
end $$;

create or replace function public.feedback_items(p_mine boolean)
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
  order by f.created_on desc, f.created_at desc nulls last, f.id;
$$;

-- 3. The email: post only the new row's id to send-alerts. Never the words or the sender.
create function private.push_feedback() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_url text;
  v_secret text;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'send_alerts_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'send_alerts_secret';
  if v_url is null or v_secret is null then return new; end if;
  perform net.http_post(
    url := v_url,
    body := jsonb_build_object('feedback_id', new.id),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-alerts-secret', v_secret),
    timeout_milliseconds := 5000
  );
  return new;
exception when others then
  return new;
end $$;
revoke execute on function private.push_feedback() from public, anon, authenticated, service_role;

create trigger feedback_email after insert on public.feedback for each row execute function private.push_feedback();
