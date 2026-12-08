import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { NOTE_MAX } from '../domain/cars.ts'
import type { Car, Slot } from '../domain/types.ts'
import { findCars, tidyRego } from '../lib/search.ts'
import { bayLabel, bayTitle, carPlace } from '../lib/slots.ts'
import { useApp } from '../state.tsx'
import CarIcon from './CarIcon.tsx'
import { BTN, BTN_MAIN, RegoPlate } from './TaskCard.tsx'

interface Props {
  /** The empty bay the car is going to. */
  slot: Slot
  /** Called once the car has been saved in its new bay. */
  onMoved: () => void
  /** The pop-up's heading id, which names the dialog. */
  titleId: string
}

/** The two choices at the top of an empty bay's pop-up: add a new car, or move one that is already on the board here. */
export function BayChoice({ mode, onChange }: { mode: 'new' | 'move'; onChange: (m: 'new' | 'move') => void }) {
  return (
    <div role="group" aria-label="What to do with this bay" className="mr-12 grid grid-cols-2 overflow-hidden rounded-sm border border-line">
      {(['new', 'move'] as const).map((m) => (
        <button
          key={m}
          type="button"
          aria-pressed={mode === m}
          onClick={() => onChange(m)}
          className={`min-h-11 px-3 py-2 font-semibold focus-visible:-outline-offset-2 ${mode === m ? 'bg-ink text-surface' : 'bg-surface text-ink hover:bg-surface-alt'}`}
        >
          {m === 'new' ? 'New car' : 'Move a car here'}
        </button>
      ))}
    </div>
  )
}

/**
 * "Move a car here": every car on the board, searchable by rego, then a plain confirm line. Saves through the same saveCar call as the
 * Bay box on a car's own form, with only its yard and bay changed (the store and save_car keep the status, and the rules are theirs).
 */
export default function MoveCarPicker({ slot, onMoved, titleId }: Props) {
  const { state, me, act, busy } = useApp()
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState<Car | null>(null)
  const [gone, setGone] = useState(false)
  const search = useRef<HTMLInputElement>(null)
  const title = useRef<HTMLHeadingElement>(null)
  // Picking a car or pressing Back unmounts the focused control, so focus is put on purpose: the confirm heading, or the search box.
  useEffect(() => (picked ? title : search).current?.focus(), [picked])

  const yardName = state.yards.find((y) => y.id === slot.yardId)?.name ?? slot.yardId
  const here = `${yardName}, ${bayLabel(slot, true)}`
  const q = tidyRego(query)
  // Cars in this yard first, then everywhere else, each A to Z; a search puts the ones starting with it first.
  const cars = useMemo(
    () =>
      q
        ? findCars(state.cars, query, state.cars.length)
        : [...state.cars].sort((a, b) => Number(b.yardId === slot.yardId) - Number(a.yardId === slot.yardId) || a.rego.localeCompare(b.rego)),
    [q, query, state.cars, slot.yardId],
  )

  async function move(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!picked || !me) return
    const note = String(new FormData(e.currentTarget).get('note') ?? '').trim() || undefined
    // The car as the board has it now (someone may have changed or removed it since it was picked): only its yard and bay change.
    const current = state.cars.find((c) => c.rego === picked.rego)
    if (!current) {
      setGone(true)
      return setPicked(null)
    }
    const next: Car = { ...current, yardId: slot.yardId, slot: slot.code }
    if (await act((store) => store.saveCar(me.id, next, false, note))) onMoved()
  }

  const heading = (
    <h3 ref={title} id={titleId} tabIndex={-1} className="font-display text-lg font-semibold outline-none">
      Move a car to {bayTitle(slot)}
    </h3>
  )

  if (picked) {
    return (
      <form onSubmit={move} className="space-y-3">
        {heading}
        <p>{picked.yardId ? `Move ${picked.rego} from ${carPlace(picked, state.yards, state.slots)} to ${here}?` : `Move ${picked.rego} into ${here}?`}</p>
        <label className="grid gap-1">
          <span className="label">Note (optional)</span>
          <input name="note" maxLength={NOTE_MAX} autoComplete="off" placeholder="Came back from the panel shop" />
        </label>
        <div className="flex flex-wrap gap-2">
          <button type="submit" className={BTN_MAIN} disabled={busy}>
            {busy ? 'Saving…' : 'Move car'}
          </button>
          <button type="button" className={BTN} disabled={busy} onClick={() => setPicked(null)}>
            Back
          </button>
        </div>
      </form>
    )
  }

  return (
    <div className="space-y-3">
      {heading}
      {gone && (
        <p role="alert" className="font-semibold text-alert">
          That car is no longer on the board.
        </p>
      )}
      <label className="grid gap-1">
        <span className="label">Find a car by rego</span>
        <input ref={search} type="search" value={query} onChange={(e) => setQuery(e.target.value)} autoComplete="off" placeholder="Rego" className="font-mono uppercase placeholder:font-sans placeholder:normal-case" />
      </label>
      {cars.length ? (
        <ul aria-label="Cars on the board" className="max-h-[50vh] space-y-1 overflow-y-auto">
          {cars.map((car) => (
            <li key={car.rego}>
              <button type="button" onClick={() => (setGone(false), setPicked(car))} className="flex min-h-11 w-full flex-wrap items-center gap-x-2 gap-y-0.5 rounded-sm border border-line px-2 py-1 text-left hover:bg-surface-alt">
                <RegoPlate rego={car.rego} />
                <span className="inline-flex items-center gap-1.5 text-sm">
                  <CarIcon car={car} size={20} decorative />
                  {car.colour} {car.make}
                </span>
                <span className="w-full text-sm text-ink-muted sm:w-auto">{carPlace(car, state.yards, state.slots)}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-ink-muted">{state.cars.length ? 'No car matches that rego.' : 'No cars on the board yet.'}</p>
      )}
    </div>
  )
}
