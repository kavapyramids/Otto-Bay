import { describe, expect, it, vi } from 'vitest'
import { STAFF } from '../data/seed.ts'
import type { LogEntry } from '../data/store.ts'
import { ADMIN, makeTask } from './fixtures.ts'
import { buildReport, rangeStart, todayJobs, todaySummary } from './reports.ts'
import type { Task } from './types.ts'

// Wednesday 25 Nov 2026, 2pm local time.
const NOW = new Date('2026-11-25T14:00:00')

/** A finished job: asked at `asked` (local), started `wait` min later, finished `work` min after that. */
function done(asked: string, wait: number, work: number, over: Partial<Task> = {}): Task {
  const at = new Date(asked).getTime()
  return makeTask({
    id: `${asked}-${over.createdBy ?? 'rosie'}`,
    status: 'done',
    createdAt: new Date(at).toISOString(),
    startedAt: new Date(at + wait * 60_000).toISOString(),
    finishedAt: new Date(at + (wait + work) * 60_000).toISOString(),
    ...over,
  })
}

const sorted = (at: string, staffId = 'tama'): LogEntry => ({ at: new Date(at).toISOString(), staffId, action: 'sorted_myself', taskId: null, rego: null, note: null })

describe('report date ranges', () => {
  it('today starts at local midnight, this week on Monday, last 7 days six days before today', () => {
    expect(rangeStart('today', NOW)).toEqual(new Date('2026-11-25T00:00:00'))
    expect(rangeStart('week', NOW)).toEqual(new Date('2026-11-23T00:00:00'))
    expect(rangeStart('last7', NOW)).toEqual(new Date('2026-11-19T00:00:00'))
  })
})

/** Runs `fn` as if the device were set to `zone`, then puts the test timezone back. */
function inZone(zone: string, fn: () => void) {
  vi.stubEnv('TZ', zone)
  try {
    fn()
  } finally {
    vi.unstubAllEnvs()
  }
}

describe('reports use New Zealand time, whatever the device is set to', () => {
  // 2pm Wednesday 25 Nov in Christchurch (NZDT, UTC+13) is 1am Wednesday in London.
  const nzNow = new Date('2026-11-25T14:00:00+13:00')

  it('today and this week start at NZ midnight on a London laptop', () => {
    inZone('Europe/London', () => {
      expect(rangeStart('today', nzNow).toISOString()).toBe(new Date('2026-11-25T00:00:00+13:00').toISOString())
      expect(rangeStart('week', nzNow).toISOString()).toBe(new Date('2026-11-23T00:00:00+13:00').toISOString())
      expect(rangeStart('last7', nzNow).toISOString()).toBe(new Date('2026-11-19T00:00:00+13:00').toISOString())
    })
  })

  it('the by-hour chart uses the NZ hour the job was asked for', () => {
    inZone('America/New_York', () => {
      const job = done('2026-11-25T08:10:00+13:00', 10, 30)
      expect(buildReport([job], [], STAFF, 'today', nzNow).byHour).toEqual([{ hour: 8, count: 1 }])
    })
  })
})

describe('buildReport', () => {
  const tasks = [
    done('2026-11-25T08:10', 10, 30, { type: 'Groom car', createdBy: 'rosie' }),
    done('2026-11-25T08:40', 20, 40, { type: 'Airport pickup', createdBy: 'tracy', doneBy: new Date('2026-11-25T09:30').toISOString() }),
    done('2026-11-25T11:05', 30, 20, { type: 'Groom car', createdBy: 'rosie', flagged: true, finishNote: 'Car not where the map says' }),
    done('2026-11-24T09:00', 5, 25, { type: 'Other', createdBy: 'rj' }),
    done('2026-11-20T09:00', 5, 25, { createdBy: 'kiz' }),
    makeTask({ id: 'queued', createdAt: '2026-11-25T13:00:00' }),
    makeTask({ id: 'cancelled', status: 'cancelled', createdAt: '2026-11-25T12:00:00' }),
  ]
  const log = [sorted('2026-11-25T10:00'), sorted('2026-11-24T10:00'), { ...sorted('2026-11-25T10:30'), action: 'created' as const }]

  it('today: counts finished jobs, average wait and job time, late, flagged and sorted it myself', () => {
    const r = buildReport(tasks, log, STAFF, 'today', NOW)
    expect(r.jobsDone).toBe(3)
    expect(r.avgWaitMin).toBe(20) // (10 + 20 + 30) / 3
    expect(r.avgJobMin).toBe(30) // (30 + 40 + 20) / 3
    expect(r.late).toBe(1) // the airport pickup finished 9.40, due 9.30
    expect(r.flagged).toBe(1)
    expect(r.sortedMyself).toBe(1)
  })

  it('this week includes Monday and Tuesday; last 7 days reaches back to last Friday', () => {
    expect(buildReport(tasks, log, STAFF, 'week', NOW)).toMatchObject({ jobsDone: 4, sortedMyself: 2 })
    expect(buildReport(tasks, log, STAFF, 'last7', NOW).jobsDone).toBe(5)
  })

  it('breaks jobs down by type and by who asked (names, most first), and by the hour they were asked', () => {
    const r = buildReport(tasks, log, STAFF, 'today', NOW)
    expect(r.byType).toEqual([
      { label: 'Groom car', count: 2 },
      { label: 'Airport pickup', count: 1 },
    ])
    expect(r.byAsker).toEqual([
      { label: 'Rosie', count: 2 },
      { label: 'Tracy', count: 1 },
    ])
    expect(r.byHour).toEqual([
      { hour: 8, count: 2 },
      { hour: 9, count: 0 },
      { hour: 10, count: 0 },
      { hour: 11, count: 1 },
    ])
  })

  it('lists flagged jobs newest first', () => {
    const r = buildReport([...tasks, done('2026-11-25T12:00', 5, 5, { id: 'later', flagged: true, finishNote: 'Flat tyre' })], log, STAFF, 'today', NOW)
    expect(r.flags.map((t) => t.finishNote)).toEqual(['Flat tyre', 'Car not where the map says'])
  })

  it('counts a job finished after the clock last ticked (the page clock updates every 30 seconds)', () => {
    const justNow = done('2026-11-25T13:30', 10, 30, { id: 'just-now' }) // finished 14:10, after NOW
    expect(buildReport([justNow], [], STAFF, 'today', NOW).jobsDone).toBe(1)
  })

  it('an empty range gives zeros and no averages', () => {
    const r = buildReport([], [], STAFF, 'today', NOW)
    expect(r).toMatchObject({ jobsDone: 0, avgWaitMin: null, avgJobMin: null, late: 0, flagged: 0, sortedMyself: 0, byType: [], byAsker: [], byHour: [], flags: [] })
    // Every active groomer is still listed, with 0.
    expect(r.byGroomer.map((g) => g.jobsDone)).toEqual(STAFF.filter((s) => s.role === 'groomer' && s.active).map(() => 0))
  })
})

describe('By groomer (Phase 8)', () => {
  const charlie = { ...STAFF.find((s) => s.id === 'eyad')!, id: 'charlie', name: 'Charlie' }
  const crew = [...STAFF, charlie]

  it('jobs done and average job time (start to finish) per groomer, most jobs first', () => {
    const tasks = [
      done('2026-11-25T09:00:00', 5, 20),
      done('2026-11-25T10:00:00', 5, 30, { assignedTo: 'charlie' }),
      done('2026-11-25T11:00:00', 5, 41, { assignedTo: 'charlie' }),
      // Last week and queued jobs don't count.
      done('2026-11-18T09:00:00', 5, 90, { assignedTo: 'charlie' }),
      makeTask({ id: 'q', assignedTo: 'charlie' }),
    ]
    const report = buildReport(tasks, [], crew, 'today', NOW)
    expect(report.byGroomer).toEqual([
      { label: 'Charlie', jobsDone: 2, avgJobMin: 36 },
      { label: 'Eyad', jobsDone: 1, avgJobMin: 20 },
    ])
    // The existing numbers still cover every groomer.
    expect(report.jobsDone).toBe(3)
    expect(report.avgJobMin).toBe(30)
  })

  it('keeps two groomers with the same name apart (grouped by who, not by name)', () => {
    const tasks = [done('2026-11-25T09:00:00', 5, 20), done('2026-11-25T10:00:00', 5, 40, { assignedTo: 'charlie' })]
    const report = buildReport(tasks, [], STAFF.map((s) => (s.id === 'charlie' ? { ...s, name: 'Eyad' } : s)), 'today', NOW)
    expect(report.byGroomer).toEqual([
      { label: 'Eyad', jobsDone: 1, avgJobMin: 20 },
      { label: 'Eyad', jobsDone: 1, avgJobMin: 40 },
    ])
  })
})

describe('today at the yard (Phase 9)', () => {
  const tasks = [
    done('2026-11-25T08:10:00', 10, 30, { id: 'a', rego: 'GBA101', doneBy: new Date('2026-11-25T09:00:00').toISOString() }), // finishes 8:50, on time
    done('2026-11-25T09:00:00', 20, 20, { id: 'b', rego: 'GBA414', assignedTo: 'charlie', doneBy: new Date('2026-11-25T09:30:00').toISOString() }), // finishes 9:40, 10 min late
    done('2026-11-25T10:00:00', 30, 10, { id: 'c', type: 'Airport pickup' }),
    done('2026-11-24T09:00:00', 5, 25, { id: 'yesterday' }),
    makeTask({ id: 'go', status: 'in_progress', rego: 'GBB616', createdAt: '2026-11-25T12:00:00', startedAt: '2026-11-25T12:10:00' }),
    makeTask({ id: 'wait', rego: 'GBB404', createdAt: '2026-11-25T13:00:00' }),
    makeTask({ id: 'any', assignedTo: null, createdAt: '2026-11-25T13:30:00' }),
    makeTask({ id: 'cancelled', status: 'cancelled', createdAt: '2026-11-25T12:00:00' }),
  ]

  it('counts done, on the go and waiting, with averages and the on-time count', () => {
    expect(todaySummary(tasks, STAFF, NOW)).toMatchObject({ done: 3, onTheGo: 1, waiting: 2, avgWaitMin: 20, avgJobMin: 20, onTime: 1, onTimeOf: 2 })
  })

  it('lists every active groomer, with 0 jobs and no average when they have none', () => {
    expect(todaySummary(tasks, STAFF, NOW).groomers).toEqual([
      { id: 'eyad', name: 'Eyad', jobsDone: 2, avgJobMin: 20 },
      { id: 'charlie', name: 'Charlie', jobsDone: 1, avgJobMin: 20 },
    ])
    const crew = STAFF.map((p) => (p.id === 'charlie' ? { ...p, active: false } : p))
    expect(todaySummary([], crew, NOW).groomers).toEqual([{ id: 'eyad', name: 'Eyad', jobsDone: 0, avgJobMin: null }])
  })

  it('an empty day is all zeros', () => {
    expect(todaySummary([], STAFF, NOW)).toMatchObject({ done: 0, onTheGo: 0, waiting: 0, avgWaitMin: null, avgJobMin: null, onTime: 0, onTimeOf: 0 })
  })

  it('chart rows: asked order, rego or type, who it is for, status and minutes late', () => {
    const rows = todayJobs(tasks, STAFF, NOW)
    expect(rows.map((r) => [r.id, r.label, r.who, r.status])).toEqual([
      ['a', 'GBA101', 'Eyad', 'done'],
      ['b', 'GBA414', 'Charlie', 'done'],
      ['c', 'Airport pickup', 'Eyad', 'done'],
      ['go', 'GBB616', 'Eyad', 'on_the_go'],
      ['wait', 'GBB404', 'Eyad', 'waiting'],
      ['any', 'Groom car', 'Any groomer', 'waiting'],
    ])
    expect(rows.map((r) => r.lateMin)).toEqual([null, 10, null, null, null, null])
    expect(rows[3].finishedAt).toBeNull()
  })

  it('late is the same everywhere: seconds past Done by is "1 min late", not on time', () => {
    const by = new Date('2026-11-25T09:00:00').toISOString()
    const seconds = done('2026-11-25T08:00:00', 10, 50, { id: 's', doneBy: by, finishedAt: new Date('2026-11-25T09:00:30').toISOString() })
    expect(todayJobs([seconds], STAFF, NOW)[0].lateMin).toBe(1)
    expect(todaySummary([seconds], STAFF, NOW)).toMatchObject({ onTime: 0, onTimeOf: 1 })
  })

  it('done count matches the Done today fold, even for a job with no start time', () => {
    const noStart = done('2026-11-25T09:00:00', 0, 10, { id: 'ns', startedAt: null })
    expect(todaySummary([noStart], STAFF, NOW)).toMatchObject({ done: 1, avgJobMin: null })
  })

  it('uses NZ midnight on a London laptop', () => {
    inZone('Europe/London', () => {
      const nz = new Date('2026-11-25T14:00:00+13:00')
      const early = done('2026-11-25T00:30:00+13:00', 5, 10, { id: 'early' })
      const old = done('2026-11-24T23:30:00+13:00', 5, 10, { id: 'old' })
      expect(todaySummary([early, old], STAFF, nz).done).toBe(1)
    })
  })
})

describe('the KP admin in the reports (Phase 13, Phase 26)', () => {
  const staff = [...STAFF, ADMIN]
  const mine = done('2026-11-25T09:00:00', 10, 20, { assignedTo: 'karlos', createdBy: 'karlos' })
  const eyads = done('2026-11-25T10:00:00', 10, 30)

  it("counts the admin's finished jobs in the totals, but never gives it a groomer row", () => {
    const r = buildReport([mine, eyads], [], staff, 'today', NOW)
    expect(r.jobsDone).toBe(2)
    expect(r.byGroomer.map((g) => g.label)).toEqual(['Eyad', 'Charlie'])
    expect(r.byAsker.map((b) => b.label)).toEqual(['Office', 'Rosie'])
    expect(buildReport([mine, eyads], [], staff, 'today', NOW, ADMIN).byAsker.map((b) => b.label)).toEqual(['Karlos (KP)', 'Rosie'])
  })

  it('"Today so far" counts its jobs; the groomers list leaves it out and the chart says Office to staff', () => {
    const today = todaySummary([mine, eyads], staff, NOW)
    expect(today.done).toBe(2)
    expect(today.groomers.map((g) => g.id)).toEqual(['eyad', 'charlie'])
    for (const viewer of STAFF) expect(todayJobs([mine], staff, NOW, viewer)[0].who).toBe('Office')
    expect(todayJobs([mine], staff, NOW, ADMIN)[0].who).toBe('Karlos (KP)')
  })
})

describe('booked jobs in today at the yard (Phase 14)', () => {
  it('leaves a future-day job out of the chart and the waiting count, then counts it from its day', () => {
    const booked = makeTask({ id: 'b', createdAt: '2026-11-25T08:00:00', scheduledFor: '2026-11-26' })
    expect(todayJobs([booked], STAFF, NOW)).toEqual([])
    expect(todaySummary([booked], STAFF, NOW).waiting).toBe(0)
    const onDay = { ...booked, scheduledFor: '2026-11-25' }
    expect(todayJobs([onDay], STAFF, NOW).map((r) => r.id)).toEqual(['b'])
    expect(todaySummary([onDay], STAFF, NOW).waiting).toBe(1)
  })
})

describe('a booked job waits from midnight at the yard on its day, not from when it was booked (Phase 14)', () => {
  // 25 Nov at the yard starts at 24 Nov 11:00 UTC (NZDT). Booked a week ahead, started 30 minutes after midnight.
  const now = new Date('2026-11-25T00:00:00Z')
  const booked = makeTask({
    id: 'booked',
    status: 'done',
    scheduledFor: '2026-11-25',
    createdAt: '2026-11-18T01:00:00Z',
    startedAt: '2026-11-24T11:30:00Z',
    finishedAt: '2026-11-24T12:00:00Z',
  })
  // Booked for today after midnight: the later time, when it was asked, still counts.
  const sameDay = { ...booked, id: 'same-day', createdAt: '2026-11-24T20:00:00Z', startedAt: '2026-11-24T20:10:00Z', finishedAt: '2026-11-24T20:40:00Z' }

  it('the report averages from the later of booking and its day, and counts the hour it went live', () => {
    const r = buildReport([booked, sameDay], [], STAFF, 'today', now)
    expect(r.avgWaitMin).toBe(20) // (30 + 10) / 2
    expect(r.byHour[0]).toEqual({ hour: 0, count: 1 })
  })

  it('today at the yard and the job chart do the same', () => {
    expect(todaySummary([booked, sameDay], STAFF, now).avgWaitMin).toBe(20)
    expect(todayJobs([booked], STAFF, now)[0].askedAt).toBe('2026-11-24T11:00:00.000Z')
    expect(todayJobs([sameDay], STAFF, now)[0].askedAt).toBe(sameDay.createdAt)
  })
})
