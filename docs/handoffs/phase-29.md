# Handoff: Phase 29 (a live-like test copy on the dev server, plus extra map edge space)

**Status (9 Dec 2026): in progress, local only (nothing pushed to GitHub, no PR).** Karlos has given the go-ahead. The design is settled (see "Design" below), the map edge space is built (`efb77a4`), the app's same-origin address handling is built (`469dff0`), and the live-like copy is built (`scripts/livelike.sh`) and running on the dev server from this branch (see "Live-like copy" and "Server changes" below). Left: slice 6 (docs, checks, reviews, screenshots) and Karlos's own phone test. Branch `phase-29`, cut from `main` at `8f6d6ea` (Phase 28's merge, PR #51); it has no upstream on purpose. Loop rules: `loop-advisor-fable.md`. The wider queue: `phase-28-plus.md` (item 4).

**Where Phase 28 stands (9 Dec 2026):** done. Merged as `8f6d6ea` and live since 9 Dec 2026 (both migrations applied, production deployed). Phase 29 does not touch live.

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
5. **A background service on the dev server was approved** to keep the sign-in functions running. "okay, let's add a background service on the dev server to keep the sign-in functions running." Nothing new gets installed. If anything would need installing, stop and ask him first. **The design pass found no service is needed:** the stack's own function runtime serves the functions and Docker restarts it after a reboot (see "Design"). Nothing was approved that is now unused, and nothing is installed.
6. **Reach: home network, plus his phone through his existing private remote-access network.** "we will have home network, but on my phone I want to be able to access it, the dev server, through Tailscale, and then I'll just log in with the link."
7. **Extra map edge space, for both the Map and the editor layout.** His words from testing: "I just want there to be extra like space for when you like over like scroll on the edges ... a bit of extra space on the map, so it doesn't feel like you're just stuck in one place."

## Open for Karlos (confirm before the build starts)
**Settled 9 Dec 2026:** images downloaded with his OK; plain http on port 3200, home network and private remote-access network only, never public, stack ports reachable on both accepted for made-up data (no firewall change); the usual sample names exactly as `create-logins.mjs` makes them, no admin login on the copy (he makes it himself if he wants one); lockouts as on live with `clear-lockouts`; restart policies set, and he arranges the reboot test. Still open: the reboot test and where the map feels stuck.

- **Download the container images?** The second stack's first start downloads about 2 to 3 GB of images to the dev server (it has plenty of disk). Nothing is downloaded until he says yes.
- **Port exposure.** The second stack's own ports (its API, database and so on) will be reachable on the home network and on the private remote-access network, protected only by the local stack's well-known default keys. It holds made-up data and no live secret. Is that acceptable, or should a firewall rule leave only the web port (3200) open? Advisor's lean: acceptable for made-up data; a firewall rule is cheap if he would rather.
- **One reboot test?** Restarting the dev server once, to prove the copy comes back by itself, would interrupt his other test copies for a minute or two. Does he want it, and when?
- **Where exactly does the map still feel stuck?** See "Map edge space" below: it is most likely the Map at full view (it does not pan there by design) or, in the editor, a drag that starts on a section. A sentence or a screen recording of the moment would settle it.
- **Logins (decision 3):** is the reading right, that he was describing live, and that the copy should use made-up logins only? Names: the sample data uses RJ (general manager), Tracy (branch manager), Rosie (sales) and Charlie (groomer; Eyad is the other sample groomer). RJ, Tracy and Eyad are also the names of real staff, so does he want those names on the copy, or other made-up first names? Advisor's default: Charlie, Rosie, and neutral made-up names for the manager and general manager. (Design note: one made-up login per role, on a reserved test email domain.)
- **An admin login on the copy?** If yes, he creates it himself with `scripts/create-admin.mjs` in his own terminal, as on live (his PIN is never written anywhere; nobody runs it for him). Advisor's default: not unless he asks.

## What gets built
- **A second, separate local Supabase stack** on the dev server: its own project folder, project id and ports, so the pgTAP and check runs on the first stack can never wipe it. All migrations applied.
- **The Edge Functions served against it** by the stack's own function runtime (no separate background service; see "Design"). Throwaway local-only secrets: a made-up `PIN_PEPPER`, Cloudflare Turnstile's published always-pass test keys, no email key (so no emails are sent), and `TURNSTILE_HOSTNAMES` unset. The secrets live in a file outside the repo, on the server only.
- **A build of the app pointed at that stack** (the real data source, not demo mode), served on its own port next to the demo-mode test copies. The preview refresh script gets a second, clearly separate mode for this. The demo mode's "abort if a Supabase address appears in the build" guard stays for demo builds.
- **A script that creates the made-up logins** and sets them up so they can sign in (work email, temporary password). The temporary passwords go to a private file on the server only: never the repo, a commit, chat or a PR.
- **One command to reset** the live-like copy to fresh made-up data, and **one command to clear sign-in lockouts** on the test copy only.
- **A short guide in the repo** for using it: how to refresh, reset, clear lockouts, where the passwords file is (by description, never by path or address), and what the copy does and does not prove. No addresses or host names.
- **Extra map edge space**, riding in this phase's PR as a small fix (see slice 5).

## Design (settled 9 Dec 2026, from a read-only design pass; slice 1 done)
Written in plain English. Nothing below has been built yet, except where it says so.

**One address for everything.** The copy's web server (an nginx container on port 3200) serves the app and also passes `/auth/v1`, `/rest/v1`, `/functions/v1`, `/storage/v1` and `/realtime/v1` (with the websocket upgrade) through to the test database's own gateway. So the app talks to whatever address it was opened on, whether that is the home network address or the private remote-access name, and there is only one address to know and no cross-origin rules. The web server strips any `CF-Connecting-IP` header a client sends (so through port 3200 nobody can pick their own sign-in bucket) and allows uploads up to 10 MB on the storage path. That only holds through port 3200: see "Open ports" under "Live-like copy".

**App change (built 9 Dec 2026).** A build value `VITE_SUPABASE_URL=same-origin` means "use the page's own origin". Any other value, or none, behaves exactly as before. This is the only change to `src/data/backend.ts` (plus a comment in `src/vite-env.d.ts`); `apiUrl` is used in the one place the client is created, and nothing else in the app reads the address.

**A second stack.** Its own folder on the dev server, a clone reset to the branch in progress, project id `ottobay-livelike`, ports: API 55321, database 55322, shadow database 55320, function inspector 55083. It starts without studio, imgproxy, mailpit, logflare, vector, postgres-meta and the pooler; realtime, storage and the function runtime stay. Its config differences are patched into that clone's `config.toml` after each reset and are never committed; the script aborts unless the patched project id reads back as `ottobay-livelike`. When the branch changes, `supabase migration up` keeps the data; if that fails, the script stops with the error and leaves the data alone (since Phase 30; before, it reset).

**The functions.** They run in that stack's own function runtime, which Docker restarts after a reboot, so no separate background service is needed. (The service Karlos approved turned out to be unnecessary. Lingering is also off for the server user, so a user service would not have survived a reboot anyway.) The secrets live in a file outside the repo under the server user's config folder, readable by the owner only. It holds two things: a made-up `PIN_PEPPER` and Cloudflare Turnstile's published always-pass test secret. `TURNSTILE_HOSTNAMES`, the email, push and alert secrets stay unset on purpose.

**Lockouts.** Every tester lands in the shared unknown-address bucket (3 wrong tries in 15 minutes). The per-device limits and the trusted-address rules cannot be tried without changing function code, which is not being done. The 3-try lockout itself behaves as on live.

**One script in the repo, `scripts/livelike.sh`,** with `refresh <branch>`, `reset`, `clear-lockouts`, `status` and `remove`. The demo refresh script stays untouched (it lives on the dev server, not in the repo). The whole script runs from a `main` function called at the end, because a reset rewrites the file while it runs.
- **Build values:** the real data source, the same-origin API, the stack's local publishable key read from the running stack into the environment only (never written to a file), Turnstile's test site key, and no push key.
- **Build guard:** the script aborts if the built output contains a hosted Supabase address, the live project reference or a loopback API address. The demo build's guard is untouched.
- **Reset:** a database reset, then `create-logins.mjs --project local`, the sample cars and jobs, then `issue-passwords.mjs` for one made-up login per role on a reserved test email domain. The passwords file is owner-only, in the same config folder. The script takes the stack's address from its own status and refuses anything other than the local stack on port 55321.
- **Clear lockouts:** runs inside the copy's own database container (the container name is the guard). It clears `private.pin_tries` and `private.pin_reset_requests` and zeroes the wrong-try counters on temporary passwords. It leaves trusted addresses alone. A first-time password already deleted by 5 wrong tries needs a reset.

**Safety rails.** Only the loopback addresses of the copy's stack are used. The script refuses a clone linked to a real project, never reads `.env.local`, and refuses a secrets file that holds anything but the two names. No live secret is ever needed.

**Server size.** 4 cores, about 12 GB of memory free, plenty of disk. The stack idles at roughly 1 to 1.5 GB. The first start downloads about 2 to 3 GB of images.

**To prove during the build:**
- Production builds are unaffected by the app change: build with live-style values before and after the change and compare. **Done 9 Dec 2026:** two unminified builds with the same dummy live-style values (a made-up `.invalid` address and a dummy publishable key) differed only in the new `apiUrl` function and the one `createClient` call that uses it; the stylesheet was identical, and the file name changed only because the script's content changed.
- Turnstile's test keys work on plain http from a phone.
- The function runtime comes back after a restart.
- The seeding scripts and the functions agree on keys.

## Slices, in order
Each is briefed separately by the advisor; adjust if the code says otherwise.

1. **Design note, written into this file** (strongest model; read-only on the server). **Done 9 Dec 2026: see "Design" above.** It had to settle:
   - ports (the web port, and the stack's own API, database and function ports), kept apart from the first stack's defaults and from the demo copies' ports, and the folder and project id;
   - **how the app finds its database from either address.** The app reads its database address at build time (`VITE_SUPABASE_URL`, picked in `src/data/backend.ts`), so a build tied to one address would break from the other. Choose between deriving the address from the address the page was opened on, and serving the API under the page's own origin through the web server (a path such as `/api`). The choice must also carry the sign-in functions, the robot check and the one-time sign-in links. Karlos gave no preference; advisor's lean is the same-origin path, so there is only one address to know and no cross-origin rules;
   - how the functions are served and kept up, and exactly what the background service is (what it runs, as which user, how it restarts, where its log is) and how to remove it;
   - the secrets file, its location by description, and how the functions read it;
   - the "second mode" shape for the refresh script, and how the demo guard stays intact.
2. **The second stack and the functions service** (strongest model). Done when the stack starts, stops and survives a dev-server restart, all migrations are applied, the functions answer, and start, stop, reset and clear-lockouts scripts exist. Every server change is listed under "Server changes" below, with how to undo it.
3. **The live-like build mode and the app's database address handling** (mid model; strongest-model security review of the build guard). Done when a live-like build points at the copy, from either address, and a demo build still aborts if a Supabase address appears in it; tests first for any address logic in `src/data/backend.ts` or `src/lib/`.
4. **The login seeding script** (strongest model; it is sign-in code). Done when one command creates the made-up logins (one per role) with work emails and temporary passwords, writes the passwords to the private server file only, refuses to run unless it is pointed at the copy (it must not reach the first stack or live), and signing in with each works, including the first-time step. Reuse before writing new: `scripts/create-logins.mjs` and `scripts/issue-passwords.mjs` already make logins and temporary passwords the way the functions expect, and both already refuse a project that does not match the address in use.
5. **Map and editor edge space** (mid model, tests first). **Built 9 Dec 2026, `efb77a4`: see "Map edge space" below.** Done when, on the Map, the view has slack past each edge when zoomed in, while full view still lets the page scroll; and in the editor, on a phone-sized screen, the existing room is shown to be reachable in every direction and is added to where it is not. Tests first for the clamp maths in `src/lib/mapZoom.ts`.
6. **Guide, docs, checks, reviews, screenshots** (mid model; code and security reviews). Done when the guide is written, `CHANGELOG.md`, `README.md`, `CLAUDE.md` (a line on the live-like copy), `session-notes.md` and `phase-28-plus.md` are current, heavy checks pass on the dev server, reviews are done, and screenshots of the map change are saved.

## Map edge space (built 9 Dec 2026, commit `efb77a4`)
- **Before:** the Map already had edge slack when zoomed in, but it was three quarters of what was zoomed away. That is tiny near full view, more than two screens at 4x, and enough to lose the yard. The editor could roam one full screen past each edge in every direction (measured from the screen, not the yard) and dragging empty space panned at any zoom.
- **Now (Map):** the view can go a third of its own size past the yard on every side, at any zoom. (First built with none at full view; replaced by "Map free scroll" below.) The view can never leave the yard entirely. The clamp maths is in `src/lib/mapZoom.ts`, with tests first in `mapZoom.test.ts` and a browser test in `e2e/map-zoom.spec.ts`.
- **Editor:** no change. The room is already one full screen in every direction; one test pins it.
- **What was found:** the "stuck" feeling Karlos described is most likely the Map at full view (it does not pan there by design: one finger scrolls the page) or, in the editor, a drag that starts on a section (that moves the section; dragging empty space pans). To ask him (see "Open for Karlos").

## Map free scroll (built 9 Dec 2026)
- **What changed:** one finger or a mouse drag pans the Map at every zoom, full view included. The view can go a third of its own size past each edge, and at least two thirds of the view always stays over the yard.
- **The page still scrolls:** the map always takes touch itself, so the page scrolls from anywhere off the map. Measured: at least about 350 px off the map on a 375x812 phone, and 183 px on a landscape 812x375 phone.
- **Zooming out:** the zoom-out button and Ctrl with the wheel snap back to the whole yard. A pinch never snaps.
- **Smaller fixes:** a section added out in the slack grows the fit. Re-centring on a picked bay now happens when it is picked, not on every resize.
- **Known gaps:** not yet tried on a real phone. `e2e/map-keys.spec.ts:16` failed once, then passed on a re-run (suspected focus race, in unrelated code).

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

## Live-like copy (how to use it)
It runs on the dev server, on port 3200, plain http. Open `http://<the dev server's home network address>:3200/` at home, or the same with its private remote-access name on the phone. Everything below is typed on the dev server (over ssh).

- **Follow a branch:** push it to the dev server's checks repo (as for the heavy checks), then `bash ~/code/ottobay-livelike/app/scripts/livelike.sh refresh <branch>`. It checks out the branch, carries on with that branch's own copy of the script, starts the stack if it is down, applies new migrations and keeps the data, restarts the function runtime so it serves the branch's functions, builds the app pointed at the page's own address, checks the build, serves it, and ends with `staff: <number>`. About a minute. Whether the copy is already set up is asked of the database (does it have staff rows), not of the logins file. (Phase 30 change.)
  - **If a migration fails,** refresh stops there with the migration's own error, says the copy's data was left alone (nothing is reset) but the app code is now at the new branch (`status` shows that branch), and exits with an error. The function runtime, build and site stay as they were. Fix the migration and refresh again, or run `reset` to start clean (new data and new first-time passwords, so testers need the new ones). Before Phase 30 it quietly reset instead, which hid the error and changed everyone's passwords.
  - **If the copy has no staff** (a first refresh, or a reset that died part way), refresh loads made-up data, as `reset` does. If it still ends with no staff, it says the staff count could not be read, or is zero, and exits with an error.
- **Fresh made-up data:** `... livelike.sh reset`. Database reset, the sample logins (`create-logins.mjs --project local`), the sample cars and jobs, then a first-time password for one login per role: RJ (general manager), Tracy (branch manager), Rosie (sales) and Charlie (groomer), with made-up work emails on the reserved `livelike.test` domain. It also makes one **test admin**, login `testadmin` (shown as any admin is), PIN only, with a fresh random 8-number PIN (Karlos's call, 10 Dec 2026; he may change it). It exists only on this copy; the real admin is still made only by Karlos at `create-admin.mjs`'s hidden prompt. It is made by `create-admin.mjs --test-copy`, which refuses unless livelike.sh's opt-in is set, `--project local`, the URL is exactly the copy's loopback gateway, the login is `testadmin` with `--new`, and the pepper digest matches. `refresh` alone keeps the data, so a copy made before this gets its test admin at the next `reset`. Run it again when a first-time password has run out (they last 48 hours) or been used.
- **Locked out:** `... livelike.sh clear-lockouts`. Forgets every wrong try on the copy (sign-in limits, Forgot PIN requests and wrong tries on first-time passwords). A first-time password already removed by 5 wrong tries needs `reset`.
- **Is it up:** `... livelike.sh status` lists the containers and checks the app, sign-in service and functions through port 3200, then the staff count (an error exit if the count cannot be read or is zero: run `reset`).
- **Take it away:** `... livelike.sh remove --yes` stops the stack, deletes its data, the clone, the build and the web container. The secrets file stays.
- **First time on a fresh server:** `git clone -b <branch> ~/code/ottobay-checks/repo.git ~/code/ottobay-livelike/app`, then `refresh <branch>`.
- **Where the sign-in details are:** an owner-only file in the server user's config folder, `~/.config/ottobay-livelike/logins.txt`, one line per login: login, work email, first-time password, expiry; the test admin's line is `testadmin, no work email (PIN only), <PIN>, no expiry` (sign in with the PIN alone). Read it over ssh. It is never printed, committed or sent anywhere. The secrets file sits next to it (`functions.env`, owner-only): exactly a made-up `PIN_PEPPER` and Cloudflare's always-pass Turnstile test secret. The script refuses any other line, a real Turnstile secret, or a file others can read. The function runtime reads it only when the stack first starts: after changing it, stop the stack (`~/.local/bin/supabase stop --project-id ottobay-livelike`, data kept) and refresh.
- **Safety rails in the script:** it first drops every inherited `SUPABASE_*`, `VITE_*`, `NODE_OPTIONS`, `DOCKER_HOST` and `DOCKER_CONTEXT` setting (the Supabase CLI obeys `SUPABASE_<SECTION>_<KEY>` overrides, so a stray `SUPABASE_PROJECT_ID` could point a reset at another stack). It only talks to this copy's own stack on loopback port 55321 (read back from the stack's status) and checks that the database container carries the `ottobay-livelike` project label before a reset or `remove`. It refuses a clone linked to a hosted project or holding any `.env` file (top level, `supabase/` or `supabase/functions/`), wipes untracked and ignored files on each refresh (`git clean -x`, keeping `node_modules`), never reads `.env.local`, checks the patched project id reads back as `ottobay-livelike`, and accepts plain branch names only. The made-up pepper and test secret are handed only to the commands that start or reset the stack and issue passwords, never to `npm ci` or the build, and `supabase start`'s output (which prints the local keys) is not kept. It refuses a build that holds a hosted Supabase address, the live project's reference or a loopback API address (case-insensitive; it also aborts if the build can't be read).
- **Open ports:** the header strip only holds through port 3200. The gateway (55321) and the database (55322) are also reachable on the home network and the private remote-access network. Through 55321 a caller can send their own `CF-Connecting-IP` and pick their own sign-in bucket, and 55322 takes the stack's default local database password. Accepted for made-up data on a private network; there is no firewall rule. Never put real data on the copy.

**What it proves:** sign-in with work email and first-time password, the first-time step, then own password and PIN, all through the real sign-in functions and database rules; the robot check (with Cloudflare's test keys); the 3-try lockout of the shared unknown-address bucket; the app working against a real database from either address. **What it does not prove:** photos, push alerts and install to home screen (they need https), emails (none are sent), the content security policy, the per-address and trusted-address sign-in limits (every tester is in the shared bucket), and anything specific to the production host.

## Server changes
Made 9 Dec 2026, all by `scripts/livelike.sh` except the secrets file. Nothing else on the server changed.

| Change | How to undo |
|---|---|
| A clone of the repo in `~/code/ottobay-livelike/app`, from the checks repo, reset to the branch in progress (`git clean -x` keeps only `node_modules`) | `livelike.sh remove --yes` |
| The second local stack, project id `ottobay-livelike`: containers for the database, sign-in service, REST, realtime, storage, function runtime and gateway; volumes `supabase_db_`, `supabase_storage_` and `supabase_edge_runtime_ottobay-livelike`. Host ports 55321 (gateway) and 55322 (database); 55320 and 55083 are set aside for the shadow database and the function inspector but are only opened when used. Studio, imgproxy, mailpit, logflare, vector, postgres-meta and the pooler are not started. | `livelike.sh remove --yes` (stops it and deletes the volumes) |
| Restart policy `unless-stopped` set on every container of the copy (the script sets it after each start and reset), so it comes back after a reboot | removed with the containers |
| About 5.1 GB of Supabase container images (more than the 2 to 3 GB estimated; the first stack would use the same images) | `docker image rm` the `public.ecr.aws/supabase/*` images, if the space is wanted back and neither stack runs |
| A patched `supabase/config.toml` in the clone: project id, the four ports, and the two function secrets read from the environment (never committed) | reset by every refresh; `remove` deletes it |
| `~/.config/ottobay-livelike/` (owner-only): `functions.env` (made up on the server), `logins.txt` (the first-time passwords) and `list.txt` (logins and made-up work emails for the password script) | `remove` deletes the last two; delete the folder for the rest |
| An nginx container, `ottobay-livelike-web`, on the host network, port 3200: serves `~/code/ottobay-livelike/site` and passes `/auth/v1`, `/rest/v1`, `/functions/v1`, `/storage/v1` and `/realtime/v1` (with websockets) to `127.0.0.1:55321`, dropping any `CF-Connecting-IP` a client sends (through 3200 only: 55321 and 55322 stay directly reachable on the home and remote-access networks, see "Open ports"), uploads up to 10 MB on those paths | `livelike.sh remove --yes` |
| No background service, no new packages, no firewall change, no remote-access sharing (its serve and funnel settings are unchanged), and no change to the other test copies or the first stack | n/a |

## Known limits (expected)
- Plain http only for now: the browser will not allow photos, push alerts or install-to-home-screen. Https comes later, on his word.
- The copy follows whichever branch the refresh script is pointed at, so it can be broken by a half-finished branch. Reset restores data, not code.
- One shared address bucket on a home network (see "What it will not prove").
- The demo refresh script is not in the repo: it lives on the dev server, with a dated backup before each change. The live-like script is a new file in the repo (`scripts/livelike.sh`) and the demo script is left alone.

## Live steps
None. This phase has no migration, no function deploy and no production deploy. After the PR merges, there is nothing to apply to live.

## Conflicts found while writing this
- The brief said the existing preview refresh script "gets a second mode", but that script is on the dev server only. **Settled in slice 1:** a new, separate script in the repo, `scripts/livelike.sh`, with the demo script untouched.
- `CLAUDE.md` says the second sample groomer, Charlie, is added on the Staff page after a reset. On the copy the seeding script makes the made-up logins instead, so that line does not apply there.
- The seed names RJ, Tracy and Eyad match real staff (see "Open for Karlos").

## Phase 29 done (10 Dec 2026)
- **Merged** in PR #52 as merge commit `ab470c8`. The production deployment `dpl_HwTydmXe7LEsbKV5fb1UAjSapfJ4` is live.
- **Rollback:** promote the Phase 28 deployment `dpl_3zcNP89oxe7n5JP6WzqEMVvbhf1k`.
- **No migration** and no function deploy this phase, so nothing was applied to live apart from the app deploy.
- **Still unverified:** the Map's free scroll on a real phone; the live-like copy coming back by itself after a dev-server reboot; the `remove` command of `scripts/livelike.sh`.
- **Next:** Phase 30, the UI touch-up, in `phase-30.md`.
