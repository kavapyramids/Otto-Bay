import type { Slot } from '../domain/types.ts'
import type { Rect } from './mapDraw.ts'

export type BayKey = 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight' | 'Home' | 'End'

/** The bay sizes drawn by BayMap (44 by 26, turned on its side when vertical), so centres match what is on screen. */
const LONG = 44
const SHORT = 26
/** Two centres closer than this on the travel axis are level, not ahead (bays in one row share a centre line). */
const LEVEL = 0.5
/** Sideways drift counts this much more than distance ahead, so "down" prefers the bay underneath over a nearer one off to the side. */
const SIDEWAYS_COST = 2

/** A point this close to a bay (map units, about half an aisle) counts as over it. Tune it here if drops feel too grabby or too fussy on a real phone. */
export const SNAP_REACH = 12

/** The bay a carried car would drop in: the one the point is in (its number and lines too), else the nearest within SNAP_REACH, else none. */
export function snapBay<B extends Rect>(bays: B[], at: { x: number; y: number }): B | null {
  let best: B | null = null
  let nearest = SNAP_REACH
  for (const b of bays) {
    const away = Math.hypot(Math.max(b.x - at.x, 0, at.x - b.x - b.w), Math.max(b.y - at.y, 0, at.y - b.y - b.h))
    if (away > nearest || (best && away === nearest)) continue
    best = b
    nearest = away
  }
  return best
}

const centre = (s: Slot) => ({ x: s.x + (s.vertical ? SHORT : LONG) / 2, y: s.y + (s.vertical ? LONG : SHORT) / 2 })

/**
 * Where the keyboard goes next on the drawn yard map: an arrow moves to the nearest bay ahead in that direction (by drawn
 * position, whatever section it is in) and stays put at an edge; Home and End go to the first and last bay in the list.
 * Returns an index into `slots`, or -1 for an empty yard. A start index outside the list counts as the nearest end.
 */
export function nextBayIndex(slots: Slot[], from: number, key: BayKey): number {
  if (slots.length === 0) return -1
  const here = Math.min(Math.max(from, 0), slots.length - 1)
  if (key === 'Home') return 0
  if (key === 'End') return slots.length - 1
  const o = centre(slots[here])
  const ahead = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[key]
  let best = here
  let bestCost = Infinity
  let bestInCone = false
  slots.forEach((s, i) => {
    if (i === here) return
    const c = centre(s)
    const along = (c.x - o.x) * ahead[0] + (c.y - o.y) * ahead[1]
    if (along <= LEVEL) return
    const across = Math.abs((c.x - o.x) * ahead[1] + (c.y - o.y) * ahead[0])
    // A bay within 45 degrees of straight ahead always beats one outside it; the others only count when nothing is in line.
    const inCone = across <= along
    const cost = along + SIDEWAYS_COST * across
    if ((inCone && !bestInCone) || (inCone === bestInCone && cost < bestCost)) {
      best = i
      bestCost = cost
      bestInCone = inCone
    }
  })
  return best
}
