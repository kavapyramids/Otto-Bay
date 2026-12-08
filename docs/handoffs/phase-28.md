# Handoff: Phase 28 (map editor rework)

**Status: built and reviewed on 8 Dec 2026. NOT pushed, no PR, nothing live. Waiting on Karlos's test on the dev server's test copy and his OK to push.** Branch `phase-28` (tip `93cc5b0`). Loop rules: `loop-advisor-fable.md`. The wider queue: `phase-28-plus.md`.

## Goal
Karlos, in his words (8 Dec 2026): no "More" button, "show everything all at once so people can see it"; "zoom out, zoom in, scroll across the map and adjust everything"; "make each section smaller or bigger"; "make things draggable and move around, make it more dynamic. Instead of having all of these buttons"; "click and drag or touch and drag, touch and hold".

**Done when:** in the yard editor a section is moved and resized by dragging, bays can be named, nothing is hidden behind "More", and tapping an empty bay on the Map offers to move an existing car there.

## Karlos's answers (8 Dec 2026)
- **Every role can edit the yard layout, sales included** ("all roles can edit the yard, because everyone should be able to edit the yard, especially the groomers, because they are the ones on the ground"). Today sales are refused in the app and in `save_yard_layout`, so this is an app and database change.
- **Moving and adding cars stays with groomers (and the admin):** "usually the groomer will be the one physically moving the car". A manager or other staff member sends a job asking for the move. No change to who can save a car.
- **The move arrows and the plus/minus steppers go completely** ("They are kind of in the way"). Dragging moves and resizes. The keyboard stays as the fallback for people who can't drag.
- **Bay names:** at most 10 characters, and no two bays in one yard share a name.
- **Photos belong to the car, not the yard,** so "Add photo" stays on cars that have left the yard. No change.
- **Not answered, advisor's defaults** (Karlos sees them on the test copy before any push): a dragged section snaps one bay at a time (the old arrow step); on a phone the controls show by themselves when a section is selected instead of starting folded.
- A tap on an empty bay in the editor stays as now (selects the section and marks the bay).

## What exists today (code survey, 8 Dec)
- The "More" fold in `SectionControls.tsx` holds only the Section letter. The editor renders `BayMap` with `fill`, which hides the zoom buttons.
- `useMapGestures.ts` is the only pointer code (pan, pinch, wheel). There is no drag library.
- Sections store x, y, rows and bays per row, so move and resize are front-end only, through the existing `save_yard_layout`. Section and yard names are already editable.
- A bay has no name column, so a new migration is needed (named after `20261215000000`).
- `setSection` in `src/domain/yards.ts` regenerates a section's bays, so a bay removed on its own comes back when the section is renamed, moved or resized. This is a bug to fix.
- `canEditYards` excludes sales, and `save_yard_layout` (current definition in `20261203000100_admin_role.sql`) lists groomer, manager, gm and admin.
- Adding or moving a car is `can(me,'editCars')` and `save_car`, groomers and admin only.
- The Map's empty-bay pop-up is a new-car form only. The full car list is already in app state.

## Slices, in order
1. **Removed-bay bug** (sonnet). Done when a bay removed on its own stays removed through a rename, move, facing change or resize of its section (where the bay still exists after the resize). Tests first in `src/domain/`.
2. **Database and rules** (opus; database and security review). Done when a new migration adds a nullable bay name (1 to 10 characters after trimming, unique within a yard, same safe-character care as other names), `save_yard_layout` saves it and allows every staff role including sales, and `canEditYards` allows sales. Types, `rows.ts`, both stores and the seed stay in step. pgTAP tests first. Pure ASCII.
3. **Editor controls** (sonnet). Done when "More" is gone and the Section letter sits beside the name; the arrows and steppers are removed; the zoom buttons (minus, plus, Whole yard) show in the editor; on a phone the controls show when a section is selected; tapping a bay offers a Name box for it; and the changed-letter stranded-car refusal shows at once, not only at Save.
4. **Drag** (opus). Done when a section moves by dragging (mouse drag; touch and hold, then drag), snapping one bay and refused if it overlaps; drag handles on the selected section resize by whole rows and bays, with a car in the way refused at once; one finger still scrolls or pans when not holding a section; the keyboard fallback works (arrow keys move the selected section, a modifier resizes) with a screen-reader hint; and undo records one step per drag. No new dependency.
5. **Map** (sonnet). Done when a tap on an empty bay (groomers and admin, as now) offers "New car" or "Move a car here", with a searchable list of all cars by rego, using the existing `saveCar`.
6. **Docs and gate.** Checks on the dev server, code, database and security reviews, screenshots at 375px and laptop in light and dark, CHANGELOG, README, `CLAUDE.md`, session notes, and the done note below.

## Not in this phase
Who may add or move cars; dragging a car between bays; free-pixel section sizes; angled rows; everything in queue items 2 to 7 of `phase-28-plus.md`.

## Risks to check while building
- Whether the map's drawing pulls sections in (`drawLayout` in `src/lib/mapDraw.ts`, `look()` in `yardEdit.ts`), so a dropped section could land somewhere other than where it was dropped.
- Section x and y must stay whole numbers within the database limits.
- A save from another device overwrites an open draft. This already exists and is more likely now that every role can edit.
- `e2e/yard-editor.spec.ts` clicks "More" and the steppers, so it must be rewritten.

## What was built (8 Dec 2026)
The five building slices, in order, then the review round. Hashes are from `git log origin/main..phase-28`.

**1. Removed bays stay removed** (`721d8b7`, `156e329`). A bay taken out on its own no longer comes back when its section is renamed, moved, turned or resized. Putting removed bays back is now its own button, "Put back removed bays" (`putBackBays` in `src/domain/yardEdit.ts`). An unchanged `setSection` keeps gaps.

**2. Bay names, and every role edits the layout** (`4862dd0` database, `f0c51af` app rules and sales, `eca2181` types, `01082e9` old tabs, `3637f86` and `9ed9df5` the letter rule and database review fixes).
- Migration `20261216000000_bay_names.sql`: a nullable `slots.name`, one name per yard (any case), and `save_yard_layout` saves names and now lets sales save too (every active staff role).
- The rules (`bayNameProblem` in `src/domain/yards.ts`, same words as the database): at most 10 characters; letters A to Z, numbers, spaces and hyphens only; at least one letter; no repeats in a yard ignoring capitals; not another bay's code. The refusals, word for word:
  - "A bay name can be at most 10 characters."
  - "Bay names can only have letters, numbers, spaces and hyphens."
  - "A bay name needs at least one letter."
  - "Another bay in this yard is already called <name>." (it quotes the bay with the lower code)
  - "Another bay in this yard has the code <code>. Pick another name."
- Who may do what: every role can edit the yard layout, sales included (`canEditYards`). Adding or moving cars is unchanged: groomers and the admin only. A manager or sales person sends a job instead. The Map's hint for the others now reads "Tap a car to see where it is. Only groomers can add or move cars."
- A save that sends a bay with no `name` key keeps the saved name, so an old app tab cannot wipe names. `"name": null` or `""` clears it.

**3. Editor controls** (`a8227b1`, `00f6953`).
- The "More" fold is gone; the Section letter sits beside the name.
- The zoom buttons (Zoom out, Zoom in, Show the whole yard) show in the editor.
- On a phone the controls sheet opens by itself when a section is selected.
- A "Bay name" box (optional, 10 characters) appears when a bay is picked, beside "Remove bay".
- A named bay shows its name on the map in place of its number, turned on its side in a nose-in bay. Everywhere a bay is described it reads like "Wash (M2-1)": pop-up titles, car places, the list and screen reader names.
- A changed letter that would strand a car is refused at once, not only at Save.

**4. Drag, resize and keyboard** (`72dd236` pure rules, `dcbdecf` the editor, `3f967d1` end-to-end tests, `10f7a22` and `8054b4b` handle fixes and tests). No new dependency (`useSectionDrag.ts`).
- Mouse or pen: press a section and move past the tap distance, and it drags at once. Touch: hold a finger on the section for 400 ms (it lifts, and the phone buzzes if it can), then drag. A finger that moves first is left to the map (page scroll or pan); a second finger hands back to the map (pinch).
- Dragging snaps one bay at a time. A drop that overlaps another section is refused and the section stays where it was.
- Resize handles (44 px boxes over the map at any zoom) on the selected section's end and bottom change whole rows and bays. A car in the way is refused at once.
- Keyboard: with a section picked, the arrow keys move it one bay and Shift with an arrow changes its size; a hidden hint tells screen readers, and a polite line says what happened.
- The arrows and the plus and minus steppers are gone from the panel.
- One undo step per drag. The refusals: "<Section> is in the way.", "That is too far from the rest of the yard.", and "Move <rego> out of bay <code> first." for a car that a resize would strand.
- While a drag is live a readout says what is happening (for example "Drag <section> to move it.").

**5. The Map's empty-bay pop-up** (`4e33687`, `74d24b3`). Tapping an empty bay (groomers and the admin) now offers "New car" (the existing form) or "Move a car here": a list of every car on the board, searchable by rego, then a plain confirm line and "Move car". It uses the existing `saveCar`; the old bay is left free.

**Review round** (`9ed9df5` database, `93cc5b0` app): see "Reviews".

Screenshots are in `docs/handoffs/screens/phase-28/` (24 JPEG files, about 2 MB, taken from the dev server's test copy in demo mode as Eyad, a groomer, at 375x812 and 1280x800, light and dark). Names are `<shot>-<phone|laptop>-<light|dark>.jpg`:
- `editor-idle-...`: the editor with nothing picked.
- `editor-section-selected-...`: Middle rows picked, with its handles and panel.
- `editor-bay-picked-...`: a bay picked and named "Wash" (the Bay name box).
- `map-named-bay-...`: the Map after saving, with "Wash" drawn in bay M2-1.
- `map-new-car-...`: an empty bay's pop-up on "New car".
- `map-move-car-...`: the same pop-up on "Move a car here", with the list.

## Decisions made by the advisor (for the PR's Decisions section)
1. **The editor draws sections exactly as stored, and settles the layout.** The Map's drawing closes up empty gaps wider than about one bay, so a dragged section could have been drawn somewhere other than where it was dropped. The editor now draws what is stored, and settles the layout when it opens and again on Save (`settle` in `src/domain/yardEdit.ts`). Big gaps close up on Save and the editor says so. Free gaps on the Map (no squeezing, plus a one-off migration to move what is stored) was costed at half a day to a day and is left for Karlos to decide.
2. **A save from an old tab that sends no names keeps the stored names.**
3. **A bay name needs at least one letter,** so a bay named "3" cannot be confused with bay 3 (the map shows the name in place of the number).
4. **Number-only names and accented names (macrons) are refused for now.** Whether to allow macrons is an open question for Karlos.
5. **A car on a job in progress can be moved from the picker,** the same as the existing Bay box allows.
6. **Dragging snaps one bay at a time; on a phone the controls open when a section is selected.** (Karlos had not answered these; they are the advisor's defaults.)

## Checks
Dev server (heavy checks never run on the PC), on commit `93cc5b0` (the branch tip):
- typecheck: pass
- lint: 0 errors, 6 existing warnings (2 in `src/state.tsx`, 4 in a Phase 25 mock-up script under `docs/`)
- unit: 1393 of 1393
- build: pass
- end-to-end: 238 passed, 10 skipped, none failed
- pgTAP (database): 13 files, 2151 tests, run on commit `9ed9df5`, the last commit that touched the database (`git log -- supabase` confirms it)

Screenshots: no sideways scrolling in any of the 24 shots (checked in the browser at the time).

## Reviews
- **Code review:** no critical or high findings. Two medium fixed: a resize handle hidden behind the corner buttons, and focus lost in the car picker. Low items fixed: a stale car copy on move, and a lost click after an unfinished press (`93cc5b0`).
- **Security review:** safe to merge. Nothing critical, high or medium.
- **Database review:** safe to apply. Test gaps and the rollback note were fixed (`9ed9df5`).

## Known limits and things to check by hand
- **Touch was tested in an emulated phone browser only.** On a real iPhone and iPad check: the 400 ms hold time; whether Safari shows its long-press menu or the magnifier; and that the page stays still while dragging after a hold. iPhones do not vibrate.
- A long name in wide capitals may slightly overflow a drawn bay, and is small at whole-yard zoom.
- A bay with a car shows the rego, not the bay's name.
- Until old tabs reload, an old tab that changes a section letter drops that section's bay names (names are matched by code).
- There is no limit on how often a layout can be saved, and History does not say what changed in a save.
- A save from another device overwrites an open draft (existing, and likelier now that every role can edit).
- A layout save racing a car move can show "Something went wrong. Try again." (existing).
- Small things seen in the screenshots (no code changed): on a phone, with a bay picked, the Bay name box sits at the bottom of the controls sheet and the person has to scroll the sheet to see all of it; on a laptop the "Bay M2-1" label beside the Bay name box wraps onto two lines; the dark-mode map in the editor is light and the light-mode map is dark (the same inverted look as the rest of the map).

## Live steps when the time comes (each with Karlos's OK, by name; Supabase and Vercel connectors only, never a CLI or the SQL editor)
1. **Apply the migration** `20261216000000_bay_names.sql` through the Supabase connector. First compare the MD5 and byte count of the text the database will receive with the committed file: **8598 bytes, MD5 `7fdb55286b9693b8f0a8e63588b9b3fa`** (checked on 8 Dec 2026 with `git show HEAD:supabase/migrations/20261216000000_bay_names.sql | wc -c` and `| md5sum`, at `93cc5b0`; this matches the figures Karlos was given). Live stamps its own version for the migration, so note that version for the rollback.
2. **Production deploy of `main`** at the merge commit through the Vercel connector (git source `kavapyramids/Groomers-Bay`, ref `main`, the merge sha, target production). **The migration must be live before the deploy**: the new app saves bay names. No Edge Function changes. Then signed-out checks that `/`, `/office` and `/groomer` load.
3. **No testing on live.** Signed-in checks (the editor, bay names on the Map) are Karlos's, or run on the dev server.

**Rollback** (from the migration's header comment): roll the app deployment back first. Then in ONE transaction run the `save_yard_layout` definition from `20261203000100_admin_role.sql` again, `alter table public.slots drop constraint slots_name_unique`, `alter table public.slots drop column name`, and delete the migration's version from `supabase_migrations.schema_migrations` (on live that is the version live stamped in step 1, not `20261216000000`). Lost: every bay name, and sales can no longer save a layout.
