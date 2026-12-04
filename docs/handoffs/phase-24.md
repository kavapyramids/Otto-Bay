# Phase 24: first-time sign-in with a setup code (onboarding)

Status: built on branch `phase-24-onboarding` (from `main` at `e39822c`), all seven slices, tests green; **nothing applied to live and nothing deployed**. Not yet reviewed or merged. Plan approved 3 Dec 2026: Karlos accepted every recommended answer below and set the button wording (see "A manager"). This file now describes what was built; "Departures from the plan" lists where the build differs from the plan as first written.

## Goal
Every login except the KP admin loses its PIN. A manager (or the admin) gets a single-use setup code for a person on the Staff page and hands it over. The person types the code on the sign-in screen, makes their own 8-number PIN, then signs in with it as today. Nobody but the person ever sees their PIN. Emailed codes come later, when there is a domain and an email sender; nothing here waits on that.

Fixed by Karlos (not reopened here): codes last 30 minutes and work once; managers add work emails on the Staff page; live PINs are cleared in step with the release, a live step he approves by name; no per-person privilege flags, only the shared admin login is elevated, and nobody adds, changes or resets an admin through the app.

## Departures from the plan as first written
These are the places the build and the plan text differ; the rest of the file has been brought in line with them.
- **31-symbol code alphabet**, not 32: 23 letters and 8 digits (`ABCDEFGHJKMNPQRSTUVWXYZ23456789`), 39 bits.
- **`private.has_pin(auth.users)`** decides "has a PIN": a bcrypt password **and** the `pin_hmac` mark. `staff_not_set_up()` and the `setup_code` / `pin_reset` log label use it. Reason: a login made with `createUser` and no password gets a random bcrypt password from Auth (no `''`), so a password test alone counted it as set up. Every PIN check itself still looks at the password alone.
- **`add` runs `issue_setup_code` straight after `add_staff`** (it clears that random password and the person's first code logs `setup_code`).
- **`staff_not_set_up()` includes turned-off logins** (every non-admin without a PIN); the Staff page only shows the tag on a row it draws.
- **The demo build models setup codes**: a code is made and shown, kept in the browser (`...-setup` key), works once at `/setup`, and "Reset demo data" clears it with the sample data. The plan had the demo show only a note.
- **The code shows straight away**: Add person and Setup code / Reset PIN end with the code panel (hidden-until-tapped was dropped in favour of a large readable code, `CodeCard` in `Staff.tsx`), with a small **Copy** button (3 Dec evening, Karlos: "Let's add a small copy button there"). It copies the `XXXX-XXXX` form and says "Copied" politely; with no clipboard it hides, and if the browser refuses it says "Copy didn't work. Read the code out instead." The code is never logged.
- **Name menu tidy** (merged into this branch, below): Feedback inbox moved to a row on Profile.
- **Slice 7** (below): the demo switch and the car notes switch are removed in a second migration; `check-live.mjs` is deleted.
- **Not a layout fault:** the Staff page's phone tab bar looked as if it floated in the middle of the Phase 24 screenshots. It was an artefact of full-page screenshots (a fixed bar is captured where the first screen ends). At 390 by 844 the last row's buttons end 140 px above the bar. The phone screenshots were retaken as viewport shots (a second scrolled shot where the page is longer), and the old phone "before" shot was removed.

## What the user sees

### A groomer (or sales)
1. Tracy or RJ says "here's your setup code" and reads or shows an 8-character code, like `XXXX-XXXX`.
2. On the sign-in screen, the groomer taps **First time here? Use a setup code**.
3. They type the code, choose an 8-number PIN, type it again, pass the robot check, and tap **Set my PIN**.
4. The screen says "All set. Sign in with your new PIN." and goes back to sign-in. They sign in with the PIN.
5. A wrong, used or expired code always gets the same words: "That code didn't work. Check it, or ask Tracy or RJ for a new one."

### A manager (Tracy) or general manager (RJ)
1. On the Staff page, anyone without a PIN shows **Not set up**.
2. The button depends on the person (Karlos: "only for the first time it'll say setup code, and then after that it'll say reset pin"; all three row buttons are one size):
   - **Setup code** for someone who is Not set up. It asks "Give Rosie a setup code?" and the history records `setup_code`.
   - **Reset PIN** for someone who already has a PIN. It asks "Reset Rosie's PIN? Her PIN stops working straight away, and she sets a new one with the code." and the history records `pin_reset`.

   Both do the same thing underneath: `issue_setup_code` clears any PIN, ends sessions and makes a 30-minute single-use code. The manager never sees a PIN. Then the code shows, large, with a Copy button and "It works once and lasts 30 minutes."
3. **Add person** ends by showing the new person's setup code the same way.
4. The usual rank rules apply: a manager can't get a code for themselves, another manager, the general manager or the admin, or for a turned-off login.

### The admin (KP)
1. Keeps its PIN through the release (the clearing step skips role `admin`).
2. Right after the release, signs in and gets setup codes for RJ (general manager) and Tracy (manager), and sets their work emails if they're missing. RJ and Tracy then do everyone else.
3. Its own PIN still changes only through Change PIN or `create-admin.mjs`.

## What the code says (checked against the scoped design)
The scoped design was: new `issue_setup_code` and `set_first_pin` functions, new `manage-staff` actions, a Setup code button, a "First time here?" link, a create-PIN screen, Turnstile and the existing limits, tests first, then `LEGACY_RAW_PINS` off and `SIGN_IN_PIN_MIN` 8 after release. Where the code disagrees:

1. **No `set_first_pin` is needed.** `public.pin_reset_use` (latest in `20261204000000_email_sign_in_code.sql`) already does everything a first PIN needs: one row lock on the token (single use, no double spend), the 30-minute expiry check, refuses admin, turned-off and banned logins, checks the new PIN is nobody else's through `private.pin_owners`, voids the token after 3 taken PINs, counts wrong tokens per address in `private.pin_tries`, deletes the person's tokens and sign-in codes, and logs `pin_reset`. A setup code is just a row in `private.pin_reset_tokens` that a manager made instead of an email. A separate function that refuses "already has a PIN" would also break reusing Forgot PIN for the same person later.
2. **A manager's reset today hands back a PIN the server made** (`manage-staff` `reset_pin`, `uniquePin`), not one the manager picks. After this phase the manager never sees any PIN.
3. **The weak-PIN rule (dates, repeats, runs) lives only in `scripts/create-admin.mjs`** (`isWeakPin`). Change PIN, Forgot PIN and the app's `newPinProblem` don't use it. Moving it to `_shared/guard.ts` is slice 1 (open question 4).
4. **The admin API can't make a password empty.** `updateUserById` sets a password, never clears one, so clearing is SQL on `auth.users` inside a security definer function (as `end_sessions` already writes to `auth.sessions`). Every PIN check only looks at `encrypted_password like '$2%'` (`pin_owners`, `pin_sign_in`, `pin_change_check`), so `''` means "no PIN".
5. **`pin_reset_tokens.email_hash` is `not null`.** A setup code stores `'staff:' || staff_id` there. `pin_reset_use` then clears that login's Change PIN tries (account key), which is harmless.
6. **The link tokens are hashed unkeyed** (`tokenHash`, SHA-256): fine for 256-bit tokens, not for a short code. Setup codes are stored as `keyedHash('setup:' || CODE, service key)`, so a database copy can't be searched for codes.
7. **Clearing PINs leaves nothing for `LEGACY_RAW_PINS` or `SIGN_IN_PIN_MIN` to protect**, so both can flip in the same release instead of "after" (open question 1). The admin's PIN was made by `create-admin.mjs`, which only takes 8 numbers and sets the derived password; the dry run below checks that.
8. **`check-live.mjs` still calls `reset_pin`.** It was retired and never run; slice 7 deletes it (it also called `reset_demo`, which slice 7 drops).

## Security design

### The code
- 8 characters from 31 symbols: `ABCDEFGHJKMNPQRSTUVWXYZ23456789` (no 0, O, 1, I or L; that is 23 letters and 8 digits, not 32 as first written), shown as `XXXX-XXXX`. 31^8 is about 8.5 x 10^11 (39 bits). Made with `crypto.getRandomValues`, throwing away bytes from 248 up so every symbol is equally likely (`newSetupCode` in `_shared/guard.ts`). Stored as `setupCodeHash(code, service key)`, which is `keyedHash('setup:' + readSetupCode(code))`.
- Typed with no name or email beside it, so a reply can't say whether a login exists or is set up. Upper-cased, with spaces and hyphens stripped, before checking.
- Stored only as a keyed hash. Returned once, in the `manage-staff` reply body to the manager who asked. Never logged, never stored by the app, never in `task_log` (that records only `setup_code` or `pin_reset` for the person).

### Guessing
- Every wrong code is a try in `private.pin_tries` for the caller's address (through `pin_reset_use`'s `expired` outcome): 5 per 15 minutes, 20 for a trusted address, 3 when the address can't be read. Turnstile on every try.
- With at most about 10 live codes at once, each guess has roughly a 1 in 10^11 chance. A million guesses (a million robot checks, from thousands of addresses) still gives about 1 in 85,000. No shop-wide cap is added (open question 10).
- A code holder can test at most 3 PINs that are already someone else's ("Choose a different PIN.") before the code is voided. That is the same exposure Forgot PIN and Change PIN have today.

### Who can make a code
`issue_setup_code` uses the old `log_pin_reset`'s rules exactly (`log_pin_reset` itself is dropped in this migration, so nothing can clear a PIN without making a code): the caller must be signed in, live and a manager, general manager or admin (`private.caller`, `session_live`); not themselves; the target active; never an admin (42501, "This login is managed by KP Enterprise."); and `private.outranks` (a manager can't do a manager or the general manager; the admin can do the general manager and managers). The function runs as the manager's own session (`asManager` in `manage-staff`), so these checks see the real caller. `manage-staff` also runs `refuseAdminTarget` first, as today.

A manager could call `issue_setup_code` straight from the browser with a hash of a code they chose. That gives them nothing they don't have already: they hand the code over anyway, and today they see the person's new PIN.

### Races
- Two `setup` calls with one code: the token row lock makes the second wait; the first deletes the token, so the second gets `expired`.
- Two codes issued for one person at the same moment (two managers, or a double tap): `issue_setup_code` first takes a transaction advisory lock on `'setup_code:' || p_staff`, so the second waits, then (read committed) deletes the first's committed code and stores its own. One code is ever live. The lock is taken before any row lock and only by `issue_setup_code`, so a waiter holds nothing `pin_reset_use` needs and the two can't deadlock. Chosen over a second delete after `lock_staff()` because the lock is one line and needs no reasoning about which delete sees what. `check-setup-code.mjs` step 20 proves it: 5 rounds of two issues at once give 1 stored code and 1 working code each round; with the lock line removed, all 5 rounds stored 2.
- A new code issued while the old one is being used: `issue_setup_code` deletes the person's tokens, then takes the staff lock (`private.lock_staff()`), in the order `set_work_email` uses. If the old code wins, the new one stays live for its 30 minutes and works once; nothing worse.
- Forgot PIN and a manager's reset at the same time: Forgot PIN's link and the manager's code are both rows for the person; whichever is used first sets the PIN, and the other then also works once until it expires or the next issue deletes it. Both people are staff and the person still has to pass the robot check; accepted (security review L2).
- Two people choosing the same PIN at the same instant (Phase 17 deferral 12): `pin_owners` runs in the database, but the password is set afterwards by the admin API, outside that transaction. Both could pass. Odds with 10^8 PINs and a few dozen people are tiny; if it happens, PIN-only sign-in refuses both as `shared` (work email and PIN still works) and logs it for Karlos. Accepted, not fixed (open question 9).
- The raw-PIN upgrade race (deferral 13) ends: there are no raw-PIN logins after the clearing step, and the upgrade code is removed.

### Turned-off logins
`issue_setup_code` refuses them ("Only an active login can get a setup code."), `pin_reset_use` refuses their codes, and `set_staff_active` (redefined in this migration) deletes a person's setup codes and reset links (`pin_reset_tokens`) and sign-in codes when they're turned off. The clearing step clears them too; turned back on, they need a code like anyone else.

### Between clearing and setting up
After the clearing step only the admin can sign in, every other session is ended, and codes don't exist until a manager makes one. There are no real users yet (demo mode is on), so the gap costs nothing. The admin issues RJ's and Tracy's codes straight away.

### Words that reach the screen
Refusals in `issue_setup_code` are `raise exception ... using errcode = 'P0001'` with plain words; the admin target is 42501 with the existing `ADMIN_LOCKED` words (already in `DELIBERATE_42501`); bad input is 22023. The `setup` reply is one of: ok, `CAPTCHA_FAILED`, too many tries, `PIN_TAKEN`, the weak-PIN words, `NEW_PIN_SHAPE`, or the one "code didn't work" line for unknown, expired, used and used-up codes.

## Database objects (migration `20261211000000_onboarding.sql`, pure ASCII)
If the yard-map phase (`phase-25-yard-map`) merges a migration first, rename this one to sort after it.

```sql
-- Clears the PIN, ends sessions, replaces the person's codes and makes a setup code. Run as the manager.
public.issue_setup_code(p_staff uuid, p_code_hash text) returns void
  security definer, search_path ''
  -- 22023 if p_code_hash is null or not 64 lower-case hex characters (keyedHash's output)
  -- caller checks as the old log_pin_reset (feedback.sql version), P0001 words, admin target 42501
  -- pg_advisory_xact_lock(hashtextextended('setup_code:' || p_staff, 0)) straight after the role check
  -- delete its pin_reset_tokens and sign_in_codes, then private.lock_staff() (same order as set_work_email and
  -- set_staff_active, so it never deadlocks with pin_reset_use)
  -- update auth.users set encrypted_password = '', raw_app_meta_data = raw_app_meta_data - 'pin_hmac' - 'pin_short',
  --   and the six GoTrue token columns (recovery, confirmation, reauthentication, email change x2, phone change) = ''
  -- delete from auth.sessions where user_id = p_staff (as end_sessions); delete from auth.one_time_tokens where user_id = p_staff
  --   (so a sign-in link made before the reset can't be used after it)
  -- insert into private.pin_reset_tokens (token_hash, staff_id, email_hash, expires_at)
  --   values (p_code_hash, p_staff, 'staff:' || p_staff, now() + interval '30 minutes')
  -- insert task_log (caller -> p_staff): 'setup_code' if the person had no PIN (no bcrypt password) before this
  --   call (private.has_pin), 'pin_reset' if they had one. 'setup_code' is a new public.log_action value (database only; the
  --   app's activity feed lists only the actions it knows, so it stays hidden like pin_reset)
revoke all on function public.issue_setup_code(uuid, text) from public, anon;
grant execute on function public.issue_setup_code(uuid, text) to authenticated;

-- Who has no PIN, for the Staff page's "Not set up". Empty for anyone who can't manage staff.
public.staff_not_set_up() returns setof uuid
  security definer, stable, search_path ''
  -- select s.id from public.staff s join auth.users u on u.id = s.id
  -- where s.role <> 'admin' and not private.has_pin(u.encrypted_password, u.raw_app_meta_data)
  --   and private.my_role() in ('manager', 'gm', 'admin')
revoke all on function public.staff_not_set_up() from public, anon;
grant execute on function public.staff_not_set_up() to authenticated;

-- "Has a PIN": a bcrypt password and the pin_hmac mark set to true (false, JSON null or missing all count as no mark).
-- Takes the two columns, not the auth.users row, so the read-only checks and the clearing block can use it too.
private.has_pin(p_encrypted_password text, p_app_meta jsonb) returns boolean   -- immutable, no execute for anyone else
  -- coalesce(p_encrypted_password, '') like '$2%' and coalesce(p_app_meta ->> 'pin_hmac' = 'true', false)

-- set_staff_active (latest body) now also deletes the person's pin_reset_tokens when they're turned off.
-- drop function public.log_pin_reset(uuid);   -- replaced by issue_setup_code
```
No new table, no change to `pin_reset_use`, `pin_sign_in` or the limits. `private.pin_ok` (trusted addresses) stays as it is. Regenerate `src/data/database.types.ts` (CI's `database` job checks it).

## Edge Function changes
| Function | Change | Redeploy |
|---|---|---|
| `manage-staff` | `reset_pin` becomes `setup_code {staffId}`: `refuseAdminTarget`, make the code in the function, `asManager` `issue_setup_code(staffId, keyedHash('setup:'+code))` (sessions are ended inside it, so the separate `endSessions` call goes), reply `{code}`. `add` makes the Auth user with no password (`createUser` with `email_confirm`, no `password`), runs `add_staff`, then the same setup-code step, reply `{code}`. `uniquePin` and `newPin` go. `change_pin` also refuses weak PINs. | yes |
| `forgot-pin` | New action `setup {code, newPin, captchaToken}`, not gated on email being set up: Turnstile, `readSetupCode`, `isNewPin` and not weak, then the existing reset path with the keyed hash (refactor `resetPin` to take the hash). `reset` also refuses weak PINs. | yes (imports `guard.ts`, `email.ts`, `alertRules.ts`; never between 03:55 and 06:00 UTC) |
| `pin-sign-in` | `LEGACY_RAW_PINS` false; remove the upgrade block and its two login-name log lines (index.ts 65 to 73, deferral 15); the `shared` alarm logs no login names ("two logins share one PIN; find them with the read-only query in CLAUDE.md"). | yes |
| `_shared/guard.ts` | `SETUP_CODE_LENGTH`, the alphabet, `newSetupCode`, `readSetupCode`, `isWeakPin` and `WEAK_PIN` (moved from `create-admin.mjs`, which imports them), `LEGACY_RAW_PINS = false`, `SIGN_IN_PIN_MIN = 8`. `legacyPin` stays (pass null) until a later tidy. | all three above |
| `send-alerts` | none | no |

## Slices, in build order (tests first in each)
1. **Shared rules** (opus). `supabase/functions/_shared/guard.ts`, its test, `scripts/create-admin.mjs` (import only), `src/domain/permissions.ts` (`newPinProblem` uses `isWeakPin`) and its test. Tests: alphabet has no confusable symbols; `newSetupCode` length, alphabet and no bias (fake random source, as `newPin`'s test); `readSetupCode` accepts lower case, spaces and the hyphen, refuses wrong length and symbols; `isWeakPin` cases copied from create-admin's tests.
2. **Migration** (opus). `supabase/migrations/20261211000000_onboarding.sql`, `supabase/tests/onboarding.test.sql` (pgTAP), regenerated `database.types.ts`. Run on the dev server and in CI's `database` job.
3. **Edge Functions** (opus). `manage-staff/{index,logic}.ts`, `forgot-pin/{index,logic}.ts`, `pin-sign-in/index.ts` and their logic tests; new `scripts/check-setup-code.mjs` (local stack only, like `check-email-code.mjs`) proving the whole path end to end.
4. **App data layer** (sonnet). `src/data/store.ts` (`resetPin` becomes `setupCode`, returns `{state, code}`; `addStaff` returns `code`; new `setUp(code, newPin, captcha)`; staff gain `setUp: boolean`), `backend.ts`, `supabaseStore.ts`, `demoStore.ts` (code always null, logs `pin_reset`, everyone counts as set up), `src/state.tsx`, and their tests. `seed.ts` unchanged.
5. **Screens** (sonnet). `src/pages/Staff.tsx` ("Setup code" for a person who is Not set up and "Reset PIN" for a person with a PIN, each with its own confirm words, both calling `setupCode`, shown-once code panel reusing the PIN panel, Not set up tag, Add shows the code), `src/pages/Home.tsx` (First time here? link and the set-up view; the PIN fields and Turnstile as in `ResetPin.tsx`), tests (`Staff.pin.test.tsx`, `Home.test.tsx`), `e2e/smoke.spec.ts` (the demo has no setup link; the demo Staff page explains there are no codes). Brand guide and NZ spelling.
6. **Docs and scripts** (sonnet). Done: `CLAUDE.md` (Staff and PINs, setup codes, `private.has_pin`, the function list, the shared-PIN query, car notes with no switch, `PIN_PEPPER`, Layout, the demo build), `README.md`, `scripts/create-logins.mjs` (reduced: sample logins with no PIN, no local PIN file, a throwaway password and no marks so they read Not set up), `CHANGELOG.md`, `docs/handoffs/session-notes.md`. The "Phase 24 done" note waits for the merge and the live steps.
7. **Remove the two live switches** (added 3 Dec 2026). Built. See "Slice 7" below.

Slices 1 to 3 can be one PR (the database and functions ship together); 4 to 6 a second, or all one if the diff stays readable. One branch either way, as the rules say.

## Name menu tidy (merged into this branch, 3 Dec 2026)
- **What:** the name menu holds only Profile, Settings and Sign out (Switch person in the demo), plus a groomer's status group. Feedback inbox moved off the menu to a row on Profile, shown only to the people who read feedback (no change to who that is).
- **Why, in Karlos's words:** "keep it as like profile and then settings and then sign out. That's it on that drop down menu."
- **How:** local branch `name-menu-tidy` (`d18b1b8`) merged with a normal merge commit (`55c6d71`); it merged cleanly. Screenshots in `docs/handoffs/screens/name-menu/`. No database change.

## Slice 7: remove the two live switches
- **What:** the demo switch and the car notes switch are gone. Migration `20261212000000_remove_switches.sql` (pure ASCII), statement by statement:
  1. `create or replace function private.car_note_file_guard()`: the same guard without its `private.settings.car_notes` check (same function, so the trigger and `car_notes_on`'s check of it are untouched).
  2. `create or replace function private.car_notes_on()`: on while the guard trigger is in place (enabled, `tgtype` 23) and the bucket is as designed; the switch is no longer part of it. Car notes still fail closed if the guard or the bucket is ever wrong.
  3. `create or replace function private.check_car_notes_on()`: its refusal now reads "Car notes aren't working right now." (it can only happen if the guard or the bucket is broken).
  4. `drop function public.reset_demo()` and `drop function public.demo_mode()`.
  5. `drop table private.settings`: with both columns gone it held nothing, and nothing else reads it.
  Grants are unchanged (create or replace keeps them). `public.car_notes_enabled()`, the storage policies and `private.seed_cars()` / `private.seed_tasks()` are unchanged.
- **Why, in Karlos's words:** "I do want to remove the demo mode from the live site ... we don't need any need for the demo mode because we already have a pitch demo site". For car notes: "keep it on. Please remove the switch. I don't think that we should have an on and off switch."
- **The app:** a Supabase board has no "Reset demo data" button and never asks `demo_mode()`; the button is only in the demo build (the demo store's `reset`, for RJ and the admin, unchanged, with its sample data). `DataStore.reset` is optional (demo store only), `carNotesEnabled` and `demoMode` are gone, and `CarNotes` loads a car's notes straight away (a failed load says so). `database.types.ts` regenerated (only `demo_mode` and `reset_demo` went).
- **Sample data on the local stack and in CI:** nothing there loaded it through `reset_demo`. The cars come from `private.seed_cars()` at migration time (`20261121000100_seed.sql`); pgTAP calls `private.seed_cars()` and `private.seed_tasks()` directly as postgres where it needs the sample jobs (`booked_jobs.test.sql` section 8). The pitch demo site is the localStorage demo build and keeps its own sample data and reset.
- **`scripts/check-live.mjs` is deleted** (it already refused to run; the rest was dead code calling `reset_demo`). `scripts/check-car-note-files.mjs` no longer touches a switch and now puts the guard back from its own definition read at the start of the run (not `git show HEAD:`), so a later migration that replaces the guard is what it restores.
- **Proved on the dev server's local stack (CLI 3.5.0, 3 Dec 2026):** `supabase db reset --local`, `supabase test db` (10 files, 1499 tests, all pass), `check-setup-code.mjs` 44 of 44, `check-email-code.mjs` 36 of 36, `check-claim-race.mjs` 3 of 3, `check-car-note-files.mjs` 32 of 32 (7 of 8 attempts got through without the guard, as before less the removed "switched off" case).
- **Order on live:** the migration can go before or after the app deploy. The live app from before this phase asks `demo_mode()` only for RJ and the admin and hides the button if that fails, and it still finds `car_notes_enabled()`.

## How to test it
**Demo build (any machine, `npm run dev` with `VITE_DATA_SOURCE=demo`, or the pitch demo site):**
1. Pick RJ. Staff: add "Ana" (Sales). The code shows large; tap **Copy** (it says Copied). Tap **Done**. Ana's row says Not set up and its button says **Setup code**.
2. Switch person, tap **First time here?**, type the code (lower case and no hyphen are fine), choose an 8-number PIN twice that is not a date, repeat or run, tap **Set my PIN**. You land on sign-in with "PIN set. Sign in with it now."
3. Try the same code again: "That code didn't work. Check it, or ask Tracy or RJ for a new one." (the same words as for a wrong code).
4. Sign in as RJ. Ana's button now says **Reset PIN**; tapping it asks, then shows a new code, and Ana reads Not set up again.
5. On a phone (390 by 844) scroll the Staff page to the bottom: the last row's buttons sit above the tab bar.

**Automated (this branch):** `npm run typecheck`, `npm run lint`, `npm run test`, `npm run build`, `npm run test:e2e` (`e2e/onboarding.spec.ts` covers the whole demo path and the Copy button). The database proofs run on the dev server's local stack, not on this PC: `supabase db reset --local`, `supabase test db` (includes `onboarding.test.sql`), `scripts/check-setup-code.mjs`, `scripts/check-email-code.mjs`, `scripts/check-claim-race.mjs`, `scripts/check-car-note-files.mjs`.

**On live, after the steps above:** RJ signs in as a new person would: the admin gives RJ a code, RJ sets a PIN at **First time here?**, signs in, then gives Tracy a code. Nobody else's PIN is ever seen on any screen.

## Tests to write
- **pgTAP `onboarding.test.sql`:** a manager makes a code for a groomer (password becomes `''`, marks gone, sessions gone, one token with the right expiry, `pin_reset` logged for a person who had a PIN and `setup_code` for one who didn't); refused for self, turned off, admin (42501 and the words), a manager for a manager or the general manager, a groomer or sales caller, a signed-out or ended session; the admin can for the general manager and a manager; a second code replaces the first; `pin_reset_use` with a setup token sets nothing in the database but returns ok once and `expired` after; the token is refused after 30 minutes; `staff_not_set_up` lists only non-admin logins with no bcrypt password and is empty for a groomer; anon can't execute either function.
- **Unit (Vitest):** guard rules (slice 1); `manage-staff` `readRequest` for `setup_code`; `forgot-pin` `readForgot` for `setup` (code normalised, weak and short PINs refused); the one "code didn't work" line for every failure outcome; Staff page states; the set-up view (success, taken, weak, mismatch, robot check, wrong code).
- **`check-setup-code.mjs` (local stack):** code works once; wrong code gets the same reply as an expired one and counts a try; the sixth wrong try from one address is `too many`; a code for a turned-off login fails; three taken PINs void it; the new PIN signs in through `pin-sign-in`; no code for the admin; the manager reply is the only place the code appears.
- **e2e (demo store):** sign-in shows no setup link in the demo; Staff page Setup code shows the demo note.

## Live steps, in order
Each step needs Karlos's OK **by the name in bold**, given for that step only. Nothing here has been done. Steps 6 to 10 run in one sitting; 8, 9 and 10 back to back.

| # | Say this to approve | What it does | Check afterwards |
|---|---|---|---|
| 1 | **"Read-only onboarding checks"** | The read-only checks below (A to E), on live, as the role that will apply the migrations. Nothing changes. | A: every column true. B: no job mentions `reset_demo`, `demo_mode`, `private.settings` or `log_pin_reset`. C: only the functions listed there. D: all 6 columns and the table are there. E: exactly one `admin` row, with `with_pin` 1, `short_pin` 0, `raw_or_unmarked` 0. Anything else: stop and ask. |
| 2 | **"Apply the onboarding migration"** | `20261211000000_onboarding.sql`, once, MD5 `fbc3d875ea4ff76eb1eeffa68fd041f6`, 9446 bytes, checked first against the repo file. | `to_regprocedure('public.issue_setup_code(uuid,text)')`, `to_regprocedure('public.staff_not_set_up()')` and `to_regprocedure('private.has_pin(text,jsonb)')` exist; `to_regprocedure('public.log_pin_reset(uuid)')` is null. |
| 3 | **"Apply the switches migration"** | `20261212000000_remove_switches.sql`, once, MD5 `4df3d8b61d7b472638ddb0451da480b7`, 6231 bytes, checked first. First a read-only `select car_notes, demo_mode from private.settings;` (should be `car_notes` true, `demo_mode` false; **if `car_notes` is false, stop and ask**, because applying it turns car notes on). | `select to_regclass('private.settings'), to_regprocedure('public.reset_demo()'), to_regprocedure('public.demo_mode()');` is all null, and `select private.car_notes_on();` (as postgres) is true. |
| 4 | **"Deploy the three PIN functions"** | `manage-staff`, `forgot-pin`, `pin-sign-in`, outside 03:55 to 06:00 UTC. `LEGACY_RAW_PINS` is off and `SIGN_IN_PIN_MIN` is 8 from this moment, so any login still on a raw or short PIN can't sign in until it is cleared and set up again. | Function versions listed; a wrong-code `setup` call gets the one "That code didn't work" reply. |
| 5 | **"Merge and production deploy"** | Karlos merges the PR, then OKs the deploy through the Vercel API as usual (git source `kavapyramids/Groomers-Bay`, ref `main`, the merge sha, target `production`). | `/`, `/office`, `/groomer` load. Signed in as RJ or the admin: Office has no "Reset demo data" button; on the Map, a car's Damage notes load, and adding a note (with a photo), then deleting it as a manager, still works. |
| 6 | **"Prove a setup code on live"** | **The clearing step's precondition.** Karlos, signed in as the admin, gives one existing non-admin login a setup code on the Staff page; that person (or Karlos with them) types it at **First time here?**, chooses a PIN and signs in with it. Step 8 clears this person's PIN again with everyone else's, so they need a second code after it (step 10). | It worked end to end: the code was shown, the PIN was set, the sign-in worked and the Staff page shows them set up. **If any part fails, steps 7 to 10 wait**: nobody's PIN is cleared until a code is known to work on live. |
| 7 | **"Read-only onboarding counts again"** | Check E again, straight before clearing. Nothing changes. | Same as step 1's E. Karlos notes the **non-admin total** (the `total` column summed over every role but `admin`) for step 8. |
| 8 | **"Clear every PIN except the admin's"** | The one `do` block below, with step 7's non-admin total typed into `v_expected`. It checks the count first, clears every non-admin PIN, ends their sessions, sign-in links and codes, then checks again; **any mismatch raises and the whole block rolls back, changing nothing**. It waits at most 5 seconds for a lock. **No undo once it commits**: the old PINs are gone for good (only bcrypt hashes existed); people set up again with codes. | It ends without an error. Then step 9 at once. |
| 9 | **"Read-only check after clearing"** | The read-only query below the block. | `non_admin_with_pin` 0, `admin_with_pin` 1, and `non_admin_sessions`, `non_admin_refresh_tokens`, `non_admin_links` and `non_admin_codes` all 0. **If any count is not 0, run the step 8 block again with the same `v_expected` (it is safe to repeat), then this check again**: a sign-in or Change PIN that straddled the commit can write a fresh link or PIN just after it. |
| 10 | **"The admin issues the first two codes"** | Straight after step 9: Karlos signs in as the admin, gives RJ and Tracy a setup code each, checks their work emails (live has none yet) and adds them. | **RJ and Tracy set up and sign in from the yard straight away**, so the yard's address becomes trusted (two different logins signed in from it); then they do everyone else. If set-up fails, the admin can still sign in: fix and redeploy. **Last resort, only if the admin can't sign in either: `recover-gm.mjs` (Karlos runs it) gives one general manager a PIN.** |

Step 1's read-only checks (run each on its own; none of them changes anything):
```sql
-- A. The applying role can do what the migration and the clearing block do. (A comma list in has_table_privilege
--    is true if ANY one right is held, so each right is asked on its own.)
select current_user,
       has_table_privilege('auth.users', 'SELECT') and has_table_privilege('auth.users', 'UPDATE') as users,
       has_table_privilege('auth.sessions', 'DELETE') as sessions,
       has_table_privilege('auth.refresh_tokens', 'DELETE') as refresh_tokens,
       has_table_privilege('auth.one_time_tokens', 'DELETE') as one_time_tokens;

-- B. Scheduled jobs outside the repo that call a dropped object (skip if the first line is null: no pg_cron).
--    The local stack has one job, select private.send_reminders(), which is fine; stop if any job mentions
--    reset_demo, demo_mode, private.settings or log_pin_reset.
select to_regclass('cron.job');
select jobid, command from cron.job;

-- C. Anything else that uses the objects the migrations drop. Expected (and nothing more), as on the local stack before
--    the migrations: private.car_note_file_guard(), private.car_notes_on(), public.demo_mode(), public.reset_demo(),
--    all replaced or dropped by the two migrations, and public.pin_reset_use(text,text,text,text,boolean), which
--    only mentions log_pin_reset in a comment. Anything else: stop and ask.
select p.oid::regprocedure
  from pg_proc p
 where p.prosrc ~* '(private\.settings|log_pin_reset|demo_mode|reset_demo)'
 order by 1;
--    And nothing outside the table itself depends on private.settings: expect no rows.
select classid::regclass, objid, deptype
  from pg_depend
 where refobjid = 'private.settings'::regclass and deptype <> 'i'
   and classid <> 'pg_attrdef'::regclass
   and not (classid = 'pg_constraint'::regclass
            and objid in (select oid from pg_constraint where conrelid = 'private.settings'::regclass));

-- D. The Auth columns and table the reset and the clearing block clear (names checked on the local stack, CLI 3.5.0;
--    Auth's schema can change between versions, so check live's): 6 rows, then not null.
select column_name from information_schema.columns
 where table_schema = 'auth' and table_name = 'users'
   and column_name in ('recovery_token', 'confirmation_token', 'reauthentication_token',
                       'email_change_token_new', 'email_change_token_current', 'phone_change_token');
select to_regclass('auth.one_time_tokens');
```

<!-- onboarding-counts -->
Check E, for steps 1 and 7 (read-only; "with a PIN" is exactly what `private.has_pin` reads, written out so it runs before the migration too):
```sql
select s.role,
       count(*) as total,
       count(*) filter (where u.encrypted_password like '$2%'
                          and coalesce(u.raw_app_meta_data ->> 'pin_hmac' = 'true', false)) as with_pin,
       count(*) filter (where not (coalesce(u.encrypted_password, '') like '$2%'
                                   and coalesce(u.raw_app_meta_data ->> 'pin_hmac' = 'true', false))) as without_pin,
       count(*) filter (where u.raw_app_meta_data ->> 'pin_short' = 'true') as short_pin,
       count(*) filter (where u.encrypted_password like '$2%'
                          and coalesce(u.raw_app_meta_data ->> 'pin_hmac' = 'true', false) is false) as raw_or_unmarked
  from public.staff s join auth.users u on u.id = s.id
 group by s.role order by s.role;
```
`raw_or_unmarked` counts a bcrypt password with no `pin_hmac` mark set to true (a mark stored as `false` or JSON `null` counts as no mark, as everywhere else). A staff row with no Auth user isn't in `total`; the block's own count joins the same way.

<!-- clear-pins-block -->
Step 8's block (`scripts/check-clear-pins.mjs` runs this exact text on the local stack, so keep them in step):
```sql
do $$
declare
  -- Step 7's non-admin total. Left null, the block refuses and changes nothing.
  v_expected constant integer := null;
  v_now integer;
  v_cleared integer;
  v_admins integer;
  v_left integer;
begin
  perform set_config('lock_timeout', '5s', true);
  if v_expected is null then
    raise exception 'Type the non-admin total from step 7 into v_expected first. Nothing was changed.';
  end if;
  select count(*) into v_now from public.staff s join auth.users u on u.id = s.id where s.role <> 'admin';
  if v_now <> v_expected then
    raise exception 'There are % non-admin logins now, not %. Nothing was changed: run step 7 again.', v_now, v_expected;
  end if;

  update auth.users u
     set encrypted_password = '',
         raw_app_meta_data = coalesce(u.raw_app_meta_data, '{}'::jsonb) - 'pin_hmac' - 'pin_short',
         recovery_token = '', confirmation_token = '', reauthentication_token = '',
         email_change_token_new = '', email_change_token_current = '', phone_change_token = '',
         updated_at = now()
    from public.staff s
   where s.id = u.id and s.role <> 'admin';
  get diagnostics v_cleared = row_count;
  if v_cleared <> v_expected then
    raise exception 'Cleared % logins, not %. Rolled back: nothing was changed.', v_cleared, v_expected;
  end if;

  delete from auth.refresh_tokens r using public.staff s where r.user_id = s.id::text and s.role <> 'admin';
  delete from auth.sessions x using public.staff s where x.user_id = s.id and s.role <> 'admin';
  delete from auth.one_time_tokens o using public.staff s where o.user_id = s.id and s.role <> 'admin';
  delete from private.pin_reset_tokens t using public.staff s where t.staff_id = s.id and s.role <> 'admin';
  delete from private.sign_in_codes c using public.staff s where c.staff_id = s.id and s.role <> 'admin';

  select count(*) into v_admins from public.staff s join auth.users u on u.id = s.id
   where s.role = 'admin' and private.has_pin(u.encrypted_password, u.raw_app_meta_data);
  if v_admins <> 1 then
    raise exception '% admin logins have a PIN, not 1. Rolled back: nothing was changed.', v_admins;
  end if;
  select count(*) into v_left from public.staff s join auth.users u on u.id = s.id
   where s.role <> 'admin' and private.has_pin(u.encrypted_password, u.raw_app_meta_data);
  if v_left <> 0 then
    raise exception '% non-admin logins still have a PIN. Rolled back: nothing was changed.', v_left;
  end if;
end $$;
```

<!-- after-clearing -->
Step 9's read-only check:
```sql
select
  (select count(*) from public.staff s join auth.users u on u.id = s.id
    where s.role <> 'admin' and private.has_pin(u.encrypted_password, u.raw_app_meta_data)) as non_admin_with_pin,
  (select count(*) from public.staff s join auth.users u on u.id = s.id
    where s.role = 'admin' and private.has_pin(u.encrypted_password, u.raw_app_meta_data)) as admin_with_pin,
  (select count(*) from auth.sessions x join public.staff s on s.id = x.user_id where s.role <> 'admin') as non_admin_sessions,
  (select count(*) from auth.refresh_tokens r join public.staff s on s.id::text = r.user_id where s.role <> 'admin') as non_admin_refresh_tokens,
  (select count(*) from auth.one_time_tokens o join public.staff s on s.id = o.user_id where s.role <> 'admin') as non_admin_links,
  (select count(*) from private.pin_reset_tokens t join public.staff s on s.id = t.staff_id where s.role <> 'admin')
  + (select count(*) from private.sign_in_codes c join public.staff s on s.id = c.staff_id where s.role <> 'admin') as non_admin_codes;
```

Proved on the dev server's local stack (CLI 3.5.0): see "Fix round (4 Dec 2026)" below.

## Risks
- `createUser` with no password and the `''` password: the GoTrue version on live must accept both. Proved on the dev server's local stack (CLI 3.5.0, 3 Dec 2026, slice 2):
  - A login whose password was set and then cleared to `''` by SQL: password sign-in fails with 400 `invalid_credentials` for the empty string, the old password and a PIN-like guess. The same 400 as a wrong password; before clearing, the right password got the hook's 403, so a match would show.
  - The admin API still lists it and updates its `app_metadata`, and the update leaves the password `''`.
  - A one-time admin link (`generate_link` magiclink, then `verify`) still signs it in (200 with a session).
  - **A login made with `createUser` and no password does not get `''`: GoTrue stores a random bcrypt hash (`$2a$...`).** Nobody knows it, so password sign-in fails (400) and the admin link works. A password-only test would count it as set up, which is why `private.has_pin` also needs the `pin_hmac` mark. So `add` in `manage-staff` must run `issue_setup_code` straight after `add_staff` (it clears the password to `''`), and `create-logins.mjs` (slice 6) therefore gives its logins a throwaway password with no `pin_hmac` mark, which `private.has_pin` reads as Not set up. (This is why Not set up is decided by `private.has_pin` and not by the password alone.)
- Someone reads a code over a shoulder: it works once, for 30 minutes, and the person would notice their own set-up failing; the manager makes a new one.
- A manager could set a person's PIN by using the code themselves. Managers can already do the equivalent today (they see the new PIN), and the person finds out at their first sign-in. Logged as `pin_reset`.
- The shared-PIN race (above) is accepted.
- A rename clash with the yard-map migration (see above).
- The service-role key rotating voids every live code (30 minutes at most) and every trusted address, as today.
- **GoTrue's column names on live.** The reset and the clearing block clear six token columns on `auth.users` and rows in `auth.one_time_tokens`, named as on the local stack (CLI 3.5.0). If live's Auth is a different version and a name differs, the migration still applies (PL/pgSQL bodies aren't checked when they are created), and `issue_setup_code` then fails closed when it runs: no code is made and nothing is cleared. Step 1 D checks the names first, and step 6 proves a code end to end, both before any PIN is cleared.
- Forgot PIN and a manager's reset racing (see Races) is accepted.

## Fix round (4 Dec 2026)
After the code, database and security reviews. Each finding and what was done is in the round's report; in short:
- `has_pin(text, jsonb)` with the coalesce form; the advisory lock in `issue_setup_code`; pending sign-in links (`auth.one_time_tokens`) and GoTrue's token columns cleared on a reset and in the clearing block; `set_staff_active` deletes reset links on turn-off; `log_pin_reset` dropped.
- The live steps above: read-only checks first (A to E), a live setup-code proof before clearing, the clearing block with an expected count, `get diagnostics`, `lock_timeout` and its own checks, and a read-only check after.
- The weak-PIN rule is wider: keypad lines and next-key runs, common PINs, 3 or fewer different digits, palindromes and doubled pairs or blocks. Measured over all 100,000,000 8-number PINs it refuses 927,409 (0.93%). The words are unchanged.
- "Suggest a PIN" on `/setup`, the Forgot PIN page and Change PIN: fills both boxes with a random PIN that passes the weak-PIN rule and shows it once in plain numbers. Never logged or stored.
- App: the Staff row's button waits for Not set up to load; Add and the code buttons are off while a code is shown; the code card takes focus and Done clears a copied code from the clipboard; Add that saves but gets no code says so; `/setup` re-announces a repeated refusal and passes on where you were going.

Proved on the dev server's local stack (CLI 3.5.0): `supabase test db` 10 files, 1517 tests; `check-setup-code.mjs` 51 of 51; `check-email-code.mjs` 36 of 36; `check-claim-race.mjs` 3 of 3; `check-car-note-files.mjs` 32 of 32; `check-clear-pins.mjs` 13 of 13 (the null and wrong expected counts and a forced second admin all refuse and change nothing; the real block clears, old PINs and a pending link fail, the admin still signs in). The read-only checks A to E ran on the stack at `20261210000000` before the migrations.

### Review round (4 Dec 2026)
The database and security reviews approved the branch with seven LOW items, all done:
- `set_staff_active` deletes reset links, then sign-in codes, then locks every staff row: the order `issue_setup_code`, `set_work_email` and `pin_reset_use` use, so two of them can't deadlock. The migration's MD5 and size in step 2 are the new file's.
- Check A asks each right on its own (`has_table_privilege` with a comma list is true if any one right is held).
- Step 9: any count not 0 means running the step 8 block again with the same `v_expected`, then the check again.
- Risks: a differing GoTrue column name doesn't stop the migration applying; `issue_setup_code` fails closed when it runs, and check D and step 6 catch it before any PIN is cleared. Step 6 notes that its person needs a second code after step 8.
- The suggested PIN's digits are `translate="no"`, so browser page translation doesn't send them away (one test assertion). `WRONG_OLD_PIN`'s comment is back above it. A comment on Done and the clipboard in `Staff.tsx` (no behaviour change).

Proved again: on this PC, typecheck, lint (0 errors, the 2 known warnings), 88 unit test files with 1132 tests plus 8 `create-admin` tests, build, and the end-to-end suite on port 5180 (193 passed, 7 skipped); on the dev server's local stack (CLI 3.5.0), `supabase db reset`, `supabase test db` 10 files, 1517 tests, `check-setup-code.mjs` 51 of 51 and `check-clear-pins.mjs` 13 of 13.

## Not in this phase
- Emailed setup codes. When email is set up, Forgot PIN already works for a person with no PIN, so it becomes the emailed route with no new code.
- A shop-wide cap on wrong codes.
- Removing `legacyPin` and the `p_legacy_pin` argument (a later tidy; passing null is enough).
- Native apps (next), the yard map redesign (`phase-25-yard-map`, planned separately), the assistant.

## Questions for Karlos (answered 3 Dec 2026)
Karlos accepted every recommendation below. The one change is the wording in question 2: the button reads "Setup code" the first time and "Reset PIN" after that (see "A manager"); both issue a code, so a manager never sees a PIN.

1. **Turn `LEGACY_RAW_PINS` off and `SIGN_IN_PIN_MIN` to 8 in this same release?** Recommended: yes. Once PINs are cleared there are no raw or short PINs left, so it saves a second redeploy. Only if step 1 shows the admin's PIN is short or unmarked does it wait until the admin changes PIN.
2. **Reset PIN becomes Setup code, so a manager never sees anyone's PIN?** Recommended: yes. Answered: yes, labelled "Setup code" for a person not set up yet and "Reset PIN" for a person with a PIN.
3. **Add person shows the new person's setup code straight away?** Recommended: yes (one step instead of two).
4. **The weak-PIN rule (no dates, repeats or runs) for everyone, not only the admin?** Recommended: yes; it's a few lines moved, and staff choose their own PINs now.
5. **`create-logins.mjs`: retire it, or keep it for sample logins with no PIN?** Recommended: keep it, reduced to logins with no password and no local PIN file, because a full local reset still needs staff rows; the admin then makes setup codes.
6. **Keep the trusted-address rule (`private.pin_ok`) as it is?** Recommended: yes.
7. **Keep Forgot PIN as it is (off until email is set up)?** Recommended: yes; later it doubles as the emailed setup route.
8. **Who gives Tracy and RJ their first codes?** Recommended: you, signed in as the admin, straight after the clearing step.
9. **Accept the rare same-PIN race (two people picking one PIN in the same second)?** Recommended: yes; sign-in refuses PIN-only for both and logs it, and work email and PIN still works.
10. **No shop-wide limit on wrong setup codes?** Recommended: none for now; 40-bit codes, 30 minutes, the robot check and the per-address limits are enough at this size.
11. **Clear turned-off logins' PINs too?** Recommended: yes; turned back on, they get a code like anyone else.
12. **After setting a PIN, sign in by hand (not automatically)?** Recommended: by hand; it proves the PIN and builds the trusted-address count.

## Checked while building
- Unit tests: 1112 passing in three full runs (3 Dec 2026). The Staff and set-up component tests used to time out at 5 s on some loaded full runs: every `userEvent` call waited a real timer tick between keystrokes, which stacked up under load. They now use `userEvent.setup({ delay: null })`, which also cut each slow test from over a second to a few hundred milliseconds. One `CarNotes` list test was also asserting a note before the list had loaded after slice 7 removed the switch; it now waits for it.

## What could not be checked while writing this plan
- Live: nothing (by rule).
- The local stack (no Docker on this PC): GoTrue's handling of a user made with no password, and of `''`, was unverified until slice 2 ran on the dev server. Now checked: see Risks.
- Typecheck and tests were not run (docs-only change).

## Release note (4 Dec 2026)
- PR #47 is merged at `cd18c28`.
- Live steps 1 to 9 were done on 4 Dec 2026 (NZ time), each with Karlos's OK: both migrations applied, the three PIN functions deployed, production deployed, a setup code proved on live by Karlos, and every PIN except the admin's cleared (8 logins now show Not set up; the admin is unchanged).
- Still to do: step 10, Karlos gives RJ and Tracy their setup codes. The "Phase 24 done" note is added after that.

## Phase 24 done (4 Dec 2026)
- Merged as PR #47 at `cd18c28`. Live steps 1 to 9 are done, each with Karlos's OK.
- Step 10 (Karlos giving RJ and Tracy setup codes) is superseded by Phase 27: the first round on live now goes through the Staff page with temporary passwords (`phase-27.md`, section 21).
