import { Map as MapIcon, Move, Send, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { carLabel, shownStatus } from '../domain/cars.ts'
import { can } from '../domain/permissions.ts'
import { isLive } from '../domain/queue.ts'
import type { Car, Slot } from '../domain/types.ts'
import { bayTitle, carPlace } from '../lib/slots.ts'
import { useApp } from '../state.tsx'
import CarForm from './CarForm.tsx'
import CarIcon from './CarIcon.tsx'
import { InCarPanel } from './carPanelContext.ts'
import CarNotes from './CarNotes.tsx'
import { StatusTag } from './CarStatus.tsx'
import MarkSoldDialog from './MarkSoldDialog.tsx'
import Fold from './Fold.tsx'
import TaskCard from './TaskCard.tsx'
import { BTN, BTN_MAIN, BTN_QUIET, BTN_QUIET_DANGER } from './buttons.ts'

/** The pop-up's heading, which names the dialog. A bay is named by its code ("Add a car, bay M1-3", "GBB616, bay R2-2") or, when it has a name, "GBB616, Wash (R2-2)". */
export const POPUP_TITLE = 'car-popup-title'
export const popupTitle = (car: Car | null, bay: Slot | { code: string }) => (car ? `${carLabel(car)}, ${bayTitle(bay)}` : `Add a car, ${bayTitle(bay)}`)

interface CarPanelProps {
  car: Car
  /** Move was pressed: the map asks for a bay. Given only by the Map's own panel; everywhere else the button is See on Map. */
  onMove?: () => void
  /** The car's details were saved (a stock car given its rego has a new key). */
  onSaved: (car: Car) => void
  /** The car has left the yard or Cancel was pressed: the host closes the panel. */
  onLeave: () => void
}

/**
 * The car's panel (Phase 38), the same one wherever a rego or car is tapped: Office, My jobs, Cars, the job pop-up and the Map. Its status
 * and open jobs, Send a job (anyone who may send jobs), Move (the Map only) or See on Map, then every note and photo, Edit details
 * (folded), History, and Picked up or Remove car. (Signed out, nobody reaches it.)
 */
export default function CarPanel({ car, onMove, onSaved, onLeave }: CarPanelProps) {
  const { state, me, act, busy, now } = useApp()
  const [confirming, setConfirming] = useState(false)
  const [selling, setSelling] = useState(false)
  const [said, setSaid] = useState('')
  const shown = shownStatus(car, state.tasks)
  const label = carLabel(car)
  const sold = !!car.soldAt
  // The car's open jobs (the car to bring back on a Move car counts too): what is under way, and what is waiting.
  const openJobs = state.tasks.filter((t) => (t.status === 'queued' || t.status === 'in_progress') && (t.rego === car.rego || t.backRego === car.rego))

  async function leave(go: () => Promise<unknown>) {
    if (await go()) onLeave()
  }
  const pickUp = () => leave(() => act((store) => store.markPickedUp(me!.id, car.rego)))
  async function remove() {
    const onJob = state.tasks.some((t) => t.rego === car.rego && (t.status === 'in_progress' || (t.status === 'queued' && isLive(t, now))))
    if (onJob && !window.confirm(`${label} is on a job that isn't finished. Remove it anyway?`)) return
    await leave(() => act((store) => store.removeCar(me!.id, car.rego)))
  }

  return (
    <InCarPanel.Provider value>
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-3 pr-12">
          {/* An existing car's pop-up opens on this heading, so no keyboard pops up. */}
          <h3 id={POPUP_TITLE} data-autofocus tabIndex={-1} className="pr-0! font-display text-lg font-semibold outline-none">
            {popupTitle(car, state.slots.find((b) => b.yardId === car.yardId && b.code === car.slot) ?? { code: car.slot ?? '' })}
          </h3>
          <CarIcon car={car} size={24} />
        </div>
        <p className="-mt-2 text-sm text-ink-muted">{carPlace(car, state.yards, state.slots)}</p>
        <div role="group" aria-label={`Status of ${label}`} className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {/* Phase 36: jobs change the status, nobody sets it by hand, so the Needs groom and Ready pair is gone. */}
          {/* Phase 38: a sold car's stage says both ("Sold, needs groom"); while a job is under way the Sold flag shows beside it. */}
          <StatusTag status={shown === 'on_hold' ? car.status : shown} />
          {sold && shown !== 'sold' && shown !== 'sold_needs_groom' && <StatusTag status="sold" label="Sold" />}
          {car.unavailable && <StatusTag status="on_hold" label="Unavailable" />}
        </div>
        {openJobs.length > 0 && (
          <section aria-label={openJobs.length === 1 ? 'Open job' : 'Open jobs'} className="space-y-2">
            <h4 className="label">{openJobs.length === 1 ? 'Open job' : 'Open jobs'}</h4>
            {openJobs.map((t) => (
              <TaskCard key={t.id} task={t} heading="h4" />
            ))}
          </section>
        )}
        <div className="flex flex-wrap gap-2 *:flex-1">
          {onMove ? (
            me &&
            can(me, 'editCars') && (
              <button type="button" onClick={onMove} className={`${BTN} flex items-center justify-center gap-2`}>
                <Move className="size-4" aria-hidden />
                Move
              </button>
            )
          ) : (
            <Link to={`/yards?car=${encodeURIComponent(car.rego)}`} className={`${BTN} flex items-center justify-center gap-2`}>
              <MapIcon className="size-4" aria-hidden />
              See on Map
            </Link>
          )}
          {me && can(me, 'createTask') && (
            <Link to={`/office?rego=${encodeURIComponent(car.rego)}`} className={`${BTN_MAIN} flex items-center justify-center gap-2`}>
              <Send className="size-4" aria-hidden />
              Send a job
            </Link>
          )}
        </div>
        <p role="status" className="font-semibold empty:hidden">
          {said}
        </p>
        <CarNotes rego={car.rego} inYard />
        <Fold id="car-edit" person={me?.id} title="Edit details" level="h3">
          {/* Re-keyed by what the form holds, so it resets when someone else changes the car and never saves over their change. */}
          <CarForm key={[car.rego, car.yardId, car.slot, car.colour, car.make, car.bodyType, car.newOrUsed, car.registered].join('|')} mode="edit" car={car} onDone={onSaved} onCancel={onLeave} showError={false} onSell={() => setSelling(true)} />
        </Fold>
        {selling && <MarkSoldDialog car={car} onSold={(words) => (setSelling(false), setSaid(words))} onClose={() => setSelling(false)} />}
        {confirming ? (
          <div role="alertdialog" aria-label={`Mark ${label} as picked up`} className="space-y-2 rounded-md border-2 border-ink bg-surface-alt p-3">
            <p>
              <b>{`Mark ${label} as picked up?`}</b> It leaves the yard and stays on the Cars page for 30 days.
            </p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={BTN_MAIN} disabled={busy} onClick={() => void pickUp()}>
                {busy ? 'Saving…' : 'Picked up'}
              </button>
              <button type="button" className={BTN} disabled={busy} onClick={() => setConfirming(false)}>
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Link to={`/history?rego=${encodeURIComponent(car.rego)}`} className={`${BTN_QUIET} inline-flex items-center text-sm`}>
              History
            </Link>
            {sold ? (
              <button type="button" onClick={() => setConfirming(true)} className={`${BTN_MAIN} text-sm`} disabled={busy}>
                Picked up
              </button>
            ) : (
              <button type="button" onClick={() => void remove()} className={`${BTN_QUIET_DANGER} inline-flex items-center gap-2`} disabled={busy}>
                <Trash2 className="size-4" aria-hidden />
                {busy ? 'Saving…' : 'Remove car'}
              </button>
            )}
          </div>
        )}
      </div>
    </InCarPanel.Provider>
  )
}
