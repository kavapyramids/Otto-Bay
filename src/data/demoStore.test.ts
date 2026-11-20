// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest'
import { createDemoStore } from './demoStore.ts'
import type { DataStore, TaskDraft } from './store.ts'

/** In-memory stand-in for window.localStorage. */
function memoryStorage() {
  const items = new Map<string, string>()
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  }
}

const draft: TaskDraft = {
  type: 'Groom car',
  details: 'Front of the yard for a 2pm handover',
  rego: null,
  priority: null,
  startBy: null,
  doneBy: null,
}

let storage: ReturnType<typeof memoryStorage>
let store: DataStore
const NOW = new Date('2026-11-24T10:00:00')

beforeEach(() => {
  storage = memoryStorage()
  store = createDemoStore(storage, () => NOW)
})

describe('demo data', () => {
  it('loads the seed staff, three yards and sample cars with no tasks', async () => {
    const state = await store.load()
    expect(state.staff.map((s) => `${s.name}:${s.role}:${s.rank}`)).toEqual([
      'RJ:gm:3',
      'Tracy:manager:2',
      'Rosie:sales:1',
      'Martin:sales:1',
      'Tama:sales:1',
      'Kiz:sales:1',
      'Jean:sales:1',
      'Eyad:groomer:0',
    ])
    expect(state.yards.map((y) => y.name)).toEqual(['Main', 'Moorhouse', 'St David St'])
    expect(state.cars.length).toBeGreaterThanOrEqual(5)
    expect(state.tasks).toEqual([])
  })

  it('parks every sample car in a real, unshared slot with a unique rego', async () => {
    const { cars, slots } = await store.load()
    const places = cars.map((c) => `${c.yardId}/${c.slot}`)
    for (const place of places) expect(slots.some((s) => `${s.yardId}/${s.code}` === place)).toBe(true)
    expect(new Set(places).size).toBe(cars.length)
    expect(new Set(cars.map((c) => c.rego)).size).toBe(cars.length)
    for (const yard of ['main', 'moorhouse', 'st-david']) expect(slots.some((s) => s.yardId === yard)).toBe(true)
  })

  it('keeps changes in storage between page loads', async () => {
    await store.createTask('rosie', draft)
    const reopened = createDemoStore(storage, () => NOW)
    expect((await reopened.load()).tasks).toHaveLength(1)
  })

  it('reset restores the starting demo data', async () => {
    const seed = await store.load()
    await store.createTask('rosie', draft)
    await store.removeCar('eyad', seed.cars[0].rego)
    await expect(store.reset('tracy')).rejects.toThrow(/not allowed/)
    expect(await store.reset('rj')).toEqual(seed)
    expect(await store.load()).toEqual(seed)
  })

  it('falls back to the seed if storage holds rubbish', async () => {
    storage.setItem('groomers-bay-demo', '{not json')
    expect((await store.load()).staff).toHaveLength(8)
  })
})

describe('tasks through the store', () => {
  it('office creates a task, Eyad starts and finishes it, and each step is logged', async () => {
    const created = await store.createTask('rosie', draft)
    const id = created.taskId!
    let state = created.state
    expect(state.tasks[0].id).toBe(id)
    expect(state.tasks[0]).toMatchObject({ createdBy: 'rosie', status: 'queued', createdAt: NOW.toISOString() })

    await store.startTask('eyad', id)
    state = await store.finishTask('eyad', id, { note: 'All good', flagged: false })
    expect(state.tasks[0]).toMatchObject({ status: 'done', finishNote: 'All good' })
    expect(state.log.map((e) => e.action)).toEqual(['created', 'started', 'finished'])
  })

  it('the groomer cannot create tasks and office staff cannot start them', async () => {
    await expect(store.createTask('eyad', draft)).rejects.toThrow(/not allowed/)
    const { taskId } = await store.createTask('rosie', draft)
    await expect(store.startTask('rosie', taskId!)).rejects.toThrow(/not allowed/)
  })

  it('when Eyad is busy the asker must choose, and "sorted it myself" is logged', async () => {
    const first = await store.createTask('rosie', draft)
    await store.startTask('eyad', first.taskId!)

    await expect(store.createTask('tama', draft)).rejects.toThrow(/busy/)
    const { state, taskId } = await store.createTask('tama', draft, 'self')
    expect(taskId).toBeNull()
    expect(state.tasks).toHaveLength(1)
    expect(state.log.at(-1)).toMatchObject({ action: 'sorted_myself', staffId: 'tama' })

    expect((await store.createTask('tama', draft, 'queue')).state.tasks).toHaveLength(2)
  })

  it('sales cannot cancel someone else’s task but Tracy can', async () => {
    const { taskId } = await store.createTask('martin', draft)
    await expect(store.cancelTask('rosie', taskId!)).rejects.toThrow(/not allowed/)
    const state = await store.cancelTask('tracy', taskId!)
    expect(state.tasks[0].status).toBe('cancelled')
  })

  it('rejects an unknown staff member or task', async () => {
    await expect(store.createTask('nobody', draft)).rejects.toThrow(/Unknown staff/)
    await expect(store.startTask('eyad', 'missing')).rejects.toThrow(/Unknown task/)
  })
})

describe('cars through the store', () => {
  it('Eyad can move a car to another yard', async () => {
    const { cars } = await store.load()
    const moved = { ...cars[0], yardId: 'st-david', slot: 'M1-1' }
    const state = await store.saveCar('eyad', moved)
    expect(state.cars.find((c) => c.rego === moved.rego)).toEqual(moved)
  })

  it('office staff cannot edit cars', async () => {
    const { cars } = await store.load()
    await expect(store.saveCar('rj', cars[0])).rejects.toThrow(/not allowed/)
    await expect(store.removeCar('rj', cars[0].rego)).rejects.toThrow(/not allowed/)
  })

  it('will not park two cars in one slot or in a slot that does not exist', async () => {
    const { cars } = await store.load()
    const [a, b] = cars
    await expect(store.saveCar('eyad', { ...a, yardId: b.yardId, slot: b.slot })).rejects.toThrow(/taken/)
    await expect(store.saveCar('eyad', { ...a, yardId: 'main', slot: 'Z9-9' })).rejects.toThrow(/No slot/)
  })

  it('Eyad can add a new car and remove one', async () => {
    const added = await store.saveCar(
      'eyad',
      { rego: 'TST100', make: 'Toyota Prius', colour: 'Silver', yardId: null, slot: null },
      true,
    )
    expect(added.cars.some((c) => c.rego === 'TST100')).toBe(true)
    const removed = await store.removeCar('eyad', 'TST100')
    expect(removed.cars.some((c) => c.rego === 'TST100')).toBe(false)
  })

  it('adding a car whose rego already exists fails, but editing that car still works', async () => {
    const { cars } = await store.load()
    const copy = { ...cars[0], make: 'Toyota Prius', yardId: null, slot: null }
    await expect(store.saveCar('eyad', copy, true)).rejects.toThrow('Rego already exists')
    const state = await store.saveCar('eyad', copy)
    expect(state.cars.find((c) => c.rego === copy.rego)?.make).toBe('Toyota Prius')
  })
})

describe('subscribe', () => {
  it('tells the app when another tab changes the demo data, and stops after unsubscribing', () => {
    let calls = 0
    const stop = store.subscribe(() => calls++)
    window.dispatchEvent(new StorageEvent('storage', { key: 'groomers-bay-demo' }))
    window.dispatchEvent(new StorageEvent('storage', { key: 'some-other-app' }))
    expect(calls).toBe(1)
    stop()
    window.dispatchEvent(new StorageEvent('storage', { key: 'groomers-bay-demo' }))
    expect(calls).toBe(1)
  })
})
