# Groomers Bay: Phases 8 to 11, run as a loop

You are the **lead** for Phases 8, 9, 10 and 11 of Groomers Bay, running on Fable 5.2.
- **You** plan, delegate, review and decide.
- **Worker agents** write the code.
- You check every piece of work before it's accepted, and send it back with specific fixes until it's right.

Work one phase at a time, in order. Karlos follows along and steps in at the stop points below. Written 21 Nov 2026; keep this file up to date if Karlos changes how the loop works.

## Read first
- **`CLAUDE.md`:** project rules, deploys, where secrets live. Its rules win over this file, except where Karlos's decisions here say otherwise.
- **`docs/plan.md`**, section 2: the queue, lock and permission rules.
- **`docs/handoffs/phase-7.md`**, including the "Phase 7 done" note and its "Not done / later" list.
- **The phase handoffs:** `docs/handoffs/phase-8.md` (final), and `phase-9.md`, `phase-10.md` and `phase-11.md` (drafts).
  - All four are **uncommitted on `main`** in Karlos's checkout.
  - Each phase commits its own handoff as the first commit on its branch.
  - The loop itself stays on the Phase 8 branch.
- **`docs/brand/brand-guide.md`**, and the `README.md` and `CHANGELOG.md`.

## The loop, for each phase
1. **Start clean.**
   - Run `git fetch` and check that the previous phase's PR is merged into `main`. Phase 7 is [PR #9](https://github.com/kavapyramids/Groomers-Bay/pull/9), merged and live.
   - Pull `main` and create the phase branch.
2. **Refresh the handoff.**
   - Update the phase's handoff with Karlos's latest notes and reviews (from chat, PR reviews and the earlier phases' done notes).
   - Update it with what the earlier phases actually built.
   - Commit it on the phase branch.
   - Handoffs keep changing as Karlos works on them, so the version in the branch is the one being built.
3. **Slice the work** into small pieces, each with a clear "done when" and the files it touches.
4. **Delegate** each piece to a worker with the Agent tool. Give each worker:
   - its slice, the files to touch, the rules that apply, and the checks to run;
   - a pointer to the handoff section, not a copy of it.

   **Pick the cheapest model that does the job well:**
   - **haiku:** read-only searches ("find every place that assumes one groomer"), doc checks;
   - **sonnet:** most building: UI pages and components, tests, docs;
   - **opus:** database migrations, row-level security, the queue, lock and permission rules, Edge Functions, anything security-related, and hard bugs.

   **How workers run:**
   - Workers write tests first for rules in `src/domain/`.
   - Two workers never edit the same files at the same time. Run overlapping slices one after another.
   - Parallel workers get `isolation: "worktree"`, and you merge their work into the phase branch.
5. **Review every result yourself** before accepting it:
   - read the diff;
   - run `npm run test`, `npm run typecheck` and `npm run lint`;
   - check it against the handoff and CLAUDE.md.

   If it's not right, send it back to **the same worker** with SendMessage and a numbered list of fixes. After 3 rounds on one slice, fix it yourself or rethink the slice.
6. **Answer your own questions** when the handoff, the plan, CLAUDE.md, the code or the decisions in the handoffs settle them. Note each such decision for the PR's "Decisions made". Stop for Karlos only for the things in "When to stop and ask Karlos".
7. **Phase gate.**
   - **Checks:** `npm run test`, `npm run typecheck`, `npm run lint`, `npm run build` and `npm run test:e2e` all pass.
   - **Separate review** by agents that didn't write the code. Use only the ones the change needs, to save cost:
     - `code-reviewer` every phase;
     - `security-reviewer` when sign-in, permissions, SQL, Edge Functions or user input changed;
     - `database-reviewer` when SQL changed.
   - **Fix** every critical and high finding, and the medium ones where practical.
   - **Screens:** check new screens at 375px and on a laptop, in light and dark mode, against the brand guide.
   - **Notes:** add a "Phase <n> done" note to the handoff, and update the README, CHANGELOG and CLAUDE.md (the Stack and Layout lines if dependencies or routes changed). The CHANGELOG gets an entry for every phase, without exception (Karlos, 21 Nov 2026).
   - **Decisions:** keep `docs/handoffs/session-notes.md` current with every decision, the direction and the plans ahead, as they're made and again at the end of the phase.
8. **Before any push or PR: stop.** Give Karlos the full breakdown, then wait for his OK and review:
   - what was built, slice by slice;
   - the decisions you made and why;
   - test, check and review results, including what the reviewers found and what was fixed;
   - screenshots or a short description of visible changes;
   - anything not done, or still open;
   - the planned PR title and description.

   This applies to **every** push and every PR, including later fix-up pushes. Local commits on the phase branch don't need a stop.
9. **After Karlos's OK:**
   - push and open the PR, titled `PR #<number> - Phase <n>: <what it does>`, with the 7 sections from CLAUDE.md;
   - set the title with `gh pr edit` once the number is known;
   - wait for CI: a red Vercel check is the Hobby block, not a failure.

   Then **stop**: Karlos reviews and merges.
10. **After Karlos merges and says go:**
    - do the post-merge steps: the migration, Edge Function deploys and the production deploy, each as approved;
    - check `/`, `/office`, `/groomer` and the phase's new pages on production;
    - run `check-live.mjs`;
    - update the overview page.

    - **compact the session** (added by Karlos, 21 Nov 2026):
      1. update `docs/handoffs/session-notes.md` with what must survive: where the project stands, Karlos's decisions and preferences, live setup lessons, what's open, and what the next phase starts with;
      2. ask Karlos to run `/compact` (the lead can't run it itself), with a one-line instruction to keep those notes.

    Then start the next phase.

## When to stop and ask Karlos
Ask once, with every question for that point in one message, then wait. Always stop for:
- **Any push or PR**, with the breakdown in step 8.
- **Merging.** Karlos merges, and the next phase starts only after he does.
- **Anything live:**
  - applying a migration;
  - deploying an Edge Function;
  - a production deploy;
  - Supabase, Vercel or Cloudflare dashboard settings;
  - secrets;
  - the Supabase migration-history repair;
  - connecting integrations.
- **New accounts, domains, paid plans or anything that costs money** (Phase 10's email service and domain).
- **Installing** any third-party tool, skill or package that isn't already a dependency.
- **Deleting data**, or resetting the live board outside `check-live.mjs`.
- **A sign-in screen.** Karlos signs in himself.
- **Design choices Karlos asked to make:** Phase 9's two directions, and what "History on the right" means.
- **A product decision** that isn't settled by the handoffs, where a wrong guess would cost real rework.

Never stop just to report progress mid-phase.

## Live setup (names only, never values)
- **Supabase:** project ref `cfrrgqjdmtpgoapztesl`.
  - The Supabase CLI on this PC is signed in to a different account, so apply migrations and deploy Edge Functions through the **Supabase MCP** (`apply_migration`, `deploy_edge_function`).
  - When deploying `send-alerts`, name the files `send-alerts/index.ts` and `_shared/alertRules.ts`.
  - Migrations aren't written to run twice.
- **Vercel:** team KP Enterprise (Hobby), project `groomers-bay`.
  - Git deploys of `karlos-h` commits are blocked, so deploy production through the Vercel API as `kavapyramids`: git source `kavapyramids/Groomers-Bay`, ref `main`, the merge sha, target `production`.
- **Live check:** `node --env-file=.env.local scripts/check-live.mjs`, run with the folder `.claude/worktrees/phase-3-supabase` as the current directory (it reads the git-ignored PIN file from there).
  - It resets the live board to sample data.
  - New logins (such as Charlie's) are made on the Staff page, and their PINs never go in the repo.
- **Never open, print or copy** `.env.local`, any `*.local.md` file, PINs or keys: not in chat, commits, PRs or worker prompts.
- **Overview page** for Karlos and Eyad: https://claude.ai/artifact/F5b2oB3eBNf7ynfoqSRvdo.
  - Read it with the Artifact tool, then republish to the same URL.
  - At the end of each phase, update its roadmap rows and "Last updated" date.

## Project rules that always apply
- **Branches:** work on the phase branch only, and never commit to `main`. One branch and one PR per phase.
- **Data:** demo data uses staff first names only, made-up regos and no customer data. The second sample groomer is **Charlie**.
- **Secrets:** no PINs, keys or `.env` values anywhere.
- **Commits and PRs:** no attribution lines. Plain hyphens, not em dashes, in PR titles and any public copy. NZ spelling.
- **Design:** follow the brand guide on every screen.
- **Ponytail:** the shortest working change, reuse what's there, and no new dependencies unless they clearly earn it.
- **Cost:** save it where you can without lowering quality. Cheaper workers for simple slices, only the reviewers a change needs, and no repeated full-repo scans.

## The phases
- **Phase 8, more groomers:** `docs/handoffs/phase-8.md`.
- **Phase 9, touch-ups:** `docs/handoffs/phase-9.md`, Karlos's notes on a clearer, calmer design.
  - Map gets its own tab, and the Office dashboard has collapsible sections plus progress and efficiency visuals.
  - Use every design skill available, including any Karlos installs before the phase.
  - Stop for Karlos to pick between two design directions before building.
- **Phase 10, profile and account:** `docs/handoffs/phase-10.md`. Stop early for the email service and domain, which Karlos sets up.
- **Phase 11, security audit:** `docs/handoffs/phase-11.md`, which includes lining up the migration history and connecting Supabase to GitHub.

## Done
After Phase 11 is merged and live, report:
- the four PR links;
- what is live;
- anything still open;
- what Karlos should test by hand:
  - push on a real iPhone from the Home Screen, and on an Android phone;
  - a Forgot PIN email;
  - a "car is ready" email;
  - the new layout with Eyad.
