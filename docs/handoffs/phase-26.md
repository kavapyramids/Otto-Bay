# Handoff: Phase 26 (the calendar month grid)

**Status: built on branch `phase-26-calendar` (3 Dec 2026), not pushed.** Karlos approved the plan on 3 Dec 2026 ("We will go on the calendar plan") with the recommended answers below. Loop rules: `loop-advisor-fable.md`.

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

"Phase 26 done" is added here after it is merged and live.

## Rebase onto `main` and a flaky test (8 Dec 2026)
- **Rebased** onto `origin/main` (`69e8894`, Phases 1 to 25 and 27). One conflict, in the `CLAUDE.md` Layout lines: kept `main`'s text and re-added this phase's `MonthGrid.tsx` entry and "month, week and day maths". No migration or function change in this phase, so nothing else moved.
- **Flaky `e2e/map-keys.spec.ts` ("the map is one tab stop ...")**: real cause was in the test. Escape closes the bay's pop-up, and the page hands focus back to the bay in the dialog's `close` event. That event can land after the dialog stops counting as open, so the test's `toHaveCount(0)` passed early, then the test focused the bay and pressed Tab, and the late event pulled focus back onto the bay (the failing run showed focus on the very bay that had been opened). Fixed by waiting for the bay to be focused after Escape, the behaviour the page promises. No sleeps or retries. It failed about 1 run in 5 on the Windows PC before; after the fix 40 of 40 passed there, and the spec passed 15 repeats on the dev server.
- **`e2e/alert-settings.spec.ts:33` (the Eyad button timeout) and the map-zoom "iPad portrait" test:** each seen once; no race found and neither reproduced in repeated runs on the dev server, so left alone.
- **Docs carried over from Phase 27:** `phase-27.md` rollback uses live's real migration version and has a "Phase 27 done" note; `session-notes.md` records Phase 27 live and the no-testing-on-live rule; `CLAUDE.md` has the no-testing-on-live rule (live description and Rules); the first-time and Profile screenshots in `screens/phase-27/` are retaken (demo data) with the current rule line.

## What the admin login did is for the admin only (8 Dec 2026)
Karlos: "Users cannot see what the super admin did. They can only see people on site." Rides in this phase's PR (one PR per phase).

**What staff see now**
- Wherever something the admin login did still has to show (a job it sent, is on, or finished; the asker on a card; the Calendar; Today so far; the reports' "asked by"; a damage note or photo it added; History and its CSV; the activity feed; a push, email or in-app alert), the name is **Office**, not "Karlos (KP)".
- Only the admin login itself sees the admin's own actions in History and the activity feed, and only the admin sees "Karlos (KP)". A general manager sees Office like everyone else.
- A refused claim says "Office's already on it." or "That job is for Office." when the job is the admin's.
- Feedback is unchanged: staff write to KP there on purpose, so replies still say "Karlos (KP)".

**How**
- Migration `20261215000000_admin_actions_hidden.sql`:
  - A **restrictive** read rule on `public.task_log`, "admin actions for admin": a row whose actor (`staff_id`) is an admin is readable only when the caller's role is admin. It only narrows the existing rules (Phase 27's sign-in rule still applies on top). The caller's role and the admin ids are each read once per query, so the board's load stays cheap. `job_history` is `security_invoker`, so it follows the rule too.
  - `car_notes_for` (same signature, grants kept): the admin as author or photo adder is "Office" unless the caller is an admin.
  - `claim_task` (same signature, grants kept): the owner in its two refusals is "Office" when that is the admin and the caller isn't. Every other refusal that names a person only names groomers, so nothing else changed.
  - No new functions, so no new grants.
- App: one rule in `src/domain/permissions.ts`: `displayName(person, viewer)` and `staffName(staff, id, fallback, viewer)` give "Karlos (KP)" to an admin viewer and `OFFICE` to everyone else; `seenBy(entries, staff, viewer)` drops the admin's log rows for a non-admin viewer. Every page passes the signed-in person. The demo store does the same as the database: `state.tsx` filters the log per viewer, and `loadHistory`, `carStatusLog` and `carNotesFor` take the viewer's id.
- Alerts: `alertName` in `supabase/functions/_shared/alertRules.ts` names the admin "Office" in push, email and in-app text (and the day-before reminder), except to the admin.

**Decisions (mine, for Karlos to confirm)**
- A job whose asker can't be found (a login removed) still says "Someone"; a card whose asker is missing says "Office".
- The admin, reading its own alerts, sees its plain name ("Karlos"), as before, not "Karlos (KP)".
- An admin sees another admin by name in a claim refusal ("Karlos's already on it."), as before.

**Limits, honestly**
- The admin's staff row and `tasks.created_by` / `assigned_to` are still readable by signed-in staff. The name is no longer shown, but it is not secret: anyone reading the database directly can still tell which jobs were the admin's.
- **Realtime follows the read rule**, so staff devices no longer hear the admin's actions as they happen: when the admin claims, finishes or edits a job, a staff board doesn't reload until the next change by someone else, a refresh or the tab coming back into view. Push alerts from `send-alerts` still go out. If that matters, a later fix is a separate published "ping" table with no actor in it.
- A job the admin cancelled shows in staff History with its created time instead of its cancelled time (the cancel row is the admin's, so staff can't read it).
- A job the admin finished still shows in staff History (it comes from `tasks`), as done by Office.

**Live steps, in order (Karlos's OK for each; nothing done yet)**
1. Apply migration `20261215000000_admin_actions_hidden.sql` through the Supabase CLI or MCP.
2. Redeploy `send-alerts` and `forgot-pin` (both import `_shared/alertRules.ts`): `supabase functions deploy send-alerts --project-ref <ref>` and the same for `forgot-pin` (add `--use-api` without Docker). Never deploy `forgot-pin` between 03:55 and 06:00 UTC.
3. Production deployment of `main` after the merge (the usual Vercel API deploy), then check `/`, `/office` and `/groomer` load.

**Rollback**
- `drop policy "admin actions for admin" on public.task_log;`
- Restore the previous function bodies in a new migration: `car_notes_for` exactly as in `20261213000000_note_photos_later.sql` and `claim_task` exactly as in `20261205000000_booked_jobs.sql` (`create or replace`, same signatures, so grants stay).
- Redeploy `send-alerts` and `forgot-pin` from the previous commit, and the previous app build.

**Checks (8 Dec 2026, on the dev server):** typecheck and build clean; lint 0 errors (6 warnings: the 2 known in `state.tsx` and 4 in the Phase 25 mockup script `docs/handoffs/screens/phase-25/mockups/round-2/src/gen.mjs`, none from this change); unit 1314 pass; e2e 220 passed, 9 skipped, 1 failed: `map-zoom.spec.ts` "a groomer lands on the Map after signing in" timed out waiting for the Eyad sign-in button (the same flake as the alert-settings one above); `map-zoom.spec.ts` and `admin.spec.ts` then passed 5 repeats each (150 passed, 20 skipped, 0 failed). pgTAP from a fresh local database (`supabase db reset`, all migrations through `20261215000000`): 2024 checks in 12 files pass (`admin_actions_hidden.test.sql` 25); generated types match `src/data/database.types.ts`; `check-claim-race.mjs` passes. `check-car-note-files.mjs` not run (no file guard change).
