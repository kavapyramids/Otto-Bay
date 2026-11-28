import { describe, expect, it } from 'vitest'
import { STAFF } from '../data/seed.ts'
import { ADMIN, makeTask } from '../domain/fixtures.ts'
import type { Staff } from '../domain/types.ts'
import { MARKER, boardLanes } from './lanes.ts'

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
