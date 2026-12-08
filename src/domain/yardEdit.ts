import type { Facing, Section } from './types.ts'
import { drawLayout, BAY_PITCH } from '../lib/mapDraw.ts'
import { FENCE, MAX_BAYS, MAX_ROWS, overlappingSections, sectionBays, sectionRect, setSection, type YardLayout } from './yards.ts'

/** What the layout editor does to a draft layout (Phase 25). Pure: each function returns a new layout, or null when the change is not allowed. */

/** An arrow moves a section by one bay. */
export const MOVE_STEP = BAY_PITCH
export type Direction = 'left' | 'right' | 'up' | 'down'
const DELTA: Record<Direction, [number, number]> = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }

/** Letters offered for a new section; L is left out because it means the fence (one line of L-1, L-2 bays). */
const NEW_LETTERS = 'ABCDEFGHIJKMNOPQRSTUVWXYZ'
const NEW_NAME_SPACE = 40

/** Where every bay is drawn, measured from the top left of the drawing, so a move that only shifts the whole yard counts as no change. */
function look(layout: YardLayout): string {
  const { bays, bounds } = drawLayout(layout.slots, layout.sections)
  return bays.map((b) => `${b.slot.code}:${Math.round((b.x - bounds.x) * 10)},${Math.round((b.y - bounds.y) * 10)}`).join(' ')
}

/** The layout with a section moved one bay, or null if that would overlap another section or leave the drawing exactly as it was. */
export function moveSection(layout: YardLayout, sectionId: string, dir: Direction): YardLayout | null {
  const s = layout.sections.find((x) => x.id === sectionId)
  if (!s) return null
  const [dx, dy] = DELTA[dir]
  const next = setSection(layout, { ...s, x: s.x + dx * MOVE_STEP, y: s.y + dy * MOVE_STEP })
  if (overlappingSections(next) || look(next) === look(layout)) return null
  return next
}

/** One more or one fewer row or bay in each row, or null at the limit (the fence is one row). */
export function stepSection(layout: YardLayout, sectionId: string, field: 'rows' | 'bays', delta: 1 | -1): YardLayout | null {
  const s = layout.sections.find((x) => x.id === sectionId)
  if (!s) return null
  const value = s[field] + delta
  const max = field === 'bays' ? MAX_BAYS : s.prefix === FENCE ? 1 : MAX_ROWS
  if (value < 1 || value > max) return null
  return setSection(layout, { ...s, [field]: value })
}

export function nextLetter(layout: Pick<YardLayout, 'sections'>): string {
  const used = new Set(layout.sections.map((s) => s.prefix))
  return [...NEW_LETTERS].find((p) => !used.has(p)) ?? 'A'
}

/** A new one-row section under everything else, so it overlaps nothing. */
export function newSection(layout: YardLayout, id: string): Section {
  const bottom = Math.max(-NEW_NAME_SPACE + 30, ...layout.sections.map((s) => sectionRect(s).y + sectionRect(s).h))
  return { id, yardId: layout.yardId, name: 'New section', prefix: nextLetter(layout), rows: 1, bays: 4, facing: 'gate', x: 14, y: bottom + NEW_NAME_SPACE }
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
