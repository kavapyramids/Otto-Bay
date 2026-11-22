import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { STATUS_LABEL, shownStatus } from '../domain/cars.ts'
import type { Car, Slot, Task } from '../domain/types.ts'
import { paint } from '../lib/paint.ts'
import { slotLabel } from '../lib/slots.ts'
import { StatusBadge } from './CarStatus.tsx'

/** Bay sizes in the map grid (same as the v0.1.0 demo). */
const BAY_LONG = 44
const BAY_SHORT = 26
const PAD = 10
/** On a phone a bay is never narrower than this (a full 44px tap target), so it stays easy to tap; a big yard scrolls inside its box. */
const MIN_BAY_PX = 44


const size = (s: Slot) => (s.vertical ? { w: BAY_SHORT, h: BAY_LONG } : { w: BAY_LONG, h: BAY_SHORT })

interface BayMapProps {
  /** One yard's bays. */
  slots: Slot[]
  /** Cars parked in those bays (others are ignored). */
  cars: Car[]
  tasks: Task[]
  label: string
  picked: string | null
  onPick: (slot: Slot, car: Car | undefined) => void
}

/**
 * One yard drawn from its bays, each filled with the parked car's paint colour. Used by the yard maps and the
 * layout editor's preview, so the preview matches the real map. The view fits the bays; on a laptop it fills the
 * width, on a phone it keeps bays at least 40px and scrolls inside its own box.
 */
export default function BayMap({ slots, cars, tasks, label, picked, onPick }: BayMapProps) {
  const left = Math.min(...slots.map((s) => s.x)) - PAD
  const top = Math.min(...slots.map((s) => s.y)) - PAD
  const width = Math.max(...slots.map((s) => s.x + size(s).w)) + PAD - left
  const height = Math.max(...slots.map((s) => s.y + size(s).h)) + PAD - top
  const box = useRef<HTMLDivElement>(null)
  // Whether the map is wider than its box (phones), so a hint can say it scrolls sideways.
  const [scrolls, setScrolls] = useState(false)
  useEffect(() => {
    const check = () => setScrolls(!!box.current && box.current.scrollWidth > box.current.clientWidth + 1)
    check()
    window.addEventListener('resize', check)
    return () => window.removeEventListener('resize', check)
  }, [slots])

  // On a phone the picked bay (e.g. a search result) may be outside the box: scroll the box, not the page, to it.
  useEffect(() => {
    const el = box.current
    const bay = el?.querySelector('[aria-pressed="true"]')
    if (!el || !bay) return
    const b = bay.getBoundingClientRect()
    const c = el.getBoundingClientRect()
    el.scrollLeft += b.left - c.left - (c.width - b.width) / 2
    el.scrollTop += b.top - c.top - (c.height - b.height) / 2
  }, [picked])

  const minWidth = { '--map-min': `${Math.ceil((width * MIN_BAY_PX) / BAY_SHORT)}px` } as CSSProperties

  return (
    <div className="space-y-2">
    <div ref={box} className="overflow-auto rounded-md max-sm:max-h-[70vh] border border-line bg-surface-alt">
      <svg viewBox={`${left} ${top} ${width} ${height}`} style={minWidth} className="block w-full max-sm:min-w-(--map-min)" role="group" aria-label={label}>
        {slots.map((s, i) => {
          const car = cars.find((c) => c.yardId === s.yardId && c.slot === s.code)
          const { w, h } = size(s)
          const isPicked = s.code === picked
          const fill = car ? paint(car.colour) : null
          const select = () => onPick(s, car)
          return (
            <g
              // Position too: a layout being edited can repeat a code until it is fixed (saving refuses it).
              key={`${s.code}:${i}`}
              role="button"
              tabIndex={0}
              aria-label={car ? `${car.rego}, ${slotLabel(s.code)}, ${STATUS_LABEL[shownStatus(car, tasks)]}` : `Empty, ${slotLabel(s.code)}`}
              aria-pressed={isPicked}
              className="cursor-pointer outline-none [&:focus-visible>rect]:stroke-red [&:focus-visible>rect]:stroke-3"
              onClick={select}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  select()
                }
              }}
            >
              <rect
                x={s.x}
                y={s.y}
                width={w}
                height={h}
                rx={3}
                fill={fill?.fill ?? 'var(--color-surface)'}
                stroke={isPicked ? 'var(--color-red)' : car ? 'var(--color-ink)' : 'var(--color-field)'}
                strokeWidth={isPicked ? 3 : 1.5}
                strokeDasharray={car ? undefined : '3 2'}
              />
              <text
                x={s.x + w / 2}
                y={s.y + h / 2}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={11}
                className="pointer-events-none font-mono"
                fill={car ? (fill!.light ? '#1d1d1b' : '#ffffff') : 'var(--color-ink-muted)'}
                transform={s.vertical ? `rotate(-90 ${s.x + w / 2} ${s.y + h / 2})` : undefined}
              >
                {car ? car.rego : s.code}
              </text>
              {car && <StatusBadge status={shownStatus(car, tasks)} cx={s.x + w} cy={s.y} />}
            </g>
          )
        })}
      </svg>
    </div>
    {scrolls && <p className="text-sm text-ink-muted">The map is wider than your screen. Swipe it sideways to see the rest.</p>}
    </div>
  )
}
