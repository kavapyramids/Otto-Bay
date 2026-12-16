// @vitest-environment happy-dom
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Auth, Backend } from '../data/backend.ts'
import { STAFF } from '../data/seed.ts'
import type { AppState, DataStore } from '../data/store.ts'
import { AppProvider } from '../state.tsx'
import PhotoThumbs from './PhotoThumbs.tsx'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const STATE: AppState = {
  staff: STAFF,
  yards: [],
  sections: [],
  slots: [],
  blocks: [],
  cars: [], goneCars: [], handovers: [], colours: [],
  tasks: [],
  log: [],
  photos: [{ taskId: 'job', path: 'job/a.jpg', uploadedAt: '2026-11-22T01:00:00Z' }] as AppState['photos'],
}

function setup() {
  const photoUrls = vi.fn(async () => ({ 'job/a.jpg': 'https://signed/a' }))
  const store = { load: async () => STATE, subscribe: () => () => {}, photoUrls } as unknown as DataStore
  const auth = { kind: 'pin', watch: (cb: (id: string | null) => void) => (cb('rj'), () => {}) } as unknown as Auth
  const backend: Backend = { source: 'supabase', store, auth }
  render(
    <AppProvider backend={backend}>
      <PhotoThumbs task={{ id: 'job', type: 'Groom car', rego: 'GBA101' }} />
    </AppProvider>,
  )
  return photoUrls
}

const comeBack = () => act(async () => void document.dispatchEvent(new Event('visibilitychange')))

describe('PhotoThumbs signed links (Phase 11, M16)', () => {
  it('signs the links again when the tab comes back after 50 minutes, and not before', async () => {
    const photoUrls = setup()
    await waitFor(() => expect(photoUrls).toHaveBeenCalledTimes(1))
    const start = Date.now()
    await waitFor(() => expect(document.querySelector('img')?.getAttribute('src')).toBe('https://signed/a'))

    vi.spyOn(Date, 'now').mockReturnValue(start + 49 * 60_000)
    await comeBack()
    expect(photoUrls).toHaveBeenCalledTimes(1)

    vi.spyOn(Date, 'now').mockReturnValue(start + 51 * 60_000)
    await comeBack()
    await waitFor(() => expect(photoUrls).toHaveBeenCalledTimes(2))
  })

  it('decodes thumbnails off the main thread', async () => {
    setup()
    await waitFor(() => expect(screen.getByRole('list', { name: /Photos for/ })).toBeTruthy())
    await waitFor(() => expect(document.querySelector('img')?.getAttribute('decoding')).toBe('async'))
  })
})
