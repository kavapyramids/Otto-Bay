import { describe, expect, it } from 'vitest'
import { makeTask } from '../domain/fixtures.ts'
import { groomerStatus } from './status.ts'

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
