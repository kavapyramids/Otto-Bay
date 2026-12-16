// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useRef } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SECTIONS, SLOTS } from '../data/seed.ts'
import { layoutOf } from '../domain/yards.ts'
import type { View } from '../lib/mapZoom.ts'
import { useMapGestures } from './useMapGestures.ts'
import { HOLD_MS } from './useHoldDrag.ts'
import { useSectionDrag } from './useSectionDrag.ts'

afterEach(cleanup)

const draft = layoutOf({ yards: [], sections: SECTIONS, slots: SLOTS, blocks: [] }, 'moorhouse')
const section = draft.sections[0].id

function Harness({ onDrop }: { onDrop: () => void }) {
  const { drag, wrap, handlers } = useSectionDrag(draft, [], onDrop)
  return (
    <div ref={wrap} {...handlers}>
      <span data-section={section}>grab</span>
      <output>{drag ? 'dragging' : 'idle'}</output>
    </div>
  )
}

describe('a mouse press that never heard its pointerup (Phase 28)', () => {
  it('does not swallow the next press: the next pointerdown starts a drag as normal', () => {
    render(<Harness onDrop={vi.fn()} />)
    const grab = screen.getByText('grab')
    const at = { pointerId: 1, pointerType: 'mouse', button: 0 }
    // The first press never ends (its pointerup went to another window), then the next press is made and dragged.
    fireEvent.pointerDown(grab, { ...at, clientX: 10, clientY: 10 })
    fireEvent.pointerDown(grab, { ...at, clientX: 10, clientY: 10 })
    fireEvent.pointerMove(grab, { ...at, clientX: 60, clientY: 10 })
    expect(screen.getByRole('status').textContent).toBe('dragging')
  })

  it('let go off the map before the hold is over: nothing lifts (Phase 37)', () => {
    vi.useFakeTimers()
    try {
      render(<Harness onDrop={vi.fn()} />)
      fireEvent.pointerDown(screen.getByText('grab'), { pointerId: 1, pointerType: 'touch', clientX: 10, clientY: 10 })
      fireEvent.pointerUp(document.body, { pointerId: 1, pointerType: 'touch' })
      act(() => void vi.advanceTimersByTime(1000))
      expect(screen.getByRole('status').textContent).toBe('idle')
    } finally {
      vi.useRealTimers()
    }
  })

  it('marks the wrapper with data-held from the lift to the drop (the end-to-end drags wait on it)', () => {
    const { container } = render(<Harness onDrop={vi.fn()} />)
    const grab = screen.getByText('grab')
    const at = { pointerId: 1, pointerType: 'mouse', button: 0, clientY: 10 }
    const held = () => container.querySelector('[data-held]')
    fireEvent.pointerDown(grab, { ...at, clientX: 10 })
    expect(held()).toBeNull()
    fireEvent.pointerMove(grab, { ...at, clientX: 60 })
    expect(held()).not.toBeNull()
    fireEvent.pointerUp(grab, { ...at, clientX: 60 })
    expect(held()).toBeNull()
  })
})

describe('a second finger and the map underneath (Phase 28)', () => {
  const FIT = { x: 0, y: 0, w: 100, h: 100, room: 1 }
  let view: View = FIT
  const update = (next: (v: View) => View | null) => (view = next(view) ?? FIT)

  beforeEach(() => {
    view = FIT
    vi.useFakeTimers()
    // happy-dom lays nothing out and has no pointer capture: a 100px box, and capture that does nothing.
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 100, height: 100 } as DOMRect)
    HTMLElement.prototype.setPointerCapture = vi.fn()
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  /** The editor's shape: the drag's handlers on a wrapper, the map's gestures (roaming, so one finger pans) on the box inside it. */
  function Editor({ onDrop }: { onDrop: () => void }) {
    const { drag, wrap, handlers } = useSectionDrag(draft, [], onDrop)
    const box = useRef<HTMLDivElement>(null)
    const gestures = useMapGestures(box, FIT, update)
    return (
      <div ref={wrap} {...handlers}>
        <div ref={box} data-map {...gestures}>
          <span data-section={section}>grab</span>
          <span>ground</span>
        </div>
        <output>{drag ? 'dragging' : 'idle'}</output>
      </div>
    )
  }
  const finger = (pointerId: number) => ({ pointerId, pointerType: 'touch' })
  const at = (pointerId: number, clientX: number) => ({ ...finger(pointerId), clientX, clientY: 50 })

  it('puts a lifted section back, and the first finger then neither drags it nor jumps the view, until it lifts', () => {
    const onDrop = vi.fn()
    render(<Editor onDrop={onDrop} />)
    const grab = screen.getByText('grab')
    const ground = screen.getByText('ground')
    fireEvent.pointerDown(grab, at(1, 50))
    act(() => vi.advanceTimersByTime(HOLD_MS))
    fireEvent.pointerMove(grab, at(1, 70))
    expect(screen.getByRole('status').textContent).toBe('dragging')
    fireEvent.pointerDown(ground, at(2, 20))
    expect(screen.getByRole('status').textContent).toBe('idle')
    for (const x of [80, 90, 95]) fireEvent.pointerMove(grab, at(1, x))
    fireEvent.pointerMove(ground, at(2, 10))
    fireEvent.pointerUp(grab, at(1, 95))
    fireEvent.pointerUp(ground, at(2, 10))
    expect(view).toEqual(FIT)
    expect(onDrop).not.toHaveBeenCalled()
    expect(screen.getByRole('status').textContent).toBe('idle')
    // And the finger is not dead for good: the next touch pans as normal.
    fireEvent.pointerDown(ground, at(1, 50))
    fireEvent.pointerMove(ground, at(1, 60))
    fireEvent.pointerUp(ground, at(1, 60))
    expect(view.x).toBeCloseTo(-10)
  })

  it('pinches when both fingers land on empty map', () => {
    render(<Editor onDrop={vi.fn()} />)
    const ground = screen.getByText('ground')
    fireEvent.pointerDown(ground, at(1, 30))
    fireEvent.pointerDown(ground, at(2, 70))
    fireEvent.pointerMove(ground, at(2, 90))
    fireEvent.pointerUp(ground, at(2, 90))
    expect(view.w).toBeLessThan(FIT.w)
  })

  it('pinches when one finger is on a section and the second comes before the hold time, and the section never lifts', () => {
    const onDrop = vi.fn()
    render(<Editor onDrop={onDrop} />)
    fireEvent.pointerDown(screen.getByText('grab'), at(1, 30))
    const ground = screen.getByText('ground')
    fireEvent.pointerDown(ground, at(2, 70))
    fireEvent.pointerMove(ground, at(2, 90))
    act(() => vi.advanceTimersByTime(HOLD_MS))
    expect(screen.getByRole('status').textContent).toBe('idle')
    fireEvent.pointerUp(ground, at(2, 90))
    expect(view.w).toBeLessThan(FIT.w)
    expect(onDrop).not.toHaveBeenCalled()
  })
})
