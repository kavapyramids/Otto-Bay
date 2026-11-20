import { describe, expect, it } from 'vitest'
import { makeTask } from '../domain/fixtures.ts'
import { groomerStatus, lockQuestion, updatedMessage } from './status.ts'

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

describe('lockQuestion (asked before sending)', () => {
  it('asks when Eyad is on a job, on a break or off, and not when he is free', () => {
    expect(lockQuestion('Eyad', [makeTask({ status: 'in_progress' })], 'on_shift')).toBe('Eyad is on a job. Add this to his queue, or sort it yourself?')
    expect(lockQuestion('Eyad', [], 'on_break')).toBe('Eyad is on a break. Add this to his queue, or sort it yourself?')
    expect(lockQuestion('Eyad', [], 'off')).toBe('Eyad is off. Add this to his queue, or sort it yourself?')
    expect(lockQuestion('Eyad', [makeTask()], 'on_shift')).toBeNull()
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
