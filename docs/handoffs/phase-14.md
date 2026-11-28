# Handoff: Phase 14 (calendar of booked jobs)

**Status: merged and live (28 Nov 2026, PR #28)**; see "Phase 14 done" at the bottom. Built on branch `phase-14-calendar`, started 28 Nov 2026. Loop rules: `loop-phases-12-19.md`, `loop-advisor-fable.md`.

## Goal
Office staff book a job for a future day, for example a car sold in advance that must be groomed before the customer picks it up. Office and groomers see every booked job in a calendar.

**Done when:** a job booked for next Tuesday shows in the calendar now and lands on the board on Tuesday morning. (Built and proved in `e2e/calendar.spec.ts` with a fake clock.)

## What was built
- **The day field.** `tasks.scheduled_for` (a date at the yard, null for ready now) through the database, `rows.ts`, the `Task` type, the demo store and the data layer. The Send a job form has an optional **Day** box (native date input, today at the yard up to 90 days ahead). With a day, the Time box reads as a time on that day; with none it works as before (today or tomorrow). Edit mode shows the day and an untouched save sends it back unchanged.
- **One live rule.** `isLive(task, now)` in `supabase/functions/_shared/alertRules.ts`: a job with no day is live, a booked job is live from midnight at the yard on its day. `isBooked` is its opposite. The app (`src/domain/queue.ts` re-exports them) and `send-alerts` use the same function; nothing else decides "is this job live yet".
- **The database guard.** `claim_task` and `start_task` refuse a job before its day (`private.yard_today()` is the yard's date in SQL), in the app's own words. `claim_task` names whose job it is before it mentions the day, as the app does. `create_task` and `update_task` check the day with `private.check_booked_day` (not past, at most 90 days ahead); an edit checks it only when the day changes, so a job whose day has come can still be edited. A job that is not live yet never asks the busy question in the database either.
- **No push for booked jobs.** `alertRules.ts` skips `created` and `reassigned` for a job that is not live, and `private.push_alert()` skips the call to `send-alerts` for them. A job booked for today is live and still pushes.
- **The Calendar tab** (`/calendar`, `src/pages/Calendar.tsx`, maths in `src/domain/calendar.ts`). A week from 768px wide (Monday to Sunday, week buttons), a day list on phones. Every role sees it. Each card shows the rego, the job, the time, who it is for, and **Edit** and **Cancel** for whoever may edit or cancel the job on the board (`BookedJobActions.tsx`, same edit panel and same "are you sure"). The rego plate opens the car on the Map.
- **Board hiding.** A booked job is off the Office board, the lanes, Up next, Now, the counts, the groomer's status words, rego search, the car's "on a job" mark and the Today strip until its day. A tab left open shows it at yard midnight without a reload.
- **Reports.** A booked job's wait (and its asked hour) counts from midnight on its day, or from when it was made if that is later, so a job booked a week ahead does not wait a week.
- **The busy question.** The "Add to queue / I'll sort it myself" question is decided in one place, `lockQuestion` in `src/lib/status.ts`. It now takes the booked day and returns null for a job that is not live (`isLive`), so booking a later day for a busy, on-break or off groomer asks nothing and books the job. The same job with no day, or for today, still asks. (This was the last fix on the branch: before it the form asked from its own check, which ignored the day.)

## Decisions
**Karlos, 26 Nov 2026:**
- A booked job goes to **Any groomer**, unless it names a groomer, then it goes to them.
- Both sides see it: office and groomers.

**Karlos, 28 Nov 2026:**
- A booked job appears on the board and in Up next at **midnight yard time on its day**. Before that it is always visible in the Calendar tab.
- **No pushes for booked jobs for now:** none at booking, none on the day, no scheduler. A morning push can come later.

**Advisor defaults Karlos was shown (twice on 28 Nov) and did not change:**
- The same people who can Send a job can book.
- Edit and cancel follow the queued-job rules.
- Up to 90 days ahead.
- All roles see the Calendar tab. Week view on iPad and computer, day list on phones. Native inputs, no calendar library.
- The map ignores booked jobs until their day: a booked job does not mark its car as on a job until then.
- Start-by and done-by work as now, on the chosen date.

**Advisor default Karlos was told about on 28 Nov:** going **Off** leaves a job booked for a later day with its groomer (it goes live in their queue on its day). Hide, a role change and turning a login off still move every queued job to Any groomer, because the person is gone.

### What moves to Any groomer
| Event | Live queued jobs | Jobs booked for a later day | Job in progress |
|---|---|---|---|
| Groomer goes **Off** | Move to Any groomer | Stay with the groomer | Stays |
| Groomer is **hidden** (Staff page) | Move | Move | Stays |
| **Role change** away from groomer | Move | Move | Stays |
| Login **turned off** | Move | Move | Stays |
| **On a break** | Nothing moves | Nothing moves | Stays |

The app's rule is `moveQueuedToAny(tasks, groomerId, liveAt)` in `src/domain/queue.ts` (Off passes `now`, the others pass null); the database does the same in `set_shift_status` and `private.move_to_any`. `e2e/calendar.spec.ts` proves Off: the live queued job moves to Any groomer and the booked one still shows For that groomer in the Calendar.

## The migration
`supabase/migrations/20261205000000_booked_jobs.sql`. Not written to be run twice. It:
- adds `tasks.scheduled_for date` (null for every job before this);
- adds `private.yard_today()` and `private.check_booked_day(date)`, neither callable from the API;
- replaces `create_task` (8 arguments dropped, 9 added with `p_scheduled_for default null`, so an old open tab still makes a job that is ready now) and adds a 9-argument `update_task` (the day is passed every time; null clears it);
- **keeps the 8-argument `update_task`** as a thin wrapper that passes the job's current day through, so an old open tab's edit does not clear a booked day. It is not a "refresh" stub: the admin pgTAP checks still call it. The older 7-argument stub is left as it was (still a Phase 17 candidate);
- replaces `claim_task` and `start_task` (refuse before the day), `set_shift_status` (Off moves only live jobs) and `private.push_alert()` (no call for a booked job's `created` or `reassigned`);
- keeps grants: the new signatures go to signed-in staff only.

`supabase/tests/booked_jobs.test.sql` holds the pgTAP checks (396 pgTAP in all across the three files, on the local stack).

## Known behaviours (not bugs, decided to leave)
- A job booked for a groomer who is **Off on its day** stays in their queue and is not moved or pushed.
- A job booked for **today** is live: it shows on the board and, as a booked job, also in the Calendar's today column.
- A **Send a job form left open past yard midnight** keeps its old day limits; the database refuses a day that has passed and says so.
- The week buttons wrap onto two lines at 375px. Nothing scrolls sideways.
- Pickup times only, no customer names (NZ Privacy Act 2020).

## Reviews
Code, security and database reviews ran on the branch: no critical findings. The review fixes are in commit `7da8c64`:
- an edit keeps the booked day and times (the form sends a picked day as picked, today included);
- going Off no longer moves a job booked for a later day;
- no push for a job moved to Any groomer before its day (alert rules and the push trigger);
- reports and the Today strip count a booked job's wait from midnight on its day;
- a missing `scheduled_for` is read as null (`toTask`);
- `claim_task` names whose job it is before its booked day, as the app does;
- the 8-argument `update_task` keeps the booked day instead of clearing it.

## Checks (tip after the busy-question fix)
- `npm run test`: 709 unit tests pass (58 files); 706 passed on `37ad41c`, also in UTC.
- `npm run test:e2e`: 115 passed, 5 skipped.
- `npm run typecheck`, `npm run lint` (0 errors, the 2 known warnings in `src/state.tsx`) and `npm run build`: clean.
- pgTAP: 396 checks pass on the local stack (the last one covers Hide moving a ready-now job).

## Live steps for release
Each needs Karlos's OK by name, in this order, after the PR is merged. An opus worker does each through the Supabase and Vercel connectors, never the CLIs.
1. **Read-only pre-check of live.** The latest applied migration is `email_sign_in_code`, `create_task` is the 8-argument one, and there is no `tasks.scheduled_for`. Stop if any of that differs.
2. **Apply the migration** `20261205000000_booked_jobs.sql` at a quiet time, from an LF copy of the file (live version numbers differ from the repo file names; compare history first).
3. **Redeploy `send-alerts` and `forgot-pin`.** Both import `_shared/alertRules.ts`. `send-alerts` must come after the migration because it now selects `scheduled_for`. `pin-sign-in` and `manage-staff` are unchanged.
4. **Production deploy of `main`** through the Vercel API as `kavapyramids`, after the migration (the new app expects the column).
5. **Check** `/`, `/office`, `/groomer` and `/calendar` load.
6. **Ask everyone to reload open tabs** (an old tab keeps working for ready-now jobs but does not show the Calendar).

Live data is real and demo mode is still on: never press "Reset demo data" and never run `check-live.mjs`.

## Still open
- (Done: PR #28 merged and live, see "Phase 14 done".)
- A morning push for booked jobs can come later (Karlos, 28 Nov).
- Three later ideas are in `future-ideas.md` and are not part of this phase.

## Phase 14 done (live 28 Nov 2026)
- **Merged and live:** [PR #28](https://github.com/kavapyramids/Groomers-Bay/pull/28), merge commit `a295331`.
- **Migration applied:** `booked_jobs`, recorded on live as version 20261128034722 (the SQL is identical to `20261205000000_booked_jobs.sql` in the repo).
- **Edge Functions redeployed:** `send-alerts` version 11 to 12 and `forgot-pin` version 6 to 7 (both import `_shared/alertRules.ts`). `pin-sign-in` and `manage-staff` unchanged.
- **Production deployment:** `dpl_9EZRo16DoULkJWPsarTRismbGjR9` is serving the site. `/`, `/office`, `/groomer` and `/calendar` returned 200.
- **Live data:** no job has a booked day yet, and nobody has booked a job on live yet.
- **Staff should reload open tabs** so they pick up the Calendar tab.
