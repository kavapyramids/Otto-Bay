# Handoff: Phase 1 (core rules and demo data)

Written 20 Nov 2026. Read `CLAUDE.md` and `docs/plan.md` first. The plan is the source of truth; this file says which part of it Phase 1 covers and where things stand.

## Goal
At the end of Phase 1, **the task rules work and are tested, and the app runs on built-in demo data**. The dashboards come in Phase 2. This phase is the plan's build steps 1 to 3 (Saturday).

## Where things stand (20 Nov)
- **Done (step 1, mostly):**
  - Vite + React 19 + TS 7 + Tailwind 4 + React Router 8 + date-fns + lucide-react + Vitest are set up.
  - Routes exist (`/`, `/office`, `/groomer`), but the pages are stubs.
  - `src/lib/time.ts` has a test.
  - CI is in `.github/workflows/ci.yml`.
  - The old demo is in `legacy/index.html`.
  - `.claude-flow/` and `.swarm/` are gitignored.
- **Not committed yet:** everything above is uncommitted on `main`. CLAUDE.md says to work on a branch, so start by making a branch, e.g. `phase-1-core-rules`. Ask Karlos before committing or pushing.
- **Other sessions may be installing packages or editing in this folder.** Check `git status` and `package.json` before changing shared files, and don't overwrite their work.

## Supabase (created, empty)
- Project **groomers-bay**, ref `cfrrgqjdmtpgoapztesl`, region **Sydney (ap-southeast-2)**, in the "K&P Enterprise" org, free plan.
- The URL and publishable key are in `.env.local` (gitignored); the variable names are in `.env.example`.
- **No tables yet.** The schema is build step 7 (Phase 3), so don't build it in Phase 1.
- The Vercel team is "KP Enterprise" (Hobby). No Vercel project exists yet; that's step 8.

## Phase 1 tasks

### 1. Finish setup
- Check that `npm run test`, `npm run typecheck` and `npm run build` all pass.
- Add Playwright and Testing Library only if they're not already installed by another session.
- Footer reads "© 2026 KP Enterprise".

### 2. Core rules, written test-first (`src/domain/`)
Write the tests first and see them fail, then write the code.
- **`queue.ts`: the sort order.** It never interrupts the current task. Rules, in order:
  1. Priority: High, then Medium (or blank), then Low.
  2. Asker's rank: GM RJ (3), then manager Tracy (2), then sales (1).
  3. Tasks with a Start by or Done by time come before tasks without one, earliest first.
  4. Otherwise, oldest first.

  The plan's examples are test cases: RJ High beats Tracy High; Rosie High beats RJ Medium; for two sales Medium tasks, 2pm beats 4pm, which beats one with no time.
- **The one-job lock.** If the groomer has a task in progress, a new task goes to the queue, or the asker logs "sorted it myself". Finishing pulls the top of the sorted queue.
- **`urgency.ts`: the colour and countdown.** Time never changes the order. Thresholds go in one settings object:

  | Time left | Colour |
  |---|---|
  | More than 60 min | White |
  | 30 to 60 min | Yellow |
  | 0 to 30 min | Orange |
  | Overdue | Red |

  Tasks with no time show "waiting X min" and stay white.
- **`permissions.ts`: who can do what.**
  - Office (sales, manager, GM) create tasks.
  - Only the groomer starts and finishes tasks, and edits or moves cars.
  - Anyone can cancel their own queued task.
  - Tracy and RJ can cancel any task.
- **Finishing.** Finishing takes an optional note and an optional "flag a problem" tick.

### 3. Demo data layer (`src/data/`)
- **One data interface with an in-browser demo version.** Use localStorage, with a reset function. Phase 3 adds the Supabase version behind the same interface, so build only the one implementation now.
- **Seed data:**
  - Groomer: **Eyad**.
  - Sales: **Rosie, Martin, Tama, Kiz, Jean**.
  - Manager: **Tracy**.
  - GM: **RJ**.
- **Yards:** **Main** (display yard at the CBD dealership), **Moorhouse** and **St David St**. Use stand-in layouts (reuse the slot-ID idea from `legacy/index.html`); real sizes are still to come from Karlos.
- **Sample cars:** a handful, with made-up regos only.
- Task types are:
  - Groom car
  - Move to main yard
  - Move to storage yard
  - Drop off for work
  - Airport pickup
  - Customer pickup prep
  - Other

## Done when
- [ ] `npm run test`, `npm run typecheck` and `npm run build` pass, and CI would be green.
- [ ] Sort, lock, urgency and permission rules each have tests covering the plan's examples.
- [ ] The demo data loads, and reset restores it.
- [ ] Work is on a branch; Karlos has been asked before committing or pushing.
- [ ] A short "Phase 1 done" note is added at the bottom of this file, listing anything left over for Phase 2.

## Not in Phase 1
Dashboards UI (Phase 2), Supabase schema, logins and live updates (Phase 3), Vercel deploy (Phase 3), pitch polish (Phase 4).

## Questions to raise with Karlos if they come up
- Yard sizes (still pending).
- The organisation name on Supabase is "K&P Enterprise", while elsewhere it's "KP Enterprise". The app uses "KP Enterprise" until he says otherwise.

## Phase 1 done (20 Nov 2026)
Branch `phase-1-core-rules`, made from `setup/v0.2-scaffold`. **Nothing is committed yet**; waiting on Karlos.

**Correction to "Where things stand":** the setup was already committed (`1ab9e66`) on `setup/v0.2-scaffold`, not left uncommitted on `main`. `main` is still v0.1.0, so a PR from `phase-1-core-rules` into `main` brings both the setup and Phase 1.

### What was built
- `src/domain/`: `types.ts`, `queue.ts` (sort, one-job lock, start, finish, cancel), `urgency.ts` (colour and clock, thresholds in `URGENCY_SETTINGS`), `permissions.ts`, each with a test written first. `fixtures.ts` is a test helper.
- `src/data/`: `store.ts` (the one async `DataStore` interface), `demoStore.ts` (localStorage version with `reset()`), `seed.ts` (8 staff, 3 yards with stand-in slots, 6 cars with made-up regos, no tasks).
- Playwright 1.65.1 with a Chromium smoke test (`npm run test:e2e`, runs its own dev server on port 5180). The footer reads "© 2026 KP Enterprise".
- Checks: 50 unit tests, typecheck, lint, build and the e2e smoke test all pass.

### Calls made where the plan was silent (easy to change)
- A task with both times sorts and warns by the **earlier** of Start by and Done by.
- Colour edges: exactly 60 min left is yellow, exactly 30 is orange, and exactly 0 is orange (red only once past due).
- "Now" is the task in progress or, if none, the top of the queue waiting for Start. Finishing doesn't start the next task by itself.
- "I'll sort it myself" creates no task, only a `sorted_myself` log entry.
- Tracy and RJ can cancel queued or in-progress tasks, but not finished ones. The groomer can't cancel.
- Blank finish notes are stored as no note.

### Left for Phase 2
- **Testing Library** isn't installed yet. Add it with the first component test.
- **Playwright:** add a phone profile and the full "office creates a task, Eyad finishes it" run once the dashboards exist. CI doesn't run e2e yet (it needs a `npx playwright install --with-deps chromium` step).
- **"Done today"** (done tasks finished today) isn't written yet. It's a one-line filter for the groomer dashboard.
- **Demo store:** state is per browser, with no updates between tabs or devices. Add a `storage` event listener if two tabs need to update each other in the demo; Supabase Realtime covers devices in Phase 3.
- **Reset button:** `reset()` exists; the RJ-only button is still to do (plan step 9).
- **Coverage:** no coverage tool is installed; the core rules are tested, full coverage is after the pitch (plan risk table).
- Still open: real yard sizes, and "K&P Enterprise" (Supabase org) vs "KP Enterprise".

## Brand (added 20 Nov, apply from Phase 2)
The brand kit is done. The dashboards must use it. Read **`docs/brand/brand-guide.md`** first; it's the rulebook for colours, type, logo use and wording.
- **Source of truth:** the Claude Design system "Groomers Bay" (https://claude.ai/artifact/6NdVgmihx61pWHdLkcoscu). `docs/brand/` holds copies: `brand-guide.md` and `tokens.json`. If the two ever differ, the design system wins.
- **Logos** are in `public/brand/`:
  - `groomers-bay-logo.svg`: header on light backgrounds.
  - `groomers-bay-logo-reversed.svg`: on the `asphalt` header.
  - `groomers-bay-mark.svg`: favicon and app icon.
  - `groomers-bay-mark-ink.svg`: next to red elements.

  Use the files as they are; don't recolour or redraw them.
- **Colours:** the Miles Toyota palette. Turn `docs/brand/tokens.json` into Tailwind 4 theme variables (`@theme` in `src/index.css`), with light and dark values. Key tokens:
  - `red` #EB0A1E and `asphalt` #1D1D1B.
  - `ink`, `ink-muted`, `surface`, `surface-alt` and `line`.
  - `free` for Free.
  - `soon`, `close`, `red-text` and `soon-tint`, `close-tint`, `overdue-tint` for the time warning. These match `URGENCY_SETTINGS`: white, then yellow, orange and red.
- **Type:** load from Google Fonts in `index.html`:
  - Barlow Semi Condensed 600/700 (`display`): titles and the current task.
  - Barlow 400/600 (`sans`): body text.
  - IBM Plex Mono 500/600 (`mono`): regos and countdowns. Regos are always upper case.
- **Shape:**
  - `radius-sm` 4px on buttons, inputs and rego plates; `radius-md` 8px on cards; pills for status and priority chips.
  - Cards get 1px `line` borders, not shadows.
  - lucide icons at 20px.
- **Header:**
  - The Groomers Bay logo, with "Miles Toyota CBD" as plain small `ink-muted` text beside it.
  - **Never use the Toyota emblem, the Toyota wordmark or the Miles logo.**
- **Wording:** follow the voice table in the guide. Examples:
  - "Eyad is free"
  - "Eyad is on a job. Add this to his queue, or sort it yourself?"
  - "8 min overdue"
  - "Nothing waiting. Nice."

  NZ spelling, no exclamation marks, no em dashes.
- **Favicon:** swap the Vite default for `/brand/groomers-bay-mark.svg` in `index.html`.
