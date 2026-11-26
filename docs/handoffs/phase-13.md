# Handoff: Phase 13 (admin login)

**Status: ready to build.** Written 26 Nov 2026, refreshed the same night with Karlos's answers. Loop rules: `loop-phases-12-19.md`. Branch: `phase-13-admin`.

## Goal
**Done when:** Karlos signs in with his own admin login, which can do everything every role can (groomer, sales, Tracy, RJ) and edit everything, and it is live.

## Decisions (Karlos, 26 Nov 2026)
- **Admin is "over everything":** the ultimate login. It can do what groomers, sales, Tracy and RJ can, plus edit everything else.
- It sees the office views and the groomer views (My jobs, the Map, the yard editor).
- **Admin can start and finish jobs itself, like a groomer.**
- **Miles's board will be told** that KP can see their data through this login.
- **Karlos has chosen his own 8-number PIN** (given in chat on 26 Nov). It is never written into a file, commit, command line, PR or note. When the login is made on live, Karlos types it himself at a hidden prompt in his own terminal.
- **Trial fixes are not in this phase.** Phase 13 is built now, without waiting for Friday. Eyad's trial fixes are built on 27 Nov, after the trial, as their own piece of work.
- **One last clean-up week** comes after Phase 19, before the app is called finished.
- The feedback inbox (Phase 15) is read by Karlos and Eyad. Eyad is a groomer, so reading feedback is a separate flag, not the admin role.

## Lead's plan (agreed in principle; confirm details while building)
- **A new role `admin`,** set only from the database (never from the Staff page), so nobody at Miles can make, change, reset or turn off an admin login.
- **Hidden from Miles's lists:** never a groomer column, never in the "For" picker, staff lists, the Staff page or the by-groomer report. Jobs it does and history entries show "Karlos (KP)".
- **Acting as a groomer:** it can claim, start and finish jobs. Its finished jobs count in "Today so far" but not in the by-groomer report.
- Every rule in `src/domain/permissions.ts` and every database function that checks a role gets the admin case, test first. Security review required (role checks, RLS, `manage-staff`, `pin-sign-in`, `forgot-pin`).
- **Making the login:** a script like `scripts/recover-gm.mjs` (it already derives the PIN_PEPPER password and checks `--pepper-sha256`), with the PIN read from a hidden prompt, not an argument. It must refuse a PIN another login already uses (PIN-only sign-in needs unique PINs). Run only after the migration is live, with Karlos's OK.
- **Flag for Karlos:** someone who knows him could guess his chosen PIN. The sign-in limits slow guessing; he can change it later through Change PIN on Profile.

## Where the admin role touches (map, 26 Nov 2026)
A read-only search made this map, so check each line before relying on it. Later migrations replace earlier definitions; the file named is the latest one found.

- **App types and rules**
  - `src/domain/types.ts:3`: the `Role` union.
  - `src/domain/permissions.ts`:
    - `isBoss` (:10) and `can` (:13);
    - `canEditYards` (:22) and `canSetCarStatus` (:37);
    - `rankForRole` (:50, gm 3 down to groomer 0, so admin needs a rank) and `outranks` (:58, has a gm shortcut);
    - `canActOn` (:61);
    - `rolesToGive` (:64; admin must never be in it);
    - `staffChangeProblem` (:72), `pinResetProblem` (:94) and `ownWorkEmailProblem` (:121).
  - `src/lib/status.ts:6`: `ROLE_NAME` needs a label.
- **Database**
  - `20261121000000_schema.sql`:
    - the `staff_role` enum is at :7, so a new migration runs `alter type ... add value 'admin'`;
    - the rank check `between 0 and 3` is at :24 and needs widening;
    - `cancel_task` is at :197.
  - `20261125000100_staff_management.sql`: `rank_for` (:53), `add_staff` (:139), `sign_in_list` (:206).
  - `20261126000000_gm_manages_managers.sql`: `outranks` (:5).
  - `20261127000000_more_groomers.sql`:
    - `lock_groomer` (:44, `role <> 'groomer'`);
    - `create_task` (:89), `update_task` (:147), `start_task` (:180), `claim_task` (:204), `finish_task` (:235), `release_task` (:260);
    - `set_shift_status` (:279), `check_staff_change` (:296), `update_staff` (:342), `add_task_photo` (:448);
    - the `push_alert` trigger (:422; not read in full).
  - `20261201000000_audit_hardening.sql`:
    - `my_role` (:42);
    - `set_work_email` (:419), `set_staff_active` (:456), `log_pin_reset` (:480);
    - the photo upload policy (:509 to :528, groomer only);
    - `reset_demo` (near :572; check for a gm gate).
  - `20261202000000_two_yards.sql:33`: `save_yard_layout` allows `('groomer','manager','gm')`. Admin must be added.
  - `20261125000200_push_alerts.sql`: not read; check it for role use.
  - Regenerate `src/data/database.types.ts` after the migration.
- **Edge Functions**
  - `manage-staff/logic.ts:8-9,36`: the role list and validation. Admin must be refused here.
  - `manage-staff/index.ts:68`: the caller gate.
  - `_shared/alertRules.ts:36,142,158`.
  - `send-alerts/index.ts:98,202`: the role mapping and the `/groomer` or `/office` link.
  - `pin-sign-in` and `forgot-pin` have no role checks.
- **Lists that must hide admin**
  - Lanes: `src/lib/lanes.ts:35` and `src/domain/queue.ts:19,37`.
  - The "For" picker: `TaskForm.tsx:66-74`.
  - `GroomersPanel.tsx:17`.
  - The Staff page list: `Staff.tsx`, not read in full.
  - The sign-in groups: `Home.tsx:199-202`.
  - History filters: `History.tsx:80-81`.
  - The by-groomer report: `src/domain/reports.ts:95-102` and `Reports.tsx:133`.
  - "Karlos (KP)" naming: `activity.ts:50,62` and `history.ts:202-210`.
- **Tabs and landing**
  - `Header.tsx:20,23,95`.
  - `Home.tsx:20`.
  - `alerts.ts:34`.
  - `demoStore.ts:93,97,386`.
- **Scripts**
  - `create-logins.mjs` takes roles from `seed.ts` and sets raw-PIN passwords. Don't add admin to the seed.
  - `recover-gm.mjs` (:50 requires `gm`) is the model for the new admin-creation script: it uses `pinPassword`, `pinMark`, `uniquePin` and `--pepper-sha256`.
- **Tests that list roles**
  - `permissions.test.ts`, `yards.test.ts:132`, `Staff.test.tsx:90`.
  - `reports.test.ts`, `lanes.test.ts`, `rows.test.ts`.
  - `supabaseStore.test.ts`, `demoStore.test.ts`: it imports `two_yards.sql?raw`, so update it if `save_yard_layout` moves to the new migration.
  - `manage-staff/logic.test.ts`.
