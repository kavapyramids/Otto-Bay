# Handoff: Phase 26 (the calendar month grid)

**Status: merged (PR #50, `43bf297`) and live since 8 Dec 2026; see "Phase 26 done" at the bottom. Built on branch `phase-26-calendar` (3 Dec 2026).** Karlos approved the plan on 3 Dec 2026 ("We will go on the calendar plan") with the recommended answers below. Loop rules: `loop-advisor-fable.md`.

## Goal
Karlos, in his words: "the calendar. I would like the calendar to actually like show the dates like a grid. I want there to be an actual calendar, so they can see the dates and everything of the month."

The Calendar tab (`/calendar`) shows one week of booked jobs today. Replace the week view with a month grid, so people see the dates and what is booked across the month.

**Done when:** the Calendar tab shows a Monday to Sunday month grid with a job count on each day, a tapped day lists its jobs (with Edit and Cancel as before), and the month arrows stop at the current month and at the month holding today plus 90 days.

## What the user sees
- **Heading and buttons.** The month, like "December 2026", with Previous month, This month and Next month buttons (at least 44 px high). No new tab and no week-list toggle.
- **The grid.** Monday to Sunday, six rows of seven, column heads Mon to Sun. Each day shows its date number and a count of booked jobs.
  - Today has a brand-coloured ring and "Today" in its label (never colour alone).
  - A groomer sees a filled marker on days with a job named for them ("x for you" in the label). Jobs for Any groomer count for everyone and get no personal marker.
  - Phones (under about 400 px): the count only. From tablet width: small priority dots too, with the words in the label.
  - Days in the past or more than 90 days ahead are greyed and cannot be tapped. The month arrows stop at the current month and at the month holding today plus 90 (the same rule as `bookedDayProblem`).
- **Tapping a day.** On a phone its jobs list under the grid with the date as a heading. On a laptop the grid is on the left and a side panel on the right holds the same list. The cards are the existing `CalendarJob` card, Edit and Cancel unchanged. The selected day is kept in the address (`/calendar?day=2026-12-03`); today is selected by default.
- **Keyboard and screen reader.** The grid is one tab stop. Arrow keys move by a day or a week, Home and End go to the week's start and end, Page up and Page down change month. Each day is one button labelled like "Thursday 3 December, 4 jobs" or "Today, Thursday 3 December, no jobs". The month heading is a polite live region. After an edit or cancel, focus goes back to the card, or to the day when the card has gone.

## Slices
1. **Date maths** in `src/domain/calendar.ts`, tests first: `monthGrid`, `stepMonth`, `canStepMonthBack`, `canStepMonthForward`, `monthLabel`, `fullDayLabel`. Days stay `'YYYY-MM-DD'` strings through noon UTC, so daylight saving cannot move a day. `bookedByDay` is reused as it is.
2. **`src/components/MonthGrid.tsx`**: the grid, labels, roving focus and keys. Brand tokens only, borders not shadows.
3. **`src/pages/Calendar.tsx`**: month state from the address, the buttons, the day's list and the side panel; the week code goes.
4. **Tests:** component tests for the grid, `Calendar.test.tsx` updated, `e2e/calendar.spec.ts` updated (fixed clock).
5. **Docs and screenshots:** CHANGELOG line, the Layout line in `CLAUDE.md`, screenshots in `docs/handoffs/screens/phase-26/`.

## Tests
- Unit (`calendar.test.ts`): Monday start, a month starting on a Sunday, a six-row month, the September and April NZ daylight-saving weekends, steps at the booking limits, the labels.
- Component (`MonthGrid.test.tsx`): roles, labels, today, the groomer's marker, disabled days, arrow, Home, End and Page keys.
- Page (`Calendar.test.tsx`): the month, tapping a day, stepping, the limits, Edit and Cancel.
- End to end (`e2e/calendar.spec.ts`, fixed clock, desktop and phone): month heading, tap a day and see its jobs, next month, limit buttons disabled, Edit and Cancel still work.

## What is not included
- No new read: the tasks are already in memory. No database change for the calendar itself (the admin naming below, added 8 Dec 2026, has one migration). Every role sees the same Calendar as before.
- The Send a job date field stays the native date input.
- Past days do not show finished jobs.
- No drag to reschedule and no booking by tapping an empty day.
- No calendar library; date-fns 4 is already installed.

## Decisions
**Karlos, 3 Dec 2026:** go with the calendar plan, recommended answers:
- One month grid replaces the week view; no toggle back to a week list.
- Monday to Sunday, matching the week the old view used.
- Selected day in the address; today by default.
- Booking limits unchanged: today up to 90 days ahead.

**Build decisions (mine, shown so they can be changed):**
- The selected day is the only state (in the address). The month shown is the month of the selected day. The month buttons move the selected day to the same date in the next or last month, clamped into the bookable range. "This month" selects today.
- Days from the neighbouring months that show in the grid and are inside the booking range are dimmed but tappable; tapping one moves to that month.
- The arrow keys select as they move (one state, no separate "focused but not selected" day), and replace the address entry so Back is not filled with days.
- The side panel appears from 1024 px wide; tablets get the list under the grid, with the priority dots.

## Built, and how
- Date labels (`fullDayLabel`, `monthLabel`, `dayLabel`) and `stepMonth` are written by hand from the UTC fields of the noon-UTC date, not with date-fns/`TZDate`: under Playwright's fake clock `TZDate` moved every label one day, so the tests could not trust it. Same output on a real clock. The week code (`stepWeek`, `canStepBack`, `canStepForward`) is gone.
- `MonthGrid` keeps a cursor so keys pressed while the page redraws (a held arrow) carry on from the right day, and keys its rows and cells by position so a focused button stays the same element when the month changes.
- `focusJob` takes an optional fallback selector, so a cancelled card hands focus to the day in the grid.

## Checks (3 Dec 2026)
- `npm run typecheck`, `npm run lint` (0 errors; the 2 known warnings in `src/state.tsx`), `npm run build`: clean.
- `npm run test`: 1089 unit tests pass (84 files).
- `npm run test:e2e`: 184 passed, 8 skipped. The calendar spec was repeated three times at four workers with no failure.
- Screenshots at 390 by 844 and 1280 by 800, light and dark, as a manager (Rosie) and as a groomer (Eyad), in `docs/handoffs/screens/phase-26/`.

## Karlos's review, 4 Dec 2026: an inverted grid
Karlos: "I like the design so far", and he accepted the three build choices above (dimmed neighbouring-month days are tappable; the arrow keys select as they move; the side panel starts at laptop width). He asked for the same idea as the yard map: the calendar white in dark mode and black in light mode, so it stands out.

**Done:** the month grid sits on an inverted panel, `panel-inverse`: asphalt (#0E1B24) in light mode, pale (#DCE3E6, the map's `lot-slab` value) in dark mode. The heading, the month buttons and the day's list or side panel keep the normal page theme: the heading and buttons are controls and reading text, and the panel is the thing that stands out. Putting the heading inside the panel is a two-line change if he prefers it.

**Tokens** (`src/index.css`, `docs/brand/tokens.json`, `docs/brand/brand-guide.md`; light / dark): `panel-inverse` #0E1B24 / #DCE3E6, `-ink` #EAF2F4 / #0E1B24, `-muted` #9DB0B8 / #40525B, `-line` #5A6F7A / #6B7F89, `-accent` #3CC8C4 / #075E66, `-on-accent` #04262A / #FFFFFF, `-high` #FF7A7A / #C62828, `-medium` #F5C542 / #8A5F00 (low priority uses `-muted`). Ink, muted, accent, on-accent and the priority colours reuse existing brand values; only `-line`, the dark `-muted` and the panel itself are new.

**States:** today = thick accent ring (when it is also the picked day, an inner ring in `-on-accent`); picked day = accent fill with `-on-accent` text; days with jobs = count pill (panel colour, ink text) with priority dots from tablet width; for you = small square (accent on the panel, `-on-accent` on the picked day); closed days = no border, muted words at 70% (not tappable); neighbouring-month days = muted words, tappable; hover = accent border; keyboard focus = accent outline. The words in the labels are unchanged, so no state is colour alone. Forced colours: borders stay, the picked day uses Highlight / HighlightText, today keeps its thick border (checked with Playwright's forced-colours emulation).

**Contrast** (WCAG 2.x; text needs 4.5:1, large text and non-text 3:1):

| Pair | Light mode (dark panel) | Dark mode (pale panel) | Needs |
|---|---|---|---|
| Day numbers and counts: ink on panel | 15.4 | 13.5 | 4.5 |
| Column heads, neighbouring days: muted on panel | 7.8 | 6.3 | 4.5 |
| Picked day: on-accent on accent | 7.8 | 7.5 | 4.5 |
| Day borders and panel edge: line on panel | 3.3 | 3.2 | 3 |
| Panel edge against the page background | 4.9 | 4.5 | 3 |
| Today ring, focus ring, hover border: accent on panel | 8.5 | 5.8 | 3 |
| Picked day against the panel (fill) | 8.5 | 5.8 | 3 |
| For-you marker: accent on panel / on-accent on accent | 8.5 / 7.8 | 5.8 / 7.5 | 3 |
| High priority dot on panel | 6.9 | 4.3 | 3 |
| Medium priority dot on panel | 10.8 | 4.4 | 3 |
| Low priority dot: muted on panel | 7.8 | 6.3 | 3 |
| Closed day words (70% muted; not tappable, so exempt) | 4.5 | 3.2 | none |

Everything passes. The dark-mode priority dots are the lowest (4.3 to 4.4) and still clear 3:1; they also come with the count and the words in the label.

**Screenshots:** the eight new ones are in `screens/phase-26/` (390 by 844 and 1280 by 800, light and dark, Rosie and Eyad, 3 Dec 2026 clock, jobs on the 4th, 7th, 15th and 2 Jan). The first version is kept in `screens/phase-26/before-invert/`.

**Checks (4 Dec 2026):** typecheck, build clean; lint 0 errors and the same 3 warnings as before the change (2 in `state.tsx`, 1 in `MonthGrid.tsx` about `focusDay` being read in the effect before it is declared; not from this change); unit 1089 pass; calendar e2e spec passes; full e2e 184 passed, 8 skipped (the same as before the change; run on a spare port).

**Review fixes (4 Dec 2026):** review verdict: Approve, no critical or high. Three small fixes: (1) `MonthGrid.tsx` declares `focusDay` above the effect that uses it, which clears its lint warning; (2) `Calendar.test.tsx` runs on a fixed clock (only `Date` is faked, so `userEvent` is unaffected) and the month-stepping helper that only coped with the real date is gone; (3) `Calendar.tsx` draws the jobs list only when the day has jobs, so an empty day shows just "Nothing booked for this day." (test added).


## Rebase onto `main` and a flaky test (8 Dec 2026)
- **Rebased** onto `origin/main` (`69e8894`, Phases 1 to 25 and 27). One conflict, in the `CLAUDE.md` Layout lines: kept `main`'s text and re-added this phase's `MonthGrid.tsx` entry and "month, week and day maths". No migration or function change in this phase, so nothing else moved.
- **Flaky `e2e/map-keys.spec.ts` ("the map is one tab stop ...")**: real cause was in the test. Escape closes the bay's pop-up, and the page hands focus back to the bay in the dialog's `close` event. That event can land after the dialog stops counting as open, so the test's `toHaveCount(0)` passed early, then the test focused the bay and pressed Tab, and the late event pulled focus back onto the bay (the failing run showed focus on the very bay that had been opened). Fixed by waiting for the bay to be focused after Escape, the behaviour the page promises. No sleeps or retries. It failed about 1 run in 5 on the Windows PC before; after the fix 40 of 40 passed there, and the spec passed 15 repeats on the dev server.
- **`e2e/alert-settings.spec.ts:33` (the Eyad button timeout) and the map-zoom "iPad portrait" test:** each seen once; no race found and neither reproduced in repeated runs on the dev server, so left alone.
- **Docs carried over from Phase 27:** `phase-27.md` rollback uses live's real migration version and has a "Phase 27 done" note; `session-notes.md` records Phase 27 live and the no-testing-on-live rule; `CLAUDE.md` has the no-testing-on-live rule (live description and Rules); the first-time and Profile screenshots in `screens/phase-27/` are retaken (demo data) with the current rule line.

## What the admin login did is for the admin only (8 Dec 2026)
Karlos: "Users cannot see what the super admin did. They can only see people on site." Rides in this phase's PR (one PR per phase).

**What staff see now**
- Wherever something the admin login did still has to show (a job it sent, is on, or finished; the asker on a card; the Calendar; Today so far; the reports' "asked by"; a damage note or photo it added; History and its CSV; the activity feed; a push or email), the name is **Office**, not "Karlos (KP)".
- Only the admin login itself sees the admin's own actions in History and the activity feed, and only the admin sees "Karlos (KP)". A general manager sees Office like everyone else.
- A refused claim says "Office's already on it." or "That job is for Office." when the job is the admin's.
- Feedback is unchanged: staff write to KP there on purpose, so replies still say "Karlos (KP)".

**How**
- Migration `20261215000000_admin_actions_hidden.sql` (one migration; applied on live 8 Dec 2026 as version `20261208002413`):
  - A **restrictive** read rule on `public.task_log`, "admin actions for admin": a row whose actor (`staff_id`) is an admin is readable only when the caller's role is admin. It only narrows the existing rules (Phase 27's sign-in rule still applies on top). The admin ids come from `private.admin_ids()` (security definer, so no rule on `public.staff` can ever empty the list and show the rows), and the caller's role and the ids are each read once per query (InitPlans, checked with `explain`), so the board's load stays cheap. Hiding follows the actor's **current** role: a turned-off admin's rows stay hidden; a login that stops being an admin would show its rows again. `job_history` is `security_invoker`, so it follows the rule too. The header supersedes the note in `20261203000100_admin_role.sql` that everything an admin did stays visible.
  - **Board pings.** Realtime only sends an insert to someone who could read the row, so staff boards stopped hearing the admin's actions. Every statement that writes to `task_log` now adds a row to `public.board_pings` (an id and a time, no name, no rego; trigger `task_log_board_ping`, function `private.board_ping()`), which staff can read and which is in the Realtime publication. The app reloads on `board_pings` inserts instead of `task_log` ones (`subscribe` in `src/data/supabaseStore.ts`). `task_log` stays in the publication as it was. pg_cron job `remove-old-board-pings` (minute 37 of every hour, as postgres) deletes pings over a day old.
  - `private.cancelled_at(task)` (security definer, only the latest cancel time of one job) and `job_history` redefined with the same columns, so a job the admin cancelled shows its cancel time to staff, not its created time. The demo does the same (`historyRows` takes the full log for cancel times).
  - `car_notes_for` (same signature, grants kept): the admin as author or photo adder is "Office" unless the caller is an admin.
  - `claim_task` (same signature, grants kept): the owner in its two refusals is "Office" when that is the admin and the caller isn't. Every other refusal that names a person only names groomers, so nothing else changed.
  - `private.clean_name` (as in `20261203000100_admin_role.sql`, plus one rule): nobody else can be named Office, in any case, after NFKC, with spaces, hyphens and apostrophes taken out ("Office is the name staff see for KP Enterprise. Pick another name."). The migration stops with an error if a login is already named like that. The app's `staffNameProblem` has the same rule and words.
  - Grants: `admin_ids()` and `cancelled_at()` execute for `authenticated` only; `board_ping()` for nobody (it runs as a trigger); `board_pings` select for `authenticated` (staff only, by its rule), nothing else for anyone signed in, nothing for `anon`.
- App: one rule in `src/domain/permissions.ts`: `displayName(person, viewer)` and `staffName(staff, id, fallback, viewer)` give "Karlos (KP)" to an admin viewer and `OFFICE` to everyone else; `seenBy(entries, staff, viewer)` drops the admin's log rows for a non-admin viewer. Every page passes the signed-in person. The demo store does the same as the database: `state.tsx` filters the log per viewer, and `loadHistory`, `carStatusLog` and `carNotesFor` take the viewer's id.
- Alerts: `alertName` in `supabase/functions/_shared/alertRules.ts` names the admin "Office" in push and email text (and the day-before reminder), except to the admin. Staff get no in-app banner or chime for what the admin login does (see the limits below). A push's tag (`entryId`) no longer carries the actor's staff id (it is the time, action and job); the in-app banner id is the same function, so a push and a banner for the same change still replace each other.
- A card whose asker isn't in the staff list says "Someone", as everywhere else; only a known admin is "Office".

**Decisions (mine, for Karlos to confirm)**
- The admin, reading its own alerts, sees its plain name ("Karlos"), as before, not "Karlos (KP)".
- An admin sees another admin by name in a claim refusal ("Karlos's already on it."), as before.
- Pings are cleared by pg_cron after a day rather than by the trigger, so the write path never waits on a delete.
- The name rule refuses "Office" in any case and spacing; it does not catch look-alike letters from other alphabets (a Cyrillic "О"), which pass the letters-only rule.

**Limits, honestly (accepted)**
- The admin's staff row, `tasks.created_by` and `assigned_to`, `task_photos.uploaded_by` and the owner of its storage files stay readable by signed-in staff. The name is no longer shown, but the ids are not secret: anyone reading the database directly can still tell which jobs were the admin's.
- Hiding follows the actor's current role (see above).
- Admin actions that target a staff login (temporary passwords, PIN resets, sign-ins unlocked, staff changes, turning a login off or on) are visible to the admin login only, the general manager included (Karlos, 8 Dec 2026: "No, admin only"). So a stolen admin login could reset a staff member's sign-in without anyone at the yard seeing it. Checked in `admin_actions_hidden.test.sql` (a general manager reads 0 of the admin's PIN resets).
- A job the admin finished still shows in staff History (it comes from `tasks`), as done by Office.
- Staff get no in-app banner or chime for something the admin login does: the banner is fed by `task_log`, whose admin rows staff can't read, and the board itself still updates through the ping. Push alerts still go out, saying "Office". A candidate for a later phase (a banner for jobs the admin sends).
- "Nobody can be named Office" can be dodged by a manager using an invisible combining mark (for example U+034F) or look-alike letters from another alphabet. Insider-only; accepted for now.
- Staff can read ping times, so a ping with no visible history row shows that the admin did something then (no name, no detail).

**Live steps, in order (Karlos's OK for each; all done 8 Dec 2026, see "Phase 26 done"). Supabase MCP and Vercel MCP only, never the CLI or the SQL editor.**
1. Supabase MCP `apply_migration`, name `admin_actions_hidden`, with the exact contents of `supabase/migrations/20261215000000_admin_actions_hidden.sql`: MD5 `f26fb3caed26bc9079076197a300c39a`, 10649 bytes (as committed, LF line endings). Live stamped its own version, `20261208002413`, not `20261215000000`; that is the version to reference in the rollback.
2. Supabase MCP `deploy_edge_function` for `send-alerts` (the push tag and Office names), then `forgot-pin` (it imports `_shared/alertRules.ts`, so it changes for bundling only). Never deploy `forgot-pin` between 03:55 and 06:00 UTC.
3. Vercel MCP `create_deployment` of `main` (git source `kavapyramids/Groomers-Bay`, ref `main`, the merge sha, target production), then check `/`, `/office` and `/groomer` load. The migration must be live first: the new app listens to `board_pings`.
   - Do steps 2 and 3 close together: tabs still open on the old build miss admin actions until they are reloaded. If applying the migration in step 1 fails on a lock timeout, retry it.

**Rollback** (one new migration, named after `20261215000000`, applied through the Supabase MCP; never the SQL editor)
- (Live migration version to reverse: `20261208002413`.)
- `drop policy "admin actions for admin" on public.task_log;`
- `select cron.unschedule('remove-old-board-pings');`, `drop trigger task_log_board_ping on public.task_log;`, `alter publication supabase_realtime drop table public.board_pings;`, `drop table public.board_pings;`, `drop function private.board_ping();`
- Restore the previous bodies (`create or replace`, same signatures, so grants stay): `car_notes_for` as in `20261213000000_note_photos_later.sql`, `claim_task` as in `20261205000000_booked_jobs.sql`, `private.clean_name` as in `20261203000100_admin_role.sql`, and the `job_history` view as in `20261127000000_more_groomers.sql`. Then drop `private.cancelled_at(uuid)` and `private.admin_ids()` (after the view and the policy no longer use them).
- Redeploy `send-alerts` and `forgot-pin` from the previous commit, and the previous app build. Roll the app back first: the new app listens to `board_pings`, which the rollback removes; the old app listens to `task_log`.

**Checks (8 Dec 2026, on the dev server):** first round (before the review fixes): unit 1314 pass; e2e 220 passed, 9 skipped, 1 failed (`map-zoom.spec.ts` "a groomer lands on the Map after signing in" timed out on the Eyad sign-in button; it and `admin.spec.ts` then passed 5 repeats each); pgTAP 2024 checks. After the review fixes (commit `12ce8a3`): typecheck and build clean; lint 0 errors (the same 6 warnings: 2 in `state.tsx`, 4 in the Phase 25 mockup script); unit 1320 pass; e2e 221 passed, 9 skipped, 0 failed (the map-zoom sign-in test passed; no race found, so the test is unchanged). pgTAP from a fresh local database (`supabase db reset`, all migrations through `20261215000000`): 2063 checks in 12 files pass (`admin_actions_hidden.test.sql` 64). The policy's plan shows the admin ids as one InitPlan. The migration's "already named Office" stop was tried on the local stack (a login named "Off-ice" stops it; none lets it through). Generated types match `src/data/database.types.ts` (only `board_pings` is new). Not checked: a ping arriving through Realtime on a real device (the read rule Realtime uses is checked by pgTAP).


## Phase 26 done (8 Dec 2026)
Live on 8 Dec 2026 (NZ time; about 00:22 to 00:37 UTC), each step with Karlos's OK. He approved push, PR and merge when clean and green, then "Yes, run all three" for the three live steps.

- **PR #50** "Phase 26: Calendar, and staff see "Office" for the admin's actions" merged to `main` as `43bf29781f4a3cef712bc7fcb6500298ccb1aa30`. CI green on the PR and on `main`; the red `Vercel` check is the expected free-plan block.
- **Migration** `admin_actions_hidden` applied through the Supabase connector. Live recorded it as version `20261208002413` (file `20261215000000_admin_actions_hidden.sql`, MD5 `f26fb3caed26bc9079076197a300c39a`, 10,649 bytes). Verified: the restrictive policy "admin actions for admin" on `task_log`; `board_pings` with row-level security and in the realtime publication; trigger `task_log_board_ping`; cron job `remove-old-board-pings` (minute 37, hourly; live now has 3 cron jobs); function grants as intended; row counts unchanged (`task_log` 13, `staff` 9).
- **Edge Functions:** `send-alerts` v20 to v21 and `forgot-pin` v16 to v17, both ACTIVE, `verify_jwt` unchanged, deployed files match `main`. `pin-sign-in` v11 and `manage-staff` v18 are unchanged.
- **Production deployment** `dpl_BS4pNewvy9qDZGtvDZXQHWEd7Lx5` (sha `43bf297`), READY. The rollback target is the previous deployment `dpl_CX1C1SxqVcdEPo16iHVUjiNzHX4s`. Signed-out checks: `/`, `/office` and `/groomer` return 200; main script `index-C-M-13JZ.js`.
- **Not checked on live** (Karlos's rule of no testing on live): signed-in behaviour (the Calendar, "Office" naming, live board pings arriving in a browser), and neither Edge Function was called. These were covered by tests on the dev server only. Signed-in checks are Karlos's.
- **Rollback** is as in the Rollback section above, using live version `20261208002413`; roll the app back to `dpl_CX1C1SxqVcdEPo16iHVUjiNzHX4s` first.
- **Next:** Phase 28 planning, from `phase-28-plus.md`.
