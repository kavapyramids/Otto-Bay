import type { Car, Facing, Section } from './types.ts'
import { drawLayout, BAY_PITCH, ROW_PITCH, SECTION_GAP } from '../lib/mapDraw.ts'
import { FENCE, MAX_BAYS, MAX_ROWS, moveFirst, overlappingSections, sectionBays, sectionRect, setSection, strandedCar, type YardLayout } from './yards.ts'

/**
 * What the layout editor does to a draft layout (Phases 25 and 28). Pure: each function returns a new layout (or an Edit), never
 * changing the one it was given.
 *
 * The spacing rule, the same for a drag, a handle, the keyboard and Save (layoutProblem): a section's areas (its bays, its row tags and
 * the strip its name sits in, see sectionAreas) may not cross another section's. Touching is fine.
 */

/** A drag snaps to one bay, and an arrow key moves a section one bay. */
export const MOVE_STEP = BAY_PITCH
/** The database keeps a section's x and y within this far of 0 (yard_layouts migration). */
export const LIMIT = 10000
/** Letters offered for a new section; L is left out because it means the fence (one line of L-1, L-2 bays). */
const NEW_LETTERS = 'ABCDEFGHIJKMNOPQRSTUVWXYZ'

/** A changed layout, and why it can't be kept (null when it can). `rego` is the car in the way, so the words can link to it. */
export interface Edit {
  layout: YardLayout
  problem: string | null
  rego?: string
}

/** What a pointer has hold of: a whole section, or one of its two size handles (x: the right edge, y: the bottom). */
export type Axis = 'x' | 'y'
export type Grab = { kind: 'move'; id: string } | { kind: 'resize'; id: string; axis: Axis }

/**
 * The layout as the map draws it: every gap the map would close up (wider than SECTION_GAP) is closed in the stored layout too, so
 * the editor can draw it exactly as stored. Bay codes, names and removed bays stay as they are. The same layout comes back when there
 * is nothing to close, and also when closing up would make two sections' areas overlap (overlappingSections: bays, row tags or name strip; ponytail: that yard keeps its gap, as the map already draws it).
 */
export function settle(layout: YardLayout): YardLayout {
  const moved = new Map(drawLayout(layout.slots, layout.sections).blocks.map((b) => [b.key, b.moved]))
  if ([...moved.values()].every((m) => m.x === 0 && m.y === 0)) return layout
  const by = (key: string) => moved.get(key) ?? { x: 0, y: 0 }
  const settled: YardLayout = {
    ...layout,
    sections: layout.sections.map((s) => ({ ...s, x: s.x + by(s.id).x, y: s.y + by(s.id).y })),
    slots: layout.slots.map((b) => {
      const m = by(b.sectionId ?? b.code)
      return { ...b, x: b.x + m.x, y: b.y + m.y }
    }),
  }
  return overlappingSections(settled) && !overlappingSections(layout) ? layout : settled
}

/** A drag distance (map units) to whole bays. */
export const snap = (d: number): number => Math.round(d / MOVE_STEP) * MOVE_STEP || 0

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

/** What a pointer drag of dx, dy map units does: a move in whole bays, or a resize in whole bays or rows. */
export function dragEdit(layout: YardLayout, cars: Car[], grab: Grab, dx: number, dy: number): Edit | null {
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

/** A new one-row section one gap under everything else (no wider, so Save never closes it up), so it overlaps nothing. */
export function newSection(layout: YardLayout, id: string): Section {
  const bottom = Math.max(30 - SECTION_GAP, ...layout.sections.map((s) => sectionRect(s).y + sectionRect(s).h))
  return { id, yardId: layout.yardId, name: 'New section', prefix: nextLetter(layout), rows: 1, bays: 4, facing: 'gate', x: 14, y: bottom + SECTION_GAP }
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
