import type { Car, Slot, Staff, Yard } from '../domain/types.ts'

/** Miles Toyota CBD staff (plan section 1). First names only. */
export const STAFF: Staff[] = [
  { id: 'rj', name: 'RJ', role: 'gm', rank: 3 },
  { id: 'tracy', name: 'Tracy', role: 'manager', rank: 2 },
  { id: 'rosie', name: 'Rosie', role: 'sales', rank: 1 },
  { id: 'martin', name: 'Martin', role: 'sales', rank: 1 },
  { id: 'tama', name: 'Tama', role: 'sales', rank: 1 },
  { id: 'kiz', name: 'Kiz', role: 'sales', rank: 1 },
  { id: 'jean', name: 'Jean', role: 'sales', rank: 1 },
  { id: 'eyad', name: 'Eyad', role: 'groomer', rank: 0 },
]

export const YARDS: Yard[] = [
  { id: 'main', name: 'Main' },
  { id: 'moorhouse', name: 'Moorhouse' },
  { id: 'st-david', name: 'St David St' },
]

/**
 * Stand-in layout using the v0.1.0 demo's scheme: a left fence (L-n, side-on), middle rows (Mr-n, nose-in)
 * and right rows (Rr-n, side-on). Positions are in the demo's pixel grid.
 * ponytail: stand-in sizes until Karlos measures the real yards; real counts are a data change only.
 */
function standInSlots(yardId: string, fence: number, middle: [rows: number, cols: number], right: [rows: number, cols: number]): Slot[] {
  const slots: Slot[] = []
  for (let i = 0; i < fence; i++) slots.push({ yardId, code: `L-${i + 1}`, x: 14, y: 30 + i * 62, vertical: false })
  for (let r = 0; r < middle[0]; r++)
    for (let c = 0; c < middle[1]; c++)
      slots.push({ yardId, code: `M${r + 1}-${c + 1}`, x: 110 + c * 40, y: 60 + r * 150, vertical: true })
  for (let r = 0; r < right[0]; r++)
    for (let c = 0; c < right[1]; c++)
      slots.push({ yardId, code: `R${r + 1}-${c + 1}`, x: 310 + r * 80, y: 30 + c * 62, vertical: false })
  return slots
}

export const SLOTS: Slot[] = [
  ...standInSlots('main', 6, [3, 4], [3, 6]),
  ...standInSlots('moorhouse', 4, [2, 4], [2, 5]),
  ...standInSlots('st-david', 0, [2, 3], [1, 6]),
]

/** Made-up regos only. */
export const CARS: Car[] = [
  { rego: 'GBA101', make: 'Toyota RAV4', colour: 'White', yardId: 'main', slot: 'L-1' },
  { rego: 'GBA202', make: 'Toyota Corolla', colour: 'Red', yardId: 'main', slot: 'M1-2' },
  { rego: 'GBA303', make: 'Toyota Hilux', colour: 'Black', yardId: 'main', slot: 'R2-4' },
  { rego: 'GBB404', make: 'Toyota Yaris', colour: 'Blue', yardId: 'moorhouse', slot: 'M1-1' },
  { rego: 'GBB505', make: 'Toyota Land Cruiser', colour: 'Silver', yardId: 'moorhouse', slot: 'R1-3' },
  { rego: 'GBC606', make: 'Toyota Camry', colour: 'Grey', yardId: 'st-david', slot: 'R1-2' },
]
