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
