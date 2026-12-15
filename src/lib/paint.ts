/**
 * The 17 paints (Phase 35), the same names as the starting colours in public.colours (20261222000100_cars.sql). A colour
 * someone adds takes the closest of these. `light` picks the outline ink on the map; each paint passes paint.test.ts.
 */
export const PAINT: Record<string, { fill: string; light: boolean }> = {
  White: { fill: '#f2f4f5', light: true },
  'Pearl white': { fill: '#eeede6', light: true },
  Silver: { fill: '#b9c1c6', light: false },
  Grey: { fill: '#7d878d', light: false },
  Gunmetal: { fill: '#4a5359', light: false },
  Black: { fill: '#1c2226', light: false },
  Red: { fill: '#b3262a', light: false },
  Maroon: { fill: '#6e1f2a', light: false },
  Blue: { fill: '#2c5aa0', light: false },
  'Dark blue': { fill: '#1f3354', light: false },
  Green: { fill: '#2f6b45', light: false },
  Yellow: { fill: '#e2b92b', light: false },
  Orange: { fill: '#d7672a', light: false },
  Brown: { fill: '#6b4a33', light: false },
  Beige: { fill: '#cdbb97', light: false },
  Gold: { fill: '#b8973e', light: false },
  Purple: { fill: '#5b3f7a', light: false },
}

const UNKNOWN = { fill: '#9a9a96', light: false }

// ponytail: colours someone added, by name, set when the board loads (state.tsx). A module-level map keeps paint() a plain
// function for the map and the icons; the ceiling is one board per page, which is how the app runs.
let added: Record<string, string> = {}
export const setColourPaints = (colours: { name: string; paint: string }[]) => {
  added = Object.fromEntries(colours.map((c) => [c.name, c.paint]))
}

/** A colour's paint: a starting colour is its own paint, an added one takes the paint it was added with, anything else is grey. */
export const paint = (colour: string) => PAINT[colour] ?? PAINT[added[colour]] ?? UNKNOWN

/**
 * How much of a car's paint is shown, in percent; the rest is the colour it is mixed into. One strength for every paint and every
 * drawing of a car, so no car (a red one, say) shouts louder than another. The body stays opaque, so the wheels do not show through.
 * On the map the paint is mixed into the lot (`softPaint`, --lot-slab): 46 is the lowest strength at which every softened car still
 * meets 3:1 against its map outline (Silver in Light is the limit; paint.test.ts).
 * The small car icons on cards, lists, search and pickers sit on the page's own surface, so they mix into --color-line instead
 * (`softIconPaint`): a light tint of the same hue in Light, a matching soft tone in Dark, and White or Black never vanish into the
 * card (plain --color-surface would turn a White car white on a white card). The icon's ink outline carries the shape.
 */
export const CAR_PAINT_MIX = 46
export const softPaint = (fill: string, into = 'var(--lot-slab)') => `color-mix(in srgb, ${fill} ${CAR_PAINT_MIX}%, ${into})`
export const softIconPaint = (fill: string) => softPaint(fill, 'var(--color-line)')
