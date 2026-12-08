import { useCallback, useEffect, useRef, type PointerEvent, type RefObject } from 'react'
import { panBy, wheelZooms, zoomAt, type Fit, type View } from '../lib/mapZoom.ts'

/** A finger or mouse that moves less than this (px) between down and up is a tap on a bay, not a drag. */
export const TAP_SLOP = 6

/**
 * The yard map's pointer and wheel gestures: one pointer drags when `pans` (zoomed in, or the layout editor), two pinch, Ctrl or Cmd
 * plus the wheel zooms. A pointer that moved more than TAP_SLOP was a drag, so its click is swallowed (`onClickCapture`).
 */
export function useMapGestures(box: RefObject<HTMLDivElement | null>, fit: Fit, pans: boolean, update: (next: (v: View) => View) => void) {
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
  }, [box, fit, update])

  // Touch and mouse: one pointer drags, two pinch.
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
        if (pans) e.currentTarget.setPointerCapture(e.pointerId)
      }
      if (!pans) return pointers.current.set(e.pointerId, now)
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
  const onClickCapture = (e: { stopPropagation: () => void }) => {
    if (dragged.current) {
      e.stopPropagation()
      dragged.current = false
    }
  }
  // Only the box's own capture ending: a finger is captured to what it first touched (a bay, the ground), and taking the capture to the
  // box at the start of a drag ends that one, whose event bubbles up here; forgetting the finger then stopped the drag after one move.
  const onLostPointerCapture = (e: PointerEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget) onPointerEnd(e)
  }
  return { onPointerDown, onPointerMove, onPointerUp: onPointerEnd, onPointerCancel: onPointerEnd, onLostPointerCapture, onClickCapture }
}
