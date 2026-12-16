import { place } from './bayCode.ts'
import { cleanBayName, type YardLayout } from './yards.ts'
import { KIND_WORDS } from './blocks.ts'
import type { Section, YardBlock } from './types.ts'

/**
 * The quiet layout history (Phase 28, Karlos 8 Dec 2026): each layout save that changed something keeps the yard as it was and
 * as it became. The database makes these snapshots from its own tables (private.yard_snapshot, same shape); the demo store
 * makes them with layoutSnapshot. Every staff role reads them (yard_layout_history); layoutChangeLines says what changed.
 */
export interface SectionSnapshot {
  id: string
  name: string
  letter: string
  rows: number
  perRow: number
  facing: Section['facing']
  x: number
  y: number
}

export interface BlockSnapshot extends Omit<YardBlock, 'yardId' | 'name'> {
  name: string | null
}

export interface LayoutSnapshot {
  /** The yard's name. */
  yard: string
  /** By id. */
  sections: SectionSnapshot[]
  /** Every bay's code, with its name or null. */
  bays: Record<string, string | null>
  /** By id (Phase 37). An entry from before blocks has no list, which means none. */
  blocks?: BlockSnapshot[]
}

/** One entry: who saved (the admin is "Office" to everyone but an admin, as everywhere), when, which yard, before and after. */
export interface LayoutChange {
  id: number
  at: string
  who: string
  yardId: string
  before: LayoutSnapshot
  after: LayoutSnapshot
}

/** Entries per page of the layout history (the database gives 20 by default, at most 50). */
export const LAYOUT_HISTORY_PAGE = 20

/** A layout as private.yard_snapshot keeps it: sections and blocks by id, bays by code, names as saved. */
export function layoutSnapshot(layout: YardLayout): LayoutSnapshot {
  const sections = [...layout.sections]
    .sort((a, b) => (a.id < b.id ? -1 : 1))
    .map((s) => ({ id: s.id, name: s.name.trim(), letter: s.prefix, rows: s.rows, perRow: s.bays, facing: s.facing, x: s.x, y: s.y }))
  const bays = Object.fromEntries([...layout.slots].sort((a, b) => (a.code < b.code ? -1 : 1)).map((b) => [b.code, cleanBayName(b.name) ?? null]))
  const blocks = [...layout.blocks]
    .sort((a, b) => (a.id < b.id ? -1 : 1))
    .map((b) => ({ id: b.id, kind: b.kind, name: cleanBayName(b.name) ?? null, x: b.x, y: b.y, w: b.w, h: b.h }))
  return { yard: layout.name.trim(), sections, bays, blocks }
}

/** Whether two snapshots are the same yard, whatever order their sections, bays and blocks are in. */
export const sameSnapshot = (a: LayoutSnapshot, b: LayoutSnapshot): boolean => {
  const key = (s: LayoutSnapshot) =>
    JSON.stringify({ ...s, sections: [...s.sections].sort((x, y) => (x.id < y.id ? -1 : 1)), bays: Object.entries(s.bays).sort(([x], [y]) => (x < y ? -1 : 1)),
      blocks: [...(s.blocks ?? [])].sort((x, y) => (x.id < y.id ? -1 : 1)).map((b) => [b.id, b.kind, b.name, b.x, b.y, b.w, b.h]) })
  return key(a) === key(b)
}

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`
const size = (s: SectionSnapshot) => `${count(s.rows, 'row')} of ${count(s.perRow, 'bay')}`
const FACING: Record<SectionSnapshot['facing'], string> = { gate: 'the gate', left: 'left', right: 'right' }

/** "the road Drive", or "a road" when it has no name. */
const blockWords = (b: BlockSnapshot) => (b.name ? `the ${KIND_WORDS[b.kind].toLowerCase()} ${b.name}` : `a ${KIND_WORDS[b.kind].toLowerCase()}`)

/** What changed in the blocks: added, named, resized, moved, then removed. */
function blockLines(before: BlockSnapshot[], after: BlockSnapshot[]): string[] {
  const lines: string[] = []
  const old = new Map(before.map((b) => [b.id, b]))
  for (const b of after) {
    const o = old.get(b.id)
    if (!o) {
      lines.push(`Added ${blockWords(b)}.`)
      continue
    }
    const kind = KIND_WORDS[b.kind].toLowerCase()
    if (o.name !== b.name) lines.push(!o.name ? `Named a ${kind} ${b.name}.` : !b.name ? `Took the name ${o.name} off a ${kind}.` : `Renamed the ${kind} ${o.name} to ${b.name}.`)
    if (o.w !== b.w || o.h !== b.h) lines.push(`Changed the size of ${blockWords(b)}.`)
    if (o.x !== b.x || o.y !== b.y) lines.push(`Moved ${blockWords(b)}.`)
  }
  const kept = new Set(after.map((b) => b.id))
  return [...lines, ...before.filter((o) => !kept.has(o.id)).map((o) => `Removed ${blockWords(o)}.`)]
}

/** A section's bays in a snapshot, by place ("row,bay") to code, in row then bay order. */
function baysOf(snapshot: LayoutSnapshot, s: SectionSnapshot): Map<string, string> {
  const codes = Object.keys(snapshot.bays).filter((code) => code[0] === s.letter).map((code) => ({ code, ...place(code) }))
  codes.sort((a, b) => a.row - b.row || a.bay - b.bay)
  return new Map(codes.map((c) => [`${c.row},${c.bay}`, c.code]))
}

/** Whether a place is inside a section's rows and bays. */
const inside = (s: SectionSnapshot, at: string) => {
  const [row, bay] = at.split(',').map(Number)
  return row < s.rows && bay < s.perRow
}

/**
 * What changed between two snapshots of one yard, as short lines: the yard's name, then each section (added, renamed, new
 * letter, resized, turned, moved, bays removed, put back or added on the end), then removed sections, then blocks, then bay names. Bays are matched by
 * section and place, so a section's new letter is not read as every bay renamed. At most `max` lines; past that, the last
 * one says how many more. A difference with no words (a bay outside any section) is "Changed the layout."
 */
export function layoutChangeLines(before: LayoutSnapshot, after: LayoutSnapshot, max = 6): string[] {
  const lines: string[] = []
  const names: string[] = []
  if (before.yard !== after.yard) lines.push(`Renamed the yard to ${after.yard}.`)
  const old = new Map(before.sections.map((s) => [s.id, s]))
  for (const s of after.sections) {
    const o = old.get(s.id)
    if (!o) {
      lines.push(`Added ${s.name}, ${size(s)}.`)
      continue
    }
    if (o.name !== s.name) lines.push(`Renamed ${o.name} to ${s.name}.`)
    if (o.letter !== s.letter) lines.push(`${s.name} now uses the letter ${s.letter}.`)
    if (o.rows !== s.rows || o.perRow !== s.perRow) lines.push(`${s.name} is now ${size(s)}.`)
    if (o.facing !== s.facing) lines.push(`Turned ${s.name} to face ${FACING[s.facing]}.`)
    if (o.x !== s.x || o.y !== s.y) lines.push(`Moved ${s.name}.`)
    // A resize alone removes or adds nothing on its own: bays it drops or draws are the resize line's news.
    const was = baysOf(before, o)
    const now = baysOf(after, s)
    const removed = [...was.keys()].filter((at) => !now.has(at) && !(inside(o, at) && !inside(s, at))).length
    const added = [...now.keys()].filter((at) => !was.has(at) && !(inside(s, at) && !inside(o, at)))
    const back = added.filter((at) => inside(o, at)).length
    if (removed) lines.push(`Removed ${count(removed, 'bay')} from ${s.name}.`)
    if (back) lines.push(`Put back ${count(back, 'bay')} in ${s.name}.`)
    // One more bay at the end of a row (addBay) sits past the section's rows and bays.
    if (added.length > back) lines.push(`Added ${count(added.length - back, 'bay')} to ${s.name}.`)
    for (const [at, code] of now) {
      const oldCode = was.get(at)
      if (!oldCode) continue
      const from = before.bays[oldCode] ?? null
      const to = after.bays[code] ?? null
      if (from === to) continue
      names.push(!from ? `Named bay ${code} ${to}.` : !to ? `Took the name ${from} off bay ${code}.` : `Renamed bay ${code} from ${from} to ${to}.`)
    }
  }
  const kept = new Set(after.sections.map((s) => s.id))
  for (const o of before.sections) if (!kept.has(o.id)) lines.push(`Removed ${o.name}.`)
  const all = [...lines, ...blockLines(before.blocks ?? [], after.blocks ?? []), ...names]
  if (all.length === 0) return ['Changed the layout.']
  return all.length > max ? [...all.slice(0, max - 1), `and ${all.length - (max - 1)} more changes.`] : all
}
