// forgot-pin: before sign-in, by work email, a one-time sign-in code (Phase 27) or a Forgot password reset code (Phase
// 34). The old Forgot PIN links and setup codes are gone (Phase 34, migration 20261221000300_remove_reset_links.sql).
// Four actions:
// - send_code { email, captchaToken }: the robot check (never skipped), then, if the email secrets are set,
//   public.sign_in_code_request stores a fresh 8-number code (only its keyed hash) for a known, active work email and
//   the code is emailed. The reply is always { status: 'sent' } once email is set up, whether or not the email is known
//   or a limit (or the shop's 50 emails a day) was hit. The one other reply, { status: 'not_set_up' }, says only that
//   email isn't set up yet (RESEND_API_KEY or EMAIL_FROM missing).
// - code_sign_in { email, code, captchaToken }: the robot check (not gated on email being set up, so a code already sent
//   still works), then public.sign_in_code_use checks the limits and uses up the code, and for a match an admin-made
//   one-time sign-in link's token hash goes back, as pin-sign-in does. Other sessions are left alone. Every refusal but
//   too many tries is the one CODE_WRONG reply.
// - send_reset_code { email, captchaToken }: send_code with a reset code (public.password_reset_request): the same
//   limits, the same shop cap and the same one live code a person, so a reset code replaces a sign-in code and back.
// - reset_password { email, code, newPassword, captchaToken }: the robot check, the password rules
//   (serverPasswordProblem, with the email), then public.password_reset_use checks the limits and the code, stores the
//   new password (passwordSecret with PIN_PEPPER), removes any temporary one, keeps the PIN and ends every session;
//   for a match this device is signed in as code_sign_in does. Every refusal but too many tries is CODE_WRONG.
// The code hash has its own prefix for each use (codeKey in _shared/codes.ts), and the database also checks the
// purpose, so a reset code never signs in and a sign-in code never resets. Without PIN_PEPPER every action is refused.
// KP's admin login never gets a code or a reset here (it has no work email anyway).
// Never logged: the code or its hash, the password, the email address, the robot-check token, the request body or the
// IP.

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { codeKey, newSignInCode, resetCodeEmail, signInCodeEmail } from '../_shared/codes.ts'
import { serverPasswordProblem } from '../_shared/common-passwords.ts'
import { emailSetUp, sendEmail } from '../_shared/email.ts'
import { passwordSecret } from '../_shared/password.ts'
import { clientIp, CORS, envKey, keyedHash, readPepper, reply, TOO_MANY_TRIES, turnstilePassed, UNKNOWN_IP } from '../_shared/guard.ts'
import { CODE_WRONG, readForgot } from './logic.ts'

/** Supabase's hook for finishing work after the reply; not there when the code runs outside Supabase (tests, local checks). */
declare const EdgeRuntime: { waitUntil(promise: Promise<unknown>): void }

const NOT_WORKING = { error: "Something went wrong and it didn't finish. Try again." }
/** An alarm for Karlos, in the function's logs: no email, no address. Every kind of code shares the cap. */
const SHOP_CAP = 'forgot-pin: 50 emails (codes) in the last 24 hours; no more go out until that falls'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return reply(405, { error: 'Use POST.' })

  const url = Deno.env.get('SUPABASE_URL')
  const adminKey = envKey((n) => Deno.env.get(n), 'SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_SECRET_KEYS')
  const turnstileSecret = Deno.env.get('TURNSTILE_SECRET_KEY')
  // No secret, no code: the robot check is never skipped.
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
    // Every action gets the robot check: a code sign-in or a reset tries a code.
    if (!(await turnstilePassed(turnstileSecret, request.captchaToken, fetch, Deno.env.get('TURNSTILE_HOSTNAMES')))) return reply(400, { error: "The robot check didn't work. Try again." })
    if (request.action === 'send_code' || request.action === 'send_reset_code') {
      if (!emailSetUp()) return reply(200, { status: 'not_set_up' })
      // An email that can't be anyone's gets the same reply as an unknown one, and isn't counted (it tests nobody).
      // Every outcome (send, none, capped, too_many) gets this same reply.
      if (request.email) {
        await requestCode(admin, request.action === 'send_code' ? 'sign_in' : 'reset', request.email, ipHash, ip === UNKNOWN_IP, adminKey)
      }
      return reply(200, { status: 'sent' })
    }
    if (request.action === 'code_sign_in') return await codeSignIn(admin, request.email, request.code, ipHash, ip === UNKNOWN_IP, adminKey)
    const problem = serverPasswordProblem(request.newPassword, { email: request.email })
    if (problem) return reply(400, { error: problem })
    return await codeSignIn(admin, request.email, request.code, ipHash, ip === UNKNOWN_IP, adminKey, await passwordSecret(request.newPassword, pepper))
  } catch (e) {
    // Only which step failed and its error code: never the email, code, password or a message that might hold them.
    console.error(`forgot-pin ${request.action} failed:`, e instanceof Error ? e.message : 'unknown error')
    return reply(500, NOT_WORKING)
  }
})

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
