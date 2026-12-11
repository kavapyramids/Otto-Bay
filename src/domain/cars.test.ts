import { describe, expect, it } from 'vitest'
import { STAFF } from '../data/seed.ts'
import { bayCountLine, canMarkCleaned, carGroups, readyAfterFinish, shownStatus } from './cars.ts'
import { makeTask } from './fixtures.ts'
import { canSetCarStatus } from './permissions.ts'
import type { Car } from './types.ts'

const who = (id: string) => STAFF.find((s) => s.id === id)!
const car = (over: Partial<Car> = {}): Car => ({ rego: 'GBA202', make: 'Toyota Corolla', colour: 'Red', yardId: 'st-david', slot: 'M1-2', status: 'needs_groom', ...over })

describe('car status (handoff Phase 5, task 2)', () => {
  it('shows Being groomed while a Groom job for that rego is in progress, and the stored status otherwise', () => {
    const groom = makeTask({ rego: 'GBA202', status: 'in_progress' })
    expect(shownStatus(car(), [groom])).toBe('being_groomed')
    expect(shownStatus(car(), [{ ...groom, status: 'queued' }])).toBe('needs_groom')
    expect(shownStatus(car(), [{ ...groom, type: 'Move to storage yard' }])).toBe('needs_groom')
    expect(shownStatus(car({ status: 'ready' }), [{ ...groom, rego: 'GBA101' }])).toBe('ready')
  })

  it('finishing a Groom job makes the car Ready, unless it was flagged or the car is sold or already ready', () => {
    const done = makeTask({ rego: 'GBA202', status: 'done' })
    expect(readyAfterFinish(done, car())).toBe(true)
    expect(readyAfterFinish(done, car({ status: 'on_hold' }))).toBe(true)
    expect(readyAfterFinish({ ...done, flagged: true }, car())).toBe(false)
    expect(readyAfterFinish(done, car({ status: 'sold' }))).toBe(false)
    expect(readyAfterFinish(done, car({ status: 'ready' }))).toBe(false)
    expect(readyAfterFinish({ ...done, type: 'Airport pickup' }, car())).toBe(false)
    expect(readyAfterFinish(done, undefined)).toBe(false)
  })

  it('every role sets any status, as a groomer does (Karlos, 8 Dec 2026)', () => {
    for (const id of ['eyad', 'rj', 'tracy', 'rosie'])
      for (const status of ['needs_groom', 'ready', 'sold', 'on_hold'] as const) expect(canSetCarStatus(who(id), status)).toBe(true)
  })

  it('On hold stays until Eyad clears it: "Cleaned" shows for a car on hold or needing a groom, never for sold or ready', () => {
    expect(canMarkCleaned(car({ status: 'on_hold' }))).toBe(true)
    expect(canMarkCleaned(car({ status: 'needs_groom' }))).toBe(true)
    expect(canMarkCleaned(car({ status: 'ready' }))).toBe(false)
    expect(canMarkCleaned(car({ status: 'sold' }))).toBe(false)
    // Anyone may clear a car now, office staff too.
    expect(canSetCarStatus(who('eyad'), 'ready')).toBe(true)
    expect(canSetCarStatus(who('rosie'), 'ready')).toBe(true)
  })
})

describe('carGroups (the Map page list, Phase 31)', () => {
  const yards = [
    { id: 'st-david', name: 'St David St' },
    { id: 'moorhouse', name: 'Moorhouse' },
  ]
  const cars = [
    car({ rego: 'MOOR1', yardId: 'moorhouse', slot: 'M1-1', status: 'ready' }),
    car({ rego: 'MAIN10', slot: 'M1-10', status: 'ready' }),
    car({ rego: 'MAIN2', slot: 'M1-2', status: 'ready' }),
    car({ rego: 'LOOSE', yardId: null, slot: null, status: 'ready' }),
    car({ rego: 'DIRTY', slot: 'M1-3' }),
    car({ rego: 'SOLD', slot: 'M1-4', status: 'sold' }),
    car({ rego: 'HELD', yardId: null, slot: null, status: 'on_hold' }),
  ]
  const shape = (by: 'status' | 'location', tasks = [makeTask({ rego: 'NONE' })]) => carGroups(cars, tasks, yards, by).map((g) => [g.title, g.cars.map((c) => c.rego)])

  it('by status: Ready first, then the others in a fixed order, every car once (parked ones too), empty statuses left out', () => {
    expect(shape('status')).toEqual([
      ['Ready', ['MAIN2', 'MAIN10', 'MOOR1', 'LOOSE']],
      ['Needs groom', ['DIRTY']],
      ['Sold, awaiting pickup', ['SOLD']],
      ['On hold', ['HELD']],
    ])
  })

  it('by status: a Ready car being groomed again sits under Being groomed', () => {
    const groups = carGroups(cars, [makeTask({ rego: 'MAIN2', status: 'in_progress' })], yards, 'status')
    expect(groups.find((g) => g.id === 'being_groomed')?.cars.map((c) => c.rego)).toEqual(['MAIN2'])
    expect(groups.find((g) => g.id === 'ready')?.cars.map((c) => c.rego)).not.toContain('MAIN2')
  })

  it('by location: each yard in map order, then Not in a yard, every car once', () => {
    expect(shape('location')).toEqual([
      ['St David St', ['MAIN2', 'DIRTY', 'SOLD', 'MAIN10']],
      ['Moorhouse', ['MOOR1']],
      ['Not in a yard', ['LOOSE', 'HELD']],
    ])
    const all = carGroups(cars, [], yards, 'location').flatMap((g) => g.cars)
    expect(all).toHaveLength(cars.length)
  })

  it('by status: a car in a yard we do not know sorts after the cars in real yards', () => {
    const odd = car({ rego: 'ODD', yardId: 'gone', slot: 'M1-1', status: 'ready' })
    const got = carGroups([odd, ...cars], [], yards, 'status').find((g) => g.id === 'ready')!.cars.map((c) => c.rego)
    expect(got.slice(0, 3)).toEqual(['MAIN2', 'MAIN10', 'MOOR1'])
    expect(got.slice(3).sort()).toEqual(['LOOSE', 'ODD'])
  })
})

describe('bayCountLine (the count on the Map tab)', () => {
  const bay = (code: string) => ({ yardId: 'st-david', code, x: 0, y: 0, vertical: false, sectionId: null })
  const bays = [bay('M1-1'), bay('M1-2'), bay('M1-3')]
  it('counts bays, parked cars and free bays', () => {
    expect(bayCountLine(bays, [car({ slot: 'M1-2' })])).toBe('3 bays, 1 car, 2 free')
    expect(bayCountLine(bays, [car({ slot: 'M1-1' }), car({ rego: 'B', slot: 'M1-3' })])).toBe('3 bays, 2 cars, 1 free')
  })
  it('ignores cars that are not in one of these bays, and reads 1 bay and 0 free', () => {
    expect(bayCountLine([bay('M1-1')], [car({ slot: 'M1-1' }), car({ rego: 'B', slot: 'Z9' }), car({ rego: 'C', slot: null })])).toBe('1 bay, 1 car, 0 free')
    expect(bayCountLine([], [])).toBe('0 bays, 0 cars, 0 free')
  })
})
