# Handoff: Phase 29 (a live-like test copy on the dev server, plus extra map edge space)

**Status (9 Dec 2026): planned, Karlos has given the go-ahead; nothing built yet.** Branch `phase-29`, cut from `main` at `8f6d6ea` (Phase 28's merge, PR #51). Loop rules: `loop-advisor-fable.md`. The wider queue: `phase-28-plus.md` (item 4).

**Where Phase 28 stands as this is written (9 Dec 2026):** merged as `8f6d6ea`. Its `bay_names` migration is applied to live (as version `20261208103148`). Its cars migration and the production deploy are still in progress. Phase 29 does not depend on either finishing, and nothing here touches live.

## Goal
A second test copy on the dev server that behaves like the live site: a real database, working sign-in with email and password (and PIN), the sign-in functions running, and made-up people only. Karlos tests the branch in progress there before anything is merged or goes live.

His words, 8 Dec 2026: "2 types of site on the dev server, one with the demo site and one with the actual live site ... or the live configuration. I just want to be able to test the login on my dev server." And: "maybe we can make another copy, which is main site or live site, that we test before pushing and merging to pushing to live."

His words, 9 Dec 2026: "I like that. A live-like copy on the dev server, testing the sign-in and everything like that. I understand that it won't prove those things ... the photos, push alerts, and installed the home screen. But that is all right. We just want a live-like test. We may add those down the line."

**Done when:** Karlos opens the live-like copy on his home network and, on his phone, through his private remote-access network; signs in as each made-up role with a work email and a temporary password, then with a PIN; sees the lockout after wrong tries; clears it with one command; resets the copy to fresh made-up data with one command; and the yard map has room to drag and scroll past its edges. No live data, no live secret and no live project is involved at any point.

## Karlos's decisions (9 Dec 2026)
1. **Plain http first.** "let's start with HTTP, and then we'll add a HTTPS later down the line when you want to do other testing."
2. **The copy follows the branch in progress.** "whatever branch is in progress, then we test before merging."
3. **Logins.** His answer was "we have everyone on the server as real users. We have deleted Charlie, which is a fake person." Advisor's reading, **to confirm with him:** he is describing the live site (real staff are set up there and the sample groomer Charlie is gone). The live-like copy still uses made-up logins only, never live staff rows, emails or passwords: one made-up login per role (groomer, sales, branch manager, general manager), first names from the existing sample data, made-up work emails on a reserved test domain.
4. **Lockouts behave as on live, with a clear-lockouts command.** "we will do the 3 ... tries lockout like we do on the live site on the test copy, and have a clear lockout command."
5. **A background service on the dev server is approved** to keep the sign-in functions running. "okay, let's add a background service on the dev server to keep the sign-in functions running." Nothing new gets installed. If anything would need installing, stop and ask him first.
6. **Reach: home network, plus his phone through his existing private remote-access network.** "we will have home network, but on my phone I want to be able to access it, the dev server, through Tailscale, and then I'll just log in with the link."
7. **Extra map edge space, for both the Map and the editor layout.** His words from testing: "I just want there to be extra like space for when you like over like scroll on the edges ... a bit of extra space on the map, so it doesn't feel like you're just stuck in one place."

## Open for Karlos (confirm before the login script is built)
- **Logins (decision 3):** is the reading right, that he was describing live, and that the copy should use made-up logins only? Names: the sample data uses RJ (general manager), Tracy (branch manager), Rosie (sales) and Charlie (groomer; Eyad is the other sample groomer). RJ, Tracy and Eyad are also the names of real staff, so does he want those names on the copy, or other made-up first names? Advisor's default: Charlie, Rosie, and neutral made-up names for the manager and general manager.
- **An admin login on the copy?** If yes, he creates it himself with `scripts/create-admin.mjs` in his own terminal, as on live (his PIN is never written anywhere; nobody runs it for him). Advisor's default: not unless he asks.

## What gets built
- **A second, separate local Supabase stack** on the dev server: its own project folder, project id and ports, so the pgTAP and check runs on the first stack can never wipe it. All migrations applied.
- **The Edge Functions served against it** and kept running by a background service on the dev server. Throwaway local-only secrets: a made-up `PIN_PEPPER`, Cloudflare Turnstile's published always-pass test keys, no email key (so no emails are sent), and `TURNSTILE_HOSTNAMES` unset. The secrets live in a file outside the repo, on the server only.
- **A build of the app pointed at that stack** (the real data source, not demo mode), served on its own port next to the demo-mode test copies. The preview refresh script gets a second, clearly separate mode for this. The demo mode's "abort if a Supabase address appears in the build" guard stays for demo builds.
- **A script that creates the made-up logins** and sets them up so they can sign in (work email, temporary password). The temporary passwords go to a private file on the server only: never the repo, a commit, chat or a PR.
- **One command to reset** the live-like copy to fresh made-up data, and **one command to clear sign-in lockouts** on the test copy only.
- **A short guide in the repo** for using it: how to refresh, reset, clear lockouts, where the passwords file is (by description, never by path or address), and what the copy does and does not prove. No addresses or host names.
- **Extra map edge space**, riding in this phase's PR as a small fix (see slice 5).

## Slices, in order
Each is briefed separately by the advisor; adjust if the code says otherwise.

1. **Design note, written into this file** (strongest model; read-only on the server). Done when this section is replaced by a design that settles:
   - ports (the web port, and the stack's own API, database and function ports), kept apart from the first stack's defaults and from the demo copies' ports, and the folder and project id;
   - **how the app finds its database from either address.** The app reads its database address at build time (`VITE_SUPABASE_URL`, picked in `src/data/backend.ts`), so a build tied to one address would break from the other. Choose between deriving the address from the address the page was opened on, and serving the API under the page's own origin through the web server (a path such as `/api`). The choice must also carry the sign-in functions, the robot check and the one-time sign-in links. Karlos gave no preference; advisor's lean is the same-origin path, so there is only one address to know and no cross-origin rules;
   - how the functions are served and kept up, and exactly what the background service is (what it runs, as which user, how it restarts, where its log is) and how to remove it;
   - the secrets file, its location by description, and how the functions read it;
   - the "second mode" shape for the refresh script, and how the demo guard stays intact.
2. **The second stack and the functions service** (strongest model). Done when the stack starts, stops and survives a dev-server restart, all migrations are applied, the functions answer, and start, stop, reset and clear-lockouts scripts exist. Every server change is listed under "Server changes" below, with how to undo it.
3. **The live-like build mode and the app's database address handling** (mid model; strongest-model security review of the build guard). Done when a live-like build points at the copy, from either address, and a demo build still aborts if a Supabase address appears in it; tests first for any address logic in `src/data/backend.ts` or `src/lib/`.
4. **The login seeding script** (strongest model; it is sign-in code). Done when one command creates the made-up logins (one per role) with work emails and temporary passwords, writes the passwords to the private server file only, refuses to run unless it is pointed at the copy (it must not reach the first stack or live), and signing in with each works, including the first-time step. Reuse before writing new: `scripts/create-logins.mjs` and `scripts/issue-passwords.mjs` already make logins and temporary passwords the way the functions expect, and both already refuse a project that does not match the address in use.
5. **Map and editor edge space** (mid model, tests first). Done when, on the Map, the view has slack past each edge when zoomed in, while full view still lets the page scroll; and in the editor, on a phone-sized screen, the existing room is shown to be reachable in every direction and is added to where it is not. Tests first for the clamp maths in `src/lib/mapZoom.ts`.
6. **Guide, docs, checks, reviews, screenshots** (mid model; code and security reviews). Done when the guide is written, `CHANGELOG.md`, `README.md`, `CLAUDE.md` (a line on the live-like copy), `session-notes.md` and `phase-28-plus.md` are current, heavy checks pass on the dev server, reviews are done, and screenshots of the map change are saved.

## Map edge space: what is there today
- **Editor:** the view can roam one yard-width past each edge, and dragging empty space pans at any zoom (round two of Phase 28, `lib/mapZoom.ts`, `useMapGestures.ts`, `useSectionDrag.ts`). Karlos's note says it still feels stuck, so slice 5 checks on a phone-sized screen that this room can really be reached in every direction (the page's own scroll, a tall or short yard and the bottom controls may be in the way) and adds to it if not.
- **Map:** at full view one finger scrolls the page and the map does not move; when zoomed it stops dead at the yard's edge. Slice 5 adds slack past each edge when zoomed in, and leaves full view alone so the page still scrolls.

## What it will not prove (accepted by Karlos)
- Photos, push alerts and install-to-home-screen (they need https).
- Emails (no email key is set, so none are sent).
- The content security policy (the production host sets it, not the test copy's web server).
- The production sign-in limits per address and the trusted-address rules. On a home network every device counts as one unknown address, so the strict shared limit (3 wrong tries in 15 minutes) applies to all testers together. The 3-try lockout itself behaves as on live; the clear-lockouts command is how he moves on.
- Anything specific to the production host.

## Rules that matter here
- No live data and no live secrets on the copy, ever. Nothing in this phase touches the live project.
- Everything on the dev server is built by scripts kept in the repo where they hold no secrets. Server changes are listed below as they are made, with how to undo each.
- Heavy checks (full unit run, end-to-end, pgTAP) run on the dev server, not the PC.
- One PR for the phase. Stop and ask before every push and PR.
- No migration is expected. If one turns out to be needed, it is named after `20261217000000`.
- Nothing new is installed on the dev server without asking Karlos first.
- No PINs, keys, `.env` values, server host names or addresses, real emails or dealership names in any file, commit or PR. First names only, made-up regos, NZ spelling, plain hyphens.

## Server changes (filled in as they are made)
| Change | When | How to undo |
|---|---|---|
| (none yet) | | |

## Known limits (expected)
- Plain http only for now: the browser will not allow photos, push alerts or install-to-home-screen. Https comes later, on his word.
- The copy follows whichever branch the refresh script is pointed at, so it can be broken by a half-finished branch. Reset restores data, not code.
- One shared address bucket on a home network (see "What it will not prove").
- The refresh script is not in the repo today: it lives on the dev server, with a dated backup before each change (for example `refresh.sh.pre-phase-27.bak`). See "Conflicts found while writing this".

## Live steps
None. This phase has no migration, no function deploy and no production deploy. After the PR merges, there is nothing to apply to live.

## Conflicts found while writing this (advisor to settle in slice 1)
- The brief says the existing preview refresh script "gets a second mode". That script is on the dev server only, not in the repo, so the repo does not hold what the brief assumes ("built by scripts kept in the repo"). Slice 1 decides: bring a copy of the script (with no secrets) into the repo, or keep the live-like script as a new separate file in the repo and leave the demo script alone. Advisor's lean: a new, separate script in the repo, with the demo script untouched.
- `CLAUDE.md` says the second sample groomer, Charlie, is added on the Staff page after a reset. On the copy the seeding script makes the made-up logins instead, so that line does not apply there.
- The seed names RJ, Tracy and Eyad match real staff (see "Open for Karlos").
