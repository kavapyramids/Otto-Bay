/**
 * The pure parts of the manage-staff Edge Function: reading the request and making a login. newPin and uniquePin are
 * no longer used here (a manager hands out setup codes, never a PIN, since Phase 24); scripts/recover-gm.mjs still uses them.
 * No Deno globals here, so Vitest tests it alongside the app.
 */

import { isNewPin, isSignInPin, isWeakPin, NEW_PIN_SHAPE, PIN_LENGTH, readToken, WEAK_PIN } from '../_shared/guard.ts'

export type Role = 'groomer' | 'sales' | 'manager' | 'gm'
const ROLES: readonly string[] = ['groomer', 'sales', 'manager', 'gm']

export type StaffRequest =
  | { action: 'add'; name: string; role: Role }
  | { action: 'setup_code'; staffId: string }
  | { action: 'set_active'; staffId: string; active: boolean }
  | { action: 'change_pin'; oldPin: string; newPin: string; captchaToken: string | null }

/** Tracy and RJ, and KP's admin login (Phase 13). The database checks it again. */
export const canManageStaff = (role: string | undefined): boolean => role === 'manager' || role === 'gm' || role === 'admin'

/** An admin login is never added, reset or turned off from the app: only by KP, with scripts/create-admin.mjs. */
export const ADMIN_LOCKED = 'This login is managed by KP Enterprise.'

/** Why nobody may act on this login (its role as the database holds it, never as the request says), or null. */
export const targetRefusal = (role: string | undefined): string | null => (role === 'admin' ? ADMIN_LOCKED : null)

const NONSENSE = "That request didn't make sense."
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** The words for a refused Change PIN when their PIN now is wrong (the others are in ../_shared/guard.ts). */
/** add made the person but their first setup code didn't come through: the reply is { added: true } with no code. */
export const ADDED_NO_CODE = "They're added, but their setup code didn't come through. Tap Setup code on their row."

/**
 * Gives a just-added person their first code. The person is added either way, so a failure here never reads as "not
 * added" (which would invite adding them twice): it comes back as { added: true }, and the app says to tap Setup code.
 */
export async function firstCode(issue: () => Promise<{ code: string }>, logFailure: (why: string) => void): Promise<{ code: string } | { added: true }> {
  try {
    return await issue()
  } catch (e) {
    logFailure(e instanceof Error ? e.message : 'unknown error')
    return { added: true }
  }
}

export const WRONG_OLD_PIN = "Your PIN now didn't match. Try again."

/** The request, or the plain words to send back when it's wrong. The database checks the rules again. */
export function readRequest(body: unknown): StaffRequest | string {
  if (typeof body !== 'object' || body === null) return NONSENSE
  const b = body as Record<string, unknown>
  if (b.action === 'change_pin') {
    if (!isSignInPin(b.oldPin)) return WRONG_OLD_PIN
    if (!isNewPin(b.newPin)) return NEW_PIN_SHAPE
    if (isWeakPin(b.newPin)) return WEAK_PIN
    return { action: 'change_pin', oldPin: b.oldPin, newPin: b.newPin, captchaToken: readToken(b.captchaToken) }
  }
  if (b.action === 'add') {
    const name = typeof b.name === 'string' ? b.name.trim() : ''
    if (name.length < 1 || name.length > 30) return 'A name needs 1 to 30 characters.'
    if (typeof b.role !== 'string' || !ROLES.includes(b.role)) return 'Pick a role.'
    return { action: 'add', name, role: b.role as Role }
  }
  if (b.action !== 'setup_code' && b.action !== 'set_active') return NONSENSE
  if (typeof b.staffId !== 'string' || !UUID.test(b.staffId)) return 'Unknown staff member.'
  if (b.action === 'setup_code') return { action: 'setup_code', staffId: b.staffId }
  if (typeof b.active !== 'boolean') return NONSENSE
  return { action: 'set_active', staffId: b.staffId, active: b.active }
}

/** The 42501 refusals the database raises on purpose (private.caller, private.deny, pin_change_check, an admin target). */
const DELIBERATE_42501 = new Set([
  'You are not signed in as a staff member.',
  'You are not allowed to do that.',
  'This login is turned off. Ask Tracy or RJ.',
  ADMIN_LOCKED,
])

/**
 * The words to show for a database error, or null when it isn't one of the database's own deliberate refusals. Those
 * are a plain `raise exception` (SQLSTATE P0001) and the 42501s above; anything else (Postgres's own "permission
 * denied for ...", a constraint, a bug) is logged by its code and gets the generic reply instead.
 */
export function refusalWords(error: { code?: string; message: string }): string | null {
  if (error.code === 'P0001') return error.message
  if (error.code === '42501' && DELIBERATE_42501.has(error.message)) return error.message
  return null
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

const PIN_RANGE = 10 ** PIN_LENGTH
/** The last whole PIN_RANGE below 2^32: values at or past it are thrown away so no PIN comes up more often. */
export const PIN_LIMIT = Math.floor(2 ** 32 / PIN_RANGE) * PIN_RANGE

/** A random PIN_LENGTH-digit PIN from the platform's secure random numbers. */
export function newPin(random: (buf: Uint32Array<ArrayBuffer>) => Uint32Array = (buf) => crypto.getRandomValues(buf)): string {
  const buf = new Uint32Array(1)
  for (;;) {
    const value = random(buf)[0]
    if (value < PIN_LIMIT) return String(value % PIN_RANGE).padStart(PIN_LENGTH, '0')
  }
}

/** With 10^8 PINs and a handful of staff, a clash is about one in ten million: 10 tries never runs out in practice. */
const PIN_TRIES = 10

/** A new PIN nobody else has (PIN-only sign-in needs each PIN to name one person). `taken` asks the database. */
export async function uniquePin(taken: (pin: string) => Promise<boolean>, make: () => string = () => newPin()): Promise<string> {
  for (let i = 0; i < PIN_TRIES; i++) {
    const pin = make()
    if (!(await taken(pin))) return pin
  }
  throw new Error('Could not find a free PIN.')
}
