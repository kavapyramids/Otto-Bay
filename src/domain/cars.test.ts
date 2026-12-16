import { describe, expect, it } from 'vitest'
import { STATUS_LABEL, STATUS_ORDER, carsNeedingService, carLabel, readyAfterFinish, shownStatus, splitCars, yardGlance } from './cars.ts'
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
    expect(shownStatus(car({ soldAt: '2026-12-01T00:00:00Z' }), [])).toBe('sold_needs_groom')
    expect(shownStatus(car({ soldAt: '2026-12-01T00:00:00Z', status: 'needs_service' }), [])).toBe('needs_service')
    // A paused Groom job is waiting, so the car shows its own status (Phase 38).
    expect(shownStatus(car({ soldAt: '2026-12-01T00:00:00Z' }), [{ ...groom, status: 'queued', pausedAt: '2026-12-01T00:00:00Z' }])).toBe('sold_needs_groom')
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

describe('yardGlance (the Map page): the yard bars and the status counts', () => {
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

  it('counts every status in the one status order (Ready first), zeros kept, over every car including Not in a yard', () => {
    expect(glance.statuses.map((s) => s.status)).toEqual(STATUS_ORDER)
    expect(glance.statuses.reduce((n, s) => n + s.count, 0)).toBe(cars.length)
    expect(glance.statuses.find((s) => s.status === 'being_groomed')?.count).toBe(1)
    expect(glance.statuses.find((s) => s.status === 'ready')?.count).toBe(2)
    expect(glance.statuses.find((s) => s.status === 'being_filled')?.count).toBe(0)
  })

  it('calls the Unavailable flag Unavailable, never On hold', () => {
    expect(STATUS_LABEL.on_hold).toBe('Unavailable')
    expect(Object.values(STATUS_LABEL)).not.toContain('On hold')
  })

  it("counts each yard's used bays: only cars in one of its bays", () => {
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
