import { STATUS_ORDER, carLabel, type ShownStatus } from './cars.ts'
import type { Car, Task, Yard } from './types.ts'

/** The Cars page's columns, in the order they are drawn (Phase 35). The same nine names the database accepts in set_car_columns. */
export const CAR_COLUMNS = ['rego', 'stock', 'colour', 'model', 'body', 'status', 'notes', 'where', 'changed'] as const
export type CarColumn = (typeof CAR_COLUMNS)[number]

export const COLUMN_LABEL: Record<CarColumn, string> = {
  rego: 'Rego',
  stock: 'Stock number',
  colour: 'Colour',
  model: 'Make and model',
  body: 'Body type',
  status: 'Status',
  notes: 'Notes',
  where: 'Where',
  changed: 'Last change',
}

const isColumn = (x: string): x is CarColumn => (CAR_COLUMNS as readonly string[]).includes(x)

/** A column choice the database would refuse, in its words (set_car_columns); null when it is fine. */
export function columnsProblem(cols: string[]): string | null {
  if (cols.length === 0) return 'Pick at least one column.'
  if (cols.some((c) => !isColumn(c))) return "That column isn't on the Cars page."
  if (new Set(cols).size !== cols.length) return 'Each column can be picked once.'
  return null
}

/** What a person's saved choice means for drawing: no saved choice is every column; a saved one is drawn in page order, whatever order it was saved in. */
export const shownColumns = (saved: string[] | null | undefined): CarColumn[] => (saved ? CAR_COLUMNS.filter((c) => saved.includes(c)) : [...CAR_COLUMNS])

/** The new choice after one column is switched on or off. The last one can't be switched off (the page must keep one). */
export function toggleColumn(current: CarColumn[], column: CarColumn): CarColumn[] {
  if (!current.includes(column)) return CAR_COLUMNS.filter((c) => c === column || current.includes(c))
  return current.length === 1 ? current : current.filter((c) => c !== column)
}

export type SortDir = 'asc' | 'desc'
export interface CarSort {
  column: CarColumn
  dir: SortDir
}

/** What the sort needs to know besides the cars: the yards (map order), the jobs (Being groomed) and each car's newest note. */
export interface SortContext {
  yards: Yard[]
  tasks: Task[]
  notes: ReadonlyMap<string, string>
}

type Key = string | number | null

/** The Status column: Being groomed while a groom is under way, else the stored status. Sold and Unavailable are flags, shown in Notes, not statuses here. */
export const tableStatus = (car: Car, tasks: Task[]): ShownStatus =>
  tasks.some((t) => t.type === 'Groom car' && t.status === 'in_progress' && t.rego === car.rego) ? 'being_groomed' : car.status

/** One car's value for a column. Null is blank: blanks always sort last, whichever way the column runs. */
export function sortKey(car: Car, column: CarColumn, ctx: SortContext): Key {
  switch (column) {
    case 'rego':
      return car.registered === false ? null : car.rego
    case 'stock':
      return car.registered === false ? car.rego : car.stockNo || null
    case 'colour':
      return car.colour
    case 'model':
      return car.make
    case 'body':
      return car.bodyType ?? null
    case 'status':
      return STATUS_ORDER.indexOf(tableStatus(car, ctx.tasks))
    case 'notes':
      return ctx.notes.get(car.rego) ?? null
    case 'where': {
      const i = ctx.yards.findIndex((y) => y.id === car.yardId)
      return i < 0 || !car.slot ? null : `${String(i).padStart(3, '0')}|${car.slot}`
    }
    case 'changed':
      return car.changedAt ?? null
  }
}

const compareKeys = (a: Key, b: Key): number =>
  typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' })

/** The cars sorted by one column, ascending or descending; blanks last either way; ties keep the car label's order so the list never shuffles. */
export function sortCars(cars: Car[], sort: CarSort, ctx: SortContext): Car[] {
  const sign = sort.dir === 'asc' ? 1 : -1
  return cars
    .map((car) => ({ car, key: sortKey(car, sort.column, ctx) }))
    .sort((a, b) => {
      if (a.key === null || b.key === null) return a.key === b.key ? compareKeys(carLabel(a.car), carLabel(b.car)) : a.key === null ? 1 : -1
      return compareKeys(a.key, b.key) * sign || compareKeys(carLabel(a.car), carLabel(b.car))
    })
    .map((x) => x.car)
}

/** A heading click: a new column sorts ascending; the same column again reverses (Last change starts newest first). */
export function nextSort(current: CarSort | null, column: CarColumn): CarSort {
  if (current?.column === column) return { column, dir: current.dir === 'asc' ? 'desc' : 'asc' }
  return { column, dir: column === 'changed' ? 'desc' : 'asc' }
}
