import { CircleCheck, RotateCcw } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router'
import GroomersPanel from '../components/GroomersPanel.tsx'
import TaskCard, { BTN, RegoPlate } from '../components/TaskCard.tsx'
import TaskForm from '../components/TaskForm.tsx'
import YardMap from '../components/YardMap.tsx'
import type { TaskDraft } from '../data/store.ts'
import { readyCars } from '../domain/cars.ts'
import { can, canCancel, canEdit, canRelease } from '../domain/permissions.ts'
import { defaultFor, doneToday, isBusy, queueOrder, type LockChoice, type TaskChanges } from '../domain/queue.ts'
import type { Priority, Task } from '../domain/types.ts'
import { carPlace } from '../lib/slots.ts'
import { anyWaiting, boardRows, lockQuestion, updatedMessage } from '../lib/status.ts'
import { useApp, useMe } from '../state.tsx'

/** The office dashboard, desktop-first: each groomer's status, the new task form, the task board and view-only yards. */
export default function OfficeDashboard() {
  const { state, now, act } = useApp()
  const me = useMe()
  const [sent, setSent] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  // After Save or Back the form goes away; focus goes back to that card's Edit button instead of the page top.
  const refocusEdit = useRef<string | null>(null)
  useEffect(() => {
    if (editingId !== null || !refocusEdit.current) return
    document.getElementById(`edit-${refocusEdit.current}`)?.focus()
    refocusEdit.current = null
  })
  const closeEdit = (id: string) => {
    refocusEdit.current = id
    setEditingId(null)
  }
  // Search's "Send a job for GBX123 anyway" lands here with ?rego=. Only a valid rego is used.
  const [params, setParams] = useSearchParams()
  const askedRego = params.get('rego')
  const prefill = askedRego && /^[A-Z0-9]{1,8}$/.test(askedRego) ? askedRego : undefined
  const inProgress = state.tasks.filter((t) => t.status === 'in_progress')
  const queued = queueOrder(state.tasks, state.staff)
  const done = doneToday(state.tasks, now)
  const flagged = state.tasks.filter((t) => t.flagged).sort((a, b) => Date.parse(b.finishedAt!) - Date.parse(a.finishedAt!))
  const rows = boardRows(state.staff, state.tasks)
  const waiting = anyWaiting(state.tasks)
  const groomers = state.staff.filter((s) => s.role === 'groomer' && s.active)
  const dot = { busy: 'bg-red', free: 'bg-free', break: 'bg-soon' }
  const nameOf = (id: string | null) => state.staff.find((s) => s.id === id)?.name ?? 'Any groomer'

  /** "Sent to Eyad. It's number 2 in Eyad's queue." Any groomer has no queue of its own, so no place is given. */
  function placeMessage(tasks: Task[], taskId: string, id: string | null, sentence: (name: string, place: number, busy: boolean) => string) {
    if (id === null) return null
    const place = queueOrder(tasks.filter((t) => t.assignedTo === id), state.staff).findIndex((t) => t.id === taskId)
    return sentence(nameOf(id), place, isBusy(tasks, id))
  }

  async function create(draft: TaskDraft, choice?: LockChoice) {
    let taskId: string | null = null
    const next = await act(async (store) => {
      const created = await store.createTask(me.id, draft, choice)
      taskId = created.taskId
      return created.state
    })
    if (!next) return false
    if (askedRego) {
      const rest = new URLSearchParams(params)
      rest.delete('rego')
      setParams(rest, { replace: true, preventScrollReset: true })
    }
    if (!taskId) {
      setSent("Logged: you're sorting it yourself.")
    } else {
      const msg = placeMessage(next.tasks, taskId, draft.assignedTo, (name, place, busy) => {
        const first = place === 0 ? (busy ? `It's next in ${name}'s queue.` : "It's up now.") : `It's number ${place + 1} in ${name}'s queue.`
        return `Sent to ${name}. ${first}`
      })
      setSent(msg ?? 'Sent to Any groomer. Any groomer can take it.')
    }
    return true
  }

  async function save(task: Task, changes: TaskChanges) {
    const next = await act((store) => store.updateTask(me.id, task.id, changes, task.editedAt))
    if (!next) return false
    // A priority tap on another card leaves an open edit form alone.
    if (task.id === editingId) closeEdit(task.id)
    setSent(placeMessage(next.tasks, task.id, changes.assignedTo, (name, place, busy) => updatedMessage(name, place, busy)) ?? "Updated. It's for Any groomer.")
    return true
  }

  const changesOf = (t: Task): TaskChanges => ({
    details: t.details,
    rego: t.rego,
    priority: t.priority,
    startBy: t.startBy,
    doneBy: t.doneBy,
    assignedTo: t.assignedTo,
  })
  const forId = defaultFor(state.staff)

  async function reset() {
    if (window.confirm('Reset the demo? This clears every task and puts the cars back.')) {
      if (await act((store) => store.reset(me.id))) setSent(null)
    }
  }

  const cancelButton = (t: Task) =>
    canCancel(me, t) && (
      <button type="button" className={BTN} onClick={() => act((store) => store.cancelTask(me.id, t.id))}>
        Cancel
      </button>
    )

  // Tracy and RJ can put a job left in progress back, to the same groomer or another (or Any groomer), then Cancel.
  const release = (t: Task, to: string | null) => act((store) => store.releaseTask(me.id, t.id, to))
  const inProgressActions = (t: Task) => (
    <>
      {canRelease(me) && (
        <>
          <button type="button" className={BTN} onClick={() => release(t, t.assignedTo)}>
            Put back in queue
          </button>
          <select
            aria-label={`Give ${t.type}${t.rego ? ` ${t.rego}` : ''} to another groomer`}
            value=""
            onChange={(e) => release(t, e.target.value === 'any' ? null : e.target.value)}
            className="w-auto"
          >
            <option value="" disabled>
              Give to another groomer
            </option>
            {groomers
              .filter((g) => g.id !== t.assignedTo)
              .map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            <option value="any">Any groomer</option>
          </select>
        </>
      )}
      {cancelButton(t)}
    </>
  )

  // Queued cards: Tracy and RJ get the one-tap priority; whoever may edit gets Edit; then Cancel.
  const queuedActions = (t: Task) => (
    <>
      {can(me, 'reprioritise') && (
        <PriorityButtons
          label={`Set priority for ${t.type}${t.rego ? ` ${t.rego}` : ''}`}
          value={t.priority ?? 'medium'}
          onPick={(priority) => void save(t, { ...changesOf(t), priority })}
        />
      )}
      {canEdit(me, t) && (
        <button type="button" id={`edit-${t.id}`} className={BTN} onClick={() => setEditingId(t.id)}>
          Edit
        </button>
      )}
      {cancelButton(t)}
    </>
  )

  const queuedItem = (t: Task) =>
    t.id === editingId ? (
      // Re-keyed when someone else edits the job, so this form never saves over their change with old values.
      <TaskForm key={t.editedAt ?? 'new'} askFor={() => null} staff={state.staff} cars={state.cars} editing={t} onCancel={() => closeEdit(t.id)} onSubmit={(draft) => save(t, draft)} />
    ) : (
      <TaskCard task={t}>{queuedActions(t)}</TaskCard>
    )

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <section aria-label="Groomer status" className="flex flex-wrap items-start justify-between gap-3 rounded-md border border-line bg-surface p-4">
        <div className="space-y-1 font-display text-2xl font-bold">
          <ul className="space-y-1">
            {rows.map((r) => (
              <li key={r.id} className="flex items-center gap-3">
                <span className={`size-3 shrink-0 rounded-full ${dot[r.kind]}`} aria-hidden />
                <span className={r.kind === 'free' ? 'text-free' : undefined}>{r.text}</span>
              </li>
            ))}
          </ul>
          {!rows.length && <p>No groomer on shift</p>}
          {waiting && <p className="text-lg font-semibold text-ink-muted">{waiting}</p>}
        </div>
        <p className="flex items-center gap-4 text-ink-muted">
          <span>{queued.length} queued</span>
          {me.role === 'gm' && (
            <button type="button" onClick={reset} className="flex items-center gap-1 text-sm underline hover:text-ink">
              <RotateCcw className="size-4" aria-hidden />
              Reset demo data
            </button>
          )}
        </p>
      </section>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
        <div className="space-y-3">
          {can(me, 'createTask') ? (
            // Re-keyed by the prefilled rego, so a new search result fills a fresh form.
            <TaskForm key={prefill ?? ''} askFor={(id) => lockQuestion(state.staff, state.tasks, id)} staff={state.staff} cars={state.cars} onSubmit={create} defaultRego={prefill} assignedTo={forId} />
          ) : (
            <p className="rounded-md border border-line bg-surface p-4 text-ink-muted">The office sends tasks from here. You're signed in as {me.name}.</p>
          )}
          <p role="status" className="font-semibold">
            {sent}
          </p>
        </div>

        <section aria-label="Task board" className="grid content-start gap-6 sm:grid-cols-2">
          <Column title="In progress" tasks={inProgress} empty="Nothing on the go." action={inProgressActions} />
          <Column title="Queued" tasks={queued} empty="Nothing waiting. Nice." item={queuedItem} ordered />
          <Column title="Done today" tasks={done} empty="Nothing finished yet today." />
          <Column title="Flagged" tasks={flagged} empty="No problems flagged." />
        </section>
      </div>

      <GroomersPanel />

      <div className="max-w-3xl space-y-8">
        <ReadyCars />
        <YardMap />
      </div>
    </div>
  )
}

/** For sales: the cars the groomers have cleaned and that are ready to show or hand over. Each rego opens it on the map. */
function ReadyCars() {
  const { state } = useApp()
  const ready = readyCars(state.cars, state.tasks, state.yards)
  return (
    <section aria-labelledby="ready-heading" className="space-y-3">
      <h2 id="ready-heading" className="flex items-center gap-2 font-display text-xl font-semibold">
        <CircleCheck className="size-5 text-free" aria-hidden />
        Ready cars ({ready.length})
      </h2>
      {ready.length ? (
        <ul className="grid gap-2 sm:grid-cols-2">
          {ready.map((c) => (
            <li key={c.rego} className="flex flex-wrap items-center gap-2 rounded-md border border-line bg-surface px-3 py-2">
              <RegoPlate rego={c.rego} />
              <span className="text-sm text-ink-muted">{carPlace(c, state.yards)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-ink-muted">No cars ready yet.</p>
      )}
    </section>
  )
}

interface ColumnProps {
  title: string
  tasks: Task[]
  empty: string
  ordered?: boolean
  action?: (task: Task) => ReactNode
  /** Replaces the plain card, e.g. the queued column's edit form. */
  item?: (task: Task) => ReactNode
}

const PRIORITIES: Priority[] = ['high', 'medium', 'low']
const PRIORITY_LABELS: Record<Priority, string> = { high: 'High', medium: 'Medium', low: 'Low' }

/** Tracy and RJ's one-tap priority on a queued card. Blank priority shows as Medium, the same as the queue treats it. */
function PriorityButtons({ label, value, onPick }: { label: string; value: Priority; onPick: (p: Priority) => void }) {
  return (
    <div role="group" aria-label={label} className="flex overflow-hidden rounded-sm border border-line">
      {PRIORITIES.map((p) => (
        <button
          key={p}
          type="button"
          aria-pressed={p === value}
          // Not disabled: the focused button stays focusable after the tap re-sorts the board.
          onClick={() => p !== value && onPick(p)}
          className={`px-3 py-2 text-sm font-semibold ${p === value ? 'bg-ink text-surface' : 'bg-surface text-ink hover:bg-surface-alt'}`}
        >
          {PRIORITY_LABELS[p]}
        </button>
      ))}
    </div>
  )
}

function Column({ title, tasks, empty, ordered = false, action, item }: ColumnProps) {
  const List = ordered ? 'ol' : 'ul'
  return (
    <div className="space-y-3">
      <h2 className="label">
        {title} ({tasks.length})
      </h2>
      {tasks.length ? (
        <List className="space-y-3">
          {tasks.map((t) => (
            <li key={t.id}>{item ? item(t) : <TaskCard task={t}>{action?.(t)}</TaskCard>}</li>
          ))}
        </List>
      ) : (
        <p className="text-sm text-ink-muted">{empty}</p>
      )}
    </div>
  )
}
