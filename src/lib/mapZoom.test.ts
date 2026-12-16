import { describe, expect, it } from 'vitest'
import type { Section } from '../domain/types.ts'
import { sectionBays } from '../domain/yards.ts'
import { drawLayout } from './mapDraw.ts'
import { EDGE_BAND, EDGE_SLACK, MAX_ZOOM, ROOM, carryPan, centerOn, clampView, edgePush, fitView, fitViewAbove, isFit, isZoomed, panBy, showsRect, stepZoom, wheelZooms, zoomAt, type Fit, type View } from './mapZoom.ts'

const content: View = { x: 0, y: 0, w: 200, h: 100 }
const zoomOf = (v: View, fit: View) => fit.w / v.w

describe('carryPan (a car carried to the edge of the Map, Phase 37)', () => {
  const fit: Fit = { ...content }
  it('stays still at Fit, so the view never creeps', () => {
    expect(carryPan(fit, fit, 0.5, -0.5)).toBe(fit)
  })
  it("pans a zoomed view and stops at the yard's edge", () => {
    const v = { x: 80, y: 20, w: 100, h: 50 }
    expect(carryPan(v, fit, 0.1, 0)).toEqual({ ...v, x: 90 })
    expect(carryPan(v, fit, 0.9, -0.9)).toEqual({ ...v, x: 100, y: 0 })
  })
})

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
  it('at the fit view, moves no further than its slack (a third of itself) past the edge', () => {
    const v = clampView({ x: 40, y: 40, w: fit.w, h: fit.h }, fit)
    expect(v).toEqual({ ...fit, x: 40, y: expect.closeTo(fit.h * EDGE_SLACK) })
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
  it('brings a bay at the very edge well into view, as near the centre as the edge slack allows (the map only asks for the centre)', () => {
    const v = centerOn(fit, fit, 100, 100, 0.5, 0.5, 2)
    expect(v.y + v.h).toBeGreaterThan(100)
    expect((100 - v.y) / v.h).toBeGreaterThan(0.5)
    expect((100 - v.y) / v.h).toBeLessThan(0.75)
  })
  it('stays at the fit zoom when no zoom is asked, moving towards the point only as far as the slack allows', () => {
    expect(centerOn(fit, fit, 10, 10, 0.5, 0.5, 1)).toEqual({ ...fit, x: expect.closeTo(-EDGE_SLACK * fit.w), y: expect.closeTo(-EDGE_SLACK * fit.h) })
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
  it('only Ctrl or Cmd plus the wheel zooms (a trackpad pinch arrives as Ctrl plus wheel)', () => {
    expect(wheelZooms({ ctrlKey: false, metaKey: false })).toBe(false)
    expect(wheelZooms({ ctrlKey: true, metaKey: false })).toBe(true)
    expect(wheelZooms({ ctrlKey: false, metaKey: true })).toBe(true)
  })
})

describe('spare room round the yard (the layout editor, Phase 28)', () => {
  const fit = fitView(content, 2)
  const roomy = { ...fit, room: ROOM }
  it('a fit with room can be panned past the yard on every side, even at Fit, by its room plus the usual slack', () => {
    expect(panBy(roomy, roomy, 0.5, 0)).toEqual({ ...fit, x: fit.x + 0.5 * fit.w })
    expect(panBy(roomy, roomy, -0.5, 0.25)).toEqual({ ...fit, x: fit.x - 0.5 * fit.w, y: fit.y + 0.25 * fit.h })
    const far = clampView({ ...fit, x: 1e6, y: -1e6 }, roomy)
    expect(far.x).toBeCloseTo(fit.x + (ROOM + EDGE_SLACK) * fit.w)
    expect(far.y).toBeCloseTo(fit.y - (ROOM + EDGE_SLACK) * fit.h)
  })
  it('the room is at least a whole yard each way, and bounded', () => {
    expect(ROOM).toBeGreaterThanOrEqual(1)
    expect(ROOM).toBeLessThanOrEqual(3)
  })
  it('zoomed in, the room adds to the usual slack', () => {
    const zoomed = zoomAt(roomy, roomy, 2, 0.5, 0.5)
    const plain = clampView({ ...zoomed, x: 1e6 }, fit)
    expect(clampView({ ...zoomed, x: 1e6 }, roomy).x).toBeCloseTo(plain.x + ROOM * fit.w)
  })
  it('room never lets the view zoom out past Fit', () => {
    expect(clampView({ x: 0, y: 0, w: fit.w * 3, h: fit.h * 3 }, roomy).w).toBe(fit.w)
  })
  it('isFit: true only for the whole-yard view, not for one panned or zoomed away from it', () => {
    expect(isFit(fit, fit)).toBe(true)
    expect(isFit({ ...fit, x: fit.x + fit.w * 0.001 }, fit)).toBe(true)
    expect(isFit(panBy(roomy, roomy, 0.2, 0), fit)).toBe(false)
    expect(isFit(zoomAt(fit, fit, 1.5, 0.5, 0.5), fit)).toBe(false)
  })
})

describe('edgePush (edge auto-pan while a section is carried)', () => {
  const W = 400
  const H = 300
  it('is nothing away from the edges', () => {
    expect(edgePush(200, 150, W, H)).toEqual({ x: 0, y: 0 })
    expect(edgePush(EDGE_BAND, H - EDGE_BAND, W, H)).toEqual({ x: 0, y: 0 })
  })
  it('grows from 0 to 1 across the band, pointing at the near edge', () => {
    expect(edgePush(EDGE_BAND / 2, 150, W, H)).toEqual({ x: -0.5, y: 0 })
    expect(edgePush(W - EDGE_BAND / 4, 150, W, H)).toEqual({ x: 0.75, y: 0 })
    expect(edgePush(200, 0, W, H)).toEqual({ x: 0, y: -1 })
    expect(edgePush(0, H, W, H)).toEqual({ x: -1, y: 1 })
  })
  it('a pointer outside the box (a captured mouse) pushes fully, never more', () => {
    expect(edgePush(-80, 150, W, H)).toEqual({ x: -1, y: 0 })
    expect(edgePush(200, H + 500, W, H)).toEqual({ x: 0, y: 1 })
  })
  it('given how the pointer has moved since the press, an edge pushes only if the pointer went towards it', () => {
    // Picked up near the top edge and carried sideways: no creeping upwards.
    expect(edgePush(W - 10, 10, W, H, EDGE_BAND, { x: 50, y: 0 })).toEqual({ x: expect.closeTo(38 / 48), y: 0 })
    expect(edgePush(200, 10, W, H, EDGE_BAND, { x: 0, y: -5 })).toEqual({ x: 0, y: expect.closeTo(-38 / 48) })
    expect(edgePush(10, 10, W, H, EDGE_BAND, { x: 30, y: 30 })).toEqual({ x: 0, y: 0 })
  })
  it('a box too small for two bands uses a quarter of its size as the band', () => {
    expect(edgePush(50, 10, 100, 40)).toEqual({ x: 0, y: 0 })
    expect(edgePush(0, 0, 100, 40)).toEqual({ x: -1, y: -1 })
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

describe('slack past the edges on the Map page (Phase 29)', () => {
  const fit = fitView(content, 2)
  const zoomed = zoomAt(fit, fit, 2, 0.5, 0.5)
  const far = (v: View, f = fit) => ({
    right: clampView({ ...v, x: 1e6 }, f),
    left: clampView({ ...v, x: -1e6 }, f),
    down: clampView({ ...v, y: 1e6 }, f),
    up: clampView({ ...v, y: -1e6 }, f),
  })
  it('a zoomed view can travel a third of its own size past each edge, the same on all four sides', () => {
    const e = far(zoomed)
    expect(e.right.x + zoomed.w - (fit.x + fit.w)).toBeCloseTo(EDGE_SLACK * zoomed.w)
    expect(fit.x - e.left.x).toBeCloseTo(EDGE_SLACK * zoomed.w)
    expect(e.down.y + zoomed.h - (fit.y + fit.h)).toBeCloseTo(EDGE_SLACK * zoomed.h)
    expect(fit.y - e.up.y).toBeCloseTo(EDGE_SLACK * zoomed.h)
  })
  it('the slack scales with the view, so it is a third of the screen at every zoom', () => {
    for (const z of [1, 1.5, 3, MAX_ZOOM]) {
      const v = zoomAt(fit, fit, z, 0.5, 0.5)
      expect((clampView({ ...v, x: 1e6 }, fit).x + v.w - (fit.x + fit.w)) / v.w).toBeCloseTo(EDGE_SLACK)
    }
  })
  it('at Fit (full view) a drag moves the map too, and stops a third of the view past each edge', () => {
    const e = far(fit)
    expect(e.right).toEqual({ ...fit, x: expect.closeTo(fit.x + EDGE_SLACK * fit.w) })
    expect(e.left).toEqual({ ...fit, x: expect.closeTo(fit.x - EDGE_SLACK * fit.w) })
    expect(e.down).toEqual({ ...fit, y: expect.closeTo(fit.y + EDGE_SLACK * fit.h) })
    expect(e.up).toEqual({ ...fit, y: expect.closeTo(fit.y - EDGE_SLACK * fit.h) })
    expect(panBy(fit, fit, 0.2, -0.1)).toEqual({ ...fit, x: expect.closeTo(0.2 * fit.w), y: expect.closeTo(-0.1 * fit.h) })
    expect(panBy(fit, fit, 0.9, -0.9)).toEqual({ ...fit, x: expect.closeTo(EDGE_SLACK * fit.w), y: expect.closeTo(-EDGE_SLACK * fit.h) })
  })
  it('zooming out from the far edge returns the exact fitted view', () => {
    const edge = clampView({ ...zoomed, x: 1e6, y: 1e6 }, fit)
    let v: View | null = edge
    for (let i = 0; i < 4 && v; i++) v = stepZoom(v, fit, 1 / 1.5, 0.5, 0.5)
    expect(v).toBeNull()
    expect(stepZoom(edge, fit, 0.01, 0.9, 0.9)).toBeNull()
  })
  it('a pinch never snaps: zooming out to Fit size leaves the view where it was, in the slack', () => {
    const edge = clampView({ ...zoomed, x: 1e6, y: 1e6 }, fit)
    const out = zoomAt(edge, fit, 0.01, 0.9, 0.9)
    expect(out.w).toBe(fit.w)
    expect(isFit(out, fit)).toBe(false)
    expect(out).toEqual(clampView(out, fit))
  })
  it('with the yard given, a view never leaves it behind: at least two thirds of the view (or of the yard) stays over it', () => {
    const yard: View = { x: 60, y: 30, w: 80, h: 40 } // inset from the fit's edges
    const f = { ...fit, keep: yard }
    for (const z of [1, 1.2, 2, MAX_ZOOM]) {
      const v = zoomAt(f, f, z, 0.5, 0.5)
      for (const e of Object.values(far(v, f))) {
        const overX = Math.min(e.x + e.w, yard.x + yard.w) - Math.max(e.x, yard.x)
        const overY = Math.min(e.y + e.h, yard.y + yard.h) - Math.max(e.y, yard.y)
        expect(overX).toBeGreaterThanOrEqual((1 - EDGE_SLACK) * Math.min(e.w, yard.w) - 1e-6)
        expect(overY).toBeGreaterThanOrEqual((1 - EDGE_SLACK) * Math.min(e.h, yard.h) - 1e-6)
      }
    }
  })
  it('a section added out in the slack grows the fit to take it in, and the slack then starts past the new edge', () => {
    const a: Section = { id: 'a', yardId: 'y', name: 'A', prefix: 'A', rows: 2, bays: 4, facing: 'gate', x: 0, y: 0 }
    const b: Section = { ...a, id: 'b', name: 'B', prefix: 'B', rows: 1, bays: 3, x: 400, y: 0 }
    const fitOf = (sections: Section[]) => {
      const drawn = drawLayout(sections.flatMap(sectionBays), sections)
      const box = drawn.bounds // the Map page's box takes the yard's shape
      return { drawn, f: { ...fitView(box, box.w / box.h), keep: box } }
    }
    const before = fitOf([a]).f
    const { drawn, f: after } = fitOf([a, b])
    expect(after.keep.x + after.keep.w).toBeGreaterThan(before.keep.x + before.keep.w)
    for (const bay of drawn.bays.filter((x) => x.sectionId === 'b')) expect(showsRect(after, bay)).toBe(true)
    const right = clampView({ ...after, x: 1e6 }, after)
    expect(right.x + right.w - (after.keep.x + after.keep.w)).toBeCloseTo(EDGE_SLACK * after.w)
  })
})

describe('the editor keeps its room in both directions on a phone and a laptop (Phase 29)', () => {
  const yard: View = { x: 0, y: 0, w: 300, h: 180 }
  for (const [name, bw, bh] of [['phone 375x700', 375, 700], ['laptop 1200x700', 1200, 700]] as const) {
    it(`${name}: at Fit and at 4x, the view reaches a whole screen past each side (measured in screen px)`, () => {
      const fit: Fit = { ...fitViewAbove(yard, bw, bh, 84), room: ROOM }
      for (const z of [1, MAX_ZOOM]) {
        const v = zoomAt(fit, fit, z, 0.5, 0.5)
        const px = (yards: number) => (yards / v.w) * bw // yard units to screen px at this view
        const r = clampView({ ...v, x: 1e6, y: 1e6 }, fit)
        const l = clampView({ ...v, x: -1e6, y: -1e6 }, fit)
        expect(px(r.x + r.w - (fit.x + fit.w))).toBeGreaterThanOrEqual(bw * ROOM - 1e-6)
        expect(px(fit.x - l.x)).toBeGreaterThanOrEqual(bw * ROOM - 1e-6)
        expect((r.y + r.h - (fit.y + fit.h)) / v.h * bh).toBeGreaterThanOrEqual(bh * ROOM - 1e-6)
        expect(((fit.y - l.y) / v.h) * bh).toBeGreaterThanOrEqual(bh * ROOM - 1e-6)
      }
    })
  }
})
