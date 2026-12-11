/** Paint colours for the bay fill; text flips to dark on the light ones. */
export const PAINT: Record<string, { fill: string; light: boolean }> = {
  White: { fill: '#ffffff', light: true },
  Silver: { fill: '#c4c4c0', light: true },
  Grey: { fill: '#737370', light: false },
  Black: { fill: '#1d1d1b', light: false },
  Red: { fill: '#c8081a', light: false },
  Blue: { fill: '#1f4e9c', light: false },
}
export const paint = (colour: string) => PAINT[colour] ?? { fill: '#9a9a96', light: false }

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
