import { bodyTypeOf, BODY_TYPE_LABEL, type CarShape } from '../domain/bodyType.ts'
import type { Car } from '../domain/types.ts'
import { paint } from '../lib/paint.ts'

/** The icon's drawing box: side view, nose to the right. Width over height. */
const BOX = { x: 0, y: 3, w: 48, h: 20 }
export const CAR_ICON_ASPECT = BOX.w / BOX.h

/** Body outlines and window panes, original shapes. Wheels are drawn on top, same for every shape. */
const SHAPES: Record<CarShape, { body: string; windows: string[]; pillars?: string; tray?: string; wheel: number }> = {
  hatch: {
    body: 'M6 18V13.5L10 7.5Q10.5 7 12 7H25Q27 7 28.5 8.5L34 12.5L42 13.5Q44 14 44 15.5V18Z',
    windows: ['M12.5 9H24.5L29 12H10Z'],
    wheel: 3.4,
  },
  sedan: {
    body: 'M2 18V13Q2 12 3.5 12L9 11.5L13 7Q14 6 15.5 6H29Q31 6 32.5 7.5L36 11.5L44 13Q46 13.5 46 15V18Z',
    windows: ['M15 7.5H28.5L33 11H11.5Z'],
    wheel: 3.4,
  },
  suv: {
    body: 'M3 18V8Q3 4.5 6 4.5H29L34 11L43 12.5Q45 13 45 15V18Z',
    windows: ['M6.5 7H28.5L32.5 11H5.5Z'],
    wheel: 3.8,
  },
  ute: {
    body: 'M2 18V11H20V7Q20 5.5 22 5.5H31Q32.5 5.5 33.5 6.5L38 11L45 12.5Q46.5 13 46.5 15V18Z',
    windows: ['M22.5 7.2H31L35 11H22.5Z'],
    tray: 'M3.5 13.5H18.5',
    wheel: 3.6,
  },
  van: {
    body: 'M2 18V6Q2 4.5 3.5 4.5H34Q36 4.5 37 5.5L42 11Q44 11.5 45 13V18Z',
    windows: ['M5 7H26.5V10.5H5Z', 'M30 7H34L38.5 11H30Z'],
    wheel: 3.4,
  },
  people_mover: {
    body: 'M3 18V12Q3 10 5 9L9 7Q12 4.5 17 4.5H29Q32 4.5 34 6.5L39 11L44 12.5Q46 13 46 15V18Z',
    windows: ['M7 8.2H30.5L34.5 11H6.5Z'],
    pillars: 'M16.5 8.2V11M24 8.2V11',
    wheel: 3.4,
  },
  // No windows: a plain rounded body, so "not sure" never looks like a claim about the car.
  unknown: {
    body: 'M3 18V14Q3 11.5 6 11L12 9Q15 6 19 6H28Q31 6 33.5 8.5L36 10.5L42 11.5Q45 12 45 15V18Z',
    windows: [],
    wheel: 3.4,
  },
}

/** "White ute", "Silver SUV", "Red car" when the shape isn't known. */
export function carIconName(car: Pick<Car, 'make' | 'colour' | 'bodyType'>): string {
  const shape = bodyTypeOf(car)
  const word = shape === 'unknown' ? 'car' : shape === 'suv' ? 'SUV' : BODY_TYPE_LABEL[shape].toLowerCase()
  return `${car.colour} ${word}`
}

interface CarIconProps {
  car: Pick<Car, 'make' | 'colour' | 'bodyType'>
  /** Height in px; the width follows. */
  size?: number
  /** Where the words beside it already say the colour and type: hidden from screen readers. Otherwise it has a name. */
  decorative?: boolean
  /** The outline and window colour. The default is the page ink; on a painted bay the map passes the text colour, so a black car still shows. */
  edge?: string
  className?: string
}

/** A small drawn side view of the car's body type, filled with its paint. Seven shapes: six body types and a neutral one. */
export default function CarIcon({ car, size = 20, decorative = false, edge = 'var(--color-ink)', className }: CarIconProps) {
  const shape = SHAPES[bodyTypeOf(car)]
  const fill = paint(car.colour).fill
  const wheel = (cx: number) => (
    <g key={cx}>
      <circle cx={cx} cy={18.5} r={shape.wheel} fill={edge} />
      <circle cx={cx} cy={18.5} r={1.1} fill={fill} />
    </g>
  )
  return (
    <svg
      viewBox={`${BOX.x} ${BOX.y} ${BOX.w} ${BOX.h}`}
      width={size * CAR_ICON_ASPECT}
      height={size}
      className={className}
      role={decorative ? undefined : 'img'}
      aria-label={decorative ? undefined : carIconName(car)}
      aria-hidden={decorative || undefined}
      focusable="false"
      data-shape={bodyTypeOf(car)}
    >
      <path d={shape.body} fill={fill} stroke={edge} strokeWidth={1.5} strokeLinejoin="round" />
      {shape.windows.map((d) => (
        <path key={d} d={d} fill={edge} fillOpacity={0.25} stroke={edge} strokeWidth={1} strokeLinejoin="round" />
      ))}
      {shape.pillars && <path d={shape.pillars} stroke={edge} strokeWidth={1} fill="none" />}
      {shape.tray && <path d={shape.tray} stroke={edge} strokeWidth={1} fill="none" />}
      {wheel(11)}
      {wheel(37)}
    </svg>
  )
}
