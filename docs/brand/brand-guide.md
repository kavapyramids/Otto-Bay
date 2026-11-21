# Groomers Bay

Groomers Bay is the task board and yard map for the people who keep a dealership's cars clean, moved and ready. It is built by KP Enterprise and runs first at Miles Toyota, Christchurch Central. The brand sits inside the Miles Toyota look: their red, their near-black and their clean greys. The type is our own, made for reading on a phone in a yard.

## Where it sits next to Miles Toyota

- **Colours are borrowed, the name is ours.** Groomers Bay uses the Miles Toyota palette (`red` #EB0A1E, `asphalt` #1D1D1B, greys) so it looks at home on their screens.
- **Never use the Toyota emblem, the Toyota wordmark or the Miles logo inside the Groomers Bay logo.** Those belong to Toyota and the Miles Group.
- The dealership appears as plain text, as the site the app is set up for: "Miles Toyota CBD" in the header next to the Groomers Bay logo, set in `small` and `ink-muted`.
- Toyota's site uses Proxima Nova, a paid font. We use Barlow, which has the same clean, slightly technical feel and is free to use.

## Logo

The mark is **a parking bay seen from above**: two side lines and a back line, open towards the aisle, with a shine in the middle. The bay is where the car sits; the shine is the groom.

| File | Use |
|---|---|
| `groomers-bay-logo.svg` | The main lockup: red mark, "Groomers" in ink, "Bay" in red. On white or `surface-alt`. |
| `groomers-bay-logo-reversed.svg` | All-white words with the red mark. On `asphalt` or photos. |
| `groomers-bay-mark.svg` | Red tile, white lines. App icon, favicon, small spaces. |
| `groomers-bay-mark-ink.svg` | `asphalt` tile, red shine. When red is already busy nearby (for example next to a red Busy banner). |

Rules:
- Keep clear space around the logo equal to half the mark's width.
- Smallest sizes: lockup 120px wide, mark 16px.
- Don't recolour, stretch, outline, add shadows, or set "Groomers Bay" in another font. The wordmark is Barlow Semi Condensed Bold, already outlined in the files.
- The mark's tile is the only place `radius-mark` is used.

## Colour

Red is loud, so it is used for a few things only: the mark, the main button on a screen, the Busy state and overdue times. Most of the screen is white, `surface-alt` and ink.

- **Status:** Free = `free` (green dot and word). Busy = `red`. Off = `ink-muted`. Always show the word as well as the colour.
- **Time warning on task cards** (time never changes the order; it only warms the card):

  | Time left | Card | Stripe and countdown |
  |---|---|---|
  | More than 60 min, or no time | `surface` | `ink-muted` |
  | 30 to 60 min | `soon-tint` | `soon` |
  | Under 30 min | `close-tint` | `close` |
  | Overdue | `overdue-tint` | `red-text` |

  The countdown is always written out ("Due in 25 min", "8 min overdue"), so the colour is never the only signal.
- **Form fields:** text boxes, drop-downs and text areas take a `field` border (3:1 on `surface`); cards and dividers keep `line`.
- **Text contrast:** body text is `ink` on `surface` or `surface-alt`. Red words use `red-text`, never `red`. White text only goes on `red`, `red-deep` or `asphalt`.

## Type

- **Barlow Semi Condensed** (`display`) for screen titles, the groomer's current task and big numbers. Condensed so a long task like "Move to storage yard" fits on a phone.
- **Barlow** (`sans`) for everything else.
- **IBM Plex Mono** (`mono`) for regos, times and countdowns, so characters line up and an O never looks like a 0. Regos are always upper case: `PLQ219`.
- All three load from Google Fonts.

## Shape and spacing

- Squared, practical shapes: `radius-sm` on buttons, inputs and rego plates, `radius-md` on cards, `radius-pill` on status and priority chips.
- Spacing steps of 4px. Cards use `space-4` padding; lists use `space-3` gaps.
- Borders, not shadows. Cards get a 1px `line` border. The groomer's current task can get a 4px left stripe in its urgency colour.

### Phase 9 patterns

- **Folded sections:** a `radius-md` box with a 1px `line` border, a Barlow Semi Condensed title, an optional count chip and a one-line summary shown while closed. A chevron turns when it opens. The summary row is at least 52px tall.
- **Today strip and job chart:** drawn in `ink` and `ink-muted`, never red. Done is solid, on the go is hatched, waiting is outlined, so the meaning never depends on colour. In the chart the wait is pale `ink-muted` and the job is `ink`, with a dashed `ink` Now line. Red stays for overdue and flags.
- **Bottom tab bar (phones):** a fixed bar with an icon over a word for each tab and a red line over the current one. **Send a job** floats above it as the one red button.
- **Slide-in panel:** Send a job and Edit open in a panel from the right on a laptop and up from the bottom on a phone, with a 1px `line` edge and no shadow, and it closes with Escape.

## Iconography

Use lucide icons at 20px, stroke 2, coloured `ink` or `ink-muted`: `car`, `clock`, `flag`, `map-pin`, `check`, `user`. No emoji in the app.

## Voice

Groomers Bay talks like a good workmate on the yard: short, plain, and clear about who needs to do what by when.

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

**Pitch voice** (Eyad, for management): confident and specific, with numbers where we have them. Lead with the problem everyone recognises (five people ringing one groomer), then the fix, then the time saved.

## Not yet in this system

- No component library yet; the app's components will be added once Phase 2 builds them.
- The yard map style (bays, cars by paint colour) will be added with the map.
