# Handoff: Phase 18 (car icons)

**Status (1 Dec 2026): built and checked on branch `phase-18-car-icons`; not pushed, no PR yet, nothing live.** Karlos reviews and merges before anything is released. Loop rules: `loop-phases-12-19.md`.

## Goal
Like Uber's car pictures: show a small drawn icon of a car's body type, in its paint colour, wherever the car is shown.

**Done when:** every car shows a tinted icon of its body type on its job card, the Map car panel and the Ready list (and on the drawn bays, the bay list and search results).

## Decisions Karlos made
- **A guess plus a correction.** The app guesses the body type from the make and model text; staff can correct it on the car form, and a stored correction always wins.
- **Icons on the drawn bays**, which the advisor advised against (they are small). Kept as built after Karlos saw screenshots.
- **"Colour make" text on the Ready list** (for example "White Toyota RAV4"): the list now says it in words beside the icon.
- **Van and people mover stay two types.**
- **No paid pictures** (no Imagin.studio, CarsXE or VinAudit). Our own drawings only: free, no outside service, works offline.

## What was built

### The guess (`src/domain/bodyType.ts`)
- Six body types: `hatch`, `sedan`, `suv`, `ute`, `van`, `people_mover` (`BODY_TYPES`, `BODY_TYPE_LABEL`), plus a neutral shape `unknown` ("Not sure") for when the guess cannot tell. `CarShape` is a body type or `unknown`.
- `guessBodyType(make)` reads the one make-and-model text. Words are lower-cased, accents removed ("Mégane" is "megane"), split on anything that is not a letter or digit, and runs of up to three words are joined ("Land Cruiser", "Corolla Cross"), longest first and later words first ("Legacy Outback" is an Outback).
- Order: body words someone typed ("ute", "van", "sedan", "mpv") win over model names. Years are ignored unless a year is all there is ("2008 Toyota Corolla" is a Corolla, "Peugeot 2008" is a 2008). Model lists cover many makes; makes alone are never matched, because makes and models are each yard's own data. When a yard keeps getting the wrong icon, add the model or have staff correct the car.
- Guesses are remembered by text (up to 500, then cleared) because the map asks for every bay on every pan and zoom.
- `bodyTypeOf(car)` is the stored correction if there is one, else the guess. `src/lib/carIcon.ts` has `carIconName` ("White ute", "Silver SUV", "Red car" when not sure) and `CAR_ICON_ASPECT` (48 by 20).

### The database (`supabase/migrations/20261208000100_car_body_type.sql`)
- `public.cars.body_type text`, nullable, no default, constraint `cars_body_type_check` (`hatch`, `sedan`, `suv`, `ute`, `van`, `people_mover`). Null means "use the guess". Every existing car starts null.
- `save_car` gains an 8th argument `p_body_type text default 'keep'`. The 7-argument form is dropped so only one `save_car` exists (it takes its grants with it); the 8-argument form gets the same rights (signed-in staff; the function decides who: groomers and the admin). Everything else is unchanged from `20261203000100_admin_role.sql`.

| `p_body_type` | Effect on an existing car | Effect on a new car |
|---|---|---|
| left out (the default `'keep'`) | keeps the stored value | starts null (the guess) |
| explicit `null` | back to the guess (stored null) | null |
| one of the six values | stored | stored |
| anything else | refused, SQLSTATE 22023, "Pick a body type from the list." Nothing changes | refused |

- `'keep'` is reserved. It is accepted as an argument but never stored: mapped to null on insert, and the check constraint would refuse it anyway. An open tab on an older app still calls `save_car` by name without `p_body_type`, so it keeps whatever correction a car has.
- The app always sends the argument (`saveCarArgs` in `src/data/rows.ts`; one cast, because the generated type has no null for a defaulted argument). `toCar` reads the column and maps an unknown value, none, or a database from before this phase to null. The demo store (`demoStore.ts`) refuses a bad value with the same words and keeps null as "the guess".
- pgTAP: `supabase/tests/car_body_type.test.sql` (column, check, one `save_car`, grants, who may save, keep, null, bad value).

### The icon (`src/components/CarIcon.tsx`)
- A drawn side view, nose to the right, in a 48 by 20 box, filled with `paint(car.colour)` with an outline, window panes, wheels and a few detail lines. One clear cue per type: the hatch's sloped tail, the sedan's boot step, the SUV's height and big wheels, the ute's tray, the van's solid side, the people mover's glass and long nose. `unknown` has no windows, so "not sure" never looks like a claim about the car. It is wrapped in `memo`, so panning or zooming the map does not redraw every bay's icon. `data-shape` on the svg names the shape (the e2e tests find icons by it).
- **Where icons appear:** the job card (`TaskCard.tsx`), the Map car panel (beside "colour make", and a named icon beside the Edit or move heading), the Ready list (`pages/Yards.tsx`, with "colour make" in words), the bay list (`BayList.tsx`), rego search results (`RegoSearch.tsx`) and occupied bays on the drawn map (`BayMap.tsx`).
- **Where they do not:** the Calendar and the "For" picker (no car colour or make is shown there).
- **The car form** (`YardMap.tsx`) has a Body type select: "Auto (guessed: Ute)" (updates as the make is typed) or one of the six. Auto saves null.

### The drawn bays (`src/components/BayMap.tsx`)
- The icon is drawn in map units above the rego, so it zooms with the map and never covers the rego. It is drawn only when it would be at least 10 px tall on screen (`MIN_ICON_PX`): `ICON_MIN_SCALE = MIN_ICON_PX / BAY_ICON_H` (10 / 13) screen pixels per map unit, measured from the box width over the current view width. Below that the shapes blur into one smudge, so the bay shows just its colour and rego, and the icons appear as the map is zoomed in. Tests in `BayMap.test.tsx` use the real threshold.
- **Vertical bays:** icon and rego share one landscape frame that a vertical bay turns a quarter turn, which carries the status badge from the frame's top right corner to its bottom right. A vertical bay therefore mirrors the layout top to bottom (rego above the icon), so the last character of a long rego stays clear of the badge (`iconLayout`).
- Regos of 7 or 8 characters shrink slightly to fit a bay (`REGO_FIT`); a rego is 11 px otherwise.
- Cars are looked up once per render (a map keyed by yard and bay), not once per bay.

### Accessibility
- Icons beside "colour make" text are decorative (`aria-hidden`): the words already say it. The icon in the car form heading is named ("Silver SUV").
- A drawn bay stays one button. Its label now includes the colour and type: "GBA303, Black ute, row 1, bay 3, Ready"; the icon inside is decorative. The outline and text switch between dark and white by paint, so a black car still shows.
- The icon is never the only carrier of the colour or type: the words are always there too.

## Review findings and how each was resolved
- **An open tab on an older app wiped a stored correction.** Its 7-name `save_car` call would have reset the body type. Fixed with the `'keep'` default (`455bf69`), with pgTAP checks.
- **The guess was fooled by years and word order** ("2008 Toyota Corolla", "Legacy Outback", accents). Fixed (`2c7b261`): years ignored unless alone, later words preferred, accents read; guesses remembered.
- **Vertical bays put the rego under the status badge.** Fixed by mirroring the frame (`2fac030`), with real threshold tests and the cars looked up once.
- **Icons beside text were announced twice by a screen reader.** Made decorative where the words say it; the e2e tests now find icons by shape (`eb65975`).
- **Long regos ran out of the bay.** 7 and 8 character regos now shrink (`da907b4`).
- **Icon shapes were weak** (SUV, van, people mover, tails): redrawn (`1ec987d`).
- **A cast leaking through `saveCarArgs`**: narrowed to the one nullable argument (`359d449`).

## Known limits
- 8-character regos draw small on a bay (they shrink to fit 40 map units).
- **Adding a seventh body type needs care.** This release maps an unknown stored value to null (`toCar`), so an older tab would show the guess for it. The database constraint, `BODY_TYPES`, the demo store and `save_car`'s list all need the new word: release the database and app together and keep the lists in step.
- **`keep` must never become a type name:** `save_car` treats it as "leave it alone".
- The guess is a word list, not a lookup service: unusual models show the neutral shape ("Not sure") until a model is added or staff correct the car.
- Not seen on a real iPhone or with a screen reader.

## Checks (1 Dec 2026, this laptop, on the branch at `da907b4`)
- `npm run typecheck`: clean.
- `npm run lint`: 0 errors, the 2 known warnings in `src/state.tsx`.
- `npm run test`: 915 unit tests passed in 73 files, plus 7 of 7 in `scripts/create-admin.test.mjs`.
- `npm run build`: built (the known large-chunk warning).
- `npm run test:e2e`: 137 passed, 7 skipped (1.8 minutes).
- Database tests were **not** run by the docs worker. Last run on the branch by the builder (Supabase CLI 2.122.0): pgTAP 1264 in 7 files, claim race 3 of 3, storage proof 33 of 33.
- GitHub Actions has not run: nothing is pushed.

## Release steps (in this order, each with Karlos's OK, after the merge)
1. **Apply the migration `20261208000100_car_body_type.sql` FIRST**, through the Supabase MCP or CLI. The new app sends `p_body_type`, so deploying the app before the migration would break saving a car. Before applying, compare the text the database will receive with the repo file and stop if they differ. Fingerprint of the committed file (LF endings, pure ASCII, no carriage returns, computed from `git show HEAD:supabase/migrations/20261208000100_car_body_type.sql`): **MD5 `8ca616e50b086ad61e2933f30fbdbc2c`, 3871 bytes**. A Windows checkout with `core.autocrlf` on turns the working copy's line endings into CRLF and changes its MD5 and size, so compute the fingerprint from the committed text (`git show`), not from the file on disk. The migration sets `lock_timeout` to 5 seconds first; if it gives up on a lock, apply it again. Afterwards check that `cars.body_type` exists and is null for every car, that only one `public.save_car` exists (8 arguments), and that its execute right is for signed-in users only.
2. **Deploy `main` to production through the Vercel API** (see `CLAUDE.md`), then check `/`, `/office`, `/groomer` and `/yards` load on both addresses.
3. **Staff reload their open tabs.** An older tab keeps working (it keeps stored corrections) but shows no Body type field.
- No Edge Function changes; no secrets.

## Next
Karlos reviews the branch and the PR. Straight after Phase 18 Karlos approved building **in-app delete for job photos** (managers, general managers and the admin); there is none today (deferred since Phase 6). See `session-notes.md` for the queue.

## Phase 18 done (1 Dec 2026)
- PR #40 merged into `main` as `614cc63`. CI on the PR: `check` and `database` passed; the red `Vercel` check is the Hobby-plan block, not a build failure.
- Migration `20261208000100_car_body_type.sql` applied to live as version `20261130210459`. Fingerprint matched the committed file: MD5 `8ca616e50b086ad61e2933f30fbdbc2c`, 3871 bytes.
- Production deployment `dpl_FgVvu4KymZR8zn46zCwiUzUBUdcs` of `main` at `614cc63`, created 1 Dec 2026 through the Vercel API, state READY. It holds `ottobay.vercel.app` and `groomers-bay.vercel.app`; `/`, `/office` and `/groomer` return 200 on both. The served bundle changed from `index-BmEZoHaU.js` to `index-Bc5OLUJc.js` and contains the car icon code; the manifest is still Ottobay and the CSP header is present. The automatic deployment of the merge was BLOCKED as expected (Hobby plan). Previous production deployment: `dpl_6NXxZoheBKDD3jvgN7tsnpaREdTX`.
- CI on the merge commit: `check` passed first time. The `database` job first failed at `supabase start` (runner port 54322 already in use; no tests ran) and passed on one re-run with all steps green.
- Known limit: not yet seen with real cars on live, because the live board has none.
