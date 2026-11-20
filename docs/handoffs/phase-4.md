# Handoff: Phase 4 (live link, demo script and pitch polish)

Written 21 Nov 2026. Read these first, in this order: `CLAUDE.md` (including the PR rules), `docs/plan.md`, the description of [PR #3](https://github.com/kavapyramids/Groomers-Bay/pull/3) (the Phase 3 record), and `docs/brand/brand-guide.md`.

## Goal
By the end of Phase 4, Karlos and Eyad can walk into the Toyota management meeting with:
- **a public link that works** on a phone and a laptop at the same time;
- **a short demo script** that shows the problem and the fix in about 5 minutes;
- **a fallback** if the wifi fails;
- **an app that looks finished.**

This is the plan's build step 9 (Tuesday morning buffer). Pitch target: **Tuesday 24 Nov 2026**, not locked in. No new features unless they fix something the demo needs.

## How we work (from CLAUDE.md)
- Start from an up-to-date `main`, make branch `phase-4-pitch`, and open one PR into `main`.
- **PR title:** `PR #<number> - Phase 4: <what it does>`, using the real number (open the PR, then `gh pr edit`), with a plain hyphen.
- **PR description:** the 7 sections from CLAUDE.md.
- CI green, a review, then Karlos merges.
- Ask Karlos before pushing, merging, deploying, or changing anything in the Supabase or Vercel dashboards.
- Never put PINs, keys or `.env` values in chat, commits or the PR.

## Where things stand (checked 21 Nov)
- **Checks on `main`:** 87 unit tests, typecheck, build and 4 end-to-end runs (desktop and phone) all pass. Lint has 2 known harmless warnings in `src/state.tsx`. The build warns the bundle is over 500 kB; leave that for after the pitch.
- PRs **#1, #2 and #3 are merged**. #4 (README, PR rules, Phase 3 handoff) was being merged at the time of writing; check it's in `main` before starting.
- **Supabase** `groomers-bay` (Sydney):
  - 6 tables, all with row-level security;
  - 8 staff, 3 yards, 70 bays, 6 cars.
  - Advisors show 2 warnings, both expected:
    - signed-in users can run the task functions (on purpose; each function checks the role);
    - leaked-password protection is off (6-digit PINs can't use it).
- **Vercel** project `groomers-bay` in team KP Enterprise (Hobby):
  - **Production is not live.** `https://groomers-bay.vercel.app` returns **404**.
  - Every production deploy from `main` was **BLOCKED**: on the Hobby plan, Vercel only deploys commits from the account that owns the team (`kavapyramids`), and the merges were made by `karlos-h`.
  - The Phase 3 branch preview did build, but preview links sit behind Vercel's login.

## Phase 4 tasks

### 1. Get the production link live (do this first; Karlos decides which way)
Pick one with Karlos:

| Option | How | Cost | Notes |
|---|---|---|---|
| **A. Merge as `kavapyramids`** | Karlos merges PRs on GitHub while signed in as `kavapyramids`. That account authors the merge commit, so Vercel deploys it. | Free | The quickest fix for the pitch. To deploy the current `main`, the next merge (e.g. this phase's PR) just has to be done by `kavapyramids`. |
| **B. Deploy production through the API** | After each merge, trigger a production deploy of `main` with the Vercel connector or CLI, signed in as `kavapyramids`. | Free | Phase 3 suggested this. It's one more step to remember. |
| **C. Vercel Pro** | Upgrade the KP Enterprise team and add `karlos-h` as a member. | US$20/month | Cleanest long term; already in the plan's costs for the paid trial. |

Recommend **A for the pitch, C once Miles starts a paid trial**.

**Then:**
- Confirm `https://groomers-bay.vercel.app` loads.
- Confirm refreshing `/office` and `/groomer` works.
- Confirm the production link is **public**: no Vercel login. Production domains are public by default; previews aren't.

### 2. Supabase settings and small hardening (from the Phase 3 security review, 21 Nov)
The review found **no critical or high issues**:
- row-level security is on everywhere;
- writes only go through role-checked functions;
- the one-job lock is atomic (row lock plus a unique index);
- no secrets are in git;
- a stranger who signs up gets nothing.

Fix these before the pitch.

**In the Supabase dashboard, with Karlos:**
- **Turn off "Allow new users to sign up".** It can't be checked from the repo, since there's no `supabase/config.toml`.
- **PIN guessing:** the 8 login emails can be worked out from the app, and a PIN has 1,000,000 options.
  - Lower the sign-in rate limit.
  - Turn on CAPTCHA (Cloudflare Turnstile) for sign-in if it takes under an hour; otherwise write it down for after the pitch.
- **Open the app the day before the pitch** and run `node --env-file=.env.local scripts/check-live.mjs`. The free project pauses after a week without use.

**In code (small, test-first where it's logic):**
- **`save_car`:** when `p_is_new`, use a plain `insert` instead of check-then-upsert, so two adds at once fail cleanly instead of overwriting (`schema.sql:224,235-237`). Add it as a new migration.
- **`vercel.json`:** add security headers (`X-Content-Type-Options: nosniff`, `Referrer-Policy`, `frame-ancestors 'none'` via CSP or `X-Frame-Options: DENY`). Check the app and Supabase calls still work after adding a CSP.
- **Docs:**
  - migrations are applied through the Supabase CLI or MCP only; they aren't safe to paste twice;
  - after a database reset, re-run `scripts/create-logins.mjs`.

  Put both in CLAUDE.md.

### 3. Demo script (`docs/pitch/demo-script.md`)
A 5-minute walkthrough for Eyad to lead, in the brand voice (plain, NZ English, no em dashes):
1. **The problem (30 s):** one groomer, seven people who can give him jobs, three yards, all by phone.
2. **Office view on the laptop:** Rosie sends "Groom GBA202, customer pickup at 3pm".
3. **Eyad's view on the phone:** it appears instantly, he taps Start.
4. **The lock:** Martin tries to send another job and gets "Eyad is on a job. Add this to his queue, or sort it yourself?".
5. **Priority:** RJ sends a High job and it jumps to the top of Eyad's queue without interrupting him.
6. **Time warning:** a card turning yellow, then orange, then red.
7. **Yard map:** tap the rego and see the car's bay in Moorhouse.
8. **Finish with a flag:** "car not where the map says". The office sees it flagged.
9. **The ask:** a 4 to 6 week trial at the CBD branch, measured against today's numbers (cars groomed a week, time to front line, phone-call jobs).

Include:
- which person signs in on which device;
- a **pre-pitch checklist**: Supabase awake, demo reset by RJ, both devices signed in, phone charged, fallback ready;
- **what to say if something breaks.**

### 4. Demo data that tells the story
- **A demo reset that sets up the story,** not an empty board: for example, two tasks already done today, one queued, and cars spread across all three yards.
  - Change `reset_demo()` and `seed.ts` together so live and offline match.
  - Keep regos made up.
- **Real yard sizes:** if Karlos has sent them, update the three yard layouts. If not, keep the stand-ins and make sure the Main map's bays are big enough to tap on a phone. Phase 2 flagged them at about 22px; aim for 40px or more, letting the map scroll inside its own box if it has to.

### 5. Offline fallback
- **The data source is fixed when the app is built** (`src/data/backend.ts`), so the live link can't switch to demo mode on the day.
- **Make the fallback a separate build:**
  - a **demo copy on the laptop** (`VITE_DATA_SOURCE=demo npm run build`, then `npm run preview`) that works with no internet;
  - optionally, a second public link with demo data, as a Vercel project or environment.
- **Write down the exact steps** in the demo script.

### 6. Visual polish (only what the demo shows)
- **Check every screen in the demo** at 375px and on a laptop, in light and dark mode, against `docs/brand/brand-guide.md`: logo, colours, type, wording, spacing, empty states.
- **Fix anything that looks unfinished:** loading states, error banners, focus states, long names or details wrapping.
- **Show "Miles Toyota CBD" correctly** in the header. Never the Toyota or Miles logos.
- **Browser tab title and icon:** "Groomers Bay" with the bay mark. A social share image is optional.

### 7. Docs
- **README:**
  - mark Phase 3 Done, with the production link and a line on PIN sign-in and live updates;
  - Phase 4 as In progress;
  - "Right now the app runs on demo data" becomes: live data by default, demo mode as fallback.
- **`docs/handoffs/phase-3.md`:** add a "Phase 3 done" note pointing to PR #3, since Phase 3 couldn't write it there.
- **CHANGELOG:** add a `0.2.0` entry covering Phases 1 to 3 and the pitch build.

## Done when
- [ ] `https://groomers-bay.vercel.app` is public and works, including refreshes on `/office` and `/groomer`, and the way future merges deploy is agreed and written in CLAUDE.md.
- [ ] Sign-ups are off in Supabase, the sign-in rate limit is lowered (CAPTCHA on, or noted for later), and the `save_car` and `vercel.json` header fixes are in.
- [ ] `docs/pitch/demo-script.md` exists, and Karlos has run it once end to end on a real phone and a laptop using the production link.
- [ ] The demo reset sets up the story, the same in live and demo mode.
- [ ] The offline fallback works without internet, with steps in the script.
- [ ] Polish pass done on every demo screen at phone and laptop size, in light and dark mode.
- [ ] The README, the Phase 3 note and the CHANGELOG are updated.
- [ ] `npm run test`, `npm run typecheck`, `npm run lint`, `npm run build` and `npm run test:e2e` pass. CI is green.
- [ ] One PR, `PR #<n> - Phase 4: ...`, is opened after Karlos OKs the push.
- [ ] A "Phase 4 done" note is added at the bottom of this file.

## Not in Phase 4
Reports, push notifications, the log viewer, the "Off" status, more groomers or branches, app store builds, bundle splitting. Those come after the pitch.

## After the pitch (write these down, don't do them)
- Rotate the PINs (re-run `scripts/create-logins.mjs`) or delete the demo logins.
- Decide on Vercel Pro and Supabase Pro if a trial starts.
- Get the IP and ownership email from Miles (see `docs/plan.md`, risks).
- **Before any real regos go in:**
  - Supabase Realtime sends DELETE events (the row's key) even to signed-out listeners, and `cars` is keyed by rego. Switch to private Realtime channels or key cars by a uuid.
  - Turn on CAPTCHA if it wasn't done in Phase 4.
- Delete the `.claude/worktrees/phase-3-supabase` worktree. It holds a local copy of `.env.local` and the PIN file.

## Still open with Karlos
- Real yard sizes.
- "K&P Enterprise" (Supabase org) vs "KP Enterprise". The app says KP Enterprise.
- How production deploys from now on: option A, B or C above.
