import { useRef, useState, type FormEvent } from 'react'
import type { TaskDraft } from '../data/store.ts'
import type { LockChoice } from '../domain/queue.ts'
import { TASK_TYPES, type Car, type Priority, type TaskType } from '../domain/types.ts'
import { BTN, BTN_MAIN } from './TaskCard.tsx'

interface TaskFormProps {
  /** Eyad has a task in progress: sending asks the one-job lock question first. */
  isBusy: boolean
  cars: Car[]
  /** Resolves true when the store took it, so the form can clear. */
  onSubmit: (draft: TaskDraft, choice?: LockChoice) => Promise<boolean>
}

/** "HH:MM" from <input type="time"> as an ISO time today. No date picker: tasks are for today. */
function todayAt(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number)
  const d = new Date()
  d.setHours(h, m, 0, 0)
  return d.toISOString()
}

function readDraft(form: HTMLFormElement): TaskDraft {
  const f = new FormData(form)
  const rego = String(f.get('rego') ?? '').trim().toUpperCase()
  const time = String(f.get('time') ?? '')
  const when = time ? todayAt(time) : null
  const byDone = f.get('timeKind') === 'doneBy'
  return {
    type: String(f.get('type')) as TaskType,
    details: String(f.get('details') ?? '').trim(),
    rego: rego || null,
    priority: (String(f.get('priority')) || null) as Priority | null,
    startBy: byDone ? null : when,
    doneBy: byDone ? when : null,
  }
}

/** The office's new task form, with the one-job lock prompt when Eyad is busy. */
export default function TaskForm({ isBusy, cars, onSubmit }: TaskFormProps) {
  const formRef = useRef<HTMLFormElement>(null)
  const [asking, setAsking] = useState(false)

  async function send(choice?: LockChoice) {
    const form = formRef.current!
    if (await onSubmit(readDraft(form), choice)) form.reset()
    setAsking(false)
  }

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (isBusy) setAsking(true)
    else void send()
  }

  return (
    <form ref={formRef} onSubmit={submit} aria-labelledby="new-task-heading" className="space-y-3 rounded-md border border-line bg-surface p-4">
      <h2 id="new-task-heading" className="font-display text-xl font-semibold">
        New task
      </h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
        <label className="grid gap-1">
          <span className="label">Type</span>
          <select name="type" required>
            {TASK_TYPES.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
        <label className="grid gap-1">
          <span className="label">Rego</span>
          <input name="rego" list="yard-cars" placeholder="Pick or type" pattern="[A-Za-z0-9]{1,8}" className="font-mono uppercase placeholder:font-sans placeholder:normal-case" />
        </label>
        <label className="grid gap-1 sm:col-span-2 lg:col-span-1">
          <span className="label">Details</span>
          <input name="details" placeholder="e.g. customer picking up at 3pm" maxLength={200} />
        </label>
        <label className="grid gap-1">
          <span className="label">Priority</span>
          <select name="priority" defaultValue="">
            <option value="">Not set (Medium)</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
        </label>
        <fieldset className="grid gap-1">
          <legend className="label mb-1">Time today (optional)</legend>
          <div className="flex gap-2">
            <select name="timeKind" aria-label="Time kind" defaultValue="doneBy">
              <option value="doneBy">Done by</option>
              <option value="startBy">Start by</option>
            </select>
            <input type="time" name="time" aria-label="Time" className="min-w-0 flex-1 font-mono" />
          </div>
        </fieldset>
      </div>
      <datalist id="yard-cars">
        {cars.map((c) => (
          <option key={c.rego} value={c.rego}>
            {c.colour} {c.make}
          </option>
        ))}
      </datalist>

      {asking ? (
        <div role="alertdialog" aria-labelledby="lock-text" className="space-y-3 rounded-md border border-red bg-overdue-tint p-3">
          <p id="lock-text" className="font-semibold">
            Eyad is on a job. Add this to his queue, or sort it yourself?
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" autoFocus className={BTN_MAIN} onClick={() => send('queue')}>
              Add to queue
            </button>
            <button type="button" className={BTN} onClick={() => send('self')}>
              I'll sort it myself
            </button>
            <button type="button" className="px-2 text-sm text-ink-muted underline" onClick={() => setAsking(false)}>
              Back
            </button>
          </div>
        </div>
      ) : (
        <button type="submit" className={BTN_MAIN}>
          Send to Eyad
        </button>
      )}
    </form>
  )
}
