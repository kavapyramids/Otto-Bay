import { format } from 'date-fns'
import { describe, expect, it } from 'vitest'
import { alertFor, entryId, nzTime, type AlertEntry, type AlertInput } from '../../supabase/functions/_shared/alertRules.ts'
import { STAFF } from '../data/seed.ts'
import { makeTask } from './fixtures.ts'
import type { Task } from './types.ts'

const NOW = new Date('2026-11-23T20:00:00Z') // 9:00 am, 24 Nov, at the yard (NZDT, UTC+13)
const entry = (staffId: string, action: string, taskId = 'g1', note: string | null = null): AlertEntry => ({
  at: '2026-11-23T20:00:00.123+00:00',
  staffId,
  action,
  taskId,
  note,
})
const job = makeTask({ id: 'g1', rego: 'GBA202', createdBy: 'rosie' })
const input = (tasks: Task[], over: Partial<AlertInput> = {}): AlertInput => ({ tasks, staff: STAFF, topBefore: false, now: NOW, ...over })

/** Who hears what about one entry, as { staffId: text }. */
function heard(e: AlertEntry, i: AlertInput, staff = STAFF): Record<string, string> {
  return Object.fromEntries(staff.flatMap((s) => {
    const a = alertFor(s, e, i)
    return a ? [[s.id, a.text]] : []
  }))
}

describe('nzTime: alert times are always NZ time, printed like date-fns h:mm aaa', () => {
  it('prints the yard time, whatever the clock of the machine', () => {
    expect(nzTime('2026-11-24T01:30:00Z', NOW)).toBe('2:30 pm')
    expect(nzTime('2026-11-23T23:00:00Z', NOW)).toBe('12:00 pm')
    expect(nzTime('2026-11-23T20:05:00Z', NOW)).toBe('9:05 am')
  })

  it('says tomorrow when the NZ date is tomorrow, including just after midnight', () => {
    expect(nzTime('2026-11-24T11:00:00Z', NOW)).toBe('12:00 am tomorrow')
    expect(nzTime('2026-11-24T11:30:00Z', NOW)).toBe('12:30 am tomorrow')
    expect(nzTime('2026-11-25T11:30:00Z', NOW)).toBe('12:30 am')
    // Across a month end: 30 Nov to 1 Dec at the yard.
    expect(nzTime('2026-11-30T20:00:00Z', new Date('2026-11-29T20:00:00Z'))).toBe('9:00 am tomorrow')
  })

  it('matches date-fns on the yard clock for every half hour of a day (the tests run in NZ time)', () => {
    for (let i = 0; i < 48; i++) {
      const due = new Date(NOW.getTime() + i * 30 * 60_000)
      expect(nzTime(due.toISOString(), NOW).replace(' tomorrow', '')).toBe(format(due, 'h:mm aaa'))
    }
  })
})

describe('alertFor: one rule for the in-app banners and the pushes', () => {
  it('a new job goes to the groomer only, with the NZ time and a sound', () => {
    const timed = { ...job, startBy: '2026-11-24T01:30:00Z' }
    expect(heard(entry('rosie', 'created'), input([timed]))).toEqual({ eyad: 'New job from Rosie: Groom car GBA202, start by 2:30 pm' })
    expect(alertFor(STAFF.find((s) => s.id === 'eyad')!, entry('rosie', 'created'), input([timed]))?.sound).toBe(true)
  })

  it('started and finished go to the asker only, without a sound', () => {
    expect(heard(entry('eyad', 'started'), input([{ ...job, status: 'in_progress' }]))).toEqual({ rosie: 'Eyad started Groom car GBA202' })
    const done = input([{ ...job, status: 'done' }])
    expect(heard(entry('eyad', 'finished'), done)).toEqual({ rosie: 'Eyad finished Groom car GBA202' })
    expect(alertFor(STAFF.find((s) => s.id === 'rosie')!, entry('eyad', 'finished'), done)?.sound).toBe(false)
  })

  it('a flagged job goes to the asker, Tracy and RJ', () => {
    const flagged = input([{ ...job, status: 'done', flagged: true, finishNote: 'Flat tyre' }])
    const text = 'Eyad flagged GBA202: Flat tyre'
    expect(heard(entry('eyad', 'finished'), flagged)).toEqual({ rosie: text, tracy: text, rj: text })
  })

  it('other actions tell nobody', () => {
    for (const action of ['cancelled', 'sorted_myself', 'car_saved', 'photo_added']) expect(heard(entry('rosie', action), input([job]))).toEqual({})
  })

  it('the actor and turned-off logins never get one', () => {
    const offEyad = STAFF.map((s) => (s.id === 'eyad' ? { ...s, active: false } : s))
    expect(heard(entry('rosie', 'created'), input([job], { staff: offEyad }), offEyad)).toEqual({})
    // Tracy asked and finished it herself would never happen, but she never hears about her own flag either.
    const own = { ...job, createdBy: 'tracy', status: 'done' as const, flagged: true }
    expect(heard(entry('tracy', 'finished'), input([own]))).toEqual({ rj: 'Tracy flagged GBA202' })
  })

  it('nothing when the task is unknown', () => {
    expect(heard(entry('rosie', 'created', 'gone'), input([job]))).toEqual({})
  })

  describe('an edited High job that is now first in the queue', () => {
    const older = makeTask({ id: 'old', createdBy: 'jean', createdAt: '2026-11-24T08:00:00' })
    const bumped = { ...job, priority: 'high' as const }

    it('tells the groomer when it was not on top before (the app compares before and after)', () => {
      expect(heard(entry('tracy', 'edited'), input([older, bumped]))).toEqual({ eyad: 'Tracy moved Groom car GBA202 to the top of your queue' })
      expect(heard(entry('tracy', 'edited'), input([older, bumped], { topBefore: true }))).toEqual({})
    })

    it('the Edge Function passes topBefore false, so a High job already on top still alerts on an edit', () => {
      expect(heard(entry('tracy', 'edited'), input([bumped], { topBefore: false }))).toHaveProperty('eyad')
    })

    it('not when it is not on top, or not High', () => {
      const higher = makeTask({ id: 'hi', priority: 'high', createdBy: 'rj' })
      expect(heard(entry('tracy', 'edited'), input([higher, bumped]))).toEqual({})
      expect(heard(entry('tracy', 'edited'), input([{ ...job, priority: 'medium' }]))).toEqual({})
    })
  })

  describe('more than one groomer (Phase 8)', () => {
    const charlie = { ...STAFF.find((s) => s.id === 'eyad')!, id: 'charlie', name: 'Charlie' }
    const ana = { ...charlie, id: 'ana', name: 'Ana', shiftStatus: 'on_break' as const }
    const crew = [...STAFF, charlie, ana]
    const crewInput = (tasks: Task[], over: Partial<AlertInput> = {}) => input(tasks, { staff: crew, ...over })

    it('a new job alerts only the groomer it is for', () => {
      expect(heard(entry('rosie', 'created'), crewInput([{ ...job, assignedTo: 'charlie' }]), crew)).toEqual({
        charlie: 'New job from Rosie: Groom car GBA202',
      })
    })

    it('an Any-groomer job alerts every active groomer who is On shift', () => {
      const text = 'New job from Rosie: Groom car GBA202'
      expect(heard(entry('rosie', 'created'), crewInput([{ ...job, assignedTo: null }]), crew)).toEqual({ eyad: text, charlie: text })
    })

    it("'moved to the top' looks at that groomer's own Up next", () => {
      const charliesOld = makeTask({ id: 'old', createdBy: 'jean', createdAt: '2026-11-24T08:00:00', assignedTo: 'charlie' })
      const bumped = { ...job, priority: 'high' as const, assignedTo: 'eyad' }
      expect(heard(entry('tracy', 'edited'), crewInput([charliesOld, bumped]), crew)).toEqual({
        eyad: 'Tracy moved Groom car GBA202 to the top of your queue',
      })
      // An Any-groomer job waiting ahead keeps it off the top of Eyad's Up next.
      const anyJob = makeTask({ id: 'any', assignedTo: null })
      expect(heard(entry('tracy', 'edited'), crewInput([anyJob, bumped]), crew)).toEqual({})
    })

    it('claimed tells the asker who is on it', () => {
      const claimed = { ...job, status: 'in_progress' as const, assignedTo: 'charlie' }
      expect(heard(entry('charlie', 'claimed'), crewInput([claimed]), crew)).toEqual({ rosie: "Charlie's on GBA202" })
      expect(heard(entry('charlie', 'claimed'), crewInput([{ ...claimed, rego: null }]), crew)).toEqual({ rosie: "Charlie's on Groom car" })
    })

    it('reassigned tells the asker why, with the note', () => {
      const moved = { ...job, assignedTo: null }
      expect(heard(entry('eyad', 'reassigned', 'g1', 'Eyad is off'), crewInput([moved]), crew)).toEqual({
        rosie: "GBA202's job moved to Any groomer: Eyad is off.",
      })
      expect(heard(entry('tracy', 'reassigned', 'g1', 'Eyad is no longer on the board'), crewInput([{ ...moved, rego: null }]), crew)).toEqual({
        rosie: 'Your Groom car job moved to Any groomer: Eyad is no longer on the board.',
      })
    })

    it('reassigned with no note just says where it went', () => {
      expect(heard(entry('eyad', 'reassigned'), crewInput([{ ...job, assignedTo: null }]), crew)).toEqual({
        rosie: "GBA202's job moved to Any groomer.",
      })
    })

    it('released tells the asker who it is back with', () => {
      expect(heard(entry('tracy', 'released'), crewInput([{ ...job, assignedTo: 'eyad' }]), crew)).toEqual({
        rosie: "GBA202's job is back in the queue for Eyad.",
      })
      expect(heard(entry('rj', 'released'), crewInput([{ ...job, assignedTo: null }]), crew)).toEqual({
        rosie: "GBA202's job is back in the queue for Any groomer.",
      })
    })

    it('nobody hears their own release', () => {
      expect(heard(entry('tracy', 'released'), crewInput([{ ...job, createdBy: 'tracy', assignedTo: null }]), crew)).toEqual({})
    })
  })

  it('entryId is the same id the in-app banner and the push tag use', () => {
    expect(entryId(entry('rosie', 'created'))).toBe('2026-11-23T20:00:00.123+00:00|rosie|created|g1')
    expect(entryId({ ...entry('rosie', 'created'), taskId: null })).toBe('2026-11-23T20:00:00.123+00:00|rosie|created|')
  })
})
