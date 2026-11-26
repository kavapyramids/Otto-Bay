# Handoff: Phase 14 (calendar of booked jobs)

**Status: draft.** Written 26 Nov 2026. Refresh at the start of the phase. Loop rules: `loop-phases-12-19.md`.

## Goal
Office staff book a job for a future day, for example a car sold in advance that must be groomed before the customer picks it up. Office and groomers see every booked job in a calendar.

**Done when:** a job booked for next Tuesday shows in the calendar now and lands on the board on Tuesday morning.

## Decisions (Karlos, 26 Nov 2026)
- A booked job goes to **Any groomer**, unless it names a groomer, then it goes to them.
- Both sides see it: office and groomers.

## Today
Send a job (`TaskForm.tsx`) only takes a time (`<input type="time">`), read as today or tomorrow (`src/lib/time.ts`). Tasks have `startBy` and `doneBy`.

## To settle at the start
- A date field next to the time; the queue (`src/domain/queue.ts`) and the board hide a job until its day; when it appears (midnight, or the start of the shift).
- A Calendar tab: a week view on iPad and computer, a day list on phones. Native inputs, no calendar library unless it clearly earns it.
- Alerts the day before or on the day (push rules in `_shared/alertRules.ts`).
- Pickup times only, no customer names (NZ Privacy Act 2020).
