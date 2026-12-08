import { describe, expect, it } from 'vitest'
import type { Section } from './types.ts'
import { MAX_BAYS, MAX_ROWS, overlappingSections, removeBay, sectionBays, setSection, type YardLayout } from './yards.ts'
import { MOVE_STEP, moveSection, newSection, nextLetter, putBackBays, removedBays, sectionSummary, setFace, stepSection } from './yardEdit.ts'

const fence: Section = { id: 's-l', yardId: 'm', name: 'Left fence', prefix: 'L', rows: 1, bays: 4, facing: 'left', x: 14, y: 30 }
const middle: Section = { id: 's-m', yardId: 'm', name: 'Middle rows', prefix: 'M', rows: 2, bays: 5, facing: 'gate', x: 110, y: 60 }
const layout = (): YardLayout => ({ yardId: 'm', name: 'Moorhouse', sections: [fence, middle], slots: [...sectionBays(fence), ...sectionBays(middle)] })
const xy = (l: YardLayout, id: string) => l.sections.find((s) => s.id === id)!

describe('moving a section one bay at a time', () => {
  it('moves by one bay (28 units) and redraws its bays', () => {
    expect(MOVE_STEP).toBe(28)
    const next = moveSection(layout(), 's-m', 'down')!
    expect(xy(next, 's-m')).toMatchObject({ x: 110, y: 88 })
    expect(next.slots.find((b) => b.code === 'M1-1')?.y).toBe(88)
    expect(xy(moveSection(layout(), 's-m', 'up')!, 's-m').y).toBe(32)
  })

  it('is refused (null) when it would overlap another section', () => {
    // The fence ends at x 58, so the middle block (x 110) can go left to x 82, but 54 would cross it.
    const once = moveSection(layout(), 's-m', 'left')!
    expect(xy(once, 's-m').x).toBe(82)
    expect(moveSection(once, 's-m', 'left')).toBeNull()
  })

  it('is refused when moving would not change the drawing (a section the map already pulls in)', () => {
    // Moving the far-right section away to the right is pulled back to a 32 gap, so the drawing is the same.
    const l = setSection(layout(), { ...middle, x: 110 + 28 * 20 })
    expect(moveSection(l, 's-m', 'right')).toBeNull()
  })

  it('never changes the layout it was given', () => {
    const before = layout()
    const copy = structuredClone(before)
    moveSection(before, 's-m', 'down')
    expect(before).toEqual(copy)
  })
})

describe('stepping rows and bays', () => {
  it('adds and takes away one at a time, keeping the stored bays in step', () => {
    expect(xy(stepSection(layout(), 's-m', 'rows', 1)!, 's-m').rows).toBe(3)
    expect(stepSection(layout(), 's-m', 'bays', -1)!.slots.filter((b) => b.sectionId === 's-m')).toHaveLength(8)
  })

  it('stops at the limits: 1 row minimum, the fence is one row, 20 rows and 40 bays at most', () => {
    expect(stepSection(setSection(layout(), { ...middle, rows: 1 }), 's-m', 'rows', -1)).toBeNull()
    expect(stepSection(layout(), 's-l', 'rows', 1)).toBeNull()
    expect(stepSection(setSection(layout(), { ...middle, rows: MAX_ROWS }), 's-m', 'rows', 1)).toBeNull()
    expect(stepSection(setSection(layout(), { ...middle, bays: MAX_BAYS }), 's-m', 'bays', 1)).toBeNull()
    expect(stepSection(setSection(layout(), { ...middle, bays: 1 }), 's-m', 'bays', -1)).toBeNull()
  })
})

describe('editing a section keeps single removed bays removed', () => {
  it('a move and a step leave the gap, and putting back still restores it', () => {
    const gap = removeBay(layout(), 'M1-2')
    expect(moveSection(gap, 's-m', 'down')!.slots.some((b) => b.code === 'M1-2')).toBe(false)
    expect(stepSection(gap, 's-m', 'rows', 1)!.slots.some((b) => b.code === 'M1-2')).toBe(false)
    expect(removedBays(stepSection(gap, 's-m', 'rows', 1)!, 's-m')).toBe(1)
    expect(removedBays(setSection(gap, middle), 's-m')).toBe(1)
  })

  it('putBackBays restores every removed bay of that section only', () => {
    const gaps = removeBay(removeBay(layout(), 'M1-2'), 'L-1')
    const back = putBackBays(gaps, 's-m')
    expect(removedBays(back, 's-m')).toBe(0)
    expect(back.slots.some((b) => b.code === 'L-1')).toBe(false)
    expect(back.slots.find((b) => b.code === 'M1-2')).toEqual(layout().slots.find((b) => b.code === 'M1-2'))
  })
})

describe('adding a section', () => {
  it('takes the first free letter, never the fence letter, and sits below everything with room to spare', () => {
    expect(nextLetter(layout())).toBe('A')
    expect(nextLetter({ ...layout(), sections: [{ ...middle, prefix: 'A' }, { ...middle, id: 'x', prefix: 'B' }] })).toBe('C')
    const s = newSection(layout(), 'new')
    expect(s).toMatchObject({ id: 'new', yardId: 'm', name: 'New section', prefix: 'A', rows: 1, bays: 4, facing: 'gate', x: 14 })
    expect(overlappingSections(setSection(layout(), s))).toBeNull()
    expect(s.y).toBeGreaterThan(60 + 70 + 44)
  })

  it('goes to the top left of an empty lot', () => {
    expect(newSection({ ...layout(), sections: [], slots: [] }, 'n')).toMatchObject({ x: 14, y: 30 })
  })
})

describe('plain words for a section', () => {
  it('summarises rows, bays and which way the cars face', () => {
    expect(sectionSummary(middle)).toBe('2 rows, 5 bays each. Nose in.')
    expect(sectionSummary({ ...middle, rows: 1, bays: 1 })).toBe('1 row, 1 bay. Nose in.')
    expect(sectionSummary({ ...middle, rows: 1, facing: 'right' })).toBe('1 row, 5 bays. Side on.')
  })

  it('"Nose in" is gate, "Side on" is left, and a section already facing right keeps right', () => {
    expect(setFace(middle, 'side').facing).toBe('left')
    expect(setFace({ ...middle, facing: 'right' }, 'side').facing).toBe('right')
    expect(setFace({ ...middle, facing: 'right' }, 'nose').facing).toBe('gate')
  })

  it('counts bays taken out of a section one by one', () => {
    expect(removedBays(layout(), 's-m')).toBe(0)
    expect(removedBays(removeBay(layout(), 'M1-2'), 's-m')).toBe(1)
  })
})
