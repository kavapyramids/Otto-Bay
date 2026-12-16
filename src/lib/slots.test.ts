import { describe, expect, it } from 'vitest'
import { CARS, YARDS } from '../data/seed.ts'
import type { Slot } from '../domain/types.ts'
import { bayLabel, bayTitle, carPlace, moveQuestion, slotLabel } from './slots.ts'

describe('slotLabel', () => {
  it('spells out the slot codes from the v0.1.0 scheme', () => {
    expect(slotLabel('L-3')).toBe('fence, bay 3')
    expect(slotLabel('M1-2')).toBe('middle row 1, bay 2')
    expect(slotLabel('R2-4')).toBe('row 2, bay 4')
  })
})

describe('moveQuestion (Phase 37)', () => {
  const bay = (yardId: string, code: string, name?: string) => ({ yardId, code, name, x: 0, y: 0, vertical: true, sectionId: null }) as Slot
  const car = { ...CARS[0], rego: 'GBA202', yardId: 'moorhouse', slot: 'M1-2' }
  it('names the bays, and both yards only when the yard changes', () => {
    expect(moveQuestion(car, bay('moorhouse', 'R1-5'), YARDS, [])).toBe('Move GBA202 from M1-2 to R1-5?')
    expect(moveQuestion(car, bay('st-david', 'M1-2'), YARDS, [])).toBe('Move GBA202 from Moorhouse M1-2 to St David St M1-2?')
  })
  it("uses a bay's own name, and says where a car outside the yards is going", () => {
    expect(moveQuestion(car, bay('moorhouse', 'M1-3', 'Wash'), YARDS, [])).toBe('Move GBA202 from M1-2 to Wash (M1-3)?')
    expect(moveQuestion({ ...car, yardId: null, slot: null }, bay('st-david', 'M1-2'), YARDS, [])).toBe('Move GBA202 to St David St M1-2?')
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
