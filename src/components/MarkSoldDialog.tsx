import { TZDate } from '@date-fns/tz'
import { addDays, format } from 'date-fns'
import { useState } from 'react'
import { carLabel, shownStatus } from '../domain/cars.ts'
import { SavedNotRefreshed } from '../data/supabaseStore.ts'
import type { Car } from '../domain/types.ts'
import { YARD_TZ, yardAt } from '../lib/time.ts'
import { useApp } from '../state.tsx'
import { SwitchRow } from './CarFormBits.tsx'
import { CarPlate } from './CarPlate.tsx'
import { StatusTag } from './CarStatus.tsx'
import Drawer from './Drawer.tsx'
import { BTN, BTN_MAIN } from './buttons.ts'

const dayOf = (now: Date, ahead: number) => format(addDays(new TZDate(now, YARD_TZ), ahead), 'yyyy-MM-dd')

/**
 * Mark as sold (Phase 38). Marking a car sold makes it need its final groom, so this offers to send that Groom job to Any groomer
 * straight away, with a Done by time. Sold and the job are saved together, or neither is. A car that already has a Groom job open
 * gets no second one: that job is its final groom.
 */
export default function MarkSoldDialog({ car, onSold, onClose }: { car: Car; onSold: (words: string) => void; onClose: () => void }) {
  const { me, state, act, busy, error, now } = useApp()
  const label = carLabel(car)
  const hasGroom = state.tasks.some((t) => t.rego === car.rego && t.type === 'Groom car' && (t.status === 'queued' || t.status === 'in_progress'))
  const [send, setSend] = useState(!hasGroom)
  const [day, setDay] = useState(0)
  const [time, setTime] = useState('')
  const [problem, setProblem] = useState<string | null>(null)

  async function save() {
    if (!me) return
    const doneBy = send && time ? yardAt(dayOf(now, day), time) : null
    if (doneBy && new Date(doneBy) <= now) return setProblem('That time has already gone. Pick a later time, or tomorrow.')
    setProblem(null)
    let taskId: string | null = null
    const saved = await act(async (store) => {
      try {
        const result = await store.markSold(me.id, car.rego, send, doneBy)
        taskId = result.taskId
        return result.state
      } catch (e) {
        // Saved, but the board didn't reload: the job may still have been sent.
        if (e instanceof SavedNotRefreshed) taskId = e.saved.taskId ?? null
        throw e
      }
    })
    if (!saved) return
    onSold(taskId ? `${label} is marked as sold. Its final Groom job is sent.` : `${label} is marked as sold.`)
  }

  return (
    <Drawer labelledBy="mark-sold-title" look="popup" onClose={onClose}>
      <div className="space-y-3">
        <h3 id="mark-sold-title" data-autofocus tabIndex={-1} className="pr-12 font-display text-lg font-semibold outline-none">
          Mark as sold
        </h3>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-sm border border-line bg-surface-alt px-3 py-2 text-sm">
          <CarPlate car={car} />
          <span className="text-ink-muted">
            {car.colour} {car.make}
          </span>
          <StatusTag status={shownStatus(car, state.tasks)} />
        </p>
        {hasGroom ? (
          <p>{label} already has a Groom job waiting. That job is its final groom, so no second one is sent.</p>
        ) : (
          <>
            <SwitchRow label="Send its final Groom job now" on={send} onChange={setSend} />
            {send && (
              <fieldset className="grid gap-1">
                <legend className="font-semibold">Done by (optional)</legend>
                <div className="flex gap-2 *:flex-1">
                  <select aria-label="Day" value={day} onChange={(e) => setDay(Number(e.target.value))}>
                    <option value={0}>Today</option>
                    <option value={1}>Tomorrow</option>
                  </select>
                  <input type="time" aria-label="Time" value={time} onChange={(e) => setTime(e.target.value)} />
                </div>
              </fieldset>
            )}
          </>
        )}
        <p className="text-sm text-ink-muted">
          Until it is groomed, the car shows <b>Sold, needs groom</b>.{!hasGroom && ' Switch the job off to send it later.'}
        </p>
        {(problem ?? error) && (
          <p role="alert" className="font-semibold text-alert">
            {problem ?? error}
          </p>
        )}
        <div className="flex gap-2 *:flex-1">
          <button type="button" className={BTN} onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="button" className={BTN_MAIN} onClick={() => void save()} disabled={busy}>
            {busy ? 'Saving…' : 'Mark as sold'}
          </button>
        </div>
      </div>
    </Drawer>
  )
}
