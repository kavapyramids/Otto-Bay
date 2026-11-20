import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { createDemoStore } from './data/demoStore.ts'
import type { AppState, DataStore } from './data/store.ts'
import type { Staff } from './domain/types.ts'

/**
 * The one app-wide hook: loads AppState from the DataStore, swaps in the new state after each write,
 * remembers the demo sign-in per tab (sessionStorage, so an office tab and Eyad's tab can sit side by side)
 * and ticks a clock for countdowns. Pages only ever see the DataStore interface.
 */

const PERSON_KEY = 'groomers-bay-person'
const TICK_MS = 30_000

interface AppContextValue {
  state: AppState
  me: Staff | null
  setMe: (staffId: string | null) => void
  now: Date
  /** Runs one store write. Returns the new state, or null (and shows the error) if the store refuses it. */
  act: (write: (store: DataStore) => Promise<AppState>) => Promise<AppState | null>
  error: string | null
  clearError: () => void
}

const AppContext = createContext<AppContextValue | null>(null)

function readPerson(): string | null {
  try {
    return sessionStorage.getItem(PERSON_KEY)
  } catch {
    return null
  }
}

function writePerson(id: string | null): void {
  try {
    if (id) sessionStorage.setItem(PERSON_KEY, id)
    else sessionStorage.removeItem(PERSON_KEY)
  } catch {
    // Private mode: the pick just isn't remembered after a reload.
  }
}

export function AppProvider({ children, store = defaultStore() }: { children: ReactNode; store?: DataStore }) {
  const [state, setState] = useState<AppState | null>(null)
  const [meId, setMeId] = useState<string | null>(readPerson)
  const [now, setNow] = useState(() => new Date())
  const [error, setError] = useState<string | null>(null)
  const writing = useRef(false)

  useEffect(() => {
    store.load().then(setState, (e: unknown) => setError(String(e)))
    // Another tab on this device changed the demo data: reload it. Other devices come with Supabase in Phase 3.
    const onStorage = () => store.load().then(setState)
    const tick = setInterval(() => setNow(new Date()), TICK_MS)
    window.addEventListener('storage', onStorage)
    return () => {
      clearInterval(tick)
      window.removeEventListener('storage', onStorage)
    }
  }, [store])

  const act = useCallback(
    async (write: (store: DataStore) => Promise<AppState>) => {
      // A double tap sends one write, not two (the second would fail and show a false error).
      if (writing.current) return null
      writing.current = true
      try {
        const next = await write(store)
        setState(next)
        setNow(new Date())
        setError(null)
        return next
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e))
        return null
      } finally {
        writing.current = false
      }
    },
    [store],
  )

  const setMe = useCallback((id: string | null) => {
    writePerson(id)
    setMeId(id)
  }, [])

  if (!state) return <p role={error ? 'alert' : undefined} className="p-4 text-ink-muted">{error ?? 'Loading…'}</p>
  const me = state.staff.find((s) => s.id === meId) ?? null
  return (
    <AppContext value={{ state, me, setMe, now, act, error, clearError: () => setError(null) }}>{children}</AppContext>
  )
}

let demoStore: DataStore | undefined
function defaultStore(): DataStore {
  demoStore ??= createDemoStore()
  return demoStore
}

export function useApp(): AppContextValue {
  const value = useContext(AppContext)
  if (!value) throw new Error('useApp must be used inside AppProvider.')
  return value
}

/** Pages that need a signed-in person. The router sends everyone else to Home first. */
export function useMe(): Staff {
  const { me } = useApp()
  if (!me) throw new Error('No one is signed in.')
  return me
}
