import { describe, expect, it } from 'vitest'
import { addDays, BOOKED_PAST, BOOKED_TOO_FAR, bookedByDay, bookedDayProblem, canStepBack, canStepForward, dayLabel, lastBookableDay, stepWeek, weekOf } from './calendar.ts'
import { makeTask } from './fixtures.ts'

describe('bookedDayProblem: the one rule for the form and the demo (the database keeps its own copy)', () => {
  it('refuses a day that has passed and one more than 90 days ahead, with the same words as the database', () => {
    expect(BOOKED_PAST).toBe("A job can't be booked for a day that has passed.")
    expect(BOOKED_TOO_FAR).toBe('A job can be booked up to 90 days ahead.')
    expect(bookedDayProblem('2026-11-23', '2026-11-24')).toBe(BOOKED_PAST)
    expect(bookedDayProblem('2027-02-23', '2026-11-24')).toBe(BOOKED_TOO_FAR)
  })

  it('takes today and day 90', () => {
    expect(bookedDayProblem('2026-11-24', '2026-11-24')).toBeNull()
    expect(bookedDayProblem('2027-02-22', '2026-11-24')).toBeNull()
  })
})

describe('weekOf', () => {
  it('runs Monday to Sunday whichever day inside it you start from', () => {
    const week = ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']
    for (const day of week) expect(weekOf(day)).toEqual(week)
  })

  it('crosses a month end and a year end', () => {
    expect(weekOf('2026-12-31')).toEqual(['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03'])
    expect(weekOf('2028-02-27')[6]).toBe('2028-02-27') // a leap year, Sunday
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29')
  })

  it('does not lose or repeat a day across NZ daylight saving (27 Sep 2026 and 4 Apr 2027)', () => {
    expect(weekOf('2026-09-27')).toEqual(['2026-09-21', '2026-09-22', '2026-09-23', '2026-09-24', '2026-09-25', '2026-09-26', '2026-09-27'])
    expect(weekOf('2026-09-28')[0]).toBe('2026-09-28')
    expect(weekOf('2027-04-04')).toEqual(['2027-03-29', '2027-03-30', '2027-03-31', '2027-04-01', '2027-04-02', '2027-04-03', '2027-04-04'])
    expect(weekOf('2027-04-05')[0]).toBe('2027-04-05')
  })
})

describe('stepWeek', () => {
  it('moves a whole week either way', () => {
    expect(stepWeek('2026-12-02', 1)[0]).toBe('2026-12-07')
    expect(stepWeek('2026-12-02', -1)[0]).toBe('2026-11-23')
    expect(stepWeek('2026-12-30', 1)).toEqual(['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08', '2027-01-09', '2027-01-10'])
  })
})

describe('the 90 day limit', () => {
  it('counts from today', () => {
    expect(lastBookableDay('2026-11-28')).toBe('2027-02-26')
  })

  it('stops stepping forward once the next week starts past the limit', () => {
    // Last bookable day 2027-02-26. The week of 22 Feb is reachable; the week of 1 Mar is not.
    expect(canStepForward('2027-02-15', '2026-11-28')).toBe(true)
    expect(canStepForward('2027-02-22', '2026-11-28')).toBe(false)
  })

  it('does not step back before the week holding today', () => {
    expect(canStepBack('2026-12-02', '2026-11-28')).toBe(true)
    expect(canStepBack('2026-11-27', '2026-11-28')).toBe(false)
  })
})

describe('dayLabel', () => {
  it('reads like Tue 1 Dec, the same on any device clock', () => {
    expect(dayLabel('2026-12-01')).toBe('Tue 1 Dec')
    expect(dayLabel('2026-09-27')).toBe('Sun 27 Sep')
  })
})

describe('bookedByDay', () => {
  const days = weekOf('2026-12-01')

  it('groups queued booked jobs by their day and leaves other days out', () => {
    const tasks = [
      makeTask({ id: 'a', scheduledFor: '2026-12-01' }),
      makeTask({ id: 'b', scheduledFor: '2026-12-03' }),
      makeTask({ id: 'out', scheduledFor: '2026-12-08' }),
    ]
    const g = bookedByDay(tasks, days)
    expect(g.get('2026-12-01')?.map((t) => t.id)).toEqual(['a'])
    expect(g.get('2026-12-03')?.map((t) => t.id)).toEqual(['b'])
    expect(g.get('2026-12-02')).toEqual([])
    expect([...g.values()].flat().map((t) => t.id)).not.toContain('out')
  })

  it('skips jobs with no day and jobs no longer queued', () => {
    const tasks = [
      makeTask({ id: 'now', scheduledFor: null }),
      makeTask({ id: 'done', scheduledFor: '2026-12-01', status: 'done' }),
      makeTask({ id: 'gone', scheduledFor: '2026-12-01', status: 'cancelled' }),
      makeTask({ id: 'busy', scheduledFor: '2026-12-01', status: 'in_progress' }),
    ]
    expect([...bookedByDay(tasks, days).values()].flat()).toEqual([])
  })

  it('orders a day by earliest time, untimed jobs after, then oldest first', () => {
    const day = '2026-12-01'
    const tasks = [
      makeTask({ id: 'untimed-new', scheduledFor: day, createdAt: '2026-11-26T09:00:00Z' }),
      makeTask({ id: 'late', scheduledFor: day, doneBy: '2026-12-01T03:00:00Z' }),
      makeTask({ id: 'early', scheduledFor: day, startBy: '2026-12-01T00:30:00Z' }),
      makeTask({ id: 'untimed-old', scheduledFor: day, createdAt: '2026-11-25T09:00:00Z' }),
    ]
    expect(bookedByDay(tasks, days).get(day)?.map((t) => t.id)).toEqual(['early', 'late', 'untimed-old', 'untimed-new'])
  })
})
