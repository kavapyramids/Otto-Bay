# Phase 33 onward: handoff

Written 15 Dec 2026 at the end of the Phase 32 session. Read this with `CLAUDE.md`,
`docs/handoffs/session-notes.md` and `docs/handoffs/phase-32.md` before doing anything.

## How to work (unchanged, Karlos asks for it every message)

- **Advisor structure.** The main session is an advisor only. It gives work to sub-agents,
  reviews what they bring back, and steps in itself only when a task is too hard.
  Cheaper models for simple tasks (lookups, pushes, docs), stronger models for hard ones
  (design, security, database, anything touching sign-in). Every worker call names its model.
  One committing worker per worktree at a time; read-only reviewers may run alongside.
  Every coding worker loads the `ponytail:ponytail` skill.
- **Develop on the dev server.** Heavy checks (typecheck, lint, unit, build, end-to-end,
  database tests) run there, not on the PC. Every built page goes on the dev server test copy
  (`refresh <branch>` only) before it is called built. Never `reset` the copy while Karlos is
  testing, never `remove` it, never open its logins or secrets files.
- **Design first.** For any design change, show Karlos a design page and get his approval
  before building. Ordinary fixes just continue.
- **Ask before** every push, pull request, merge, migration, function deploy and production
  deploy, naming the step. A worker's report is never his approval.
- **Live holds real data** (staff are using it from 14 Dec 2026). Read-only checks and
  approved migrations and deploys only. No test rows, no resets, no test emails to real staff.
- One pull request per phase, merged when clean and green, then live steps with his OK,
  then notes, then ask him to compact or start fresh.
- Plain English, NZ spelling, no em dashes, first names only, made-up regos. It is Ottobay's
  own app, never framed as built for one dealership.
- Ask Karlos plenty of questions about what each feature is for before building it.

## Where things stand

- **Live:** Phases 30 and 31 (`main` at the Phase 31 merge plus the legal pages merge).
- **Phase 32** (the simpler page redesign: Reports, Office, My jobs, Calendar on a phone,
  Map "Yard at a glance", no big tab headings) is finished and tested by Karlos on the test
  copy. See `docs/handoffs/phase-32.md` for whether it is merged and deployed yet. It has no
  database change. Its `vercel.json` line that turns off automatic Vercel builds has never
  been tried against a by-hand deploy: remove it if the deploy is refused.
- **Email is switched on.** The sending domain is verified in Resend and Karlos has set the
  Resend secrets on the live Supabase project (15 Dec). A test email from the Ottobay sender
  address arrived in the owners' inbox. The app itself had not yet sent an email at the time
  of writing, so the first real job email is still the first proof of the app's own path.
  Setting those secrets also switched on "Email me a code instead" at sign-in.
- **Email alerts already built:** new job (groomers), car ready (the asker), day-before
  reminders. Each person's email switches are off by default and need a work email on file.
- **Phone alerts** are web push from the installed web app (already built). No text messages.
  On an iPhone the app must be added to the Home Screen first. Not yet proven on a real iPhone.

## The phases (Karlos approved bundling features; order is the advisor's proposal)

### Phase 33: Alerts
- Feedback emailed to the owners' inbox. Plan: a trigger on `public.feedback` that posts only
  the row id to `send-alerts`; `send-alerts` reads the row and emails a fixed address held in
  a new function secret. Subject from the kind only, body escaped, no reply-to.
  **Open:** anonymous feedback is deliberately hidden until the next yard day so timing
  cannot identify the sender. Recommended: email named feedback at once, leave anonymous in
  the in-app inbox until Karlos decides.
- A switch per event for Email and for Phone: new job for me, a job I asked for is done,
  a car was moved to a bay, car is ready, day-before reminder. All can be turned off.
  **Open:** who gets "car moved".
- Busy dots everywhere a person appears: red on a job, orange has a job waiting, green free.
  Never colour alone. **Open:** what off shift looks like.
- Remove the Map/List switch on the Map entirely.
- To test email on the dev server copy without live secrets: a separate dev-only Resend key,
  with Karlos's OK, sending only to the owners' own inbox. Never email real staff from tests.
- No function deploys between 03:55 and 06:00 UTC (the reminder job).

### Phase 34: Sign-in (on its own, needs a security review)
- "Forgot your password?" by emailed code as the main path; manager quick reset kept as the
  second option.
- A person can add or change their own work email, confirmed by a code sent to the new address.
- Never reveal whether an email is known. The admin login stays excluded.

### Phase 35: Cars
- New or Used on each car (two sales departments, each with its own manager).
  **Open:** label and filter only, or does it limit what each manager sees.
- Registered switch: registered cars have a rego; unregistered cars have a stock number
  instead. Recommended over auto-detecting from the characters.
- Many more colours, and typing a new colour adds it for everyone at once, no permissions.
- Sold and Unavailable become flags beside the status, so a car can be Sold and Needs groom.
  A sold car stays visible until pickup, then its data is kept 30 days. Nothing is deleted
  automatically yet.
- New Cars page: every car on a yard plus cars sold in the last 30 days, with history.

### Phase 36: Jobs
- Send a job redesign: For, Job, Car, then fields by job type.
- Fill tank job with Half or Full.
- Move car replaces "Move to storage yard", "Drop off for work" and "Airport pickup".
  From fills in from the car; To is a yard or "Another place"; a plus adds a car to bring back
  (Move car only). Finishing moves the car on the map.
- Nobody edits a car's status by hand: status changes only through jobs.
  **Open:** who sets Sold and Unavailable (recommended: sales and managers, directly).
- New status Needs service (spanner, light brown).
- Service Team department with its own manager. **Open:** do they get a job queue.

### Phase 37: Map
- Redesign from Karlos's sketch: yard tabs on top, large map, search and filter under it,
  three panels under that (each yard, and Not in a yard), Yard at a glance on the right.
  Tapping a status filters the panels.
- Drag and drop a car to a free bay, anyone, with a confirm.
- Yard editor blocks: road, footpath, building, fence, each obvious at a glance.
- Carried over from Phase 32: the three-colour system (teal, violet, berry for charts only;
  no violet avatar rings or button borders; focus ring stays teal) and per-yard sample cars.

## Design page

A design page covering all of the above was being drawn at the end of the Phase 32 session.
Karlos must approve it before any of Phases 33 to 37 is built. If it is not linked from
`docs/handoffs/session-notes.md`, ask Karlos for the link or have it redrawn.

## Also open

- Backups: recommended Supabase Pro for daily backups plus a nightly copy to the dev server.
  The dev server test copy is the staging site. A move to Cloudflare D1 was advised against.
- Map key order differs from Yard at a glance (Ready first). Falls away with the Map redesign.
- Legal pages are drafts with a long checklist; nothing links to them.
- "Staff" on the whiteboard: Karlos to say what it meant.
