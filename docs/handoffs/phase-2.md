# Handoff: Phase 2 (the dashboards and yard maps)

Written 20 Nov 2026. Read these first, in this order: `CLAUDE.md`, `docs/plan.md` (sections 1 and 2), `docs/handoffs/phase-1.md` (especially "Phase 1 done" and "Brand"), and `docs/brand/brand-guide.md`.

## Goal
At the end of Phase 2, **the whole demo works on one device using demo data**:
- someone in the office creates a task;
- Eyad sees it, starts it and finishes it with a note or a flag;
- the office board updates;
- every rego shows where the car is parked.

It all looks like Groomers Bay (the brand kit). This is the plan's build steps 4 to 6 (Sunday). Supabase, real logins and live updates between devices are Phase 3, so don't start them here.

## Before you start
- **Phase 1 must be committed first.** It's on branch `phase-1-core-rules`, uncommitted, waiting for Karlos's OK.
  - Run `git status` and `git log`.
  - If Phase 1 is still uncommitted, stop and ask Karlos to approve that commit before you build on it.
  - Then branch from it: `phase-2-dashboards`.
- Other sessions may be working in this folder. Don't overwrite their changes.
- Confirm `npm run test`, `npm run typecheck` and `npm run build` pass before you change anything.

## What Phase 1 gave you (use it, don't rewrite it)
- **`src/domain/`:**
  - `queueOrder()`, `nowTask()`, `isBusy()`
  - `urgency(task, now)` → `{ colour, label }` (thresholds in `URGENCY_SETTINGS`)
  - `can(staff, action)`, `canCancel(staff, task)`
  - types (`Staff`, `Task`, `Car`, `Yard`, `Slot`, `TASK_TYPES`, `Priority`)
- **`src/data/store.ts`:** the `DataStore` interface: `load`, `createTask` (with the lock choice), `startTask`, `finishTask`, `cancelTask`, `saveCar`, `removeCar`, `reset`. Every write returns the whole new `AppState`.
- **`src/data/demoStore.ts`:** the localStorage version.
- **`src/data/seed.ts`:**
  - staff: Eyad; Rosie, Martin, Tama, Kiz, Jean; Tracy; RJ
  - 3 yards with stand-in slots
  - 6 cars
- **Rules decided in Phase 1:** the "Calls made" list in `phase-1.md`. Example: finishing doesn't auto-start the next task; Eyad taps Start.

Pages must only call the `DataStore` interface, never `demoStore` directly, so Phase 3 can swap in Supabase without touching the UI.

## Phase 2 tasks

### 1. App shell and brand
- **Brand setup** (from the "Brand" section in `phase-1.md`):
  - Tailwind theme tokens from `docs/brand/tokens.json`, with light and dark values.
  - Google Fonts: Barlow Semi Condensed, Barlow, IBM Plex Mono.
  - Favicon `/brand/groomers-bay-mark.svg`.
- **Header:**
  - The logo, with "Miles Toyota CBD" as plain text beside it.
  - Who you're signed in as.
  - Office / Groomer tabs.
- **Demo sign-in:**
  - The Home page lists the 8 staff to pick from, grouped as Groomer, Office (sales), Managers.
  - The choice is remembered in localStorage.
  - The groomer lands on `/groomer`; everyone else lands on `/office`.
  - A "Switch person" link stays in the header so the pitch can flip views on one device.
  - Phase 3 replaces this with real logins, so keep it to one small component.
- **One small React context or hook** that loads `AppState` from the store and swaps in the new state after each write. Add no state library.

### 2. Groomer dashboard (`/groomer`, phone-first, check at 375px)
- **Now:** the current or next task, large (display font).
  - Shows: type, rego as a plate (mono, upper case), car make and colour, yard and slot, who asked, priority chip, countdown.
  - The card colour comes from `urgency()`. The countdown re-renders every 30 s.
- **Buttons:** **Start**, then **Finish**. Finish opens a small dialog:
  - an optional note;
  - a "Flag a problem" tick (e.g. "car not where the map says");
  - a Done button.
- **Up next:** the rest of `queueOrder()`, as compact cards with the urgency colour and countdown.
- **Done today:** tasks finished since local midnight, newest first. (Phase 1 left this one-line filter for you.)
- **Yards:** tap a task's location to open that yard's map with the car highlighted.

### 3. Office dashboard (`/office`, desktop-first, must still work on a phone)
- **Groomer status:** Eyad **Free**, **Busy** (on what) or **Off**, plus a queued count. Always show the word as well as the colour.
- **New task form:**
  - **Type:** `TASK_TYPES`.
  - **Rego:** pick from cars in the yards, or type one.
  - **Details.**
  - **Priority:** optional (Low, Medium, High); blank means Medium.
  - **Time:** optional Start by or Done by. Use `<input type="time">` for today; add no date-picker library.
- **The lock:** if Eyad is busy, the form shows the brand-voice prompt with two buttons:
  > Eyad is on a job. Add this to his queue, or sort it yourself?

  - **Add to queue**
  - **I'll sort it myself**
- **Task board:** In progress / Queued (in `queueOrder()` order, the same order Eyad sees) / Done today / Flagged.
  - Show a Cancel button only where `canCancel()` allows.
  - Flagged tasks show the note.
- **Yards:** view-only maps.

### 4. Yard maps (`src/components/YardMap.tsx`)
- **Tabs:** Main, Moorhouse, St David St.
- **Bays** are drawn from `slots` with the brand bay style: `line` outlines, filled with the car's paint colour when taken.
- **Tapping a car** shows its rego, make, colour and location (e.g. "Moorhouse, row 2, bay 4").
- **Groomer only:** add, edit, move (including to another yard) and remove cars. Check with `can(staff, 'editCars')`.
- **Fits a 375px screen** without the page scrolling sideways. This was a bug in v0.1.0; scroll inside the map only if you must.
- **Rego links:** any rego shown on a task links to its spot on the map.

### 5. Demo reset and tests
- **Reset demo data** button, shown to RJ only (plan step 9).
- **Testing Library** (`@testing-library/react`): add one component test each for:
  - the lock prompt;
  - the Finish dialog.
- **Playwright e2e:** one run of the full flow:
  1. Rosie creates a task.
  2. Switch to Eyad.
  3. Start, then finish with a flag.
  4. The office board shows it done and flagged.

  Add a phone-size profile for the groomer steps.
- **CI:** if it's simple, add the `npx playwright install --with-deps chromium` step to `.github/workflows/ci.yml` so CI runs e2e too.

## Wording (from the brand voice; use these exact phrases where they fit)

| Moment | Text |
|---|---|
| Free | Eyad is free |
| Busy | Eyad is on: Groom PLQ219 |
| Task sent | Sent to Eyad. It's next in his queue. |
| Finish dialog | Done. Anything to add? (optional) |
| Flag | Flag a problem |
| Empty queue | Nothing waiting. Nice. |
| Countdown | Due in 25 min · 8 min overdue · Waiting 45 min |

NZ spelling, no exclamation marks, no em dashes. Never use the Toyota emblem, the Toyota wordmark or the Miles logo.

## Done when
- [ ] Office creates a task, Eyad starts and finishes it with a note or flag, and the board updates: all on one device via "Switch person".
- [ ] Queue order on both dashboards matches `queueOrder()`; card colours and countdowns match `urgency()`.
- [ ] The lock prompt works (queue or sort it myself), and "sorted it myself" is logged.
- [ ] All three yard maps render, regos link to them, only Eyad can edit cars, and nothing scrolls sideways at 375px.
- [ ] Brand applied: tokens, fonts, logo, favicon, wording. Light and dark mode both readable.
- [ ] `npm run test`, `npm run typecheck`, `npm run build` and `npm run test:e2e` pass.
- [ ] Work is on `phase-2-dashboards`; Karlos has been asked before committing or pushing.
- [ ] A short "Phase 2 done" note is added at the bottom of this file, with screenshots or notes on anything left for Phase 3.

## Not in Phase 2
- Supabase tables, real logins, row-level security and live updates between devices (Phase 3).
- Vercel deploy (Phase 3).
- The demo script and pitch polish (Phase 4).
- Reports, notifications and app store builds (after the pitch).

## Still open with Karlos
- Real yard sizes: keep the stand-in layouts until he sends them.
- "K&P Enterprise" (Supabase org) vs "KP Enterprise". Use KP Enterprise until he says otherwise.

## Phase 2 done (20 Nov 2026)
Branch `phase-2-dashboards`, made from `phase-1-core-rules` (Phase 1 was already committed as `a9787b4`, plus the brand commit `6b28e9c`). **Nothing is committed yet**; waiting on Karlos.

### What was built
- **Brand shell:** tokens from `tokens.json` as Tailwind 4 `@theme` colours with dark values under `prefers-color-scheme`; Barlow Semi Condensed, Barlow and IBM Plex Mono from Google Fonts; favicon is the mark; header has the logo (reversed file in dark mode), "Miles Toyota CBD", who's signed in, "Switch person" and Office / Groomer tabs.
- **`src/state.tsx`:** the one context (`useApp`, `useMe`). It creates the demo store once as a `DataStore`, swaps in the new `AppState` after each write, shows write errors in a banner, ticks every 30 s for countdowns, and reloads when another tab on the same browser changes the demo data (`storage` event).
- **Demo sign-in (`Home.tsx`):** 8 staff in Groomer / Office / Managers groups, remembered per tab in **sessionStorage** (`groomers-bay-person`), not localStorage as this handoff asked: that way an office tab and Eyad's tab can sit side by side without signing each other out, while the task data stays shared. It survives a reload; a brand new tab asks again. Pages other than Home send you back to Home if no one is picked.
- **Groomer dashboard:** Now (big card with urgency stripe), Start then Finish, Finish dialog (`<dialog>`, note plus "Flag a problem"), Up next in `queueOrder()`, Done today (new `doneToday()` in `queue.ts`, with a test), yards. Office staff who open it see it read-only.
- **Office dashboard:** Eyad's status ("Eyad is free" in green / "Eyad is on: …" with a red dot) and queued count, the new task form with the lock prompt, the four-column board (Cancel only where `canCancel()` allows), view-only yards, and **Reset demo data** for RJ only (asks to confirm first).
- **Yard maps (`YardMap.tsx`):** Main / Moorhouse / St David St tabs, an SVG scaled to the screen so nothing scrolls sideways, bays filled with the car's paint colour, dashed outlines for empty bays. Tapping shows the car and where it is (`lib/slots.ts`: "Moorhouse, row 2, bay 4", with a test). Eyad gets a form to add, edit, move (any free bay in any yard, or "Not in a yard") and remove cars. Which yard and bay are picked lives in the URL (`?yard=`, `?car=`, `?slot=`), so every rego plate and location on a task card links straight to its bay.
- **Tests:** Testing Library + happy-dom (jsdom has no `dialog.showModal()`): lock prompt (3 tests) and Finish dialog (2 tests). Playwright now runs every spec on desktop and at 375px; `e2e/flow.spec.ts` is the full flow (Rosie sends, Eyad starts, Rosie hits the lock and queues a second, Eyad finishes with a note and flag, the board shows it done and flagged) and checks there's no sideways scroll at each step. CI installs Chromium and runs e2e.
- **Code review** (react-reviewer agent): no critical or high issues. Fixed from its medium findings: the Finish dialog shows its own errors and closes if the task is cancelled or finished from another tab; a double tap sends one write, not two; a failed first load shows the error instead of "Loading…" forever; focus moves to "Add to queue" when the lock prompt appears; the yard picker uses plain toggle buttons instead of half a tab pattern; a yard with no bays says so instead of drawing a broken map; map labels went from 9 to 11.
- **Checks:** 59 unit tests, typecheck, lint, build and 4 e2e runs all pass. Checked by hand in the browser at 375px in light and dark mode, and on desktop.

### Calls made where the plan was silent (easy to change)
- **No "Off" status.** Nothing in the data says Eyad is off, so the office sees Free or Busy only.
- **Countdowns are capitalised on screen** ("Due in 25 min", "Waiting 45 min"); the domain still returns lower case, so the Phase 1 tests didn't change.
- **"Task sent" wording** depends on where it lands: "It's up now." (Eyad free), "It's next in his queue.", or "It's number 3 in his queue." "I'll sort it myself" shows "Logged: you're sorting it yourself."
- **Times are today only:** `<input type="time">` plus a Done by / Start by choice. No date picker.
- **Flagged column** lists every flagged task, not just today's, so problems don't drop off at midnight. Reset clears them.
- **Typed regos** that aren't in a yard show as a plate with no map link.
- **`act()` now returns the new state** (or null on error) instead of true/false, so the office can say where a task landed.
- This session previewed on port 5181 so it didn't clash with another session's dev server on 5173; `.claude/launch.json` is back to how it was.

### Left for Phase 3
- **Supabase `DataStore`:** build it against `src/data/store.ts` and swap it in at `defaultStore()` in `src/state.tsx`; no page imports `demoStore`.
- **Real logins:** replace `Home.tsx` and the `groomers-bay-person` key with Supabase Auth; keep `useMe()` as the one way pages get the current person.
- **Live updates between devices:** Supabase Realtime. Today only tabs in the same browser update each other.
- **"Off" status:** needs a field in the schema (for example an on-shift flag for the groomer).
- **No log viewer:** "sorted it myself" and every other action is in `AppState.log`, but no screen shows it yet.
- **Small bays on the Main map at 375px:** the map scales down to fit, so bays are about 22px tall (under a comfortable touch size) and labels are small; tapping a bay shows the full details. Revisit once the real yard sizes are in (bigger bays, or a map that scrolls inside its own box).
- **CI e2e** hasn't run on GitHub yet (nothing pushed).
- **Lint:** two harmless `only-export-components` warnings on `src/state.tsx` (context and hooks in one file).
- Still open: real yard sizes, and "K&P Enterprise" (Supabase org) vs "KP Enterprise".
