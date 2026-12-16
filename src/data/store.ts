import type { FinishDetails, JobChanges, LockChoice, TaskChanges } from '../domain/queue.ts'
import type { BodyType, Car, CarStatus, Colour, Handover, NewOrUsed, Role, Section, ShiftStatus, Slot, Staff, Task, TaskPhoto, Team, Yard, YardBlock } from '../domain/types.ts'
import type { HistoryQuery, HistoryRow } from '../domain/history.ts'
import type { YardLayout } from '../domain/yards.ts'
import type { FeedbackItem, FeedbackKind, FeedbackStatus } from '../domain/feedback.ts'
import type { CarLatest, CarNote, CarPanelNote } from '../domain/carNotes.ts'
import type { DepartmentCount } from '../domain/departments.ts'
import type { LayoutChange, LayoutSnapshot } from '../domain/layoutHistory.ts'
import type { AlertSetting, AlertSettings } from '../../supabase/functions/_shared/alertRules.ts'
import type { TempKind } from '../../supabase/functions/manage-staff/logic.ts'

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
  /** Roads, footpaths, buildings and fences (Phase 37). A load that can't read them fails: a save from an empty list would clear them. */
  blocks: YardBlock[]
  /** The cars on the board: not picked up (Phase 35). */
  cars: Car[]
  /** Sold cars picked up in the last 30 days, for the Cars page. Older ones stay in the database and are left out. */
  goneCars: Car[]
  /** Every colour a car can have, with its paint: the 17 starting ones and any anyone added. */
  colours: Colour[]
  tasks: Task[]
  /** Started jobs given to someone else (Phase 38): partDone and the report read them. Empty when they couldn't be read; the board still loads. */
  handovers: Handover[]
  log: LogEntry[]
  /** Photos on finished jobs (Phase 6). In demo mode they live in memory for the session only. */
  photos: TaskPhoto[]
}

export type CarFlag = 'sold' | 'unavailable'

/** What the car form holds (Phase 35). `rego` is blank and `registered` false for a stock car; `stockNo` blank means none. */
export interface CarDraft {
  registered: boolean
  rego: string
  stockNo: string
  /** Required to add; on an edit, null keeps what the car has. */
  newOrUsed: NewOrUsed | null
  make: string
  colour: string
  /** Null: the icon uses the guess from the make. */
  bodyType: BodyType | null
  yardId: string | null
  slot: string | null
  /** Add only: Needs groom or Ready (default Needs groom). An edit never changes the status. */
  status?: CarStatus
  /** Edit only: the person left the place alone, so the car stays where it is now, even if someone moved it while the form was open. */
  samePlace?: boolean
}

/** Where a car is: a yard and a bay in it, or both null for not in a yard. */
export type Place = Pick<Car, 'yardId' | 'slot'>

/** What the car form holds for a car as it is now: the starting point of an edit, so only the fields that change differ. A stock car sends no rego (its key is its stock number). */
export const draftOf = (car: Car): CarDraft => ({
  registered: car.registered !== false,
  rego: car.registered !== false ? car.rego : '',
  stockNo: car.stockNo ?? '',
  newOrUsed: car.newOrUsed ?? null,
  make: car.make,
  colour: car.colour,
  bodyType: car.bodyType ?? null,
  yardId: car.yardId,
  slot: car.slot,
})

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
    /** Phase 33: an existing car put into a different bay or yard; the note is where ("Moorhouse, row 2, bay 4"). */
    | 'car_moved'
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
    /** Phase 27: a first-time password issued, and a person's own password set. The person's own row, never shown. */
    | 'temp_password'
    | 'password_set'
    /** Phase 27 fix: a manager unlocked someone's sign-in (their wrong tries came off). Never on the board. */
    | 'sign_in_unlocked'
    /** Phase 34: a password reset (a manager's Reset password, or their own by emailed code) and an own work email change. Never on the board. */
    | 'password_reset'
    | 'email_changed'
    | 'claimed'
    | 'reassigned'
    | 'released'
    /** Phase 35 (20261222000000_cars_enum.sql): Sold or Unavailable on or off, a sold car picked up, a stock car registered (note: the old stock number), a colour added (note: its name). */
    | 'car_flag'
    | 'car_picked_up'
    | 'car_registered'
    | 'colour_added'
    /** Phase 38: starting another job paused this one; a paused one started again; handed over (targetId: to whom, missing for Any); a manager said the car is already groomed. */
    | 'paused'
    | 'resumed'
    | 'handed_over'
    | 'already_groomed'
  taskId: string | null
  rego: string | null
  /**
   * Why a job moved to Any groomer ("Eyad is off"), and other log words. Max 200. Car changes from before Phase 30 may
   * hold the old one-line car note; it was copied into the car's Notes (20261219000000_one_notes.sql) and isn't shown.
   */
  note: string | null
  /** Whose login a staff, password or PIN entry was about (task_log.target_staff_id). Left out where there is none. */
  targetId?: string | null
  /** Demo store only: a yard_edited save that changed something keeps the yard before and after (the database keeps them in yard_layout_changes). */
  layout?: { yardId: string; before: LayoutSnapshot; after: LayoutSnapshot }
}

/** What a car's history lists: status changes, moves and removals. */
export const CAR_ACTIONS: LogEntry['action'][] = ['car_status', 'car_saved', 'car_moved', 'car_removed', 'car_flag', 'car_picked_up', 'car_registered', 'already_groomed']

/**
 * `assignedTo` is the "For" picker: a groomer's id, or null for Any groomer (defaultFor); for the mechanics' queue (team
 * 'service'), a mechanic's id or null for Any mechanic. The Phase 36 fields (JobChanges) are checked and cleaned by the database and cleanJobFields.
 */
export interface TaskDraft extends Pick<Task, 'type' | 'details' | 'rego' | 'priority' | 'startBy' | 'doneBy' | 'assignedTo'>, JobChanges {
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

/** Add person (Phase 27): a name, a role and a work email. */
export interface NewStaff extends StaffDraft {
  email: string
  /** Phase 34: a sales person's team, or a team manager's (new or used cars). Left out for roles with no team to choose. */
  team?: Team | null
}

/**
 * A temporary password from Make temporary password, to show the manager once (never stored or logged). It only opens the
 * first-time step, where the person chooses their own password. `expiresAt` is an ISO time, 48 hours on.
 */
export interface TempPassword {
  temporaryPassword: string
  expiresAt: string
}

/** Which Make temporary password: 'new' or 'replace' (manage-staff's readRequest reads the same two). */
export type { TempKind }

/** Make temporary password refused because a usable one is still out: the Staff page offers Make a new temporary password. */
export class TempPasswordLive extends Error {}

/** Which ways in the signed-in person has (Profile): a usable password (a temporary one too), and a PIN. */
export interface SignInWays {
  hasPassword: boolean
  hasPin: boolean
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
  /** A groomer or mechanic starts their own queued job. The one they have on the go is paused in the same step; starting a paused one resumes it (Phase 38). */
  startTask(staffId: string, taskId: string): Promise<AppState>
  /** "I'm on it": takes an Any job, assigned and started in one step; the job they have on the go is paused (Phase 38). Logged claimed. */
  claimTask(staffId: string, taskId: string): Promise<AppState>
  /**
   * Tracy or RJ put a job in progress or paused back in the queue (canRelease): queued again, start time cleared, for `to`
   * (the same person, or another by giveToGroup's rule) or null for Any. Logged released.
   */
  releaseTask(staffId: string, taskId: string, to: string | null): Promise<AppState>
  /**
   * Can't finish (Phase 38, public.hand_over): a job in progress or paused goes to someone giveToGroup lists, or null for Any,
   * with a note of up to 200 characters or null. The person on it, or Tracy, RJ or the admin (canHandOver). Logged handed_over.
   */
  handOverTask(staffId: string, taskId: string, to: string | null, note: string | null): Promise<AppState>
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
   * Add a car (Phase 35). Every role can. Refuses a rego or stock number that is on the board; a key that belongs to a car
   * picked up before brings that car back. Notes about a car go in its Notes (addCarNote), never on the change.
   */
  addCar(staffId: string, draft: CarDraft): Promise<AppState>
  /**
   * Edit a car on the board by its key (its rego, or its stock number while it has none): details, bay, and registering a
   * stock car (Registered on and a rego), which renames its key everywhere. Always sends the bay and the body type, so a car
   * is never unparked or put back to the guessed icon by accident. Never changes the status or the flags.
   */
  editCar(staffId: string, key: string, draft: CarDraft): Promise<AppState>
  /**
   * Moves a car, and nothing else about it (Phase 37, public.move_car). Anyone signed in. `from` is where the screen showed the
   * car: if it has been moved since, the move is refused. A taken bay is refused, never swapped.
   */
  moveCar(staffId: string, rego: string, from: Place, to: Place): Promise<AppState>
  /** Sold or Unavailable on or off (canSetCarFlag; the database refuses a groomer). Logged as car_flag when it changes. */
  setCarFlag(staffId: string, rego: string, flag: CarFlag, on: boolean): Promise<AppState>
  /**
   * Marks a car sold and, with `sendGroom`, sends its Groom job to Any groomer, done by `doneBy` (ISO, or null for no time), in
   * one step: both happen or neither (Phase 38). taskId is null when none was asked for or a Groom job is already open.
   */
  markSold(staffId: string, rego: string, sendGroom: boolean, doneBy: string | null): Promise<CreateResult>
  /** Already groomed: a Needs groom car with no Groom job becomes Ready, without a job (canMarkGroomed, Phase 38). Logged already_groomed. */
  markAlreadyGroomed(staffId: string, rego: string): Promise<AppState>
  /** A sold car leaves the yard (anyone can). Its bay is freed; it stays on the Cars page for 30 days. Logged as car_picked_up. */
  markPickedUp(staffId: string, rego: string): Promise<AppState>
  /** Removes a car that was never sold (a sold one is picked up instead). */
  removeCar(staffId: string, rego: string): Promise<AppState>
  /** Adds a colour with the closest of the 17 paints and returns the name stored (a name already in the list returns that one and adds nothing). */
  addColour(staffId: string, name: string, paint: string): Promise<{ state: AppState; name: string }>
  /** The person's Cars page columns, in the order saved; null when they never chose (every column). */
  carColumns(staffId: string): Promise<string[] | null>
  /** Saves the person's Cars page columns (columnsProblem says what the database refuses). */
  setCarColumns(staffId: string, columns: string[]): Promise<void>
  /** Each car's newest note, for the Cars page's Notes column: the cars on the board and those picked up in the last 30 days. */
  carNotesLatest(staffId: string): Promise<{ rego: string; body: string; at: string }[]>
  /**
   * Any staff member saves one yard's name, sections, bays (with their names) and blocks as one batch (canEditYards, layoutProblem).
   * Refuses to remove a bay with a car in it. Logged as yard_edited. `layout.version` is the saved version the person has seen: a
   * newer one refuses the save (Phase 38), and the reload shows theirs. Left out, the save replaces whatever is there.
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
  /**
   * One page (HISTORY_PAGE rows, newest first) of finished, cancelled and sorted-myself jobs. `staffId`, the person
   * looking: the demo leaves out what an admin did unless they are the admin (Phase 26); the database's rules do that.
   */
  loadHistory(query: HistoryQuery, page: number, staffId?: string): Promise<{ rows: HistoryRow[]; more: boolean }>
  /** A car's history log entries (CAR_ACTIONS: status changes, moves and removals with their notes), newest first. `staffId` as for loadHistory. */
  carStatusLog(rego: string, staffId?: string): Promise<LogEntry[]>
  /**
   * The layout history (Phase 28): every yard's layout saves that changed something, newest first, LAYOUT_HISTORY_PAGE at a
   * time. `before` is the id of the oldest entry already shown (left out for the first page). Every staff role may read it;
   * the admin is "Office" to everyone but an admin. layoutChangeLines turns an entry's before and after into words.
   */
  layoutHistory(staffId: string, before?: number): Promise<{ rows: LayoutChange[]; more: boolean }>
  /**
   * Tracy or RJ add someone with their work email (staffChangeProblem decides). The new person is Not set up: their
   * manager makes them a temporary password next. `notice`: they were added but their email wasn't saved (the words say so).
   */
  addStaff(staffId: string, draft: NewStaff): Promise<{ state: AppState; notice: string | null }>
  /** Tracy or RJ rename someone or change their role. */
  updateStaff(staffId: string, targetId: string, draft: StaffDraft): Promise<AppState>
  /** Tracy, RJ or the admin put a groomer, sales person or department manager in a department, or (null) clear it (public.set_staff_team). */
  setStaffTeam(staffId: string, targetId: string, team: Team | null): Promise<AppState>
  /** Tracy or RJ turn a login off (no sign-in, history stays) or back on. Hiding a groomer moves their queued jobs to Any groomer. */
  setStaffActive(staffId: string, targetId: string, active: boolean): Promise<AppState>
  /**
   * Reset PIN (Phase 27; pinResetProblem decides): removes the person's PIN only and ends their sessions. Refused when they
   * have no PIN, or no password of their own (they would be left with no way in). Logged pin_reset.
   */
  clearPin(staffId: string, targetId: string): Promise<AppState>
  /**
   * Unlock sign-in (Phase 27 fix; unlockProblem decides): takes the wrong tries off the person's work email and login,
   * so the sign-in limits let them in again. Changes no password, PIN or session. Logged sign_in_unlocked.
   */
  unlockSignIn(staffId: string, targetId: string): Promise<AppState>
  /**
   * Make temporary password (Phase 27; tempPasswordProblem decides) for someone with a work email. 'new': only for
   * someone Not set up with no usable temporary password (else TempPasswordLive, with when it lasts until). 'replace':
   * the same, over a usable one (Make a new temporary password, after a confirm). Said outright, so a mis-tap never
   * replaces a password. Shown once, never stored. Logged temp_password; the caller reloads.
   */
  makeTempPassword(staffId: string, targetId: string, kind: TempKind): Promise<TempPassword>
  /**
   * Reset password (Phase 34; passwordResetProblem decides) for someone with a work email and a password of their own:
   * the password goes and they are signed out everywhere; their PIN stays. They choose a new password with Forgot your
   * password (an emailed code). Logged password_reset; returns the board after.
   */
  removePassword(staffId: string, targetId: string): Promise<AppState>
  /** The ids of people with no password of their own yet (the Staff page's Not set up). Empty for anyone who can't manage staff. */
  notSetUp(staffId: string): Promise<string[]>
  /** Which ways in the signed-in person has, for Profile's password and PIN cards. */
  mySignInWays(staffId: string): Promise<SignInWays>
  /**
   * The signed-in person's own work email and "car is ready" email switch (Profile page). `role` is theirs, from the app: the
   * live store uses it for the "car moved" default instead of reading it again; the demo store looks it up itself.
   */
  myProfile(staffId: string, role?: string): Promise<MyProfile>
  /**
   * Work emails by staff id, for the Staff page. Tracy and RJ get everyone's; anyone else gets only their own
   * (row-level security). People with no email are left out.
   */
  workEmails(staffId: string): Promise<Record<string, string>>
  /** Tracy or RJ add, change or clear (null or blank) a work email, for themselves or someone they outrank. Logged as staff_changed. */
  setWorkEmail(staffId: string, targetId: string, email: string | null): Promise<AppState>
  /** The signed-in person switches their own "car is ready" emails on or off. Returns their profile after the change. */
  setEmailReadyAlerts(staffId: string, on: boolean, role?: string): Promise<MyProfile>
  /** The signed-in person switches one of their own phone or email alerts. Returns their profile after the change. */
  setAlertSetting(staffId: string, setting: AlertSetting, on: boolean, role?: string): Promise<MyProfile>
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
  /**
   * Phase 36, the Reports table: jobs sent between yard days from and to ('YYYY-MM-DD', both included), cancelled ones
   * left out, counted by sending and receiving department (public.department_report; domain/departments.ts). Tracy, RJ
   * and the admin only, as Reports.
   */
  departmentReport(staffId: string, from: string, to: string): Promise<DepartmentCount[]>
  /** Everything, with its replies, newest first; anonymous feedback too, from the moment it is sent. Readers only (anyone else would get just their own). */
  feedbackInbox(staffId: string): Promise<FeedbackItem[]>
  /** A reader replies to named feedback. */
  replyFeedback(staffId: string, feedbackId: string, body: string): Promise<void>
  /** A reader sets Received, Reviewed (stored as working) or Fixed. */
  setFeedbackStatus(staffId: string, feedbackId: string, status: FeedbackStatus): Promise<void>
  /** The person has looked at My feedback: every reply to their own feedback is now seen (the dot goes). */
  markFeedbackSeen(staffId: string): Promise<void>
  /**
   * Notes on cars (Phase 16) are fetched when a car is opened and after each change: never in AppState, not on
   * Realtime. Always on (no switch since Phase 24).
   */
  /** A car's notes, newest first. Works for a car that has left the yard. */
  carNotesFor(staffId: string, rego: string): Promise<CarNote[]>
  /** Everything written about a car, newest first (Phase 38): its notes, finish notes and handover notes, with their photos. Works for a car that has left the yard. */
  carPanelNotes(staffId: string, rego: string): Promise<CarPanelNote[]>
  /** Each car's newest note of any kind, newest photo and photo count, for the Cars page: cars with any, on the board or picked up in the last 30 days. */
  carPanelLatest(staffId: string): Promise<CarLatest[]>
  /** Anyone signed in adds a note to a car in the yard (carNoteProblem decides the text). Returns the new note's id. */
  addCarNote(staffId: string, rego: string, body: string): Promise<string>
  /**
   * Anyone signed in adds photos (already shrunk, JPEG) to any note, at any time, up to 3 a note in total and 20 a
   * person a yard day. One at a time; a photo that fails stays in `failed` and the rest carry on. Never throws for a
   * refused photo (the demo store throws for a turned-off login, like its other writes).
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
  /** Restores the starting demo data. The demo store only: a Supabase board has no reset (Phase 24). */
  reset?(staffId: string): Promise<AppState>
  /** Calls onChange when the data changes somewhere else (another tab or device). Returns the unsubscribe. */
  subscribe(onChange: () => void): () => void
}
