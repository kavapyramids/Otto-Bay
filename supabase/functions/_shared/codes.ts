/**
 * Emailed codes (Phase 34): the 8-number code, how its keyed hash is made for each use, and the emails. Imported by
 * forgot-pin (sign-in and password reset codes) and manage-staff (own work email change). No Deno globals here, so
 * Vitest tests it and the app reads the numbers through forgot-pin/logic.ts.
 */

/** Every emailed code has exactly this many numbers. */
export const CODE_LENGTH = 8
/** How long a code lasts. Must match the 10 minutes in private.code_request and public.email_change_request. */
export const CODE_MINUTES = 10
/** The one reply for a code that is wrong, expired, used, voided, for an unknown email, or the wrong shape. */
export const CODE_WRONG = "That code didn't work. Check it, or ask for a new one."
export const CODE_SHAPE = new RegExp(`^[0-9]{${CODE_LENGTH}}$`)

/** 42 x 10^8: the largest multiple of 10^8 a Uint32 reaches, so every 8-number code is equally likely. */
const CODE_DRAW_LIMIT = 4_200_000_000

/** A code: 8 numbers from the platform's secure random numbers. Only its keyed hash is ever stored. */
export function newSignInCode(): string {
  for (;;) {
    const [n] = crypto.getRandomValues(new Uint32Array(1))
    if (n < CODE_DRAW_LIMIT) return String(n % 10 ** CODE_LENGTH).padStart(CODE_LENGTH, '0')
  }
}

/**
 * The text a code's keyed hash is made from (keyedHash with the service key). Each use has its own prefix, so a reset
 * code can never sign in and a sign-in code can never reset, even before the database checks the purpose. A sign-in
 * or reset code is tied to the work email it was sent to; an own-email code to the login (the new address is stored
 * beside its hash).
 */
export const codeKey = (use: 'sign_in' | 'reset', email: string, code: string): string => `${use === 'sign_in' ? 'code' : 'reset'}:${email}:${code}`
export const emailChangeKey = (staffId: string, code: string): string => `email_change:${staffId}:${code}`
/**
 * The text the new address's keyed hash is made from for an own-email change: its own domain, never emailKey's
 * 'email:', so asking to take a colleague's address never counts toward that colleague's Forgot PIN and code limits.
 */
export const emailChangeAddrKey = (email: string): string => `email_change_addr:${email.trim().toLowerCase()}`

type Email = { subject: string; text: string; html: string }
const IGNORE = "If you didn't ask for this, ignore this email and tell Tracy or RJ."

/** An email of plain lines: no names, no links, and any code only in the body (a subject shows on lock screens). */
const email = (subject: string, lines: string[]): Email => ({
  subject,
  text: `${lines.join('\n\n')}\n`,
  html: lines.map((l) => `<p>${l}</p>`).join(''),
})

const codeLines = (code: string) => [`Your code is ${code}. It lasts ${CODE_MINUTES} minutes and works once.`, 'Nobody from Ottobay will ask you for it.']

export const signInCodeEmail = (code: string): Email => email('Your Ottobay sign-in code', [...codeLines(code), IGNORE])

export const resetCodeEmail = (code: string): Email =>
  email('Reset your Ottobay password', [...codeLines(code), 'Use it to choose a new password. Your PIN stays the same.', IGNORE])

export const emailChangeCodeEmail = (code: string): Email =>
  email('Confirm your new Ottobay work email', [...codeLines(code), 'Type it on your Profile to make this your work email.', IGNORE])

/** To an address someone tried to take as their own: it is already a work email, and nothing was changed. */
export const emailTakenEmail = (): Email =>
  email('Your Ottobay work email', [
    'Someone asked to use this address as their Ottobay work email.',
    'It is already a work email in Ottobay, so nothing was changed.',
    IGNORE,
  ])

/** To the old address after a change: a short notice, without the new address. */
export const oldEmailNotice = (): Email =>
  email('Your Ottobay work email changed', [
    'The Ottobay work email for your login was changed, and this address is no longer used to sign in.',
    "If you didn't do this, tell Tracy or RJ straight away.",
  ])
