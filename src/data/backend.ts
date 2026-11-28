import { createClient, FunctionsHttpError } from '@supabase/supabase-js'
import type { Database } from './database.types.ts'
import { createDemoStore } from './demoStore.ts'
import type { Role } from '../domain/types.ts'
import type { DataStore } from './store.ts'
import { createSupabaseStore, functionError } from './supabaseStore.ts'
import { CODE_LENGTH, CODE_MINUTES, CODE_WRONG } from '../../supabase/functions/forgot-pin/logic.ts'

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

/** Each person's login is a placeholder on the reserved .test domain, so no real email is ever sent. */
export const loginEmail = (personId: string) => `${personId}@groomersbay.test`

/** One name on the sign-in picker. `id` is what signIn takes: the staff id (demo) or the login (rj, rosie2). */
export interface SignInPerson {
  id: string
  name: string
  role: Role
}

export const WRONG_PIN = "That PIN didn't match. Try again."
export const TOO_MANY_TRIES = 'Too many tries. Wait 15 minutes, then try again.'
/** PIN-only sign-in is closed for now (too many failed PIN-only tries everywhere); work email and PIN still works. */
export const USE_EMAIL = 'Sign in with your work email and PIN for now.'
const NOT_WORKING = "Sign-in isn't working right now. Try again soon."
/** Change PIN worked, but this device couldn't get its fresh session: the old one has ended. */
const PIN_CHANGED_SIGN_IN = 'Your PIN is changed. Sign in again with your new PIN.'

/** The words to show for a refused sign-in (the pin-sign-in function and Supabase Auth use the same codes). */
export function signInError(error: { code?: string; status?: number; message: string }): string {
  if (error.code === 'invalid_credentials') return WRONG_PIN
  if (error.code === 'pin_only_closed') return USE_EMAIL
  if (error.code === 'over_request_rate_limit' || error.status === 429) return TOO_MANY_TRIES
  if (error.code === 'user_banned') return 'This login is turned off. Ask Tracy or RJ.'
  if (error.code === 'captcha_failed') return "The robot check didn't work. Try again."
  return error.message
}

/** The code and status from a refused pin-sign-in call, for signInError. */
async function refusal(error: unknown): Promise<{ code?: string; status?: number; message: string }> {
  if (!(error instanceof FunctionsHttpError)) return { message: NOT_WORKING }
  const body: unknown = await error.context.json().catch(() => null)
  const code = (body as { code?: unknown } | null)?.code
  return { code: typeof code === 'string' ? code : undefined, status: error.context.status, message: NOT_WORKING }
}

/**
 * Who is signed in. "pick" is the demo's tap-your-name (per tab, sessionStorage);
 * "pin" is Supabase Auth with a staff PIN alone, or a work email and PIN, kept signed in on the device across reloads.
 */
export interface Auth {
  kind: 'pick' | 'pin'
  /** Calls back now and on every change with the signed-in staff id (or null). Returns the unsubscribe. */
  watch(onChange: (staffId: string | null) => void): () => void
  /** Active staff for the demo's picker. Real logins have no list before sign-in, so it's empty for them. */
  signInList(): Promise<SignInPerson[]>
  /**
   * who: the demo's SignInPerson id; for real logins, a work email, or null to sign in with the PIN alone.
   * Throws WRONG_PIN for a wrong PIN (or unknown email), TOO_MANY_TRIES when rate limited.
   * captchaToken: the Turnstile token when sign-in is protected (VITE_TURNSTILE_SITE_KEY).
   */
  signIn(who: string | null, pin?: string, captchaToken?: string): Promise<void>
  /** The signed-in person changes their own PIN: the old one is checked first. Real logins only. */
  changePin(oldPin: string, newPin: string, captchaToken?: string): Promise<void>
  /**
   * Forgot PIN: asks for a reset link to a work email. 'sent' is the one answer for every email, known or not, and when
   * rate limited; 'not_set_up' until email is set up. Throws only for the robot check or a failure. Real logins only.
   */
  forgotPin(email: string, captchaToken?: string): Promise<'sent' | 'not_set_up'>
  /** A new PIN from a Forgot PIN link's token. Doesn't sign in. Throws the server's words. Real logins only. */
  resetPin(token: string, newPin: string, captchaToken?: string): Promise<void>
  /** Emails an 8-number sign-in code to a work email. Same one answer for every email. Throws for the robot check or a failure. */
  askCode(email: string, captchaToken?: string): Promise<'sent' | 'not_set_up'>
  /** Signs in with the emailed code. Throws the server's words (CODE_WRONG for a wrong or used code). */
  codeSignIn(email: string, code: string, captchaToken?: string): Promise<void>
  signOut(): Promise<void>
}

/** Forgot PIN and its reset page in the demo, which has no PINs. */
export const NOT_IN_DEMO = "PIN resets aren't available in the demo."
/** The one answer to every Forgot PIN request, known email or not, so nobody learns who has a work email. */
export const LINK_SENT = "If that work email is set up, we've sent a link. It lasts 30 minutes."
/** Until Karlos sets up the email service. Says nothing about any person. */
export const RESET_NOT_SET_UP = "PIN reset by email isn't set up yet. Ask Tracy or RJ to reset your PIN."

/** The one answer to every code request, known email or not. */
export const CODE_SENT = `If that work email is set up, we've sent an ${CODE_LENGTH}-number code. It lasts ${CODE_MINUTES} minutes.`
/** Until the email service is set up. Says nothing about any person. */
export const CODE_NOT_SET_UP = "Sign-in codes by email aren't set up yet. Sign in with your PIN, or ask Tracy or RJ."
export { CODE_LENGTH, CODE_WRONG }

export interface Backend {
  source: DataSource
  store: DataStore
  auth: Auth
}

const PERSON_KEY = 'groomers-bay-person'

function demoAuth(store: DataStore): Auth {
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
    async signIn(personId) {
      write(personId)
    },
    async changePin() {
      throw new Error('The demo has no PINs.')
    },
    async forgotPin() {
      throw new Error(NOT_IN_DEMO)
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
    async signOut() {
      write(null)
    },
  }
}

/** Real logins' sign-in. Exported for its tests only; the app gets it through defaultBackend. */
export function pinAuth(db: ReturnType<typeof createClient<Database>>): Auth {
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
      if (!data?.token_hash) throw new Error(NOT_WORKING)
      const signedIn = await db.auth.verifyOtp({ token_hash: data.token_hash, type: 'magiclink' })
      if (signedIn.error) throw new Error(signInError(signedIn.error))
    },
    async changePin(oldPin, newPin, captchaToken) {
      // manage-staff checks the robot check, the rate limit, the PIN now, and that the new one is nobody else's. It
      // ends every session the person has (this one too), then hands back a one-time token hash for a fresh one here.
      const body = { action: 'change_pin', oldPin, newPin, captchaToken }
      const { data, error } = await db.functions.invoke<{ token_hash?: string }>('manage-staff', { body })
      if (error) throw new Error(await functionError(error))
      const signedIn = data?.token_hash ? await db.auth.verifyOtp({ token_hash: data.token_hash, type: 'magiclink' }) : null
      if (!signedIn || signedIn.error) throw new Error(PIN_CHANGED_SIGN_IN)
    },
    async forgotPin(email, captchaToken) {
      const { data, error } = await db.functions.invoke<{ status?: string }>('forgot-pin', { body: { action: 'request', email, captchaToken } })
      if (error) throw new Error(await functionError(error))
      return data?.status === 'not_set_up' ? 'not_set_up' : 'sent'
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
      if (!data?.token_hash) throw new Error(NOT_WORKING)
      const signedIn = await db.auth.verifyOtp({ token_hash: data.token_hash, type: 'magiclink' })
      if (signedIn.error) throw new Error(signInError(signedIn.error))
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

let backend: Backend | undefined

/** The one place the app chooses its data store and sign-in, from the build's VITE_ settings. */
export function defaultBackend(): Backend {
  if (backend) return backend
  const env = import.meta.env
  const source = pickDataSource(env)
  if (source === 'demo') {
    // The demo store only: the Supabase store below has no such switch.
    const store = createDemoStore(localStorage, () => new Date(), { admin: demoAdmin(env, location.search) })
    backend = { source, store, auth: demoAuth(store) }
  } else {
    const db = createClient<Database>(env.VITE_SUPABASE_URL!, env.VITE_SUPABASE_PUBLISHABLE_KEY!)
    backend = { source, store: createSupabaseStore(db), auth: pinAuth(db) }
  }
  return backend
}
