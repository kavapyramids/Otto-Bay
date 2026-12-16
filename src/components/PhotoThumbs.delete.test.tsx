// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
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

function setup(who: string, opts: { notRemoved?: string[]; fail?: boolean; paths?: string[]; reloadFails?: boolean } = {}) {
  let state: AppState = { staff: [...STAFF, ADMIN], yards: [], sections: [], slots: [], cars: [], blocks: [], goneCars: [], handovers: [], colours: [], tasks: [], log: [], photos: (opts.paths ?? ['job/a.jpg', 'job/b.jpg']).map(photo) }
  let deleted = false
  const deleteTaskPhoto = vi.fn(async (_id: string, path: string) => {
    if (opts.fail) throw new Error('Unknown photo.')
    state = { ...state, photos: state.photos.filter((p) => p.path !== path) }
    deleted = true
    return { notRemoved: opts.notRemoved ?? [] }
  })
  const removeTaskPhotoFiles = vi.fn(async () => [] as string[])
  let changed = () => {}
  const store = {
    load: async () => {
      if (opts.reloadFails && deleted) throw new Error('offline')
      return state
    },
    subscribe: (onChange: () => void) => ((changed = onChange), () => {}),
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
  /** Another device deletes a photo: the list reloads through the store's change feed. */
  const elsewhere = (path: string) =>
    act(async () => {
      state = { ...state, photos: state.photos.filter((p) => p.path !== path) }
      changed()
    })
  return { deleteTaskPhoto, removeTaskPhotoFiles, elsewhere }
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

describe('Deleting a job photo when things change underneath', () => {
  const askToDelete = (dialog: HTMLElement) => fireEvent.click(within(dialog).getByRole('button', { name: 'Delete photo', hidden: true }))

  it('the reload failing after the delete still reports it deleted and offers the file retry', async () => {
    const { deleteTaskPhoto, removeTaskPhotoFiles } = setup('tracy', { notRemoved: ['job/a.jpg'], reloadFails: true })
    const dialog = await openFirst()
    askToDelete(dialog)
    askToDelete(dialog)
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe("Photo deleted. The file couldn't be removed from storage."))
    expect(deleteTaskPhoto).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Try removing the file again' }))
    await waitFor(() => expect(removeTaskPhotoFiles).toHaveBeenCalledWith(['job/a.jpg']))
  })

  it('the open photo deleted on another device closes the view and drops the question; nothing else is deleted', async () => {
    const { deleteTaskPhoto, elsewhere } = setup('tracy')
    const dialog = await openFirst()
    askToDelete(dialog)
    expect(within(dialog).getByRole('group', { name: 'Delete this photo?', hidden: true })).toBeTruthy()
    await elsewhere('job/a.jpg')
    await waitFor(() => expect(screen.queryByRole('dialog', { hidden: true })).toBeNull())
    expect(screen.getAllByRole('button', { name: /^Open photo/i })).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: /^Open photo 1 of 1/i }))
    const reopened = await screen.findByRole('dialog', { hidden: true })
    expect(within(reopened).queryByRole('group', { name: 'Delete this photo?', hidden: true })).toBeNull()
    expect(deleteTaskPhoto).not.toHaveBeenCalled()
  })

  it('another photo going stays on the open one: confirming deletes the photo on screen', async () => {
    const { deleteTaskPhoto, elsewhere } = setup('tracy')
    fireEvent.click(await screen.findByRole('button', { name: /^Open photo 2 of 2/i }))
    const dialog = await screen.findByRole('dialog', { hidden: true })
    askToDelete(dialog)
    await elsewhere('job/a.jpg')
    await waitFor(() => expect(screen.getByRole('dialog', { hidden: true }).getAttribute('aria-label')).toMatch(/^Photo 1 of 1/))
    expect(within(dialog).getByRole('img', { hidden: true }).getAttribute('src')).toBe('https://signed/job/b.jpg')
    askToDelete(dialog)
    await waitFor(() => expect(deleteTaskPhoto).toHaveBeenCalledWith('tracy', 'job/b.jpg'))
    expect(deleteTaskPhoto).toHaveBeenCalledTimes(1)
  })

  it('deleting the last photo leaves just the message', async () => {
    setup('tracy', { paths: ['job/a.jpg'] })
    fireEvent.click(await screen.findByRole('button', { name: /^Open photo 1 of 1/i }))
    const dialog = await screen.findByRole('dialog', { hidden: true })
    askToDelete(dialog)
    askToDelete(dialog)
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Photo deleted.'))
    expect(screen.queryByRole('list', { name: /Photos for/ })).toBeNull()
    expect(screen.queryByRole('dialog', { hidden: true })).toBeNull()
  })

  it('Escape while asking closes the view; opening it again starts from Delete photo, not the question', async () => {
    const { deleteTaskPhoto } = setup('tracy')
    const dialog = (await openFirst()) as HTMLDialogElement
    askToDelete(dialog)
    // What Escape does to a modal dialog: it closes, firing close.
    act(() => dialog.close())
    await waitFor(() => expect(screen.queryByRole('dialog', { hidden: true })).toBeNull())
    const reopened = await openFirst()
    expect(within(reopened).queryByRole('group', { name: 'Delete this photo?', hidden: true })).toBeNull()
    expect(within(reopened).getByRole('button', { name: 'Delete photo', hidden: true })).toBeTruthy()
    expect(deleteTaskPhoto).not.toHaveBeenCalled()
  })
})

describe('PhotoStrip without removal (car-note photos)', () => {
  it('never shows a delete control, whoever looks', async () => {
    render(<PhotoStrip paths={['n/a.jpg']} what="note on GBA101" sign={async () => ({ 'n/a.jpg': 'https://signed/a' })} />)
    fireEvent.click(await screen.findByRole('button', { name: /^Open photo 1 of 1/i }))
    const dialog = await screen.findByRole('dialog', { hidden: true })
    expect(within(dialog).queryByRole('button', { name: /delete/i, hidden: true })).toBeNull()
  })
})
