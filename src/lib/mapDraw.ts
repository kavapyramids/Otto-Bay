import { FENCE, place } from '../domain/bayCode.ts'
import { BLOCK_KINDS } from '../domain/blocks.ts'
import type { Section, Slot, YardBlock } from '../domain/types.ts'

/**
 * How a yard is drawn (Phase 25). Only the drawing changes: stored layouts, bay codes and the save are untouched.
 * Inside a section each bay is placed from its row and bay number, close together; sections are then pulled in so no empty
 * band between them is wider than SECTION_GAP. Pure and fast (1,000 bays is a millisecond or two).
 */

/** Bay sizes in the map grid (a nose-in bay is the short side across and the long side deep). */
export const BAY_LONG = 44
export const BAY_SHORT = 26
/** Neighbouring bays are this far apart: the bay (26 across) plus a 2-unit painted line. */
export const BAY_PITCH = 28
/** Rows (nose-in) and columns (side-on) are this far apart: a bay length (44) plus a 26-unit aisle. */
export const ROW_PITCH = 70
/** The most empty space left between sections, room for a section name. */
export const SECTION_GAP = 32
/** Room kept round the drawn yard. */
const MARGIN_SIDE = 12
const MARGIN_BOTTOM = 14
const MARGIN_TOP = 6
/** A section's name sits this far above a nose-in block, and above the row tags of a side-on one. */
export const NAME_ABOVE_GATE = 9
export const NAME_ABOVE_SIDE = 17
/** The name's height, and how far a row tag sits left of a nose-in block or above a side-on one. */
export const NAME_HEIGHT = 12
export const TAG_LEFT = 5
export const TAG_ABOVE = 4
/** Outfit 600 at the 12-unit name size is about this wide a letter; a name may reach this far past its block before it shortens to the letter. */
export const NAME_CHAR = 6.7
export const NAME_OVERHANG = 28
/** Where the row tags sit (nose-in rows: left of the row; side-on rows: above the column). */
export const TAG_CHAR = 4.6
export const TAG_FONT_ABOVE = 11

/** What is drawn as a section's name over a block `blockW` wide: the full name, or the letter when the name is much wider than the block. */
export const sectionLabel = (s: Section, blockW: number): string => (s.name.length * NAME_CHAR <= blockW + NAME_OVERHANG ? s.name : s.prefix)

export const baySize = (s: Slot) => (s.vertical ? { w: BAY_SHORT, h: BAY_LONG } : { w: BAY_LONG, h: BAY_SHORT })

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

export interface DrawnBay extends Rect {
  /** The stored slot, unchanged. */
  slot: Slot
  /** The bay number inside its row (the number drawn on a free bay). */
  number: number
  /** Where the bay's back (wheel stop) is: nose-in bays at the top, side-on at the section's left or right. */
  back: 'top' | 'left' | 'right'
  sectionId: string | null
}

export interface RowTag {
  text: string
  x: number
  y: number
  anchor: 'end' | 'middle'
}

export interface DrawnBlock extends Rect {
  /** The section's id, or the slot's own code for a slot with no section. */
  key: string
  section: Section | null
  /** The name drawn above the block: the full name, or the letter when the name is wider than the block. */
  label: string
  nameX: number
  nameY: number
  tags: RowTag[]
  arrows: Arrow[]
  /** How far the map pulled this block in from where it is stored (0, 0 when nothing was squeezed). */
  moved: { x: number; y: number }
}

/** A painted arrow in an aisle between two rows: along the aisle, pointing right (nose-in rows) or down (side-on columns). */
export interface Arrow {
  x: number
  y: number
  dir: 'right' | 'down'
}

export interface Drawn {
  bays: DrawnBay[]
  blocks: DrawnBlock[]
  arrows: Arrow[]
  /** Roads, footpaths, buildings and fences (Phase 37) where they are drawn, in drawing order: by kind, then id. */
  yardBlocks: YardBlock[]
  /** The whole drawn yard with its labels and a small margin: the box the map fits. */
  bounds: Rect
}

const NO_BOUNDS: Rect = { x: 0, y: 0, w: 1, h: 1 }

interface Placed extends Rect {
  slot: Slot
  index: number
  number: number
  row: number
  back: 'top' | 'left' | 'right'
  key: string
  section: Section | null
}

function placeOne(slot: Slot, index: number, section: Section | undefined): Placed {
  const { w, h } = baySize(slot)
  if (!section) return { slot, index, x: slot.x, y: slot.y, w, h, number: place(slot.code).bay + 1, row: place(slot.code).row, back: 'top', key: slot.sectionId ?? slot.code, section: null }
  const { row, bay } = place(slot.code)
  const across = section.facing === 'gate'
  return {
    slot,
    index,
    x: across ? section.x + bay * BAY_PITCH : section.x + row * ROW_PITCH,
    y: across ? section.y + row * ROW_PITCH : section.y + bay * BAY_PITCH,
    w,
    h,
    number: bay + 1,
    row,
    back: across ? 'top' : section.facing === 'left' ? 'left' : 'right',
    key: section.id,
    section,
  }
}

/** How far each block must move back on one axis so that no empty band between merged blocks is wider than `gap`. */
function pullIn(spans: { a: number; b: number }[], gap: number): (a: number) => number {
  const sorted = [...spans].sort((p, q) => p.a - q.a)
  const bands: { from: number; shift: number }[] = []
  let end = -Infinity
  let shift = 0
  for (const s of sorted) {
    if (s.a > end) {
      if (bands.length) shift += Math.max(0, s.a - end - gap)
      bands.push({ from: s.a, shift })
    }
    end = Math.max(end, s.b)
  }
  return (a) => {
    let found = 0
    for (const band of bands) if (band.from <= a) found = band.shift
    return found
  }
}

const union = (rects: Rect[]): Rect => {
  const x = Math.min(...rects.map((r) => r.x))
  const y = Math.min(...rects.map((r) => r.y))
  return { x, y, w: Math.max(...rects.map((r) => r.x + r.w)) - x, h: Math.max(...rects.map((r) => r.y + r.h)) - y }
}

/**
 * Turns stored slots and sections into drawn rectangles. Bays come back in the same order as `slots`.
 * `squeeze` false (the layout editor) draws every section exactly where it is stored, with no pulling in.
 * `yardBlocks` are pulled in with the sections, so the two keep their places beside each other, and a gap a road fills is not empty.
 */
export function drawLayout(slots: Slot[], sections: Section[], squeeze = true, yardBlocks: YardBlock[] = []): Drawn {
  if (!slots.length && !yardBlocks.length) return { bays: [], blocks: [], arrows: [], yardBlocks: [], bounds: NO_BOUNDS }
  const byId = new Map(sections.map((s) => [s.id, s]))
  const placed = slots.map((s, i) => placeOne(s, i, s.sectionId ? byId.get(s.sectionId) : undefined))

  // One block per section (a slot with no section is its own block), anchored at its own top left.
  const groups = new Map<string, Placed[]>()
  for (const p of placed) {
    const list = groups.get(p.key)
    if (list) list.push(p)
    else groups.set(p.key, [p])
  }
  const rawBlocks = [...groups].map(([key, members]) => ({ key, members, rect: union(members) }))

  const none = () => 0
  const solid: Rect[] = [...rawBlocks.map((b) => b.rect), ...yardBlocks]
  const shiftX = squeeze ? pullIn(solid.map((r) => ({ a: r.x, b: r.x + r.w })), SECTION_GAP) : none
  const shiftY = squeeze ? pullIn(solid.map((r) => ({ a: r.y, b: r.y + r.h })), SECTION_GAP) : none
  const drawnYardBlocks = yardBlocks
    .map((b) => ({ ...b, x: b.x - shiftX(b.x), y: b.y - shiftY(b.y) }))
    .sort((a, b) => BLOCK_KINDS.indexOf(a.kind) - BLOCK_KINDS.indexOf(b.kind) || (a.id < b.id ? -1 : 1))

  const bays: DrawnBay[] = new Array(placed.length)
  const blocks: DrawnBlock[] = rawBlocks.map(({ key, members, rect }) => {
    const dx = 0 - shiftX(rect.x)
    const dy = 0 - shiftY(rect.y)
    for (const m of members) {
      bays[m.index] = { slot: m.slot, x: m.x + dx, y: m.y + dy, w: m.w, h: m.h, number: m.number, back: m.back, sectionId: m.section?.id ?? null }
    }
    return blockOf(key, members[0].section, members, { x: rect.x + dx, y: rect.y + dy, w: rect.w, h: rect.h }, dx, dy)
  })

  const labelled = blocks.filter((b) => b.section)
  const extents: Rect[] = [...bays, ...blocks.flatMap((b) => (b.section ? [labelRect(b)] : [])), ...labelled.flatMap((b) => b.tags.map(tagRect)), ...drawnYardBlocks]
  const all = union(extents)
  return {
    bays,
    blocks,
    arrows: blocks.flatMap((b) => b.arrows),
    yardBlocks: drawnYardBlocks,
    bounds: { x: all.x - MARGIN_SIDE, y: all.y - MARGIN_TOP, w: all.w + 2 * MARGIN_SIDE, h: all.h + MARGIN_TOP + MARGIN_BOTTOM },
  }
}

function blockOf(key: string, section: Section | null, members: Placed[], rect: Rect, dx: number, dy: number): DrawnBlock {
  const moved = { x: dx, y: dy }
  if (!section) return { ...rect, key, section: null, label: '', nameX: rect.x, nameY: rect.y, tags: [], arrows: [], moved }
  const across = section.facing === 'gate'
  const rows = [...new Set(members.map((m) => m.row))].sort((a, b) => a - b)
  const tags: RowTag[] = rows.map((row) => {
    const text = section.prefix === FENCE ? FENCE : `${section.prefix}${row + 1}`
    const lead = members.find((m) => m.row === row)!
    return across
      ? { text, x: section.x + dx - TAG_LEFT, y: lead.y + dy + BAY_LONG / 2 + 3, anchor: 'end' as const }
      : { text, x: lead.x + dx + BAY_LONG / 2, y: section.y + dy - TAG_ABOVE, anchor: 'middle' as const }
  })
  return { ...rect, key, section, label: sectionLabel(section, rect.w), nameX: rect.x, nameY: rect.y - (across ? NAME_ABOVE_GATE : NAME_ABOVE_SIDE), tags, arrows: aisleArrows(across, rows, members, dx, dy), moved }
}

/** Arrows in the aisle after each row that has another row right behind it: two when the block is long enough, else one in the middle. */
function aisleArrows(across: boolean, rows: number[], members: Placed[], dx: number, dy: number): Arrow[] {
  const out: Arrow[] = []
  rows.forEach((row, i) => {
    if (rows[i + 1] !== row + 1) return
    const inRow = members.filter((m) => m.row === row)
    const from = Math.min(...inRow.map((m) => (across ? m.x + dx : m.y + dy)))
    const to = Math.max(...inRow.map((m) => (across ? m.x + dx + m.w : m.y + dy + m.h)))
    const aisle = (across ? inRow[0].y + dy : inRow[0].x + dx) + BAY_LONG + (ROW_PITCH - BAY_LONG) / 2
    const stops = to - from >= 90 ? [from + 26, to - 28] : [(from + to) / 2]
    for (const along of stops) out.push(across ? { x: along, y: aisle, dir: 'right' } : { x: aisle, y: along, dir: 'down' })
  })
  return out
}

const labelRect = (b: DrawnBlock): Rect => ({ x: b.nameX, y: b.nameY - NAME_HEIGHT, w: b.label.length * NAME_CHAR, h: NAME_HEIGHT })
const tagRect = (t: RowTag): Rect => {
  const w = t.text.length * TAG_CHAR
  return { x: t.anchor === 'end' ? t.x - w : t.x - w / 2, y: t.y - TAG_FONT_ABOVE + 3, w, h: TAG_FONT_ABOVE }
}
