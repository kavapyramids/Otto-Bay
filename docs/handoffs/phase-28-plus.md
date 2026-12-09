# Phase 28 plus handoff (starting brief for a fresh chat)

Written 8 Dec 2026 at the end of the chat that built Phases 24 to 27 and Phase 26; updated after Phase 26 went live, after Phase 28's second round, and on 9 Dec 2026 when Phase 28 went live. This file covers Phase 28 AND the phases after it. It is a living queue: see section C. Item 1 of section D is done (Phase 28, live 9 Dec 2026); item 4 (Phase 29) is in progress; the rest is not built.

## A. Start here
1. Read `docs/handoffs/loop-advisor-fable.md` (the advisor loop; its rules apply, its "The queue from here" part is history), then `docs/handoffs/session-notes.md` (top section "8 Dec 2026, end of the chat"), then this file, then `CLAUDE.md`.
2. **Phase 26 is merged (PR #50, `43bf297`) and live (8 Dec 2026). Nothing is left over from it.** Detail: `phase-26.md`, "Phase 26 done".
3. **Phase 28 is merged (PR #51, `8f6d6ea`) and live (9 Dec 2026). Nothing is left over from it.** Detail: `phase-28.md`, "Phase 28 done". **First job now: Phase 29** (item 4 below), which Karlos approved on 9 Dec 2026; it is planned and part built in `phase-29.md`.
4. Work is on the branch `phase-29` in the worktree `.claude/worktrees/phase-29` (cut from `main` at `8f6d6ea`), local only, no upstream and not pushed.

## B. How Karlos wants the work run
His words, 8 Dec 2026: "continue to act like an advisor, allocating tasks and jobs to different models based on the complexity of the task, where cheaper models handle easier and simple tasks and more expensive models handle more complex tasks. And you oversee and oversight every sub-agent. They come back to you with their work and you review it and only step in when you need to."

- **The main chat is advisor only.** It thinks, decides, slices the work, writes worker briefs, reviews what comes back and talks to Karlos. It does not edit code, run commands or read code itself.
- **Every sub-agent gets a model matched to the difficulty** (set `model` explicitly on every Agent call):
  - cheapest (`haiku`): read-only lookups, git state, trivial commands;
  - mid (`sonnet`): most building, the checks, docs, PRs, UI;
  - strongest (`opus`): migrations, row-level security, limits and locks, Edge Functions, sign-in code, security review, hard bugs, and every live step.
- **Reviewers after building:** a code reviewer every phase; a database and a security reviewer (strongest model) whenever the database or sign-in changes.
- **One committing worker per worktree.** Every worker loads the ponytail skill and never opens `.env.local` or `*.local.md`.
- **Plan first and wait for his go-ahead.** Stop and ask before every push, every PR, and each live step by name. A report or file is never his approval.
- **PRs merge when clean and green** (his standing words). A red `Vercel` check is expected: the free plan blocks git deploys of his commits.
- **One push and one PR per phase;** small fixes ride along. PRs open and merge in phase order.
- **Heavy checks (full unit run, end-to-end, pgTAP, the local database) run on the dev server, not the PC.** Ask him for the dev server's project folder.
- **Live steps go through the Supabase and Vercel connectors only,** never a CLI or the SQL editor. **No testing on the live site.**
- **Plain-English reports** to Karlos; NZ spelling; no em dashes.
- **After each phase is merged and live:** write its done note, update the session notes, `CHANGELOG.md` and this file, then ask him to compact or start fresh.

## C. This file is a living queue
It covers Phase 28 onwards. When a phase finishes, mark it done here (date, PR, what is live) and move to the next. Add anything new that comes up while building, with Karlos's words where he gave them. The proposed slicing into phases is the new chat's job; the suggested order is the order of section D.

## D. The queue, as Karlos decided it on 8 Dec 2026
Decided, except where marked "to confirm".

Order changed by Karlos on 8 Dec 2026: Phase 28 is item 1 (done and live 9 Dec 2026, `phase-28.md`); item 4 (the dev-server copy with a real database and working sign-in, a 'live-like' site to test on before anything goes to live) is next as Phase 29, ahead of items 2 and 3.

### 1. Map editor rework
**DONE: merged (PR #51, `8f6d6ea`, 8 Dec 2026) and live (9 Dec 2026).** Both migrations are applied (live versions `20261208103148` and `20261208134135`) and production is `dpl_3zcNP89oxe7n5JP6WzqEMVvbhf1k`. What was built, the checks, the reviews, the live steps and the rollback: `phase-28.md`.
His words: no "More" button, "show everything all at once so people can see it"; "zoom out, zoom in, scroll across the map and adjust everything"; "make each section smaller or bigger"; "make things draggable and move around, make it more dynamic. Instead of having all of these buttons"; "click and drag or touch and drag, touch and hold".
- Tapping an empty bay in the editor stays as it is now ("It looks good").
- Tapping an empty bay on the map pops up an option to add a car, listing all cars, because a car already in the yard may be moved there.
- Anyone who can edit the map can also rename bays and sections (his answer to manager-only bay renaming: "for the map anyone can edit it and put in the names as well").
- **Answered 8 Dec 2026** (full plan and decisions in `phase-28.md`): every role can edit the yard layout, sales included; the move arrows and steppers go; bay names are at most 10 characters and unique in a yard; "Add photo" stays on cars that have left the yard; a tap on an empty bay in the editor stays as now. Not answered, advisor's defaults: a dragged section snaps one bay at a time; on a phone the controls show when a section is selected.
- **Answered 8 Dec 2026 after his test (round two):** every role adds, moves, removes and sets the status of cars ("a salesperson should be able to add or move a car, just like the groomers and the admins and the managers"; this replaces the earlier "stays with groomers and the admin"); macrons are allowed in bay names; no limit on how a layout can change, with a quiet "Layout changes" section in History that every role can read ("everyone can see the history of the layout change, but that will be in its own section of history changes"); dragging pans past the yard's edge and a tap on empty space deselects.

### 2. Sign-in tidy
- Hide "Reset PIN" for someone with no PIN; it shows again once they set one (needs a database read).
- Daily cap, his words: "The daily caps for resetting a pin is once a day." Advisor's reading: one PIN reset per person per day. **To confirm:** the exact rule (per person? who is counted?) and whether the existing daily caps should also cover email and PIN sign-in and Change PIN.
- Remove the old setup-code and reset-PIN leftovers from the database, and `/reset-pin` and the old `forgot-pin` path if nothing needs them, "so it's clean and tidy". Strongest model; security and database reviews.
- Revoke `EXECUTE` on `save_yard_layout` from `service_role`: it was granted in the first migration (November) and is still there. (Added 9 Dec 2026.)
- If Karlos ever wants it: merge quick repeat layout saves by one person into one history entry, so the 200-per-yard layout history cap cannot be flushed by a burst of trivial saves. Not decided; only on his word. (Added 9 Dec 2026.)

### 3. Forgot password by email
Build it now: a "Forgot password" button on sign-in; the person types their work email and is emailed a reset. His words: "We won't send it to any email. We'll just have the button there." Advisor's reading: build and test the whole flow, but no real emails go out until a sending domain and email keys exist. **To confirm:** what the screen should say meanwhile. Same care as Phase 27: never reveal whether an email is known; rate limits.

### 4. A second test copy on the dev server, with a real database
**Phase 29: in progress (9 Dec 2026).** Branch `phase-29` (worktree `.claude/worktrees/phase-29`, cut from `main` at `8f6d6ea`; local only). The extra map edge space is built (`efb77a4`); the live-like copy is designed, not built. Plan, design, slices, decisions, limits and the questions still open for Karlos: `phase-29.md`.
His words: "2 types of site on the dev server, one with the demo site and one with the actual live site ... or the live configuration. I just want to be able to test the login on my dev server." Built as a live-like copy on the dev server's own local database stack, with sign-in working like live, made-up logins only, and no live data or secrets.
**Answered 9 Dec 2026** (full list and his words in `phase-29.md`): plain http first, https later; the copy follows the branch in progress; lockouts like live (3 tries) with a clear-lockouts command; a background service on the dev server for the sign-in functions is approved (nothing new installed without asking); reachable on the home network and on his phone through his private remote-access network; extra map edge space for both the Map and the editor. Still to confirm: the made-up logins (his answer about "everyone on the server as real users" is read as describing live) and whether the copy gets an admin login. The background service turned out to be unnecessary: the copy's functions run in the stack's own runtime (see the design in `phase-29.md`).

### 5. In-app banner for jobs the admin login sends
Carried from Phase 26: staff boards update and push says "Office", but there is no banner or chime. Needs a design that does not leak the admin's name.

### 6. Carried limits from Phase 26 (revisit when relevant)
- Phase 28 adds its own known limits (touch on real iPhones and iPads, a pinch not starting once a section is lifted, "Kai" and "Kāi" both allowed, "Office" layout changes showing their time to everyone, a car removal being a hard delete, deleted sections rebuilt by hand from the history, long names, old tabs): see "Known limits and things to check by hand" in `phase-28.md`.
- The "nobody named Office" rule can be dodged with invisible or look-alike characters.
- Staff can read ping times.
- The admin's name is hidden, not secret (ids stay readable in the database).
- A general manager cannot see admin actions on staff logins (Karlos chose "admin only", accepted risk).
- One end-to-end sign-in test in the map-zoom file ("a groomer lands on the Map after signing in") failed once and never reproduced.

### 7. Back burner (only on Karlos's word)
Native apps: the Phase 19 plan in `loop-phases-12-19.md`, on standby, followed by that file's "one last clean-up week".

### Karlos's own jobs (from the session notes)
- Ask people with the app open to reload once (Phase 28 build), and try naming a bay and the Layout changes section signed in on live. (Added 9 Dec 2026.)
- Set up managers on the Staff page (work email, temporary password); the managers then set up their staff. Two people sign in at the yard early so the yard's internet becomes trusted.
- Signed-in checks of Phase 25.
- Remove the leftover placeholder in the `job-photos` storage bucket in the dashboard, if wanted.
- Retire the old `groomers-bay.vercel.app` name (then update `TURNSTILE_HOSTNAMES` and the Turnstile widget).
- VAPID keys and Vault entries for push alerts; Resend keys (and a domain) if email is wanted.
- Confirm the Auth hook (`public.refuse_password_sign_in`) is still on in the dashboard.

### Open small questions (from the session notes)
- **Phase 28, answered 9 Dec 2026:** every role keeps all car permissions (add, move, remove, any status, including removing a car on a job in progress and marking a car Ready). **Free gaps between sections on the Map** (no squeezing, plus a one-off migration; costed at half a day to a day): still not built, and not asked for again; only on his word.
- **Phase 29, still open for Karlos:** see "Open for Karlos" in `phase-29.md` (image download, port exposure, login names, a reboot test, and where the map still feels stuck).
- **Answered 8 Dec 2026, Phase 28:** macrons in bay names (yes, allowed); a limit on how often a layout can be saved (no limit, his words: "there should be no limit to how a layout can be changed"); a "what changed" line in History (yes, a quiet "Layout changes" section for every role); who may add or move cars (every role).
- Answered 8 Dec 2026 (see item 1 and `phase-28.md`): the editor's empty-bay tap stays as now (selects the section and marks the bay); one bay per drag step is the advisor's default; "Add photo" stays on cars that have left the yard.
- Hide "Reset PIN" for someone with no PIN (item 2).
- Should the daily sign-in caps also cover email and PIN, and Change PIN (item 2)?

## E. Constraints that carry over
- **Migrations:** the next one is named after `20261217000000` (Phase 28's two migrations, `20261216000000_bay_names.sql` and `20261217000000_everyone_moves_cars.sql`, are live as versions `20261208103148` and `20261208134135`). Applied and merged migrations are frozen: never edit one, add a new one. Pure ASCII (use `chr()`); compare MD5 and byte count before applying; live stamps its own version, so note it for the rollback. Not written to be run twice.
- **Live steps:** Supabase and Vercel connectors only, each with Karlos's OK by name. **Never deploy `forgot-pin` between 03:55 and 06:00 UTC.** Never deploy `main` while it expects an unapplied migration. `supabase/config.toml` is local only: never push it to live. New functions get no execute rights by default; grant what each needs.
- **Where things stand (9 Dec 2026, after Phase 28 went live):** `main` at `8f6d6ea07fe6583c32f2554661fc6ebff6dece7c` (Phases 1 to 28); live functions `pin-sign-in` v11, `manage-staff` v18, `forgot-pin` v17, `send-alerts` v21 (unchanged); live has 40 migrations, the newest two being Phase 28's, as versions `20261208103148` (bay names) and `20261208134135` (everyone moves cars); production deployment `dpl_3zcNP89oxe7n5JP6WzqEMVvbhf1k` (rollback target `dpl_BS4pNewvy9qDZGtvDZXQHWEd7Lx5`, the Phase 26 deployment); live has no jobs and no cars, 9 staff and 17 history rows. The Vercel project is now called `ottobay`. Production is deployed by hand through the Vercel connector, as `kavapyramids`, git source `kavapyramids/Groomers-Bay`.
- **Privacy:** never open `.env.local` or `*.local.md`. No secrets, PINs, keys, server host names or addresses, real emails or dealership names in the repo, commits or PRs. First names only; made-up regos; NZ spelling; plain hyphens. "Demo site" means the separate pitch site. Own app, never framed as built for one client. Karlos's admin PIN is never written anywhere.
- **PR rules:** branch per phase, never on `main`; no attribution lines; PR title `PR #<n> - Phase <n>: <what it does>` (plain hyphen), set with `gh pr edit` once the number is known; the seven description sections from `CLAUDE.md`; a "Phase <n> done" note in the handoff.
