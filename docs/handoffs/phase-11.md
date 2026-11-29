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
   - **Keep config sync off.** `supabase/config.toml` is for the local stack only and must never be pushed to live (`supabase config push`, or config sync in the GitHub integration): its Auth defaults would turn sign-ups on and the robot check off. It still declares the Edge Functions' `verify_jwt = false` for local use.
   - Migrations that go live from GitHub must be named after `20261201000000`, and new functions get no execute rights by default (the migration changed the defaults), so each needs its grants.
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
- **Karlos chose (22 Nov): a list on phones, with a List / Map toggle.** Built: under 640px the Map tab opens as bays grouped by section (`BayList.tsx`), each row at least 44px with the rego, colour, make and status, or "Empty". The toggle is remembered on the device (`gb-yard-view`). Laptops and tablets keep the drawn map with no toggle. `/yards?car=REGO` lands on the row. Proved by 5 component tests and `e2e/yard-list.spec.ts` (no sideways scroll at 375px).
- **What the audit found about the map (22 Nov):** `BayMap.tsx` forces the drawing to at least 1.69 times its natural width on phones so each bay is 44px to tap. The sample Main yard becomes about 880px wide in a 343px box, so about 40% shows. Fitted to the width, bays would be about 17 by 29px with 7px rego text: an overview only, too small to tap. The list option reuses `shownStatus`, `slotLabel`, `StatusTag` and `onPick` (about 35 lines) and also fixes findings H7 and M19 below.

## Audit findings (22 Nov 2026)

**How it was done.** Five workers that wrote none of the code, each read-only: database (all 20 migrations, final state), Edge Functions and sign-in, browser security, code quality and tests, accessibility with click paths and performance. The lead ran the live checks, all read-only: the Supabase security and performance advisors, grants, policies and function definitions on live, a signed-out probe of every table, function and the bucket, production response headers, the Cloudflare widget, the Vercel project, and `npm audit`. `claude-security:scan` only starts from its own menu (`/claude-security`), so it was not run; Karlos can run it if he wants a second pass. `check-live.mjs` was not run in the audit because it resets the board (see H3).

**Result: no critical findings. 8 high, 19 medium, the rest low.** Nothing lets a signed-out visitor read or change data today.

### Checked and sound
- **Live matches the repo.** All 49 functions, every table grant and every policy on live are identical to a fresh local database built from the 20 migrations (compared by hash). The migration-history repair is bookkeeping only.
- **Signed-out visitors get nothing:** every table returns no rows or "permission denied", the bucket lists nothing, the PIN functions and `reset_demo` refuse, and sign-ups are off.
- **Row-level security** is on for every table; every read needs an active staff login; there are no write policies, so every write goes through a function that checks the caller. A turned-off login's token can do nothing.
- **Every SECURITY DEFINER function** has an empty `search_path`; the PIN functions are service-role only; rank rules hold (manager over sales and groomers only, GM over everyone, the last GM can't be removed).
- **Client rules match the SQL rules** (queue, lock, claim, release, finish, permissions). No disagreement found.
- **Sign-in functions:** the robot check fails closed; no log line prints a PIN, derived password, token, email or the pepper; replies don't reveal whether an email or PIN exists; Forgot PIN tokens are random, hashed, single use and short-lived; `send-alerts` compares its secret in constant time and can only post to the four real push services.
- **The caller's address reaches the functions on live** (60 different address hashes in 80 recorded tries), so people are not sharing one lockout bucket. A worker raised this as a risk; it is ruled out.
- **Browser:** CSP, HSTS, no-frame, nosniff, Referrer-Policy and Permissions-Policy are all on production; no inline scripts; no `innerHTML` anywhere; URL parameters are never rendered as HTML; the reset token is cleared from the address bar; the service worker caches nothing and only opens three fixed pages; no secrets in the bundle or in git history; `npm audit` is 0 for production and dev.
- **Database log:** `log_statement` is `ddl` and parameter logging on errors is 0, so PINs do not reach the log. `auto_explain` would log parameters of a query slower than 10 seconds; API calls are cut at 8.
- **Realtime:** only `task_log` is published, and inserts are checked against the staff-only policy.
- **Cloudflare:** one widget, hostname `groomers-bay.vercel.app`, managed mode. **Vercel:** previews need a login, production is public as intended.
- **Supabase advisors:** no errors. Warnings: 23 functions callable by signed-in users (intended; each checks the caller), leaked-password protection off (not useful here: Auth passwords are derived values), 3 private tables with RLS and no policy (intended), 6 unused indexes (too little traffic to judge).

### High
- **H1. A 6-number PIN can be guessed through PIN-only sign-in.** One guess is checked against every active login. The limits allow 2,400 wrong tries a day shop-wide (100 an hour, 5 addresses needed). With 9 logins on 6 numbers that is about a 2% chance a day of signing in as somebody, about 50% in a month. With every PIN at 8 numbers it is about 0.02% a day. *Show it:* `pin_sign_in.sql:137-143`, `guard.ts:16`; five addresses each sending 5 wrong PINs every 15 minutes are never stopped. *Fix:* reset everyone to 8 numbers, then raise `SIGN_IN_PIN_MIN` to 8; add a daily PIN-only budget (for example 30 an hour and 150 a day).
- **H2. A login still on its old raw PIN can be guessed straight through Supabase Auth's own password sign-in,** which has no per-person lockout. Six logins on live today. Turning `LEGACY_RAW_PINS` off does not close it; only a sign-in or a reset of each login does. *Show it:* `POST /auth/v1/token?grant_type=password` with a login's email and a 6-number guess. *Fix:* reset the six logins now; add an Auth hook that refuses every password sign-in (the app never uses one), proved on the local stack first.
- **H3. "Reset demo data" wipes the real board.** A GM's button (`OfficeDashboard.tsx:325`) and `reset_demo` delete every job, car and job-history row and leave the photo files behind. `check-live.mjs` calls it six times, and also turns Jean off and on and hides Charlie. Fine while the board holds sample data; data loss once Miles uses it. *Fix:* a database switch (demo mode on or off) that `reset_demo` checks; hide the button when it is off; `check-live.mjs` refuses to reset unless told to, and signs its nine sessions out at the end.
- **H4. A save that worked can be reported as failed.** Every write is "call the function, then reload everything" (`supabaseStore.ts:101-160`); if the reload fails, the person sees an error and the old screen. Send a job again and it is created twice; Start again and the groomer is told they already have a job. *Show it:* block `rest/v1/tasks` in devtools after pressing Send. *Fix:* tell a failed reload apart from a failed save, and reload again when a write throws.
- **H5. Finishing a job with photos can lose the photos.** If the upload fails after the finish worked (`GroomerDashboard.tsx:66-86`), the job is done, the dialog closes on the next reload, and there is nowhere to add photos later. *Fix:* keep the dialog on a "Retry photos" step.
- **H6. When the robot check can't load, Sign in is greyed out with no reason given** (`Captcha.tsx:66` drops the error). Likely on workshop wifi. *Fix:* show a message and a Try again button.
- **H7. On a phone, tapping a bay shows nothing.** The car panel opens below the map and its key, off screen, and focus doesn't move (`YardMap.tsx:32, 85-96`). *Fix:* scroll to and focus the panel; solved for free by the phone list (map section above).
- **H8. Reset PIN on the Staff page is one tap with no "are you sure",** and resetting a second person replaces the first person's new PIN on screen before it has been passed on (`Staff.tsx:212-221, 53`). *Fix:* confirm like Turn off does, and lock the other Reset buttons while a PIN is showing.

### Medium
Security:
- **M1. After a PIN reset or change, a stolen device keeps working for up to an hour** (until its access token expires). Only turning the login off stops it at once. *Fix:* `private.is_staff()` and `private.caller()` also check the session still exists.
- **M2. A person can set their own Auth password to a number (`PUT /auth/v1/user`) and sign-in accepts it as their PIN,** skipping the unique-PIN and 8-number rules; set to someone else's PIN it locks both out of PIN-only sign-in. *Fix:* skip the raw-PIN compare for logins marked `pin_hmac`; H2's hook covers the rest. Changing their own Auth email the same way is unproven and depends on Auth settings (checklist below).
- **M3. A manager or GM can reset their own PIN, or set their own work email and use Forgot PIN, without knowing the old PIN** (an unlocked office tablet is enough). *Fix:* refuse self in `log_pin_reset` and `set_work_email`; Change PIN stays the only way.
- **M4. Any groomer can upload a 5 MB file into any job's folder, without limit** (Phase 8 item, confirmed). It can't be attached to a job, but it can fill the free 1 GB. *Fix:* the policy checks the job is the uploader's own, is done, and has fewer than 3 photos.
- **M5. Outsiders can lock people out.** 30 wrong tries an hour on a known work email locks its owner out for an hour; three Forgot PIN requests an hour on one email use up the shop's 50 emails a day in about 17 hours; each request cancels the person's live link; 100 wrong PIN-only tries an hour closes PIN-only for everyone (known). *Fix:* cap reset emails per person (3 a day), don't cancel a live link from a different address, take the lock before the 100 check.
- **M6. Five wrong PINs in 15 minutes from the yard's shared internet address lock every sign-in at the yard for 15 minutes.** *Fix:* a higher limit for an address that has had a successful sign-in recently.
- **M7. Table grants are wider than needed.** Signed-out and signed-in roles hold insert, update and delete (and truncate on `sections` and `task_photos`) on the tables. Row-level security blocks every write today; one careless future policy would open them. *Fix:* revoke them, and change the defaults for new tables and functions.
- **M8. `create-logins.mjs` run against live turns every turned-off sample login back on, resets roles and names, and gives everyone a 6-number raw PIN,** with no prompt. *Fix:* make it ask for the project ref, skip turned-off logins, and make 8-number PINs.
- **M9. A push subscription can outlive sign-out** when the sign-out happens offline, so a shared device keeps getting that person's alerts (`state.tsx:107-116`). *Fix:* always unsubscribe locally.
- **M10. Unexpected database and Auth error text is shown to the user as is** (constraint and function names). *Fix:* known messages pass, everything else becomes "Something went wrong. Try again."
- **M11. Fonts load from Google on every page view** (each device's address goes to Google; a third-party stylesheet). *Fix:* self-host the three families and drop Google from the CSP.

App behaviour:
- **M12. The car form goes stale:** if someone else moves the car while the form is open, Save writes the old bay back (`YardMap.tsx:85`). *Fix:* key the form on the car's bay, colour and make.
- **M13. Cancel job, Put back in queue and Give to another groomer happen at once** with no confirm; the give-to dropdown fires on change, easy to hit by accident on a phone.
- **M14. An unknown address or a crash shows React Router's developer error page** (`main.tsx` has no catch-all or error screen).
- **M15. A second tap while a save is in flight is dropped silently** and Done and Send show no "Sending" state (`state.tsx:88`).
- **M16. Photo links expire after an hour,** so an Office screen left open shows broken thumbnails; every thumbnail downloads the full 1600px photo.
- **M17. The finish note has no length limit on screen but the database stops at 500,** and the groomer gets a raw database message.
- **M18. "Show older jobs" can repeat a row** when a job finishes between pages (offset paging). Suspected, not reproduced.
- **M19. Accessibility:** placeholder text is 3.28:1 in light mode (needs 4.5); empty bay outlines are 1.36:1 (needs 3); white on a Grey car is 4.31:1; the map is about 40 tab stops with no arrow keys; result messages in Change PIN and Reset PIN are often not announced; the alert banner disappears after 10 seconds and its close button is 20px wide; a failed form drops focus; refusals appear at the top of the page, out of sight after scrolling; no skip link and every page is titled "Groomers Bay".
- **Rego search results probably can't be tapped on an iPhone** (`RegoSearch.tsx:30-32` closes the list on blur; the name menu already guards against this). Suspected: Karlos to try it on his iPhone, or test in WebKit.

Tests, performance and docs:
- The Supabase data path has almost no tests (6, none for the job writes), e2e runs on the demo store only, the SQL rules have no CI test, CI doesn't run lint, the sample-data test passes by accident for today's jobs, and one Staff test is flaky under load.
- The app is one 731 kB file (212 kB zipped); every realtime event and every save reloads every table, twice for your own save. Fine at today's size.
- `docs/plan.md` section 2 still describes one groomer and says a High job goes to the top; since Phase 8 Any-groomer jobs come first.

### Low
Robot-check hostname and action not checked; `manage-staff` sends a new PIN without `no-store`; `set_staff_active` callable directly (skips the ban step); rate-limit hashes keyed with the service-role key (rotating it resets the limits); sign-in token lasts as long as Auth's email OTP setting; a failed Forgot PIN password write uses up the link; a changed work email leaves an old reset link working for 30 minutes; two people choosing the same PIN at the same instant (known); the upgrade race (known, goes with the raw-PIN path); yard layout saves at the same instant could cross sections (suspected); `task_log` has no index on `at` and orphan photo files are never removed; two log lines print a login name; migrations can't be replayed (known); missing `worker-src`, `manifest-src` and COOP headers; CI actions pinned by tag not hash; a production build with missing settings falls back to demo mode instead of failing; fold choices left in `localStorage` after sign-out; times shown in device time but alerts in NZ time; failed car-history and CSV loads show the wrong message; CSV export gated by the yards permission; a failed push registration still says alerts are on; a stale "For" choice in Send a job; drawer closes on a drag that ends outside; smooth scroll ignores reduced motion; unused exports and 5 lint warnings; both logos download; `docs/plan.md` header and the Phase 9 mock-up file are stale.

### For Karlos to read off the dashboards (the tools can't)
- Supabase, Authentication: JWT expiry (M1), "Secure email change" and "Confirm email" (M2), Email OTP expiry (set to 300 seconds), the sign-in rate limit, and that the Turnstile check is on.
- Supabase, Data API: exposed schemas are `public` and `graphql_public` only.
- Vercel: team members and who can deploy; environment variable names.

### Proposed fix order (waiting on Karlos)
1. **Today, no code:** Tracy or RJ resets the six raw-PIN logins and Martin to 8 numbers, and adds work emails (closes most of H1 and H2).
2. **Sign-in and database hardening** (one migration, three function redeploys): H1 budget, H2 hook, M1 to M7, and the low items that fit.
3. **Demo switch and scripts:** H3, M8.
4. **App fixes:** H4 to H8, M9 to M18.
5. **Phone map** (Karlos picks the option), with M19's accessibility fixes.
6. **Tests and CI, performance, docs, then the migration-history repair and the GitHub integration.**

## Fixes made (22 Nov 2026)

Worked out from the git log and diff on `phase-11-security-audit` (`9a030b1..HEAD`). "Proved" means a test that fails without the fix: unit (Vitest), e2e (Playwright), or the local Supabase stack harness (280 of 280 checks, run by the lead against a fresh local database with every migration applied; 544 unit tests in 53 files). Where something is not proved by a test, it says so.

### High
| ID | Status | What was done and how it was proved |
|---|---|---|
| H1 | Partly | PIN-only sign-in now has two separate budgets of 30 wrong tries an hour or 150 a day (`private.pin_only_closed`): one for trusted addresses (at least two different active logins signed in from it in the last 30 days, such as the yard) and one for all others (`pin_tries.trusted`), and each closes only its own group, so an outsider can't keep the yard's PIN-only sign-in shut. The limits are counted without a lock before the bcrypt compares, then recounted and decided under the address and account locks, so a burst can't all pass and people at one address no longer queue behind each other. A trusted address gets 20 tries per 15 minutes, otherwise 5. Right after a release nothing is trusted yet, so someone signs in at the yard straight away. Local stack harness. **Not done in code:** raising the minimum PIN length at sign-in to 8 (`SIGN_IN_PIN_MIN`) waits until everyone has been reset to 8 numbers. |
| H2 | Partly | Hook `public.refuse_password_sign_in` is built and enabled in `supabase/config.toml` for the local stack only; local stack harness. It refuses a session from Auth's own password sign-in, so a guessed old-form PIN can't be used there. **But Auth still answers a wrong guess differently from a right one, so the hook does not stop guessing for a login still on its old raw PIN.** That closes per login, when the person signs in once or is reset, so the six old-form logins and Martin must be reset to 8 numbers before the release (release step 1). The hook must also be switched on in the live dashboard, after `public.refuse_password_sign_in` exists. |
| H3 | Fixed | `private.settings.demo_mode` (on for now); `reset_demo` refuses when off; the GM's button shows only while it is on (test in `OfficeDashboard.test.tsx`); `check-live.mjs` needs `CHECK_LIVE_RESETS_BOARD=yes` and signs its sessions out. Harness plus unit test. |
| H4 | Fixed | A reload failing after a write that worked no longer reports failure, and a throwing write reloads anyway (`state.tsx`, `supabaseStore.ts`). Unit tests (`state.test.tsx`, `supabaseStore.test.ts`). |
| H5 | Fixed | A finished job whose photos failed keeps a "Retry photos" step. Unit test (`GroomerDashboard.test.tsx`). |
| H6 | Fixed | The robot check shows a message and Try again when it can't load. Unit test (`Captcha.test.tsx`). |
| H7 (phone list) | Fixed | The phone list above: tapping a row opens the car panel, scrolled into view and focused. |
| H7 | Fixed on phones, differently | Tapping a bay scrolls to the car panel and focuses it. Unit test (`YardMap.test.tsx`). The phone list or fitted map is still waiting on Karlos (below). |
| H8 | Fixed | Reset PIN asks first and the other Reset buttons are off while a new PIN is showing. Unit test (`Staff.test.tsx`). |

### Medium
| ID | Status | Note |
|---|---|---|
| M1 | Fixed | `private.session_live()` checked by `is_staff`, `caller` and `my_role`. Harness. |
| M2 | Fixed | Marked logins (`pin_hmac`) never match on the raw form; the hook covers the rest. Harness. Changing one's own Auth email through Auth is still unproven (dashboard checklist). |
| M3 | Fixed | `log_pin_reset` refuses self (and the app does too, `Staff.test.tsx`); a branch manager can't set their own work email ("Ask RJ to change your own work email.", also in the Staff page, Profile note and demo mode; unit tests in `permissions.test.ts`, `Staff.test.tsx`, `demoStore.test.ts`, `Profile.test.tsx`); a general manager can, and a changed own work email delays Forgot PIN 24 hours (`self_set_at`). Harness. |
| M4 | Fixed | The photo upload policy needs the groomer's own finished job, under 3 files, exact name. Harness. Two uploads at the same instant can still make 4 (noted in the migration; the job lists at most 3). |
| M5 | Fixed | 3 reset emails a day per work email (not counted from a trusted address), a live reset link can't be cancelled or replaced by a request from another address, lock taken before the check. Harness. |
| M6 | Fixed | 20 tries per 15 minutes for a trusted address (`private.pin_ok`, 30 days); the unknown-address bucket stays at 3. Harness. |
| M7 | Fixed | Write and similar rights revoked from `anon` and `authenticated` on every table; defaults changed for new tables and functions. Harness. |
| M8 | Fixed | `create-logins.mjs` needs `--project <ref>`, skips turned-off logins, makes 8-number PINs. Script header and the `--project` check in the script; no automated test. |
| M9 | Fixed | Sign-out always unsubscribes locally. Unit test (`notify.test.ts`). |
| M10 | Fixed | Only SQLSTATE `P0001`, `22023` and `42501` with a written message are shown; anything else is "Something went wrong. Try again." Unit tests (`words.test.ts`, `supabaseStore.test.ts`). |
| M11 | Fixed 29 Nov 2026 (Phase 17, PR B) | Fonts are served from `public/fonts` and Google is out of the CSP. Was: fonts loaded from Google. |
| M12 | Fixed | The car form is keyed on the car's bay, colour and make. Unit test (`YardMap.test.tsx`). |
| M13 | Fixed | Cancel job, Put back in queue and Give to another groomer ask first. Unit tests (`OfficeDashboard.test.tsx`). |
| M14 | Fixed | `ErrorScreen.tsx` error boundary and a catch-all route. Unit test (`Frame.test.tsx` renders a crashing page inside `ErrorScreen` as the router's error boundary). |
| M15 | Fixed | A second tap says "Still saving the last change"; submit buttons show "Saving…". Unit tests (`state.test.tsx`). |
| M16 | Partly | Photo links are signed again when a tab comes back to the front after 50 minutes (`PhotoThumbs.test.tsx`). **Not fixed:** thumbnails still download the full 1600px photo. |
| M17 | Fixed | The finish note is capped at 500 characters on screen and in the demo store (`cleanFinishNote`). Unit test (`queue.test.ts`). |
| M18 | Fixed (suspected bug) | "Show older jobs" drops rows it already has. Unit test (`History.test.tsx`); the original repeat was never reproduced. |
| M19 | Partly | Fixed: placeholder contrast, empty bay outline colour, Grey car colour (white text now 4.76:1), alert banner (pauses on hover or focus, 44px close button), result messages announced and focus to a failed form, skip link, a title per page. **Done 29 Nov 2026 (Phase 17, PR B):** the map is one tab stop with arrow keys, Home and End; white on the Grey car is 4.76:1, which passes 4.5:1. **Not checked:** the rego search tap on a real iPhone (the code now closes on an outside tap; Karlos to try it). |

### Review rounds (22 Nov 2026)
Three reviewers who wrote none of the code read the fixes, then round-2 fixes went in (`44fb13e`, `92dc84d`, merged in `b718f50`).
- **Code review:** one high and four medium, all fixed. They covered new PINs lost on a failed reload, a saved-but-not-refreshed change counted as done, the retry dialog staying open while saving, focus after confirm boxes, and network failures named in plain words.
- **Database review:** nothing critical or high; safe to apply. Small round-2 changes: `reset_demo` treats a missing settings row as off, photos allow under 3 listed and under 6 files per job folder, `session_live` checks `not_after`, `lock_timeout` is 5 seconds, no sequence grants for `anon`, and the clean-up skips locked rows.
- **Security review:** two high and three medium, fixed in code except H2, which needs the resets before release. Fixed: the PIN-only budget is split per trust group; sign-ins no longer queue behind each other at one address; a branch manager can't set their own work email; a live reset link can't be cancelled from another address; `scripts/recover-gm.mjs` replaces the hand-made PIN_PEPPER recovery (proved on the local stack, 15 of 15 checks).
- **`supabase/config.toml`** says it is for the local stack only; `supabase/.branches/` is ignored and untracked.

### Notable low items
- **Fixed:** robot-check hostname (`TURNSTILE_HOSTNAMES`, required on live, `guard.test.ts`; the action is still not checked); missing `worker-src`, `manifest-src` and COOP headers (`vercel.json`, `e2e/csp.spec.ts`); a changed work email voids old reset links; a failed CSV or car history load shows the right message; a failed push registration no longer says alerts are on; some unused exports and lint warnings (2 warnings remain, both in `state.tsx`).
- **Not fixed** (read in the code on 22 Nov: no sign of a fix for these): every low item not named above, in particular `set_staff_active` callable directly, rate-limit hashes keyed with the service-role key, the Forgot PIN password write using up a link on failure, the first-sign-in upgrade race, two people choosing the same PIN at the same instant, `task_log` without an index on `at`, orphan photo files, a production build falling back to demo mode, CI actions pinned by tag, and the stale Phase 9 mock-up file. Performance items (one 731 kB file, every event reloading every table) are not touched.
- **Phone map:** still waiting on Karlos (see session-notes).

### Not fixed in code, and why
- H1's last step: waits for every person to be on an 8-number PIN.
- H2's raw logins: wait for the six resets; the hook only refuses the session, so each login closes when its person signs in once or is reset.
- M11 fonts, M16 full-size thumbnails, performance items, and low items not listed above: left for after the phone map, or judged not worth the risk this close to release.

## Release steps for Phase 11

Each live step waits for Karlos's OK, in this order:
1. **Before the release (required, not optional):** Tracy or RJ resets the six old-form logins and Martin to 8 numbers on the Staff page and adds a work email for every active login. The Auth hook only refuses the session; Auth still tells a wrong guess from a right one for a login on its old raw PIN, so this is what closes H2.
2. **Compare live's migration history with the repo** (`supabase migration list` or the MCP) and check `select version()` says Postgres 17 (the migration revokes the Postgres 17 `maintain` right). Do not apply anything until they are understood (see "Found during Phase 8").
3. **Apply the migration** `20261201000000_audit_hardening.sql`. It gives up after 5 seconds waiting on a lock: if so, apply it again.
4. **Confirm `public.refuse_password_sign_in` exists, then switch the hook on** in the Supabase dashboard: Authentication, Hooks, Custom Access Token. Switching it on before the function exists stops every sign-in. Then check one real sign-in still works (it uses one-time links, so it should).
5. **Set the function secret `TURNSTILE_HOSTNAMES`** (required) to `groomers-bay.vercel.app`, then deploy `pin-sign-in`, `forgot-pin` and `manage-staff` (all three import `_shared/guard.ts`; `forgot-pin` also needs `email.ts` and `alertRules.ts`).
6. **Production deploy** of `main` through the Vercel API (see `CLAUDE.md`).
7. **Two different people sign in at the yard straight away.** Nothing is trusted right after a release; the yard's address gets its own budget once two different active logins have signed in from it.
8. **Run `CHECK_LIVE_RESETS_BOARD=yes node --env-file=.env.local scripts/check-live.mjs`** while the board is still sample data (demo mode on).
9. **Karlos's dashboard checklist** (the "For Karlos to read off the dashboards" list above).

Later, each with its own OK:
- **Demo mode off** (`update private.settings set demo_mode = false;`) before Miles uses the board for real.
- **The migration-history repair**, then **the GitHub integration** with config sync off (tasks 3.1 and 3.2 above). `supabase/config.toml` is never pushed to live.

## Update, 29 Nov 2026 (Phase 17 check against the code)
The "Not fixed" lists above are left as written on 22 Nov. Checked against the code on 29 Nov, these are in fact done:
- **`task_log` has no index on `at`:** done. `supabase/migrations/20261201000000_audit_hardening.sql` creates `task_log_at` on `task_log (at desc)`.
- **A production build falling back to demo mode:** done. `pickDataSource` in `src/data/backend.ts` throws "Ottobay is missing its Supabase settings, so it will not start." when `PROD` is set and the settings are missing (tested in `src/data/backend.test.ts`).
- **The phone map:** done in Phase 12 (the map fits the screen and zooms).
- **The SQL rules have no CI test, CI actions pinned by tag, the stale Phase 9 mock-up, the stale `docs/plan.md` section 2:** done in Phase 17, PR A (`phase-17-tests-ci`).

Still open and where they go: `docs/handoffs/phase-17.md`.

## Update, 29 Nov 2026 (Phase 17, PR C)
Every item in the "Not fixed" lists and the low list above now has a final status in `docs/handoffs/phase-17.md` ("Status of every leftover (final)"): done (with the file or PR), fixed in PR C (smooth scroll and reduced motion), deferred with its reason and where it will be picked up, or Karlos's. Checked against the code on 29 Nov and found already done: the drawer closing on a drag, `no-store` on `manage-staff`, and the CSV export gate.
