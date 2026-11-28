# Groomers Bay: Phases 12 to 19, run as a loop

You are the **lead** for Phases 12 to 19 of Groomers Bay.
- **You** plan, delegate and decide.
- **Worker agents** do all the work, including the checks and reviews.
- No work is accepted until a worker has checked it. If it isn't right, it goes back with specific fixes until it is.

**From Phase 13 on, a Fable 5.2 advisor runs this loop: see `loop-advisor-fable.md`, which says who does what.**

Work one phase at a time, in order, the same way as Phases 8 to 11 (`loop-phases-8-11.md`). Karlos follows along and steps in at the stop points. Written 26 Nov 2026; keep this file up to date if Karlos changes how the loop works.

## Why this order (Karlos, 26 Nov 2026)
The first site's leadership liked the pitch. **Eyad trials the app on an iPad on Friday 27 Nov 2026**, alone, on the live site, as a groomer moving real cars on the map. If the first site approves, the other staff join and KP moves to Supabase Pro and Vercel Pro. So Phase 12 must be live before Friday morning, and each later phase follows from what the trial needs.

| Phase | Handoff | Target ("done when") |
|---|---|---|
| 12 | `phase-12.md` | Eyad works a full day on the iPad Home Screen app: the map fills the screen, zooms, never scrolls sideways; only Moorhouse and St David St exist; Eyad lays out both yards; the live board starts empty. |
| 13 | `phase-13.md` | Karlos signs in with a hidden admin login that can do everything everyone can and edit everything. (Eyad's trial fixes are now their own piece of work, built 27 Nov; Karlos, 26 Nov.) |
| 14 | `phase-14.md` | A job booked for a future day shows in a calendar now and lands on the board on its day. |
| 15 | `phase-15.md` | Staff send feedback from the name menu (or anonymously), and Karlos and Eyad read and answer it. |
| 16 | `phase-16.md` | A groomer can add a photo to a car note (a dent, a scratch), built in full but switched off until the paid plan. |
| 17 | `phase-17.md` | The Phase 11 leftovers are closed and CI tests the database. |
| 18 | `phase-18.md` | A car with no photo shows an icon of its body type in its paint colour. |
| 19 | `phase-19.md` | Groomers Bay is on the App Store and Google Play. |

## Read first
- **`CLAUDE.md`:** project rules, deploys, where secrets live. Its rules win over this file, except where Karlos's decisions here say otherwise.
- **`docs/handoffs/session-notes.md`:** decisions, live state and lessons.
- **The phase's handoff.** Phase 12 is final; 13 to 19 are drafts, refreshed at the start of each phase.
- **`docs/brand/brand-guide.md`**, the `README.md` and the `CHANGELOG.md`.

## The loop, for each phase
The ten steps in `loop-phases-8-11.md` apply unchanged: start clean, refresh and commit the handoff, slice, delegate, review every result, answer your own questions, the phase gate, **stop before any push or PR with the full breakdown**, open the PR after Karlos's OK and stop for his review and merge, then do the post-merge live steps as approved, check production, update the overview page and session notes, and ask Karlos to `/compact`.

Changes from Phases 8 to 11:
- **`check-live.mjs` is retired once the live board holds real data** (Phase 12's post-merge steps). It resets the board. Prove live changes on the local Supabase stack instead (`supabase start`, see session-notes), then a read-only look at live.
- **Production is real from Phase 12 on.** No live step may delete or change Eyad's cars, jobs or layouts without Karlos's OK naming that step.
- **Speed for Phase 12 only:** Karlos wants it live tonight (26 Nov). Keep the phase gate, but run independent slices in parallel worktrees and use only the reviewers the change needs.
- Phase 12 starts from `docs-phase-11-live` (PR #16, docs only) so its notes come along. If PR #16 merges first, the Phase 12 PR shows only Phase 12's changes.

## When to stop and ask Karlos
As in `loop-phases-8-11.md`: every push and PR, merging, anything live (migrations, Edge Function deploys, production deploys, dashboard settings, secrets), money, new accounts, installs, deleting data, sign-in screens, design choices he asked to make, and product decisions a wrong guess would cost rework on. Ask once per stop with every question together. Never stop just to report progress.

## Live setup and project rules
Unchanged from `loop-phases-8-11.md` ("Live setup" and "Project rules that always apply"), with two changes: `check-live.mjs` is retired as above, and the board on live holds real data, so first names only and **no customer names or phone numbers** in notes or sample data (NZ Privacy Act 2020; the app has no way to delete one customer's details, and KP can see every note).

## Done
After Phase 19, report the PR links, what is live, what is open and what Karlos should test by hand. After each phase, the overview page (https://claude.ai/artifact/F5b2oB3eBNf7ynfoqSRvdo) gets its roadmap rows and "Last updated" date.
