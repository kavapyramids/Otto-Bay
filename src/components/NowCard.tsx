import { differenceInMinutes } from 'date-fns'
import { Clock, MapPin, Timer } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { jobLines } from '../domain/jobs.ts'
import { dueTime } from '../domain/queue.ts'
import type { Task } from '../domain/types.ts'
import { urgency, type UrgencyColour } from '../domain/urgency.ts'
import { jobCardId } from '../lib/focus.ts'
import { carPlace } from '../lib/slots.ts'
import { timedLabel } from '../lib/time.ts'
import { useApp } from '../state.tsx'
import CarIcon from './CarIcon.tsx'
import { JobIcon } from './JobTypeButtons.tsx'
import PriorityChip from './PriorityChip.tsx'
import { HandoverNote, JobMarks } from './HandoverBits.tsx'
import { EditedChip } from './TaskCard.tsx'

/** The time warning on the inverted panel: the panel's own red and amber, the words always written out. */
const DUE_TEXT: Record<UrgencyColour, string> = {
  white: 'text-panel-inverse-muted',
  yellow: 'text-panel-inverse-medium',
  orange: 'text-panel-inverse-medium',
  red: 'text-panel-inverse-high',
}

/** The Finish button on the panel: the panel's teal, so it stands out in both themes. */
export const NOW_BUTTON =
  'min-h-13 w-full rounded-sm bg-panel-inverse-accent px-4 py-2 text-lg font-semibold text-panel-inverse-on-accent hover:brightness-110 focus-visible:outline-panel-inverse-accent disabled:cursor-not-allowed disabled:opacity-45'

/** Can't finish on the panel: an outline in the panel's own colours, as tall as a Finish button's half. */
export const NOW_QUIET =
  'min-h-11 w-full rounded-sm border border-panel-inverse-line px-4 py-2 font-semibold text-panel-inverse-ink hover:border-panel-inverse-ink focus-visible:outline-panel-inverse-accent disabled:cursor-not-allowed disabled:opacity-45'

/**
 * The job a groomer is on (My jobs, Phase 32): the inverted panel at the top of the page with the rego, the car, where it is,
 * how long they have been on it and one big Finish button (`children`). Its "Now" heading names the page section (`headingId`).
 */
export default function NowCard({ task, headingId, children }: { task: Task; headingId: string; children: ReactNode }) {
  const { state, now } = useApp()
  const car = task.rego ? state.cars.find((c) => c.rego === task.rego) : undefined
  const onIt = task.startedAt ? Math.max(0, differenceInMinutes(now, new Date(task.startedAt))) : null
  const due = dueTime(task) === null ? null : urgency(task, now)
  const timed = timedLabel(task, now)

  return (
    <article
      id={jobCardId(task.id)}
      tabIndex={-1}
      aria-label={`${task.type}${task.rego ? ` ${task.rego}` : ''}`}
      className="grid gap-3 rounded-lg bg-panel-inverse p-[18px] text-panel-inverse-ink sm:p-[22px]"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 id={headingId} className="text-sm font-semibold text-panel-inverse-muted">
          Now
        </h2>
        <span className="flex gap-1">
          {task.editedAt && <EditedChip editedAt={task.editedAt} tone="border-panel-inverse-line text-panel-inverse-muted" />}
          <JobMarks task={task} tone={{ partDone: 'border-panel-inverse-accent text-panel-inverse-accent' }} />
          <PriorityChip priority={task.priority} />
        </span>
      </div>
      <h3 className="flex items-center gap-2 font-display text-[28px] leading-8 font-bold">
        <JobIcon type={task.type} className="size-6" />
        {task.type}
      </h3>
      {(task.rego || car) && (
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {task.rego && <span className="rounded-sm border-2 border-panel-inverse-ink px-2 font-mono text-xl font-semibold tracking-[0.04em] uppercase">{task.rego}</span>}
          {car && (
            <span className="inline-flex items-center gap-1.5 text-panel-inverse-muted">
              <CarIcon car={car} size={24} decorative edge="var(--color-panel-inverse-ink)" />
              {car.colour} {car.make}
            </span>
          )}
        </p>
      )}
      <ul className="grid gap-1">
        {jobLines(task, state.yards).map((line) => (
          <li key={line}>{line}</li>
        ))}
        {car && (
          <li className="flex flex-wrap items-center gap-x-3">
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="size-4 flex-none" aria-hidden />
              {carPlace(car, state.yards, state.slots)}
            </span>
            <Link
              to={`/yards?car=${encodeURIComponent(car.rego)}`}
              className="inline-flex min-h-11 items-center text-sm font-semibold text-panel-inverse-accent underline underline-offset-3 hover:decoration-2 focus-visible:outline-panel-inverse-accent"
            >
              Show on map<span className="sr-only"> ({car.rego})</span>
            </Link>
          </li>
        )}
        {onIt !== null && (
          <li className="flex items-center gap-1.5 font-mono font-medium">
            <Timer className="size-4 flex-none" aria-hidden />
            On it for {onIt} min
          </li>
        )}
        {(timed || due) && (
          <li className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-sm ${due ? DUE_TEXT[due.colour] : 'text-panel-inverse-muted'}`}>
            {timed && <span>{timed}</span>}
            {due && (
              <span className="inline-flex items-center gap-1 font-mono font-medium">
                <Clock className="size-4 flex-none" aria-hidden />
                {due.label.charAt(0).toUpperCase() + due.label.slice(1)}
              </span>
            )}
          </li>
        )}
      </ul>
      <HandoverNote task={task} className="text-sm text-panel-inverse-muted" />
      {task.details && <p className="border-t border-panel-inverse-line pt-3 text-panel-inverse-muted">{task.details}</p>}
      {children}
    </article>
  )
}
