# Groomers Bay

Job board and storage-yard map for car dealership groomers. Owned by KP Enterprise (Karlos: developer; Eyad: marketing, sales, voice of the app). The full build plan is in `docs/plan.md`; follow it.

## Stack
Vite 8, React 19, TypeScript 7, Tailwind CSS 4 (`@tailwindcss/vite`), React Router 8, date-fns 4, lucide-react 1, Vitest 5, Supabase (supabase-js 2), hosted on Vercel.

## Deploys and live services
- Production: https://groomers-bay.vercel.app (Vercel project `groomers-bay`, team KP Enterprise, Hobby plan). Public; preview links need a Vercel login.
- **Production deploys go through the Vercel API, not git.** On Hobby, Vercel blocks deploys of commits authored by `karlos-h` (not on the team), so a merge into `main` shows a BLOCKED deploy. After each merge, ask Karlos, then create a production deployment of `main` through the Vercel connector or CLI signed in as `kavapyramids` (git source `kavapyramids/Groomers-Bay`, ref `main`, the merge sha, target `production`). Then check `/`, `/office` and `/groomer` load. A red Vercel check on a PR is this block, not a build failure. Revisit with Vercel Pro once a paid trial starts.
- **Supabase migrations** (`supabase/migrations/`) are applied through the Supabase CLI or MCP only, with Karlos's OK. They aren't written to be run twice, so never paste one into the SQL editor again.
- **After a database reset,** re-run `node --env-file=.env.local scripts/create-logins.mjs` to recreate the 8 logins. It writes new PINs to a git-ignored local file only.
- Check the live project with `node --env-file=.env.local scripts/check-live.mjs`. The free Supabase project pauses after a week without use, so open the app the day before any demo.

## Commands
- `npm run dev`: local dev server (http://localhost:5173)
- `npm run test`: unit tests (Vitest)
- `npm run test:e2e`: Playwright end-to-end tests (starts its own dev server on port 5180)
- `npm run typecheck`: TypeScript project build
- `npm run build`: production build into `dist/`
- CI (`.github/workflows/ci.yml`) runs typecheck, test and build on pushes to `main` and on pull requests.

## Layout
- `src/main.tsx`: router (`/`, `/office`, `/groomer`, `/reports`, `/history`, `/yards/edit`)
- `src/pages/`: dashboards
- `src/domain/`: queue, lock, urgency, permission, report, car, yard layout, photo and history rules, each with a `.test.ts`
- `src/data/`: the `DataStore` interface, the Supabase and localStorage demo versions, and the sample data (`seed.ts`, kept in step with the sample data migration by a test)
- `src/lib/`: small pure helpers, each with a `.test.ts`
- `e2e/`: Playwright tests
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
