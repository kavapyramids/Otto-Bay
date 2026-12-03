/**
 * The PIN rules and the request guards every PIN Edge Function shares (pin-sign-in, manage-staff, forgot-pin): the
 * robot check, the caller's IP and its keyed hash, the work email shape, the admin key and the JSON reply.
 * No Deno globals here, so Vitest tests it and the app imports the PIN rules from it.
 */

/** Every new, reset or changed PIN has exactly this many numbers (Karlos, 22 Nov 2026). */
export const PIN_LENGTH = 8

/**
 * The shortest PIN sign-in checks. It took the 6-number PINs from before Phase 10 until Phase 24, whose release clears
 * every PIN but the admin's (made by create-admin.mjs, 8 numbers only); everyone then sets an 8-number PIN with a setup
 * code, so there is nothing shorter left to take.
 */
export const SIGN_IN_PIN_MIN = PIN_LENGTH

/**
 * Logins set up before the PIN_PEPPER change had the raw PIN as their Auth password, and the PIN checks took that raw
 * form too. Off since Phase 24: its release clears every PIN but the admin's (always the derived password), so no raw
 * one is left. The SQL functions keep their p_*_pin arguments for now; legacyPin sends null.
 */
export const LEGACY_RAW_PINS = false

/** The raw PIN to send as the legacy argument: null, now LEGACY_RAW_PINS is off. Removed in a later tidy. */
export const legacyPin = (pin: string): string | null => (LEGACY_RAW_PINS ? pin : null)

/** PIN_PEPPER must be at least this long (a random 32+ character secret). */
export const PEPPER_MIN = 32

/**
 * The PIN_PEPPER secret, trimmed (so a newline left by a secrets file can't make a pepper that differs from the saved
 * copy), or null (with one log line naming it, never a value) when it is missing or too short. Every function that
 * checks or sets a PIN refuses without it: no PIN is ever checked or stored in the raw form again.
 */
export function readPepper(value: string | undefined, where: string): string | null {
  const pepper = value?.trim() ?? ''
  if (pepper.length >= PEPPER_MIN) return pepper
  console.error(`${where}: the PIN_PEPPER secret is missing or under ${PEPPER_MIN} characters`)
  return null
}

/**
 * The Supabase Auth password for a PIN: base64url(HMAC-SHA-256(PIN_PEPPER, pin)), 43 characters. Auth stores its bcrypt
 * hash. A raw PIN sent straight to Auth's own password sign-in never matches it, and without the secret nobody can make
 * the value that does, so only the PIN functions (with their robot check and limits) can turn a PIN into a sign-in.
 */
export async function pinPassword(pin: string, pepper: string): Promise<string> {
  const enc = new TextEncoder()
  const hmac = await crypto.subtle.importKey('raw', enc.encode(pepper), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', hmac, enc.encode(pin)))
  return btoa(String.fromCharCode(...sig)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/**
 * Set with every derived password (app_metadata, which only the service role can change), so scripts/check-live.mjs can
 * count the logins still on a raw PIN (pin_hmac) and those whose PIN is shorter than PIN_LENGTH (pin_short: only a
 * changeover upgrade can set it; any new, reset or changed PIN clears it). A bcrypt hash can't tell any of this. It's a
 * record, not a check: a password set some other way (a person through Auth itself) keeps the marks.
 */
export const pinMark = (pin: string) => ({ pin_hmac: true, pin_short: pin.length < PIN_LENGTH })

/** A PIN that sign-in will check: SIGN_IN_PIN_MIN to PIN_LENGTH numbers (exactly 8 since Phase 24). */
export const isSignInPin = (pin: unknown): pin is string =>
  typeof pin === 'string' && new RegExp(`^[0-9]{${SIGN_IN_PIN_MIN},${PIN_LENGTH}}$`).test(pin)

/** A new, reset or changed PIN: exactly PIN_LENGTH numbers. */
export const isNewPin = (pin: unknown): pin is string => typeof pin === 'string' && new RegExp(`^[0-9]{${PIN_LENGTH}}$`).test(pin)

/** The words for a weak new PIN. Never repeat the PIN. */
export const WEAK_PIN = `Pick a random ${PIN_LENGTH}-number PIN, not a date, a repeat or a run.`

/** Each digit's neighbours (up, down, left, right) on a phone keypad: 123 / 456 / 789 / 0 under the 8. */
const KEYPAD_NEXT = ['8', '24', '135', '26', '157', '2468', '359', '48', '5790', '68']

/** The keypad's three rows, or three columns, one after another in any order and direction (14725836, 32165498). */
const KEYPAD_LINES = new Set(
  [['123', '456', '789'], ['147', '258', '369']].flatMap((lines) =>
    [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]].flatMap((order) =>
      [0, 1, 2, 3, 4, 5, 6, 7].flatMap((flip) => {
        const all = order.map((l, k) => ((flip >> k) & 1 ? [...lines[l]].reverse().join('') : lines[l])).join('')
        return [all.slice(0, 8), all.slice(1)]
      }),
    ),
  ),
)

/** Common 8-number PINs that no rule below catches (odd and even digits, pi, e, Fibonacci, 1-9-2-8). */
const COMMON_PINS = new Set(['13572468', '24681357', '13579246', '24680135', '19283746', '91827364', '31415926', '14159265', '27182818', '11235813'])

/**
 * True for 8 numbers that are easy to guess: a date (DDMMYYYY, MMDDYYYY or YYYYMMDD, years 1900 to 2099), 3 or fewer
 * different digits (77777777, 12121212, 11112222), a 4-number block twice, a palindrome (12344321), pairs (11223344),
 * a run up or down, a walk on the keypad (12369874, 14725836), or a common PIN. About 0.93% of all 8-number PINs
 * (measured over all 100,000,000; see guard.test.ts). The one copy: the app's newPinProblem, the PIN functions and
 * scripts/create-admin.mjs all use it.
 */
export function isWeakPin(pin: string): boolean {
  const n = (from: number, to: number) => Number(pin.slice(from, to))
  const date = (day: number, month: number, year: number) => day >= 1 && day <= 31 && month >= 1 && month <= 12 && year >= 1900 && year <= 2099
  if (date(n(0, 2), n(2, 4), n(4, 8)) || date(n(2, 4), n(0, 2), n(4, 8)) || date(n(6, 8), n(4, 6), n(0, 4))) return true
  if (new Set(pin).size <= 3 || pin.slice(0, 4) === pin.slice(4) || pin === [...pin].reverse().join('')) return true
  if (pin[0] === pin[1] && pin[2] === pin[3] && pin[4] === pin[5] && pin[6] === pin[7]) return true
  if (KEYPAD_LINES.has(pin) || COMMON_PINS.has(pin)) return true
  const pairs = [...pin].slice(1).map((d, i) => [pin[i], d])
  if (pairs.every(([a, b]) => KEYPAD_NEXT[Number(a)].includes(b))) return true
  // Straight runs up or down, wrapping past 9 or 0 (90123456).
  const steps = pairs.map(([a, b]) => (Number(b) - Number(a) + 10) % 10)
  return steps.every((s) => s === 1) || steps.every((s) => s === 9)
}

/** A setup code (Phase 24) is this many symbols, shown as XXXX-XXXX. */
export const SETUP_CODE_LENGTH = 8

/** 31 symbols with no 0, O, 1, I or L, so a code read aloud or off a screen can't be misread. 31^8 is about 8.5 x 10^11. */
export const SETUP_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'

/** The last whole multiple of 31 below 256: bytes at or past it are thrown away so no symbol comes up more often. */
export const SETUP_CODE_BYTE_LIMIT = Math.floor(256 / SETUP_CODE_ALPHABET.length) * SETUP_CODE_ALPHABET.length

/** A new random setup code, XXXX-XXXX, from the platform's secure random numbers. */
export function newSetupCode(random: (buf: Uint8Array<ArrayBuffer>) => Uint8Array<ArrayBuffer> = (buf) => crypto.getRandomValues(buf)): string {
  const buf = new Uint8Array(SETUP_CODE_LENGTH)
  let code = ''
  while (code.length < SETUP_CODE_LENGTH) {
    for (const byte of random(buf)) {
      if (byte < SETUP_CODE_BYTE_LIMIT && code.length < SETUP_CODE_LENGTH) code += SETUP_CODE_ALPHABET[byte % SETUP_CODE_ALPHABET.length]
    }
  }
  return `${code.slice(0, 4)}-${code.slice(4)}`
}

/** A typed setup code as its 8 symbols (upper case, spaces and hyphens dropped), or null when it can't be one. */
export function readSetupCode(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 32) return null
  const code = value.toUpperCase().replace(/[\s-]/g, '')
  return code.length === SETUP_CODE_LENGTH && [...code].every((ch) => SETUP_CODE_ALPHABET.includes(ch)) ? code : null
}

/**
 * How a setup code is stored (private.pin_reset_tokens.token_hash): keyed, unlike the 256-bit link tokens, so a copy of
 * the database can't be searched for a short code. The key is the service-role key. Throws for a value that isn't a code.
 */
export async function setupCodeHash(code: string, key: string): Promise<string> {
  const read = readSetupCode(code)
  if (!read) throw new Error('Not a setup code.')
  return keyedHash(`setup:${read}`, key)
}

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

/**
 * The work email shape: the one copy for the app (workEmailProblem in src/domain/permissions.ts) and the functions.
 * Same as private.clean_work_email in the database.
 */
export const WORK_EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/

/** A work email trimmed and lower-case, as staff_emails stores it, or null when it can't be anyone's. */
export function readWorkEmail(value: unknown): string | null {
  const email = typeof value === 'string' ? value.trim().toLowerCase() : ''
  return email.length <= 254 && WORK_EMAIL.test(email) ? email : null
}

const SITEVERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify'

/**
 * Asks Cloudflare whether a Turnstile token is real. Each token passes once (a replayed one fails) and expires after
 * 5 minutes. Any problem (no token, Cloudflare down, a strange reply) counts as a failed check, never a pass.
 * No remoteip (it's optional): our rate-limit key for an IPv6 caller is a /64 range, not an address.
 * hostnames: the TURNSTILE_HOSTNAMES secret, a comma list (groomers-bay.vercel.app). When set, the page that ran the
 * check must be one of them, so a token made on someone else's page with our site key fails. Unset: any (the local
 * test keys answer with example.com).
 */
export async function turnstilePassed(secret: string, token: string | null, post: typeof fetch = fetch, hostnames?: string): Promise<boolean> {
  if (!secret || !token) return false
  const allowed = (hostnames ?? '').split(',').map((h) => h.trim().toLowerCase()).filter(Boolean)
  try {
    const body = new URLSearchParams({ secret, response: token })
    const res = await post(SITEVERIFY, { method: 'POST', body })
    if (!res.ok) return false
    const reply = (await res.json()) as { success?: unknown; hostname?: unknown }
    if (allowed.length && !(typeof reply.hostname === 'string' && allowed.includes(reply.hostname.toLowerCase()))) return false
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

/** A dotted IPv4 address as its 4 numbers, or null. */
function ipv4(text: string): number[] | null {
  const parts = text.split('.')
  if (parts.length !== 4 || !parts.every((p) => /^[0-9]{1,3}$/.test(p) && Number(p) <= 255)) return null
  return parts.map(Number)
}

/** An IPv6 address as its 8 groups, or null. IPv4-mapped addresses (::ffff:1.2.3.4) aren't read here. */
function ipv6(text: string): number[] | null {
  const halves = text.toLowerCase().split('::')
  if (halves.length > 2) return null
  const head = halves[0] ? halves[0].split(':') : []
  const tail = halves.length === 2 && halves[1] ? halves[1].split(':') : []
  const fill = 8 - head.length - tail.length
  if (halves.length === 1 ? fill !== 0 : fill < 1) return null
  const groups = [...head, ...Array<string>(fill).fill('0'), ...tail]
  if (!groups.every((g) => /^[0-9a-f]{1,4}$/.test(g))) return null
  return groups.map((g) => parseInt(g, 16))
}

/** An address as one number, with how many bits it has, or null when it isn't an IPv4 or IPv6 address. */
type Address = { v4: boolean; parts: number[]; value: bigint }
function readAddress(text: string): Address | null {
  const mapped = /^::ffff:([0-9.]+)$/i.exec(text)
  const v4 = mapped ? ipv4(mapped[1]) : text.includes(':') ? null : ipv4(text)
  const parts = v4 ?? (text.includes(':') && !mapped ? ipv6(text) : null)
  if (!parts) return null
  const width = v4 ? 8n : 16n
  return { v4: !!v4, parts, value: parts.reduce((n, p) => (n << width) | BigInt(p), 0n) }
}

/**
 * Never a caller's public address: private, loopback, link-local, carrier-grade NAT, "this network", multicast and
 * reserved (224.0.0.0 and up), and IPv6 unspecified, loopback, unique-local, link-local and multicast.
 */
const NOT_PUBLIC = [
  '10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16', '127.0.0.0/8', '169.254.0.0/16', '100.64.0.0/10', '0.0.0.0/8', '224.0.0.0/3',
  '::/128', '::1/128', 'fc00::/7', 'fe80::/10', 'ff00::/8',
].map((cidr) => {
  const [base, bits] = cidr.split('/')
  const address = readAddress(base)!
  const shift = BigInt((address.v4 ? 32 : 128) - Number(bits))
  return { v4: address.v4, shift, prefix: address.value >> shift }
})

const isPublic = (a: Address) => !NOT_PUBLIC.some((r) => r.v4 === a.v4 && a.value >> r.shift === r.prefix)

/**
 * The rate-limit key for an address: IPv4 as written, IPv6 as its /64 network ("2001:db8:0:1::/64"), since one home or
 * phone connection usually has a whole /64 and a caller can't get a fresh bucket by changing the last half.
 */
const bucket = (a: Address) => (a.v4 ? a.parts.join('.') : `${a.parts.slice(0, 4).map((g) => g.toString(16)).join(':')}::/64`)

/**
 * The caller's address, for the per-IP limit: the `cf-connecting-ip` header and nothing else. Cloudflare sets it itself
 * and overwrites any copy a caller sends, so it's the one address header a caller can't choose; X-Forwarded-For and
 * X-Real-IP are never read. Evidence: the live gateway logs, read 22 Nov 2026, showed all 77 Edge Function requests
 * arriving through Cloudflare with `cf-connecting-ip` (always equal to `x-real-ip`) and no `x-forwarded-for` at all.
 * Still to confirm on live: that the function itself receives the header the gateway logs.
 * Missing, unreadable or not public: UNKNOWN_IP (one shared, stricter bucket).
 * Known case: a caller going through a Cloudflare Worker arrives with Cloudflare's fixed Worker address here, so all
 * such callers share one bucket, which is the safe direction.
 */
export function clientIp(headers: Headers): string {
  const address = readAddress(headers.get('cf-connecting-ip') ?? '')
  return address && isPublic(address) ? bucket(address) : UNKNOWN_IP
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
