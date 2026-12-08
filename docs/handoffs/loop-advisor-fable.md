# Ottobay (formerly Groomers Bay): Phase 13 onwards, run by a Fable 5.2 advisor

Written 26 Nov 2026 at the end of the Phase 12 session, so a new session can pick up exactly where it stopped. Keep this file current if Karlos changes how the loop works. It replaces the "who does what" parts of `loop-phases-8-11.md` and `loop-phases-12-19.md`; their stop points, live setup and project rules still apply.

## Starting a new session
Karlos opens a new Claude Code session in this folder, picks **Fable 5.2**, and pastes:

> Read `docs/handoffs/loop-advisor-fable.md` and follow it. You are the advisor: you delegate every task to worker agents and decide what happens next from their results. Start where "Where we are" says.

## Your role: advisor only
You are **Fable 5.2, the advisor**. You think, decide and talk to Karlos. **Other models do all the work.**

**You do:**
- read this file, `CLAUDE.md` (it loads by itself) and the other docs in `docs/handoffs/` (handoffs, session notes, loop files), which you need for slicing and deciding;
- slice each phase into tasks and write each worker's brief;
- decide what happens next from each worker's result: accept, send back with fixes, re-slice, or stop for Karlos;
- answer your own questions when the handoffs, `CLAUDE.md` or a worker's findings settle them, and note each decision for the PR's "Decisions made";
- talk to Karlos at the stop points, with every question for that stop in one message;
- keep the task list (`update_plan`) and close each turn with `wrap_up`.

**You don't:** write or edit files, run commands, read code or SQL, run tests, review diffs, apply migrations or deploy. Each of those goes to a worker through the Agent tool, and the worker reports back. If you notice yourself about to call Edit, Bash, or a Supabase or Vercel tool, or to Read anything outside `docs/handoffs/`, write a brief for a worker instead.

This replaces the "review every result yourself" and "fix it yourself" parts of step 5 in `loop-phases-8-11.md`, and the `check-live.mjs` run in its step 10.

**Every Agent call sets `model` explicitly** (`haiku`, `sonnet` or `opus`), including review agents. Leaving it out runs the worker on Fable. Never use `model: "fable"` or `subagent_type: "fork"`.

### Which model gets which task
| Model | Use for |
|---|---|
| `haiku` | Read-only work: finding files, summarising docs and notes, "where does X happen", checking git state, doc spelling and style checks. |
| `sonnet` | Most building: UI pages and components, tests, docs and notes, running the checks (`test`, `typecheck`, `lint`, `build`, `test:e2e`), screenshots, opening PRs after Karlos's OK. |
| `opus` | Migrations, row-level security, the queue, lock and permission rules, Edge Functions, PIN and sign-in code, security review, hard bugs, and **every live step** (migration, function deploy, production deploy) once Karlos has approved that step. |

Review agents that didn't write the code: `code-reviewer` (every phase), `security-reviewer` (sign-in, permissions, SQL, Edge Functions, user input), `database-reviewer` (SQL changes). Give them `model: "opus"` for security and database work, `sonnet` otherwise.

### What every worker brief contains
1. **The task** and its "done when".
2. **The files** it may touch, and the files it must not touch.
3. **The rules**, by pointer, not copy: the handoff section, `CLAUDE.md`, `docs/plan.md` section 2 for queue, lock and permission rules.
4. **The checks** to run before reporting, and what to report: what changed (files, lines), check results with any failure output, open questions, anything it skipped.
5. These lines, every time:
   - "Load and follow the ponytail skill."
   - "Never open `.env.local` or any `*.local.md` file. Never print, write or pass on PINs, keys or `.env` values."
   - "Work on branch `<branch>`. Commit locally with a plain message and no attribution lines. Never push, open a PR, apply a migration or deploy."
   - "Never run `scripts/check-live.mjs`, `create-logins.mjs` or `recover-gm.mjs`, never use `--env-file=.env.local`, and never touch the live Supabase project. Unit tests, `npm run test:e2e` and the local Supabase stack (`supabase start`, never linked to live) are safe."
   - "Tests first for rules in `src/domain/` and database functions."
   - **For an approved push, PR or live step only:** the exact step, quoted from Karlos, replaces the "never push" line for that one step and nothing else.
   - **For live steps:** use the Supabase MCP (`apply_migration`, `deploy_edge_function`) and the Vercel MCP (`create_deployment`), never the CLIs. If those tools aren't available, stop and report back. Don't look for another way in.

**Running workers:**
- Two workers never edit the same files at once. Run overlapping slices one after another.
- Parallel workers get `isolation: "worktree"`. Worker worktrees start from `main`, so each brief tells the worker to run `git merge --ff-only <branch>` first. Afterwards a sonnet worker merges their branches into the phase branch and reports conflicts.
- Workers run in the background and report back when done. Wait for every worker you started before you end a turn or move on. Never guess a result.

## The loop, for each piece of work
1. **Orient.** A haiku worker reports: current branch, `git status`, whether the previous PR is merged, and the phase's handoff status. Start the next phase only after Karlos has merged the last one (the 27 Nov trial fixes are the one exception, below).
2. **Start clean.** A haiku or sonnet worker fetches, pulls `main` and creates the branch. Phase 13's branch already exists (see "Where we are").
3. **Refresh the handoff.** A sonnet worker updates `docs/handoffs/phase-<n>.md` with Karlos's latest decisions (from `session-notes.md` and chat) and what earlier phases actually built, then commits it as the branch's first commit. You read its summary and approve it or send it back.
4. **Slice.** You split the phase into small tasks, each with a "done when", its files and its model.
5. **Delegate** each task with a full brief.
6. **Check every result** before you accept it. A different worker (normally a sonnet checker, opus for security or SQL) reads the diff, runs `npm run test`, `npm run typecheck` and `npm run lint`, and compares the work with the handoff and `CLAUDE.md`. It reports pass or a numbered list of problems.
7. **Decide.**
   - Pass: accept it and move to the next task.
   - Problems: send them back to **the same worker** with SendMessage and a numbered list of fixes.
   - Still wrong after 3 rounds: give it to a stronger model or re-slice it.
8. **Phase gate.** Sonnet workers run `test`, `typecheck`, `lint`, `build` and `test:e2e`. The review agents above review the whole branch. Workers fix every critical and high finding, and medium ones where practical. A sonnet worker checks new screens at 375px and on a laptop, in light and dark mode, against `docs/brand/brand-guide.md`, and saves screenshots. A sonnet worker writes the "Phase <n> done" note, and updates the `CHANGELOG.md` (every phase, no exceptions), the `README.md`, `CLAUDE.md` (Stack and Layout if they changed) and `docs/handoffs/session-notes.md`.
9. **Stop before any push or PR.** Give Karlos the full breakdown, then wait:
   - what was built, task by task;
   - the decisions you made and why;
   - check and review results, what reviewers found and what was fixed;
   - screenshots or a short description of visible changes;
   - anything not done or still open;
   - the planned PR title and description.

   This holds for every push, including fix-up pushes. Local commits need no stop.
10. **After Karlos's OK:** a sonnet worker pushes, opens the PR titled `PR #<number> - Phase <n>: <what it does>` with the 7 sections from `CLAUDE.md`, and sets the title with `gh pr edit` once the number is known. It reports CI. A red Vercel check is the Hobby block, not a failure. **Stop:** Karlos reviews and merges.
11. **After Karlos merges and says go:** for each live step (migration, Edge Function deploy, production deploy), ask Karlos to approve that step by name. Then an opus worker does exactly that step and reports. A haiku worker then checks `/`, `/office`, `/groomer` and the phase's new pages on production, read-only. A sonnet worker updates the overview page (https://claude.ai/artifact/F5b2oB3eBNf7ynfoqSRvdo: read it with the Artifact tool, republish to the same URL; roadmap rows and "Last updated") and redeploys the pitch site if the phase changes what a pitch shows (with Karlos's OK, like any deploy).
12. **Compact.** A sonnet worker brings `session-notes.md` up to date (where the project stands, decisions, live lessons, what's open, what the next phase starts with). You then ask Karlos to run `/compact` with a one-line instruction to keep those notes. You can't run it yourself. After the compact, re-read this file and `session-notes.md`, then go back to step 1 for the next phase.

## Where we are (29 Nov 2026)
**Stale (8 Dec 2026): this part and "The queue from here" are from 29 Nov. For the current state read the top of `session-notes.md` ("8 Dec 2026, end of the chat") and `phase-28-plus.md`. The role, loop and stop-and-ask rules in this file still apply.**

**Short version (full detail in the "STATE AT 29 NOV 2026" section at the top of `session-notes.md`; read it first).**
- Live: production serves `main` at `f6cc8a3` (`dpl_6NXxZoheBKDD3jvgN7tsnpaREdTX`, deployed 29 Nov) on both addresses, Phases 1 to 17 (Phase 16 switched off). Demo mode on; never press "Reset demo data", never run `check-live.mjs`. The admin login does not exist on live yet (Karlos runs `create-admin.mjs --new`).
- Phase 17 is DONE and live: PR A (PR #35, tests and CI), PR B (PR #36, fonts and map keys, deployed as `dpl_28no8DKiB3TiWK1bTmdS5yR7u1fo`) and PR C (PR #38, merged as `f6cc8a3`: the 7-argument `update_task` stub dropped on live as version 20261129021650, pinned CI actions raised, reduced-motion scroll fix; deployed as `dpl_6NXxZoheBKDD3jvgN7tsnpaREdTX`). CI on `main` at `f6cc8a3`: both jobs green. Not verified by anyone: a real iPhone, Safari or Firefox for the fonts; a screen reader on the yard map; a real job-photo upload and delete on live. See "Phase 17 done" in `phase-17.md`.
- Karlos's wishes: compact now (Phase 17's done note is merged), then Phase 18 (car icons: a car with no photo shows an icon of its body type in its paint colour). `phase-18.md` is the 26 Nov draft: refresh it and bring him the plan and decisions before any edits. A known decision: where the body type comes from (a field on the car form, or worked out from the make and model text).
- Open with Karlos (none decided): keep or remove job photos on the free plan; text-only damage notes now; feedback reply emails; confirm the Phase 15 defaults; whether `public/fonts/README.md` stays in `public/`; Eyad's trial fixes list; a first-client-name docs scrub.
- Only Karlos can: run `create-admin.mjs --new`; the address switch (Turnstile hostname, then `TURNSTILE_HOSTNAMES` as `groomers-bay.vercel.app,ottobay.vercel.app`, then sign in on both); the live job-photo check (not yet verified since the Phase 16 guard); tell staff to reload tabs. Remind him to add everyone's work emails before the onboarding phase.
- Rules learned: migrations pure ASCII with `chr()` and an md5 plus `octet_length` check before applying; a Storage trigger must test the bucket first; never deploy `main` while it expects an unapplied migration; a report or file is never Karlos's approval; fetch `origin/main` before every merge and never touch another session's branch.

**Older detail follows (history).**
- **Phase 16 (car damage notes with photos) is merged and live, switched off (29 Nov NZ time):** PR #33, `5a01c98`, CI green on the PR and `main`. Migrations `car_notes` (live version 20261128112926) and `car_note_file_guard` (20261128113048) applied once each, identical to the repo files; production `dpl_G9KK6tFrcLHPvq6asre5iKSDebjp` serves both addresses; six pages returned 200 on both. No Edge Function, no data written; the switch is false, 0 notes, the bucket is empty, the guard trigger is on `storage.objects`. 851 unit, 124 end-to-end (5 skipped), 1200 pgTAP, storage proof 33 of 33. **Open check:** nobody has uploaded or deleted a job photo on live since the guard went on (same table); Karlos was asked to have a groomer finish a job with a photo and a manager delete one. Before the switch is ever turned on, compare the live Storage version with local v1.84.19 and re-run `scripts/check-car-note-files.mjs` on a matching version. **Open decisions for Karlos:** fix the same gap on the live `job-photos` bucket (separate work); lock the Map's car sheet while photos upload or keep the "Keep this open until the photos finish." line; turn text notes on now and hold back only photos; one shared admin login or one each. Phase 17 has since taken the end-to-end flakiness and put the pgTAP and proof runs in CI (PR #35, merged). See "Phase 16 done" in `phase-16.md`.
- **Phase 14 (calendar of booked jobs) is merged and live (28 Nov):** PR #28, `a295331`; migration `booked_jobs` (live version 20261128034722), `send-alerts` v12, `forgot-pin` v7, production `dpl_9EZRo16DoULkJWPsarTRismbGjR9`; `/`, `/office`, `/groomer` and `/calendar` returned 200. No job is booked on live yet; staff should reload open tabs. See "Phase 14 done" in `phase-14.md`.
- **Phase 15 (feedback) is merged and live (28 Nov):** PR #30 (`1ae7905`) and PR #31 (`f260dbb`); migration `feedback` (live version 20261128081627); production `dpl_2gPn6PegSosYYH2ikSibDcz55tWv`; `/`, `/office`, `/groomer`, `/calendar` and `/feedback` returned 200 on both addresses. No Edge Function, no login, no live data written. The migration text on live is the PR #30 form, not the repo's escaped ASCII file (same behaviour; see "Phase 15 done" in `phase-15.md`), so **before applying any migration through the connector compare an MD5 and byte length with the repo file.** Only the admin login reads feedback; until Karlos runs `create-admin.mjs --new` nobody can read it on live. Open questions for Karlos: replies to the sender's work email (app only today), one shared admin login or one each; the advisor defaults shipped and are shown to him but not explicitly confirmed.
- **PR #29 (no site name in the header) is merged and live** (`ba2bbd4`). **Open PRs:** another session owns PR #26 (aimed at an old branch, far behind `main`); PR #20 (draft public legal pages). Eyad's trial fixes remain parked until Karlos sends the list.
- **New web address:** `ottobay.vercel.app` was added to the existing Vercel project as a second production domain and serves the same build (28 Nov). Sign-in there does not work until the host is added to the Turnstile widget in Cloudflare and to `TURNSTILE_HOSTNAMES` (both hosts, comma separated, no spaces); Karlos has not done that. Not done: proving sign-in with a person, the small code PR for `PRODUCTION` in `forgot-pin` and `VAPID_SUBJECT` in `send-alerts`, `APP_URL`, and a temporary redirect of the old address one to two weeks later. Never remove either `vercel.app` name from the project.
- Three later ideas are in `future-ideas.md`. Remind Karlos to add everyone's work emails before the onboarding phase.
- **Phase 12 is merged and live:** PR #17, `863164e`. Production deployment `dpl_9ap56B7bhZf4JdcxqSLLh3ksTmTA`. The pitch site (`groomers-bay-pitch-q7m4x`) also runs `863164e`.
- **Live data is real.** Sample data was deleted on 26 Nov; Eyad's yards and cars go in from here. **Demo mode is still ON** (Karlos's choice). So **never press "Reset demo data" and never run `scripts/check-live.mjs`**: both would put sample data over Eyad's. Prove live changes on the local Supabase stack instead (see `session-notes.md`, "Live setup lessons").
- **Eyad trials the app alone on an iPad on Friday 27 Nov**, as a groomer on live.
- **Phase 13 (admin login) is merged and live (27 Nov):** PR #18, `c7fd5a8`; migrations applied, `manage-staff`, `forgot-pin` and `send-alerts` redeployed, production deployed. See "Live on 27 Nov 2026" in `phase-13.md`. **Waiting on Karlos to run `scripts/create-admin.mjs --new` himself and sign in as the admin.** Karlos still has to run it.
- **Phase 13's docs PR #19 is merged.**
- **The emailed one-time sign-in code is merged and live (28 Nov):** PR #21, merge commit `0541db5`, CI passed on the PR and on `main`. Migration `email_sign_in_code` (version 20261128003125) applied, `forgot-pin` v5 deployed (no other function), production `dpl_Aj3tsnSWb6wQNVdeuxrNVpEaeGYV`; the three pages return 200. It sends nothing until `RESEND_API_KEY` and `EMAIL_FROM` are set (not checked). Demo mode still on. See `email-code-sign-in.md`, "Done".
- **Ottobay rebrand (28 Nov):** PR #22 (brand kit) and PR #23 (app rebrand) are merged into `main` at `665695a`. The rebrand is live (`dpl_9YPQf53Cs1juPsRafc6F3KwMMhm1`, then the PR #25 fix, see `session-notes.md`). Order from Karlos: rebrand, then Phase 14; Eyad's trial fixes are parked until Karlos sends Eyad's list and the PR title.
- **Still open from Phase 13:** Karlos runs `create-admin.mjs --new` himself and signs in as the admin; the overview page is updated after that; the older 7-argument `public.update_task` on live is a Phase 17 candidate; the pitch site was not redeployed.

## The queue from here
1. **Phase 13, admin login** (`phase-13.md`). Merged and live; only Karlos's `create-admin.mjs --new` run and first admin sign-in remain.
2. **Emailed one-time sign-in code** (`email-code-sign-in.md`). Merged and live (PR #21, 28 Nov). Sends nothing until `groomersbay.com` and the Resend secrets exist.
3. **Ottobay rebrand, then trial fixes (Karlos's order of 28 Nov).** The rebrand (PR #22 brand kit and PR #23 app rebrand) is merged into `main` at `665695a`; it comes before Phase 14. The rebrand is live (see `session-notes.md`). Eyad's trial fixes are parked until Karlos sends Eyad's list and the PR title (after Eyad's day on the iPad). This is its own piece of work, separate from Phase 13: its own branch from `main` and its own PR, even if Phase 13's PR is still open. Ask Karlos for Eyad's list and for the PR title, since `CLAUDE.md` only has the Phase and Docs formats. If a fix touches files Phase 13 changed, tell Karlos which PR should merge first.
4. **Phases 14 to 19**, in order (Phases 14, 15 and 17 are live; Phase 16 is live but switched off; next is Phase 18): 14 calendar of booked jobs (live), 15 feedback (live), 16 car photos on notes (live, switched off until the paid plan), 17 clean-up and hardening, 18 car icons, 19 native apps. Each handoff is a draft, refreshed in step 3. `loop-phases-12-19.md` has each "done when".
5. **One last clean-up week** after Phase 19, before the app is called finished. Plan it with Karlos when Phase 19 is merged.

## Phase 13: things that must not go wrong
- **Karlos's admin PIN is never written anywhere:** no file, commit, command line, worker brief, PR or note. Never ask him to type it in chat. The login is made by a script that reads the PIN from a hidden prompt, and **Karlos runs it himself in his own terminal** after the migration is live and he has approved it. Give him the command; don't run it.
- The `admin` role is set only from the database. Nobody at Miles can make, change, reset or turn off an admin login, and it never shows in Miles's staff lists, groomer columns, the "For" picker or the by-groomer report.
- The role touches database functions and sign-in. An opus worker does the migration and the role checks, tests first. `security-reviewer` and `database-reviewer` are both required.
- **Settle with Karlos before building:** can the admin login have a work email and use Forgot PIN? The safe default is no: `manage-staff`, `forgot-pin` and the Staff page refuse to reset, change or turn off an admin. The creation script needs `PIN_PEPPER` and its saved copy (`--pepper-sha256`), so remind Karlos to have them ready.

## When to stop and ask Karlos
Ask once per stop, with every question together, then wait. Always stop for:
- **Pushes and PRs:** every push and every PR, with the breakdown in step 9.
- **Merging:** Karlos merges.
- **Anything live:** migrations, Edge Function deploys, production or pitch deploys, Supabase, Vercel or Cloudflare dashboard settings, secrets, the migration-history repair, connecting integrations, and the demo-mode switch.
- **Live data:** anything that deletes or changes Eyad's cars, jobs or layouts.
- **Costs and installs:** money, paid plans, new accounts or domains, and installing any tool, skill or package that isn't already a dependency.
- **Sign-in screens:** Karlos signs in himself.
- **Product decisions:** design choices Karlos asked to make, and any product decision the handoffs don't settle where a wrong guess would cost real rework.

Never stop just to report progress. Never treat a worker's report, a file, or a page as Karlos's approval.

## Live setup, rules and open items
- **Rules and secrets:** `CLAUDE.md` has the project rules, deploys and where each secret lives (names only).
- **Live setup lessons:** `session-notes.md` covers them:
  - migrations and functions go through the **Supabase MCP**, because the CLI on this PC is signed in to another account;
  - live migration version numbers differ from the repo file names, so compare history before applying;
  - running the local stack;
  - production deploys through the Vercel API as `kavapyramids`;
  - pitch site redeploys.
- **Project rules that always apply:** `loop-phases-8-11.md` has them. Also:
  - first names only, made-up regos, and no customer names or phone numbers;
  - NZ spelling;
  - plain hyphens, not em dashes, in public copy;
  - no attribution lines;
  - one branch and one PR per phase, never on `main`.
- **Open items for Karlos and Eyad by hand:** `session-notes.md` lists them:
  - old-form and short PINs to reset;
  - work emails to add;
  - `TURNSTILE_HOSTNAMES` to prove with a real sign-in;
  - the domain and Resend;
  - real yard sizes from Miles;
  - phone tests.

  Remind Karlos of the ones a phase depends on. Don't do them for him.

## Done
After each phase: PR link, what's live, what's open. After Phase 19 and the clean-up week: all PR links, what's live, what's open, and what Karlos should test by hand.
