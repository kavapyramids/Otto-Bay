import { Plus } from 'lucide-react'
import type { Car, Yard } from '../domain/types.ts'
import { carPlace } from '../lib/slots.ts'
import { BTN_QUIET } from './buttons.ts'
import CarField from './CarField.tsx'
import { MapPin } from 'lucide-react'

export const OTHER = 'other'

/** Where one car goes: a yard id, 'other' (Another place, with words) or '' (not picked yet). */
export interface Where {
  to: string
  place: string
}

export interface MoveFieldsState {
  to: Where
  back: boolean
  backRego: string
  backTo: Where
}

interface Props {
  id: string
  state: MoveFieldsState
  onChange: (s: MoveFieldsState) => void
  car: Car | undefined
  cars: Car[]
  yards: Yard[]
}

function WhereFields({ id, label, value, onChange, yards }: { id: string; label: string; value: Where; onChange: (w: Where) => void; yards: Yard[] }) {
  return (
    <>
      <label className="grid gap-1">
        <span className="label">{label}</span>
        <select id={`${id}-to`} value={value.to} onChange={(e) => onChange({ ...value, to: e.target.value })}>
          <option value="">Pick a yard</option>
          {yards.map((y) => (
            <option key={y.id} value={y.id}>
              {y.name}
            </option>
          ))}
          <option value={OTHER}>Another place</option>
        </select>
      </label>
      {value.to === OTHER && (
        <label className="grid gap-1">
          <span className="label">Where</span>
          <input id={`${id}-place`} value={value.place} maxLength={60} placeholder="e.g. the panel shop" onChange={(e) => onChange({ ...value, place: e.target.value })} />
        </label>
      )}
    </>
  )
}

/** What a Move car job adds to Send a job: From (read from the car), To, and the optional "Car to bring back". */
export default function MoveCarFields({ id, state, onChange, car, cars, yards }: Props) {
  const origin = car?.yardId ?? ''
  return (
    <div className="grid gap-3">
      <div className="grid gap-1">
        <span className="label">From</span>
        <div className="flex flex-wrap items-center gap-2 rounded-sm border border-line bg-surface-alt px-3 py-2 text-sm">
          <MapPin className="size-4" aria-hidden />
          <span>{car ? (car.awayNote ? `Away: ${car.awayNote}` : carPlace(car, yards)) : 'Pick a car on the Cars list'}</span>
          <span className="ml-auto text-[13px] text-ink-muted">Filled in from the car</span>
        </div>
      </div>
      <WhereFields id={`${id}-first`} label="To" value={state.to} onChange={(to) => onChange({ ...state, to })} yards={yards} />
      {state.to.to !== OTHER && <p className="text-sm text-ink-muted">The driver picks the bay when they finish.</p>}
      {state.back ? (
        <div className="grid gap-3 rounded-md border border-line bg-surface-alt p-3">
          <div className="flex items-center justify-between">
            <b>Car to bring back</b>
            <button type="button" className={BTN_QUIET} onClick={() => onChange({ ...state, back: false, backRego: '' })}>
              Remove
            </button>
          </div>
          <CarField id={`${id}-back`} label="Car" value={state.backRego} onChange={(backRego) => onChange({ ...state, backRego })} cars={cars} yards={yards} />
          <WhereFields id={`${id}-back`} label="To" value={state.backTo} onChange={(backTo) => onChange({ ...state, backTo })} yards={yards} />
          <p className="text-sm text-ink-muted">
            Starts as where {car ? car.rego : 'the first car'} came from{origin ? ` (${yards.find((y) => y.id === origin)?.name ?? origin})` : ''}. The driver picks both bays when they finish.
          </p>
        </div>
      ) : (
        <div>
          <button type="button" className={`${BTN_QUIET} inline-flex items-center gap-2 no-underline`} onClick={() => onChange({ ...state, back: true, backTo: { to: origin, place: '' } })}>
            <span className="grid size-7 place-items-center rounded-full bg-brand text-on-brand">
              <Plus className="size-4" aria-hidden />
            </span>
            Add a car to bring back
          </button>
        </div>
      )}
    </div>
  )
}
