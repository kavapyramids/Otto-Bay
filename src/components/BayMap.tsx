import { Maximize2, Minus, Plus } from 'lucide-react'
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import type { Car, Section, Slot, Task } from '../domain/types.ts'
import { centerOn, clampView, dragPans, fitView, isZoomed, MAX_ZOOM, panBy, showsRect, touchActionFor, wheelZooms, zoomAt, type View } from '../lib/mapZoom.ts'
import { nextBayIndex, type BayKey } from '../lib/bayNav.ts'
import { drawLayout, type Drawn } from '../lib/mapDraw.ts'
import LotBays from './LotBays.tsx'
import LotGround, { LotDefs } from './LotGround.tsx'

/** Room kept round a bay when a search link or the arrow keys pan it into view. */
const PAD = 10
/** A finger or mouse that moves less than this (px) between down and up is a tap on a bay, not a drag. */
const TAP_SLOP = 6
/** What the + and - buttons multiply the zoom by. */
const BUTTON_STEP = 1.5
const NO_SECTIONS: Section[] = []
const NO_REGOS: ReadonlySet<string> = new Set()
const ZOOM_BTN = 'grid min-h-11 min-w-11 place-items-center px-3 font-semibold hover:bg-surface-alt disabled:opacity-50 focus-visible:-outline-offset-2'

interface BayMapProps {
  /** One yard's bays. */
  slots: Slot[]
  /** Cars parked in those bays (others are ignored). */
  cars: Car[]
  tasks: Task[]
  /** The yard's sections: they set how the bays are drawn (closer together, with names and row tags). Without them each bay is drawn where it is stored. */
  sections?: Section[]
  /** The signed-in person's id: a car with an open job for them is marked "your job". */
  mine?: string | null
  label: string
  picked: string | null
  onPick: (slot: Slot, car: Car | undefined) => void
  /** Sits at the right end of the row under the map, level with the zoom buttons. */
  children?: ReactNode
  /** The layout editor's full-screen lot: the map fills the space its parent gives it (no border, no zoom buttons). */
  fill?: boolean
  /** Extra drawing between the ground and the bays (the editor's section outlines), given the drawn layout and the fitted view. */
  underlay?: (drawn: Drawn, fit: View) => ReactNode
}

/**
 * One yard drawn as a lot (Phase 25): a slab with painted bays, each parked car seen from above in its own paint. Used by the yard
 * maps and the layout editor's preview, so the preview matches the real map. The whole yard fits its box both ways; pinch, drag,
 * Ctrl + wheel and the - / + / Whole yard buttons change the SVG viewBox only (the page never zooms or scrolls sideways).
 * Not zoomed in, one finger and a plain wheel scroll the page; zoomed in, one finger pans the map.
 */
export default function BayMap({ slots, sections = NO_SECTIONS, cars, tasks, mine = null, label, picked, onPick, children, fill = false, underlay }: BayMapProps) {
  const drawn = useMemo(() => drawLayout(slots, sections), [slots, sections])
  const { bounds } = drawn
  const box = useRef<HTMLDivElement>(null)
  const parked = useMemo(() => new Map([...cars].reverse().map((c) => [`${c.yardId}:${c.slot}`, c])), [cars])
  const mineRegos = useMemo(
    () => (mine ? new Set(tasks.filter((t) => t.assignedTo === mine && t.rego && (t.status === 'queued' || t.status === 'in_progress')).map((t) => t.rego!)) : NO_REGOS),
    [tasks, mine],
  )

  // The box's shape (width over height); the view is always this shape so the yard is never stretched.
  const [aspect, setAspect] = useState(bounds.w / bounds.h)
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const measure = () => {
      if (el.clientWidth > 0 && el.clientHeight > 0) setAspect(el.clientWidth / el.clientHeight)
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const watch = new ResizeObserver(measure)
    watch.observe(el)
    return () => watch.disconnect()
  }, [])

  const fit = useMemo(() => fitView(bounds, aspect), [bounds, aspect])
  // null means Fit. Anything else is clamped to the current fit, so a resized box never leaves a stale view.
  const [view, setView] = useState<View | null>(null)
  const current = view ? clampView(view, fit) : fit
  const zoom = fit.w / current.w
  const update = useCallback(
    (next: (v: View) => View) =>
      setView((v) => {
        const base = v ? clampView(v, fit) : fit
        const moved = next(base)
        // Nothing to change (a bay already in view): keep the state as it is, so Fit stays exactly Fit.
        return moved === base ? v : moved
      }),
    [fit],
  )
  const zoomBy = (factor: number) => update((v) => zoomAt(v, fit, factor, 0.5, 0.5))

  const zoomed = isZoomed(current, fit)

  // Pointer moves arrive faster than the screen draws: they queue here and are applied together, once a frame (and at once when the finger lifts).
  const queued = useRef<((v: View) => View)[]>([])
  const frame = useRef(0)
  const flush = useCallback(() => {
    cancelAnimationFrame(frame.current)
    frame.current = 0
    const steps = queued.current
    queued.current = []
    if (steps.length) update((v) => steps.reduce((acc, step) => step(acc), v))
  }, [update])
  const later = (step: (v: View) => View) => {
    queued.current.push(step)
    if (!frame.current) frame.current = requestAnimationFrame(flush)
  }
  useEffect(() => () => cancelAnimationFrame(frame.current), [])

  // Ctrl or Cmd plus the wheel (a trackpad pinch arrives that way) zooms about the pointer; a plain wheel scrolls the page.
  // The zoom needs a non-passive listener to stop the browser zooming the page. Two fingers never pinch-zoom the page either.
  useEffect(() => {
    const el = box.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      if (!wheelZooms(e)) return
      e.preventDefault()
      const r = el.getBoundingClientRect()
      const dy = e.deltaY * (e.deltaMode === 1 ? 16 : 1)
      update((v) => zoomAt(v, fit, Math.exp(-dy * 0.002), (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height))
    }
    const onTouchMove = (e: TouchEvent) => e.touches.length > 1 && e.cancelable && e.preventDefault()
    el.addEventListener('wheel', onWheel, { passive: false })
    el.addEventListener('touchmove', onTouchMove, { passive: false })
    return () => {
      el.removeEventListener('wheel', onWheel)
      el.removeEventListener('touchmove', onTouchMove)
    }
  }, [fit, update])

  // Touch and mouse: one pointer drags, two pinch. A pointer that moved more than TAP_SLOP was a drag, so its click is swallowed.
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const start = useRef({ x: 0, y: 0 })
  const dragged = useRef(false)
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse') pointers.current.clear()
    if (pointers.current.size === 0) dragged.current = false
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    start.current = { x: e.clientX, y: e.clientY }
    if (pointers.current.size > 1) dragged.current = true
  }
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const was = pointers.current.get(e.pointerId)
    if (!was) return
    const r = e.currentTarget.getBoundingClientRect()
    const now = { x: e.clientX, y: e.clientY }
    if (pointers.current.size === 1) {
      if (!dragged.current) {
        if (Math.hypot(now.x - start.current.x, now.y - start.current.y) < TAP_SLOP) return
        dragged.current = true
        // Keep a dragging mouse tracked outside the box. Not before: capture would send the click to the box, not the bay.
        if (dragPans(zoomed, e.pointerType)) e.currentTarget.setPointerCapture(e.pointerId)
      }
      if (!dragPans(zoomed, e.pointerType)) return pointers.current.set(e.pointerId, now)
      later((v) => panBy(v, fit, -(now.x - was.x) / r.width, -(now.y - was.y) / r.height))
    } else if (pointers.current.size === 2) {
      const other = [...pointers.current].find(([id]) => id !== e.pointerId)![1]
      const before = {
        d: Math.hypot(was.x - other.x, was.y - other.y),
        x: (was.x + other.x) / 2,
        y: (was.y + other.y) / 2,
      }
      const after = {
        d: Math.hypot(now.x - other.x, now.y - other.y),
        x: (now.x + other.x) / 2,
        y: (now.y + other.y) / 2,
      }
      if (before.d > 0 && after.d > 0) {
        later((v) =>
          panBy(
            zoomAt(v, fit, after.d / before.d, (before.x - r.left) / r.width, (before.y - r.top) / r.height),
            fit,
            -(after.x - before.x) / r.width,
            -(after.y - before.y) / r.height,
          ),
        )
      }
    }
    pointers.current.set(e.pointerId, now)
  }
  const onPointerEnd = (e: PointerEvent<HTMLDivElement>) => {
    flush()
    pointers.current.delete(e.pointerId)
    // Cleared after the click that follows a mouse drag (which is swallowed), so it can never swallow a later, real click.
    if (pointers.current.size === 0) setTimeout(() => (dragged.current = false), 0)
  }

  // A bay picked by a search link is panned into view if it is off screen (never zoomed). A tap is on a bay already in view.
  const latest = useRef({ drawn, update })
  useEffect(() => {
    latest.current = { drawn, update }
  })
  useEffect(() => {
    const { drawn: now, update: up } = latest.current
    const b = now.bays.find((x) => x.slot.code === picked)
    if (!b) return
    up((v) => (showsRect(v, b, PAD) ? v : centerOn(v, fit, b.x + b.w / 2, b.y + b.h / 2, 0.5, 0.5, 1)))
    // Again when the fit changes: the first real measurement of the box, and a rotation.
  }, [picked, fit])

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
        if (s) onPick(s, parked.get(`${s.yardId}:${s.code}`))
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

  return (
    <div className={fill ? 'relative size-full' : 'relative'}>
      <p id={hintId} className="sr-only">
        Arrow keys move between bays. Home and End go to the first and last bay. Enter or Space opens a bay.
      </p>
      <div
        ref={box}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onLostPointerCapture={onPointerEnd}
        onClickCapture={(e) => {
          if (dragged.current) {
            e.stopPropagation()
            dragged.current = false
          }
        }}
        // pan-y at Fit: one finger scrolls the page. Zoomed in the map owns the touch (it pans, two fingers pinch).
        style={fill ? { touchAction: touchActionFor(zoomed) } : { touchAction: touchActionFor(zoomed), aspectRatio: bounds.w / bounds.h }}
        className={
          fill
            ? 'size-full overflow-hidden bg-surface-alt select-none'
            : 'max-h-[calc(100dvh-26rem)] min-h-48 w-full overflow-hidden sm:max-h-[calc(100dvh-24rem)] rounded-md border border-line bg-surface-alt select-none'
        }
      >
        <svg viewBox={`${current.x} ${current.y} ${current.w} ${current.h}`} className="block size-full" role="group" aria-label={label} aria-describedby={hintId}>
          <LotDefs />
          <LotGround drawn={drawn} fit={fit} />
          {underlay?.(drawn, fit)}
          <LotBays
            drawn={drawn}
            parked={parked}
            tasks={tasks}
            mineRegos={mineRegos}
            picked={picked}
            stop={stop}
            hintId={hintId}
            hinted={keysUsed}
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
      </div>
      {!fill && (
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
      <div role="group" aria-label="Zoom the map" className="inline-flex divide-x divide-line overflow-hidden rounded-sm border border-line bg-surface">
        <button type="button" aria-label="Zoom out" className={ZOOM_BTN} disabled={!zoomed} onClick={() => zoomBy(1 / BUTTON_STEP)}>
          <Minus className="size-5" aria-hidden />
        </button>
        <button type="button" aria-label="Zoom in" className={ZOOM_BTN} disabled={zoom >= MAX_ZOOM - 1e-6} onClick={() => zoomBy(BUTTON_STEP)}>
          <Plus className="size-5" aria-hidden />
        </button>
        <button
          type="button"
          aria-label="Show the whole yard"
          className={`${ZOOM_BTN} gap-2 ${zoomed ? 'text-brand-text outline-2 -outline-offset-2 outline-brand-text' : ''}`}
          disabled={!zoomed}
          onClick={() => setView(null)}
        >
          <span className="flex items-center gap-2">
            <Maximize2 className="size-4" aria-hidden />
            Whole yard
          </span>
        </button>
      </div>
      {children}
      </div>
      )}
    </div>
  )
}
