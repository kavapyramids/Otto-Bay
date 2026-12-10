import { Camera, Images } from 'lucide-react'
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent, type SyntheticEvent } from 'react'
import { MAX_PHOTOS } from '../domain/photos.ts'
import { FINISH_NOTE_MAX, type FinishDetails } from '../domain/queue.ts'
import { BTN, BTN_MAIN, BTN_QUIET } from './buttons.ts'

interface FinishDialogProps {
  /** What is being finished, e.g. "Groom car GBA101". */
  title: string
  /** A refused finish, shown inside the dialog because the page banner sits behind the modal. */
  error?: string | null
  /** Demo mode: photos are kept for this session only. */
  demo?: boolean
  /** A write is in flight: Done is disabled and says "Saving…". */
  busy?: boolean
  /** Set after the job was finished but some photos didn't upload: the dialog offers to try just those again, or skip them. */
  retryPhotos?: { count: number; onRetry: () => void; onSkip: () => void }
  onDone: (details: FinishDetails, photos: File[]) => void
  onClose: () => void
}

/** A file picker drawn as a secondary button (the label is what is tapped, so it takes the has-* form of focus). */
const LABEL_BTN = `${BTN} inline-flex cursor-pointer items-center gap-2 has-focus-visible:outline-2 has-focus-visible:outline-brand-text`

/** Finishing a task: an optional note, a "Flag a problem" tick and up to 3 photos. Mount it to open it. */
export default function FinishDialog({ title, error, demo = false, busy = false, retryPhotos, onDone, onClose }: FinishDialogProps) {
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

  // Esc during a save would close the box while the upload loop carries on behind it: wait until the save ends.
  const keepOpenWhileBusy = (e: SyntheticEvent) => busy && e.preventDefault()

  if (retryPhotos) {
    const { count, onRetry, onSkip } = retryPhotos
    return (
      <dialog ref={ref} onClose={onClose} onCancel={keepOpenWhileBusy} aria-labelledby="finish-title">
        <div className="space-y-4">
          <h2 id="finish-title" className="font-display text-xl font-semibold">
            Finished: {title}
          </h2>
          <p role="status">
            {busy
              ? `Saving ${count} ${count === 1 ? 'photo' : 'photos'}…`
              : `The job is finished, but ${count} ${count === 1 ? 'photo' : 'photos'} didn't upload.`}
          </p>
          {error && (
            <p role="alert" className="text-sm text-alert">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onSkip} className={BTN} disabled={busy}>
              Skip photos
            </button>
            <button type="button" onClick={onRetry} className={BTN_MAIN} disabled={busy}>
              {busy ? 'Saving…' : 'Retry photos'}
            </button>
          </div>
        </div>
      </dialog>
    )
  }

  return (
    <dialog ref={ref} onClose={onClose} onCancel={keepOpenWhileBusy} aria-labelledby="finish-title">
      <form onSubmit={done} className="space-y-4">
        <div>
          <h2 id="finish-title" className="font-display text-xl font-semibold">
            Finish: {title}
          </h2>
        </div>
        <label className="grid gap-1">
          <span>Done. Anything to add? (optional)</span>
          <textarea name="note" rows={3} maxLength={FINISH_NOTE_MAX} />
        </label>
        <label className="flex items-start gap-2">
          <input type="checkbox" name="flagged" className="mt-1 size-5 accent-alert" />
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
              <button type="button" className={BTN_QUIET} onClick={() => (setPhotos([]), setPhotoNote(null))}>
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
          <p role="alert" className="text-sm text-alert">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={() => ref.current?.close()} className={BTN}>
            Back
          </button>
          <button type="submit" className={BTN_MAIN} disabled={busy}>
            {busy ? 'Saving…' : 'Done'}
          </button>
        </div>
      </form>
    </dialog>
  )
}
