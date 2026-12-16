import { describe, expect, it } from 'vitest'
import { makeTask } from './fixtures.ts'
import { isSearching, locationPanels, searchMatches } from './mapPanels.ts'
import { yardGlance } from './cars.ts'
import type { Car } from './types.ts'

const car = (over: Partial<Car> = {}): Car => ({ rego: 'GBA202', make: 'Toyota Corolla', colour: 'Red', yardId: 'st-david', slot: 'M1-2', status: 'needs_groom', ...over })
const yards = [
  { id: 'st-david', name: 'St David St' },
  { id: 'moorhouse', name: 'Moorhouse' },
]
const bay = (yardId: string, code: string) => ({ yardId, code, x: 0, y: 0, vertical: false, sectionId: null })
const slots = [bay('st-david', 'M1-2'), bay('st-david', 'M1-10'), bay('st-david', 'M1-3'), bay('moorhouse', 'M1-1')]
const cars = [
  car({ rego: 'MAIN10', slot: 'M1-10', status: 'ready' }),
  car({ rego: 'MAIN2', slot: 'M1-2', status: 'ready' }),
  car({ rego: 'MOOR1', yardId: 'moorhouse', slot: 'M1-1' }),
  car({ rego: 'LOOSE', yardId: null, slot: null, status: 'ready' }),
  car({ rego: '40217', registered: false, stockNo: '40217', yardId: null, slot: null, unavailable: true }),
  car({ rego: 'GONE', yardId: 'closed', slot: 'X1', soldAt: '2026-12-01T00:00:00Z' }),
]
const shape = (only: Parameters<typeof locationPanels>[4] = null, q = '', tasks = [makeTask({ rego: 'NONE' })]) =>
  locationPanels(cars, tasks, yards, slots, only, q).map((p) => [p.title, p.cars.map((c) => c.rego)])

describe('locationPanels (the Map page, Phase 37)', () => {
  it('has one panel per yard in map order and then Not in a yard, every car once, each sorted by bay (M1-2 before M1-10)', () => {
    expect(shape()).toEqual([
      ['St David St', ['MAIN2', 'MAIN10']],
      ['Moorhouse', ['MOOR1']],
      ['Not in a yard', ['40217', 'LOOSE', 'GONE']],
    ])
  })

  it('counts free bays whatever the filter says, and gives a yard with no bays no free count', () => {
    const open = locationPanels(cars, [], yards, slots, 'sold_needs_groom', '')
    expect(open.map((p) => p.free)).toEqual([1, 0, null])
    expect(open.map((p) => p.cars.length)).toEqual([0, 0, 1])
    expect(locationPanels([], [], yards, [], null, '').map((p) => [p.hasBays, p.free])).toEqual([[false, null], [false, null], [true, null]])
  })

  it('a picked status keeps only the cars showing it, a car being groomed counting as Being groomed, and keeps empty panels', () => {
    expect(shape('ready')).toEqual([['St David St', ['MAIN2', 'MAIN10']], ['Moorhouse', []], ['Not in a yard', ['LOOSE']]])
    expect(shape('being_groomed', '', [makeTask({ rego: 'MOOR1', status: 'in_progress' })])[1]).toEqual(['Moorhouse', ['MOOR1']])
    expect(shape('on_hold')[2]).toEqual(['Not in a yard', ['40217']])
  })

  it('search keeps matches by rego or stock number as typed, and works together with a status', () => {
    expect(shape(null, 'main')[0]).toEqual(['St David St', ['MAIN2', 'MAIN10']])
    expect(shape(null, ' 402 ')[2]).toEqual(['Not in a yard', ['40217']])
    expect(shape(null, 'MAIN1')[0]).toEqual(['St David St', ['MAIN10']])
    expect(shape('needs_groom', 'MAIN')[0]).toEqual(['St David St', []])
  })

  it('the status counts cover every car on the board and are the same whatever is picked', () => {
    const g = yardGlance(cars, [], yards, slots)
    expect(g.statuses.reduce((n, s) => n + s.count, 0)).toBe(cars.length)
    expect(g.statuses.map((s) => s.status)[0]).toBe('ready')
    expect(g.statuses.find((s) => s.status === 'on_hold')?.count).toBe(1)
  })
})

describe('searchMatches', () => {
  it('is empty while nothing is typed and otherwise every matching car, wherever it is', () => {
    expect(isSearching('  - ')).toBe(false)
    expect(searchMatches(cars, ' ')).toEqual([])
    expect(searchMatches(cars, 'gba')).toEqual([])
    expect(searchMatches(cars, 'loo').map((c) => c.rego)).toEqual(['LOOSE'])
    expect(searchMatches(cars, 'ma').map((c) => c.rego)).toEqual(['MAIN10', 'MAIN2'])
  })
})
