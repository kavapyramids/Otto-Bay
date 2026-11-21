// pin-sign-in (Phase 10, task 7): sign in with a staff PIN alone, or with a work email and PIN. No names before sign-in.
// 1. Cloudflare checks the robot-check token (TURNSTILE_SECRET_KEY; without it, every sign-in is refused).
// 2. public.pin_sign_in checks the rate limits, then compares the PIN with the Supabase Auth hash of every active
//    login (PIN only) or of the one login with that work email, and names a login only when exactly one matches.
//    PINs stay hashed by Supabase Auth; nothing else stores them.
// 3. For that login, an admin-made one-time sign-in link; only its token hash goes back, to this caller, over HTTPS.
//    The browser swaps it for a normal session with verifyOtp.
// Never logged: the PIN, the email, the robot-check token, the token hash, the request body or the caller's IP.

import { createClient } from 'npm:@supabase/supabase-js@2'
import { CAPTCHA_FAILED, clientIp, envKey, keyedHash, readSignIn, readToken, refusalFor, turnstilePassed, UNKNOWN_IP, WRONG, type Outcome } from './logic.ts'

const CORS = {
  // Any origin: the caller proves nothing but the PIN and the robot check, and gets no cookies.
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })

const NOT_WORKING = { code: 'unexpected_failure' }

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return reply(405, { code: 'method_not_allowed' })

  const url = Deno.env.get('SUPABASE_URL')
  const adminKey = envKey((n) => Deno.env.get(n), 'SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_SECRET_KEYS')
  const turnstileSecret = Deno.env.get('TURNSTILE_SECRET_KEY')
  // No secret, no sign-in: the robot check is never skipped.
  if (!url || !adminKey || !turnstileSecret) {
    console.error('pin-sign-in: not set up (a secret is missing)')
    return reply(500, NOT_WORKING)
  }

  let body: Record<string, unknown> | null = null
  try {
    body = await req.json()
  } catch {
    // Unreadable: no token, so the robot check below refuses it.
  }

  const ip = clientIp(req.headers)
  if (!(await turnstilePassed(turnstileSecret, readToken(body?.captchaToken), ip))) return reply(CAPTCHA_FAILED.status, CAPTCHA_FAILED)
  const request = readSignIn(body)
  if (request === 'wrong') return reply(WRONG.status, WRONG)

  const admin = createClient(url, adminKey, { auth: { persistSession: false, autoRefreshToken: false } })
  try {
    const { data, error } = await admin.rpc('pin_sign_in', {
      p_pin: request.pin,
      p_ip_hash: await keyedHash(`ip:${ip}`, adminKey),
      p_ip_unknown: ip === UNKNOWN_IP,
      p_email: request.email,
      p_email_hash: request.email ? await keyedHash(`email:${request.email}`, adminKey) : null,
    })
    if (error) throw new Error(`check PIN (${error.code ?? 'no code'})`)
    const row = (data as { outcome: Outcome; email: string | null; alarm: boolean }[] | null)?.[0]
    if (!row) throw new Error('check PIN (no row)')
    // Alarms for Karlos, in the function's logs: no PIN, no IP, and for a shared PIN only the logins to reset.
    if (row.alarm) console.warn('pin-sign-in: 100 failed PIN-only tries in the last hour; PIN-only sign-in is closed until that falls (work email and PIN still works)')
    if (row.outcome === 'shared') console.warn(`pin-sign-in: these logins share one PIN; reset them on the Staff page: ${row.email}`)
    if (row.outcome !== 'ok') return reply(refusalFor(row.outcome).status, refusalFor(row.outcome))
    if (!row.email) throw new Error('check PIN (no login)')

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
