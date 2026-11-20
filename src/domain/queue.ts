import { yardMidnight } from '../lib/time.ts'
import type { Staff, Task } from './types.ts'

/**
 * The queue, the one-job lock, start and finish (plan section 2).
 * All functions are pure: they return new arrays and never change their input.
 */

const PRIORITY_ORDER = { high: 0, medium: 1, low: 2 } as const

/** The earlier of Start by and Done by, or null when the task has no time. Shared with urgency.ts. */
export function dueTime(task: Task): string | null {
  const times = [task.startBy, task.doneBy].filter((t): t is string => t !== null)
  return times.length ? times.reduce((a, b) => (Date.parse(a) <= Date.parse(b) ? a : b)) : null
}

/**
 * Queued tasks in the order the groomer works them. Each rule only breaks ties left by the one before:
 * 1. priority (blank counts as Medium), 2. asker's rank, 3. timed tasks first, earliest first, 4. oldest first.
 */
export function queueOrder(tasks: Task[], staff: Staff[]): Task[] {
  const rank = (task: Task) => staff.find((s) => s.id === task.createdBy)?.rank ?? 0
  const time = (task: Task) => {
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

export function isBusy(tasks: Task[]): boolean {
  return tasks.some((t) => t.status === 'in_progress')
}

/** The groomer's "Now" card: the task in progress, or else the top of the queue waiting for Start. */
export function nowTask(tasks: Task[], staff: Staff[]): Task | undefined {
  return tasks.find((t) => t.status === 'in_progress') ?? queueOrder(tasks, staff)[0]
}

export type LockChoice = 'queue' | 'self'

/**
 * The one-job lock. A free groomer gets the task queued straight away. A busy groomer means the asker
 * must choose "Add to queue" or "I'll sort it myself" (which adds nothing; the caller logs it).
 */
export function placeRequest(tasks: Task[], task: Task, choice?: LockChoice): { tasks: Task[]; outcome: LockChoice | 'queued' } {
  if (isBusy(tasks) && !choice) throw new Error('The groomer is busy: choose "Add to queue" or "I\'ll sort it myself".')
  if (choice === 'self') return { tasks, outcome: 'self' }
  return { tasks: [...tasks, { ...task, status: 'queued' }], outcome: 'queued' }
}

function update(tasks: Task[], id: string, check: (t: Task) => void, change: Partial<Task>): Task[] {
  const task = tasks.find((t) => t.id === id)
  if (!task) throw new Error(`Unknown task: ${id}`)
  check(task)
  return tasks.map((t) => (t.id === id ? { ...t, ...change } : t))
}

export function startTask(tasks: Task[], id: string, now: Date): Task[] {
  if (isBusy(tasks)) throw new Error('The groomer is busy: finish the current task first.')
  return update(
    tasks,
    id,
    (t) => {
      if (t.status !== 'queued') throw new Error('Only a queued task can be started.')
    },
    { status: 'in_progress', startedAt: now.toISOString() },
  )
}

export interface FinishDetails {
  note?: string
  flagged?: boolean
}

/** Finish with an optional note and "flag a problem" tick. The next task is then nowTask(). */
export function finishTask(tasks: Task[], id: string, now: Date, details: FinishDetails = {}): Task[] {
  return update(
    tasks,
    id,
    (t) => {
      if (t.status !== 'in_progress') throw new Error('Only the task in progress can be finished.')
    },
    {
      status: 'done',
      finishedAt: now.toISOString(),
      finishNote: details.note?.trim() || null,
      flagged: details.flagged ?? false,
    },
  )
}

/** What the office can change on a queued task. The type stays: a different job is a new task. */
export type TaskChanges = Pick<Task, 'details' | 'rego' | 'priority' | 'startBy' | 'doneBy'>

export const STALE_EDIT = 'Someone just changed this job. Check it and try again.'

/**
 * Who may edit is permissions.ts's call; this only refuses tasks that have started or are over, and changes made
 * from an old copy: `expectedEditedAt` is the editedAt the person was looking at. The queue re-sorts itself.
 */
export function editTask(tasks: Task[], id: string, changes: TaskChanges, now: Date, expectedEditedAt: string | null): Task[] {
  return update(
    tasks,
    id,
    (t) => {
      if (t.status !== 'queued') throw new Error('Only a queued task can be changed.')
      if (t.editedAt !== expectedEditedAt) throw new Error(STALE_EDIT)
    },
    { ...changes, editedAt: now.toISOString() },
  )
}

/** Who may cancel is permissions.ts's call; this only refuses tasks that are already over. */
export function cancelTask(tasks: Task[], id: string): Task[] {
  return update(
    tasks,
    id,
    (t) => {
      if (t.status === 'done' || t.status === 'cancelled') throw new Error('This task is already over.')
    },
    { status: 'cancelled' },
  )
}

/** The groomer's "Done today": tasks finished since midnight at the yard (NZ), newest first. */
export function doneToday(tasks: Task[], now: Date): Task[] {
  const midnight = yardMidnight(now)
  return tasks
    .filter((t) => t.status === 'done' && t.finishedAt !== null && Date.parse(t.finishedAt) >= midnight.getTime())
    .sort((a, b) => Date.parse(b.finishedAt!) - Date.parse(a.finishedAt!))
}
