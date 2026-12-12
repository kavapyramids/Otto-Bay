# Handoff: Phase 30 (UI touch-up: cleaner, simpler, fewer buttons, on brand)

**Status (10 Dec 2026): in progress, local branch `phase-30` from `main` at `ab470c8` (Phase 29, PR #52). Nothing pushed, no PR.** Karlos approved the design on 10 Dec 2026 from mock-ups. The mock-up file was temporary, so this handoff holds every value a builder needs.

## Goal
Make the whole app cleaner and simpler, with fewer buttons, and keep it on brand. This is a touch-up, not a redesign: same screens, same words where they are fine, same brand guide (`docs/brand/brand-guide.md`).

**Done when:** one button file with seven kinds replaces the roughly 20 one-off button looks; every destructive action is red; toggles, tabs and links look the same everywhere with picked things in teal; every tap target is at least 44px; Staff has one Manage button per person; the Map, the editor and the Calendar match the sections below; the design values are plain numbers in `docs/brand/tokens.json` with a test that keeps them in step with `src/index.css`.

## Karlos's decisions (10 Dec 2026)
- Keep the **real top-down car drawing** on the Map (`LotGround.tsx`, `#carBody`) and touch it up as a vector, once he picks from options. Not Blender. **The mock-up drew cars as plain rounded rectangles. That is NOT the design.**
- A **picked toggle is teal** (teal outline on a light teal tint), not near-black.
- Staff: **one "Manage" button per person**, opening a sheet. "Add a person" is the page's one main button.
- Calendar: an **hour timeline** for the picked day, with an "Any time" group.
- No shadows. Borders only over the map.

## Build plan (the order to work in)
1. **One button file, seven kinds** (main teal fill, secondary outline, quiet underlined text, danger red outline with red fill on the final confirm, icon 44px square, segmented, tab), each at least 44px tall, 4px radius. It replaces the roughly 20 one-off button looks across the app.
2. **Destructive actions red everywhere** (Turn off, Hide, Remove PIN, Remove car, Remove bay, Remove section).
3. **One look for toggles, tabs and links** (picked = teal tint), and fix tap targets under 44px.
4. **Staff:** one "Manage" button per person opening a sheet; "Add a person" main button opening the form in the same sheet.
5. **Map:** the key in a Fold, Edit layout beside the yard tabs, the car pop-up tidied. Borders only over the map, no shadows.
6. **Editor:** no shadows and no pill, Add section in the empty sheet on phones, shorter help lines, Remove section last and red.
7. **Brand sweep** against `docs/brand/brand-guide.md`.
8. **Design tokens** in `docs/brand/tokens.json` as plain numbers, plus a Vitest test that keeps them in step with `src/index.css`, so a future React Native app can share them.
9. **Calendar:** an hour timeline for the picked day (booked days only), with an "Any time" group for jobs with no time. Jobs have no length field.
10. **One security line:** a migration that revokes `service_role` EXECUTE on `save_yard_layout(text,text,jsonb,jsonb)`. Name it so it sorts after `20261217000000` (for example `20261218000000_revoke_service_role_save_yard_layout.sql`), pure ASCII. Applied only with Karlos's OK, through the Supabase connector (see `CLAUDE.md`).
11. **Car drawing touch-up on the Map:** keep the real top-down vector car (`LotGround.tsx`, `#carBody`) and touch it up once Karlos picks from options. Show him options before changing it.

## Design spec

### The seven button kinds
All kinds: `min-height 44px`, `border-radius 4px`, `1px` border (transparent unless stated), font Inter 600 16/24, icon 20px with 8px gap to the label, side padding 16px, no wrap. Keyboard focus ring on every kind: 2px `brand-text` outline with a 2px offset. Turned off: opacity 0.45, not-allowed cursor. Colours below are the light / dark values; use the tokens, not the hex.

| Kind | Rest | Hover or pressed | Notes |
|---|---|---|---|
| **Main** | fill `brand` (#0A7C86 / #3CC8C4), text `on-brand` (#FFFFFF / #04262A), no border | fill `brand-deep` (#075E66 / #6FE0DB) | One per screen: the step that finishes the job (Save, Add a person). |
| **Secondary** | fill `surface`, 1px `line` border, text `ink` | border becomes `ink` | Most other actions (Manage, Cleaned, Close with a label). |
| **Quiet** | no fill, no border, side padding 4px, text `brand-text`, underlined (offset 3px) | text `ink`, underline 2px | Links and small extras (History, Add a note, Edit layout). A red variant (text `alert`) is used only for Remove car on the car pop-up. |
| **Danger** | fill `surface`, 1px `alert` border, text `alert` (#C62828 / #FF7A7A) | fill `alert-tint` (#FDE4E4 / #45161A) | Rows and sheets: Turn off, Hide, Remove section, Remove bay. |
| **Danger, final** | fill `alert`, text `on-alert` (#FFFFFF / #2A0A0C) | darken the fill to 88% brightness | Only the last "are you sure" button (Remove PIN, Hide Rosie). |
| **Icon** | 44 x 44 square (no side padding), fill `surface`, 1px `line` border, 20px icon, stroke 2, always an accessible name | border becomes `ink` | Close, Undo, Zoom in, Zoom out, Whole yard, previous and next month. |
| **Segmented** | a joined group, each part like Secondary; the first part has 4px left corners only, the last 4px right corners only, parts overlap by 1px | border becomes `ink` | **Picked part:** 2px `brand` outline (1px border plus 1px inset line) on a `brand-tint` fill (#E2F3F4 / #0F3436), text `brand-text`. Use `aria-pressed`. In a grid of options (car status), each part keeps all four 4px corners with an 8px gap. |
| **Tab** | no fill, no border, 2px transparent bottom line, text `ink-muted`, side padding 12px | text `ink` | **Current tab:** text `ink`, 2px `brand` bottom line. Phone tab bar: 64px tall, icon over a 12/16 label, 2px `brand` line on top of the current one. |

Not in the mock-up's table but implied: the grid showed every kind at rest, hover or pressed, keyboard focus and turned off, in light and dark.

### The two new colours
- `brand-tint`: **#E2F3F4** light, **#0F3436** dark. The picked toggle's background, the selected Staff row, and the "Being groomed" chip background.
- `on-alert`: **#FFFFFF** light, **#2A0A0C** dark. Text on the red final-confirm button.

Add both to `src/index.css`, `docs/brand/tokens.json` and the brand guide's colour table. Every other colour stays as the brand guide has it.

### Staff
- **Page:** title "Staff" (Outfit 700 28/32) with a note "Add people, change roles and give first-time passwords." and the main button "Add a person" (plus icon) on the right.
- **Each row:** the name (Outfit 600 20/26; "(you)" after your own), one status chip, the role, the work email ("No work email" if none), and one secondary button, **Manage**. Chips: "Not set up" (soon colours), "Hidden" (off colours). Someone who is off shows **Turn back on** (secondary) in place of Manage. Desktop rows are a grid (name, role, email, button; the button column 160px wide, right aligned); the row of the person whose sheet is open gets the `brand-tint` background. Phone rows stack the name, role and email, with the button on the right.
- **Manage sheet:** up from the bottom on a phone, in from the right (420px wide) on a computer, like Send a job. A 1px `line` edge, no shadow, dimmed page behind it. Header: the name (Outfit 28/32), then "Role · work email" in the small muted style, and a Close icon button. Body, in this order:
  1. **Change details** with the line "Name, work email and role."
  2. **Reset PIN** with "Clears their PIN so they can choose a new one." (on your own row this is **Change PIN** with "Needs your old PIN.")
  3. **Make temporary password** with "For their first sign-in. Shown once." for someone who is not set up, or **Reset password** with "For a forgotten password. Shown once." for someone who is.
  4. **Unlock sign-in** with "Clears wrong tries. Changes no PIN or password."
  5. A divider, then the danger button at the bottom: **Hide** for a groomer, **Turn off** for anyone else, full width, with the help line under it: "Takes them off the board. Their queued jobs move to Any groomer." (groomer) or "They can't sign in until they're turned back on." (others). Your own row has no danger button.
  - Each action is a secondary button, full width, with its label above its one short line and a right chevron.
  - **Which actions show:** your own row, Change details and Change PIN only. A person who is not set up, Change details and Make temporary password only. Everyone else, Change details, Reset PIN, Reset password and Unlock sign-in.
- **After tapping the danger button:** the actions are replaced by a box with a 1px `alert` border and 8px corners. Title "Hide Rosie?" (or "Turn off Tracy?"), text "They can't sign in until they're turned back on. Their history stays." plus, for a groomer, " Their queued jobs move to Any groomer.", and two buttons on the right: a secondary "Keep on the board" (groomer) or "Keep it on" (others), and the **final danger** button with the same word as the danger button.
- **Add a person:** the same sheet, titled "Add a person", with First name, Work email (placeholder "Leave blank for none") and Role (Groomer, Sales, Branch manager, General manager), then the line "Once they're added, make them a temporary password from Manage so they can sign in.", then a main "Add" button and a secondary "Cancel". The form is no longer always open at the top of the page.
- **Karlos's existing words win** where the app already has better wording; the mock-up's words are the starting point, not a rewrite.

### Map
- **Yard tabs:** the yard tabs in a row with a 1px `line` bottom edge; **Edit layout** (quiet button, pencil icon) at the far end of the same row. On a phone the tabs use 10px side padding.
- **One line under the tabs:** the Map / List segmented toggle and "22 bays, 7 cars, 15 free" (14/20 muted) beside it.
- **The map box:** 1px `line` border, 8px corners, no shadow. The zoom buttons sit inside it at the top right, 8px in, stacked with an 8px gap: Zoom in, Zoom out, Whole yard, each a 44px icon button. Under the map: "Tap a bay to add, move or remove a car." (14/20 muted).
- **Key fold:** a closed **Key** fold (a 52px-tall full-width row with a chevron, `aria-expanded`). Open, it shows the five status tags and the per-yard counts ("Main yard: 3 ready, 2 need a groom, 1 being groomed, 1 sold, awaiting pickup." and "Back yard: 1 ready, 4 need a groom."). It uses the existing `Fold` component and remembers its state like the other folds.
- **Ready list:** under the map on a phone; to the right of it (340px wide) on a computer. A label "Ready, 3 cars" (12/16 caps), then a card of rows, each a full-width 52px-tall row button: the rego plate, then "Bay M1-4" (600) over "White hatchback" (14/20 muted), then a right chevron. Tapping one opens the car.
- **List view:** unchanged in idea; rows are 52px tall, with the bay code (mono 600, 48px wide), the plate and a status chip, or "Free".
- **Car pop-up (bottom sheet on a phone, a 460px side panel on a computer):**
  1. A header: the rego plate and "bay M1-2" (Outfit 20/26), the line "Main yard, middle row 1, bay 2", and a Close icon button.
  2. **Status**: a label, then the four statuses (Needs groom, Ready, Sold, On hold) as a two-by-two segmented grid, the picked one teal.
  3. One line: a secondary **Cleaned** (check icon) and a quiet **History** (history icon) pushed to the right.
  4. **Damage notes**: a label, the line "No damage notes for this car." and a quiet "Add a note".
  5. A closed fold, **Edit details**, holding the six fields (Rego, Make and model, Colour, Body type, Bay, Note) and a main **Save**. Two columns on a computer, one on a phone.
  6. **Remove car** at the very bottom, a quiet button in red with a bin icon.
- **Borders only over the map:** no shadows anywhere, including the map overlays. Anything that sits over the map has a 1px border instead.
- **The car drawing:** keep the real top-down car (see decision 11). Everything else about the map drawing (the dark slab, dashed section outlines, bay lines, status dots, rego text) stays as it is.

### Edit layout (the editor)
- **Phone top bar (64px, 1px `line` bottom edge):** a Close icon button, a secondary yard chip with a down chevron ("Main yard"), a gap, an **Undo** icon button, and a main **Save**. Undo and Save are turned off until something changes.
- **Computer top bar (64px):** a secondary **Close** (x icon, with the word), the title "Edit layout" (Outfit 20/26), the yard chip, a gap, **Undo** and **Save** as above.
- **No shadows and no pill shapes:** the sheet has a 1px `line` along its top edge and 8px top corners, instead of a shadow and a big round top.
- **Zoom buttons:** the same bordered 44px squares as on the Map.
- **Nothing picked, on a phone:** the sheet says "Tap a section on the map to edit it." and has a full-width main **Add section** button (plus icon). **On a computer** Add section is a secondary button over the bottom left of the map (a border, no shadow).
- **Section picked:** a small label "Section", the name (Outfit 28/32 on a computer, 20/26 on a phone) with a short summary ("2 rows of 4 bays. Nose in."), then Name ("Shown on the map and in the bay list."), Letter (88px wide, mono; "Starts every bay code here, like M1-3. Changing it renames the bays."), Bays face as a segmented pair, Nose in or Side on, with the two small icons ("Which way cars sit in the bays on the map."), and Size ("Drag the handles on the map to change it." On a phone add "On a phone, hold your finger on the section first."). **Remove section comes last**, a full-width danger button with the bin icon.
- **Bay tapped:** the same sheet starts with the bay: "Bay M1-3", "In Middle rows. Empty.", a Bay name field ("A name people know it by, like Wash bay.", placeholder "Optional"), a danger **Remove bay**, a divider and the label "Section: Middle rows", then the section's own controls as above.
- **On a computer** the controls sit in a 380px panel on the right with a 1px `line` left edge; a section is picked by clicking it on the map (the sections have invisible click areas the size of the section plus its name tab).
- **Keep working:** the drag, the keyboard moves and the screen-reader hints from Phase 28 are unchanged. Only the frame around them changes.

### Calendar
- **Computer:** the month on the left (620px wide), the day's hours on the right. **Phone:** the month on top, the hours underneath. The month sits on a dark panel (`pi` colours in the mock-up: panel #0E1B24 light / #DCE3E6 dark, text #EAF2F4 / #0E1B24, muted #9DB0B8 / #40525B, accent #3CC8C4 / #075E66, text on accent #04262A / #FFFFFF); use whatever the app's calendar panel already uses if it differs.
- **Month grid:** heading "December 2026" with previous and next icon buttons (and a secondary "This month" on a computer). Seven columns. Day cells: 72px tall on a computer with a job count chip ("2 jobs"), 44px tall on a phone with just the number of jobs. Today has an accent outline; the picked day has an accent fill. **Past days are greyed and can't be picked** (today and later only). Each cell has an accessible name like "Thursday 10 December, 2 jobs".
- **The picked day:** a heading ("Wednesday 9 December", Outfit 20/26) with a "Today" chip when it is today. A day with nothing booked says "Nothing booked for this day."
- **"Any time" group:** a label "Any time" (12/16 caps) above the hours, with one full-width secondary row per job that has no time: the rego plate, "Groom car", and the groomer's name (or "Any groomer") on the right.
- **Hour timeline:** a label "By the hour", then a box (1px `line`, 8px corners, `surface` fill, 340px tall, scrolls inside) with an hour line for each hour. The mock-up showed 9 am to 6 pm at **48px per hour**, labels in mono 12/16 muted on the left (56px gutter), 14px of space above the first line. **Jobs with a time are points, not long blocks** (jobs have no length field): each one is a card at least 44px tall, `surface` fill, 1px `line` border, 8px corners, sitting at its time, with a teal dot on its left edge, a small caps label "Start by" or "Done by" over the time (mono 14/20), the rego plate, and the groomer's name (muted, one line, cut off with an ellipsis). Place the card's top 22px above its line so its centre sits on the time.
- **"Now" line:** only when the picked day is today: a 2px `ink` line across the box at the current time, with a small label on the right ("Now 10:40 am").
- **The mock-up fixed the hours at 9 am to 6 pm.** The build should choose the range from the day's jobs (and keep the Now line inside it) rather than hard-code it.
- **Booked days only:** a day with no jobs shows just the "Nothing booked" line, no timeline.

### Design values (plain numbers, shared with a future React Native app)
1px on the web is 1pt on the iPhone. Colours are the same hex values; use the dark column when the phone is in dark mode.

**Colour** (light / dark):

| Name | Light | Dark | Used for |
|---|---|---|---|
| brand | #0A7C86 | #3CC8C4 | Main button fill, current tab line, selection |
| brand-deep | #075E66 | #6FE0DB | Main button on hover or press |
| brand-text | #075E66 | #6FE0DB | Teal text, focus ring, picked toggle outline |
| brand-tint | #E2F3F4 | #0F3436 | **New:** picked toggle background |
| on-brand | #FFFFFF | #04262A | Text on the main button |
| ink | #0E1B24 | #EAF2F4 | Main text |
| ink-muted | #4A5A63 | #9DB0B8 | Help lines, secondary text |
| surface | #FFFFFF | #111D24 | Cards, sheets, buttons |
| surface-alt | #F3F6F7 | #0B141A | Page background |
| line | #D7E0E3 | #24343D | 1px borders and dividers |
| field | #6B7C85 | #6F838C | Input borders |
| free | #29741B | #8BD46E | Ready |
| soon | #8A5F00 | #F5C542 | Due soon, "Not set up" (tint #FFF4D1 / #332A07) |
| close | #A84300 | #FF8A3D | Due very soon, sold (tint #FFE7D4 / #3B230F) |
| alert | #C62828 | #FF7A7A | Problems and destructive actions (tint #FDE4E4 / #45161A) |
| on-alert | #FFFFFF | #2A0A0C | **New:** text on the red final-confirm button |

The map drawing has its own set (slab, section line, name, select, halo, kerb, car edge, and the need, ready, busy and sold colours) that already live in the app; leave them as they are.

**Type** (family and weight, size / line height):

| Style | Font and weight | Size / line | Sample |
|---|---|---|---|
| Display | Outfit 700 | 40 / 44 | Staff |
| Heading 1 | Outfit 700 | 28 / 32 | Calendar |
| Heading 2 | Outfit 600 | 20 / 26 | Middle rows |
| Body | Inter 400 | 16 / 24 | Tap a bay to add a car. |
| Body strong | Inter 600 | 16 / 24 | Manage |
| Small | Inter 400 | 14 / 20 | Needs your old PIN. |
| Label | Inter 600, caps, 0.06em | 12 / 16 | ANY TIME |
| Rego | JetBrains Mono 600, 0.04em | 16 / 20 | QRT482 |
| Countdown | JetBrains Mono 500 | 14 / 20 | 1:00 pm |

**Spacing:** space-1 = 4, space-2 = 8, space-3 = 12, space-4 = 16, space-6 = 24, space-8 = 32.

**Corners:** 4 (buttons, inputs, rego plates, segmented toggles), 8 (cards, sheets, dialogs, the map box), 999 (status chips only).

**Tap sizes and lines:**

| Thing | Value |
|---|---|
| Any button | 44 tall or more |
| Icon button | 44 x 44, icon 20, stroke 2 |
| Fold row | 52 tall |
| Borders | 1, colour `line` |
| Focus ring | 2, colour `brand-text`, 2 gap |
| Picked toggle | 2, `brand` outline on `brand-tint` |
| Shadows | None |

Chips (status tags): pill shape (999), 12/16 Inter 600, 2px by 10px padding; Needs groom uses `alert-tint` with `alert` text, Ready a 1px `free` outline with `free` text, Being groomed `brand-tint` with `brand-text`, Sold `close-tint` with `close`, On hold and Not set up `soon-tint` with `soon`, Hidden `surface-alt` with `ink-muted` and a `line` border.

## Tests a builder must respect
These existing tests pin things this phase touches. Keep them passing, or change them on purpose and say so in the PR.
- `Staff.test.tsx` around lines 277 to 287 pins `grid-cols-3`. The Staff rework changes the row layout, so update that pin deliberately.
- The editor tests pin the accessible names **'Add section'**, **'Undo'**, **'Save'**, **'Close'** and **'Zoom in'**, and the data attributes **`[data-map]`**, **`[data-section]`**, **`[data-handle]`**, **`[data-readout]`** and **`[data-bay]`**. Keep all of them as they are.
- New: a Vitest test that reads `docs/brand/tokens.json` and checks every colour, spacing, corner and size against `src/index.css`, so the two can't drift.
- Check on the dev server only (see `CLAUDE.md` and the memory note on checks), screenshots at 375px and laptop in light and dark for every changed screen.

## Notes on the mock-up (read before building)
- The mock-up's Danger button for **Remove car** is a quiet red link, not the red outline. This handoff follows the build plan (item 2, red everywhere) and keeps Remove car as the quiet red variant at the bottom of the pop-up, as the mock-up drew it. If Karlos wants it as an outlined red button, change that one line.
- The mock-up's staff chips only show "Not set up" and "Hidden". The change list mentions "Turned off" as well. Use "Turned off" for a non-groomer who is turned off, and "Hidden" for a groomer.
- The mock-up showed the calendar for a sample "today" of Wednesday 9 December with a fixed Now line at 10:40 am. Real data and the real clock replace those.
- The mock-up's Reset PIN row shows for everyone with a PIN. Phase 31 hides it for people with no PIN (see below); do not do that here.

## Not in this phase / later
- **Phase 31, the sign-in tidy:** hide Reset PIN for people with no PIN; remove the old PIN-reset leftovers; a new `staff_without_pin()` function; drop `issue_setup_code`, `pin_reset_request` and `pin_reset_use`; then forgot password by email and an admin-job banner.
- **A first-time walkthrough for Edit layout:** it appears the first time someone opens Edit layout, not at sign-in.
- **An Expo / React Native prototype** that shares the design tokens.
- **Calendar blocks for past days** (past days are greyed and can't be picked for now).

## Live steps
Three migrations touch live, applied in this order, each with Karlos's OK through the Supabase connector (compare MD5 and byte length first): (1) the `service_role` revoke `20261218000000_revoke_service_role_save_yard_layout.sql` (plan item 10); (2) one place for notes `20261219000000_one_notes.sql` (item 28); (3) the note cap on save `20261219000100_car_note_cap_on_save.sql` (item 30). **All three go in before** the production deploy of `main` through the Vercel API as described in `CLAUDE.md`; none may follow the deploy. Apply (2) and (3) at a quiet time (2 blocks writes to `cars` and `task_log` for a second or two). Before (2), run its two counts (the header has them: candidate old notes, the admin's included, and `car_notes`) and run the `car_notes` count again afterwards; it grows by at most the first number. Nothing is applied or deployed until he says so. Apply `20261219000000` and `20261219000100` back to back in the same sitting: between them a note sent through the old save path is not capped.

**Applied on 11 Dec 2026 UTC (12 Dec NZ): see "Phase 30 done" at the bottom. The steps below are kept as written.**

**Check on live before applying (read-only):**
- `save_car`, `remove_car`, `add_car_note`, `private.check_car_notes_on`, `private.yard_today` and the table `public.car_notes` share one owner, and it is the role the migrations are applied as (otherwise the cap would silently count zero).
- `select private.car_notes_on()` is true.
- The live bodies of `save_car`, `remove_car` and `add_car_note` match the repo's latest definitions before they are replaced.
- The two header counts for `20261219000000`, before and after applying.
- After applying: `authenticated` can execute `save_car`, `remove_car` and `add_car_note`; `anon`, `service_role` and `public` cannot execute `save_car` or `remove_car`; `private.carry_note` and `private.check_car_note_cap` have no grants.

## Open for Karlos
- Which car drawing touch-up he likes, from the options he'll be shown (decision 11).
- Whether Remove car on the pop-up should be an outlined red button or the quiet red link the mock-up showed.

## Built (status as of 10 Dec 2026, local branch `phase-30`, not pushed)
1. **Button file:** `src/components/buttons.ts`, seven kinds, each at least 44px tall; the one-off looks use them. `BTN_ICON_DANGER` was unused and is gone.
2. **Destructive actions** are red (outline for Turn off, Hide, Remove section, Remove bay; red fill only on the final confirm; Remove car is the quiet red link).
3. **Toggles, tabs and links:** picked is teal on `brand-tint`. The photo pickers (car notes, Finish) are secondary buttons and Reports rego plates use the shared plate.
4. **Staff:** one Manage button per person opening a sheet; Add a person opens the form in a sheet.
5. **Map:** Key fold, Ready list, Edit layout beside the yard tabs, bordered zoom buttons (a row, not a column, on a landscape phone under 500px tall; the editor's bottom row and `FILL_ROOM = 84` are unchanged).
6. **Editor:** no shadows or pill; Name and Section letter share a row with one help line; the Bays face help line is gone; Remove section is last.
7. **Brand sweep:** shadows removed from the account menu, yard menu, search results, alerts, the floating Send button, the Tour card and the selected-section pin; the account menu button is no longer a pill. Left: the Tour's dimming spotlight (a shadow used as a mask), the drawn car shadows on the map, small round avatar and dot shapes, the switch in alert settings, the status chips (pills by design), the hex colours inside the map drawing, and the small Remove photo button (its tap area is padded to 44px).
8. **Tokens:** see `docs/brand/tokens.json` and `src/lib/tokens.test.ts`.
9. **Calendar:** hour rows that grow rather than positioned blocks; a job with both times sits at its Start by; teal dot on the left edge of each timed card.
10. **Security:** migration `20261218000000_revoke_service_role_save_yard_layout.sql` (applied to live 11 Dec 2026 UTC), plus one pgTAP line in `supabase/tests/bay_names.test.sql`.
11. **Review fix, refusals in sheets:** the Add a person sheet, the Manage sheet and the car pop-up show a database refusal as an alert inside the sheet (the page banner is hidden behind a dialog); the error is cleared when a sheet opens or a bay is picked.
12. **Review fix, focus:** Cancel and Added in Add a person put focus back on the Add a person button; Make temporary password checks the rule before closing the sheet, and any failed attempt puts focus on the person's name.
13. **Review fix, scripts:** `scripts/livelike.sh` also clears proxy variables and runs `keep_up` before the password and admin steps of a reset; `create-admin.mjs` and `issue-passwords.mjs` open the out file once through `openOut` (no links, mode 0600, own plain file, not readable by others) and write through that descriptor.
13. **Review fix, Manage sheet** forgets it was open when the person is turned off elsewhere, so it does not pop open when they are turned back on.
14. **Review fix, Calendar:** an unreadable Start by falls back to a readable Done by; a time on the day after the picked day says "tomorrow".
15. **Review fix, tests:** the Key fold e2e opens the fold instead of reading hidden text; the tokens test covers every spacing, radius and size token that has a counterpart in `index.css`.
16. **Test admin on the live-like copy** (Karlos's call, 10 Dec 2026, option 2; he may change it): `livelike.sh reset` now makes one admin, `testadmin`, through `create-admin.mjs --test-copy`, and appends its random PIN to the copy's owner-only logins file (never printed). It exists only on the test copy; the real admin is still made only by Karlos at the hidden prompt. See phase-29's "Live-like copy" for the guards.

**Deviations from the spec:** the car pop-up reuses the 416px drawer; Ready rows name the yard and bay in full; Remove section relies on Undo (no confirm); Staff reset actions still confirm on the row; the tapped-empty-bay layout is not done.

17. **Car drawing, option A** (Karlos's pick, 10 Dec 2026): `#carBody` in `LotGround.tsx` loses its two shadow rects (and the `--lot-shadow-o` variable), the outline goes from 1.5 to 1.1, the pillar line is removed, the mirrors shrink. The rego is drawn in `--lot-name` with a 2.6 `--lot-slab` halo, so it reads on any paint.
18. **Softer, even car colours:** the car body on the map is its paint mixed with the lot's colour at one shared strength, `CAR_PAINT_MIX = 55` (`softPaint` in `src/lib/paint.ts`; opaque, so the wheels do not show through). Tests: `paint.test.ts`. **Choice for Karlos to judge:** the map's car colour is the car's real paint (the status is the corner disc and word), so "red" and "blue" in his words were read as red and blue paint, and the strength was applied to paint, not to a status tint. The status discs, Key and bay list are unchanged. If he meant the status discs, soften those instead. 55 is a guess: lower is fainter.
19. **Tour:** the gaps tip is one sentence on the groomer's Map step ("In Edit layout, empty gaps close up when you save."), not back on the editor. Tracy's and RJ's tours have no Map step, so they do not hear it; add one if Karlos wants them to. Tour step text limit raised from 110 to 120 characters.
20. **Car paint, scope and support:** since item 34 the small car icons use the same softened paint as the map; the outline colour on the map is still chosen from the raw paint. `color-mix` has no fallback on purpose: the build target is es2023 and Tailwind 4 already needs a browser that has it (Chrome 111, Safari 16.4, Firefox 128), so older browsers are out of scope.

### Tidy-up after Karlos's testing (11 Dec 2026)
21. **Batch 1, tab order and landing:** the tabs are always Office, My jobs, Map, Calendar, Reports, Staff (a person sees only the ones their role already had), on the desktop tabs and the phone bar alike (the bar still splits its width evenly). A groomer now lands on My jobs (`/groomer`) after sign-in; everyone else still lands on Office. The only place that decides this is `Home.tsx`; the tour end and History's Back link already used My jobs for groomers.
22. **Batch 2, Office page:** the right-hand column is Done today (open), Flagged (open) and Recent activity (closed); on a phone the same three stack under the board. The "Groomers" fold is gone: it listed active groomers with their status and a Hide button, and had an Add a groomer form, all of which the Staff page already does (Add a person with a Role pick; Manage then Hide, with the same refusal and the same question). Its code is deleted with it (`GroomersPanel`, `boardRows`, the fixed-role option of `AddPerson`, the fold's `forceOpen`). Saved fold choices are honoured: anyone who opened or closed Done today or Flagged before keeps that choice; everyone else gets the new defaults (the old default was closed, so nothing was saved for them). The job chart opens on 8 am to 6 pm (`chartRange`), stretching by whole hours only to hold a job outside; the Calendar day timeline now starts at 8 am (same constants in `lib/time.ts`). Priority shows as a soft chip (`PriorityChip`; tokens `priority-high`, `priority-medium`, `priority-low`; ink text, 8.4:1 or better in both themes) on job cards and beside the Priority picker in Send a job. Left alone here: the Calendar month grid's dots. The Office one-tap High/Med/Low buttons were left alone in this batch and tinted later, see item 26.
23. **Batch 3, My jobs page:** the right-hand column is Done today (left closed, as it was), Your day, then Recent activity (closed). "Your day" is the groomer's own count for today: jobs done, on the go, waiting for them, and their average job time. On a phone Your day stays under Now, and Done today and Recent activity stack under Up next. **Why there was a gap:** the page grid was `minmax(0,40rem)` plus `minmax(0,18.75rem)` with the two pushed to the edges of a 72rem box, so about 13rem sat empty between them. It is now one flexible main column and a 22rem right-hand column (the Office page uses the same 22rem). Carry-overs: `paint.test.ts` asserts the exact `softPaint` string for every paint; the lint-warning count in `CLAUDE.md` now says what the lint run really prints.

### Tidy-up after Karlos's desktop test (11 Dec 2026)
24. **Map car lists in one place:** the only lists of cars are on the right (under the map on a phone): "Ready, n cars" (ready cars in a yard) and "Not in a yard, n cars". Before, a ready car that was not in a yard showed in Ready (as "Not in a yard") and again in a "Not in a yard:" plate line at the bottom of the map column; that line is gone. Now each car shows once: a ready car with no yard is in Not in a yard only, so the Ready count counts yard cars. Each row opens the car, as before. The Key (with its per-yard counts) stays. Test: `src/pages/Yards.test.tsx`.
25. **Car pop-up order:** Status and Cleaned, Edit details (open by default), Damage notes, then a bottom row with History (left) and Remove car (red, last). The Bay ("Not in a yard") select spans both columns, as wide as Note. Damage notes and its Note field were merged later, see item 28. Fold choices already saved still win over the new default. Test: `YardMap.test.tsx`.
26. **Office High, Med, Low buttons** (`PriorityButtons.tsx`) wear the chip tints (`priority-high`, `priority-medium`, `priority-low`) with ink text, so all three are tellable at a glance. The picked one has a 2px ink line inside and bold words; the others are tinted with no line. No new colours.
27. **Review fixes:** the Today so far chart never starts before today's yard midnight (a job asked on an earlier day no longer stretches the axis; `chartRange.test.ts`); `AddPerson` is sheet-only (its page-form branches are deleted). The Office Flagged fold already shows its count in a pill on the header when closed (and its one-line summary), so it needed no change.

### One place for notes on a car (11 Dec 2026)
28. **Notes, one list** (Karlos: "in the notes, that's where they put damages, the photos, everything"). The car pop-up had two places to write about a car: a one-line "Note (optional)" in Edit details (also on the Move a car here confirm), and the Damage notes list with photos. Now there is one, called **Notes**.
    - **App:** the Note field is gone from Edit details, Add a car and Move a car here (`YardMap.tsx`, `MoveCarPicker.tsx`); `saveCar` and `removeCar` take no note in either store (`store.ts`, `supabaseStore.ts`, `rows.ts`, `demoStore.ts`; the unused `cleanNote` is deleted). Seen words: heading "Notes", "No notes for this car.", field "Note", form "Add a note to GBA101", photos "for note on GBA101", "Notes couldn't load.", and a wider hint ("For example: dent on rear door, or back from the panel shop. ..."). Recent activity and a car's History no longer show the old one-line note (`activity.ts`, `History.tsx`): what was written is in the car's Notes, which History already shows. Internal names (`car_notes`, `CarNotes`, `add_car_note`, the `car-note-photos` bucket) stay. The demo store simply stops writing notes on car changes; its sample data never had any, so nothing to migrate (a demo can reseed). Nothing in alerts, emails, the tour, the Key or the legal pages named the feature.
    - **Migration `20261219000000_one_notes.sql`** (applied to live 11 Dec 2026 UTC; pure ASCII; written as one `do` block, so it is one transaction however it is run: the Supabase CLI runs a migration file with no transaction of its own, which refused a plain `lock table` on the live-like copy and would have left a failed run half applied): (1) locks `cars` and `task_log` against writes while it runs; (2) adds `private.carry_note(rego, body, by, at)`, which cleans a note exactly as `add_car_note` does and skips it when that car already has a note with the same text (no execute rights for anyone but its owner); (3) copies every old change note (`task_log` rows `car_saved` and `car_removed` with a note), oldest first, into `car_notes`; (4) redefines `save_car` and `remove_car` with the same signatures and grants, so a note sent to them goes into the car's Notes under the caller at the time of the save, and the log row has no note.
    - **Who and when on a copied note:** the person who typed it (`task_log.staff_id`) at the time they saved it (`task_log.at`). The old note was never anonymous or undated, so there is nothing to invent, and the note reads the same as one they had added in Notes. The admin's (KP's) old notes are **not** copied (item 30). Considered and not done: a "carried over" marker, which would need a new column or text added to their words.
    - **Same text twice:** copied once per car, at its first time. A note equal to one already in that car's Notes is not copied again. Running the copy a second time adds nothing.
    - **Removed cars** keep their notes: a removed car's Notes still show on its History, so its old removal note is copied too.
    - **Old column:** there was no note column on `cars`; the old note lived on the change's `task_log` row, and `task_log.note` also holds why a job moved and the PIN and password entries, so it stays. The old car notes stay on their rows (nothing is deleted) and the app no longer shows them. `p_note` stays on `save_car` and `remove_car` for now; a later migration can drop it once no tab from before can still send it, running the copy again first.
    - **Deploy order: on live, apply the migration before deploying the new build.** In between, the old app keeps working: its Note field still saves, and the note lands in the car's Notes (which the old app shows as Damage notes), not on History. Nothing is lost. **Residual risk:** a car save that had started but not yet written anything when the migration took its locks finishes afterwards with the old code, so its note sits on its log row and is not copied (milliseconds; the later drop migration's re-run picks it up). A note sent this way obeys the 30-a-day cap since `20261219000100` (item 30).
    - **Permissions, compared:** the old field could be written by every role that may change a car (groomer, sales, branch manager, general manager, admin; `save_car` and `remove_car` since Phase 28), and `add_car_note` is open to the same five. Nobody gains or loses the right to write a note. One difference to know: a copied note can now be deleted by a branch manager, general manager or the admin, as every car note can; the old one-line note could not be deleted by anyone.
    - **Lists:** no list (bay list, search, job cards, Ready or Not in a yard) ever showed the old note; "Came back from the panel shop" was only the field's placeholder. Recent activity did quote it on "updated" lines; that quote is dropped rather than replaced by the latest Notes entry (simpler, and the note is one tap away on the car).
    - **Tests:** `YardMap.test.tsx` has a test that fails if a note box comes back on Edit details, Add a car or Move a car here; `CarNotes.test.tsx`, `YardMap.test.tsx`, `rows.test.ts`, `demoStore.test.ts`, `activity.test.ts`, `PhotoThumbs.delete.test.tsx`, `e2e/car-notes.spec.ts` and `e2e/groomers.spec.ts` use the new words. pgTAP: new `supabase/tests/one_notes.test.sql` (the copy, same-text skips, removed cars, invisible-only notes, job-move reasons left alone, a second run adding nothing, `save_car` and `remove_car` putting notes into Notes for every role, `carry_note` closed to everyone), and `everyone_moves_cars.test.sql` now looks for move and removal notes in `car_notes`. **The pgTAP files were not run** (the dev server's test stack images are not pulled); CI's `database` job runs them on the PR.

### Bay on a map (11 Dec 2026)
29. **Mini map Bay picker** (Karlos: the Bay drop-down was hard to read, "make that like a mini map selector"). On a car's form (Edit details, and Add a car in an empty bay) the Bay is now its choice in words ("Moorhouse, fence, bay 1" or "Not in a yard") and a **Choose on a map** button (`BayField.tsx`, used by `CarPanel` in `YardMap.tsx`, so both forms share it). It opens a popup over the car pop-up (`Drawer` with the new `picker` look: wider, and almost the whole screen on a phone) holding the same drawn yard as the Map page (`BayMap` with a `choose` prop; no second map). Tapping a free bay chooses it, closes the picker and shows it in the form; the form still saves only on its own Save, through the same hidden `place` field the drop-down used. "Move a car here" picks a car, not a bay, so it is unchanged.
    - **Rules:** a bay is choosable when it is free or this car's own (`bayState` in `lib/slots.ts`; the same rule the drop-down had, no swapping). A bay with another car is greyed, `aria-disabled`, named "<yard>, <bay>, taken by <rego>", and a tap, Enter or Space does nothing. Free bays are named "Moorhouse, row 1, bay 5, free"; the car's own "..., this car's bay" and it carries the picked ring when the picker opens. The database keeps the last word.
    - **Yards:** two or more yards get tabs ("Yard to choose a bay in"), starting on the car's yard. **Not in a yard** is a button.
    - **Keyboard and screen readers:** the drawn map keeps its arrow, Home, End, Enter and Space keys (its hint says "chooses a free bay"), and the picker has **Choose from a list**, the old drop-down (free bays and the car's own, plus Not in a yard). Escape closes only the picker (the native dialog on top), focus returns to Choose on a map; scroll is held by the dialogs (`overscroll-behavior: contain`).
    - **Phone:** see item 32 (a full-height sheet since the review).
    - **Tests:** `BayField.test.tsx` (new), `YardMap.test.tsx`, `e2e/bay-picker.spec.ts` (new: move a car through the mini map and see it on the main map), `e2e/groomers.spec.ts`.

### Review fixes (11 Dec 2026)
30. **Notes review (security):**
    - **Admin's old notes stay put** (reversed by item 35: they are now copied). Since `20261215000000_admin_actions_hidden.sql` the admin's `task_log` rows are readable by an admin only, while every car note is read by all staff, so copying them would have shown them to everyone. `20261219000000`'s copy now has `and l.staff_id <> all (private.admin_ids())`, the same "admin" the `task_log` rule uses (logins whose role is admin now). Those notes stay on their log rows, untouched. Changed in the file itself: the test copy had no old notes, so what it already holds is the same; the function bodies are unchanged. Its header also now carries the quiet-time note, the pre-apply counts and a fuller rollback (notes sent through `p_note` after it exist only in `car_notes` and are left; the `body = note` match misses copied notes whose raw text had invisible characters or non-breaking spaces at either end; delete copied notes that gained photos only after collecting their storage paths, as `delete_car_note` does).
    - **Migration `20261219000100_car_note_cap_on_save.sql`** (one `do` block): a note through `p_note` on `save_car` or `remove_car` now obeys the same rules as `add_car_note`: notes must be working (`private.check_car_notes_on()`) and 30 a person a yard day, with the same words ("That's 30 car notes for today. You can add more tomorrow.", P0001). The cap's lock, count and refusal moved word for word into one private helper, `private.check_car_note_cap(uuid)` (no execute rights for anyone), which `add_car_note` (same place in its order, so no behaviour change), `save_car` and `remove_car` call. **Over the cap the whole save or removal is refused**, not just the note: simpler and honest, and only an app from before the deploy sends a note there. A save with no note is never limited. Everything else in both functions is as in `20261219000000`. It also revokes execute on `save_car` and `remove_car` from `service_role` (and `public` and `anon`, which had none); no Edge Function or script calls them that way. Rollback in its header.
    - **pgTAP `one_notes.test.sql`:** the `task_log` note count is 8 (it said 6; the setup has 3 on ONG001, the invisible-only one on ONG002, ONGGONE, the reassigned job-move reason, Manny's and the admin's), `car_notes` after the copy was 4 (it is 5 since item 35), the zero-width character is written `U&'\200B'`, and the "at the time of the save" check now looks for the row only that path writes (Sal, ONG002, "Wheel  alignment due") at exactly the save's time. New: the admin's old note is not copied and is still on its log row (item 35 now checks it is copied); the 31st note in a day through `save_car` and `remove_car` is refused with the cap words and changes nothing; `add_car_note` is refused at the cap too; a save with no note still works; `service_role`, `anon` and `public` can't execute either function and `authenticated` still can. Not run here (the dev server's test stack images are not pulled); CI's `database` job runs it.
31. **Test copy script (`scripts/livelike.sh`):** `refresh` no longer falls back to a full reset when a migration fails: it stops with the migration's own error, says the data was left alone and that `reset` starts clean, and exits non-zero. Whether to load made-up data is decided by the database (are there staff rows?), not by the logins file; a first `refresh` on an empty copy still loads it. `refresh` and `status` end with `staff: <n>`; with no staff they say so plainly and exit non-zero. Every guard is unchanged. No test harness for the shell script; checked by hand on the dev server with the script's functions sourced and its database and CLI calls stubbed (seeded with a failing migration: stops, no reset; seeded with a passing one: no reset; no staff or no staff table: loads data; database unreadable: stops, nothing changed), then a real `status` and `refresh phase-30`.
32. **Bay picker on a phone:** under 640px wide the picker is a full-height sheet (`Drawer` `picker` look, `index.css`), its content a column, and the drawn yard takes all the height left after the heading, tabs, hint and controls (`BayMap` `tall` drops its fixed shape on a phone and grows). The zoom buttons sit in a row under the drawing instead of over its corner, so at the default fit they cover no bay (the same row the main map uses on a short landscape phone). "Choose from a list" and "Not in a yard" stack full width, each at least 44px. Desktop is unchanged. **Honest size:** on a 390 by 844 screen the sheet is 836px tall and the map 470px (it was about 190px), but the sample Moorhouse yard is wider than it is tall, so the fit is set by the width and bays are still about 27 by 45px (narrow side under 44px); the extra height is empty ground above and below the yard. Zoom (+ or pinch) and Choose from a list remain the precise routes. A taller yard would gain; making a wide yard's bays bigger would mean turning the drawing or opening zoomed in, which is Karlos's call. Test: `e2e/bay-picker.spec.ts` (phone only).

### Karlos's test of the copy (11 Dec 2026, later)
33. **Calendar timeline on an empty day** (Karlos: "Why is there no timeline on the right side?"). **Cause:** the timeline was never drawn on a day with nothing booked. `Calendar.tsx` showed only "Nothing booked for this day." when the picked day had no jobs, and `DayTimeline` drew "By the hour" only when at least one job had a time. The Calendar opens on today, and booked jobs are for later days, so the day it opens on is almost always empty: no hours, no Now line, just one line of text in a box on the right. This was so from the day the timeline was built (`d19a8ce`); no later commit in this phase broke or moved it (the 8 am change only changed the first hour). Seen at 1280 and 1440 on a demo build of `f267773`, as Tracy and as Eyad: today showed the one line; a day with a booked job showed the hours beside the month. **Fix:** the hours (8 am to 5 pm rows, stretching for a job or the Now line outside them) are always drawn, under "Nothing booked for this day." when the day is empty, with the Now line on today, for every role that can open the Calendar. Beside the month at 1024px and wider, under it on a phone, as before. Tests: `Calendar.test.tsx` (an empty day has the hours and, today, the Now line) and `e2e/calendar.spec.ts` (a manager opening the Calendar with nothing booked sees the hours and the Now line beside the month on a laptop, under it on a phone).
34. **Car colours softer and the same everywhere** (Karlos: "the red color... does seem a little too bright", and a blue car on the Office not matching the map). `CAR_PAINT_MIX` is now **46** (was 55). 46 is the lowest whole number at which every softened car still holds its outline against the lot at 3:1: Silver on the dark lot (Light theme) is the limit, 3.02:1 at 46 and 2.93:1 at 45, so the asked-for 40 to 45 would fail the existing outline test. Going lower would need the map outline picked from the softened colour rather than the raw paint (not done). Red on the dark lot is now #64121f (was #74111f at 55). `CarIcon` (Office job cards, My jobs, the bay list, rego search, the move-car picker, the Map's Ready and Not in a yard lists, the car pop-up header) fills the body and wheel hubs with the same `softPaint`, mixed with `--lot-slab` like the map, not with the card, so the colour is the same in a theme; there is no raw-paint path left (the Colour drop-down on the car form only lists names). On a card the icon is carried by its ink outline: page ink on a white card is 17.5:1 (Light) and 15.1:1 (Dark, light ink on the dark card). The fill against the card is at worst 3.79:1 (White car, Light: #7d8489 on white) and 4.79:1 (Black car, Dark: #848889 on the dark surface), so even the palest car reads as a grey car on its card, not as an empty outline. **Choice for Karlos to judge:** a white or silver car now looks mid-grey in Light theme, both on the map and as an icon, because it is mixed with the dark lot.
35. **The admin's old notes are carried across too** (Karlos, 11 Dec 2026: "Just carry the notes across"; he is the admin and accepts it). The security review's exclusion in `20261219000000`'s copy (`and l.staff_id <> all (private.admin_ids())`) is removed; that one line in step 3 is the only change to the migration's code (its header and step 3 comments say so, and the pre-apply count no longer leaves the admin out). **The admin's old one-line notes become readable by all staff in the car's Notes,** shown the way the admin's notes are always shown to others (named "Office" by `car_notes_for`). They also stay on their admin-only log rows. The same-text rule applies to them like anyone's: if the same text was already on that car (from an earlier log row or an existing note), the admin's is skipped, and if the admin's came first, a later identical note by someone else is skipped. `20261219000100` is unchanged, and neither migration uses `private.admin_ids()` now, so that check is gone from the live list above. The test copy already has this migration applied and its copy found no old notes, so its data is unaffected. pgTAP `one_notes.test.sql`: ONG003's Notes are now "Scratch on bonnet" by Gus (12-05 01:00, from before) then "Office only remark" by Karlos (12-06 02:00; Manny's same-text "Scratch on bonnet" at 12-06 01:00 is still skipped); "Office only remark" is in Notes once, under the admin, at 12-06 02:00, and still on its log row (1); the `task_log` note count stays 8; `car_notes` on ONG% after the copy is 5 (was 4) and stays 5 after the second run. CI's `database` job is the first run of the new numbers.

### Karlos's screenshots (11 Dec 2026, later still)
36. **Calendar hours open at 8 am and show 5 pm without scrolling** (Karlos saw it start at 11 am). **Cause:** `DayTimeline` sat in a box capped at `max-h-85` (340px) and on open scrolled to the first job or the Now line, so on today the 8 to 10 am rows were scrolled off the top (ten rows of 48px are 480px). **Fix:** the 8 am to 5 pm rows are drawn in full with no inner scroll (the box grows). Only a job or the Now line outside those hours, which stretches the range, brings back the capped, scrolling box, and then it opens at the first job or Now as before. `DayTimeline` is used only by the Calendar; the Office "Today so far" chart is a different component (`chartRange.ts`) with its own 8 am to 6 pm range and was not changed. Tests: `Calendar.test.tsx` (first row is 8 am, no scroll box; a 7:30 pm job gives the scroll box) and `e2e/calendar.spec.ts` (first row 8 am, 5 pm visible, scrollTop 0, nothing to scroll).
37. **Lighter car icons** (Karlos: the small icons looked too dark on white cards). The icons no longer mix the paint with the dark lot. `softIconPaint` in `src/lib/paint.ts` is `softPaint` (same `CAR_PAINT_MIX`, 46) mixed into `--color-line` (`#d7e0e3` Light, `#24343d` Dark), so a blue car is a light blue tint on a white card and a soft deep blue on a dark one. `--color-surface` itself would turn a White car white on a white card (and a Black car black-on-black in Dark with no tone of its own), so the border colour is used: it is the nearest token that is a step away from the card. The ink outline stays and carries the shape. **The map is unchanged** (`LotBays`, still `softPaint` into `--lot-slab`, with its outline-contrast tests). Tests: `paint.test.ts` (icon string, never the lot; no fill is the card's own colour; red is softer than raw red), `CarIcon.test.tsx`. Numbers are in the PR notes.

## Phase 30 done (12 Dec 2026)
- **Merged** in PR #53 as merge commit `44f9cb1`. GitHub `check` and `database` were green; the red `Vercel` check is the Hobby-plan block, not a build failure.
- **Live migrations**, applied through the Supabase connector with Karlos's OK, in this order. Each file's text was compared with git by MD5 and byte count on the live database first. They ran mid-morning NZ time, not at a quiet time (Karlos approved all three together); migration 2 took its locks first try.
  1. `20261218000000_revoke_service_role_save_yard_layout.sql` (428 bytes, MD5 `6157177fd83efbd8df6268ee3b062ee2`), recorded on live as version `20261211213338`, name `revoke_service_role_save_yard_layout`.
  2. `20261219000000_one_notes.sql` (10335 bytes, MD5 `4a3e6900d328042f48f2cf80d52a8f4e`), live version `20261211213517`, name `one_notes`.
  3. `20261219000100_car_note_cap_on_save.sql` (8151 bytes, MD5 `0dfbb117eda50338bf3a44edf9bb30bc`), live version `20261211213547`, name `car_note_cap_on_save` (30 seconds after the second).
- **Before:** live history ended at `everyone_moves_cars`; the touched functions and `car_notes` were owned by `postgres` (the applying role); `private.car_notes_on()` was true; there were 0 old change notes on `task_log` and 0 `car_notes`, so nothing was carried across. The live function bodies were not compared with the repo before being replaced.
- **After:** `car_notes` still 0; `private.carry_note` and `private.check_car_note_cap` exist with no grants beyond the owner; `authenticated` can execute `save_car`, `remove_car`, `add_car_note` and `save_yard_layout`; `anon` and `service_role` cannot.
- **No Edge Function changed** in Phases 30 or 31, so none was redeployed.
- **Production deploy:** `dpl_8MX1VzV57MvkTMwBPtyCrJwFFeJ4` of `main` at `c7d5fc6` (see `phase-31.md`). Rollback: promote the Phase 29 deployment `dpl_HwTydmXe7LEsbKV5fb1UAjSapfJ4`.
- **Next:** Phase 32, the design refresh, in `phase-32.md`.
