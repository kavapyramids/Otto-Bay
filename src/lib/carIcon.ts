import { bodyTypeOf, BODY_TYPE_LABEL } from '../domain/bodyType.ts'
import type { Car } from '../domain/types.ts'

/** The car icon's drawing box is 48 by 20 (see CarIcon.tsx): its width over its height. */
export const CAR_ICON_ASPECT = 48 / 20

/** "White ute", "Silver SUV", "Red car" when the shape isn't known. */
export function carIconName(car: Pick<Car, 'make' | 'colour' | 'bodyType'>): string {
  const shape = bodyTypeOf(car)
  const word = shape === 'unknown' ? 'car' : shape === 'suv' ? 'SUV' : BODY_TYPE_LABEL[shape].toLowerCase()
  return `${car.colour} ${word}`
}
