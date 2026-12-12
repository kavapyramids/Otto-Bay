import { CalendarDays, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { yardDate } from '../../supabase/functions/_shared/alertRules.ts'
import BookedJobActions from '../components/BookedJobActions.tsx'
import { BTN } from '../components/buttons.ts'
import DayStrip from '../components/DayStrip.tsx'
import PageHead from '../components/PageHead.tsx'
import DayTimeline from '../components/DayTimeline.tsx'
import MonthGrid from '../components/MonthGrid.tsx'
import { RegoPlate } from '../components/TaskCard.tsx'
import { bookedByDay, bookedDayProblem, fullDayLabel, isYardDay, monthGrid, monthLabel, stripDays } from '../domain/calendar.ts'
import type { TimedJob } from '../domain/dayTimeline.ts'
import { staffName } from '../domain/permissions.ts'
import type { Task } from '../domain/types.ts'
import { jobCardId, useFocusJob } from '../lib/focus.ts'
import { useMedia } from '../lib/useMedia.ts'
import { useStatus } from '../lib/useStatus.ts'
import { clockWords, yardClock } from '../lib/time.ts'
import { useApp } from '../state.tsx'

/**
 * A booked job as a small card: rego, what, the time (a Start by or Done by label over the time when it sits on the hours), who it's for. Pickup times only, no customer names.
 * Edit and Cancel are here, for whoever may edit or cancel it on the board (a booked job isn't on the board yet).
 * The rego plate opens the car on the Map, as it does everywhere.
 */
function CalendarJob({ task, when, say, onDone }: { task: Task; when: TimedJob | null; say: (message: string) => void; onDone: (taskId: string) => void }) {
  const { state, me } = useApp()
  const forName = task.assignedTo ? staffName(state.staff, task.assignedTo, 'Someone', me) : 'Any groomer'
  return (
    <article id={jobCardId(task.id)} tabIndex={-1} aria-label={`${task.type}${task.rego ? ` ${task.rego}` : ''}`} className="relative min-w-0 rounded-md border border-line bg-surface p-2">
      {when && <span aria-hidden className="absolute top-1/2 -left-1 size-2 -translate-y-1/2 rounded-full bg-brand" />}
      {task.rego && <RegoPlate rego={task.rego} />}
      <h3 className="mt-1 text-sm font-semibold break-words">{task.type}</h3>
      {when && (
        <p className="flex items-center gap-2 text-ink-muted">
          <span className="text-xs font-semibold tracking-wide uppercase">{when.kind}</span>
          <span className="font-mono text-sm text-ink">{clockWords(when.clock)}
            {when.nextDay && ' tomorrow'}
          </span>
        </p>
      )}
      <p className="text-sm text-ink-muted">{forName}</p>
      <BookedJobActions task={task} say={say} onDone={() => onDone(task.id)} />
    </article>
  )
}

/** Tracy, RJ, the groomers, sales and the admin all see this: every job booked for a later day, as a month. */
export default function Calendar() {
  const { state, me, now } = useApp()
  const today = yardDate(now)
  const [params, setParams] = useSearchParams()
  // The picked day is in the address (/calendar?day=2026-12-03). Anything that isn't a day inside the booking limits is today.
  const wanted = params.get('day') ?? ''
  const day = isYardDay(wanted) && bookedDayProblem(wanted, today) === null ? wanted : today
  // A phone leads with a strip of seven days (Phase 32); the month is one tap away on Month. Laptops and tablets keep the month.
  const phone = useMedia('(max-width: 639px)')
  const [monthOpen, setMonthOpen] = useState(false)
  const strip = phone && !monthOpen
  const days = stripDays(day, today)
  const byDay = bookedByDay(state.tasks, [...monthGrid(day).flat(), ...days])
  const jobs = byDay.get(day) ?? []
  const nowMinute = day === today ? Number(yardClock(now.toISOString()).slice(0, 2)) * 60 + Number(yardClock(now.toISOString()).slice(3)) : undefined
  const [sent, say] = useStatus()
  const focusJob = useFocusJob()
  // Back on the card after an edit; on the day in the grid when the card has gone (cancelled, or now on the board).
  const done = (taskId: string) => focusJob(taskId, `[data-day="${day}"], [data-strip-day="${day}"]`)
  const pickDay = (d: string) => setParams({ day: d }, { replace: true })
  // Switching between the strip and the month puts focus on the picked day in the one now on show, so it is never lost.
  // The day lands in the address a render later than the switch, so wait until that day's button is on screen.
  const refocus = useRef<string | null>(null)
  const showMonth = (open: boolean, focusDay = day) => {
    refocus.current = focusDay
    setMonthOpen(open)
  }
  useEffect(() => {
    const target = refocus.current && document.querySelector<HTMLElement>(`[data-strip-day="${refocus.current}"], [data-day="${refocus.current}"]`)
    if (!target) return
    refocus.current = null
    target.focus()
  })

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <PageHead title="Calendar" note="Jobs booked for a later day" />

      <p role="status" className="font-semibold empty:sr-only">
        {sent}
      </p>

      <div className="space-y-4 lg:grid lg:grid-cols-[minmax(0,38.75rem)_minmax(0,1fr)] lg:gap-6 lg:space-y-0">
        {strip ? (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-xl font-bold">{monthLabel(day)}</h2>
              <div className="flex gap-2">
                {days[0] !== today && (
                  <button type="button" className={BTN} onClick={() => pickDay(today)}>
                    Today
                  </button>
                )}
                <button type="button" className={`${BTN} inline-flex items-center gap-2`} onClick={() => showMonth(true)}>
                  <CalendarDays className="size-4" aria-hidden />
                  Month
                </button>
              </div>
            </div>
            <DayStrip days={days} day={day} today={today} byDay={byDay} onSelect={pickDay} />
          </div>
        ) : (
          <div className="space-y-2">
            {phone && (
              <button type="button" className={`${BTN} inline-flex items-center gap-2`} onClick={() => showMonth(false)}>
                <X className="size-4" aria-hidden />
                Close month
              </button>
            )}
            {/* On a phone, tapping a day in the month goes back to the strip on that day; the arrow keys only move the day. */}
            <MonthGrid day={day} today={today} byDay={byDay} meId={me?.id ?? null} onSelect={pickDay} onChoose={phone ? (d) => showMonth(false, d) : undefined} />
          </div>
        )}
        {/* On a laptop the day is exactly as tall as the month beside it: its content is taken out of the flow (absolute), so the month sets the height, and the hours stretch to fill it. On a phone it sits under the month at its own height. */}
        <section aria-labelledby="calendar-day" className="relative min-w-0 lg:rounded-md lg:border lg:border-line lg:bg-surface">
          <div className="space-y-2 lg:absolute lg:inset-0 lg:flex lg:flex-col lg:overflow-hidden lg:p-3">
          <h2 id="calendar-day" className="font-display text-base font-bold">
            {fullDayLabel(day)}
            {day === today && (
              <>
                <span className="sr-only"> (today)</span>
                <span aria-hidden className="ml-2 rounded-full border border-brand px-2 py-0.5 align-middle font-sans text-xs font-semibold text-brand-text">
                  Today
                </span>
              </>
            )}
          </h2>
          {phone && jobs.length > 0 && <p className="text-sm text-ink-muted">{jobs.length} booked</p>}
          {jobs.length === 0 && <p className="text-ink-muted">Nothing booked for this day.</p>}
          {/* The hours are drawn on an empty day too (with the Now line today), so the day always reads as a timeline. */}
          <DayTimeline
            label={`Jobs on ${fullDayLabel(day)}`}
            jobs={jobs}
            day={day}
            nowMinute={nowMinute}
            renderJob={(t, when) => <CalendarJob task={t} when={when} say={say} onDone={done} />}
          />
          </div>
        </section>
      </div>
    </div>
  )
}
