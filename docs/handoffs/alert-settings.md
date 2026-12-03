# Alert settings and reminders

Branch `alert-settings`, stacked on `profile-settings` (cut from `2042825`). Built 2 Dec 2026. Merged and live 2 Dec 2026 (PR #45; see "Phase 22 done" at the bottom).

What Karlos asked for (2 Dec 2026): switches for each kind of alert, made obvious, as phone notification settings and email notification settings; "email me when I get a job, like for the groomers" (built now, ready for when email is set up); and a reminder the day before a booked job, for the groomer it is for and the person who asked.

## What changed

- **Settings** (`src/pages/profile/AlertCards.tsx`, used by `SettingsPage.tsx`) has two cards in place of the single Alerts card:
  - **Phone notifications** (id `alerts`, so old `#alerts` links still land on it): the device on/off control (`AlertsSetup`, unchanged apart from reporting whether it is on), then one switch per kind. Disabled with "Turn on alerts for this device to choose which ones you get." while alerts are off here.
  - **Email notifications**: Car I asked for is ready (the old `email_ready_alerts` switch and rules), New job for me, Reminder. Disabled without a work email, with the old note. Hidden for the admin login.
  - Which switches show is `alertSwitches(role)` in `supabase/functions/_shared/alertRules.ts`: groomer (New job, Reminder; emails New job, Reminder), sales (Car ready and updates, Reminder; emails Car ready, Reminder), manager and GM (plus A job is flagged), admin (Car ready and updates, Flagged, Reminder; no emails).
  - Each switch is a checkbox with `role="switch"`, a 44px row, and On/Off written beside it. It moves on tap, saves, says "Phone alerts for new jobs are off." (and so on), and goes back with the plain refusal if saving fails. Only the tapped switch moves, so quick taps on two switches don't undo each other. While its save is in flight the tapped switch ignores taps (`aria-disabled` and `aria-busy`, not `disabled`, so keyboard focus stays on it).
  - Each card says "Getting your switches." until the profile arrives (no empty box, no "turn on alerts" note flashing up). The Phone card also says that, while the app is open, alerts always show on the board and the switches set the sound and the phone notifications.
- **Database** (`supabase/migrations/20261210000000_alert_settings.sql`):
  - `public.alert_settings` (staff_id, push_new_job, push_my_requests, push_flagged, push_reminders, email_new_job, email_reminders). No row = column defaults: push on, email off. RLS: select own row only, while signed in as active staff. No insert/update/delete grants: writes go through the function. Select for `service_role` (send-alerts). Not in the Realtime publication.
  - `public.set_alert_setting(p_setting text, p_on boolean)`: security definer, empty search_path, `private.caller()` (so ended sessions and turned-off logins are refused with 42501). Refuses an unknown setting or a null value (22023), and the admin's email switches (22023, "The admin login has no email alerts."). Execute for `authenticated` only.
  - `private.reminders_sent (task_id, day)`: which jobs have been claimed for which day. A row goes with its job (on delete cascade); rows over a month old are cleared by the next claim.
  - `private.reminder_jobs(day, ids)`: tomorrow's jobs still to do that nobody has claimed yet, at most 100, lowest id first (so send-alerts' follow-up read of them stays a short request). Shared by the two functions below so they read "tomorrow" and "still to do" the same way.
  - `private.send_reminders(p_now default now())`, scheduled by pg_cron as `send-reminders` at `*/10 4,5 * * *` (UTC, as `postgres`): in the 5 pm hour at the yard only, it posts the unclaimed jobs to send-alerts (30 second timeout). It claims nothing. No execute for anyone but the owner.
  - `private.claim_reminders_at(p_task_ids uuid[], p_now timestamptz)`: the claim. Inserts each job for tomorrow (`insert ... on conflict do nothing returning`) and returns the ones this call won. Refuses outside the 5 pm hour at the yard and anything but 1 to 100 ids (22023). Nobody can execute it but its owner; the tests call it with a fixed time.
  - `public.claim_reminders(p_task_ids uuid[])`: what send-alerts calls, a thin security-definer wrapper that passes `now()`. Execute for `service_role` only.
- **send-alerts** (`supabase/functions/send-alerts/index.ts`): reads `alert_settings` for the people `alertFor` picks; `eventSends` decides which pushes and new-job emails go. A second request shape, `{ "reminder_task_ids": [...] }` (`parseAlertsRequest`, checked after the shared secret), is refused outside the 5 pm hour at the yard (409); otherwise it claims the jobs (`claim_reminders`), re-reads the ones it won and sends them (`remindersFor`, `reminderSends`). Pushes and emails go with `Promise.allSettled` and the first failure is thrown after both. If `alert_settings` can't be read, pushes go as by default and no switch-governed email goes; if work emails can't be read, those emails are skipped and pushes still go (a fixed log line each). Work emails are read only for people who could get one. The car-ready email is independent, as before.
- **Shared rules** (`_shared/alertRules.ts`): `AlertText.kind`, `ALERT_SETTINGS`, `DEFAULT_ALERT_SETTINGS`, `alertSettings(row)`, `pushWanted`, `alertSwitches`, `nextYardDay`, `remindersFor`, `isReminderHour`, `parseAlertsRequest` (refuses both keys at once; upper-case ids read as lower case), `eventSends`, `reminderSends`, `reminderTag`, `alertEmail`.
- **Open app** (`src/components/Alerts.tsx`, `src/domain/alerts.ts`): the banner always shows; the sound and the system notification follow the phone switches. Until the switches have loaded the app stays quiet; if they can't load, the defaults (as send-alerts). They reload when Settings saves one (`ottobay-alert-settings-changed` event).
- **Stores**: `MyProfile.alerts`, `DataStore.setAlertSetting`, in the Supabase store (reads `alert_settings`, calls the RPC) and the demo store (kept with the work email under the existing `-emails` key; profiles stored before this read as the defaults; same refusals). `database.types.ts` hand-edited (see below).

## Decisions

- **Defaults:** phone switches on (nobody's alerts change until they flip one), email switches off. The new reminder push is therefore on by default for everyone it applies to: it is new behaviour, but the brief lists it with the phone switches that default on. Say if reminders should start off.
- **Kinds:** a groomer's "moved to the top of your queue" counts as New job. Your own job being flagged counts as "updates on jobs I asked for"; someone else's is "A job is flagged". New-job emails are for new jobs only, not the top-of-queue edit.
- **The open app:** a switched-off kind still shows its banner on the board but makes no sound and no system notification. A summary banner ("4 new updates") is quiet only when every alert in it is.
- **Reminders:** one push and/or one email per person per post, listing their jobs in it, with its own push tag (tomorrow's date and the lowest job id in the post), so a later post in the hour shows as a new notification instead of replacing the earlier one. "Any groomer" jobs remind only the person who asked. Jobs that are queued or in progress count; done and cancelled don't. At most 100 jobs a post.
- **Exactly once (review fix 3):** send-alerts claims each (job, day) through `claim_reminders` before it sends, and sends only the rows it won, so a replayed or doubled post sends nothing twice. Both it and the claim refuse outside the 5 pm hour at the yard. The cron function only posts jobs nobody has claimed. A claimed job whose send then fails is not retried (never twice beats maybe once).
- **Scheduler:** pg_cron every 10 minutes from 04:00 to 05:50 UTC (`*/10 4,5 * * *`), with the 5 pm check in the function, so the 5 pm hour gets six runs in both daylight and standard time. Changed from `0 4,5 * * *` (one run a day passing the check) so a post that never arrived is posted again by the next run, a 101st job goes out with the next run, and a job booked for tomorrow up to 5:50 pm still gets its reminder. Outside that hour a run returns at once. The post uses the existing Vault secrets and the existing secret check in send-alerts; no new secret.
- **Profile loaded twice on Settings** (once by the open app for its switches, once by the cards): left as is. Sharing it needs a context or cache across the whole app, more than a small change, for one small read.
- **Admin:** the RPC refuses the admin's email switches (better than `set_email_ready_alerts`, which still accepts them, unchanged). `set_alert_setting` refuses for any non-staff or ended session through `private.caller()`.
- **Roles not checked in the RPC:** a sales login could store `push_new_job`, but it has no effect (alertFor never gives sales a new-job alert). Kept simple on purpose.
- **"Emails aren't switched on for the shop" line:** skipped. The app can't tell (the Resend secrets are Edge Function secrets).
- **Load error words** on Profile and Settings are now "Couldn't load your details." (they cover the switches as well as the work email).
- **`database.types.ts`** was edited by hand (the local stack could not run here, see below): `alert_settings` Row/Insert/Update/Relationships, `set_alert_setting` and `claim_reminders`, in the generator's shape. Regenerate after the migration is applied and expect the same entries.

## Checks

- Unit tests, typecheck, lint (0 errors, the 2 known warnings), build, e2e: see the final report and the PR.
- **The local database tests have not been run.** Docker here is a remote engine (`ssh://dev-1`), so the local Supabase stack can't start on this machine. `supabase/tests/alert_settings.test.sql` (pgTAP) was written but not run: it will first run in CI (`supabase test db` in `.github/workflows/ci.yml`). The migration was run on PGlite with stub `vault`, `net`, `cron` and `auth` schemas: it applied, `set_alert_setting` refused and saved as expected, `send_reminders` posted only in the 5 pm hour and reposted unclaimed jobs, and `claim_reminders` won each job once, gave nothing on a replay and refused outside the hour.
- To show nothing is posted without both Vault secrets, one pgTAP step renames `send_alerts_secret` with `vault.update_secret(id, decrypted_secret, 'send_alerts_secret_off')` inside the rolled-back transaction (the documented positional form; the value is passed back unchanged).

## Live steps (each needs Karlos's OK, by name)

Do steps 2 and 3 in the same sitting, and never between 03:55 and 06:00 UTC (the reminder runs), which is 4:55 to 7:00 pm NZ in December.

1. **pg_cron:** check it is enabled or can be (Dashboard, Database, Extensions). The migration creates it (`create extension if not exists pg_cron with schema pg_catalog`) and fails as a whole if it can't.
2. **Migration:** apply `supabase/migrations/20261210000000_alert_settings.sql` (Supabase CLI or MCP, once). Then check `select username, schedule from cron.job where jobname = 'send-reminders';` gives `postgres`, `*/10 4,5 * * *`. Check `select r, has_function_privilege(r, 'public.claim_reminders(uuid[])', 'execute') from unnest(array['anon', 'authenticated', 'service_role']) r;` gives false, false, true. Regenerate the types and expect the same entries as `src/data/database.types.ts` (`alert_settings`, `set_alert_setting`, `claim_reminders`).
3. **Edge Functions:** redeploy `send-alerts` and `forgot-pin` (both import `_shared/alertRules.ts`), `verify_jwt` still false for both: `supabase functions deploy send-alerts --project-ref cfrrgqjdmtpgoapztesl` and the same for `forgot-pin`. The old send-alerts doesn't know the reminder request (it answers 400 and nothing is claimed), so this goes in the same sitting as step 2.
4. **No new secret or Vault entry.** Reminders and pushes use the existing `send_alerts_url` and `send_alerts_secret`. Emails need `RESEND_API_KEY`, `EMAIL_FROM` and `APP_URL`, as before.
5. Deploy the app as usual (Vercel API, as `kavapyramids`).
6. **The same evening, after 5 pm NZ,** with at least one job booked for the next day:
   - `select status, return_message, start_time from cron.job_run_details order by start_time desc limit 6;` (succeeded);
   - `select count(*) from private.reminders_sent where day = <tomorrow's date>;` is above 0 (send-alerts claimed them);
   - `select status_code, created from net._http_response order by created desc limit 6;` (200 from send-alerts; 409 means a post landed outside the 5 pm hour). Check this the same evening: pg_net keeps responses only a few hours.

## How to test by hand

- **Demo, laptop and phone width:** sign in as Eyad, Profile, Settings. Two cards. Phone switches are disabled until "Turn on alerts" (allow notifications). Flip New job for me off: "Phone alerts for new jobs are off."; reload, still off. Email card: New job for me and Reminder, disabled with the work email note. As Rosie: Car ready and updates, Reminder; email Car I asked for is ready, Reminder. As Tracy: A job is flagged too, and "Ask RJ to add yours." With `?admin` as Karlos: phone card only.
- **Open app:** as Eyad with New job off, have Rosie send Eyad a job in another tab: the banner shows, no chime.
- **Live, after the steps above:** with a test login, turn a phone switch off and check the push stops; turn New job emails on with a work email and send that groomer a job; book a job for tomorrow and check the reminder arrives at 5 pm NZ. `select * from cron.job_run_details order by start_time desc limit 5;` shows the runs. On the local stack only, `select private.send_reminders('<a date> 17:00 Pacific/Auckland')` runs one by hand.

Screenshots: untracked `alert-shots/` in the worktree (groomer and manager, desktop and phone, light and dark).

## Phase 22 done (2 Dec 2026)
- PR #45 ("Phase 22: Phone and email alert switches and day-before reminders") merged into `main` as `ebac8db` (the `main` head). Phase 21 (PR #44, `b64f2fa`) went in first.

### Go-live: Wed 2 Dec 2026, from 8:20 pm NZDT
- Migration `20261210000000_alert_settings` applied once through the Supabase MCP. Live version `20261202072705`, byte-identical to the repo file.
- `send-alerts` v17 to v18 and `forgot-pin` v12 to v13, both ACTIVE with `verify_jwt` false.
- Production deployment `dpl_FN9ReXmf1dGu9ftnb3q5hptSeqKx` READY, built from `ebac8db`. `/`, `/office` and `/groomer` on both addresses and `/profile/settings` returned 200.

### Checks after the apply
- Cron job `send-reminders` runs as `postgres` on `*/10 4,5 * * *`.
- `claim_reminders` can be run by `service_role` only; `set_alert_setting` by `authenticated` only.
- `private.reminders_sent` and `public.alert_settings` had 0 rows.
- `pg_cron` 1.6.4 was installed by the migration.
- Two new advisor findings, both by design: INFO "RLS enabled, no policy" on `private.reminders_sent` (only the service role reaches it), and WARN on `public.set_alert_setting` (security definer, the same class as the other app functions).

### Still to do: check the first reminder run
The first run is Thu 3 Dec 2026, 5:00 to 5:50 pm NZDT. Check it that evening (pg_net keeps responses only a few hours) with these read-only queries:
```sql
select count(*) from public.tasks where scheduled_for = '2026-12-04' and status in ('queued','in_progress');
select status, return_message, start_time from cron.job_run_details where jobid = (select jobid from cron.job where jobname = 'send-reminders') order by start_time desc limit 6;
select count(*) from private.reminders_sent where day = '2026-12-04';
select status_code, created from net._http_response order by created desc limit 6;
```
Expect "succeeded" in the run details and 200 from send-alerts. A 409 means a post landed outside the 5 pm hour.

### Open product questions (not yet answered by Karlos)
- Reminder phone alerts start ON for everyone they apply to. Should they start off?
- A switched-off alert still shows its banner on the board in the open app (no sound, no notification). Is that right?
- A job booked for tomorrow after 5:50 pm gets no reminder.
- A failed reminder send is not retried (never twice beats maybe once).
