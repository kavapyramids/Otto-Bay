import { X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { photosOf } from '../domain/photos.ts'
import type { Task } from '../domain/types.ts'
import { useApp } from '../state.tsx'

/** The links last an hour (supabaseStore); sign new ones when they are older than this. */
const REFRESH_AFTER_MS = 50 * 60_000

/** A finished job's photos as small thumbnails; tap one to see it full size. Shows nothing when there are none. */
export default function PhotoThumbs({ task }: { task: Pick<Task, 'id' | 'type' | 'rego'> }) {
  const { state, store } = useApp()
  const paths = photosOf(state.photos, task.id).map((p) => p.path)
  return <PhotoStrip paths={paths} what={`${task.type}${task.rego ? ` ${task.rego}` : ''}`} sign={store.photoUrls} />
}

/** Thumbnails for photos by path (job photos, or the photos on a car's damage note); `sign` makes the links. */
export function PhotoStrip({ paths, what, sign }: { paths: string[]; what: string; sign: (paths: string[]) => Promise<Record<string, string>> }) {
  const photos = paths.map((path) => ({ path }))
  const key = paths.join('|')
  const [urls, setUrls] = useState<Record<string, string>>({})
  const [failed, setFailed] = useState(false)
  const [open, setOpen] = useState<number | null>(null)
  const dialog = useRef<HTMLDialogElement>(null)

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
                <img src={urls[p.path]} alt="" width={64} height={64} loading="lazy" decoding="async" className="size-16 object-cover" />
              ) : (
                <span className="block size-16 bg-surface-alt" />
              )}
            </button>
          </li>
        ))}
      </ul>
      {open !== null && (
        <dialog ref={dialog} onClose={() => setOpen(null)} aria-label={alt(open)} className="max-w-[min(96vw,64rem)] p-2">
          <img src={urls[photos[open].path]} alt={alt(open)} decoding="async" className="max-h-[80vh] w-auto" />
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
