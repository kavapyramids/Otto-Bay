# Handoff: Phase 10 (profile and account)

**Status: in progress.** Written 21 Nov 2026, refreshed 22 Nov 2026 at the start of Phase 10, after Phase 9 went live.

## What Phase 9 changed for this phase
- The header already has a **name menu** (`AccountMenu` in `src/components/Header.tsx`): the person's initial and name, a groomer's shift status, Change PIN and Sign out (Switch person in demo mode). The profile icon builds on it.
- The alerts prompt (`AlertsSetup`) sits in a row under the header. It moves into Profile.
- Phones have a bottom tab bar. Profile is not a tab: it opens from the name menu.
- Dark mode follows the device through `prefers-color-scheme` in `src/index.css`, and the header logo swaps with a `<picture>` media query. Appearance has to drive both.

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
- **The profile icon:** a profile icon next to the header search opens the Profile page.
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
- **Data:** `staff.work_email` (unique, lower-case, a basic format check in the database function).
  - Readable only by the person themselves and by Tracy and RJ.
  - Never sent through Realtime or shown on the sign-in screen.
- **Who changes it:** Tracy and RJ add and change it on the Staff page, through `manage-staff` or a new database function with the same rank rules as Phase 7.
- **Logins don't change.** Supabase Auth logins stay keyed on the placeholder `<id>@groomersbay.test` addresses (`loginEmail()` in `src/data/backend.ts`), so sign-in never needs or exposes a real email.

### 2. Profile page (`/profile`)
- **The icon:** a profile icon next to the search, showing the person's initial, with a clear label for screen readers.
- **What the page shows:**
  - name, role and work email (or "No work email yet. Ask Tracy or RJ.");
  - Change PIN;
  - the alert switches;
  - **Appearance** (added by Karlos, 21 Nov 2026): Light, Dark or Match my device. Saved on the device, and applied before the page paints so there's no flash. The app follows the device today (`prefers-color-scheme` in `src/index.css`), so this adds a choice on top of that;
  - Sign out.
- **Old links:** `/pin` redirects to the Profile page's Change PIN.
- **Design:** follow the Phase 9 layout and the brand guide, at 375px and on a laptop, in light and dark mode.

### 3. Forgot PIN
- **Where:** on the sign-in screen, after tapping a name: "Forgot your PIN?".
- **How it works:** a new Edge Function, `forgot-pin`.
  1. It takes the staff id and a Turnstile token. If that person has a work email, it emails a **single-use link that lasts 30 minutes**.
  2. The link opens a page where the person picks a new PIN twice.
  3. The function sets it with the admin API and ends their other sessions.
- **The reply is always the same** ("If you have a work email set up, we've sent you a link"), so nobody can find out who has an email.
- **Limits:**
  - at most 3 requests a person an hour;
  - store only a hash of the link's token;
  - log the request, never the token or the PIN.
- **No work email:** the screen says to ask Tracy or RJ.

### 4. "Car is ready" emails
- **Data:** `staff.email_ready_alerts` (boolean, default off), switched on and off on the Profile page through a function that only changes the caller's own row.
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
