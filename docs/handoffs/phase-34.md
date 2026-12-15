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

## Live steps, in order (the whole phase so far; Karlos's OK for each)

1. Apply the migrations through the Supabase CLI or MCP, in this order, each checked against the repo copy first
   (byte length and MD5 of `git show HEAD:<path>`):
   - `20261221000000_team_manager_enum.sql`: 627 bytes, MD5 `afe70c4d545e2e1eac32594ae2c70c22`
   - `20261221000100_teams.sql`: 40269 bytes, MD5 `e45652f4b91d52d9be86d5b2a1cd4368`
   - `20261221000150_reset_and_own_email_enum.sql`: 750 bytes, MD5 `560d454b0d10e585ceb24d0708c42f67`
   - `20261221000200_reset_and_own_email.sql`: 37936 bytes, MD5 `ef42739cf3670c4b5f299f2c48494b49`
   The two enum files must each be applied (and committed) on their own before the file after them.
2. Deploy `forgot-pin` and `manage-staff` together, straight after step 1 (the old `manage-staff` sends
   `make_temp_password` with kind `reset`, which the database now refuses; the old `forgot-pin` doesn't know the new
   actions). `pin-sign-in` too if `_shared/password.ts` changed since its last deploy (only a comment changed here).
   `forgot-pin` needs `PIN_PEPPER`, which live already has.
3. Deploy `main` to production (the app's Reset password and the type changes).
4. Then the screens (Forgot password on the sign-in screen, own email on Profile) in their own PR.
5. Regenerate nothing on live: `src/data/database.types.ts` is already from these migrations.


## Slice 4 built (15 Dec 2026, not pushed to origin, not live): screens

- Forgot your password? (`src/pages/ForgotPassword.tsx`, a `forgot` view of the sign-in screen in `Home.tsx`): email step, then code plus new password twice, the wrong-code line, and "Password saved. You've been signed out everywhere else." shown once on the first screen after sign-in (handed through the redirect state, shown by `App.tsx`). Same robot check and CODE_SENT / CODE_NOT_SET_UP words as "Email me a code instead". The old "ask Tracy or RJ" toggle (`FORGOT_PASSWORD`) is gone.
- Your email card on Profile (`src/pages/profile/YourEmail.tsx`, between You and Change password; the admin has none): address or No work email yet, Change email / Add email in a sheet (new address and current password, then the 8-number code), Email saved, and the Set a password first case. `state.tsx` now exposes `askResetCode`, `resetPassword`, `emailChangeSend`, `emailChangeConfirm`.
- Staff: the Reset password question now reads "Removes Sam's password and signs Sam out. Sam sets a new one with "Forgot your password?". Sam's PIN stays."; a person with no work email gets the help line about Make temporary password in the Manage sheet.
- Demo: Forgot password works with the fixed demo code (the screen says which); `logins.resetPassword` in `demoLogins.ts`. No 3-tries limit in the demo.
- Left as the mock-up has it: "No work email yet. Ask Tracy or RJ." in the You card, "No work email? Ask your manager." on the reset screen, and the Settings alert note. "Add your work email in Profile" (the handoff ties it to alert rules) is for slice 5.
- Checks (dev server, commit 2501a1d): typecheck, lint (0 errors, 6 warnings), unit 1723 of 1723, build, end-to-end 282 passed and 32 skipped (picture tests skipped).
- Pictures: `docs/handoffs/screens/phase-34/` files `*-forgot-*`, `*-email-*`, `*-signin-links` (laptop light and dark, phone light), made with `PHASE34_SHOTS=<folder> npx playwright test onboarding -g pictures`.
