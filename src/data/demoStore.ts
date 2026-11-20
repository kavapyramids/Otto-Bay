import { can, canCancel } from '../domain/permissions.ts'
import { cancelTask, finishTask, placeRequest, startTask } from '../domain/queue.ts'
import { TASK_TYPES, type Car, type Staff, type Task } from '../domain/types.ts'
import { CARS, SLOTS, STAFF, YARDS } from './seed.ts'
import type { AppState, DataStore, LogEntry } from './store.ts'

const KEY = 'groomers-bay-demo'

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

function seedState(): AppState {
  return { staff: STAFF, yards: YARDS, slots: SLOTS, cars: CARS, tasks: [], log: [] }
}

/**
 * The in-browser demo version of the data layer: the whole state lives in one localStorage key.
 * Permission and task rules come from src/domain, so the Supabase version can reuse them.
 * ponytail: one device only, no live updates between devices; Supabase Realtime covers that in Phase 3.
 */
export function createDemoStore(storage: StorageLike = localStorage, now: () => Date = () => new Date()): DataStore {
  function read(): AppState {
    const raw = storage.getItem(KEY)
    if (raw) {
      try {
        const state = JSON.parse(raw) as AppState
        if (Array.isArray(state.tasks) && Array.isArray(state.staff)) return state
      } catch {
        // Deliberate: unreadable demo data falls back to the seed, the same as pressing reset.
      }
    }
    return seedState()
  }

  function write(state: AppState): AppState {
    storage.setItem(KEY, JSON.stringify(state))
    return state
  }

  function actor(state: AppState, staffId: string): Staff {
    const staff = state.staff.find((s) => s.id === staffId)
    if (!staff) throw new Error(`Unknown staff member: ${staffId}`)
    return staff
  }

  function allow(ok: boolean): void {
    if (!ok) throw new Error('You are not allowed to do that.')
  }

  function withLog(state: AppState, staffId: string, action: LogEntry['action'], ids: { taskId?: string | null; rego?: string | null }): AppState {
    const entry: LogEntry = { at: now().toISOString(), staffId, action, taskId: ids.taskId ?? null, rego: ids.rego ?? null }
    return { ...state, log: [...state.log, entry] }
  }

  function findTask(state: AppState, taskId: string): Task {
    const task = state.tasks.find((t) => t.id === taskId)
    if (!task) throw new Error(`Unknown task: ${taskId}`)
    return task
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
      }
      const placed = placeRequest(state.tasks, task, choice)
      const self = placed.outcome === 'self'
      return write(
        withLog({ ...state, tasks: placed.tasks }, staffId, self ? 'sorted_myself' : 'created', {
          taskId: self ? null : task.id,
          rego: draft.rego,
        }),
      )
    },

    async startTask(staffId, taskId) {
      const state = read()
      allow(can(actor(state, staffId), 'startTask'))
      return write(withLog({ ...state, tasks: startTask(state.tasks, taskId, now()) }, staffId, 'started', { taskId }))
    },

    async finishTask(staffId, taskId, details) {
      const state = read()
      allow(can(actor(state, staffId), 'finishTask'))
      const tasks = finishTask(state.tasks, taskId, now(), details)
      return write(withLog({ ...state, tasks }, staffId, 'finished', { taskId }))
    },

    async cancelTask(staffId, taskId) {
      const state = read()
      allow(canCancel(actor(state, staffId), findTask(state, taskId)))
      return write(withLog({ ...state, tasks: cancelTask(state.tasks, taskId) }, staffId, 'cancelled', { taskId }))
    },

    async saveCar(staffId, car) {
      const state = read()
      allow(can(actor(state, staffId), 'editCars'))
      checkParking(state, car)
      const exists = state.cars.some((c) => c.rego === car.rego)
      const cars = exists ? state.cars.map((c) => (c.rego === car.rego ? car : c)) : [...state.cars, car]
      return write(withLog({ ...state, cars }, staffId, 'car_saved', { rego: car.rego }))
    },

    async removeCar(staffId, rego) {
      const state = read()
      allow(can(actor(state, staffId), 'editCars'))
      if (!state.cars.some((c) => c.rego === rego)) throw new Error(`Unknown car: ${rego}`)
      const cars = state.cars.filter((c) => c.rego !== rego)
      return write(withLog({ ...state, cars }, staffId, 'car_removed', { rego }))
    },

    async reset() {
      storage.removeItem(KEY)
      return read()
    },
  }
}
