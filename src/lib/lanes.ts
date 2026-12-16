import { pausedFirst } from '../../supabase/functions/_shared/alertRules.ts'
import { forGroomers, queueOrder } from '../domain/queue.ts'
import type { Staff, Task } from '../domain/types.ts'

/** One column of the office board: a groomer or mechanic, or a shared list (Any groomer, Any mechanic). */
export interface Lane {
  /** The person's staff id, or null for Any groomer and Any mechanic. */
  id: string | null
  /** 'service' for the Any mechanic lane (owner, 16 Dec 2026); missing for every other lane. */
  team?: 'service'
  /** Which heading the column sits under on the board. */
  group: 'groomers' | 'mechanics'
  name: string
  kind: 'busy' | 'free' | 'break' | 'off' | 'any'
  /** Jobs in progress. */
  current: Task[]
  /** Queued jobs for this lane, in queue order; a person's paused jobs (Phase 38) first. */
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

/** A column's day so far (Phase 32): jobs done today (counted by the caller), on the go now, paused (Phase 38; left out for none) and waiting. */
export interface LaneDay {
  done: number
  onTheGo: number
  paused?: number
  waiting: number
}

export const laneDay = (lane: Lane, done: number): LaneDay => {
  const paused = lane.queued.filter((t) => t.pausedAt).length
  return { done, onTheGo: lane.current.length, ...(paused && { paused }), waiting: lane.queued.length - paused }
}

/** The day bar's segments, one per job, in the Today strip's order: done, on the go, waiting (a paused one counts as waiting here). */
export const daySegments = ({ done, onTheGo, paused = 0, waiting }: LaneDay): ('done' | 'on_the_go' | 'waiting')[] => [
  ...Array<'done'>(done).fill('done'),
  ...Array<'on_the_go'>(onTheGo).fill('on_the_go'),
  ...Array<'waiting'>(paused + waiting).fill('waiting'),
]

/** One line under the name, the day bar in words: "3 done, 1 on the go, 1 waiting", leaving out what is zero. */
export function laneLine(lane: Lane, day: LaneDay): string {
  const who = lane.team ? 'mechanic' : 'groomer'
  if (lane.kind === 'any') return day.waiting ? `${day.waiting} waiting. The first free ${who} takes it.` : `Nothing waiting for any ${who}.`
  const parts = [day.done && `${day.done} done`, day.onTheGo && `${day.onTheGo} on the go`, day.paused && `${day.paused} paused`, day.waiting && `${day.waiting} waiting`].filter(Boolean)
  return parts.length ? parts.join(', ') : 'Nothing yet today'
}

/** The board's two groups, in order, with their headings. */
export const LANE_GROUPS = [
  { key: 'groomers', title: 'Groomers' },
  { key: 'mechanics', title: 'Mechanics' },
] as const

/** The board's columns split under their headings; a group with no column is left out. */
export const laneGroups = (lanes: Lane[]) => LANE_GROUPS.map((g) => ({ ...g, lanes: lanes.filter((l) => l.group === g.key) })).filter((g) => g.lanes.length > 0)

/**
 * The office board's columns (queued jobs booked for a later day are left out until their day), in two groups: Any groomer
 * first, then every active groomer who isn't Off; then Any mechanic first (left out while there is no mechanic and no job
 * for one), then the mechanics. Someone Off (or hidden) shows only while they still hold a job, so a job in progress never disappears.
 */
export function boardLanes(staff: Staff[], tasks: Task[], now: Date = new Date()): Lane[] {
  const queued = queueOrder(tasks, staff, now)
  const current = (id: string | null) => tasks.filter((t) => t.status === 'in_progress' && t.assignedTo === id)
  const people = (role: 'groomer' | 'mechanic', group: Lane['group']) =>
    staff
      .filter((s) => s.role === role)
      .flatMap((s): Lane[] => {
        const going = current(s.id)
        const mine = pausedFirst(queued.filter((t) => t.assignedTo === s.id))
        const here = s.active && s.shiftStatus !== 'off'
        if (!here && !going.length && !mine.length) return []
        return [{ id: s.id, group, name: s.name, kind: personKind(s, going.length > 0), current: going, queued: mine }]
      })
  const shared = (service: boolean) => queued.filter((t) => t.assignedTo === null && forGroomers(t) !== service)
  const any: Lane = { id: null, group: 'groomers', name: 'Any groomer', kind: 'any', current: [], queued: shared(false) }
  const mechanics = people('mechanic', 'mechanics')
  const anyMechanic: Lane = { id: null, team: 'service', group: 'mechanics', name: 'Any mechanic', kind: 'any', current: [], queued: shared(true) }
  const service = mechanics.length || anyMechanic.queued.length ? [anyMechanic, ...mechanics] : []
  return [any, ...people('groomer', 'groomers'), ...service]
}

/** The dot colour and word colour for each status. Busy is red by the owner's decision, always with its word (brand guide). */
export const MARKER: Record<Exclude<Lane['kind'], 'any'>, { dot: string; text: string }> = {
  busy: { dot: 'bg-alert', text: 'text-alert' },
  free: { dot: 'bg-free', text: 'text-free' },
  break: { dot: 'bg-soon', text: 'text-soon' },
  off: { dot: 'bg-ink-muted', text: 'text-ink-muted' },
}
