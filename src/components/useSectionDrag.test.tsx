// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SECTIONS, SLOTS } from '../data/seed.ts'
import { layoutOf } from '../domain/yards.ts'
import { useSectionDrag } from './useSectionDrag.ts'

afterEach(cleanup)

const draft = layoutOf({ yards: [], sections: SECTIONS, slots: SLOTS }, 'moorhouse')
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
})
