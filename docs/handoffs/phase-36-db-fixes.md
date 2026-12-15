# Phase 36: database review fixes

Fixes from the read-only security review of the Phase 36 migrations (nothing Critical or High; 2 Medium, some Low).
Both migrations were edited in place, since neither is applied anywhere that matters:
`supabase/migrations/20261223000100_jobs.sql` and `supabase/migrations/20261223000200_departments.sql`. Everything
here is to be folded into `docs/handoffs/phase-36.md`.

## M1. Cancelling in a different order gave a different status

Before: a Ready car got a Groom job (it saved Ready), then a Service job (it saved Needs groom). Cancel the Groom, then
the Service: Needs groom. Cancel the Service, then the Groom: Ready.

The rule now (the owner's "back to what it was"): every open Groom or Service job on a car holds the same
`status_before`, the status from before the first of them was sent. A job sent while another is open copies that job's
`status_before` instead of the car's status now; when one is finished, the other open one's `status_before` becomes
what the finished job alone leaves. Cancelling keeps its rule (an open Service job wins, then an open Groom job, else
`status_before`), so the order of cancelling no longer matters, and nothing reaches back past a finished job.

What "what the finished job alone leaves" is:

| Finished job | The other open job's `status_before` becomes |
|---|---|
| Service, unflagged | Needs groom |
| Groom, unflagged | Ready |
| Service, flagged | Needs service |
| Groom, flagged | Needs groom if its `status_before` was Ready, else its `status_before` |
| Any job with no `status_before` (sent before this release, or for a rego not on the Cars list) | unchanged |

The car's own status on send, finish and cancel is exactly as before. A car can't be removed or picked up with an open
job (M2), so a run of open jobs can't outlive its car either.

Rows of the handoff's status table (section 6) that change:

| Job | Sent | Finished | Finished with a flag | Cancelled |
|---|---|---|---|---|
| Groom car | Ready becomes Needs groom; any other status stays. `status_before` is the one kept on the car's other open Groom or Service job if there is one, else the car's status now | Ready, unless a Service job is still open on the car (then no change). The other open job's `status_before` becomes Ready | No change. The other open job's `status_before` becomes Needs groom if this job's was Ready, else this job's | Back: Needs service if a Service job is open on the car, else Needs groom if another Groom job is open, else `status_before` (the status from before the first of the car's open Groom or Service jobs was sent) |
| Service | Needs service. `status_before` as for Groom | Needs groom. The other open job's `status_before` becomes Needs groom | No change. The other open job's `status_before` becomes Needs service | As Groom |

Worked examples (all in `jobs.test.sql` section 11, every car starting Ready): Groom then Service, cancelled either
way round: Ready. Service then Groom, either way round: Ready. Groom finished, then the Service cancelled: Ready.
Service finished (Needs groom), then a later Groom cancelled: Needs groom. Service and Groom, the Service finished, the
Groom cancelled: Needs groom. Three jobs (Groom and Service, the Groom finished, a second Groom sent, then both
cancelled): Ready. A flagged Groom between a Service and its cancel: Needs groom. A flagged Service before a Groom is
cancelled: Needs service.

Known corner, unchanged: a status set by hand while jobs are open (`set_car_status`) isn't seen by `status_before`, as
before this fix.

## M2. A car with any open job can't be removed

`private.keep_job_cars` refused a removal only for a Move car job or a car to bring back. It now refuses removal and
pick-up alike while any job on the car is queued or in progress (the car itself or as the car to bring back, jobs of
the old types too). Words and code, the same as pick-up: `<car> still has a job waiting. Finish or remove it first.`
(P0001; `<car>` is the rego, or `Stock 40217` for a car with no rego yet).

Delete paths checked: `remove_car` (both the Phase 35 one and the newer one in `20261222000200_remove_car_flags.sql`
on `phase-35`) goes through the trigger; `reset_demo` was dropped in `20261212000000_remove_switches.sql` (its last
version deleted jobs before cars); `scripts/check-car-note-files.mjs` deletes its jobs before its car. The admin
is refused like everyone else. `everyone_moves_cars.test.sql` section 5 said a car on a job in progress could be
removed; it now checks the refusal, then the removal once the job is done.

## L1. Two-car lock order

`create_task` and `update_task` now lock the two cars of a Move car job in rego order (lower rego first), as
`move_on_finish` does (`order by rego`), and `update_task` locks only the cars that change, in the same order. The
`ponytail:` note about a possible deadlock is gone.

`finish_task` and `cancel_task` now take the tasks lock, then the job's car (Groom and Service jobs only), then the job
rows, because a finish now writes the car's other open job (M1). Lock order everywhere:

1. The tasks table: row exclusive (create, update, finish, cancel), or share row exclusive (`edit_car` while
   registering, and `mark_picked_up` in the newer Phase 35 cars migration).
2. Cars, lowest rego first. In `job_car` the `job car <rego>` advisory lock is taken just before that car's row lock.
3. Task rows. `finish_task` and `cancel_task` lock a Groom or Service job's car before its row and the car's other
   open Groom or Service job.
4. Car notes.

What is left, reasoned through (no pgTAP check can show a lock order, so this part is reasoned, not tested):

- `update_task` locks its own row before any car, and a Move car finish locks its own row before the cars. That's safe
  because the only functions that lock a car first and then task rows (`finish_task`, `cancel_task`) only touch Groom
  and Service rows, and the car of a Groom or Service job can't change (`update_task` refuses it).
- `claim_task`, `start_task`, `release_task` and `update_task` lock a Groom or Service row without ever waiting for a
  car afterwards, so they can make a finish or cancel wait but can't close a loop.
- `remove_car`, `set_car_flag` and the car form lock one car and no task rows.
- Staff-row locks (`lock_staff`, `lock_groomer`, `claim_task`'s own row, `move_to_any`) are as before this fix; nothing
  here adds a staff lock.
- If a deadlock did happen, Postgres cancels one of the two transactions and that person sees "Something went wrong.
  Try again."; no data is lost.

## L2. Moving someone into or out of Service mid-job

`set_staff_team` refuses when the move changes whether the person works the Service queue (`private.works_any`) and
they have a job in progress: `<name> has a job in progress. Try again once it's finished.` (P0001). A groomer works
the groomers' queue in every department, so a groomer can change department mid-job. `claim_task` locks the person's
own row and rechecks their department, and `set_staff_team` locks every staff row first, so a claim can't slip in
between the check and the move.

## L3. Feedback readers' logins and department managers

`set_staff_active` refuses a department manager who turns a feedback reader's login off or on: `This login is managed
by KP Enterprise.` (42501, the words `clear_pin` and the others use). **It is narrower than those functions on
purpose:** a branch manager or general manager can still turn a reader off and on, because `feedback.test.sql`
("RJ turns the flagged reader's login off", "RJ turns it back on") pins that as the existing decision, and turning a
login off can't be used to take it over. If Karlos wants the full `me.role <> 'admin'` guard instead, change
`me.role = 'team_manager'` to `me.role <> 'admin'` in `set_staff_active` and update those two feedback checks.

## L4. Registering a stock car onto a rego that already has an open job

Registering a stock car (`edit_car`) renames its jobs' `rego` and `back_rego` to the new rego. If that rego already
had an open job of the same kind (sent while it wasn't on the Cars list), the car would end up with two open jobs of
one kind. The rename trigger (`private.rename_back_rego`, Phase 36) now refuses that with `job_car`'s words:
`<rego> already has a <Groom|Fill tank|Move car|Service|Other> job waiting.` (22023). It's race-free with the newer
Phase 35 `edit_car`, which holds the tasks lock while registering. Tested in `jobs.test.sql` section 13.

## Docs corrections for the handoff

- Section 2, slice 2 says `lock_groomer` and `move_to_any` were made to understand teams and `seed_tasks` was updated.
  None of the three is re-created by Phase 36; their behaviour is still right (`lock_groomer` checks for an active groomer,
  `move_to_any` moves a person's queued jobs to Any groomer).
- Phase 35's `edit_car` comment "Nothing locks the car to add a job (create_task)" is no longer true: `create_task`
  locks the car through `job_car` (and the tasks table first). Its words "finish_task's order (job, then car)" are now
  "tasks, then car, then job". Both migrations still take the tasks lock first, so there is no deadlock; the Phase 35
  file is not edited.
- Section 6's sentence "a car with an open job can't be marked picked up or removed" is now true for every job type.

## What the demo store and domain helpers must mirror

For `src/domain/jobs.ts` and `src/data/demoStore.ts` (not changed here):

1. **Sending** (`createTask`, about line 477): for a Groom or Service job on a car that is on the list, `statusBefore`
   is the `statusBefore` of the car's other open Groom or Service job (status queued or in progress, same rego, not
   the new job), or the car's status when there is none or that job's `statusBefore` is null. Read it from the tasks
   before the new job is added. `statusOnSend` is unchanged.
2. **Finishing** (`finishTask`): when a Groom or Service job with a non-null `statusBefore` is finished, flagged or
   not, set `statusBefore` on every other open Groom or Service job with the same rego to: flagged Service
   `needs_service`; flagged Groom `needs_groom` if its `statusBefore` was `ready`, else its `statusBefore`; unflagged
   Service `needs_groom`; unflagged Groom `ready`. `statusOnFinish` is unchanged.
3. **Cancelling**: `statusOnCancel` is unchanged.
4. **Removing a car** (`checkNoJobs`): any open job with `rego` or `backRego` equal to the car's rego blocks removal,
   as it already blocks pick-up (drop the `pickUp || t.type === 'Move car'` part). Same words.
5. **Department moves** (`setTeamProblem` in `src/domain/permissions.ts`): after the existing checks, if
   `worksJobs(target) !== worksJobs({ ...target, team })` and the target has a job in progress, return
   `` `${target.name} has a job in progress. Try again once it's finished.` ``.
6. **Registering a stock car** (`editCar`, after the key-taken check): if an open job renamed from the old key (since
   the car was last added) has the same type as an open job whose `rego` or `backRego` is the new rego, refuse with
   `` `${newRego} already has a ${type === 'Groom car' ? 'Groom' : type} job waiting.` ``.
7. **Feedback readers** (L3): nothing to mirror. In the demo only the admin reads feedback, so there is no reader for
   a department manager to turn off.

## Checks

- Red run on the old migrations (tests first): `jobs.test.sql` 19 of 366 failed (M1 11, M2 4, L4 4, some of them
  knock-ons of the first failure in their section); `departments.test.sql` 4 of 94 (L2 2, L3 2).
- Two existing checks changed on purpose: `jobs.test.sql` "the Groom remembers Needs service" now expects Ready (M1),
  and `everyone_moves_cars.test.sql` section 5 (M2, see above).
- Whole pgTAP suite on the dev-1 test stack at the final commit: 21 files, 3738 checks, 0 failed. Again with the newer
  Phase 35 cars migration (49936 bytes), `20261222000200_remove_car_flags.sql` and `remove_car_flags.test.sql` from
  `phase-35` laid over it: 22 files, 3760 checks, 0 failed.
- Regenerated types: no change to `src/data/database.types.ts` (no signature changed).
- `check.sh phase-36-db typecheck unit`: typecheck passed, 1824 unit tests passed.
- Rollback steps: unchanged (no function, trigger or column added or renamed), so not re-run.
