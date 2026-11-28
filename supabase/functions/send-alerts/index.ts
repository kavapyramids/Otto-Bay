/**
 * send-alerts (Phase 7, task 1): alerts when the app is closed.
 * The database calls this for each new task_log row that can make an alert (private.push_alert, migration
 * 20261125000200_push_alerts.sql) with { "log_id": <id> } and the shared secret in x-alerts-secret. It works out who
 * to tell with the same rule as the in-app banners (../_shared/alertRules.ts) and sends each of their devices a Web Push.
 *
 * A finished job that made a car Ready also emails the person who asked (Phase 10, task 4), through ../_shared/email.ts.
 *
 * Secrets (names only): ALERTS_SECRET (same value as the Vault secret send_alerts_secret), VAPID_PUBLIC_KEY (same as
 * the app's VITE_VAPID_PUBLIC_KEY), VAPID_PRIVATE_KEY; for the emails RESEND_API_KEY, EMAIL_FROM and APP_URL (the map
 * link; the production address when unset). SUPABASE_URL and SUPABASE_SECRET_KEYS or SUPABASE_SERVICE_ROLE_KEY
 * are provided by Supabase. Deployed with verify_jwt = false (supabase/config.toml): the secret guards it instead.
 * Never logs endpoints, keys, secrets, email addresses or email text.
 */
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.119.2'
import { decodeBase64Url, encodeBase64Url } from 'jsr:@std/encoding@1.0.11/base64url'
import * as webpush from 'jsr:@negrel/webpush@0.5.0'
import {
  alertFor,
  alertLink,
  entryId,
  readyEmail,
  readyEmailTo,
  type AlertEntry,
  type AlertInput,
  type AlertStaff,
  type AlertTask,
  type AlertText,
} from '../_shared/alertRules.ts'
import { sendEmail } from '../_shared/email.ts'

/** The trigger skips older rows too; this also covers a retry that arrives late. */
const MAX_AGE_MS = 2 * 60_000
/** A push still undelivered after an hour (phone off) is dropped: the board shows it anyway. */
const TTL_SECONDS = 3600
const VAPID_SUBJECT = 'https://groomers-bay.vercel.app'
const TASK_COLUMNS = 'id, type, rego, priority, start_by, done_by, created_by, assigned_to, created_at, status, flagged, finish_note'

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

const toTask = (r: Row): AlertTask => ({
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
  // Phase 14: null (ready now) until the booked jobs migration lands and scheduled_for joins TASK_COLUMNS.
  scheduledFor: (r.scheduled_for as string | null) ?? null,
})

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

/** Sends the pushes and the car-ready email for one log row. Either failing doesn't stop the other. */
async function sendAlerts(logId: number): Promise<{ sent: number; emailed: boolean }> {
  const db = createClient(need('SUPABASE_URL'), adminKey(), { auth: { persistSession: false, autoRefreshToken: false } })
  const log = check(await db.from('task_log').select('at, staff_id, action, task_id, note').eq('id', logId).maybeSingle()) as Row | null
  if (!log?.task_id || Date.now() - Date.parse(String(log.at)) > MAX_AGE_MS) return { sent: 0, emailed: false }
  const entry: AlertEntry = {
    at: String(log.at),
    staffId: String(log.staff_id),
    action: String(log.action),
    taskId: String(log.task_id),
    note: (log.note as string | null) ?? null,
  }

  // The entry's task, plus every queued one for "top of your queue". The task id comes from the database (a uuid).
  const [taskRows, staffRows] = await Promise.all([
    db.from('tasks').select(TASK_COLUMNS).or(`id.eq.${entry.taskId},status.eq.queued`),
    db.from('staff').select('id, name, role, rank, active, shift_status'),
  ])
  const staff = (check(staffRows) as Row[]).map(toStaff)
  // ponytail: topBefore false. The function only sees the state after the change, so an edited High job that is
  // now on top of a groomer's Up next always alerts them (Karlos's call). Passing the old queue top in the log row would fix it.
  const input = { tasks: (check(taskRows) as Row[]).map(toTask), staff, topBefore: false, now: new Date() }

  const [pushes, email] = await Promise.allSettled([sendPushes(db, entry, input), sendReadyEmail(db, entry, input)])
  const failed = [pushes, email].find((r) => r.status === 'rejected')
  if (failed) throw failed.reason
  return { sent: pushes.status === 'fulfilled' ? pushes.value : 0, emailed: email.status === 'fulfilled' && email.value }
}

/**
 * Phase 10, task 4: "GBA202 is ready" to the person who asked, when this finished job made the car Ready
 * (rule in ../_shared/alertRules.ts). finish_task logs car_status in the same transaction, so with the same time.
 */
async function sendReadyEmail(db: SupabaseClient, entry: AlertEntry, input: AlertInput): Promise<boolean> {
  const task = input.tasks.find((t) => t.id === entry.taskId)
  if (entry.action !== 'finished' || !task?.rego) return false
  const [readied, emailRow] = await Promise.all([
    db.from('task_log').select('id').eq('action', 'car_status').eq('rego', task.rego).eq('staff_id', entry.staffId).eq('at', entry.at).limit(1),
    db.from('staff_emails').select('work_email, email_ready_alerts').eq('staff_id', task.createdBy).maybeSingle(),
  ])
  const row = check(emailRow) as Row | null
  const to = readyEmailTo(entry, {
    task,
    staff: input.staff,
    email: row && { workEmail: (row.work_email as string | null) ?? null, on: row.email_ready_alerts === true },
    carTurnedReady: (check(readied) as Row[]).length > 0,
  })
  if (!to) return false

  const car = check(await db.from('cars').select('rego, make, colour, yard_id, slot').eq('rego', task.rego).maybeSingle()) as Row | null
  if (!car) return false
  const yard = car.yard_id ? (check(await db.from('yards').select('name').eq('id', car.yard_id).maybeSingle()) as Row | null) : null
  const content = readyEmail(
    { rego: String(car.rego), make: String(car.make), colour: String(car.colour), yard: yard ? String(yard.name) : null, bay: (car.slot as string | null) ?? null },
    Deno.env.get('APP_URL') || VAPID_SUBJECT,
  )
  return sendEmail(to, content)
}

/** Sends the pushes for one log row. Returns how many went. */
async function sendPushes(db: SupabaseClient, entry: AlertEntry, input: AlertInput): Promise<number> {
  const { staff } = input
  // alertFor already leaves out the actor and turned-off logins.
  const alerts = new Map<string, { alert: AlertText; role: string }>()
  for (const s of staff) {
    const alert = alertFor(s, entry, input)
    if (alert) alerts.set(s.id, { alert, role: s.role })
  }
  if (!alerts.size) return 0

  const subs = check(await db.from('push_subscriptions').select('endpoint, staff_id, p256dh, auth').in('staff_id', [...alerts.keys()])) as Row[]
  if (!subs.length) return 0
  const vapid = await vapidKeys()
  const tag = entryId(entry)
  const sent = await Promise.all(
    subs.map((sub) => {
      const { alert, role } = alerts.get(String(sub.staff_id))!
      return push(db, vapid, sub, JSON.stringify({ title: 'Ottobay', body: alert.text, tag, url: alertLink(role) }), alert.sound)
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
  if (!(await sameSecret(req.headers.get('x-alerts-secret') ?? '', secret))) return json({ error: 'Not allowed.' }, 401)

  let logId: number
  try {
    logId = Number((await req.json() as { log_id?: unknown }).log_id)
  } catch {
    return json({ error: 'Send JSON: { "log_id": <id> }.' }, 400)
  }
  if (!Number.isSafeInteger(logId) || logId <= 0) return json({ error: 'log_id must be a task_log id.' }, 400)

  try {
    return json(await sendAlerts(logId))
  } catch (e) {
    console.error(`send-alerts: ${e instanceof Error ? e.message : 'failed'}`)
    return json({ error: 'Could not send alerts.' }, 500)
  }
})
