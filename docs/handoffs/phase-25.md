# Handoff: Phase 25 (yard map redesign)

**Status: PLAN ONLY (written 3 Dec 2026 on branch `phase-25-yard-map`, cut from `origin/main` at `e39822c`). Nothing below has been built. Every edit, deploy and live step waits for Karlos's go-ahead, by name.** Loop rules: `loop-advisor-fable.md`. Numbering: 19 is kept for the native apps (last), 20 to 23 are done, 24 is onboarding (planned at the same time on its own branch), so this is 25.

## Karlos's answers (3 Dec 2026)
- **Mock-ups first, both looks (question 2): yes.** He wants to see A and B as static screenshots before choosing. Done: slice 0 below.
- **Plain wheel scrolls the page, Ctrl or Cmd plus wheel zooms (question 5): yes.**
- **Bays keep automatic codes for now (question 6): yes.** Manager-only renaming is listed under "Not in this phase".
- **The editor stays its own page (question 7): yes.**
- **He will check the gestures on his own iPhone after the build** (point 4, "To check on a real iPhone").
- His words on the look: the map should be "more design eye-catching", bays and rows closer together, "not a quick, but more intricate designs". He likes the dark asphalt idea and wants to see it before it goes in the brand guide.
- Still open: question 1 (which look, after the mock-ups), 3 (one pop-up for every bay) and 4 (zoom buttons always shown).

## Slice 0 result: mock-ups (3 Dec 2026)
Static HTML in `docs/handoffs/screens/phase-25/mockups/src/` (fonts and logos from `public/`), rendered at 390 by 844 at 2x into `docs/handoffs/screens/phase-25/mockups/`: `look-a-1-map.png`, `look-a-1-map-dark.png`, `look-a-2-popup.png`, `look-a-3-editor.png`, the same four for `look-b-`, and `compare-today-a-b.png`. The sample yard is Moorhouse with the new spacing (bays 28 apart, aisles 70, sections 32).

**Look A would add these to the brand guide and `index.css`** (map-only, same in light and dark; `asphalt` itself already exists):

| Token | Value | Job | On asphalt #0E1B24 / #1E2E37 |
|---|---|---|---|
| `map-line` | #6F838C | Painted bay lines | 4.41:1 / 3.53:1 |
| `map-label` | #9DB0B8 | Bay numbers, row tags, painted arrows | 7.77:1 / 6.22:1 |
| `map-select` | #3CC8C4 | Selected ring, picked section, the your-job pin | 8.54:1 / 6.83:1 |

Section names are white (17.49:1 / 13.99:1). The brand table's `surface-alt` row changes from "yard map ground" to "page background", and `asphalt` gains "yard map ground (Look A)". Pure decoration, drawn in the SVG and not tokens: kerb line #2F4450, tarmac grain, patches, oil stains and cracks (black and white at low opacity), and the paint-wear filter. Light and dark differ only in the slab: #0E1B24 on the pale page in light, #1E2E37 (a step above the #0B141A page) in dark, with the `line` border; the lot is dark in both, and the lines and labels keep their values.

Contrast measured: Look A selected ring, labels and white names pass on both slabs; the painted line is 3.53:1 on the dark slab, so the wear must stay light. Taken bays rely on their 1.5-unit edge (white on dark paints, ink on light ones: 17.49:1), because the paint alone is 2.19:1 (Blue), 2.92:1 (Red) and 1.21:1 (Black on the dark slab). Look B with the plan's `line` border on its tiles is 1.34:1 against the plate, which fails the 3:1 rule, so the mock-up of B uses `field` for free-bay borders (3.99:1 light, 4.69:1 dark on the ground tile, 4.33:1 on the plate); if B is chosen the plan's text changes to `field`.

**What the mock-ups showed to be awkward**
1. On a 390px phone the yard hugs to about 358 by 182px, so the map is short and bays are about 26 by 45 px: fine against the 24px minimum target, under the 44px guideline. Zoom is the answer for fingers, so the toolbar buttons matter.
2. The pop-up covers the whole map on a phone (it is about 550px tall at the top), so the tapped bay is hidden while the form is open. Option: a small bay chip in the pop-up's heading ("Row 1, bay 3" is already there) is enough, or a mini map in the heading if he wants it.
3. Editor on a phone: the sticky Save bar (60px) sits above the tab bar (64px), so 124px of 844 is chrome. Consider hiding the tab bar on the editor page. The section card shows Name, Bays face, Rows, Bays in each row and Move in one screen; "More" (Letter) falls below the fold.
4. Three section chips plus Add section do not fit one row at 390px with these names, so Add section is an icon-only chip in the mock-up (needs an accessible name) or the row scrolls sideways.
5. Look A's section names are 8.6 units (about 9px): readable but small, and "Left fence" only just fits its 44-unit block; the plan's letter-only rule would apply at any longer name.
6. The Move right arrow is disabled in the mock-up (it would overlap Right rows), which shows the overlap rule working; the editor preview shrinks when a section grows, so bays get smaller as a yard gets wider.

## Round two: decisions and mock-ups (3 Dec 2026)
Karlos's feedback on round one, now the plan. Mock-ups in `docs/handoffs/screens/phase-25/mockups/round-2/` (sources and `gen.mjs` in `round-2/src/`): `r2-1-map-light.png`, `r2-1-map-dark.png`, `r2-2-popup-add-light.png`, `r2-2-popup-add-dark.png`, `r2-2-popup-car-light.png`, `r2-3-editor-phone-idle.png`, `r2-3-editor-phone-selected.png`, `r2-3-editor-phone-expanded.png`, `r2-3-editor-phone-selected-dark.png`, `r2-3-editor-laptop.png`, `r2-compare.png` (today, light, dark).

**Decisions**
1. **Look A stays for light mode** (dark asphalt lot on the pale page).
2. **Dark mode gets a light lot** (pale concrete, dark painted lines) on the dark page, in the same drawing language as Look A. **Look B is dropped.** So the lot is the opposite of the page in both themes; question 1 is answered.
3. **Cars and regos read the same on both lots.** Strong shapes, an ink edge plus a soft shadow on every paint on the light lot (white edge on dark paints and ink on light ones on the dark lot), free bays calm (thin line and number only), no rego chip per tile. The rego keeps its paint-based text colour with a paint-colour halo.
4. **The add-car pop-up stays**, shown over both lots, with the bay code in the title ("Add a car, bay M1-3"). A taken bay opens the same pop-up ("GBB616, bay R2-2") with status, a Move select plus Move car, the note, and History, Edit details and Remove car links. Question 3 is answered yes.
5. **The editor is a full-screen focus mode**, a page of just editing (still its own route, `/yards/edit`, so question 7 stays yes). Slice 5 below is rewritten to match.
6. **Main map phone readability:** zoom buttons and "Whole yard" kept, in one bordered group under the map, with "Edit layout" as a plain link; the top row is only Map / List and the count; section names are 12 units (about 12.6px at phone scale, so at least 11px), the rego is 9 units mono.

**Proposed brand-guide and `index.css` additions (not applied; slice 2 applies them).** Map-only tokens, chosen by the lot, not the page theme (`lotFor(theme)`: light page gets the dark lot, dark page gets the light lot):

| Token | Dark lot (light mode) | Light lot (dark mode) | Job |
|---|---|---|---|
| `lot-slab` | #0E1B24 (asphalt) | #DCE3E6 | Lot ground |
| `lot-line` | #6F838C | #4E606A | Painted bay lines, arrows, row tags' rules |
| `lot-label` | #9DB0B8 | #2F4049 | Bay numbers, row tags |
| `lot-name` | #FFFFFF | #0E1B24 | Section names |
| `lot-select` | #3CC8C4 | #0A7C86 | Selected ring, picked section, your-job pin |
| `lot-halo` | #0E1B24 | #FFFFFF | Halo behind the selected ring and rego text |
| `lot-kerb` | #2F4450 | #B3C0C6 | Edge of the lot (decoration) |
| car edge | white on dark paints, ink on light ones | ink #0E1B24 on every paint, plus a soft shadow | Taken bays |

Brand table: `surface-alt` row goes from "yard map ground" to "page background"; `asphalt` gains "yard map ground (light mode)"; a new row for the pale concrete "yard map ground (dark mode)". Decoration only, in the SVG and not tokens: tarmac or concrete grain, patches, saw-cut joints (stroke opacity .4 on the concrete), oil stains, cracks, the paint-wear filter (never on bay numbers; wheel-stop marks are inside it). Status discs follow the page theme, not the lot.

**Contrast, light lot (concrete #DCE3E6), by WCAG relative luminance** (dark lot unchanged from round one: 4.41, 7.77, 8.54, white names 17.49):

| Pair | Ratio | Rule | Result |
|---|---|---|---|
| Painted line #4E606A on concrete | 5.05 | non-text 3:1 | pass |
| Bay numbers and row tags #2F4049 | 8.29 | text 4.5:1 | pass |
| Section names #0E1B24 | 13.47 | text 4.5:1 | pass |
| Selected ring #0A7C86, with a white halo | 3.81 | non-text 3:1 | pass |
| Car ink edge #0E1B24 | 13.47 | non-text 3:1 | pass |
| Rego, ink on White paint / on Silver | 17.49 / 11.03 | text 4.5:1 | pass |
| Kerb #B3C0C6 (decoration, no rule) | 1.43 | none | n/a |

Sampled from the rendered concrete (grain and stains included), median ratios: line 4.8, label 7.9, ring 3.6, ink 12.9. The darkest 1% of pixels (oil stains and patches) is locally darker, so a line or number crossing a stain drops to about 1.5 to 2.7; stains are kept sparse and away from numbers by keeping numbers outside the wear filter. Revisit at build time if a stain lands on a number.

**Editor control counts** (visible, tappable, on a 390px phone): round one 30 (yard tabs, Yard name, each section's chips and eight fields with steppers, Add a bay, Remove section, Save, Undo, Start again, tab bar and page tabs). Round two: idle 4 (Close, Undo, Save, Add section), a section picked and the sheet collapsed 5 (plus the sheet's expand handle), expanded 17 (name, rows and bays steppers, bays face, four move arrows, Remove section, Close sheet and the top bar). Laptop 1280 by 800: 16 in one narrow right panel.

**Conflicts and what was chosen**
- Cars readable on a pale lot vs "no busy chip": solved with the ink edge and a shadow, not a plate. The cost is a heavier edge on light paints than on the dark lot.
- The selected ring on concrete is 3.81:1 (teal #0A7C86), above 3:1 but thinner than on asphalt; a white halo backs it.
- Focus mode drops the tab bar and yard tabs, so switching yard needs Close, then switch, then Edit layout again. Accepted for now; a yard name chip in the top bar is the fix if he wants one.
- On a portrait phone the yard is width-bound (bays about 26 by 46 px), so the editor canvas has empty lot below the yard. Kept as a full-bleed lot rather than stretching bays.
- The pop-up covers the whole map on a phone, so the lot shows only at the edges and through the blur.
- Arrows stay for moving sections (dragging is still out of scope).

## Round two: Karlos's answers (3 Dec 2026)
- **The round-two look is approved for the build:** a dark lot in light mode, a light concrete lot in dark mode. Look B stays dropped.
- **The pop-up and the focus-mode editor are approved**, on phone and laptop.
- **Add-a-car form:** the body type option reads "Auto", with no bracketed "(guess)" text after it (the icon still follows the guess behind the scenes).
- **Editor top bar gets a yard-name chip** so people can switch yard without leaving the editor (the advisor's addition; Karlos did not object). This replaces the "Accepted for now" note under "Conflicts" above.
- **Separate, later work:** the calendar, and manager-only bay renaming.

## Goal
Answer Karlos's four points about the Map tab:
1. The map looks basic. Make it eye-catching, with the bays and rows closer together.
2. Adding a car: tap a bay and a pop-up opens at the front, the page behind dimmed and a little blurred, with the add-car form in it. No zoom-then-prompt.
3. Editing a layout is confusing. Make it much simpler.
4. On a phone, a finger that lands on the map while scrolling gets stuck. The page must keep scrolling; the map pans only when it is zoomed in.

**Done when:** on a 375px phone and an iPad, in light and dark, the map hugs the yard with bays close together and clear states; tapping any bay opens one pop-up (add, view, edit or move); one finger on an un-zoomed map scrolls the page; the editor is a section picker with steppers, a live preview and one Save; CI is green. **No migration is needed** (see "Database").

## How we work
- Branch `phase-25-yard-map`, one PR, the loop rules. Every worker loads and follows the ponytail skill.
- Slice 0 (mock-ups) goes to Karlos before any look is built. Slices 3 and 4 don't depend on the look and can start while he decides.
- Reviewers: `code-reviewer` on every slice, `a11y-architect` on slices 2, 4 and 5.

Before screenshots (375 by 812 phone unless named): `docs/handoffs/screens/phase-25/before/`
- `map-phone-light.png`, `map-phone-dark.png` (and `-full` versions with the key and Ready list)
- `add-car-phone.png` (an empty bay tapped), `car-detail-phone.png` (a taken bay tapped)
- `editor-phone.png`, `editor-phone-full.png`
- `map-ipad-portrait.png` (820 by 1180)

---

## 1. The look, and bays closer together

**Today** (`BayMap.tsx`, `domain/yards.ts`, `lib/paint.ts`, `CarStatus.tsx`)
- Bays are 44 by 26 map units, drawn where the stored slot says. The stored grid comes from the v0.1.0 demo: nose-in bays 40 apart (a 14-unit gap, more than half a bay), rows 150 apart (a 106-unit aisle, 2.4 bay lengths), side-on bays 62 apart (a 36-unit gap), side-on columns 80 apart. Sections sit wherever "From the left / From the top" put them.
- Ground is `surface-alt` with a `line` border. Empty bays are dashed `field` outlines with the full code ("M1-3") inside. Taken bays are filled with the paint colour, with the rego, the car icon (only once zoomed enough) and a status disc on the corner. The picked bay gets a 3-unit `brand` stroke.
- The box fills the tab (`h-[calc(100dvh-21rem)]`) and keeps 56 units of empty space at the top for the zoom buttons (`CONTROLS_ROOM`). On a phone the yard is wider than tall, so it fits by width and about three quarters of the box is empty (see `map-phone-light.png`): bays are about 20 by 34 px.
- No section names on the map, no row labels, nothing marks the signed-in groomer's own job.

**Proposal: change the drawing only, not the stored layouts.** A new pure function turns stored slots into drawn rectangles; nothing saved changes, so no migration and old and new saves look the same.
- `src/lib/mapDraw.ts`, `drawLayout(slots, sections)`, tests first in `mapDraw.test.ts`:
  1. **Inside a section**, each bay is placed from its row and bay number (read from its code; export the existing `place()` from `domain/yards.ts`), not from its stored x and y. Bay size stays 44 by 26 (the icon and rego layout depend on it).
     | | Today | Proposed |
     |---|---|---|
     | Nose-in bays, apart | 40 (gap 14) | **28** (gap 2: a painted line) |
     | Nose-in rows, apart | 150 (aisle 106) | **70** (aisle 26, 0.6 of a bay length) |
     | Side-on bays, apart | 62 (gap 36) | **28** (gap 2) |
     | Side-on columns, apart | 80 (gap 36) | **70** (aisle 26) |
     A removed bay still leaves its hole, as today.
  2. **Each section block** is anchored at its stored top-left corner. Every new block is smaller than or equal to its old one in both directions, so no new overlap can appear.
  3. **Sections pull together:** on each axis, any empty band that no block covers and that is wider than `SECTION_GAP` (32 units, room for a section label) shrinks to 32. This is a one-way shift per axis, so order and alignment are kept and blocks can never overlap.
  4. A slot with no section (none exist today) keeps its stored place as its own block.
  - Tests: pitches; a removed bay keeps its hole; blocks never overlap for any of the sample yards and for random layouts; order on each axis is kept; a 1,000-bay yard (the database's limit) runs in well under 5 ms.
- **The sample yard on a phone:** drawn width goes from about 440 to 352 units and height from about 300 to 180, so at 375px bays grow from about 20 by 34 to 25 by 43 px.
- **The box hugs the yard:** at Fit the box takes the yard's own shape, up to the space available, instead of always filling the tab. The dead band above and below goes; the key and Ready list move up. The zoom buttons leave the map (see 4), so `CONTROLS_ROOM` goes too.
- **Labels:** each section's name in Outfit 600 in the band above its block (the letter alone when the name is wider than the block; the full name stays in the bay's screen-reader name); each row's tag ("M1") in mono at its start; empty bays show just the bay number ("3"); taken bays keep rego, icon and status disc.
- **States** (always shape and word as well as colour):
  - Free: a thin painted outline, the bay number.
  - Taken: paint colour fill with a 1.5-unit edge in the rego's own text colour (so a black or grey car still stands out from the ground), rego, icon when zoomed, status disc.
  - Selected: a 3-unit teal ring with a 1-unit halo outside it.
  - Your car (a groomer's job in progress): a teal pin on the opposite corner to the status disc, and ", your job" added to the bay's name.
- **The look is decided (round two, see above): one drawing language, two lots.** Light mode: a dark asphalt lot (Look A). Dark mode: a pale concrete lot with dark painted lines, same craft. Look B is dropped. The map-only colours are the `lot-*` tokens in "Round two" (chosen by `lotFor(theme)`), added to `index.css` and the brand guide in slice 2. Section names are at least 12 units (about 11 to 12.6 px on a phone), regos 9 units mono, bay numbers drawn outside the wear filter.
- **Alternative to drawing-only:** change the spacing constants in `domain/yards.ts` so new saves are tight. Rejected: every stored layout (and `seed.ts` and the sample-data SQL) would keep the old spacing until re-saved, so it needs a data migration and gives a mixed look meanwhile.

## 2. Adding a car: a pop-up

**Today** (`YardMap.tsx`, `BayMap.tsx`)
- A tap on a bay puts `?slot=` or `?car=` in the URL. `BayMap` then zooms to at least 2x and moves the bay to 30% from the top (`PICK_ZOOM`, `PICK_AT`), and a bottom sheet (`role="region"`, "Car details") covers the lower half of the map with the add or edit form (`CarPanel`) and the car's notes (see `add-car-phone.png`). On a phone the sheet shows about two fields; the rest scrolls inside half a map.
- In List view the same panel appears below the list instead.
- Escape closes the sheet (a key handler on the section), the X closes it, focus goes back to the bay.

**Proposal**
- **One pop-up for every bay, on Map and List alike:** an empty bay opens "Add a car, row 1, bay 3"; a taken bay opens the car (details, status buttons, edit or move form, notes, History link). Sales see the read-only car as today; an empty bay does nothing for them, as today.
- **Reuse the existing native `<dialog>` (`Drawer.tsx`)**, which already gives focus moving in and staying in, Escape, the inert page behind and tap-outside-to-close. Add a `look?: 'side' | 'popup'` prop and a `dialog.popup` style in `index.css`:
  - Laptop and iPad: centred, `min(32rem, 100vw - 2rem)` wide, `max-height: calc(100dvh - 2rem)`, scrolls inside.
  - Phone (under 640px): full width less 0.75rem each side, **anchored near the top** (`margin-top: max(0.75rem, env(safe-area-inset-top))`), so the keyboard, which comes up from the bottom, never covers the Rego and Make fields; the browser scrolls a focused lower field into view inside the dialog.
  - `::backdrop`: `rgb(0 0 0 / 0.45)` with `backdrop-filter: blur(3px)` (plain dim where blur isn't supported).
  - Opening: fade plus an 8px rise, 150 ms; none with reduced motion (same pattern as `.drawer`).
  - Named by its heading (`aria-labelledby`). For a new car focus goes to Rego (the keyboard opens, which is the point); for an existing car focus goes to the heading, so no keyboard pops up.
- **The zoom-on-tap goes.** A tap selects the bay (teal ring), the pop-up opens, the map doesn't move. Closing clears the pick and puts focus back on the bay.
- **`/yards?car=REGO` deep links** (search, rego links everywhere): pick the car's yard, bring the bay into view at the current zoom only if it is off screen (`showsRect`, no zoom), then open the pop-up. `?slot=` the same for an empty bay. The URL stays the source of truth (`replace`, as today), so a reload reopens the pop-up.
- If the car is removed or moved by someone else while open, the pop-up closes (today the form is re-keyed; keep that, and close when the car leaves the bay).
- `window.confirm` for removing a car on a job still works inside a modal dialog.
- **Alternative:** keep a sheet docked to the bottom of the map but taller. Rejected: it is what he finds poor, and the keyboard covers it on phones.

## 3. Editing a layout

**Today, step by step** (`/yards/edit`, `YardEditor.tsx`, see `editor-phone-full.png`)
1. "Edit yard layouts" link on the Map, then a separate page with yard tabs and a Yard name box.
2. Every section is an open box of eight fields: Name, Letter, Cars face (To the gate / Left (side-on) / Right (side-on)), Rows, Bays a row, From the left, From the top (numbers in map units, steps of 10), plus Add a bay and Remove section.
3. "Add a section" adds "New section" at the bottom.
4. The preview is beside the form on a laptop but **below all the sections on a phone**: a long scroll between changing a number and seeing it.
5. To remove one bay you tap it in the preview, then "Remove this bay" under the preview.
6. Save layout and Undo changes (back to the saved layout, all at once) are between the form and the preview; problems show there in red.

**What is confusing**
- Positions are typed as abstract numbers ("From the left 110"), with no sense of what a unit is.
- "Left (side-on)" and "Right (side-on)" draw exactly the same bays (`bayAt` only checks for "gate"), so the choice means nothing on the map.
- The Letter is a code detail most people don't need; changing it renames every bay.
- Everything is open at once: three sections is 24 fields before the preview on a phone.
- "Add a bay" adds at the end of the last row only; "Undo changes" throws away everything.
- Nothing warns when leaving with unsaved changes.

**Round two supersedes this proposal's layout: the editor is a full-screen focus mode** (mock-ups `r2-3-*`). The steppers, move arrows, put-back, overlap rule and refused-removal rules below stay; the page chrome changes as follows.
- **Phone:** no tab bar and no page tabs. Slim top bar: Close, title ("Edit layout" with the yard name under it), Undo, Save. Under it the live preview is the whole page (the real drawing from `drawLayout`, full-bleed on the lot, with a faint dot grid at bay pitch). Sections are drawn with dashed outlines and a name chip on the top edge; tapping a section or any of its bays selects it (teal outline, light teal tint, filled chip). One floating "Add section" pill above the bottom sheet.
- **Bottom sheet:** collapsed by default (idle: a hint line; with a section selected: its name and a summary such as "2 rows, 5 bays each. Nose in.", plus an expand button). Expanded: Name, Rows and Bays-in-each-row steppers (44px), Bays face (Nose in / Side on), four Move arrows, Remove section. A bay tap shows "Bay M1-3: Remove bay"; "Put back removed bays" shows when a section has removed bays. The sheet is a real region with a labelled expand button; its state is not colour alone.
- **Laptop (1280 by 800):** the map large on the left, one narrow right panel (360px) with the same section controls, Save and Undo at the top of the page.
- **Yard tabs, Rename, Start again go from the page:** the yard is the one you came from (Edit layout on the Map tab carries it); Undo steps back one change, and Close asks "Leave without saving?" (`useBlocker`) when there are changes. Switching yards means Close, then switch on the Map tab.
- **Visible controls drop from 30 to 4 (idle) or 5 (collapsed sheet), 17 expanded.**

**Earlier proposal (still the detail for the steppers, arrows and rules): preview first, one section at a time, steppers, one Save.**
- **Top:** yard tabs, then the preview (the real drawing from `drawLayout`, so it matches the map), sticky on a laptop.
- **Under it:** the sections as a row of chips ("Left fence", "Middle rows", "+ Add section"). Tapping a chip, or any bay of that section in the preview, picks it and outlines it in teal.
- **The picked section's card**, short:
  - Name.
  - **Bays face:** two picture buttons, "Nose in (across)" and "Side on (down)". Side on saves as `left`; a section already `right` keeps it.
  - **Rows** and **Bays in each row**: minus and plus steppers (44px), number in between, limits as today (fence one row, 1 to 20 rows, 1 to 40 bays).
  - **Move:** four arrow buttons that move the section one bay (28 units). An arrow is disabled when the move wouldn't change the drawing (moving away from a neighbour that the map already pulls in) or would overlap another section.
  - "Letter" inside a closed "More" (`<details>`), with the fence rule explained there.
  - Remove section.
- **Tap a bay in the preview:** a small bar "Bay M1-3: Remove bay". When the section has removed bays: "Put back removed bays" (redraws the section from its rows and bays).
- **One sticky bar at the bottom:** Save layout, Undo (one step back, through a short list of earlier drafts kept in state) and Start again (back to the saved layout). The problem, if any, shows in that bar.
- **Leaving with unsaved changes** asks first ("Leave without saving?"), with React Router's `useBlocker` (the app already uses a data router).
- **Yard name** gets a small Rename button next to the yard tab instead of an always-open field.
- **Who may edit:** unchanged: groomers, branch managers, general managers and the admin; not sales (`canEditYards`).
- **Cars in bays that go:** unchanged rule, the editor and `save_yard_layout` both refuse ("Move GBA202 out of bay M1-2 first."). New: a stepper or Remove that would strand a car is refused on the spot with that message **plus an "Open GBA202" link** to the car's pop-up on the map, where it can be moved. No automatic moving of cars (two writes that aren't one transaction).
- **New domain rule, test first in `yards.test.ts`:** sections may not overlap in the drawn layout (`layoutProblem`: "Two sections overlap. Move one of them."). A saved layout that already overlaps will need moving before its next save.
- **Alternative:** an "Edit layout" mode on the Map tab itself, no separate page. Rejected for now: it mixes the live map with an unsaved draft and the one-Save model is clearer on its own page.

## 4. Scrolling over the map on a phone

**Today** (`BayMap.tsx`)
- The map box has `touch-action: none` at all times, and pointer handlers pan on one finger and pinch on two. So a finger that lands on the map while scrolling the page is taken by the map, even at Fit, where the map can't pan (`clampView` allows no slack at Fit). The page is stuck until the finger lifts and lands outside the map. The map box is most of the screen on a phone.
- A plain mouse wheel over the map zooms it and never scrolls the page (a Phase 12 lead decision).

**Proposal: the page owns one finger until the map is zoomed.**
- **At Fit (zoom 1):** `touch-action: pan-y` on the box. One finger scrolls the page as anywhere else. A tap still opens a bay. A two-finger pinch zooms the map: a small non-passive `touchmove` listener calls `preventDefault` only when two or more fingers are down, so the page itself never pinch-zooms, and the pointer handlers do the pinch as today.
- **Zoomed in (zoom above 1):** `touch-action: none`; one finger pans the map, two pinch. The page still scrolls from anywhere outside the map (the box is now only as tall as the yard).
- **Buttons always there**, in a toolbar row above the map next to the Map / List toggle (not over the bays): minus, plus, and a **"Whole yard"** button (today's Fit, `aria-label="Show the whole yard"`), which turns teal-outlined while zoomed so it is easy to find.
- **Desktop wheel:** a plain wheel scrolls the page, at any zoom. **Ctrl or Cmd plus wheel** zooms about the pointer; a trackpad pinch arrives as Ctrl plus wheel, so it works with no extra code. Dragging with the mouse pans only when zoomed.
- **Pure rules in `src/lib/mapZoom.ts`, tests first in `mapZoom.test.ts`:**
  - `isZoomed(view, fit)`, with a small tolerance.
  - `touchActionFor(zoomed)`: `'pan-y'` or `'none'`.
  - `wheelZooms({ ctrlKey, metaKey })`.
  - `dragPans(zoomed, pointerType)`: one-finger touch and mouse drags pan only when zoomed.
- `BayMap` reads those; the existing pinch, tap-slop and click-swallowing code stays.
- **To check on a real iPhone and the iPad** (Chromium's touch emulation can't prove it): `pan-y` plus the two-finger guard gives page scroll on one finger, map pinch on two, and no page zoom.
- **Alternative:** "use two fingers to move the map" at every zoom (the big map sites' cooperative mode). Rejected: Karlos asked for one-finger panning once zoomed in.

---

## Accessibility
- Bays stay real buttons (`role="button"` on each `<g>`), one tab stop with arrow keys and Home and End (`bayNav.ts`), Enter or Space opens the pop-up. Names stay as today ("GBA202, Red hatch, middle row 1, bay 2, Needs a groom"; "Empty, row 1, bay 3"), plus ", your job" where it applies. Section labels and row tags are `aria-hidden` (the bay names already say where).
- The pop-up is a modal `<dialog>` named by its heading; focus goes in and returns to the bay; Escape and the close button work; the page behind is inert.
- Contrast: bay lines and the selected ring at least 3:1 on the ground in both themes, bay numbers and labels at least 4.5:1, the rego's text colour on the paint as today. Slice 2 measures each pair and lists them in the PR.
- State is never colour alone: status disc icon, the word in the name, the "your job" pin shape.
- The List view stays one tap away for screen readers and anyone who prefers rows, with the same pop-up.
- Reduced motion: no pop-up animation, no smooth scroll (already `glide()`).

## Performance for a large yard
- The database allows 1,000 bays a yard. Today every pan or pinch move re-renders every bay (a new `viewBox` via state).
- Slice 2: the bays layer is one memoised element that depends on the drawn layout, cars, tasks, picked bay, not the view, so a pan only changes the `<svg>`'s `viewBox`. Pointer moves are batched to one update per animation frame.
- `drawLayout` runs once per layout change (memoised), and its test includes the 1,000-bay timing.
- Check: a 1,000-bay test yard pans smoothly in Chrome with 4x CPU slowdown at 375px; note the result in the PR.

## Database
- **The yard map needs no migration.** The stored shape (sections with rows, bays, facing, x and y; slots with code, x, y, vertical, section) is unchanged, `save_yard_layout` takes the same arguments, bay codes don't change, and the drawing change is client-side only. So every map slice is sonnet.
- **One migration for photos added later** (built after the rebase onto Phase 24): `20261213000000_note_photos_later.sql`. See "Build results: photos added to a note later" and its live steps below.
- If Karlos wants free-text bay names (question 6), that would need a migration and an opus slice; it is not planned.

## Slices, in build order

| # | Slice | Files | Tests | Model | Depends on |
|---|---|---|---|---|---|
| 0 | **Mock-ups** | `docs/handoffs/screens/phase-25/mockups/` only (static HTML and SVG drawn from the sample yard, screenshotted): Look A and Look B at 375px light and dark, plus the add-car pop-up over a dimmed map | none (no app code) | sonnet | none |
| 3 | **Scrolling and zoom gestures** | `lib/mapZoom.ts`, `mapZoom.test.ts`, `components/BayMap.tsx` (touch-action, two-finger guard, wheel, toolbar buttons), `YardMap.tsx` (toolbar row) | unit first (the four rules); e2e phone: a one-finger swipe starting on the map at Whole yard scrolls the page (`scrollY` rises, `viewBox` unchanged); after Zoom in the same swipe pans the map and the page stays; pinch still zooms; desktop: plain wheel scrolls the page, Ctrl plus wheel zooms (update `map-zoom.spec.ts`) | sonnet | none |
| 4 | **Pop-up** | `components/Drawer.tsx` (`look`), `index.css` (`dialog.popup`), `YardMap.tsx` (pop-up for Map and List, deep links, focus return), `BayMap.tsx` (drop `PICK_ZOOM` and `PICK_AT`; pan into view only for a deep link) | `YardMap.test.tsx` first: tap opens a dialog named by its heading, Escape and tap-outside close, focus returns to the bay, deep link opens it; e2e phone: add a car through the pop-up with the keyboard up and the Add car button reachable, view and move a taken car, `?car=` link opens it; reduced motion; update `map-zoom`, `map-keys`, `yard-list`, `cars-and-alerts`, `car-notes` where they look for "Car details" | sonnet | none |
| 1 | **Drawing maths** | `lib/mapDraw.ts`, `mapDraw.test.ts`, `domain/yards.ts` (export `place`) | unit first, as listed in point 1 | sonnet | 0 (the chosen gaps) |
| 2 | **New look** | `BayMap.tsx` (drawn positions, box hugs the yard, labels at least 12 units, states, "your job" pin, memoised bays layer, dark lot for light mode and light concrete lot for dark mode through `lotFor(theme)`, ink edge and shadow on cars on the light lot), `CarStatus.tsx` (badge size if needed), `index.css` and `brand-guide.md` (the `lot-*` tokens for both lots, `surface-alt` and `asphalt` rows) | `BayMap.test.tsx` updated first (names, pressed, your-job name); e2e: no sideways scroll at 375, 820 and 1180 in both themes (existing), `car-icons.spec.ts`, a contrast check in the PR; screenshots for the PR | sonnet | 0, 1, 3 |
| 5 | **Editor focus mode** | `pages/YardEditor.tsx` (rewrite as a full-screen page with no tab bar or page tabs on phone: top bar Close, title, Undo, Save; live preview with tap-to-select sections; collapsed and expandable bottom sheet; one Add section pill; laptop map plus a 360px right panel), `App` shell (hide the tab bar on this route), `domain/yards.ts` (overlap rule, move by one bay, put back removed bays) | `yards.test.ts` first (overlap, move, put back, stepper limits); e2e `yard-editor.spec.ts` rewritten at phone and desktop: no tab bar on phone, select a section by tapping it, expand the sheet, change rows with a stepper, remove and put back a bay, Undo one step, refused removal shows the car link, Close with changes asks, sales still sent away | sonnet | 1, 2 |
| 6 | **Phone and iPad pass** | any | full e2e at 375, 820, 1180, light and dark; after screenshots into `screens/phase-25/after/`; real-device checklist for Karlos (point 4) | sonnet | all |

Slices 3 and 4 can run in parallel worktrees while Karlos picks a look (4 touches `BayMap.tsx` only to delete the pick-zoom effect, so merge 3 first). Slice 5 comes after 2 so its preview uses the new drawing.

## Not in this phase
- Dragging a car from one bay to another (move stays in the pop-up's Bay list).
- Free-text bay names or renumbering bays (codes stay automatic; see question 6).
- Dragging sections around the editor preview (the arrows cover it).
- Angled or curved rows, a photo or satellite background, more than one ground colour per yard.
- Double-tap to zoom, the Android back button closing the pop-up (the URL uses replace, as today).
- Changing the bay's drawn size or the car icon art.
- Any change to who may edit layouts, or to the List view's rows.
- **Manager-only bay renaming** (managers can rename bays, groomers and other staff cannot). In Karlos's words: "only that the managers can rename the bay names". It needs a migration (a bay name column or table, and a rule that only branch managers, general managers and the admin may change it), a permission rule in `domain/permissions.ts`, and cars stored against the bay codes handled (an opus slice, as in question 6). Not planned in this phase.

## Open questions for Karlos (each changes what is built)
1. **(Answered in round two.)** Look A in light mode, a pale concrete lot in dark mode, Look B dropped.
2. **Mock-ups first?** Recommend yes: slice 0 gives two or three static screenshots (both looks, light and dark, plus the pop-up) before any look is built; slices 3 and 4 go ahead meanwhile.
3. **Tapping a taken bay opens the same pop-up with the car's details, status and move form?** Recommend yes, one pop-up for every bay.
4. **Zoom buttons always shown** (minus, plus, Whole yard) in a row above the map? Recommend yes, since one finger no longer zooms or pans at Fit and the buttons are the obvious way in.
5. **A plain mouse wheel scrolls the page, Ctrl plus wheel (or a trackpad pinch) zooms?** This reverses a Phase 12 decision (wheel zooms). Recommend yes, so phone and computer behave alike.
6. **Bays keep automatic codes (M1-3), no renaming?** Recommend yes: renaming would need a database change and cars are stored against the codes. The section name and letter stay editable.
7. **Editor stays its own page** (not an edit mode on the Map tab)? Recommend yes.

## Build results: slices 1 and 2 (the drawing maths and the new look)

**Spacing, as built** (map units): bay 44 long by 26 across, bays 28 apart in a row (a 2-unit painted line), rows and columns 70 apart (a 26-unit aisle), at most 32 of empty space left between sections. Painted lines 1.35 wide. Section names 12 (Outfit 600), row tags 7.6 (mono), bay numbers 12, rego at most 9. Margins round the yard 12 at the sides, 6 above, 14 below. Selected ring 2.6 teal over a 4.6 halo, 1.6 outside the bay; keyboard focus ring 3 in `lot-name`.

**Contrast, measured in the build** (WCAG 2.x, the real token values):

| Pair | Dark lot (light mode) | Light lot (dark mode) |
|---|---|---|
| Painted lines on the slab (needs 3:1) | 4.41 | 5.05 |
| Bay numbers, row tags (needs 4.5:1) | 7.77 | 8.29 |
| Section names (needs 4.5:1) | 17.49 | 13.47 |
| Selected ring on the slab (needs 3:1) | 8.54 | 3.81 (and 4.95 against its white halo) |
| Car outline on the slab, dark paints | white 17.49 | ink 13.47 |
| Car outline on the slab, light paints | ink 1.04 (the paint itself is 17.49 White, 10.00 Silver) | ink 13.47 |
| Paint on the slab: White / Silver / Grey / Black / Red / Blue | 17.49 / 10.00 / 3.68 / 1.04 / 2.92 / 2.19 | 1.30 / 1.35 / 3.66 / 13.00 / 4.61 / 6.15 |
| Rego on its paint: White / Silver / Grey / Black / Red / Blue | 17.49 / 10.00 / 4.76 / 16.88 / 5.99 / 7.99 | same |
| Kerb line | 1.72 | 1.43 (decoration, carries no meaning) |

Every car's edge holds at 3:1 or more against the slab by its paint or its outline in both lots.

**Performance, 300 bays** (10 blocks of 3 rows by 10 bays, 100 cars): 1,745 SVG nodes under the map (300 bay buttons), 22 bays in Moorhouse for comparison. In Chrome with 4x CPU slowdown, 390 and 1280 wide: median frame 16.7 ms (60 fps) panning and zooming, with the odd 100 to 130 ms frame under the slowdown. Switching the texture off, or the wear mask off, changed nothing, so the decoration is not the cost. Texture is tiled patterns defined once, the wear is one mask, there are no per-bay filters and the words sit outside the mask. A pan only changes the `viewBox`; the ground and the bays are memoised. Not measured at 1,000 bays (drawLayout alone takes about 12 ms for that).

Screenshots: `docs/handoffs/screens/phase-25/build/` (map, a bay's pop-up free and taken, map-stdavid, selected, and `big-*` for the 300-bay yard).

## Build results: slice 5 (the layout editor as a focus page)

**What it does.** `/yards/edit` is a page of just editing: no header, tabs, tour or footer (`App.tsx` returns only the page). A slim top bar holds Close (back to the Map), a chip with the yard name that opens a menu to switch yard or rename it, Undo (one step, 50 kept) and Save (off until something changes). The lot fills the rest of the screen, drawn live from the draft by the same `drawLayout` and look as the Map tab (`BayMap` got a `fill` mode and an `underlay` slot; `SectionOutlines.tsx` draws the focusable section outlines and name chips over a dot grid). A tap on a section, or on any bay in it, selects it; a selected section has a solid teal stroke and a filled name chip, so it is not marked by colour alone.

- **Phone:** a bottom sheet, folded to one line (name and "2 rows, 4 bays each. Nose in.") with a toggle. Open it shows Name and Remove section, Bays face (Nose in / Side on), Rows and Bays steppers ("Fewer rows" / "More rows", value read out politely), four move arrows (off when the move would change nothing or overlap), bay remove / put back, and a closed "More" holding the section letter. Escape folds it. With nothing selected: "Tap a section on the map to edit it." and an Add section button.
- **Laptop (from 1024px):** the lot on the left and one 360px panel on the right with the same controls, always open.
- **Leaving:** "Leave without saving?" (Keep editing / Leave) on Close, a yard switch and the browser back button (`useBlocker`); a closed tab gets the browser's own prompt (`beforeunload`).
- **Rules kept:** who may edit (`canEditYards`, sales go to Office), row and bay limits, a change that would strand a car is refused at once with an "Open REGO" link, and every save still goes through `layoutProblem`.
- **New rule: sections may not overlap** (`overlappingSections` in `src/domain/yards.ts`, tests first). Each section is a rectangle at its drawn spacing (bays 28 apart, rows 70 apart, bay 44 by 26); two that cross are refused with "Two sections overlap. Move one of them." Pure helpers are in `src/domain/yardEdit.ts` (`moveSection`, `stepSection`, `nextLetter`, `newSection`, `sectionSummary`, `setFace`, `removedBays`). A move of one bay (28 units) is off when it would overlap or would change nothing once sections are pulled together.

**Visible controls at 390px** (buttons, links, inputs and summaries in the viewport, not counting the bays; the map's three section outlines, which are also buttons, are shown separately). Mock-up counts are in brackets.

| State | Controls | Section outlines | Mock-up |
|---|---|---|---|
| Idle | 5 | 3 | 4 |
| Section selected, sheet folded | 6 | 3 | 5 |
| Sheet open | 19 | 3 | about 17 |

The extras over the mock-up are the yard chip (switching yard and renaming live there) and the "More" fold.

**Checks.** `tsc -b` clean, lint 0 errors (the 2 known warnings in `state.tsx`), Vitest 1107 tests (re-run on the final tree; one test failed once while the machine was busy and passed on re-run) (12 new in `src/pages/YardEditor.test.tsx`, plus the overlap and helper tests), `vite build` ok, Playwright full suite 190 passed and 8 skipped (phone-only or desktop-only), none failed, re-run on the final tree (4 Dec 2026). Control counts re-measured: 5, 6 and 19 plus the 3 section outlines. The editor spec has 8 tests on each of the desktop and phone projects.

**Departures from the mock-ups.**
- The yard is centred in the lot instead of sitting at the top, so a small yard on a tall phone leaves space above and below.
- The yard chip menu also switches yard and renames it, which the mock-up did not show.
- The phone sheet is in the page flow (the lot shrinks) rather than floating over it.
- Save is off until something changes.
- The refusal and "Saved." messages float at the top of the lot.
- Add section is bottom-right on a phone and bottom-left on a laptop.
- The outlines sit under the bays, so a tap on a bay picks its section (and marks that bay); the outline and chip are reached by keyboard and by tapping the gaps.

Screenshots: `docs/handoffs/screens/phase-25/build/editor-phone-{light,dark}-{idle,selected,expanded}.png` (390 by 844) and `editor-laptop-{light,dark}-{idle,selected}.png` (1280 by 800).

## Build results: slice 6 (the phone and iPad pass)

**What changed.**
- **Count line:** the top row of the Map tab is the Map / List toggle on the left and the yard's count on the right ("22 bays, 7 cars, 15 free", `bayCountLine` in `src/domain/cars.ts`, tests first; only cars sitting in one of the yard's bays count, so a car in a removed bay or with no bay is not in it). It matches the round-two mock-up.
- **Toolbar tidy:** "Edit layout" (with a pencil) moved out of the top row to the right end of the row under the map, level with the zoom group (`BayMap` renders its `children` there). In List view, which has no zoom group, the link sits under the list. Still shown only to people who may edit layouts.
- **iPad width:** `map-zoom.spec.ts` also checks 768 by 1024 (an older iPad portrait) for no sideways scroll in light and dark, zoomed or not, next to the existing 820 and 1180 sizes. The 768 screenshot shows the map, key and Ready cars in two columns with no clipping.
- No database, migration or Edge Function change; `CarNotes.tsx` untouched.

**Checks (4 Dec 2026).** `tsc -b` clean, lint 0 errors (6 warnings: the 2 known in `src/state.tsx` plus 4 in the committed mock-up script `mockups/round-2/src/gen.mjs`, which is not app code), Vitest 1110 tests in 86 files, `vite build` ok, Playwright full suite 193 passed and 8 skipped (phone-only or desktop-only), 1 timed out once under load (`profile-pages.spec.ts` "a signed-out link comes back...", phone) and passed when its file was re-run alone, 20 of 20.

**After screenshots** (true viewport, not full page) in `docs/handoffs/screens/phase-25/build/`: `after-map-phone-light.png`, `after-map-phone-dark.png` (390 by 844), `after-map-ipad-light.png` (768 by 1024), `after-map-laptop-light.png`, `after-map-laptop-dark.png` (1280 by 800), `after-popup-phone-light.png` (an empty bay's pop-up on a phone). No defects found. The earlier screenshots in the same folder are from before the count line and still show the old top row.

**Real-device check for Karlos** is unchanged from point 4 above: a one-finger swipe on the whole-yard map scrolls the page, two fingers pinch the map, after Zoom in one finger pans the map.

## Review fixes

Verdict: Approve, no critical or high findings. Fixed after review:
- **Unsaved-changes check (medium).** After Save the reloaded layout comes back in the live loader's order (sections by letter, bays in no fixed order, name trimmed), so the editor thought it was still changed. `sameLayout` in `src/domain/yards.ts` compares a normalised form; unit tests for section order, bay order, a trailing space and a real change, plus a component test that fails without it.
- **Overlap rule (low).** `overlappingSections` now uses `sectionAreas`: the bays, the row tags left of a nose-in block, and the strip above for the name (sizes shared with `src/lib/mapDraw.ts`). A nose-in neighbour needs 21 units above, a side-on one 29, and 14.2 to the left for tags. The seeded layouts still pass; one existing test (two sections side by side) moved from x 58 to x 73 because the row tag now needs room.
- **Tidy (low).** `dragPans` lost its unused argument; the memoised outlines function is a plain `useCallback` (one lint suppression stays: removing it makes the React lint flag an older effect in the same file); `BayMap` toolbar indentation fixed.
- **Accessibility (low).** The yard chip's name now starts with its visible words ("Edit layout Moorhouse, change yard"); Escape closes the menu and returns focus to the chip; a press outside closes it.
- **Moves (medium).** The pointer and wheel gestures are `src/components/useMapGestures.ts`; the yard chip menu is `src/components/YardMenu.tsx`. Same behaviour, no logic change.
- Local note: `e2e/map-keys.spec.ts` "one tab stop ... one Tab leaves" fails on the Windows PC both before and after these fixes; the full checks are the server's.

## Build results: photos added to a note later (4 Dec 2026)

Held until Phase 24 was merged (both replace `private.car_note_file_guard()`). The branch was rebased onto `main` at `cd18c28` (Phase 24) on 4 Dec 2026; the only conflicts were two in `CHANGELOG.md` (both sides' lines kept), and the full checks passed on the dev server before any of this was built.

**The rule, decided by Karlos on 4 Dec 2026:** "anyone can add a photo or add a note", "3 photos per note, not per user, just in total".
- Anyone signed in (groomer, sales, manager, general manager, the admin) adds a photo to **any** damage note, at **any** time: no author check, no 15 or 20 minute window. A car that has left the yard keeps its notes, and they still take photos.
- **At most 3 photos a note in total.** `add_car_note_photo` counts under the note's row lock, so two people listing the third photo at the same moment take turns: one gets it, the other is told "Up to 3 photos a note."
- **20 files a person a yard day** stays (the file guard counts each person's files in the bucket).
- **Each photo row records who added it** (`car_note_photos.added_by`, not null, a staff row). Old rows were filled from the note's author (only the author could add photos before). `car_notes_for` gives the names in photo order (`photo_added_by`; the admin's with " (KP)").
- Reading and deleting are unchanged: live staff read every note and photo; managers, general managers and the admin delete notes and files. Nothing in SQL deletes a storage object.

**The migration, in plain words** (`supabase/migrations/20261213000000_note_photos_later.sql`, one file, pure ASCII, not written to run twice, waits at most 5 seconds for a lock):
1. Adds `added_by`, fills it from each note's author, then makes it required, with an index on it (staff rows are looked up by it).
2. Replaces the upload policy's check (`private.car_note_upload_ok`): the file name the app makes, a note that exists, the caller is live staff, the note has fewer than 3 listed photos, the caller has at most 1 unlisted file of their own **from today** (yard time) in that note's folder, and fewer than 20 files today.
3. Replaces the file guard (same function, same trigger) with the same rules, checked again under a lock as the file is written: the uploader is whoever owns the file (owner and owner_id must agree), must be a staff row and turned on; the note must exist. A third unlisted file of today has its own refusal: "Two of your photos for this note didn't finish today. Try again tomorrow or ask a manager." Updates and overwrites are still refused, and the 2 MB JPEG check is unchanged.
4. Replaces `add_car_note_photo`: any live staff member, any note; at most 3; only a file **the caller** uploaded can be listed (so nobody lists someone else's leftover); records `added_by`.
5. Makes `car_notes_for` again with the new `photo_added_by` column (a new column changes its result type), and gives back only `authenticated`'s right to run it.

**Leftover files.** The old cap was 4 files a folder (3 photos and one retry). With anyone uploading, one person could fill that and block the note for everyone, so it is now **2 unlisted files a person a folder a day**: an upload whose listing failed, and one retry. Only today's count, because only managers may delete a car-note file: a groomer's or sales person's own clean-up of a failed upload does nothing, so a count over all time would block them on that note for good. The block ends at yard midnight, and the 20-a-day cap still bounds the bucket. A folder gains at most 3 listed photos plus 2 files a person a day. Leftovers go when a manager deletes the note, as before.

**Accepted risks.**
- A signed upload link made before a session ended can still drop files into a note's folder until the link expires, up to the caps above (2 unlisted a person a note a day, 20 a day). Turning the login off stops it (the guard checks the owner is turned on as the file is written).
- Any staff member can fill a note to 3 photos, and only a manager deleting the note removes them. That is the rule as decided; a wrong photo means a manager deletes the note and someone writes it again.

**The upload policy keeps its old name**, "the author uploads car note photos": renaming a policy on `storage.objects` needs its owner, which a migration isn't. Its definition is unchanged (it calls the function, which now says who may upload).

**App.**
- Each damage note with fewer than 3 photos has an **Add photo** button (one button; the phone offers the camera or the gallery). The photos go through the same shrinking as the add form (`shrinkPicked` in `CarNotes.tsx`, now shared by both) and up straight away; only as many as the note has room for are sent. A failed photo waits for Retry or Skip, as after a new note ("1 photo didn't upload.").
- At 3 the button is gone and a short line says "This note has 3 photos, the most it takes."
- Under the photos: "Photos by Eyad, Rosie" (each name once, in photo order).
- The demo store keeps the same rules (any staff, 3 a note, 20 a day counted by who added them) and records who added each photo.
- What a failed photo shows: refusals raised by the database functions and the file guard (`P0001`, and `42501` with a message, such as "Up to 3 photos a note.") show in their own words through `dbErrorWords`. The upload policy's refusal has no words of its own (Storage's "new row violates row-level security policy"), so it shows "Something went wrong. Try again." Where the cause can be known it is said instead: after a failure the list reloads, and if the note is now full (someone else's photos landed meanwhile) there is no Retry, just "1 photo didn't upload. This note has 3 photos, the most it takes."
- A failed photo on a saved note keeps the saved-note words after a second failure ("1 photo didn't upload.", never "The note is saved, but"). Focus goes to Retry when photos wait, back to that note's Add photo after one goes in (the heading once the note is full), and to Add a note after Skip (the heading on a car that has left the yard). Add a note is disabled while an upload runs.
- `src/domain/carNotes.ts`: `notePhotoRoom`, `NOTE_FULL_WORDS`, `photoAddedBy` on `CarNote`; the window and author words are gone. `src/data/database.types.ts` regenerated on the dev server's local stack.

**Checks (4 Dec 2026).**
- Dev server's local stack (CLI 3.5.0): `supabase db reset` applied every migration; `supabase test db` 10 files, **1557 tests, all pass** (after the review fixes: yesterday's leftovers don't block and two of today's do, with the new words; the `added_by` index; an ended session calling `add_car_note_photo` is refused) (`car_notes.test.sql` and `car_note_file_guard.test.sql` rewritten for the new rules: author and non-author upload and listing for a groomer, sales, a manager, a general manager and the admin; no window on a 30-day-old note; a turned-off login on their own note and someone else's; a login with no staff row; the 3 cap; the 2-unlisted-a-person cap and that someone else's leftovers don't block; the 20-a-day cap; `added_by` recorded, required and back-filled by the migration's own statement; `photo_added_by` order and the admin's " (KP)"; read and delete policies unchanged; grants).
- `check-car-note-files.mjs` **46 of 46** (new: a groomer's own remove of two failed uploads leaves both files, a third that day is refused with the new words, and once those files are a day old the next goes in; Part C: ten rounds of two people listing the third photo at once, five with uploads then listings fired together and five as two chains: every round exactly 3 listed, the other told "Up to 3 photos a note."). `check-claim-race.mjs` 3 of 3. Not run: `check-setup-code.mjs`, `check-email-code.mjs` and `check-clear-pins.mjs` (they need the Edge Functions served with a scratch env file and test Phase 24's PIN code, which this change doesn't touch).
- App, on the dev server at `731108b` (`check.sh phase-25-yard-map all`): typecheck PASS; lint PASS (0 errors, 6 warnings: the 2 known in `src/state.tsx` and 4 in the mock-up script `mockups/round-2/src/gen.mjs` from slice 6); unit PASS 1207 of 1207; build PASS; end-to-end PASS 208 passed, 8 skipped (including the new "anyone adds photos to someone else's note later" test).
- After the review fixes, on the dev server at `c0c9388`: typecheck PASS; lint PASS (0 errors, the same 6 warnings); unit PASS 1212 of 1212 (5 new `CarNotes` tests: the saved-note words after a second failure, no Retry on a note that filled up meanwhile, focus after a failure, a success and Skip, Add a note off during an upload); build PASS; end-to-end PASS 208 passed, 8 skipped. Two full runs before `c0c9388` each had one timeout in `profile-pages.spec.ts` ("a signed-out link comes back..."): a race in the test, not load. The `?car=` link opens the car's pop-up a moment after the address settles, so `switchPerson` could look for a pop-up before it opened, and the modal then held the header still. The test now waits for the pop-up first.
- Screenshots (phone 390 by 844, light, viewport only): `docs/handoffs/screens/phase-25/build/note-photo-add-phone-light.png` (Add photo on a note with room) and `docs/handoffs/screens/phase-25/build/note-photo-full-phone-light.png` (a full note: "Photos by" and the full line).

## Live steps, in order (photos added later)
Each step needs Karlos's OK **by the name in bold**, for that step only. Nothing here has been done. The migration goes in **before** the deploy: the new app reads `photo_added_by`, and the board's current app works unchanged on the new database (its authors still add their photos inside 15 minutes, which the new rules allow).

| # | Say this to approve | What it does | Check afterwards |
|---|---|---|---|
| 1 | **"Read-only note photos check"** | The read-only query below, on live. Nothing changes. | `switches_gone` true (Phase 24's last migration is in: no `private.settings`, no `public.reset_demo()`), `added_by_column` 0 (this one isn't yet), `guard` true, `upload_policy` 1, `notes_on` true. Anything else: stop and ask. |
| 2 | **"Apply the note photos migration"** | `20261213000000_note_photos_later.sql`, once, MD5 `fc847d0f95bbbdd51658ccfdeb2d3c42`, 11683 bytes, checked first against the repo file. | Step 3 at once. |
| 3 | **"Read-only check after the note photos migration"** | The second read-only query below. | `without_added_by` 0, `not_author` 0, `reads_added_by` true, `staff_can_read` true, `anon_can_read` false, `notes_on` true. |
| 4 | **"Merge and production deploy"** | Karlos merges the PR, then OKs the deploy through the Vercel API as usual (git source `kavapyramids/Groomers-Bay`, ref `main`, the merge sha, target `production`). | `/`, `/office`, `/groomer` load. On the Map, a car's Damage notes load; signed in as someone who didn't write a note, Add photo on it adds a photo and "Photos by" names them; a note with 3 photos says it is full. |

Step 1 (read-only):
```sql
select to_regclass('private.settings') is null and to_regprocedure('public.reset_demo()') is null as switches_gone,
       (select count(*) from information_schema.columns
        where table_schema = 'public' and table_name = 'car_note_photos' and column_name = 'added_by') as added_by_column,
       to_regprocedure('private.car_note_file_guard()') is not null as guard,
       (select count(*) from pg_policies where schemaname = 'storage' and tablename = 'objects'
        and policyname = 'the author uploads car note photos') as upload_policy,
       private.car_notes_on() as notes_on;
```

Step 3 (read-only):
```sql
select (select count(*) from public.car_note_photos where added_by is null) as without_added_by,
       (select count(*) from public.car_note_photos p join public.car_notes n on n.id = p.note_id
        where p.added_by <> n.created_by) as not_author,
       pg_get_function_result('public.car_notes_for(text)'::regprocedure) like '%photo_added_by text[]%' as reads_added_by,
       has_function_privilege('authenticated', 'public.car_notes_for(text)', 'execute') as staff_can_read,
       has_function_privilege('anon', 'public.car_notes_for(text)', 'execute') as anon_can_read,
       private.car_notes_on() as notes_on;
```

Rolling back: there is no down migration. If the app has to go back before the deploy, nothing needs undoing (the current app works on the new database). After the deploy, an earlier app build also works on it.

## Open points for Karlos (editor)

- Tapping a bay both selects its section and marks that bay. Still open: should a tap on an empty bay only select the section, or also mark the bay as now? Not yet answered.
- Moving is one bay per tap, and the arrow is off when a move would overlap another section or change nothing.
- Escape folds the phone sheet only when focus is inside it.

## Phase 25 done (4 Dec 2026)
- Merged as PR #48 (`965129f`) and live.
- Still open: Karlos's own signed-in checks on live.
