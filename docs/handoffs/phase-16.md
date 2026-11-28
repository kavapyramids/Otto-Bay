# Handoff: Phase 16 (damage notes with photos on cars, switched off)

**Status: built and reviewed locally on `phase-16-car-notes`; not pushed, no PR, nothing applied to live.** Started 28 Nov 2026. Loop rules: `loop-phases-12-19.md`, `loop-advisor-fable.md`. No "Phase 16 done" note yet: that is written after the PR is merged and the live steps are done.

## Goal
When a groomer sees a dent or a scratch on a car, they write a short damage note and add photos, so it can go to the mechanic and stays with that car.

**Done when:** the whole feature is built and tested, and **switched off on live** until KP moves to the paid Supabase plan (the free plan has 1 GB of file storage). It is on in demo mode, with photos kept in memory only.

## Karlos's decisions
**26 Nov 2026:**
- Photos are for notes (dents, scratches). **No number-plate reading.**
- Build the whole feature now, switched off until the paid plan.

**28 Nov 2026:**
- A **new damage note**, separate from the one-line note typed when a car is moved, added or removed.
- **Anyone signed in can add one.**
- **Off until the paid plan, and people see nothing while it is off** (no button, no section, no empty state).

## Advisor defaults (built; shown to Karlos, not yet explicitly confirmed)
- **One switch for notes and photos** (`private.settings.car_notes`), read through `public.car_notes_enabled()`.
- **200 characters** a note, the same limit as the car note, with the same cleaning (control characters and new lines become spaces, blank and invisible characters trimmed off both ends).
- **Up to 3 photos a note, added only by the note's author, within 15 minutes of writing it.** Nobody edits a note.
- **30 notes a person a yard day.**
- **Delete: managers, general managers and the admin**, which removes the note and its photos. No way to delete one photo, only the note.
- **Notes are keyed by rego** (the same key as the car and its history, not a foreign key), so a note stays with the car's history after the car leaves the yard and is there again if the rego comes back. **Caveat: a note follows the plate, not the vehicle.** If a plate is reused on a different car the old notes show on it.
- **Demo mode has the feature on**, with photos in memory only (a reload keeps the notes and loses the photos). The demo store mirrors the rules: 3 photos, 15 minutes, 30 notes and 20 photos a person a day. It has no "4 files in a folder" rule because it has no unlisted files.
- **Reset demo data leaves notes alone.** Demo mode is still on while the board holds real data, so a reset must never take a real damage record with it.
- **Not on Realtime** and no history row: the app loads a car's notes when the car opens and after each change.

## What was built
- **Damage notes section** (`src/components/CarNotes.tsx`) on the Map car panel and under a car's history (`src/pages/History.tsx`). For a rego no longer in the yard the section is read-only and hidden when empty. **Add a note** opens a form with the text box (live count, a hint "What and where, for example: dent on rear door. No customer names or phone numbers."), **Take a photo** (camera) and **Choose from gallery**. Photos are shrunk on the phone as they are picked, one at a time, with previews you can remove. Saving writes the note first and the photos after; if a photo fails the note stays, the failed photos are named, and **Retry photos** or **Skip** is offered. Managers, general managers and the admin see **Delete** with a confirmation step.
- **Rules and words** in `src/domain/carNotes.ts` (written test-first, same texts as the database). **Data layer:** the `DataStore` methods `carNotesEnabled`, `carNotesFor`, `addCarNote`, `addCarNotePhotos`, `carNotePhotoUrls`, `deleteCarNote` and `removeCarNoteFiles`, in the Supabase store and the demo store. `PhotoThumbs.tsx` gained a shared `PhotoStrip` (thumbnails and the full-size view for any list of paths) so notes reuse the job-photo viewer.
- **A refused upload reads in plain words.** Storage reports a refusal from the file guard as code `AccessDenied` with the guard's own message and no SQLSTATE, so `dbErrorWords` alone showed the generic "Something went wrong. Try again." The upload now uses `checkUpload` in `supabaseStore.ts`: an `AccessDenied` whose message is not Storage's own policy wording ("new row violates row-level security policy", "permission denied...") is shown as written, for example "That's 20 car note photos for today. You can add more tomorrow." Anything else stays the generic fallback. Proved against the real Storage API: the error object arrives as `StorageApiError`, status 400, `statusCode` "403", `code` "AccessDenied", with the guard's message unchanged.
- **Tests:** unit tests for the domain, both stores and the component; `e2e/car-notes.spec.ts` in demo mode; pgTAP in `supabase/tests/car_notes.test.sql` and `supabase/tests/car_note_file_guard.test.sql`; and a local proof against the real Storage API (`scripts/check-car-note-files.mjs`, local stack only).

## The two migrations
Both are plain ASCII with LF line endings. Not written to be run twice. MD5 and byte length are from `git show HEAD:<file>` at the final commit of this branch, so compare them with what the database receives before applying (see the live steps).

| Migration | MD5 | Bytes |
|---|---|---|
| `20261207000000_car_notes.sql` | `18f4c046cc8409624eab27cbfe7dd11b` | 14956 |
| `20261207000100_car_note_file_guard.sql` | `25d7be1ee7740094ccf81ecd4f8590ef` | 5776 |

**`20261207000000_car_notes.sql`** adds:
- `private.settings.car_notes` (boolean, **default false**: the switch), `private.car_notes_on()` (the switch is on **and** the file guard trigger is on `storage.objects`), `public.car_notes_enabled()` (for the app; null for anyone who is not signed-in staff) and `private.check_car_notes_on()` (makes every write refuse while off);
- `public.car_notes` and `public.car_note_photos` with row-level security on, no policies and no grants for signed-in or signed-out callers; the service role keeps select only. Reads go through `car_notes_for` only;
- the private bucket `car-note-photos` (JPEG only, **2 MB** at most) and its storage policies: staff read, the note's author uploads, managers delete. The upload policy checks the exact `<note id>/<random id>.jpg` name, live staff, the author, 15 minutes, 3 listed photos, a folder under 4 files and the caller under 20 files this yard day. There is no update policy, so a photo cannot be swapped;
- four functions for signed-in staff: `add_car_note`, `add_car_note_photo`, `delete_car_note` (returns every file in the note's folder, listed or not, and the app deletes whatever paths it is given) and `car_notes_for` (newest first, with the author's name, `mine`, and photo paths in a fixed order; nothing at all while off).

**`20261207000100_car_note_file_guard.sql`** adds `private.car_note_file_guard()` and the trigger `car_note_file_guard` (before insert or update on `storage.objects`). It needs the migration role to be allowed to create a trigger on `storage.objects`. See below.

## The file guard, and why it exists
The Storage service checks the upload policy **before** it writes a file, and then writes as the database superuser. A policy check on its own is therefore a first filter only: it can be raced (ten uploads at once all pass the count), and a **signed upload link** is checked once, when the link is made, so it can be used later after the note's window has closed, after the switch is turned off, after the login is turned off, or with an upsert over a listed photo. A copy or a move into a full folder is the same gap.

The trigger re-checks every rule **as the row is written**, under per-note and per-author locks: the exact file name, the switch, the author (read through `to_jsonb` so it works whether this Storage version has `owner` or `owner_id`), an active login, the window (20 minutes: the 15 the app gives plus 5 for a slow upload), the folder under 4 files and the author under 20 files this yard day. It also refuses any update that changes a row's identity, name, owner or version (so an upsert or a move cannot replace a listed photo). Its refusals are raised as 42501 with plain words.

**Proved locally against the real Storage API** with `scripts/check-car-note-files.mjs`: **6 of 7 bypass attempts got through without the guard and none with it** (the proof drops the guard for a moment, runs the attempts, and puts it back).

**The feature reports off unless both the switch is on and the guard trigger is present** (`private.car_notes_on()`). If the trigger is missing, `car_notes_enabled()` is false, every write refuses and `car_notes_for` returns nothing, whatever the switch says. So the feature cannot be turned on live without its guard.

## Limits
- **2 MB** a file (the bucket cap; the app sends 1600 pixel JPEGs, usually under 1 MB).
- **3 listed photos** a note, **4 files** in a note's folder (3 plus one retry for a failed listing), **20 files** a person a yard day.
- **15 minutes** after the note is written for the author to add photos (20 at the file guard).
- **30 notes** a person a yard day. **200 characters** a note.

## Known limits and accepted risks
- **A signed photo link works for an hour** for anyone who holds it (the same as job photos).
- **The bucket checks only the declared file type** (JPEG), not the file's contents.
- **No way to delete one photo**, only the whole note.
- **While the switch is off only the dashboard owner can remove a file**: the delete policy and every function refuse, so a file left in the bucket cannot be cleared from the app until the feature is on.
- **Closing the Map's car sheet mid-upload can lose a failed photo's retry:** the note is saved, but the failed photo's retry button goes with the sheet.
- **An author who has signed out can still use an upload link they made** within 20 minutes of writing the note (the guard checks the login is active, not that a session is live).
- **A note follows the plate, not the vehicle** (above).
- **The same write-time gap exists today for the live `job-photos` bucket and is NOT fixed here.** Job photos use the same policy-only shape, so a signed upload link, a race or an upsert can get past its limits in the same way. Fixing it is a separate, later piece of work that needs Karlos's OK. It would take: a trigger on `storage.objects` for `job-photos` like `car_note_file_guard` (checking the job, the groomer, the 3-photo cap, the daily cap and the update rule under the same kind of locks), a pgTAP file, a run of the same style of proof script against the job-photos flow (which `check-car-note-files.mjs` already runs before and after the guard to show car-note work leaves job photos unchanged), and one more live migration with its own privilege check and post-check.

## Reviews
Code, security and database reviews ran on the branch: **no critical issues**. The per-finding severity labels were not recorded in the repo, so this lists the fixes the branch history shows (commit titles in brackets), not a severity table; Karlos or the advisor can add the labels from the review reports.
- **The limits could be beaten at write time** (database and security). The upload policy is checked before the write, so a race, a signed upload link or an upsert got past them. **Fixed** with the file guard trigger, a 2 MB cap, a 4-file cap on a note's folder and a 20-files-a-day cap (`fc62e24`); the feature reports off without the guard.
- **Files left behind** (database). `delete_car_note` now returns every file in the note's folder, listed or not, and the app removes whatever paths it is given (`fc62e24`). A failed listing no longer blocks a retry because the folder allows one spare file.
- **App-side fixes** (`159d41c`): the section follows the car it is for (a stale car), failed photos are kept for a retry instead of being lost, the delete flow reports files that did not go instead of throwing, focus moves sensibly, and each photo is shrunk as it is picked. `deleteCarNote` returns `{ notRemoved }` and the app simply removes whichever paths the database named.
- **A refused upload read as "Something went wrong."** Fixed in the integration step (above).
- **A flaky unit test.** `CarNotes.test.tsx` pressed the second photo picker while the first photo was still being shrunk. The pickers are disabled while one is being read, so the second upload was silently skipped and the test timed out about one run in three (with or without `TZ=UTC`; 2 of 3 full UTC runs and 2 of 6 single-file runs failed before the fix, 0 of 8 single-file runs and 0 of 3 full UTC runs after). The app was right; the test now waits for the first photo's message.

## Checks (final commit of this branch)
- `npm run test`: **851 unit tests pass** (69 files). Also with `TZ=UTC` three times in a row: 851, 851, 851. (Before the test fix above, two of three UTC runs failed on the one photo-picker test; see Reviews.)
- `npm run typecheck`: clean. `npm run lint`: 0 errors, the 2 known warnings in `src/state.tsx`. `npm run build`: clean (the usual chunk-size notice).
- `npm run test:e2e`: **124 passed, 5 skipped, 1 failed**. The failure was a phone run in `e2e/calendar.spec.ts` (the Phase 14 spec, which fast-forwards a fake clock; the booked job did not show on the Office board after midnight). Re-running that spec alone gave one different phone failure (the "cancelled from the Calendar" test) and then two clean runs (9 passed each). Not caused by this phase's files and not investigated further; treat the Calendar spec as load-sensitive, in the same way as the car history spec in Phase 15. The car-notes spec passed in the full run.
- `supabase test db`: **1165 pgTAP checks pass** across 6 files, on the local stack (`car_notes.test.sql` and `car_note_file_guard.test.sql` are new).
- `node scripts/check-car-note-files.mjs` against the local stack: **29 passed, 0 failed**; without the guard 6 of 7 bypass attempts got through (a copy or a move into a full folder was stopped by the policies anyway). Afterwards the switch is off (`private.settings.car_notes` is false) and the guard trigger exists on `storage.objects`.

## Live steps for release
Each step needs Karlos's OK **by name**, in this order, after the PR is merged. An opus worker does each through the Supabase and Vercel connectors, never the CLIs. **No Edge Function changes in this phase.** Live data is real and demo mode is still on: never press "Reset demo data" and never run `check-live.mjs`.

1. **Read-only pre-check of live.**
   - Migration history ends at `feedback` (live version 20261128081627).
   - There is no `car-note-photos` bucket.
   - The private helpers exist (`private.caller`, `private.is_staff`, `private.yard_today`, `private.session_live`, `private.photo_upload_ok`).
   - Snapshot the three `job-photos` policies on `storage.objects` (their names and full definitions) so step 4 can prove they are unchanged.
   - Run `select has_table_privilege(current_user, 'storage.objects', 'TRIGGER')` **as the role that applies migrations through the connector**, and write down the answer.
   - No long-running transactions.
   Stop if anything differs.
2. **Apply `20261207000000_car_notes.sql`**, after comparing the MD5 and byte length of the text the database receives with the repo file (table above). Stop if they differ. Confirm the recorded version afterwards.
3. **Post-check:** the switch exists and is false (`select car_notes from private.settings`); `public.car_notes_enabled()` returns false; no grants on the two tables for signed-in or signed-out callers; the five functions execute for signed-in staff only; the bucket is private, JPEG only, 2 MB.
4. **Apply `20261207000100_car_note_file_guard.sql`** the same way (MD5 and byte length first), **only if the privilege check in step 1 was true.** **If it was false, do not apply it.** The feature then stays sealed even if the switch is turned on (`car_notes_on()` needs the trigger), which is safe but means it cannot be released. Options in that case: run the migration as a role that owns or may trigger `storage.objects` through the Supabase dashboard SQL editor with Karlos present, or ask Supabase support; do not grant anything to widen a role without Karlos's OK.
5. **Post-check:** the trigger `car_note_file_guard` exists on `storage.objects`; the three `job-photos` policies are **byte-identical** to the step 1 snapshot; `private.settings.car_notes` is still false; `car_notes_enabled()` is still false.
6. **Production deploy of `main`** through the Vercel API as `kavapyramids`, after the migrations (the new app expects the functions).
7. **Check** `/`, `/office`, `/groomer`, `/calendar`, `/feedback` and `/yards` load. With the switch off nobody sees any damage-notes section.
8. **Ask staff to reload open tabs.**

**Later and separately** (on the paid plan, with the guard on live, and with Karlos's OK by name): `update private.settings set car_notes = true;`. Never turn it on before step 4 is done and checked.

## Still open
- **Karlos's word on the advisor defaults** above, especially one switch for notes and photos and author-only photos for 15 minutes.
- **Whether to fix the `job-photos` write-time gap** (a separate piece of work, described above).
- **Not built from the first draft:** real small thumbnails (Phase 11 M16; thumbnails are the stored photo scaled down in the browser) and a "For the mechanic" flag (replaced by the separate damage note, which is the mechanic's list).
- **When to move to the paid Supabase plan** and turn the switch on.
