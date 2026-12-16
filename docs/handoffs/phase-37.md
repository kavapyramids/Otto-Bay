# Phase 37: Map

Handoff for a new session. Written 16 Dec 2026 at the end of the session that built Phases 33 to 36. Built since: see "Phase 37 done" at the bottom, which wins over the plan above it. The owner approved the mock-up with one change (section 0, item 11).

Read first, in this order: `CLAUDE.md`, this file, `docs/handoffs/session-notes.md`, `docs/handoffs/phase-36.md` (what the Map and car pop-up look like now). The approved mock-up is `docs/handoffs/mockups/phase-37.html` (open it in a browser; it has a state switcher per section and a light/dark toggle). The same page is the owner's private artifact "Ottobay designs: Phase 37 Map".

## How to work (the owner's standing instructions)

- **Advisor structure.** The main session is the advisor: it plans, briefs sub-agents, reviews what they bring back and only does a task itself when it is too hard to hand over. Cheaper model for simple work, stronger for hard work: Sonnet for screens, mock-ups and docs; Opus only for migrations, Edge Functions, gesture code and security review; Haiku for lookups.
- **Keep usage down** (the owner's request, 16 Dec 2026). One session for this phase, started from these files. Fewer, well-briefed workers, not more. One committing worker per worktree at a time. One read-only security review at the end, plus one on the database slice. No advisor turns spent on "still running" updates. Settle open questions with the owner before building, not during.
- **Ask before** every push, pull request, merge, migration, function deploy and production deploy. Live has real data: read-only checks and approved changes only. Never test on live.
- **Develop and test on the dev server** (`dev-1`), never on the PC. Put every built page on the test copy (port 3200, `livelike.sh refresh <branch>` only) and tell the owner. Once a migration is on the test copy, never edit it in place; add a new one.
- **Design changes are shown before they are built.** The mock-up is approved; anything it does not show (see "Still open") is shown to the owner first.
- **Look.** The owner wants SIMPLICITY: short labels, one short help line at most, nothing crammed, buttons and fields spanning their panel. Plain English, NZ spelling, no em dashes, staff first names only, made-up regos, no dealership name.
- One branch (`phase-37`, cut from `main` after Phase 36 is merged) and one pull request. Every coding worker loads the `ponytail:ponytail` skill. Rules live in `src/domain/` with tests; screens call them.
- When the phase is merged and live: "Phase 37 done" note here, CHANGELOG live date, session notes, then ask the owner to run /compact.

## Where things stand (16 Dec 2026)

- Phases 33 and 34 are live. Phase 35 (Cars) and Phase 36 (Jobs, mechanics, departments): see the notes at the bottom of `phase-35.md` and `phase-36.md` for whether each is merged and live. Phase 37's migrations must sort after Phase 36's last one and can only go live after Phase 36 is live.
- The owner said he would draw the pages on paper. If he sends drawings, they win over the mock-up.

## 0. Owner's answers (Karlos, 16 Dec 2026; binding)

1. One tap on a car opens its pop-up as today; the pop-up gets a Move button, then you tap a free bay, then confirm. Press and hold still drags.
2. A car dropped on a taken bay: nothing happens, it goes back. No swapping.
3. Another yard or out of a yard: the Move button, switch the yard tab, tap a bay. Dragging stays inside the yard on screen.
4. Search does both: the panels filter as you type (matches ringed on the map), and picking a match jumps to that car and opens it.
5. Picking a status: the panels show only those cars and the others fade on the map. One status at a time.
6. Panel lines are sorted by bay.
7. On a phone the yard's free bays go in each yard panel's heading (for example "Moorhouse, 10 free").
8. Blocks: Road, Footpath, Building and Fence are all boxes you place, move and stretch; a fence is a thin box. No turning.
9. Any block can have a name (up to 20 characters).
10. Sample cars: 8 to 12 per yard, every status, mixed makes, free bays left. Yard names stay.
11. **Change to the mock-up (his only comment when approving it):** the location panels under the map sit in **three columns beside each other** (one per yard, then Not in a yard), not stacked. Each panel's table has **no status column**: the status shows as its **icon only, beside the car's make and model**. The **location (bay) is the last column**. So a line reads: rego or stock number, status icon, make and model, bay. The icon needs an accessible name (the status word) and a tooltip, because status must never be colour or shape alone for a screen reader.

Defaults taken without asking him (confirm when showing the first built page):
- Item 11 is for a laptop. On a phone the panels stay stacked and collapsed (three columns do not fit 375px), with the same line layout. With more than two yards the panels wrap to a new row.
- A section of bays may sit on top of a block (blocks are drawing only).
- The car-drawing touch-up is not in Phase 37.

Still open (the mock-up's own choices, not yet confirmed by him):
- Panel heading on a laptop says the car count ("Moorhouse, 12 cars").
- "All cars" is the last button in the key, lit when no status is picked.
- While dragging, the car turns to face the bay it is over.
- Taken bays in pick-a-bay mode are faded and hatched.
- A move to another yard names both yards in the confirm.
- Block size is shown as plain Width and Height numbers.
- Where "Edit layout" goes on a phone.
- Not in a yard rows show "None" for the bay with the away note under the make.
- "Click a status to show those cars." versus "Tap" on a phone.
- The mock-up's key says "Sold, awaiting pickup" and "Unavailable"; check against the Map key as built in Phase 36.

Known gaps in the mock-up: the cars and ground are simplified versions of the real drawing (build with the real `#carBody` drawing and `LotGround`), the typefaces are stand-ins, nothing in it is draggable, and it still shows the panels stacked with a status column (item 11 was not redrawn).

## 1. What Phase 37 is (owner's words, docs/handoffs/phase-33.md:95-102 and :179-189; the second overrides the first)
- Yard tabs on top, large map, search under it, one panel per yard plus "Not in a yard", Yard at a glance on the right level with the top of the map.
- The key moves into Yard at a glance, with an "All cars" button (opens Cars) under it and one line: "Click a status to show those cars." Tapping a status filters the panels.
- Laptop: all location panels open. Phone: status strip straight under the map, then rego or stock number search, then panels collapsed.
- Moving a car, both ways: tap the car then tap a bay, or press and hold then drag. Dropping near a bay (over its number or label) snaps to it. Obvious the car is movable while held. Confirm before it moves. Anyone.
- Yard editor: Road, Footpath, Building, Fence blocks always visible on the left; selecting something opens its editing section. Anyone can edit a layout.
- Carried over: three-colour system (teal, violet, pink/berry for charts only; focus ring teal) and per-yard sample cars.
Binding extras: one status order everywhere (STATUS_ORDER, Ready first); "car moved" is logged once and only on a real change of bay or yard; mock-ups use the real top-down car drawing, not rectangles; one finger pans at every zoom; free gaps between sections stay out; map never scrolls sideways; every new car or layout function's role list includes 'mechanic'; migrations sort after Phase 36's last one.
Already done by Phases 33 to 36 (do not rebuild): Map/List switch gone; new statuses; Map key with counts and status filter (Phase 37 only moves it); status pair removed from the pop-up; "Move a car here" from an empty bay exists (MoveCarPicker). The By status / By location switch (localStorage gb-map-sort) is replaced by the panels and goes.

## 2. How the Map works today (files)
- Data: yards, slots (yard_id, code, x, y, vertical, section_id, name), sections; cars.(yard_id, slot) FK with unique (yard_id, slot). Layout writes only via save_yard_layout (latest body 20261221000100_teams.sql:573; departments migration adds mechanic). Realtime publishes only task_log and board_pings; screens reload on yard_edited / car_moved rows.
- Drawing: src/pages/Yards.tsx (grid: YardMap left, CarLists right with YardAtAGlance); src/components/YardMap.tsx (tabs, Edit layout link, BayMap, MapKey; URL state ?yard ?car ?slot); src/lib/mapDraw.ts drawLayout; LotGround.tsx (memoised); LotBays.tsx (bay = g role=button with aria-label; `only` fades others); keyboard roving tabindex src/lib/bayNav.ts.
- Zoom/pan: src/lib/mapZoom.ts; src/components/useMapGestures.ts (one pointer pans, two pinch, TAP_SLOP 6px, rAF batching); BayMap.tsx buttons; map box max-h calc(100dvh-26rem).
- Pop-up: Drawer look="car": CarPanel or EmptyBay.
- Moving today: MoveCarPicker and BayField call store.editCar with the whole car; edit_car locks the car, check_bay, "Slot % was just taken. Pick another bay.", logs car_moved only on change.
- Editor: src/pages/YardEditor.tsx (draft, 50 undo); src/components/useSectionDrag.ts (mouse drags at once; finger holds HOLD_MS 400 then drags; second finger cancels; time-based edge pan); SectionOutlines, SizeHandles, SectionControls; rules in domain/yards.ts and domain/yardEdit.ts.
- Sample data: src/data/seed.ts mirrors private.seed_cars() (only scripts/livelike.sh calls it).
- Weaknesses: a move resends the whole car and has no "moved since" check; nothing draggable on the Map; counts shown twice and a short map on phones; no search on the Map page; thin one-make sample data; editor knows only sections; editor save overwrites another device's save; drag tests depend on timing.

## 3. Slices, in build order (two migrations, e.g. 20261224000000_move_car.sql and 20261224000100_yard_blocks.sql; check the newest name at build time)
0. Reliable drag tests (strong): data-held marker on the map wrapper while something is lifted; shared e2e drag helper in e2e/helpers.ts that waits on [data-held] and on end states, not sleeps; test.slow() on drag-heavy tests; reproduce with CPU throttling (CDP Emulation.setCPUThrottlingRate about 6) and prove with --repeat-each=20. No retries, no global timeout rise.
1. Per-yard sample cars and colour audit (cheap; seed_cars SQL reviewed by strong): keep every existing sample rego and bay, only add; update seed.ts, the seed-match test, count tests; redefine private.seed_cars() in the yard-blocks migration (never called on live).
2. Map page layout (cheap, strong review of height maths and zoom tests): as section 1; reuse carGroups(..., 'location'), yardGlance, the Cars page matcher; remove MapKey under the map and the By status / By location switch; delete map-sort.spec.ts; new e2e (laptop panels open, phone order, status filter, search hit and miss, no sideways scroll at 375px, 44px targets).
3. Moving a car:
   a. Database (strong): public.move_car(p_rego, p_from_yard, p_from_slot, p_yard, p_slot): same roles as edit_car plus mechanic; private.board_car lock (refuses picked-up); stale check "GBA202 has moved since. Look again." (P0001); private.check_bay; unique violation to "Slot % was just taken. Pick another bay."; updates only yard_id, slot, changed_at; logs via private.log_car_save; never touches status, flags or jobs; revoke public/anon/service_role, grant authenticated; pgTAP for each.
   b. Data layer (strong): store.moveCar in both stores, same words; MoveCarPicker and tap paths use it; BayField in the car form keeps editCar.
   c. Tap path (strong; also the keyboard and screen-reader path): shape after owner's answer; recommended: pop-up Move button, map enters choose mode with banner "Pick a bay for GBA202" and Cancel, yard tabs still work, confirm "Move GBA202 from M1-2 to R1-4?", live region announces.
   d. Press, hold and drag (strong): reuse useSectionDrag's hold engine with a grab resolver for [data-car]; hold for mouse too so a quick drag still pans; held car drawn in BayMap's overlay layer; pure snap function (unit-tested); lifted look (scale, shadow, teal ring, white halo), home bay dashed, readout "Drop in R1-4" / "Drop on a free bay"; confirm then moveCar; reduced motion.
4. Yard editor blocks:
   a. Database (strong): public.yard_blocks (id uuid, yard_id fk cascade, kind text check road/footpath/building/fence, x, y, w, h bounds, optional name 1-20 chars); RLS select for staff only; new 5-argument save_yard_layout(..., p_blocks jsonb) with caps (about 200 blocks) and checks; keep the 4-argument one untouched so old and new apps both work; private.yard_snapshot includes blocks (old history rows without the key read as none); pgTAP.
   b. Data and domain (strong): Block type; layoutOf, sameLayout, undo, settle; demo store; Layout changes wording.
   c. Editor screen: move and resize (strong, reuse useSectionDrag, SizeHandles); palette and panel (cheap).
   d. Drawing (cheap): LotGround draws blocks under bays with pattern fills, each kind distinct by shape and pattern, both lot themes; decorative on the Map, named buttons in the editor.
5. Docs and live steps (cheap): docs/handoffs/phase-37.md, session notes, CLAUDE.md file map; read-only step 0; rollback.
Left out: free gaps; swapping two cars; undo after a move; multi-car moves; rotated or curved blocks; blocks stopping sections; live cursors; merging editor drafts; car drawing touch-up; neutral sample yard names (unless the owner says otherwise).

## 4. Risks
- Live (46 cars, two yards): both migrations only add; no car or layout row changes; Phases 35 and 36 must be live first; old history rows have no blocks key; move_car uses the same car lock as edit_car.
- Phone in a yard: 400ms hold with a buzz separates move from pan; readout above the finger; strong lifted state for sunlight; gestures have never been tried on a real phone: a real-phone check outdoors is part of done.
- Accessibility: every move works without dragging; status never by colour alone; blocks differ by pattern and label; teal focus ring; 44px targets; aria-pressed and aria-expanded; reduced motion.
- Flaky drag tests: likely cause is fixed sleeps (touch helper sleeps 600ms assuming the 400ms hold fired; map-zoom:133 runs eight drags back to back). Fix in slice 0.

## 5. Mock-ups for the owner's approval (real colours, real car drawing, light and dark)
1. Map laptop 1280: no filter; one status picked; search hit and miss; yard with no bays; Not in a yard empty; long panel.
2. Map iPad portrait 820. 3. Map phone 375: one panel open, a status picked, a search hit.
4. Tap path: pop-up with Move; choose mode banner; free and taken bays; another yard's tab.
5. Drag: lifted car; home bay outlined; target ringed with "Drop in R1-4"; over a taken bay; at the map's edge; reduced motion.
6. Confirm and the two refusals. 7. Keyboard focus states.
8. Editor laptop: left palette, one of each block, a block selected, a section selected. 9. Editor phone.
10. Block close-ups on both lot themes. 11. New sample data.

## 6. Not determinable from the repo
The owner's paper sketch; whether the car-drawing touch-up was ever done; phone versus iPad use on the Map; "Click" versus "Tap" in the one line on touch screens.

## Phase 37 done (built 16 Dec 2026; merged and live)

Built on branch `phase-37`. **Merged and live:** PR #60, `main` at `445167a`. Live on 16 Dec 2026, 11:57 to 11:59 UTC (17 Dec NZ). Migrations `20261224000000_move_car` and `20261224000100_yard_blocks` were applied, then production deployment `dpl_zVE2bLwuhj5MXQH7wvqM9UjrpSMK` went on. The app rollback target is `dpl_EtFJMR4XbF3vzzybxbFGqWSHQFxN` (the Phase 36 deployment). No Edge Function changes. After going live: 46 cars unchanged, 0 blocks, and Office and Map looked at in a signed-in browser; nothing was moved or edited there. Still not done: testing on a real phone or with a screen reader.

**Sign-in works only on `ottobay.vercel.app`.** The old `groomers-bay.vercel.app` fails the robot check (Turnstile error 110200), so nobody can sign in there. Use `ottobay.vercel.app`. Pictures are in `docs/handoffs/screens/phase-37/` (Map at 1280, 820 and 375; light and dark; status, search, moving a car, and the blocks in the editor and on the Map). Mock-ups: `docs/handoffs/mockups/phase-37.html` (approved) and `phase-37-panels.html` (the panels as Karlos's item 11 asked).

**Test results** (dev server, `6ebff8a`, the last code change; docs only after it): typecheck and build pass; lint 0 errors, 7 warnings; unit 1988 of 1988; end-to-end 366 passed, 82 skipped, 0 failed. Database tests (pgTAP) 4131 checks in 25 files, 0 failing, at `3dd6c6a` (no migration changed after it). Map drag tests also passed 330 of 330 with the CPU slowed 6 times.

### What was built

- **Map page** (`src/pages/Yards.tsx`, `src/domain/mapPanels.ts`): yard tabs and the map; Yard at a glance beside it on a laptop, with the status buttons (the old key, with counts, plus All cars); a search under the map; one location panel per yard, then Not in a yard. Picking a status shows only those cars in the panels and fades the others on the map. Search filters the panels as you type, rings its matches on the map, and picking a match jumps to that car and opens it. Panel lines are sorted by bay and read: plate, status icon (named by the status word), make and model, bay. On a laptop the panels sit three across with their cars counted ("Moorhouse, 12 cars"); on a phone they are stacked and folded with the free bays in the heading ("Moorhouse, 10 free"). The old status bar under the map, the key under the map and the By status / By location sort are gone.
- **Moving a car, two ways** (`src/components/MoveCar.tsx`, `useHoldDrag.ts`, `YardMap.tsx`): Move in the car's pop-up, then a free bay, then Move in a question; or press, hold (400 ms) and drag the car. Both end in the same question, "Move GBA202 from M1-2 to R1-4?" (it names both yards when they differ), and both call the new `moveCar` in each store and `public.move_car` in the database. A taken bay refuses and the car goes back; there is no swapping. Another yard or out of a yard is done with Move, by switching the yard tab and tapping a bay; a drag stays inside the yard on screen.
- **`move_car`** (`20261224000000_move_car.sql`): anyone signed in, mechanics included. It locks the car and refuses if the car is not where the screen said ("GBA202 has moved since. Look again.", or "has been picked up"), if the bay is taken ("Slot % was just taken. Pick another bay.") or has gone from the map. It writes only the yard, bay and changed time, never status, flags or jobs, and logs one "car moved" row (a "car saved" row when the car leaves a yard, as `edit_car` does). A move to where the car already is writes and logs nothing.
- **A car's form keeps its current bay** unless the person changed it (`samePlace` in `CarForm.tsx`; the Supabase store reads the bay just before `edit_car`), so saving a car's details no longer undoes a move made since the form opened.
- **Start on every waiting job** (`GroomerDashboard.tsx`): with nothing in progress, every Up next card has Start (or I'm on it for an Any groomer job), so a groomer can pick the job to do first. With a job in progress nothing changes.
- **Blocks** (`20261224000100_yard_blocks.sql`, `src/domain/blocks.ts`, `BlockArt.tsx`, `BlockControls.tsx`, `YardEditor.tsx`): Road, Footpath, Building and Fence, each a box you place, move and stretch (a fence is a thin box; nothing turns). Any block can have a name of up to 20 characters. The editor has an Add palette on the left (a row along the bottom on a phone); selecting a block opens its Name, Width and Height and Remove block. On the Map they are drawn under the bays, each kind by its own shape and pattern (a dashed centre line, paving, a roof, posts), in both lot themes. Sections may sit on top of blocks.
- **Sample data** (local stack and test copies only): 20 cars across both yards (the 11 from before unchanged, 9 added: every status, mixed makes, free bays left, two in no yard with an away note) and three more jobs in progress, so Being serviced, Being filled and On the move show. Being groomed does not until someone starts a Groom job: Eyad and Charlie are kept free, because many tests start jobs as them. The demo store has the same 20 plus its 2 stock cars.
- **Drag tests made reliable:** the map's box carries `data-held` while something is lifted, and `dragOnMap` in `e2e/helpers.ts` waits on it and on end states, not on fixed sleeps. `e2e/map-sort.spec.ts` is gone; new specs are `map-panels`, `move-car` and `yard-blocks`; new pgTAP files are `move_car.test.sql` and `yard_blocks.test.sql`.

- **Someone else's layout save is no longer silently replaced** (`YardEditor.tsx`): an editor nobody has touched takes the newer layout by itself; one with changes keeps them and says "Someone else saved this yard while you were editing. Save replaces their changes. To keep theirs, close without saving."
- **Zoom buttons on a phone** sit in a row under the Map, clear of every bay, as the bay picker already had them.

### The database

- `public.yard_blocks` (id, yard, kind, name, x, y, w, h): staff can read it, nobody writes it except through `save_yard_layout`. A block is at least 4 by 4 and inside the same -10000 to 10000 square as sections.
- A new 5-argument `save_yard_layout(..., p_blocks)` saves the yard through the old 4-argument one, then replaces the yard's blocks. At most 200 blocks; a null list is refused, so a bad call can never wipe a yard's blocks. **The 4-argument function is not changed**, so the app from before this release still saves layouts and leaves blocks alone (checked in the SQL: the new function only calls it, and the old one never reads or writes `yard_blocks`).
- The layout history snapshot gains a `blocks` list; a history row from before it has no such key and reads as no blocks.
- `private.seed_cars()` and `private.seed_tasks()` are made again with the new sample data. Nothing calls them on live, and nothing in either migration inserts, changes or deletes a car, yard, section, bay or job on live.
- No Edge Function changed (`git diff 96e151a..HEAD -- supabase/functions` is empty), so no function is redeployed.

### Decisions

- The app reads every yard's blocks in pages when it loads, and **refuses to load if that read fails** (the same as any other table). On purpose: a layout save replaces a yard's blocks, so a short or failed read would let the next save delete the rest. It also means the new app must not be deployed before the migrations.
- Blocks are drawing only. Nothing stops two blocks, or a block and a bay, overlapping.
- All cars in the key clears the status pick (it does not open the Cars page, which section 1 of this file said). It is the last button on a laptop and the first on a phone.
- The one line under the key says "Click" for a mouse and "Tap" for a touch screen.
- Pick-a-bay mode fades and hatches taken bays; a held car turns to face the bay it is over; the readout says "Drop in R1-4" or "Drop on a free bay"; with reduced motion the lifted look is a thicker ring instead of scaling.
- Edit layout is a pencil alone on a phone and the word beside it from `sm` up. A car in Not in a yard shows "None" for its bay, with the away note under the make.
- Block size is two plain numbers, Width and Height, with one line of help ("Whole numbers, 4 or more. A bay is 26 by 44.").

### What differs from the approved mock-up

- The first mock-up (`phase-37.html`) still showed the panels stacked with a status column. As Karlos asked (section 0, item 11) they are built three across with the status as an icon only, beside the make and model, and the bay last; `phase-37-panels.html` shows that.
- The mock-up's cars and ground were simplified; the build uses the real car drawing and `LotGround`. Nothing in the mock-up was draggable.
- The mock-up's key wording ("Sold, awaiting pickup", "Unavailable") was not compared with the Map key as built; the build keeps the Map key's own words from Phase 36.
- The "still open" choices in section 0 were all built on the mock-up's own answer (listed under Decisions) and have not been confirmed by Karlos.

### What is not verified

- Moves and blocks have **not been tried against a real database through the app**, **not on a real phone** (the hold-then-drag has only run in Playwright and the CPU-throttled browser) and **not with a screen reader**. The database rules have pgTAP files, and the tap path is the keyboard and screen-reader path, but nobody has listened to it.
- Both migrations are on the dev server's test copy (applied by `livelike.sh refresh`, 16 Dec 2026), so neither file may be edited in place any more. The copy needs a `reset` to show the new sample cars.
- The first-time tour was not updated for the Map changes.

### Known limits

- **A move that lands in the fraction of a second between a car form's read of the bay and its save is undone.** `edit_car` always writes the bay, so the store reads it just before the save, which narrows the gap to one round trip but does not close it. Closing it needs `edit_car` to take "leave the bay alone", which is a migration; suggested for Phase 38 (it is not in `phase-38.md` yet).
- **Two people who save the same yard's layout at almost the same moment:** the last save wins, with no warning. Closing it needs a version check in `save_yard_layout`, a migration.
- **Old tabs and blocks:** an editor still open on the Phase 36 app does not know about blocks, so a save from it can close up the gap a road sits in (drawing only; no block, bay or car is lost).

### Live steps, in order (each with Karlos's OK; CLI or MCP, never the SQL editor)

Phase 36 is already live. Live has real data, so everything below is read-only checks and the two approved migrations. Nothing here adds, changes or removes a car, layout or block by hand.

0. **Read-only checks.** Run the step 0 query in each migration's header. All must be true: for `move_car`, the function is free, the helpers exist and the `mechanic` role exists; for `yard_blocks`, the table is free, there is exactly one `save_yard_layout`, it already names `mechanic`, and `private.yard_snapshot(text)` exists. Write down the live car count.
1. **Apply `20261224000000_move_car.sql`** on its own. It adds one function. The Phase 36 app is unaffected.
2. **Apply `20261224000100_yard_blocks.sql`.** It waits at most 5 seconds for a lock and then fails, so apply it again if it does. The Phase 36 app is unaffected: it saves layouts through the 4-argument function and never reads blocks.
3. **Deploy the app**: a production deployment of `main` through the Vercel API, as `CLAUDE.md` says. Only after steps 1 and 2, because the new app will not load without the blocks table. No function is redeployed. Ask everyone to refresh tabs that were left open.
4. **Post-checks, read-only:** `/`, `/office` and `/groomer` load; `list_migrations` shows the two new versions; `to_regclass('public.yard_blocks')` is not null and it holds 0 rows; the car count is what step 0 wrote down. Not `check-live.mjs` (it resets the board). Do not try a move or a block on live: they would be real data.

### Rollback

- **The app can be rolled back on its own** (promote the previous production deployment). Both migrations only add, and the Phase 36 app does not use them: its 4-argument layout save still works and leaves blocks alone, and it ignores the `blocks` key in history rows. Do this first if anything is wrong, and avoid editing layouts while it is rolled back if blocks exist (see "Old tabs and blocks").
- **To remove the database changes**, after rolling the app back: each migration's header has the steps. For `yard_blocks`, in one transaction: drop the 5-argument `save_yard_layout`, put `private.yard_snapshot` back to its `20261216000000_bay_names.sql` body, drop the table (every block is lost), and delete its row from `supabase_migrations.schema_migrations`. For `move_car`: drop `public.move_car` and delete its row. Cars stay where they were moved, and the log rows stay.
