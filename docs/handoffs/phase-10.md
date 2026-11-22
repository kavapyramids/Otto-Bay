# Handoff: Phase 10 (profile and account)

**Status: built, not yet merged (see "Phase 10 done" at the bottom).** Written 21 Nov 2026, refreshed 22 Nov 2026 at the start of Phase 10, after Phase 9 went live.

## What Phase 9 changed for this phase
- The header already has a **name menu** (`AccountMenu` in `src/components/Header.tsx`): the person's initial and name, a groomer's shift status, Change PIN and Sign out (Switch person in demo mode). The profile icon builds on it. (Superseded: Karlos chose to keep the name button as a small menu, so there is no separate icon. See "Decided by Karlos (22 Nov 2026)".)
- The alerts prompt (`AlertsSetup`) sits in a row under the header. It moves into Profile.
- Phones have a bottom tab bar. Profile is not a tab: it opens from the name menu.
- Dark mode follows the device through `prefers-color-scheme` in `src/index.css`, and the header logo swaps with a `<picture>` media query. Appearance has to drive both. (Superseded: dark mode now follows a `data-theme` attribute set from the saved choice, or the device when the choice is Match my device.)

## Decided by Karlos (22 Nov 2026)
- **Email service:** Resend, free plan. **Domain:** `groomersbay.com`, bought through Vercel. Karlos sets both up.
- **Task 7 is in:** PIN-only sign-in with **8 numbers**, unique PINs, demo mode keeps the pick-a-person screen.
- **Name button:** a small menu (a groomer's status, Profile, Sign out), not a straight link to Profile.

- **No domain for now** (later on 22 Nov): Forgot PIN and the car-ready emails are built but stay off until Karlos buys the domain and sets the Resend secrets. "Karlos has set up the email service" is no longer a condition for finishing the phase.
- **Sign in with work email and PIN** is a second way in, next to PIN only. Same server step, same limits, and the reply never reveals whether an email is known.

## Options checked on 22 Nov 2026
- **Email service:** Resend free plan (3,000 emails a month, 100 a day, US$0) covers this app. Postmark's free plan is 100 a month (US$15 a month above that). Cloudflare Email Service needs the paid Workers plan.
- **Domain:** `groomersbay.com` is free to register (US$12.03 a year through Vercel), `groomersbay.app` US$9.99 then US$15 a year, `groomersbay.co.nz` is free to register (price to check at an NZ registrar). `groomersbay.nz` is taken.

Read these first:
- `CLAUDE.md`;
- the "Phase 9 done" note;
- `docs/brand/brand-guide.md`;
- `supabase/functions/manage-staff/index.ts`;
- `src/pages/ChangePin.tsx`;
- `src/components/Alerts.tsx`.

## Goal
Each person has a **Profile** page:
- they see who they are;
- they manage their PIN;
- they choose their alerts, including an email when a car they asked to have groomed is ready.

## Decided by Karlos (21 Nov 2026)
- **The profile icon:** (superseded 22 Nov 2026: the name button is a small menu with Profile in it, not an icon.) A profile icon next to the header search opens the Profile page.
  - It replaces "Signed in as …", "Change PIN", "Sign out" and the alerts button in the header.
  - Those all move into Profile.
- **What it shows:** name, role and **work email**. It's read-only: only Tracy and RJ change names and emails, on the Staff page.
- **PIN:**
  - **Change PIN** (today's `/pin`) moves into Profile.
  - **Forgot PIN** sends a reset link to the person's work email.
  - Tracy and RJ can still reset a PIN on the Staff page.
  - A PIN is **never shown**, stored or logged.
- **Emails:** **work emails only**, added and changed by Tracy and RJ on the Staff page.
- **Alerts on the Profile page:**
  - **Phone alerts** on or off (today's "Turn on alerts" / "Turn off alerts on this device", moved here).
  - **Email alerts: "car is ready" only**, on or off.
- **Who gets the ready email:** only **the person who asked for that car's groom job**. A car made Ready with the Cleaned button has no job behind it, so it sends no email.

## How we work
- Branch `phase-10-profile`, with one PR. The loop rules in `docs/handoffs/loop-phases-8-11.md` apply.
- Ask before the email service, the domain, secrets, migrations and deploys.

## Before building: two things that need Karlos (stop and ask)
1. **An email service and a sending domain.**
   - Supabase's built-in email only reaches the Supabase organisation's own members and is heavily rate-limited, so it can't send these emails.
   - Email services (for example Resend or Postmark) need a **domain you own** to send to other people's inboxes. `groomers-bay.vercel.app` can't be used.
   - So this needs a new account under KP Enterprise, and probably a domain (for example a `.co.nz`, with a yearly cost).
   - Give Karlos 2 or 3 options with current prices, checked at the time, and recommend one. **Don't sign up or buy anything**: Karlos does that.
2. **Real work emails** for each staff member, which Tracy or RJ enter on the Staff page once it's built. Note them as new personal data in the README's "Data and privacy".

## Phase 10 tasks

### 1. Work emails on the Staff page
- **Data:** `staff.work_email` (unique, lower-case, a basic format check in the database function). (Superseded: built as a separate `staff_emails` table, one row a person, so the email stays out of the `staff` table every signed-in person can read.)
  - Readable only by the person themselves and by Tracy and RJ.
  - Never sent through Realtime or shown on the sign-in screen.
- **Who changes it:** Tracy and RJ add and change it on the Staff page, through `manage-staff` or a new database function with the same rank rules as Phase 7.
- **Logins don't change.** Supabase Auth logins stay keyed on the placeholder `<id>@groomersbay.test` addresses (`loginEmail()` in `src/data/backend.ts`), so sign-in never needs or exposes a real email.

### 2. Profile page (`/profile`)
- **The icon:** (superseded: the name menu in the header, with Profile and Sign out in it.) A profile icon next to the search, showing the person's initial, with a clear label for screen readers.
- **What the page shows:**
  - name, role and work email (or "No work email yet. Ask Tracy or RJ.");
  - Change PIN;
  - the alert switches;
  - **Appearance** (added by Karlos, 21 Nov 2026): Light, Dark or Match my device. Saved on the device, and applied before the page paints so there's no flash. The app follows the device today (`prefers-color-scheme` in `src/index.css`), so this adds a choice on top of that (built with a `data-theme` attribute and `public/theme-init.js`; dark mode no longer depends on `prefers-color-scheme` alone);
  - Sign out.
- **Old links:** `/pin` redirects to the Profile page's Change PIN.
- **Design:** follow the Phase 9 layout and the brand guide, at 375px and on a laptop, in light and dark mode.

### 3. Forgot PIN
- **Where:** on the sign-in screen: "Forgot your PIN?". (Superseded: there are no names on that screen any more, so it starts from a work email.)
- **How it works:** a new Edge Function, `forgot-pin`.
  1. It takes a work email and a Turnstile token. (Planned as a staff id.) If that person has a work email, it emails a **single-use link that lasts 30 minutes**.
  2. The link opens a page where the person picks a new PIN twice.
  3. The function sets it with the admin API and ends their other sessions.
- **The reply is always the same** ("If you have a work email set up, we've sent you a link"), so nobody can find out who has an email.
- **Limits:**
  - at most 3 requests a person an hour;
  - store only a hash of the link's token;
  - log the request, never the token or the PIN.
- **No work email:** the screen says to ask Tracy or RJ.

### 4. "Car is ready" emails
- **Data:** `email_ready_alerts` (boolean, default off; built as a column on `staff_emails`, not `staff`), switched on and off on the Profile page through a function that only changes the caller's own row.
- **When it sends:** when `finish_task` turns a car Ready (an unflagged Groom job on a car that isn't ready or sold), the person who asked for that job gets an email, if they have a work email and the switch is on.
- **How it sends:** extend `send-alerts`, which already runs for finished jobs. Put the rule in `_shared/alertRules.ts`, with tests.
- **The email:**
  - subject: "GBA202 is ready";
  - body: the car, its yard and bay, and a link to it on the map;
  - plain and short, in the brand voice;
  - no other staff names and no customer data.

### 5. Phone alerts switch
Move today's alert controls into Profile. They work the same as Phase 7, per device.

### 6. Checks and docs
- **Tests:**
  - unit tests for the email rule;
  - an e2e test for the Profile page and the alerts switch (the email itself is mocked in tests).
- **`check-live.mjs` covers:**
  - Forgot PIN refusing without Turnstile;
  - the rate limit;
  - only the person themselves reading their own email.
- **Docs:**
  - README "Data and privacy" (work emails);
  - CLAUDE.md's secrets list (the email service key name, never its value);
  - CHANGELOG.

### 7. PIN-only sign-in screen (idea from Karlos, 21 Nov 2026: confirm before building)
- **What Karlos asked for:** a simpler first screen. No "Who's using Groomers Bay?" list of names: just "Please enter your staff PIN", and the right PIN takes the person straight to their own dashboard.
- **To settle with Karlos at the start of the phase (stop and ask):**
  - a PIN on its own has to be unique to one person, so new and reset PINs must be checked against everyone else's;
  - with no name picked first, a guess is tried against every login at once, so 6 numbers is weaker than it is today. Options: keep 6 numbers with a much tighter lockout, or go to 8;
  - sign-in then needs a small server step (an Edge Function) that finds the login for a PIN, behind the robot check and the rate limit;
  - demo mode has no PINs, so it keeps the pick-a-person screen.
- **Easy test PINs** (123456, 234567 and so on): Karlos asked for these so he can look at every role. Never on the live site, which is public. Use demo mode, or a separate test project.
- The Phase 11 audit reviews this screen.

## Done when
- [ ] Profile shows name, role and work email, with Change PIN, the alert switches and Sign out.
- [ ] Tracy and RJ manage work emails. Nobody else can read or change someone's email.
- [ ] Forgot PIN emails a single-use link, rate-limited and behind Turnstile, and never reveals who has an email.
- [ ] A finished Groom job that turns a car Ready emails the person who asked, if their switch is on.
- [ ] All checks pass, CI is green, and Karlos has set up the email service.
- [ ] One PR, `PR #<n> - Phase 10: Profile, Forgot PIN and car-ready emails`, or whatever accurately describes it.
- [ ] A "Phase 10 done" note at the bottom of this file.

## Not in Phase 10
- Email for any alert other than "car is ready".
- People editing their own name or email.
- The security audit (Phase 11), which also reviews this phase's email and reset code.


## Phase 10 done

Built on branch `phase-10-profile`, 22 Nov 2026. Nothing is applied or deployed yet: three migrations, four Edge Function deploys and a production deploy are all still to do (release-day steps below).

### What was built
- **Profile page** (`/profile`): name, role, work email, Change PIN, phone alerts, the "car is ready" email switch, Appearance (Light, Dark or Match my device) and Sign out. `/pin` redirects to it. The header name menu holds a groomer's status, Profile and Sign out.
- **Appearance:** saved on the device, applied before first paint by `public/theme-init.js` through a `data-theme` attribute (`src/lib/appearance.ts` does the same in the app).
- **Work emails:** a separate `staff_emails` table, readable only by the person and by managers. Tracy and RJ set them on the Staff page. Migration `20261128000000_work_emails.sql`.
- **PIN-only sign-in:** no list of names. The staff PIN (8 numbers, unique), or work email and PIN, through the new `pin-sign-in` function, which checks the robot check itself, limits tries and signs the person in. 6-number PINs still sign in until reset (`SIGN_IN_PIN_MIN` in `_shared/guard.ts`). Change PIN goes through `manage-staff`. The public `sign_in_list` function is dropped. Demo mode keeps pick-a-person. Migration `20261129000000_pin_sign_in.sql`.
- **Forgot PIN:** `forgot-pin` function and `/reset-pin` page; a single-use 30-minute link, stored only as a hash. Migration `20261130000000_forgot_pin.sql`. Built but off until the domain and Resend secrets exist.
- **"Car is ready" emails** from `send-alerts` through Resend, to the person who asked for the job, when their switch is on. Also off until the Resend secrets exist.
- **Shared code:** `_shared/guard.ts` (PIN rules, robot check, address hashing) and `_shared/email.ts`.

### Decided by Karlos (22 Nov 2026)
Resend (free plan) and `groomersbay.com`, with no domain bought soon; PIN-only sign-in with 8 numbers; work email and PIN as a second way in; the name button stays a small menu.

### Checks
- 445 unit tests, typecheck, lint (0 errors) and build pass. E2E: 73 passed, 1 phone-only skip, on desktop and a 375px phone. A new e2e test serves the built app with the live site's security header, to prove the appearance script runs there.
- The three migrations were loaded into an in-memory Postgres (PGlite, outside the repo) with a stand-in for Supabase Auth: 183 of 183 checks passed. Locks under real concurrency, real Auth tokens and the real address header are unproven until live.
- Reviews by agents that didn't write the code: code (2 high, 5 medium), security (1 high, 3 medium, 6 low) and database (1 critical, 1 medium, 7 low). All critical, high and medium findings are fixed. Left for Phase 11: the robot check's hostname check, and three low database notes (clean-up waits, two people picking the same new PIN at the same instant, a reset link lost if the Auth update fails).
- **Caller address rule, proven on live (22 Nov 2026).** The functions read the caller's address from the `cf-connecting-ip` header only. A temporary function on live (`address-check`, since emptied) showed: the header reaches the function with a public address; `x-real-ip` does not arrive; `X-Forwarded-For` has three public hops and the caller is the FIRST, so the earlier right-most rule would have put everyone in one bucket; a caller-sent `X-Forwarded-For`, `x-real-ip` or `sb-forwarded-for` is dropped; and a request that sends its own `cf-connecting-ip` is refused by Cloudflare before it reaches the function (error 1000 or 403). The gateway logs agree: 77 of 77 function requests carried the header. Known and safe: callers coming through a Cloudflare Worker share one bucket.

### Release day, in order (each step with Karlos's OK)
1. **Pre-flight on live:** compare `supabase_migrations.schema_migrations` with the repo's migrations; confirm `private.outranks` exists and `staff_emails` and `pin_tries` do not; confirm `pgcrypto` is in the `extensions` schema.
2. **Set `TURNSTILE_SECRET_KEY` and `PIN_PEPPER`** as Edge Function secrets, before deploying the functions. `TURNSTILE_SECRET_KEY` is the same value as the Turnstile secret in Attack Protection. `PIN_PEPPER` is a new long random value (at least 32 characters), kept in a safe place outside Supabase too: changing or losing it locks out every login whose PIN was used or set since the release (recovery in `CLAUDE.md`). Without either, the three PIN functions refuse everyone. After setting it, check that the saved copy is exactly what Supabase holds: `supabase secrets list` shows a SHA-256 digest of each value, so compare it with the SHA-256 of the saved copy, made without a trailing newline (for example in Git Bash, `tr -d '
' < pepper.txt | sha256sum`; the functions trim spaces and newlines, so set the value without them too). A wrong saved copy fails silently while logins are still on raw PINs: they keep signing in and are switched to the value Supabase holds, and nothing looks wrong until the secret is set again from that copy, which then locks every switched-over login out.
3. **Apply the three migrations, one at a time**, in order, checking after each. Work emails can't be given to staff before the first one is in.
4. **Deploy `pin-sign-in`, `forgot-pin`, `manage-staff` and `send-alerts`.**
5. **Production deploy through the Vercel API straight after.** The old app calls the dropped `sign_in_list`, so the gap between steps 3 and 5 should be short. Check `/`, `/office`, `/groomer`, `/profile` and `/staff`.
6. **Karlos turns on "Secure password change" and sets the minimum password length to 8** in Supabase Auth.
7. **Confirm on live that a real request reaches the function with a readable `cf-connecting-ip`**, and that a caller-sent `cf-connecting-ip` does not change the bucket. `scripts/check-live.mjs` can't see the bucket (the robot check refuses it first), so this one is checked by hand.
8. **Tracy and RJ add work emails for everyone**, starting with themselves.
9. **Reset every PIN to 8 numbers** on the Staff page. Each reset (and each person's first sign-in) also moves that login off its raw-PIN Auth password; `scripts/check-live.mjs` prints how many are left.
10. **Later, two separate switches in `_shared/guard.ts`, each followed by redeploying the PIN functions:**
    - when no login is left on a raw password (`check-live.mjs`'s raw-PIN count is 0), set `LEGACY_RAW_PINS` to false;
    - only when every person has been reset to an 8-number PIN, set `SIGN_IN_PIN_MIN` to `PIN_LENGTH`. The raw-PIN count doesn't show this: wait until `check-live.mjs`'s count of upgraded logins with a PIN under 8 numbers is 0 and no login is left on a raw password.

### Not done / later
- **Emails stay off** until `groomersbay.com` is bought and the Resend secrets (`RESEND_API_KEY`, `EMAIL_FROM`, `APP_URL`) are set. Until then Forgot PIN says to ask Tracy or RJ, and no ready emails go out.
- ~~No run of the migrations against a real database yet~~: done on a local Supabase stack, see below.
- **Screens not yet checked by eye on a real phone** (Profile, the sign-in screen, Forgot PIN, dark mode).
- **Left for the Phase 11 audit:** the Turnstile hostname check. The direct Supabase password sign-in path is addressed by `PIN_PEPPER` (see "PIN_PEPPER" below), apart from logins still on a raw PIN.
- **A person with no work email can't sign in** while PIN-only sign-in is closed (after 100 wrong tries in an hour), because only work email and PIN stays open. Tracy and RJ add emails for everyone to avoid it.

### Local Supabase run (22 Nov 2026)
All 20 migrations applied on a local Supabase stack (CLI 2.122.0, Postgres 17, GoTrue v2.197.0), with the four functions served locally and Cloudflare's test Turnstile keys. Scripts and screenshots stayed outside the repo. 126 API checks and 31 checks driving the real app passed, plus 5 with the always-fail Turnstile key.
- **Fixed:** Supabase Auth ends every session a person has when the admin API sets their password, so after Change PIN the device that made the change was signed out too (its token stopped working in Auth, then it was signed out when the token refreshed). `change_pin` now ends every session on purpose and hands back a one-time sign-in token, which the app swaps for a fresh session, as after `pin-sign-in`. `end_other_sessions` (never applied anywhere) is gone.
- **Seen, left as is:** 20 PIN-only wrong tries at once, starting from 95, counted 109 (the unlocked closing check passes 100 by up to the number of tries arriving at the same moment). Two people changing to the same new PIN at the same moment both succeed, and that PIN is then refused at sign-in as shared (the known, accepted outcome).
- **Logs:** no test PIN appeared in any container or function log. The database logs DDL only (`log_statement = ddl`); on an error it logs the statement with `$1` and not the values (`log_parameter_max_length_on_error = 0`). Turning on `log_statement = all` or `log_min_duration_statement` would log the JSON body, PINs included.
- **Also seen, for Phase 11:** a signed-in person can still set their own password straight through Supabase Auth (`PUT /auth/v1/user`), skipping the unique-PIN check and the Change PIN limits. Locally, setting it to another person's PIN worked, and that PIN was then refused at PIN-only sign-in as shared. Not checked: how far "Secure password change" (release step 6) closes this.

### PIN_PEPPER: no PIN is an Auth password any more (22 Nov 2026)
Closes the direct password sign-in found above, before release, by editing the two unreleased migrations in place.
- **How:** each login's Supabase Auth password is `base64url(HMAC-SHA-256(PIN_PEPPER, PIN))` (`pinPassword` in `_shared/guard.ts`), made only by the PIN functions with the new Edge Function secret `PIN_PEPPER`. A PIN sent straight to Auth never matches, and nobody without the secret can make the value that does. Every place a PIN is checked or set (`pin-sign-in`, `manage-staff` add, reset and Change PIN, `forgot-pin` reset, the unique-PIN checks) uses it; the SQL functions still compare with `extensions.crypt`, they just get the derived value. Each derived password also sets `app_metadata.pin_hmac`, so `check-live.mjs` can count the logins still waiting. Without `PIN_PEPPER` (or with one under 32 characters) every PIN action refuses with the generic reply and one log line naming the secret.
- **Changeover (`LEGACY_RAW_PINS`):** live's 9 logins have the raw PIN as their Auth password. The checks also take the raw PIN and a match on either counts; a sign-in that matched the raw form sets the derived password straight away (before the sign-in link, so the new session isn't touched; the person's other devices are signed out once). New PINs are checked against both forms. Turn it off once no login is left on a raw password. The upgrade also records a PIN under 8 numbers (`app_metadata.pin_short`, cleared by any new 8-number PIN), so `check-live.mjs` can show when the separate 6-number allowance can go.
- **Proved on a local stack:** see "Local run: PIN_PEPPER" below.

### Local run: PIN_PEPPER (22 Nov 2026)
All 20 migrations re-applied on a local Supabase stack (CLI 2.122.0, GoTrue v2.197.0), the functions served with Cloudflare's test Turnstile keys and made-up peppers, Resend unset. Scripts and logs stayed outside the repo.
- **API checks, 157 of 157:** the 126 earlier checks, plus 31 new ones. A raw-PIN login signs in PIN only (6 numbers) and with work email and PIN, and is upgraded on the spot (one log line with the login name); afterwards Auth's own password sign-in refuses the raw PIN and accepts only the derived value, and the old PIN still signs in through `pin-sign-in`. A new login's PIN never works on Auth's own sign-in. Add staff, manager reset, Change PIN (from a derived and from a raw-PIN password) and Forgot PIN reset all leave a derived, marked password, and Change PIN still keeps the device signed in. Unique PINs hold both ways (a new PIN can't be a raw-PIN login's PIN, through Change PIN or Forgot PIN; a raw-PIN login can't take someone's derived PIN). An unknown email and a wrong PIN on a raw-PIN login's email took the same time (median 268 and 257 ms). The `check-live.mjs` count went from 4 to 0.
- **No `PIN_PEPPER`, and a short one: 13 of 13 each.** Sign-in (both ways, raw-PIN logins too), add, reset, Change PIN and both Forgot PIN actions refuse with the generic reply; turning a login off and on still works; nothing is counted or changed; each function logs one line naming the secret, never its value.
- **Changed pepper (recovery), 8 of 8:** every upgraded login, managers included, is refused; a GM signed in with a one-time admin link resets their own PIN through `manage-staff`, signs in with it, and resets a manager, who resets a groomer. Raw-PIN logins still sign in and take the new pepper.
- **Always-fail robot check, 5 of 5; the real app, 31 of 31** (sign-in, Forgot PIN page, Profile, and a Change PIN through the screen that keeps the device signed in, at 375px and 1280px, light and dark).
- **Logs, 19 of 19:** no PIN (52 PIN-shaped values), pepper or derived value in any function log or any of the 12 containers' logs.
- **After the security review (same day):** the full API run again, 164 of 164, with the functions served a `PIN_PEPPER` ending in a newline (it reached the runtime as 43 characters; the trimmed 42-character value matched every login). The 7 new checks: `pin_short` is recorded by a 6-number upgrade and not by an 8-number one, any new 8-number PIN clears it, the short-PIN count goes 1 then 0, and `pin_in_use` raises 22023 on a null password. No pepper: 13 of 13, with turning a login off and on still working. `create-logins.mjs`, run twice locally from a scratch folder, removed both marks from the 9 logins it reset. Logs: 14 of 14 clean.

### Merged and live (22 Nov 2026)
- Merged as [PR #13](https://github.com/kavapyramids/Groomers-Bay/pull/13) and [PR #14](https://github.com/kavapyramids/Groomers-Bay/pull/14).
- Release, in one sitting: both secrets checked on live with a temporary function (set, long enough, Cloudflare accepts the robot-check secret); the three migrations applied one at a time, and the text stored on live matches the repo files; `pin-sign-in` and `forgot-pin` deployed new, `manage-staff` and `send-alerts` redeployed; production deployment `dpl_AnVK8qwzVFngQqmtHxhbeTbCZDE8` from commit `9a030b1`.
- Checks after: `/`, `/office`, `/groomer`, `/yards`, `/staff`, `/profile`, `/reset-pin` return 200; the live sign-in screen shows no names and no console errors; `check-live.mjs` passed 79 of 79.
- Not confirmed: a real sign-in through the robot check on live. Still Karlos's: the two Supabase Auth settings, deleting `address-check`, work emails and PIN resets (9 of 9 logins on a raw PIN at release).
