import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from './database.types.ts'
import { createTaskArgs, saveCarArgs, updateTaskArgs, toCar, toLog, toSlot, toStaff, toTask, toYard } from './rows.ts'
import type { AppState, DataStore } from './store.ts'

/** Wait this long after a change before reloading, so a burst of changes (a task plus its log row) is one reload. */
const RELOAD_DELAY_MS = 250
/** ponytail: the board only shows recent history; raise this or page it once there's a log viewer. */
const LOG_LIMIT = 500

type Db = SupabaseClient<Database>

let channelCount = 0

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
    const [staff, yards, slots, cars, tasks, log] = await Promise.all([
      db.from('staff').select('*'),
      db.from('yards').select('id, name').order('sort'),
      db.from('slots').select('*'),
      db.from('cars').select('*'),
      // ponytail: every task, finished ones too; filter to recent ones if the table grows past a demo's worth.
      db.from('tasks').select('*').order('created_at'),
      db.from('task_log').select('*').order('id', { ascending: false }).limit(LOG_LIMIT),
    ])
    return {
      staff: check(staff).map(toStaff),
      yards: check(yards).map(toYard),
      slots: check(slots).map(toSlot),
      cars: check(cars).map(toCar),
      tasks: check(tasks).map(toTask),
      log: check(log).map(toLog).reverse(),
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

    async updateTask(_staffId, taskId, changes) {
      check(await db.rpc('update_task', updateTaskArgs(taskId, changes)))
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
      const channel = db
        .channel(`groomers-bay-${++channelCount}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'tasks' }, soon)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'cars' }, soon)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'task_log' }, soon)
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'staff' }, soon)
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
