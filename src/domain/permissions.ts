import type { Staff, Task } from './types.ts'

/**
 * Who can do what (plan section 4). The demo store checks these; the Supabase version (Phase 3)
 * enforces the same rules again in the database.
 */
export type Action = 'createTask' | 'startTask' | 'finishTask' | 'editCars'

export function can(staff: Staff, action: Action): boolean {
  const isGroomer = staff.role === 'groomer'
  return action === 'createTask' ? !isGroomer : isGroomer
}

/** Anyone can cancel their own queued task; Tracy (manager) and RJ (GM) can cancel any unfinished task. */
export function canCancel(staff: Staff, task: Task): boolean {
  if (staff.role === 'manager' || staff.role === 'gm') return task.status === 'queued' || task.status === 'in_progress'
  return task.createdBy === staff.id && task.status === 'queued'
}
