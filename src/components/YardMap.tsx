import { useEffect, useRef, type FormEvent } from 'react'
import { useSearchParams } from 'react-router'
import { SHOWN_STATUSES, STATUS_LABEL, canMarkCleaned, shownStatus, statusSummary, yardCounts } from '../domain/cars.ts'
import { can, canSetCarStatus } from '../domain/permissions.ts'
import type { Car, CarStatus, Slot } from '../domain/types.ts'
import { carPlace, slotLabel } from '../lib/slots.ts'
import { useApp } from '../state.tsx'
import { StatusBadge, StatusIcon, StatusTag } from './CarStatus.tsx'
import { BTN, BTN_MAIN, RegoPlate } from './TaskCard.tsx'

/** Bay sizes in the seed's pixel grid (same as the v0.1.0 demo). */
const BAY_LONG = 44
const BAY_SHORT = 26
const PAD = 10

/** Paint colours for the bay fill; text flips to dark on the light ones. */
const PAINT: Record<string, { fill: string; light: boolean }> = {
  White: { fill: '#ffffff', light: true },
  Silver: { fill: '#c4c4c0', light: true },
  Grey: { fill: '#7a7a76', light: false },
  Black: { fill: '#1d1d1b', light: false },
  Red: { fill: '#c8081a', light: false },
  Blue: { fill: '#1f4e9c', light: false },
}
const paint = (colour: string) => PAINT[colour] ?? { fill: '#9a9a96', light: false }

const size = (s: Slot) => (s.vertical ? { w: BAY_SHORT, h: BAY_LONG } : { w: BAY_LONG, h: BAY_SHORT })

/**
 * The yard maps: one tab per yard, bays drawn from the slots and filled with the car's paint colour.
 * An SVG viewBox scales the map to the screen, so nothing scrolls sideways at 375px.
 * Which yard and bay are picked lives in the URL (?yard, ?car, ?slot), so any rego link can open it.
 */
export default function YardMap() {
  const { state, me } = useApp()
  const [params, setParams] = useSearchParams()
  const ref = useRef<HTMLElement>(null)
  const focusRego = params.get('car')
  const focusCar = state.cars.find((c) => c.rego === focusRego)
  const yardId = params.get('yard') ?? focusCar?.yardId ?? state.yards[0].id
  const focusSlot = focusCar?.yardId === yardId ? focusCar.slot : params.get('slot')
  const slots = state.slots.filter((s) => s.yardId === yardId)
  // Fit the view to this yard's bays, so a yard with no fence doesn't show an empty strip.
  const left = Math.min(...slots.map((s) => s.x)) - PAD
  const top = Math.min(...slots.map((s) => s.y)) - PAD
  const width = Math.max(...slots.map((s) => s.x + size(s).w)) + PAD - left
  const height = Math.max(...slots.map((s) => s.y + size(s).h)) + PAD - top
  const editable = me !== null && can(me, 'editCars')
  const unparked = state.cars.filter((c) => c.yardId === null)

  useEffect(() => {
    if (focusRego) ref.current?.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }, [focusRego])

  const pick = (next: Record<string, string>) => setParams(next, { replace: true, preventScrollReset: true })

  return (
    <section ref={ref} aria-labelledby="yards-heading" className="space-y-3">
      <h2 id="yards-heading" className="font-display text-xl font-semibold">
        Yards
      </h2>
      <div role="group" aria-label="Pick a yard" className="flex gap-1 border-b border-line">
        {state.yards.map((y) => (
          <button
            key={y.id}
            type="button"
            aria-pressed={y.id === yardId}
            onClick={() => pick({ yard: y.id })}
            className={`-mb-px border-b-2 px-3 py-2 font-semibold ${y.id === yardId ? 'border-red text-ink' : 'border-transparent text-ink-muted hover:text-ink'}`}
          >
            {y.name}
          </button>
        ))}
      </div>

      {slots.length === 0 ? (
        <p className="rounded-md border border-line bg-surface-alt p-4 text-ink-muted">No bays in this yard yet.</p>
      ) : (
      <svg viewBox={`${left} ${top} ${width} ${height}`} className="block w-full rounded-md border border-line bg-surface-alt" role="group" aria-label={`${state.yards.find((y) => y.id === yardId)?.name} yard map`}>
        {slots.map((s) => {
          const car = state.cars.find((c) => c.yardId === yardId && c.slot === s.code)
          const { w, h } = size(s)
          const picked = s.code === focusSlot
          const fill = car ? paint(car.colour) : null
          const select = () => pick(car ? { yard: yardId, car: car.rego } : { yard: yardId, slot: s.code })
          return (
            <g
              key={s.code}
              role="button"
              tabIndex={0}
              aria-label={car ? `${car.rego}, ${slotLabel(s.code)}, ${STATUS_LABEL[shownStatus(car, state.tasks)]}` : `Empty, ${slotLabel(s.code)}`}
              aria-pressed={picked}
              className="cursor-pointer outline-none [&:focus-visible>rect]:stroke-red [&:focus-visible>rect]:stroke-3"
              onClick={select}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  select()
                }
              }}
            >
              <rect
                x={s.x}
                y={s.y}
                width={w}
                height={h}
                rx={3}
                fill={fill?.fill ?? 'var(--color-surface)'}
                stroke={picked ? 'var(--color-red)' : car ? 'var(--color-ink)' : 'var(--color-line)'}
                strokeWidth={picked ? 3 : 1.5}
                strokeDasharray={car ? undefined : '3 2'}
              />
              <text
                x={s.x + w / 2}
                y={s.y + h / 2}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={11}
                className="pointer-events-none font-mono"
                fill={car ? (fill!.light ? '#1d1d1b' : '#ffffff') : 'var(--color-ink-muted)'}
                transform={s.vertical ? `rotate(-90 ${s.x + w / 2} ${s.y + h / 2})` : undefined}
              >
                {car ? car.rego : s.code}
              </text>
              {car && <StatusBadge status={shownStatus(car, state.tasks)} cx={s.x + w} cy={s.y} />}
            </g>
          )
        })}
      </svg>
      )}

      <MapKey />

      {unparked.length > 0 && (
        <p className="flex flex-wrap items-center gap-2 text-sm text-ink-muted">
          Not in a yard: {unparked.map((c) => <RegoPlate key={c.rego} rego={c.rego} />)}
        </p>
      )}

      {focusCar ? (
        <CarPanel key={focusCar.rego} car={focusCar} editable={editable} onMoved={(c) => pick(c.yardId ? { yard: c.yardId, car: c.rego } : { car: c.rego })} />
      ) : focusSlot && editable ? (
        <CarPanel
          key={`${yardId}-${focusSlot}`}
          car={{ rego: '', make: '', colour: 'White', yardId, slot: focusSlot, status: 'needs_groom' }}
          editable
          onMoved={(c) => pick({ yard: yardId, car: c.rego })}
          isNew
        />
      ) : (
        <p className="text-sm text-ink-muted">{editable ? 'Tap a bay to add, move or remove a car.' : 'Tap a car to see where it is. Only Eyad can change the yards.'}</p>
      )}
    </section>
  )
}

/** The statuses Eyad sets by hand ("Being groomed" comes from the job in progress). */
const SETTABLE: CarStatus[] = ['needs_groom', 'ready', 'sold', 'on_hold']

/** Under the map: what each badge means, and each yard's counts ("Moorhouse: 1 ready, 2 need a groom"). */
function MapKey() {
  const { state } = useApp()
  return (
    <div className="space-y-2 text-sm">
      <ul aria-label="Map key" className="flex flex-wrap gap-x-4 gap-y-1">
        {SHOWN_STATUSES.map((s) => (
          <li key={s}>
            <StatusTag status={s} />
          </li>
        ))}
      </ul>
      <ul aria-label="Cars in each yard" className="space-y-0.5 text-ink-muted">
        {state.yards.map((y) => (
          <li key={y.id}>
            <span className="font-semibold text-ink">{y.name}:</span> {statusSummary(yardCounts(state.cars, state.tasks, y.id))}
          </li>
        ))}
      </ul>
    </div>
  )
}

interface CarPanelProps {
  car: Car
  editable: boolean
  isNew?: boolean
  onMoved: (car: Car) => void
}

/** Details of the tapped car; for the groomer, a form to add, edit, move (to any yard) or remove it. */
function CarPanel({ car, editable, isNew = false, onMoved }: CarPanelProps) {
  const { state, me, act } = useApp()
  const [params, setParams] = useSearchParams()

  const shown = shownStatus(car, state.tasks)
  const setStatus = (status: CarStatus) => act((store) => store.setCarStatus(me!.id, car.rego, status))

  if (!editable) {
    return (
      <div className="space-y-2 rounded-md border border-line bg-surface p-4">
        <p className="flex flex-wrap items-center gap-2">
          <RegoPlate rego={car.rego} />
          <span>
            {car.colour} {car.make}
          </span>
        </p>
        <p className="text-sm text-ink-muted">{carPlace(car, state.yards)}</p>
        <div className="flex flex-wrap items-center gap-3">
          <StatusTag status={shown} />
          {me && car.status !== 'sold' && canSetCarStatus(me, 'sold') && (
            <button type="button" className={BTN} onClick={() => void setStatus('sold')}>
              Mark as sold
            </button>
          )}
        </div>
      </div>
    )
  }

  const statusButtons = !isNew && (
    <div className="flex flex-wrap items-center gap-3">
      {canMarkCleaned(car) && (
        // On hold stays until Eyad clears it; Cleaned makes it Ready for sales without a job.
        <button type="button" className={`${BTN} flex items-center gap-1`} onClick={() => void setStatus('ready')}>
          <StatusIcon status="ready" />
          Cleaned
        </button>
      )}
      <div role="group" aria-label={`Status of ${car.rego}`} className="grid grid-cols-2 overflow-hidden rounded-sm border border-line sm:flex">
        {SETTABLE.map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={car.status === s}
            onClick={() => car.status !== s && void setStatus(s)}
            className={`flex items-center gap-1 px-3 py-2 text-sm font-semibold ${car.status === s ? 'bg-ink text-surface' : 'bg-surface text-ink hover:bg-surface-alt'}`}
          >
            <StatusIcon status={s} />
            {s === 'sold' ? 'Sold' : STATUS_LABEL[s]}
          </button>
        ))}
      </div>
      {shown === 'being_groomed' && <StatusTag status={shown} />}
    </div>
  )

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const [yardId, slot] = String(f.get('place')).split('|')
    const next: Car = {
      rego: String(f.get('rego')).trim().toUpperCase(),
      make: String(f.get('make')).trim(),
      colour: String(f.get('colour')),
      yardId: yardId || null,
      slot: slot || null,
      // Saving never changes the status (the store and save_car keep it); this just fills the shape.
      status: car.status,
    }
    if (await act((store) => store.saveCar(me!.id, next, isNew))) onMoved(next)
  }

  async function remove() {
    const onJob = state.tasks.some((t) => t.rego === car.rego && (t.status === 'queued' || t.status === 'in_progress'))
    if (onJob && !window.confirm(`${car.rego} is on a job that isn't finished. Remove it anyway?`)) return
    if (await act((store) => store.removeCar(me!.id, car.rego))) {
      const rest = new URLSearchParams(params)
      rest.delete('car')
      setParams(rest, { replace: true, preventScrollReset: true })
    }
  }

  // Free bays in every yard, plus this car's own bay.
  const places = state.slots.filter(
    (s) => !state.cars.some((c) => c.rego !== car.rego && c.yardId === s.yardId && c.slot === s.code),
  )

  return (
    <form onSubmit={save} className="space-y-3 rounded-md border border-line bg-surface p-4">
      <h3 className="font-display text-lg font-semibold">{isNew ? `Add a car, ${carPlace(car, state.yards)}` : `Edit or move ${car.rego}`}</h3>
      {statusButtons}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1">
          <span className="label">Rego</span>
          <input name="rego" defaultValue={car.rego} readOnly={!isNew} required pattern="[A-Za-z0-9]{1,8}" className="font-mono uppercase" />
        </label>
        <label className="grid gap-1">
          <span className="label">Make and model</span>
          <input name="make" defaultValue={car.make} required placeholder="Toyota RAV4" />
        </label>
        <label className="grid gap-1">
          <span className="label">Colour</span>
          <select name="colour" defaultValue={car.colour}>
            {Object.keys(PAINT).map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label className="grid gap-1">
          <span className="label">Bay</span>
          <select name="place" defaultValue={car.yardId ? `${car.yardId}|${car.slot}` : ''}>
            <option value="">Not in a yard</option>
            {state.yards.map((y) => (
              <optgroup key={y.id} label={y.name}>
                {places
                  .filter((s) => s.yardId === y.id)
                  .map((s) => (
                    <option key={s.code} value={`${y.id}|${s.code}`}>
                      {y.name}, {slotLabel(s.code)}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="submit" className={BTN_MAIN}>
          {isNew ? 'Add car' : 'Save'}
        </button>
        {!isNew && (
          <button type="button" onClick={remove} className={BTN}>
            Remove car
          </button>
        )}
      </div>
    </form>
  )
}
