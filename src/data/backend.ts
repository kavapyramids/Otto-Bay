import { createClient, FunctionsHttpError } from '@supabase/supabase-js'
import type { Database } from './database.types.ts'
import { createDemoStore, DemoRefusal, type DemoLogins } from './demoStore.ts'
import type { Role } from '../domain/types.ts'
import type { DataStore } from './store.ts'
import { createSupabaseStore, functionError } from './supabaseStore.ts'
import { CODE_LENGTH, CODE_MINUTES, CODE_WRONG } from '../../supabase/functions/forgot-pin/logic.ts'
import { SOMETHING_WENT_WRONG } from '../lib/words.ts'

type DataSource = 'supabase' | 'demo'

interface Env {
  VITE_DATA_SOURCE?: string
  VITE_SUPABASE_URL?: string
  VITE_SUPABASE_PUBLISHABLE_KEY?: string
  /** Vite sets this in production builds. */
  PROD?: boolean
  /** `yes` only in the end-to-end test build (playwright.config.ts), so the demo admin works in a built bundle. */
  VITE_DEMO_ADMIN?: string
}

/** VITE_DATA_SOURCE=supabase|demo. Without it: Supabase when its settings exist, else the offline demo store. */
export function pickDataSource(env: Env): DataSource {
  const asked = env.VITE_DATA_SOURCE || undefined
  const hasKeys = Boolean(env.VITE_SUPABASE_URL && env.VITE_SUPABASE_PUBLISHABLE_KEY)
  if (asked === 'demo') return 'demo'
  if (asked && asked !== 'supabase') throw new Error(`Unknown VITE_DATA_SOURCE: ${asked}`)
  if (asked === 'supabase' && !hasKeys)
    throw new Error('VITE_DATA_SOURCE=supabase needs VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY.')
  // A real build never quietly becomes the demo: a missing setting must stop the app, not show made-up data.
  if (!hasKeys && env.PROD) throw new Error('Ottobay is missing its Supabase settings, so it will not start.')
  return hasKeys ? 'supabase' : 'demo'
}

/** The build value `same-origin` means "the address this page was opened on" (the live-like test copy proxies the API there). Anything else, including empty, is returned unchanged. */
export function apiUrl(url: string, origin: string): string {
  return url === 'same-origin' ? origin : url
}

/** One name on the sign-in picker. `id` is what signIn takes: the staff id (demo) or the login (rj, rosie2). */
export interface SignInPerson {
  id: string
  name: string
  role: Role
}

export const WRONG_PIN = "That PIN didn't match. Try again."
/** One reply for every refused email and password: never says whether the email is known. */
export const WRONG_PASSWORD_SIGN_IN = "That email and password didn't match. Try again."
export const TOO_MANY_TRIES = 'Too many tries. Wait 15 minutes, then try again.'
/** PIN-only sign-in is closed for now (too many failed PIN-only tries everywhere); work email and password still works. */
export const USE_EMAIL = 'Sign in with your work email and password for now.'
const NOT_WORKING = "Sign-in isn't working right now. Try again soon."
/** Change PIN worked, but this device couldn't get its fresh session: the old one has ended. */
const PIN_CHANGED_SIGN_IN = 'Your PIN is changed. Sign in again with your new PIN.'
/**
 * The first-time step's refusals whose words come from the server (pin-sign-in's `message`): deliberate, so they show.
 * pin_not_saved means the password was saved: the screen goes back to sign-in (PasswordSavedPinNot).
 */
const FIRST_TIME_CODES = new Set(['weak_password', 'weak_pin', 'pin_taken', 'temp_used_up', 'pin_not_saved'])

/** The first-time step saved the password but not the PIN: the person signs in with the password and sets a PIN on Profile. */
export class PasswordSavedPinNot extends Error {}

/** The words to show for a refused sign-in (the pin-sign-in function and Supabase Auth use the same codes). `wrong`: the PIN or password words. */
export function signInError(error: { code?: string; status?: number; message: string }, wrong = WRONG_PIN): string {
  if (error.code === 'invalid_credentials') return wrong
  if (error.code === 'pin_only_closed') return USE_EMAIL
  if (error.code === 'over_request_rate_limit' || error.status === 429) return TOO_MANY_TRIES
  if (error.code === 'user_banned') return 'This login is turned off. Ask Tracy or RJ.'
  if (error.code === 'captcha_failed') return "The robot check didn't work. Try again."
  return error.message
}

/** The code, status and (for the first-time step's refusals only) the words from a refused pin-sign-in call, for signInError. */
async function refusal(error: unknown): Promise<{ code?: string; status?: number; message: string }> {
  if (!(error instanceof FunctionsHttpError)) return { message: NOT_WORKING }
  const body = (await error.context.json().catch(() => null)) as { code?: unknown; message?: unknown } | null
  const code = typeof body?.code === 'string' ? body.code : undefined
  const words = code && FIRST_TIME_CODES.has(code) && typeof body?.message === 'string' ? body.message : NOT_WORKING
  return { code, status: error.context.status, message: words }
}

/** A refused first-time step as an Error: pin_not_saved becomes PasswordSavedPinNot, so the screen can go back to sign-in. */
function firstTimeError(error: { code?: string; status?: number; message: string }): Error {
  const words = signInError(error, WRONG_PASSWORD_SIGN_IN)
  return error.code === 'pin_not_saved' ? new PasswordSavedPinNot(words) : new Error(words)
}

/**
 * Who is signed in. "pick" is the demo: tap your name (per tab, sessionStorage), or the real sign-in screen against the
 * demo's made-up passwords and PINs; "pin" is Supabase Auth with a work email and password, or a staff PIN, kept signed
 * in on the device across reloads.
 */
export interface Auth {
  kind: 'pick' | 'pin'
  /** Calls back now and on every change with the signed-in staff id (or null). Returns the unsubscribe. */
  watch(onChange: (staffId: string | null) => void): () => void
  /** Active staff for the demo's picker. Real logins have no list before sign-in, so it's empty for them. */
  signInList(): Promise<SignInPerson[]>
  /**
   * who: the demo's SignInPerson id (no PIN), or null to sign in with the PIN alone (real logins and the demo's PIN view).
   * Throws WRONG_PIN for a wrong PIN, TOO_MANY_TRIES when rate limited, USE_EMAIL when PIN-only sign-in is closed.
   * captchaToken: the Turnstile token when sign-in is protected (VITE_TURNSTILE_SITE_KEY).
   */
  signIn(who: string | null, pin?: string, captchaToken?: string): Promise<void>
  /**
   * Work email and password (Phase 27). 'signed_in', or 'first_time' for the right temporary password: nobody is signed in
   * yet, and the screen asks for their own password (firstTimeStep). Throws WRONG_PASSWORD_SIGN_IN for anything else.
   */
  signInWithPassword(email: string, password: string, captchaToken?: string): Promise<'signed_in' | 'first_time'>
  /**
   * The first-time step: the temporary password again, their own new password and an optional PIN (null for none).
   * Signs them in. Throws the server's words; PasswordSavedPinNot when the password was saved but the PIN wasn't.
   */
  firstTimeStep(email: string, password: string, newPassword: string, newPin: string | null, captchaToken?: string): Promise<void>
  /** The signed-in person changes their own password: the current one is checked first. This session stays signed in. */
  changePassword(oldPassword: string, newPassword: string, captchaToken?: string): Promise<void>
  /** The signed-in person sets or changes their PIN with their password. Their other sessions end; this one is renewed. */
  setPinWithPassword(password: string, newPin: string, captchaToken?: string): Promise<void>
  /** The signed-in person removes their own PIN with their password (review fix B3). Their other sessions end; this one stays. */
  removeMyPin(password: string, captchaToken?: string): Promise<void>
  /** The signed-in person changes their own PIN with the old one: the admin only (it has no password). Real logins only. */
  changePin(oldPin: string, newPin: string, captchaToken?: string): Promise<void>
  /** A new PIN from a Forgot PIN link's token. Doesn't sign in. Throws the server's words. Real logins only. */
  resetPin(token: string, newPin: string, captchaToken?: string): Promise<void>
  /** Emails an 8-number sign-in code to a work email. Same one answer for every email. Throws for the robot check or a failure. */
  askCode(email: string, captchaToken?: string): Promise<'sent' | 'not_set_up'>
  /** Signs in with the emailed code. Throws the server's words (CODE_WRONG for a wrong or used code). */
  codeSignIn(email: string, code: string, captchaToken?: string): Promise<void>
  /**
   * Forgot password (Phase 34): emails an 8-number reset code to a work email. The same one answer for every email
   * (CODE_SENT), or 'not_set_up' until email is. Throws for the robot check or a failure. The demo always says 'sent'.
   */
  askResetCode(email: string, captchaToken?: string): Promise<'sent' | 'not_set_up'>
  /**
   * The reset code and a new password (the password rules, checked again on the server): the password is changed, the
   * PIN kept, every session ended, and this device signed in. Throws the server's words (CODE_WRONG for a wrong, used
   * or expired code, TOO_MANY_TRIES, or a password rule's words). The demo takes DEMO_EMAIL_CODE.
   */
  resetPassword(email: string, code: string, newPassword: string, captchaToken?: string): Promise<void>
  /**
   * The signed-in person's own new work email, step 1 (Phase 34): their current password, then a code goes to the new
   * address. Returns the words to show ("We sent a code to <address>.", the same when the address is taken). Throws
   * the server's words: WRONG_PASSWORD, TOO_MANY_TRIES, "Set a password first, or ask your manager.", "That's already
   * your work email.", "That doesn't look like an email address.", too many codes, no emails today, emails not set up.
   */
  emailChangeSend(newEmail: string, password: string, captchaToken?: string): Promise<string>
  /** Step 2: the code. Returns the new work email; their other sessions end, this one stays. Throws CODE_WRONG or TOO_MANY_TRIES. */
  emailChangeConfirm(code: string): Promise<string>
  signOut(): Promise<void>
}

/** The Forgot PIN link's page and emailed codes in the demo, which sends no email. */
export const NOT_IN_DEMO = "That isn't available in the demo."

/** The one answer to every code request, known email or not. */
export const CODE_SENT = `If that work email is set up, we've sent an ${CODE_LENGTH}-number code. It lasts ${CODE_MINUTES} minutes.`
/** Until the email service is set up. Says nothing about any person. */
export const CODE_NOT_SET_UP = "Sign-in codes by email aren't set up yet. Sign in with your PIN, or ask Tracy or RJ."
export { CODE_LENGTH, CODE_MINUTES, CODE_WRONG }

export interface Backend {
  source: DataSource
  store: DataStore
  auth: Auth
}

const PERSON_KEY = 'groomers-bay-person'

/** The demo store's sign-in checks turned into the words real logins get, so every screen reads the same in both. */
function demoWords(e: unknown, wrong: string): Error {
  return e instanceof DemoRefusal ? new Error(signInError({ code: e.code, message: e.message }, wrong)) : e instanceof Error ? e : new Error(NOT_WORKING)
}

function demoAuth(store: DataStore, logins: DemoLogins): Auth {
  const listeners = new Set<(id: string | null) => void>()
  const read = () => {
    try {
      return sessionStorage.getItem(PERSON_KEY)
    } catch {
      return null
    }
  }
  const write = (id: string | null) => {
    try {
      if (id) sessionStorage.setItem(PERSON_KEY, id)
      else sessionStorage.removeItem(PERSON_KEY)
    } catch {
      // Private mode: the pick just isn't remembered after a reload.
    }
    listeners.forEach((l) => l(id))
  }
  const signedIn = () => {
    const id = read()
    if (!id) throw new Error('No one is signed in.')
    return id
  }
  /** Runs a demo check, turning its refusal into the real words. */
  const demo = <T,>(check: () => T, wrong = WRONG_PIN): T => {
    try {
      return check()
    } catch (e) {
      throw demoWords(e, wrong)
    }
  }
  return {
    kind: 'pick',
    watch(onChange) {
      listeners.add(onChange)
      onChange(read())
      return () => listeners.delete(onChange)
    },
    async signInList() {
      const { staff } = await store.load()
      return staff.filter((s) => s.active).map(({ id, name, role }) => ({ id, name, role }))
    },
    // A picked name signs straight in; the PIN view (who null) checks the PIN like a real login.
    async signIn(personId, pin = '') {
      write(personId ?? demo(() => logins.pin(pin)))
    },
    async signInWithPassword(email, password) {
      const found = demo(() => logins.password(email, password), WRONG_PASSWORD_SIGN_IN)
      if (found === 'first_time') return 'first_time'
      write(found)
      return 'signed_in'
    },
    async firstTimeStep(email, password, newPassword, newPin) {
      try {
        write(logins.firstTime(email, password, newPassword, newPin))
      } catch (e) {
        throw e instanceof DemoRefusal ? firstTimeError({ code: e.code, message: e.message }) : demoWords(e, WRONG_PASSWORD_SIGN_IN)
      }
    },
    async changePassword(oldPassword, newPassword) {
      logins.changePassword(signedIn(), oldPassword, newPassword)
    },
    async setPinWithPassword(password, newPin) {
      logins.setPin(signedIn(), password, newPin)
    },
    async removeMyPin(password) {
      logins.removePin(signedIn(), password)
    },
    async changePin() {
      throw new Error('The demo has no PINs.')
    },
    async resetPin() {
      throw new Error(NOT_IN_DEMO)
    },
    async askCode() {
      throw new Error(NOT_IN_DEMO)
    },
    async codeSignIn() {
      throw new Error(NOT_IN_DEMO)
    },
    // The demo sends no email: the screen shows the fixed DEMO_EMAIL_CODE (see ForgotPassword).
    async askResetCode() {
      return 'sent'
    },
    async resetPassword(email, code, newPassword) {
      write(demo(() => logins.resetPassword(email, code, newPassword)))
    },
    async emailChangeSend(newEmail, password) {
      return logins.emailChangeSend(signedIn(), newEmail, password)
    },
    async emailChangeConfirm(code) {
      return logins.emailChangeConfirm(signedIn(), code)
    },
    async signOut() {
      write(null)
    },
  }
}

/** Real logins' sign-in. Exported for its tests only; the app gets it through defaultBackend. */
export function pinAuth(db: ReturnType<typeof createClient<Database>>): Auth {
  /** Swaps a one-time token hash from an Edge Function for a session on this device. */
  async function sessionFrom(tokenHash: string | undefined): Promise<void> {
    if (!tokenHash) throw new Error(NOT_WORKING)
    const signedIn = await db.auth.verifyOtp({ token_hash: tokenHash, type: 'magiclink' })
    if (signedIn.error) throw new Error(signInError(signedIn.error))
  }

  /**
   * Change PIN (the old PIN, or the password). manage-staff checks the robot check, the rate limit, the PIN or password,
   * and that the new PIN is nobody else's. It ends every session the person has (this one too), then hands back a one-time
   * token hash for a fresh one here.
   */
  async function changePinWith(body: Record<string, unknown>): Promise<void> {
    const { data, error } = await db.functions.invoke<{ token_hash?: string }>('manage-staff', { body })
    if (error) throw new Error(await functionError(error))
    const signedIn = data?.token_hash ? await db.auth.verifyOtp({ token_hash: data.token_hash, type: 'magiclink' }) : null
    if (!signedIn || signedIn.error) throw new Error(PIN_CHANGED_SIGN_IN)
  }

  return {
    kind: 'pin',
    watch(onChange) {
      // Fires straight away with the saved session (INITIAL_SESSION), then on every sign-in and sign-out.
      const { data } = db.auth.onAuthStateChange((_event, session) => onChange(session?.user.id ?? null))
      return () => data.subscription.unsubscribe()
    },
    async signInList() {
      return []
    },
    async signIn(email, pin = '', captchaToken) {
      // The pin-sign-in Edge Function finds the login and hands back a one-time token hash, swapped here for a session.
      const body = { pin, captchaToken, ...(email ? { email } : {}) }
      const { data, error } = await db.functions.invoke<{ token_hash?: string }>('pin-sign-in', { body })
      if (error) throw new Error(signInError(await refusal(error)))
      await sessionFrom(data?.token_hash)
    },
    async signInWithPassword(email, password, captchaToken) {
      const { data, error } = await db.functions.invoke<{ token_hash?: string; first_time?: boolean }>('pin-sign-in', { body: { email, password, captchaToken } })
      if (error) throw new Error(signInError(await refusal(error), WRONG_PASSWORD_SIGN_IN))
      if (data?.first_time === true) return 'first_time'
      await sessionFrom(data?.token_hash)
      return 'signed_in'
    },
    async firstTimeStep(email, password, newPassword, newPin, captchaToken) {
      // pin-sign-in reads a missing newPin as "no PIN".
      const body = { email, password, newPassword, ...(newPin ? { newPin } : {}), captchaToken }
      const { data, error } = await db.functions.invoke<{ token_hash?: string }>('pin-sign-in', { body })
      if (error) throw firstTimeError(await refusal(error))
      await sessionFrom(data?.token_hash)
    },
    async changePassword(oldPassword, newPassword, captchaToken) {
      // manage-staff checks the robot check, the per-login tries and the current password; this session stays.
      const { error } = await db.functions.invoke('manage-staff', { body: { action: 'change_password', oldPassword, newPassword, captchaToken } })
      if (error) throw new Error(await functionError(error))
    },
    async setPinWithPassword(password, newPin, captchaToken) {
      await changePinWith({ action: 'change_pin', password, newPin, captchaToken })
    },
    async removeMyPin(password, captchaToken) {
      // manage-staff checks the robot check, the per-login tries and the password, then ends the other sessions only.
      const { error } = await db.functions.invoke('manage-staff', { body: { action: 'remove_my_pin', password, captchaToken } })
      if (error) throw new Error(await functionError(error))
    },
    async changePin(oldPin, newPin, captchaToken) {
      await changePinWith({ action: 'change_pin', oldPin, newPin, captchaToken })
    },
    async resetPin(token, newPin, captchaToken) {
      const { error } = await db.functions.invoke('forgot-pin', { body: { action: 'reset', token, newPin, captchaToken } })
      if (error) throw new Error(await functionError(error))
    },
    async askCode(email, captchaToken) {
      const { data, error } = await db.functions.invoke<{ status?: string }>('forgot-pin', { body: { action: 'send_code', email, captchaToken } })
      if (error) throw new Error(await functionError(error))
      return data?.status === 'not_set_up' ? 'not_set_up' : 'sent'
    },
    async codeSignIn(email, code, captchaToken) {
      const { data, error } = await db.functions.invoke<{ token_hash?: string }>('forgot-pin', { body: { action: 'code_sign_in', email, code, captchaToken } })
      if (error) throw new Error(await functionError(error))
      await sessionFrom(data?.token_hash)
    },
    async askResetCode(email, captchaToken) {
      const { data, error } = await db.functions.invoke<{ status?: string }>('forgot-pin', { body: { action: 'send_reset_code', email, captchaToken } })
      if (error) throw new Error(await functionError(error))
      return data?.status === 'not_set_up' ? 'not_set_up' : 'sent'
    },
    async resetPassword(email, code, newPassword, captchaToken) {
      const { data, error } = await db.functions.invoke<{ token_hash?: string }>('forgot-pin', { body: { action: 'reset_password', email, code, newPassword, captchaToken } })
      if (error) throw new Error(await functionError(error))
      await sessionFrom(data?.token_hash)
    },
    async emailChangeSend(newEmail, password, captchaToken) {
      const { data, error } = await db.functions.invoke<{ message?: string }>('manage-staff', { body: { action: 'email_change_send', newEmail, password, captchaToken } })
      if (error) throw new Error(await functionError(error))
      if (typeof data?.message !== 'string') throw new Error(SOMETHING_WENT_WRONG)
      return data.message
    },
    async emailChangeConfirm(code) {
      const { data, error } = await db.functions.invoke<{ email?: string }>('manage-staff', { body: { action: 'email_change_confirm', code } })
      if (error) throw new Error(await functionError(error))
      if (typeof data?.email !== 'string') throw new Error(SOMETHING_WENT_WRONG)
      return data.email
    },
    async signOut() {
      const { error } = await db.auth.signOut()
      if (error) throw new Error(error.message)
    },
  }
}

/**
 * `?admin` on the first page load adds the demo admin, for looking at the admin screens. Never in a production build,
 * except the end-to-end test build, which sets VITE_DEMO_ADMIN=yes (and only the demo store reads this).
 */
export const demoAdmin = (env: Env, search: string): boolean =>
  (!env.PROD || env.VITE_DEMO_ADMIN === 'yes') && new URLSearchParams(search).has('admin')

/** `?mia` on the first page load adds the demo's used-car manager (Phase 34), under the same rule as ?admin. */
export const demoMia = (env: Env, search: string): boolean =>
  (!env.PROD || env.VITE_DEMO_ADMIN === 'yes') && new URLSearchParams(search).has('mia')

let backend: Backend | undefined

/** The one place the app chooses its data store and sign-in, from the build's VITE_ settings. */
export function defaultBackend(): Backend {
  if (backend) return backend
  const env = import.meta.env
  const source = pickDataSource(env)
  if (source === 'demo') {
    // The demo store only: the Supabase store below has no such switch.
    const store = createDemoStore(localStorage, () => new Date(), { admin: demoAdmin(env, location.search), mia: demoMia(env, location.search) })
    backend = { source, store, auth: demoAuth(store, store.logins) }
  } else {
    const db = createClient<Database>(apiUrl(env.VITE_SUPABASE_URL!, location.origin), env.VITE_SUPABASE_PUBLISHABLE_KEY!)
    backend = { source, store: createSupabaseStore(db), auth: pinAuth(db) }
  }
  return backend
}
