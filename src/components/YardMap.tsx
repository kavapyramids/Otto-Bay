import { MapPin, Pencil, Send, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { SHOWN_STATUSES, STATUS_LABEL, bayCountLine, carLabel, shownStatus, yardGlance, type ShownStatus } from '../domain/cars.ts'
import { isLive } from '../domain/queue.ts'
import { can, canEditYards } from '../domain/permissions.ts'
import type { Car, Slot } from '../domain/types.ts'
import { bayTitle, carPlace } from '../lib/slots.ts'
import { useApp } from '../state.tsx'
import BayMap from './BayMap.tsx'
import CarForm from './CarForm.tsx'
import CarIcon from './CarIcon.tsx'
import CarNotes from './CarNotes.tsx'
import Drawer from './Drawer.tsx'
import Fold from './Fold.tsx'
import MoveCarPicker, { BayChoice } from './MoveCarPicker.tsx'
import { StatusTag } from './CarStatus.tsx'
import TaskCard from './TaskCard.tsx'
import { BTN, BTN_MAIN, BTN_QUIET, BTN_QUIET_DANGER, tab } from './buttons.ts'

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
  // The Map key's pick: one status, or null for every car. It follows the person to another yard tab.
  const [only, setOnly] = useState<ShownStatus | null>(null)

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
    <Drawer labelledBy="car-popup-title" look="car" onClose={close}>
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
          <BayMap key={yardId} slots={slots} sections={sections} mine={me?.id} cars={state.cars} tasks={state.tasks} label={`${yardName} yard map`} picked={focusSlot} onPick={onPick} only={only} />
        </>
      )}

      {!selected && hint}

      <MapKey cars={state.cars.filter((c) => c.yardId === yardId)} only={only} onOnly={setOnly} />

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
        <NewCarPanel slot={slot} onAdded={onAdded} />
      ) : (
        <MoveCarPicker slot={slot} titleId={POPUP_TITLE} onMoved={onMoved} />
      )}
    </div>
  )
}

/**
 * Under the map: what each badge means, with how many cars in this yard have it (counted by yardGlance, like Yard at a glance). A
 * status is a button: it shows only those cars on the map (the others fade) and a second press, or Show all cars, brings them back.
 * Which cars are where is in the list beside the map.
 */
function MapKey({ cars, only, onOnly }: { cars: Car[]; only: ShownStatus | null; onOnly: (s: ShownStatus | null) => void }) {
  const { state, me } = useApp()
  const counts = new Map(yardGlance(cars, state.tasks, state.yards, state.slots).statuses.map((s) => [s.status, s.count]))
  const n = (c: number) => `${c} ${c === 1 ? 'car' : 'cars'}`
  return (
    <div className="space-y-1.5">
      <ul aria-label="Map key" className="flex flex-wrap gap-x-1 gap-y-1 text-sm">
        {SHOWN_STATUSES.map((s) => (
          <li key={s}>
            <button
              type="button"
              aria-pressed={only === s}
              aria-label={`${STATUS_LABEL[s]}, ${n(counts.get(s) ?? 0)}`}
              onClick={() => onOnly(only === s ? null : s)}
              className={`inline-flex min-h-11 items-center gap-1.5 rounded-sm px-2 hover:bg-surface-alt ${only === s ? 'bg-brand-tint ring-2 ring-ink ring-inset' : ''}`}
            >
              <StatusTag status={s} />
              <span className="font-semibold tabular-nums">{counts.get(s) ?? 0}</span>
            </button>
          </li>
        ))}
        {me && (
          <li className="inline-flex min-h-11 items-center gap-1 px-2 font-semibold text-brand-text">
            <MapPin className="size-4 shrink-0" aria-hidden />
            Your job
          </li>
        )}
      </ul>
      <p className="text-sm text-ink-muted">
        {only ? (
          <>
            Showing {STATUS_LABEL[only]} only.{' '}
            <button type="button" onClick={() => onOnly(null)} className="font-semibold text-brand-text underline">
              Show all cars
            </button>
          </>
        ) : (
          'Tap a status to show only those cars.'
        )}
      </p>
    </div>
  )
}

interface CarPanelProps {
  car: Car
  onMoved: (car: Car) => void
}

/** The pop-up's heading, which names the dialog. A bay is named by its code ("Add a car, bay M1-3", "GBB616, bay R2-2") or, when it has a name, "GBB616, Wash (R2-2)". */
const POPUP_TITLE = 'car-popup-title'
const popupTitle = (car: Car | null, bay: Slot | { code: string }) => (car ? `${carLabel(car)}, ${bayTitle(bay)}` : `Add a car, ${bayTitle(bay)}`)

/** A new car's panel: the car form (Add a car) opened on the bay that was tapped. */
function NewCarPanel({ slot, onAdded }: { slot: Slot; onAdded: (car: Car) => void }) {
  const { clearError } = useApp()
  const [, setParams] = useSearchParams()
  const cancel = () => (clearError(), setParams({ yard: slot.yardId }, { replace: true, preventScrollReset: true }))
  return (
    <div className="space-y-3">
      <h3 id={POPUP_TITLE} tabIndex={-1} className="font-display text-lg font-semibold outline-none">
        {popupTitle(null, slot)}
      </h3>
      <CarForm mode="add" start={{ yardId: slot.yardId, slot: slot.code }} onDone={onAdded} onCancel={cancel} showError={false} />
    </div>
  )
}

/** The tapped car's pop-up, for every role: its status and flags, Edit details, notes, History, and Picked up or Remove car. (Signed out, nobody reaches the Map.) */
function CarPanel({ car, onMoved }: CarPanelProps) {
  const { state, me, act, busy, now } = useApp()
  const [params, setParams] = useSearchParams()
  const [confirming, setConfirming] = useState(false)
  const shown = shownStatus(car, state.tasks)
  const label = carLabel(car)
  const sold = !!car.soldAt
  // The car's open jobs (the car to bring back on a Move car counts too): what is under way, and what is waiting.
  const openJobs = state.tasks.filter((t) => (t.status === 'queued' || t.status === 'in_progress') && (t.rego === car.rego || t.backRego === car.rego))

  async function leave(go: () => Promise<unknown>) {
    if (await go()) {
      const rest = new URLSearchParams(params)
      rest.delete('car')
      setParams(rest, { replace: true, preventScrollReset: true })
    }
  }
  const pickUp = () => leave(() => act((store) => store.markPickedUp(me!.id, car.rego)))
  async function remove() {
    const onJob = state.tasks.some((t) => t.rego === car.rego && (t.status === 'in_progress' || (t.status === 'queued' && isLive(t, now))))
    if (onJob && !window.confirm(`${label} is on a job that isn't finished. Remove it anyway?`)) return
    await leave(() => act((store) => store.removeCar(me!.id, car.rego)))
  }

  return (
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
        <StatusTag status={shown === 'sold' || shown === 'on_hold' ? car.status : shown} />
        {sold && <StatusTag status="sold" />}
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
      {me && can(me, 'createTask') && (
        <Link to={`/office?rego=${encodeURIComponent(car.rego)}`} className={`${BTN_MAIN} flex items-center justify-center gap-2`}>
          <Send className="size-4" aria-hidden />
          Send a job
        </Link>
      )}
      <Fold id="car-details" person={me?.id} title="Edit details" level="h3" defaultOpen>
        {/* Re-keyed by what the form holds, so it resets when someone else changes the car and never saves over their change. */}
        <CarForm key={[car.rego, car.yardId, car.slot, car.colour, car.make, car.bodyType, car.newOrUsed, car.registered].join('|')} mode="edit" car={car} onDone={onMoved} onCancel={() => setParams({ yard: car.yardId ?? '' }, { replace: true, preventScrollReset: true })} showError={false} />
      </Fold>
      <CarNotes rego={car.rego} inYard />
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
          <HistoryLink rego={car.rego} />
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
