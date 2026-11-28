# Handoff: Phase 14 (calendar of booked jobs)

**Status: draft.** Written 26 Nov 2026, refreshed 28 Nov 2026 with Karlos's decisions. It starts after the Ottobay rebrand is closed out (the rebrand comes first; Eyad's trial fixes are parked until Karlos sends Eyad's list and the PR title). Refresh again at the start of the phase. Loop rules: `loop-phases-12-19.md`, `loop-advisor-fable.md`.

## Goal
Office staff book a job for a future day, for example a car sold in advance that must be groomed before the customer picks it up. Office and groomers see every booked job in a calendar.

**Done when:** a job booked for next Tuesday shows in the calendar now and lands on the board on Tuesday morning.

## Decisions (Karlos)
26 Nov 2026:
- A booked job goes to **Any groomer**, unless it names a groomer, then it goes to them.
- Both sides see it: office and groomers.

28 Nov 2026:
- A booked job appears on the board and in Up next at **midnight yard time on its day**. Before that it is always visible in the Calendar tab.
- **No pushes for booked jobs for now:** none at booking, none on the day, no scheduler. A morning push can come later.

## Advisor defaults (not yet confirmed by Karlos)
Build to these and tell Karlos at the stop point; each is easy to change.
- The same people who can Send a job can book.
- Edit and cancel follow the queued-job rules.
- Week view on iPad and computer, day list on phones. All roles see the Calendar tab. Native inputs, no calendar library.
- Up to 90 days ahead.
- Start-by and done-by work as now, on the chosen date.
- A booked job does not mark its car as on a job until its day.

## Today
Send a job (`TaskForm.tsx`) only takes a time (`<input type="time">`), read as today or tomorrow (`src/lib/time.ts`). Tasks have `startBy` and `doneBy`. `docs/plan.md` has no Phase 14 section, so this file is the spec.

## Technical notes (from the planner, 28 Nov 2026)
- **Migration:** proposed name `20261205000000_booked_jobs.sql`, adding a nullable `tasks.scheduled_for date`.
- **The database enforces the day:** `claim_task` and `start_task` must refuse a job before its day. Hiding it in the app or the queue is not RLS and is not enough.
- **One visibility rule** lives in `supabase/functions/_shared/alertRules.ts`, shared by the app and `send-alerts`. If that file changes, redeploy `send-alerts` and `forgot-pin` (both import it).
- **The `created` push must skip future-dated jobs** (no pushes for booked jobs).
- **The board must re-evaluate at yard midnight** in a tab that is already open, so a job appears without a reload.
- The queue (`src/domain/queue.ts`) and the board hide a job until its day.

## Still to settle at the start
- Pickup times only, no customer names (NZ Privacy Act 2020).
- Confirm the advisor defaults above with Karlos.
