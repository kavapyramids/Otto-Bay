// forgot-pin (Phase 10, task 3): a PIN reset link by work email, before sign-in. Two actions:
// - request { email, captchaToken }: the robot check (never skipped), then, if the email secrets are set, the limits and
//   (for a known, active work email) a fresh link token in public.pin_reset_request. Only its SHA-256 is stored; the
//   token itself goes in the email, in the link's fragment (#), which never reaches a server log or a Referer.
//   The reply is the same whether or not the email is known or the limits (or the shop's 50 emails a day) were hit. The one other reply,
//   { status: 'not_set_up' }, says only that email isn't set up yet (RESEND_API_KEY or EMAIL_FROM missing).
// - reset { token, newPin, captchaToken }: the robot check, then public.pin_reset_use checks the limits (per address,
//   and 3 taken PINs a link), uses up the link and logs the reset, all at once; then the PIN is set with the admin API
//   and every session the person had is ended. It does not sign them in. The PIN is set and checked only as
//   pinPassword(PIN, PIN_PEPPER) (see _shared/guard.ts; the raw PIN too during the changeover), so without PIN_PEPPER
//   both actions are refused, like without the robot-check secret.
// Phase 13: KP's admin login never gets a link or a reset here (it has no work email anyway).
// Never logged: the token or its hash, the PIN, the email address, the robot-check token, the request body or the IP.

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { resetPinEmail } from '../_shared/alertRules.ts'
import { emailSetUp, sendEmail } from '../_shared/email.ts'
import { clientIp, CORS, envKey, keyedHash, legacyPin, pinMark, pinPassword, readPepper, reply, turnstilePassed, UNKNOWN_IP } from '../_shared/guard.ts'
import { newResetToken, readForgot, resetRefusal, tokenHash } from './logic.ts'

/** Lets the email go out after the reply, so a known email takes no longer to answer than an unknown one. */
declare const EdgeRuntime: { waitUntil(promise: Promise<unknown>): void }

/** Same as send-alerts: the production address when APP_URL isn't set. */
const PRODUCTION = 'https://groomers-bay.vercel.app'
const NOT_WORKING = { error: "Something went wrong and it didn't finish. Try again." }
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
    // Both actions: a reset tries a new PIN against everyone's, so it gets the robot check too.
    if (!(await turnstilePassed(turnstileSecret, request.captchaToken, fetch, Deno.env.get('TURNSTILE_HOSTNAMES')))) return reply(400, { error: "The robot check didn't work. Try again." })
    if (request.action === 'request') {
      if (!emailSetUp()) return reply(200, { status: 'not_set_up' })
      // An email that can't be anyone's gets the same reply as an unknown one, and isn't counted (it tests nobody).
      if (request.email) await requestLink(admin, request.email, ipHash, ip === UNKNOWN_IP, adminKey)
      return reply(200, { status: 'sent' })
    }
    return await resetPin(admin, request.token, request.newPin, ipHash, ip === UNKNOWN_IP, pepper)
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
  // Belt and braces (Phase 13): an admin login has no work email and the database won't give it one, but if one ever
  // did, it gets no link at all, the same as an email that can't be anyone's. Asked for every email, so the reply
  // takes the same path either way.
  const { data: owner, error: ownerError } = await admin.from('staff_emails').select('staff(role)').eq('work_email', email).maybeSingle()
  if (ownerError) throw new Error(`read owner (${ownerError.code ?? 'no code'})`)
  if ((owner as { staff: { role: string } | null } | null)?.staff?.role === 'admin') return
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
  // An alarm for Karlos, in the function's logs: no email, no address.
  if (row.alarm) console.warn('forgot-pin: 50 reset emails in the last 24 hours; no more go out until that falls')
  if (row.outcome !== 'send' || !row.email) return
  const sending = sendEmail(row.email, resetPinEmail(token, Deno.env.get('APP_URL') || PRODUCTION))
  if (typeof EdgeRuntime !== 'undefined') EdgeRuntime.waitUntil(sending)
  else await sending
}

async function resetPin(admin: SupabaseClient, token: string, newPin: string, ipHash: string, ipUnknown: boolean, pepper: string): Promise<Response> {
  const password = await pinPassword(newPin, pepper)
  const { data, error } = await admin.rpc('pin_reset_use', {
    p_token_hash: await tokenHash(token),
    p_new_password: password,
    p_new_pin: legacyPin(newPin),
    p_ip_hash: ipHash,
    p_ip_unknown: ipUnknown,
  })
  if (error) throw new Error(`use link (${error.code ?? 'no code'})`)
  const row = (data as { outcome: string; staff_id: string | null }[] | null)?.[0]
  if (!row) throw new Error('use link (no row)')
  if (row.outcome !== 'ok' || !row.staff_id) return reply(row.outcome === 'too_many' ? 429 : 400, { error: resetRefusal(row.outcome) })

  // Belt and braces (Phase 13): a link is never redeemed for an admin login. Its PIN stays as it was; the reply is the
  // one for a used link. (The link is already used up by pin_reset_use.)
  const { data: target, error: targetError } = await admin.from('staff').select('role').eq('id', row.staff_id).maybeSingle()
  if (targetError) throw new Error(`read target (${targetError.code ?? 'no code'})`)
  if ((target as { role: string } | null)?.role === 'admin') {
    console.error('forgot-pin: refused a reset link for an admin login')
    return reply(400, { error: resetRefusal('expired') })
  }

  const { error: setError } = await admin.auth.admin.updateUserById(row.staff_id, { password, app_metadata: pinMark(newPin) })
  if (setError) throw new Error(`set PIN (${setError.code ?? 'no code'})`)
  // Signed out everywhere, as after a manager's reset (manage-staff). Best effort: the PIN is already changed.
  const { error: endError } = await admin.rpc('end_sessions', { p_user: row.staff_id })
  if (endError) console.error('forgot-pin: could not end sessions:', endError.code ?? 'no code')
  return reply(200, {})
}
