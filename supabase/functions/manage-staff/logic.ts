/**
 * The pure parts of the manage-staff Edge Function: reading the request, making a login and a PIN.
 * No Deno globals here, so Vitest tests it alongside the app.
 */

export type Role = 'groomer' | 'sales' | 'manager' | 'gm'
const ROLES: readonly string[] = ['groomer', 'sales', 'manager', 'gm']

export type StaffRequest =
  | { action: 'add'; name: string; role: Role }
  | { action: 'reset_pin'; staffId: string }
  | { action: 'set_active'; staffId: string; active: boolean }

const NONSENSE = "That request didn't make sense."
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** The request, or the plain words to send back when it's wrong. The database checks the rules again. */
export function readRequest(body: unknown): StaffRequest | string {
  if (typeof body !== 'object' || body === null) return NONSENSE
  const b = body as Record<string, unknown>
  if (b.action === 'add') {
    const name = typeof b.name === 'string' ? b.name.trim() : ''
    if (name.length < 1 || name.length > 30) return 'A name needs 1 to 30 characters.'
    if (typeof b.role !== 'string' || !ROLES.includes(b.role)) return 'Pick a role.'
    return { action: 'add', name, role: b.role as Role }
  }
  if (b.action !== 'reset_pin' && b.action !== 'set_active') return NONSENSE
  if (typeof b.staffId !== 'string' || !UUID.test(b.staffId)) return 'Unknown staff member.'
  if (b.action === 'reset_pin') return { action: 'reset_pin', staffId: b.staffId }
  if (typeof b.active !== 'boolean') return NONSENSE
  return { action: 'set_active', staffId: b.staffId, active: b.active }
}

/** Same as the staff_login_format check in the database: a letter, then up to 23 letters or digits. */
const LOGIN_MAX = 24

/**
 * A login nobody has: the first name in plain lowercase (Tāne is tane), with 2, 3 and so on added when it's taken.
 * A name with no usable letters becomes staff1, staff2 and so on.
 */
export function freeLogin(name: string, taken: ReadonlySet<string>): string {
  const first = name.trim().split(/\s+/)[0] ?? ''
  const base = first
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .replace(/^[0-9]+/, '')
    .slice(0, LOGIN_MAX)
  if (base && !taken.has(base)) return base
  const stem = base || 'staff'
  for (let n = base ? 2 : 1; ; n++) {
    const login = stem.slice(0, LOGIN_MAX - String(n).length) + n
    if (!taken.has(login)) return login
  }
}

const PIN_RANGE = 1_000_000
/** The last whole million below 2^32: values at or past it are thrown away so no PIN comes up more often. */
export const PIN_LIMIT = Math.floor(2 ** 32 / PIN_RANGE) * PIN_RANGE

/** A random 6-digit PIN from the platform's secure random numbers. */
export function newPin(random: (buf: Uint32Array) => Uint32Array = (buf) => crypto.getRandomValues(buf)): string {
  const buf = new Uint32Array(1)
  for (;;) {
    const value = random(buf)[0]
    if (value < PIN_LIMIT) return String(value % PIN_RANGE).padStart(6, '0')
  }
}
