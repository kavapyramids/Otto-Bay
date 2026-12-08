import type { Car, CarStatus, Slot, Task, Yard } from './types.ts'

/**
 * Car status on the yard maps (Phase 5). Four statuses are stored; "Being groomed" is never stored, it's read
 * from the job in progress, so it can't go stale when a job is cancelled. Same rules as finish_task in the database.
 */
export type ShownStatus = CarStatus | 'being_groomed'

/** In the order the map key and the counts use. */
export const SHOWN_STATUSES: ShownStatus[] = ['needs_groom', 'being_groomed', 'ready', 'sold', 'on_hold']

export const STATUS_LABEL: Record<ShownStatus, string> = {
  needs_groom: 'Needs groom',
  being_groomed: 'Being groomed',
  ready: 'Ready',
  sold: 'Sold, awaiting pickup',
  on_hold: 'On hold',
}

const isGroom = (t: Task) => t.type === 'Groom car'

export function shownStatus(car: Car, tasks: Task[]): ShownStatus {
  const grooming = tasks.some((t) => isGroom(t) && t.status === 'in_progress' && t.rego === car.rego)
  return grooming ? 'being_groomed' : car.status
}

/** Finishing a Groom job makes the car Ready, unless the groomer flagged a problem or the car is sold (that matters more). */
export function readyAfterFinish(task: Task, car: Car | undefined): boolean {
  return isGroom(task) && !task.flagged && car !== undefined && car.status !== 'sold' && car.status !== 'ready'
}

export function yardCounts(cars: Car[], tasks: Task[], yardId: string): Record<ShownStatus, number> {
  const counts = Object.fromEntries(SHOWN_STATUSES.map((s) => [s, 0])) as Record<ShownStatus, number>
  for (const car of cars) if (car.yardId === yardId) counts[shownStatus(car, tasks)]++
  return counts
}

const COUNT_WORDS: Record<ShownStatus, (n: number) => string> = {
  ready: (n) => `${n} ready`,
  needs_groom: (n) => `${n} ${n === 1 ? 'needs' : 'need'} a groom`,
  being_groomed: (n) => `${n} being groomed`,
  sold: (n) => `${n} sold, awaiting pickup`,
  on_hold: (n) => `${n} on hold`,
}

/** "3 ready, 2 need a groom" for one yard. Ready leads, because that's what the office asks most. */
export function statusSummary(counts: Record<ShownStatus, number>): string {
  const order: ShownStatus[] = ['ready', 'needs_groom', 'being_groomed', 'sold', 'on_hold']
  const parts = order.filter((s) => counts[s] > 0).map((s) => COUNT_WORDS[s](counts[s]))
  return parts.length ? parts.join(', ') : 'No cars'
}

/** "22 bays, 7 cars, 15 free" for one yard's bays: only cars sitting in one of those bays count. */
export function bayCountLine(slots: Slot[], cars: Car[]): string {
  const codes = new Set(slots.map((s) => s.code))
  const parked = cars.filter((c) => c.slot !== null && codes.has(c.slot)).length
  const n = (count: number, one: string) => `${count} ${count === 1 ? one : `${one}s`}`
  return `${n(slots.length, 'bay')}, ${n(parked, 'car')}, ${slots.length - parked} free`
}

/**
 * A groomer's "Cleaned" button: a car on hold or needing a groom goes straight to Ready, without a job.
 * Who may press it is canSetCarStatus(staff, 'ready'): every role since 8 Dec 2026.
 */
export const canMarkCleaned = (car: Car): boolean => car.status === 'needs_groom' || car.status === 'on_hold'

/** The office's "Ready cars": yard by yard in map order, then by bay (M1-2 before M1-10), cars not in a yard last. */
export function readyCars(cars: Car[], tasks: Task[], yards: Yard[]): Car[] {
  const yardOrder = (c: Car) => (c.yardId === null ? yards.length : yards.findIndex((y) => y.id === c.yardId))
  return cars
    .filter((c) => shownStatus(c, tasks) === 'ready')
    .sort((a, b) => yardOrder(a) - yardOrder(b) || (a.slot ?? '').localeCompare(b.slot ?? '', undefined, { numeric: true }))
}

export const NOTE_MAX = 200

/**
 * A note on a car change: control characters (newlines too) become spaces, trimmed, blank is none, at most 200
 * characters. Same as private.clean_note in the database.
 */
export function cleanNote(note: string | undefined): string | null {
  const v = note?.replace(/\p{Cc}/gu, ' ').trim() || null
  if (v && v.length > NOTE_MAX) throw new Error(`A note can be up to ${NOTE_MAX} characters.`)
  return v
}
