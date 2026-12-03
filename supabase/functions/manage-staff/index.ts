// manage-staff (Phase 7, task 2): Tracy and RJ add staff, turn logins off or on, and give setup codes.
// The database checks every rule as the signed-in manager (add_staff, set_staff_active, issue_setup_code);
// only then does this use the service-role key for the Auth part. PINs, codes, request bodies and keys are never logged.
// Phase 10: anyone changes their own PIN here (change_pin: robot check, rate limit, old PIN checked, new one 8 numbers,
// not weak and nobody else's; see public.pin_change_check).
// A PIN is never an Auth password: every PIN set here becomes pinPassword(PIN, PIN_PEPPER) (see _shared/guard.ts), and
// without PIN_PEPPER adding staff, setup codes and changing PINs are refused.
// Phase 13: an admin login (KP) may do what a general manager may here, but nobody can add an admin, or give one a code
// or turn one off (refuseAdminTarget); an admin changes its own PIN with Change PIN like anyone else.
// Phase 24: a manager never sees a PIN. setup_code (the Staff page's "Setup code" or "Reset PIN") clears the person's
// PIN and gives back a single-use, 30-minute code, once, in this reply only; the person sets their own PIN with it
// (forgot-pin's setup action). add makes the login with no PIN and gives back its first code the same way.

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'
// The shared CORS (any origin: the caller proves who they are with a bearer token, not cookies) and reply, which tells
// no browser or proxy to keep a copy (a new PIN is in it).
import { clientIp, CORS, envKey, keyedHash, legacyPin, newSetupCode, PIN_TAKEN, pinMark, pinPassword, readPepper, reply, setupCodeHash, TOO_MANY_TRIES, turnstilePassed, UNKNOWN_IP } from '../_shared/guard.ts'
import { canManageStaff, firstCode, freeLogin, readRequest, refusalWords, targetRefusal, WRONG_OLD_PIN, type Role } from './logic.ts'

/** Banned for 100 years: as good as forever, and undone with 'none'. */
const BAN_FOREVER = '876000h'
/** Same as loginEmail() in src/data/backend.ts. */
const email = (login: string) => `${login}@groomersbay.test`
/** How many logins to try when the first ones turn out to be taken in Auth. */
const LOGIN_TRIES = 5

const NOT_FINISHED = "Something went wrong and it didn't finish. Try again."

/** A refusal with words for the manager (the database's own message). Sent back as a 400. */
class Refused extends Error {}

const key = (single: string, list: string) => envKey((n) => Deno.env.get(n), single, list)

/** The Auth password and its mark for a PIN: what every PIN set here is stored as. */
const authPin = async (pin: string, pepper: string) => ({ password: await pinPassword(pin, pepper), app_metadata: pinMark(pin) })

/**
 * A database error: its own deliberate refusal becomes the words we send back (a 400); anything else is a failure,
 * logged by its code only, with the generic reply.
 */
function refuseOrFail(fn: string, error: { code?: string; message: string }): never {
  const words = refusalWords(error)
  if (words) throw new Refused(words)
  throw new Error(`${fn} (${error.code ?? 'no code'})`)
}

/** Runs a database function as the signed-in manager. */
async function asManager(user: SupabaseClient, fn: string, args: Record<string, unknown>): Promise<void> {
  const { error } = await user.rpc(fn, args)
  if (error) refuseOrFail(fn, error)
}

/** Fails loudly on an Auth admin error (logged without details that could hold a PIN). */
function adminOk(error: { message: string } | null, what: string): void {
  if (error) throw new Error(`${what}: ${error.message}`)
}

/**
 * A fresh setup code for the person, made here and stored only as its keyed hash: issue_setup_code (as the manager, so
 * it checks the real caller) clears their PIN, ends their sessions and replaces their links and codes with it.
 * The code goes back once, to this manager; it is never logged or stored.
 */
async function setupCode(user: SupabaseClient, staffId: string, adminKey: string): Promise<{ code: string }> {
  const code = newSetupCode()
  await asManager(user, 'issue_setup_code', { p_staff: staffId, p_code_hash: await setupCodeHash(code, adminKey) })
  return { code }
}

/**
 * Makes the Auth login with no password (Auth stores a random one nobody knows, and no PIN mark, so it counts as Not
 * set up: private.has_pin), its staff row, and its first setup code.
 */
async function addStaff(user: SupabaseClient, admin: SupabaseClient, callerId: string, name: string, role: Role, adminKey: string) {
  const { data: staff, error } = await admin.from('staff').select('id, login, role, active')
  adminOk(error, 'read staff')
  const rows = (staff ?? []) as { id: string; login: string; role: string; active: boolean }[]
  // Checked here too, so nobody else can even make a passing Auth user. The database checks it again.
  const me = rows.find((s) => s.id === callerId)
  if (!me?.active || !canManageStaff(me.role)) throw new Refused('You are not allowed to do that.')

  const taken = new Set(rows.map((s) => s.login))
  for (let i = 0; i < LOGIN_TRIES; i++) {
    const login = freeLogin(name, taken)
    const made = await admin.auth.admin.createUser({ email: email(login), email_confirm: true, user_metadata: { name } })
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
    // The person is added now; if their code fails, the reply says so and the Staff page shows them as Not set up.
    return firstCode(() => setupCode(user, id, adminKey), (why) => console.error('manage-staff: added, but no setup code', why))
  }
  throw new Refused('Could not find a free login. Try a different name.')
}

/**
 * Refuses before any change when the target is an admin login (Phase 13), whoever asks, an admin included. The role
 * is read here with the service role, never taken from the request. An unknown id passes: the database says so.
 */
async function refuseAdminTarget(admin: SupabaseClient, staffId: string): Promise<void> {
  const { data, error } = await admin.from('staff').select('role').eq('id', staffId).maybeSingle()
  adminOk(error, 'read target')
  const words = targetRefusal((data as { role: string } | null)?.role)
  if (words) throw new Refused(words)
}

/**
 * Signs the person out on every device, so a changed PIN or a turned-off login can't stay signed in elsewhere.
 * The database refuses an access token whose session is gone (private.session_live), so their tokens stop at once.
 * Best effort: the PIN or ban is already in place, so a failure here is logged, not shown.
 */
async function endSessions(admin: SupabaseClient, staffId: string): Promise<void> {
  const { error } = await admin.rpc('end_sessions', { p_user: staffId })
  if (error) console.error('manage-staff: could not end sessions:', error.message)
}

/** Words for each refusal pin_change_check can give. */
const CHANGE_REFUSED: Record<string, string> = {
  wrong: WRONG_OLD_PIN,
  taken: PIN_TAKEN,
  too_many: TOO_MANY_TRIES,
}

/**
 * The signed-in person changes their own PIN. The database checks the rate limits, their PIN now, and that the new
 * one is nobody else's; a wrong PIN now and a taken new PIN both count as failed tries (a "taken" confirms a PIN
 * someone uses). Supabase Auth ends every session the person has when the admin API sets a password (seen on a local
 * stack, GoTrue v2.197), the one they changed it from too, so every session is ended here on purpose, and this device
 * gets a fresh one: a one-time sign-in token hash, swapped for a session by the app, as after pin-sign-in.
 */
async function changePin(admin: SupabaseClient, req: Request, staffId: string, authEmail: string, oldPin: string, newPin: string, token: string | null, adminKey: string, pepper: string): Promise<{ token_hash: string }> {
  const secret = Deno.env.get('TURNSTILE_SECRET_KEY')
  if (!secret) throw new Error('change PIN: not set up')
  const ip = clientIp(req.headers)
  if (!(await turnstilePassed(secret, token, fetch, Deno.env.get('TURNSTILE_HOSTNAMES')))) throw new Refused("The robot check didn't work. Try again.")
  const { data, error } = await admin.rpc('pin_change_check', {
    p_staff: staffId,
    p_old: await pinPassword(oldPin, pepper),
    p_old_pin: legacyPin(oldPin),
    p_new: await pinPassword(newPin, pepper),
    p_new_pin: legacyPin(newPin),
    p_ip_hash: await keyedHash(`ip:${ip}`, adminKey),
    p_ip_unknown: ip === UNKNOWN_IP,
  })
  // The database's own refusal ("This login is turned off") is safe to show; anything else gets the generic reply.
  if (error) refuseOrFail('pin_change_check', error)
  if (data !== 'ok') throw new Refused(CHANGE_REFUSED[String(data)] ?? CHANGE_REFUSED.wrong)
  const { error: setError } = await admin.auth.admin.updateUserById(staffId, await authPin(newPin, pepper))
  adminOk(setError, 'set PIN')
  await endSessions(admin, staffId)
  const link = await admin.auth.admin.generateLink({ type: 'magiclink', email: authEmail })
  const tokenHash = link.data?.properties?.hashed_token
  if (link.error || !tokenHash) throw new Error(`sign-in link (${link.error?.code ?? 'no token'})`)
  return { token_hash: tokenHash }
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

    if (request.action === 'set_active') {
      await refuseAdminTarget(admin, request.staffId)
      await asManager(user, 'set_staff_active', { p_staff: request.staffId, p_active: request.active })
      // A turned-off login can't sign in; the database already blocks its reads and writes.
      const { error } = await admin.auth.admin.updateUserById(request.staffId, { ban_duration: request.active ? 'none' : BAN_FOREVER })
      adminOk(error, 'ban or unban login')
      if (!request.active) await endSessions(admin, request.staffId)
      return reply(200, {})
    }

    // Every other action sets a PIN or clears one for a code that forgot-pin turns into a PIN: without PIN_PEPPER
    // (which forgot-pin needs too) it's refused here, before any change.
    const pepper = readPepper(Deno.env.get('PIN_PEPPER'), 'manage-staff')
    if (!pepper) return reply(500, { error: NOT_FINISHED })

    if (request.action === 'add') return reply(200, await addStaff(user, admin, who.user.id, request.name, request.role, adminKey))

    if (request.action === 'change_pin') {
      if (!who.user.email) throw new Error('change PIN: login has no Auth email')
      return reply(200, await changePin(admin, req, who.user.id, who.user.email, request.oldPin, request.newPin, request.captchaToken, adminKey, pepper))
    }

    if (request.action === 'setup_code') {
      await refuseAdminTarget(admin, request.staffId)
      return reply(200, await setupCode(user, request.staffId, adminKey))
    }
    throw new Error('unknown action')
  } catch (e) {
    if (e instanceof Refused) return reply(400, { error: e.message })
    console.error(`manage-staff ${request.action} failed:`, e instanceof Error ? e.message : 'unknown error')
    return reply(500, { error: NOT_FINISHED })
  }
})
