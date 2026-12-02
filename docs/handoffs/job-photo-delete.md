# Delete a job photo

## What it does
Tracy (manager), RJ (general manager) and the admin can delete a photo from a finished job. Open the photo from a job card, press **Delete photo**, then confirm. Groomers and sales see no delete control. The photo strip on a car's damage note is the same component but never gets this control, and damage-note photos behave as before.

Exact words:
- Button in the enlarged view: **Delete photo**
- Confirm step: "Delete this photo?" with **Keep it** and **Delete photo** (the button reads "Deleting…" while it works)
- After a good delete: the view closes, the thumbnail goes without a reload, and the message "Photo deleted." takes keyboard focus
- If the file stays in storage: "Photo deleted. The file couldn't be removed from storage." and a **Try removing the file again** button
- If the delete works but the screen can't refresh: the usual "Saved, but the screen didn't refresh" banner, the photo message as above, and the retry still offered (the delete is never reported as failed)
- If the delete is refused or fails: the view closes and the usual error banner shows the words (`dbErrorWords`); the photo stays

## Where the pieces are
- Rule: `canDeleteTaskPhoto` in `src/domain/photos.ts` (manager, gm, admin; by role only).
- Data layer: `deleteTaskPhoto(staffId, path)` and `removeTaskPhotoFiles(paths)` on `DataStore` (`src/data/store.ts`). Supabase: calls `delete_task_photo`, then removes every path it returns (the photo's file and the job's leftovers) from the `job-photos` bucket in one call. Demo: same role rule and refusal words, logs `photo_removed`; demo files go with the photo, so it never has leftovers.
- UI: `src/components/PhotoThumbs.tsx`. `PhotoThumbs` (job photos) passes a `removal` prop to `PhotoStrip` only to the three roles; the damage-note caller passes none. The reload after the delete throws `SavedNotRefreshed` when it fails, like `refreshed()` in `supabaseStore.ts`, so `act` treats it as saved and the file retry is kept. The open photo is tracked by path, not position: if another device's change removes a different photo, the view stays on the one on screen (and the confirm deletes that one); if it removes the open photo, the view closes and the confirm is reset. The retry list keeps each path once.
- A refused file removal after a good row delete is handed back by path and never thrown, like `deleteCarNote`. Delete order is row first, file second, so a failure leaves an unlisted file only managers can remove, never a listed photo with no file.

## Database
Migration `20261209000000_task_photo_delete.sql` adds `public.delete_task_photo(p_path text) returns text[]` and the `photo_removed` log action.
- Only manager, gm and admin may call it. The role is checked before the photo is looked up, so a groomer gets the same `42501` "You are not allowed to do that." for a made-up path as for a real one. Other refusals: `42501` with written words when not signed in as live staff; `P0001` "Unknown photo." for an unknown or already deleted photo.
- It locks the job first (`for update`, as `add_task_photo` does, and the same order as a job delete in `reset_demo`), then deletes the `task_photos` row and writes a `photo_removed` history row (no push, no email). It does not delete files; the storage policy lets the same roles remove them from `job-photos`.
- **Return shape**, the same idea as `delete_car_note`: an array of file names in the `job-photos` bucket for the app to remove. The deleted photo's file is first. After it come that job's leftovers, oldest first: files in the job's folder (`<task id>/`) that are on no `task_photos` row and were created more than 5 minutes ago.
- **Why the leftover sweep:** if the row delete commits but the app's file removal never happens (network drop, tab closed), the file used to stay in the bucket on no row: any staff member could still list the folder and get a signed link, it counted toward the 6-file upload cap, and the groomer could list it on the job again with `add_task_photo`. Now every later delete on that job hands it back for removal, along with uploads whose `add_task_photo` failed.
- **The 5-minute age rule** keeps a groomer's upload that has not been listed yet out of the sweep: the app calls `add_task_photo` straight after the upload, and a retry uploads a new file rather than reusing an old one. The pgTAP file pins it: a file 4 minutes 59 seconds old is not returned, 5 minutes 1 second is, and a file the groomer has just uploaded is not.
- It reads only `storage.objects` rows in the `job-photos` bucket whose name starts with the job's id (a uuid, so no wildcard can sneak into the pattern). A file with the same name in another bucket, or in another job's folder, is never returned.
- Known limit: a leftover is swept only when someone deletes another photo on the same job. Until then the Try removing the file again button (same session) is the way to clear it.

**Apply the migration to live BEFORE the app is deployed.** An app that calls a function the database doesn't have shows "Something went wrong. Try again." on every delete. The migration is not applied anywhere but the local stack yet, and it is not written to run twice. Apply with Karlos's OK only, through the Supabase CLI or MCP, after checking its fingerprint (MD5 and byte length of the committed file) against the PR.

## Test by hand (demo mode)
1. Sign in as Charlie, press I'm on it, then Finish, and add a photo.
2. Sign in as Rosie (or Charlie), open the photo from Done today: there is no delete control.
3. Sign in as Tracy, open Done today on Office, open the photo, press Delete photo, press Keep it (focus goes back to Delete photo), press Delete photo again, then Delete photo in the confirm.
4. The view closes, the thumbnail is gone, "Photo deleted." is announced, and the job's history shows "Tracy removed a photo from ...".
5. On live (after the migration): delete a test photo as Tracy and check it is gone from the job and the `job-photos` bucket. To see the sweep, have a job with two photos, delete one so its file stays (for example close the tab straight after confirming), then delete the other: both files should be gone from the job's folder (a file uploaded in the last 5 minutes waits for a later delete).

## Checks
Last run on the branch (1 Dec 2026, after the review fixes): pgTAP 1311 in 8 files (`supabase test db` on the local stack), 947 unit tests in 76 files, 139 end-to-end passed with 7 skipped, typecheck, lint (the 2 known warnings in `src/state.tsx`) and build clean. Tests: `supabase/tests/task_photo_delete.test.sql`, `e2e/job-photo-delete.spec.ts`, `src/domain/photos.test.ts`, `src/data/demoStore.taskPhotos.test.ts`, `src/data/supabaseStore.taskPhotos.test.ts`, `src/components/PhotoThumbs.delete.test.tsx`.

## Job photo delete done (1 Dec 2026)
- PR #42 ("Job photos: managers can delete a photo") merged into `main` as `4253ebe` on 1 Dec 2026 (22:07 UTC, 2 Dec NZ time).
- Its migration `20261209000000_task_photo_delete.sql` was applied to live on 1 Dec 2026 before the merge (see `session-notes.md`). The app code reached production with the Phase 20 deployment, which is built from a `main` that contains this merge (see `phase-20.md`).
- Delete is still unproved with a real photo on live; test it as Tracy with a test photo (steps above).
