import { TZDate } from '@date-fns/tz'
import { format, isSameDay } from 'date-fns'
import { Flag, MapPin } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { anyWords } from '../domain/forList.ts'
import { jobLines } from '../domain/jobs.ts'
import { nameIs, staffName } from '../domain/permissions.ts'
import { isBooked } from '../domain/queue.ts'
import type { Task } from '../domain/types.ts'
import { urgency } from '../domain/urgency.ts'
import { carPlace } from '../lib/slots.ts'
import { bookedLabel } from '../lib/status.ts'
import { timedLabel, YARD_TZ } from '../lib/time.ts'
import { useApp, useMe } from '../state.tsx'
import { BTN_QUIET } from './buttons.ts'
import CarIcon from './CarIcon.tsx'
import CarNotes from './CarNotes.tsx'
import PhotoThumbs from './PhotoThumbs.tsx'
import { HandoverNote, JobMarks } from './HandoverBits.tsx'
import PriorityChip from './PriorityChip.tsx'
import { RegoPlate } from './TaskCard.tsx'

export const JOB_POPUP_TITLE = 'job-popup-title'

const clockRow = (label: string): [string, ReactNode] => (label.startsWith('waiting ') ? ['Waiting', label.slice(8)] : ['Due', label.replace(/^due /, '')])

/**
 * Everything about one job, for the pop-up a card on the Office page or the Calendar opens: the car and where it is (with Go to yard),
 * who asked, who it is for or who did it, the times, the note and the flags. `actions` are the buttons the person may use.
 */
export default function JobDetails({ task, actions }: { task: Task; actions?: ReactNode }) {
  const { state, now } = useApp()
  const me = useMe()
  const car = task.rego ? state.cars.find((c) => c.rego === task.rego) : undefined
  const name = (id: string | null, fallback: string) => staffName(state.staff, id, fallback, me)
  const when = (iso: string) => format(new TZDate(iso, YARD_TZ), isSameDay(new Date(iso), now) ? 'h:mm aaa' : 'EEE d MMM, h:mm aaa')
  const finished = task.status === 'done' || task.status === 'cancelled'
  const timed = timedLabel(task, now)
  const forName = name(task.assignedTo, anyWords(task))
  // A job booked for a later day (opened from the Calendar) isn't waiting yet: its chip says the day, and there is no clock.
  const booked = task.status === 'queued' && task.scheduledFor !== null && isBooked(task, now)

  const rows: [string, ReactNode][] = [
    ['Asked by', `${name(task.createdBy, 'Someone')}, ${when(task.createdAt)}`],
    task.status === 'done' ? ['Done by', forName] : task.status === 'in_progress' ? ['On it', nameIs(forName)] : task.pausedAt ? ['Paused', `Still ${forName}'s since ${when(task.pausedAt)}`] : ['For', forName],
    ...(task.startedAt ? [['Started', when(task.startedAt)] as [string, ReactNode]] : []),
    ...(task.finishedAt ? [[task.status === 'cancelled' ? 'Cancelled' : 'Finished', when(task.finishedAt)] as [string, ReactNode]] : []),
    ...jobLines(task, state.yards).map((line) => ['Job', line] as [string, ReactNode]),
    ...(!finished && timed ? [['Time', timed] as [string, ReactNode]] : []),
    // "waiting 12 min" with no time set, else "due in 25 min" or "8 min overdue".
    ...(!finished && !booked ? [clockRow(urgency(task, now).label)] : []),
    ...(task.editedAt ? [['Changed', when(task.editedAt)] as [string, ReactNode]] : []),
  ]

  return (
    <div className="space-y-4">
      <div className="space-y-2 pr-12">
        <h2 id={JOB_POPUP_TITLE} tabIndex={-1} data-autofocus className="font-display text-xl font-bold">
          {task.type}
        </h2>
        <p className="flex flex-wrap gap-1">
          {!finished && <PriorityChip priority={task.priority} />}
          <JobMarks task={task} />
          {task.flagged && (
            <span className="flex items-center gap-1 rounded-full border border-alert px-2 text-xs font-semibold text-alert">
              <Flag className="size-3" aria-hidden />
              Flagged
            </span>
          )}
          {task.status === 'cancelled' && <span className="rounded-full border border-line px-2 text-xs font-semibold text-ink-muted">Cancelled</span>}
          {booked && task.scheduledFor && (
            <span className="rounded-full border border-line px-2 text-xs font-semibold text-ink-muted">{bookedLabel(task.scheduledFor)}</span>
          )}
        </p>
      </div>

      {task.rego && (
        <div className="space-y-1">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <RegoPlate rego={task.rego} />
            {car && (
              <span className="inline-flex items-center gap-1.5 text-ink-muted">
                <CarIcon car={car} size={20} decorative />
                {car.colour} {car.make}
              </span>
            )}
          </p>
          {car && (
            <p className="flex flex-wrap items-center gap-x-3">
              <span className="inline-flex items-center gap-1 text-ink-muted">
                <MapPin className="size-4" aria-hidden />
                {carPlace(car, state.yards, state.slots)}
              </span>
              <Link to={`/yards?car=${encodeURIComponent(car.rego)}`} className={`${BTN_QUIET} inline-flex items-center`}>
                Go to yard
              </Link>
            </p>
          )}
        </div>
      )}

      {task.details && <p>{task.details}</p>}
      <HandoverNote task={task} />

      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-ink-muted">{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>

      {task.finishNote && <p className="border-l-2 border-line pl-2 text-sm">“{task.finishNote}”</p>}
      {task.status === 'done' && <PhotoThumbs task={task} />}
      {car && <CarNotes rego={car.rego} inYard folded />}
      {actions && <div className="flex flex-wrap gap-2 border-t border-line pt-4">{actions}</div>}
    </div>
  )
}
