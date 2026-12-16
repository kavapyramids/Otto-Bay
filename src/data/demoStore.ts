import { ALERT_SETTINGS, alertSettings, DEFAULT_ALERT_SETTINGS, yardDate, type AlertSettings } from '../../supabase/functions/_shared/alertRules.ts'
import { ADD_NEEDS_EMAIL } from '../../supabase/functions/manage-staff/logic.ts'
import { bookedDayProblem } from '../domain/calendar.ts'
import { isBodyType } from '../domain/bodyType.ts'
import { ADDED_COLOURS_MAX, canBringBack, carKey, cleanColourName, COLOUR_LIST_FULL_WORDS, COLOUR_NAME_WORDS, COLOURS_PER_DAY, COLOURS_TODAY_WORDS, keyTaken, PICK_PAINT_WORDS } from '../domain/carRules.ts'
import { PICKED_UP_KEEP_DAYS, carLabel } from '../domain/cars.ts'
import { columnsProblem } from '../domain/carsTable.ts'
import { PAINT } from '../lib/paint.ts'
import { departmentRangeProblem, departmentReport } from '../domain/departments.ts'
import { addDepartmentProblem, addedTeam, isWorker, displayName, can, seenBy, staffName, canCancel, canResetDemo, isAdmin, canEdit, canManageStaff, canRelease, manages, setTeamProblem, teamAfterRoleChange, teamProblem, canEditYards, canMarkGroomed, canSetCarFlag, rankForRole, staffChangeProblem, staffNameProblem, workEmailProblem, ownWorkEmailProblem } from '../domain/permissions.ts'
import { ANONYMOUS_PER_DAY, cleanFeedbackText, DAILY_LIMIT_WORDS, FEEDBACK_PER_DAY, feedbackProblem, KINDS, SHOP_LIMIT_WORDS, STATUSES, type FeedbackItem, type FeedbackKind, type FeedbackStatus } from '../domain/feedback.ts'
import { HISTORY_PAGE, historyRows, matchesHistory } from '../domain/history.ts'
import { canDeleteTaskPhoto, photoProblem } from '../domain/photos.ts'
import { canDeleteCarNote, CAR_NOTE_PHOTOS_PER_DAY, type CarLatest, type CarPanelNote, PHOTOS_LIMIT_WORDS, carNoteProblem, cleanCarNote, MAX_CAR_NOTE_PHOTOS, NOTES_LIMIT_WORDS, CAR_NOTES_PER_DAY, type CarNote } from '../domain/carNotes.ts'
import { cancelTask, claimTask, editTask, finishTask, handOver, jobOnTheGo, moveQueuedToAny, placeRequest, releaseTask, startTask } from '../domain/queue.ts'
import { TASK_TYPES, type Car, type CarStatus, type Colour, type Staff, type Task, type TaskPhoto } from '../domain/types.ts'
import { afterFinishStatusBefore, checkJobCar, cleanJobFields, hasOpenJob, moveTargets, renameClashProblem, soldChange, statusBeforeOnSend, statusOnCancel, statusOnFinish, statusOnSend } from '../domain/jobs.ts'
import { cleanBayName, layoutOf, layoutProblem } from '../domain/yards.ts'
import { LAYOUT_HISTORY_PAGE, layoutSnapshot, sameSnapshot, type LayoutChange } from '../domain/layoutHistory.ts'
import { createDemoLogins, type DemoLogins } from './demoLogins.ts'
import { CARS, COLOURS, SECTIONS, STOCK_CARS, SLOTS, STAFF, YARDS, olderHistory, sampleLog, sampleTasks } from './seed.ts'
import { CAR_ACTIONS, type AppState, type CarDraft, type DataStore, type LogEntry, type MyProfile, type StaffDraft } from './store.ts'
import { carPlace } from '../lib/slots.ts'

/** The demo's KP admin login (Phase 13), shown only with ?admin. Never in the seed or the sample data. */
export const ADMIN: Staff = { id: 'karlos', name: 'Karlos', role: 'admin', rank: 4, shiftStatus: 'on_shift', active: true }
/** The demo's used-car manager (Phase 34), shown only with ?mia, so the sample site's counts stay as the sample data migration has them. */
export const MIA: Staff = { id: 'mia', name: 'Mia', role: 'team_manager', rank: 1, shiftStatus: 'on_shift', active: true, team: 'used_cars' }

/** Bumped when the stored shape changes (v2: sample week, shift status, edits; v3: car status; v4: yard sections; v5: staff active; v6: more groomers), so old browser data is replaced. */
export const DEMO_KEY = 'groomers-bay-demo-v7'
const KEY = DEMO_KEY
/** Work emails and email switches, by staff id (Phase 10). Kept apart from the rest, like the staff_emails table. */
const EMAILS_KEY = `${DEMO_KEY}-emails`
/** Who has no password of their own yet (Phase 27's Not set up), kept apart like the real private tables. Sample people start set up. */
const SETUP_KEY = `${DEMO_KEY}-setup`

export { DEMO_EMAIL_CODE, DemoRefusal, type DemoLogins } from './demoLogins.ts'

/** Layout history entries kept per yard, as save_yard_layout keeps 200: a save past it drops that yard's oldest. The log rows stay. */
export const LAYOUT_HISTORY_KEEP = 200

/** The state with only the newest LAYOUT_HISTORY_KEEP layout entries of one yard; older ones lose their before and after. */
function keepNewestLayouts(state: AppState, yardId: string): AppState {
  const mine = state.log.flatMap((e, i) => (e.layout?.yardId === yardId ? [i] : []))
  const drop = new Set(mine.slice(0, Math.max(0, mine.length - LAYOUT_HISTORY_KEEP)))
  return drop.size ? { ...state, log: state.log.map((e, i) => (drop.has(i) ? { ...e, layout: undefined } : e)) } : state
}

const NO_PROFILE: MyProfile = { workEmail: null, emailReadyAlerts: false, alerts: DEFAULT_ALERT_SETTINGS }

/**
 * One person's stored profile, with the defaults for anything not stored (profiles saved before the alert switches have
 * none). Stored alerts hold only the switches the person flipped, like an alert_settings row, so "car moved" follows
 * their role until they pick (Phase 33).
 */
type StoredProfile = Partial<Omit<MyProfile, 'alerts'>> & { alerts?: Partial<AlertSettings> }

const profileOf = (emails: Record<string, StoredProfile>, id: string, role: string): MyProfile => ({
  ...NO_PROFILE,
  ...emails[id],
  alerts: alertSettings(emails[id]?.alerts, role),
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
 * Car notes (Phase 16) are kept under their own key, apart from the sample data, so Reset demo data leaves them
 * alone, like feedback. Their photos live in memory for the session only. The daily limit is counted from the notes.
 */
const CAR_NOTES_KEY = 'groomers-bay-demo-car-notes-v1'
/** Each person's Cars page columns (staff_prefs), and when each car key was last added (so registering moves only that car's own rows). Both go with Reset demo data. */
const PREFS_KEY = `${DEMO_KEY}-car-prefs`
const ADDED_KEY = `${DEMO_KEY}-car-added`

interface StoredCarNote {
  id: string
  rego: string
  body: string
  staffId: string
  at: string
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

function seedState(now: Date): Omit<AppState, 'photos'> {
  return { staff: STAFF, yards: YARDS, sections: SECTIONS, slots: SLOTS, cars: [...CARS, ...STOCK_CARS], blocks: [], goneCars: [], colours: COLOURS, tasks: [...olderHistory(now), ...sampleTasks(now)], handovers: [], log: sampleLog(now) }
}

/**
 * The in-browser demo version of the data layer: the whole state lives in one localStorage key.
 * Permission and task rules come from src/domain, so the Supabase version can reuse them.
 * ponytail: one device only, tabs update each other through the storage event; Supabase Realtime covers devices.
 */
export function createDemoStore(
  storage: StorageLike = localStorage,
  now: () => Date = () => new Date(),
  options: { admin?: boolean; mia?: boolean } = {},
): DataStore & Required<Pick<DataStore, 'reset'>> & { logins: DemoLogins } {
  // Photos aren't saved in demo mode: their rows and files live in memory for this session only.
  let photos: TaskPhoto[] = []
  const files = new Map<string, Blob>()
  const urls = new Map<string, string>()
  /** Photos by car note id, oldest first, with who added each and when: memory only, so a reload keeps the notes and loses the pictures. */
  const notePhotos = new Map<string, { path: string; by: string; at: string }[]>()

  /** The demo admin (Phase 13) is added only when asked for (`options.admin`); otherwise any admin in storage is dropped. */
  const withAdminOnlyIfAsked = (state: AppState): AppState => {
    const others = state.staff.filter((s) => !isAdmin(s) && s.id !== MIA.id)
    // Mia, if asked for, comes after the sample people and before the admin (who stays last).
    const mia = options.mia ? [state.staff.find((s) => s.id === MIA.id) ?? MIA] : []
    return { ...state, staff: [...others, ...mia, ...(options.admin ? [state.staff.find(isAdmin) ?? ADMIN] : [])] }
  }

  /**
   * Demo data saved before Phase 35 (the same key): a sold or on-hold status becomes Needs groom with the matching flag,
   * the new car fields get their defaults, and the colour list is the 17 plus any colour a car already has (as the
   * migration does). Picked-up cars older than 30 days drop out (the database keeps them but nothing shows them).
   */
  function normaliseCars(state: AppState): AppState {
    const at = (rego: string) => [...state.log].reverse().find((e) => e.rego === rego)?.at ?? state.log[0]?.at ?? now().toISOString()
    const fix = (c: Car): Car => {
      const old = c.status as string
      return {
        ...c,
        status: old === 'ready' || old === 'needs_service' ? old : 'needs_groom',
        registered: c.registered ?? true,
        stockNo: c.stockNo ?? null,
        newOrUsed: c.newOrUsed ?? null,
        soldAt: c.soldAt ?? (old === 'sold' ? at(c.rego) : null),
        unavailable: c.unavailable ?? old === 'on_hold',
        pickedUpAt: c.pickedUpAt ?? null,
        changedAt: c.changedAt ?? at(c.rego),
      }
    }
    const cars = state.cars.map(fix)
    const gone = (state.goneCars ?? []).map(fix)
    const since = now().getTime() - PICKED_UP_KEEP_DAYS * 24 * 60 * 60 * 1000
    const known = state.colours ?? COLOURS
    const unknown = [...new Set([...cars, ...gone].map((c) => c.colour))].filter((n) => !known.some((k) => k.name === n)).map((name) => ({ name, paint: 'Grey' }))
    return { ...state, cars, goneCars: gone.filter((c) => new Date(c.pickedUpAt!).getTime() > since), colours: [...known, ...unknown] }
  }

  function read(): AppState {
    const raw = storage.getItem(KEY)
    if (raw) {
      try {
        const state = JSON.parse(raw) as AppState
        // Demo data saved before Phase 14 has no booked day: a missing one reads as null (ready now). Before Phase 36
        // groomers were in the Groomers team, which is gone: they have no department, as the migration leaves them. Before Phase 37
        // there were no blocks.
        if (Array.isArray(state.tasks) && Array.isArray(state.staff)) {
          const staff = state.staff.map((s) => (s.team === 'groomers' ? { ...s, team: null } : s))
          return withAdminOnlyIfAsked(normaliseCars({ ...state, blocks: state.blocks ?? [], handovers: state.handovers ?? [], staff, tasks: state.tasks.map((t) => ({ ...t, scheduledFor: t.scheduledFor ?? null })), photos }))
        }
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

  function readEmails(): Record<string, StoredProfile> {
    try {
      return (JSON.parse(storage.getItem(EMAILS_KEY) ?? '{}') as Record<string, StoredProfile>) ?? {}
    } catch {
      // Deliberate: unreadable demo emails count as none, the same as after a reset.
      return {}
    }
  }

  const writeEmails = (emails: Record<string, StoredProfile>) => storage.setItem(EMAILS_KEY, JSON.stringify(emails))

  /** Passwords, PINs and the Not set up book (demoLogins.ts), with the Staff page's credential writes. */
  // Own work email change (Phase 34): the address and its 24-hour hold, as public.email_change_confirm stores them.
  const setOwnEmail = (staffId: string, email: string) => {
    const emails = readEmails()
    writeEmails({ ...emails, [staffId]: { ...emails[staffId], workEmail: email } })
  }
  const creds = createDemoLogins({ storage, setupKey: SETUP_KEY, now, read, write, withLog, actor, readEmails, setOwnEmail })
  const { logins } = creds

  function actor(state: AppState, staffId: string): Staff {
    const staff = state.staff.find((s) => s.id === staffId)
    if (!staff) throw new Error(`Unknown staff member: ${staffId}`)
    // Same as caller() in the database: a turned-off login can't write anything.
    if (!staff.active) throw new Error('This login is turned off. Ask Tracy or RJ.')
    return staff
  }

  /** The log as `staffId` may read it: without an admin's actions unless they are the admin (seenBy, as task_log's rules). */
  const logFor = (state: AppState, staffId: string | undefined) => seenBy(state.log, state.staff, state.staff.find((s) => s.id === staffId))

  /** The same for any staff id, as car_notes_for names people: the admin is Office to everyone else. */
  const nameFor = (state: AppState, staffId: string) => {
    const viewer = state.staff.find((s) => s.id === staffId)
    return (id: string) => staffName(state.staff, id, 'Someone', viewer)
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
    // Hiding a groomer or mechanic, or changing their role, sends their queued jobs to Any groomer or Any mechanic
    // (same as the database: the job keeps its queue).
    const leaves = !!target && isWorker(target) && target.active && (next.role !== target.role || !next.active)
    return write(leaves ? sendToAny(changed, staffId, target.id, `${target.name} is no longer on the board`, null) : changed)
  }

  const withRole = (draft: StaffDraft) => ({ name: draft.name.trim(), role: draft.role, rank: rankForRole(draft.role) })
  /** The department someone is added with (add_staff): a mechanic's is Service; managers, the GM and the admin have none. */
  const teamFor = (role: Staff['role'], team: Staff['team']): Staff['team'] =>
    role === 'groomer' || role === 'sales' || role === 'team_manager' || role === 'mechanic' ? addedTeam(role, team) : null

  function allow(ok: boolean): void {
    if (!ok) throw new Error('You are not allowed to do that.')
  }

  function withLog(
    state: AppState,
    staffId: string,
    action: LogEntry['action'],
    ids: { taskId?: string | null; rego?: string | null; note?: string | null; targetId?: string | null; layout?: LogEntry['layout']; at?: string },
  ): AppState {
    const entry: LogEntry = { at: ids.at ?? now().toISOString(), staffId, action, taskId: ids.taskId ?? null, rego: ids.rego ?? null, note: ids.note ?? null, ...(ids.targetId ? { targetId: ids.targetId } : {}), ...(ids.layout ? { layout: ids.layout } : {}) }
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

  /** The job someone has on the go is paused when they start another (Phase 38); logged before the start, as private.pause_current. */
  function withPaused(state: AppState, staffId: string): AppState {
    const current = jobOnTheGo(state.tasks, staffId)
    return current ? withLog(state, staffId, 'paused', { taskId: current.id, rego: current.rego }) : state
  }

  interface PanelRow {
    rego: string
    note: CarPanelNote
    photos: { path: string; by: string; at: string }[]
  }

  /** Every car's panel as `staffId` may see it, newest first: the same rows as private.car_panel (Phase 38). */
  function panelRows(state: AppState, staffId: string): PanelRow[] {
    const name = nameFor(state, staffId)
    const row = (rego: string, by: string, note: Pick<CarPanelNote, 'source' | 'id' | 'jobId' | 'jobType' | 'body' | 'at'>, pics: PanelRow['photos'] = []): PanelRow => ({
      rego,
      note: { ...note, authorName: name(by), mine: by === staffId, photoPaths: pics.map((p) => p.path), photoAddedBy: pics.map((p) => name(p.by)) },
      photos: pics,
    })
    const rows = [
      ...readCarNotes().map((n) => row(n.rego, n.staffId, { source: 'car', id: n.id, jobId: null, jobType: null, body: n.body, at: n.at }, notePhotos.get(n.id))),
      ...state.tasks.flatMap((t) => {
        const pics = state.photos.filter((p) => p.taskId === t.id).map((p) => ({ path: p.path, by: p.uploadedBy, at: p.uploadedAt }))
        if (t.status !== 'done' || !t.rego || (!t.finishNote && !pics.length)) return []
        return [row(t.rego, t.assignedTo!, { source: 'finish', id: t.id, jobId: t.id, jobType: t.type, body: t.finishNote, at: t.finishedAt! }, pics)]
      }),
      ...state.handovers.flatMap((h) => {
        const t = state.tasks.find((x) => x.id === h.taskId)
        return h.note && t?.rego ? [row(t.rego, h.byId, { source: 'handover', id: `${h.taskId}-${h.at}`, jobId: t.id, jobType: t.type, body: h.note, at: h.at })] : []
      }),
    ]
    return rows.sort((a, b) => b.note.at.localeCompare(a.note.at) || a.note.source.localeCompare(b.note.source) || a.note.id.localeCompare(b.note.id))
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
   * Anonymous items reach a reader at once (Phase 33, as in feedback_items).
   */
  function feedbackFor(me: Staff, onlyMine: boolean): FeedbackItem[] {
    const state = read()
    // Feedback keeps "Karlos (KP)" for everyone, as the feedback functions do: staff write to KP there on purpose (Phase 26).
    const name = (id: string) => displayName(state.staff.find((s) => s.id === id) ?? { name: 'Someone', role: 'sales' }, { role: 'admin' })
    const visible = readFeedbackBook().items.filter(
      (f) => f.staffId === me.id || (readsFeedback(me) && !onlyMine),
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
    if (other) throw new Error(`Slot ${car.slot} is taken by ${carLabel(other)}.`)
  }

  /** A car on the board by key, or the database's refusal: unknown, or picked up. */
  function boardCar(state: AppState, key: string): Car {
    const k = key.trim().toUpperCase()
    const car = state.cars.find((c) => c.rego === k)
    if (car) return car
    const gone = state.goneCars.find((c) => c.rego === k)
    throw new Error(gone ? `${carLabel(gone)} has been picked up.` : `Unknown car: ${k}`)
  }

  /** A job's new car status, written and logged (private.set_job_status): only for a car on the board whose status changes. */
  function withStatus(state: AppState, staffId: string, rego: string | null, status: CarStatus | null, at: string): AppState {
    if (!rego || !status) return state
    const cars = state.cars.map((c) => (c.rego === rego ? { ...c, status, changedAt: at } : c))
    return withLog({ ...state, cars }, staffId, 'car_status', { rego, at })
  }

  /** A car with any job waiting can't be picked up or removed (private.keep_job_cars). */
  function checkNoJobs(state: AppState, car: Car): void {
    if (hasOpenJob(state.tasks, car.rego)) throw new Error(`${carLabel(car)} still has a job waiting. Finish or remove it first.`)
  }

  /** The checks add_car and edit_car share, in the database's order after the key: body type and colour. */
  function checkCarFields(state: AppState, d: CarDraft): void {
    if (d.bodyType != null && !isBodyType(d.bodyType)) throw new Error('Pick a body type from the list.')
    if (!state.colours.some((c) => c.name === d.colour)) throw new Error('Pick a colour from the list.')
  }

  /** Stock numbers are one per car, picked up ones included (cars_stock_no_key). */
  function checkStockFree(state: AppState, own: string[], stock: string | null): void {
    if (stock && [...state.cars, ...state.goneCars].some((c) => !own.includes(c.rego) && c.stockNo === stock)) throw new Error(keyTaken(false))
  }

  /** add_car and edit_car: a rego is never another car's stock number, nor a stock number another registered car's rego. */
  function checkRegoStockClash(state: AppState, ownRego: string, key: string, stock: string | null): void {
    const all = [...state.cars, ...state.goneCars].filter((c) => c.rego !== ownRego)
    if (all.some((c) => c.stockNo === key)) throw new Error("That rego is another car's stock number.")
    if (stock && all.some((c) => c.rego === stock && c.registered !== false)) throw new Error("That stock number is another car's rego.")
  }

  const blankMake = (d: CarDraft) => {
    if (!d.make.trim()) throw new Error('Type the make and model.')
  }

  const readAdded = (): Record<string, string> => {
    try {
      return (JSON.parse(storage.getItem(ADDED_KEY) ?? '{}') as Record<string, string>) ?? {}
    } catch {
      // Deliberate: unreadable demo data counts as none, so every row of the key moves (the same as after a reset).
      return {}
    }
  }
  const writeAdded = (added: Record<string, string>) => storage.setItem(ADDED_KEY, JSON.stringify(added))
  const readPrefs = (): Record<string, string[]> => {
    try {
      return (JSON.parse(storage.getItem(PREFS_KEY) ?? '{}') as Record<string, string[]>) ?? {}
    } catch {
      // Deliberate: unreadable demo columns count as none (every column).
      return {}
    }
  }

  return {
    async load() {
      return read()
    },

    async createTask(staffId, draft, choice) {
      const state = read()
      allow(can(actor(state, staffId), 'createTask'))
      if (draft.type === 'Customer pickup prep') throw new Error('Customer pickup prep is now a Groom job. Reload the app.')
      if (!(TASK_TYPES as readonly string[]).includes(draft.type)) throw new Error('Move jobs are now Move car. Reload the app.')
      if (draft.scheduledFor) checkBookedDay(draft.scheduledFor, now())
      const rego = draft.rego?.trim().toUpperCase() || null
      const fields = cleanJobFields(draft.type, rego, draft, state.yards)
      const task: Task = {
        id: `t-${now().getTime().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
        type: draft.type,
        rego,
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
        ...fields,
        statusBefore: null,
        senderTeam: actor(state, staffId).team ?? null,
      }
      const placed = placeRequest(state.tasks, state.staff, task, choice, now())
      if (placed.outcome === 'self') return { state: write(withLog(state, staffId, 'sorted_myself', { taskId: null, rego })), taskId: null }
      // The same checks as create_task: the car (and the car to bring back), then what sending does to its status.
      const car = checkJobCar(state.tasks, state.cars, state.goneCars, task.type, rego, null)
      checkJobCar(state.tasks, state.cars, state.goneCars, 'Move car', fields.backRego, null)
      const statusBefore = statusBeforeOnSend(task.type, car, state.tasks)
      const tasks = placed.tasks.map((t) => (t.id === task.id ? { ...t, statusBefore } : t))
      const at = now().toISOString()
      const created = withLog({ ...state, tasks }, staffId, 'created', { taskId: task.id, rego, at })
      return { state: write(withStatus(created, staffId, car?.rego ?? null, statusOnSend(task.type, car), at)), taskId: task.id }
    },

    async startTask(staffId, taskId) {
      const state = read()
      allow(can(actor(state, staffId), 'startTask'))
      const tasks = startTask(state.tasks, staffId, taskId, now())
      const task = findTask(state, taskId)
      const paused = withPaused(state, staffId)
      const started = { ...paused, tasks }
      return write(task.pausedAt ? withLog(started, staffId, 'resumed', { taskId, rego: task.rego }) : withLog(started, staffId, 'started', { taskId }))
    },

    async claimTask(staffId, taskId) {
      const state = read()
      allow(can(actor(state, staffId), 'claimTask'))
      const tasks = claimTask(state.tasks, state.staff, staffId, taskId, now())
      return write(withLog({ ...withPaused(state, staffId), tasks }, staffId, 'claimed', { taskId, rego: findTask(state, taskId).rego }))
    },

    async releaseTask(staffId, taskId, to) {
      const state = read()
      allow(canRelease(actor(state, staffId)))
      const tasks = releaseTask(state.tasks, state.staff, taskId, to)
      return write(withLog({ ...state, tasks }, staffId, 'released', { taskId, rego: findTask(state, taskId).rego }))
    },

    async handOverTask(staffId, taskId, to, note) {
      const state = read()
      const me = actor(state, staffId)
      const task = findTask(state, taskId)
      allow(canRelease(me) || task.assignedTo === me.id)
      const { tasks, handover } = handOver(state.tasks, state.staff, staffId, taskId, to, note, now())
      return write(withLog({ ...state, tasks, handovers: [...state.handovers, handover] }, staffId, 'handed_over', { taskId, rego: task.rego, targetId: to }))
    },

    async finishTask(staffId, taskId, details) {
      const state = read()
      allow(can(actor(state, staffId), 'finishTask'))
      if (details?.fuel != null && details.fuel !== 'half' && details.fuel !== 'full') throw new Error('Pick Half or Full.')
      const done = finishTask(state.tasks, staffId, taskId, now(), details)
      // Fill tank (or Groom with Fill the tank too): the job says what the tank was filled to.
      const tasks = afterFinishStatusBefore(
        done.map((t) => (t.id === taskId && t.fuel ? { ...t, fuel: details?.fuel ?? t.fuel } : t)),
        done.find((t) => t.id === taskId)!,
      )
      // One time for every row, as finish_task's transaction: that is how a finished job is seen to have made the car Ready.
      const at = now().toISOString()
      const finished = withLog({ ...state, tasks }, staffId, 'finished', { taskId, at })
      const task = findTask(finished, taskId)
      // Move car (same as private.move_on_finish): both cars unparked first, so two cars can swap bays, then each one placed.
      const moves = moveTargets(task, state.cars, state.yards, details?.slot ?? null, details?.backSlot ?? null)
      if (moves.length) {
        const moving = new Set(moves.map((m) => m.rego))
        let next: AppState = { ...finished, cars: finished.cars.map((c) => (moving.has(c.rego) ? { ...c, yardId: null, slot: null } : c)) }
        for (const m of moves) {
          const car = boardCar(next, m.rego)
          const placed: Car = { ...car, yardId: m.yardId, slot: m.slot, awayNote: m.awayNote, changedAt: at }
          checkParking(next, placed)
          next = { ...next, cars: next.cars.map((c) => (c.rego === m.rego ? placed : c)) }
          next = withLog(next, staffId, 'car_moved', { rego: m.rego, note: (m.awayNote ?? carPlace(placed, state.yards, state.slots)).slice(0, 200), at })
        }
        return write(next)
      }
      const car = state.cars.find((c) => c.rego === task.rego)
      // The final groom of a sold car leaves nothing for taking Sold off to bring back (Phase 38).
      const groomed = task.type === 'Groom car' && !task.flagged
      const cars = groomed ? finished.cars.map((c) => (c.rego === task.rego ? { ...c, soldFrom: null } : c)) : finished.cars
      return write(withStatus({ ...finished, cars }, staffId, task.rego, statusOnFinish(task, car, finished.tasks), at))
    },

    async cancelTask(staffId, taskId) {
      const state = read()
      allow(canCancel(actor(state, staffId), findTask(state, taskId)))
      const at = now().toISOString()
      const cancelled = withLog({ ...state, tasks: cancelTask(state.tasks, taskId) }, staffId, 'cancelled', { taskId, at })
      // A Groom or Service job puts the car's status back (cancel_task): an open Service job wins, then an open Groom job.
      const task = findTask(cancelled, taskId)
      const car = state.cars.find((c) => c.rego === task.rego)
      return write(withStatus(cancelled, staffId, task.rego, statusOnCancel(task, car, cancelled.tasks), at))
    },

    async updateTask(staffId, taskId, changes, expectedEditedAt) {
      const state = read()
      allow(canEdit(actor(state, staffId), findTask(state, taskId)))
      // Tidied the same way as update_task in the database.
      const day = changes.scheduledFor
      if (day !== null && day !== findTask(state, taskId).scheduledFor) checkBookedDay(day, now())
      const old = findTask(state, taskId)
      const rego = changes.rego?.trim().toUpperCase() || null
      // Phase 36's fields: left out (the old screens), the job keeps its own, as the 9-argument update_task does.
      const setsJob = (['team', 'fuel', 'moveToYard', 'moveToPlace', 'backRego', 'backToYard', 'backToPlace'] as const).some((k) => changes[k] !== undefined)
      const fields = cleanJobFields(old.type, rego, { ...(setsJob ? changes : old), details: changes.details }, state.yards)
      if ((old.type === 'Groom car' || old.type === 'Service') && rego !== old.rego) throw new Error('A Groom or Service job keeps its car. Cancel it and send a new one.')
      checkJobCar(state.tasks, state.cars, state.goneCars, old.type, rego, taskId)
      if (fields.backRego !== (old.backRego ?? null)) checkJobCar(state.tasks, state.cars, state.goneCars, 'Move car', fields.backRego, taskId)
      const tidy = { ...changes, ...fields, rego }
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

    async addCar(staffId, draft) {
      const state = read()
      const me = actor(state, staffId)
      allow(can(me, 'editCars'))
      const k = carKey(draft.registered, draft.rego, draft.stockNo)
      if ('problem' in k) throw new Error(k.problem)
      blankMake(draft)
      if (!draft.newOrUsed) throw new Error('Pick New or Used.')
      const status = draft.status ?? 'needs_groom'
      if (status !== 'needs_groom' && status !== 'ready') throw new Error('A new car starts as Needs groom or Ready.')
      checkCarFields(state, draft)
      checkParking(state, { rego: k.key, yardId: draft.yardId, slot: draft.slot } as Car)
      if (state.cars.some((c) => c.rego === k.key)) throw new Error(keyTaken(draft.registered))
      const gone = state.goneCars.find((c) => c.rego === k.key)
      if (gone && !canBringBack(gone, draft)) throw new Error(keyTaken(draft.registered))
      checkStockFree(state, [k.key], k.stock)
      checkRegoStockClash(state, k.key, k.key, k.stock)
      const at = now().toISOString()
      const fields = { make: draft.make.trim(), colour: draft.colour, bodyType: draft.bodyType ?? null, yardId: draft.yardId, slot: draft.slot, status, newOrUsed: draft.newOrUsed, stockNo: k.stock, registered: draft.registered, pickedUpAt: null, changedAt: at, ...(draft.yardId ? { awayNote: null } : {}) }
      // A car brought back keeps its history and notes. Someone who may set flags brings it back fresh; anyone else (a groomer) can
      // undo a mistaken Picked up but never un-sell it, so it comes back still Sold with its date.
      const back: Car | null = gone ? { ...gone, ...fields, ...(canSetCarFlag(me) ? { soldAt: null, unavailable: false, soldFrom: null } : {}) } : null
      const car: Car = back ?? { rego: k.key, ...fields, soldAt: null, unavailable: false }
      if (!gone) writeAdded({ ...readAdded(), [k.key]: at })
      const next = { ...state, cars: [...state.cars, car], goneCars: state.goneCars.filter((c) => c.rego !== k.key) }
      return write(withLog(next, staffId, 'car_saved', { rego: k.key, at }))
    },

    async editCar(staffId, key, given) {
      const state = read()
      const me = actor(state, staffId)
      allow(can(me, 'editCars'))
      blankMake(given)
      const car = boardCar(state, key)
      const draft = given.samePlace ? { ...given, yardId: car.yardId, slot: car.slot } : given
      const registering = car.registered === false && draft.registered
      let k: ReturnType<typeof carKey>
      if (car.registered !== false) {
        if (!draft.registered) throw new Error('A car with a rego stays registered.')
        k = carKey(true, draft.rego, draft.stockNo)
        if (!('problem' in k) && k.key !== car.rego) throw new Error("A car's rego can't be changed.")
      } else if (draft.registered) {
        k = carKey(true, draft.rego, draft.stockNo)
      } else {
        k = carKey(false, null, draft.stockNo)
        if (!('problem' in k) && k.key !== car.rego) throw new Error('Register the car before changing its stock number.')
      }
      if ('problem' in k) throw new Error(k.problem)
      // Registering with the stock number as the rego keeps the key, so the stock number can't change with it.
      if (registering && k.key === car.rego && k.stock !== car.stockNo) throw new Error('The rego is the same as the stock number, so keep the stock number.')
      checkCarFields(state, draft)
      checkParking(state, { rego: car.rego, yardId: draft.yardId, slot: draft.slot } as Car)
      const renamed = k.key !== car.rego
      if (renamed && [...state.cars, ...state.goneCars].some((c) => c.rego === k.key)) throw new Error(keyTaken(true))
      checkStockFree(state, [k.key, car.rego], k.stock)
      checkRegoStockClash(state, car.rego, k.key, k.stock)
      const at = now().toISOString()
      const moved = draft.yardId !== null && (car.yardId !== draft.yardId || car.slot !== draft.slot)
      const edited: Car = { ...car, rego: k.key, registered: car.registered !== false || draft.registered, stockNo: k.stock, newOrUsed: draft.newOrUsed ?? car.newOrUsed ?? null, make: draft.make.trim(), colour: draft.colour, bodyType: draft.bodyType ?? null, yardId: draft.yardId, slot: draft.slot, changedAt: at, awayNote: draft.yardId ? null : (car.awayNote ?? null) }
      let next: AppState = { ...state, cars: state.cars.map((c) => (c === car ? edited : c)) }
      if (renamed) {
        const since0 = readAdded()[car.rego] ?? ''
        const clash = renameClashProblem(state.tasks, car.rego, k.key, since0)
        if (clash) throw new Error(clash)
        // Only this car's own rows move: those since it was last added under the old key, not an earlier car's that used it.
        const added = readAdded()
        const since = added[car.rego] ?? ''
        const notes = readCarNotes()
        writeCarNotes(notes.map((n) => (n.rego === car.rego && n.at >= since ? { ...n, rego: k.key } : n)))
        const rest = { ...added, [k.key]: since }
        delete rest[car.rego]
        writeAdded(rest)
        next = { ...next, tasks: next.tasks.map((t) => (t.createdAt < since ? t : { ...t, rego: t.rego === car.rego ? k.key : t.rego, backRego: t.backRego === car.rego ? k.key : t.backRego })), log: next.log.map((e) => (e.rego === car.rego && e.at >= since ? { ...e, rego: k.key } : e)) }
      }
      // Registering is logged with the old stock number; a registration that keeps the key is also a save, as the database logs it.
      if (registering) next = withLog(next, staffId, 'car_registered', { rego: k.key, note: car.rego, at })
      if (!renamed || moved) {
        const note = moved ? carPlace(edited, state.yards, state.slots).slice(0, 200) : null
        next = withLog(next, staffId, moved ? 'car_moved' : 'car_saved', { rego: k.key, note, at })
      }
      return write(next)
    },

    async moveCar(staffId, rego, from, to) {
      const state = read()
      allow(can(actor(state, staffId), 'editCars'))
      const car = boardCar(state, rego)
      if (car.yardId !== from.yardId || car.slot !== from.slot) throw new Error(`${carLabel(car)} has moved since. Look again.`)
      if (car.yardId === to.yardId && car.slot === to.slot) return state
      const at = now().toISOString()
      const moved: Car = { ...car, yardId: to.yardId, slot: to.slot, changedAt: at, awayNote: to.yardId ? null : (car.awayNote ?? null) }
      checkParking(state, moved)
      const cars = state.cars.map((c) => (c === car ? moved : c))
      const note = to.yardId ? carPlace(moved, state.yards, state.slots).slice(0, 200) : null
      return write(withLog({ ...state, cars }, staffId, to.yardId ? 'car_moved' : 'car_saved', { rego: car.rego, note, at }))
    },

    async setCarFlag(staffId, rego, flag, on) {
      const state = read()
      if (!canSetCarFlag(actor(state, staffId))) throw new Error('Only sales and managers can change Sold or Unavailable.')
      if (flag !== 'sold' && flag !== 'unavailable') throw new Error('Pick Sold or Unavailable.')
      const car = boardCar(state, rego)
      const at = now().toISOString()
      const isOn = flag === 'sold' ? !!car.soldAt : !!car.unavailable
      if (isOn === on) return state
      if (flag === 'sold') {
        const { tasks, status, soldFrom } = soldChange(state.tasks, car, on)
        const cars = state.cars.map((c) => (c === car ? { ...c, soldAt: on ? at : null, soldFrom, changedAt: at } : c))
        const next = withStatus({ ...state, tasks, cars }, staffId, car.rego, status === car.status ? null : status, at)
        return write(withLog(next, staffId, 'car_flag', { rego: car.rego, note: on ? 'Sold' : 'Not sold', at }))
      }
      const cars = state.cars.map((c) => (c === car ? { ...c, unavailable: on, changedAt: at } : c))
      return write(withLog({ ...state, cars }, staffId, 'car_flag', { rego: car.rego, note: on ? 'Unavailable' : 'Available', at }))
    },

    async markSold(staffId, rego, sendGroom, doneBy) {
      const before = read()
      if (!canSetCarFlag(actor(before, staffId))) throw new Error('Only sales and managers can change Sold or Unavailable.')
      const car = boardCar(before, rego)
      if (car.soldAt) throw new Error(`${carLabel(car)} is already sold.`)
      const sold = await this.setCarFlag(staffId, car.rego, 'sold', true)
      if (!sendGroom || sold.tasks.some((t) => t.rego === car.rego && t.type === 'Groom car' && (t.status === 'queued' || t.status === 'in_progress'))) return { state: sold, taskId: null }
      try {
        return await this.createTask(staffId, { type: 'Groom car', details: '', rego: car.rego, priority: null, startBy: null, doneBy, assignedTo: null, scheduledFor: null })
      } catch (e) {
        // Both or neither, as one transaction.
        write(before)
        throw e
      }
    },

    async markAlreadyGroomed(staffId, rego) {
      const state = read()
      if (!canMarkGroomed(actor(state, staffId))) throw new Error('Only managers can say a car is already groomed.')
      const car = boardCar(state, rego)
      if (state.tasks.some((t) => t.rego === car.rego && t.type === 'Groom car' && (t.status === 'queued' || t.status === 'in_progress'))) throw new Error(`${carLabel(car)} already has a Groom job waiting.`)
      if (car.status !== 'needs_groom') throw new Error(`${carLabel(car)} does not need a groom.`)
      const at = now().toISOString()
      const cars = state.cars.map((c): Car => (c === car ? { ...c, status: 'ready', soldFrom: null, changedAt: at } : c))
      return write(withLog({ ...state, cars }, staffId, 'already_groomed', { rego: car.rego, at }))
    },

    async markPickedUp(staffId, rego) {
      const state = read()
      allow(can(actor(state, staffId), 'editCars'))
      const car = boardCar(state, rego)
      if (!car.soldAt) throw new Error('Only a sold car can be picked up.')
      checkNoJobs(state, car)
      const at = now().toISOString()
      const gone: Car = { ...car, pickedUpAt: at, yardId: null, slot: null, soldFrom: null, changedAt: at }
      const next = { ...state, cars: state.cars.filter((c) => c !== car), goneCars: [...state.goneCars, gone] }
      return write(withLog(next, staffId, 'car_picked_up', { rego: car.rego, at }))
    },

    async removeCar(staffId, rego) {
      const state = read()
      const me = actor(state, staffId)
      allow(can(me, 'editCars'))
      const car = boardCar(state, rego)
      if (car.soldAt) throw new Error(`${carLabel(car)} is sold. Mark it picked up instead.`)
      // Adding it again would clear the flag, so only those who may clear it remove the car.
      if (car.unavailable && !canSetCarFlag(me)) throw new Error(`${carLabel(car)} is unavailable. Ask sales or a manager to remove it.`)
      checkNoJobs(state, car)
      const cars = state.cars.filter((c) => c !== car)
      return write(withLog({ ...state, cars }, staffId, 'car_removed', { rego: car.rego }))
    },

    async addColour(staffId, name, paint) {
      const state = read()
      allow(can(actor(state, staffId), 'editCars'))
      const clean = cleanColourName(name)
      if (!clean) throw new Error(COLOUR_NAME_WORDS)
      const same = state.colours.find((c) => c.name.toLowerCase() === clean.toLowerCase())
      if (same) return { state, name: same.name }
      const day = now().getTime() - 24 * 60 * 60 * 1000
      const added = state.log.filter((e) => e.action === 'colour_added')
      if (added.filter((e) => e.staffId === staffId && new Date(e.at).getTime() > day).length >= COLOURS_PER_DAY) throw new Error(COLOURS_TODAY_WORDS)
      if (added.length >= ADDED_COLOURS_MAX) throw new Error(COLOUR_LIST_FULL_WORDS)
      if (!Object.keys(PAINT).includes(paint)) throw new Error(PICK_PAINT_WORDS)
      const colour: Colour = { name: clean, paint }
      return { state: write(withLog({ ...state, colours: [...state.colours, colour] }, staffId, 'colour_added', { note: clean })), name: clean }
    },

    async carColumns(staffId) {
      actor(read(), staffId)
      return readPrefs()[staffId] ?? null
    },

    async setCarColumns(staffId, columns) {
      actor(read(), staffId)
      refuse(columnsProblem(columns))
      storage.setItem(PREFS_KEY, JSON.stringify({ ...readPrefs(), [staffId]: columns }))
    },

    async carNotesLatest(staffId) {
      const state = read()
      actor(state, staffId)
      const keys = new Set([...state.cars, ...state.goneCars].map((c) => c.rego))
      const newest = new Map<string, StoredCarNote>()
      for (const n of readCarNotes()) {
        const top = newest.get(n.rego)
        if (keys.has(n.rego) && (!top || n.at > top.at || (n.at === top.at && n.id > top.id))) newest.set(n.rego, n)
      }
      return [...newest.values()].map((n) => ({ rego: n.rego, body: n.body, at: n.at }))
    },

    async saveYardLayout(staffId, layout) {
      const state = read()
      allow(canEditYards(actor(state, staffId)))
      if (!state.yards.some((y) => y.id === layout.yardId)) throw new Error(`Unknown yard: ${layout.yardId}`)
      const problem = layoutProblem(layout, state.cars)
      if (problem) throw new Error(problem)
      const saved = state.yards.find((y) => y.id === layout.yardId)!.version ?? 0
      if (layout.version !== undefined && layout.version !== saved) throw new Error('Someone else saved this yard after you opened it. Look again, or save yours anyway.')
      // An id another yard's block has is refused, as the database does.
      if (state.blocks.some((b) => b.yardId !== layout.yardId && layout.blocks.some((n) => n.id === b.id))) throw new Error('That layout is not valid.')
      const others = <T extends { yardId: string }>(rows: T[]) => rows.filter((r) => r.yardId !== layout.yardId)
      // Every row is stamped with this yard, so a layout can never write into another yard.
      const next: AppState = {
        ...state,
        yards: state.yards.map((y) => (y.id === layout.yardId ? { ...y, name: layout.name.trim() } : y)),
        sections: [...others(state.sections), ...layout.sections.map((s) => ({ ...s, yardId: layout.yardId }))],
        // Names saved as the database saves them (cleanBayName); a blank one is no name.
        slots: [...others(state.slots), ...layout.slots.map(({ name, ...s }) => {
          const clean = cleanBayName(name)
          return { ...s, yardId: layout.yardId, ...(clean ? { name: clean } : {}) }
        })],
        blocks: [...others(state.blocks), ...layout.blocks.map(({ name, ...b }) => {
          const clean = cleanBayName(name)
          return { ...b, yardId: layout.yardId, ...(clean ? { name: clean } : {}) }
        })],
      }
      // Every save is logged, as save_yard_layout does; one that changed something keeps the yard before and after.
      const before = layoutSnapshot(layoutOf(state, layout.yardId))
      const after = layoutSnapshot(layoutOf(next, layout.yardId))
      if (sameSnapshot(before, after)) return write(withLog(next, staffId, 'yard_edited', {}))
      const newer = { ...next, yards: next.yards.map((y) => (y.id === layout.yardId ? { ...y, version: saved + 1 } : y)) }
      return write(keepNewestLayouts(withLog(newer, staffId, 'yard_edited', { layout: { yardId: layout.yardId, before, after } }), layout.yardId))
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
      // As add_staff: the staff rules first, then a department manager adds into their own department only.
      const me = actor(read(), staffId)
      refuse(staffChangeProblem(me, null, { role: draft.role, active: true }, read()))
      refuse(addDepartmentProblem(me, draft.team, draft.role))
      refuse(teamProblem(draft.role, addedTeam(draft.role, draft.team)))
      const person: Staff = { id: crypto.randomUUID(), ...withRole(draft), shiftStatus: 'on_shift', active: true, team: teamFor(draft.role, draft.team) }
      const state = changeStaff(staffId, null, person, 'staff_added')
      const emails = readEmails()
      writeEmails({ ...emails, [person.id]: { ...emails[person.id], workEmail: email } })
      creds.addNotSetUp(person.id)
      return { state, notice: null }
    },

    async updateStaff(staffId, targetId, draft) {
      refuse(staffNameProblem(draft.name))
      const target = findStaff(read(), targetId)
      const team = teamAfterRoleChange(target, draft.role)
      // As update_staff: a rename keeps the role and department; a role change needs a department that fits (a department manager needs one).
      if (draft.role !== target.role) refuse(teamProblem(draft.role, team))
      return changeStaff(staffId, target, { ...target, ...withRole(draft), team }, 'staff_changed')
    },

    async setStaffTeam(staffId, targetId, team) {
      const state = read()
      const target = findStaff(state, targetId)
      refuse(setTeamProblem(actor(state, staffId), target, team, state))
      return write(withLog({ ...state, staff: state.staff.map((s) => (s.id === targetId ? { ...s, team } : s)) }, staffId, 'staff_changed', {}))
    },

    async setStaffActive(staffId, targetId, active) {
      const target = findStaff(read(), targetId)
      const next = changeStaff(staffId, target, { ...target, active }, 'staff_changed')
      if (!active) creds.voidTemp(targetId)
      return next
    },

    async clearPin(staffId, targetId) {
      return creds.clearPin(staffId, targetId)
    },

    async unlockSignIn(staffId, targetId) {
      return creds.unlockSignIn(staffId, targetId)
    },

    async removePassword(staffId, targetId) {
      return creds.removePassword(staffId, targetId)
    },

    async makeTempPassword(staffId, targetId, kind) {
      return creds.makeTempPassword(staffId, targetId, kind)
    },

    async notSetUp(staffId) {
      return creds.notSetUp(staffId)
    },

    async mySignInWays(staffId) {
      return creds.mySignInWays(staffId)
    },

    async loadHistory(query, page, staffId) {
      const state = read()
      const rows = historyRows(state.tasks, logFor(state, staffId), state.log).filter((r) => matchesHistory(r, query))
      const start = page * HISTORY_PAGE
      return { rows: rows.slice(start, start + HISTORY_PAGE), more: rows.length > start + HISTORY_PAGE }
    },

    // Every role reads every entry, the admin's too, named as the reader may see it ("Office"), as yard_layout_history does.
    // An entry's id is its place in the log, which only grows.
    async layoutHistory(staffId, before) {
      const state = read()
      actor(state, staffId)
      const name = nameFor(state, staffId)
      const all = state.log
        .flatMap((e, i): LayoutChange[] => (e.layout ? [{ id: i + 1, at: e.at, who: name(e.staffId), yardId: e.layout.yardId, before: e.layout.before, after: e.layout.after }] : []))
        .reverse()
      const older = before === undefined ? all : all.filter((c) => c.id < before)
      return { rows: older.slice(0, LAYOUT_HISTORY_PAGE), more: older.length > LAYOUT_HISTORY_PAGE }
    },

    async carStatusLog(rego, staffId) {
      return logFor(read(), staffId)
        .filter((e) => CAR_ACTIONS.includes(e.action) && e.rego === rego)
        .reverse()
    },

    // Work emails sit under their own key, like the staff_emails table, and are read with the same rule as its
    // row-level security: your own, or everyone's for Tracy and RJ. Sample people have none.
    async myProfile(staffId) {
      return profileOf(readEmails(), staffId, actor(read(), staffId).role)
    },

    async workEmails(staffId) {
      const state = read()
      const me = actor(state, staffId)
      // Tracy, RJ and the admin read every email; a team manager only those of the people they manage (the staff_emails rule).
      const readsEmail = (reader: Staff, id: string) => {
        const target = state.staff.find((s) => s.id === id)
        return canManageStaff(reader) && (reader.role !== 'team_manager' || (!!target && manages(reader, target)))
      }
      const out: Record<string, string> = {}
      for (const [id, p] of Object.entries(readEmails()))
        if (p.workEmail && (id === staffId || readsEmail(me, id))) out[id] = p.workEmail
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
      // As set_work_email: without a PIN, their work email is their only way in.
      if (!clean && emails[targetId]?.workEmail && !isAdmin(target) && !creds.hasPin(targetId))
        throw new Error(`${target.name} signs in with this email. Give them a new one, don't clear it.`)
      if (clean && Object.entries(emails).some(([id, p]) => id !== targetId && p.workEmail === clean))
        throw new Error('Someone else already has that email.')
      writeEmails({ ...emails, [targetId]: { ...emails[targetId], workEmail: clean } })
      return write(withLog(state, staffId, 'staff_changed', {}))
    },

    async setEmailReadyAlerts(staffId, on) {
      const me = actor(read(), staffId)
      const emails = readEmails()
      writeEmails({ ...emails, [staffId]: { ...emails[staffId], emailReadyAlerts: on } })
      return profileOf(readEmails(), staffId, me.role)
    },

    // Same rules and words as set_alert_setting in the database.
    async setAlertSetting(staffId, setting, on) {
      const me = actor(read(), staffId)
      if (!(ALERT_SETTINGS as readonly string[]).includes(setting)) throw new Error('Unknown alert setting.')
      if (isAdmin(me) && setting.startsWith('email_')) throw new Error('The admin login has no email alerts.')
      const emails = readEmails()
      writeEmails({ ...emails, [staffId]: { ...emails[staffId], alerts: { ...emails[staffId]?.alerts, [setting]: on } } })
      return profileOf(readEmails(), staffId, me.role)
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

    async departmentReport(staffId, from, to) {
      const state = read()
      allow(can(actor(state, staffId), 'viewReports'))
      refuse(departmentRangeProblem(from, to))
      return departmentReport(state.tasks, state.staff, from, to)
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
      if (!STATUSES.includes(status)) throw new Error('Pick Received, Reviewed or Fixed.')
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

    // Car notes: the same rules and words as the car note functions in the database.
    async carNotesFor(staffId, rego) {
      const state = read()
      actor(state, staffId)
      const key = rego.trim().toUpperCase()
      return readCarNotes()
        .filter((n) => n.rego === key)
        .sort((a, b) => b.at.localeCompare(a.at) || a.id.localeCompare(b.id))
        .map((n): CarNote => {
          const name = nameFor(state, staffId)
          const photos = notePhotos.get(n.id) ?? []
          return { id: n.id, body: n.body, authorName: name(n.staffId), createdAt: n.at, mine: n.staffId === staffId, photoPaths: photos.map((p) => p.path), photoAddedBy: photos.map((p) => name(p.by)) }
        })
    },

    async carPanelNotes(staffId, rego) {
      const state = read()
      actor(state, staffId)
      const key = rego.trim().toUpperCase()
      return panelRows(state, staffId).flatMap((r) => (r.rego === key ? [r.note] : []))
    },

    async carPanelLatest(staffId) {
      const state = read()
      actor(state, staffId)
      const rows = panelRows(state, staffId)
      return [...state.cars, ...state.goneCars].flatMap((c): CarLatest[] => {
        const mine = rows.filter((r) => r.rego === c.rego)
        if (!mine.length) return []
        const note = mine.find((r) => r.note.body)?.note
        const photos = mine.flatMap((r) => r.photos.map((p) => ({ ...p, bucket: r.note.source === 'car' ? 'car-note-photos' : 'job-photos' })))
        const photo = photos.sort((a, b) => b.at.localeCompare(a.at) || b.path.localeCompare(a.path))[0]
        return [
          {
            rego: c.rego,
            source: note?.source ?? null,
            jobType: note?.jobType ?? null,
            body: note?.body ?? null,
            authorName: note?.authorName ?? null,
            at: note?.at ?? null,
            photoPath: photo?.path ?? null,
            photoBucket: photo?.bucket ?? null,
            photoCount: photos.length,
          },
        ]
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
      storage.removeItem(PREFS_KEY)
      storage.removeItem(ADDED_KEY)
      creds.clear()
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
