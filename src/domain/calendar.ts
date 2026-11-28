import { TZDate } from '@date-fns/tz'
import { format } from 'date-fns'
import { dueTime } from './queue.ts'
import type { Task } from './types.ts'

/**
 * The Calendar tab's date maths (Phase 14). Days are yard dates, 'YYYY-MM-DD' strings. Every step goes through
 * noon UTC, so a daylight-saving change can never move a day.
 */

/** Jobs can be booked this many days ahead. */
export const BOOKING_DAYS_AHEAD = 90

const atNoon = (day: string) => new Date(`${day}T12:00:00Z`)

/** The day `n` days after `day` (negative for before). */
export function addDays(day: string, n: number): string {
  const d = atNoon(day)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

/** The seven yard dates of the week that holds `day`, Monday to Sunday. */
export function weekOf(day: string): string[] {
  const monday = addDays(day, -((atNoon(day).getUTCDay() + 6) % 7))
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i))
}

/** The week `weeks` away from the one holding `day` (1 next, -1 last), as seven dates. */
export const stepWeek = (day: string, weeks: number): string[] => weekOf(addDays(day, 7 * weeks))

/** The last day a job can be booked for, counting from `today`. */
export const lastBookableDay = (today: string): string => addDays(today, BOOKING_DAYS_AHEAD)

/** The booking words, the same as private.check_booked_day in the database (pinned by its pgTAP test). */
export const BOOKED_PAST = "A job can't be booked for a day that has passed."
export const BOOKED_TOO_FAR = `A job can be booked up to ${BOOKING_DAYS_AHEAD} days ahead.`

/** Why `day` can't be booked counting from the yard's `today`, or null: today up to 90 days ahead is fine. */
export const bookedDayProblem = (day: string, today: string): string | null =>
  day < today ? BOOKED_PAST : day > lastBookableDay(today) ? BOOKED_TOO_FAR : null

/** Can the calendar step to the next week? Only while that week starts inside the booking limit. */
export const canStepForward = (day: string, today: string): boolean => stepWeek(day, 1)[0] <= lastBookableDay(today)

/** Can it step back? Never before the week that holds today: past days have nothing booked. */
export const canStepBack = (day: string, today: string): boolean => weekOf(day)[0] > weekOf(today)[0]

/** "Tue 1 Dec". */
export const dayLabel = (day: string): string => format(new TZDate(atNoon(day), 'UTC'), 'EEE d MMM')

/**
 * The queued jobs booked for each of `days`, earliest start-by or done-by first (jobs with no time last), then
 * oldest first. A job with no booked day is not here: it is on the board. Today's jobs are here too, so a day reads whole.
 */
export function bookedByDay(tasks: readonly Task[], days: readonly string[]): Map<string, Task[]> {
  const time = (t: Task) => {
    const due = dueTime(t)
    return due === null ? Infinity : Date.parse(due)
  }
  const byDay = new Map<string, Task[]>(days.map((d) => [d, []]))
  for (const t of tasks) if (t.status === 'queued' && t.scheduledFor !== null) byDay.get(t.scheduledFor)?.push(t)
  for (const list of byDay.values())
    list.sort((a, b) => (time(a) === time(b) ? 0 : time(a) - time(b)) || Date.parse(a.createdAt) - Date.parse(b.createdAt))
  return byDay
}
