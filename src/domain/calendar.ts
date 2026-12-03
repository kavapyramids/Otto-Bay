import { TZDate } from '@date-fns/tz'
import { addMonths, format } from 'date-fns'
import { dueTime } from './queue.ts'
import type { Task } from './types.ts'

/**
 * The Calendar tab's date maths (Phase 14, month grid Phase 26). Days are yard dates, 'YYYY-MM-DD' strings. Every step goes through
 * noon UTC, so a daylight-saving change can never move a day.
 */

/** Jobs can be booked this many days ahead. */
const BOOKING_DAYS_AHEAD = 90

const atNoon = (day: string) => new Date(`${day}T12:00:00Z`)

/** Is `text` a real yard date, 'YYYY-MM-DD'? (For a day typed into the address.) */
export function isYardDay(text: string): boolean {
  const d = atNoon(text)
  return /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === text
}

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

/** The last day a job can be booked for, counting from `today`. */
export const lastBookableDay = (today: string): string => addDays(today, BOOKING_DAYS_AHEAD)

/** The booking words, the same as private.check_booked_day in the database (pinned by its pgTAP test). */
export const BOOKED_PAST = "A job can't be booked for a day that has passed."
export const BOOKED_TOO_FAR = `A job can be booked up to ${BOOKING_DAYS_AHEAD} days ahead.`

/** Why `day` can't be booked counting from the yard's `today`, or null: today up to 90 days ahead is fine. */
export const bookedDayProblem = (day: string, today: string): string | null =>
  day < today ? BOOKED_PAST : day > lastBookableDay(today) ? BOOKED_TOO_FAR : null

/** Pulls `day` into the bookable range: today at the earliest, the last bookable day at the latest. */
export const clampBookable = (day: string, today: string): string => (day < today ? today : day > lastBookableDay(today) ? lastBookableDay(today) : day)

const monthOf = (day: string) => day.slice(0, 7)

/** Can the calendar step to the last month? Never before the month that holds today: past days have nothing booked. */
export const canStepMonthBack = (day: string, today: string): boolean => monthOf(day) > monthOf(today)

/** Can it step to the next month? Only up to the month that holds the last bookable day. */
export const canStepMonthForward = (day: string, today: string): boolean => monthOf(day) < monthOf(lastBookableDay(today))

/** The same date `months` away (1 next, -1 last); the last day of the month when that month is shorter. */
export const stepMonth = (day: string, months: number): string => format(addMonths(new TZDate(atNoon(day), 'UTC'), months), 'yyyy-MM-dd')

/** The month that holds `day` as six rows of seven yard dates, Monday to Sunday, starting on the Monday on or before the 1st. */
export function monthGrid(day: string): string[][] {
  const start = weekOf(`${monthOf(day)}-01`)[0]
  return Array.from({ length: 6 }, (_, row) => weekOf(addDays(start, 7 * row)))
}

/** "Tue 1 Dec". */
export const dayLabel = (day: string): string => format(new TZDate(atNoon(day), 'UTC'), 'EEE d MMM')

/** "Thursday 3 December". */
export const fullDayLabel = (day: string): string => format(new TZDate(atNoon(day), 'UTC'), 'EEEE d MMMM')

/** "December 2026". */
export const monthLabel = (day: string): string => format(new TZDate(atNoon(day), 'UTC'), 'MMMM yyyy')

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
