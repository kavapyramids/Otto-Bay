import { isBusy } from '../domain/queue.ts'
import type { Role, ShiftStatus, Task } from '../domain/types.ts'

/** What each role is called on screen (sign-in picker, Staff page). */
export const ROLE_NAME: Record<Role, string> = { groomer: 'Groomer', sales: 'Sales', manager: 'Branch manager', gm: 'General manager' }

export type GroomerStatus =
  | { kind: 'busy'; text: string; task: Task }
  | { kind: 'waiting' | 'free' | 'break' | 'off'; text: string }

/** The office status line: on a job, on a break or off, jobs waiting for him to tap Start, or free. */
export function groomerStatus(name: string, tasks: Task[], shift: ShiftStatus = 'on_shift'): GroomerStatus {
  const busy = tasks.find((t) => t.status === 'in_progress')
  if (busy) return { kind: 'busy', text: `${name} is on: ${busy.type}`, task: busy }
  if (shift === 'on_break') return { kind: 'break', text: `${name} is on a break` }
  if (shift === 'off') return { kind: 'off', text: `${name} is off` }
  const waiting = tasks.filter((t) => t.status === 'queued').length
  if (waiting) return { kind: 'waiting', text: `${name} has ${waiting} ${waiting === 1 ? 'job' : 'jobs'} waiting to start` }
  return { kind: 'free', text: `${name} is free` }
}

/**
 * The question asked before a task is sent, or null to send straight away. A job in progress is the one-job lock
 * (the database insists on the answer); a break or being off is information only, asked the same way.
 */
export function lockQuestion(name: string, tasks: Task[], shift: ShiftStatus): string | null {
  const why = isBusy(tasks) ? 'is on a job' : shift === 'on_break' ? 'is on a break' : shift === 'off' ? 'is off' : null
  return why && `${name} ${why}. Add this to his queue, or sort it yourself?`
}

const ordinal = (n: number) => {
  const suffix = n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')
  return `${n}${suffix}`
}

/** After an edit: where the job now sits. `place` is its 0-based spot in queueOrder(); `busy` is a job in progress. */
export function updatedMessage(name: string, place: number, busy: boolean): string {
  if (place === 0) return busy ? `Updated. It's next in ${name}'s queue.` : "Updated. It's up now."
  return `Updated. It's now ${ordinal(place + 1)} in ${name}'s queue.`
}
