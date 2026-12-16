import { TZDate } from '@date-fns/tz'
import { format } from 'date-fns'
import { YARD_TZ } from '../lib/time.ts'
import { tidyRego } from '../lib/search.ts'
import { carPlace } from '../lib/slots.ts'
import { sortCars, type SortContext } from './carsTable.ts'
import { canMarkGroomed } from './permissions.ts'
import type { Car, Slot, Staff, Task, Yard } from './types.ts'

const day = (iso: string) => format(new TZDate(iso, YARD_TZ), 'd MMM')

/** "15 Dec, 9:10 am": the Last change column. */
export const changedText = (iso: string | undefined): string => (iso ? format(new TZDate(iso, YARD_TZ), 'd MMM, h:mm aaa') : '')

/** The Where column: the bay in words, "Not in a yard", or "Picked up 5 Dec". */
export function whereText(car: Car, yards: Yard[], slots: Slot[]): string {
  if (car.pickedUpAt) return `Picked up ${day(car.pickedUpAt)}`
  return carPlace(car, yards, slots)
}

export interface NotesParts {
  /** The flags set on the car, in this order. */
  tags: ('Sold' | 'Unavailable')[]
  /** "Sold 12 Dec, waiting for pickup" before pickup, "Sold 3 Dec" after; null when not sold. */
  soldLine: string | null
  /** The newest car note, or null. */
  note: string | null
}

/** What the Notes column holds for one car (Phase 35, owner's decision 7 and Q7). */
export function notesParts(car: Car, note: string | undefined): NotesParts {
  const tags: NotesParts['tags'] = []
  if (car.soldAt) tags.push('Sold')
  if (car.unavailable) tags.push('Unavailable')
  const soldLine = car.soldAt ? `Sold ${day(car.soldAt)}${car.pickedUpAt ? '' : ', waiting for pickup'}` : null
  return { tags, soldLine, note: note?.trim() ? note.trim() : null }
}

/** The same cell as one line of words, for a screen reader's label and for tests. */
export const notesWords = (p: NotesParts): string => [...p.tags, p.soldLine, p.note].filter(Boolean).join('. ')

/** "9 cars, 2 sold and picked up". */
export function countLine(total: number, gone: number): string {
  return `${total} ${total === 1 ? 'car' : 'cars'}, ${gone} sold and picked up`
}

/** Where a click on the car's row goes: the Map, or its History when it has been picked up. */
export const carLink = (car: Car): string => (car.pickedUpAt ? `/history?rego=${encodeURIComponent(car.rego)}` : `/yards?car=${encodeURIComponent(car.rego)}`)

/** The first order: cars on a yard (or not in one), newest change first, then cars picked up, newest change first. */
export function defaultOrder(cars: Car[], gone: Car[], ctx: SortContext): Car[] {
  const newest = { column: 'changed', dir: 'desc' } as const
  return [...sortCars(cars, newest, ctx), ...sortCars(gone, newest, ctx)]
}

/** The search box: a rego or stock number, kept as typed letters and digits (the same match as the header's Find a rego). Empty keeps every car. */
export function matchesSearch(car: Car, query: string): boolean {
  const q = tidyRego(query)
  return !q || car.rego.includes(q) || !!car.stockNo?.includes(q)
}

/** Whether to offer Already groomed on a car (Phase 38): department managers and up, a car on the yard that still needs its groom and has no Groom job waiting. The database decides again. */
export function groomedOffered(car: Car, tasks: Task[], staff: Staff): boolean {
  const waiting = tasks.some((t) => t.rego === car.rego && t.type === 'Groom car' && (t.status === 'queued' || t.status === 'in_progress'))
  return canMarkGroomed(staff) && !car.pickedUpAt && car.status === 'needs_groom' && !waiting
}
