# Handoff: emailed one-time sign-in code

**Status: DRAFT, written 26 Nov 2026. Refresh it (current code, Karlos's answers) before building.** Branch: to be named when it starts.

## Goal
On "Sign in with email" a person can ask for a random one-time code sent to their work email, and sign in with it.

**Done when:** a person with a work email asks for a code, gets it by email, types it, and is signed in, with the limits below proved on the local stack and a security review passed.

## Decisions (Karlos, 26 Nov 2026)
- It sits **alongside** work email and PIN. Both stay.
- **Forgot PIN stays.**
- **The admin stays PIN only:** no work email, so no code.
- Its own branch and PR, straight after Phase 13 and before Phase 14, with a **full security review** (security-reviewer and database-reviewer, opus).
- **Switched off on live** until `groomersbay.com` and the Resend secrets (`RESEND_API_KEY`, `EMAIL_FROM`, `APP_URL`) exist. Until then the screen offers no code option, or says to ask Tracy or RJ, like Forgot PIN.

## To settle when it is built
- Code length and lifetime (for example 6 numbers for 10 minutes), and single use.
- Tries allowed per code before it dies.
- Rate limits per work email and per address, reusing the Forgot PIN budgets where they fit (at most 3 emails a day to one work email, 50 a day for the shop, the shared bucket for an unreadable address).
- The reply never says whether an email is known.
- Store the code only as a keyed hash, like the Forgot PIN token. A new code voids the last one. A changed work email voids open codes.
- Robot check (Turnstile) on asking for a code, as Forgot PIN has.
- What the screen looks like: where "Email me a code" sits on the sign-in screen, the code entry step, and the wording when emails are off.
- Whether a code sign-in ends other sessions (it should not) and how it reaches the same one-time-link session step the PIN functions use.
- The PR title: `CLAUDE.md` only has the Phase and Docs formats, so ask Karlos.

## Rules that apply
`CLAUDE.md` (PIN and sign-in sections, error messages, secrets by name only), `docs/handoffs/loop-advisor-fable.md`, tests first for database functions, no PINs, codes, keys or `.env` values in any file, commit or PR.
