# Phase 27 plan: work email and password first, PIN second

Status: built on the branch, with Karlos's decisions of 4 Dec 2026 (section 25, including the three later ones, 11 to 13, and the second round in section 30). Slices 1 to 4 (the database with the review fixes of section 14a, `_shared/password.ts`, `pin-sign-in`, `manage-staff`) are built on the branch and proved on the dev server's local stack; nothing is applied to live or deployed. Phase 27 ships before Phase 26.

## 1. Goal

People sign in with their work email and a password by default. A PIN stays as the quick second way in, set on Profile. Each person's first password is a temporary one that Karlos makes with a script and hands out himself, or that Tracy or RJ makes with a button on the Staff page and passes on (decision 13). The first time someone uses it, the app takes them to a "first time here" step to choose their own password and, if they want, a PIN.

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
- **Temporary password**: a fruit plus 4 numbers, made by Karlos's script, valid 48 hours, removed 72 hours after issue, voided after 5 wrong tries, and good for one thing only: the first-time step. It never opens a session by itself.
- **First-time step** is a view inside the sign-in screen (no route, no link). New password twice, an optional PIN twice (they can set it up later in Profile), then the person is signed in.
- **Profile**: "Change password" (needs the current one) and "Set a PIN" / "Change PIN" (needs the password). The admin keeps the old-PIN form.
- **Staff page**: no codes. "Reset PIN" only clears a PIN. "Not set up" means no password of their own yet. Add person adds a name, role and work email; then Tracy or RJ taps "Make temporary password" (shown once on their screen), or Karlos issues it with the script.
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

**How strong it is.** With 2 digits there are about 3,000 possibilities. The void rule below allows only 5 guesses, so the chance a given temporary password is guessed before it voids is about 5 in 3,000 (0.17%). For someone who knows all 8 work emails, that is roughly a 1.3% chance that one of the 8 falls. With 4 digits (a fruit then four numbers) it is 5 in 300,000 per person, which is negligible. **Decided (4 Dec): fruit plus 4 numbers** (`TEMP_DIGITS = 4`).

**Rules.**
- Expires 48 hours after it is issued. An expired one gets the same "wrong" reply as a bad password.
- Removed 72 hours after it is issued: an hourly `pg_cron` job (`remove-old-temp-passwords`) deletes temporary rows past that age. Until then an expired one is still listed as "expired" for the script.
- Both durations live in one place, the database: `private.temp_password_expires_after()` (48 hours) and `private.temp_password_removed_after()` (72 hours). Expiry is worked out from `set_at`, so changing a duration is one `create or replace` in a later migration and needs no data change.
- 5 wrong tries against a live temporary password delete it (counted on its row, from any address; decided 4 Dec, decision 12). The number is `private.temp_password_wrong_limit()`, next to the two durations. Karlos or a manager makes a new one. The 5th wrong try still gets the plain `wrong` reply (section 22 has how this meets the per-address limit).
- 3 PINs already in use tried at the first-time step also delete it (stops the step being used to find out which PINs are taken).
- Single-purpose. The right temporary password returns `first_time`, never a session. Only the first-time step can use it.
- Honest limit: whoever holds it can set the account up. That is why it goes to the person directly and expires.
- Reissue: Karlos runs the script with `--reissue <login>`. It replaces whatever password the person had (temporary or their own) and ends their sessions. Their PIN is left alone. A manager can also make a new one with the Staff page button, but only for someone without a password of their own (section 12).
- **Re-issue is never automatic (decided 4 Dec, decision 11).** When a temporary password has run out, Karlos re-runs his script (an expired one is replaced without `--reissue`), or Tracy or RJ taps "Make temporary password" again. Not built: any job that makes one by itself.

## 7. New password rules

New file `supabase/functions/_shared/password.ts` (a new file, so `forgot-pin` doesn't import it and needs no redeploy). Imported by `pin-sign-in`, `manage-staff`, the app's `src/domain/permissions.ts` (the same way it imports `isWeakPin` today) and the script.

`passwordProblem(password, { email, temporary? }): string | null` returns the words to show, or null:
- 8 to 64 characters.
- Not all digits (so it can never be mistaken for a PIN).
- Not a common password: the SecLists 10k list cut to entries of 8 or more characters, plus the app's own names and the demo password (2,163 entries, `_shared/common-passwords.ts`). Only the server checks it (`serverPasswordProblem`); the app's `passwordProblem` runs the other rules and shows the server's refusal for this one (Karlos, 4 Dec 2026).
- Not the shape of a temporary password (a list fruit followed by digits).
- Not the part of the work email before the @.
- Not the same as the temporary password (the function checks it in words; the database also checks the hash, see section 13).

Plus `TEMP_FRUIT`, `TEMP_DIGITS` (4), `newTempPassword()` and `PASSWORD_MAX`. The durations are not here; they are in the database (section 6). No length-only "strength meter": the common-password list and the length rule are enough here. `PASSWORD_MIN` is 8 (Karlos, 4 Dec 2026).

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
- "Reset PIN" (shown only when the person has a PIN) only clears the PIN (decided 4 Dec). It is offered only when the person has a password of their own (review M2): someone with a PIN but no password (or only a temporary one) would otherwise be left with no way in. For them the row offers "Make temporary password" instead. It first opens a confirmation pop-up (draft words: "This removes Jo's PIN. Jo will sign in with their work email and password and can set a new PIN on Profile." with "Remove PIN" and "Cancel"). Then it calls new `public.clear_pin(p_staff)`: the same rank and "not yourself, not the admin" checks as `issue_setup_code`, then refuses ("Jo has no password yet. Make a temporary password first.") if they have no password of their own, clears the PIN, ends their sessions, logs `pin_reset`. Their password is not touched.
- "Not set up" now means no password of their own yet (`staff_not_set_up()` redefined).
- Add person: name, role and work email, no code. Everyone except the admin needs a work email (decided 4 Dec). After saving, the new person shows as "Not set up" with the button below.
- **"Make temporary password" (decided 4 Dec, decision 13).** Tracy or RJ taps it on a person's row; the app shows the temporary password once, on their screen, to pass on. Same rank and lock rules as `issue_setup_code` and `clear_pin` (a live manager, general manager or admin; not themselves; the person active; never the admin; only people they outrank; only the admin for a feedback reader). **Claude's design call, for Karlos to confirm:** the button is offered for any non-admin person who is "Not set up" (no password of their own), which covers new hires and people whose temporary password ran out or was voided. It is never offered for the admin, for yourself, or for someone who has set their own password (to replace that, Karlos uses the script's `--reissue`). The person must have a work email first. It goes through `manage-staff` action `make_temp_password`: the function makes the password with `newTempPassword()`, derives the secret and calls `public.make_temp_password` as the manager. Logged in staff history as `temp_password` (by the manager); a re-issue (they already had a temporary one) ends that person's sessions. The plain password is in that one reply only: never stored, never logged. Karlos's script stays as the other route. This replaces "temporary passwords are not on the Staff page" (section 2) for this one button: the password is shown once, never listed.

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
- The two durations: `private.temp_password_expires_after()` (48 hours) and `private.temp_password_removed_after()` (72 hours), and the void count `private.temp_password_wrong_limit()` (5). All three `stable`.
- Private helpers (no grants): `password_salt` (bcrypt cost 10, the one place), `password_usable`, `password_account`, `temp_password_wrong` (the 5th wrong try deletes the row), `record_sign_in` (trusted-address bookkeeping, as `pin_sign_in` does), `password_check(p_staff, p_secret, p_ip_hash, p_ip_unknown, p_new_secret, p_pin_password)`, `remove_old_temp_passwords` plus the hourly `pg_cron` job `remove-old-temp-passwords`.
- Redefined (create or replace, frozen migrations untouched): `private.pin_tries_over` (review M3, section 14a) and `public.set_staff_active` (review L1).
- Service role only:
  - `public.password_sign_in(p_email, p_email_hash, p_secret, p_ip_hash, p_ip_unknown)` returns `outcome (ok | first_time | wrong | too_many), email, staff_id`.
  - `public.password_first_use(p_email, p_email_hash, p_secret, p_new_secret, p_pin_password, p_ip_hash, p_ip_unknown)` returns `outcome (ok | wrong | taken | used_up | too_many), email, staff_id`. `p_pin_password` may be null (no PIN chosen). A new password equal to the temporary one is refused with words (P0001).
  - `public.password_change(p_staff, p_session, p_old_secret, p_new_secret, p_ip_hash, p_ip_unknown)` returns `ok | wrong | too_many`. The address arguments are needed because `pin_tries` rows carry one.
  - `public.password_pin_check(p_staff, p_secret, p_pin_password, p_ip_hash, p_ip_unknown)` returns `ok | wrong | taken | too_many`.
  - `public.issue_temp_password(p_staff, p_email, p_email_hash, p_secret, p_reissue)` returns the expiry time. Sets the work email if none is stored (refuses one used by someone else, or one that differs from the stored one, including one stored by someone else at the same moment), refuses the admin and turned-off logins, refuses to replace their own or a live temporary password unless `p_reissue`, ends sessions on reissue, clears the wrong tries on that email (`p_email_hash`, the keyed hash the Edge Functions use; the script makes it with the same key), logs `temp_password`. No `p_days`: the duration is the database's.
  - `public.password_states()`: each non-admin login with its work email and password state (`own`, `temporary`, `expired`, `none`) and expiry, for the script's `--dry-run` and skip decisions (and any later re-issue).
- Signed-in staff (managers, rank checked inside):
  - `public.clear_pin(p_staff)`. Refused unless the person has a password of their own (M2) and a work email (review fix A3: for anyone else the PIN is the only way in).
  - `public.make_temp_password(p_staff, p_secret, p_email_hash, p_kind)` returns the expiry time (decision 13). Called by `manage-staff` as the manager. `p_kind` is `new` (Make temporary password: only for someone with no password of their own, and not over a live temporary one, review fix A7), `replace` (Make a new temporary password, after that refusal and a confirm: as `new`, over a live one too) or `reset` (Reset password: only for someone with a password of their own; it replaces it and clears their PIN too, review fix A5); anything else, null included, is refused (22023). `p_secret` must be 43 characters of `[A-Za-z0-9_-]` and `p_email_hash` 64 lower-case hex (22023 otherwise), so a manager calling it directly can't clear a login's `staff:` tries. Refusals (P0001 unless marked): "Use Change password on your Profile." (yourself); "Only an active login can get a temporary password."; "This login is managed by KP Enterprise." (42501: the admin, or a feedback reader for anyone but the admin); "Only a general manager can give a manager a temporary password."; "<Name> has no work email yet. Add their work email first."; "<Name> has set their own password." (`new` or `replace`); "<Name> has no password of their own to reset. Use Make temporary password." (`reset`); "<Name> already has a temporary password. It lasts until <yard time>." with the hint `temp_password_live` (`new` over a live one; `manage-staff` turns the hint into `canReplace: true`). Replacing anything ends their sessions and unused one-time sign-in links and clears the wrong tries on their work email. Logged as the manager's `temp_password` (note `Password reset` for a reset, plus a `pin_reset` when a PIN went). Lock order: the per-person `staff_password:` lock, the person's password row, for a reset their reset links and sign-in code, then every staff row; the hash is made before any lock.
  - `public.my_sign_in_ways()` returns `has_password, has_pin` for the caller.
- Service role only, added in review round two: `public.remove_my_pin(p_staff, p_session, p_secret, p_ip_hash, p_ip_unknown)` returns `ok | wrong | too_many` (review fix B3; `manage-staff` `remove_my_pin` calls it after checking the caller's token). The password is checked as Change password checks it (`private.password_check`). Refused with words for the admin ("This login is managed by KP Enterprise.", 42501), "You need a password of your own before you can remove your PIN.", "You need a work email before you can remove your PIN. Ask Tracy or RJ." and "You have no PIN to remove.". On `ok` the PIN goes, their other sessions end (this one stays) and it is logged as their own `pin_reset` with the note `PIN removed`.
- `private.drop_pin(p_staff, p_keep_session)`: the one place a PIN is cleared (the Auth password, its marks and GoTrue's token columns), with every session but `p_keep_session` and every unused one-time sign-in link ended. Used by Reset PIN, Reset password and Remove my PIN.
- `private.email_budget_closed(p_email_hash, p_trusted)` and the daily caps (review fix A8), with `alarm` on `password_sign_in` and `password_first_use` (review fix B2): see section 28.
- Redefine `public.staff_not_set_up()`: a non-admin with no password of their own.
- Refusals raise `P0001` or `22023` or `42501` with written words, so the app shows them.
- Left in place, dormant: `issue_setup_code` (its grant to signed-in callers is revoked, review fix A4: nothing in the app or the Edge Functions calls it), `pin_reset_tokens`, the forgot-pin `setup`, `request` and `reset` actions, and `/reset-pin`. Keeps the migration additive and rollback simple. A later tidy removes them (section 23).
- `src/data/database.types.ts` regenerated on the dev server's local stack at `7bd06c3` (`supabase gen types typescript`): identical to the committed file.

## 14a. Review fixes to the migration (part E, 4 Dec)

The coordinator's review of slice 1, fixed in the unapplied migration with pgTAP written first:

- **M1** `password_pin_check` ran `private.pin_owners` (a bcrypt compare per login) under the address lock, bringing back sign-in queueing. `private.password_check` now does all its bcrypt work before the locks, as `pin_change_check` does: the compare, then on a match the new PIN's `pin_owners` check and the new password's hash; then the locks, the recount and the decision. `password_first_use` makes the new hash before its locks too, and `issue_temp_password` and `make_temp_password` before theirs.
- **M2** `clear_pin` refuses with "<Name> has no password yet. Make a temporary password first." unless the person has a password of their own (a temporary one doesn't count). Section 12's pop-up wording follows.
- **M3** The per-email "30 wrong tries an hour from anywhere" was a lever to lock a person out. `private.pin_tries_over` is redefined (create or replace in this migration; the frozen file is untouched) so that budget is kept per trust group, as H1 keeps the PIN-only budget: a caller at a trusted address counts only trusted rows, every other caller (the unknown bucket included) only untrusted ones. Each group closes only itself, so a flood from outside can't shut the person out at the yard. Every other limit is unchanged, and for an outside caller nothing is looser (they can't make trusted rows). The password functions set `pin_tries.trusted` on their email-keyed rows; `pin_sign_in` already did (H1). This also changes the work email and PIN path in the same way; no other function writes email-keyed rows. Judged not risky: one predicate in a function already redefined once, with every existing pgTAP file still passing. **Flag for Karlos:** from the yard, a work email is now limited by the yard's own limits (20 an address, 5 an email an address in 15 minutes, and the yard's own 30 an hour), not by tries from outside.
- **L1** Turning a login off deletes their temporary password (their own stays). `set_staff_active` redefined with only that delete added, taken before the staff rows lock.
- **L2** A wrong current password in Change password or Set PIN against a live temporary one counts toward its 5.
- **L3** The three duration and count functions are `stable`.
- **L5** `issue_temp_password` inserts the work email with `on conflict do nothing` and reads it back, so one set by someone else at the same moment is refused, not replaced. `make_temp_password` needs the email to exist already and takes the staff lock `set_work_email` takes.
- **L6** `private.password_salt()` is the one place for the bcrypt cost (10), used for every hash and every dummy compare.
- **L7** Every issue (script or Staff page) clears the wrong tries counted on that email, as a Forgot PIN reset does. Each function needs the email's keyed hash for this (`p_email_hash`).
- **L8 (recorded)** A password sign-in records the address in `private.pin_ok`, so it counts toward making an address trusted, as a PIN sign-in does. Intended: trust means "two different people with a right secret signed in from here", and a password is a stronger secret than a PIN. An outsider still needs two people's passwords to make an address trusted.
- **L9 (superseded by review fix A4)** The `issue_setup_code` grant to signed-in callers is revoked in this migration after all (nothing calls it); the function itself goes in the later tidy (section 23).
- **L4 (recorded)** Timing and race notes accepted as for `pin_sign_in`: an unknown email costs one dummy compare like a known one; the right first-time password does more bcrypt work (the new hash, the PIN check) than a wrong one, which tells the caller only what the reply already says; two first-time steps for one person race and only the first wins; the PIN "taken" check and the Edge Function setting the PIN are not one transaction (as Change PIN).
- Deadlock check: the password row is always taken before the staff rows (`set_staff_active`, `issue_temp_password`, `make_temp_password`), and the password functions never hold a staff row lock when they touch the password row.

## 15. Edge Functions

| Function | Change | Imports |
|---|---|---|
| `pin-sign-in` | New request shapes: `{ email, password }` and `{ email, password, newPassword, newPin? }`. PIN shapes unchanged. New `logic.ts` readers and replies (`first_time` 200, `weak_password` 400 with words). | `guard.ts`, `password.ts` |
| `manage-staff` | New actions `change_password`, `clear_pin`, `make_temp_password`; `change_pin` also takes `password`; `add` takes a work email and makes no code; `setup_code` refused. | `guard.ts`, `password.ts` |
| `forgot-pin`, `send-alerts` | No change, no redeploy. | |

Never logged: passwords, secrets, PINs, emails, tokens, IPs (same rule as today).

As built (slices 3 and 4, 4 Dec). Every reply below is JSON; refusals are `400 { error: words }` from `manage-staff` and `{ code, message? }` from `pin-sign-in`.

- `pin-sign-in` `{ email, password, captchaToken }`: `200 { token_hash }` (their own password), `200 { first_time: true }` (the right first-time password), `400 { code: 'invalid_credentials' }` (anything else), `429 { code: 'over_request_rate_limit' }`.
- `pin-sign-in` `{ email, password, newPassword, newPin?, captchaToken }` (the first-time step): `200 { token_hash }`; `400 { code: 'weak_password', message }` (the words of `_shared/password.ts`); `400 { code: 'weak_pin', message }`; `400 { code: 'pin_taken', message: 'Choose a different PIN.' }`; `400 { code: 'temp_used_up', message: "That first-time password can't be used any more. Ask Tracy or RJ for a new first-time password." }`; `500 { code: 'pin_not_saved', message: 'Your password is set, but your PIN was not saved. Sign in with your email and password, then set a PIN on Profile.' }`; else as above.
- `manage-staff` `add { name, role, email }`: `200 { added: true }`, or `200 { added: true, notice }` when the email was refused after the person was made ("They're added, but their work email wasn't saved: <words> Add it on their row."). Before anything is made: "Enter their work email.", "That doesn't look like an email address.", "Someone else already has that email.". No code any more.
- `manage-staff` `setup_code`: always "Setup codes are gone. Use Make temporary password on their row."
- `manage-staff` `clear_pin { staffId }`: `200 {}`; refusals from `public.clear_pin` (section 12).
- `manage-staff` `make_temp_password { staffId, kind }` (`kind` is `new`, `replace` or `reset`; the old `reset: true` reads as `reset` and `reset: false` or nothing as `new`; anything else is refused as nonsense): `200 { temporaryPassword, expiresAt }` (shown once; never stored or logged); refusals from `public.make_temp_password` (section 14), and for a live temporary password `400 { error: "<Name> already has a temporary password. It lasts until <time>.", canReplace: true }`.
- `manage-staff` `remove_my_pin { password, captchaToken }`: `200 {}`; "Your password now didn't match. Try again."; "Too many tries. ..."; the refusals of `public.remove_my_pin` (section 14); "The robot check didn't work. Try again.".
- `pin-sign-in` logs one warning, with no email, name or address ("one work email reached its limit of wrong password tries ..."), on the wrong try that closes a work email's budget for its trust group (30 an hour or 100 a day) on the password paths (review fix B2). The frozen `pin_sign_in` (work email and PIN) has no `alarm` column, so that path doesn't warn.
- `manage-staff` `change_password { oldPassword, newPassword, captchaToken }`: `200 {}`; "Your password now didn't match. Try again."; "Too many tries. Wait 15 minutes, then try again."; the password rule words; "The robot check didn't work. Try again.". Their other sessions end; this one stays.
- `manage-staff` `change_pin { password, newPin, captchaToken }` (set or change a PIN with the password): `200 { token_hash }` (swap it for a fresh session, as Change PIN); "Your password now didn't match. Try again.", "Choose a different PIN.", "Too many tries. ...", the PIN shape words. The admin keeps `change_pin { oldPin, newPin, captchaToken }`.
- Contracts (tested): an email's keyed hash is made from `emailKey(email)` (trimmed, lower case, as `readWorkEmail`) everywhere; `password_change` and `password_pin_check` get the login from the caller's verified token and the session from that token's `session_id` (`tokenSessionId`), never the request; the token's session is confirmed live (`my_sign_in_ways` as the caller) first; every password secret is `passwordSecret` (`'password:'` prefix, NFC, `PIN_PEPPER`).

## 16. App

- `src/pages/Home.tsx`: password view default, PIN view, remembered choice, first-time view, new Forgot words.
- `src/pages/SetUp.tsx`: becomes the first-time view.
- `src/pages/profile/YouPage.tsx`, `src/pages/ChangePin.tsx`, new `src/pages/ChangePassword.tsx`.
- `src/pages/Staff.tsx`: Reset PIN, no codes, new add note.
- `src/data/store.ts`, `backend.ts`, `supabaseStore.ts`, `demoStore.ts`, `src/state.tsx`, `src/App.tsx` (`/setup` redirect, signed-out list), `src/lib/words.ts`, `src/domain/permissions.ts`.

## 17. The script: `scripts/issue-passwords.mjs` (Karlos runs it, nobody else)

**A fallback only (Karlos, 4 Dec 2026):** the first round on live goes through the Staff page (section 21); the script is for when that can't be used.

```
node --env-file=.env.local scripts/issue-passwords.mjs --project <ref> --pepper-sha256 <digest> --list <private list> --out <private file> [--reissue <login> ...] [--dry-run]
```

Built and proved on the local stack (section 27). As built: `--reissue <login>` may be given more than once, and each must be on the list. Every line is checked before anything changes: a bad line (named by its number and login, never its email), a login or email twice, an unknown login, the admin or a turned-off login stops the whole run with "Nothing was changed." The terminal shows only `issuing <login>: <why>`, `issued <login>`, `skip <login>: <why>` and a count line. The out file gets `login, work email, temporary password, expiry` (the expiry in yard time, for example `Sun 6 Dec 2026 3:00 pm`), is opened for appending before any password is made. It is created with mode 600, which keeps it to the owner on Linux and macOS only: on Windows nothing about the file keeps other programs or accounts from reading it, so it is only as private as the folder Karlos picks (review fix D).

- Pepper read from the environment, loaded from Karlos's saved copy, with the same `--pepper-sha256` check as `create-admin.mjs`. Same `--project` check as `create-logins.mjs`.
- The list is a plain text file Karlos edits, one `login,work email` per line, `#` for comments. Kept in `Documents\Groomers Bay Private\`.
- Refuses a list or out path inside the repo, or inside any other git repository (a `.git` folder or file in any folder above it), comparing real paths: the folder's `realpathSync.native` plus the file name, so a link, junction or short name that leads into a repo is still caught. A missing folder is refused. It warns (without showing the path) when the out file is in OneDrive (under a folder Windows names in `OneDrive`, `OneDriveConsumer` or `OneDriveCommercial`, or any folder whose name starts with OneDrive), since OneDrive copies it to the cloud (review fix D).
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
- pgTAP `supabase/tests/password_sign_in.test.sql`: limits, void after 5, expiry, removal, single-purpose, admin refused, unknown email reply, `clear_pin` ranks, `staff_not_set_up`, grants. Built in slice 1: 206 checks; `onboarding.test.sql`'s Not set up lists updated for the new meaning. Part E and `make_temp_password` brought it to 306: the per-email limits on the password path (5 per email per address, the per-group 30 an hour), password and email-and-PIN tries sharing one budget, `p_ip_unknown` null, `clear_pin` rank cases (gm on gm, admin on gm and on a manager, manager on sales, PIN but no password), ended sessions for `my_sign_in_ways` and `staff_not_set_up`, a reissued row not charged for an older hash's wrong try, the clean-up leaving a just-reissued row, turn off then on with a temporary password, and every `make_temp_password` rule.
- `scripts/check-password-sign-in.mjs`: end-to-end proof on the dev server's local stack only (Karlos runs it).
- e2e: demo-only changes (Staff page, Profile).

## 19. Security review points

- Same reply and timing for every failure; dummy compare on unknown email.
- Temporary password never yields a session; voids at 5; expires.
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

Every step needs Karlos's OK, given by name for that step. Claude's steps go only through the Supabase MCP (`execute_sql` for read-only checks and for a rollback, `apply_migration`, `deploy_edge_function`) and the Vercel MCP (`create_deployment`, and the Vercel MCP's promote for a rollback); no Supabase CLI command touches live in any step or rollback (no `supabase migration repair` either). No step needs a terminal: the first round goes through the Staff page (steps 6 to 10). `scripts/issue-passwords.mjs` is kept as a fallback only (section 17), for when the Staff page can't be used.

**Order and rollback order.** Database first (step 2), then the functions (step 3), then the app (step 4): each needs the one before. Once the functions or the app are live, roll back in the opposite order: the app (step 4's rollback), then the functions (step 3's), then the database (step 2's), because the new functions call the new database functions.

**Steps 2, 3 and 4 run back to back, at a quiet time** (no one being set up or reset). Between them the board works but the Staff page doesn't: after step 2 the old Staff page can't reset or set up anyone (step 2 revokes `issue_setup_code`) and shows everyone as Not set up (`staff_not_set_up` now means no password of their own); after step 3 the new `manage-staff` refuses the old page's `setup_code`. Step 4 ends it. **A rollback runs back to back the same way** (app, functions, database), for the same reason.

| # | Step | Who | Check after | Rollback |
|---|---|---|---|---|
| 1 | Read-only (`execute_sql`): the migration list ends at `20261213000000` (Phase 25 is live; if not, stop); record the number of logins, of logins with a PIN, of work emails, and of `public.staff_emails` rows with **no** work email (`select count(*) from public.staff_emails where work_email is null;`: rows made by the ready-email switch, which now count as no email, review fix A1); the Auth hook is on; `private.staff_passwords` doesn't exist; `has_function_privilege('authenticated', 'public.issue_setup_code(uuid, text)', 'execute')` is true. Also how many non-admin logins can sign in today: `select count(*) from public.staff s join auth.users u on u.id = s.id where s.active and s.role <> 'admin' and private.has_pin(u.encrypted_password, u.raw_app_meta_data);` (expected **0** on live today: Phase 24's clearing block left only the admin with a PIN). **If not 0**, stop and tell Karlos who: those people keep signing in with their PIN through steps 2 to 4 (the PIN paths don't change), but they show as Not set up and need a temporary password (step 6 or Make temporary password) before they can use a password; a setup code they hold stops being renewable at step 2. Karlos decides whether to go on. | Claude | as listed | none needed |
| 2 | Apply the migration with `apply_migration` (name `password_sign_in`), after an MD5 and byte-length check of the text against the merged file. | Claude, Karlos's OK | `private.staff_passwords` and the functions exist; grants as written (the service-role and signed-in functions, no others); `issue_setup_code` no longer executable by `authenticated`; cron job `remove-old-temp-passwords` listed; the counts from step 1 unchanged | See "Step 2 rollback" below. |
| 3 | Deploy `pin-sign-in` then `manage-staff` with `deploy_edge_function`, each with its `index.ts`, `logic.ts` and the `_shared/` files it imports (`guard.ts`, `password.ts`, `common-passwords.ts`); `pin-sign-in` keeps `verify_jwt` false, `manage-staff` true. `forgot-pin` and `send-alerts` are unchanged and not redeployed. | Claude, Karlos's OK | the admin's PIN sign-in still works (Karlos); both functions list the new version | `deploy_edge_function` again with the same files from `main` before the merge (the previous versions) |
| 4 | Karlos merges; then a production deployment of `main` with the Vercel MCP `create_deployment` (git source `kavapyramids/Groomers-Bay`, ref `main`, the merge sha, target `production`). | Karlos merges; Claude deploys, Karlos's OK | `/`, `/office`, `/groomer` load; sign-in shows Work email and Password | promote the previous production deployment through the Vercel MCP |
| 5 | Admin smoke test: PIN view, sign in, Profile shows the old-PIN form. | Karlos | works | as step 4 |
| 6 | Karlos, signed in as the admin, on the Staff page: for each manager (RJ and the branch managers) he sets their work email, taps **Make temporary password** and passes it on (read out or shown, not messaged). The admin can do both for a general manager and a branch manager (proved in pgTAP section 16 and the local proof). | Karlos | each row shows "Temporary password until ..."; History's Sign-in changes lists "Karlos (KP) made a temporary password for ..." | To give a new one: **Make a new temporary password** on their row (the old one stops). To take it away instead: Claude, with Karlos's OK, deletes that person's temporary row with `execute_sql`: `delete from private.staff_passwords where temporary and staff_id = (select id from public.staff where login = '<login>');` |
| 7 | Each manager does the first-time step within 48 hours (work email, the temporary password, a password of their own, a PIN if they want one). | managers | they sign in | Make a new temporary password |
| 8 | Read-only: each manager's `staff_passwords` row has `temporary = false`; PIN set if they chose one; their work emails stored. | Claude | as listed | none |
| 9 | The managers do the same for their own staff on the Staff page (work email, Make temporary password, pass it on); each person does the first-time step within 48 hours. | managers, staff | per person | per person |
| 10 | Two different people sign in at the yard early, so the yard's address counts as trusted. | staff | trusted count | none |

`scripts/issue-passwords.mjs` stays as a fallback only (section 17): Karlos runs it himself, never Claude, if the Staff page can't be used for someone.

**Step 2 rollback** (only once the app and functions are rolled back, or before step 3), with Karlos's OK.

**First, read-only:** who would be left with no way in. Passwords go with the table, but **a PIN cleared since step 2 stays cleared** (Reset PIN, Reset password and Remove my PIN all clear it, and the rollback can't bring it back). Count them: `select count(*) from public.staff s join auth.users u on u.id = s.id where s.active and s.role <> 'admin' and not private.has_pin(u.encrypted_password, u.raw_app_meta_data);` (and list their logins for Karlos). Each gets back in as before Phase 27: once the grant is restored (item 5 below), Tracy or RJ give them a setup code on the old Staff page, and the admin gives one to a manager or general manager who has no way in (the admin keeps its PIN throughout).

Then one `execute_sql` call holding one transaction, in this order:

1. Restore `public.set_staff_active` with `create or replace`, its text exactly as in `20261211000000_onboarding.sql`.
2. Restore `private.pin_tries_over` with `create or replace`, its text exactly as in `20261201000000_audit_hardening.sql`.
3. Restore `public.staff_not_set_up` with `create or replace`, its text exactly as in `20261211000000_onboarding.sql`.
4. Restore `public.set_work_email` with `create or replace`, its text exactly as in `20261206000000_feedback.sql` (its grants stay).
5. `grant execute on function public.issue_setup_code(uuid, text) to authenticated;`
6. `select cron.unschedule('remove-old-temp-passwords');`
7. Drop the 24 new functions, then the table: `public.password_sign_in`, `public.password_first_use`, `public.password_change`, `public.password_pin_check`, `public.password_pin_confirm`, `public.remove_my_pin`, `public.issue_temp_password`, `public.password_states`, `public.clear_pin`, `public.make_temp_password`, `public.unlock_sign_in`, `public.my_sign_in_ways`, `private.password_check`, `private.drop_pin`, `private.record_sign_in`, `private.temp_password_wrong`, `private.password_account`, `private.password_usable`, `private.email_budget_closed`, `private.remove_old_temp_passwords`, `private.password_salt`, `private.temp_password_wrong_limit`, `private.temp_password_removed_after`, `private.temp_password_expires_after` (each with its argument types, as in the migration); then `drop policy "sign-in changes for gm and admin" on public.task_log;` and `drop table private.staff_passwords;`.

Then remove the migration's row from the migration list in the same call: `delete from supabase_migrations.schema_migrations where version = '20261204173506';`. Live stamps its own version when `apply_migration` runs: it recorded this migration as version `20261204173506`, name `password_sign_in`, not the file's `20261214000000`. Read the real version first (`select version, name from supabase_migrations.schema_migrations where name = 'password_sign_in';`) and delete that row. The `log_action` values `temp_password`, `password_set` and `sign_in_unlocked` stay (Postgres can't drop an enum value; unused, they do nothing). Every password and temporary password made since step 2 is gone with the table; work emails set since step 2 stay. `pin_tries` rows the new code kept for a day are trimmed to the old hour by the restored `pin_tries_over` on its next run.

## 22. Risks and accepted risks

- A first or replacement password comes from the Staff page button (the admin for managers, then the managers for their staff; decision 13), or from Karlos's script as a fallback. A manager who taps the button for someone holds that person's temporary password until it is passed on: whoever holds it can set the account up. Same trust as the setup codes it replaces.
- With 48 hours, a temporary password not used in time needs a new one, and nothing makes one automatically (decision 11).
- A guessed temporary password sets up someone's account. Kept small by 4 digits, the void rule and 48 hours.
- **5 wrong tries (decision 12) make voiding easier.** Anyone who knows a work email can void that person's temporary password with 5 wrong tries (it was 10). Accepted: Karlos or a manager makes a new one. The count is on the row and doesn't fall with time, so the person's own typos add up too (5 over the 48 hours voids it).
- **Review M3 changes who a flood shuts out.** A flood of wrong tries on one work email from outside now closes it for outside callers only; at the yard the person keeps signing in. The cost: an attacker at the yard's own address (inside the building, on its internet) is held only by the yard's limits. Accepted, flagged for Karlos (section 14a).
- **How the 5 meets the sign-in limits (proved in pgTAP).** Each try from one address is checked against the address limit (5 failed tries in 15 minutes; 20 for a trusted address; 3 for the unknown-address bucket) and the email-and-address limit (5 in 15 minutes), both before and again after the bcrypt compare. From one untrusted address the 5 wrong tries all fit: tries 1 to 4 get `wrong`, the 5th gets the same plain `wrong` reply and deletes the temporary password, and a 6th from that address gets `too_many` (as any 6th try there would, right or wrong, known email or not, so it tells nothing). From the unknown-address bucket only 3 fit in 15 minutes, so it takes two windows. From several addresses the 5 add up on the row the same way. A try refused with `too_many` is never counted on the row. The per-email 30 an hour is never the one that bites first.
- `pg_cron` must be on in live for the removal job (it is: the alert settings migration already schedules one). If the job ever stops, expired rows stay but still can't be used.
- Losing `PIN_PEPPER` now loses passwords as well as PINs. Recovery is documented.
- A shared tablet that saves a password lets the next person in. Release note warns.
- Admin stays PIN-only and can be slowed by a PIN-only flood from outside the yard (already accepted).

Accepted in review round two (4 Dec, section 28):

- **An outsider who knows a work email can void that person's temporary password with 5 wrong tries.** Nothing to gain but a nuisance; a manager makes a new one (and the replace confirm covers a live one).
- **A manager can make an address trusted.** A manager who makes temporary passwords for two people and signs in with both from one address makes it trusted (20 tries an address and the trusted group's budgets). Same trust as the button itself: they could set both accounts up anyway.
- **Sign-in races of the same class as before.** Two first-time steps for one person race and only the first wins; the PIN "taken" check and setting the PIN are not one transaction (a password changed in between is caught since the fix round, section 29); a reset or reissue landing between a compare and its locks turns a right try into `wrong` (the hash is read again under the locks, review fix A6, so it never lets a replaced secret in).
- **`password_change` can say "wrong" mid-reset.** If a manager's Reset password lands while the person is changing their password, the person's right current password is answered "didn't match" (the row changed under them). They then sign in with the temporary password.
- **The script's out file is plain text, only as private as the folder Karlos picks.** The script refuses any git repository, refuses a list or out path that is a link or anything but a plain file, and warns on OneDrive, Dropbox and Google Drive folders; on Windows the file mode protects nothing. Karlos deletes each line once passed on.

Accepted in the Phase 27 fix round (section 29):

- **The daily caps are a one-day lock-out lever from outside.** Anyone outside the yard who knows a work email can spend its 100 wrong tries a day for the untrusted group, and that person then can't sign in from any address outside the yard until the day is up (at the yard their trusted group still works). A login's own 50 a day (`staff:<id>`) can only be spent from that login's own session. **Unlock sign-in on the Staff page clears both** at once; it leaves the address limits alone, so it frees no attacker's address.
- **Set PIN with the password: a moment between setting the PIN and checking again.** `manage-staff` sets the PIN on the Auth login, then `public.password_pin_confirm` checks the password is still theirs and drops the PIN if not (a Reset password landed in between). For the milliseconds between the two calls the new PIN works; and if the confirm call itself fails (the database unreachable), the reply is an error and the PIN stays, as it would have before this fix. A manager's Reset PIN clears it.

## 23. Not in this phase / later

- **Forgot password by email** (a later idea, not built): "Forgot your password?" emails a reset to the work email, once email sending is set up. Until then it says to ask Tracy or RJ.
- Code sign-in should not let someone skip choosing a password while they are not set up.
- Automatic fresh temporary passwords: decided not built (decision 11).
- **The later tidy** (one migration and a function redeploy, its own PR): drop `issue_setup_code` and the setup rows of `pin_reset_tokens`; remove `forgot-pin`'s `setup`, `request` and `reset` actions (Forgot PIN by email), the `/reset-pin` route and `src/pages/ResetPin.tsx` with its tests; `legacyPin` and `p_legacy_pin` (always null since Phase 24). The app screens for setup codes went in this phase.
- `scripts/check-setup-code.mjs` and `scripts/check-clear-pins.mjs` are retired in this phase (section 28).

## 24. Questions for Karlos

Answered 4 Dec unless marked open (details in section 25).

1. **Temporary password format.** Fruit plus 4 numbers.
2. **Expiry and voiding.** Expires after 48 hours, removed after 72. Voided after 5 wrong tries (decision 12).
3. **PIN at first sign-in.** Optional; the step says they can set it up later in Profile.
4. **New hires.** A "Make temporary password" button for Tracy and RJ on the Staff page, plus Karlos's script (decision 13). Who it is offered for is Claude's call, to confirm.
5. **Staff "Reset PIN".** Only clears the PIN, after a confirmation pop-up.
6. **Setup codes.** Out of the app now; database tidy later.
7. **After the first-time step.** Sign the person straight in (unchanged).

## 25. Decisions, 4 Dec 2026

Karlos decided:

1. **Temporary password**: a fruit word plus 4 numbers (not 2).
2. **Lifetime**: expires 48 hours after it is issued (the plan said 7 days) and is removed 72 hours after it is issued. Both are named in one place, the database functions `private.temp_password_expires_after()` and `private.temp_password_removed_after()`.
3. **Automatic fresh temporary passwords**: closed by decision 11 (not built).
4. **"Deleted after 10 wrong tries"**: replaced by decision 12 (5).
5. **PIN at first sign-in is optional.** The first-time step says they can set it up later in Profile.
6. **Staff page "Reset PIN" only clears the PIN.** A confirmation pop-up first says it removes the person's PIN and they will need to set a new one. (UI in slice 7.)
7. **Setup codes**: the screens leave the app now; the leftover database objects are tidied later. No destructive database change: the migration stays additive.
8. **New hires**: answered by decision 13.
9. **Work email for everyone except the shared admin login.** The admin stays PIN only.
10. **Order**: Phase 27 ships before Phase 26.

Later on 4 Dec, Karlos decided:

11. **Re-issue: nothing automatic.** When a temporary password has run out, Karlos re-runs his script. The "automatic re-issue" open item closes as not built.
12. **Wrong tries: 5, not 10.** A temporary password is removed after 5 wrong tries (`private.temp_password_wrong_limit()`). This makes it easier for someone who knows a work email to void a temporary password; how it meets the per-address limit (also 5 in 15 minutes) is in section 22.
13. **New hires: a button on the Staff page.** Tracy or RJ (branch manager and general manager; same rank and lock rules as `issue_setup_code` and `clear_pin`) taps "Make temporary password" for a person and the app shows it once on their screen to pass on. It goes through `manage-staff`, is logged in staff history, ends the person's sessions on a re-issue, and the plain password is returned once and never stored or logged. The person needs a work email first (Add person takes name, role and work email). Karlos's script stays as the other route. **Claude's design call, flagged for Karlos:** offered for any non-admin person who is "Not set up" (no password of their own: new hires and people whose temporary password ran out); never for the admin, yourself, or someone who has set their own password (section 12).

## 26. App side built (slice 7, 4 Dec 2026, branch `phase-27-password-sign-in`, not merged, nothing live)

### What each screen does
- **Sign-in screen** (`src/pages/Home.tsx`): lands on Work email and Password (with Show / Hide). Links under it: "Sign in with PIN instead", "Email me a code instead" (unchanged) and "Forgot your password?" (says to ask Tracy or RJ for a new first-time password). The PIN view has "Sign in with email and password instead" and "Forgot your PIN?" (goes to email and password with a line saying to set a new PIN on Profile). The last choice (password or PIN) is remembered on the device (`gb-sign-in-way` in `localStorage`, the choice only). If PIN-only sign-in is closed for now, it switches to email and password with a line saying so. A wrong try shows one line for any wrong email or password; the password box is cleared and focused. There is no "First time here?" link and no `/setup` screen (`/setup` now goes to `/`). The admin signs in by PIN as before.
- **First-time step** (`src/pages/FirstTime.tsx`, not a route): after a right temporary password, "Welcome to Ottobay" asks for a new password twice and, optionally, a PIN (with Suggest a PIN, or "Skip the PIN for now"). The password rules are shown up front and checked before sending; the server's words (weak password, weak or taken PIN, rate limits) show inline. If the password saved but the PIN didn't, or the temporary password is used up, it goes back to sign-in with those words. On success the person is signed in. The email and temporary password live in component state only while this step is open.
- **Profile** (`src/pages/profile/YouPage.tsx`, `src/pages/ChangePassword.tsx`): "Change password" (password now, new one twice) and "Set a PIN" or "Change PIN" (password, new PIN twice), labelled from `my_sign_in_ways`. Someone with no password of their own yet is told to ask Tracy or RJ. The admin sees no password card and keeps the old Change PIN form. `/pin` and `#change-pin` still land on the PIN card. Every box is cleared after each try.
- **Staff page** (`src/pages/Staff.tsx`, `src/components/CredentialDialogs.tsx`): Add someone takes first name, work email and role; it says to make a temporary password next. A person with no password of their own is marked Not set up and gets "Make temporary password" (never yourself or the admin): a pop-up shows it once, large, with Copy, `translate="no"`, the 48-hour expiry in yard time and "It won't be shown again."; Done clears the clipboard if it was copied. Everyone else gets "Reset PIN", which opens a native `<dialog>` asking first, then removes only the PIN. Server refusals show in the row or the page banner.

### Data layer as built (`src/data/store.ts`, `backend.ts`)
- Store: `addStaff(staffId, {name, role, email})` returns `{state, notice}`; `clearPin`; `makeTempPassword` returns `{temporaryPassword, expiresAt}`; `notSetUp` (no password of their own); `mySignInWays` returns `{hasPassword, hasPin}`. `setupCode` and `setUp` are gone.
- Auth: `signInWithPassword(email, password, captcha)` returns `'signed_in'` or `'first_time'`; `firstTimeStep(email, temporary, newPassword, newPin | null, captcha)`; `changePassword(old, new, captcha)`; `setPinWithPassword(password, newPin, captcha)`. `forgotPin` is gone.
- The demo store does the same with made-up people: passwords and PINs in memory only (a reload forgets them), 48-hour temporary passwords voided after 5 wrong tries, the same password and PIN rules and refusal words. Only the Not set up id list is kept in `localStorage`.

### Decisions made while building
- **The pitch demo keeps pick-a-person.** A link under the names ("Sign in with email and password, or a PIN") opens the real sign-in screen, so every flow can be shown and tested in the demo.
- **Reset PIN is offered to every set-up person**, because the app can't see whether someone else has a PIN. If they have none, the server's "They have no PIN to reset." shows.
- **Make temporary password checks "no work email" first, then "set their own password"**, in the demo and the database alike (changed with Reset password, section 27, so the two give the same words).
- The Staff edit form no longer says "Forgot PIN won't use a newly changed email for 24 hours." (Forgot PIN by email is not offered on the sign-in screen any more.) `/reset-pin` stays as a dormant page.

### Open questions for Karlos
1. In the demo, the sample people (Rosie, Tracy and so on) count as set up but nobody knows their password, so their Change password and Set a PIN cards can't be used. Only people added in the demo (Add someone, then a temporary password, then the first-time step) can use them. Give the sample people a known demo password instead?
2. Should the Staff page hide Reset PIN for someone with no PIN? That needs a new read (`staff_has_pin` or similar) in a migration.
3. "Forgot your password?" only says to ask Tracy or RJ. Fine until email is set up?

### Not verified
- Against the local Supabase stack or live: only unit tests with a faked client and the demo-mode end-to-end tests. The real `pin-sign-in` and `manage-staff` replies were matched from their code, not run. (Since proved on the local stack: section 27.)
- The demo does not model "3 taken PINs voids the temporary password", the robot check or the rate limits.

Open question 1 is answered by section 27 (a shared demo password); question 3 by Reset password (the words are now true).

## 27. Reset password, demo password, issue-passwords and the local proof (4 Dec 2026, advisor's brief)

### Reset password (a forgotten password)
**The advisor's design call, not yet confirmed by Karlos: please confirm or redirect.**
- Staff page: a set-up person's row has "Reset password" beside "Reset PIN" (never yourself or the admin; off until the page knows who is set up). It opens a native `<dialog>` (words as changed by review fix A5): "This removes <name>'s password and PIN and signs them out everywhere. You get a temporary password to pass on: <name> signs in with it and chooses a new password, then picks a new PIN there or later in Profile." Yes makes the temporary password and shows it in the same show-once pop-up as Make temporary password; the row then reads Not set up.
- One database function, `make_temp_password(p_staff, p_secret, p_email_hash, p_reset boolean)` (the unapplied Phase 27 migration, changed in place). `p_reset` is said outright, and null is refused (22023). False (Make temporary password): only for someone with no password of their own; someone with one is refused ("<name> has set their own password."), so a mis-tap changes nothing. True (Reset password): only for someone with a password of their own ("<name> has no password of their own to reset. Use Make temporary password." otherwise); it replaces it with a temporary one, ends all their sessions and unused one-time sign-in links, and clears the wrong tries on their work email. Their PIN is left alone. Same caller, rank and lock rules as `clear_pin` (a manager or above, not yourself, never the admin, only people you outrank, the feedback reader rule). **Superseded in review round two (section 28):** `p_kind` (`new`, `replace`, `reset`) replaced `p_reset`, and a reset removes the PIN too.
- Staff history: the same `temp_password` entry, with the note `Password reset` (no new log action; the history hides both, as before).
- `manage-staff` reads `reset` (true or false; anything else is refused as nonsense; missing is false) and passes it on. The app's `makeTempPassword(staffId, targetId, reset)` says it every time. (Now `kind`; the old `reset` is still read, section 15.)
- After a reset the person has no password and no PIN, so they sign in with the temporary password and choose both again (review fix A5; before it, the PIN stayed).
- "Forgot your password?" on the sign-in screen already says "Ask Tracy or RJ for a new first-time password. You choose your own password again with it." This is now true, so it is unchanged.

### Demo password for the sample people
- In the demo store only, every sample person (seed `STAFF`) starts with one made-up password, `DEMO_PASSWORD` in `src/data/seed.ts`, until they change it or it is reset. People added in the demo start with none. Profile shows it as a demo hint under Change password only when the build is the demo (`authKind === 'pick'`, the same test the other demo-only help uses). No migration has it; the sample data migration test compares staff rows only and is unchanged. A production build never uses the demo store's passwords.

### `scripts/issue-passwords.mjs`
- As section 17. It imports `newTempPassword`, `passwordSecret` and `emailKey` from `_shared/password.ts` and `keyedHash`, `readPepper` and `readWorkEmail` from `_shared/guard.ts`, so nothing is copied (a test checks the script has no fruit list or maker of its own). `node --test scripts/issue-passwords.test.mjs` (also in `npm run test`): 13 checks of the pure parts.
- The work email's wrong tries are cleared only if `SUPABASE_SERVICE_ROLE_KEY` in `.env.local` is the same key the Edge Functions see (it keys the email's hash). On the local stack that was proved. On live, if `.env.local` holds a different key (for example a newer secret key while the functions see the legacy one), issuing still works but leaves any old wrong tries on that email in place. Low impact; see risks.

### The local proof: `scripts/check-password-sign-in.mjs`
Run on the dev server's local stack only (refuses any address but 127.0.0.1 or localhost), with `supabase functions serve` and a scratch env file in `/tmp` holding a made-up `PIN_PEPPER` and Turnstile's published always-pass test secret; the env file was deleted afterwards. **43 passed, 0 failed**, on commit `5902826`:
- password sign-in wrong and right; an unknown email gets exactly the wrong-password reply;
- a first-time password gives the first-time step and never a session; the step without a PIN and with one (the PIN then signs in); the first-time password is used up after it; 5 wrong tries remove it, with the same reply throughout;
- Change password keeps this session and ends the other; old password stops, new one works; a wrong password now is refused;
- Set a PIN with the password (and refused with a wrong one); this device gets a fresh session;
- a forged `staffId` in the body can't change someone else's password or PIN;
- Reset PIN refused for someone with no password of their own (their PIN still works); for someone with one, the PIN stops and the password still works;
- Make temporary password for someone not set up; never over someone's own password; Reset password gives a working first-time password, the old password stops, all their sessions end, and their ended session is refused by `manage-staff`; a second reset is refused; a manager can't reset a general manager; a groomer can't make one; nobody can reset the admin or themselves;
- Add person needs a work email; with one, the person is added and signs in with a temporary password;
- `issue-passwords.mjs`: `--dry-run` changes nothing; a run issues 2 and the terminal shows no email or password; each issued password opens the first-time step through `pin-sign-in`; a second run skips both; its email hash is the functions' one (a wrong try is counted under it and a reissue clears it); `--reissue` replaces (the old own password stops, the new first-time one works); it refuses a turned-off login, the admin, an out file inside the repo and a wrong pepper, changing nothing.
- pgTAP after the change: 11 files, 1884 checks, all pass (`password_sign_in.test.sql` has a new section 9b for Reset password).

### Test copy for Karlos
- The dev server's preview script now knows `phase-27` (branch `phase-27-password-sign-in`, port 3027), set up like 3024 to 3026; the previous script is kept as `refresh.sh.pre-phase-27.bak`. It is a demo-mode build.

### Open questions for Karlos
1. **Reset password** as designed above (the advisor's call): confirm or redirect. Changed in review round two (fix A5): a reset now **also removes their PIN**, so whoever knew the old password and PIN keeps neither; the dialog says so.
2. Should the demo hint show the demo password everywhere it might help (for example on the sign-in screen), or only on Profile as now?

## 28. Review round two (4 Dec 2026): fixes and accepted items

The coordinator's second review, worked through on `phase-27-password-sign-in` (nothing merged, nothing live). The migration was still unapplied, so it was changed in place, pgTAP first.

### Database (migration `20261214000000_password_sign_in.sql`)
- **A1** A `staff_emails` row with no work email (the ready-email switch makes one) counts as no email everywhere: `issue_temp_password` fills it in rather than refusing. Live step 1 now counts such rows first (read-only).
- **A2** `set_staff_active` takes the per-person `staff_password:` lock first, so turning a login off waits for a password change or temporary password under way instead of deleting the row beneath it.
- **A3** `clear_pin` (Reset PIN) also needs a work email: for anyone without one the PIN is the only way in.
- **A4** `issue_setup_code`'s grant to signed-in callers is revoked. A grep of `src/`, `supabase/functions/` and `scripts/` found no caller.
- **A5** Reset password (`make_temp_password` kind `reset`) clears the PIN too, through `private.drop_pin`, logging a `pin_reset` beside the `temp_password`. The dialog now says so, in the app and the demo store.
- **A6** `password_sign_in` and the other password functions read the stored hash again under the locks; if a reset or reissue replaced it after the compare, the try is `wrong`.
- **A7** `make_temp_password` takes `p_kind` (`new`, `replace`, `reset`). `new` over a live temporary password refuses with "<Name> already has a temporary password. It lasts until <time>." and the hint `temp_password_live`; `manage-staff` passes `canReplace: true`; the Staff row then asks "Make a new temporary password for <Name>? The one they have now stops working." with "Make a new temporary password" and "Keep the one they have". The demo store does the same.
- **A8** Daily caps: 100 wrong tries a day on one work email per trust group (`private.email_budget_closed`), 50 a day on one login's own checks (`staff:<id>`). Rows with an account key are kept a day for this. **Flag for Karlos:** these also tighten the work email and PIN path and Change PIN (never loosen anything).
- **A9** pgTAP for all of the above (`password_sign_in.test.sql`, with small updates to `admin_role`, `feedback`, `onboarding` and `sign_in_code`).
- **A10** Section 14 brought up to date (this file).
- **B3 (database half)** `public.remove_my_pin` (section 14).

### Edge Functions and the password rules
- **B1 (changed)** `PASSWORD_MIN` is 10, in one constant (`_shared/password.ts`); `PASSWORD_RULES` is the one source of the rule words (sign-in first-time step, Profile, the demo). A blocklist (`_shared/common-passwords.ts`) is checked case-insensitively and holds the demo password. **It is a starter list of about 80 entries, not the full 10k list:** fetching the SecLists "10k-most-common" list (Daniel Miessler and contributors, MIT licence) is a download, which needs Karlos's OK. The file's header says where the full list comes from and how to cut it (entries of 10 or more characters).
- **B2** `pin-sign-in` logs one warning (no email, name or address) on the try that closes a work email's budget for its group, on the password paths. The frozen `pin_sign_in` (work email and PIN) has no `alarm`, so that path doesn't warn.
- **B3** `manage-staff` `remove_my_pin { password, captchaToken }`, logic tests first.

### App
- **C1** `autocomplete="off"` on `NewPinFields` and the sign-in PIN box.
- **C2** Profile's PIN card has **Remove my PIN** (asks for the password; "Remove PIN" or "Keep my PIN"; the card's status line says what happened).
- **C3** History shows "Sign-in changes, last 7 days" to managers, general managers and the admin (`canManageStaff`): temporary passwords, resets, chosen passwords, removed PINs, with the admin shown as "Karlos (KP)". Never in the activity feed. **What was done, and the limit:** it is a UI gate only. The rows are already readable by every staff member through the existing `task_log` policy (who, whose login and when; nothing secret), as all history is. Tightening that is a database change for Karlos to decide (open question 2).
- **C4** Focus goes back to the person's name after the Remove PIN confirm, a refused Reset password and Done; the clipboard is cleared on every way the password pop-up closes (Done or Esc); the pop-up says "Read it out to <Name> or show them this screen, rather than sending it in a message."
- **C5** The sign-in notice and the forgot-password line are live regions that are mounted empty and then filled, so a screen reader announces them. (The notice's words go in from an effect, not a second render, which also cleared a new lint warning.)
- **C6** The admin's Profile line says "Change your PIN below." only when a Change PIN form shows (PIN sign-in), not on the demo `?admin` build.
- **C7** The demo logins moved to `src/data/demoLogins.ts`; `demoStore.ts` is 758 lines.
- **C8** `loginEmail` (no callers) removed. `/reset-pin`, `ResetPin.tsx` and `forgot-pin` are on the later-tidy list (section 23). `scripts/check-setup-code.mjs` is retired: setup codes can't be made by signed-in staff and Not set up has a new meaning, so it can't pass. `scripts/check-clear-pins.mjs` is retired too: it proved Phase 24's one-off clearing block, which ran on live on 4 Dec, and its "they read Not set up" checks no longer hold (Not set up now means no password).

### `scripts/issue-passwords.mjs` (D)
Real paths compared (`realpathSync.native` of the parent folder plus the file name, so a link or junction into a repo is caught); any `.git` entry in a folder above the list or out file refuses it; a OneDrive out file gets a warning without the path; the claim that the file mode protects the file on Windows is gone (it doesn't; section 17). Tests for the pure parts: 13 in `node --test scripts/issue-passwords.test.mjs`.

### Docs (E)
- **E1** Every live step goes through the Supabase MCP (`apply_migration`, `deploy_edge_function`, `execute_sql`) and the Vercel MCP (`create_deployment`), each with Karlos's OK by name; no Supabase CLI command in any step or rollback (section 21). CLAUDE.md says the same.
- **E2** Step 2's rollback written out in full and in order; the order between the app, the functions and the database; step 6's rollback fixed; step 1's read-only null-email count (section 21).
- **E3** CLAUDE.md rewritten to describe what exists now: password first, PIN second, temporary passwords (script, Make, replace), Reset password, Reset PIN, Remove my PIN, the limits, the pepper, the retired proofs.
- **E4** Accepted risks recorded (section 22).
- **E5** CHANGELOG updated.

### Proved (all on the dev server; nothing on this PC needs Docker)
- **Local stack** at `7bd06c3`: `supabase db reset`, `supabase test db` **11 files, 1938 checks, all pass**. Types regenerated from it: identical to the committed file.
- **`scripts/check-password-sign-in.mjs`** with the functions served from a scratch env file in `/tmp` (made-up pepper, Turnstile's always-pass test secret; deleted afterwards): **52 passed, 0 failed**. New since section 27: the length rule, a common password and the demo password refused at the first-time step without spending the temporary password; Change password refuses 9 characters; Make temporary password over a live one refused with the replace offer, then replace stops the old one; Reset password removes the PIN; Remove my PIN refused with a wrong password, then the PIN stops and the password still works, then "You have no PIN to remove.". The functions' log had no email, password or temporary-password-shaped text.
- **App checks** (`check.sh all` at `42c6415`): typecheck pass; lint 0 errors, 6 warnings (the 2 known in `src/state.tsx` and 4 in the Phase 25 mock-up generator under `docs/`, none new); unit 1271 passed (plus `node --test` for the two scripts, `issue-passwords` 13 of 13 run on this PC); build pass; e2e 216 passed, 8 skipped, 0 failed. An earlier run (`709d651`) failed only `e2e/admin.spec.ts`, whose line still expected C6's old words (fixed in `752ee3a`).
- **Found while taking the screenshots, fixed in `42c6415`:** the Reset password question ran the name into "signs" ("Josigns in"); and History didn't show a temporary password or reset until the next reload, because the Staff page makes them outside `act` (the shown-once password must not go through it). The page now loads the data again after one. The reset e2e test checks both.
- **Screenshots** (`docs/handoffs/screens/phase-27/`, desktop and phone, demo build): `temp-password` (retaken: the read-out line), `replace-temp` (the replace confirm), `reset-password` (the new words), `remove-pin` (Profile's Remove my PIN), `history-sign-in` (Sign-in changes on History).

### Open questions for Karlos
1. **B1:** answered 4 Dec: yes, the SecLists 10k list (section 30).
2. **C3:** answered 4 Dec: in the database, for general managers and the admin only (section 30).
3. **A8:** the daily caps also apply to work email and PIN and to Change PIN. Fine?
4. **B1:** answered 4 Dec: 8 characters (section 30).

## 29. Fix round (4 Dec 2026): Unlock sign-in, Set PIN re-check, work email dead end, script paths

On `phase-27-password-sign-in`, nothing merged, nothing live. The migration was still unapplied, so it was changed in place, pgTAP first.

- **Unlock sign-in** (Staff page, every other active row, behind a short confirm: "This clears their wrong tries so they can sign in again. It changes no password or PIN."). `public.unlock_sign_in(p_staff, p_email_hash)` (signed-in callers; the caller rules and lock order of `clear_pin`: not yourself, never the admin (42501), only people you outrank, only the admin for a feedback reader) takes the account key off that person's work-email rows (both trust groups) and `staff:<id>` rows, so the per-email and per-login limits, daily caps included, let them in again. The rows stay, keyless, so every address limit still counts them until they age out (a manager's unlock never frees an attacker's address). Logged as the caller's `sign_in_unlocked` (a new `log_action` value), shown in History's "Sign-in changes" as "<Manager> unlocked <Name>'s sign-in", never on the board. `manage-staff` `unlock_sign_in { staffId }` makes the email hash as `make_temp_password` does (no work email hashes to one nobody has). Demo store, permissions (`unlockProblem`) and tests to match.
- **Set PIN with the password, re-checked.** `password_pin_check` reads the stored hash again under the locks (as `remove_my_pin` does): a password replaced between the compare and the locks is `wrong`. After `manage-staff` sets the PIN on the Auth login it calls `public.password_pin_confirm(p_staff, p_secret)` (service role only): if the password is no longer their usable one (a Reset password landed in between), it drops the PIN through `private.drop_pin` (sessions and links with it) and the reply is the plain wrong-password words. The bcrypt compare runs with no lock; the row is then read again under a share lock. The window left is recorded in section 22.
- **A work email can't be cleared into a dead end.** `public.set_work_email` is redefined in this migration, copied exactly from `20261206000000_feedback.sql` (grants kept), with one refusal added: clearing the work email of someone who isn't the admin and has no PIN raises "<Name> signs in with this email. Give them a new one, don't clear it." (P0001). The demo store says the same. Added to step 2's rollback list.
- **`issue-passwords.mjs`:** a list or out path that already exists is resolved whole (`realpathSync.native`) and refused unless `lstatSync` says it is a plain file (a link, folder or device is refused); the sync warning also names Dropbox and Google Drive (or My Drive) folders. 14 `node --test` checks.
- **Section 21:** steps 2, 3 and 4 (and a rollback) run back to back at a quiet time; step 1 counts the non-admin logins that can sign in today (0 expected) and says what to do if not; step 2's rollback no longer says "PINs are untouched" (PINs cleared since step 2 stay cleared), counts first who would have no way in and how each gets back (setup codes again, the admin for managers), and lists `set_work_email` and the 24 functions now dropped.
- **Section 22:** the daily caps as a one-day lock-out lever from outside (Unlock sign-in clears them), sign-in-change rows readable by every staff member (UI gate only), the starter blocklist, and the Set PIN window.
- **Screenshots:** `unlock-sign-in-desktop.png` and `unlock-sign-in-phone.png` (the confirm on the Staff page, demo build).

### Proved (dev server only)
- **Local stack:** `supabase db reset` and `supabase test db`: 11 files, 1978 checks, all pass (`password_sign_in.test.sql` 423, with new sections 12 to 14). Types regenerated from it (`unlock_sign_in`, `password_pin_confirm`, `sign_in_unlocked`) and committed.
- **`scripts/check-password-sign-in.mjs`**, functions served from a scratch env file in `/tmp` (made-up pepper, Turnstile's always-pass test secret; deleted afterwards): **53 passed, 0 failed**, including the new Unlock sign-in check (a work email whose hourly budget is spent refuses the right password; after Unlock it signs in, and the 30 rows stay, keyless).
- **App checks** (`check.sh all` at `6a28b26`): typecheck pass; lint 0 errors, 6 known warnings; unit 1275 passed; build pass; e2e 218 passed, 8 skipped, 0 failed (new: RJ unlocks Tracy's sign-in and History lists it).
- **Not proved end to end:** `password_pin_confirm` dropping a PIN after a real Reset password race through the functions (the race can't be timed from outside; pgTAP proves the database side, and the happy path runs in the local proof).

## 30. Karlos's decisions of 4 Dec 2026 (second round), as built

On `phase-27-password-sign-in`, nothing merged, nothing live. The migration was still unapplied, so it was changed in place, pgTAP first.

- **8 characters.** `PASSWORD_MIN` is 8 (`_shared/password.ts`); the rule words, the demo store and the tests follow from it.
- **The SecLists 10k common-password list.** Downloaded once from its official GitHub repo into a scratch folder outside the repo, read as data only. `_shared/common-passwords.ts` keeps printable-ASCII lines of 8 or more characters, lower-cased, without repeats (2,087 entries), plus the earlier starter entries not already in it, the demo password among them (76): **2,163 entries, about 30 KB**. The header names the source (path, commit and blob), the download date and carries the MIT licence. Only the server checks it (`serverPasswordProblem`, used by `pin-sign-in` and `manage-staff`); the app and the demo store never import the file (a unit test checks every `src/` file, and the built bundle was searched for a list entry), so the demo takes a common password and the app shows the server's refusal on a real board.
- **Sign-in changes are for general managers and the admin.** History shows them only to RJ and the admin (`canSeeSignInChanges`), and a restrictive `task_log` policy, "sign-in changes for gm and admin", keeps the `temp_password`, `password_set`, `pin_reset` and `sign_in_unlocked` rows from everyone else in the database (Realtime follows it; writes are unaffected; the role is read once per query, as the existing rule does). The `pin_reset` rows already on live from Phase 24 are hidden from other staff too, as intended. pgTAP section 15. The demo store has every row, so the History check is its only gate.
- **The first round on live uses the Staff page.** Section 21's steps 6 to 10: the admin sets each manager's work email and makes their temporary password, the managers do the first-time step within 48 hours, a read-only check, the managers do the same for their staff, and two people sign in at the yard early. `scripts/issue-passwords.mjs` stays as a fallback only. The admin can do both for a general manager and a branch manager as built (pgTAP section 16; the local proof does it through `manage-staff`); nothing needed fixing.
- **Change password on Profile** already exists (section 11). **Forgot password by email** is recorded as a later idea, not built (section 23).
- **Also decided:** password first, the Staff page buttons, 5 tries, 48 hours, and Phase 27 before Phase 26 (all as in section 25).

### Proved (dev server only)
- **Local stack:** `supabase db reset` and `supabase test db`: 11 files, 1992 checks, all pass (`password_sign_in.test.sql` 437, with new sections 15 and 16).
- **`scripts/check-password-sign-in.mjs`**, functions served from a throwaway env file in `/tmp` (made-up pepper, Turnstile's always-pass test secret; deleted afterwards): **58 passed, 0 failed**, including a listed common password of 8 characters refused in any case, an uncommon 8-character password taken, and the admin's first round on a general manager and a manager.
- **App checks** (`check.sh all` at `2e5ab37`): typecheck pass; lint 0 errors, 6 known warnings; unit 1279 passed; build pass; e2e 218 passed, 8 skipped, 0 failed.
- **Bundle:** the built app has no entry of the list (searched `dist` for several, `sunshine` among them); the list file is about 30 KB of source in the two functions.
- **Not retaken:** the screenshots; the first-time and Profile ones are from slice 7, and their rule line is the earlier wording.

## Phase 27 done

- **Merged:** PR #49 at `69e8894`.
- **Live, 5 Dec 2026, steps 1 to 4 done:** the migration applied (recorded by live as version `20261204173506`, name `password_sign_in`), `pin-sign-in` v11 and `manage-staff` v18 deployed, and the production deployment of `main` is ready.
- **Step 5:** Karlos signed in as the admin and tested the board.
- **Next:** the first round of set-up (managers, then their staff) happens through the Staff page during the week of 8 Dec 2026 (steps 6 to 10 above).
- **Rollback:** the previous versions are `pin-sign-in` v10 and `manage-staff` v17. Step 2's rollback deletes the migration row by its real version, `20261204173506`.
