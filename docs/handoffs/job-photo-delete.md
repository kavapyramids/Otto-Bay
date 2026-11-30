# Delete a job photo

## What it does
Tracy (manager), RJ (general manager) and the admin can delete a photo from a finished job. Open the photo from a job card, press **Delete photo**, then confirm. Groomers and sales see no delete control. The photo strip on a car's damage note is the same component but never gets this control, and damage-note photos behave as before.

Exact words:
- Button in the enlarged view: **Delete photo**
- Confirm step: "Delete this photo?" with **Keep it** and **Delete photo** (the button reads "Deleting…" while it works)
- After a good delete: the view closes, the thumbnail goes without a reload, and the message "Photo deleted." takes keyboard focus
- If the file stays in storage: "Photo deleted. The file couldn't be removed from storage." and a **Try removing the file again** button
- If the delete is refused or fails: the view closes and the usual error banner shows the words (`dbErrorWords`); the photo stays

## Where the pieces are
- Rule: `canDeleteTaskPhoto` in `src/domain/photos.ts` (manager, gm, admin; by role only).
- Data layer: `deleteTaskPhoto(staffId, path)` and `removeTaskPhotoFiles(paths)` on `DataStore` (`src/data/store.ts`). Supabase: calls `delete_task_photo`, then removes the returned path from the `job-photos` bucket. Demo: same role rule and refusal words, logs `photo_removed`.
- UI: `src/components/PhotoThumbs.tsx`. `PhotoThumbs` (job photos) passes a `removal` prop to `PhotoStrip` only to the three roles; the damage-note caller passes none.
- A refused file removal after a good row delete is handed back by path and never thrown, like `deleteCarNote`. Delete order is row first, file second, so a failure leaves an unlisted file only managers can remove, never a listed photo with no file.

## Database
Migration `20261209000000_task_photo_delete.sql` adds `public.delete_task_photo(p_path text) returns text` and the `photo_removed` log action.
- Only manager, gm and admin may call it. Refusals: `42501` with written words for the wrong role or not signed in; `P0001` "Unknown photo." for an unknown or already deleted photo.
- It deletes the `task_photos` row, writes a `photo_removed` history row (no push, no email) and returns the storage path. It does not delete the file; the storage policy lets the same roles remove it from `job-photos`.

**The migration must be applied to live before the app is deployed.** An app that calls a function the database doesn't have shows "Something went wrong. Try again." on every delete. Apply with Karlos's OK only, through the Supabase CLI or MCP.

## Test by hand (demo mode)
1. Sign in as Charlie, press I'm on it, then Finish, and add a photo.
2. Sign in as Rosie (or Charlie), open the photo from Done today: there is no delete control.
3. Sign in as Tracy, open Done today on Office, open the photo, press Delete photo, press Keep it (focus goes back to Delete photo), press Delete photo again, then Delete photo in the confirm.
4. The view closes, the thumbnail is gone, "Photo deleted." is announced, and the job's history shows "Tracy removed a photo from ...".
5. On live (after the migration): delete a test photo as Tracy and check it is gone from the job and the `job-photos` bucket.

## Checks
See the branch's last run: typecheck, lint, unit tests, build and Playwright all pass (`e2e/job-photo-delete.spec.ts`; unit tests in `src/domain/photos.test.ts`, `src/data/demoStore.taskPhotos.test.ts`, `src/data/supabaseStore.taskPhotos.test.ts`, `src/components/PhotoThumbs.delete.test.tsx`).
