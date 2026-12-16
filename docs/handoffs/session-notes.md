# Ottobay (formerly Groomers Bay): decisions, direction and plans

The running record for Karlos and whoever picks up the work next. Updated at the end of every phase, and whenever Karlos decides something. The phase handoffs (`phase-<n>.md`) hold the detail; this file holds what must not be lost. Last updated 17 Dec 2026 (NZ), with Phase 37 live and Phase 38 being built (see "17 Dec 2026 (NZ)", the newest); before that, 16 Dec 2026, evening, with Phase 36 live, Phase 37 built and Phase 38 planned (see "16 Dec 2026, evening"); before that, 15 Dec 2026, later, with Phase 32 live and Phase 33 started (see "15 Dec 2026, later"); before that, 10 Dec 2026, with Phase 29 live and Phase 30 in progress (see "9 Dec 2026"); before that, 8 Dec 2026, evening, after Phase 28's second round (see "8 Dec 2026, evening"); before that, 8 Dec 2026 after Phase 26 went live (see "8 Dec 2026, end of the chat" and its "Live state", which are the newest and win; the section is a fresh-chat brief written before the merge, and its Phase 26 lines are updated here); before that, 8 Dec 2026, end of Phase 26's build, for a fresh chat; before that, 8 Dec 2026 with Phase 27 live and the no-testing-on-live rule (see "8 Dec 2026: Phase 27 is live"); before that, 4 Dec 2026, with Karlos's Phase 27 decisions (see "4 Dec 2026, later"); before that, after Phase 24 went live and the Phase 25 PR opened (see "4 Dec 2026"). Before that: 3 Dec 2026, after Phase 23 went live (see "UPDATE OF 3 DEC 2026, after Phase 23"; his second message that day is in "Karlos, 3 Dec 2026"); the older state below is as of 2 Dec 2026, after Phases 20 to 22 went live (`main` at `ebac8db`) ("UPDATE OF 2 DEC 2026" is newest, then "UPDATE OF 1 DEC 2026", then "STATE AT 29 NOV 2026"; older sections are history): Phases 1 to 17, the emailed sign-in code (PR #21), the Ottobay rebrand (PRs #22, #23, #25) and the header fix (PR #29) merged and live; the admin login is waiting on Karlos running `create-admin.mjs --new`; Phase 16 (car damage notes) is live and switched on since 1 Dec but untested on live (no cars on the board); Phase 17 is done and live; next is Phase 18 after Karlos compacts.

## 17 Dec 2026 (NZ): Phase 37 is live, Phase 38 is being built (newest; where it differs from anything below, this wins)
- **Phase 37 (Map) is merged and live:** PR #60, `main` at `445167a`, on 16 Dec 2026, 11:57 to 11:59 UTC (17 Dec NZ). Migrations `20261224000000_move_car` and `20261224000100_yard_blocks` applied; production deployment `dpl_zVE2bLwuhj5MXQH7wvqM9UjrpSMK`; app rollback target `dpl_EtFJMR4XbF3vzzybxbFGqWSHQFxN`; no Edge Function changes. After going live: 46 cars unchanged, 0 blocks, Office and Map looked at in a signed-in browser, nothing moved or edited there. Not done: real-phone and screen-reader testing.
- **Phase 36 live versions:** `send-alerts` v31 and `manage-staff` v26 (written into `phase-36.md`).
- **Sign-in works only on `ottobay.vercel.app`.** The old `groomers-bay.vercel.app` fails the robot check (Turnstile error 110200), so nobody can sign in there.
- **Phase 38 is built on branch `phase-38`, not merged, not live:** slices 1, 2 and 2b, plus the two Phase 37 gaps. What was built, the decisions, the live steps and the rollback are in `phase-38.md` ("Phase 38 done"). Seven migrations go on live first, then `send-alerts`, then the app; that order matters. Slices 4 to 9 are Phase 39 (`phase-39.md`).
- **Decided in Phase 38 (Karlos approved, 17 Dec NZ):** Off leaves paused jobs with their person; a paused job blocks turning a login off; Already groomed is for department managers and up; a Groom job already open when a car is sold is its final groom; Move shows only on the Map; the Photo column is on for everyone.
- **Connectors:** Karlos had 11 unused claude.ai connectors turned off on 17 Dec (Vercel and Supabase stay on).

## 16 Dec 2026, evening: Phase 36 is live, Phase 37 is built, Phase 38 is planned
- **Phase 35 (Cars) is merged and live:** PR #58 at `d233fd3`, on 16 Dec 2026 (details in `phase-35.md`, "Phase 35 done"). As the Phase 35 note left it, nobody had used the Cars page, the flags or Picked up with a real login on live; a manager should look over the 15 cars that were flagged.
- **Phase 36 (Jobs, mechanics, departments) is merged and live:** PR #59 at `96e151a`, on 16 Dec 2026 (NZ). Four migrations, `send-alerts` and `manage-staff` redeployed, and a production deploy. The function versions are `send-alerts` v31 and `manage-staff` v26; the deployment id and rollback target are in `phase-36.md` ("Phase 36 done"). Tracy or RJ still put each groomer in a department on the Staff page.
- **Phase 37 (Map) was built on branch `phase-37`; it is now merged and live (see the 17 Dec section above).** The Map has status buttons that filter the panels, search with rings and jump, Yard at a glance and one panel per yard; a car moves by Move then a bay, or by press, hold and drag (new `move_car`); groomers can start any waiting job when nothing is in progress; the yard editor has Road, Footpath, Building and Fence blocks. Two migrations go on live before the app: `20261224000000_move_car.sql`, then `20261224000100_yard_blocks.sql`. No function changes. The app can be rolled back on its own. Live steps, rollback, decisions, what differs from the mock-up and what is unverified are in `phase-37.md` ("Phase 37 done"). Test results are there too. On phones the zoom buttons now sit under the Map (Karlos, 16 Dec 2026), and the layout editor warns when someone else has saved the same yard.
- **Not yet tried:** moves and blocks against a real database through the app (live was only looked at, nothing moved), on a real phone and with a screen reader. The "still open" Map choices in `phase-37.md` section 0 were built on the mock-up's answers and are not confirmed.
- **Known limit:** a move that lands in the instant between a car form's read of the bay and its save is undone. Closing it needs `edit_car` to take "leave the bay alone", a migration; suggested for Phase 38, not yet in `phase-38.md`.
- **Phase 38 is planned, with an approved mock-up** (`docs/handoffs/phase-38.md` and `docs/handoffs/mockups/phase-38.html`): pause and hand over jobs, the two grooms, one car panel with every note and photo, job photo limits, the first-time tour, the Edit layout guide, and looking right on iPhone, iPad and tablets. It is built in a new session from `phase-38.md`, after Phase 37 is merged and live. The only open question for that session: split it into Phases 38 and 39 (slices 1 to 3, then the rest)? The advisor suggests yes.
- **How to work (Karlos, 16 Dec 2026):** one fresh session a phase, Opus 5.5 at medium effort as the advisor, few well-briefed workers, one security review at the end, no "still running" messages, and every question answered before the build starts. Ask before every push, pull request, merge, migration, function deploy and production deploy; never test on live.

## 16 Dec 2026: Phase 34 is live, Phase 35 built, Phase 36 mock-up approved (newest; where it differs from anything below, this wins)
- **Phase 34 (Sign-in) is merged and live:** PR #57 at `09a07b1`, applied to live on 15 Dec 2026 (details in `phase-34.md`). Not verified on live: a real Forgot password, Change email or Reset password with a real code.
- **Phase 35 (Cars) is built on branch `phase-35`, not live.** It was built in three pieces (database, Cars page, car form and Map pop-up) and merged on the branch; the notes are in `phase-35.md` and the piece files it links. Live steps and rollback are in `phase-35.md`.
- **Phase 35 decisions (Karlos):** a sold car stays until it is picked up, then is kept 30 days; Sold and Unavailable are flags, set only by sales and the manager roles; status is chosen once when a car is added ("Set status") and after that changes by jobs, with a Needs groom / Ready pair on the Map pop-up until Phase 36; a stock car is registered later by typing its rego; on a phone the car pop-up and form sit centred, not as a bottom sheet; the Cars page's columns are kept on the person's account; groomers have no Office tab.
- **Phase 36 (Jobs) mock-up approved on 16 Dec 2026:** the artifact "Ottobay designs: Phase 36 Jobs". Not started.

## 15 Dec 2026, night: Phase 33 is live (newest; where it differs from anything below, this wins)
- **Phase 33 (Alerts) is merged and live:** PR #56 at `1ba71ff`. On 15 Dec 2026 its three migrations were applied to live, `send-alerts` (v26) and `forgot-pin` (v22) redeployed, `main` deployed to production, and Karlos set `FEEDBACK_EMAIL_TO`. A feedback email arrived in the owners' inbox: the app's first email.
- **Still unproven on live:** the car moved alert, and phone alerts on a real iPhone.
- **Deploying functions:** the Supabase CLI on the PC is now signed in to the right account. Functions deploy with `supabase functions deploy <name> --project-ref <ref> --use-api --yes`, only after Karlos's OK.
- **Vercel:** the project is now named `ottobay`; production is https://ottobay.vercel.app (the old groomers-bay.vercel.app address still works).

## 15 Dec 2026, evening: Phase 34 started (newest; where it differs from anything below, this wins)
- **Phase 34 (Sign-in)** is on branch `phase-34`, cut from `phase-33`. Karlos approved the recommended answers; they are in `docs/handoffs/phase-34.md` and replace the Phase 34 notes in `phase-33.md`.
- **Teams:** every person belongs to a team (new cars, used cars, service, groomers), except the general manager, the branch manager and the admin. A new role, team manager (the used-car and new-car managers), edits only the sales people in their own team and otherwise works like sales.
- **Order:** teams in the database first, then the Staff page with teams, then password reset by code and own email change, then removing what is no longer used, then the alert wording.

## 15 Dec 2026, later: Phase 32 is live, Phase 33 started (newest; where it differs from anything below, this wins)
- **Phases 30, 31 and 32 are merged and live.** `main` is at `1c05965` (Phase 32 as PR #55). No database or Edge Function change in Phase 32. Signed-in checks on live were not done by the session (no testing on live).
- **Email:** a read-only check on 15 Dec found the app itself has still sent no email. Resend holds only the two test emails, one person has New job email switched on, and nothing has triggered it yet.
- **Designs:** the approved design page is the private artifact "Ottobay designs: Phases 33 to 37" (ask Karlos for the link).
- **Karlos's decisions of 15 Dec that override `phase-33.md`:**
  - On a break stays its own status: four dots, green Free, red Busy, amber On a break, grey Off shift.
  - Groomers will have no Office tab (My jobs, Map, Cars, Calendar). Done in Phase 35, when the Cars tab arrives.
  - The Cars page's column choices are saved on the person's account.
  - The used-car manager and the new-car manager each edit only their own team; a branch manager edits everyone. Teams are built in Phase 34.
  - Still open: what each job does to a car's status, and whether to add "Being filled".
- **Phase 33 answers:**
  - The "car moved" alert counts only a car going into a different bay or yard (later also a finished Move car job), not a new car, a removal or an edit. It goes to the person who moved it and to every manager (branch, general, and the used-car and new-car managers once teams exist).
  - Its Phone switch is on by default for managers and groomers and off for sales. Email is off by default for everyone.
  - "A job is flagged" stays as a sixth row, for managers only.
  - "A job I asked for is done" covers finished only; the started, picked up and back in the queue phone updates stop.
  - Email switches stay off by default and people's current choices are kept.
  - The inbox status "Working on it" is renamed "Reviewed" (label only).
  - The Staff page: groomers keep their status dot and word; non-groomer rows are blank in that spot (owner's decision, 15 Dec 2026).
  - Email is tested on the dev server with a separate dev-only Resend key that sends only to the owners' inbox.

## 15 Dec 2026: Phase 32 closed and sent to GitHub (where it differs from anything below, this wins)
- **Phase 32** is closed (last commit `ea1cd7d`) and pushed to GitHub as a pull request. It is not deployed. No database or Edge Function change.
- **Email alerts are switched on.** Karlos set the Resend secrets on live; a test email from the Ottobay sender arrived in the owners' inbox. The app itself has not yet sent one.
- **Phases 33 to 37 are planned** in `docs/handoffs/phase-33.md` (alerts, sign-in, cars, jobs, map). The three-colour system, the per-yard sample cars and the Map redesign moved to Phase 37.

## 12 Dec 2026: Phases 30 and 31 are live (newest; where it differs from anything below, this wins)
- **Merged:** Phase 30 as PR #53 (`44f9cb1`), Phase 31 as PR #54 (`b90e2ce`), docs PR #20 (public legal page drafts) as `c7d5fc6`. `check` and `database` were green on each; the red `Vercel` check is the Hobby-plan block.
- **Live database** (Supabase connector, Karlos's OK, file text compared with git by MD5 and size first): `revoke_service_role_save_yard_layout` (version `20261211213338`), `one_notes` (`20261211213517`), `car_note_cap_on_save` (`20261211213547`). They ran mid-morning NZ, not at a quiet time. Nothing was carried across (0 old change notes, 0 car notes beforehand). Live function bodies were not compared with the repo before replacement. No Edge Function changed. Detail: `phase-30.md`.
- **Production:** project `ottobay`, deployment `dpl_8MX1VzV57MvkTMwBPtyCrJwFFeJ4` of `main` at `c7d5fc6`, created as `kavapyramids` with the repo's numeric id `1465144148` as the git source. `/`, `/office`, `/groomer` returned 200 signed out on `ottobay.vercel.app` and `groomers-bay.vercel.app`; nobody signed in on live afterwards. Rollback: `dpl_HwTydmXe7LEsbKV5fb1UAjSapfJ4` (Phase 29).
- **Repo** renamed by Karlos to `kavapyramids/Otto-Bay` (old name redirects). Head branches now delete on merge; 51 merged remote branches were deleted; `main` and `feat/ottobay-own-app` remain.
- **Phase 32** (design refresh) is in progress on `phase-32`: local only and on the dev-server test copy, not pushed, and not to be deployed until every page is built and Karlos says so. Built: Reports, Office, My jobs, Calendar on a phone. **Next:** Map side panel, the three-colour system (teal, violet, berry; no violet avatar circles or button rings), a redo of the per-yard sample cars, then the PR. Phase 33 (sign-in tidy) follows.

## 11 Dec 2026, later: Phase 32, five pages to the approved design (newest; where it differs from anything below, this wins)
- **Karlos approved a mock-up for five pages.** They are built in this order: **Reports, Office, My jobs, Calendar on a phone, Map side panel**. Each page is built and tested on the test copy before the next starts, and the Phase 32 pull request opens only when all five are done. Branch `phase-32` from `phase-31` (`2698d3f`). Detail: `phase-32.md`.
- **His decisions:** average times everywhere, labelled "Average wait" and "Average job" (not median, not "typical"); 12px corners on page-level cards; headings in sentence case (Outfit), not small capitals; charts drawn by hand in SVG; groomer colours teal, violet, pink, then an "Other" grey for a fourth and beyond, as named tokens in Light and Dark; colour never the only cue (legends with names and totals, direct labels). Reports drops jobs by type, jobs by who asked and "sorted it myself".
- **Page 1, Reports, is built** (see `phase-32.md`): Today / 7 days / 30 days (7 by default, remembered per person) and a groomer filter; no migration, no extra rows fetched on live (the store already loads every task); who can see it is unchanged. The demo alone has 7 to 60 days of older history; the test copy keeps its one week.
- **Page 2, Office, is built** (12 Dec 2026, see `phase-32.md`): Today so far is a ring (done of today's total) and three tiles compared with yesterday by this time; each column has a day bar and the current job sits first under Now with a teal edge; "Flagged" is renamed **Needs a look** and holds flagged jobs only (Karlos decided: no "needs a groom, no job sent" rows). The right-hand order stays Done today, Needs a look, Recent activity. No migration, no query change.
- **Reports hour charts are fixed at 8 am to 6 pm** (Karlos, 12 Dec 2026), like the Office job chart; jobs outside still count in every total.
- **The sign-in tidy is now Phase 33** (unchanged from the section below).

## 11 Dec 2026: Phase 31 is the tidy batch
- **Phase 31 is a tidy batch** from Karlos's own testing: slimmer Office cards that open a pop-up with the details and the actions (priority, Edit, Cancel job moved off waiting cards), the Today so far chart fixed at 8 am to 6 pm, no "(optional)" on Day and Time, the Map key as a plain row with the per-yard lines gone, a By status / By location switch on the Map's car list, and the Calendar day as tall as the month. Detail: `phase-31.md`. Branch `phase-31` from `phase-30` (`3787e53`); no migration.
- **The queue moves along one:** Reports with charts is **Phase 32**; the sign-in tidy (listed below as Phase 31) is now **Phase 33**.

## 10 Dec 2026: Phase 29 is live, Phase 30 design approved and build started
- **Phase 29 is merged and live.** PR #52, merge commit `ab470c8`, production deployment `dpl_HwTydmXe7LEsbKV5fb1UAjSapfJ4`. Rollback is to promote `dpl_3zcNP89oxe7n5JP6WzqEMVvbhf1k` (Phase 28). No migration. Still unverified: the Map's free scroll on a real phone, the live-like copy surviving a dev-server reboot, and the `remove` command.
- **Phase 30 is the UI touch-up:** cleaner, simpler, fewer buttons, on brand. Not a redesign. Karlos approved the design from mock-ups on 10 Dec 2026. The full spec is in `phase-30.md` (the mock-up file was temporary, so the spec carries every value).
- **Karlos's decisions on 10 Dec 2026:**
  - Keep the real top-down car drawing on the Map and touch it up as a vector. Not Blender. He picks from options first. The mock-up's plain rectangles are not the design.
  - A picked toggle is teal (a teal outline on a light teal tint), not near-black.
  - Staff gets one "Manage" button per person, opening a sheet. "Add a person" is the page's one main button.
  - The Calendar shows an hour timeline for the picked day, with an "Any time" group for jobs that have no time.
- **11 Dec 2026, one place for notes (Karlos):** Damage notes became **Notes**, the car's only place for notes; the old one-line Note is gone. Migration `20261219000000_one_notes.sql` copies the old notes in and must be applied on live **before** the Phase 30 deploy (see `phase-30.md` item 28 and Live steps). Pending live steps for Phase 30: apply `20261218000000`, then `20261219000000` (at a quiet time; run its header's two counts before, and the `car_notes` count after), then `20261219000100_car_note_cap_on_save.sql` (review fix: the 30-a-day cap on notes sent through `save_car` and `remove_car`, and no `service_role` on either), then deploy, each with Karlos's OK by name. Apply `20261219000000` and `20261219000100` back to back in the same sitting: between them a note sent through the old save path is not capped. The admin's old notes are copied too (Karlos, 11 Dec 2026: "Just carry the notes across"; they become visible to all staff, shown as Office, and also stay on the admin-only log rows; `phase-30.md` item 35).
- **Later, not in Phase 30:**
  - Phase 31, the sign-in tidy: hide Reset PIN for people with no PIN, remove the old PIN-reset leftovers, a new `staff_without_pin()` function, drop `issue_setup_code`, `pin_reset_request` and `pin_reset_use`, then forgot password by email and an admin-job banner.
  - A first-time walkthrough for Edit layout that shows the first time someone opens Edit layout (not at sign-in).
  - An Expo / React Native prototype that shares the design tokens.
  - Calendar blocks for past days.

## 9 Dec 2026, later: Phase 29 decisions and server state (newest; where it differs from anything below, this wins)
- **Live-like copy decisions:** plain http on port 3200, reachable on the home network and the private remote-access network only; made-up sample names; a lockout after 3 wrong tries like live, with a clear-lockouts command; the database images are about 5.1 GB (more than the 2 to 3 GB guessed); the test stack's own ports (55321, 55322) are reachable on those networks and Karlos accepted that for made-up data.
- **Map free scroll:** one finger or a mouse drag pans the Map at every zoom, including full view. The page scrolls from anywhere off the map. Not yet tried on a real phone.
- **Older database test stack:** the pgTAP stack in the dev server's `ottobay` folder was found stopped with its images gone. Its images need pulling again before the next database test run.

## 9 Dec 2026: Phase 28 is live, Phase 29 is in progress (superseded where it differs from the section above; where it differs from anything below, this wins)

### Live state
- **`main` is at `8f6d6ea07fe6583c32f2554661fc6ebff6dece7c`** (merge of PR #51, 8 Dec 2026) and holds Phases 1 to 28. Phase 19 (native apps) was never built.
- **Phase 28 (the map editor rework) is merged and live since 9 Dec 2026 (NZ time).** Both migrations were applied through the Supabase connector, each with Karlos's OK by name: `bay_names` (file `20261216000000`, live version `20261208103148`, 19,149 bytes, MD5 `02da5320699e57bd552ea4af564e8ffa`) and `everyone_moves_cars` (file `20261217000000`, live version `20261208134135`, 6,074 bytes, MD5 `98924ec468788ef0e017642916e1bc83`). **Live now has 40 migrations.** Detail, rollback and lessons: `phase-28.md`, "Phase 28 done".
- **Live Edge Functions are unchanged:** `pin-sign-in` v11, `manage-staff` v18, `forgot-pin` v17, `send-alerts` v21.
- **Production deployment** `dpl_3zcNP89oxe7n5JP6WzqEMVvbhf1k` (`main` at `8f6d6ea`, created as `kavapyramids`, ready). All four production addresses point at it; signed-out checks of `/`, `/office`, `/groomer`, `/reset-pin` and an unknown path returned 200 on both `ottobay.vercel.app` and `groomers-bay.vercel.app`. The rollback target is `dpl_BS4pNewvy9qDZGtvDZXQHWEd7Lx5` (Phase 26). No testing was done signed in on live.
- **The Vercel project is now called `ottobay`** (id unchanged). Asking for `groomers-bay` by name returns not found; the old address still works.
- **Live data:** no cars, no jobs, 9 staff, 17 history rows.
- **The next migration must be named after `20261217000000`.**

### Phase 29 (in progress, local only)
- **Branch `phase-29`** (worktree `.claude/worktrees/phase-29`), cut from `main` at `8f6d6ea`. It has no upstream on purpose and nothing is pushed. Commits so far: the Phase 29 handoff (`77d4290`) and the map edge space (`efb77a4`). Plan, design, server changes and questions: `phase-29.md`.
- **Built so far:** extra map edge space (a third of the view past each edge at any zoom, none at full view, the yard never fully out of view). Nothing on the dev server has changed yet.
- **Designed, not built:** the live-like copy on the dev server (one address for the app and the API, a second local stack on its own ports, the functions served by that stack's own runtime, one script to refresh, reset, clear lockouts, check status and remove). The background service Karlos approved turned out to be unnecessary.

### Decided on 9 Dec 2026
- Plain http first, https later; the copy follows the branch in progress; lockouts like live (3 wrong tries) with a clear-lockouts command; reachable on the home network and on his phone through his private remote-access network; extra map edge space on the Map and the editor. (Full list and his words: `phase-29.md`.)
- Every role keeps all car permissions (add, move, remove, any status). This closes the two open car questions from Phase 28.
- Free gaps between sections on the Map: still not built and not asked for again.
- Quick repeat layout saves merging into one history entry: only on his word. Nobody asked.

### Still open for Karlos (details in `phase-29.md`)
- OK to download the stack's container images (about 2 to 3 GB, first start only)?
- The second stack's own ports will be reachable on the home and private remote-access networks, with the local stack's well-known default keys and made-up data only. Acceptable, or should a firewall rule leave only the web port open?
- Login names on the copy: Rosie and Charlie plus neutral made-up names for the two managers, or the usual sample names? Does he want an admin login there (he would make it himself)?
- One reboot test of the dev server to prove the copy comes back by itself?
- Map edge space: where exactly does it still feel stuck? (Most likely the Map at full view, where one finger scrolls the page by design, or a drag in the editor that starts on a section.)

### Karlos's own jobs
- Ask people with the app open to reload once, so they pick up the Phase 28 build.
- Try naming a bay, and the Layout changes section in History, signed in on live.
- The older list is unchanged: set up managers on the Staff page, signed-in checks of Phase 25, remove the leftover placeholder in the `job-photos` bucket if wanted, retire the old `groomers-bay.vercel.app` name (then update `TURNSTILE_HOSTNAMES` and the Turnstile widget), VAPID keys and Vault entries for push, Resend keys and a domain if email is wanted, and confirm the Auth hook (`public.refuse_password_sign_in`) is still on.

### What the next chat starts with
1. Read `loop-advisor-fable.md`, this section, `phase-29.md`, then `phase-28-plus.md`.
2. Get Karlos's answers to the open questions above (one message).
3. Then build Phase 29 from the design in `phase-29.md`: the app's `same-origin` address handling, the second stack and its script, the login seeding, the guide, checks and reviews. Stop and ask before every push, the PR, and each server change.

## 8 Dec 2026, evening: Phase 28 round two built, waiting for Karlos's OK to push (newest; where it differs from anything below, this wins)
- **State:** Phase 28 (the map editor rework) is pushed and open as **PR #51** at `35d83b3` (CI `check` and `database` green; the `Vercel` check is red, as expected on the free plan). After Karlos tested it, a **second round** was built and reviewed: it is on the local branch `phase-28` (worktree `.claude/worktrees/phase-28`), tip `57574d4`, **not pushed**. **Nothing is merged and nothing is live.** The test copy on port 3028 of the dev server shows `57574d4`, in demo mode (browser storage only). Detail, checks, reviews, limits, live steps and rollback: `phase-28.md`; screenshots in `docs/handoffs/screens/phase-28/` (36 files).
- **Karlos's decisions today (8 Dec 2026):**
  - Every role edits the yard layout, sales included, **and every role adds, moves, removes and sets the status of cars** ("a salesperson should be able to add or move a car, just like the groomers and the admins and the managers"). This replaces the earlier "groomers and the admin only".
  - Macrons are allowed in bay names ("Yes, please allow macrons").
  - No limit on how a layout can be changed, and a quiet "Layout changes" section in History that every role can read.
  - The editor pans past the yard's edge ("extra white space where you can drag to"); tapping empty space deselects.
  - The move arrows and the plus and minus steppers are gone; bay names are at most 10 characters and unique in a yard; "Add photo" stays on cars that have left the yard.
  - The dev-server copy with a real sign-in (a "live-like" test site) is **Phase 29**, ahead of the sign-in tidy.
  - Work emails go in through the Staff page as the admin, not by hand in Supabase.
- **Next steps, in order, each stopping for Karlos:**
  1. His OK to push the round-two commits to PR #51. Then replace the PR description (the seven sections `CLAUDE.md` requires; a draft was given to Karlos with the Phase 28 docs report) and wait for CI.
  2. Merge when CI is clean and green (his standing words; the red `Vercel` check is expected).
  3. The live steps in `phase-28.md`, each with his OK by name, Supabase and Vercel connectors only: apply `20261216000000_bay_names.sql` (19,149 bytes, MD5 `02da5320699e57bd552ea4af564e8ffa`); apply `20261217000000_everyone_moves_cars.sql` (6,074 bytes, MD5 `98924ec468788ef0e017642916e1bc83`); then the production deploy of `main`; then signed-out checks of `/`, `/office` and `/groomer`. Migrations go before the app. Rollback: app back first, then the cars migration, then the bay names one (see `phase-28.md`).
  4. Write the "Phase 28 done" note, update this file, `CHANGELOG.md` and `phase-28-plus.md`, then ask Karlos to compact or start fresh, and plan **Phase 29**.
- **Still open for Karlos** (in `phase-28-plus.md`): should every role be able to remove a car that is on a job in progress? Should every role be able to mark a car Ready? Free gaps between sections on the Map (half a day to a day)?
- **Next migration** must be named after `20261217000000`.

## 8 Dec 2026, later: Phase 28 first round built (superseded by the section above)
- Phase 28's first round was built and reviewed at `93cc5b0` and pushed as PR #51 at `35d83b3`. Where it said sales could not add or move cars, that changed in round two.

## 8 Dec 2026, end of the chat: where things stand for a fresh chat (newest; where it differs from anything below, this wins)
Karlos is moving to a new chat because this one is too long. Read this section, then `loop-advisor-fable.md` (its "Where we are" now points here) and `phase-28-plus.md`.

### Live state
- **`main` is at `43bf29781f4a3cef712bc7fcb6500298ccb1aa30`** (merge of PR #50) and holds Phases 1 to 27 (25, 26 and 27 live). Phase 19 (native apps) was never built.
- **Phase 26 (Calendar month grid, plus "staff see Office for the admin's actions") is merged (PR #50, `43bf297`) and LIVE since 8 Dec 2026 (about 00:22 to 00:37 UTC).** Detail, checks and rollback: `phase-26.md` ("Phase 26 done").
- **Live Edge Functions:** `pin-sign-in` v11, `manage-staff` v18, `forgot-pin` v17, `send-alerts` v21.
- **Phase 26's migration** `admin_actions_hidden` is recorded on live as version `20261208002413` (the file is `20261215000000`; MD5 `f26fb3caed26bc9079076197a300c39a`, 10,649 bytes). Live has 3 cron jobs now (`remove-old-board-pings` is one).
- **Production deployment** `dpl_BS4pNewvy9qDZGtvDZXQHWEd7Lx5` (sha `43bf297`, READY); the rollback target is the previous `dpl_CX1C1SxqVcdEPo16iHVUjiNzHX4s`.
- **The next migration must be named after `20261215000000`.**
- **This notes commit** sits on the local branch `phase-28` (worktree `.claude/worktrees/phase-28`), unpushed, and rides in the Phase 28 PR.
- **Phase 27's migration** is recorded on live as version `20261204173506` (name `password_sign_in`; the file is `20261214000000`).
- **Production is deployed by hand** through the Vercel connector (the free plan blocks git deploys of `karlos-h` commits), so a red Vercel check on a PR is expected, not a failure.
- **Live data:** no jobs and no cars. History has 13 rows, all real set-up.

### Phase 26 steps (all done 8 Dec 2026, each with Karlos's OK; details in `phase-26.md`, "Phase 26 done")
- [x] 1. Push the branch and open the PR (PR #50). Title `PR #<n> - Phase 26: ...`.
- [x] 2. Merged (`43bf297`) when CI was clean and green (his standing words: "merge when clean and green"). The red Vercel check is expected.
- [x] 3. Applied through the Supabase connector (live version `20261208002413`): `apply_migration` `admin_actions_hidden` (`20261215000000_admin_actions_hidden.sql`; check MD5 and byte count first; note the live version for the rollback).
- [x] 4. Redeployed `send-alerts` v21, then `forgot-pin` v17 (Supabase MCP; never between 03:55 and 06:00 UTC).
- [x] 5. Production deploy of `main` through the Vercel MCP (git source `kavapyramids/Groomers-Bay`, ref `main`, the merge sha, production). The migration must be live first.
- [x] 6. Signed-out checks: `/`, `/office` and `/groomer` return 200. Signed-in checks (the Calendar, "Office" naming, live board pings in a browser) were NOT done on live (no testing on live) and neither Edge Function was called; they were covered by dev-server tests only. Signed-in checks are Karlos's.
- [x] 7. "Phase 26 done" is in `phase-26.md`; this file and `CHANGELOG.md` are updated. Next: ask Karlos to compact or start fresh.

### 8 Dec 2026 events
- Karlos asked for test data on live to be cleared. A read-only count found no jobs or cars on live, only 9 history rows from a 5 Dec car test (made-up rego). They were deleted with his confirmation. Live history now has 13 rows, all real set-up. His job tests had run on a browser-only test copy, not on live.

### Decisions made 8 Dec
- **No testing on the live site.** Test on the dev server's test copies (browser storage only). A full test copy with its own database was offered, not agreed: ask before building it.
- **Karlos approved the Phase 26 push, PR and merge once clean and green** (8 Dec 2026: "I think phase 26 is ready for a push ... and we can go ahead with that. Once it's clean and green, we can merge to main."), then the three live steps ("Yes, run all three"). All done.
- **The queue after Phase 26 is decided** (map editor rework, sign-in tidy, forgot password by email, a second test copy with a real database, an in-app banner for admin-sent jobs; native apps on the back burner). Work continues in a new chat from `phase-28-plus.md`, which holds the queue, how he wants the work run, and the points still to confirm with him.
- **Staff see "Office" for what the admin login did.** Only the admin login sees its own actions, including actions on staff logins (temporary passwords, PIN resets, unlocks); a general manager does not. Accepted risk: Karlos was asked twice and answered "admin only". The admin's name is hidden, not secret (ids stay readable in the database).

### How Karlos wants the work run (standing rules)
- **The main chat is advisor only:** it thinks, decides, briefs workers and talks to Karlos. It does not edit code, run commands or read code itself.
- **Sub-agents do the work, with the model matched to difficulty:** a cheap model for lookups, a mid one for most building, docs and UI, the strongest for migrations, row-level security, sign-in, Edge Functions, security and every live step. Reviewers check after building. One committing worker per worktree.
- **Plan first and wait for his go-ahead.** Stop and ask before every push, PR, merge and each live step, by name. A report or file is never his approval.
- **One push and one PR per phase;** small fixes ride along in the current phase's PR. PRs open and merge in phase order.
- **Heavy checks (full tests, end-to-end, the local database) run on the dev server, not the PC.**
- **Live steps go through the Supabase and Vercel connectors only,** never the CLIs or the SQL editor. Migrations are pure ASCII; compare MD5 and byte count before applying.
- **After a phase is merged and live,** write the notes and ask him to compact or start fresh.
- **"Demo site" means the separate pitch site.** Plain-English summaries; NZ spelling; no em dashes; first names only.

### Open small questions and reminders for Karlos
- After he tests the map editor: should a tap on an empty bay only select its section, or also mark the bay? Is one bay per arrow tap right? Should "Add photo" show on cars that have left the yard?
- Hide "Reset PIN" for someone with no PIN (needs a database read).
- Should the daily sign-in caps also cover email and PIN, and Change PIN?
- One end-to-end test ("a groomer lands on the Map after signing in" in `map-zoom`) failed once on 8 Dec and could not be reproduced.

### Karlos's own jobs
- Set up managers on the Staff page (work email, temporary password); the managers then set up their staff. Two people sign in at the yard early so the yard's internet becomes trusted.
- Signed-in checks of Phase 25.
- Remove the leftover placeholder in the `job-photos` storage bucket in the dashboard, if wanted.
- Retire the old `groomers-bay.vercel.app` name (then update `TURNSTILE_HOSTNAMES` and the Turnstile widget).
- VAPID keys and Vault entries for push alerts; Resend keys (and a domain) if email is wanted.
- Confirm the Auth hook (`public.refuse_password_sign_in`) is still on in the dashboard.

### Later ideas (none scheduled)
- Forgot password by email (needs email set up first).
- A database tidy of the old setup-code objects, `/reset-pin` and `forgot-pin`.
- Manager-only bay renaming.
- Native apps (Phase 19), on standby until Karlos says.
- A full-database test copy on the dev server.

### Superseded older lines
Older sections still say "demo mode is still on", mention `check-live.mjs`, "Reset demo data", setup codes, PIN-only sign-in as the main way in, and "Phase 26 waits for Phase 25". All are history: the demo switch and `check-live.mjs` are gone (Phase 24), setup codes are gone (Phase 27), sign-in is work email and password first, and Phase 26 comes after Phase 27.

## 8 Dec 2026: Phase 27 is live (superseded where it differs from the section above)
- **Phase 27 is merged (PR #49, `69e8894`) and live** since 5 Dec 2026: the migration, `pin-sign-in` v11, `manage-staff` v18 and the production deployment. Karlos signed in as the admin and tested the board. The order on `main` is Phase 25, then 27, then 26 (Phase 26, the Calendar's month grid, is rebased onto it and waits for its PR).
- **Set-up of staff on live is in progress this week:** the first round of managers and staff goes through the Staff page (`phase-27.md`, section 21, steps 6 to 10).
- **New standing rule from Karlos (8 Dec 2026): no testing on the live site.** Testing happens on the dev server's test copies, so live data and history stay clean.
- Live migrations are applied through the Supabase MCP only, with Karlos's OK. Live stamps its own migration version (Phase 27's is `20261204173506`, not the file's `20261214000000`).

## 4 Dec 2026, later: Phase 27 decisions and its PR (newest; where it differs from anything below, this wins)
- **Phase 24 is done** (step 10 is superseded by Phase 27). **Phase 25 is merged (PR #48) and live;** Karlos's signed-in checks on live are still open.
- **Karlos's decisions for Phase 27 (4 Dec 2026):**
  - Sign-in is work email and password first, PIN second.
  - New and forgotten passwords come from the Staff page buttons (Make temporary password, Reset password).
  - Passwords need at least 8 characters, and the common ones are refused: the SecLists 10k list, checked by the server only.
  - A temporary password is removed after 5 wrong tries and runs out after 48 hours.
  - Sign-in changes in History are for general managers and the admin only, in the database as well as on screen.
  - The first round on live goes through the Staff page: the admin sets each manager's work email and makes their temporary password, then the managers do the same for their staff. `scripts/issue-passwords.mjs` is a fallback only.
  - Phase 27 ships before Phase 26.
- **Later idea, not built:** "Forgot password" emailing a reset to the work email, once email sending is set up.
- **Phase 27's PR is open;** every live step waits for Karlos's OK by name (`phase-27.md`, section 21).

## 4 Dec 2026: Phase 24 live, Phase 25 PR open
- **Phase 24 (onboarding) is merged and live.** PR #47 merged at `cd18c28`. Live steps 1 to 9 were done on 4 Dec 2026 (NZ time): both migrations applied, the three PIN functions deployed, production deployed, a setup code proved on live by Karlos, and every PIN except the admin's cleared (8 logins now show Not set up; the admin is unchanged). **Still to do: step 10,** Karlos signs in as the admin and gives RJ and Tracy their setup codes. Phase 24's done note waits for that.
- **Karlos's decisions of 4 Dec 2026:**
  - PRs are opened and merged in phase order (Phase 25 before Phase 26).
  - Heavy checks (the full test runs, end-to-end, the local database stack) run on the dev server, not the PC.
  - The calendar heading stays outside the inverted panel.
  - Damage-note photos: any staff member adds a photo to any note, at any time, at most 3 a note in total ("anyone can add a photo or add a note", "3 photos per note, not per user, just in total").
- **Phase 25 (yard map redesign, plus adding photos to a note later)** is reviewed and its PR is open. Its migration `20261213000000_note_photos_later.sql` must be applied to live **before** the merge and deploy, each step with Karlos's OK by name (`phase-25.md`, live steps).
- **Phase 26 is built and reviewed;** its PR waits until Phase 25 is merged.
- **Open questions for Karlos:**
  - Layout editor: should a tap on an empty bay only select its section (now it also marks the bay)?
  - Layout editor: is one bay per arrow tap the right move step?
  - Should Add photo show on the notes of cars that have left the yard (it does now)?

## 3 Dec 2026 (evening): Phase 24 built, waiting for review
- **Phase 24 (onboarding) is built on `phase-24-onboarding`, not merged and nothing live.** First sign-in is a single-use setup code (8 characters from a 31-symbol alphabet, shown `XXXX-XXXX`, 30 minutes, stored only as a keyed hash). Tracy, RJ or the admin shows it from the Staff page; the person makes their own 8-number PIN at `/setup`. Managers never see a PIN. The button says "Setup code" for people who are not set up and "Reset PIN" for everyone else.
- **One weak-PIN rule for everyone** (`isWeakPin` in `_shared/guard.ts`); PINs are exactly 8 numbers; `LEGACY_RAW_PINS` is off and `SIGN_IN_PIN_MIN` is 8.
- **Slice 7 migration `20261212000000_remove_switches.sql`:** the demo switch and the car notes switch are gone. Car notes are on while the guard trigger and bucket are correct. `check-live.mjs` is deleted.
- **Copy button** beside the setup code (copies the display form, says "Copied", or "Copy didn't work. Read the code out instead." if the clipboard refuses; nothing is logged).
- **The "floating bar" on phone screenshots was a full-page capture artefact,** not a layout fault: the fixed tab bar sits at viewport-bottom, so a full-page shot puts it mid-image. Measured clearance at 390x844 is 140 px. Every Phase 24 phone screenshot is retaken as a true viewport shot, with a second scrolled shot for long pages.
- **Flaky 5 s test timeouts:** cause was `userEvent`'s default per-keystroke timer hop, slow under load. The Staff and set-up tests now use `userEvent.setup({ delay: null })`; the CarNotes list test waits for its notes. Three full runs green.
- **`scripts/create-logins.mjs` no longer sets or writes PINs;** sample logins start Not set up. Docs (`CLAUDE.md`, `README.md`, `phase-24.md`) are brought in line, and `phase-24.md` has the live steps in order with named approvals.
- **Still Karlos's call:** each live step in `phase-24.md` (migration, function redeploys, clearing PINs, Auth hook) needs his OK at the time.

## UPDATE OF 3 DEC 2026, after Phase 23 (newest; where it differs from anything below, this wins)
- **Phase 23 (clean-up) is merged and live:** PR #46, merge commit `e39822c`, production deployment READY, `/`, `/office` and `/groomer` checked on the Ottobay address. No migration and no function deploy in the phase. Demo mode is still on.
- **Next: Phase 24, onboarding** (first-time sign-in with a setup code). The plan is `phase-24.md` on branch `phase-24-onboarding`; nothing is built yet and it waits on Karlos's answers to its questions.
- **Then: the yard map redesign,** planned by another worker on branch `phase-25-yard-map` (its plan is written there, not here). If both phases add a migration, the one merged second is renamed to sort after the other.
- **Native apps (Phase 19) are on standby** until Karlos says. **The assistant comes much later.**
- **Open items for Karlos:**
  - Playwright's system libraries on the dev server (the end-to-end tests can't run there until they're installed; ask him before installing anything).
  - Retire the old web address, and update `TURNSTILE_HOSTNAMES` (and the Turnstile widget's hostnames) to match.
  - VAPID keys for phone alerts (live is still missing them).
  - The dev server's demo copy is stale because its deploy script fails.

## Karlos, 3 Dec 2026
- No separate PR for the Phases 20 to 22 docs: they ride in the Phase 23 PR.
- Order: Phase 23 (clean-up), then onboarding, then native apps (Android first, then iPhone). He mentioned Expo Go; the route is not decided.
- The assistant comes much later, after the domain and both app builds.
- The domain is not bought. Build around it.
- Docker is no longer on his PC. Development moves to a remote dev server (details to come). The local stack and the database proofs now run there, on Supabase CLI 3.5.0.
- **Later answers, 3 Dec 2026:** fold choices stay after sign-out (no change). The stale "For" choice stays as it is. Knip was run once after all (a one-off, nothing added to the project). Native apps are on standby until he says. Onboarding is next.
- Onboarding request: clear every PIN except the admin's, managers add work emails, each person sets up on first sign-in.
- **Answers, his second message of 3 Dec 2026:**
  - Read-only comparison of the live migration history against the repo: approved, running.
  - Phase 17 deferrals: only the front-end ones go in Phase 23. The logo fix is being done (deferral 9). Fold choices after sign-out, device time against yard time and the stale "For" choice each need a decision from him first. Unused exports needs his OK for a one-off tool run.
  - Phase 23: keep the rego behaviour and the four reminder defaults as they are.
  - **Onboarding (the phase after 23):** first sign-in is by a single-use setup code that a manager (or the admin) shows from the Staff page, valid 30 minutes ("24 hours is a bit too long"). Emailed codes come later, when the domain exists. Everyone's PIN except the admin's is cleared at that phase's release, in step with the new sign-in, with his OK by name. Then native apps.
  - **Native apps:** an Expo Go preview on his iPhone is fine, but the App Store and Google Play apps must be proper native builds. Android first.
  - The dev server's notes are kept outside the repo (known to the lead; nothing is copied from them into this repo). If a CLI needs installing, ask him first; he installs it.

## UPDATE OF 2 DEC 2026 (newest before 3 Dec; where it differs from the sections below, this wins)
Phases 20, 21 and 22 and PR #42 are merged and live. `main` is at `ebac8db`.

### What is live (2 Dec 2026)
- **PR #42 (job photo delete):** merged as `4253ebe`; its migration was applied to live on 1 Dec. **Phase 20** (tour and the `ottobay.vercel.app` fallback address): PR #43, `d619ee5`, live 1 to 2 Dec with `send-alerts` v17 and `forgot-pin` v12 (production `dpl_8jrh6MgtW9Cjn541Q4S4CfGZC4r8`).
- **Phases 21 and 22** went live together on Wed 2 Dec from 8:20 pm NZDT. Phase 21 (PR #44, `b64f2fa`) is the Profile area, front end only. Phase 22 (PR #45, `ebac8db`) is the alert switches and day-before reminders: migration `20261210000000_alert_settings` applied once through the Supabase MCP (live version `20261202072705`, identical to the file), `send-alerts` v18, `forgot-pin` v13, production `dpl_FN9ReXmf1dGu9ftnb3q5hptSeqKx`. Detail, the post-apply checks and the first-reminder queries are in `alert-settings.md`.
- **First reminder run: Thu 3 Dec 2026, 5:00 to 5:50 pm NZDT.** Check it that evening with the read-only queries in `alert-settings.md`.
- **Open product questions for Karlos:** reminder phone alerts start on for everyone; a switched-off alert still shows its banner in the open app; a job booked for tomorrow after 5:50 pm gets no reminder; failed reminder sends are not retried.

### Order from here (Karlos)
- **Phase 23 (clean-up) next, then Phase 19 (native apps) last.**
- Karlos is doing the old-address removal and the renaming himself. **`ottobay.vercel.app` must be in `TURNSTILE_HOSTNAMES` before the old address goes**, or sign-in stops working on the new one.

### Found during the go-live, for Phase 23
- **`src/data/database.types.ts` is a hand-kept subset** that no longer matches the type generator. It is missing `car_notes`, `car_note_photos`, `feedback`, `feedback_replies` and several functions. Live has two `update_task` overloads (8 and 9 arguments).
- **Six older migrations on live differ from the repo files in small ways (checked read-only on 3 Dec: 27 of 33 are byte-identical; names `realtime_log_only`, `staff_management`, `push_alerts`, `audit_hardening`, `feedback`, `gm_manages_managers`; none differ in behaviour; no repo edit or live repair needed; grants, policies, triggers, indexes and columns not yet checked; detail in `phase-23.md`, item 2):** trailing newlines, stripped header comments, `feedback` applied from before the ASCII commit, and `gm_manages_managers` applied only in part on purpose. Compare each before relying on either copy.

---

## UPDATE OF 1 DEC 2026 (newer than the state section below; where they differ, this wins)
Facts as Karlos reported or as checked on the Phase 18 branch. Phase 18 (PR #40, `614cc63`) is merged and its migration is applied to live; see the Phase 18 release line below and `phase-18.md`.

### What changed on live and in Karlos's setup (1 Dec 2026)
- **`ottobay.vercel.app` now works for sign-in.** The Turnstile widget and the `TURNSTILE_HOSTNAMES` secret hold both addresses.
- **`PIN_PEPPER` was replaced on 1 Dec** because the saved copy was lost. Karlos holds the new copy outside Supabase. The SHA-256 digest of the new value starts `328a290d` (digest only; the value is never written anywhere in the repo or chat).
- **The admin login `kpadmin` was made by Karlos and has signed in.**
- **RJ, Tracy, Eyad and Martin were reset by `kpadmin` from the Staff page.** Confirmed in the live staff history on 1 Dec 2026 (read-only check): all four PIN resets are there.
- **Damage notes with photos are switched ON on live** (`private.settings.car_notes = true`, since 1 Dec 2026), but they are still **UNTESTED on live**. The live board has had no cars since the planned Phase 12 clean-out on 26 Nov ("the live board starts empty"), and `add_car_note` refuses a rego that is not on the board, so live has never stored a car note or a car-note photo (0 rows, 0 objects; checked read-only on 1 Dec). To test: a groomer or the admin first adds a car on the Map, then adds a note with a photo, views it on a second device, and a manager deletes it.
- **What WAS proven on live on 1 Dec 2026: a job photo.** RJ created a job, Eyad finished it with a photo, RJ saw it (1 object in `job-photos`), with the `car_note_file_guard` trigger in place. This closes the "not verified on live" item from 29 Nov for upload and display; delete is still not possible in the app.
- **Demo mode is still ON on live**, so "Reset demo data" would put 11 sample cars and sample jobs back. Turn it off before a yard uses the board for real.
- **A job can name a rego with no car on the board** (by design so far).
- **Phase 18 release (1 Dec 2026):** PR #40 merged as `614cc63`. Migration `20261208000100_car_body_type.sql` applied to live as version `20261130210459`; the fingerprint matched the committed file (MD5 `8ca616e50b086ad61e2933f30fbdbc2c`, 3871 bytes). CI on the PR: `check` and `database` passed; the red `Vercel` check is the Hobby-plan block. Production serves `main` at `614cc63` (deployment `dpl_FgVvu4KymZR8zn46zCwiUzUBUdcs`) since 1 Dec 2026; detail in the Phase 18 done note (`phase-18.md`). On the merge commit `check` passed first time; `database` failed once at `supabase start` (port 54322 in use, no tests ran) and passed on one re-run.
- **There is no in-app delete for job photos** (deferred since Phase 6). Karlos approved building one for managers, general managers and the admin straight after Phase 18.
- **Home-screen icons were checked and are already Ottobay.**
- **Supabase CLI:** Karlos's PC now has v3.4.0 on PATH, while CI and the local proofs still use 2.122.0 (kept at `~/scoop/apps/supabase/2.122.0`). Moving to v3 is a queued job. **Update, 3 Dec 2026: done in Phase 23, pinned to 3.5.0 (CI and the dev server's local stack); the types file is regenerated and checked in CI.**
- **Live is missing `RESEND_API_KEY`, `EMAIL_FROM`, `APP_URL` and both VAPID keys**, so no emails and no pushes are sent.
- **Email is parked (Karlos, 1 Dec 2026).** He has signed up to Resend and wants emails sent from an Ottobay address with replies forwarded to their Gmail, but he owns no domain yet, so Resend setup (the domain, its DNS records, `RESEND_API_KEY`, `EMAIL_FROM` as an Ottobay sender, `APP_URL`, and forwarding replies to Gmail, for example with Cloudflare Email Routing) is "later down the line", not a queued next job. **Buying a domain is the first step and is Karlos's call.** Reply emails for feedback stay parked for the same reason.

### Order of work and decisions (1 Dec 2026, later in the day)
- **Order, decided by Karlos:** Phase 20 (phone alerts on live plus a walkthrough tour) now, then a clean-up phase, and Phase 19 (native apps, Android first, then iPhone) last.
- **PR #42 (job photo delete):** its migration was applied to live on 1 Dec 2026 and verified. The merge and the production deploy are still waiting.
- **Clean-up phase list gains two items:** a line-by-line comparison of the live `audit_hardening` migration against the repo file (the live copy looks comment-stripped), and a note that live `feedback` and `gm_manages_managers` differ from the repo for known reasons.
- **Tour decisions:** shown once to everyone, per device (not per account), with a replay from Profile ("Show me around"). Detail in `phase-20.md`.

### Queued follow-ups (in the order Karlos has approved, none started)
1. Phase 18 is released (1 Dec 2026). Still open: staff should reload open tabs; damage notes and car icons are not yet seen with real cars on live (the live board has none).
2. In-app delete for job photos (manager, general manager, admin), straight after Phase 18.
3. ~~The `PRODUCTION` constant in `forgot-pin` and `VAPID_SUBJECT` in `send-alerts` changed to the new address.~~ Done in Phase 20 and live (`send-alerts` v18, `forgot-pin` v13). Only `APP_URL` is left; it is set with the email setup, so it waits for that.
4. Moving the Supabase CLI and CI to v3 (re-run the local proofs on the new version).
5. VAPID keys on live (needed for pushes).

### Parked (later down the line)
- Email: buy a domain (Karlos's call), then Resend setup and reply forwarding, as above. Until then no emails are sent and Forgot PIN says to ask Tracy or RJ.
- Reply emails for feedback (parked for the same reason).

---

## STATE AT 29 NOV 2026 (read this first; the sections below are history)
Written just before Karlos compacts the session. A fresh session with no memory should be able to carry on from here.

### What is live
Production serves `main` at `614cc63` (deployment `dpl_FgVvu4KymZR8zn46zCwiUzUBUdcs`, deployed 1 Dec 2026; before that `f6cc8a3`, `dpl_6NXxZoheBKDD3jvgN7tsnpaREdTX`, 29 Nov) on both `groomers-bay.vercel.app` and `ottobay.vercel.app` (unless Karlos has since approved another deploy; docs-only merges after that change nothing live). Phases 1 to 18 are in `main` and live. Demo mode is still ON on live; never press "Reset demo data" and never run `scripts/check-live.mjs` (retired).
- **Phase 13 (admin role):** live, but the admin login does NOT exist on live yet. Karlos must run `scripts/create-admin.mjs --new` himself in PowerShell. Until then nobody can read feedback on live.
- **Emailed sign-in code (PR #21):** live 28 Nov; sends nothing until `RESEND_API_KEY` and `EMAIL_FROM` are set.
- **Ottobay rebrand (PR #22 brand kit, PR #23 app) and the PIN box width fix (PR #25):** live, done by another session.
- **Phase 14, calendar of booked jobs (PR #28):** live 28 Nov. Migration `booked_jobs` (live version 20261128034722), `send-alerts` v12, `forgot-pin` v7.
- **No site name in the header (PR #29):** live 28 Nov.
- **Phase 15, feedback (PR #30 and PR #31):** live 28 Nov. Migration `feedback` (live version 20261128081627). The text applied on live is byte for byte the PR #30 version (MD5 `de9e2043ecf9db98d8730b002798b44f`, 18660 bytes); the repo file is the escaped form (MD5 `76781da28388d3161210690152dada6b`, 18786 bytes); same behaviour, proven on live (63 code points trimmed).
- **Phase 16, damage notes with photos (PR #33):** on live 29 Nov and SWITCHED OFF. Migrations `car_notes` (live version 20261128112926, MD5 `11a8a715bb31021c7363c92dc1017858`) and `car_note_file_guard` (live version 20261128113048, MD5 `a34301484f2d1d7648e8462cb6aebf2e`); production deployment `dpl_G9KK6tFrcLHPvq6asre5iKSDebjp`. `private.settings.car_notes` is false; the guard trigger is on `storage.objects`.
- **Docs PRs merged:** #19, #24, #32, #34.
- **New address:** `ottobay.vercel.app` was added to the existing Vercel project `groomers-bay` as a second production domain on 28 Nov and serves the same build. Sign-in does NOT work there yet. Never remove either `vercel.app` name from the project (that releases it).

### Phase 17: DONE and live (three PRs, Karlos's plan of 29 Nov)
- **PR A (PR #35, tests and CI): merged 29 Nov, nothing to deploy.** CI has a second job `database` running pgTAP (1200 checks), the claim-race check and the storage proof; e2e runs against a built bundle; actions pinned to SHAs; Supabase CLI pinned to 2.122.0 (local Storage v1.84.19).
- **PR B (PR #36: fonts from `public/fonts`, Google removed from the CSP, arrow keys and a screen-reader hint on the yard map):** CI green; Karlos said "merge the PR" on 29 Nov and it is merged into `main` (merge commit `0bf034a`). **Deployed to production on 29 Nov 2026 with Karlos's OK:** deployment `dpl_28no8DKiB3TiWK1bTmdS5yR7u1fo` of `main` at `2b39d72`, serving both addresses. Real headers checked on both: the CSP lists no Google host and has `font-src 'self'`; all six security headers match `vercel.json`; the six font files match their recorded SHA-256 values and carry the cache header.
- **PR C (small database clean-up and the leftovers): PR #38, merged 29 Nov as `f6cc8a3`.** It holds migration `20261208000000_drop_old_update_task.sql` (drops the 7-argument stub), `actions/checkout` v7.0.1 and `actions/setup-node` v7.1.0 (Node 24; the older-runtime warning is gone), the reduced-motion fix for the yard scroll, and a final status for every Phase 11 leftover in `phase-17.md`. **Live, each step with Karlos's OK:** the migration was applied once after a fingerprint check (the text the database received matched the repo file: MD5 `36c99cf3936d469c5bcc3a0ad216e8fe`, 588 bytes), recorded on live as version 20261129021650; the 7-argument `public.update_task` is gone and only the 8- and 9-argument forms remain, unchanged. Then production deployment `dpl_6NXxZoheBKDD3jvgN7tsnpaREdTX` of `main` at `f6cc8a3`, serving both addresses; `/`, `/office`, `/groomer`, `/calendar`, `/feedback` and `/yards` returned 200 on both; the CSP still lists no Google host. No Edge Function deployed; `private.settings.car_notes` still false; demo mode still on; no data written.
- **Checks:** CI on `main` at `f6cc8a3`: both jobs green (`check` and `database`). Final local checks: 876 unit (also in UTC) plus 7 script tests, 131 end-to-end passed with 7 skipped, 1204 pgTAP in six files, the claim-race check, the storage proof 33 of 33, typecheck, lint (2 known warnings) and build clean. `scripts/check-live.mjs` now refuses to run at all (retired).
- **Not verified by anyone:** a real iPhone, Safari or Firefox for the self-hosted fonts; a screen reader on the yard map; a real job-photo upload and delete on live since the Phase 16 file guard went onto `storage.objects`.
- Docs PRs in between: #34 and #37. Every remaining leftover has a final status in `phase-17.md` (done already, fixed, or deferred to the clean-up week after Phase 19, the onboarding phase, or the paid plan).

### Karlos's decisions this session (dated, in his meaning)
- **28 Nov:** the app is Ottobay, Karlos and Eyad's own product. The first client is only ever a client, never a partner, and is named only in private documents. No site name in the header. Demo data keeps its current car makes for now because the first demo is for that client; later clients each get their own demo site.
- **28 Nov, Phase 14:** a booked job appears at midnight yard time on its day; no pushes for booked jobs for now. Defaults shown and not changed by him: the same people who can send a job can book; edit and cancel as for a queued job; week view on wide screens and a day list on phones; all roles see the Calendar; 90 days ahead; a booked job does not mark its car as on a job until its day. Going Off leaves a groomer's future booked jobs with them; Hide, a role change or turning a login off moves them to Any groomer.
- **28 Nov, Phase 15:** an optional Bug, Idea or Like picker. **Only the admin login reads feedback.** His words: when Eyad logs in as himself "he will just be a groomer using the normal permissions. But when he logs in as admin, he will see it... Please don't give him any more permissions than his normal." No personal login ever gets a privilege flag; the reader list stays empty and unused. **29 Nov:** there is ONE admin login, a single super admin known only to Karlos and Eyad; no separate admin logins.
- **Phase 15 defaults that shipped and he has been shown but not explicitly confirmed:** anonymous feedback shows to the admin from the next yard day; the extended anonymous notice (it ends by saying the people who run Ottobay's servers could still work out when it was sent and who sent it); replies appear in the app only (emailing replies to the sender's work email is not built; he asked about it; still open); named sends 10 a day per person, anonymous 50 a day for the shop; the sender cannot answer a reply.
- **28 and 29 Nov, Phase 16:** a new damage note on a car, separate from the move note; anyone signed in can add one; off until the paid Supabase plan. **29 Nov, his clarification:** build the foundation for holding photos now, but nobody can add photos until the paid plan; "in the background, it will be built". That is what shipped. Whether to lock the Map's car sheet during uploads is parked until photos are on.
- **28 Nov:** web address `ottobay.vercel.app` chosen.
- **29 Nov, Phase 17:** three PRs (A tests and CI; B fonts and map keys; C small database clean-up). The job-photos storage gap waits for the paid plan. Turning off old-style and short PINs (`LEGACY_RAW_PINS`, `SIGN_IN_PIN_MIN`) waits for the onboarding phase. Fonts: download and self-host approved. Not in Phase 17: migration-history repair and any Supabase GitHub integration, real thumbnails, bundle size, the first-client name scrub.
- **29 Nov:** he wants the session compacted with notes saved BEFORE Phase 18 starts.
- **Later ideas** (in `future-ideas.md`, not scheduled): first sign-in by work email with an emailed code, then "create a PIN you'll remember", then a walkthrough guide; admin logins set up by hand in the database; everyone else's work emails loaded by Karlos and Eyad; clearing everyone's PINs only at that phase's release, with his OK by name; a chatbot (text first, voice later) that fills forms and asks for confirmation. **Karlos asked to be REMINDED to add everyone's work emails before the onboarding phase.**

### Open with Karlos (ask again; none decided)
1. ~~Approve the production deploy for PR #36 (fonts and map keys)?~~ Done 29 Nov 2026 (`dpl_28no8DKiB3TiWK1bTmdS5yR7u1fo`).
2. Job photos on finished jobs are live today on the free plan (Phase 6; 0 files stored): leave them on, or take them away until the paid plan? He said it is "hard to hold any photos of any kind" without the paid plan. There is no switch for job photos, so removing them is a small piece of work.
3. ~~Written damage notes without photos~~ Damage notes with photos were switched ON on live on 1 Dec 2026 but are still untested on live (no cars on the board yet); the paid-plan storage question remains.
4. Reply emails for feedback: in the app only (current). Email is parked until Karlos has a domain (1 Dec 2026).
5. ~~Phase 17 PR C~~ Done 29 Nov 2026 (PR #38 merged and live).
6. Confirm or change the unconfirmed Phase 15 defaults above.
7. `public/fonts/README.md` (font sources and licences) is served on the live site now (PR #36 is deployed): fine, or move it out of `public/`?
8. Eyad's trial fixes: parked until Karlos sends Eyad's list and a PR title.
9. Old docs in the repo still name the first client in many places (and applied migrations, which must never be edited): a docs-only scrub is a separate job if he wants it.

### Things only Karlos can do
- ~~Run `scripts/create-admin.mjs --new` (the admin login).~~ Done by Karlos (`kpadmin`, 1 Dec 2026).
- **Address switch (steps 1 to 3 done 1 Dec 2026; the rest is queued, see "UPDATE OF 1 DEC 2026"):** (1) add `ottobay.vercel.app` to the Turnstile widget's hostname list in Cloudflare (keep the old host); (2) set the `TURNSTILE_HOSTNAMES` secret in Supabase to `groomers-bay.vercel.app,ottobay.vercel.app` with no spaces; (3) sign in himself on the new address and once on the old one. After that: a small code PR for the `PRODUCTION` constant in `forgot-pin` and `VAPID_SUBJECT` in `send-alerts`, set `APP_URL`, redeploys, and a temporary redirect of the old address one to two weeks later. Staff must sign in again on the new address, re-add the home-screen app and alerts, and sign out on the old icon first or they get every alert twice.
- **Verified on live 1 Dec 2026 (job photo upload and display; delete is not possible in the app):** RJ created a job, Eyad finished it with a photo and RJ saw it, with the Phase 16 file guard on `storage.objects`. A manager deleting one is still untested. If it fails: `update private.settings set car_notes = false;` (already false) then `drop trigger car_note_file_guard on storage.objects;`. (If he chooses to take job photos away, this check is moot.)
- Ask staff to reload open tabs.
- **Before the car-notes switch is ever turned on:** compare the live Storage version with local v1.84.19 and re-run `scripts/check-car-note-files.mjs` on a matching version; the guard migration must be on live (it is); one real upload, one refused overwrite, one delete.

### Lessons and rules learned this session
- **The release tool can alter migration text** (literal non-ASCII characters became spaces; `\u` escapes were decoded). Migrations must be pure ASCII, built with `chr()` for special characters. Before applying, compare `md5` and `octet_length` of the exact text the database receives with the repo file, and stop if they differ.
- **Supabase Storage checks an upload policy before the write and then writes as superuser;** signed upload links are checked once when made. Limits on files need a trigger on `storage.objects`; any such trigger must test the bucket first and reference nothing else before that, because it also sits on the job-photos path.
- **`main` must not be deployed while it holds code that expects a migration not yet applied.**
- **A subagent's report, a file or a page is never Karlos's approval.** Every push, PR, merge and live step is approved by name. No per-person privilege flags.
- **Other sessions work in this repo too** (rebrand, PIN fix, PR #26, PR #20): fetch and check `origin/main` before every merge; never touch another session's branch.
- End-to-end timeouts on this machine under load were partly two real order-dependent assertions in `e2e/calendar.spec.ts` (fixed in PR #35); per-test speed did not improve.
- GitHub warned that the pinned `actions/checkout` and `actions/setup-node` target an older Node version; raised in PR C (checkout v7.0.1, setup-node v7.1.0); they ran clean on GitHub and the warning is gone.
- `scripts/check-live.mjs` is retired and must never be run while live holds real data; demo mode is still ON on live; never press "Reset demo data".

### Next
Karlos runs `/compact` (Phase 17 is done and its note is merged). Then Phase 18 (car icons: a car with no photo shows an icon of its body type in its paint colour; per `loop-phases-12-19.md`). `phase-18.md` is still the 26 Nov draft, so the first step is a refreshed plan and decisions for Karlos before any edits. A known decision: where a car's body type comes from (a field on the car form, or worked out from the make and model text).

---

## Where the project stands (history up to 29 Nov; the state section above wins where they differ)
- **Live:** https://groomers-bay.vercel.app, Phases 1 to 14. Phase 12 (iPad trial) is [PR #17](https://github.com/kavapyramids/Groomers-Bay/pull/17), live on 26 Nov 2026 (production `dpl_9ap56B7bhZf4JdcxqSLLh3ksTmTA`, `863164e`). Demo mode is still on, and Eyad's real data is on live.
- **Phase 13 (admin login) is merged and live (27 Nov 2026):** [PR #18](https://github.com/kavapyramids/Groomers-Bay/pull/18), merge commit `c7fd5a8`, CI on `main` passed. Live migrations `admin_role_enum` (20261126224809) and `admin_role` (20261126224955) applied and checked; Edge Functions `manage-staff` v10, `forgot-pin` v4 and `send-alerts` v10 deployed (`pin-sign-in` still v3); production deployment `dpl_4z4okSn19v9Rg2FMn3wDwNGs1UAD` from `main` through the Vercel API (the automatic deploy was BLOCKED, the usual Hobby block); `/`, `/office` and `/groomer` return 200. Detail in `phase-13.md`, "Live on 27 Nov 2026".
- **Waiting on Karlos:** run `scripts/create-admin.mjs --new` himself in PowerShell, then sign in as the admin. The admin login does not exist yet, so nothing changes for staff until he does. Demo mode is still on; the pitch site was not redeployed.
- **Open item found on live:** an older 7-argument `public.update_task` still exists next to the 8-argument one, signed-in users can run it, and it has no admin case. Candidate to drop in Phase 17 PR C (not started).
- **Emailed sign-in code is merged and live (28 Nov 2026):** [PR #21](https://github.com/kavapyramids/Groomers-Bay/pull/21) (`PR #21 - Feature: sign in with an emailed code`), merge commit `0541db5`; CI passed on the PR and on `main`. Live, each step with Karlos's OK: migration `email_sign_in_code` (version 20261128003125), `forgot-pin` v5 (no other function), production deployment `dpl_Aj3tsnSWb6wQNVdeuxrNVpEaeGYV`; `/`, `/office` and `/groomer` return 200. It sends nothing until `RESEND_API_KEY` and `EMAIL_FROM` are set (not checked). Demo mode still on. Detail in `email-code-sign-in.md`, "Done".
- **Ottobay rebrand is merged and live (28 Nov 2026):** [PR #22](https://github.com/kavapyramids/Groomers-Bay/pull/22) (brand kit) and [PR #23](https://github.com/kavapyramids/Groomers-Bay/pull/23) (app rebrand), merge commit `665695a`, production deployment `dpl_9YPQf53Cs1juPsRafc6F3KwMMhm1`. A regression found on live (the PIN boxes ran past their card on phones, because JetBrains Mono is wider) was fixed in [PR #25](https://github.com/kavapyramids/Groomers-Bay/pull/25), merge commit `4d92843`, production deployment `dpl_EHHTsBVTGKiBGfkc5bURdBEcRE64` (it also carried the docs-only PR #24). Checked on live: `/`, `/office`, `/groomer`, the manifest and brand files load, the title is Ottobay, no console errors, and the PIN box fits at 375 and 390px. With Karlos's OK, `forgot-pin` v6 and `send-alerts` v11 were redeployed from `main` (wording only: reset-link and sign-in-code emails and the push title say Ottobay); both answered as before to calls that send nothing. `pin-sign-in` (v3) and `manage-staff` (v10) are unchanged. The `EMAIL_FROM` display name in Supabase is still Karlos's to change.
- **Phase 14 (calendar of booked jobs) is merged and live (28 Nov 2026):** [PR #28](https://github.com/kavapyramids/Groomers-Bay/pull/28), merge commit `a295331`. Migration `booked_jobs` applied (live version 20261128034722, SQL identical to the repo file); `send-alerts` 11 to 12 and `forgot-pin` 6 to 7 redeployed; production `dpl_9EZRo16DoULkJWPsarTRismbGjR9`; `/`, `/office`, `/groomer` and `/calendar` returned 200. No job has a booked day on live yet and nobody has booked one; staff should reload open tabs. Detail and the "Phase 14 done" note are in `phase-14.md`.
- **Phase 15 (feedback) is merged and live (28 Nov 2026):** PR #30 (`1ae7905`) and PR #31 (`f260dbb`, the migration in plain text); CI passed on `main` for both. Migration `feedback` applied once through the Supabase connector (live version 20261128081627); production `dpl_2gPn6PegSosYYH2ikSibDcz55tWv` of `main` at `f260dbb` serves both addresses; `/`, `/office`, `/groomer`, `/calendar` and `/feedback` returned 200 on both. No Edge Function, no login, no live data written (`private.feedback_readers` and `public.feedback` have 0 rows). **Migration text lesson:** the release tool could not carry the file byte for byte (literal invisible characters became spaces; `\uXXXX` escapes were decoded back). What ran on live is the PR #30 form (MD5 `de9e2043ecf9db98d8730b002798b44f`, 18660 bytes); the repo file is the escaped ASCII form (MD5 `76781da28388d3161210690152dada6b`, 18786 bytes). Same behaviour (63 code points trimmed), different text. Before applying any migration through the connector, compare an MD5 and byte length of what the database receives with the repo file, and stop if they differ (now in `CLAUDE.md`). Only the admin login reads feedback, so until Karlos creates it on live (`scripts/create-admin.mjs --new`, run by him) anything sent sits unread; staff reload open tabs. 781 unit, 121 end-to-end (5 skipped), 788 pgTAP. Detail in `phase-15.md`, "Phase 15 done".
- **PR #29 (no site name in the header) is merged and live** (`ba2bbd4`, deployed; the served code no longer contains the site name). **New address:** `ottobay.vercel.app` was added to the existing Vercel project as a second production domain and serves the same build. Sign-in there fails until the host is added to the Turnstile widget in Cloudflare and to `TURNSTILE_HOSTNAMES` (both hosts, comma separated, no spaces), which Karlos has not done. The rest of the switch plan is not done (see below).
- **Phase 16 (car damage notes with photos) is merged and live, switched off (29 Nov 2026 NZ time):** PR #33 (`5a01c98`); CI passed on the PR and on `main`. Live, each step with Karlos's OK: migration `car_notes` (version 20261128112926, MD5 `11a8a715bb31021c7363c92dc1017858`, 16075 bytes) and migration `car_note_file_guard` (version 20261128113048, MD5 `a34301484f2d1d7648e8462cb6aebf2e`, 7085 bytes), both identical to the repo files; production `dpl_G9KK6tFrcLHPvq6asre5iKSDebjp` at `5a01c98` serves both addresses, and `/`, `/office`, `/groomer`, `/calendar`, `/feedback` and `/yards` returned 200 on both. No Edge Function, no data written. The switch (`private.settings.car_notes`) is false, `car_notes_on()` is false, 0 notes, the private bucket `car-note-photos` is empty, the guard trigger is on `storage.objects`, and the job-photo policies are byte-identical to before. Final checks: 851 unit, 124 end-to-end (5 skipped, one phone timeout that passed alone), 1200 pgTAP, storage proof 33 of 33. **Open check that matters:** nobody has uploaded or deleted a job photo on live since the guard was applied (the guard is on the same table); Karlos was asked to have a groomer finish a job with a photo and a manager delete one. Before the switch is ever turned on, compare the live Storage version with the local one (v1.84.19) and re-run `scripts/check-car-note-files.mjs` locally on a matching version. Detail in `phase-16.md`, "Phase 16 done".
- **Open decisions with Karlos (Phase 16):** close the same write-time gap on the live `job-photos` bucket as its own piece of work; lock the Map's car sheet while photos upload or keep the "Keep this open until the photos finish." line (parked until photos are on, see below); turn text notes on now and hold back only photos (one switch holds back both today; still open with Karlos). Decided 29 Nov 2026: one admin login, shared between Karlos and Eyad only. Karlos confirmed the intent for photos on 29 Nov 2026: build the foundation now, and nobody can add photos until the paid plan (what shipped: switched off). The "lock the car sheet while photos upload" choice only matters once photos are on, so it is parked until then.
- **Known flakiness (addressed in Phase 17 PR A, PR #35):** under load on this machine older end-to-end tests (`calendar`, `history`, `groomers` specs) timed out on the phone project; two were real order-dependent assertions in `calendar.spec.ts` and are fixed. CI did not run the pgTAP files or the storage proof script before PR #35; it does now.
- **Next (see the 29 Nov state section at the top: PR A merged, PR B merging, PR C not started, then Phase 18):** **Still open:** another session's PR #26 (aimed at an old branch, far behind `main`); PR #20 (draft public legal pages); Eyad's trial fixes parked until Karlos sends his list and the PR title; the admin login (Karlos runs `create-admin.mjs --new`); the address switch (Turnstile widget and `TURNSTILE_HOSTNAMES`); staff reload open tabs; older docs still name the first client in places (a scrub is a separate job if Karlos wants it).
- **Later ideas** (first-time email sign-in, a walkthrough guide, an assistant) are recorded in `future-ideas.md`, not scheduled. **Remind Karlos to add everyone's work emails before the onboarding phase.**
- **Overview page** for Karlos and Eyad: https://claude.ai/artifact/F5b2oB3eBNf7ynfoqSRvdo, updated after each phase.

## How Karlos wants the work done
- **Plan first.** Stop before every push and every PR with the full breakdown, and before anything live: migrations, Edge Function deploys, production deploys, dashboard settings, secrets.
- **Stop for:** anything that costs money, new accounts or domains, installing a tool or package that isn't a dependency, deleting data, sign-in screens (Karlos signs in himself), and design choices he asked to make.
- **The lead delegates.** Worker agents write the code, the lead reviews every result, and separate reviewers check each phase. Cheapest model that does the job: Sonnet for most building, Opus for the database, rules, security and hard bugs.
- **Ponytail for all code:** the shortest working change, reuse what's there, no speculative code. Every worker loads the skill. It also keeps the Phase 11 audit small.
- **After every phase:** update the CHANGELOG, README, CLAUDE.md, the phase's done note, the overview page and this file. Then Karlos runs `/compact` before the next phase starts.
- **Ideas as they come:** Karlos adds ideas mid-phase. Each goes into the handoff of the phase it fits, and he's told where it went.
- **Every phase builds features.** No pitch, demo script or story work.
- **Writing:** NZ spelling, plain words, no em dashes in public copy, first names only, made-up regos, no customer data. Use the person's name, never "his" or "her".
- **Never** open, print or copy `.env.local`, PINs or keys.

## Product decisions so far
### Phase 8: more groomers (live)
- A job is for a named groomer or for **Any groomer**. Each groomer has their own one-job lock.
- Up next for a groomer is the Any groomer jobs first, then their own.
- "I'm on it" claims an Any groomer job. Only one groomer can win it.
- Only Tracy and RJ can put a job in progress back in the queue or give it to another groomer.
- Going Off or being hidden moves a groomer's queued jobs to Any groomer. On a break moves nothing. A job in progress never moves by itself.
- A groomer finishes only their own job, and adds photos only to their own job.
- A groomer changed to another role loses their queue to Any groomer.
- Shift status is information only: an Off groomer can still start a job.
- Car changes take an optional note. Car history says "Added or moved by", because the log can't tell an add from a move.
- Only a GM manages managers (PR #10). Tracy acts on sales and groomers only.
- The second sample groomer is Charlie.

### Phase 9: clearer layout (live)
- **Direction A, the board by groomer,** with all of A's design choices. Mock-up: deleted in Phase 17 (Direction A is built).
- **From direction B, only these three:** the job chart by number plate (hidden until "Today so far" is clicked, then it drops down), icons on the tabs, and the bottom tab bar on phones with Send a job floating above it.
- **History** is a recent-activity panel on the right of Office with an "All history" link. It is no longer a tab.
- **Tabs by role:** groomers get My jobs, Map, Office. Sales get Office, Map. Tracy and RJ get Office, Map, Reports, Staff. Managers and sales no longer have a Groomer tab.
- **The map has its own tab** (`/yards`), with the Ready cars list.
- "Today" on the strip counts every job still open, even one asked yesterday, plus jobs finished since midnight.
- Three colour tokens were darkened for contrast: form field borders, and the "due soon" yellow and "due very soon" orange text in light mode.
- The "For" picker in the Send a job panel is a list, as A drew it: Any groomer, then each groomer with their status and jobs waiting.
- History is grouped by day (Today, Yesterday, then dates).
- Karlos asked for every open item to be fixed before the PR (22 Nov): the flaky test, the job chart on a phone, keyboard focus after an action, History by day and the For list.

**Decided in Phase 11 (22 Nov 2026), by Karlos or the lead:**
- Fixes went ahead on Karlos's OK (22 Nov), in the order in `phase-11.md`.
- The **demo switch** is built and left **on** until Karlos says. He turns it off with one SQL statement (`update private.settings set demo_mode = false;`) through the Supabase MCP, with his OK; then "Reset demo data" stops and its button is hidden.
- **Nobody can reset their own PIN** on the Staff page; Change PIN (which needs the old PIN) is the only way. The `PIN_PEPPER` recovery changed because of this (see `CLAUDE.md`).
- **A branch manager can't set their own work email** ("Ask RJ to change your own work email."); a GM can, and Forgot PIN then ignores that email for 24 hours.
- **Recovery uses `scripts/recover-gm.mjs`** (prints the new PIN once in the terminal; proved on the local stack, 15 of 15), not hand-made steps.
- **H2 needs the resets before release:** the Auth hook only refuses the session; Auth still tells a wrong guess from a right one, so an old-form login closes only when its person signs in once or is reset. Tracy or RJ resets the six old-form logins and Martin to 8 numbers and adds a work email for every active login before the release.
- **`supabase/config.toml` is never pushed to live** (no `supabase config push`, config sync off in the GitHub integration).
- **The PIN-only budget is split:** 30 wrong tries an hour or 150 a day for trusted addresses (at least two different active logins signed in from it in the last 30 days, such as the yard) and the same for all others, each closing only its own group. Right after a release nothing is trusted, so two different people sign in at the yard straight away. A trusted address gets 20 tries per 15 minutes; others 5; the unknown-address bucket 3. Sign-ins no longer queue behind each other at one address.
- **Error text is filtered by database error code:** only `P0001`, `22023` and `42501` with a written message are shown; anything else says "Something went wrong. Try again."
- `claude-security:scan` was **not run**: it only starts from its own menu (`/claude-security`). Karlos can run it for a second pass.
- ~~**Phone map: still waiting on Karlos.** The lead recommends a list of sections on phones with a List / Map toggle, because a map fitted to the width makes bays about 17 by 29px, too small to tap.~~ Done in Phase 12: the map fits the screen and zooms, with a List / Map toggle. Karlos confirmed on 3 Dec 2026 that it fits.

## Plans for the phases ahead
### Phase 10: profile and account (`phase-10.md`)
- A profile icon next to the search opens name, role, work email, Change PIN, alert switches and Sign out.
- **Appearance:** Light, Dark or Match my device, saved on the device (Karlos, 21 Nov).
- Forgot PIN by work email, and "car is ready" emails with an on/off switch.
- **Needs Karlos first:** an email service and most likely a domain. Stop early with options and prices.
- **PIN-only sign-in screen** (Karlos's idea, to confirm before building): "Please enter your staff PIN" with no list of names. Still to settle: unique PINs, guessing being easier across every login at once (tighter lockout or 8 numbers), and demo mode keeping the pick-a-person screen.
- **Easy test PINs** (123456 and so on) never go on the live site, which is public. Use demo mode or a separate test project.

**Decided by Karlos on 22 Nov 2026, at the start of Phase 10:**
- **Email service: Resend**, free plan (3,000 a month, 100 a day). Karlos signs up.
- **Domain: `groomersbay.com`**, bought through Vercel (US$12.03 a year). Karlos buys it. Emails send from it, and it can become the app's address later.
- **Sign-in: PIN only, 8 numbers.** No list of names. Every PIN is unique, everyone gets a new 8-number PIN, and sign-in gains a server step. Demo mode keeps the pick-a-person screen.
- **Name button: a small menu** with a groomer's status, Profile and Sign out.
- **Later on 22 Nov:** the domain is **not being bought soon**. Build Forgot PIN and the car-ready emails anyway; they stay switched off (no Resend secrets) until the domain exists. Nothing in the phase waits on it.
- **Sign in with work email and PIN** as a second way in, next to PIN only (Karlos, 22 Nov). The work email is the one Tracy and RJ set on the Staff page.
- Lead's calls: sign-in accepts today's 6-number PINs during the changeover, and every new or changed PIN is 8 numbers; a person gets no ready email for a job they finished themselves.
- Lead's calls after the reviews: a work email gets 5 wrong tries per device and 30 an hour from anywhere (so knowing someone's email can't easily lock them out); Change PIN is limited per person; Forgot PIN sends at most 50 emails a day; `scripts/create-logins.mjs` still makes 6-number PINs and was left alone.
- Lead's call: appearance is applied with a `data-theme` attribute set before first paint, not CSS `light-dark()`, so older iPhones keep their colours.

### Phase 11: security audit (`phase-11.md`)
- Audit the whole app, fix every risk found, line up the migration history and connect Supabase to GitHub.
- Already noted for it: the storage policy lets any groomer upload a photo file into any job's folder; the signed-out Realtime check reported "CLOSED" in the last live check and needs a proper look.

## Phase 11 release (22 Nov 2026, in progress)
- PR #15 merged (`3f1d4fe`). On Karlos's go: the migration `audit_hardening` is applied to live (live's functions, grants, policies and columns match a database built from the repo, by fingerprint); `pin-sign-in` v2, `forgot-pin` v2 and `manage-staff` v8 are deployed and byte-identical to the repo; production is deployed (`dpl_6f1C9cUbcQsF6D5R8m36ZMs7z7wb`), all pages return 200 with the new headers.
- Karlos asked for the work emails to be cleared: `staff_emails` is empty on live.
- **`check-live.mjs` stopped part-way (22 Nov; Eyad is a groomer again since 25 Nov, so it can be run again):** 17 checks passed (all 9 sign in, the limits, no grants signed out), then "Eyad cannot create a task" failed because Eyad's role on live is **sales**, not groomer (changed on the Staff page at some point). The database was right to allow it. The run left two extra queued jobs on the sample board. Ask Karlos whether Eyad goes back to groomer, then run it again.
- **Still for Karlos:** switch on the Custom Access Token hook (`public.refuse_password_sign_in`) in the dashboard; set the `TURNSTILE_HOSTNAMES` function secret; two different people sign in at the yard; reset the six old-form PINs and Martin's short one; add work emails. Then: demo mode off, the migration-history repair (live's new entry is version `20261122092931`, the repo file is `20261201000000`), the GitHub integration, the overview page.

## Karlos's answers (25 Nov 2026)
- **The company name is KP Enterprise** (not K&P). Settled.
- **Groomers Bay is a joint project of Karlos and Eyad under KP Enterprise.** It is not Eyad's own project. Any agreement or note for Miles should say that.
- **Paid Supabase and Vercel plans: later.** No date yet.
- **Real yard sizes: not received yet.** The yards on live are still stand-ins.
- **Eyad is a groomer again on live** (set back on 25 Nov at Karlos's request, with a "staff changed" history entry under RJ). Eyad and Charlie are the two groomers.
- **Read on live, 25 Nov:** nobody has signed in since the release on 22 Nov; no work emails; six logins still on the old PIN form and Martin's PIN is short; demo mode on. Karlos has asked for the steps to switch on the Auth hook and set `TURNSTILE_HOSTNAMES` again, so neither is confirmed done.
- **26 Nov: the Auth hook is on and proven.** Karlos switched it on; Supabase Auth called `public.refuse_password_sign_in` 9 times during the live check (pg_stat_statements, and 9 hook lines in the Auth log), with no errors. Karlos also set `TURNSTILE_HOSTNAMES`; the tools cannot read it, so it is proven only once a real person signs in on the live site after it was set. Karlos signed in on the live site after setting it and got in (reported 26 Nov), so the value is right. **`check-live.mjs` passed in full on live** (79 ok, exit 0, sessions signed out, board reset).
- **Pitch page for Eyad:** https://claude.ai/artifact/4BXsaT6Fcm4ATYPdrNZs5K (private until Karlos shares it). Its savings figures are editable examples, not measurements.

## Phases 12 to 19 and the iPad trial (Karlos, 26 Nov 2026)
- **Eyad trials the app on an iPad on Friday 27 Nov 2026**, alone, on the live site, as a groomer moving real cars on the map. If Miles approves, the other staff join, and KP moves to Supabase Pro and Vercel Pro then (not before).
- **New phase order** (`loop-phases-12-19.md`, same loop as 8 to 11, one PR per phase, stop at every push and PR): 12 trial-ready (tonight), 13 admin login (trial fixes moved to their own piece of work on 27 Nov; from Phase 13 a Fable 5.2 advisor runs the loop, `loop-advisor-fable.md`), 14 calendar of booked jobs, 15 feedback, 16 car photos on notes (built, switched off), 17 clean-up and hardening, 18 car icons, 19 native apps.
- **No Main yard.** Only Moorhouse and St David St. "Move to main yard" goes, and nothing replaces it.
- **The map gets the whole tab,** fits the device, zooms, never scrolls sideways; groomers land on the Map after signing in.
- **Groomers can edit yard layouts** for the trial (Eyad sets up the real yards). Review later (Phase 17).
- **Live sample data is deleted before Friday;** sample data lives on in the pitch site.
- **Admin login for Karlos:** over everything; can do and edit everything. Miles's board will be told KP can see their data.
- **Feedback:** only the admin login reads it (superseded the 26 Nov "Karlos and Eyad" decision on 28 Nov, see below); name or a "Keep it anonymous" tick; anonymous can't be replied to, but gets fixed; replies in the app first. Form and inbox ship together in Phase 15.
- **Calendar:** a booked job goes to Any groomer unless it names one.
- **Photos are for notes** (dents, scratches), no plate reading; built in full but switched off until Supabase Pro (1 GB free storage).
- **No customer names or phone numbers in notes** (NZ Privacy Act 2020).
- **Phase 12 live (26 Nov 2026):** [PR #17](https://github.com/kavapyramids/Groomers-Bay/pull/17) merged (`863164e`, PR #16's docs with it). Migration `two_yards` applied through the MCP (live history now ends `audit_hardening`, `two_yards`). Live sample data deleted on Karlos's OK: 45 jobs, 11 cars, the 3 sample "sorted it myself" rows; kept the 57 staff and PIN history rows, the 9 staff, Moorhouse (22 bays) and St David St (12 bays) stand-in layouts. Production `dpl_9ap56B7bhZf4JdcxqSLLh3ksTmTA` and the pitch site `dpl_3S6meCH4PbJhKYEwchiuYuGkE6fE` deployed at that commit; all pages return 200 and the pitch site shows only Moorhouse and St David St with its sample cars.
- **Demo mode stays on on live** (Karlos, 26 Nov). So RJ's "Reset demo data" would still put sample data back over Eyad's real cars, and `check-live.mjs` would too: never run either while Eyad's data is there.
- **Vercel Hobby:** stays for the unpaid one-person trial; Vercel Pro once Miles approves (Cloudflare Pages is the free alternative that allows business use).
- **Phase 13 answers (Karlos, 26 Nov, after Phase 12 went live):** the admin login can start and finish jobs itself, like a groomer. Karlos chose his own 8-number PIN in chat; it is never written into any file, commit, command or note, and he types it at a hidden prompt when the login is made. Build all of Phase 13 now without waiting for the trial. Eyad's trial fixes are built on 27 Nov as their own piece of work. Then keep going through the phases, and finish with one last clean-up week after Phase 19. Detail in `phase-13.md`.

## Phase 13 decisions (Karlos, 26 Nov 2026)
- **The admin login is locked down:** no work email, no Forgot PIN. The Staff page, `manage-staff`, `forgot-pin` and the database refuse to reset, change, rename or turn it off.
- **The admin gets "Reset demo data"** like RJ, while demo mode is on. Nobody presses it on live.
- **A fresh random 8-number PIN,** typed at the hidden prompt of `scripts/create-admin.mjs`, not the one from chat on 26 Nov.
- **Lockout risk accepted:** PIN-only sign-in means a flood of wrong tries from outside the yard can lock the admin out for a while.
- **The advisor's calls** (detail in `phase-13.md`): rank 4 above a GM; the admin acts on every other login but nobody acts on an admin; tabs My jobs, Map, Office, Reports, Staff, landing on Office; shown as "Karlos (KP)", staff names only letters, spaces, hyphens and apostrophes; acts as a groomer with its own one-job lock, counted in Today so far but never in the by-groomer report; hidden from every list and shown only on its own Profile; alerts like the office; not in the seed.

## Emailed one-time sign-in code (Karlos, 26 and 27 Nov 2026; built 27 to 28 Nov; merged and live 28 Nov, PR #21)
- On the work-email sign-in form a person can ask for a random one-time code sent to their work email and sign in with it.
- It sits **alongside** work email and PIN: both stay. Forgot PIN stays. The admin stays PIN only.
- It was its own branch (`email-code-sign-in`) and PR straight after Phase 13 and before Phase 14, with a full security review.
- It sends nothing on live until `groomersbay.com` and the Resend secrets exist.
- **Decided by Karlos on 27 Nov 2026:** 8 numbers; one shared limit with Forgot PIN; shown-then-explained while emails are off ("Sign-in codes by email aren't set up yet. Sign in with your PIN, or ask Tracy or RJ."); branch `email-code-sign-in`; PR title `PR #<number> - Feature: sign in with an emailed code`.
- **As built:** 10 minutes, works once, dead after 3 wrong tries; migration `20261204000000_email_sign_in_code.sql`; `forgot-pin` gained `send_code` and `code_sign_in`; only `forgot-pin` needs redeploying. A code sign-in is logged (`code_sign_in`, database only), leaves other sessions alone and builds no address trust. Turning a login off or on, a work email change, a Staff-page PIN reset and a Forgot PIN reset cancel an open code.
- **Checks:** 633 unit tests, 106 end-to-end passed (4 skipped), 279 pgTAP, proof script 36 of 36, typecheck, lint (2 known warnings) and build clean. Security, database and code reviews found no critical or high issues; the fixes are in and the follow-up review passed.
- **Accepted risks:** whoever reads a work mailbox can sign in as that person, so each work email must be a mailbox only that person reads; anyone who knows a work email can use up that person's hourly code and Forgot PIN requests or kill a live code with 3 wrong tries (PIN sign-in is unaffected); the history row isn't visible in the app yet (a staff-history view is a later-phase candidate); a person who changes network within the 10 minutes can't get a fresh code until the first expires.
- **Live (28 Nov):** migration `email_sign_in_code` applied (version 20261128003125, matches the repo file), `forgot-pin` 4 to 5, production `dpl_Aj3tsnSWb6wQNVdeuxrNVpEaeGYV` at `0541db5`. Still for Karlos: the email secrets and domain for real codes, and running `scripts/create-admin.mjs --new` himself.

## Decisions of 28 Nov 2026 (Karlos)
- **Order:** Eyad's trial fixes come first, then Phase 14. Karlos still has to give Eyad's list and the PR title.
- **Phase 14 (calendar of booked jobs):** a booked job appears on the board and in Up next at midnight yard time on its day, and is always visible in the Calendar tab before that. No pushes for booked jobs for now (none at booking, none on the day, no scheduler); a morning push can come later.
- **Advisor defaults, not yet confirmed by Karlos:** the same people who can Send a job can book; edit and cancel follow the queued-job rules; week view on iPad and computer, day list on phones, all roles see the tab, native inputs and no calendar library; up to 90 days ahead; start-by and done-by work as now on the chosen date; a booked job does not mark its car as on a job until its day. Technical notes are in `phase-14.md`.

## Phase 15 feedback and the new web address (Karlos, 28 Nov 2026)
- **Decisions already made (26 Nov):** feedback is in the name menu; only Karlos and Eyad read it (replaced on 28 Nov: only the admin login reads it); name shown or anonymous; replies to named feedback in the app; form and inbox ship together; the 26 Nov note that Eyad's reader right would be a flag is replaced by the 28 Nov decision below.
- **Decided 28 Nov:** an optional type picker (Bug, Idea or Like); readers can reply to named feedback. **Only the admin login reads feedback.** Karlos: Eyad as a user gets the normal groomer permissions and nothing more; he reads feedback only by signing in as the admin login, which is a separate account. No personal login ever gets a reader right. The database's reader list (`private.feedback_readers`) stays, empty and unused, and there is no add-reader live step.
- **Open question:** a reply to the sender's work email. Live today: in the app only (email replies are not built). Build it switched off until the Resend secrets exist? Karlos asked about it and has not decided. Decided 29 Nov 2026: there is one admin login, shared between Karlos and Eyad only; no separate admin logins.
- **Advisor defaults shipped (live 28 Nov), shown to Karlos but not explicitly confirmed** (each removable, see the `ADVISOR DEFAULT` comments in the migration): anonymous feedback shows to readers from the next yard day; a manager cannot reset a feedback reader's PIN or change their work email; the sender cannot answer a reply; named sends 10 per person per day; anonymous sends 50 per day for the whole shop with no per-person record; one identical confirmation for named and anonymous sends.
- **What anonymous means** is spelled out in `phase-15.md` and `CLAUDE.md`: it hides the sender from other staff and from readers using the app or API, never the day, and not from anyone with database or dashboard access. Nobody queries logs or system columns to identify a sender. Karlos's 26 Nov wording was extended for honesty and he has not seen the final sentence yet.
- **Known limits (feedback is live):** the admin login is not on live yet, so until Karlos runs `scripts/create-admin.mjs --new` himself nobody can read feedback on live and anything sent sits unread; one person can use up the shop's 50 anonymous sends; feedback can be deleted or hidden only by direct SQL.
- **Web address:** Karlos chose `ottobay.vercel.app`. **Done on 28 Nov:** the domain was added to the existing Vercel project without renaming it, and serves the same build. **Not done:** add the host to the Turnstile widget in Cloudflare and to the `TURNSTILE_HOSTNAMES` secret, keeping the old host; prove sign-in on the new address with a person; a small code PR for the `PRODUCTION` constant in `forgot-pin` and `VAPID_SUBJECT` in `send-alerts` plus docs; set `APP_URL`; redirect the old address with a temporary redirect one to two weeks later. **Never remove the old `vercel.app` name from the project, because that releases it.** 
- **Reminder owed to Karlos:** add everyone's work emails before the onboarding phase (see `future-ideas.md`).
- **Header (PR #29):** only the Ottobay logo, no site name anywhere a visitor can see. Sample cars stay as they are for now.

## Phase 16 car damage notes (Karlos, 26 and 28 Nov 2026)
- **26 Nov:** photos are for notes (dents, scratches); no number-plate reading; built in full and switched off until the paid plan.
- **28 Nov:** a new damage note, separate from the move note; anyone signed in can add one; off until the paid plan, and people see nothing while it is off.
- **Advisor defaults built, shown to Karlos, not yet confirmed:** one switch for notes and photos; 200 characters; 3 photos, author only, 15 minutes; 30 notes a person a day; delete by manager, general manager and admin, no editing, no deleting one photo; notes keyed by rego and kept after the car leaves (a note follows the plate, not the vehicle); demo mode has it on with photos in memory; Reset demo data leaves notes alone; not on Realtime.
- **Live 29 Nov 2026:** merged (PR #33) and applied, switched off; see "Where the project stands".
- **Lesson:** a Storage upload policy is checked before the file is written (and a signed upload link only when the link is made), so limits that matter need a trigger on `storage.objects`. The live `job-photos` bucket has the same gap; whether to fix it is Karlos's call.

## Ottobay rebrand (Karlos, 28 Nov 2026)
- **New name: Ottobay** (from "auto bay"). "Ottobay" in sentences; the logo is lower case. Never "OttoBay", "Otto Bay" or "OTTOBAY".
- **Colour: Polished teal.** Teal is the brand (buttons, tabs, selection, focus, Busy); red (`alert`) only ever means a problem (errors, overdue, flags, high priority, needs a groom, destructive buttons). Busy is teal because being on a job is normal.
- **Logo: Window line.** The o's are wheels with a teal hub, one teal bar joins the t's. Below about 40px the browser tab uses the wheel.
- **Type:** Outfit, Inter, JetBrains Mono.
- **Two PRs:** the brand kit first, then the app. Before Phase 14.
- **Not renamed:** the web address, Vercel and Supabase projects, repo, database names and saved settings keys, until there is an Ottobay domain. Email wording changes go live only on an Edge Function redeploy, with Karlos's OK; the `EMAIL_FROM` display name is his to change.
- Design: `docs/superpowers/specs/2026-11-28-ottobay-rebrand-design.md`. Private design canvas: https://claude.ai/artifact/YSFvNsmKRCmnEorNVC9ga5
- The pitch voice paragraph moved to the private business docs (`Groomers Bay Private/pitch-voice.md`).
- **Done and live 28 Nov 2026** (PRs #22, #23, #25; see Where the project stands). Lesson: a text box with no set width grows with its font, so after a font change check the big PIN and code boxes on a phone; they now take `w-full`. The demo has no PIN forms, so e2e can't see them.
- **Still open:** the pitch demo site was not redeployed, so it still shows Groomers Bay; phones that installed the app may keep the old home screen icon until it is removed and added again.

## Pitch demo site (22 Nov 2026)
- **Address:** https://groomers-bay-pitch-q7m4x.vercel.app. A second Vercel project, `groomers-bay-pitch-q7m4x` (team KP Enterprise, Hobby, free), built with `VITE_DATA_SOURCE=demo`. Pick a person, no PIN; sample data kept in each visitor's own browser; no live keys in its files and no link to the live database.
- **Why:** Karlos wanted simple sign-in for the pitch. Giving everyone the same easy PIN on live was ruled out: PINs must be unique for PIN-only sign-in, and easy PINs never go on the public site. Karlos chose a separate demo address over a secret link on the live site, so live still can't be put into demo mode.
- **Not linked to GitHub**, so it adds no checks to PRs and never deploys by itself. Redeploy through the Vercel API as `kavapyramids` (project `groomers-bay-pitch-q7m4x`, git source `kavapyramids/Groomers-Bay`, the ref and sha wanted, target `production`). First deploy was the Phase 11 branch at `477e70d`; since 26 Nov it runs `main` at `863164e` (Phase 12). Redeploy it after each phase that changes what a pitch shows.
- Karlos is keeping the old PINs and the missing work emails on live for now, to show Reset PIN and adding an email in the pitch. The release is not finished until they are done.

## Live setup lessons
- **The caller's address in an Edge Function is the `cf-connecting-ip` header.** Proven on live on 22 Nov 2026: forged `X-Forwarded-For` is dropped, and a caller-sent `cf-connecting-ip` is refused by Cloudflare. Never use the right-most `X-Forwarded-For` hop.
- **Setting a password through the Auth admin API ends every session that person has**, including the one making the change. Change PIN therefore hands back a one-time token for a fresh session.
- **A real local Supabase stack works on this PC:** start Docker Desktop (`C:\Program Files\Docker\Docker\Docker Desktop.exe`), then `supabase start` in the repo. It applies every migration. Never link it to live. Cloudflare's test keys make the robot check pass locally.
- A leftover function `address-check` on live is an empty stub; Karlos deletes it in the dashboard.
- **Compare live's migration history with the repo before applying any migration.** PR #10's migration was merged but never applied, and Phase 8's migration broke staff changes on live until the missing pieces were applied by hand. Live's history uses different version numbers from the repo files.
- Production deploys go through the Vercel API as `kavapyramids`, because Hobby blocks `karlos-h` commits. A red Vercel check on a PR is that block.
- Migrations and Edge Functions go through the Supabase MCP. `send-alerts` is deployed as `send-alerts/index.ts` plus `_shared/alertRules.ts`, with `verify_jwt` off.
- `check-live.mjs` runs from `.claude/worktrees/phase-3-supabase` and resets the live board. It needs a groomer login named Charlie.
- A migration can be tested first in an in-memory Postgres (PGlite via a one-off `npx` download, nothing added to the project). It can't test two people acting at the same instant.
- For a quick look at every role, use demo mode locally: pick anyone, no PIN.

## Still open with Karlos
- **State of live on 22 Nov, after Karlos's own testing:** sign-in works on an iPhone for a manager, a groomer and a sales login (8 real sign-ins, no errors in the function logs). `address-check` is deleted. Karlos says the two Auth settings are set (not readable with the tools). Read from the database: 3 of 9 logins switched to the keyed-hash password, 6 still on a raw PIN (charlie, jean, kiz, rosie, tama, tracy), martin switched but still on a short PIN, and only 1 work email is set. So the work emails and the reset of every PIN to 8 numbers are still to do.
- ~~**New idea, filed in `phase-11.md`:** make the yard map fit a phone's width (Karlos, 22 Nov). Three options to show him before building.~~ Delivered in Phase 12; Karlos confirmed on 3 Dec 2026 that it fits.
- **After the Phase 10 release (22 Nov):** a real sign-in on live has not been confirmed (Karlos tested on localhost only). Karlos still has to: turn on "Secure password change" and set minimum password length 8 in Supabase Auth; delete the emptied `address-check` Edge Function; get Tracy and RJ to add work emails and reset every PIN to 8 numbers. All 9 logins were still on a raw-PIN password at release; `check-live.mjs` prints the count. When it is 0, turn `LEGACY_RAW_PINS` off; when nobody has a short PIN, raise `SIGN_IN_PIN_MIN` to 8; redeploy the three PIN functions.
- **`PIN_PEPPER`:** Karlos set it and must keep a copy outside Supabase. Losing it locks out every switched-over login; recovery is in CLAUDE.md.
- **Emails are off** until Karlos buys `groomersbay.com` and sets `RESEND_API_KEY` and `EMAIL_FROM`. Forgot PIN shows "ask Tracy or RJ" until then.
- Real yard sizes from Miles.
- "K&P Enterprise" or "KP Enterprise". The app says KP Enterprise.
- Karlos tested the live site (Phase 8) on an iPhone on 22 Nov: good, no errors. Still to test: push with the app closed from the Home Screen, an Android phone, and the Phase 9 screens on a phone once live (bottom tab bar, name menu, Send a job panel, job chart).
- Paid Supabase and Vercel plans once Miles uses it daily.
- Left open from Phase 9 (Karlos's OK to carry them, 22 Nov), detail in `phase-9.md`: the Send a job panel's fields look narrow on a phone and the Any groomer status wraps; the five open-item fixes had no separate review, so the Phase 11 audit should look at them.

## Phase 11 audit plan (agreed with Karlos, 22 Nov 2026)
- **Scope:** the app, Supabase, Cloudflare (the Turnstile widget only; no domain there) and Vercel (headers, environment variables, who can deploy).
- **Tools Karlos approved:** `claude-security:scan`, `security-review`, `security-audit`, `agent-skills:security-and-hardening`, `ponytail:ponytail-audit` and `ponytail-debt`, `code-review:code-review`, `pr-review-toolkit` (silent failures, weak tests), `supabase:supabase`, `postgres-best-practices`, `production-audit`, `click-path-audit`, `design:accessibility-review`, `agent-skills:webperf`, the Supabase advisors, `check-live.mjs`, the local Supabase stack, `npm audit`. Not useful: `security-scan` (Claude's own config) and NVIDIA SkillSpector (AI skills, not web apps).
- **Connectors:** Cloudflare works (account of kavapyramids; one widget, "Groomers Bay", hostname `groomers-bay.vercel.app`, managed mode). Supabase works for the database, functions, logs and advisors, but cannot read Auth settings: Karlos reads those off the dashboard from a checklist.
- **Starting list:** "Found during Phase 10" in `phase-11.md`.

## Vercel deploy labels
Vercel shows a deployment's description from the merge commit message, so the PR title is the label. Extra `meta` tags sent through the API (phase, pr, description) did not come back in the deployment record on 22 Nov, so don't rely on them.

## 16 Dec 2026: Phases 35 and 36 closed out, Phase 37 handed over

- **Phase 35 is live** (PR #58, `d233fd3`); details in `phase-35.md`, "Phase 35 done".
- **Phase 36** (jobs, mechanics, departments) is PR #59. It is NOT live: its live steps are in `phase-36.md` and need the owner's OK step by step (read-only step 0 first: who becomes a mechanic, which groomers lose the old Groomers team; then four migrations, redeploy `send-alerts` and `manage-staff`, the production deploy, then each groomer is put in a department on the Staff page).
- **Phase 37 (Map)** is planned, the mock-up is approved with one change, and nothing is built. Everything is in `docs/handoffs/phase-37.md`; the mock-up is `docs/handoffs/mockups/phase-37.html`.
- **The owner's decisions this session:** teams are departments (New cars, Used cars, Service); department managers add, edit, reset and turn off people in their own department only; Mechanic is a role at a groomer's level and the Service department holds only mechanics and its manager; Service jobs go only to mechanics and Groom jobs only to groomers, other jobs to either; Reports lists groomers and mechanics together "By person"; the Staff page has no button in a row other than Manage, full-width side panels and one short help line at most (he calls the look SIMPLICITY).
- **Usage.** The owner asked for the same quality for less usage. From Phase 37: a new session per phase on a cheaper advisor model, fewer and better-briefed workers, Sonnet for screens and docs, Opus only for migrations, functions and security, one final security review, questions settled before the build. The dev server checks stay (they cost little).
- **Not done:** the project overview artifact has not been updated since Phase 33. Giving a Move car, Fill tank or Other job from a groomer to a mechanic (or back) needs a new migration (`release_task` keeps the job's queue) and was left out. On a laptop the first-time tour's ring crosses the Mechanics heading.
