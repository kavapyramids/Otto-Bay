/**
 * The pure parts of forgot-pin: reading the four requests, and the emailed codes and their words. The limits are decided
 * in the database (public.sign_in_code_request, public.sign_in_code_use, public.password_reset_request,
 * public.password_reset_use). The codes and their emails are in ../_shared/codes.ts. The old Forgot PIN links and setup
 * codes are gone (Phase 34). No Deno globals here, so Vitest tests it and the app imports the words from it.
 */

import { readToken, readWorkEmail } from '../_shared/guard.ts'
import { CODE_SHAPE, CODE_WRONG } from '../_shared/codes.ts'

export { CODE_LENGTH, CODE_MINUTES, CODE_WRONG, newSignInCode, signInCodeEmail } from '../_shared/codes.ts'

export type ForgotRequest =
  /** email: null when it can't be anyone's (it gets the same reply as an unknown one). */
  | { action: 'send_code'; email: string | null; captchaToken: string | null }
  | { action: 'code_sign_in'; email: string; code: string; captchaToken: string | null }
  /** Phase 34: Forgot password. The same reply rules as send_code; the new password is checked in index.ts. */
  | { action: 'send_reset_code'; email: string | null; captchaToken: string | null }
  | { action: 'reset_password'; email: string; code: string; newPassword: string; captchaToken: string | null }

const NONSENSE = "That request didn't make sense."

/** The request, or the plain words to send back when it's wrong. The database checks the rules again. */
export function readForgot(body: unknown): ForgotRequest | string {
  if (typeof body !== 'object' || body === null) return NONSENSE
  const b = body as Record<string, unknown>
  const captchaToken = readToken(b.captchaToken)
  if (b.action === 'send_code' || b.action === 'send_reset_code') return { action: b.action, email: readWorkEmail(b.email), captchaToken }
  if (b.action === 'code_sign_in' || b.action === 'reset_password') {
    const email = readWorkEmail(b.email)
    if (!email || typeof b.code !== 'string' || !CODE_SHAPE.test(b.code)) return CODE_WRONG
    if (b.action === 'code_sign_in') return { action: 'code_sign_in', email, code: b.code, captchaToken }
    // The password rules are checked in index.ts (serverPasswordProblem, which knows the email); here only its type.
    if (typeof b.newPassword !== 'string') return NONSENSE
    return { action: 'reset_password', email, code: b.code, newPassword: b.newPassword, captchaToken }
  }
  return NONSENSE
}
