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
 * How much of a car's paint the map shows, in percent; the rest is the lot's own colour. One number for every paint, so no car
 * (a red one, say) shouts louder than another. The body stays opaque, so the wheels do not show through it.
 */
export const CAR_PAINT_MIX = 55
export const softPaint = (fill: string) => `color-mix(in srgb, ${fill} ${CAR_PAINT_MIX}%, var(--lot-slab))`
