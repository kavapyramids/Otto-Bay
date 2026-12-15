import { describe, expect, it } from 'vitest'
import { YARDS } from '../data/seed.ts'
import type { Slot } from '../domain/types.ts'
import { bayLabel, bayTitle, carPlace, slotLabel } from './slots.ts'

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

describe('bayLabel and bayTitle (Phase 28)', () => {
  it('an unnamed bay reads as before', () => {
    expect(bayLabel({ code: 'M1-2' })).toBe('middle row 1, bay 2')
    expect(bayLabel({ code: 'M1-2', name: '  ' }, true)).toBe('middle row 1, bay 2')
    expect(bayTitle({ code: 'M1-2' })).toBe('bay M1-2')
  })

  it('a named bay shows its name, with its code where the code helps', () => {
    expect(bayLabel({ code: 'M1-3', name: 'Wash' })).toBe('Wash')
    expect(bayLabel({ code: 'M1-3', name: ' Wash ' }, true)).toBe('Wash (M1-3)')
    expect(bayTitle({ code: 'M1-3', name: 'Wash' })).toBe('Wash (M1-3)')
  })

  it('carPlace uses the name when given the slots', () => {
    const slots: Slot[] = [{ yardId: 'moorhouse', code: 'R2-4', x: 0, y: 0, vertical: true, sectionId: null, name: 'Wash' }]
    expect(carPlace({ yardId: 'moorhouse', slot: 'R2-4' }, YARDS, slots)).toBe('Moorhouse, Wash (R2-4)')
    expect(carPlace({ yardId: 'moorhouse', slot: 'R2-4' }, YARDS)).toBe('Moorhouse, row 2, bay 4')
  })

  it('says where a car is that left the yard for another place', () => {
    expect(carPlace({ yardId: null, slot: null, awayNote: 'the panel shop' }, YARDS)).toBe('Away: the panel shop')
    expect(carPlace({ yardId: null, slot: null, awayNote: null }, YARDS)).toBe('Not in a yard')
  })
})
