# Handoff: Phase 9 (touch-ups: a clearer, friendlier design)

**Status: in progress.** Written 21 Nov 2026 and refreshed the same day, after Phase 8 merged ([PR #11](https://github.com/kavapyramids/Groomers-Bay/pull/11)) and went live.

## What Phase 8 changed (for this phase's design)
- **More than one groomer** (Eyad and Charlie in the sample data). The office board's status line is one row per groomer, plus "N jobs waiting for Any groomer".
- **The job form has a "For" picker** (a groomer, or Any groomer). Queued cards show who a job is for; In progress cards show who's on it.
- **Tracy and RJ** get "Put back in queue" and "Give to another groomer" on In progress cards, and a **Groomers panel** (add and hide) below the task board. For managers, the office page now holds: status rows, job form, four board columns, Groomers panel, Ready cars and the yard maps. That's the clutter to fix.
- **The groomer's dashboard:** Now, Up next (Any groomer jobs first, with "I'm on it"), Done today, then the yard maps.
- **Reports** has a By groomer table. **History** has a Groomer filter and car notes.

## Carried over from Phase 8
- `scripts/check-live.mjs`: the test-car fix (first commit on this branch).
- `e2e/history.spec.ts`: the "filters narrow the list" test counted rows before the filtered list had loaded and failed CI once. Fix the wait.
- Done cards on the office board don't name the groomer. Decide in the chosen direction.

Read these first:
- `CLAUDE.md`;
- the "Phase 8 done" note;
- `docs/brand/brand-guide.md` and `docs/brand/tokens.json`.

Every phase is a feature build-out.

## Karlos's choices (21 Nov 2026)
Mock-ups: https://claude.ai/artifact/7jF2hVh4zVnE3bmY2MUYA6 (private). Critique: `docs/handoffs/phase-9-critique.md`.
- **Direction: A, the board by groomer**, with all of A's design choices (Karlos, 21 Nov). The mock-up was saved at `docs/design/phase-9-directions.html` (deleted in Phase 17; it loaded Google Fonts and named the first client): Direction A is built, see the app. From B, only these:
  - **the job chart** (one line per job by rego, pale for the wait and dark for the job, with a Now line). It is hidden by default and drops down when "Today so far" at the top of the Office dashboard is clicked;
  - **icons on the tabs**;
  - **the bottom tab bar on phones**, with Send a job floating above it.
- **Not from B:** the "who's doing what" cards, jobs grouped by stage, the mini map on the Now card, the status switch at the top of the groomer's page (A keeps it in the name button), History as a nav tab.
- **History:** a recent-activity panel on the right of the Office dashboard, with a link to the full History page.
- **Phones:** a tab bar along the bottom, with Send a job floating above it.
- **Groomer tab:** dropped for managers and sales. Groomers get My jobs.

## Goal
Make Groomers Bay easy to understand for someone opening it for the first time. The rules and features stay the same; this phase is about layout, navigation, visuals and wording. By the end:
- the **Office dashboard** is calm, not cluttered;
- the **yard map** has its own tab;
- **progress and efficiency** are easy to see at a glance;
- every screen follows the brand guide.

## What Karlos said (21 Nov 2026)
- The design feels basic, and the functions are "kind of everywhere": hard to follow for a new user.
- The **Office dashboard** is cluttered, with too many things happening at once. Ideas:
  - collapse parts of it;
  - more visuals;
  - more data on progress and efficiency.
- The **map is good**, but give it **its own tab in the nav bar**.
- **History "probably on the right side".** Confirm what this means with Karlos at the start of the phase:
  - (a) History as a panel on the right of the Office dashboard, showing recent activity;
  - (b) the History tab placed at the right-hand end of the nav;
  - (c) something else.
- **Use every design skill and plugin available.** Karlos may install more design skills before this phase: check for new ones at the start (`find-skills`, the skills list).

## How we work
- Branch `phase-9-touch-ups`, with one PR. The loop rules in `docs/handoffs/loop-phases-8-11.md` apply: stop before any push or PR with a full breakdown.
- **Design before code:**
  1. Critique what's there.
  2. Show Karlos two directions.
  3. Build the one he picks.

  Don't restyle screens before he's chosen.

## Phase 9 tasks

### 1. Critique the current app (no code changes)
- **Screenshots:** take them of every page as each role (sales, Tracy, RJ, a groomer) at 375px and on a laptop, in light and dark mode. Use the Playwright e2e setup or the built-in browser against `npm run dev` in demo mode.
- **Run the design reviews:**
  - `design:design-critique`;
  - `ui-ux-pro-max`;
  - `zizi-skills:information-architecture`;
  - `design:accessibility-review` (or the `a11y-architect` agent);
  - `design:ux-copy` for wording.
- **Write up the findings** as a short list: what's confusing, what's crowded, what's hard to find, and what's missing for a first-time user.

### 2. Two design directions (stop for Karlos)
- **Make two directions** for the new layout:
  - the nav, with the Map tab and wherever History goes;
  - the Office dashboard;
  - the groomer's dashboard.

  Show them as a private artifact, as mock-ups at phone and laptop sizes, using the real brand tokens and sample data.
- **Each direction answers:**
  - What does the office see first?
  - What is collapsed, and when does it open?
  - Where do the progress and efficiency visuals sit?
  - How does a new user find "send a job", "where is this car" and "what's the groomer doing"?
- **Stop and ask Karlos** (and Eyad, through him) to pick one, or mix them. Update this handoff with the choice before building.

### 3. Navigation
- **Map tab:** a new **Map** tab (route `/yards`) holds the yard maps and the Ready cars list. Remove them from the bottom of the Office dashboard.
  - Links to a bay (from task cards, search and History) open `/yards` with that car picked.
  - `/yards/edit` stays where it is, linked from the Map tab for Tracy and RJ.
- **Order:** the tabs stay in an order that makes sense for each role (the groomer sees their dashboard first). History goes where Karlos chose in task 2.
- **Phone:** no sideways scrolling at 375px (see the Phase 7 tab-wrap fix). Consider a bottom tab bar on phones if the chosen direction calls for it.

### 4. Office dashboard: calm by default
- **At the top, a short summary:**
  - each groomer's status (Phase 8);
  - jobs waiting;
  - jobs done today;
  - anything overdue or flagged.
- **Collapsible sections** for the board columns (In progress, Queued, Done today, Flagged):
  - open the ones that need attention by default;
  - remember each person's choice on that device, in `localStorage`, wrapped so it never breaks the page.
- **"Send a job"** is one clear, always-visible button, not a form in the middle of the page.
- **Empty states and first-run hints** say what each section is for, in the brand voice.

### 5. Progress and efficiency visuals
- **Today, at a glance:**
  - jobs done vs waiting;
  - average wait and job time so far;
  - on-time rate (finished before Done by);
  - per groomer: jobs done and current job.
- **Reports page:** apply the same visual style there.
- **The maths:** comes from `src/domain/reports.ts` (extend it test-first). No new database queries.
- **Charts:**
  - use the `dataviz` skill for the chart rules and colours, mapped onto the brand tokens;
  - keep the CSS/SVG bars the Reports page already uses;
  - add no chart library unless it clearly earns its place.

### 6. The rest of the app
- **Every page:** apply the chosen direction (groomer dashboard, History, Reports, Staff, Change PIN, yard editor), with consistent headings, spacing, buttons and cards.
- **Wording:** a pass with `design:ux-copy` and the brand voice, short and plain.
- **Accessibility:** focus order, labels, contrast in both themes, and tap targets at least 44px on phones.

### 7. Checks and docs
- **Tests:**
  - update the e2e tests for the new nav and the Map tab;
  - add one e2e test for the collapsed Office dashboard;
  - re-run the critique screenshots and attach before/after pairs to the PR.
- **Browser check:** run `browser-qa` or `click-path-audit` on the main flows:
  - send a job;
  - find a car;
  - start and finish a job;
  - add a groomer.
- **Docs:**
  - README screenshots and "What Groomers Bay does";
  - CHANGELOG;
  - CLAUDE.md's Layout and Stack lines if routes or dependencies change;
  - the brand guide, if the direction adds new patterns.

## Design skills to use
- **Reviews:** `design:design-critique`, `ui-ux-pro-max`, `design:accessibility-review`, `design:ux-copy`, `zizi-skills:information-architecture`, `zizi-skills:design-guide`.
- **Building:**
  - `agent-skills:frontend-ui-engineering` and `zizi-skills:frontend`;
  - `ui-styling` and `design-system`;
  - `dataviz` for charts;
  - `brand` with `docs/brand/brand-guide.md`;
  - the `artifact-design` skill for the mock-ups.
- **Checking:** `browser-qa`, `click-path-audit`, `webapp-testing`.
- **Added by Karlos, 21 Nov 2026:** the front-end design skills are installed (`frontend-design:frontend-design` and `example-skills:frontend-design`). Use them for the two design directions and the new office and groomer dashboards.
- **Later:** any other design skills Karlos adds before the phase starts.

## Done when
- [ ] Karlos picked a direction, and it's written into this file.
- [ ] The Map tab exists, and the Office dashboard no longer holds the maps.
- [ ] The Office dashboard opens calm: a summary at the top, collapsible sections, and one "Send a job" button.
- [ ] Today's progress and efficiency visuals show on the Office dashboard, from tested maths in `reports.ts`.
- [ ] Every page follows the chosen direction and the brand guide at 375px and on a laptop, in light and dark mode.
- [ ] All checks pass and CI is green.
- [ ] One PR, `PR #<n> - Phase 9: Clearer layout, Map tab and progress at a glance`, or whatever accurately describes it.
- [ ] A "Phase 9 done" note at the bottom of this file.

## Not in Phase 9
- New rules or database changes, unless the chosen design needs a small one. Ask first.
- Profile and account (Phase 10).
- Security audit (Phase 11).

## Phase 9 done

Built on branch `phase-9-touch-ups`, 21 Nov 2026. A layout and navigation rebuild: no rule, database or Edge Function changes, so after the merge there is only the production deploy.

### Done
- **Critique and directions (tasks 1 and 2):** `docs/handoffs/phase-9-critique.md`, and two directions in a mock-up (deleted in Phase 17). Karlos chose A, with B's job chart, tab icons and phone tab bar ("Karlos's choices" above).
- **Navigation (task 3):** a Map tab (`/yards`) with the yard maps and Ready cars; tabs by role with icons; a name menu in the header (Switch person, Change PIN, and a groomer's shift status); a bottom tab bar on phones. History is reached from "All history".
- **Office (task 4):** a Send a job button that opens the job form in a slide-in panel; one column per groomer plus Any groomer; Done today, Flagged and Groomers as folded sections that remember each person's choice; Recent activity on the right; Cancel behind a "more" button.
- **Progress (task 5):** "Today so far" (jobs done, on the go and waiting, average wait and job time, on time), with the job chart by number plate as a drop-down. The maths is in `src/domain/reports.ts`, tested.
- **The rest (task 6):** My jobs for groomers (Now, Your day, Up next, Done today folded), Reports in neutral ink with every groomer listed, one page head across pages, "job" not "task", and "Hide" for groomers on the Staff page.
- **Accessibility:** one focus ring, 44px tap targets on phones, heading order, status messages announced, errors shown inside the panel, a name menu that works on iOS Safari, and three tokens darkened for contrast (form field borders, and the soon and close text in light mode).
- **Checks:** 358 unit tests, 53 e2e runs (1 phone-only skip), typecheck, lint (0 errors) and build pass. A code review and an accessibility review by agents that didn't write the code found no critical issues; one high (code) and six high (accessibility) findings are fixed, with the medium and low ones.
- **Carried over from Phase 8:** the `check-live.mjs` test-car fix and the flaky History e2e wait.

### After the merge (with Karlos's OK)
1. Production deploy through the Vercel API; check `/`, `/office`, `/groomer`, `/yards` and `/staff`.
2. No migration and no Edge Function deploy. `check-live.mjs` only if wanted (it resets the board).
3. Update the overview page and `session-notes.md`, then Karlos runs `/compact`.

### Not done / later
- Not tested on a real iPhone or Android phone. Once Phase 9 is live, check the bottom tab bar, name menu, Send a job panel and job chart.
- In the Send a job panel on a phone, the fields stop short of the right edge (in line with the close button's column), and the Any groomer status text wraps to two lines. It works; it only looks narrow.
- The five open-item fixes (flaky test, phone job chart, focus after an action, History by day, the For list) were checked by the lead with the tests and screenshots, not by a separate reviewer. The code and accessibility reviews ran before them. Phase 11's audit covers them.

### Merged and live
Merged as [PR #12](https://github.com/kavapyramids/Groomers-Bay/pull/12) on 22 Nov 2026 (merge commit `7f957f4`) and deployed to production through the Vercel API the same day (deployment `dpl_7x5PxZi1s4hUbw15tsTeU8fRKoLu`). `/`, `/office`, `/groomer`, `/yards` and `/staff` load, and the live bundle is the Phase 9 build. CI failed once on the PR: the Office fold test reloaded before the fold's choice was saved. The test now waits for the save.
