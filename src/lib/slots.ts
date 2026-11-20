import type { Car, Yard } from '../domain/types.ts'

/** Plain words for a slot code (v0.1.0 scheme): L-3 is the fence, M1-2 a middle row, R2-4 a side row. */
export function slotLabel(code: string): string {
  const [row, bay] = code.split('-')
  if (row === 'L') return `fence, bay ${bay}`
  return `${row.startsWith('M') ? 'middle row' : 'row'} ${row.slice(1)}, bay ${bay}`
}

/** Where a car is parked, e.g. "Moorhouse, row 2, bay 4". */
export function carPlace(car: Pick<Car, 'yardId' | 'slot'>, yards: Yard[]): string {
  if (!car.yardId || !car.slot) return 'Not in a yard'
  const yard = yards.find((y) => y.id === car.yardId)?.name ?? car.yardId
  return `${yard}, ${slotLabel(car.slot)}`
}
