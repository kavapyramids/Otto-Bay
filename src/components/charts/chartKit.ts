/** Shared bits for the hand-drawn Reports charts (Phase 32). Colours are the brand's series tokens (docs/brand/brand-guide.md). */

/** By colour slot: the first three groomers, then Other (domain/reports.ts NAMED_SERIES). */
export const SERIES_COLOUR = ['var(--color-series-1)', 'var(--color-series-2)', 'var(--color-series-3)', 'var(--color-series-other)']
/** The same slots on the inverted panel. */
export const PANEL_SERIES_COLOUR = [
  'var(--color-panel-inverse-series-1)',
  'var(--color-panel-inverse-series-2)',
  'var(--color-panel-inverse-series-3)',
  'var(--color-panel-inverse-series-other)',
]

export const INK = 'var(--color-ink)'
export const MUTED = 'var(--color-ink-muted)'
export const LINE = 'var(--color-line)'
export const SURFACE = 'var(--color-surface)'
/** Chart text: 12px Inter, as the mock-up. */
export const FONT = 12

export const f1 = (n: number): number => Math.round(n * 10) / 10

/** A column growing up from `yBase` to `yTop`, its top corners rounded (4px data end). */
export function topRound(x: number, yTop: number, w: number, yBase: number, r = 4): string {
  const rr = Math.max(0, Math.min(r, (yBase - yTop) / 2, w / 2))
  return `M${x},${yBase}V${f1(yTop + rr)}Q${x},${yTop} ${f1(x + rr)},${yTop}H${f1(x + w - rr)}Q${f1(x + w)},${yTop} ${f1(x + w)},${f1(yTop + rr)}V${yBase}Z`
}

/** A column hanging down from `yBase` to `yBottom`, its bottom corners rounded. */
export function bottomRound(x: number, yBase: number, w: number, yBottom: number, r = 4): string {
  const rr = Math.max(0, Math.min(r, (yBottom - yBase) / 2, w / 2))
  return `M${x},${yBase}V${f1(yBottom - rr)}Q${x},${yBottom} ${f1(x + rr)},${yBottom}H${f1(x + w - rr)}Q${f1(x + w)},${yBottom} ${f1(x + w)},${f1(yBottom - rr)}V${yBase}Z`
}

/**
 * Whether column `i` of `n` gets its label: every one when they fit, else every `step`th counted back from the last
 * (so "Today" or the latest hour is always labelled). `room` is the slot width in px, `need` a label's width.
 */
export function showLabel(i: number, n: number, room: number, need: number): boolean {
  const step = Math.max(1, Math.ceil(need / room))
  const every = step > 1 && n > 14 ? 7 : step
  return (n - 1 - i) % every === 0
}

/** A round axis top: the next multiple of `step` at or above `max`, at least `step`. */
export const niceTop = (max: number, step: number): number => Math.max(step, Math.ceil(max / step) * step)

/**
 * Vertical layout of the "When work happens" chart. The captions ("Started" at the top, "Finished" at the bottom) get
 * their own rows, and the count above the tallest bar and the one under the deepest bar get theirs, so none of the four
 * can meet. Everything is in SVG px.
 */
export function hoursLayout() {
  const H = 262
  const axis = 26 // hour labels along the bottom
  const caption = 16 // one caption row
  const countRoom = 18 // a count label and the gap above or below its bar
  const top = caption + countRoom
  const bottom = H - axis - caption - countRoom
  const half = (bottom - top) / 2
  return {
    H,
    top,
    half,
    mid: top + half,
    startedCaptionY: 12,
    finishedCaptionY: H - axis - 4,
    /** Where a count label sits relative to the tallest bar end (baseline offset). */
    countAbove: 6,
    countBelow: 14,
    axisY: H - 6,
  }
}
