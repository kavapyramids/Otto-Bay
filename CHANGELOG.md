# Changelog

All notable changes to Groomers Bay are recorded in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project uses [Semantic Versioning](https://semver.org/):
- **0.x.x**: demo and pre-release builds
- **1.0.0**: first live release at Miles Toyota
- **Patch** (x.x.**1**): bug fixes · **Minor** (x.**1**.x): new features · **Major** (**1**.x.x): big or breaking changes

## [Unreleased]

### Phase 10: Profile, PIN-only sign-in and emails (in development, not yet released)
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
