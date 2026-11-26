# Handoff: Phase 13 (admin login)

**Status: ready to build.** Written 26 Nov 2026, refreshed the same night with Karlos's answers. Loop rules: `loop-phases-12-19.md`. Branch: `phase-13-admin`.

## Goal
**Done when:** Karlos signs in with his own admin login, which can do everything every role can (groomer, sales, Tracy, RJ) and edit everything, and it is live.

## Decisions (Karlos, 26 Nov 2026)
- **Admin is "over everything":** the ultimate login. It can do what groomers, sales, Tracy and RJ can, plus edit everything else.
- It sees the office views and the groomer views (My jobs, the Map, the yard editor).
- **Admin can start and finish jobs itself, like a groomer.**
- **Miles's board will be told** that KP can see their data through this login.
- **Karlos has chosen his own 8-number PIN** (given in chat on 26 Nov). It is never written into a file, commit, command line, PR or note. When the login is made on live, Karlos types it himself at a hidden prompt in his own terminal.
- **Trial fixes are not in this phase.** Phase 13 is built now, without waiting for Friday. Eyad's trial fixes are built on 27 Nov, after the trial, as their own piece of work.
- **One last clean-up week** comes after Phase 19, before the app is called finished.
- The feedback inbox (Phase 15) is read by Karlos and Eyad. Eyad is a groomer, so reading feedback is a separate flag, not the admin role.

## Lead's plan (agreed in principle; confirm details while building)
- **A new role `admin`,** set only from the database (never from the Staff page), so nobody at Miles can make, change, reset or turn off an admin login.
- **Hidden from Miles's lists:** never a groomer column, never in the "For" picker, staff lists, the Staff page or the by-groomer report. Jobs it does and history entries show "Karlos (KP)".
- **Acting as a groomer:** it can claim, start and finish jobs. Its finished jobs count in "Today so far" but not in the by-groomer report.
- Every rule in `src/domain/permissions.ts` and every database function that checks a role gets the admin case, test first. Security review required (role checks, RLS, `manage-staff`, `pin-sign-in`, `forgot-pin`).
- **Making the login:** a script like `scripts/recover-gm.mjs` (it already derives the PIN_PEPPER password and checks `--pepper-sha256`), with the PIN read from a hidden prompt, not an argument. It must refuse a PIN another login already uses (PIN-only sign-in needs unique PINs). Run only after the migration is live, with Karlos's OK.
- **Flag for Karlos:** his chosen PIN reads like a date, so someone who knows him could guess it. The sign-in limits slow guessing; he can change it later through Change PIN on Profile.
