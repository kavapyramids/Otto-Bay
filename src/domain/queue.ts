import { format, parseISO } from 'date-fns'
import { yardMidnight } from '../lib/time.ts'
import { dueTime, forGroomers, isBooked, isLive, queueOrder, upNext } from '../../supabase/functions/_shared/alertRules.ts'
import { cleanCarNote } from './carNotes.ts'
import { NOTE_MAX } from './cars.ts'
import { eitherTeamType } from './jobs.ts'
import { isStarted, nameIs, staffName, workerRole, worksTeam } from './permissions.ts'
import type { Fuel, Handover, JobTeam, Staff, Task } from './types.ts'

/**
 * The queues, the one-job lock, start, claim, release and finish (plan section 2, Phase 8 lead's notes).
 * Each groomer and mechanic has their own queue and lock; a job for Any groomer or Any mechanic (assignedTo null) waits
 * on its queue's shared list (owner, 16 Dec 2026: the mechanics' queue is team 'service').
 * All functions are pure: they return new arrays and never change their input.
 */

// The queue order and Up next live with the alert rules so the send-alerts Edge Function uses the same ones.
// Re-exported here so every existing import keeps working.
export { dueTime, forGroomers, isBooked, isLive, queueOrder, upNext }

const ALREADY_ON = "You're already on it."
const OVER = 'This task is already over.'
const NOT_ON_BOARD = "Pick a groomer who's on the board, or Any groomer."
const MECHANIC_NOT_ON_BOARD = "Pick a mechanic who's on the board, or Any mechanic."
const NOBODY_ON_BOARD = "Pick a groomer or mechanic who's on the board, or Any."

/** Start and claim refuse a booked job before its day (the database says the same). "Sunday 29 November". */
function checkLive(t: Task, now: Date): void {
  if (t.scheduledFor !== null && !isLive(t, now))
    throw new Error(`This job is booked for ${format(parseISO(t.scheduledFor), 'EEEE d MMMM')}. It can't be started before then.`)
}

/** A name in a refusal, as `viewerId` sees it (the admin is Office to staff). */
const nameOf = (staff: Staff[], id: string | null, viewerId?: string) =>
  staffName(staff, id, 'Someone', staff.find((s) => s.id === viewerId))
/** "For" must be an active groomer (an active mechanic for the mechanics' queue), or null for Any. Same as private.lock_worker. */
function checkFor(staff: Staff[], assignedTo: string | null, team: JobTeam = 'groomers'): void {
  if (assignedTo === null || staff.some((s) => s.id === assignedTo && s.role === workerRole(team) && s.active)) return
  throw new Error(team === 'service' ? MECHANIC_NOT_ON_BOARD : NOT_ON_BOARD)
}

/** The queue a started job goes to when it is given to `to`, or a refusal. Same as private.lock_taker. */
function takerTeam(task: Task | undefined, staff: Staff[], to: string | null): JobTeam | undefined {
  if (!task || to === null) return task?.team
  if (!eitherTeamType(task.type)) {
    checkFor(staff, to, task.team)
    return task.team
  }
  const taker = staff.find((s) => s.id === to && s.active && (s.role === 'groomer' || s.role === 'mechanic'))
  if (!taker) throw new Error(NOBODY_ON_BOARD)
  return taker.role === 'mechanic' ? 'service' : 'groomers'
}

export function isBusy(tasks: Task[], groomerId: string): boolean {
  return tasks.some((t) => t.status === 'in_progress' && t.assignedTo === groomerId)
}

/**
 * The queue a person works from (My jobs, Up next): a groomer the groomers' jobs (Any groomer first, then their own), a
 * mechanic the mechanics' (Any mechanic first, then their own), the admin both. Same rule as worksTeam.
 */
export function workQueue(tasks: Task[], staff: Staff[], personId: string, now: Date = new Date()): Task[] {
  const me = staff.find((s) => s.id === personId)
  const groomers = !me || worksTeam(me, 'groomers') ? upNext(tasks, staff, personId, now) : []
  const service = me && worksTeam(me, 'service') ? upNext(tasks, staff, personId, now, 'service') : []
  // An Any job for either team is on both lists; the admin works both and sees it once.
  return [...new Set([...groomers, ...service])]
}

/** A person's "Now" card: their job in progress, or else the top of their Up next (Any-groomer jobs first). */
export function nowTask(tasks: Task[], staff: Staff[], groomerId: string, now: Date = new Date()): Task | undefined {
  return tasks.find((t) => t.status === 'in_progress' && t.assignedTo === groomerId) ?? workQueue(tasks, staff, groomerId, now)[0]
}

/** The "For" picker's default: that groomer (mechanic, for `team` service) when exactly one active one isn't Off, else Any (null). */
export function defaultFor(staff: Staff[], team: JobTeam = 'groomers'): string | null {
  const around = staff.filter((s) => s.role === workerRole(team) && s.active && s.shiftStatus !== 'off')
  return around.length === 1 ? around[0].id : null
}

export type LockChoice = 'queue' | 'self'

/**
 * The one-job lock, per groomer. A job for a free groomer, or for Any groomer, is queued straight away. When the
 * named groomer has a job in progress the asker must choose "Add to queue" or "I'll sort it myself" (which adds
 * nothing; the caller logs it). A job booked for a later day never asks: the lock is about now.
 */
export function placeRequest(
  tasks: Task[],
  staff: Staff[],
  task: Task,
  choice?: LockChoice,
  now: Date = new Date(),
): { tasks: Task[]; outcome: LockChoice | 'queued' } {
  checkFor(staff, task.assignedTo, task.team)
  if (task.assignedTo !== null && isLive(task, now) && isBusy(tasks, task.assignedTo) && !choice)
    throw new Error(`${nameOf(staff, task.assignedTo)} is busy: choose "Add to queue" or "I'll sort it myself".`)
  if (choice === 'self') return { tasks, outcome: 'self' }
  return { tasks: [...tasks, { ...task, status: 'queued' }], outcome: 'queued' }
}

function update(tasks: Task[], id: string, check: (t: Task) => void, change: Partial<Task> | ((t: Task) => Partial<Task>)): Task[] {
  const task = tasks.find((t) => t.id === id)
  if (!task) throw new Error(`Unknown task: ${id}`)
  check(task)
  return tasks.map((t) => (t.id === id ? { ...t, ...(typeof change === 'function' ? change(t) : change) } : t))
}

/** This person's job on the go, which starting another one pauses (Phase 38). */
export const jobOnTheGo = (tasks: Task[], personId: string): Task | undefined => tasks.find((t) => t.status === 'in_progress' && t.assignedTo === personId)

/** Pauses it: queued again for the same person, the start time kept. Same as private.pause_current. */
const pauseCurrent = (tasks: Task[], personId: string, now: Date): Task[] =>
  tasks.map((t) => (t.status === 'in_progress' && t.assignedTo === personId ? { ...t, status: 'queued', pausedAt: now.toISOString() } : t))

/**
 * Start is for the groomer's own queued job; an Any-groomer job is taken with claimTask. Starting one pauses the job they
 * have on the go, and starting a paused job resumes it: its first start time stays, so the clock never stopped (Phase 38).
 */
export function startTask(tasks: Task[], groomerId: string, id: string, now: Date): Task[] {
  if (jobOnTheGo(tasks, groomerId)?.id === id) throw new Error(ALREADY_ON)
  return update(
    pauseCurrent(tasks, groomerId, now),
    id,
    (t) => {
      if (t.status !== 'queued') throw new Error('Only a queued task can be started.')
      if (t.assignedTo !== groomerId) throw new Error("That job isn't in your queue.")
      checkLive(t, now)
    },
    (t) => ({ status: 'in_progress', startedAt: t.pausedAt ? t.startedAt : now.toISOString(), pausedAt: null }),
  )
}

/**
 * "I'm on it": a groomer takes an Any-groomer job, assigned and started in one step (claim_task in the database, so two
 * taps at once can't both win). The loser hears who got it. Their own job on the go is paused (Phase 38); a job for
 * either team joins the queue of whoever takes it.
 */
export function claimTask(tasks: Task[], staff: Staff[], groomerId: string, id: string, now: Date): Task[] {
  if (jobOnTheGo(tasks, groomerId)?.id === id) throw new Error(ALREADY_ON)
  const me = staff.find((s) => s.id === groomerId)
  return update(
    pauseCurrent(tasks, groomerId, now),
    id,
    (t) => {
      if (t.status === 'in_progress') throw new Error(`${nameIs(nameOf(staff, t.assignedTo, groomerId))} already on it.`)
      if (t.status !== 'queued') throw new Error(OVER)
      if (t.assignedTo !== null) throw new Error(`That job is for ${nameOf(staff, t.assignedTo, groomerId)}.`)
      if (me && !t.eitherTeam && !worksTeam(me, t.team ?? 'groomers')) throw new Error(t.team === 'service' ? 'That job is for the mechanics.' : 'That job is for the groomers.')
      checkLive(t, now)
    },
    (t) => ({
      status: 'in_progress',
      assignedTo: groomerId,
      startedAt: now.toISOString(),
      ...(t.eitherTeam && { eitherTeam: false, team: me?.role === 'mechanic' ? 'service' : me?.role === 'groomer' ? 'groomers' : t.team }),
    }),
  )
}

/** A started job waiting again, for `to` or Any: the next person's time starts when they tap Start. */
const requeued = (t: Task, to: string | null, team: JobTeam | undefined): Partial<Task> => ({
  status: 'queued',
  startedAt: null,
  pausedAt: null,
  assignedTo: to,
  team,
  eitherTeam: to === null && eitherTeamType(t.type),
})

/**
 * Put a started job (in progress or paused) back in the queue (who may is canRelease's call): queued again, start time
 * cleared, for `to` (the same person or another, by giveToGroup's rule) or null for Any. Frees that person's one-job lock.
 */
export function releaseTask(tasks: Task[], staff: Staff[], id: string, to: string | null): Task[] {
  const team = takerTeam(tasks.find((t) => t.id === id), staff, to)
  return update(
    tasks,
    id,
    (t) => {
      if (!isStarted(t)) throw new Error('Only a job in progress can be put back.')
    },
    (t) => requeued(t, to, team),
  )
}

/** The handover note as it is stored, or null when blank; throws when it is over the cap. Same cleaning as a car note. */
export function cleanHandoverNote(note: string | null | undefined): string | null {
  const text = cleanCarNote(note ?? '')
  if ([...text].length > NOTE_MAX) throw new Error(`A note can be up to ${NOTE_MAX} characters.`)
  return text || null
}

/**
 * Can't finish (Phase 38; who may is canHandOver's call): a started job goes to someone else or to Any, waiting in their
 * queue. The handover keeps who was on it, since when and the note. Same rules and words as hand_over.
 */
export function handOver(tasks: Task[], staff: Staff[], byId: string, id: string, to: string | null, note: string | null, now: Date): { tasks: Task[]; handover: Handover } {
  const cleaned = cleanHandoverNote(note)
  const task = tasks.find((t) => t.id === id)
  const team = takerTeam(task, staff, to)
  const moved = update(
    tasks,
    id,
    (t) => {
      if (t.status === 'done' || t.status === 'cancelled') throw new Error(OVER)
      if (!isStarted(t)) throw new Error('Only a job that has been started can be handed over.')
      if (to !== null && to === t.assignedTo) throw new Error('That job is already theirs. Pick someone else, or Any.')
    },
    (t) => requeued(t, to, team),
  )
  return { tasks: moved, handover: { taskId: id, byId, fromId: task!.assignedTo!, toId: to, startedAt: task!.startedAt!, at: now.toISOString(), note: cleaned } }
}

/**
 * Part done (Phase 38): the newest handover of a job that is still open, for "From Eyad" and the note; undefined when it
 * was never handed over or is over.
 */
export function partDone(handovers: Handover[], task: Pick<Task, 'id' | 'status'>): Handover | undefined {
  if (task.status !== 'queued' && task.status !== 'in_progress') return undefined
  return handovers.filter((h) => h.taskId === task.id).reduce<Handover | undefined>((a, b) => (a && Date.parse(a.at) > Date.parse(b.at) ? a : b), undefined)
}

/**
 * Off and Hide: that groomer's queued jobs move to Any groomer. Jobs in progress stay, and so do paused ones (Phase 38). `moved` is for the log.
 * Going Off passes `liveAt` (now): a job booked for a later day stays with the groomer it names (Karlos). Hide and
 * a turned-off login pass null and move every queued job: the person is gone. The database does the same.
 */
export function moveQueuedToAny(tasks: Task[], groomerId: string, liveAt: Date | null): { tasks: Task[]; moved: string[] } {
  const moves = (t: Task) => t.status === 'queued' && !t.pausedAt && t.assignedTo === groomerId && (liveAt === null || isLive(t, liveAt))
  return {
    tasks: tasks.map((t) => (moves(t) ? { ...t, assignedTo: null } : t)),
    moved: tasks.filter(moves).map((t) => t.id),
  }
}

export interface FinishDetails {
  note?: string
  flagged?: boolean
  /** Fill tank (or a Groom with Fill the tank too): what it was filled to. Missing keeps what was asked. */
  fuel?: Fuel | null
  /** Move car: the bay picked for the car, and for the car to bring back, when they go to a yard. */
  slot?: string | null
  backSlot?: string | null
}

/** The finish note's cap: the tasks.finish_note check in the database, the textarea, and the demo all use it. */
export const FINISH_NOTE_MAX = 500

/** The trimmed note (null when blank), or throws when it is over the cap. Demo and live both call this. */
export function cleanFinishNote(note: string | undefined): string | null {
  const v = note?.trim() ?? ''
  if (v.length > FINISH_NOTE_MAX) throw new Error(`A note can be up to ${FINISH_NOTE_MAX} characters.`)
  return v || null
}

/** A groomer finishes their own job in progress, with an optional note and "flag a problem" tick. The next task is then nowTask(). */
export function finishTask(tasks: Task[], groomerId: string, id: string, now: Date, details: FinishDetails = {}): Task[] {
  return update(
    tasks,
    id,
    (t) => {
      if (t.status !== 'in_progress' || t.assignedTo !== groomerId) throw new Error('Only your job in progress can be finished.')
    },
    {
      status: 'done',
      finishedAt: now.toISOString(),
      finishNote: cleanFinishNote(details.note),
      flagged: details.flagged ?? false,
    },
  )
}

/** What the office can change on a queued task, "For" and the booked day included (the full value: null makes it ready now). The type stays: a different job is a new task. */
/** Phase 36's fields, all optional: leave them all out and the job keeps its own (the old screens do). */
export type JobChanges = Partial<Pick<Task, 'team' | 'fuel' | 'moveToYard' | 'moveToPlace' | 'backRego' | 'backToYard' | 'backToPlace'>>
export type TaskChanges = Pick<Task, 'details' | 'rego' | 'priority' | 'startBy' | 'doneBy' | 'assignedTo' | 'scheduledFor'> & JobChanges

const STALE_EDIT = 'Someone just changed this job. Check it and try again.'

/**
 * Who may edit is permissions.ts's call; this only refuses tasks that have started or are over, a "For" that isn't
 * an active groomer, and changes made from an old copy: `expectedEditedAt` is the editedAt the person was looking at.
 * The queues re-sort themselves; editing "For" never asks the lock question. A paused job keeps its person and its day (Phase 38).
 */
export function editTask(tasks: Task[], staff: Staff[], id: string, changes: TaskChanges, now: Date, expectedEditedAt: string | null): Task[] {
  checkFor(staff, changes.assignedTo, changes.team ?? tasks.find((t) => t.id === id)?.team)
  return update(
    tasks,
    id,
    (t) => {
      if (t.status !== 'queued') throw new Error('Only a queued task can be changed.')
      if (t.editedAt !== expectedEditedAt) throw new Error(STALE_EDIT)
      if (!t.pausedAt) return
      if (changes.assignedTo !== t.assignedTo || (changes.team ?? t.team) !== t.team) throw new Error('This job is paused. Hand it over instead of changing who it is for.')
      if (changes.scheduledFor !== t.scheduledFor) throw new Error("A paused job can't be booked for another day.")
    },
    (t) => ({
      ...changes,
      editedAt: now.toISOString(),
      ...(t.eitherTeam && { eitherTeam: changes.assignedTo === null && (changes.team ?? t.team) === t.team }),
    }),
  )
}

/** Who may cancel is permissions.ts's call; this only refuses tasks that are already over. */
export function cancelTask(tasks: Task[], id: string): Task[] {
  return update(
    tasks,
    id,
    (t) => {
      if (t.status === 'done' || t.status === 'cancelled') throw new Error(OVER)
    },
    { status: 'cancelled', pausedAt: null },
  )
}

/** A groomer's "Done today": tasks finished since midnight at the yard (NZ), newest first. All groomers' without an id. */
export function doneToday(tasks: Task[], now: Date, groomerId?: string): Task[] {
  const midnight = yardMidnight(now)
  return tasks
    .filter((t) => t.status === 'done' && t.finishedAt !== null && Date.parse(t.finishedAt) >= midnight.getTime())
    .filter((t) => groomerId === undefined || t.assignedTo === groomerId)
    .sort((a, b) => Date.parse(b.finishedAt!) - Date.parse(a.finishedAt!))
}
