// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Auth, Backend } from '../data/backend.ts'
import { STAFF } from '../data/seed.ts'
import type { AppState, DataStore } from '../data/store.ts'
import { ADMIN } from '../domain/fixtures.ts'
import { AppProvider } from '../state.tsx'
import PhotoThumbs, { PhotoStrip } from './PhotoThumbs.tsx'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const photo = (path: string) => ({ taskId: 'job', path, uploadedBy: 'eyad', uploadedAt: '2026-11-22T01:00:00Z' })

function setup(who: string, opts: { notRemoved?: string[]; fail?: boolean } = {}) {
  let state: AppState = { staff: [...STAFF, ADMIN], yards: [], sections: [], slots: [], cars: [], tasks: [], log: [], photos: [photo('job/a.jpg'), photo('job/b.jpg')] }
  const deleteTaskPhoto = vi.fn(async (_id: string, path: string) => {
    if (opts.fail) throw new Error('Unknown photo.')
    state = { ...state, photos: state.photos.filter((p) => p.path !== path) }
    return { notRemoved: opts.notRemoved ?? [] }
  })
  const removeTaskPhotoFiles = vi.fn(async () => [] as string[])
  const store = {
    load: async () => state,
    subscribe: () => () => {},
    photoUrls: async (paths: string[]) => Object.fromEntries(paths.map((p) => [p, `https://signed/${p}`])),
    deleteTaskPhoto,
    removeTaskPhotoFiles,
  } as unknown as DataStore
  const auth = { kind: 'pin', watch: (cb: (id: string | null) => void) => (cb(who), () => {}) } as unknown as Auth
  const backend: Backend = { source: 'supabase', store, auth }
  render(
    <AppProvider backend={backend}>
      <PhotoThumbs task={{ id: 'job', type: 'Groom car', rego: 'GBA101' }} />
    </AppProvider>,
  )
  return { deleteTaskPhoto, removeTaskPhotoFiles }
}

const openFirst = async () => {
  fireEvent.click(await screen.findByRole('button', { name: /^Open photo 1 of 2/i }))
  return screen.findByRole('dialog', { hidden: true })
}

describe('Delete photo control on job photos', () => {
  it.each(['tracy', 'rj', 'karlos'])('%s sees Delete photo in the enlarged view', async (who) => {
    setup(who)
    const dialog = await openFirst()
    expect(within(dialog).getByRole('button', { name: 'Delete photo', hidden: true })).toBeTruthy()
  })

  it.each(['eyad', 'rosie'])('%s sees no delete control', async (who) => {
    setup(who)
    const dialog = await openFirst()
    expect(within(dialog).queryByRole('button', { name: /delete/i, hidden: true })).toBeNull()
    expect(within(dialog).getByRole('button', { name: 'Close', hidden: true })).toBeTruthy()
  })

  it('asks first: nothing is deleted until the person confirms, and Keep it backs out', async () => {
    const { deleteTaskPhoto } = setup('tracy')
    const dialog = await openFirst()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete photo', hidden: true }))
    const group = within(dialog).getByRole('group', { name: 'Delete this photo?', hidden: true })
    expect(deleteTaskPhoto).not.toHaveBeenCalled()
    fireEvent.click(within(group).getByRole('button', { name: 'Keep it', hidden: true }))
    expect(within(dialog).queryByRole('group', { name: 'Delete this photo?', hidden: true })).toBeNull()
    expect(deleteTaskPhoto).not.toHaveBeenCalled()
    await waitFor(() => expect(document.activeElement?.textContent).toBe('Delete photo'))
  })

  it('confirming deletes that photo; its thumbnail goes without a reload and the message takes focus', async () => {
    const { deleteTaskPhoto } = setup('tracy')
    const dialog = await openFirst()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete photo', hidden: true }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete photo', hidden: true }))
    await waitFor(() => expect(deleteTaskPhoto).toHaveBeenCalledWith('tracy', 'job/a.jpg'))
    await waitFor(() => expect(screen.getAllByRole('button', { name: /^Open photo/i })).toHaveLength(1))
    expect(screen.getByRole('status').textContent).toBe('Photo deleted.')
    expect(screen.queryByRole('dialog')).toBeNull()
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('status').parentElement))
  })

  it('a file that would not delete is reported, and can be tried again', async () => {
    const { removeTaskPhotoFiles } = setup('tracy', { notRemoved: ['job/a.jpg'] })
    const dialog = await openFirst()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete photo', hidden: true }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete photo', hidden: true }))
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe("Photo deleted. The file couldn't be removed from storage."))
    fireEvent.click(screen.getByRole('button', { name: 'Try removing the file again' }))
    await waitFor(() => expect(removeTaskPhotoFiles).toHaveBeenCalledWith(['job/a.jpg']))
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('The file was removed.'))
    expect(screen.queryByRole('button', { name: 'Try removing the file again' })).toBeNull()
  })

  it('a refused delete closes the view (the app banner shows the words) and the photo stays', async () => {
    const { deleteTaskPhoto } = setup('tracy', { fail: true })
    const dialog = await openFirst()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete photo', hidden: true }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete photo', hidden: true }))
    await waitFor(() => expect(deleteTaskPhoto).toHaveBeenCalled())
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.queryByRole('status')).toBeNull()
    expect(screen.getAllByRole('button', { name: /^Open photo/i })).toHaveLength(2)
  })
})

describe('PhotoStrip without removal (damage-note photos)', () => {
  it('never shows a delete control, whoever looks', async () => {
    render(<PhotoStrip paths={['n/a.jpg']} what="damage note on GBA101" sign={async () => ({ 'n/a.jpg': 'https://signed/a' })} />)
    fireEvent.click(await screen.findByRole('button', { name: /^Open photo 1 of 1/i }))
    const dialog = await screen.findByRole('dialog', { hidden: true })
    expect(within(dialog).queryByRole('button', { name: /delete/i, hidden: true })).toBeNull()
  })
})
