import { describe, expect, it } from 'vitest'
import type { AppState, LogEntry } from '../data/store.ts'
import { STAFF } from '../data/seed.ts'
import { alertsFor, MAX_ALERTS } from './alerts.ts'
import { ADMIN, makeTask } from './fixtures.ts'
import type { Task } from './types.ts'

const who = (id: string) => STAFF.find((s) => s.id === id)!
const NOW = new Date('2026-11-24T10:00:00')
const at = (min: number) => new Date(NOW.getTime() + min * 60_000).toISOString()

const base: AppState = { staff: STAFF, yards: [], sections: [], slots: [], cars: [], tasks: [], log: [], photos: [] }

/** The state after `staffId` did `action` to `task` (the task as it is afterwards). */
function after(before: AppState, task: Task, staffId: string, action: LogEntry['action'], min = 1): AppState {
  const tasks = before.tasks.some((t) => t.id === task.id) ? before.tasks.map((t) => (t.id === task.id ? task : t)) : [...before.tasks, task]
  const entry: LogEntry = { at: at(min), staffId, action, taskId: task.id, rego: task.rego, note: null }
  return { ...before, tasks, log: [...before.log, entry] }
}

const groom = makeTask({ id: 'g1', rego: 'GBA202', createdBy: 'rosie', doneBy: '2026-11-24T15:00:00' })
const texts = (me: string, before: AppState, next: AppState) => alertsFor(who(me), before, next, NOW).map((a) => a.text)

describe('alertsFor: who hears about what (handoff Phase 5, task 1)', () => {
  it('Eyad hears about a new job, with who asked and the time, and it makes a sound', () => {
    const next = after(base, groom, 'rosie', 'created')
    const [alert] = alertsFor(who('eyad'), base, next, NOW)
    expect(alert.text).toBe('New job from Rosie: Groom car GBA202, done by 3:00 pm')
    expect(alert.sound).toBe(true)
  })

  it('a High job is called urgent', () => {
    const next = after(base, { ...groom, priority: 'high', doneBy: null }, 'rj', 'created')
    expect(texts('eyad', base, next)).toEqual(['Urgent job from RJ: Groom car GBA202'])
  })

  it('office staff do not hear about new jobs, even other people asking', () => {
    const next = after(base, groom, 'rosie', 'created')
    for (const id of ['rj', 'tracy', 'martin', 'rosie']) expect(texts(id, base, next)).toEqual([])
  })

  it('Eyad hears when Tracy bumps a queued job to High and it goes to the top', () => {
    const older = makeTask({ id: 'old', createdBy: 'jean', priority: 'high', createdAt: '2026-11-24T08:00:00' })
    const before = after(after(base, older, 'jean', 'created', -30), groom, 'rosie', 'created', -10)
    const bumped = after(before, { ...groom, priority: 'high', editedAt: at(1) }, 'tracy', 'edited')
    expect(texts('eyad', before, bumped)).toEqual(['Tracy moved Groom car GBA202 to the top of your queue'])
  })

  it('an edit that leaves the job where it was, or not High, tells Eyad nothing', () => {
    const before = after(base, groom, 'rosie', 'created', -10)
    const reworded = after(before, { ...groom, details: 'After lunch' }, 'rosie', 'edited')
    expect(texts('eyad', before, reworded)).toEqual([])
  })

  it('the person who asked hears when Eyad starts and finishes their job, without a sound', () => {
    const queued = after(base, groom, 'rosie', 'created', -10)
    const started = after(queued, { ...groom, status: 'in_progress', startedAt: at(1) }, 'eyad', 'started')
    expect(texts('rosie', queued, started)).toEqual(['Eyad started Groom car GBA202'])
    const finished = after(started, { ...groom, status: 'done', finishedAt: at(2) }, 'eyad', 'finished', 2)
    const [alert] = alertsFor(who('rosie'), started, finished, NOW)
    expect(alert.text).toBe('Eyad finished Groom car GBA202')
    expect(alert.sound).toBe(false)
    // Someone else's job: nothing for Martin.
    expect(texts('martin', started, finished)).toEqual([])
  })

  it('a flagged job tells the asker, Tracy and RJ, with the note', () => {
    const started = after(base, { ...groom, status: 'in_progress' }, 'eyad', 'started', -5)
    const flagged = after(started, { ...groom, status: 'done', flagged: true, finishNote: 'Car not where the map says' }, 'eyad', 'finished')
    for (const id of ['rosie', 'tracy', 'rj']) expect(texts(id, started, flagged)).toEqual(['Eyad flagged GBA202: Car not where the map says'])
    expect(texts('martin', started, flagged)).toEqual([])
  })

  it('a flag without a rego or note still reads well', () => {
    const job = makeTask({ id: 'a1', type: 'Airport pickup', createdBy: 'tama' })
    const flagged = after(base, { ...job, status: 'done', flagged: true }, 'eyad', 'finished')
    expect(texts('tracy', base, flagged)).toEqual(['Eyad flagged Airport pickup'])
  })

  it('nobody hears about their own actions', () => {
    const job = makeTask({ id: 'mine', createdBy: 'tracy', rego: 'GBA101' })
    const created = after(base, job, 'tracy', 'created')
    const cancelled = after(created, { ...job, status: 'cancelled' }, 'tracy', 'cancelled', 2)
    expect(texts('tracy', base, created)).toEqual([])
    expect(texts('tracy', created, cancelled)).toEqual([])
  })

  it('nothing on the first load, or when nothing new was logged', () => {
    const loaded = after(base, groom, 'rosie', 'created')
    expect(alertsFor(who('eyad'), null, loaded, NOW)).toEqual([])
    expect(alertsFor(who('eyad'), loaded, { ...loaded }, NOW)).toEqual([])
  })

  it(`more than ${MAX_ALERTS} at once (a phone waking up) become one summary`, () => {
    let state = base
    for (let i = 0; i < MAX_ALERTS + 1; i++) state = after(state, makeTask({ id: `n${i}`, rego: `GBA10${i}` }), 'rosie', 'created', i)
    const alerts = alertsFor(who('eyad'), base, state, NOW)
    expect(alerts).toHaveLength(1)
    expect(alerts[0].text).toBe(`${MAX_ALERTS + 1} new updates. Check the board.`)
    expect(alerts[0].sound).toBe(true)
  })

  it('each alert has a stable id, so the same change is never shown twice', () => {
    const next = after(base, groom, 'rosie', 'created')
    expect(alertsFor(who('eyad'), base, next, NOW)[0].id).toBe(alertsFor(who('eyad'), base, next, NOW)[0].id)
  })

  it('the KP admin is treated like the office: its summary never makes a sound (Phase 13)', () => {
    const start = { ...base, staff: [...STAFF, ADMIN] }
    let next = start
    for (let i = 0; i <= MAX_ALERTS; i++) next = after(next, makeTask({ id: `k${i}`, createdBy: 'karlos', status: 'done' }), 'eyad', 'finished', i + 1)
    const alerts = alertsFor(ADMIN, start, next, NOW)
    expect(alerts).toHaveLength(1)
    expect(alerts[0].sound).toBe(false)
  })
})
