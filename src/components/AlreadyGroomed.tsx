import { Check } from 'lucide-react'
import { carLabel, STATUS_LABEL } from '../domain/cars.ts'
import type { Car } from '../domain/types.ts'
import { useApp } from '../state.tsx'
import Drawer from './Drawer.tsx'
import { BTN, BTN_MAIN } from './buttons.ts'

/** The Cars page's one-off button for a car that was groomed before Phase 38 (nobody can set a status by hand any more). Tapping it only asks. */
export function AlreadyGroomedButton({ car, onAsk }: { car: Car; onAsk: (from: HTMLElement) => void }) {
  return (
    <button
      type="button"
      onClick={(e) => (e.stopPropagation(), onAsk(e.currentTarget))}
      onKeyDown={(e) => e.stopPropagation()}
      aria-label={`Already groomed: ${carLabel(car)}`}
      className={`${BTN} inline-flex items-center gap-1.5 text-sm`}
    >
      <Check className="size-4" aria-hidden />
      Already groomed
    </button>
  )
}

/** Asks one question before the car changes: it will show Ready (or Sold, ready for pickup), and nothing else changes. */
export function AlreadyGroomedDialog({ car, onClose }: { car: Car; onClose: () => void }) {
  const { me, act, busy, error } = useApp()
  const label = carLabel(car)
  async function yes() {
    if (me && (await act((store) => store.markAlreadyGroomed(me.id, car.rego)))) onClose()
  }
  return (
    <Drawer labelledBy="already-groomed-title" look="popup" onClose={onClose}>
      <div className="space-y-3">
        <h3 id="already-groomed-title" data-autofocus tabIndex={-1} className="pr-12 font-display text-lg font-semibold outline-none">
          Already groomed?
        </h3>
        <p>
          {label} has had its arrival groom. It will show <b>{STATUS_LABEL[car.soldAt ? 'sold' : 'ready']}</b>. Nothing else changes.
        </p>
        {error && (
          <p role="alert" className="font-semibold text-alert">
            {error}
          </p>
        )}
        <div className="flex gap-2 *:flex-1">
          <button type="button" className={BTN} onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="button" className={BTN_MAIN} onClick={() => void yes()} disabled={busy}>
            {busy ? 'Saving…' : 'Yes, already groomed'}
          </button>
        </div>
      </div>
    </Drawer>
  )
}
