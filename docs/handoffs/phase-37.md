# Phase 37: Map

Handoff for a new session. Written 16 Dec 2026 at the end of the session that built Phases 33 to 36. Nothing in Phase 37 is built yet. The owner approved the mock-up with one change (section 0, item 11).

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
