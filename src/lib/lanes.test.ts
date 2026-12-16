import { describe, expect, it } from 'vitest'
import { STAFF } from '../data/seed.ts'
import { ADMIN, makeTask } from '../domain/fixtures.ts'
import type { Staff } from '../domain/types.ts'
import { MARKER, boardLanes, laneGroups, markerWord, personKind, daySegments, laneDay, laneLine } from './lanes.ts'

const off = (id: string): Staff[] => STAFF.map((s) => (s.id === id ? { ...s, shiftStatus: 'off' as const } : s))

describe('boardLanes', () => {
  it('has Any groomer first, then a lane per groomer who is around, then the same for mechanics', () => {
    expect(boardLanes(STAFF, []).map((l) => [l.name, l.kind])).toEqual([
      ['Any groomer', 'any'],
      ['Eyad', 'free'],
      ['Charlie', 'free'],
      ['Any mechanic', 'any'],
      ['Kiz', 'free'],
      ['Hemi', 'free'],
      ['Priya', 'free'],
    ])
  })

  it('hides an Off groomer with nothing to do, but keeps one holding a job', () => {
    expect(boardLanes(off('charlie'), []).map((l) => l.name)).toEqual(['Any groomer', 'Eyad', 'Any mechanic', 'Kiz', 'Hemi', 'Priya'])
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
    expect(boardLanes([...STAFF, ADMIN], [mid]).map((l) => l.name)).toEqual(['Any groomer', 'Eyad', 'Charlie', 'Any mechanic', 'Kiz', 'Hemi', 'Priya'])
  })
})

describe('the mechanics\' lanes (owner, 16 Dec 2026)', () => {
  const svc = (over: Parameters<typeof makeTask>[0]) => makeTask({ team: 'service', ...over })

  it('Any mechanic then a lane for each mechanic, after the groomers; no groomer lane gets a mechanics\' job', () => {
    const going = svc({ id: 'g', status: 'in_progress', assignedTo: 'kiz', startedAt: '2026-11-21T00:00:00Z' })
    const named = svc({ id: 'n', status: 'queued', assignedTo: 'hemi' })
    const waiting = svc({ id: 'w', status: 'queued', assignedTo: null })
    const lanes = boardLanes(STAFF, [going, named, waiting])
    expect(lanes.map((l) => l.name)).toEqual(['Any groomer', 'Eyad', 'Charlie', 'Any mechanic', 'Kiz', 'Hemi', 'Priya'])
    expect(lanes.find((l) => l.name === 'Kiz')).toMatchObject({ kind: 'busy', current: [going] })
    expect(lanes.find((l) => l.name === 'Hemi')?.queued).toEqual([named])
    expect(lanes.find((l) => l.team === 'service')).toMatchObject({ name: 'Any mechanic', kind: 'any', queued: [waiting] })
    expect(lanes.find((l) => l.name === 'Any groomer')?.queued).toEqual([])
  })

  it('says how many wait for any mechanic, and is left out when there is no mechanic and no job for one', () => {
    const lane = boardLanes(STAFF, [svc({ id: 'w', assignedTo: null })]).find((l) => l.team)!
    expect(laneLine(lane, laneDay(lane, 0))).toBe('1 waiting. The first free mechanic takes it.')
    expect(laneLine(lane, { done: 0, onTheGo: 0, waiting: 0 })).toBe('Nothing waiting for any mechanic.')
    expect(boardLanes(STAFF.filter((s) => s.role !== 'mechanic'), []).some((l) => l.team)).toBe(false)
  })
})

describe('the board groups', () => {
  it('splits the lanes under Groomers and Mechanics, the shared queue first in each', () => {
    const groups = laneGroups(boardLanes(STAFF, []))
    expect(groups.map((g) => [g.title, g.lanes.map((l) => l.name)])).toEqual([
      ['Groomers', ['Any groomer', 'Eyad', 'Charlie']],
      ['Mechanics', ['Any mechanic', 'Kiz', 'Hemi', 'Priya']],
    ])
  })

  it('leaves out the Mechanics heading when there is no mechanic lane', () => {
    expect(laneGroups(boardLanes(STAFF.filter((s) => s.role !== 'mechanic'), [])).map((g) => g.title)).toEqual(['Groomers'])
  })
})

describe("a groomer's day bar (Phase 32)", () => {
  const go = makeTask({ id: 'go', status: 'in_progress', assignedTo: 'eyad', startedAt: '2026-11-21T00:00:00Z' })
  const w1 = makeTask({ id: 'w1', status: 'queued', assignedTo: 'eyad' })
  const w2 = makeTask({ id: 'w2', status: 'queued', assignedTo: 'charlie' })
  const shared = makeTask({ id: 's', status: 'queued', assignedTo: null })
  const lanes = boardLanes(STAFF, [go, w1, w2, shared])
  const lane = (name: string) => lanes.find((l) => l.name === name)!

  it('counts done (given), on the go and waiting from the lane', () => {
    expect(laneDay(lane('Eyad'), 3)).toEqual({ done: 3, onTheGo: 1, waiting: 1 })
    expect(laneDay(lane('Charlie'), 0)).toEqual({ done: 0, onTheGo: 0, waiting: 1 })
    expect(laneDay(lane('Any groomer'), 0)).toEqual({ done: 0, onTheGo: 0, waiting: 1 })
  })

  it('says the day in words, leaving out what is zero', () => {
    expect(laneLine(lane('Eyad'), laneDay(lane('Eyad'), 3))).toBe('3 done, 1 on the go, 1 waiting')
    expect(laneLine(lane('Charlie'), { done: 3, onTheGo: 0, waiting: 2 })).toBe('3 done, 2 waiting')
    expect(laneLine(lane('Charlie'), { done: 0, onTheGo: 0, waiting: 0 })).toBe('Nothing yet today')
    expect(laneLine(lane('Any groomer'), laneDay(lane('Any groomer'), 0))).toBe('1 waiting. The first free groomer takes it.')
  })

  it('one segment per job: done first, then on the go, then waiting', () => {
    expect(daySegments({ done: 2, onTheGo: 1, waiting: 2 })).toEqual(['done', 'done', 'on_the_go', 'waiting', 'waiting'])
    expect(daySegments({ done: 0, onTheGo: 0, waiting: 0 })).toEqual([])
  })
})

describe('MARKER', () => {
  it('shows Busy in red (the owner\'s decision, always with the word); Free green, On a break amber, Off shift grey', () => {
    expect(MARKER.busy).toEqual({ dot: 'bg-alert', text: 'text-alert' })
    expect(MARKER.free.dot).toBe('bg-free')
    expect(MARKER.break.dot).toBe('bg-soon')
    expect(MARKER.off.dot).toBe('bg-ink-muted')
    expect(['busy', 'free', 'break', 'off'].map((k) => markerWord(k as 'busy'))).toEqual(['Busy', 'Free', 'On a break', 'Off shift'])
  })

  it('personKind: a job on the go wins, then off shift or turned off, then break, else free', () => {
    const s = (shiftStatus: Staff['shiftStatus'], active = true) => ({ ...STAFF[0], shiftStatus, active })
    expect(personKind(s('off'), true)).toBe('busy')
    expect(personKind(s('on_shift', false), false)).toBe('off')
    expect(personKind(s('off'), false)).toBe('off')
    expect(personKind(s('on_break'), false)).toBe('break')
    expect(personKind(s('on_shift'), false)).toBe('free')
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
    const any = lanes.find((l) => l.name === 'Any groomer')!
    expect(laneLine(any, laneDay(any, 0))).toBe('Nothing waiting for any groomer.')
    expect(lanes.find((l) => l.name === 'Eyad')?.queued.map((t) => t.id).sort()).toEqual(['now', 'today'])
  })

  it('shows it from its day, at yard midnight', () => {
    expect(boardLanes(STAFF, [later], new Date('2026-11-29T10:59:59Z')).find((l) => l.name === 'Any groomer')?.queued).toEqual([])
    expect(boardLanes(STAFF, [later], new Date('2026-11-29T11:00:00Z')).find((l) => l.name === 'Any groomer')?.queued).toEqual([later])
  })

  it('does not hold an Off groomer on the board for a booked job', () => {
    const booked = makeTask({ id: 'b', status: 'queued', assignedTo: 'charlie', scheduledFor: '2026-12-01' })
    expect(boardLanes(off('charlie'), [booked], NOW).map((l) => l.name)).toEqual(['Any groomer', 'Eyad', 'Any mechanic', 'Kiz', 'Hemi', 'Priya'])
  })
})

describe('paused jobs on the board (Phase 38)', () => {
  it("lead the person's queue and are counted apart from waiting ones", () => {
    const tasks = [
      makeTask({ id: 'go', status: 'in_progress', assignedTo: 'eyad' }),
      makeTask({ id: 'high', priority: 'high', assignedTo: 'eyad' }),
      makeTask({ id: 'p', assignedTo: 'eyad', startedAt: '2026-11-21T00:00:00Z', pausedAt: '2026-11-21T00:10:00Z' }),
    ]
    const lane = boardLanes(STAFF, tasks).find((l) => l.name === 'Eyad')!
    expect(lane.queued.map((t) => t.id)).toEqual(['p', 'high'])
    expect(laneLine(lane, laneDay(lane, 0))).toBe('1 on the go, 1 paused, 1 waiting')
    expect(daySegments(laneDay(lane, 0))).toEqual(['on_the_go', 'waiting', 'waiting'])
  })
})
