import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { defaultBackend, type Auth, type Backend } from './data/backend.ts'
import { SavedNotRefreshed } from './data/supabaseStore.ts'
import type { AppState, DataStore } from './data/store.ts'
import { seenBy } from './domain/permissions.ts'
import type { Staff } from './domain/types.ts'
import { turnOffPush } from './lib/notify.ts'
import { setColourPaints } from './lib/paint.ts'
import { words } from './lib/words.ts'
import { BTN } from './components/buttons.ts'

/**
 * The one app-wide hook: who is signed in (demo pick or Supabase PIN login), the AppState from the DataStore
 * (loaded once someone is signed in, and reloaded when it changes elsewhere), each write's new state,
 * and a clock for countdowns. Pages only ever see the DataStore interface.
 */

const TICK_MS = 30_000
/** Signing out waits at most this long to stop pushes to this device, then signs out anyway. */
const PUSH_OFF_WAIT_MS = 3000
/** Shown when a second change is tapped before the first one has finished. */
export const BUSY_WORDS = 'Still saving the last change.'
const EMPTY: AppState = { staff: [], yards: [], sections: [], slots: [], cars: [], tasks: [], log: [], photos: [], blocks: [], goneCars: [], handovers: [], colours: [] }

interface AppContextValue {
  state: AppState
  me: Staff | null
  /** "pick" (demo: tap a name, or the sign-in screen against made-up passwords) or "pin" (real logins). */
  authKind: Auth['kind']
  signIn: Auth['signIn']
  signInList: Auth['signInList']
  changePin: Auth['changePin']
  signInWithPassword: Auth['signInWithPassword']
  firstTimeStep: Auth['firstTimeStep']
  changePassword: Auth['changePassword']
  setPinWithPassword: Auth['setPinWithPassword']
  removeMyPin: Auth['removeMyPin']
  askCode: Auth['askCode']
  codeSignIn: Auth['codeSignIn']
  askResetCode: Auth['askResetCode']
  resetPassword: Auth['resetPassword']
  emailChangeSend: Auth['emailChangeSend']
  emailChangeConfirm: Auth['emailChangeConfirm']
  signOut: () => Promise<void>
  now: Date
  /** Runs one store write. Returns the new state, or null (and shows the error) if the store refuses it. */
  act: (write: (store: DataStore) => Promise<AppState>) => Promise<AppState | null>
  /** True while a write is in flight: submit buttons disable and say "Saving…". A second write meanwhile is refused with BUSY_WORDS. */
  busy: boolean
  error: string | null
  clearError: () => void
  /** For read-only queries that aren't part of AppState: history pages, photo links. Writes go through act. */
  store: DataStore
}

const AppContext = createContext<AppContextValue | null>(null)


export function AppProvider({ children, backend = defaultBackend() }: { children: ReactNode; backend?: Backend }) {
  const { store, auth } = backend
  const [meId, setMeId] = useState<string | null | undefined>(undefined)
  // The state remembers whose sign-in it was loaded for, so a new person never sees the last person's data.
  const [loaded, setLoaded] = useState<{ forId: string; state: AppState } | null>(null)
  const state = meId && loaded?.forId === meId ? loaded.state : null
  // The map and icons draw a colour someone added with the paint it took (lib/paint.ts). Set during render, before they draw; the same input always gives the same result.
  setColourPaints(state?.colours ?? [])
  const [now, setNow] = useState(() => new Date())
  /** A write the store refused (shown as a banner). */
  const [error, setError] = useState<string | null>(null)
  /** Loading failed (shown full screen with Try again until a load works). */
  const [loadError, setLoadError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const writing = useRef(false)
  const [busy, setBusy] = useState(false)
  const reloadRef = useRef<() => void>(() => {})
  const stateRef = useRef(EMPTY)
  // Each load or write takes a number; only the newest result is applied, so a slow older reload can't undo a newer one.
  const latest = useRef(0)

  useEffect(() => auth.watch(setMeId), [auth])
  useEffect(() => {
    stateRef.current = state ?? EMPTY
  })

  useEffect(() => {
    if (!meId) return
    const reload = () => {
      const seq = ++latest.current
      store.load().then(
        (s) => {
          if (seq !== latest.current) return
          setLoaded({ forId: meId, state: s })
          setLoadError(null)
        },
        (e: unknown) => {
          if (seq === latest.current) setLoadError(words(e))
        },
      )
    }
    reloadRef.current = reload
    reload()
    // Someone else changed the data (another tab, or another device through Supabase Realtime): reload it.
    return store.subscribe(reload)
  }, [store, meId, attempt])

  useEffect(() => {
    const tick = setInterval(() => setNow(new Date()), TICK_MS)
    return () => clearInterval(tick)
  }, [])

  const act = useCallback(
    async (write: (store: DataStore) => Promise<AppState>) => {
      // A double tap sends one write, not two (the second would fail and show a false error).
      if (writing.current) {
        setError(BUSY_WORDS)
        return null
      }
      writing.current = true
      setBusy(true)
      const seq = ++latest.current
      try {
        const next = await write(store)
        if (meId && seq === latest.current) setLoaded({ forId: meId, state: next })
        setNow(new Date())
        setError(null)
        return next
      } catch (e) {
        setError(words(e))
        // The write may have gone through even though we are reporting a problem: catch the screen up.
        reloadRef.current()
        // A save whose refresh failed worked: the banner says so, and callers carry on as for success (close the
        // form, say "Sent") instead of leaving it open for a second tap that would do it twice.
        return e instanceof SavedNotRefreshed ? stateRef.current : null
      } finally {
        writing.current = false
        setBusy(false)
      }
    },
    [store, meId],
  )

  const signOut = useCallback(async () => {
    try {
      // Best effort: this device stops getting the person's alerts. Never blocks signing out.
      if (meId) await Promise.race([turnOffPush(store, meId), new Promise((done) => setTimeout(done, PUSH_OFF_WAIT_MS))])
      await auth.signOut()
      setError(null)
    } catch (e) {
      setError(words(e))
    }
  }, [auth, store, meId])

  const me = (state ?? EMPTY).staff.find((s) => s.id === meId) ?? null
  // What an admin did is for the admin only (Phase 26): the database already leaves those log rows out, and the demo
  // store has everything, so this is its gate (and a second one for Supabase). The same state object when nothing is hidden.
  const current = useMemo(() => {
    const all = state ?? EMPTY
    const log = seenBy(all.log, all.staff, me)
    return log === all.log ? all : { ...all, log }
  }, [state, me])
  if (meId && !state && loadError) {
    const retry = () => {
      setLoadError(null)
      setAttempt((a) => a + 1)
    }
    return <Stuck text={`Couldn't load Ottobay. ${loadError}`} retry={retry} signOut={signOut} />
  }
  if (meId === undefined || (meId && !state)) return <p role="status" className="p-4 text-ink-muted">Loading…</p>
  if (meId && !me) return <Stuck text="This login isn't set up as Ottobay staff." signOut={signOut} />
  return (
    <AppContext
      value={{
        state: current,
        me,
        authKind: auth.kind,
        signIn: auth.signIn,
        signInList: auth.signInList,
        changePin: auth.changePin,
        signInWithPassword: auth.signInWithPassword,
        firstTimeStep: auth.firstTimeStep,
        changePassword: auth.changePassword,
        setPinWithPassword: auth.setPinWithPassword,
        removeMyPin: auth.removeMyPin,
        askCode: auth.askCode,
        codeSignIn: auth.codeSignIn,
        askResetCode: auth.askResetCode,
        resetPassword: auth.resetPassword,
        emailChangeSend: auth.emailChangeSend,
        emailChangeConfirm: auth.emailChangeConfirm,
        signOut,
        now,
        act,
        busy,
        error,
        clearError: () => setError(null),
        store,
      }}
    >
      {children}
    </AppContext>
  )
}

/** Full-screen problem with a way out, so nobody is left on a dead "Loading…". */
function Stuck({ text, retry, signOut }: { text: string; retry?: () => void; signOut: () => Promise<void> }) {
  const btn = BTN
  return (
    <div role="alert" className="mx-auto max-w-sm space-y-3 p-4">
      <p className="font-semibold">{text}</p>
      <div className="flex flex-wrap gap-2">
        {retry && (
          <button type="button" onClick={retry} className={btn}>
            Try again
          </button>
        )}
        <button type="button" onClick={() => void signOut()} className={btn}>
          Sign out
        </button>
      </div>
    </div>
  )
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
