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
 * How much of a car's paint is shown, in percent; the rest is the lot's own colour. One number for every paint, so no car (a red
 * one, say) shouts louder than another, and one function for every drawing of a car (the map's cars and the small car icons on
 * cards, lists, search and pickers), so a blue car is the same blue everywhere in a theme. The mix is always with --lot-slab (on
 * :root), also for an icon on a white card: consistent means the same resulting colour, and the icon's ink outline carries it on
 * its card. The body stays opaque, so the wheels do not show through it.
 * 46 is the lowest strength at which every softened car still meets 3:1 against its map outline (Silver in Light is the limit;
 * paint.test.ts); going lower needs the outline picked from the softened colour rather than the raw paint.
 */
export const CAR_PAINT_MIX = 46
export const softPaint = (fill: string) => `color-mix(in srgb, ${fill} ${CAR_PAINT_MIX}%, var(--lot-slab))`
