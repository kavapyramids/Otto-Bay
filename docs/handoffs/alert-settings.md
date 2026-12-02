# Alert settings and reminders

Branch `alert-settings`, stacked on `profile-settings` (cut from `2042825`). Built 2 Dec 2026. Not pushed, not live.

What Karlos asked for (2 Dec 2026): switches for each kind of alert, made obvious, as phone notification settings and email notification settings; "email me when I get a job, like for the groomers" (built now, ready for when email is set up); and a reminder the day before a booked job, for the groomer it is for and the person who asked.

## What changed

- **Settings** (`src/pages/profile/AlertCards.tsx`, used by `SettingsPage.tsx`) has two cards in place of the single Alerts card:
  - **Phone notifications** (id `alerts`, so old `#alerts` links still land on it): the device on/off control (`AlertsSetup`, unchanged apart from reporting whether it is on), then one switch per kind. Disabled with "Turn on alerts for this device to choose which ones you get." while alerts are off here.
  - **Email notifications**: Car I asked for is ready (the old `email_ready_alerts` switch and rules), New job for me, Reminder. Disabled without a work email, with the old note. Hidden for the admin login.
  - Which switches show is `alertSwitches(role)` in `supabase/functions/_shared/alertRules.ts`: groomer (New job, Reminder; emails New job, Reminder), sales (Car ready and updates, Reminder; emails Car ready, Reminder), manager and GM (plus A job is flagged), admin (Car ready and updates, Flagged, Reminder; no emails).
  - Each switch is a checkbox with `role="switch"`, a 44px row, and On/Off written beside it. It moves on tap, saves, says "Phone alerts for new jobs are off." (and so on), and goes back with the plain refusal if saving fails. Only the tapped switch moves, so quick taps on two switches don't undo each other.
- **Database** (`supabase/migrations/20261210000000_alert_settings.sql`):
  - `public.alert_settings` (staff_id, push_new_job, push_my_requests, push_flagged, push_reminders, email_new_job, email_reminders). No row = column defaults: push on, email off. RLS: select own row only, while signed in as active staff. No insert/update/delete grants: writes go through the function. Select for `service_role` (send-alerts). Not in the Realtime publication.
  - `public.set_alert_setting(p_setting text, p_on boolean)`: security definer, empty search_path, `private.caller()` (so ended sessions and turned-off logins are refused with 42501). Refuses an unknown setting or a null value (22023), and the admin's email switches (22023, "The admin login has no email alerts."). Execute for `authenticated` only.
  - `private.reminders_sent (task_id, day)` and `private.send_reminders(p_now default now())`, scheduled by pg_cron as `send-reminders` at `0 4,5 * * *` (UTC). No execute for anyone but the owner.
- **send-alerts** (`supabase/functions/send-alerts/index.ts`): reads `alert_settings` for the people `alertFor` picks and skips pushes whose switch is off; emails a new job (`created` only) to groomers with New job emails on and a work email (`alertEmail`); takes a second request shape, `{ "reminder_task_ids": [...] }` (`parseAlertsRequest`, checked after the shared secret), re-reads those jobs and sends the reminders (`remindersFor`). Pushes are one generic `pushTo`.
- **Shared rules** (`_shared/alertRules.ts`): `AlertText.kind`, `ALERT_SETTINGS`, `DEFAULT_ALERT_SETTINGS`, `alertSettings(row)`, `pushWanted`, `alertSwitches`, `nextYardDay`, `remindersFor`, `parseAlertsRequest`, `alertEmail`.
- **Open app** (`src/components/Alerts.tsx`, `src/domain/alerts.ts`): the banner always shows; the sound and the system notification follow the phone switches. The switches load with the profile and reload when Settings saves one (`ottobay-alert-settings-changed` event).
- **Stores**: `MyProfile.alerts`, `DataStore.setAlertSetting`, in the Supabase store (reads `alert_settings`, calls the RPC) and the demo store (kept with the work email under the existing `-emails` key; profiles stored before this read as the defaults; same refusals). `database.types.ts` hand-edited (see below).

## Decisions

- **Defaults:** phone switches on (nobody's alerts change until they flip one), email switches off. The new reminder push is therefore on by default for everyone it applies to: it is new behaviour, but the brief lists it with the phone switches that default on. Say if reminders should start off.
- **Kinds:** a groomer's "moved to the top of your queue" counts as New job. Your own job being flagged counts as "updates on jobs I asked for"; someone else's is "A job is flagged". New-job emails are for new jobs only, not the top-of-queue edit.
- **The open app:** a switched-off kind still shows its banner on the board but makes no sound and no system notification. A summary banner ("4 new updates") is quiet only when every alert in it is.
- **Reminders:** one push and/or one email per person per evening, listing all their jobs. "Any groomer" jobs remind only the person who asked. Jobs that are queued or in progress count; done and cancelled don't. A job booked for tomorrow after the 5 pm run gets no reminder that day (only one run a day passes the 5 pm check). The marker is set before the post, so a failed send is not retried (never twice beats maybe once). Capped at 200 jobs a run.
- **Scheduler:** pg_cron at 04:00 and 05:00 UTC, with the 5 pm check in the function, so it is right in both daylight and standard time without changing the cron line. The post uses the existing Vault secrets and the existing secret check in send-alerts; no new secret.
- **Admin:** the RPC refuses the admin's email switches (better than `set_email_ready_alerts`, which still accepts them, unchanged). `set_alert_setting` refuses for any non-staff or ended session through `private.caller()`.
- **Roles not checked in the RPC:** a sales login could store `push_new_job`, but it has no effect (alertFor never gives sales a new-job alert). Kept simple on purpose.
- **"Emails aren't switched on for the shop" line:** skipped. The app can't tell (the Resend secrets are Edge Function secrets).
- **Load error words** on Profile and Settings are now "Couldn't load your details." (they cover the switches as well as the work email).
- **`database.types.ts`** was edited by hand (the local stack could not run here, see below): `alert_settings` Row/Insert/Update/Relationships and `set_alert_setting`, in the generator's shape. Regenerate after the migration is applied and check the diff is empty.

## Checks

- Unit tests, typecheck, lint (0 errors, the 2 known warnings), build, e2e: see the final report and the PR.
- **The local Supabase stack could not run on this machine:** Docker here is a remote engine (`ssh://dev-1`), so the CLI's health check on 127.0.0.1:54322 fails. `supabase/tests/alert_settings.test.sql` (pgTAP) was written but **not run**. The migration was run on PGlite with stub `vault`, `net`, `cron` and `auth` schemas: it applied, the RPC refused and saved as expected, and `send_reminders` posted only at 5 pm NZ (04:00 UTC in daylight time), once, with the two to-do jobs. Run `supabase test db` on a machine with local Docker before merging.

## Live steps (each needs Karlos's OK, by name)

1. **pg_cron:** check it is enabled or can be (Dashboard, Database, Extensions). The migration creates it (`create extension if not exists pg_cron with schema pg_catalog`) and fails as a whole if it can't.
2. **Migration:** apply `supabase/migrations/20261210000000_alert_settings.sql` (Supabase CLI or MCP, once). Then regenerate the types and compare with `src/data/database.types.ts`.
3. **Edge Functions:** redeploy `send-alerts` and `forgot-pin` (both import `_shared/alertRules.ts`), `verify_jwt` still false for both: `supabase functions deploy send-alerts --project-ref cfrrgqjdmtpgoapztesl` and the same for `forgot-pin`.
4. **No new secret or Vault entry.** Reminders and pushes use the existing `send_alerts_url` and `send_alerts_secret`. Emails need `RESEND_API_KEY`, `EMAIL_FROM` and `APP_URL`, as before.
5. Deploy the app as usual (Vercel API, as `kavapyramids`).

Order: migration first, then the functions (the old send-alerts ignores the new table, so the gap is harmless; the new send-alerts without the table would fail its settings read), then the app.

## How to test by hand

- **Demo, laptop and phone width:** sign in as Eyad, Profile, Settings. Two cards. Phone switches are disabled until "Turn on alerts" (allow notifications). Flip New job for me off: "Phone alerts for new jobs are off."; reload, still off. Email card: New job for me and Reminder, disabled with the work email note. As Rosie: Car ready and updates, Reminder; email Car I asked for is ready, Reminder. As Tracy: A job is flagged too, and "Ask RJ to add yours." With `?admin` as Karlos: phone card only.
- **Open app:** as Eyad with New job off, have Rosie send Eyad a job in another tab: the banner shows, no chime.
- **Live, after the steps above:** with a test login, turn a phone switch off and check the push stops; turn New job emails on with a work email and send that groomer a job; book a job for tomorrow and check the reminder arrives at 5 pm NZ. `select * from cron.job_run_details order by start_time desc limit 5;` shows the runs. On the local stack only, `select private.send_reminders('<a date> 17:00 Pacific/Auckland')` runs one by hand.

Screenshots: untracked `alert-shots/` in the worktree (groomer and manager, desktop and phone, light and dark).
