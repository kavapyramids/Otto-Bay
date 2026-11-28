# Handoff: Phase 13 (admin login)

**Status: built on `phase-13-admin`, not yet pushed or live (see "Phase 13 done" at the bottom).** Written 26 Nov 2026, refreshed with Karlos's answers and the advisor's calls at the start of the build. Loop rules: `loop-phases-12-19.md`. Branch: `phase-13-admin`.

## Goal
**Done when:** Karlos signs in with his own admin login, which can do everything every role can (groomer, sales, Tracy, RJ) and edit everything, and it is live.

## Decisions (Karlos, 26 Nov 2026)
- **Admin is "over everything":** the ultimate login. It can do what groomers, sales, Tracy and RJ can, plus edit everything else.
- It sees the office views and the groomer views (My jobs, the Map, the yard editor).
- **Admin can start and finish jobs itself, like a groomer.**
- **The site's board will be told** that KP can see their data through this login.
- **The admin's PIN:** superseded by "The admin's PIN and its accepted risk" below (a fresh random PIN, not the one given in chat on 26 Nov). No PIN is ever written into a file, commit, command line, PR or note.
- **Trial fixes are not in this phase.** Phase 13 is built now, without waiting for Friday. Eyad's trial fixes are built on 27 Nov, after the trial, as their own piece of work.
- **One last clean-up week** comes after Phase 19, before the app is called finished.
- The feedback inbox (Phase 15) is read by Karlos and Eyad. Eyad is a groomer, so reading feedback is a separate flag, not the admin role.

## Decisions (Karlos, 26 Nov 2026, at the start of the build)
- **The admin login is locked down.** It has no work email and no Forgot PIN. The Staff page, `manage-staff`, `forgot-pin` and the database functions refuse to reset, change, rename or turn off an admin, and refuse to give an admin a work email. The only ways to change its PIN are Change PIN on Profile (needs the old PIN) and re-running the creation script in Karlos's own terminal.
- **Admin gets "Reset demo data" too** (the button and `reset_demo`), the same as RJ, while demo mode is on. Reminder: demo mode is still on for live and Eyad's real cars are there, so nobody presses it.

## The admin's PIN and its accepted risk (Karlos, 26 Nov 2026, with the advisor)
- **A fresh random 8-number PIN,** typed by Karlos at the hidden prompt of `scripts/create-admin.mjs` in his own terminal, not the one given in chat on 26 Nov. The script refuses dates (DDMMYYYY, MMDDYYYY, YYYYMMDD, years 1900 to 2099), repeats (one digit, a 2-number or a 4-number block) and straight runs up or down, wrapping ones too, before the PIN goes anywhere near the database.
- **Accepted risk:** with no work email, the admin signs in by PIN only. A flood of wrong PIN-only tries from outside the yard can close PIN-only sign-in for outside addresses, and so lock the admin out, until it stops. Karlos waits it out or signs in from the yard.

## Advisor's calls (confirm in review)
- **Rank and reach:** admin has rank 4, above the general manager. Admin can act on every other login on the Staff page (add, change, reset and turn off groomers, sales, managers and general managers). Nobody, including another admin and the admin itself, can act on an admin from the app or the Edge Functions. `rolesToGive` never includes admin for anyone.
- **Tabs and landing:** My jobs, Map, Office, Reports, Staff. Admin lands on Office after sign-in.
- **Names:** the role label is "Admin (KP)". Jobs the admin does and history entries show the name as "Karlos (KP)" (the login's name plus " (KP)"). A staff name may have only letters, spaces, hyphens and apostrophes (checked after NFKC, in the database and the app), so nobody else can pass as KP.
- **Admin acting as a groomer:** it can claim an Any groomer job, start and finish it, with its own one-job lock, and add photos to its own job. Managers cannot send a job "For" the admin (it is not in the picker). Admin's finished jobs count in "Today so far" but never in the by-groomer report, and the admin never gets a groomer column or a row in the groomers panel.
- **Hidden from everyone, an admin included:** the Staff page list, the "For" picker, lanes and the groomers panel. An admin sees itself only on its own Profile.
- **Shown only to an admin:** the admin in the history filters. (The demo's sign-in picker shows a "KP" group only while the page was opened with `?admin`.)
- **Alerts:** admin is treated like the office (link to `/office`). It is not sent groomer alerts.
- **Creation script:** `scripts/create-admin.mjs`, modelled on `recover-gm.mjs`. It takes `--project`, `--login` and `--pepper-sha256`, reads the PIN twice at a hidden prompt, refuses a PIN already in use, refuses unless the `admin` role exists in the database, and never prints the PIN. Karlos runs it himself.
- **Not in the seed:** the admin is not in `seed.ts` or the sample data migration.

## Lead's plan (first draft; the two sections above settle the details and win where they differ)
- **A new role `admin`,** set only from the database (never from the Staff page), so nobody at the site can make, change, reset or turn off an admin login.
- **Hidden from the site's lists:** never a groomer column, never in the "For" picker, staff lists, the Staff page or the by-groomer report. Jobs it does and history entries show "Karlos (KP)". (See "Advisor's calls": an admin still sees itself on its own Profile.)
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

## Phase 13 done (26 Nov 2026, built; not yet pushed or live)
Built on `phase-13-admin` in three slices (database, app rules and screens, Edge Functions and script), merged into the branch, then fixed after review.

**What was built**
- **Database:** two migrations, `20261203000000_admin_role_enum.sql` (adds the `admin` value) and `20261203000100_admin_role.sql` (rank 4, every role-checking function, protection of the admin row, history hiding, the "Karlos (KP)" name, alerts, `reset_demo` and `save_yard_layout` for the admin). `supabase/tests/admin_role.test.sql` holds the pgTAP checks.
- **App rules and screens:** `permissions.ts` and the screens give the admin the office and groomer views, its own one-job lock, and hide it from the Staff list, the "For" picker, lanes, the groomers panel and the by-groomer report. It lands on Office. Profile shows it only to itself; Appearance, Change PIN and Sign out work as for anyone.
- **Edge Functions:** `manage-staff` refuses to touch an admin and shows the refusal; `forgot-pin` ignores an admin; `send-alerts` and `_shared/alertRules.ts` treat the admin like the office.
- **Script:** `scripts/create-admin.mjs` (with `create-admin.test.mjs`) makes the admin login from Karlos's own terminal. `scripts/check-claim-race.mjs` proves two groomers can't both win one job (local stack only).
- **Demo:** `?admin` on the first page load adds the KP admin to the demo's sign-in list (dev builds only).

**Decisions** (the advisor's calls and Karlos's answers are in the sections above; these came during the build)
- Names may have only letters, spaces, hyphens and apostrophes, checked after NFKC in the database and the app, so nobody else can pass as "(KP)". The database is the stricter of the two: it misses letters added in Unicode 16 and 17 and allows only the common combining accents (U+0300 to U+036F). Names already on live are not re-checked, so a login whose name has a digit or other character can't be renamed or changed on the Staff page until its name is fixed.
- The admin has no work email and no Forgot PIN; the database, `manage-staff`, `forgot-pin` and the Staff page all refuse. Accepted lockout risk is in "The admin's PIN and its accepted risk".
- `create-admin.mjs` refuses weak PINs (dates, repeats, runs), a PIN another login uses, and a login that exists but isn't an admin. Making a new admin needs `--new`: without it a login that doesn't exist is refused (so a misspelt `--login` never makes a second admin), and with it one that exists is refused. It never prints the PIN.
- The database's refusals use the app's words ("This login is managed by KP Enterprise.").

**Checks (all on the branch)**
- 614 unit tests in 55 files; typecheck clean; lint 0 errors with the 2 known warnings; build ok.
- 106 end-to-end tests passed, 4 skipped.
- 165 of 165 pgTAP checks on the local Supabase stack; the race script 3 of 3; the `create-admin` tests 7 of 7.
- The script and the `manage-staff` refusals were proved end to end on the local stack.

**Reviews:** code, security and database reviews found no critical or high issues. Fixed from them: the claim and start re-check race (both now re-check the caller after the row lock), the `forgot-pin` pre-check (removed; the database decides), the name rule (no brackets), refusing weak PINs in the script, and small app fixes (the admin's "Your day" average, admin wording, tidy-ups, more admin tests).

**Open**
- The admin's `staff` row is still readable by signed-in staff at the database level. Lists hide it in the app only. Candidate for Phase 17.
- The database's own claim refusal says "Karlos's already on it." without "(KP)".
- An admin's job in progress has no lane on the office board. It shows in Today so far, the job chart and activity.
- Accepted lockout risk (above).
- "Reset demo data" is available to the admin while demo mode is on. Never press it on live.
- `forgot-pin` and `pin-sign-in` were not exercised locally (they need the Turnstile secret); the database side is covered by pgTAP.
- pgTAP and the race script run on the local stack only, not in CI.
- **Found on live (27 Nov 2026):** an older 7-argument `public.update_task` still exists next to the current 8-argument one. Signed-in users can run it, and it has no admin case. Candidate to drop in a later migration (Phase 17).

**Release steps, in order (each waits for Karlos's OK)**
1. Compare live's migration history with the repo. Then apply `20261203000000_admin_role_enum.sql` and, after it, `20261203000100_admin_role.sql` through the Supabase MCP, as two separate migrations.
2. Deploy `manage-staff`, `forgot-pin` and `send-alerts` (they changed, or import the changed `_shared/alertRules.ts`). `pin-sign-in` did not change.
3. Production deploy of `main` through the Vercel API as `kavapyramids`.
4. Karlos runs `scripts/create-admin.mjs` himself in PowerShell, with the pepper read from his saved copy and the digest from `supabase secrets list`. This first run makes the login, so it takes `--new` (later runs leave it out to set a new PIN):
   ```
   $env:PIN_PEPPER = (Get-Content '<path to your saved copy>' -Raw).Trim()
   node --env-file=.env.local scripts/create-admin.mjs --project <project ref> --login <admin login> --pepper-sha256 <digest> --new
   Remove-Item Env:PIN_PEPPER
   ```
   He types a fresh random 8-number PIN at the hidden prompt, twice. Nobody else runs it or sees the PIN.
5. Read-only check of `/`, `/office` and `/groomer`. Karlos signs in as the admin himself.

Never run `scripts/check-live.mjs` while Eyad's data is on live with demo mode on.

## Live on 27 Nov 2026

PR #18 "Phase 13: Admin login" was merged into `main` (merge commit `c7fd5a85e20dacd77fcabdbbcc951fbaa6bac164`), and CI on `main` passed. Everything below was done with Karlos's OK.

- **Migrations** applied through the Supabase MCP as two separate migrations: `admin_role_enum` (live version 20261126224809) and `admin_role` (live version 20261126224955). Checked after: `staff_role` has `admin`; `rank_for('admin')` is 4; `staff_rank_check` allows 0 to 4; there is no admin staff row yet; the 25 replaced function bodies match the file; 3 row-level security policies include admin.
- **Edge Functions deployed:** `manage-staff` v10, `forgot-pin` v4, `send-alerts` v10 (`verify_jwt` unchanged: true, false, false). `pin-sign-in` was not redeployed (still v3).
- **Production** deployed from `main` at `c7fd5a8` through the Vercel API as `kavapyramids`: deployment `dpl_4z4okSn19v9Rg2FMn3wDwNGs1UAD`, READY, on groomers-bay.vercel.app. `/`, `/office` and `/groomer` return 200. The automatic deploy of the merge was BLOCKED (the usual Hobby block).
- Demo mode is still on. The pitch site was not redeployed.

**Still Karlos's to do:** run `scripts/create-admin.mjs --new` himself in PowerShell (steps above; the admin login does not exist yet), then sign in as the admin. Until then nothing in the app changes for staff.

**Next:** the emailed one-time sign-in code (own branch and PR, draft in `email-code-sign-in.md`), then Eyad's trial fixes, then Phase 14.
