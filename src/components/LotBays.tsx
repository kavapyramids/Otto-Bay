import { memo, type CSSProperties, type KeyboardEvent } from 'react'
import { STATUS_LABEL, carLabel, shownStatus, type ShownStatus } from '../domain/cars.ts'
import type { Car, Task } from '../domain/types.ts'
import { cleanBayName } from '../domain/yards.ts'
import { carIconName } from '../lib/carIcon.ts'
import type { Drawn } from '../lib/mapDraw.ts'
import { paint, softPaint } from '../lib/paint.ts'
import { bayLabel, bayState } from '../lib/slots.ts'
import { StatusBadge } from './CarStatus.tsx'

/**
 * The bays of the yard map: one keyboard-reachable button each (its name says the rego, the car, the place, the status and
 * "your job" when it is). Free bays show their number, taken ones the car from above in its own paint with the rego on it.
 * Redrawn only when the cars, tasks, pick or keyboard stop change, never while the map is panned or zoomed.
 */

const REGO_FIT = 30
/** A rego is at most this big in map units (a 6 letter rego is about 8). */
const REGO_MAX = 9
/**
 * A free bay with a name shows the name instead of its number, along the bay's long side (turned on its side in a nose-in bay, like a
 * rego). A letter is about this many font sizes wide, and the name keeps this much of the long side free; the font shrinks so a
 * 10 character name (the most allowed) fits, about 6.7 units. The full name and the code are in the bay's accessible name.
 */
const NAME_EM = 0.6
const NAME_PAD = 4

export interface BaysProps {
  drawn: Drawn
  parked: Map<string, Car>
  tasks: Task[]
  /** Regos with an open job for the signed-in groomer. */
  mineRegos: ReadonlySet<string>
  picked: string | null
  /** Index of the bay that holds the one tab stop. */
  stop: number
  hintId: string
  hinted: boolean
  onFocusBay: (index: number) => void
  onPickBay: (index: number) => void
  onKeyBay: (e: KeyboardEvent<SVGGElement>, index: number) => void
  /** The Bay picker: bays are named "<yard>, <bay>, free" and a bay taken by a car other than `own` is turned off. */
  choose?: Choose
  /** The Map key's pick: other cars are faded. */
  only?: ShownStatus | null
  /** Regos the Map's search matches: their bays are ringed. */
  marked?: ReadonlySet<string>
  /** The car being carried: hidden here, never unmounted (a finger's touch ends if what it started on goes). */
  lifted?: string | null
}

/** Choosing a bay for the car `own` in the yard called `yard` (keep one identity: this layer is redrawn only when its inputs change). */
export interface Choose {
  yard: string
  own: string
}

/** A car from above in its own paint with its rego on it, centred on (x, y); `turned` is nose-in. Also the car being carried (MoveCar.tsx). */
export function CarTop({ car, x, y, turned }: { car: Car; x: number; y: number; turned: boolean }) {
  const ink = paint(car.colour)
  const transform = `translate(${x} ${y})${turned ? ' rotate(-90)' : ''}`
  return (
    <g className="pointer-events-none">
      <use
        href="#carBody"
        transform={transform}
        style={
          {
            '--car-paint': softPaint(ink.fill),
            '--car-edge': ink.light ? 'var(--lot-edge-on-light)' : 'var(--lot-edge-on-dark)',
            '--car-glass': ink.light ? 0.24 : 0.4,
          } as CSSProperties
        }
      />
      <text
        transform={transform}
        textAnchor="middle"
        dominantBaseline="central"
        fontSize={Math.min(REGO_MAX, REGO_FIT / (0.6 * car.rego.length))}
        fontWeight={600}
        className="font-mono lot-rego"
        fill="var(--lot-name)"
        stroke="var(--lot-slab)"
        strokeWidth={2.6}
        paintOrder="stroke"
        strokeLinejoin="round"
      >
        {car.rego}
      </text>
    </g>
  )
}

function Bays({ drawn, parked, tasks, mineRegos, picked, stop, hintId, hinted, onFocusBay, onPickBay, onKeyBay, choose, only, marked, lifted }: BaysProps) {
  return (
    <>
      {drawn.bays.map((b, i) => {
        const { slot, x, y, w, h } = b
        const car = parked.get(`${slot.yardId}:${slot.code}`)
        const yours = !!car && mineRegos.has(car.rego)
        const shown = car ? shownStatus(car, tasks) : null
        const has = choose ? bayState(car, choose.own) : null
        const name = choose
          ? `${choose.yard}, ${bayLabel(slot, true)}, ${has === 'free' ? 'free' : has === 'own' ? "this car's bay" : `taken by ${carLabel(car!)}`}`
          : car
          ? `${carLabel(car)}, ${carIconName(car)}, ${bayLabel(slot, true)}, ${STATUS_LABEL[shown!]}${yours ? ', your job' : ''}`
          : `Empty, ${bayLabel(slot, true)}`
        const faded = !!only && !!shown && shown !== only
        const named = cleanBayName(slot.name)
        return (
          <g
            // Position too: a layout being edited can repeat a code until it is fixed (saving refuses it).
            key={`${slot.code}:${i}`}
            data-bay={slot.code}
            role="button"
            data-i={i}
            tabIndex={i === stop ? 0 : -1}
            onFocus={() => onFocusBay(i)}
            aria-label={name}
            aria-pressed={slot.code === picked}
            aria-disabled={has === 'taken' || undefined}
            aria-describedby={i === stop && !hinted ? hintId : undefined}
            className={`${has === 'taken' ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'} ${car && car.rego === lifted ? '[&>:not(rect)]:opacity-0' : faded ? 'opacity-25' : ''} outline-none [&:focus-visible>rect]:stroke-(--lot-name) [&:focus-visible>rect]:stroke-[3px]`}
            onClick={() => onPickBay(i)}
            onKeyDown={(e) => onKeyBay(e, i)}
          >
            {/* The whole bay and its painted lines are the target, so a tap on a line still lands on a bay. */}
            <rect x={x - 1} y={y - 1} width={w + 2} height={h + 2} rx={3} fill="transparent" />
            {has === 'free' && <rect x={x} y={y} width={w} height={h} rx={2} fill="var(--lot-select)" fillOpacity={0.2} stroke="var(--lot-select)" strokeWidth={2} pointerEvents="none" />}
            {has === 'taken' && <rect x={x} y={y} width={w} height={h} fill="url(#lotTaken)" fillOpacity={0.45} pointerEvents="none" />}
            {car ? (
              <CarTop car={car} x={x + w / 2} y={y + h / 2} turned={slot.vertical} />
            ) : (
              <text
                transform={`translate(${x + w / 2} ${y + h / 2 + 0.6})${named && slot.vertical ? ' rotate(-90)' : ''}`}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={named ? Math.min(12, (Math.max(w, h) - NAME_PAD) / (NAME_EM * named.length)) : 12}
                fontWeight={600}
                className="font-display lot-text pointer-events-none"
                fill={has ? 'var(--lot-name)' : 'var(--lot-label)'}
              >
                {named ?? b.number}
              </text>
            )}
            {car && marked?.has(car.rego) && (
              <g data-match aria-hidden pointerEvents="none" fill="none">
                <rect x={x - 1.6} y={y - 1.6} width={w + 3.2} height={h + 3.2} rx={4.6} stroke="var(--lot-halo)" strokeWidth={4.6} />
                <rect x={x - 1.6} y={y - 1.6} width={w + 3.2} height={h + 3.2} rx={4.6} stroke="var(--lot-select)" strokeWidth={2.6} />
              </g>
            )}
            {car && shown && <StatusBadge status={shown} cx={x + w - 1.5} cy={y + 1.5} />}
            {yours && (
              <g data-pin className="pointer-events-none" aria-hidden transform={`translate(${x + 5.5} ${y + h - 2.5})`}>
                <path
                  d="M0 -8.5a5.6 5.6 0 0 1 5.6 5.6c0 3.8-5.6 8.6-5.6 8.6s-5.6-4.8-5.6-8.6A5.6 5.6 0 0 1 0 -8.5z"
                  fill="var(--lot-select)"
                  stroke="var(--lot-halo)"
                  strokeWidth="1.1"
                />
                <circle cx="0" cy="-3" r="1.9" fill="var(--lot-halo)" />
              </g>
            )}
          </g>
        )
      })}
    </>
  )
}

export default memo(Bays)
