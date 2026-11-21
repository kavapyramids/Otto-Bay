# Handoff: Phase 8 (more groomers)

Written 21 Nov 2026, after Phase 7 merged ([PR #9](https://github.com/kavapyramids/Groomers-Bay/pull/9)) and went live. Read these first:
- `CLAUDE.md`;
- `docs/plan.md` (section 2, the rules);
- the "Phase 7 done" note in `docs/handoffs/phase-7.md`;
- `docs/brand/brand-guide.md`.

Every phase is a feature build-out: no pitch, demo script or story work.

## Goal
By the end of Phase 8, Groomers Bay works with **more than one groomer**:
- the office sends a job to a groomer or to "Any groomer";
- each groomer works their own queue;
- Tracy and RJ add or hide groomers from the board;
- every groomer can look after the cars on the yard maps.

## How we work
- Pull `main` and branch `phase-8-more-groomers`, with one PR into `main`.
- **PR title:** `PR #<number> - Phase 8: <what it does>`.
- **PR description:** the 7 sections from CLAUDE.md.
- **After Karlos merges:**
  - deploy production through the Vercel API (CLAUDE.md);
  - apply the migration and redeploy `send-alerts` through the Supabase MCP (the Supabase CLI on this PC is signed in to another account);
  - run `check-live.mjs`.
- Ask before migrations, Edge Function deploys, deploys, pushes and the PR. No PINs or keys anywhere.
- New rules go in `src/domain/`, test-first. Database changes go in one new migration, with role checks inside each function, as before.

## Where things stand (21 Nov)
- Phase 7 is live:
  - 15 migrations are applied;
  - `manage-staff` and `send-alerts` are deployed (version 4);
  - the `/staff` and `/pin` pages, push alerts and Turnstile are working.
- **The app assumes one groomer everywhere.** Those spots:
  - `src/domain/queue.ts`:
    - `isBusy()` checks every task;
    - `nowTask()` takes the first queued task;
    - `placeRequest()` and `startTask()` lock on any job in progress.
  - `supabase/functions/_shared/alertRules.ts`:
    - `alertFor()` sends new jobs and "moved to the top" to whoever has the groomer role;
    - `queueOrder()` is one shared queue.
  - `src/domain/permissions.ts`, `staffChangeProblem()`: "There can only be one active groomer for now." The same rule is in migration `20261125000100_staff_management.sql`, along with the "groomer can't change mid-job" check against any job in progress.
  - The database:
    - `start_task` and the one-job lock look at every task;
    - `tasks` has no "who it's for" column.
  - The pages: the office board's "Eyad is free / busy / on a break / off", the lock prompt wording, and `GroomerDashboard.tsx`.
  - `src/domain/reports.ts` and `history.ts`: no per-groomer view.
- **Cars:**
  - `save_car` and `remove_car` already allow the groomer role, so any number of groomers can add, move and remove cars;
  - `task_log` (`at`, `staff_id`, `action`, `task_id`, `rego`) has no note.

## Phase 8 tasks (decided by Karlos, 21 Nov)

### 1. Jobs for a groomer, or for Any groomer
- **The job form:** a "For" picker with each active groomer and **Any groomer**.
  - The default is Any groomer when more than one groomer is on shift.
  - The default is that groomer when there's only one.
- **Data:** `tasks.assigned_to` (staff id, null means Any groomer). Live and demo match, and the sample data migration and `seed.ts` change together (the existing test checks they match).
- **The queue:**
  - `queueOrder()` sorts within one queue, with the same four rules as now.
  - A groomer's "Up next" is the **Any groomer jobs first** (the shared list), then their own queue.
- **"I'm on it":**
  - any groomer with nothing in progress can claim an Any-groomer job;
  - claiming assigns it to them and starts it, in one database function (`claim_task`), so two groomers tapping at once can't both get it: the second sees "Tama's already on it";
  - log it as `claimed`.
- **The one-job lock becomes per groomer:**
  - a groomer can't start a second job while they have one in progress;
  - picking a busy, on-break or off groomer shows today's prompt with their name ("Eyad is on a break. Add this to his queue, or sort it yourself?");
  - Any groomer never prompts: the job waits on the shared list.
- **Editing a queued job:** the asker, Tracy or RJ can change who it's for. An edit to "For" re-sorts the queues straight away.

### 2. Groomers panel (Tracy and RJ only)
- **Where:** on the office board, visible to managers only (`can()` in `permissions.ts`).
- **What it shows:**
  - each active groomer with their shift status and the job they're on;
  - **Add a groomer** and **Hide**.
- **How it works:**
  - **Add a groomer** is the Staff page's add with the role set to groomer, through `manage-staff`. The PIN shows once, the same as now.
  - **Hide** turns the login off (`staff.active = false`), so their history stays. The Staff page can turn them back on.
  - Don't build a second way to manage staff.
- **Rule changes:**
  - drop "only one active groomer" (domain, database and demo store);
  - keep "nobody turns off their own login" and "there's always an active GM";
  - "the groomer can't be changed mid-job" becomes "**that** groomer can't be hidden or change role while they have a job in progress".
- **Shift status** is already per person. Each groomer sets their own On shift, On break or Off.

### 3. Jobs move to Any groomer when their groomer isn't there
- When a groomer is **hidden** or sets themselves **Off**, their **queued** jobs move to Any groomer.
- Do it in the same database function as the change (`set_shift_status`, and the hide in `manage-staff` / the staff function), and log each job as `reassigned`.
- A job **in progress** isn't moved by this; see task 8.
- The office sees it straight away. The person who asked gets an in-app and push alert: "GBA202's job moved to Any groomer: Eyad is off."

### 4. Alerts for more than one groomer
Change `alertFor()` in `_shared/alertRules.ts` (shared by the app and `send-alerts`, so one change covers both):
- a new job alerts **the groomer it's for**;
- an Any-groomer job alerts **every groomer on shift**;
- "moved to the top" looks at that groomer's own Up next;
- a claimed job tells the asker "Tama's on GBA202";
- everything else stays as it is.

Update `alertRules.test.ts` first, then redeploy `send-alerts` after the merge.

### 5. Every groomer looks after cars, with a note
- **Who:** all groomers can add, move and remove cars (already true in the database; check the UI hides nothing for a second groomer).
- **The note:** adding, moving or removing a car takes an optional note, for example "Moved to Moorhouse for the weekend" or "Came back from the panel shop".
  - Add `task_log.note` (text, max 200 characters, checked in the function).
  - `save_car` and `remove_car` take `p_note`.
- **Where notes show:** on the car's History (`history.ts`), next to "Moved by Eyad, 2:14pm".

### 6. Office board, reports and history
- **The board's status line** becomes one row per groomer on shift, for example:
  - "Eyad: on GBA202";
  - "Tama: free";
  - "Rosie's job is waiting for Any groomer (2)".
- **The groomer's dashboard:** their Now, then Up next (Any groomer first), then Done today.
- **Reports:**
  - add a "By groomer" breakdown (jobs done and average job time) in `reports.ts`, test-first;
  - the existing numbers cover all groomers.
- **History:** a "Groomer" filter, kept in the address like the other filters.

### 7. Sample data, checks and docs
- **Sample data:** a second sample groomer, **Charlie** (decided by Karlos), with a few finished jobs and one queued job, plus one Any-groomer job. Change the migration and `seed.ts` together.
- **`check-live.mjs`:** cover these:
  - the claim race (two groomers claim the same job, and one wins);
  - a groomer can't start a second job;
  - Off and Hide move queued jobs to Any groomer;
  - a sales login can't claim, start or release;
  - a manager can put an In progress job back in the queue;
  - car notes are saved.

  It will need a login for the second groomer. Create it from the Staff page, and keep its PIN out of the repo.
- **E2E:**
  - a job sent to Any groomer, claimed by one groomer and finished;
  - a manager hiding a groomer.
- **Check the new screens** (For picker, Groomers panel, the per-groomer board, the claim button) at 375px and on a laptop, in light and dark mode, against the brand guide.
- **Docs:**
  - README: the features, the roadmap with Phase 8 Done, and wording that no longer assumes one groomer;
  - CHANGELOG;
  - a "Phase 8 done" note here.

## Done when
- [ ] The office can send a job to a named groomer or to Any groomer. Any groomer can claim an Any-groomer job, and only one wins a race.
- [ ] Each groomer has their own one-job lock, Now and Up next. The office board shows every groomer on shift.
- [ ] Tracy and RJ can add and hide groomers from the board. Others are refused by the function and the database. A hidden groomer can't sign in, and their history stays.
- [ ] Queued jobs move to Any groomer when their groomer is hidden or goes Off, logged and alerted.
- [ ] New-job and claim alerts reach the right people, in the app and by push.
- [ ] Tracy and RJ can put an In progress job back in the queue or give it to another groomer. Nobody else can.
- [ ] Every groomer can add, move and remove cars with an optional note, and the note shows on the car's History.
- [ ] `npm run test`, `npm run typecheck`, `npm run lint`, `npm run build` and `npm run test:e2e` pass, and CI is green. `check-live.mjs` covers the new rules.
- [ ] One PR, `PR #<n> - Phase 8: More groomers, Any-groomer jobs and car notes`, or whatever accurately describes it.
- [ ] After Karlos merges:
  - the migration is applied;
  - `send-alerts` is redeployed;
  - production is deployed through the API;
  - `/`, `/office`, `/groomer` and `/staff` are checked.
- [ ] A "Phase 8 done" note at the bottom of this file.

### 8. A job left In progress at the end of the day (decided by Karlos, 21 Nov)
- It **stays with that groomer**, In progress, until it's finished or cancelled. Nothing moves it automatically.
- **On the card, for Tracy and RJ only:**
  - **Put back in queue:** it goes back to queued for the same groomer, with its start time cleared;
  - **Give to another groomer:** it goes back to queued for the groomer they pick, or for Any groomer.
- **The rules:**
  - write them in `src/domain/` (test-first);
  - check them again in one database function (`release_task`) that writes a `released` log row;
  - the person who asked gets an alert ("GBA202's job is back in the queue").
- This frees the groomer's one-job lock.

## Lead's notes: exact names, rules and words (21 Nov)
Added by the lead at the start of the phase so the app, the demo store, the database and `send-alerts` match. Workers build to this section; anything not here follows the tasks above.

### Since this handoff was written
- PR #10 (merged): only a GM manages managers. A manager (Tracy) acts on sales and groomers only, so Tracy and RJ can both add and hide groomers.
- Live has one groomer (Eyad). Charlie's login is made on the Staff page before the live check.

### Names
- `Task.assignedTo: string | null` (staff id; null is Any groomer), column `tasks.assigned_to uuid references staff`.
- New log actions: `claimed`, `reassigned`, `released`. `task_log.note text` (max 200, trimmed, blank is null); `LogEntry.note: string | null`.
- Database functions: `claim_task(p_task)`, `release_task(p_task, p_to uuid)` (`p_to` is the groomer it goes back to, the same one for "Put back in queue", or null for Any groomer). `create_task` and `update_task` gain `p_assigned_to`; `save_car` and `remove_car` gain `p_note`.
- Alert shapes in `_shared/alertRules.ts`: `QueueTask.assignedTo`, `AlertStaff.shiftStatus`, `AlertEntry.note`.

### Rules
- **Existing data:** the migration gives every existing task to the one active groomer, so Eyad's queue and history stay his.
- **One job per groomer:** at most one In progress task per `assigned_to`, as a unique index, and an In progress task always has a groomer.
- **Up next** for a groomer: `queueOrder()` of the Any-groomer jobs, then `queueOrder()` of their own. **Now** is their In progress job, else the top of Up next.
- **Start** is for a groomer's own queued job; an Any-groomer job is taken with **claim** ("I'm on it"), which assigns and starts it in one step. Either one is refused while that groomer has a job in progress.
- **The "For" default:** Any groomer when two or more active groomers aren't Off; that groomer when exactly one isn't Off; Any groomer when none are.
- **The lock prompt** shows only for a named groomer who is busy, on a break or off. Any groomer never prompts. The database still refuses a named busy groomer without a choice. Editing "For" never prompts.
- **For** must be an active groomer, or null.
- **Off and Hide** move that groomer's **queued** jobs to Any groomer, logged `reassigned` with the reason in `note`. On a break moves nothing. An In progress job never moves by itself.
- **Release** (Tracy and RJ only, In progress jobs only): back to queued, `started_at` cleared, for the same groomer, another active groomer or Any groomer. Logged `released`.
- **Hide or role change** is refused while **that** groomer has a job in progress. "Only one active groomer" is gone.
- **Who hears what:** a new job alerts the groomer it's for, or every active groomer whose status is On shift when it's for Any groomer. "Moved to the top" alerts a groomer when the job is now first in their Up next. `claimed`, `reassigned` and `released` alert the person who asked. Nobody hears their own actions.
- **Push:** the `push_alert` trigger also fires for `claimed`, `reassigned` and `released`.
- **Reports, By groomer:** done jobs in the period grouped by `assigned_to`: jobs done, and average job time (start to finish).

### Words
Use these exactly, in the app, the demo store and the database. In messages, `<job>` is "GBA202's job", or "Your Groom car job" when the job has no rego.
- Claim lost: `<Name>'s already on it.`
- Start or claim while busy: `You already have a job in progress. Finish it first.`
- Create for a busy groomer with no choice: `<Name> is busy: choose "Add to queue" or "I'll sort it myself".`
- For isn't an active groomer: `Pick a groomer who's on the board, or Any groomer.`
- Release by anyone but Tracy or RJ: the usual `You are not allowed to do that.`; release of a job that isn't In progress: `Only a job in progress can be put back.`
- Hide or role change mid-job: `<Name> has a job in progress. Try again once it's finished.` (unchanged).
- Car note too long: `A note can be up to 200 characters.`
- Reassign notes (`task_log.note`): `<Name> is off` and `<Name> is no longer on the board`.
- Alerts:
  - claimed: `<Name>'s on <rego or type>`;
  - reassigned: `<job> moved to Any groomer: <note>.`;
  - released: `<job> is back in the queue for <Name or Any groomer>.`
- Lock prompt: `Eyad is on a break. Add this to Eyad's queue, or sort it yourself?` (busy: `is on a job`; off: `is off`). Use the groomer's name, never "his" or "her", here and in "Sent to" messages.
- Board status rows: `Eyad: on GBA202` (or the job type when there's no rego), `Charlie: free`, `Charlie: on a break`; then `2 jobs waiting for Any groomer` (`1 job ...`) when there are any. Groomers who are Off aren't listed.

## Still open with Karlos
- Real yard sizes.
- "K&P Enterprise" vs "KP Enterprise". The app says KP Enterprise.

## Not in Phase 8
- Phase 9: touch-ups Karlos and Eyad list.
- Phase 10: Profile and account:
  - a profile icon next to the search bar;
  - Change PIN, and Forgot PIN by work email;
  - phone alerts, and "car is ready" emails to the person who asked, with an on/off switch.
- Phase 11: security audit, plus connecting Supabase to GitHub after the migration history is lined up.
- More branches and app store versions (parked).

## Phase 8 done

Built on branch `phase-8-more-groomers`, 21 Nov 2026. The code and tests are done. Nothing is live yet: the migration, the `send-alerts` redeploy and the production deploy each wait for Karlos's OK after the PR is merged.

### Done
- **Jobs for a groomer or Any groomer (tasks 1, 3, 8):** `tasks.assigned_to`, the "For" picker on new and edited jobs, a one-job lock per groomer, "I'm on it" (`claim_task`), "Put back in queue" and "Give to another groomer" for Tracy and RJ (`release_task`), and Off, Hide or a role change moving queued jobs to Any groomer. The rules are in `src/domain/queue.ts` and `permissions.ts`, and again in migration `20261127000000_more_groomers.sql` and the demo store.
- **Groomers panel (task 2):** on the office board for Tracy and RJ, below the task board. Add reuses the Staff page's form and PIN card; Hide turns the login off.
- **Alerts (task 4):** `_shared/alertRules.ts` sends a new job to the groomer it's for, or to every On shift groomer for Any groomer; claimed, moved and put-back jobs alert the person who asked. The push trigger fires for the three new actions.
- **Car notes (task 5):** an optional note on add, move and remove, shown in the car's history.
- **Board, reports and history (task 6):** one status row per groomer, the groomer's Now, Up next (Any groomer first) and Done today, a By groomer report, and a Groomer filter on History.
- **Sample data, checks and docs (task 7):** Charlie with three finished jobs and one queued, one Any-groomer job (45 jobs in all); `check-live.mjs` covers the new rules; five new e2e flows in `e2e/groomers.spec.ts`; README, CHANGELOG and CLAUDE.md.
- **Checks:** 321 unit tests, 41 e2e runs (1 phone-only skip), typecheck, lint (0 errors), build and `deno check` on `send-alerts` pass. Code, security and database reviews found no critical issues and one high (a deadlock between the staff row lock and foreign-key checks, fixed with `for no key update`); the medium and low findings are fixed.

### Decisions made along the way
- A groomer finishes only their own job in progress.
- A groomer changed to another role loses their queue to Any groomer, the same as a Hide.
- Start and "I'm on it" are on the Now card only, so the queue order can't be skipped.
- Messages use the groomer's name, never "his" or "her".
- Car history says "Added or moved by", because the log can't tell an add from a move.
- The migration refuses to run unless there is exactly one active groomer, so old jobs can't be given to the wrong person.
- A tab still running the old app is asked to refresh when it edits a job.

### After the merge (each with Karlos's OK, in this order)
1. Apply migration `20261127000000` through the Supabase MCP, **before** Charlie's login exists.
2. Redeploy `send-alerts` (`send-alerts/index.ts` and `_shared/alertRules.ts`).
3. Production deploy through the Vercel API, straight after the migration; check `/`, `/office`, `/groomer` and `/staff`.
4. Karlos adds Charlie (a groomer) on the Staff page.
5. Run `check-live.mjs` (it resets the board), then the security advisors.

### Not done / later
- The migration was run in an in-memory Postgres (PGlite, with stand-ins for Supabase's auth, storage, vault and pg_net) on top of the 16 earlier migrations and a live-like board: it applies cleanly in one transaction and 60 rule checks pass. That can't test two people acting at the same instant, or the real Supabase pieces; `check-live.mjs` covers those after step 1.
- Only the groomer a job is for can add photos to it (found by the push security check, fixed in the migration and `photos.ts`).
- Hiding or turning Off a groomer with many queued jobs sends one push per job to each asker.
- An Off or on-break groomer can still start or claim a job: status is information only, as before.
- The groomer isn't shown on Done cards on the office board (it's in History and Reports).
