import { useEffect, useId, useRef, useState, type FormEvent, type SyntheticEvent } from 'react'
import { giveToGroup } from '../domain/forList.ts'
import { NOTE_MAX } from '../domain/cars.ts'
import type { Staff, Task } from '../domain/types.ts'
import { markerWord, staffKind } from '../lib/lanes.ts'
import { BTN, BTN_MAIN } from './buttons.ts'

const ANY = 'any'

interface HandOverDialogProps {
  /** The started job (in progress or paused) being handed over. */
  task: Task
  /** What is said about the job at the top, e.g. "Groom car GBA202". */
  title: string
  /** The dialog's heading before the job: "Can't finish" for the worker, "Hand over" from the Office. */
  heading?: string
  staff: Staff[]
  tasks: Task[]
  /** A refused hand over, shown inside the dialog because the page banner sits behind the modal. */
  error?: string | null
  busy?: boolean
  /** `to` is a person's id, or null for Any. */
  onDone: (to: string | null, note: string | null) => void
  onClose: () => void
}

/** Can't finish (Phase 38): pick who the job goes to (the team rule is giveToGroup's), add a short note, hand it over. Mount it to open it. */
export default function HandOverDialog({ task, title, heading = "Can't finish", staff, tasks, error, busy = false, onDone, onClose }: HandOverDialogProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  const group = giveToGroup(task, staff)
  const [pick, setPick] = useState<string>(ANY)
  const [note, setNote] = useState('')

  useEffect(() => {
    const dialog = ref.current
    if (dialog && !dialog.open) dialog.showModal()
  }, [])

  const submit = (e: FormEvent) => {
    e.preventDefault()
    onDone(pick === ANY ? null : pick, note.trim() || null)
  }
  const closed = (e: SyntheticEvent) => e.target === e.currentTarget && onClose()
  const keepOpenWhileBusy = (e: SyntheticEvent) => busy && e.preventDefault()
  const left = NOTE_MAX - [...note].length

  return (
    <dialog ref={ref} onClose={closed} onCancel={keepOpenWhileBusy} aria-labelledby={`${id}-title`}>
      <form onSubmit={submit} className="space-y-4">
        <h2 id={`${id}-title`} className="font-display text-xl font-semibold">
          {heading}: {title}
        </h2>
        <fieldset className="grid gap-2">
          <legend className="mb-1">Send it to</legend>
          {group.choices.map((c) => {
            const value = c.person ? c.id! : ANY
            const state = c.person ? markerWord(staffKind(c.person, tasks)) : ''
            return (
              <label key={value} className="flex min-h-11 items-center gap-3 rounded-sm border border-line px-3 has-checked:border-brand has-checked:bg-brand-tint">
                <input type="radio" name={`${id}-to`} value={value} checked={pick === value} onChange={() => setPick(value)} className="size-5 accent-brand" />
                <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">
                  <span className="font-semibold">{c.name}</span>
                  <span className="text-sm text-ink-muted">{c.person ? (c.person.role === 'mechanic' ? 'Mechanic' : 'Groomer') : 'First one to tap Start gets it'}</span>
                </span>
                {state && <span className="text-sm font-semibold">{state}</span>}
              </label>
            )
          })}
          <p className="text-sm text-ink-muted">{group.title === 'Groomers and mechanics' ? 'This job can go to either team.' : `${task.team === 'service' ? 'Service jobs go to mechanics' : 'Groom jobs go to groomers'} only.`}</p>
        </fieldset>
        <label className="grid gap-1">
          <span>Note (optional)</span>
          <textarea rows={3} maxLength={NOTE_MAX} value={note} onChange={(e) => setNote(e.target.value)} aria-describedby={`${id}-left`} />
          <span id={`${id}-left`} className="text-sm text-ink-muted">
            {left} characters left
          </span>
        </label>
        {error && (
          <p role="alert" className="text-sm font-semibold text-alert">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={() => ref.current?.close()} className={BTN} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className={BTN_MAIN} disabled={busy}>
            {busy ? 'Saving…' : 'Hand over'}
          </button>
        </div>
      </form>
    </dialog>
  )
}
