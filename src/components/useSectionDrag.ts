import { useEffect, useRef, useState, type MouseEvent, type PointerEvent, type RefObject } from 'react'
import type { Car } from '../domain/types.ts'
import { dragEdit, type Edit, type Grab } from '../domain/yardEdit.ts'
import type { YardLayout } from '../domain/yards.ts'
import { edgePush } from '../lib/mapZoom.ts'
import { TAP_SLOP } from './useMapGestures.ts'

/** On a touch screen a section lifts after a finger rests on it this long (ms); a finger that moves first scrolls or pans as before. */
export const HOLD_MS = 400
/** Edge auto-pan: at full push the view moves this share of itself each millisecond (one view a second, at any frame rate). */
const EDGE_SPEED = 0.001
/** A frame that comes late (a slow phone, a busy tab) pans at most this much time's worth, so the view never leaps. */
const EDGE_MAX_MS = 100
/** With reduced motion the view steps instead: this share of itself, at most once every EDGE_STEP_MS. */
const EDGE_STEP = 0.25
const EDGE_STEP_MS = 450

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
  /** Where the view's corner was when the press began: a view that pans under a held section carries the section with it. */
  vx: number
  vy: number
  /** The pointer's latest place on screen. */
  cx: number
  cy: number
  /** Edge auto-pan: the animation frame asked for, the view's corner last seen, when the last frame ran and a reduced-motion step was taken. */
  raf: number
  seen: string
  ticked: number
  stepped: number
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

/** The map's view corner and its map units per screen pixel (the viewBox always has its box's shape, so one number does both ways). */
function viewOf(wrap: HTMLElement | null) {
  const svg = wrap?.querySelector('svg')
  const width = svg?.getBoundingClientRect().width ?? 0
  const [x = 0, y = 0, w = 0] = (svg?.getAttribute('viewBox') ?? '').split(' ').map(Number)
  return { x: x || 0, y: y || 0, scale: width > 0 && w > 0 ? w / width : 1 }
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
 *   TAP_SLOP first is left to the map (the page scrolls at Fit, the map pans when zoomed); a second finger before the lift hands back to
 *   the map (pinch); a second finger after it puts the section back, and the first finger then does nothing until it lifts (the map
 *   never heard its moves, so letting it pan again would jump the view);
 * - a size handle drags at once with any pointer.
 * While a drag is live the map gets no moves (so it neither pans nor scrolls) but still gets the lift, so it forgets the pointer.
 * The drop calls `onDrop` once with the change (one undo step), or with null when it ends where it started.
 */
export function useSectionDrag(
  draft: YardLayout,
  cars: Car[],
  onDrop: (drag: Drag) => void,
  pan?: RefObject<((dfx: number, dfy: number) => void) | null>,
) {
  const wrap = useRef<HTMLDivElement>(null)
  const press = useRef<Press | null>(null)
  const swallow = useRef(false)
  /** The finger whose lift a second finger cancelled: its moves are kept from the map until it lifts. */
  const dead = useRef<number | null>(null)
  const [drag, setDrag] = useState<Drag | null>(null)
  const latest = useRef({ draft, cars, onDrop })
  useEffect(() => {
    latest.current = { draft, cars, onDrop }
  })

  const stop = () => {
    clearTimeout(press.current?.timer)
    cancelAnimationFrame(press.current?.raf ?? 0)
    press.current = null
    setDrag(null)
  }
  useEffect(
    () => () => {
      clearTimeout(press.current?.timer)
      cancelAnimationFrame(press.current?.raf ?? 0)
    },
    [],
  )

  /** Works out the change a drop now would make, from the pointer and how far the view has panned since the press. */
  const follow = (p: Press) => {
    const view = viewOf(wrap.current)
    const dx = (p.cx - p.x) * p.scale + view.x - p.vx
    const dy = (p.cy - p.y) * p.scale + view.y - p.vy
    const { draft: now, cars: parked } = latest.current
    const edit = dragEdit(now, parked, p.grab, dx, dy)
    const at = where(edit, p.grab.id)
    if (at === p.shown) return
    p.shown = at
    p.edit = edit
    setDrag({ grab: p.grab, edit })
  }

  /**
   * Edge auto-pan, once a frame while a section is carried (not for the size handles): near an edge of the map's box that the pointer
   * has moved towards, the view pans that way (smoothly, or in steps with reduced motion), and the section goes with it, so it can be
   * carried past what was first on screen.
   */
  const edge = (p: Press, reduced: boolean) => (t: number) => {
    if (press.current !== p) return
    const box = wrap.current?.querySelector('[data-map]')?.getBoundingClientRect()
    const panBy = pan?.current
    if (box && panBy) {
      const push = edgePush(p.cx - box.left, p.cy - box.top, box.width, box.height, undefined, { x: p.cx - p.x, y: p.cy - p.y })
      if (push.x || push.y) {
        const ms = p.ticked ? Math.min(t - p.ticked, EDGE_MAX_MS) : 0
        if (!reduced) panBy(push.x * EDGE_SPEED * ms, push.y * EDGE_SPEED * ms)
        else if (t - p.stepped >= EDGE_STEP_MS) {
          p.stepped = t
          panBy(Math.sign(push.x) * EDGE_STEP, Math.sign(push.y) * EDGE_STEP)
        }
      }
    }
    p.ticked = t
    // The pan shows up in the viewBox a frame later; the held section catches up when it does.
    const view = viewOf(wrap.current)
    const seen = `${view.x},${view.y}`
    if (seen !== p.seen) {
      p.seen = seen
      follow(p)
    }
    p.raf = requestAnimationFrame(edge(p, reduced))
  }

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
    const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
    p.seen = ''
    if (p.grab.kind === 'move') p.raf = requestAnimationFrame(edge(p, reduced))
  }

  const onPointerDownCapture = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerId === dead.current) dead.current = null
    const old = press.current
    if (old && (e.pointerId === old.pointerId || e.pointerType === 'mouse')) {
      // The same pointer again, or the mouse (there is only one): that press lost its pointerup, so it is dropped and this one starts fresh.
      stop()
    } else if (old) {
      // A second finger: a pinch. Whatever was held goes back where it was.
      if (old.live) {
        e.stopPropagation()
        dead.current = old.pointerId
      }
      return stop()
    }
    if (e.pointerType === 'mouse' && e.button !== 0) return
    const grab = grabAt(e.target, latest.current.draft)
    if (!grab) return
    const touch = e.pointerType === 'touch'
    const view = viewOf(wrap.current)
    const p: Press = {
      pointerId: e.pointerId,
      touch,
      x: e.clientX,
      y: e.clientY,
      grab,
      scale: view.scale,
      vx: view.x,
      vy: view.y,
      cx: e.clientX,
      cy: e.clientY,
      raf: 0,
      seen: '',
      ticked: 0,
      stepped: -Infinity,
      live: false,
      timer: undefined,
      shown: '',
      edit: null,
    }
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
    if (e.pointerId === dead.current) return e.stopPropagation()
    const p = press.current
    if (!p || e.pointerId !== p.pointerId) return
    if (!p.live) {
      if (Math.hypot(e.clientX - p.x, e.clientY - p.y) < TAP_SLOP) return
      // A quick swipe on a section is a scroll or a pan, as before.
      if (p.touch && p.grab.kind === 'move') return stop()
      lift(p)
      // Keep a mouse that leaves the map dragging: capture on the map's box, which still hears the lift and forgets the pointer.
      if (!p.touch) (e.target as Element).closest?.('[data-map]')?.setPointerCapture?.(e.pointerId)
    }
    e.stopPropagation()
    p.cx = e.clientX
    p.cy = e.clientY
    follow(p)
  }

  const onPointerUpCapture = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerId === dead.current) dead.current = null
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
    if (e.pointerId === dead.current) dead.current = null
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
    // `data-held` is on the wrapper from the lift to the drop, so a test (or a style) can tell when something is held.
    handlers: { 'data-held': drag ? '' : undefined, onPointerDownCapture, onPointerMoveCapture, onPointerUpCapture, onPointerCancelCapture, onClickCapture, onContextMenu },
  }
}
