-- Phase 10, tasks 1 and 4 (data): work emails and the "car is ready" email switch.
-- Kept out of public.staff on purpose: every signed-in staff member reads the staff table, sign_in_list reads it for
-- people who aren't signed in, and a column grant there would break the app's select('*'). A table of its own gets
-- its own read policy: your own row, or everyone's for Tracy and RJ. It is not added to the supabase_realtime
-- publication (only task_log is published), so nothing here is ever sent through Realtime. Writes go through the two
-- functions below; send-alerts (service role) reads it to send the ready emails. Logins stay on the placeholder
-- <login>@groomersbay.test Auth addresses, so sign-in never needs or shows a real email.

create table public.staff_emails (
  staff_id uuid primary key references public.staff (id) on delete cascade,
  -- Null is no email yet. Stored trimmed and lower-case by private.clean_work_email.
  work_email text unique check (
    work_email = lower(work_email) and length(work_email) <= 254 and work_email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
  ),
  -- "Email me when a car I asked to have groomed is ready." Each person switches their own.
  email_ready_alerts boolean not null default false
);
revoke all on public.staff_emails from public, anon, authenticated;
grant select on public.staff_emails to authenticated;
alter table public.staff_emails enable row level security;
create policy "own email, or Tracy and RJ" on public.staff_emails for select to authenticated
  using ((select private.is_staff()) and (staff_id = (select auth.uid()) or (select private.my_role()) in ('manager', 'gm')));

-- Blank is none; otherwise trimmed, lower-case and a basic address shape. Same as workEmailProblem in
-- src/domain/permissions.ts.
create function private.clean_work_email(p_email text) returns text
language plpgsql immutable set search_path = '' as $$
declare
  v text := nullif(lower(trim(coalesce(p_email, ''))), '');
begin
  if v is not null and (length(v) > 254 or v !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$') then
    raise exception 'That doesn''t look like an email address.';
  end if;
  return v;
end $$;

-- Tracy and RJ add, change or clear someone's work email (null or blank clears it). Same rank rules as the other
-- staff changes (check_staff_change with the role and login unchanged): yourself, or someone you outrank. Logged as a
-- staff change, without the email.
create function public.set_work_email(p_staff uuid, p_email text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
  t public.staff;
  v_email text := private.clean_work_email(p_email);
begin
  if me.role not in ('manager', 'gm') then perform private.deny(); end if;
  perform private.lock_staff();
  me := private.caller();
  select * into t from public.staff where id = p_staff;
  if not found then raise exception 'Unknown staff member.'; end if;
  perform private.check_staff_change(me, t, t.role, t.active);
  begin
    insert into public.staff_emails (staff_id, work_email) values (p_staff, v_email)
    on conflict (staff_id) do update set work_email = excluded.work_email;
  exception when unique_violation then
    raise exception 'Someone else already has that email.';
  end;
  insert into public.task_log (staff_id, action, target_staff_id) values (me.id, 'staff_changed', p_staff);
end $$;

-- The signed-in person switches their own "car is ready" emails on or off. Nothing else changes, and nobody else's.
create function public.set_email_ready_alerts(p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
begin
  insert into public.staff_emails (staff_id, email_ready_alerts) values (me.id, coalesce(p_on, false))
  on conflict (staff_id) do update set email_ready_alerts = excluded.email_ready_alerts;
end $$;

revoke execute on function private.clean_work_email(text) from public, anon, authenticated;
revoke execute on function public.set_work_email(uuid, text) from public, anon;
revoke execute on function public.set_email_ready_alerts(boolean) from public, anon;
grant execute on function public.set_work_email(uuid, text) to authenticated;
grant execute on function public.set_email_ready_alerts(boolean) to authenticated;
