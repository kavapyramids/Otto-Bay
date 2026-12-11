# Changelog

All notable changes to Ottobay (formerly Groomers Bay) are recorded in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project uses [Semantic Versioning](https://semver.org/):
- **0.x.x**: demo and pre-release builds
- **1.0.0**: first live release at Miles Toyota
- **Patch** (x.x.**1**): bug fixes · **Minor** (x.**1**.x): new features · **Major** (**1**.x.x): big or breaking changes

## [Unreleased]

### Phase 32: five pages to the approved design (in progress, 11 Dec 2026; local branch `phase-32`, not pushed)
- **Reports rebuilt (page 1 of 5):** a Today / 7 days / 30 days switch (7 days by default, remembered per person) and a groomer filter; a dark headline panel with jobs finished, the change on the period before in words, each groomer's total and jobs per day (or per hour today) as columns split by groomer; Average wait, Average job and On time (a ring) tiles; "How long a groom takes" (average job and wait as lines, a gap on a day with no jobs); "When work happens" (started and finished per hour, busiest start named); By groomer (jobs, average job and wait, on time, flagged); Priority and problems (the priority split as one bar, finished late, flagged, and the flagged jobs with their rego linking to the map). Jobs by type, jobs by who asked and "sorted it myself" are gone.
- **Charts drawn by hand in SVG** (`src/components/charts/`), each with a name and a hidden table; all the numbers come from `src/domain/reports.ts`, in the yard's time zone.
- **New tokens:** groomer chart colours `series-1` (teal), `series-2` (violet), `series-3` (pink) and `series-other` (grey), with an inverted-panel set, Light and Dark; `radius-lg` (12px) for page-level cards. Headings in sentence case.
- **Demo only:** 7 to 60 days of older finished jobs, so the 30-day report and the 30 days before it aren't empty. The sample data migration and the test copy keep their one week.
- No migration, no Edge Function change; who can open Reports is unchanged (Tracy, RJ and the admin).
- "When work happens": the "Started" and "Finished" captions and the busiest-hour counts now have their own rows, so a tall first-hour bar no longer runs into a caption.
- **Reports hour charts show only 8 am to 6 pm** (12 Dec 2026), like the Office job chart: the Today columns, "How long a groom takes" on Today and "When work happens" no longer stretch for a job outside the working day; that job is left out of the hour charts but still counts in every total, tile, By groomer and Priority. Busiest start always names an hour in the working day.
- **Office restyled (page 2 of 5):** Today so far is one ring (jobs done of today's total, the same jobs as the cards) with three tiles, Average wait, Average job and On time, each compared with yesterday by this time in words; the day chart is one tap away and unchanged. Each groomer's column has a thin day bar (solid done, striped on the go, outlined waiting) with the same counts in words, and the job they are on sits first under Now with a teal edge. "Flagged" is now **Needs a look** (flagged jobs only). Page cards have 12px corners and sentence-case headings. No migration, no query change.
- `vercel.json` gets `"git": { "deploymentEnabled": false }` so Vercel stops building every pushed branch. Untested against the by-hand production deploy; remove it if that deploy is refused.

### Phase 31: the tidy batch (in progress, 11 Dec 2026; local branch `phase-31`, not pushed)
- **Office cards are slimmer:** the location is plain text, and the asker and "Done by" lines are gone (My jobs gets the same slimmer card).
- **A card opens a pop-up:** tap any Office card (up next, on the go, Done today, Flagged) for the full details: the car, where it is with Go to yard, who asked, who it is for or did it, the times, the note and the flags. The rego plate still goes straight to the map.
- **Fewer buttons on waiting cards:** High, Med, Low, Edit and the three-dot menu (it only held Cancel job) moved into the pop-up, for the same people.
- **Review fixes:** the job chart no longer draws a sliver for a bar that only touches 8 am or 6 pm, its Now label clears the hour labels, cars in an unknown yard sort last, and the Calendar's hours box is now the only thing that scrolls on a laptop.
- **Calendar, many Any time jobs:** on a laptop a day with lots of Any time jobs no longer cuts jobs off. The Any time list scrolls inside its own space (up to 40% of the day) and the hours box stays in view.
- **Today so far chart:** always 8 am to 6 pm; a bar past either edge is cut off there.
- **Change-job form:** Day and Time no longer say "(optional)".
- **Map:** the key is a plain row under the map (no fold, no per-yard car lines), and the list beside the map shows every car, By status (Ready first) or By location, remembered per person.
- **Calendar:** on a laptop the day is as tall as the month and the hour rows fill it evenly.

### Phase 30: UI touch-up (in progress, 10 Dec 2026; local branch `phase-30`, not pushed)
- **Choose a bay on a small map:** on a car's form (Edit details and Add a car) the Bay is now its choice in words and a Choose on a map button. It opens the drawn yard in a popup; tap a free bay to choose it. Taken bays can't be chosen. Yard tabs, Not in a yard and a plain list are in the picker too.
- **Built:** one button file (`src/components/buttons.ts`) with seven kinds, red for every destructive action, teal for picked toggles and tabs, no shadows or button pills; one Manage button per person on Staff opening a sheet, and Add a person in the same sheet; a quieter Map (Key fold, Ready list, Edit layout beside the yard tabs) and layout editor; an hour-by-hour day panel on the Calendar (Any time group, Now line, a teal dot on each timed job); a shorter section sheet in the editor (Name and Section letter on one row, one help line); the zoom buttons turn into a row on a short landscape phone; Reports rego plates and the photo pickers use the shared looks.
- **Design tokens:** `docs/brand/tokens.json` is plain values again (adds `brand-tint`, `on-alert`, type sizes in use and the 44px tap size); `src/lib/tokens.test.ts` fails when it and `src/index.css` disagree.
- **One place for notes on a car (11 Dec 2026; migration not applied):** a car's Damage notes are now just **Notes**, its only place for notes (damage, photos, anything); the one-line "Note (optional)" is gone from Edit details, Add a car and Move a car here. `20261219000000_one_notes.sql` copies every old one-line note into that car's Notes under whoever wrote it, at the time they wrote it (the same text once per car), and makes `save_car` and `remove_car` put any note they are still sent into Notes. Apply it on live before deploying the new build.
- **Notes review fixes (11 Dec 2026; migrations not applied):** the admin's old one-line notes were left out of the copy (reversed below); `20261219000100_car_note_cap_on_save.sql` gives a note sent to `save_car` or `remove_car` the same 30-a-day cap and "notes working" check as Notes (over the cap the whole save is refused) and takes those two functions away from `service_role`; the pgTAP counts are fixed. On live apply `20261218000000`, `20261219000000`, then `20261219000100`, all before the deploy.
- **Test copy:** `livelike.sh refresh` stops with the real error when a migration fails instead of quietly resetting the data, decides whether to load made-up data from the database's staff rows, and ends (with `status`) by printing the staff count, failing when there are none.
- **Bay picker on a phone:** a full-height sheet; the drawn yard takes all the room left, the zoom buttons sit below it so they cover no bay, and Choose from a list and Not in a yard stack full width.
- **Security (migration not applied):** `20261218000000_revoke_service_role_save_yard_layout.sql` revokes `service_role` EXECUTE on `save_yard_layout(text,text,jsonb,jsonb)`. Nothing calls it as `service_role`. Apply only with Karlos's OK.
- **Car drawing, option A (Karlos's pick):** the same top-down car with no drop shadow, a thinner outline, plain glass (the pillar line is gone), smaller mirrors and a stronger halo behind the rego. Car paint on the map is shown at one shared strength (`CAR_PAINT_MIX` in `src/lib/paint.ts`, 46% since 11 Dec, the rest the lot's own colour), so a red or blue car no longer shouts; status is still the disc and word. The rego is the lot's name colour with a lot-coloured halo, readable on every paint in both themes.
- **Tour:** the groomer's Map step now says empty gaps between sections close up when you save in Edit layout (it was a help line on the editor page).
- **Tidy-up, batch 1 (11 Dec 2026):** the tabs are always Office, My jobs, Map, Calendar, Reports, Staff, and a groomer lands on My jobs after signing in (everyone else on Office).
- **Tidy-up, batch 2 (11 Dec 2026):** Office right-hand column is Done today, Flagged (both open) then Recent activity (closed), stacked under the board on a phone; the Groomers fold is gone (Staff does the same); the job chart opens on 8 am to 6 pm and the Calendar day starts at 8 am; High, Medium and Low show as soft red, orange and yellow chips with the word.
- **Tidy-up, batch 3 (11 Dec 2026):** My jobs has Done today, Your day and Recent activity (closed) in a wider right-hand column that sits against the main one instead of leaving a gap.
- **Tidy-up, desktop test (11 Dec 2026):** the Map's car lists live only on the right (Ready, and Not in a yard; each car once, under the map on a phone); the car pop-up runs Status and Cleaned, Edit details (open), Damage notes, then History and Remove car in the bottom row, and the Bay select is full width; the Office High, Med and Low buttons are tinted red, orange and yellow, the picked one with an ink line and bold words; the Today so far chart cannot start before today's midnight; `AddPerson` is sheet-only.
- **Calendar timeline always there (11 Dec 2026):** the day panel beside the month shows the hours (and the Now line today) even when nothing is booked; before, an empty day, which is what the Calendar opens on, showed only "Nothing booked for this day."
- **Car colours softer and the same everywhere (11 Dec 2026):** car paint is now 46% (was 55%), the lowest that still keeps every car's outline at 3:1 against the map, and the small car icons on the Office cards, lists, bay list, search, pickers and the car pop-up use the same softened colour as the map, so a blue car is the same blue everywhere in a theme.
- **The admin's old notes are copied too (11 Dec 2026; migration not applied):** Karlos's call ("Just carry the notes across"). `20261219000000`'s copy no longer leaves out the admin's old one-line notes, so they become visible to all staff in that car's Notes, shown as Office. pgTAP counts updated.
- **Calendar hours start at 8 am (11 Dec 2026):** the day's "By the hour" box shows 8 am to 5 pm in full from the top, with no inner scroll; it scrolls (opening at the first job or Now) only when a job or the Now line is outside those hours. Before, it opened scrolled to Now, so today looked like it started at 11 am.
- **Lighter car icons (11 Dec 2026):** the small car icons mix the paint into the card's border colour instead of the dark lot, so they are a light tint on white cards and a soft tone on dark ones. The map's cars are unchanged.
- **Not done:** the tapped-empty-bay layout. Design approved 10 Dec 2026; the spec is in `docs/handoffs/phase-30.md`.

### Phase 29: a live-like test copy on the dev server, and more room on the map edges (in progress, 9 Dec 2026; local branch `phase-29`, not pushed)
- **More room past the map's edges (built, commit `efb77a4`):** the Map already had some slack when zoomed in, but it was a share of what was zoomed away, so it was tiny near full view and over two screens at 4x. Now the view can go a third of its own size past the yard on every side at any zoom, and the view can never leave the yard entirely (full view now pans too, see "Map free scroll" below). The layout editor already had a full screen of room in every direction; it is unchanged and one test pins it. (Karlos, 9 Dec 2026: "a bit of extra space on the map, so it doesn't feel like you're just stuck in one place")
- **Live-like test copy (built, 9 Dec 2026):** `scripts/livelike.sh` builds and runs a second test copy on the dev server with a real local database, on port 3200 over plain http, home network and private remote-access network only. Sign-in works with made-up logins only. One command refreshes it to a branch, one resets it to fresh made-up data, one clears sign-in lockouts, one shows status and one removes it. Photos, push, install to home screen and emails are not proved by it. How to use it: `docs/handoffs/phase-29.md`.
- **Same-origin API setting:** `VITE_SUPABASE_URL=same-origin` makes the app use the page's own address for its API, so one web address serves the app and its API (used by the test copy; production is unchanged).
- **Map free scroll:** one finger or a mouse drag pans the Map at every zoom, including full view, a third of the view past each edge, with at least two thirds of the view over the yard. The map always takes touch itself, so the page scrolls from anywhere off the map. The zoom-out button and Ctrl with the wheel snap back to the whole yard; a pinch never snaps. A section added out in the slack grows the fit. Re-centring on a picked bay no longer fires on a resize. Not yet tried on a real phone.
- **Was planned, now built (above):** a second test copy on the dev server with a real local database, working sign-in with made-up logins only, one command to reset it and one to clear sign-in lockouts. The design and the questions for Karlos are in `docs/handoffs/phase-29.md`. No migration, no function deploy and no production deploy are planned.

### Phase 28: the yard layout editor is dragged, not buttoned (merged as PR #51, `8f6d6ea`, 8 Dec 2026; live 9 Dec 2026: migrations recorded as `20261208103148` and `20261208134135`, production deployment `dpl_3zcNP89oxe7n5JP6WzqEMVvbhf1k`)
- **Drag to edit:** in the layout editor a section moves by dragging it (mouse drag, or on a phone touch and hold for a moment, then drag) one bay at a time, and its handles on the end and bottom make it bigger or smaller by whole rows and bays. A drop that overlaps another section, or a resize that would strand a car, is refused at once. One undo step per drag. With a section picked, the arrow keys move it and Shift with an arrow resizes it.
- **Room to drag (round two):** dragging empty space pans the editor's map at any zoom, the view can roam one yard-width past each edge, carrying a section to the edge makes the view follow, and the view stays put after a drop ("Whole yard" re-fits). Tapping empty space, or Escape, puts the section down. Section name labels can be grabbed. One-finger panning on the zoomed Map now follows the whole drag. A second finger landing while a section is lifted puts it back. (Karlos, 8 Dec 2026: "extra white space where you can drag to", "when I tap on white space ... it should deselect it")
- **No More button, no arrows or steppers:** the Section letter sits beside the name, the zoom buttons show in the editor, and on a phone the controls open by themselves when a section is picked. A picked bay's name row comes first in the panel and stays on one line.
- **Bay names:** pick a bay in the editor and give it an optional name (at most 10 characters; letters, including macron vowels, numbers, spaces and hyphens; at least one letter; no repeats in a yard in any case; not another bay's code; not shaped like a bay code such as "Ml-2" or "A-1"). The Map shows the name in place of the number, and places read like "Wash (M2-1)". Names and yard or section names with invisible or control characters are refused. Migration `20261216000000_bay_names.sql` (a nullable `slots.name`, one name per yard, a save that sends no name keeps the saved one). (Karlos, 8 Dec 2026: "Yes, please allow macrons")
- **Layout changes in History (round two):** every layout save that changed something keeps the yard as it was and as it became, and a folded "Layout changes" section on History shows them to every role, newest first, 20 at a time ("Moved Middle rows.", "Named bay M2-1 Wash."). The admin shows as "Office". The latest 200 a yard are kept; a save over 262,144 bytes is refused. Same migration as bay names. (Karlos, 8 Dec 2026: "there should be no limit to how a layout can be changed", "everyone can see the history of the layout change, but that will be in its own section")
- **Every role can edit the yard layout,** sales included ("because everyone should be able to edit the yard").
- **Every role adds, moves, removes and re-statuses cars (round two):** sales and managers do what a groomer does with a car, on the Map's one car pop-up. Jobs are unchanged. Migration `20261217000000_everyone_moves_cars.sql` (`save_car`, `remove_car` and `set_car_status` list every staff role). (Karlos, 8 Dec 2026: "a salesperson should be able to add or move a car, just like the groomers and the admins and the managers")
- **The editor draws a layout as stored and settles it:** big empty gaps between sections close up when the editor opens and on Save, and it says so.
- **Removed bays stay removed:** a bay taken out on its own no longer comes back when its section is renamed, moved or resized; "Put back removed bays" brings them back.
- **The Map's empty-bay pop-up:** "New car" or "Move a car here", with every car on the board searchable by rego. A car moves into the bay in two taps. (Karlos, 8 Dec 2026)

- **Staff can't see what the admin login did (Phase 26):** wherever it must still show (cards, Calendar, Today so far, reports, damage notes, History and its CSV, the activity feed, push, email and in-app alerts, a refused claim) the admin is named "Office"; only the admin login sees its own actions in History and the feed, and only it sees "Karlos (KP)". Feedback is unchanged. Migration `20261215000000_admin_actions_hidden.sql` (a restrictive read rule on `task_log`, using `private.admin_ids()`; `car_notes_for` and `claim_task` name the admin Office to others; a job the admin cancelled keeps its cancel time in History; nobody else can be named Office). Boards still reload live when the admin acts: every log write adds a row to `board_pings` (no name, no rego), which the app listens to instead. A push's tag no longer carries who did it. Merged (PR #50, `43bf297`) and live on 8 Dec 2026: the migration is live as version `20261208002413`, `send-alerts` v21 and `forgot-pin` v17 are deployed, and production is `dpl_BS4pNewvy9qDZGtvDZXQHWEd7Lx5`. (Karlos, 8 Dec 2026)
- **Steadier `map-keys` test (Phase 26):** it now waits for focus to come back to the bay after Escape before the final Tab (the dialog's close event can land late); 40 of 40 passes on the Windows PC where it failed about 1 run in 5. Test only, no app change.
- **Test data cleared from live (8 Dec 2026):** nine history rows from a 5 Dec car test (made-up rego) were deleted with Karlos's OK; live history is the 13 real set-up rows. New rule: no testing on the live site, test on the dev server's copies.
- **Calendar is a month grid (Phase 26):** the Calendar tab shows the whole month, Monday to Sunday, with a job count on each day (priority dots from tablet width, a marker on days with a job for you). Tap a day to list its jobs under the grid, or in a panel beside it on a laptop; the day is kept in the address (`/calendar?day=...`). Month buttons and keys (arrows, Home, End, Page up and down) stop at this month and at the last bookable month. Edit and Cancel are unchanged. No database change. Merged (PR #50) and live on 8 Dec 2026. (Karlos, 3 Dec 2026)
- **The Calendar's month grid is an inverted panel (Phase 26):** dark in light mode and pale in dark mode, so the calendar stands out; the heading, buttons and the day's list keep the normal theme. New `panel-inverse` colours in the brand guide and tokens. (Karlos, 4 Dec 2026)
- **No site name in the header:** it shows only the Ottobay logo, and the car make box says "Make and model" (Karlos, 28 Nov 2026; live 28 Nov 2026, PR #29)
- **New address added:** `ottobay.vercel.app` is a second production domain on the same Vercel project and serves the same build. Sign-in now works there too (the Turnstile widget and `TURNSTILE_HOSTNAMES` hold both addresses, 1 Dec 2026). The old address stays
- **Name menu tidied:** it holds only Profile, Settings and Sign out (or Switch person), plus a groomer's status. Feedback inbox moved to a row on Profile, shown only to the people who read feedback (no change to who that is)
- **No more switches on the live board:** the demo switch and RJ's "Reset demo data" are gone from the live database (the pitch demo site keeps its own sample data and reset), and car damage notes are always on, with no on and off switch. Migration `20261212000000_remove_switches.sql`; `scripts/check-live.mjs` is deleted (Phase 24 slice 7, not live yet)
- **Photos added to a damage note later (Phase 25):** anyone signed in adds a photo to any damage note at any time (no author check, no 15 minute window), up to 3 a note in total; the note says "Photos by" with first names, and a full note says so. Migration `20261213000000_note_photos_later.sql` (adds `car_note_photos.added_by`, filled from each note's author; each person may leave 2 unfinished uploads a note a day; not live yet). A photo that fails on a note that has meanwhile filled up says so instead of offering Retry
- **Map tab phone pass (Phase 25, slice 6):** a count beside Map and List ("22 bays, 7 cars, 15 free"), and Edit layout sits with the zoom buttons under the map; an iPad (768 wide) no-sideways-scroll check
- **Yard layout editor is a page of just editing (Phase 25, slice 5):** no tabs, a slim top bar, the lot drawn live, a bottom sheet on a phone and a side panel on a laptop; sections may not overlap; leaving with unsaved changes asks first

### Phase 27: work email and password first, PIN second (merged as PR #49, `69e8894`; live 5 Dec 2026: migration recorded as `20261204173506`, `pin-sign-in` v11, `manage-staff` v18, production deployed)
- **Sign in with work email and password,** with a "Sign in with PIN instead" link; the device remembers which you used. "Email me a code" stays. The admin still signs in by PIN.
- **First time:** a temporary password from Tracy or RJ opens a welcome step to choose your own password and, if you like, a PIN (or set one later on Profile).
- **Profile:** Change password, and Set a PIN or Change PIN, both with your password.
- **Staff page:** Add someone takes a work email; "Make temporary password" for anyone Not set up (shown once, with Copy, lasts 48 hours); "Reset PIN" asks first and only removes the PIN.
- **Setup codes are gone from the app** (`/setup` goes to the start page).
- **Reset password on the Staff page,** for someone who forgot theirs: it asks first, then gives a temporary password to pass on, signs them out everywhere and removes their PIN too (they choose a new one).
- **Passwords need at least 8 characters** and can't be a common password (the SecLists 10k list, cut to 8 or more characters, plus the demo password: 2,163 entries, checked by the server only), only numbers, the work email or a fruit and numbers.
- **Make a new temporary password:** making one for someone who still has a live one says until when it lasts and asks before replacing it.
- **Remove my PIN** on Profile, with your password (not for the admin, and not for someone whose PIN is their only way in).
- **History shows sign-in changes** (temporary passwords, resets, chosen passwords, removed PINs, unlocks) to RJ and the admin only, and the database keeps those rows from everyone else; not in the activity feed.
- **The first round on live goes through the Staff page:** the admin sets each manager's work email and makes their temporary password; the managers then do the same for their staff. `scripts/issue-passwords.mjs` is a fallback only.
- **Easier to use with a screen reader and keyboard:** sign-in notices are read out, focus returns to the person's name after each Staff dialog, the clipboard is cleared however the password pop-up closes, and it reminds you to read the password out rather than message it. PIN boxes don't offer to save the PIN.
- **Database review fixes (unapplied migration changed in place):** Reset PIN needs a work email; turning a login off waits for a password change under way; the stored password is read again under the locks; daily caps of 100 wrong tries on a work email (per trust group) and 50 on one login's own checks; setup codes can't be made by signed-in staff any more; `pin-sign-in` logs a warning when a work email's wrong-try budget closes.
- **`issue-passwords.mjs`** refuses a list or out file inside any git repository (real paths compared) and warns when the out file is in OneDrive. `scripts/check-setup-code.mjs` and `scripts/check-clear-pins.mjs` are retired.
- **Unlock sign-in on the Staff page:** after a short confirm, clears someone's wrong tries so they can sign in again (it changes no password or PIN); shown in History's sign-in changes. Same rules as Reset PIN: not yourself, not the admin, only people you outrank.
- **A work email can't be cleared** from someone who has no PIN, since it is how they sign in: "<Name> signs in with this email. Give them a new one, don't clear it."
- **Set a PIN with your password** checks the password again once the PIN is on, and takes the PIN off if a manager reset the password meanwhile.
- **`issue-passwords.mjs`** also refuses a list or out path that is a link or a folder (it must be a plain file), and warns about Dropbox and Google Drive folders as well as OneDrive.
- **Demo:** the sample people share one made-up password, shown on Profile in the demo only, so Change password and Set a PIN can be tried.
- **`scripts/issue-passwords.mjs`** gives everyone on Karlos's private list a first-time password before the release (Karlos runs it); `scripts/check-password-sign-in.mjs` proves the whole sign-in on the local stack.

### Phase 24: first-time sign-in with a setup code (built 3 Dec 2026 evening, not merged, nothing live)
- **Setup codes:** a manager or the admin shows a single-use code (30 minutes) from the Staff page; the person makes their own 8-number PIN at `/setup`. Managers never see a PIN. A small Copy button sits beside the code.
- **One weak-PIN rule for everyone;** PINs are exactly 8 numbers; the raw-PIN changeover and the 6-number allowance are gone.
- **Migration `20261212000000_remove_switches.sql`:** the demo switch and the car notes switch are removed; `check-live.mjs` is deleted.
- **Tests:** Staff and set-up tests no longer pause between keystrokes, which fixes the flaky 5 s timeouts under load.
- **Docs and scripts:** `create-logins.mjs` makes sample logins with no PIN; `CLAUDE.md`, `README.md` and `phase-24.md` updated (live steps in order, how to test it). Phone screenshots retaken as true viewport shots.

### Phase 23: clean-up (merged and live 3 Dec 2026, PR #46 as `e39822c`; no migration or function deploy)
- **Database types are regenerated and checked in CI.** `src/data/database.types.ts` is now the Supabase CLI's own output (it was a hand-kept subset): it adds car notes, feedback, the PIN and sign-in functions and both `update_task` overloads. CI's `database` job regenerates it and fails on any difference
- **Supabase CLI moved from 2.122.0 to 3.5.0** in CI and for the local proofs (database tests 1449 checks in 9 files, claim race 3 of 3, car-note files 33 of 33, email code 36 of 36, all on the new CLI)
- **The logo is drawn inline:** one fewer download on first load
- **The fonts README is out of the public folder,** so it is no longer served on the site
- **Nine unused exports dropped**
- **Migration history compared with live:** 33 of 33 match by name, 27 byte-identical, six differ only in comments, a trailing newline or an equivalent escape (one applied in part on purpose); no differences in behaviour, no migration edited

### Phase 22: alert settings and reminders (merged and live 2 Dec 2026, PR #45 as `ebac8db`; migration `20261210000000_alert_settings` applied to live; `send-alerts` v18 and `forgot-pin` v13; production `dpl_FN9ReXmf1dGu9ftnb3q5hptSeqKx`)
- **Settings has two clear cards: Phone notifications and Email notifications.** Phone: turn alerts on or off for this device, then a switch for each kind: New job for me (groomers), Car ready and updates on jobs I asked for (anyone who asks for jobs), A job is flagged (Tracy, RJ and the admin), Reminder: jobs booked for tomorrow. Email: Car I asked for is ready (the old switch), New job for me (groomers), Reminder. Only the switches for your role show. Phone ones start on, so nothing changes until you flip one; email ones start off. Phone switches wait until alerts are on for the device; email ones need a work email. The admin has no email card
- **A switched-off phone alert stays quiet:** no push, and in an open app no sound or system notification (the banner still shows on the board)
- **"Email me when I get a job":** a groomer with the switch on and a work email gets an email for each new job sent to them (or to Any groomer while they are On shift). Built now, sends once the email service is set up
- **Reminders the day before a booked job,** in the 5 pm hour NZ time (right across daylight saving): the groomer it is for and the person who asked, by phone and/or email per their switches. One reminder each, listing their jobs. Each job is claimed once per day before it is sent, so a replayed or doubled request never sends twice; a request outside 5 pm is refused. A later run in the hour (up to 5:50 pm) picks up anything not yet sent, as a new notification
- Settings says "Getting your switches." until they load, and that banners always show while the app is open (the switches set sound and phone notifications). A switch ignores taps while it saves. The open app stays quiet until your switches have loaded
- If the switches can't be read, phone alerts still go as before and the new emails don't
- Database: new table `alert_settings`, functions `set_alert_setting` and `claim_reminders` (service role only, at most 100 jobs a call), and a pg_cron job every 10 minutes from 04:00 to 05:50 UTC (migration `20261210000000_alert_settings.sql`). Redeploy `send-alerts` and `forgot-pin` together (both import the changed `_shared/alertRules.ts`). The database tests for it first run in CI. Detail in `docs/handoffs/alert-settings.md`

### Phase 21: Profile area (merged and live 2 Dec 2026, PR #44 as `b64f2fa`; front end only, live with Phase 22)
- **Profile is a small area with a left-hand nav:** Profile (details and Change PIN), Settings (alerts, the car-ready email switch, appearance, and a Tutorial card with "Show me around again"), Feedback (send form with My feedback under it) and About (logo, what Ottobay is, version 0.2, made by KP Enterprise). Sign out sits apart at the bottom. On a phone `/profile` is a list of four big rows with Sign out under it, and each page has a back link
- **The name menu** is now your shift status (groomers), Profile, Settings, a divider and Sign out. "Send feedback" moved into the Profile nav. Feedback inbox stays for readers. The new-reply dot shows on the Feedback item
- **Old links still work:** `/feedback`, `/pin`, `/profile#change-pin`, `#my-feedback`, `#alerts`, `#appearance`, `#tour`. The Change PIN link on the Staff page now shows only for real (PIN) sign-ins
- **A signed-out link comes back after sign-in:** open `/yards?car=REGO` while signed out, sign in, and you land on that page. Only a path inside the app is accepted
- **Return after sign-in is stricter:** the saved address is refused if it is the Forgot PIN page by any spelling (case, percent-encoding, trailing slash), has dot segments, a bad percent-encoding, or any space or control character. The Forgot PIN route is case-sensitive. After a sign-out or an expired session on a screen (kept in `sessionStorage`, survives a reload) no address is saved until the next sign-in, so the next person never lands on the last person's page
- The page heading on a laptop is now the page name (Settings, Feedback, About), as on a phone. Moving between Profile pages puts focus on the heading and scrolls to the top. "Need help? Ask Tracy or RJ." on About shows only to groomers and sales
- No database or Edge Function change. Detail in `docs/handoffs/profile-settings.md`

### Phase 20: phone alerts on live and a first-time tour (merged and live 1 to 2 Dec 2026, PR #43 as `d619ee5`; `send-alerts` v17 and `forgot-pin` v12; production `dpl_8jrh6MgtW9Cjn541Q4S4CfGZC4r8`)
- **A short tour shows the first time someone signs in on a device.** It is written per role (groomer, sales, branch manager, general manager; the admin gets none), points at the real buttons with a ring, and can be skipped, stepped back and closed with Escape. It is shown once per person per device (kept in the browser under `gb-tours`) and "Show me around" on Profile plays it again. If a step's button is not on the page it waits a few seconds, then skips the step. Works in dark mode, with reduced motion and on a phone (the card stays clear of the tab bar and of the button it points at)
- **The two Edge Functions' fallback address is now `ottobay.vercel.app`:** the push contact in `send-alerts` and the link in `forgot-pin` emails. Both are used only while `APP_URL` is unset. Redeploy only those two functions, with `verify_jwt` still off. Detail in `docs/handoffs/phase-20.md`

### Delete a job photo (merged 1 Dec 2026, PR #42 as `4253ebe`; migration `20261209000000_task_photo_delete.sql` applied to live 1 Dec 2026; code live with the Phase 20 deployment)
- **Tracy, RJ and the admin can delete a job photo.** Open a photo from a job card (Done today, Flagged, Reports or History) and press Delete photo. It asks "Delete this photo?" first, with Keep it and Delete photo. The photo leaves the job at once, with no reload, and a message says "Photo deleted." Groomers and sales see no delete control. Damage-note photos are unchanged
- **The delete is logged** as "Tracy removed a photo from GBA202" in the job's history and sends no alert. A deleted photo frees its place, so the groomer can add another while the upload window is open
- **If the file can't be removed from storage** the photo is already gone from the job, so no error shows. The message says "Photo deleted. The file couldn't be removed from storage." with a Try removing the file again button (same as damage notes). If the screen can't refresh after a delete, the delete still counts as done and the retry is still offered
- **Files left behind are swept.** Each later delete on the same job also removes that job's files that are on no photo and more than 5 minutes old (a file whose removal failed or never ran because the tab closed, or an upload that never made it onto the job), so they don't stay readable, use up the job's upload room or get added back. A groomer's upload in progress is never touched
- **The open photo stays the open photo.** If another device deletes a photo while the view is open, the view follows the photo on screen; if that photo itself goes, the view closes and the "Delete this photo?" question is dropped
- **Database** (migration `20261209000000_task_photo_delete.sql`): `delete_task_photo(p_path)` for manager, general manager and admin only. It returns the files to remove: the photo's own file, then that job's leftovers. It must be applied to live BEFORE the app is deployed. Detail in `docs/handoffs/job-photo-delete.md`
- **Demo mode** now names each photo with a random id (as live does), so a new photo can't take the name of one still there after a delete

### Phase 18: car icons (merged and live 1 Dec 2026, PR #40; migration applied to live; production `dpl_FgVvu4KymZR8zn46zCwiUzUBUdcs` of `main` at `614cc63`)
- **Every car is drawn as a small icon of its body type, in its paint colour.** Six of our own drawings (hatch, sedan, SUV, ute, van, people mover) and a neutral shape for "not sure". It shows on job cards, the Map car panel, the Ready list (which now also says "colour make" in words), the bay list, rego search results and occupied bays on the drawn map. It is not on the Calendar or the "For" picker. No paid pictures and no outside service
- **The body type is a guess that staff can correct.** The app reads the make and model text (body words first, then model names across many makes; years ignored, accents read). A new Body type box on the car form shows "Auto (guessed: ...)" or one of the six, and a stored choice always wins
- **Drawn bays show the icon once the map is zoomed in far enough** (about 10 px tall on screen; smaller than that it blurs, so the bay shows just its colour and rego). The icon sits above the rego, vertical bays put the rego clear of the status badge, and 7 and 8 character regos shrink to fit
- **Screen readers:** icons beside "colour make" words are decorative; a drawn bay is still one button and its name now includes the colour and type ("GBA303, Black ute, row 1, bay 3, Ready")
- **Database** (migration `20261208000100_car_body_type.sql`, 3871 bytes, MD5 `8ca616e50b086ad61e2933f30fbdbc2c` of the committed file): `cars.body_type`, null meaning the guess, limited to the six values; `save_car` takes the body type as an 8th argument and the 7-argument form is dropped. Left out it keeps the stored value (so an open tab on an older app never wipes a correction), an explicit null goes back to the guess, and a bad value is refused with 22023. Must be applied BEFORE the app is deployed
- **Checks (1 Dec 2026):** 915 unit tests (73 files) plus 7 script tests, 137 end-to-end passed with 7 skipped, typecheck, lint (2 known warnings) and build clean. Last run on the branch by the builder: pgTAP 1264 in 7 files, claim race 3 of 3, storage proof 33 of 33. Detail in `docs/handoffs/phase-18.md`

### Phase 17, PR B: fonts and map keys (PR #36, merged 29 Nov 2026; deployed to production 29 Nov 2026 as `dpl_28no8DKiB3TiWK1bTmdS5yR7u1fo`, headers and font files checked on both addresses)
- **Fonts are served from the site (audit M11).** Outfit, Inter and JetBrains Mono are now files in `public/fonts` (Latin and Latin-extended subsets, `woff2`, 223,480 bytes in all, SIL Open Font Licence with its notices beside them; the Latin-extended files, 111,500 bytes, are not preloaded and download only when a page shows a character in that range), declared with `font-display: swap` in `src/index.css`. The Google preconnects and stylesheet are gone from `index.html`, `fonts.googleapis.com` is gone from `style-src` and `fonts.gstatic.com` from `font-src` in the CSP, and the Inter and Outfit Latin files are preloaded. Nothing else in the policy changed. Looks the same: 25 of 28 before and after screenshots are byte-identical and the other three differ only by the typing caret (checked by eye on two of them). `/fonts/*` is cached for a week, not forever, because the file names carry no version.
- **The yard map is one tab stop with arrow keys (audit M19).** Tab enters the map at the last bay you used (or the first) and the next Tab leaves it, instead of about 40 stops. Arrow keys move to the nearest bay in that direction by drawn position (`src/lib/bayNav.ts`), Home and End go to the first and last bay, Enter and Space still open a bay, and a zoomed-in map pans a far bay into view. A screen-reader hint ("Arrow keys move between bays. Home and End go to the first and last bay. Enter or Space opens a bay.") is read on the map and on the bay Tab lands on until the keys are first used. Names, states, the focus ring, mouse and touch, the List view and the yard editor's preview are unchanged apart from the shared tab stop.
- **Grey car contrast checked:** white text on Grey (`#737370`) is 4.76:1, which passes the 4.5:1 rule. No change.

### Phase 17, PR C: small database clean-up and the leftovers (PR #38, merged 29 Nov 2026 as `f6cc8a3`; migration applied and deployed to production 29 Nov 2026 as `dpl_6NXxZoheBKDD3jvgN7tsnpaREdTX`, both addresses checked)
- **The leftover 7-argument `update_task` is dropped** (migration `20261208000000_drop_old_update_task.sql`, 588 bytes, MD5 `36c99cf3936d469c5bcc3a0ad216e8fe`). It only asked an old page to refresh; the app sends 9 arguments, and the 8-argument version stays. A 7-argument call now gets "function not found" and cannot land on another version (neither has a default). pgTAP in `booked_jobs.test.sql`: 1204 checks in all six files
- **CI actions on the Node 24 runtime:** `actions/checkout` v7.0.1 and `actions/setup-node` v7.1.0, pinned to full commit SHAs; `supabase/setup-cli` stays at v3.2.0 (the newest). Release notes checked: nothing this workflow relies on changed. They ran clean on GitHub and the older-runtime warning is gone
- **The scroll to a car from a search link respects reduced motion** (Phase 11 low item; `src/components/YardMap.tsx`, tested)
- **Every Phase 11 leftover has a final status** in `docs/handoffs/phase-17.md`: done, fixed here, deferred with its reason and where it goes, or Karlos's. Found already done: the drawer closing on a drag, `no-store` on `manage-staff`, the CSV export gate
- **The retired `scripts/check-live.mjs`** now expects "not found" for the 7-argument call (not run; the script is retired)
- **Live, with Karlos's OK, 29 Nov 2026:** the migration was applied once after an MD5 and size check (live version 20261129021650; only the 8- and 9-argument `update_task` remain) and `main` at `f6cc8a3` was deployed (`/`, `/office`, `/groomer`, `/calendar`, `/feedback` and `/yards` returned 200 on both addresses; the CSP lists no Google host). No Edge Function deploy, no data written. CI on `main`: both jobs green

### Phase 17, PR A: tests and CI (PR #35, merged 29 Nov 2026; nothing to deploy)
- **End-to-end tests run against a built bundle** (`vite build` into `dist-e2e/`, then `vite preview` on port 5180) instead of the on-demand dev server, with two workers on a laptop (CI picks its own) and a trace kept for a failed test. No timeout was raised and no retry added. Three runs in a row with the unit tests running alongside: 125 passed, 5 skipped each time. `?admin` still works in that build through `VITE_DEMO_ADMIN=yes`, set only by the e2e build; a normal production build ignores `?admin` as before (`demoAdmin` in `src/data/backend.ts`, tested).
- **Two Calendar specs made order-proof:** the cancel test counted the text of the rego, which the "Cancelled ..." message also contains, and the booked-job test did not open the folded Any groomer column on a phone. Both failed now and then under load; neither was an app bug.
- **CI has a second job, `database`** (proved locally from a stopped stack: 1200 pgTAP checks, the race check, 33 storage checks; not yet run on GitHub): local Supabase stack (CLI pinned to 2.122.0, only Postgres, Auth, the REST API, Storage and the gateway), then `supabase test db` (pgTAP), `scripts/check-claim-race.mjs` and, last, `scripts/check-car-note-files.mjs`. No secrets.
- **Every action in the workflow is pinned to a full commit SHA**, with its version in a comment.
- **`npm run test` also runs `scripts/create-admin.test.mjs`** (7 tests, Node's own runner); the Edge Function tests were already part of the Vitest run.
- **Docs:** Phase 17 handoff refreshed with the status of every Phase 11 leftover and every item handed on by Phases 12 to 16; Phase 11's notes marked where already done; README phase table brought up to Phase 17; `docs/plan.md` has a dated note; `CLAUDE.md` fixed (latest migration, `check-live.mjs` retired, commands and CI). The stale Phase 9 mock-up is deleted.

### Phase 16: damage notes with photos on cars (merged and live 29 Nov 2026, switched off, PR #33)
- **Damage notes** on a car: anyone signed in adds a short note (up to 200 characters, "what and where, for example: dent on rear door") to a car in the yard, in a **Damage notes** section on the Map car panel and under a car's history. It is separate from the one-line note typed when a car is moved, added or removed
- **Up to 3 photos a note,** added by the note's author for 15 minutes after writing it, with the camera or from the gallery. Photos are shrunk on the phone as they are picked. If a photo fails the note stays and the failed photo can be retried or skipped. Nobody edits a note; managers, general managers and the admin delete one (and its photos)
- **Switched off until the paid Supabase plan** (the free plan has 1 GB of file storage): one switch, `private.settings.car_notes`, turned on later with one SQL statement. While it is off nobody sees any damage-notes section. It is on in demo mode, with photos kept in memory only, and Reset demo data leaves notes alone
- **A file guard on Storage:** the Storage service checks an upload policy before it writes a file, so a race, a signed upload link or an upsert could get past the limits. A trigger on `storage.objects` re-checks every rule as the file is written (2 MB a file, 4 files a note folder, 20 files a person a day, the 15-minute window, the switch, the login). Proved on the local stack against the real Storage API: 8 of 9 bypass attempts got through without it and none with it. The feature reports off unless the switch is on and the guard is in place
- **Not fixed here:** the live `job-photos` bucket has the same policy-only gap. That is a separate piece of work that needs Karlos's OK
- **Notes follow the plate, not the vehicle,** and stay with the car's history after it leaves the yard
- **Database:** migrations `20261207000000_car_notes.sql` (live version 20261128112926) and `20261207000100_car_note_file_guard.sql` (live version 20261128113048), both applied to live with the switch false; `supabase/tests/car_notes.test.sql` and `car_note_file_guard.test.sql`; `scripts/check-car-note-files.mjs` (local stack only). No Edge Function changes
- **Tests:** 851 unit tests (also with `TZ=UTC`); 124 end-to-end tests passed, 5 skipped, 1 flaky Calendar spec failure that passed when re-run alone; 1200 pgTAP checks across 6 files; 33 checks in the file proof. Code, security and database reviews found no critical issues
- **Live:** production `dpl_G9KK6tFrcLHPvq6asre5iKSDebjp` of `main` at `5a01c98`; no Edge Function, no data written, the switch not turned on. **Open:** a groomer must finish a job with a photo and a manager delete one on live, to confirm job photos still work with the guard on the same table

### Phase 15: feedback (live 28 Nov 2026, PR #30 and PR #31)
- **Send feedback** in the name menu for everyone: one box (up to 1000 characters), an optional **Bug**, **Idea** or **Like**, and a **Keep it anonymous** tick. Named and anonymous sends end with the same thank-you
- **Feedback inbox** (`/feedback/inbox`) for the admin login only (Karlos, 28 Nov 2026: personal logins such as Eyad's stay plain groomers and never read feedback; the database's reader list exists but stays empty). The admin sees everything, **replies to named feedback** and sets it to Received, Working on it or Fixed
- **My feedback** on Profile shows the sender's own named feedback, its status and the replies, with a small dot on the name menu while a reply is unseen. Senders cannot answer a reply
- **Anonymous means no name and no time, only the day.** It hides the sender from other staff and from readers using the app, but not from anyone with database or dashboard access, and the day or the words can still give someone away in a small team; the form says so. Anonymous feedback reaches readers from the next yard day
- **Limits:** 10 named sends a person a day; 50 anonymous sends a day for the whole shop, counted with no person attached
- **Locked down:** nobody signed in can read the feedback tables directly; everything is read through two ordered functions. A manager can't take over a feedback reader's login (that rule is dormant while the reader list is empty)
- **Not in this phase:** no push, no email (replies are in the app only), no deleting, no live updates, and Reset demo data leaves feedback alone
- **Database:** migration `20261206000000_feedback.sql`, applied to live on 28 Nov 2026 (version 20261128081627); `supabase/tests/feedback.test.sql`. No Edge Function changes. Nobody can read feedback on live until the admin login exists there
- **Migration made pure ASCII (PR #31):** the text-cleaning regex uses `\uXXXX` escapes instead of literal invisible characters, trimming exactly the same 63 characters as before. The release tool could not carry the file byte for byte, so the text on live is the PR #30 form with the characters written out; it behaves the same (see `phase-15.md`)
- **Tests:** 781 unit tests; 121 end-to-end tests passed, 5 skipped; 788 pgTAP checks across 4 files. Code, security and database reviews found no critical issues

### Phase 14: booked jobs and the Calendar (live 28 Nov 2026, PR #28)
- **Book a job for a later day:** Send a job has an optional **Day** box, from today at the yard up to 90 days ahead. A booked job goes to Any groomer, or to the groomer it names
- **A new Calendar tab** for everyone: a week at a time on an iPad or computer, a day list on a phone. Each card shows the rego, the job, the time and who it is for, with Edit and Cancel for whoever may do that to a job on the board
- **It joins the board at midnight on its day** (yard time): until then it is off the board, Up next, the counts, the car's "on a job" mark and the Today strip. A tab left open shows it at midnight without a reload
- **No pushes for booked jobs for now:** none at booking, none on the day. A job booked for today is live and still pushes
- **The database refuses to start or claim a job before its day,** not just the app. One rule (`isLive` in `alertRules.ts`) is shared by the app and `send-alerts`
- **Going Off leaves a booked job with its groomer;** Hide, a role change and turning a login off still move every queued job to Any groomer
- **No busy question for a booked job:** booking a later day for a groomer who is on a job, on a break or off just books it. The same job with no day still asks "Add to queue or sort it yourself?"
- **Reports:** a booked job's wait counts from midnight on its day, so a job booked a week ahead doesn't wait a week
- **Database:** migration `20261205000000_booked_jobs.sql`, applied to live on 28 Nov 2026 (version 20261128034722, same SQL as the repo file); `supabase/tests/booked_jobs.test.sql`. `send-alerts` (version 12) and `forgot-pin` (version 7) were redeployed because both import `alertRules.ts`; production deployment `dpl_9EZRo16DoULkJWPsarTRismbGjR9`. No job has a booked day on live yet
- **Tests:** 709 unit tests; 115 end-to-end tests passed, 5 skipped; 396 pgTAP checks. Code, security and database reviews found no critical issues

### Ottobay rebrand (live 28 Nov 2026, PR #22 brand kit, PR #23 app rebrand, PR #25 fix)
- **New name and look:** Groomers Bay is now **Ottobay**, with its own look so it works on any yard instead of Miles Toyota's colours. Teal on dark asphalt; Outfit, Inter and JetBrains Mono
- **New logo:** the Window line wordmark (the o's are wheels, one teal bar joins the t's), a new app icon, and the wheel as the browser tab icon
- **Teal is the brand, red means a problem:** main buttons, the current tab, the picked bay, focus rings and Busy are teal. Errors, overdue times, flags, high priority, needs a groom and Cancel job stay red
- **Dark mode:** the teal button has dark text; pop-ups stay lighter than the page; the phone's top bar is #111D24
- **Everywhere a person sees the name:** tab titles, the sign-in screen, the home screen name and icons, notifications, error messages, the History CSV (`ottobay-history-<date>.csv`) and the email wording (`forgot-pin` v6 and `send-alerts` v11 redeployed 28 Nov)
- **Not renamed:** the web address, the Vercel and Supabase projects, the repo, database names and saved settings keys
- **Fix (PR #25):** the PIN and code boxes on sign-in, Change PIN and the reset page fill their card again on phones (the wider mono font had pushed them past the edge)
- **Tests:** 634 unit tests; 105 end-to-end tests passed, 4 skipped (one phone history test failed once on timing and passed 3 of 3 on re-run); every colour pair checked for contrast in both themes

### Emailed sign-in code (live 28 Nov 2026, PR #21)
- **"Email me a code instead"** on the work-email sign-in form emails a random 8-number code to a known work email. It works once, lasts 10 minutes and dies after 3 wrong tries. It sits beside work email and PIN, and Forgot PIN stays. The admin never gets a code
- **Same limits as Forgot PIN:** asking shares its email budgets (3 requests an hour per work email, 3 sent a day from an address that isn't trusted, 50 a day for the shop across links and codes). Wrong codes count against the same per-address budget as wrong PINs. The reply never says whether an email is known
- **Safe by design:** only a keyed hash of the code is stored. A code sign-in leaves other sessions alone, builds no address trust and is logged in the database as `code_sign_in` (not shown in the app yet). Turning a login off or on, changing its work email, a Staff-page PIN reset and a Forgot PIN reset all cancel an open code
- **Off until email is set up:** until the email service is set up the screen says "Sign-in codes by email aren't set up yet. Sign in with your PIN, or ask Tracy or RJ." and it switches on by itself with Forgot PIN emails
- **Accepted risks:** each work email must be a mailbox only that person reads; anyone who knows a work email can use up its hourly requests or kill a live code with 3 wrong tries (PIN sign-in is unaffected)
- **Database:** migration `20261204000000_email_sign_in_code.sql` (applied to live on 28 Nov 2026); only the `forgot-pin` function changed (version 5 on live); `supabase/tests/sign_in_code.test.sql` and `scripts/check-email-code.mjs` run on the local stack
- **Tests:** 633 unit tests; 106 end-to-end tests passed, 4 skipped; 279 pgTAP checks; proof script 36 of 36. Security, database and code reviews found no critical or high issues

### Phase 13: admin login (live 27 Nov 2026, PR #18)
- **A new `admin` role** for KP, set only from the database. It can do everything every role can (office, groomer, Map, Reports, Staff, the yard editor) and lands on Office. Nobody can change, reset, rename or turn off an admin from the app or the Edge Functions
- **Hidden from Miles's board:** never in the Staff list, the "For" picker, a groomer column, the groomers panel or the by-groomer report. Jobs it does and its history entries read "Karlos (KP)". Staff names can't have brackets of any kind, so nobody else can pass as KP
- **Acts like a groomer too:** it can take an Any groomer job, start and finish it, with its own one-job lock, and add photos to its own job. Its finished jobs count in Today so far
- **Locked down:** no work email and no Forgot PIN. Its PIN changes only through Change PIN on Profile, or by re-running the creation script
- **`scripts/create-admin.mjs`:** Karlos runs it himself and types a fresh 8-number PIN at a hidden prompt. It refuses dates, repeats, runs and PINs already in use, and never prints the PIN
- **Fixes found in review:** claim and start re-check the caller after the row lock; `forgot-pin` leaves the admin check to the database
- **Database:** migrations `20261203000000_admin_role_enum.sql` and `20261203000100_admin_role.sql`, applied to live on 27 Nov 2026 (the admin login itself is made by Karlos running `scripts/create-admin.mjs --new`); `supabase/tests/admin_role.test.sql` (121 pgTAP checks) and `scripts/check-claim-race.mjs` run on the local stack
- **Tests:** 614 unit tests; 106 end-to-end tests passed, 4 skipped

### Phase 12: ready for the iPad trial (live 26 Nov 2026, PR #17)
- **Two yards only:** the Main yard is gone; Moorhouse and St David St remain. The job type "Move to main yard" is gone too, and the database refuses it ("There is no main yard now. Pick another job type."). Old jobs of that type become "Move to storage yard". Migration `20261202000000_two_yards.sql`, applied to live on 26 Nov 2026
- **Groomers lay out the yards** (for the trial; to review later). Sales still can't
- **The map fills the Map tab** on every device, with the whole yard in view. Pinch, drag, the mouse wheel and + / − / Fit buttons zoom and move it; the page never scrolls sideways. A drag never opens a bay. Car details open as a panel over the map (Close or Escape), and a linked or searched car is zoomed into view above it. The map is the default view everywhere; the list is one tap away
- **Groomers land on the Map** after signing in. My jobs is still a tab
- **iPad and Home Screen:** 44px tap targets on any touch screen, the header clears the notch, an Android-shaped app icon, any orientation
- **Sample data:** the pitch site's sample cars from the Main yard now sit in Moorhouse and St David St (browsers holding the old sample data load the new set)
- **Tests:** 571 unit tests; end-to-end checks for no sideways scroll at phone and iPad sizes, zoom, real touch pinch and drag, and the yard editor on an iPad

### Phase 11: security audit and fixes (in development, not yet released)
- **The audit (22 Nov 2026):** five reviewers who wrote none of the code read the database, the Edge Functions and sign-in, the browser security, the code and tests, and accessibility and speed, and the lead checked live read-only (Supabase advisors, grants and policies, a signed-out probe of every table and function, production headers, `npm audit`). **No critical findings, 8 high, 19 medium.** Nobody signed out can read or change anything. Written up in `docs/handoffs/phase-11.md`
- **Map on a phone:** the Map tab opens as a list of bays grouped by section, with a List / Map toggle the device remembers. No more swiping sideways. Laptops and tablets keep the drawn map.
- **Sign-in:** PIN-only sign-in has two separate budgets of 30 wrong tries an hour or 150 a day (was 100 an hour shop-wide): one for addresses that at least two different active logins signed in from within 30 days (the yard) and one for all others, each closing only its own group. Right after a release nothing is trusted yet, so two different people should sign in at the yard straight away. Sign-ins no longer queue behind each other at one address. An address that has signed someone in lately gets 20 wrong tries in 15 minutes instead of 5. Forgot PIN sends at most 3 emails a day to one work email, and a live reset link can't be cancelled by a request from another address. A person who set their own Auth password to a number can no longer sign in with it
- **Auth hook:** a Custom Access Token hook, `public.refuse_password_sign_in`, refuses a session from Supabase Auth's own password sign-in, so a guessed old-form PIN can't be used there. Auth still answers a wrong guess differently from a right one, so the hook does not stop guessing for a login still on its old raw PIN; that closes per login when the person signs in once or is reset, so the old-form logins are reset before the release. Proved on the local stack; Karlos switches it on in the dashboard once the function exists. `supabase/config.toml` is for the local stack only and is never pushed to live
- **Sessions end at once:** a PIN reset or change, Forgot PIN or a sign-out now stops that session for the database straight away, not up to an hour later
- **Staff:** nobody resets their own PIN on the Staff page (Change PIN needs the old PIN). A branch manager can't set their own work email (RJ does; the Staff page, Profile and demo mode say so), and a general manager who changes their own can't use Forgot PIN with it for 24 hours. A changed email voids its open reset links. `scripts/recover-gm.mjs` replaces the hand-made PIN_PEPPER recovery steps (proved on the local stack, 15 of 15 checks) Reset PIN on the Staff page asks first, and the other Reset buttons wait while a new PIN is on screen
- **Database:** job photos upload only into the groomer's own finished job (at most 3, set names). The API roles lose write, truncate and similar rights on every table (every write already went through a checked function), and new tables and functions start locked down. Migration `20261201000000_audit_hardening.sql`, not yet applied to live
- **Demo switch:** `private.settings.demo_mode` (on for now). While it is on, RJ's "Reset demo data" works; once Karlos turns it off, `reset_demo` refuses and the button is hidden, so the real board can't be wiped
- **Safer scripts:** `scripts/check-live.mjs` needs `CHECK_LIVE_RESETS_BOARD=yes`, signs its sessions out and no longer adds PIN-only tries to the budget. `scripts/create-logins.mjs` needs `--project <ref>`, skips turned-off logins and makes 8-number PINs
- **Robot check:** a `TURNSTILE_HOSTNAMES` secret (required on live) limits it to our own page. If the check can't load (workshop wifi), sign-in now says so and offers Try again
- **Saves and photos:** a save that worked is no longer reported as failed when the reload fails, so a job isn't sent twice. A finished job whose photos failed keeps a Retry photos step. A second tap while saving says "Still saving the last change", and Add, Send and the like show "Saving…". A finish note is capped at 500 characters on screen as well. Photo links refresh when an Office screen comes back to the front. "Show older jobs" no longer repeats a row. Signing out always stops phone alerts on that device, and a failed phone alert set-up says so
- **Confirms and the error screen:** Cancel job, Put back in queue and Give to another groomer ask first. The car form resets when someone else moves the car. A bad address goes to the start, and a crash shows a plain screen instead of the router's developer page. Only messages the database raised on purpose are shown to people; anything else says "Something went wrong. Try again."
- **Accessibility:** placeholder text passes contrast; tapping a bay on a phone scrolls to and focuses its panel; a skip link, a title for every page, 44px alert close button, the alert pauses while hovered or focused; result messages are announced and a failed form returns focus to the message. Rego search results should now be tappable on an iPhone (the list closes on an outside tap, not on blur; to try on a real phone)
- **Headers:** `Cross-Origin-Opener-Policy`, `worker-src` and `manifest-src`, and a longer Permissions-Policy
- **Tests and CI:** the Supabase data path, the Staff page, the Office board, History, the error screen and the robot check gained tests (544 unit tests in 53 files; 280 of 280 checks on the local Supabase stack). CI now runs lint. A flaky Change PIN test got a longer timeout. The docs (`CLAUDE.md`, README, plan section 2) were brought up to date
- **Not done yet in this phase:** self-hosted fonts (Google Fonts still loads), splitting the 731 kB app file, thumbnails that are still full-size photos, and the remaining low items. Still ahead, each with Karlos's OK: apply the migration and redeploy the three PIN functions, raising the PIN minimum to 8 once everyone is reset, the migration-history repair and the GitHub integration

### Phase 10: Profile, PIN-only sign-in and emails (live 22 Nov 2026)
- **Profile page** (`/profile`): name, role and work email, Change PIN, phone alerts, the "Email me when a car I asked for is ready" switch, **Appearance** (Light, Dark or Match my device) and Sign out. `/pin` now goes to it
- **Appearance** is saved on the device and applied before the page paints (`public/theme-init.js`, a `data-theme` attribute), so there's no flash. Dark mode no longer depends on the device setting alone
- **Name menu** in the header: a groomer's shift status, Profile and Sign out (Switch person in demo mode). Change PIN and the alerts row moved into Profile
- **Work emails:** kept in their own `staff_emails` table, readable only by the person and by managers. Tracy and RJ add and change them on the Staff page. They're used only for Forgot PIN and the ready email
- **PIN-only sign-in:** no list of names. The staff PIN alone, or a work email and PIN, signs the person in through the new `pin-sign-in` function, which does the robot check itself and limits tries. New and reset PINs are 8 numbers and unique to one person; 6-number PINs from before still sign in until they're reset. The public `sign_in_list` function is dropped. Demo mode keeps pick-a-person
- **Change PIN** now goes through `manage-staff`, with the same robot check and limits. It signs the person out everywhere else, and the device they changed it on gets a fresh session, so it stays signed in
- **Forgot PIN:** "Forgot your PIN?" on the sign-in screen, the `forgot-pin` function and the `/reset-pin` page. A single-use link lasts 30 minutes, is stored only as a hash, and the reply never shows whether an email is known. Built but off until the email service is set up; until then the screen says to ask Tracy or RJ
- **"Car is ready" emails** from `send-alerts` through Resend, to the person who asked for the Groom job, when their switch is on. Also off until the email service is set up
- **No PIN is an Auth password:** each login's Supabase Auth password is an HMAC of the PIN made with a new Edge Function secret, `PIN_PEPPER`, so a PIN typed straight into Supabase Auth's own sign-in no longer works. Without the secret, every PIN action refuses. Logins from before keep their raw-PIN password until their first sign-in, which switches them over (`LEGACY_RAW_PINS`); `check-live.mjs` counts the ones left
- Three migrations (`20261128000000_work_emails.sql`, `20261129000000_pin_sign_in.sql`, `20261130000000_forgot_pin.sql`), not yet applied to the live project

### Phase 9: a clearer layout
- **Map tab** (`/yards`) holds the yard maps and the Ready cars. Every rego and bay link opens it with that car picked
- **Tabs by role, with icons**, and on phones a bar along the bottom with **Send a job** floating above it. Groomers get **My jobs** (the old Groomer tab) and managers and sales no longer see one
- **Office board by groomer:** a column for each groomer and one for Any groomer, folding up on a phone. A card in a groomer's column no longer repeats "For" that groomer
- **Today so far** at the top of the Office page: done, on the go and waiting squares, average wait, average job and on-time count, with a **job chart** that drops down (wait pale, job dark, a Now line, drawn in ink so colour is never the only cue)
- **Send a job panel** that slides in from the side, or up from the bottom on a phone
- **Folded sections** for Done today, Flagged, Groomers and Recent activity, remembered for each person on each device
- **Recent activity** on the Office page and My jobs, with a link to History. Entries from earlier days show the day ("Mon 16") instead of a bare time
- **Header** with a name menu (status, Change PIN, Switch person)
- **The For list** in Send a job: Any groomer and each active groomer as a row with a status dot and words (Free, Busy, On a break, Off, and how many are waiting for them), in place of the drop-down. Editing a queued job uses the same list
- **History by day:** jobs sit under "Today", "Yesterday" and then "Wed 18 Nov" headings at the yard's time. Filters, paging, the CSV and the address are unchanged

### Fixed (Phase 9)
- The job chart's "Now" label was cut off at the right edge
- Today so far shows its three stats in one row on a phone
- Rego plates, bay links, the priority buttons and the name menu items are at least 44px tall on a phone
- One focus outline instead of two competing rules, with a colour that passes contrast on light and dark
- Recent activity lines in a fold no longer have double padding
- The job chart fits a phone's width, with "Now" on screen and no sideways scroll
- After Cancel job, Put back in queue, Give to another groomer, Start, I'm on it or Finish, keyboard focus goes to the job's card, or to the page heading when the card has gone or is folded away
- A flaky end-to-end test: it opened the phone search row in the moment before the app moved on to the dashboard, which closed the row

### Added
- **More than one groomer:** a job is for a named groomer or for **Any groomer**. The For picker defaults to Any groomer when two or more groomers aren't Off, and to that groomer when only one is. Each groomer has their own queue and their own one-job lock. The person who asked, or a manager, can change who a queued job is for
- **"I'm on it":** a groomer takes an Any-groomer job and starts it in one tap. Two groomers tapping at once can't both get it; the second is told "Tama's already on it." A groomer's Up next shows Any-groomer jobs first, then their own queue
- **Groomers panel** on the office board for the branch manager and general manager: each active groomer with their status and current job, **Add a groomer** and **Hide**. Hiding keeps their history. A groomer can't be hidden or change role while they have a job in progress
- **Queued jobs move to Any groomer** when their groomer goes Off or is hidden, each logged, with an alert to the person who asked. On a break moves nothing
- **Put a job back:** the branch manager and general manager can put a job left In progress back in the queue, or give it to another groomer or Any groomer. It's logged, the start time clears, and the person who asked is told
- **Car notes:** adding, moving or removing a car takes an optional note (up to 200 characters), shown on the car's History
- **By groomer** in the reports (jobs done and average job time), and a **Groomer** filter in History
- **Alerts for several groomers:** a new job alerts the groomer it's for, or every groomer on shift when it's for Any groomer; "moved to the top" follows each groomer's own queue; claimed, moved and put-back jobs alert the person who asked, in the app and by push
- **Sample data:** a second sample groomer, Charlie, with a few finished jobs, a queued job and an Any-groomer job
- **Alerts when the app is closed:** the same job alerts now arrive as push notifications when the app is closed or the phone is locked (on iPhone, from the Home Screen app). "Turn on alerts" sets this up for the device, and "Turn off alerts on this device" stops it. When the app is open and on screen, only the banner shows, never a double
- **Staff page** (`/staff`) for the branch manager and general manager: add someone (first name and role), rename them, change their role, turn a login off or back on (their history stays), and reset a PIN. A new or reset PIN shows once, hidden until tapped, and is never stored or logged. Only the general manager manages managers: the branch manager changes, resets and turns off sales and groomers only, and can't make anyone a manager. There's always at least one active general manager, nobody can turn off their own login, and a groomer can't be changed mid-job
- **Change PIN** for everyone, under their name: the old PIN, then the new one twice
- **Robot check on sign-in** (Cloudflare Turnstile) and a one-minute wait after 5 wrong PINs: "Too many tries. Wait a minute and try again."
- **Yard layout editor** for the branch manager and general manager (`/yards/edit`, linked from the map): rename a yard, add, change or remove sections of bays (rows, bays a row, which way cars face, where it sits), and add or remove single bays, with a live preview. A yard saves as one batch, a bay with a car in it can't be removed, and other devices update straight away
- **Photos on jobs:** the groomer adds up to 3 photos from the camera or gallery when finishing or flagging a job. They're shrunk and stripped of location data in the browser, stored privately, shown as thumbnails on finished and flagged cards and in the reports' flags, and open full size. Demo mode keeps them for the session only
- **History** (`/history`): finished, cancelled and "sorted it myself" jobs, 50 at a time, filtered by dates, job type, who asked, rego and flagged only, with the filters in the address. Car history from search and the map, and a CSV download for managers
- **Cleaned** button for the groomer: an On hold or Needs groom car goes straight to Ready without a job
- **Ready cars** list on the office board, linking to each car's bay
- **Job alerts** while the app is open or in a background tab: a banner, a short sound for the groomer, and a system notification when allowed. The groomer hears about new jobs and jobs bumped to the top of his queue; the person who asked hears when their job starts, finishes or is flagged; managers hear about every flag. Nobody hears about their own actions, and a backlog after a phone wakes up becomes one summary
- **"Turn on alerts"** button in the header (never asks on page load), and a tip on iPhone to add the app to the Home Screen first
- **Web app manifest and Home Screen icons**, plus a small service worker for notifications and push alerts. No caching
- **Car status on the yard maps:** Needs groom, Being groomed, Ready, Sold (awaiting pickup) and On hold, each with an icon and a word. The groomer sets any status, the office can mark a car sold, and finishing a Groom job sets the car to Ready. A map key and per-yard counts sit under the map. Changes are logged and show live on every device
- **Find a rego** in the header: part of a rego finds matching cars across all three yards, with their bay, status and any open job, and opens the map at that bay. Works offline. With no match, the office can send a job for that rego anyway
- **Reports** for the branch manager and general manager (`/reports`): jobs done, average wait, average job time, jobs finished late, flags and "sorted it myself", for today, this week or the last 7 days, with bar charts by job type, by who asked and by hour, and a list of recent flags linking to the car on the map
- **Change a queued job:** the person who asked, the branch manager or the general manager can change its details, rego, priority or time; managers get a one-tap priority on the task board. Changes are logged, the queue re-sorts straight away on every device, and the card shows "Edited"
- **Shift status:** the groomer sets On shift, On break or Off; the office sees "Eyad is on a break" or "Eyad is off", and sending a job asks first. Jobs can still be queued
- **Sample data:** a reset sets up 11 cars across the three yards and about a week of finished jobs, so the reports have something to show, the same in live and demo mode
- Offline steps in the README: a demo-data build that runs on a laptop with no internet

### Changed
- The office board shows one row per groomer on shift ("Eyad: on GBA202", "Charlie: free") and how many jobs are waiting for Any groomer
- Every existing job stays with the one groomer it was for, so Eyad's queue and history don't change
- The rule "there can only be one active groomer" is gone
- The sign-in screen lists the active staff from the database, so new staff show up without a code change
- Live updates now come only from the job log: a signed-out listener never sees a rego or job details, even when a car is removed
- Adding a photo to a job is logged, so other devices show it straight away
- Finished jobs from earlier days show their date as well as the time
- Done today and the reports' Today, This week and by-hour chart use New Zealand time, whatever a device's clock is set to
- Reports read every log entry from the last 7 days, not just the latest 500
- After saving or leaving a job's edit form, the keyboard focus goes back to that job's Edit button
- On a phone, yard map bays are at least 40px and a big yard scrolls inside its own box

### Fixed
- A one-tap priority from an out-of-date board no longer undoes someone else's change: the app says "Someone just changed this job. Check it and try again."

### Security
- Adding a car is now a plain insert, so two adds of the same rego at once fail cleanly instead of overwriting
- Security headers on the hosted app: content security policy, no framing, `nosniff` and a strict referrer policy

### Added (earlier in 0.2.0)
- v0.2.0 app foundation: Vite, React, TypeScript, Tailwind CSS 4, React Router 8, date-fns and lucide-react
- Office and Groomer dashboard pages (placeholders until build steps 4 and 5)
- Countdown helper for task cards ("due in 25 min", "8 min overdue"), with unit tests
- GitHub Actions check that runs typecheck, tests and build

### Changed
- The v0.1.0 single-file demo moved to `legacy/index.html`

## [0.1.0] - 2026-11-20
First demo, shown to Miles Toyota management.

### Added
- **Jobs page**
  - FREE / BUSY status banner showing the groomer's current job
  - Job request form with job types: Groom car, Move car to main yard, Move car to storage yard, Drop car off for work, Airport pickup, Other
  - One-job-at-a-time lock: a request sent while the groomer is busy offers **Add to queue** or **I'll sort it myself**
  - First-in, first-out job queue
  - Groomer-only **Mark finished** button, which automatically pulls the next queued job
  - "Finished today" list showing the last five completed jobs
- **Storage Yard page**
  - Top-down yard map with the gate at the bottom
  - Demo layout: 6 slots along the left fence, 3 middle rows of 4 facing the gate, 3 right rows of 6 facing right
  - Tap a car to see its rego, make/model, colour and location
  - Groomer-only add, edit and remove for cars, with colour-coded car tiles
  - Four sample cars for the demo
- **Demo mode:** a "Viewing as" switch for showing both the groomer and salesperson views on one device
- Data is saved in browser local storage, on one device only
- Project documentation: README, CHANGELOG, and planning notes in `docs/project-notes.md`

[Unreleased]: https://github.com/kavapyramids/groomers-bay/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/kavapyramids/groomers-bay/releases/tag/v0.1.0
