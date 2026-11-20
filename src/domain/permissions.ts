import type { Staff, Task } from './types.ts'

/**
 * Who can do what (plan section 4). The demo store checks these; the Supabase version (Phase 3)
 * enforces the same rules again in the database.
 */
export type Action = 'createTask' | 'startTask' | 'finishTask' | 'editCars' | 'viewReports' | 'reprioritise' | 'setShift'

const isBoss = (staff: Staff) => staff.role === 'manager' || staff.role === 'gm'

export function can(staff: Staff, action: Action): boolean {
  const isGroomer = staff.role === 'groomer'
  if (action === 'viewReports' || action === 'reprioritise') return isBoss(staff)
  return action === 'createTask' ? !isGroomer : isGroomer
}

/** The person who asked, Tracy or RJ can change a task while it's still queued. Same rule as update_task in the database. */
export function canEdit(staff: Staff, task: Task): boolean {
  return task.status === 'queued' && (task.createdBy === staff.id || isBoss(staff))
}

/** Anyone can cancel their own queued task; Tracy (manager) and RJ (GM) can cancel any unfinished task. */
export function canCancel(staff: Staff, task: Task): boolean {
  if (isBoss(staff)) return task.status === 'queued' || task.status === 'in_progress'
  return task.createdBy === staff.id && task.status === 'queued'
}
