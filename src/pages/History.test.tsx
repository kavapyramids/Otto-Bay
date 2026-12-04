// @vitest-environment happy-dom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Auth, Backend } from '../data/backend.ts'
import { CARS, STAFF } from '../data/seed.ts'
import type { AppState, DataStore, LogEntry } from '../data/store.ts'
import { ADMIN } from '../domain/fixtures.ts'
import { HISTORY_PAGE, type HistoryRow } from '../domain/history.ts'
import { AppProvider } from '../state.tsx'
import History from './History.tsx'

afterEach(cleanup)

const row = (n: number): HistoryRow => ({
  id: `job-${n}`,
  kind: 'done',
  at: '2026-11-20T01:00:00Z',
  type: 'Groom car',
  rego: `GBA${100 + n}`,
  askedBy: 'rosie',
  groomer: 'eyad',
  flagged: false,
  details: '',
  note: null,
})

function setup(who: string, store: Partial<DataStore>, cars = false, url = '/history', staff = STAFF, log: LogEntry[] = []) {
  const state: AppState = { staff, yards: [], sections: [], slots: [], cars: cars ? CARS : [], tasks: [], log, photos: [] }
  const full = { load: async () => state, subscribe: () => () => {}, ...store } as unknown as DataStore
  const auth = { kind: 'pin', watch: (cb: (id: string | null) => void) => (cb(who), () => {}) } as unknown as Auth
  const backend: Backend = { source: 'supabase', store: full, auth }
  render(
    <AppProvider backend={backend}>
      <MemoryRouter initialEntries={[url]}>
        <History />
      </MemoryRouter>
    </AppProvider>,
  )
}

describe('History (Phase 11)', () => {
  it('"Show older jobs" never lists the same job twice when a new job shifted the pages along', async () => {
    const first = Array.from({ length: HISTORY_PAGE }, (_, i) => row(i))
    // The next page repeats the last row of the first one (a job was logged in between), then adds a new one.
    const second = [row(HISTORY_PAGE - 1), row(HISTORY_PAGE)]
    const loadHistory = vi.fn(async (_q: unknown, page: number) => (page === 0 ? { rows: first, more: true } : { rows: second, more: false }))
    setup('rj', { loadHistory } as never)
    await userEvent.click(await screen.findByRole('button', { name: 'Show older jobs' }))
    await waitFor(() => expect(within(screen.getByRole('list', { name: 'Past jobs' })).getAllByRole('article')).toHaveLength(HISTORY_PAGE + 1))
  })

  it('only Tracy and RJ get the CSV button', async () => {
    const loadHistory = async () => ({ rows: [row(1)], more: false })
    setup('rj', { loadHistory } as never)
    expect(await screen.findByRole('button', { name: 'Download CSV' })).toBeTruthy()
    cleanup()
    setup('eyad', { loadHistory } as never)
    await screen.findByRole('article')
    expect(screen.queryByRole('button', { name: 'Download CSV' })).toBeNull()
  })

  it('a failed CSV says it couldn\'t download, in plain words', async () => {
    let calls = 0
    const loadHistory = async () => (++calls === 1 ? { rows: [row(1)], more: false } : Promise.reject(new TypeError('Failed to fetch')))
    setup('rj', { loadHistory } as never)
    await userEvent.click(await screen.findByRole('button', { name: 'Download CSV' }))
    expect((await screen.findByText(/couldn't download/)).textContent).toBe("The CSV couldn't download. Couldn't reach Ottobay. Check your connection and try again.")
  })

  it("a car's history that fails to load says so, rather than showing an empty list", async () => {
    const rego = CARS[0].rego
    const loadHistory = async () => ({ rows: [], more: false })
    setup('rj', { loadHistory, carStatusLog: async () => Promise.reject(new Error('x')) } as never, true, `/history?rego=${rego}`)
    expect(await screen.findByText("This car's changes couldn't load. Try again in a moment.")).toBeTruthy()
  })

  it('the Loading… line is a status message so it is announced', async () => {
    setup('rj', { loadHistory: () => new Promise(() => {}) } as never)
    expect((await screen.findByRole('status')).textContent).toBe('Loading…')
  })
})

describe('History filters and the KP admin (Phase 13)', () => {
  const loadHistory = async () => ({ rows: [row(1)], more: false })
  const names = () => screen.getAllByRole('option').map((o) => o.textContent)

  it('leave the admin out for a manager', async () => {
    setup('tracy', { loadHistory } as never, false, '/history', [...STAFF, ADMIN])
    await screen.findByRole('article')
    expect(names().some((n) => n?.includes('Karlos'))).toBe(false)
  })

  it('show the admin to an admin', async () => {
    setup(ADMIN.id, { loadHistory } as never, false, '/history', [...STAFF, ADMIN])
    await screen.findByRole('article')
    expect(names().some((n) => n?.includes('Karlos'))).toBe(true)
  })
})

describe('Sign-in changes on History (review fix C3)', () => {
  const log: LogEntry[] = [
    { at: '2026-12-04T01:00:00Z', staffId: 'rj', action: 'temp_password', taskId: null, rego: null, note: 'Password reset', targetId: 'rosie' },
    { at: '2026-12-04T02:00:00Z', staffId: 'rosie', action: 'finished', taskId: null, rego: null, note: null },
  ]
  const loadHistory = async () => ({ rows: [row(1)], more: false })

  it('general managers and the admin see them, in plain words with who and when (Karlos, 4 Dec 2026)', async () => {
    for (const who of ['rj', ADMIN.id]) {
      setup(who, { loadHistory } as never, false, '/history', [...STAFF, ADMIN], log)
      await userEvent.click(await screen.findByText(/^Sign-in changes, last 7 days/))
      const list = await screen.findByRole('list', { name: 'Sign-in changes' })
      expect(within(list).getAllByRole('listitem').map((li) => li.textContent)).toEqual(["Fri 4 Dec 2026, 2:00 pm RJ reset Rosie's password"])
      cleanup()
    }
  })

  it('nobody else does, a branch manager included', async () => {
    for (const who of ['tracy', 'rosie', 'eyad']) {
      setup(who, { loadHistory } as never, false, '/history', STAFF, log)
      await screen.findByRole('article')
      expect(screen.queryByText(/Sign-in changes/)).toBeNull()
      cleanup()
    }
  })
})
