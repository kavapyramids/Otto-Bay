import { describe, expect, it } from 'vitest'
import type { Section, YardBlock } from './types.ts'
import { CARS, SECTIONS, SLOTS } from '../data/seed.ts'
import { drawLayout } from '../lib/mapDraw.ts'
import { MAX_BAYS, MAX_ROWS, layoutProblem, overlappingSections, removeBay, sectionBays, setBayName, setSection, type YardLayout } from './yards.ts'
import { BLOCK_STEP, MOVE_STEP, dragEdit, moveBlock, newBlock, resizeBlock, setBlock, moveSection, newSection, nextLetter, putBackBays, removedBays, resizeField, resizeSection, sectionSummary, setFace, settle, sizeWords, snap } from './yardEdit.ts'

const fence: Section = { id: 's-l', yardId: 'm', name: 'Left fence', prefix: 'L', rows: 1, bays: 4, facing: 'left', x: 14, y: 30 }
const middle: Section = { id: 's-m', yardId: 'm', name: 'Middle rows', prefix: 'M', rows: 2, bays: 5, facing: 'gate', x: 110, y: 60 }
const layout = (): YardLayout => ({ yardId: 'm', name: 'Moorhouse', sections: [fence, middle], slots: [...sectionBays(fence), ...sectionBays(middle)], blocks: [] })
const xy = (l: YardLayout, id: string) => l.sections.find((s) => s.id === id)!

describe('settling a layout to where the map draws it (Phase 28)', () => {
  const look = (l: YardLayout, squeeze = true) =>
    drawLayout(l.slots, l.sections, squeeze).bays.map((b) => `${b.slot.code}:${b.x},${b.y}`).join(' ')
  const seeded = (yardId: string): YardLayout => ({ yardId, name: yardId, sections: SECTIONS.filter((s) => s.yardId === yardId), slots: SLOTS.filter((s) => s.yardId === yardId), blocks: [] })
  const YARDS = ['moorhouse', 'st-david'].map(seeded)

  it('the map draws a layout and its settled form the same, and the settled form needs no squeezing', () => {
    for (const y of [...YARDS, layout()]) {
      const settled = settle(y)
      expect(look(settled)).toBe(look(y))
      expect(look(settled, false)).toBe(look(y))
    }
  })

  it('is idempotent, and gives back the very same layout when there is nothing to close up', () => {
    for (const y of [...YARDS, layout()]) {
      const once = settle(y)
      expect(settle(once)).toBe(once)
    }
  })

  it('moves a section and its bays together by whole units, keeping codes, names, removed bays and order', () => {
    const named = setBayName(removeBay(layout(), 'M1-2'), 'M2-1', 'Wash')
    const settled = settle(named)
    expect(xy(settled, 's-m')).toMatchObject({ x: 90, y: 60 })
    expect(settled.slots.map((b) => b.code)).toEqual(named.slots.map((b) => b.code))
    expect(settled.slots.find((b) => b.code === 'M2-1')?.name).toBe('Wash')
    expect(removedBays(settled, 's-m')).toBe(1)
    expect(settled.slots.find((b) => b.code === 'M1-1')!.x).toBe(named.slots.find((b) => b.code === 'M1-1')!.x - 20)
    for (const s of settled.sections) {
      expect(Number.isInteger(s.x) && Number.isInteger(s.y)).toBe(true)
      expect(Math.abs(s.x) <= 10000 && Math.abs(s.y) <= 10000).toBe(true)
    }
  })

  it('cars keep their bays (no bay code changes), and every sample yard still saves', () => {
    for (const y of YARDS) {
      const settled = settle(y)
      expect(new Set(settled.slots.map((b) => b.code))).toEqual(new Set(y.slots.map((b) => b.code)))
      expect(layoutProblem(settled, CARS)).toBeNull()
    }
  })

  it('keeps the layout as it is when closing the gaps would make labels cross (a yard never opens with an overlap)', () => {
    // A long full name over a narrow block reaches 28 units past it; pulled to a 32 gap, it would sit on the next block's row tags.
    const a: Section = { id: 'a', yardId: 'm', name: 'Eight ch', prefix: 'A', rows: 1, bays: 1, facing: 'gate', x: 0, y: 100 }
    const b: Section = { id: 'b', yardId: 'm', name: 'B', prefix: 'B', rows: 1, bays: 1, facing: 'gate', x: 200, y: 50 }
    const far: YardLayout = { yardId: 'm', name: 'M', sections: [a, b], slots: [...sectionBays(a), ...sectionBays(b)], blocks: [] }
    expect(overlappingSections(far)).toBeNull()
    expect(settle(far)).toBe(far)
  })
})

describe('dragging a section (Phase 28)', () => {
  it('snaps a drag to whole bays (28 units) either way', () => {
    expect(MOVE_STEP).toBe(28)
    expect(snap(13)).toBe(0)
    expect(snap(15)).toBe(28)
    expect(snap(-15)).toBe(-28)
    expect(Object.is(snap(-3), 0)).toBe(true)
  })

  it('moves a section and its bays by the drop, in whole numbers', () => {
    const edit = moveSection(layout(), 's-m', 56, 28)!
    expect(edit.problem).toBeNull()
    expect(xy(edit.layout, 's-m')).toMatchObject({ x: 166, y: 88 })
    expect(edit.layout.slots.find((b) => b.code === 'M1-1')).toMatchObject({ x: 166, y: 88 })
  })

  it('a drop where it started is no change (null), so nothing is recorded', () => {
    expect(moveSection(layout(), 's-m', 0, 0)).toBeNull()
    expect(moveSection(layout(), 'nope', 28, 0)).toBeNull()
  })

  it('a drop on another section is refused, naming the section in the way', () => {
    // The fence ends at x 58; the middle block (x 110) may come to x 82 but not 54.
    expect(moveSection(layout(), 's-m', -28, 0)!.problem).toBeNull()
    expect(moveSection(layout(), 's-m', -56, 0)!.problem).toBe('Left fence is in the way.')
  })

  it('a drop past the database limits (10,000 either way) is refused', () => {
    expect(moveSection(layout(), 's-m', 10000, 0)!.problem).toBe('That is too far from the rest of the yard.')
    expect(moveSection(layout(), 's-l', 0, -10031)!.problem).toBe('That is too far from the rest of the yard.')
  })

  it('never changes the layout it was given', () => {
    const before = layout()
    const copy = structuredClone(before)
    moveSection(before, 's-m', 28, 28)
    expect(before).toEqual(copy)
  })
})

describe('resizing a section with its handles (Phase 28)', () => {
  it('the right handle changes bays in a row for a nose-in section and rows for a side-on one; the bottom handle the other', () => {
    expect(resizeField(middle, 'x')).toBe('bays')
    expect(resizeField(middle, 'y')).toBe('rows')
    expect(resizeField(fence, 'x')).toBe('rows')
    expect(resizeField(fence, 'y')).toBe('bays')
  })

  it('a handle drag is whole bays (28 units) or whole rows (70 units)', () => {
    expect(dragEdit(layout(), [], { kind: 'resize', id: 's-m', axis: 'x' }, 30, 0)!.layout.sections[1].bays).toBe(6)
    expect(dragEdit(layout(), [], { kind: 'resize', id: 's-m', axis: 'y' }, 0, 34)).toBeNull()
    expect(dragEdit(layout(), [], { kind: 'resize', id: 's-m', axis: 'y' }, 0, 36)!.layout.sections[1].rows).toBe(3)
    expect(dragEdit(layout(), [], { kind: 'move', id: 's-m' }, 20, -50)!.layout.sections[1]).toMatchObject({ x: 138, y: 4 })
  })

  it('stops at the limits: at least 1, the fence is one row, 20 rows and 40 bays at most', () => {
    expect(xy(resizeSection(layout(), 's-m', 'y', 99, [])!.layout, 's-m').rows).toBe(MAX_ROWS)
    expect(xy(resizeSection(layout(), 's-m', 'x', 99, [])!.layout, 's-m').bays).toBe(MAX_BAYS)
    expect(xy(resizeSection(layout(), 's-m', 'x', -5, [])!.layout, 's-m').bays).toBe(1)
    expect(resizeSection(layout(), 's-l', 'x', 3, [])).toBeNull()
    expect(resizeSection(layout(), 's-m', 'y', 2, [])).toBeNull()
  })

  it('shrinking over a car is refused with the car, so the words can link to it', () => {
    const car = { rego: 'ABC123', make: 'x', colour: 'x', yardId: 'm', slot: 'M2-5', status: 'ready' as const }
    const edit = resizeSection(layout(), 's-m', 'y', 1, [car])!
    expect(edit.problem).toBe('Move ABC123 out of bay M2-5 first.')
    expect(edit.rego).toBe('ABC123')
  })

  it('growing into another section is refused', () => {
    const near = setSection(layout(), { ...middle, x: 60, y: 200 })
    expect(resizeSection(near, 's-l', 'y', 8, [])!.problem).toBe('Middle rows is in the way.')
  })

  it('keeps single removed bays removed', () => {
    const gap = removeBay(layout(), 'M1-2')
    expect(moveSection(gap, 's-m', 0, 28)!.layout.slots.some((b) => b.code === 'M1-2')).toBe(false)
    expect(removedBays(resizeSection(gap, 's-m', 'y', 3, [])!.layout, 's-m')).toBe(1)
  })

  it('says the size in plain words', () => {
    expect(sizeWords(middle)).toBe('2 rows of 5 bays')
    expect(sizeWords({ ...middle, rows: 1, bays: 1 })).toBe('1 row of 1 bay')
  })
})

describe('putting back removed bays', () => {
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
    // One section gap (32) below the lowest block, so Save never closes it up.
    expect(s.y).toBe(60 + 70 + 44 + 32)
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

describe('blocks in the editor (Phase 37)', () => {
  const road: YardBlock = { id: 'b-r', yardId: 'm', kind: 'road', x: 20, y: 40, w: 160, h: 32 }
  const withRoad = (over: Partial<YardBlock> = {}): YardLayout => ({ ...layout(), blocks: [{ ...road, ...over }] })

  it('moves freely over sections, in whole steps, and leaves the rest alone', () => {
    const before = withRoad()
    const edit = dragEdit(before, [], { kind: 'move', id: 'b-r' }, 89.4, -10.7)!
    expect(edit.problem).toBeNull()
    expect(edit.layout.blocks).toEqual([{ ...road, x: 20 + 88, y: 40 - 12 }])
    expect(edit.layout.sections).toBe(before.sections)
    expect(dragEdit(before, [], { kind: 'move', id: 'b-r' }, 1, 1)).toBeNull()
    expect(moveBlock(before, 'b-r', BLOCK_STEP, 0)!.layout.blocks[0].x).toBe(24)
  })

  it('stretches from the right and bottom edges, never thinner than the database allows', () => {
    expect(dragEdit(withRoad(), [], { kind: 'resize', id: 'b-r', axis: 'x' }, 41, 99)!.layout.blocks[0]).toMatchObject({ w: 200, h: 32, x: 20, y: 40 })
    expect(resizeBlock(withRoad(), 'b-r', 'y', -50)!.layout.blocks[0]).toMatchObject({ w: 160, h: 4 })
    expect(resizeBlock(withRoad({ h: 4 }), 'b-r', 'y', 0)).toBeNull()
  })

  it('refuses a place or a size past the limits', () => {
    expect(moveBlock(withRoad({ x: 9840 }), 'b-r', 4, 0)!.problem).toBe('A block is too far out.')
    expect(resizeBlock(withRoad(), 'b-r', 'x', 9981)!.problem).toBe('A block is too far out.')
  })

  it('a new block goes under everything, close enough that Save never moves it, and saves as it is', () => {
    let l = layout()
    for (const kind of ['road', 'footpath', 'building', 'fence'] as const) {
      const b = newBlock(l, kind, `b-${kind}`)
      expect(b).toMatchObject({ kind, yardId: 'm' })
      for (const o of l.blocks) expect(b.y).toBeGreaterThanOrEqual(o.y + o.h)
      l = setBlock(l, b)
    }
    expect(l.blocks).toHaveLength(4)
    expect(layoutProblem(l, [])).toBeNull()
    expect(settle(l).blocks.map((b) => b.y - l.blocks[0].y)).toEqual(l.blocks.map((b) => b.y - l.blocks[0].y))
    // A new section goes under the blocks too.
    expect(newSection(l, 'n').y).toBe(l.blocks[3].y + l.blocks[3].h + 32)
    expect(newBlock({ ...layout(), sections: [], slots: [] }, 'road', 'x')).toMatchObject({ x: 14, y: 30 })
  })

  it('settling keeps sections and blocks in step: a road filling a gap keeps it open, and a gap beside a block closes for both', () => {
    const below: Section = { ...middle, id: 's-n', name: 'Back row', prefix: 'B', rows: 1, y: 400 }
    const gap: YardLayout = { yardId: 'm', name: 'M', sections: [{ ...middle, x: 14, y: 60 }, { ...below, x: 14 }], slots: [...sectionBays({ ...middle, x: 14, y: 60 }), ...sectionBays({ ...below, x: 14 })], blocks: [] }
    expect(settle(gap).sections[1].y).toBe(60 + 114 + 32)
    const filled: YardLayout = { ...gap, blocks: [{ ...road, x: 14, y: 200, h: 180 }] }
    expect(settle(filled)).toBe(filled)
    const far: YardLayout = { ...gap, blocks: [{ ...road, x: 14, y: 380, h: 12 }] }
    // The road and the section under it close up together: 206 to 218, then 8 units on.
    expect(settle(far).blocks[0].y).toBe(206)
    expect(settle(far).sections[1].y).toBe(226)
    expect(settle({ ...gap, sections: [gap.sections[0]], slots: sectionBays(gap.sections[0]), blocks: [{ ...road, x: 14, y: 900 }] }).blocks[0].y).toBe(206)
  })
})
