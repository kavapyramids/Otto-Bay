import { useEffect, useRef, useState, type MouseEvent, type PointerEvent, type RefObject } from 'react'
import { edgePush } from '../lib/mapZoom.ts'
import { TAP_SLOP } from './useMapGestures.ts'

/** What is held lifts after a finger (or, for a car on the Map, a mouse button) rests on it this long (ms); one that moves first scrolls or pans as before. */
export const HOLD_MS = 400
/** Edge auto-pan: at full push the view moves this share of itself each millisecond (one view a second, at any frame rate). */
const EDGE_SPEED = 0.001
/** A frame that comes late (a slow phone, a busy tab) pans at most this much time's worth, so the view never leaps. */
const EDGE_MAX_MS = 100
/** With reduced motion the view steps instead: this share of itself, at most once every EDGE_STEP_MS. */
const EDGE_STEP = 0.25
const EDGE_STEP_MS = 450

/** A drag in progress: what is held, and the change it would make if dropped now (null: none yet). */
export interface HoldDrag<G, E> {
  grab: G
  edit: E | null
}

/**
 * Something the pointer can pick up, and how it lifts:
 * - `now`: at once, with any pointer (a size handle);
 * - `move`: a mouse lifts it as soon as it moves, a finger has to rest on it first (a section in the editor);
 * - `hold`: every pointer has to rest on it first, so a quick mouse drag still pans the map (a car on the Map).
 */
export interface Grabbed<G> {
  grab: G
  lift: 'now' | 'move' | 'hold'
  /** The view pans when this is carried to the map's edge. */
  pans: boolean
}

/** How far the held thing has been carried since the press, and where the pointer is now, in map units. */
export interface Carry {
  dx: number
  dy: number
  at: { x: number; y: number }
}

export interface HoldRules<G, E> {
  /** What is under the pointer, if it can be picked up. */
  grabAt: (target: Element) => Grabbed<G> | null
  /** The change a drop now would make. */
  change: (grab: G, carry: Carry) => E | null
  /** The change as a short text: the preview redraws only when it differs. */
  key: (edit: E | null, grab: G) => string
  /** Called once with a drag's last change, or with null when it made none. */
  onDrop: (drag: HoldDrag<G, E>) => void
}

interface Press<G, E> {
  pointerId: number
  touch: boolean
  /** The map's box, which keeps hearing a mouse that leaves it. */
  box: Element | null
  x: number
  y: number
  held: Grabbed<G>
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
  /** The key of the change last shown, so the preview redraws only when it changes. */
  shown: string
  /** The change a drop now would make (kept here too: the drop must not wait for a render). */
  edit: E | null
}

/** The map's view corner, its map units per screen pixel (the viewBox always has its box's shape, so one number does both ways), and its box's corner on screen. */
function viewOf(wrap: HTMLElement | null) {
  const svg = wrap?.querySelector('svg')
  const { width = 0, left = 0, top = 0 } = svg?.getBoundingClientRect() ?? {}
  const [x = 0, y = 0, w = 0] = (svg?.getAttribute('viewBox') ?? '').split(' ').map(Number)
  return { x: x || 0, y: y || 0, scale: width > 0 && w > 0 ? w / width : 1, left, top }
}

/**
 * Press, hold and drag on the map: sections and size handles in the layout editor (useSectionDrag, Phase 28), cars on the Map
 * (YardMap, Phase 37). The handlers go on a wrapper round the map and run in the capture phase, before the map's own gestures:
 * - how each thing lifts is its `lift` (Grabbed). A rest of HOLD_MS lifts it, and a phone buzzes if it can;
 * - a pointer that moves past TAP_SLOP before the rest is over is left to the map (a pan); a second finger before the lift hands back
 *   to the map (pinch); a second finger after it puts the held thing back, and the first finger then does nothing until it lifts (the
 *   map never heard its moves, so letting it pan again would jump the view).
 * While a drag is live the map gets no moves (so it neither pans nor scrolls) but still gets the lift, so it forgets the pointer.
 */
export function useHoldDrag<G, E>(rules: HoldRules<G, E>, pan?: RefObject<((dfx: number, dfy: number) => void) | null>) {
  const wrap = useRef<HTMLDivElement>(null)
  const press = useRef<Press<G, E> | null>(null)
  const swallow = useRef(false)
  /** The finger whose lift a second finger cancelled: its moves are kept from the map until it lifts. */
  const dead = useRef<number | null>(null)
  const [drag, setDrag] = useState<HoldDrag<G, E> | null>(null)
  const latest = useRef(rules)
  useEffect(() => {
    latest.current = rules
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
  const follow = (p: Press<G, E>) => {
    const view = viewOf(wrap.current)
    const dx = (p.cx - p.x) * p.scale + view.x - p.vx
    const dy = (p.cy - p.y) * p.scale + view.y - p.vy
    const at = { x: view.x + (p.cx - view.left) * view.scale, y: view.y + (p.cy - view.top) * view.scale }
    const { grab } = p.held
    const edit = latest.current.change(grab, { dx, dy, at })
    const key = latest.current.key(edit, grab)
    if (key === p.shown) return
    p.shown = key
    p.edit = edit
    setDrag({ grab, edit })
  }

  /**
   * Edge auto-pan, once a frame while something that `pans` is carried: near an edge of the map's box that the pointer
   * has moved towards, the view pans that way (smoothly, or in steps with reduced motion), and the held thing goes with it, so it can be
   * carried past what was first on screen.
   */
  const edge = (p: Press<G, E>, reduced: boolean) => (t: number) => {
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
    // The pan shows up in the viewBox a frame later; the held thing catches up when it does.
    const view = viewOf(wrap.current)
    const seen = `${view.x},${view.y}`
    if (seen !== p.seen) {
      p.seen = seen
      follow(p)
    }
    p.raf = requestAnimationFrame(edge(p, reduced))
  }

  // Whatever is lifted owns the finger: the page must not scroll under it. Needs a non-passive listener.
  useEffect(() => {
    const el = wrap.current
    if (!el) return
    const hold = (e: TouchEvent) => press.current?.live && e.cancelable && e.preventDefault()
    // Let go off the map before the lift: the map never hears that, so the hold would lift it with nothing pressed.
    const release = (e: globalThis.PointerEvent) => {
      const p = press.current
      if (p && !p.live && p.pointerId === e.pointerId) stop()
    }
    el.addEventListener('touchmove', hold, { passive: false })
    window.addEventListener('pointerup', release)
    return () => {
      el.removeEventListener('touchmove', hold)
      window.removeEventListener('pointerup', release)
    }
  }, [])

  const lift = (p: Press<G, E>) => {
    p.live = true
    setDrag({ grab: p.held.grab, edit: null })
    // Keep a mouse that leaves the map dragging: capture on the map's box, which still hears the lift and forgets the pointer.
    if (!p.touch) p.box?.setPointerCapture?.(p.pointerId)
    const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
    p.seen = ''
    if (p.held.pans) p.raf = requestAnimationFrame(edge(p, reduced))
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
    const held = e.target instanceof Element ? latest.current.grabAt(e.target) : null
    if (!held) return
    const touch = e.pointerType === 'touch'
    const view = viewOf(wrap.current)
    const p: Press<G, E> = {
      pointerId: e.pointerId,
      touch,
      box: (e.target as Element).closest('[data-map]'),
      x: e.clientX,
      y: e.clientY,
      held,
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
    if (held.lift === 'now') e.stopPropagation()
    else if (touch || held.lift === 'hold')
      p.timer = setTimeout(() => {
        if (press.current !== p) return
        if (touch) navigator.vibrate?.(15)
        lift(p)
      }, HOLD_MS)
  }

  const onPointerMoveCapture = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerId === dead.current) return e.stopPropagation()
    const p = press.current
    if (!p || e.pointerId !== p.pointerId) return
    if (!p.live) {
      if (Math.hypot(e.clientX - p.x, e.clientY - p.y) < TAP_SLOP) return
      // Still waiting for the rest to be over: a quick swipe is a scroll or a pan, as before.
      if (p.timer !== undefined) return stop()
      lift(p)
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
      // The click a drag ends with must not pick a bay, a car or a section.
      swallow.current = true
      setTimeout(() => (swallow.current = false), 0)
      latest.current.onDrop({ grab: p.held.grab, edit: p.edit })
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

  // A long press must not open the browser's menu (or the iPhone's callout) over what is being held.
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
