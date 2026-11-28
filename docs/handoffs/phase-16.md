# Handoff: Phase 16 (car photos on notes, switched off)

**Status: in progress** on branch `phase-16-car-notes`, started 28 Nov 2026. Loop rules: `loop-phases-12-19.md`.

## Goal
When a groomer notes a dent or a scratch on a car, the app asks "Add a photo?" and the photo stays with that car's note, so it can go to the mechanic.

**Done when:** the whole feature is built and tested, and **switched off on live** until KP moves to Supabase Pro (the free plan has 1 GB of file storage).

## Decisions (Karlos, 26 Nov 2026)
- Photos are for notes (dents, scratches). **No number-plate reading.**
- Build the full foundation now; release later.

## Today
Groomers already add up to 3 photos when finishing or flagging a job (Phase 6: `TaskPhoto`, private storage, signed links, `PhotoThumbs`). Car changes take an optional note. Build on these.

## To settle at the start
- Where a car note lives (car history today) and a photo table for it; a storage folder per rego; the same upload limits and private links as job photos.
- The switch: a setting in `private.settings`, read through a function like `public.demo_mode()`, so it's turned on with one SQL statement.
- Resize on the phone before upload, and real thumbnails (Phase 11 M16).
- A "For the mechanic" flag, and who sees it.
