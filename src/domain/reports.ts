import { format, subDays } from 'date-fns'
import { inYard, lateMinutes, yardAt, yardHour, yardMidnight, DAY_FIRST_HOUR, DAY_LAST_HOUR } from '../lib/time.ts'
import { isAdmin, isWorker, staffName } from './permissions.ts'
import { doneToday, isLive } from './queue.ts'
import type { Handover, Priority, Staff, Task } from './types.ts'

/** The managers' Reports page (Phase 4, rebuilt in Phase 32). Pure, so demo and live data give the same numbers. */

export type ReportRange = 'today' | 'last7' | 'last30'

export const RANGE_LABELS: Record<ReportRange, string> = { today: 'Today', last7: '7 days', last30: '30 days' }
const RANGE_DAYS: Record<ReportRange, number> = { today: 1, last7: 7, last30: 30 }
/** The period before, in words. Today compares with yesterday up to the same time, so a morning isn't set against a whole day. */
const BEFORE: Record<ReportRange, string> = { today: 'yesterday by this time', last7: 'the 7 days before', last30: 'the 30 days before' }

/** The first three active people who finish jobs (groomers, then mechanics) get their own chart colour; everyone else (a fourth person on, the admin, a hidden person) shares Other. */
export const NAMED_SERIES = 3
export const OTHER_SLOT = NAMED_SERIES

/** In NZ time: from midnight today, or from midnight 6 or 29 days before today. */
export function rangeStart(range: ReportRange, now: Date): Date {
  return yardMidnight(subDays(now, RANGE_DAYS[range] - 1, inYard))
}

const minutes = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 60_000

/**
 * When a job was asked for, for waits: when it was made, or for a booked job the later of that and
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

/** Jobs finished from `from` up to `to` (no upper bound when null: the page clock ticks every 30 seconds, and a job finished since still counts). */
function doneSince(tasks: Task[], from: number, to: number | null = null): Task[] {
  return tasks
    .filter((t) => t.status === 'done' && t.startedAt && t.finishedAt && Date.parse(t.finishedAt) >= from && (to === null || Date.parse(t.finishedAt) <= to))
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))
}

/** Which way a number moved since the period before, in words; the arrow is extra, never the only sign. */
export interface Change {
  words: string
  dir: 'up' | 'down' | null
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

function jobsChange(now: number, prev: number, before: string): Change {
  const d = now - prev
  if (d === 0) return { words: `Same as ${before} (${prev})`, dir: null }
  return { words: `${Math.abs(d)} ${d > 0 ? 'more' : 'fewer'} than ${before} (${prev})`, dir: d > 0 ? 'up' : 'down' }
}

function minutesChange(now: number | null, prev: number | null, before: string): Change {
  if (now === null) return { words: 'None yet', dir: null }
  if (prev === null) return { words: `None ${before}`, dir: null }
  const d = now - prev
  if (d === 0) return { words: `Same as ${before}`, dir: null }
  return { words: `${Math.abs(d)} min ${d < 0 ? 'quicker' : 'slower'} than ${before}`, dir: d > 0 ? 'up' : 'down' }
}

const wait = (t: Task) => minutes(askedAt(t), t.startedAt!)
const work = (t: Task) => minutes(t.startedAt!, t.finishedAt!)
const withDoneBy = (done: Task[]) => done.filter((t) => t.doneBy !== null)
const onTimeCount = (done: Task[]) => withDoneBy(done).filter((t) => lateMinutes(t.doneBy, t.finishedAt!) === null).length
const share = (part: number, of: number) => (of ? Math.round((part / of) * 100) : null)

/** "8 am", "12 pm", "5 pm". */
export const hourWords = (hour: number): string => format(new Date(2026, 0, 1, hour), 'h aaa')

/** Active people who finish jobs, groomers and mechanics together, in board order: the filter's choices and the colour order. Never the admin (owner, 16 Dec 2026). */
export const reportPeople = (staff: Staff[]): Staff[] => {
  const active = staff.filter((s) => isWorker(s) && s.active)
  return [...active.filter((s) => s.role === 'groomer'), ...active.filter((s) => s.role === 'mechanic')]
}

/** One colour in the charts: a groomer, or Other. `slot` 0 to 2 is a named colour, 3 is Other. */
export interface Series {
  id: string
  name: string
  slot: number
  total: number
}

/** One column: an hour (Today) or a day (7 and 30 days). `counts` follow `series`. Averages are null when nothing finished in it. */
export interface Bucket {
  label: string
  /** One letter for a day on a phone; the same as `label` for an hour. */
  short: string
  /** The hour or day it is now. */
  now: boolean
  counts: number[]
  total: number
  avgJobMin: number | null
  avgWaitMin: number | null
}

export interface PersonRow {
  id: string
  name: string
  /** Their role, for the quiet tag in the table; null for someone no longer on the staff list. */
  role: 'groomer' | 'mechanic' | null
  slot: number
  jobsDone: number
  avgJobMin: number | null
  avgWaitMin: number | null
  /** Of their jobs with a Done by time (`onTimeOf`), how many finished by it. */
  onTime: number
  onTimeOf: number
  flagged: number
  /** Phase 38: jobs they started and handed over in the range, and the whole minutes they spent on them (the clock runs while paused). */
  handedOver: number
  handedOverMin: number
}

export interface Report {
  /** "Thu 19 to Wed 25 Nov", or "Wed 25 Nov" for today. */
  period: string
  /** The time now, "2:40 pm". */
  upTo: string
  /** "the 7 days before", for the page's own words. */
  before: string
  jobsDone: number
  prevJobsDone: number
  jobsChange: Change
  /** Whole minutes from asking to Start, and from Start to Finish; null with no jobs. */
  avgWaitMin: number | null
  avgJobMin: number | null
  prevAvgWaitMin: number | null
  prevAvgJobMin: number | null
  waitChange: Change
  jobChange: Change
  onTime: number
  onTimeOf: number
  /** Whole percent finished by their Done by time, or null when no job had one. */
  onTimeShare: number | null
  prevOnTimeShare: number | null
  /** The on-time count for the period before (yesterday by this time, for Today), for the Office tile. */
  prevOnTime: number
  prevOnTimeOf: number
  series: Series[]
  buckets: Bucket[]
  /** Jobs started and finished in each hour, 8 am to 6 pm only (a job outside it is left out of the chart, not the totals). */
  hours: { hour: number; started: number; finished: number }[]
  busiestStartHour: number | null
  people: PersonRow[]
  /** A blank priority counts as Medium, as the queue treats it. */
  priority: Record<Priority, number>
  late: number
  flagged: number
  /** Started and handed over in the range, by everyone shown: how many, and the whole minutes spent (handedOverWords). */
  handedOver: number
  handedOverMin: number
  /** Flagged jobs in the range, newest first. */
  flags: Task[]
}

/**
 * The hour rows to draw: always the working day, 8 am to 6 pm, like the Office job chart. A job started or finished
 * outside it has no column (it is cut off, never stretches the axis), but still counts in every total.
 */
const HOUR_SPAN = Array.from({ length: DAY_LAST_HOUR - DAY_FIRST_HOUR + 1 }, (_, i) => DAY_FIRST_HOUR + i)

const dayKey = (d: Date | string) => format(new Date(d), 'yyyy-MM-dd', inYard)

/**
 * Everything on the Reports page. `groomerId` narrows it to one groomer (null: everyone); `viewer` is who is looking,
 * for names (staffName: the admin is Office to staff).
 */
export function buildReport(tasks: Task[], staff: Staff[], range: ReportRange, now: Date, groomerId: string | null = null, viewer?: Staff | null, handovers: Handover[] = []): Report {
  const days = RANGE_DAYS[range]
  const before = BEFORE[range]
  const prevNow = subDays(now, days, inYard)
  const mine = groomerId ? tasks.filter((t) => t.assignedTo === groomerId) : tasks
  const done = doneSince(mine, rangeStart(range, now).getTime())
  const since = rangeStart(range, now).getTime()
  const handed = handovers.filter((h) => Date.parse(h.at) >= since && (!groomerId || h.fromId === groomerId))
  const spent = (list: Handover[]) => ({ handedOver: list.length, handedOverMin: Math.round(list.reduce((sum, h) => sum + minutes(h.startedAt, h.at), 0)) })
  const prev = doneSince(mine, rangeStart(range, prevNow).getTime(), prevNow.getTime())

  // Colour slots follow the groomer, not their rank, so the filter never repaints anyone.
  const groomers = reportPeople(staff)
  const slotOf = (id: string | null) => {
    const i = groomers.findIndex((s) => s.id === id)
    return i >= 0 && i < NAMED_SERIES ? i : OTHER_SLOT
  }
  const shown = groomerId ? groomers.filter((s) => s.id === groomerId) : groomers
  const named = shown.filter((s) => slotOf(s.id) < OTHER_SLOT)
  const otherJobs = done.filter((t) => slotOf(t.assignedTo) === OTHER_SLOT)
  const hasOther = shown.some((s) => slotOf(s.id) === OTHER_SLOT) || otherJobs.length > 0
  const series: Series[] = [
    ...named.map((s) => ({ id: s.id, name: s.name, slot: slotOf(s.id), total: done.filter((t) => t.assignedTo === s.id).length })),
    ...(hasOther
      ? [groomerId && !named.length ? { id: groomerId, name: shown[0]?.name ?? 'Other', slot: OTHER_SLOT, total: done.length } : { id: 'other', name: 'Other', slot: OTHER_SLOT, total: otherJobs.length }]
      : []),
  ]
  const seriesIndex = (t: Task) => series.findIndex((s) => s.slot === slotOf(t.assignedTo))

  // Columns: hours finished for today, days for 7 and 30 days.
  const byHour = range === 'today'
  const columns = byHour
    ? HOUR_SPAN.map((hour) => ({ key: String(hour), label: hourWords(hour), short: hourWords(hour), now: hour === yardHour(now.toISOString()) }))
    : Array.from({ length: days }, (_, i) => {
        const day = subDays(now, days - 1 - i, inYard)
        const last = i === days - 1
        return { key: dayKey(day), label: last ? 'Today' : format(day, 'EEE d', inYard), short: last ? 'Today' : format(day, 'EEEEE', inYard), now: last }
      })
  const columnOf = (t: Task) => (byHour ? String(yardHour(t.finishedAt!)) : dayKey(t.finishedAt!))
  const buckets: Bucket[] = columns.map(({ key, label, short, now: isNow }) => {
    const here = done.filter((t) => columnOf(t) === key)
    return {
      label,
      short,
      now: isNow,
      counts: series.map((_, i) => here.filter((t) => seriesIndex(t) === i).length),
      total: here.length,
      avgJobMin: average(here.map(work)),
      avgWaitMin: average(here.map(wait)),
    }
  })

  const started = done.map((t) => yardHour(t.startedAt!))
  const finished = done.map((t) => yardHour(t.finishedAt!))
  const hours = HOUR_SPAN.map((hour) => ({ hour, started: started.filter((h) => h === hour).length, finished: finished.filter((h) => h === hour).length }))
  const busiest = hours.reduce<(typeof hours)[number] | null>((best, h) => (h.started > (best?.started ?? 0) ? h : best), null)

  const priority: Record<Priority, number> = { high: 0, medium: 0, low: 0 }
  for (const t of done) priority[t.priority ?? 'medium']++

  // Every active groomer is listed (even with no jobs), then anyone else with jobs here; never the admin (Phase 13).
  const others = [...new Set([...done.map((t) => t.assignedTo), ...handed.map((h) => h.fromId)])].filter((id): id is string => !!id && !groomers.some((s) => s.id === id) && !staff.some((s) => s.id === id && isAdmin(s)))
  const rows = [...shown.map((s) => s.id), ...others].map((id): PersonRow => {
    const theirs = done.filter((t) => t.assignedTo === id)
    const role = staff.find((s) => s.id === id)?.role
    return {
      id,
      name: staffName(staff, id, 'Someone', viewer),
      role: role === 'groomer' || role === 'mechanic' ? role : null,
      slot: slotOf(id),
      jobsDone: theirs.length,
      avgJobMin: average(theirs.map(work)),
      avgWaitMin: average(theirs.map(wait)),
      onTime: onTimeCount(theirs),
      onTimeOf: withDoneBy(theirs).length,
      flagged: theirs.filter((t) => t.flagged).length,
      ...spent(handed.filter((h) => h.fromId === id)),
    }
  })

  const avgWaitMin = average(done.map(wait))
  const avgJobMin = average(done.map(work))
  const prevAvgWaitMin = average(prev.map(wait))
  const prevAvgJobMin = average(prev.map(work))
  const from = rangeStart(range, now)
  const sameMonth = format(from, 'MMM', inYard) === format(now, 'MMM', inYard)
  return {
    period: byHour ? format(now, 'EEE d MMM', inYard) : `${format(from, sameMonth ? 'EEE d' : 'EEE d MMM', inYard)} to ${format(now, 'EEE d MMM', inYard)}`,
    upTo: format(now, 'h:mm aaa', inYard),
    before,
    jobsDone: done.length,
    prevJobsDone: prev.length,
    jobsChange: jobsChange(done.length, prev.length, before),
    avgWaitMin,
    avgJobMin,
    prevAvgWaitMin,
    prevAvgJobMin,
    waitChange: minutesChange(avgWaitMin, prevAvgWaitMin, before),
    jobChange: minutesChange(avgJobMin, prevAvgJobMin, before),
    onTime: onTimeCount(done),
    onTimeOf: withDoneBy(done).length,
    onTimeShare: share(onTimeCount(done), withDoneBy(done).length),
    prevOnTimeShare: share(onTimeCount(prev), withDoneBy(prev).length),
    prevOnTime: onTimeCount(prev),
    prevOnTimeOf: withDoneBy(prev).length,
    series,
    buckets,
    hours,
    busiestStartHour: busiest?.hour ?? null,
    people: rows,
    priority,
    late: done.filter((t) => lateMinutes(t.doneBy, t.finishedAt!) !== null).length,
    flagged: done.filter((t) => t.flagged).length,
    ...spent(handed),
    flags: done.filter((t) => t.flagged).sort((a, b) => Date.parse(b.finishedAt!) - Date.parse(a.finishedAt!)),
  }
}

/** "2 started and handed over, 48 min spent", or "None started and handed over" (Phase 38). */
export const handedOverWords = ({ handedOver, handedOverMin }: Pick<PersonRow, 'handedOver' | 'handedOverMin'>): string =>
  handedOver ? `${handedOver} started and handed over, ${handedOverMin} min spent` : 'None started and handed over'

/** "Yesterday by this time", "The 7 days before": the period before at the start of a sentence. */
export const beforeWords = (r: Pick<Report, 'before'>): string => cap(r.before)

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
  /** Waiting but already started and put down for another job (Phase 38): still status "waiting", worded "paused". */
  paused: boolean
  /** Whole minutes after Done by, for a done job that finished late. */
  lateMin: number | null
}

export interface TodaySummary {
  done: number
  onTheGo: number
  /** Started and put down for another job; not counted in `waiting`. */
  paused: number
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
        paused: t.status === 'queued' && !!t.pausedAt,
        lateMin: t.status === 'done' ? lateMinutes(t.doneBy, t.finishedAt!) : null,
      }
    })
}

/** How many of these done jobs, and the average minutes from Start to Finish (jobs with no start time count but don't average). */
export function jobStats(done: Task[]): { jobsDone: number; avgJobMin: number | null } {
  return { jobsDone: done.length, avgJobMin: average(done.filter((t) => t.startedAt).map((t) => minutes(t.startedAt!, t.finishedAt!))) }
}

/** The Office ring (Phase 32): jobs done out of today's total (done, on the go and waiting), and the whole percent done (null with no jobs). */
export function todayRing({ done, onTheGo, paused = 0, waiting }: Pick<TodaySummary, 'done' | 'onTheGo' | 'waiting'> & { paused?: number }): { done: number; total: number; percent: number | null } {
  const total = done + onTheGo + paused + waiting
  return { done, total, percent: share(done, total) }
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
    paused: rows.filter((r) => r.paused).length,
    waiting: rows.filter((r) => r.status === 'waiting' && !r.paused).length,
    avgWaitMin: average(timed.map((t) => minutes(askedAt(t), t.startedAt!))),
    avgJobMin: average(timed.map(jobMin)),
    onTime: withDoneBy.filter((t) => lateMinutes(t.doneBy, t.finishedAt!) === null).length,
    onTimeOf: withDoneBy.length,
    groomers: staff
      .filter((s) => s.role === 'groomer' && s.active)
      .map((s) => ({ id: s.id, name: s.name, ...jobStats(done.filter((t) => t.assignedTo === s.id)) })),
  }
}
