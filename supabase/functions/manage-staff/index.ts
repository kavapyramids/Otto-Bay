// manage-staff (Phase 7, task 2): Tracy and RJ add staff, turn logins off or on, and reset PINs.
// The database checks every rule as the signed-in manager (add_staff, set_staff_active, log_pin_reset);
// only then does this use the service-role key for the Auth part. PINs, request bodies and keys are never logged.

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { freeLogin, newPin, readRequest, type Role } from './logic.ts'

const CORS = {
  // Any origin is fine: the caller proves who they are with a bearer token, not cookies.
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
/** Banned for 100 years: as good as forever, and undone with 'none'. */
const BAN_FOREVER = '876000h'
/** Same as loginEmail() in src/data/backend.ts. */
const email = (login: string) => `${login}@groomersbay.test`
/** How many logins to try when the first ones turn out to be taken in Auth. */
const LOGIN_TRIES = 5

const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

/** A refusal with words for the manager (the database's own message). Sent back as a 400. */
class Refused extends Error {}

/** A key from its own setting, or the `default` entry of the newer JSON list of keys. Never echoed. */
function key(single: string, list: string): string | undefined {
  const value = Deno.env.get(single)
  if (value) return value
  try {
    const parsed: unknown = JSON.parse(Deno.env.get(list) ?? 'null')
    const fallback = (parsed as { default?: unknown } | null)?.default
    return typeof fallback === 'string' && fallback ? fallback : undefined
  } catch {
    return undefined
  }
}

/** Runs a database function as the signed-in manager; its refusal becomes the words we send back. */
async function asManager(user: SupabaseClient, fn: string, args: Record<string, unknown>): Promise<void> {
  const { error } = await user.rpc(fn, args)
  if (error) throw new Refused(error.message)
}

/** Fails loudly on an Auth admin error (logged without details that could hold a PIN). */
function adminOk(error: { message: string } | null, what: string): void {
  if (error) throw new Error(`${what}: ${error.message}`)
}

async function addStaff(user: SupabaseClient, admin: SupabaseClient, callerId: string, name: string, role: Role) {
  const { data: staff, error } = await admin.from('staff').select('id, login, role, active')
  adminOk(error, 'read staff')
  const rows = (staff ?? []) as { id: string; login: string; role: string; active: boolean }[]
  // Checked here too, so nobody else can even make a passing Auth user. The database checks it again.
  const me = rows.find((s) => s.id === callerId)
  if (!me?.active || (me.role !== 'manager' && me.role !== 'gm')) throw new Refused('You are not allowed to do that.')

  const taken = new Set(rows.map((s) => s.login))
  const pin = newPin()
  for (let i = 0; i < LOGIN_TRIES; i++) {
    const login = freeLogin(name, taken)
    const made = await admin.auth.admin.createUser({ email: email(login), password: pin, email_confirm: true, user_metadata: { name } })
    if (made.error?.code === 'email_exists') {
      // An Auth login with no staff row (left from a full reset): try the next name.
      taken.add(login)
      continue
    }
    adminOk(made.error, 'create login')
    const id = made.data.user!.id
    try {
      await asManager(user, 'add_staff', { p_id: id, p_login: login, p_name: name, p_role: role })
    } catch (e) {
      // The database said no, so the login it was for goes too.
      const { error: undo } = await admin.auth.admin.deleteUser(id)
      if (undo) console.error('manage-staff: could not remove a refused login', undo.message)
      throw e
    }
    return { pin }
  }
  throw new Refused('Could not find a free login. Try a different name.')
}

/**
 * Signs the person out on every device, so a reset PIN or a turned-off login can't stay signed in elsewhere.
 * Their access token still works until it expires (up to an hour); the database already refuses a turned-off one.
 * Best effort: the PIN or ban is already in place, so a failure here is logged, not shown.
 */
async function endSessions(admin: SupabaseClient, staffId: string): Promise<void> {
  const { error } = await admin.rpc('end_sessions', { p_user: staffId })
  if (error) console.error('manage-staff: could not end sessions:', error.message)
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return reply(405, { error: 'Use POST.' })
  const authorization = req.headers.get('Authorization')
  if (!authorization?.startsWith('Bearer ')) return reply(401, { error: 'Sign in again, then try again.' })

  const url = Deno.env.get('SUPABASE_URL')
  const anonKey = key('SUPABASE_ANON_KEY', 'SUPABASE_PUBLISHABLE_KEYS')
  const adminKey = key('SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_SECRET_KEYS')
  if (!url || !anonKey || !adminKey) return reply(500, { error: 'Not set up' })

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return reply(400, { error: "That request didn't make sense." })
  }
  const request = readRequest(body)
  if (typeof request === 'string') return reply(400, { error: request })

  const session = { persistSession: false, autoRefreshToken: false }
  const user = createClient(url, anonKey, { global: { headers: { Authorization: authorization } }, auth: session })
  const admin = createClient(url, adminKey, { auth: session })

  try {
    const { data: who, error: whoError } = await user.auth.getUser(authorization.slice('Bearer '.length))
    if (whoError || !who.user) return reply(401, { error: 'Sign in again, then try again.' })

    if (request.action === 'add') return reply(200, await addStaff(user, admin, who.user.id, request.name, request.role))

    if (request.action === 'reset_pin') {
      await asManager(user, 'log_pin_reset', { p_staff: request.staffId })
      const pin = newPin()
      const { error } = await admin.auth.admin.updateUserById(request.staffId, { password: pin })
      adminOk(error, 'set PIN')
      await endSessions(admin, request.staffId)
      return reply(200, { pin })
    }

    await asManager(user, 'set_staff_active', { p_staff: request.staffId, p_active: request.active })
    // A turned-off login can't sign in; the database already blocks its reads and writes.
    const { error } = await admin.auth.admin.updateUserById(request.staffId, { ban_duration: request.active ? 'none' : BAN_FOREVER })
    adminOk(error, 'ban or unban login')
    if (!request.active) await endSessions(admin, request.staffId)
    return reply(200, {})
  } catch (e) {
    if (e instanceof Refused) return reply(400, { error: e.message })
    console.error(`manage-staff ${request.action} failed:`, e instanceof Error ? e.message : 'unknown error')
    return reply(500, { error: "Something went wrong and it didn't finish. Try again." })
  }
})
