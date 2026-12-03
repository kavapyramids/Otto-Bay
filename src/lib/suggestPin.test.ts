import { describe, expect, it } from 'vitest'
import { isWeakPin } from '../../supabase/functions/_shared/guard.ts'
import { suggestPin } from './suggestPin.ts'

describe('suggestPin', () => {
  it('gives 8 numbers that the weak-PIN rule takes', () => {
    for (let i = 0; i < 500; i++) {
      const pin = suggestPin()
      expect(pin).toMatch(/^[0-9]{8}$/)
      expect(isWeakPin(pin)).toBe(false)
    }
  })

  it('draws again past a weak one', () => {
    const draws = ['12345678', '19991225', '48261975']
    expect(suggestPin(() => draws.shift()!)).toBe('48261975')
    expect(draws).toEqual([])
  })
})
