/**
 * The pure parts of forgot-pin: reading the two requests, making and hashing the link token, and the words for each
 * refused reset. The limits are decided in the database (public.pin_reset_request, public.pin_reset_use).
 * No Deno globals here, so Vitest tests it.
 */

import { isNewPin, NEW_PIN_SHAPE, PIN_TAKEN, readToken, readWorkEmail, TOO_MANY_TRIES } from '../_shared/guard.ts'

export type ForgotRequest =
  /** email: null when it can't be anyone's (it gets the same reply as an unknown one). */
  | { action: 'request'; email: string | null; captchaToken: string | null }
  | { action: 'reset'; token: string; newPin: string; captchaToken: string | null }

const NONSENSE = "That request didn't make sense."
/** The one reply for a link that is expired, used, voided by a newer one, or was never made. */
export const LINK_DONE = 'That link has expired or been used. Ask for a new one.'

/** 32 bytes in base64url with no padding is always 43 characters. */
const TOKEN = /^[A-Za-z0-9_-]{43}$/

/** The request, or the plain words to send back when it's wrong. The database checks the rules again. */
export function readForgot(body: unknown): ForgotRequest | string {
  if (typeof body !== 'object' || body === null) return NONSENSE
  const b = body as Record<string, unknown>
  if (b.action === 'request') return { action: 'request', email: readWorkEmail(b.email), captchaToken: readToken(b.captchaToken) }
  if (b.action !== 'reset') return NONSENSE
  if (typeof b.token !== 'string' || !TOKEN.test(b.token)) return LINK_DONE
  if (!isNewPin(b.newPin)) return NEW_PIN_SHAPE
  return { action: 'reset', token: b.token, newPin: b.newPin, captchaToken: readToken(b.captchaToken) }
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
