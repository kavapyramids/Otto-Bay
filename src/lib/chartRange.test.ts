import { describe, expect, it } from 'vitest'
import { chartRange } from './chartRange.ts'

// 25 Nov 2026 is NZDT (UTC+13): 8 am at the yard is 19:00 UTC the day before, 6 pm is 05:00 UTC.
const NOW = new Date('2026-11-25T01:00:00Z') // 2 pm at the yard
const EIGHT = Date.parse('2026-11-24T19:00:00Z')
const SIX_PM = Date.parse('2026-11-25T05:00:00Z')
const job = (askedAt: string, finishedAt: string | null = null) => ({ askedAt, finishedAt })

describe('chartRange', () => {
  it('opens on 8 am to 6 pm when every job sits inside it', () => {
    expect(chartRange([job('2026-11-24T20:10:00Z', '2026-11-24T21:00:00Z'), job('2026-11-25T00:00:00Z')], NOW)).toEqual({ start: EIGHT, end: SIX_PM })
  })

  it('stretches back to the hour of a job asked before 8 am', () => {
    // 6:40 am at the yard is 17:40 UTC the day before.
    expect(chartRange([job('2026-11-24T17:40:00Z')], NOW).start).toBe(Date.parse('2026-11-24T17:00:00Z'))
  })

  it('stretches to the next hour after a job that finishes past 6 pm, and to Now for one still going', () => {
    // 7:20 pm at the yard is 06:20 UTC.
    expect(chartRange([job('2026-11-25T00:00:00Z', '2026-11-25T06:20:00Z')], NOW).end).toBe(Date.parse('2026-11-25T07:00:00Z'))
    const late = new Date('2026-11-25T08:30:00Z') // 9:30 pm at the yard
    expect(chartRange([job('2026-11-25T00:00:00Z')], late).end).toBe(Date.parse('2026-11-25T09:00:00Z'))
  })

  it('never starts before midnight at the yard, however old a job still in the list is', () => {
    const midnight = Date.parse('2026-11-24T11:00:00Z') // 25 Nov 00:00 at the yard (UTC+13)
    // Asked yesterday evening (8 pm at the yard) and asked a full day ago.
    expect(chartRange([job('2026-11-24T07:00:00Z')], NOW).start).toBe(midnight)
    expect(chartRange([job('2026-11-23T01:00:00Z', '2026-11-25T00:00:00Z')], NOW).start).toBe(midnight)
  })
})
