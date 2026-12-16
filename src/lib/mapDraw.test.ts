import { describe, expect, it } from 'vitest'
import { SECTIONS, SLOTS } from '../data/seed.ts'
import { sectionBays } from '../domain/yards.ts'
import type { Section, Slot, YardBlock } from '../domain/types.ts'
import { BAY_PITCH, ROW_PITCH, SECTION_GAP, drawLayout, type DrawnBay } from './mapDraw.ts'

const yardOf = (yardId: string) => ({ sections: SECTIONS.filter((s) => s.yardId === yardId), slots: SLOTS.filter((s) => s.yardId === yardId) })
const YARDS = ['moorhouse', 'st-david'].map(yardOf)

const overlap = (a: DrawnBay, b: DrawnBay) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
const anyOverlap = (bays: DrawnBay[]) => bays.some((a, i) => bays.slice(i + 1).some((b) => overlap(a, b)))
const bay = (d: ReturnType<typeof drawLayout>, code: string) => d.bays.find((b) => b.slot.code === code)!

/** The widest empty band on an axis that no block covers. */
function widestBand(blocks: { a: number; b: number }[]): number {
  const sorted = [...blocks].sort((p, q) => p.a - q.a)
  let end = sorted[0].b
  let widest = 0
  for (const s of sorted) {
    widest = Math.max(widest, s.a - end)
    end = Math.max(end, s.b)
  }
  return widest
}

function seeded(seed: number) {
  let s = seed
  return () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296
}

/** Sections dropped on a coarse grid (cells far wider than any old-spacing block), so the stored layout has no overlap. */
function randomYard(seed: number, holes = true) {
  const rnd = seeded(seed)
  const sections: Section[] = []
  for (let cell = 0; cell < 9; cell++) {
    if (rnd() < 0.35) continue
    sections.push({
      id: `s${cell}`,
      yardId: 'y',
      name: `Section ${cell}`,
      prefix: 'ABCDEFGHI'[cell],
      rows: 1 + Math.floor(rnd() * 3),
      bays: 1 + Math.floor(rnd() * 6),
      facing: (['gate', 'left', 'right'] as const)[Math.floor(rnd() * 3)],
      x: (cell % 3) * 2000 + Math.floor(rnd() * 8) * 10,
      y: Math.floor(cell / 3) * 2000 + Math.floor(rnd() * 8) * 10,
    })
  }
  const slots = sections.flatMap(sectionBays).filter(() => !holes || rnd() > 0.1)
  return { sections, slots }
}

describe('drawLayout spacing', () => {
  const { sections, slots } = yardOf('moorhouse')
  const d = drawLayout(slots, sections)

  it('nose-in bays are 28 apart and rows 70 apart', () => {
    expect(bay(d, 'M1-2').x - bay(d, 'M1-1').x).toBe(BAY_PITCH)
    expect(bay(d, 'M1-4').x - bay(d, 'M1-3').x).toBe(28)
    expect(bay(d, 'M2-1').y - bay(d, 'M1-1').y).toBe(ROW_PITCH)
    expect(bay(d, 'M1-1').y).toBe(bay(d, 'M1-4').y)
  })

  it('side-on bays are 28 apart and columns 70 apart', () => {
    expect(bay(d, 'R1-2').y - bay(d, 'R1-1').y).toBe(28)
    expect(bay(d, 'R2-1').x - bay(d, 'R1-1').x).toBe(70)
    expect(bay(d, 'L-4').y - bay(d, 'L-3').y).toBe(28)
  })

  it('a painted line (2 units) is all that separates neighbours', () => {
    expect(bay(d, 'M1-2').x - (bay(d, 'M1-1').x + bay(d, 'M1-1').w)).toBe(2)
    expect(bay(d, 'R1-2').y - (bay(d, 'R1-1').y + bay(d, 'R1-1').h)).toBe(2)
  })

  it('keeps the bay sizes: 26 by 44 nose-in, 44 by 26 side-on', () => {
    expect([bay(d, 'M1-1').w, bay(d, 'M1-1').h]).toEqual([26, 44])
    expect([bay(d, 'R1-1').w, bay(d, 'R1-1').h]).toEqual([44, 26])
  })
})

describe('drawLayout section gaps', () => {
  it('pulls sections that were far apart in to the gap, no wider', () => {
    for (const { sections, slots } of YARDS) {
      const d = drawLayout(slots, sections)
      const gap = (a: string, b: string) => {
        const A = d.blocks.find((x) => x.key === a)!
        const B = d.blocks.find((x) => x.key === b)!
        return B.x - (A.x + A.w)
      }
      const ids = sections.map((s) => s.id)
      for (let i = 1; i < ids.length; i++) expect(gap(ids[i - 1], ids[i])).toBe(SECTION_GAP)
    }
  })

  it('never leaves an empty band wider than the gap on either axis, for random layouts', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const { sections, slots } = randomYard(seed)
      if (!slots.length) continue
      const d = drawLayout(slots, sections)
      expect(widestBand(d.blocks.map((b) => ({ a: b.x, b: b.x + b.w })))).toBeLessThanOrEqual(SECTION_GAP)
      expect(widestBand(d.blocks.map((b) => ({ a: b.y, b: b.y + b.h })))).toBeLessThanOrEqual(SECTION_GAP)
    }
  })

  it('says how far each block was pulled in, and with squeeze off draws every section where it is stored (the editor, Phase 28)', () => {
    const { sections, slots } = yardOf('moorhouse')
    const moved = drawLayout(slots, sections).blocks.map((b) => b.moved)
    expect(moved.some((m) => m.x < 0)).toBe(true)
    for (const m of moved) expect(Number.isInteger(m.x) && Number.isInteger(m.y)).toBe(true)
    const exact = drawLayout(slots, sections, false)
    for (const b of exact.blocks) {
      expect(b.moved).toEqual({ x: 0, y: 0 })
      expect([b.x, b.y]).toEqual([b.section!.x, b.section!.y])
    }
  })

  it('keeps a smaller gap as it is', () => {
    const near: Section = { id: 'a', yardId: 'y', name: 'A', prefix: 'A', rows: 1, bays: 2, facing: 'gate', x: 0, y: 0 }
    const next: Section = { ...near, id: 'b', name: 'B', prefix: 'B', x: 0 + 2 * 28 - 2 + 10, y: 0 }
    const d = drawLayout([...sectionBays(near), ...sectionBays(next)], [near, next])
    expect(d.blocks[1].x - (d.blocks[0].x + d.blocks[0].w)).toBe(10)
  })
})

describe('drawLayout never overlaps', () => {
  it('in both sample yards', () => {
    for (const { sections, slots } of YARDS) expect(anyOverlap(drawLayout(slots, sections).bays)).toBe(false)
  })

  it('in random layouts', () => {
    for (let seed = 1; seed <= 120; seed++) {
      const { sections, slots } = randomYard(seed)
      expect(anyOverlap(drawLayout(slots, sections).bays)).toBe(false)
    }
  })

  it('keeps the order of the sections on each axis', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const { sections, slots } = randomYard(seed, false)
      const d = drawLayout(slots, sections)
      const at = (id: string) => d.blocks.find((b) => b.key === id)!
      for (const a of sections) for (const b of sections) {
        if (a.x < b.x) expect(at(a.id).x).toBeLessThan(at(b.id).x)
        if (a.y < b.y) expect(at(a.id).y).toBeLessThan(at(b.id).y)
      }
    }
  })
})

describe('drawLayout bays and bounds', () => {
  it('returns every bay once, in order, with its own code, and does not change the stored slots', () => {
    for (const { sections, slots } of YARDS) {
      const before = JSON.stringify(slots)
      const d = drawLayout(slots, sections)
      expect(d.bays.map((b) => b.slot)).toEqual(slots)
      expect(d.bays.map((b) => b.slot.code)).toEqual(slots.map((s) => s.code))
      expect(JSON.stringify(slots)).toBe(before)
    }
  })

  it('a removed bay leaves its hole', () => {
    const { sections, slots } = yardOf('moorhouse')
    const holed = slots.filter((s) => s.code !== 'M1-2')
    const d = drawLayout(holed, sections)
    expect(bay(d, 'M1-3').x - bay(d, 'M1-1').x).toBe(56)
    expect(d.bays).toHaveLength(slots.length - 1)
  })

  it('bounds hold every bay with a margin, and the section names', () => {
    for (const { sections, slots } of YARDS) {
      const d = drawLayout(slots, sections)
      for (const b of d.bays) {
        expect(b.x).toBeGreaterThanOrEqual(d.bounds.x)
        expect(b.y).toBeGreaterThanOrEqual(d.bounds.y)
        expect(b.x + b.w).toBeLessThanOrEqual(d.bounds.x + d.bounds.w)
        expect(b.y + b.h).toBeLessThanOrEqual(d.bounds.y + d.bounds.h)
      }
      for (const b of d.blocks) expect(b.nameY).toBeGreaterThan(d.bounds.y)
    }
  })

  it('draws the sample yard much smaller than the stored layout', () => {
    const { sections, slots } = yardOf('moorhouse')
    const d = drawLayout(slots, sections)
    expect(d.bounds.w).toBeLessThan(380)
    expect(d.bounds.h).toBeLessThan(230)
  })

  it('handles a one-bay yard', () => {
    const only: Section = { id: 'o', yardId: 'y', name: 'Only', prefix: 'O', rows: 1, bays: 1, facing: 'gate', x: 500, y: 500 }
    const d = drawLayout(sectionBays(only), [only])
    expect(d.bays).toHaveLength(1)
    expect(d.blocks).toHaveLength(1)
    expect(d.bounds.w).toBeGreaterThan(26)
    expect(d.bays[0].x + 26).toBeLessThanOrEqual(d.bounds.x + d.bounds.w)
  })

  it('a slot with no section keeps its stored place', () => {
    const loose: Slot = { yardId: 'y', code: 'Z9-9', x: 123, y: 45, vertical: false, sectionId: null }
    const d = drawLayout([loose], [])
    expect([d.bays[0].x, d.bays[0].y, d.bays[0].w, d.bays[0].h]).toEqual([123, 45, 44, 26])
  })

  it('numbers each bay and tags each row', () => {
    const { sections, slots } = yardOf('moorhouse')
    const d = drawLayout(slots, sections)
    expect(bay(d, 'R2-4').number).toBe(4)
    const tags = d.blocks.flatMap((b) => b.tags.map((t) => t.text))
    expect(tags).toEqual(['L', 'M1', 'M2', 'R1', 'R2'])
  })

  it('paints arrows in the aisles between rows', () => {
    expect(drawLayout(yardOf('moorhouse').slots, yardOf('moorhouse').sections).arrows).toHaveLength(4)
    expect(drawLayout(yardOf('st-david').slots, yardOf('st-david').sections).arrows).toHaveLength(1)
    const a = drawLayout(yardOf('moorhouse').slots, yardOf('moorhouse').sections).arrows
    expect(a.map((x) => x.dir)).toEqual(['right', 'right', 'down', 'down'])
  })

  it('shortens a name that is wider than its block to the section letter', () => {
    const s: Section = { id: 'o', yardId: 'y', name: 'The very long name', prefix: 'O', rows: 1, bays: 1, facing: 'gate', x: 0, y: 0 }
    expect(drawLayout(sectionBays(s), [s]).blocks[0].label).toBe('O')
    const { sections, slots } = yardOf('moorhouse')
    expect(drawLayout(slots, sections).blocks.map((b) => b.label)).toEqual(['Left fence', 'Middle rows', 'Right rows'])
  })

  it('draws 1,000 bays quickly', () => {
    const big: Section = { id: 'b', yardId: 'y', name: 'Big', prefix: 'B', rows: 20, bays: 40, facing: 'gate', x: 0, y: 0 }
    const slots = [...sectionBays(big), ...sectionBays({ ...big, id: 'c', prefix: 'C', rows: 5, x: 2000 })]
    const sections = [big, { ...big, id: 'c', prefix: 'C', rows: 5, x: 2000 }]
    drawLayout(slots, sections)
    const t = performance.now()
    drawLayout(slots, sections)
    const ms = performance.now() - t
    expect(ms).toBeLessThan(25)
  })
})

describe('blocks (Phase 37)', () => {
  const { sections, slots } = yardOf('moorhouse')
  const at = (id: string, kind: YardBlock['kind'], over: Partial<YardBlock> = {}): YardBlock => ({ id, yardId: 'moorhouse', kind, x: 14, y: 900, w: 160, h: 32, ...over })

  it('are drawn in one fixed order by kind, whatever order they come in', () => {
    const blocks = [at('d', 'fence'), at('c', 'building'), at('b', 'footpath'), at('z', 'road'), at('a', 'road')]
    const order = (list: YardBlock[]) => drawLayout(slots, sections, true, list).yardBlocks.map((b) => b.id)
    expect(order(blocks)).toEqual(['a', 'z', 'b', 'c', 'd'])
    expect(order([...blocks].reverse())).toEqual(['a', 'z', 'b', 'c', 'd'])
  })

  it('a yard without any draws exactly as before', () => {
    expect(drawLayout(slots, sections, true, [])).toEqual(drawLayout(slots, sections))
  })

  it('a far one is pulled in like a section, and the map makes room for it', () => {
    const plain = drawLayout(slots, sections)
    const d = drawLayout(slots, sections, true, [at('a', 'road', { w: 26 })])
    const bottom = Math.max(...plain.bays.map((b) => b.y + b.h))
    expect(d.bays).toEqual(plain.bays)
    expect(d.yardBlocks[0].y).toBe(bottom + SECTION_GAP)
    expect(d.bounds.y + d.bounds.h).toBeGreaterThan(bottom + SECTION_GAP + 32)
    expect(drawLayout(slots, sections, false, [at('a', 'road')]).yardBlocks[0]).toEqual(at('a', 'road'))
  })

  it('show in a yard with no bays yet', () => {
    const d = drawLayout([], [], true, [at('a', 'road')])
    expect(d.yardBlocks).toHaveLength(1)
    expect(d.bounds.w).toBeGreaterThan(160)
  })
})
