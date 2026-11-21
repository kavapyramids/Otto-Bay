import type { FinishDetails, LockChoice, TaskChanges } from '../domain/queue.ts'
import type { Car, CarStatus, Role, Section, ShiftStatus, Slot, Staff, Task, TaskPhoto, Yard } from '../domain/types.ts'
import type { HistoryQuery, HistoryRow } from '../domain/history.ts'
import type { YardLayout } from '../domain/yards.ts'

/**
 * The one data interface (plan section 4). Phase 1 has the localStorage demo version (demoStore.ts);
 * Phase 3 adds a Supabase version behind the same interface. Async so that swap needs no caller changes.
 * Every write takes the acting staff member's id and returns the whole new state.
 */
export interface AppState {
  staff: Staff[]
  yards: Yard[]
  sections: Section[]
  slots: Slot[]
  cars: Car[]
  tasks: Task[]
  log: LogEntry[]
  /** Photos on finished jobs (Phase 6). In demo mode they live in memory for the session only. */
  photos: TaskPhoto[]
}

export interface LogEntry {
  at: string
  staffId: string
  action:
    | 'created'
    | 'sorted_myself'
    | 'started'
    | 'finished'
    | 'cancelled'
    | 'car_saved'
    | 'car_removed'
    | 'edited'
    | 'shift_changed'
    | 'car_status'
    | 'yard_edited'
    | 'photo_added'
    | 'staff_added'
    | 'staff_changed'
    | 'pin_reset'
  taskId: string | null
  rego: string | null
}

export type TaskDraft = Pick<Task, 'type' | 'details' | 'rego' | 'priority' | 'startBy' | 'doneBy'>

export interface CreateResult {
  state: AppState
  /** The new task's id, or null when the asker chose "I'll sort it myself". */
  taskId: string | null
}

/** A new staff member, or a rename and role change (Phase 7). Rank follows the role (rankForRole). */
export interface StaffDraft {
  name: string
  role: Role
}

/** A new or reset PIN to show the manager once. Null in demo mode, which has no PINs. */
export interface PinResult {
  state: AppState
  pin: string | null
}

/** One device's Web Push subscription (PushSubscription.toJSON()), plus a label like "Android phone". */
export interface PushDevice {
  endpoint: string
  p256dh: string
  auth: string
  device: string
}

export interface DataStore {
  load(): Promise<AppState>
  /** When the groomer is busy, `choice` is required (the one-job lock). */
  createTask(staffId: string, draft: TaskDraft, choice?: LockChoice): Promise<CreateResult>
  startTask(staffId: string, taskId: string): Promise<AppState>
  finishTask(staffId: string, taskId: string, details?: FinishDetails): Promise<AppState>
  cancelTask(staffId: string, taskId: string): Promise<AppState>
  /**
   * Change a queued task (canEdit decides who). The queue re-sorts from the new priority and times.
   * `expectedEditedAt` is the task's editedAt as the person saw it; a newer edit refuses the change (STALE_EDIT).
   */
  updateTask(staffId: string, taskId: string, changes: TaskChanges, expectedEditedAt: string | null): Promise<AppState>
  /** The groomer sets On shift, On break or Off. Information only: tasks can still be queued. */
  setShiftStatus(staffId: string, status: ShiftStatus): Promise<AppState>
  /** Add a car (isNew: refuses a rego that already exists), or edit or move one. Null yard and slot means not parked. */
  saveCar(staffId: string, car: Car, isNew?: boolean): Promise<AppState>
  removeCar(staffId: string, rego: string): Promise<AppState>
  /** Eyad sets any status; office staff can only mark a car sold (canSetCarStatus). Logged as car_status. */
  setCarStatus(staffId: string, rego: string, status: CarStatus): Promise<AppState>
  /**
   * Tracy or RJ save one yard's name, sections and bays as one batch (canEditYards, layoutProblem).
   * Refuses to remove a bay with a car in it. Logged as yard_edited.
   */
  saveYardLayout(staffId: string, layout: YardLayout): Promise<AppState>
  /** Eyad adds photos (already shrunk, JPEG) to a job he finished or flagged; photoProblem decides. */
  addTaskPhotos(staffId: string, taskId: string, photos: Blob[]): Promise<AppState>
  /** Links to show photos to signed-in staff (signed and short-lived in Supabase), by path. */
  photoUrls(paths: string[]): Promise<Record<string, string>>
  /** One page (HISTORY_PAGE rows, newest first) of finished, cancelled and sorted-myself jobs. */
  loadHistory(query: HistoryQuery, page: number): Promise<{ rows: HistoryRow[]; more: boolean }>
  /** A car's status changes (car_status log entries), newest first. */
  carStatusLog(rego: string): Promise<LogEntry[]>
  /** Tracy or RJ add someone (staffChangeProblem decides). Supabase makes the login and a random PIN. */
  addStaff(staffId: string, draft: StaffDraft): Promise<PinResult>
  /** Tracy or RJ rename someone or change their role. */
  updateStaff(staffId: string, targetId: string, draft: StaffDraft): Promise<AppState>
  /** Tracy or RJ turn a login off (no sign-in, history stays) or back on. */
  setStaffActive(staffId: string, targetId: string, active: boolean): Promise<AppState>
  /** Tracy or RJ give someone a new random PIN. */
  resetPin(staffId: string, targetId: string): Promise<PinResult>
  /** Alerts on this device reach this person when the app is closed (Web Push). No-op in demo mode. */
  savePushDevice(staffId: string, device: PushDevice): Promise<void>
  /** Stop push alerts to this device. No-op in demo mode. */
  removePushDevice(staffId: string, endpoint: string): Promise<void>
  /** Restores the starting demo data. */
  reset(staffId: string): Promise<AppState>
  /** Calls onChange when the data changes somewhere else (another tab or device). Returns the unsubscribe. */
  subscribe(onChange: () => void): () => void
}
