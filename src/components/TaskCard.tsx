import { format, isSameDay } from 'date-fns'
import { Clock, Flag, MapPin } from 'lucide-react'
import type { MouseEvent, ReactNode } from 'react'
import { useContext } from 'react'
import { Link } from 'react-router'
import { anyWords } from '../domain/forList.ts'
import { jobLines } from '../domain/jobs.ts'
import { isWorker, nameIs, staffName } from '../domain/permissions.ts'
import { isBooked } from '../domain/queue.ts'
import { urgency, type UrgencyColour } from '../domain/urgency.ts'
import type { Task } from '../domain/types.ts'
import { jobCardId } from '../lib/focus.ts'
import { bookedLabel } from '../lib/status.ts'
import { carPlace } from '../lib/slots.ts'
import { timedLabel } from '../lib/time.ts'
import { useApp, useMe } from '../state.tsx'
import { InCarPanel, useOpenCar } from './carPanelContext.ts'
import CarIcon from './CarIcon.tsx'
import { JobIcon } from './JobTypeButtons.tsx'
import PhotoThumbs from './PhotoThumbs.tsx'
import { HandoverNote, JobMarks } from './HandoverBits.tsx'
import PriorityChip from './PriorityChip.tsx'

/** Card colours from the brand guide's time-warning table. The countdown is always written out too. */
const CARD: Record<UrgencyColour, { card: string; stripe: string; text: string }> = {
  white: { card: 'bg-surface', stripe: 'border-l-ink-muted', text: 'text-ink-muted' },
  yellow: { card: 'bg-soon-tint', stripe: 'border-l-soon', text: 'text-soon' },
  orange: { card: 'bg-close-tint', stripe: 'border-l-close', text: 'text-close' },
  red: { card: 'bg-overdue-tint', stripe: 'border-l-alert', text: 'text-alert' },
}

const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export const PLATE = 'inline-block rounded-sm border border-ink px-1.5 font-mono text-base font-semibold tracking-[0.04em] uppercase'

/** "Edited" with the time of the change as its hover title. `tone` is its border and text colour (the Now panel passes its own). */
export function EditedChip({ editedAt, tone = 'border-line text-ink-muted' }: { editedAt: string; tone?: string }) {
  return (
    <span className={`rounded-full border px-2 text-xs font-semibold ${tone}`} title={`Changed at ${format(new Date(editedAt), 'h:mm aaa')}`}>
      Edited
    </span>
  )
}

/** Opens the car's panel over the page (Phase 38); drawn on its own, with no panel to open, it links to the car's bay on the Map instead. Inside a car's panel it is plain. */
export function RegoPlate({ rego }: { rego: string }) {
  const { state } = useApp()
  const openCar = useOpenCar()
  const inPanel = useContext(InCarPanel)
  const car = state.cars.find((c) => c.rego === rego)
  // A stock car has no rego yet: its plate is dashed and reads "Stock 40217".
  const plate = car?.registered === false ? `${PLATE} border-dashed` : PLATE
  const words = car?.registered === false ? `Stock ${rego}` : rego
  if (!car || inPanel) return <span className={plate}>{words}</span>
  const look = `${plate} hover:bg-ink hover:text-surface max-sm:inline-flex max-sm:min-h-11 max-sm:min-w-11 max-sm:items-center max-sm:justify-center pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:min-w-11 pointer-coarse:items-center pointer-coarse:justify-center`
  if (!openCar)
    return (
      <Link to={`/yards?car=${encodeURIComponent(rego)}`} className={look} title="Show on the yard map">
        {words}
      </Link>
    )
  return (
    <button type="button" onClick={(e) => openCar(rego, e.currentTarget)} className={`${look} cursor-pointer bg-transparent`} aria-haspopup="dialog" title="Open the car">
      {words}
    </button>
  )
}

interface TaskCardProps {
  task: Task
  /** The groomer's Now card: bigger type and the urgency stripe. */
  big?: boolean
  /** The job a groomer is on now, on the office board (Phase 32): a teal left edge marks it as the current one. */
  current?: boolean
  /** In a named groomer's column, which already says who the job is for. */
  hideFor?: boolean
  /** The card's heading level: h3 under a page section, h4 inside the office board. */
  heading?: 'h3' | 'h4'
  /** Makes the whole card a button that opens the job's details (the Office). The rego plate and anything in `children` still work on their own. */
  onOpen?: (e: MouseEvent<HTMLButtonElement>) => void
  children?: ReactNode
}

export default function TaskCard({ task, big = false, current = false, hideFor = false, heading: Heading = 'h3', onOpen, children }: TaskCardProps) {
  const { state, now } = useApp()
  const me = useMe()
  const { colour, label } = urgency(task, now)
  const style = CARD[colour]
  const car = task.rego ? state.cars.find((c) => c.rego === task.rego) : undefined
  const forName = task.assignedTo ? staffName(state.staff, task.assignedTo, '', me) : ''
  const timed = timedLabel(task, now)
  const finished = task.status === 'done' || task.status === 'cancelled'

  return (
    <article
      id={jobCardId(task.id)}
      tabIndex={-1}
      className={`rounded-md border border-line ${finished ? 'bg-surface' : style.card} ${big ? `border-l-4 ${style.stripe} p-4` : current ? 'border-l-4 border-l-brand p-3 hover:border-l-brand' : 'p-3'}${onOpen ? ' relative hover:border-ink' : ''}`}
      aria-label={`${task.type}${task.rego ? ` ${task.rego}` : ''}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Heading className={`font-display font-bold ${big ? 'text-[28px] leading-8' : 'text-lg leading-6'}`}>
          {onOpen ? (
            // The button's tap area stretches over the whole card (after:inset-0); the plate, photos and buttons sit above it.
            <button type="button" onClick={onOpen} className="text-left after:absolute after:inset-0 after:cursor-pointer after:rounded-md">
              <JobIcon type={task.type} className="mr-1.5 inline size-5 align-text-bottom" />
              {task.type}
              <span className="sr-only">{task.rego ? ` ${task.rego}` : ''}, show details</span>
            </button>
          ) : (
            <>
              <JobIcon type={task.type} className="mr-1.5 inline size-5 align-text-bottom" />
              {task.type}
            </>
          )}
        </Heading>
        <span className="flex gap-1">
          {task.flagged && (
            <span className="flex items-center gap-1 rounded-full border border-alert px-2 text-xs font-semibold text-alert">
              <Flag className="size-3" aria-hidden />
              Flagged
            </span>
          )}
          {task.status === 'cancelled' && <span className="rounded-full border border-line px-2 text-xs font-semibold text-ink-muted">Cancelled</span>}
          {task.editedAt && !finished && <EditedChip editedAt={task.editedAt} />}
          {task.status === 'queued' && task.scheduledFor !== null && isBooked(task, now) && (
            <span className="rounded-full border border-line px-2 text-xs font-semibold text-ink-muted">{bookedLabel(task.scheduledFor)}</span>
          )}
          {task.status === 'queued' && task.assignedTo === null && (
            <span className="rounded-full border border-ink px-2 text-xs font-semibold">{anyWords(task)}</span>
          )}
          <JobMarks task={task} />
          {!finished && <PriorityChip priority={task.priority} />}
        </span>
      </div>

      {(task.rego || task.details) && (
        <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
          {task.rego && (
            <span className="relative z-10">
              <RegoPlate rego={task.rego} />
            </span>
          )}
          {car && (
            <span className="inline-flex items-center gap-1.5 text-ink-muted">
              <CarIcon car={car} size={20} decorative />
              {car.colour} {car.make}
            </span>
          )}
        </p>
      )}
      {task.details && <p className="mt-1">{task.details}</p>}
      <div className="mt-2 empty:hidden">
        <HandoverNote task={task} />
      </div>

      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-muted">
        {jobLines(task, state.yards).map((line) => (
          <li key={line} className="font-medium text-ink">
            {line}
          </li>
        ))}
        {car && (
          <li className="flex items-center gap-1">
            <MapPin className="size-4" aria-hidden />
            {carPlace(car, state.yards, state.slots)}
          </li>
        )}
        {task.status === 'queued' && task.pausedAt && forName && (
          <li className="font-medium text-ink">{task.assignedTo === me.id ? 'Still yours. The clock keeps running while it is paused.' : `Paused. Still ${forName}'s.`}</li>
        )}
        {task.status === 'queued' && !task.pausedAt && forName && !hideFor && !isWorker(me) && <li>For {forName}</li>}
        {task.status === 'in_progress' && forName && task.assignedTo !== me.id && <li>{nameIs(forName)} on it</li>}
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
      {task.status === 'done' && (
        <div className="relative z-10">
          <PhotoThumbs task={task} />
        </div>
      )}
      {children && <div className="relative z-10 mt-3 flex flex-wrap gap-2">{children}</div>}
    </article>
  )
}

/** The button kinds live in buttons.ts; these two stay here so older imports keep working. */
export { BTN, BTN_MAIN } from './buttons.ts'
