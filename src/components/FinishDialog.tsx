import { Camera, Images } from 'lucide-react'
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { MAX_PHOTOS } from '../domain/photos.ts'
import type { FinishDetails } from '../domain/queue.ts'
import { BTN, BTN_MAIN } from './TaskCard.tsx'

interface FinishDialogProps {
  /** What is being finished, e.g. "Groom car GBA101". */
  title: string
  /** A refused finish, shown inside the dialog because the page banner sits behind the modal. */
  error?: string | null
  /** Demo mode: photos are kept for this session only. */
  demo?: boolean
  onDone: (details: FinishDetails, photos: File[]) => void
  onClose: () => void
}

const LABEL_BTN = 'inline-flex cursor-pointer items-center gap-2 rounded-sm border border-line bg-surface px-3 py-2 text-sm font-semibold hover:border-ink has-focus-visible:outline-2 has-focus-visible:outline-red'

/** Finishing a task: an optional note, a "Flag a problem" tick and up to 3 photos. Mount it to open it. */
export default function FinishDialog({ title, error, demo = false, onDone, onClose }: FinishDialogProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const [photos, setPhotos] = useState<File[]>([])
  const [photoNote, setPhotoNote] = useState<string | null>(null)

  function addPhotos(e: ChangeEvent<HTMLInputElement>) {
    const all = [...photos, ...Array.from(e.target.files ?? [])]
    e.target.value = ''
    const kept = all.slice(0, MAX_PHOTOS)
    setPhotos(kept)
    const added = `${kept.length} ${kept.length === 1 ? 'photo' : 'photos'} added.`
    setPhotoNote(all.length > MAX_PHOTOS ? `${added} Up to ${MAX_PHOTOS} photos a job.` : added)
  }

  useEffect(() => {
    const dialog = ref.current
    if (dialog && !dialog.open) dialog.showModal()
  }, [])

  function done(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    onDone({ note: String(f.get('note') ?? ''), flagged: f.get('flagged') === 'on' }, photos)
  }

  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="finish-title">
      <form onSubmit={done} className="space-y-4">
        <div>
          <h2 id="finish-title" className="font-display text-xl font-semibold">
            Finish: {title}
          </h2>
        </div>
        <label className="grid gap-1">
          <span>Done. Anything to add? (optional)</span>
          <textarea name="note" rows={3} />
        </label>
        <label className="flex items-start gap-2">
          <input type="checkbox" name="flagged" className="mt-1 size-5 accent-red" />
          <span>
            Flag a problem
            <span className="block text-sm text-ink-muted">For example, car not where the map says.</span>
          </span>
        </label>
        <fieldset className="space-y-2">
          <legend>Photos (optional, up to {MAX_PHOTOS})</legend>
          <div className="flex flex-wrap gap-2">
            {/* The camera straight away, or photos already on the phone. Inputs stay in the label, so a tap opens them. */}
            <label className={LABEL_BTN}>
              <Camera className="size-5" aria-hidden />
              <span>Take a photo</span>
              <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={addPhotos} disabled={photos.length >= MAX_PHOTOS} />
            </label>
            <label className={LABEL_BTN}>
              <Images className="size-5" aria-hidden />
              <span>Choose from gallery</span>
              <input type="file" accept="image/*" multiple className="sr-only" onChange={addPhotos} disabled={photos.length >= MAX_PHOTOS} />
            </label>
            {photos.length > 0 && (
              <button type="button" className="px-2 text-sm text-ink-muted underline" onClick={() => (setPhotos([]), setPhotoNote(null))}>
                Clear photos
              </button>
            )}
          </div>
          <p role="status" className="text-sm">
            {photoNote}
          </p>
          {demo && <p className="text-sm text-ink-muted">Photos aren't saved in demo mode.</p>}
        </fieldset>
        {error && (
          <p role="alert" className="text-sm text-red-text">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={() => ref.current?.close()} className={BTN}>
            Back
          </button>
          <button type="submit" className={BTN_MAIN}>
            Done
          </button>
        </div>
      </form>
    </dialog>
  )
}
