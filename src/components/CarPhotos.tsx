import { ChevronLeft, ChevronRight, ImageIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { carLabel } from '../domain/cars.ts'
import { panelSourceWords, type CarLatest } from '../domain/carNotes.ts'
import type { Car } from '../domain/types.ts'
import { words } from '../lib/words.ts'
import { useApp } from '../state.tsx'
import Drawer from './Drawer.tsx'
import { BTN } from './buttons.ts'

const BUCKET_FOR = { car: 'car-note-photos', job: 'job-photos' } as const

/**
 * The Cars page's Photo cell: a small preview of the car's newest photo with a count. The picture is only fetched once the cell is on
 * screen (a long list does not sign every row). A tap opens that car's photos, not its panel.
 */
export function PhotoCell({ car, latest, onOpen }: { car: Car; latest: CarLatest | undefined; onOpen: (from: HTMLElement) => void }) {
  const { store } = useApp()
  const button = useRef<HTMLButtonElement>(null)
  // A browser with no IntersectionObserver just loads them all.
  const [seen, setSeen] = useState(() => typeof IntersectionObserver === 'undefined')
  const [url, setUrl] = useState<string | null>(null)
  const path = latest?.photoPath ?? null
  const sign = latest?.photoBucket === BUCKET_FOR.job ? store.photoUrls : store.carNotePhotoUrls

  useEffect(() => {
    const el = button.current
    if (seen || !el) return
    const watch = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && setSeen(true))
    watch.observe(el)
    return () => watch.disconnect()
  }, [seen, path])

  useEffect(() => {
    if (!seen || !path) return
    let live = true
    sign([path]).then(
      (u) => live && setUrl(u[path] ?? null),
      () => undefined,
    )
    return () => {
      live = false
    }
  }, [seen, path, sign])

  if (!latest || !path || latest.photoCount === 0) {
    return (
      <>
        <span aria-hidden className="text-ink-muted">
          -
        </span>
        <span className="sr-only">None</span>
      </>
    )
  }
  const n = latest.photoCount
  return (
    <button
      ref={button}
      type="button"
      aria-haspopup="dialog"
      aria-label={`Open ${n === 1 ? 'the photo' : `${n} photos`} of ${carLabel(car)}`}
      onClick={(e) => (e.stopPropagation(), onOpen(e.currentTarget))}
      onKeyDown={(e) => e.stopPropagation()}
      className="relative grid size-11 place-items-center overflow-hidden rounded-sm border border-line bg-surface-alt hover:border-ink"
    >
      {url ? <img src={url} alt="" width={44} height={44} loading="lazy" decoding="async" className="size-11 object-cover" /> : <ImageIcon className="size-5 text-ink-muted" aria-hidden />}
      {n > 1 && <span className="absolute right-0 bottom-0 rounded-tl-sm bg-ink px-1 text-xs leading-4 font-semibold text-surface">{n}</span>}
    </button>
  )
}

interface Shot {
  path: string
  bucket: 'car' | 'job'
  words: string
  by: string
  at: string
}

/** One car's photos, from every note and job, one at a time with Previous and Next, starting on the newest. */
export function CarPhotosViewer({ car, latest, onClose }: { car: Car; latest: CarLatest | undefined; onClose: () => void }) {
  const { me, store } = useApp()
  const [shots, setShots] = useState<Shot[] | null>(null)
  const [urls, setUrls] = useState<Record<string, string>>({})
  const [at, setAt] = useState(0)
  const [problem, setProblem] = useState<string | null>(null)
  const label = carLabel(car)

  useEffect(() => {
    let live = true
    if (!me) return
    void (async () => {
      try {
        const rows = await store.carPanelNotes(me.id, car.rego)
        const list = rows.flatMap((r) => r.photoPaths.map((path, i): Shot => ({ path, bucket: r.source === 'car' ? 'car' : 'job', words: panelSourceWords(r), by: r.photoAddedBy[i] ?? r.authorName, at: r.at })))
        const [carOnes, jobOnes] = [list.filter((s) => s.bucket === 'car'), list.filter((s) => s.bucket === 'job')]
        const [a, b] = await Promise.all([carOnes.length ? store.carNotePhotoUrls(carOnes.map((s) => s.path)) : {}, jobOnes.length ? store.photoUrls(jobOnes.map((s) => s.path)) : {}])
        if (!live) return
        setUrls({ ...a, ...b })
        setShots(list)
        setAt(Math.max(0, list.findIndex((s) => s.path === latest?.photoPath)))
      } catch (e) {
        if (live) setProblem(words(e))
      }
    })()
    return () => {
      live = false
    }
  }, [store, me, car.rego, latest?.photoPath])

  const shot = shots?.[at]
  const step = (d: number) => shots && setAt((at + d + shots.length) % shots.length)
  const title = shots && shot ? `${label}, photo ${at + 1} of ${shots.length}` : `${label}, photos`
  return (
    <Drawer labelledBy="car-photos-title" look="popup" onClose={onClose}>
      <div className="space-y-3">
        <h3 id="car-photos-title" data-autofocus tabIndex={-1} className="pr-12 font-display text-lg font-semibold outline-none">
          {title}
        </h3>
        {problem && (
          <p role="alert" className="text-sm text-alert">
            The photos couldn't load. {problem}
          </p>
        )}
        {shots?.length === 0 && <p className="text-ink-muted">No photos for this car.</p>}
        {shot && (
          <>
            {urls[shot.path] ? <img src={urls[shot.path]} alt={title} decoding="async" className="mx-auto max-h-[60vh] w-auto max-w-full rounded-sm" /> : <p className="text-ink-muted">Loading the photo.</p>}
            <p className="text-sm text-ink-muted">{`${shot.words}, ${shot.by}`}</p>
            {shots.length > 1 && (
              <div className="flex gap-2">
                <button type="button" className={`${BTN} flex flex-1 items-center justify-center gap-1`} onClick={() => step(-1)}>
                  <ChevronLeft className="size-4" aria-hidden />
                  Previous
                </button>
                <button type="button" className={`${BTN} flex flex-1 items-center justify-center gap-1`} onClick={() => step(1)}>
                  Next
                  <ChevronRight className="size-4" aria-hidden />
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </Drawer>
  )
}
