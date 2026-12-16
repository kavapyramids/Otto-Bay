import { Move, Pencil, Send, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router'
import { carLabel, shownStatus, type ShownStatus } from '../domain/cars.ts'
import { isLive } from '../domain/queue.ts'
import { can, canEditYards } from '../domain/permissions.ts'
import type { Car, Slot } from '../domain/types.ts'
import { snapBay } from '../lib/bayNav.ts'
import { drawLayout, type DrawnBay } from '../lib/mapDraw.ts'
import type { View } from '../lib/mapZoom.ts'
import { bayCode, bayTitle, carPlace, moveQuestion } from '../lib/slots.ts'
import { useMedia } from '../lib/useMedia.ts'
import { useApp } from '../state.tsx'
import BayMap from './BayMap.tsx'
import CarForm from './CarForm.tsx'
import CarIcon from './CarIcon.tsx'
import CarNotes from './CarNotes.tsx'
import Drawer from './Drawer.tsx'
import Fold from './Fold.tsx'
import { CarriedCar, MoveBanner, MoveConfirm } from './MoveCar.tsx'
import MoveCarPicker, { BayChoice } from './MoveCarPicker.tsx'
import { StatusTag } from './CarStatus.tsx'
import TaskCard from './TaskCard.tsx'
import { BTN, BTN_MAIN, BTN_QUIET, BTN_QUIET_DANGER, tab } from './buttons.ts'
import { useHoldDrag } from './useHoldDrag.ts'

/** Scrolls glide unless the person asked their device for reduced motion. */
const glide = (): ScrollBehavior => (window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth')

/** Focus goes to the pick-a-bay banner, not to a bay. */
const BANNER = 'banner'

/** A car being dragged: how far, the bay under it, and the free bay a drop now would use. */
interface Carried {
  dx: number
  dy: number
  over: DrawnBay | null
  target: DrawnBay | null
}

interface YardMapProps {
  /** The status the person picked: other cars fade on the map. */
  only?: ShownStatus | null
  /** Regos the search matches: their bays are ringed. */
  marked?: ReadonlySet<string>
  /** The rest of the page, placed in the map's grid (Yards.tsx): Yard at a glance, search and the location panels. */
  children?: ReactNode
}

/**
 * The yard maps: one tab per yard, bays drawn from the slots and filled with the car's paint colour.
 * The drawn map fills the tab and zooms (BayMap).
 * Any bay opens one pop-up (a native dialog over a dimmed page): add a car to a free bay, or the car's details, status and move
 * form for a taken one. The page never scrolls sideways.
 * Which yard and bay are picked lives in the URL (?yard, ?car, ?slot), so any rego link can open it.
 * A car moves two ways (Phase 37), both ending in the same question before anything is saved: Move in its pop-up, then a free bay in
 * either yard (?move=REGO, so the yard tabs keep it and any other link ends it); or press, hold and drag it to a bay in this yard.
 */
export default function YardMap({ only = null, marked, children }: YardMapProps) {
  const { state, me, act, busy, error, clearError } = useApp()
  const [params, setParams] = useSearchParams()
  const ref = useRef<HTMLElement>(null)
  const focusRego = params.get('car')
  const focusCar = state.cars.find((c) => c.rego === focusRego)
  const yardId = params.get('yard') ?? focusCar?.yardId ?? state.yards[0].id
  const focusSlot = focusCar?.yardId === yardId ? focusCar.slot : params.get('slot')
  const slots = useMemo(() => state.slots.filter((s) => s.yardId === yardId), [state.slots, yardId])
  const sections = useMemo(() => state.sections.filter((s) => s.yardId === yardId), [state.sections, yardId])
  const blocks = useMemo(() => state.blocks.filter((b) => b.yardId === yardId), [state.blocks, yardId])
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

  // The car a bay is being picked for, and the move being asked about. `car` is kept as it was on screen: its place is the "from" the
  // save sends, so a car someone else has moved since is refused, not moved twice.
  const moving = selected ? undefined : state.cars.find((c) => c.rego === params.get('move'))
  const [asking, setAsking] = useState<{ car: Car; to: Slot } | null>(null)
  const [said, setSaid] = useState('')
  const choose = useMemo(() => (moving && yardName ? { yard: yardName, own: moving.rego } : undefined), [moving, yardName])

  // Where focus goes once the question has gone from the page: a bay's code, or the banner.
  const focusNext = useRef<string | null>(null)
  useEffect(() => {
    const next = focusNext.current
    if (next === null || asking) return
    focusNext.current = null
    const bays = [...(ref.current?.querySelectorAll<HTMLElement>('[data-bay]') ?? [])]
    const banner = next === BANNER ? ref.current?.querySelector<HTMLElement>('[data-move-banner]') : null
    ;(banner ?? bays.find((el) => el.dataset.bay === next) ?? bays.find((el) => el.tabIndex === 0))?.focus({ preventScroll: true })
  })

  const startMove = (car: Car) => (clearError(), setSaid(''), pick({ yard: car.yardId ?? yardId, move: car.rego }))
  const cancelMove = () => {
    focusNext.current = moving?.slot ?? ''
    setSaid(moving ? `${carLabel(moving)} was not moved.` : '')
    pick({ yard: yardId })
  }
  const pickTarget = (s: Slot, car: Car | undefined) => {
    if (!moving) return
    clearError()
    if (car) setSaid(`${carLabel(moving)} is already in ${bayCode(s)}. Pick a free bay.`)
    else setAsking({ car: moving, to: s })
  }
  // Escape leaves pick-a-bay. A dialog in front (the question, the tour) has its own.
  useEffect(() => {
    if (!moving || asking) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('dialog[open]') && cancelMove()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const cancelAsk = () => {
    if (!asking) return
    focusNext.current = moving ? asking.to.code : (asking.car.slot ?? '')
    // Closed while the move is saving: it still goes through, and confirmMove says so.
    if (!busy) setSaid(`${carLabel(asking.car)} was not moved.`)
    setAsking(null)
  }
  async function confirmMove() {
    if (!asking || !me) return
    const { car, to } = asking
    const saved = await act((store) => store.moveCar(me.id, car.rego, { yardId: car.yardId, slot: car.slot }, { yardId: to.yardId, slot: to.code }))
    // Refused: the page's banner says why in the database's words, and the board has been read again, so the car is where it really is.
    focusNext.current = saved ? to.code : moving ? BANNER : (car.slot ?? '')
    setSaid(saved ? `${carLabel(car)} is now in ${bayCode(to)}.` : '')
    setAsking(null)
    if (saved && moving) pick({ yard: yardId })
  }

  // Press, hold and drag. The same drawing as the map's own, so what the car snaps to is what is on screen.
  const drawn = useMemo(() => drawLayout(slots, sections, true, blocks), [slots, sections, blocks])
  const panRef = useRef<((dfx: number, dfy: number) => void) | null>(null)
  const parkedAt = (code: string | null | undefined) => state.cars.find((c) => c.yardId === yardId && c.slot === code)
  const { drag, wrap, handlers } = useHoldDrag<Car, Carried>(
    {
      grabAt: (target) => {
        const car = moving || asking || !me ? undefined : parkedAt(target.closest('[data-bay]')?.getAttribute('data-bay'))
        return car ? { grab: car, lift: 'hold', pans: true } : null
      },
      change: (_car, { dx, dy, at }) => {
        const over = snapBay(drawn.bays, at)
        return { dx, dy, over, target: over && !parkedAt(over.slot.code) ? over : null }
      },
      key: (edit) => (!edit ? '' : edit.target ? edit.target.slot.code : `${edit.dx},${edit.dy}`),
      onDrop: ({ grab, edit }) => {
        clearError()
        if (edit?.target) setAsking({ car: grab, to: edit.target.slot })
        else setSaid(`${carLabel(grab)} was not moved.`)
      },
    },
    panRef,
  )
  const carried = drag?.grab ?? asking?.car
  const overlay =
    carried &&
    ((_: unknown, view: View) => (
      <CarriedCar
        car={carried}
        view={view}
        home={carried.yardId === yardId ? drawn.bays.find((b) => b.slot.code === carried.slot) : undefined}
        target={drag ? (drag.edit?.target ?? null) : (drawn.bays.find((b) => b.slot.code === asking?.to.code) ?? null)}
        held={drag ? (drag.edit ?? { dx: 0, dy: 0, over: null }) : undefined}
      />
    ))
  const mouse = useMedia('(pointer: fine)')

  const popup = selected && (
    <Drawer labelledBy="car-popup-title" look="car" onClose={close}>
      {focusCar ? (
        <CarPanel key={focusCar.rego} car={focusCar} onMove={() => startMove(focusCar)} onMoved={(c) => pick(c.yardId ? { yard: c.yardId, car: c.rego } : { car: c.rego })} />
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
  // The pencil alone on a phone (its name is still Edit layout); the word beside it from sm up.
  const editLink = me && canEditYards(me) && (
    <Link to={`/yards/edit?yard=${encodeURIComponent(yardId)}`} aria-label="Edit layout" className={`${BTN_QUIET} inline-flex items-center gap-2 max-sm:min-w-11 max-sm:justify-center`}>
      <Pencil className="size-4" aria-hidden />
      <span className="max-sm:hidden">Edit layout</span>
    </Link>
  )
  // Always there, so opening a pop-up never changes the map's height (the map's fit is measured from its box).
  const hint = (
    <p className="text-sm text-ink-muted">
      {mouse ? 'Click' : 'Tap'} {moving ? 'a free bay to move it there.' : 'a bay to add, move or remove a car.'}
    </p>
  )

  return (
    <section ref={ref} aria-labelledby="yards-heading" className="space-y-3">
      <h2 id="yards-heading" className="sr-only">
        Yards
      </h2>
      <div className="flex items-end justify-between gap-2 border-b border-line">
        <div role="group" aria-label="Pick a yard" className="-m-1 flex gap-1 overflow-x-auto p-1">
          {state.yards.map((y) => (
            <button
              key={y.id}
              type="button"
              aria-pressed={y.id === yardId}
              onClick={() => pick(moving ? { yard: y.id, move: moving.rego } : { yard: y.id })}
              className={`${tab(y.id === yardId)} -mb-px shrink-0 py-2 max-sm:px-2.5`}
            >
              {y.name}
            </button>
          ))}
        </div>
        {editLink}
      </div>

      {/* One grid: on a laptop the map (as tall as Yard at a glance beside it) with the search under it, the panels across the bottom;
          on a phone everything stacks in the order it is given. */}
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_340px] lg:grid-rows-[minmax(24rem,1fr)_auto_auto] lg:gap-x-6 lg:gap-y-3 [&>*]:min-w-0">
        <div className="space-y-3 lg:col-start-1 lg:row-start-1 lg:flex lg:min-h-0 lg:flex-col lg:space-y-0 lg:gap-3">
          {moving && <MoveBanner key={moving.rego} car={moving} onCancel={cancelMove} />}
          {slots.length === 0 ? (
            <p className="rounded-md border border-line bg-surface-alt p-4 text-ink-muted">No bays in this yard yet.</p>
          ) : (
            <div ref={wrap} {...handlers} className="[-webkit-touch-callout:none] lg:min-h-0 lg:flex-1">
              <BayMap
                key={yardId}
                slots={slots}
                sections={sections}
                blocks={blocks}
                mine={me?.id}
                cars={state.cars}
                tasks={state.tasks}
                label={`${yardName} yard map`}
                picked={focusSlot}
                onPick={moving ? pickTarget : onPick}
                only={only}
                marked={marked}
                choose={choose}
                panRef={panRef}
                lifted={carried?.rego}
                overlay={overlay}
              />
            </div>
          )}
          {hint}
        </div>
        {children}
      </div>

      <p aria-live="polite" className="sr-only">
        {said}
      </p>
      {popup}
      {asking && <MoveConfirm question={moveQuestion(asking.car, asking.to, state.yards, state.slots)} onMove={() => void confirmMove()} onClose={cancelAsk} />}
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

interface CarPanelProps {
  car: Car
  /** Move was pressed: the map asks for a bay. */
  onMove: () => void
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
function CarPanel({ car, onMove, onMoved }: CarPanelProps) {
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
      {me && can(me, 'createTask') && (
        <Link to={`/office?rego=${encodeURIComponent(car.rego)}`} className={`${BTN_MAIN} flex items-center justify-center gap-2`}>
          <Send className="size-4" aria-hidden />
          Send a job
        </Link>
      )}
      {me && can(me, 'editCars') && (
        <button type="button" onClick={onMove} className={`${BTN} flex w-full items-center justify-center gap-2`}>
          <Move className="size-4" aria-hidden />
          Move
        </button>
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
