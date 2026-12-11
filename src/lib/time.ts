import { TZDate, tz } from '@date-fns/tz'
import { addDays, format, isSameDay, startOfDay } from 'date-fns'
import type { Task } from '../domain/types.ts'

/** The yard's clock. Day and week boundaries (Done today, reports, history) use it, whatever the device is set to. */
export const YARD_TZ = 'Pacific/Auckland'
/** date-fns `in` option: do the date maths in yard time. */
export const inYard = { in: tz(YARD_TZ) }

/** Midnight at the yard on the day of `date`, as a plain Date. */
export const yardMidnight = (date: Date): Date => new Date(startOfDay(date, inYard).getTime())

/** The hour (0 to 23) at the yard when `iso` happened. */
export const yardHour = (iso: string): number => new TZDate(iso, YARD_TZ).getHours()

/** The working day at the yard: 8 am to 6 pm, the hour rows 8 to 17. The Calendar's day timeline opens on it and stretches only to hold a job outside it; the Office job chart shows only it, cutting off anything outside. */
export const DAY_FIRST_HOUR = 8
export const DAY_LAST_HOUR = 17

const MINUTE_MS = 60_000

/** Countdown text for a task card: "due in 25 min" or "8 min overdue" (plan section 2). Overdue by seconds already says 1 min. */
export function timeLabel(due: Date, now: Date): string {
  const ms = due.getTime() - now.getTime()
  return ms >= 0 ? `due in ${Math.floor(ms / MINUTE_MS)} min` : `${Math.max(1, Math.floor(-ms / MINUTE_MS))} min overdue`
}

/** Whole minutes a job finished after its Done by time, at least 1, or null when it was on time (or has no Done by). One rule for the chart, the strip and the activity line. */
export function lateMinutes(doneBy: string | null, finishedAt: string): number | null {
  if (!doneBy) return null
  const ms = Date.parse(finishedAt) - Date.parse(doneBy)
  return ms > 0 ? Math.max(1, Math.floor(ms / MINUTE_MS)) : null
}

/** "HH:MM" from <input type="time"> as an ISO time: today, or tomorrow if that time has already gone (00:30 typed at 11pm). */
export function nextAt(hhmm: string, now: Date): string {
  const [h, m] = hhmm.split(':').map(Number)
  const d = new Date(now)
  d.setHours(h, m, 0, 0)
  return (d < now ? addDays(d, 1) : d).toISOString()
}

/** "HH:MM" on the yard day 'YYYY-MM-DD' (a booked job's time) as an ISO time, in the yard's timezone whatever the device is set to. */
export function yardAt(day: string, hhmm: string): string {
  const [y, mo, d] = day.split('-').map(Number)
  const [h, m] = hhmm.split(':').map(Number)
  return new Date(new TZDate(y, mo - 1, d, h, m, 0, 0, YARD_TZ).getTime()).toISOString()
}

/** "HH:MM" at the yard when `iso` happens (the time box for a booked job). */
export const yardClock = (iso: string): string => format(new TZDate(iso, YARD_TZ), 'HH:mm')

/** "Thu 10 Dec at 3:05 pm", yard time: the same words make_temp_password's to_char gives. */
export const expiryWords = (iso: string): string => format(new TZDate(iso, YARD_TZ), "EEE d MMM 'at' h:mm aaa")

/** "Start by 2:00 pm" or "Done by 12:30 am tomorrow" for a card, or null when the task has no time. */
export function timedLabel(task: Task, now: Date): string | null {
  const [kind, when] = task.startBy ? ['Start by', task.startBy] : task.doneBy ? ['Done by', task.doneBy] : [null, null]
  if (!kind || !when) return null
  const due = new Date(when)
  const tomorrow = isSameDay(due, addDays(now, 1)) ? ' tomorrow' : ''
  return `${kind} ${format(due, 'h:mm aaa')}${tomorrow}`
}

/** 'HH:MM' (as yardClock gives it) as "10:40 am". */
export const clockWords = (clock: string): string => {
  const [h, m] = clock.split(':').map(Number)
  return format(new Date(2000, 0, 1, h, m), 'h:mm aaa')
}
