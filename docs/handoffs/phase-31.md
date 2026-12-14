# Phase 31: the tidy batch (Office, Map, Calendar)

Branch `phase-31`, cut from `phase-30` at `3787e53`. No database migration, no Edge Function change, no deploy.

## What Karlos asked for (11 Dec 2026, tidied)

A. Calendar
1. The day timeline beside the month should be as tall as the month on a laptop, start at 8 am at the top, and the hour rows should stretch evenly to fill it (it stopped short). Same hours as before (rows 8 am to 5 pm, the day ends at 6 pm). On a phone it stays under the month at its own height.

B. Office (too crowded: too many words and options)
2. Today so far's chart shows 8 am to 6 pm only, always. Nothing stretches it; a bar past an edge is cut off there.
3. Slimmer job cards everywhere on the Office page: the location as plain text, no "asked by" person, no "Done by" line. Keep title, rego plate, car icon and name, note, priority chip, waiting time and finished time.
4. The whole card opens a pop-up with the full details: job, car, location with Go to yard (`/yards?car=REGO`), who asked, who did it, times, note, flags. The rego plate still goes straight to the map and does not open the pop-up.
5. Waiting cards (a groomer's or Any groomer's) lose the High, Med, Low buttons, Edit and the three-dot menu. All of it moves into the pop-up for the same people.
6. The change-job form's Day and Time titles lose "(optional)".

C. Map
7. The Key under the map is a plain wrapping row of the status icons and words, no fold and no "Key" title. The per-yard car lines under the map go (the list on the right says it).
8. The right-hand list gets a By status / By location switch and lists every car once. By status: one section per status, Ready first, parked cars included. By location: one section per yard, then Not in a yard. Remembered per person in `localStorage`. Default By status.

## What was built

1. **Calendar.** On a laptop the day's content is taken out of the grid's flow, so the month alone sets the row height and the day's box is exactly as tall. The "By the hour" box fills what is left and each hour row grows by an equal share (`lg:flex-[1_0_auto]`), so on an empty day the rows are equal and reach the bottom. A row with jobs is at least its own height; if the rows ever need more room than the month gives, the box scrolls inside. Outside-hours days still scroll and open at the first job, as before. Phones are unchanged.
2. **Today so far chart.** `chartRange(now)` is always today 8 am to 6 pm at the yard. New `clip()` cuts a bar at either edge and drops one wholly outside. The Now line and its label are drawn only between 8 am and 6 pm. The old "stretch for a job" code and its yard-midnight floor are gone (a fixed range inside today can't cross midnight, so the clamp was dead).
3. **Slim cards.** `TaskCard` no longer shows the asker or "Done by"; the location is plain text with the map pin. Same on My jobs (shared card, see below).
4. **Card pop-up.** `TaskCard` takes `onOpen`: the job title becomes a button whose tap area covers the card (a stretched `::after`), with the name "Groom car GBA202, show details". The rego plate, photos and any buttons on the card sit above it (`relative z-10`), so the plate is its own link and never opens the pop-up. New `JobDetails.tsx` (in the existing `Drawer`, look `popup`) shows the type, priority chip, Flagged, Cancelled, booked label, rego plate with car icon and make, where it is with **Go to yard**, the note, then Asked by (name and time), For / On it / Done by, Started, Finished (or Cancelled), Time (Start by or Done by), Waiting or Due, Changed, the finish note and photos. Errors from an action show inside it. Used for up-next cards, in-progress cards, Done today and Flagged.
5. **Actions moved.** Waiting cards have no buttons of their own now. In the pop-up: priority (High, Med, Low; Tracy, RJ and the admin, `can(me, 'reprioritise')`), Edit (whoever may edit, `canEdit`: the asker or a manager; it swaps the pop-up for the change-job panel and focus comes back to the card after), and Cancel job (`canCancel`), which still asks "Are you sure?" inside the pop-up; Keep puts focus back on Cancel job. `More` (the three-dot) is deleted. `PriorityButtons` stays, used only in the pop-up.
6. **Form titles.** "Day" and "Time today" / "Time on <the day>" with no "(optional)".
7. **Map key.** `MapKey` is a plain `ul` ("Map key") of the status tags plus "Your job", wrapping, with no fold and no title. Removed from under the map: the Key fold itself, and the "Cars in each yard" list (one line per yard, "Moorhouse: 3 ready, 3 need a groom, 1 sold, awaiting pickup" and the St David St line). Under the map now: the "Tap a bay" hint and the key row. `yardCounts`, `statusSummary` and their words were only used there and are deleted.
8. **Sort switch.** A two-part toggle (By status, By location) above the list. `carGroups()` in `domain/cars.ts` replaces `readyCars()`: every car once, sections with no cars left out, cars in map order then by bay. Status order: Ready, Needs groom, Being groomed, Sold awaiting pickup, On hold (the order the old yard summary used). By location adds each row's status tag; By status doesn't need it. Rows open the car on the map as before. Saved in `localStorage` under `gb-map-sort` as a map of person to choice, like `Fold`.

## The three-dot menu

It held one thing: **Cancel job**, on waiting cards and on in-progress cards, for whoever `canCancel` (the asker for their own waiting job; Tracy, RJ and the admin for any waiting or in-progress job). It is now the last button in the job's pop-up, for the same people and the same job states, and still asks first.

## Decisions (judgement calls)

- **In-progress cards keep Put back in queue and Give to another groomer** on the card (Tracy, RJ, admin). The brief named waiting cards only; only the three-dot left in-progress cards, and its Cancel job is in the pop-up.
- **My jobs:** the slimmer card comes free from the shared `TaskCard`, so a groomer's cards also lost the asker line, and the location is plain text there too (the rego plate still opens the map). My jobs cards do not open a pop-up (no `onOpen` passed); nothing else on My jobs changed.
- **The card's name** is "<job> <rego>, show details" so a screen reader says what the tap does, and it starts with the visible title (label in name).
- **Empty sections** are left out of both sorts; with no cars at all the list says "No cars yet."
- The pop-up's priority change keeps the pop-up open (the pressed button shows the new priority); Edit and a successful Cancel close it.

## How to test

- Office as RJ: tap a waiting card. Check the details, Go to yard, High/Med/Low, Edit, Cancel job (asks first). Tap a rego plate: the Map opens with no pop-up. Tab to a card and press Enter: the pop-up opens; Escape returns focus to the card.
- Office as Rosie on a job Martin asked for: the pop-up has no priority, Edit or Cancel job.
- Today so far after 6 pm (or with a job that ran past 6 pm): the axis ends at 6pm, the bar stops there, no Now line.
- Map: By status (Ready first), By location (yards, then Not in a yard), reload keeps the choice, another person keeps theirs. The key is a plain row.
- Calendar at 1280 wide: the day's box bottom lines up with the month; hour rows are equal on an empty day.
- Unit: `chartRange.test.ts`, `TodayStrip.test.tsx`, `OfficeDashboard.test.tsx` ("the job pop-up"), `Office.saved.test.tsx`, `cars.test.ts` (`carGroups`), `Yards.test.tsx`, `YardMap.test.tsx`, `Calendar.test.tsx`. E2E: `office.spec.ts` (pop-up), `map-sort.spec.ts` (new), `flow.spec.ts`, `groomers.spec.ts`, `cars-and-alerts.spec.ts`, `calendar.spec.ts`.

## Review follow-ups (after the first pass)

- `clip()` drops a bar that only touches the 8 am or 6 pm edge (no 2 px sliver); a zero-length job inside the range is still drawn.
- `carGroups`: a car in a yard that is not in the list sorts after the real yards, not before them.
- Calendar on a laptop: the hours box is the only scroller (the day panel is `overflow-hidden`, the box keeps at least 10rem). Root cause: the box's `lg:overflow-y-auto` was written straight against a template placeholder, so Tailwind never made the class and only the panel scrolled; it now has a space after it. The scroll-to-first-job effect runs on every day, not only wide ones, and always targets the box.
- Calendar on a laptop, second pass: with about six or more Any time jobs on a day the Any time list could push the hours box out of the day panel and cut jobs off with no way to scroll. The list is now capped at 40% of the panel and scrolls on its own (keyboard reachable), and the hours box stays the main scroller. Phone layout is unchanged. The scroll-to-first-job sum no longer subtracts the box's own offset (a row already measures from the box), and a stray double space in a class string is gone. New checks: an e2e day with 8 Any time jobs at 1280x800, and a `clip()` case for a zero-length job on the 8 am and 6 pm edges.
- Today so far: the Now label sits under the hour labels and the dashed line stops above them, so they no longer overlap.
- Merged the two test-only fixes from `phase-30` (`CarNotes.test.tsx`).

## Not done

- Reports with charts moves to Phase 32; the sign-in tidy to Phase 33.
- No pop-up on My jobs cards (not asked).

## Phase 31 done (12 Dec 2026)
- **Merged** in PR #54 as merge commit `b90e2ce` (11 Dec 2026 UTC), after PR #53 (Phase 30, `44f9cb1`). The docs PR #20 (public legal page drafts, lawyer notes removed) merged as `c7d5fc6`. GitHub `check` and `database` were green on each; the red `Vercel` check is the Hobby-plan block.
- **No migration and no Edge Function** in this phase. Phases 30 and 31 went live together: the three Phase 30 migrations first (see `phase-30.md`), then one production deployment.
- **Production deploy:** Vercel project `ottobay` (team KP Enterprise). Deployment `dpl_8MX1VzV57MvkTMwBPtyCrJwFFeJ4` of `main` at `c7d5fc6`, target production, created as `kavapyramids` through the Vercel connector, git source type `github` with the repo's numeric id `1465144148` (it survives a rename), ref `main`. Ready in about 15 seconds. `/`, `/office` and `/groomer` returned 200 signed out on both `ottobay.vercel.app` and `groomers-bay.vercel.app`. Nobody signed in on live afterwards.
- **Rollback:** promote `dpl_HwTydmXe7LEsbKV5fb1UAjSapfJ4` (Phase 29).
- **Repo:** Karlos renamed it to `kavapyramids/Otto-Bay` (the old name redirects). "Automatically delete head branches" is on; 51 merged remote branches were deleted on 12 Dec, leaving `main` and `feat/ottobay-own-app`.
- **Next:** Phase 32, in progress on `phase-32` (see `phase-32.md`).
