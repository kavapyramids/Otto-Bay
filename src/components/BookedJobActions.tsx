import { useState } from 'react'
import { canCancel, canEdit } from '../domain/permissions.ts'
import type { Task } from '../domain/types.ts'
import { bookedMessage, cancelQuestion } from '../lib/status.ts'
import { useApp, useMe } from '../state.tsx'
import Drawer from './Drawer.tsx'
import { BTN, BTN_DANGER, BTN_DANGER_FINAL } from './buttons.ts'
import TaskForm from './TaskForm.tsx'

// Narrow on purpose: seven columns at tablet width leave a card about 80px of room.
const narrow = (kind: string) => `${kind.replace('px-4', 'px-1')} grow text-sm`
const BTN_44 = narrow(BTN)
const DANGER_44 = narrow(BTN_DANGER)

/**
 * Edit and Cancel on a Calendar card, for whoever the same rules give them on the Office board (canEdit, canCancel):
 * the same edit panel and the same "are you sure" question. A booked job is off the board until its day, so this is
 * the only place to change one. Shows nothing when the rules give this person neither.
 */
export default function BookedJobActions({ task, say, onDone }: { task: Task; say: (message: string) => void; onDone: () => void }) {
  const { state, now, act, busy, error, clearError } = useApp()
  const me = useMe()
  const [mode, setMode] = useState<'edit' | 'cancel' | null>(null)
  const name = `${task.type}${task.rego ? ` ${task.rego}` : ''}`
  const edit = canEdit(me, task)
  const cancel = canCancel(me, task)
  if (!edit && !cancel) return null

  const close = () => setMode(null)

  async function cancelJob() {
    if (await act((store) => store.cancelTask(me.id, task.id))) {
      say(`Cancelled ${name}.`)
      onDone()
    }
  }

  if (mode === 'cancel')
    return (
      <div role="group" aria-label="Are you sure?" className="mt-2 space-y-2 rounded-sm bg-overdue-tint p-2">
        <p className="text-sm font-semibold">{cancelQuestion(name)}</p>
        {error && (
          <p role="alert" className="text-sm text-alert">
            {error}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <button type="button" autoFocus className={BTN_DANGER_FINAL} disabled={busy} onClick={() => void cancelJob()}>
            {busy ? 'Saving…' : 'Cancel job'}
          </button>
          <button type="button" className={BTN_44} onClick={close}>
            Keep it as it is
          </button>
        </div>
      </div>
    )

  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {edit && (
        <button
          type="button"
          className={BTN_44}
          aria-label={`Edit ${name}`}
          onClick={() => {
            clearError()
            setMode('edit')
          }}
        >
          Edit
        </button>
      )}
      {cancel && (
        <button
          type="button"
          className={DANGER_44}
          aria-label={`Cancel ${name}`}
          onClick={() => {
            clearError()
            setMode('cancel')
          }}
        >
          Cancel job
        </button>
      )}
      {mode === 'edit' && (
        <Drawer labelledBy={`edit-${task.id}-heading`} onClose={close}>
          {/* Re-keyed when someone else edits the job, so this form never saves over their change with old values. */}
          <TaskForm
            key={task.editedAt ?? 'new'}
            askFor={() => null}
            staff={state.staff}
            tasks={state.tasks}
            cars={state.cars}
            editing={task}
            busy={busy}
            error={error}
            onCancel={close}
            onSubmit={async (draft) => {
              const next = await act((store) => store.updateTask(me.id, task.id, draft, task.editedAt))
              if (!next) return false
              say(bookedMessage(next.tasks.find((t) => t.id === task.id), now) ?? 'Updated. It is on the board now.')
              close()
              onDone()
              return true
            }}
          />
        </Drawer>
      )}
    </div>
  )
}
