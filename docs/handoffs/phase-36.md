# Ottobay Phase 36 (Jobs): blueprint

Design source: `C:\Users\karlo\AppData\Local\Temp\claude\s\658409527880\scratchpad\full.html` (the saved "Phases 33 to 37" page).
Made-up regos: KPZ482, GHT219. Plain English, NZ spelling, no em dashes, staff first names only.

## 0. Owner's answers, 15 Dec 2026 (binding; they win over anything below)

1. Cancelled Groom or Service job: the car's status goes back to what it was before the job was sent. A job finished with a flag leaves the status where it was.
2. "Being filled" is shown while a Fill tank job is in progress (amber fuel icon, in the Map key and counts). It is derived, not stored.
3. Move car into a yard: the driver picks the bay on Finish. The sender only picks the yard (or Another place).
4. Bring a car back: one job, two cars, one Finish moves both.
5. Customer pickup prep is no longer sendable (send a Groom job). Other stays as a fifth button. Old rows keep their names.
6. Old move jobs still waiting on update day finish as they are (no car move). No new ones can be sent.
7. Service jobs: the whole Service team and their manager, one queue. For shows "Service team"; no named Service person.
8. Any job type can go to either team (no limit by type). A job's team only says which queue it is in.
9. Start by: the box reads "Now" and saves no time. A later day or time is saved.
10. After a Service job finishes the car is Needs groom; a person sends the Groom job (nothing automatic).
11. A second open job of the same kind on one car is refused: "KPZ482 already has a Groom job waiting." Different kinds are fine.
12. A rego not on the Cars list: Groom, Fill tank, Service and Other can still be sent (no status change). Move car needs a car on the list.
13. Reports for the Service team: not in this phase (advisor's default; owner not asked).

### 0b. Owner's answers, 16 Dec 2026: departments (binding)

14. "Team" becomes "department" in everything people read. Database names stay (`staff_team`, `staff.team`, `team_manager`, function names).
15. The departments are New cars, Used cars and Service. There is no Groomers department any more. A department is separate from role: each department can have every role we have.
16. Each groomer is in one department (or none until a manager picks it). "Any groomer" stays one shared queue for every groomer.
17. The team manager is now the department manager (the role is still `team_manager`). They add, rename, set the work email of, reset and turn off or on the people in their own department, groomers included, never themselves. A department manager may be in Service too.
18. Branch managers and the general manager sit above departments and have none. Only they (and the admin) make someone a department manager or move a person between departments.
19. Every department can send jobs to every other. Each job records the sender's department when it was sent (null for a sender with none). Reports can then show a table of sending by receiving department: the receiver is the department of the person who does or takes the job; for a queued job, the queue (Any groomer has none; the Service team queue is Service). Built as a read function with the Reports access rules; no screen in this phase.
20. Decided by advisor: the "Service team" queue in the For picker is taken by people in the Service department who are not groomers; groomers in Service still take from Any groomer. "Service team" stays in the For picker until the owner confirms the word.

Earlier binding decisions: Send a job is For, Job, Car, then fields by job type; an icon per job type; Priority buttons coloured as today; a "Start by / Done by" dropdown defaulting to Start by; Details at the bottom of every job type, heading without "(optional)"; Fill tank has Half or Full; Move car replaces the three old move types, From fills in from the car, To is a yard or "Another place", a plus adds a car to bring back; nobody edits a car's status by hand; new status Needs service (spanner, light brown); stock cars are sendable and labelled "Stock <number>"; Sold and Unavailable stay flags.

## 1. How jobs work today

Database (`supabase/migrations/`, latest definition of each):
- `tasks` (`20261121000000_schema.sql`): type enum `task_type`; details 200 chars; `rego` text checked `^[A-Z0-9]{1,8}$`, not linked to cars. Later: `assigned_to` (`20261127000000_more_groomers.sql`), `scheduled_for` (`20261205000000_booked_jobs.sql`). One-job lock: unique index `tasks_one_in_progress` on `(assigned_to)` where in progress.
- `task_log`: action enum, note (200), `target_staff_id`. Its `car_status` rows record no value.
- `task_type`: Groom car, Move to storage yard, Drop off for work, Airport pickup, Customer pickup prep, Other, and 'Move to main yard' (blocked by trigger `private.refuse_main_yard_job()` in `20261202000000_two_yards.sql`: the precedent for retiring a type).
- `create_task(p_type, p_details, p_rego, p_priority, p_start_by, p_done_by, p_choice, p_assigned_to, p_scheduled_for)` in `20261205000000_booked_jobs.sql:27`; groomers refused; busy check via `private.lock_groomer`; "self" logs `sorted_myself`.
- `update_task` (9-arg plus 8-arg wrapper, booked_jobs): creator or boss, queued only, stale-edit check, never changes type.
- `start_task` (booked_jobs:167), `claim_task` (admin_actions_hidden:136), `cancel_task` and `release_task` (`20261203000100_admin_role.sql`), `set_shift_status` (groomer and admin; Off moves queued jobs to Any via `private.move_to_any`).
- `finish_task` (`20261222000100_cars.sql`): an unflagged Groom car job makes its car Ready unless picked up, logs `car_status`. No job type moves a car.
- `set_car_status` (cars.sql): any role sets Needs groom or Ready. `mark_picked_up` refuses while the car has an unfinished job.
- Also: check `cars_status_kept`, `private.push_alert` and `private.car_place` (alert_grid), `send_reminders` (alert_settings), `seed_tasks` (two_yards:114), `reset_demo` (admin_role:632).

Data layer: `src/data/store.ts` (`TaskDraft`; `createTask`, `startTask`, `claimTask`, `releaseTask`, `finishTask`, `cancelTask`, `updateTask`, `setShiftStatus`, `setCarStatus`; `CAR_ACTIONS`), `supabaseStore.ts`, `demoStore.ts` (checks `TASK_TYPES`), `rows.ts`, `seed.ts` (`OLD_TYPES`).

Rules: `src/domain/types.ts` (`TASK_TYPES`, `CarStatus`), `queue.ts` (`checkFor`, `isActiveGroomer`, `defaultFor`, `placeRequest`, `startTask`, `claimTask`, `finishTask`, `editTask`, `cancelTask`; re-exports `queueOrder`, `upNext`, `isLive` from `supabase/functions/_shared/alertRules.ts`), `permissions.ts` (`worksJobs`, `can()`, `canSetCarStatus`), `cars.ts` (`shownStatus`: "Being groomed" is derived from an in-progress Groom job), `src/lib/lanes.ts` (`boardLanes`), `src/lib/status.ts` (`lockQuestion`), `urgency.ts` (red once its time has passed).

Screens: `TaskForm.tsx` hosted in `Drawer.tsx` from `OfficeDashboard.tsx` (`?rego=` prefills and opens); `YardMap.tsx` (stop-gap Needs groom / Ready pair calling `setCarStatus`); `CarStatus.tsx` (`STATUS_LOOK[status]`, no fallback: an unknown status crashes); `carsTable.ts` (`tableStatus`); `TaskCard`, `NowCard`, `JobDetails`, `FinishDialog`, `GroomerDashboard`, `Calendar`, `History` (Job type filter).

Alerts (`alertRules.ts`): `new_job` to the groomer role; `car_ready` and `readyEmailTo` only for Groom car; `remindersFor` only named groomers; `carLabel` gives "Stock N". Reports (`src/domain/reports.ts`) count groomers only.

## 2. Slices in build order

Slices 1 to 4 in order; then 5, 6, 7, 8a, 8b, 9 can run in parallel worktrees (no shared files).

1. **Enum migration** `supabase/migrations/20261223000000_jobs_enum.sql`: `task_type` values 'Fill tank', 'Move car', 'Service'; `car_status` value 'needs_service'. On its own, applied first. Being groomed, Being serviced, Being filled and On the move are derived; the Service team is the existing `staff_team` 'service'; no new role.
2. **Main migration** `20261223000100_jobs.sql`, new `supabase/tests/jobs.test.sql`, fixes to existing pgTAP files, regenerated `src/data/database.types.ts`. New `tasks` columns (section 3); `cars_status_kept` allows needs_service; `cars.away_note`; re-create `create_task` (old 9-arg signature kept as a wrapper for the old app), `update_task`, `claim_task`, `start_task`, `finish_task`, `cancel_task`, `release_task`, `set_shift_status`; `lock_groomer` and `move_to_any` understand teams; `staff_team_fits_role` and `check_team` allow team_manager in the service team; a trigger refuses new old move types and Customer pickup prep ("Move jobs are now Move car. Reload the app." and similar words for prep); `set_car_status` refuses Needs groom and Ready with "Send a job instead."; update `seed_tasks`. Drop `private.old_status_conversion()` and `private.cars_converted_20261222` only once Phase 35 is live and checked (owner's OK).
3. **Domain rules, test first**: `src/domain/types.ts`, `queue.ts`, `cars.ts` (`shownStatus` gains being_serviced, being_filled, on_the_move), `permissions.ts` (`worksJobs` for groomers and the service team; `canSetCarStatus` removed), `src/lib/lanes.ts`, `src/lib/status.ts`, the queue-order half of `alertRules.ts` (`QueueTask.team`; `upNext` by team), tests, `src/domain/fixtures.ts`.
4. **Data layer and demo store**: `store.ts` (TaskDraft fields, finishTask bay arguments, setCarStatus removed), `supabaseStore.ts`, `demoStore.ts` (mirrors every slice 2 rule), `rows.ts`, `seed.ts`, tests.
5. **Alerts**: rest of `alertRules.ts` (`title` uses car label and destination; `new_job` goes to the job's team; reminders for the service team; `car_moved` fires on a finished Move car), `supabase/functions/send-alerts/index.ts`, `src/domain/alerts.ts`, tests. `send-alerts` is redeployed in the same window as slice 2, never 03:55 to 06:00 UTC.
6. **Send a job panel**: `TaskForm.tsx` plus `JobTypeButtons.tsx`, `CarPicker.tsx` ("Stock N" labels), `MoveCarFields.tsx`, `TaskForm.test.tsx`, `e2e/office.spec.ts`.
7. **Status display and Map**: `CarStatus.tsx` (spanner Needs service #7B4A26 light, #D9A877 dark, latte chip; icons for the derived states; a fallback so an unknown status can't crash), the Map key, `YardMap.tsx` (the pair replaced by "Send a job"; the pop-up shows the open job and "What needs work"), `carsTable.ts` `tableStatus` (uses `shownStatus`), `CarsCells.tsx`, CSS tokens, `e2e/map-keys.spec.ts`.
8a. **Office board and Service team**: `OfficeDashboard.tsx` (Service team lane, "Cars that need service" list), `BoardLane.tsx`, `TaskCard.tsx`, `JobDetails.tsx`, `Header.tsx`, `routes.tsx`, `Home.tsx` (service people land on My jobs), `Staff.tsx`, `staffGroups.ts`, `StatusDot.tsx`, `e2e/teams.spec.ts`.
8b. **My jobs and Finish**: `GroomerDashboard.tsx` (groomers and the service team), `NowCard.tsx`, `FinishDialog.tsx` (bay picker for Move car, Another place, fuel line), `e2e/my-jobs.spec.ts`. Reuses BayMap and the bay picker.
9. **Words and records**: `src/domain/history.ts`, `activity.ts`, `reports.ts`, `History.tsx`, Reports page, `Calendar.tsx`, `tours.ts`, `AboutPage.tsx`, `docs/handoffs/phase-36.md`.

## 3. Data design

New `tasks` columns (null unless the type uses them; one check per type):
- `team public.staff_team not null default 'groomers'`: groomers or service, the queue the job is in. Any type may be in either queue (answer 8).
- `fuel text` (half or full): required for Fill tank; optional on Groom ("Fill the tank too").
- `work text` (200): required for Service ("What needs work").
- `move_to_yard text references yards(id)` or `move_to_place text` (60): exactly one on Move car.
- `back_rego`, `back_to_yard`, `back_to_place`: the car to bring back; To defaults to where the first car came from.
- `status_before public.car_status`: what to put back on cancel; null means don't restore.
- `cars.away_note text`: "At the panel shop" when a car goes to Another place; cleared when the car gets a bay.
From is not stored: the card reads the car's live place; history keeps the `car_moved` note.

Old types: finished and cancelled rows keep their type; open old-type jobs finish the old way; the trigger refuses new ones; nothing is rewritten.

Statuses. Stored: needs_groom, ready, needs_service. Derived while a job is in progress: Being groomed, Being serviced, Being filled, On the move.

| Job | Sent | Started | Finished | Flagged at finish | Cancelled |
|---|---|---|---|---|---|
| Groom | Needs groom (only if the car was Ready) | Being groomed | Ready (unless a Service job is still open or the car is picked up) | no change | put back |
| Service | Needs service | Being serviced | Needs groom | stays Needs service | put back |
| Fill tank | none | Being filled | none; history says "Tank filled, full" | none | none |
| Move car | none | On the move | car moves; logs `car_moved` | car doesn't move | none |
| Other | none | none | none | none | none |

Release and edit change no status. "Put back": if the car has no other open Groom or Service job, set `status_before`; otherwise an open Service job wins (Needs service), then an open Groom job (Needs groom). Changing the car on an open Groom or Service job is refused: "Cancel it and send a new one."

Two jobs on one car: different kinds allowed, Needs service outranks Needs groom; the same kind twice is refused (answer 11). Sold or Unavailable cars still take jobs. Picked-up cars refuse new jobs. A rego not on the Cars list takes Groom, Fill tank, Service and Other with no status change; Move car needs a listed car (answer 12).

Service queue: `create_task` with team service saves the job with no assignee. People who work the service queue: active staff with team = service (sales or team_manager) and admin; their manager is the team_manager in service. The one-job lock, shift status and move-to-Any work by team. Groomers can't claim service-queue jobs, and the reverse.

Replaces the Needs groom / Ready buttons: "Send a job" on the pop-up. A Ready car goes back to Needs groom by sending a Groom job.

Stock cars: `tasks.rego` already takes the stock key; only labels change (`carLabel`).

## 4. Risks

- Enum values go in the separate slice 1 migration, applied and committed first.
- Old app still open after the migration: old move types refused with words; the old 9-arg `create_task` and old `finish_task` stay as wrappers (old finish refuses a Move car job: "Reload the app to finish this job."); the old app shows service-queue jobs in its Any groomer lane and the database refuses a groomer's claim with words; an old `send-alerts` would push service-queue jobs to every groomer, so redeploy it with the migration; `CarStatus.tsx` gets a fallback.
- The Phase 35 conversion record is dropped only after Phase 35 is checked on live.
- The live Service manager's role changes on the Staff page, not in the migration.
- No back-fill: cars with open Groom jobs keep their status; `status_before` is null, so cancelling those changes nothing.
- Reports leave out service people for now.

## 5. Mock-ups the owner approves before any screen is built

1. Send a job panel for each type: Groom (with Fill the tank too), Fill tank, Move car (a yard, Another place, bring back), Service (What needs work), Other; For with "Service team"; the Start by / Done by control reading "Now"; the car picker with "Stock N"; the refusals (same job twice, picked-up car, Move car for an unlisted car).
2. Map key and status chips: Needs service, Being serviced, Being filled, On the move.
3. Map car pop-up with "Send a job" and the open job, without the pair.
4. Office board with the Service team lane and "Cars that need service".
5. My jobs on a phone for a Service team member.
6. Finish dialog for Move car (bay for one or two cars, Another place) and for Fill tank.
7. Job and Now cards for each type, for example "Move car KPZ482 to Moorhouse, bring back GHT219".
8. Staff page Service team group with its manager and status dots.
9. History rows for new and old types; the Cars page Status column.
10. Push and alert wording for service-queue jobs and a finished Move car (a list of words).

## 6. Database as built (slices 1 and 2, and departments)

Migrations, in order (pure ASCII, none written to run twice):
- `20261223000000_jobs_enum.sql`: task types Fill tank, Move car, Service; car status `needs_service`. Its own transaction, before anything uses them.
- `20261223000100_jobs.sql`: the jobs (its header lists everything it does and its rollback).
- `20261223000200_departments.sql`: departments (its header lists everything it does, step 0 and its rollback).

### What a job does to its car's status

Only Groom car and Service store a status change; Being groomed, Being serviced, Being filled and On the move are worked out from the job in progress (`doingNow` in `src/domain/cars.ts`: Service, then Groom, then Move car on either car, then Fill tank) and never stored. An unlisted rego changes nothing.

| Job | Sent | Started | Finished | Finished with a flag | Cancelled |
|---|---|---|---|---|---|
| Groom car | Ready becomes Needs groom; any other status stays. The status when sent is kept (`status_before`) | Shown Being groomed | Ready, unless a Service job is still open on the car (then no change) | No change | Back: Needs service if a Service job is open on the car, else Needs groom if another Groom job is open, else the status when sent |
| Service | Needs service (status when sent kept) | Shown Being serviced | Needs groom (a person then sends the Groom job) | No change | As Groom |
| Fill tank | No change | Shown Being filled | No change; the job keeps what it was filled to (Half or Full) | No change | No change |
| Move car | No change | Shown On the move (both cars) | Both cars move: to the bay the driver picked in the yard, or to Another place (out of any bay, `away_note` set). No status change | Nothing moves, no change | No change |
| Other | No change | Nothing shown | No change | No change | No change |
| Old types (Move to storage yard, Drop off for work, Airport pickup, Customer pickup prep) | Can't be sent | As before | As before (no car move) | As before | As before |

Jobs sent before this release saved no `status_before`, so cancelling them changes no status. A picked-up car takes no job; a car with an open job can't be marked picked up or removed.

### Refusals people can read (new or changed)

Sending and editing jobs (22023 unless noted):
- "KPZ482 already has a Groom job waiting." (any kind: "... a Fill tank job waiting.", "... a Move car job waiting."; the car to bring back counts too)
- "KPZ482 has been picked up, so it cannot take a job." (a stock car says "Stock 40217")
- "Move car needs a car that is on the Cars list. KPZ482 is not on it."
- "Pick Half or Full." / "Say what needs work." / "What needs work can be up to 200 characters."
- "Pick a yard or Another place." / "Pick a yard or Another place for the car to bring back." / "A place can be up to 60 characters." / "Pick a different car to bring back." / "Pick a car on the Cars list."
- "Pick the groomers or the Service team." / "Service team jobs are for the whole department." (a name on a Service team job)
- "A Groom or Service job keeps its car. Cancel it and send a new one."
- "Regos are letters and numbers, up to 8."
- "Customer pickup prep is now a Groom job. Reload the app." / "Move jobs are now Move car. Reload the app." (P0001, from an old app)
- "Send a job instead." (an old app setting Needs groom or Ready by hand)

Working jobs (P0001):
- "That job is for the Service team." / "That job is for the groomers." (taking a job from the other queue)
- "Pick a bay in Main yard for KPZ482." / "Slot R1-2 was just taken. Pick another bay." (Move car Finish)
- "Reload the app to finish this job." (an old app finishing a Move car job)
- "KPZ482 still has a job waiting. Finish or remove it first." (pick-up or remove with a job open)

Departments:
- "There is no Groomers department any more. Pick New cars, Used cars or Service." (22023)
- "A department manager needs a department: New cars, Used cars or Service."
- "That department doesn't fit their role." / "Only groomers, sales people and department managers have a department."
- "You can only change people in your own department." (replaces "... own team.") / "You can only add people to your own department."
- "Kiz has a job in progress. Try again once it's finished." (now for the service department too)
- Reports table: "Pick a first day on or before the last day." / "Pick a year or less." (22023)

### What happens to live rows

- Jobs: every existing job gets team Groomers and none of the new fields, and `sender_team` null (Reports count them as "no department"). Open jobs of the old types stay open and finish as before; no new open one can be made.
- Cars: no status changes. `away_note` is null.
- Staff: everyone whose team is Groomers (every groomer) gets no department; a manager puts each in one on the Staff page. Sales people and team managers keep theirs.

### Step 0 (read-only, run on live before applying)

```sql
-- Jobs: what the new rules will meet.
select type, status, count(*) from public.tasks where status in ('queued', 'in_progress') group by 1, 2 order by 1, 2;
select rego, count(*) from public.tasks where status in ('queued', 'in_progress') and rego is not null
  group by rego having count(*) > 1;                               -- cars with two open jobs (allowed to stay)
select status, count(*) from public.cars group by 1;                -- only needs_groom and ready expected
select count(*) from public.tasks where type = 'Move to main yard';  -- 0 expected
-- Departments: who changes.
select id, name, role, team from public.staff where team = 'groomers' order by name;  -- each becomes no department
select count(*) from public.staff where team = 'groomers' and role <> 'groomer';     -- must be 0
```

### Rollback (proved on the dev stack, 16 Dec 2026)

Departments first, then jobs, each as written in its migration's header (one transaction for both is fine). Proved on the dev test stack with a groomer in a department, a department manager in Service, a Needs service car, open Fill tank and Service-queue jobs and a finished Fill tank job: the open new-type jobs were cancelled, the finished one kept, the groomer went back to Groomers, the manager to New cars, the car to Needs groom, and a schema dump of `public` and `private` (grants included) then matched a stack reset to `20261222000100` exactly, except the four enum values, which Postgres can't drop. Roll the app, `send-alerts` and `forgot-pin` back first.

### Phase 35 functions re-created here

`finish_task` (the 3-argument one is now a wrapper that refuses a Move car job; the new one takes fuel and the bays) and `set_car_status` (Sold and On hold go to the flags as in Phase 35; Needs groom and Ready are refused). `save_car`, `add_car`, `edit_car` and `mark_picked_up` are not re-created: triggers on `cars` do the Phase 36 work (clear `away_note` when parked, refuse pick-up or removal with a job open, follow a rego rename on a car to bring back). Lock order kept: tasks, then car, then car notes.

### Decided by worker

- A Service team job carries no name while queued; whoever takes it is named.
- The admin works both queues.
- The same-kind rule covers Other too (one open Other job per car).
- On a finished Fill tank job, `fuel` is what it was filled to.
- The Move car history line (`car_moved`) notes the bare place.
- `cars.away_note` holds Another place; cleared when the car gets a bay.
- A Groom or Service job can't change its car once sent ("... keeps its car").
- The car row is locked `for no key update`, not `for share`, because the status is written straight after.
- Triggers instead of re-creating Phase 35 car functions.
- 'Move to main yard' is in the old-types trigger too.
- `sender_team` is null on jobs from before the release.
- Sample groomers (Eyad, Charlie) have no department, as the migration leaves live groomers.
- The demo store's Send a job form still offers only Groom car and Other until the new screen is built; the Map's status buttons and `setCarStatus` are gone from the app.

## 7. Live steps, in order (each with Karlos's OK; never the SQL editor)

1. Run step 0 above on live; check every groomer listed and that the second count is 0.
2. Apply `20261223000000_jobs_enum.sql`, then `20261223000100_jobs.sql`, then `20261223000200_departments.sql` (CLI or MCP).
3. Redeploy `send-alerts` (it selects `tasks.team`, so only after step 2) and `forgot-pin` (both import `_shared/alertRules.ts`, which changed). `pin-sign-in` is unchanged.
4. `manage-staff`: for a department manager to add people, `canManageStaff` in `supabase/functions/manage-staff/logic.ts` must also allow `team_manager` (the Add path checks it at `index.ts` `addStaff`); the database already keeps them to their own department and to groomers and sales people. Not changed in this branch; change, test and redeploy it with the Staff screen.
5. Deploy the app (production deployment of `main` through the Vercel API, as CLAUDE.md says).
6. On the Staff page, put each groomer in a department.


## Screens batch 1: the job screens (done)

Built: Send a job (five job buttons, For with the Service team, car box with the status line, per-type fields, Now saves no time),
the new statuses on the Map key, chips, Cars page and car pop-up (open jobs plus Send a job), Finish for Move car (bay picker,
one or two cars) and Fill tank (Filled to), job cards and Now cards for the new types, and My jobs for the Service department
(`workQueue` in `domain/queue.ts`; Service people get a My jobs tab). Pictures are in `docs/handoffs/screens/phase-36/`
(`PHASE36_SHOTS=... npx playwright test --project=desktop phase-36-shots`).

Left for the next batch: the Office board's "Cars that need service" section and the Service team lane, History lines for the new
jobs, alerts wording, the Reports department table, the Staff page department changes, the Map key as a filter with counts,
Finish pictures for two cars, Another place and Fill tank.

## Screens batch 2 (done)

- The demo store and job rules mirror the database review fixes (`docs/handoffs/phase-36-db-fixes.md`): status before carries forward, removal blocked by any open job, department moves refused while a job is in progress, renames that would clash refused.
- Fixes to batch 1: the Map key counts cars per status and filters by clicking a status; Priority reads High, Medium, Low; the Start by box reads "Now"; one Send a job link in the car pop-up; the Fill tank refusal shows beside Half and Full; the car box list works by keyboard.
- Office board: the Service team lane and "Cars that need service". History: lines for Move car, Fill tank and Service, the doer's word (Driver, Done by, Groomer) and an "Old job types" group. Alerts: the car and where a Move car goes are in the words (who gets which alert is unchanged). Reports: a department table (sent by, received by) for branch managers, general managers and the admin.
- Staff page says "department": the three departments, groomers under theirs, "No department yet", the Department picker for groomers, sales people and department managers, and "Department manager". A department manager sees only their own department and adds a groomer or sales person into it.

Still needed on live (not in this branch):
- `job_history` (view) has no columns for fuel, work, move destination, bring-back or sender department, so the new History lines and the bay picked show in the demo only until a migration adds them.
- `send-alerts` does not yet pass `moveTo` or `stock` (nor the yard name) to `alertRules.ts`; wire it, then redeploy `send-alerts` and `forgot-pin`.
- `manage-staff`: see live step 4 above.
