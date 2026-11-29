# Handoff: Phase 17 (clean-up and hardening)

**Status (29 Nov 2026): PR A merged (PR #35, nothing to deploy). PR B merged (PR #36, merge commit `0bf034a`, CI green, Karlos said "merge the PR"); it is NOT deployed, because Karlos has not yet approved the production deploy (after a deploy, check the real response headers on both addresses: the CSP has no Google host, and the `/fonts/*` cache header). PR C not started.** Open for Karlos: do PR C before Phase 18 or leave it for the clean-up week; keep `public/fonts/README.md` in `public/` (it is served on the live site once deployed) or move it out. PR C candidates: drop the 7-argument `update_task` stub; raise the pinned `actions/checkout` and `actions/setup-node` that GitHub flags as targeting an older Node version; any Phase 11 low items he picks. Refreshed from the 26 Nov draft. Loop rules: `loop-phases-12-19.md`, `loop-advisor-fable.md`.

## What Phase 17 is
Close what Phase 11 left open and what Phases 12 to 16 handed on, so the base is clean before the icons (Phase 18) and the native apps (Phase 19). It is three pull requests, in this order, each reviewed and merged by Karlos before the next starts.

**Done when:** every item below is done or consciously deferred with a reason, and CI runs the database tests.

## Karlos's decisions (29 Nov 2026)
- **Three PRs:** A (tests and CI, nothing live), B (app-only hardening, with self-hosted fonts and arrow keys on the map), C (small database clean-up).
- **The job-photos storage gap waits for the paid plan.**
- **Turning off old-style and short PINs waits for the onboarding phase.**
- **Not in Phase 17:** the migration-history repair and any Supabase GitHub integration, real thumbnails, the bundle size, and the scrub of the first client's name from old docs.

## The three pull requests
**PR A: tests and CI** (branch `phase-17-tests-ci`; nothing goes live; no migration, no deploy):
- End-to-end tests run against a built bundle (`vite build` then `vite preview` on port 5180, output in `dist-e2e/`) instead of the on-demand dev server, with two workers on a laptop and a trace kept on failure. `?admin` keeps working in that build through `VITE_DEMO_ADMIN=yes`, which only the e2e build sets (`src/data/backend.ts`, `demoAdmin`); a normal production build ignores `?admin` as before.
- CI gets a second job, `database`: local Supabase stack (CLI pinned to 2.122.0, only the services the tests need), `supabase test db` (pgTAP), `scripts/check-claim-race.mjs`, then `scripts/check-car-note-files.mjs` last.
- Every action in the workflow is pinned to a full commit SHA.
- `npm run test` also runs `scripts/create-admin.test.mjs` (Node's own test runner; Vitest does not pick it up).
- Docs brought up to date (this file, Phase 11's "Not fixed" list, the README phase table, `docs/plan.md` section 2, `CLAUDE.md`, the changelog); the stale Phase 9 mock-up is deleted.

**PR B: app-only hardening** (no database change): self-host the three font families and drop Google from the CSP in `vercel.json` (M11); arrow keys on the map (M19); Grey car contrast check; the rego search tap on an iPhone (Karlos to try); other small app items Karlos picks from the list below.

**PR C: small database clean-up** (one migration, applied to live only with Karlos's OK): drop the older 7-argument `update_task` (still on live, no admin case; Phases 13 and 14); other small items Karlos picks from the list below.

## Status of every leftover
Status words: **done already** (cited), **PR A**, **PR B**, **PR C**, **deferred** (with the reason), **Karlos** (his to do or decide), **open** (no decision yet).

### From Phase 11 (`phase-11.md`, "Not fixed")
- M11, fonts from Google: **PR B, built** (29 Nov 2026): the three families are in `public/fonts`, Google is out of the CSP, `e2e/csp.spec.ts` checks no request goes to a Google host and each weight loads from `/fonts/`; 25 of 28 before and after screenshots byte-identical, the rest differ by the typing caret only. Review fix: the Latin-extended subset is shipped too (not preloaded; downloads only when a page needs it), tested in `e2e/csp.spec.ts`; Chromium draws macrons from the Latin file's combining macron, so the extended files are a safety net there.
- M16, real thumbnails (photo links re-signing is done in Phase 11): **deferred**, paid plan.
- M19, arrow keys on the map: **PR B, built** (one tab stop, arrows by drawn position, Home and End, pans a far bay into view, a screen-reader hint on the group and on the first-focused bay; `bayNav.test.ts`, `BayMap.test.tsx`, `e2e/map-keys.spec.ts`). Grey car contrast: **PR B, checked**, white on `#737370` is 4.76:1 (passes 4.5:1), no change. Rego search tap on a real iPhone: **Karlos** to try.
- `task_log` has no index on `at`: **done already**, `supabase/migrations/20261201000000_audit_hardening.sql` line 603 (`task_log_at`).
- A production build falling back to demo mode: **done already**, `src/data/backend.ts` (`pickDataSource` throws when `PROD` and the Supabase settings are missing; test in `backend.test.ts`).
- CI actions pinned by tag: **PR A**.
- The stale Phase 9 mock-up (`docs/design/phase-9-directions.html`): **PR A** (deleted; the two notes that named it are fixed).
- The SQL harness (pgTAP and the Storage proof) in CI: **PR A**.
- `docs/plan.md` section 2 out of date: **PR A** (a dated note, not a rewrite).
- `set_staff_active` callable directly: **deferred** (not in the three PRs' scope; changes a core staff function on live).
- Rate-limit hashes keyed with the service-role key: **open** (rotating that key resets the limits; no decision yet).
- Forgot PIN using up a link when the password write fails: **open** (no decision yet).
- The first-sign-in upgrade race: **deferred** with the raw-PIN path (onboarding phase).
- Two people choosing the same PIN at the same instant (unique-PIN race): **deferred**.
- Orphan photo files never removed: **deferred**.
- The 731 kB bundle, and every event reloading every table: **deferred** (Karlos, 29 Nov).
- The migration-history repair and the Supabase GitHub integration: **deferred**, a separate supervised decision (each live step with Karlos's OK).
- `LEGACY_RAW_PINS` off and `SIGN_IN_PIN_MIN` raised to 8: **deferred**, onboarding phase.
- The rest of the Phase 11 low list (the robot-check action not checked, `no-store` on `manage-staff`, sign-in token lifetime, simultaneous yard layout saves, two log lines printing a login name, migrations that cannot be replayed, fold choices left after sign-out, device time against NZ time in alerts, CSV export gated by the yards permission, a stale "For" choice, the drawer closing on a drag, smooth scroll ignoring reduced motion, unused exports, both logos downloading): **open**; Karlos picks which go into PR B or PR C, the rest stay on this list.
- The dashboard checklist (JWT expiry, Secure email change, Confirm email, Email OTP expiry, rate limit, Turnstile on, exposed schemas, Vercel members): **Karlos**.

### Handed on by Phases 12 to 16
- Phase 12: review the "groomers edit yard layouts" rule with Karlos: **Karlos** (product decision, open).
- Phase 13: the older 7-argument `update_task` on live: **PR C**. The admin's accepted lockout risk stays accepted.
- Phase 14: the 7-argument `update_task` stub: **PR C** (same item). The 8-argument `update_task` wrapper stays (the admin pgTAP checks call it).
- Phase 15: replying by email, and one shared admin login or one each: **Karlos** (not Phase 17 work). Staff reloading open tabs: **Karlos**.
- Phase 16: the end-to-end tests that time out under load on the phone project (`calendar`, `history`, `groomers`): **PR A** (see "End-to-end stability" below). CI not running the pgTAP files or the storage proof script: **PR A**.
- Phase 16: the same write-time gap on the live `job-photos` bucket: **deferred**, paid plan. The open live check of job photos, locking the Map car sheet while photos upload, text notes on before photos, `scripts/create-admin.mjs --new` on live, the Turnstile and `TURNSTILE_HOSTNAMES` update for the new address, and adding work emails before onboarding: **Karlos**.

## End-to-end stability (PR A, 29 Nov 2026)
Measured on this laptop (8 cores) with the dev server: 130 tests (125 pass, 5 skip: four conditional skips in `calendar.spec.ts`, `map-zoom.spec.ts` (two tests, touch only) and `yard-editor.spec.ts`, plus `map-zoom.spec.ts`'s mouse-only test on the phone project).
- Default workers, quiet machine: 2.0 minutes, slowest test 7.5 s.
- Default workers, with the unit tests running alongside: 3.3 minutes, slowest 11.2 s (`flow.spec.ts`).
- `--workers=1`: 4.0 minutes, slowest 5.9 s.
No timeout reproduced in the dev-server runs (all 125 passed), so the cause is read from the numbers, not seen: the dev server compiles modules on first request, which is a likely reason the slowest sign-in-heavy tests nearly double under load. The fix removes that cause (serve a build); no timeout was raised and no retry added.

After the fix (a built bundle, two workers), three runs in a row with three unit-test runs going alongside each:
- First three runs, before the spec fixes: 123 passed with 2 Calendar failures, then 125, then 125 (4.4, 4.5 and 4.1 minutes; slowest tests 14.8, 8.8 and 8.8 s). The two failures were not load alone: the cancel spec counted the text of the rego, which the "Cancelled ..." message also contains (so it depended on which appeared first), and the booked-job spec never opened the folded Any groomer column on a phone. Both fixed in `e2e/calendar.spec.ts` with no loss of coverage (no split was needed).
- Three runs after the spec fixes: 125 passed, 5 skipped each time (4.1, 3.9 and 3.9 minutes; slowest tests 12.3, 8.0 and 13.4 s, always `flow.spec.ts` or `calendar.spec.ts`).
So the slowest test is not faster than before (11.2 s on the dev server under load), and the whole suite is slower in wall-clock time with two workers than with four on the dev server (3.3 minutes). What changed is that nothing now depends on the compiler, and the two order-dependent assertions are fixed. If a flake shows again, the trace of the failed test is kept (`trace: 'retain-on-failure'`).

## CI database job (PR A)
- Supabase CLI pinned to 2.122.0 (installed on this machine, and `npm view supabase@2.122.0` exists). It starts Storage `v1.84.19` and Postgres `17.11.0.006`, the versions the storage proof was written against.
- `supabase start -x studio,imgproxy,mailpit,logflare,vector,edge-runtime,postgres-meta,realtime` starts five containers (Postgres, Auth, REST, Storage, the gateway) in about 40 seconds from a stopped stack with the volumes removed.
- Proved locally from that stopped stack, in the job's order: `supabase test db` 1200 of 1200, `scripts/check-claim-race.mjs` exit 0, `scripts/check-car-note-files.mjs` 33 passed 0 failed (exit 0).
- `scripts/check-email-code.mjs` is left out: it needs `supabase functions serve` (the Edge runtime, which the job does not start) and a scratch env file with a Turnstile test secret and a made-up pepper.
- Unproven until it runs on GitHub: the workflow file itself (syntax, the `supabase/setup-cli` pin accepting the version, image pulls on the runner, timing under the 20 minute limit).
