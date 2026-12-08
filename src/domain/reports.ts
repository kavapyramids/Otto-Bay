import { startOfWeek, subDays } from 'date-fns'
import type { LogEntry } from '../data/store.ts'
import { inYard, lateMinutes, yardAt, yardHour, yardMidnight } from '../lib/time.ts'
import { isAdmin, staffName } from './permissions.ts'
import { doneToday, isLive } from './queue.ts'
import type { Staff, Task } from './types.ts'

/** The managers' report (Phase 4). Pure, so demo and live data give the same numbers. */

export type ReportRange = 'today' | 'week' | 'last7'

export const RANGE_LABELS: Record<ReportRange, string> = { today: 'Today', week: 'This week', last7: 'Last 7 days' }

export interface Bar {
  label: string
  count: number
}

interface Report {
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

/**
 * When a job was asked for, for waits and asked hours: when it was made, or for a booked job the later of that and
 * midnight at the yard on its day (Phase 14), so a job booked a week ahead doesn't wait a week.
 */
function askedAt(t: Task): string {
  if (t.scheduledFor === null) return t.createdAt
  const live = yardAt(t.scheduledFor, '00:00')
  return Date.parse(live) > Date.parse(t.createdAt) ? live : t.createdAt
}

function average(values: number[]): number | null {
  return values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : null
}

/** Counts per label, most first; ties keep the order they first appeared. */
function tally(labels: string[]): Bar[] {
  const counts = new Map<string, number>()
  for (const label of labels) counts.set(label, (counts.get(label) ?? 0) + 1)
  return [...counts].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count)
}

/** Jobs finished since `from`, oldest asked first. No upper bound: the page clock ticks every 30 seconds, and a job finished since then still counts. */
function doneSince(tasks: Task[], from: number): Task[] {
  return tasks
    .filter((t) => t.status === 'done' && t.startedAt && t.finishedAt && Date.parse(t.finishedAt) >= from)
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))
}

/** `viewer`: the person looking, for names (staffName: the admin is Office to staff). */
export function buildReport(tasks: Task[], log: LogEntry[], staff: Staff[], range: ReportRange, now: Date, viewer?: Staff | null): Report {
  const from = rangeStart(range, now).getTime()
  const inRange = (iso: string | null) => iso !== null && Date.parse(iso) >= from
  const done = doneSince(tasks, from)
  const name = (id: string | null) => staffName(staff, id, 'Someone', viewer)
  // The admin's jobs count in every total, but it never gets a groomer row (Phase 13).
  const groomed = done.filter((t) => !staff.some((s) => s.id === t.assignedTo && isAdmin(s)))
  const jobMin = (t: Task) => minutes(t.startedAt!, t.finishedAt!)
  const hours = done.map((t) => yardHour(askedAt(t)))
  const first = Math.min(...hours)
  const byHour = hours.length
    ? Array.from({ length: Math.max(...hours) - first + 1 }, (_, i) => ({ hour: first + i, count: hours.filter((h) => h === first + i).length }))
    : []

  return {
    jobsDone: done.length,
    avgWaitMin: average(done.map((t) => minutes(askedAt(t), t.startedAt!))),
    avgJobMin: average(done.map(jobMin)),
    late: done.filter((t) => t.doneBy !== null && Date.parse(t.finishedAt!) > Date.parse(t.doneBy)).length,
    flagged: done.filter((t) => t.flagged).length,
    sortedMyself: log.filter((e) => e.action === 'sorted_myself' && inRange(e.at)).length,
    byType: tally(done.map((t) => t.type)),
    byAsker: tally(done.map((t) => name(t.createdBy))),
    byHour,
    flags: done.filter((t) => t.flagged).sort((a, b) => Date.parse(b.finishedAt!) - Date.parse(a.finishedAt!)),
    // By id, not name, so two groomers who share a name stay apart.
    byGroomer: [
      ...tally(groomed.map((t) => t.assignedTo ?? '')).map(({ label: id, count }) => ({
        label: name(id),
        jobsDone: count,
        avgJobMin: average(groomed.filter((t) => (t.assignedTo ?? '') === id).map(jobMin)),
      })),
      // Every active groomer is listed, even with no jobs in the range.
      ...staff.filter((s) => s.role === 'groomer' && s.active && !done.some((t) => t.assignedTo === s.id)).map((s) => ({ label: s.name, jobsDone: 0, avgJobMin: null })),
    ],
  }
}

/** Today at the yard (Phase 9): the strip on the office page and its job chart. Both come from tasks and staff alone. */
type JobStatus = 'waiting' | 'on_the_go' | 'done'

export interface JobRow {
  id: string
  /** The rego, or the job type when there is none. */
  label: string
  /** The groomer it is for, or "Any groomer". */
  who: string
  askedAt: string
  startedAt: string | null
  finishedAt: string | null
  status: JobStatus
  /** Whole minutes after Done by, for a done job that finished late. */
  lateMin: number | null
}

export interface TodaySummary {
  done: number
  onTheGo: number
  waiting: number
  avgWaitMin: number | null
  avgJobMin: number | null
  /** Done jobs that had a Done by time: how many finished by it, and how many had one. */
  onTime: number
  onTimeOf: number
  /** Every active groomer, including one with no jobs yet. */
  groomers: { id: string; name: string; jobsDone: number; avgJobMin: number | null }[]
}

const JOB_STATUS: Partial<Record<Task['status'], JobStatus>> = { queued: 'waiting', in_progress: 'on_the_go', done: 'done' }

/** Today's work in asked order: jobs still open (queued, from their day, or on the go) and jobs finished since NZ midnight. */
export function todayJobs(tasks: Task[], staff: Staff[], now: Date, viewer?: Staff | null): JobRow[] {
  const finished = new Set(doneSince(tasks, yardMidnight(now).getTime()).map((t) => t.id))
  return tasks
    .filter((t) => (t.status === 'done' ? finished.has(t.id) : t.status === 'in_progress' || (t.status === 'queued' && isLive(t, now))))
    .sort((a, b) => Date.parse(askedAt(a)) - Date.parse(askedAt(b)))
    .map((t) => {
      return {
        id: t.id,
        label: t.rego ?? t.type,
        who: staffName(staff, t.assignedTo, 'Any groomer', viewer),
        askedAt: askedAt(t),
        startedAt: t.startedAt,
        finishedAt: t.finishedAt,
        status: JOB_STATUS[t.status]!,
        lateMin: t.status === 'done' ? lateMinutes(t.doneBy, t.finishedAt!) : null,
      }
    })
}

/** How many of these done jobs, and the average minutes from Start to Finish (jobs with no start time count but don't average). */
export function jobStats(done: Task[]): { jobsDone: number; avgJobMin: number | null } {
  return { jobsDone: done.length, avgJobMin: average(done.filter((t) => t.startedAt).map((t) => minutes(t.startedAt!, t.finishedAt!))) }
}

export function todaySummary(tasks: Task[], staff: Staff[], now: Date): TodaySummary {
  const rows = todayJobs(tasks, staff, now)
  const done = doneToday(tasks, now)
  const timed = done.filter((t) => t.startedAt)
  const withDoneBy = done.filter((t) => t.doneBy !== null)
  const jobMin = (t: Task) => minutes(t.startedAt!, t.finishedAt!)
  return {
    done: done.length,
    onTheGo: rows.filter((r) => r.status === 'on_the_go').length,
    waiting: rows.filter((r) => r.status === 'waiting').length,
    avgWaitMin: average(timed.map((t) => minutes(askedAt(t), t.startedAt!))),
    avgJobMin: average(timed.map(jobMin)),
    onTime: withDoneBy.filter((t) => lateMinutes(t.doneBy, t.finishedAt!) === null).length,
    onTimeOf: withDoneBy.length,
    groomers: staff
      .filter((s) => s.role === 'groomer' && s.active)
      .map((s) => ({ id: s.id, name: s.name, ...jobStats(done.filter((t) => t.assignedTo === s.id)) })),
  }
}
