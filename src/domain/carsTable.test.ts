import { describe, expect, it } from 'vitest'
import { CAR_COLUMNS, canSortBy, columnsProblem, nextSort, shownColumns, sortCars, toggleColumn, type SortContext } from './carsTable.ts'
import type { Car } from './types.ts'

const car = (rego: string, more: Partial<Car> = {}): Car => ({ rego, make: 'Toyota', colour: 'White', yardId: null, slot: null, status: 'needs_groom', ...more })
const yards = [
  { id: 'a', name: 'A' },
  { id: 'b', name: 'B' },
]
const ctx = (notes: [string, string][] = []): SortContext => ({ yards, tasks: [], notes: new Map(notes) })
const order = (cars: Car[], column: Parameters<typeof nextSort>[1], dir: 'asc' | 'desc', c = ctx()) => sortCars(cars, { column, dir }, c).map((x) => x.rego)

describe('the Cars page columns', () => {
  it('refuse a choice the database would, in its words', () => {
    expect(columnsProblem([])).toBe('Pick at least one column.')
    expect(columnsProblem(['rego', 'size'])).toBe("That column isn't on the Cars page.")
    expect(columnsProblem(['rego', 'rego'])).toBe('Each column can be picked once.')
    expect(columnsProblem([...CAR_COLUMNS])).toBeNull()
  })

  it('draw in page order, all of them when nothing is saved, and keep the last one on', () => {
    expect(shownColumns(null)).toEqual([...CAR_COLUMNS])
    expect(shownColumns(['where', 'rego'])).toEqual(['rego', 'where'])
    expect(toggleColumn(['rego', 'where'], 'status')).toEqual(['rego', 'status', 'where'])
    expect(toggleColumn(['rego', 'where'], 'where')).toEqual(['rego'])
    expect(toggleColumn(['rego'], 'rego')).toEqual(['rego'])
  })
})

describe('sorting the Cars page', () => {
  it('sorts by rego and reverses, with stock cars (no rego) last either way', () => {
    const cars = [car('GBB2'), car('40217', { registered: false, stockNo: '40217' }), car('GBA1')]
    expect(order(cars, 'rego', 'asc')).toEqual(['GBA1', 'GBB2', '40217'])
    expect(order(cars, 'rego', 'desc')).toEqual(['GBB2', 'GBA1', '40217'])
  })

  it('sorts stock numbers numerically: a registered car keeps its remembered stock number, a stock car shows its key', () => {
    const cars = [car('GBA1', { stockNo: '9' }), car('40217', { registered: false, stockNo: '40217' }), car('GBA2'), car('GBA3', { stockNo: '100' })]
    expect(order(cars, 'stock', 'asc')).toEqual(['GBA1', 'GBA3', '40217', 'GBA2'])
    expect(order(cars, 'stock', 'desc')).toEqual(['40217', 'GBA3', 'GBA1', 'GBA2'])
  })

  it('sorts by where in map order, then bay (M1-2 before M1-10); a car not in a yard is last', () => {
    const cars = [car('C', { yardId: 'b', slot: 'M1-1' }), car('D'), car('B', { yardId: 'a', slot: 'M1-10' }), car('A', { yardId: 'a', slot: 'M1-2' })]
    expect(order(cars, 'where', 'asc')).toEqual(['A', 'B', 'C', 'D'])
    expect(order(cars, 'where', 'desc')).toEqual(['C', 'B', 'A', 'D'])
  })

  it('sorts by the status the Cars page shows: Ready first, a sold car by its stage (Phase 38); Unavailable is a flag in Notes, not a status', () => {
    const cars = [car('N'), car('S', { soldAt: '2026-12-01T00:00:00Z' }), car('R', { status: 'ready' }), car('U', { unavailable: true })]
    expect(order(cars, 'status', 'asc')).toEqual(['R', 'N', 'U', 'S'])
    expect(order(cars, 'status', 'desc')).toEqual(['S', 'N', 'U', 'R'])
  })

  it('sorts by last change, newest first by default, and by notes with blanks last', () => {
    const cars = [car('A', { changedAt: '2026-12-01T00:00:00Z' }), car('B', { changedAt: '2026-12-03T00:00:00Z' }), car('C')]
    expect(order(cars, 'changed', nextSort(null, 'changed')!.dir)).toEqual(['B', 'A', 'C'])
    expect(order(cars, 'notes', 'asc', ctx([['A', 'zebra'], ['B', 'apple']]))).toEqual(['B', 'A', 'C'])
  })

  it('has a Photo column that never sorts, in step with the list set_car_columns accepts (Phase 38)', () => {
    expect(CAR_COLUMNS).toEqual(['rego', 'stock', 'colour', 'model', 'body', 'status', 'notes', 'photo', 'where', 'changed'])
    expect(canSortBy('photo')).toBe(false)
    expect(nextSort(null, 'photo')).toBeNull()
    expect(nextSort({ column: 'rego', dir: 'desc' }, 'photo')).toEqual({ column: 'rego', dir: 'desc' })
  })

  it('a heading click sorts ascending, the same heading again reverses', () => {
    const first = nextSort(null, 'colour')
    expect(first).toEqual({ column: 'colour', dir: 'asc' })
    expect(nextSort(first, 'colour')).toEqual({ column: 'colour', dir: 'desc' })
    expect(nextSort(first, 'model')).toEqual({ column: 'model', dir: 'asc' })
  })

  it('keeps picked-up cars with the rest (the page shows them last)', () => {
    const cars = [car('B', { pickedUpAt: '2026-12-02T00:00:00Z' }), car('A')]
    expect(order(cars, 'rego', 'asc')).toEqual(['A', 'B'])
  })
})
