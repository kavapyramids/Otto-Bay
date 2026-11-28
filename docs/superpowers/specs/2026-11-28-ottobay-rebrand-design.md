# Ottobay rebrand: design

Date: 28 Nov 2026. Status: approved by Karlos, 28 Nov 2026. Design canvas (private): https://claude.ai/artifact/YSFvNsmKRCmnEorNVC9ga5

## Why

Groomers Bay was dressed in Miles Toyota's colours because Miles is the first site. It is KP's own product and has to sell to any dealership or storage yard, so it gets its own name and look. The new name is **Ottobay** (from "auto bay"). In the logo the two o's are the wheels and the t's are the body, so the word reads as a car.

## Goals

- A brand that belongs to no car maker or dealership and works on any yard.
- One teal brand colour that never gets mixed up with the time warnings (amber, orange, red) or with Free (green).
- A logo set that works from a 512px app icon down to a 16px browser tab.
- The app shows the new name, colours, type and logo everywhere a person sees them, in light and dark.
- The voice stays the same workmate on the yard, rewritten for any site rather than Miles.

## Non-goals

- No layout, feature or wording changes beyond the name and colours.
- No new web address yet. `groomers-bay.vercel.app`, the Vercel and Supabase projects, the GitHub repo, database names, old migrations and saved settings keys (`gb-...`) all stay until there is an Ottobay domain.
- No trademark or domain check in this work (business task, Karlos and Eyad).

## Anti-goals (this would be a failure even if it ships)

- Any text or control that drops below the current contrast (4.5:1 for text, 3:1 for borders and icons).
- Teal used for anything that means "problem". Errors, overdue times and flags must stay red.
- A long task title that no longer fits on a phone because the new font is wider.

## Decisions made

| Area | Decision |
|---|---|
| Name | Ottobay. The logo is all lower case ("ottobay"); in sentences it is "Ottobay". |
| Colour | Direction A, Polished teal (chosen 28 Nov). |
| Logo | Concept A, Window line (chosen 28 Nov): one stroke weight for the whole word, o's are wheels with a teal hub, one teal bar joins the two t's, "bay" in teal. |
| Small sizes | Below about 40px the "otto" car can't be read, so favicons and browser tabs use the **wheel**: one o with its hub on a teal tile. |
| Type | Outfit (headings, big numbers), Inter (everything else), JetBrains Mono (regos, times, countdowns). All from Google Fonts, which the site's security header already allows. |
| Voice | Same principles. Miles-only parts go; Eyad reviews the rewrite. |

## The one real change in meaning: brand and alarm split

Today `red` does two jobs: it is the brand (main buttons, the current tab, the picked bay) and the alarm (errors, overdue, flags, high priority, needs a groom, Busy). With a teal brand these split:

- **Teal (`brand`)**: main buttons, the current tab line, selected items, link hover, focus ring, the On a job / Busy state (being on a job is normal, not a problem).
- **Red (`alert`)**: error messages, overdue times and tints, flags, high priority chips, "needs a groom", alert numbers on Reports, destructive buttons.

Every current use of `red`, `red-deep` and `red-text` (about 45 in 23 files) is sorted into one of these two by that rule.

## Colour tokens

Token names drop the Miles colour names so a future change is a value swap. `asphalt` keeps its name.

| Token | Light | Dark | Job |
|---|---|---|---|
| `brand` | #0A7C86 | #3CC8C4 | Main buttons, current tab, selection |
| `brand-deep` | #075E66 | #6FE0DB | Pressed and hover on brand |
| `brand-text` | #075E66 | #6FE0DB | Teal words, links, focus ring |
| `on-brand` | #FFFFFF | #04262A | Text on `brand` (dark mode uses dark text) |
| `asphalt` | #0E1B24 | #1E2E37 | Alert pop-ups (white text), logo body. Lighter than the page in dark mode so pop-ups stand out, as now |
| `ink` | #0E1B24 | #EAF2F4 | Body text |
| `ink-muted` | #4A5A63 | #9DB0B8 | Secondary text |
| `surface` | #FFFFFF | #111D24 | Cards |
| `surface-alt` | #F3F6F7 | #0B141A | Page background |
| `line` | #D7E0E3 | #24343D | Card borders, dividers |
| `field` | #6B7C85 | #6F838C | Input borders |
| `free` | #29741B | #8BD46E | Free |
| `soon` / `soon-tint` | #8A5F00 / #FFF4D1 | #F5C542 / #332A07 | 30 to 60 min |
| `close` / `close-tint` | #A84300 / #FFE7D4 | #FF8A3D / #3B230F | Under 30 min |
| `alert` / `overdue-tint` | #C62828 / #FDE4E4 | #FF7A7A / #45161A | Errors, overdue, flags |

Contrast checked: white on `brand` 4.95, `brand-text` on white 7.49, `ink-muted` on `surface-alt` 6.59, `free` on white 5.6, `alert` on its tint 4.66, `field` on white 4.33; dark `on-brand` on `brand` 7.79, `ink-muted` 7.62, `alert` 6.79, `field` 4.33. Free moved from #2E7D1F to #29741B so it reads clearly on its pale card backgrounds.

The phone's top bar colour (`theme-color`) becomes #FFFFFF light and #111D24 dark, set in both `public/theme-init.js` and `src/lib/appearance.ts`, which must stay in step.

## Logo files (`public/brand/`)

| File | Use |
|---|---|
| `ottobay-logo.svg` | Ink letters, teal hubs, bar and "bay". On white or `surface-alt`. |
| `ottobay-logo-reversed.svg` | White letters, #3DD6D0 hubs, bar and "bay". On `asphalt` and in dark mode. |
| `ottobay-app-icon.svg` | "otto" in white on a teal tile, ink bar. Home screen icon. |
| `ottobay-wheel.svg` | The wheel on a teal tile. Favicon, browser tab. |
| PNGs | `ottobay-icon-192`, `ottobay-icon-512`, maskable 192 and 512 (art inside the safe middle 80%), `ottobay-apple-touch-icon` 180. New names, so PR 1 changes nothing in the app; PR 2 switches to them and removes the old files. |

Rules: clear space of one wheel's width around the logo; smallest logo 96px wide; never recolour, stretch, outline, add shadows or retype it. The files are drawn paths, not text.

## Voice

The workmate principles, examples table and NZ spelling stay. Changes:
- The Miles Toyota section becomes "Works for any yard": never name a car maker in the product; the site's own name (for example "Miles Toyota CBD") shows as plain text in the header, as it does now.
- Product name rules: "Ottobay" in sentences, never "OttoBay", "Otto Bay" or "OTTOBAY".
- The pitch voice paragraph moves to the private business docs (it is sales material).
- Eyad reviews the voice section before PR 1 is merged.

## What gets renamed (app PR)

Everything a person sees: page title, web app manifest name, header logo, error screen, sign-in screen, notifications (`public/sw.js`, `src/lib/notify.ts`), words in `src/lib/words.ts`, email wording in `supabase/functions/_shared/email.ts` and `alertRules.ts`, `CLAUDE.md`'s title and brand line, and the tests that check these. The email wording only goes live when the Edge Functions are redeployed, with Karlos's OK. The `EMAIL_FROM` secret's display name is Karlos's to change in Supabase. Old files in `public/brand/groomers-bay-*` are removed once nothing uses them.

## Approaches

1. **Two PRs (chosen 28 Nov).** PR 1 `Docs: Ottobay brand kit` (brand guide, `tokens.json`, logo and icon files, nothing in the app changes). PR 2 puts it into the app. Each review stays small, and the kit is approved before any screen changes.
2. **One PR.** Faster, but one large review that mixes design files with app code.

## Answers from Karlos (28 Nov)

1. Two PRs.
2. Busy / On a job is **teal** (`brand`), not red.
3. The rebrand goes **before Phase 14**. Phase 14 (calendar) is being drafted in another session; Karlos folds the rebrand into its handoff.

## Builder's calls

- `brand-tint` and `free-tint` are left out for now: nothing in the app uses a tinted brand or Free background yet. Add them when a screen needs one.
- No `favicon-32.png`: every browser the yard uses takes the SVG wheel. `public/favicon.svg` (the unused Vite logo) is removed.
- The PNG icons are made once from the SVGs with Playwright (already a dev dependency); the SVGs are the source.

## Left to the builder

- Sorting each `red` use into `brand` or `alert` by the rule above.
- Exact Outfit sizes so the groomer's current task still fits at 375px wide (Outfit is wider than Barlow Semi Condensed).
- PNG export method and the maskable icon padding.
- Updating `docs/brand/brand-guide.md` and `tokens.json` to match this doc.
