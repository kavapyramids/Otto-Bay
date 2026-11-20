# Groomers Bay

Job board and storage-yard map for car dealership groomers. Owned by KP Enterprise (Karlos: developer; Eyad: marketing, sales, voice of the app). The full pitch build plan is in `docs/plan.md`; follow it.

## Stack
Vite 8, React 19, TypeScript 7, Tailwind CSS 4 (`@tailwindcss/vite`), React Router 8, date-fns 4, lucide-react 1, Vitest 5. Supabase comes in build step 7.

## Commands
- `npm run dev`: local dev server (http://localhost:5173)
- `npm run test`: unit tests (Vitest)
- `npm run test:e2e`: Playwright end-to-end tests (starts its own dev server on port 5180)
- `npm run typecheck`: TypeScript project build
- `npm run build`: production build into `dist/`
- CI (`.github/workflows/ci.yml`) runs typecheck, test and build on pushes to `main` and on pull requests.

## Layout
- `src/main.tsx`: router (`/`, `/office`, `/groomer`)
- `src/pages/`: dashboards
- `src/domain/`: queue, lock, urgency and permission rules, each with a `.test.ts`
- `src/data/`: the `DataStore` interface, the localStorage demo version and seed data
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
