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
