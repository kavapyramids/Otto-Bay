# Handoff: Phase 28 (map editor rework)

**Status (9 Dec 2026): DONE. Merged as PR #51 (merge commit `8f6d6ea07fe6583c32f2554661fc6ebff6dece7c`, 8 Dec 2026) and live since 9 Dec 2026 (both migrations applied, production deployed).** See "Phase 28 done" at the bottom. Branch `phase-28`. Loop rules: `loop-advisor-fable.md`. The wider queue: `phase-28-plus.md`.

## Goal
Karlos, in his words (8 Dec 2026): no "More" button, "show everything all at once so people can see it"; "zoom out, zoom in, scroll across the map and adjust everything"; "make each section smaller or bigger"; "make things draggable and move around, make it more dynamic. Instead of having all of these buttons"; "click and drag or touch and drag, touch and hold".

**Done when:** in the yard editor a section is moved and resized by dragging, bays can be named, nothing is hidden behind "More", and tapping an empty bay on the Map offers to move an existing car there.

## Karlos's answers (8 Dec 2026)
- **Every role can edit the yard layout, sales included** ("all roles can edit the yard, because everyone should be able to edit the yard, especially the groomers, because they are the ones on the ground"). Today sales are refused in the app and in `save_yard_layout`, so this is an app and database change.
- **Moving and adding cars stayed with groomers (and the admin)** in round one ("usually the groomer will be the one physically moving the car"). **Round two changed this:** every role can add, move, remove and re-status cars (see "Round two").
- **The move arrows and the plus/minus steppers go completely** ("They are kind of in the way"). Dragging moves and resizes. The keyboard stays as the fallback for people who can't drag.
- **Bay names:** at most 10 characters, and no two bays in one yard share a name.
- **Photos belong to the car, not the yard,** so "Add photo" stays on cars that have left the yard. No change.
- **Not answered, advisor's defaults** (Karlos sees them on the test copy before any push): a dragged section snaps one bay at a time (the old arrow step); on a phone the controls show by themselves when a section is selected instead of starting folded.
- A tap on an empty bay in the editor stays as now (selects the section and marks the bay).

## What exists today (code survey, 8 Dec)
- The "More" fold in `SectionControls.tsx` holds only the Section letter. The editor renders `BayMap` with `fill`, which hides the zoom buttons.
- `useMapGestures.ts` is the only pointer code (pan, pinch, wheel). There is no drag library.
- Sections store x, y, rows and bays per row, so move and resize are front-end only, through the existing `save_yard_layout`. Section and yard names are already editable.
- A bay had no name column, so a new migration was needed (named after `20261215000000`; it became `20261216000000`).
- `setSection` in `src/domain/yards.ts` regenerates a section's bays, so a bay removed on its own comes back when the section is renamed, moved or resized. This is a bug to fix.
- `canEditYards` excludes sales, and `save_yard_layout` (current definition in `20261203000100_admin_role.sql`) lists groomer, manager, gm and admin.
- Adding or moving a car was `can(me,'editCars')` and `save_car`, groomers and admin only (round two opened it to every role).
- The Map's empty-bay pop-up is a new-car form only. The full car list is already in app state.

## Slices, in order
1. **Removed-bay bug** (sonnet). Done when a bay removed on its own stays removed through a rename, move, facing change or resize of its section (where the bay still exists after the resize). Tests first in `src/domain/`.
2. **Database and rules** (opus; database and security review). Done when a new migration adds a nullable bay name (1 to 10 characters after trimming, unique within a yard, same safe-character care as other names), `save_yard_layout` saves it and allows every staff role including sales, and `canEditYards` allows sales. Types, `rows.ts`, both stores and the seed stay in step. pgTAP tests first. Pure ASCII.
3. **Editor controls** (sonnet). Done when "More" is gone and the Section letter sits beside the name; the arrows and steppers are removed; the zoom buttons (minus, plus, Whole yard) show in the editor; on a phone the controls show when a section is selected; tapping a bay offers a Name box for it; and the changed-letter stranded-car refusal shows at once, not only at Save.
4. **Drag** (opus). Done when a section moves by dragging (mouse drag; touch and hold, then drag), snapping one bay and refused if it overlaps; drag handles on the selected section resize by whole rows and bays, with a car in the way refused at once; one finger still scrolls or pans when not holding a section; the keyboard fallback works (arrow keys move the selected section, a modifier resizes) with a screen-reader hint; and undo records one step per drag. No new dependency.
5. **Map** (sonnet). Done when a tap on an empty bay (groomers and admin, as now) offers "New car" or "Move a car here", with a searchable list of all cars by rego, using the existing `saveCar`.
6. **Docs and gate.** Checks on the dev server, code, database and security reviews, screenshots at 375px and laptop in light and dark, CHANGELOG, README, `CLAUDE.md`, session notes, and the done note below.

## Not in this phase
Dragging a car between bays; free-pixel section sizes; angled rows; everything in queue items 2 to 7 of `phase-28-plus.md`.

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
- The rules as first built (`bayNameProblem` in `src/domain/yards.ts`, same words as the database; round two widened and tightened them, see "Round two"): at most 10 characters; letters A to Z, numbers, spaces and hyphens only; at least one letter; no repeats in a yard ignoring capitals; not another bay's code. The refusals, word for word:
  - "A bay name can be at most 10 characters."
  - "Bay names can only have letters, numbers, spaces and hyphens."
  - "A bay name needs at least one letter."
  - "Another bay in this yard is already called <name>." (it quotes the bay with the lower code)
  - "Another bay in this yard has the code <code>. Pick another name."
- Who may do what: every role can edit the yard layout, sales included (`canEditYards`). Round one left adding and moving cars with groomers and the admin; round two opened that to every role, so the Map's groomers-only hint is gone.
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

## Round two (8 Dec 2026, after Karlos tested the test copy on port 3028)
Local only: everything here is after the push at `35d83b3` (`git log 35d83b3..57574d4`), waiting for Karlos's OK to push to PR #51.

**Karlos's decisions** (his words where I have them):
- **Every role adds and moves cars.** "A salesperson should be able to add or move a car, just like the groomers and the admins and the managers." Built as: every role can add, move, remove and set the status of a car (migration `20261217000000_everyone_moves_cars.sql`; in the app `can(me, 'editCars')` and `canSetCarStatus` are true for everyone). Jobs are unchanged (groomers and the admin take them), and so is deleting a car note (managers).
- **Macrons are allowed in bay names.** "Yes, please allow macrons."
- **No limit on how a layout can change, and a quiet history of it.** "There should be no limit to how a layout can be changed", and "a quiet history in the back ... everyone can see the history of the layout change, but that will be in its own section of history changes."
- **Dragging should feel roomy.** "I want it to be even when it's like full ... extra white space where you can drag to", and "when I tap on white space or tap on nothing, it should deselect it."
- **Phase 29** is the dev-server copy with a real database and working sign-in, ahead of the sign-in tidy.

**What was built** (commits from `7369e8c` to `57574d4`):
- **Every role works with cars** (`7369e8c`, `3bb0caa`, `3502d1c`): migration `20261217000000_everyone_moves_cars.sql` puts every active staff role into `save_car`, `remove_car` and `set_car_status` (same signatures and everything else as before). The Map has one car pop-up for every role; the groomers-only hint and the read-only branch are gone, and the hint now reads "Tap a bay to add, move or remove a car."
- **Macron bay names** (`6444e13`, in the same unapplied migration as bay names): the Maori macron vowels (upper and lower case) are allowed; text is normalised first, so a vowel typed with a combining macron becomes the single macron vowel; capitals fold the same way in the app and the database. The migration stays pure ASCII (the vowels are built with `chr()`).
- **Layout changes in History** (`6444e13` database, `fe9bd63` types, `49f0f16` app): each layout save that changed something keeps the yard before and after, taken from the database's own tables (never from what the app sent), in `yard_layout_changes`. Every role reads them through `yard_layout_history`, newest first; the admin shows as "Office" to everyone but an admin. On the History page a folded "Layout changes" section (for every role) loads only when first opened, 20 at a time with "Show more", and says in plain lines what changed ("Moved Middle rows.", "Named bay M2-1 Wash."). The lines come from `layoutChangeLines` in `src/domain/layoutHistory.ts`. The demo store keeps the same snapshots.
- **Roomier dragging** (`0f8a9c2`, `b486878`, `df238ed`, `0fdc97d`; `useSectionDrag.ts`, `useMapGestures.ts`, `lib/mapZoom.ts`): in the editor, dragging empty space pans the map at any zoom; the view can roam one yard-width past each edge; carrying a section to an edge makes the view follow (edge auto-pan, only towards an edge the pointer moved to, and its speed does not depend on the frame rate); the view stays put after a drop ("Whole yard" re-fits); a tap on empty space, or Escape, puts the section down (deselects); section name labels can be grabbed. A pointer-capture fix also makes one-finger panning on the zoomed normal Map follow the whole drag. At full view the Map still does not pan and one finger scrolls the page.
- **The bay row** (`4227d6d`, `0405108`, `96eaaaf`, `d3df155`): a picked bay's name row comes first in the editor panel and stays on one line (the "Bay M2-1" label no longer wraps); it is first in the DOM too, so Tab and screen readers reach the Bay name box first.
- **Smaller fixes** (`50ec078`, `7fc20ae`): a second finger landing while a section is lifted puts the section back, and the first finger then does nothing until it lifts (before, the view could jump); the Loading line in Layout changes is announced properly and its lines are keyed by index (`ccaac0c`); a child's lost pointer capture no longer ends a pan.

**Bay name rules now** (database and app say the same words; the app's side is `bayNameProblem` and `cleanBayName` in `src/domain/yards.ts`):
- Text is normalised (NFKC) and trimmed; empty means no name. At most 10 characters; only A to Z, the macron vowels, numbers, spaces and hyphens; at least one letter; no two bays in a yard share a name in any case (the fold is locale-proof: `lower()` in the "C" collation).
- **New:** a name shaped like a bay code is refused ("That name looks like a bay code. Pick another name."). A code is one letter, up to two number-like characters (digits, or I, l, O read as 1 and 0), a hyphen, then one or two number-like characters. "Ml-2", "A-1" and "L-1" are refused; "Front-1", "Lot-1", "Bay 12" and "A1" pass. A bay may still be named its own code. **Behaviour change:** a code-shaped name that no bay currently has is now refused too (before, only another bay's real code was).
- **New:** a section or yard name with invisible, control or text-direction characters is refused ("Names can't have hidden characters.").
- A layout save over 262,144 bytes is refused ("That layout is not valid."); the largest save the other rules allow is about 163 kB by the migration's own comment (the review measured about 173 kB; either way well under the cap).
- Layout history keeps the latest 200 changes a yard (the plain "yard edited" History rows stay); there is an index on `(yard_id, log_id)` for it.

**Reviews of round two:** database, security and code review, all "safe / approve with fixes", nothing critical or high. Fixes made: the 200-a-yard history cap, the size cap, code-shaped names, hidden characters, the locale-proof case fold (`52ab66c`, `361cd6e`, `3c82b45`, `eed4940`); and the code-review fixes above (picked bay's row first in the DOM, the second-finger rule, the Loading announcement, new tests).

## Decisions made by the advisor (for the PR's Decisions section)
1. **The editor draws sections exactly as stored, and settles the layout.** The Map's drawing closes up empty gaps wider than about one bay, so a dragged section could have been drawn somewhere other than where it was dropped. The editor now draws what is stored, and settles the layout when it opens and again on Save (`settle` in `src/domain/yardEdit.ts`). Big gaps close up on Save and the editor says so. Free gaps on the Map (no squeezing, plus a one-off migration to move what is stored) was costed at half a day to a day and is left for Karlos to decide.
2. **A save from an old tab that sends no names keeps the stored names.**
3. **A bay name needs at least one letter,** so a bay named "3" cannot be confused with bay 3 (the map shows the name in place of the number).
4. **Number-only names are refused.** Accented names were refused in round one; Karlos then said yes to macrons (round two).
5. **A car on a job in progress can be moved from the picker,** the same as the existing Bay box allows. (Round two: every role may now also remove such a car; still open for Karlos, see "Open for Karlos".)
6. **Dragging snaps one bay at a time; on a phone the controls open when a section is selected.** (Karlos had not answered these; they are the advisor's defaults.)

## Checks
Heavy checks run on the dev server, never the PC.
- **Round two, on `57574d4` (the branch tip):** typecheck pass; lint 0 errors, 6 known warnings (2 in `src/state.tsx`, 4 in a Phase 25 mock-up script under `docs/`); unit 1464 passed; build pass; end-to-end 247 passed, 11 skipped, 0 failed. pgTAP on the dev server's local database, run at `eed4940` (no SQL changed after it): 15 files, 2472 tests, all pass.
- **Round one, on `93cc5b0` (history):** unit 1393; end-to-end 238 passed, 10 skipped; pgTAP 13 files, 2151 tests at `9ed9df5`. CI on PR #51 at `35d83b3`: `check` and `database` green.
- Screenshots: no sideways scrolling in the round-one shots (checked at the time); the round-two shots were looked at one by one.

## Reviews
- **Round one.** Code review: no critical or high findings; two medium fixed (a resize handle hidden behind the corner buttons, and focus lost in the car picker) and low items fixed (`93cc5b0`). Security review: safe to merge. Database review: safe to apply; test gaps and the rollback note fixed (`9ed9df5`).
- **Round two.** Database, security and code review: all "safe / approve with fixes", nothing critical or high; the fixes are listed under "Round two".

## Known limits and things to check by hand
- **Touch was tested in an emulated phone browser only.** On a real iPhone and iPad check: the 400 ms hold time; whether Safari shows its long-press menu or the magnifier; that the page stays still while dragging after a hold; the edge auto-pan; and one-finger panning on the zoomed Map. iPhones do not vibrate.
- A pinch does not start once a section is lifted.
- "Kai" and "Kāi" can both exist in one yard (the case fold does not treat a macron as the same letter as the plain one).
- "Office" layout changes show their time to everyone (the same as car notes).
- Removing a car is a hard delete (its jobs and notes stay).
- A deleted section can only be rebuilt by hand from the layout history.
- A long name in wide capitals may slightly overflow a drawn bay, and is small at whole-yard zoom. A bay with a car shows the rego, not the bay's name.
- Until old tabs reload, an old tab that changes a section letter drops that section's bay names (names are matched by code).
- A save from another device overwrites an open draft (existing, and likelier now that every role can edit and cars too).
- A layout save racing a car move can show "Something went wrong. Try again." (existing).
- On the dark theme the map in the editor is light and on the light theme it is dark (the same inverted look as the rest of the Map).
- Gone since round one: the "no limit on how often a layout can be saved" and "History does not say what changed" limits (Karlos wants no limit; the history is built), and the phone Bay name box that needed scrolling to and the wrapping "Bay M2-1" label.

## Open for Karlos (answered 9 Dec 2026, see "Phase 28 done")
- Should every role be able to **remove a car that is on a job in progress**? Today they can (the app asks to confirm).
- Should every role be able to **mark a car Ready**? Today they can.
- **Free gaps between sections on the Map:** the Map's drawing closes up empty gaps wider than about one bay, and the editor settles the layout the same way on Save. Letting gaps stay (no squeezing, plus a one-off migration to move what is stored) is costed at half a day to a day and is still his call.

## Live steps (all done 9 Dec 2026, see "Phase 28 done"; each with Karlos's OK, by name; Supabase and Vercel connectors only, never a CLI or the SQL editor)
Nothing here has happened. Merge first (when CI is clean and green; the red `Vercel` check is expected), and both migrations go before the app: the old `save_yard_layout` ignores bay names and the History call would fail.
1. **Apply `20261216000000_bay_names.sql`** through the Supabase connector. First compare the byte count and MD5 of the text the database will receive with the committed file: **19,149 bytes, MD5 `02da5320699e57bd552ea4af564e8ffa`** (recomputed from `git show HEAD:<path>` at `57574d4` on 8 Dec 2026). Live stamps its own version for the migration; note it for the rollback.
2. **Apply `20261217000000_everyone_moves_cars.sql`** the same way: **6,074 bytes, MD5 `98924ec468788ef0e017642916e1bc83`**. Note the live version.
3. **Production deploy of `main`** at the merge commit through the Vercel connector (git source `kavapyramids/Groomers-Bay`, ref `main`, the merge sha, target production). No Edge Function changes.
4. **Signed-out checks** that `/`, `/office` and `/groomer` load.
5. **No testing on live.** Signed-in checks (the editor, bay names on the Map, Layout changes in History, a sales login moving a car) are Karlos's, or run on the dev server.

**Rollback** (from the migrations' header comments; the order matters, newest first):
1. Roll the app deployment back first.
2. In ONE transaction, undo `20261217000000`: drop the 8-argument `save_car`, put back the earlier `save_car` (lines 16 to 65 of `20261208000100_car_body_type.sql`, with its revoke and grant) and the earlier `remove_car` and `set_car_status` (lines 479 to 506 of `20261203000100_admin_role.sql`, both `create or replace`), and delete that migration's version from `supabase_migrations.schema_migrations` (on live the version live stamped in step 2, not `20261217000000`). Lost: sales and managers can no longer add or move cars, and only groomers and the admin set any status.
3. In ONE transaction, undo `20261216000000`: drop `public.yard_layout_history(bigint, integer)` and the table `public.yard_layout_changes`, run the `save_yard_layout` definition from `20261203000100_admin_role.sql` again, drop `private.yard_snapshot(text)`, drop the constraints `slots_name_not_code_like` and `slots_name_unique` and the column `slots.name`, and delete that migration's version (the one live stamped in step 1). Lost: every bay name, the layout history, and sales can no longer save a layout.

## Screenshots
All in `docs/handoffs/screens/phase-28/`, JPEG, demo mode on the dev server's test copy on port 3028, 375x812 (phone) and 1280x800 (laptop), light and dark. Names are `<shot>-<phone|laptop>-<light|dark>.jpg`.
- Round one (24 files, as Eyad, a groomer; all still true):
  - `editor-idle-...`: the editor with nothing picked.
  - `editor-section-selected-...`: Middle rows picked, with its handles and panel.
  - `map-named-bay-...`: the Map after saving, with "Wash" drawn in bay M2-1.
  - `map-new-car-...`: an empty bay's pop-up on "New car".
  - `map-move-car-...`: the same pop-up on "Move a car here", with the list.
- Retaken for round two: `editor-bay-picked-...` (a bay picked and named "Wash"; the Bay name row now first and on one line, no wrapping label, no scrolling on a phone to find it).
- New in round two (as Rosie, a sales login):
  - `map-car-popup-sales-...`: a car's pop-up on the Map with the status buttons, Save and Remove car that a sales login now has.
  - `editor-panned-past-edge-...`: the editor with Middle rows picked and the view panned past the yard's edge (empty dotted space).
  - `history-layout-changes-...`: History with "Layout changes" open and two entries.
- None removed: none of the round-one shots showed a sales login.

## Phase 28 done (9 Dec 2026)
Merged on 8 Dec 2026 and live on 9 Dec 2026 (NZ time). Each live step had Karlos's OK by name, and each went through the Supabase and Vercel connectors only (never a CLI or the SQL editor).

- **PR #51** merged into `main` on 8 Dec 2026 as the merge commit `8f6d6ea07fe6583c32f2554661fc6ebff6dece7c` (a merge commit, like PRs #48 to #50). CI `check` and `database` were green on the PR head `c499bd9`; the red `Vercel` check is the free-plan block, not a failure.
- **Migration `20261216000000_bay_names.sql`** applied once. Live stamped it as version `20261208103148`. The file was checked first: 19,149 bytes, MD5 `02da5320699e57bd552ea4af564e8ffa`. The three function bodies stored on live matched the file. Row counts did not change (2 yards, 5 sections, 55 bays, 0 cars, 17 history rows).
- **Migration `20261217000000_everyone_moves_cars.sql`** applied once. Live stamped it as version `20261208134135`. The file: 6,074 bytes, MD5 `98924ec468788ef0e017642916e1bc83`; the statement text live stored has the same MD5. Row counts did not change (0 cars, 0 jobs, 17 history rows, 9 staff). Live now has 40 migrations.
- **Production deployment** `dpl_3zcNP89oxe7n5JP6WzqEMVvbhf1k` of `main` at `8f6d6ea`, created as `kavapyramids`, ready in about 10 seconds. All four production addresses point at it. Signed-out checks of `/`, `/office`, `/groomer`, `/reset-pin` and an unknown path returned 200 with the new build, on both `ottobay.vercel.app` and `groomers-bay.vercel.app`. No runtime errors in the first hour. Nobody signed in on the new build as part of these checks (no testing on live). No Edge Function changed (live is still `pin-sign-in` v11, `manage-staff` v18, `forgot-pin` v17, `send-alerts` v21).
- **Rollback.** Promote `dpl_BS4pNewvy9qDZGtvDZXQHWEd7Lx5` (the Phase 26 deployment) first. Then undo the cars migration, then the bay names one, as in the rollback steps above. On live the version rows to delete are `20261208134135` (cars) and `20261208103148` (bay names), not the file-name numbers.
- **Lessons.**
  - The Vercel project is now named `ottobay` (its id is unchanged). Asking for `groomers-bay` by name returns not found; the old address still works.
  - Live's security advisor shows two expected notices, for the new history table and function.
  - `save_yard_layout` has had EXECUTE for `service_role` since its first migration in November. It is queued for the sign-in tidy (`phase-28-plus.md`, item 2).
  - An automated check on the push flagged that the 200-per-yard history cap lets a burst of 200 trivial saves push an older change's detail off the Layout changes list (who and when always stays). Karlos was told and it stands. Merging quick repeat saves into one entry is queued as optional, only on his word.
- **Karlos's decisions on 9 Dec 2026.**
  - Every role keeps all car permissions: add, move, remove, and set any status, including removing a car on a job in progress and marking a car Ready. This closes both open car questions above.
  - Free gaps between sections on the Map: still not built, and not asked for again. It stays costed at half a day to a day, only on his word.
- **Karlos's own jobs.** Ask people who have the app open to reload once. Try naming a bay, and the Layout changes section in History, signed in on live.
- **Next:** Phase 29, planned in `phase-29.md`.
