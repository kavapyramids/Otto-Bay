import { describe, expect, it } from 'vitest'
import { YARDS } from '../data/seed.ts'
import { carPlace, slotLabel } from './slots.ts'

describe('slotLabel', () => {
  it('spells out the slot codes from the v0.1.0 scheme', () => {
    expect(slotLabel('L-3')).toBe('fence, bay 3')
    expect(slotLabel('M1-2')).toBe('middle row 1, bay 2')
    expect(slotLabel('R2-4')).toBe('row 2, bay 4')
  })
})

describe('carPlace', () => {
  it('names the yard and the bay', () => {
    expect(carPlace({ yardId: 'moorhouse', slot: 'R2-4' }, YARDS)).toBe('Moorhouse, row 2, bay 4')
  })

  it('says when a car is not parked in a yard', () => {
    expect(carPlace({ yardId: null, slot: null }, YARDS)).toBe('Not in a yard')
  })
})
