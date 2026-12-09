// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useRef } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Fit, View } from '../lib/mapZoom.ts'
import { useMapGestures } from './useMapGestures.ts'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const FIT = { x: 0, y: 0, w: 100, h: 100, room: 1 }
/** The Map page's fit: the yard is kept in view and there is no spare room. */
const MAP: Fit = { x: 0, y: 0, w: 100, h: 100, keep: { x: 0, y: 0, w: 100, h: 100 } }
let view: View = FIT
const update = (next: (v: View) => View | null) => (view = next(view) ?? FIT)

beforeEach(() => {
  view = FIT
  // happy-dom lays nothing out and has no pointer capture: a 100px box, and capture that does nothing.
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 100, height: 100 } as DOMRect)
  HTMLElement.prototype.setPointerCapture = vi.fn()
})

function Harness({ fit = FIT }: { fit?: Fit }) {
  const box = useRef<HTMLDivElement>(null)
  const gestures = useMapGestures(box, fit, update)
  return (
    <div ref={box} data-testid="box" {...gestures}>
      <span>ground</span>
    </div>
  )
}

describe('a one-finger pan and lost pointer capture (Phase 28)', () => {
  const at = { pointerId: 1, pointerType: 'touch' }
  const start = () => {
    render(<Harness />)
    const ground = screen.getByText('ground')
    fireEvent.pointerDown(ground, { ...at, clientX: 50, clientY: 50 })
    fireEvent.pointerMove(ground, { ...at, clientX: 60, clientY: 50 })
    return ground
  }

  it("carries on when a child's capture ends: that is the capture moving to the box, not the finger lifting", () => {
    const ground = start()
    fireEvent.lostPointerCapture(ground, at)
    for (const x of [70, 80, 90]) fireEvent.pointerMove(ground, { ...at, clientX: x, clientY: 50 })
    fireEvent.pointerUp(ground, { ...at, clientX: 90, clientY: 50 })
    // Dragged 40px of a 100px box to the right: the view moved 40% of itself to the left.
    expect(view.x).toBeCloseTo(-40)
  })

  it("ends when the box's own capture ends", () => {
    const ground = start()
    fireEvent.lostPointerCapture(screen.getByTestId('box'), at)
    for (const x of [70, 80, 90]) fireEvent.pointerMove(ground, { ...at, clientX: x, clientY: 50 })
    expect(view.x).toBeCloseTo(-10)
  })
})

describe('the Map page at full view (Phase 29)', () => {
  const touch = (id: number, x: number) => ({ pointerId: id, pointerType: 'touch', clientX: x, clientY: 50 })

  it('a two-finger pan adds up and is never snapped back to the whole yard, even as the fingers draw a hair closer', () => {
    view = MAP
    render(<Harness fit={MAP} />)
    const ground = screen.getByText('ground')
    let a = 40
    let b = 60
    fireEvent.pointerDown(ground, touch(1, a))
    fireEvent.pointerDown(ground, touch(2, b))
    // Both fingers move right 1px at a time, one after the other, as real touches arrive: the gap grows a hair, then shrinks back.
    for (let i = 0; i < 10; i++) {
      fireEvent.pointerMove(ground, touch(2, ++b))
      fireEvent.pointerMove(ground, touch(1, ++a))
    }
    fireEvent.pointerUp(ground, touch(1, a))
    fireEvent.pointerUp(ground, touch(2, b))
    // Moved 10px of a 100px box to the right: the view went 10% to the left, still the whole yard's size.
    expect(view.x).toBeCloseTo(-10, 0)
    expect(view.w).toBeCloseTo(100, 0)
  })

  it('pinching out through the whole-yard size leaves the view where the fingers put it (no jump back to the middle)', () => {
    view = { x: -26, y: 0, w: 80, h: 80 }
    render(<Harness fit={MAP} />)
    const ground = screen.getByText('ground')
    fireEvent.pointerDown(ground, touch(1, 40))
    fireEvent.pointerDown(ground, touch(2, 60))
    fireEvent.pointerMove(ground, touch(2, 50))
    fireEvent.pointerUp(ground, touch(2, 50))
    fireEvent.pointerUp(ground, touch(1, 40))
    expect(view.w).toBe(100)
    // Halfway out about the middle (to -33, the edge of the slack), then the fingers' middle moved 5px left: the view 5 right.
    expect(view.x).toBeCloseTo(-28.3, 0)
  })

  it('a mouse drag moves the map', () => {
    view = MAP
    render(<Harness fit={MAP} />)
    const ground = screen.getByText('ground')
    const mouse = (x: number) => ({ pointerId: 1, pointerType: 'mouse', clientX: x, clientY: 50 })
    fireEvent.pointerDown(ground, mouse(50))
    for (const x of [60, 70]) fireEvent.pointerMove(ground, mouse(x))
    fireEvent.pointerUp(ground, mouse(70))
    expect(view).toEqual({ x: -20, y: 0, w: 100, h: 100 })
  })
})
