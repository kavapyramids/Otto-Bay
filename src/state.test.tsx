// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Auth, Backend } from './data/backend.ts'
import type { AppState, DataStore } from './data/store.ts'
import { AppProvider, useApp } from './state.tsx'

afterEach(cleanup)

const ROSIE = { id: 'u-rosie', name: 'Rosie', role: 'sales' as const, rank: 1, shiftStatus: 'on_shift' as const, active: true }
const stateWith = (staff = [ROSIE]): AppState => ({ staff, yards: [], sections: [], slots: [], cars: [], tasks: [], log: [], photos: [] })

function fakeBackend(signedInAs: string | null, load: DataStore['load']): Backend & { signOut: ReturnType<typeof vi.fn> } {
  const signOut = vi.fn(async () => {})
  const auth: Auth = { kind: 'pin', watch: (cb) => (cb(signedInAs), () => {}), signIn: async () => {}, signInList: async () => [], changePin: async () => {}, forgotPin: async () => 'sent', resetPin: async () => {}, signOut }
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
    expect(await screen.findByText("This login isn't set up as Groomers Bay staff.")).toBeTruthy()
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
