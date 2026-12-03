# Handoff: Phase 23 (clean-up)

**Status: PLAN ONLY (written 3 Dec 2026 on branch `phase-23-cleanup`, cut from `docs-phases-20-22` at `170f6a9`, so that unpushed docs commit rides along in this phase's PR). Nothing below has been built. Every edit, migration, deploy and live step waits for Karlos's go-ahead, by name.** Loop rules: `loop-advisor-fable.md`. The order Karlos set on 2 Dec: Phase 23 (this), then Phase 19 (native apps) last.

## Goal
Close the small debts found during the go-lives of Phases 12 to 22, so the base is honest before the native apps: types that match the database, repo migrations that match live, the Supabase CLI on v3, the old address gone from code, nothing private served from `public/`, and the open product questions answered.

**Done when:** every item below is done or consciously deferred with a reason, and CI (typecheck, lint, test, build, e2e, and the `database` job) is green on the new CLI.

## Constraint for this phase: no Docker on this PC
Docker is gone from this Windows PC (the older alert-settings notes already say Docker here was a remote engine, the dev server). Karlos now develops against a remote dev server whose details we do not have yet. So:
- Nothing here may run `supabase start`, `supabase test db`, `scripts/check-claim-race.mjs` or `scripts/check-car-note-files.mjs` on this PC.
- Every item marked **needs the dev server** waits until Karlos gives us the server (how to reach it, whether Docker is there, and whether the Supabase CLI runs on it or on this PC against it).
- GitHub Actions' `database` job is the one place the stack runs today with no dev server. It is the fallback proof for anything that only needs "the stack starts and the tests pass", at the cost of one push per try (so a push, which needs Karlos's OK).
- Without a dev server, the live project must not be used as a test bed. Read-only SQL on live is fine with Karlos's OK by name; writes are not.

## What this plan found already done
- **`PRODUCTION` in `supabase/functions/forgot-pin/index.ts` line 33 and `VAPID_SUBJECT` in `supabase/functions/send-alerts/index.ts` line 49 are already `https://ottobay.vercel.app`.** Changed in Phase 20 (commit `aa43156`, PR #43) and live since 1 to 2 Dec (`send-alerts` v17, `forgot-pin` v12, both redeployed again in Phase 22 as v18 and v13). The queued follow-up 3 in `session-notes.md` is therefore finished apart from `APP_URL` (see item 5). No code change needed for those two constants.

---

## Item 1: `src/data/database.types.ts` is a hand-kept subset

**What is wrong today.**
- The file is 645 lines. Its header (lines 1 to 2) says "Generated ... trimmed to the Database type the client uses. Do not edit by hand: regenerate after each migration." but Phase 22 edited it by hand (`alert-settings.md`, "Decisions": "`database.types.ts` was edited by hand ... Regenerate after the migration is applied").
- Tables in the file (lines 18 to 445): `alert_settings`, `cars`, `sections`, `task_photos`, `slots`, `push_subscriptions`, `staff`, `staff_emails`, `task_log`, `tasks`, `yards`. **Missing tables, all present in migrations:** `car_notes` and `car_note_photos` (`20261207000000_car_notes.sql` lines 68 and 81), `feedback` and `feedback_replies` (`20261206000000_feedback.sql` lines 17 and 34).
- `Views` (line 445) is empty. Functions (line 462 on): the file has the app's own RPCs. **Missing functions that exist in migrations (public schema):** `pin_change_check`, `pin_in_use`, `pin_reset_request`, `pin_reset_use`, `pin_sign_in`, `sign_in_code_request`, `sign_in_code_use`, `sign_in_list`, `refuse_password_sign_in`. Several are service-role or hook only (the app never calls them), which is why a hand-kept subset leaves them out; the generator would list them. (Checked by comparing the `create ... public.<name>` statements in `supabase/migrations/*.sql` with the keys in the file; the list may be off by a name that is only a trigger or helper. The dev-server run in the proposed change settles it.)
- **One `update_task`, live has two.** The file has a single `update_task` (lines 587 to 600, 9 arguments, with `p_expected_edited_at`, `p_assigned_to`, `p_done_by` and so on). Live and the repo (after `20261208000000_drop_old_update_task.sql`) keep the 8-argument wrapper (an open tab on an older app, and the admin pgTAP checks call it) beside the 9-argument one (`20261205000000_booked_jobs.sql` lines 74 and 111). The generator emits both as overloads; the hand file lists only one. This is harmless to the app, which sends 9 arguments (`updateTaskArgs` in `src/data/rows.ts`), but the file is not a faithful picture.
- Four files import the type: `src/data/backend.ts`, `feedbackRows.ts`, `rows.ts`, `supabaseStore.ts`. A fuller file must still typecheck there, and `Json`-typed returns of the missing functions must not change any call site (they are not called).

**Proposed change.**
1. Regenerate the whole file with the generator and commit its output unedited, replacing the "trimmed" header with one line saying how to regenerate it. Do not hand-trim.
2. Two ways to get the generator's output; the first is preferred because it needs no live access at all:
   - **From the migrations, on a throwaway local stack:** `supabase start`, then `supabase gen types typescript --local` (on CLI v3 the no-flag form is local; on v2 `--local` is needed). Needs the dev server.
   - **From live:** the Supabase MCP `generate_typescript_types` for the live project (read-only, but it is the live project, so it needs Karlos's OK by name). Use it only as a cross-check (see item 2), because live and the repo differ slightly.
3. Fix whatever typecheck complains about in the four importing files (expected: nothing, or a few `Row` types that gain optional columns).
4. Add a small section in `CLAUDE.md` ("Regenerating the types") with the exact command.

**How CI could keep it honest.** Add one step to the existing `database` job, after `supabase start` and before the tests: `supabase gen types typescript --local > /tmp/types.ts` (v3 default; v2 would need `--local`), then `diff /tmp/types.ts src/data/database.types.ts`, failing on any difference. This only works once the committed file is the generator's untouched output (hence step 1 above). It also needs the generator to be stable between CLI patch releases: pin the CLI exactly (item 3) and expect a regeneration commit whenever the pin moves. Risk to check on the first run: the CI stack is started with `-x ... postgres-meta`, and `gen types` may need postgres-meta; if it does, drop `postgres-meta` from the exclude list for that job (costs a few seconds). Unverified here, needs a real run.

**How it will be proved.** `npm run typecheck`, `npm run lint`, `npm run test`, `npm run build` all clean on the regenerated file; the new CI diff step passes on the PR and fails when a deliberate one-line change is made to the file (try it once on a scratch push, then revert).

**Needs the dev server:** yes for the preferred route (a local stack to generate from). The fallback is the `database` job itself: add the step with a temporary `cat` of the output and copy it from the Actions log, which works with no dev server but takes a push.
**Needs a live step:** no (the MCP cross-check is read-only and optional; ask Karlos by name if used).

**Done (3 Dec 2026).** Generated on the dev server with CLI 3.5.0, local stack with `postgres-meta` still excluded (the generator did not need it). `supabase gen types typescript` with no flags targets the local stack on v3 and was byte-identical between runs. The committed file is that output byte for byte: 648 lines, LF, starts with a blank line, trailing spaces kept (SHA-256 `a84a165ecd4bfd94b15704df50d62c99203215b59305633fa293fcba1a48ca4a`, checked with `git show HEAD:src/data/database.types.ts | sha256sum`). No `.gitattributes` was needed: the blob is LF already. It brought in `car_notes`, `car_note_photos`, `feedback`, `feedback_replies`, both `update_task` overloads and the PIN and sign-in functions. Typecheck gave five errors, all in tests, fixed in app code and not in the generated file: `feedbackRows.ts` widens `kind`, `created_at` and `sender_name` of a `feedback_items` row to nullable (anonymous feedback has no sender or time; kind is null when not picked), and `rows.ts` points `updateTaskArgs` at the 9-argument overload with `Extract<..., { p_scheduled_for: unknown }>`. No runtime change. CI's `database` job now runs `supabase gen types typescript` and `diff -u` against the committed file after `supabase start`. Not yet run on GitHub (needs a push).

---

## Item 2: Six live migrations differ (first thought to be seven) from the repo files; line-by-line check of `audit_hardening`

**What is wrong today.**
- `session-notes.md` (2 Dec, "Found during the go-live") says seven older migrations on live differ from the repo files "in small ways: trailing newlines, stripped header comments, `feedback` applied from before the ASCII commit, and `gm_manages_managers` applied only in part on purpose." It does not name all seven, and the live `audit_hardening` copy "looks comment-stripped" (1 Dec list). So the first job is to **name the seven**.
- Repo side: 33 migration files in `supabase/migrations/` (`20261121000000_schema.sql` to `20261210000000_alert_settings.sql`). `20261201000000_audit_hardening.sql` is 603 lines and 35,870 bytes in the working tree. Live records each applied migration under its own version (for example `20261202072705` for `alert_settings`, `20261130210459` for `car_body_type`), not the file's name, so live history cannot be matched to files by version; it has to be matched by name and by content.
- **Line endings trap for the fingerprint check.** On this Windows PC `git ls-files --eol` shows all 33 migration files as `i/lf w/crlf` (LF in git, CRLF in the working tree). Every earlier fingerprint in the handoffs (for example `36c99cf3936d469c5bcc3a0ad216e8fe`, 588 or 595 bytes) was taken from `git show HEAD:<file>`, not the working copy. The working-tree `20261208000000_drop_old_update_task.sql` is 595 bytes (CRLF) against 588 in git (LF). Any worker must hash `git show HEAD:supabase/migrations/<file>`, never the checked-out file, or every comparison will "differ" by line endings alone. There is no `.gitattributes` in the repo; adding `* text=auto eol=lf` is a possible tidy but is a separate decision (it would rewrite the working tree, not git history).
- Migrations must be pure ASCII (the release tool altered non-ASCII text; `session-notes.md` line 115), and the apply path compares `md5` and `octet_length` of the exact text sent.

**Proposed check (a later opus worker, read-only on live, Karlos's OK by name for the live reads).**
1. For each of the 33 repo files, compute from git (`git show HEAD:...`): MD5, byte length, line count, and a normalised form (strip `--` comment lines and blank lines, collapse trailing whitespace).
2. On live, read what the database actually holds, read-only: `select version, name, statements from supabase_migrations.schema_migrations order by version;` (the `statements` array is the text applied, if the table is populated that way on this project; if not, the MCP `list_migrations` gives names and versions only, in which case compare behaviour instead, step 4). Do not write anything and do not use `apply_migration`.
3. Compare per migration: exact text, then normalised text (comments and blank lines removed), then report one of: identical, differs only in whitespace or trailing newline, differs only in comments, differs in statements. Expect the seven to fall in the first three groups, except `gm_manages_managers` (applied in part on purpose; the missing part must be named) and `feedback` (applied before the ASCII commit, so some non-ASCII characters differ).
4. For `audit_hardening` specifically (the one that changes security), do the **line-by-line** check on normalised statements, not a size check: every `create`, `alter`, `grant`, `revoke`, `policy`, trigger and function body in the repo file must appear on live in the same order and with the same text, and nothing extra. Back it with a behavioural fingerprint that does not depend on the stored text: for the functions the migration touches (`pg_get_functiondef`), the grants (`information_schema.routine_privileges`, `table_privileges`), policies (`pg_policies`), and triggers (`pg_trigger`), hash each definition on live and on a database built from the repo files, and compare. The 1 Dec release note says this was already done once ("live's functions, grants, policies and columns match a database built from the repo, by fingerprint"), so this redo is a re-confirmation plus the textual diff the earlier note left open.
5. Output: a table in this file (or `phase-23.md`'s done note) of all 33 migrations with a verdict, and a list of repo-file edits that would make the repo match live (comments only, trailing newline) or live-side repairs (none expected). **Do not edit migration files that live has already applied** unless the difference is a comment or whitespace and Karlos agrees; otherwise leave the repo as the source of truth and record the difference as known. A migration-history repair stays out of scope (deferred in Phase 17, "a separate supervised decision").

**How it will be proved.** The comparison table itself, with the hashes. The check is read-only and repeatable.

**Needs the dev server:** only for the "database built from the repo" half of the fingerprint comparison (it needs a local database from the migrations). The textual half needs only git and live read-only SQL. If the dev server is not ready, do the textual half first.
**Needs a live step:** read-only SQL on live, with Karlos's OK by name ("read-only comparison of the live migration history"). No writes.

**Result (3 Dec 2026, read-only on live, approved by Karlos).**
- Live has 33 migrations and the repo 33 files; names match one for one. Versions all differ because live records the apply time; match by name.
- Two pairs were applied in a different order on live (`yard_layouts` before `stale_edit_guard`; `more_groomers` before `gm_manages_managers`); the end state is the same.
- 27 of 33 are byte-identical (MD5 and length, repo text from `git show HEAD:`).
- **Six, not seven,** differ, and none in behaviour:
  - `realtime_log_only`, `staff_management`, `push_alerts`: trailing newline missing on live.
  - `audit_hardening`: live is the repo file minus 96 comment lines, one blank line and the trailing newline. All 506 live lines appear in the repo in order, with no replaced or deleted line, so no statement differs.
  - `feedback`: repo lines 84 to 85 of `private.clean_feedback_text` write 24 characters as `\uXXXX` escapes; live has them literally. Equivalent to the regex engine.
  - `gm_manages_managers`: the known partial apply. Live lacks repo lines 11 to 38 (`private.check_staff_change`), which `more_groomers` supersedes.
  - `drop_old_update_task` now matches exactly.
- The bodies of all 83 functions in `public` and `private` on live match the repo's last definition of each (except the equivalent `clean_feedback_text` case).
- **Not checked:** grants and default privileges, RLS policies, triggers, indexes, column definitions, function attributes, the dashboard hook switch, and a fingerprint against a database built from the repo (needs the dev server).
- **Decision:** no repo file is edited and no live repair is needed; the differences are recorded as known.
- **Dev server facts for this phase** (from a read-only inventory, 3 Dec): the server has Docker and Node; it has no Supabase CLI, no Playwright browsers and no copy of this repo yet.

---

## Item 3: Supabase CLI 2.122.0 to v3

**Where the version is pinned today (all of them).**
- `.github/workflows/ci.yml` line 44: `supabase/setup-cli@689adcfb80d947100a1eab127289b97d1fb07b13 # v3.2.0` and line 46: `version: 2.122.0` (the `database` job only; the `check` job does not use the CLI). The comment above it (lines 41 to 43) says the CLI decides which Storage and Postgres images start and to "raise it on purpose, then re-run the proof".
- `CLAUDE.md` line 45: "CLI pinned to 2.122.0".
- `CHANGELOG.md` lines 61 and 70, and `docs/handoffs/session-notes.md` lines 39 and 78, `phase-10.md`, `phase-17.md`, `phase-18.md`: history and notes that name 2.122.0 (leave them as history, but update the live ones: `CLAUDE.md` and the comment in `ci.yml`).
- `scripts/check-car-note-files.mjs` (header comment, lines 1 to 40) was written against Storage `v1.84.19` and Postgres `17.11.0.006`, which 2.122.0 starts; it says why the pin matters.
- Local: Karlos's PC has v3.4.0 on PATH, with 2.122.0 kept at `~/scoop/apps/supabase/2.122.0` (`session-notes.md` line 39). With no Docker on this PC, the local pin is moot until the dev server exists.
- `package.json` has no `supabase` dependency, so nothing there. (Note the `setup-cli` action installs v3 by default when `version` is unset, unless a lockfile pins `supabase`; there is none here.)

**What v3 changes (from the official migration guide and changelog; read online, nothing sent but the public page requests).** Sources: https://supabase.com/docs/guides/local-development/cli/migrating-to-v3 and https://supabase.com/changelog/supabase-cli-v3.
- **Local by default.** Database, migration, inspect, `gen types` and storage commands target the local stack unless `--remote` is passed (`--linked`, `--project-ref`, `--db-url`, `--local`, `gen types --project-id` are deprecated, removed in v4). `functions deploy`, `secrets set`, `config push` still target the linked project.
- **`--yes` in CI and unattended.** Commands that change a hosted project ask first, defaulting to No, and fail without a terminal unless `--yes` (or `SUPABASE_YES=1`) is given; piping `y` no longer works. This repo's CI never touches a hosted project, so the `database` job is unaffected. Our documented live deploys use the MCP (`CLAUDE.md` says `supabase functions deploy <name> --project-ref cfrrgqjdmtpgoapztesl` with `--use-api` when Docker is not running): that line must be rewritten for v3 (`supabase functions deploy <name> --project-ref ... --yes`, and `--project-ref` is deprecated but not yet removed; the `functions` commands still default to the linked project).
- **`config.toml`.** `[inbucket]` becomes `[local_smtp]` and v3 refuses to start with the old section. **This repo's `supabase/config.toml` has only `[functions.send-alerts]`, `[functions.pin-sign-in]`, `[functions.forgot-pin]` and `[auth.hook.custom_access_token]` (plus `project_id`), so none of the removed keys apply.** It also sets `project_id = "groomers-bay"`, which keeps the local containers named `supabase_db_groomers-bay` etc. (v3 names containers after the folder unless `project_id` is set). Three scripts hard-code that name (`scripts/check-claim-race.mjs` line 7, `check-car-note-files.mjs` line 33, `check-email-code.mjs` line 41), so keep `project_id` as is.
- **`supabase start -x ...`** (the `-x` exclude list in `ci.yml` line 48: `studio,imgproxy,mailpit,logflare,vector,edge-runtime,postgres-meta,realtime`): the migration guide does not mention it, so it is **unverified** that the same service names are accepted and that the same five containers start on v3. `mailpit` replaces `inbucket` under that name already. Check `supabase start --help` on v3.
- **`supabase test db`:** only `--yes` is mentioned (for hosted targets). Local behaviour is unchanged as far as the guide says; unverified until run.
- **`gen types`:** no target now means local (relevant to item 1).
- **pg-delta is the default diff engine** (`db diff`); this repo does not use `db diff`. **`supabase-go` is no longer installed.** **`secrets unset`** with no names no longer unsets everything.
- **Which images v3 starts is not documented in the guide**, so the existing Storage `v1.84.19` / Postgres `17.11.0.006` assumption may break the car-note storage proof. That is the main risk of the move.
- The guide advises moving to the latest v2 first (2.122.0 and later print warnings about the removed items): the repo is already on 2.122.0, so run it once locally (needs the dev server) to read those warnings before the jump.

**Proposed change.**
1. Run the full local proof on the dev server on v3 (`supabase start -x ...`, `supabase test db`, claim-race, car-note-files) and note any output that differs from the 2.122.0 baseline (1204 pgTAP checks in six files at the last count, claim-race 3 of 3, car-note-files 33 of 33; the alert-settings test file added later was never run locally, so the baseline is "whatever CI last passed"). Stop and report if anything fails; do not paper over it.
2. In `ci.yml`: set `version:` to an exact v3 release (not a range, so the proof is reproducible; check the newest v3.x on release day, 3.4.0 or later), keep the setup-cli SHA pin, and update the comment. If the storage proof needs the older images, either update `check-car-note-files.mjs` to the new Storage version or pin the images through `config.toml` (verify first that v3 still supports that).
3. Update `CLAUDE.md` (line 45 and the deploy line about `supabase functions deploy`) and add a short "CLI v3" note: `--remote` and `--yes`.
4. Keep v2 only if v3 cannot be made green: the guide's way to stay is `version: v2.stable` or `^2`.

**How it will be proved.** The `database` job green on the PR with the new pin, plus one local run on the dev server of the same four steps. Compare counts to the baseline above.

**Needs the dev server:** yes for the local run. The CI half can be tried on GitHub without it (a push with Karlos's OK), and is the fallback.
**Needs a live step:** no for the pin change. The rewritten `functions deploy` line is documentation only; actually deploying with v3 would be a live step and is not part of this item.

**Done (3 Dec 2026).** Proved on the dev server (local stack only, CLI 3.5.0): `supabase start -x studio,imgproxy,mailpit,logflare,vector,edge-runtime,postgres-meta,realtime` works unchanged (the exclude list is accepted and the same services start); `supabase test db` passes, 9 files, 1449 tests; `scripts/check-claim-race.mjs` 3 of 3; `scripts/check-car-note-files.mjs` 33 of 33; `scripts/check-email-code.mjs` 36 of 36. v3 starts Storage v1.103.0 and Postgres 17.12.0.006 (the car-note proof was written against v1.84.19 and 17.11.0.006 and still passes; its header comment now says so). `ci.yml` `database` job: `version: 3.5.0` (exact), setup-cli kept at the v3.2.0 SHA (it takes an exact version), comment updated, and no step uses `--local`, `--linked`, `--project-ref` or `--db-url`. `CLAUDE.md` has the pin, a "Regenerating the types" section, a "Supabase CLI v3" note, and the `functions deploy` line adjusted (`--yes`; live deploys still go through the MCP with Karlos's OK). The `database` job on GitHub has not run with the new pin yet.

---

## Item 4: Phase 17 deferrals (what was found)

Everything below is read from `docs/handoffs/phase-17.md` ("Status of every leftover (final)" and "Handed on by Phases 12 to 16"). Status words are Phase 17's. Where Phase 17 said "clean-up week after Phase 19" this phase is that clean-up, brought forward by Karlos's reordering, so these are all candidates; each needs a decision whether to do it now.

**Deferred to the clean-up week (candidates for this phase).**
1. **Robot-check action not checked** (`guard.ts`, Turnstile action field): an Edge Function change and a redeploy of the three PIN functions (`pin-sign-in`, `forgot-pin`, `manage-staff`). Goes with item 2 below.
2. **Rate-limit hashes keyed with the service-role key**: needs a new secret from Karlos and three function redeploys.
3. **A failed Forgot PIN password write uses up the link**: Edge Function change and deploy.
4. **`set_staff_active` callable directly (skips the ban step)**: needs a design first (a core staff function on live).
5. **Yard layout saves at the same instant could cross sections** (suspected, never reproduced): reproduce first, then a database change.
6. **Fold choices left in `localStorage` after sign-out**: needs a decision (clearing would forget each person's choices on a shared yard device).
7. **Times shown in device time, alerts in NZ time**: day boundaries use yard time (`src/lib/time.ts`), but card times (`timedLabel`) use the device clock; wider than a small PR.
8. **A stale "For" choice in Send a job**: if the chosen groomer leaves the board while the form is open, no option shows as picked and the database refuses; silently switching to Any groomer could mis-send, so it needs a decision.
9. **Both logos download**: **done in Phase 23.** The logo is now one inline SVG (`src/components/Logo.tsx`, coloured by `--logo-ink` and `--logo-accent` in `src/index.css`, the two brand files' exact colours), used in the header and About. No logo file is fetched, and it keeps its Ottobay name. Checks: `Logo.test.tsx`, `Header.test.tsx` and two Playwright tests in `e2e/smoke.spec.ts` (light and dark, no `ottobay-logo` request). Screenshots in `docs/handoffs/screens/phase-23/`.
10. **Unused exports**: **done in Phase 23** with a one-off `npx knip` (no dependency added, no config committed; entry points were the app, `index.html`, `public/theme-init.js`, `e2e`, `scripts`, every Edge Function `index.ts` and `_shared`, and every test). Removed: 9 unused exports (7 constants, `memoryStorage` in `feedbackTestKit.tsx`, the `FeedbackDraft` type); each is still used inside its own file, so only the `export` keyword went. 0 unused files, 0 unused dependencies, 0 dead CSS (every theme token, `.logo-*`, `.drawer`, `.app-error` and `label` is used). One comment-only fix in `supabase/functions/forgot-pin/index.ts` (the wrong doc line on the `EdgeRuntime` declaration), which changes the bundle text on the next deploy but not behaviour. Found and left: knip's `public/sw.js` (registered by string in `src/main.tsx`) and `tailwindcss` (imported from `index.css`) are false positives; its unlisted `npm:`/`jsr:` imports and `supabase` binary are Deno and CLI use. Exports used only by tests were kept. Bundle JS 824.77 kB to 824.75 kB (gzip 240.40 to 240.42), CSS unchanged at 44.03 kB.
11. **Hiding the admin's `staff` row at database level**: a design change (the app already hides it from lists, the picker, lanes and reports).

**Deferred to the onboarding phase (when every PIN is set again), not this phase.**
12. Two people choosing the same PIN at the same instant (a constraint on live data).
13. The first-sign-in upgrade race, with the raw-PIN path.
14. `LEGACY_RAW_PINS` off and `SIGN_IN_PIN_MIN` raised to 8.
15. Two log lines print a login name (`supabase/functions/pin-sign-in/index.ts` lines 61, 71 and 72; lines 71 and 72 go with the raw-PIN path).

**Deferred to the paid plan.**
16. Real thumbnails (M16).
17. The job-photos storage write-time gap on the live `job-photos` bucket.
18. Orphan photo files never removed (no files exist today).

**Deferred by Karlos, no date.**
19. The 731 kB bundle and every event reloading every table.
20. The migration-history repair and the Supabase GitHub integration ("a separate supervised decision, each live step with Karlos's OK"). Item 2 above is a read-only first step towards it, not the repair.
21. Migrations cannot be replayed (goes with 20).
22. The scrub of the first client's name from older docs (docs-only; `session-notes.md` says it is a separate job if Karlos wants it). Code and UI are already clean per the rules.

**Karlos's own items (dashboard or decisions), from Phase 17.** The dashboard checklist (JWT expiry, Secure email change, Confirm email, Email OTP expiry 300 seconds, rate limit, Turnstile on, exposed schemas, Vercel members); the rego-search tap on a real iPhone; the "groomers edit yard layouts" product rule (Phase 12); reply emails for feedback (parked behind owning a domain); asking staff to reload open tabs; running `create-admin.mjs --new` is done (the admin `kpadmin` exists since 1 Dec).

**Not verified by anyone (Phase 17's list).** A real iPhone, Safari or Firefox for the self-hosted fonts; a screen reader on the yard map.

**Proposed for this phase (to confirm with Karlos).** Only the items that are small, safe and do not need a new secret or design: nothing in the "Edge Function" group unless Karlos wants the three PIN functions redeployed; the logo fix (9) is front-end only; unused exports (10) only if he accepts a one-off `npx knip` run (no new dependency added to the project). Everything else stays deferred with its reason. This is a question for Karlos, not a decision made here.

**Needs the dev server:** items 4, 5 (reproduction and the migration) and anything touching the database. **Needs a live step:** any Edge Function change (redeploy by name) and any migration.

---

## Item 5: Hard-coded old address in code

**Current values.**
- `supabase/functions/forgot-pin/index.ts` line 33: `const PRODUCTION = 'https://ottobay.vercel.app'`, used on line 105 as `Deno.env.get('APP_URL') || PRODUCTION`.
- `supabase/functions/send-alerts/index.ts` line 49: `const VAPID_SUBJECT = 'https://ottobay.vercel.app'`, used on line 125 as the push contact and on line 141 as the `appUrl()` fallback.
- **Already the new address** (see "What this plan found already done"). No change to these two.

**Every other hard-coded `groomers-bay.vercel.app` in code (not docs):**
- `src/domain/alertRules.test.ts` lines 298, 301, 303, 566, 567: test fixtures only (a base URL passed to `readyEmail` and `resetPinEmail`). The tests pass an explicit URL, so they work with either address; changing them is cosmetic. Lines 470, 547, 549 and 550 in the same file already use `ottobay.vercel.app`.
- `supabase/functions/_shared/guard.test.ts` lines 131 to 133: test fixtures for the `TURNSTILE_HOSTNAMES` list (they exercise hostname matching, not a live setting).
- `supabase/functions/_shared/guard.ts` line 103: a doc comment (example of the secret's value).
- Not addresses but old-name identifiers that should stay as they are (live or stored on devices, so renaming them would lose data): `package.json` name `groomers-bay`, `supabase/config.toml` `project_id = "groomers-bay"` (three scripts depend on the container name), the `groomers-bay-*` `localStorage` keys in `src/components/Alerts.tsx` line 12, `src/data/backend.ts` line 121, `src/data/demoStore.ts` lines 20, 44, 64, and the Realtime channel name in `src/data/supabaseStore.ts` line 431. The task says existing live identifiers stay.
- User-visible: `supabase/functions/_shared/email.ts` line 4 has the old product name in an example sender in a comment (an example `EMAIL_FROM`); no user sees it, but it is the old product name in code, so change the example to an Ottobay sender when that file is next touched. `README.md` lines 121 and 191 give `groomers-bay.vercel.app` as the app address (docs, not code; Karlos is doing the old-address removal himself, so leave README for after that).
- `vercel.json`, `index.html`, `public/` and `e2e/` contain no `vercel.app` address.

**Proposed change.** Optional tidy only: swap the test fixtures to `https://ottobay.vercel.app` and fix the comment in `email.ts` line 4, in one tiny docs-and-tests commit. No function code changes, so **no redeploy** is needed (a comment or test-only change to `_shared/` does not alter behaviour; do not redeploy for it).
**`APP_URL`** (the link in emails; the functions fall back to the constants above) is a Supabase Edge Function secret set during the email setup, which is parked until Karlos owns a domain. Nothing to do now.
**Ordering warning that stands:** `ottobay.vercel.app` must be in `TURNSTILE_HOSTNAMES` before Karlos removes the old address (`session-notes.md` 2 Dec). Karlos is doing that removal himself.

**How it will be proved.** `npm run test`, `typecheck`, `lint`; a final grep for `groomers-bay.vercel.app` in `src` and `supabase` returning only what is intentionally kept.
**Needs the dev server:** no. **Needs a live step:** no.

---

## Item 6: `public/fonts/README.md` is served publicly

**What is wrong today.** `public/fonts/README.md` is copied to `dist/` with the rest of `public/` and served at `/fonts/README.md` on the live site (confirmed as expected by `session-notes.md` line 103: "served on the live site now"). It lists the download sources and SHA-256s, and says "Karlos approved the download on 29 Nov 2026" (a personal name on a public page). It is not secret, and nothing references the file: a search of `docs/`, `src/` and `vercel.json` finds only the handoffs asking whether to keep it. The three `OFL-*.txt` licence files sit beside the fonts on purpose (the SIL Open Font License wants the licence kept with the redistributed fonts), so they stay in `public/fonts/`.

**Proposed change (smallest).** Move the README out of `public/` with `git mv public/fonts/README.md docs/brand/fonts.md` (one rename; `docs/brand/` already exists and holds the brand guide), and fix its two relative mentions if any (it refers to `src/index.css`, `index.html` and `vercel.json` by name, not by link, so nothing breaks). Delete the one sentence that names Karlos, or leave it since the file is then private to the repo. Add a one-line pointer in `docs/brand/brand-guide.md` only if it already has a fonts section. Do not touch the `.woff2` or `OFL-*.txt` files.

**How it will be proved.** `npm run build`, then confirm `dist/fonts/README.md` does not exist and `dist/fonts/` still holds the six `.woff2` and three `OFL-*.txt` files; `e2e/csp.spec.ts` (fonts load, no outside host) still passes. After the deploy, `/fonts/README.md` returns the app shell (the `/(.*)` rewrite to `index.html`) or 404, and a font URL still returns 200.

**Needs the dev server:** no. **Needs a live step:** a production deploy of `main` through the Vercel API (Karlos's OK, per `CLAUDE.md`), only because `public/` changed; otherwise it rides along with the next deploy.

---

## Item 7: Demo mode off (one SQL statement, live, not done in this phase's code)

**Current state.** `private.settings.demo_mode` defaults to true (`20261201000000_audit_hardening.sql` lines 549 to 552) and is still on live (`session-notes.md`, 1 Dec). While it is on, RJ's "Reset demo data" button and `reset_demo` work (`reset_demo` refuses when it is off: audit_hardening line 573 and `20261203000100_admin_role.sql` line 638), and the general manager's button shows (the app reads `public.demo_mode()`, line 559). `reset_demo` puts the 11 sample cars and sample jobs back and wipes real jobs, cars and history, so it is dangerous the day the yard uses the board for real.

**The statement (not run, not part of any code change):**
`update private.settings set demo_mode = false;`

**Plan.** It is a live step. Do it only when Karlos says, **by name: "turn off demo mode on live"**, before the first yard uses the board for real (the "Demo switch" rule in `CLAUDE.md`). Run it through the Supabase MCP, then confirm read-only: `select demo_mode from private.settings;` is false, and (as a staff login) `select public.demo_mode();` is false so the button is hidden. It is reversible only by another `update`; it does not delete anything. No repo change, no migration, no deploy.

**How it will be proved.** The two read-only queries above, and the GM's "Reset demo data" button gone on a signed-in phone.
**Needs the dev server:** no. **Needs a live step:** yes, Karlos's OK by that name.

---

## Item 8: Open decision: a job can name a rego with no car on the board

**Current behaviour.**
- `tasks.rego` is free text constrained only to `^[A-Z0-9]{1,8}$` (`20261121000000_schema.sql` line 58), with the comment at line 57: "Not a foreign key: the office can type a rego that isn't in a yard." `create_task` and `update_task` upper-case and trim it and store it as given (`20261205000000_booked_jobs.sql` lines 41, 64, 89, 102); neither looks the rego up in `cars`.
- The form (`src/components/TaskForm.tsx` line 151) offers the board's cars as a pick list (`list=` datalist, "Pick or type") but accepts any matching text.
- On the job card (`src/components/TaskCard.tsx` lines 31 to 41), a rego that is on the board becomes a link to the car's bay (`/yards?car=<rego>`); one that is not shows as a plain plate with no link. Nothing is flagged and no error is shown.
- By contrast `add_car_note` refuses a rego that is not on the board (`session-notes.md`, damage notes), so damage notes cannot be tested on live until a car is added.
- `session-notes.md`: "by design so far".

**The two options (no change made here).**
- **A. Keep it (today).** Pros: the office can book a job for a car that has not arrived yet, which is the point of the Phase 5 booked jobs; no friction. Cons: a typo makes a job for a car that does not exist, with no link and no warning; reports and "car ready" alerts that key on rego silently skip it. Possible low-cost mitigation inside this option: a small "Not on the board" hint on the plate or in the form, front end only, no database change.
- **B. Require the car (database check).** `create_task` and `update_task` refuse a rego with no row in `cars` (raise `P0001` so the words reach the screen, per the error-message rule in `CLAUDE.md`), with the form guiding the user to add the car first. Pros: no ghost jobs, links always work. Cons: breaks booking ahead; a car removed from the board while its job is open leaves a job whose rego is no longer valid (so the check would have to be on create and on a rego change only, not on every update); a migration, pgTAP tests, and a live apply with Karlos's OK.

**Recommendation for the discussion (Karlos decides):** A with the front-end hint, because booking ahead is part of how the yard works and the cost of a typo is low. Not built.
**Needs the dev server:** only if B is chosen (migration and pgTAP). **Needs a live step:** only if B is chosen.

---

## Item 9: The four reminder defaults (current behaviour, no change)

These are the four open product questions listed in `session-notes.md` (2 Dec, "Open product questions"), with how each works today (`alert-settings.md`, migration `20261210000000_alert_settings.sql`, `supabase/functions/send-alerts/index.ts`, `_shared/alertRules.ts`). The first reminder run was due Thu 3 Dec 2026, 5:00 to 5:50 pm NZDT; the read-only queries to check it are in `alert-settings.md`, "Live steps", step 6. This plan has not seen the result.

1. **Reminder phone alerts start on for everyone.** `alert_settings.push_reminders` defaults to true, and no row means all defaults (push on, email off), so every groomer and sales person gets a day-before push (managers and the admin where `alertSwitches(role)` lists Reminder) until they switch it off in Settings. Email reminders default off (`email_reminders` false) and nothing is emailed anyway until Resend is set up. Option if Karlos wants them off: change the column default to false in a new migration (existing rows are unaffected, and nobody has a row yet unless they flipped a switch), or leave the default and tell staff.
2. **A switched-off alert still shows its banner in the open app.** In the open app the banner always shows; the switches control only the sound and the system notification (`src/components/Alerts.tsx`, `src/domain/alerts.ts`). So turning "New job for me" off removes the phone push and the chime, not the on-screen banner. Option: make the banner follow the switch too (front end only), at the cost of a person missing an on-screen alert they thought they had silenced only for pushes.
3. **A job booked for tomorrow after 5:50 pm gets no reminder.** `private.send_reminders` runs every 10 minutes from 04:00 to 05:50 UTC (`*/10 4,5 * * *`) and only inside the 5 pm hour at the yard; `claim_reminders` and `send-alerts` both refuse outside that hour. A job created at 6 pm for tomorrow is never in a reminder window that day. Options: widen the hour (a later send, a second run, or an evening-and-morning pair), or accept it, since the person who books at 6 pm just made the job and knows.
4. **Failed reminder sends are not retried.** `send-alerts` claims each (job, day) in `private.reminders_sent` before it sends and sends only the ones it won; if the push or email then fails, the claim stays, so the job is not reminded again that day ("never twice beats maybe once", `alert-settings.md`). The cron function reposts only unclaimed jobs, so a failure after the claim is final for that day. Option: release the claim on a failed send so the next 10-minute run retries (risk: a partly delivered post could send twice).

**Plan.** Describe only; Karlos answers each. If he wants any changed, each is a small migration or front-end change, and a changed default or a changed schedule is a live step (migration apply, and for 3 a cron reschedule) with his OK by name.
**Needs the dev server:** for any change that touches the database. **Needs a live step:** same.

---

## Order of work (proposed, for Karlos to confirm)
1. **Docs-only first (no dev server, no live):** item 6 (move the README), item 5's cosmetic tidy, and this file. One small PR.
2. **Once the dev server exists:** item 3 (CLI v3 local run, then CI pin), then item 1 (regenerate types, add the CI diff step), as one PR each or together.
3. **Live, read-only, Karlos's OK by name:** item 2 (migration comparison). Its output decides whether any repo file is edited.
4. **Karlos's calls:** items 4 (which deferrals to do), 8 and 9 (decisions), item 7 (when to turn demo mode off).

One branch and one PR per piece, as the project rules say; Karlos merges each before the next. The branch carries `170f6a9` (the unpushed docs commit for Phases 20 to 22 and PR #42), so the first PR from this branch must be written knowing that commit is in it.

## Questions for Karlos
1. Dev server: how do we reach it, is Docker on it, and does the Supabase CLI run on this PC against it or on the server itself?
2. Which Phase 17 deferrals (item 4) do you want in this phase, if any beyond the front-end ones?
3. Items 8 and 9: your answers on the rego question and the four reminder defaults.
4. OK to read live read-only for item 2 (named: "read-only comparison of the live migration history")?
5. Is it fine to move `public/fonts/README.md` to `docs/brand/fonts.md` (item 6)?

## What could not be checked while writing this plan
- Live: nothing (by rule). The six differing migrations are now named (item 2, Result), and the first reminder run's result is unseen.
- The local stack and every check that needs it (no Docker). Typecheck and tests were not run (docs-only change).
- The exact list of generator-emitted functions and tables (item 1) is inferred by comparing migrations with the hand file; the generator may differ.
- The Supabase CLI v3 behaviour of `start -x`, `test db` and the images started was not documented in the sources read; it is marked unverified above.

## Phase 23 done
- Merged as PR #46 on 3 Dec 2026, merge commit `e39822c`.
- Production deployment READY; `/`, `/office` and `/groomer` checked on the Ottobay address.
- No migration applied and no Edge Function deployed in this phase.
- Demo mode left on.
- Next: Phase 24, first-time sign-in with a setup code (`phase-24.md`).
