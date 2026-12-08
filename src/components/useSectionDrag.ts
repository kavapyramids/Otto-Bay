import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react'
import type { Car } from '../domain/types.ts'
import { dragEdit, type Edit, type Grab } from '../domain/yardEdit.ts'
import type { YardLayout } from '../domain/yards.ts'
import { TAP_SLOP } from './useMapGestures.ts'

/** On a touch screen a section lifts after a finger rests on it this long (ms); a finger that moves first scrolls or pans as before. */
export const HOLD_MS = 400

/** A drag in progress: what is held, and the change it would make if dropped now (null: none yet). */
export interface Drag {
  grab: Grab
  edit: Edit | null
}

interface Press {
  pointerId: number
  touch: boolean
  x: number
  y: number
  grab: Grab
  /** Map units per screen pixel when the press began. */
  scale: number
  live: boolean
  timer: ReturnType<typeof setTimeout> | undefined
  /** The held section's place and size last shown, so the preview redraws only when it snaps to somewhere new. */
  shown: string
  /** The change a drop now would make (kept here too: the drop must not wait for a render). */
  edit: Edit | null
}

/** What is under the pointer: a size handle, a section's outline or name chip, or one of its bays. */
function grabAt(target: EventTarget, draft: YardLayout): Grab | null {
  if (!(target instanceof Element)) return null
  const handle = target.closest('[data-handle]')
  const id = handle?.getAttribute('data-for')
  if (handle && id) return { kind: 'resize', id, axis: handle.getAttribute('data-handle') === 'y' ? 'y' : 'x' }
  const section = target.closest('[data-section]')?.getAttribute('data-section')
  if (section) return { kind: 'move', id: section }
  const code = target.closest('[data-bay]')?.getAttribute('data-bay')
  const owner = code ? draft.slots.find((b) => b.code === code)?.sectionId : null
  return owner ? { kind: 'move', id: owner } : null
}

/** Map units per screen pixel: the map's viewBox always has its box's shape, so one number does both ways. */
function unitsPerPx(wrap: HTMLElement | null): number {
  const svg = wrap?.querySelector('svg')
  const width = svg?.getBoundingClientRect().width ?? 0
  const view = Number(svg?.getAttribute('viewBox')?.split(' ')[2])
  return width > 0 && view > 0 ? view / width : 1
}

const where = (edit: Edit | null, id: string) => {
  const s = edit?.layout.sections.find((x) => x.id === id)
  return s ? `${s.x},${s.y},${s.rows},${s.bays},${edit!.problem ?? ''}` : ''
}

/**
 * Dragging sections and their size handles in the layout editor (Phase 28). The handlers go on a wrapper round the map and run in the
 * capture phase, before the map's own gestures:
 * - mouse or pen: press on a section and move past TAP_SLOP, and it drags at once;
 * - touch: rest a finger on a section for HOLD_MS (it lifts, and the phone buzzes if it can), then drag. A finger that moves past
 *   TAP_SLOP first is left to the map (the page scrolls at Fit, the map pans when zoomed); a second finger hands back to the map (pinch);
 * - a size handle drags at once with any pointer.
 * While a drag is live the map gets no moves (so it neither pans nor scrolls) but still gets the lift, so it forgets the pointer.
 * The drop calls `onDrop` once with the change (one undo step), or with null when it ends where it started.
 */
export function useSectionDrag(draft: YardLayout, cars: Car[], onDrop: (drag: Drag) => void) {
  const wrap = useRef<HTMLDivElement>(null)
  const press = useRef<Press | null>(null)
  const swallow = useRef(false)
  const [drag, setDrag] = useState<Drag | null>(null)
  const latest = useRef({ draft, cars, onDrop })
  useEffect(() => {
    latest.current = { draft, cars, onDrop }
  })

  const stop = () => {
    clearTimeout(press.current?.timer)
    press.current = null
    setDrag(null)
  }
  useEffect(() => () => clearTimeout(press.current?.timer), [])

  // A lifted section owns the finger: the page must not scroll under it. Needs a non-passive listener.
  useEffect(() => {
    const el = wrap.current
    if (!el) return
    const hold = (e: TouchEvent) => press.current?.live && e.cancelable && e.preventDefault()
    el.addEventListener('touchmove', hold, { passive: false })
    return () => el.removeEventListener('touchmove', hold)
  }, [])

  const lift = (p: Press) => {
    p.live = true
    setDrag({ grab: p.grab, edit: null })
  }

  const onPointerDownCapture = (e: PointerEvent<HTMLDivElement>) => {
    const old = press.current
    if (old && (e.pointerId === old.pointerId || e.pointerType === 'mouse')) {
      // The same pointer again, or the mouse (there is only one): that press lost its pointerup, so it is dropped and this one starts fresh.
      stop()
    } else if (old) {
      // A second finger: a pinch. Whatever was held goes back where it was.
      if (old.live) e.stopPropagation()
      return stop()
    }
    if (e.pointerType === 'mouse' && e.button !== 0) return
    const grab = grabAt(e.target, latest.current.draft)
    if (!grab) return
    const touch = e.pointerType === 'touch'
    const p: Press = { pointerId: e.pointerId, touch, x: e.clientX, y: e.clientY, grab, scale: unitsPerPx(wrap.current), live: false, timer: undefined, shown: '', edit: null }
    press.current = p
    if (grab.kind === 'resize') e.stopPropagation()
    else if (touch)
      p.timer = setTimeout(() => {
        if (press.current !== p) return
        navigator.vibrate?.(15)
        lift(p)
      }, HOLD_MS)
  }

  const onPointerMoveCapture = (e: PointerEvent<HTMLDivElement>) => {
    const p = press.current
    if (!p || e.pointerId !== p.pointerId) return
    const dx = e.clientX - p.x
    const dy = e.clientY - p.y
    if (!p.live) {
      if (Math.hypot(dx, dy) < TAP_SLOP) return
      // A quick swipe on a section is a scroll or a pan, as before.
      if (p.touch && p.grab.kind === 'move') return stop()
      lift(p)
      // Keep a mouse that leaves the map dragging: capture on the map's box, which still hears the lift and forgets the pointer.
      if (!p.touch) (e.target as Element).closest?.('[data-map]')?.setPointerCapture?.(e.pointerId)
    }
    e.stopPropagation()
    const { draft: now, cars: parked } = latest.current
    const edit = dragEdit(now, parked, p.grab, dx * p.scale, dy * p.scale)
    const at = where(edit, p.grab.id)
    if (at === p.shown) return
    p.shown = at
    p.edit = edit
    setDrag({ grab: p.grab, edit })
  }

  const onPointerUpCapture = (e: PointerEvent<HTMLDivElement>) => {
    const p = press.current
    if (!p || e.pointerId !== p.pointerId) return
    if (p.live) {
      // The click a drag ends with must not pick a bay or a section.
      swallow.current = true
      setTimeout(() => (swallow.current = false), 0)
      latest.current.onDrop({ grab: p.grab, edit: p.edit })
    }
    stop()
  }

  const onPointerCancelCapture = (e: PointerEvent<HTMLDivElement>) => {
    if (press.current?.pointerId === e.pointerId) stop()
  }

  const onClickCapture = (e: MouseEvent<HTMLDivElement>) => {
    if (!swallow.current) return
    swallow.current = false
    e.stopPropagation()
    e.preventDefault()
  }

  // A long press must not open the browser's menu (or the iPhone's callout) over a section.
  const onContextMenu = (e: MouseEvent<HTMLDivElement>) => {
    if (press.current?.touch) e.preventDefault()
  }

  return {
    drag,
    wrap,
    handlers: { onPointerDownCapture, onPointerMoveCapture, onPointerUpCapture, onPointerCancelCapture, onClickCapture, onContextMenu },
  }
}
