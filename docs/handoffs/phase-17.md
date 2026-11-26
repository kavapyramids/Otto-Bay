# Handoff: Phase 17 (clean-up and hardening)

**Status: draft.** Written 26 Nov 2026. Refresh at the start of the phase. Loop rules: `loop-phases-12-19.md`.

## Goal
Close what Phase 11 left open, so the base is clean before native apps.

**Done when:** every item below is fixed or consciously dropped with a reason, and CI runs the database tests.

## From Phase 11 (`phase-11.md`, "Not fixed")
- M11: self-host the three font families and drop Google from the CSP.
- M16: real thumbnails (if Phase 16 hasn't done it).
- M19: arrow keys on the map (Phase 12's zoom may change this).
- The low items: `set_staff_active` callable directly, rate-limit hashes keyed with the service-role key, Forgot PIN using up a link on failure, the first-sign-in upgrade race, two people choosing the same PIN at once, no index on `task_log.at`, orphan photo files, a production build falling back to demo mode, CI actions pinned by tag, the stale Phase 9 mock-up, the 731 kB bundle and every event reloading every table.
- The SQL harness (local stack) in CI; the migration-history repair and the Supabase GitHub integration (each live step with Karlos's OK); `docs/plan.md` brought up to date.
- `LEGACY_RAW_PINS` off and `SIGN_IN_PIN_MIN` raised to 8 once every login is reset (CLAUDE.md).
- Review the "groomers edit yard layouts" rule from Phase 12 with Karlos.
