import { describe, expect, it } from 'vitest'
import { STAFF } from '../data/seed.ts'
import { ADMIN, makeTask } from '../domain/fixtures.ts'
import type { Staff } from '../domain/types.ts'
import { MARKER, boardLanes, laneLine } from './lanes.ts'

const off = (id: string): Staff[] => STAFF.map((s) => (s.id === id ? { ...s, shiftStatus: 'off' as const } : s))

describe('boardLanes', () => {
  it('has a lane per groomer who is around, then Any groomer', () => {
    expect(boardLanes(STAFF, []).map((l) => [l.name, l.kind])).toEqual([
      ['Eyad', 'free'],
      ['Charlie', 'free'],
      ['Any groomer', 'any'],
    ])
  })

  it('hides an Off groomer with nothing to do, but keeps one holding a job', () => {
    expect(boardLanes(off('charlie'), []).map((l) => l.name)).toEqual(['Eyad', 'Any groomer'])
    const mid = makeTask({ id: 'a', status: 'in_progress', assignedTo: 'charlie', startedAt: '2026-11-21T00:00:00Z' })
    expect(boardLanes(off('charlie'), [mid]).find((l) => l.name === 'Charlie')).toMatchObject({ kind: 'busy', current: [mid] })
    const waiting = makeTask({ id: 'b', status: 'queued', assignedTo: 'charlie' })
    expect(boardLanes(off('charlie'), [waiting]).find((l) => l.name === 'Charlie')).toMatchObject({ kind: 'off', queued: [waiting] })
  })

  it("puts shared jobs in Any groomer and each groomer's own in their lane", () => {
    const shared = makeTask({ id: 's', status: 'queued', assignedTo: null })
    const own = makeTask({ id: 'o', status: 'queued', assignedTo: 'eyad' })
    const lanes = boardLanes(STAFF, [shared, own])
    expect(lanes.find((l) => l.name === 'Any groomer')?.queued).toEqual([shared])
    expect(lanes.find((l) => l.name === 'Eyad')?.queued).toEqual([own])
  })

  it('never gives the KP admin a lane, even with a job in progress (Phase 13)', () => {
    const mid = makeTask({ id: 'k', status: 'in_progress', assignedTo: 'karlos', startedAt: '2026-11-21T00:00:00Z' })
    expect(boardLanes([...STAFF, ADMIN], [mid]).map((l) => l.name)).toEqual(['Eyad', 'Charlie', 'Any groomer'])
  })
})

describe('MARKER', () => {
  it('shows Busy in the brand teal: being on a job is normal, so it never uses the alert red', () => {
    expect(MARKER.busy).toEqual({ dot: 'bg-brand', text: 'text-brand-text' })
  })
})

describe('booked jobs on the board (Phase 14)', () => {
  const NOW = new Date('2026-11-28T20:00:00Z') // 29 Nov, 9am at the yard
  const later = makeTask({ id: 'later', status: 'queued', assignedTo: null, scheduledFor: '2026-11-30' })
  const today = makeTask({ id: 'today', status: 'queued', assignedTo: 'eyad', scheduledFor: '2026-11-29' })
  const now = makeTask({ id: 'now', status: 'queued', assignedTo: 'eyad', scheduledFor: null })

  it('leaves a future-day job out of every lane, and counts only live ones', () => {
    const lanes = boardLanes(STAFF, [later, today, now], NOW)
    expect(lanes.find((l) => l.name === 'Any groomer')?.queued).toEqual([])
    expect(laneLine(lanes.find((l) => l.name === 'Any groomer')!, 0, null)).toBe('Nothing waiting for any groomer.')
    expect(lanes.find((l) => l.name === 'Eyad')?.queued.map((t) => t.id).sort()).toEqual(['now', 'today'])
  })

  it('shows it from its day, at yard midnight', () => {
    expect(boardLanes(STAFF, [later], new Date('2026-11-29T10:59:59Z')).at(-1)?.queued).toEqual([])
    expect(boardLanes(STAFF, [later], new Date('2026-11-29T11:00:00Z')).at(-1)?.queued).toEqual([later])
  })

  it('does not hold an Off groomer on the board for a booked job', () => {
    const booked = makeTask({ id: 'b', status: 'queued', assignedTo: 'charlie', scheduledFor: '2026-12-01' })
    expect(boardLanes(off('charlie'), [booked], NOW).map((l) => l.name)).toEqual(['Eyad', 'Any groomer'])
  })
})
