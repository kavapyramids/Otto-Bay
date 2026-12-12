import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useEffect, useRef, type KeyboardEvent } from 'react'
import {
  addDays,
  bookedDayProblem,
  canStepMonthBack,
  canStepMonthForward,
  clampBookable,
  fullDayLabel,
  monthGrid,
  monthLabel,
  stepMonth,
  weekOf,
} from '../domain/calendar.ts'
import type { Priority, Task } from '../domain/types.ts'
import { BTN, BTN_ICON } from './buttons.ts'

const HEADS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const PRIORITIES: readonly Priority[] = ['high', 'medium', 'low']
const DOT: Record<Priority, string> = { high: 'bg-panel-inverse-high', medium: 'bg-panel-inverse-medium', low: 'bg-panel-inverse-muted' }
const arrow = 'size-4'

interface Props {
  /** The selected day. The month shown is the month that holds it. */
  day: string
  today: string
  /** The booked jobs of every day the grid shows (`bookedByDay`). */
  byDay: ReadonlyMap<string, readonly Task[]>
  /** The signed-in person, for the "for you" marker. */
  meId: string | null
  onSelect: (day: string) => void
  /** Called when a day is tapped (or Enter or Space pressed on it), not when the keys or the month buttons move the day. */
  onChoose?: (day: string) => void
}

const priorityOf = (t: Task): Priority => t.priority ?? 'medium'

/** What a screen reader hears for one day: "Today, Thursday 3 December, 4 jobs, 1 high priority, 2 for you". */
function dayLabelWords(day: string, today: string, jobs: readonly Task[], mine: number, open: boolean): string {
  const date = `${day === today ? 'Today, ' : ''}${fullDayLabel(day)}`
  if (!open) return `${date}, not open for booking`
  const parts = [jobs.length === 0 ? 'no jobs' : `${jobs.length} ${jobs.length === 1 ? 'job' : 'jobs'}`]
  for (const p of PRIORITIES) {
    const n = jobs.filter((t) => priorityOf(t) === p).length
    if (n > 0) parts.push(`${n} ${p} priority`)
  }
  if (mine > 0) parts.push(`${mine} for you`)
  return `${date}, ${parts.join(', ')}`
}

/**
 * The Calendar's month: heading and month buttons, then a grid of days (six rows, Monday to Sunday). Each day is one button; the
 * grid is one tab stop and the arrow keys move between days (a day, or a week), Home and End to the week's ends, Page up and
 * Page down by a month. Days that have passed or are past the booking limit are greyed and cannot be picked.
 */
export default function MonthGrid({ day, today, byDay, meId, onSelect, onChoose }: Props) {
  const grid = useRef<HTMLDivElement>(null)
  const refocus = useRef(false)
  /** Where the keys have taken the day to, until the page has drawn it: keys pressed in between go on from here. */
  const cursor = useRef<string | null>(null)
  const focusDay = (to: string) => grid.current?.querySelector<HTMLElement>(`[data-day="${to}"]`)?.focus()
  // After a key (or a month button that has just switched itself off) moved the day, put focus on the new day's button.
  useEffect(() => {
    if (cursor.current === day) cursor.current = null
    if (!refocus.current) return
    refocus.current = false
    focusDay(day)
  })

  const pick = (to: string, keepFocus: boolean) => {
    if (to === day && !keepFocus) return
    cursor.current = keepFocus ? to : null
    refocus.current = keepFocus
    // Focus moves now when the day is on show, so keys pressed before the page has redrawn (a held arrow) go on from there.
    if (keepFocus) focusDay(to)
    onSelect(to)
  }
  const stepBy = (months: number) => {
    const next = clampBookable(stepMonth(day, months), today)
    const more = months < 0 ? canStepMonthBack(next, today) : canStepMonthForward(next, today)
    pick(next, !more) // the button that was pressed is about to switch itself off: keep focus
  }
  const onKeyDown = (e: KeyboardEvent) => {
    if (!(e.target as HTMLElement).dataset.day || e.ctrlKey || e.altKey || e.metaKey) return
    const from = cursor.current ?? day
    const by = (n: number) => {
      const to = addDays(from, n)
      return bookedDayProblem(to, today) ? from : to
    }
    const target: Record<string, () => string> = {
      ArrowLeft: () => by(-1),
      ArrowRight: () => by(1),
      ArrowUp: () => by(-7),
      ArrowDown: () => by(7),
      Home: () => clampBookable(weekOf(from)[0], today),
      End: () => clampBookable(weekOf(from)[6], today),
      PageUp: () => (canStepMonthBack(from, today) ? clampBookable(stepMonth(from, -1), today) : from),
      PageDown: () => (canStepMonthForward(from, today) ? clampBookable(stepMonth(from, 1), today) : from),
    }
    const go = target[e.key]
    if (!go) return
    e.preventDefault()
    const to = go()
    if (to !== from) pick(to, true)
  }

  return (
    <div className="min-w-0 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 aria-live="polite" aria-atomic="true" className="font-display text-xl font-bold">
          {monthLabel(day)}
        </h2>
        <div role="group" aria-label="Month" className="flex gap-2">
          <button type="button" className={BTN_ICON} aria-label="Previous month" disabled={!canStepMonthBack(day, today)} onClick={() => stepBy(-1)}>
            <ChevronLeft className={arrow} aria-hidden />
          </button>
          <button type="button" className={BTN} onClick={() => pick(today, false)}>
            This month
          </button>
          <button type="button" className={BTN_ICON} aria-label="Next month" disabled={!canStepMonthForward(day, today)} onClick={() => stepBy(1)}>
            <ChevronRight className={arrow} aria-hidden />
          </button>
        </div>
      </div>

      <div ref={grid} role="grid" aria-label={monthLabel(day)} onKeyDown={onKeyDown} className="space-y-1 rounded-md border border-panel-inverse-line bg-panel-inverse p-2 text-panel-inverse-ink md:p-3">
        <div role="row" className="grid grid-cols-7 gap-1">
          {HEADS.map((h) => (
            <div key={h} role="columnheader" className="text-center text-xs font-semibold text-panel-inverse-muted">
              {h}
            </div>
          ))}
        </div>
        {monthGrid(day).map((week, row) => (
          // Keyed by position, so a button that has focus stays the same element when the month changes under it.
          <div key={row} role="row" className="grid grid-cols-7 gap-1">
            {week.map((d, col) => {
              const open = bookedDayProblem(d, today) === null
              const jobs = open ? (byDay.get(d) ?? []) : []
              const mine = meId ? jobs.filter((t) => t.assignedTo === meId).length : 0
              const isToday = d === today
              const selected = d === day
              // Selected: filled (Highlight in forced colours). Closed: no border, faded. Neighbouring month: muted words.
              const tone = selected
                ? 'border-panel-inverse-accent bg-panel-inverse-accent text-panel-inverse-on-accent forced-colors:border-4 forced-colors:bg-[Highlight] forced-colors:text-[HighlightText]'
                : !open
                  ? 'border-transparent text-panel-inverse-muted opacity-70'
                  : `${isToday ? '' : 'border-panel-inverse-line'} hover:border-panel-inverse-accent ${d.slice(0, 7) === day.slice(0, 7) ? 'text-panel-inverse-ink' : 'text-panel-inverse-muted'}`
              // Today: a thicker accent ring; when it is also the selected day the ring turns to the fill's text colour, inside the cell.
              const ring = isToday ? (selected ? 'border-2 outline-2 -outline-offset-5 outline-panel-inverse-on-accent' : 'border-2 border-panel-inverse-accent') : ''
              return (
                <div key={col} role="gridcell" aria-selected={selected}>
                  <button
                    type="button"
                    data-day={d}
                    disabled={!open}
                    tabIndex={selected ? 0 : -1}
                    aria-current={isToday ? 'date' : undefined}
                    aria-label={dayLabelWords(d, today, jobs, mine, open)}
                    onClick={() => {
                      pick(d, false)
                      onChoose?.(d)
                    }}
                    className={`relative flex min-h-14 w-full flex-col items-center justify-between rounded-md border p-1 md:min-h-20 md:items-start md:p-1.5 focus-visible:outline-panel-inverse-accent ${tone} ${ring}`}
                  >
                    <span className="text-sm font-semibold">{Number(d.slice(8))}</span>
                    {mine > 0 && <span data-testid="mine-marker" aria-hidden className={`absolute top-1 right-1 size-2.5 rounded-sm border ${selected ? 'border-panel-inverse-accent bg-panel-inverse-on-accent' : 'border-panel-inverse bg-panel-inverse-accent'} forced-colors:border-[ButtonText] forced-colors:bg-[Highlight] md:size-3`} />}
                    {jobs.length > 0 && (
                      <span aria-hidden className="inline-flex items-center gap-1 rounded-full border border-panel-inverse-line bg-panel-inverse px-1.5 text-xs font-semibold text-panel-inverse-ink">
                        {jobs.length}
                        <span className="hidden gap-0.5 md:flex">
                          {PRIORITIES.filter((p) => jobs.some((t) => priorityOf(t) === p)).map((p) => (
                            <span key={p} className={`size-1.5 rounded-full ${DOT[p]}`} />
                          ))}
                        </span>
                      </span>
                    )}
                  </button>
                </div>
              )
            })}
          </div>
        ))}
      </div>
    </div>
  )
}
