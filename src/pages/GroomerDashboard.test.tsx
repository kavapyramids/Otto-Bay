// @vitest-environment happy-dom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Auth, Backend } from '../data/backend.ts'
import { STAFF } from '../data/seed.ts'
import type { AppState, DataStore } from '../data/store.ts'
import { ADMIN, makeTask } from '../domain/fixtures.ts'
import { AppProvider } from '../state.tsx'
import GroomerDashboard from './GroomerDashboard.tsx'

// happy-dom has no canvas: the shrinker just hands the file back.
vi.mock('../lib/photos.ts', () => ({ shrinkPhoto: async (f: Blob) => f }))

afterEach(cleanup)

const working = makeTask({ id: 'job', type: 'Groom car', rego: 'GBA101', status: 'in_progress', assignedTo: 'eyad' })
const BEFORE: AppState = { staff: STAFF, yards: [], sections: [], slots: [], cars: [], tasks: [working], log: [], photos: [], blocks: [], goneCars: [], handovers: [], colours: [] }
const AFTER: AppState = { ...BEFORE, tasks: [{ ...working, status: 'done', finishedAt: new Date().toISOString() }] }

describe('finishing with photos (Phase 11, H5)', () => {
  it('keeps the dialog on Retry photos when an upload fails, and retries only the photo that did not go', async () => {
    let finished = false
    const finishTask = vi.fn(async () => ((finished = true), AFTER))
    const sent: string[] = []
    let failSecond = true
    const addTaskPhotos = vi.fn(async (_s: string, _t: string, photos: Blob[]) => {
      const name = (photos[0] as File).name
      if (name === 'b.jpg' && failSecond) throw new Error('Something went wrong. Try again.')
      sent.push(name)
      return AFTER
    })
    const store = { load: async () => (finished ? AFTER : BEFORE), subscribe: () => () => {}, finishTask, addTaskPhotos } as unknown as DataStore
    const auth = { kind: 'pin', watch: (cb: (id: string | null) => void) => (cb('eyad'), () => {}) } as unknown as Auth
    const backend: Backend = { source: 'supabase', store, auth }
    render(
      <AppProvider backend={backend}>
        <MemoryRouter>
          <GroomerDashboard />
        </MemoryRouter>
      </AppProvider>,
    )
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Finish' }))
    const jpeg = (name: string) => new File(['x'], name, { type: 'image/jpeg' })
    await user.upload(screen.getByLabelText('Choose from gallery'), [jpeg('a.jpg'), jpeg('b.jpg')])
    await user.click(screen.getByRole('button', { name: 'Done' }))

    expect(await screen.findByText("The job is finished, but 1 photo didn't upload.")).toBeTruthy()
    expect(finishTask).toHaveBeenCalledOnce()
    expect(sent).toEqual(['a.jpg'])

    failSecond = false
    await user.click(screen.getByRole('button', { name: 'Retry photos' }))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Retry photos' })).toBeNull())
    expect(sent).toEqual(['a.jpg', 'b.jpg'])
    expect(finishTask).toHaveBeenCalledOnce()
  })
})

describe('Your day for the admin (Phase 13)', () => {
  it("shows the admin's own average job time, though it has no groomer row", async () => {
    const finishedAt = new Date()
    const startedAt = new Date(finishedAt.getTime() - 20 * 60_000)
    const job = makeTask({ id: 'kp-job', status: 'done', assignedTo: ADMIN.id, startedAt: startedAt.toISOString(), finishedAt: finishedAt.toISOString() })
    const state: AppState = { ...BEFORE, staff: [...STAFF, ADMIN], tasks: [job] }
    const store = { load: async () => state, subscribe: () => () => {} } as unknown as DataStore
    const auth = { kind: 'pin', watch: (cb: (id: string | null) => void) => (cb(ADMIN.id), () => {}) } as unknown as Auth
    render(
      <AppProvider backend={{ source: 'supabase', store, auth }}>
        <MemoryRouter>
          <GroomerDashboard />
        </MemoryRouter>
      </AppProvider>,
    )
    expect((await screen.findAllByText('Average job 20 min')).length).toBeGreaterThan(0)
    expect(screen.getAllByRole('img', { name: '1 of 1 jobs done today' }).length).toBeGreaterThan(0)
  })
})

describe('the Now card (Phase 32)', () => {
  const renderAs = (state: AppState) => {
    const store = { load: async () => state, subscribe: () => () => {} } as unknown as DataStore
    const auth = { kind: 'pin', watch: (cb: (id: string | null) => void) => (cb('eyad'), () => {}) } as unknown as Auth
    render(
      <AppProvider backend={{ source: 'supabase', store, auth }}>
        <MemoryRouter>
          <GroomerDashboard />
        </MemoryRouter>
      </AppProvider>,
    )
  }

  it('a job on the go is the dark panel: the rego, how long they have been on it, Finish and Can\'t finish buttons', async () => {
    const startedAt = new Date(Date.now() - 25 * 60_000).toISOString()
    renderAs({ ...BEFORE, tasks: [{ ...working, startedAt, details: 'Tyres and glass too.' }] })
    const now = await screen.findByRole('region', { name: 'Now' })
    const card = within(now).getByRole('article', { name: 'Groom car GBA101' })
    expect(card.className).toContain('bg-panel-inverse')
    expect(card.textContent).toContain('On it for 25 min')
    expect(card.textContent).toContain('Tyres and glass too.')
    expect(within(card).getAllByRole('button').map((b) => b.textContent)).toEqual(['Finish', "Can't finish: Groom car GBA101"])
    // Your day counts it as on the go.
    expect(screen.getAllByRole('img', { name: '0 of 1 jobs done today' }).length).toBeGreaterThan(0)
  })

  it('a changed job shows the Edited chip beside the priority, with the time of the change as its title', async () => {
    const editedAt = new Date(2026, 11, 12, 9, 5).toISOString()
    renderAs({ ...BEFORE, tasks: [{ ...working, startedAt: new Date().toISOString(), editedAt, priority: 'high' }] })
    const now = await screen.findByRole('region', { name: 'Now' })
    const chip = within(now).getByText('Edited')
    expect(chip.getAttribute('title')).toBe('Changed at 9:05 am')
    expect(chip.className).toContain('text-panel-inverse-muted')
    expect(chip.nextElementSibling?.textContent).toBe('High')
  })

  it('an unchanged job has no Edited chip', async () => {
    renderAs({ ...BEFORE, tasks: [{ ...working, startedAt: new Date().toISOString() }] })
    const now = await screen.findByRole('region', { name: 'Now' })
    await within(now).findByText('Finish')
    expect(within(now).queryByText('Edited')).toBeNull()
  })

  it('with nothing on the go, the next job is a plain card with its Start button, not the dark panel', async () => {
    renderAs({ ...BEFORE, tasks: [{ ...working, status: 'queued', startedAt: null }] })
    const start = await screen.findByRole('button', { name: 'Start' })
    const card = within(screen.getByRole('region', { name: 'Now' })).getByRole('article')
    expect(card.contains(start)).toBe(true)
    expect(card.className).not.toContain('bg-panel-inverse')
    expect(screen.queryByRole('button', { name: 'Finish' })).toBeNull()
  })
})

describe('choosing which job to start (Phase 37)', () => {
  const job = (id: string, rego: string, over: Partial<Parameters<typeof makeTask>[0]> = {}) =>
    makeTask({ id, rego, type: 'Groom car', ...over })
  const shared1 = job('s1', 'GBS101', { assignedTo: null, createdAt: '2026-11-24T08:00:00' })
  const shared2 = job('s2', 'GBS202', { assignedTo: null, createdAt: '2026-11-24T08:10:00' })
  const own1 = job('o1', 'GBO101', { createdAt: '2026-11-24T08:20:00' })
  const own2 = job('o2', 'GBO202', { createdAt: '2026-11-24T08:30:00' })

  const renderAs = (tasks: AppState['tasks']) => {
    const started = { ...BEFORE, tasks }
    const startTask = vi.fn(async () => started)
    const claimTask = vi.fn(async () => started)
    const store = { load: async () => started, subscribe: () => () => {}, startTask, claimTask } as unknown as DataStore
    const auth = { kind: 'pin', watch: (cb: (id: string | null) => void) => (cb('eyad'), () => {}) } as unknown as Auth
    render(
      <AppProvider backend={{ source: 'supabase', store, auth }}>
        <MemoryRouter>
          <GroomerDashboard />
        </MemoryRouter>
      </AppProvider>,
    )
    return { startTask, claimTask }
  }

  it('starts their own job from Up next, not only the Now card', async () => {
    const { startTask } = renderAs([own1, own2])
    const user = userEvent.setup()
    const next = await screen.findByRole('region', { name: /Up next/ })
    await user.click(within(next).getByRole('button', { name: 'Start: Groom car GBO202' }))
    expect(startTask).toHaveBeenCalledWith('eyad', 'o2')
    expect(await screen.findByText('Started Groom car GBO202.')).toBeTruthy()
  })

  it("claims a shared job that isn't first with I'm on it", async () => {
    const { claimTask } = renderAs([shared1, shared2, own1])
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: "I'm on it: Groom car GBS202" }))
    expect(claimTask).toHaveBeenCalledWith('eyad', 's2')
  })

  it('keeps the Now card as the main button, and the Up next buttons secondary and at least 44px tall', async () => {
    renderAs([own1, own2])
    const next = await screen.findByRole('button', { name: 'Start: Groom car GBO202' })
    expect(next.className).toContain('min-h-11')
    expect(next.className).not.toContain('bg-brand ')
    const now = within(screen.getByRole('region', { name: 'Now' })).getByRole('button', { name: 'Start' })
    expect(now.className).toContain('bg-brand ')
  })

  it('keeps the Up next buttons while they have a job in progress: starting one pauses the job on the go (Phase 38)', async () => {
    renderAs([working, own1, own2])
    await screen.findByRole('button', { name: 'Finish' })
    expect(screen.getAllByRole('button', { name: /^Start/ }).length).toBe(2)
  })
})
