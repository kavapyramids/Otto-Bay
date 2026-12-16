// manage-staff (Phase 7, task 2): Tracy and RJ add staff, turn logins off or on, reset PINs and make temporary passwords.
// The database checks every rule as the signed-in manager (add_staff, set_staff_active, clear_pin, make_temp_password);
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
// Phase 27 (docs/handoffs/phase-27.md): add takes a work email and makes no code; setup_code is gone (Phase 34 removed
// it from the database too). New actions:
// change_password (their current password, a new one by the password rules), change_pin with { password } (set or
// change a PIN with the password; the admin keeps { oldPin }), clear_pin (Reset PIN: clears the PIN only) and
// make_temp_password (a first-time password for a person, shown once to the manager, never stored or logged here;
// until Phase 34, kind 'reset' was Reset password (now remove_password); 'replace'
// replaces a live temporary one after the Staff page asks). remove_my_pin (Profile): the caller's own PIN, with their
// password. unlock_sign_in (Staff page): the wrong tries on a person's work email and login come off.
// Whose password and which session always come from the caller's own token, never the request, and that session is
// confirmed live in the database first. Passwords, temporary passwords and their secrets are never logged.
// Phase 34 (slice 3): remove_password (Reset password for a person with a work email: their own password goes, their
// sessions end, the PIN stays; public.remove_password as the manager), and the caller's own work email, confirmed by a
// code sent to the new address: email_change_send { newEmail, password, captchaToken } (robot check, live session,
// their current password, public.email_change_request) and email_change_confirm { code } (public.email_change_confirm;
// the old address gets a short notice). Codes and email addresses are never logged.

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'
// The shared CORS (any origin: the caller proves who they are with a bearer token, not cookies) and reply, which tells
// no browser or proxy to keep a copy (a new PIN is in it).
import { clientIp, CORS, envKey, keyedHash, legacyPin, PIN_TAKEN, pinMark, pinPassword, readPepper, reply, TOO_MANY_TRIES, turnstilePassed, UNKNOWN_IP } from '../_shared/guard.ts'
import { serverPasswordProblem } from '../_shared/common-passwords.ts'
import { emailKey, newTempPassword, passwordSecret } from '../_shared/password.ts'
import { CODE_WRONG, emailChangeAddrKey, emailChangeCodeEmail, emailChangeKey, emailTakenEmail, newSignInCode, oldEmailNotice } from '../_shared/codes.ts'
import { emailSetUp, sendEmail } from '../_shared/email.ts'
import { addedNoEmail, addRefusal, freeLogin, passwordReplyWords, readRequest, refusalWords, targetRefusal, TEMP_LIVE_HINT, tokenSessionId, WRONG_OLD_PIN, WRONG_PASSWORD, type Role, type Team, type TempKind } from './logic.ts'

/** Banned for 100 years: as good as forever, and undone with 'none'. */
const BAN_FOREVER = '876000h'
/** Each login's Auth address: a placeholder on the reserved .test domain, so no real email is ever sent (as create-logins.mjs). */
const email = (login: string) => `${login}@groomersbay.test`
/** How many logins to try when the first ones turn out to be taken in Auth. */
const LOGIN_TRIES = 5

const NOT_FINISHED = "Something went wrong and it didn't finish. Try again."

/** Supabase's hook for finishing work after the reply; not there when the code runs outside Supabase. */
declare const EdgeRuntime: { waitUntil(promise: Promise<unknown>): void }

/**
 * A refusal with words for the manager (the database's own message). Sent back as a 400, with canReplace when the
 * person already has a live temporary password the Staff page may offer to replace (review fix A7).
 */
class Refused extends Error {
  constructor(message: string, readonly canReplace = false) {
    super(message)
  }
}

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

/** Runs a database function as the signed-in manager, and gives back what it returns. */
async function asManager(user: SupabaseClient, fn: string, args: Record<string, unknown>): Promise<unknown> {
  const { data, error } = await user.rpc(fn, args)
  if (error) refuseOrFail(fn, error)
  return data
}

/** Fails loudly on an Auth admin error (logged without details that could hold a PIN). */
function adminOk(error: { message: string } | null, what: string): void {
  if (error) throw new Error(`${what}: ${error.message}`)
}

/**
 * Makes the Auth login with no password (Auth stores a random one nobody knows, and no PIN mark), its staff row and its
 * work email, all as the manager. No code: the person is Not set up until someone makes them a temporary password.
 * Replies { added: true }, with a notice if the email was refused after the person was added (taken meanwhile).
 */
async function addStaff(user: SupabaseClient, admin: SupabaseClient, callerId: string, name: string, role: Role, workEmail: string, team: Team | null) {
  const { data: staff, error } = await admin.from('staff').select('id, login, role, active, team')
  adminOk(error, 'read staff')
  const rows = (staff ?? []) as { id: string; login: string; role: string; active: boolean; team: string | null }[]
  // Checked here too (a department manager: a groomer or sales person, own department only), so nobody the database
  // would refuse can even make a passing Auth user. add_staff checks it again; a refusal there deletes the login below.
  const refusal = addRefusal(rows.find((s) => s.id === callerId), role, team)
  if (refusal) throw new Refused(refusal)
  // Someone else's email is refused before anything is made; set_work_email checks it again below.
  const { data: owner, error: ownerError } = await admin.from('staff_emails').select('staff_id').eq('work_email', workEmail).maybeSingle()
  adminOk(ownerError, 'read work emails')
  if (owner) throw new Refused('Someone else already has that email.')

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
      await asManager(user, 'add_staff', { p_id: id, p_login: login, p_name: name, p_role: role, ...(team ? { p_team: team } : {}) })
    } catch (e) {
      // The database said no, so the login it was for goes too.
      const { error: undo } = await admin.auth.admin.deleteUser(id)
      if (undo) console.error('manage-staff: could not remove a refused login', undo.message)
      throw e
    }
    // The person is added now; if their email fails, the reply says so (the Staff page lets a manager add it).
    try {
      await asManager(user, 'set_work_email', { p_staff: id, p_email: workEmail })
    } catch (e) {
      if (e instanceof Refused) return { added: true, notice: addedNoEmail(e.message) }
      console.error('manage-staff: added, but the work email failed:', e instanceof Error ? e.message : 'unknown error')
      return { added: true, notice: addedNoEmail('Something went wrong.') }
    }
    return { added: true }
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
  const address = await robotChecked(req, token, adminKey)
  const { data, error } = await admin.rpc('pin_change_check', {
    p_staff: staffId,
    p_old: await pinPassword(oldPin, pepper),
    p_old_pin: legacyPin(oldPin),
    p_new: await pinPassword(newPin, pepper),
    p_new_pin: legacyPin(newPin),
    ...address,
  })
  // The database's own refusal ("This login is turned off") is safe to show; anything else gets the generic reply.
  if (error) refuseOrFail('pin_change_check', error)
  if (data !== 'ok') throw new Refused(CHANGE_REFUSED[String(data)] ?? CHANGE_REFUSED.wrong)
  return setPinAndRelink(admin, staffId, authEmail, newPin, pepper)
}

/** The robot check (TURNSTILE_SECRET_KEY; without it, refused), then the caller's address as the limits key it. */
async function robotChecked(req: Request, token: string | null, adminKey: string): Promise<{ p_ip_hash: string; p_ip_unknown: boolean }> {
  const secret = Deno.env.get('TURNSTILE_SECRET_KEY')
  if (!secret) throw new Error('robot check: not set up')
  if (!(await turnstilePassed(secret, token, fetch, Deno.env.get('TURNSTILE_HOSTNAMES')))) throw new Refused("The robot check didn't work. Try again.")
  return callerAddress(req, adminKey)
}

/** The caller's address as the limits key it. */
async function callerAddress(req: Request, adminKey: string): Promise<{ p_ip_hash: string; p_ip_unknown: boolean }> {
  const ip = clientIp(req.headers)
  return { p_ip_hash: await keyedHash(`ip:${ip}`, adminKey), p_ip_unknown: ip === UNKNOWN_IP }
}

/** The caller's own token's session must still be live in the database (private.session_live) before any password work. */
async function liveSession(user: SupabaseClient): Promise<void> {
  const { error } = await user.rpc('my_sign_in_ways')
  if (error) refuseOrFail('my_sign_in_ways', error)
}

/**
 * Set or change a PIN with the password (Phase 27): public.password_pin_check checks the limits, the password and
 * that the PIN is nobody else's; then the PIN goes on as in changePin.
 */
async function passwordPin(admin: SupabaseClient, req: Request, staffId: string, authEmail: string, password: string, newPin: string, token: string | null, adminKey: string, pepper: string): Promise<{ token_hash: string }> {
  const address = await robotChecked(req, token, adminKey)
  const secret = await passwordSecret(password, pepper)
  const { data, error } = await admin.rpc('password_pin_check', {
    p_staff: staffId,
    p_secret: secret,
    p_pin_password: await pinPassword(newPin, pepper),
    ...address,
  })
  if (error) refuseOrFail('password_pin_check', error)
  if (data !== 'ok') throw new Refused(passwordReplyWords(String(data)))
  // A Reset password landing since the check would leave this PIN on a login whose password changed: once the PIN is
  // on, public.password_pin_confirm checks the password again and, if it isn't theirs now, drops the PIN.
  return setPinAndRelink(admin, staffId, authEmail, newPin, pepper, async () => {
    const { data: still, error: confirmError } = await admin.rpc('password_pin_confirm', { p_staff: staffId, p_secret: secret })
    if (confirmError) refuseOrFail('password_pin_confirm', confirmError)
    if (still !== true) throw new Refused(WRONG_PASSWORD)
  })
}

/**
 * Change password (Phase 27): the new one is checked against the work email rule here (readRequest did the rest), then
 * public.password_change checks the limits and the current one, stores the new one, and ends their other sessions
 * (this token's session, `session`, stays).
 */
async function changePassword(admin: SupabaseClient, req: Request, staffId: string, session: string | null, oldPassword: string, newPassword: string, token: string | null, adminKey: string, pepper: string): Promise<Record<string, never>> {
  const { data: row, error: emailError } = await admin.from('staff_emails').select('work_email').eq('staff_id', staffId).maybeSingle()
  adminOk(emailError, 'read work email')
  const problem = serverPasswordProblem(newPassword, { email: (row as { work_email: string } | null)?.work_email ?? null })
  if (problem) throw new Refused(problem)
  const address = await robotChecked(req, token, adminKey)
  const { data, error } = await admin.rpc('password_change', {
    p_staff: staffId,
    p_session: session,
    p_old_secret: await passwordSecret(oldPassword, pepper),
    p_new_secret: await passwordSecret(newPassword, pepper),
    ...address,
  })
  if (error) refuseOrFail('password_change', error)
  if (data !== 'ok') throw new Refused(passwordReplyWords(String(data)))
  return {}
}

/**
 * Make temporary password (Phase 27, decision 13): made here, sent to public.make_temp_password as its peppered
 * secret with the keyed hash of the person's work email (its wrong tries are cleared), as the manager, who gets the
 * plain password once in this reply. The database checks every rule and has the words; a person with no work email
 * gets its refusal (the hash of no email is never used). `kind` is which button: 'new' is refused over a live
 * temporary password (with canReplace) and 'replace' replaces it, so a mis-tap changes nothing. (Reset password is
 * remove_password since Phase 34.)
 */
async function makeTempPassword(user: SupabaseClient, admin: SupabaseClient, staffId: string, kind: TempKind, adminKey: string, pepper: string): Promise<{ temporaryPassword: string; expiresAt: string }> {
  const { data: row, error } = await admin.from('staff_emails').select('work_email').eq('staff_id', staffId).maybeSingle()
  adminOk(error, 'read work email')
  const temporaryPassword = newTempPassword()
  const { data: expiresAt, error: makeError } = await user.rpc('make_temp_password', {
    p_staff: staffId,
    p_secret: await passwordSecret(temporaryPassword, pepper),
    p_email_hash: await keyedHash(emailKey((row as { work_email: string } | null)?.work_email ?? ''), adminKey),
    p_kind: kind,
  })
  if (makeError) {
    const words = refusalWords(makeError)
    if (words && makeError.hint === TEMP_LIVE_HINT) throw new Refused(words, true)
    refuseOrFail('make_temp_password', makeError)
  }
  return { temporaryPassword, expiresAt: String(expiresAt) }
}

/** Lets an email go out after the reply (EdgeRuntime.waitUntil), or waits for it outside Supabase. Never throws. */
async function sendLater(to: string, email: { subject: string; text: string; html: string }): Promise<void> {
  const sending = sendEmail(to, email)
  if (typeof EdgeRuntime !== 'undefined') EdgeRuntime.waitUntil(sending)
  else await sending
}

/** Words for email_change_request's refusals. 'taken' is never here: it gets the same reply as 'send'. */
const EMAIL_CHANGE_REFUSED: Record<string, string> = {
  wrong: WRONG_PASSWORD,
  too_many: TOO_MANY_TRIES,
  busy: "You've asked for too many codes. Try again later.",
  capped: "Ottobay can't send any more emails today. Try again tomorrow.",
}

/**
 * Own work email, step 1 (Phase 34): public.email_change_request checks their current password, the limits and the
 * address, and that this token's session (`session`) is still live. A code goes to the new address; if it is someone else's work email, that address is told nothing changed
 * instead, and the caller gets the same reply, so a taken address never shows.
 */
async function emailChangeSend(admin: SupabaseClient, req: Request, staffId: string, session: string | null, newEmail: string, password: string, token: string | null, adminKey: string, pepper: string): Promise<{ message: string }> {
  if (!emailSetUp()) throw new Refused('Emails aren\'t set up yet, so ask Tracy or RJ to change your work email.')
  const address = await robotChecked(req, token, adminKey)
  const code = newSignInCode()
  const { data, error } = await admin.rpc('email_change_request', {
    p_staff: staffId,
    p_session: session,
    p_secret: await passwordSecret(password, pepper),
    p_new_email: newEmail,
    // Its own domain, so asking for a colleague's address never uses up their Forgot PIN and code limits.
    p_email_hash: await keyedHash(emailChangeAddrKey(newEmail), adminKey),
    p_code_hash: await keyedHash(emailChangeKey(staffId, code), adminKey),
    ...address,
  })
  if (error) refuseOrFail('email_change_request', error)
  const row = (data as { outcome: string; email: string | null; alarm: boolean }[] | null)?.[0]
  if (!row) throw new Error('email change (no row)')
  if (row.alarm) console.warn('manage-staff: 50 emails in the last 24 hours; no more go out until that falls')
  if (row.outcome === 'send' && row.email) await sendLater(row.email, emailChangeCodeEmail(code))
  else if (row.outcome === 'taken' && row.email) await sendLater(row.email, emailTakenEmail())
  else throw new Refused(EMAIL_CHANGE_REFUSED[row.outcome] ?? WRONG_PASSWORD)
  return { message: `We sent a code to ${newEmail}.` }
}

/**
 * Own work email, step 2: public.email_change_confirm checks the code and the limits, changes the work email, and ends
 * their other sessions (this token's session, `session`, which must still be live, stays). The old address gets a
 * short notice, which the database counts in the shop's 50 emails a day.
 */
async function emailChangeConfirm(admin: SupabaseClient, req: Request, staffId: string, session: string | null, code: string, adminKey: string): Promise<{ email: string }> {
  const { data, error } = await admin.rpc('email_change_confirm', {
    p_staff: staffId,
    p_session: session,
    p_code_hash: await keyedHash(emailChangeKey(staffId, code), adminKey),
    ...(await callerAddress(req, adminKey)),
  })
  if (error) refuseOrFail('email_change_confirm', error)
  const row = (data as { outcome: string; old_email: string | null; new_email: string | null }[] | null)?.[0]
  if (!row) throw new Error('email confirm (no row)')
  if (row.outcome === 'too_many') throw new Refused(TOO_MANY_TRIES)
  if (row.outcome !== 'ok' || !row.new_email) throw new Refused(CODE_WRONG)
  if (row.old_email) await sendLater(row.old_email, oldEmailNotice())
  return { email: row.new_email }
}

/**
 * Remove my PIN (review fix B3): public.remove_my_pin checks the limits and the password as Change password does, refuses
 * when the PIN is their only way in, clears it and ends their other sessions (this token's session, `session`, stays).
 */
async function removeMyPin(admin: SupabaseClient, req: Request, staffId: string, session: string | null, password: string, token: string | null, adminKey: string, pepper: string): Promise<Record<string, never>> {
  const address = await robotChecked(req, token, adminKey)
  const { data, error } = await admin.rpc('remove_my_pin', { p_staff: staffId, p_session: session, p_secret: await passwordSecret(password, pepper), ...address })
  if (error) refuseOrFail('remove_my_pin', error)
  if (data !== 'ok') throw new Refused(passwordReplyWords(String(data)))
  return {}
}

/**
 * The new PIN on the Auth login, every session ended (Auth ends them anyway when the admin API sets a password), and a
 * fresh one-time sign-in token hash for this device.
 */
async function setPinAndRelink(admin: SupabaseClient, staffId: string, authEmail: string, newPin: string, pepper: string, confirm?: () => Promise<void>): Promise<{ token_hash: string }> {
  const { error: setError } = await admin.auth.admin.updateUserById(staffId, await authPin(newPin, pepper))
  adminOk(setError, 'set PIN')
  if (confirm) await confirm()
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

    // Reset PIN only clears the PIN (the database refuses if they have no password of their own).
    if (request.action === 'clear_pin') {
      await refuseAdminTarget(admin, request.staffId)
      await asManager(user, 'clear_pin', { p_staff: request.staffId })
      return reply(200, {})
    }

    // Unlock sign-in (Phase 27 fix): the wrong tries on their work email and login come off; nothing else changes.
    if (request.action === 'unlock_sign_in') {
      await refuseAdminTarget(admin, request.staffId)
      const { data: row, error } = await admin.from('staff_emails').select('work_email').eq('staff_id', request.staffId).maybeSingle()
      adminOk(error, 'read work email')
      const emailHash = await keyedHash(emailKey((row as { work_email: string | null } | null)?.work_email ?? ''), adminKey)
      await asManager(user, 'unlock_sign_in', { p_staff: request.staffId, p_email_hash: emailHash })
      return reply(200, {})
    }

    // Reset password (Phase 34): their own password goes and their sessions end (in the database); the PIN stays.
    if (request.action === 'remove_password') {
      await refuseAdminTarget(admin, request.staffId)
      const { data: row, error } = await admin.from('staff_emails').select('work_email').eq('staff_id', request.staffId).maybeSingle()
      adminOk(error, 'read work email')
      const emailHash = await keyedHash(emailKey((row as { work_email: string | null } | null)?.work_email ?? ''), adminKey)
      await asManager(user, 'remove_password', { p_staff: request.staffId, p_email_hash: emailHash })
      return reply(200, {})
    }

    if (request.action === 'email_change_confirm') {
      await liveSession(user)
      const sessionId = tokenSessionId(authorization.slice('Bearer '.length))
      return reply(200, await emailChangeConfirm(admin, req, who.user.id, sessionId, request.code, adminKey))
    }

    // Add person makes no PIN or password (Phase 27).
    if (request.action === 'add') return reply(200, await addStaff(user, admin, who.user.id, request.name, request.role, request.email, request.team))

    // Every other action sets a PIN or a password: without PIN_PEPPER it's refused here, before any change.
    const pepper = readPepper(Deno.env.get('PIN_PEPPER'), 'manage-staff')
    if (!pepper) return reply(500, { error: NOT_FINISHED })

    if (request.action === 'make_temp_password') {
      await refuseAdminTarget(admin, request.staffId)
      return reply(200, await makeTempPassword(user, admin, request.staffId, request.kind, adminKey, pepper))
    }

    if (request.action === 'remove_my_pin') {
      await liveSession(user)
      const sessionId = tokenSessionId(authorization.slice('Bearer '.length))
      return reply(200, await removeMyPin(admin, req, who.user.id, sessionId, request.password, request.captchaToken, adminKey, pepper))
    }

    if (request.action === 'email_change_send') {
      await liveSession(user)
      const sessionId = tokenSessionId(authorization.slice('Bearer '.length))
      return reply(200, await emailChangeSend(admin, req, who.user.id, sessionId, request.newEmail, request.password, request.captchaToken, adminKey, pepper))
    }

    if (request.action === 'change_password') {
      await liveSession(user)
      const sessionId = tokenSessionId(authorization.slice('Bearer '.length))
      return reply(200, await changePassword(admin, req, who.user.id, sessionId, request.oldPassword, request.newPassword, request.captchaToken, adminKey, pepper))
    }

    if (!who.user.email) throw new Error('change PIN: login has no Auth email')
    if ('password' in request) {
      await liveSession(user)
      return reply(200, await passwordPin(admin, req, who.user.id, who.user.email, request.password, request.newPin, request.captchaToken, adminKey, pepper))
    }
    return reply(200, await changePin(admin, req, who.user.id, who.user.email, request.oldPin, request.newPin, request.captchaToken, adminKey, pepper))
  } catch (e) {
    if (e instanceof Refused) return reply(400, e.canReplace ? { error: e.message, canReplace: true } : { error: e.message })
    console.error(`manage-staff ${request.action} failed:`, e instanceof Error ? e.message : 'unknown error')
    return reply(500, { error: NOT_FINISHED })
  }
})
