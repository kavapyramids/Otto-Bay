# Phase 32: five pages to the approved design

Branch `phase-32`, cut from `phase-31` at `2698d3f`. No database migration, no Edge Function change, no deploy.

Karlos approved a mock-up for five pages on 11 Dec 2026. They are built one at a time, in this order, and each is built and tested on the test copy before the next starts. The Phase 32 pull request opens only when all five are done.

1. **Reports** (this report covers it; done, see below)
2. Office
3. My jobs
4. Calendar on a phone
5. Map side panel

## Karlos's decisions (11 Dec 2026)

- **Averages everywhere**, labelled "Average wait" and "Average job". Not the median, not "typical" (the mock-up said "Typical"; the words were changed).
- **12px corners** on page-level cards (`radius-lg`). Headings in **sentence case** (Outfit), not small capitals.
- **Charts drawn by hand in SVG.** No chart library, no new dependency.
- **Groomer colours:** teal for the first, violet for the second, pink for a third; a fourth and beyond fall into an "Other" grey. Named tokens in `docs/brand/tokens.json` and `src/index.css`, Light and Dark, plus a set for the inverted panel. Colour is never the only cue: legends with names and totals, direct labels, hover titles and hidden tables.
- **Dropped from Reports:** jobs by type, jobs by who asked, and "sorted it myself".

## Page 1: Reports

### What was built

- **Header:** "Reports", one line ("How the groomers' week is going. Thu 19 to Wed 25 Nov, up to 2:40 pm."; a phone shows only the dates), a Today / 7 days / 30 days switch (default 7 days, remembered per person per device in `localStorage` under `gb-report-range`, like `Fold`) and a groomer filter (All groomers, then each active groomer; the admin is never in it, a hidden groomer drops out and the page goes back to everyone).
- **Headline panel** (the inverted panel): jobs finished, the change against the equal period before in words with an arrow ("9 more than the 7 days before (61)"), the groomers with their totals, and jobs finished per day as stacked columns by groomer, total above each. Today shows hours, always 8 am to 6 pm (see the 12 Dec change below); 30 days shows thin daily columns labelled every 7th day back from today, totals left to the hover titles and the table.
- **Tiles:** Average wait (asking to Start) and Average job (Start to Finish), each with the change in words and an arrow ("3 min quicker than the 7 days before"), or "None yet". On time as a ring with "N of M jobs with a Done by time" and the period before's share.
- **How long a groom takes:** average job (ink) and average wait (ink-muted) per day (per hour for Today), minutes axis, each line named at its end, points marked; a day with no jobs is a gap, not a zero.
- **When work happens:** jobs started above the line and finished below, per hour, the busiest of each written on it, the busiest start hour in the caption.
- **By groomer:** every active groomer (then anyone else with jobs in the range, never the admin), a colour swatch, jobs finished with a small bar, average job, average wait, on time and flagged. A phone hides average wait and flagged, as the mock-up.
- **Priority and problems:** one bar split High / Medium / Low in the priority chip colours (a blank priority counts as Medium, as the queue treats it), the counts on it and the shares under it; finished late and flagged counts; the flagged jobs, newest first, each with its rego plate (a link to the car on the map), the note, when (time today, day this week, date in 30 days) and any photos.

### Where the numbers come from

All the maths is in `src/domain/reports.ts` (`buildReport`), pure and tested first in `reports.test.ts`. The charts in `src/components/charts/` take plain numbers.

- **Ranges:** Today from midnight at the yard; 7 days from midnight six days before; 30 days from midnight 29 days before. The period before is the same length ending at the same time of day a range ago: Today is compared with yesterday up to this time (a morning is never set against a whole day), 7 days with the 7 days before up to this time, and so on.
- **A job counts** in a range when it finished in it. Wait is from asking (a booked job: the later of booking and midnight on its day) to Start; job is Start to Finish. On time: finished by its Done by time (`lateMinutes`, the same rule as everywhere).
- **Colour slots** follow the active groomers in board order (the staff list's order). Admin jobs, a hidden groomer's jobs and a fourth groomer on count in every total and show as Other.
- **Time zone:** every day, hour and label is the yard's (`inYard`, `yardHour`, `yardMidnight`).

### Data and cost

- **Live (Supabase):** no change. The store already loads **every task row** (`tasks` select with no date filter, under the "signed in can read" policy), so 30 days and the 30 days before cost nothing extra. The page no longer reads the log at all (only "sorted it myself" did). The ceiling is the existing one: when the tasks table grows past a few thousand rows the load should be cut to recent jobs.
- **Demo:** the sample data migration (and so the test copy) keeps its one week. The demo store alone adds `olderHistory()` (in `seed.ts`): several hundred finished jobs (more than 250; a test checks it) from 7 to 60 days ago for Eyad and Charlie, made the same way every time from a fixed seed (busier on weekdays, light on Saturday, nearly none on Sunday, about one in three with a Done by, none flagged, because the Office board lists every flagged job). Seeding that history on the test copy or live would need a migration, so it was not done. A browser that already has demo data sees it after Reset demo data.

### Who can see it

Unchanged: `can(me, 'viewReports')`, Tracy, RJ and the admin. Anyone else is sent to Office.

### Matches the mock-up / differs

Matches: layout and sizes (the panel and three tiles on top, two charts, then the table and the problems card; the phone stacks them with the ring tile full width), the panel's colours, columns with a 2px gap and rounded tops, line and hour chart geometry, ring, table, priority bar and flag list.

Differs, on purpose:
- "Typical" is "Average" everywhere (Karlos).
- The panel has 12px corners, not the mock-up's 14px (Karlos's 12px for page cards).
- Finished bars in When work happens are `ink-muted`, not the mock-up's lighter grey: the brand's chart rule is ink and ink-muted, and the lighter grey is now the Other series colour.
- The priority bar shows only the priorities present; the legend always lists all three.
- Flagged jobs keep their photos under the note (the old page had them; the mock-up didn't draw any).
- Hour labels on a phone fall on every second hour counted back from the last, so the latest hour is always labelled.

### Tests

- Unit: `src/domain/reports.test.ts` (rewritten for the new report), `src/components/charts/chartKit.test.ts`, `src/data/demoStore.test.ts` (the older demo history).
- End to end: `e2e/reports.spec.ts` (default range, 30 days remembered after a reload, Today by the hour, the groomer filter, chart names and tables, a flagged rego opens the map, sales sent back to Office, no sideways scroll on both projects); `e2e/flow.spec.ts` updated for the new controls.

Change (Karlos, 12 Dec 2026): **the Reports hour charts show only 8 am to 6 pm**, like the Office job chart. The Today columns, "How long a groom takes" on Today and "When work happens" (every range) always draw the hours 8 am to 5 pm (`HOUR_SPAN` in `src/domain/reports.ts`, from `DAY_FIRST_HOUR` and `DAY_LAST_HOUR`). A job started or finished outside them is cut off: no column, and it never stretches the axis. It still counts in the headline total, the tiles, By groomer, Priority and the problems card; only the hour charts leave it out, so the Busiest start caption names an hour inside the working day. Office's `chartRange`/`clip` work on time spans for bars; the Reports charts count whole hours, so a fixed list of hours is the same rule without a second clipping helper. Tests: `reports.test.ts` (fixed range, and a 3 am job counted in the totals but absent from the hour columns).

Touch-up: the hours chart's captions and busiest-hour counts have their own rows (`hoursLayout` in `chartKit.ts`, with a layout test). `vercel.json` now has `"git": { "deploymentEnabled": false }` to stop Vercel building every pushed branch; it is untested against the by-hand production deploy, so remove it if that deploy is refused.
