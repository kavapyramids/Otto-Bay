<p align="center">
  <img src="public/brand/groomers-bay-logo.svg" alt="Groomers Bay" width="320">
</p>

<p align="center"><b>The task board and yard map for dealership groomers.</b><br>
One place for the office to send jobs to the groomer, for the groomer to work through them in the right order, and for everyone to see where each car is parked.</p>

<p align="center">Built by KP Enterprise · First site: Miles Toyota, Christchurch Central · Version 0.2.0 (in development)</p>

---

## The problem

At a car dealership, the groomer cleans and prepares cars for customers. They also move cars between the display yard and storage yards, drop cars off for work, and do airport pickups.

At Miles Toyota Christchurch Central there is one groomer, Eyad, and seven people in the office who can give him jobs: five salespeople, a branch manager and a general manager. Today those jobs arrive by phone, often several at once, with no shared view of what Eyad is already doing, what's urgent, or where a car is parked across three yards.

## What Groomers Bay does

**For the office (sales and managers)**
- Send a task to the groomer: groom a car, move it to the main or a storage yard, drop it off for work, an airport pickup, or customer pickup prep.
- Add an optional **priority** (Low, Medium, High) and an optional **Start by** or **Done by** time.
- See at a glance whether the groomer is **free or busy**, what he's on, and what's queued.
- **The one-job lock:** if the groomer is busy, choose to **add it to his queue** or **sort it yourself**. Many of these jobs belong to sales anyway.
- A shared task board: in progress, queued, done today and flagged problems.

**For the groomer**
- A phone-first dashboard: **Now** (the current task), **Up next** and **Done today**.
- Tap **Start**, then **Finish**, with an optional note or a **Flag a problem** (for example, the car isn't where the map says).
- Every task shows the rego, the car, and exactly which yard and bay it's in.

**The queue sorts itself**, the same way for everyone:
1. Priority (High, then Medium, then Low).
2. Who asked, at the same priority: general manager, then branch manager, then sales.
3. Tasks with a time, earliest first.
4. Then oldest first.

The current task is never interrupted.

**Time warnings, without reordering.** Each card warms up as its time gets close: white, then yellow (under 60 min), orange (under 30 min), then red when overdue. A countdown always spells it out: "Due in 25 min", "8 min overdue".

**Yard maps.** Maps of the main display yard and the Moorhouse and St David Street storage yards. Each bay shows the car parked in it, in its paint colour. Any rego on a task links to its bay. Only the groomer can add, move or remove cars.

## Status and roadmap

The app is being built in phases for a pitch to Toyota management. Each phase is one pull request into `main`.

| Phase | What it delivers | Status |
|---|---|---|
| v0.1.0 | Single-file demo shown to Miles Toyota management | Done (kept in `legacy/`) |
| Phase 1 | Task rules (queue order, one-job lock, time warnings, permissions) with tests, and a demo data layer | Done |
| Phase 2 | Office and groomer dashboards, yard maps, brand | Done |
| Phase 3 | Supabase database, PIN sign-in for each person, live updates between devices, Vercel deploy | Done |
| Phase 4 | Demo script and pitch polish | Next |
| Later | Reports (turnaround times), notifications, more groomers and branches, iPhone and Android apps | After the pitch |

The live app is at **https://groomers-bay-kp-enterprise.vercel.app**. Each person taps their name and enters their own PIN, and the office and the groomer see each other's changes within a second or two. Staff PINs are handed out separately, never in this repo.

## Try it locally

You need Node.js 22 or later (the version CI uses).

```bash
npm install
npm run dev
```

Copy `.env.example` to `.env.local`. With the Supabase settings filled in, the app uses the live database and PIN sign-in. Without them, or with `VITE_DATA_SOURCE=demo`, it runs on **demo data stored in your browser**, with no network needed: open http://localhost:5173, pick a person, and use **Switch person** in the header to flip between the office and the groomer on one device. The demo mode is the offline fallback for the pitch.

| Command | What it does |
|---|---|
| `npm run dev` | Start the local dev server |
| `npm run test` | Unit and component tests (Vitest) |
| `npm run test:e2e` | End-to-end tests on desktop and phone sizes (Playwright) |
| `npm run typecheck` | TypeScript check |
| `npm run lint` | Lint (oxlint) |
| `npm run build` | Production build into `dist/` |

GitHub Actions runs the typecheck, tests, build and end-to-end tests on every pull request.

## How it's built

| Part | Tools |
|---|---|
| App | React 19, TypeScript, Vite, React Router |
| Styling | Tailwind CSS 4, with the Groomers Bay brand tokens |
| Dates and icons | date-fns, lucide-react |
| Data | A `DataStore` interface with two versions: Supabase (Postgres, Auth, Realtime, Sydney region) and an offline browser demo |
| Hosting | Vercel |
| Tests | Vitest, Testing Library, Playwright |

```
src/
  domain/      queue order, one-job lock, time warnings, permissions (each with tests)
  data/        the DataStore interface, demo store and seed data
  components/  task cards, task form, finish dialog, yard map
  pages/       home (pick a person), office dashboard, groomer dashboard
docs/
  plan.md      the pitch build plan
  handoffs/    one brief per build phase
  brand/       brand guide (colours, type, logo, voice) and tokens
legacy/        the v0.1.0 single-file demo
```

## Brand

Groomers Bay uses the Miles Toyota colours (Toyota red and near-black) so it feels at home at the dealership, with its own name, logo and type. The Toyota and Miles logos are never used inside the app's branding. See `docs/brand/brand-guide.md`.

## Data and privacy

The demo uses staff first names, made-up regos and no customer details. The live version will store data in New Zealand's nearest region (Sydney) and keep it to what the job needs: who asked, what, when, and where the car is.

## Who's behind it

**KP Enterprise**, a partnership between:
- **Karlos Hennings**: developer.
- **Eyad**: groomer at Miles Toyota, and the product and sales lead. The idea comes from his day-to-day work.

© 2026 KP Enterprise. All rights reserved.
