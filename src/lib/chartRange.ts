import { TZDate } from '@date-fns/tz'
import { DAY_FIRST_HOUR, DAY_LAST_HOUR, YARD_TZ } from './time.ts'

/**
 * The Office job chart's time range: always today 8 am to 6 pm at the yard. A job (or Now) outside it is cut off at the
 * edge, never stretched for.
 */
export function chartRange(now: Date): { start: number; end: number } {
  const at = (hour: number) => {
    const d = new TZDate(now, YARD_TZ)
    d.setHours(hour, 0, 0, 0)
    return d.getTime()
  }
  return { start: at(DAY_FIRST_HOUR), end: at(DAY_LAST_HOUR + 1) }
}

/** The part of [from, to] inside the range, or null when none of it is. Bars crossing an edge are clipped there. */
export function clip(from: number, to: number, { start, end }: { start: number; end: number }): [number, number] | null {
  const a = Math.max(from, start)
  const b = Math.min(to, end)
  // A bar that only touches an edge (cut to zero length) is dropped; a job that is zero-length itself is kept.
  return a < b || (a === b && from === to) ? [a, b] : null
}
