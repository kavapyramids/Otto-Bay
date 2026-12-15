import { isLive } from '../domain/queue.ts'
import type { Car, Task } from '../domain/types.ts'

/** Search works on what's already loaded (AppState.cars), so it works offline too. */

/** Upper case, letters and digits only: "gb a-1" becomes "GBA1". Regos are stored the same way. */
export const tidyRego = (text: string): string => text.toUpperCase().replace(/[^A-Z0-9]/g, '')

const RESULT_LIMIT = 8

/**
 * Cars whose rego or stock number contains the search (a stock car's key is its stock number, so that is its rego too).
 * Ones that start with it come first, then A to Z.
 */
export function findCars(cars: Car[], query: string, limit = RESULT_LIMIT): Car[] {
  const q = tidyRego(query)
  if (!q) return []
  const starts = (c: Car) => Number(c.rego.startsWith(q) || !!c.stockNo?.startsWith(q))
  return cars
    .filter((c) => c.rego.includes(q) || !!c.stockNo?.includes(q))
    .sort((a, b) => starts(b) - starts(a) || a.rego.localeCompare(b.rego))
    .slice(0, limit)
}

/** The rego's job that isn't finished: the one in progress, else the oldest queued. A job booked for a later day isn't one yet. */
export function openJob(tasks: Task[], rego: string, now: Date = new Date()): Task | undefined {
  const open = tasks.filter((t) => t.rego === rego && (t.status === 'in_progress' || (t.status === 'queued' && isLive(t, now))))
  return open.find((t) => t.status === 'in_progress') ?? open[0]
}
