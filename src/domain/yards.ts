import { BAY_LONG, BAY_PITCH, BAY_SHORT, NAME_ABOVE_GATE, NAME_ABOVE_SIDE, NAME_CHAR, NAME_HEIGHT, ROW_PITCH, sectionLabel, TAG_CHAR, TAG_LEFT, type Rect } from '../lib/mapDraw.ts'
import { FENCE, place } from './bayCode.ts'
import { BLOCK_KINDS, MAX_BLOCK_NAME, MAX_BLOCKS, MIN_BLOCK, TOO_MANY_BLOCKS } from './blocks.ts'
import type { Car, Section, Slot, Yard, YardBlock } from './types.ts'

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
  /** The saved version this layout was read from (Phase 38); save_yard_layout refuses when it is no longer the newest. */
  version?: number
  yardId: string
  name: string
  sections: Section[]
  slots: Slot[]
  /** Required: a save replaces the yard's blocks with these, so a layout that never read them must not pass for one with none. */
  blocks: YardBlock[]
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

export function layoutOf(state: { yards: Yard[]; sections: Section[]; slots: Slot[]; blocks: YardBlock[] }, yardId: string): YardLayout {
  const yard = state.yards.find((y) => y.id === yardId)
  return {
    yardId,
    name: yard?.name ?? '',
    ...(yard?.version !== undefined && { version: yard.version }),
    sections: state.sections.filter((s) => s.yardId === yardId),
    slots: state.slots.filter((s) => s.yardId === yardId),
    blocks: state.blocks.filter((b) => b.yardId === yardId),
  }
}

/**
 * Adds a section, or changes one and redraws its bays. A bay taken out on its own stays out, and a bay's name stays with it (both by its
 * row and bay, so a new letter keeps them too); bays a resize adds appear, without names.
 */
export function setSection(layout: YardLayout, section: Section): YardLayout {
  const old = layout.sections.find((s) => s.id === section.id)
  const kept = new Set(layout.slots.map((b) => b.code))
  const at = (b: Slot) => `${place(b.code).row},${place(b.code).bay}`
  const gaps = new Set(old ? sectionBays(old).filter((b) => !kept.has(b.code)).map(at) : [])
  const names = new Map(layout.slots.filter((b) => b.sectionId === section.id && b.name).map((b) => [at(b), b.name]))
  const redrawn = sectionBays(section)
    .filter((b) => !gaps.has(at(b)))
    .map((b) => (names.has(at(b)) ? { ...b, name: names.get(at(b)) } : b))
  return {
    ...layout,
    sections: old ? layout.sections.map((s) => (s.id === section.id ? section : s)) : [...layout.sections, section],
    slots: [...layout.slots.filter((b) => b.sectionId !== section.id), ...redrawn],
  }
}

export const MAX_BAY_NAME = 10

/** A bay name as it is saved: NFKC, spaces (only spaces, like the database's trim) taken off the ends, and empty is no name. */
export function cleanBayName(name: string | undefined): string | undefined {
  return (name ?? '').normalize('NFKC').replace(/^ +| +$/g, '') || undefined
}

/** The layout with one bay's name set as typed (the saved form is cleanBayName); empty takes the name off. */
export function setBayName(layout: YardLayout, bayCode: string, name: string): YardLayout {
  return { ...layout, slots: layout.slots.map((b) => (b.code === bayCode ? { ...b, name: name || undefined } : b)) }
}

// The Maori macron vowels, upper and lower case, are letters too (Karlos, 8 Dec 2026). One character each after NFKC.
const NAME_CHARS = /^[A-Za-z0-9 \u0100\u0112\u012A\u014C\u016A\u0101\u0113\u012B\u014D\u016B-]+$/
const NAME_LETTER = /[A-Za-z\u0100\u0112\u012A\u014C\u016A\u0101\u0113\u012B\u014D\u016B]/

/**
 * The first bay-name problem in a yard's bays, in the words and order save_yard_layout uses, or null. Letters A to Z, the macron vowels,
 * numbers, spaces and hyphens only, so no control, invisible or look-alike characters (a Cyrillic M can't pass for the code M1-2).
 * Case is ignored when names are compared (toLowerCase takes each upper macron vowel to its lower one, as the database's translate does).
 */
export function bayNameProblem(slots: Slot[]): string | null {
  const named = slots.flatMap((b) => {
    const name = cleanBayName(b.name)
    return name ? [{ code: b.code, name }] : []
  })
  if (named.some((b) => b.name.length > MAX_BAY_NAME)) return `A bay name can be at most ${MAX_BAY_NAME} characters.`
  if (named.some((b) => !NAME_CHARS.test(b.name))) return 'Bay names can only have letters, numbers, spaces and hyphens.'
  // The map draws a name in place of the code, so a bay named "3" would read as bay 3.
  if (named.some((b) => !NAME_LETTER.test(b.name))) return 'A bay name needs at least one letter.'
  // Quotes the same bay as the database: the lowest code that has a later bay with its name.
  const byCode = [...named].sort((a, b) => (a.code < b.code ? -1 : 1))
  const dup = byCode.find((b, i) => byCode.slice(i + 1).some((o) => o.name.toLowerCase() === b.name.toLowerCase()))
  if (dup) return `Another bay in this yard is already called ${dup.name}.`
  for (const b of named) {
    const other = slots.find((o) => o.code !== b.code && o.code.toLowerCase() === b.name.toLowerCase())
    if (other) return `Another bay in this yard has the code ${other.code}. Pick another name.`
  }
  if (named.some((b) => b.name.toLowerCase() !== b.code.toLowerCase() && looksLikeCode(b.name))) return 'That name looks like a bay code. Pick another name.'
  return null
}

/** The database keeps every place on the map within this far of 0. */
export const LIMIT = 10000
const BAD_LAYOUT = 'That layout is not valid.'

/** The first problem in a yard's blocks, in the words and order save_yard_layout uses, or null. Blocks may overlap anything. */
export function blocksProblem(blocks: YardBlock[]): string | null {
  const seen = new Set<string>()
  for (const b of blocks) {
    if (!BLOCK_KINDS.includes(b.kind) || ![b.x, b.y, b.w, b.h].every(Number.isInteger)) return BAD_LAYOUT
    if (b.w < MIN_BLOCK || b.h < MIN_BLOCK) return 'A block is too small.'
    if (b.x < -LIMIT || b.y < -LIMIT || b.x + b.w > LIMIT || b.y + b.h > LIMIT) return 'A block is too far out.'
    const name = cleanBayName(b.name)
    if (name && name.length > MAX_BLOCK_NAME) return `A block name can be at most ${MAX_BLOCK_NAME} characters.`
    if (name && !NAME_CHARS.test(name)) return 'Block names can only have letters, numbers, spaces and hyphens.'
    if (seen.has(b.id)) return BAD_LAYOUT
    seen.add(b.id)
  }
  return null
}

/**
 * A bay code is one section letter (always exactly one, A to Z), up to two row digits, a hyphen and one or two bay digits: M1-2, M12-34, L-3.
 * A name shaped like one, with I, i and l read as 1, O and o as 0, a macron vowel as its plain vowel, and spaces round the hyphen, would read
 * as a bay on the map (Ml-2, M1 - 2). A word of two or more letters before the number (Front-1) can't be a code. As save_yard_layout and
 * the slots_name_not_code_like rule.
 */
const CODE_LIKE = /^[a-z] *[0-9ilo]{0,2} *- *[0-9ilo]{1,2}$/
const looksLikeCode = (name: string) => CODE_LIKE.test(name.normalize('NFD').replace(/\u0304/g, '').toLowerCase())

/** Controls (C0, DEL, C1), zero-width and direction marks, word joiners and the byte-order mark: as save_yard_layout. */
// eslint-disable-next-line no-control-regex -- matching control characters is the point
const HIDDEN = /[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/
const hasHidden = (name: string) => HIDDEN.test(name.normalize('NFKC'))
const HIDDEN_WORDS = "Names can't have hidden characters."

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
  if (layout.blocks.length > MAX_BLOCKS) return TOO_MANY_BLOCKS
  if (!layout.name.trim()) return 'Give the yard a name.'
  if (hasHidden(layout.name)) return HIDDEN_WORDS
  for (const s of layout.sections) {
    if (!s.name.trim()) return 'Give every section a name.'
    if (hasHidden(s.name)) return HIDDEN_WORDS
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
  const nameProblem = bayNameProblem(layout.slots)
  if (nameProblem) return nameProblem
  const stranded = strandedCar(layout, cars)
  if (stranded) return moveFirst(stranded)
  return blocksProblem(layout.blocks)
}

const byKey = <T>(items: T[], key: (t: T) => string): T[] => [...items].sort((a, b) => key(a).localeCompare(key(b)))

/** A layout as the editor compares it for unsaved changes: names cleaned, sections, bays and blocks in a fixed order (a reload may return them in any order). */
function normalised(l: YardLayout): string {
  const slots = l.slots.map((b) => ({ ...b, name: cleanBayName(b.name) }))
  const blocks = byKey(l.blocks, (b) => b.id).map((b) => [b.id, b.kind, cleanBayName(b.name), b.x, b.y, b.w, b.h])
  return JSON.stringify({ ...l, version: undefined, name: l.name.trim(), sections: byKey(l.sections, (s) => s.id), slots: byKey(slots, (b) => b.code), blocks })
}

/** Whether two layouts are the same yard, ignoring the saved version, the order of sections, bays and blocks, and spaces round the name. */
export const sameLayout = (a: YardLayout, b: YardLayout): boolean => normalised(a) === normalised(b)
