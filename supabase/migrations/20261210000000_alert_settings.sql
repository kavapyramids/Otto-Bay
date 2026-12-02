-- Alert settings (2 Dec 2026): each person switches each kind of alert on or off, by phone and by email, and booked
-- jobs get a reminder the day before. Not written to run twice.
--
-- public.alert_settings: one row a person, made the first time they flip a switch. No row means the column defaults:
-- every phone alert on (so nobody's alerts change until they flip a switch) and the new emails off. The car-ready email
-- keeps its own switch (staff_emails.email_ready_alerts, set_email_ready_alerts). Each person reads only their own row;
-- writes go through set_alert_setting. send-alerts (service role) reads it to decide who gets which push and email
-- (supabase/functions/_shared/alertRules.ts). Not in the supabase_realtime publication.
--
-- Reminders: pg_cron runs private.send_reminders every 10 minutes from 04:00 to 05:50 UTC. Only the runs in the 5 pm hour
-- at the yard (04:xx in daylight time, 05:xx in standard time) do anything: each posts the ids of the jobs booked for
-- tomorrow that are still to do and that nobody has claimed yet (at most 100) to send-alerts, with the same Vault
-- address and secret as private.push_alert. send-alerts refuses reminders outside that hour, claims each job for its
-- day through public.claim_reminders (service role only; a job is claimed once, so a replayed or doubled post sends
-- nothing twice) and sends only the jobs it won. A post that never arrived, or a 101st job, is picked up by the next
-- run in the hour. A claimed job whose send then fails is not retried: never twice beats maybe once. Until both Vault
-- secrets exist nothing is posted or claimed. pg_cron must be available: if it can't be created this migration fails
-- as a whole.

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

-- Which jobs have had their reminder for which day (claimed by send-alerts). A row goes with its job; rows older than
-- 30 days are cleared by the next claim.
create table private.reminders_sent (
  task_id uuid not null references public.tasks (id) on delete cascade,
  day date not null,
  sent_at timestamptz not null default now(),
  primary key (task_id, day)
);
alter table private.reminders_sent enable row level security;
revoke all on private.reminders_sent from public, anon, authenticated, service_role;

-- The ids of tomorrow's jobs still to do that nobody has claimed yet, at most 100, lowest id first (so send-alerts'
-- follow-up read of them stays a short request). Shared by the
-- cron post and the claim, so both read "tomorrow" and "still to do" the same way.
create function private.reminder_jobs(p_day date, p_ids uuid[] default null) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select t.id from public.tasks t
  where t.scheduled_for = p_day and t.status in ('queued', 'in_progress')
    and (p_ids is null or t.id = any (p_ids))
    and not exists (select 1 from private.reminders_sent r where r.task_id = t.id and r.day = p_day)
  order by t.id
  limit 100;
$$;
revoke execute on function private.reminder_jobs(date, uuid[]) from public, anon, authenticated, service_role;

-- send-alerts claims the jobs it was posted before it sends anything, and gets back the ones it won: each job once a
-- day, however often the post is replayed. Only in the 5 pm hour at the yard (at p_now), and only for jobs booked for
-- tomorrow that are still to do. The tests call this one with a fixed time; nobody else can call it.
create function private.claim_reminders_at(p_task_ids uuid[], p_now timestamptz) returns uuid[]
language plpgsql security definer set search_path = '' as $$
declare
  v_day date := (p_now at time zone 'Pacific/Auckland')::date + 1;
  v_won uuid[];
begin
  if extract(hour from p_now at time zone 'Pacific/Auckland') is distinct from 17 then
    raise exception 'Reminders go out at 5 pm at the yard.' using errcode = '22023';
  end if;
  if coalesce(cardinality(p_task_ids), 0) not between 1 and 100 then
    raise exception 'Send 1 to 100 job ids.' using errcode = '22023';
  end if;
  delete from private.reminders_sent where day < v_day - 31;
  with won as (
    insert into private.reminders_sent (task_id, day)
    select id, v_day from private.reminder_jobs(v_day, p_task_ids) as id
    on conflict (task_id, day) do nothing
    returning task_id
  )
  select coalesce(array_agg(task_id order by task_id), '{}') into v_won from won;
  return v_won;
end $$;
revoke execute on function private.claim_reminders_at(uuid[], timestamptz) from public, anon, authenticated, service_role;

-- What send-alerts calls: the claim, now. The service role only: nobody signed in can call it.
create function public.claim_reminders(p_task_ids uuid[]) returns uuid[]
language sql security definer set search_path = '' as $$
  select private.claim_reminders_at(p_task_ids, now());
$$;
revoke execute on function public.claim_reminders(uuid[]) from public, anon, authenticated;
grant execute on function public.claim_reminders(uuid[]) to service_role;

-- Posts tomorrow's unclaimed jobs to send-alerts, in the 5 pm hour at the yard only. Claims nothing itself.
-- p_now is only for the tests; pg_cron calls it with no argument.
create function private.send_reminders(p_now timestamptz default now()) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_url text;
  v_secret text;
  v_ids uuid[];
begin
  if extract(hour from p_now at time zone 'Pacific/Auckland') is distinct from 17 then return; end if;
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'send_alerts_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'send_alerts_secret';
  if v_url is null or v_secret is null then return; end if;
  select array_agg(id order by id) into v_ids
  from private.reminder_jobs((p_now at time zone 'Pacific/Auckland')::date + 1) as id;
  if v_ids is null then return; end if;
  perform net.http_post(
    url := v_url,
    body := jsonb_build_object('reminder_task_ids', to_jsonb(v_ids)),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-alerts-secret', v_secret),
    timeout_milliseconds := 30000
  );
end $$;
revoke execute on function private.send_reminders(timestamptz) from public, anon, authenticated, service_role;

-- Every 10 minutes from 04:00 to 05:50 UTC, so the 5 pm hour at the yard gets six runs in both daylight and standard
-- time: a later run in the hour posts what an earlier one couldn't.
select cron.schedule('send-reminders', '*/10 4,5 * * *', 'select private.send_reminders()');
