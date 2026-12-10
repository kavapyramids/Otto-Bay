import { describe, expect, it } from 'vitest'
import { CAR_PAINT_MIX, PAINT, softPaint } from './paint.ts'

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

describe('paint colours', () => {
  it.each(Object.entries(PAINT))('%s: the rego on it reads at 4.5:1 or better', (_name, { fill, light }) => {
    expect(contrast(fill, light ? '#1d1d1b' : '#ffffff')).toBeGreaterThanOrEqual(4.5)
  })
})

const mix = (a: string, b: string) =>
  '#' + [1, 3, 5].map((i) => Math.round((parseInt(a.slice(i, i + 2), 16) * CAR_PAINT_MIX + parseInt(b.slice(i, i + 2), 16) * (100 - CAR_PAINT_MIX)) / 100).toString(16).padStart(2, '0')).join('')

describe('soft car paint on the map', () => {
  it.each(Object.entries(PAINT))('%s uses the one shared strength', (_name, { fill }) => {
    expect(softPaint(fill)).toBe(`color-mix(in srgb, ${fill} ${CAR_PAINT_MIX}%, var(--lot-slab))`)
  })

  // The two lots (index.css): the dark slab with a white outline for a dark paint, the pale slab with a dark outline.
  it.each([
    ['light mode', '#0e1b24', '#ffffff', '#1d1d1b'],
    ['dark mode', '#dce3e6', '#0e1b24', '#0e1b24'],
  ])('%s: every softened car still holds against the lot by its outline (3:1)', (_theme, slab, edgeOnDark, edgeOnLight) => {
    for (const { fill, light } of Object.values(PAINT)) expect(contrast(mix(fill, slab), light ? edgeOnLight : edgeOnDark)).toBeGreaterThanOrEqual(3)
  })
})
