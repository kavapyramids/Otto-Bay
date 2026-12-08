import { format, isSameDay } from 'date-fns'
import { Clock, Flag, MapPin, User } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { nameIs, staffName } from '../domain/permissions.ts'
import { isBooked } from '../domain/queue.ts'
import { urgency, type UrgencyColour } from '../domain/urgency.ts'
import type { Priority, Task } from '../domain/types.ts'
import { jobCardId } from '../lib/focus.ts'
import { bookedLabel } from '../lib/status.ts'
import { carPlace } from '../lib/slots.ts'
import { timedLabel } from '../lib/time.ts'
import { useApp, useMe } from '../state.tsx'
import CarIcon from './CarIcon.tsx'
import PhotoThumbs from './PhotoThumbs.tsx'

/** Card colours from the brand guide's time-warning table. The countdown is always written out too. */
const CARD: Record<UrgencyColour, { card: string; stripe: string; text: string }> = {
  white: { card: 'bg-surface', stripe: 'border-l-ink-muted', text: 'text-ink-muted' },
  yellow: { card: 'bg-soon-tint', stripe: 'border-l-soon', text: 'text-soon' },
  orange: { card: 'bg-close-tint', stripe: 'border-l-close', text: 'text-close' },
  red: { card: 'bg-overdue-tint', stripe: 'border-l-alert', text: 'text-alert' },
}

const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export const PLATE = 'inline-block rounded-sm border border-ink px-1.5 font-mono text-base font-semibold tracking-[0.04em] uppercase'

/** Links to the car's bay on the Map page. */
export function RegoPlate({ rego }: { rego: string }) {
  const { state } = useApp()
  const plate = PLATE
  if (!state.cars.some((c) => c.rego === rego)) return <span className={plate}>{rego}</span>
  return (
    <Link to={`/yards?car=${encodeURIComponent(rego)}`} className={`${plate} hover:bg-ink hover:text-surface max-sm:inline-flex max-sm:min-h-11 max-sm:min-w-11 max-sm:items-center max-sm:justify-center pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:min-w-11 pointer-coarse:items-center pointer-coarse:justify-center`} title="Show on the yard map">
      {rego}
    </Link>
  )
}

function PriorityChip({ priority }: { priority: Priority | null }) {
  const p = priority ?? 'medium'
  const style = p === 'high' ? 'border-alert text-alert' : 'border-line text-ink-muted'
  return <span className={`rounded-full border px-2 text-xs font-semibold ${style}`}>{capitalise(p)}</span>
}

interface TaskCardProps {
  task: Task
  /** The groomer's Now card: bigger type and the urgency stripe. */
  big?: boolean
  /** In a named groomer's column, which already says who the job is for. */
  hideFor?: boolean
  /** The card's heading level: h3 under a page section, h4 inside the office board. */
  heading?: 'h3' | 'h4'
  children?: ReactNode
}

export default function TaskCard({ task, big = false, hideFor = false, heading: Heading = 'h3', children }: TaskCardProps) {
  const { state, now } = useApp()
  const me = useMe()
  const { colour, label } = urgency(task, now)
  const style = CARD[colour]
  // Never a raw id on the card: anyone not in the list is Someone, as everywhere else. Only a known admin is Office (Phase 26).
  const asker = staffName(state.staff, task.createdBy, 'Someone', me)
  const car = task.rego ? state.cars.find((c) => c.rego === task.rego) : undefined
  const forName = task.assignedTo ? staffName(state.staff, task.assignedTo, '', me) : ''
  const timed = timedLabel(task, now)
  const finished = task.status === 'done' || task.status === 'cancelled'

  return (
    <article
      id={jobCardId(task.id)}
      tabIndex={-1}
      className={`rounded-md border border-line ${finished ? 'bg-surface' : style.card} ${big ? `border-l-4 ${style.stripe} p-4` : 'p-3'}`}
      aria-label={`${task.type}${task.rego ? ` ${task.rego}` : ''}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Heading className={`font-display font-bold ${big ? 'text-[28px] leading-8' : 'text-lg leading-6'}`}>{task.type}</Heading>
        <span className="flex gap-1">
          {task.flagged && (
            <span className="flex items-center gap-1 rounded-full border border-alert px-2 text-xs font-semibold text-alert">
              <Flag className="size-3" aria-hidden />
              Flagged
            </span>
          )}
          {task.status === 'cancelled' && <span className="rounded-full border border-line px-2 text-xs font-semibold text-ink-muted">Cancelled</span>}
          {task.editedAt && !finished && (
            <span className="rounded-full border border-line px-2 text-xs font-semibold text-ink-muted" title={`Changed at ${format(new Date(task.editedAt), 'h:mm aaa')}`}>
              Edited
            </span>
          )}
          {task.status === 'queued' && task.scheduledFor !== null && isBooked(task, now) && (
            <span className="rounded-full border border-line px-2 text-xs font-semibold text-ink-muted">{bookedLabel(task.scheduledFor)}</span>
          )}
          {task.status === 'queued' && task.assignedTo === null && (
            <span className="rounded-full border border-ink px-2 text-xs font-semibold">Any groomer</span>
          )}
          {!finished && <PriorityChip priority={task.priority} />}
        </span>
      </div>

      {(task.rego || task.details) && (
        <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
          {task.rego && <RegoPlate rego={task.rego} />}
          {car && (
            <span className="inline-flex items-center gap-1.5 text-ink-muted">
              <CarIcon car={car} size={20} decorative />
              {car.colour} {car.make}
            </span>
          )}
        </p>
      )}
      {task.details && <p className="mt-1">{task.details}</p>}

      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-muted">
        {car && (
          <li className="flex items-center gap-1">
            <MapPin className="size-4" aria-hidden />
            <Link to={`/yards?car=${encodeURIComponent(car.rego)}`} className="underline hover:text-ink max-sm:inline-flex max-sm:min-h-11 max-sm:items-center pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center">
              {carPlace(car, state.yards, state.slots)}
            </Link>
          </li>
        )}
        <li className="flex items-center gap-1">
          <User className="size-4" aria-hidden />
          {asker}
        </li>
        {task.status === 'queued' && forName && !hideFor && me.role !== 'groomer' && <li>For {forName}</li>}
        {task.status === 'in_progress' && forName && task.assignedTo !== me.id && <li>{nameIs(forName)} on it</li>}
        {task.status === 'done' && forName && me.role !== 'groomer' && <li>Done by {forName}</li>}
        {!finished && timed && <li>{timed}</li>}
        {!finished && (
          <li className={`flex items-center gap-1 font-mono font-medium ${style.text}`}>
            <Clock className="size-4" aria-hidden />
            {capitalise(label)}
          </li>
        )}
        {task.finishedAt && <li>Finished {format(new Date(task.finishedAt), isSameDay(task.finishedAt, now) ? 'h:mm aaa' : 'EEE d MMM, h:mm aaa')}</li>}
      </ul>

      {task.finishNote && <p className="mt-2 border-l-2 border-line pl-2 text-sm">“{task.finishNote}”</p>}
      {task.status === 'done' && <PhotoThumbs task={task} />}
      {children && <div className="mt-3 flex flex-wrap gap-2">{children}</div>}
    </article>
  )
}

/** Brand buttons: red for the one main action on a screen, outline for the rest. */
export const BTN_MAIN = 'rounded-sm bg-brand px-4 py-2 font-semibold text-on-brand hover:bg-brand-deep disabled:opacity-50'
export const BTN = 'rounded-sm border border-line bg-surface px-4 py-2 font-semibold text-ink hover:border-ink disabled:opacity-50'
