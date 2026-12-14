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

/** How many of these bays have a car in them: only cars sitting in one of those bays count. */
export function parkedCount(slots: Slot[], cars: Car[]): number {
  const codes = new Set(slots.map((s) => s.code))
  return cars.filter((c) => c.slot !== null && codes.has(c.slot)).length
}

/** "22 bays, 7 cars, 15 free" for one yard's bays: only cars sitting in one of those bays count. */
export function bayCountLine(slots: Slot[], cars: Car[]): string {
  const parked = parkedCount(slots, cars)
  const n = (count: number, one: string) => `${count} ${count === 1 ? one : `${one}s`}`
  return `${n(slots.length, 'bay')}, ${n(parked, 'car')}, ${slots.length - parked} free`
}

/**
 * A groomer's "Cleaned" button: a car on hold or needing a groom goes straight to Ready, without a job.
 * Who may press it is canSetCarStatus(staff, 'ready'): every role since 8 Dec 2026.
 */
export const canMarkCleaned = (car: Car): boolean => car.status === 'needs_groom' || car.status === 'on_hold'

/** The Map page's list by status: Ready first, because that is what the office asks most. */
export const STATUS_ORDER: ShownStatus[] = ['ready', 'needs_groom', 'being_groomed', 'sold', 'on_hold']

export type CarSort = 'status' | 'location'

/** No yard, or a yard we don't know: the "Not in a yard" list. */
const notInAYard = (c: Car, yards: Yard[]): boolean => c.yardId === null || !yards.some((y) => y.id === c.yardId)

export interface YardGlance {
  /** Each yard in map order: bays with a car in them (the same count as the line above the map), and all its bays. */
  yards: { id: string; name: string; used: number; total: number }[]
  /** Every car by status, in the list By status's order (Ready first), statuses with no cars left out (the same split as that list). */
  statuses: { status: ShownStatus; count: number }[]
  cars: number
  /** Cars not in a yard (the list By location's last section). */
  away: number
}

/** The Map panel's "Yard at a glance" (Phase 32), counted with the same rules as the lists below it and the line above the map. */
export function yardGlance(cars: Car[], tasks: Task[], yards: Yard[], slots: Slot[]): YardGlance {
  return {
    yards: yards.map((y) => {
      const bays = slots.filter((s) => s.yardId === y.id)
      return { id: y.id, name: y.name, used: parkedCount(bays, cars.filter((c) => c.yardId === y.id)), total: bays.length }
    }),
    statuses: STATUS_ORDER.map((status) => ({ status, count: cars.filter((c) => shownStatus(c, tasks) === status).length })).filter((s) => s.count > 0),
    cars: cars.length,
    away: cars.filter((c) => notInAYard(c, yards)).length,
  }
}

/**
 * The Map page's car list, every car once, in sections that have cars: by status (Ready first) or by location (each
 * yard in map order, then Not in a yard). Inside a section, yard by yard in map order, then by bay (M1-2 before M1-10).
 */
export function carGroups(cars: Car[], tasks: Task[], yards: Yard[], by: CarSort): { id: string; title: string; cars: Car[] }[] {
  const yardOrder = (c: Car) => {
    const i = yards.findIndex((y) => y.id === c.yardId)
    return i < 0 ? yards.length : i // no yard, or a yard we don't know: last
  }
  const sorted = [...cars].sort((a, b) => yardOrder(a) - yardOrder(b) || (a.slot ?? '').localeCompare(b.slot ?? '', undefined, { numeric: true }))
  const groups =
    by === 'status'
      ? STATUS_ORDER.map((s) => ({ id: s, title: STATUS_LABEL[s], cars: sorted.filter((c) => shownStatus(c, tasks) === s) }))
      : [
          ...yards.map((y) => ({ id: y.id, title: y.name, cars: sorted.filter((c) => c.yardId === y.id) })),
          { id: 'none', title: 'Not in a yard', cars: sorted.filter((c) => notInAYard(c, yards)) },
        ]
  return groups.filter((g) => g.cars.length > 0)
}

/** The longest note on a car (Notes), as private.clean_note in the database. */
export const NOTE_MAX = 200
