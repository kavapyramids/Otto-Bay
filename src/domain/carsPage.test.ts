import { describe, expect, it } from 'vitest'
import { carLink, changedText, countLine, defaultOrder, matchesSearch, notesParts, notesWords, whereText } from './carsPage.ts'
import type { Car } from './types.ts'

const car = (rego: string, more: Partial<Car> = {}): Car => ({ rego, make: 'Toyota', colour: 'White', yardId: null, slot: null, status: 'needs_groom', ...more })
const ctx = { yards: [], tasks: [], notes: new Map<string, string>() }

describe('the Cars page text', () => {
  it('says Sold with waiting for pickup before pickup, and only the date after', () => {
    const sold = { soldAt: '2026-12-12T00:00:00Z' }
    expect(notesParts(car('A', sold), undefined).soldLine).toBe('Sold 12 Dec, waiting for pickup')
    expect(notesParts(car('A', { ...sold, pickedUpAt: '2026-12-14T00:00:00Z' }), undefined).soldLine).toBe('Sold 12 Dec')
    expect(notesParts(car('A'), undefined).soldLine).toBeNull()
  })

  it('lists the tags then the sold line then the note', () => {
    const p = notesParts(car('A', { soldAt: '2026-12-12T00:00:00Z', unavailable: true }), '  Wash again. ')
    expect(p.tags).toEqual(['Sold', 'Unavailable'])
    expect(notesWords(p)).toBe('Sold. Unavailable. Sold 12 Dec, waiting for pickup. Wash again.')
  })

  it('writes Where, the count and the last change', () => {
    expect(whereText(car('A', { pickedUpAt: '2026-12-05T00:00:00Z' }), [], [])).toBe('Picked up 5 Dec')
    expect(whereText(car('A'), [], [])).toBe('Not in a yard')
    expect(countLine(9, 2)).toBe('9 cars, 2 sold and picked up')
    expect(countLine(1, 0)).toBe('1 car, 0 sold and picked up')
    expect(changedText('2026-12-15T09:10:00+13:00')).toBe('15 Dec, 9:10 am')
  })

  it('links a car to the Map, or to History once picked up', () => {
    expect(carLink(car('GBA101'))).toBe('/yards?car=GBA101')
    expect(carLink(car('GBA101', { pickedUpAt: '2026-12-05T00:00:00Z' }))).toBe('/history?rego=GBA101')
  })

  it('orders cars on a yard first (newest change first), then cars picked up', () => {
    const a = car('A', { changedAt: '2026-12-01T00:00:00Z' })
    const b = car('B', { changedAt: '2026-12-03T00:00:00Z' })
    const g = car('G', { changedAt: '2026-12-09T00:00:00Z', pickedUpAt: '2026-12-09T00:00:00Z' })
    expect(defaultOrder([a, b], [g], ctx).map((c) => c.rego)).toEqual(['B', 'A', 'G'])
  })

  it('searches rego and stock number, ignoring spaces and case', () => {
    expect(matchesSearch(car('GBA101', { stockNo: '40101' }), 'gba 1')).toBe(true)
    expect(matchesSearch(car('GBA101', { stockNo: '40101' }), '4010')).toBe(true)
    expect(matchesSearch(car('GBA101'), 'zz')).toBe(false)
    expect(matchesSearch(car('GBA101'), '')).toBe(true)
  })
})
