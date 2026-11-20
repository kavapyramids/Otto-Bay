import { createClient } from '@supabase/supabase-js'
import type { Database } from './database.types.ts'
import { createDemoStore } from './demoStore.ts'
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

/**
 * Who is signed in. "pick" is the demo's tap-your-name (per tab, sessionStorage);
 * "pin" is Supabase Auth with a 6-digit PIN, kept signed in on the device across reloads.
 */
export interface Auth {
  kind: 'pick' | 'pin'
  /** Calls back now and on every change with the signed-in staff id (or null). Returns the unsubscribe. */
  watch(onChange: (staffId: string | null) => void): () => void
  /** personId is the seed id (rosie, rj, ...). Throws "That PIN didn't match. Try again." for a wrong PIN. */
  signIn(personId: string, pin?: string): Promise<void>
  signOut(): Promise<void>
}

export interface Backend {
  source: DataSource
  store: DataStore
  auth: Auth
}

const PERSON_KEY = 'groomers-bay-person'

function demoAuth(): Auth {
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
    async signIn(personId) {
      write(personId)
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
    async signIn(personId, pin = '') {
      const { error } = await db.auth.signInWithPassword({ email: loginEmail(personId), password: pin })
      if (error?.code === 'invalid_credentials') throw new Error("That PIN didn't match. Try again.")
      if (error) throw new Error(error.message)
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
    backend = { source, store: createDemoStore(), auth: demoAuth() }
  } else {
    const db = createClient<Database>(env.VITE_SUPABASE_URL!, env.VITE_SUPABASE_PUBLISHABLE_KEY!)
    backend = { source, store: createSupabaseStore(db), auth: pinAuth(db) }
  }
  return backend
}
