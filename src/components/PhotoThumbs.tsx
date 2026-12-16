import { Trash2, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { SavedNotRefreshed } from '../data/supabaseStore.ts'
import { canDeleteTaskPhoto, photosOf } from '../domain/photos.ts'
import type { Task } from '../domain/types.ts'
import { useApp } from '../state.tsx'
import { BTN, BTN_DANGER, BTN_DANGER_FINAL } from './buttons.ts'

/** The links last an hour (supabaseStore); sign new ones when they are older than this. */
const REFRESH_AFTER_MS = 50 * 60_000

/** Tracy, RJ and the admin delete a job photo from the enlarged view; everyone else gets nothing here. The car-note strip never gets this. */
export function useTaskPhotoRemoval(): PhotoRemoval | undefined {
  const { store, me, act } = useApp()
  if (!me || !canDeleteTaskPhoto(me)) return undefined
  return {
    // null: the delete failed (act shows the words). Otherwise the paths whose files stayed in storage.
    remove: async (path: string) => {
      let notRemoved: string[] = []
      const next = await act(async (s) => {
        notRemoved = (await s.deleteTaskPhoto(me.id, path)).notRemoved
        // Like every other write (refreshed in supabaseStore): the delete went through, so a failed reload
        // is "saved, not refreshed", not a failed delete, and the file retry is still offered.
        return s.load().catch(() => {
          throw new SavedNotRefreshed()
        })
      })
      return next ? notRemoved : null
    },
    removeFiles: store.removeTaskPhotoFiles,
  }
}

/** A finished job's photos as small thumbnails; tap one to see it full size. Shows nothing when there are none. */
export default function PhotoThumbs({ task }: { task: Pick<Task, 'id' | 'type' | 'rego'> }) {
  const { state, store } = useApp()
  const paths = photosOf(state.photos, task.id).map((p) => p.path)
  const removal = useTaskPhotoRemoval()
  return <PhotoStrip paths={paths} what={`${task.type}${task.rego ? ` ${task.rego}` : ''}`} sign={store.photoUrls} removal={removal} />
}

export interface PhotoRemoval {
  /** Deletes one photo. Resolves with the paths whose files stayed in storage, or null when the delete failed. */
  remove: (path: string) => Promise<string[] | null>
  /** Tries those files again; resolves with the paths still there. */
  removeFiles: (paths: string[]) => Promise<string[]>
}

/** Thumbnails for photos by path (job photos, or the photos on a car's note); `sign` makes the links. */
export function PhotoStrip({ paths, what, sign, removal }: { paths: string[]; what: string; sign: (paths: string[]) => Promise<Record<string, string>>; removal?: PhotoRemoval }) {
  const photos = paths.map((path) => ({ path }))
  const key = paths.join('|')
  const [urls, setUrls] = useState<Record<string, string>>({})
  const [failed, setFailed] = useState(false)
  // The open photo, by path: a refresh from another device can change the list under it.
  const [openPath, setOpenPath] = useState<string | null>(null)
  const openIndex = openPath === null ? -1 : paths.indexOf(openPath)
  const open = openIndex < 0 ? null : openIndex
  const dialog = useRef<HTMLDialogElement>(null)

  // Deleting (managers, GMs and the admin only, through `removal`).
  const [confirming, setConfirming] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [status, setStatus] = useState('')
  /** Files a delete left in storage, kept so "Try removing the file again" can send just those. */
  const [leftover, setLeftover] = useState<string[]>([])
  // The open photo went (deleted on another device): close the view and drop the question. Set during render, React's
  // way to adjust state when the props change.
  if (openPath !== null && openIndex < 0) {
    setOpenPath(null)
    setConfirming(false)
  }
  const deleteButton = useRef<HTMLButtonElement>(null)
  const keepIt = useRef<HTMLButtonElement>(null)
  const statusBox = useRef<HTMLDivElement>(null)

  // Bumped to sign the links again.
  const [refresh, setRefresh] = useState(0)
  const signedAt = useRef(0)

  useEffect(() => {
    if (!key) return
    let live = true
    sign(key.split('|')).then(
      (u) => live && (setUrls(u), setFailed(false), (signedAt.current = Date.now())),
      () => live && setFailed(true),
    )
    return () => {
      live = false
    }
  }, [key, sign, refresh])

  // A tab left open past the links' hour shows broken pictures: sign them again when it comes back to the front.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible' && signedAt.current && Date.now() - signedAt.current > REFRESH_AFTER_MS) setRefresh((n) => n + 1)
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [])

  useEffect(() => {
    if (open !== null && !dialog.current?.open) dialog.current?.showModal()
  }, [open])

  // The confirmation takes focus; Keep it gives focus back to Delete photo.
  const wasConfirming = useRef(false)
  useEffect(() => {
    if (confirming) keepIt.current?.focus()
    else if (wasConfirming.current) deleteButton.current?.focus()
    wasConfirming.current = confirming
  }, [confirming])

  // The photo (and the thumbnail that opened it) is gone: focus moves to the message.
  useEffect(() => {
    if (status) statusBox.current?.focus()
  }, [status])

  async function remove(path: string) {
    if (!removal) return
    setDeleting(true)
    const notRemoved = await removal.remove(path)
    setDeleting(false)
    setConfirming(false)
    dialog.current?.close()
    setOpenPath(null)
    if (notRemoved) {
      // A later delete hands back files an earlier one left, so keep each path once.
      setLeftover((list) => [...new Set([...list, ...notRemoved])])
      setStatus(notRemoved.length ? "Photo deleted. The file couldn't be removed from storage." : 'Photo deleted.')
    }
  }

  async function removeLeftovers() {
    if (!removal) return
    setDeleting(true)
    const still = await removal.removeFiles(leftover)
    setDeleting(false)
    setLeftover(still)
    setStatus(still.length ? "The file still couldn't be removed from storage." : 'The file was removed.')
  }

  const message = (
    <div ref={statusBox} tabIndex={-1} className="mt-2 text-sm outline-none">
      <p role="status">{status}</p>
      {leftover.length > 0 && (
        <button type="button" className={`${BTN} mt-1 min-h-11`} onClick={() => void removeLeftovers()} disabled={deleting}>
          Try removing the file again
        </button>
      )}
    </div>
  )

  const showMessage = status !== '' || leftover.length > 0
  if (!photos.length) return showMessage ? message : null
  if (failed) return <p className="mt-2 text-sm text-ink-muted">The photos couldn't load. Try again in a moment.</p>
  const alt = (i: number) => `Photo ${i + 1} of ${photos.length} for ${what}`

  return (
    <>
      <ul aria-label={`Photos for ${what}`} className="mt-2 flex gap-2">
        {photos.map((p, i) => (
          <li key={p.path}>
            <button type="button" onClick={() => setOpenPath(p.path)} className="block overflow-hidden rounded-sm border border-line hover:border-ink" aria-label={`Open ${alt(i).toLowerCase()}`}>
              {urls[p.path] ? (
                <img src={urls[p.path]} alt="" width={64} height={64} loading="lazy" decoding="async" className="size-16 object-cover" />
              ) : (
                <span className="block size-16 bg-surface-alt" />
              )}
            </button>
          </li>
        ))}
      </ul>
      {showMessage && message}
      {open !== null && (
        <dialog ref={dialog} onClose={() => (setOpenPath(null), setConfirming(false))} aria-label={alt(open)} className="max-w-[min(96vw,64rem)] p-2">
          <img src={urls[photos[open].path]} alt={alt(open)} decoding="async" className="max-h-[80vh] w-auto" />
          {removal && (
            <div className="mt-2 flex flex-wrap items-center justify-end gap-2">
              {confirming ? (
                <div role="group" aria-label="Delete this photo?" className="flex flex-wrap items-center gap-2">
                  <span className="text-sm">Delete this photo?</span>
                  <button ref={keepIt} type="button" className={`${BTN} min-h-11`} onClick={() => setConfirming(false)} disabled={deleting}>
                    Keep it
                  </button>
                  <button type="button" className={BTN_DANGER_FINAL} onClick={() => void remove(photos[open].path)} disabled={deleting}>
                    {deleting ? 'Deleting…' : 'Delete photo'}
                  </button>
                </div>
              ) : (
                <button ref={deleteButton} type="button" className={`${BTN_DANGER} flex items-center gap-1`} onClick={() => (setConfirming(true), setStatus(''))}>
                  <Trash2 className="size-4" aria-hidden />
                  Delete photo
                </button>
              )}
            </div>
          )}
          <form method="dialog" className="mt-2 flex justify-end">
            <button type="submit" className={`${BTN} flex items-center gap-1`}>
              <X className="size-4" aria-hidden />
              Close
            </button>
          </form>
        </dialog>
      )}
    </>
  )
}
