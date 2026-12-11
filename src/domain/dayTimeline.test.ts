import { describe, expect, it } from 'vitest'
import { yardAt } from '../lib/time.ts'
import { dayTimeline } from './dayTimeline.ts'
import { makeTask } from './fixtures.ts'

const DAY = '2026-12-10'
const at = (hhmm: string, day = DAY) => yardAt(day, hhmm)
const hoursOf = (t: ReturnType<typeof dayTimeline>) => t.hours.map((h) => h.hour)

describe('dayTimeline: where a booked day\'s jobs sit on the hours (jobs have no length, so a time is a point)', () => {
  it('has the working day 8 am to 6 pm and no jobs when the day is empty', () => {
    const t = dayTimeline([], DAY)
    expect(hoursOf(t)).toEqual([8, 9, 10, 11, 12, 13, 14, 15, 16, 17])
    expect(t.anyTime).toEqual([])
    expect(t.hours.every((h) => h.jobs.length === 0)).toBe(true)
  })

  it('puts a job with no time in Any time, in the order given, and leaves the hours as they were', () => {
    const t = dayTimeline([makeTask({ id: 'a' }), makeTask({ id: 'b' })], DAY)
    expect(t.anyTime.map((j) => j.id)).toEqual(['a', 'b'])
    expect(hoursOf(t)).toHaveLength(10)
  })

  it('places a Start by job at that time', () => {
    const t = dayTimeline([makeTask({ id: 'a', startBy: at('10:40') })], DAY)
    const row = t.hours.find((h) => h.hour === 10)!
    expect(row.jobs).toMatchObject([{ kind: 'Start by', clock: '10:40', minute: 640 }])
  })

  it('places a Done by job at that time', () => {
    const t = dayTimeline([makeTask({ id: 'a', doneBy: at('15:05') })], DAY)
    expect(t.hours.find((h) => h.hour === 15)!.jobs).toMatchObject([{ kind: 'Done by', clock: '15:05' }])
  })

  it('uses the Start by time when a job has both, as the card words do', () => {
    const t = dayTimeline([makeTask({ id: 'a', startBy: at('11:00'), doneBy: at('13:00') })], DAY)
    expect(t.hours.flatMap((h) => h.jobs)).toHaveLength(1)
    expect(t.hours.find((h) => h.hour === 11)!.jobs[0].kind).toBe('Start by')
  })

  it('does not mind a Done by that is before the Start by', () => {
    const t = dayTimeline([makeTask({ id: 'a', startBy: at('14:00'), doneBy: at('09:30') })], DAY)
    expect(t.hours.flatMap((h) => h.jobs).map((j) => j.clock)).toEqual(['14:00'])
  })

  it('stretches the hours to hold a job before 8 am or after 6 pm, with every hour between', () => {
    const t = dayTimeline([makeTask({ id: 'a', startBy: at('06:15') }), makeTask({ id: 'b', doneBy: at('20:45') })], DAY)
    expect(hoursOf(t)[0]).toBe(6)
    expect(hoursOf(t).at(-1)).toBe(20)
    expect(hoursOf(t)).toHaveLength(15)
  })

  it('holds midnight and the last minute of the day', () => {
    const t = dayTimeline([makeTask({ id: 'a', startBy: at('00:00') }), makeTask({ id: 'b', doneBy: at('23:59') })], DAY)
    expect(hoursOf(t)[0]).toBe(0)
    expect(hoursOf(t).at(-1)).toBe(23)
    expect(t.hours[0].jobs[0].task.id).toBe('a')
    expect(t.hours.at(-1)!.jobs[0].task.id).toBe('b')
  })

  it('keeps a time that lands on the next day (done by 12:30 am) on the last hour, with its real clock', () => {
    const t = dayTimeline([makeTask({ id: 'a', doneBy: at('00:30', '2026-12-11') })], DAY)
    const last = t.hours.at(-1)!
    expect(last.hour).toBe(23)
    expect(last.jobs).toMatchObject([{ task: { id: 'a' }, clock: '00:30' }])
  })

  it('falls back to a readable Done by when the Start by cannot be read', () => {
    const t = dayTimeline([makeTask({ id: 'a', startBy: 'not a time', doneBy: at('15:05') })], DAY)
    expect(t.anyTime).toEqual([])
    expect(t.hours.find((h) => h.hour === 15)!.jobs).toMatchObject([{ kind: 'Done by', clock: '15:05', nextDay: false }])
  })

  it('marks a time on the day after as next day, and a time on the day as not', () => {
    const t = dayTimeline([makeTask({ id: 'a', doneBy: at('00:30', '2026-12-11') })], DAY)
    expect(t.hours.at(-1)!.jobs[0].nextDay).toBe(true)
  })

  it('stacks jobs in the same hour by time, then in the order given', () => {
    const t = dayTimeline(
      [
        makeTask({ id: 'c', startBy: at('10:30') }),
        makeTask({ id: 'a', startBy: at('10:05') }),
        makeTask({ id: 'b', doneBy: at('10:30') }),
      ],
      DAY,
    )
    expect(t.hours.find((h) => h.hour === 10)!.jobs.map((j) => j.task.id)).toEqual(['a', 'c', 'b'])
  })

  it('sends a time it cannot read to Any time instead of breaking', () => {
    const t = dayTimeline([makeTask({ id: 'a', startBy: 'not a time' })], DAY)
    expect(t.anyTime.map((j) => j.id)).toEqual(['a'])
  })

  describe('the Now line', () => {
    it('is absent when no time is given (the picked day is not today)', () => {
      expect(dayTimeline([], DAY).now).toBeNull()
    })

    it('sits in its hour, as the part of the hour that has gone', () => {
      expect(dayTimeline([], DAY, 10 * 60 + 40).now).toEqual({ hour: 10, fraction: 40 / 60 })
    })

    it('adds its hour when it is outside the hours shown', () => {
      const t = dayTimeline([], DAY, 7 * 60 + 5)
      expect(hoursOf(t)[0]).toBe(7)
      expect(t.now?.hour).toBe(7)
      const late = dayTimeline([], DAY, 22 * 60)
      expect(hoursOf(late).at(-1)).toBe(22)
    })
  })
})
