import { queueOrder } from '../domain/queue.ts'
import type { Staff, Task } from '../domain/types.ts'

/** One column of the office board: a groomer, or the shared Any groomer list. */
export interface Lane {
  /** The groomer's staff id, or null for Any groomer. */
  id: string | null
  name: string
  kind: 'busy' | 'free' | 'break' | 'off' | 'any'
  /** Jobs in progress. */
  current: Task[]
  /** Queued jobs for this lane, in queue order. */
  queued: Task[]
}

const WORD = { busy: 'Busy', free: 'Free', break: 'On a break', off: 'Off', any: '' } as const

/** The word beside a column's name, so status never rests on colour alone. */
export const markerWord = (kind: Lane['kind']): string => WORD[kind]

/** One line under the name: what the day looks like for this column. */
export function laneLine(lane: Lane, done: number, avgJobMin: number | null): string {
  if (lane.kind === 'any') return lane.queued.length ? `${lane.queued.length} waiting. The first free groomer takes it.` : 'Nothing waiting for any groomer.'
  return `${done} done today${avgJobMin === null ? '' : `, average ${avgJobMin} min`}`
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
      const kind = going.length ? 'busy' : !here ? 'off' : s.shiftStatus === 'on_break' ? 'break' : 'free'
      return [{ id: s.id, name: s.name, kind, current: going, queued: mine }]
    })
  return [...people, { id: null, name: 'Any groomer', kind: 'any', current: current(null), queued: queued.filter((t) => t.assignedTo === null) }]
}

/** The marker beside a groomer's name: a colour, and always the word too (markerWord). */
export const MARKER: Record<Exclude<Lane['kind'], 'any'>, { dot: string; text: string }> = {
  busy: { dot: 'bg-brand', text: 'text-brand-text' },
  free: { dot: 'bg-free', text: 'text-free' },
  break: { dot: 'bg-soon', text: 'text-soon' },
  off: { dot: 'bg-ink-muted', text: 'text-ink-muted' },
}
