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
 * queue, Service for Any mechanic's and none for Any groomer. A mechanic is always in Service. Same as public.department_report.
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

/** The departments by name, as people read them (the Staff page, Reports). */
export const DEPARTMENT_NAME: Record<Team, string> = { new_cars: 'New cars', used_cars: 'Used cars', service: 'Service', groomers: 'Groomers' }

/** Sending department by receiving department, with totals; only the departments that appear get a row or a column. */
export interface DepartmentTable {
  columns: (Team | null)[]
  rows: { sender: Team | null; cells: number[]; total: number }[]
  /** Jobs in the whole table, and per column. */
  total: number
  columnTotals: number[]
}

/** The Reports table from `departmentReport`'s counts. */
export function departmentTable(counts: DepartmentCount[]): DepartmentTable {
  const present = (pick: (c: DepartmentCount) => Team | null) => ORDER.filter((t) => counts.some((c) => pick(c) === t))
  const columns = present((c) => c.receiverTeam)
  const rows = present((c) => c.senderTeam).map((sender) => {
    const cells = columns.map((col) => counts.filter((c) => c.senderTeam === sender && c.receiverTeam === col).reduce((n, c) => n + c.jobs, 0))
    return { sender, cells, total: cells.reduce((a, b) => a + b, 0) }
  })
  return { columns, rows, total: rows.reduce((n, r) => n + r.total, 0), columnTotals: columns.map((_, i) => rows.reduce((n, r) => n + r.cells[i], 0)) }
}
