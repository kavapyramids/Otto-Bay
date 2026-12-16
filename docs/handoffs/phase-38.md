# Phase 38: pause and hand over jobs, the two grooms, plus tidy-up and first-time guides

Plan only, written 16 Dec 2026 during Phase 37. Nothing is built. Karlos picked the theme (tidy-up and safety, plus
first-time guides), then added Eyad's feedback from using the app, which now comes first. It is built in a new session,
after Phase 37 is merged and live.

## Build decisions (Karlos approved all of these, 17 Dec 2026 NZ; they win over the text below)

**Scope.** Phase 38 is slices 1, 2 and 2b, plus the two gaps left from Phase 37 and three small fixes (docs, sign-in address note, scroll arrows). Slices 4 to 9 are Phase 39.
**Mock-ups (build specs):** `mockups/phase-38.html` (slices 1 and 2) and `mockups/phase-38-car-panel.html` (slice 2b).

1. **Car details and moves.** Saving a car's details leaves the bay alone unless the person changed the bay. The fix is in the database, not a closer read.
2. **Same yard saved twice.** A layout save says which version it started from. If someone else saved since, it is refused in plain words, and the person may look again or save anyway to replace it.
3. **Car panel.** Notes and photos sit above Edit details, and Edit details starts folded, on the Map too. The Notes box leaves Edit details; Add a car keeps its first note. Move shows only on the Map; other pages show See on Map. Send a job shows only to people who may send jobs.
4. **Off and turned off.** Going Off leaves paused jobs with their person. Managers can hand over anyone's job in progress or paused. A login can't be turned off, nor its role changed, while it has a paused job (the same rule and words as a job in progress).
5. **A paused Groom job** leaves the car showing its stored status (Needs groom, or Sold, needs groom). The job says Paused.
6. **Sold with a Groom job already open:** that job is the final groom and no second one is offered. One groom is enough for a car sold before its arrival groom.
7. **Already groomed** is for department managers, branch managers, general managers and the admin.
8. **Handover note:** optional, 200 characters, cleaned like a car note.
9. **The clock** keeps running while a job is paused. After a handover the new person's time starts when they tap Start.
10. **The Photo column** is on for everyone with no saved choice, sits after Notes and does not sort. A tap on the photo opens that car's photos; a tap on the row opens the car's panel. A picked-up car still opens in History.
11. **In the Office job pop-up** the car's list is folded under the job ("Notes and photos, 4").

### Shape of the data (advisor)
- `tasks.status` gets no new value, because an open old app would not know it. Paused is `queued` with a `paused_at` time and `started_at` kept. Part done is read from the newest row of a new handover table, not from columns on the job.
- A handover keeps its job, who from, who to (empty for Any), when they started, when they handed over, and the note.
- Every function an old tab calls keeps its name and arguments and stays safe to call.
- The migrations only add. They change no live car, job, note or photo.

## What was asked for (16 Dec 2026)

- Eyad: "I can't select specific jobs to finish first. It's just the order of the queue." They were doing the third job
  first and could not start or finish it until the others were done.
- Karlos: start any job in the queue, not only the top one. If a job is already on the go, starting another pauses it.
- Karlos: part-way through a job you can't finish, send it to someone else, and it becomes theirs.
- Karlos: the tour shows at first login only, with a button in Profile settings to see it again, updated for what is new.
- Karlos: delete nothing. All data is kept.
- Karlos: a car is groomed only twice: when it arrives on the yard, and when it is about to be sold. Never in between. So
  Sold and Needs groom can blend together.
- Karlos: the app should look good on iPhone, iPad and tablets. The app stores wait.

Start on every waiting job (Eyad's first point) was moved into Phase 37, for when nothing is in progress. Check that it
landed before building slice 1.

Read first: `CLAUDE.md`, this file, `session-notes.md`, then `phase-37.md`.

## How to work

As `phase-37.md`, "How to work", with the usage rules Karlos agreed on 16 Dec 2026:

- A fresh session on Opus 5.5, medium effort, as the advisor. It plans, briefs and reviews.
- Few, well-briefed workers. Sonnet for screens, words and docs. Opus only for the database and Storage slices.
- One security review at the end. It must cover every database and Storage slice fully.
- No messages that only say something is still running.
- All questions below are answered before the build starts. New ideas go to the next phase.
- Ask before every push, pull request, merge, migration, function deploy and production deploy. Never test on live.

## Slices, in build order

**Advisor's suggestion:** slices 1 to 3 are Phase 38 and slices 4 to 9 are Phase 39, so each stays small. Still to be confirmed (see the question).

### 1. Pause and hand over a job (Opus for the database, Sonnet for the screens)

How it works today:
- `start_task` and `claim_task` refuse while you have a job in progress ("You already have a job in progress. Finish it
  first."). One job in progress per person is also a unique index, `tasks_one_in_progress`.
- Only a branch manager, a general manager or the admin can put back a job in progress (`release_task`), and that clears
  its start time.
- Reports work out job time as finished minus started.

Build:
- **Pause:** tapping Start (or I'm on it) while a job is on the go pauses that job and starts the new one, with no
  question asked. A line says "GBA202 paused. You're on QWE509." Both happen in one database step, so a failure can't
  leave two jobs in progress or none.
- A paused job stays yours, at the top of your own queue, marked Paused, with Resume. There is no limit on paused jobs.
  Resuming one pauses whatever is on the go.
- **The clock keeps running while a job is paused** (Karlos). Keep `started_at`; job time stays finished minus started.
  Paused only says that nobody is working on it at the moment.
- **Hand over:** "Can't finish" on a job in progress or paused. Pick a person, or Any, with an optional short note. It
  becomes theirs, marked Part done, with your name and the note, and they get the usual job alert.
- **Teams:** Move car, Fill tank and Other can go to either team. Service stays with mechanics (Karlos). Groom stays with
  groomers (Phase 36 rule 24). Managers' Put back follows the same rule.
- **Reports:** the finisher gets the job and their own time, not the first person's. Each person also gets a line for
  jobs they started and handed over: how many, and the time they spent. This needs a small record of each handover (job,
  person, started, handed over); nothing is worked out for old jobs.
- The Office board shows Paused and Part done. History logs paused, resumed and handed over.
- Settle with tests: going Off with a paused job, editing or cancelling one, its person being turned off, two people
  acting at once, a car with a paused job being picked up, and old apps still open.
- Rules go test-first in `queue.ts` and in the database, with the same words in both.

### 2. The two grooms: arrival and sale (same migration, Sonnet for the screens)

How it works today: a new car starts as Needs groom, and a finished Groom job makes it Ready. Marking a car Sold sets a
date and leaves the status alone, and people then see only "Sold, awaiting pickup" (`shownStatus` in `cars.ts`). So nobody
can tell whether a sold car has had its final groom. A finished Service job always sends the car back to Needs groom, which
breaks the rule that cars are groomed only twice.

Build, with no new stored status (it follows from Sold plus the status):

| Stage | What people see | What moves it on |
|---|---|---|
| Arrived | Needs groom | Finishing its Groom job |
| On the yard, for sale | Ready | Marking it Sold |
| Sold, final groom to do | Sold, needs groom | Finishing its Groom job |
| Sold and groomed | Sold, ready for pickup | Picked up |

- Marking a car Sold makes it need its final groom, and offers to send the Groom job straight away with a Done by time.
- Taking Sold off puts back the status it had, unless it has been groomed since.
- A finished Service job puts back the status the car had before, and not always Needs groom. This replaces Phase 36
  answer 10.
- A Groom job can still be sent at any other time, for example after damage, but nothing suggests one.
- Update everywhere a status shows: the Cars page, the Map key, filter, panels and pop-up, Send a job, alerts and the
  ready email.
- **Live has real cars.** On 16 Dec 2026, 45 of its 46 cars said Needs groom, and some have surely had their arrival groom.
  Nobody can set a status by hand any more, so managers need a one-off way to say "Already groomed". The migration itself
  changes no car.

### 2b. One car panel, with every note and photo (Opus for the database, Sonnet for the screens)
Found by Karlos while testing, 16 Dec 2026. Traced in the code, not reproduced by hand.

How it works today:
- Every rego plate links to the Map (`/yards?car=` in `TaskCard.tsx`, `NowCard.tsx`, `JobDetails.tsx`, `carsPage.ts`), so
  tapping one on the Office board leaves the page.
- Photos live in two places. A photo taken on Finish belongs to the job (`add_task_photo`, the `job-photos` bucket) and
  shows only on that job. A photo added in a car's Notes belongs to the note (`car_note_photos`, the `car-note-photos`
  bucket). Neither shows the other.
- A car's Notes list, with its photos, is drawn only in the Map pop-up (`CarNotes` in `YardMap.tsx`). Edit details has an
  empty Notes box and no list. The Cars page has a Notes column already, showing the newest car note only.

Build:
- Tapping a rego or car opens the car's panel over the page you are on, and closing it leaves you there. "See on Map" is a
  button in the panel. Reuse the Map pop-up's contents, with Phase 37's Move button on the Map only.
- The car's Notes list shows everything for that car, newest first: notes, finish notes, handover notes, and the photos
  from all of them, each saying where it came from ("From a Groom job, Eyad"). The same list shows on the Map, the Cars
  page, Edit details and the job.
- Nothing is copied or moved: one read function joins both kinds, so the photos already on live jobs appear too. Who may
  delete what stays as it is.
- Cars page: the Notes column shows the newest of all of these, and a new Photo column shows a small preview of the newest
  photo, with a count. Tapping it opens the photos. It can be switched off like the other columns, and
  `set_car_columns` must accept it. Load previews only for rows on screen.
- Test: a stock car that gets its rego later keeps its job photos, and a deleted note or photo leaves every place at once.

The approved mock-up does not cover this. Show Karlos the panel, the two columns and the phone version first.

### 3. Mock-up (done)
`docs/handoffs/mockups/phase-38.html`, also at https://claude.ai/artifact/SWvypZ2vc9ikgfpgQ3AnVX (private to Karlos). **Approved by Karlos on 16 Dec 2026.** In it Kiz is drawn as
a groomer; in the sample data Kiz is a mechanic. It is the build spec for slices 1 and 2.

### 4. Job photo upload limits (Opus)
The live `job-photos` bucket checks its rules only before a file is written, so a signed upload link, a race or an
overwrite can get past its limits. Car note photos had the same gap and got a guard in Phase 16.
- Add a trigger on `storage.objects` for `job-photos`, modelled on `car_note_file_guard`: the job, the person doing it,
  the photo limit for a job, the daily limit, JPEG and size, and no overwriting. The design notes are in `phase-16.md`.
- Both guards sit on the same table. Neither may affect the other bucket, or stop uploads if it breaks.
- Prove it with the real Storage API on the dev server, like `scripts/check-car-note-files.mjs`.

### 5. Small safety fix (Opus, with slice 4)
Clean hidden text-direction characters from a flagged job's finish note, and the new handover note, as they are saved
(`private.clean_job_text`). Only alerts are cleaned today. Saved notes are not changed.

Nothing is dropped: `private.cars_converted_20261222` and `private.old_status_conversion()` stay (Karlos, 16 Dec 2026).

### 6. First-time tour for everyone (Sonnet)
- Mechanics and department managers have no tour today (`TOURS` in `src/lib/tours.ts` has no entry for either).
  Add both. The mechanic's is close to the groomer's.
- Check every step against the new Map: search, the status filter and moving a car.
- The ring around the Office board cuts across the Mechanics heading on a laptop. Fix it.
- Add choosing, pausing and handing over a job, and the two grooms.
- It starts by itself at first login only. People who have seen it are not shown it again; "Show me around again" in
  Profile settings is already there and plays the updated tour. No "What's new" step.
- "First login" is remembered on each device today, so a new phone shows it again. Keep that unless Karlos objects.

### 7. Edit layout guide (Sonnet)
A short guide the first time a person opens Edit layout, not at sign-in: add a block or section, move it, stretch it,
save. Three or four steps. Reuse `Tour.tsx` and the way it remembers who has seen it. Settings can replay it.
Show Karlos the words and a picture before building.

### 8. Looks right on iPhone, iPad and tablets (Sonnet, then Karlos's iPhone)
Go through every page at phone, iPad upright, iPad sideways and small-tablet sizes, in light and dark. Fix anything
cramped, cut off, stretched or too small to tap. Show before and after pictures. Native apps and app stores stay out.

Never proven on a real phone: moving the Map with one finger, press and hold to drag a car outdoors, phone alerts on an
iPhone, the fonts on an iPhone, and a screen reader on the Map. On live, signed in by a person: Forgot password,
Change email and Reset password with a real code, and the car moved alert. Fix what fails in this phase.
- **iPhone:** Ottobay is a website, so Safari opens the test copy directly. Expo Go can't open it without a small wrapper
  app, which belongs to the phone apps phase.
- **Android:** first check what the dev server can run (nothing about an emulator is confirmed). An emulator covers layout
  and taps, not sunlight or the feel of press and hold.
- **Phone alerts** need a secure (https) address, and the test copy is plain http. Plan that before testing alerts.

### 9. Docs and live steps (Sonnet)
"Phase 38 done" note, session notes, `CHANGELOG.md`, read-only checks before live, and the rollback.

## Answered (Karlos, 16 Dec 2026)
- Tour: first login only, plus the button in Profile settings.
- Delete nothing.
- Phones: their iPhone, and Android through the dev server. No app stores yet.
- Handing to the other team: yes, but never a Service job.
- Reports: the finisher gets the job with their own time; also show time spent on jobs a person started but didn't finish.
- More than one paused job: yes. Starting another pauses the current one by itself, and the clock keeps running.
- After a handover, the new person's time starts when they tap Start.
- Marking a car Sold asks before sending the Groom job, with a Done by time.
- "Already groomed" is for managers only.
- The car panel, notes and photos fix (slice 2b) is in Phase 38, not Phase 37.

## Question for Karlos, at the start of the session
Split this in two: slices 1 to 3 as Phase 38, the rest as Phase 39? (Suggested: yes.)

## Left out
Phone apps (Android first, then iPhone) are their own phase. Also out: free gaps between sections, Calendar blocks for
past days, feedback replies by email, and retiring the old `groomers-bay.vercel.app` address.
