# Ottobay

Ottobay is the task board and yard map for the people who keep a dealership's cars clean, moved and ready. It is built by KP Enterprise. The name comes from "auto bay": in the logo the two o's are the wheels and the t's are the body, so the word reads as a car. The look is our own, teal on dark asphalt, so it belongs to no car maker and works on any yard.

## Works for any yard

- **Never name a car maker in the product** and never use a maker's or dealership's emblem, wordmark or logo inside the Ottobay logo.
- The header shows only the Ottobay logo, never the name of the site using it.
- **The name:** "Ottobay" in sentences. The logo is all lower case ("ottobay"). Never "OttoBay", "Otto Bay" or "OTTOBAY".

## Logo

The wordmark is drawn with one stroke weight. The o's are wheels with a teal hub, one teal bar joins the two t's like a window line, and "bay" is in teal.

| File | Use |
|---|---|
| `ottobay-logo.svg` | Ink letters, teal hubs, bar and "bay". On white or `surface-alt`. |
| `ottobay-logo-reversed.svg` | White letters, shine (#3DD6D0) hubs, bar and "bay". On `asphalt` and in dark mode. |
| `ottobay-app-icon.svg` | "otto" in white on a teal tile, ink bar. Home screen icon. |
| `ottobay-wheel.svg` | One wheel on a teal tile. Favicon and browser tab: below about 40px "otto" can't be read. |
| `ottobay-icon-192.png`, `ottobay-icon-512.png` | The app icon as PNG for the web app manifest. |
| `ottobay-icon-maskable-192.png`, `ottobay-icon-maskable-512.png` | Full-bleed teal, art inside the safe middle 80%, for Android's shaped icons. |
| `ottobay-apple-touch-icon.png` | 180px, square corners (iOS rounds it). |

Rules:
- In the app the wordmark is drawn inline (`src/components/Logo.tsx`, same paths, colours `--logo-ink` and `--logo-accent` in `src/index.css`, the two files' exact colours), so only one logo is ever fetched and it follows Light, Dark and Match my device. Keep it in step with the files above.
- Keep clear space around the logo equal to one wheel's width.
- Smallest sizes: wordmark 96px wide, wheel 16px.
- Don't recolour, stretch, outline, add shadows or retype it. The files are drawn paths, not text.

## Colour

Teal is the brand: the main button on a screen, the current tab, selected items, links and the focus ring. Red is kept for anything that means a problem. Teal never means a problem, and red never means "this is the brand". Most of the screen is white, `surface-alt` and ink.

| Token | Light | Dark | Job |
|---|---|---|---|
| `brand` | #0A7C86 | #3CC8C4 | Main buttons, current tab, selection |
| `brand-deep` | #075E66 | #6FE0DB | Hover and pressed on `brand` |
| `brand-text` | #075E66 | #6FE0DB | Teal words, link hover, focus ring |
| `on-brand` | #FFFFFF | #04262A | Text on `brand` and `brand-deep` (dark text in dark mode) |
| `asphalt` | #0E1B24 | #1E2E37 | Alert pop-ups (white text on it), logo letters |
| `ink` | #0E1B24 | #EAF2F4 | Body text and icons |
| `ink-muted` | #4A5A63 | #9DB0B8 | Secondary text |
| `surface` | #FFFFFF | #111D24 | Cards, header, the phone's top bar |
| `surface-alt` | #F3F6F7 | #0B141A | Page background, yard map ground |
| `line` | #D7E0E3 | #24343D | Card borders, dividers |
| `field` | #6B7C85 | #6F838C | Text box, drop-down and text area borders (3:1) |
| `free` | #29741B | #8BD46E | Free |
| `soon` / `soon-tint` | #8A5F00 / #FFF4D1 | #F5C542 / #332A07 | 30 to 60 minutes left |
| `close` / `close-tint` | #A84300 / #FFE7D4 | #FF8A3D / #3B230F | Under 30 minutes left |
| `alert` / `overdue-tint` | #C62828 / #FDE4E4 | #FF7A7A / #45161A | Errors, overdue, flags, high priority, needs a groom, destructive buttons |

Free is a leafy green so it never reads as teal.

**Priority chips.** High, Medium and Low show as a soft chip: `priority-high` (red) #F7C6C6 / #5C2227, `priority-medium` (orange) #FCD7B0 / #5A3512, `priority-low` (yellow) #FBE9A6 / #524410 (light / dark), with `ink` text, always with the word (the shared `PriorityChip`). The Office one-tap High, Medium and Low buttons wear the same tints; the picked one has a 2px `ink` line inside and bold words. Never green: green means free or ready. Text on them is at least 4.5:1 in both themes (`src/lib/tokens.test.ts` checks it).

**Inverted panel.** One working surface on a screen can sit on the page's opposite: dark in light mode, pale in dark mode, so it stands out (the Calendar's month grid; the yard map's ground is the same idea). Use it only for a block people work inside, one per screen. Cards, headings, buttons and side panels keep the normal theme. The tokens are the `panel-inverse` set:

| Token | Light | Dark | Job |
|---|---|---|---|
| `panel-inverse` | #0E1B24 | #DCE3E6 | The panel |
| `panel-inverse-ink` | #EAF2F4 | #0E1B24 | Main text on it |
| `panel-inverse-muted` | #9DB0B8 | #40525B | Column heads, dimmed days |
| `panel-inverse-line` | #5A6F7A | #6B7F89 | Borders (3:1) |
| `panel-inverse-accent` | #3CC8C4 | #075E66 | Selected fill, today ring, focus ring, markers |
| `panel-inverse-on-accent` | #04262A | #FFFFFF | Text on the accent |
| `panel-inverse-high` / `-medium` | #FF7A7A / #F5C542 | #BF2424 / #845B00 | Priority dots (low uses muted) and the Now panel's countdown text (at least 4.5:1 on the panel) |

Meaning is still never by colour alone: selection is a fill, today a thick ring, and the words stay in the labels. In forced-colours mode the selected day uses the system Highlight colours.

**Chart series (Phase 32).** Charts that split by groomer give each groomer a colour of their own, in board order: the first teal, the second violet, the third pink. A fourth groomer on, the admin's jobs and a hidden groomer's jobs share **Other**, a neutral grey (never a fourth hue). A colour follows the person, not their rank, so filtering to one groomer never repaints them. Text never wears a series colour: names and numbers stay in `ink` and `ink-muted` beside a swatch. Every chart has a legend with names and totals, direct labels where they fit, a hover title on each mark and a hidden table, so colour is never the only cue. Validated with the dataviz palette check (lightness, chroma, colour-blind separation, 3:1 against the surface) in both themes; Other is grey on purpose and leans on the 2px gap and the legend.

| Token | Light | Dark | Job |
|---|---|---|---|
| `series-1` | #00879B | #1FAAB0 | First groomer (teal) |
| `series-2` | #6A4CE2 | #9A85F2 | Second groomer (violet) |
| `series-3` | #C2407E | #E0609A | Third groomer (pink) |
| `series-other` | #7A8B94 | #6F838C | Other |
| `panel-inverse-series-1` / `-2` / `-3` / `-other` | #1FAAB0 / #9A85F2 / #E0609A / #7A8B94 | #00879B / #6A4CE2 / #C2407E / #6B7F89 | The same, on the inverted panel |

- **Status dots (people):** a filled 10px dot with its word beside it, never colour alone. Free = `free`, Busy = `alert`, On a break = `soon`, Off shift = `ink-muted`. Exception to "red means a problem", the owner's decision: red also marks a Busy person, always with the word "Busy". A waiting job never changes the dot; the waiting count stays as words. The words are at least 4.5:1 on `surface` (`src/lib/tokens.test.ts`). They show only on the Office lanes, the header name button, the Send a job For list and the Staff page.
- **Time warning on task cards** (time never changes the order; it only warms the card):

  | Time left | Card | Stripe and countdown |
  |---|---|---|
  | More than 60 min, or no time | `surface` | `ink-muted` |
  | 30 to 60 min | `soon-tint` | `soon` |
  | Under 30 min | `close-tint` | `close` |
  | Overdue | `overdue-tint` | `alert` |

  The countdown is always written out ("Due in 25 min", "8 min overdue"), so the colour is never the only signal.
- **Form fields:** text boxes, drop-downs and text areas take a `field` border; cards and dividers keep `line`.
- **Text contrast:** body text is `ink` on `surface` or `surface-alt`. Teal words use `brand-text`, never `brand`. Text on a teal button uses `on-brand`. White text only goes on `asphalt`.

## Yard map lots

The yard map is drawn on a lot that contrasts with the page, in the same drawing language both ways: slab with a little grain, worn painted bay lines, wheel stops, big painted bay numbers on free bays, cars seen from above in their own paint, softened to one shared strength (`CAR_PAINT_MIX`, 46%, the rest `lot-slab`; the small car icons on cards, lists, search and pickers use the same strength mixed into `--color-line` instead of the lot (`softIconPaint`), a light tint of the paint in Light and a soft tone in Dark, so they sit lighter on a card), with the rego on them in a halo, a status disc, a teal ring (with a halo) on the selected bay and a pin on a car with the signed-in groomer's open job.

- **Light mode shows the dark asphalt lot, dark mode shows the pale concrete lot.** The texture is decoration only (it is hidden in forced-colours mode); nothing on the map depends on it.
- The colours are `--lot-*` custom properties in `src/index.css`, switched by `data-theme` like the other tokens. They are map-only: never use them outside the map.

| Token | Dark lot (light mode) | Light lot (dark mode) | Used for |
|---|---|---|---|
| `lot-slab` | #0E1B24 | #DCE3E6 | The ground |
| `lot-line` | #6F838C | #4E606A | Painted lines, wheel stops (4.41:1 and 5.05:1) |
| `lot-label` | #9DB0B8 | #2F4049 | Bay numbers, row tags, arrows (7.77:1 and 8.29:1) |
| `lot-name` | #FFFFFF | #0E1B24 | Section names, keyboard focus ring (17.49:1 and 13.47:1) |
| `lot-select` | #3CC8C4 | #0A7C86 | Selected ring, Your job pin (8.54:1 and 3.81:1, with a halo) |
| `lot-halo` | #0E1B24 | #FFFFFF | Outline of the ring and pin |
| `lot-kerb` | #2F4450 | #B3C0C6 | Kerb line (decoration) |
| `lot-edge-on-dark` / `lot-edge-on-light` | #FFFFFF / #1D1D1B | #0E1B24 / #0E1B24 | Car outline on a dark / light paint |

A car's shape always holds against the lot by its paint or its outline (at least 3:1). The measured table for every pair is in `docs/handoffs/phase-25.md`.

## Type

- **Outfit** (`display`) for screen titles, the groomer's current task and big numbers. Round and open, like the logo.
- **Inter** (`sans`) for everything else.
- **JetBrains Mono** (`mono`) for regos, times and countdowns, so characters line up and an O never looks like a 0. Regos are always upper case: `PLQ219`.
- All three are served from the site itself (`public/fonts`, Latin subset, SIL Open Font Licence; see the README there). Nothing loads from Google.

## Shape and spacing

- Squared, practical shapes: `radius-sm` on buttons, inputs and rego plates, `radius-md` on cards, `radius-pill` on status and priority chips. Page-level cards and panels use `radius-lg` (12px), from Phase 32 (Reports first; the other pages follow as they are rebuilt).
- **Headings:** section headings are sentence case in Outfit ("How long a groom takes"), not small capitals. The old small-capitals `label` style goes as each page is rebuilt.
- Spacing steps of 4px. Cards use `space-4` padding; lists use `space-3` gaps.
- Borders, not shadows. Cards get a 1px `line` border. The groomer's current task can get a 4px left stripe in its urgency colour.

### Patterns

- **Folded sections:** a `radius-md` box with a 1px `line` border, an Outfit title, an optional count chip and a one-line summary shown while closed. A chevron turns when it opens. The summary row is at least 52px tall.
- **Reports (Phase 32):** one inverted panel holds the headline (jobs finished, the change on the period before in words, the groomers with their totals, the stacked columns). Small tiles beside it say a value and one line of change in words with an arrow; colour never says good or bad. One ring per screen (On time). Times are always averages, labelled "Average wait" and "Average job". Lines are 2px with 8px points and a gap, never a zero, where a day has no jobs; columns have 4px rounded ends and a 2px gap between stacked parts.
- **Today strip and job chart:** drawn in `ink` and `ink-muted`, never teal or red. Done is solid, on the go is hatched, waiting is outlined, so the meaning never depends on colour. In the chart the wait is pale `ink-muted` and the job is `ink`, with a dashed `ink` Now line. Red stays for overdue and flags.
- **Bottom tab bar (phones):** a fixed bar with an icon over a word for each tab and a teal line over the current one. **Send a job** floats above it as the one teal button.
- **Slide-in panel:** Send a job and Edit open in a panel from the right on a laptop and up from the bottom on a phone, with a 1px `line` edge and no shadow, and it closes with Escape.

## Iconography

Use lucide icons at 20px, stroke 2, coloured `ink` or `ink-muted`: `car`, `clock`, `flag`, `map-pin`, `check`, `user`. No emoji in the app.

## Voice

Ottobay talks like a good workmate on the yard: short, plain, and clear about who needs to do what by when.

**Principles**
1. **Say the job, not the system.** "Groom PLQ219 for a 3pm pickup", not "Task created successfully".
2. **Put the important part first.** Rego, what, when. Details after.
3. **Calm, not shouty.** Even overdue tasks are stated plainly: "8 min overdue". No exclamation marks, no capitals for emphasis.
4. **Respect the groomer's time.** The one-job lock is about fairness, so the wording is too: "Eyad is on a job. Add this to his queue, or sort it yourself?"
5. **Use yard words.** Rego, groom, yard, bay, pickup, drop-off. NZ spelling (colour, organise). No jargon like "assignee" or "ticket".
6. **No em dashes** in anything a customer or the dealership sees.

**Examples**

| Moment | Write | Avoid |
|---|---|---|
| Groomer is free | Eyad is free | Groomer status: AVAILABLE |
| Groomer is busy | Eyad is on: Groom PLQ219 | Resource currently occupied |
| Task sent | Sent to Eyad. It's next in his queue. | Task successfully submitted! |
| Busy prompt | Eyad is on a job. Add this to his queue, or sort it yourself? | Error: groomer unavailable |
| Finish dialog | Done. Anything to add? (optional) | Please provide completion feedback |
| Flag | Flag a problem, e.g. car not where the map says | Report issue |
| Empty queue | Nothing waiting. Nice. | No records found |
| Overdue | 8 min overdue | OVERDUE!!! |
