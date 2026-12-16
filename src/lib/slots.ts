import { carLabel } from '../domain/cars.ts'
import type { Car, Slot, Yard } from '../domain/types.ts'
import { cleanBayName } from '../domain/yards.ts'

/** Plain words for a slot code (v0.1.0 scheme): L-3 is the fence, M1-2 a middle row, R2-4 a side row. */
export function slotLabel(code: string): string {
  const [row, bay] = code.split('-')
  if (row === 'L') return `fence, bay ${bay}`
  return `${row.startsWith('M') ? 'middle row' : 'row'} ${row.slice(1)}, bay ${bay}`
}

type Named = Pick<Slot, 'code' | 'name'>

/**
 * A bay as people read it (Phase 28), the one place that decides: its name when it has one ("Wash"; with `withCode`, "Wash (M1-3)",
 * for titles and lists where the code says which bay), else the plain words for its code, as before.
 */
export function bayLabel(slot: Named, withCode = false): string {
  const name = cleanBayName(slot.name)
  return !name ? slotLabel(slot.code) : withCode ? `${name} (${slot.code})` : name
}

/** A bay by its code, for short lines on the map: "R1-4", or "Wash (M1-3)" when the bay has a name. */
export const bayCode = (slot: Named): string => (cleanBayName(slot.name) ? bayLabel(slot, true) : slot.code)

/** A pop-up title's bay: "bay M1-3", or "Wash (M1-3)" when the bay has a name. */
export const bayTitle = (slot: Named): string => (cleanBayName(slot.name) ? bayCode(slot) : `bay ${slot.code}`)

/** Where a car is parked, e.g. "Moorhouse, row 2, bay 4". Give the slots to use a bay's name: "Moorhouse, Wash (M1-3)". */
export function carPlace(car: Pick<Car, 'yardId' | 'slot'> & { awayNote?: string | null }, yards: Yard[], slots: Slot[] = []): string {
  if (!car.yardId || !car.slot) return car.awayNote ? `Away: ${car.awayNote}` : 'Not in a yard'
  const yard = yards.find((y) => y.id === car.yardId)?.name ?? car.yardId
  const slot = slots.find((s) => s.yardId === car.yardId && s.code === car.slot)
  return `${yard}, ${slot ? bayLabel(slot, true) : slotLabel(car.slot)}`
}

/** The question before a car moves on the map. Both yards are named only when the car changes yard. */
export function moveQuestion(car: Pick<Car, 'rego' | 'registered' | 'yardId' | 'slot'>, to: Slot, yards: Yard[], slots: Slot[]): string {
  const same = car.yardId === to.yardId
  const bay = (yardId: string, slot: Named) => `${same ? '' : `${yards.find((y) => y.id === yardId)?.name ?? yardId} `}${bayCode(slot)}`
  if (!car.yardId || !car.slot) return `Move ${carLabel(car)} to ${bay(to.yardId, to)}?`
  const from = slots.find((s) => s.yardId === car.yardId && s.code === car.slot) ?? { code: car.slot }
  return `Move ${carLabel(car)} from ${bay(car.yardId, from)} to ${bay(to.yardId, to)}?`
}

/**
 * Who has a bay, when a person is choosing a bay for the car `own` (the Bay picker and the rule behind the old Bay drop-down):
 * free, this car's own bay, or taken by another car. Only a free or own bay can be chosen; the database holds the same rule.
 */
export const bayState = (car: Pick<Car, 'rego'> | undefined, own: string): 'free' | 'own' | 'taken' =>
  !car ? 'free' : car.rego === own ? 'own' : 'taken'
