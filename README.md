<p align="center">
  <img src="public/brand/ottobay-logo.svg" alt="Ottobay" width="320">
</p>

<p align="center"><b>The task board and yard map for dealership groomers.</b><br>
One place for the office to send jobs to a groomer (or to any groomer), for each groomer to work through their own queue in the right order, and for everyone to see where each car is parked.</p>

<p align="center">Built by KP Enterprise · First site: Miles Toyota, Christchurch Central · Version 0.2.0 (in development)</p>

---

## The problem

At a car dealership, the groomer cleans and prepares cars for customers. They also move cars between the display yard and storage yards, drop cars off for work, and do airport pickups.

At Miles Toyota Christchurch Central the groomer is Eyad, with more groomers able to join, and seven people in the office who can give them jobs: five salespeople, a branch manager and a general manager. Today those jobs arrive by phone, often several at once, with no shared view of what each groomer is already doing, what's urgent, or where a car is parked across two yards.

## What Ottobay does

**Finding your way round.** The tabs depend on who you are: the office sees **Office**, **Map** and **Calendar** (managers also get **Reports** and **Staff**), and a groomer sees **My jobs**, **Map**, **Calendar** and **Office**. Each tab has an icon and a word. On a phone the tabs sit in a bar along the bottom, with **Send a job** floating just above it. Open **History** from the Recent activity panel. Your name at the top right opens a small menu: a groomer's shift status, **Profile**, **Send feedback** and **Sign out**.

**For the office (sales and managers)**
- **Today so far** sits at the top of the Office page: jobs done, on the go and waiting as a row of squares, with the average wait, the average job time and how many finished on time. Tap it to drop down the **job chart**: one line per job, pale for the wait and dark for the job, with a Now line.
- **The board by groomer:** one column for each groomer, and one for Any groomer, each showing the groomer's status and the job they're on, then their queue. On a phone each column folds up, and the ones that need attention are open.
- **Send a job** opens a panel from the side (up from the bottom on a phone), so the page stays calm until you need it. Its **For** list shows Any groomer and each groomer with their status (Free, Busy, On a break, Off) and how many jobs are waiting for them.
- **Folded sections:** Done today, Flagged and Groomers open and close, and each device remembers what you chose. Flagged opens by itself when something is flagged today.
- **Recent activity:** the latest jobs and car changes in plain words, newest first. Entries from earlier days show the day ("Mon 16"), and today's show the time.
- Send a task to a named groomer or to **Any groomer**: groom a car, move it to a storage yard, drop it off for work, an airport pickup, or customer pickup prep.
- Add an optional **priority** (Low, Medium, High) and an optional **Start by** or **Done by** time.
- See at a glance who is **free, on a job or on a break**, what they're on, and how many jobs are waiting for Any groomer.
- **The one-job lock:** if the groomer you pick is busy, on a break or off, choose to **add it to their queue** or **sort it yourself** (a job booked for a later day never asks). Any groomer never asks: the job waits on the shared list for the first groomer free. Many of these jobs belong to sales anyway.
- **Change a queued job:** the person who asked, the branch manager or the general manager can change its details, rego, priority, time or who it's for. Managers can bump a job's priority with one tap. The queue re-sorts straight away, and the card shows "Edited".
- **Groomers panel (managers only, in a fold under the board):** each active groomer with their status and current job, **Add a groomer** and **Hide**. A hidden groomer's queued jobs move to Any groomer.
- **Put a job back (managers only):** a job left In progress stays with its groomer until someone puts it back in the queue, or gives it to another groomer or Any groomer.
- **Booked jobs** (Phase 14, live): Send a job has an optional **Day** box, up to 90 days ahead. A booked job waits in the **Calendar** tab (a week at a time, or a day list on a phone) and joins the board at midnight on its day. It sends no push.
- **Feedback** (Phase 15, live; the admin login has to exist before anyone can read it): **Send feedback** in the name menu sends a bug, an idea or something you like, with your name or anonymously (anonymous hides you from other staff, not from the people who run the database, and the day or your words can still give you away). Only the admin login (KP) sees all of it; they can reply to named feedback, and you see the reply under **My feedback** on Profile.
- **Car damage notes** (Phase 16, merged and live, PR #33; always on, with no switch): anyone signed in adds a short damage note to a car ("dent on rear door") from the car's panel on the Map or its history, and anyone signed in adds photos to any note at any time, up to 3 a note in total; the note says who added them (the photos part is Phase 25, not live yet). Managers, general managers and the admin delete a note. It is on in demo mode too, with photos kept in memory only; it stops working by itself (and says so) only if the database's file guard or the photo store is ever wrong. Photos are protected by a database guard on the file store (limits of 2 MB a file, 3 photos a note, 2 unlisted files a person a note a day and 20 files a person a day); notes follow the car's plate and stay with its history.
- **Ready cars** are on the Map tab: the cars the groomers have cleaned and marked Ready, each linking to its bay.
- **Reports (managers only):** jobs done, average wait and job time, jobs finished late, flags and "sorted it myself", for today, this week or the last 7 days, with breakdowns by job type, by who asked, by the hour the jobs came in and by groomer (jobs done and average job time).

**For KP (the admin login)**
- One extra login, **Admin (KP)**, made from the database and never from the app. It can do everything the other roles can, including taking and finishing jobs like a groomer, and lands on Office. Other staff never see it in a list or a report, and nobody can change it from the Staff page. Staff never see what it did by name: its jobs, notes and alerts say "Office", and its own history entries are shown only to the admin login. It has no work email and no Forgot PIN. Karlos makes it with `scripts/create-admin.mjs --new` in his own terminal (run again without `--new` to set a new PIN).

**For each groomer**
- A phone-first **My jobs** page: **Now** (your current task), **Up next** (Any-groomer jobs first, then your own queue), **Done today** and your recent activity.
- Tap **I'm on it** on an Any-groomer job to take it and start it in one go. If two groomers tap at once, one gets it and the other is told who has it. You can only have one job in progress.
- Tap **Start**, then **Finish**, with an optional note or a **Flag a problem** (for example, the car isn't where the map says), and up to **3 photos** from the camera or the gallery.
- Tap **Cleaned** on a car that's on hold or needs a groom to make it Ready without a job.
- Set your status to **On shift**, **On break** or **Off**, so the office knows. Jobs can still be queued, but going **Off** moves your queued jobs to Any groomer (the person who asked is told).
- Every task shows the rego, the car, and exactly which yard and bay it's in.

**The queue sorts itself**, the same way for everyone:
1. Priority (High, then Medium, then Low).
2. Who asked, at the same priority: general manager, then branch manager, then sales.
3. Tasks with a time, earliest first.
4. Then oldest first.

The current task is never interrupted.

**Time warnings, without reordering.** Each card warms up as its time gets close: white, then yellow (under 60 min), orange (under 30 min), then red when overdue. A countdown always spells it out: "Due in 25 min", "8 min overdue".

**Yard maps.** The **Map** tab holds maps of the Moorhouse and St David Street yards. Each bay shows the car parked in it, in its paint colour. Any rego on a task links to its bay. Everyone signed in can add, move or remove cars (sales and managers as well as groomers), with an optional note (for example "Back from the panel shop"), which shows on the car's History.

**Car status.** Every car on the maps shows what it needs, with an icon and a word: **Needs groom**, **Being groomed** (while its Groom job is under way), **Ready**, **Sold, awaiting pickup** or **On hold**. Anyone signed in sets any status. Finishing a Groom job sets the car to Ready, unless it was flagged or the car is sold. Under the map, each yard's counts: "Moorhouse: 1 ready, 2 need a groom".

**Yard layouts (every role, sales included).** The **Yards** settings page (`/yards/edit`, linked from the map) changes a yard without a developer: rename it, add, rename or remove **sections** (a group of bays such as "Left fence", with rows, bays a row, which way the cars face and where it sits on the map), and add or remove single bays, and give a bay an optional name (up to 10 characters: letters, including macron vowels, numbers, spaces and hyphens; at least one letter; no repeats in a yard; not shaped like a bay code such as "A-1"). Sections are dragged to move them and resized by their handles (on a phone, touch and hold first); the arrow keys do the same, and dragging empty space pans the map, with room to spare past the yard's edge. A live preview matches the real map, and the whole yard saves at once. A bay with a car in it can't be removed ("Move GBA202 out of bay M1-2 first"). On a phone, bays stay big enough to tap and a big yard scrolls inside its own box.

**Photos on jobs.** When a groomer finishes or flags a job, they can add up to 3 photos. They're shrunk in the browser before upload (location data is left behind), kept private, and only signed-in staff can see them. They show on the job's card in Done today and Flagged, and on the reports' flags; tap one to see it full size. In demo mode, photos last until the page is closed.

**History.** Every finished, cancelled and "sorted it myself" job, newest first and grouped by day (Today, Yesterday, then the date), with filters for dates, job type, who asked, groomer, rego and flagged only. The filters live in the address, so a filtered view can be shared. **History** on a search result or a car on the map shows that car's jobs, when it was last groomed, how often this month, and its status changes. Managers can download the filtered list as a CSV file. A folded **Layout changes** section (every role) lists who changed a yard's layout and what they changed, newest first; the latest 200 changes a yard are kept.

**Find a rego.** The search box in the header finds a car from part of its rego, in any yard, with its bay, status and any open job. Tap it to open that yard's map with the car picked. It searches what's already loaded, so it works offline too. No match? The office can send a job for that rego anyway.

**Job alerts.** In the app, and as push notifications when the app is closed or the phone is locked:
- a groomer gets a banner, a short sound and (if allowed) a system notification when a job comes in for them, when a job for Any groomer comes in while they're on shift, or when a manager bumps a job to the top of their queue;
- the person who asked hears when their job is started, claimed, finished, flagged, put back in the queue or moved to Any groomer;
- the branch manager and general manager hear about every flag.

The **Profile** page also has an email switch: **Email me when a car I asked for is ready**. When a groomer finishes a Groom job and the car becomes Ready, the person who asked for that job gets one email with the car, its yard and bay, and a link to the map, if they have a work email and the switch on. A car made Ready with the Cleaned button has no job behind it, so it sends no email. These emails are built but off until the email service is set up (see Using it for real).

Tap **Turn on alerts** on your Profile page to allow notifications on that device, and **Turn off alerts on this device** to stop them. On iPhone, add Ottobay to the Home Screen first (Share, then Add to Home Screen) and turn alerts on from there. When the app is open and on screen you get the banner only, never a double.

**Staff and PINs (branch manager and general manager).** The **Staff** page (`/staff`) adds someone (first name and role), renames them, changes their role, turns a login off or back on, and gives a **setup code**, without a developer. The button says **Setup code** for someone who is Not set up yet and **Reset PIN** after that; both make a single-use code that shows once on screen (with a Copy button) to hand over in person, and a manager never sees anyone's PIN. The person types the code at **First time here?** on the sign-in screen and chooses their own 8-number PIN. A code works once and lasts 30 minutes; it's shown once and never shown again, and the database keeps only a keyed hash of it (never the code, never in a log). A turned-off login can't sign in, and its history stays. There's always at least one active general manager, nobody can turn off their own login, and a groomer can't be hidden or change role while they have a job in progress. They also add each person's **work email** there (see Profile below). A PIN is exactly 8 numbers, nobody else has the same one, and easy ones (dates, repeats, runs like 12345678, keypad lines and other common patterns, about 1% of all PINs) are refused for everyone. **Suggest a PIN** fills in a random one to learn.

**Profile.** Your name, then **Profile** (`/profile`). It shows your name, role and work email (or "No work email yet. Ask Tracy or RJ."; a branch manager is told "Ask RJ."), and holds everything personal in one place:
- **Change PIN:** the old PIN, then the new one twice (8 numbers). The old link `/pin` goes here.
- **Phone alerts** on or off for this device, and the **car is ready** email switch.
- **Appearance:** Light, Dark or **Match my device**. It's saved on that device and applied before the page paints, so there's no flash.
- **Sign out.**

**Sign-in.** There is no list of names. The screen asks for your staff PIN, and the right PIN takes you to your own dashboard. A PIN is exactly 8 numbers and unique to one person; a new person gets in with a setup code (see Staff and PINs). You can also sign in with your **work email and PIN**. The `pin-sign-in` function does the checking on the server, behind a robot check (Cloudflare Turnstile), and limits wrong tries: after 5 wrong PINs from one place, sign-in from there waits 15 minutes (20 for a place that has signed someone in lately, such as the yard's shared internet), and one work email gets at most 30 wrong tries an hour from anywhere. PIN-only sign-in has two separate budgets of 30 wrong tries an hour or 150 a day, one for places that have signed someone in within 30 days (such as the yard) and one for everywhere else; each closes only its own group until the tries fall back, and work email and PIN stays open. Supabase's own password sign-in is refused. People at one place no longer queue behind each other. An ended session (a PIN change or reset, a sign-out) stops working at once. The demo keeps its pick-a-person screen, since it has no PINs.

**Forgot your PIN?** On the sign-in screen, enter your work email. If it's known, you get a single-use link that lasts 30 minutes, where you pick a new PIN; the answer is always the same, so it never shows whether an email is known. It's built but off until the email service is set up. Until then the screen says to ask Tracy or RJ, who can give a new setup code on the Staff page. Nobody can reset their own PIN there: use Change PIN on your Profile. A branch manager can't set their own work email (RJ does); a general manager can, and Forgot PIN then ignores that email for 24 hours.

## Status and roadmap

The app is built in phases, each one a set of features. Each phase is one pull request into `main`.

| Phase | What it delivers | Status |
|---|---|---|
| v0.1.0 | Single-file demo shown to Miles Toyota management | Done (kept in `legacy/`) |
| Phase 1 | Task rules (queue order, one-job lock, time warnings, permissions) with tests, and a demo data layer | Done |
| Phase 2 | Office and groomer dashboards, yard maps, brand | Done |
| Phase 3 | Supabase database, PIN sign-in for each person, live updates between devices, Vercel deploy | Done |
| Phase 4 | Manager reports, editing and reprioritising queued jobs, the groomer's shift status, security fixes | Done |
| Phase 5 | Job alerts while the app is open, car status on the yard maps, rego search | Done |
| Phase 6 | Yard layout editor, photos on jobs, job history, review fixes | Done |
| Phase 7 | Alerts when the app is closed (Web Push), staff and PIN management, security for real data | Done |
| Phase 8 | More groomers: jobs for a named groomer or Any groomer, "I'm on it", a Groomers panel, car notes | Done |
| Phase 9 | A clearer layout: the Map tab, tabs by role, the Office board by groomer, Today so far with a job chart, Send a job panel, folded sections, recent activity, My jobs and a phone tab bar | Done |
| Phase 10 | Profile page with Appearance (light, dark or match the device), work emails, PIN-only sign-in with 8-number PINs, Forgot PIN and "car is ready" emails (emails off until the email service is set up) | Done |
| Phase 11 | Security audit and fixes: tighter sign-in limits, a demo switch for "Reset demo data" (removed in Phase 24), safer scripts, saves and photos that don't get lost, confirmations, an error screen, accessibility fixes | Done |
| Phase 12 | Ready for the iPad trial: a map that fits the screen and zooms, two yards, an empty live board | Done |
| Phase 13 | A hidden admin login for KP that can do everything and edit everything | Done |
| Phase 14 | Booked jobs: a Calendar tab, and a job joins the board on its day | Done |
| Phase 15 | Feedback from the name menu, named or anonymous, with replies | Done |
| Phase 16 | Damage notes with photos on cars, built in full but switched off until the paid Supabase plan | Done (switched off) |
| Phase 17 | Clean-up and hardening: tests and CI first, then app and database fixes | Done |
| Phase 24 | First-time sign-in with a setup code: managers give a single-use code, the person chooses their own PIN, and nobody but them ever sees it; the demo switch and the car notes switch are gone | In review |
| Later | More branches, iPhone and Android apps | Later |

The live app is at **https://groomers-bay.vercel.app** (also served at https://ottobay.vercel.app; sign in on the first address until the second is added to the robot check): each person enters their own PIN (or their work email and PIN), and changes show on every device straight away. It runs on **live data by default**, with a **demo mode** (data stored in your browser) as the fallback. Staff PINs are handed out separately, never in this repo.

## Try it locally

You need Node.js 22 or later (the version CI uses).

```bash
npm install
npm run dev
```

Open http://localhost:5173. With the Supabase settings in `.env.local` (see `.env.example`) it uses the live database and PIN sign-in. Without them, or with `VITE_DATA_SOURCE=demo`, it runs on demo data in your browser: pick a person, and use **Switch person** in the header to flip between the office and a groomer on one device.

**Offline (no internet), for example on a laptop at a meeting.** Build a demo-data copy while you still have internet, then run it with none:

```bash
VITE_DATA_SOURCE=demo npm run build
```

```bash
npm run preview
```

Open the address it prints (http://localhost:4173). Everything works from the laptop, with the sample week of jobs; RJ's **Reset demo data** puts it back. On Windows PowerShell, set the variable first with `$env:VITE_DATA_SOURCE = "demo"`, then run `npm run build`. The fonts are served from `public/fonts`, so it looks the same offline.

| Command | What it does |
|---|---|
| `npm run dev` | Start the local dev server |
| `npm run test` | Unit and component tests (Vitest) |
| `npm run test:e2e` | End-to-end tests on desktop and phone sizes (Playwright) |
| `npm run typecheck` | TypeScript check |
| `npm run lint` | Lint (oxlint) |
| `npm run build` | Production build into `dist/` |
| `supabase test db` | Database tests (pgTAP) on the local Supabase stack; not run in CI |

GitHub Actions runs the typecheck, lint, tests, build and end-to-end tests on every pull request.

## How it's built

| Part | Tools |
|---|---|
| App | React 19, TypeScript, Vite, React Router |
| Styling | Tailwind CSS 4, with the Ottobay brand tokens |
| Dates and icons | date-fns, lucide-react |
| Data | A `DataStore` interface with two versions: Supabase (Postgres, Auth, Realtime; Sydney region) and a browser demo version |
| Hosting | Vercel |
| Tests | Vitest, Testing Library, Playwright |

```
src/
  domain/      queue order, one-job lock per groomer, claiming, time warnings, permissions, reports (each with tests)
  data/        the DataStore interface, Supabase and demo stores, sample data
  components/  task cards, board columns, Today so far, folds, activity feed, Send a job panel, task form, yard map
  pages/       home (sign in), office dashboard, My jobs, Map, history, reports, staff, profile, reset PIN
supabase/
  migrations/  tables, role rules and sample data
  functions/   Edge Functions: manage-staff, pin-sign-in, forgot-pin, send-alerts
docs/
  plan.md      the build plan
  handoffs/    one brief per build phase
  brand/       brand guide (colours, type, logo, voice) and tokens
legacy/        the v0.1.0 single-file demo
```

## Brand

Ottobay (formerly Groomers Bay) has its own look so it works on any yard: teal on dark asphalt, with Outfit, Inter and JetBrains Mono. In the logo the two o's are the wheels and the t's are the body. Teal is the brand; red only ever means a problem. No car maker's or dealership's logo is used inside the app's branding. See `docs/brand/brand-guide.md`.

## Using it for real

- **Install it on the phone.** Open https://groomers-bay.vercel.app in Safari (iPhone) or Chrome (Android), then Share, Add to Home Screen (iPhone) or the menu, Install app (Android). Open it from the Home Screen from then on.
- **Turn on alerts** once on each phone, from the Home Screen app: open Profile, tap Turn on alerts and allow notifications. Test it by having someone send a job while the phone is locked.
- **Managing staff.** Tracy or RJ open Staff to add someone, then give them the setup code shown on screen in person, and add their work email. If someone forgets their PIN, tap Reset PIN there for a new code. Someone with no work email can't use Forgot PIN, so Tracy and RJ are who they ask. When someone leaves, turn their login off; their past jobs stay in History and the reports. To add a groomer, Tracy or RJ can also use **Add a groomer** on the office board.
- **Live has no demo mode and no sample data.** The pitch demo site is a separate build (`VITE_DATA_SOURCE=demo`) with its own sample week and Reset demo data. The helper scripts (`scripts/create-logins.mjs`, `create-admin.mjs`, `recover-gm.mjs`) need the project name or a flag before they run, so they can't hit the live project by accident.
- **Shared phones.** Signing out stops that person's alerts on the phone; the next person turns alerts on for themselves.

## Data and privacy

The app uses staff first names, regos and no customer details. Live updates carry only a job-log number, so nobody signed out ever sees a rego, and the sign-in screen shows no names at all (the demo keeps its list of first names). People see plain messages only: anything the app didn't write itself shows as "Something went wrong. Try again."

**Work emails** are the one new piece of personal data (Phase 10). Tracy and RJ add them on the Staff page; only the person themselves and Tracy and RJ can read them. They are used for two things only: the "car is ready" email (when the person switches it on) and Forgot PIN. Forgot PIN always gives the same answer, so it never shows whether an email is known. Its link is in the email only: the database keeps just a one-way hash of it, the link lasts 30 minutes, works once, and is gone after 3 tries with a PIN someone else has. The limits on Forgot PIN keep only scrambled (keyed hash) versions of email and internet addresses, for an hour. No PIN is ever stored anywhere. Supabase Auth's password for each login is not the PIN itself but a scrambled version made with a secret key (`PIN_PEPPER`) only the server functions hold, and Auth keeps only a one-way hash of that, so a PIN typed straight into Supabase's own sign-in doesn't work: it has to go through the robot check and limits above and a manager never sees a PIN: the Staff page shows a setup code once, never a PIN. The live version stores data in New Zealand's nearest region (Sydney) and keeps it to what the job needs: who asked, what, when, and where the car is.

## Who's behind it

**KP Enterprise**, a partnership between:
- **Karlos Hennings**: developer.
- **Eyad**: groomer at Miles Toyota, and the product and sales lead. The idea comes from his day-to-day work.

© 2026 KP Enterprise. All rights reserved.
