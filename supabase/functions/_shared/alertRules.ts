/**
 * The queue order and the alert rules, in one place for both sides:
 * - the app (src/domain/queue.ts re-exports the queue order; src/domain/alerts.ts makes the in-app banners),
 * - the send-alerts Edge Function (Deno), which sends the same alerts as Web Push when the app is closed.
 * No imports on purpose: Deno and Vite both read this file as it is, and files outside supabase/functions
 * aren't bundled when a function is deployed. The types are only the fields the rules read.
 */

export type Priority = 'low' | 'medium' | 'high'

/** What the queue order reads from a task. */
export interface QueueTask {
  id: string
  status: string
  /** Blank counts as medium. */
  priority: Priority | null
  createdBy: string
  createdAt: string
  startBy: string | null
  doneBy: string | null
  /** The groomer it's for (staff id), or null for Any groomer. */
  assignedTo: string | null
}

/** What the alert text reads from a task. */
export interface AlertTask extends QueueTask {
  type: string
  rego: string | null
  flagged: boolean
  finishNote: string | null
}

export interface AlertStaff {
  id: string
  name: string
  role: string
  /** 3 GM, 2 manager, 1 sales, 0 groomer. Breaks priority ties in the queue. */
  rank: number
  /** Turned-off logins never get alerts. */
  active: boolean
  /** 'on_shift', 'on_break' or 'off'. Only groomers On shift hear about Any-groomer jobs. */
  shiftStatus: string
}

/** One task_log row. */
export interface AlertEntry {
  at: string
  staffId: string
  action: string
  taskId: string | null
  /** Why a job moved to Any groomer ("Eyad is off"), or a car note. */
  note: string | null
}

export const PRIORITY_ORDER = { high: 0, medium: 1, low: 2 } as const

/** The earlier of Start by and Done by, or null when the task has no time. Shared with urgency.ts. */
export function dueTime(task: Pick<QueueTask, 'startBy' | 'doneBy'>): string | null {
  const times = [task.startBy, task.doneBy].filter((t): t is string => t !== null)
  return times.length ? times.reduce((a, b) => (Date.parse(a) <= Date.parse(b) ? a : b)) : null
}

/**
 * Queued tasks in the order the groomer works them. Each rule only breaks ties left by the one before:
 * 1. priority (blank counts as Medium), 2. asker's rank, 3. timed tasks first, earliest first, 4. oldest first.
 */
export function queueOrder<T extends QueueTask>(tasks: readonly T[], staff: readonly Pick<AlertStaff, 'id' | 'rank'>[]): T[] {
  const rank = (task: T) => staff.find((s) => s.id === task.createdBy)?.rank ?? 0
  const time = (task: T) => {
    const due = dueTime(task)
    return due === null ? Infinity : Date.parse(due)
  }
  return tasks
    .filter((t) => t.status === 'queued')
    .sort(
      (a, b) =>
        PRIORITY_ORDER[a.priority ?? 'medium'] - PRIORITY_ORDER[b.priority ?? 'medium'] ||
        rank(b) - rank(a) ||
        // Infinity - Infinity is NaN, so two untimed tasks fall through to the next rule.
        time(a) - time(b) ||
        Date.parse(a.createdAt) - Date.parse(b.createdAt),
    )
}

/** One groomer's "Up next" (Phase 8): the Any-groomer jobs (the shared list) first, then their own, each in queueOrder. */
export function upNext<T extends QueueTask>(tasks: readonly T[], staff: readonly Pick<AlertStaff, 'id' | 'rank'>[], groomerId: string): T[] {
  const queueFor = (id: string | null) => queueOrder(tasks.filter((t) => t.assignedTo === id), staff)
  return [...queueFor(null), ...queueFor(groomerId)]
}

const NZ_CLOCK = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Pacific/Auckland',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  hourCycle: 'h12',
})

function nzParts(date: Date): Record<string, string> {
  return Object.fromEntries(NZ_CLOCK.formatToParts(date).map((p) => [p.type, p.value]))
}

/**
 * "2:30 pm", or "12:30 am tomorrow" when it's tomorrow at the yard: always NZ time, whatever the clock of the
 * device or server (the Edge Function runs in UTC). Prints like date-fns `h:mm aaa`.
 */
export function nzTime(iso: string, now: Date): string {
  const due = nzParts(new Date(iso))
  const today = nzParts(now)
  const tomorrow = new Date(Date.UTC(Number(today.year), Number(today.month) - 1, Number(today.day) + 1))
  const isTomorrow =
    Number(due.year) === tomorrow.getUTCFullYear() && Number(due.month) === tomorrow.getUTCMonth() + 1 && Number(due.day) === tomorrow.getUTCDate()
  return `${due.hour}:${due.minute} ${due.dayPeriod.toLowerCase()}${isTomorrow ? ' tomorrow' : ''}`
}

/** Same for the same change on every device and the server: the in-app banner id and the push tag, so the OS replaces instead of doubling. */
export const entryId = (e: AlertEntry): string => `${e.at}|${e.staffId}|${e.action}|${e.taskId ?? ''}`

export interface AlertInput {
  /** The entry's task as it is now, and every queued task (for "top of your queue"). Others are ignored. */
  tasks: readonly AlertTask[]
  staff: readonly AlertStaff[]
  /**
   * Was the entry's task first in this person's Up next before this change? The app compares before and after. The Edge Function
   * only sees after, so it passes false: an edited High job that is now on top always alerts (Karlos's call).
   */
  topBefore: boolean
  now: Date
}

export interface AlertText {
  text: string
  /** Only the groomer's alerts make a sound (and go out as urgent pushes). */
  sound: boolean
}

const title = (t: AlertTask) => `${t.type}${t.rego ? ` ${t.rego}` : ''}`
/** "GBA202's job", or "Your Groom car job" when the job has no rego (Phase 8 lead's notes). */
const jobName = (t: AlertTask) => (t.rego ? `${t.rego}'s job` : `Your ${t.type} job`)
const isBoss = (s: AlertStaff) => s.role === 'manager' || s.role === 'gm'

/**
 * What `me` hears about one log entry, or null (Phase 5 handoff, task 1; Phase 8 for more than one groomer):
 * - a groomer: a new job for them, or for Any groomer while they're On shift; an edited High job that is now
 *   first in their own Up next;
 * - the person who asked: their job started, claimed, moved to Any groomer, put back in the queue, finished or flagged;
 * - Tracy and RJ (manager, GM): any job flagged.
 * Nobody hears about their own actions, and turned-off logins hear nothing.
 */
export function alertFor(me: AlertStaff, e: AlertEntry, input: AlertInput): AlertText | null {
  if (!me.active || e.staffId === me.id) return null
  const task = input.tasks.find((t) => t.id === e.taskId)
  if (!task) return null
  const name = (id: string | null) => input.staff.find((s) => s.id === id)?.name ?? 'Someone'
  const actor = name(e.staffId)
  const groomer = me.role === 'groomer'
  const forMe = task.assignedTo === me.id || (task.assignedTo === null && me.shiftStatus === 'on_shift')
  const mine = task.createdBy === me.id
  const say = (text: string): AlertText => ({ text, sound: groomer })

  if (e.action === 'created' && groomer && forMe) {
    const [kind, when] = task.startBy ? ['start by', task.startBy] : task.doneBy ? ['done by', task.doneBy] : [null, null]
    const timed = kind && when ? `, ${kind} ${nzTime(when, input.now)}` : ''
    return say(`${task.priority === 'high' ? 'Urgent job' : 'New job'} from ${actor}: ${title(task)}${timed}`)
  }
  if (e.action === 'edited' && groomer && task.priority === 'high') {
    const topNow = upNext(input.tasks, input.staff, me.id)[0]?.id === task.id
    return topNow && !input.topBefore ? say(`${actor} moved ${title(task)} to the top of your queue`) : null
  }
  if (e.action === 'started' && mine) return say(`${actor} started ${title(task)}`)
  if (e.action === 'claimed' && mine) return say(`${actor}'s on ${task.rego ?? task.type}`)
  if (e.action === 'reassigned' && mine) return say(`${jobName(task)} moved to Any groomer${e.note ? `: ${e.note}` : ''}.`)
  if (e.action === 'released' && mine) {
    return say(`${jobName(task)} is back in the queue for ${task.assignedTo === null ? 'Any groomer' : name(task.assignedTo)}.`)
  }
  if (e.action === 'finished' && task.flagged && (mine || isBoss(me))) {
    return say(`${actor} flagged ${task.rego ?? task.type}${task.finishNote ? `: ${task.finishNote}` : ''}`)
  }
  if (e.action === 'finished' && mine) return say(`${actor} finished ${title(task)}`)
  return null
}
