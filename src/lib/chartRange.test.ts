import { describe, expect, it } from 'vitest'
import { chartRange, clip } from './chartRange.ts'

// 25 Nov 2026 is NZDT (UTC+13): 8 am at the yard is 19:00 UTC the day before, 6 pm is 05:00 UTC.
const NOW = new Date('2026-11-25T01:00:00Z') // 2 pm at the yard
const EIGHT = Date.parse('2026-11-24T19:00:00Z')
const SIX_PM = Date.parse('2026-11-25T05:00:00Z')
const range = { start: EIGHT, end: SIX_PM }

describe('chartRange', () => {
  it('is always today 8 am to 6 pm at the yard', () => {
    expect(chartRange(NOW)).toEqual(range)
    // Late in the evening it still ends at 6 pm: nothing stretches it.
    expect(chartRange(new Date('2026-11-25T08:30:00Z'))).toEqual(range) // 9:30 pm at the yard
  })
})

describe('clip', () => {
  it('keeps a bar inside the range as it is', () => {
    expect(clip(EIGHT + 1000, EIGHT + 5000, range)).toEqual([EIGHT + 1000, EIGHT + 5000])
  })

  it('cuts a bar that runs past 6 pm off at 6 pm, and one that starts before 8 am at 8 am', () => {
    expect(clip(SIX_PM - 60_000, Date.parse('2026-11-25T06:20:00Z'), range)).toEqual([SIX_PM - 60_000, SIX_PM])
    expect(clip(Date.parse('2026-11-24T17:40:00Z'), EIGHT + 60_000, range)).toEqual([EIGHT, EIGHT + 60_000])
  })

  it('drops a bar wholly after 6 pm or before 8 am', () => {
    expect(clip(SIX_PM + 60_000, SIX_PM + 120_000, range)).toBeNull()
    expect(clip(EIGHT - 120_000, EIGHT - 60_000, range)).toBeNull()
  })

  it('drops a bar that only touches an edge', () => {
    expect(clip(EIGHT - 60_000, EIGHT, range)).toBeNull()
    expect(clip(SIX_PM, SIX_PM + 60_000, range)).toBeNull()
  })

  it('keeps a zero-length job exactly on an edge (from === to)', () => {
    expect(clip(EIGHT, EIGHT, range)).toEqual([EIGHT, EIGHT])
    expect(clip(SIX_PM, SIX_PM, range)).toEqual([SIX_PM, SIX_PM])
  })

  it('keeps a zero-length job inside the range', () => {
    expect(clip(EIGHT + 1000, EIGHT + 1000, range)).toEqual([EIGHT + 1000, EIGHT + 1000])
  })
})
