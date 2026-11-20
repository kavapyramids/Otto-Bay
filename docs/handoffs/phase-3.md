# Handoff: Phase 3 (Supabase, real logins, live updates, Vercel)

Written 20 Nov 2026. Read these first, in this order: `CLAUDE.md`, `docs/plan.md` (sections 1, 2 and 4), the "Phase 2 done" notes at the bottom of `docs/handoffs/phase-2.md`, and `docs/brand/brand-guide.md` (for any new screens, like sign-in).

## Goal
At the end of Phase 3 the pitch runs on **a real link on real phones**:
- each person signs in as themselves;
- the data lives in Supabase;
- when Rosie sends a task on her laptop, it appears on Eyad's phone within a couple of seconds, without a refresh;
- the app is deployed on Vercel.

This is the plan's build steps 7 and 8 (Monday). The demo script and pitch polish are Phase 4.

## How we work from now on (one branch and one PR per phase)
1. Start from an up-to-date `main`.
2. Make the phase branch.
3. Build, test and push.
4. Open **one pull request into `main`**.
5. CI must be green, and the PR gets a review (a review agent at least).
6. Karlos merges.

The next phase starts only after the merge. Never commit to `main` directly. Ask Karlos before pushing, merging or doing anything live (database changes, deploys).

### Pull request title and description (required)
- **Title format:** `PR #<number> - Phase <n>: <what this PR does, in plain words>`.
  - GitHub gives the number when the PR is opened, so open it, read the number, then set the title with `gh pr edit <number> --title "..."`.
  - The PR number won't match the phase number (Phase 3 will be about PR #4), so always use the real one.
  - Example: `PR #4 - Phase 3: Supabase database, PIN logins, live updates and Vercel deploy`.
  - Use a plain hyphen, not an em dash.
- **The title must describe what actually changed in this PR**, not just "Phase 3". Someone reading only the PR list should know what it adds.
- **Description sections, in this order:**
  1. **Summary:** 2 or 3 sentences in plain English that Eyad could read: what someone can now do that they couldn't before.
  2. **What's in this PR:** grouped by area (database, logins, app, deploy), with file paths.
  3. **Decisions made:** calls where the plan was silent, and why.
  4. **How to test it:** steps a reviewer can follow, including on a phone.
  5. **Checks:** test, typecheck, lint, build and e2e results, with a "CI green" box.
  6. **Not in this PR / next:** what's left for the next phase.
  7. **Screenshots:** for anything visible. Phone and desktop where it matters.
- **Never include** PINs, keys, `.env` values or real customer data.

## Before you start
- **Phase 1 and Phase 2 must be merged into `main` first.** They're open as stacked PRs:
  - [#1](https://github.com/kavapyramids/Groomers-Bay/pull/1): `phase-1-core-rules` into `main`. Merge this first.
  - [#2](https://github.com/kavapyramids/Groomers-Bay/pull/2): `phase-2-dashboards` into `phase-1-core-rules`. After #1 merges, point #2 at `main` (GitHub does this when the Phase 1 branch is deleted), check CI, then merge.

  If they aren't both merged, stop and ask Karlos.
- Then: `git switch main && git pull`, and branch `phase-3-supabase`.
- Confirm `npm run test`, `npm run typecheck`, `npm run build` and `npm run test:e2e` pass before changing anything.
- Other sessions may be working in this folder. Don't overwrite their changes.

## Accounts (already set up)
- **Supabase:**
  - Project **groomers-bay**, ref `cfrrgqjdmtpgoapztesl`, Sydney (`ap-southeast-2`), org "K&P Enterprise", free plan.
  - **Empty: no tables yet** (checked 20 Nov).
  - The URL and publishable key are in `.env.local` as `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`.
  - The Supabase MCP connector is available for migrations, SQL, advisors and type generation.
- **Vercel:**
  - Team "KP Enterprise" (`team_DvDaQNx3wSmvODTPxr3WWF7Z`), Hobby plan.
  - **No project yet** (checked 20 Nov).
  - The Vercel MCP connector is available.
- **Free plan catch:** the Supabase project pauses after a week with no use. Open the app the day before the pitch.

## Phase 3 tasks

### 1. Fixes from the Phase 2 review (do these first, test-first, in the demo store)

| # | Fix | Where |
|---|---|---|
| a | Adding a car whose rego already exists must fail with "Rego already exists". Editing or moving an existing car stays allowed. | `demoStore.saveCar` and the yard form |
| b | `createTask` must return the new task's id, so "number N in his queue" doesn't rely on the new task being last in the list (Supabase gives no order guarantee). | `store.ts`, `OfficeDashboard.tsx:~28` |
| c | Add `subscribe(onChange): () => void` to `DataStore`. The demo store implements it with the `storage` event, filtered to its own key, with a `.catch` on reload. `state.tsx` uses `subscribe` instead of listening to `window` directly. | `store.ts`, `demoStore.ts`, `state.tsx:~49` |
| d | Overdue by seconds must show red, not "due in 0 min" orange. Compare in milliseconds or use `Math.floor`. | `urgency.ts`, `lib/time.ts` |
| e | A time entered that's already past today (e.g. 00:30 typed at 11pm) rolls to tomorrow, with a small "tomorrow" label on the card. | `TaskForm.tsx` (`todayAt`) |
| f | Office status while a task waits for Eyad to tap Start: "Eyad has 1 job waiting to start", not "Eyad is free". | `OfficeDashboard.tsx` |
| g | Optional: warn before removing a car that an unfinished task refers to. | `YardMap.tsx` |

### 2. Database (`supabase/migrations/`, applied with the Supabase MCP after Karlos says go)
- **Tables** (plan section 4), matching `src/domain/types.ts`:
  - `staff`: id = `auth.users.id`, first name, role, rank
  - `yards`
  - `slots`
  - `cars`: rego unique, upper case
  - `tasks`
  - `task_log`

  Use snake_case in SQL and map to the TS types in one place.
- **Row-level security on every table** (the plan's role rules, the same as `permissions.ts`):
  - anyone signed in can read;
  - only office roles create tasks;
  - only the groomer starts and finishes tasks and edits cars;
  - a person cancels their own queued task;
  - the manager (Tracy) and the GM (RJ) cancel any task, but not finished ones.
- **Writes go through Postgres functions** (`create_task`, `start_task`, `finish_task`, `cancel_task`, `save_car`, `remove_car`), each in one transaction:
  - `create_task` takes the lock choice, checks "is Eyad busy" while holding a row lock (`select … for update`), so two people sending at the same moment can't both get in, and returns the new task id.
  - Every function writes its `task_log` row, including `sorted_myself`.

  This replaces the race the review flagged. Keep `src/domain/` as the source of the rules, and add a test that the SQL and the TS agree on the sort order where practical.
- **Seed** (`supabase/seed.sql` or a migration):
  - the 8 staff;
  - 3 yards with the same stand-in slots as `src/data/seed.ts`;
  - the same 6 cars with made-up regos;
  - no tasks.
- **Realtime:** enable it on `tasks`, `cars` and `task_log`.
- **After migrating:**
  - run the Supabase **security and performance advisors** and fix anything critical;
  - generate TS types into `src/data/database.types.ts`.

### 3. Real logins (Supabase Auth)
- **One Supabase Auth user per staff member**, using placeholder emails on the reserved `.test` domain (e.g. `rosie@groomersbay.test`), so no real email is ever sent. Turn off email confirmation for them.
- **Sign-in screen:**
  - same look as today's picker: tap your name;
  - then enter a 6-digit PIN, which is the password;
  - brand voice: "Hi Rosie. Enter your PIN.";
  - wrong PIN: "That PIN didn't match. Try again."
- **Demo PINs:** generate them and record them only in a **gitignored** file (`docs/demo-logins.local.md` or `.env.local`). Tell Karlos where they are; never put them in chat, commits or the PR.
- **Creating the users** needs the service-role key or the dashboard.
  - The service-role key is a secret: only in `.env.local` without a `VITE_` prefix, never in the browser bundle or the repo.
  - If you don't have it, ask Karlos to create the 8 users in the Supabase dashboard, or to put the key in `.env.local` himself.
- **Keep `useMe()`** as the only way pages get the current person.
- **Sign-out** goes in the header.
- **A person stays signed in** on their own device across reloads.

### 4. Supabase `DataStore` (`src/data/supabaseStore.ts`)
- Implement every `DataStore` method by calling the Postgres functions, plus `load()` and `subscribe()` (Realtime, re-load on change; debounce if needed).
- **Choose the store with one setting**, `VITE_DATA_SOURCE=supabase|demo`, defaulting to `supabase` when the Supabase vars exist. **Keep the demo store working:** it's the offline fallback if the venue wifi fails during the pitch (plan risk table).
- **Reset demo data** (RJ only) also works on Supabase: a Postgres function, callable only by the GM, that clears tasks and the log and restores the seed cars.
- **Tests:**
  - unit tests on the row mapping;
  - an integration test against the real project only if it's quick; otherwise a scripted manual check, written into the "Phase 3 done" note.

### 5. Deploy to Vercel (after Karlos says go)
- Create the project in the **KP Enterprise** team, linked to GitHub `kavapyramids/Groomers-Bay`, framework Vite.
- Environment variables for Production and Preview: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`.
- Add `vercel.json` rewrites so `/office` and `/groomer` load the app on refresh (single-page app).
- Each PR now gets a preview link. Production deploys from `main`.
- **Note:** Vercel protects preview links by default. Check whether Karlos wants the production link public for the pitch.
- Check the production link on a real phone and a laptop at the same time: sign in as Rosie and as Eyad and run the full flow.

## Done when
- [ ] Review fixes a to f are in, with tests.
- [ ] Migrations applied, RLS on every table, the advisors are clean of critical items, and types are generated.
- [ ] Each of the 8 staff can sign in with their PIN. Wrong PINs are refused, and roles are enforced by the database, not just the UI (try one forbidden action through the API to prove it).
- [ ] Two devices update each other live: a task sent on one shows on the other within a few seconds.
- [ ] The one-job lock holds when two people send at once (prove it with a test or a two-tab check).
- [ ] The demo fallback still works with `VITE_DATA_SOURCE=demo`.
- [ ] The Vercel production link works on a phone, including refreshing on `/groomer`.
- [ ] `npm run test`, `npm run typecheck`, `npm run build` and `npm run test:e2e` pass. CI is green on the PR.
- [ ] One PR, `phase-3-supabase` into `main`, is opened after Karlos OKs the push; secrets and PINs are not in it.
- [ ] A short "Phase 3 done" note at the bottom of this file: where the PINs are kept, the production link, and anything left for Phase 4.

## Not in Phase 3
- The demo script, the pitch run-through and the visual polish (Phase 4).
- Reports, push notifications, the log viewer and app store builds (after the pitch).
- An "Off" status for Eyad. Add an `on_shift` column only if it's nearly free while doing the schema; otherwise leave it.

## Still open with Karlos
- Real yard sizes: keep the stand-in layouts until he sends them.
- "K&P Enterprise" (Supabase org) vs "KP Enterprise". The app says KP Enterprise until he says otherwise.
- Whether the production link should be public for the pitch.

## Phase 3 done (21 Nov 2026)
Merged as [PR #3](https://github.com/kavapyramids/Groomers-Bay/pull/3) (Phase 3), after [PR #4](https://github.com/kavapyramids/Groomers-Bay/pull/4) (docs: README, PR rules, this handoff). Built on branch `phase-3-supabase` in a separate worktree, so the other session's checkout wasn't touched.

### Production link
**https://groomers-bay-kp-enterprise.vercel.app**
- Public, as Karlos chose. Anyone with the link sees the sign-in screen. Reading any data needs a staff PIN.
- Preview links need a Vercel login.

### Where the PINs are
- `docs/demo-logins.local.md` on Karlos's machine, in the Phase 3 worktree (`.claude/worktrees/phase-3-supabase/`). Git ignores it (`*.local.md`), and it was never put in chat, a commit or a PR.
- To make new PINs for everyone, run `node --env-file=.env.local scripts/create-logins.mjs`. It needs `SUPABASE_SERVICE_ROLE_KEY` in `.env.local`, without a `VITE_` prefix, and never in Vercel.
- The logins are `name@groomersbay.test`. That's a reserved domain, so no email is ever sent.

### What was built
- **Review fixes a to g**, each with a test written first:
  - a duplicate rego is refused;
  - `createTask` returns the new task's id;
  - `DataStore.subscribe()`;
  - a task overdue by seconds is red;
  - a past time rolls to tomorrow, with a "tomorrow" label;
  - "Eyad has 1 job waiting to start";
  - a confirm before removing a car that's on an unfinished job.
- **Database:** four migrations in `supabase/migrations/`, all applied.
  - Row-level security is on every table, and reads are for the 8 staff only.
  - Every write goes through a Postgres function that checks the role and writes the log row.
  - The one-job lock is a row lock on Eyad plus a unique index, so only one task can ever be in progress.
  - Realtime is on for `tasks`, `cars` and `task_log`.
  - `reset_demo` is for RJ only.
  - Types are in `src/data/database.types.ts`.
  - **Advisors:** nothing critical. Two warnings are on purpose: signed-in staff can call the write functions, which check roles themselves; and leaked-password protection is off, because 6-digit PINs can't use it.
- **Logins:**
  - Tap your name, then "Hi Rosie. Enter your PIN.". A wrong PIN shows "That PIN didn't match. Try again."
  - Sign out is in the header, and you stay signed in after a reload.
  - A failed load offers Try again and Sign out. A login with no staff row says so.
- **App:**
  - `src/data/supabaseStore.ts`: Realtime triggers a reload a moment later, and it catches up after reconnecting or when a phone is unlocked.
  - `src/data/rows.ts`: the one place rows are mapped to the app's shapes.
  - `src/data/backend.ts`: `VITE_DATA_SOURCE=supabase|demo`, defaulting to Supabase when its settings exist.
  - The demo store still works offline.

### Checks
- 87 unit and component tests, typecheck, lint (the 2 old warnings) and build all pass. e2e passes 4 runs (desktop and 375px) on the demo store. CI is green on PRs #3 and #4.
- `scripts/check-live.mjs` passes against the live project:
  - a wrong PIN is refused, and all 8 staff sign in;
  - signed out, you read nothing;
  - Rosie can't start a task, Eyad can't create one, Rosie can't edit cars, only RJ can reset, and Tama can't cancel Rosie's task;
  - a direct table write changes nothing;
  - two starts at once: exactly one wins;
  - two sends while Eyad is busy: both are asked to choose;
  - "sorted it myself" is logged;
  - Realtime arrives in about 0.1 to 0.6 seconds.
- **Production, two browsers** (Rosie on a laptop-sized window, Eyad at 375px):
  - a wrong PIN is refused;
  - Rosie's task reached Eyad's phone in 1.5 seconds with no refresh;
  - the lock prompt worked;
  - Eyad's flagged finish showed on Rosie's board live;
  - refreshing on `/groomer` kept him signed in, with no sideways scroll.
  - The board was reset afterwards.
- Security and React review agents: no critical issues. The high finding (a reused Realtime channel name) and the medium ones were fixed, with tests.

### Calls made where the plan was silent
- **Staff ids in Supabase are the login ids.** The sign-in picker lists the names from `seed.ts`, so it can show them before anyone signs in.
- **The database doesn't sort the queue.** The app sorts with `queueOrder()`, so there's one copy of the rule and nothing to keep in step with SQL.
- **In Supabase mode, "Switch person" becomes Sign out.** Each person uses their own device. The demo keeps the picker.
- **No `on_shift` column.** It wasn't needed for the pitch.
- **e2e runs on the demo store**, so CI never touches the live project. The live project is covered by `check-live.mjs`.

### Vercel deploys: read this before merging Phase 4
KP Enterprise is on Vercel Hobby, which only builds commits from people on the team. Commits and merges by `karlos-h` show a red "Vercel: Deployment was blocked" check and don't deploy.
- **What works now:** start the deployment through the Vercel API as the team owner (the Vercel MCP is signed in as `kavapyramids`). Use `create_deployment` with `gitSource` (`kavapyramids` / `Groomers-Bay`, ref and sha). Add `target: "production"` for `main` after a merge. This also turns the PR's Vercel check green.
- **Or:** move KP Enterprise to Pro and add `karlos-h` (US$20 a month, already in the plan's paid-trial costs). Then merges deploy themselves.

### Left for Phase 4
- **Before the pitch, in the Supabase dashboard:**
  - turn off "Allow new users to sign up" (a second guard: reads are already staff-only);
  - check the Auth rate limits;
  - open the app the day before, because the free project pauses after a week without use.
- **Run through on real phones.** It's been checked in a phone-sized browser, not on an actual phone yet.
- **Demo script and visual polish** (plan step 9).
- **Bundle size:** 175 kB gzipped, and Vite warns about it (500 kB before compression). Split it after the pitch.
- **After the pitch:**
  - rotate the PINs (re-run `create-logins.mjs`) or delete the project, and delete the PIN file;
  - log viewer, "Off" status, reports and push notifications.
- **Still open:** real yard sizes; "K&P Enterprise" vs "KP Enterprise".
