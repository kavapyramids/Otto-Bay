// pin-sign-in (Phase 10, task 7): sign in with a staff PIN alone, or with a work email and PIN. No names before sign-in.
// 1. Cloudflare checks the robot-check token (TURNSTILE_SECRET_KEY; without it, every sign-in is refused).
// 2. public.pin_sign_in checks the rate limits, then compares the login password made from the PIN (pinPassword:
//    an HMAC with the PIN_PEPPER secret; without it, every sign-in is refused) with the Supabase Auth hash of every
//    active login (PIN only) or of the one login with that work email, and names a login only when exactly one matches.
//    Auth keeps only its bcrypt hash of that password; nothing stores a PIN. Since Phase 24 only 8-number PINs are
//    checked, and never in the raw form (LEGACY_RAW_PINS is off; the raw-PIN upgrade is gone).
// 3. For that login, an admin-made one-time sign-in link; only its token hash goes back, to this caller, over HTTPS.
//    The browser swaps it for a normal session with verifyOtp.
// Phase 27: work email and password ({ email, password }) first. public.password_sign_in checks the same limits as
// work email and PIN, then the bcrypt hash of passwordSecret(password) (_shared/password.ts). Their own password gets
// the same one-time link; the right first-time password gets { first_time: true } and never a session. The first-time
// step ({ email, password, newPassword, newPin? }) goes to public.password_first_use, then this sets the chosen PIN on
// the Auth login (as Change PIN does) and signs them in. The PIN shapes are unchanged. A wrong password try that closes
// a work email's budget for its group of addresses comes back with alarm, and is logged (without the email).
// Never logged: the PIN, the password, any derived secret, the email, the robot-check token, the token hash, the
// request body or the caller's IP.

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { clientIp, CORS, envKey, keyedHash, legacyPin, pinMark, pinPassword, readPepper, readToken, reply, turnstilePassed, UNKNOWN_IP } from '../_shared/guard.ts'
import { emailKey, passwordSecret } from '../_shared/password.ts'
import { CAPTCHA_FAILED, passwordRefusal, PIN_NOT_SAVED, readPasswordRequest, readSignIn, refusalFor, WRONG, type Outcome, type PasswordOutcome, type PasswordRequest } from './logic.ts'

const NOT_WORKING = { code: 'unexpected_failure' }

/** The caller's address and email as the database's limits key them (keyed hashes, never the values). */
interface Keys {
  ipHash: string
  ipUnknown: boolean
  emailHash: string
}

/** A one-time sign-in link's token hash for the login's Auth email (the browser swaps it for a session). */
async function signInLink(admin: SupabaseClient, authEmail: string): Promise<Response> {
  const link = await admin.auth.admin.generateLink({ type: 'magiclink', email: authEmail })
  const tokenHash = link.data?.properties?.hashed_token
  if (link.error || !tokenHash) throw new Error(`sign-in link (${link.error?.code ?? 'no token'})`)
  return reply(200, { token_hash: tokenHash })
}

type Row = { outcome: 'ok' | 'first_time' | PasswordOutcome; email: string | null; staff_id: string | null; alarm: boolean }

/** Work email and password, or the first-time step. Throws on anything unexpected (logged by step and code only). */
async function passwordPath(admin: SupabaseClient, request: PasswordRequest, keys: Keys, pepper: string): Promise<Response> {
  const common = { p_email: request.email, p_email_hash: keys.emailHash, p_secret: await passwordSecret(request.password, pepper), p_ip_hash: keys.ipHash, p_ip_unknown: keys.ipUnknown }
  const { data, error } =
    request.kind === 'password'
      ? await admin.rpc('password_sign_in', common)
      : await admin.rpc('password_first_use', {
          ...common,
          p_new_secret: await passwordSecret(request.newPassword, pepper),
          p_pin_password: request.newPin ? await pinPassword(request.newPin, pepper) : null,
        })
  // The one refusal password_first_use raises (P0001) is a new password equal to the first-time one. The words were
  // checked here first, so this is only the backstop, and only someone who typed the right first-time one sees it.
  if (error?.code === 'P0001') return reply(400, { code: 'weak_password', message: error.message })
  if (error) throw new Error(`${request.kind} (${error.code ?? 'no code'})`)
  const row = (data as Row[] | null)?.[0]
  if (!row) throw new Error(`${request.kind} (no row)`)
  // An alarm for Karlos, in the function's logs (review fix B2): no email, password or address.
  if (row.alarm) console.warn('pin-sign-in: one work email reached its limit of wrong password tries (30 in an hour or 100 in a day) from one group of addresses (trusted: signed someone in within 30 days; or all others); sign-in with that email is closed for that group until that falls')
  if (row.outcome === 'first_time') return reply(200, { first_time: true })
  if (row.outcome !== 'ok') {
    const refusal = passwordRefusal(row.outcome)
    return reply(refusal.status, { ...refusal })
  }
  if (!row.email || !row.staff_id) throw new Error(`${request.kind} (no login)`)
  if (request.kind === 'first_time' && request.newPin) {
    // The password is saved already: if the PIN can't go on, say so, and they sign in with the password.
    const { error: pinError } = await admin.auth.admin.updateUserById(row.staff_id, { password: await pinPassword(request.newPin, pepper), app_metadata: pinMark(request.newPin) })
    if (pinError) {
      console.error('pin-sign-in: the first-time step saved the password, but not the PIN:', pinError.code ?? 'no code')
      return reply(PIN_NOT_SAVED.status, { ...PIN_NOT_SAVED })
    }
  }
  return signInLink(admin, row.email)
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return reply(405, { code: 'method_not_allowed' })

  const url = Deno.env.get('SUPABASE_URL')
  const adminKey = envKey((n) => Deno.env.get(n), 'SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_SECRET_KEYS')
  const turnstileSecret = Deno.env.get('TURNSTILE_SECRET_KEY')
  // No secret, no sign-in: the robot check is never skipped, and a PIN is never checked in the raw form alone.
  if (!url || !adminKey || !turnstileSecret) {
    console.error('pin-sign-in: not set up (a secret is missing)')
    return reply(500, NOT_WORKING)
  }
  const pepper = readPepper(Deno.env.get('PIN_PEPPER'), 'pin-sign-in')
  if (!pepper) return reply(500, NOT_WORKING)

  let body: Record<string, unknown> | null = null
  try {
    body = await req.json()
  } catch {
    // Unreadable: no token, so the robot check below refuses it.
  }

  const ip = clientIp(req.headers)
  if (!(await turnstilePassed(turnstileSecret, readToken(body?.captchaToken), fetch, Deno.env.get('TURNSTILE_HOSTNAMES')))) return reply(CAPTCHA_FAILED.status, CAPTCHA_FAILED)

  const admin = createClient(url, adminKey, { auth: { persistSession: false, autoRefreshToken: false } })
  const passwordRequest = readPasswordRequest(body)
  if (passwordRequest !== null) {
    if ('status' in passwordRequest) return reply(passwordRequest.status, { ...passwordRequest })
    try {
      const keys = { ipHash: await keyedHash(`ip:${ip}`, adminKey), ipUnknown: ip === UNKNOWN_IP, emailHash: await keyedHash(emailKey(passwordRequest.email), adminKey) }
      return await passwordPath(admin, passwordRequest, keys, pepper)
    } catch (e) {
      // Only which step failed and its error code: never the password, the email, the link or a message that might hold them.
      console.error('pin-sign-in failed:', e instanceof Error ? e.message : 'unknown error')
      return reply(500, NOT_WORKING)
    }
  }

  const request = readSignIn(body)
  if (request === 'wrong') return reply(WRONG.status, WRONG)

  try {
    const { data, error } = await admin.rpc('pin_sign_in', {
      p_password: await pinPassword(request.pin, pepper),
      p_legacy_pin: legacyPin(request.pin),
      p_ip_hash: await keyedHash(`ip:${ip}`, adminKey),
      p_ip_unknown: ip === UNKNOWN_IP,
      p_email: request.email,
      p_email_hash: request.email ? await keyedHash(`email:${request.email}`, adminKey) : null,
    })
    if (error) throw new Error(`check PIN (${error.code ?? 'no code'})`)
    const row = (data as { outcome: Outcome; email: string | null; alarm: boolean; staff_id: string | null }[] | null)?.[0]
    if (!row) throw new Error('check PIN (no row)')
    // Alarms for Karlos, in the function's logs: no PIN, no IP and no login names.
    if (row.alarm) console.warn('pin-sign-in: 30 failed PIN-only tries in the last hour (or 150 in a day) from one group of addresses (trusted: signed someone in within 30 days; or all others); PIN-only sign-in is closed for that group until that falls (work email and PIN still works)')
    if (row.outcome === 'shared') console.warn('pin-sign-in: two logins share one PIN; find them with the read-only query in CLAUDE.md, then use Reset PIN on the Staff page for each')
    if (row.outcome !== 'ok') return reply(refusalFor(row.outcome).status, refusalFor(row.outcome))
    if (!row.email || !row.staff_id) throw new Error('check PIN (no login)')
    return await signInLink(admin, row.email)
  } catch (e) {
    // Only which step failed and its error code: never the PIN, the login, the link or a message that might hold them.
    console.error('pin-sign-in failed:', e instanceof Error ? e.message : 'unknown error')
    return reply(500, NOT_WORKING)
  }
})
