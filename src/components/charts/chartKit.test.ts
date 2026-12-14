import { describe, expect, it } from 'vitest'
import { hoursLayout, niceTop, showLabel } from './chartKit.ts'

describe('chart labels and axis (Phase 32)', () => {
  it('labels every column that fits, else every second hour or every 7th day, always the last', () => {
    expect(Array.from({ length: 7 }, (_, i) => showLabel(i, 7, 80, 46)).every(Boolean)).toBe(true)
    expect(Array.from({ length: 10 }, (_, i) => showLabel(i, 10, 31.8, 40))).toEqual([false, true, false, true, false, true, false, true, false, true])
    const month = Array.from({ length: 30 }, (_, i) => showLabel(i, 30, 18.7, 46))
    expect(month.filter(Boolean)).toHaveLength(5)
    expect(month[29]).toBe(true)
    expect(month[22]).toBe(true)
  })

  it('rounds the minutes axis up to a step, never below one step', () => {
    expect(niceTop(44, 10)).toBe(50)
    expect(niceTop(50, 10)).toBe(50)
    expect(niceTop(0, 10)).toBe(10)
  })
})

describe('hours chart layout (Phase 32)', () => {
  const L = hoursLayout()
  const CAP = 13 // caption font size; a caption sits on its baseline with ~3px of descender
  const COUNT = 12 // count label font size

  it('keeps the count above the tallest "Started" bar clear of the "Started" caption', () => {
    const labelTop = L.mid - 1 - L.half - L.countAbove - COUNT
    expect(labelTop).toBeGreaterThanOrEqual(L.startedCaptionY + 3)
    expect(L.startedCaptionY - CAP).toBeGreaterThanOrEqual(-2)
  })

  it('keeps the count under the deepest "Finished" bar clear of the "Finished" caption, and the caption clear of the hour labels', () => {
    const labelBottom = L.mid + 1 + L.half + L.countBelow + 3
    expect(labelBottom).toBeLessThanOrEqual(L.finishedCaptionY - CAP + 3)
    expect(L.finishedCaptionY + 3).toBeLessThanOrEqual(L.axisY - COUNT)
  })
})
