# Handoff: Phase 7 (alerts when the app is closed, staff and PIN management, ready for real data)

Written 21 Nov 2026. Start only after Phase 6 is merged and deployed. Read these first: `CLAUDE.md`, `docs/plan.md`, the "Phase 5 done" and "Phase 6 done" notes, and `docs/brand/brand-guide.md`. Every phase is a feature build-out: no pitch, demo script or story work.

## Goal
By the end of Phase 7, Groomers Bay can be used day to day with real cars:
- **alerts arrive even when the app is closed**, including on iPhone;
- **Tracy and RJ manage staff and PINs themselves**, without a developer or a script;
- **the security gaps that matter for real regos are closed.**

## How we work
- Pull `main` and branch `phase-7-push-staff-security`, with one PR into `main`.
- **PR title:** `PR #<number> - Phase 7: <what it does>`.
- **PR description:** the 7 sections from CLAUDE.md.
- **After Karlos merges:** deploy production through the Vercel API (CLAUDE.md), then check the live pages.
- Ask before migrations, Edge Function deploys, secrets, dashboard changes, deploys, pushes and the PR. **Secrets** (VAPID private key, service-role key, Turnstile secret) go in Supabase secrets or `.env.local` only, never in the repo, the browser bundle, chat or the PR.

## Phase 7 tasks

### 1. Alerts when the app is closed (Web Push)
- **What:** the same alerts Phase 5 shows in the app (`src/domain/alerts.ts`), also delivered as push notifications when the app is closed or the phone is locked.
- **Pieces:**
  - **VAPID keys:** generate a pair. The public key goes in a `VITE_` variable; the private key goes in Supabase secrets only.
  - **`push_subscriptions` table:** staff id, endpoint, keys, device label, created at.
    - People can add and remove only their own subscriptions, through functions.
    - Remove a subscription when the push service says it's gone (404 or 410).
  - **`public/sw.js`:** add `push` and `notificationclick` handlers. Clicking opens the right page (Eyad's dashboard, or the task on the office board). Still no caching.
  - **A Supabase Edge Function** (`send-alerts`) triggered by a database webhook on new `task_log` rows. It works out who to tell with the **same rules as `alerts.ts`**, so share the logic or mirror it with tests that compare them, then sends Web Push.
- **Turning it on:** "Turn on alerts" now subscribes to push as well as asking for permission. Add "Turn off alerts on this device".
- **iPhone:** push works only from the Home Screen app (iOS 16.4+). Keep the "Add to Home Screen" tip, and test on a real iPhone and an Android phone.
- **No doubles:** if the app is open and visible, show the in-app banner and skip the system notification.

### 2. Staff and PIN management
- **Who:** a "Staff" page (`/staff`) for Tracy and RJ only.
- **What they can do:**
  - add a staff member: first name, role, and rank from role;
  - rename;
  - deactivate (they can't sign in, and their history stays);
  - reset someone's PIN.
- **Changing your own PIN:** everyone can change their own, from a "Change PIN" option under their name (old PIN, then the new one twice).
- **How it works:**
  - Creating users and resetting PINs needs the service-role key, so it runs in a Supabase Edge Function (`manage-staff`). The function checks the caller is a manager or GM, then uses the admin API.
  - A new or reset PIN is shown **once** on screen to the manager ("Give Rosie this PIN: ••••••", tap to reveal), and never stored in plain text or logged.
- **Rules (in `src/domain/permissions.ts`, tested):**
  - nobody can deactivate themselves;
  - there must always be at least one active GM;
  - the groomer role can't be removed while that person has jobs in progress.
- **The sign-in picker** shows only active staff.
- **Replaces `scripts/create-logins.mjs`** for day-to-day use. Keep the script for a full reset only, and update CLAUDE.md.

### 3. Security for real data
- **Car keys:** cars are keyed by rego, and Supabase Realtime sends DELETE events (the row's key) to signed-out listeners. Fix it before real regos go in:
  - give `cars` (and anything else keyed by sensitive data) a uuid primary key, and keep rego unique;
  - **or** switch to private Realtime channels with authorisation.

  Pick one, explain why in the PR, and prove a signed-out listener gets nothing.
- **CAPTCHA:** add Cloudflare Turnstile to sign-in. The site key goes in a `VITE_` variable, and the secret goes in the Supabase dashboard with Karlos. Add the Turnstile domains to the CSP.
- **Sign-in rate limit:** with Karlos, lower it in the Supabase dashboard (Authentication, Rate Limits), and check that sign-ups are still off.
- **Wrong PIN, 5 times:** show "Too many tries. Wait a minute and try again." The same rule goes in the client and the rate limit.
- **Re-run the Supabase security advisors** and `check-live.mjs`, and add checks for the new rules.

### 4. Polish and docs
- **Check the new screens** (staff page, change PIN, alert settings) at 375px and on a laptop, in light and dark mode, against the brand guide.
- **README:** add the features, plus a short "Using it for real" section: Home Screen install, alerts, managing staff.
- **CHANGELOG:** add an entry.
- **CLAUDE.md:** add Edge Function deploy steps and where each secret lives (names only, never values).

## Done when
- [ ] A job sent from the office reaches Eyad's locked phone as a push notification (tested on a real iPhone from the Home Screen and on Android). Finished and flagged alerts reach the asker and managers. There are no doubles when the app is open.
- [ ] Tracy and RJ can add, rename, deactivate and reset PINs for staff, and everyone can change their own PIN. Others are refused by the Edge Function and the database. No PIN is ever stored or logged in plain text.
- [ ] A signed-out Realtime listener receives no car or task data, Turnstile protects sign-in, the rate limit is lowered, and sign-ups are still off.
- [ ] `npm run test`, `npm run typecheck`, `npm run lint`, `npm run build` and `npm run test:e2e` pass, and CI is green. `check-live.mjs` covers the new rules.
- [ ] One PR, `PR #<n> - Phase 7: Push alerts, staff and PIN management, and security for real data`, or whatever accurately describes it.
- [ ] After Karlos merges: Edge Functions deployed, production deployed through the API, and push checked on real phones.
- [ ] A "Phase 7 done" note at the bottom of this file.

## Later (not Phase 7)
- More than one groomer, each with a queue, and assigning jobs to a specific groomer.
- More branches, each with its own yards and staff.
- iPhone and Android app store builds (Capacitor).
- Bundle splitting.
- Supabase Pro and Vercel Pro once Miles uses it for real.

## Still open with Karlos
- Real yard sizes.
- "K&P Enterprise" vs "KP Enterprise". The app says KP Enterprise.
