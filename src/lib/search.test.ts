import { describe, expect, it } from 'vitest'
import { CARS } from '../data/seed.ts'
import { makeTask } from '../domain/fixtures.ts'
import { findCars, openJob, tidyRego } from './search.ts'

const regos = (query: string) => findCars(CARS, query).map((c) => c.rego)

describe('rego search (handoff Phase 5, task 3)', () => {
  it('matches part of a rego, ignoring case, spaces and dashes', () => {
    expect(regos('gbb')).toEqual(['GBB404', 'GBB505', 'GBB616'])
    expect(regos('b 50')).toEqual(['GBB505'])
    expect(regos('gba-2')).toEqual(['GBA202'])
    expect(tidyRego(' gb a-1 ')).toBe('GBA1')
  })

  it('puts regos that start with the search first, then A to Z, and caps the list', () => {
    const cars = [...CARS, { ...CARS[0], rego: '606GBX' }]
    expect(findCars(cars, '606').map((c) => c.rego)).toEqual(['606GBX', 'GBC606'])
    expect(findCars(CARS, 'GB', 4)).toHaveLength(4)
  })

  it('finds a car by its stock number too, a stock car (key is the number) or a registered car that kept it (Phase 35)', () => {
    const stock = { ...CARS[0], rego: '40217', registered: false, stockNo: '40217' }
    const kept = { ...CARS[1], stockNo: '51234' }
    expect(findCars([...CARS, stock, kept], '4021').map((c) => c.rego)).toEqual(['40217'])
    expect(findCars([...CARS, stock, kept], 'stock 5123').map((c) => c.rego)).toEqual([])
    expect(findCars([...CARS, stock, kept], '5123').map((c) => c.rego)).toEqual([kept.rego])
  })

  it('finds nothing for an empty search or no match', () => {
    expect(regos('')).toEqual([])
    expect(regos(' - ')).toEqual([])
    expect(regos('ZZZ')).toEqual([])
  })

  it("finds the rego's open job: the one in progress first, else the next queued, never a finished one", () => {
    const queued = makeTask({ id: 'q', rego: 'GBA202' })
    const going = makeTask({ id: 'g', rego: 'GBA202', status: 'in_progress' })
    const done = makeTask({ id: 'd', rego: 'GBA202', status: 'done' })
    expect(openJob([queued, going, done], 'GBA202')?.id).toBe('g')
    expect(openJob([done, queued], 'GBA202')?.id).toBe('q')
    expect(openJob([done], 'GBA202')).toBeUndefined()
  })
})

describe('openJob and booked jobs (Phase 14)', () => {
  const NOW = new Date('2026-11-28T20:00:00Z') // 29 Nov, 9am at the yard
  it('ignores a job booked for a later day, offers it from its day', () => {
    const booked = makeTask({ id: 'b', rego: 'GBA202', scheduledFor: '2026-11-30' })
    expect(openJob([booked], 'GBA202', NOW)).toBeUndefined()
    expect(openJob([{ ...booked, scheduledFor: '2026-11-29' }], 'GBA202', NOW)?.id).toBe('b')
    expect(openJob([{ ...booked, scheduledFor: null }], 'GBA202', NOW)?.id).toBe('b')
  })
})
