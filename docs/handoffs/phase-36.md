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
