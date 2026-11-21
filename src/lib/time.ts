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

const MINUTE_MS = 60_000

/** Countdown text for a task card: "due in 25 min" or "8 min overdue" (plan section 2). Overdue by seconds already says 1 min. */
export function timeLabel(due: Date, now: Date): string {
  const ms = due.getTime() - now.getTime()
  return ms >= 0 ? `due in ${Math.floor(ms / MINUTE_MS)} min` : `${Math.max(1, Math.floor(-ms / MINUTE_MS))} min overdue`
}

/** "HH:MM" from <input type="time"> as an ISO time: today, or tomorrow if that time has already gone (00:30 typed at 11pm). */
export function nextAt(hhmm: string, now: Date): string {
  const [h, m] = hhmm.split(':').map(Number)
  const d = new Date(now)
  d.setHours(h, m, 0, 0)
  return (d < now ? addDays(d, 1) : d).toISOString()
}

/** "Start by 2:00 pm" or "Done by 12:30 am tomorrow" for a card, or null when the task has no time. */
export function timedLabel(task: Task, now: Date): string | null {
  const [kind, when] = task.startBy ? ['Start by', task.startBy] : task.doneBy ? ['Done by', task.doneBy] : [null, null]
  if (!kind || !when) return null
  const due = new Date(when)
  const tomorrow = isSameDay(due, addDays(now, 1)) ? ' tomorrow' : ''
  return `${kind} ${format(due, 'h:mm aaa')}${tomorrow}`
}
