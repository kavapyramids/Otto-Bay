import { describe, expect, it } from 'vitest'
import { STATUS_ORDER, bayCountLine, carsNeedingService, carGroups, carLabel, readyAfterFinish, shownStatus, splitCars, yardGlance } from './cars.ts'
import { makeTask } from './fixtures.ts'
import type { Car } from './types.ts'

const car = (over: Partial<Car> = {}): Car => ({ rego: 'GBA202', make: 'Toyota Corolla', colour: 'Red', yardId: 'st-david', slot: 'M1-2', status: 'needs_groom', ...over })

describe('car status (handoff Phase 5, task 2)', () => {
  it('shows Being groomed while a Groom job for that rego is in progress, and the stored status otherwise', () => {
    const groom = makeTask({ rego: 'GBA202', status: 'in_progress' })
    expect(shownStatus(car(), [groom])).toBe('being_groomed')
    expect(shownStatus(car(), [{ ...groom, status: 'queued' }])).toBe('needs_groom')
    expect(shownStatus(car(), [{ ...groom, type: 'Move to storage yard' }])).toBe('needs_groom')
    expect(shownStatus(car({ status: 'ready' }), [{ ...groom, rego: 'GBA101' }])).toBe('ready')
  })

  it('shows the Sold and Unavailable flags as Sold and On hold on the map, Being groomed beating both (Phase 35)', () => {
    const groom = makeTask({ rego: 'GBA202', status: 'in_progress' })
    expect(shownStatus(car({ soldAt: '2026-12-01T00:00:00Z' }), [])).toBe('sold')
    expect(shownStatus(car({ unavailable: true }), [])).toBe('on_hold')
    expect(shownStatus(car({ soldAt: '2026-12-01T00:00:00Z', unavailable: true, status: 'ready' }), [])).toBe('sold')
    expect(shownStatus(car({ soldAt: '2026-12-01T00:00:00Z' }), [groom])).toBe('being_groomed')
  })

  it('finishing a Groom job makes the car Ready, sold or not, unless it was flagged, already ready or picked up (Phase 35)', () => {
    const done = makeTask({ rego: 'GBA202', status: 'done' })
    expect(readyAfterFinish(done, car())).toBe(true)
    expect(readyAfterFinish(done, car({ unavailable: true }))).toBe(true)
    expect(readyAfterFinish(done, car({ soldAt: '2026-12-01T00:00:00Z' }))).toBe(true)
    expect(readyAfterFinish(done, car({ pickedUpAt: '2026-12-02T00:00:00Z' }))).toBe(false)
    expect(readyAfterFinish({ ...done, flagged: true }, car())).toBe(false)
    expect(readyAfterFinish(done, car({ status: 'ready' }))).toBe(false)
    expect(readyAfterFinish({ ...done, type: 'Airport pickup' }, car())).toBe(false)
    expect(readyAfterFinish(done, undefined)).toBe(false)
  })

  it('shows what a job in progress is doing: Service, then Groom, then Move car (either car), then Fill tank (Phase 36)', () => {
    let n = 0
    const doing = (over: Parameters<typeof makeTask>[0]) => makeTask({ id: `j${n++}`, status: 'in_progress', rego: 'GBA202', ...over })
    expect(shownStatus(car(), [doing({ type: 'Fill tank', fuel: 'full' })])).toBe('being_filled')
    expect(shownStatus(car(), [doing({ type: 'Fill tank', fuel: 'full' }), doing({ type: 'Move car' })])).toBe('on_the_move')
    expect(shownStatus(car(), [doing({ type: 'Move car', rego: 'GHT219', backRego: 'GBA202' })])).toBe('on_the_move')
    expect(shownStatus(car(), [doing({ type: 'Move car' }), doing({ type: 'Groom car' })])).toBe('being_groomed')
    expect(shownStatus(car({ soldAt: '2026-12-01T00:00:00Z' }), [doing({ type: 'Groom car' }), doing({ type: 'Service', details: 'Oil' })])).toBe('being_serviced')
    expect(shownStatus(car({ status: 'needs_service' }), [doing({ type: 'Fill tank', status: 'queued' })])).toBe('needs_service')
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
    car({ rego: 'SOLD', slot: 'M1-4', soldAt: '2026-12-01T00:00:00Z' }),
    car({ rego: 'HELD', yardId: null, slot: null, unavailable: true }),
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

describe('yardGlance (the Map panel, Phase 32): its numbers agree with the lists and the line above the map', () => {
  const yards = [
    { id: 'st-david', name: 'St David St' },
    { id: 'moorhouse', name: 'Moorhouse' },
  ]
  const bay = (yardId: string, code: string) => ({ yardId, code, x: 0, y: 0, vertical: false, sectionId: null })
  const slots = [bay('st-david', 'M1-1'), bay('st-david', 'M1-2'), bay('st-david', 'M1-3'), bay('moorhouse', 'M1-1')]
  const cars = [
    car({ rego: 'A', slot: 'M1-1', status: 'ready' }),
    car({ rego: 'B', slot: 'M1-2' }),
    car({ rego: 'C', yardId: 'moorhouse', slot: 'M1-1', soldAt: '2026-12-01T00:00:00Z' }),
    car({ rego: 'D', yardId: null, slot: null, status: 'ready' }),
    car({ rego: 'E', yardId: 'gone', slot: 'M1-3', unavailable: true }),
    car({ rego: 'F', slot: 'Z9' }),
  ]
  const tasks = [makeTask({ rego: 'B', status: 'in_progress' })]
  const glance = yardGlance(cars, tasks, yards, slots)

  it("counts each status as the list By status does, in that list's order (Ready first)", () => {
    const byStatus = carGroups(cars, tasks, yards, 'status')
    expect(glance.statuses).toEqual(STATUS_ORDER.flatMap((s) => {
      const g = byStatus.find((x) => x.id === s)
      return g ? [{ status: s, count: g.cars.length }] : []
    }))
    expect(glance.statuses.reduce((n, s) => n + s.count, 0)).toBe(glance.cars)
    expect(glance.cars).toBe(cars.length)
  })

  it('counts not in a yard as the list By location does', () => {
    expect(glance.away).toBe(carGroups(cars, tasks, yards, 'location').find((g) => g.id === 'none')?.cars.length)
    expect(glance.away).toBe(2)
  })

  it("counts each yard's used bays as the line above the map does", () => {
    for (const y of glance.yards) {
      const bays = slots.filter((s) => s.yardId === y.id)
      expect(bayCountLine(bays, cars.filter((c) => c.yardId === y.id))).toBe(`${y.total} ${y.total === 1 ? 'bay' : 'bays'}, ${y.used} ${y.used === 1 ? 'car' : 'cars'}, ${y.total - y.used} free`)
    }
    expect(glance.yards).toEqual([
      { id: 'st-david', name: 'St David St', used: 2, total: 3 },
      { id: 'moorhouse', name: 'Moorhouse', used: 1, total: 1 },
    ])
  })
})

describe('carLabel (Phase 35)', () => {
  it('is the rego, or Stock and the number while the car has no rego', () => {
    expect(carLabel(car({ rego: 'GBA101' }))).toBe('GBA101')
    expect(carLabel(car({ rego: '40217', registered: true }))).toBe('40217')
    expect(carLabel(car({ rego: '40217', registered: false, stockNo: '40217' }))).toBe('Stock 40217')
  })
})

describe('splitCars (Phase 35)', () => {
  it('keeps cars on the board apart from the ones picked up in the last 30 days, and drops older picked-up ones', () => {
    const now = new Date('2026-12-22T00:00:00Z')
    const board = car({ rego: 'ON' })
    const recent = car({ rego: 'NEW', pickedUpAt: '2026-12-01T00:00:00Z' })
    const old = car({ rego: 'OLD', pickedUpAt: '2026-11-01T00:00:00Z' })
    expect(splitCars([board, recent, old], now)).toEqual({ cars: [board], goneCars: [recent] })
  })
})

describe('carsNeedingService (the office board, Phase 36)', () => {
  it('lists cars that show Needs service by rego, each with its open Service job', () => {
    const a = car({ rego: 'GBB1', status: 'needs_service' })
    const b = car({ rego: 'GBA1', status: 'needs_service' })
    const c = car({ rego: 'GBC1', status: 'ready' })
    const job = makeTask({ id: 'j', type: 'Service', rego: 'GBB1', details: 'Check engine light', team: 'service' })
    expect(carsNeedingService([a, b, c], [job])).toEqual([{ car: b, job: null }, { car: a, job }])
  })

  it('leaves out a car being serviced now, a cancelled job and a picked-up car', () => {
    const a = car({ rego: 'GBB1', status: 'needs_service' })
    const gone = car({ rego: 'GBD1', status: 'needs_service', pickedUpAt: '2026-12-01T00:00:00Z' })
    const going = makeTask({ id: 'j', type: 'Service', rego: 'GBB1', status: 'in_progress', team: 'service' })
    expect(carsNeedingService([a, gone], [going])).toEqual([])
    const cancelled = { ...going, status: 'cancelled' as const }
    expect(carsNeedingService([a], [cancelled])).toEqual([{ car: a, job: null }])
  })
})
