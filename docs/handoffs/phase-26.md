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
- No new read: the tasks are already in memory. No database, policy, function or migration change. Every role sees the same Calendar as before.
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

"Phase 26 done" is added here after it is merged and live.
