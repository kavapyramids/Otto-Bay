// forgot-pin (Phase 10, task 3): a PIN reset link, or a one-time sign-in code, by work email, before sign-in; and since
// Phase 24 a first (or new) PIN with a setup code from a manager. Five actions:
// - request { email, captchaToken }: the robot check (never skipped), then, if the email secrets are set, the limits and
//   (for a known, active work email) a fresh link token in public.pin_reset_request. Only its SHA-256 is stored; the
//   token itself goes in the email, in the link's fragment (#), which never reaches a server log or a Referer.
//   The reply is the same whether or not the email is known or the limits (or the shop's 50 emails a day) were hit. The one other reply,
//   { status: 'not_set_up' }, says only that email isn't set up yet (RESEND_API_KEY or EMAIL_FROM missing).
// - reset { token, newPin, captchaToken }: the robot check, then public.pin_reset_use checks the limits (per address,
//   and 3 taken PINs a link), uses up the link and logs the reset, all at once; then the PIN is set with the admin API
//   and every session the person had is ended. It does not sign them in. The PIN is set and checked only as
//   pinPassword(PIN, PIN_PEPPER) (see _shared/guard.ts; the raw PIN too during the changeover), so without PIN_PEPPER
//   both actions are refused, like without the robot-check secret. The new PIN is 8 numbers and not weak (isWeakPin).
// - setup { code, newPin, captchaToken } (Phase 24): exactly reset, with the setup code's keyed hash (setupCodeHash,
//   keyed with the service-role key) as the token hash; manage-staff's setup_code stored it. Not gated on email being
//   set up. Every refusal but a taken PIN and too many tries is the one SETUP_WRONG reply, which never says whether a
//   login exists or is set up; every wrong code counts as a try for the caller's address.
// - send_code { email, captchaToken }: like request, but public.sign_in_code_request stores a fresh 8-number code (only
//   its keyed hash) and the code is emailed. Same reply rules as request: always { status: 'sent' } once email is set up.
//   The two share their limits and the shop's 50 emails a day (the same email and IP hashes).
// - code_sign_in { email, code, captchaToken }: the robot check (not gated on email being set up, so a code already sent
//   still works), then public.sign_in_code_use checks the limits and uses up the code, and for a match an admin-made
//   one-time sign-in link's token hash goes back, as pin-sign-in does. Other sessions are left alone. Every refusal but
//   too many tries is the one CODE_WRONG reply.
// Phase 34: Forgot password, by an emailed code (docs/handoffs/phase-34.md, slice 3). Two more actions:
// - send_reset_code { email, captchaToken }: send_code with a reset code (public.password_reset_request): the same
//   limits, the same shop cap and the same one live code a person, so a reset code replaces a sign-in code and back.
// - reset_password { email, code, newPassword, captchaToken }: the robot check, the password rules
//   (serverPasswordProblem, with the email), then public.password_reset_use checks the limits and the code, stores the
//   new password (passwordSecret with PIN_PEPPER), removes any temporary one, keeps the PIN and ends every session;
//   for a match this device is signed in as code_sign_in does. Every refusal but too many tries is CODE_WRONG.
// The code hash has its own prefix for each use (codeKey in _shared/codes.ts), and the database also checks the
// purpose, so a reset code never signs in and a sign-in code never resets.
// Phase 13: KP's admin login never gets a link, a code or a reset here (it has no work email anyway).
// Never logged: the token, the code or their hashes, the PIN, the password, the email address, the robot-check token, the request
// body or the IP.

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { resetPinEmail } from '../_shared/alertRules.ts'
import { codeKey, newSignInCode, resetCodeEmail, signInCodeEmail } from '../_shared/codes.ts'
import { serverPasswordProblem } from '../_shared/common-passwords.ts'
import { emailSetUp, sendEmail } from '../_shared/email.ts'
import { passwordSecret } from '../_shared/password.ts'
import { clientIp, CORS, envKey, keyedHash, legacyPin, pinMark, pinPassword, readPepper, reply, setupCodeHash, TOO_MANY_TRIES, turnstilePassed, UNKNOWN_IP } from '../_shared/guard.ts'
import { CODE_WRONG, newResetToken, readForgot, resetRefusal, setupRefusal, tokenHash } from './logic.ts'

/** Supabase's hook for finishing work after the reply; not there when the code runs outside Supabase (tests, local checks). */
declare const EdgeRuntime: { waitUntil(promise: Promise<unknown>): void }

/** Same as send-alerts: the production address when APP_URL isn't set. */
const PRODUCTION = 'https://ottobay.vercel.app'
const NOT_WORKING = { error: "Something went wrong and it didn't finish. Try again." }
/** An alarm for Karlos, in the function's logs: no email, no address. Reset links and codes share the cap. */
const SHOP_CAP = 'forgot-pin: 50 emails (reset links and sign-in codes) in the last 24 hours; no more go out until that falls'
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return reply(405, { error: 'Use POST.' })

  const url = Deno.env.get('SUPABASE_URL')
  const adminKey = envKey((n) => Deno.env.get(n), 'SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_SECRET_KEYS')
  const turnstileSecret = Deno.env.get('TURNSTILE_SECRET_KEY')
  // No secret, no reset: the robot check is never skipped.
  if (!url || !adminKey || !turnstileSecret) {
    console.error('forgot-pin: not set up (a secret is missing)')
    return reply(500, NOT_WORKING)
  }
  const pepper = readPepper(Deno.env.get('PIN_PEPPER'), 'forgot-pin')
  if (!pepper) return reply(500, NOT_WORKING)

  let body: unknown = null
  try {
    body = await req.json()
  } catch {
    // Unreadable: readForgot says it made no sense.
  }
  const request = readForgot(body)
  if (typeof request === 'string') return reply(400, { error: request })

  const ip = clientIp(req.headers)
  const ipHash = await keyedHash(`ip:${ip}`, adminKey)
  const admin = createClient(url, adminKey, { auth: { persistSession: false, autoRefreshToken: false } })
  try {
    // Every action: a reset tries a new PIN against everyone's and a code sign-in tries a code, so all get the robot check.
    if (!(await turnstilePassed(turnstileSecret, request.captchaToken, fetch, Deno.env.get('TURNSTILE_HOSTNAMES')))) return reply(400, { error: "The robot check didn't work. Try again." })
    if (request.action === 'request' || request.action === 'send_code' || request.action === 'send_reset_code') {
      if (!emailSetUp()) return reply(200, { status: 'not_set_up' })
      // An email that can't be anyone's gets the same reply as an unknown one, and isn't counted (it tests nobody).
      // Every outcome (send, none, capped, too_many) gets this same reply.
      if (request.email) {
        if (request.action === 'request') await requestLink(admin, request.email, ipHash, ip === UNKNOWN_IP, adminKey)
        else await requestCode(admin, request.action === 'send_code' ? 'sign_in' : 'reset', request.email, ipHash, ip === UNKNOWN_IP, adminKey)
      }
      return reply(200, { status: 'sent' })
    }
    if (request.action === 'code_sign_in') return await codeSignIn(admin, request.email, request.code, ipHash, ip === UNKNOWN_IP, adminKey)
    if (request.action === 'reset_password') {
      const problem = serverPasswordProblem(request.newPassword, { email: request.email })
      if (problem) return reply(400, { error: problem })
      return await codeSignIn(admin, request.email, request.code, ipHash, ip === UNKNOWN_IP, adminKey, await passwordSecret(request.newPassword, pepper))
    }
    if (request.action === 'setup') return await resetPin(admin, await setupCodeHash(request.code, adminKey), request.newPin, ipHash, ip === UNKNOWN_IP, pepper, setupRefusal)
    return await resetPin(admin, await tokenHash(request.token), request.newPin, ipHash, ip === UNKNOWN_IP, pepper, resetRefusal)
  } catch (e) {
    // Only which step failed and its error code: never the email, token, PIN or a message that might hold them.
    console.error(`forgot-pin ${request.action} failed:`, e instanceof Error ? e.message : 'unknown error')
    return reply(500, NOT_WORKING)
  }
})

/**
 * Stores a fresh link for a known, active work email and sends it to the work email as the database stores it (never
 * the address as typed). The caller's reply doesn't depend on any of it.
 */
async function requestLink(admin: SupabaseClient, email: string, ipHash: string, ipUnknown: boolean, adminKey: string): Promise<void> {
  // An admin login gets no link: pin_reset_request answers 'none' for it and counts it like an unknown email.
  const token = newResetToken()
  const { data, error } = await admin.rpc('pin_reset_request', {
    p_email: email,
    p_email_hash: await keyedHash(`email:${email}`, adminKey),
    p_ip_hash: ipHash,
    p_ip_unknown: ipUnknown,
    p_token_hash: await tokenHash(token),
  })
  if (error) throw new Error(`request link (${error.code ?? 'no code'})`)
  const row = (data as { outcome: string; email: string | null; alarm: boolean }[] | null)?.[0]
  if (!row) throw new Error('request link (no row)')
  if (row.alarm) console.warn(SHOP_CAP)
  if (row.outcome !== 'send' || !row.email) return
  await sendLater(sendEmail(row.email, resetPinEmail(token, Deno.env.get('APP_URL') || PRODUCTION)))
}

/** Lets an email go out after the reply, so a known email takes no longer to answer than an unknown one. */
async function sendLater(sending: Promise<boolean>): Promise<void> {
  if (typeof EdgeRuntime !== 'undefined') EdgeRuntime.waitUntil(sending)
  else await sending
}

type CodeUse = 'sign_in' | 'reset'

/** The code's keyed hash: tied to the work email and its use, so a code only ever matches what it was sent for. */
const codeHash = (use: CodeUse, email: string, code: string, adminKey: string) => keyedHash(codeKey(use, email, code), adminKey)

/**
 * Stores a fresh sign-in or reset code for a known, active work email (voiding any open one) and sends it to the work
 * email as the database stores it. The caller's reply doesn't depend on any of it.
 */
async function requestCode(admin: SupabaseClient, use: CodeUse, email: string, ipHash: string, ipUnknown: boolean, adminKey: string): Promise<void> {
  const code = newSignInCode()
  const { data, error } = await admin.rpc(use === 'sign_in' ? 'sign_in_code_request' : 'password_reset_request', {
    p_email: email,
    p_email_hash: await keyedHash(`email:${email}`, adminKey),
    p_ip_hash: ipHash,
    p_ip_unknown: ipUnknown,
    p_code_hash: await codeHash(use, email, code, adminKey),
  })
  if (error) throw new Error(`request code (${error.code ?? 'no code'})`)
  const row = (data as { outcome: string; email: string | null; alarm: boolean }[] | null)?.[0]
  if (!row) throw new Error('request code (no row)')
  if (row.alarm) console.warn(SHOP_CAP)
  if (row.outcome !== 'send' || !row.email) return
  await sendLater(sendEmail(row.email, use === 'sign_in' ? signInCodeEmail(code) : resetCodeEmail(code)))
}

/**
 * Checks a code; for a match, the token hash of a one-time sign-in link (as pin-sign-in). With newSecret it is a reset
 * code: the new password is stored and every session ended first (public.password_reset_use); without, a sign-in code,
 * and other sessions stay.
 */
async function codeSignIn(admin: SupabaseClient, email: string, code: string, ipHash: string, ipUnknown: boolean, adminKey: string, newSecret?: string): Promise<Response> {
  const shared = { p_email: email, p_email_hash: await keyedHash(`email:${email}`, adminKey), p_ip_hash: ipHash, p_ip_unknown: ipUnknown }
  const { data, error } = newSecret
    ? await admin.rpc('password_reset_use', { ...shared, p_code_hash: await codeHash('reset', email, code, adminKey), p_new_secret: newSecret })
    : await admin.rpc('sign_in_code_use', { ...shared, p_code_hash: await codeHash('sign_in', email, code, adminKey) })
  if (error) throw new Error(`use code (${error.code ?? 'no code'})`)
  const row = (data as { outcome: string; email: string | null; staff_id: string | null }[] | null)?.[0]
  if (!row) throw new Error('use code (no row)')
  if (row.outcome === 'too_many') return reply(429, { error: TOO_MANY_TRIES })
  if (row.outcome !== 'ok') return reply(400, { error: CODE_WRONG })
  if (!row.email) throw new Error('use code (no login)')
  const link = await admin.auth.admin.generateLink({ type: 'magiclink', email: row.email })
  const tokenHash = link.data?.properties?.hashed_token
  if (link.error || !tokenHash) throw new Error(`sign-in link (${link.error?.code ?? 'no token'})`)
  return reply(200, { token_hash: tokenHash })
}

/**
 * Uses a reset link or a setup code (both rows in private.pin_reset_tokens, found by their hash) and sets the new PIN.
 * refusal: the words for each refused outcome (a link's or a setup code's).
 */
async function resetPin(admin: SupabaseClient, hash: string, newPin: string, ipHash: string, ipUnknown: boolean, pepper: string, refusal: (outcome: string) => string): Promise<Response> {
  const password = await pinPassword(newPin, pepper)
  const { data, error } = await admin.rpc('pin_reset_use', {
    p_token_hash: hash,
    p_new_password: password,
    p_new_pin: legacyPin(newPin),
    p_ip_hash: ipHash,
    p_ip_unknown: ipUnknown,
  })
  if (error) throw new Error(`use link (${error.code ?? 'no code'})`)
  const row = (data as { outcome: string; staff_id: string | null }[] | null)?.[0]
  if (!row) throw new Error('use link (no row)')
  if (row.outcome !== 'ok' || !row.staff_id) return reply(row.outcome === 'too_many' ? 429 : 400, { error: refusal(row.outcome) })

  // Belt and braces (Phase 13): a link is never redeemed for an admin login. Its PIN stays as it was; the reply is the
  // one for a used link. (The link is already used up by pin_reset_use.)
  const { data: target, error: targetError } = await admin.from('staff').select('role').eq('id', row.staff_id).maybeSingle()
  if (targetError) throw new Error(`read target (${targetError.code ?? 'no code'})`)
  if ((target as { role: string } | null)?.role === 'admin') {
    console.error('forgot-pin: refused a reset link for an admin login')
    return reply(400, { error: refusal('expired') })
  }

  const { error: setError } = await admin.auth.admin.updateUserById(row.staff_id, { password, app_metadata: pinMark(newPin) })
  if (setError) throw new Error(`set PIN (${setError.code ?? 'no code'})`)
  // Signed out everywhere, as after a manager's reset (manage-staff). Best effort: the PIN is already changed.
  const { error: endError } = await admin.rpc('end_sessions', { p_user: row.staff_id })
  if (endError) console.error('forgot-pin: could not end sessions:', endError.code ?? 'no code')
  return reply(200, {})
}
