import { TZDate } from '@date-fns/tz'
import { DAY_FIRST_HOUR, DAY_LAST_HOUR, YARD_TZ, yardMidnight } from './time.ts'

const HOUR_MS = 3_600_000

/**
 * The Office job chart's time range: today 8 am to 6 pm at the yard, stretched by whole hours only as far as a job needs
 * (a job asked before 8 am, or finished or still going after 6 pm), so nothing is hidden. It never starts before today's yard midnight, so a job asked on an earlier day cannot stretch the axis past one day.
 */
export function chartRange(jobs: { askedAt: string; finishedAt: string | null }[], now: Date): { start: number; end: number } {
  const at = (hour: number) => {
    const d = new TZDate(now, YARD_TZ)
    d.setHours(hour, 0, 0, 0)
    return d.getTime()
  }
  // Whole NZ hours are whole UTC hours, so flooring or ceiling the timestamp lands on an hour at the yard.
  const first = Math.min(...jobs.map((j) => Date.parse(j.askedAt)))
  const last = Math.max(...jobs.map((j) => (j.finishedAt ? Date.parse(j.finishedAt) : now.getTime())))
  return {
    start: Math.max(yardMidnight(now).getTime(), Math.min(at(DAY_FIRST_HOUR), Math.floor(first / HOUR_MS) * HOUR_MS)),
    end: Math.max(at(DAY_LAST_HOUR + 1), Math.ceil(last / HOUR_MS) * HOUR_MS),
  }
}
