# Handoff: Phase 28 (starting brief for the fresh chat)

Written 8 Dec 2026 at the end of the chat that built Phases 24 to 27. Nothing here is built. **The scope in section 3 is PROPOSED, not decided: Karlos has not said what Phase 28 is.**

## 1. Start here
1. Read `docs/handoffs/loop-advisor-fable.md` (the advisor loop: you are the advisor, workers do the work). Its "Where we are" and "The queue" parts are stale; its rules still apply.
2. Read `docs/handoffs/session-notes.md`, the top section "8 Dec 2026, end of the chat" (live state, open steps, standing rules, open questions).
3. Read this file, then `CLAUDE.md` at the repo root.
4. **First job: finish Phase 26's open steps** (the checklist in session notes; detail and rollback in `phase-26.md`). Ask Karlos before the push, the PR, the merge and each live step, by name. Do not start Phase 28 work until Phase 26 is merged and live and he has said what Phase 28 is.

## 2. Where things stand
- `main` is at `69e8894`: Phases 1 to 25 and 27 are merged and live. Phase 19 (native apps) is on standby.
- Phase 26 (Calendar month grid, admin actions shown as "Office" to staff, live board pings) is on `phase-26-calendar`, tip as `git log` shows, built and reviewed, not pushed. Its migration `20261215000000_admin_actions_hidden.sql` is not applied.
- Live: `pin-sign-in` v11, `manage-staff` v18, `forgot-pin` v16, `send-alerts` v20. Live has no jobs and no cars; 13 history rows, all real set-up.
- Karlos is setting up managers and staff through the Staff page this week.
- Rule since 8 Dec: no testing on the live site.

## 3. Proposed scope for Phase 28 (PROPOSED: Karlos confirms before any building)
No document names a Phase 28. `plan.md` is the original pitch plan and stops at the pitch; `loop-phases-12-19.md` ends at Phase 19; the session notes list later ideas but give none a phase number. Candidates, ranked by how much each helps the real rollout (my ranking, not Karlos's):

1. **Fixes from his map-editor testing** (session notes, "Open small questions"): empty-bay tap, arrow step size, Add photo on cars that have left. Small; waits for his answers. Likely rides with whatever else is chosen.
2. **Sign-in tidy** (session notes, small questions and "Later ideas"): hide "Reset PIN" for someone with no PIN (needs a database read); decide whether the daily caps should also cover email and PIN and Change PIN; drop the old setup-code objects, `/reset-pin` and `forgot-pin`'s leftovers. Needs the strongest model (sign-in, RLS).
3. **Forgot password by email** (`phase-27.md` section 23; session notes, "Later ideas"). Blocked: email needs a domain and Resend keys, which are Karlos's call (`session-notes.md`, "Emails are off").
4. **Manager-only bay renaming** (session notes, "Later ideas"). Small feature, no decision needed beyond who counts as manager.
5. **A full-database test copy on the dev server** (session notes, 8 Dec decisions). Offered, not agreed; ask before building. It would make "no testing on live" practical.
6. **In-app banner for jobs the admin sends** (Phase 26 limit: staff get no banner or chime for what the admin login does; push still goes out as "Office"). Small; needs a design that doesn't leak the admin's name.
7. **Phase 19, native apps** (`loop-phases-12-19.md`; on standby "until Karlos says"). Big; only on his word. The "one last clean-up week" after Phase 19 is in the same file.

Not a phase, but pending on Karlos: VAPID keys and Vault entries for push, Resend and a domain, retiring the old web address. Ask him which of 1 to 7 he wants (or something else) and write the plan in this file before building.

## 4. Constraints that carry over
- **Migrations:** the next one is named after `20261215000000`. Merged and applied migrations are frozen: never edit one, add a new one. Pure ASCII (use `chr()`); compare MD5 and byte count before applying; live stamps its own version, so note it for the rollback.
- **Live steps** go through the Supabase and Vercel connectors only, never a CLI or the SQL editor, each with Karlos's OK by name. Never deploy `forgot-pin` between 03:55 and 06:00 UTC. Never deploy `main` while it expects an unapplied migration. `supabase/config.toml` is local only.
- **No testing on live.** Test on the dev server's test copies. Heavy checks (full tests, e2e, local database) run on the dev server, not the PC; ask him for its project folder.
- **Work method:** you are the advisor; workers build; match model to difficulty (strongest for migrations, RLS, sign-in, Edge Functions, security and live steps); reviewers after building; one committing worker per worktree; every worker loads the ponytail skill. One branch, one push and one PR per phase, small fixes riding along. PR title `PR #<n> - Phase <n>: ...`, plain hyphen.
- **Privacy:** never open `.env.local` or `*.local.md`; no secrets, PINs, keys, server host names, real emails or dealership names in the repo, PRs or chat. First names only; made-up regos; NZ spelling; no em dashes. "Demo site" means the separate pitch site. Own app, never framed as built for one client.
- **After a phase is merged and live:** write its done note, update `CHANGELOG.md` and session notes, then ask Karlos to compact or start fresh.

## 5. First steps for the new chat
1. Read the three files above; run `git fetch` and confirm `main` is still `69e8894` and `phase-26-calendar` tip is as `git log` shows (brief a cheap worker; do not run commands yourself).
2. Tell Karlos in plain English where Phase 26 stands and ask: "Push the branch and open the PR?"
3. Walk the checklist (merge, migration, two function deploys, production deploy, signed-out checks), stopping for his OK at each.
4. Write "Phase 26 done" in `phase-26.md`; refresh session notes and the changelog.
5. Ask Karlos what Phase 28 is, showing the list in section 3 with one line each. Then plan, wait for his go-ahead, and update this file.
