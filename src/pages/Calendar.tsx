import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { yardDate } from '../../supabase/functions/_shared/alertRules.ts'
import BookedJobActions from '../components/BookedJobActions.tsx'
import PageHead from '../components/PageHead.tsx'
import { BTN, RegoPlate } from '../components/TaskCard.tsx'
import { addDays, bookedByDay, canStepBack, canStepForward, dayLabel, weekOf } from '../domain/calendar.ts'
import { staffName } from '../domain/permissions.ts'
import type { Task } from '../domain/types.ts'
import { jobCardId, useFocusJob } from '../lib/focus.ts'
import { useStatus } from '../lib/useStatus.ts'
import { useMedia } from '../lib/useMedia.ts'
import { timedLabel } from '../lib/time.ts'
import { useApp } from '../state.tsx'

/**
 * A booked job as a small card: rego, what, the time, who it's for. Pickup times only, no customer names.
 * Edit and Cancel are here, for whoever may edit or cancel it on the board (a booked job isn't on the board yet).
 * The rego plate opens the car on the Map, as it does everywhere.
 */
function CalendarJob({ task, say, onDone }: { task: Task; say: (message: string) => void; onDone: (taskId: string) => void }) {
  const { state, now } = useApp()
  const timed = timedLabel(task, now)
  const forName = task.assignedTo ? staffName(state.staff, task.assignedTo, 'Someone') : 'Any groomer'
  return (
    <article id={jobCardId(task.id)} tabIndex={-1} aria-label={`${task.type}${task.rego ? ` ${task.rego}` : ''}`} className="min-w-0 rounded-md border border-line bg-surface p-2 md:max-lg:p-1.5">
      {task.rego && <RegoPlate rego={task.rego} />}
      <h3 className="mt-1 text-sm font-semibold break-words">{task.type}</h3>
      <p className="text-sm text-ink-muted">{timed ?? 'No time set'}</p>
      <p className="text-sm text-ink-muted">{forName}</p>
      <BookedJobActions task={task} say={say} onDone={() => onDone(task.id)} />
    </article>
  )
}

/** Tracy, RJ, the groomers, sales and the admin all see this: every job booked for a later day, week by week. */
export default function Calendar() {
  const { state, now } = useApp()
  const wide = useMedia('(min-width: 768px)')
  const today = yardDate(now)
  const [anchor, setAnchor] = useState(today)
  const days = weekOf(anchor)
  const byDay = bookedByDay(state.tasks, days)
  const empty = days.every((d) => !byDay.get(d)?.length)
  const step = (weeks: number) => setAnchor(addDays(anchor, 7 * weeks))
  const arrow = 'size-4'
  const [sent, say] = useStatus()
  const focusJob = useFocusJob()
  // Back on the card after an edit; on the heading when the card has gone (cancelled, or now on the board).
  const done = (taskId: string) => focusJob(taskId)

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <PageHead title="Calendar" note={`${dayLabel(days[0])} to ${dayLabel(days[6])}`}>
        <div role="group" aria-label="Week" className="flex gap-2">
          <button type="button" className={`${BTN} inline-flex min-h-11 items-center gap-1`} disabled={!canStepBack(anchor, today)} onClick={() => step(-1)}>
            <ChevronLeft className={arrow} aria-hidden />
            Previous week
          </button>
          <button type="button" className={`${BTN} min-h-11`} onClick={() => setAnchor(today)}>
            This week
          </button>
          <button type="button" className={`${BTN} inline-flex min-h-11 items-center gap-1`} disabled={!canStepForward(anchor, today)} onClick={() => step(1)}>
            Next week
            <ChevronRight className={arrow} aria-hidden />
          </button>
        </div>
      </PageHead>

      <p role="status" className="font-semibold empty:sr-only">
        {sent}
      </p>

      {empty && <p className="text-ink-muted">Nothing booked this week.</p>}
      {!empty && (
        <ol className={wide ? 'grid grid-cols-7 items-start gap-2' : 'space-y-3'}>
          {days.map((day) => {
            const jobs = byDay.get(day) ?? []
            const isToday = day === today
            const head = (
              <h2 aria-current={isToday ? 'date' : undefined} className={`font-display text-base font-bold ${isToday ? 'border-b-2 border-brand' : ''}`}>
                {dayLabel(day)}
                {isToday && <span className="sr-only"> (today)</span>}
              </h2>
            )
            if (!wide && jobs.length === 0)
              return (
                <li key={day} className="flex items-baseline gap-2 text-ink-muted">
                  <span className={isToday ? 'border-b-2 border-brand text-ink' : ''}>{dayLabel(day)}{isToday && <span className="sr-only"> (today)</span>}</span>
                  <span className="text-sm">Nothing booked</span>
                </li>
              )
            return (
              <li key={day} className="min-w-0 space-y-2">
                {head}
                <ul aria-label={`Jobs on ${dayLabel(day)}`} className="space-y-2">
                  {jobs.map((t) => (
                    <li key={t.id}>
                      <CalendarJob task={t} say={say} onDone={done} />
                    </li>
                  ))}
                </ul>
              </li>
            )
          })}
        </ol>
      )}
    </div>
  )
}
