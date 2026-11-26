// @vitest-environment happy-dom
import { cleanup, render, screen, waitFor } from '@testing-library/react'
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
const BEFORE: AppState = { staff: STAFF, yards: [], sections: [], slots: [], cars: [], tasks: [working], log: [], photos: [] }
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
    expect((await screen.findAllByText(/1 done, average 20 min\./)).length).toBeGreaterThan(0)
  })
})
