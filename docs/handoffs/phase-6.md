# Handoff: Phase 6 (yard layout editor, job photos and job history)

Written 21 Nov 2026. Read these first: `CLAUDE.md` (deploy and PR rules), `docs/plan.md`, the "Phase 5 done" note in `docs/handoffs/phase-5.md`, and `docs/brand/brand-guide.md`. Every phase is a feature build-out: no pitch, demo script or story work.

## Goal
By the end of Phase 6:
- **the yards match the real yards**, and can be changed in the app without a developer;
- **Eyad can attach photos** to a job when he finishes or flags it;
- **everyone can look back through past jobs**, including any car's history.

## How we work
- Pull `main` and branch `phase-6-yards-photos-history`, with one PR into `main`.
- **PR title:** `PR #<number> - Phase 6: <what it does>`.
- **PR description:** the 7 sections from CLAUDE.md.
- **After Karlos merges:** deploy production through the Vercel API as signed in as `kavapyramids` (CLAUDE.md), then check `/`, `/office`, `/groomer` and `/reports`.
- Ask before migrations, dashboard changes, deploys, pushes and the PR. Rules go in `src/domain/` test-first; database changes go in new migrations with role checks inside SECURITY DEFINER functions (`search_path = ''`, EXECUTE revoked from public and anon). No PINs or keys anywhere.
- **Demo mode must keep working** for every feature: same rules, with the localStorage version of any new data.

## Where things stand (checked 21 Nov)
- PRs #1 to #7 are merged. **Production runs Phase 5** (the `a65ebcb` deploy is READY).
- **Checks on a clean copy of `main`:** 153 unit tests, typecheck and build pass, and 12 e2e runs (desktop and phone) pass.
- **Live pages:** `/`, `/office`, `/groomer`, `/reports`, the manifest and `sw.js` all return 200.
- **Security headers are live:** CSP, HSTS, X-Frame-Options DENY, nosniff, Referrer-Policy, Permissions-Policy. No CSP errors in the console on the office board.
- **Supabase advisors:** only the expected warnings (10 role-checked functions callable by signed-in users, and leaked-password protection off).
- **Slots today:** `slots (yard_id, code, x, y, vertical)`, with layouts hand-written in `seed.ts` and the seed migration. `cars` points at `(yard_id, slot)`.

## Phase 6 tasks

### 0. Fixes first
Do the leftovers from Phase 4, plus anything listed under "Review findings" at the bottom of this file:
- return focus to the card after Save or Back in the edit form;
- page the log beyond the latest 500 rows if reports or history need older entries (task 3 does).

### 1. Yard layout editor
- **Who:** only the branch manager (Tracy) and the general manager (RJ) can edit yard layouts. This was decided by Karlos on 21 Nov. Everyone else, Eyad included, sees the maps read-only.
- **Where:** a "Yards" settings page (`/yards/edit`), linked from the yard map for managers.
- **What you can do:**
  - Rename a yard.
  - Add, rename and remove **sections**: a group of bays such as "Left fence" or "Middle rows", with:
    - a number of rows and bays per row;
    - which way the cars face (gate, left, right);
    - where the section sits on the map.
  - Add or remove single bays.
  - See a live preview that matches the real map.
- **Rules (in `src/domain/yards.ts`, tested):**
  - You can't remove a bay that has a car in it. The editor says "Move GBA202 out of bay M1-2 first".
  - Bay codes stay unique within a yard.
  - Changes save as one batch, so the map never shows half a layout.
- **Database:** a `save_yard_layout` function for managers only, in one transaction. Keep `slots` as the table the map reads, and add a `sections` table only if it makes editing simpler. Log it with a new `yard_edited` action.
- **Real sizes:** once Karlos sends the real yard sizes, enter them through the editor, not in code. Until then, the stand-in layouts stay.
- **Phone:** the editor is desktop-first but must not break at 375px. The map itself must stay tappable on a phone, with bays at least 40px; let the map scroll inside its own box for big yards.

### 2. Photos on jobs
- **When:** when Eyad finishes or flags a job, he can add up to 3 photos, from the camera or the gallery, with an `<input type="file" accept="image/*" capture="environment">`.
- **Before upload:** resize and compress photos in the browser (about 1600px long edge, JPEG about 0.8), and strip location data.
- **Storage:**
  - a **private** Supabase Storage bucket `job-photos`;
  - a `task_photos` table: task id, path, uploaded by, uploaded at.
  - Only staff can read photos, through signed URLs; only the groomer can upload; nobody can delete except Tracy and RJ.
  - Add storage policies to match, and put the bucket policy in a migration.
- **Where photos show:**
  - thumbnails on the task card in Done today and Flagged, and on the reports page's recent flags;
  - tap a thumbnail to see it full size.
- **Demo mode:** keep photos in memory or IndexedDB for the session only, and show "Photos aren't saved in demo mode".
- **CSP:** add the Supabase storage URL to `img-src` in `vercel.json`, and check the live site still has no CSP errors.

### 3. Job history
- **Where:** a "History" page (`/history`) for everyone.
- **What it shows:** every finished, cancelled and "sorted it myself" job, newest first.
- **Filters:**
  - date range;
  - job type;
  - who asked;
  - rego;
  - flagged only.

  Filters live in the URL, so a filtered view can be shared.
- **Car history:**
  - from search results and the yard map, "History" opens that rego's past jobs and status changes;
  - shows when it was last groomed, and how many times this month.
- **Export:** Tracy and RJ can download the filtered list as CSV, generated in the browser. Add no library.
- **Data:** keep it fast. Load history in pages from Supabase (newest first, 50 at a time) instead of all at once. All filtering rules go in a tested helper.

### 4. Polish and docs
- **Check every new screen** at 375px and on a laptop, in light and dark mode, against the brand guide. Use brand-voice wording, e.g. "No jobs match these filters."
- **README:** add the three features. **CHANGELOG:** add an entry under Unreleased.

## Done when
- [ ] Tracy and RJ can change a yard's layout in the app. Others can't, and the database refuses them too. Bays with cars can't be removed, and the map updates live on other devices.
- [ ] Eyad can attach up to 3 photos when finishing or flagging. Photos are private and only visible to signed-in staff, and they show on cards, flags and reports.
- [ ] `/history` lists past jobs with working filters, car history opens from search and the map, and managers can export CSV.
- [ ] Demo mode works for all three.
- [ ] `npm run test`, `npm run typecheck`, `npm run lint`, `npm run build` and `npm run test:e2e` pass. New e2e steps cover the layout editor and history filters. CI is green.
- [ ] `check-live.mjs` covers the new role rules (a salesperson can't save a layout, can't upload a photo).
- [ ] One PR, `PR #<n> - Phase 6: Yard layout editor, job photos and job history`, or whatever accurately describes it.
- [ ] After Karlos merges: production deployed through the API and checked.
- [ ] A "Phase 6 done" note at the bottom of this file.

## Not in Phase 6
Web Push, staff and PIN management, and the security work for real data (Phase 7). More groomers or branches, and app store builds (later).

## Review findings (from the Phase 4 and 5 review, 21 Nov)
The verdict was **approve**: no critical or high issues.
- **Checked and fine:**
  - every new SQL function is role-checked, with `search_path` set and grants right;
  - the report maths, including empty data;
  - who hears which alert, no self-alerts, no HTML injection;
  - `sw.js` does no caching;
  - the CSP allows Supabase REST, auth and wss, and Google Fonts;
  - car status rules, search, and demo matching live.

Do these in task 0. Items b and e were decided by Karlos on 21 Nov:

| # | Severity | Problem | Fix |
|---|---|---|---|
| a | Medium | **A one-tap priority bump can quietly undo someone else's edit.** `update_task` overwrites all five fields from the client's possibly stale copy (`OfficeDashboard.tsx`, `onPick`; `20261122000200_edit_and_shift.sql:33-36`). | Add `p_expected_edited_at` to `update_task` and raise "Someone just changed this job. Check it and try again." if it doesn't match. Mirror it in the demo store, with a test. |
| b | Decided | **Who can read report data.** Karlos decided on 21 Nov that managers see every job on the board, and the job board stays shared with all staff. So no database lock is needed for report data. | Keep `/reports` as a managers-only page. In the Phase 4 note, reword its done-when to: "the page is managers-only; job data is shared on the board". |
| c | Low | **Report day and hour boundaries use the device's timezone, not NZ** (`reports.ts:37-40`, `:63`). | Use `@date-fns/tz` with `Pacific/Auckland` for Today, This week and the by-hour chart, with a test. |
| d | Low | **The "sorted it myself" count can come out low for This week**, because only the latest 500 log rows load (`supabaseStore.ts:34`). | Covered by paging the log (task 0 and task 3). |
| e | Decided | **On hold until cleaned** (Karlos, 21 Nov). A car stays On hold until Eyad clears it as cleaned; it then turns Ready automatically, so sales can see it's ready. | Check that finishing a Groom job turns On hold (and Needs groom) to Ready, which it does today. Add a **"Cleaned"** button on the car for Eyad, so he can clear it without a job; that sets Ready and logs `car_status`. Only the groomer can clear a car. Show Ready cars clearly to sales: a "Ready cars" count and list on the office board, linking to the map. Test it in `cars.test.ts` and the demo store. |

## Still open with Karlos
- Real yard sizes (enter them through the new editor).
- "K&P Enterprise" vs "KP Enterprise". The app says KP Enterprise.

## Phase 6 done

Built on branch `phase-6-yards-photos-history`, 21 Nov 2026. With Karlos's OK, the yard layout, photos and history migrations (`20261124000100`, `…0200`, `…0300`) are applied to the live project. `check-live.mjs` passes against them, apart from its stale-edit checks. The stale-edit migration (`20261124000000`) goes in at the production deploy, so job edits keep working on production until then; run the full `check-live.mjs` after it.

### Done
- **Task 0, review fixes (test-first):**
  - a: `editTask` and `update_task` refuse a change from an old copy ("Someone just changed this job. Check it and try again."), in the demo store too. The old 6-argument `update_task` stays and asks old pages to refresh;
  - b: Phase 4 done-when reworded (reports are managers-only; job data is shared on the board);
  - c: Done today, report ranges and the by-hour chart use `Pacific/Auckland` (`@date-fns/tz`); unit tests and Playwright run in NZ time;
  - d: the log loads every row from the last 7 days (NZ), page by page;
  - e: "Cleaned" for Eyad (On hold or Needs groom to Ready, logged) and a Ready cars list on the office board;
  - focus goes back to the job's Edit button after Save or Back.
- **Yard layout editor:** `src/domain/yards.ts` with tests, `/yards/edit` for Tracy and RJ, `save_yard_layout`, a `sections` table backfilled from the live slots, live updates on sections, slots and yards. `BayMap` draws both the map and the preview; bays are at least 40px on a phone and a big yard scrolls inside its box.
- **Photos on jobs:** `src/domain/photos.ts` and `src/lib/photos.ts` with tests; camera and gallery buttons in the finish dialog; private `job-photos` bucket with storage policies; `task_photos` and `add_task_photo`; thumbnails on finished and flagged cards and report flags; CSP `img-src` allows `blob:` and the Supabase project.
- **History:** `src/domain/history.ts` with tests; `/history` with URL filters, 50 at a time from the `job_history` view; car history from search and the map; CSV export for managers.
- **Checks:** 210 unit tests; e2e `yard-editor.spec.ts`, `history.spec.ts` and a photo step in `flow.spec.ts` (25 runs, desktop and phone); `check-live.mjs` covers yard and photo role rules and the stale-edit guard.
- **Review:** a database review of the four migrations found no security holes. Its fixes are in: reset keeps layouts, the old-app shim, the photo path rule, the cross-yard guard, indexes and revoked table writes.

### Decisions made
- Real yard sizes aren't in yet; Tracy or RJ enter them in the editor. The name stays "KP Enterprise".
- A `sections` table holds what the editor changes; `slots` stays the table the map and cars read. The fence letter L keeps L-1 codes; other letters number rows (M1-2).
- RJ's live reset keeps the yard layout; a sample car whose bay is gone comes back "Not in a yard". The demo store's reset restores the stand-in layout.
- Two photo buttons ("Take a photo", "Choose from gallery"), because `capture` alone skips the gallery on Android.
- History reads a `security_invoker` view, so staff-only reads still apply.

### Not done / later
- Deleting a photo inside the app (storage already lets only Tracy and RJ delete files).
- Car history says who changed a car's status and when, not the new value (the log doesn't store it).
- Reset leaves photo files in storage after their jobs are cleared.
