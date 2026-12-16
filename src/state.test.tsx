// @vitest-environment happy-dom
import { act as reactAct, cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Auth, Backend } from './data/backend.ts'
import type { AppState, DataStore } from './data/store.ts'
import { SavedNotRefreshed } from './data/supabaseStore.ts'
import { AppProvider, BUSY_WORDS, useApp } from './state.tsx'

afterEach(cleanup)

const ROSIE = { id: 'u-rosie', name: 'Rosie', role: 'sales' as const, rank: 1, shiftStatus: 'on_shift' as const, active: true }
const stateWith = (staff = [ROSIE]): AppState => ({ staff, yards: [], sections: [], slots: [], cars: [], tasks: [], log: [], photos: [], blocks: [], goneCars: [], handovers: [], colours: [] })

function fakeBackend(signedInAs: string | null, load: DataStore['load']): Backend & { signOut: ReturnType<typeof vi.fn> } {
  const signOut = vi.fn(async () => {})
  const auth: Auth = { kind: 'pin', watch: (cb) => (cb(signedInAs), () => {}), signIn: async () => {}, signInList: async () => [], changePin: async () => {}, signInWithPassword: async () => 'signed_in', firstTimeStep: async () => {}, changePassword: async () => {}, setPinWithPassword: async () => {}, removeMyPin: async () => {}, askCode: async () => 'sent', codeSignIn: async () => {}, askResetCode: async () => 'sent', resetPassword: async () => {}, emailChangeSend: async () => '', emailChangeConfirm: async () => '', signOut }
  const store = { load, subscribe: () => () => {} } as unknown as DataStore
  return { source: 'supabase', store, auth, signOut }
}

function Who() {
  const { me } = useApp()
  return <p>{me ? `Signed in as ${me.name}` : 'Nobody'}</p>
}

describe('AppProvider', () => {
  it('loads the data once someone is signed in and finds who they are', async () => {
    render(
      <AppProvider backend={fakeBackend('u-rosie', async () => stateWith())}>
        <Who />
      </AppProvider>,
    )
    expect(await screen.findByText('Signed in as Rosie')).toBeTruthy()
  })

  it('a failed first load offers Try again and Sign out instead of getting stuck', async () => {
    const load = vi.fn<DataStore['load']>().mockRejectedValueOnce(new Error('Network down')).mockResolvedValue(stateWith())
    const backend = fakeBackend('u-rosie', load)
    render(
      <AppProvider backend={backend}>
        <Who />
      </AppProvider>,
    )
    expect(await screen.findByText(/Network down/)).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Signed in as Rosie')).toBeTruthy()
    expect(screen.queryByText(/Network down/)).toBeNull()
  })

  it('a login with no staff row says so and offers Sign out', async () => {
    const backend = fakeBackend('u-stranger', async () => stateWith())
    render(
      <AppProvider backend={backend}>
        <Who />
      </AppProvider>,
    )
    expect(await screen.findByText("This login isn't set up as Ottobay staff.")).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    expect(backend.signOut).toHaveBeenCalled()
  })

  it('an older reload never overwrites a newer one', async () => {
    let resolveFirst: (s: AppState) => void = () => {}
    const load = vi
      .fn<DataStore['load']>()
      .mockReturnValueOnce(new Promise((r) => (resolveFirst = r)))
      .mockResolvedValue(stateWith([{ ...ROSIE, name: 'Rosie (new)' }]))
    let poke = () => {}
    const backend = fakeBackend('u-rosie', load)
    backend.store.subscribe = (cb) => ((poke = cb), () => {})
    render(
      <AppProvider backend={backend}>
        <Who />
      </AppProvider>,
    )
    poke() // a second, newer load starts and finishes first
    expect(await screen.findByText('Signed in as Rosie (new)')).toBeTruthy()
    resolveFirst(stateWith()) // the first, older load finishes last
    await new Promise((r) => setTimeout(r, 0))
    expect(screen.getByText('Signed in as Rosie (new)')).toBeTruthy()
  })
})

/** One button that runs the given write. */
function Probe({ write }: { write: () => Promise<AppState> }) {
  const { act, busy, error } = useApp()
  return (
    <>
      <button onClick={() => void act(write)}>{busy ? 'Saving…' : 'Go'}</button>
      <p role="alert">{error}</p>
    </>
  )
}

describe('act (Phase 11)', () => {
  it('when a write throws, the screen reloads once so it catches up with what the database really has', async () => {
    const load = vi.fn(async () => stateWith())
    render(
      <AppProvider backend={fakeBackend('u-rosie', load)}>
        <Probe write={() => Promise.reject(new Error("Saved, but the screen didn't refresh. Pull down or wait a moment."))} />
      </AppProvider>,
    )
    await userEvent.click(await screen.findByRole('button', { name: 'Go' }))
    await waitFor(() => expect(load).toHaveBeenCalledTimes(2))
    expect(screen.getByRole('alert').textContent).toContain('Saved, but the screen')
  })

  it('shows busy while a write is in flight, and a second tap says so instead of doing nothing', async () => {
    let finish: (s: AppState) => void = () => {}
    const write = vi.fn(() => new Promise<AppState>((done) => (finish = done)))
    render(
      <AppProvider backend={fakeBackend('u-rosie', async () => stateWith())}>
        <Probe write={write} />
      </AppProvider>,
    )
    await userEvent.click(await screen.findByRole('button', { name: 'Go' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Saving…' }))
    expect(write).toHaveBeenCalledOnce()
    expect(screen.getByRole('alert').textContent).toBe(BUSY_WORDS)
    await reactAct(async () => finish(stateWith()))
    expect(await screen.findByRole('button', { name: 'Go' })).toBeTruthy()
  })
})

describe('Loading screen', () => {
  it('is a status message so it is announced', async () => {
    render(
      <AppProvider backend={fakeBackend('u-rosie', () => new Promise(() => {}))}>
        <Who />
      </AppProvider>,
    )
    expect((await screen.findByRole('status')).textContent).toBe('Loading…')
  })

  it('a save whose reload failed counts as done: the caller carries on, the banner says what happened, and the screen reloads', async () => {
    const load = vi.fn(async () => stateWith())
    const after = vi.fn()
    function Caller() {
      const { act, error } = useApp()
      return (
        <>
          <button onClick={() => void act(() => Promise.reject(new SavedNotRefreshed())).then((r) => after(r))}>Send</button>
          <p role="alert">{error}</p>
        </>
      )
    }
    render(
      <AppProvider backend={fakeBackend('u-rosie', load)}>
        <Caller />
      </AppProvider>,
    )
    await userEvent.click(await screen.findByRole('button', { name: 'Send' }))
    await waitFor(() => expect(after).toHaveBeenCalledOnce())
    expect(after.mock.calls[0][0]).not.toBeNull()
    expect(screen.getByRole('alert').textContent).toContain('Saved, but the screen')
    await waitFor(() => expect(load).toHaveBeenCalledTimes(2))
  })
})
