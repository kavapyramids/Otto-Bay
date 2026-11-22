// @vitest-environment happy-dom
import { act as reactAct, cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Auth, Backend } from './data/backend.ts'
import { STAFF } from './data/seed.ts'
import type { AppState, DataStore } from './data/store.ts'
import { AppProvider, BUSY_WORDS, useApp } from './state.tsx'

afterEach(cleanup)

const STATE: AppState = { staff: STAFF, yards: [], sections: [], slots: [], cars: [], tasks: [], log: [], photos: [] }

function backend(load: () => Promise<AppState>): Backend {
  const auth = { kind: 'pin', watch: (cb: (id: string | null) => void) => (cb('rj'), () => {}) } as unknown as Auth
  return { source: 'supabase', store: { load, subscribe: () => () => {} } as unknown as DataStore, auth }
}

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
    const load = vi.fn(async () => STATE)
    render(
      <AppProvider backend={backend(load)}>
        <Probe write={() => Promise.reject(new Error('Saved, but the screen didn\'t refresh. Pull down or wait a moment.'))} />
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
      <AppProvider backend={backend(async () => STATE)}>
        <Probe write={write} />
      </AppProvider>,
    )
    await userEvent.click(await screen.findByRole('button', { name: 'Go' }))
    const saving = await screen.findByRole('button', { name: 'Saving…' })
    await userEvent.click(saving)
    expect(write).toHaveBeenCalledOnce()
    expect(screen.getByRole('alert').textContent).toBe(BUSY_WORDS)
    await reactAct(async () => finish(STATE))
    expect(await screen.findByRole('button', { name: 'Go' })).toBeTruthy()
  })
})
