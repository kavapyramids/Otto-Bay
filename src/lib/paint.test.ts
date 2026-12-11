/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { CAR_PAINT_MIX, PAINT, softPaint } from './paint.ts'

// The lot colours as index.css sets them, the same way tokens.test.ts reads them (dark = blocks naming data-theme='dark').
const css = readFileSync(new URL('../index.css', import.meta.url), 'utf8')
const lot = (dark: boolean) => {
  const out: Record<string, string> = {}
  for (const [, selector, body] of css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g))
    if (selector.includes("data-theme='dark'") === dark) for (const [, name, value] of body.matchAll(/(--lot-[\w-]+)\s*:\s*(#[0-9a-f]{6})\s*;/gi)) out[name] = value.toLowerCase()
  return out
}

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
