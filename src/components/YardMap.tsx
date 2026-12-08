import { MapPin, Pencil } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router'
import { BODY_TYPES, BODY_TYPE_LABEL, isBodyType } from '../domain/bodyType.ts'
import { NOTE_MAX, SHOWN_STATUSES, bayCountLine, STATUS_LABEL, canMarkCleaned, shownStatus, statusSummary, yardCounts } from '../domain/cars.ts'
import { isLive } from '../domain/queue.ts'
import { can, canEditYards, canSetCarStatus } from '../domain/permissions.ts'
import type { Car, CarStatus, Slot } from '../domain/types.ts'
import { PAINT } from '../lib/paint.ts'
import { bayLabel, bayTitle, carPlace } from '../lib/slots.ts'
import { useApp } from '../state.tsx'
import BayList from './BayList.tsx'
import BayMap from './BayMap.tsx'
import CarIcon from './CarIcon.tsx'
import CarNotes from './CarNotes.tsx'
import Drawer from './Drawer.tsx'
import MoveCarPicker, { BayChoice } from './MoveCarPicker.tsx'
import { StatusIcon, StatusTag } from './CarStatus.tsx'
import { BTN, BTN_MAIN, RegoPlate } from './TaskCard.tsx'

/** List or Map, per device (the drawn map unless someone picked the list). */
const VIEW_KEY = 'gb-yard-view'
type View = 'list' | 'map'

function readView(): View {
  try {
    return localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'map'
  } catch {
    return 'map'
  }
}

/** Scrolls glide unless the person asked their device for reduced motion. */
const glide = (): ScrollBehavior => (window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth')

/**
 * The yard maps: one tab per yard, bays drawn from the slots and filled with the car's paint colour.
 * The drawn map fills the tab and zooms (BayMap); a List / Map toggle swaps it for the bays listed by section.
 * Any bay opens one pop-up (a native dialog over a dimmed page): add a car to a free bay, or the car's details, status and move
 * form for a taken one. The page never scrolls sideways.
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
  const slots = useMemo(() => state.slots.filter((s) => s.yardId === yardId), [state.slots, yardId])
  const sections = useMemo(() => state.sections.filter((s) => s.yardId === yardId), [state.sections, yardId])
  const yardName = state.yards.find((y) => y.id === yardId)?.name
  const editable = me !== null && can(me, 'editCars')
  const unparked = state.cars.filter((c) => c.yardId === null)

  const [view, setView] = useState<View>(readView)
  const asList = view === 'list'
  const chooseView = (next: View) => {
    setView(next)
    try {
      localStorage.setItem(VIEW_KEY, next)
    } catch {
      // The choice still works for now, it is just forgotten next time.
    }
  }

  // A link from search lands on the car: its row in the list, else the top of the section.
  useEffect(() => {
    if (!focusRego) return
    const row = asList ? ref.current?.querySelector('[aria-pressed="true"][data-bay]') : null
    ;(row ?? ref.current)?.scrollIntoView({ block: row ? 'center' : 'start', behavior: glide() })
  }, [focusRego, asList])

  const pick = (next: Record<string, string>) => setParams(next, { replace: true, preventScrollReset: true })
  const onPick = (s: Slot, car: Car | undefined) => pick(car ? { yard: yardId, car: car.rego } : { yard: yardId, slot: s.code })

  const selected = !!focusCar || (!!focusSlot && editable)
  // Closing the pop-up clears the pick and hands focus back to the bay it was opened from.
  const close = () => {
    const bay = [...(ref.current?.querySelectorAll<HTMLElement>('[data-bay]') ?? [])].find((el) => el.dataset.bay === focusSlot)
    pick({ yard: yardId })
    bay?.focus()
  }

  const popup = selected && (
    <Drawer look="popup" labelledBy="car-popup-title" onClose={close}>
      {focusCar ? (
        // Re-keyed by what the form holds, so it resets when someone else changes the car and never saves over their change.
        <CarPanel key={[focusCar.rego, focusCar.yardId, focusCar.slot, focusCar.colour, focusCar.make, focusCar.bodyType].join('|')} car={focusCar} editable={editable} onMoved={(c) => pick(c.yardId ? { yard: c.yardId, car: c.rego } : { car: c.rego })} />
      ) : (
        <EmptyBay
          key={`${yardId}-${focusSlot}`}
          slot={slots.find((s) => s.code === focusSlot) ?? { yardId, code: focusSlot ?? '', x: 0, y: 0, vertical: false, sectionId: null }}
          onAdded={(c) => pick({ yard: yardId, car: c.rego })}
          onMoved={close}
        />
      )}
      {focusCar && <CarNotes key={focusCar.rego} rego={focusCar.rego} inYard />}
    </Drawer>
  )
  const editLink = me && canEditYards(me) && (
    <Link to={`/yards/edit?yard=${encodeURIComponent(yardId)}`} className="inline-flex min-h-11 items-center gap-2 font-semibold underline hover:text-brand-text">
      <Pencil className="size-4" aria-hidden />
      Edit layout
    </Link>
  )
  const hint = <p className="text-sm text-ink-muted">{editable ? 'Tap a bay to add, move or remove a car.' : 'Tap a car to see where it is. Only groomers can add or move cars.'}</p>

  return (
    <section ref={ref} aria-labelledby="yards-heading" className="space-y-3">
      <h2 id="yards-heading" className="sr-only">
        Yards
      </h2>
      <div role="group" aria-label="Pick a yard" className="flex gap-1 border-b border-line">
        {state.yards.map((y) => (
          <button
            key={y.id}
            type="button"
            aria-pressed={y.id === yardId}
            onClick={() => pick({ yard: y.id })}
            className={`-mb-px border-b-2 px-3 py-2 font-semibold ${y.id === yardId ? 'border-brand text-ink' : 'border-transparent text-ink-muted hover:text-ink'}`}
          >
            {y.name}
          </button>
        ))}
      </div>

      {slots.length === 0 ? (
        <p className="rounded-md border border-line bg-surface-alt p-4 text-ink-muted">No bays in this yard yet.</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
            <div role="group" aria-label="Show the yard as" className="grid grid-cols-2 overflow-hidden rounded-sm border border-line">
              {(['map', 'list'] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={view === v}
                  onClick={() => chooseView(v)}
                  className={`min-h-11 px-4 py-2 font-semibold focus-visible:-outline-offset-2 ${view === v ? 'bg-ink text-surface' : 'bg-surface text-ink hover:bg-surface-alt'}`}
                >
                  {v === 'list' ? 'List' : 'Map'}
                </button>
              ))}
            </div>
            <p className="text-ink-muted">{bayCountLine(slots, state.cars.filter((c) => c.yardId === yardId))}</p>
          </div>
          {asList ? (
            <>
              <BayList slots={slots} sections={sections} cars={state.cars} tasks={state.tasks} label={`${yardName} yard bays`} picked={focusSlot} onPick={onPick} />
              {editLink}
            </>
          ) : (
            <BayMap key={yardId} slots={slots} sections={sections} mine={me?.id} cars={state.cars} tasks={state.tasks} label={`${yardName} yard map`} picked={focusSlot} onPick={onPick}>
              {editLink}
            </BayMap>
          )}
        </>
      )}

      {!selected && hint}

      <MapKey />

      {unparked.length > 0 && (
        <p className="flex flex-wrap items-center gap-2 text-sm text-ink-muted">
          Not in a yard: {unparked.map((c) => <RegoPlate key={c.rego} rego={c.rego} />)}
        </p>
      )}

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
        <CarPanel car={{ rego: '', make: '', colour: 'White', yardId: slot.yardId, slot: slot.code, status: 'needs_groom' }} editable onMoved={onAdded} isNew />
      ) : (
        <MoveCarPicker slot={slot} titleId={POPUP_TITLE} onMoved={onMoved} />
      )}
    </div>
  )
}

const noteOf = (f: FormData) => String(f.get('note') ?? '').trim() || undefined

/** The statuses a groomer sets by hand ("Being groomed" comes from the job in progress). */
const SETTABLE: CarStatus[] = ['needs_groom', 'ready', 'sold', 'on_hold']

/** Under the map: what each badge means, and each yard's counts ("Moorhouse: 1 ready, 2 need a groom"). */
function MapKey() {
  const { state, me } = useApp()
  return (
    <div className="space-y-2 text-sm">
      <ul aria-label="Map key" className="flex flex-wrap gap-x-4 gap-y-1">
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

/** The pop-up's heading, which names the dialog. A bay is named by its code ("Add a car, bay M1-3", "GBB616, bay R2-2") or, when it has a name, "GBB616, Wash (R2-2)". */
const POPUP_TITLE = 'car-popup-title'
const popupTitle = (car: Car, slots: Slot[]) => {
  const bay = bayTitle(slots.find((s) => s.yardId === car.yardId && s.code === car.slot) ?? { code: car.slot ?? '' })
  return car.rego ? `${car.rego}, ${bay}` : `Add a car, ${bay}`
}

/** Details of the tapped car; for the groomer, a form to add, edit, move (to any yard) or remove it. */
function CarPanel({ car, editable, isNew = false, onMoved }: CarPanelProps) {
  const { state, me, act, busy, now } = useApp()
  const [params, setParams] = useSearchParams()
  const shown = shownStatus(car, state.tasks)
  const setStatus = (status: CarStatus) => act((store) => store.setCarStatus(me!.id, car.rego, status))

  if (!editable) {
    return (
      <div className="space-y-2">
        <h3 id={POPUP_TITLE} data-autofocus tabIndex={-1} className="pr-12 font-display text-lg font-semibold outline-none">
          {popupTitle(car, state.slots)}
        </h3>
        <p className="flex flex-wrap items-center gap-2">
          <RegoPlate rego={car.rego} />
          <span className="inline-flex items-center gap-1.5">
            <CarIcon car={car} size={24} decorative />
            {car.colour} {car.make}
          </span>
        </p>
        <p className="text-sm text-ink-muted">{carPlace(car, state.yards, state.slots)}</p>
        <div className="flex flex-wrap items-center gap-3">
          <StatusTag status={shown} />
          <HistoryLink rego={car.rego} />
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
        // On hold stays until a groomer clears it; Cleaned makes it Ready for sales without a job.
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
            className={`flex items-center gap-1 px-3 py-2 text-sm font-semibold focus-visible:-outline-offset-2 ${car.status === s ? 'bg-ink text-surface' : 'bg-surface text-ink hover:bg-surface-alt'}`}
          >
            <StatusIcon status={s} />
            {s === 'sold' ? 'Sold' : STATUS_LABEL[s]}
          </button>
        ))}
      </div>
      {shown === 'being_groomed' && <StatusTag status={shown} />}
      <HistoryLink rego={car.rego} />
    </div>
  )

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const [yardId, slot] = String(f.get('place')).split('|')
    const bodyType = f.get('bodyType')
    const next: Car = {
      rego: String(f.get('rego')).trim().toUpperCase(),
      make: String(f.get('make')).trim(),
      colour: String(f.get('colour')),
      yardId: yardId || null,
      slot: slot || null,
      // Saving never changes the status (the store and save_car keep it); this just fills the shape.
      status: car.status,
      // Auto (empty) saves null: the icon goes back to the guess.
      bodyType: isBodyType(bodyType) ? bodyType : null,
    }
    if (await act((store) => store.saveCar(me!.id, next, isNew, noteOf(f)))) onMoved(next)
  }

  async function remove(note?: string) {
    const onJob = state.tasks.some((t) => t.rego === car.rego && (t.status === 'in_progress' || (t.status === 'queued' && isLive(t, now))))
    if (onJob && !window.confirm(`${car.rego} is on a job that isn't finished. Remove it anyway?`)) return
    if (await act((store) => store.removeCar(me!.id, car.rego, note))) {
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
    <form onSubmit={save} className="space-y-3">
      <div className="flex items-center justify-between gap-3 pr-12">
        {/* A new car's pop-up opens on Rego (the keyboard is the point); an existing car's on this heading, so no keyboard pops up. */}
        <h3 id={POPUP_TITLE} data-autofocus={isNew ? undefined : ''} tabIndex={-1} className="font-display text-lg font-semibold outline-none">
          {popupTitle(car, state.slots)}
        </h3>
        {!isNew && <CarIcon car={car} size={24} />}
      </div>
      {!isNew && <p className="-mt-2 text-sm text-ink-muted">{carPlace(car, state.yards, state.slots)}</p>}
      {statusButtons}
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
            {Object.keys(PAINT).map((c) => (
              <option key={c}>{c}</option>
            ))}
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
                      {y.name}, {bayLabel(s, true)}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
        </label>
      </div>
      <label className="grid gap-1">
        <span className="label">Note (optional)</span>
        <input name="note" maxLength={NOTE_MAX} autoComplete="off" placeholder="Came back from the panel shop" />
      </label>
      <div className="flex flex-wrap gap-2">
        <button type="submit" className={BTN_MAIN} disabled={busy}>
          {busy ? 'Saving…' : isNew ? 'Add car' : 'Save'}
        </button>
        {!isNew && (
          <button type="button" onClick={(e) => void remove(noteOf(new FormData(e.currentTarget.form!)))} className={BTN} disabled={busy}>
            {busy ? 'Saving…' : 'Remove car'}
          </button>
        )}
      </div>
    </form>
  )
}

/** Opens the car's past jobs and status changes. */
function HistoryLink({ rego }: { rego: string }) {
  return (
    <Link to={`/history?rego=${encodeURIComponent(rego)}`} className="inline-flex min-h-11 items-center text-sm font-semibold underline hover:text-brand-text">
      History
    </Link>
  )
}
