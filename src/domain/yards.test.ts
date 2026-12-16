import { describe, expect, it } from 'vitest'
import { CARS, SECTIONS, SLOTS, YARDS } from '../data/seed.ts'
import { canEditYards } from './permissions.ts'
import type { Car, Section, Staff, YardBlock } from './types.ts'
import { place } from './bayCode.ts'
import { addBay, cleanBayName, layoutOf, layoutProblem, overlappingSections, removeBay, removeSection, sameLayout, sectionBays, sectionAreas, sectionRect, setBayName, setSection, type YardLayout } from './yards.ts'

const fence: Section = { id: 's-l', yardId: 'moorhouse', name: 'Left fence', prefix: 'L', rows: 1, bays: 3, facing: 'left', x: 14, y: 30 }
const middle: Section = { id: 's-m', yardId: 'moorhouse', name: 'Middle rows', prefix: 'M', rows: 2, bays: 2, facing: 'gate', x: 110, y: 60 }
const road: YardBlock = { id: 'b1', yardId: 'moorhouse', kind: 'road', x: 14, y: 300, w: 160, h: 32 }
const layout = (): YardLayout => ({
  yardId: 'moorhouse',
  name: 'Moorhouse',
  sections: [fence, middle],
  slots: [...sectionBays(fence), ...sectionBays(middle)],
  blocks: [],
})
const parked = (rego: string, slot: string): Car => ({ rego, make: 'Toyota Corolla', colour: 'Red', yardId: 'moorhouse', slot, status: 'ready' })
const codes = (l: YardLayout) => l.slots.map((s) => s.code)

describe('sections make bays (Phase 6, task 1)', () => {
  it('a fence (L) is one line of side-on bays: L-1, L-2, L-3, going down', () => {
    expect(sectionBays(fence)).toEqual([
      { yardId: 'moorhouse', code: 'L-1', x: 14, y: 30, vertical: false, sectionId: 's-l' },
      { yardId: 'moorhouse', code: 'L-2', x: 14, y: 92, vertical: false, sectionId: 's-l' },
      { yardId: 'moorhouse', code: 'L-3', x: 14, y: 154, vertical: false, sectionId: 's-l' },
    ])
  })

  it('facing the gate: nose-in bays across, one row under the other (M1-1, M1-2, M2-1, M2-2)', () => {
    const bays = sectionBays(middle)
    expect(bays.map((b) => b.code)).toEqual(['M1-1', 'M1-2', 'M2-1', 'M2-2'])
    expect(bays.every((b) => b.vertical)).toBe(true)
    expect(bays.map((b) => [b.x, b.y])).toEqual([
      [110, 60],
      [150, 60],
      [110, 210],
      [150, 210],
    ])
  })

  it('facing left or right: side-on bays going down, each row a column to the right (R1-1, R1-2, R2-1)', () => {
    const right: Section = { ...middle, id: 's-r', prefix: 'R', facing: 'right', x: 310, y: 30, rows: 2, bays: 2 }
    expect(sectionBays(right).map((b) => [b.code, b.x, b.y, b.vertical])).toEqual([
      ['R1-1', 310, 30, false],
      ['R1-2', 310, 92, false],
      ['R2-1', 390, 30, false],
      ['R2-2', 390, 92, false],
    ])
  })

  it('the stand-in layouts come from sections, with the same bays the cars are parked in', () => {
    // The same bays and places as the hand-written Phase 1 layouts (and the live slots table).
    const count = (yard: string) => SLOTS.filter((s) => s.yardId === yard).length
    expect([count('main'), count('moorhouse'), count('st-david')]).toEqual([0, 4 + 8 + 10, 6 + 6])
    expect(SLOTS.find((s) => s.yardId === 'moorhouse' && s.code === 'R2-5')).toMatchObject({ x: 390, y: 278, vertical: false })
    expect(SLOTS.find((s) => s.yardId === 'moorhouse' && s.code === 'M2-4')).toMatchObject({ x: 230, y: 210, vertical: true })
    expect(SECTIONS.some((s) => s.yardId === 'st-david' && s.prefix === 'L')).toBe(false)
    for (const car of CARS.filter((c) => c.yardId)) expect(SLOTS.some((s) => s.yardId === car.yardId && s.code === car.slot)).toBe(true)
  })
})

describe('editing a layout', () => {
  it('changing a section redraws its bays and leaves the others alone', () => {
    const next = setSection(layout(), { ...middle, bays: 3, x: 120 })
    expect(codes(next)).toEqual(['L-1', 'L-2', 'L-3', 'M1-1', 'M1-2', 'M1-3', 'M2-1', 'M2-2', 'M2-3'])
    expect(next.slots.find((s) => s.code === 'M1-1')?.x).toBe(120)
    expect(next.slots.find((s) => s.code === 'L-1')).toEqual(layout().slots[0])
  })

  describe('a bay removed on its own stays removed when its section changes', () => {
    const without = () => removeBay(layout(), 'M1-2')
    const edits: [string, Partial<Section>][] = [
      ['a rename', { name: 'Middle block' }],
      ['a move', { x: 120, y: 70 }],
      ['a facing change', { facing: 'left' }],
      ['a resize that keeps the position', { rows: 3, bays: 3 }],
    ]
    it.each(edits)('after %s', (_, change) => {
      const next = setSection(without(), { ...middle, ...change })
      expect(next.slots.filter((b) => b.sectionId === 's-m').map((b) => `${place(b.code).row},${place(b.code).bay}`)).not.toContain('0,1')
    })

    it('puts new bays from a resize in as normal, and a shrink drops bays outside the new size', () => {
      expect(codes(setSection(without(), { ...middle, bays: 3 }))).toEqual(['L-1', 'L-2', 'L-3', 'M1-1', 'M1-3', 'M2-1', 'M2-2', 'M2-3'])
      expect(codes(setSection(without(), { ...middle, rows: 1, bays: 1 }))).toEqual(['L-1', 'L-2', 'L-3', 'M1-1'])
    })

    it('a new letter keeps the same gap at the same row and bay', () => {
      expect(codes(setSection(without(), { ...middle, prefix: 'N' }))).toEqual(['L-1', 'L-2', 'L-3', 'N1-1', 'N2-1', 'N2-2'])
    })

    it('setting a section exactly as it is leaves the gap', () => {
      expect(setSection(without(), middle)).toEqual(without())
    })
  })

  it('a new section is added with its bays', () => {
    const side: Section = { id: 's-r', yardId: 'moorhouse', name: 'Side rows', prefix: 'R', rows: 1, bays: 2, facing: 'right', x: 310, y: 30 }
    expect(codes(setSection(layout(), side))).toEqual(['L-1', 'L-2', 'L-3', 'M1-1', 'M1-2', 'M2-1', 'M2-2', 'R1-1', 'R1-2'])
  })

  it('removing a section removes its bays', () => {
    expect(codes(removeSection(layout(), 's-m'))).toEqual(['L-1', 'L-2', 'L-3'])
  })

  it('single bays: remove one, or add one to the end of a section’s last row', () => {
    const fewer = removeBay(layout(), 'M2-2')
    expect(codes(fewer)).not.toContain('M2-2')
    const more = addBay(layout(), 's-m')
    expect(more.slots.at(-1)).toMatchObject({ code: 'M2-3', x: 190, y: 210, vertical: true, sectionId: 's-m' })
    expect(addBay(layout(), 's-l').slots.find((s) => s.code === 'L-4')).toMatchObject({ x: 14, y: 216 })
  })

  it('never changes the layout it was given', () => {
    const before = layout()
    const copy = structuredClone(before)
    setSection(before, { ...middle, rows: 1 })
    removeBay(before, 'L-1')
    addBay(before, 's-l')
    expect(before).toEqual(copy)
  })

  it('layoutOf picks one yard out of the whole state', () => {
    const l = layoutOf({ yards: [{ id: 'moorhouse', name: 'Moorhouse' }], sections: [fence, { ...middle, yardId: 'other' }], slots: sectionBays(fence), blocks: [road, { ...road, id: 'b2', yardId: 'other' }] }, 'moorhouse')
    expect(l).toEqual({ yardId: 'moorhouse', name: 'Moorhouse', sections: [fence], slots: sectionBays(fence), blocks: [road] })
  })
})

describe('layout rules', () => {
  it('a good layout has no problem', () => {
    expect(layoutProblem(layout(), [parked('GBA202', 'M1-2')])).toBeNull()
  })

  it("you can't remove a bay that has a car in it", () => {
    const cars = [parked('GBA202', 'M1-2')]
    expect(layoutProblem(removeBay(layout(), 'M1-2'), cars)).toBe('Move GBA202 out of bay M1-2 first.')
    expect(layoutProblem(setSection(layout(), { ...middle, bays: 1 }), cars)).toBe('Move GBA202 out of bay M1-2 first.')
    // A car in another yard with the same bay code doesn't count.
    expect(layoutProblem(removeBay(layout(), 'M1-2'), [{ ...parked('GBA202', 'M1-2'), yardId: 'st-david' }])).toBeNull()
  })

  it('bay codes stay unique within a yard', () => {
    const clash = setSection(layout(), { ...fence, id: 's-l2', name: 'Back fence', x: 500 })
    expect(layoutProblem(clash, [])).toBe('Two sections use the letter L. Give each section its own letter.')
  })

  it('names, letters and sizes are checked', () => {
    expect(layoutProblem({ ...layout(), name: '  ' }, [])).toBe('Give the yard a name.')
    expect(layoutProblem(setSection(layout(), { ...middle, name: '' }), [])).toBe('Give every section a name.')
    expect(layoutProblem(setSection(layout(), { ...middle, prefix: 'm1' }), [])).toBe('A section letter is one capital letter, A to Z.')
    expect(layoutProblem(setSection(layout(), { ...middle, rows: 0 }), [])).toBe('Middle rows needs 1 to 20 rows and 1 to 40 bays a row.')
    expect(layoutProblem(setSection(layout(), { ...middle, bays: 41 }), [])).toBe('Middle rows needs 1 to 20 rows and 1 to 40 bays a row.')
    expect(layoutProblem(setSection(layout(), { ...fence, rows: 2 }), [])).toBe('The fence (L) is a single line of bays.')
  })

  it("yard and section names can't have hidden characters (controls, zero-width, direction marks), as save_yard_layout", () => {
    const words = "Names can't have hidden characters."
    for (const bad of ['Yard\u200B', 'Ya\u0007rd', 'Yard\t', 'Ya\u007Frd', 'Ya\u0085rd', 'Ya\u200Erd', '\u202EYard', 'Ya\u2066rd', '\uFEFFYard']) {
      expect(layoutProblem({ ...layout(), name: bad }, [])).toBe(words)
      expect(layoutProblem(setSection(layout(), { ...middle, name: bad }), [])).toBe(words)
    }
    expect(layoutProblem({ ...layout(), name: ' Whānau yard ' }, [])).toBeNull()
    expect(layoutProblem(setSection(layout(), { ...middle, name: '\uFF37ash rows' }), [])).toBeNull()
  })
})

describe('sections may not overlap (Phase 25)', () => {
  it('a section covers the space its bays are drawn in (bays 28 apart, rows 70 apart)', () => {
    expect(sectionRect(middle)).toEqual({ x: 110, y: 60, w: 54, h: 114 })
    expect(sectionRect(fence)).toEqual({ x: 14, y: 30, w: 44, h: 82 })
    expect(sectionRect({ ...middle, facing: 'right', rows: 2, bays: 3 })).toEqual({ x: 110, y: 60, w: 114, h: 82 })
  })

  it('the stand-in yards and the sample layout have no overlaps', () => {
    for (const y of YARDS) expect(overlappingSections({ sections: SECTIONS.filter((s) => s.yardId === y.id) })).toBeNull()
    expect(overlappingSections(layout())).toBeNull()
  })

  it('two sections that cross each other are refused with the editor words, naming neither letter', () => {
    const clash = setSection(layout(), { ...middle, x: 40 })
    expect(overlappingSections(clash)).toEqual(['s-l', 's-m'])
    expect(layoutProblem(clash, [])).toBe('Two sections overlap. Move one of them.')
  })

  it('sections that only touch, or sit side by side with room for the row tag, are fine', () => {
    // M2 is the widest row tag of the middle section: 5 units of gap plus two letters at 4.6 each.
    expect(overlappingSections(setSection(layout(), { ...middle, x: 73 }))).toBeNull()
    expect(overlappingSections(setSection(layout(), { ...middle, x: 72 }))).toEqual(['s-l', 's-m'])
  })

  it('a neighbour may not sit on a nose-in section name (21 units above its block)', () => {
    const above: Section = { id: 's-a', yardId: 'moorhouse', name: 'Above', prefix: 'A', rows: 1, bays: 2, facing: 'gate', x: 110, y: 100 - 44 - 20 }
    const below: Section = { ...middle, id: 's-b', x: 110, y: 100 }
    expect(overlappingSections({ sections: [above, below] })).toEqual(['s-a', 's-b'])
    expect(overlappingSections({ sections: [{ ...above, y: 100 - 44 - 21 }, below] })).toBeNull()
  })

  it('a neighbour may not sit on a side-on section name or its tags (29 units above its block)', () => {
    const above: Section = { id: 's-a', yardId: 'moorhouse', name: 'Above', prefix: 'A', rows: 1, bays: 1, facing: 'gate', x: 400, y: 100 - 44 - 28 }
    const side: Section = { ...fence, id: 's-s', x: 400, y: 100 }
    expect(overlappingSections({ sections: [above, side] })).toEqual(['s-a', 's-s'])
    expect(overlappingSections({ sections: [{ ...above, y: 100 - 44 - 29 }, side] })).toBeNull()
  })

  it('a long name that is drawn in full reaches past a narrow block, so the section beside it is refused', () => {
    const narrow: Section = { ...middle, id: 's-n', name: 'Eight ch', rows: 1, bays: 1, x: 300, y: 100 }
    const beside: Section = { ...middle, id: 's-c', rows: 1, bays: 1, x: 300 + 26 + 8, y: 100 - 44 - 5 }
    expect(sectionAreas(narrow)[1].w).toBeGreaterThan(26)
    expect(overlappingSections({ sections: [narrow, beside] })).toEqual(['s-n', 's-c'])
  })

  it('a layout with no sections has no overlap', () => {
    expect(overlappingSections({ sections: [] })).toBeNull()
  })
})

describe('sameLayout: an unsaved-changes check that ignores order and spaces', () => {
  const shuffled = (): YardLayout => ({ ...layout(), sections: [...layout().sections].reverse(), slots: [...layout().slots].reverse() })

  it('the same layout is the same', () => {
    expect(sameLayout(layout(), layout())).toBe(true)
  })

  it('the same layout with its sections in another order is the same', () => {
    expect(sameLayout(layout(), { ...layout(), sections: [...layout().sections].reverse() })).toBe(true)
  })

  it('the same layout with its bays in another order is the same', () => {
    expect(sameLayout(layout(), { ...layout(), slots: [...layout().slots].reverse() })).toBe(true)
    expect(sameLayout(layout(), shuffled())).toBe(true)
  })

  it('a trailing space in the name is not a change (the save trims it)', () => {
    expect(sameLayout(layout(), { ...layout(), name: 'Moorhouse  ' })).toBe(true)
  })

  it('a changed name, section or bay is a change', () => {
    expect(sameLayout(layout(), { ...layout(), name: 'Moorhouse 2' })).toBe(false)
    expect(sameLayout(layout(), setSection(layout(), { ...middle, x: 120 }))).toBe(false)
    expect(sameLayout(layout(), removeBay(layout(), 'M1-1'))).toBe(false)
    expect(sameLayout(layout(), removeSection(layout(), 's-m'))).toBe(false)
  })
})

describe('who edits yards', () => {
  const staff = (role: Staff['role']): Staff => ({ id: role, name: role, role, rank: 0, shiftStatus: 'on_shift', active: true })

  it('every staff role, sales included (Karlos, 8 Dec 2026)', () => {
    for (const role of ['groomer', 'sales', 'manager', 'gm', 'admin'] as const) expect(canEditYards(staff(role))).toBe(true)
  })
})

describe('bay names (Phase 28): a label only, the code stays the bay', () => {
  const named = (l: YardLayout, names: Record<string, string>): YardLayout => ({
    ...l,
    slots: l.slots.map((b) => (b.code in names ? { ...b, name: names[b.code] } : b)),
  })
  const nameOf = (l: YardLayout, code: string) => l.slots.find((b) => b.code === code)?.name

  it('cleanBayName: NFKC, spaces trimmed from the ends, empty is no name', () => {
    expect(cleanBayName('  Wash bay ')).toBe('Wash bay')
    expect(cleanBayName('   ')).toBeUndefined()
    expect(cleanBayName('')).toBeUndefined()
    expect(cleanBayName(undefined)).toBeUndefined()
    expect(cleanBayName('\uFF37ash')).toBe('Wash')
    expect(cleanBayName('\u00A0Dry\u00A0')).toBe('Dry')
    // Only spaces are trimmed, like the database's trim(); a tab stays and is refused below.
    expect(cleanBayName('\tWash')).toBe('\tWash')
  })

  it('names that keep the rules have no problem', () => {
    expect(layoutProblem(named(layout(), { 'M1-1': 'Wash bay', 'M1-2': ' Bay 7 - A ', 'L-1': '   ' }), [])).toBeNull()
    expect(layoutProblem(named(layout(), { 'M1-1': 'ABCDEFGHIJ' }), [])).toBeNull()
  })

  it('at most 10 characters, after trimming', () => {
    expect(layoutProblem(named(layout(), { 'M1-1': ' ABCDEFGHIJ ' }), [])).toBeNull()
    expect(layoutProblem(named(layout(), { 'M1-1': 'ABCDEFGHIJK' }), [])).toBe('A bay name can be at most 10 characters.')
  })

  it('only letters A to Z, numbers, spaces and hyphens: no control, invisible or look-alike characters', () => {
    const words = 'Bay names can only have letters, numbers, spaces and hyphens.'
    for (const bad of ['Wash!', '<b>', 'Wa\u200Bsh', 'Wa\nsh', '\tWash', '\u041C1-2', 'Caf\u00E9'])
      expect(layoutProblem(named(layout(), { 'M1-1': bad }), [])).toBe(words)
  })

  describe('Maori macron vowels (Karlos, 8 Dec 2026)', () => {
    const lower = '\u0101\u0113\u012B\u014D\u016B'
    const upper = '\u0100\u0112\u012A\u014C\u016A'

    it('are letters a name may have, upper or lower case; other accented letters stay refused', () => {
      expect(layoutProblem(named(layout(), { 'M1-1': `Wh${lower[0]}nau`, 'M1-2': upper, 'L-1': lower[3] + lower[4] }), [])).toBeNull()
      for (const bad of ['Caf\u00E9', '\u00E4', '\u0103', '\u0233', '\u0101\u0301'])
        expect(layoutProblem(named(layout(), { 'M1-1': bad }), [])).toBe('Bay names can only have letters, numbers, spaces and hyphens.')
    })

    it('a vowel typed with a combining macron is saved as the one character', () => {
      expect(cleanBayName('Wha\u0304nau')).toBe('Wh\u0101nau')
      expect(cleanBayName('O\u0304')).toBe('\u014C')
      expect(layoutProblem(named(layout(), { 'M1-1': 'Wha\u0304nau' }), [])).toBeNull()
    })

    it('count as one character each towards the 10', () => {
      expect([...lower, ...upper].every((c) => c.length === 1)).toBe(true)
      expect(layoutProblem(named(layout(), { 'M1-1': lower + upper }), [])).toBeNull()
      expect(layoutProblem(named(layout(), { 'M1-1': `${lower}${upper}a` }), [])).toBe('A bay name can be at most 10 characters.')
      // Ten vowels typed with combining macrons are ten characters once composed.
      expect(layoutProblem(named(layout(), { 'M1-1': 'a\u0304'.repeat(10) }), [])).toBeNull()
    })

    it('count as the letter a name needs', () => {
      expect(layoutProblem(named(layout(), { 'M1-1': `1 ${upper[1]}` }), [])).toBeNull()
    })

    it('upper and lower case are the same name', () => {
      expect(layoutProblem(named(layout(), { 'M1-1': `T${lower[0]}ne`, 'M1-2': `T${upper[0]}NE` }), [])).toBe(`Another bay in this yard is already called T${lower[0]}ne.`)
      expect(layoutProblem(named(layout(), { 'M1-1': `T${lower[0]}ne`, 'M1-2': 'Tane' }), [])).toBeNull()
    })
  })

  it('a name needs at least one letter, so a bay named "3" is never read as bay 3 (checked after the characters)', () => {
    const words = 'A bay name needs at least one letter.'
    for (const bad of ['3', '12', '--', ' - ', '1-2', '1234567890'])
      expect(layoutProblem(named(layout(), { 'M1-1': bad }), [])).toBe(words)
    expect(layoutProblem(named(layout(), { 'M1-1': '3!' }), [])).toBe('Bay names can only have letters, numbers, spaces and hyphens.')
    expect(layoutProblem(named(layout(), { 'M1-1': '12345678901' }), [])).toBe('A bay name can be at most 10 characters.')
    expect(layoutProblem(named(layout(), { 'M1-1': 'Bay 3', 'M1-2': 'A1' }), [])).toBeNull()
  })

  it('no two bays in one yard share a name, in any case', () => {
    const words = 'Another bay in this yard is already called Wash.'
    expect(layoutProblem(named(layout(), { 'M1-1': 'Wash', 'M1-2': 'Wash' }), [])).toBe(words)
    expect(layoutProblem(named(layout(), { 'M1-1': 'Wash', 'M1-2': 'wASH' }), [])).toBe(words)
    expect(layoutProblem(named(layout(), { 'M1-1': 'Wash', 'L-2': ' Wash ' }), [])).toBe(words)
  })

  it('a repeated name quotes the bay with the lower code, as the database does, whatever the order of the bays', () => {
    const l = named(layout(), { 'M1-1': 'wash', 'M1-2': 'WASH' })
    expect(layoutProblem({ ...l, slots: [...l.slots].reverse() }, [])).toBe('Another bay in this yard is already called wash.')
  })

  it("a name can't be another bay's code in the yard, in any case; its own code is fine", () => {
    expect(layoutProblem(named(layout(), { 'M1-1': 'm1-2' }), [])).toBe('Another bay in this yard has the code M1-2. Pick another name.')
    expect(layoutProblem(named(layout(), { 'M1-1': 'L-3' }), [])).toBe('Another bay in this yard has the code L-3. Pick another name.')
    expect(layoutProblem(named(layout(), { 'M1-1': 'M1-1', 'M1-2': 'm1-2' }), [])).toBeNull()
    // A code no bay in the yard has is still shaped like one (below).
    expect(layoutProblem(named(layout(), { 'M1-1': 'M1-1', 'L-1': 'R1-1' }), [])).toBe('That name looks like a bay code. Pick another name.')
  })

  describe('a name shaped like a bay code is refused (Phase 28 review)', () => {
    const words = 'That name looks like a bay code. Pick another name.'
    // A code is one letter, up to two row digits, a hyphen and one or two bay digits (M1-2, M12-34, L-3). I, i and l read as 1, O and o as 0.
    it.each(['Ml-2', 'MI-2', 'mi-2', 'MO-1o', 'Ol-12', 'Al-1', 'Lo-1', 'R1-1', 'Z9-9', 'A-1', 'x-l', 'M1 - 2', 'B 1-2', 'M12-34'])('%s', (bad) => {
      expect(layoutProblem(named(layout(), { 'M1-1': bad }), [])).toBe(words)
    })

    it('a macron vowel reads as its plain vowel: Āl-2 and Mī-2 look like codes', () => {
      expect(layoutProblem(named(layout(), { 'M1-1': 'Āl-2' }), [])).toBe(words)
      expect(layoutProblem(named(layout(), { 'M1-1': 'Mī-2' }), [])).toBe(words)
      expect(layoutProblem(named(layout(), { 'M1-1': 'Tāne-1' }), [])).toBeNull()
    })

    it('a word of two or more letters before the number is fine: no section letter is longer than one', () => {
      for (const ok of ['Wash', 'Bay 12', 'Front-1', 'Row-12', 'AB-12', 'Lot-1', 'Pool-1', 'Bay 7 - A', 'A1', 'M12', 'M1-2a', 'M1-234'])
        expect(layoutProblem(named(layout(), { 'M1-1': ok }), [])).toBeNull()
    })

    it("a bay's own code, in any case, is still fine; a look-alike of it is not", () => {
      expect(layoutProblem(named(layout(), { 'M1-1': 'm1-1' }), [])).toBeNull()
      expect(layoutProblem(named(layout(), { 'M1-1': 'Ml-1' }), [])).toBe(words)
    })

    it("another bay's real code keeps its own words, which name the bay", () => {
      expect(layoutProblem(named(layout(), { 'M1-1': 'm1-2' }), [])).toBe('Another bay in this yard has the code M1-2. Pick another name.')
    })
  })

  it('a name problem is reported before a car in the way, as the database does', () => {
    const l = named(removeBay(layout(), 'M1-2'), { 'M1-1': 'Wash!' })
    expect(layoutProblem(l, [parked('GBA202', 'M1-2')])).toBe('Bay names can only have letters, numbers, spaces and hyphens.')
  })

  describe('names stay with their bay (by row and bay) when the section changes', () => {
    const withNames = () => named(layout(), { 'M1-2': 'Wash', 'M2-1': 'Dry', 'L-1': 'Gate' })
    const edits: [string, Partial<Section>][] = [
      ['a rename', { name: 'Middle block' }],
      ['a move', { x: 120, y: 70 }],
      ['a facing change', { facing: 'left' }],
      ['a resize', { rows: 3, bays: 3 }],
    ]
    it.each(edits)('after %s', (_, change) => {
      const next = setSection(withNames(), { ...middle, ...change })
      expect(nameOf(next, 'M1-2')).toBe('Wash')
      expect(nameOf(next, 'M2-1')).toBe('Dry')
      expect(nameOf(next, 'L-1')).toBe('Gate')
      expect(next.slots.filter((b) => b.name).length).toBe(3)
    })

    it('a new letter keeps each name at the same row and bay', () => {
      const next = setSection(withNames(), { ...middle, prefix: 'N' })
      expect(nameOf(next, 'N1-2')).toBe('Wash')
      expect(nameOf(next, 'N2-1')).toBe('Dry')
    })

    it('a shrink drops the names of bays that are gone; bays a resize adds have no name', () => {
      const next = setSection(withNames(), { ...middle, rows: 1, bays: 3 })
      expect(codes(next)).toEqual(['L-1', 'L-2', 'L-3', 'M1-1', 'M1-2', 'M1-3'])
      expect(nameOf(next, 'M1-2')).toBe('Wash')
      expect(nameOf(next, 'M1-3')).toBeUndefined()
      expect(next.slots.some((b) => b.name === 'Dry')).toBe(false)
    })

    it('a bay removed on its own stays removed, and the names round it stay', () => {
      const next = setSection(removeBay(withNames(), 'M1-1'), { ...middle, x: 120 })
      expect(codes(next)).not.toContain('M1-1')
      expect(nameOf(next, 'M1-2')).toBe('Wash')
    })
  })

  it('a changed name is an unsaved change; spaces round it are not', () => {
    expect(sameLayout(layout(), named(layout(), { 'M1-1': 'Wash' }))).toBe(false)
    expect(sameLayout(named(layout(), { 'M1-1': 'Wash' }), named(layout(), { 'M1-1': ' Wash ' }))).toBe(true)
    expect(sameLayout(layout(), named(layout(), { 'M1-1': '  ' }))).toBe(true)
  })
})

describe('setBayName (Phase 28)', () => {
  const layout = layoutOf({ yards: YARDS, sections: SECTIONS, slots: SLOTS, blocks: [] }, 'moorhouse')

  it('names one bay and leaves the rest alone; empty takes the name off', () => {
    const named = setBayName(layout, 'M1-3', 'Wash')
    expect(named.slots.filter((b) => b.name).map((b) => [b.code, b.name])).toEqual([['M1-3', 'Wash']])
    expect(named.slots).toHaveLength(layout.slots.length)
    const cleared = setBayName(named, 'M1-3', '')
    expect(cleared.slots.find((b) => b.code === 'M1-3')?.name).toBeUndefined()
    expect(sameLayout(cleared, layout)).toBe(true)
  })

  it('keeps what was typed (a trailing space is cleaned when saved, not while typing)', () => {
    expect(setBayName(layout, 'M1-3', 'Wash ').slots.find((b) => b.code === 'M1-3')?.name).toBe('Wash ')
  })
})

describe('blocks: roads, footpaths, buildings and fences (Phase 37)', () => {
  const withBlocks = (...blocks: YardBlock[]): YardLayout => ({ ...layout(), blocks })
  const problem = (over: Partial<YardBlock>) => layoutProblem(withBlocks({ ...road, ...over }), [])

  it('a block may sit under the bays: nothing about where it is stops a save', () => {
    expect(layoutProblem(withBlocks({ ...road, x: 100, y: 50, w: 300, h: 200 }), [])).toBeNull()
  })

  it("refuses what save_yard_layout refuses, in the same words", () => {
    expect(problem({ h: 4 })).toBeNull()
    expect(problem({ h: 3 })).toBe('A block is too small.')
    expect(problem({ x: -10000, y: 9968 })).toBeNull()
    expect(problem({ x: -10001 })).toBe('A block is too far out.')
    expect(problem({ y: 9969 })).toBe('A block is too far out.')
    expect(problem({ name: 'Workshop and wash bay' })).toBe('A block name can be at most 20 characters.')
    expect(problem({ name: 'Main road!' })).toBe('Block names can only have letters, numbers, spaces and hyphens.')
    expect(problem({ name: ' K\u0101inga 2 ' })).toBeNull()
    // Blank is no name.
    expect(problem({ name: '   ' })).toBeNull()
  })

  it('refuses a fraction, an unknown kind and an id used twice: the database would say nothing helpful', () => {
    expect(problem({ x: 1.5 })).toBe('That layout is not valid.')
    expect(problem({ kind: 'pond' as YardBlock['kind'] })).toBe('That layout is not valid.')
    expect(layoutProblem(withBlocks(road, road), [])).toBe('That layout is not valid.')
  })

  it('refuses more than 200 before anything else, and other problems come before a block one', () => {
    const many = Array.from({ length: 201 }, (_, i) => ({ ...road, id: `b${i}` }))
    expect(layoutProblem({ ...withBlocks(...many), name: '' }, [])).toBe('A yard can have at most 200 blocks.')
    expect(layoutProblem(withBlocks(...many.slice(1)), [])).toBeNull()
    expect(layoutProblem({ ...withBlocks({ ...road, w: 1 }), name: '' }, [])).toBe('Give the yard a name.')
  })

  it('sameLayout sees a block added, moved, stretched or named, and ignores their order and a blank name', () => {
    const path: YardBlock = { ...road, id: 'b0', kind: 'footpath' }
    expect(sameLayout(withBlocks(road, path), withBlocks(path, road))).toBe(true)
    expect(sameLayout(withBlocks(road), withBlocks({ ...road, name: ' ' }))).toBe(true)
    for (const changed of [withBlocks(), withBlocks({ ...road, x: 18 }), withBlocks({ ...road, w: 164 }), withBlocks({ ...road, name: 'Drive' })]) expect(sameLayout(withBlocks(road), changed)).toBe(false)
  })
})
