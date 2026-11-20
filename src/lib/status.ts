import type { Task } from '../domain/types.ts'

export type GroomerStatus =
  | { kind: 'busy'; text: string; task: Task }
  | { kind: 'waiting' | 'free'; text: string }

/** The office status line: on a job, jobs waiting for him to tap Start, or free. */
export function groomerStatus(name: string, tasks: Task[]): GroomerStatus {
  const busy = tasks.find((t) => t.status === 'in_progress')
  if (busy) return { kind: 'busy', text: `${name} is on: ${busy.type}`, task: busy }
  const waiting = tasks.filter((t) => t.status === 'queued').length
  if (waiting) return { kind: 'waiting', text: `${name} has ${waiting} ${waiting === 1 ? 'job' : 'jobs'} waiting to start` }
  return { kind: 'free', text: `${name} is free` }
}
