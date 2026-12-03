import { describe, expect, it } from 'vitest'
import { STAFF } from '../data/seed.ts'
import { bayCountLine, canMarkCleaned, cleanNote, readyAfterFinish, readyCars, shownStatus, statusSummary, yardCounts } from './cars.ts'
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

  it('counts each yard and says it in plain words, skipping zeros', () => {
    const cars = [
      car({ rego: 'A1', status: 'ready' }),
      car({ rego: 'A2', status: 'ready' }),
      car({ rego: 'A3', status: 'ready' }),
      car({ rego: 'A4' }),
      car({ rego: 'A5' }),
      car({ rego: 'A6', yardId: 'moorhouse', status: 'sold' }),
    ]
    const counts = yardCounts(cars, [], 'st-david')
    expect(counts).toMatchObject({ ready: 3, needs_groom: 2, sold: 0 })
    expect(statusSummary(counts)).toBe('3 ready, 2 need a groom')
    expect(statusSummary(yardCounts([car()], [makeTask({ rego: 'GBA202', status: 'in_progress' })], 'st-david'))).toBe('1 being groomed')
    expect(statusSummary(yardCounts([car({ status: 'on_hold' })], [], 'st-david'))).toBe('1 on hold')
    expect(statusSummary(yardCounts(cars, [], 'moorhouse'))).toBe('1 sold, awaiting pickup')
    expect(statusSummary(yardCounts([car()], [], 'st-david'))).toBe('1 needs a groom')
    expect(statusSummary(yardCounts([], [], 'st-david'))).toBe('No cars')
  })

  it('Eyad sets any status; office staff can only mark a car sold', () => {
    for (const status of ['needs_groom', 'ready', 'sold', 'on_hold'] as const) expect(canSetCarStatus(who('eyad'), status)).toBe(true)
    for (const id of ['rj', 'tracy', 'rosie']) {
      expect(canSetCarStatus(who(id), 'sold')).toBe(true)
      for (const status of ['needs_groom', 'ready', 'on_hold'] as const) expect(canSetCarStatus(who(id), status)).toBe(false)
    }
  })

  it('On hold stays until Eyad clears it: "Cleaned" shows for a car on hold or needing a groom, never for sold or ready', () => {
    expect(canMarkCleaned(car({ status: 'on_hold' }))).toBe(true)
    expect(canMarkCleaned(car({ status: 'needs_groom' }))).toBe(true)
    expect(canMarkCleaned(car({ status: 'ready' }))).toBe(false)
    expect(canMarkCleaned(car({ status: 'sold' }))).toBe(false)
    // Only the groomer clears a car: the office can't set Ready.
    expect(canSetCarStatus(who('eyad'), 'ready')).toBe(true)
    expect(canSetCarStatus(who('rosie'), 'ready')).toBe(false)
  })
})

describe('Ready cars for sales (Phase 6, review finding e)', () => {
  const yards = [
    { id: 'st-david', name: 'St David St' },
    { id: 'moorhouse', name: 'Moorhouse' },
  ]

  it('lists the cars that are Ready, yard by yard in map order, then by bay, with unparked ones last', () => {
    const cars = [
      car({ rego: 'MOOR1', yardId: 'moorhouse', slot: 'M1-1', status: 'ready' }),
      car({ rego: 'MAIN10', slot: 'M1-10', status: 'ready' }),
      car({ rego: 'MAIN2', slot: 'M1-2', status: 'ready' }),
      car({ rego: 'LOOSE', yardId: null, slot: null, status: 'ready' }),
      car({ rego: 'DIRTY', slot: 'M1-3' }),
      car({ rego: 'SOLD', slot: 'M1-4', status: 'sold' }),
    ]
    expect(readyCars(cars, [], yards).map((c) => c.rego)).toEqual(['MAIN2', 'MAIN10', 'MOOR1', 'LOOSE'])
  })

  it('leaves out a Ready car while it is being groomed again', () => {
    const cars = [car({ status: 'ready' })]
    expect(readyCars(cars, [makeTask({ rego: 'GBA202', status: 'in_progress' })], yards)).toEqual([])
  })
})

describe('cleanNote', () => {
  it('turns newlines and other control characters into spaces, then trims', () => {
    expect(cleanNote('\n Back from\tthe\r\npanel shop \u0000')).toBe('Back from the  panel shop')
  })

  it('treats a note of only control characters as none', () => {
    expect(cleanNote('\n\t')).toBeNull()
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
