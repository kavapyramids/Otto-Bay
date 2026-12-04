import { describe, expect, it } from 'vitest'
import { makeTask } from '../domain/fixtures.ts'
import { expiryWords, lateMinutes, nextAt, timeLabel, timedLabel, yardAt, yardClock } from './time.ts'

describe('expiryWords (when a temporary password lasts until, as the database words it)', () => {
  it('is yard time, the short day, no leading zeros and a lower-case am or pm', () => {
    expect(expiryWords('2026-12-06T02:05:00Z')).toBe('Sun 6 Dec at 3:05 pm')
    expect(expiryWords('2026-12-09T20:30:00Z')).toBe('Thu 10 Dec at 9:30 am')
  })
})

describe('yardAt (a booked job\'s time on its yard day)', () => {
  it('reads the clock at the yard, not the device: 00:30 in NZ in summer is the day before in UTC', () => {
    expect(yardAt('2026-12-01', '00:30')).toBe('2026-11-30T11:30:00.000Z')
  })

  it('uses winter time in winter (UTC+12)', () => {
    expect(yardAt('2027-07-01', '08:00')).toBe('2027-06-30T20:00:00.000Z')
  })

  it('round-trips with yardClock', () => {
    expect(yardClock(yardAt('2026-12-01', '15:45'))).toBe('15:45')
  })
})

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

describe('lateMinutes (one rule for "late")', () => {
  const by = '2026-11-25T09:00:00.000Z'
  it('is null on time or with no Done by, and at least 1 once past it', () => {
    expect(lateMinutes(null, by)).toBeNull()
    expect(lateMinutes(by, by)).toBeNull()
    expect(lateMinutes(by, '2026-11-25T08:59:00.000Z')).toBeNull()
    expect(lateMinutes(by, '2026-11-25T09:00:30.000Z')).toBe(1)
    expect(lateMinutes(by, '2026-11-25T09:10:59.000Z')).toBe(10)
  })
})
