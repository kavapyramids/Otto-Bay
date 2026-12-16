import { carLabel } from '../../supabase/functions/_shared/alertRules.ts'
import type { Car, CarStatus, Slot, Task, Yard } from './types.ts'

/** A car as people see it: "GBA101", or "Stock 40217" while it has no rego (the same rule the alerts and the ready email use). */
export { carLabel }

/** True unless the car is a stock car with no rego yet. A car built without the field is registered. */
export const isRegistered = (car: Pick<Car, 'registered'>): boolean => car.registered !== false

/**
 * What a car on the yard maps shows as its status. Two statuses are stored (Needs groom, Ready); "Being groomed" is read
 * from the job in progress so it can't go stale when a job is cancelled; Sold and Unavailable (stored as on_hold) are the Sold and
 * Unavailable flags (Phase 35). Same Ready rule as finish_task in the database. Phase 38: a sold car is either waiting for
 * its final groom ('sold_needs_groom') or groomed ('sold'); both follow from the Sold flag and the stored status.
 */
export type ShownStatus = CarStatus | Doing | 'sold_needs_groom' | 'sold' | 'on_hold'

/** Phase 36: what a job in progress shows on its car, read from the job like Being groomed. */
type Doing = 'being_groomed' | 'being_serviced' | 'being_filled' | 'on_the_move'

export const STATUS_LABEL: Record<ShownStatus, string> = {
  needs_groom: 'Needs groom',
  being_groomed: 'Being groomed',
  ready: 'Ready',
  needs_service: 'Needs service',
  being_serviced: 'Being serviced',
  being_filled: 'Being filled',
  on_the_move: 'On the move',
  sold_needs_groom: 'Sold, needs groom',
  sold: 'Sold, ready for pickup',
  on_hold: 'Unavailable',
}

const isGroom = (t: Task) => t.type === 'Groom car'

/** The job in progress on this car (Phase 36), most important first: Service, Groom, Move car (either car), Fill tank. */
export function doingNow(car: Car, tasks: Task[]): Doing | null {
  const on = (t: Task) => t.status === 'in_progress' && (t.rego === car.rego || (t.type === 'Move car' && t.backRego === car.rego))
  const going = tasks.filter(on)
  const doing = (type: Task['type']) => going.some((t) => t.type === type)
  return doing('Service') ? 'being_serviced' : doing('Groom car') ? 'being_groomed' : doing('Move car') ? 'on_the_move' : doing('Fill tank') ? 'being_filled' : null
}

/** A sold car's stage (Phase 38): waiting for its final groom, groomed, or Needs service while that is still to do. */
const soldStage = (car: Car): ShownStatus => (car.status === 'ready' ? 'sold' : car.status === 'needs_groom' ? 'sold_needs_groom' : car.status)

/** A job in progress beats the flags (work is under way); then Sold, then Unavailable (shown as Unavailable); else the stored status. */
export function shownStatus(car: Car, tasks: Task[]): ShownStatus {
  const doing = doingNow(car, tasks)
  if (doing) return doing
  if (car.soldAt) return soldStage(car)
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

/** The one status order everywhere (the Map key and counts, the Cars page sort): Ready first, because that is what the office asks most. */
export const STATUS_ORDER: ShownStatus[] = ['ready', 'needs_service', 'being_serviced', 'needs_groom', 'being_groomed', 'being_filled', 'on_the_move', 'sold_needs_groom', 'sold', 'on_hold']

/** No yard, or a yard we don't know: the "Not in a yard" list. */
export const notInAYard = (c: Car, yards: Yard[]): boolean => c.yardId === null || !yards.some((y) => y.id === c.yardId)

export interface YardGlance {
  /** Each yard in map order: bays with a car in them, and all its bays. */
  yards: { id: string; name: string; used: number; total: number }[]
  /** Every status in STATUS_ORDER with its count over every car on the board (including Not in a yard), zeros kept. */
  statuses: { status: ShownStatus; count: number }[]
}

/** The Map page's "Yard at a glance" and status buttons. The status counts never change with the filter: they cover all cars. */
export function yardGlance(cars: Car[], tasks: Task[], yards: Yard[], slots: Slot[]): YardGlance {
  return {
    yards: yards.map((y) => {
      const bays = slots.filter((s) => s.yardId === y.id)
      return { id: y.id, name: y.name, used: parkedCount(bays, cars.filter((c) => c.yardId === y.id)), total: bays.length }
    }),
    statuses: STATUS_ORDER.map((status) => ({ status, count: cars.filter((c) => shownStatus(c, tasks) === status).length })),
  }
}

/** The longest note on a car (Notes), as private.clean_note in the database. */
export const NOTE_MAX = 200
