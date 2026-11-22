# Groomers Bay

Job board and storage-yard map for car dealership groomers. Owned by KP Enterprise (Karlos: developer; Eyad: marketing, sales, voice of the app). The full build plan is in `docs/plan.md`; follow it.

## Stack
Vite 8, React 19, TypeScript 7, Tailwind CSS 4 (`@tailwindcss/vite`), React Router 8, date-fns 4, lucide-react 1, Vitest 5, Supabase (supabase-js 2), hosted on Vercel.

## Deploys and live services
- Production: https://groomers-bay.vercel.app (Vercel project `groomers-bay`, team KP Enterprise, Hobby plan). Public; preview links need a Vercel login.
- **Production deploys go through the Vercel API, not git.** On Hobby, Vercel blocks deploys of commits authored by `karlos-h` (not on the team), so a merge into `main` shows a BLOCKED deploy. After each merge, ask Karlos, then create a production deployment of `main` through the Vercel connector or CLI signed in as `kavapyramids` (git source `kavapyramids/Groomers-Bay`, ref `main`, the merge sha, target `production`). Then check `/`, `/office` and `/groomer` load. A red Vercel check on a PR is this block, not a build failure. Revisit with Vercel Pro once a paid trial starts.
- **Supabase migrations** (`supabase/migrations/`) are applied through the Supabase CLI or MCP only, with Karlos's OK. They aren't written to be run twice, so never paste one into the SQL editor again.
- **Staff and PINs are managed on the Staff page** (`/staff`, Tracy and RJ) through the `manage-staff` Edge Function. `scripts/create-logins.mjs` is only for a full database reset: it recreates the 8 sample logins and writes new PINs to a git-ignored local file only. It sets raw-PIN passwords, which sign in only while `LEGACY_RAW_PINS` is on (see below), so reset everyone on the Staff page straight after. The second sample groomer, Charlie, is added afterwards on the Staff page (role groomer).
- Check the live project with `node --env-file=.env.local scripts/check-live.mjs` (needs `SUPABASE_SERVICE_ROLE_KEY` in `.env.local` and a groomer login named Charlie; it signs people in with one-time admin links because sign-in has a robot check, and changes nobody's PIN; the Forgot PIN check gives Charlie a throwaway work email for a moment, puts his own back, and leaves one "PIN reset" entry for him in the staff history). It ends with a reset of the board. The free Supabase project pauses after a week without use, so open the app the day before any demo.
- **Edge Functions** live in `supabase/functions/` (`manage-staff`, `pin-sign-in`, `forgot-pin`, `send-alerts`, shared code in `_shared/`: `guard.ts`, `email.ts` and `alertRules.ts`; the PIN rules, 8 numbers for new PINs and 6 to 8 at sign-in until everyone is reset, plus the robot check and IP hashing all three PIN functions use, are in `_shared/guard.ts`; the caller's IP comes from the `cf-connecting-ip` header only, never `X-Forwarded-For` or `X-Real-IP`, and a missing or non-public one goes in a shared, stricter bucket). Deploy with Karlos's OK only: `supabase functions deploy <name> --project-ref cfrrgqjdmtpgoapztesl` (add `--use-api` when Docker isn't running). Each function is its own `index.ts` and `logic.ts`, bundled with the `_shared/` files it imports: `pin-sign-in` and `manage-staff` use `guard.ts`; `forgot-pin` uses `guard.ts`, `email.ts` and `alertRules.ts`; `send-alerts` uses `email.ts` and `alertRules.ts`. After a change to a `_shared/` file, redeploy every function that imports it. `send-alerts`, `pin-sign-in` and `forgot-pin` have `verify_jwt = false` in `supabase/config.toml`; a shared secret guards `send-alerts`, and Turnstile plus rate limits in the database guard `pin-sign-in` and `forgot-pin`.
- **Forgot PIN** (`forgot-pin`, migration `20261130000000_forgot_pin.sql`): "Forgot your PIN?" on the sign-in screen emails a single-use link (`/reset-pin#<token>`, 30 minutes) to a known work email. It uses the secrets below and no new ones. Until `RESEND_API_KEY` and `EMAIL_FROM` are set, the screen says to ask Tracy or RJ. The reply never says whether an email is known.
- **Where each secret lives** (names only, never values; never in the repo, chat or a PR):
  - Vercel environment (public, `VITE_`): `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_TURNSTILE_SITE_KEY`, `VITE_VAPID_PUBLIC_KEY`.
  - Supabase Edge Function secrets: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `ALERTS_SECRET`, `TURNSTILE_SECRET_KEY` (same value as the Turnstile secret in Attack Protection; without it `pin-sign-in`, `forgot-pin` and Change PIN refuse everyone); `PIN_PEPPER` (a long random value, at least 32 characters; see below); for emails (Resend) `RESEND_API_KEY`, `EMAIL_FROM` (for example `Groomers Bay <alerts@groomersbay.com>`) and `APP_URL` (the link in emails, used by `send-alerts` and `forgot-pin`). Until `RESEND_API_KEY` and `EMAIL_FROM` are set, no emails are sent. (`SUPABASE_URL` and the service-role key are provided by Supabase.)
  - Supabase Vault: `send_alerts_url` (the send-alerts address) and `send_alerts_secret` (same value as `ALERTS_SECRET`). Until both exist, no pushes are sent.
  - Supabase dashboard, Authentication: the Turnstile secret key (Attack Protection), the sign-in rate limit, and sign-ups kept off.
  - `.env.local` only: `SUPABASE_SERVICE_ROLE_KEY`, for the scripts.
- **`PIN_PEPPER` turns every PIN into the login's Auth password** (`pinPassword` in `_shared/guard.ts`: an HMAC of the PIN with this secret), so a PIN typed straight into Supabase Auth's own sign-in never works. Without it, sign-in, Change PIN, Forgot PIN and the Staff page's add and reset refuse (turning a login off or on still works). **Never change or lose it:** every login whose PIN was set or used since the release is then locked out until a manager resets their PIN. Keep a copy somewhere safe outside Supabase. After setting it, check that the saved copy is exactly what Supabase holds: `supabase secrets list` shows a SHA-256 digest of each value, so compare it with the SHA-256 of the saved copy, made without a trailing newline (for example in Git Bash, `tr -d '
' < pepper.txt | sha256sum`; the functions trim spaces and newlines, so set the value without them too). A wrong saved copy fails silently while logins are still on raw PINs: they keep signing in and are switched to the value Supabase holds, and nothing looks wrong until the secret is set again from that copy, which then locks every switched-over login out. If it is lost: set a new `PIN_PEPPER`, then sign a general manager in with a one-time admin link (service role, as `scripts/check-live.mjs` does) and call `manage-staff` `reset_pin` for that GM's own login; the GM then signs in with the new PIN and resets everyone else on the Staff page (proved on a local stack, 22 Nov 2026). A login still on its raw PIN (before its first sign-in since the release) keeps working through the changeover.
- **Raw-PIN changeover** (`LEGACY_RAW_PINS` in `_shared/guard.ts`): logins from before `PIN_PEPPER` still have the raw PIN as their Auth password. Sign-in also accepts that and switches the login to the derived password on the spot; `check-live.mjs` prints how many logins are still waiting. When no login is left on a raw password, set `LEGACY_RAW_PINS` to false and redeploy the three PIN functions. The 6-number allowance (`SIGN_IN_PIN_MIN`) is a separate switch: raise it to 8 only when every person has an 8-number PIN, that is when `check-live.mjs`'s count of upgraded logins with a PIN under 8 numbers (`app_metadata.pin_short`) is 0 and no login is left on a raw password (whose length isn't known); then redeploy. Until then Auth's own password sign-in still takes the raw PIN of a login that hasn't signed in since the release. Don't turn on Auth's password character requirements: the derived password is 43 letters, digits, `-` and `_`.

## Commands
- `npm run dev`: local dev server (http://localhost:5173)
- `npm run test`: unit tests (Vitest)
- `npm run test:e2e`: Playwright end-to-end tests (starts its own dev server on port 5180)
- `npm run typecheck`: TypeScript project build
- `npm run build`: production build into `dist/`
- CI (`.github/workflows/ci.yml`) runs typecheck, test and build on pushes to `main` and on pull requests.

## Layout
- `src/main.tsx`: router (`/`, `/office`, `/groomer` (My jobs), `/yards` (the Map tab; `/yards?car=REGO` opens a car), `/yards/edit`, `/reports`, `/history`, `/staff`, `/profile`, `/reset-pin`; `/pin` redirects to `/profile#change-pin`)
- `src/pages/`: dashboards, the Map page and the other tabs (`Profile.tsx` is `/profile`: details, Change PIN, alerts, the ready-email switch, Appearance, Sign out; `ResetPin.tsx` is `/reset-pin`, the Forgot PIN link's page, open while signed out; `ChangePin.tsx` is the Change PIN form inside Profile)
- `src/components/`: shared UI. Worth knowing: `Header.tsx` (name menu, tabs, phone tab bar), `BoardLane.tsx` (one groomer's column), `TodayStrip.tsx` (Today so far and the job chart), `Fold.tsx` (folding sections, choices kept in `localStorage`), `Drawer.tsx` (the Send a job panel), `ActivityFeed.tsx` (fed by `domain/activity.ts`), `TaskCard.tsx` (cards, rego plates, button styles)
- `src/domain/`: queue (per groomer), lock, claim, urgency, permission, report (with a by-groomer breakdown), car, yard layout, photo and history rules, each with a `.test.ts`
- `src/data/`: the `DataStore` interface, the Supabase and localStorage demo versions, and the sample data (`seed.ts`, kept in step with the sample data migration by a test)
- `src/lib/`: small pure helpers (lanes, time, search and more), each with a `.test.ts`. `appearance.ts` saves and applies Light, Dark or Match my device (a `data-theme` attribute on `<html>`); `public/theme-init.js` sets it before first paint (a plain file, because the CSP allows no inline scripts), so keep the storage key and the two bar colours in step in both
- `e2e/`: Playwright tests
- `supabase/migrations/`: the database (tables, row-level security, the write functions that enforce the rules); `supabase/functions/`: Edge Functions, with the alert rules shared by the app and `send-alerts` in `_shared/alertRules.ts`
- `legacy/index.html`: the v0.1.0 single-file demo, kept for reference only
- `docs/brand/`: brand guide (colours, type, logo rules, voice) and tokens; logos in `public/brand/`. All UI follows `docs/brand/brand-guide.md`.

## Rules
- Plan first and wait for Karlos's go-ahead before edits, deploys or anything live.
- The queue, lock and permission rules (plan section 2) are written test-first and kept in one place each.
- Demo data uses staff first names only, made-up regos and no customer data.
- Work on a branch, never directly on `main`. Don't push without asking.
- One branch and one pull request into `main` per phase or piece of work. CI must be green, it gets a review, and Karlos merges before the next phase starts.
- PR titles: `PR #<number> - Phase <n>: <what it does>`, or `PR #<number> - Docs: <what it does>` for non-phase work. Open the PR, then set the title with the real number (`gh pr edit`). Use a plain hyphen, not an em dash.
- PR descriptions have these sections:
  1. Summary, in plain English.
  2. What's in this PR.
  3. Decisions made.
  4. How to test it.
  5. Checks.
  6. Not in this PR / next.
  7. Screenshots for visible changes.

  Never include PINs, keys or `.env` values.
- Each phase has a handoff in `docs/handoffs/phase-<n>.md`; add a "Phase <n> done" note at the bottom when finished.
