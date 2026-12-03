/**
 * The pure parts of forgot-pin: reading the five requests, making and hashing the link token, making the emailed
 * sign-in code and its email, and the words for each refusal. The limits are decided in the database
 * (public.pin_reset_request, public.pin_reset_use, public.sign_in_code_request, public.sign_in_code_use).
 * No Deno globals here, so Vitest tests it and the app imports the words from it.
 */

import { isNewPin, isWeakPin, NEW_PIN_SHAPE, PIN_TAKEN, readSetupCode, readToken, readWorkEmail, TOO_MANY_TRIES, WEAK_PIN } from '../_shared/guard.ts'

export type ForgotRequest =
  /** email: null when it can't be anyone's (it gets the same reply as an unknown one). */
  | { action: 'request'; email: string | null; captchaToken: string | null }
  | { action: 'reset'; token: string; newPin: string; captchaToken: string | null }
  | { action: 'send_code'; email: string | null; captchaToken: string | null }
  | { action: 'code_sign_in'; email: string; code: string; captchaToken: string | null }
  /** code: the setup code's 8 symbols (readSetupCode), never shown back. */
  | { action: 'setup'; code: string; newPin: string; captchaToken: string | null }

const NONSENSE = "That request didn't make sense."
/** The one reply for a link that is expired, used, voided by a newer one, or was never made. */
export const LINK_DONE = 'That link has expired or been used. Ask for a new one.'

/** Every emailed sign-in code has exactly this many numbers. */
export const CODE_LENGTH = 8
/** How long a code lasts. Must match the 10 minutes in public.sign_in_code_request (20261204000000_email_sign_in_code.sql). */
export const CODE_MINUTES = 10
/** The one reply for a code that is wrong, expired, used, voided, for an unknown email, or the wrong shape. */
export const CODE_WRONG = "That code didn't work. Check it, or ask for a new one."
const CODE = new RegExp(`^[0-9]{${CODE_LENGTH}}$`)
/**
 * The one reply for a setup code that is wrong, expired, used, replaced, used up, for a turned-off login, or the wrong
 * shape. It never says whether a login exists or is set up (the code is typed with no name beside it).
 */
export const SETUP_WRONG = "That code didn't work. Check it, or ask Tracy or RJ for a new one."

/** 32 bytes in base64url with no padding is always 43 characters. */
const TOKEN = /^[A-Za-z0-9_-]{43}$/

/** The request, or the plain words to send back when it's wrong. The database checks the rules again. */
export function readForgot(body: unknown): ForgotRequest | string {
  if (typeof body !== 'object' || body === null) return NONSENSE
  const b = body as Record<string, unknown>
  const captchaToken = readToken(b.captchaToken)
  if (b.action === 'request' || b.action === 'send_code') return { action: b.action, email: readWorkEmail(b.email), captchaToken }
  if (b.action === 'code_sign_in') {
    const email = readWorkEmail(b.email)
    if (!email || typeof b.code !== 'string' || !CODE.test(b.code)) return CODE_WRONG
    return { action: 'code_sign_in', email, code: b.code, captchaToken }
  }
  if (b.action === 'setup') {
    const code = readSetupCode(b.code)
    if (!code) return SETUP_WRONG
    const problem = newPinProblem(b.newPin)
    return problem ?? { action: 'setup', code, newPin: b.newPin as string, captchaToken }
  }
  if (b.action !== 'reset') return NONSENSE
  if (typeof b.token !== 'string' || !TOKEN.test(b.token)) return LINK_DONE
  return newPinProblem(b.newPin) ?? { action: 'reset', token: b.token, newPin: b.newPin as string, captchaToken }
}

/** The words for a new PIN that can't be one (not 8 numbers, or a date, repeat or run), or null. */
const newPinProblem = (pin: unknown): string | null => (!isNewPin(pin) ? NEW_PIN_SHAPE : isWeakPin(pin) ? WEAK_PIN : null)

/** 42 × 10^8: the largest multiple of 10^8 a Uint32 reaches, so every 8-number code is equally likely. */
const CODE_DRAW_LIMIT = 4_200_000_000

/** A sign-in code: 8 numbers from the platform's secure random numbers. Only its keyed hash is ever stored. */
export function newSignInCode(): string {
  for (;;) {
    const [n] = crypto.getRandomValues(new Uint32Array(1))
    if (n < CODE_DRAW_LIMIT) return String(n % 10 ** CODE_LENGTH).padStart(CODE_LENGTH, '0')
  }
}

/**
 * The sign-in code email: the code, how long it lasts, and a warning. No names of the person, no link, and the code
 * only in the body (a subject shows up in lock-screen previews).
 */
export function signInCodeEmail(code: string): { subject: string; text: string; html: string } {
  const lines = [
    `Your code is ${code}. It lasts ${CODE_MINUTES} minutes and works once.`,
    'Nobody from Ottobay will ask you for it.',
    "If you didn't ask for this, ignore this email and tell Tracy or RJ.",
  ]
  return {
    subject: 'Your Ottobay sign-in code',
    text: `${lines.join('\n\n')}\n`,
    html: lines.map((l) => `<p>${l}</p>`).join(''),
  }
}

/** A link token: 32 bytes from the platform's secure random numbers, base64url. Only its hash is ever stored. */
export function newResetToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/**
 * SHA-256 of a link token, hex. Unkeyed on purpose: the token is 256 random bits, so its hash can't be guessed back,
 * and the database can look the token up by it.
 */
export async function tokenHash(token: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)))
  return Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('')
}

/** Words for each refusal public.pin_reset_use can give for a setup code: all but two are SETUP_WRONG. */
export function setupRefusal(outcome: string): string {
  if (outcome === 'taken') return PIN_TAKEN
  if (outcome === 'too_many') return TOO_MANY_TRIES
  return SETUP_WRONG
}

/**
 * Words for each refusal public.pin_reset_use can give. 'used_up': the link's 3rd taken PIN, after which the link is
 * gone, so one link can confirm at most 3 PINs that somebody uses.
 */
export function resetRefusal(outcome: string): string {
  if (outcome === 'taken') return PIN_TAKEN
  if (outcome === 'used_up') return 'That PIN is taken too. Ask for a new link, then choose a different PIN.'
  if (outcome === 'too_many') return TOO_MANY_TRIES
  return LINK_DONE
}
