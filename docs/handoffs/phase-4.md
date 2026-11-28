# Handoff: Phase 4 (manager reports, editing and shift status)

Written 21 Nov 2026, **rewritten the same day**. Every phase now builds out features. There is no pitch work: no story, demo script or pitch deadline. Read these first: `CLAUDE.md` (deploy and PR rules), `docs/plan.md` (sections 1 and 2), the description of [PR #3](https://github.com/kavapyramids/Groomers-Bay/pull/3), and `docs/brand/brand-guide.md`.

## Goal
By the end of Phase 4:
- **managers have a reports page** showing how the groomer's day and week are going;
- **the office can edit and reprioritise queued jobs**;
- **everyone sees whether Eyad is on shift, on a break or off**;
- the security fixes started earlier in this phase are finished.

Phase 5 (notifications, car status and search) follows straight after.

## Changed from the first version of this handoff
- **Dropped:**
  - all pitch work: the demo script (`docs/pitch/`), the story framing, the run-through and the pitch deadline.
- **Kept:**
  - the production link (done);
  - the Supabase hardening;
  - the offline fallback;
  - polish, for the new screens only.
- **The uncommitted `20261122000100_demo_story.sql` and `seed.ts` changes stay, as sample data.** They give a realistic board after a reset: 11 cars and a few jobs. Extend them so the reports have something to show (task 2).

## How we work
- Branch `phase-4-pitch` (already in use; it's fine to keep the name), with one PR into `main`.
- **PR title:** `PR #<number> - Phase 4: <what it does>`.
- **PR description:** the 7 sections from CLAUDE.md.
- **Production deploys go through the Vercel API**, as signed in as `kavapyramids` (see CLAUDE.md), after Karlos merges and says go.
- Ask Karlos before migrations, dashboard changes, deploys, pushes and the PR. No PINs or keys anywhere.
- New rules go in `src/domain/`, test-first. Database changes go in new migrations, each with role checks inside the function, the same as Phase 3.

## Where things stand (21 Nov)
- **Production is live** at https://groomers-bay.vercel.app (checked: `/groomer` returns 200). It's deployed through the Vercel API as signed in as `kavapyramids`.
- **Uncommitted on `phase-4-pitch`:**
  - `save_car` insert fix (`20261122000000_save_car_insert.sql`);
  - `vercel.json` security headers;
  - sample data (`20261122000100_demo_story.sql`, `seed.ts`, `demoStore`);
  - `check-live.mjs` and CLAUDE.md updates.

  Check `git status` and carry on from there.
- **Schema reminders:**
  - `tasks`: `created_at`, `started_at`, `finished_at`, `created_by`, `priority`, `start_by`, `done_by`, `status`, `flagged`, `finish_note`.
  - `task_log`: `at`, `staff_id`, `action`, `task_id`, `rego`. Actions include `created`, `sorted_myself`, `started`, `finished`, `cancelled`, `car_saved`, `car_removed`.
  - `staff`: `name`, `role`, `rank`.

## Phase 4 tasks

### 1. Finish the hardening already started
- **Apply the `save_car` migration** (after Karlos's OK). Keep the `vercel.json` headers and check that sign-in, live updates and the yard map all still work on the production link.
- **In the Supabase dashboard, with Karlos:**
  - turn off "Allow new users to sign up";
  - lower the sign-in rate limit;
  - turn on CAPTCHA only if it's quick; otherwise note it under "Later".
- **Offline fallback:** write down how to run a demo-data build on the laptop with no internet (`VITE_DATA_SOURCE=demo npm run build`, then `npm run preview`). Put the steps in the README under "Try it locally". No demo script.

### 2. Sample history (makes the reports meaningful)
- **Extend the sample data** so a reset also creates about a week of finished jobs:
  - spread across the five salespeople, Tracy and RJ;
  - a mix of task types and priorities;
  - realistic wait and work times;
  - a couple flagged, and a few "sorted it myself" log entries.
- **Times are relative to the reset**, so the data always looks current.
- **Live and offline match:** change `reset_demo()` / the migration and `seed.ts` together.
- Made-up regos only.

### 3. Manager reports (`/reports`)
- **Who sees it:** Tracy and RJ only, checked with `can()` in `src/domain/permissions.ts`, and in the database if a new function is added. Add a "Reports" tab in the header for them.
- **Date range:** Today / This week / Last 7 days.
- **Headline numbers:**
  - jobs done;
  - average wait (created → started);
  - average job time (started → finished);
  - jobs finished late (finished after `done_by`);
  - flagged;
  - "sorted it myself" count.
- **Breakdowns:**
  - jobs by type;
  - jobs by who asked;
  - jobs by hour of the day (when the rush hits).

  Simple bar charts in brand colours. Use CSS or SVG bars; add no chart library unless it saves real effort.
- **Recent flags:** a list with their notes and links to the car on the map.
- **The maths:** all calculations live in one pure, tested function (`src/domain/reports.ts`) that works on the `tasks` and `log` already in `AppState`, so demo and live give the same numbers. No new database queries are needed unless the data gets large.
- **Wording** follows the brand voice: "Average wait 12 min", not "Mean latency".

### 4. Edit and reprioritise queued jobs
- **Edit a queued job:**
  - the person who asked, Tracy or RJ can change its details, rego, priority and Start by / Done by time;
  - jobs in progress or finished can't be edited.
- **Bump priority:** Tracy and RJ can set any queued job's priority from the task board with one tap.
- **Rules:**
  - live in `src/domain/` with tests (`canEdit()`);
  - are enforced again in a new `update_task` database function, which writes a new `edited` log action;
  - the queue re-sorts straight away for everyone.
- **UI:**
  - reuse `TaskForm` in an edit mode;
  - an "Edited" marker on the card;
  - the brand voice for messages, e.g. "Updated. It's now 2nd in Eyad's queue."

### 5. Eyad's shift status
- **Eyad sets On shift, On break or Off** from his dashboard header. Only the groomer can change his own status. Add a new column (`staff.shift_status`) and a `set_shift_status` function.
- **What the office sees:**
  - **"Eyad is off"** or **"Eyad is on a break"** instead of "free".
  - Jobs can still be queued.
  - The lock prompt says: "Eyad is on a break. Add this to his queue, or sort it yourself?"
- **Rules:** the queue and lock rules don't otherwise change. Status is information, not a block.
- **Demo store:** add the same field so offline mode matches.

### 6. Polish (new screens only) and docs
- **Check the reports page, edit mode and shift status** at 375px and on a laptop, in light and dark mode, against the brand guide.
- **README:** remove the pitch wording ("built in phases for a pitch", "Demo script and pitch polish", "After the pitch", "the pitch build plan") so the roadmap lists feature phases only, and add the three features to "What Groomers Bay does", and update the roadmap (Phase 4 In progress, Phase 5 Next).
- **CHANGELOG:** add an entry under Unreleased.

## Done when
- [ ] `save_car` migration applied, headers live, sign-ups off, rate limit lowered (Karlos confirms the dashboard parts).
- [ ] A reset produces a week of sample history in both live and demo mode.
- [ ] Tracy and RJ see `/reports` with correct numbers (tested in `reports.test.ts`). The page is managers-only; job data is shared on the board. (Reworded 21 Nov in Phase 6: Karlos decided all staff share the job board, so the database doesn't lock report data.)
- [ ] Queued jobs can be edited and reprioritised by the right people only, the change is logged, and the queue re-sorts live on other devices.
- [ ] Shift status shows on the office board and changes the wording, live on other devices.
- [ ] `npm run test`, `npm run typecheck`, `npm run lint`, `npm run build` and `npm run test:e2e` pass. One new e2e step covers editing a job. CI is green.
- [ ] One PR, `PR #<n> - Phase 4: Manager reports, job editing, shift status and security fixes`, or whatever accurately describes what was built.
- [ ] After Karlos merges: production deployed through the API, and `/`, `/office`, `/groomer` and `/reports` checked.
- [ ] A "Phase 4 done" note at the bottom of this file.

## Not in Phase 4
- Notifications, and car status and search (Phase 5).
- More groomers or branches, app store builds, bundle splitting (later phases).

## Later (write these down, don't do them now)
- Rotate the PINs or delete the demo logins.
- Vercel Pro and Supabase Pro if a trial starts.
- The IP and ownership email from the first site.
- Before real regos go in: private Realtime channels (DELETE events reach signed-out listeners), and CAPTCHA if not done.
- Delete the `.claude/worktrees/phase-3-supabase` worktree (it has local copies of `.env.local` and the PIN file).

## Still open with Karlos
- Real yard sizes.
- "K&P Enterprise" vs "KP Enterprise". The app says KP Enterprise.

## Phase 4 done

Built in [PR #6](https://github.com/kavapyramids/Groomers-Bay/pull/6), 22 Nov 2026.

### Done
- **Reports** at `/reports` for Tracy and RJ. The maths is in `src/domain/reports.ts`, with tests.
- **Editing queued jobs:** edit mode in `TaskForm`, and Tracy and RJ get one-tap priority. The rules are in `canEdit()` and `editTask()`, and the database checks them again in `update_task`, which logs `edited`.
- **Eyad's shift status:** On shift, On break or Off, through `staff.shift_status` and `set_shift_status`. The office sees the matching wording and question.
- **Sample data:** a reset sets up 11 cars and a week of jobs, the same in live and demo mode, with a test that checks the SQL against `seed.ts`.
- **Hardening:**
  - the `save_car` plain insert, plus a clear message when two moves race for one bay;
  - `vercel.json` security headers;
  - sign-ups turned off in Supabase by Karlos.
- **Migrations** `20261122000000`, `000100` and `000200` are applied to the live project with Karlos's OK, and `check-live.mjs` passes against it.
- **Offline steps** are in the README. The README has no pitch wording, and the CHANGELOG is updated.
- **Production deploys** go through the Vercel API after each merge (written in CLAUDE.md).

### Left for later
- Lower the sign-in rate limit in the Supabase dashboard (Authentication, Rate Limits). CAPTCHA needs a Turnstile key and a sign-in code change.
- Return focus to the card after Save or Back in the edit form.
- The live board loads the latest 500 log rows; page it if "sorted it myself" counts ever need more.
- Check the security headers on the production link after the merge deploy: sign-in, live updates and the yard map.
- Still open: real yard sizes; "K&P Enterprise" vs "KP Enterprise".
