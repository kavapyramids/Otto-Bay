/**
 * send-alerts (Phase 7, task 1): alerts when the app is closed.
 * The database calls this for each new task_log row that can make an alert (private.push_alert, migration
 * 20261125000200_push_alerts.sql) with { "log_id": <id> } and the shared secret in x-alerts-secret. It works out who
 * to tell with the same rule as the in-app banners (../_shared/alertRules.ts) and sends each of their devices a Web Push.
 *
 * A finished job that made a car Ready also emails the person who asked (Phase 10, task 4), through ../_shared/email.ts.
 *
 * Alert settings (20261210000000_alert_settings.sql): each person's switches (alert_settings, no row: the defaults) decide
 * which pushes they get, and which alerts are also emailed (Phase 33 grid: new job, job done, car moved, flagged). The day-before reminders come in as
 * { "reminder_task_ids": [...] } from private.send_reminders (pg_cron, in the 5 pm hour at the yard), with the same
 * secret; they are refused outside that hour, and each job is claimed once (public.claim_reminders) before it is sent.
 *
 * Feedback (Phase 33, 20261220000000_feedback_email.sql): private.push_feedback posts { "feedback_id": <id> } for every
 * new piece of feedback, with the same secret, and it is emailed to FEEDBACK_EMAIL_TO at once. Nothing about it (id,
 * words, kind or sender) is ever logged or returned: the reply is the same whatever happened.
 *
 * Secrets (names only): ALERTS_SECRET (same value as the Vault secret send_alerts_secret), VAPID_PUBLIC_KEY (same as
 * the app's VITE_VAPID_PUBLIC_KEY), VAPID_PRIVATE_KEY; for the emails RESEND_API_KEY, EMAIL_FROM and APP_URL (the map
 * link; the production address when unset) and FEEDBACK_EMAIL_TO (where feedback goes; unset, none is sent).
 * SUPABASE_URL and SUPABASE_SECRET_KEYS or SUPABASE_SERVICE_ROLE_KEY
 * are provided by Supabase. Deployed with verify_jwt = false (supabase/config.toml): the secret guards it instead.
 * Never logs endpoints, keys, secrets, email addresses or email text.
 */
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.119.2'
import { decodeBase64Url, encodeBase64Url } from 'jsr:@std/encoding@1.0.11/base64url'
import * as webpush from 'jsr:@negrel/webpush@0.5.0'
import {
  alertFor,
  alertSettings,
  emailSwitch,
  eventSends,
  feedbackEmail,
  feedbackFresh,
  isReminderHour,
  nextYardDay,
  parseAlertsRequest,
  readyEmail,
  readyEmailTo,
  reminderSends,
  reminderTag,
  remindersFor,
  type AlertEntry,
  type AlertInput,
  type AlertStaff,
  type AlertTask,
  type Mail,
  type Push,
  type StoredJob,
  type SettingsLookup,
  withCarWords,
} from '../_shared/alertRules.ts'
import { sendEmail } from '../_shared/email.ts'

/** The trigger skips older rows too; this also covers a retry that arrives late. */
const MAX_AGE_MS = 2 * 60_000
/** A push still undelivered after an hour (phone off) is dropped: the board shows it anyway. */
const TTL_SECONDS = 3600
const VAPID_SUBJECT = 'https://ottobay.vercel.app'
const TASK_COLUMNS = 'id, type, rego, priority, start_by, done_by, created_by, assigned_to, created_at, status, flagged, finish_note, scheduled_for, team, move_to_yard, move_to_place, paused_at, either_team'

type Row = Record<string, unknown>

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

/** Constant-time: both sides are hashed first, so length and content never leak through timing. */
async function sameSecret(given: string, expected: string): Promise<boolean> {
  const hash = async (s: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))
  const [a, b] = await Promise.all([hash(given), hash(expected)])
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i]
  return diff === 0
}

function need(name: string): string {
  const value = Deno.env.get(name)
  if (!value) throw new Error(`Missing secret ${name}.`)
  return value
}

/** The new secret key (SUPABASE_SECRET_KEYS, JSON with a "default"), else the legacy service-role key. */
function adminKey(): string {
  const keys = Deno.env.get('SUPABASE_SECRET_KEYS')
  if (keys) {
    const key = (JSON.parse(keys) as Record<string, string>).default
    if (key) return key
  }
  return need('SUPABASE_SERVICE_ROLE_KEY')
}

/** The usual VAPID pair (base64url: the 65-byte public point and the 32-byte private number) as the JWKs the library takes. */
function vapidKeys(): Promise<CryptoKeyPair> {
  const point = decodeBase64Url(need('VAPID_PUBLIC_KEY'))
  if (point.length !== 65 || point[0] !== 4) throw new Error('VAPID_PUBLIC_KEY is not a P-256 public key.')
  const pub = { kty: 'EC', crv: 'P-256', x: encodeBase64Url(point.slice(1, 33)), y: encodeBase64Url(point.slice(33)) }
  return webpush.importVapidKeys({ publicKey: pub, privateKey: { ...pub, d: need('VAPID_PRIVATE_KEY').replace(/=+$/, '') } })
}

function check<T>({ data, error }: { data: T | null; error: { message: string } | null }): T {
  if (error) throw new Error(error.message)
  return data as T
}

const toTask = (r: Row): StoredJob => ({
  id: String(r.id),
  type: String(r.type),
  rego: (r.rego as string | null) ?? null,
  priority: (r.priority as AlertTask['priority']) ?? null,
  startBy: (r.start_by as string | null) ?? null,
  doneBy: (r.done_by as string | null) ?? null,
  createdBy: String(r.created_by),
  assignedTo: (r.assigned_to as string | null) ?? null,
  createdAt: String(r.created_at),
  status: String(r.status),
  flagged: r.flagged === true,
  finishNote: (r.finish_note as string | null) ?? null,
  // Phase 14: the booked day ('YYYY-MM-DD'), or null for ready now.
  scheduledFor: (r.scheduled_for as string | null) ?? null,
  // Phase 36: the groomers' queue or the mechanics' (service), and where a Move car goes (a yard id or a place).
  team: (r.team as string | null) ?? 'groomers',
  moveToYard: (r.move_to_yard as string | null) ?? null,
  moveToPlace: (r.move_to_place as string | null) ?? null,
  // Phase 38: paused by its person, and an Any job for both teams.
  pausedAt: (r.paused_at as string | null) ?? null,
  eitherTeam: r.either_team === true,
})

/**
 * The jobs with their car words filled in (withCarWords): whether each car is a stock car, and the yard names a Move car
 * goes to. Reads only cars.registered for these jobs' cars and the yard names, which every signed-in person sees anyway.
 */
async function withWords(db: SupabaseClient, rows: Row[]): Promise<StoredJob[]> {
  const tasks = rows.map(toTask)
  const regos = [...new Set(tasks.flatMap((t) => (t.rego ? [t.rego] : [])))]
  const needYards = tasks.some((t) => t.moveToYard)
  const [cars, yards] = await Promise.all([
    regos.length ? db.from('cars').select('rego, registered').in('rego', regos) : { data: [], error: null },
    needYards ? db.from('yards').select('id, name') : { data: [], error: null },
  ])
  return withCarWords(
    tasks,
    (check(cars) as Row[]).map((c) => ({ rego: String(c.rego), registered: c.registered !== false })),
    (check(yards) as Row[]).map((y) => ({ id: String(y.id), name: String(y.name) })),
  )
}

const toStaff = (r: Row): AlertStaff => ({
  id: String(r.id),
  name: String(r.name),
  role: String(r.role),
  rank: Number(r.rank),
  active: r.active === true,
  shiftStatus: String(r.shift_status) as AlertStaff['shiftStatus'],
})

/** Sends one push. False when it didn't go; a device the push service says is gone (404, 410) is removed. */
async function push(db: SupabaseClient, vapid: CryptoKeyPair, sub: Row, payload: string, urgent: boolean): Promise<boolean> {
  const endpoint = String(sub.endpoint)
  try {
    // A fresh application server (and so a fresh ECDH key pair) for every message.
    const server = await webpush.ApplicationServer.new({ contactInformation: VAPID_SUBJECT, vapidKeys: vapid })
    await server
      .subscribe({ endpoint, keys: { p256dh: String(sub.p256dh), auth: String(sub.auth) } })
      .pushTextMessage(payload, { ttl: TTL_SECONDS, urgency: urgent ? webpush.Urgency.High : webpush.Urgency.Normal })
    return true
  } catch (e) {
    const status = e instanceof webpush.PushMessageError ? e.response.status : null
    if (status === 404 || status === 410) {
      check(await db.from('push_subscriptions').delete().eq('endpoint', endpoint))
    } else {
      console.error(`send-alerts: a push failed (${status ?? (e instanceof Error ? e.name : 'error')}).`)
    }
    return false
  }
}

const appUrl = () => Deno.env.get('APP_URL') || VAPID_SUBJECT

/**
 * Each person's alert switches (no row: the defaults), by staff id. If they can't be read: null, so pushes still go as by
 * default and no switch-governed email goes (eventSends, reminderSends). Logs a fixed line, never the error text.
 */
async function loadSettings(db: SupabaseClient, people: readonly AlertStaff[]): Promise<SettingsLookup> {
  const roleOf = new Map(people.map((s) => [s.id, s.role]))
  const fallback = (id: string) => alertSettings(null, roleOf.get(id) ?? '')
  if (!people.length) return fallback
  const { data, error } = await db.from('alert_settings').select('*').in('staff_id', [...roleOf.keys()])
  if (error) {
    console.error('send-alerts: could not read alert settings; pushes use the defaults and switch emails are skipped.')
    return null
  }
  const byId = new Map((data as Row[]).map((r) => [String(r.staff_id), alertSettings(r, roleOf.get(String(r.staff_id)) ?? '')]))
  return (id) => byId.get(id) ?? fallback(id)
}

/**
 * The work emails of these people, for those who have one. If they can't be read: none, so the switch emails are skipped
 * and the pushes still go. Logs a fixed line, never the error text.
 */
async function workEmails(db: SupabaseClient, ids: string[]): Promise<Map<string, string>> {
  if (!ids.length) return new Map()
  const { data, error } = await db.from('staff_emails').select('staff_id, work_email').in('staff_id', ids).not('work_email', 'is', null)
  if (error) {
    console.error('send-alerts: could not read work emails; switch emails are skipped.')
    return new Map()
  }
  return new Map((data as Row[]).map((r) => [String(r.staff_id), String(r.work_email)]))
}

/** Sends the pushes and the emails; one failing doesn't stop the other, and the first failure is thrown after both. */
async function deliver(db: SupabaseClient, { pushes, mails }: { pushes: Push[]; mails: Mail[] }): Promise<{ sent: number; emailed: number }> {
  const [sent, emailed] = await Promise.allSettled([pushTo(db, pushes), Promise.all(mails.map((m) => sendEmail(m.to, m.content)))])
  const failed = [sent, emailed].find((r) => r.status === 'rejected')
  if (failed) throw failed.reason
  return { sent: sent.status === 'fulfilled' ? sent.value : 0, emailed: emailed.status === 'fulfilled' ? emailed.value.filter(Boolean).length : 0 }
}

const service = () => createClient(need('SUPABASE_URL'), adminKey(), { auth: { persistSession: false, autoRefreshToken: false } })

/** Sends the pushes, the car-ready email and the new-job emails for one log row. One failing doesn't stop the others. */
async function sendAlerts(logId: number): Promise<{ sent: number; emailed: boolean }> {
  const db = service()
  const log = check(await db.from('task_log').select('at, staff_id, action, task_id, rego, note').eq('id', logId).maybeSingle()) as Row | null
  // Only a car move alerts without a job (Phase 33).
  if (!log || (!log.task_id && log.action !== 'car_moved') || Date.now() - Date.parse(String(log.at)) > MAX_AGE_MS) return { sent: 0, emailed: false }
  const entry: AlertEntry = {
    at: String(log.at),
    staffId: String(log.staff_id),
    action: String(log.action),
    taskId: log.task_id ? String(log.task_id) : null,
    note: (log.note as string | null) ?? null,
    rego: (log.rego as string | null) ?? null,
  }

  // The entry's task, plus every queued one for "top of your queue". The task id comes from the database (a uuid).
  const [taskRows, staffRows] = await Promise.all([
    entry.taskId ? db.from('tasks').select(TASK_COLUMNS).or(`id.eq.${entry.taskId},status.eq.queued`) : { data: [], error: null },
    db.from('staff').select('id, name, role, rank, active, shift_status'),
  ])
  const staff = (check(staffRows) as Row[]).map(toStaff)
  const tasks = await withWords(db, check(taskRows) as Row[])
  // ponytail: topBefore false. The function only sees the state after the change, so an edited High job that is
  // now on top of a groomer's Up next always alerts them (Karlos's call). Passing the old queue top in the log row would fix it.
  const ready = await carTurnedReady(db, entry, tasks)
  const input: AlertInput = { tasks, staff, topBefore: false, now: new Date(), carTurnedReady: ready, car: await alertCar(db, entry, tasks, ready) }

  const [sent, emailed] = await Promise.allSettled([sendHeard(db, entry, input), sendReadyEmail(db, entry, input)])
  const failed = [sent, emailed].find((r) => r.status === 'rejected')
  if (failed) throw failed.reason
  return { sent: sent.status === 'fulfilled' ? sent.value : 0, emailed: emailed.status === 'fulfilled' && emailed.value }
}

/** The pushes (by each person's switches) and the new-job emails for one log row. Returns how many pushes went. */
async function sendHeard(db: SupabaseClient, entry: AlertEntry, input: AlertInput): Promise<number> {
  // alertFor already leaves out the actor and turned-off logins.
  const heard = input.staff.flatMap((s) => {
    const alert = alertFor(s, entry, input)
    return alert ? [{ staff: s, alert }] : []
  })
  if (!heard.length) return 0
  const settings = await loadSettings(db, heard.map((h) => h.staff))
  // Work emails only for the people who switched this kind's email on.
  const mailable = settings
    ? heard.filter((h) => {
        const key = emailSwitch(entry, h.alert.kind)
        return key !== null && settings(h.staff.id)[key]
      })
    : []
  const emails = await workEmails(db, mailable.map((h) => h.staff.id))
  return (await deliver(db, eventSends(entry, heard, settings, emails, appUrl()))).sent
}

/**
 * The day-before reminders. private.send_reminders posts the ids of tomorrow's booked jobs nobody has claimed yet; only
 * in the 5 pm hour at the yard. Each job is claimed for its day first (public.claim_reminders, exactly once even if the
 * same post is replayed or two arrive together), and only the jobs this call won are sent. A claimed job whose send then
 * fails is not sent again: never twice beats maybe once.
 */
async function sendReminders(taskIds: string[]): Promise<{ sent: number; emailed: number }> {
  const db = service()
  const won = (check(await db.rpc('claim_reminders', { p_task_ids: taskIds })) as string[] | null) ?? []
  if (!won.length) return { sent: 0, emailed: 0 }
  const [taskRows, staffRows] = await Promise.all([
    db.from('tasks').select(TASK_COLUMNS).in('id', won),
    db.from('staff').select('id, name, role, rank, active, shift_status'),
  ])
  const now = new Date()
  const reminders = remindersFor(await withWords(db, check(taskRows) as Row[]), (check(staffRows) as Row[]).map(toStaff), now)
  const settings = await loadSettings(db, reminders.map((r) => r.staff))
  // Work emails only for the people who switched reminder emails on.
  const emails = await workEmails(db, settings ? reminders.filter((r) => settings(r.staff.id).email_reminders).map((r) => r.staff.id) : [])
  return deliver(db, reminderSends(reminders, reminderTag(nextYardDay(now), won), settings, emails, appUrl()))
}

/**
 * Whether this finished job made its car Ready: finish_task logs car_status in the same transaction, so with the same
 * time. Read once and used for both the "GBA202 is ready" alert and the email (Phase 33).
 */
async function carTurnedReady(db: SupabaseClient, entry: AlertEntry, tasks: readonly AlertTask[]): Promise<boolean> {
  const task = tasks.find((t) => t.id === entry.taskId)
  if (entry.action !== 'finished' || !task?.rego) return false
  const readied = check(
    await db.from('task_log').select('id').eq('action', 'car_status').eq('rego', task.rego).eq('staff_id', entry.staffId).eq('at', entry.at).limit(1),
  ) as Row[]
  return readied.length > 0
}

/** The car a car-moved or car-ready alert names, for its label ("Stock 40217"; Phase 35). Null for any other alert. */
async function alertCar(db: SupabaseClient, entry: AlertEntry, tasks: readonly AlertTask[], ready: boolean): Promise<AlertInput['car']> {
  const key = entry.action === 'car_moved' ? entry.rego : ready ? tasks.find((t) => t.id === entry.taskId)?.rego : null
  if (!key) return null
  const car = check(await db.from('cars').select('rego, registered').eq('rego', key).maybeSingle()) as Row | null
  return car ? { rego: String(car.rego), registered: car.registered !== false } : null
}

/** Phase 10, task 4: "GBA202 is ready" to the person who asked, when this finished job made the car Ready (rule in ../_shared/alertRules.ts). */
async function sendReadyEmail(db: SupabaseClient, entry: AlertEntry, input: AlertInput): Promise<boolean> {
  const task = input.tasks.find((t) => t.id === entry.taskId)
  if (entry.action !== 'finished' || !task?.rego || !input.carTurnedReady) return false
  const row = check(await db.from('staff_emails').select('work_email, email_ready_alerts').eq('staff_id', task.createdBy).maybeSingle()) as Row | null
  const to = readyEmailTo(entry, {
    task,
    staff: input.staff,
    email: row && { workEmail: (row.work_email as string | null) ?? null, on: row.email_ready_alerts === true },
    carTurnedReady: true,
  })
  if (!to) return false

  const car = check(await db.from('cars').select('rego, registered, make, colour, yard_id, slot').eq('rego', task.rego).maybeSingle()) as Row | null
  if (!car) return false
  const yard = car.yard_id ? (check(await db.from('yards').select('name').eq('id', car.yard_id).maybeSingle()) as Row | null) : null
  const content = readyEmail(
    { rego: String(car.rego), registered: car.registered !== false, make: String(car.make), colour: String(car.colour), yard: yard ? String(yard.name) : null, bay: (car.slot as string | null) ?? null },
    appUrl(),
  )
  return sendEmail(to, content)
}

/**
 * Emails one new piece of feedback to the owners. Read with the service role; nothing is sent for an unknown id or for
 * feedback older than yesterday at the yard (a replayed post). Sends nothing until RESEND_API_KEY, EMAIL_FROM and
 * FEEDBACK_EMAIL_TO are all set. Never logs or returns the id, the words or the sender.
 */
async function sendFeedback(feedbackId: string): Promise<void> {
  const to = Deno.env.get('FEEDBACK_EMAIL_TO')
  if (!to || !Deno.env.get('RESEND_API_KEY') || !Deno.env.get('EMAIL_FROM')) {
    console.warn('send-alerts: feedback email off.')
    return
  }
  const db = service()
  const row = check(await db.from('feedback').select('body, kind, staff_id, created_on').eq('id', feedbackId).maybeSingle()) as Row | null
  if (!row || !feedbackFresh(String(row.created_on), new Date())) return
  let sender: string | null = null
  if (row.staff_id) {
    const s = check(await db.from('staff').select('name, role').eq('id', row.staff_id).maybeSingle()) as Row | null
    sender = s ? (s.role === 'admin' ? `${s.name} (KP)` : String(s.name)) : 'Someone'
  }
  if (!(await sendEmail(to, feedbackEmail((row.kind as string | null) ?? null, String(row.body), sender, appUrl())))) {
    console.error('send-alerts: a feedback email did not go.')
  }
}

/** Sends each person's push to every device they turned alerts on for. Returns how many went. */
async function pushTo(db: SupabaseClient, outgoing: Push[]): Promise<number> {
  if (!outgoing.length) return 0
  const byId = new Map(outgoing.map((o) => [o.staffId, o]))
  const subs = check(await db.from('push_subscriptions').select('endpoint, staff_id, p256dh, auth').in('staff_id', [...byId.keys()])) as Row[]
  if (!subs.length) return 0
  const vapid = await vapidKeys()
  const sent = await Promise.all(
    subs.map((sub) => {
      const o = byId.get(String(sub.staff_id))!
      return push(db, vapid, sub, JSON.stringify({ title: 'Ottobay', body: o.text, tag: o.tag, url: o.url }), o.urgent)
    }),
  )
  return sent.filter(Boolean).length
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'POST only.' }, 405)
  const secret = Deno.env.get('ALERTS_SECRET')
  if (!secret) {
    console.error('send-alerts: ALERTS_SECRET is not set.')
    return json({ error: 'Not set up.' }, 500)
  }
  // Checked before the body is read, for both the push trigger and the reminders.
  if (!(await sameSecret(req.headers.get('x-alerts-secret') ?? '', secret))) return json({ error: 'Not allowed.' }, 401)

  let asked: ReturnType<typeof parseAlertsRequest>
  try {
    asked = parseAlertsRequest(await req.json())
  } catch {
    return json({ error: 'Send JSON: { "log_id": <id> }, { "reminder_task_ids": [<job id>, ...] } or { "feedback_id": <id> }.' }, 400)
  }
  if ('error' in asked) return json({ error: asked.error }, 400)
  // A replayed reminder post outside the 5 pm hour is refused; inside it, claim_reminders sends each job once at most.
  if ('taskIds' in asked && !isReminderHour(new Date())) return json({ error: 'Reminders go out at 5 pm at the yard.' }, 409)

  if ('feedbackId' in asked) {
    // The same reply whatever happened, and no error text: nothing that could tie a person to a piece of feedback.
    try {
      await sendFeedback(asked.feedbackId)
    } catch {
      console.error('send-alerts: a feedback email failed.')
    }
    return json({ ok: true })
  }

  try {
    return json('taskIds' in asked ? await sendReminders(asked.taskIds) : await sendAlerts(asked.logId))
  } catch (e) {
    console.error(`send-alerts: ${e instanceof Error ? e.message : 'failed'}`)
    return json({ error: 'Could not send alerts.' }, 500)
  }
})
