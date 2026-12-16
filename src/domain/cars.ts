import { carLabel } from '../../supabase/functions/_shared/alertRules.ts'
import type { Car, CarStatus, Slot, Task, Yard } from './types.ts'

/** A car as people see it: "GBA101", or "Stock 40217" while it has no rego (the same rule the alerts and the ready email use). */
export { carLabel }

/** True unless the car is a stock car with no rego yet. A car built without the field is registered. */
export const isRegistered = (car: Pick<Car, 'registered'>): boolean => car.registered !== false

/**
 * What a car on the yard maps shows as its status. Two statuses are stored (Needs groom, Ready); "Being groomed" is read
 * from the job in progress so it can't go stale when a job is cancelled; Sold and On hold are the Sold and Unavailable
 * flags (Phase 35), shown here the way the map and lists showed them before, until the Map redesign (Phase 37) draws the
 * flags beside the status. Same Ready rule as finish_task in the database.
 */
export type ShownStatus = CarStatus | Doing | 'sold' | 'on_hold'

/** Phase 36: what a job in progress shows on its car, read from the job like Being groomed. */
type Doing = 'being_groomed' | 'being_serviced' | 'being_filled' | 'on_the_move'

/** In the order the map key and the counts use. */
export const SHOWN_STATUSES: ShownStatus[] = ['needs_groom', 'being_groomed', 'ready', 'needs_service', 'being_serviced', 'being_filled', 'on_the_move', 'sold', 'on_hold']

export const STATUS_LABEL: Record<ShownStatus, string> = {
  needs_groom: 'Needs groom',
  being_groomed: 'Being groomed',
  ready: 'Ready',
  needs_service: 'Needs service',
  being_serviced: 'Being serviced',
  being_filled: 'Being filled',
  on_the_move: 'On the move',
  sold: 'Sold, awaiting pickup',
  on_hold: 'On hold',
}

const isGroom = (t: Task) => t.type === 'Groom car'

/** The job in progress on this car (Phase 36), most important first: Service, Groom, Move car (either car), Fill tank. */
export function doingNow(car: Car, tasks: Task[]): Doing | null {
  const on = (t: Task) => t.status === 'in_progress' && (t.rego === car.rego || (t.type === 'Move car' && t.backRego === car.rego))
  const going = tasks.filter(on)
  const doing = (type: Task['type']) => going.some((t) => t.type === type)
  return doing('Service') ? 'being_serviced' : doing('Groom car') ? 'being_groomed' : doing('Move car') ? 'on_the_move' : doing('Fill tank') ? 'being_filled' : null
}

/** A job in progress beats the flags (work is under way); then Sold, then Unavailable (shown as On hold); else the stored status. */
export function shownStatus(car: Car, tasks: Task[]): ShownStatus {
  const doing = doingNow(car, tasks)
  if (doing) return doing
  if (car.soldAt) return 'sold'
  return car.unavailable ? 'on_hold' : car.status
}

/** One row of the office board's "Cars that need service": the car and its open Service job, if there is one (null: nobody has sent it yet). */
export interface ServiceCar {
  car: Car
  job: Task | null
}

/** Every car on the board that shows Needs service, by rego, each with its open Service job (Phase 36). */
export function carsNeedingService(cars: Car[], tasks: Task[]): ServiceCar[] {
  const open = (t: Task) => t.type === 'Service' && (t.status === 'queued' || t.status === 'in_progress')
  return cars
    .filter((c) => !c.pickedUpAt && shownStatus(c, tasks) === 'needs_service')
    .sort((a, b) => a.rego.localeCompare(b.rego))
    .map((car) => ({ car, job: tasks.find((t) => open(t) && t.rego === car.rego) ?? null }))
}

/** Finishing a Groom job makes the car Ready, sold or not, unless the groomer flagged a problem. A car that was picked up is never on the board. */
export function readyAfterFinish(task: Task, car: Car | undefined): boolean {
  return isGroom(task) && !task.flagged && car !== undefined && !car.pickedUpAt && car.status !== 'ready'
}

/** A sold car picked up stays on the Cars page this many days; the table keeps older ones, and nothing shows them. */
export const PICKED_UP_KEEP_DAYS = 30

/** All the car rows into the board (not picked up) and the ones picked up in the last 30 days; older picked-up ones go in neither. */
export function splitCars(cars: Car[], now: Date): { cars: Car[]; goneCars: Car[] } {
  const since = now.getTime() - PICKED_UP_KEEP_DAYS * 24 * 60 * 60 * 1000
  return {
    cars: cars.filter((c) => !c.pickedUpAt),
    goneCars: cars.filter((c) => c.pickedUpAt && new Date(c.pickedUpAt).getTime() > since),
  }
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

/** The Map page's list by status: Ready first, because that is what the office asks most. */
export const STATUS_ORDER: ShownStatus[] = ['ready', 'needs_service', 'being_serviced', 'needs_groom', 'being_groomed', 'being_filled', 'on_the_move', 'sold', 'on_hold']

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
