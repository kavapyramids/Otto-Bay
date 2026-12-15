import { Ban, Tag } from 'lucide-react'
import { carLabel } from '../domain/cars.ts'
import type { Car } from '../domain/types.ts'
import { paint } from '../lib/paint.ts'

const PLATE_BOX = 'inline-flex items-stretch rounded-sm border border-ink font-mono text-[15px] leading-[26px] font-semibold tracking-[0.04em] whitespace-nowrap uppercase'

/** A car's rego on a plate; a car with no rego shows a dashed "Stock 40217" plate (Phase 35). Not a link: the row it sits in is the target. */
export function CarPlate({ car }: { car: Pick<Car, 'rego' | 'registered'> }) {
  if (car.registered !== false) return <span className={`${PLATE_BOX} bg-surface px-1.5 text-ink`}>{carLabel(car)}</span>
  return (
    <span className={`${PLATE_BOX} border-dashed bg-surface-alt text-ink`}>
      <span className="border-r border-dashed border-ink px-1.5 font-sans text-xs tracking-normal text-ink-muted normal-case">Stock</span>
      <span className="px-1.5">{car.rego}</span>
    </span>
  )
}

/** The paint swatch and the colour's name: the name is always there, so the swatch is never the only signal. */
export function ColourName({ colour }: { colour: string }) {
  return (
    <span className="inline-flex items-center gap-2">
      <span aria-hidden className="size-3.5 shrink-0 rounded-[3px] border border-field" style={{ background: paint(colour).fill }} />
      {colour}
    </span>
  )
}

/** The Sold or Unavailable flag: an icon and a word, a filled tag for Sold and a dashed outline for Unavailable. */
export function FlagTag({ flag }: { flag: 'Sold' | 'Unavailable' }) {
  const Icon = flag === 'Sold' ? Tag : Ban
  const look = flag === 'Sold' ? 'bg-ink text-surface' : 'border border-dashed border-ink-muted text-ink'
  return (
    <span className={`inline-flex items-center gap-1 rounded-[3px] px-[7px] py-px pl-[5px] text-[13px] font-semibold whitespace-nowrap ${look}`}>
      <Icon className="size-3.5" aria-hidden />
      {flag}
    </span>
  )
}
