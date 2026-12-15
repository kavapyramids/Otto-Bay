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

/** One groomer's "Up next" (Phase 8): the Any-groomer jobs (the shared list) first, then their own, each in queueOrder. */
export function upNext<T extends QueueTask>(
  tasks: readonly T[],
  staff: readonly Pick<AlertStaff, 'id' | 'rank'>[],
  groomerId: string,
  now: Date = new Date(),
): T[] {
  const queueFor = (id: string | null) => queueOrder(tasks.filter((t) => t.assignedTo === id), staff, now)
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
 * of doubling. Never who did it: the tag reaches every phone told, and the admin's id is not theirs to see (Phase 26).
 */
export const entryId = (e: AlertEntry): string => `${e.at}|${e.action}|${e.taskId ?? ''}`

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

/** Which phone switch an alert sits under: a new job for a groomer, an update on a job you asked for, a flagged job. */
export type AlertKind = 'new_job' | 'my_requests' | 'flagged'

export interface AlertText {
  text: string
  /** Only the groomer's alerts make a sound (and go out as urgent pushes). */
  sound: boolean
  kind: AlertKind
}

/** Each person's alert switches (the alert_settings table, one column each). */
export const ALERT_SETTINGS = ['push_new_job', 'push_my_requests', 'push_flagged', 'push_reminders', 'email_new_job', 'email_reminders'] as const
export type AlertSetting = (typeof ALERT_SETTINGS)[number]
export type AlertSettings = Record<AlertSetting, boolean>

/** No row yet: phone alerts on (as before the switches), emails off. Same as the column defaults. */
export const DEFAULT_ALERT_SETTINGS: AlertSettings = {
  push_new_job: true,
  push_my_requests: true,
  push_flagged: true,
  push_reminders: true,
  email_new_job: false,
  email_reminders: false,
}

/** A stored alert_settings row (or null for none) as switches. Anything that isn't a true or false is the default. */
export function alertSettings(row: Record<string, unknown> | null | undefined): AlertSettings {
  const pick = (k: AlertSetting) => (typeof row?.[k] === 'boolean' ? (row[k] as boolean) : DEFAULT_ALERT_SETTINGS[k])
  return Object.fromEntries(ALERT_SETTINGS.map((k) => [k, pick(k)])) as AlertSettings
}

/** Whether this person wants a push (or an open app's notification) of this kind. */
export const pushWanted = (s: AlertSettings, kind: AlertKind | 'reminders'): boolean => s[`push_${kind}`]

/**
 * The switches that can apply to someone with this role; Settings shows only these. Groomers get new jobs; everyone
 * else asks for jobs; Tracy, RJ and the admin hear about flags. 'email_ready' is the car-ready email
 * (staff_emails.email_ready_alerts). The admin login has no work email, so no email switches.
 */
export function alertSwitches(role: string): { push: AlertSetting[]; email: (AlertSetting | 'email_ready')[] } {
  const groomer = role === 'groomer'
  const boss = role === 'manager' || role === 'gm' || role === 'admin'
  const push: AlertSetting[] = groomer
    ? ['push_new_job', 'push_reminders']
    : boss
      ? ['push_my_requests', 'push_flagged', 'push_reminders']
      : ['push_my_requests', 'push_reminders']
  const email: (AlertSetting | 'email_ready')[] = role === 'admin' ? [] : groomer ? ['email_new_job', 'email_reminders'] : ['email_ready', 'email_reminders']
  return { push, email }
}

const title = (t: AlertTask) => `${t.type}${t.rego ? ` ${t.rego}` : ''}`
/** "GBA202's job", or "Your Groom car job" when the job has no rego (Phase 8 lead's notes). */
const jobName = (t: AlertTask) => (t.rego ? `${t.rego}'s job` : `Your ${t.type} job`)
/** Tracy and RJ, and KP's admin login (Phase 13), which is treated like the office for alerts. */
const isBoss = (s: AlertStaff) => s.role === 'manager' || s.role === 'gm' || s.role === 'admin'

/**
 * A name in alert text for `to`, the person hearing it: KP's admin login is "Office" to everyone but an admin, the same
 * as on screen (displayName in src/domain/permissions.ts, Phase 26). "Someone" for nobody in the list.
 */
export function alertName(staff: readonly AlertStaff[], id: string | null, to: Pick<AlertStaff, 'role'> | undefined): string {
  const s = staff.find((p) => p.id === id)
  if (!s) return 'Someone'
  return s.role === 'admin' && to?.role !== 'admin' ? 'Office' : s.name
}

/** The page a push opens: My jobs for a groomer, the office for everyone else (the admin login included). */
export const alertLink = (role: string): string => (role === 'groomer' ? '/groomer' : '/office')

/**
 * What `me` hears about one log entry, or null (Phase 5 handoff, task 1; Phase 8 for more than one groomer):
 * - a groomer: a new job for them, or for Any groomer while they're On shift; an edited High job that is now
 *   first in their own Up next;
 * - the person who asked: their job started, claimed, moved to Any groomer, put back in the queue, finished or flagged;
 * - Tracy and RJ (manager, GM) and the admin login: any job flagged. The admin never gets a groomer's alerts.
 * Nobody hears about their own actions, and turned-off logins hear nothing.
 */
export function alertFor(me: AlertStaff, e: AlertEntry, input: AlertInput): AlertText | null {
  if (!me.active || e.staffId === me.id) return null
  const task = input.tasks.find((t) => t.id === e.taskId)
  if (!task) return null
  const name = (id: string | null) => alertName(input.staff, id, me)
  const actor = name(e.staffId)
  const groomer = me.role === 'groomer'
  const forMe = task.assignedTo === me.id || (task.assignedTo === null && me.shiftStatus === 'on_shift')
  const mine = task.createdBy === me.id
  const say = (kind: AlertKind, text: string): AlertText => ({ text, sound: groomer, kind })
  const update = (text: string) => say('my_requests', text)

  // No pushes for booked jobs for now (Karlos, 28 Nov 2026): nothing at booking, nothing on the day.
  if (e.action === 'created' && groomer && forMe && isLive(task, input.now)) {
    const [kind, when] = task.startBy ? ['start by', task.startBy] : task.doneBy ? ['done by', task.doneBy] : [null, null]
    const timed = kind && when ? `, ${kind} ${nzTime(when, input.now)}` : ''
    return say('new_job', `${task.priority === 'high' ? 'Urgent job' : 'New job'} from ${actor}: ${title(task)}${timed}`)
  }
  if (e.action === 'edited' && groomer && task.priority === 'high') {
    const topNow = upNext(input.tasks, input.staff, me.id, input.now)[0]?.id === task.id
    return topNow && !input.topBefore ? say('new_job', `${actor} moved ${title(task)} to the top of your queue`) : null
  }
  if (e.action === 'started' && mine) return update(`${actor} started ${title(task)}`)
  if (e.action === 'claimed' && mine) return update(`${actor}'s on ${task.rego ?? task.type}`)
  // A booked job moved before its day (Hide, a turned-off login) is no push either.
  if (e.action === 'reassigned' && mine && isLive(task, input.now)) return update(`${jobName(task)} moved to Any groomer${e.note ? `: ${e.note}` : ''}.`)
  if (e.action === 'released' && mine) {
    return update(`${jobName(task)} is back in the queue for ${task.assignedTo === null ? 'Any groomer' : name(task.assignedTo)}.`)
  }
  // Your own job flagged is an update on a job you asked for; anyone else's is under "A job is flagged".
  if (e.action === 'finished' && task.flagged && (mine || isBoss(me))) {
    return say(mine ? 'my_requests' : 'flagged', `${actor} flagged ${task.rego ?? task.type}${task.finishNote ? `: ${task.finishNote}` : ''}`)
  }
  if (e.action === 'finished' && mine) return update(`${actor} finished ${title(task)}`)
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
   * unflagged Groom job on a car that wasn't ready or sold (the same rule as readyAfterFinish in src/domain/cars.ts).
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
  make: string
  colour: string
  yard: string | null
  bay: string | null
}

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

/** "GBA202 is ready": the car, where it is and a link to it on the map. Plain text and a minimal HTML version. */
export function readyEmail(car: ReadyCar, appUrl: string): { subject: string; text: string; html: string } {
  const where = car.yard && car.bay ? `In ${car.yard}, bay ${car.bay}.` : 'Not parked in a yard.'
  const link = `${appUrl.replace(/\/+$/, '')}/yards?car=${encodeURIComponent(car.rego)}`
  const lines = [`${car.rego} is ready.`, `${car.make}, ${car.colour}\n${where}`]
  return {
    subject: `${car.rego} is ready`,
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
 * it is for (not for an Any-groomer job) and to the person who asked. One reminder a person, listing all their jobs.
 * Turned-off logins get none. There is no actor, so nobody is left out for having acted.
 */
export function remindersFor(tasks: readonly AlertTask[], staff: readonly AlertStaff[], now: Date): Reminder[] {
  const day = nextYardDay(now)
  // Each line is for one person, so names are as they would see them (alertName).
  const name = (id: string | null, to: string) => (id === null ? 'Any groomer' : alertName(staff, id, staff.find((s) => s.id === to)))
  const lines = new Map<string, string[]>()
  const add = (id: string, line: string) => lines.set(id, [...(lines.get(id) ?? []), line])
  for (const t of tasks) {
    if (t.scheduledFor !== day || t.status === 'done' || t.status === 'cancelled') continue
    if (t.assignedTo !== null) add(t.assignedTo, `${title(t)}, from ${name(t.createdBy, t.assignedTo)}`)
    if (t.createdBy !== t.assignedTo) add(t.createdBy, `${title(t)}, for ${name(t.assignedTo, t.createdBy)}`)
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

/**
 * The feedback email to the owners (Phase 33): the kind in the subject (never the words), then the kind, the words and
 * who sent it ("Anonymous" when nobody is named), and a link to the inbox. No reply-to.
 */
export function feedbackEmail(kind: string | null, body: string, sender: string | null, appUrl: string): { subject: string; text: string; html: string } {
  const word = kind ? FEEDBACK_KINDS[kind] : undefined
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
function mailTo(s: AlertStaff, settings: SettingsLookup, key: 'email_new_job' | 'email_reminders', emails: ReadonlyMap<string, string>): string | null {
  if (!settings || s.role === 'admin' || !settings(s.id)[key]) return null
  return emails.get(s.id) ?? null
}

/**
 * What goes out for one log entry, to the people alertFor picked (`heard`): a push for each whose switch for that kind
 * is on, and the "new job" email for a created job (not an edit that moved one to the top) to groomers who switched it on.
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
    .filter((h) => !settings || pushWanted(settings(h.staff.id), h.alert.kind))
    .map((h) => ({ staffId: h.staff.id, text: h.alert.text, urgent: h.alert.sound, url: alertLink(h.staff.role), tag }))
  const mails = heard.flatMap((h) => {
    const to = entry.action === 'created' && h.alert.kind === 'new_job' ? mailTo(h.staff, settings, 'email_new_job', emails) : null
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
    .filter((r) => !settings || pushWanted(settings(r.staff.id), 'reminders'))
    .map((r) => ({ staffId: r.staff.id, text: r.text, urgent: false, url: alertLink(r.staff.role), tag }))
  const mails = reminders.flatMap((r) => {
    const to = mailTo(r.staff, settings, 'email_reminders', emails)
    const subject = r.lines.length === 1 ? r.text : `${r.lines.length} jobs booked for tomorrow`
    return to ? [{ to, content: alertEmail(subject, ['Booked for tomorrow:', ...r.lines], appUrl, alertLink(r.staff.role)) }] : []
  })
  return { pushes, mails }
}

/**
 * The Forgot PIN email (forgot-pin Edge Function): the link, how long it lasts, and that it can be ignored. No names.
 * The token goes in the fragment (#), which browsers never send to a server or in a Referer.
 */
export function resetPinEmail(token: string, appUrl: string): { subject: string; text: string; html: string } {
  const link = `${appUrl.replace(/\/+$/, '')}/reset-pin#${token}`
  const ignore = "If you didn't ask for this, you can ignore this email. Your PIN stays the same."
  return {
    subject: 'Reset your Ottobay PIN',
    text: `Someone asked to reset the PIN for your Ottobay login.\n\nChoose a new PIN here: ${link}\n\nThe link lasts 30 minutes and works once.\n\n${ignore}\n`,
    html:
      '<p>Someone asked to reset the PIN for your Ottobay login.</p>' +
      `<p><a href="${escapeHtml(link)}">Choose a new PIN</a></p>` +
      `<p>The link lasts 30 minutes and works once.</p><p>${escapeHtml(ignore)}</p>`,
  }
}
