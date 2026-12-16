import { matchesSearch } from './carsPage.ts'
import { notInAYard, parkedCount, shownStatus, type ShownStatus } from './cars.ts'
import type { Car, Slot, Task, Yard } from './types.ts'
import { tidyRego } from '../lib/search.ts'

/** One location panel under the Map: a yard, or "Not in a yard" (`free` is null there, and for a yard with no bays: it has none to count). */
export interface Panel {
  id: string
  title: string
  /** Bays with no car in them, whatever the filter says. */
  free: number | null
  /** Does the yard have bays at all (false only for a yard drawn with none). */
  hasBays: boolean
  /** The cars to list: this location's cars that pass the status pick and the search, sorted by bay (M1-2 before M1-10). */
  cars: Car[]
  /** This location's cars before any filter, to tell "None." from "No cars." */
  total: number
}

/** The search is on: anything typed that holds a letter or digit. */
export const isSearching = (query: string): boolean => tidyRego(query) !== ''

/** Every car on the board matching the search (the Cars page's rule); none while nothing is typed. */
export const searchMatches = (cars: Car[], query: string): Car[] => (isSearching(query) ? cars.filter((c) => matchesSearch(c, query)) : [])

const byBay = (a: Car, b: Car) => (a.slot ?? '').localeCompare(b.slot ?? '', undefined, { numeric: true }) || a.rego.localeCompare(b.rego)

/**
 * The Map's panels: each yard in map order, then Not in a yard, always all of them. A car is listed once, under where it is, when
 * it has the picked status (if any) and matches the search (if any). Counts for the buttons come from yardGlance, not from here.
 */
export function locationPanels(cars: Car[], tasks: Task[], yards: Yard[], slots: Slot[], only: ShownStatus | null, query: string): Panel[] {
  const shown = (c: Car) => (!only || shownStatus(c, tasks) === only) && matchesSearch(c, query)
  const panel = (id: string, title: string, here: Car[], bays: Slot[] | null): Panel => ({
    id,
    title,
    free: bays && bays.length > 0 ? bays.length - parkedCount(bays, here) : null,
    hasBays: bays === null || bays.length > 0,
    cars: here.filter(shown).sort(byBay),
    total: here.length,
  })
  return [
    ...yards.map((y) => panel(y.id, y.name, cars.filter((c) => c.yardId === y.id), slots.filter((s) => s.yardId === y.id))),
    panel('none', 'Not in a yard', cars.filter((c) => notInAYard(c, yards)), null),
  ]
}
