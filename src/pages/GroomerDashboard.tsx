import { useState } from 'react'
import FinishDialog from '../components/FinishDialog.tsx'
import TaskCard, { BTN_MAIN } from '../components/TaskCard.tsx'
import YardMap from '../components/YardMap.tsx'
import { can } from '../domain/permissions.ts'
import { doneToday, nowTask, queueOrder, type FinishDetails } from '../domain/queue.ts'
import type { Task } from '../domain/types.ts'
import { useApp, useMe } from '../state.tsx'

const title = (t: Task) => `${t.type}${t.rego ? ` ${t.rego}` : ''}`

/** Eyad's dashboard, phone-first: Now, Up next, Done today and the yards. */
export default function GroomerDashboard() {
  const { state, now, act, error } = useApp()
  const me = useMe()
  // The id of the task being finished, so the dialog never reopens on a different task.
  const [finishingId, setFinishingId] = useState<string | null>(null)
  const current = nowTask(state.tasks, state.staff)
  const upNext = queueOrder(state.tasks, state.staff).filter((t) => t.id !== current?.id)
  const done = doneToday(state.tasks, now)
  const isGroomer = can(me, 'startTask')

  async function finish(details: FinishDetails) {
    if (current && (await act((store) => store.finishTask(me.id, current.id, details)))) setFinishingId(null)
  }

  return (
    <div className="mx-auto max-w-xl space-y-8">
      {!isGroomer && (
        <p className="rounded-md border border-line bg-surface p-3 text-sm text-ink-muted">You're seeing Eyad's screen. Only Eyad can start and finish tasks.</p>
      )}

      <section aria-labelledby="now-heading" className="space-y-3">
        <h2 id="now-heading" className="label">
          Now
        </h2>
        {current ? (
          <TaskCard task={current} big>
            {isGroomer && current.status === 'queued' && (
              <button type="button" className={`${BTN_MAIN} w-full text-lg`} onClick={() => act((store) => store.startTask(me.id, current.id))}>
                Start
              </button>
            )}
            {isGroomer && current.status === 'in_progress' && (
              <button type="button" className={`${BTN_MAIN} w-full text-lg`} onClick={() => setFinishingId(current.id)}>
                Finish
              </button>
            )}
          </TaskCard>
        ) : (
          <p className="rounded-md border border-line bg-surface p-4 font-display text-xl">Nothing waiting. Nice.</p>
        )}
      </section>

      <section aria-labelledby="next-heading" className="space-y-3">
        <h2 id="next-heading" className="label">
          Up next ({upNext.length})
        </h2>
        {upNext.length ? (
          <ol className="space-y-3">
            {upNext.map((t) => (
              <li key={t.id}>
                <TaskCard task={t} />
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-ink-muted">Nothing else in the queue.</p>
        )}
      </section>

      <section aria-labelledby="done-heading" className="space-y-3">
        <h2 id="done-heading" className="label">
          Done today ({done.length})
        </h2>
        {done.length ? (
          <ul className="space-y-3">
            {done.map((t) => (
              <li key={t.id}>
                <TaskCard task={t} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-ink-muted">Nothing finished yet today.</p>
        )}
      </section>

      <YardMap />

      {/* Closes by itself if the task is cancelled or finished from another tab meanwhile. */}
      {current?.id === finishingId && current.status === 'in_progress' && (
        <FinishDialog title={title(current)} error={error} onDone={finish} onClose={() => setFinishingId(null)} />
      )}
    </div>
  )
}
