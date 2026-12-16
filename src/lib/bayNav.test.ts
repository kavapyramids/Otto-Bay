import { describe, expect, it } from 'vitest'
import type { Slot } from '../domain/types.ts'
import { nextBayIndex, SNAP_REACH, snapBay } from './bayNav.ts'

const bay = (code: string, x: number, y: number, vertical = false, sectionId: string | null = 'main'): Slot => ({ yardId: 'y', code, x, y, vertical, sectionId })

/** Two rows of three bays (44 wide, 26 tall), 50 apart across and 30 apart down. Indexes: 0 1 2 / 3 4 5. */
const grid = [bay('M1-1', 0, 0), bay('M1-2', 50, 0), bay('M1-3', 100, 0), bay('M2-1', 0, 30), bay('M2-2', 50, 30), bay('M2-3', 100, 30)]

describe('snapBay (Phase 37)', () => {
  const [a, b] = [{ x: 0, y: 0, w: 26, h: 44 }, { x: 28, y: 0, w: 26, h: 44 }]
  it('takes the bay the point is in, whatever is in it', () => {
    expect(snapBay([a, b], { x: 13, y: 40 })).toBe(a)
    expect(snapBay([a, b], { x: 53, y: 1 })).toBe(b)
  })
  it('takes the nearest bay when the point is just off it, and none further away', () => {
    expect(snapBay([a, b], { x: 26.5, y: 10 })).toBe(a)
    expect(snapBay([a, b], { x: 27.5, y: 10 })).toBe(b)
    expect(snapBay([a, b], { x: 40, y: 44 + SNAP_REACH })).toBe(b)
    expect(snapBay([a, b], { x: 40, y: 45 + SNAP_REACH })).toBeNull()
    expect(snapBay([], { x: 0, y: 0 })).toBeNull()
  })
})

describe('nextBayIndex', () => {
  it('moves to the nearest bay in the direction of the arrow', () => {
    expect(nextBayIndex(grid, 0, 'ArrowRight')).toBe(1)
    expect(nextBayIndex(grid, 1, 'ArrowRight')).toBe(2)
    expect(nextBayIndex(grid, 2, 'ArrowLeft')).toBe(1)
    expect(nextBayIndex(grid, 1, 'ArrowDown')).toBe(4)
    expect(nextBayIndex(grid, 5, 'ArrowUp')).toBe(2)
  })

  it('stays put at an edge', () => {
    expect(nextBayIndex(grid, 0, 'ArrowLeft')).toBe(0)
    expect(nextBayIndex(grid, 0, 'ArrowUp')).toBe(0)
    expect(nextBayIndex(grid, 5, 'ArrowRight')).toBe(5)
    expect(nextBayIndex(grid, 5, 'ArrowDown')).toBe(5)
  })

  it('prefers the bay in line over a nearer one off to the side', () => {
    // From the top-left bay, "down" is the bay underneath when one is in line, even if another is closer but off to the side.
    const lined = [bay('A', 0, 0), bay('B', 40, 20), bay('C', 0, 40)]
    expect(nextBayIndex(lined, 0, 'ArrowDown')).toBe(2)
    // With nothing underneath, the one off to the side is the answer.
    const aside = [bay('A', 0, 0), bay('B', 40, 20)]
    expect(nextBayIndex(aside, 0, 'ArrowDown')).toBe(1)
  })

  it('follows an irregular layout and uses the drawn centre of a vertical bay', () => {
    // A tall bay (26 wide, 44 tall) down the left, a row of wide bays to its right at different heights.
    const slots = [bay('L-1', 0, 0, true), bay('M1-1', 40, 0), bay('M1-2', 90, 10), bay('R2-1', 60, 70)]
    expect(nextBayIndex(slots, 0, 'ArrowRight')).toBe(1)
    expect(nextBayIndex(slots, 1, 'ArrowRight')).toBe(2)
    expect(nextBayIndex(slots, 1, 'ArrowDown')).toBe(3)
    expect(nextBayIndex(slots, 3, 'ArrowLeft')).toBe(0)
  })

  it('crosses from one section to another by position, not by section', () => {
    const slots = [bay('M1-1', 0, 0, false, 'front'), bay('M1-2', 50, 0, false, 'front'), bay('R2-1', 200, 0, false, 'back'), bay('R2-2', 250, 0, false, null)]
    expect(nextBayIndex(slots, 1, 'ArrowRight')).toBe(2)
    expect(nextBayIndex(slots, 2, 'ArrowRight')).toBe(3)
    expect(nextBayIndex(slots, 2, 'ArrowLeft')).toBe(1)
  })

  it('goes to the first and last bay with Home and End', () => {
    expect(nextBayIndex(grid, 4, 'Home')).toBe(0)
    expect(nextBayIndex(grid, 1, 'End')).toBe(5)
  })

  it('handles one bay and an empty yard without throwing', () => {
    const one = [bay('M1-1', 0, 0)]
    for (const key of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'] as const) {
      expect(nextBayIndex(one, 0, key)).toBe(0)
      expect(nextBayIndex([], 0, key)).toBe(-1)
    }
  })

  it('treats a stale start index (the layout got shorter) as the nearest end', () => {
    expect(nextBayIndex(grid, 40, 'ArrowLeft')).toBe(4)
    expect(nextBayIndex(grid, -3, 'ArrowRight')).toBe(1)
  })

  it('gives the lower index when two bays are equally near', () => {
    const slots = [bay('A', 50, 0), bay('B', 0, 60), bay('C', 100, 60)]
    expect(nextBayIndex(slots, 0, 'ArrowDown')).toBe(1)
  })
})
