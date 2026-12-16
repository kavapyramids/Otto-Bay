# Phase 39: tidy-up, first-time guides, phones and tablets

Plan only. Split from Phase 38 on 17 Dec 2026 (NZ), with the slice numbers kept. Build it in a new session after Phase 38 is merged and live.

Read first: `CLAUDE.md`, this file, `session-notes.md`, then `phase-38.md` ("Build decisions" and "Phase 38 done"). Work as in `phase-38.md`, "How to work". Ask Karlos every question before the build starts.

## Slices, in build order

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
"Phase 39 done" note, session notes, `CHANGELOG.md`, read-only checks before live, and the rollback.

## Carried over from Phase 38
- The tour and the guide must match Phase 38's screens: pause, Resume, Can't finish, the car panel, and Already groomed.
- Slice 5 covers the handover note too: text-direction characters in the middle of a note are kept today.
- Check a handover alert on a real phone with slice 8.
- `FinishDialog.jobs.test.tsx` ("keeps Done off...") fails now and then in full runs. Make it steady.

## Answered (Karlos, 16 Dec 2026)
- Tour: first login only, plus the button in Profile settings.
- Delete nothing.
- Phones: their iPhone, and Android through the dev server. No app stores yet.
