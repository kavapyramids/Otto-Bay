/** The zoom maths of the yard map, kept apart from the component so they can be tested. A view is an SVG viewBox. */
export interface View {
  x: number
  y: number
  w: number
  h: number
}

/** A fitted (whole-yard) view, with any spare room the view may be panned into past its edges, as a share of its size each way. */
export interface Fit extends View {
  room?: number
  /** The yard's own bounds: when given, a view always keeps most of itself over them, so it can't be left in empty ground (the Map page). */
  keep?: View
}

/** The most a person can zoom in: a bay is comfortably tappable at 4x. */
export const MAX_ZOOM = 4
/** How far past the yard's edge the view may go, as a share of the view's own size (the same feel at every zoom, Fit included). */
export const EDGE_SLACK = 1 / 3
/** The layout editor's spare room (Phase 28): a whole-yard view of empty ground past each edge, to drag sections clear of the others. */
export const ROOM = 1
/** Edge auto-pan: a carried section near the map box's edge (this many px) pans the view that way. */
export const EDGE_BAND = 48

/** The whole yard, grown on its short side to the box's shape (width over height) so nothing is cut off or stretched. */
export function fitView(content: View, aspect: number): View {
  if (!(aspect > 0)) return content // not measured yet (0 or NaN)
  if (content.w / content.h > aspect) {
    const h = content.w / aspect
    return { x: content.x, y: content.y - (h - content.h) / 2, w: content.w, h }
  }
  const w = content.h * aspect
  return { x: content.x - (w - content.w) / 2, y: content.y, w, h: content.h }
}

/**
 * Like fitView for a box `width` by `height` px, but the yard is fitted into the box less its bottom `room` px, and the view is
 * grown by that much at the bottom (same shape as the box). Controls laid over the bottom of the box then never cover the yard.
 */
export function fitViewAbove(content: View, width: number, height: number, room: number): View {
  if (!(width > 0 && height > room)) return fitView(content, width / height)
  const fit = fitView(content, width / (height - room))
  return { ...fit, h: fit.h + (room * fit.w) / width }
}

/** The lowest and highest start of a view `size` long on one axis: past the fit by its slack and any room, but over the yard (`keep`) by most of itself. */
function axisRange(size: number, fitLo: number, fitSize: number, room: number, keep?: [number, number]): [number, number] {
  const slack = EDGE_SLACK * size + room * fitSize
  let lo = fitLo - slack
  let hi = fitLo + fitSize - size + slack
  if (keep) {
    const shown = (1 - EDGE_SLACK) * Math.min(size, keep[1])
    lo = Math.max(lo, keep[0] + shown - size)
    hi = Math.min(hi, keep[0] + keep[1] - shown)
  }
  return [lo, hi]
}

/** Keeps a view between Fit and MAX_ZOOM, in the fit view's shape, and not drifting off the yard (past its slack and spare room, if it has any). */
export function clampView(v: View, fit: Fit): View {
  const w = Math.min(fit.w, Math.max(fit.w / MAX_ZOOM, v.w))
  const h = (w * fit.h) / fit.w
  const room = fit.room ?? 0
  const [x0, x1] = axisRange(w, fit.x, fit.w, room, fit.keep && [fit.keep.x, fit.keep.w])
  const [y0, y1] = axisRange(h, fit.y, fit.h, room, fit.keep && [fit.keep.y, fit.keep.h])
  return { x: Math.min(x1, Math.max(x0, v.x)), y: Math.min(y1, Math.max(y0, v.y)), w, h }
}

/** Zooms by `factor` (above 1 zooms in) keeping the point at (fx, fy), as shares of the box, where it is. */
export function zoomAt(v: View, fit: Fit, factor: number, fx: number, fy: number): View {
  const w = Math.min(fit.w, Math.max(fit.w / MAX_ZOOM, v.w / factor))
  const h = (w * fit.h) / fit.w
  return clampView({ x: v.x + fx * (v.w - w), y: v.y + fy * (v.h - h), w, h }, fit)
}

/**
 * zoomAt for the - / + buttons and Ctrl + wheel: zooming all the way out on the Map page gives the whole yard back (null, as "Whole
 * yard" does), not a view left in the slack. The editor keeps its place in its room. A pinch uses zoomAt, so it never snaps.
 */
export function stepZoom(v: View, fit: Fit, factor: number, fx: number, fy: number): View | null {
  const next = zoomAt(v, fit, factor, fx, fy)
  return factor < 1 && next.w === fit.w && !fit.room ? null : next
}

/** Moves the view by (dfx, dfy), as shares of the view's own size. */
export function panBy(v: View, fit: Fit, dfx: number, dfy: number): View {
  return clampView({ ...v, x: v.x + dfx * v.w, y: v.y + dfy * v.h }, fit)
}

/** Edge auto-pan on the Map page: panBy that stops at the whole yard's edges, so at Fit a carried car never drags the map along. */
export function carryPan(v: View, fit: Fit, dfx: number, dfy: number): View {
  const step = (d: number, start: number, size: number, lo: number, whole: number) =>
    d > 0 ? Math.min(d * size, Math.max(0, lo + whole - size - start)) : Math.max(d * size, Math.min(0, lo - start))
  const dx = step(dfx, v.x, v.w, fit.x, fit.w)
  const dy = step(dfy, v.y, v.h, fit.y, fit.h)
  return dx || dy ? { ...v, x: v.x + dx, y: v.y + dy } : v
}

/** Puts the yard point (px, py) at (fx, fy) of the box, zooming in to at least `minZoom` (never out). */
export function centerOn(v: View, fit: Fit, px: number, py: number, fx: number, fy: number, minZoom: number): View {
  const w = Math.min(v.w, fit.w / minZoom)
  const h = (w * fit.h) / fit.w
  return clampView({ x: px - fx * w, y: py - fy * h, w, h }, fit)
}

/** Whether a rectangle of the yard (a bay) lies wholly inside the view, with `margin` yard units to spare. */
export function showsRect(v: View, r: View, margin = 0): boolean {
  return r.x - margin >= v.x && r.y - margin >= v.y && r.x + r.w + margin <= v.x + v.w && r.y + r.h + margin <= v.y + v.h
}

/** Whether the view is zoomed in past Fit (a little tolerance for float noise). */
export function isZoomed(v: View, fit: View): boolean {
  return fit.w / v.w > 1.01
}

/** A plain wheel scrolls the page. Ctrl or Cmd plus the wheel (a trackpad pinch arrives that way) zooms the map. */
export function wheelZooms(e: { ctrlKey: boolean; metaKey: boolean }): boolean {
  return e.ctrlKey || e.metaKey
}

/** Whether the view is the whole yard: not zoomed in and not panned away (a hair of float noise allowed). */
export function isFit(v: View, fit: View): boolean {
  return !isZoomed(v, fit) && Math.abs(v.x - fit.x) <= fit.w * 0.01 && Math.abs(v.y - fit.y) <= fit.h * 0.01
}

/** How far into the edge band one coordinate is: -1 at or past the start, 1 at or past the end, 0 clear of both. */
function push(p: number, size: number, band: number): number {
  const b = Math.min(band, size / 4)
  if (p < b) return -Math.min(1, (b - p) / b)
  if (p > size - b) return Math.min(1, (p - (size - b)) / b)
  return 0
}

/**
 * Edge auto-pan: how hard a pointer at (x, y) px in a `width` by `height` box pushes the view each way (-1 to 1; 0 away from the edges).
 * Given `moved` (how far the pointer has gone since the press), an edge pushes only if the pointer went towards it, so a section
 * picked up near an edge doesn't set the view creeping that way.
 */
export function edgePush(x: number, y: number, width: number, height: number, band = EDGE_BAND, moved?: { x: number; y: number }): { x: number; y: number } {
  const toward = (p: number, d: number | undefined) => (d === undefined || Math.sign(d) === Math.sign(p) ? p : 0)
  return { x: toward(push(x, width, band), moved?.x), y: toward(push(y, height, band), moved?.y) }
}
