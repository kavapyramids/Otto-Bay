/**
 * The pure parts of the manage-staff Edge Function: reading the request and making a login. newPin and uniquePin are
 * no longer used here (a manager never sees a PIN); scripts/recover-gm.mjs still uses them.
 * No Deno globals here, so Vitest tests it alongside the app.
 */

import { isNewPin, isSignInPin, isWeakPin, NEW_PIN_SHAPE, PIN_LENGTH, PIN_TAKEN, readToken, readWorkEmail, TOO_MANY_TRIES, WEAK_PIN } from '../_shared/guard.ts'
import { serverPasswordProblem } from '../_shared/common-passwords.ts'
import { readPassword } from '../_shared/password.ts'
import { CODE_SHAPE, CODE_WRONG } from '../_shared/codes.ts'

export type Role = 'groomer' | 'mechanic' | 'sales' | 'team_manager' | 'manager' | 'gm'

/** The teams a person can be added to: groomers are filled in by the database, so the request never carries that one. */
export type Team = 'new_cars' | 'used_cars' | 'service'
const TEAMS: readonly string[] = ['new_cars', 'used_cars', 'service']

/** Phase 34: Reset password is its own action (remove_password); a temporary password is only new or a replacement. */
export type TempKind = 'new' | 'replace'
const TEMP_KINDS: readonly string[] = ['new', 'replace']
/** The reply to an app from before Phase 34 asking for the old Reset password (a temporary password). */
export const RESET_CHANGED = 'Reset password has changed. Reload the page, then try again.'

/**
 * The hint public.make_temp_password raises with "<Name> already has a temporary password" (review fix A7): the reply
 * then carries canReplace, so the Staff page can offer Make a new temporary password.
 */
export const TEMP_LIVE_HINT = 'temp_password_live'
const ROLES: readonly string[] = ['groomer', 'mechanic', 'sales', 'team_manager', 'manager', 'gm']

/**
 * A request as read. Whose password or PIN and which session are never in it: those come from the caller's own token
 * (Phase 27). change_pin carries oldPin (the admin's form, and anyone with a PIN) or password (Phase 27).
 */
export type StaffRequest =
  | { action: 'add'; name: string; role: Role; email: string; team: Team | null }
  | { action: 'set_active'; staffId: string; active: boolean }
  | { action: 'clear_pin'; staffId: string }
  /** Unlock sign-in (Phase 27 fix): their wrong tries come off; no password or PIN changes. */
  | { action: 'unlock_sign_in'; staffId: string }
  /** Which button (public.make_temp_password's p_kind): Make temporary password, Make a new temporary password. */
  | { action: 'make_temp_password'; staffId: string; kind: TempKind }
  /** Phase 34, Reset password: their own password goes and their sessions end; the PIN stays (public.remove_password). */
  | { action: 'remove_password'; staffId: string }
  /** Phase 34: the caller's own new work email, confirmed by a code sent to it. Their current password proves it is them. */
  | { action: 'email_change_send'; newEmail: string; password: string; captchaToken: string | null }
  | { action: 'email_change_confirm'; code: string }
  /** Remove my PIN on Profile (review fix B3): their password proves it is them. */
  | { action: 'remove_my_pin'; password: string; captchaToken: string | null }
  | { action: 'change_pin'; oldPin: string; newPin: string; captchaToken: string | null }
  | { action: 'change_pin'; password: string; newPin: string; captchaToken: string | null }
  | { action: 'change_password'; oldPassword: string; newPassword: string; captchaToken: string | null }

/**
 * Who may use Add: Tracy and RJ, KP's admin login (Phase 13) and a department manager (Phase 36, into their own
 * department only; see addRefusal). The database checks it again.
 */
export const canManageStaff = (role: string | undefined): boolean => role === 'manager' || role === 'gm' || role === 'admin' || role === 'team_manager'

/** The database's own words (private.deny, public.add_staff), so the reply reads the same whichever refuses first. */
export const NOT_ALLOWED = 'You are not allowed to do that.'
export const OWN_DEPARTMENT_ONLY = 'You can only add people to your own department.'
/** private.check_team's words (owner, 16 Dec 2026): Service holds only mechanics and its department manager. */
export const MECHANIC_IN_SERVICE = 'A mechanic is always in the Service department.'
export const SERVICE_IS_MECHANICS = 'The Service department is for mechanics and its department manager.'

/**
 * Add's check before any Auth login is made (Phase 36), with the caller's row as the database holds it: an active
 * manager of some kind; a department manager adds only a groomer, sales person or mechanic into their own department;
 * a mechanic goes into Service (the department when none is picked) and no groomer or sales person does. Same order and
 * words as public.add_staff, private.check_staff_change and private.check_team, which run again after. Null when it may
 * go ahead.
 */
export function addRefusal(me: { role: string; active: boolean; team: string | null } | undefined, role: Role, team: Team | null): string | null {
  if (!me?.active || !canManageStaff(me.role)) return NOT_ALLOWED
  const into = role === 'mechanic' ? (team ?? 'service') : team
  if (me.role === 'team_manager') {
    if (role !== 'groomer' && role !== 'sales' && role !== 'mechanic') return NOT_ALLOWED
    if (into !== me.team) return OWN_DEPARTMENT_ONLY
  }
  if (role === 'mechanic' && into !== 'service') return MECHANIC_IN_SERVICE
  return into === 'service' && (role === 'groomer' || role === 'sales') ? SERVICE_IS_MECHANICS : null
}

/** An admin login is never added, reset or turned off from the app: only by KP, with scripts/create-admin.mjs. */
export const ADMIN_LOCKED = 'This login is managed by KP Enterprise.'

/** Why nobody may act on this login (its role as the database holds it, never as the request says), or null. */
export const targetRefusal = (role: string | undefined): string | null => (role === 'admin' ? ADMIN_LOCKED : null)

const NONSENSE = "That request didn't make sense."
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** The words for a refused Change PIN when their PIN now is wrong (the others are in ../_shared/guard.ts). */
export const WRONG_OLD_PIN = "Your PIN now didn't match. Try again."

/** Phase 27: the words when the password they gave as their current one is wrong. */
export const WRONG_PASSWORD = "Your password now didn't match. Try again."

/** Phase 27: Add person takes a work email (everyone but the admin has one). */
export const ADD_NEEDS_EMAIL = 'Enter their work email.'
/** The same words the database uses (private.clean_work_email). */
export const NOT_AN_EMAIL = "That doesn't look like an email address."


/** add made the person but set_work_email refused (someone took the email meanwhile): the reply's notice. */
export const addedNoEmail = (words: string): string => `They're added, but their work email wasn't saved: ${words} Add it on their row.`

/** The words for password_change and password_pin_check's refusals; anything unexpected reads as wrong. */
export function passwordReplyWords(outcome: string): string {
  if (outcome === 'taken') return PIN_TAKEN
  if (outcome === 'too_many') return TOO_MANY_TRIES
  return WRONG_PASSWORD
}

/**
 * The session_id in an access token Supabase Auth issued (auth.getUser has already checked the token), or null. It
 * names the session Change password keeps; null ends them all, which is the safe side.
 */
export function tokenSessionId(token: string): string | null {
  const part = token.split('.')[1]
  if (!part) return null
  try {
    const base64 = part.replace(/-/g, '+').replace(/_/g, '/')
    const payload: unknown = JSON.parse(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')))
    const id = (payload as { session_id?: unknown } | null)?.session_id
    return typeof id === 'string' && UUID.test(id) ? id : null
  } catch {
    return null
  }
}

/** A new PIN from a request: 8 numbers, not easy to guess. The words when it isn't. */
function newPinProblem(pin: unknown): string | null {
  if (!isNewPin(pin)) return NEW_PIN_SHAPE
  return isWeakPin(pin) ? WEAK_PIN : null
}

/** The request, or the plain words to send back when it's wrong. The database checks the rules again. */
export function readRequest(body: unknown): StaffRequest | string {
  if (typeof body !== 'object' || body === null) return NONSENSE
  const b = body as Record<string, unknown>
  const captchaToken = readToken(b.captchaToken)
  if (b.action === 'remove_my_pin') {
    const password = readPassword(b.password)
    if (password === null) return WRONG_PASSWORD
    return { action: 'remove_my_pin', password, captchaToken }
  }
  if (b.action === 'change_pin' && 'password' in b) {
    const password = readPassword(b.password)
    if (password === null) return WRONG_PASSWORD
    const problem = newPinProblem(b.newPin)
    if (problem) return problem
    return { action: 'change_pin', password, newPin: b.newPin as string, captchaToken }
  }
  if (b.action === 'change_pin') {
    if (!isSignInPin(b.oldPin)) return WRONG_OLD_PIN
    const problem = newPinProblem(b.newPin)
    if (problem) return problem
    return { action: 'change_pin', oldPin: b.oldPin, newPin: b.newPin as string, captchaToken }
  }
  if (b.action === 'change_password') {
    const oldPassword = readPassword(b.oldPassword)
    if (oldPassword === null) return WRONG_PASSWORD
    // The work email rule is checked again in index.ts, which knows their email.
    const problem = serverPasswordProblem(b.newPassword, { email: null })
    if (problem) return problem
    return { action: 'change_password', oldPassword, newPassword: b.newPassword as string, captchaToken }
  }
  if (b.action === 'add') {
    const name = typeof b.name === 'string' ? b.name.trim() : ''
    if (name.length < 1 || name.length > 30) return 'A name needs 1 to 30 characters.'
    if (typeof b.role !== 'string' || !ROLES.includes(b.role)) return 'Pick a role.'
    if (b.email === undefined || b.email === null || (typeof b.email === 'string' && b.email.trim() === '')) return ADD_NEEDS_EMAIL
    const email = readWorkEmail(b.email)
    if (email === null) return NOT_AN_EMAIL
    // The team is optional (the database checks that it fits the role); anything but one of the three is refused here.
    if (b.team !== undefined && b.team !== null && (typeof b.team !== 'string' || !TEAMS.includes(b.team))) return 'Pick a team.'
    return { action: 'add', name, role: b.role as Role, email, team: (b.team ?? null) as Team | null }
  }
  if (b.action === 'email_change_send') {
    const newEmail = readWorkEmail(b.newEmail)
    if (newEmail === null) return NOT_AN_EMAIL
    const password = readPassword(b.password)
    if (password === null) return WRONG_PASSWORD
    return { action: 'email_change_send', newEmail, password, captchaToken }
  }
  if (b.action === 'email_change_confirm') return typeof b.code === 'string' && CODE_SHAPE.test(b.code) ? { action: 'email_change_confirm', code: b.code } : CODE_WRONG
  const ON_A_PERSON = ['set_active', 'clear_pin', 'unlock_sign_in', 'make_temp_password', 'remove_password']
  if (typeof b.action !== 'string' || !ON_A_PERSON.includes(b.action)) return NONSENSE
  if (typeof b.staffId !== 'string' || !UUID.test(b.staffId)) return 'Unknown staff member.'
  if (b.action === 'clear_pin') return { action: 'clear_pin', staffId: b.staffId }
  if (b.action === 'remove_password') return { action: 'remove_password', staffId: b.staffId }
  if (b.action === 'unlock_sign_in') return { action: 'unlock_sign_in', staffId: b.staffId }
  if (b.action === 'make_temp_password') {
    // An app from before Phase 34 asks for Reset password as kind 'reset' or reset: true: it is told to reload.
    if (b.kind === 'reset' || b.reset === true) return RESET_CHANGED
    if (b.kind !== undefined) return typeof b.kind === 'string' && TEMP_KINDS.includes(b.kind) ? { action: 'make_temp_password', staffId: b.staffId, kind: b.kind as TempKind } : NONSENSE
    if (b.reset !== undefined && b.reset !== false) return NONSENSE
    return { action: 'make_temp_password', staffId: b.staffId, kind: 'new' }
  }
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
