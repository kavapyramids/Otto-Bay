import { carLabel, STATUS_LABEL } from './cars.ts'
import type { Car, CarStatus, Fuel, JobTeam, Task, TaskType, Yard } from './types.ts'

/**
 * The job rules of Phase 36, the same as the database (20261223000100_jobs.sql): the fields each job type takes, which
 * cars can take a job, and what a job does to its car's status when it is sent, finished or cancelled.
 */

/** A job's own fields, cleaned (private.job_fields). Fields a type doesn't use are null. */
/** The refusal for a missing or odd fuel level; the form shows it beside Half and Full. */
export const PICK_FUEL = 'Pick Half or Full.'

export interface JobFields {
  team: JobTeam
  /** What the sender typed ("Job details"), cleaned; required for Service (owner, 16 Dec 2026). */
  details: string
  fuel: Fuel | null
  moveToYard: string | null
  moveToPlace: string | null
  backRego: string | null
  backToYard: string | null
  backToPlace: string | null
}

/** What a form sends: anything may be missing or untidy. */
export type JobFieldsDraft = Partial<{ [K in keyof JobFields]: string | null }>

/** "Groom" for Groom car in words, the rest by their type. */
export const jobKind = (type: TaskType): string => (type === 'Groom car' ? 'Groom' : type)

/** The jobs a groomer or a mechanic can do (Phase 38): handed over or put back, they go to either team. Same as private.either_team_type. */
export const eitherTeamType = (type: TaskType): boolean => type === 'Move car' || type === 'Fill tank' || type === 'Other'

const isOpen = (t: Task) => t.status === 'queued' || t.status === 'in_progress'
/** Text-direction controls (U+202A to U+202E, U+2066 to U+2069), taken out of what people type (review L-C). */
const BIDI_CONTROLS = /[\u202A-\u202E\u2066-\u2069]/g
const text = (s: string | null | undefined): string => s?.replace(BIDI_CONTROLS, '').trim() ?? ''
// eslint-disable-next-line no-control-regex -- matching control characters is the point (as yards.ts)
const blank = (s: string | null | undefined): string | null => text(s?.replace(/[\u0000-\u001f\u007f]/g, ' ')) || null
const fail = (words: string): never => {
  throw new Error(words)
}

/** The words when a Service job has no Job details. */
export const SAY_JOB_DETAILS = 'Say what needs doing in Job details.'

/**
 * Checks and cleans a job's fields for its type, with the database's words; `rego` is already tidied. Service jobs are
 * the mechanics' (team service), Groom jobs the groomers'; the rest go to either. No team: Service's or the groomers'.
 */
export function cleanJobFields(type: TaskType, rego: string | null, f: JobFieldsDraft, yards: Yard[]): JobFields {
  const team = (f.team ?? (type === 'Service' ? 'service' : 'groomers')) as JobTeam
  if (team !== 'groomers' && team !== 'service') fail('Pick the groomers or the mechanics.')
  if (type === 'Service' && team !== 'service') fail('Service jobs are for the mechanics.')
  if (type === 'Groom car' && team !== 'groomers') fail('Groom jobs are for the groomers.')
  const details = text(f.details)
  if (details.length > 200) fail('Job details can be up to 200 characters.')
  if (type === 'Service' && !details) fail(SAY_JOB_DETAILS)
  const out: JobFields = { team, details, fuel: null, moveToYard: null, moveToPlace: null, backRego: null, backToYard: null, backToPlace: null }
  if (type === 'Groom car' || type === 'Fill tank') {
    const fuel = blank(f.fuel)?.toLowerCase() ?? null
    if ((fuel === null && type === 'Fill tank') || (fuel !== null && fuel !== 'half' && fuel !== 'full')) fail(PICK_FUEL)
    out.fuel = fuel as Fuel | null
  }
  if (type !== 'Move car') return out
  if (!rego) fail('Pick a car on the Cars list.')
  const isYard = (id: string | null) => id !== null && yards.some((y) => y.id === id)
  out.moveToYard = blank(f.moveToYard)
  out.moveToPlace = blank(f.moveToPlace)
  out.backRego = blank(f.backRego)?.toUpperCase() ?? null
  if (out.backRego !== null) {
    if (!/^[A-Z0-9]{1,8}$/.test(out.backRego)) fail('Regos are letters and numbers, up to 8.')
    if (out.backRego === rego?.toUpperCase()) fail('Pick a different car to bring back.')
    out.backToYard = blank(f.backToYard)
    out.backToPlace = blank(f.backToPlace)
  }
  if ([out.moveToPlace, out.backToPlace].some((p) => p !== null && p.length > 60)) fail('A place can be up to 60 characters.')
  const one = (yard: string | null, place: string | null) => (yard === null) !== (place === null) && (yard === null || isYard(yard))
  if (!one(out.moveToYard, out.moveToPlace)) fail('Pick a yard or Another place.')
  if (out.backRego !== null && !one(out.backToYard, out.backToPlace)) fail('Pick a yard or Another place for the car to bring back.')
  return out
}

/**
 * The car a job of `type` is for (private.job_car): a picked-up car takes no job, Move car needs a car on the Cars list,
 * and a car has one open job of each kind at most (the car to bring back counts for Move car). Returns the car, or
 * undefined for no rego or a rego that isn't on the list. `taskId` is the job being changed, which doesn't count.
 */
export function checkJobCar(tasks: Task[], cars: Car[], goneCars: Car[], type: TaskType, rego: string | null, taskId: string | null): Car | undefined {
  if (!rego) return undefined
  const gone = goneCars.find((c) => c.rego === rego && c.pickedUpAt)
  if (gone) fail(`${carLabel(gone)} has been picked up, so it cannot take a job.`)
  const car = cars.find((c) => c.rego === rego)
  if (!car && type === 'Move car') fail(`Move car needs a car that is on the Cars list. ${rego} is not on it.`)
  const twice = tasks.some((t) => isOpen(t) && t.id !== taskId && t.type === type && (t.rego === rego || t.backRego === rego))
  if (twice) fail(`${car ? carLabel(car) : rego} already has a ${jobKind(type)} job waiting.`)
  return car
}

const keepsStatus = (type: TaskType) => type === 'Groom car' || type === 'Service'

/**
 * Sending a Groom or Service job: the status to bring back on cancel. Every open Groom or Service job on a car holds the
 * same one, so a new job copies the car's other open job's, else the car's status now (database review, M1). A job sent
 * before Phase 36 saved none, so only a saved one is copied (review L-A).
 */
export function statusBeforeOnSend(type: TaskType, car: Car | undefined, tasks: Task[]): CarStatus | null {
  if (!car || !keepsStatus(type)) return null
  return tasks.find((t) => isOpen(t) && keepsStatus(t.type) && t.rego === car.rego && t.statusBefore)?.statusBefore ?? car.status
}

/** What a car goes back to when its service is done (Phase 38): the status from before it, or Needs groom when that isn't known. */
const beforeService = (before: CarStatus | null | undefined): CarStatus => (before && before !== 'needs_service' ? before : 'needs_groom')

/**
 * After a Groom or Service job finishes (flagged or not), what the car's other open Groom or Service jobs hold as the
 * status to bring back: what the finished job alone leaves (Service: the status from before it, Phase 38). Returns `tasks` with those rows updated (M1). Every one of
 * them, a job from before Phase 36 with none saved included; only a flagged Groom job that saved none can't say, so the
 * other job keeps its own (review L-B, as finish_task).
 */
export function afterFinishStatusBefore(tasks: Task[], task: Task): Task[] {
  if (!keepsStatus(task.type)) return tasks
  const before = task.statusBefore ?? null
  const left = (own: CarStatus | null): CarStatus | null => {
    if (!task.flagged) return task.type === 'Service' ? beforeService(own ?? before) : 'ready'
    if (task.type === 'Service') return 'needs_service'
    if (before === null) return own
    return before === 'ready' ? 'needs_groom' : before
  }
  return tasks.map((t) => (t.id !== task.id && isOpen(t) && keepsStatus(t.type) && t.rego === task.rego ? { ...t, statusBefore: left(t.statusBefore ?? null) } : t))
}

/**
 * Registering a stock car renames its open jobs (those from `since`) to the new rego. Refused when that would leave the
 * rego with two open jobs of one kind (private.rename_back_rego). `tasks` are the jobs before the rename.
 */
export function renameClashProblem(tasks: Task[], oldKey: string, newKey: string, since: string): string | null {
  const open = tasks.filter(isOpen)
  const moving = open.filter((t) => t.createdAt >= since && (t.rego === oldKey || t.backRego === oldKey))
  const clash = open.find((o) => !moving.includes(o) && (o.rego === newKey || o.backRego === newKey) && moving.some((m) => m.type === o.type))
  return clash ? `${newKey} already has a ${jobKind(clash.type)} job waiting.` : null
}

/** Removing or picking up a car: any open job for it (or with it to bring back) blocks it (private.keep_job_cars). */
export const hasOpenJob = (tasks: Task[], rego: string): boolean => tasks.some((t) => isOpen(t) && (t.rego === rego || t.backRego === rego))

/** A status to write, or null when nothing changes (no car, a picked-up car, or the same status). */
const change = (car: Car | undefined, status: CarStatus | null): CarStatus | null =>
  car && !car.pickedUpAt && status && car.status !== status ? status : null

/** Sending: a Groom job makes a Ready car Needs groom; a Service job makes the car Needs service; the rest change nothing. */
export function statusOnSend(type: TaskType, car: Car | undefined): CarStatus | null {
  if (type === 'Service') return change(car, 'needs_service')
  return type === 'Groom car' && car?.status === 'ready' ? change(car, 'needs_groom') : null
}

/**
 * Finishing (unflagged): Service puts back the status from before it (Needs groom while a Groom job is open; Phase 38);
 * Groom makes it Ready, unless a Service job for it is still open.
 * A flagged finish, and every other type, changes nothing (Move car moves the car: moveTargets).
 */
export function statusOnFinish(task: Task, car: Car | undefined, tasks: Task[]): CarStatus | null {
  if (task.flagged) return null
  const open = (type: TaskType) => tasks.some((t) => isOpen(t) && t.id !== task.id && t.type === type && t.rego === task.rego)
  if (task.type === 'Service') return change(car, open('Groom car') ? 'needs_groom' : beforeService(task.statusBefore))
  if (task.type !== 'Groom car') return null
  return open('Service') ? null : change(car, 'ready')
}

/**
 * Switching Sold on or off (Phase 38, as set_car_flag): on, the car needs its final groom and the status it had is
 * remembered; off, that status comes back unless the car was groomed since. An open Groom or Service job keeps showing
 * its own status and brings back the new one. Returns the jobs, the car's status and what to remember.
 */
export function soldChange(tasks: Task[], car: Car, on: boolean): { tasks: Task[]; status: CarStatus; soldFrom: CarStatus | null } {
  const holds = (t: Task) => isOpen(t) && keepsStatus(t.type) && t.rego === car.rego
  const soldFrom = on ? (tasks.find((t) => holds(t) && t.statusBefore)?.statusBefore ?? car.status) : null
  const own = on ? 'needs_groom' : car.soldFrom
  if (!own) return { tasks, status: car.status, soldFrom }
  const open = (type: TaskType) => tasks.some((t) => holds(t) && t.type === type)
  return {
    tasks: tasks.map((t) => (holds(t) ? { ...t, statusBefore: own } : t)),
    status: open('Service') ? 'needs_service' : open('Groom car') ? 'needs_groom' : own,
    soldFrom,
  }
}

/** Cancelling a Groom or Service job: an open Service job wins, then an open Groom job, else the status saved when it was sent. */
export function statusOnCancel(task: Task, car: Car | undefined, tasks: Task[]): CarStatus | null {
  if (!task.statusBefore) return null
  const open = (type: TaskType) => tasks.some((t) => isOpen(t) && t.id !== task.id && t.type === type && t.rego === task.rego)
  return change(car, open('Service') ? 'needs_service' : open('Groom car') ? 'needs_groom' : task.statusBefore)
}

/** Where one car goes when a Move car job is finished: a yard's bay, or away at another place (awayNote). */
export interface MoveTarget {
  rego: string
  yardId: string | null
  slot: string | null
  awayNote: string | null
}

/**
 * The moves a finished Move car job makes (private.move_on_finish): each car to the bay the driver picked in its yard, or
 * away at another place (no bay). A flagged finish, or an old move job, moves nothing. The caller checks the bays are free.
 */
export function moveTargets(task: Task, cars: Car[], yards: Yard[], slot: string | null, backSlot: string | null): MoveTarget[] {
  if (task.flagged || task.type !== 'Move car' || !task.rego) return []
  const one = (rego: string, yardId: string | null | undefined, place: string | null | undefined, bay: string | null): MoveTarget => {
    if (!yardId) return { rego, yardId: null, slot: null, awayNote: place ?? null }
    const picked = bay?.trim() || null
    if (!picked) {
      const car = cars.find((c) => c.rego === rego)
      fail(`Pick a bay in ${yards.find((y) => y.id === yardId)?.name ?? yardId} for ${car ? carLabel(car) : rego}.`)
    }
    return { rego, yardId, slot: picked, awayNote: null }
  }
  const first = one(task.rego, task.moveToYard, task.moveToPlace, slot)
  return task.backRego ? [first, one(task.backRego, task.backToYard, task.backToPlace, backSlot)] : [first]
}

/**
 * The line under the Car box on Send a job: what sending, doing and finishing this job does to the car's status. The
 * words say the same as statusOnSend, statusOnFinish and the shown statuses, and never promise a change that isn't made.
 */
export function sendEffect(type: TaskType, car: Car | undefined): string {
  const name = car ? carLabel(car) : 'The car'
  if (type === 'Fill tank') return 'Fill tank does not change the status. The car shows Being filled while the job is under way.'
  if (type === 'Other') return "Other jobs do not change the car's status."
  if (!car) return 'No status will change.'
  if (type === 'Move car') return 'The car shows On the move while the job is under way. Its status does not change.'
  if (type === 'Service') return `${name} becomes Needs service when this is sent, Being serviced while it is under way, and ${STATUS_LABEL[beforeService(car.status)]} again when it is finished.`
  if (car.status === 'ready') return `${name} becomes Needs groom when this is sent, and Ready when the job is finished.`
  return `${name} is ${STATUS_LABEL[car.status]} already, so its status stays. It becomes Ready when the groom is finished.`
}

/** One car a Move car job moves, as Finish shows it: where the sender said it goes (a yard, or another place with no bay). */
export interface MoveStop {
  rego: string
  /** How the car reads ("GBA101", "Stock 40217"). */
  label: string
  yardId: string | null
  /** The yard's name, for the heading and the picker. */
  yardName: string | null
  /** Another place's words. */
  place: string | null
}

/** The cars a Move car job moves (the first car, then the car to bring back), for the Finish dialog. Other jobs move nothing. */
export function moveStops(task: Task, cars: Car[], yards: Yard[]): MoveStop[] {
  if (task.type !== 'Move car' || !task.rego) return []
  const stop = (rego: string, yardId: string | null | undefined, place: string | null | undefined): MoveStop => {
    const car = cars.find((c) => c.rego === rego)
    return { rego, label: car ? carLabel(car) : rego, yardId: yardId ?? null, yardName: yards.find((y) => y.id === yardId)?.name ?? null, place: place ?? null }
  }
  return task.backRego ? [stop(task.rego, task.moveToYard, task.moveToPlace), stop(task.backRego, task.backToYard, task.backToPlace)] : [stop(task.rego, task.moveToYard, task.moveToPlace)]
}

/**
 * The lines a job card adds under the car: the tank (Fill tank, or a Groom with Fill the tank too), where a Move car goes,
 * and the car to bring back. A Service job's "Job details" are the job's details, shown as every job's are.
 */
export function jobLines(task: Pick<Task, 'type' | 'fuel' | 'moveToYard' | 'moveToPlace' | 'backRego' | 'backToYard' | 'backToPlace'>, yards: Yard[]): string[] {
  const where = (yardId: string | null | undefined, place: string | null | undefined) =>
    yardId ? (yards.find((y) => y.id === yardId)?.name ?? yardId) : place ? `Another place: ${place}` : null
  const lines: string[] = []
  if (task.type === 'Fill tank' && task.fuel) lines.push(`Fill to ${task.fuel === 'half' ? 'Half' : 'Full'}`)
  if (task.type === 'Groom car' && task.fuel) lines.push(`Fill the tank too: ${task.fuel === 'half' ? 'Half' : 'Full'}`)
  if (task.type !== 'Move car') return lines
  const to = where(task.moveToYard, task.moveToPlace)
  if (to) lines.push(`To ${to}`)
  const back = where(task.backToYard, task.backToPlace)
  if (task.backRego) lines.push(back ? `Bring back ${task.backRego} to ${back}` : `Bring back ${task.backRego}`)
  return lines
}
