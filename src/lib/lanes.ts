import { worksTeam } from '../domain/permissions.ts'
import { forGroomers, queueOrder } from '../domain/queue.ts'
import type { Staff, Task } from '../domain/types.ts'

/** One column of the office board: a groomer, the shared Any groomer list, or the Service team's one queue. */
export interface Lane {
  /** The groomer's staff id, or null for Any groomer and for the Service team. */
  id: string | null
  /** 'service' for the Service team's lane (Phase 36); missing for the groomers' lanes. */
  team?: 'service'
  /** The Service team's lane: the first names of the people on a job now. */
  onJobs?: string[]
  name: string
  kind: 'busy' | 'free' | 'break' | 'off' | 'any'
  /** Jobs in progress. */
  current: Task[]
  /** Queued jobs for this lane, in queue order. */
  queued: Task[]
}

const WORD = { busy: 'Busy', free: 'Free', break: 'On a break', off: 'Off shift', any: '' } as const

/** The word beside a column's name, so status never rests on colour alone. */
export const markerWord = (kind: Lane['kind']): string => WORD[kind]

/** A person's status: Busy with a job on the go, else Off shift (or turned off), On a break or Free. The one place this is worked out. */
export const personKind = (s: Staff, hasJobOnTheGo: boolean): Exclude<Lane['kind'], 'any'> =>
  hasJobOnTheGo ? 'busy' : !s.active || s.shiftStatus === 'off' ? 'off' : s.shiftStatus === 'on_break' ? 'break' : 'free'

/** The same from the whole job list, for the places that have no lane (the header, the Staff page). */
export const staffKind = (s: Staff, tasks: Task[]) => personKind(s, tasks.some((t) => t.status === 'in_progress' && t.assignedTo === s.id))

/** A column's day so far (Phase 32): jobs done today (counted by the caller), on the go now, and waiting. */
export interface LaneDay {
  done: number
  onTheGo: number
  waiting: number
}

export const laneDay = (lane: Lane, done: number): LaneDay => ({ done, onTheGo: lane.current.length, waiting: lane.queued.length })

/** The day bar's segments, one per job, in the Today strip's order: done, on the go, waiting. */
export const daySegments = ({ done, onTheGo, waiting }: LaneDay): ('done' | 'on_the_go' | 'waiting')[] => [
  ...Array<'done'>(done).fill('done'),
  ...Array<'on_the_go'>(onTheGo).fill('on_the_go'),
  ...Array<'waiting'>(waiting).fill('waiting'),
]

/** One line under the name, the day bar in words: "3 done, 1 on the go, 1 waiting", leaving out what is zero. */
export function laneLine(lane: Lane, day: LaneDay): string {
  if (lane.team) {
    const on = lane.onJobs ?? []
    const who = on.length ? `${on.length === 1 ? on[0] : `${on.slice(0, -1).join(', ')} and ${on[on.length - 1]}`} ${on.length === 1 ? 'is' : 'are'} on ${on.length === 1 ? 'a job' : 'jobs'}.` : ''
    const waiting = day.waiting ? `${day.waiting} waiting.` : ''
    return [who, waiting].filter(Boolean).join(' ') || 'Nothing waiting for the Service team.'
  }
  if (lane.kind === 'any') return day.waiting ? `${day.waiting} waiting. The first free groomer takes it.` : 'Nothing waiting for any groomer.'
  const parts = [day.done && `${day.done} done`, day.onTheGo && `${day.onTheGo} on the go`, day.waiting && `${day.waiting} waiting`].filter(Boolean)
  return parts.length ? parts.join(', ') : 'Nothing yet today'
}

/**
 * The office board's columns (queued jobs booked for a later day are left out until their day): every active groomer who isn't Off, a groomer who is Off (or hidden) only while they
 * still hold a job, then Any groomer last. A job in progress for someone Off therefore never disappears.
 */
export function boardLanes(staff: Staff[], tasks: Task[], now: Date = new Date()): Lane[] {
  const queued = queueOrder(tasks, staff, now)
  const current = (id: string | null) => tasks.filter((t) => t.status === 'in_progress' && t.assignedTo === id)
  const people = staff
    .filter((s) => s.role === 'groomer')
    .flatMap((s): Lane[] => {
      const going = current(s.id)
      const mine = queued.filter((t) => t.assignedTo === s.id)
      const here = s.active && s.shiftStatus !== 'off'
      if (!here && !going.length && !mine.length) return []
      const kind = personKind(s, going.length > 0)
      return [{ id: s.id, name: s.name, kind, current: going, queued: mine }]
    })
  const any: Lane = { id: null, name: 'Any groomer', kind: 'any', current: current(null), queued: queued.filter((t) => t.assignedTo === null && forGroomers(t)) }
  return [...people, any, ...serviceLane(staff, tasks, queued)]
}

/** The Service team's lane (Phase 36): one queue for the whole department, Now for each person on one of its jobs. Left out while the department has nobody and no job. */
function serviceLane(staff: Staff[], tasks: Task[], queued: Task[]): Lane[] {
  const current = tasks.filter((t) => t.status === 'in_progress' && t.team === 'service')
  const waiting = queued.filter((t) => t.team === 'service' && t.assignedTo === null)
  const crew = staff.filter((s) => s.active && worksTeam(s, 'service') && s.role !== 'admin')
  if (!crew.length && !current.length && !waiting.length) return []
  const kind = current.length ? 'busy' : crew.some((s) => s.shiftStatus === 'on_shift') ? 'free' : 'off'
  const onJobs = current.map((t) => staff.find((s) => s.id === t.assignedTo)?.name ?? '').filter(Boolean)
  return [{ id: null, team: 'service', name: 'Service team', kind, current, queued: waiting, onJobs }]
}

/** The dot colour and word colour for each status. Busy is red by the owner's decision, always with its word (brand guide). */
export const MARKER: Record<Exclude<Lane['kind'], 'any'>, { dot: string; text: string }> = {
  busy: { dot: 'bg-alert', text: 'text-alert' },
  free: { dot: 'bg-free', text: 'text-free' },
  break: { dot: 'bg-soon', text: 'text-soon' },
  off: { dot: 'bg-ink-muted', text: 'text-ink-muted' },
}
