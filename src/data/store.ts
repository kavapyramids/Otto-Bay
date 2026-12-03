import type { FinishDetails, LockChoice, TaskChanges } from '../domain/queue.ts'
import type { Car, CarStatus, Role, Section, ShiftStatus, Slot, Staff, Task, TaskPhoto, Yard } from '../domain/types.ts'
import type { HistoryQuery, HistoryRow } from '../domain/history.ts'
import type { YardLayout } from '../domain/yards.ts'
import type { FeedbackItem, FeedbackKind, FeedbackStatus } from '../domain/feedback.ts'
import type { CarNote } from '../domain/carNotes.ts'
import type { AlertSetting, AlertSettings } from '../../supabase/functions/_shared/alertRules.ts'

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
    | 'photo_removed'
    | 'staff_added'
    | 'staff_changed'
    | 'pin_reset'
    /** A setup code for someone with no PIN yet (Phase 24); a code for someone with a PIN is logged as pin_reset. Never shown. */
    | 'setup_code'
    /** Signed in with an emailed code: the person's own row, kept like a PIN reset and never shown on the board. */
    | 'code_sign_in'
    | 'claimed'
    | 'reassigned'
    | 'released'
  taskId: string | null
  rego: string | null
  /** A car note ("Moved to Moorhouse for the weekend"), or why a job moved to Any groomer ("Eyad is off"). Max 200. */
  note: string | null
}

/** What a car's history lists: status changes, and moves and removals with their notes. */
export const CAR_ACTIONS: LogEntry['action'][] = ['car_status', 'car_saved', 'car_removed']

/** `assignedTo` is the "For" picker: a groomer's id, or null for Any groomer (defaultFor). */
export interface TaskDraft extends Pick<Task, 'type' | 'details' | 'rego' | 'priority' | 'startBy' | 'doneBy' | 'assignedTo'> {
  /** The booked yard day, 'YYYY-MM-DD' (Phase 14), or null for ready now. */
  scheduledFor: string | null
}

interface CreateResult {
  state: AppState
  /** The new task's id, or null when the asker chose "I'll sort it myself". */
  taskId: string | null
}

/** A new staff member, or a rename and role change (Phase 7). Rank follows the role (rankForRole). */
export interface StaffDraft {
  name: string
  role: Role
}

/** A setup code (XXXX-XXXX) to show the manager once, for a new person or a PIN reset. A manager never sees a PIN. */
export interface CodeResult {
  state: AppState
  code: string
}

/** One device's Web Push subscription (PushSubscription.toJSON()), plus a label like "Android phone". */
export interface PushDevice {
  endpoint: string
  p256dh: string
  auth: string
  device: string
}

/** What only the signed-in person (and Tracy and RJ) can read about them (Phase 10). Null email: none yet. */
export interface MyProfile {
  workEmail: string | null
  emailReadyAlerts: boolean
  /** Their phone and email alert switches (alert_settings; only they read them). */
  alerts: AlertSettings
}

/** What the feedback form sends. `kind` is null when the sender picked none. */
interface FeedbackDraft {
  body: string
  anonymous: boolean
  kind: FeedbackKind | null
}

/** Photos that did not go up (still held, so Retry can send just those) and the words for why the first one failed. */
export interface CarNotePhotoResult {
  failed: Blob[]
  error: string | null
}

export interface DataStore {
  load(): Promise<AppState>
  /** When the groomer it's for is busy, `choice` is required (the one-job lock). Any groomer never needs one. */
  createTask(staffId: string, draft: TaskDraft, choice?: LockChoice): Promise<CreateResult>
  /** A groomer starts their own queued job, while they have nothing in progress. */
  startTask(staffId: string, taskId: string): Promise<AppState>
  /** "I'm on it": a groomer with nothing in progress takes an Any-groomer job, assigned and started in one step. Logged claimed. */
  claimTask(staffId: string, taskId: string): Promise<AppState>
  /**
   * Tracy or RJ put an In progress job back in the queue (canRelease): queued again, start time cleared, for `to`
   * (the same groomer, another active groomer) or null for Any groomer. Logged released.
   */
  releaseTask(staffId: string, taskId: string, to: string | null): Promise<AppState>
  finishTask(staffId: string, taskId: string, details?: FinishDetails): Promise<AppState>
  cancelTask(staffId: string, taskId: string): Promise<AppState>
  /**
   * Change a queued task (canEdit decides who). The queue re-sorts from the new priority and times.
   * `expectedEditedAt` is the task's editedAt as the person saw it; a newer edit refuses the change (STALE_EDIT).
   */
  updateTask(staffId: string, taskId: string, changes: TaskChanges, expectedEditedAt: string | null): Promise<AppState>
  /** A groomer sets On shift, On break or Off. Off moves their queued jobs to Any groomer (logged reassigned). */
  setShiftStatus(staffId: string, status: ShiftStatus): Promise<AppState>
  /**
   * Add a car (isNew: refuses a rego that already exists), or edit or move one. Null yard and slot means not parked.
   * Any groomer can; `note` (optional, max 200) is kept on the log entry and shows on the car's History.
   */
  saveCar(staffId: string, car: Car, isNew?: boolean, note?: string): Promise<AppState>
  removeCar(staffId: string, rego: string, note?: string): Promise<AppState>
  /** A groomer sets any status; office staff can only mark a car sold (canSetCarStatus). Logged as car_status. */
  setCarStatus(staffId: string, rego: string, status: CarStatus): Promise<AppState>
  /**
   * Tracy or RJ save one yard's name, sections and bays as one batch (canEditYards, layoutProblem).
   * Refuses to remove a bay with a car in it. Logged as yard_edited.
   */
  saveYardLayout(staffId: string, layout: YardLayout): Promise<AppState>
  /** A groomer adds photos (already shrunk, JPEG) to a job they finished or flagged; photoProblem decides. */
  addTaskPhotos(staffId: string, taskId: string, photos: Blob[]): Promise<AppState>
  /** Links to show photos to signed-in staff (signed and short-lived in Supabase), by path. */
  photoUrls(paths: string[]): Promise<Record<string, string>>
  /**
   * Tracy, RJ and the admin delete a job photo (canDeleteTaskPhoto). The photo is gone from the job once this returns.
   * Its file is removed from storage, with any leftover files in that job's folder the database lists (an earlier delete
   * whose file stayed, a failed upload); a file that wouldn't delete is handed back by path, not thrown (like
   * deleteCarNote). The caller reloads.
   */
  deleteTaskPhoto(staffId: string, path: string): Promise<{ notRemoved: string[] }>
  /** Tries again to remove job photo files a delete left behind; returns the paths still there. Never throws. */
  removeTaskPhotoFiles(paths: string[]): Promise<string[]>
  /** One page (HISTORY_PAGE rows, newest first) of finished, cancelled and sorted-myself jobs. */
  loadHistory(query: HistoryQuery, page: number): Promise<{ rows: HistoryRow[]; more: boolean }>
  /** A car's history log entries (CAR_ACTIONS: status changes, moves and removals with their notes), newest first. */
  carStatusLog(rego: string): Promise<LogEntry[]>
  /** Tracy or RJ add someone (staffChangeProblem decides). The new person has no PIN yet: they get a setup code. */
  addStaff(staffId: string, draft: StaffDraft): Promise<CodeResult>
  /** Tracy or RJ rename someone or change their role. */
  updateStaff(staffId: string, targetId: string, draft: StaffDraft): Promise<AppState>
  /** Tracy or RJ turn a login off (no sign-in, history stays) or back on. Hiding a groomer moves their queued jobs to Any groomer. */
  setStaffActive(staffId: string, targetId: string, active: boolean): Promise<AppState>
  /**
   * Tracy or RJ give someone a setup code (Phase 24; pinResetProblem decides). It clears any PIN they have, so they are
   * Not set up until they use the code: once, within 30 minutes, on the sign-in screen. Logged setup_code for a person
   * with no PIN yet, pin_reset for one with a PIN.
   */
  setupCode(staffId: string, targetId: string): Promise<CodeResult>
  /** The ids of people with no PIN yet (the Staff page's Not set up). Empty for anyone who can't manage staff. */
  notSetUp(staffId: string): Promise<string[]>
  /**
   * Someone with no PIN uses their setup code to choose their first (or a new) PIN. Works signed out; doesn't sign in.
   * Throws the server's words: one line for every wrong, used or expired code, and for a taken or weak PIN.
   */
  setUp(code: string, newPin: string, captchaToken?: string): Promise<void>
  /** The signed-in person's own work email and "car is ready" email switch (Profile page). */
  myProfile(staffId: string): Promise<MyProfile>
  /**
   * Work emails by staff id, for the Staff page. Tracy and RJ get everyone's; anyone else gets only their own
   * (row-level security). People with no email are left out.
   */
  workEmails(staffId: string): Promise<Record<string, string>>
  /** Tracy or RJ add, change or clear (null or blank) a work email, for themselves or someone they outrank. Logged as staff_changed. */
  setWorkEmail(staffId: string, targetId: string, email: string | null): Promise<AppState>
  /** The signed-in person switches their own "car is ready" emails on or off. Returns their profile after the change. */
  setEmailReadyAlerts(staffId: string, on: boolean): Promise<MyProfile>
  /** The signed-in person switches one of their own phone or email alerts. Returns their profile after the change. */
  setAlertSetting(staffId: string, setting: AlertSetting, on: boolean): Promise<MyProfile>
  /** Alerts on this device reach this person when the app is closed (Web Push). No-op in demo mode. */
  savePushDevice(staffId: string, device: PushDevice): Promise<void>
  /** Stop push alerts to this device. No-op in demo mode. */
  removePushDevice(staffId: string, endpoint: string): Promise<void>
  /**
   * Feedback (Phase 15) is fetched when a screen needs it: never in AppState, not on Realtime.
   * Whether the signed-in person reads all feedback (the admin, and people flagged in the database). A fact from
   * can_read_feedback(), not a role rule.
   */
  canReadFeedback(staffId: string): Promise<boolean>
  /** Sends feedback with the person's name or anonymously (anonymous keeps no sender and no time). Refused after 10 named a person a day, or 50 anonymous a day for the whole shop. */
  sendFeedback(staffId: string, draft: FeedbackDraft): Promise<void>
  /** The person's own named feedback with its replies, newest first. Anonymous feedback is never listed: nothing ties it to them. */
  myFeedback(staffId: string): Promise<FeedbackItem[]>
  /** Everything, with its replies, newest first; anonymous feedback from the day after it was sent. Readers only (anyone else would get just their own). */
  feedbackInbox(staffId: string): Promise<FeedbackItem[]>
  /** A reader replies to named feedback. */
  replyFeedback(staffId: string, feedbackId: string, body: string): Promise<void>
  /** A reader sets Received, Working on it or Fixed. */
  setFeedbackStatus(staffId: string, feedbackId: string, status: FeedbackStatus): Promise<void>
  /** The person has looked at My feedback: every reply to their own feedback is now seen (the dot goes). */
  markFeedbackSeen(staffId: string): Promise<void>
  /**
   * Damage notes on cars (Phase 16) are fetched when a car is opened and after each change: never in AppState, not on
   * Realtime. Whether car notes are switched on (car_notes_enabled; off on live until the paid plan, always on in demo
   * mode). While off, the app shows nothing and every write below refuses.
   */
  carNotesEnabled(staffId: string): Promise<boolean>
  /** A car's notes, newest first. Works for a car that has left the yard. */
  carNotesFor(staffId: string, rego: string): Promise<CarNote[]>
  /** Anyone signed in adds a note to a car in the yard (carNoteProblem decides the text). Returns the new note's id. */
  addCarNote(staffId: string, rego: string, body: string): Promise<string>
  /**
   * The author adds photos (already shrunk, JPEG) within 15 minutes of writing the note, up to 3. One at a time; a
   * photo that fails stays in `failed` and the rest carry on. Never throws for a refused photo.
   */
  addCarNotePhotos(staffId: string, noteId: string, photos: Blob[]): Promise<CarNotePhotoResult>
  /** Links to show a note's photos to signed-in staff (signed and short-lived in Supabase), by path. */
  carNotePhotoUrls(paths: string[]): Promise<Record<string, string>>
  /**
   * Managers, general managers and the admin delete a note, then every file in its folder (the database names them,
   * listed photos and leftovers). A file that wouldn't delete is handed back by path, not thrown.
   */
  deleteCarNote(staffId: string, noteId: string): Promise<{ notRemoved: string[] }>
  /** Removes car-note files by path (the retry after a delete left some behind). Returns the paths that are still there. */
  removeCarNoteFiles(paths: string[]): Promise<string[]>
  /** Whether this board still holds sample data, so the GM may reset it (public.demo_mode; always true in demo mode). */
  demoMode(staffId: string): Promise<boolean>
  /** Restores the starting demo data. */
  reset(staffId: string): Promise<AppState>
  /** Calls onChange when the data changes somewhere else (another tab or device). Returns the unsubscribe. */
  subscribe(onChange: () => void): () => void
}
