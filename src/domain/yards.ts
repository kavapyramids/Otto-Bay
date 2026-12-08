import { BAY_LONG, BAY_PITCH, BAY_SHORT, NAME_ABOVE_GATE, NAME_ABOVE_SIDE, NAME_CHAR, NAME_HEIGHT, ROW_PITCH, sectionLabel, TAG_CHAR, TAG_LEFT, type Rect } from '../lib/mapDraw.ts'
import { FENCE, place } from './bayCode.ts'
import type { Car, Section, Slot, Yard } from './types.ts'

export { FENCE, place }

/**
 * Yard layouts (Phase 6): sections make bays, and the editor changes a draft layout that saves as one batch
 * (save_yard_layout in the database, saveYardLayout in the demo store). Pure: every function returns a new layout.
 */

/** Spacing in the map grid, the same as the v0.1.0 demo: nose-in bays 40 apart, side-on bays 62 apart. */
const ACROSS = 40
const ROW_GAP = 150
const DOWN = 62
const COLUMN_GAP = 80

export const MAX_ROWS = 20
export const MAX_BAYS = 40

export interface YardLayout {
  yardId: string
  name: string
  sections: Section[]
  slots: Slot[]
}

const code = (s: Section, row: number, bay: number) => (s.prefix === FENCE ? `${FENCE}-${bay + 1}` : `${s.prefix}${row + 1}-${bay + 1}`)

/** One bay of a section, by 0-based row and bay. Facing the gate: nose-in, across; facing left or right: side-on, down. */
function bayAt(s: Section, row: number, bay: number): Slot {
  const gate = s.facing === 'gate'
  return {
    yardId: s.yardId,
    code: code(s, row, bay),
    x: gate ? s.x + bay * ACROSS : s.x + row * COLUMN_GAP,
    y: gate ? s.y + row * ROW_GAP : s.y + bay * DOWN,
    vertical: gate,
    sectionId: s.id,
  }
}

export function sectionBays(s: Section): Slot[] {
  return Array.from({ length: s.rows * s.bays }, (_, i) => bayAt(s, Math.floor(i / s.bays), i % s.bays))
}

export function layoutOf(state: { yards: Yard[]; sections: Section[]; slots: Slot[] }, yardId: string): YardLayout {
  return {
    yardId,
    name: state.yards.find((y) => y.id === yardId)?.name ?? '',
    sections: state.sections.filter((s) => s.yardId === yardId),
    slots: state.slots.filter((s) => s.yardId === yardId),
  }
}

/**
 * Adds a section, or changes one and redraws its bays. A bay taken out on its own stays out (by its row and bay, so a new letter keeps the
 * gap too); bays a resize adds appear. Setting a section exactly as it already is puts every removed bay back ("Put back removed bays").
 */
export function setSection(layout: YardLayout, section: Section): YardLayout {
  const old = layout.sections.find((s) => s.id === section.id)
  const kept = new Set(layout.slots.map((b) => b.code))
  const at = (b: Slot) => `${place(b.code).row},${place(b.code).bay}`
  const unchanged = old !== undefined && JSON.stringify(old) === JSON.stringify(section)
  const gaps = new Set(old && !unchanged ? sectionBays(old).filter((b) => !kept.has(b.code)).map(at) : [])
  return {
    ...layout,
    sections: old ? layout.sections.map((s) => (s.id === section.id ? section : s)) : [...layout.sections, section],
    slots: [...layout.slots.filter((b) => b.sectionId !== section.id), ...sectionBays(section).filter((b) => !gaps.has(at(b)))],
  }
}

export function removeSection(layout: YardLayout, sectionId: string): YardLayout {
  return {
    ...layout,
    sections: layout.sections.filter((s) => s.id !== sectionId),
    slots: layout.slots.filter((b) => b.sectionId !== sectionId),
  }
}

export function removeBay(layout: YardLayout, bayCode: string): YardLayout {
  return { ...layout, slots: layout.slots.filter((b) => b.code !== bayCode) }
}

/** One more bay at the end of the section's last row. */
export function addBay(layout: YardLayout, sectionId: string): YardLayout {
  const section = layout.sections.find((s) => s.id === sectionId)
  if (!section) throw new Error(`Unknown section: ${sectionId}`)
  const taken = layout.slots.filter((b) => b.sectionId === sectionId).map((b) => place(b.code))
  const row = Math.max(0, ...taken.map((p) => p.row))
  const bay = Math.max(-1, ...taken.filter((p) => p.row === row).map((p) => p.bay)) + 1
  return { ...layout, slots: [...layout.slots, bayAt(section, row, bay)] }
}

/** The space a section's bays are drawn in (the map's spacing, not the stored one), from its rows and bays, ignoring single bays taken out. */
export function sectionRect(s: Section): Rect {
  const along = (s.bays - 1) * BAY_PITCH + BAY_SHORT
  const down = (s.rows - 1) * ROW_PITCH + BAY_LONG
  return s.facing === 'gate' ? { x: s.x, y: s.y, w: along, h: down } : { x: s.x, y: s.y, w: down, h: along }
}

/**
 * The spaces a section uses: its bays (with, for a nose-in block, its row tags to the left) and the strip above them for its name
 * (a side-on block's row tags sit under that name, so the strip covers them). A name drawn in full may reach past a narrow block.
 */
export function sectionAreas(s: Section): Rect[] {
  const r = sectionRect(s)
  const gate = s.facing === 'gate'
  const tagChars = s.prefix === FENCE ? 1 : 1 + String(s.rows).length
  const left = gate ? TAG_LEFT + tagChars * TAG_CHAR : 0
  const strip = (gate ? NAME_ABOVE_GATE : NAME_ABOVE_SIDE) + NAME_HEIGHT
  return [
    { x: r.x - left, y: r.y, w: r.w + left, h: r.h },
    { x: r.x, y: r.y - strip, w: Math.max(r.w, sectionLabel(s, r.w).length * NAME_CHAR), h: strip },
  ]
}

const crosses = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
const areasCross = (a: Rect[], b: Rect[]) => a.some((p) => b.some((q) => crosses(p, q)))

/** The ids of the first two sections whose drawn space (bays and labels) crosses, or null. Touching edges are fine. */
export function overlappingSections(layout: Pick<YardLayout, 'sections'>): [string, string] | null {
  const areas = layout.sections.map((s) => ({ id: s.id, areas: sectionAreas(s) }))
  for (let i = 0; i < areas.length; i++)
    for (let j = i + 1; j < areas.length; j++) if (areasCross(areas[i].areas, areas[j].areas)) return [areas[i].id, areas[j].id]
  return null
}

/** A car parked in this yard in a bay the layout no longer has, or undefined. Bays with cars can't be removed. */
export function strandedCar(layout: YardLayout, cars: Car[]): Car | undefined {
  const codes = new Set(layout.slots.map((b) => b.code))
  return cars.find((c) => c.yardId === layout.yardId && c.slot !== null && !codes.has(c.slot))
}

export const moveFirst = (car: Car): string => `Move ${car.rego} out of bay ${car.slot} first.`

/** The first thing stopping a save, in the editor's words, or null when the layout is good to save. */
export function layoutProblem(layout: YardLayout, cars: Car[]): string | null {
  if (!layout.name.trim()) return 'Give the yard a name.'
  for (const s of layout.sections) {
    if (!s.name.trim()) return 'Give every section a name.'
    if (!/^[A-Z]$/.test(s.prefix)) return 'A section letter is one capital letter, A to Z.'
    if (s.prefix === FENCE && s.rows !== 1) return `The fence (${FENCE}) is a single line of bays.`
    if (!(s.rows >= 1 && s.rows <= MAX_ROWS && s.bays >= 1 && s.bays <= MAX_BAYS))
      return `${s.name} needs 1 to ${MAX_ROWS} rows and 1 to ${MAX_BAYS} bays a row.`
  }
  const letters = layout.sections.map((s) => s.prefix)
  const twice = letters.find((p, i) => letters.indexOf(p) !== i)
  if (twice) return `Two sections use the letter ${twice}. Give each section its own letter.`
  const codes = new Set(layout.slots.map((b) => b.code))
  if (codes.size !== layout.slots.length) return 'Two bays have the same code.'
  if (overlappingSections(layout)) return 'Two sections overlap. Move one of them.'
  const stranded = strandedCar(layout, cars)
  if (stranded) return moveFirst(stranded)
  return null
}

const byKey = <T>(items: T[], key: (t: T) => string): T[] => [...items].sort((a, b) => key(a).localeCompare(key(b)))

/** A layout as the editor compares it for unsaved changes: name trimmed, sections and bays in a fixed order (a reload may return them in any order). */
function normalised(l: YardLayout): string {
  return JSON.stringify({ ...l, name: l.name.trim(), sections: byKey(l.sections, (s) => s.id), slots: byKey(l.slots, (b) => b.code) })
}

/** Whether two layouts are the same yard, ignoring the order of sections and bays and spaces round the name. */
export const sameLayout = (a: YardLayout, b: YardLayout): boolean => normalised(a) === normalised(b)
