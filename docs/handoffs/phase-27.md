# Phase 27 plan: work email and password first, PIN second

Status: plan, updated with Karlos's decisions of 4 Dec 2026 (section 25). Slice 1 (the database) is built on the branch and proved on the dev server's local stack; nothing is applied to live or deployed. Phase 27 ships before Phase 26.

## 1. Goal

People sign in with their work email and a password by default. A PIN stays as the quick second way in, set on Profile. Each person's first password is a temporary one that Karlos makes with a script and hands out himself. The first time someone uses it, the app takes them to a "first time here" step to choose their own password and, if they want, a PIN.

## 2. What Karlos asked for (4 Dec 2026)

- People land on email and password first. The link under the form becomes "Sign in with PIN instead" (switched around from today).
- Start clean: everyone except the admin has no PIN and no work email (live already looks like this, see section 3).
- Every account except the admin gets a work email and a simple random temporary password: a fruit and some numbers.
- The temporary password leads to a first-time step: "please update your password to a new password, and also select a PIN for easier access", plus a line saying next time they can use either email and password or a PIN.
- No "First time here?" link on the landing page. The app spots a temporary password by itself.
- The PIN setting lives on Profile.
- Temporary passwords are not on the Staff page. Karlos keeps them in a text file and passes them on himself.
- The admin stays PIN only, with no email.
- One manager wants to start as soon as this is live, to set up the yard. Work emails arrive one at a time.

## 3. Live today (from the brief; re-checked read-only in live step 1)

- 9 logins. Only the admin has a PIN. The other 8 show "Not set up". No work emails are stored.
- Email (Resend) is not set up: `RESEND_API_KEY` and `EMAIL_FROM` are unset, so nothing can be emailed. This plan does not need email.
- The Auth hook `public.refuse_password_sign_in` is on. It stays on.

## 4. The recommended design on one screen

- **Password lives in our own table**, `private.staff_passwords`, as a bcrypt hash of a peppered value. The Supabase Auth password stays the PIN, exactly as today, so none of the PIN code changes.
- **Sign-in with email and password** goes through `pin-sign-in` (new request shape). It checks the robot check, the same rate limits as email and PIN, then mints the same one-time link as a PIN sign-in.
- **Temporary password**: a fruit plus 4 numbers, made by Karlos's script, valid 48 hours, removed 72 hours after issue, voided after 10 wrong tries (awaiting confirmation), and good for one thing only: the first-time step. It never opens a session by itself.
- **First-time step** is a view inside the sign-in screen (no route, no link). New password twice, an optional PIN twice (they can set it up later in Profile), then the person is signed in.
- **Profile**: "Change password" (needs the current one) and "Set a PIN" / "Change PIN" (needs the password). The admin keeps the old-PIN form.
- **Staff page**: no codes. "Reset PIN" only clears a PIN. "Not set up" means no password of their own yet. Add person adds a name, role and work email; Karlos then issues the first password.
- **Script** `scripts/issue-passwords.mjs`, run only by Karlos, reads his private list of login and work email pairs and writes temporary passwords to a file in `Documents\Groomers Bay Private\`, never the terminal and never git.
- One additive migration, two Edge Functions redeployed (`pin-sign-in`, `manage-staff`). `forgot-pin`, `send-alerts` and `_shared/guard.ts` are untouched.

## 5. Where the password lives

| Option | What it means | Verdict |
|---|---|---|
| **A. Own table** | Auth password stays `pinPassword(PIN)`. New `private.staff_passwords` holds a bcrypt hash of `pinPassword('password:' + password)`. The function checks it and mints the usual one-time link. | **Recommended.** Additive. Every PIN path, Change PIN, `create-admin.mjs`, `recover-gm.mjs`, `has_pin` and the Auth hook stay as they are. |
| B. Swap them | Auth password becomes the password; the PIN moves to a private table. | Rewrites `pin_owners`, `has_pin`, Change PIN, setup codes, `create-admin` and `recover-gm`. Highest risk for no gain. |
| C. Supabase's own `signInWithPassword` | Use Auth's password sign-in directly. | Loses our per-address, trusted-yard and per-email limits, can't make a temporary password single-purpose, and needs the hook turned off. Rejected. |

Details for option A:

- The secret sent to the database is `pinPassword('password:' + password.normalize('NFC'), PIN_PEPPER)`. The `password:` prefix keeps it separate from any PIN-derived value. The database never sees the raw password, and a stolen copy of the table can't be guessed offline without the pepper.
- Stored as `extensions.crypt(secret, gen_salt('bf', 10))`, like the dummy compare in `pin_sign_in`.
- The same pepper rules apply: losing `PIN_PEPPER` now also breaks every password. The existing recovery (new pepper, `recover-gm.mjs`, then reset everyone) gains one step: Karlos reissues temporary passwords with the script. Note this in CLAUDE.md.

## 6. Temporary password

**Format.** A word from a fixed list of about 30 common fruit (lower case, 4 to 10 letters, no look-alikes) and digits. The list and a `TEMP_DIGITS` constant live in `_shared/password.ts`, so the format is one line to change. Made with `crypto.randomInt` (no bias).

**How strong it is.** With 2 digits there are about 3,000 possibilities. The void rule below allows only 10 guesses, so the chance a given temporary password is guessed before it voids is about 10 in 3,000 (0.3%). For someone who knows all 8 work emails, that is roughly a 3% chance that one of the 8 falls. With 4 digits (a fruit then four numbers) it is 10 in 300,000 per person, which is negligible. **Decided (4 Dec): fruit plus 4 numbers** (`TEMP_DIGITS = 4`).

**Rules.**
- Expires 48 hours after it is issued. An expired one gets the same "wrong" reply as a bad password.
- Removed 72 hours after it is issued: an hourly `pg_cron` job (`remove-old-temp-passwords`) deletes temporary rows past that age. Until then an expired one is still listed as "expired" for the script.
- Both durations live in one place, the database: `private.temp_password_expires_after()` (48 hours) and `private.temp_password_removed_after()` (72 hours). Expiry is worked out from `set_at`, so changing a duration is one `create or replace` in a later migration and needs no data change.
- 10 wrong tries against a live temporary password deletes it (counted on its row, from any address). Karlos reissues. **Awaiting Karlos's confirmation**; kept as planned until then.
- 3 PINs already in use tried at the first-time step also delete it (stops the step being used to find out which PINs are taken).
- Single-purpose. The right temporary password returns `first_time`, never a session. Only the first-time step can use it.
- Honest limit: whoever holds it can set the account up. That is why it goes to the person directly and expires.
- Reissue: Karlos runs the script with `--reissue <login>`. It replaces whatever password the person had (temporary or their own) and ends their sessions. Their PIN is left alone.
- **Open: automatic re-issue.** Making a fresh temporary password for people who haven't set their own (for example when one expires) is undecided, because how it would reach them isn't. Nothing generates one automatically. `issue_temp_password` (with `p_reissue`) and `password_states()` are all a later job or script would need.

## 7. New password rules

New file `supabase/functions/_shared/password.ts` (a new file, so `forgot-pin` doesn't import it and needs no redeploy). Imported by `pin-sign-in`, `manage-staff`, the app's `src/domain/permissions.ts` (the same way it imports `isWeakPin` today) and the script.

`passwordProblem(password, { email, temporary? }): string | null` returns the words to show, or null:
- 8 to 64 characters.
- Not all digits (so it can never be mistaken for a PIN).
- Not on a short denylist of common passwords (a few dozen, kept in the file).
- Not the shape of a temporary password (a list fruit followed by digits).
- Not the part of the work email before the @.
- Not the same as the temporary password (the function checks it in words; the database also checks the hash, see section 13).

Plus `TEMP_FRUIT`, `TEMP_DIGITS` (4), `newTempPassword()` and `PASSWORD_MAX`. The durations are not here; they are in the database (section 6). No length-only "strength meter": the denylist and the length rule are enough here.

## 8. The first-time step

- Not a route. After a sign-in reply of `first_time`, Home switches to the first-time view. The email and temporary password stay in memory only, like today's setup view. `SetUp.tsx` is reused for it; `/setup` redirects to `/`.
- Words (draft, humanizer pass before release): heading "Welcome to Ottobay", then "Choose your own password. You can also pick a PIN for quicker sign-in, or set it up later in Profile. Next time, sign in with your email and password, or with your PIN."
- The PIN is optional (decided 4 Dec). Fields: new password twice (`autocomplete="new-password"`), a PIN twice with "Suggest a PIN" (`NewPinFields`, as today), a "Skip the PIN for now" choice, and a fresh robot check.
- On save, `pin-sign-in` checks `passwordProblem` and the PIN rules, then calls `password_first_use`. That, in one transaction: locks the row, re-checks the temporary password under the same limits, checks the new password isn't the temporary one, checks the PIN isn't taken (the same check as Change PIN; 3 taken PINs voids the temporary password, outcome `used_up`), writes the new hash with `temporary = false`, logs `password_set`, and returns the login.
- Then the function sets the PIN on the Auth user with `pinMark` (as Change PIN does), records the trusted-address sign-in, and returns a one-time link token. The person lands signed in.
- Closing the page halfway changes nothing; the temporary password still works.
- If the PIN fails to save after the password is saved: reply 500 with words saying the password is set and to sign in with it and set a PIN on Profile. Nothing is lost.

## 9. The sign-in screen

- Default view: work email and password (`autocomplete="username"` and `current-password`).
- Link: "Sign in with PIN instead". On the PIN view: "Sign in with email and password instead".
- The device remembers the last choice in `localStorage` (`gb-sign-in-way`: `password` or `pin`). The email itself is never stored by us (the browser may offer it).
- "Forgot your password?" (password view) shows: ask your manager; Karlos sends a new first-time password. No email is sent.
- "Forgot your PIN?" (PIN view) shows: sign in with your email and password, then set a new PIN on Profile, and switches to the password view. The email-link Forgot PIN form leaves the screen.
- "Email me a code instead" stays under the password form, unchanged (it still says it isn't set up until email is).
- "First time here?" and the setup-code screen go.
- When PIN-only sign-in is closed (403 `pin_only_closed`), the screen switches to email and password, as it switches to email and PIN today.
- The email and PIN form leaves the screen. The function keeps accepting it, so nothing breaks for an open tab.

## 10. Rate limits and no user enumeration

- Password tries reuse `private.pin_tries` with `account_key` = the keyed email hash and `pin_only = false`. So they share the existing per-address limits (5 in 15 minutes, 20 for a trusted address, 3 for the unknown bucket) and per-email limits (5 per email and address in 15 minutes, 30 an hour from anywhere) with email-and-PIN tries. Same pattern as `pin_sign_in`: count without a lock, bcrypt compare, take the address and account locks, recount, decide.
- One reply (400 `invalid_credentials`) for: unknown email, wrong password, expired or voided temporary password, turned-off login, the admin, and a malformed request.
- An unknown email still runs a dummy bcrypt compare, so timing matches.
- `first_time` is only ever shown to someone who typed the right temporary password.
- Change password and set-PIN-by-password use the existing per-login key (`staff:<id>`, 5 in 15 minutes).
- Real passwords have no permanent lockout, so nobody can lock a person out for good by guessing; the time limits stop guessing.

## 11. Profile

- **Change password**: current password, new password twice, robot check. Works with the temporary password too. `manage-staff` action `change_password` checks `passwordProblem`, then `password_change` writes the new hash and ends the person's other sessions (keeps this one, using the token's session id). The Auth password is not touched, so no fresh-session swap is needed.
- **PIN card**: "Set a PIN" when they have none, "Change PIN" when they do. Asks for the password, not the old PIN. `manage-staff` `change_pin` accepts `{ password, newPin }` as well as today's `{ oldPin, newPin }`. `password_pin_check` returns `ok | wrong | taken | too_many`; then the function sets the Auth password from the PIN and hands back a fresh-session token, exactly as Change PIN does now.
- The admin has no password, so it keeps the old-PIN form.
- `my_sign_in_ways()` tells Profile which cards to show (`has_password`, `has_pin`).
- **Is the PIN required? Decided (4 Dec): no.** Fewer PINs means fewer targets for PIN-only guessing, and office staff may never want one. The first-time step offers it and Profile nags gently ("Add a PIN for quicker sign-in") until one is set.

## 12. The Staff page

- Remove the setup code card and the "Give a new setup code" button (decided 4 Dec: the setup-code screens leave the app now; the database objects are tidied later, section 23).
- "Reset PIN" (shown only when the person has a PIN) only clears the PIN (decided 4 Dec). It first opens a confirmation pop-up (draft words: "This removes Jo's PIN. They will need to sign in with their email and password and set a new PIN on Profile." with "Remove PIN" and "Cancel"). Then it calls new `public.clear_pin(p_staff)`: the same rank and "not yourself, not the admin" checks as `issue_setup_code`, clears the PIN, ends their sessions, logs `pin_reset`. Their password is not touched.
- "Not set up" now means no password of their own yet (`staff_not_set_up()` redefined).
- Add person: name, role and work email, no code. Everyone except the admin needs a work email (decided 4 Dec). The note after saving says "Ask Karlos (KP) to send their first password."
- **Hiring day to day (open).** As written: the manager adds the person, then tells Karlos; Karlos adds one line to his list and reruns the script. That keeps temporary passwords off the Staff page, as asked, but Karlos becomes the bottleneck for every new hire. A later option is a manager-only "Make a first-time password" button that shows it once; not in this phase.

## 13. Admin, shared yard tablet, demo store, pitch site

- **Admin**: unchanged. PIN only, no work email, no password row. `password_sign_in` and `issue_temp_password` refuse it; it gets the plain "wrong" reply.
- **Shared yard tablet**: groomers flip to PIN once and the tablet remembers. Warn in the release note: don't let the tablet's browser save passwords (decline the prompt) because others use it.
- **Demo store** (`VITE_DATA_SOURCE=demo`, pick-a-person): drop the setup-code modelling (`setupCode`, `notSetUp` code paths, `newSetupCode`). Change password says it isn't in the demo. Staff page shows no codes.
- **Pitch demo site**: no data changes. Optional redeploy once merged so it shows the new Staff page.

## 14. Database (one migration, `20261214000000_password_sign_in.sql`)

Pure ASCII, every function `security definer`, `set search_path = ''`, explicit revokes and grants, applied once.

As built in slice 1 (4 Dec):

- `log_action` values `temp_password` and `password_set` (used only inside function bodies, like `code_sign_in` was).
- `private.staff_passwords (staff_id uuid primary key references public.staff on delete cascade, hash text not null, temporary boolean not null, wrong_tries int not null default 0, taken_tries int not null default 0, set_at timestamptz not null default now())`. RLS on, no grants. No `expires_at` column: expiry is `set_at` plus the duration.
- The two durations: `private.temp_password_expires_after()` (48 hours) and `private.temp_password_removed_after()` (72 hours).
- Private helpers (no grants): `password_usable`, `password_account`, `temp_password_wrong` (10th wrong try deletes the row), `record_sign_in` (trusted-address bookkeeping, as `pin_sign_in` does), `password_check`, `remove_old_temp_passwords` plus the hourly `pg_cron` job `remove-old-temp-passwords`.
- Service role only:
  - `public.password_sign_in(p_email, p_email_hash, p_secret, p_ip_hash, p_ip_unknown)` returns `outcome (ok | first_time | wrong | too_many), email, staff_id`.
  - `public.password_first_use(p_email, p_email_hash, p_secret, p_new_secret, p_pin_password, p_ip_hash, p_ip_unknown)` returns `outcome (ok | wrong | taken | used_up | too_many), email, staff_id`. `p_pin_password` may be null (no PIN chosen). A new password equal to the temporary one is refused with words (P0001).
  - `public.password_change(p_staff, p_session, p_old_secret, p_new_secret, p_ip_hash, p_ip_unknown)` returns `ok | wrong | too_many`. The address arguments are needed because `pin_tries` rows carry one.
  - `public.password_pin_check(p_staff, p_secret, p_pin_password, p_ip_hash, p_ip_unknown)` returns `ok | wrong | taken | too_many`.
  - `public.issue_temp_password(p_staff, p_email, p_secret, p_reissue)` returns the expiry time. Sets the work email if none is stored (refuses one used by someone else, or one that differs from the stored one), refuses the admin and turned-off logins, refuses to replace their own or a live temporary password unless `p_reissue`, ends sessions on reissue, logs `temp_password`. No `p_days`: the duration is the database's.
  - `public.password_states()`: each non-admin login with its work email and password state (`own`, `temporary`, `expired`, `none`) and expiry, for the script's `--dry-run` and skip decisions (and any later re-issue).
- Signed-in staff (managers, rank checked inside):
  - `public.clear_pin(p_staff)`.
  - `public.my_sign_in_ways()` returns `has_password, has_pin` for the caller.
- Redefine `public.staff_not_set_up()`: a non-admin with no password of their own.
- Refusals raise `P0001` or `22023` or `42501` with written words, so the app shows them.
- Left in place, dormant: `issue_setup_code`, `pin_reset_tokens`, the forgot-pin `setup`, `request` and `reset` actions, and `/reset-pin`. Keeps the migration additive and rollback simple. A later tidy can remove them.
- Regenerate `src/data/database.types.ts`.

## 15. Edge Functions

| Function | Change | Imports |
|---|---|---|
| `pin-sign-in` | New request shapes: `{ email, password }` and `{ email, password, newPassword, newPin? }`. PIN shapes unchanged. New `logic.ts` readers and replies (`first_time` 200, `weak_password` 400 with words). | `guard.ts`, `password.ts` |
| `manage-staff` | New actions `change_password`, `clear_pin`; `change_pin` also takes `password`; `add` makes no code; `setup_code` refused. | `guard.ts`, `password.ts` |
| `forgot-pin`, `send-alerts` | No change, no redeploy. | |

Never logged: passwords, secrets, PINs, emails, tokens, IPs (same rule as today).

## 16. App

- `src/pages/Home.tsx`: password view default, PIN view, remembered choice, first-time view, new Forgot words.
- `src/pages/SetUp.tsx`: becomes the first-time view.
- `src/pages/profile/YouPage.tsx`, `src/pages/ChangePin.tsx`, new `src/pages/ChangePassword.tsx`.
- `src/pages/Staff.tsx`: Reset PIN, no codes, new add note.
- `src/data/store.ts`, `backend.ts`, `supabaseStore.ts`, `demoStore.ts`, `src/state.tsx`, `src/App.tsx` (`/setup` redirect, signed-out list), `src/lib/words.ts`, `src/domain/permissions.ts`.

## 17. The script: `scripts/issue-passwords.mjs` (Karlos runs it, nobody else)

```
node --env-file=.env.local scripts/issue-passwords.mjs --project <ref> --pepper-sha256 <digest> --list <private list> --out <private file> [--reissue <login>] [--dry-run]
```

- Pepper read from the environment, loaded from Karlos's saved copy, with the same `--pepper-sha256` check as `create-admin.mjs`. Same `--project` check as `create-logins.mjs`.
- The list is a plain text file Karlos edits, one `login,work email` per line, `#` for comments. Kept in `Documents\Groomers Bay Private\`.
- Refuses a list or out path inside the repo.
- For each line: refuses the admin, an unknown login and a turned-off login. Skips a person who already has their own password or a live temporary one (so rerunning after adding one line only touches the new person), using `password_states()`. An expired temporary password is reissued. `--reissue <login>` replaces that one person's password on purpose.
- Every line needs a work email (everyone except the admin has one). Refuses a work email that differs from the one already stored (change it on the Staff page first).
- The expiry comes from the database (`issue_temp_password` returns it); the script has no duration of its own.
- Appends `login, work email, temporary password, expiry date and time` to the out file. Never overwrites it, never prints a password. The terminal shows only "issued for <login>" or "skipped <login>: <reason>".
- `--dry-run` lists each login's state and changes nothing.
- Karlos deletes lines from the out file once he has passed them on.

## 18. Tests (written first)

- `_shared/password.test.ts`: every `passwordProblem` rule, `newTempPassword` shape, no bias in the picker over many runs.
- `pin-sign-in/logic.test.ts`: new readers and replies.
- `manage-staff` logic tests: new actions and readers.
- Components: Home (default view, toggle, remembered choice, first-time view, PIN closed fallback), first-time view, ChangePassword, Profile PIN card, Staff (no codes, Reset PIN).
- `scripts/issue-passwords.test.mjs` (`node --test`): list parsing, path refusals, skip and reissue decisions, no password in output.
- pgTAP `supabase/tests/password_sign_in.test.sql`: limits, void after 10, expiry, removal, single-purpose, admin refused, unknown email reply, `clear_pin` ranks, `staff_not_set_up`, grants. Built in slice 1: 206 checks; `onboarding.test.sql`'s Not set up lists updated for the new meaning.
- `scripts/check-password-sign-in.mjs`: end-to-end proof on the dev server's local stack only (Karlos runs it).
- e2e: demo-only changes (Staff page, Profile).

## 19. Security review points

- Same reply and timing for every failure; dummy compare on unknown email.
- Temporary password never yields a session; voids at 10; expires.
- Password and PIN paths share the per-address and per-email budgets, so switching ways doesn't double an attacker's tries.
- Pepper is now load-bearing for passwords too; the recovery note must say so.
- PIN taken check then set is not one transaction (same as Change PIN today); accepted.
- No password, secret or token in logs, URLs, `localStorage` or the repo.
- The Auth hook stays on; Auth's own password sign-in is still refused.
- `clear_pin` follows `issue_setup_code`'s rank rules exactly.

## 20. Build slices (each: tests first, then code, all checks green)

Reordered 4 Dec: the database went first.

1. Migration and pgTAP tests (local stack on the dev server). Done 4 Dec.
2. `_shared/password.ts` and its tests.
3. `pin-sign-in` password and first-time paths.
4. `manage-staff` new actions.
5. App: sign-in screen and first-time view.
6. App: Profile (Change password, PIN card).
7. App: Staff page and demo store.
8. `issue-passwords.mjs` and its tests.
9. Proof script, docs (CLAUDE.md, CHANGELOG, session notes), screenshots.

One branch (`phase-27-password-sign-in`), one PR.

## 21. Live steps, in order

Each step needs Karlos's OK. Read-only checks use the Supabase MCP.

| # | Step | Who | Check after | Rollback |
|---|---|---|---|---|
| 1 | Read-only: migration list ends at `20261213000000`; 9 logins; 1 with a PIN (the admin); 0 work emails; hook on; `private.staff_passwords` doesn't exist. | Claude | as listed | none needed |
| 2 | Apply the migration (MD5 and length check against the merged file first). | Claude, Karlos's OK | table and functions exist; grants as written; cron job `remove-old-temp-passwords` listed; counts unchanged | unschedule the cron job, drop the new functions and table, restore the old `staff_not_set_up` (nothing uses them yet) |
| 3 | Deploy `pin-sign-in` and `manage-staff`. | Claude, Karlos's OK | admin PIN sign-in still works | redeploy the previous versions from `main` |
| 4 | Merge, then production deploy of `main` through the Vercel API. | Karlos merges; Claude deploys | `/`, `/office`, `/groomer` load; sign-in shows email and password | promote the previous deployment |
| 5 | Admin smoke test: PIN view, sign in, Profile shows the old-PIN form. | Karlos | works | as step 4 |
| 6 | Karlos puts the first manager's line in his list, runs `--dry-run`, then the real run. | Karlos only | out file has one line; terminal shows "issued" | rerun with `--reissue`, or delete the row read-only-checked below |
| 7 | Read-only: one `staff_passwords` row, `temporary = true`, `set_at` now (expires in 48 hours); one work email stored. | Claude | as listed | none |
| 8 | Karlos gives the manager the email and temporary password; the manager does the first-time step within 48 hours. | Karlos, manager | signs in | Karlos reissues |
| 9 | Read-only: that row has `temporary = false`; PIN set if they chose one. | Claude | as listed | none |
| 10 | Others, one at a time, as work emails arrive (repeat 6 to 9). | Karlos | per person | per person |
| 11 | Two different people sign in at the yard early, so the yard's address counts as trusted. | staff | trusted count | none |

## 22. Risks and accepted risks

- Karlos is the only way to get a first or replacement password. Accepted for now (question 4, still open).
- With 48 hours, a temporary password not used in time needs a reissue from Karlos, and nothing reissues automatically (open, section 6).
- A guessed temporary password sets up someone's account. Kept small by 4 digits, the void rule and 48 hours.
- Anyone who knows a work email can void that person's temporary password with 10 wrong tries. Accepted: Karlos reissues. (The 10-try rule awaits confirmation.)
- `pg_cron` must be on in live for the removal job (it is: the alert settings migration already schedules one). If the job ever stops, expired rows stay but still can't be used.
- Losing `PIN_PEPPER` now loses passwords as well as PINs. Recovery is documented.
- A shared tablet that saves a password lets the next person in. Release note warns.
- Admin stays PIN-only and can be slowed by a PIN-only flood from outside the yard (already accepted).

## 23. Not in this phase / later

- Forgot password by email, once email is set up.
- Code sign-in should not let someone skip choosing a password while they are not set up.
- A manager-run "first-time password" on the Staff page, if Karlos wants it (open).
- Automatic fresh temporary passwords for people who haven't set their own, once delivery is decided (open).
- Removing the dormant setup-code database objects (`issue_setup_code`, `pin_reset_tokens` setup rows, the forgot-pin `setup` action). The app screens go in this phase.
- `scripts/check-setup-code.mjs` (manual, local stack only) still expects the old Not set up meaning; retire it with the tidy.

## 24. Questions for Karlos

Answered 4 Dec unless marked open (details in section 25).

1. **Temporary password format.** Fruit plus 4 numbers.
2. **Expiry and voiding.** Expires after 48 hours, removed after 72. Voided after 10 wrong tries: **open, awaiting confirmation** (kept as planned).
3. **PIN at first sign-in.** Optional; the step says they can set it up later in Profile.
4. **New hires.** **Open.** Through Karlos and the script for now.
5. **Staff "Reset PIN".** Only clears the PIN, after a confirmation pop-up.
6. **Setup codes.** Out of the app now; database tidy later.
7. **After the first-time step.** Sign the person straight in (unchanged).

## 25. Decisions, 4 Dec 2026

Karlos decided:

1. **Temporary password**: a fruit word plus 4 numbers (not 2).
2. **Lifetime**: expires 48 hours after it is issued (the plan said 7 days) and is removed 72 hours after it is issued. Both are named in one place, the database functions `private.temp_password_expires_after()` and `private.temp_password_removed_after()`.
3. **Open: automatic fresh temporary passwords** for people who haven't set their own. How they would be delivered is undecided. Designed so a later re-issue is simple (`issue_temp_password` with `p_reissue`, `password_states()`), but nothing generates one automatically.
4. **Open: "deleted after 10 wrong tries"**: kept as planned, awaiting confirmation.
5. **PIN at first sign-in is optional.** The first-time step says they can set it up later in Profile.
6. **Staff page "Reset PIN" only clears the PIN.** A confirmation pop-up first says it removes the person's PIN and they will need to set a new one. (UI in slice 7.)
7. **Setup codes**: the screens leave the app now; the leftover database objects are tidied later. No destructive database change: the migration stays additive.
8. **Open: new hires.** How they get a temporary password stays as planned (Karlos's script).
9. **Work email for everyone except the shared admin login.** The admin stays PIN only.
10. **Order**: Phase 27 ships before Phase 26.
