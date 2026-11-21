import { useState } from 'react'
import FinishDialog from '../components/FinishDialog.tsx'
import TaskCard, { BTN_MAIN } from '../components/TaskCard.tsx'
import YardMap from '../components/YardMap.tsx'
import { can } from '../domain/permissions.ts'
import { doneToday, nowTask, upNext as queue, type FinishDetails } from '../domain/queue.ts'
import type { ShiftStatus, Task } from '../domain/types.ts'
import { shrinkPhoto } from '../lib/photos.ts'
import { useApp, useMe } from '../state.tsx'

const SHIFTS: [ShiftStatus, string][] = [
  ['on_shift', 'On shift'],
  ['on_break', 'On break'],
  ['off', 'Off'],
]

const title = (t: Task) => `${t.type}${t.rego ? ` ${t.rego}` : ''}`

/** A groomer's dashboard, phone-first: Now, Up next, Done today and the yards. */
export default function GroomerDashboard() {
  const { state, now, act, error, authKind } = useApp()
  const me = useMe()
  // The id of the task being finished, so the dialog never reopens on a different task.
  const [finishingId, setFinishingId] = useState<string | null>(null)
  const current = nowTask(state.tasks, state.staff, me.id)
  const upNext = queue(state.tasks, state.staff, me.id).filter((t) => t.id !== current?.id)
  const done = doneToday(state.tasks, now, me.id)
  const isGroomer = can(me, 'startTask')
  // On the Now card only, so the queue order holds: their own queued job is started; an Any-groomer job is claimed (assigned to them and started).
  const takeButton = (t: Task, className: string) =>
    isGroomer &&
    t.status === 'queued' &&
    (t.assignedTo === null ? (
      <button type="button" className={className} onClick={() => act((store) => store.claimTask(me.id, t.id))}>
        I'm on it
      </button>
    ) : t.assignedTo === me.id ? (
      <button type="button" className={className} onClick={() => act((store) => store.startTask(me.id, t.id))}>
        Start
      </button>
    ) : null)

  async function finish(details: FinishDetails, photos: File[]) {
    if (!current) return
    const id = current.id
    const finished = await act(async (store) => {
      // Shrunk (and location data dropped) before anything is sent, so a bad photo stops the finish.
      const shrunk = await Promise.all(photos.map(shrinkPhoto))
      const state = await store.finishTask(me.id, id, details)
      if (!shrunk.length) return state
      try {
        return await store.addTaskPhotos(me.id, id, shrunk)
      } catch (e) {
        throw new Error(`Finished, but the photos didn't upload. ${e instanceof Error ? e.message : ''}`.trim())
      }
    })
    if (finished) setFinishingId(null)
  }

  return (
    <div className="mx-auto max-w-xl space-y-8">
      {!isGroomer && (
        <p className="rounded-md border border-line bg-surface p-3 text-sm text-ink-muted">You're seeing the groomers' screen. Only a groomer can start and finish jobs.</p>
      )}

      {isGroomer && (
        <div role="group" aria-label="Your status" className="flex flex-wrap items-center gap-3">
          <span className="label">Your status</span>
          <div className="flex overflow-hidden rounded-sm border border-line">
            {SHIFTS.map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={me.shiftStatus === value}
                onClick={() => act((store) => store.setShiftStatus(me.id, value))}
                className={`px-4 py-2 font-semibold ${me.shiftStatus === value ? 'bg-ink text-surface' : 'bg-surface text-ink hover:bg-surface-alt'}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}

      <section aria-labelledby="now-heading" className="space-y-3">
        <h2 id="now-heading" className="label">
          Now
        </h2>
        {current ? (
          <TaskCard task={current} big>
            {takeButton(current, `${BTN_MAIN} w-full text-lg`)}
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
        <FinishDialog title={title(current)} error={error} demo={authKind === 'pick'} onDone={finish} onClose={() => setFinishingId(null)} />
      )}
    </div>
  )
}
