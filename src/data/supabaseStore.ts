import type { SupabaseClient } from '@supabase/supabase-js'
import { HISTORY_PAGE } from '../domain/history.ts'
import { rangeStart } from '../domain/reports.ts'
import type { Database } from './database.types.ts'
import { createTaskArgs, saveCarArgs, saveYardLayoutArgs, updateTaskArgs, toCar, toHistoryRow, toLog, toPhoto, toSection, toSlot, toStaff, toTask, toYard } from './rows.ts'
import type { AppState, DataStore } from './store.ts'

/** Wait this long after a change before reloading, so a burst of changes (a task plus its log row) is one reload. */
const RELOAD_DELAY_MS = 250
/** Supabase returns at most 1000 rows per request (the project's max rows setting). */
const PAGE_SIZE = 1000
/** Private bucket for job photos (Phase 6). */
const PHOTO_BUCKET = 'job-photos'
/** Signed photo links last an hour; a reload makes new ones. */
const PHOTO_LINK_SECONDS = 3600

type Db = SupabaseClient<Database>

let channelCount = 0

/** Reads page after page (rows from..to, inclusive) until one comes back short. */
export async function readAllPages<T>(page: (from: number, to: number) => Promise<T[]>, size = PAGE_SIZE): Promise<T[]> {
  const all: T[] = []
  for (let from = 0; ; from += size) {
    const rows = await page(from, from + size - 1)
    all.push(...rows)
    if (rows.length < size) return all
  }
}

/** Throws the database's own message ("You are not allowed to do that.", "Rego already exists") so the UI can show it. */
function check<T>({ data, error }: { data: T | null; error: { message: string } | null }): T {
  if (error) throw new Error(error.message)
  return data as T
}

/**
 * The Supabase version of the data layer. Writes go through the Postgres functions in
 * supabase/migrations (they check roles and the one-job lock); reads are plain selects under row-level security.
 */
export function createSupabaseStore(db: Db): DataStore {
  async function load(): Promise<AppState> {
    // The log from the start of the longest report range (last 7 days, NZ time), every row of it, oldest first.
    // Older entries are read by the history page, a page at a time.
    const since = rangeStart('last7', new Date()).toISOString()
    const [staff, yards, sections, slots, cars, tasks, photos, log] = await Promise.all([
      db.from('staff').select('*'),
      db.from('yards').select('id, name').order('sort'),
      db.from('sections').select('*').order('prefix'),
      db.from('slots').select('*'),
      db.from('cars').select('*'),
      // ponytail: every task, finished ones too; filter to recent ones if the table grows past a demo's worth.
      db.from('tasks').select('*').order('created_at'),
      db.from('task_photos').select('*').order('uploaded_at'),
      readAllPages(async (from, to) => check(await db.from('task_log').select('*').gte('at', since).order('id').range(from, to))),
    ])
    return {
      staff: check(staff).map(toStaff),
      yards: check(yards).map(toYard),
      sections: check(sections).map(toSection),
      slots: check(slots).map(toSlot),
      cars: check(cars).map(toCar),
      tasks: check(tasks).map(toTask),
      log: log.map(toLog),
      photos: check(photos).map(toPhoto),
    }
  }

  return {
    load,

    async createTask(_staffId, draft, choice) {
      const taskId = check(await db.rpc('create_task', createTaskArgs(draft, choice)))
      return { state: await load(), taskId: taskId ?? null }
    },

    async startTask(_staffId, taskId) {
      check(await db.rpc('start_task', { p_task: taskId }))
      return load()
    },

    async finishTask(_staffId, taskId, details = {}) {
      check(await db.rpc('finish_task', { p_task: taskId, p_flagged: details.flagged ?? false, ...(details.note && { p_note: details.note }) }))
      return load()
    },

    async cancelTask(_staffId, taskId) {
      check(await db.rpc('cancel_task', { p_task: taskId }))
      return load()
    },

    async updateTask(_staffId, taskId, changes, expectedEditedAt) {
      check(await db.rpc('update_task', updateTaskArgs(taskId, changes, expectedEditedAt)))
      return load()
    },

    async setShiftStatus(_staffId, status) {
      check(await db.rpc('set_shift_status', { p_status: status }))
      return load()
    },

    async saveCar(_staffId, car, isNew = false) {
      check(await db.rpc('save_car', saveCarArgs(car, isNew)))
      return load()
    },

    async removeCar(_staffId, rego) {
      check(await db.rpc('remove_car', { p_rego: rego }))
      return load()
    },

    async setCarStatus(_staffId, rego, status) {
      check(await db.rpc('set_car_status', { p_rego: rego, p_status: status }))
      return load()
    },

    async saveYardLayout(_staffId, layout) {
      check(await db.rpc('save_yard_layout', saveYardLayoutArgs(layout)))
      return load()
    },

    async addTaskPhotos(_staffId, taskId, photos) {
      // ponytail: one at a time; a refused row after an upload leaves an unlisted file, which only Tracy and RJ can delete.
      for (const photo of photos) {
        const path = `${taskId}/${crypto.randomUUID()}.jpg`
        check(await db.storage.from(PHOTO_BUCKET).upload(path, photo, { contentType: 'image/jpeg' }))
        check(await db.rpc('add_task_photo', { p_task: taskId, p_path: path }))
      }
      return load()
    },

    async photoUrls(paths) {
      if (!paths.length) return {}
      const signed = check(await db.storage.from(PHOTO_BUCKET).createSignedUrls(paths, PHOTO_LINK_SECONDS))
      const out: Record<string, string> = {}
      for (const s of signed) if (s.path && s.signedUrl) out[s.path] = s.signedUrl
      return out
    },

    // STAFF-STUBS (Phase 7 staff work replaces these)
    async addStaff() {
      throw new Error('Not built yet.')
    },
    async updateStaff() {
      throw new Error('Not built yet.')
    },
    async setStaffActive() {
      throw new Error('Not built yet.')
    },
    async resetPin() {
      throw new Error('Not built yet.')
    },

    async loadHistory(query, page) {
      let q = db.from('job_history').select('*')
      if (query.since) q = q.gte('at', query.since)
      if (query.before) q = q.lt('at', query.before)
      if (query.type) q = q.eq('type', query.type)
      if (query.askedBy) q = q.eq('asked_by', query.askedBy)
      // The rego is letters and digits only (readFilters), so it is safe inside the pattern.
      if (query.rego) q = q.ilike('rego', `%${query.rego}%`)
      if (query.flaggedOnly) q = q.eq('flagged', true)
      // One row past the page says whether there is more.
      const from = page * HISTORY_PAGE
      const rows = check(await q.order('at', { ascending: false }).order('id').range(from, from + HISTORY_PAGE))
      return { rows: rows.slice(0, HISTORY_PAGE).map(toHistoryRow), more: rows.length > HISTORY_PAGE }
    },

    async carStatusLog(rego) {
      const rows = check(await db.from('task_log').select('*').eq('rego', rego).eq('action', 'car_status').order('id', { ascending: false }).limit(HISTORY_PAGE))
      return rows.map(toLog)
    },

    // Both act for the signed-in person only (the functions use auth.uid()), so the staff id isn't sent.
    async savePushDevice(_staffId, d) {
      check(await db.rpc('save_push_subscription', { p_endpoint: d.endpoint, p_p256dh: d.p256dh, p_auth: d.auth, p_device: d.device }))
    },
    async removePushDevice(_staffId, endpoint) {
      check(await db.rpc('remove_push_subscription', { p_endpoint: endpoint }))
    },

    async reset() {
      check(await db.rpc('reset_demo'))
      return load()
    },

    subscribe(onChange) {
      let timer: ReturnType<typeof setTimeout> | undefined
      const soon = () => {
        clearTimeout(timer)
        timer = setTimeout(onChange, RELOAD_DELAY_MS)
      }
      // A fresh topic each time: the client hands back a still-closing channel of the same name, and adding
      // listeners to it throws (React StrictMode's double mount, or sign out then straight back in).
      // Only task_log is published (Phase 7): every write logs a row, and its key is a plain number, so a
      // signed-out listener never sees a rego. Row-level security keeps the inserts themselves to staff.
      const channel = db
        .channel(`groomers-bay-${++channelCount}`)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'task_log' }, soon)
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
