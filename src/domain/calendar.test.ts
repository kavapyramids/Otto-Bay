import { describe, expect, it } from 'vitest'
import {
  addDays,
  BOOKED_PAST,
  BOOKED_TOO_FAR,
  bookedByDay,
  bookedDayProblem,
  canStepMonthBack,
  canStepMonthForward,
  clampBookable,
  dayLabel,
  fullDayLabel,
  isYardDay,
  lastBookableDay,
  monthGrid,
  monthLabel,
  stepMonth,
  stripDays,
  weekOf,
} from './calendar.ts'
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

describe('stripDays (the phone strip)', () => {
  it('rolls from today for any day in the next seven, across a month end', () => {
    const rolling = ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03']
    for (const day of rolling) expect(stripDays(day, '2026-12-28')).toEqual(rolling)
    expect(stripDays('2026-12-12', '2026-12-12')).toEqual(['2026-12-12', '2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18'])
  })
  it('a day further on shows the Monday-to-Sunday week that holds it', () => {
    // Today Saturday 12 Dec: the 19th is the eighth day, so the strip is that week, Monday 14 to Sunday 20.
    expect(stripDays('2026-12-19', '2026-12-12')).toEqual(weekOf('2026-12-19'))
    expect(stripDays('2027-01-05', '2026-12-12')).toEqual(weekOf('2027-01-05'))
    expect(stripDays('2027-01-05', '2026-12-12')).toContain('2027-01-05')
  })
})

describe('the 90 day limit', () => {
  it('counts from today', () => {
    expect(lastBookableDay('2026-11-28')).toBe('2027-02-26')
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

describe('monthGrid', () => {
  it('is six rows of seven, Monday first, and holds every day of the month in order', () => {
    const grid = monthGrid('2026-12-03')
    expect(grid).toHaveLength(6)
    for (const row of grid) expect(row).toHaveLength(7)
    expect(grid[0]).toEqual(weekOf('2026-12-01')) // 1 Dec 2026 is a Tuesday: the first row starts on Monday 30 Nov
    expect(grid[0][0]).toBe('2026-11-30')
    const flat = grid.flat()
    for (let i = 1; i < flat.length; i++) expect(flat[i]).toBe(addDays(flat[i - 1], 1))
    expect(flat.filter((d) => d.startsWith('2026-12-'))).toHaveLength(31)
  })

  it('gives the same grid for any day of the month', () => {
    expect(monthGrid('2026-12-31')).toEqual(monthGrid('2026-12-01'))
  })

  it('a month that starts on a Monday has no days before it, and still has six rows', () => {
    const grid = monthGrid('2027-02-14') // 1 Feb 2027 is a Monday, 28 days
    expect(grid[0][0]).toBe('2027-02-01')
    expect(grid).toHaveLength(6)
    expect(grid[4][6]).toBe('2027-03-07')
  })

  it('a month that starts on a Sunday shows six days of the month before on its first row', () => {
    const grid = monthGrid('2026-11-10') // 1 Nov 2026 is a Sunday
    expect(grid[0]).toEqual(['2026-10-26', '2026-10-27', '2026-10-28', '2026-10-29', '2026-10-30', '2026-10-31', '2026-11-01'])
  })

  it('a month that needs all six rows reaches into the next month on the last one', () => {
    const grid = monthGrid('2026-11-10') // 30 days starting on a Sunday: the 30th is on row six
    expect(grid[5][0]).toBe('2026-11-30')
    expect(grid[5][6]).toBe('2026-12-06')
  })

  it('does not lose or repeat a day across the September 2026 and April 2027 NZ daylight-saving weekends', () => {
    const sep = monthGrid('2026-09-15').flat()
    expect(sep[0]).toBe('2026-08-31')
    expect(sep[27]).toBe('2026-09-27') // the Sunday NZ clocks go forward
    expect(sep[28]).toBe('2026-09-28')
    expect(new Set(sep).size).toBe(42)
    const apr = monthGrid('2027-04-15').flat()
    expect(apr[0]).toBe('2027-03-29')
    expect(apr[6]).toBe('2027-04-04') // the Sunday NZ clocks go back
    expect(apr[7]).toBe('2027-04-05')
    expect(new Set(apr).size).toBe(42)
  })
})

describe('stepMonth', () => {
  it('keeps the date, and across a year end', () => {
    expect(stepMonth('2026-12-15', 1)).toBe('2027-01-15')
    expect(stepMonth('2027-01-15', -1)).toBe('2026-12-15')
    expect(stepMonth('2026-12-15', 0)).toBe('2026-12-15')
  })

  it('uses the last day when the new month is shorter', () => {
    expect(stepMonth('2026-01-31', 1)).toBe('2026-02-28')
    expect(stepMonth('2027-12-31', 2)).toBe('2028-02-29') // a leap year
    expect(stepMonth('2026-03-31', -1)).toBe('2026-02-28')
  })

  it('is not moved by daylight saving', () => {
    expect(stepMonth('2026-08-27', 1)).toBe('2026-09-27')
    expect(stepMonth('2027-03-04', 1)).toBe('2027-04-04')
  })
})

describe('the month arrows and the booking limit', () => {
  // Today 3 Dec 2026: the last bookable day is 3 Mar 2027.
  const today = '2026-12-03'

  it('stop at the month holding today', () => {
    expect(canStepMonthBack('2026-12-20', today)).toBe(false)
    expect(canStepMonthBack('2027-01-02', today)).toBe(true)
  })

  it('stop at the month holding the last bookable day', () => {
    expect(lastBookableDay(today)).toBe('2027-03-03')
    expect(canStepMonthForward('2027-02-10', today)).toBe(true)
    expect(canStepMonthForward('2027-03-01', today)).toBe(false)
  })

  it('clampBookable pulls a day into today up to the last bookable day', () => {
    expect(clampBookable('2026-11-30', today)).toBe(today)
    expect(clampBookable('2026-12-20', today)).toBe('2026-12-20')
    expect(clampBookable('2027-03-31', today)).toBe('2027-03-03')
  })

  it('stepping a month from a late day then clamping stays inside the range', () => {
    expect(clampBookable(stepMonth('2027-02-28', 1), today)).toBe('2027-03-03')
    expect(clampBookable(stepMonth('2027-01-02', -1), today)).toBe('2026-12-03')
  })
})

describe('monthLabel and fullDayLabel', () => {
  it('read like December 2026 and Thursday 3 December, the same on any device clock', () => {
    expect(monthLabel('2026-12-03')).toBe('December 2026')
    expect(monthLabel('2027-01-01')).toBe('January 2027')
    expect(fullDayLabel('2026-12-03')).toBe('Thursday 3 December')
    expect(fullDayLabel('2026-09-27')).toBe('Sunday 27 September')
  })
})

describe('isYardDay', () => {
  it('takes a real date and refuses anything else', () => {
    expect(isYardDay('2026-12-03')).toBe(true)
    expect(isYardDay('2028-02-29')).toBe(true)
    for (const bad of ['', 'today', '2026-12-45', '2027-02-29', '2026-1-3', '2026-12-03x', '12-03-2026']) expect(isYardDay(bad)).toBe(false)
  })
})
