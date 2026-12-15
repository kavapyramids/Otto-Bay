# Phase 33 build: alerts and feedback email

Built 15 Dec 2026 on branch `phase-33` from the approved blueprint and Karlos's answers in
`docs/handoffs/phase-33.md`. Nothing here is live. Read this with `CLAUDE.md`.

## What was built

1. **Feedback emailed at once** (`20261220000000_feedback_email.sql`, `send-alerts`).
   Every piece of feedback, anonymous included, shows in the inbox at once and is emailed to
   `FEEDBACK_EMAIL_TO`. An after-insert trigger, `private.push_feedback`, posts only
   `{ "feedback_id": <id> }` to send-alerts with the Vault address and secret that
   `private.push_alert` uses. send-alerts reads the row and sends one email. The email has the
   kind (Bug, Idea or Like), the words, the sender's name or Anonymous, and an "Open Ottobay"
   link to `/feedback/inbox`. It has no reply-to. The next-day wait for anonymous feedback is gone
   from `feedback_items`, `reply_feedback` and `set_feedback_status`. "Working on it" now shows
   as "Reviewed" (the stored value is still `working`). The send form's anonymous note says the
   email goes straight away.
2. **`car_moved`** (`20261220000100_car_moved_enum.sql`). This adds a new `log_action` value in
   its own transaction.
3. **Alert grid** (`20261220000200_alert_grid.sql`).
   - `alert_settings` gets five new columns: `push_car_ready` (copied from each row's
     `push_my_requests`), `push_car_moved` (null means the role's default), and
     `email_my_requests`, `email_flagged` and `email_car_moved`.
   - `set_alert_setting` takes all 11 names.
   - `private.car_place` writes where a car is, in the same words as `carPlace`.
   - `save_car` logs `car_moved` instead of `car_saved` when an existing car goes into a
     different bay or yard.
   - `private.push_alert` pushes for created, edited, finished and car_moved only.
4. **Rules** (`supabase/functions/_shared/alertRules.ts`). These are shared by the app,
   send-alerts and forgot-pin.
   - `alertSettings(row, role)` and `carMovedDefault(role)`.
   - `alertRows(role)` replaces `alertSwitches`.
   - New alert kinds: `car_ready` ("GBA202 is ready") and `car_moved` (the mover gets
     "GBA202 is now in ...", Tracy, RJ and the admin get "Eyad moved GBA202 to ...").
   - Started, claimed, reassigned and released alerts are gone.
   - `emailSwitch` decides which email switch an alert uses.
   - `feedbackEmail`, `feedbackFresh`, and `{ feedback_id }` in `parseAlertsRequest`.
5. **send-alerts**.
   - It sends the feedback email.
   - Each person's role decides their default switches.
   - It sends email for each `email_<kind>` switch that is on (new_job for created only,
     my_requests, flagged, car_moved). The admin is never mailed.
   - A groom that turns the car Ready is worked out once (the `car_status` row logged at the same
     moment by the same person). From it the asker gets one `car_ready` push and the car-ready
     email, never also a done alert.
   - A `car_moved` row (no task) is allowed through.
6. **App**.
   - Settings has one Alerts card: the device switch, then a grid with Alert, Email and Phone
     columns. Each switch is named like "New job for me, Email".
   - Phone switches wait until alerts are on for this device. Email switches need a work email
     and say so in today's words.
   - The iPhone Home Screen note is kept.
   - Car moves show in History ("Moved to Moorhouse, row 1, bay 4") and the activity feed. They
     alert the open app (not the mover's own device).
   - The demo store follows every rule above.
7. **Types** were regenerated on the dev server with `supabase gen types typescript` and committed
   as written.

## Decisions (and where the code differed from the blueprint)

- **Null `p_yard` in `save_car`** means "not in a yard": yard and bay must both be null, and on an
  existing car it takes the car out of its bay. That is logged as `car_saved`, not a move. A car
  going from not in a yard into a bay is a move.
- **Groomers can't send jobs** (`createTask` is refused to groomers in `permissions.ts`). So
  groomers have no "A job I asked for is done" or "Car is ready" row.
- **The replay limit for feedback emails** is `feedbackFresh`, built on `yardDate` (the yard's
  day). Feedback from today or yesterday at the yard is emailed; anything older sends nothing.
- **`alertEmail` escapes the HTML** (`escapeHtml` on the words and the link). The subject is plain
  text. `feedbackEmail` does the same.
- **The feedback email has an "Open Ottobay" link** to the inbox. The blueprint didn't list one.
- **`DEFAULT_ALERT_SETTINGS.push_car_moved` is `true`**. The role default is applied in
  `alertSettings`, so a sales or admin login with no choice gets `false`.
- **The demo store keeps only the switches a person flipped**, like an `alert_settings` row, so
  "car moved" follows the role until they pick.
- **The grid's card is called "Alerts"** (it keeps the `#alerts` address). A save says, for example,
  "New job for me: Phone is off."
- **pgTAP was run through `psql` in the database container**, the way the test files' headers
  describe, not through `supabase test db`. The dev server has no `pg_prove` image, and nothing
  was downloaded.
- **Commit 4 doesn't typecheck on its own.** The app catches up in commit 5, and the enum type in
  commit 6.

## Tests

- pgTAP, all 16 files, on the dev server's `groomers-bay` test stack after a clean
  `supabase db reset`: 2605 checks, none failing. Changed or new checks:
  - `feedback.test.sql`: at-once inbox, and the trigger posting only `{feedback_id}`. A refused send
    posts nothing, nothing is posted without the Vault secrets, and there are no grants.
  - `alert_settings.test.sql`: the new columns, defaults, backfill, new keys and admin refusals.
  - `everyone_moves_cars.test.sql`: `car_moved` against `car_saved`, `car_place` matching the app's
    words (a named bay included), grants, and a move queuing one push.
  - `booked_jobs.test.sql`: reassigned no longer pushes.
- Unit tests (Vitest):
  - `feedbackEmail`, `feedbackFresh` and the `{ feedback_id }` parsing.
  - The alert rules for every role, `car_ready` instead of a done alert, `car_moved`, the role
    defaults and `emailSwitch`.
  - The alert grid, demo store moves, the activity line and the admin's alerts.
- End-to-end: the alert grid (groomer, sales on a phone, manager), the one "GBB616 is ready" alert,
  and the car history's "Moved to ...".
- Dev server `check.sh all` at `f8536fe` (after the review fixes and with the status-dots work merged in): typecheck pass, lint 0 errors and 6 warnings, unit 1654 of 1654, build pass, end-to-end 274 passed and 16 skipped. pgTAP was not re-run for the review fixes: only comments changed in the migrations (the 2605-check run above stands).
- Email: no real email was sent. send-alerts sends nothing while `RESEND_API_KEY`, `EMAIL_FROM` or
  `FEEDBACK_EMAIL_TO` is unset.

## Live steps, in order

Each step needs Karlos's OK. Phase 30's migrations must already be on live. The order keeps the anonymous privacy
promise: until the new form wording is live, anonymous senders are still shown the old promise, so the feedback email
stays off until the last step. Between steps 1 and 3, anonymous feedback already shows in the inbox at once, and the
only inbox reader is the admin.

1. **Apply the three migrations, in this order, outside 03:55 to 06:00 UTC** (the reminder runs).
   Use the Supabase CLI or MCP, and check each file first: the byte length and MD5 below are of
   the committed file, LF line endings.

   | File | Bytes | MD5 |
   |---|---|---|
   | `20261220000000_feedback_email.sql` | 5585 | `caf9c60e5c41d71bda53f9633e7a6e0a` |
   | `20261220000100_car_moved_enum.sql` | 487 | `91ca44eafab1d23ba30c48e54a63c60e` |
   | `20261220000200_alert_grid.sql` | 11400 | `c1bd6f5d37bfc55b62cc631566530b7d` |

   Apply `..._car_moved_enum.sql` on its own (its own transaction) before `..._alert_grid.sql`.
   Until step 2, car moves push nothing. Keep the gap short.

   **Post-apply check:** confirm with a read-only query that `car_place`, `save_car`, `push_feedback` and
   `push_alert` all have the same owner, because `car_place` is callable only by its owner:
   `select proname, proowner::regrole from pg_proc where proname in ('car_place','save_car','push_feedback','push_alert');`
2. **Redeploy `send-alerts` and `forgot-pin` together** straight after, outside 03:55 to 06:00 UTC. Both import
   `_shared/alertRules.ts`. Use `supabase functions deploy send-alerts --project-ref <live ref>`,
   then the same for `forgot-pin` (add `--use-api` without Docker).
3. **Production deploy of the merged `main`** through the Vercel API (see CLAUDE.md), so the send form shows the new
   wording. Then check that `/`, `/office` and `/groomer` load, and that Settings shows the Alerts grid.
4. **Ask people with the app open to reload**, so nobody keeps the old send form.
5. **Only then Karlos sets the new secret himself:** `FEEDBACK_EMAIL_TO` (an Edge Function secret: the
   owners' inbox, one address), with `supabase secrets set FEEDBACK_EMAIL_TO=...
   --project-ref <live ref>`. Nobody else types or sees the value. This switches the feedback email on. Until it is
   set, no feedback email goes, and nothing else changes.

The old app is safe on the new database in between: its activity feed and car history skip
`car_moved` rows, and its settings use only the old switch names.

## Rollback, per step

- **App:** roll the production deployment back to the previous one in Vercel.
- **Functions:** redeploy `send-alerts` and `forgot-pin` from the previous `main` commit.
- **`20261220000200_alert_grid.sql`:** roll back the app and functions first, then follow the
  rollback in the file's header (one transaction: the old `save_car`, `push_alert`
  (`20261205000000_booked_jobs.sql` lines 226 to 250) and `set_alert_setting` (`20261210000000_alert_settings.sql`
  lines 41 to 63, run as `create or replace`, because the old file says `create function`), drop `private.car_place` and the five columns, delete its
  `schema_migrations` row). `car_moved` rows can stay.
- **`20261220000100_car_moved_enum.sql`:** nothing to do. An unused enum value is harmless, and
  Postgres can't drop one.
- **`20261220000000_feedback_email.sql`:** follow the rollback in the file's header (drop the
  trigger and `private.push_feedback`, put the three feedback functions back from
  `20261206000000_feedback.sql`, delete its `schema_migrations` row). Anonymous feedback then waits
  for the next yard day again.
- **Only `alert_grid`:** rolling it back means redeploying the old `send-alerts`, which also stops the feedback email.
- **Secret:** `supabase secrets unset FEEDBACK_EMAIL_TO` stops feedback email without a deploy.

## Open risks

- Supabase keeps its own invocation logs for send-alerts with request times. They are separate from
  ours and can't be turned off. An anonymous piece of feedback emailed at once can be matched by
  time, which is why the send form now says so.
- Between the migrations and the function redeploy, feedback isn't emailed (pg_net logs a refused
  post).

## Office layout change (owner's request, 15 Dec 2026)

The date line above Today so far is gone; the date and time (same format, yard time zone) are now small
and muted inside the Today so far card, under its heading. From lg up, Send a job is the first thing in
the right column (full width, only for people who can send). One button is visible at each width: the
floating slot below sm, the row above the board from sm to lg, the right column from lg.

## Phase 33 build done

All seven commits are on `phase-33`. Not done here: PR, live steps, and the dev server test copy
refresh (the advisor arranges it).

## Phase 33 done

Merged as PR #56 at `1ba71ff`. On 15 Dec 2026 the three migrations were applied to live, `send-alerts` (v26) and
`forgot-pin` (v22) were redeployed, `main` was deployed to production, Karlos set `FEEDBACK_EMAIL_TO`, and a feedback
email arrived in the owners' inbox (the app's first email). Still unproven on live: the car moved alert, and phone
alerts on a real iPhone.
