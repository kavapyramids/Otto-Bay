/** The zoom maths of the yard map, kept apart from the component so they can be tested. A view is an SVG viewBox. */
export interface View {
  x: number
  y: number
  w: number
  h: number
}

/** The most a person can zoom in: a bay is comfortably tappable at 4x. */
export const MAX_ZOOM = 4
/** How far past the yard's edge a zoomed view may go, as a share of what is zoomed away (so any bay can be brought clear of the details sheet). */
const SLACK = 0.75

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

/** Keeps a view between Fit and MAX_ZOOM, in the fit view's shape, and not drifting off the yard. */
export function clampView(v: View, fit: View): View {
  const w = Math.min(fit.w, Math.max(fit.w / MAX_ZOOM, v.w))
  const h = (w * fit.h) / fit.w
  const sx = (fit.w - w) * SLACK
  const sy = (fit.h - h) * SLACK
  return {
    x: Math.min(fit.x + fit.w - w + sx, Math.max(fit.x - sx, v.x)),
    y: Math.min(fit.y + fit.h - h + sy, Math.max(fit.y - sy, v.y)),
    w,
    h,
  }
}

/** Zooms by `factor` (above 1 zooms in) keeping the point at (fx, fy), as shares of the box, where it is. */
export function zoomAt(v: View, fit: View, factor: number, fx: number, fy: number): View {
  const w = Math.min(fit.w, Math.max(fit.w / MAX_ZOOM, v.w / factor))
  const h = (w * fit.h) / fit.w
  return clampView({ x: v.x + fx * (v.w - w), y: v.y + fy * (v.h - h), w, h }, fit)
}

/** Moves the view by (dfx, dfy), as shares of the view's own size. */
export function panBy(v: View, fit: View, dfx: number, dfy: number): View {
  return clampView({ ...v, x: v.x + dfx * v.w, y: v.y + dfy * v.h }, fit)
}

/** Puts the yard point (px, py) at (fx, fy) of the box, zooming in to at least `minZoom` (never out). */
export function centerOn(v: View, fit: View, px: number, py: number, fx: number, fy: number, minZoom: number): View {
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

/** One finger scrolls the page until the map is zoomed in; then the map takes it. Two fingers are guarded separately (the page never pinch-zooms). */
export function touchActionFor(zoomed: boolean): 'pan-y' | 'none' {
  return zoomed ? 'none' : 'pan-y'
}

/** A plain wheel scrolls the page. Ctrl or Cmd plus the wheel (a trackpad pinch arrives that way) zooms the map. */
export function wheelZooms(e: { ctrlKey: boolean; metaKey: boolean }): boolean {
  return e.ctrlKey || e.metaKey
}

/** A one-pointer drag moves the map only when it is zoomed in; at Fit it leaves the page to scroll. */
export function dragPans(zoomed: boolean): boolean {
  return zoomed
}
