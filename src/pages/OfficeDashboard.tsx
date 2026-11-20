import { RotateCcw } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import TaskCard, { BTN } from '../components/TaskCard.tsx'
import TaskForm from '../components/TaskForm.tsx'
import YardMap from '../components/YardMap.tsx'
import type { TaskDraft } from '../data/store.ts'
import { can, canCancel } from '../domain/permissions.ts'
import { doneToday, queueOrder, type LockChoice } from '../domain/queue.ts'
import type { Task } from '../domain/types.ts'
import { groomerStatus } from '../lib/status.ts'
import { useApp, useMe } from '../state.tsx'

/** The office dashboard, desktop-first: Eyad's status, the new task form, the task board and view-only yards. */
export default function OfficeDashboard() {
  const { state, now, act } = useApp()
  const me = useMe()
  const [sent, setSent] = useState<string | null>(null)
  const groomer = state.staff.find((s) => s.role === 'groomer')?.name ?? 'The groomer'
  const inProgress = state.tasks.filter((t) => t.status === 'in_progress')
  const queued = queueOrder(state.tasks, state.staff)
  const done = doneToday(state.tasks, now)
  const flagged = state.tasks.filter((t) => t.flagged).sort((a, b) => Date.parse(b.finishedAt!) - Date.parse(a.finishedAt!))
  const status = groomerStatus(groomer, state.tasks)
  const busy = status.kind === 'busy' ? status.task : undefined
  const dot = { busy: 'bg-red', waiting: 'bg-soon', free: 'bg-free' }[status.kind]

  async function create(draft: TaskDraft, choice?: LockChoice) {
    let taskId: string | null = null
    const next = await act(async (store) => {
      const created = await store.createTask(me.id, draft, choice)
      taskId = created.taskId
      return created.state
    })
    if (!next) return false
    if (!taskId) {
      setSent("Logged: you're sorting it yourself.")
    } else {
      const place = queueOrder(next.tasks, next.staff).findIndex((t) => t.id === taskId)
      const busyNow = next.tasks.some((t) => t.status === 'in_progress')
      setSent(
        place === 0 && !busyNow
          ? `Sent to ${groomer}. It's up now.`
          : place === 0
            ? `Sent to ${groomer}. It's next in his queue.`
            : `Sent to ${groomer}. It's number ${place + 1} in his queue.`,
      )
    }
    return true
  }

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

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <section aria-label="Groomer status" className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-line bg-surface p-4">
        <p className="flex items-center gap-3 font-display text-2xl font-bold">
          <span className={`size-3 rounded-full ${dot}`} aria-hidden />
          {busy ? (
            <span>
              {status.text}
              {busy.rego && <span className="font-mono"> {busy.rego}</span>}
            </span>
          ) : (
            <span className={status.kind === 'free' ? 'text-free' : undefined}>{status.text}</span>
          )}
        </p>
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
            <TaskForm isBusy={busy !== undefined} cars={state.cars} onSubmit={create} />
          ) : (
            <p className="rounded-md border border-line bg-surface p-4 text-ink-muted">The office sends tasks from here. You're signed in as {me.name}.</p>
          )}
          <p role="status" className="font-semibold">
            {sent}
          </p>
        </div>

        <section aria-label="Task board" className="grid content-start gap-6 sm:grid-cols-2">
          <Column title="In progress" tasks={inProgress} empty="Nothing on the go." action={cancelButton} />
          <Column title="Queued" tasks={queued} empty="Nothing waiting. Nice." action={cancelButton} ordered />
          <Column title="Done today" tasks={done} empty="Nothing finished yet today." />
          <Column title="Flagged" tasks={flagged} empty="No problems flagged." />
        </section>
      </div>

      <div className="max-w-3xl">
        <YardMap />
      </div>
    </div>
  )
}

interface ColumnProps {
  title: string
  tasks: Task[]
  empty: string
  ordered?: boolean
  action?: (task: Task) => ReactNode
}

function Column({ title, tasks, empty, ordered = false, action }: ColumnProps) {
  const List = ordered ? 'ol' : 'ul'
  return (
    <div className="space-y-3">
      <h2 className="label">
        {title} ({tasks.length})
      </h2>
      {tasks.length ? (
        <List className="space-y-3">
          {tasks.map((t) => (
            <li key={t.id}>
              <TaskCard task={t}>{action?.(t)}</TaskCard>
            </li>
          ))}
        </List>
      ) : (
        <p className="text-sm text-ink-muted">{empty}</p>
      )}
    </div>
  )
}
