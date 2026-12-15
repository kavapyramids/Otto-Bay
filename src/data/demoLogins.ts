import { PIN_TAKEN } from '../../supabase/functions/_shared/guard.ts'
import { newTempPassword, passwordProblem } from '../../supabase/functions/_shared/password.ts'
import { CODE_SHAPE, CODE_WRONG } from '../../supabase/functions/_shared/codes.ts'
import { WRONG_PASSWORD } from '../../supabase/functions/manage-staff/logic.ts'
import { canManageStaff, isAdmin, manages, newPinProblem, passwordResetProblem, pinResetProblem, tempPasswordProblem, unlockProblem, workEmailProblem } from '../domain/permissions.ts'
import type { Staff } from '../domain/types.ts'
import { expiryWords } from '../lib/time.ts'
import { DEMO_PASSWORD, STAFF } from './seed.ts'
import { TempPasswordLive, type AppState, type LogEntry, type MyProfile, type SignInWays, type TempKind, type TempPassword } from './store.ts'

/** A temporary password lasts this long, and is voided after this many wrong tries (the database's numbers). */
const TEMP_HOURS = 48
const TEMP_WRONG_LIMIT = 5
/** The demo sends no email, so an own-email code is always this one, and its reply says so. */
export const DEMO_EMAIL_CODE = '24681357'
/** An own-email code lasts this long and dies on its 3rd wrong try (public.email_change_confirm's numbers). */
const CODE_MS = 10 * 60_000
const CODE_TRIES = 3

/** A refusal with the code the real pin-sign-in function would send, so demoAuth turns it into the same words (signInError). */
export class DemoRefusal extends Error {
  code: string
  constructor(code: string, message = '') {
    super(message)
    this.code = code
  }
}

/**
 * The demo's sign-in checks, used by demoAuth (backend.ts). Each returns the staff id it signed in, or throws a DemoRefusal
 * (sign-in) or the server's words (Profile).
 */
export interface DemoLogins {
  /** Work email and password: their id, or 'first_time' for the right temporary password (nobody is signed in). */
  password(email: string, password: string): string | 'first_time'
  /** The first-time step: their own password and, if given, a PIN. Signs them in (returns their id). */
  firstTime(email: string, temporary: string, newPassword: string, newPin: string | null): string
  pin(pin: string): string
  changePassword(staffId: string, oldPassword: string, newPassword: string): void
  setPin(staffId: string, password: string, newPin: string): void
  /** Remove my PIN (Profile): the password proves who they are; same refusals and words as public.remove_my_pin. */
  removePin(staffId: string, password: string): void
  /** Own work email, step 1 (Phase 34): same refusals as public.email_change_request; returns the reply's words. */
  emailChangeSend(staffId: string, newEmail: string, password: string): string
  /** Step 2: the code (always DEMO_EMAIL_CODE here); returns the new work email. */
  emailChangeConfirm(staffId: string, code: string): string
  /** Forgot password (Phase 34): the code (always DEMO_EMAIL_CODE here) and a new password; returns their id, signed in by demoAuth. */
  resetPassword(email: string, code: string, newPassword: string): string
}

/** One person's demo secrets. A temporary password counts wrong tries, like the real one. */
interface DemoSecret {
  password?: string
  temp?: { value: string; expiresAt: number; wrong: number }
  pin?: string
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

/** What the demo store lends the logins: its state, log and checks. */
interface StoreParts {
  storage: StorageLike
  setupKey: string
  now: () => Date
  read: () => AppState
  write: (state: AppState) => AppState
  withLog: (state: AppState, staffId: string, action: LogEntry['action'], ids: { note?: string | null; targetId?: string | null }) => AppState
  actor: (state: AppState, staffId: string) => Staff
  readEmails: () => Record<string, Partial<Pick<MyProfile, 'workEmail'>>>
  setOwnEmail: (staffId: string, email: string) => void
}

const refuse = (problem: string | null): void => {
  if (problem) throw new Error(problem)
}

/**
 * The demo's passwords, PINs and Not set up book, kept apart from the rest of the demo store like the real private
 * tables, with the Staff page's credential writes. Same rules and words as the database functions.
 * ponytail: passwords and PINs live in this page's memory only (never in localStorage), so a reload forgets them: the
 * sample people keep DEMO_PASSWORD and have no PIN. Fine for a demo; the real ones are peppered hashes in Supabase.
 */
export function createDemoLogins({ storage, setupKey, now, read, write, withLog, actor, readEmails, setOwnEmail }: StoreParts) {
  const secrets = new Map<string, DemoSecret>()
  /** Pending own-email changes, in this page's memory only, like the secrets. */
  const emailChanges = new Map<string, { email: string; expiresAt: number; tries: number }>()

  /** Who is Not set up. An unreadable book (or one from before Phase 27) counts as everyone set up, the same as after a reset. */
  function readNotSetUp(): string[] {
    try {
      const book = JSON.parse(storage.getItem(setupKey) ?? 'null') as { notSetUp?: unknown } | null
      if (Array.isArray(book?.notSetUp)) return book.notSetUp.filter((id): id is string => typeof id === 'string')
    } catch {
      // Deliberate: see above.
    }
    return []
  }
  const writeNotSetUp = (ids: string[]) => storage.setItem(setupKey, JSON.stringify({ notSetUp: ids }))

  /** Sample people start with DEMO_PASSWORD until they change it (or a reset removes it); anyone added starts with nothing. */
  const secretOf = (staffId: string): DemoSecret =>
    secrets.get(staffId) ?? (STAFF.some((s) => s.id === staffId) ? { password: DEMO_PASSWORD } : {})
  const setSecret = (staffId: string, change: DemoSecret) => secrets.set(staffId, { ...secretOf(staffId), ...change })
  const liveTemp = (secret: DemoSecret) => (secret.temp && secret.temp.expiresAt > now().getTime() ? secret.temp : null)
  const workEmail = (staffId: string) => readEmails()[staffId]?.workEmail ?? null

  /** An active, non-admin login by work email (trimmed, lower case), or null: every miss gets the same reply. */
  function byEmail(email: string): Staff | null {
    const wanted = email.trim().toLowerCase()
    const id = Object.entries(readEmails()).find(([, p]) => p.workEmail === wanted)?.[0]
    return read().staff.find((s) => s.id === id && s.active && !isAdmin(s)) ?? null
  }

  /** password_sign_in: their own password, or the right live temporary one (each wrong try counts toward voiding it). */
  function checkPassword(email: string, password: string): { person: Staff; first: boolean } {
    const person = byEmail(email)
    if (!person) throw new DemoRefusal('invalid_credentials')
    const secret = secretOf(person.id)
    if (!readNotSetUp().includes(person.id)) {
      if (secret.password !== undefined && secret.password === password) return { person, first: false }
      throw new DemoRefusal('invalid_credentials')
    }
    const temp = secret.temp
    if (temp && temp.expiresAt > now().getTime() && temp.value === password) return { person, first: true }
    if (temp) setSecret(person.id, { temp: temp.wrong + 1 >= TEMP_WRONG_LIMIT ? undefined : { ...temp, wrong: temp.wrong + 1 } })
    throw new DemoRefusal('invalid_credentials')
  }

  /** A new PIN that passes the rules and is nobody else's, or the server's words. */
  function checkNewPin(staffId: string, pin: string, Refusal: (code: string, words: string) => Error): void {
    const rule = newPinProblem(pin, pin, '')
    if (rule) throw Refusal('weak_pin', rule)
    if ([...secrets].some(([id, s]) => id !== staffId && s.pin === pin)) throw Refusal('pin_taken', PIN_TAKEN)
  }

  const logins: DemoLogins = {
    password(email, password) {
      const { person, first } = checkPassword(email, password)
      return first ? 'first_time' : person.id
    },
    firstTime(email, temporary, newPassword, newPin) {
      const { person, first } = checkPassword(email, temporary)
      if (!first) throw new DemoRefusal('invalid_credentials')
      const rule = passwordProblem(newPassword, { email, temporary })
      if (rule) throw new DemoRefusal('weak_password', rule)
      if (newPin !== null) checkNewPin(person.id, newPin, (code, words) => new DemoRefusal(code, words))
      setSecret(person.id, { password: newPassword, temp: undefined, ...(newPin !== null ? { pin: newPin } : {}) })
      writeNotSetUp(readNotSetUp().filter((id) => id !== person.id))
      write(withLog(read(), person.id, 'password_set', { targetId: person.id }))
      return person.id
    },
    pin(pin) {
      const id = [...secrets].find(([, s]) => s.pin === pin)?.[0]
      if (!id || !read().staff.some((s) => s.id === id && s.active)) throw new DemoRefusal('invalid_credentials')
      return id
    },
    changePassword(staffId, oldPassword, newPassword) {
      actor(read(), staffId)
      if (secretOf(staffId).password !== oldPassword) throw new Error(WRONG_PASSWORD)
      refuse(passwordProblem(newPassword, { email: workEmail(staffId) }))
      setSecret(staffId, { password: newPassword })
    },
    setPin(staffId, password, newPin) {
      actor(read(), staffId)
      if (secretOf(staffId).password !== password) throw new Error(WRONG_PASSWORD)
      checkNewPin(staffId, newPin, (_code, words) => new Error(words))
      setSecret(staffId, { pin: newPin })
    },
    removePin(staffId, password) {
      const state = read()
      const me = actor(state, staffId)
      const secret = secretOf(staffId)
      if (isAdmin(me)) throw new Error('This login is managed by KP Enterprise.')
      if (readNotSetUp().includes(staffId) || secret.password === undefined) throw new Error('You need a password of your own before you can remove your PIN.')
      if (!workEmail(staffId)) throw new Error('You need a work email before you can remove your PIN. Ask Tracy or RJ.')
      if (secret.pin === undefined) throw new Error('You have no PIN to remove.')
      if (secret.password !== password) throw new Error(WRONG_PASSWORD)
      setSecret(staffId, { pin: undefined })
      write(withLog(state, staffId, 'pin_reset', { note: 'PIN removed', targetId: staffId }))
    },
    emailChangeSend(staffId, newEmail, password) {
      const me = actor(read(), staffId)
      if (isAdmin(me)) throw new Error('This login is managed by KP Enterprise.')
      if (readNotSetUp().includes(staffId) || secretOf(staffId).password === undefined) throw new Error('Set a password first, or ask your manager.')
      const clean = newEmail.trim().toLowerCase()
      if (!clean || workEmailProblem(clean)) throw new Error("That doesn't look like an email address.")
      if (workEmail(staffId) === clean) throw new Error("That's already your work email.")
      if (secretOf(staffId).password !== password) throw new Error(WRONG_PASSWORD)
      // A taken address gets the same reply, and nothing is stored (the real one emails that address instead).
      const taken = Object.values(readEmails()).some((p) => p.workEmail === clean)
      if (!taken) emailChanges.set(staffId, { email: clean, expiresAt: now().getTime() + CODE_MS, tries: 0 })
      return `This is the demo, so no email goes out. Your code for ${clean} is ${DEMO_EMAIL_CODE}.`
    },
    emailChangeConfirm(staffId, code) {
      const state = read()
      actor(state, staffId)
      const change = emailChanges.get(staffId)
      const live = change && change.expiresAt > now().getTime() ? change : null
      if (!live || !CODE_SHAPE.test(code) || code !== DEMO_EMAIL_CODE) {
        if (live && live.tries + 1 >= CODE_TRIES) emailChanges.delete(staffId)
        else if (live) emailChanges.set(staffId, { ...live, tries: live.tries + 1 })
        throw new Error(CODE_WRONG)
      }
      emailChanges.delete(staffId)
      if (Object.values(readEmails()).some((p) => p.workEmail === live.email)) throw new Error(CODE_WRONG)
      setOwnEmail(staffId, live.email)
      write(withLog(withLog(state, staffId, 'staff_changed', { targetId: staffId }), staffId, 'email_changed', { targetId: staffId }))
      return live.email
    },
    // ponytail: no 3-tries limit and no "ask first" in the demo; the fixed code is the whole check. The real one counts both.
    resetPassword(email, code, newPassword) {
      const person = byEmail(email)
      if (!person || !CODE_SHAPE.test(code) || code !== DEMO_EMAIL_CODE) throw new Error(CODE_WRONG)
      refuse(passwordProblem(newPassword, { email }))
      setSecret(person.id, { password: newPassword, temp: undefined })
      writeNotSetUp(readNotSetUp().filter((id) => id !== person.id))
      write(withLog(read(), person.id, 'password_reset', { targetId: person.id }))
      return person.id
    },
  }

  return {
    logins,

    /** Someone just added: Not set up until their first-time step. */
    addNotSetUp(staffId: string): void {
      writeNotSetUp([...readNotSetUp(), staffId])
    },

    /** Turning a login off voids its temporary password, as set_staff_active does (review L1). */
    voidTemp(staffId: string): void {
      setSecret(staffId, { temp: undefined })
    },

    clearPin(staffId: string, targetId: string): AppState {
      const state = read()
      const target = state.staff.find((s) => s.id === targetId)
      refuse(pinResetProblem(actor(state, staffId), target))
      if (!target || secretOf(targetId).pin === undefined) throw new Error('They have no PIN to reset.')
      if (readNotSetUp().includes(targetId)) throw new Error(`${target.name} has no password yet. Make a temporary password first.`)
      if (!workEmail(targetId)) throw new Error(`${target.name} has no work email yet. Add their work email first.`)
      setSecret(targetId, { pin: undefined })
      return write(withLog(state, staffId, 'pin_reset', { targetId }))
    },

    /** Unlock sign-in: the demo counts no wrong tries, so only the rules and the log entry, as unlock_sign_in. */
    unlockSignIn(staffId: string, targetId: string): AppState {
      const state = read()
      refuse(unlockProblem(actor(state, staffId), state.staff.find((s) => s.id === targetId)))
      return write(withLog(state, staffId, 'sign_in_unlocked', { targetId }))
    },

    hasPin(staffId: string): boolean {
      return secretOf(staffId).pin !== undefined
    },

    /** Reset password (Phase 34), as public.remove_password: their own password goes; the PIN stays. */
    removePassword(staffId: string, targetId: string): AppState {
      const state = read()
      const target = state.staff.find((s) => s.id === targetId)
      refuse(passwordResetProblem(actor(state, staffId), target))
      if (!target) throw new Error('Unknown staff member.')
      if (!workEmail(targetId)) throw new Error(`${target.name} has no work email yet. Add their work email first.`)
      if (readNotSetUp().includes(targetId) || secretOf(targetId).password === undefined) throw new Error(`${target.name} has no password of their own to reset.`)
      setSecret(targetId, { password: undefined, temp: undefined })
      writeNotSetUp([...readNotSetUp(), targetId])
      return write(withLog(state, staffId, 'password_reset', { targetId }))
    },

    makeTempPassword(staffId: string, targetId: string, kind: TempKind): TempPassword {
      const state = read()
      const target = state.staff.find((s) => s.id === targetId)
      refuse(tempPasswordProblem(actor(state, staffId), target))
      if (!target) throw new Error('Unknown staff member.')
      // Same words and order as make_temp_password in the database.
      if (!workEmail(targetId)) throw new Error(`${target.name} has no work email yet. Add their work email first.`)
      if (!readNotSetUp().includes(targetId)) throw new Error(`${target.name} has set their own password.`)
      const live = liveTemp(secretOf(targetId))
      if (kind === 'new' && live)
        throw new TempPasswordLive(`${target.name} already has a temporary password. It lasts until ${expiryWords(new Date(live.expiresAt).toISOString())}.`)
      const temporaryPassword = newTempPassword()
      const expiresAt = now().getTime() + TEMP_HOURS * 3_600_000
      setSecret(targetId, { temp: { value: temporaryPassword, expiresAt, wrong: 0 } })
      write(withLog(state, staffId, 'temp_password', { targetId }))
      return { temporaryPassword, expiresAt: new Date(expiresAt).toISOString() }
    },

    notSetUp(staffId: string): string[] {
      const state = read()
      const me = actor(state, staffId)
      if (!canManageStaff(me)) return []
      // A team manager reads only the people they manage (staff_not_set_up).
      return readNotSetUp().filter((id) => state.staff.some((s) => s.id === id && !isAdmin(s) && (me.role !== 'team_manager' || manages(me, s))))
    },

    mySignInWays(staffId: string): SignInWays {
      actor(read(), staffId)
      const secret = secretOf(staffId)
      return { hasPassword: !readNotSetUp().includes(staffId) || !!liveTemp(secret), hasPin: secret.pin !== undefined }
    },

    /** Reset demo data: every secret and the Not set up book go. */
    clear(): void {
      secrets.clear()
      storage.removeItem(setupKey)
    },
  }
}
