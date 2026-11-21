import { X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { photosOf } from '../domain/photos.ts'
import type { Task } from '../domain/types.ts'
import { useApp } from '../state.tsx'

/** A finished job's photos as small thumbnails; tap one to see it full size. Shows nothing when there are none. */
export default function PhotoThumbs({ task }: { task: Pick<Task, 'id' | 'type' | 'rego'> }) {
  const { state, store } = useApp()
  const photos = photosOf(state.photos, task.id)
  const key = photos.map((p) => p.path).join('|')
  const [urls, setUrls] = useState<Record<string, string>>({})
  const [failed, setFailed] = useState(false)
  const [open, setOpen] = useState<number | null>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const what = `${task.type}${task.rego ? ` ${task.rego}` : ''}`

  useEffect(() => {
    if (!key) return
    let live = true
    store.photoUrls(key.split('|')).then(
      (u) => live && (setUrls(u), setFailed(false)),
      () => live && setFailed(true),
    )
    return () => {
      live = false
    }
  }, [key, store])

  useEffect(() => {
    if (open !== null && !dialog.current?.open) dialog.current?.showModal()
  }, [open])

  if (!photos.length) return null
  if (failed) return <p className="mt-2 text-sm text-ink-muted">The photos couldn't load. Try again in a moment.</p>
  const alt = (i: number) => `Photo ${i + 1} of ${photos.length} for ${what}`

  return (
    <>
      <ul aria-label={`Photos for ${what}`} className="mt-2 flex gap-2">
        {photos.map((p, i) => (
          <li key={p.path}>
            <button type="button" onClick={() => setOpen(i)} className="block overflow-hidden rounded-sm border border-line hover:border-ink" aria-label={`Open ${alt(i).toLowerCase()}`}>
              {urls[p.path] ? (
                <img src={urls[p.path]} alt="" width={64} height={64} loading="lazy" className="size-16 object-cover" />
              ) : (
                <span className="block size-16 bg-surface-alt" />
              )}
            </button>
          </li>
        ))}
      </ul>
      {open !== null && (
        <dialog ref={dialog} onClose={() => setOpen(null)} aria-label={alt(open)} className="max-w-[min(96vw,64rem)] p-2">
          <img src={urls[photos[open].path]} alt={alt(open)} className="max-h-[80vh] w-auto" />
          <form method="dialog" className="mt-2 flex justify-end">
            <button type="submit" className="flex items-center gap-1 rounded-sm border border-line bg-surface px-4 py-2 font-semibold hover:border-ink">
              <X className="size-4" aria-hidden />
              Close
            </button>
          </form>
        </dialog>
      )}
    </>
  )
}
