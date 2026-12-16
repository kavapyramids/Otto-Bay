import { isBodyType } from '../domain/bodyType.ts'
import type { FinishDetails, LockChoice, TaskChanges } from '../domain/queue.ts'
import type { BlockKind, Car, CarStatus, Colour, Fuel, Handover, JobTeam, Section, Slot, Staff, Task, TaskPhoto, TaskType, Yard, YardBlock } from '../domain/types.ts'
import type { HistoryKind, HistoryRow } from '../domain/history.ts'
import type { YardLayout } from '../domain/yards.ts'
import type { CarLatest, CarPanelNote, PanelSource } from '../domain/carNotes.ts'
import type { LayoutChange, LayoutSnapshot } from '../domain/layoutHistory.ts'
import type { Database } from './database.types.ts'
import type { CarDraft, LogEntry, Place, TaskDraft } from './store.ts'

/** The one place database rows (snake_case) turn into the app's shapes (camelCase), and back into function arguments. */

type Tables = Database['public']['Tables']
type Row<T extends keyof Tables> = Tables[T]['Row']
type Args<F extends keyof Database['public']['Functions']> = Database['public']['Functions'][F]['Args']
// update_task has three overloads (8 and 9 arguments for tabs on an older app, and Phase 36's 17). The app calls the
// 9-argument one when a change leaves the job's own fields alone (it keeps them), and the 17-argument one when it sets them.
type UpdateTaskArgs = Extract<Args<'update_task'>, { p_scheduled_for: unknown }>
// Phase 36's create_task, update_task and finish_task take every argument, with null for none, and have no defaults (so an
// older app's shorter calls still reach the old signatures). The type generator marks them all non-null, hence the casts.
type NewCreateArgs = Extract<Args<'create_task'>, { p_team: unknown }>
type NewUpdateArgs = Extract<Args<'update_task'>, { p_team: unknown }>
type NewFinishArgs = Extract<Args<'finish_task'>, { p_slot: unknown }>

export const toStaff = (r: Row<'staff'>): Staff => ({ id: r.id, name: r.name, role: r.role, rank: r.rank, shiftStatus: r.shift_status, active: r.active, team: r.team })

export const toYard = (r: Pick<Row<'yards'>, 'id' | 'name' | 'layout_version'>): Yard => ({ id: r.id, name: r.name, version: r.layout_version })

export const toSlot = (r: Row<'slots'>): Slot => ({
  yardId: r.yard_id,
  code: r.code,
  x: r.x,
  y: r.y,
  vertical: r.vertical,
  sectionId: r.section_id,
  ...(r.name ? { name: r.name } : {}),
})

export const toHandover = (r: Row<'task_handovers'>): Handover => ({
  taskId: r.task_id,
  byId: r.by_id,
  fromId: r.from_id,
  toId: r.to_id,
  startedAt: r.started_at,
  at: r.at,
  note: r.note,
})

export const toPhoto = (r: Row<'task_photos'>): TaskPhoto => ({ taskId: r.task_id, path: r.path, uploadedBy: r.uploaded_by, uploadedAt: r.uploaded_at })

/** The view's columns are all nullable in the generated types; the view never returns nulls for these. A "sorted it myself" row (no type) has no job. */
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
  ...(r.type
    ? {
        job: {
          team: (r.team ?? 'groomers') as JobTeam,
          senderTeam: r.sender_team ?? null,
          fuel: r.fuel as Fuel | null,
          moveToYard: r.move_to_yard,
          moveToPlace: r.move_to_place,
          backRego: r.back_rego,
          backToYard: r.back_to_yard,
          backToPlace: r.back_to_place,
        },
      }
    : {}),
  ...(r.moved ? { moved: r.moved } : {}),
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

export const toBlock = (r: Row<'yard_blocks'>): YardBlock => ({
  id: r.id,
  yardId: r.yard_id,
  kind: r.kind as BlockKind,
  x: r.x,
  y: r.y,
  w: r.w,
  h: r.h,
  ...(r.name ? { name: r.name } : {}),
})

// save_yard_layout has three overloads: 4 and 5 arguments for tabs on an older app, and Phase 38's 6 with the version seen.
type SaveLayoutArgs = Extract<Args<'save_yard_layout'>, { p_version: unknown }>

/** The yard id comes from the layout, never from a row, so a save can only touch that yard (the function checks too). */
export function saveYardLayoutArgs(layout: YardLayout): SaveLayoutArgs {
  return {
    p_yard: layout.yardId,
    p_name: layout.name,
    p_sections: layout.sections.map((s) => ({ id: s.id, name: s.name, prefix: s.prefix, row_count: s.rows, bays_per_row: s.bays, facing: s.facing, x: s.x, y: s.y })),
    p_slots: layout.slots.map((s) => ({ code: s.code, x: s.x, y: s.y, vertical: s.vertical, section_id: s.sectionId, name: s.name ?? null })),
    p_blocks: layout.blocks.map((b) => ({ id: b.id, kind: b.kind, name: b.name ?? null, x: b.x, y: b.y, w: b.w, h: b.h })),
    // Null replaces whatever is there (the generated type has no null, hence the cast).
    p_version: (layout.version ?? null) as number,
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
  status: r.status === 'ready' || r.status === 'needs_service' ? r.status : 'needs_groom',
  bodyType: isBodyType(r.body_type) ? r.body_type : null,
  registered: r.registered,
  stockNo: r.stock_no,
  newOrUsed: r.new_or_used === 'new' || r.new_or_used === 'used' ? r.new_or_used : null,
  soldAt: r.sold_at,
  unavailable: r.unavailable,
  pickedUpAt: r.picked_up_at,
  changedAt: r.changed_at,
  awayNote: r.away_note ?? null,
  soldFrom: (r.sold_from ?? null) as CarStatus | null,
})

export const toColour = (r: Pick<Row<'colours'>, 'name' | 'paint'>): Colour => ({ name: r.name, paint: r.paint })

type Returns<F extends keyof Database['public']['Functions']> = Database['public']['Functions'][F]['Returns'] extends (infer R)[] ? R : never

export const toPanelNote = (r: Returns<'car_panel_notes'>): CarPanelNote => ({
  source: r.source as PanelSource,
  id: r.id,
  jobId: r.job_id,
  jobType: r.job_type as TaskType | null,
  body: r.body,
  authorName: r.author_name,
  mine: r.mine,
  at: new Date(r.at).toISOString(),
  photoPaths: r.photo_paths,
  photoAddedBy: r.photo_added_by,
})

export const toCarLatest = (r: Returns<'car_panel_latest'>): CarLatest => ({
  rego: r.rego,
  source: r.source as PanelSource | null,
  jobType: r.job_type as TaskType | null,
  body: r.body,
  authorName: r.author_name,
  at: r.at && new Date(r.at).toISOString(),
  photoPath: r.photo_path,
  photoBucket: r.photo_bucket,
  photoCount: r.photo_count,
})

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
  // Phase 36. A database from before it has none of these: a groomers job with none of the new fields.
  team: (r.team ?? 'groomers') as JobTeam,
  fuel: (r.fuel ?? null) as Fuel | null,
  moveToYard: r.move_to_yard ?? null,
  moveToPlace: r.move_to_place ?? null,
  backRego: r.back_rego ?? null,
  backToYard: r.back_to_yard ?? null,
  backToPlace: r.back_to_place ?? null,
  statusBefore: (r.status_before ?? null) as CarStatus | null,
  senderTeam: r.sender_team ?? null,
  pausedAt: r.paused_at ?? null,
  eitherTeam: r.either_team ?? false,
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
/** Phase 36's create_task: every argument, null for none (Start by "Now" is a null start time). */
export function createTaskArgs(draft: TaskDraft, choice?: LockChoice): NewCreateArgs {
  return {
    p_type: draft.type,
    p_details: draft.details,
    p_rego: draft.rego || null,
    p_priority: draft.priority,
    p_start_by: draft.startBy,
    p_done_by: draft.doneBy,
    p_choice: choice ?? null,
    p_assigned_to: draft.assignedTo,
    p_scheduled_for: draft.scheduledFor,
    ...jobArgs(draft),
  } as NewCreateArgs
}

/** The Phase 36 job fields as arguments, null for none. */
const jobArgs = (j: TaskChanges | TaskDraft) => ({
  p_team: j.team ?? ('type' in j && j.type === 'Service' ? 'service' : 'groomers'),
  p_fuel: j.fuel ?? null,
  p_move_to_yard: j.moveToYard ?? null,
  p_move_to_place: j.moveToPlace ?? null,
  p_back_rego: j.backRego ?? null,
  p_back_to_yard: j.backToYard ?? null,
  p_back_to_place: j.backToPlace ?? null,
})

/** True when a change sets any Phase 36 field; the old screens set none, so the job keeps its own. */
const JOB_KEYS = ['team', 'fuel', 'moveToYard', 'moveToPlace', 'backRego', 'backToYard', 'backToPlace'] as const
export const changesJobFields = (c: TaskChanges): boolean => JOB_KEYS.some((k) => c[k] !== undefined)

/** finish_task with every argument (Phase 36): the fuel level and the bays picked for a Move car job, null for none. */
export function finishTaskArgs(taskId: string, details: FinishDetails): NewFinishArgs {
  return {
    p_task: taskId,
    p_note: details.note ?? null,
    p_flagged: details.flagged ?? false,
    p_fuel: details.fuel ?? null,
    p_slot: details.slot ?? null,
    p_back_slot: details.backSlot ?? null,
  } as NewFinishArgs
}

/**
 * Every field is sent, so clearing a time or a rego clears it in the database too. The type generator marks every
 * function argument non-null, but update_task takes null to clear a field (and null as "never edited"), hence the one cast.
 */
export function updateTaskArgs(taskId: string, changes: TaskChanges, expectedEditedAt: string | null): UpdateTaskArgs | NewUpdateArgs {
  const args = {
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
  }
  // Setting a Phase 36 field sends them all: a field left out is cleared (and refused where the type needs it).
  return changesJobFields(changes) ? ({ ...args, ...jobArgs(changes) } as NewUpdateArgs) : (args as UpdateTaskArgs)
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

/** move_car arguments. Null yard and bay together mean "not in a yard" (the generated type has no nulls, hence the casts). */
export function moveCarArgs(rego: string, from: Place, to: Place): Args<'move_car'> {
  return {
    p_rego: rego,
    p_from_yard: from.yardId as string,
    p_from_slot: from.slot as string,
    p_yard: to.yardId as string,
    p_slot: to.slot as string,
  }
}

/** save_car_details arguments (Phase 38): an edit that leaves the bay alone. A blank New or Used keeps the car's. */
export function saveCarDetailsArgs(key: string, d: CarDraft): Args<'save_car_details'> {
  return {
    p_key: key,
    p_registered: d.registered,
    p_rego: d.registered ? d.rego : '',
    p_stock_no: d.stockNo,
    p_make: d.make,
    p_colour: d.colour,
    p_new_or_used: d.newOrUsed as string,
    p_body_type: (d.bodyType ?? null) as string,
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
