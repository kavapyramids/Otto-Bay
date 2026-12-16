import { Info, MapPin } from 'lucide-react'
import { useState, type KeyboardEvent } from 'react'
import { carLabel, shownStatus } from '../domain/cars.ts'
import type { Car, Task, Yard } from '../domain/types.ts'
import { findCars, tidyRego } from '../lib/search.ts'
import { carPlace } from '../lib/slots.ts'
import { StatusTag } from './CarStatus.tsx'

const PLATE = 'rounded-xs border border-ink bg-surface px-1.5 font-mono text-sm font-bold uppercase'

/** A rego plate that needs no page state (stock cars are dashed and read "Stock 40217"). */
export function PlateText({ car, rego }: { car?: Car; rego?: string }) {
  const stock = car && car.registered === false
  return <span className={`${PLATE} ${stock ? 'border-dashed' : ''}`}>{car ? carLabel(car) : rego}</span>
}

/** A car in one line: plate, make and colour, where it is, and its status. */
export function CarLine({ car, yards, tasks, status = true }: { car: Car; yards: Yard[]; tasks: Task[]; status?: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-sm border border-line bg-surface-alt px-3 py-2 text-sm">
      <PlateText car={car} />
      <span>
        {car.colour} {car.make}
      </span>
      <span className="inline-flex items-center gap-1 text-ink-muted">
        <MapPin className="size-4" aria-hidden />
        {carPlace(car, yards)}
      </span>
      {status && <StatusTag status={shownStatus(car, tasks)} />}
    </div>
  )
}

interface CarFieldProps {
  id: string
  label: string
  /** What is typed (a rego or a stock number). */
  value: string
  onChange: (rego: string) => void
  cars: Car[]
  yards: Yard[]
  /** The jobs, for the found car's status (Being groomed beats the rest). */
  tasks: Task[]
  required?: boolean
  placeholder?: string
  autoFocus?: boolean
  /** A Groom or Service job keeps its car, so its box is fixed while the job is changed. */
  readOnly?: boolean
  /** The note under the box for a rego that is not on the list. Move car has none: it is refused on send. */
  unlisted?: string
}

/**
 * The Car box of Send a job: type a rego or stock number, pick from the matches, and the found car shows in one line under it.
 * Picked-up cars are not offered (they are not in `cars`).
 */
export default function CarField({ id, label, value, onChange, cars, yards, tasks, required, placeholder = 'Rego or stock number', autoFocus, readOnly, unlisted }: CarFieldProps) {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const key = tidyRego(value)
  const car = cars.find((c) => c.rego === key || c.stockNo === key)
  const matches = open && key && !car ? findCars(cars, value, 5) : []
  const optionId = (i: number) => `${id}-opt-${i}`
  const pick = (rego: string) => (onChange(rego), setOpen(false))
  // Like the colour box: Up and Down move through the matches, Enter picks, Escape closes the list (the panel only on the next press).
  const keys = (e: KeyboardEvent<HTMLInputElement>) => {
    if (!matches.length) return
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((a) => (a + (e.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length)
    } else if (e.key === 'Enter' && matches[active]) {
      e.preventDefault()
      pick(matches[active].rego)
    } else if (e.key === 'Escape') {
      e.preventDefault()
      setOpen(false)
    }
  }
  return (
    <div className="grid gap-2">
      <div className="relative grid gap-1">
        <label htmlFor={id} className="label">
          {label}
        </label>
        <input
          id={id}
          name={id}
          value={value}
          required={required}
          autoFocus={autoFocus}
          readOnly={readOnly}
          autoComplete="off"
          maxLength={20}
          placeholder={placeholder}
          role="combobox"
          aria-expanded={matches.length > 0}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={matches[active] ? optionId(active) : undefined}
          onChange={(e) => (setOpen(true), setActive(0), onChange(e.target.value.toUpperCase()))}
          onKeyDown={keys}
          onBlur={() => setOpen(false)}
          className="font-mono uppercase placeholder:font-sans placeholder:normal-case"
        />
        {matches.length > 0 && (
          <ul id={`${id}-list`} role="listbox" aria-label="Cars" className="absolute top-full z-10 mt-1 grid w-full overflow-hidden rounded-sm border border-line bg-surface shadow-md">
            {matches.map((c, i) => (
              // The press (not the click) picks, so the box's blur does not close the list first.
              <li key={c.rego} id={optionId(i)} role="option" aria-selected={i === active} onMouseDown={(e) => (e.preventDefault(), pick(c.rego))} className={`flex min-h-11 cursor-pointer flex-wrap items-center gap-x-3 px-3 py-1.5 text-sm hover:bg-surface-alt ${i === active ? 'bg-brand-tint' : ''}`}>
                <PlateText car={c} />
                <span>
                  {c.colour} {c.make}
                </span>
                <span className="ml-auto text-ink-muted">{carPlace(c, yards)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      {car ? (
        <CarLine car={car} yards={yards} tasks={tasks} />
      ) : (
        key &&
        unlisted && (
          <p className="flex items-start gap-2 rounded-sm border border-line bg-surface-alt px-3 py-2 text-sm">
            <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
            {key} is not on the Cars list. {unlisted}
          </p>
        )
      )}
    </div>
  )
}

/** The status hint line under the Car box. */
export function EffectLine({ text }: { text: string }) {
  return (
    <p className="flex items-start gap-2 text-sm text-ink-muted">
      <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span>{text}</span>
    </p>
  )
}
