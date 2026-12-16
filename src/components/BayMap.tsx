import { Maximize2, Minus, Plus } from 'lucide-react'
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react'
import type { ShownStatus } from '../domain/cars.ts'
import type { Car, Section, Slot, Task, YardBlock } from '../domain/types.ts'
import { carryPan, centerOn, clampView, fitView, fitViewAbove, isFit, isZoomed, MAX_ZOOM, panBy, ROOM, showsRect, stepZoom, type Fit, type View } from '../lib/mapZoom.ts'
import { nextBayIndex, type BayKey } from '../lib/bayNav.ts'
import { bayState } from '../lib/slots.ts'
import { drawLayout, type Drawn } from '../lib/mapDraw.ts'
import LotBays, { type Choose } from './LotBays.tsx'
import LotGround, { LotDefs } from './LotGround.tsx'
import { useMapGestures } from './useMapGestures.ts'
import { BTN_ICON } from './buttons.ts'

/** Room kept round a bay when a search link or the arrow keys pan it into view. */
const PAD = 10
/** What the + and - buttons multiply the zoom by. */
const BUTTON_STEP = 1.5
const NO_SECTIONS: Section[] = []
const NO_BLOCKS: YardBlock[] = []
const NO_REGOS: ReadonlySet<string> = new Set()
/**
 * The editor's lot keeps this many px clear along the bottom at Fit: the zoom buttons sit over it (12 px up, 44 px
 * tall), so the lowest section's size handle (44 px box, a little above the bottom of the drawing) is never under one.
 */
const FILL_ROOM = 84

interface BayMapProps {
  /** One yard's bays. */
  slots: Slot[]
  /** Cars parked in those bays (others are ignored). */
  cars: Car[]
  tasks: Task[]
  /** The yard's sections: they set how the bays are drawn (closer together, with names and row tags). Without them each bay is drawn where it is stored. */
  sections?: Section[]
  /** The yard's roads, footpaths, buildings and fences (Phase 37): drawn under the bays, never tapped. */
  blocks?: YardBlock[]
  /** The signed-in person's id: a car with an open job for them is marked "your job". */
  mine?: string | null
  label: string
  picked: string | null
  onPick: (slot: Slot, car: Car | undefined) => void
  /** The layout editor's full-screen lot: the map fills the space its parent gives it (no border; the zoom buttons sit over a corner). */
  fill?: boolean
  /** Extra drawing between the ground and the bays (the editor's section outlines), given the drawn layout, the fitted view and how many screen px a map unit is now. */
  underlay?: (drawn: Drawn, fit: Fit, px: number) => ReactNode
  /** Screen controls over the map (the editor's size handles), given the drawn layout and the view; placed in % of the map's box. */
  overlay?: (drawn: Drawn, view: View) => ReactNode
  /** The layout editor: every section is drawn exactly where it is stored, with no pulling in (Phase 28). */
  exact?: boolean
  /** While a drag previews a changed layout, the view still fits this one, so the map does not rescale under the finger. */
  frame?: { slots: Slot[]; sections: Section[]; blocks: YardBlock[] }
  /** The layout editor (Phase 28): the view can go past the yard's edges into spare room (ROOM), to drag sections clear of the others. */
  roam?: boolean
  /** Filled with a way to pan the view by a share of its size, for the edge auto-pan while a section or a car is carried (on the Map it stops at the yard's edges). */
  panRef?: RefObject<((dfx: number, dfy: number) => void) | null>
  /** "Whole yard" was pressed (the editor then fits the layout as it is now). */
  onWholeYard?: () => void
  /** The Bay picker: only a free bay, or the car's own, can be picked, and each bay's name says which it is. */
  choose?: Choose
  /** The Bay picker's map: as tall as its pop-up allows, and on a phone it takes all the height its column leaves (no fixed shape), with the zoom buttons in a row below the drawing so they never cover a bay. */
  tall?: boolean
  /** The Map key's pick: cars whose shown status is another one are faded, so only these stand out. */
  only?: ShownStatus | null
  /** Regos the Map's search matches: their bays are ringed. */
  marked?: ReadonlySet<string>
  /** The car being carried: it is drawn by the overlay, so its bay shows none. */
  lifted?: string | null
}

/**
 * One yard drawn as a lot (Phase 25): a slab with painted bays, each parked car seen from above in its own paint. Used by the yard
 * maps and the layout editor's preview, so the preview matches the real map. The whole yard fits its box both ways; pinch, drag,
 * Ctrl + wheel and the - / + / Whole yard buttons change the SVG viewBox only (the page never zooms or scrolls sideways).
 * One finger (or a mouse drag) pans the map at every zoom, a little past each edge (Phase 29); a plain wheel scrolls the page, and so
 * does a finger anywhere off the map (the Map page's box is kept well short of the screen's height).
 */
export default function BayMap({ slots, sections = NO_SECTIONS, blocks = NO_BLOCKS, cars, tasks, mine = null, label, picked, onPick, fill = false, underlay, overlay, exact = false, frame, roam = false, panRef, onWholeYard, choose, tall = false, only = null, marked, lifted = null }: BayMapProps) {
  const drawn = useMemo(() => drawLayout(slots, sections, !exact, blocks), [slots, sections, blocks, exact])
  const framed = useMemo(() => (frame ? drawLayout(frame.slots, frame.sections, !exact, frame.blocks).bounds : null), [frame, exact])
  const bounds = framed ?? drawn.bounds
  const box = useRef<HTMLDivElement>(null)
  const parked = useMemo(() => new Map([...cars].reverse().map((c) => [`${c.yardId}:${c.slot}`, c])), [cars])
  const mineRegos = useMemo(
    () => (mine ? new Set(tasks.filter((t) => t.assignedTo === mine && t.rego && (t.status === 'queued' || t.status === 'in_progress')).map((t) => t.rego!)) : NO_REGOS),
    [tasks, mine],
  )

  // The box's size; the view is always its shape so the yard is never stretched. Null until measured.
  const [size, setSize] = useState<{ w: number; h: number } | null>(null)
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const measure = () => {
      const { clientWidth: w, clientHeight: h } = el
      if (w > 0 && h > 0) setSize((s) => (s && s.w === w && s.h === h ? s : { w, h }))
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const watch = new ResizeObserver(measure)
    watch.observe(el)
    return () => watch.disconnect()
  }, [])

  const fit: Fit = useMemo(() => {
    const whole = !size ? fitView(bounds, bounds.w / bounds.h) : fill ? fitViewAbove(bounds, size.w, size.h, FILL_ROOM) : fitView(bounds, size.w / size.h)
    return roam ? { ...whole, room: ROOM } : { ...whole, keep: bounds }
  }, [bounds, size, fill, roam])
  // The view fits a layout other than the one drawn (the editor holds it still after a drop): "Whole yard" then fits the drawn one.
  const held = framed !== null && (framed.x !== drawn.bounds.x || framed.y !== drawn.bounds.y || framed.w !== drawn.bounds.w || framed.h !== drawn.bounds.h)
  // null means Fit, and follows the box as it is resized. Anything else is clamped to the current fit, so a resized box never leaves a stale view.
  const [view, setView] = useState<View | null>(null)
  const current = view ? clampView(view, fit) : fit
  const zoom = fit.w / current.w
  const update = useCallback(
    (next: (v: View) => View | null) =>
      setView((v) => {
        const base = v ? clampView(v, fit) : fit
        const moved = next(base)
        // Nothing to change (a bay already in view): keep the state as it is, so Fit stays exactly Fit.
        return moved === base ? v : moved
      }),
    [fit],
  )
  const zoomBy = (factor: number) => update((v) => stepZoom(v, fit, factor, 0.5, 0.5))

  const zoomed = isZoomed(current, fit)
  const whole = isFit(current, fit) && !held

  const gestures = useMapGestures(box, fit, update)
  useEffect(() => {
    if (panRef) panRef.current = (dfx, dfy) => update((v) => (roam ? panBy : carryPan)(v, fit, dfx, dfy))
  }, [panRef, update, fit, roam])

  // A bay picked by a search link is panned into view if it is off screen (never zoomed). A tap is on a bay already in view.
  const latest = useRef({ drawn, update, fit })
  useEffect(() => {
    latest.current = { drawn, update, fit }
  })
  const measured = size !== null
  const pickedDrawn = drawn.bays.some((x) => x.slot.code === picked)
  useEffect(() => {
    const { drawn: now, update: up, fit: f } = latest.current
    const b = now.bays.find((x) => x.slot.code === picked)
    if (!b) return
    up((v) => (showsRect(v, b, PAD) ? v : centerOn(v, f, b.x + b.w / 2, b.y + b.h / 2, 0.5, 0.5, 1)))
    // Again once the box is first measured and once the bay is first drawn, but not on every resize (a rotation, the phone's
    // address bar folding away): that would pull the map back to the bay in the middle of a pan.
  }, [picked, measured, pickedDrawn])

  // Keyboard: the map is one tab stop (roving tabindex). `active` is the bay that holds it: the last one focused or clicked.
  // Arrow keys go by where the bays are drawn, not where they are stored.
  const [active, setActive] = useState(0)
  // The key instructions are read once: on the map, and on the bay Tab lands on until the arrow keys are first used.
  const hintId = useId()
  const [keysUsed, setKeysUsed] = useState(false)
  const stop = Math.min(active, slots.length - 1)
  const navSlots = useMemo(() => drawn.bays.map((b) => ({ ...b.slot, x: b.x, y: b.y })), [drawn])
  // The bays layer is redrawn only when its own inputs change, so its handlers read the latest state from here and keep one identity.
  const act = useRef<{
    moveTo: (index: number) => void
    pick: (index: number) => void
  } | null>(null)
  useEffect(() => {
    act.current = {
      moveTo: (index) => {
        const b = drawn.bays[index]
        if (!b) return
        setActive(index)
        box.current?.querySelector<SVGGElement>(`[data-i="${index}"]`)?.focus({ preventScroll: true })
        // Pan (never zoom) only if the bay is off screen, with a little room round it.
        update((v) => (showsRect(v, b, PAD) ? v : centerOn(v, fit, b.x + b.w / 2, b.y + b.h / 2, 0.5, 0.5, 1)))
      },
      pick: (index) => {
        const s = slots[index]
        const car = s && parked.get(`${s.yardId}:${s.code}`)
        // Choosing a bay: a bay with another car in it is not a choice.
        if (s && !(choose && bayState(car, choose.own) === 'taken')) onPick(s, car)
      },
    }
  })
  const onFocusBay = useCallback((i: number) => setActive(i), [])
  const onPickBay = useCallback((i: number) => act.current?.pick(i), [])
  const onKeyBay = useCallback(
    (e: KeyboardEvent<SVGGElement>, index: number) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        act.current?.pick(index)
      } else if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key) && !e.altKey && !e.ctrlKey && !e.metaKey) {
        e.preventDefault()
        setKeysUsed(true)
        act.current?.moveTo(nextBayIndex(navSlots, index, e.key as BayKey))
      }
    },
    [navSlots],
  )
  const ring = picked ? drawn.bays.find((b) => b.slot.code === picked) : undefined

  // Three bordered 44px squares over the map: stacked in its top right corner (a row on a short landscape phone, so it covers less of the map's edge), or (the editor's full-screen lot) in a row over its bottom corner, or (the Bay picker on a phone) in a row below the drawing.
  const corner = 'top-2 right-2 flex-col [@media(max-height:500px)]:flex-row'
  const zoomButtons = (
    <div
      role="group"
      aria-label="Zoom the map"
      className={`absolute z-10 flex gap-2 ${fill ? 'bottom-3 left-3 lg:right-3 lg:bottom-4 lg:left-auto' : tall ? `${corner} max-sm:static max-sm:mt-2 max-sm:flex-row max-sm:self-end` : corner}`}
    >
      <button type="button" aria-label="Zoom in" className={BTN_ICON} disabled={zoom >= MAX_ZOOM - 1e-6} onClick={() => zoomBy(BUTTON_STEP)}>
        <Plus className="size-5" aria-hidden />
      </button>
      <button type="button" aria-label="Zoom out" className={BTN_ICON} disabled={!zoomed} onClick={() => zoomBy(1 / BUTTON_STEP)}>
        <Minus className="size-5" aria-hidden />
      </button>
      <button
        type="button"
        aria-label="Show the whole yard"
        className={`${BTN_ICON} ${whole ? '' : 'outline-2 -outline-offset-2 outline-brand-text'}`}
        disabled={whole}
        onClick={() => {
          setView(null)
          onWholeYard?.()
        }}
      >
        <Maximize2 className="size-4" aria-hidden />
      </button>
    </div>
  )

  return (
    <div className={fill ? 'relative size-full' : tall ? 'relative max-sm:flex max-sm:min-h-0 max-sm:flex-1 max-sm:flex-col' : 'relative lg:h-full'}>
      <p id={hintId} className="sr-only">
        Arrow keys move between bays. Home and End go to the first and last bay. {choose ? 'Enter or Space chooses a free bay.' : 'Enter or Space opens a bay.'}
      </p>
      <div
        ref={box}
        data-map
        {...gestures}
        // The map owns every touch on it: one finger pans, two pinch. The page scrolls from anywhere off the map.
        style={fill ? { touchAction: 'none' } : { touchAction: 'none', aspectRatio: bounds.w / bounds.h }}
        className={
          fill
            ? 'relative size-full overflow-hidden bg-surface-alt select-none'
            : `${tall ? 'max-h-[calc(100dvh-17rem)] max-sm:aspect-auto! max-sm:max-h-none max-sm:flex-1' : 'max-h-[calc(100dvh-26rem)] sm:max-h-[calc(100dvh-24rem)] lg:aspect-auto! lg:h-full lg:max-h-none'} relative min-h-48 w-full overflow-hidden rounded-md border border-line bg-surface-alt select-none`
        }
      >
        <svg viewBox={`${current.x} ${current.y} ${current.w} ${current.h}`} className="block size-full" role="group" aria-label={label} aria-describedby={hintId}>
          <LotDefs />
          <LotGround drawn={drawn} fit={fit} />
          {underlay?.(drawn, fit, size ? size.w / current.w : 1)}
          <LotBays
            drawn={drawn}
            parked={parked}
            tasks={tasks}
            mineRegos={mineRegos}
            picked={picked}
            stop={stop}
            hintId={hintId}
            hinted={keysUsed}
            choose={choose}
            only={only}
            marked={marked}
            lifted={lifted}
            onFocusBay={onFocusBay}
            onPickBay={onPickBay}
            onKeyBay={onKeyBay}
          />
          {/* The selected bay's ring sits above every bay, so a neighbour's car never covers it. The bay's own name says it is pressed. */}
          {ring && (
            <g data-ring aria-hidden pointerEvents="none" fill="none">
              <rect x={ring.x - 1.6} y={ring.y - 1.6} width={ring.w + 3.2} height={ring.h + 3.2} rx={4.6} stroke="var(--lot-halo)" strokeWidth={4.6} />
              <rect x={ring.x - 1.6} y={ring.y - 1.6} width={ring.w + 3.2} height={ring.h + 3.2} rx={4.6} stroke="var(--lot-select)" strokeWidth={2.6} />
            </g>
          )}
        </svg>
        {overlay?.(drawn, current)}
      </div>
      {zoomButtons}
    </div>
  )
}
