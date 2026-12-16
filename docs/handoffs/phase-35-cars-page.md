# Phase 35: the Cars page and the new tab order

Branch `phase-35-cars` (cut from `phase-35`). Built from the approved mock-up (sections 1 "Tabs" and 5 "Cars page").

## What is here
- `/cars` for everyone signed in: `src/pages/Cars.tsx`, with `components/CarsList.tsx` (table on a laptop, cards on a phone), `CarsCells.tsx` (one cell for both), `CarPlate.tsx` (rego plate, dashed Stock plate, colour swatch, Sold and Unavailable tags) and `ColumnChooser.tsx` (a panel on a laptop, a bottom sheet on a phone). Text rules are in `domain/carsPage.ts`.
- Tabs (`Header.tsx`): Office, My jobs (admin only), Map, Cars, Calendar, Reports, Staff. A groomer sees My jobs, Map, Cars, Calendar. A groomer who opens `/office` is sent to `/groomer` (`OfficeOrJobs` in `routes.tsx`; `OfficeDashboard` itself is unchanged).
- Columns are saved with `setCarColumns` and loaded with `carColumns` (none saved means every column). A failed save shows the refusal and keeps the previous choice. A sort on a column that gets hidden is dropped.
- `carsTable.ts` change: the Status column is the stored status or Being groomed (`tableStatus`); Sold and Unavailable are flags in Notes, not statuses, so the sort no longer ranks them as statuses.

## Where `CarForm` goes after the merge
The Add a car button is a link to `ADD_CAR_LINK` (`/yards?add=1`) at the top of `src/pages/Cars.tsx`. The Map ignores that flag today (a car is added by tapping an empty bay). After the merge, replace the `addCar` link with a button that opens `<CarForm mode="add" onDone={...} onCancel={...} />` (in a drawer or dialog, the same way the Map hosts it), and delete `ADD_CAR_LINK`. `onDone` should close it; the page list refreshes by itself because it reads `state.cars`.

## CLAUDE.md edits for the advisor (after the merge)
1. In Layout, the `src/main.tsx` router line: add `/cars` (every signed-in person; the Cars page) and say that `/office` sends a groomer to `/groomer`.
2. In `src/pages/` add: `Cars.tsx` is `/cars`.
3. In `src/components/` add: `CarsList.tsx`, `CarsCells.tsx`, `CarPlate.tsx`, `ColumnChooser.tsx`; in `src/domain/`, `carsPage.ts` (Cars page text and order).

## Mock-up differences and choices
- Sort arrow: the mock-up's note says an arrow pointing down means A to Z, but its code turns the arrow up for A to Z. I followed the note: down is A to Z, up is Z to A.
- Phone: the mock-up draws no Add a car button; one sits under the search row.
- Body type shows the car's stored body type only (the Map icon's guess is not shown), so older cars can show a dash.
- Default order: cars on a yard first, newest change first, then cars picked up, newest first.
- A right-click needs a mouse; on a phone the Columns button is the way in.
