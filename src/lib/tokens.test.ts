/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import tokens from '../../docs/brand/tokens.json'

// Read as a file: vitest turns a CSS import (even ?raw) into an empty string.
const css = readFileSync(new URL('../index.css', import.meta.url), 'utf8')

/** Every custom property in index.css, split by theme: blocks whose selector names data-theme='dark' are dark, the rest light. */
const read = () => {
  const light: Record<string, string> = {}
  const dark: Record<string, string> = {}
  for (const [, selector, body] of css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const into = selector.includes("data-theme='dark'") ? dark : light
    for (const [, name, value] of body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) into[name] = value.trim().toLowerCase()
  }
  return { light, dark }
}

describe('docs/brand/tokens.json matches src/index.css', () => {
  const { light, dark } = read()
  // Brand colours are --color-<name>; the yard map's lot colours are --<name>.
  const prop = (name: string, theme: Record<string, string>) => theme[`--color-${name}`] ?? theme[`--${name}`]

  for (const { name, value } of tokens.color.tokens) {
    it(`colour ${name}`, () => {
      expect(prop(name, light)).toBe(value.light.toLowerCase())
      // Dark falls back to the light value when the dark block does not override it.
      expect(prop(name, dark) ?? prop(name, light)).toBe(value.dark.toLowerCase())
    })
  }

  it('radius, font families and tap size', () => {
    for (const r of tokens.radius.tokens.filter((t) => t.name !== 'radius-pill')) expect(light[`--${r.name}`]).toBe(r.value)
    expect(tokens.radius.tokens.find((t) => t.name === 'radius-sm')?.value).toBe('4px')
    const family = (f: string) => f.toLowerCase().replaceAll('"', "'")
    for (const key of ['display', 'sans', 'mono'] as const) expect(light[`--font-${key}`]).toBe(family(tokens.type.families[key]))
    for (const size of tokens.size.tokens) expect(css).toContain(`min-height: ${size.value}`)
  })

  it('spacing steps sit on Tailwind's 4px unit, which index.css leaves alone', () => {
    expect(light['--spacing']).toBeUndefined()
    for (const { name, value } of tokens.spacing.tokens) expect(`${Number(name.replace('space-', '')) * 4}px`, name).toBe(value)
  })
})
