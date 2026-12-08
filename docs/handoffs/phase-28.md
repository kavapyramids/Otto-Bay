# Handoff: Phase 28 (map editor rework)

**Status: planned 8 Dec 2026; Karlos gave the go-ahead to build the same day. Nothing pushed or live.** Branch `phase-28`. Loop rules: `loop-advisor-fable.md`. The wider queue: `phase-28-plus.md`.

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

## Live steps (when the time comes, each with Karlos's OK by name)
1. Apply the one migration through the Supabase connector (MD5 and byte count first; note the live version for the rollback).
2. Production deploy of `main` through the Vercel connector.

No Edge Function changes are expected.
