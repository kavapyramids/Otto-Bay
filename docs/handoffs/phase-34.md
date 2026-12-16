# Phase 34: Sign-in

Branch `phase-34`, cut from `phase-33`. Read this with `CLAUDE.md` and the Phase 34 sections of
`docs/handoffs/phase-33.md`. Nothing here is live. Needs a security review before it goes live.

## Owner's decisions (Karlos approved the recommended answers, 15 Dec 2026)

1. A branch manager edits everyone in all four teams and the team managers. Only the general manager (and the admin)
   changes branch managers and general managers. A general manager can edit another general manager, as today.
2. Everyone, branch manager and general manager included, changes their own work email only through the
   confirm-by-code flow with their current password. `set_work_email` will refuse self-edits for everyone. The admin
   has no email.
3. A team manager only edits the sales people in their own team. No adding, no turning off, no moving between teams,
   no role changes.
4. A team manager can reset PIN, reset password and unlock sign-in for their own team.
5. A team manager's Staff page shows only their own team and themselves.
6. A team manager works like sales for jobs, cars, notes and photos. No boss powers (they are not added to the
   manager, general manager and admin lists). They do hear "car moved", like managers.
7. Forgot password keeps the PIN and ends every signed-in device.
8. Codes are 8 numbers (the same `CODE_LENGTH` as the sign-in code), last 10 minutes, and allow 3 wrong tries.
9. Temporary passwords and the first-time step stay only for people with no work email. Anyone with a work email sets
   or resets their password through "Forgot your password?". A manager's "Reset password" for a person with an email
   removes the password and ends their sessions (the PIN is kept).
   **Changed 15 Dec 2026 (Karlos):** "Make temporary password" stays as built: a manager can make a temporary password
   for someone who has a work email but no password yet. This replaces "temporary passwords only for people with no
   work email", which could not work, because password sign-in needs a work email.
10. Service team: role sales, team service, managed by the branch manager. Their job queue is Phase 36.
11. Only the general manager, the branch manager and the admin have no team.
12. Teams are entered on the Staff page by the branch manager or general manager; groomers are put in the groomers
    team automatically.
13. "Email me a code instead" stays.
14. The old address gets a short notice when a work email changes. A self-set email can't be used for code sign-in or
    password reset for 24 hours (the general-manager-only `self_set_at` hold is extended to everyone).

## Slices

1. **Teams in the database** (this worker): a `team_manager` role and a team on every staff row; `private.manages`
   decides who may act on whom; the Staff page functions, Reset PIN, Reset password and Unlock use it; team managers
   use the app like sales; pgTAP for all of it; regenerated types. No UI and no Edge Function change.
2. App: `permissions.ts` `manages()`, the Staff page with teams (after the design is approved).
3. Password reset by code and own email change (migration, `forgot-pin`, `manage-staff`), then the screens.
4. Removing what is no longer used (reset links, setup codes), last. Trap: live functions still
   `delete from private.pin_reset_tokens`; re-create them without it in the same migration before dropping the table.
5. Alert rules: team managers hear "car moved"; the wording "Add your work email in Profile".

## Slice 1 built (15 Dec 2026, not live)

- Migrations `20261221000000_team_manager_enum.sql` (the role and the four teams) and `20261221000100_teams.sql`
  (one do block). `staff.team`, filled in for groomers by a trigger and checked against the role by a constraint;
  `private.manages(me, t)`; `public.set_staff_team`; `add_staff` takes an optional team; Reset PIN, Make temporary
  password, Unlock sign-in and work emails use `manages`. New refusal: "You can only change people in your own team."
- **Rank not renumbered.** A team manager is rank 1, the same as sales, so no stored rank, script or app number changes.
  Rank only orders the job queue and the Staff list; who may act on whom is `manages`.
- A team manager can't rename themselves or set their own work email (the same "own team" refusal); slice 3's
  confirm-by-code covers their own email.
- Not yet: `manage-staff` can't add a team manager or pass a team (`ROLES` and the add request); `alertRules`
  `carMovedDefault` leaves team managers out (slice 5); the app shows no teams (slice 2).
- Checks (dev server): pgTAP 17 files, 2717 checks, 0 failing after a clean `db reset` (`teams.test.sql` 112);
  typecheck, lint (0 errors, 6 warnings), unit 1654 of 1654, build, end-to-end 274 passed and 16 skipped.

## Slice 2 built (15 Dec 2026, not pushed, not live)

- `manages()` in `permissions.ts` (full matrix in `src/domain/manages.test.ts`); `canActOn`, `rolesToGive` (now includes
  `team_manager`), `staffChangeProblem`, the three credential checks and `ownWorkEmailProblem` go through it. New:
  `teamProblem`, `teamAfterRoleChange`, `setTeamProblem`, `OWN_TEAM_PROBLEM`. `canManageStaff` now includes team
  managers (page and nav only); `isBoss` does not, so reports, release and the history export stay with managers.
- Data: `team` on `Staff` (optional), `rows.ts`, `setStaffTeam` (Supabase: `set_staff_team`; demo: same rules), add with a
  team. The sample sales people have teams in `seed.ts` (Rosie and Jean used cars, Martin and Tama new cars, Kiz service);
  the seed test only checks tasks and history, so nothing broke. `?mia` adds the demo's used-car manager.
- `manage-staff`: `add` takes an optional `team` and the `team_manager` role; passes `p_team`. Not deployed.
- Staff page: grouped by team for managers; team manager view; Team picker and role hint in Manage; Pick a team;
  `StaffAdd.tsx` split out. Reset password wording unchanged (the code flow is slice 3).
- Saving a new team manager writes the team first, then the role (the database needs the team before the role).
- Demo store: a team manager reads only the work emails and Not set up list of the people they manage.
- Checks (dev server, commit 834e300): typecheck, lint (0 errors, 6 warnings), unit 1695 of 1695, build, end-to-end 278 passed
  and 24 skipped (the extra skips are the picture tests, which run only with `PHASE34_SHOTS=<folder>`).
- Test copy: `livelike.sh refresh phase-34` applied both teams migrations, copy at branch phase-34, commit 834e300, port 3200, 10 staff.
- Pictures: `docs/handoffs/screens/phase-34/` (manager and team manager, list and Manage sheet, light and dark, laptop and phone).
- The demo sign-in list shows team managers under Office once `?mia` is used.

## Slice 3 built (15 Dec 2026, not live): password reset by code, own work email by code

Database (`20261221000150_reset_and_own_email_enum.sql`, `20261221000200_reset_and_own_email.sql`; header has the
decisions, the lock order and the rollback):
- `private.sign_in_codes.purpose` (`sign_in` or `reset`); still one live code a person. `private.code_request` holds the
  old `sign_in_code_request` body; `public.sign_in_code_request` and the new `public.password_reset_request` call it, so
  both share the same limits, locks, budget rows and the shop's 50 emails a day. `sign_in_code_use` now needs
  `purpose = 'sign_in'`.
- `public.password_reset_use` (service role only): on a match, in one go, the code goes, the password is stored (bcrypt of
  the peppered secret), any temporary one goes, every session and unused one-time link ends, the login's sign-in
  lockout rows go, `password_reset` is logged as their own; returns the Auth email for the sign-in link. The PIN stays.
- `public.remove_password` (signed-in managers, `manages` rules): Reset password for someone with a work email and a
  password of their own: the password goes, sessions end, the PIN stays, logged `password_reset`. `make_temp_password`
  no longer takes `reset`.
- `private.email_changes`, `public.email_change_request` and `public.email_change_confirm` (service role only). Confirm
  updates the work email under the person lock, stamps `self_set_at`, voids their codes, links and other people's
  pending changes to that address, ends their other sessions and logs `staff_changed` and `email_changed`.
- `set_work_email` refuses your own for everyone ("Change your own work email on your Profile."; the admin keeps
  "This login is managed by KP Enterprise."). Its 24-hour hold now applies to every self-set address.
- The sign-in changes policy on `task_log` now includes `password_reset` and `email_changed` (general managers and the admin).
- Slice 1 review: `add_staff` and `set_staff_team` lose `service_role`.
- Security review (coordinator): own-email budget rows never count toward an address's code limits. `manage-staff`
  hashes the new address as `email_change_addr:<address>`, and `private.code_request` leaves rows with ip_hash
  `email_change:%` out of its counts anyway. A "taken" ask is counted as a send (the "already used" notice really goes),
  in the email-change domain only. pgTAP: three asks naming Pat's address, then Pat still gets a sign-in and a reset code.

Functions (not deployed):
- `_shared/codes.ts`: the code numbers, `codeKey` (`code:` for sign-in, kept as before; `reset:` for reset),
  `emailChangeKey` (`email_change:<staff id>:<code>`), `emailChangeAddrKey`, and the emails (sign-in code, reset code,
  own-email code, "already used, nothing changed", old-address notice). `forgot-pin/logic.ts` re-exports the numbers.
- `forgot-pin`: `send_reset_code { email, captchaToken }` (reply `{ status: 'sent' | 'not_set_up' }`, as `send_code`) and
  `reset_password { email, code, newPassword, captchaToken }` (reply `{ token_hash }`; refusals `{ error }`: the code
  words, `TOO_MANY_TRIES` with 429, or a password rule's words). Now imports `password.ts`, `common-passwords.ts`, `codes.ts`.
- `manage-staff`: `remove_password { staffId }` (reply `{}`), `email_change_send { newEmail, password, captchaToken }`
  (reply `{ message: 'We sent a code to <address>.' }`) and `email_change_confirm { code }` (reply `{ email }`).
  `make_temp_password` with kind `reset` (or `reset: true`) now says "Reset password has changed. Reload the page, then
  try again." Imports `codes.ts` and `email.ts`.

App data layer: `auth.askResetCode`, `auth.resetPassword`, `auth.emailChangeSend`, `auth.emailChangeConfirm`,
`store.removePassword`; `TempKind` is `new | replace`. The demo: Forgot password says "That isn't available in the demo."
(as the sign-in code does); the own-email change works with the fixed code `DEMO_EMAIL_CODE` (24681357), which its reply
shows. The Staff page's Reset password now calls `removePassword` (its question's words changed to match); every other
screen is for the screens worker.

Checks (dev server, commit 91a861c): typecheck, lint (0 errors, 6 warnings), unit 1709 of 1709, build, end-to-end 278
passed and 24 skipped. pgTAP on the test stack after a clean `db reset`: 18 files, 2967 checks, 0 failing
(`reset_and_own_email.test.sql` 201). `scripts/check-email-code.mjs` against the test stack with `forgot-pin` served
locally: 58 passed, 0 failed (it still refuses anything that isn't 127.0.0.1 or localhost). Nothing on live or the
live-like copy.

## Live steps, in order (the whole phase; Karlos's OK for each)

The whole phase goes live together, after the PR is merged. Nothing is on live. The dev server's test copy has the
first five migrations (`20261221000000` to `20261221000300`) applied; `20261221000400` is not on it yet. Since then
`20261221000200` and `20261221000300` changed in comments only, so the test copy's copies differ from the repo's in
comments, not in what they do.

**Run steps 1 to 4 back to back.** In the gaps people see:
- Between the migrations (step 1) and the function deploy (step 2): a manager using the old Reset password gets a
  developer-style refusal ("make_temp_password needs the 43-character secret, the 64-hex email hash and new or
  replace."), because the old `manage-staff` still sends kind `reset`.
- Between the function deploy (step 2) and the app deploy (step 4): Reset password says "Reset password has changed.
  Reload the page, then try again.", but reloading still loads the old app. A manager or general manager editing their
  own email on the old Staff page is told "Change your own work email on your Profile.", which the old Profile can't
  do yet.

1. Apply these five migrations through the Supabase CLI or MCP, in this order, each checked against the repo copy
   first (byte length and MD5 of `git show HEAD:<path>`; all six files are pure ASCII, with LF line ends):
   - `20261221000000_team_manager_enum.sql`: 627 bytes, MD5 `afe70c4d545e2e1eac32594ae2c70c22`
   - `20261221000100_teams.sql`: 40269 bytes, MD5 `e45652f4b91d52d9be86d5b2a1cd4368`
   - `20261221000150_reset_and_own_email_enum.sql`: 750 bytes, MD5 `560d454b0d10e585ceb24d0708c42f67`
   - `20261221000200_reset_and_own_email.sql`: 40219 bytes, MD5 `11495c72cf408c9493c4ff24c701363d`
   - `20261221000400_email_change_hardening.sql`: 12787 bytes, MD5 `8111fb9b9ff0e15792ddb528ee1568b2`
   The two enum files must each be applied (and committed) on their own before the file after them.
   `20261221000400` only re-creates `email_change_request` and `email_change_confirm` from `20261221000200` (same
   signatures, owner and grants), so it must come after `20261221000200`. It touches nothing `20261221000300` changes,
   so its place relative to that one doesn't matter; it goes here so the hardened versions are live before any
   `manage-staff` can call them.
2. Straight after step 1, deploy all four Edge Functions from the merged `main`:
   - `manage-staff`: the old one sends `make_temp_password` with kind `reset`, which `20261221000200` refuses, and the
     new one calls `email_change_request` with `p_session`, which only `20261221000200` has. It also imports `guard.ts`.
   - `forgot-pin`: the new `send_reset_code` and `reset_password` actions; it no longer has `request`, `reset` or
     `setup` and no longer imports `alertRules.ts`. Imports `guard.ts`. Needs `PIN_PEPPER` (live has it).
   - `pin-sign-in`: `_shared/guard.ts` changed (the setup-code helpers went) and `_shared/password.ts` changed (a
     comment). Behaviour is the same; redeploy so every function bundles the same shared files.
   - `send-alerts`: `_shared/alertRules.ts` changed (team managers hear every car moved; `resetPinEmail` went).
     Not between 03:55 and 06:00 UTC (the reminder runs).
3. Then apply `20261221000300_remove_reset_links.sql`: 7443 bytes, MD5 `29193cce1b8275afe43d8a48c176fb5a`. Only after
   the new `forgot-pin` is live: the old one calls `pin_reset_request` and `pin_reset_use`, which this drops. The app
   hasn't asked for a link since Phase 27, but the live `forgot-pin` still answers `request` and `reset` to a direct
   call that passes the robot check, so a link (30 minutes) could exist at the deploy step. After the deploy the old
   `/reset-pin` page gets a clean "That request didn't make sense." and the person uses Forgot your password. No
   security impact. It re-creates `clear_pin` and `set_staff_active` without
   their link delete, then drops the three functions and `private.pin_reset_tokens`. It has `lock_timeout` 5s; if it
   times out, run it again (it is one transaction).
4. Deploy `main` to production through the Vercel API as usual, then check `/`, `/office`, `/groomer` and that
   `/reset-pin` goes to `/`.
5. Regenerate nothing on live: `src/data/database.types.ts` is already from these migrations (`20261221000400`
   changes no signature, so the generator's output is the same).

Rollback notes:
- `20261221000400`: re-run the two `create function` statements for `email_change_request` and `email_change_confirm`
  from `20261221000200` as `create or replace` (grants stay), then delete its schema_migrations row.
- `20261221000300`: its header has the steps (re-create the table and the three functions from the migrations it names,
  then revoke execute from public, anon and authenticated on all three and grant only service_role on the two link
  functions, and put back the link deletes in `clear_pin` and `set_staff_active`). Without the revokes a signed-in
  person could reset a colleague's PIN. Only needed if an old `forgot-pin` must run again.
- `20261221000200` and `20261221000100`: their headers have the rollback. Roll back `20261221000300` first: its
  re-created `clear_pin` and `set_staff_active` are the versions after `20261221000100`.
- Functions: redeploy the previous versions from `1ba71ff` (Phase 33's `main`). An old `manage-staff` with the new
  database refuses Reset password for people with a work email; an old `forgot-pin` after step 3 can't do the removed
  link actions (unused).
- Enum values (`team_manager`, the teams, `password_reset`, `email_changed`) stay; unused values are harmless.


## Slice 4 built (15 Dec 2026, not pushed to origin, not live): screens

- Forgot your password? (`src/pages/ForgotPassword.tsx`, a `forgot` view of the sign-in screen in `Home.tsx`): email step, then code plus new password twice, the wrong-code line, and "Password saved. You've been signed out everywhere else." shown once on the first screen after sign-in (handed through the redirect state, shown by `App.tsx`). Same robot check and CODE_SENT / CODE_NOT_SET_UP words as "Email me a code instead". The old "ask Tracy or RJ" toggle (`FORGOT_PASSWORD`) is gone.
- Your email card on Profile (`src/pages/profile/YourEmail.tsx`, between You and Change password; the admin has none): address or No work email yet, Change email / Add email in a sheet (new address and current password, then the 8-number code), Email saved, and the Set a password first case. `state.tsx` now exposes `askResetCode`, `resetPassword`, `emailChangeSend`, `emailChangeConfirm`.
- Staff: the Reset password question now reads "Removes Sam's password and signs Sam out. Sam sets a new one with "Forgot your password?". Sam's PIN stays."; a person with no work email gets the help line about Make temporary password in the Manage sheet.
- Demo: Forgot password works with the fixed demo code (the screen says which); `logins.resetPassword` in `demoLogins.ts`. No 3-tries limit in the demo.
- Left as the mock-up has it: "No work email yet. Ask Tracy or RJ." in the You card, "No work email? Ask your manager." on the reset screen, and the Settings alert note. "Add your work email in Profile" (the handoff ties it to alert rules) is for slice 5.
- Checks (dev server, commit 2501a1d): typecheck, lint (0 errors, 6 warnings), unit 1723 of 1723, build, end-to-end 282 passed and 32 skipped (picture tests skipped).
- Pictures: `docs/handoffs/screens/phase-34/` files `*-forgot-*`, `*-email-*`, `*-signin-links` (laptop light and dark, phone light), made with `PHASE34_SHOTS=<folder> npx playwright test onboarding -g pictures --project=desktop` (retaken in slice 5).

## Security review fixes (15 Dec 2026, commit 032c9bf, not live)

Four LOW findings on slice 3, fixed in `20261221000200_reset_and_own_email.sql` in place (it was never applied anywhere):
1. `email_change_request`, taken address: it now deletes the person's pending change before answering, so both
   outcomes void an earlier code and a signed-in person can't tell whether an address is taken by trying an old code.
   pgTAP: ask for an address, then a taken one; the first code no longer confirms.
2. The old-address notice now counts toward the shop's 50 emails a day: `email_change_confirm` inserts a `send` row
   (`ip_hash` `email_change:<id>`, `email_hash` `old_email_notice`) when there was an old address. It is in the
   email-change domain, so it never counts toward anyone's code limits. pgTAP: the row and the shop count.
3. `password_reset_use` and `remove_password` delete the person's pending own-email change (lock order as in the
   header: the email change lock and row before the sign-in code rows). pgTAP: Rosie's pending change goes with a
   reset by code, Hana's with a manager's Reset password.
4. `email_change_request` takes `p_session`, and both it and `email_change_confirm` answer `wrong` (counting nothing)
   unless that session is still live for that person. `manage-staff` passes the session id from the caller's token.
   pgTAP: no session, someone else's and an ended one are all refused and not counted, for both functions.
   `scripts/check-email-code.mjs` passes the session (two new checks); not run (local stack script).

## Slice 5 built (15 Dec 2026, not pushed to origin, not live): removal, car moved, wording

- **Old Forgot PIN links and setup codes removed** (commit 75c8bb9). The live app hasn't offered either since Phase 27
  (the link request went in commit 4fed4b9; `manage-staff` already refused `setup_code`; links lasted 30 minutes).
  Corrected in the final review: the live `forgot-pin` still answers `request` and `reset` to a direct call, so a link
  could exist at the deploy step (see Live steps, step 3; no security impact). Migration `20261221000300_remove_reset_links.sql` re-creates `clear_pin` (the teams version)
  and `set_staff_active` (the password sign-in version) without `delete from private.pin_reset_tokens` (checked line
  by line: the delete is the only change), then drops `pin_reset_request`, `pin_reset_use`, `issue_setup_code` and the
  table. `20261221000200` no longer touches the table either. `forgot-pin` keeps `send_code`, `code_sign_in`,
  `send_reset_code` and `reset_password`; `guard.ts` loses the setup-code helpers; `alertRules.ts` loses
  `resetPinEmail`; `manage-staff` treats `setup_code` as an unknown request; the app loses `ResetPin.tsx`,
  `auth.resetPin` and the sign-in exemption for `/reset-pin`, which now goes to `/` (like `/setup`).
  Deliberately left: the `setup_code` and `pin_reset` `log_action` values (old history rows use them), the return-path
  rule that never sends someone back to `/reset-pin`, and the `pin_reset_requests` budget table (emailed codes use it).
  pgTAP: `onboarding.test.sql` checks the table and functions are gone and that no function still names the table;
  the files that used `issue_setup_code` or links now use `clear_pin` and `password_reset_request`.
- **Team managers hear "car moved"** (commit 85634ab, owner's decision 6): `carMovedDefault` is on for team managers
  (Email off as for everyone), `alertRows` gives them "A car was moved to a bay" (no flagged row), and `alertFor` sends
  them every move. Recipients are decided only in `_shared/alertRules.ts` (app and `send-alerts`); the database just
  posts the log id, so no migration. Unit tests for the default, the grid rows and who hears what.
- **Wording** (commit 50ecec4): You card "No work email yet. Add it under Your email below."; Settings note "Email
  needs a work email. Add yours in Profile." (a branch manager too: everyone adds their own now); Forgot password "No
  work email? Sign in with your PIN and add it in Profile, or ask your manager." (someone who reaches that screen may
  have no way in yet, so the manager line stays). Unit and end-to-end tests changed with them.
- Types regenerated on the test stack (commit ecebec1), byte for byte the generator's output.
- **Laptop Change email pictures** (commit df736c6): the sheet was mostly off the right edge in
  `laptop-*-email-2-sheet.png` and `-3-code.png`. Not a layout bug: in the page the sheet sits at x 864, 416 wide, at
  1280px. A full-page screenshot restarts the sheet's slide-in (`drawer-in` was running again right after the capture),
  so the capture caught it early. The picture test now shoots with `animations: 'disabled'`, and its command takes
  `--project=desktop` (the phone project ran the laptop variants too and wrote the same files). All 27 onboarding
  pictures were retaken (14 files changed; the rest are byte-identical). Looked at: both laptop email-2 sheets, email-3,
  email-4, forgot-1 (laptop dark, phone) and forgot-4; the forgot-1 pictures show the new wording.
- Checks (dev server, commit ecebec1): typecheck, lint (0 errors, 6 warnings), unit 1693 of 1693 (fewer than slice 4:
  the reset link and setup code tests went), build, end-to-end 282 passed and 32 skipped. pgTAP on the test stack after
  a clean `db reset`: 18 files, 2914 checks, 0 failing (`reset_and_own_email` 216, `sign_in_code` 110, `onboarding` 26,
  `password_sign_in` 435, `admin_role` 160, `feedback` 394, `teams` 161). The commits after ecebec1 change only the
  picture test's screenshot options (a skipped test), the pictures and the docs.
  The security fixes alone (032c9bf): pgTAP 18 files, 2982 checks, 0 failing; unit 1723 of 1723.
- Not run: `scripts/check-email-code.mjs` (local stack with `forgot-pin` served; its calls changed for fix 4). The
  test copy (`livelike.sh`) was not refreshed, so it still has only `20261221000000` and `20261221000100`.

## Final review fixes (15 Dec 2026, not live)

A final read-only review found one MEDIUM and three LOWs. `20261221000000` to `20261221000300` were already applied on
the dev server's test copy, so behaviour changes went in a new migration and only comments changed in the old ones.
- **M1 (comment, `20261221000300`):** the rollback now says to revoke execute from public, anon and authenticated on
  the three re-created functions (a new function in `public` gets execute for authenticated and service_role by
  default) and grant only service_role on `pin_reset_request` and `pin_reset_use`; `issue_setup_code` ended with no
  grant to authenticated. Without that a signed-in person could reset a colleague's PIN. Its header also no longer says
  no link can be live (see Live steps, step 3).
- **L2 (comment, `20261221000200`):** `password_reset_use`'s comment now says the bcrypt hash is made while the
  person's email change lock and row are held, and only when the code looks right.
- **L1 and L3 (`20261221000400_email_change_hardening.sql`):** `email_change_confirm` deletes other people's pending
  changes to the same address with `for update skip locked`, so two people confirming one address at once can't
  deadlock (each held their own row, then waited on the other's under `private.lock_staff()`). Checked against the
  code: a skipped change is harmless because `staff_emails.work_email` is unique (`20261128000000_work_emails.sql`), so
  that person's confirm hits `unique_violation` and answers `wrong` (code used up), as for an address taken since the
  code was sent. Both session checks also need `not_after` unset or in the future, as `private.session_live()` does.
  pgTAP: Ivy's own session past its `not_after` is refused and not counted for both functions, and both functions are
  still owned by postgres (the existing grant and security definer checks run after this migration too).
- **Accepted, not changed:** the old-address notice row (`email_change_confirm`, `ip_hash` `email_change:<id>`) counts
  toward that person's own 3 email-change asks an hour and 5 a day, as the comment in the function says.
- Types: not regenerated; `20261221000400` changes no signature, so the generator's output is the same.
- Checks (dev server, commit 458c40c): typecheck, lint (0 errors, 6 warnings), unit 1693 of 1693, build, end-to-end
  282 passed and 32 skipped. pgTAP on the `groomers-bay` test stack after a clean `supabase db reset` (all six
  migrations): 18 files, 2918 checks, 0 failing (`reset_and_own_email` 220). `scripts/check-email-code.mjs` against
  that stack with `forgot-pin` served (scratch env file with Cloudflare's always-pass Turnstile test secret and a random
  pepper, deleted afterwards): 60 passed, 0 failed. The commits after 458c40c change only migration comments and docs.

## Phase 34 done

Merged as PR #57 into `main` at `09a07b1`. On 15 Dec 2026 (UTC) the migrations were applied to live as versions
`20261215104830 team_manager_enum`, `20261215105129 teams`, `20261215105200 reset_and_own_email_enum`,
`20261215105401 reset_and_own_email` and `20261215105457 email_change_hardening`, then, after the functions were
deployed, `remove_reset_links`. Live now has 52 migrations. Functions: `manage-staff` v25, `forgot-pin` v25,
`pin-sign-in` v18, `send-alerts` v29. Production deployment `dpl_7a5JXLrey85ESh4UUqbEv2RdYrsz`.

The larger migrations were applied in one self-verifying step: the file text is checked against its byte length and MD5
before it runs, then it is recorded in the migration history.

Not verified on live: a real Forgot password, Change email or Reset password with a real code.
