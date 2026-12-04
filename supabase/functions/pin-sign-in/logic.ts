/**
 * The pure parts of pin-sign-in: reading the request and the reply for each refusal. The PIN rules, the robot check
 * and the caller's IP hash are shared with the other PIN functions (../_shared/guard.ts).
 * No Deno globals here, so Vitest tests it.
 */

import { isNewPin, isSignInPin, isWeakPin, NEW_PIN_SHAPE, PIN_TAKEN, readWorkEmail, WEAK_PIN } from '../_shared/guard.ts'
import { serverPasswordProblem } from '../_shared/common-passwords.ts'
import { readPassword } from '../_shared/password.ts'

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

/** A reply with words to show (the app shows `message`). */
export interface Refusal {
  status: number
  code: string
  message?: string
}

/** Phase 27: sign in with work email and password, or the first-time step that replaces a first-time password. */
export type PasswordRequest =
  | { kind: 'password'; email: string; password: string }
  | { kind: 'first_time'; email: string; password: string; newPassword: string; newPin: string | null }

const weak = (code: 'weak_password' | 'weak_pin', message: string): Refusal => ({ status: 400, code, message })

/**
 * Reads a password request (its robot-check token is checked first). null when the body has no password: a PIN
 * request, read by readSignIn. WRONG (not counted) for an email or password that can be nobody's. With newPassword it
 * is the first-time step: the new password must pass serverPasswordProblem (and isn't the first-time one) and a chosen PIN
 * the new-PIN rules, each refused with words before the database is asked. newPin missing, null or '' skips the PIN.
 */
export function readPasswordRequest(body: unknown): PasswordRequest | Refusal | null {
  const b = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>
  if (!('password' in b)) return null
  const email = readWorkEmail(b.email)
  const password = readPassword(b.password)
  if (!email || !password) return WRONG
  if (!('newPassword' in b)) return { kind: 'password', email, password }
  const problem = serverPasswordProblem(b.newPassword, { email, temporary: password })
  if (problem) return weak('weak_password', problem)
  const newPin = b.newPin === undefined || b.newPin === null || b.newPin === '' ? null : b.newPin
  if (newPin !== null && !isNewPin(newPin)) return weak('weak_pin', NEW_PIN_SHAPE)
  if (newPin !== null && isWeakPin(newPin)) return weak('weak_pin', WEAK_PIN)
  return { kind: 'first_time', email, password, newPassword: b.newPassword as string, newPin }
}

/** What the database said (public.password_sign_in, public.password_first_use), past ok and first_time. */
export type PasswordOutcome = 'wrong' | 'too_many' | 'taken' | 'used_up'

export const TEMP_USED_UP = "That first-time password can't be used any more. Ask Tracy or RJ for a new first-time password."

/**
 * The reply for each refused password outcome. 'wrong' is the one reply for an unknown email, a wrong or expired
 * password, a turned-off login and the admin. 'taken' and 'used_up' only come after the right first-time password.
 */
export function passwordRefusal(outcome: PasswordOutcome): Refusal {
  if (outcome === 'too_many') return TOO_MANY
  if (outcome === 'taken') return { status: 400, code: 'pin_taken', message: PIN_TAKEN }
  if (outcome === 'used_up') return { status: 400, code: 'temp_used_up', message: TEMP_USED_UP }
  return WRONG
}

/** The first-time step saved the password, but the PIN didn't go on: nothing is lost, they sign in with the password. */
export const PIN_NOT_SAVED: Refusal = {
  status: 500,
  code: 'pin_not_saved',
  message: 'Your password is set, but your PIN was not saved. Sign in with your email and password, then set a PIN on Profile.',
}
