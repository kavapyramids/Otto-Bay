import { describe, expect, it } from 'vitest'
import { makeTask } from '../domain/fixtures.ts'
import { nextAt, timeLabel, timedLabel } from './time.ts'

describe('timeLabel', () => {
  const now = new Date('2026-11-24T10:00:00')

  it('counts down before the due time', () => {
    expect(timeLabel(new Date('2026-11-24T10:25:00'), now)).toBe('due in 25 min')
  })

  it('counts up once overdue', () => {
    expect(timeLabel(new Date('2026-11-24T09:52:00'), now)).toBe('8 min overdue')
  })

  it('a few seconds overdue says 1 min, never 0', () => {
    expect(timeLabel(new Date('2026-11-24T09:59:50'), now)).toBe('1 min overdue')
  })
})

describe('nextAt (the time box on the new task form)', () => {
  it('a time still to come is today', () => {
    expect(nextAt('14:00', new Date('2026-11-24T10:00:00'))).toBe(new Date('2026-11-24T14:00:00').toISOString())
  })

  it('a time already past rolls to tomorrow, e.g. 00:30 typed at 11pm', () => {
    expect(nextAt('00:30', new Date('2026-11-24T23:00:00'))).toBe(new Date('2026-11-25T00:30:00').toISOString())
  })
})

describe('timedLabel (Start by / Done by on a card)', () => {
  const now = new Date('2026-11-24T23:00:00')

  it('shows the time for today', () => {
    expect(timedLabel(makeTask({ doneBy: '2026-11-24T23:45:00' }), now)).toBe('Done by 11:45 pm')
  })

  it('adds "tomorrow" when the time is tomorrow', () => {
    expect(timedLabel(makeTask({ startBy: '2026-11-25T00:30:00' }), now)).toBe('Start by 12:30 am tomorrow')
  })

  it('is null when the task has no time', () => {
    expect(timedLabel(makeTask(), now)).toBeNull()
  })
})
