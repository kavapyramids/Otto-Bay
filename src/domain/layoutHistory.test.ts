import { describe, expect, it } from 'vitest'
import { layoutChangeLines, layoutSnapshot, sameSnapshot, type LayoutSnapshot, type SectionSnapshot } from './layoutHistory.ts'
import { addBay, sectionBays, setBayName, setSection, removeBay, type YardLayout } from './yards.ts'
import type { Section } from './types.ts'

const middle: Section = { id: 's1', yardId: 'y', name: 'Middle rows', prefix: 'M', rows: 2, bays: 3, facing: 'gate', x: 0, y: 0 }
const fence: Section = { id: 's2', yardId: 'y', name: 'Left fence', prefix: 'L', rows: 1, bays: 4, facing: 'left', x: 500, y: 0 }
const layout = (): YardLayout => ({ yardId: 'y', name: 'Moorhouse', sections: [fence, middle], slots: [...sectionBays(middle), ...sectionBays(fence)] })
const snap = (l: YardLayout): LayoutSnapshot => layoutSnapshot(l)
const lines = (before: YardLayout, after: YardLayout) => layoutChangeLines(snap(before), snap(after))
const sectionOf = (s: LayoutSnapshot, letter: string) => s.sections.find((x) => x.letter === letter) as SectionSnapshot

describe('layoutSnapshot: a yard as the layout history keeps it (the shape private.yard_snapshot makes)', () => {
  it('keeps the yard name, each section and every bay with its name (or null), sections by id and bays by code', () => {
    const s = snap(setBayName(layout(), 'M1-2', ' Wash '))
    expect(s.yard).toBe('Moorhouse')
    expect(s.sections.map((x) => x.id)).toEqual(['s1', 's2'])
    expect(sectionOf(s, 'M')).toEqual({ id: 's1', name: 'Middle rows', letter: 'M', rows: 2, perRow: 3, facing: 'gate', x: 0, y: 0 })
    expect(Object.keys(s.bays)).toEqual(['L-1', 'L-2', 'L-3', 'L-4', 'M1-1', 'M1-2', 'M1-3', 'M2-1', 'M2-2', 'M2-3'])
    // Names as saved (cleanBayName): trimmed, and no name is null.
    expect(s.bays['M1-2']).toBe('Wash')
    expect(s.bays['M1-1']).toBeNull()
  })

  it('sameSnapshot ignores the order sections and bays came in', () => {
    const l = layout()
    expect(sameSnapshot(snap(l), snap({ ...l, sections: [...l.sections].reverse(), slots: [...l.slots].reverse() }))).toBe(true)
    expect(sameSnapshot(snap(l), snap(setBayName(l, 'M1-1', 'Wash')))).toBe(false)
  })
})

describe('layoutChangeLines: what a layout save changed, in plain words', () => {
  it('a move, a resize and a turn of a section', () => {
    expect(lines(layout(), setSection(layout(), { ...middle, x: 120 }))).toEqual(['Moved Middle rows.'])
    expect(lines(layout(), setSection(layout(), { ...middle, rows: 3, bays: 8 }))).toEqual(['Middle rows is now 3 rows of 8 bays.'])
    expect(lines(layout(), setSection(layout(), { ...fence, bays: 1 }))).toEqual(['Left fence is now 1 row of 1 bay.'])
    expect(lines(layout(), setSection(layout(), { ...middle, facing: 'right' }))).toEqual(['Turned Middle rows to face right.'])
    expect(lines(layout(), setSection(layout(), { ...fence, facing: 'gate' }))).toEqual(['Turned Left fence to face the gate.'])
  })

  it('a section added, removed, renamed or given another letter', () => {
    const back: Section = { id: 's3', yardId: 'y', name: 'Back rows', prefix: 'B', rows: 2, bays: 8, facing: 'gate', x: 0, y: 900 }
    expect(lines(layout(), setSection(layout(), back))).toEqual(['Added Back rows, 2 rows of 8 bays.'])
    expect(lines(setSection(layout(), back), layout())).toEqual(['Removed Back rows.'])
    expect(lines(layout(), setSection(layout(), { ...middle, name: 'Centre rows' }))).toEqual(['Renamed Middle rows to Centre rows.'])
    expect(lines(layout(), setSection(layout(), { ...middle, prefix: 'C' }))).toEqual(['Middle rows now uses the letter C.'])
  })

  it('the yard renamed', () => {
    expect(lines(layout(), { ...layout(), name: 'Moorhouse display' })).toEqual(['Renamed the yard to Moorhouse display.'])
  })

  it('bays removed on their own, or put back', () => {
    const gone = removeBay(removeBay(layout(), 'M1-2'), 'M2-3')
    expect(lines(layout(), removeBay(layout(), 'L-2'))).toEqual(['Removed 1 bay from Left fence.'])
    expect(lines(layout(), gone)).toEqual(['Removed 2 bays from Middle rows.'])
    expect(lines(gone, layout())).toEqual(['Put back 2 bays in Middle rows.'])
  })

  it("a bay added on the end of a row, past the section's rows and bays, and taken off again", () => {
    const longer = addBay(layout(), 's2')
    expect(lines(layout(), longer)).toEqual(['Added 1 bay to Left fence.'])
    expect(lines(longer, layout())).toEqual(['Removed 1 bay from Left fence.'])
  })

  it('a resize alone is not read as bays removed or put back, and a gap kept through a resize is no change', () => {
    const gap = removeBay(layout(), 'M1-2')
    expect(lines(gap, setSection(gap, { ...middle, bays: 5 }))).toEqual(['Middle rows is now 2 rows of 5 bays.'])
    expect(lines(layout(), setSection(layout(), { ...middle, bays: 2 }))).toEqual(['Middle rows is now 2 rows of 2 bays.'])
  })

  it('bays named, renamed or unnamed, found by their place even when the letter changes', () => {
    const wash = setBayName(layout(), 'M2-1', 'Wash')
    expect(lines(layout(), wash)).toEqual(['Named bay M2-1 Wash.'])
    expect(lines(wash, setBayName(wash, 'M2-1', 'Dry'))).toEqual(['Renamed bay M2-1 from Wash to Dry.'])
    expect(lines(wash, setBayName(wash, 'M2-1', ''))).toEqual(['Took the name Wash off bay M2-1.'])
    // A new letter keeps the names (setSection), so only the letter is news.
    expect(lines(wash, setSection(wash, { ...middle, prefix: 'C' }))).toEqual(['Middle rows now uses the letter C.'])
  })

  it('several changes, in order: the yard, each section, removed sections, then bay names', () => {
    const after = setBayName(setSection({ ...layout(), name: 'Yard B' }, { ...fence, x: 520, name: 'Fence' }), 'M1-1', 'Wash')
    expect(lines(layout(), after)).toEqual(['Renamed the yard to Yard B.', 'Renamed Left fence to Fence.', 'Moved Fence.', 'Named bay M1-1 Wash.'])
  })

  it('caps the list, ending with how many more', () => {
    const codes = ['M1-1', 'M1-2', 'M1-3', 'M2-1', 'M2-2', 'M2-3', 'L-1']
    const after = codes.reduce((l, code, i) => setBayName(l, code, `Bay ${i + 1}`), layout())
    const out = lines(layout(), after)
    expect(out).toHaveLength(6)
    expect(out.at(-1)).toBe('and 2 more changes.')
    expect(layoutChangeLines(snap(layout()), snap(after), 3)).toEqual(['Named bay M1-1 Bay 1.', 'Named bay M1-2 Bay 2.', 'and 5 more changes.'])
    expect(layoutChangeLines(snap(layout()), snap(after), 7)).toHaveLength(7)
  })

  it('a difference it has no words for still says something', () => {
    const before = snap(layout())
    expect(layoutChangeLines(before, { ...before, bays: { ...before.bays, 'Z-1': null } })).toEqual(['Changed the layout.'])
  })
})

describe('layoutChangeLines with two sections of the same name', () => {
  it('can say the same line twice (only letters are unique), so a list of them must not be keyed by the line alone', () => {
    const twin = { ...fence, id: 's3', name: 'Middle rows', prefix: 'B', x: 0, y: 300 }
    const before = { ...layout(), sections: [fence, middle, twin], slots: [...sectionBays(middle), ...sectionBays(fence), ...sectionBays(twin)] }
    const after = { ...before, sections: [fence, { ...middle, x: 100 }, { ...twin, x: 100 }] }
    expect(lines(before, after)).toEqual(['Moved Middle rows.', 'Moved Middle rows.'])
  })
})
