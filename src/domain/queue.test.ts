import { describe, expect, it, vi } from 'vitest'
import { STAFF } from '../data/seed.ts'
import { ADMIN, makeTask } from './fixtures.ts'
import {
  cancelTask,
  claimTask,
  defaultFor,
  doneToday,
  editTask,
  finishTask,
  handOver,
  partDone,
  isBusy,
  moveQueuedToAny,
  nowTask,
  workQueue,
  placeRequest,
  queueOrder,
  releaseTask,
  startTask,
  upNext,
} from './queue.ts'
import type { ShiftStatus, Task } from './types.ts'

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
      makeTask({ id: '4pm', createdBy: 'rosie', doneBy: '2026-11-24T16:00:00' }),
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

const CREW = STAFF

describe('the one-job lock, per groomer (Phase 8)', () => {
  const working = makeTask({ id: 'current', status: 'in_progress', startedAt: '2026-11-24T09:30:00' })

  it('queues straight away when that groomer is free', () => {
    const result = placeRequest([], CREW, makeTask({ id: 'new' }))
    expect(result.outcome).toBe('queued')
    expect(ids(result.tasks)).toEqual(['new'])
  })

  it('is busy only for the groomer with a job in progress', () => {
    expect(isBusy([working], 'eyad')).toBe(true)
    expect(isBusy([working], 'charlie')).toBe(false)
  })

  it('makes the asker choose when the named groomer is busy, with their name', () => {
    expect(() => placeRequest([working], CREW, makeTask({ id: 'new' }))).toThrow('Eyad is busy: choose "Add to queue" or "I\'ll sort it myself".')
  })

  it('never locks for another groomer, or for Any groomer', () => {
    expect(placeRequest([working], CREW, makeTask({ id: 'c', assignedTo: 'charlie' })).outcome).toBe('queued')
    expect(placeRequest([working], CREW, makeTask({ id: 'any', assignedTo: null })).outcome).toBe('queued')
  })

  it('refuses a "For" that is not an active groomer', () => {
    const msg = "Pick a groomer who's on the board, or Any groomer."
    expect(() => placeRequest([], CREW, makeTask({ assignedTo: 'rosie' }))).toThrow(msg)
    expect(() => placeRequest([], CREW, makeTask({ assignedTo: 'nobody' }))).toThrow(msg)
    const hidden = CREW.map((s) => (s.id === 'charlie' ? { ...s, active: false } : s))
    expect(() => placeRequest([], hidden, makeTask({ assignedTo: 'charlie' }))).toThrow(msg)
  })

  it('"Add to queue" queues it behind the current task', () => {
    const result = placeRequest([working], CREW, makeTask({ id: 'new' }), 'queue')
    expect(result.outcome).toBe('queued')
    expect(ids(result.tasks)).toEqual(['current', 'new'])
  })

  it('"I\'ll sort it myself" adds nothing', () => {
    const result = placeRequest([working], CREW, makeTask({ id: 'new' }), 'self')
    expect(result.outcome).toBe('self')
    expect(ids(result.tasks)).toEqual(['current'])
  })

  it('an urgent RJ task goes to the top of the queue but never interrupts the current task', () => {
    const queued = makeTask({ id: 'rosie', priority: 'high', createdBy: 'rosie' })
    const urgent = makeTask({ id: 'urgent', priority: 'high', createdBy: 'rj', createdAt: '2026-11-24T09:59:00' })
    const { tasks } = placeRequest([working, queued], CREW, urgent, 'queue')
    expect(nowTask(tasks, CREW, 'eyad')?.id).toBe('current')
    expect(ids(upNext(tasks, CREW, 'eyad'))).toEqual(['urgent', 'rosie'])
  })
})

describe('Up next and Now, per groomer', () => {
  const tasks = [
    makeTask({ id: 'eyad-high', priority: 'high' }),
    makeTask({ id: 'any-low', priority: 'low', assignedTo: null }),
    makeTask({ id: 'charlie', assignedTo: 'charlie' }),
    makeTask({ id: 'any-mid', assignedTo: null }),
  ]

  it('is the Any-groomer jobs first, then their own, each in queue order', () => {
    expect(ids(upNext(tasks, CREW, 'eyad'))).toEqual(['any-mid', 'any-low', 'eyad-high'])
    expect(ids(upNext(tasks, CREW, 'charlie'))).toEqual(['any-mid', 'any-low', 'charlie'])
  })

  it('Now is their job in progress, else the top of their Up next', () => {
    expect(nowTask(tasks, CREW, 'eyad')?.id).toBe('any-mid')
    const busy = [...tasks, makeTask({ id: 'c-now', status: 'in_progress', assignedTo: 'charlie' })]
    expect(nowTask(busy, CREW, 'charlie')?.id).toBe('c-now')
    expect(nowTask(busy, CREW, 'eyad')?.id).toBe('any-mid')
    expect(nowTask([], CREW, 'eyad')).toBeUndefined()
  })
})

describe("start: a groomer's own queued job", () => {
  it('marks it in progress with a start time', () => {
    const [task] = startTask([makeTask({ id: 'q' })], 'eyad', 'q', NOW)
    expect(task).toMatchObject({ status: 'in_progress', startedAt: NOW.toISOString(), assignedTo: 'eyad' })
  })

  it("pauses the job in progress and keeps its start time; another person's job is left alone (Phase 38)", () => {
    const working = makeTask({ id: 'current', status: 'in_progress', startedAt: '2026-11-24T09:30:00' })
    const tasks = [working, makeTask({ id: 'q' }), makeTask({ id: 'c', assignedTo: 'charlie' })]
    const both = startTask(tasks, 'eyad', 'q', NOW)
    expect(both[0]).toMatchObject({ status: 'queued', pausedAt: NOW.toISOString(), startedAt: '2026-11-24T09:30:00', assignedTo: 'eyad' })
    expect(both[1]).toMatchObject({ status: 'in_progress', startedAt: NOW.toISOString() })
    // Starting the paused one resumes it: the first start time stays, and the other is paused.
    const back = startTask(both, 'eyad', 'current', new Date('2026-11-24T11:00:00'))
    expect(back.slice(0, 2).map((t) => [t.status, t.startedAt, !!t.pausedAt])).toEqual([['in_progress', '2026-11-24T09:30:00', false], ['queued', NOW.toISOString(), true]])
    expect(() => startTask(back, 'eyad', 'current', NOW)).toThrow("You're already on it.")
    expect(startTask(tasks, 'charlie', 'c', NOW).find((t) => t.id === 'c')?.status).toBe('in_progress')
  })

  it("refuses an Any-groomer job (that's claim) and someone else's job", () => {
    expect(() => startTask([makeTask({ id: 'any', assignedTo: null })], 'eyad', 'any', NOW)).toThrow("That job isn't in your queue.")
    expect(() => startTask([makeTask({ id: 'c', assignedTo: 'charlie' })], 'eyad', 'c', NOW)).toThrow("That job isn't in your queue.")
  })

  it('only a queued job can be started', () => {
    expect(() => startTask([makeTask({ id: 'd', status: 'done' })], 'eyad', 'd', NOW)).toThrow('Only a queued task can be started.')
  })
})

describe('claim ("I\'m on it"): take an Any-groomer job', () => {
  const any = makeTask({ id: 'any', assignedTo: null })

  it('assigns it and starts it in one step', () => {
    const [task] = claimTask([any], CREW, 'charlie', 'any', NOW)
    expect(task).toMatchObject({ status: 'in_progress', assignedTo: 'charlie', startedAt: NOW.toISOString() })
  })

  it('the second groomer to tap loses the race', () => {
    const won = claimTask([any], CREW, 'charlie', 'any', NOW)
    expect(() => claimTask(won, CREW, 'eyad', 'any', NOW)).toThrow("Charlie's already on it.")
  })

  it('pauses the job that groomer has in progress (Phase 38)', () => {
    const busy = makeTask({ id: 'busy', status: 'in_progress' })
    expect(claimTask([busy, any], CREW, 'eyad', 'any', NOW).map((t) => [t.status, !!t.pausedAt])).toEqual([['queued', true], ['in_progress', false]])
    expect(() => claimTask([{ ...busy, id: 'any' }], CREW, 'eyad', 'any', NOW)).toThrow("You're already on it.")
  })

  it('only takes Any-groomer jobs that are still waiting', () => {
    expect(() => claimTask([makeTask({ id: 'c', assignedTo: 'charlie' })], CREW, 'eyad', 'c', NOW)).toThrow('That job is for Charlie.')
    expect(() => claimTask([makeTask({ id: 'd', status: 'done', assignedTo: null })], CREW, 'eyad', 'd', NOW)).toThrow('This task is already over.')
  })
})

describe('paused jobs and handing over (Phase 38)', () => {
  const started = '2026-11-24T09:30:00'
  const going = makeTask({ id: 'g', status: 'in_progress', startedAt: started })
  const paused = makeTask({ id: 'p', startedAt: started, pausedAt: '2026-11-24T09:40:00' })
  const give = (t: Task, to: string | null, note: string | null = null) => handOver([t], STAFF, 'eyad', t.id, to, note, NOW)

  it("a paused job leads its person's own queue, after the shared jobs", () => {
    const tasks = [makeTask({ id: 'urgent', priority: 'high' }), paused, makeTask({ id: 'any', assignedTo: null })]
    expect(ids(upNext(tasks, STAFF, 'eyad'))).toEqual(['any', 'p', 'urgent'])
  })

  it("hands a job in progress or paused to someone: waiting, nobody's time on it, and the handover keeps who, since when and the note", () => {
    for (const t of [going, paused]) {
      const { tasks, handover } = give(t, 'charlie', '  Interior done.  ')
      expect(tasks[0]).toMatchObject({ status: 'queued', startedAt: null, pausedAt: null, assignedTo: 'charlie' })
      expect(handover).toEqual({ taskId: t.id, byId: 'eyad', fromId: 'eyad', toId: 'charlie', startedAt: started, at: NOW.toISOString(), note: 'Interior done.' })
    }
    expect(give(going, null, ' ').handover).toMatchObject({ toId: null, note: null })
  })

  it('keeps Groom with groomers and Service with mechanics; Move car, Fill tank and Other go to either', () => {
    expect(() => give(going, 'kiz')).toThrow("Pick a groomer who's on the board, or Any groomer.")
    expect(() => give({ ...going, type: 'Service', team: 'service' }, 'charlie')).toThrow("Pick a mechanic who's on the board, or Any mechanic.")
    const tank: Task = { ...going, type: 'Fill tank', team: 'groomers' }
    expect(give(tank, 'kiz').tasks[0]).toMatchObject({ assignedTo: 'kiz', team: 'service', eitherTeam: false })
    expect(() => give(tank, 'rosie')).toThrow("Pick a groomer or mechanic who's on the board, or Any.")
    const shared = give(tank, null).tasks
    expect(shared[0]).toMatchObject({ assignedTo: null, eitherTeam: true })
    // Either team sees it and takes it, and it joins their queue.
    expect(ids(workQueue(shared, STAFF, 'kiz'))).toEqual(['g'])
    expect(ids(workQueue(shared, STAFF, 'charlie'))).toEqual(['g'])
    expect(claimTask(shared, STAFF, 'kiz', 'g', NOW)[0]).toMatchObject({ assignedTo: 'kiz', team: 'service', eitherTeam: false })
    expect(releaseTask([tank], STAFF, 'g', 'kiz')[0]).toMatchObject({ team: 'service', status: 'queued' })
  })

  it("refuses in the database's words", () => {
    expect(() => give(makeTask({ id: 'q' }), 'charlie')).toThrow('Only a job that has been started can be handed over.')
    expect(() => give({ ...going, status: 'done' }, 'charlie')).toThrow('This task is already over.')
    expect(() => give(going, 'eyad')).toThrow('That job is already theirs. Pick someone else, or Any.')
    expect(() => give(going, 'charlie', 'x'.repeat(201))).toThrow('A note can be up to 200 characters.')
  })

  it('a paused job keeps its person and its day: going Off, and edits', () => {
    expect(moveQueuedToAny([paused], 'eyad', NOW).moved).toEqual([])
    const same = { details: 'After lunch', rego: null, priority: null, startBy: null, doneBy: null, assignedTo: 'eyad', scheduledFor: null }
    expect(editTask([paused], STAFF, 'p', same, NOW, null)[0]).toMatchObject({ details: 'After lunch', pausedAt: paused.pausedAt, startedAt: started })
    expect(() => editTask([paused], STAFF, 'p', { ...same, assignedTo: null }, NOW, null)).toThrow('This job is paused. Hand it over instead of changing who it is for.')
    expect(() => editTask([paused], STAFF, 'p', { ...same, scheduledFor: '2026-11-25' }, NOW, null)).toThrow("A paused job can't be booked for another day.")
    expect(cancelTask([paused], 'p')[0]).toMatchObject({ status: 'cancelled', pausedAt: null })
    expect(releaseTask([paused], STAFF, 'p', null)[0]).toMatchObject({ startedAt: null, pausedAt: null, assignedTo: null })
  })

  it('partDone is the newest handover of a job still open', () => {
    const first = give(going, 'charlie').handover
    const second = { ...first, fromId: 'charlie', at: '2026-11-24T12:00:00' }
    expect(partDone([second, first], { id: 'g', status: 'queued' })?.fromId).toBe('charlie')
    expect(partDone([first], { id: 'g', status: 'done' })).toBeUndefined()
    expect(partDone([first], { id: 'other', status: 'queued' })).toBeUndefined()
  })
})

describe('release: put an In progress job back in the queue', () => {
  const working = makeTask({ id: 'w', status: 'in_progress', startedAt: '2026-11-24T09:30:00' })

  it('back to queued for the same groomer, start time cleared', () => {
    const [task] = releaseTask([working], CREW, 'w', 'eyad')
    expect(task).toMatchObject({ status: 'queued', startedAt: null, assignedTo: 'eyad' })
    expect(isBusy([task], 'eyad')).toBe(false)
  })

  it('or to another groomer, or to Any groomer', () => {
    expect(releaseTask([working], CREW, 'w', 'charlie')[0].assignedTo).toBe('charlie')
    expect(releaseTask([working], CREW, 'w', null)[0].assignedTo).toBeNull()
  })

  it('only a job in progress, and only to an active groomer', () => {
    expect(() => releaseTask([makeTask({ id: 'q' })], CREW, 'q', null)).toThrow('Only a job in progress can be put back.')
    expect(() => releaseTask([working], CREW, 'w', 'rosie')).toThrow("Pick a groomer who's on the board, or Any groomer.")
  })
})

describe('Off and Hide move queued jobs to Any groomer', () => {
  it("moves only that groomer's queued jobs and says which", () => {
    const tasks = [
      makeTask({ id: 'q1' }),
      makeTask({ id: 'q2' }),
      makeTask({ id: 'now', status: 'in_progress' }),
      makeTask({ id: 'c', assignedTo: 'charlie' }),
      makeTask({ id: 'done', status: 'done' }),
    ]
    const before = JSON.stringify(tasks)
    const result = moveQueuedToAny(tasks, 'eyad', null)
    expect(result.moved).toEqual(['q1', 'q2'])
    expect(result.tasks.filter((t) => t.assignedTo === null).map((t) => t.id)).toEqual(['q1', 'q2'])
    expect(result.tasks.find((t) => t.id === 'now')?.assignedTo).toBe('eyad')
    expect(JSON.stringify(tasks)).toBe(before)
  })

  // NOW is 24 Nov at the yard. Off passes the time: a job booked for a later day stays with the groomer it names.
  it('Off moves only live jobs; a job booked for a later day stays with its groomer', () => {
    const tasks = [
      makeTask({ id: 'ready' }),
      makeTask({ id: 'today', scheduledFor: '2026-11-24' }),
      makeTask({ id: 'past', scheduledFor: '2026-11-20' }),
      makeTask({ id: 'later', scheduledFor: '2026-11-25' }),
    ]
    const result = moveQueuedToAny(tasks, 'eyad', NOW)
    expect(result.moved).toEqual(['ready', 'today', 'past'])
    expect(result.tasks.find((t) => t.id === 'later')?.assignedTo).toBe('eyad')
  })

  it('Hide and turning a login off (no time) move booked jobs too: the person is gone', () => {
    const result = moveQueuedToAny([makeTask({ id: 'later', scheduledFor: '2026-11-25' })], 'eyad', null)
    expect(result.moved).toEqual(['later'])
  })
})

describe('defaultFor: the "For" picker default', () => {
  const crew = (eyad: ShiftStatus, charlieStatus: ShiftStatus) =>
    CREW.map((s) => (s.id === 'eyad' ? { ...s, shiftStatus: eyad } : s.id === 'charlie' ? { ...s, shiftStatus: charlieStatus } : s))

  it('Any groomer when two or more groomers are not Off', () => {
    expect(defaultFor(crew('on_shift', 'on_break'))).toBeNull()
  })

  it('that groomer when exactly one is not Off', () => {
    expect(defaultFor(crew('off', 'on_break'))).toBe('charlie')
  })

  it('Any groomer when none are, and hidden groomers never count', () => {
    expect(defaultFor(crew('off', 'off'))).toBeNull()
    expect(defaultFor(CREW.map((s) => (s.id === 'charlie' ? { ...s, active: false } : s)))).toBe('eyad')
  })
})

describe('finish', () => {
  it('finish records the note and flag, then the top of the queue comes up next', () => {
    const tasks = [
      makeTask({ id: 'current', status: 'in_progress' }),
      makeTask({ id: 'low', priority: 'low' }),
      makeTask({ id: 'high', priority: 'high' }),
    ]
    const after = finishTask(tasks, 'eyad', 'current', NOW, { note: 'Car not where the map says', flagged: true })
    expect(after.find((t) => t.id === 'current')).toMatchObject({
      status: 'done',
      finishedAt: NOW.toISOString(),
      finishNote: 'Car not where the map says',
      flagged: true,
    })
    expect(isBusy(after, 'eyad')).toBe(false)
    expect(nowTask(after, CREW, 'eyad')?.id).toBe('high')
  })

  it('finish works with no note or flag', () => {
    const [task] = finishTask([makeTask({ id: 'c', status: 'in_progress' })], 'eyad', 'c', NOW)
    expect(task).toMatchObject({ status: 'done', finishNote: null, flagged: false })
  })

  it('a blank note is stored as no note', () => {
    const [task] = finishTask([makeTask({ id: 'c', status: 'in_progress' })], 'eyad', 'c', NOW, { note: '   ' })
    expect(task.finishNote).toBeNull()
  })

  it('only an in-progress task can be finished', () => {
    expect(() => finishTask([makeTask({ id: 'q' })], 'eyad', 'q', NOW)).toThrow('Only your job in progress can be finished.')
  })

  it('refuses a note over 500 characters, the same cap as the database and the textarea', () => {
    const working = [makeTask({ id: 'c', status: 'in_progress' })]
    expect(() => finishTask(working, 'eyad', 'c', NOW, { note: 'x'.repeat(501) })).toThrow('A note can be up to 500 characters.')
    expect(finishTask(working, 'eyad', 'c', NOW, { note: 'x'.repeat(500) })[0].finishNote).toHaveLength(500)
  })

  it("a groomer can't finish another groomer's job", () => {
    const theirs = makeTask({ id: 'w', status: 'in_progress', assignedTo: 'charlie' })
    expect(() => finishTask([theirs], 'eyad', 'w', NOW)).toThrow('Only your job in progress can be finished.')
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

  it("with a groomer's id, only that groomer's jobs", () => {
    const tasks = [
      makeTask({ id: 'eyad', status: 'done', finishedAt: '2026-11-24T09:00:00' }),
      makeTask({ id: 'charlie', status: 'done', finishedAt: '2026-11-24T09:30:00', assignedTo: 'charlie' }),
    ]
    expect(ids(doneToday(tasks, NOW, 'charlie'))).toEqual(['charlie'])
    expect(ids(doneToday(tasks, NOW))).toEqual(['charlie', 'eyad'])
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
  const changes = { details: 'Pickup moved to 4pm', rego: 'GBA202', priority: 'high' as const, startBy: null, doneBy: '2026-11-24T16:00:00.000Z', assignedTo: 'eyad', scheduledFor: null }

  it('changes a queued task, keeps its type and marks it edited', () => {
    const [t] = editTask([makeTask({ id: 'a', type: 'Airport pickup' })], CREW, 'a', changes, now, null)
    expect(t).toMatchObject({ ...changes, type: 'Airport pickup', status: 'queued', editedAt: now.toISOString() })
  })

  it('re-sorts the queue straight away when the priority goes up', () => {
    const tasks = [makeTask({ id: 'first', createdAt: '2026-11-24T08:00:00' }), makeTask({ id: 'second', createdAt: '2026-11-24T09:00:00' })]
    const edited = editTask(tasks, CREW, 'second', { ...changes, doneBy: null }, now, null)
    expect(queueOrder(edited, STAFF).map((t) => t.id)).toEqual(['second', 'first'])
  })

  it('refuses a task that has started or is over', () => {
    for (const status of ['in_progress', 'done', 'cancelled'] as const)
      expect(() => editTask([makeTask({ id: 'a', status })], CREW, 'a', changes, now, null)).toThrow(/Only a queued task/)
  })

  it('refuses a change made from an old copy, so a priority tap never undoes someone else’s edit', () => {
    const edited = makeTask({ id: 'a', editedAt: '2026-11-24T09:30:00.000Z' })
    expect(() => editTask([edited], CREW, 'a', changes, now, null)).toThrow('Someone just changed this job. Check it and try again.')
    expect(() => editTask([edited], CREW, 'a', changes, now, '2026-11-24T09:00:00.000Z')).toThrow(/Someone just changed/)
    expect(editTask([edited], CREW, 'a', changes, now, '2026-11-24T09:30:00.000Z')[0].editedAt).toBe(now.toISOString())
  })

  it('changes who it is for, which moves it between queues straight away', () => {
    const tasks = [makeTask({ id: 'a' }), makeTask({ id: 'b', assignedTo: 'charlie' })]
    const moved = editTask(tasks, CREW, 'a', { ...changes, assignedTo: 'charlie' }, now, null)
    expect(ids(upNext(moved, CREW, 'charlie'))).toEqual(['a', 'b'])
    expect(upNext(moved, CREW, 'eyad')).toEqual([])
    expect(editTask(tasks, CREW, 'a', { ...changes, assignedTo: null }, now, null)[0].assignedTo).toBeNull()
  })

  it('refuses a "For" that is not an active groomer', () => {
    expect(() => editTask([makeTask({ id: 'a' })], CREW, 'a', { ...changes, assignedTo: 'tracy' }, now, null)).toThrow(/Pick a groomer/)
  })
})

describe('the KP admin works jobs but is never a groomer on the board (Phase 13)', () => {
  const staff = [...STAFF, ADMIN]

  it('claims, pauses and finishes like a groomer', () => {
    const any = makeTask({ id: 'any', assignedTo: null })
    const claimed = claimTask([any], staff, 'karlos', 'any', NOW)
    expect(claimed[0]).toMatchObject({ status: 'in_progress', assignedTo: 'karlos' })
    // Staff see the admin as Office (Phase 26), as claim_task says in the database.
    expect(() => claimTask(claimed, staff, 'eyad', 'any', NOW)).toThrow("Office's already on it.")
    expect(claimTask([...claimed, makeTask({ id: 'b', assignedTo: null })], staff, 'karlos', 'b', NOW).map((t) => t.status)).toEqual(['queued', 'in_progress'])
    expect(finishTask(claimed, 'karlos', 'any', NOW)[0].status).toBe('done')
  })

  it('a job can never be sent "For" the admin, and it is never the default', () => {
    expect(() => placeRequest([], staff, makeTask({ assignedTo: 'karlos' }))).toThrow("Pick a groomer who's on the board")
    expect(defaultFor([STAFF.find((s) => s.id === 'eyad')!, ADMIN])).toBe('eyad')
  })
})

describe('booked jobs (Phase 14): live from midnight at the yard on their day', () => {
  const EVE = new Date('2026-11-28T10:59:00Z') // 11:59 pm, Sat 28 Nov at the yard (NZDT)
  const MIDNIGHT = new Date('2026-11-28T11:00:00Z') // 12:00 am, Sun 29 Nov at the yard
  const HALF_PAST = new Date('2026-11-28T11:30:00Z') // still the 28th in UTC, already the 29th at the yard
  const booked = makeTask({ id: 'booked', priority: 'high', scheduledFor: '2026-11-29' })
  const anyBooked = makeTask({ id: 'any-booked', assignedTo: null, scheduledFor: '2026-11-29' })
  const ready = makeTask({ id: 'ready' })
  const tasks = [booked, anyBooked, ready]
  const NOT_YET = "This job is booked for Sunday 29 November. It can't be started before then."

  it('is left out of the queue, Up next and Now before its day', () => {
    expect(ids(queueOrder(tasks, STAFF, EVE))).toEqual(['ready'])
    expect(ids(upNext(tasks, CREW, 'eyad', EVE))).toEqual(['ready'])
    expect(upNext(tasks, CREW, 'charlie', EVE)).toEqual([])
    expect(nowTask(tasks, CREW, 'eyad', EVE)?.id).toBe('ready')
    expect(nowTask(tasks, CREW, 'charlie', EVE)).toBeUndefined()
  })

  it('appears at yard midnight, even while it is still the day before in UTC', () => {
    for (const at of [MIDNIGHT, HALF_PAST]) {
      expect(ids(queueOrder(tasks, STAFF, at))).toEqual(['booked', 'any-booked', 'ready'])
      expect(ids(upNext(tasks, CREW, 'eyad', at))).toEqual(['any-booked', 'booked', 'ready'])
      expect(ids(upNext(tasks, CREW, 'charlie', at))).toEqual(['any-booked'])
      expect(nowTask(tasks, CREW, 'eyad', at)?.id).toBe('any-booked')
    }
  })

  it('stays live after its day', () => {
    expect(ids(queueOrder([makeTask({ id: 'late', scheduledFor: '2026-11-20' })], STAFF, EVE))).toEqual(['late'])
  })

  it('appears at midnight across a daylight saving change', () => {
    const spring = [makeTask({ id: 's', scheduledFor: '2026-09-28' })] // the day after NZDT starts (UTC+13)
    expect(queueOrder(spring, STAFF, new Date('2026-09-27T10:59:59Z'))).toEqual([])
    expect(ids(queueOrder(spring, STAFF, new Date('2026-09-27T11:00:00Z')))).toEqual(['s'])
    const autumn = [makeTask({ id: 'a', scheduledFor: '2027-04-05' })] // the day after NZST starts (UTC+12)
    expect(queueOrder(autumn, STAFF, new Date('2027-04-04T11:59:59Z'))).toEqual([])
    expect(ids(queueOrder(autumn, STAFF, new Date('2027-04-04T12:00:00Z')))).toEqual(['a'])
  })

  it("can't be started or claimed before its day, and can be on it", () => {
    expect(() => startTask(tasks, 'eyad', 'booked', EVE)).toThrow(NOT_YET)
    expect(() => claimTask(tasks, CREW, 'charlie', 'any-booked', EVE)).toThrow(NOT_YET)
    expect(startTask(tasks, 'eyad', 'booked', MIDNIGHT).find((t) => t.id === 'booked')?.status).toBe('in_progress')
    expect(claimTask(tasks, CREW, 'charlie', 'any-booked', MIDNIGHT).find((t) => t.id === 'any-booked')).toMatchObject({
      status: 'in_progress',
      assignedTo: 'charlie',
    })
  })

  it('never asks the busy question for a future day, but does on the day', () => {
    const working = makeTask({ id: 'current', status: 'in_progress' })
    const later = makeTask({ id: 'new', scheduledFor: '2026-11-29' })
    const result = placeRequest([working], CREW, later, undefined, EVE)
    expect(result.outcome).toBe('queued')
    expect(result.tasks.find((t) => t.id === 'new')).toMatchObject({ status: 'queued', scheduledFor: '2026-11-29', assignedTo: 'eyad' })
    expect(() => placeRequest([working], CREW, later, undefined, MIDNIGHT)).toThrow(/Eyad is busy/)
  })

  it('editing sends the booked day: the same day keeps it, another changes it, null clears it', () => {
    const changes = { details: 'Wash only', rego: null, priority: null, startBy: null, doneBy: null, assignedTo: 'eyad', scheduledFor: '2026-11-29' as string | null }
    expect(editTask([booked], CREW, 'booked', changes, EVE, null)[0].scheduledFor).toBe('2026-11-29')
    expect(editTask([booked], CREW, 'booked', { ...changes, scheduledFor: '2026-12-01' }, EVE, null)[0].scheduledFor).toBe('2026-12-01')
    expect(editTask([booked], CREW, 'booked', { ...changes, scheduledFor: null }, EVE, null)[0].scheduledFor).toBeNull()
  })
})

describe('workQueue: who sees which queue (Phase 36)', () => {
  const staff = [...STAFF, ADMIN]
  const tasks = [
    makeTask({ id: 'g-any', assignedTo: null }),
    makeTask({ id: 'g-eyad', assignedTo: 'eyad' }),
    makeTask({ id: 's-1', type: 'Service', team: 'service', assignedTo: null, details: 'Wipers' }),
  ]
  const ids = (id: string) => workQueue(tasks, staff, id).map((t) => t.id)

  it('gives a groomer the groomers jobs only', () => {
    expect(ids('eyad')).toEqual(['g-any', 'g-eyad'])
  })
  it('gives a person in the Service department the Service team queue only', () => {
    expect(ids('kiz')).toEqual(['s-1'])
  })
  it('gives the admin both, and a salesperson in another department neither', () => {
    expect(ids(ADMIN.id)).toEqual(['g-any', 's-1'])
    expect(ids('rosie')).toEqual([])
  })
  it('puts the Service team job on the Now card of the Service person', () => {
    expect(nowTask(tasks, staff, 'kiz')?.id).toBe('s-1')
  })
})
