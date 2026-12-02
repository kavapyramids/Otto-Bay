-- Alert settings (2 Dec 2026): each person switches each kind of alert on or off, by phone and by email, and booked
-- jobs get a reminder the day before. Not written to run twice.
--
-- public.alert_settings: one row a person, made the first time they flip a switch. No row means the column defaults:
-- every phone alert on (so nobody's alerts change until they flip a switch) and the new emails off. The car-ready email
-- keeps its own switch (staff_emails.email_ready_alerts, set_email_ready_alerts). Each person reads only their own row;
-- writes go through set_alert_setting. send-alerts (service role) reads it to decide who gets which push and email
-- (supabase/functions/_shared/alertRules.ts). Not in the supabase_realtime publication.
--
-- Reminders: pg_cron runs private.send_reminders at 04:00 and 05:00 UTC. Only the run that falls at 5 pm at the yard
-- (04:00 in daylight time, 05:00 in standard time) does anything: it marks every job booked for tomorrow that is still
-- to do (private.reminders_sent, so a job is never reminded twice for a day) and posts their ids to send-alerts with
-- the same Vault address and secret as private.push_alert. send-alerts works out who to tell. Until both Vault secrets
-- exist nothing is marked or sent. pg_cron must be available: if it can't be created this migration fails as a whole.

set local lock_timeout = '5s';

create extension if not exists pg_cron with schema pg_catalog;

create table public.alert_settings (
  staff_id uuid primary key references public.staff (id) on delete cascade,
  push_new_job boolean not null default true,
  push_my_requests boolean not null default true,
  push_flagged boolean not null default true,
  push_reminders boolean not null default true,
  email_new_job boolean not null default false,
  email_reminders boolean not null default false
);
revoke all on public.alert_settings from public, anon, authenticated, service_role;
grant select on public.alert_settings to authenticated, service_role;
alter table public.alert_settings enable row level security;
create policy "own alert settings" on public.alert_settings for select to authenticated
  using (staff_id = (select auth.uid()) and (select private.is_staff()));

-- The signed-in person switches one of their own alerts on or off. Nobody else's, and only the six known switches.
-- The admin login has no work email, so it has no email switches.
create function public.set_alert_setting(p_setting text, p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
begin
  if p_setting is null or p_setting not in
     ('push_new_job', 'push_my_requests', 'push_flagged', 'push_reminders', 'email_new_job', 'email_reminders') then
    raise exception 'Unknown alert setting.' using errcode = '22023';
  end if;
  if p_on is null then raise exception 'Choose on or off.' using errcode = '22023'; end if;
  if me.role = 'admin' and p_setting like 'email\_%' then
    raise exception 'The admin login has no email alerts.' using errcode = '22023';
  end if;
  insert into public.alert_settings (staff_id) values (me.id) on conflict (staff_id) do nothing;
  update public.alert_settings set
    push_new_job = case when p_setting = 'push_new_job' then p_on else push_new_job end,
    push_my_requests = case when p_setting = 'push_my_requests' then p_on else push_my_requests end,
    push_flagged = case when p_setting = 'push_flagged' then p_on else push_flagged end,
    push_reminders = case when p_setting = 'push_reminders' then p_on else push_reminders end,
    email_new_job = case when p_setting = 'email_new_job' then p_on else email_new_job end,
    email_reminders = case when p_setting = 'email_reminders' then p_on else email_reminders end
  where staff_id = me.id;
end $$;
revoke execute on function public.set_alert_setting(text, boolean) from public, anon, service_role;
grant execute on function public.set_alert_setting(text, boolean) to authenticated;

-- Which jobs have had their reminder for which day. Rows older than 30 days are cleared by the next run.
create table private.reminders_sent (
  task_id uuid not null references public.tasks (id) on delete cascade,
  day date not null,
  sent_at timestamptz not null default now(),
  primary key (task_id, day)
);
alter table private.reminders_sent enable row level security;
revoke all on private.reminders_sent from public, anon, authenticated, service_role;

-- p_now is only for the tests; pg_cron calls it with no argument.
create function private.send_reminders(p_now timestamptz default now()) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (p_now at time zone 'Pacific/Auckland')::date;
  v_url text;
  v_secret text;
  v_ids uuid[];
begin
  if extract(hour from p_now at time zone 'Pacific/Auckland') <> 17 then return; end if;
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'send_alerts_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'send_alerts_secret';
  if v_url is null or v_secret is null then return; end if;
  delete from private.reminders_sent where day < v_today - 30;
  -- ponytail: at most 200 jobs a run (send-alerts' MAX_REMINDER_JOBS); more booked for one day get no reminder. Send in
  -- batches if a yard ever books that many.
  with fresh as (
    insert into private.reminders_sent (task_id, day)
    select t.id, v_today + 1 from public.tasks t
    where t.scheduled_for = v_today + 1 and t.status in ('queued', 'in_progress')
    order by t.id
    limit 200
    on conflict (task_id, day) do nothing
    returning task_id
  )
  select array_agg(task_id order by task_id) into v_ids from fresh;
  if v_ids is null then return; end if;
  perform net.http_post(
    url := v_url,
    body := jsonb_build_object('reminder_task_ids', to_jsonb(v_ids)),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-alerts-secret', v_secret),
    timeout_milliseconds := 5000
  );
end $$;
revoke execute on function private.send_reminders(timestamptz) from public, anon, authenticated, service_role;

select cron.schedule('send-reminders', '0 4,5 * * *', 'select private.send_reminders()');
