// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest'
import { TZDate } from '@date-fns/tz'
import { format } from 'date-fns'
import { YARD_TZ } from '../lib/time.ts'
import sampleSql from '../../supabase/migrations/20261202000000_two_yards.sql?raw'
import carsSql from '../../supabase/migrations/20261224000100_yard_blocks.sql?raw'
import { doneToday, queueOrder } from '../domain/queue.ts'
import { HISTORY_PAGE, historyRows } from '../domain/history.ts'
import { addBay, layoutOf, removeBay } from '../domain/yards.ts'
import { layoutChangeLines } from '../domain/layoutHistory.ts'
import { ADMIN } from '../domain/fixtures.ts'
import { OFFICE_NAME_PROBLEM } from '../domain/permissions.ts'
import type { Task } from '../domain/types.ts'
import { DEFAULT_ALERT_SETTINGS } from '../../supabase/functions/_shared/alertRules.ts'
import { PASSWORD_WORDS } from '../../supabase/functions/_shared/password.ts'
import { ADD_NEEDS_EMAIL, WRONG_PASSWORD } from '../../supabase/functions/manage-staff/logic.ts'
import { createDemoStore, DEMO_EMAIL_CODE, DEMO_KEY, DemoRefusal, LAYOUT_HISTORY_KEEP } from './demoStore.ts'
import { CARS, CHARLIE_HISTORY, DEMO_PASSWORD, HISTORY, SORTED_MYSELF, STAFF, STOCK_CARS } from './seed.ts'
import { draftOf, TempPasswordLive, type AppState, type CarDraft, type TaskDraft } from './store.ts'

/** Sales logins hear about car moves only once they turn it on (Phase 33); everything else is the default. */
const SALES_ALERTS = { ...DEFAULT_ALERT_SETTINGS, push_car_moved: false }

/** In-memory stand-in for window.localStorage. */
function memoryStorage() {
  const items = new Map<string, string>()
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  }
}

const base: TaskDraft = {
  type: 'Groom car',
  details: 'Front of the yard for a 2pm handover',
  rego: null,
  priority: null,
  startBy: null,
  doneBy: null,
  assignedTo: 'eyad',
  scheduledFor: null,
}
const draft = base

const byId = (state: AppState, id: string) => state.tasks.find((t) => t.id === id)!

let storage: ReturnType<typeof memoryStorage>
let store: ReturnType<typeof createDemoStore>
const NOW = new Date('2026-11-24T10:00:00')

beforeEach(() => {
  storage = memoryStorage()
  store = createDemoStore(storage, () => NOW)
})

describe('demo data', () => {
  it('loads the seed staff, the two yards and sample cars', async () => {
    const state = await store.load()
    expect(state.staff.map((s) => `${s.name}:${s.role}:${s.rank}`)).toEqual([
      'RJ:gm:3',
      'Tracy:manager:2',
      'Rosie:sales:1',
      'Martin:sales:1',
      'Tama:sales:1',
      'Kiz:mechanic:0',
      'Jean:sales:1',
      'Eyad:groomer:0',
      'Charlie:groomer:0',
      'Hemi:mechanic:0',
      'Priya:mechanic:0',
    ])
    expect(state.yards.map((y) => y.name)).toEqual(['Moorhouse', 'St David St'])
    expect(state.cars.length).toBeGreaterThanOrEqual(5)
  })

  it('parks every sample car in a real, unshared slot with a unique rego', async () => {
    const { cars, slots } = await store.load()
    const parked = cars.filter((c) => c.yardId) // two sample cars are away from any yard (Phase 37)
    const places = parked.map((c) => `${c.yardId}/${c.slot}`)
    for (const place of places) expect(slots.some((s) => `${s.yardId}/${s.code}` === place)).toBe(true)
    expect(new Set(places).size).toBe(parked.length)
    expect(cars.length - parked.length).toBe(2)
    expect(new Set(cars.map((c) => c.rego)).size).toBe(cars.length)
    for (const yard of ['moorhouse', 'st-david']) expect(slots.some((s) => s.yardId === yard)).toBe(true)
  })

  it('ignores demo data saved by an older version (no shift status), so the sample week loads', async () => {
    storage.setItem('groomers-bay-demo', JSON.stringify({ staff: [], tasks: [] }))
    expect((await store.load()).staff).toHaveLength(11)
    expect(DEMO_KEY).not.toBe('groomers-bay-demo')
  })

  it('keeps changes in storage between page loads', async () => {
    const { taskId } = await store.createTask('rosie', draft)
    const reopened = createDemoStore(storage, () => NOW)
    expect((await reopened.load()).tasks.some((t) => t.id === taskId)).toBe(true)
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
    storage.setItem(DEMO_KEY, '{not json')
    expect((await store.load()).staff).toHaveLength(11)
  })
})

describe('sample data (what a reset sets up)', () => {
  const sql = sampleSql
  const nameOf = (id: string) => STAFF.find((s) => s.id === id)!.name
  const sqlText = (v: string | number | null) => (v === null ? 'null' : typeof v === 'number' ? String(v) : `'${v}'`)

  it("today: two jobs done, Jean's low job queued for Eyad, one queued for Charlie, one for Any groomer, and three in progress (Eyad and Charlie have none)", async () => {
    const { tasks } = await store.load()
    expect(doneToday(tasks, NOW).map((t) => t.rego)).toEqual(['GBA303', 'GBA101'])
    expect(tasks.filter((t) => t.status === 'queued').map((t) => [t.rego, t.assignedTo])).toEqual([['GBB404', 'eyad'], ['GBB616', 'charlie'], ['GBC838', null]])
    // One job each for Hemi (service), Kiz (fill tank) and Priya (move car). Groom jobs are not in progress: the e2e specs start Eyad and Charlie.
    const going = tasks.filter((t) => t.status === 'in_progress')
    expect(going.map((t) => [t.type, t.rego, t.assignedTo])).toEqual([
      ['Service', 'GBD115', 'hemi'],
      ['Fill tank', 'GBC318', 'kiz'],
      ['Move car', 'GBC612', 'priya'],
    ])
    expect(new Set(going.map((t) => t.assignedTo)).size).toBe(going.length) // one job in progress per person
  })

  it("just after midnight, today's two finished jobs still land today, in order", async () => {
    const early = new Date('2026-11-24T00:30:00')
    const { tasks } = await createDemoStore(memoryStorage(), () => early).load()
    const today = doneToday(tasks, early)
    expect(today.map((t) => t.rego)).toEqual(['GBA303', 'GBA101'])
    for (const t of tasks.filter((t) => t.id.startsWith('today-')))
      expect(Date.parse(t.createdAt)).toBeLessThan(Date.parse(t.startedAt ?? t.createdAt) + 1)
  })

  it('a week of finished jobs from all seven office staff, two flagged, with real wait and work times', async () => {
    const { tasks } = await store.load()
    // The week the sample data migration also has; the demo's older history (old-…) is checked below.
    const done = tasks.filter((t) => t.status === 'done' && !t.id.startsWith('old-'))
    expect(done).toHaveLength(HISTORY.length + CHARLIE_HISTORY.length + 2)
    const days = new Set(done.map((t) => new Date(t.finishedAt!).toDateString()))
    expect(days.size).toBe(7)
    expect(new Set(done.map((t) => t.createdBy))).toEqual(new Set(['rj', 'tracy', 'rosie', 'martin', 'tama', 'kiz', 'jean']))
    expect(done.filter((t) => t.flagged).every((t) => t.finishNote)).toBe(true)
    expect(done.filter((t) => t.flagged)).toHaveLength(2)
    for (const t of done) {
      expect(Date.parse(t.createdAt)).toBeLessThan(Date.parse(t.startedAt!))
      expect(Date.parse(t.startedAt!)).toBeLessThan(Date.parse(t.finishedAt!))
      expect(Date.parse(t.finishedAt!)).toBeLessThanOrEqual(NOW.getTime())
    }
    expect(done.some((t) => t.doneBy && t.finishedAt! > t.doneBy)).toBe(true)
  })

  it('the demo alone also has 7 to 60 days of older finished jobs, so the 30-day report and the 30 days before it are not empty', async () => {
    const { tasks } = await store.load()
    const old = tasks.filter((t) => t.id.startsWith('old-'))
    const daysAgo = (t: Task) => Math.round((NOW.getTime() - Date.parse(t.finishedAt!)) / 86_400_000)
    expect(old.length).toBeGreaterThan(250)
    expect(Math.min(...old.map(daysAgo))).toBeGreaterThanOrEqual(6)
    expect(Math.max(...old.map(daysAgo))).toBeLessThanOrEqual(61)
    expect(new Set(old.map((t) => t.assignedTo))).toEqual(new Set(['eyad', 'charlie']))
    expect(old.some((t) => t.flagged)).toBe(false) // the Office board lists every flagged job
    for (const t of old) {
      expect(t.status).toBe('done')
      expect(Date.parse(t.createdAt)).toBeLessThan(Date.parse(t.startedAt!))
      expect(Date.parse(t.startedAt!)).toBeLessThan(Date.parse(t.finishedAt!))
    }
    // Made the same way every time.
    expect((await createDemoStore(memoryStorage(), () => NOW).load()).tasks.filter((t) => t.id.startsWith('old-'))).toEqual(old)
  })

  it('the log has a few "sorted it myself" entries from the same week', async () => {
    const { log } = await store.load()
    expect(log.filter((e) => e.action === 'sorted_myself')).toHaveLength(SORTED_MYSELF.length)
    expect(SORTED_MYSELF.length).toBeGreaterThanOrEqual(3)
  })

  it('every sample job is about a car in a yard, and cars sit in both yards', async () => {
    const { tasks, cars } = await store.load()
    for (const t of tasks) expect(cars.find((c) => c.rego === t.rego)?.yardId).toBeTruthy()
    expect(new Set(cars.map((c) => c.yardId).filter(Boolean))).toEqual(new Set(['moorhouse', 'st-david']))
  })

  it("a fresh task from Rosie goes ahead of Jean's low job", async () => {
    const { state, taskId } = await store.createTask('rosie', { ...draft, rego: 'GBA202' })
    expect(queueOrder(state.tasks.filter((t) => t.assignedTo === 'eyad'), state.staff)[0].id).toBe(taskId)
  })

  it('the live reset (SQL migration) uses the same cars, jobs and log entries', async () => {
    // private.seed_cars() (the yard blocks migration) holds each car's status, New or Used, flags and away note; the stock cars are the demo's own.
    for (const c of CARS)
      expect(carsSql).toContain(`(${[c.rego, c.make, c.colour, c.yardId, c.slot, c.status, c.newOrUsed].map((v) => sqlText(v ?? null)).join(', ')}, ${!!c.soldAt}, ${c.unavailable}, ${sqlText(c.awayNote ?? null)})`)
    for (const rego of ['GBA101', 'GBA303', 'GBB404']) expect(sql).toContain(`'${rego}'`)
    // The four jobs in progress (Phase 37) are in private.seed_tasks, made again in the yard blocks migration.
    for (const t of (await store.load()).tasks.filter((t) => t.status === 'in_progress'))
      expect(carsSql).toContain(`'${t.rego}', '${nameOf(t.createdBy)}'`)
    for (const [days, at, wait, work, type, priority, asker, rego, due, note] of [...HISTORY, ...CHARLIE_HISTORY])
      expect(sql).toContain(`(${[days, at, wait, work, type, priority, nameOf(asker), rego, due, note].map(sqlText).join(', ')})`)
    for (const [days, at, who, rego] of SORTED_MYSELF) expect(sql).toContain(`(${[days, at, nameOf(who), rego].map(sqlText).join(', ')})`)
  })
})

describe('tasks through the store', () => {
  it('office creates a task, Eyad starts and finishes it, and each step is logged', async () => {
    const created = await store.createTask('rosie', draft)
    const id = created.taskId!
    let state = created.state
    expect(byId(state, id)).toMatchObject({ createdBy: 'rosie', status: 'queued', createdAt: NOW.toISOString() })

    await store.startTask('eyad', id)
    state = await store.finishTask('eyad', id, { note: 'All good', flagged: false })
    expect(byId(state, id)).toMatchObject({ status: 'done', finishNote: 'All good' })
    expect(state.log.slice(-3).map((e) => e.action)).toEqual(['created', 'started', 'finished'])
  })

  it('the groomer cannot create tasks and office staff cannot start them', async () => {
    await expect(store.createTask('eyad', draft)).rejects.toThrow(/not allowed/)
    const { taskId } = await store.createTask('rosie', draft)
    await expect(store.startTask('rosie', taskId!)).rejects.toThrow(/not allowed/)
  })

  it('when Eyad is busy the asker must choose, and "sorted it myself" is logged', async () => {
    const first = await store.createTask('rosie', draft)
    await store.startTask('eyad', first.taskId!)

    const before = (await store.load()).tasks.length
    await expect(store.createTask('tama', draft)).rejects.toThrow(/busy/)
    const { state, taskId } = await store.createTask('tama', draft, 'self')
    expect(taskId).toBeNull()
    expect(state.tasks).toHaveLength(before)
    expect(state.log.at(-1)).toMatchObject({ action: 'sorted_myself', staffId: 'tama' })

    expect((await store.createTask('tama', draft, 'queue')).state.tasks).toHaveLength(before + 1)
  })

  it('sales cannot cancel someone else’s task but Tracy can', async () => {
    const { taskId } = await store.createTask('martin', draft)
    await expect(store.cancelTask('rosie', taskId!)).rejects.toThrow(/not allowed/)
    const state = await store.cancelTask('tracy', taskId!)
    expect(byId(state, taskId!).status).toBe('cancelled')
  })

  it('rejects an unknown staff member or task', async () => {
    await expect(store.createTask('nobody', draft)).rejects.toThrow(/Unknown staff/)
    await expect(store.startTask('eyad', 'missing')).rejects.toThrow(/Unknown task/)
  })
})

describe('editing a queued task', () => {
  const changes = { details: 'Now for a 4pm pickup', rego: 'GBA202', priority: 'high' as const, startBy: null, doneBy: null, assignedTo: 'eyad', scheduledFor: null }
  // Phase 36: a Groom job keeps its car, so these jobs are sent for the car the change names.
  const draft = { ...base, rego: 'GBA202' }

  it('the asker can change it; it is marked edited, logged, and re-sorted', async () => {
    const { taskId } = await store.createTask('rosie', draft)
    const state = await store.updateTask('rosie', taskId!, changes, null)
    expect(byId(state, taskId!)).toMatchObject({ ...changes, editedAt: NOW.toISOString() })
    expect(state.log.at(-1)).toMatchObject({ action: 'edited', staffId: 'rosie', taskId })
    expect(queueOrder(state.tasks.filter((t) => t.assignedTo === 'eyad'), state.staff)[0].id).toBe(taskId)
  })

  it("Tracy can change anyone's; another salesperson and Eyad cannot", async () => {
    const { taskId } = await store.createTask('rosie', draft)
    await expect(store.updateTask('martin', taskId!, changes, null)).rejects.toThrow(/not allowed/)
    await expect(store.updateTask('eyad', taskId!, changes, null)).rejects.toThrow(/not allowed/)
    expect(byId(await store.updateTask('tracy', taskId!, changes, null), taskId!).priority).toBe('high')
  })

  it('tidies the rego and details the same way the database does (an Other job may change its car)', async () => {
    const { taskId } = await store.createTask('rosie', { ...draft, type: 'Other', rego: null })
    const state = await store.updateTask('rosie', taskId!, { ...changes, rego: ' gba202 ', details: '  Spaces  ' }, null)
    expect(byId(state, taskId!)).toMatchObject({ rego: 'GBA202', details: 'Spaces' })
  })

  it('a started task cannot be changed', async () => {
    const { taskId } = await store.createTask('rosie', { ...draft, priority: 'high' })
    await store.startTask('eyad', taskId!)
    await expect(store.updateTask('rj', taskId!, changes, null)).rejects.toThrow(/not allowed/)
  })

  it("Tracy's priority tap from an old copy is refused after Rosie's edit, and nothing changes", async () => {
    const { taskId } = await store.createTask('rosie', draft)
    await store.updateTask('rosie', taskId!, changes, null)
    // Tracy's board still shows the version from before Rosie's edit (editedAt null).
    await expect(store.updateTask('tracy', taskId!, { ...changes, priority: 'low' }, null)).rejects.toThrow(
      'Someone just changed this job. Check it and try again.',
    )
    expect(byId(await store.load(), taskId!).priority).toBe('high')
  })
})

describe("Eyad's shift status", () => {
  const eyad = (state: AppState) => state.staff.find((s) => s.id === 'eyad')!

  it('starts on shift; Eyad can go on a break or off, and it is logged', async () => {
    expect(eyad(await store.load()).shiftStatus).toBe('on_shift')
    const state = await store.setShiftStatus('eyad', 'on_break')
    expect(eyad(state).shiftStatus).toBe('on_break')
    expect(state.log.at(-1)).toMatchObject({ action: 'shift_changed', staffId: 'eyad' })
    expect(eyad(await store.setShiftStatus('eyad', 'off')).shiftStatus).toBe('off')
  })

  it('tapping the status he is already on changes and logs nothing', async () => {
    const before = await store.load()
    expect((await store.setShiftStatus('eyad', 'on_shift')).log).toEqual(before.log)
  })

  it('nobody else can change it, and tasks can still be sent while he is off', async () => {
    await expect(store.setShiftStatus('rj', 'off')).rejects.toThrow(/not allowed/)
    await store.setShiftStatus('eyad', 'off')
    const { taskId } = await store.createTask('rosie', draft)
    expect(taskId).toBeTruthy()
  })

  it('a reset puts him back on shift', async () => {
    await store.setShiftStatus('eyad', 'off')
    expect(eyad(await store.reset('rj')).shiftStatus).toBe('on_shift')
  })
})

/** A registered car's form as the form sends it. */
const carDraft = (over: Partial<CarDraft> = {}): CarDraft => ({ registered: true, rego: 'TST100', stockNo: '', newOrUsed: 'used', make: 'Toyota Prius', colour: 'Silver', bodyType: null, yardId: null, slot: null, ...over })
const stockDraft = (stockNo: string, over: Partial<CarDraft> = {}): CarDraft => carDraft({ registered: false, rego: '', stockNo, ...over })
const carOf = (state: AppState, rego: string) => state.cars.find((c) => c.rego === rego)

describe('cars through the store', () => {
  it('Eyad can move a car to another yard', async () => {
    const { cars } = await store.load()
    const state = await store.editCar('eyad', cars[0].rego, { ...draftOf(cars[0]), yardId: 'st-david', slot: 'M2-1' })
    expect(carOf(state, cars[0].rego)).toMatchObject({ ...cars[0], changedAt: NOW.toISOString(), yardId: 'st-david', slot: 'M2-1', bodyType: null })
  })

  it('saves a body type correction, and null goes back to the guess (same as edit_car)', async () => {
    const { cars } = await store.load()
    const base = draftOf(cars[0])
    const bodyOf = (state: AppState) => carOf(state, cars[0].rego)?.bodyType
    expect(bodyOf(await store.editCar('eyad', cars[0].rego, { ...base, bodyType: 'ute' }))).toBe('ute')
    expect(bodyOf(await store.editCar('eyad', cars[0].rego, { ...base, bodyType: null }))).toBeNull()
    expect(bodyOf(await store.editCar('eyad', cars[0].rego, { ...base, bodyType: 'van' }))).toBe('van')
  })

  it('refuses a body type not in the list in the same words as the database, and changes nothing', async () => {
    const { cars } = await store.load()
    const bad = { ...draftOf(cars[0]), make: 'Changed', bodyType: 'wagon' as never }
    await expect(store.editCar('eyad', cars[0].rego, bad)).rejects.toThrow('Pick a body type from the list.')
    await expect(store.addCar('eyad', { ...bad, rego: 'TST101' })).rejects.toThrow('Pick a body type from the list.')
    const after = await store.load()
    expect(carOf(after, cars[0].rego)?.make).toBe(cars[0].make)
    expect(carOf(after, 'TST101')).toBeUndefined()
    await expect(store.editCar('rj', cars[0].rego, bad)).rejects.toThrow('Pick a body type from the list.')
  })

  it('office staff edit, move and remove cars too (Karlos, 8 Dec 2026)', async () => {
    const { cars } = await store.load()
    const moved = await store.editCar('rj', cars[0].rego, { ...draftOf(cars[0]), yardId: null, slot: null })
    expect(carOf(moved, cars[0].rego)?.slot).toBeNull()
    expect(moved.log.at(-1)).toMatchObject({ staffId: 'rj', action: 'car_saved', rego: cars[0].rego })
    const removed = await store.removeCar('rosie', cars[0].rego)
    expect(carOf(removed, cars[0].rego)).toBeUndefined()
  })

  it('will not park two cars in one slot or in a slot that does not exist', async () => {
    const { cars } = await store.load()
    const [a, b] = cars
    await expect(store.editCar('eyad', a.rego, { ...draftOf(a), yardId: b.yardId, slot: b.slot })).rejects.toThrow(/taken/)
    await expect(store.editCar('eyad', a.rego, { ...draftOf(a), yardId: 'moorhouse', slot: 'Z9-9' })).rejects.toThrow(/No slot/)
  })

  it('Eyad can add a new car (Needs groom or Ready) and remove one', async () => {
    const added = await store.addCar('eyad', carDraft({ status: 'ready' }))
    expect(carOf(added, 'TST100')).toMatchObject({ status: 'ready', registered: true, newOrUsed: 'used', soldAt: null, unavailable: false, pickedUpAt: null })
    expect(carOf(await store.addCar('eyad', carDraft({ rego: 'TST101' })), 'TST101')?.status).toBe('needs_groom')
    await expect(store.addCar('eyad', carDraft({ rego: 'TST102', status: 'sold' as never }))).rejects.toThrow('A new car starts as Needs groom or Ready.')
    const removed = await store.removeCar('eyad', 'TST100')
    expect(carOf(removed, 'TST100')).toBeUndefined()
  })

  it('refuses a bad add in the words of the database', async () => {
    await expect(store.addCar('eyad', carDraft({ newOrUsed: null }))).rejects.toThrow('Pick New or Used.')
    await expect(store.addCar('eyad', carDraft({ rego: 'GB-1' }))).rejects.toThrow('Regos are letters and numbers, up to 8.')
    await expect(store.addCar('eyad', carDraft({ rego: '' }))).rejects.toThrow('Regos are letters and numbers, up to 8.')
    await expect(store.addCar('eyad', stockDraft(''))).rejects.toThrow('Type the stock number.')
    await expect(store.addCar('eyad', stockDraft('123456789'))).rejects.toThrow('Stock numbers are letters and numbers, up to 8.')
    await expect(store.addCar('eyad', carDraft({ colour: 'Teal' }))).rejects.toThrow('Pick a colour from the list.')
    await expect(store.addCar('eyad', carDraft({ rego: 'gba101' }))).rejects.toThrow('Rego already exists')
    await expect(store.addCar('eyad', carDraft({ yardId: 'moorhouse', slot: 'L-1' }))).rejects.toThrow('Slot L-1 is taken by GBA101.')
    expect((await store.load()).cars).toHaveLength(CARS.length + STOCK_CARS.length)
  })

  it('adds a stock car (no rego) by its stock number, tidied, and the stock number is used once', async () => {
    const state = await store.addCar('eyad', stockDraft(' ab12 ', { rego: 'ignored' }))
    expect(carOf(state, 'AB12')).toMatchObject({ rego: 'AB12', registered: false, stockNo: 'AB12' })
    await expect(store.addCar('eyad', stockDraft('ab12'))).rejects.toThrow('That stock number is already used.')
    await expect(store.addCar('eyad', carDraft({ rego: 'TST100', stockNo: 'ab12' }))).rejects.toThrow('That stock number is already used.')
    await expect(store.addCar('eyad', carDraft({ rego: 'AB12' }))).rejects.toThrow('Rego already exists')
  })

  it('editing needs a car on the board, and a registered car keeps its rego and stays registered', async () => {
    const { cars } = await store.load()
    const base = draftOf(cars[0])
    await expect(store.editCar('eyad', 'NOPE1', base)).rejects.toThrow('Unknown car: NOPE1')
    await expect(store.editCar('eyad', cars[0].rego, { ...base, rego: 'ZZZ999' })).rejects.toThrow("A car's rego can't be changed.")
    await expect(store.editCar('eyad', cars[0].rego, { ...base, registered: false, rego: '', stockNo: '777' })).rejects.toThrow('A car with a rego stays registered.')
    // A blank New or Used keeps the car's own.
    expect(carOf(await store.editCar('eyad', cars[0].rego, { ...base, newOrUsed: null }), cars[0].rego)?.newOrUsed).toBe('used')
    expect(carOf(await store.editCar('eyad', cars[0].rego, { ...base, newOrUsed: 'new' }), cars[0].rego)?.newOrUsed).toBe('new')
  })

  it('a stock car changes its stock number only by being registered', async () => {
    await store.addCar('eyad', stockDraft('40500'))
    await expect(store.editCar('eyad', '40500', stockDraft('40501'))).rejects.toThrow('Register the car before changing its stock number.')
    expect(carOf(await store.editCar('eyad', '40500', stockDraft('40500', { make: 'Toyota Yaris' })), '40500')?.make).toBe('Toyota Yaris')
  })

  it('registering a stock car renames its key in jobs, history and notes, logs car_registered with the old number, and moves its own rows', async () => {
    await store.addCar('eyad', stockDraft('40600', { make: 'Toyota Yaris' }))
    await store.addCarNote('eyad', '40600', 'Dent on the left door')
    const { taskId } = await store.createTask('rosie', { ...draft, rego: '40600' })
    const registered = await store.editCar('rj', '40600', carDraft({ rego: 'rego1', stockNo: '40600', make: 'Toyota Yaris' }))
    expect(carOf(registered, '40600')).toBeUndefined()
    expect(carOf(registered, 'REGO1')).toMatchObject({ registered: true, stockNo: '40600' })
    expect(registered.tasks.find((t) => t.id === taskId)?.rego).toBe('REGO1')
    expect(registered.log.filter((e) => e.rego === '40600')).toHaveLength(0)
    expect(registered.log.at(-1)).toMatchObject({ action: 'car_registered', rego: 'REGO1', note: '40600', staffId: 'rj' })
    expect((await store.carNotesFor('eyad', 'REGO1')).map((n) => n.body)).toEqual(['Dent on the left door'])
    expect(await store.carNotesFor('eyad', '40600')).toEqual([])
  })

  it('registering leaves behind rows from before the car was added under that key (an earlier car that used the number)', async () => {
    const seeded = await store.load()
    const earlier = { ...seeded.tasks[0], id: 'earlier', rego: '40700', createdAt: '2026-11-01T00:00:00.000Z' }
    storage.setItem(DEMO_KEY, JSON.stringify({ ...seeded, tasks: [...seeded.tasks, earlier], photos: undefined }))
    await store.addCar('eyad', stockDraft('40700'))
    const registered = await store.editCar('eyad', '40700', carDraft({ rego: 'REGO2', stockNo: '40700' }))
    expect(registered.tasks.find((t) => t.id === 'earlier')?.rego).toBe('40700')
  })

  it('registering with a rego equal to its own stock number just marks it registered, key unchanged', async () => {
    await store.addCar('eyad', stockDraft('40800'))
    const state = await store.editCar('eyad', '40800', carDraft({ rego: '40800', stockNo: '40800' }))
    expect(carOf(state, '40800')).toMatchObject({ rego: '40800', registered: true, stockNo: '40800' })
    expect(state.log.filter((e) => e.rego === '40800').map((e) => e.action).slice(-2)).toEqual(['car_registered', 'car_saved'])
    expect(state.log.filter((e) => e.action === 'car_registered').at(-1)?.note).toBe('40800')
  })

  it('registering with the stock number as the rego refuses a changed or cleared stock number', async () => {
    await store.addCar('eyad', stockDraft('41200'))
    const words = 'The rego is the same as the stock number, so keep the stock number.'
    await expect(store.editCar('eyad', '41200', carDraft({ rego: '41200', stockNo: '41201' }))).rejects.toThrow(words)
    await expect(store.editCar('eyad', '41200', carDraft({ rego: '41200', stockNo: '' }))).rejects.toThrow(words)
  })

  it('registering refuses a rego another car has, and a stock number another car holds', async () => {
    await store.addCar('eyad', stockDraft('40900'))
    await expect(store.editCar('eyad', '40900', carDraft({ rego: 'GBA101', stockNo: '40900' }))).rejects.toThrow('Rego already exists')
    await store.addCar('eyad', stockDraft('40901'))
    await expect(store.editCar('eyad', '40900', carDraft({ rego: 'REGO3', stockNo: '40901' }))).rejects.toThrow('That stock number is already used.')
  })
})

describe('final review refusals (same words as the database)', () => {
  const REGO_IS_STOCK = "That rego is another car's stock number."
  const STOCK_IS_REGO = "That stock number is another car's rego."

  it('refuses a blank make on add and edit', async () => {
    await expect(store.addCar('eyad', carDraft({ rego: 'TST201', make: '   ' }))).rejects.toThrow('Type the make and model.')
    await store.addCar('eyad', stockDraft('40970'))
    await expect(store.editCar('eyad', '40970', carDraft({ rego: 'GBA101', make: ' ' }))).rejects.toThrow('Type the make and model.')
  })

  it('refuses a rego that is another car\'s stock number, and the reverse, ignoring case', async () => {
    await store.addCar('eyad', carDraft({ rego: 'TST202', stockNo: 'st40951' }))
    await expect(store.addCar('eyad', carDraft({ rego: 'ST40951' }))).rejects.toThrow(REGO_IS_STOCK)
    await expect(store.addCar('eyad', carDraft({ rego: 'TST203', stockNo: 'tst202' }))).rejects.toThrow(STOCK_IS_REGO)
    await store.addCar('eyad', stockDraft('40960'))
    await expect(store.editCar('eyad', '40960', carDraft({ rego: 'st40951', stockNo: '40960' }))).rejects.toThrow(REGO_IS_STOCK)
    await expect(store.editCar('eyad', '40960', carDraft({ rego: 'TST204', stockNo: 'TST202' }))).rejects.toThrow(STOCK_IS_REGO)
  })

  it("a car's own rego and stock number don't count: stock car 40400 registers with rego 40400", async () => {
    await store.addCar('eyad', stockDraft('40400'))
    const state = await store.editCar('eyad', '40400', carDraft({ rego: '40400', stockNo: '40400' }))
    expect(carOf(state, '40400')).toMatchObject({ registered: true, stockNo: '40400' })
  })
})

describe('Sold, Unavailable and Picked up (Phase 35)', () => {
  it('only sales and managers set the flags; a groomer is refused in the database words', async () => {
    await expect(store.setCarFlag('eyad', 'GBA202', 'sold', true)).rejects.toThrow('Only sales and managers can change Sold or Unavailable.')
    for (const who of ['rosie', 'tracy', 'rj']) expect(carOf(await store.setCarFlag(who, 'GBA202', 'unavailable', who === 'rosie'), 'GBA202')?.unavailable).toBe(who === 'rosie')
    await expect(store.setCarFlag('rosie', 'GBA202', 'broken' as never, true)).rejects.toThrow('Pick Sold or Unavailable.')
    await expect(store.setCarFlag('rosie', 'NOPE1', 'sold', true)).rejects.toThrow('Unknown car: NOPE1')
  })

  it('sold is dated, logged as car_flag with what changed, and the same flag again adds nothing', async () => {
    const sold = await store.setCarFlag('rosie', 'GBA202', 'sold', true)
    expect(carOf(sold, 'GBA202')).toMatchObject({ soldAt: NOW.toISOString(), status: 'needs_groom' })
    expect(sold.log.at(-1)).toMatchObject({ action: 'car_flag', rego: 'GBA202', note: 'Sold', staffId: 'rosie' })
    expect((await store.setCarFlag('rosie', 'GBA202', 'sold', true)).log).toHaveLength(sold.log.length)
    expect((await store.setCarFlag('rosie', 'GBA202', 'sold', false)).log.at(-1)?.note).toBe('Not sold')
    expect((await store.setCarFlag('rosie', 'GBA202', 'unavailable', true)).log.at(-1)?.note).toBe('Unavailable')
    expect((await store.setCarFlag('rosie', 'GBA202', 'unavailable', false)).log.at(-1)?.note).toBe('Available')
  })

  it('only a sold car is picked up, by anyone; its bay is freed and it moves to the picked-up list', async () => {
    await expect(store.markPickedUp('eyad', 'GBA202')).rejects.toThrow('Only a sold car can be picked up.')
    const state = await store.markPickedUp('eyad', 'GBA303')
    expect(carOf(state, 'GBA303')).toBeUndefined()
    expect(state.goneCars.find((c) => c.rego === 'GBA303')).toMatchObject({ pickedUpAt: NOW.toISOString(), yardId: null, slot: null, soldAt: expect.any(String) })
    expect(state.log.at(-1)).toMatchObject({ action: 'car_picked_up', rego: 'GBA303', staffId: 'eyad' })
    await expect(store.editCar('eyad', 'GBA303', carDraft({ rego: 'GBA303' }))).rejects.toThrow('GBA303 has been picked up.')
    await expect(store.setCarFlag('rosie', 'GBA303', 'sold', false)).rejects.toThrow('GBA303 has been picked up.')
  })

  it('a sold car with a job still waiting is not picked up until the job is done or cancelled', async () => {
    await store.createTask('rosie', { ...draft, rego: 'GBA303' })
    await expect(store.markPickedUp('eyad', 'GBA303')).rejects.toThrow('GBA303 still has a job waiting. Finish or remove it first.')
    await store.addCar('eyad', stockDraft('41300'))
    await store.setCarFlag('rosie', '41300', 'sold', true)
    await store.createTask('rosie', { ...draft, rego: '41300' })
    await expect(store.markPickedUp('eyad', '41300')).rejects.toThrow('Stock 41300 still has a job waiting. Finish or remove it first.')
  })

  it('a picked-up car stays in the picked-up list for 30 days and then drops out', async () => {
    await store.markPickedUp('eyad', 'GBA303')
    const later = createDemoStore(storage, () => new Date(NOW.getTime() + 31 * 24 * 60 * 60 * 1000))
    expect((await later.load()).goneCars).toEqual([])
    const sooner = createDemoStore(storage, () => new Date(NOW.getTime() + 29 * 24 * 60 * 60 * 1000))
    expect((await sooner.load()).goneCars.map((c) => c.rego)).toEqual(['GBA303'])
  })

  it('a sold car is not removed, it is picked up', async () => {
    await expect(store.removeCar('eyad', 'GBA303')).rejects.toThrow('GBA303 is sold. Mark it picked up instead.')
    await store.addCar('eyad', stockDraft('41000'))
    await store.setCarFlag('rosie', '41000', 'sold', true)
    await expect(store.removeCar('eyad', '41000')).rejects.toThrow('Stock 41000 is sold. Mark it picked up instead.')
  })

  it('only those who may clear Unavailable remove an Unavailable car (review fix)', async () => {
    await expect(store.removeCar('eyad', 'GBA525')).rejects.toThrow('GBA525 is unavailable. Ask sales or a manager to remove it.')
    expect((await store.load()).cars.find((c) => c.rego === 'GBA525')?.unavailable).toBe(true)
    await store.removeCar('rosie', 'GBA525')
    expect((await store.load()).cars.some((c) => c.rego === 'GBA525')).toBe(false)
    await store.removeCar('eyad', 'GBA202')
    expect((await store.load()).cars.some((c) => c.rego === 'GBA202')).toBe(false)
  })
})

describe('bringing a picked-up car back (database review, 15 Dec 2026)', () => {
  beforeEach(async () => {
    await store.markPickedUp('eyad', 'GBA303')
  })

  it('a registered car comes back under its own rego with its history, fresh when someone who sets flags adds it', async () => {
    const state = await store.addCar('rosie', carDraft({ rego: 'GBA303', status: 'ready', newOrUsed: 'new' }))
    expect(state.goneCars.some((c) => c.rego === 'GBA303')).toBe(false)
    expect(carOf(state, 'GBA303')).toMatchObject({ status: 'ready', soldAt: null, unavailable: false, pickedUpAt: null, newOrUsed: 'new' })
    expect(state.log.filter((e) => e.rego === 'GBA303' && e.action === 'car_picked_up')).toHaveLength(1)
    expect(state.log.at(-1)).toMatchObject({ action: 'car_saved', rego: 'GBA303' })
  })

  it('a groomer can undo a mistaken Picked up, but the car comes back still Sold with its date', async () => {
    const soldAt = (await store.load()).goneCars.find((c) => c.rego === 'GBA303')!.soldAt
    const state = await store.addCar('eyad', carDraft({ rego: 'GBA303', yardId: 'moorhouse', slot: 'R2-4' }))
    expect(carOf(state, 'GBA303')).toMatchObject({ soldAt, pickedUpAt: null, yardId: 'moorhouse', slot: 'R2-4', status: 'needs_groom' })
  })

  it('every other match is refused in the old words: stock for rego, rego for stock, a stock number that matches', async () => {
    await expect(store.addCar('rosie', stockDraft('GBA303'))).rejects.toThrow('That stock number is already used.')
    await store.addCar('eyad', stockDraft('41100'))
    await store.setCarFlag('rosie', '41100', 'sold', true)
    await store.markPickedUp('eyad', '41100')
    await expect(store.addCar('rosie', stockDraft('41100'))).rejects.toThrow('That stock number is already used.')
    await expect(store.addCar('rosie', carDraft({ rego: '41100' }))).rejects.toThrow('Rego already exists')
    await expect(store.addCar('rosie', carDraft({ rego: 'TST100', stockNo: '41100' }))).rejects.toThrow('That stock number is already used.')
  })
})

describe('colours, columns and notes for the Cars page (Phase 35)', () => {
  it('start as the 17 colours, each its own paint', async () => {
    const { colours } = await store.load()
    expect(colours).toHaveLength(17)
    expect(colours.every((c) => c.name === c.paint)).toBe(true)
  })

  it('adds a colour with its closest paint, tidied, logged without a rego, and a name already there adds nothing', async () => {
    const { state, name } = await store.addColour('eyad', '  teal   green ', 'Green')
    expect(name).toBe('Teal green')
    expect(state.colours.at(-1)).toEqual({ name: 'Teal green', paint: 'Green' })
    expect(state.log.at(-1)).toMatchObject({ action: 'colour_added', rego: null, note: 'Teal green', staffId: 'eyad' })
    const again = await store.addColour('rosie', 'TEAL GREEN', 'Blue')
    expect(again.name).toBe('Teal green')
    expect(again.state.colours).toHaveLength(18)
    expect(carOf(await store.addCar('eyad', carDraft({ colour: 'Teal green' })), 'TST100')?.colour).toBe('Teal green')
  })

  it('refuses a bad name, a paint that is not one of the 17, and a sixth colour in a day', async () => {
    await expect(store.addColour('eyad', 'R2', 'Red')).rejects.toThrow('Colour names use letters, spaces and hyphens, 2 to 20 of them.')
    await expect(store.addColour('eyad', 'Teal', 'Cyan')).rejects.toThrow('Pick the closest paint for this colour.')
    for (const n of ['Aqua', 'Cyan', 'Lime', 'Mint', 'Navy']) await store.addColour('eyad', n, 'Blue')
    await expect(store.addColour('eyad', 'Olive', 'Green')).rejects.toThrow("You've added 5 colours today. Try again tomorrow.")
    await store.addColour('rosie', 'Olive', 'Green')
    const tomorrow = createDemoStore(storage, () => new Date(NOW.getTime() + 25 * 60 * 60 * 1000))
    expect((await tomorrow.addColour('eyad', 'Plum', 'Purple')).name).toBe('Plum')
  })

  it('stops at 80 added colours', async () => {
    const letters = 'abcdefghijklmnopqrstuvwxyz'
    const names = Array.from({ length: 81 }, (_, i) => `Shade ${letters[i % 26]}${letters[Math.floor(i / 26)]}`)
    const onDay = (i: number) => createDemoStore(storage, () => new Date(NOW.getTime() + i * 25 * 60 * 60 * 1000))
    for (let i = 0; i < 80; i++) await onDay(Math.floor(i / 5)).addColour('eyad', names[i], 'Grey')
    await expect(onDay(40).addColour('eyad', names[80], 'Grey')).rejects.toThrow('The colour list is full. Ask your manager.')
  })

  it("keeps each person's columns and refuses a bad choice in the database words", async () => {
    expect(await store.carColumns('eyad')).toBeNull()
    await store.setCarColumns('eyad', ['rego', 'where'])
    expect(await store.carColumns('eyad')).toEqual(['rego', 'where'])
    expect(await store.carColumns('rosie')).toBeNull()
    await expect(store.setCarColumns('eyad', [])).rejects.toThrow('Pick at least one column.')
    await expect(store.setCarColumns('eyad', ['size'])).rejects.toThrow("That column isn't on the Cars page.")
    await expect(store.setCarColumns('eyad', ['rego', 'rego'])).rejects.toThrow('Each column can be picked once.')
    expect(await store.carColumns('eyad')).toEqual(['rego', 'where'])
  })

  it('gives each car its newest note, for cars on the board and recently picked up', async () => {
    await store.addCarNote('eyad', 'GBA202', 'First')
    await createDemoStore(storage, () => new Date(NOW.getTime() + 1000)).addCarNote('rosie', 'GBA202', 'Second')
    await store.addCarNote('eyad', 'GBA303', 'Sold car')
    await store.addCarNote('eyad', 'GBA101', 'Clean')
    await store.markPickedUp('eyad', 'GBA303')
    const latest = await store.carNotesLatest('rosie')
    expect(latest.find((n) => n.rego === 'GBA202')?.body).toBe('Second')
    expect(latest.map((n) => n.rego).sort()).toEqual(['GBA101', 'GBA202', 'GBA303'])
  })

  it('turns demo data saved before this release into Needs groom with the flag, and gives the new fields their defaults', async () => {
    const seeded = await store.load()
    const old = seeded.cars.map(({ registered: _r, stockNo: _s, newOrUsed: _n, soldAt: _a, unavailable: _u, pickedUpAt: _p, changedAt: _c, ...c }) => ({ ...c, status: c.rego === 'GBA303' ? 'sold' : c.rego === 'GBA525' ? 'on_hold' : c.status }))
    const { goneCars: _g, colours: _k, ...rest } = seeded
    storage.setItem(DEMO_KEY, JSON.stringify({ ...rest, cars: old, photos: undefined }))
    const state = await createDemoStore(storage, () => NOW).load()
    expect(carOf(state, 'GBA303')).toMatchObject({ status: 'needs_groom', unavailable: false, registered: true, newOrUsed: null })
    expect(carOf(state, 'GBA303')?.soldAt).toEqual(expect.any(String))
    expect(carOf(state, 'GBA525')).toMatchObject({ status: 'needs_groom', soldAt: null, unavailable: true })
    expect(state.goneCars).toEqual([])
    expect(state.colours).toHaveLength(17)
  })
})

describe('car status through the store', () => {
  const statusOf = (state: AppState, rego: string) => state.cars.find((c) => c.rego === rego)?.status

  it('the sample cars have all three stored statuses, two sold, two unavailable, New and Used, stock cars, and two away from any yard', async () => {
    const { cars } = await store.load()
    expect(new Set(cars.map((c) => c.status))).toEqual(new Set(['needs_groom', 'ready', 'needs_service']))
    expect(cars.filter((c) => c.soldAt).map((c) => c.rego)).toEqual(['GBA303', 'GBC727'])
    expect(cars.filter((c) => c.unavailable).map((c) => c.rego)).toEqual(['GBA525', 'GBE441'])
    expect(cars.filter((c) => !c.yardId).map((c) => [c.rego, c.awayNote])).toEqual([['GBH404', 'Panel shop'], ['GBH515', 'Airport']])
    expect(new Set(cars.map((c) => c.newOrUsed))).toEqual(new Set(['new', 'used']))
    expect(cars.filter((c) => !c.registered).map((c) => c.rego)).toEqual(['40217', '40233'])
  })

  it('a Groom job makes a Ready car Needs groom (logged) and cancelling puts it back (Phase 36)', async () => {
    const sent = await store.createTask('rosie', { ...draft, rego: 'gba101' })
    expect(statusOf(sent.state, 'GBA101')).toBe('needs_groom')
    expect(byId(sent.state, sent.taskId!)).toMatchObject({ rego: 'GBA101', statusBefore: 'ready', team: 'groomers' })
    expect(sent.state.log.at(-1)).toMatchObject({ action: 'car_status', rego: 'GBA101' })
    await expect(store.createTask('tracy', { ...draft, rego: 'GBA101' })).rejects.toThrow('GBA101 already has a Groom job waiting.')
    expect(statusOf(await store.cancelTask('rosie', sent.taskId!), 'GBA101')).toBe('ready')
  })

  it('a Service job: Needs service, a mechanic takes it, then back to Ready as before it (Phase 38)', async () => {
    await store.cancelTask('tracy', 'today-8') // the sample has Kiz on a job in progress; free them for this test
    await expect(store.createTask('rosie', { ...draft, type: 'Service', rego: 'GBA101', assignedTo: null, team: 'service', details: ' ' })).rejects.toThrow('Say what needs doing in Job details.')
    await expect(store.createTask('rosie', { ...draft, type: 'Service', rego: 'GBA101', assignedTo: 'eyad', team: 'service', details: 'Oil' })).rejects.toThrow("Pick a mechanic who's on the board, or Any mechanic.")
    const sent = await store.createTask('rosie', { ...draft, type: 'Service', rego: 'GBA101', assignedTo: null, team: 'service', details: 'Brake pads' })
    expect(statusOf(sent.state, 'GBA101')).toBe('needs_service')
    await expect(store.claimTask('eyad', sent.taskId!)).rejects.toThrow('That job is for the mechanics.')
    await store.claimTask('kiz', sent.taskId!)
    expect(statusOf(await store.finishTask('kiz', sent.taskId!), 'GBA101')).toBe('ready')
  })

  it('a Move car job swaps two cars on Finish, each in the bay picked (Phase 36)', async () => {
    const move = { ...draft, type: 'Move car' as const, rego: 'GBA101', moveToYard: 'st-david', backRego: 'GBC606', backToYard: 'moorhouse' }
    await expect(store.createTask('rosie', { ...move, rego: 'ZZZ999' })).rejects.toThrow('Move car needs a car that is on the Cars list. ZZZ999 is not on it.')
    const { taskId } = await store.createTask('rosie', move)
    await store.startTask('eyad', taskId!)
    await expect(store.finishTask('eyad', taskId!, {})).rejects.toThrow('Pick a bay in St David St for GBA101.')
    const done = await store.finishTask('eyad', taskId!, { slot: 'R1-2', backSlot: 'L-1' })
    expect(carOf(done, 'GBA101')).toMatchObject({ yardId: 'st-david', slot: 'R1-2' })
    expect(carOf(done, 'GBC606')).toMatchObject({ yardId: 'moorhouse', slot: 'L-1' })
    expect(done.log.slice(-2).map((e) => e.action)).toEqual(['car_moved', 'car_moved'])
  })

  it('a car with a job waiting cannot be picked up, and a picked-up car takes no job (Phase 36)', async () => {
    await store.createTask('rosie', { ...draft, rego: 'GBC727' })
    await expect(store.markPickedUp('rosie', 'GBC727')).rejects.toThrow('GBC727 still has a job waiting. Finish or remove it first.')
    await store.markPickedUp('rosie', 'GBA303')
    await expect(store.createTask('rosie', { ...draft, rego: 'GBA303' })).rejects.toThrow('GBA303 has been picked up, so it cannot take a job.')
  })

  it('finishing a Groom job makes the car Ready (logged); a flagged one leaves it alone', async () => {
    const { taskId } = await store.createTask('rosie', { ...draft, rego: 'GBA202' })
    await store.startTask('eyad', taskId!)
    const done = await store.finishTask('eyad', taskId!)
    expect(statusOf(done, 'GBA202')).toBe('ready')
    expect(done.log.slice(-2).map((e) => e.action)).toEqual(['finished', 'car_status'])

    const flagged = await store.createTask('rosie', { ...draft, rego: 'GBA525' })
    await store.startTask('eyad', flagged.taskId!)
    expect(statusOf(await store.finishTask('eyad', flagged.taskId!, { flagged: true }), 'GBA525')).toBe('needs_groom')
  })

  it('finishing a Groom job makes a sold car Ready too, and keeps its flags (Phase 35)', async () => {
    await store.setCarFlag('rosie', 'GBA202', 'sold', true)
    await store.setCarFlag('rosie', 'GBA202', 'unavailable', true)
    const { taskId } = await store.createTask('rosie', { ...draft, rego: 'GBA202' })
    await store.startTask('eyad', taskId!)
    const done = await store.finishTask('eyad', taskId!)
    expect(carOf(done, 'GBA202')).toMatchObject({ status: 'ready', unavailable: true })
    expect(carOf(done, 'GBA202')?.soldAt).toEqual(expect.any(String))
  })

  it('editing or moving a car keeps its status and its flags', async () => {
    const { cars } = await store.load()
    const sold = cars.find((c) => c.soldAt)!
    const moved = await store.editCar('eyad', sold.rego, { ...draftOf(sold), yardId: null, slot: null })
    expect(carOf(moved, sold.rego)).toMatchObject({ status: sold.status, soldAt: sold.soldAt })
  })
})

describe('layout history (Phase 28)', () => {
  const moorhouse = (state: AppState) => layoutOf(state, 'moorhouse')
  const fenceOf = (state: AppState) => state.sections.find((s) => s.yardId === 'moorhouse' && s.prefix === 'L')!

  it('keeps a save that changed something, for every role to read, newest first, with what changed', async () => {
    const before = await store.load()
    await store.saveYardLayout('tracy', { ...addBay(moorhouse(before), fenceOf(before).id), name: 'Moorhouse display' })
    const second = await store.load()
    await store.saveYardLayout('eyad', removeBay(moorhouse(second), 'L-5'))
    for (const reader of ['rosie', 'eyad', 'rj']) {
      const { rows, more } = await store.layoutHistory(reader)
      expect(rows.map((r) => r.who)).toEqual(['Eyad', 'Tracy'])
      expect(more).toBe(false)
    }
    const [newest, oldest] = (await store.layoutHistory('rosie')).rows
    expect(oldest).toMatchObject({ yardId: 'moorhouse' })
    expect(layoutChangeLines(oldest.before, oldest.after)).toEqual(['Renamed the yard to Moorhouse display.', 'Added 1 bay to Left fence.'])
    expect(layoutChangeLines(newest.before, newest.after)).toEqual(['Removed 1 bay from Left fence.'])
    // The next page starts after the oldest entry shown.
    expect((await store.layoutHistory('rosie', newest.id)).rows.map((r) => r.who)).toEqual(['Tracy'])
  })

  it('a save that changes nothing is still logged but keeps no history entry', async () => {
    const before = await store.load()
    const state = await store.saveYardLayout('rosie', moorhouse(before))
    expect(state.log.at(-1)).toMatchObject({ staffId: 'rosie', action: 'yard_edited' })
    expect((await store.layoutHistory('rosie')).rows).toEqual([])
  })

  it("the admin's saves read Office to everyone but the admin", async () => {
    const admin = createDemoStore(storage, () => NOW, { admin: true })
    const before = await admin.load()
    await admin.saveYardLayout(ADMIN.id, { ...moorhouse(before), name: 'KP yard' })
    expect((await admin.layoutHistory('rosie')).rows.map((r) => r.who)).toEqual(['Office'])
    expect((await admin.layoutHistory(ADMIN.id)).rows.map((r) => r.who)).toEqual([`${ADMIN.name} (KP)`])
  })

  it('keeps only the newest LAYOUT_HISTORY_KEEP entries of a yard, as save_yard_layout does; its log rows and other yards stay', async () => {
    const start = await store.load()
    await store.saveYardLayout('rj', { ...layoutOf(start, 'st-david'), name: 'St David kept' })
    let state = start
    for (let n = 1; n <= LAYOUT_HISTORY_KEEP + 1; n++) state = await store.saveYardLayout('rj', { ...moorhouse(state), name: `Yard ${n}` })
    const kept = (yardId: string) => state.log.filter((e) => e.layout?.yardId === yardId)
    expect(kept('moorhouse')).toHaveLength(LAYOUT_HISTORY_KEEP)
    expect(kept('moorhouse').map((e) => e.layout!.after.yard)).not.toContain('Yard 1')
    expect(kept('moorhouse').at(-1)!.layout!.after.yard).toBe(`Yard ${LAYOUT_HISTORY_KEEP + 1}`)
    expect(kept('st-david')).toHaveLength(1)
    expect(state.log.filter((e) => e.action === 'yard_edited')).toHaveLength(LAYOUT_HISTORY_KEEP + 2)
  })

  it('a turned-off login reads nothing', async () => {
    await store.setStaffActive('rj', 'rosie', false)
    await expect(store.layoutHistory('rosie')).rejects.toThrow('This login is turned off. Ask Tracy or RJ.')
  })
})

describe('yard layouts (Phase 6)', () => {
  const moorhouse = (state: AppState) => layoutOf(state, 'moorhouse')

  it('Tracy saves a renamed yard with one more bay as one batch, logged as yard_edited', async () => {
    const before = await store.load()
    const fence = before.sections.find((s) => s.yardId === 'moorhouse' && s.prefix === 'L')!
    const next = { ...addBay(moorhouse(before), fence.id), name: 'Moorhouse display yard' }
    const state = await store.saveYardLayout('tracy', next)
    expect(state.yards.find((y) => y.id === 'moorhouse')?.name).toBe('Moorhouse display yard')
    expect(state.slots.filter((s) => s.yardId === 'moorhouse')).toHaveLength(before.slots.filter((s) => s.yardId === 'moorhouse').length + 1)
    expect(state.slots.some((s) => s.yardId === 'moorhouse' && s.code === 'L-5')).toBe(true)
    // Other yards are untouched.
    expect(state.slots.filter((s) => s.yardId !== 'moorhouse')).toEqual(before.slots.filter((s) => s.yardId !== 'moorhouse'))
    expect(state.log.at(-1)).toMatchObject({ staffId: 'tracy', action: 'yard_edited', taskId: null, rego: null })
  })

  it('every role saves a layout, sales included (Phase 28)', async () => {
    const layout = moorhouse(await store.load())
    await expect(store.saveYardLayout('rosie', layout)).resolves.toBeTruthy()
    await expect(store.saveYardLayout('eyad', layout)).resolves.toBeTruthy()
    await expect(store.saveYardLayout('rj', layout)).resolves.toBeTruthy()
  })

  it('saves bay names cleaned, and refuses one that breaks the rules (Phase 28)', async () => {
    const layout = moorhouse(await store.load())
    const name = (code: string, n: string) => ({ ...layout, slots: layout.slots.map((b) => (b.code === code ? { ...b, name: n } : b)) })
    const saved = await store.saveYardLayout('rosie', name('M1-1', '  Wash '))
    expect(saved.slots.find((b) => b.yardId === 'moorhouse' && b.code === 'M1-1')?.name).toBe('Wash')
    const cleared = await store.saveYardLayout('rosie', name('M1-1', '   '))
    expect(cleared.slots.find((b) => b.yardId === 'moorhouse' && b.code === 'M1-1')).not.toHaveProperty('name')
    await expect(store.saveYardLayout('rosie', name('M1-1', 'm1-2'))).rejects.toThrow('Another bay in this yard has the code M1-2. Pick another name.')
  })

  it('refuses to remove a bay with a car in it, and saves nothing', async () => {
    const before = await store.load()
    await expect(store.saveYardLayout('rj', removeBay(moorhouse(before), 'M1-2'))).rejects.toThrow('Move GBA202 out of bay M1-2 first.')
    expect((await store.load()).slots).toEqual(before.slots)
  })

  it('a removed empty bay is gone from the map, and a car can no longer be parked there', async () => {
    const state = await store.saveYardLayout('rj', removeBay(moorhouse(await store.load()), 'M2-4'))
    expect(state.slots.some((s) => s.yardId === 'moorhouse' && s.code === 'M2-4')).toBe(false)
    const car = state.cars.find((c) => c.rego === 'GBA202')!
    await expect(store.editCar('eyad', car.rego, { ...draftOf(car), slot: 'M2-4' })).rejects.toThrow(/No slot M2-4/)
  })
})

describe('photos on jobs (Phase 6)', () => {
  const photo = () => new Blob(['jpeg bytes'], { type: 'image/jpeg' })

  async function finishedJob() {
    const { taskId } = await store.createTask('rosie', { ...draft, rego: 'GBA202' })
    await store.startTask('eyad', taskId!)
    await store.finishTask('eyad', taskId!, { flagged: true, note: 'Scratch on the bumper' })
    return taskId!
  }

  it('Eyad adds photos to a finished job; staff get a link to each one', async () => {
    const taskId = await finishedJob()
    const state = await store.addTaskPhotos('eyad', taskId, [photo(), photo()])
    const mine = state.photos.filter((p) => p.taskId === taskId)
    expect(mine).toHaveLength(2)
    expect(mine[0]).toMatchObject({ uploadedBy: 'eyad', uploadedAt: NOW.toISOString() })
    expect(mine[0].path.startsWith(`${taskId}/`)).toBe(true)
    const urls = await store.photoUrls(mine.map((p) => p.path))
    expect(Object.keys(urls)).toEqual(mine.map((p) => p.path))
  })

  it('up to 3 a job; only Eyad; only on a finished job', async () => {
    const taskId = await finishedJob()
    await store.addTaskPhotos('eyad', taskId, [photo(), photo()])
    await expect(store.addTaskPhotos('eyad', taskId, [photo(), photo()])).rejects.toThrow('Up to 3 photos a job.')
    await expect(store.addTaskPhotos('rosie', taskId, [photo()])).rejects.toThrow(/not allowed/)
    const { taskId: queued } = await store.createTask('rosie', draft)
    await expect(store.addTaskPhotos('eyad', queued!, [photo()])).rejects.toThrow('Photos go on a finished job.')
  })

  it("photos stay in memory for this session only: they aren't written to the browser's storage", async () => {
    const taskId = await finishedJob()
    await store.addTaskPhotos('eyad', taskId, [photo()])
    expect(storage.getItem(DEMO_KEY)).not.toContain('photos')
    expect((await createDemoStore(storage, () => NOW).load()).photos).toEqual([])
  })
})

describe('job history (Phase 6)', () => {
  const all = { since: null, before: null, type: null, askedBy: null, groomer: null, rego: null, flaggedOnly: false }

  it('pages of 50, newest first, with "more" until the end', async () => {
    const first = await store.loadHistory(all, 0)
    expect(first.rows.length).toBeLessThanOrEqual(HISTORY_PAGE)
    const times = first.rows.map((r) => Date.parse(r.at))
    expect(times).toEqual([...times].sort((a, b) => b - a))
    const everything = historyRows((await store.load()).tasks, (await store.load()).log)
    expect(first.more).toBe(everything.length > HISTORY_PAGE)
    expect(first.rows).toEqual(everything.slice(0, HISTORY_PAGE))
  })

  it('applies the filters', async () => {
    const { rows } = await store.loadHistory({ ...all, flaggedOnly: true }, 0)
    expect(rows.length).toBeGreaterThan(0)
    expect(rows.every((r) => r.flagged)).toBe(true)
  })

  it("lists a car's status changes, newest first", async () => {
    const { taskId } = await store.createTask('rosie', { ...draft, rego: 'GBA101' })
    await store.cancelTask('rosie', taskId!)
    const changes = await store.carStatusLog('GBA101')
    expect(changes.slice(0, 2).map((e) => e.action)).toEqual(['car_status', 'car_status'])
    expect(changes.every((e) => e.rego === 'GBA101' && e.action === 'car_status')).toBe(true)
  })
})

describe('subscribe', () => {
  it('tells the app when another tab changes the demo data, and stops after unsubscribing', () => {
    let calls = 0
    const stop = store.subscribe(() => calls++)
    window.dispatchEvent(new StorageEvent('storage', { key: DEMO_KEY }))
    window.dispatchEvent(new StorageEvent('storage', { key: 'some-other-app' }))
    expect(calls).toBe(1)
    stop()
    window.dispatchEvent(new StorageEvent('storage', { key: DEMO_KEY }))
    expect(calls).toBe(1)
  })
})

describe('departments (Phase 36)', () => {
  it('the sample groomers have no department yet, and an old saved Groomers team reads as none', async () => {
    expect((await store.load()).staff.filter((s) => s.role === 'groomer').map((s) => s.team)).toEqual([null, null])
    const saved = await store.load()
    storage.setItem(DEMO_KEY, JSON.stringify({ ...saved, staff: saved.staff.map((s) => (s.role === 'groomer' ? { ...s, team: 'groomers' } : s)) }))
    expect((await createDemoStore(storage, () => NOW).load()).staff.filter((s) => s.team === 'groomers')).toEqual([])
  })

  it('Mia (used cars) adds a groomer to her department, and looks after them; never into another department, never a manager', async () => {
    const mia = createDemoStore(storage, () => NOW, { mia: true })
    const { state } = await mia.addStaff('mia', { name: 'Gus', role: 'groomer', email: 'gus@example.com', team: 'used_cars' })
    const gus = state.staff.find((s) => s.name === 'Gus')!
    expect(gus).toMatchObject({ role: 'groomer', team: 'used_cars' })
    expect((await mia.setStaffActive('mia', gus.id, false)).staff.find((s) => s.id === gus.id)?.active).toBe(false)
    await expect(mia.addStaff('mia', { name: 'Bo', role: 'groomer', email: 'bo@example.com', team: 'new_cars' })).rejects.toThrow('You can only add people to your own department.')
    await expect(mia.addStaff('mia', { name: 'Bo', role: 'team_manager', email: 'bo@example.com', team: 'used_cars' })).rejects.toThrow('You are not allowed to do that.')
    await expect(mia.setStaffActive('mia', 'eyad', false)).rejects.toThrow('You can only change people in your own department.')
    await expect(mia.setStaffTeam('mia', gus.id, 'new_cars')).rejects.toThrow('You are not allowed to do that.')
  })

  it('RJ puts a groomer in a department, never Service; nobody picks Groomers', async () => {
    expect((await store.setStaffTeam('rj', 'eyad', 'used_cars')).staff.find((s) => s.id === 'eyad')?.team).toBe('used_cars')
    await expect(store.setStaffTeam('rj', 'eyad', 'service')).rejects.toThrow('The Service department is for mechanics and its department manager.')
    await expect(store.setStaffTeam('rj', 'rosie', 'groomers')).rejects.toThrow('There is no Groomers department any more. Pick New cars, Used cars or Service.')
  })

  it("every job records the sender's department, and the Reports table counts by sending and receiving department", async () => {
    const day = format(new TZDate(NOW, YARD_TZ), 'yyyy-MM-dd')
    const before = await store.departmentReport('rj', day, day)
    const sent = await store.createTask('rosie', { ...draft, type: 'Other', details: 'For Kiz', team: 'service', assignedTo: null })
    expect(byId(sent.state, sent.taskId!).senderTeam).toBe('used_cars')
    const after = await store.departmentReport('rj', day, day)
    const cell = (rows: typeof after) => rows.find((r) => r.senderTeam === 'used_cars' && r.receiverTeam === 'service')?.jobs ?? 0
    expect(cell(after)).toBe(cell(before) + 1)
    await expect(store.departmentReport('rosie', day, day)).rejects.toThrow('You are not allowed to do that.')
    await expect(store.departmentReport('rj', day, '2000-01-01')).rejects.toThrow('Pick a first day on or before the last day.')
  })
})

describe('staff and PINs (Phase 7)', () => {
  const lastLog = (state: AppState) => state.log[state.log.length - 1]

  it('RJ adds someone with a work email: active, rank from role, logged, and Not set up', async () => {
    const { state, notice } = await store.addStaff('rj', { name: '  Ana ', role: 'sales', email: ' Ana@Example.com ' })
    const ana = state.staff.find((s) => s.name === 'Ana')!
    expect(ana).toMatchObject({ role: 'sales', rank: 1, active: true, shiftStatus: 'on_shift' })
    expect(notice).toBeNull()
    expect(await store.notSetUp('rj')).toEqual([ana.id])
    expect((await store.workEmails('rj'))[ana.id]).toBe('ana@example.com')
    expect(lastLog(state).action).toBe('staff_added')
  })

  it('refuses a bad name, a missing or taken email, and anyone but Tracy and RJ, adding nobody; a second groomer is fine (Phase 8)', async () => {
    await expect(store.addStaff('rj', { name: ' ', role: 'sales', email: 'ana@example.com' })).rejects.toThrow('A name needs 1 to 30 characters.')
    await expect(store.addStaff('rj', { name: 'Ana', role: 'sales', email: ' ' })).rejects.toThrow(ADD_NEEDS_EMAIL)
    const { state } = await store.addStaff('tracy', { name: 'Ana', role: 'groomer', email: 'ana@example.com' })
    expect(state.staff.filter((s) => s.role === 'groomer' && s.active).map((s) => s.name)).toEqual(['Eyad', 'Charlie', 'Ana'])
    await expect(store.addStaff('rj', { name: 'Bo', role: 'sales', email: 'ANA@example.com' })).rejects.toThrow('Someone else already has that email.')
    await expect(store.addStaff('rosie', { name: 'Cy', role: 'sales', email: 'cy@example.com' })).rejects.toThrow('You are not allowed to do that.')
    expect((await store.load()).staff.some((s) => s.name === 'Bo' || s.name === 'Cy')).toBe(false)
  })

  it('Tracy renames someone; RJ changes their role; rank follows; Tracy cannot make a manager', async () => {
    let state = await store.updateStaff('tracy', 'rosie', { name: 'Rosie B', role: 'sales' })
    expect(state.staff.find((s) => s.id === 'rosie')).toMatchObject({ name: 'Rosie B', role: 'sales', rank: 1 })
    expect(lastLog(state)).toMatchObject({ staffId: 'tracy', action: 'staff_changed' })
    await expect(store.updateStaff('tracy', 'rosie', { name: 'Rosie B', role: 'manager' })).rejects.toThrow(
      'Only a general manager can change or appoint managers.',
    )
    state = await store.updateStaff('rj', 'rosie', { name: 'Rosie B', role: 'manager' })
    expect(state.staff.find((s) => s.id === 'rosie')).toMatchObject({ role: 'manager', rank: 2 })
  })

  it('turns a login off and back on; nobody can turn themselves off or remove the last GM', async () => {
    let state = await store.setStaffActive('rj', 'martin', false)
    expect(state.staff.find((s) => s.id === 'martin')!.active).toBe(false)
    state = await store.setStaffActive('rj', 'martin', true)
    expect(state.staff.find((s) => s.id === 'martin')!.active).toBe(true)
    await expect(store.setStaffActive('rj', 'rj', false)).rejects.toThrow("You can't turn off your own login.")
    await expect(store.updateStaff('rj', 'rj', { name: 'RJ', role: 'manager' })).rejects.toThrow(
      'There must always be at least one active general manager.',
    )
    await expect(store.updateStaff('tracy', 'rj', { name: 'RJ', role: 'manager' })).rejects.toThrow('Only a general manager can change')
    await expect(store.makeTempPassword('tracy', 'rj', 'new')).rejects.toThrow('Only a general manager can give a manager a temporary password.')
    await expect(store.clearPin('tracy', 'rj')).rejects.toThrow("Only a general manager can reset a manager's PIN.")
  })

  it("the groomer can't be turned off while a job is in progress", async () => {
    const { tasks } = await store.load()
    expect(tasks.some((t) => t.status === 'in_progress' && t.assignedTo === 'eyad')).toBe(false) // others have jobs in progress, Eyad has none
    await store.startTask('eyad', 'today-3')
    await expect(store.setStaffActive('rj', 'eyad', false)).rejects.toThrow("Eyad has a job in progress. Try again once it's finished.")
  })

  it('a turned-off login can do nothing', async () => {
    await store.setStaffActive('rj', 'rosie', false)
    await expect(store.createTask('rosie', draft)).rejects.toThrow('This login is turned off. Ask Tracy or RJ.')
  })

})

describe('passwords and PINs in the demo (Phase 27)', () => {
  let clock: Date
  beforeEach(() => {
    clock = new Date('2026-12-04T10:00:00Z')
    store = createDemoStore(storage, () => clock)
  })
  const PIN = '58203917'
  const OWN = 'kowhai-tide-41'
  const refusal = (fn: () => unknown) => {
    try {
      fn()
    } catch (e) {
      return e instanceof DemoRefusal ? e.code : (e as Error).message
    }
    return 'no refusal'
  }

  /** Adds Jo with a work email and makes her a temporary password. */
  async function newHire() {
    const { state } = await store.addStaff('rj', { name: 'Jo', role: 'sales', email: 'jo@example.com' })
    const jo = state.staff.find((s) => s.name === 'Jo')!.id
    const made = await store.makeTempPassword('rj', jo, 'new')
    return { jo, temporary: made.temporaryPassword, expiresAt: made.expiresAt }
  }

  it('the sample people start set up with no PIN, and only managers see who is not', async () => {
    expect(await store.notSetUp('rj')).toEqual([])
    expect(await store.mySignInWays('rosie')).toEqual({ hasPassword: true, hasPin: false })
    const { jo } = await newHire()
    expect(await store.notSetUp('tracy')).toEqual([jo])
    expect(await store.notSetUp('rosie')).toEqual([])
  })

  it("the sample people share the demo's made-up password, so Change password and Set a PIN can be tried", async () => {
    expect(() => store.logins.setPin('rosie', 'not-it-at-all', PIN)).toThrow(WRONG_PASSWORD)
    store.logins.setPin('rosie', DEMO_PASSWORD, PIN)
    expect(store.logins.pin(PIN)).toBe('rosie')
    store.logins.changePassword('rosie', DEMO_PASSWORD, OWN)
    expect(() => store.logins.changePassword('rosie', DEMO_PASSWORD, 'pohutukawa-77')).toThrow(WRONG_PASSWORD)
    // Someone added in the demo has no such password.
    const { jo } = await newHire()
    expect(() => store.logins.setPin(jo, DEMO_PASSWORD, '73920584')).toThrow(WRONG_PASSWORD)
  })

  it('a temporary password is a fruit and 4 numbers for 48 hours, logged temp_password, and only opens the first-time step', async () => {
    const { temporary, expiresAt } = await newHire()
    expect(temporary).toMatch(/^[a-z]+[0-9]{4}$/)
    expect(expiresAt).toBe('2026-12-06T10:00:00.000Z')
    expect((await store.load()).log.at(-1)).toMatchObject({ staffId: 'rj', action: 'temp_password' })
    expect(store.logins.password(' JO@example.com ', temporary)).toBe('first_time')
    expect(refusal(() => store.logins.password('jo@example.com', 'feijoa0000'))).toBe('invalid_credentials')
    expect(refusal(() => store.logins.password('nobody@example.com', temporary))).toBe('invalid_credentials')
    clock = new Date('2026-12-06T10:00:01Z')
    expect(refusal(() => store.logins.password('jo@example.com', temporary))).toBe('invalid_credentials')
  })

  it('a plain Make refuses over a still-usable temporary password, saying until when; replace makes a new one', async () => {
    const { jo, temporary } = await newHire()
    const thrown = await store.makeTempPassword('rj', jo, 'new').catch((e: unknown) => e)
    expect(thrown).toBeInstanceOf(TempPasswordLive)
    expect((thrown as Error).message).toBe('Jo already has a temporary password. It lasts until Sun 6 Dec at 11:00 pm.')
    const again = await store.makeTempPassword('rj', jo, 'replace')
    expect(refusal(() => store.logins.password('jo@example.com', temporary))).toBe('invalid_credentials')
    expect(store.logins.password('jo@example.com', again.temporaryPassword)).toBe('first_time')
    // Once it has run out, a plain Make works again.
    clock = new Date('2026-12-06T10:00:01Z')
    expect((await store.makeTempPassword('rj', jo, 'new')).temporaryPassword).toMatch(/^[a-z]+[0-9]{4}$/)
    // Replace never touches a password of their own.
    await store.setWorkEmail('rj', 'rosie', 'rosie@example.com')
    await expect(store.makeTempPassword('rj', 'rosie', 'replace')).rejects.toThrow('Rosie has set their own password.')
  })

  it('Remove my PIN needs their password; refused for no PIN or no password of their own, logged pin_reset', async () => {
    const { jo, temporary } = await newHire()
    expect(refusal(() => store.logins.removePin(jo, temporary))).toBe('You need a password of your own before you can remove your PIN.')
    store.logins.firstTime('jo@example.com', temporary, OWN, PIN)
    expect(refusal(() => store.logins.removePin(jo, 'not-mine-99'))).toBe(WRONG_PASSWORD)
    expect(store.logins.pin(PIN)).toBe(jo)
    store.logins.removePin(jo, OWN)
    expect((await store.load()).log.at(-1)).toMatchObject({ staffId: jo, action: 'pin_reset' })
    expect(refusal(() => store.logins.pin(PIN))).toBe('invalid_credentials')
    expect(store.logins.password('jo@example.com', OWN)).toBe(jo)
    expect(refusal(() => store.logins.removePin(jo, OWN))).toBe('You have no PIN to remove.')
    // A sample person with no work email has no way to reset a forgotten password by email, so their PIN stays.
    store.logins.setPin('rosie', DEMO_PASSWORD, '73920584')
    expect(refusal(() => store.logins.removePin('rosie', DEMO_PASSWORD))).toBe('You need a work email before you can remove your PIN. Ask Tracy or RJ.')
  })

  it('five wrong tries void a temporary password; a new one replaces it', async () => {
    const { jo, temporary } = await newHire()
    for (let i = 0; i < 5; i++) refusal(() => store.logins.password('jo@example.com', 'wrong-one'))
    expect(refusal(() => store.logins.password('jo@example.com', temporary))).toBe('invalid_credentials')
    const again = await store.makeTempPassword('rj', jo, 'new')
    expect(store.logins.password('jo@example.com', again.temporaryPassword)).toBe('first_time')
  })

  it('make temporary password: never yourself, the admin, someone set up, or someone with no work email', async () => {
    await expect(store.makeTempPassword('rj', 'rj', 'new')).rejects.toThrow('Use Change password on your Profile.')
    await expect(store.makeTempPassword('rj', 'rosie', 'new')).rejects.toThrow('Rosie has no work email yet. Add their work email first.')
    await store.setWorkEmail('rj', 'rosie', 'rosie@example.com')
    await expect(store.makeTempPassword('rj', 'rosie', 'new')).rejects.toThrow('Rosie has set their own password.')
    await expect(store.makeTempPassword('rosie', 'martin', 'new')).rejects.toThrow('You are not allowed to do that.')
  })

  it('Reset password (Phase 34) removes their own password only: the PIN stays, and it is logged as password_reset', async () => {
    const { jo, temporary } = await newHire()
    store.logins.firstTime('jo@example.com', temporary, OWN, PIN)
    await store.removePassword('rj', jo)
    expect((await store.load()).log.at(-1)).toMatchObject({ staffId: 'rj', action: 'password_reset', targetId: jo })
    expect(await store.notSetUp('rj')).toEqual([jo])
    expect(refusal(() => store.logins.password('jo@example.com', OWN))).toBe('invalid_credentials')
    expect(store.logins.pin(PIN)).toBe(jo)
    expect(await store.mySignInWays(jo)).toEqual({ hasPassword: false, hasPin: true })
    // Asked again, there is no own password left to reset.
    await expect(store.removePassword('rj', jo)).rejects.toThrow('Jo has no password of their own to reset.')
    await expect(store.removePassword('rj', 'rj')).rejects.toThrow('Use Change password on your Profile.')
    await expect(store.removePassword('rj', 'rosie')).rejects.toThrow('Rosie has no work email yet. Add their work email first.')
    await expect(store.removePassword('tracy', 'rj')).rejects.toThrow("Only a general manager can reset a manager's password.")
  })

  it('own work email (Phase 34): the current password, then the demo code; a taken address looks the same', async () => {
    await store.setWorkEmail('tracy', 'rosie', 'rosie@example.com')
    expect(() => store.logins.emailChangeSend('rj', 'rj@example.com', 'nope')).toThrow(WRONG_PASSWORD)
    expect(store.logins.emailChangeSend('rj', 'ROSIE@example.com', DEMO_PASSWORD)).toContain(DEMO_EMAIL_CODE)
    expect(() => store.logins.emailChangeConfirm('rj', DEMO_EMAIL_CODE)).toThrow("That code didn't work.")
    expect(store.logins.emailChangeSend('rj', ' RJ@example.com ', DEMO_PASSWORD)).toContain('rj@example.com')
    expect(() => store.logins.emailChangeConfirm('rj', '11111111')).toThrow("That code didn't work.")
    expect(store.logins.emailChangeConfirm('rj', DEMO_EMAIL_CODE)).toBe('rj@example.com')
    expect(await store.workEmails('rj')).toMatchObject({ rj: 'rj@example.com' })
    expect((await store.load()).log.at(-1)).toMatchObject({ staffId: 'rj', action: 'email_changed', targetId: 'rj' })
    expect(() => store.logins.emailChangeSend('rj', 'rj@example.com', DEMO_PASSWORD)).toThrow("That's already your work email.")
    expect(() => store.logins.emailChangeSend('rj', 'rj', DEMO_PASSWORD)).toThrow("That doesn't look like an email address.")
  })

  it('Forgot password (Phase 34): the demo code and a rule-passing password replace the password, keep the PIN, and are logged', async () => {
    const { jo, temporary } = await newHire()
    store.logins.firstTime('jo@example.com', temporary, OWN, PIN)
    const NEW = 'tui-and-kiwi-77'
    expect(() => store.logins.resetPassword('jo@example.com', '11111111', NEW)).toThrow("That code didn't work.")
    expect(() => store.logins.resetPassword('nobody@example.com', DEMO_EMAIL_CODE, NEW)).toThrow("That code didn't work.")
    expect(() => store.logins.resetPassword('jo@example.com', DEMO_EMAIL_CODE, '12345678')).toThrow("A password can't be only numbers.")
    expect(store.logins.resetPassword(' JO@example.com ', DEMO_EMAIL_CODE, NEW)).toBe(jo)
    expect(refusal(() => store.logins.password('jo@example.com', OWN))).toBe('invalid_credentials')
    expect(store.logins.password('jo@example.com', NEW)).toBe(jo)
    expect(store.logins.pin(PIN)).toBe(jo)
    expect((await store.load()).log.at(-1)).toMatchObject({ staffId: jo, action: 'password_reset', targetId: jo })
  })

  it("the first-time step checks the password and PIN rules, then signs them in with both, logged password_set", async () => {
    const { jo, temporary } = await newHire()
    expect(refusal(() => store.logins.firstTime('jo@example.com', temporary, '12345678901', PIN))).toBe('weak_password')
    expect(refusal(() => store.logins.firstTime('jo@example.com', temporary, OWN, '12345678'))).toBe('weak_pin')
    expect(refusal(() => store.logins.firstTime('jo@example.com', 'feijoa0000', OWN, PIN))).toBe('invalid_credentials')
    expect(store.logins.firstTime('jo@example.com', temporary, OWN, PIN)).toBe(jo)
    expect((await store.load()).log.at(-1)).toMatchObject({ staffId: jo, action: 'password_set' })
    expect(await store.notSetUp('rj')).toEqual([])
    expect(await store.mySignInWays(jo)).toEqual({ hasPassword: true, hasPin: true })
    expect(store.logins.password('jo@example.com', OWN)).toBe(jo)
    expect(store.logins.pin(PIN)).toBe(jo)
    // The temporary password is used up.
    expect(refusal(() => store.logins.password('jo@example.com', temporary))).toBe('invalid_credentials')
  })

  it('the PIN is optional, and a PIN someone else has is refused with nothing saved', async () => {
    const first = await newHire()
    store.logins.firstTime('jo@example.com', first.temporary, OWN, PIN)
    const { state } = await store.addStaff('rj', { name: 'Ana', role: 'sales', email: 'ana@example.com' })
    const ana = state.staff.find((s) => s.name === 'Ana')!.id
    const { temporaryPassword } = await store.makeTempPassword('rj', ana, 'new')
    expect(refusal(() => store.logins.firstTime('ana@example.com', temporaryPassword, OWN, PIN))).toBe('pin_taken')
    expect(await store.notSetUp('rj')).toEqual([ana])
    expect(store.logins.firstTime('ana@example.com', temporaryPassword, OWN, null)).toBe(ana)
    expect(await store.mySignInWays(ana)).toEqual({ hasPassword: true, hasPin: false })
  })

  it('change password and set a PIN need the password now', async () => {
    const { jo, temporary } = await newHire()
    store.logins.firstTime('jo@example.com', temporary, OWN, null)
    expect(refusal(() => store.logins.changePassword(jo, 'not-mine-99', 'pohutukawa-7'))).toBe(WRONG_PASSWORD)
    expect(refusal(() => store.logins.changePassword(jo, OWN, 'short'))).toBe(PASSWORD_WORDS.short)
    store.logins.changePassword(jo, OWN, 'pohutukawa-7')
    expect(store.logins.password('jo@example.com', 'pohutukawa-7')).toBe(jo)
    expect(refusal(() => store.logins.setPin(jo, OWN, PIN))).toBe(WRONG_PASSWORD)
    store.logins.setPin(jo, 'pohutukawa-7', PIN)
    expect(store.logins.pin(PIN)).toBe(jo)
    expect(refusal(() => store.logins.pin('99999999'))).toBe('invalid_credentials')
  })

  it("Reset PIN removes only the PIN, logged pin_reset; refused with no PIN or no password of their own", async () => {
    const { jo, temporary } = await newHire()
    await expect(store.clearPin('rj', jo)).rejects.toThrow('They have no PIN to reset.')
    store.logins.firstTime('jo@example.com', temporary, OWN, PIN)
    const state = await store.clearPin('tracy', jo)
    expect(state.log.at(-1)).toMatchObject({ staffId: 'tracy', action: 'pin_reset' })
    expect(await store.mySignInWays(jo)).toEqual({ hasPassword: true, hasPin: false })
    expect(store.logins.password('jo@example.com', OWN)).toBe(jo)
    await expect(store.clearPin('tracy', 'tracy')).rejects.toThrow('Use Change PIN on your Profile.')
    // Without a work email there is no Reset password to fall back on, so the PIN stays.
    store.logins.setPin('rosie', DEMO_PASSWORD, '73920584')
    await expect(store.clearPin('rj', 'rosie')).rejects.toThrow('Rosie has no work email yet. Add their work email first.')
  })

  it('Unlock sign-in: the rules and words of unlock_sign_in, logged sign_in_unlocked', async () => {
    const state = await store.unlockSignIn('tracy', 'rosie')
    expect(state.log.at(-1)).toMatchObject({ staffId: 'tracy', action: 'sign_in_unlocked', targetId: 'rosie' })
    await expect(store.unlockSignIn('tracy', 'tracy')).rejects.toThrow('Ask someone else to unlock your sign-in.')
    await expect(store.unlockSignIn('tracy', 'rj')).rejects.toThrow("Only a general manager can unlock a manager's sign-in.")
    await expect(store.unlockSignIn('rosie', 'tracy')).rejects.toThrow('You are not allowed to do that.')
  })

  it('turning a login off voids its temporary password; Reset demo data forgets every password and PIN', async () => {
    const { jo, temporary } = await newHire()
    await store.setStaffActive('rj', jo, false)
    await store.setStaffActive('rj', jo, true)
    expect(refusal(() => store.logins.password('jo@example.com', temporary))).toBe('invalid_credentials')
    await store.reset('rj')
    expect(await store.notSetUp('rj')).toEqual([])
  })
})

describe('work emails and the ready email switch (Phase 10)', () => {
  it('sample people have no email and the switch off', async () => {
    expect(await store.myProfile('rosie')).toEqual({ workEmail: null, emailReadyAlerts: false, alerts: SALES_ALERTS })
    expect(await store.workEmails('rj')).toEqual({})
  })

  it('Tracy sets an email (trimmed, lower-case, logged without it) and clears it with blank', async () => {
    const state = await store.setWorkEmail('tracy', 'rosie', ' Rosie@Example.com ')
    expect(state.log.at(-1)).toMatchObject({ staffId: 'tracy', action: 'staff_changed', note: null })
    expect(JSON.stringify(state)).not.toContain('example.com')
    expect(await store.myProfile('rosie')).toEqual({ workEmail: 'rosie@example.com', emailReadyAlerts: false, alerts: SALES_ALERTS })
    // As set_work_email: without a PIN, the work email is her only way in, so it can't be cleared; with one, it can.
    await expect(store.setWorkEmail('tracy', 'rosie', '  ')).rejects.toThrow("Rosie signs in with this email. Give them a new one, don't clear it.")
    store.logins.setPin('rosie', DEMO_PASSWORD, '73920584')
    await store.setWorkEmail('tracy', 'rosie', '  ')
    expect(await store.myProfile('rosie')).toEqual({ workEmail: null, emailReadyAlerts: false, alerts: SALES_ALERTS })
  })

  it('Tracy and RJ read everyone; anyone else reads only their own', async () => {
    await store.setWorkEmail('rj', 'rosie', 'rosie@example.com')
    await store.setWorkEmail('rj', 'tracy', 'tracy@example.com')
    expect(await store.workEmails('tracy')).toEqual({ rosie: 'rosie@example.com', tracy: 'tracy@example.com' })
    expect(await store.workEmails('rosie')).toEqual({ rosie: 'rosie@example.com' })
    expect(await store.workEmails('martin')).toEqual({})
  })

  it('same rank rules as other staff changes, and an email belongs to one person', async () => {
    await expect(store.setWorkEmail('rosie', 'martin', 'm@example.com')).rejects.toThrow('You are not allowed to do that.')
    await expect(store.setWorkEmail('tracy', 'rj', 'rj@example.com')).rejects.toThrow('Only a general manager can change or appoint managers.')
    await expect(store.setWorkEmail('tracy', 'rosie', 'rosie@example')).rejects.toThrow("That doesn't look like an email address.")
    await store.setWorkEmail('tracy', 'rosie', 'rosie@example.com')
    await expect(store.setWorkEmail('rj', 'martin', 'ROSIE@example.com')).rejects.toThrow('Someone else already has that email.')
  })

  it('nobody sets their own work email on the Staff page (Phase 34: Profile, by code)', async () => {
    await expect(store.setWorkEmail('tracy', 'tracy', 'tracy@example.com')).rejects.toThrow('Change your own work email on your Profile.')
    await expect(store.setWorkEmail('rj', 'rj', 'rj@example.com')).rejects.toThrow('Change your own work email on your Profile.')
    expect(await store.workEmails('rj')).toEqual({})
  })

  it('each person switches only their own ready emails, and the email stays', async () => {
    await store.setWorkEmail('rj', 'rosie', 'rosie@example.com')
    expect(await store.setEmailReadyAlerts('rosie', true)).toEqual({ workEmail: 'rosie@example.com', emailReadyAlerts: true, alerts: SALES_ALERTS })
    expect(await store.myProfile('martin')).toEqual({ workEmail: null, emailReadyAlerts: false, alerts: SALES_ALERTS })
    await store.setWorkEmail('rj', 'rosie', 'rosie2@example.com')
    expect(await store.myProfile('rosie')).toEqual({ workEmail: 'rosie2@example.com', emailReadyAlerts: true, alerts: SALES_ALERTS })
  })

  it('a reset clears them', async () => {
    await store.setWorkEmail('rj', 'rosie', 'rosie@example.com')
    await store.reset('rj')
    expect(await store.workEmails('rj')).toEqual({})
  })
})

describe('alert switches (2 Dec 2026)', () => {
  it('each person switches only their own, and the others keep the defaults', async () => {
    const after = await store.setAlertSetting('eyad', 'push_new_job', false)
    expect(after.alerts).toEqual({ ...DEFAULT_ALERT_SETTINGS, push_new_job: false })
    await store.setAlertSetting('eyad', 'email_reminders', true)
    expect((await store.myProfile('eyad')).alerts).toEqual({ ...DEFAULT_ALERT_SETTINGS, push_new_job: false, email_reminders: true })
    expect((await store.myProfile('charlie')).alerts).toEqual(DEFAULT_ALERT_SETTINGS)
  })

  it('keeps the work email and car-ready switch, and survives a work email change', async () => {
    await store.setWorkEmail('rj', 'rosie', 'rosie@example.com')
    await store.setEmailReadyAlerts('rosie', true)
    await store.setAlertSetting('rosie', 'push_my_requests', false)
    await store.setWorkEmail('rj', 'rosie', 'rosie2@example.com')
    expect(await store.myProfile('rosie')).toEqual({
      workEmail: 'rosie2@example.com',
      emailReadyAlerts: true,
      alerts: { ...SALES_ALERTS, push_my_requests: false },
    })
  })

  it('same refusals as the database: unknown switches, the admin email ones, turned-off logins', async () => {
    await expect(store.setAlertSetting('rosie', 'push_everything' as never, true)).rejects.toThrow('Unknown alert setting.')
    const admin = createDemoStore(storage, () => NOW, { admin: true })
    await expect(admin.setAlertSetting(ADMIN.id, 'email_reminders', true)).rejects.toThrow('The admin login has no email alerts.')
    expect((await admin.setAlertSetting(ADMIN.id, 'push_flagged', false)).alerts.push_flagged).toBe(false)
    await store.setStaffActive('rj', 'martin', false)
    await expect(store.setAlertSetting('martin', 'push_reminders', false)).rejects.toThrow('This login is turned off. Ask Tracy or RJ.')
  })

  it('a profile stored before the switches reads as the defaults', async () => {
    storage.setItem(`${DEMO_KEY}-emails`, JSON.stringify({ rosie: { workEmail: 'rosie@example.com', emailReadyAlerts: true } }))
    expect(await store.myProfile('rosie')).toEqual({ workEmail: 'rosie@example.com', emailReadyAlerts: true, alerts: SALES_ALERTS })
  })
})

describe('more than one groomer (Phase 8)', () => {
  const lastLog = (state: AppState) => state.log[state.log.length - 1]

  it('claim: Charlie takes the Any-groomer job, Eyad is told who has it, and it is logged', async () => {
    const state = await store.claimTask('charlie', 'today-5')
    expect(byId(state, 'today-5')).toMatchObject({ status: 'in_progress', assignedTo: 'charlie' })
    expect(lastLog(state)).toMatchObject({ action: 'claimed', staffId: 'charlie', taskId: 'today-5', rego: 'GBC838' })
    await expect(store.claimTask('eyad', 'today-5')).rejects.toThrow("Charlie's already on it.")
    await expect(store.claimTask('eyad', 'today-4')).rejects.toThrow('That job is for Charlie.')
    await expect(store.claimTask('rosie', 'today-5')).rejects.toThrow('You are not allowed to do that.')
    await expect(store.startTask('eyad', 'today-4')).rejects.toThrow("That job isn't in your queue.")
    await expect(store.finishTask('eyad', 'today-5')).rejects.toThrow('Only your job in progress can be finished.')
    // Starting another pauses the one he took (Phase 38).
    expect(byId(await store.startTask('charlie', 'today-4'), 'today-5')).toMatchObject({ status: 'queued', assignedTo: 'charlie', pausedAt: expect.any(String) })
  })

  it('release: only Tracy and RJ, in-progress jobs only, to the same groomer, another or Any', async () => {
    await store.startTask('eyad', 'today-3')
    await expect(store.releaseTask('rosie', 'today-3', null)).rejects.toThrow('You are not allowed to do that.')
    await expect(store.releaseTask('tracy', 'today-4', null)).rejects.toThrow('Only a job in progress can be put back.')
    const state = await store.releaseTask('tracy', 'today-3', 'charlie')
    expect(byId(state, 'today-3')).toMatchObject({ status: 'queued', startedAt: null, assignedTo: 'charlie' })
    expect(lastLog(state)).toMatchObject({ action: 'released', staffId: 'tracy', taskId: 'today-3' })
  })

  it('create and edit honour For, and refuse a groomer who is not on the board', async () => {
    const { state, taskId } = await store.createTask('rosie', { ...draft, assignedTo: null })
    expect(byId(state, taskId!).assignedTo).toBeNull()
    await expect(store.createTask('rosie', { ...draft, assignedTo: 'rosie' })).rejects.toThrow("Pick a groomer who's on the board, or Any groomer.")
    const edited = await store.updateTask('rosie', taskId!, { ...draft, assignedTo: 'charlie', scheduledFor: null }, null)
    expect(byId(edited, taskId!).assignedTo).toBe('charlie')
  })

  it('Off, Hide and a role change move queued jobs to Any groomer, one reassigned row each', async () => {
    let state = await store.setShiftStatus('charlie', 'off')
    expect(byId(state, 'today-4').assignedTo).toBeNull()
    expect(lastLog(state)).toMatchObject({ action: 'reassigned', staffId: 'charlie', taskId: 'today-4', note: 'Charlie is off' })
    await store.setShiftStatus('charlie', 'on_shift')
    state = await store.setStaffActive('tracy', 'eyad', false)
    expect(byId(state, 'today-3').assignedTo).toBeNull()
    expect(lastLog(state)).toMatchObject({ action: 'reassigned', note: 'Eyad is no longer on the board' })
    state = await store.updateStaff('rj', 'charlie', { name: 'Charlie', role: 'sales' })
    expect(state.log.filter((e) => e.action === 'reassigned')).toHaveLength(2)
  })

  it('a break moves nothing', async () => {
    const state = await store.setShiftStatus('charlie', 'on_break')
    expect(byId(state, 'today-4').assignedTo).toBe('charlie')
  })

  it('a move into a different bay is car_moved with where it went; other saves and removals have no note (as save_car)', async () => {
    const car = { ...draftOf(CARS[0]), yardId: 'st-david', slot: 'M1-2' }
    let state = await store.editCar('eyad', 'GBA101', car)
    expect(lastLog(state)).toMatchObject({ action: 'car_moved', rego: 'GBA101', note: 'St David St, middle row 1, bay 2' })
    state = await store.editCar('eyad', 'GBA101', car)
    expect(lastLog(state)).toMatchObject({ action: 'car_saved', rego: 'GBA101', note: null })
    state = await store.editCar('eyad', 'GBA101', { ...car, yardId: null, slot: null })
    expect(lastLog(state)).toMatchObject({ action: 'car_saved', note: null })
    state = await store.editCar('eyad', 'GBA101', car)
    expect(lastLog(state)).toMatchObject({ action: 'car_moved', note: 'St David St, middle row 1, bay 2' })
    state = await store.removeCar('eyad', 'GBA101')
    expect(lastLog(state)).toMatchObject({ action: 'car_removed', note: null })
    const history = await store.carStatusLog('GBA101')
    expect(history.map((e) => e.action)).toEqual(['car_removed', 'car_moved', 'car_saved', 'car_saved', 'car_moved'])
  })

  it('moveCar changes only the place and logs where the car went (Phase 37)', async () => {
    const before = carOf(await store.load(), 'GBA101')!
    const state = await store.moveCar('rosie', 'GBA101', { yardId: before.yardId, slot: before.slot }, { yardId: 'st-david', slot: 'M1-2' })
    expect(carOf(state, 'GBA101')).toEqual({ ...before, yardId: 'st-david', slot: 'M1-2', awayNote: null, changedAt: expect.any(String) })
    expect(lastLog(state)).toMatchObject({ action: 'car_moved', rego: 'GBA101', staffId: 'rosie', note: 'St David St, middle row 1, bay 2' })
    // The same place again is no move: nothing is written or logged.
    const again = await store.moveCar('rosie', 'GBA101', { yardId: 'st-david', slot: 'M1-2' }, { yardId: 'st-david', slot: 'M1-2' })
    expect(again.log).toHaveLength(state.log.length)
  })

  it("moveCar refuses in the database's words, and the car stays put (Phase 37)", async () => {
    const at = { yardId: CARS[0].yardId, slot: CARS[0].slot }
    const to = (yardId: string | null, slot: string | null) => store.moveCar('eyad', 'GBA101', at, { yardId, slot })
    const taken = CARS.find((c) => c.rego === 'GBA202')!
    await expect(to(taken.yardId, taken.slot)).rejects.toThrow(`Slot ${taken.slot} is taken by GBA202.`)
    await expect(to('moorhouse', 'Z9-9')).rejects.toThrow('No slot Z9-9 in yard moorhouse.')
    await expect(to('moorhouse', null)).rejects.toThrow('A parked car needs both a yard and a slot.')
    await expect(store.moveCar('eyad', 'ZZZ999', at, { yardId: 'st-david', slot: 'M1-2' })).rejects.toThrow('Unknown car: ZZZ999')
    await to('st-david', 'M1-2')
    await expect(to('moorhouse', 'M2-1')).rejects.toThrow('GBA101 has moved since. Look again.')
    expect(carOf(await store.load(), 'GBA101')).toMatchObject({ yardId: 'st-david', slot: 'M1-2' })
  })

  it('an edit that left the place alone never moves the car back (Phase 37)', async () => {
    const form = { ...draftOf(CARS[0]), make: 'Toyota Yaris GR', samePlace: true }
    await store.moveCar('rosie', 'GBA101', { yardId: CARS[0].yardId, slot: CARS[0].slot }, { yardId: 'st-david', slot: 'M1-2' })
    const state = await store.editCar('eyad', 'GBA101', form)
    expect(carOf(state, 'GBA101')).toMatchObject({ make: 'Toyota Yaris GR', yardId: 'st-david', slot: 'M1-2' })
  })

  it('a new car is car_saved even when it goes straight into a bay', async () => {
    const state = await store.addCar('eyad', carDraft({ rego: 'TST102', make: 'Toyota Yaris', colour: 'Red', yardId: 'st-david', slot: 'M1-2' }))
    expect(lastLog(state)).toMatchObject({ action: 'car_saved', rego: 'TST102', note: null })
  })
})

describe('the demo admin (Phase 13)', () => {
  const adminStore = () => createDemoStore(storage, () => NOW, { admin: true })

  it('is off by default, and added only when asked for', async () => {
    expect((await store.load()).staff.some((s) => s.role === 'admin')).toBe(false)
    expect((await adminStore().load()).staff.find((s) => s.role === 'admin')).toMatchObject({ id: ADMIN.id })
    // The same storage without the switch drops it again.
    expect((await createDemoStore(storage, () => NOW).load()).staff.some((s) => s.role === 'admin')).toBe(false)
  })

  it('claims an Any groomer job, finishes it and takes photos on it', async () => {
    const admin = adminStore()
    const any = (await admin.load()).tasks.find((t) => t.status === 'queued' && t.assignedTo === null)!
    let state = await admin.claimTask(ADMIN.id, any.id)
    expect(byId(state, any.id)).toMatchObject({ status: 'in_progress', assignedTo: ADMIN.id })
    state = await admin.finishTask(ADMIN.id, any.id, {})
    expect(byId(state, any.id).status).toBe('done')
    state = await admin.addTaskPhotos(ADMIN.id, any.id, [new Blob(['x'])])
    expect(state.photos).toHaveLength(1)
  })

  it('does everything the office can, and can act on a general manager', async () => {
    const admin = adminStore()
    await expect(admin.createTask(ADMIN.id, draft)).resolves.toBeTruthy()
    await expect(admin.updateStaff(ADMIN.id, 'rj', { name: 'RJ', role: 'gm' })).resolves.toBeTruthy()
    // The rank check passes; RJ just has no PIN.
    await expect(admin.clearPin(ADMIN.id, 'rj')).rejects.toThrow('They have no PIN to reset.')
  })

  it('refuses every change to an admin, from a general manager or from another admin', async () => {
    const admin = adminStore()
    const refused = 'This login is managed by KP Enterprise.'
    await expect(admin.updateStaff('rj', ADMIN.id, { name: 'Karlos', role: 'sales' })).rejects.toThrow(refused)
    await expect(admin.setStaffActive('rj', ADMIN.id, false)).rejects.toThrow(refused)
    await expect(admin.makeTempPassword('rj', ADMIN.id, 'new')).rejects.toThrow(refused)
    await expect(admin.clearPin('rj', ADMIN.id)).rejects.toThrow(refused)
    await expect(admin.setWorkEmail('rj', ADMIN.id, 'k@example.nz')).rejects.toThrow(refused)
    await expect(admin.setStaffActive(ADMIN.id, ADMIN.id, false)).rejects.toThrow(refused)
    await expect(admin.setWorkEmail(ADMIN.id, ADMIN.id, 'k@example.nz')).rejects.toThrow(refused)
    await expect(admin.addStaff('rj', { name: 'Kay', role: 'admin', email: 'kay@example.com' })).rejects.toThrow(refused)
  })

  it("a job the admin cancelled shows when it was cancelled in staff History, whose log has none of the admin's rows (Phase 26)", async () => {
    const admin = adminStore()
    const { taskId } = await admin.createTask('rosie', draft)
    const later = createDemoStore(storage, () => new Date('2026-11-24T11:00:00'), { admin: true })
    await later.cancelTask(ADMIN.id, taskId!)
    const all = { since: null, before: null, type: null, askedBy: null, groomer: null, rego: null, flaggedOnly: false }
    const row = (await later.loadHistory(all, 0, 'rj')).rows.find((r) => r.id === taskId)
    expect(row?.at).toBe(new Date('2026-11-24T11:00:00').toISOString())
  })

  it('nobody else can be named Office, what staff see for the admin', async () => {
    await expect(store.addStaff('rj', { name: 'Off-ice', role: 'sales', email: 'o@example.com' })).rejects.toThrow(OFFICE_NAME_PROBLEM)
    await expect(store.updateStaff('rj', 'rosie', { name: 'office', role: 'sales' })).rejects.toThrow(OFFICE_NAME_PROBLEM)
  })

  it('Reset demo data is for RJ and the admin only', async () => {
    const admin = adminStore()
    await expect(admin.reset('tracy')).rejects.toThrow('You are not allowed to do that.')
    await expect(admin.reset(ADMIN.id)).resolves.toBeTruthy()
    await expect(admin.reset('rj')).resolves.toBeTruthy()
  })
})

describe('booked jobs (Phase 14)', () => {
  const tomorrow = '2026-11-25'
  const book = (day: string | null) => store.createTask('rosie', { ...draft, scheduledFor: day })
  const changes = { details: 'x', rego: null, priority: null, startBy: null, doneBy: null, assignedTo: 'eyad', scheduledFor: tomorrow as string | null }

  it('stores the booked day and refuses a start before its day', async () => {
    const { state, taskId } = await book(tomorrow)
    expect(byId(state, taskId!).scheduledFor).toBe(tomorrow)
    await expect(store.startTask('eyad', taskId!)).rejects.toThrow(/booked for Wednesday 25 November/)
    const onTheDay = createDemoStore(storage, () => new Date('2026-11-25T00:30:00'))
    expect(byId(await onTheDay.startTask('eyad', taskId!), taskId!).status).toBe('in_progress')
  })

  it('does not ask the busy question for a booked job', async () => {
    const first = await store.createTask('rosie', draft)
    await store.startTask('eyad', first.taskId!)
    await expect(book(null)).rejects.toThrow(/busy/)
    await expect(book(tomorrow)).resolves.toMatchObject({ taskId: expect.any(String) })
  })

  it('refuses a past day and more than 90 days ahead; allows today and day 90', async () => {
    await expect(book('2026-11-23')).rejects.toThrow("A job can't be booked for a day that has passed.")
    await expect(book('2027-02-23')).rejects.toThrow('A job can be booked up to 90 days ahead.')
    await expect(book('2027-02-22')).resolves.toBeDefined()
    await expect(book('2026-11-24')).resolves.toBeDefined()
  })

  it('edit keeps the day when it is sent back as it was, changes it, clears it, and checks only a changed day', async () => {
    const { taskId } = await book(tomorrow)
    let state = await store.updateTask('rosie', taskId!, changes, null)
    expect(byId(state, taskId!).scheduledFor).toBe(tomorrow)
    state = await store.updateTask('rosie', taskId!, { ...changes, scheduledFor: '2026-11-30' }, byId(state, taskId!).editedAt)
    expect(byId(state, taskId!).scheduledFor).toBe('2026-11-30')
    await expect(store.updateTask('rosie', taskId!, { ...changes, scheduledFor: '2026-11-01' }, byId(state, taskId!).editedAt)).rejects.toThrow(/passed/)
    state = await store.updateTask('rosie', taskId!, { ...changes, scheduledFor: null }, byId(state, taskId!).editedAt)
    expect(byId(state, taskId!).scheduledFor).toBeNull()
  })

  it('re-saving an unchanged day that has since passed is allowed', async () => {
    const { taskId } = await book(tomorrow)
    const later = createDemoStore(storage, () => new Date('2026-11-27T09:00:00'))
    expect(byId(await later.updateTask('rosie', taskId!, { ...changes, scheduledFor: tomorrow }, null), taskId!).details).toBe('x')
  })

  it('going Off leaves a booked job with the groomer it names; Hide and a role change still move it', async () => {
    const { taskId } = await store.createTask('rosie', { ...draft, assignedTo: 'charlie', scheduledFor: tomorrow })
    let state = await store.setShiftStatus('charlie', 'off')
    expect(byId(state, taskId!).assignedTo).toBe('charlie')
    expect(state.log.some((e) => e.action === 'reassigned' && e.taskId === taskId)).toBe(false)
    expect(byId(state, 'today-4').assignedTo).toBeNull()
    state = await store.setStaffActive('tracy', 'charlie', false)
    expect(byId(state, taskId!).assignedTo).toBeNull()
    expect(state.log.find((e) => e.action === 'reassigned' && e.taskId === taskId)).toMatchObject({ note: 'Charlie is no longer on the board' })
    const second = await store.createTask('rosie', { ...draft, assignedTo: 'eyad', scheduledFor: tomorrow })
    state = await store.updateStaff('rj', 'eyad', { name: 'Eyad', role: 'sales' })
    expect(byId(state, second.taskId!).assignedTo).toBeNull()
  })

  it('demo data saved before Phase 14 (no booked day) reads as ready now', async () => {
    const { taskId } = await book(null)
    const raw = JSON.parse(storage.getItem(DEMO_KEY)!) as AppState
    for (const t of raw.tasks) delete (t as Partial<typeof t>).scheduledFor
    storage.setItem(DEMO_KEY, JSON.stringify(raw))
    expect(byId(await store.load(), taskId!).scheduledFor).toBeNull()
  })
})

describe('database review fixes (Phase 36)', () => {
  const statusOf = (state: AppState, rego: string) => state.cars.find((c) => c.rego === rego)?.status
  const service = { ...draft, type: 'Service' as const, rego: 'GBA101', assignedTo: null, team: 'service' as const, details: 'Brake pads' }

  it('a Groom then a Service job on a Ready car ends Ready whichever is cancelled first', async () => {
    for (const groomFirst of [true, false]) {
      store = createDemoStore(memoryStorage(), () => NOW)
      const groom = await store.createTask('rosie', { ...draft, rego: 'GBA101' })
      const svc = await store.createTask('rosie', service)
      expect(statusOf(svc.state, 'GBA101')).toBe('needs_service')
      expect(byId(svc.state, svc.taskId!).statusBefore).toBe('ready')
      const [one, two] = groomFirst ? [groom.taskId!, svc.taskId!] : [svc.taskId!, groom.taskId!]
      await store.cancelTask('rosie', one)
      expect(statusOf(await store.cancelTask('rosie', two), 'GBA101')).toBe('ready')
    }
  })

  it('a Service job sent first, then a Groom, ends Ready whichever is cancelled first', async () => {
    for (const serviceFirst of [true, false]) {
      store = createDemoStore(memoryStorage(), () => NOW)
      const svc = await store.createTask('rosie', service)
      const groom = await store.createTask('rosie', { ...draft, rego: 'GBA101' })
      const [one, two] = serviceFirst ? [svc.taskId!, groom.taskId!] : [groom.taskId!, svc.taskId!]
      await store.cancelTask('rosie', one)
      expect(statusOf(await store.cancelTask('rosie', two), 'GBA101')).toBe('ready')
    }
  })

  it('finishing one job leaves the other to bring the car back to what the finished one left', async () => {
    await store.cancelTask('tracy', 'today-8') // the sample has Kiz on a job in progress; free them for this test
    const svc = await store.createTask('rosie', service)
    const groom = await store.createTask('rosie', { ...draft, rego: 'GBA101' })
    await store.claimTask('kiz', svc.taskId!)
    const done = await store.finishTask('kiz', svc.taskId!)
    expect(statusOf(done, 'GBA101')).toBe('needs_groom')
    expect(byId(done, groom.taskId!).statusBefore).toBe('ready') // what it was before the Service job (Phase 38)
    expect(statusOf(await store.cancelTask('rosie', groom.taskId!), 'GBA101')).toBe('ready')
  })

  it('any open job blocks removing a car, with the pick-up words', async () => {
    await store.createTask('rosie', { ...draft, type: 'Other', rego: 'GBA101' })
    await expect(store.removeCar('eyad', 'GBA101')).rejects.toThrow('GBA101 still has a job waiting. Finish or remove it first.')
  })

  it('removing a car checks sold, then unavailable, then open jobs, as the database does', async () => {
    await store.createTask('rosie', { ...draft, type: 'Other', rego: 'GBA525' })
    await expect(store.removeCar('eyad', 'GBA525')).rejects.toThrow('GBA525 is unavailable. Ask sales or a manager to remove it.')
    await expect(store.removeCar('rosie', 'GBA525')).rejects.toThrow('GBA525 still has a job waiting. Finish or remove it first.')
  })

  it('registering a stock car onto a rego with an open job of the same kind is refused', async () => {
    await store.addCar('eyad', { registered: false, rego: '', stockNo: '40601', newOrUsed: 'used', make: 'Toyota Yaris', colour: 'Silver', bodyType: null, yardId: null, slot: null })
    await store.createTask('rosie', { ...draft, rego: '40601' })
    await store.createTask('rosie', { ...draft, rego: 'REGO2' })
    await expect(store.editCar('rj', '40601', { registered: true, rego: 'REGO2', stockNo: '40601', newOrUsed: 'used', make: 'Toyota Yaris', colour: 'Silver', bodyType: null, yardId: null, slot: null })).rejects.toThrow('REGO2 already has a Groom job waiting.')
  })

  it('a mechanic never leaves Service; hiding one moves their queued jobs to Any mechanic (owner, 16 Dec 2026)', async () => {
    await store.cancelTask('tracy', 'today-7') // the sample has Hemi on a job in progress; free them for this test
    await expect(store.setStaffTeam('rj', 'kiz', 'used_cars')).rejects.toThrow('A mechanic is always in the Service department.')
    const named = await store.createTask('rosie', { ...service, assignedTo: 'hemi' })
    expect(byId(named.state, named.taskId!)).toMatchObject({ team: 'service', assignedTo: 'hemi' })
    const after = await store.setStaffActive('rj', 'hemi', false)
    expect(byId(after, named.taskId!)).toMatchObject({ team: 'service', assignedTo: null })
  })
})

describe('yard blocks (Phase 37)', () => {
  const road = { id: 'b1', yardId: 'moorhouse', kind: 'road' as const, x: 14, y: 300, w: 160, h: 32 }
  const moorhouse = (state: AppState) => layoutOf(state, 'moorhouse')

  it('saves, changes and clears one yard\'s blocks, names cleaned, for every role; other yards keep theirs', async () => {
    const start = await store.load()
    expect(start.blocks).toEqual([])
    await store.saveYardLayout('rj', { ...layoutOf(start, 'st-david'), blocks: [{ ...road, id: 'b9', yardId: 'st-david' }] })
    const saved = await store.saveYardLayout('rosie', { ...moorhouse(start), blocks: [{ ...road, name: ' Drive ' }] })
    expect(moorhouse(saved).blocks).toEqual([{ ...road, name: 'Drive' }])
    // Read again from storage.
    expect(moorhouse(await store.load()).blocks).toEqual([{ ...road, name: 'Drive' }])
    const cleared = await store.saveYardLayout('eyad', { ...moorhouse(saved), blocks: [] })
    expect(cleared.blocks.map((b) => b.id)).toEqual(['b9'])
    const { rows } = await store.layoutHistory('rosie')
    expect(rows.map((r) => layoutChangeLines(r.before, r.after))).toEqual([['Removed the road Drive.'], ['Added the road Drive.'], ['Added a road.']])
  })

  it('refuses a bad block or another yard\'s id, in the database\'s words, and saves nothing', async () => {
    const start = await store.load()
    const save = (blocks: (typeof road)[]) => store.saveYardLayout('rj', { ...moorhouse(start), blocks })
    await expect(save([{ ...road, w: 3 }])).rejects.toThrow('A block is too small.')
    await expect(save([{ ...road, x: 0.5 }])).rejects.toThrow('That layout is not valid.')
    await store.saveYardLayout('rj', { ...layoutOf(start, 'st-david'), blocks: [{ ...road, yardId: 'st-david' }] })
    await expect(save([road])).rejects.toThrow('That layout is not valid.')
    expect(moorhouse(await store.load()).blocks).toEqual([])
  })

  it('demo data saved before blocks has none', async () => {
    const { blocks: _none, ...old } = await store.load()
    storage.setItem(DEMO_KEY, JSON.stringify({ ...old, photos: undefined }))
    expect((await store.load()).blocks).toEqual([])
  })
})

describe('Phase 38: pausing, handing over, the two grooms, the car panel and safe layout saves', () => {
  const actions = (s: AppState, n: number) => s.log.slice(-n).map((e) => e.action)
  const car = (s: AppState, rego: string) => s.cars.find((c) => c.rego === rego)!
  const readyCar = async () => (await store.load()).cars.find((c) => c.status === 'ready' && !c.soldAt && c.registered !== false)!.rego

  it('starting another job pauses the first, starting it again resumes it, and both are logged', async () => {
    const a = (await store.createTask('rosie', draft)).taskId!
    const b = (await store.createTask('rosie', draft)).taskId!
    await store.startTask('eyad', a)
    const both = await store.startTask('eyad', b)
    expect([byId(both, a).status, !!byId(both, a).pausedAt, byId(both, b).status]).toEqual(['queued', true, 'in_progress'])
    expect(actions(both, 2)).toEqual(['paused', 'started'])
    // Its sender can't cancel a job that has been started, and its person can't be turned off.
    await expect(store.cancelTask('rosie', a)).rejects.toThrow('You are not allowed to do that.')
    await expect(store.setStaffActive('rj', 'eyad', false)).rejects.toThrow(/job in progress/)
    expect(actions(await store.startTask('eyad', a), 2)).toEqual(['paused', 'resumed'])
  })

  it('hands a job over: the person on it or a manager only, kept in handovers, with the note in the car panel', async () => {
    const id = (await store.createTask('rosie', { ...draft, rego: 'GBA202' })).taskId!
    await store.startTask('eyad', id)
    await expect(store.handOverTask('charlie', id, null, null)).rejects.toThrow('You are not allowed to do that.')
    const state = await store.handOverTask('tracy', id, 'charlie', 'Interior done.')
    expect(byId(state, id)).toMatchObject({ status: 'queued', startedAt: null, assignedTo: 'charlie' })
    expect(state.handovers).toMatchObject([{ taskId: id, byId: 'tracy', fromId: 'eyad', toId: 'charlie', note: 'Interior done.' }])
    expect(state.log.at(-1)).toMatchObject({ action: 'handed_over', staffId: 'tracy', targetId: 'charlie', rego: 'GBA202' })
    expect((await store.carPanelNotes('eyad', 'gba202'))[0]).toMatchObject({ source: 'handover', jobId: id, jobType: 'Groom car', body: 'Interior done.', authorName: 'Tracy', mine: false })
  })

  it('marking a car sold sends its final groom once, and taking Sold off brings its status back', async () => {
    const rego = await readyCar()
    await expect(store.markSold('eyad', rego, true, null)).rejects.toThrow('Only sales and managers can change Sold or Unavailable.')
    const { state, taskId } = await store.markSold('rosie', rego, true, '2026-11-24T15:00:00.000Z')
    expect(car(state, rego)).toMatchObject({ status: 'needs_groom', soldFrom: 'ready', soldAt: NOW.toISOString() })
    expect(byId(state, taskId!)).toMatchObject({ type: 'Groom car', rego, assignedTo: null, doneBy: '2026-11-24T15:00:00.000Z', statusBefore: 'needs_groom' })
    await expect(store.markSold('rosie', rego, true, null)).rejects.toThrow(`${rego} is already sold.`)
    await expect(store.markAlreadyGroomed('tracy', rego)).rejects.toThrow(`${rego} already has a Groom job waiting.`)
    await store.cancelTask('rosie', taskId!)
    expect(car(await store.setCarFlag('rosie', rego, 'sold', false), rego)).toMatchObject({ status: 'ready', soldFrom: null, soldAt: null })
    // With a Groom job already open, that one is the final groom: no second one.
    await store.createTask('rosie', { ...draft, rego })
    expect((await store.markSold('rosie', rego, true, null)).taskId).toBeNull()
  })

  it('a final groom, or Already groomed, makes it Ready and leaves nothing to bring back', async () => {
    const rego = await readyCar()
    const { taskId } = await store.markSold('rosie', rego, true, null)
    await store.claimTask('eyad', taskId!)
    expect(car(await store.finishTask('eyad', taskId!), rego)).toMatchObject({ status: 'ready', soldFrom: null })
    await expect(store.markAlreadyGroomed('tracy', rego)).rejects.toThrow(`${rego} does not need a groom.`)
    await store.setCarFlag('rosie', rego, 'sold', false)
    await store.setCarFlag('rosie', rego, 'sold', true)
    await expect(store.markAlreadyGroomed('rosie', rego)).rejects.toThrow('Only managers can say a car is already groomed.')
    const done = await store.markAlreadyGroomed('tracy', rego)
    expect(car(done, rego)).toMatchObject({ status: 'ready', soldFrom: null })
    expect(done.log.at(-1)).toMatchObject({ action: 'already_groomed', rego })
  })

  it('the car panel has car notes, finish notes and photos newest first, and the Cars page the newest of each', async () => {
    let clock = NOW.getTime()
    store = createDemoStore(storage, () => new Date((clock += 1000)))
    const rego = 'GBA202'
    const note = await store.addCarNote('tracy', rego, 'Dent on the door')
    await store.addCarNotePhotos('tracy', note, [new Blob(['a'])])
    const id = (await store.createTask('rosie', { ...draft, rego })).taskId!
    await store.startTask('eyad', id)
    await store.finishTask('eyad', id, { note: 'All done' })
    await store.addTaskPhotos('eyad', id, [new Blob(['b'])])
    const panel = await store.carPanelNotes('eyad', rego)
    expect(panel.slice(0, 2).map((n) => [n.source, n.body, n.authorName, n.mine, n.photoPaths.length])).toEqual([
      ['finish', 'All done', 'Eyad', true, 1],
      ['car', 'Dent on the door', 'Tracy', false, 1],
    ])
    expect((await store.carPanelLatest('eyad')).find((c) => c.rego === rego)).toMatchObject({ source: 'finish', jobType: 'Groom car', body: 'All done', authorName: 'Eyad', photoBucket: 'job-photos', photoCount: 2 })
  })

  it('refuses a layout save when the yard was saved since, and replaces it when no version is sent', async () => {
    const mine = layoutOf(await store.load(), 'moorhouse')
    const theirs = await store.saveYardLayout('tracy', { ...mine, version: 0, name: 'Moorhouse yard' })
    expect(layoutOf(theirs, 'moorhouse').version).toBe(1)
    await expect(store.saveYardLayout('rj', { ...mine, version: 0, name: 'Other' })).rejects.toThrow('Someone else saved this yard after you opened it. Look again, or save yours anyway.')
    expect(layoutOf(await store.saveYardLayout('rj', { ...mine, version: undefined, name: 'Other' }), 'moorhouse')).toMatchObject({ name: 'Other', version: 2 })
  })
})
