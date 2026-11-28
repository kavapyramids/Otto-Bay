# Groomers Bay: Build Plan (original)

> **Note (22 Nov 2026):** this is the original plan, kept for the rules in section 2. The product has grown since (more than one groomer, Phases 1 to 10 live, Phase 11 in progress): the handoffs in `docs/handoffs/` are the current record, and `docs/handoffs/session-notes.md` holds the decisions.

> **Note (29 Nov 2026, Phase 17):** section 2 was checked against `queueOrder` and `upNext` in `supabase/functions/_shared/alertRules.ts` and still matches the app (one queue and lock per groomer, Any-groomer jobs first in Up next). The line above is out of date: Phases 1 to 16 are done (Phase 16 switched off) and Phase 17 is in progress. Booked jobs (Phase 14) also stay off the board until their day, which section 2 does not mention. The other sections are the original plan and were not re-read.

Last updated: 20 November 2026 (**v4, final, ready to build**)
Owner: **KP Enterprise**, a partnership (not a company) between Karlos (developer) and Eyad (marketing, sales and voice of the app)
Code: GitHub `kavapyramids/Groomers-Bay`, KP Enterprise's GitHub account. It stays there.
Original target (passed): a working concept for Toyota management on 24 November 2026.

---

## 1. Requirements

### Scope
- **Miles Toyota Christchurch Central (CBD) branch only.**
- **People** (the demo uses real first names):

| Name | Role | Rank | Dashboard |
|---|---|---|---|
| RJ | General manager | 3 (top) | Office |
| Tracy | Branch manager | 2 | Office |
| Rosie, Martin, Tama, Kiz, Jean | Sales | 1 | Office |
| Eyad | Groomer | n/a | Groomer |

- **Two yards, each with its own map** (the Main display yard was dropped in Phase 12, Karlos 26 Nov 2026):
  - **Moorhouse** storage yard.
  - **St David Street** storage yard.

  The layouts are stand-ins until the real yards are measured.
- **Security:** real logins, plus role checks enforced in the database. That's enough to convince. Full hardening comes after the pitch.

### Groomer dashboard (phone-first)
- **Now:** the current task, showing type, rego, car, which yard and slot, who asked, priority, and any time.
- **Up next:** the queue, **sorted automatically** (rules in section 2).
- **Start**, then **Finish**. Finish opens an optional box for **a note or feedback**, plus a **"Flag a problem"** tick (for example, "car not where the map says"). Then it's done, and the next task comes up.
- **Done today:** today's finished tasks, resetting each day.
- **Yards:** switch between Moorhouse and St David St. Only the groomer can add, move or remove cars, including moving a car from one yard to another.

### Office dashboard (desktop-first, works on phone)
- **Groomer status:** Available, Busy (on what) or Off, with a count of queued tasks.
- **New task:**
  - Task type: Groom car, Move to storage yard, Drop off for work, Airport pickup, Customer pickup prep, Other.
  - Rego, picked from cars in the yards or typed, plus details.
  - Optional **priority** (Low, Medium or High). If left blank it counts as Medium.
  - Optional **Start by** or **Done by** time.
- **The one-job lock:** if the groomer is busy, the office person chooses **Add to queue** or **I'll sort it myself**. Both choices are logged.
- **Task board:** in progress, queued (in the same sorted order the groomer sees), done today, and flagged.
  - Anyone can cancel their own queued task.
  - Tracy and RJ can cancel any task.
- **Yards:** view only.

### Shared
- **Live updates:** a new task appears on the groomer's phone instantly, and finishing or flagging updates the office board instantly.
- **Tasks are linked to cars:** a task's rego shows where the car is parked.
- **A demo reset button:** visible to RJ only, or behind a hidden key. It restores the starting demo data before the pitch.

---

## 2. Queue sorting rules

Each groomer has their own queue and their own one-job lock. A groomer's **current task is never interrupted**. Sorting only decides **what comes next**.

Jobs for **Any groomer** (the shared list) come before a groomer's own queue in their Up next (since Phase 8). Within each list, the queue sorts by these rules in order. Each rule only breaks ties left by the one before it.
1. **Priority:** High, then Medium (or blank), then Low.
2. **Rank of the person who asked:** at the same priority, RJ (GM) beats Tracy (manager), who beats sales.
3. **Time:** tasks with a Start by or Done by time come before tasks without one, earliest time first.
4. **First in, first out:** otherwise, the oldest request goes first.

An **urgent task from RJ goes to the top of the groomer's queue** through the rules above (High priority plus top rank), though an Any-groomer job still shows first in Up next. It never interrupts the task they're already on.

### Time warning (colour and countdown)
Time **never changes the order**. Instead, each task card warms up as its time gets close, and shows a small **countdown clock** ("due in 25 min", "8 min overdue").

| Time left before the Start by or Done by time | Card colour |
|---|---|
| More than 60 min | White |
| 30 to 60 min | Yellow |
| 0 to 30 min | Orange |
| Past due | Red, and the clock counts up |

Tasks without a time show how long they've been waiting ("waiting 45 min") and stay white. The thresholds sit in one settings file, so they're easy to tweak after the pitch.

Sorting examples:
- RJ High beats Tracy High, which beats Rosie High.
- Rosie High beats RJ Medium.
- Two Medium tasks from sales: the one due at 2pm goes before the one due at 4pm, which goes before one with no time.

This rule lives in one small function with unit tests, so it can't silently break.

---

## 3. Patterns to mirror
The only existing code is the v0.1.0 single file (`index.html`). It has no modules, tests, logging or data layer to copy, so the new app sets the patterns. From the demo we keep:
- the task types and the lock and queue flow (`index.html:43-46`)
- HTML escaping of user text, `esc()` (`index.html:31`). React does this by default.
- the yard slot ID scheme: `L-1`, `M1-2`, `R2-4` (`index.html:47-49`)

The old demo moves to `legacy/index.html` for reference.

---

## 4. How we'll build it

### Full stack
Versions were checked on npm on 20 Nov 2026. The exact versions get pinned by `package-lock.json` at setup.

**Used for the pitch build**
| Layer | Tool | Version | Cost now | Why |
|---|---|---|---|---|
| Language | TypeScript | 7.x | Free | Catches mistakes before they reach the demo |
| UI | React | 19.x | Free | Standard, and wraps into phone apps later |
| Build and dev server | Vite | 8.x | Free | Fast local preview |
| Styling | Tailwind CSS | 4.x | Free | Quick, clean, mobile-first |
| Routing | React Router | 8.x | Free | Office and groomer pages |
| Dates and countdowns | date-fns | 4.x | Free | Countdown clocks and "waiting 45 min" |
| Icons | lucide-react | 1.x | Free | Clean icons (clock, flag, car) |
| Database, logins, live updates | Supabase: Postgres, Auth, Realtime, row-level security | supabase-js 2.x, CLI 3.x | Free plan | One service covers all the back-end needs; Sydney region |
| Hosting | Vercel | n/a | See the note below | Gives a real link for phones in the pitch, plus preview links |
| Code and history | GitHub, on the `kavapyramids` account (KP Enterprise) | n/a | Free | Owned by the partnership |
| Unit tests | Vitest + Testing Library | 5.x / 16.x | Free | Tests the sort, lock and permission rules |
| End-to-end test | Playwright | 1.65 | Free | One full run of "office creates a task, Eyad finishes it" |
| Code quality | ESLint + Prettier | 10.x | Free | Keeps the code tidy |
| Auto-checks | GitHub Actions | n/a | Free | Runs the tests on every push |

**Later, after the pitch (not now)**
| Need | Tool |
|---|---|
| Error alerts | Sentry |
| Usage numbers for the ROI case | PostHog |
| Emails (invites, summaries) | Resend |
| Phone notifications | Web push, then native push via Capacitor |
| App Store and Play Store apps | Capacitor |
| Own web address | e.g. groomersbay.co.nz (check availability later) |
| Pitch deck | Canva or the Slides artifact |

**Costs and plan limits to know about**
- **Supabase Free:**
  - 2 projects, a 500 MB database, and plenty of logins for one branch.
  - **Free projects pause after 1 week with no use.** Open the app the day before the pitch, or move to Pro (US$25/month) when the trial starts.
- **Vercel Hobby:**
  - Fine for building and showing the demo.
  - Vercel's terms say Hobby is **not for commercial use**, and sharing a project with a second person (Eyad) needs **Pro, US$20 per seat per month** (viewer seats are free).
  - Plan to upgrade when Miles starts a paid trial.
- **Total for the pitch: $0.** Expected cost once a paid trial starts: about US$45–65/month.
- **Note:** TypeScript 7 and ESLint 10 are new major versions. If tool support lags, we'll pin the slightly older version Vite scaffolds; it makes no difference to the app.

**No waiting on accounts:** all data access goes through one data layer with two versions. One is an in-browser demo version, so building can start straight away. The other is the Supabase version, switched on once the shared account is connected.

### Data (Supabase tables)
- `staff`: name, role (`groomer` / `sales` / `manager` / `gm`), rank, linked to a login
- `yards`: Moorhouse, St David St
- `slots`: yard, label, position, direction
- `cars`: rego, make/model, colour, slot (blank if not in a yard)
- `tasks`: type, details, rego/car, priority, start_by, done_by, created_by, assigned_to, status (`queued` / `in_progress` / `done` / `cancelled`), started_at, finished_at, finish_note, flagged
- `task_log`: who did what and when, including "sorted it myself"
- Database role rules:
  - only office staff create tasks
  - only the groomer starts and finishes them
  - only the groomer edits cars
  - only Tracy and RJ cancel other people's tasks

### Files (main ones)
| File | Why |
|---|---|
| `legacy/index.html` | The old demo, kept for reference |
| `CLAUDE.md` | Project rules for Claude (you want one in every project) |
| `src/domain/queue.ts` (+ `.test.ts`) | The sort and lock rules |
| `src/domain/permissions.ts` (+ test) | Who can do what |
| `src/data/` | The data layer: demo version and Supabase version |
| `src/pages/GroomerDashboard.tsx` | The groomer's dashboard |
| `src/pages/OfficeDashboard.tsx` | The office dashboard |
| `src/components/YardMap.tsx` | The yard maps, one layout per yard, fitted to phone screens |
| `src/components/TaskForm.tsx`, `FinishDialog.tsx` | New task form, and finishing with a note or flag |
| `supabase/migrations/*.sql`, `supabase/seed.sql` | Tables, role rules and demo data |
| `README.md`, `CHANGELOG.md` | Updated for v0.2.0 |

---

## 5. Build steps

| Day | Step | Done when |
|---|---|---|
| Sat 21 | 1. Project setup, CLAUDE.md, move the old demo | App runs locally |
| | 2. Sort, lock and permission rules, written test-first | Tests pass |
| | 3. Data layer, demo version, with the staff, 2 yards and sample cars | Demo data loads |
| Sun 22 | 4. Groomer dashboard (Now, Up next, Start, Finish with note or flag, Done today) | Works on a phone |
| | 5. Office dashboard (status, new task with priority and time, lock choice, task board, cancel) | Works on a laptop |
| | 6. Yard maps for both yards, linked to tasks | Rego shows its slot |
| Mon 23 | 7. Supabase version: tables, role rules, logins, live updates (needs the shared account) | Two devices update each other live |
| | 8. Deploy to Vercel (shared account), full run-through on laptop and phone | Pitch link works |
| Tue 24 | 9. Buffer, demo reset, short demo script for Eyad | Ready to pitch |

Validation each step: `npm run test`, `npm run build`, and a click-through in the browser.

---

## 6. Risks

| Risk | Level | Plan |
|---|---|---|
| Supabase free project pauses after a week unused | Medium | Open it the day before the pitch; move to Pro once the trial starts |
| The shared Supabase or Vercel account isn't connected by Monday | High | Build on the demo data layer first; at worst, pitch from one shared device |
| Venue wifi or phone signal fails at the pitch | Medium | The demo version also runs offline on a laptop |
| Real staff names in a demo | Low | First names only, made-up regos, no customer data; give the team a heads-up |
| Ownership not in writing before Toyota sees it | Medium | KP Enterprise is a partnership, so put a short written partnership agreement in place (who owns the code, how decisions and money are split, what happens if one of you leaves). Also get an email from Miles that this is Eyad's own project. Update the README and footer from "© Eyad" to "© 2026 KP Enterprise". |
| Sorting rules surprise someone (e.g. a low-priority job due soon sits at the bottom) | Low | Colour warning and countdown; a rule change is a one-function change with tests |
| The tight timeline means the 80% test target only applies to the core rules | Accepted | Full coverage after the pitch |

---

## 7. After the pitch (not now)
- Security hardening, SSO question, privacy notice
- Reports: turnaround times, and days saved × holding cost
- Push notifications, history, a yard-layout editor, more groomers and branches, app store builds

---

## 8. Decisions made (20 Nov)
- The app uses the spelling **Eyad**.
- The project belongs to **KP Enterprise**.
- Time doesn't reorder the queue. Cards go white, yellow, orange, then red, with a countdown clock.
- An urgent task goes to the top of Eyad's queue and doesn't interrupt his current task.
- Two yards are mapped: Moorhouse and St David St (Main was dropped in Phase 12).

- KP Enterprise is a **partnership**. The footer reads "© 2026 KP Enterprise".
- The repo stays on `kavapyramids` (KP Enterprise's GitHub account).

## 9. Still to come (doesn't block the build)
- **Yard sizes:** Karlos will confirm. Until then, the two yards use stand-in layouts, and real slot counts are a data change only.
