import { Maximize2, Minus, Plus } from 'lucide-react'
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { STATUS_LABEL, shownStatus } from '../domain/cars.ts'
import type { Car, Slot, Task } from '../domain/types.ts'
import { centerOn, clampView, dragPans, fitView, isZoomed, MAX_ZOOM, panBy, showsRect, touchActionFor, wheelZooms, zoomAt, type View } from '../lib/mapZoom.ts'
import { nextBayIndex, type BayKey } from '../lib/bayNav.ts'
import { paint } from '../lib/paint.ts'
import { slotLabel } from '../lib/slots.ts'
import { CAR_ICON_ASPECT, carIconName } from '../lib/carIcon.ts'
import CarIcon from './CarIcon.tsx'
import { StatusBadge } from './CarStatus.tsx'

/** Bay sizes in the map grid (same as the v0.1.0 demo). */
const BAY_LONG = 44
const BAY_SHORT = 26
const PAD = 10
/** A finger or mouse that moves less than this (px) between down and up is a tap on a bay, not a drag. */
const TAP_SLOP = 6
/** What the + and - buttons multiply the zoom by. */
const BUTTON_STEP = 1.5

/**
 * The car icon inside an occupied bay (Phase 18): drawn above the rego, in map units, so it zooms with the map and never
 * covers the rego. It is only drawn when it would be at least MIN_ICON_PX tall on screen: smaller than that the shapes blur
 * into one smudge (12px is about the least where a ute still reads as a ute), so the bay shows just its colour and rego.
 */
const BAY_ICON_H = 13
const BAY_ICON_TOP = 1
/** The rego sits this far below the bay's middle when the icon is shown (above it on a vertical bay: see iconAbove). */
const REGO_DROP = 7.5
/** A rego is drawn at 11px, or smaller so that it fits in this many map units (a bay is 44 long): 7 and 8 character regos shrink a little. */
const REGO_FIT = 40
const MIN_ICON_PX = 10
/** Screen pixels per map unit at or above which a bay draws its icon. Exported for the tests. */
const ICON_MIN_SCALE = MIN_ICON_PX / BAY_ICON_H

/**
 * Icon and rego are drawn in a landscape frame that a vertical bay turns a quarter turn, which carries the status badge from
 * the frame's top right corner round to its bottom right. So a vertical bay mirrors the frame's layout top to bottom, rego above
 * the icon, and the last character of a long rego stays clear of the badge.
 */
function iconLayout(vertical: boolean, hasIcon: boolean) {
  const sign = vertical ? -1 : 1
  const top = BAY_ICON_TOP - BAY_SHORT / 2
  return {
    /** The icon's top, from the bay's middle, in the frame. */
    iconTop: vertical ? -(top + BAY_ICON_H) : top,
    /** The rego's middle, from the bay's middle. */
    regoDy: hasIcon ? sign * REGO_DROP : 0,
  }
}

const size = (s: Slot) => (s.vertical ? { w: BAY_SHORT, h: BAY_LONG } : { w: BAY_LONG, h: BAY_SHORT })
const ZOOM_BTN = 'grid min-h-11 min-w-11 place-items-center px-3 font-semibold hover:bg-surface-alt disabled:opacity-50 focus-visible:-outline-offset-2'

interface BayMapProps {
  /** One yard's bays. */
  slots: Slot[]
  /** Cars parked in those bays (others are ignored). */
  cars: Car[]
  tasks: Task[]
  label: string
  picked: string | null
  onPick: (slot: Slot, car: Car | undefined) => void
  /** Fill the height the page gives it (the Map tab); otherwise the box takes the yard's own shape. */
  fill?: boolean
  /** Drawn over the map. */
  children?: ReactNode
}

/**
 * One yard drawn from its bays, each filled with the parked car's paint colour. Used by the yard maps and the
 * layout editor's preview, so the preview matches the real map. The whole yard fits its box both ways; pinch, drag,
 * Ctrl + wheel and the - / + / Whole yard buttons change the SVG viewBox only (the page never zooms or scrolls sideways).
 * Not zoomed in, one finger and a plain wheel scroll the page; zoomed in, one finger pans the map.
 */
export default function BayMap({ slots, cars, tasks, label, picked, onPick, fill = false, children }: BayMapProps) {
  const left = Math.min(...slots.map((s) => s.x)) - PAD
  const top = Math.min(...slots.map((s) => s.y)) - PAD
  const width = Math.max(...slots.map((s) => s.x + size(s).w)) + PAD - left
  const height = Math.max(...slots.map((s) => s.y + size(s).h)) + PAD - top
  const box = useRef<HTMLDivElement>(null)
  const parked = useMemo(() => new Map([...cars].reverse().map((c) => [`${c.yardId}:${c.slot}`, c])), [cars])

  // The box's shape (width over height); the view is always this shape so the yard is never stretched.
  const [aspect, setAspect] = useState(width / height)
  // The box's width in screen pixels (0 until measured), for the car icons' size threshold.
  const [boxPx, setBoxPx] = useState(0)
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const measure = () => {
      if (el.clientWidth <= 0 || el.clientHeight <= 0) return
      setAspect(el.clientWidth / el.clientHeight)
      setBoxPx(el.clientWidth)
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const watch = new ResizeObserver(measure)
    watch.observe(el)
    return () => watch.disconnect()
  }, [])

  const fit = useMemo(() => fitView({ x: left, y: top, w: width, h: height }, aspect), [left, top, width, height, aspect])
  // null means Fit. Anything else is clamped to the current fit, so a resized box never leaves a stale view.
  const [view, setView] = useState<View | null>(null)
  const current = view ? clampView(view, fit) : fit
  const zoom = fit.w / current.w
  const showIcons = boxPx / current.w >= ICON_MIN_SCALE
  const update = useCallback((next: (v: View) => View) => setView((v) => next(v ? clampView(v, fit) : fit)), [fit])
  const zoomBy = (factor: number) => update((v) => zoomAt(v, fit, factor, 0.5, 0.5))

  const zoomed = isZoomed(current, fit)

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
      update((v) => panBy(v, fit, -(now.x - was.x) / r.width, -(now.y - was.y) / r.height))
    } else if (pointers.current.size === 2) {
      const other = [...pointers.current].find(([id]) => id !== e.pointerId)![1]
      const before = { d: Math.hypot(was.x - other.x, was.y - other.y), x: (was.x + other.x) / 2, y: (was.y + other.y) / 2 }
      const after = { d: Math.hypot(now.x - other.x, now.y - other.y), x: (now.x + other.x) / 2, y: (now.y + other.y) / 2 }
      if (before.d > 0 && after.d > 0) {
        update((v) => panBy(zoomAt(v, fit, after.d / before.d, (before.x - r.left) / r.width, (before.y - r.top) / r.height), fit, -(after.x - before.x) / r.width, -(after.y - before.y) / r.height))
      }
    }
    pointers.current.set(e.pointerId, now)
  }
  const onPointerEnd = (e: PointerEvent<HTMLDivElement>) => {
    pointers.current.delete(e.pointerId)
    // Cleared after the click that follows a mouse drag (which is swallowed), so it can never swallow a later, real click.
    if (pointers.current.size === 0) setTimeout(() => (dragged.current = false), 0)
  }

  // A bay picked by a search link is panned into view if it is off screen (never zoomed). A tap is on a bay already in view.
  const latest = useRef({ slots, update })
  useEffect(() => {
    latest.current = { slots, update }
  })
  useEffect(() => {
    const { slots: all, update: up } = latest.current
    const s = all.find((x) => x.code === picked)
    if (!s) return
    const { w, h } = size(s)
    up((v) => (showsRect(v, { x: s.x, y: s.y, w, h }, PAD) ? v : centerOn(v, fit, s.x + w / 2, s.y + h / 2, 0.5, 0.5, 1)))
    // Again when the fit changes: the first real measurement of the box, and a rotation.
  }, [picked, fit])

  // Keyboard: the map is one tab stop (roving tabindex). `active` is the bay that holds it: the last one focused or clicked.
  const [active, setActive] = useState(0)
  // The key instructions are read once: on the map, and on the bay Tab lands on until the arrow keys are first used.
  const hintId = useId()
  const [keysUsed, setKeysUsed] = useState(false)
  const stop = Math.min(active, slots.length - 1)
  const moveTo = (index: number) => {
    const s = slots[index]
    if (!s) return
    setActive(index)
    box.current?.querySelector<SVGGElement>(`[data-i="${index}"]`)?.focus({ preventScroll: true })
    // Pan (never zoom) only if the bay is off screen, with a little room round it.
    const { w, h } = size(s)
    update((v) => (showsRect(v, { x: s.x, y: s.y, w, h }, PAD) ? v : centerOn(v, fit, s.x + w / 2, s.y + h / 2, 0.5, 0.5, 1)))
  }
  const onBayKey = (e: KeyboardEvent<SVGGElement>, index: number, select: () => void) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      select()
    } else if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key) && !e.altKey && !e.ctrlKey && !e.metaKey) {
      e.preventDefault()
      setKeysUsed(true)
      setKeysUsed(true)
      moveTo(nextBayIndex(slots, index, e.key as BayKey))
    }
  }

  return (
    <div className="relative">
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
        style={{ touchAction: touchActionFor(zoomed), aspectRatio: fill ? undefined : width / height }}
        className={`overflow-hidden rounded-md border border-line bg-surface-alt select-none ${fill ? 'h-[calc(100dvh-26rem)] min-h-72 sm:h-[calc(100dvh-20rem)]' : 'max-h-[70vh] w-full'}`}
      >
        <svg viewBox={`${current.x} ${current.y} ${current.w} ${current.h}`} className="block size-full" role="group" aria-label={label} aria-describedby={hintId}>
          {slots.map((s, i) => {
            const car = parked.get(`${s.yardId}:${s.code}`)
            const { w, h } = size(s)
            const isPicked = s.code === picked
            const ink = car ? paint(car.colour) : null
            // Text and icon outline against the paint: dark on the light colours, white on the dark ones.
            const edge = ink?.light ? '#1d1d1b' : '#ffffff'
            const select = () => onPick(s, car)
            const layout = iconLayout(!!s.vertical, !!car && showIcons)
            return (
              <g
                // Position too: a layout being edited can repeat a code until it is fixed (saving refuses it).
                key={`${s.code}:${i}`}
                data-bay={s.code}
                role="button"
                data-i={i}
                tabIndex={i === stop ? 0 : -1}
                onFocus={() => setActive(i)}
                aria-label={car ? `${car.rego}, ${carIconName(car)}, ${slotLabel(s.code)}, ${STATUS_LABEL[shownStatus(car, tasks)]}` : `Empty, ${slotLabel(s.code)}`}
                aria-pressed={isPicked}
                aria-describedby={i === stop && !keysUsed ? hintId : undefined}
                className="cursor-pointer outline-none [&:focus-visible>rect]:stroke-brand-text [&:focus-visible>rect]:stroke-3"
                onClick={select}
                onKeyDown={(e) => onBayKey(e, i, select)}
              >
                <rect
                  x={s.x}
                  y={s.y}
                  width={w}
                  height={h}
                  rx={3}
                  fill={ink?.fill ?? 'var(--color-surface)'}
                  stroke={isPicked ? 'var(--color-brand)' : car ? 'var(--color-ink)' : 'var(--color-field)'}
                  strokeWidth={isPicked ? 3 : 1.5}
                  strokeDasharray={car ? undefined : '3 2'}
                />
                {/* Icon and rego share one frame, turned together on a vertical bay. The icon is decorative: the bay's label says the colour and type. */}
                <g className="pointer-events-none" transform={s.vertical ? `rotate(-90 ${s.x + w / 2} ${s.y + h / 2})` : undefined}>
                  {car && showIcons && (
                    <g transform={`translate(${s.x + w / 2 - (BAY_ICON_H * CAR_ICON_ASPECT) / 2} ${s.y + h / 2 + layout.iconTop})`}>
                      <CarIcon car={car} size={BAY_ICON_H} decorative edge={edge} />
                    </g>
                  )}
                  <text
                    x={s.x + w / 2}
                    y={s.y + h / 2 + layout.regoDy}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize={car ? Math.min(11, REGO_FIT / (0.6 * car.rego.length)) : 11}
                    className="font-mono"
                    fill={car ? edge : 'var(--color-ink-muted)'}
                  >
                    {car ? car.rego : s.code}
                  </text>
                </g>
                {car && <StatusBadge status={shownStatus(car, tasks)} cx={s.x + w} cy={s.y} />}
              </g>
            )
          })}
        </svg>
      </div>
      <div role="group" aria-label="Zoom the map" className="mt-2 inline-flex divide-x divide-line overflow-hidden rounded-sm border border-line bg-surface">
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
  )
}
