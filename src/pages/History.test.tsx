// @vitest-environment happy-dom
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Auth, Backend } from '../data/backend.ts'
import { CARS, STAFF } from '../data/seed.ts'
import type { AppState, DataStore, LogEntry } from '../data/store.ts'
import { ADMIN } from '../domain/fixtures.ts'
import { HISTORY_PAGE, type HistoryRow } from '../domain/history.ts'
import type { LayoutChange, LayoutSnapshot } from '../domain/layoutHistory.ts'
import { AppProvider } from '../state.tsx'
import History from './History.tsx'

afterEach(() => {
  cleanup()
  localStorage.clear()
})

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
  const state: AppState = { staff, yards: [], sections: [], slots: [], cars: cars ? CARS : [], tasks: [], log, photos: [], blocks: [], goneCars: [], handovers: [], colours: [] }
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

describe('Layout changes on History (Phase 28)', () => {
  const loadHistory = async () => ({ rows: [row(1)], more: false })
  const snap = (yard: string, sections: LayoutSnapshot['sections'] = []): LayoutSnapshot => ({ yard, sections, bays: {} })
  const change = (id: number, who = 'Tracy'): LayoutChange => ({
    id,
    at: '2026-12-04T02:00:00Z',
    who,
    yardId: 'moorhouse',
    before: snap('Moorhouse'),
    after: snap('Moorhouse', [{ id: 's1', name: 'Left fence', letter: 'L', rows: 1, perRow: 3, facing: 'left', x: 0, y: 0 }]),
  })
  const open = () => userEvent.click(screen.getByText('Layout changes'))

  it('every role sees it folded, and asks for nothing until it is opened', async () => {
    for (const who of ['rosie', 'eyad', 'tracy', 'rj']) {
      const layoutHistory = vi.fn(async () => ({ rows: [change(2)], more: false }))
      setup(who, { loadHistory, layoutHistory } as never)
      await screen.findByRole('article')
      expect(screen.getByRole('heading', { name: 'Layout changes' })).toBeTruthy()
      expect(layoutHistory).not.toHaveBeenCalled()
      await open()
      const list = await screen.findByRole('list', { name: 'Layout changes' })
      expect(layoutHistory).toHaveBeenCalledWith(who, undefined)
      expect(list.textContent).toContain('Tracy in Moorhouse')
      expect(list.textContent).toContain('Added Left fence, 1 row of 3 bays.')
      cleanup()
      localStorage.clear()
    }
  })

  it('says there are none yet, in plain words', async () => {
    setup('eyad', { loadHistory, layoutHistory: async () => ({ rows: [], more: false }) } as never)
    await screen.findByRole('article')
    await open()
    expect(await screen.findByText('No layout changes yet.')).toBeTruthy()
  })

  it('"Show more" asks for the entries before the last one shown, and never lists one twice', async () => {
    const layoutHistory = vi.fn(async (_who: string, before?: number) => (before === undefined ? { rows: [change(5), change(4)], more: true } : { rows: [change(4), change(3, 'Eyad')], more: false }))
    setup('rosie', { loadHistory, layoutHistory } as never)
    await screen.findByRole('article')
    await open()
    await userEvent.click(await screen.findByRole('button', { name: 'Show more' }))
    await waitFor(() => expect(within(screen.getByRole('list', { name: 'Layout changes' })).getAllByRole('listitem', { hidden: false }).filter((li) => li.textContent?.includes(' in Moorhouse'))).toHaveLength(3))
    expect(layoutHistory).toHaveBeenLastCalledWith('rosie', 4)
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull()
  })

  it('a failed load says so, and Try again loads it', async () => {
    let calls = 0
    const layoutHistory = async () => (++calls === 1 ? Promise.reject(new TypeError('Failed to fetch')) : { rows: [change(2)], more: false })
    setup('eyad', { loadHistory, layoutHistory } as never)
    await screen.findByRole('article')
    await open()
    expect((await screen.findByRole('alert')).textContent).toBe("The layout changes couldn't load. Couldn't reach Ottobay. Check your connection and try again.")
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('list', { name: 'Layout changes' })).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('shows Loading while it loads', async () => {
    setup('eyad', { loadHistory, layoutHistory: () => new Promise(() => {}) } as never)
    await screen.findByRole('article')
    await open()
    expect((await screen.findByRole('status')).textContent).toBe('Loading…')
  })

  it('keeps one status element mounted, so the Loading… put into it is announced, and empties it once loaded', async () => {
    let done: (page: { rows: never[]; more: boolean }) => void = () => {}
    const layoutHistory = () => new Promise<{ rows: never[]; more: boolean }>((resolve) => (done = resolve))
    setup('eyad', { loadHistory, layoutHistory } as never)
    await screen.findByRole('article')
    const status = screen.getByRole('status')
    expect(status.textContent).toBe('')
    await open()
    expect(status.textContent).toBe('Loading…')
    act(() => done({ rows: [], more: false }))
    expect(await screen.findByText('No layout changes yet.')).toBeTruthy()
    expect(screen.getByRole('status')).toBe(status)
    expect(status.textContent).toBe('')
  })
})
