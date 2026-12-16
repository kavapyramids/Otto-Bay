import { FunctionsHttpError, type SupabaseClient } from '@supabase/supabase-js'
import { alertSettings } from '../../supabase/functions/_shared/alertRules.ts'
import type { FeedbackItem } from '../domain/feedback.ts'
import { PICKED_UP_KEEP_DAYS, splitCars } from '../domain/cars.ts'
import { HISTORY_PAGE } from '../domain/history.ts'
import { LAYOUT_HISTORY_PAGE } from '../domain/layoutHistory.ts'
import { cleanFinishNote } from '../domain/queue.ts'
import { rangeStart } from '../domain/reports.ts'
import { COULDNT_REACH, dbErrorWords, SOMETHING_WENT_WRONG, words } from '../lib/words.ts'
import type { Database } from './database.types.ts'
import { toFeedbackItems } from './feedbackRows.ts'
import { addCarArgs, createTaskArgs, editCarArgs, finishTaskArgs, moveCarArgs, saveCarDetailsArgs, saveYardLayoutArgs, updateTaskArgs, toBlock, toCar, toColour, toHandover, toHistoryRow, toLayoutChange, toLog, toCarLatest, toPanelNote, toPhoto, toSection, toSlot, toStaff, toTask, toYard } from './rows.ts'
import { CAR_ACTIONS, TempPasswordLive, type AppState, type DataStore, type MyProfile } from './store.ts'

/** Wait this long after a change before reloading, so a burst of changes (a task plus its log row) is one reload. */
const RELOAD_DELAY_MS = 250
/** Supabase returns at most 1000 rows per request (the project's max rows setting). */
const PAGE_SIZE = 1000
/** Private bucket for job photos (Phase 6). */
const PHOTO_BUCKET = 'job-photos'
/** Private bucket for car-note photos (Phase 16). */
const CAR_NOTE_BUCKET = 'car-note-photos'
/** Signed photo links last an hour; a reload makes new ones. */
const PHOTO_LINK_SECONDS = 3600

type Db = SupabaseClient<Database>
type Args<F extends keyof Database['public']['Functions']> = Database['public']['Functions'][F]['Args']

let channelCount = 0

/** Reads page after page (rows from..to, inclusive) until one comes back short. */
/** The `cars` filter for the board load: not picked up, or picked up within the keep window. */
export const carsLoadFilter = (now: Date): string => `picked_up_at.is.null,picked_up_at.gt.${new Date(now.getTime() - PICKED_UP_KEEP_DAYS * 24 * 60 * 60 * 1000).toISOString()}`

export async function readAllPages<T>(page: (from: number, to: number) => Promise<T[]>, size = PAGE_SIZE): Promise<T[]> {
  const all: T[] = []
  for (let from = 0; ; from += size) {
    const rows = await page(from, from + size - 1)
    all.push(...rows)
    if (rows.length < size) return all
  }
}

/** What the write returned besides the state, so a caller can still use it: the new job's id. */
export interface SavedExtras {
  taskId?: string | null
  /** The colour name add_colour stored. */
  name?: string
}

/** The write worked, but loading the screen afterwards didn't. Not a failed write: don't offer to do it again. */
export class SavedNotRefreshed extends Error {
  saved: SavedExtras
  constructor(saved: SavedExtras = {}, message = "Saved, but the screen didn't refresh. Pull down or wait a moment.") {
    super(message)
    this.saved = saved
  }
}

/** Throws the database's own message ("You are not allowed to do that.", "Rego already exists") when it was written for people; anything else becomes the plain fallback. */
function check<T>({ data, error }: { data: T | null; error: { code?: string; message: string } | null }): T {
  if (error) throw new Error(dbErrorWords(error))
  return data as T
}

/**
 * Like `check`, for a Storage upload. The car-note file guard raises 42501 with written words, but Storage reports it as
 * code AccessDenied (no SQLSTATE), so those words are shown too; Storage's own policy wording ("new row violates...") is not.
 */
function checkUpload<T>(result: { data: T | null; error: { code?: string; message: string } | null }): T {
  const { error } = result
  if (error?.code === 'AccessDenied' && !/row-level security|permission denied/i.test(error.message)) throw new Error(error.message)
  return check(result)
}

/** Edge Function that makes logins and sets PINs with the service-role key (supabase/functions/manage-staff). */
const MANAGE_STAFF = 'manage-staff'

/** The words to show for a refused Edge Function call: its own { error } when it sent one. */
export async function functionError(error: unknown): Promise<string> {
  if (error instanceof FunctionsHttpError) {
    try {
      const body = (await error.context.json()) as { error?: unknown }
      if (typeof body.error === 'string') return body.error
    } catch {
      // Not JSON (e.g. a gateway error page): fall back to the general message below.
    }
  }
  return error instanceof Error && error.name === 'FunctionsFetchError' ? COULDNT_REACH : SOMETHING_WENT_WRONG
}

/**
 * The Supabase version of the data layer. Writes go through the Postgres functions in
 * supabase/migrations (they check roles and the one-job lock); reads are plain selects under row-level security.
 */
export function createSupabaseStore(db: Db): DataStore {
  async function manageStaff(body: Record<string, unknown>): Promise<Record<string, unknown>> {
    const { data, error } = await db.functions.invoke<Record<string, unknown>>(MANAGE_STAFF, { body })
    if (error) throw new Error(await functionError(error))
    return data ?? {}
  }

  async function load(): Promise<AppState> {
    // The log from the start of the longest report range (last 7 days, NZ time), every row of it, oldest first.
    // Older entries are read by the history page, a page at a time.
    const since = rangeStart('last7', new Date()).toISOString()
    const [staff, yards, sections, slots, blocks, cars, colours, tasks, photos, handovers, log] = await Promise.all([
      db.from('staff').select('*'),
      db.from('yards').select('*').order('sort'),
      db.from('sections').select('*').order('prefix'),
      db.from('slots').select('*'),
      // Every page, and a failed read fails the load: a save replaces a yard's blocks, so a short list here would delete the rest.
      readAllPages(async (from, to) => check(await db.from('yard_blocks').select('*').order('id').range(from, to))),
      // Cars on the board, and those picked up in the last 30 days; older picked-up rows stay in the table (splitCars is the safety net).
      db.from('cars').select('*').or(carsLoadFilter(new Date())),
      db.from('colours').select('name, paint').order('name'),
      // ponytail: every task, finished ones too; filter to recent ones if the table grows past a demo's worth.
      db.from('tasks').select('*').order('created_at'),
      db.from('task_photos').select('*').order('uploaded_at'),
      // Only "Part done" and a line on Reports come from these, so a failed read leaves them out rather than failing the board.
      // ponytail: the newest 1000 (the project's max rows); ask for recent ones only if that is ever passed in 30 days.
      db.from('task_handovers').select('*').order('at', { ascending: false }),
      readAllPages(async (from, to) => check(await db.from('task_log').select('*').gte('at', since).order('id').range(from, to))),
    ])
    return {
      staff: check(staff).map(toStaff),
      yards: check(yards).map(toYard),
      sections: check(sections).map(toSection),
      slots: check(slots).map(toSlot),
      blocks: blocks.map(toBlock),
      ...splitCars(check(cars).map(toCar), new Date()),
      colours: check(colours).map(toColour),
      tasks: check(tasks).map(toTask),
      handovers: (handovers.data ?? []).map(toHandover),
      log: log.map(toLog),
      photos: check(photos).map(toPhoto),
    }
  }

  /** The reload after a write that went through: if only this fails, say the save worked. */
  async function refreshed(saved?: SavedExtras): Promise<AppState> {
    try {
      return await load()
    } catch {
      throw new SavedNotRefreshed(saved)
    }
  }

  /** Signed links for files in a private bucket, by path. */
  async function signedUrls(bucket: string, paths: string[]): Promise<Record<string, string>> {
    if (!paths.length) return {}
    const signed = check(await db.storage.from(bucket).createSignedUrls(paths, PHOTO_LINK_SECONDS))
    const out: Record<string, string> = {}
    for (const s of signed) if (s.path && s.signedUrl) out[s.path] = s.signedUrl
    return out
  }

  /** Removes files from a private bucket; never throws. Returns the paths that are still there. */
  async function removeFiles(bucket: string, paths: string[]): Promise<string[]> {
    if (!paths.length) return []
    try {
      const { data, error } = await db.storage.from(bucket).remove(paths)
      if (error || !data) return paths
      const gone = new Set(data.map((f) => f.name))
      return paths.filter((p) => !gone.has(p))
    } catch {
      return paths
    }
  }

  const removeCarNoteFiles = (paths: string[]) => removeFiles(CAR_NOTE_BUCKET, paths)
  const removeTaskPhotoFiles = (paths: string[]) => removeFiles(PHOTO_BUCKET, paths)

  /** `role` is the signed-in person's, from the app: "car moved" follows it until they pick (Phase 33). */
  async function myProfile(staffId: string, role = ''): Promise<MyProfile> {
    const [emails, alerts] = await Promise.all([
      db.from('staff_emails').select('*').eq('staff_id', staffId).maybeSingle(),
      // No row yet: the defaults (alertSettings).
      db.from('alert_settings').select('*').eq('staff_id', staffId).maybeSingle(),
    ])
    const error = emails.error ?? alerts.error
    if (error) throw new Error(dbErrorWords(error))
    const row = emails.data
    return { workEmail: row?.work_email ?? null, emailReadyAlerts: row?.email_ready_alerts ?? false, alerts: alertSettings(alerts.data, role) }
  }

  /**
   * Feedback and its replies, through the two read functions (nobody signed in reads the tables), in the database's
   * order: newest day first, named rows by time, then anonymous rows by their random id; replies newest first.
   * ponytail: the first 1000 rows of each (the project's max rows); page it when feedback passes that.
   */
  async function readFeedback(onlyMine: boolean): Promise<FeedbackItem[]> {
    const [rows, answers] = await Promise.all([db.rpc('feedback_items', { p_mine: onlyMine }), db.rpc('feedback_reply_items', { p_mine: onlyMine })])
    return toFeedbackItems(check(rows), check(answers))
  }

  return {
    load,

    async createTask(_staffId, draft, choice) {
      const taskId = check(await db.rpc('create_task', createTaskArgs(draft, choice)))
      return { state: await refreshed({ taskId: taskId ?? null }), taskId: taskId ?? null }
    },

    async startTask(_staffId, taskId) {
      check(await db.rpc('start_task', { p_task: taskId }))
      return refreshed()
    },

    async claimTask(_staffId, taskId) {
      check(await db.rpc('claim_task', { p_task: taskId }))
      return refreshed()
    },

    async releaseTask(_staffId, taskId, to) {
      // The type generator marks every argument non-null; release_task takes null for Any groomer.
      check(await db.rpc('release_task', { p_task: taskId, p_to: to } as Args<'release_task'>))
      return refreshed()
    },

    async handOverTask(_staffId, taskId, to, note) {
      // As release_task: null for Any, and null for no note.
      check(await db.rpc('hand_over', { p_task: taskId, p_to: to, p_note: note } as Args<'hand_over'>))
      return refreshed()
    },

    async finishTask(_staffId, taskId, details = {}) {
      cleanFinishNote(details.note) // only checks the cap (throws when over); the database trims the note itself
      check(await db.rpc('finish_task', finishTaskArgs(taskId, details)))
      return refreshed()
    },

    async cancelTask(_staffId, taskId) {
      check(await db.rpc('cancel_task', { p_task: taskId }))
      return refreshed()
    },

    async updateTask(_staffId, taskId, changes, expectedEditedAt) {
      check(await db.rpc('update_task', updateTaskArgs(taskId, changes, expectedEditedAt)))
      return refreshed()
    },

    async setShiftStatus(_staffId, status) {
      check(await db.rpc('set_shift_status', { p_status: status }))
      return refreshed()
    },

    async addCar(_staffId, draft) {
      check(await db.rpc('add_car', addCarArgs(draft)))
      return refreshed()
    },

    async editCar(_staffId, key, draft) {
      // edit_car always writes the bay. A person who left it alone saves the details only, so a move made meanwhile stands (Phase 38).
      check(draft.samePlace ? await db.rpc('save_car_details', saveCarDetailsArgs(key, draft)) : await db.rpc('edit_car', editCarArgs(key, draft)))
      return refreshed()
    },

    async moveCar(_staffId, rego, from, to) {
      check(await db.rpc('move_car', moveCarArgs(rego, from, to)))
      return refreshed()
    },

    async setCarFlag(_staffId, rego, flag, on) {
      check(await db.rpc('set_car_flag', { p_rego: rego, p_flag: flag, p_on: on }))
      return refreshed()
    },

    async markSold(_staffId, rego, sendGroom, doneBy) {
      // The type generator marks every argument non-null; a null time is "no Done by".
      const taskId = check<string | null>(await db.rpc('mark_sold', { p_rego: rego, p_send_groom: sendGroom, p_done_by: doneBy } as Args<'mark_sold'>))
      return { state: await refreshed({ taskId }), taskId }
    },

    async markAlreadyGroomed(_staffId, rego) {
      check(await db.rpc('mark_already_groomed', { p_rego: rego }))
      return refreshed()
    },

    async markPickedUp(_staffId, rego) {
      check(await db.rpc('mark_picked_up', { p_rego: rego }))
      return refreshed()
    },

    async addColour(_staffId, name, paint) {
      const stored = check(await db.rpc('add_colour', { p_name: name, p_paint: paint }))
      return { state: await refreshed({ name: stored }), name: stored }
    },

    async carColumns(staffId) {
      // No row: the person never chose, so every column.
      const { data, error } = await db.from('staff_prefs').select('car_columns').eq('staff_id', staffId).maybeSingle()
      if (error) throw new Error(dbErrorWords(error))
      return data?.car_columns ?? null
    },

    async setCarColumns(_staffId, columns) {
      check(await db.rpc('set_car_columns', { p_columns: columns }))
    },

    async carNotesLatest() {
      return check(await db.rpc('car_notes_latest'))
    },

    async removeCar(_staffId, rego) {
      check(await db.rpc('remove_car', { p_rego: rego }))
      return refreshed()
    },

    async saveYardLayout(_staffId, layout) {
      check(await db.rpc('save_yard_layout', saveYardLayoutArgs(layout)))
      return refreshed()
    },

    async addTaskPhotos(_staffId, taskId, photos) {
      // ponytail: one at a time; a refused row after an upload leaves an unlisted file, which only Tracy and RJ can delete.
      for (const photo of photos) {
        const path = `${taskId}/${crypto.randomUUID()}.jpg`
        check(await db.storage.from(PHOTO_BUCKET).upload(path, photo, { contentType: 'image/jpeg' }))
        check(await db.rpc('add_task_photo', { p_task: taskId, p_path: path }))
      }
      return refreshed()
    },

    photoUrls: (paths) => signedUrls(PHOTO_BUCKET, paths),

    async deleteTaskPhoto(_staffId, path) {
      // Its file first, then the job folder's leftovers (files an earlier delete or upload left behind).
      const paths = check(await db.rpc('delete_task_photo', { p_path: path })) ?? []
      // The photo is already gone from the job: a file that won't delete is handed back, never thrown.
      return { notRemoved: await removeTaskPhotoFiles(paths) }
    },

    removeTaskPhotoFiles,

    // Adding someone, turning a login off or on, and new PINs need the Auth admin API, so they go through
    // the manage-staff Edge Function; it has the database check the rules as the signed-in manager first.
    // The person exists once add replies, so a failed reload says it saved (never "try again", which would add them twice).
    async addStaff(_staffId, draft) {
      const { notice } = await manageStaff({ action: 'add', name: draft.name, role: draft.role, email: draft.email, ...(draft.team ? { team: draft.team } : {}) })
      const words = typeof notice === 'string' ? notice : null
      try {
        return { state: await load(), notice: words }
      } catch {
        throw new SavedNotRefreshed({}, words ?? undefined)
      }
    },

    async updateStaff(_staffId, targetId, draft) {
      check(await db.rpc('update_staff', { p_staff: targetId, p_name: draft.name, p_role: draft.role }))
      return refreshed()
    },

    async setStaffTeam(_staffId, targetId, team) {
      // p_team is typed without null, but a null clears a sales person's team (the function accepts it).
      check(await db.rpc('set_staff_team', { p_staff: targetId, p_team: team as NonNullable<typeof team> }))
      return refreshed()
    },

    async setStaffActive(_staffId, targetId, active) {
      await manageStaff({ action: 'set_active', staffId: targetId, active })
      return refreshed()
    },

    async clearPin(_staffId, targetId) {
      await manageStaff({ action: 'clear_pin', staffId: targetId })
      return refreshed()
    },

    async unlockSignIn(_staffId, targetId) {
      await manageStaff({ action: 'unlock_sign_in', staffId: targetId })
      return refreshed()
    },

    async removePassword(_staffId, targetId) {
      await manageStaff({ action: 'remove_password', staffId: targetId })
      return refreshed()
    },

    async makeTempPassword(_staffId, targetId, kind) {
      const { data, error } = await db.functions.invoke<Record<string, unknown>>(MANAGE_STAFF, { body: { action: 'make_temp_password', staffId: targetId, kind } })
      if (error) {
        // canReplace: a usable temporary password is still out, so the Staff page can offer to replace it.
        const body = error instanceof FunctionsHttpError ? ((await error.context.clone().json().catch(() => null)) as { canReplace?: unknown } | null) : null
        const words = await functionError(error)
        throw body?.canReplace === true ? new TempPasswordLive(words) : new Error(words)
      }
      const { temporaryPassword, expiresAt } = data ?? {}
      if (typeof temporaryPassword !== 'string' || typeof expiresAt !== 'string') throw new Error(SOMETHING_WENT_WRONG)
      return { temporaryPassword, expiresAt }
    },

    async notSetUp() {
      return check(await db.rpc('staff_not_set_up')) ?? []
    },

    async mySignInWays() {
      const [ways] = check(await db.rpc('my_sign_in_ways')) ?? []
      return { hasPassword: ways?.has_password ?? false, hasPin: ways?.has_pin ?? false }
    },

    async loadHistory(query, page) {
      let q = db.from('job_history').select('*')
      if (query.since) q = q.gte('at', query.since)
      if (query.before) q = q.lt('at', query.before)
      if (query.type) q = q.eq('type', query.type)
      if (query.askedBy) q = q.eq('asked_by', query.askedBy)
      if (query.groomer) q = q.eq('assigned_to', query.groomer)
      // The rego is letters and digits only (readFilters), so it is safe inside the pattern.
      if (query.rego) q = q.ilike('rego', `%${query.rego}%`)
      if (query.flaggedOnly) q = q.eq('flagged', true)
      // One row past the page says whether there is more.
      const from = page * HISTORY_PAGE
      const rows = check(await q.order('at', { ascending: false }).order('id').range(from, from + HISTORY_PAGE))
      return { rows: rows.slice(0, HISTORY_PAGE).map(toHistoryRow), more: rows.length > HISTORY_PAGE }
    },

    async carStatusLog(rego) {
      const rows = check(await db.from('task_log').select('*').eq('rego', rego).in('action', CAR_ACTIONS).order('id', { ascending: false }).limit(HISTORY_PAGE))
      return rows.map(toLog)
    },

    async layoutHistory(_staffId, before) {
      // One row past the page says whether there is more.
      const rows = check(await db.rpc('yard_layout_history', { p_before: before ?? undefined, p_limit: LAYOUT_HISTORY_PAGE + 1 }))
      return { rows: rows.slice(0, LAYOUT_HISTORY_PAGE).map(toLayoutChange), more: rows.length > LAYOUT_HISTORY_PAGE }
    },

    // Work emails live in their own table (staff_emails): row-level security shows your own row, or everyone's to
    // Tracy and RJ. They are never part of load(), so they don't ride along with every reload.
    myProfile,

    async workEmails() {
      const rows = check(await db.from('staff_emails').select('staff_id, work_email').not('work_email', 'is', null))
      return Object.fromEntries(rows.map((r) => [r.staff_id, r.work_email!]))
    },

    async setWorkEmail(_staffId, targetId, email) {
      // Blank clears it, the same as null.
      check(await db.rpc('set_work_email', { p_staff: targetId, p_email: email ?? '' }))
      return refreshed()
    },

    async setEmailReadyAlerts(staffId, on, role) {
      check(await db.rpc('set_email_ready_alerts', { p_on: on }))
      return myProfile(staffId, role)
    },

    async setAlertSetting(staffId, setting, on, role) {
      check(await db.rpc('set_alert_setting', { p_setting: setting, p_on: on }))
      return myProfile(staffId, role)
    },

    // Both act for the signed-in person only (the functions use auth.uid()), so the staff id isn't sent.
    async savePushDevice(_staffId, d) {
      check(await db.rpc('save_push_subscription', { p_endpoint: d.endpoint, p_p256dh: d.p256dh, p_auth: d.auth, p_device: d.device }))
    },
    async removePushDevice(_staffId, endpoint) {
      check(await db.rpc('remove_push_subscription', { p_endpoint: endpoint }))
    },

    // Feedback is read on demand (never in load()); each write acts for the signed-in person only.
    async canReadFeedback() {
      return check(await db.rpc('can_read_feedback')) === true
    },

    async sendFeedback(_staffId, { body, anonymous, kind }) {
      check(await db.rpc('send_feedback', { p_body: body, p_anonymous: anonymous, ...(kind && { p_kind: kind }) }))
    },

    myFeedback: () => readFeedback(true),
    async departmentReport(_staffId, from, to) {
      const rows = check(await db.rpc('department_report', { p_from: from, p_to: to })) ?? []
      return rows.map((r) => ({ senderTeam: r.sender_team, receiverTeam: r.receiver_team, jobs: r.jobs }))
    },
    feedbackInbox: () => readFeedback(false),

    async replyFeedback(_staffId, feedbackId, body) {
      check(await db.rpc('reply_feedback', { p_feedback: feedbackId, p_body: body }))
    },

    async setFeedbackStatus(_staffId, feedbackId, status) {
      check(await db.rpc('set_feedback_status', { p_feedback: feedbackId, p_status: status }))
    },

    async markFeedbackSeen() {
      check(await db.rpc('mark_feedback_seen'))
    },

    // Car notes (Phase 16) are read on demand (never in load()); each write acts for the signed-in person only.
    async carNotesFor(_staffId, rego) {
      const rows = check(await db.rpc('car_notes_for', { p_rego: rego }))
      return rows.map((r) => ({ id: r.id, body: r.body, authorName: r.author_name, createdAt: new Date(r.created_at).toISOString(), mine: r.mine, photoPaths: r.photo_paths, photoAddedBy: r.photo_added_by ?? [] }))
    },

    async carPanelNotes(_staffId, rego) {
      const rows = check(await db.rpc('car_panel_notes', { p_rego: rego }))
      return rows.map(toPanelNote)
    },

    async carPanelLatest() {
      return check(await db.rpc('car_panel_latest')).map(toCarLatest)
    },

    async addCarNote(_staffId, rego, body) {
      return check(await db.rpc('add_car_note', { p_rego: rego, p_body: body }))
    },

    async addCarNotePhotos(_staffId, noteId, photos) {
      const failed: Blob[] = []
      let error: string | null = null
      // One at a time; a photo that fails stays in `failed` and the rest carry on.
      for (const photo of photos) {
        const path = `${noteId}/${crypto.randomUUID()}.jpg`
        let uploaded = false
        try {
          checkUpload(await db.storage.from(CAR_NOTE_BUCKET).upload(path, photo, { contentType: 'image/jpeg' }))
          uploaded = true
          check(await db.rpc('add_car_note_photo', { p_note: noteId, p_path: path }))
        } catch (e) {
          failed.push(photo)
          error ??= words(e)
          // Uploaded but not listed: try to take the file out again. Only managers may delete car-note files, so for
          // everyone else it stays as an unlisted leftover; the database allows 2 of today's a person a note.
          if (uploaded) await removeCarNoteFiles([path])
        }
      }
      return { failed, error }
    },

    carNotePhotoUrls: (paths) => signedUrls(CAR_NOTE_BUCKET, paths),

    async deleteCarNote(_staffId, noteId) {
      const paths = check(await db.rpc('delete_car_note', { p_note: noteId })) ?? []
      // The note is already gone: a file that won't delete is handed back, never thrown.
      return { notRemoved: await removeCarNoteFiles(paths) }
    },

    removeCarNoteFiles,

    subscribe(onChange) {
      let timer: ReturnType<typeof setTimeout> | undefined
      const soon = () => {
        clearTimeout(timer)
        timer = setTimeout(onChange, RELOAD_DELAY_MS)
      }
      // A fresh topic each time: the client hands back a still-closing channel of the same name, and adding
      // listeners to it throws (React StrictMode's double mount, or sign out then straight back in).
      // Every write logs a task_log row, and each one adds a board_pings row: just a number and a time, nobody's name
      // or rego. The app listens to the pings, not the log, because staff can't read the admin's log rows (Phase 26)
      // and Realtime only sends an insert to someone who could read it. Row-level security keeps pings to staff.
      const channel = db
        .channel(`groomers-bay-${++channelCount}`)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'board_pings' }, soon)
        // Catch up on anything missed while the connection was down (e.g. a phone that went to sleep).
        .subscribe((status) => {
          if (status === 'SUBSCRIBED') soon()
        })
      const onVisible = () => {
        if (document.visibilityState === 'visible') soon()
      }
      document.addEventListener('visibilitychange', onVisible)
      return () => {
        clearTimeout(timer)
        document.removeEventListener('visibilitychange', onVisible)
        void db.removeChannel(channel)
      }
    },
  }
}
