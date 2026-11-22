/**
 * The pure parts of pin-sign-in: reading the request and the reply for each refusal. The PIN rules, the robot check
 * and the caller's IP hash are shared with the other PIN functions (../_shared/guard.ts).
 * No Deno globals here, so Vitest tests it.
 */

import { isSignInPin, readWorkEmail } from '../_shared/guard.ts'

/** A sign-in request: the PIN, and the work email when they chose "Sign in with your work email instead". */
export interface SignIn {
  pin: string
  /** Trimmed and lower-case, as staff_emails stores it. Null: PIN only. */
  email: string | null
}

/**
 * Reads a sign-in request (its robot-check token is read and checked first, with readToken). 'wrong' for a PIN or
 * email that can't be anyone's: it gets the same reply as a wrong PIN, and isn't counted as a try (it tests no real
 * PIN). The 6-to-8-number changeover applies to both ways in.
 */
export function readSignIn(body: unknown): SignIn | 'wrong' {
  const b = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>
  if (!isSignInPin(b.pin)) return 'wrong'
  if (b.email === undefined || b.email === null) return { pin: b.pin, email: null }
  const email = readWorkEmail(b.email)
  return email ? { pin: b.pin, email } : 'wrong'
}

/** What the database said about a PIN (public.pin_sign_in). */
export type Outcome = 'ok' | 'wrong' | 'shared' | 'too_many' | 'pin_only_closed'

/**
 * The reply for each refused outcome. The codes match Supabase Auth's own, so the app's signInError() words them.
 * "wrong" is the one reply for every way a sign-in can fail: no such PIN, an unknown work email, someone with no work
 * email, a turned-off login, a malformed PIN or email, and a PIN two logins share ("shared": telling the caller would
 * confirm a live PIN; the function logs it for Karlos instead).
 */
export const WRONG = { status: 400, code: 'invalid_credentials' }
export const TOO_MANY = { status: 429, code: 'over_request_rate_limit' }
export const CAPTCHA_FAILED = { status: 400, code: 'captcha_failed' }
/**
 * Too many failed PIN-only tries from the caller's group of addresses (30 in an hour or 150 in a day, counted
 * separately for addresses that signed someone in within 30 days and for all others, private.pin_only_closed):
 * PIN-only sign-in is closed for that group until the count
 * falls back, and the screen switches to work email and PIN, which stays open (its own limits guard it).
 */
export const PIN_ONLY_CLOSED = { status: 403, code: 'pin_only_closed' }

export function refusalFor(outcome: Exclude<Outcome, 'ok'>): { status: number; code: string } {
  if (outcome === 'too_many') return TOO_MANY
  if (outcome === 'pin_only_closed') return PIN_ONLY_CLOSED
  return WRONG
}
