import { describe, expect, it } from 'vitest'
import { formatSetupCode } from './setupCode.ts'

describe('formatSetupCode (what the setup code box shows as someone types)', () => {
  it('upper-cases and puts the hyphen in after four', () => {
    expect(formatSetupCode('k7qm3xwp')).toBe('K7QM-3XWP')
    expect(formatSetupCode('k7qm')).toBe('K7QM')
    expect(formatSetupCode('k7qm3')).toBe('K7QM-3')
  })

  it('takes spaces, a typed hyphen and stray marks, and keeps at most 8 symbols', () => {
    expect(formatSetupCode(' k7q m-3x wp ')).toBe('K7QM-3XWP')
    expect(formatSetupCode('K7QM-3XWP-9999')).toBe('K7QM-3XWP')
    expect(formatSetupCode('k7qm--3xwp!')).toBe('K7QM-3XWP')
  })

  it('shows what was typed, even a symbol a code never has, so the server can say it did not work', () => {
    expect(formatSetupCode('0o1il')).toBe('0O1I-L')
    expect(formatSetupCode('')).toBe('')
  })
})
