import { ALERT_SETTINGS, alertSettings, DEFAULT_ALERT_SETTINGS, yardDate } from '../../supabase/functions/_shared/alertRules.ts'
import { PIN_TAKEN } from '../../supabase/functions/_shared/guard.ts'
import { newTempPassword, passwordProblem } from '../../supabase/functions/_shared/password.ts'
import { ADD_NEEDS_EMAIL, WRONG_PASSWORD } from '../../supabase/functions/manage-staff/logic.ts'
import { bookedDayProblem } from '../domain/calendar.ts'
import { isBodyType } from '../domain/bodyType.ts'
import { cleanNote, readyAfterFinish } from '../domain/cars.ts'
import { displayName, can, canCancel, canResetDemo, isAdmin, canEdit, canManageStaff, canRelease, canEditYards, canSetCarStatus, rankForRole, staffChangeProblem, staffNameProblem, newPinProblem, pinResetProblem, tempPasswordProblem, workEmailProblem, ownWorkEmailProblem } from '../domain/permissions.ts'
import { ANONYMOUS_PER_DAY, cleanFeedbackText, DAILY_LIMIT_WORDS, FEEDBACK_PER_DAY, feedbackProblem, KINDS, SHOP_LIMIT_WORDS, STATUSES, type FeedbackItem, type FeedbackKind, type FeedbackStatus } from '../domain/feedback.ts'
import { HISTORY_PAGE, historyRows, matchesHistory } from '../domain/history.ts'
import { canDeleteTaskPhoto, photoProblem } from '../domain/photos.ts'
import { canDeleteCarNote, CAR_NOTE_PHOTOS_PER_DAY, PHOTOS_LIMIT_WORDS, carNoteProblem, cleanCarNote, MAX_CAR_NOTE_PHOTOS, NOTES_LIMIT_WORDS, CAR_NOTES_PER_DAY, type CarNote } from '../domain/carNotes.ts'
import { cancelTask, claimTask, editTask, finishTask, moveQueuedToAny, placeRequest, releaseTask, startTask } from '../domain/queue.ts'
import { TASK_TYPES, type Car, type Staff, type Task, type TaskPhoto } from '../domain/types.ts'
import { layoutProblem } from '../domain/yards.ts'
import { CARS, DEMO_PASSWORD, SECTIONS, SLOTS, STAFF, YARDS, sampleLog, sampleTasks } from './seed.ts'
import { CAR_ACTIONS, type AppState, type DataStore, type LogEntry, type MyProfile, type StaffDraft } from './store.ts'

/** The demo's KP admin login (Phase 13), shown only with ?admin. Never in the seed or the sample data. */
export const ADMIN: Staff = { id: 'karlos', name: 'Karlos', role: 'admin', rank: 4, shiftStatus: 'on_shift', active: true }

/** Bumped when the stored shape changes (v2: sample week, shift status, edits; v3: car status; v4: yard sections; v5: staff active; v6: more groomers), so old browser data is replaced. */
export const DEMO_KEY = 'groomers-bay-demo-v7'
const KEY = DEMO_KEY
/** Work emails and email switches, by staff id (Phase 10). Kept apart from the rest, like the staff_emails table. */
const EMAILS_KEY = `${DEMO_KEY}-emails`
/** Who has no password of their own yet (Phase 27's Not set up), kept apart like the real private tables. Sample people start set up. */
const SETUP_KEY = `${DEMO_KEY}-setup`
/** A temporary password lasts this long, and is voided after this many wrong tries (the database's numbers). */
const TEMP_HOURS = 48
const TEMP_WRONG_LIMIT = 5

/** A refusal with the code the real pin-sign-in function would send, so demoAuth turns it into the same words (signInError). */
export class DemoRefusal extends Error {
  code: string
  constructor(code: string, message = '') {
    super(message)
    this.code = code
  }
}

/**
 * The demo's sign-in checks, used by demoAuth (backend.ts). Each returns the staff id it signed in, or throws a DemoRefusal
 * (sign-in) or the server's words (Profile).
 */
export interface DemoLogins {
  /** Work email and password: their id, or 'first_time' for the right temporary password (nobody is signed in). */
  password(email: string, password: string): string | 'first_time'
  /** The first-time step: their own password and, if given, a PIN. Signs them in (returns their id). */
  firstTime(email: string, temporary: string, newPassword: string, newPin: string | null): string
  pin(pin: string): string
  changePassword(staffId: string, oldPassword: string, newPassword: string): void
  setPin(staffId: string, password: string, newPin: string): void
}

/** One person's demo secrets. A temporary password counts wrong tries, like the real one. */
interface DemoSecret {
  password?: string
  temp?: { value: string; expiresAt: number; wrong: number }
  pin?: string
}
const NO_PROFILE: MyProfile = { workEmail: null, emailReadyAlerts: false, alerts: DEFAULT_ALERT_SETTINGS }

/** One person's stored profile, with the defaults for anything not stored (profiles saved before the alert switches have none). */
const profileOf = (emails: Record<string, Partial<MyProfile>>, id: string): MyProfile => ({
  ...NO_PROFILE,
  ...emails[id],
  alerts: alertSettings(emails[id]?.alerts),
})

/** Same rule and words as create_task and update_task in the database. */
function checkBookedDay(day: string, now: Date): void {
  const problem = bookedDayProblem(day, yardDate(now))
  if (problem) throw new Error(problem)
}

/**
 * Feedback (Phase 15) is kept under its own key, apart from the sample data, so Reset demo data leaves it alone.
 * An anonymous item has no staffId and no time, only the day. The daily limits are counted from the items themselves,
 * so nothing else is stored, and items are kept sorted by their random id, never in the order they were sent.
 */
export const FEEDBACK_KEY = 'groomers-bay-demo-feedback-v1'

interface StoredFeedback {
  id: string
  body: string
  kind: FeedbackKind | null
  status: FeedbackStatus
  day: string
  at: string | null
  staffId: string | null
  replies: { id: string; body: string; at: string; authorId: string; seenAt: string | null }[]
}
interface StoredFeedbackBook {
  items: StoredFeedback[]
}

/**
 * Damage notes (Phase 16) are kept under their own key, apart from the sample data, so Reset demo data leaves them
 * alone, like feedback. Their photos live in memory for the session only. The daily limit is counted from the notes.
 */
const CAR_NOTES_KEY = 'groomers-bay-demo-car-notes-v1'

interface StoredCarNote {
  id: string
  rego: string
  body: string
  staffId: string
  at: string
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

function seedState(now: Date): Omit<AppState, 'photos'> {
  return { staff: STAFF, yards: YARDS, sections: SECTIONS, slots: SLOTS, cars: CARS, tasks: sampleTasks(now), log: sampleLog(now) }
}

/**
 * The in-browser demo version of the data layer: the whole state lives in one localStorage key.
 * Permission and task rules come from src/domain, so the Supabase version can reuse them.
 * ponytail: one device only, tabs update each other through the storage event; Supabase Realtime covers devices.
 */
export function createDemoStore(
  storage: StorageLike = localStorage,
  now: () => Date = () => new Date(),
  options: { admin?: boolean } = {},
): DataStore & Required<Pick<DataStore, 'reset'>> & { logins: DemoLogins } {
  // Photos aren't saved in demo mode: their rows and files live in memory for this session only.
  let photos: TaskPhoto[] = []
  const files = new Map<string, Blob>()
  const urls = new Map<string, string>()
  /** Photos by car note id, oldest first, with who added each and when: memory only, so a reload keeps the notes and loses the pictures. */
  const notePhotos = new Map<string, { path: string; by: string; at: string }[]>()
  /**
   * ponytail: passwords and PINs live in this page's memory only (never in localStorage), so a reload forgets them: the
   * sample people have a password nobody knows and no PIN. Fine for a demo; the real ones are peppered hashes in Supabase.
   */
  const secrets = new Map<string, DemoSecret>()

  /** The demo admin (Phase 13) is added only when asked for (`options.admin`); otherwise any admin in storage is dropped. */
  const withAdminOnlyIfAsked = (state: AppState): AppState => {
    const others = state.staff.filter((s) => !isAdmin(s))
    return { ...state, staff: options.admin ? [...others, state.staff.find(isAdmin) ?? ADMIN] : others }
  }

  function read(): AppState {
    const raw = storage.getItem(KEY)
    if (raw) {
      try {
        const state = JSON.parse(raw) as AppState
        // Demo data saved before Phase 14 has no booked day: a missing one reads as null (ready now).
        if (Array.isArray(state.tasks) && Array.isArray(state.staff))
          return withAdminOnlyIfAsked({ ...state, tasks: state.tasks.map((t) => ({ ...t, scheduledFor: t.scheduledFor ?? null })), photos })
      } catch {
        // Deliberate: unreadable demo data falls back to the seed, the same as pressing reset.
      }
    }
    // Stored straight away, so the story's times are fixed at the moment of the reset, not every load.
    return write(withAdminOnlyIfAsked({ ...seedState(now()), photos }))
  }

  function write(state: AppState): AppState {
    photos = state.photos
    // JSON leaves out undefined, so the photos never reach localStorage.
    storage.setItem(KEY, JSON.stringify({ ...state, photos: undefined }))
    return state
  }

  function readEmails(): Record<string, MyProfile> {
    try {
      return (JSON.parse(storage.getItem(EMAILS_KEY) ?? '{}') as Record<string, MyProfile>) ?? {}
    } catch {
      // Deliberate: unreadable demo emails count as none, the same as after a reset.
      return {}
    }
  }

  const writeEmails = (emails: Record<string, MyProfile>) => storage.setItem(EMAILS_KEY, JSON.stringify(emails))

  /** Who is Not set up. An unreadable book (or one from before Phase 27) counts as everyone set up, the same as after a reset. */
  function readNotSetUp(): string[] {
    try {
      const book = JSON.parse(storage.getItem(SETUP_KEY) ?? 'null') as { notSetUp?: unknown } | null
      if (Array.isArray(book?.notSetUp)) return book.notSetUp.filter((id): id is string => typeof id === 'string')
    } catch {
      // Deliberate: see above.
    }
    return []
  }

  const writeNotSetUp = (ids: string[]) => storage.setItem(SETUP_KEY, JSON.stringify({ notSetUp: ids }))

  /** Sample people start with DEMO_PASSWORD until they change it (or a reset removes it); anyone added starts with nothing. */
  const secretOf = (staffId: string): DemoSecret =>
    secrets.get(staffId) ?? (STAFF.some((s) => s.id === staffId) ? { password: DEMO_PASSWORD } : {})
  const setSecret = (staffId: string, change: DemoSecret) => secrets.set(staffId, { ...secretOf(staffId), ...change })

  /** An active, non-admin login by work email (trimmed, lower case), or null: every miss gets the same reply. */
  function byEmail(email: string): Staff | null {
    const wanted = email.trim().toLowerCase()
    const id = Object.entries(readEmails()).find(([, p]) => p.workEmail === wanted)?.[0]
    return read().staff.find((s) => s.id === id && s.active && !isAdmin(s)) ?? null
  }

  /** password_sign_in: their own password, or the right live temporary one (each wrong try counts toward voiding it). */
  function checkPassword(email: string, password: string): { person: Staff; first: boolean } {
    const person = byEmail(email)
    if (!person) throw new DemoRefusal('invalid_credentials')
    const secret = secretOf(person.id)
    if (!readNotSetUp().includes(person.id)) {
      if (secret.password !== undefined && secret.password === password) return { person, first: false }
      throw new DemoRefusal('invalid_credentials')
    }
    const temp = secret.temp
    if (temp && temp.expiresAt > now().getTime() && temp.value === password) return { person, first: true }
    if (temp) setSecret(person.id, { temp: temp.wrong + 1 >= TEMP_WRONG_LIMIT ? undefined : { ...temp, wrong: temp.wrong + 1 } })
    throw new DemoRefusal('invalid_credentials')
  }

  /** A new PIN that passes the rules and is nobody else's, or the server's words. */
  function checkNewPin(staffId: string, pin: string, Refusal: (code: string, words: string) => Error): void {
    const rule = newPinProblem(pin, pin, '')
    if (rule) throw Refusal('weak_pin', rule)
    if ([...secrets].some(([id, s]) => id !== staffId && s.pin === pin)) throw Refusal('pin_taken', PIN_TAKEN)
  }

  const logins: DemoLogins = {
    password(email, password) {
      const { person, first } = checkPassword(email, password)
      return first ? 'first_time' : person.id
    },
    firstTime(email, temporary, newPassword, newPin) {
      const { person, first } = checkPassword(email, temporary)
      if (!first) throw new DemoRefusal('invalid_credentials')
      const rule = passwordProblem(newPassword, { email, temporary })
      if (rule) throw new DemoRefusal('weak_password', rule)
      if (newPin !== null) checkNewPin(person.id, newPin, (code, words) => new DemoRefusal(code, words))
      setSecret(person.id, { password: newPassword, temp: undefined, ...(newPin !== null ? { pin: newPin } : {}) })
      writeNotSetUp(readNotSetUp().filter((id) => id !== person.id))
      write(withLog(read(), person.id, 'password_set', {}))
      return person.id
    },
    pin(pin) {
      const id = [...secrets].find(([, s]) => s.pin === pin)?.[0]
      if (!id || !read().staff.some((s) => s.id === id && s.active)) throw new DemoRefusal('invalid_credentials')
      return id
    },
    changePassword(staffId, oldPassword, newPassword) {
      actor(read(), staffId)
      if (secretOf(staffId).password !== oldPassword) throw new Error(WRONG_PASSWORD)
      refuse(passwordProblem(newPassword, { email: readEmails()[staffId]?.workEmail ?? null }))
      setSecret(staffId, { password: newPassword })
    },
    setPin(staffId, password, newPin) {
      actor(read(), staffId)
      if (secretOf(staffId).password !== password) throw new Error(WRONG_PASSWORD)
      checkNewPin(staffId, newPin, (_code, words) => new Error(words))
      setSecret(staffId, { pin: newPin })
    },
  }

  function actor(state: AppState, staffId: string): Staff {
    const staff = state.staff.find((s) => s.id === staffId)
    if (!staff) throw new Error(`Unknown staff member: ${staffId}`)
    // Same as caller() in the database: a turned-off login can't write anything.
    if (!staff.active) throw new Error('This login is turned off. Ask Tracy or RJ.')
    return staff
  }

  function findStaff(state: AppState, staffId: string): Staff {
    const staff = state.staff.find((s) => s.id === staffId)
    if (!staff) throw new Error('Unknown staff member.')
    return staff
  }

  /** Throws the rule's own words (staffChangeProblem, staffNameProblem), like the database does. */
  function refuse(problem: string | null): void {
    if (problem) throw new Error(problem)
  }

  /** Checks and makes one staff change, logged as `action` (no target in the demo log). */
  function changeStaff(staffId: string, target: Staff | null, next: Staff, action: LogEntry['action']): AppState {
    const state = read()
    refuse(staffChangeProblem(actor(state, staffId), target, next, state))
    const staff = target ? state.staff.map((s) => (s.id === target.id ? next : s)) : [...state.staff, next]
    const changed = withLog({ ...state, staff }, staffId, action, {})
    // Hiding a groomer, or changing their role, sends their queued jobs to Any groomer (same as the database).
    const leaves = target?.role === 'groomer' && target.active && (next.role !== 'groomer' || !next.active)
    return write(leaves ? sendToAny(changed, staffId, target.id, `${target.name} is no longer on the board`, null) : changed)
  }

  const withRole = (draft: StaffDraft) => ({ name: draft.name.trim(), role: draft.role, rank: rankForRole(draft.role) })

  function allow(ok: boolean): void {
    if (!ok) throw new Error('You are not allowed to do that.')
  }

  function withLog(
    state: AppState,
    staffId: string,
    action: LogEntry['action'],
    ids: { taskId?: string | null; rego?: string | null; note?: string | null },
  ): AppState {
    const entry: LogEntry = { at: now().toISOString(), staffId, action, taskId: ids.taskId ?? null, rego: ids.rego ?? null, note: ids.note ?? null }
    return { ...state, log: [...state.log, entry] }
  }

  /**
   * Queued jobs of one groomer go to Any groomer, one `reassigned` log row each with the reason. `liveAt` (going Off)
   * moves only jobs live then, like set_shift_status; null (Hide, role change) moves them all, like private.move_to_any.
   */
  function sendToAny(state: AppState, byId: string, groomerId: string, reason: string, liveAt: Date | null): AppState {
    const { tasks, moved } = moveQueuedToAny(state.tasks, groomerId, liveAt)
    return moved.reduce((s, id) => withLog(s, byId, 'reassigned', { taskId: id, rego: findTask(s, id).rego, note: reason }), { ...state, tasks })
  }

  function findTask(state: AppState, taskId: string): Task {
    const task = state.tasks.find((t) => t.id === taskId)
    if (!task) throw new Error(`Unknown task: ${taskId}`)
    return task
  }

  function readFeedbackBook(): StoredFeedbackBook {
    try {
      const book = JSON.parse(storage.getItem(FEEDBACK_KEY) ?? 'null') as StoredFeedbackBook | null
      if (book && Array.isArray(book.items)) return { items: book.items }
    } catch {
      // Deliberate: unreadable demo feedback counts as none.
    }
    return { items: [] }
  }

  const writeFeedbackBook = ({ items }: StoredFeedbackBook) =>
    storage.setItem(FEEDBACK_KEY, JSON.stringify({ items: [...items].sort((a, b) => a.id.localeCompare(b.id)) }))

  /** Only the admin login reads feedback; no personal login does (Karlos, 28 Nov 2026). */
  const readsFeedback = (me: Staff): boolean => isAdmin(me)

  /** Same refusal as the feedback functions in the database. */
  function requireReader(me: Staff): void {
    if (!readsFeedback(me)) throw new Error('Only feedback readers can do that.')
  }

  /**
   * The stored book as the app sees it for `me`: a reader sees all of it, anyone else only their own named feedback.
   * Anonymous items reach a reader from the yard day after they were sent (advisor default, as in feedback_items).
   */
  function feedbackFor(me: Staff, onlyMine: boolean): FeedbackItem[] {
    const state = read()
    const today = yardDate(now())
    const name = (id: string) => displayName(state.staff.find((s) => s.id === id) ?? { name: 'Someone', role: 'sales' })
    const visible = readFeedbackBook().items.filter(
      (f) => f.staffId === me.id || (readsFeedback(me) && !onlyMine && (f.staffId !== null || f.day < today)),
    )
    const items = visible.map((f): FeedbackItem => ({
      id: f.id,
      body: f.body,
      kind: f.kind,
      status: f.status,
      day: f.day,
      at: f.at,
      anonymous: f.staffId === null,
      mine: f.staffId !== null && f.staffId === me.id,
      senderName: f.staffId === null ? null : name(f.staffId),
      // A reply you wrote to your own feedback isn't new to you.
      replies: f.replies.map((r) => ({ id: r.id, body: r.body, at: r.at, seen: r.seenAt !== null || r.authorId === f.staffId, mine: f.staffId === me.id, authorName: name(r.authorId) })),
    }))
    // Newest day first, then newest time; anonymous rows (no time) last within a day.
    // Ties (anonymous rows on one day) go by id, never by the order they were stored.
    return items.sort((a, b) => b.day.localeCompare(a.day) || (b.at ?? '').localeCompare(a.at ?? '') || a.id.localeCompare(b.id))
  }

  async function localUrls(paths: string[]): Promise<Record<string, string>> {
    const out: Record<string, string> = {}
    for (const path of paths) {
      const blob = files.get(path)
      if (!blob) continue
      if (!urls.has(path)) urls.set(path, URL.createObjectURL(blob))
      out[path] = urls.get(path)!
    }
    return out
  }

  function readCarNotes(): StoredCarNote[] {
    try {
      const book = JSON.parse(storage.getItem(CAR_NOTES_KEY) ?? 'null') as { items?: StoredCarNote[] } | null
      if (book && Array.isArray(book.items)) return book.items
    } catch {
      // Deliberate: unreadable demo car notes count as none.
    }
    return []
  }

  const writeCarNotes = (items: StoredCarNote[]) => storage.setItem(CAR_NOTES_KEY, JSON.stringify({ items }))

  function findFeedback(book: StoredFeedbackBook, id: string): StoredFeedback {
    const item = book.items.find((f) => f.id === id)
    if (!item) throw new Error('Unknown feedback.')
    return item
  }

  function checkParking(state: AppState, car: Car): void {
    if ((car.yardId === null) !== (car.slot === null)) throw new Error('A parked car needs both a yard and a slot.')
    if (car.yardId === null) return
    if (!state.slots.some((s) => s.yardId === car.yardId && s.code === car.slot))
      throw new Error(`No slot ${car.slot} in yard ${car.yardId}.`)
    const other = state.cars.find((c) => c.rego !== car.rego && c.yardId === car.yardId && c.slot === car.slot)
    if (other) throw new Error(`Slot ${car.slot} is taken by ${other.rego}.`)
  }

  return {
    async load() {
      return read()
    },

    async createTask(staffId, draft, choice) {
      const state = read()
      allow(can(actor(state, staffId), 'createTask'))
      if (!TASK_TYPES.includes(draft.type)) throw new Error(`Unknown task type: ${draft.type}`)
      const task: Task = {
        id: `t-${now().getTime().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
        type: draft.type,
        details: draft.details,
        rego: draft.rego,
        priority: draft.priority,
        startBy: draft.startBy,
        doneBy: draft.doneBy,
        createdBy: staffId,
        createdAt: now().toISOString(),
        status: 'queued',
        startedAt: null,
        finishedAt: null,
        finishNote: null,
        flagged: false,
        editedAt: null,
        assignedTo: draft.assignedTo,
        scheduledFor: draft.scheduledFor ?? null,
      }
      if (task.scheduledFor !== null) checkBookedDay(task.scheduledFor, now())
      const placed = placeRequest(state.tasks, state.staff, task, choice, now())
      const taskId = placed.outcome === 'self' ? null : task.id
      const next = write(
        withLog({ ...state, tasks: placed.tasks }, staffId, taskId ? 'created' : 'sorted_myself', { taskId, rego: draft.rego }),
      )
      return { state: next, taskId }
    },

    async startTask(staffId, taskId) {
      const state = read()
      allow(can(actor(state, staffId), 'startTask'))
      return write(withLog({ ...state, tasks: startTask(state.tasks, staffId, taskId, now()) }, staffId, 'started', { taskId }))
    },

    async claimTask(staffId, taskId) {
      const state = read()
      allow(can(actor(state, staffId), 'claimTask'))
      const tasks = claimTask(state.tasks, state.staff, staffId, taskId, now())
      return write(withLog({ ...state, tasks }, staffId, 'claimed', { taskId, rego: findTask(state, taskId).rego }))
    },

    async releaseTask(staffId, taskId, to) {
      const state = read()
      allow(canRelease(actor(state, staffId)))
      const tasks = releaseTask(state.tasks, state.staff, taskId, to)
      return write(withLog({ ...state, tasks }, staffId, 'released', { taskId, rego: findTask(state, taskId).rego }))
    },

    async finishTask(staffId, taskId, details) {
      const state = read()
      allow(can(actor(state, staffId), 'finishTask'))
      const tasks = finishTask(state.tasks, staffId, taskId, now(), details)
      const finished = withLog({ ...state, tasks }, staffId, 'finished', { taskId })
      // A finished Groom job makes the car Ready (same as finish_task in the database).
      const task = findTask(finished, taskId)
      const car = state.cars.find((c) => c.rego === task.rego)
      if (!car || !readyAfterFinish(task, car)) return write(finished)
      const cars = state.cars.map((c) => (c === car ? { ...c, status: 'ready' as const } : c))
      return write(withLog({ ...finished, cars }, staffId, 'car_status', { rego: car.rego }))
    },

    async cancelTask(staffId, taskId) {
      const state = read()
      allow(canCancel(actor(state, staffId), findTask(state, taskId)))
      return write(withLog({ ...state, tasks: cancelTask(state.tasks, taskId) }, staffId, 'cancelled', { taskId }))
    },

    async updateTask(staffId, taskId, changes, expectedEditedAt) {
      const state = read()
      allow(canEdit(actor(state, staffId), findTask(state, taskId)))
      // Tidied the same way as update_task in the database.
      const day = changes.scheduledFor
      if (day !== null && day !== findTask(state, taskId).scheduledFor) checkBookedDay(day, now())
      const tidy = { ...changes, details: changes.details.trim(), rego: changes.rego?.trim().toUpperCase() || null }
      const tasks = editTask(state.tasks, state.staff, taskId, tidy, now(), expectedEditedAt)
      return write(withLog({ ...state, tasks }, staffId, 'edited', { taskId, rego: tidy.rego }))
    },

    async setShiftStatus(staffId, status) {
      const state = read()
      const me = actor(state, staffId)
      allow(can(me, 'setShift'))
      if (me.shiftStatus === status) return state
      const staff = state.staff.map((s) => (s.id === staffId ? { ...s, shiftStatus: status } : s))
      const changed = withLog({ ...state, staff }, staffId, 'shift_changed', {})
      return write(status === 'off' ? sendToAny(changed, staffId, staffId, `${me.name} is off`, now()) : changed)
    },

    async saveCar(staffId, car, isNew = false, note) {
      const state = read()
      allow(can(actor(state, staffId), 'editCars'))
      const kept = cleanNote(note)
      // Same words as save_car; null (or none sent) means the icon uses the guess.
      if (car.bodyType != null && !isBodyType(car.bodyType)) throw new Error('Pick a body type from the list.')
      const exists = state.cars.some((c) => c.rego === car.rego)
      if (isNew && exists) throw new Error('Rego already exists')
      checkParking(state, car)
      const saved = { ...car, bodyType: car.bodyType ?? null }
      // Saving or moving a car never changes its status; a new car starts as Needs groom (same as save_car).
      const cars = exists
        ? state.cars.map((c) => (c.rego === car.rego ? { ...saved, status: c.status } : c))
        : [...state.cars, { ...saved, status: 'needs_groom' as const }]
      return write(withLog({ ...state, cars }, staffId, 'car_saved', { rego: car.rego, note: kept }))
    },

    async setCarStatus(staffId, rego, status) {
      const state = read()
      allow(canSetCarStatus(actor(state, staffId), status))
      const car = state.cars.find((c) => c.rego === rego)
      if (!car) throw new Error(`Unknown car: ${rego}`)
      if (car.status === status) return state
      const cars = state.cars.map((c) => (c === car ? { ...c, status } : c))
      return write(withLog({ ...state, cars }, staffId, 'car_status', { rego }))
    },

    async removeCar(staffId, rego, note) {
      const state = read()
      allow(can(actor(state, staffId), 'editCars'))
      const kept = cleanNote(note)
      if (!state.cars.some((c) => c.rego === rego)) throw new Error(`Unknown car: ${rego}`)
      const cars = state.cars.filter((c) => c.rego !== rego)
      return write(withLog({ ...state, cars }, staffId, 'car_removed', { rego, note: kept }))
    },

    async saveYardLayout(staffId, layout) {
      const state = read()
      allow(canEditYards(actor(state, staffId)))
      if (!state.yards.some((y) => y.id === layout.yardId)) throw new Error(`Unknown yard: ${layout.yardId}`)
      const problem = layoutProblem(layout, state.cars)
      if (problem) throw new Error(problem)
      const others = <T extends { yardId: string }>(rows: T[]) => rows.filter((r) => r.yardId !== layout.yardId)
      // Every row is stamped with this yard, so a layout can never write into another yard.
      const next: AppState = {
        ...state,
        yards: state.yards.map((y) => (y.id === layout.yardId ? { ...y, name: layout.name.trim() } : y)),
        sections: [...others(state.sections), ...layout.sections.map((s) => ({ ...s, yardId: layout.yardId }))],
        slots: [...others(state.slots), ...layout.slots.map((s) => ({ ...s, yardId: layout.yardId }))],
      }
      return write(withLog(next, staffId, 'yard_edited', {}))
    },

    async addTaskPhotos(staffId, taskId, blobs) {
      const state = read()
      const existing = state.photos.filter((p) => p.taskId === taskId).length
      const problem = photoProblem(actor(state, staffId), findTask(state, taskId), existing, blobs.length)
      if (problem) throw new Error(problem)
      const added = blobs.map((blob): TaskPhoto => {
        const path = `${taskId}/${crypto.randomUUID()}.jpg`
        files.set(path, blob)
        return { taskId, path, uploadedBy: staffId, uploadedAt: now().toISOString() }
      })
      return write({ ...state, photos: [...state.photos, ...added] })
    },

    photoUrls: localUrls,

    async deleteTaskPhoto(staffId, path) {
      const state = read()
      allow(canDeleteTaskPhoto(actor(state, staffId)))
      const photo = state.photos.find((p) => p.path === path)
      if (!photo) throw new Error('Unknown photo.')
      files.delete(path)
      const url = urls.get(path)
      if (url) URL.revokeObjectURL(url)
      urls.delete(path)
      write(withLog({ ...state, photos: state.photos.filter((p) => p !== photo) }, staffId, 'photo_removed', { taskId: photo.taskId }))
      return { notRemoved: [] }
    },

    // Demo files go with the photo, so there is never anything left to remove.
    async removeTaskPhotoFiles() {
      return []
    },

    // Add person takes a work email (Phase 27). Everything is checked before anyone is added, so a refusal adds nobody.
    async addStaff(staffId, draft) {
      refuse(staffNameProblem(draft.name))
      const email = draft.email.trim().toLowerCase()
      refuse(email ? workEmailProblem(email) : ADD_NEEDS_EMAIL)
      if (Object.values(readEmails()).some((p) => p.workEmail === email)) throw new Error('Someone else already has that email.')
      const person: Staff = { id: crypto.randomUUID(), ...withRole(draft), shiftStatus: 'on_shift', active: true }
      const state = changeStaff(staffId, null, person, 'staff_added')
      const emails = readEmails()
      writeEmails({ ...emails, [person.id]: { ...profileOf(emails, person.id), workEmail: email } })
      writeNotSetUp([...readNotSetUp(), person.id])
      return { state, notice: null }
    },

    async updateStaff(staffId, targetId, draft) {
      refuse(staffNameProblem(draft.name))
      const target = findStaff(read(), targetId)
      return changeStaff(staffId, target, { ...target, ...withRole(draft) }, 'staff_changed')
    },

    async setStaffActive(staffId, targetId, active) {
      const target = findStaff(read(), targetId)
      const next = changeStaff(staffId, target, { ...target, active }, 'staff_changed')
      // Turning a login off voids its temporary password, as set_staff_active does (review L1).
      if (!active) setSecret(targetId, { temp: undefined })
      return next
    },

    async clearPin(staffId, targetId) {
      const state = read()
      const target = state.staff.find((s) => s.id === targetId)
      refuse(pinResetProblem(actor(state, staffId), target))
      if (!target || secretOf(targetId).pin === undefined) throw new Error('They have no PIN to reset.')
      if (readNotSetUp().includes(targetId)) throw new Error(`${target.name} has no password yet. Make a temporary password first.`)
      setSecret(targetId, { pin: undefined })
      return write(withLog(state, staffId, 'pin_reset', {}))
    },

    async makeTempPassword(staffId, targetId, reset) {
      const state = read()
      const target = state.staff.find((s) => s.id === targetId)
      refuse(tempPasswordProblem(actor(state, staffId), target))
      if (!target) throw new Error('Unknown staff member.')
      // Same words and order as make_temp_password in the database.
      if (!readEmails()[targetId]?.workEmail) throw new Error(`${target.name} has no work email yet. Add their work email first.`)
      const ownPassword = !readNotSetUp().includes(targetId)
      if (ownPassword && !reset) throw new Error(`${target.name} has set their own password.`)
      if (reset && !ownPassword) throw new Error(`${target.name} has no password of their own to reset. Use Make temporary password.`)
      const temporaryPassword = newTempPassword()
      const expiresAt = now().getTime() + TEMP_HOURS * 3_600_000
      // Reset password removes their own password (they choose a new one with this); their PIN stays.
      setSecret(targetId, { temp: { value: temporaryPassword, expiresAt, wrong: 0 }, ...(reset ? { password: undefined } : {}) })
      if (reset) writeNotSetUp([...readNotSetUp(), targetId])
      write(withLog(state, staffId, 'temp_password', { note: reset ? 'Password reset' : null }))
      return { temporaryPassword, expiresAt: new Date(expiresAt).toISOString() }
    },

    async notSetUp(staffId) {
      const state = read()
      if (!canManageStaff(actor(state, staffId))) return []
      return readNotSetUp().filter((id) => state.staff.some((s) => s.id === id && !isAdmin(s)))
    },

    async mySignInWays(staffId) {
      actor(read(), staffId)
      const { temp, pin } = secretOf(staffId)
      const liveTemp = !!temp && temp.expiresAt > now().getTime()
      return { hasPassword: !readNotSetUp().includes(staffId) || liveTemp, hasPin: pin !== undefined }
    },

    async loadHistory(query, page) {
      const state = read()
      const rows = historyRows(state.tasks, state.log).filter((r) => matchesHistory(r, query))
      const start = page * HISTORY_PAGE
      return { rows: rows.slice(start, start + HISTORY_PAGE), more: rows.length > start + HISTORY_PAGE }
    },

    async carStatusLog(rego) {
      return read()
        .log.filter((e) => CAR_ACTIONS.includes(e.action) && e.rego === rego)
        .reverse()
    },

    // Work emails sit under their own key, like the staff_emails table, and are read with the same rule as its
    // row-level security: your own, or everyone's for Tracy and RJ. Sample people have none.
    async myProfile(staffId) {
      actor(read(), staffId)
      return profileOf(readEmails(), staffId)
    },

    async workEmails(staffId) {
      const me = actor(read(), staffId)
      const out: Record<string, string> = {}
      for (const [id, p] of Object.entries(readEmails()))
        if (p.workEmail && (id === staffId || canManageStaff(me))) out[id] = p.workEmail
      return out
    },

    async setWorkEmail(staffId, targetId, email) {
      refuse(workEmailProblem(email ?? ''))
      const clean = email?.trim().toLowerCase() || null
      const state = read()
      const target = findStaff(state, targetId)
      const me = actor(state, staffId)
      refuse(staffChangeProblem(me, target, target, state))
      refuse(ownWorkEmailProblem(me, targetId))
      const emails = readEmails()
      if (clean && Object.entries(emails).some(([id, p]) => id !== targetId && p.workEmail === clean))
        throw new Error('Someone else already has that email.')
      writeEmails({ ...emails, [targetId]: { ...profileOf(emails, targetId), workEmail: clean } })
      return write(withLog(state, staffId, 'staff_changed', {}))
    },

    async setEmailReadyAlerts(staffId, on) {
      actor(read(), staffId)
      const emails = readEmails()
      const mine = { ...profileOf(emails, staffId), emailReadyAlerts: on }
      writeEmails({ ...emails, [staffId]: mine })
      return mine
    },

    // Same rules and words as set_alert_setting in the database.
    async setAlertSetting(staffId, setting, on) {
      const me = actor(read(), staffId)
      if (!(ALERT_SETTINGS as readonly string[]).includes(setting)) throw new Error('Unknown alert setting.')
      if (isAdmin(me) && setting.startsWith('email_')) throw new Error('The admin login has no email alerts.')
      const emails = readEmails()
      const before = profileOf(emails, staffId)
      const mine = { ...before, alerts: { ...before.alerts, [setting]: on } }
      writeEmails({ ...emails, [staffId]: mine })
      return mine
    },

    // Demo mode has no push service: alerts reach an open app or a background tab only.
    async savePushDevice() {},
    async removePushDevice() {},

    async canReadFeedback(staffId) {
      return readsFeedback(actor(read(), staffId))
    },

    async sendFeedback(staffId, { body, anonymous, kind }) {
      const me = actor(read(), staffId)
      refuse(feedbackProblem(body))
      if (kind !== null && !KINDS.includes(kind)) throw new Error('Pick Bug, Idea or Like, or leave it blank.')
      const book = readFeedbackBook()
      const day = yardDate(now())
      const today = book.items.filter((f) => f.day === day && (anonymous ? f.staffId === null : f.staffId === me.id))
      if (anonymous && today.length >= ANONYMOUS_PER_DAY) throw new Error(SHOP_LIMIT_WORDS)
      if (!anonymous && today.length >= FEEDBACK_PER_DAY) throw new Error(DAILY_LIMIT_WORDS)
      const item: StoredFeedback = {
        id: crypto.randomUUID(),
        body: cleanFeedbackText(body),
        kind,
        status: 'received',
        day,
        at: anonymous ? null : now().toISOString(),
        staffId: anonymous ? null : me.id,
        replies: [],
      }
      writeFeedbackBook({ items: [...book.items, item] })
    },

    async myFeedback(staffId) {
      return feedbackFor(actor(read(), staffId), true)
    },

    async feedbackInbox(staffId) {
      return feedbackFor(actor(read(), staffId), false)
    },

    async replyFeedback(staffId, feedbackId, body) {
      const me = actor(read(), staffId)
      requireReader(me)
      refuse(feedbackProblem(body))
      const book = readFeedbackBook()
      const target = findFeedback(book, feedbackId)
      if (target.staffId === null) throw new Error("We can't reply to anonymous feedback.")
      const reply = { id: crypto.randomUUID(), body: cleanFeedbackText(body), at: now().toISOString(), authorId: me.id, seenAt: null }
      writeFeedbackBook({ ...book, items: book.items.map((f) => (f === target ? { ...f, replies: [...f.replies, reply] } : f)) })
    },

    async setFeedbackStatus(staffId, feedbackId, status) {
      requireReader(actor(read(), staffId))
      if (!STATUSES.includes(status)) throw new Error('Pick Received, Working on it or Fixed.')
      const book = readFeedbackBook()
      const target = findFeedback(book, feedbackId)
      writeFeedbackBook({ ...book, items: book.items.map((f) => (f === target ? { ...f, status } : f)) })
    },

    async markFeedbackSeen(staffId) {
      const me = actor(read(), staffId)
      const seenAt = now().toISOString()
      const book = readFeedbackBook()
      const items = book.items.map((f) => (f.staffId === me.id ? { ...f, replies: f.replies.map((r) => ({ ...r, seenAt: r.seenAt ?? seenAt })) } : f))
      writeFeedbackBook({ ...book, items })
    },

    // Damage notes: the same rules and words as the car note functions in the database.
    async carNotesFor(staffId, rego) {
      const state = read()
      actor(state, staffId)
      const key = rego.trim().toUpperCase()
      return readCarNotes()
        .filter((n) => n.rego === key)
        .sort((a, b) => b.at.localeCompare(a.at) || a.id.localeCompare(b.id))
        .map((n): CarNote => {
          const name = (id: string) => {
            const who = state.staff.find((s) => s.id === id)
            return who ? displayName(who) : 'Someone'
          }
          const photos = notePhotos.get(n.id) ?? []
          return { id: n.id, body: n.body, authorName: name(n.staffId), createdAt: n.at, mine: n.staffId === staffId, photoPaths: photos.map((p) => p.path), photoAddedBy: photos.map((p) => name(p.by)) }
        })
    },

    async addCarNote(staffId, rego, body) {
      const state = read()
      const me = actor(state, staffId)
      refuse(carNoteProblem(body))
      const key = rego.trim().toUpperCase()
      if (!state.cars.some((c) => c.rego === key)) throw new Error(`Unknown car: ${key}`)
      const today = yardDate(now())
      const items = readCarNotes()
      if (items.filter((n) => n.staffId === me.id && yardDate(new Date(n.at)) === today).length >= CAR_NOTES_PER_DAY) throw new Error(NOTES_LIMIT_WORDS)
      const note: StoredCarNote = { id: crypto.randomUUID(), rego: key, body: cleanCarNote(body), staffId: me.id, at: now().toISOString() }
      writeCarNotes([...items, note])
      return note.id
    },

    async addCarNotePhotos(staffId, noteId, blobs) {
      const me = actor(read(), staffId)
      const note = readCarNotes().find((n) => n.id === noteId)
      const failed: Blob[] = []
      let error: string | null = null
      const today = yardDate(now())
      // Photos this person added today, on any note still here (the database counts their files in the bucket).
      let addedToday = [...notePhotos.values()].flat().filter((p) => p.by === me.id && yardDate(new Date(p.at)) === today).length
      // Anyone who may write notes adds photos to any note, at any time (decided 4 Dec 2026).
      const refusal = note ? null : 'Unknown note.'
      for (const blob of blobs) {
        const have = notePhotos.get(noteId) ?? []
        const problem =
          refusal ??
          (have.length >= MAX_CAR_NOTE_PHOTOS
            ? `Up to ${MAX_CAR_NOTE_PHOTOS} photos a note.`
            : addedToday >= CAR_NOTE_PHOTOS_PER_DAY
              ? PHOTOS_LIMIT_WORDS
              : null)
        if (problem) {
          failed.push(blob)
          error ??= problem
          continue
        }
        const path = `${noteId}/${crypto.randomUUID()}.jpg`
        files.set(path, blob)
        notePhotos.set(noteId, [...have, { path, by: me.id, at: now().toISOString() }])
        addedToday += 1
      }
      return { failed, error }
    },

    carNotePhotoUrls: localUrls,

    async deleteCarNote(staffId, noteId) {
      allow(canDeleteCarNote(actor(read(), staffId)))
      const items = readCarNotes()
      if (!items.some((n) => n.id === noteId)) throw new Error('Unknown note.')
      writeCarNotes(items.filter((n) => n.id !== noteId))
      for (const { path } of notePhotos.get(noteId) ?? []) {
        files.delete(path)
        const url = urls.get(path)
        if (url) URL.revokeObjectURL(url)
        urls.delete(path)
      }
      notePhotos.delete(noteId)
      return { notRemoved: [] }
    },

    // Demo files go with the note, so there is never anything left to remove.
    async removeCarNoteFiles() {
      return []
    },

    async reset(staffId) {
      allow(canResetDemo(actor(read(), staffId)))
      photos = []
      files.clear()
      storage.removeItem(KEY)
      storage.removeItem(EMAILS_KEY)
      storage.removeItem(SETUP_KEY)
      secrets.clear()
      return read()
    },

    logins,

    subscribe(onChange) {
      // Another tab on this device changed the demo data (key null means storage was cleared).
      const onStorage = (e: StorageEvent) => {
        if (e.key === KEY || e.key === null) onChange()
      }
      window.addEventListener('storage', onStorage)
      return () => window.removeEventListener('storage', onStorage)
    },
  }
}
