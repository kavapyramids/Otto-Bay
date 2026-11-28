import { describe, expect, it } from 'vitest'
import { STAFF } from '../data/seed.ts'
import { ADMIN, makeTask } from '../domain/fixtures.ts'
import type { ShiftStatus } from '../domain/types.ts'
import { bookedLabel, boardRows, lockQuestion, placeInUpNext, ROLE_NAME, updatedMessage } from './status.ts'

const crew = (eyad: ShiftStatus = 'on_shift', charlieStatus: ShiftStatus = 'on_shift') =>
  STAFF.map((s) => (s.id === 'eyad' ? { ...s, shiftStatus: eyad } : s.id === 'charlie' ? { ...s, shiftStatus: charlieStatus } : s))

describe('lockQuestion (asked before sending, for the groomer picked in "For")', () => {
  it('asks with the groomer\'s name when they are on a job, on a break or off, and not when they are free', () => {
    const busy = [makeTask({ status: 'in_progress' })]
    expect(lockQuestion(crew(), busy, 'eyad')).toBe("Eyad is on a job. Add this to Eyad's queue, or sort it yourself?")
    expect(lockQuestion(crew('on_break'), [], 'eyad')).toBe("Eyad is on a break. Add this to Eyad's queue, or sort it yourself?")
    expect(lockQuestion(crew('off'), [], 'eyad')).toBe("Eyad is off. Add this to Eyad's queue, or sort it yourself?")
    expect(lockQuestion(crew(), [makeTask()], 'eyad')).toBeNull()
  })

  it('does not ask for a job booked for a later day, but still asks for one booked for today', () => {
    const busy = [makeTask({ status: 'in_progress' })]
    const now = new Date('2026-12-01T00:00:00Z')
    expect(lockQuestion(crew(), busy, 'eyad', '2026-12-09', now)).toBeNull()
    expect(lockQuestion(crew(), busy, 'eyad', '2026-12-01', now)).toBe("Eyad is on a job. Add this to Eyad's queue, or sort it yourself?")
    expect(lockQuestion(crew(), busy, 'eyad', null, now)).not.toBeNull()
  })

  it("another groomer's job doesn't count, and Any groomer never asks", () => {
    const eyadBusy = [makeTask({ status: 'in_progress' })]
    expect(lockQuestion(crew(), eyadBusy, 'charlie')).toBeNull()
    expect(lockQuestion(crew('off', 'off'), eyadBusy, null)).toBeNull()
  })
})

describe('boardRows: one status row per groomer on the board', () => {
  it('on a job (rego, or the job type), free, or on a break; Off and hidden groomers are left out', () => {
    const tasks = [makeTask({ id: 'e', status: 'in_progress', rego: 'GBA202' })]
    expect(boardRows(crew(), tasks).map((r) => r.text)).toEqual(['Eyad: on GBA202', 'Charlie: free'])
    expect(boardRows(crew('on_shift', 'on_break'), [{ ...tasks[0], rego: null }]).map((r) => r.text)).toEqual(['Eyad: on Groom car', 'Charlie: on a break'])
    expect(boardRows(crew('off'), []).map((r) => r.text)).toEqual(['Charlie: free'])
    const hidden = crew().map((s) => (s.id === 'charlie' ? { ...s, active: false } : s))
    expect(boardRows(hidden, []).map((r) => r.text)).toEqual(['Eyad: free'])
  })

  it('a job in progress still shows on a break, with the task for the card', () => {
    const now = makeTask({ id: 'e', status: 'in_progress', rego: 'GBA202' })
    expect(boardRows(crew('on_break'), [now])[0]).toEqual({ id: 'eyad', kind: 'busy', text: 'Eyad: on GBA202', task: now })
  })
})

describe('updatedMessage (after editing a job)', () => {
  it("says where the job now sits in Eyad's queue", () => {
    expect(updatedMessage('Eyad', 0, false)).toBe("Updated. It's up now.")
    expect(updatedMessage('Eyad', 0, true)).toBe("Updated. It's next in Eyad's queue.")
    expect(updatedMessage('Eyad', 1, true)).toBe("Updated. It's now 2nd in Eyad's queue.")
    expect(updatedMessage('Eyad', 2, false)).toBe("Updated. It's now 3rd in Eyad's queue.")
    expect(updatedMessage('Eyad', 10, false)).toBe("Updated. It's now 11th in Eyad's queue.")
    expect(updatedMessage('Eyad', 20, false)).toBe("Updated. It's now 21st in Eyad's queue.")
  })
})

describe('placeInUpNext (where a job sits for its groomer)', () => {
  it('counts Any-groomer jobs ahead of the groomer\'s own, so the job is not "up now" behind one', () => {
    const tasks = [makeTask({ id: 'any', assignedTo: null }), makeTask({ id: 'mine' })]
    expect(placeInUpNext(tasks, STAFF, 'eyad', 'mine')).toBe(1)
    expect(placeInUpNext([makeTask({ id: 'mine' })], STAFF, 'eyad', 'mine')).toBe(0)
  })
})

describe('the KP admin on screen (Phase 13)', () => {
  it('is called Admin (KP)', () => {
    expect(ROLE_NAME.admin).toBe('Admin (KP)')
  })

  it('never gets a status row', () => {
    const tasks = [makeTask({ id: 'k', status: 'in_progress', assignedTo: 'karlos' })]
    expect(boardRows([...STAFF, ADMIN], tasks).map((r) => r.id)).toEqual(['eyad', 'charlie'])
  })
})

describe('booked jobs (Phase 14)', () => {
  const NOW = new Date('2026-11-28T20:00:00Z') // 29 Nov, 9am at the yard
  it('a future-day job has no place in Up next, and does not push others back', () => {
    const tasks = [makeTask({ id: 'later', assignedTo: null, scheduledFor: '2026-12-01' }), makeTask({ id: 'mine' })]
    expect(placeInUpNext(tasks, STAFF, 'eyad', 'later', NOW)).toBe(-1)
    expect(placeInUpNext(tasks, STAFF, 'eyad', 'mine', NOW)).toBe(0)
  })
  it('is in Up next from its day', () => {
    expect(placeInUpNext([makeTask({ id: 'j', scheduledFor: '2026-11-29' })], STAFF, 'eyad', 'j', NOW)).toBe(0)
  })
  it('has a plain label', () => {
    expect(bookedLabel('2026-12-01')).toBe('Booked for Tue 1 Dec')
  })
})
