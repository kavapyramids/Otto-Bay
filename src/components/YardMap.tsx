import { MapPin, Pencil, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router'
import { BODY_TYPES, BODY_TYPE_LABEL, isBodyType } from '../domain/bodyType.ts'
import { SHOWN_STATUSES, bayCountLine, STATUS_LABEL, canMarkCleaned, shownStatus } from '../domain/cars.ts'
import { isLive } from '../domain/queue.ts'
import { canEditYards, canSetCarFlag } from '../domain/permissions.ts'
import { draftOf } from '../data/store.ts'
import type { Car, CarStatus, NewOrUsed, Slot } from '../domain/types.ts'
import { PAINT } from '../lib/paint.ts'
import { bayTitle, carPlace } from '../lib/slots.ts'
import { useApp } from '../state.tsx'
import BayField from './BayField.tsx'
import BayMap from './BayMap.tsx'
import CarIcon from './CarIcon.tsx'
import CarNotes from './CarNotes.tsx'
import Drawer from './Drawer.tsx'
import Fold from './Fold.tsx'
import MoveCarPicker, { BayChoice } from './MoveCarPicker.tsx'
import { StatusIcon, StatusTag } from './CarStatus.tsx'
import { BTN, BTN_MAIN, BTN_QUIET, BTN_QUIET_DANGER, segment, tab } from './buttons.ts'

/** Scrolls glide unless the person asked their device for reduced motion. */
const glide = (): ScrollBehavior => (window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth')

/**
 * The yard maps: one tab per yard, bays drawn from the slots and filled with the car's paint colour.
 * The drawn map fills the tab and zooms (BayMap).
 * Any bay opens one pop-up (a native dialog over a dimmed page): add a car to a free bay, or the car's details, status and move
 * form for a taken one. The page never scrolls sideways.
 * Which yard and bay are picked lives in the URL (?yard, ?car, ?slot), so any rego link can open it.
 */
export default function YardMap() {
  const { state, me, error, clearError } = useApp()
  const [params, setParams] = useSearchParams()
  const ref = useRef<HTMLElement>(null)
  const focusRego = params.get('car')
  const focusCar = state.cars.find((c) => c.rego === focusRego)
  const yardId = params.get('yard') ?? focusCar?.yardId ?? state.yards[0].id
  const focusSlot = focusCar?.yardId === yardId ? focusCar.slot : params.get('slot')
  const slots = useMemo(() => state.slots.filter((s) => s.yardId === yardId), [state.slots, yardId])
  const sections = useMemo(() => state.sections.filter((s) => s.yardId === yardId), [state.sections, yardId])
  const yardName = state.yards.find((y) => y.id === yardId)?.name

  // A link from search lands on the car: the top of the section.
  useEffect(() => {
    if (focusRego) ref.current?.scrollIntoView({ block: 'start', behavior: glide() })
  }, [focusRego])

  const pick = (next: Record<string, string>) => setParams(next, { replace: true, preventScrollReset: true })
  // The page's banner is hidden behind the pop-up, so a refusal shows inside it; a new pick starts without the last one's.
  const onPick = (s: Slot, car: Car | undefined) => (clearError(), pick(car ? { yard: yardId, car: car.rego } : { yard: yardId, slot: s.code }))

  const selected = !!focusCar || !!focusSlot
  // Closing the pop-up clears the pick and hands focus back to the bay it was opened from.
  const close = () => {
    const bay = [...(ref.current?.querySelectorAll<HTMLElement>('[data-bay]') ?? [])].find((el) => el.dataset.bay === focusSlot)
    pick({ yard: yardId })
    bay?.focus()
  }

  const popup = selected && (
    <Drawer labelledBy="car-popup-title" onClose={close}>
      {focusCar ? (
        <CarPanel key={focusCar.rego} car={focusCar} onMoved={(c) => pick(c.yardId ? { yard: c.yardId, car: c.rego } : { car: c.rego })} />
      ) : (
        <EmptyBay
          key={`${yardId}-${focusSlot}`}
          slot={slots.find((s) => s.code === focusSlot) ?? { yardId, code: focusSlot ?? '', x: 0, y: 0, vertical: false, sectionId: null }}
          onAdded={(c) => pick({ yard: yardId, car: c.rego })}
          onMoved={close}
        />
      )}
      {error && (
        <p role="alert" className="mt-3 font-semibold text-alert">
          {error}
        </p>
      )}
    </Drawer>
  )
  const editLink = me && canEditYards(me) && (
    <Link to={`/yards/edit?yard=${encodeURIComponent(yardId)}`} className={`${BTN_QUIET} inline-flex items-center gap-2`}>
      <Pencil className="size-4" aria-hidden />
      Edit layout
    </Link>
  )
  const hint = <p className="text-sm text-ink-muted">Tap a bay to add, move or remove a car.</p>

  return (
    <section ref={ref} aria-labelledby="yards-heading" className="space-y-3">
      <h2 id="yards-heading" className="sr-only">
        Yards
      </h2>
      <div className="flex items-end justify-between gap-2 border-b border-line">
        <div role="group" aria-label="Pick a yard" className="flex gap-1">
          {state.yards.map((y) => (
            <button
              key={y.id}
              type="button"
              aria-pressed={y.id === yardId}
              onClick={() => pick({ yard: y.id })}
              className={`${tab(y.id === yardId)} -mb-px py-2 max-sm:px-2.5`}
            >
              {y.name}
            </button>
          ))}
        </div>
        {editLink}
      </div>

      {slots.length === 0 ? (
        <p className="rounded-md border border-line bg-surface-alt p-4 text-ink-muted">No bays in this yard yet.</p>
      ) : (
        <>
          <p className="text-ink-muted">{bayCountLine(slots, state.cars.filter((c) => c.yardId === yardId))}</p>
          <BayMap key={yardId} slots={slots} sections={sections} mine={me?.id} cars={state.cars} tasks={state.tasks} label={`${yardName} yard map`} picked={focusSlot} onPick={onPick} />
        </>
      )}

      {!selected && hint}

      <MapKey />

      {popup}
    </section>
  )
}

/** An empty bay's pop-up: New car (the form, shown first) or Move a car here (any car on the board). */
function EmptyBay({ slot, onAdded, onMoved }: { slot: Slot; onAdded: (car: Car) => void; onMoved: () => void }) {
  const [mode, setMode] = useState<'new' | 'move'>('new')
  return (
    <div className="space-y-3">
      <BayChoice mode={mode} onChange={setMode} />
      {mode === 'new' ? (
        <CarPanel car={{ rego: '', make: '', colour: 'White', yardId: slot.yardId, slot: slot.code, status: 'needs_groom' }} onMoved={onAdded} isNew />
      ) : (
        <MoveCarPicker slot={slot} titleId={POPUP_TITLE} onMoved={onMoved} />
      )}
    </div>
  )
}

/** The statuses anyone sets by hand ("Being groomed" comes from the job in progress). */
const SETTABLE: CarStatus[] = ['needs_groom', 'ready']

/** Under the map, a plain row: what each badge means. Which cars are where is in the list beside the map. */
function MapKey() {
  const { me } = useApp()
  return (
    <ul aria-label="Map key" className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {SHOWN_STATUSES.map((s) => (
          <li key={s}>
            <StatusTag status={s} />
          </li>
        ))}
        {me && (
          <li className="inline-flex items-center gap-1 font-semibold text-brand-text">
            <MapPin className="size-4 shrink-0" aria-hidden />
            Your job
          </li>
        )}
    </ul>
  )
}

interface CarPanelProps {
  car: Car
  isNew?: boolean
  onMoved: (car: Car) => void
}

/** The pop-up's heading, which names the dialog. A bay is named by its code ("Add a car, bay M1-3", "GBB616, bay R2-2") or, when it has a name, "GBB616, Wash (R2-2)". */
const POPUP_TITLE = 'car-popup-title'
const popupTitle = (car: Car, slots: Slot[]) => {
  const bay = bayTitle(slots.find((s) => s.yardId === car.yardId && s.code === car.slot) ?? { code: car.slot ?? '' })
  return car.rego ? `${car.rego}, ${bay}` : `Add a car, ${bay}`
}

/** The tapped car's pop-up, for every role: a form to add, edit, move (to any yard) or remove it, and its status. (Signed out, nobody reaches the Map.) */
function CarPanel({ car, isNew = false, onMoved }: CarPanelProps) {
  const { state, me, act, busy, now } = useApp()
  const [params, setParams] = useSearchParams()
  const shown = shownStatus(car, state.tasks)
  const setStatus = (status: CarStatus) => act((store) => store.setCarStatus(me!.id, car.rego, status))
  const setFlag = (flag: 'sold' | 'unavailable', on: boolean) => act((store) => store.setCarFlag(me!.id, car.rego, flag, on))

  // Status first (a 2 by 2 grid), then Cleaned: what most people open the pop-up for.
  const statusButtons = !isNew && (
    <>
      <div className="grid gap-1">
        <span className="label" aria-hidden>
          Status
        </span>
        <div role="group" aria-label={`Status of ${car.rego}`} className="grid grid-cols-2 gap-2">
          {SETTABLE.map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={car.status === s}
              onClick={() => car.status !== s && void setStatus(s)}
              className={`${segment(car.status === s, true)} flex items-center gap-1 px-3 text-sm`}
            >
              <StatusIcon status={s} />
              {STATUS_LABEL[s]}
            </button>
          ))}
          {/* Phase 35: Sold and On hold are flags beside the status (the database's Sold and Unavailable), for sales and managers only. */}
          {me && canSetCarFlag(me) && (
            <>
              <button type="button" aria-pressed={!!car.soldAt} onClick={() => void setFlag('sold', !car.soldAt)} className={`${segment(!!car.soldAt, true)} flex items-center gap-1 px-3 text-sm`}>
                <StatusIcon status="sold" />
                Sold
              </button>
              <button type="button" aria-pressed={!!car.unavailable} onClick={() => void setFlag('unavailable', !car.unavailable)} className={`${segment(!!car.unavailable, true)} flex items-center gap-1 px-3 text-sm`}>
                <StatusIcon status="on_hold" />
                On hold
              </button>
            </>
          )}
        </div>
      </div>
      {(canMarkCleaned(car) || shown === 'being_groomed') && (
      <div className="flex flex-wrap items-center gap-3">
        {canMarkCleaned(car) && (
          // On hold stays until a groomer clears it; Cleaned makes it Ready for sales without a job.
          <button type="button" className={`${BTN} flex items-center gap-1`} onClick={() => void setStatus('ready')}>
            <StatusIcon status="ready" />
            Cleaned
          </button>
        )}
        {shown === 'being_groomed' && <StatusTag status={shown} />}
      </div>
      )}
    </>
  )

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const [yardId, slot] = String(f.get('place')).split('|')
    const bodyType = f.get('bodyType')
    const rego = String(f.get('rego')).trim().toUpperCase()
    const newOrUsed = f.get('newOrUsed')
    const draft = {
      ...draftOf(car),
      rego: isNew ? rego : draftOf(car).rego,
      newOrUsed: newOrUsed === 'new' || newOrUsed === 'used' ? (newOrUsed as NewOrUsed) : null,
      make: String(f.get('make')).trim(),
      colour: String(f.get('colour')),
      yardId: yardId || null,
      slot: slot || null,
      // Auto (empty) saves null: the icon goes back to the guess.
      bodyType: isBodyType(bodyType) ? bodyType : null,
    }
    // Saving never changes the status (adding starts Needs groom); this just fills the shape the screen moves to.
    const next: Car = { ...car, rego: isNew ? rego : car.rego, make: draft.make, colour: draft.colour, yardId: draft.yardId, slot: draft.slot, bodyType: draft.bodyType, newOrUsed: draft.newOrUsed }
    const saved = isNew ? await act((store) => store.addCar(me!.id, draft)) : await act((store) => store.editCar(me!.id, car.rego, draft))
    if (saved) onMoved(next)
  }

  async function remove() {
    const onJob = state.tasks.some((t) => t.rego === car.rego && (t.status === 'in_progress' || (t.status === 'queued' && isLive(t, now))))
    if (onJob && !window.confirm(`${car.rego} is on a job that isn't finished. Remove it anyway?`)) return
    // A sold car is picked up, never removed (the database refuses to remove it).
    if (await act((store) => (car.soldAt ? store.markPickedUp(me!.id, car.rego) : store.removeCar(me!.id, car.rego)))) {
      const rest = new URLSearchParams(params)
      rest.delete('car')
      setParams(rest, { replace: true, preventScrollReset: true })
    }
  }

  // Every field the car's form holds; an existing car keeps them in the Edit details fold.
  const fields = (
    // Re-keyed by what the form holds, so it resets when someone else changes the car and never saves over their change
    // (Notes and the fold beside it keep what they hold). Notes about the car go in Notes, never on this form.
    <form key={[car.rego, car.yardId, car.slot, car.colour, car.make, car.bodyType, car.newOrUsed].join('|')} onSubmit={save} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1">
          <span className="label">Rego</span>
          <input name="rego" data-autofocus={isNew ? '' : undefined} defaultValue={car.rego} readOnly={!isNew} required pattern="[A-Za-z0-9]{1,8}" className="font-mono uppercase" />
        </label>
        <label className="grid gap-1">
          <span className="label">Make and model</span>
          <input name="make" defaultValue={car.make} required placeholder="Make and model" />
        </label>
        <label className="grid gap-1">
          <span className="label">Colour</span>
          <select name="colour" defaultValue={car.colour}>
            {(state.colours.length ? state.colours.map((c) => c.name) : Object.keys(PAINT)).map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label className="grid gap-1">
          <span className="label">New or used</span>
          <select name="newOrUsed" required={isNew} defaultValue={car.newOrUsed ?? ''}>
            <option value="" disabled={isNew}>
              {isNew ? 'Pick one' : 'Not set'}
            </option>
            <option value="new">New</option>
            <option value="used">Used</option>
          </select>
        </label>
        <label className="grid gap-1">
          <span className="label">Body type</span>
          <select name="bodyType" defaultValue={car.bodyType ?? ''}>
            <option value="">Auto</option>
            {BODY_TYPES.map((t) => (
              <option key={t} value={t}>
                {BODY_TYPE_LABEL[t]}
              </option>
            ))}
          </select>
        </label>
        <BayField value={car.yardId && car.slot ? { yardId: car.yardId, slot: car.slot } : null} own={car.rego} />
      </div>
      <button type="submit" className={BTN_MAIN} disabled={busy}>
        {busy ? 'Saving…' : isNew ? 'Add car' : 'Save'}
      </button>
    </form>
  )

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        {/* A new car's pop-up opens on Rego (the keyboard is the point); an existing car's on this heading, so no keyboard pops up. */}
        <h3 id={POPUP_TITLE} data-autofocus={isNew ? undefined : ''} tabIndex={-1} className="font-display text-lg font-semibold outline-none">
          {popupTitle(car, state.slots)}
        </h3>
        {!isNew && <CarIcon car={car} size={24} />}
      </div>
      {isNew ? (
        fields
      ) : (
        <>
          <p className="-mt-2 text-sm text-ink-muted">{carPlace(car, state.yards, state.slots)}</p>
          {statusButtons}
          <Fold id="car-details" person={me?.id} title="Edit details" level="h3" defaultOpen>
            {fields}
          </Fold>
          <CarNotes rego={car.rego} inYard />
          {/* The bottom row: History, then Remove car last. */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <HistoryLink rego={car.rego} />
            <button type="button" onClick={() => void remove()} className={`${BTN_QUIET_DANGER} inline-flex items-center gap-2`} disabled={busy}>
              <Trash2 className="size-4" aria-hidden />
              {busy ? 'Saving…' : car.soldAt ? 'Picked up' : 'Remove car'}
            </button>
          </div>
        </>
      )}
    </div>
  )
}

/** Opens the car's past jobs and status changes. */
function HistoryLink({ rego }: { rego: string }) {
  return (
    <Link to={`/history?rego=${encodeURIComponent(rego)}`} className={`${BTN_QUIET} inline-flex items-center text-sm`}>
      History
    </Link>
  )
}
