import type { LockChoice } from '../domain/queue.ts'
import type { Car, Slot, Staff, Task, Yard } from '../domain/types.ts'
import type { Database } from './database.types.ts'
import type { LogEntry, TaskDraft } from './store.ts'

/** The one place database rows (snake_case) turn into the app's shapes (camelCase), and back into function arguments. */

type Tables = Database['public']['Tables']
type Row<T extends keyof Tables> = Tables[T]['Row']
type Args<F extends keyof Database['public']['Functions']> = Database['public']['Functions'][F]['Args']

export const toStaff = (r: Row<'staff'>): Staff => ({ id: r.id, name: r.name, role: r.role, rank: r.rank })

export const toYard = (r: Pick<Row<'yards'>, 'id' | 'name'>): Yard => ({ id: r.id, name: r.name })

export const toSlot = (r: Row<'slots'>): Slot => ({ yardId: r.yard_id, code: r.code, x: r.x, y: r.y, vertical: r.vertical })

export const toCar = (r: Row<'cars'>): Car => ({ rego: r.rego, make: r.make, colour: r.colour, yardId: r.yard_id, slot: r.slot })

export const toTask = (r: Row<'tasks'>): Task => ({
  id: r.id,
  type: r.type,
  details: r.details,
  rego: r.rego,
  priority: r.priority,
  startBy: r.start_by,
  doneBy: r.done_by,
  createdBy: r.created_by,
  createdAt: r.created_at,
  status: r.status,
  startedAt: r.started_at,
  finishedAt: r.finished_at,
  finishNote: r.finish_note,
  flagged: r.flagged,
})

export const toLog = (r: Row<'task_log'>): LogEntry => ({ at: r.at, staffId: r.staff_id, action: r.action, taskId: r.task_id, rego: r.rego })

/** Blank fields are left out, so the function's defaults (null) apply. */
export function createTaskArgs(draft: TaskDraft, choice?: LockChoice): Args<'create_task'> {
  return {
    p_type: draft.type,
    p_details: draft.details,
    ...(draft.rego && { p_rego: draft.rego }),
    ...(draft.priority && { p_priority: draft.priority }),
    ...(draft.startBy && { p_start_by: draft.startBy }),
    ...(draft.doneBy && { p_done_by: draft.doneBy }),
    ...(choice && { p_choice: choice }),
  }
}

export function saveCarArgs(car: Car, isNew: boolean): Args<'save_car'> {
  return {
    p_rego: car.rego,
    p_make: car.make,
    p_colour: car.colour,
    ...(car.yardId && car.slot && { p_yard: car.yardId, p_slot: car.slot }),
    p_is_new: isNew,
  }
}
