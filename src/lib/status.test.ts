import { describe, expect, it } from 'vitest'
import { STAFF } from '../data/seed.ts'
import { makeTask } from '../domain/fixtures.ts'
import type { ShiftStatus, Staff } from '../domain/types.ts'
import { anyWaiting, boardRows, groomerStatus, lockQuestion, updatedMessage } from './status.ts'

describe('groomerStatus (the office status line)', () => {
  it('free when nothing is queued or in progress', () => {
    expect(groomerStatus('Eyad', [])).toEqual({ kind: 'free', text: 'Eyad is free' })
  })

  it('waiting when a task is queued but Eyad has not tapped Start', () => {
    expect(groomerStatus('Eyad', [makeTask()])).toEqual({ kind: 'waiting', text: 'Eyad has 1 job waiting to start' })
    expect(groomerStatus('Eyad', [makeTask({ id: 'a' }), makeTask({ id: 'b' })]).text).toBe('Eyad has 2 jobs waiting to start')
  })

  it('busy with the task in progress, which wins over a waiting queue', () => {
    const now = makeTask({ id: 'now', status: 'in_progress', rego: 'PLQ219' })
    expect(groomerStatus('Eyad', [makeTask(), now])).toEqual({ kind: 'busy', text: 'Eyad is on: Groom car', task: now })
  })

  it('done and cancelled tasks do not count', () => {
    expect(groomerStatus('Eyad', [makeTask({ status: 'done' }), makeTask({ status: 'cancelled' })]).kind).toBe('free')
  })
})

describe('shift status in the office wording', () => {
  it('on a break or off replaces "free" and "waiting"', () => {
    expect(groomerStatus('Eyad', [], 'on_break')).toEqual({ kind: 'break', text: 'Eyad is on a break' })
    expect(groomerStatus('Eyad', [makeTask()], 'off')).toEqual({ kind: 'off', text: 'Eyad is off' })
  })

  it('a task in progress still shows what he is on', () => {
    const now = makeTask({ id: 'now', status: 'in_progress' })
    expect(groomerStatus('Eyad', [now], 'on_break').kind).toBe('busy')
  })
})

const charlie: Staff = { id: 'charlie', name: 'Charlie', role: 'groomer', rank: 0, shiftStatus: 'on_shift', active: true }
const crew = (eyad: ShiftStatus = 'on_shift', charlieStatus: ShiftStatus = 'on_shift') =>
  [...STAFF, charlie].map((s) => (s.id === 'eyad' ? { ...s, shiftStatus: eyad } : s.id === 'charlie' ? { ...s, shiftStatus: charlieStatus } : s))

describe('lockQuestion (asked before sending, for the groomer picked in "For")', () => {
  it('asks with the groomer\'s name when they are on a job, on a break or off, and not when they are free', () => {
    const busy = [makeTask({ status: 'in_progress' })]
    expect(lockQuestion(crew(), busy, 'eyad')).toBe("Eyad is on a job. Add this to Eyad's queue, or sort it yourself?")
    expect(lockQuestion(crew('on_break'), [], 'eyad')).toBe("Eyad is on a break. Add this to Eyad's queue, or sort it yourself?")
    expect(lockQuestion(crew('off'), [], 'eyad')).toBe("Eyad is off. Add this to Eyad's queue, or sort it yourself?")
    expect(lockQuestion(crew(), [makeTask()], 'eyad')).toBeNull()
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

describe('anyWaiting: the Any-groomer line', () => {
  it('counts queued jobs for Any groomer, or says nothing', () => {
    expect(anyWaiting([makeTask({ assignedTo: null })])).toBe('1 job waiting for Any groomer')
    expect(anyWaiting([makeTask({ assignedTo: null }), makeTask({ id: 'b', assignedTo: null }), makeTask({ id: 'c' })])).toBe('2 jobs waiting for Any groomer')
    expect(anyWaiting([makeTask(), makeTask({ status: 'in_progress', assignedTo: null })])).toBeNull()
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
