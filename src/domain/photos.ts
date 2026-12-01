import { isAdmin, worksJobs } from './permissions.ts'
import type { Staff, Task, TaskPhoto } from './types.ts'

/**
 * Photos on jobs (Phase 6): a groomer adds up to 3 when they finish or flag their own job. Same rules as add_task_photo and
 * the job-photos storage policies in the database. Staff read them through signed URLs; only Tracy and RJ delete.
 */
export const MAX_PHOTOS = 3

/** Why these photos can't be added, or null when they can. `existing` is how many the job already has. */
export function photoProblem(staff: Staff, task: Task, existing: number, adding: number): string | null {
  if (!worksJobs(staff) || task.assignedTo !== staff.id) return 'You are not allowed to do that.'
  if (task.status !== 'done') return 'Photos go on a finished job.'
  if (existing + adding > MAX_PHOTOS) return `Up to ${MAX_PHOTOS} photos a job.`
  return null
}

export function photosOf(photos: TaskPhoto[], taskId: string): TaskPhoto[] {
  return photos.filter((p) => p.taskId === taskId).sort((a, b) => Date.parse(a.uploadedAt) - Date.parse(b.uploadedAt))
}

/** Managers, general managers and the admin delete a job photo (same rule as delete_task_photo and the job-photos storage policy). */
export const canDeleteTaskPhoto = (staff: Pick<Staff, 'role'>): boolean => staff.role === 'manager' || staff.role === 'gm' || isAdmin(staff)
