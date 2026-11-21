/**
 * The PIN rules (one place for the app and the Edge Functions) and the pure parts of pin-sign-in: reading the
 * request, the robot check and the caller's IP hash. No Deno globals here, so Vitest tests it and the app imports it.
 */

/** Every new, reset or changed PIN has exactly this many numbers (Karlos, 22 Nov 2026). */
export const PIN_LENGTH = 8

/**
 * Sign-in also takes the 6-number PINs from before Phase 10, so nobody is locked out on release day.
 * Once Tracy and RJ have reset everyone to 8 numbers, drop the 6: set this to PIN_LENGTH.
 */
export const SIGN_IN_PIN_MIN = 6

/** A PIN that sign-in will check: 6 to 8 numbers during the changeover. */
export const isSignInPin = (pin: unknown): pin is string =>
  typeof pin === 'string' && new RegExp(`^[0-9]{${SIGN_IN_PIN_MIN},${PIN_LENGTH}}$`).test(pin)

/** A new, reset or changed PIN: exactly PIN_LENGTH numbers. */
export const isNewPin = (pin: unknown): pin is string => typeof pin === 'string' && new RegExp(`^[0-9]{${PIN_LENGTH}}$`).test(pin)

/** Turnstile tokens are at most 2048 characters (Cloudflare's docs). */
const TOKEN_MAX = 2048

/** The robot-check token from a request body, or null when there isn't a usable one. */
export function readToken(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 && value.length <= TOKEN_MAX ? value : null
}

/** Same shape as workEmailProblem (src/domain/permissions.ts) and private.clean_work_email in the database. */
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/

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
  const email = typeof b.email === 'string' ? b.email.trim().toLowerCase() : ''
  if (email.length > 254 || !EMAIL.test(email)) return 'wrong'
  return { pin: b.pin, email }
}

const SITEVERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify'

/**
 * Asks Cloudflare whether a Turnstile token is real. Each token passes once (a replayed one fails) and expires after
 * 5 minutes. Any problem (no token, Cloudflare down, a strange reply) counts as a failed check, never a pass.
 */
export async function turnstilePassed(secret: string, token: string | null, ip: string, post: typeof fetch = fetch): Promise<boolean> {
  if (!secret || !token) return false
  try {
    const body = new URLSearchParams({ secret, response: token })
    if (ip && ip !== UNKNOWN_IP) body.set('remoteip', ip)
    const res = await post(SITEVERIFY, { method: 'POST', body })
    if (!res.ok) return false
    const reply = (await res.json()) as { success?: unknown }
    return reply.success === true
  } catch {
    return false
  }
}

/**
 * Callers whose address can't be read share this one bucket, with a stricter limit of its own (3 failed tries in 15
 * minutes, private.pin_tries_over), so a missing address is never a way round the limit or into anyone else's bucket.
 */
export const UNKNOWN_IP = 'unknown'

/** A dotted IPv4 address, or null. */
function ipv4(text: string): string | null {
  const parts = text.split('.')
  if (parts.length !== 4 || !parts.every((p) => /^[0-9]{1,3}$/.test(p) && Number(p) <= 255)) return null
  return parts.map(Number).join('.')
}

/**
 * The /64 network of an IPv6 address ("2001:db8:0:1::/64"), or null. One home or phone connection usually has a whole
 * /64, so a caller can't get a fresh bucket by changing the last half. IPv4-mapped addresses (::ffff:1.2.3.4) are IPv4.
 */
function ipv6Network(text: string): string | null {
  const mapped = /^::ffff:([0-9.]+)$/i.exec(text)
  if (mapped) return ipv4(mapped[1])
  const halves = text.toLowerCase().split('::')
  if (halves.length > 2) return null
  const head = halves[0] ? halves[0].split(':') : []
  const tail = halves.length === 2 && halves[1] ? halves[1].split(':') : []
  const fill = 8 - head.length - tail.length
  if (halves.length === 1 ? fill !== 0 : fill < 1) return null
  const groups = [...head, ...Array<string>(fill).fill('0'), ...tail]
  if (!groups.every((g) => /^[0-9a-f]{1,4}$/.test(g))) return null
  const network = groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, ''))
  return `${network.join(':')}::/64`
}

/**
 * The caller's address, for the per-IP limit: the RIGHT-MOST X-Forwarded-For hop. Supabase documents no client-IP
 * header for Edge Functions. A caller can send their own X-Forwarded-For, and the gateway was seen adding the real
 * address after it ("spoofed,<real ip>", github.com/orgs/supabase/discussions/34647, for requests reaching Postgres),
 * so the first entry can be forged and the last, assumed to be the gateway's, can't. IPv6 is grouped by its /64.
 * Anything missing or unreadable is UNKNOWN_IP. Release check: confirm on live that real requests get a readable one.
 */
export function clientIp(headers: Headers): string {
  const last = (headers.get('x-forwarded-for') ?? '').split(',').pop()?.trim() ?? ''
  return (last.includes(':') ? ipv6Network(last) : ipv4(last)) ?? UNKNOWN_IP
}

/**
 * A keyed hash (HMAC-SHA-256, hex) of an IP or a work email, so the rate-limit table never holds an address that can
 * be read back, even from a copy of the database (the key is an Edge Function secret).
 */
export async function keyedHash(value: string, key: string): Promise<string> {
  const enc = new TextEncoder()
  const hmac = await crypto.subtle.importKey('raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', hmac, enc.encode(value)))
  return Array.from(sig, (b) => b.toString(16).padStart(2, '0')).join('')
}

/** A Supabase key from its own setting, or the `default` entry of the newer JSON list of keys. Never echoed. */
export function envKey(get: (name: string) => string | undefined, single: string, list: string): string | undefined {
  const value = get(single)
  if (value) return value
  try {
    const parsed: unknown = JSON.parse(get(list) ?? 'null')
    const fallback = (parsed as { default?: unknown } | null)?.default
    return typeof fallback === 'string' && fallback ? fallback : undefined
  } catch {
    return undefined
  }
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
 * Too many failed PIN-only tries across all addresses in the last hour: PIN-only sign-in is closed until the count
 * falls back, and the screen switches to work email and PIN, which stays open (its own limits guard it).
 */
export const PIN_ONLY_CLOSED = { status: 403, code: 'pin_only_closed' }

export function refusalFor(outcome: Exclude<Outcome, 'ok'>): { status: number; code: string } {
  if (outcome === 'too_many') return TOO_MANY
  if (outcome === 'pin_only_closed') return PIN_ONLY_CLOSED
  return WRONG
}
