import { dueTime } from './queue.ts'
import type { Task } from './types.ts'

/**
 * The Calendar tab's date maths (Phase 14, month grid Phase 26). Days are yard dates, 'YYYY-MM-DD' strings. Every step goes through
 * noon UTC, so a daylight-saving change can never move a day.
 */

/** Jobs can be booked this many days ahead. */
const BOOKING_DAYS_AHEAD = 90

const atNoon = (day: string) => new Date(`${day}T12:00:00Z`)

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
// Labels are read off the UTC fields of the noon-UTC date, so no device clock or time zone can move a day.
const weekdayName = (day: string) => WEEKDAYS[atNoon(day).getUTCDay()]
const monthName = (day: string) => MONTHS[atNoon(day).getUTCMonth()]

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

/**
 * The seven days in the phone Calendar's strip (Phase 32): today and the six days after it, or, when the picked day is further
 * on than that, the Monday-to-Sunday week that holds it (so the strip always shows the picked day).
 */
export const stripDays = (day: string, today: string): string[] =>
  day >= today && day <= addDays(today, 6) ? Array.from({ length: 7 }, (_, i) => addDays(today, i)) : weekOf(day)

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
export function stepMonth(day: string, months: number): string {
  const [year, month, date] = day.split('-').map(Number)
  const index = year * 12 + (month - 1) + months
  const [y, m] = [Math.floor(index / 12), index % 12]
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate()
  return `${String(y).padStart(4, '0')}-${String(m + 1).padStart(2, '0')}-${String(Math.min(date, last)).padStart(2, '0')}`
}

/** The month that holds `day` as six rows of seven yard dates, Monday to Sunday, starting on the Monday on or before the 1st. */
export function monthGrid(day: string): string[][] {
  const start = weekOf(`${monthOf(day)}-01`)[0]
  return Array.from({ length: 6 }, (_, row) => weekOf(addDays(start, 7 * row)))
}

/** "Tue 1 Dec". */
export const dayLabel = (day: string): string => `${weekdayName(day).slice(0, 3)} ${Number(day.slice(8))} ${monthName(day).slice(0, 3)}`

/** "Thursday 3 December". */
export const fullDayLabel = (day: string): string => `${weekdayName(day)} ${Number(day.slice(8))} ${monthName(day)}`

/** "December 2026". */
export const monthLabel = (day: string): string => `${monthName(day)} ${day.slice(0, 4)}`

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
