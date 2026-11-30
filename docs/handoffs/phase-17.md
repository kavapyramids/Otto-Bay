# Handoff: Phase 17 (clean-up and hardening)

**Status (29 Nov 2026): DONE and live. PR A merged (PR #35, nothing to deploy). PR B merged (PR #36, merge commit `0bf034a`) and deployed (`dpl_28no8DKiB3TiWK1bTmdS5yR7u1fo`). PR C merged (PR #38, merge commit `f6cc8a3`); its migration is applied on live and production serves `main` at `f6cc8a3` (`dpl_6NXxZoheBKDD3jvgN7tsnpaREdTX`). See "Phase 17 done" at the bottom.** Loop rules: `loop-phases-12-19.md`, `loop-advisor-fable.md`.

## What Phase 17 is
Close what Phase 11 left open and what Phases 12 to 16 handed on, so the base is clean before the icons (Phase 18) and the native apps (Phase 19). It is three pull requests, in this order, each reviewed and merged by Karlos before the next starts.

**Done when:** every item below is done or consciously deferred with a reason, and CI runs the database tests.

## Karlos's decisions (29 Nov 2026)
- **Three PRs:** A (tests and CI, nothing live), B (app-only hardening, with self-hosted fonts and arrow keys on the map), C (small database clean-up and closing out the leftovers).
- **The job-photos storage gap waits for the paid plan.**
- **Turning off old-style and short PINs waits for the onboarding phase.**
- **Not in Phase 17:** the migration-history repair and any Supabase GitHub integration, real thumbnails, the bundle size, and the scrub of the first client's name from old docs.
- **29 Nov, later:** "please deploy the PR and complete phase 17 3rd PR and all of the cleanups. Please make sure it is all green before we start phase 18."

## The three pull requests
**PR A: tests and CI** (PR #35, merged 29 Nov; nothing went live):
- End-to-end tests run against a built bundle (`vite build` then `vite preview` on port 5180, output in `dist-e2e/`) instead of the on-demand dev server, with two workers on a laptop and a trace kept on failure. `?admin` keeps working in that build through `VITE_DEMO_ADMIN=yes`, which only the e2e build sets (`src/data/backend.ts`, `demoAdmin`).
- CI gets a second job, `database`: local Supabase stack (CLI pinned to 2.122.0, only the services the tests need), `supabase test db` (pgTAP), `scripts/check-claim-race.mjs`, then `scripts/check-car-note-files.mjs` last.
- Every action in the workflow is pinned to a full commit SHA.
- `npm run test` also runs `scripts/create-admin.test.mjs` (Node's own test runner).
- Docs brought up to date; the stale Phase 9 mock-up is deleted.

**PR B: app-only hardening** (PR #36, merged 29 Nov, merge commit `0bf034a`; deployed 29 Nov as `dpl_28no8DKiB3TiWK1bTmdS5yR7u1fo`): self-hosted fonts and Google out of the CSP in `vercel.json` (M11); arrow keys, Home and End on the map (M19); Grey car contrast checked (4.76:1, no change).

**PR C: small database clean-up and the leftovers** (PR #38, branch `phase-17-cleanup`, merged 29 Nov as `f6cc8a3`; migration applied and deployed, see "Phase 17 done"):
- **Migration `supabase/migrations/20261208000000_drop_old_update_task.sql`** drops the leftover 7-argument stub `public.update_task(uuid, text, text, public.task_priority, timestamptz, timestamptz, timestamptz)` (signature read from the local catalogue with `pg_get_function_identity_arguments`). It only raised "Refresh the page" since `20261127000000_more_groomers.sql`. Pure ASCII, LF endings, 588 bytes, MD5 `36c99cf3936d469c5bcc3a0ad216e8fe` (of `git show HEAD:` the file). `set local lock_timeout = '5s'` first. Callers searched across the app, tests, scripts and Edge Functions: the app sends 9 arguments (`updateTaskArgs` in `src/data/rows.ts`); the only 7-argument caller was the retired `scripts/check-live.mjs`, whose one line now expects "Could not find the function" (not run: the script is retired).
- **pgTAP** in `supabase/tests/booked_jobs.test.sql`: the 7-argument version is gone (`to_regprocedure` is null), only the 8- and 9-argument versions are left and neither has a default, their execute rights are unchanged (authenticated only), and a 7-argument call, in place or with the 7 names as supabase-js sends them, gets 42883 "function does not exist" and changes nothing. Checked through the local REST API too: a 7-name call to `/rest/v1/rpc/update_task` gets 404 `PGRST202` "Could not find the function". The written-first checks failed 4 of 122 before the migration and pass after.
- **CI pins raised** (both v4.4.0 pins run on `node20`, which GitHub flags): `actions/checkout` to v7.0.1 (`3d3c42e5aac5ba805825da76410c181273ba90b1`) and `actions/setup-node` to v7.1.0 (`949feb2413d6458794dcd2491c4babbbce0c15c1`), both `node24`. `supabase/setup-cli` stays at v3.2.0 (`689adcfb80d947100a1eab127289b97d1fb07b13`), the newest release: a composite action whose own steps are `actions/setup-node` v7.1.0 and `oven-sh/setup-bun` v2.2.0, both `node24`. Looked up with `gh api` (`repos/<repo>/commits/<tag>` and the tags list, which give the commit an annotated tag points at; both agree) and each version's `action.yml` (`runs.using`). Release notes read for checkout v5, v6, v7 and setup-node v5, v6, v7: nothing this workflow relies on changed. `fetch-depth` still defaults to 1 with HEAD checked out (the car-note proof's `git show HEAD:` needs only that); v6 moves the saved credentials to a separate file; v7 blocks fork code only on `pull_request_target` and `workflow_run`, which this workflow does not use. setup-node still takes `node-version` and `cache`; v5's automatic cache applies only with a `packageManager` field (there is none, and `cache: npm` is set anyway); v7 stops exporting a dummy `NODE_AUTH_TOKEN` (nothing here publishes). They ran clean on GitHub (see "Phase 17 done").
- **Smooth scroll respects reduced motion** (Phase 11 low): the scroll to a car from a search link in `src/components/YardMap.tsx` glided even with reduced motion on; both yard scrolls now use one check (`glide`). Test in `src/components/YardMap.test.tsx`, failed first.
- App code changed (`YardMap.tsx`), so a production deploy of `main` was needed after the merge (done, see "The live steps PR C needed").

## Status of every leftover (final)
Status words: **done** (with the PR or the file that shows it), **PR C** (done in PR #38), **deferred** (reason and where it will be picked up), **Karlos** (his to do or decide), **dropped**.

### From Phase 11 (`phase-11.md`, "Not fixed" and the low list)
| Item | Status |
|---|---|
| M11, fonts from Google | **done**, PR #36 |
| M16, real thumbnails (re-signing done in Phase 11) | **deferred**, paid plan |
| M18, "Show older jobs" repeating rows | **done** in Phase 11, `History.test.tsx` |
| M19, arrow keys on the map; Grey car contrast | **done**, PR #36 |
| M19, the rego search tap on a real iPhone | **Karlos** to try |
| `task_log` has no index on `at` | **done**, `20261201000000_audit_hardening.sql` (`task_log_at`) |
| A production build falling back to demo mode | **done**, `pickDataSource` in `src/data/backend.ts`, tested in `backend.test.ts` |
| CI actions pinned by tag | **done**, PR #35; raised to Node 24 releases in **PR C** |
| The stale Phase 9 mock-up; `docs/plan.md` header and section 2 | **done**, PR #35 |
| The SQL harness in CI | **done**, PR #35 |
| Smooth scroll ignores reduced motion | **PR C** (`YardMap.tsx`, `glide`) |
| The drawer closes on a drag that ends outside | **done**, `src/components/Drawer.tsx` lines 31-32 (press and release must both be on the backdrop), test in `Frame.test.tsx` line 60 |
| `manage-staff` sends a new PIN without `no-store` | **done**, every reply goes through `reply` in `supabase/functions/_shared/guard.ts` line 229 (`Cache-Control: no-store`), test in `guard.test.ts` line 221 |
| CSV export gated by the yards permission | **done**, its own rule `canExportHistory` (Tracy and RJ, and the admin) in `src/domain/permissions.ts` line 57, used in `History.tsx`; tests in `permissions.test.ts` and `History.test.tsx` |
| Robot-check hostname; missing `worker-src`, `manifest-src`, COOP; a changed work email voiding reset links; failed car-history and CSV load messages; a failed push registration still saying alerts are on | **done** in Phase 11 (`phase-11.md`, "Notable low items") |
| Robot-check action not checked | **deferred**: an Edge Function change and a redeploy of the three PIN functions; goes with the rate-limit key change, clean-up week after Phase 19 |
| Rate-limit hashes keyed with the service-role key | **deferred**: needs a new secret from Karlos and three function redeploys; clean-up week after Phase 19 |
| A failed Forgot PIN password write uses up the link | **deferred**: an Edge Function change and a deploy; clean-up week after Phase 19 |
| `set_staff_active` callable directly (skips the ban step) | **deferred**: needs a design (it is a core staff function on live); clean-up week after Phase 19 |
| Two people choosing the same PIN at the same instant | **deferred**: the fix is a constraint on live data; onboarding phase, when every PIN is set again |
| The first-sign-in upgrade race | **deferred** with the raw-PIN path, onboarding phase |
| `LEGACY_RAW_PINS` off and `SIGN_IN_PIN_MIN` raised to 8 | **deferred**, onboarding phase |
| Two log lines print a login name | **deferred**: still in `supabase/functions/pin-sign-in/index.ts` lines 61, 71 and 72 (the shared-PIN and raw-PIN upgrade lines). An Edge Function change; lines 71 and 72 go away with the raw-PIN path, so onboarding phase |
| Orphan photo files never removed | **deferred**: no files exist (0 job photos stored); paid plan, when photos are used |
| Sign-in token lasts as long as Auth's email OTP setting | **Karlos**: a dashboard setting (Email OTP expiry 300 seconds), on his dashboard checklist |
| Yard layout saves at the same instant could cross sections (suspected) | **deferred**: never reproduced, and a fix is a database change; clean-up week after Phase 19, with a reproduction first |
| Migrations can't be replayed | **deferred** with the migration-history repair (a separate supervised decision, each live step with Karlos's OK) |
| Fold choices left in `localStorage` after sign-out | **deferred**: they are open or closed flags per person, keyed by staff id, nothing private; clearing them on sign-out would forget each person's choices on a shared yard device, so it needs a decision; clean-up week after Phase 19 |
| Times shown in device time, alerts in NZ time | **deferred**: day boundaries already use yard time (`src/lib/time.ts`), but card times (`timedLabel`) use the device clock; the yard's devices are on NZ time, and changing every shown time is wider than this PR; clean-up week after Phase 19 |
| A stale "For" choice in Send a job | **deferred**: if the chosen groomer leaves the board while the form is open, no option shows as picked and the database refuses with "Pick a groomer who's on the board, or Any groomer." Switching silently to Any groomer could send a job somewhere the sender didn't mean, so it needs a decision; clean-up week after Phase 19 |
| Both logos download | **deferred**: the theme can be set by hand (`data-theme`), which a `<picture>` media query can't follow, so the fix is an inline logo; Phase 18 (icons) or the clean-up week |
| Unused exports | **deferred**: finding them reliably needs a tool such as knip, a new dependency; clean-up week after Phase 19 |
| Lint warnings | **done** down to 2 known warnings in `src/state.tsx` (Phase 11); those 2 are accepted (fast refresh only, no effect on the build) |
| The 731 kB bundle, and every event reloading every table | **deferred** (Karlos, 29 Nov) |
| The migration-history repair and the Supabase GitHub integration | **deferred**, a separate supervised decision |
| Hiding the admin's `staff` row at database level | **deferred**: a design change (the app already hides it from lists, the "For" picker, lanes and reports); clean-up week after Phase 19 |
| The dashboard checklist (JWT expiry, Secure email change, Confirm email, Email OTP expiry, rate limit, Turnstile on, exposed schemas, Vercel members) | **Karlos** |

### Handed on by Phases 12 to 16
- Phase 12: review the "groomers edit yard layouts" rule: **Karlos** (product decision, open).
- Phases 13 and 14: the older 7-argument `update_task`: **PR C** (dropped). The 8-argument wrapper stays (an open tab on an older app, and the admin pgTAP checks call it). The admin's accepted lockout risk stays accepted.
- Phase 15: replying by email, and one shared admin login or one each (decided 29 Nov: one admin login): **Karlos** for the reply emails. Staff reloading open tabs: **Karlos**.
- Phase 16: e2e tests timing out under load, and CI not running the pgTAP files or the storage proof: **done**, PR #35.
- Phase 16: the same write-time gap on the live `job-photos` bucket: **deferred**, paid plan. The open live check of job photos, locking the Map car sheet while photos upload, text notes on before photos, `scripts/create-admin.mjs --new` on live, the Turnstile and `TURNSTILE_HOSTNAMES` update for the new address, and adding work emails before onboarding: **Karlos**.
- PR B: keep `public/fonts/README.md` in `public/` (served on the live site once deployed) or move it out: **Karlos**.

## Checks (PR C, 29 Nov 2026, this laptop)
Run one at a time, after rebuilding the local database from scratch (`supabase db reset --local`; the CLI is not linked to a remote in this folder):
- `supabase test db`: 1204 of 1204 in 6 files (1200 before; this PR removes 4 checks of the stub and adds 8).
- `node scripts/check-claim-race.mjs`: exit 0, 3 of 3.
- `node scripts/check-car-note-files.mjs`: 33 passed, 0 failed (exit 0).
- `npm run test`: 876 of 876 in 71 files, plus 7 of 7 in `scripts/create-admin.test.mjs`; the same with `TZ=UTC`.
- `npm run typecheck`: clean. `npm run lint`: 0 errors, the 2 known warnings in `src/state.tsx`. `npm run build`: built (the known large-chunk warning).
- `npm run test:e2e`: 131 passed, 7 skipped (2.3 minutes).
- GitHub Actions itself ran on the PR and on `main`: both jobs green, and the raised pins ran clean.

## The live steps PR C needed (each with Karlos's OK, after the merge; all done, see "Phase 17 done")
1. **Apply `20261208000000_drop_old_update_task.sql`** through the Supabase CLI or MCP. First compare the text the database will receive with the repo file: MD5 `36c99cf3936d469c5bcc3a0ad216e8fe`, 588 bytes; stop if they differ. It gives up after 5 seconds waiting on a lock: if so, apply it again. Afterwards `select to_regprocedure('public.update_task(uuid, text, text, public.task_priority, timestamptz, timestamptz, timestamptz)')` is null and the 8- and 9-argument versions remain.
2. **No Edge Function deploy** (no function code changed).
3. **A production deploy of `main`** through the Vercel API (see `CLAUDE.md`), because `src/components/YardMap.tsx` changed. The app does not depend on the migration (it never called the 7-argument form), so the order of steps 1 and 3 does not matter. Then check `/`, `/office` and `/groomer` load.

## End-to-end stability (PR A, 29 Nov 2026)
Measured on this laptop (8 cores): with the dev server, 130 tests (125 pass, 5 skip). After moving to a built bundle with two workers and fixing two order-dependent Calendar assertions in `e2e/calendar.spec.ts`, three runs in a row with unit tests alongside each passed 125 with 5 skipped (3.9 to 4.1 minutes). The slowest test is no faster; what changed is that nothing depends on the on-demand compiler. A failed test keeps its trace (`trace: 'retain-on-failure'`).

## CI database job (PR A)
- Supabase CLI pinned to 2.122.0. It starts Storage `v1.84.19` and Postgres `17.11.0.006`, the versions the storage proof was written against.
- `supabase start -x studio,imgproxy,mailpit,logflare,vector,edge-runtime,postgres-meta,realtime` starts five containers (Postgres, Auth, REST, Storage, the gateway) in about 40 seconds.
- `scripts/check-email-code.mjs` is left out: it needs `supabase functions serve` and a scratch env file with test secrets.

## Phase 17 done (live 29 Nov 2026)
Phase 17 is done and live. Three PRs, plus two docs PRs in between (#34 and #37).
- **PR #35 (PR A):** database tests in CI, steadier end-to-end tests, docs. Merged; nothing to deploy.
- **PR #36 (PR B):** fonts served from `public/fonts`, Google removed from the Content-Security-Policy, arrow keys and a screen-reader hint on the yard map. Merged as `0bf034a`, deployed as `dpl_28no8DKiB3TiWK1bTmdS5yR7u1fo` at `2b39d72`; real headers and font fingerprints checked on both addresses.
- **PR #38 (PR C):** database clean-up and the leftovers closed out. Merged as `f6cc8a3`.

**PR #38's live steps, each with Karlos's OK:**
1. Migration `drop_old_update_task` applied once, after a fingerprint check: the text the database received matched the repo file (MD5 `36c99cf3936d469c5bcc3a0ad216e8fe`, 588 bytes). Recorded on live as version 20261129021650. The 7-argument `public.update_task` is gone; only the 8- and 9-argument forms remain, unchanged.
2. Production deployment `dpl_6NXxZoheBKDD3jvgN7tsnpaREdTX` of `main` at `f6cc8a3`, serving both addresses. `/`, `/office`, `/groomer`, `/calendar`, `/feedback` and `/yards` returned 200 on both. The CSP still lists no Google host.
3. No Edge Function deployed. `private.settings.car_notes` was still false at that point (switched on 1 Dec 2026, still untested on live because there are no cars), demo mode is still on, and no data was written.

**Checks.** CI on `main` at `f6cc8a3`: both jobs green (`check` and `database`). Final local checks on that code: 876 unit tests (also in UTC) plus 7 script tests, 131 end-to-end passed with 7 skipped, 1204 pgTAP checks in six files, the claim-race check, the storage proof 33 of 33, typecheck, lint (2 known warnings) and build clean. The raised action pins (`actions/checkout` v7.0.1, `actions/setup-node` v7.1.0) ran clean and the older-Node-runtime warning is gone. `scripts/check-live.mjs` now refuses to run at all (retired).

**Not verified by anyone:** a real iPhone, Safari or Firefox for the self-hosted fonts; a screen reader on the yard map; ~~a real job-photo upload and delete on live since the Phase 16 file guard went onto `storage.objects`~~ (upload and display verified on live 1 Dec 2026; delete is not possible in the app).

**Leftovers.** Every remaining leftover has a final status above: done already, fixed, or deferred to the clean-up week after Phase 19, the onboarding phase, or the paid plan.

**Open with Karlos (unchanged):** job photos on finished jobs (leave on, or take away until the paid plan); written damage notes without photos (now, or hidden until the paid plan); reply emails for feedback; confirming the Phase 15 defaults he was shown; whether `public/fonts/README.md` stays in `public/`; Eyad's trial fixes (parked until he sends the list); the docs-only scrub of the first client's name from old docs.

**Only Karlos can do:** run `scripts/create-admin.mjs --new` (one admin login, shared only between Karlos and Eyad); the address switch for `ottobay.vercel.app` (Turnstile widget hostname in Cloudflare, then the `TURNSTILE_HOSTNAMES` secret, then sign in himself); ask staff to reload open tabs; the reminder to add everyone's work emails before the onboarding phase.

**Next:** Karlos runs `/compact`, then Phase 18 (car icons: a car with no photo shows an icon of its body type in its paint colour). Its handoff is a draft from 26 Nov, so the first step is a refreshed plan and decisions for Karlos before any edits. A known decision: where a car's body type comes from (a field on the car form, or worked out from the make and model text).
