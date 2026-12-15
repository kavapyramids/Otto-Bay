# Phase 35: database fixes from the security review

Branch `phase-35-db` (cut from `phase-35` at `de17e83`). Only `supabase/migrations/20261222000100_cars.sql`,
`supabase/tests/cars.test.sql` and this note change. The migration is not applied anywhere yet (only on the throwaway
pgTAP stack), so it was edited in place. Each fix has a pgTAP case in `cars.test.sql`, written first.

## The fixes

- **M1a. Bringing a car back.** `add_car` and the old app's `save_car` (adding a new car) bring a picked-up car back
  only when that car is registered and the car being added is registered with the same rego. Every other match with a
  car's key is refused like a key in use: "That stock number is already used." for a stock car, "Rego already exists"
  for a registered one. So a picked-up stock car never comes back, a stock number can't equal a picked-up car's rego,
  and a rego can't equal a picked-up stock car's number. (The stock number held by a picked-up car is still refused by
  the unique stock number.)
- **M1b. Registering moves only this car's rows.** When `edit_car` registers a stock car under a new rego, it moves
  only the `tasks`, `task_log` and `car_notes` rows written after the newest `car_removed` for the old key (none: all
  of them). Chosen over an `added_at` column because the log is exact here: a picked-up stock car never comes back
  (M1a) and its row is never deleted, so an earlier car with that key can only have ended through `remove_car`, which
  logs `car_removed` in the same transaction as the delete. `car_picked_up` and a bring-back don't matter for a stock
  car for the same reason. The remove note carried at the same moment is left behind (strictly after).
- **M2. Who un-sells on a bring-back.** A caller who may set flags (`private.sets_car_flags`: sales, team managers,
  branch and general managers, the admin; `set_car_flag` now uses the same helper) brings the car back fresh: not
  sold, not unavailable. Anyone else brings it back still Sold from its original date, with Unavailable as it was. The
  pickup is cleared either way. The pgTAP case where a groomer un-sold a car is replaced.
- **M3. Rollback.** The header now lists the steps in a runnable order: drop `cars_status_kept` (and the other three
  constraints) first, then put the flags back as statuses, delete picked-up and stock cars, drop the new functions
  (with `private.sets_car_flags`) and `private.cars_converted_20261222`, re-run the old function files, drop the
  columns and tables, delete the `schema_migrations` row. `create or replace` keeps each re-created function's grants,
  so none are needed. The old `save_car`, `set_car_status` and `remove_car` sit inside a `do` block in
  `20261221000100_teams.sql` as `execute $sql$ ... $sql$;`, so the header now says to run just that text (from
  `create or replace` to `end $fn$`, plus a semicolon). Proved on the pgTAP stack: migration applied, the header's
  rollback run as one transaction with no error, the four old functions still runnable by `authenticated` and not by
  `anon`, and every pgTAP file from before Phase 35 (`90974dd`, 18 files, 2918 checks) passing on the rolled-back
  database.
- **M4. A groom after the marking.** In `private.old_status_conversion()`, a car becomes Ready when an unflagged
  `Groom car` task with status `done` finished after the marking (with no logged marking: after the row before it, or
  after the life start). Source: "Ready: groomed after it was marked Sold <time>" (or On hold). The old `finish_task`
  (`20261203000100_admin_role.sql`) left a Sold car Sold and logged no `car_status`, so only the task shows it. A car
  set Ready by hand before it was marked still comes back as Needs groom: the log keeps no value for a change by hand.
- **L1. Rename race.** Registering under a new rego takes `share row exclusive` on `tasks` (before the car, in
  `finish_task`'s order) and on `car_notes` (after the car, in `remove_car`'s order). Nothing else locks the car to add
  a job or a note, so this is the narrowest lock that stops one being written under the old key while the rename runs.
  Still possible: a job sent to the old stock number after the rename commits, from a screen not yet refreshed, stays
  under that number (as a job for any rego that isn't a car does today). Not tested for concurrency.
- **L2. Colour names.** `add_colour` uses the bay names' letters: A to Z and the ten macron vowels, plus spaces and
  hyphens, after NFKC, 2 to 20 characters, starting with a letter. Hangul fillers, Cyrillic look-alikes, combining marks
  other than a macron that NFKC folds in, and accented letters are refused.
- **L4. Who added a colour.** Signed-in staff can read `colours.name` and `colours.paint` only. `supabaseStore.ts`
  already selects only `name, paint`.
- **L6. A rego the same as the stock number.** Allowed: the car is marked registered, keeps its key, logs
  `car_registered` (note: the stock number) and then `car_saved`. Changing or clearing the stock number at the same time
  is refused with "The rego is the same as the stock number, so keep the stock number." (22023), not a raw 23514.
- **L8. The record of converted cars.** Kept in `private.cars_converted_20261222` (rego, old status, new status,
  `sold_at`, unavailable, source), no grants. Drop it with `old_status_conversion()` in Phase 36.
- **L9. Colours that differ only in capitals.** The migration now stops with "Cars have colours that differ only in
  capitals: <list>. Make each one spelling first." when two cars' colours, or a car's and a starting colour, differ
  only in capitals. No spelling wins silently. Step 0 below lists them first. Not a pgTAP case (the check runs inside
  the migration); checked by hand on the pgTAP stack at version `20261222000000`: a car's `grey` against the listed
  `Grey`, and two cars' `teal` and `Teal`, each stop the migration with that message; two cars' `Teal` doesn't.
- **L10. Picking up a car with a job.** `mark_picked_up` refuses while the car has a job that isn't done or cancelled:
  "<label> still has a job waiting. Finish or remove it first." (P0001).

Accepted, not fixed: **L3** there is no way to delete a colour in the app; **L5** a stock number held by a kept
picked-up row can't be reused; **L7** an old app between the migration and the new deploy behaves as described in
`phase-35.md`.

## What the demo store and screens must change to match

- `src/domain/carRules.ts` `cleanColourName`: replace the `\p{L}` classes with the same allow-list after NFKC: a first
  character from A-Z, a-z and the ten macron vowels (U+0100, U+0112, U+012A, U+014C, U+016A, U+0101, U+0113, U+012B,
  U+014D, U+016B), then 1 to 19 more from those plus space and hyphen. Drop the combining-mark range (U+0300 to
  U+036F) from the class: NFKC already folds a typed macron into its vowel.
- `src/data/demoStore.ts` `editCar`: when registering with a rego equal to the car's own stock number, refuse a changed
  or cleared stock number with "The rego is the same as the stock number, so keep the stock number."
- `src/data/demoStore.ts` `markPickedUp`: refuse while the car has a task that isn't done or cancelled, with
  "<label> still has a job waiting. Finish or remove it first." (label: the rego, or "Stock <number>").
- Bring-back (M1a, M2) and the rename scope (M1b) already match the demo store.

## Step 0: read-only checks on live, before approving the migration

The conversion preview (the body of `private.old_status_conversion()`; `now()` stands in for "no logged marking"):

```sql
begin read only;
with marked as (
    select c.rego, c.status::text as old_status,
           (select max(r.at) from public.task_log r where r.rego = c.rego and r.action = 'car_removed') as life_start
    from public.cars c
    where c.status::text in ('sold', 'on_hold')
  ), changes as (
    select l.rego, l.at,
           exists (select 1 from public.task_log f where f.action = 'finished' and f.at = l.at and f.staff_id = l.staff_id)
             as groom,
           row_number() over (partition by l.rego order by l.at desc, l.id desc) as back
    from marked m
    join public.task_log l on l.rego = m.rego and l.action = 'car_status'
      and l.at > coalesce(m.life_start, '-infinity'::timestamptz)
  ), picked as (
    select m.rego, m.old_status, m.life_start,
           case when not last.groom then last.at end as marked_at,
           case when last.groom then last.at else prev.at end as before_at,
           case when last.groom then true else prev.groom end as before_groom
    from marked m
    left join changes last on last.rego = m.rego and last.back = 1
    left join changes prev on prev.rego = m.rego and prev.back = 2
  ), groomed as (
    select p.*,
           (select max(t.finished_at) from public.tasks t
            where t.rego = p.rego and t.type = 'Groom car' and t.status = 'done' and not t.flagged
              and t.finished_at > coalesce(p.marked_at, p.before_at, p.life_start, '-infinity'::timestamptz)) as groomed_at
    from picked p
  )
  select g.rego, g.old_status,
         case when g.groomed_at is not null or g.before_groom then 'ready' else 'needs_groom' end,
         case when g.old_status = 'sold' then coalesce(g.marked_at, now()) end,
         g.old_status = 'on_hold',
         case when g.groomed_at is not null
                then 'Ready: groomed after it was marked ' || case when g.old_status = 'sold' then 'Sold ' else 'On hold ' end
                     || to_char(g.groomed_at at time zone 'Pacific/Auckland', 'YYYY-MM-DD HH24:MI')
              when g.before_groom
                then 'Ready: a groom finished ' || to_char(g.before_at at time zone 'Pacific/Auckland', 'YYYY-MM-DD HH24:MI')
              when g.before_at is not null
                then 'Needs groom: changed by hand ' || to_char(g.before_at at time zone 'Pacific/Auckland', 'YYYY-MM-DD HH24:MI')
                     || ' to a status the log does not keep'
              when g.marked_at is not null then 'Needs groom: no change before it was marked'
              else 'Needs groom: no history' end
  from groomed g
  order by g.rego;
rollback;
```

The colours checks (updated by the final review fixes below). The migration first tidies each car's colour (spaces
trimmed, runs of spaces made one; a name that is only spaces is left as it is), then checks and lists them.

The first lists colours that aren't starting colours (they join the list with the Grey paint, under their tidied name).

The second lists near-duplicates after the tidy and ignoring capitals: each row is one colour with the spellings the
cars have (in quotes, so spaces show). `stops_the_migration` must be false on every row: true means two spellings
still differ in capitals after the tidy, and the migration stops. Make each one spelling (on the Map) before applying.
Rows with false differ only in spaces, and the migration makes them one colour.

The third lists colours that break `add_colour`'s rules (after NFKC, the tidy: A to Z, the macron vowels, spaces and
hyphens, 2 to 20, starting with a letter). They are kept as they are; this is only so they are known.

```sql
select colour, count(*) from public.cars
where colour not in ('White', 'Pearl white', 'Silver', 'Grey', 'Gunmetal', 'Black', 'Red', 'Maroon', 'Blue',
  'Dark blue', 'Green', 'Yellow', 'Orange', 'Brown', 'Beige', 'Gold', 'Purple')
group by colour order by colour;

with s as (
  select colour as v, true as on_car from public.cars
  union all
  select unnest(array['White', 'Pearl white', 'Silver', 'Grey', 'Gunmetal', 'Black', 'Red', 'Maroon', 'Blue',
    'Dark blue', 'Green', 'Yellow', 'Orange', 'Brown', 'Beige', 'Gold', 'Purple']), false
), t as (
  select v, on_car, regexp_replace(trim(v), ' {2,}', ' ', 'g') as tidied from s
)
select lower(tidied) as colour, string_agg(distinct '"' || v || '"', ', ') as spellings,
       count(distinct tidied) > 1 as stops_the_migration
from t
group by lower(tidied)
having bool_or(on_car) and (count(distinct v) > 1 or bool_or(v <> tidied))
order by 1;

with m as (
  select chr(256) || chr(274) || chr(298) || chr(332) || chr(362) || chr(257) || chr(275) || chr(299) || chr(333)
         || chr(363) as macrons
), t as (
  select colour, regexp_replace(trim(normalize(colour, NFKC)), ' {2,}', ' ', 'g') as v from public.cars
)
select t.colour, count(*) from t, m
where length(t.v) not between 2 and 20
   or t.v !~ ('^[A-Za-z' || m.macrons || '][A-Za-z' || m.macrons || ' -]+$')
group by t.colour order by t.colour;
```

Regos stay in the chat, never in git.

## Checks (dev server `dev-1`, at `37936ce`; the commit after it changes only this note)

- Typecheck PASS; unit tests 1743 of 1743 pass (the paint and seed tests that read this migration included).
- pgTAP on the `groomers-bay` test stack after a clean `supabase db reset`: 19 files, 3270 checks, 0 failing
  (`cars.test.sql` 349). One earlier run straight after a reset counted 3269, also with none failing.
- The new `cars.test.sql` against the old migration (`de17e83`, with stubs for the new table and helper): 35 checks
  fail, covering every fix above but L9 and the rollback, which were checked by hand as described.
- Regenerated database types: identical to `src/data/database.types.ts` (the new helper and table are private, and
  column grants don't show in the types).

## Final review fixes

A last read-only security review of Phase 35 found nothing Critical, High or Medium, and six Lows in
`20261222000100_cars.sql`. The migration had not been applied anywhere, so it was changed in place. Tests first in
`9569b55`, the fixes in `0a3575e`.

1. **Lock before the colours step.** The other car colours went into `public.colours` before the first
   `alter table public.cars` locked the table, so an old app's `save_car` could commit a car with a colour not yet in
   the list, and `cars_colour_fkey` would then fail and roll the whole migration back. The migration now takes
   `access exclusive` on `public.cars` just before it first reads cars (after `colours` is made). Why access
   exclusive and not share row exclusive: the first `alter table` takes access exclusive anyway, and raising a
   weaker lock to it later could deadlock with a save that read a car (access share, or row share from
   `select ... for update`) and then writes it (row exclusive, blocked by share row exclusive). Taking the strongest
   lock once means nothing is ever raised. The order is the one the reviewed migration already had: `staff` (locked
   by the `colours` foreign key) first, then `cars`; `tasks` and `car_notes` are only touched after that, as before,
   and no app function locks `cars` and then `staff`. Board reads wait for the few seconds the migration runs, as
   they already did behind the `alter table`. It is in a `do` block because the Supabase CLI refuses a plain
   `lock table` outside one (as in `20261219000000_one_notes.sql`); the lock is held to the end all the same. Not
   testable in pgTAP (one session); proved by the by-hand runs below finishing, and by reasoning.
2. **Picking up takes the job lock.** `mark_picked_up` now takes `lock table public.tasks in share row exclusive
   mode` first, the lock `edit_car` takes to register, so no job can be added to the car between the open-job check
   and the pickup. Order: jobs, then the car (no `car_notes`). Every function that locks a job row and a car does
   jobs first, so this can't deadlock. `create_task` is unchanged (Phase 36 adds the picked-up refusal there).
3. **Columns are one list.** `set_car_columns` refuses a list of lists with 22023 `Send the columns as one list.`
   An empty or missing list still gets `Pick at least one column.` first.
4. **A rego is never another car's stock number, and the reverse.** `add_car` and `edit_car` refuse with P0001
   `That rego is another car's stock number.` and `That stock number is another car's rego.` (the second only
   against a registered car's rego; a stock car's key is its stock number, which already gets
   `That stock number is already used.`). The car's own stock number and rego don't count, so registering stock car
   40400 with rego 40400 still works. The old app's `save_car` can only set a rego, so it refuses a new car whose rego
   is another car's stock number with the first words. Regos and stock numbers are kept in capitals by their checks,
   so the comparison is case-insensitive. To keep two saves from racing past each check, `add_car`, `edit_car` and
   `save_car` take one transaction advisory lock first (`ponytail:` comment in `add_car`: one lock for every car
   save, milliseconds each; per-key locks if it ever waits). No migration-time clash check was added: `stock_no` is
   created empty by this same migration, so no existing row can clash.
5. **Colour names tidied.** Before the capitals check, the migration trims each car's colour and makes runs of
   spaces one (as `add_colour` does), so "White " joins "White". The cars are updated in the same step, so the
   foreign key holds. A name that is only spaces is left as it is. Names that break `add_colour`'s rules are kept,
   and step 0 lists them. The rollback steps are unchanged; the tidied names stay (noted in the header).
6. **Blank make.** `add_car` and `edit_car` refuse a make that is blank after trimming with 22023
   `Type the make and model.` instead of the raw constraint error.

The demo store should say the same words for 3, 4 and 6 (not changed here; app code was out of scope).

### Checks (dev server `dev-1`, at `0a3575e`; the commit after it changes only this note)

- `cars.test.sql` at `9569b55` (new tests, old migration): 14 of 370 checks fail, covering fixes 2, 3, 4 and 6.
- Fix 5 by hand: reset to `20261222000000`, cars with "teal blue" and "Teal  blue " stop the migration with the
  capitals message and change nothing; cars with "Teal  blue", "Teal blue ", "White ", "   " and "Navy2" apply,
  ending as "Teal blue", "Teal blue", "White", "   " and "Navy2", with every car colour in the list. The step 0
  queries listed each case as expected.
- After a clean `supabase db reset`: 19 files, 3291 checks, 0 failing (`cars.test.sql` 370).
- Regenerated database types: identical to `src/data/database.types.ts`.
- Typecheck PASS; unit tests 1794 of 1794 pass.
