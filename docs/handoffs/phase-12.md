# Handoff: Phase 12 (ready for the iPad trial)

**Status: final.** Written 26 Nov 2026 from Karlos's answers that day. The loop rules are in `docs/handoffs/loop-phases-12-19.md`.

## Goal
**Eyad trials Groomers Bay on an iPad on Friday 27 Nov 2026**, on the live site, alone, as a groomer. Eyad adds Add to Home Screen, lays out the real yards and moves real cars on the map all day. If the first site approves, the other staff join later. Phase 12 has to be merged and live on the night of 26 Nov.

**Done when:** on an iPad (and a phone) the Map tab fills the screen with the whole yard visible, zooms in and out and never scrolls sideways; only Moorhouse and St David St exist; a groomer can lay out a yard; a groomer lands on the Map after signing in; and the live board is empty and ready for Eyad.

## How we work
- Branch `phase-12-trial-ready`, cut from `docs-phase-11-live`, one PR. The loop rules apply.
- Speed matters tonight: run slices A and B in parallel worktrees, then C. Reviewers: `code-reviewer`, plus `database-reviewer` and `security-reviewer` for slice A's SQL.

## Decisions (Karlos, 26 Nov 2026)
- **No Main yard.** Only Moorhouse and St David St. The job type "Move to main yard" goes too, and **nothing replaces it**.
- **The map gets the whole tab** and shows everything at once, fitted to the device. Zoom in and out; never a sideways scroll. "Land on the map": the Map tab opens on the drawn map (not the list), and **a groomer lands on the Map after signing in**.
- **Groomers can edit yard layouts** for the trial, so Eyad can set up the real yards. Karlos reviews this rule again later.
- **Sample data stays on the pitch site** (`groomers-bay-pitch-q7m4x`, demo mode in the browser). On live, the sample jobs, cars and history are deleted before Friday.
- Feedback, the admin login, the calendar and photos are later phases (see the loop file).

## Slices

### A. Two yards, and groomers edit layouts (database and rules; opus)
- **New migration** `20261202000000_two_yards.sql` (must sort after `20261201000000`; not written to run twice):
  - Delete the `main` yard with its sections and bays. Any car still in it is moved out of the yards (`yard_id` and `slot` null) rather than deleted, so it can't take real data with it. On live the sample data is deleted separately (post-merge step 3).
  - "Move to main yard": Postgres can't drop an enum value easily, so keep the value in the type, change existing rows to `Move to storage yard`, and refuse it in every write function that takes a job type (`create_task`, the edit function, anything else that inserts or updates `tasks.type`) with a written `P0001` refusal (see CLAUDE.md, "Error messages shown to people"). A check constraint is fine if it is the shortest correct way.
  - `save_yard_layout`: allow `groomer` as well as `manager` and `gm`. Keep every other check.
  - `reset_demo`: its sample data must no longer use the Main yard or the dropped job type. Move the five Main cars into free Moorhouse or St David St bays and change the dropped jobs to another type, keeping the story readable.
  - New functions get no execute rights by default; grant what each needs.
- **App rules:** `canEditYards` allows groomers (`src/domain/permissions.ts`, test first in `yards.test.ts`); the dropped job type leaves `src/domain/types.ts` and every picker; `src/data/database.types.ts` follows the database.
- **Sample data in the app:** `src/data/seed.ts` loses the Main yard and the dropped job type and stays in step with `reset_demo` (a test checks this). The demo store (`demoStore.ts`) lets a groomer save a layout.
- **Everything else that names Main:** e2e specs (`yard-editor`, `yard-list`, `flow`, `groomers` and any other), `scripts/check-live.mjs`, `README.md`, `docs/plan.md`.
- **Prove it** on the local Supabase stack (`supabase start`): the migration applies cleanly on top of the others, a groomer can save a layout, sales can't, the dropped type is refused, `reset_demo` still works.

### B. The map fills the tab and zooms (UI; sonnet)
- **`src/components/BayMap.tsx`:** drop the forced phone minimum width (`--map-min`, `MIN_BAY_PX`) and the "swipe sideways" hint. The drawn map fits its box in both directions, so the whole yard is visible on load.
- **Zoom and pan without a new library:** pinch and drag on touch, the mouse wheel and drag on a computer, and **+ / − / Fit** buttons (44px, labelled). Zoom changes the SVG `viewBox` (or a transform on its group), never the page: the page itself must not zoom or scroll sideways. Clamp between Fit and about 4× so a bay is comfortably tappable when zoomed in. A tap on a bay still opens it; a drag must not count as a tap.
- **The Map tab is the map:** it fills the space under the header (above the phone tab bar) and the car details open over the map as a panel or sheet, closeable, instead of pushing the map down. Picking a bay can still zoom or pan it into view.
- **Map first on every device:** the List / Map toggle (`YardMap.tsx`) defaults to Map; the list stays one tap away and still works for the screen-reader and keyboard path.
- **Groomers land on the Map:** `src/pages/Home.tsx` sends a groomer to `/yards` instead of `/groomer`. My jobs stays a tab.
- Keep the existing labels (`<Yard> yard map`, `<Yard> yard bays`), the map key, Enter and Space on a bay, and light and dark mode.
- Unit tests for the zoom maths (clamping, fit) in `src/lib/` and a Playwright check that the Map page has no sideways scroll at 375px, 820px (iPad portrait) and 1180px (iPad landscape).

### C. iPad and Home Screen pass (sonnet, after A and B)
- Check **Map, My jobs, the job card actions, Profile and the yard editor** at 820 by 1180 and 1180 by 820 in light and dark mode: no sideways scroll, tap targets at least 44px, no text cut off, the keyboard doesn't hide the field being typed in, safe areas (notch and Home bar) respected in Home Screen mode.
- `public/manifest.webmanifest`: add a maskable icon (from the existing brand icon, with padding) and set `orientation` to `any`.
- `index.html`: check the iOS status bar style works in light and dark.
- **Reload in Home Screen mode:** an iOS Home Screen app has no reload button. Add a "Reload" item to the name menu (`Header.tsx`) only if the board can get stale; Realtime keeps it current, so check before adding.
- The yard editor (`YardEditor.tsx`) must be usable on the iPad now that Eyad uses it.

## Not in Phase 12
Feedback, the admin login, the calendar, car photos, car icons, native apps, and the Phase 11 leftovers. See the loop file.

## Post-merge live steps (each waits for Karlos's OK, in this order)
1. **Compare live's migration history with the repo** (live uses different version numbers) before applying anything.
2. **Apply** `20261202000000_two_yards.sql` through the Supabase MCP.
3. **Delete the sample data on live:** every job, job photo (rows and storage files), job history row and car. Keep staff, staff history, settings and the two yards' layouts (Eyad replaces them). Count rows before and after; this can't be undone.
4. **Production deploy** of `main` through the Vercel API as `kavapyramids`. Check `/`, `/office`, `/groomer` and `/yards` load.
5. **Demo mode on live:** recommend **off** (`update private.settings set demo_mode = false;`), so "Reset demo data" can't wipe Eyad's real cars and `check-live.mjs` can't run. Pitches use the pitch site. Karlos decides at this stop.
6. **Redeploy the pitch site** at the new `main` so it drops the Main yard too.
7. **For Eyad, before the trial:** open the live site on the iPad in Safari, Share, Add to Home Screen, open it from the Home Screen and sign in there (Home Screen apps keep their own sign-in). Then lay out Moorhouse and St David St in the yard editor and add the cars. Only Eyad signs in, so the yard address isn't trusted yet: PIN-only sign-in uses the shared budget, and work email plus PIN always works.

## Phase 12 done (26 Nov 2026)
Built on `phase-12-trial-ready` by three workers, reviewed by the lead, a database reviewer and a code reviewer.
- **A, two yards** (`ba43774`): migration `20261202000000_two_yards.sql` (Main yard deleted, its cars left "Not in a yard"; "Move to main yard" kept in the enum but refused by a trigger with a P0001 message, old jobs moved to "Move to storage yard"; `save_yard_layout` allows groomers; `seed_cars` and `seed_tasks` without Main). Proved on the local stack. Database review: safe to apply, nothing critical or high.
- **B, the map** (`92c4880`, fixes `37eaf41`): fills the tab, zoom and pan by viewBox (`src/lib/mapZoom.ts`), bottom sheet for the car, Map first, groomers land on `/yards`. Code review found 3 medium and 3 low, all fixed: zoom reset on a yard switch, a deep-linked bay centred after the box is measured (and on rotation), Escape no longer loses a half-typed form, the drag flag and lost pointers, an unmeasured box. Real touch tests added (pinch, drag, tap).
- **C, iPad and Home Screen** (`77b4201`): 44px targets on touch screens, header safe area, room above the bays for the zoom buttons, maskable icons, orientation any. No Reload item: the board reloads on every change and on return to the app.
- **Decisions by the lead:** the List / Map toggle shows on every device (Map is the default); a plain mouse wheel zooms the map (like most map sites); the status bar style is `default` (a translucent bar would hide light-mode text); the enum value stays and a trigger refuses it (a check constraint's error code would never reach the screen).
- **To check on Eyad's iPad:** the status bar in dark mode, and a tap straight after dragging the map (Chromium's test browser ignored that first tap; a real iPad may not).
