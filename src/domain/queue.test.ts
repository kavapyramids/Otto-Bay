import { describe, expect, it, vi } from 'vitest'
import { STAFF } from '../data/seed.ts'
import { makeTask } from './fixtures.ts'
import { cancelTask, doneToday, editTask, finishTask, isBusy, nowTask, placeRequest, queueOrder, startTask } from './queue.ts'

const ids = (tasks: { id: string }[]) => tasks.map((t) => t.id)
const NOW = new Date('2026-11-24T10:00:00')

describe('queueOrder (plan section 2)', () => {
  it('puts High before Medium (or blank) before Low', () => {
    const tasks = [
      makeTask({ id: 'low', priority: 'low' }),
      makeTask({ id: 'blank', priority: null, createdAt: '2026-11-24T09:01:00' }),
      makeTask({ id: 'high', priority: 'high' }),
      makeTask({ id: 'medium', priority: 'medium', createdAt: '2026-11-24T09:02:00' }),
    ]
    expect(ids(queueOrder(tasks, STAFF))).toEqual(['high', 'blank', 'medium', 'low'])
  })

  it('RJ High beats Tracy High, which beats Rosie High', () => {
    const tasks = [
      makeTask({ id: 'rosie', priority: 'high', createdBy: 'rosie' }),
      makeTask({ id: 'tracy', priority: 'high', createdBy: 'tracy' }),
      makeTask({ id: 'rj', priority: 'high', createdBy: 'rj' }),
    ]
    expect(ids(queueOrder(tasks, STAFF))).toEqual(['rj', 'tracy', 'rosie'])
  })

  it('Rosie High beats RJ Medium', () => {
    const tasks = [
      makeTask({ id: 'rj', priority: 'medium', createdBy: 'rj' }),
      makeTask({ id: 'rosie', priority: 'high', createdBy: 'rosie' }),
    ]
    expect(ids(queueOrder(tasks, STAFF))).toEqual(['rosie', 'rj'])
  })

  it('two sales Medium tasks: 2pm before 4pm before no time', () => {
    const tasks = [
      makeTask({ id: 'none', createdBy: 'tama', createdAt: '2026-11-24T08:00:00' }),
      makeTask({ id: '4pm', createdBy: 'kiz', doneBy: '2026-11-24T16:00:00' }),
      makeTask({ id: '2pm', createdBy: 'jean', startBy: '2026-11-24T14:00:00' }),
    ]
    expect(ids(queueOrder(tasks, STAFF))).toEqual(['2pm', '4pm', 'none'])
  })

  it('uses the earlier of Start by and Done by', () => {
    const tasks = [
      makeTask({ id: '3pm', doneBy: '2026-11-24T15:00:00' }),
      makeTask({ id: 'start1pm', startBy: '2026-11-24T13:00:00', doneBy: '2026-11-24T17:00:00' }),
    ]
    expect(ids(queueOrder(tasks, STAFF))).toEqual(['start1pm', '3pm'])
  })

  it('otherwise oldest request first', () => {
    const tasks = [
      makeTask({ id: 'newer', createdAt: '2026-11-24T09:30:00' }),
      makeTask({ id: 'older', createdAt: '2026-11-24T09:10:00' }),
    ]
    expect(ids(queueOrder(tasks, STAFF))).toEqual(['older', 'newer'])
  })

  it('leaves out tasks that are not queued and does not change the input', () => {
    const tasks = [
      makeTask({ id: 'busy', status: 'in_progress' }),
      makeTask({ id: 'done', status: 'done' }),
      makeTask({ id: 'q' }),
    ]
    const before = JSON.stringify(tasks)
    expect(ids(queueOrder(tasks, STAFF))).toEqual(['q'])
    expect(JSON.stringify(tasks)).toBe(before)
  })
})

describe('the one-job lock', () => {
  const working = makeTask({ id: 'current', status: 'in_progress', startedAt: '2026-11-24T09:30:00' })

  it('queues straight away when the groomer is free', () => {
    const result = placeRequest([], makeTask({ id: 'new' }))
    expect(result.outcome).toBe('queued')
    expect(ids(result.tasks)).toEqual(['new'])
  })

  it('makes the asker choose when the groomer is busy', () => {
    expect(isBusy([working])).toBe(true)
    expect(() => placeRequest([working], makeTask({ id: 'new' }))).toThrow(/busy/)
  })

  it('"Add to queue" queues it behind the current task', () => {
    const result = placeRequest([working], makeTask({ id: 'new' }), 'queue')
    expect(result.outcome).toBe('queued')
    expect(ids(result.tasks)).toEqual(['current', 'new'])
  })

  it('"I\'ll sort it myself" adds nothing', () => {
    const result = placeRequest([working], makeTask({ id: 'new' }), 'self')
    expect(result.outcome).toBe('self')
    expect(ids(result.tasks)).toEqual(['current'])
  })

  it('an urgent RJ task goes to the top of the queue but never interrupts the current task', () => {
    const queued = makeTask({ id: 'rosie', priority: 'high', createdBy: 'rosie' })
    const urgent = makeTask({ id: 'urgent', priority: 'high', createdBy: 'rj', createdAt: '2026-11-24T09:59:00' })
    const { tasks } = placeRequest([working, queued], urgent, 'queue')
    expect(nowTask(tasks, STAFF)?.id).toBe('current')
    expect(ids(queueOrder(tasks, STAFF))).toEqual(['urgent', 'rosie'])
  })

  it('will not start a second task while one is in progress', () => {
    expect(() => startTask([working, makeTask({ id: 'q' })], 'q', NOW)).toThrow(/busy/)
  })
})

describe('start and finish', () => {
  it('Now shows the top of the sorted queue when nothing is in progress', () => {
    const tasks = [makeTask({ id: 'low', priority: 'low' }), makeTask({ id: 'high', priority: 'high' })]
    expect(nowTask(tasks, STAFF)?.id).toBe('high')
    expect(nowTask([], STAFF)).toBeUndefined()
  })

  it('start marks the task in progress with a start time', () => {
    const [task] = startTask([makeTask({ id: 'q' })], 'q', NOW)
    expect(task).toMatchObject({ status: 'in_progress', startedAt: NOW.toISOString() })
  })

  it('finish records the note and flag, then the top of the queue comes up next', () => {
    const tasks = [
      makeTask({ id: 'current', status: 'in_progress' }),
      makeTask({ id: 'low', priority: 'low' }),
      makeTask({ id: 'high', priority: 'high' }),
    ]
    const after = finishTask(tasks, 'current', NOW, { note: 'Car not where the map says', flagged: true })
    expect(after.find((t) => t.id === 'current')).toMatchObject({
      status: 'done',
      finishedAt: NOW.toISOString(),
      finishNote: 'Car not where the map says',
      flagged: true,
    })
    expect(isBusy(after)).toBe(false)
    expect(nowTask(after, STAFF)?.id).toBe('high')
  })

  it('finish works with no note or flag', () => {
    const [task] = finishTask([makeTask({ id: 'c', status: 'in_progress' })], 'c', NOW)
    expect(task).toMatchObject({ status: 'done', finishNote: null, flagged: false })
  })

  it('a blank note is stored as no note', () => {
    const [task] = finishTask([makeTask({ id: 'c', status: 'in_progress' })], 'c', NOW, { note: '   ' })
    expect(task.finishNote).toBeNull()
  })

  it('only an in-progress task can be finished', () => {
    expect(() => finishTask([makeTask({ id: 'q' })], 'q', NOW)).toThrow(/in progress/)
  })
})

describe('cancelTask', () => {
  it('cancels a queued or in-progress task', () => {
    expect(cancelTask([makeTask({ id: 'q' })], 'q')[0].status).toBe('cancelled')
    expect(cancelTask([makeTask({ id: 'c', status: 'in_progress' })], 'c')[0].status).toBe('cancelled')
  })

  it('refuses a finished task', () => {
    expect(() => cancelTask([makeTask({ id: 'd', status: 'done' })], 'd')).toThrow()
  })
})

describe('doneToday', () => {
  it('lists tasks finished since local midnight, newest first', () => {
    const tasks = [
      makeTask({ id: 'yesterday', status: 'done', finishedAt: '2026-11-23T23:59:00' }),
      makeTask({ id: 'early', status: 'done', finishedAt: '2026-11-24T00:01:00' }),
      makeTask({ id: 'later', status: 'done', finishedAt: '2026-11-24T09:30:00' }),
      makeTask({ id: 'queued' }),
      makeTask({ id: 'cancelled', status: 'cancelled' }),
    ]
    expect(ids(doneToday(tasks, NOW))).toEqual(['later', 'early'])
  })

  it('resets at NZ midnight, even on a device set to another timezone', () => {
    vi.stubEnv('TZ', 'UTC')
    try {
      const nzNow = new Date('2026-11-24T09:00:00+13:00')
      const tasks = [
        makeTask({ id: 'nz-yesterday', status: 'done', finishedAt: '2026-11-23T23:30:00+13:00' }),
        makeTask({ id: 'nz-today', status: 'done', finishedAt: '2026-11-24T00:30:00+13:00' }),
      ]
      expect(ids(doneToday(tasks, nzNow))).toEqual(['nz-today'])
    } finally {
      vi.unstubAllEnvs()
    }
  })
})

describe('editTask', () => {
  const now = new Date('2026-11-24T10:00:00')
  const changes = { details: 'Pickup moved to 4pm', rego: 'GBA202', priority: 'high' as const, startBy: null, doneBy: '2026-11-24T16:00:00.000Z' }

  it('changes a queued task, keeps its type and marks it edited', () => {
    const [t] = editTask([makeTask({ id: 'a', type: 'Airport pickup' })], 'a', changes, now, null)
    expect(t).toMatchObject({ ...changes, type: 'Airport pickup', status: 'queued', editedAt: now.toISOString() })
  })

  it('re-sorts the queue straight away when the priority goes up', () => {
    const tasks = [makeTask({ id: 'first', createdAt: '2026-11-24T08:00:00' }), makeTask({ id: 'second', createdAt: '2026-11-24T09:00:00' })]
    const edited = editTask(tasks, 'second', { ...changes, doneBy: null }, now, null)
    expect(queueOrder(edited, STAFF).map((t) => t.id)).toEqual(['second', 'first'])
  })

  it('refuses a task that has started or is over', () => {
    for (const status of ['in_progress', 'done', 'cancelled'] as const)
      expect(() => editTask([makeTask({ id: 'a', status })], 'a', changes, now, null)).toThrow(/Only a queued task/)
  })

  it('refuses a change made from an old copy, so a priority tap never undoes someone else’s edit', () => {
    const edited = makeTask({ id: 'a', editedAt: '2026-11-24T09:30:00.000Z' })
    expect(() => editTask([edited], 'a', changes, now, null)).toThrow('Someone just changed this job. Check it and try again.')
    expect(() => editTask([edited], 'a', changes, now, '2026-11-24T09:00:00.000Z')).toThrow(/Someone just changed/)
    expect(editTask([edited], 'a', changes, now, '2026-11-24T09:30:00.000Z')[0].editedAt).toBe(now.toISOString())
  })
})
