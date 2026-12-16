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
  /** The booked day at the yard, 'YYYY-MM-DD', or null for ready now (Phase 14). See isLive. */
  scheduledFor: string | null
  /** Phase 36: the groomers' queue or 'service', the mechanics'; missing is the groomers'. */
  team?: string
  /** Phase 38: a started job waiting for its person to resume it (still queued). */
  pausedAt?: string | null
  /** Phase 38: an Any job for groomers and mechanics both. */
  eitherTeam?: boolean
}

/** What the alert text reads from a task. */
export interface AlertTask extends QueueTask {
  type: string
  rego: string | null
  flagged: boolean
  finishNote: string | null
  /** Phase 36: a Move car job's destination in words ("Moorhouse", "the panel shop"), for the title. The caller reads it; missing leaves the title without it. */
  moveTo?: string | null
  /** Phase 36: the car has no rego yet, so its key is a stock number and reads "Stock 40217". */
  stock?: boolean
}

export interface AlertStaff {
  id: string
  name: string
  role: string
  /** 4 admin, 3 GM, 2 manager, 1 sales, 0 groomer. Breaks priority ties in the queue. */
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
  /** Why a job moved to Any groomer ("Eyad is off"), a car note, or where a moved car went ("Moorhouse, row 2, bay 4"). */
  note: string | null
  /** The car's rego, for car rows (car_moved). */
  rego: string | null
}

export const PRIORITY_ORDER = { high: 0, medium: 1, low: 2 } as const

/** The earlier of Start by and Done by, or null when the task has no time. Shared with urgency.ts. */
export function dueTime(task: Pick<QueueTask, 'startBy' | 'doneBy'>): string | null {
  const times = [task.startBy, task.doneBy].filter((t): t is string => t !== null)
  return times.length ? times.reduce((a, b) => (Date.parse(a) <= Date.parse(b) ? a : b)) : null
}

/**
 * Live queued tasks (isLive) in the order the groomer works them. Each rule only breaks ties left by the one before:
 * 1. priority (blank counts as Medium), 2. asker's rank, 3. timed tasks first, earliest first, 4. oldest first.
 * `now` defaults to the clock so callers that only order today's jobs needn't pass it.
 */
export function queueOrder<T extends QueueTask>(tasks: readonly T[], staff: readonly Pick<AlertStaff, 'id' | 'rank'>[], now: Date = new Date()): T[] {
  const rank = (task: T) => staff.find((s) => s.id === task.createdBy)?.rank ?? 0
  const time = (task: T) => {
    const due = dueTime(task)
    return due === null ? Infinity : Date.parse(due)
  }
  return tasks
    .filter((t) => t.status === 'queued' && isLive(t, now))
    .sort(
      (a, b) =>
        PRIORITY_ORDER[a.priority ?? 'medium'] - PRIORITY_ORDER[b.priority ?? 'medium'] ||
        rank(b) - rank(a) ||
        // Infinity - Infinity is NaN, so two untimed tasks fall through to the next rule.
        time(a) - time(b) ||
        Date.parse(a.createdAt) - Date.parse(b.createdAt),
    )
}

/** A job in the groomers' queue (Phase 36): not one for the mechanics. */
export const forGroomers = (t: Pick<QueueTask, 'team'>): boolean => (t.team ?? 'groomers') === 'groomers'

/** The queue a groomer or mechanic works (owner, 16 Dec 2026): the mechanics' is 'service', everyone else's the groomers'. */
export const teamOfWorker = (role: string): string => (role === 'mechanic' ? 'service' : 'groomers')

/**
 * One person's "Up next" (Phase 8): the shared list of their queue (Any groomer, or Any mechanic for `team` 'service')
 * first, then their own jobs in it, each in queueOrder. Phase 38: their paused jobs lead their own, and an Any job for
 * either team is on both shared lists.
 */
export function upNext<T extends QueueTask>(
  tasks: readonly T[],
  staff: readonly Pick<AlertStaff, 'id' | 'rank'>[],
  groomerId: string,
  now: Date = new Date(),
  team = 'groomers',
): T[] {
  const queueFor = (id: string | null) => queueOrder(tasks.filter((t) => t.assignedTo === id && (t.eitherTeam || (t.team ?? 'groomers') === team)), staff, now)
  return [...queueFor(null), ...pausedFirst(queueFor(groomerId))]
}

/** The same order with the paused jobs at the front (Phase 38). */
export const pausedFirst = <T extends QueueTask>(tasks: readonly T[]): T[] => [...tasks.filter((t) => t.pausedAt), ...tasks.filter((t) => !t.pausedAt)]

/** The next job someone hasn't begun: the top of their queue for "moved to the top of your queue", paused jobs aside. */
export const topOfQueue = <T extends QueueTask>(queue: readonly T[]): T | undefined => queue.find((t) => !t.pausedAt)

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

/** The date at the yard (NZ) when `date` happens, as 'YYYY-MM-DD'. The same day as yardMidnight in src/lib/time.ts. */
export function yardDate(date: Date): string {
  const { year, month, day } = nzParts(date)
  return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`
}

/**
 * Phase 14, the one "is this job live yet" rule: a job with no booked day is ready now; a booked job is live from
 * midnight at the yard on its day. Until then it is only on the calendar: no queue, no Now, no start, no push.
 */
export const isLive = (task: Pick<QueueTask, 'scheduledFor'>, now: Date): boolean => task.scheduledFor === null || task.scheduledFor <= yardDate(now)

/** Booked for a later day at the yard: the calendar's jobs. */
export const isBooked = (task: Pick<QueueTask, 'scheduledFor'>, now: Date): boolean => !isLive(task, now)

/**
 * Same for the same change on every device and the server: the in-app banner id and the push tag, so the OS replaces instead
 * of doubling. A car row has no job, so its rego keeps two moves in the same millisecond apart. Never who did it: the tag reaches every phone told, and the admin's id is not theirs to see (Phase 26).
 */
export const entryId = (e: AlertEntry): string => `${e.at}|${e.action}|${e.taskId ?? e.rego ?? ''}`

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
  /**
   * finish_task made the car Ready in the same go (it logged car_status at the same time; see readyEmailTo). Then the
   * person who asked hears "GBA202 is ready" (car_ready) instead of "Eyad finished ..." (Phase 33). Absent means false.
   */
  carTurnedReady?: boolean
  /**
   * The entry's car as it is now (the car moved, or the finished job's car), for its label: "Stock 40217" for a car with
   * no rego yet (Phase 35). Absent, or another car: the bare key.
   */
  car?: { rego: string; registered: boolean } | null
}

/** A car as people see it: the rego, or "Stock 40217" while it has no rego and its key is the stock number (Phase 35). */
export const carLabel = (car: { rego: string; registered?: boolean | null }): string =>
  car.registered === false ? `Stock ${car.rego}` : car.rego

/** A job as it is stored: where a Move car goes is a yard id or a place in words (Phase 36). */
export type StoredJob = AlertTask & { moveToYard?: string | null; moveToPlace?: string | null }

/**
 * Fills each job's `stock` (its car has no rego yet) and, for a Move car, `moveTo` in words (the yard's name, or the
 * place as typed), so the titles read "Move car Stock 40217 to Moorhouse" (Phase 36). The app and send-alerts both call it.
 */
export function withCarWords<T extends StoredJob>(
  tasks: readonly T[],
  cars: readonly { rego: string; registered?: boolean | null }[],
  yards: readonly { id: string; name: string }[],
): (T & { stock: boolean; moveTo: string | null })[] {
  const stock = new Set(cars.filter((c) => c.registered === false).map((c) => c.rego))
  const yardName = new Map(yards.map((y) => [y.id, y.name]))
  return tasks.map((t) => ({
    ...t,
    stock: t.rego !== null && stock.has(t.rego),
    moveTo: t.type !== 'Move car' ? null : t.moveToYard ? (yardName.get(t.moveToYard) ?? t.moveToYard) : (t.moveToPlace ?? null),
  }))
}

/**
 * Which switch an alert sits under (Phase 33 grid): a new job for a groomer, a job you asked for is done, a car you
 * asked to be groomed is ready, a car moved, a flagged job.
 */
export type AlertKind = 'new_job' | 'my_requests' | 'flagged' | 'car_ready' | 'car_moved'

export interface AlertText {
  text: string
  /** Only the groomer's alerts make a sound (and go out as urgent pushes). */
  sound: boolean
  kind: AlertKind
}

/** Each person's alert switches (the alert_settings table, one column each). */
export const ALERT_SETTINGS = [
  'push_new_job',
  'push_my_requests',
  'push_flagged',
  'push_reminders',
  'email_new_job',
  'email_reminders',
  'push_car_ready',
  'push_car_moved',
  'email_my_requests',
  'email_flagged',
  'email_car_moved',
] as const
export type AlertSetting = (typeof ALERT_SETTINGS)[number]
export type AlertSettings = Record<AlertSetting, boolean>

/**
 * No row yet: phone alerts on, emails off. Same as the column defaults, except push_car_moved, which is null in the
 * database until the person picks: then it is their role's default (carMovedDefault), on here.
 */
export const DEFAULT_ALERT_SETTINGS: AlertSettings = {
  push_new_job: true,
  push_my_requests: true,
  push_flagged: true,
  push_reminders: true,
  email_new_job: false,
  email_reminders: false,
  push_car_ready: true,
  push_car_moved: true,
  email_my_requests: false,
  email_flagged: false,
  email_car_moved: false,
}

/**
 * "Car moved" on the phone until the person picks (Karlos, 15 Dec 2026): on for Tracy, RJ, team managers (Phase 34,
 * owner's decision 6), groomers and mechanics; off for sales and the admin.
 */
export const carMovedDefault = (role: string): boolean =>
  role === 'manager' || role === 'gm' || role === 'team_manager' || role === 'groomer' || role === 'mechanic'

/**
 * A stored alert_settings row (or null for none) as switches, for someone with this role. Anything that isn't a true or
 * false is the default; push_car_moved's default depends on the role.
 */
export function alertSettings(row: Record<string, unknown> | null | undefined, role: string): AlertSettings {
  const fallback = { ...DEFAULT_ALERT_SETTINGS, push_car_moved: carMovedDefault(role) }
  const pick = (k: AlertSetting) => (typeof row?.[k] === 'boolean' ? (row[k] as boolean) : fallback[k])
  return Object.fromEntries(ALERT_SETTINGS.map((k) => [k, pick(k)])) as AlertSettings
}

/** Whether this person wants a push (or an open app's notification) of this kind. */
export const pushWanted = (s: AlertSettings, kind: AlertKind | 'reminders'): boolean => s[`push_${kind}`]

/** One row of the alert grid on Profile: its words, its Phone switch and its Email switch (null: Phone only). */
export interface AlertRow {
  kind: AlertKind | 'reminders'
  label: string
  help: string | null
  push: AlertSetting
  /** 'email_ready' is the car-ready email (staff_emails.email_ready_alerts). */
  email: AlertSetting | 'email_ready' | null
}

/**
 * The grid rows for a role (Phase 33). Groomers get new jobs and can't send jobs (can(..., 'createTask')), so they
 * have no "done" or "ready" rows; Tracy, RJ and the admin hear about every car moved and every flag; a team manager
 * hears about every car moved (Phase 34) but not flags. The admin login has no work email, so its rows are Phone only.
 */
export function alertRows(role: string): AlertRow[] {
  const boss = role === 'manager' || role === 'gm' || role === 'admin'
  const email = <T extends AlertSetting | 'email_ready'>(k: T): T | null => (role === 'admin' ? null : k)
  const row = (kind: AlertRow['kind'], label: string, help: string | null, e: AlertSetting | 'email_ready'): AlertRow =>
    ({ kind, label, help, push: `push_${kind}`, email: email(e) })
  const moved = hearsEveryMove({ role })
    ? row('car_moved', 'A car was moved to a bay', 'Any car, moved by anyone', 'email_car_moved')
    : row('car_moved', 'A car I moved', 'Only the cars you moved', 'email_car_moved')
  const reminders = row('reminders', 'Day-before reminder', "The evening before, tomorrow's jobs", 'email_reminders')
  if (role === 'groomer') return [row('new_job', 'New job for me', 'A job sent to you or to any groomer', 'email_new_job'), moved, reminders]
  if (role === 'mechanic') return [row('new_job', 'New job for me', 'A job sent to you or to any mechanic', 'email_new_job'), moved, reminders]
  const asker = [row('my_requests', 'A job I asked for is done', null, 'email_my_requests'), row('car_ready', 'Car is ready', 'A car finished its groom', 'email_ready'), moved, reminders]
  return boss ? [...asker, row('flagged', 'A job is flagged', null, 'email_flagged')] : asker
}

/**
 * "Service KPZ516", "Move car KPZ482 to Moorhouse", "Move car Stock 40217 to the panel shop" (Phase 36: the title carries
 * the car and where it is going). Text-direction controls come out of the place people typed (review L-C).
 */
export const title = (t: AlertTask): string =>
  `${t.type}${t.rego ? ` ${t.stock ? 'Stock ' : ''}${t.rego}` : ''}${t.type === 'Move car' && t.moveTo ? ` to ${t.moveTo}` : ''}`.replace(BIDI_CONTROLS, '')
/** Tracy and RJ, and KP's admin login (Phase 13), which is treated like the office for alerts. */
const isBoss = (s: Pick<AlertStaff, 'role'>) => s.role === 'manager' || s.role === 'gm' || s.role === 'admin'
/** Who hears every car moved, whoever moved it: the bosses and, since Phase 34, team managers. */
const hearsEveryMove = (s: Pick<AlertStaff, 'role'>) => isBoss(s) || s.role === 'team_manager'

/**
 * A name in alert text for `to`, the person hearing it: KP's admin login is "Office" to everyone but an admin, the same
 * as on screen (displayName in src/domain/permissions.ts, Phase 26). "Someone" for nobody in the list.
 */
export function alertName(staff: readonly AlertStaff[], id: string | null, to: Pick<AlertStaff, 'role'> | undefined): string {
  const s = staff.find((p) => p.id === id)
  if (!s) return 'Someone'
  return s.role === 'admin' && to?.role !== 'admin' ? 'Office' : s.name
}

/** The page a push opens: My jobs for a groomer or mechanic, the office for everyone else (the admin login included). */
export const alertLink = (role: string): string => (role === 'groomer' || role === 'mechanic' ? '/groomer' : '/office')

/**
 * What `me` hears about one log entry, or null (Phase 5 handoff, task 1; Phase 8 for more than one groomer; Phase 33):
 * - a groomer or mechanic: a new job for them, or for Any groomer (a mechanic: Any mechanic) while they're On shift; an
 *   edited High job that is now first in their own Up next; a part done job handed to them, or to Any (Phase 38);
 * - the person who asked: their job finished ("GBA202 is ready" when that made the car Ready) or flagged. Started,
 *   claimed, moved to Any groomer and put back in the queue tell nobody (Karlos, 15 Dec 2026);
 * - a car moved into a different bay or yard: the person who moved it, and Tracy, RJ, team managers and the admin login
 *   whoever moved it;
 * - Tracy and RJ (manager, GM) and the admin login: any job flagged. The admin never gets a groomer's alerts.
 * Nobody hears about their own actions (except their own car move), and turned-off logins hear nothing.
 */
export function alertFor(me: AlertStaff, e: AlertEntry, input: AlertInput): AlertText | null {
  if (!me.active) return null
  const name = (id: string | null) => alertName(input.staff, id, me)
  const actor = name(e.staffId)
  const label = (key: string) => (input.car && input.car.rego === key ? carLabel(input.car) : key)
  if (e.action === 'car_moved') {
    const rego = e.rego ? label(e.rego) : 'A car'
    const where = e.note ?? 'another bay'
    if (e.staffId === me.id) return { text: `${rego} is now in ${where}.`, sound: false, kind: 'car_moved' }
    return hearsEveryMove(me) ? { text: `${actor} moved ${rego} to ${where}.`, sound: false, kind: 'car_moved' } : null
  }
  if (e.staffId === me.id) return null
  const task = input.tasks.find((t) => t.id === e.taskId)
  if (!task) return null
  const groomer = me.role === 'groomer' || me.role === 'mechanic'
  const myTeam = teamOfWorker(me.role)
  const forMe = task.assignedTo === me.id || (task.assignedTo === null && (task.eitherTeam || (task.team ?? 'groomers') === myTeam) && me.shiftStatus === 'on_shift')
  const mine = task.createdBy === me.id
  const say = (kind: AlertKind, text: string): AlertText => ({ text, sound: groomer, kind })

  // No pushes for booked jobs for now (Karlos, 28 Nov 2026): nothing at booking, nothing on the day.
  if (e.action === 'created' && groomer && forMe && isLive(task, input.now)) {
    const [kind, when] = task.startBy ? ['start by', task.startBy] : task.doneBy ? ['done by', task.doneBy] : [null, null]
    const timed = kind && when ? `, ${kind} ${nzTime(when, input.now)}` : ''
    return say('new_job', `${task.priority === 'high' ? 'Urgent job' : 'New job'} from ${actor}: ${title(task)}${timed}`)
  }
  // "Groom GBA202, part done. From Eyad.": whoever tapped Hand over, so a manager's name when a manager did.
  if (e.action === 'handed_over' && groomer && forMe) return say('new_job', `${title(task).replace(/^Groom car/, 'Groom')}, part done. From ${actor}.`)
  if (e.action === 'edited' && groomer && task.priority === 'high' && !task.pausedAt) {
    const topNow = topOfQueue(upNext(input.tasks, input.staff, me.id, input.now, myTeam))?.id === task.id
    return topNow && !input.topBefore ? say('new_job', `${actor} moved ${title(task)} to the top of your queue`) : null
  }
  // Your own job flagged is an update on a job you asked for; anyone else's is under "A job is flagged".
  if (e.action === 'finished' && task.flagged && (mine || isBoss(me))) {
    // A flagged Move car leaves the car where it was, and the line says so.
    return say(mine ? 'my_requests' : 'flagged', `${actor} flagged ${task.rego ? `${task.stock ? 'Stock ' : ''}${task.rego}` : task.type}${task.finishNote ? `: ${task.finishNote.replace(BIDI_CONTROLS, '')}` : ''}${task.type === 'Move car' ? `. The car has not moved.` : ''}`)
  }
  // A groom that made the car Ready is one alert, "GBA202 is ready", never also "Eyad finished ...".
  if (e.action === 'finished' && mine && task.type === 'Groom car' && task.rego && input.carTurnedReady) return say('car_ready', `${label(task.rego)} is ready`)
  if (e.action === 'finished' && mine) return say('my_requests', `${actor} finished ${title(task)}`)
  return null
}

export interface ReadyEmailInput {
  /** The entry's task as it is now. */
  task: AlertTask | undefined
  staff: readonly AlertStaff[]
  /** The asker's staff_emails row, or null when they have none. */
  email: { workEmail: string | null; on: boolean } | null
  /**
   * finish_task logged car_status for this car in the same go. It only does that when it made the car Ready: an
   * unflagged Groom job on a car that wasn't ready, sold or not since Phase 35 (finish_task's rule; readyAfterFinish in
   * src/domain/cars.ts is the app's copy).
   * The Cleaned button logs no finished entry, so it never emails.
   */
  carTurnedReady: boolean
}

/**
 * Phase 10, task 4: the work email that hears "this car is ready" for one log entry, or null. Only the person who
 * asked for the Groom job, when they're active, didn't finish it themselves, have a work email and switched these on.
 */
export function readyEmailTo(e: AlertEntry, { task, staff, email, carTurnedReady }: ReadyEmailInput): string | null {
  if (e.action !== 'finished' || !carTurnedReady || !task || task.id !== e.taskId) return null
  if (task.type !== 'Groom car' || task.flagged || !task.rego) return null
  const asker = staff.find((s) => s.id === task.createdBy)
  if (!asker?.active || asker.id === e.staffId) return null
  return email?.on && email.workEmail ? email.workEmail : null
}

/** What the ready email says about the car. Yard (its name) and bay are null when it isn't parked. */
export interface ReadyCar {
  rego: string
  /** False while the car has no rego and its key is the stock number (Phase 35). Absent means registered. */
  registered?: boolean
  make: string
  colour: string
  yard: string | null
  bay: string | null
}

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

/** "GBA202 is ready" (or "Stock 40217 is ready"): the car, where it is and a link to it on the map. Plain text and a minimal HTML version. */
export function readyEmail(car: ReadyCar, appUrl: string): { subject: string; text: string; html: string } {
  const where = car.yard && car.bay ? `In ${car.yard}, bay ${car.bay}.` : 'Not parked in a yard.'
  const link = `${appUrl.replace(/\/+$/, '')}/yards?car=${encodeURIComponent(car.rego)}`
  const lines = [`${carLabel(car)} is ready.`, `${car.make}, ${car.colour}\n${where}`]
  return {
    subject: `${carLabel(car)} is ready`,
    text: `${lines.join('\n\n')}\n\nSee it on the map: ${link}\n`,
    html: `${lines.map((l) => `<p>${escapeHtml(l).replace('\n', '<br>')}</p>`).join('')}<p><a href="${escapeHtml(link)}">See it on the map</a></p>`,
  }
}

/** Tomorrow at the yard (NZ), as 'YYYY-MM-DD'. Date maths in UTC, so a daylight saving change never skips or repeats a day. */
export function nextYardDay(now: Date): string {
  const [y, m, d] = yardDate(now).split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10)
}

/**
 * Phase 33: feedback sent on this yard day or the one before is still emailed; an older row is a replayed post and is
 * not (feedback keeps only its day, created_on, so the day is the only age there is).
 */
export function feedbackFresh(createdOn: string, now: Date): boolean {
  const [y, m, d] = yardDate(now).split('-').map(Number)
  return createdOn >= new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10)
}

export interface Reminder {
  staff: AlertStaff
  /** One line a job: "Groom car GBA202, from Rosie" for the groomer, "..., for Eyad" for the person who asked. */
  lines: string[]
  text: string
}

/**
 * The day-before reminders (sent at 5 pm at the yard): every job booked for tomorrow that is still to do, to the groomer
 * it is for (not for an Any-groomer or Any-mechanic job) and to the person who asked. One reminder a person, listing all their jobs.
 * Turned-off logins get none. There is no actor, so nobody is left out for having acted.
 */
export function remindersFor(tasks: readonly AlertTask[], staff: readonly AlertStaff[], now: Date): Reminder[] {
  const day = nextYardDay(now)
  // Each line is for one person, so names are as they would see them (alertName).
  const name = (id: string | null, to: string, team = 'groomers') =>
    id === null ? (team === 'service' ? 'Any mechanic' : 'Any groomer') : alertName(staff, id, staff.find((s) => s.id === to))
  const lines = new Map<string, string[]>()
  const add = (id: string, line: string) => lines.set(id, [...(lines.get(id) ?? []), line])
  for (const t of tasks) {
    if (t.scheduledFor !== day || t.status === 'done' || t.status === 'cancelled') continue
    if (t.assignedTo !== null) add(t.assignedTo, `${title(t)}, from ${name(t.createdBy, t.assignedTo)}`)
    if (t.createdBy !== t.assignedTo) add(t.createdBy, `${title(t)}, for ${name(t.assignedTo, t.createdBy, t.team)}`)
  }
  return staff
    .filter((s) => s.active && lines.has(s.id))
    .map((s) => {
      const mine = lines.get(s.id)!
      const text = mine.length === 1 ? `Booked for tomorrow: ${mine[0]}` : `${mine.length} jobs booked for tomorrow: ${mine.join('; ')}`
      return { staff: s, lines: mine, text }
    })
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
/** More than a day's booked jobs at one yard. Same cap as private.send_reminders; keeps the job lookup's URL short. */
export const MAX_REMINDER_JOBS = 100

/**
 * What a send-alerts request asks for, or an error to send back: one task_log row (the push trigger) or the day-before
 * reminders for these jobs (private.send_reminders). The shared secret is checked before this.
 */
export function parseAlertsRequest(body: unknown): { logId: number } | { taskIds: string[] } | { feedbackId: string } | { error: string } {
  const b = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>
  if ('feedback_id' in b) {
    const id = b.feedback_id
    if (Object.keys(b).length !== 1) return { error: 'Send feedback_id on its own.' }
    return typeof id === 'string' && UUID.test(id) ? { feedbackId: id.toLowerCase() } : { error: 'feedback_id must be a feedback id.' }
  }
  if ('reminder_task_ids' in b && 'log_id' in b) return { error: 'Send log_id or reminder_task_ids, not both.' }
  if ('reminder_task_ids' in b) {
    const ids = b.reminder_task_ids
    const ok = Array.isArray(ids) && ids.length > 0 && ids.length <= MAX_REMINDER_JOBS && ids.every((id) => typeof id === 'string' && UUID.test(id))
    return ok ? { taskIds: [...new Set((ids as string[]).map((id) => id.toLowerCase()))] } : { error: `reminder_task_ids must be 1 to ${MAX_REMINDER_JOBS} job ids.` }
  }
  const logId = Number(b.log_id)
  return Number.isSafeInteger(logId) && logId > 0 ? { logId } : { error: 'log_id must be a task_log id.' }
}

const FEEDBACK_KINDS: Record<string, string> = { bug: 'Bug', idea: 'Idea', like: 'Like' }

/** Right-to-left and other bidi control characters, which could make an email's words read in a different order. */
const BIDI_CONTROLS = /[\u202A-\u202E\u2066-\u2069]/g

/**
 * The feedback email to the owners (Phase 33): the kind in the subject (never the words), then the kind, the words and
 * who sent it ("Anonymous" when nobody is named), and a link to the inbox. No reply-to.
 */
export function feedbackEmail(kind: string | null, body: string, sender: string | null, appUrl: string): { subject: string; text: string; html: string } {
  const word = kind ? FEEDBACK_KINDS[kind] : undefined
  body = body.replace(BIDI_CONTROLS, '')
  sender = sender?.replace(BIDI_CONTROLS, '') ?? null
  const lines = [...(word ? [`Kind: ${word}`] : []), body, `From: ${sender ?? 'Anonymous'}`]
  const link = `${appUrl.replace(/\/+$/, '')}/feedback/inbox`
  return {
    subject: word ? `Ottobay feedback: ${word}` : 'Ottobay feedback',
    text: `${lines.join('\n\n')}\n\nOpen Ottobay: ${link}\n`,
    html: `${lines.map((l) => `<p style="white-space:pre-wrap">${escapeHtml(l)}</p>`).join('')}<p><a href="${escapeHtml(link)}">Open Ottobay</a></p>`,
  }
}

/** The new-job and reminder emails: the alert's lines, then a link to the page (`path`, e.g. '/groomer'). */
export function alertEmail(subject: string, lines: readonly string[], appUrl: string, path: string): { subject: string; text: string; html: string } {
  const link = `${appUrl.replace(/\/+$/, '')}${path}`
  return {
    subject,
    text: `${lines.join('\n')}\n\nOpen Ottobay: ${link}\n`,
    html: `${lines.map((l) => `<p>${escapeHtml(l)}</p>`).join('')}<p><a href="${escapeHtml(link)}">Open Ottobay</a></p>`,
  }
}

const NZ_HOUR = new Intl.DateTimeFormat('en-US', { timeZone: 'Pacific/Auckland', hour: 'numeric', hourCycle: 'h23' })

/** 5:00 to 5:59 pm at the yard: the only hour send-alerts takes reminders (same check as the database's claim_reminders). */
export const isReminderHour = (now: Date): boolean => Number(NZ_HOUR.format(now)) === 17

/** One push to one person's devices. */
export interface Push {
  staffId: string
  text: string
  urgent: boolean
  /** The page it opens. */
  url: string
  /** The OS replaces a notification with the same tag instead of showing two. */
  tag: string
}

export interface Mail {
  to: string
  content: { subject: string; text: string; html: string }
}

/** Each person's switches by staff id, or null when they couldn't be read: then pushes go as by default and no switch-governed email goes. */
export type SettingsLookup = ((staffId: string) => AlertSettings) | null

/** The work email for a switch-governed email, or null: never the admin, never without the switch on or an address. */
function mailTo(s: AlertStaff, settings: SettingsLookup, key: AlertSetting, emails: ReadonlyMap<string, string>): string | null {
  if (!settings || s.role === 'admin' || !settings(s.id)[key]) return null
  return emails.get(s.id) ?? null
}

/**
 * The email switch that governs this alert, or null when it is never emailed this way (Phase 33): new_job only for a
 * created job or one handed over (not an edit that moved one to the top); car_ready keeps its own email (readyEmailTo, sendReadyEmail).
 */
export function emailSwitch(entry: Pick<AlertEntry, 'action'>, kind: AlertKind): AlertSetting | null {
  if (kind === 'car_ready' || (kind === 'new_job' && entry.action !== 'created' && entry.action !== 'handed_over')) return null
  return `email_${kind}`
}

/**
 * What goes out for one log entry, to the people alertFor picked (`heard`): a push for each whose switch for that kind
 * is on, and an email with the alert's words for each who switched that kind's email on (emailSwitch).
 */
export function eventSends(
  entry: AlertEntry,
  heard: readonly { staff: AlertStaff; alert: AlertText }[],
  settings: SettingsLookup,
  emails: ReadonlyMap<string, string>,
  appUrl: string,
): { pushes: Push[]; mails: Mail[] } {
  const tag = entryId(entry)
  const pushes = heard
    .filter((h) => pushWanted(settings ? settings(h.staff.id) : alertSettings(null, h.staff.role), h.alert.kind))
    .map((h) => ({ staffId: h.staff.id, text: h.alert.text, urgent: h.alert.sound, url: alertLink(h.staff.role), tag }))
  const mails = heard.flatMap((h) => {
    const key = emailSwitch(entry, h.alert.kind)
    const to = key ? mailTo(h.staff, settings, key, emails) : null
    return to ? [{ to, content: alertEmail(h.alert.text, [h.alert.text], appUrl, alertLink(h.staff.role)) }] : []
  })
  return { pushes, mails }
}

/**
 * The push tag for one reminder post: tomorrow's date and the lowest job id it won. Its own for each post, so a later post
 * in the hour (other jobs) shows as a new notification instead of silently replacing the earlier one.
 */
export const reminderTag = (day: string, wonIds: readonly string[]): string => `reminder|${day}|${[...wonIds].sort()[0] ?? ''}`

/** What goes out for one reminder post (`tag` from reminderTag): pushes and emails by each person's reminder switches. */
export function reminderSends(
  reminders: readonly Reminder[],
  tag: string,
  settings: SettingsLookup,
  emails: ReadonlyMap<string, string>,
  appUrl: string,
): { pushes: Push[]; mails: Mail[] } {
  const pushes = reminders
    .filter((r) => pushWanted(settings ? settings(r.staff.id) : alertSettings(null, r.staff.role), 'reminders'))
    .map((r) => ({ staffId: r.staff.id, text: r.text, urgent: false, url: alertLink(r.staff.role), tag }))
  const mails = reminders.flatMap((r) => {
    const to = mailTo(r.staff, settings, 'email_reminders', emails)
    const subject = r.lines.length === 1 ? r.text : `${r.lines.length} jobs booked for tomorrow`
    return to ? [{ to, content: alertEmail(subject, ['Booked for tomorrow:', ...r.lines], appUrl, alertLink(r.staff.role)) }] : []
  })
  return { pushes, mails }
}
