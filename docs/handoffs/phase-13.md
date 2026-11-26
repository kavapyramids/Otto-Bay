# Handoff: Phase 13 (admin login and trial fixes)

**Status: draft.** Written 26 Nov 2026. Refresh at the start of the phase with Friday's trial notes and what Phase 12 built. Loop rules: `loop-phases-12-19.md`.

## Goal
**Done when:** Karlos signs in with his own admin login, which can do everything every role can and edit everything, and the fixes from Eyad's trial are live.

## Decisions (Karlos, 26 Nov 2026)
- **Admin is "over everything":** the ultimate login. It can do what groomers, sales, Tracy and RJ can, plus edit everything else.
- It sees the office views and the groomer views (My jobs, the Map, the yard editor).
- **Miles's board will be told** that KP can see their data through this login.
- The feedback inbox (Phase 15) is read by Karlos and Eyad. Eyad is a groomer, so reading feedback is a separate flag, not the admin role.

## To settle at the start (lead's proposals)
- **A new role `admin`,** set only from the database (never from the Staff page), so nobody at Miles can make or remove one.
- **Hidden:** never a groomer column, never in the "For" picker, staff lists or the by-groomer report. History entries show "Karlos (KP)".
- **Acting as a groomer:** can admin start and finish a job itself, or only give it to a groomer? Decide with Karlos; a wrong guess here means rework.
- Every rule in `src/domain/permissions.ts` and every database function that checks a role gets the admin case, test first. Security review required.
- Trial fixes: from Eyad's notes on 27 Nov.
