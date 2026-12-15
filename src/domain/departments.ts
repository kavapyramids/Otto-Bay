import { TZDate } from '@date-fns/tz'
import { differenceInCalendarDays, format } from 'date-fns'
import { YARD_TZ } from '../lib/time.ts'
import type { Staff, Task, Team } from './types.ts'

/** One cell of the Reports table (Phase 36): jobs sent from one department to another. Null is "no department". */
export interface DepartmentCount {
  senderTeam: Team | null
  receiverTeam: Team | null
  jobs: number
}

/** The database's enum order, nulls last: the order public.department_report sorts by. */
const ORDER: (Team | null)[] = ['new_cars', 'used_cars', 'service', 'groomers', null]
const MAX_DAYS = 366

/**
 * Who received a job: the department of the person it is for or who took it, as they are now; for a job still in a
 * queue, Service for the Service team's and none for Any groomer. Same as public.department_report.
 */
export function receiverTeam(task: Task, staff: Staff[]): Team | null {
  if (task.assignedTo) return staff.find((s) => s.id === task.assignedTo)?.team ?? null
  return task.team === 'service' ? 'service' : null
}

/** Same words as public.department_report. From and to are yard days, 'YYYY-MM-DD', both included. */
export function departmentRangeProblem(from: string, to: string): string | null {
  const days = differenceInCalendarDays(new Date(to), new Date(from))
  if (days < 0) return 'Pick a first day on or before the last day.'
  return days > MAX_DAYS ? 'Pick a year or less.' : null
}

/** Jobs sent on yard days from to to, cancelled ones left out, counted by sending and receiving department. */
export function departmentReport(tasks: Task[], staff: Staff[], from: string, to: string): DepartmentCount[] {
  const counts = new Map<string, DepartmentCount>()
  for (const t of tasks) {
    const day = format(new TZDate(t.createdAt, YARD_TZ), 'yyyy-MM-dd')
    if (t.status === 'cancelled' || day < from || day > to) continue
    const cell = { senderTeam: t.senderTeam ?? null, receiverTeam: receiverTeam(t, staff) }
    const key = `${cell.senderTeam}|${cell.receiverTeam}`
    counts.set(key, { ...cell, jobs: (counts.get(key)?.jobs ?? 0) + 1 })
  }
  const rank = (t: Team | null) => ORDER.indexOf(t)
  return [...counts.values()].sort((a, b) => rank(a.senderTeam) - rank(b.senderTeam) || rank(a.receiverTeam) - rank(b.receiverTeam))
}
