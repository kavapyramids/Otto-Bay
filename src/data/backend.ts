import { createClient } from '@supabase/supabase-js'
import type { Database } from './database.types.ts'
import { createDemoStore } from './demoStore.ts'
import type { Role } from '../domain/types.ts'
import type { DataStore } from './store.ts'
import { createSupabaseStore } from './supabaseStore.ts'

export type DataSource = 'supabase' | 'demo'

interface Env {
  VITE_DATA_SOURCE?: string
  VITE_SUPABASE_URL?: string
  VITE_SUPABASE_PUBLISHABLE_KEY?: string
}

/** VITE_DATA_SOURCE=supabase|demo. Without it: Supabase when its settings exist, else the offline demo store. */
export function pickDataSource(env: Env): DataSource {
  const asked = env.VITE_DATA_SOURCE || undefined
  const hasKeys = Boolean(env.VITE_SUPABASE_URL && env.VITE_SUPABASE_PUBLISHABLE_KEY)
  if (asked === 'demo') return 'demo'
  if (asked && asked !== 'supabase') throw new Error(`Unknown VITE_DATA_SOURCE: ${asked}`)
  if (asked === 'supabase' && !hasKeys)
    throw new Error('VITE_DATA_SOURCE=supabase needs VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY.')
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
export const TOO_MANY_TRIES = 'Too many tries. Wait a minute and try again.'

/** The words to show for a refused Supabase sign-in (or PIN change). */
export function signInError(error: { code?: string; status?: number; message: string }): string {
  if (error.code === 'invalid_credentials') return WRONG_PIN
  if (error.code === 'over_request_rate_limit' || error.status === 429) return TOO_MANY_TRIES
  if (error.code === 'user_banned') return 'This login is turned off. Ask Tracy or RJ.'
  if (error.code === 'captcha_failed') return "The robot check didn't work. Try again."
  if (error.code === 'same_password') return "That's your PIN now. Choose a different one."
  return error.message
}

/**
 * Who is signed in. "pick" is the demo's tap-your-name (per tab, sessionStorage);
 * "pin" is Supabase Auth with a 6-digit PIN, kept signed in on the device across reloads.
 */
export interface Auth {
  kind: 'pick' | 'pin'
  /** Calls back now and on every change with the signed-in staff id (or null). Returns the unsubscribe. */
  watch(onChange: (staffId: string | null) => void): () => void
  /** Active staff for the picker, before anyone signs in. */
  signInList(): Promise<SignInPerson[]>
  /**
   * personId is a SignInPerson id. Throws WRONG_PIN for a wrong PIN, TOO_MANY_TRIES when rate limited.
   * captchaToken: the Turnstile token when sign-in is protected (VITE_TURNSTILE_SITE_KEY).
   */
  signIn(personId: string, pin?: string, captchaToken?: string): Promise<void>
  /** The signed-in person changes their own PIN: the old one is checked first. Real logins only. */
  changePin(oldPin: string, newPin: string, captchaToken?: string): Promise<void>
  signOut(): Promise<void>
}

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
    async signOut() {
      write(null)
    },
  }
}

function pinAuth(db: ReturnType<typeof createClient<Database>>): Auth {
  return {
    kind: 'pin',
    watch(onChange) {
      // Fires straight away with the saved session (INITIAL_SESSION), then on every sign-in and sign-out.
      const { data } = db.auth.onAuthStateChange((_event, session) => onChange(session?.user.id ?? null))
      return () => data.subscription.unsubscribe()
    },
    async signInList() {
      const { data, error } = await db.rpc('sign_in_list')
      if (error) throw new Error(error.message)
      return data.map((p) => ({ id: p.login, name: p.name, role: p.role }))
    },
    async signIn(personId, pin = '', captchaToken) {
      const { error } = await db.auth.signInWithPassword({ email: loginEmail(personId), password: pin, options: { captchaToken } })
      if (error) throw new Error(signInError(error))
    },
    async changePin(oldPin, newPin, captchaToken) {
      const { data } = await db.auth.getUser()
      const email = data.user?.email
      if (!email) throw new Error('Sign in again, then change your PIN.')
      // Signing in again with the old PIN proves it's really them (same person, so nothing else changes).
      const check = await db.auth.signInWithPassword({ email, password: oldPin, options: { captchaToken } })
      if (check.error) throw new Error(signInError(check.error))
      const { error } = await db.auth.updateUser({ password: newPin })
      if (error) throw new Error(signInError(error))
      // Anyone else signed in as them (an old phone, a borrowed tablet) is signed out. Best effort.
      await db.auth.signOut({ scope: 'others' }).catch(() => undefined)
    },
    async signOut() {
      const { error } = await db.auth.signOut()
      if (error) throw new Error(error.message)
    },
  }
}

let backend: Backend | undefined

/** The one place the app chooses its data store and sign-in, from the build's VITE_ settings. */
export function defaultBackend(): Backend {
  if (backend) return backend
  const env = import.meta.env
  const source = pickDataSource(env)
  if (source === 'demo') {
    const store = createDemoStore()
    backend = { source, store, auth: demoAuth(store) }
  } else {
    const db = createClient<Database>(env.VITE_SUPABASE_URL!, env.VITE_SUPABASE_PUBLISHABLE_KEY!)
    backend = { source, store: createSupabaseStore(db), auth: pinAuth(db) }
  }
  return backend
}
