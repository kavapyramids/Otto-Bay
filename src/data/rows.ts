import { isBodyType } from '../domain/bodyType.ts'
import type { LockChoice, TaskChanges } from '../domain/queue.ts'
import type { Car, Colour, Section, Slot, Staff, Task, TaskPhoto, TaskType, Yard } from '../domain/types.ts'
import type { HistoryKind, HistoryRow } from '../domain/history.ts'
import type { YardLayout } from '../domain/yards.ts'
import type { LayoutChange, LayoutSnapshot } from '../domain/layoutHistory.ts'
import type { Database } from './database.types.ts'
import type { CarDraft, LogEntry, TaskDraft } from './store.ts'

/** The one place database rows (snake_case) turn into the app's shapes (camelCase), and back into function arguments. */

type Tables = Database['public']['Tables']
type Row<T extends keyof Tables> = Tables[T]['Row']
type Args<F extends keyof Database['public']['Functions']> = Database['public']['Functions'][F]['Args']
// update_task has two overloads (the 8-argument one stays for tabs on an older app); the app calls the 9-argument one.
type UpdateTaskArgs = Extract<Args<'update_task'>, { p_scheduled_for: unknown }>

export const toStaff = (r: Row<'staff'>): Staff => ({ id: r.id, name: r.name, role: r.role, rank: r.rank, shiftStatus: r.shift_status, active: r.active, team: r.team })

export const toYard = (r: Pick<Row<'yards'>, 'id' | 'name'>): Yard => ({ id: r.id, name: r.name })

export const toSlot = (r: Row<'slots'>): Slot => ({
  yardId: r.yard_id,
  code: r.code,
  x: r.x,
  y: r.y,
  vertical: r.vertical,
  sectionId: r.section_id,
  ...(r.name ? { name: r.name } : {}),
})

export const toPhoto = (r: Row<'task_photos'>): TaskPhoto => ({ taskId: r.task_id, path: r.path, uploadedBy: r.uploaded_by, uploadedAt: r.uploaded_at })

/** The view's columns are all nullable in the generated types; the view never returns nulls for these. */
export const toHistoryRow = (r: Database['public']['Views']['job_history']['Row']): HistoryRow => ({
  id: r.id!,
  kind: r.kind as HistoryKind,
  at: new Date(r.at!).toISOString(),
  type: r.type as TaskType | null,
  rego: r.rego,
  askedBy: r.asked_by!,
  flagged: r.flagged ?? false,
  details: r.details ?? '',
  note: r.note,
  groomer: r.assigned_to,
})

export const toSection = (r: Row<'sections'>): Section => ({
  id: r.id,
  yardId: r.yard_id,
  name: r.name,
  prefix: r.prefix,
  rows: r.row_count,
  bays: r.bays_per_row,
  facing: r.facing,
  x: r.x,
  y: r.y,
})

/** The yard id comes from the layout, never from a row, so a save can only touch that yard (the function checks too). */
export function saveYardLayoutArgs(layout: YardLayout): Args<'save_yard_layout'> {
  return {
    p_yard: layout.yardId,
    p_name: layout.name,
    p_sections: layout.sections.map((s) => ({ id: s.id, name: s.name, prefix: s.prefix, row_count: s.rows, bays_per_row: s.bays, facing: s.facing, x: s.x, y: s.y })),
    p_slots: layout.slots.map((s) => ({ code: s.code, x: s.x, y: s.y, vertical: s.vertical, section_id: s.sectionId, name: s.name ?? null })),
  }
}

/** A body type this app doesn't know (or none, or a database from before Phase 18) is null: the icon uses the guess. */
export const toCar = (r: Row<'cars'>): Car => ({
  rego: r.rego,
  make: r.make,
  colour: r.colour,
  yardId: r.yard_id,
  slot: r.slot,
  // The enum still lists sold and on_hold (a database enum can't lose values), but a check keeps stored rows to these two.
  status: r.status === 'ready' ? 'ready' : 'needs_groom',
  bodyType: isBodyType(r.body_type) ? r.body_type : null,
  registered: r.registered,
  stockNo: r.stock_no,
  newOrUsed: r.new_or_used === 'new' || r.new_or_used === 'used' ? r.new_or_used : null,
  soldAt: r.sold_at,
  unavailable: r.unavailable,
  pickedUpAt: r.picked_up_at,
  changedAt: r.changed_at,
})

export const toColour = (r: Pick<Row<'colours'>, 'name' | 'paint'>): Colour => ({ name: r.name, paint: r.paint })

/** The database keeps 'Move to main yard' in its job type list but no row has it (20261202000000_two_yards.sql). */
export const toTask = (r: Row<'tasks'>): Task => ({
  id: r.id,
  type: r.type as TaskType,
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
  editedAt: r.edited_at,
  assignedTo: r.assigned_to,
  // A row from a database without the column (before Phase 14) is ready now, never booked.
  scheduledFor: r.scheduled_for ?? null,
})

/** One layout history entry. The snapshots are made by the database (private.yard_snapshot) in LayoutSnapshot's shape. */
export const toLayoutChange = (r: Database['public']['Functions']['yard_layout_history']['Returns'][number]): LayoutChange => ({
  id: r.id,
  at: new Date(r.at).toISOString(),
  who: r.who,
  yardId: r.yard_id,
  before: r.before as unknown as LayoutSnapshot,
  after: r.after as unknown as LayoutSnapshot,
})

export const toLog = (r: Row<'task_log'>): LogEntry => ({
  at: r.at,
  staffId: r.staff_id,
  action: r.action,
  taskId: r.task_id,
  rego: r.rego,
  note: r.note,
  targetId: r.target_staff_id ?? undefined,
})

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
    ...(draft.assignedTo && { p_assigned_to: draft.assignedTo }),
    ...(draft.scheduledFor && { p_scheduled_for: draft.scheduledFor }),
  }
}

/**
 * Every field is sent, so clearing a time or a rego clears it in the database too. The type generator marks every
 * function argument non-null, but update_task takes null to clear a field (and null as "never edited"), hence the one cast.
 */
export function updateTaskArgs(taskId: string, changes: TaskChanges, expectedEditedAt: string | null): UpdateTaskArgs {
  return {
    p_task: taskId,
    p_details: changes.details,
    p_rego: changes.rego,
    p_priority: changes.priority,
    p_start_by: changes.startBy,
    p_done_by: changes.doneBy,
    p_expected_edited_at: expectedEditedAt,
    p_assigned_to: changes.assignedTo,
    // update_task takes the full value: null clears the booked day.
    p_scheduled_for: changes.scheduledFor,
  } as UpdateTaskArgs
}

/**
 * add_car and edit_car arguments. Blank rego and stock number go as empty strings (the database counts them as none). The bay
 * is sent when the car is parked (left out, the car is not parked); the body type is always sent, null saving "back to the
 * guess" (the generated type has no null for a defaulted argument, hence the cast). A blank New or Used on an edit keeps the car's.
 */
export function addCarArgs(d: CarDraft): Args<'add_car'> {
  return {
    p_rego: d.registered ? d.rego : '',
    p_registered: d.registered,
    p_stock_no: d.stockNo,
    p_new_or_used: d.newOrUsed ?? '',
    p_make: d.make,
    p_colour: d.colour,
    p_status: d.status ?? 'needs_groom',
    p_body_type: (d.bodyType ?? null) as string,
    ...(d.yardId && d.slot && { p_yard: d.yardId, p_slot: d.slot }),
  }
}

export function editCarArgs(key: string, d: CarDraft): Args<'edit_car'> {
  return {
    p_key: key,
    p_registered: d.registered,
    p_rego: d.registered ? d.rego : '',
    p_stock_no: d.stockNo,
    p_make: d.make,
    p_colour: d.colour,
    ...(d.newOrUsed && { p_new_or_used: d.newOrUsed }),
    p_body_type: (d.bodyType ?? null) as string,
    ...(d.yardId && d.slot && { p_yard: d.yardId, p_slot: d.slot }),
  }
}
