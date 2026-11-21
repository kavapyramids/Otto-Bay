-- Phase 7, task 1: alerts when the app is closed (Web Push).
-- Each device that turned alerts on has a row here. A new task_log row that can make an alert calls the
-- send-alerts Edge Function (through pg_net), which works out who to tell with the same rules as the app
-- (supabase/functions/_shared/alertRules.ts) and sends the pushes.
-- The function's address and shared secret live in Supabase Vault (send_alerts_url, send_alerts_secret), set by
-- hand once; until both exist, nothing is sent.

create extension if not exists pg_net with schema extensions;

create table public.push_subscriptions (
  -- Only the browsers' real push services (Chrome, Safari, Firefox, Edge), so send-alerts never posts anywhere else.
  endpoint text primary key check (
    endpoint ~ '^https://([a-z0-9-]+\.)*(fcm\.googleapis\.com|push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)/'
    and length(endpoint) <= 1000
  ),
  staff_id uuid not null references public.staff (id) on delete cascade,
  p256dh text not null check (length(p256dh) between 1 and 200),
  auth text not null check (length(auth) between 1 and 100),
  -- "Android phone", "iPhone": shown to the person, never used for anything else.
  device text not null default '' check (length(device) <= 100),
  created_at timestamptz not null default now()
);
create index push_subscriptions_staff_id on public.push_subscriptions (staff_id);
revoke all on public.push_subscriptions from anon, authenticated;
grant select on public.push_subscriptions to authenticated;
alter table public.push_subscriptions enable row level security;
create policy "own subscriptions" on public.push_subscriptions for select to authenticated
  using (staff_id = (select auth.uid()) and (select private.is_staff()));

-- Turn alerts on for this device. A device someone else used before becomes this person's. Each person keeps
-- their 5 newest devices; older ones are dropped.
create function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_device text default '')
returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
begin
  insert into public.push_subscriptions (endpoint, staff_id, p256dh, auth, device)
  values (p_endpoint, me.id, p_p256dh, p_auth, coalesce(p_device, ''))
  on conflict (endpoint) do update
    set staff_id = excluded.staff_id, p256dh = excluded.p256dh, auth = excluded.auth, device = excluded.device, created_at = now();
  delete from public.push_subscriptions
  where staff_id = me.id
    and endpoint not in (select endpoint from public.push_subscriptions where staff_id = me.id order by created_at desc limit 5);
end $$;

-- Turn alerts off for this device (only your own).
create function public.remove_push_subscription(p_endpoint text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := private.caller();
begin
  delete from public.push_subscriptions where endpoint = p_endpoint and staff_id = me.id;
end $$;

revoke execute on function public.save_push_subscription(text, text, text, text) from public, anon;
revoke execute on function public.remove_push_subscription(text) from public, anon;
grant execute on function public.save_push_subscription(text, text, text, text) to authenticated;
grant execute on function public.remove_push_subscription(text) to authenticated;

-- Calls send-alerts for each new log row that can make an alert. Sample rows from reset_demo are in the past and
-- are skipped. A failure here never blocks the write: the in-app banners still work.
create function private.push_alert() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_url text;
  v_secret text;
begin
  if new.action not in ('created', 'edited', 'started', 'finished') or new.at < now() - interval '2 minutes' then
    return new;
  end if;
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'send_alerts_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'send_alerts_secret';
  if v_url is null or v_secret is null then return new; end if;
  perform net.http_post(
    url := v_url,
    body := jsonb_build_object('log_id', new.id),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-alerts-secret', v_secret),
    timeout_milliseconds := 5000
  );
  return new;
exception when others then
  return new;
end $$;
revoke execute on function private.push_alert() from public, anon, authenticated;

create trigger task_log_push after insert on public.task_log for each row execute function private.push_alert();
