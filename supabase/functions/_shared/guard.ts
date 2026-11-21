/**
 * The PIN rules and the request guards every PIN Edge Function shares (pin-sign-in, manage-staff, forgot-pin): the
 * robot check, the caller's IP and its keyed hash, the work email shape, the admin key and the JSON reply.
 * No Deno globals here, so Vitest tests it and the app imports the PIN rules from it.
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

/** The words for a refused new PIN. TAKEN says nothing about whose PIN it is. */
export const NEW_PIN_SHAPE = `A PIN is ${PIN_LENGTH} numbers.`
export const PIN_TAKEN = 'Choose a different PIN.'
export const TOO_MANY_TRIES = 'Too many tries. Wait 15 minutes, then try again.'

/** Turnstile tokens are at most 2048 characters (Cloudflare's docs). */
const TOKEN_MAX = 2048

/** The robot-check token from a request body, or null when there isn't a usable one. */
export function readToken(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 && value.length <= TOKEN_MAX ? value : null
}

/** Same shape as workEmailProblem (src/domain/permissions.ts) and private.clean_work_email in the database. */
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/

/** A work email trimmed and lower-case, as staff_emails stores it, or null when it can't be anyone's. */
export function readWorkEmail(value: unknown): string | null {
  const email = typeof value === 'string' ? value.trim().toLowerCase() : ''
  return email.length <= 254 && EMAIL.test(email) ? email : null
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

/** For the functions called before sign-in: any origin, since the caller proves nothing but the robot check, and gets no cookies. */
export const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

/** A JSON reply that no browser or proxy keeps a copy of. */
export const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })
