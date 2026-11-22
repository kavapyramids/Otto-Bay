// pin-sign-in (Phase 10, task 7): sign in with a staff PIN alone, or with a work email and PIN. No names before sign-in.
// 1. Cloudflare checks the robot-check token (TURNSTILE_SECRET_KEY; without it, every sign-in is refused).
// 2. public.pin_sign_in checks the rate limits, then compares the login password made from the PIN (pinPassword:
//    an HMAC with the PIN_PEPPER secret; without it, every sign-in is refused) with the Supabase Auth hash of every
//    active login (PIN only) or of the one login with that work email, and names a login only when exactly one matches.
//    Auth keeps only its bcrypt hash of that password; nothing stores a PIN. Changeover (LEGACY_RAW_PINS): the raw PIN
//    is checked too, and a login that matched on it is set to the derived password before it is signed in.
// 3. For that login, an admin-made one-time sign-in link; only its token hash goes back, to this caller, over HTTPS.
//    The browser swaps it for a normal session with verifyOtp.
// Never logged: the PIN, the derived password, the email, the robot-check token, the token hash, the request body or
// the caller's IP.

import { createClient } from 'npm:@supabase/supabase-js@2'
import { clientIp, CORS, envKey, keyedHash, legacyPin, pinMark, pinPassword, readPepper, readToken, reply, turnstilePassed, UNKNOWN_IP } from '../_shared/guard.ts'
import { CAPTCHA_FAILED, readSignIn, refusalFor, WRONG, type Outcome } from './logic.ts'

const NOT_WORKING = { code: 'unexpected_failure' }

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
  const request = readSignIn(body)
  if (request === 'wrong') return reply(WRONG.status, WRONG)

  const admin = createClient(url, adminKey, { auth: { persistSession: false, autoRefreshToken: false } })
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
    const row = (data as { outcome: Outcome; email: string | null; alarm: boolean; legacy: boolean; staff_id: string | null }[] | null)?.[0]
    if (!row) throw new Error('check PIN (no row)')
    // Alarms for Karlos, in the function's logs: no PIN, no IP, and for a shared PIN only the logins to reset.
    if (row.alarm) console.warn('pin-sign-in: 30 failed PIN-only tries in the last hour (or 150 in a day) from one group of addresses (trusted: signed someone in within 30 days; or all others); PIN-only sign-in is closed for that group until that falls (work email and PIN still works)')
    if (row.outcome === 'shared') console.warn(`pin-sign-in: these logins share one PIN; reset them on the Staff page: ${row.email}`)
    if (row.outcome !== 'ok') return reply(refusalFor(row.outcome).status, refusalFor(row.outcome))
    if (!row.email || !row.staff_id) throw new Error('check PIN (no login)')

    // Changeover: the login matched on its raw PIN, so its Auth password becomes the derived one now, before the link
    // (setting a password ends that person's other sessions; a later link is unaffected). The login name only, no PIN.
    // pinMark also records a PIN shorter than 8 numbers, for check-live.mjs's count before SIGN_IN_PIN_MIN goes up.
    // Best effort: the PIN is proved, so a failure is logged and the login is upgraded at its next sign-in instead.
    if (row.legacy) {
      const { error: upgradeError } = await admin.auth.admin.updateUserById(row.staff_id, { password: await pinPassword(request.pin, pepper), app_metadata: pinMark(request.pin) })
      if (upgradeError) console.error(`pin-sign-in: could not upgrade a raw-PIN login (${upgradeError.code ?? 'no code'}): ${row.email.split('@')[0]}`)
      else console.warn(`pin-sign-in: upgraded a raw-PIN login to the derived password: ${row.email.split('@')[0]}`)
    }

    const link = await admin.auth.admin.generateLink({ type: 'magiclink', email: row.email })
    const tokenHash = link.data?.properties?.hashed_token
    if (link.error || !tokenHash) throw new Error(`sign-in link (${link.error?.code ?? 'no token'})`)
    return reply(200, { token_hash: tokenHash })
  } catch (e) {
    // Only which step failed and its error code: never the PIN, the login, the link or a message that might hold them.
    console.error('pin-sign-in failed:', e instanceof Error ? e.message : 'unknown error')
    return reply(500, NOT_WORKING)
  }
})
