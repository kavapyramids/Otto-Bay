import { useSearchParams } from 'react-router'
import { yardDate } from '../../supabase/functions/_shared/alertRules.ts'
import BookedJobActions from '../components/BookedJobActions.tsx'
import PageHead from '../components/PageHead.tsx'
import MonthGrid from '../components/MonthGrid.tsx'
import { RegoPlate } from '../components/TaskCard.tsx'
import { bookedByDay, bookedDayProblem, fullDayLabel, isYardDay, monthGrid } from '../domain/calendar.ts'
import { staffName } from '../domain/permissions.ts'
import type { Task } from '../domain/types.ts'
import { jobCardId, useFocusJob } from '../lib/focus.ts'
import { useStatus } from '../lib/useStatus.ts'
import { timedLabel } from '../lib/time.ts'
import { useApp } from '../state.tsx'

/**
 * A booked job as a small card: rego, what, the time, who it's for. Pickup times only, no customer names.
 * Edit and Cancel are here, for whoever may edit or cancel it on the board (a booked job isn't on the board yet).
 * The rego plate opens the car on the Map, as it does everywhere.
 */
function CalendarJob({ task, say, onDone }: { task: Task; say: (message: string) => void; onDone: (taskId: string) => void }) {
  const { state, me, now } = useApp()
  const timed = timedLabel(task, now)
  const forName = task.assignedTo ? staffName(state.staff, task.assignedTo, 'Someone', me) : 'Any groomer'
  return (
    <article id={jobCardId(task.id)} tabIndex={-1} aria-label={`${task.type}${task.rego ? ` ${task.rego}` : ''}`} className="min-w-0 rounded-md border border-line bg-surface p-2">
      {task.rego && <RegoPlate rego={task.rego} />}
      <h3 className="mt-1 text-sm font-semibold break-words">{task.type}</h3>
      <p className="text-sm text-ink-muted">{timed ?? 'No time set'}</p>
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
  const byDay = bookedByDay(state.tasks, monthGrid(day).flat())
  const jobs = byDay.get(day) ?? []
  const [sent, say] = useStatus()
  const focusJob = useFocusJob()
  // Back on the card after an edit; on the day in the grid when the card has gone (cancelled, or now on the board).
  const done = (taskId: string) => focusJob(taskId, `[data-day="${day}"]`)

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <PageHead title="Calendar" note="Jobs booked for a later day" />

      <p role="status" className="font-semibold empty:sr-only">
        {sent}
      </p>

      <div className="space-y-4 lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start lg:gap-6 lg:space-y-0">
        <MonthGrid day={day} today={today} byDay={byDay} meId={me?.id ?? null} onSelect={(d) => setParams({ day: d }, { replace: true })} />
        <section aria-labelledby="calendar-day" className="min-w-0 space-y-2 lg:rounded-md lg:border lg:border-line lg:bg-surface lg:p-3">
          <h2 id="calendar-day" className="font-display text-base font-bold">
            {fullDayLabel(day)}
            {day === today && <span className="sr-only"> (today)</span>}
          </h2>
          {jobs.length === 0 ? (
            <p className="text-ink-muted">Nothing booked for this day.</p>
          ) : (
            <ul aria-label={`Jobs on ${fullDayLabel(day)}`} className="space-y-2">
              {jobs.map((t) => (
                <li key={t.id}>
                  <CalendarJob task={t} say={say} onDone={done} />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  )
}
