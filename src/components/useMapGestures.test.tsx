// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useRef } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { View } from '../lib/mapZoom.ts'
import { useMapGestures } from './useMapGestures.ts'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const FIT = { x: 0, y: 0, w: 100, h: 100, room: 1 }
let view: View = FIT
const update = (next: (v: View) => View) => (view = next(view))

beforeEach(() => {
  view = FIT
  // happy-dom lays nothing out and has no pointer capture: a 100px box, and capture that does nothing.
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 100, height: 100 } as DOMRect)
  HTMLElement.prototype.setPointerCapture = vi.fn()
})

function Harness() {
  const box = useRef<HTMLDivElement>(null)
  const gestures = useMapGestures(box, FIT, true, update)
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
