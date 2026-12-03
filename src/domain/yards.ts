import type { Car, Section, Slot, Yard } from './types.ts'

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

/** The fence letter: a single line of bays numbered L-1, L-2 (the v0.1.0 scheme). Other letters number rows: M1-2. */
export const FENCE = 'L'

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
 * Adds a section, or changes one and redraws its bays (single bays added or removed in it come back as the section says).
 * Other sections' bays are left alone.
 */
export function setSection(layout: YardLayout, section: Section): YardLayout {
  const exists = layout.sections.some((s) => s.id === section.id)
  return {
    ...layout,
    sections: exists ? layout.sections.map((s) => (s.id === section.id ? section : s)) : [...layout.sections, section],
    slots: [...layout.slots.filter((b) => b.sectionId !== section.id), ...sectionBays(section)],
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

/** A row and bay number back out of a code: M2-3 is row 1, bay 2 (0-based); L-4 is row 0, bay 3. */
export function place(bayCode: string): { row: number; bay: number } {
  const [row, bay] = bayCode.split('-')
  return { row: row.length > 1 ? Number(row.slice(1)) - 1 : 0, bay: Number(bay) - 1 }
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
  const stranded = strandedCar(layout, cars)
  if (stranded) return moveFirst(stranded)
  return null
}
