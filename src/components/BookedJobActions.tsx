import { useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { canCancel, canEdit } from '../domain/permissions.ts'
import type { Task } from '../domain/types.ts'
import { bookedMessage, cancelQuestion } from '../lib/status.ts'
import { useApp, useMe } from '../state.tsx'
import Drawer from './Drawer.tsx'
import { BTN, BTN_DANGER, BTN_DANGER_FINAL } from './buttons.ts'
import TaskForm from './TaskForm.tsx'

// The Office pop-up's button sizes.
const BTN_44 = BTN.replace('px-4', 'px-3')
const DANGER_44 = BTN_DANGER.replace('px-4', 'px-3')

/**
 * Edit and Cancel job in a booked job's pop-up on the Calendar (Phase 32: the card itself opens the pop-up), for whoever the
 * same rules give them on the Office board (canEdit, canCancel): the same edit panel and the same "are you sure" question.
 * A booked job is off the board until its day, so this is the only place to change one. Shows nothing when the rules give
 * this person neither. A refusal shows under these buttons, except while the edit form is open: the form shows it there, once.
 */
export default function BookedJobActions({ task, say, onDone }: { task: Task; say: (message: string) => void; onDone: () => void }) {
  const { state, now, act, busy, error, clearError } = useApp()
  const me = useMe()
  const [mode, setMode] = useState<'edit' | 'cancel' | null>(null)
  const cancelButton = useRef<HTMLButtonElement>(null)
  const name = `${task.type}${task.rego ? ` ${task.rego}` : ''}`
  const edit = canEdit(me, task)
  const cancel = canCancel(me, task)
  if (!edit && !cancel) return null

  const close = () => setMode(null)
  // Closing the edit form without saving drops its refusal too, so the pop-up behind doesn't show it a second time.
  const closeEdit = () => {
    clearError()
    close()
  }
  const refusal = error && mode !== 'edit' && (
    <p role="alert" className="basis-full font-semibold text-alert">
      {error}
    </p>
  )

  async function cancelJob() {
    if (await act((store) => store.cancelTask(me.id, task.id))) {
      say(`Cancelled ${name}.`)
      onDone()
    }
  }

  if (mode === 'cancel')
    return (
      <>
        <div role="group" aria-label="Are you sure?" className="basis-full space-y-2 rounded-sm bg-overdue-tint p-3">
          <p className="font-semibold">{cancelQuestion(name)}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" autoFocus className={BTN_DANGER_FINAL} disabled={busy} onClick={() => void cancelJob()}>
              {busy ? 'Saving…' : 'Cancel job'}
            </button>
            <button
              type="button"
              className={BTN_44}
              onClick={() => {
                // Back on Cancel job, inside the pop-up.
                flushSync(close)
                cancelButton.current?.focus()
              }}
            >
              Keep it as it is
            </button>
          </div>
        </div>
        {refusal}
      </>
    )

  return (
    <>
      {edit && (
        <button
          type="button"
          className={BTN_44}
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
          ref={cancelButton}
          type="button"
          className={DANGER_44}
          onClick={() => {
            clearError()
            setMode('cancel')
          }}
        >
          Cancel job
        </button>
      )}
      {mode === 'edit' && (
        // Opens over the pop-up; closing it without saving goes back to the pop-up, saving closes both.
        <Drawer labelledBy={`edit-${task.id}-heading`} onClose={closeEdit}>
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
            onCancel={closeEdit}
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
      {refusal}
    </>
  )
}
