import { startOfWeek, subDays } from 'date-fns'
import type { LogEntry } from '../data/store.ts'
import { inYard, yardHour, yardMidnight } from '../lib/time.ts'
import type { Staff, Task } from './types.ts'

/** The managers' report (Phase 4). Pure, so demo and live data give the same numbers. */

export type ReportRange = 'today' | 'week' | 'last7'

export const RANGE_LABELS: Record<ReportRange, string> = { today: 'Today', week: 'This week', last7: 'Last 7 days' }

export interface Bar {
  label: string
  count: number
}

export interface Report {
  jobsDone: number
  /** Whole minutes from asking to Start, or null with no jobs. */
  avgWaitMin: number | null
  /** Whole minutes from Start to Finish, or null with no jobs. */
  avgJobMin: number | null
  /** Finished after their Done by time. */
  late: number
  flagged: number
  sortedMyself: number
  byType: Bar[]
  byAsker: Bar[]
  /** Jobs by the NZ hour they were asked for, from the first busy hour to the last (quiet hours in between show 0). */
  byHour: { hour: number; count: number }[]
  /** Flagged jobs in the range, newest first. */
  flags: Task[]
  /** Done jobs per groomer (Phase 8), most first: how many, and the average minutes from Start to Finish. */
  byGroomer: GroomerStat[]
}

export interface GroomerStat {
  label: string
  jobsDone: number
  avgJobMin: number | null
}

/** In NZ time: today from midnight, this week from Monday, last 7 days from six days before today. */
export function rangeStart(range: ReportRange, now: Date): Date {
  if (range === 'today') return yardMidnight(now)
  if (range === 'week') return new Date(startOfWeek(now, { weekStartsOn: 1, ...inYard }).getTime())
  return yardMidnight(subDays(now, 6, inYard))
}

const minutes = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 60_000

function average(values: number[]): number | null {
  return values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : null
}

/** Counts per label, most first; ties keep the order they first appeared. */
function tally(labels: string[]): Bar[] {
  const counts = new Map<string, number>()
  for (const label of labels) counts.set(label, (counts.get(label) ?? 0) + 1)
  return [...counts].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count)
}

export function buildReport(tasks: Task[], log: LogEntry[], staff: Staff[], range: ReportRange, now: Date): Report {
  const from = rangeStart(range, now).getTime()
  // No upper bound: the page clock ticks every 30 seconds, and a job finished since then still counts.
  const inRange = (iso: string | null) => iso !== null && Date.parse(iso) >= from
  const done = tasks
    .filter((t) => t.status === 'done' && inRange(t.finishedAt) && t.startedAt)
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))
  const name = (id: string | null) => staff.find((s) => s.id === id)?.name ?? 'Someone'
  const jobMin = (t: Task) => minutes(t.startedAt!, t.finishedAt!)
  const hours = done.map((t) => yardHour(t.createdAt))
  const first = Math.min(...hours)
  const byHour = hours.length
    ? Array.from({ length: Math.max(...hours) - first + 1 }, (_, i) => ({ hour: first + i, count: hours.filter((h) => h === first + i).length }))
    : []

  return {
    jobsDone: done.length,
    avgWaitMin: average(done.map((t) => minutes(t.createdAt, t.startedAt!))),
    avgJobMin: average(done.map(jobMin)),
    late: done.filter((t) => t.doneBy !== null && Date.parse(t.finishedAt!) > Date.parse(t.doneBy)).length,
    flagged: done.filter((t) => t.flagged).length,
    sortedMyself: log.filter((e) => e.action === 'sorted_myself' && inRange(e.at)).length,
    byType: tally(done.map((t) => t.type)),
    byAsker: tally(done.map((t) => name(t.createdBy))),
    byHour,
    flags: done.filter((t) => t.flagged).sort((a, b) => Date.parse(b.finishedAt!) - Date.parse(a.finishedAt!)),
    // By id, not name, so two groomers who share a name stay apart.
    byGroomer: tally(done.map((t) => t.assignedTo ?? '')).map(({ label: id, count }) => ({
      label: name(id),
      jobsDone: count,
      avgJobMin: average(done.filter((t) => (t.assignedTo ?? '') === id).map(jobMin)),
    })),
  }
}
