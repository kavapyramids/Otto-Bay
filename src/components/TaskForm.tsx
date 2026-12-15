import { format } from 'date-fns'
import { useRef, useState, type FormEvent } from 'react'
import type { TaskDraft } from '../data/store.ts'
import { staffName } from '../domain/permissions.ts'
import type { LockChoice } from '../domain/queue.ts'
import { TASK_TYPES, type Car, type Priority, type Staff, type Task, type TaskType } from '../domain/types.ts'
import { boardLanes, staffKind } from '../lib/lanes.ts'
import StatusDot from './StatusDot.tsx'
import { yardDate } from '../../supabase/functions/_shared/alertRules.ts'
import { bookedDayProblem, lastBookableDay } from '../domain/calendar.ts'
import { nextAt, yardAt, yardClock } from '../lib/time.ts'
import { BTN, BTN_MAIN, BTN_QUIET } from './buttons.ts'
import PriorityChip from './PriorityChip.tsx'

/** Phase 36: the job types this form can fill in (the new Send a job screen takes the others). Changing a job shows its own type. */
const FORM_TYPES = TASK_TYPES.filter((t) => t === 'Groom car' || t === 'Other')

interface TaskFormProps {
  /** The question to ask before sending to the picked groomer (see lockQuestion), or null to send straight away. */
  askFor: (assignedTo: string | null, scheduledFor: string | null) => string | null
  /** Everyone on the board; the "For" list shows the active groomers. */
  staff: Staff[]
  /** The jobs on the board, for each groomer's status and how many are waiting for them. */
  tasks: Task[]
  cars: Car[]
  /** Resolves true when the store took it, so the form can clear. */
  onSubmit: (draft: TaskDraft, choice?: LockChoice) => Promise<boolean>
  /** Edit mode: the queued task being changed. Its type stays, and saving never asks the question. */
  editing?: Task
  onCancel?: () => void
  /** A new task's rego filled in already (from search's "Send a job for this rego"). */
  defaultRego?: string
  /** Who a new task is for to begin with (a groomer's id, or null for Any groomer; see defaultFor). Edit mode starts with the task's own. */
  assignedTo?: string | null
  /** A refused send or save, shown here because the page banner sits behind the open panel. */
  error?: string | null
  /** A write is in flight: the buttons are off and say so. */
  busy?: boolean
}

/** "HH:mm" for the time input from a task's Start by or Done by. A booked job's time is read at the yard, otherwise on the device. */
const timeOf = (iso: string | null, booked = false) => (iso ? (booked ? yardClock(iso) : format(new Date(iso), 'HH:mm')) : '')

/** Why the picked day is refused, or null. A booked job being edited may keep the day it already has. */
const dayProblem = (day: string, today: string, editing?: Task): string | null =>
  !day || day === editing?.scheduledFor ? null : bookedDayProblem(day, today)

function readDraft(form: HTMLFormElement, day: string, assignedTo: string | null, editing?: Task): TaskDraft {
  const f = new FormData(form)
  const rego = String(f.get('rego') ?? '').trim().toUpperCase()
  const time = String(f.get('time') ?? '')
  const byDone = f.get('timeKind') === 'doneBy'
  // A picked day is sent as picked (today is simply live); the database and the demo decide what has passed.
  const scheduledFor = day || null
  const oldDay = editing?.scheduledFor ?? null
  // Edit mode shows one time: Start by if there is one, else Done by. Left untouched, it keeps its exact stored
  // value (an overdue job stays overdue), and a Done by the form doesn't show is kept as it was.
  const shownKind = editing?.startBy ? 'startBy' : 'doneBy'
  const shown = editing?.startBy ?? editing?.doneBy ?? null
  const untouched = editing !== undefined && scheduledFor === oldDay && (byDone ? 'doneBy' : 'startBy') === shownKind && time === timeOf(shown, oldDay !== null)
  // A booked day puts the time on that day at the yard. With no day, a time already gone today means tomorrow (00:30 typed at 11pm).
  const at = (hhmm: string) => (scheduledFor ? yardAt(scheduledFor, hhmm) : nextAt(hhmm, new Date()))
  const when = untouched ? shown : time ? at(time) : null
  // A Done by the form doesn't show moves with the job when its day changes, at the same clock time.
  const hiddenDoneBy = editing?.startBy && editing.doneBy ? (scheduledFor === oldDay ? editing.doneBy : at(timeOf(editing.doneBy, oldDay !== null))) : null
  return {
    type: editing?.type ?? (String(f.get('type')) as TaskType),
    details: String(f.get('details') ?? '').trim(),
    rego: rego || null,
    priority: (String(f.get('priority')) || null) as Priority | null,
    startBy: byDone ? null : when,
    doneBy: byDone ? when : hiddenDoneBy,
    assignedTo,
    scheduledFor,
  }
}

/** The office's task form: a new task (asking `ask` first when there is one), or edit mode for a queued task. */
export default function TaskForm({ askFor, staff, tasks, cars, onSubmit, editing, onCancel, defaultRego, assignedTo = null, error, busy = false }: TaskFormProps) {
  const formRef = useRef<HTMLFormElement>(null)
  const [asking, setAsking] = useState(false)
  const [forId, setForId] = useState<string | null>(editing ? editing.assignedTo : assignedTo)
  const [day, setDay] = useState(editing?.scheduledFor ?? '')
  const [priority, setPriority] = useState<Priority | ''>(editing?.priority ?? '')
  // The limits are read when the form opens (ponytail: a form left open past yard midnight keeps yesterday's limit).
  const [{ today, last }] = useState(() => {
    const today = yardDate(new Date())
    return { today, last: lastBookableDay(today) }
  })
  const problem = dayProblem(day, today, editing)
  const future = day > today && !problem
  const dayWords = future ? format(new Date(`${day}T00:00:00`), 'EEEE d MMMM') : ''
  const ask = askFor(forId, future ? day : null)
  // The picker only offers groomers, so no viewer is needed: an admin here would be Office.
  const forName = staffName(staff, forId, 'Any groomer', null)
  // Any groomer first, then each active groomer with their status word and how many are waiting for them.
  const lanes = boardLanes(staff, tasks)
  const options = [
    { id: null, name: 'Any groomer', kind: null, waiting: 0, status: 'First free groomer takes it' },
    ...staff
      .filter((s) => s.role === 'groomer' && s.active)
      .map((s) => {
        // A groomer who is Off shift and holds nothing has no board column, so the waiting count is 0.
        const waiting = lanes.find((l) => l.id === s.id)?.queued.length ?? 0
        return { id: s.id, name: s.name, kind: staffKind(s, tasks), waiting, status: '' }
      }),
  ]
  const headingId = editing ? `edit-${editing.id}-heading` : 'new-task-heading'

  async function send(choice?: LockChoice) {
    const form = formRef.current!
    if ((await onSubmit(readDraft(form, day, forId, editing), choice)) && !editing) {
      form.reset()
      setDay('')
    }
    setAsking(false)
  }

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (problem) return
    if (ask && !editing) setAsking(true)
    else void send()
  }

  return (
    <form ref={formRef} onSubmit={submit} aria-labelledby={headingId} className="space-y-4">
      <h2 id={headingId} className="font-display text-2xl font-bold">
        {editing ? 'Change this job' : 'Send a job'}
      </h2>
      <div className="grid gap-3">
        <label className="grid gap-1">
          <span className="label">Job</span>
          <select name="type" required defaultValue={editing?.type} disabled={editing !== undefined}>
            {(editing ? [editing.type] : FORM_TYPES).map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
        <fieldset role="radiogroup" className="grid gap-1.5">
          <legend className="label mb-1">For</legend>
          {options.map((o) => (
            <label
              key={o.id ?? 'any'}
              className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-sm border border-line bg-surface px-3 has-checked:border-2 has-checked:border-brand has-checked:bg-brand-tint has-checked:px-[11px] has-focus-visible:outline-2 has-focus-visible:outline-brand-text"
            >
              <input type="radio" name="for" value={o.id ?? ''} checked={forId === o.id} onChange={() => setForId(o.id)} className="size-[18px] shrink-0 accent-brand" />
              <span className="whitespace-nowrap">{o.name}</span>
              <span className="ml-auto flex flex-wrap items-center justify-end gap-x-2 text-right text-[13px] text-ink-muted">
                {/* The word and the count are one text run, so a wrapped line never starts with a comma and a screen reader hears "Busy, 2 waiting". */}
                {o.kind ? <StatusDot kind={o.kind} className="text-[13px]">{o.waiting > 0 ? `, ${o.waiting} waiting` : undefined}</StatusDot> : o.status}
              </span>
            </label>
          ))}
        </fieldset>
        <label className="grid gap-1">
          <span className="label">Rego</span>
          <input name="rego" defaultValue={editing?.rego ?? defaultRego ?? ''} autoFocus={editing !== undefined} list={`${headingId}-cars`} placeholder="Pick or type" pattern="[A-Za-z0-9]{1,8}" className="font-mono uppercase placeholder:font-sans placeholder:normal-case" />
        </label>
        <label className="grid gap-1">
          <span className="label">Details</span>
          <input name="details" defaultValue={editing?.details} placeholder="e.g. customer picking up at 3pm" maxLength={200} />
        </label>
        <div className="grid gap-1">
          <div className="flex items-center gap-2">
            <label htmlFor={`${headingId}-priority`} className="label">
              Priority
            </label>
            <PriorityChip priority={priority || null} />
          </div>
          <select id={`${headingId}-priority`} name="priority" value={priority} onChange={(e) => setPriority(e.target.value as Priority | '')}>
            <option value="">Not set (Medium)</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
        </div>
        <div className="grid gap-1">
          <label className="grid gap-1">
            <span className="label">Day</span>
            <input
              type="date"
              name="day"
              value={day}
              min={editing?.scheduledFor && editing.scheduledFor < today ? editing.scheduledFor : today}
              max={last}
              onChange={(e) => setDay(e.target.value)}
              aria-describedby={`${headingId}-day-note`}
              aria-invalid={problem ? true : undefined}
              className="min-w-0 max-w-full font-mono"
            />
          </label>
          <p id={`${headingId}-day-note`} role={problem ? 'alert' : undefined} className={`text-sm ${problem ? 'text-alert' : 'text-ink-muted'}`}>
            {problem ?? (future ? `Shows on the board on ${dayWords}. It's in the Calendar until then.` : null)}
          </p>
        </div>
        <fieldset className="grid gap-1">
          <legend className="label mb-1">{future ? `Time on ${dayWords}` : 'Time today'}</legend>
          <div className="flex gap-2">
            <select name="timeKind" aria-label="Time kind" defaultValue={editing?.startBy ? 'startBy' : 'doneBy'}>
              <option value="doneBy">Done by</option>
              <option value="startBy">Start by</option>
            </select>
            <input type="time" name="time" aria-label="Time" defaultValue={timeOf(editing?.startBy ?? editing?.doneBy ?? null, editing?.scheduledFor != null)} className="min-w-0 flex-1 font-mono" />
          </div>
        </fieldset>
      </div>
      <datalist id={`${headingId}-cars`}>
        {cars.map((c) => (
          <option key={c.rego} value={c.rego}>
            {c.colour} {c.make}
          </option>
        ))}
      </datalist>

      {error && (
        <p role="alert" className="text-sm text-alert">
          {error}
        </p>
      )}
      {asking ? (
        <div role="alertdialog" aria-labelledby="lock-text" className="space-y-3 rounded-md border border-alert bg-overdue-tint p-3">
          <p id="lock-text" className="font-semibold">
            {ask}
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" autoFocus className={BTN_MAIN} onClick={() => send('queue')} disabled={busy}>
              {busy ? 'Sending…' : 'Add to queue'}
            </button>
            <button type="button" className={BTN} onClick={() => send('self')} disabled={busy}>
              I'll sort it myself
            </button>
            <button type="button" className={`${BTN_QUIET} text-sm`} onClick={() => setAsking(false)}>
              Back
            </button>
          </div>
        </div>
      ) : editing ? (
        <div className="flex flex-wrap gap-2">
          <button type="submit" className={`${BTN_MAIN} min-h-11`} disabled={busy}>
            {busy ? 'Saving…' : 'Save changes'}
          </button>
          <button type="button" className={`${BTN} min-h-11`} onClick={onCancel}>
            Back
          </button>
        </div>
      ) : (
        <button type="submit" className={`${BTN_MAIN} min-h-11 w-full`} disabled={busy}>
          {busy ? 'Sending…' : `Send to ${forName}`}
        </button>
      )}
    </form>
  )
}
