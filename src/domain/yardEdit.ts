import { MIN_BLOCK } from './blocks.ts'
import type { BlockKind, Car, Facing, Section, YardBlock } from './types.ts'
import { drawLayout, BAY_PITCH, ROW_PITCH, SECTION_GAP } from '../lib/mapDraw.ts'
import { blocksProblem, FENCE, LIMIT, MAX_BAYS, MAX_ROWS, moveFirst, overlappingSections, sectionBays, sectionRect, setSection, strandedCar, type YardLayout } from './yards.ts'

/**
 * What the layout editor does to a draft layout (Phases 25 and 28). Pure: each function returns a new layout (or an Edit), never
 * changing the one it was given.
 *
 * The spacing rule, the same for a drag, a handle, the keyboard and Save (layoutProblem): a section's areas (its bays, its row tags and
 * the strip its name sits in, see sectionAreas) may not cross another section's. Touching is fine.
 */

/** A drag snaps to one bay, and an arrow key moves a section one bay. */
export const MOVE_STEP = BAY_PITCH
/** A block moves and stretches in steps of this many map units (its smallest size), by a drag or an arrow key. */
export const BLOCK_STEP = MIN_BLOCK
/** Letters offered for a new section; L is left out because it means the fence (one line of L-1, L-2 bays). */
const NEW_LETTERS = 'ABCDEFGHIJKMNOPQRSTUVWXYZ'

/** A changed layout, and why it can't be kept (null when it can). `rego` is the car in the way, so the words can link to it. */
export interface Edit {
  layout: YardLayout
  problem: string | null
  rego?: string
}

/** What a pointer has hold of: a whole section or block, or one of its two size handles (x: the right edge, y: the bottom). */
export type Axis = 'x' | 'y'
export type Grab = { kind: 'move'; id: string } | { kind: 'resize'; id: string; axis: Axis }

/**
 * The layout as the map draws it: every gap the map would close up (wider than SECTION_GAP) is closed in the stored layout too, so
 * the editor can draw it exactly as stored. Bay codes, names and removed bays stay as they are. The same layout comes back when there
 * is nothing to close, and also when closing up would make two sections' areas overlap (overlappingSections: bays, row tags or name strip; ponytail: that yard keeps its gap, as the map already draws it).
 */
export function settle(layout: YardLayout): YardLayout {
  const drawn = drawLayout(layout.slots, layout.sections, true, layout.blocks)
  const moved = new Map(drawn.blocks.map((b) => [b.key, b.moved]))
  const blockAt = new Map(drawn.yardBlocks.map((b) => [b.id, b]))
  if ([...moved.values()].every((m) => m.x === 0 && m.y === 0) && layout.blocks.every((b) => blockAt.get(b.id)!.x === b.x && blockAt.get(b.id)!.y === b.y)) return layout
  const by = (key: string) => moved.get(key) ?? { x: 0, y: 0 }
  const settled: YardLayout = {
    ...layout,
    sections: layout.sections.map((s) => ({ ...s, x: s.x + by(s.id).x, y: s.y + by(s.id).y })),
    slots: layout.slots.map((b) => {
      const m = by(b.sectionId ?? b.code)
      return { ...b, x: b.x + m.x, y: b.y + m.y }
    }),
    blocks: layout.blocks.map((b) => blockAt.get(b.id)!),
  }
  return overlappingSections(settled) && !overlappingSections(layout) ? layout : settled
}

/** A drag distance (map units) to whole bays, or to a block's steps. */
export const snap = (d: number, step = MOVE_STEP): number => Math.round(d / step) * step || 0

/** Checks a changed layout against the spacing rule and the database limits, naming the section in the way. */
function checked(next: YardLayout, id: string): Edit {
  const s = next.sections.find((x) => x.id === id)!
  if (Math.abs(s.x) > LIMIT || Math.abs(s.y) > LIMIT) return { layout: next, problem: 'That is too far from the rest of the yard.' }
  const pair = overlappingSections(next)
  if (!pair) return { layout: next, problem: null }
  const other = next.sections.find((x) => x.id === (pair[0] === id ? pair[1] : pair[0]))!
  return { layout: next, problem: `${other.name} is in the way.` }
}

/** The layout with a section moved by dx, dy map units (whole bays), or null when it would not move. */
export function moveSection(layout: YardLayout, id: string, dx: number, dy: number): Edit | null {
  const s = layout.sections.find((x) => x.id === id)
  if (!s || (dx === 0 && dy === 0)) return null
  return checked(setSection(layout, { ...s, x: s.x + dx, y: s.y + dy }), id)
}

/** Which count a handle changes: along a nose-in row is bays, along a side-on section is rows (and the other way down). */
export const resizeField = (s: Section, axis: Axis): 'rows' | 'bays' => ((axis === 'x') === (s.facing === 'gate') ? 'bays' : 'rows')
const pitch = (field: 'rows' | 'bays') => (field === 'bays' ? BAY_PITCH : ROW_PITCH)

/** The layout with a section's rows or bays (whichever the handle on `axis` changes) set to `count`, kept within the limits; null when that is no change. */
export function resizeSection(layout: YardLayout, id: string, axis: Axis, count: number, cars: Car[]): Edit | null {
  const s = layout.sections.find((x) => x.id === id)
  if (!s) return null
  const field = resizeField(s, axis)
  const max = field === 'bays' ? MAX_BAYS : s.prefix === FENCE ? 1 : MAX_ROWS
  const value = Math.min(max, Math.max(1, count))
  if (value === s[field]) return null
  const next = setSection(layout, { ...s, [field]: value })
  const car = strandedCar(next, cars)
  if (car) return { layout: next, problem: moveFirst(car), rego: car.rego }
  return checked(next, id)
}

/** The layout with a block added, or changed. */
export const setBlock = (layout: YardLayout, block: YardBlock): YardLayout => ({
  ...layout,
  blocks: layout.blocks.some((b) => b.id === block.id) ? layout.blocks.map((b) => (b.id === block.id ? block : b)) : [...layout.blocks, block],
})

export const removeBlock = (layout: YardLayout, id: string): YardLayout => ({ ...layout, blocks: layout.blocks.filter((b) => b.id !== id) })

/** A changed block, checked against the database's limits only: a block never gets in the way of anything. */
const blockEdit = (layout: YardLayout, block: YardBlock): Edit => ({ layout: setBlock(layout, block), problem: blocksProblem([block]) })

/** The layout with a block moved by dx, dy map units, or null when it would not move. */
export function moveBlock(layout: YardLayout, id: string, dx: number, dy: number): Edit | null {
  const b = layout.blocks.find((x) => x.id === id)
  return b && (dx !== 0 || dy !== 0) ? blockEdit(layout, { ...b, x: b.x + dx, y: b.y + dy }) : null
}

/** The layout with a block's width (x) or height (y) grown by `by`, never under the smallest size; null when that is no change. */
export function resizeBlock(layout: YardLayout, id: string, axis: Axis, by: number): Edit | null {
  const b = layout.blocks.find((x) => x.id === id)
  if (!b) return null
  const side = axis === 'x' ? 'w' : 'h'
  const value = Math.max(MIN_BLOCK, b[side] + by)
  return value === b[side] ? null : blockEdit(layout, { ...b, [side]: value })
}

/** What a pointer drag of dx, dy map units does: a move in whole bays, or a resize in whole bays or rows; for a block, both in its own small steps. */
export function dragEdit(layout: YardLayout, cars: Car[], grab: Grab, dx: number, dy: number): Edit | null {
  if (layout.blocks.some((b) => b.id === grab.id))
    return grab.kind === 'move' ? moveBlock(layout, grab.id, snap(dx, BLOCK_STEP), snap(dy, BLOCK_STEP)) : resizeBlock(layout, grab.id, grab.axis, snap(grab.axis === 'x' ? dx : dy, BLOCK_STEP))
  if (grab.kind === 'move') return moveSection(layout, grab.id, snap(dx), snap(dy))
  const s = layout.sections.find((x) => x.id === grab.id)
  if (!s) return null
  const field = resizeField(s, grab.axis)
  return resizeSection(layout, grab.id, grab.axis, s[field] + Math.round((grab.axis === 'x' ? dx : dy) / pitch(field)), cars)
}

/** "2 rows of 8 bays" */
export const sizeWords = (s: Section): string => `${s.rows} ${s.rows === 1 ? 'row' : 'rows'} of ${s.bays} ${s.bays === 1 ? 'bay' : 'bays'}`

export function nextLetter(layout: Pick<YardLayout, 'sections'>): string {
  const used = new Set(layout.sections.map((s) => s.prefix))
  return [...NEW_LETTERS].find((p) => !used.has(p)) ?? 'A'
}

/** The bottom of the lowest section or block; `empty` for a yard with neither. */
const bottomOf = (layout: YardLayout, empty: number): number =>
  Math.max(...[...layout.sections.map(sectionRect), ...layout.blocks].map((r) => r.y + r.h), layout.sections.length || layout.blocks.length ? -Infinity : empty)

/** Where the first thing in an empty yard goes. */
const FIRST = { x: 14, y: 30 }

/** A new one-row section one gap under everything else (no wider, so Save never closes it up), so it overlaps nothing. */
export function newSection(layout: YardLayout, id: string): Section {
  const bottom = bottomOf(layout, FIRST.y - SECTION_GAP)
  return { id, yardId: layout.yardId, name: 'New section', prefix: nextLetter(layout), rows: 1, bays: 4, facing: 'gate', x: FIRST.x, y: bottom + SECTION_GAP }
}

/** A new block's size, and the gap over it: no wider than SECTION_GAP, so Save never closes it up. */
const NEW_BLOCK: Record<BlockKind, { w: number; h: number }> = { road: { w: 160, h: 32 }, footpath: { w: 160, h: 12 }, building: { w: 80, h: 56 }, fence: { w: 160, h: MIN_BLOCK } }
const NEW_BLOCK_GAP = 20

/** A new block under everything else, in line with the leftmost section or block. */
export function newBlock(layout: YardLayout, kind: BlockKind, id: string): YardBlock {
  const lefts = [...layout.sections, ...layout.blocks].map((r) => r.x)
  return { id, yardId: layout.yardId, kind, x: lefts.length ? Math.min(...lefts) : FIRST.x, y: bottomOf(layout, FIRST.y - NEW_BLOCK_GAP) + NEW_BLOCK_GAP, ...NEW_BLOCK[kind] }
}

const FACING_WORDS: Record<Facing, string> = { gate: 'Nose in', left: 'Side on', right: 'Side on' }

/** "2 rows, 5 bays each. Nose in." */
export function sectionSummary(s: Section): string {
  const rows = `${s.rows} ${s.rows === 1 ? 'row' : 'rows'}`
  const bays = s.rows === 1 ? `${s.bays} ${s.bays === 1 ? 'bay' : 'bays'}` : `${s.bays} ${s.bays === 1 ? 'bay' : 'bays'} each`
  return `${rows}, ${bays}. ${FACING_WORDS[s.facing]}.`
}

/** Nose in faces the gate; Side on is left, unless the section already faces right (that is kept). */
export function setFace(s: Section, face: 'nose' | 'side'): Section {
  return { ...s, facing: face === 'nose' ? 'gate' : s.facing === 'right' ? 'right' : 'left' }
}

/** How many of a section's bays have been taken out one by one. */
export const removedBays = (layout: YardLayout, sectionId: string): number => {
  const s = layout.sections.find((x) => x.id === sectionId)
  return s ? Math.max(0, sectionBays(s).length - layout.slots.filter((b) => b.sectionId === sectionId).length) : 0
}

/** The layout with every bay taken out of this section one by one put back. */
export const putBackBays = (layout: YardLayout, sectionId: string): YardLayout => {
  const s = layout.sections.find((x) => x.id === sectionId)
  return s ? { ...layout, slots: [...layout.slots.filter((b) => b.sectionId !== sectionId), ...sectionBays(s)] } : layout
}
