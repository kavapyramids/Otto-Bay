# Phase 35: Cars

Branch `phase-35`, cut from `phase-34` at `90974dd` (Phase 34 is an open pull request, not merged or live). One pull
request for the whole phase. Built in slices: 1 database and alert rules, 2 data layer and demo store, 3 car form and
Map pop-up, 4 Cars page, 5 nav and docs.

Piece notes (kept as they were written; folded into the sections below): [database fixes](phase-35-db-fixes.md),
[the car form and Map pop-up](phase-35-form.md), [the Cars page](phase-35-cars-page.md).

## Owner's decisions (Karlos, from `phase-33.md`, 15 Dec 2026)

1. **New / Used:** two buttons at the top of the car form. A label only; everyone sees every car.
2. **Registered:** a switch, on by default. Off swaps Rego for Stock number. No guessing from the characters typed and
   no helper text under either field.
3. **Colour:** type to filter, add a new colour for everyone at once (no permissions), with a small swatch. A new colour
   takes the closest existing paint; no extra colour system.
4. **Status:** chosen once, when the car is first added. After that it changes only through jobs (Phase 36). The Send a
   job button stays beside it.
5. **Sold / Unavailable:** flags beside the status, so a car can be Sold and Needs groom. Set only by sales and the
   manager roles.
6. **Notes** heading without "(optional)".
7. **Cars page:** no filter row. Columns in this order: Rego, Stock number, Colour, Make and model, Body type, Status,
   Notes (holds the Sold tag and date), Where, Last change. Click a heading to sort, again to reverse; right-click a
   heading to choose the columns, remembered per person (on the account; a Columns button on a phone).
8. **Nav:** Office, Map, Cars, Calendar, Reports, Staff. Groomers: My jobs, Map, Cars, Calendar.
9. A sold car stays until it is picked up, then is kept 30 days. Nothing is deleted automatically.

## Owner's answers, 15 Dec 2026 (binding)

1. **Today's Sold and On hold cars on live:** each goes back to the status it had before it was marked Sold or On hold
   (read from its history), or Needs groom if there is no record. A car that was Ready stays Ready. It keeps its Sold
   or Unavailable flag.
2. **Status until Phase 36:** a Needs groom / Ready button pair on the car's Map pop-up, not on the car form.
3. **Picked up:** on a sold car, Remove car becomes "Picked up", for everyone. The car leaves the yard and stays on the
   Cars page for 30 days. An unsold car keeps Remove car.
4. **Cars page row click:** opens the car on the Map, or its History if it has been picked up. No new details window.

## Owner's approval of the mock-up, 15 Dec 2026 (binding)

The owner approved the Phase 35 mock-up (artifact: Ottobay designs: Phase 35 cars) as the build spec for the
screens, with two changes:

5. **Phone pop-up position:** on a phone, the car's Map pop-up and the car form sit higher, centred on the screen, and
   may cover the map. No bottom-anchored sheet for these on a phone. The laptop side panel is unchanged.
6. **Add a car:** the status field's label is "Set status". After the car is added, its status is not editable on the
   form; it changes by sending a job (and, until Phase 36, the Needs groom / Ready pair on the Map pop-up, per answer 2).

No database change for either.

## Still open (built on the recommended answer; ask Karlos)

- Q4: a picked-up car that comes back with the same rego reuses its record and keeps its history (built: `add_car`, and
  the old app's `save_car` with "new", bring it back with its flags and pickup cleared).
- Q5: a stock car is registered later by switching Registered on in Edit details and typing the rego; its jobs, notes
  and history follow (built: `edit_car`).
- Q6: no reason field for Unavailable; people write it in Notes.
- Q7: the Cars page's Notes column shows the Sold or Unavailable tag, the sold line and the newest car note
  (`car_notes_latest`, no author).
- Q8: New or Used is blank on the cars there are now and required when adding a car.
- Q9: stock numbers are letters and numbers, up to 8, like a rego.
- New in slice 1 (defaults chosen, say if wrong): a car's rego can't be changed or taken away in Edit details, and a
  stock car's stock number can't be changed until it is registered (both would rewrite its history); nobody can remove
  a colour from the shared list in the app; a car picked up more than 30 days ago stays in the table (nothing deletes
  it), and the app just stops showing it.

## Data design as built (slice 1)

Migrations: `20261222000000_cars_enum.sql` (new history actions `car_flag`, `car_picked_up`, `car_registered`,
`colour_added`) and `20261222000100_cars.sql` (everything else, one transaction). Both pure ASCII with LF line ends.

**`public.cars`, new columns.** `registered` (boolean, default true; off: no rego yet, the key `rego` holds the stock
number), `stock_no` (`^[A-Z0-9]{1,8}$`, unique, optional on a registered car), `new_or_used` (`new` or `used`, blank on
the existing cars), `sold_at` (the Sold flag and its time), `unavailable` (boolean, the old On hold), `picked_up_at` (a
sold car that left the yard; the row stays), `changed_at` (Last change; every write sets it; on the existing cars it is
their newest history row, or the migration time).
Checks: `cars_status_kept` (status is `needs_groom` or `ready`; the `car_status` type keeps `sold` and `on_hold`
because Postgres can't drop enum values), `cars_key_fits` (registered, or the key is the stock number),
`cars_picked_up_fits` (only a sold car out of the yard is picked up), `cars_colour_fkey` (the colour is in
`public.colours`). `cars.rego` stays the one key everywhere: `tasks`, `task_log`, `car_notes`, alerts and
`/yards?car=KEY`. No other table stores a rego (checked: nothing in `private`, and photos are keyed by note or job).

**`public.colours`** (name, paint, added_by, added_at): the 17 starting colours are their own paints (White, Pearl
white, Silver, Grey, Gunmetal, Black, Red, Maroon, Blue, Dark blue, Green, Yellow, Orange, Brown, Beige, Gold, Purple);
any other colour a car has at the migration joins with paint Grey. Unique ignoring capitals. Read by staff (RLS);
no direct writes. Not in the realtime publication: `add_colour` logs `colour_added`, which pings every open app
(`board_pings`), so lists refresh like everything else.

**`public.staff_prefs`** (staff_id, car_columns text[]): each person reads only their own row (RLS, as
`alert_settings`). No row means every column.

### Functions (all `security definer`, empty `search_path`, `private.caller()` first; the new ones run for `authenticated` only)

| Function | Who | Returns | What |
|---|---|---|---|
| `add_car(p_rego, p_registered, p_stock_no, p_new_or_used, p_make, p_colour, p_status, p_body_type = null, p_yard = null, p_slot = null, p_note = null)` | everyone | void | New car. Empty rego or stock number counts as none. Status `needs_groom` or `ready`. A key that belongs to a picked-up car brings it back (flags and pickup cleared, history kept). Logs `car_saved` |
| `edit_car(p_key, p_registered, p_rego, p_stock_no, p_make, p_colour, p_new_or_used = null, p_body_type = null, p_yard = null, p_slot = null, p_note = null)` | everyone | void | Details and bay of a car on the board (`p_key` is its key now). A different bay logs `car_moved` (alerts, as before), else `car_saved`. A stock car with Registered on is renamed to `p_rego` in `cars`, `tasks`, `task_log` and `car_notes` (one transaction, row lock), logging `car_registered` with the old stock number as the note. Never touches status or flags. Blank New or Used keeps the car's. Body type null = the guess. Yard and slot left out = not parked |
| `set_car_flag(p_rego, p_flag, p_on)` | sales, team managers, branch and general managers, admin | void | `p_flag` `sold` (sets or clears `sold_at`) or `unavailable`. Only a real change is logged: `car_flag`, note `Sold`, `Not sold`, `Unavailable` or `Available` |
| `mark_picked_up(p_rego)` | everyone | void | Sold cars only: `picked_up_at = now()`, bay freed. Logs `car_picked_up` |
| `remove_car(p_rego, p_note = null)` | everyone | void | As before, but refuses a sold car, and an Unavailable car for anyone who can't change the flags (`20261222000200_remove_car_flags.sql`) |
| `set_car_status(p_rego, p_status)` | everyone | void | Same signature (old app and the stop-gap pair). `needs_groom`/`ready` as before; `sold`/`on_hold` set the matching flag through `set_car_flag` (its role rule) |
| `save_car(...)` (8 arguments, unchanged) | everyone | void | For an app from before this release: as before, plus the colour must be in the list, `changed_at`, and "new" on a picked-up car brings it back as Needs groom |
| `finish_task` | groomers, admin | void | An unflagged Groom job makes its car Ready, sold or not, unless the car is picked up |
| `add_colour(p_name, p_paint)` | everyone | text (the name stored) | NFKC, trimmed, runs of spaces made one, capital first letter; letters (macrons too), spaces and hyphens, starting with a letter, 2 to 20. A name already in the list (any capitals) returns that name. 5 new a person in 24 hours, 80 added in all. Logs `colour_added` (no rego, note = the name) |
| `set_car_columns(p_columns text[])` | everyone | void | At least one, each once, from `rego, stock, colour, model, body, status, notes, where, changed`, in the order given |
| `car_notes_latest()` | everyone | table (rego, body, at) | Each car's newest note, for cars on the board and those picked up in the last 30 days |

Helpers (no grants): `private.old_status_conversion()`, `car_label`, `car_key`, `board_car`, `check_bay`,
`check_body_type`, `check_colour`, `car_note`, `log_car_save`. `private.seed_cars()` (local stack only) now loads the
sample cars with the flags and New or Used.

### Refusals people see

| Words | SQLSTATE | From |
|---|---|---|
| Only sales and managers can change Sold or Unavailable. | 42501 | `set_car_flag`, `set_car_status` (sold, on_hold) |
| Pick Sold or Unavailable. | 22023 | `set_car_flag` (bad flag or no on/off) |
| Pick New or Used. | 22023 | `add_car`, `edit_car` (a value that isn't new or used) |
| Type the stock number. | 22023 | Registered off with no stock number |
| Stock numbers are letters and numbers, up to 8. | 22023 | |
| Regos are letters and numbers, up to 8. | 22023 | Registered on with a bad or empty rego |
| That stock number is already used. | P0001 | Also a stock car whose number is another car's key |
| Rego already exists | P0001 | Existing words (`add_car`, `edit_car` registering, `save_car`) |
| A new car starts as Needs groom or Ready. | 22023 | `add_car` |
| A car with a rego stays registered. | 22023 | `edit_car` |
| A car's rego can't be changed. | 22023 | `edit_car` |
| Register the car before changing its stock number. | 22023 | `edit_car` |
| Pick a colour from the list. | 22023 | `add_car`, `edit_car`, `save_car` |
| Pick a body type from the list. | 22023 | Existing words |
| Only a sold car can be picked up. | P0001 | `mark_picked_up` |
| GBA101 is sold. Mark it picked up instead. (or "Stock 40217 is sold. ...") | P0001 | `remove_car` |
| GBA101 is unavailable. Ask sales or a manager to remove it. (or "Stock 40217 is unavailable. ...") | 42501 | `remove_car`, for groomers (a sold car gets the sold words first) |
| GBA101 has been picked up. | P0001 | Any change to a picked-up car except adding it again |
| Unknown car: GBA101 | P0001 | Existing words |
| Slot A1-2 is taken by GBA101. (or "by Stock 40217.") | P0001 | Existing words, now with the label |
| Colour names use letters, spaces and hyphens, 2 to 20 of them. | 22023 | `add_colour` |
| Pick the closest paint for this colour. | 22023 | `add_colour` |
| You've added 5 colours today. Try again tomorrow. | P0001 | `add_colour` |
| The colour list is full. Ask your manager. | P0001 | `add_colour` |
| Pick at least one column. / That column isn't on the Cars page. / Each column can be picked once. | 22023 | `set_car_columns` |

### Sold and On hold become flags: how the earlier status is picked (owner's answer 1)

The only record of a status change is a `car_status` row in `task_log` (kept for good; nothing prunes it). It holds
no value: a change by hand (`set_car_status`) could have been to any of the four statuses. One kind is certain:
`finish_task` logs `car_status` in the same transaction (same time, same person) as the `finished` row, and it only
ever makes a car Ready. So for each Sold or On hold car, counting only rows since it was last removed (a car added
again starts as Needs groom):

- the marking is its newest `car_status` row, when that row was a change by hand;
- the row before the marking (or the newest row itself, when that is a groom, so the marking wasn't logged) decides:
  a finished groom means **Ready**; a change by hand means **Needs groom** (its value is not recorded and could even
  have been Sold or On hold, which is never brought back); no row means **Needs groom** (every car is added as Needs
  groom);
- Sold keeps `sold_at` = the marking's time, or the migration time when there is no logged marking; On hold becomes
  `unavailable`.

Edge cases (each is a pgTAP case in `cars.test.sql`): prior Ready by a groom stays Ready; prior Needs groom by hand is
Needs groom; marked while a groom was in progress is Needs groom (Being groomed was never a stored status), and that
groom finishing now makes it Ready; no history at all is Needs groom, sold from now; Sold then On hold is Unavailable
only, Needs groom (the Sold in between is never brought back, and the car is not marked Sold); a car removed and added
again ignores its earlier history; a Sold set without a log row falls back to the groom before it. A car that was
Ready by hand (not by a groom) before it was marked comes back as Needs groom: the log can't tell that Ready from any
other hand change. The preview below shows each car's source so Karlos can fix any of them afterwards with the
Needs groom / Ready pair.

The migration prints each converted car in its output (`Cars that were Sold or On hold: N. REGO sold -> ready (...)`).
No car is deleted and no rego changes.

**Read-only preview on live, before approving the migration:** the query is in "Live steps, in order", step 0 (it shows each car's source, including a groom finished after the marking, and the colours checks).

### An app from before this release, after the migration (until the new app is live)

- A car that was Sold or On hold shows with its new status (Needs groom or Ready) and no Sold or On hold tag; the old
  app reads only the status.
- The old Sold and On hold buttons: for sales, team managers, managers, the general manager and the admin they set
  the flag (the old app shows no change, since the status stays); a groomer gets "Only sales and managers can change
  Sold or Unavailable." Needs groom and Ready work as before.
- Remove car on a sold car says "GBA101 is sold. Mark it picked up instead." and the old app has no Picked up button.
- Adding, editing and moving cars work as before (the old colour list is all in the new one). A new car from the old
  app is registered with New or Used blank.
- The new history rows (flags, pickups, registering, colours) aren't shown by the old app.
- An old `send-alerts` still works; it names a stock car by its bare number. No stock car can exist until the new app
  is live.

## Slice 1 built (15 Dec 2026, not pushed to origin, not live)

Files: the two migrations; `supabase/tests/cars.test.sql` (new); `everyone_moves_cars`, `teams` and `admin_role`
tests updated (On hold through `set_car_status` is now the Unavailable flag; groomers can't set it);
`_shared/alertRules.ts` (`carLabel`; `AlertInput.car` names a stock car "Stock 40217" in the car-moved and car-ready
alerts; `ReadyCar.registered` for the ready email) with tests in `src/domain/alertRules.test.ts`; `send-alerts` loads
the car's `registered` for those; `src/data/database.types.ts` regenerated on the test stack (generator output, byte
for byte); type-only fixes: the four new actions in `LogEntry['action']` (`src/data/store.ts`) and the new car columns
in `src/data/rows.test.ts`'s rows.

Departures from the blueprint, and why:
- `add_car` and `edit_car` argument order: the required ones first, then the optional ones with defaults, so the
  generated types make them optional and the app can leave them out (with no defaults every argument would be a
  required non-null string). `edit_car` takes `p_key` (the key now) and `p_rego` (the rego) separately: one argument
  can't carry both when a stock car is registered.
- Colours are not added to the realtime publication: since `20261125000000_realtime_log_only.sql` the app only listens
  to `board_pings`, which every `task_log` row (so every `colour_added`) adds.
- More refusals than the blueprint listed (table above): a bad rego, a colour not in the list, changing or removing a
  rego, changing a stock car's number before it is registered, a bad flag, a column picked twice, and any change to a
  picked-up car.
- The conversion follows owner's answer 1, not the blueprint's "both become Needs groom"; the rule above is the
  strictest reading of the log (only a finished groom proves Ready).
- `private.old_status_conversion()` stays after the migration (no grants) so pgTAP can test the conversion; it returns
  nothing once no car is Sold or On hold. Drop it in Phase 36.
- `save_car` with "new" on a picked-up car brings it back (as `add_car` does), so the old app can add a returning car.
- `set_car_status` loses an old quirk (`and p_status <> 'sold'` in its role check, which let any role through for Sold).
- `src/data/seed.ts` is unchanged. `private.seed_cars()` is re-created with the flags and New or Used (GBA303 Ready and
  Sold, GBA525 Needs groom and Unavailable, GBC727 Needs groom and Sold). The tuple test in `demoStore.test.ts` still
  reads `20261202000000_two_yards.sql`; slice 2 changes `seed.ts` and points that test at `20261222000100_cars.sql`
  (the tuples gain New or Used and the two flags).
- Only the car-moved and car-ready alerts and the ready email use the label. New-job, reminder and flag texts still show
  the bare key (`title(task)` has no car); a stock car there reads "Groom car 40217".

Checks (dev server, at `9a7981e`, the last code commit): typecheck, lint (0 errors, 6 warnings), unit 1697/1697
(109 files), build, e2e 282 passed and 32 skipped. pgTAP on the `groomers-bay` test stack after a clean
`supabase db reset` with these exact files (MD5s checked against `git show HEAD`): 19 files, 3215 checks, 0 failing
(`cars` 294, `everyone_moves_cars` 194, `teams` 163, `admin_role` 161, `booked_jobs` 121, `car_notes` 325). The
migration printed nothing visible through the CLI; on the test stack's sample data it turned its one Sold car (no
history) into Needs groom and Sold. An earlier e2e run had one failure from `ERR_NETWORK_CHANGED` while I restarted
the test stack's containers at the same time; the clean rerun above passed.

## For slices 2 to 5

- Load cars with the new columns; `state.cars` keeps meaning cars on the board (`picked_up_at` null); picked-up cars in
  the last 30 days go in a separate list. Older picked-up rows stay in the table, so filter by date.
- Status is only `needs_groom` or `ready`. Sold is `sold_at` (show its date), Unavailable is `unavailable`. Normalise a
  demo store saved before this release (`sold` and `on_hold` statuses) the same way: Needs groom with the flag.
- Calls: `add_car` (with "new" or "used", the status, Registered, rego or stock number; empty strings count as none),
  `edit_car` (always send the yard and slot, or the car is unparked, and the body type, or the guess is used),
  `set_car_flag` (hide it from groomers), `mark_picked_up` (Picked up replaces Remove car on a sold car, for everyone),
  `remove_car`, `set_car_status` (the Map pop-up's Needs groom / Ready pair only), `add_colour` (returns the stored
  name), `set_car_columns`, `car_notes_latest`, and read `colours` and `staff_prefs` as tables.
- `carLabel(car)` from `_shared/alertRules.ts` is the label everywhere ("GBA101" or "Stock 40217"); pass
  `car: { rego, registered }` in `AlertInput` for the in-app car-moved and car-ready banners.
- `finish_task` makes a sold car Ready now (`readyAfterFinish` in `src/domain/cars.ts` and the demo store must drop
  "unless sold").
- History lines for the new actions: `car_flag` (note says what), `car_picked_up`, `car_registered` (note is the old
  stock number), `colour_added` (no rego; note is the colour). Admin rows stay hidden from everyone but an admin.

## Final review (16 Dec 2026)

A last read-only security review found nothing Critical, High or Medium. Six Lows were fixed in the migration: `cars` locked before the colours step, picking up takes the job lock, columns must be one list, a rego is never another car's stock number and the reverse, colour names tidied, and a blank make refused (details in `phase-35-db-fixes.md`). The demo store gives the same words. pgTAP after a clean `supabase db reset`: 19 files, 3291 checks, 0 failing (`cars.test.sql` 370).

An automated review then found one real gap: a groomer could clear Unavailable by removing the car and adding it again
(`remove_car` let anyone remove an Unavailable car, and `add_car` makes a fresh car with no flag). The two migrations
were already on the dev server test copy and in the pull request, so a third, `20261222000200_remove_car_flags.sql`,
re-creates `remove_car` unchanged except for one rule: an Unavailable car is refused with 42501 "<car> is unavailable.
Ask sales or a manager to remove it." unless the caller's role passes `private.sets_car_flags`. A sold car still gets the
sold words first. The demo store gives the same words, and the Map pop-up shows them like its other refusals.
Every other way a flag could be lost was checked and is already closed:
- `add_car` on a key on the board is refused ("Rego already exists" / "That stock number is already used."); on a
  picked-up car it brings it back still Sold and Unavailable for anyone who can't change the flags.
- `save_car` (an app from before this release) never touches the flags of a car on the board, keeps them when it
  brings back a picked-up car, and "new" on a car on the board is refused.
- `edit_car` never touches status or flags; registering a stock car renames the same row, so the flags go with it.
- `mark_picked_up` needs Sold and keeps `sold_at` and `unavailable`; bringing the car back keeps them (above).
- `set_car_status` routes Sold and On hold through `set_car_flag` (42501 for groomers); Needs groom and Ready don't touch
  the flags. `finish_task` only sets Ready.
- Nobody can write `cars` directly (insert, update and delete revoked since `20261201000000_audit_hardening.sql`).
- `reset_demo` was dropped (`20261212000000_remove_switches.sql`); `private.seed_cars()` has no grants.
- Saving a yard layout refuses while cars are in bays it would drop ("Move ... out of bay ... first."), and no foreign
  key removes cars. No Edge Function writes `cars`.

pgTAP `remove_car_flags.test.sql` (22 checks): 17 ok and 5 not ok on the stack without the new migration, 22 ok with it.

## Live steps, in order (the whole phase; Karlos's OK for each)

Nothing is on live. Phase 34 is live already (15 Dec 2026). The three migrations are reviewed and frozen: take the byte
length and MD5 again from `git show HEAD:<path>` on the merged `main` (the working copy on Windows has CRLF line ends;
the committed files are pure ASCII with LF) and compare before applying.

| File | Bytes | MD5 |
|---|---|---|
| `supabase/migrations/20261222000000_cars_enum.sql` | 821 | `5d911204ef9eaf04cb65e0c02cfaa1bf` |
| `supabase/migrations/20261222000100_cars.sql` | 49936 | `40816d5fff444af85cf9c346cd7a6170` |
| `supabase/migrations/20261222000200_remove_car_flags.sql` | 2803 | `54fcf3e5ac980e99cdbd9c93fdd3fa56` |

0. **Read-only checks on live, before approving the migration.** Counts and any unexpected source go in the chat only;
   regos stay out of git. Karlos looks over the list before step 2. If the second colours query shows `true` in
   `stops_the_migration` on any row, make each colour one spelling on the Map first, or the migration stops.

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

   The colours checks The migration first tidies each car's colour (spaces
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

1. **Apply `20261222000000_cars_enum.sql`** through the Supabase CLI or MCP (`apply_migration`), after checking the
   text against the table above. It must be applied (and committed) on its own before step 2.
2. **Apply `20261222000100_cars.sql`** at a quiet time, the same way. One transaction with `lock_timeout` 5s; if it
   times out, apply it again. Keep its output: it lists each car that was Sold or On hold and the status it got. From
   here until step 4 an open old app behaves as described above. The migration stops with a message, changing
   nothing, if two cars' colours still differ in capitals after the spaces are tidied.
2a. **Apply `20261222000200_remove_car_flags.sql`** straight after step 2, the same way, after checking its text against
   the table above. It only re-creates `remove_car` (same grants), so it is quick and an open old app is unaffected.
3. **Redeploy `send-alerts` only.** `_shared/alertRules.ts` and `send-alerts/index.ts` changed, and `send-alerts` is the
   only function that imports `alertRules.ts`; `manage-staff`, `forgot-pin` and `pin-sign-in` are unchanged. Not
   between 03:55 and 06:00 UTC (the reminder runs). An old `send-alerts` keeps working with the new database meanwhile.
4. **Deploy `main` to production** through the Vercel API as usual (see CLAUDE.md), then check `/`, `/office`,
   `/groomer` and `/cars` load.
5. **Post-checks (read-only):** the migration is in the history with the right version; `select count(*) from
   public.cars where status::text not in ('needs_groom','ready')` is 0; a manager signs in, opens Cars and the Map and
   looks over the cars that were Sold or On hold (now flagged), putting any status right with the Needs groom / Ready
   pair; add and edit a car only with Karlos's OK (the live data is real: no test cars).
6. Regenerate nothing on live: `src/data/database.types.ts` is from these migrations.

**Rollback.**
- App first: redeploy the previous production deployment, then `send-alerts` from Phase 34's `main` (v29's source).
- `20261222000200` (undo it first): its header says how: run the `remove_car` text from section 7 of
  `20261222000100_cars.sql` unchanged (grants are kept), then delete its `schema_migrations` row.
- `20261222000100`: its header holds the runnable steps, in order: drop `cars_status_kept` and the other three
  constraints, put the flags back as statuses (a car with both becomes Sold; the status each had before is lost
  again), give a rego to or delete cars with no rego or picked up, drop the new functions and tables and
  `private.sets_car_flags` helper, re-run the old function files (the old `save_car`, `set_car_status` and `remove_car`
  sit inside a `do` block in `20261221000100_teams.sql`: run just that text), drop the columns, then delete the
  `schema_migrations` row. Proved on a test stack (all earlier pgTAP files passing on the rolled-back database). Log
  rows with the new actions stay.
- `20261222000000`: nothing to do. Unused enum values are harmless and can't be dropped.

## Database fixes from the security review, folded in (detail: `phase-35-db-fixes.md`; these override the tables above)

- **Bringing a car back (M1a, M2):** only a registered car added with the same rego brings a picked-up car back; any other
  match is refused ("That stock number is already used." or "Rego already exists"). Someone who may set flags brings it
  back fresh (not sold, not unavailable); anyone else brings it back still Sold from its date.
- **Registering (M1b, L1, L6):** only this car's own rows move (those after its newest `car_removed`); the rename locks
  `tasks` and `car_notes`. A rego equal to the stock number just marks it registered; changing or clearing the stock
  number then is refused ("The rego is the same as the stock number, so keep the stock number.", 22023).
- **Conversion (M4, L8, L9):** a car becomes Ready when a groom finished after it was marked; the converted cars are
  kept in `private.cars_converted_20261222` (drop it with `old_status_conversion()` in Phase 36); the migration stops
  if two colours differ only in capitals.
- **Colours (L2, L4):** names use A to Z and the ten macron vowels, spaces and hyphens, 2 to 20, starting with a letter;
  staff read only `colours.name` and `colours.paint`.
- **Picking up (L10):** refused while the car has a job that isn't done or cancelled ("<label> still has a job waiting.
  Finish or remove it first.").
- **Rollback (M3):** the migration header lists runnable steps (proved on a test stack).
- Accepted, not fixed: L3 (no way to delete a colour in the app), L5 (a stock number held by a kept picked-up row can't
  be reused), L7 (an old app between the migration and the new deploy).

## Slice 2 done: data layer, demo store, sample data, domain rules

Checks on dev-1 at `9732253` (before this note's commit): typecheck pass, lint 0 errors and 6 warnings, unit 1743
of 1743 (111 files), build pass, e2e 282 passed and 32 skipped.

- **Store calls** (`src/data/store.ts`, Supabase and demo): `addCar(staffId, CarDraft)`, `editCar(staffId, key, CarDraft)`,
  `setCarFlag(staffId, rego, 'sold' | 'unavailable', on)`, `markPickedUp`, `removeCar`, `setCarStatus` (Needs groom / Ready),
  `addColour(staffId, name, paint)` returning `{ state, name }`, `carColumns(staffId)` (null: every column),
  `setCarColumns`, `carNotesLatest` returning `{ rego, body, at }[]`. `saveCar` is gone; `draftOf(car)` builds an edit's
  starting draft. State has `cars` (on the board), `goneCars` (picked up in the last 30 days) and `colours`.
- **Domain:** `canSetCarFlag`, `readyAfterFinish` (no "unless sold", never a picked-up car), `carLabel`, `splitCars`,
  `carRules.ts` (key, colour and cap words), `carsTable.ts` (columns, `columnsProblem`, sort, `nextSort`), stock number
  search in `findCars`, 17 paints (a test keeps them equal to the migration), `setColourPaints` for added colours.
- **Demo only differences:** picked-up cars older than 30 days drop from the demo; two stock cars (40217, 40233, in
  Moorhouse L-2 and L-4) are demo-only and not in `seed_cars()`.
- **Rules from the coordinator (15 Dec), built and tested in the demo store; the database worker must match these words:**
  1. A picked-up car comes back only when it is registered and the car added is registered with the same rego. Any other
     match is refused: "That stock number is already used." for a stock car, "Rego already exists" for a registered one
     (a stock number matching any car's stock number is refused the same way).
  2. Someone who may set flags brings it back fresh (not sold, not unavailable). Anyone else (a groomer) brings it back
     still Sold with its original date (and its Unavailable flag as it was).
  3. Registering a stock car with a rego equal to its stock number marks it registered and keeps the key; it logs
     `car_registered` (note: the stock number) then `car_saved`. When the key changes, only rows since the car was last
     added under that key move (jobs, history lines, notes).
- **Existing screens touched (minimum change), for the form slice to redo:** `YardMap.tsx` car pop-up (status pair is
  Needs groom / Ready; Sold and On hold are flag buttons shown only to those who may set flags; a New or used field
  added and required to add; sold car shows Picked up instead of Remove car; colour list from `state.colours`),
  `MoveCarPicker.tsx` (uses `editCar`), `History.tsx` car change lines, `activity.ts` feed lines, `state.tsx`.
  The Map still shows Sold and On hold sections through `shownStatus` reading the flags.
- **Not done or not verified:** no database change (none found wrong); no visual check in a browser; pgTAP not run.

## Slice 3 folded in: the car form and the car's Map pop-up (detail: `phase-35-form.md`)

- `components/CarForm.tsx` and `CarFormBits.tsx` are the one car form (Add a car, Edit details). Props: `mode`, `car`,
  `start`, `onDone`, `onCancel`, `showError`. Add needs New or Used and a colour from the list, then calls `addCar`, then
  `addCarNote` for a first note. Edit never changes the status; Sold and Unavailable save the moment they are flipped
  (`setCarFlag`), everything else with Save (`editCar`). Send a job in the edit form links to `/office?rego=<key>` and is
  hidden for anyone who can't create jobs.
- The Map pop-up: Sold and Unavailable tags beside the status, the Needs groom / Ready pair, an Edit details fold, Notes,
  History, and Picked up (sold car, with a confirm) or Remove car. The stop-gap Sold and On hold buttons and Cleaned are
  gone.
- `Drawer look="car"`: a laptop keeps the right-hand panel; a phone gets a centred panel over the dimmed map between the
  header and the tab bar (0.75rem each side). `--car-panel-top` is now worked out from the real header (see below).
- A car with no rego reads "Stock 40217" in the bay picker and move words; the plate drawn on a bay shows the bare number.

## Slice 4 folded in: the Cars page (detail: `phase-35-cars-page.md`)

- `/cars` for everyone: `pages/Cars.tsx`, `CarsList.tsx` (table on a laptop, cards on a phone), `CarsCells.tsx`,
  `CarPlate.tsx`, `ColumnChooser.tsx`; text rules in `domain/carsPage.ts`. Tabs: Office, My jobs (admin only), Map, Cars,
  Calendar, Reports, Staff; a groomer sees My jobs, Map, Cars, Calendar and `/office` sends a groomer to `/groomer`.
- Columns are saved with `setCarColumns` and loaded with `carColumns` (none saved: every column); a failed save keeps the
  previous choice; a sort on a hidden column is dropped. The Status column shows the stored status or Being groomed.
- Default order: cars on a yard first, newest change first, then cars picked up, newest first. Body type shows the stored
  value only (the Map icon's guess is not shown), so older cars can show a dash.

## Slice 5: integration (this branch, 16 Dec 2026)

- **Add a car on the Cars page** is a button that opens `CarForm mode="add"` in a `Drawer look="car"` headed "Add a car"
  (`ADD_CAR_LINK` is gone). Cancel or a saved car closes it and puts focus back on the button.
- **Screens and demo store now match the database fixes:** `cleanColourName` uses the allow-list (A to Z, the ten macron
  vowels, space and hyphen, after NFKC); the demo `editCar` refuses a changed or cleared stock number when registering
  with a rego equal to it ("The rego is the same as the stock number, so keep the stock number."); the demo
  `markPickedUp` refuses while the car has a job that isn't done or cancelled ("<label> still has a job waiting. Finish
  or remove it first."). The Supabase data layer needed no change: it sends the typed values to the functions and shows
  their refusals; nothing there reads these rules.
- **Sort arrow:** down means A to Z, up means Z to A (the mock-up's note says so; its code drew them the other way
  round). The table's code, its comment and `aria-sort` agree.
- **`--car-panel-top`** is measured, not guessed: the phone header is 65px tall at 375px wide (0.75rem top padding or the
  notch, a 44px row, 0.5rem, the border). The panel's top is that plus a small gap, `max(0.75rem, env(safe-area-inset-top))
  + 3.8rem`, so it follows a notch.
- **Cars load:** `supabaseStore.load()` asks only for cars not picked up or picked up in the last 30 days (`carsLoadFilter`), with `splitCars` kept as the client-side safety net.
- `CLAUDE.md` Layout lists `/cars`, the groomer redirect and the new files.

## Slice 6: Staff page tidy-up (16 Dec 2026)

- The Pick a team button is gone from the staff rows; a person's team is chosen in Change details.
- Side panels (Manage, Change details, Add a person, Send a job, the car panels) span their full width, through the
  shared `Drawer`.
- The help text is cut to one short line.
- The car pop-up's icon steps clear of the close button.
- Pictures: `staff-*.png` in `docs/handoffs/screens/phase-35/` (laptop and phone, light).

## Checks (16 Dec 2026, dev server, commit 0f76bf7)

typecheck pass; lint 0 errors, 7 warnings; unit 1803 of 1803; build pass; end-to-end 299 passed, 55 skipped, 4 failed.
The 4 failures ran while another branch's end-to-end tests shared the server: `flow.spec.ts:23` (desktop and phone,
a 30-second timeout waiting for a fold), `map-zoom.spec.ts:133` and `yard-editor.spec.ts:272` (known slow drags).
Re-run alone: `flow.spec.ts:23` (both) and `yard-editor.spec.ts:272` passed; `map-zoom.spec.ts` passed twice over
(54 passed, 14 skipped by the spec) once the server was quiet. The commit after 0f76bf7 changes only this section.
pgTAP after a clean `supabase db reset` at 32aaa9d (all three migrations): 20 files, 3313 checks, 0 not ok
(`remove_car_flags.test.sql` 22).

## Phase 35 done

Merged as PR #58 (`d233fd3`) and live on 16 Dec 2026 (06:00 to 06:10 UTC, after the reminder window).

- Step 0 on live, read-only: 46 cars; 15 to convert (12 On hold, 3 Sold); the three colour checks returned nothing.
- Migrations applied through the Supabase MCP, each checked against the repo file's size and MD5 first: `cars_enum` (821 bytes), `cars` (49936 bytes), `remove_car_flags` (2803 bytes). Live's history rows hold the same text (same MD5s). Live now has 55 migrations.
- After: 46 cars, none with a status other than Needs groom or Ready, 3 Sold, 12 Unavailable, 15 rows in `private.cars_converted_20261222` (all 15 became Needs groom: the history showed no groom before or after any was marked), 17 colours. The new and re-created car functions are owned by `postgres`, security definer, not callable signed out.
- `send-alerts` redeployed from a clean checkout of `d233fd3`. Production deploy `dpl_HDV6DYQ6TxeJi8ti3owe1hphmDNd` of `main` at `d233fd3`.
- Not verified: nobody signed in on live, so the Cars page, the flags and Picked up have not been used with a real login. A manager should look over the 15 flagged cars.
- Still to do in a later phase: drop `private.old_status_conversion()` and `private.cars_converted_20261222`.
