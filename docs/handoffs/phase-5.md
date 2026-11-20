# Handoff: Phase 5 (notifications, car status and search)

Written 21 Nov 2026. Start only after the Phase 4 PR is merged and deployed. Read these first: `CLAUDE.md`, `docs/plan.md`, the "Phase 4 done" note in `docs/handoffs/phase-4.md`, and `docs/brand/brand-guide.md`.

## Goal
By the end of Phase 5:
- **Eyad's phone tells him the moment a job lands**, and the person who asked hears when it's finished or flagged;
- **every car on the yard maps has a status**;
- **anyone can find a car by rego across all three yards.**

Build notifications first, then car status, then search.

## How we work
- Pull `main` and branch `phase-5-notifications-cars`, with one PR into `main`.
- **PR title:** `PR #<number> - Phase 5: <what it does>`.
- **PR description:** the 7 sections from CLAUDE.md.
- **Production deploys go through the Vercel API** after Karlos merges (see CLAUDE.md).
- Ask before migrations, deploys, pushes and the PR. Rules go in `src/domain/` test-first; database changes go in new migrations with role checks inside the functions. No PINs or keys anywhere.

## Phase 5 tasks

### 1. Notifications
**Phase 5 covers notifications while the app is open or in a background tab**, using Realtime, which already works.

| Who | When | What they see |
|---|---|---|
| Eyad | A new job is queued for him, or an urgent (High) job jumps to the top | A banner in the app, a short sound, and a system notification if allowed: "New job from Rosie: Groom GBA202, done by 3:00 pm" |
| The person who asked | Their job is started, finished or flagged | In-app banner, plus a system notification if allowed: "Eyad finished Groom GBA202" / "Eyad flagged GBA202: car not where the map says" |
| Tracy and RJ | Any job is flagged | The same as above |

- **Permission:** ask for notification permission with a clear button ("Turn on alerts"), never on page load. Remember the choice per device.
- **Banners and sound:**
  - in-app banners always work;
  - the sound plays only after the person has tapped something (browser rule);
  - no sound for the person's own actions.
- **iPhone:** iPhones only show web notifications when the app is added to the Home Screen (iOS 16.4+).
  - Add a web app manifest: name "Groomers Bay", the bay mark as the icon, theme colour `asphalt`.
  - Show a small "Add to Home Screen for alerts" tip on iPhone.
  - Android Chrome and desktop work in the browser.
- **The logic** (who gets told about which event) lives in one pure, tested function (`src/domain/alerts.ts`), driven by the changes Realtime already delivers.
- **Not in Phase 5:** alerts when the app is fully closed. That needs Web Push (a service worker, VAPID keys and a Supabase Edge Function to send). Write it down for a later phase.

### 2. Car status on the yard maps
- **Statuses:**
  - **Needs groom** (red outline);
  - **Being groomed** (set automatically while a Groom job for that rego is in progress);
  - **Ready** (green tick);
  - **Sold, awaiting pickup** (sold tag);
  - **On hold**.

  Use brand colours, and always pair each with a word or icon, never colour alone.
- **Who sets it:**
  - the groomer sets any status;
  - office staff can set "Sold, awaiting pickup" (they know when a car sells);
  - finishing a Groom job sets the car to Ready automatically.
- **Database:**
  - add a `cars.status` column with a default of Needs groom;
  - the status is set inside `save_car` / `finish_task`, or a new `set_car_status` function with role checks;
  - each change writes a `car_status` log action.
- **Map key and counts:**
  - a small key under the map;
  - per-yard counts, e.g. "Moorhouse: 3 ready, 2 need a groom".
- **Sample data and demo store:** cars get a mix of statuses.

### 3. Search by rego
- **A search box in the header**, for everyone.
- **Matching:** type part of a rego (case doesn't matter), and see matching cars with their yard, bay and status, plus any open job for that rego.
- **Tapping a result** opens that yard's map with the car highlighted, using the existing `?yard=&car=` links.
- **Search is client-side** over `AppState.cars`, so it works offline too. Put the matching in a tested helper in `src/lib/`.
- **No match:** "No car with that rego in the yards." For an office user, offer a shortcut to create a job with that rego anyway.

### 4. Polish and docs
- **Check the new screens** (banners, permission prompt, map key, search) at 375px and on a laptop, in light and dark mode, against the brand guide.
- **README and CHANGELOG:** add the features and update the roadmap.

## Done when
- [ ] Eyad gets an in-app banner, a sound and (where allowed) a system notification within a couple of seconds of a job being sent from another device. Askers and managers get finished and flagged alerts. `alerts.test.ts` covers who gets what.
- [ ] Notifications work on Android Chrome and desktop, and on iPhone once the app is added to the Home Screen. The manifest and icon are in place.
- [ ] Cars show a status on all three maps, the right people can change it, a finished Groom job sets Ready, and changes show live on other devices.
- [ ] Search finds cars by partial rego and opens the map at the right bay, live and offline.
- [ ] `npm run test`, `npm run typecheck`, `npm run lint`, `npm run build` and `npm run test:e2e` pass. An e2e step covers search and a status change. CI is green.
- [ ] One PR, `PR #<n> - Phase 5: Job alerts, car status on the yard maps and rego search`, or whatever accurately describes it.
- [ ] After Karlos merges: production deployed through the API and checked on a real phone.
- [ ] A "Phase 5 done" note at the bottom of this file.

## Not in Phase 5
- Alerts when the app is fully closed (Web Push).
- More groomers or branches, the yard layout editor, app store builds.

## Phase 5 done

Built on branch `phase-5-notifications-cars`, 23 Nov 2026. Migration `20261123000000_car_status.sql` is applied to the live project with Karlos's OK, and `check-live.mjs` passes against it. The production deploy waits for Karlos.

### Done
- **Alerts:**
  - who hears about what lives in `src/domain/alerts.ts`, tested in `alerts.test.ts`;
  - it compares the state before and after each reload: Realtime only says "something changed", so every new log entry is one event;
  - a backlog of more than 3 (a phone waking up) becomes one summary.
- **Banners, sound and permission** (`src/components/Alerts.tsx`, `src/lib/notify.ts`):
  - the chime is made in the browser, with no sound file, and only plays after the first tap;
  - the "Turn on alerts" button never asks on page load, and the iPhone Home Screen tip shows instead on iPhone.
- **Manifest, icons and service worker:**
  - `public/manifest.webmanifest`;
  - Home Screen icons in `public/brand/` (PNGs rendered from `groomers-bay-app-icon.svg`);
  - `public/sw.js`, which only shows notifications (Android Chrome needs one). It does no caching and no push.
- **Car status:**
  - `src/domain/cars.ts` and `canSetCarStatus()`, with tests;
  - the database side is migration `20261123000000_car_status.sql`: the `cars.status` column, `set_car_status`, `finish_task` setting Ready, and sample statuses;
  - on the map: a badge on each bay, a map key, per-yard counts, status buttons for Eyad, and "Mark as sold" for the office.
- **Search:**
  - `src/lib/search.ts`, with tests, and `RegoSearch` in the header;
  - it opens `?yard=&car=`, and with no match the office gets "Send a job for … anyway" (`/office?rego=`).
- **Checks:**
  - e2e: `e2e/cars-and-alerts.spec.ts` covers search, a status change, and alerts between two tabs;
  - `check-live.mjs` checks the car status rules.

### Decisions made
- **"Being groomed" is never stored.** It's read from the Groom job in progress, so it can't go stale when a job is cancelled.
- **The office can only mark a car sold, not undo it.** Eyad changes it from there.
- **When finishing a Groom job doesn't set Ready:** if the job was flagged, or if the car is Sold (that matters more).
- **One migration.** Adding the `car_status` log value and using it inside function bodies in the same file works, the same as Phase 4's `edited` value.
- **A small notification-only service worker is in.** Without it, Android Chrome can't show system notifications. It does no caching and no push.
- **The search box's label is "Search the yards"**, so screen readers (and tests) don't confuse it with the task form's Rego field.

### Not verified yet
- **iPhone system notifications.** iOS pauses a Home Screen web app as soon as it's in the background, so system notifications there likely need Web Push. In-app banners work on every device. Check on a real phone after the deploy.

### Later
- Web Push for alerts when the app is closed: a push subscription table, VAPID keys kept in Supabase secrets, and an Edge Function triggered on new log rows.
