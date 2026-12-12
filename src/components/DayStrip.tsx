import { useEffect, useRef } from 'react'
import { bookedDayProblem, dayLabel, fullDayLabel } from '../domain/calendar.ts'
import type { Task } from '../domain/types.ts'

interface Props {
  /** The seven days on show (`stripDays`). */
  days: readonly string[]
  /** The selected day. */
  day: string
  today: string
  /** The booked jobs of every day on show (`bookedByDay`). */
  byDay: ReadonlyMap<string, readonly Task[]>
  onSelect: (day: string) => void
}

/** What a screen reader hears for one day: "Today, Saturday 12 December, 2 bookings". */
const words = (d: string, today: string, n: number, open: boolean) =>
  `${d === today ? 'Today, ' : ''}${fullDayLabel(d)}, ${!open ? 'not open for booking' : n === 0 ? 'no bookings' : `${n} ${n === 1 ? 'booking' : 'bookings'}`}`

/**
 * The phone Calendar's strip of seven days (Phase 32): each day a button with its weekday, date and up to three dots for its
 * bookings. The picked day is filled teal (`aria-pressed`); today has a thick ring (`aria-current="date"`), so neither relies on colour.
 * Every day is at least 44px wide: below about 360px seven no longer fit, so the strip scrolls sideways inside its own box
 * (never the page) with the picked day kept in view. The 4px padding (pulled back by the negative margin) keeps focus rings unclipped.
 */
export default function DayStrip({ days, day, today, byDay, onSelect }: Props) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    box.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }, [day])
  return (
    <div ref={box} role="group" aria-label="Days" className="-m-1 grid grid-cols-[repeat(7,minmax(2.75rem,1fr))] gap-0.5 overflow-x-auto p-1 min-[400px]:gap-1">
      {days.map((d) => {
        const open = bookedDayProblem(d, today) === null
        const n = open ? (byDay.get(d)?.length ?? 0) : 0
        const selected = d === day
        const isToday = d === today
        const tone = selected
          ? 'border-brand bg-brand text-on-brand forced-colors:border-4 forced-colors:bg-[Highlight] forced-colors:text-[HighlightText]'
          : `bg-surface hover:border-ink ${isToday ? 'border-ink' : 'border-line'}`
        // Today: a 2px ring; when it is also the picked day the ring is drawn inside the fill, in the fill's text colour.
        const ring = isToday ? (selected ? 'border-2 outline-2 -outline-offset-5 outline-on-brand' : 'border-2') : 'border'
        return (
          <button
            key={d}
            type="button"
            data-strip-day={d}
            disabled={!open}
            aria-pressed={selected}
            aria-current={isToday ? 'date' : undefined}
            aria-label={words(d, today, n, open)}
            onClick={() => onSelect(d)}
            className={`flex min-h-16 min-w-0 flex-col items-center justify-center gap-0.5 rounded-md py-1.5 disabled:cursor-not-allowed disabled:opacity-45 ${tone} ${ring}`}
          >
            <span className="text-xs">{dayLabel(d).slice(0, 3)}</span>
            <span className="font-display text-lg leading-6 font-bold">{Number(d.slice(8))}</span>
            <span aria-hidden className="flex h-1.5 gap-0.5">
              {Array.from({ length: Math.min(n, 3) }, (_, i) => (
                <span key={i} className="size-1.5 rounded-full bg-current" />
              ))}
            </span>
          </button>
        )
      })}
    </div>
  )
}
