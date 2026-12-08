import { describe, expect, it } from 'vitest'
import { MAX_ZOOM, centerOn, clampView, dragPans, fitView, fitViewAbove, isZoomed, panBy, showsRect, touchActionFor, wheelZooms, zoomAt, type View } from './mapZoom.ts'

const content: View = { x: 0, y: 0, w: 200, h: 100 }
const zoomOf = (v: View, fit: View) => fit.w / v.w

describe('fitView', () => {
  it('grows the short side so the whole yard shows in a box of that shape', () => {
    expect(fitView(content, 1)).toEqual({ x: 0, y: -50, w: 200, h: 200 })
    expect(fitView(content, 4)).toEqual({ x: -100, y: 0, w: 400, h: 100 })
  })
  it('returns the yard as it is for an unmeasured box (0 or NaN)', () => {
    expect(fitView(content, 0)).toEqual(content)
    expect(fitView(content, NaN)).toEqual(content)
  })
  it('keeps the yard as it is when the box has its shape', () => {
    expect(fitView(content, 2)).toEqual(content)
  })
})

describe('clampView', () => {
  const fit = fitView(content, 2)
  it('never shows more than the fit view or less than 1/MAX_ZOOM of it', () => {
    expect(clampView({ x: 0, y: 0, w: 900, h: 450 }, fit).w).toBe(fit.w)
    expect(clampView({ x: 0, y: 0, w: 1, h: 1 }, fit).w).toBe(fit.w / MAX_ZOOM)
  })
  it('keeps the shape of the box', () => {
    const v = clampView({ x: 0, y: 0, w: 50, h: 5 }, fit)
    expect(v.h / v.w).toBeCloseTo(fit.h / fit.w)
  })
  it('does not move at the fit view', () => {
    expect(clampView({ x: 40, y: 40, w: fit.w, h: fit.h }, fit)).toEqual(fit)
  })
  it('stops the yard drifting far out of sight when zoomed in', () => {
    const v = clampView({ x: 9999, y: -9999, w: 50, h: 25 }, fit)
    expect(v.x).toBeLessThan(fit.x + fit.w * 1.5)
    expect(v.x).toBeGreaterThan(fit.x + fit.w - v.w)
    expect(v.y).toBeGreaterThan(fit.y - fit.h)
    expect(v.y + v.h).toBeLessThan(fit.y + fit.h)
  })
})

describe('zoomAt', () => {
  const fit = fitView(content, 2)
  it('keeps the point under the finger where it was', () => {
    const v = zoomAt(fit, fit, 2, 0.25, 0.75)
    expect(zoomOf(v, fit)).toBe(2)
    expect(v.x + 0.25 * v.w).toBeCloseTo(fit.x + 0.25 * fit.w)
    expect(v.y + 0.75 * v.h).toBeCloseTo(fit.y + 0.75 * fit.h)
  })
  it('stops at MAX_ZOOM and at the fit view', () => {
    expect(zoomOf(zoomAt(fit, fit, 100, 0.5, 0.5), fit)).toBe(MAX_ZOOM)
    expect(zoomAt(fit, fit, 0.1, 0.5, 0.5)).toEqual(fit)
  })
})

describe('panBy', () => {
  const fit = fitView(content, 2)
  it('does nothing at the fit view', () => {
    expect(panBy(fit, fit, 0.5, 0.5)).toEqual(fit)
  })
  it('moves by a share of the view when zoomed', () => {
    const zoomed = zoomAt(fit, fit, 2, 0.5, 0.5)
    const moved = panBy(zoomed, fit, 0.1, 0)
    expect(moved.x - zoomed.x).toBeCloseTo(0.1 * zoomed.w)
    expect(moved.y).toBe(zoomed.y)
  })
})

describe('centerOn', () => {
  const fit = fitView(content, 2)
  it('zooms in to at least the asked level and puts the point where asked', () => {
    const v = centerOn(fit, fit, 100, 50, 0.5, 0.3, 2)
    expect(zoomOf(v, fit)).toBe(2)
    expect(v.x + 0.5 * v.w).toBeCloseTo(100)
    expect(v.y + 0.3 * v.h).toBeCloseTo(50)
  })
  it('keeps a higher zoom the person already chose', () => {
    const zoomed = zoomAt(fit, fit, 3, 0.5, 0.5)
    expect(zoomOf(centerOn(zoomed, fit, 100, 50, 0.5, 0.5, 2), fit)).toBeCloseTo(3)
  })
  it('can bring a bay at the very edge up to the 30% line at 2x', () => {
    const v = centerOn(fit, fit, 100, 100, 0.5, 0.3, 2)
    expect(v.y + 0.3 * v.h).toBeCloseTo(100)
  })
  it('stays at the fit view when no zoom is asked and it is not zoomed', () => {
    expect(centerOn(fit, fit, 10, 10, 0.5, 0.5, 1)).toEqual(fit)
  })
})

describe('showsRect', () => {
  const view: View = { x: 0, y: 0, w: 100, h: 50 }
  it('is true for a rectangle wholly inside, with room to spare', () => {
    expect(showsRect(view, { x: 10, y: 10, w: 44, h: 26 }, 10)).toBe(true)
  })
  it('is false when any edge is outside or too close for the margin', () => {
    expect(showsRect(view, { x: 80, y: 10, w: 44, h: 26 })).toBe(false)
    expect(showsRect(view, { x: -1, y: 10, w: 44, h: 26 })).toBe(false)
    expect(showsRect(view, { x: 5, y: 10, w: 44, h: 26 }, 10)).toBe(false)
    expect(showsRect(view, { x: 10, y: 30, w: 44, h: 26 })).toBe(false)
  })
})

describe('gesture rules', () => {
  const fit = fitView(content, 2)
  it('isZoomed is false at Fit and for a hair of float noise, true once zoomed in', () => {
    expect(isZoomed(fit, fit)).toBe(false)
    expect(isZoomed({ ...fit, w: fit.w * 0.999 }, fit)).toBe(false)
    expect(isZoomed(zoomAt(fit, fit, 1.5, 0.5, 0.5), fit)).toBe(true)
  })
  it('one finger scrolls the page until the map is zoomed, then belongs to the map', () => {
    expect(touchActionFor(false)).toBe('pan-y')
    expect(touchActionFor(true)).toBe('none')
  })
  it('only Ctrl or Cmd plus the wheel zooms (a trackpad pinch arrives as Ctrl plus wheel)', () => {
    expect(wheelZooms({ ctrlKey: false, metaKey: false })).toBe(false)
    expect(wheelZooms({ ctrlKey: true, metaKey: false })).toBe(true)
    expect(wheelZooms({ ctrlKey: false, metaKey: true })).toBe(true)
  })
  it('a touch or mouse drag pans only when zoomed in', () => {
    expect(dragPans(false)).toBe(false)
    expect(dragPans(true)).toBe(true)
  })
})

describe('fitViewAbove', () => {
  const box = { x: 0, y: 0, w: 200, h: 100 }
  it('fits the yard above a strip of room, then grows the view by that strip at the bottom, in the box shape', () => {
    // A 400 by 300 px box with 100 px kept clear: the yard fits 400 by 200 px, so 2 yard units per px.
    const fit = fitViewAbove(box, 400, 300, 100)
    expect(fit).toEqual({ x: 0, y: 0, w: 200, h: 150 })
    expect(fit.w / fit.h).toBeCloseTo(400 / 300)
  })
  it('leaves the yard at the top and its own size when the box is taller than needed', () => {
    const fit = fitViewAbove(box, 200, 400, 100)
    expect(fit.w / fit.h).toBeCloseTo(200 / 400)
    expect(fit.y + fit.h).toBeGreaterThan(box.y + box.h)
  })
  it('falls back to a plain fit when the box is not measured or is shorter than the room', () => {
    expect(fitViewAbove(box, 0, 0, 84)).toEqual(box)
    expect(fitViewAbove(box, 400, 50, 84)).toEqual(fitView(box, 8))
  })
})
