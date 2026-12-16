import { CalendarDays, X } from 'lucide-react'
import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { useSearchParams } from 'react-router'
import { yardDate } from '../../supabase/functions/_shared/alertRules.ts'
import BookedJobActions from '../components/BookedJobActions.tsx'
import { BTN } from '../components/buttons.ts'
import DayStrip from '../components/DayStrip.tsx'
import Drawer from '../components/Drawer.tsx'
import JobDetails, { JOB_POPUP_TITLE } from '../components/JobDetails.tsx'
import PageHead from '../components/PageHead.tsx'
import DayTimeline from '../components/DayTimeline.tsx'
import MonthGrid from '../components/MonthGrid.tsx'
import { RegoPlate } from '../components/TaskCard.tsx'
import { bookedByDay, bookedDayProblem, fullDayLabel, isYardDay, monthGrid, monthLabel, stripDays } from '../domain/calendar.ts'
import type { TimedJob } from '../domain/dayTimeline.ts'
import { canCancel, canEdit, staffName } from '../domain/permissions.ts'
import type { Task } from '../domain/types.ts'
import { jobCardId } from '../lib/focus.ts'
import { useMedia } from '../lib/useMedia.ts'
import { useStatus } from '../lib/useStatus.ts'
import { clockWords, yardClock } from '../lib/time.ts'
import { useApp } from '../state.tsx'

/**
 * A booked job as a small card: rego, what, the time (a Start by or Done by label over the time when it sits on the hours), who it's for. Pickup times only, no customer names.
 * The whole card is one button (Phase 32, as the Office cards) that opens the job's pop-up, where Edit and Cancel job are for whoever may use them.
 * The rego plate sits above the button and opens the car's panel over the page.
 */
function CalendarJob({ task, when, onOpen }: { task: Task; when: TimedJob | null; onOpen: (e: MouseEvent<HTMLButtonElement>) => void }) {
  const { state, me } = useApp()
  const forName = task.assignedTo ? staffName(state.staff, task.assignedTo, 'Someone', me) : 'Any groomer'
  const time = when ? `, ${when.kind.toLowerCase()} ${clockWords(when.clock)}${when.nextDay ? ' tomorrow' : ''}` : ''
  return (
    <article id={jobCardId(task.id)} tabIndex={-1} aria-label={`${task.type}${task.rego ? ` ${task.rego}` : ''}`} className="relative min-w-0 rounded-md border border-line bg-surface p-2 hover:border-ink">
      {when && <span aria-hidden className="absolute top-1/2 -left-1 size-2 -translate-y-1/2 rounded-full bg-brand" />}
      {task.rego && (
        <span className="relative z-10">
          <RegoPlate rego={task.rego} />
        </span>
      )}
      <h3 className="mt-1 text-sm font-semibold break-words">
        {/* The button's tap area stretches over the whole card (after:inset-0); the plate sits above it. */}
        <button type="button" onClick={onOpen} className="text-left after:absolute after:inset-0 after:cursor-pointer after:rounded-md">
          {task.type}
          <span className="sr-only">
            {task.rego ? ` ${task.rego}` : ''}
            {time}, show details
          </span>
        </button>
      </h3>
      {when && (
        <p className="flex items-center gap-2 text-ink-muted">
          <span className="text-xs font-semibold tracking-wide uppercase">{when.kind}</span>
          <span className="font-mono text-sm text-ink">{clockWords(when.clock)}
            {when.nextDay && ' tomorrow'}
          </span>
        </p>
      )}
      <p className="text-sm text-ink-muted">{forName}</p>
    </article>
  )
}

/** Tracy, RJ, the groomers, sales and the admin all see this: every job booked for a later day, as a month. */
export default function Calendar() {
  const { state, me, now, clearError } = useApp()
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
  // The job pop-up a tap on a card opens: that job's id, or closed. When it closes, focus goes back to the card's button,
  // else that job's card if it was drawn again, else the day in the strip or the month (the job was cancelled, or moved to another day).
  const [details, setDetails] = useState<string | null>(null)
  const opener = useRef<{ el: HTMLElement; id: string } | null>(null)
  const openJob = (t: Task) => (e: MouseEvent<HTMLButtonElement>) => {
    opener.current = { el: e.currentTarget, id: t.id }
    clearError()
    setDetails(t.id)
  }
  useEffect(() => {
    if (details !== null || !opener.current) return
    const { el, id } = opener.current
    opener.current = null
    const target = el.isConnected ? el : (document.getElementById(jobCardId(id)) ?? document.querySelector<HTMLElement>(`[data-day="${day}"], [data-strip-day="${day}"]`))
    target?.focus()
  }, [details, day])
  const shown = details ? state.tasks.find((t) => t.id === details) : undefined
  // The open job went away (cancelled or finished elsewhere): close the pop-up properly, so focus goes back as above.
  // Set during render (React's pattern for state that follows other data), not in an effect.
  if (details !== null && !shown) setDetails(null)
  const pickDay = (d: string) => setParams({ day: d }, { replace: true })
  // Switching between the strip and the month puts focus on the picked day in the one now on show, so it is never lost.
  // The day lands in the address a render later than the switch, so wait until the address has it (the day's button can already be
  // in the strip before then, and the strip's days are redrawn when the address changes) and that day's button is on screen.
  const refocus = useRef<string | null>(null)
  const showMonth = (open: boolean, focusDay = day) => {
    refocus.current = focusDay
    setMonthOpen(open)
  }
  useEffect(() => {
    if (refocus.current !== day) return
    const target = document.querySelector<HTMLElement>(`[data-strip-day="${refocus.current}"], [data-day="${refocus.current}"]`)
    if (!target) return
    refocus.current = null
    target.focus()
  })

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <PageHead quiet title="Calendar" />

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
            renderJob={(t, when) => <CalendarJob task={t} when={when} onOpen={openJob(t)} />}
          />
          </div>
        </section>
      </div>

      {/* The Office's job pop-up (JobDetails); its buttons are Edit and Cancel job, for whoever the board's rules give them, and they show any refusal. */}
      {shown && (
        <Drawer look="popup" labelledBy={JOB_POPUP_TITLE} onClose={() => setDetails(null)}>
          <JobDetails task={shown} actions={me && (canEdit(me, shown) || canCancel(me, shown)) ? <BookedJobActions task={shown} say={say} onDone={() => setDetails(null)} /> : undefined} />
        </Drawer>
      )}
    </div>
  )
}
