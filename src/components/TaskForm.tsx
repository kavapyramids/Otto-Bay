import { format } from 'date-fns'
import { useState, type FormEvent } from 'react'
import type { TaskDraft } from '../data/store.ts'
import type { LockChoice } from '../domain/queue.ts'
import { PICK_FUEL, SAY_JOB_DETAILS, sendEffect } from '../domain/jobs.ts'
import type { Car, Fuel, Priority, Staff, Task, TaskType, Yard } from '../domain/types.ts'
import { ANY_MECHANIC, forGroups, movedWords, settleFor, type ForChoice } from '../domain/forList.ts'
import { boardLanes, staffKind } from '../lib/lanes.ts'
import StatusDot from './StatusDot.tsx'
import { yardDate } from '../../supabase/functions/_shared/alertRules.ts'
import { bookedDayProblem, lastBookableDay } from '../domain/calendar.ts'
import { nextAt, yardAt, yardClock } from '../lib/time.ts'
import { BTN, BTN_MAIN, BTN_QUIET } from './buttons.ts'
import { Clock } from 'lucide-react'
import CarField, { EffectLine } from './CarField.tsx'
import JobTypeButtons from './JobTypeButtons.tsx'
import MoveCarFields, { OTHER, type MoveFieldsState } from './MoveCarFields.tsx'
import PriorityButtons from './PriorityButtons.tsx'
import { segment } from './buttons.ts'
import { tidyRego } from '../lib/search.ts'

interface TaskFormProps {
  /** The question to ask before sending to the picked groomer (see lockQuestion), or null to send straight away. */
  askFor: (assignedTo: string | null, scheduledFor: string | null) => string | null
  /** Everyone on the board; the "For" list shows the active groomers. */
  staff: Staff[]
  /** The jobs on the board, for each groomer's status and how many are waiting for them. */
  tasks: Task[]
  cars: Car[]
  /** The yards, for where a car is now and where a Move car job goes. */
  yards?: Yard[]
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

/** What the form holds that is not a plain text box: the job's own fields. */
interface JobState {
  type: TaskType
  fuel: Fuel | ''
  /** Groom only: "Fill the tank too". */
  tick: boolean
  move: MoveFieldsState
}

const whereOf = (yard: string | null | undefined, place: string | null | undefined) => (yard ? { to: yard, place: '' } : place ? { to: OTHER, place } : { to: '', place: '' })

const jobOf = (t?: Task): JobState => ({
  type: t?.type ?? 'Groom car',
  fuel: t?.fuel ?? '',
  tick: t?.type === 'Groom car' && !!t.fuel,
  move: { to: whereOf(t?.moveToYard, t?.moveToPlace), back: !!t?.backRego, backRego: t?.backRego ?? '', backTo: whereOf(t?.backToYard, t?.backToPlace) },
})

/** The job's own fields for the store: only the ones this type uses (the store cleans and checks them again). */
function jobFields(j: JobState): Pick<TaskDraft, 'fuel' | 'moveToYard' | 'moveToPlace' | 'backRego' | 'backToYard' | 'backToPlace'> {
  const yard = (w: { to: string }) => (w.to && w.to !== OTHER ? w.to : null)
  const place = (w: { to: string; place: string }) => (w.to === OTHER ? w.place.trim() || null : null)
  const move = j.type === 'Move car'
  const back = move && j.move.back && tidyRego(j.move.backRego)
  return {
    fuel: j.type === 'Fill tank' || (j.type === 'Groom car' && j.tick) ? j.fuel || null : null,
    moveToYard: move ? yard(j.move.to) : null,
    moveToPlace: move ? place(j.move.to) : null,
    backRego: back || null,
    backToYard: back ? yard(j.move.backTo) : null,
    backToPlace: back ? place(j.move.backTo) : null,
  }
}

interface Entered {
  job: JobState
  rego: string
  details: string
  priority: Priority | ''
  day: string
  kind: 'startBy' | 'doneBy'
  time: string
  forId: string | null
  /** The For pick is on the mechanics' side (Any mechanic or a named mechanic). */
  mechanics: boolean
}

function readDraft(e: Entered, editing?: Task): TaskDraft {
  const rego = tidyRego(e.rego)
  const byDone = e.kind === 'doneBy'
  // A picked day is sent as picked (today is simply live); the database and the demo decide what has passed.
  const scheduledFor = e.day || null
  const oldDay = editing?.scheduledFor ?? null
  // Edit mode shows one time: Start by if there is one, else Done by. Left untouched, it keeps its exact stored
  // value (an overdue job stays overdue), and a Done by the form doesn't show is kept as it was.
  const shownKind = editing?.startBy ? 'startBy' : 'doneBy'
  const shown = editing?.startBy ?? editing?.doneBy ?? null
  const untouched = editing !== undefined && scheduledFor === oldDay && e.kind === shownKind && e.time === timeOf(shown, oldDay !== null)
  // A booked day puts the time on that day at the yard. With no day, a time already gone today means tomorrow (00:30 typed at 11pm).
  const at = (hhmm: string) => (scheduledFor ? yardAt(scheduledFor, hhmm) : nextAt(hhmm, new Date()))
  // "Now" (no time) saves no time at all.
  const when = untouched ? shown : e.time ? at(e.time) : null
  // A Done by the form doesn't show moves with the job when its day changes, at the same clock time.
  const hiddenDoneBy = editing?.startBy && editing.doneBy ? (scheduledFor === oldDay ? editing.doneBy : at(timeOf(editing.doneBy, oldDay !== null))) : null
  return {
    type: editing?.type ?? e.job.type,
    details: e.details.trim(),
    rego: rego || null,
    priority: e.priority || null,
    startBy: byDone ? null : when,
    doneBy: byDone ? when : hiddenDoneBy,
    assignedTo: e.forId === ANY_MECHANIC ? null : e.forId,
    team: e.mechanics ? 'service' : 'groomers',
    scheduledFor,
    ...jobFields(editing ? { ...e.job, type: editing.type } : e.job),
  }
}

/** Half or Full, one pressed. */
function FuelButtons({ label, value, onPick, problem }: { label: string; value: Fuel | ''; onPick: (f: Fuel) => void; problem?: string | null }) {
  return (
    <div className="grid gap-1">
      <div role="group" aria-label={label} aria-invalid={problem ? true : undefined} className="flex max-w-60 overflow-hidden rounded-sm border border-line">
        {(['half', 'full'] as const).map((f) => (
          <button key={f} type="button" aria-pressed={value === f} onClick={() => onPick(f)} className={`${segment(value === f)} flex-1 px-3`}>
            {f === 'half' ? 'Half' : 'Full'}
          </button>
        ))}
      </div>
      {problem && (
        <p role="alert" className="text-sm text-alert">
          {problem}
        </p>
      )}
    </div>
  )
}

/** One row of the For list: the name, and a person's status word and waiting count (a shared queue says who takes it). */
function ForRadio({ option: o, checked, onPick, tasks, waiting }: { option: ForChoice; checked: boolean; onPick: (id: string | null) => void; tasks: Task[]; waiting: number }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-sm border border-line bg-surface px-3 has-checked:border-2 has-checked:border-brand has-checked:bg-brand-tint has-checked:px-[11px] has-focus-visible:outline-2 has-focus-visible:outline-brand-text">
      <input type="radio" name="for" value={o.id ?? ''} checked={checked} onChange={() => onPick(o.id)} className="size-[18px] shrink-0 accent-brand" />
      <span className="whitespace-nowrap">{o.name}</span>
      <span className="ml-auto flex flex-wrap items-center justify-end gap-x-2 text-right text-[13px] text-ink-muted">
        {/* The word and the count are one text run, so a wrapped line never starts with a comma and a screen reader hears "Busy, 2 waiting". */}
        {o.person ? <StatusDot kind={staffKind(o.person, tasks)} className="text-[13px]">{waiting > 0 ? `, ${waiting} waiting` : undefined}</StatusDot> : `First free ${o.side === 'groomers' ? 'groomer' : 'mechanic'} takes it`}
      </span>
    </label>
  )
}

/** The office's Send a job form: a new job (asking `ask` first when there is one), or edit mode for a queued job. */
export default function TaskForm(props: TaskFormProps) {
  // A sent job starts the form again from empty: a fresh mount is the whole reset.
  const [round, setRound] = useState(0)
  const { onSubmit, editing } = props
  const submit = async (draft: TaskDraft, choice?: LockChoice) => {
    const ok = await onSubmit(draft, choice)
    if (ok && !editing) setRound((n) => n + 1)
    return ok
  }
  return <TaskFormBody key={round} {...props} onSubmit={submit} />
}

function TaskFormBody({ askFor, staff, tasks, cars, yards = [], onSubmit, editing, onCancel, defaultRego, assignedTo = null, error, busy = false }: TaskFormProps) {
  const [asking, setAsking] = useState(false)
  // Said when picking a job type moved the choice to that side's shared queue; gone as soon as someone is picked.
  const [movedNote, setMovedNote] = useState('')
  const [forId, setForId] = useState<string | null>(editing ? (editing.team === 'service' ? (editing.assignedTo ?? ANY_MECHANIC) : editing.assignedTo) : assignedTo)
  const [job, setJob] = useState<JobState>(() => jobOf(editing))
  const [rego, setRego] = useState(editing?.rego ?? defaultRego ?? '')
  const [details, setDetails] = useState(editing?.details ?? '')
  const [day, setDay] = useState(editing?.scheduledFor ?? '')
  const [priority, setPriority] = useState<Priority | ''>(editing?.priority ?? '')
  const [kind, setKind] = useState<'startBy' | 'doneBy'>(editing ? (editing.startBy ? 'startBy' : 'doneBy') : 'startBy')
  const [time, setTime] = useState(timeOf(editing?.startBy ?? editing?.doneBy ?? null, editing?.scheduledFor != null))
  // The limits are read when the form opens (ponytail: a form left open past yard midnight keeps yesterday's limit).
  const [{ today, last }] = useState(() => {
    const today = yardDate(new Date())
    return { today, last: lastBookableDay(today) }
  })
  const problem = dayProblem(day, today, editing)
  const future = day > today && !problem
  const dayWords = future ? format(new Date(`${day}T00:00:00`), 'EEEE d MMMM') : ''
  const type = editing?.type ?? job.type
  // Groomers and Mechanics, each with its shared queue first (owner, 16 Dec 2026), only the sides this job type allows.
  const lanes = boardLanes(staff, tasks)
  const groups = forGroups(type, staff)
  const { pick: picked } = settleFor(groups, forId)
  const ask = askFor(picked.id, future ? day : null)
  // Pick Half or Full is shown beside the Half and Full buttons, not down by Send.
  const fuelProblem = error === PICK_FUEL && !job.fuel ? error : null
  // Say what needs doing is shown beside the Job details box too.
  const detailsProblem = error === SAY_JOB_DETAILS && !details.trim() ? error : null
  const headingId = editing ? `edit-${editing.id}-heading` : 'new-task-heading'
  const car = cars.find((c) => c.rego === tidyRego(rego))
  const setJobPart = (part: Partial<JobState>) => setJob((j) => ({ ...j, ...part }))
  // A paused job keeps who it is for, its team and its day (editTask refuses all three); Hand over is how it changes hands.
  const locked = !!editing?.pausedAt
  const entered = (): Entered => ({ job, rego, details, priority, day, kind, time, forId: locked ? editing.assignedTo : picked.id, mechanics: locked ? editing.team === 'service' : picked.side === 'mechanics' })

  function pickType(t: TaskType) {
    const { pick, moved } = settleFor(forGroups(t, staff), forId)
    setForId(pick.id)
    setMovedNote(moved ? movedWords(t, pick) : '')
    setJobPart({ type: t })
  }

  async function send(choice?: LockChoice) {
    await onSubmit(readDraft(entered(), editing), choice)
    setAsking(false)
  }

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (problem) return
    if (ask && !editing) setAsking(true)
    else void send()
  }

  return (
    <form onSubmit={submit} aria-labelledby={headingId} className="space-y-4">
      <h2 id={headingId} className="font-display text-2xl font-bold">
        {editing ? 'Change this job' : 'Send a job'}
      </h2>
      <div className="grid gap-4">
        {locked && <p className="text-sm text-ink-muted">This job is paused, so who it is for and its day are fixed. To give it to someone else, use Hand over on the board.</p>}
        <fieldset role="radiogroup" disabled={locked} className="grid gap-3">
          <legend className="label mb-1">For</legend>
          {groups.map((g) => (
            <div key={g.side} className="grid gap-1.5">
              <h3 className="font-display text-base font-semibold">{g.title}</h3>
              {g.choices.map((o) => (
                <ForRadio key={o.id ?? 'any'} option={o} checked={picked.id === o.id} onPick={(id) => { setForId(id); setMovedNote('') }} tasks={tasks} waiting={lanes.find((l) => l.id === o.id && o.person)?.queued.length ?? 0} />
              ))}
            </div>
          ))}
          {/* Always on the page, so a screen reader hears the line when it appears. */}
          <p aria-live="polite" className="text-sm text-ink-muted empty:hidden">
            {movedNote || null}
          </p>
        </fieldset>
        <div className="grid gap-1">
          <span className="label">Job</span>
          <JobTypeButtons value={type} onPick={pickType} only={editing !== undefined} />
        </div>
        <CarField id="car" label="Car" value={rego} onChange={setRego} cars={cars} yards={yards} tasks={tasks} autoFocus={editing !== undefined} readOnly={editing !== undefined && (type === 'Groom car' || type === 'Service')} unlisted={type === 'Move car' ? '' : 'It can still be sent, and no status will change.'} />
        {(car || type !== 'Move car') && <EffectLine text={sendEffect(type, car)} />}
        {type === 'Groom car' && (
          <div className="grid gap-2">
            <label className="flex min-h-11 w-fit cursor-pointer items-center gap-2.5">
              <input type="checkbox" checked={job.tick} onChange={(e) => setJobPart({ tick: e.target.checked, fuel: e.target.checked ? job.fuel || 'half' : job.fuel })} className="size-[18px] accent-brand" />
              Fill the tank too
            </label>
            {job.tick && <FuelButtons label="How much fuel" value={job.fuel} onPick={(fuel) => setJobPart({ fuel })} problem={fuelProblem} />}
          </div>
        )}
        {type === 'Fill tank' && (
          <div className="grid gap-1">
            <span className="label">How much</span>
            <FuelButtons label="How much fuel" value={job.fuel} onPick={(fuel) => setJobPart({ fuel })} problem={fuelProblem} />
          </div>
        )}
        {type === 'Service' && (
          <label className="grid gap-1">
            <span className="label">Job details</span>
            <textarea value={details} maxLength={200} rows={3} required placeholder="e.g. check engine light is on" aria-invalid={detailsProblem ? true : undefined} onChange={(e) => setDetails(e.target.value)} />
            {detailsProblem && (
              <span role="alert" className="text-sm text-alert">
                {detailsProblem}
              </span>
            )}
          </label>
        )}
        {type === 'Move car' && <MoveCarFields id="move" state={job.move} onChange={(move) => setJobPart({ move })} car={car} cars={cars} yards={yards} tasks={tasks} />}
        <div className="grid gap-1">
          <span className="label">Priority</span>
          <PriorityButtons label="Priority" value={priority || 'medium'} onPick={setPriority} />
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
              disabled={locked}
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
            <select aria-label="Time kind" value={kind} onChange={(e) => setKind(e.target.value as 'startBy' | 'doneBy')}>
              <option value="startBy">Start by</option>
              <option value="doneBy">Done by</option>
            </select>
            {/* The box itself reads "Now" while it is empty (and not being typed in): Now is no time at all, so nothing is saved
                and the job is up as soon as it is sent. A picked time shows a Now button to go back. */}
            <div className="relative min-w-0 flex-1">
              <input type="time" aria-label="Time" value={time} onChange={(e) => setTime(e.target.value)} className={`peer w-full font-mono ${time === '' ? 'text-transparent focus:text-ink' : ''}`} />
              {time === '' && (
                <span aria-hidden className="pointer-events-none absolute inset-y-0 left-3 flex items-center gap-2 peer-focus:hidden">
                  <Clock className="size-4 text-ink-muted" />
                  Now
                </span>
              )}
            </div>
            {time !== '' && (
              <button type="button" onClick={() => setTime('')} className={`${BTN} min-h-11 px-3`}>
                Now
              </button>
            )}
          </div>
        </fieldset>
        {type !== 'Service' && (
          <label className="grid gap-1">
            <span className="label">Details</span>
            <input value={details} onChange={(e) => setDetails(e.target.value)} placeholder="e.g. customer picking up at 3pm" maxLength={200} />
          </label>
        )}
      </div>

      {error && error !== PICK_FUEL && !detailsProblem && (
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
          {busy ? 'Sending…' : `Send to ${picked.name}`}
        </button>
      )}
    </form>
  )
}
