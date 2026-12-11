import { memo } from 'react'
import { bodyTypeOf, type CarShape } from '../domain/bodyType.ts'
import type { Car } from '../domain/types.ts'
import { carIconName, CAR_ICON_ASPECT } from '../lib/carIcon.ts'
import { paint, softIconPaint } from '../lib/paint.ts'

/** The icon's drawing box: side view, nose to the right. Width over height. */
const BOX = { x: 0, y: 3, w: 48, h: 20 }

interface Shape {
  body: string
  windows: string[]
  /** Thin detail lines: pillars, roof rails, door seams. */
  lines?: string
  /** Wheel radius, centre height and the two axle positions. */
  wheel: number
  y?: number
  axles?: [number, number]
}

/** Body outlines and window panes, original shapes. Each type has one clear cue: the hatch's sloped tail, the sedan's boot step, the SUV's height and big wheels, the ute's tray, the van's solid side, the people mover's glass and long nose. */
const SHAPES: Record<CarShape, Shape> = {
  hatch: {
    body: 'M4 18V13.5Q4 12.5 5 12L11 6.8Q11.7 6.3 12.8 6.3H23.5Q25 6.3 26 7.2L32.5 12L42 13Q44.5 13.4 44.5 15.5V18Z',
    windows: ['M11.8 8.4H23.2L28.6 11.8H7.6Z'],
    wheel: 3.4,
    axles: [11, 37],
  },
  sedan: {
    body: 'M2 18V12.7Q2 11.5 3.5 11.5H11L14.6 7Q15.4 6.2 16.8 6.2H27Q28.6 6.2 29.6 7.3L35 11.5L43.5 12.5Q46 13 46 15V18Z',
    windows: ['M16 7.8H26.8L31 11H12.8Z'],
    lines: 'M11 11.5V16',
    wheel: 3.4,
    axles: [10, 38],
  },
  suv: {
    body: 'M3.5 16.5V7Q3.5 5 5.5 5H28Q29.6 5 30.6 6.2L35 11H42Q44.5 11.5 44.5 13.5V16.5Z',
    windows: ['M6.5 7H16V11H6.5Z', 'M18 7H28L32 11H18Z'],
    lines: 'M8 3.7H26',
    wheel: 4.2,
    y: 18,
    axles: [11.5, 36.5],
  },
  ute: {
    body: 'M2 18V11H20V7Q20 5.5 22 5.5H31Q32.5 5.5 33.5 6.5L38 11L45 12.5Q46.5 13 46.5 15V18Z',
    windows: ['M22.5 7.2H31L35 11H22.5Z'],
    lines: 'M3.5 13.5H18.5',
    wheel: 3.6,
  },
  van: {
    body: 'M2.5 18V5.5Q2.5 4 4 4H35.5Q37 4 38 5.2L42.5 11Q44 11.5 44.5 13V18Z',
    windows: ['M30.5 6.2H35L39.5 10.8H30.5Z'],
    lines: 'M22 6V16M12 6V16',
    wheel: 3.6,
    axles: [10, 36],
  },
  people_mover: {
    body: 'M3 18V13Q3 11 5 10L8.5 7.5Q11.5 5 16 5H27Q29 5 30.6 6.2L43 11.8Q46 13 46 15V18Z',
    windows: ['M8.6 7.4H27L37.5 11.6H6.2Z'],
    lines: 'M15 7.4V11.6M22.5 7.4V11.6',
    wheel: 3.3,
    axles: [11, 38],
  },
  // No windows: a plain rounded body, so "not sure" never looks like a claim about the car.
  unknown: {
    body: 'M3 18V14Q3 11.5 6 11L12 9Q15 6 19 6H28Q31 6 33.5 8.5L36 10.5L42 11.5Q45 12 45 15V18Z',
    windows: [],
    wheel: 3.4,
  },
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

/** A small drawn side view of the car's body type, filled with its paint, softened toward the card (`softIconPaint`, lighter than the map's). Seven shapes: six body types and a neutral one. */
function CarIcon({ car, size = 20, decorative = false, edge = 'var(--color-ink)', className }: CarIconProps) {
  const type = bodyTypeOf(car)
  const shape = SHAPES[type]
  // A light tint of the paint on the card, set through style so the theme's --color-line applies.
  const fill = softIconPaint(paint(car.colour).fill)
  const [front, rear] = shape.axles ?? [11, 37]
  const wheel = (cx: number) => (
    <g key={cx}>
      <circle cx={cx} cy={shape.y ?? 18.5} r={shape.wheel} fill={edge} />
      <circle cx={cx} cy={shape.y ?? 18.5} r={1.1} style={{ fill }} />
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
      data-shape={type}
    >
      <path d={shape.body} style={{ fill }} stroke={edge} strokeWidth={1.5} strokeLinejoin="round" />
      {shape.windows.map((d) => (
        <path key={d} d={d} fill={edge} fillOpacity={0.25} stroke={edge} strokeWidth={1} strokeLinejoin="round" />
      ))}
      {shape.lines && <path d={shape.lines} stroke={edge} strokeWidth={1} fill="none" strokeLinecap="round" />}
      {wheel(front)}
      {wheel(rear)}
    </svg>
  )
}

// The same car draws the same icon: panning or zooming the yard map does not redraw every bay's.
export default memo(CarIcon)
