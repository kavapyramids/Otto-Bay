/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import sql from '../../supabase/migrations/20261222000100_cars.sql?raw'
import { CAR_PAINT_MIX, PAINT, paint, setColourPaints, softIconPaint, softPaint } from './paint.ts'

// The lot colours as index.css sets them, the same way tokens.test.ts reads them (dark = blocks naming data-theme='dark').
const css = readFileSync(new URL('../index.css', import.meta.url), 'utf8')
const theme = (dark: boolean, family: string) => {
  const out: Record<string, string> = {}
  for (const [, selector, body] of css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g))
    if (selector.includes("data-theme='dark'") === dark) for (const [, name, value] of body.matchAll(new RegExp(`(--${family}-[\\w-]+)\\s*:\\s*(#[0-9a-f]{6})\\s*;`, 'gi'))) out[name] = value.toLowerCase()
  return out
}
const lot = (dark: boolean) => theme(dark, 'lot')
const color = (dark: boolean) => theme(dark, 'color')

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

const mix = (a: string, b: string) =>
  '#' + [1, 3, 5].map((i) => Math.round((parseInt(a.slice(i, i + 2), 16) * CAR_PAINT_MIX + parseInt(b.slice(i, i + 2), 16) * (100 - CAR_PAINT_MIX)) / 100).toString(16).padStart(2, '0')).join('')

describe('soft car paint on the map', () => {
  it('every paint is mixed at the one shared strength', () => {
    for (const { fill } of Object.values(PAINT)) {
      expect(softPaint(fill).match(/\d+%/g)).toEqual([`${CAR_PAINT_MIX}%`])
      expect(softPaint(fill)).toBe(`color-mix(in srgb, ${fill} ${CAR_PAINT_MIX}%, var(--lot-slab))`)
    }
  })

  // The rego is drawn in --lot-name with a --lot-slab halo (LotBays.tsx), so the letters sit on the halo; the softened body is behind that.
  it.each([
    ['light mode', false],
    ['dark mode', true],
  ])('%s: the rego reads on its halo (4.5:1), and is still a visible shape on every softened body (2.5:1)', (_theme, dark) => {
    const { '--lot-name': name, '--lot-slab': slab } = lot(dark)
    expect(contrast(name, slab)).toBeGreaterThanOrEqual(4.5)
    // At 46% the worst cases are about 3.8:1 (White, light) and 4.9:1 (Black, dark); the halo, not the body, carries the legibility.
    for (const { fill } of Object.values(PAINT)) expect(contrast(name, mix(fill, slab))).toBeGreaterThanOrEqual(2.5)
  })

  // The two lots (index.css): the dark slab with a white outline for a dark paint, the pale slab with a dark outline.
  it.each([
    ['light mode', '#0e1b24', '#ffffff', '#1d1d1b'],
    ['dark mode', '#dce3e6', '#0e1b24', '#0e1b24'],
  ])('%s: every softened car still holds against the lot by its outline (3:1)', (_theme, slab, edgeOnDark, edgeOnLight) => {
    // The tightest is Silver in light mode, 3.02:1 at 46%; 45% would fail it (2.93:1), which is why 46 is the floor.
    for (const { fill, light } of Object.values(PAINT)) expect(contrast(mix(fill, slab), light ? edgeOnLight : edgeOnDark)).toBeGreaterThanOrEqual(3)
  })
})

describe('soft car paint on the small icons', () => {
  it('is the same strength, mixed into --color-line (the card), never the lot', () => {
    for (const { fill } of Object.values(PAINT)) {
      expect(softIconPaint(fill)).toBe(`color-mix(in srgb, ${fill} ${CAR_PAINT_MIX}%, var(--color-line))`)
      expect(softIconPaint(fill)).not.toContain('--lot-')
    }
  })

  // The rest is the ink outline; the fill only has to be a tone of its own on the card. Worst cases are in the handoff.
  it.each([
    ['light mode', false],
    ['dark mode', true],
  ])('%s: no softened icon fill is the colour of the card (White in light, Black in dark are the closest), and a painted car is a clear tint', (_theme, dark) => {
    const { '--color-line': line, '--color-surface': card } = color(dark)
    for (const [name, { fill }] of Object.entries(PAINT)) {
      const shown = mix(fill, line)
      expect(contrast(shown, card), name).toBeGreaterThan(1.1)
    }
    // Red is a soft tint, not the raw colour: it stands out from the card less than raw red does.
    expect(contrast(mix(PAINT.Red.fill, line), card)).toBeLessThan(contrast(PAINT.Red.fill, card))
  })
})

describe('the 17 paints', () => {
  it("are the starting colours in the cars migration, in its order, so the app and the database list the same", () => {
    const listed = /insert into public\.colours \(name, paint\)\s+select v, v from unnest\(array\[([^\]]+)\]\) v;/.exec(sql)![1]
    expect([...listed.matchAll(/'([^']+)'/g)].map((m) => m[1])).toEqual(Object.keys(PAINT))
  })

  it('draw a starting colour with its own paint, a colour someone added with the paint it took, and anything else grey', () => {
    expect(paint('Pearl white')).toBe(PAINT['Pearl white'])
    expect(paint('Teal')).toEqual({ fill: '#9a9a96', light: false })
    setColourPaints([{ name: 'Teal', paint: 'Blue' }])
    expect(paint('Teal')).toBe(PAINT.Blue)
    setColourPaints([])
    expect(paint('Teal').fill).toBe('#9a9a96')
  })
})
