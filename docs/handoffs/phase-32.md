# Phase 32: five pages to the approved design

Branch `phase-32`, cut from `phase-31` at `2698d3f`. No database migration, no Edge Function change, no deploy.

Karlos approved a mock-up for five pages on 11 Dec 2026. They are built one at a time, in this order, and each is built and tested on the test copy before the next starts. The Phase 32 pull request opens only when all five are done.

1. **Reports** (this report covers it; done, see below)
2. **Office** (done, see "Page 2: Office" below)
3. **My jobs** (done, see "Page 3: My jobs" below)
4. **Calendar on a phone** (done, see "Page 4: Calendar on a phone" below)
5. **Map side panel** (done, see "Page 5: Map side panel" below)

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

## Page 2: Office

### What was built

- **Today so far** is one card (12px corners): a ring of jobs done out of today's total (done today, on the go and waiting: the same jobs as the cards on the board and in Done today), "Today so far" as a heading, "N on the go, N waiting" under it, and a "Show the day chart" button (it reads "Hide the day chart" while open). Beside it, three tiles in the shared `Tile` from Reports: **Average wait**, **Average job** and **On time** ("4 of 5"), each with "By this time yesterday: ..." under it. The day chart is unchanged (8 am to 6 pm, later jobs cut off) and stays folded until asked for.
- **Each column's head** (12px corners) has a thin **day bar**: one segment per job, solid for done today, hatched for on the go, outlined for waiting (the same fills as the old Today squares, `SQUARE` in `lib/status.ts`), and the same counts in words under it ("3 done, 1 on the go, 1 waiting"; a column with nothing says "Nothing yet today"; Any groomer keeps "N waiting. The first free groomer takes it."). The old "N done today, average N min" line is gone.
- **Now and Up next:** the job a groomer is on sits first under a **Now** heading with a teal left edge (`current` on `TaskCard`), then **Up next**. Both headings are sentence case in Outfit (they were small capitals); screen readers still hear "Up next for Eyad (2)" and "Now for Eyad".
- **Needs a look** replaces "Flagged" as the right-hand section's title (flagged jobs only, Karlos). The section keeps its fold id (`office-flagged`), so people's open or closed choice carries over. Its empty text is "Nothing needs a look".
- **Right-hand column order** unchanged from Phase 30: Done today, Needs a look (both open), Recent activity (closed). The three folds and the phone's column folds have 12px corners (`rounded="lg"` on `Fold`; other pages keep 8px until their turn).

### Where the numbers come from

- `todayRing(summary)` in `domain/reports.ts`: done, total (done + on the go + waiting) and the whole percent, from `todaySummary`, which counts the same rows as the job chart (`todayJobs`).
- The tiles' today figures are `todaySummary`'s; the yesterday figures are `buildReport(..., 'today', now)`'s period before (yesterday from midnight to this time of day): `prevAvgWaitMin`, `prevAvgJobMin`, and the new `prevOnTime` / `prevOnTimeOf`.
- `laneDay(lane, done)` and `daySegments(day)` in `lib/lanes.ts`; `laneLine(lane, day)` now writes the bar in words. A column's done count is that groomer's `doneToday`; Any groomer has none (a job becomes a groomer's when started).
- No query change and no migration: everything comes from what the store already loads.

### Accessibility

- The ring is `role="img"` named "6 of 11 jobs done today"; each day bar is `role="img"` named "Eyad's day: 3 done, 1 on the go, 1 waiting", with the same words visible under it. Status is never colour alone (fills differ, and the words say it).
- The tiles are named regions with their own h3. The chart button has `aria-expanded`. Checked for no sideways scroll at 390px in the end-to-end test.

### Matches the mock-up / differs

Matches: the ring with the count in the middle and "of N" under it, the three tiles beside it, the link-style button for the day chart, the day bar under each name with the words under it, Now with a teal edge, then Up next, Needs a look on the right.

Differs, on purpose:
- "Typical" is "Average" (Karlos). The tiles' comparison says "By this time yesterday: 11 min" (the mock-up: "Yesterday 11 min"), because the comparison is with yesterday up to the same time of day, as on Reports. No arrows: the Office tiles in the mock-up have none, and the words carry it.
- Needs a look shows **flagged jobs only** (Karlos), as the full cards (photo, note, tap for the pop-up), not the mock-up's one-line rows; it has no "needs a groom, no job sent" rows.
- The right-hand order is Done today, Needs a look, Recent activity (Phase 30), not the mock-up's Needs a look first. Done today still shows the cards, not a row of plates.
- Job cards are the Phase 31 cards (8px corners, location in the meta row as before); only the current one gains the teal edge. The card restyle is left for the colour step and later pages.
- A column head on a phone (inside its fold) shows the marker, the bar and the words; the name is the fold's title.

### Tests

- Unit: `reports.test.ts` (the ring, yesterday's on-time count), `lanes.test.ts` (the day counts, words and segments), `TodayStrip.test.tsx` (ring, tiles, the chart button), `OfficeDashboard.test.tsx` (day bar, Now before Up next with the teal edge, Needs a look, the ring's name).
- End to end: `e2e/office.spec.ts` (Needs a look in the right-hand order and remembered; the ring's count equals the cards on the board plus Done today; Eyad's day bar has one segment per job and matches its words; the day chart opens; no sideways scroll), `flow.spec.ts` and `helpers.ts` (Flagged renamed).

Change (Karlos, 12 Dec 2026): **the tiles' comparison is shorter.** Under each Today so far tile it now reads "Yesterday 11 min", "Yesterday 4 of 5", or "Yesterday: none" with nothing to compare (`before` in `TodayStrip.tsx`). The comparison is unchanged: yesterday from midnight up to this time of day. An empty On time tile says "None" (it was "None yet" and wrapped on a phone); Average wait and Average job keep "None yet". Reports' tiles have their own wording (`minutesChange` in `reports.ts`) and are untouched. Review tidy-up: Office builds yesterday's report with `useMemo` (on a change to the tasks, staff or the 30-second clock), not on every render.

Review question, checked and left alone: **can a done job have no start time?** No. `finish_task` (latest in `20261203000100_admin_role.sql`) finishes only a job that is `in_progress` and the caller's; every write that makes a job `in_progress` (`start_task`, `claim_task`, latest in `20261205000000_booked_jobs.sql` and `20261215000000_admin_actions_hidden.sql`) sets `started_at = now()` in the same update, and `release_task` puts a job back to `queued` with no start time. Signed-in people can only read `tasks` (no insert or update policy). The sample data and `seed.ts` give every done job a start. The demo store finishes through the same `finishTask` rule in `domain/queue.ts`. So `todaySummary`'s ring and the job chart / yesterday's on-time count (`todayJobs` / `doneSince`) always count the same done jobs; only a hand-written SQL row could split them, and there is no database check for that.

## Page 3: My jobs

### What was built

- **The Now panel** (`components/NowCard.tsx`): while the groomer has a job on the go it is the inverted panel (`bg-panel-inverse`, 12px corners), the same tokens as the Reports headline panel: "Now" as the section heading with the priority chip, the job type large, the rego plate (2px edge in the panel's ink) and the car with its icon, where it is with a **Show on map** link (to `/yards?car=REGO`, a 44px target), "On it for 25 min" from the start time, the Start by / Done by line and its countdown in the panel's amber or red when one is set, the job's details under a rule, and one **Finish** button (52px, the panel's teal, `NOW_BUTTON`). The card keeps the job card's id, so focus still lands on it after I'm on it.
- **Nothing on the go:** the next job is the usual big card with Start or I'm on it (no dark panel), or "Nothing waiting. Nice." when the queue is empty. The queue, lock, claim and permission rules are unchanged: the page still shows only `nowTask` and `upNext`, and the same store calls start, claim and finish.
- **Your day** (`components/YourDay.tsx`) is a card with the shared `Ring` (76px): jobs done out of the day's total in the middle ("3, of 5"), "Your day" as its heading, "1 on the go, 2 waiting" and "Average job 31 min" (`dayLine` in `lib/dayLine.ts`). The ring's numbers come from `todayRing` in `domain/reports.ts` (the Office maths), fed with the groomer's own counts as before: done today, the one on the go, and everything waiting for them or Any groomer. The row of squares is gone.
- **Layout kept:** phone order is Now, Your day, Up next, Done today, Recent activity. A laptop keeps the right-hand column: Done today, Your day, Recent activity (closed). Up next and Done today keep the Phase 31 cards.

### Accessibility

- Finish is a real button named "Finish", the only button on the panel. The ring is `role="img"` named "3 of 5 jobs done today", with the same figure visible. Show on map has the rego in its name for screen readers. The panel's text and link use the inverted-panel tokens already used for text on the Reports panel (not measured again here); the focus ring on the panel uses the panel's teal.

### Matches the mock-up / differs

Matches: the dark Now panel with the chip, big type, plate, car, Show on map, "On it for", the note under a rule and a full-width Finish; Your day as a ring with one line; Up next with the normal cards; Done today folded.

Differs, on purpose:
- "Typical job" is "Average job" (Karlos).
- The panel is the inverted panel, so it is pale in Dark mode, as on Reports and as the mock-up's note says. It isn't a separate always-dark colour: no new token.
- The panel adds the Start by / Done by line and its countdown when a job has one (the old card showed them); the mock-up's job had none.
- Your day's line is "1 on the go, 1 waiting" then "Average job N min".

### Tests

- Unit: `YourDay.test.tsx` (the ring's name and figure, the words, an empty day), `GroomerDashboard.test.tsx` (the panel for a job on the go with "On it for" and Finish as its only button; a queued next job is a plain card with Start; the admin's average), `TodayStrip.test.tsx` (the shorter tile words, On time's "None").
- End to end: `e2e/my-jobs.spec.ts` (Your day's ring and words; after I'm on it the Now panel shows "On it for" and Finish, focus on it, no sideways scroll), `e2e/office.spec.ts` (the tile words).

Review fixes (12 Dec 2026):
- **Edited chip on the Now panel.** The panel shows "Edited" beside the priority chip when a job was changed after it was sent (`task.editedAt`), with "Changed at 9:05 am" as its hover title, as the job card does. The chip is one component, `EditedChip` in `TaskCard.tsx`, used by both; the panel passes its own border and text colours (`panel-inverse-line`, `panel-inverse-muted`). A job on the go is never finished, so the panel needs no "not finished" check.
- **Countdown contrast in Dark mode.** On the pale Dark panel (#DCE3E6) the countdown words were 4.33:1 (red #C62828) and 4.35:1 (amber #8A5F00), under 4.5:1. The Dark values are now `panel-inverse-high` **#BF2424 (4.63:1)** and `panel-inverse-medium` **#845B00 (4.65:1)**, the smallest step that clears 4.5:1 with a little margin. Light is unchanged (#FF7A7A 6.93:1, #F5C542 10.78:1 on #0E1B24). The only other users are the Calendar month grid's priority dots, which sit on the same panel and only gain contrast. `src/lib/tokens.test.ts` now checks both words colours are at least 4.5:1 on the panel in both themes; `tokens.json` and the brand guide carry the new values.
- Tests: `GroomerDashboard.test.tsx` (the chip, its title and place beside the priority; no chip on an unchanged job), `YourDay.test.tsx` (no average line while `avgJobMin` is null).

## Page 4: Calendar on a phone

### What was built

- **A strip of seven days** (`components/DayStrip.tsx`) leads the Calendar on a phone (under 640px, `useMedia('(max-width: 639px)')`, the same phone test as Reports): today and the next six days, each a button with the short weekday, the date number and up to three dots for its bookings. Above it, the month's name and a **Month** button. Tapping a day picks it (it goes into the address as before, `?day=`) and its jobs and hours show under the strip, the same `DayTimeline` as before, with "N booked" under the day's heading.
- **Month is one tap away:** Month swaps the strip for the existing month grid (`MonthGrid`, unchanged look and keys) with a **Close month** button above it. Tapping a day in the month (or Enter or Space on it) goes back to the strip on that day; the arrow keys and the month buttons only move the day, so keyboard use inside the month is as before (`onChoose` on `MonthGrid`, called only from a day's click).
- **A day more than a week out** (picked in the month, or opened from an address): the strip shows the Monday-to-Sunday week that holds it (`stripDays` in `domain/calendar.ts`), and a **Today** button appears beside Month to go back to the rolling seven. Chosen because a strip that always starts today could not show that day, and a strip starting on the picked day would slide about as you tap.
- **Laptops and tablets (640px and up) are unchanged:** the month grid and the day beside it (or under it on a tablet). The strip is not in the page there at all.
- Days past the booking limit are greyed and can't be tapped, as in the month. Dates are yard dates throughout (`yardDate`, `addDays`, `weekOf`).

### Accessibility

- The strip is a group named "Days" of real buttons, each with its full name: "Today, Saturday 12 December, no bookings", "Monday 14 December, 2 bookings". The picked day has `aria-pressed="true"` and today `aria-current="date"`.
- Today is a 2px ink ring and the picked day a teal fill (a ring drawn inside it when both), so neither relies on colour alone; forced-colours mode uses Highlight for the picked day, as the month does.
- Each day is at least 64px tall and at least 44px wide down to a 320px screen: seven in a row with a 4px gap from 400px, a 2px gap below that, and under about 360px the strip scrolls sideways inside its own box (never the page) with the picked day kept in view (review fix, below).
- Switching between the strip and the month puts focus on the picked day in whichever is now on show, once the address holds that day (review fix, below). After cancelling a booked job, focus falls back to that day in the strip or the month.

### Matches the mock-up / differs

Matches: the month name with a Month button, seven day tiles with weekday, date and dots, today ringed, the picked day filled teal, the day's heading with "N booked", the jobs under it.

Differs, on purpose:
- The jobs under the strip are the existing day timeline (Any time, then by the hour, with the Now line today), not the mock-up's simpler time-first list, as the brief asked ("as today").
- No "Book a job" button: booking stays on Office's Send a job (not in this page's brief).
- The strip fits seven days across instead of running off the edge, so nothing scrolls sideways.
- Existing tokens only (teal `brand` fill, `ink` ring, `line` borders); no new colours.

### Tests

- Unit: `calendar.test.ts` (`stripDays`: rolling across a month end, and the week for a day further on), `Calendar.test.tsx` (on a phone: seven named buttons with today marked and picked and no grid; tapping a day; Month opens the grid with focus on the day, arrows don't close it, a day there comes back to the strip with focus, its week and Today; Close month keeps the day). Existing desktop tests unchanged.
- End to end: `e2e/calendar.spec.ts`: a new phone test (seven buttons in one row, each at least 44px, today first and picked, a tapped day lists its job under the strip, Month shows 42 days in seven columns, a day ten days out comes back to the strip as its week with focus, Today goes back, no sideways scroll). It replaces the old phone test of the month grid, whose checks (42 cells, seven columns, 44px) moved into it. The other Calendar tests open the month on a phone first (`openMonth`, a no-op on a laptop) and are otherwise unchanged; the timeline test measures from the strip on a phone.

Review fixes and owner's request (12 Dec 2026):
- **Job cards open the job pop-up (Karlos: "remove the edit and the cancel job button on each job card on the timeline and just make the whole box clickable").** Every booked-job card on the Calendar (Any time and by the hour, phone, tablet and laptop) is now one button with no buttons of its own, named with the job, the rego and its time ("Groom car GBA101, start by 9:00 am, show details"). It opens the same job pop-up as an Office card (`JobDetails` in the popup `Drawer`), with **Edit** and **Cancel job** inside for the same people as before (`canEdit`, `canCancel`); anyone else still opens it to read the details, as on Office. Cancel job still asks "Are you sure?" first (Keep it as it is goes back to Cancel job); Edit opens the job form over the pop-up, and saving closes both. The rego plate keeps its own link to the map and does not open the pop-up. Focus goes back to the card when the pop-up closes (to the day if the job is gone). The card's button uses the Office pattern (the button's area stretched over the card), so the teal focus ring is on the job's name, as on Office. `BookedJobActions` is now only the pop-up's actions, in the Office pop-up's button sizes. In the pop-up, a job booked for a later day shows its "Booked for" chip and no waiting clock (it isn't waiting yet).
- **Day strip at 320px.** Under about 368px the seven days were narrower than 44px (43px at 360, 35px at 320). Each day now has a 44px minimum width (`minmax(2.75rem,1fr)`), the gap drops to 2px under 400px, and where seven still don't fit the strip scrolls inside its own box, with the picked day scrolled into view; the page itself never scrolls sideways. A 4px padding, pulled back with a negative margin, keeps focus rings from being clipped.
- **Focus after picking a day in the month.** When the picked day was already a button in the strip (for example viewing the week holding today+7 and picking today+3), focus could land on the old button before the address changed and be lost when the strip redrew. The refocus now waits until the address holds the picked day.
- Tests: `Calendar.test.tsx` (the card has no buttons and a full name; a groomer and sales on someone else's job open details with no actions; Rosie on her own job and Tracy get Edit and Cancel job; Enter and Space open it and focus returns to the card; the plate links to the map without opening it; Cancel asks then cancels with focus on the day; Keep it as it is; an untouched Edit sends the same day and focus returns to the card; the month pick that is already in the strip is focused only once picked); `e2e/calendar.spec.ts` (the old Edit and Cancel tests now go through the pop-up, including the fixed-clock test opening it with Enter; a new test at 360px and 320px: every day at least 44px wide and tall, one row, the last day picked and in view, no sideways page scroll).

## Page 5: Map side panel

### What was built

- **Yard at a glance**, a card at the top of the Map page's right-hand panel (above the By status / By location switch; under the map on a phone, in the same order as the panel): one thin bar per yard of bays with a car in them out of all its bays, with the numbers written beside the yard's name ("8 of 22 bays used, 14 free", "No bays yet" for a yard with none); then "12 cars by status" with one bar of every car split by status, each part as wide as its count, in the map key's order; a legend of each status (its icon and name, as the key under the map) and its count; and "3 not in a yard" when there are any.
- The map, the key under it, the sort switch and the lists are unchanged.

### Where the numbers come from

- `yardGlance` in `src/domain/cars.ts` counts everything, with the same rules as the rest of the page: a yard's used bays with `parkedCount` (now shared with `bayCountLine`, the line above the map), each status with `shownStatus` (as `carGroups` By status, so a car being groomed counts as Being groomed), and not in a yard with the same test as `carGroups` By location's last section (no yard, or a yard we don't know). A car in a yard but not in one of its bays counts in its status but in neither a yard's bays nor "not in a yard", as before.
- `cars.test.ts` checks that the glance agrees with `carGroups` (both sorts) and `bayCountLine`; `Yards.test.tsx` checks the card on the page against the lists below it.

### Accessibility

- The card is a region named "Yard at a glance". Both kinds of bar are hidden from screen readers because every number is written next to them: each yard's line, the "N cars by status" heading, and the legend list "Cars by status" ("Needs groom 4", "Ready 4"). Nothing is told by colour alone: the legend has each status's icon and name.
- Colours are the existing status tokens (red `alert` needs groom, amber `soon` being groomed, green `free` ready, `ink` sold, `ink-muted` on hold) and `ink` for used bays on a `surface-alt` track; no new colours.

### Matches the mock-up / differs

Matches: the card's title, a thin bar per yard with "8 of 22 bays used, 14 free" beside the name, the "12 cars by status" heading, one bar split by status in the map's status colours with icons in the legend.

Differs, on purpose:
- The status bar is a thin bar in the solid status colours with the counts in the legend ("Ready 4"), not pale parts with the numbers inside: there are no pale tokens for every status, and numbers inside a narrow part get cut off.
- "3 not in a yard" is a line under the legend (the brief asked for it; the mock-up had no car outside a yard).
- No status icons on the list headings and no folding Ready list: not in this page's brief.
- Tapping a part of the bar does nothing (the mock-up's open question, "should tapping a part of the status bar filter the list below?", is left for Karlos).

### Tests

- Unit: `cars.test.ts` (`yardGlance` agrees with `carGroups` By status and By location, and with `bayCountLine` per yard), `Yards.test.tsx` (the card sits above the sort switch, each yard's words match the line above the map, the heading counts every car, each legend count matches its list By status, "1 not in a yard").

## Close-out (15 Dec 2026)

The last batch of Phase 32, four jobs, one commit each:

1. **Brought in `main`** (`c7d5fc6`, the public legal drafts in `docs/legal/`). No conflicts.
2. **No big page headings on the tab pages (Karlos's request).** Office, My jobs, Map, Calendar, Reports and Staff drop the 28px title and the grey line under it. Each keeps its `h1` as visually hidden text (`sr-only`), with the same name and `tabIndex={-1}`, so the heading order and every test that finds the heading by role and name still hold (`PageHead`'s new `quiet` prop; Office's own head likewise). Kept and moved up: the date and time (Office, My jobs), the Reports dates ("Thu 19 to Wed 25 Nov, up to 2:40 pm"; the "How the groomers' week is going." sentence is gone), Send a job, Add a person and the Reports switches. The current tab is stronger, existing tokens only: `font-bold` (others semibold), a `brand-tint` fill with `brand-text` label and icon, and a thick `brand` bar (4px along the top on a phone, a 3px underline on a laptop), so it never rests on colour alone; `aria-current="page"` is still NavLink's. Profile, History, the yard editor, the sign-in and reset pages and the Feedback inbox keep their headings.
3. **Tap a status in Yard at a glance for its cars (Karlos's request).** Each legend entry is a real button ("Ready, 4 cars, show list", 44px tall) that opens a `Drawer` pop-up ("Ready, 4 cars") listing that status's cars with the side list's own `CarRow`, taken from `carGroups(..., 'status')`, so it is exactly the By status group in the same order; a car not in a yard reads "Not in a yard". A row opens the car on the map as in the side list (the pop-up steps aside first). Each part of the bar does the same on a click, mouse only (the bar stays hidden from screen readers, with a hover title). Closing the pop-up puts focus back on the legend entry. The legend and the bar now follow `STATUS_ORDER` (Ready first), as the list By status. Test: `Yards.test.tsx` (the legend's order is the sections' order; each pop-up's plates equal its section's; GBZ900 says Not in a yard; focus returns).
4. **Calendar pop-up review fixes.** If the open job disappears from `state.tasks`, the open state is cleared during render (an effect tripped the `set-state-in-effect` lint), so the focus hand-back runs and lands on the day. A failed edit's refusal shows once: the pop-up's alert now sits in `BookedJobActions` and is hidden while the edit form is open (the form shows it), and going Back from the form clears it. Tests: `Calendar.test.tsx` (one alert while the form is open, none after Back; the job going away closes the pop-up with focus on the day).

Moved to later phases, not started here: the three-colour system, per-yard sample cars and the Map redesign.

## Close-out fixes

Commit `ea1cd7d`: the Calendar's Now line starts to the right of the hour labels, and the Map's status pop-up refocuses in an effect and closes when its cars all go.

Checks at that commit, all run on the dev server: typecheck pass, lint 0 errors and 6 known warnings, 1,636 unit tests, build pass, end-to-end 272 passed and 16 skipped.

## Alerts on a phone

The cause: PR #55's phone run of `e2e/cars-and-alerts.spec.ts` went red because the alert banners covered the Map page's yard buttons. They were fixed at the top, full width, stacked and 10 seconds each, and once the big headings went the yard buttons moved up from y=166 to y=90, under two stacked banners (y=8 to 156 on a 375px phone), so a tap on Moorhouse landed on a banner.

The fix, Karlos's choice: one alert at a time, in the top left corner over the Ottobay logo (phone and laptop), gone after 5 seconds with a thin bar shrinking over them. The newest shows; any others wait behind it, shown as the edge of a second card peeking out underneath, and each gets its own 5 seconds when it comes up. On a phone it is 200px wide and 48px tall with 12px text and no bell icon (for room), so it stays inside the header row (which ends at y=65), left of Search and the name menu; on a laptop 320px wide with the bell and 14px text. The text wraps to two lines at most (the full text is still read out and is the hover title). The countdown pauses while hovered, focused or touched; with reduced motion the bar stands still and the alert still goes. The live region stays, so each alert is read when it shows, the ones that waited included. No spacing added back to the pages. Tests: `Frame.test.tsx` (5 seconds, pause and carry on, one at a time, the next with its own 5 seconds, Dismiss), and the end-to-end test checks each alert as it shows and dismisses "finished" straight away.

## Phase 32 done (15 Dec 2026)
- **Merged** in PR #55 as merge commit `1c05965`. Production was deployed on 15 Dec 2026.
- **No database change and no Edge Function change** in this phase.
- **Not checked on live:** the session did not do any signed-in checks on live (the no-testing-on-live rule). Only what is public was looked at; Karlos or the team check the signed-in pages.
- **Next:** Phase 33 (alerts), in progress on `phase-33`.
