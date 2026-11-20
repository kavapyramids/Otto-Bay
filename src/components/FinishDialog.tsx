import { useEffect, useRef, type FormEvent } from 'react'
import type { FinishDetails } from '../domain/queue.ts'
import { BTN, BTN_MAIN } from './TaskCard.tsx'

interface FinishDialogProps {
  /** What is being finished, e.g. "Groom car GBA101". */
  title: string
  /** A refused finish, shown inside the dialog because the page banner sits behind the modal. */
  error?: string | null
  onDone: (details: FinishDetails) => void
  onClose: () => void
}

/** Finishing a task: an optional note and a "Flag a problem" tick. Mount it to open it. */
export default function FinishDialog({ title, error, onDone, onClose }: FinishDialogProps) {
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = ref.current
    if (dialog && !dialog.open) dialog.showModal()
  }, [])

  function done(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    onDone({ note: String(f.get('note') ?? ''), flagged: f.get('flagged') === 'on' })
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
