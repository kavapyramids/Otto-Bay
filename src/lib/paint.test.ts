import { describe, expect, it } from 'vitest'
import { PAINT } from './paint.ts'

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
