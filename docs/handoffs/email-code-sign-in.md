# Handoff: emailed one-time sign-in code

**Status: merged and live (28 Nov 2026).** PR #21, `PR #21 - Feature: sign in with an emailed code`, merge commit `0541db5`. The code option is on production but sends nothing until the email secrets are set (see "Done" at the bottom).

## Goal
On the work-email sign-in form a person can ask for a random one-time code sent to their work email, and sign in with it.

**Done when:** a person with a work email asks for a code, gets it by email, types it, and is signed in, with the limits below proved on the local stack and a security review passed. Live proof waits on the email service (see "Live steps").

## Decisions (Karlos)
26 Nov 2026:
- It sits **alongside** work email and PIN. Both stay. **Forgot PIN stays.**
- **The admin stays PIN only:** no work email, so no code.
- Its own branch and PR, straight after Phase 13 and before Phase 14, with a full security review.
- **Switched off on live** until `groomersbay.com` and the Resend secrets (`RESEND_API_KEY`, `EMAIL_FROM`, `APP_URL`) exist.

27 Nov 2026:
- **8 numbers** (same length as a PIN).
- **One shared limit with Forgot PIN:** asking for a code and asking for a reset link use the same email budgets.
- **Shown, then explained, while emails are off:** the option is on the screen and says it isn't set up yet, rather than being hidden.
- Branch `email-code-sign-in`; PR title `PR #<number> - Feature: sign in with an emailed code`.

## What was built
Database (`supabase/migrations/20261204000000_email_sign_in_code.sql`):
- `private.sign_in_codes`: one live code per person, holding only keyed hashes (of the code, of the work email it was sent to, of the address that asked), the expiry and the wrong tries. No code, no email.
- `public.sign_in_code_request` and `public.sign_in_code_use`, for the service role only.
- A new `code_sign_in` value in the `log_action` enum, added in this same file (it is only used inside a function body at run time, which Postgres allows).
- Open codes are cancelled by `set_staff_active`, `set_work_email`, `log_pin_reset` and `pin_reset_use`, each rewritten from its latest body with only the code lines added.

Edge Function (`supabase/functions/forgot-pin/index.ts`, `logic.ts`): two new actions, `send_code` and `code_sign_in`. `logic.ts` holds `CODE_LENGTH` (8), `CODE_MINUTES` (10), `CODE_WRONG`, `newSignInCode` (uniform random draw) and `signInCodeEmail` (code in the body only, never the subject). Nothing in `_shared/` changed.

App (`src/pages/Home.tsx`, `src/data/backend.ts`, `src/data/store.ts`, `src/data/database.types.ts`): "Email me a code instead" on the work-email form opens a two-step "Sign in with a code" screen (work email, then the code), with "Send a new code" and "Back to sign in". The typed work email carries over. The words come from `logic.ts` so the screen, the email and the function cannot drift. Demo mode refuses both calls like Forgot PIN. The `code_sign_in` history row is hidden from the board like `pin_reset`.

Tests and proofs: `supabase/tests/sign_in_code.test.sql` (pgTAP), `scripts/check-email-code.mjs` (local stack only, end to end), unit tests for `logic.ts`, `backend.ts` and `Home.tsx`, and one e2e line in `e2e/smoke.spec.ts`.

## The rules as built
- **Code:** 8 numbers, 10 minutes, works once, dead after 3 wrong tries. Only a keyed hash is stored, tied to the work email it was sent to.
- **Asking:** a new code replaces the old one, unless the person has a live code for the same work email that was asked from another address (so an outsider can't keep replacing the code the owner is about to type). The robot check runs on every action.
- **Asking shares the Forgot PIN budgets** (same rows in `private.pin_reset_requests`): at most 3 requests an hour per work email; 3 sent a day per work email from an address that isn't trusted; 5 per address in 15 minutes (3 for the unknown-address bucket); 50 emails a day for the shop across links and codes, with one alarm line in the function's logs on the first capped request of the day.
- **The reply never says whether an email is known.** Sent, unknown, over a limit and capped all get the same `sent` reply once email is set up. An address that can't be anyone's is not counted.
- **Who never gets a code:** the admin, a turned-off, banned or deleted login, a login with no work email, and a general manager whose work email they set themselves in the last 24 hours (the same rule as Forgot PIN).
- **Using a code:** wrong codes count against the same per-address wrong-try budget as wrong PINs (5 in 15 minutes, 20 for a trusted address, 3 for the unknown bucket). The per-email PIN lock is not checked, because the code's own 3 tries cover the email. Every refusal except "too many tries" is one set of words (`CODE_WRONG`), including a code of the wrong shape.
- **A code sign-in** leaves other sessions alone, does not count towards making an address trusted (only PIN sign-ins do), and writes a `code_sign_in` row in `task_log` for the person (kept in the database, not shown in the app, like `pin_reset`).
- **Cancelling:** turning a login off or on, changing its work email (even A to B to A), a Staff-page PIN reset and a Forgot PIN reset all delete an open code. Each takes the code's lock in the same order as using a code, so they can't deadlock.
- **Off switch:** until `RESEND_API_KEY` and `EMAIL_FROM` are set, asking answers `not_set_up` and the screen says "Sign-in codes by email aren't set up yet. Sign in with your PIN, or ask Tracy or RJ." It switches on by itself when the Forgot PIN emails do. Using a code is not gated on that, so a code already sent still works.

## Checks (28 Nov 2026, local)
- 633 unit tests passed.
- 106 end-to-end tests passed, 4 skipped.
- 279 pgTAP checks passed (both `supabase/tests` files together; each file uses `no_plan`, so the count is reported, not pinned in the file).
- `scripts/check-email-code.mjs` on the local stack: 36 of 36.
- Typecheck, lint and build were not reported with these counts: rerun all of them before the push.

## Reviews (27 to 28 Nov 2026)
Security, database and code reviews found **no critical and no high issues**. What they found and what was done:
- Code sign-ins were not logged: now logged as the person's own `code_sign_in` row.
- Open codes were not cancelled by the clean-up steps: now cancelled by all four (above).
- A code sign-in could make an address trusted: it no longer does.
- Focus and status-line gaps on the code screen, and test gaps: fixed (and `CODE_MINUTES` is shared between the email and the screen).
- **Follow-up review of those fix commits (28 Nov 2026): no critical, high or medium issues.** The four redefined functions (`set_staff_active`, `set_work_email`, `log_pin_reset`, `pin_reset_use`) differ from their Phase 13 bodies only by the `sign_in_codes` lines and kept their grants; the lock order has no cycle; adding the enum value in the same transaction is safe. Two small follow-ups were made: `pin_reset_use` now locks the code row after the PIN checks, so the lock isn't held through the bcrypt compares, and the comment on the clean-up steps now gives the real reason for the delete order (one lock order everywhere).

## Accepted risks
- **Whoever reads a work mailbox can sign in as that person.** Each work email must be a mailbox only that person reads: no shared inboxes, no forwarders. Every code sign-in is logged, so a wrong mailbox can't be used without a trace.
- **Anyone who knows a work email can use up that person's hourly code and Forgot PIN requests, or kill a live code with 3 wrong tries.** PIN sign-in is unaffected, so nobody is locked out of the app.
- **The history row isn't visible in the app yet.** A staff-history view is a later-phase candidate.
- **Any signed-in staff member can read `code_sign_in` rows in `task_log` through the API** (the app hides them), the same as `pin_reset` rows.
- **A person who changes network within the 10 minutes can't get a fresh code until the first one expires** (the replace rule blocks a request from a second address while a live code exists for that email).

## Live steps (done 28 Nov 2026; see "Done" below)
Order matters: migration, then function, then front end.
1. **Compare live's migration history with the repo** (Supabase MCP `list_migrations`) before applying anything.
2. **Apply `20261204000000_email_sign_in_code.sql`** through the Supabase MCP, from an LF copy of the file (the repo's files may be CRLF on this PC). Check afterwards that both functions exist, are service-role only, and that `code_sign_in` is in the `log_action` enum.
3. **Deploy `forgot-pin` only** (`supabase functions deploy forgot-pin --project-ref cfrrgqjdmtpgoapztesl`, add `--use-api` if Docker isn't running). Nothing in `_shared/` changed, so no other function needs redeploying.
4. **Production deploy of `main` through the Vercel API** as `kavapyramids`, after the PR is merged, then check `/`, `/office` and `/groomer` load. The Vercel check on the PR will be red from the usual Hobby block.
5. **Do not run** `check-live.mjs` or press "Reset demo data" (live holds Eyad's real data).

Until `groomersbay.com` and the Resend secrets exist, live shows the screen and the "aren't set up yet" line, and no codes go out. Once they do, the first real test is Karlos asking for a code to his own work email.

## Still open
- `groomersbay.com`, the Resend secrets (`RESEND_API_KEY`, `EMAIL_FROM`, `APP_URL`) and a work email for every login, for a real end-to-end test.
- Staff-history view for `code_sign_in` and `pin_reset` rows (later-phase candidate).
- Next: the Ottobay rebrand is closed out, then Phase 14; Eyad's trial fixes are parked until Karlos sends his list and the PR title.

## Rules that applied
`CLAUDE.md` (PIN and sign-in sections, error messages, secrets by name only), `docs/handoffs/loop-advisor-fable.md`, tests first for database functions, no PINs, codes, keys or `.env` values in any file, commit or PR.

## Done (28 Nov 2026)
- **Merged:** PR #21 into `main`, merge commit `0541db5`. CI passed on the PR (run 46018984417) and on `main` (run 46019675176). On the final commit: 633 unit tests, 279 pgTAP checks, 106 end-to-end tests (4 skipped), local proof 36 of 36; typecheck, lint (2 known warnings) and build clean.
- **Live, each step with Karlos's OK by name:**
  - Migration `email_sign_in_code` applied through the Supabase MCP, recorded on live as version 20261128003125. The applied SQL matches the repo file.
  - `forgot-pin` deployed, version 4 to 5, `verify_jwt` false. No other function was deployed.
  - Production deployment `dpl_Aj3tsnSWb6wQNVdeuxrNVpEaeGYV` of `main` at `0541db5` serves groomers-bay.vercel.app; `/`, `/office` and `/groomer` returned 200 with the new bundle.
- **What stays off, and why:** the code option is on production but sends nothing until `RESEND_API_KEY` and `EMAIL_FROM` are set. Whether they are set was not checked. Until then asking says "Sign-in codes by email aren't set up yet. Sign in with your PIN, or ask Tracy or RJ." Demo mode is still on. Nothing else on live changed.
- **Not run:** `check-live.mjs` and "Reset demo data" (live holds Eyad's real data).
