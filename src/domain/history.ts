import { TZDate } from '@date-fns/tz'
import { format, startOfMonth, subDays } from 'date-fns'
import type { LogEntry } from '../data/store.ts'
import { inYard, YARD_TZ } from '../lib/time.ts'
import { staffName } from './permissions.ts'
import { DEPARTMENT_NAME } from './departments.ts'
import { jobLines } from './jobs.ts'
import { ALL_TASK_TYPES, OLD_TASK_TYPES, type Fuel, type Staff, type Task, type TaskType, type Yard } from './types.ts'

/**
 * Job history (Phase 6): every finished, cancelled and "sorted it myself" job, newest first. The filtering rules
 * live here once: the demo store matches rows with matchesHistory, and the Supabase store sends the same
 * toQuery() bounds to the job_history view, 50 rows at a time.
 */

export const HISTORY_PAGE = 50

export type HistoryKind = 'done' | 'cancelled' | 'sorted_myself'

export const KIND_LABEL: Record<HistoryKind, string> = { done: 'Done', cancelled: 'Cancelled', sorted_myself: 'Sorted it myself' }

export interface HistoryRow {
  id: string
  kind: HistoryKind
  /** Finished, cancelled, or when the asker chose to sort it themselves. */
  at: string
  /** Not known for "sorted it myself" (no job was made). */
  type: TaskType | null
  rego: string | null
  askedBy: string
  /** The groomer the job was for (Phase 8); null for "sorted it myself" or a job still for Any groomer. */
  groomer: string | null
  flagged: boolean
  details: string
  note: string | null
  /** What the job carried (Phase 36), for the lines under the title: its queue, the sender's department, the tank and the move. */
  job?: Pick<Task, 'team' | 'senderTeam' | 'fuel' | 'moveToYard' | 'moveToPlace' | 'backRego' | 'backToYard' | 'backToPlace'>
  /** A finished Move car: where each car went, as the car_moved log says it ("Moorhouse, row 2, bay 4"), the car and then the one brought back. */
  moved?: string[]
}

/** What the filter form holds, and the URL keeps. Dates are NZ days (yyyy-mm-dd). */
export interface HistoryFilters {
  from: string | null
  to: string | null
  type: TaskType | null
  askedBy: string | null
  groomer: string | null
  rego: string | null
  flagged: boolean
}

/** The filters as data queries need them: ISO bounds for NZ days (since included, before excluded). */
export interface HistoryQuery {
  since: string | null
  before: string | null
  type: TaskType | null
  askedBy: string | null
  groomer: string | null
  rego: string | null
  flaggedOnly: boolean
}

const DAY = /^\d{4}-\d{2}-\d{2}$/
const ID = /^[\w-]{1,64}$/
const cleanRego = (v: string | null) => v?.toUpperCase().replace(/\s+/g, '') ?? ''

export function readFilters(params: URLSearchParams): HistoryFilters {
  const day = (k: string) => (DAY.test(params.get(k) ?? '') ? params.get(k) : null)
  const type = params.get('type')
  const askedBy = params.get('asked')
  const groomer = params.get('groomer')
  const rego = cleanRego(params.get('rego'))
  return {
    from: day('from'),
    to: day('to'),
    type: ALL_TASK_TYPES.includes(type as TaskType) ? (type as TaskType) : null,
    askedBy: askedBy && ID.test(askedBy) ? askedBy : null,
    groomer: groomer && ID.test(groomer) ? groomer : null,
    rego: /^[A-Z0-9]{1,8}$/.test(rego) ? rego : null,
    flagged: params.get('flagged') === '1',
  }
}

export function writeFilters(f: HistoryFilters): URLSearchParams {
  const p = new URLSearchParams()
  if (f.from) p.set('from', f.from)
  if (f.to) p.set('to', f.to)
  if (f.type) p.set('type', f.type)
  if (f.askedBy) p.set('asked', f.askedBy)
  if (f.groomer) p.set('groomer', f.groomer)
  if (f.rego) p.set('rego', f.rego)
  if (f.flagged) p.set('flagged', '1')
  return p
}

/** Midnight at the yard at the start of an NZ day, `days` after it. */
function nzDay(day: string, days = 0): string {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(new TZDate(y, m - 1, d + days, YARD_TZ).getTime()).toISOString()
}

export function toQuery(f: HistoryFilters): HistoryQuery {
  return {
    since: f.from ? nzDay(f.from) : null,
    before: f.to ? nzDay(f.to, 1) : null,
    type: f.type,
    askedBy: f.askedBy,
    groomer: f.groomer,
    rego: f.rego ? cleanRego(f.rego) : null,
    flaggedOnly: f.flagged,
  }
}

export function matchesHistory(row: HistoryRow, q: HistoryQuery): boolean {
  const at = Date.parse(row.at)
  return (
    (!q.since || at >= Date.parse(q.since)) &&
    (!q.before || at < Date.parse(q.before)) &&
    (!q.type || row.type === q.type) &&
    (!q.askedBy || row.askedBy === q.askedBy) &&
    (!q.groomer || row.groomer === q.groomer) &&
    (!q.rego || (row.rego ?? '').includes(q.rego)) &&
    (!q.flaggedOnly || row.flagged)
  )
}

const iso = (at: string) => new Date(at).toISOString()

/**
 * History rows from the tasks and log the demo store holds (the job_history view does the same in Postgres). `log` is
 * the log as the viewer reads it; when each job was cancelled comes from `fullLog`, so a job the admin cancelled still
 * shows its time to staff who never see the admin's row (private.cancelled_at, Phase 26).
 */
export function historyRows(tasks: Task[], log: LogEntry[], fullLog: LogEntry[] = log): HistoryRow[] {
  const cancelledAt = new Map(fullLog.filter((e) => e.action === 'cancelled' && e.taskId).map((e) => [e.taskId!, e.at]))
  const jobs = tasks
    .filter((t) => t.status === 'done' || t.status === 'cancelled')
    .map((t): HistoryRow => ({
      id: t.id,
      kind: t.status === 'done' ? 'done' : 'cancelled',
      at: iso(t.status === 'done' ? t.finishedAt! : (cancelledAt.get(t.id) ?? t.createdAt)),
      type: t.type,
      rego: t.rego,
      askedBy: t.createdBy,
      groomer: t.assignedTo,
      flagged: t.flagged,
      details: t.details,
      note: t.finishNote,
      job: { team: t.team ?? 'groomers', senderTeam: t.senderTeam ?? null, fuel: t.fuel, moveToYard: t.moveToYard, moveToPlace: t.moveToPlace, backRego: t.backRego, backToYard: t.backToYard, backToPlace: t.backToPlace },
      moved: t.type === 'Move car' && t.status === 'done' ? movedWords(t, log) : undefined,
    }))
  const selfSorted = log
    .filter((e) => e.action === 'sorted_myself')
    .map((e): HistoryRow => ({
      id: `log-${iso(e.at)}-${e.staffId}`,
      kind: 'sorted_myself',
      at: iso(e.at),
      type: null,
      rego: e.rego,
      askedBy: e.staffId,
      groomer: null,
      flagged: false,
      details: '',
      note: null,
    }))
  return [...jobs, ...selfSorted].sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
}

/** The car_moved notes a finished Move car left: the finisher's entries for its cars, at the time it finished. */
function movedWords(t: Task, log: LogEntry[]): string[] {
  const at = Date.parse(t.finishedAt!)
  const noteOf = (rego: string | null) => log.find((e) => e.action === 'car_moved' && e.rego === rego && e.staffId === t.assignedTo && Math.abs(Date.parse(e.at) - at) <= 5000)?.note ?? ''
  return [noteOf(t.rego), ...(t.backRego ? [noteOf(t.backRego)] : [])]
}

/** The word before the person on a row: the driver of a Move car, who did a Fill tank or Service, the groomer for the rest. */
export const doerWord = (type: TaskType | null): string => (type === 'Move car' ? 'Driver' : type === 'Fill tank' || type === 'Service' ? 'Done by' : 'Groomer')

/** A retired job type: its rows keep their old name and a small "Old job type" chip. */
export const isOldType = (type: TaskType | null): boolean => (OLD_TASK_TYPES as readonly string[]).includes(type ?? '')

/** The sentence lines under a history row's title: the tank, where a Move car went and what was brought back (a Service job's Job details are its details). */
export function historyLines(r: HistoryRow, yards: Yard[]): string[] {
  const j = r.job
  if (!r.type || !j) return []
  const done = r.kind === 'done'
  const tank = (fuel: Fuel | null | undefined) => (done && fuel ? [`Tank filled, ${fuel}.`] : [])
  if (r.type === 'Fill tank' || r.type === 'Groom car') return tank(j.fuel)
  if (r.type !== 'Move car') return []
  const [first, second] = r.moved ?? []
  if (done && first) return [`To ${first}.${r.job?.backRego && second ? ` Brought ${j.backRego} back to ${second}.` : ''}`]
  return jobLines({ ...j, type: r.type }, yards).map((l) => `${l}.`)
}

/** The quiet line for a job its sender's department is known for ("Sent from Used cars"), else null. */
export const sentFrom = (r: HistoryRow): string | null => (r.job?.senderTeam ? `Sent from ${DEPARTMENT_NAME[r.job.senderTeam]}` : null)

interface HistoryDay {
  /** "Today", "Yesterday", or "Wed 18 Nov" (the year too when it isn't this year). */
  label: string
  rows: HistoryRow[]
}

/** Newest-first rows grouped under their day at the yard. Pure, so more rows added to the end only grow the right groups. */
export function groupByDay(rows: HistoryRow[], now: Date): HistoryDay[] {
  const day = (d: Date | string) => format(new TZDate(new Date(d), YARD_TZ), 'yyyy-MM-dd')
  const today = day(now)
  const yesterday = format(subDays(new TZDate(now, YARD_TZ), 1), 'yyyy-MM-dd')
  const days: (HistoryDay & { key: string })[] = []
  for (const row of rows) {
    const key = day(row.at)
    const last = days[days.length - 1]
    if (last?.key === key) last.rows.push(row)
    else {
      const sameYear = key.slice(0, 4) === today.slice(0, 4)
      const label = key === today ? 'Today' : key === yesterday ? 'Yesterday' : format(new TZDate(row.at, YARD_TZ), sameYear ? 'EEE d MMM' : 'EEE d MMM yyyy')
      days.push({ key, label, rows: [row] })
    }
  }
  return days.map(({ label, rows }) => ({ label, rows }))
}

/** For a car's history: when its last Groom job finished, and how many finished this month (NZ). */
export function carSummary(tasks: Task[], rego: string, now: Date): { lastGroomed: string | null; groomsThisMonth: number } {
  const grooms = tasks.filter((t) => t.rego === rego && t.type === 'Groom car' && t.status === 'done' && t.finishedAt)
  const monthStart = startOfMonth(now, inYard).getTime()
  const last = grooms.reduce<string | null>((latest, t) => (latest && Date.parse(latest) >= Date.parse(t.finishedAt!) ? latest : t.finishedAt), null)
  return {
    lastGroomed: last && iso(last),
    groomsThisMonth: grooms.filter((t) => Date.parse(t.finishedAt!) >= monthStart).length,
  }
}

/** A cell made safe for a spreadsheet: quoted when needed, and never read as a formula. */
function cell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

/** The managers' CSV export of the filtered list, made in the browser. Names as `viewer` sees them (staffName). */
export function historyCsv(rows: HistoryRow[], staff: Staff[], viewer?: Staff | null): string {
  const name = (id: string) => staffName(staff, id, 'Someone', viewer)
  const header = ['Date', 'Outcome', 'Job type', 'Rego', 'Asked by', 'Groomer', 'Flagged', 'Details', 'Note']
  const lines = rows.map((r) =>
    [
      format(new TZDate(r.at, YARD_TZ), 'yyyy-MM-dd HH:mm'),
      KIND_LABEL[r.kind],
      r.type ?? '',
      r.rego ?? '',
      name(r.askedBy),
      r.groomer ? name(r.groomer) : '',
      r.flagged ? 'Yes' : 'No',
      r.details,
      r.note ?? '',
    ].map(cell),
  )
  return [header, ...lines].map((l) => l.join(',') + '\r\n').join('')
}
