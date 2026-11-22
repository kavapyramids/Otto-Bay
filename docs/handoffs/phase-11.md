# Handoff: Phase 11 (security review, audit and clean-up)

**Status: draft.** Written 21 Nov 2026, before Phases 8 to 10 were built. At the start of Phase 11, refresh this file with Karlos's latest notes and with what Phases 8 to 10 added.

Read these first:
- `CLAUDE.md`;
- every handoff's "done" note, especially Phase 7's "Not done / later" list.

## Goal
Before Miles relies on Groomers Bay every day:
- **audit the whole app** for security, data and code-quality risks;
- **fix them**;
- **make database changes go live from GitHub** instead of by hand.

## How we work
- Branch `phase-11-security-audit`, with one PR. The loop rules in `docs/handoffs/loop-phases-8-11.md` apply.
- **Every live change waits for Karlos's OK:** the migration-history repair, connecting GitHub, dashboard settings, secrets and deploys.
- **Never install** a tool, skill or package without asking first.

## Phase 11 tasks

### 1. Audit (findings first, no fixes yet)
- **Tools to run over the whole repo:**
  - `ponytail-audit`;
  - `security-review`;
  - `claude-security:scan`;
  - `code-review`;
  - the `security-reviewer`, `database-reviewer` and `silent-failure-hunter` agents.
- **Live checks:**
  - the Supabase **security and performance advisors** on the live project;
  - `check-live.mjs`.
- **Cover at least:**
  - **row-level security** and every SECURITY DEFINER function (role checks, `search_path`, rank rules);
  - **the Edge Functions** (`manage-staff`, `send-alerts`, Phase 10's `forgot-pin` and email sending): who can call them, rate limits, secrets, and what they log;
  - **sign-in:** Turnstile, the wrong-PIN wait, the rate limit, and sessions after a PIN change, reset or turn-off;
  - **Realtime:** a signed-out listener gets nothing;
  - **Storage:** job photos are private;
  - **the browser:** CSP and security headers on production, the service worker, and XSS in notes and car details;
  - **personal data:** first names, work emails and regos, and what reaches logs, pushes and emails;
  - **dependencies:** `npm audit`;
  - the open items in Phase 7's "Not done / later" list.
- **Write the findings** into this file, ranked critical, high, medium and low, each with how to reproduce it.

### 2. Fix
- **Must fix:** every critical and high finding.
- **Fix where practical:** medium findings, or explain why not in the PR.
- **Each fix:**
  - gets a test (unit, e2e or `check-live.mjs`) that fails without it;
  - goes in as a new migration where the database changes.
- **Optional:** add the in-memory Postgres SQL test from Phase 7's notes to CI (`@electric-sql/pglite` as a dev dependency). Ask Karlos first.

### 3. Database changes from GitHub (decided by Karlos, 21 Nov 2026)
Ask Karlos before each step:
1. **Line up the migration history.**
   - Each live migration's version differs from its repo filename: for example the live `20261120102935_schema` vs the file `20261121000000_schema.sql`. All of them differ, and later phases may add more.
   - Use `supabase migration repair` to mark each file's version as applied and remove the old versions, so the live history matches `supabase/migrations/` exactly.
   - The Supabase CLI on this PC is signed in to another account, so Karlos may need to sign it in to the KP Enterprise one. Stop at the sign-in.
   - Check that nothing would run twice (`supabase migration list`).
2. **Connect the Supabase GitHub integration** (project settings, Integrations) to `kavapyramids/Groomers-Bay`, with **Deploy to production** from `main`.
   - Leave **branching** off: it needs Supabase Pro.
   - Check `supabase/config.toml` declares the Edge Functions correctly (`send-alerts` has `verify_jwt = false`).
3. **Update CLAUDE.md:** a merge into `main` now applies migrations and Edge Functions automatically, so the "apply with Karlos's OK" step moves to **before merging**.
4. **Don't connect Supabase to Vercel.** It would copy the service-role key and database password into Vercel, and the app only needs the `VITE_` settings that are already there.

### 4. "NVIDIA security skills"
- **What's been found:** the closest match is NVIDIA's **SkillSpector** (github.com/NVIDIA/skillspector). It scans AI agent skills for prompt injection and data leaks, not web apps.
- **What to do:** tell Karlos what it would and wouldn't cover here, and **ask before installing it**. If he has a different link, use that.

### 5. Docs
- **This file:** the findings, what was fixed, and what's left.
- **README and CLAUDE.md:** the new deploy flow, and any changed rules.
- **CHANGELOG.**

## Done when
- [ ] The audit findings are written up, and every critical and high finding is fixed and tested.
- [ ] The Supabase advisors show no errors, and `check-live.mjs` passes.
- [ ] The migration history matches the repo, and the GitHub integration deploys `main` to production. Karlos approved each step.
- [ ] All checks pass and CI is green.
- [ ] One PR, `PR #<n> - Phase 11: Security audit and fixes, database deploys from GitHub`, or whatever accurately describes it.
- [ ] A "Phase 11 done" note at the bottom of this file.

## Later (not Phase 11)
- More branches and app store versions (parked).
- Supabase Pro (branching, backups) and Vercel Pro once Miles uses it daily.

## Found during Phase 8 (21 Nov 2026)
- The storage policy "the groomer uploads job photos" lets any groomer upload a file into any job's folder in the `job-photos` bucket. It can't be attached to a job without `add_task_photo` (which now checks the job is theirs), so it would sit unused. Tighten the policy to the groomer's own jobs.
- Before applying any migration, compare live's migration history (supabase_migrations.schema_migrations) with supabase/migrations/. On 21 Nov 2026, PR #10's migration (20261126000000) had been merged but never applied, and Phase 8's migration broke staff changes on live until the missing helper (private.outranks) and log_pin_reset were applied by hand. Live now has two entries for that work under different version numbers; line them up in this phase.

## Found during Phase 10 (22 Nov 2026)
- ~~**First item for the audit: direct password sign-in through Supabase Auth.**~~ **Addressed before release (22 Nov 2026, `PIN_PEPPER`; see the end of `phase-10.md`):** each Auth password is now an HMAC of the PIN made with a function secret, so a PIN sent straight to Auth's password sign-in never matches. Still for the audit:
  - **Logins still on a raw PIN.** Until a login signs in or is reset after the release, its Auth password is the raw PIN, and Auth's own password sign-in takes it (guarded only by Auth's robot check and sign-in rate limit). `check-live.mjs` counts them; turn `LEGACY_RAW_PINS` off at 0 (the 6-number allowance is a separate switch, with its own count). Until then keep Auth's robot check on and reset everyone straight after release.
  - **The legacy path itself**, until it's removed: it accepts a raw PIN that matches a login's Auth password.
  - **A signed-in person can still set their own Auth password** (`PUT /auth/v1/user`). Under the new scheme that only locks them out (pin-sign-in never sends a raw value), except during the changeover: if they set it to a 6-to-8-number string, the legacy path accepts it as their PIN, skipping the unique-PIN check and Change PIN's limits, and then upgrades it. Whatever they set also works for them on Auth's own sign-in (their own account only). Check how far "Secure password change" closes this, or refuse it with an Auth hook.
- The robot check's reply hostname is not checked in `_shared/guard.ts`.
- A person with no work email cannot sign in while PIN-only is closed (100 wrong PIN-only tries in an hour). A burst of simultaneous wrong tries can overshoot the 100 by the size of the burst.
- Two people choosing the same new PIN at the same instant both succeed; PIN-only sign-in then refuses both until one is reset.
- If the database is ever set to log statements (`log_statement` of `all` or `mod`, or slow-statement logging), function arguments, PINs included, would be written to the Postgres log. Check live's settings and keep them off.
- `scripts/create-logins.mjs` still makes 6-number PINs, set as raw-PIN Auth passwords: they sign in only while `LEGACY_RAW_PINS` is on.
- **Accepted (review L-1): the first-sign-in upgrade can overwrite a PIN reset.** `pin-sign-in` checks the raw PIN, then sets the derived password with the admin API. If a manager reset, Change PIN or Forgot PIN reset lands in the same few milliseconds between the two, the upgrade writes the old PIN's derived value over the new one, so the new PIN doesn't work and the old one does. Fix if it matters: make the upgrade a compare-and-swap, for example a service-role-only SQL function that sets the password only when `auth.users.encrypted_password` still equals the hash that matched (or re-checks the raw PIN just before the update), and skips the upgrade otherwise. It closes with the legacy path.
- **Live database settings, read on 22 Nov 2026:** statement logging is off (`log_statement` is `ddl`, no slow-statement logging, `pgaudit.log` is `none`), so PINs do not reach the Postgres log. Two limits to keep in mind: `auto_explain` logs any query slower than 10 seconds with its parameters, and calls through the API are cut off at 8 seconds. PIN-only sign-in does one or two bcrypt compares per active login, so it would near that cut-off at about 40 logins during the changeover (9 today).

## Added by Karlos (22 Nov 2026): the map on a phone
- **What Karlos said after trying Phase 10 on an iPhone:** the yard map is hard to use on a phone because it has to be scrolled and swiped sideways. He asked whether it can fit the device's width.
- **Where it goes:** a small feature slice in this phase, after the audit fixes, on the same branch unless Karlos wants it as its own phase.
- **Options to show Karlos before building** (a design choice he makes):
  1. **Fit to width by default.** The whole yard scales to the screen, with a "Fit" and "Zoom in" control and pinch to zoom. Bays get small, so tapping a section zooms to it.
  2. **Sections as a list on phones.** Each section ("Left fence", "Front row") is a card with its bays in a wrapped grid at full tap size, and the drawn map stays for tablets and laptops.
  3. **Both:** a small fitted overview at the top to tap, then the chosen section at full size below.
- Keep bays at least 44px to tap when zoomed in, keep `/yards?car=REGO` jumping to the right bay, and check the yard editor still works.
