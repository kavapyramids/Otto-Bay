import { describe, expect, it, vi } from 'vitest'
import { STAFF as EVERYONE } from '../data/seed.ts'
import { ADMIN, makeTask } from './fixtures.ts'
import { buildReport, handedOverWords, rangeStart, reportPeople, todayJobs, todayRing, todaySummary } from './reports.ts'
import type { Handover, Staff, Task } from './types.ts'

// Wednesday 25 Nov 2026, 2pm local time.
const NOW = new Date('2026-11-25T14:00:00')

/** A finished job: asked at `asked` (local), started `wait` min later, finished `work` min after that. */
/** The sample groomers (and Rosie and Tracy); the mechanics are EVERYONE's, used where a test is about them. */
const STAFF = EVERYONE.filter((s) => s.role !== 'mechanic')

function done(asked: string, wait: number, work: number, over: Partial<Task> = {}): Task {
  const at = new Date(asked).getTime()
  return makeTask({
    id: `${asked}-${over.createdBy ?? 'rosie'}-${over.assignedTo ?? 'eyad'}`,
    status: 'done',
    createdAt: new Date(at).toISOString(),
    startedAt: new Date(at + wait * 60_000).toISOString(),
    finishedAt: new Date(at + (wait + work) * 60_000).toISOString(),
    ...over,
  })
}

/** Runs `fn` as if the device were set to `zone`, then puts the test timezone back. */
function inZone(zone: string, fn: () => void) {
  vi.stubEnv('TZ', zone)
  try {
    fn()
  } finally {
    vi.unstubAllEnvs()
  }
}

describe('report ranges (Phase 32)', () => {
  it('today, 7 days and 30 days all start at midnight at the yard', () => {
    expect(rangeStart('today', NOW)).toEqual(new Date('2026-11-25T00:00:00'))
    expect(rangeStart('last7', NOW)).toEqual(new Date('2026-11-19T00:00:00'))
    expect(rangeStart('last30', NOW)).toEqual(new Date('2026-10-27T00:00:00'))
  })

  it('uses NZ midnight on a London laptop', () => {
    const nzNow = new Date('2026-11-25T14:00:00+13:00')
    inZone('Europe/London', () => {
      expect(rangeStart('today', nzNow).toISOString()).toBe(new Date('2026-11-25T00:00:00+13:00').toISOString())
      expect(rangeStart('last7', nzNow).toISOString()).toBe(new Date('2026-11-19T00:00:00+13:00').toISOString())
    })
  })

  it('the hour charts use the NZ hour on a New York laptop', () => {
    inZone('America/New_York', () => {
      const nzNow = new Date('2026-11-25T14:00:00+13:00')
      const job = done('2026-11-25T08:10:00+13:00', 10, 30)
      const r = buildReport([job], STAFF, 'today', nzNow)
      expect(r.hours.find((h) => h.started)?.hour).toBe(8)
      expect(r.buckets[0]).toMatchObject({ label: '8 am', total: 1 })
    })
  })
})

describe('buildReport (Phase 32)', () => {
  const eyad = (asked: string, wait: number, work: number, over: Partial<Task> = {}) => done(asked, wait, work, over)
  const charlie = (asked: string, wait: number, work: number, over: Partial<Task> = {}) => done(asked, wait, work, { assignedTo: 'charlie', ...over })
  const tasks = [
    eyad('2026-11-25T08:10', 10, 30, { priority: 'low' }), // started 8:20, finished 8:50
    eyad('2026-11-25T08:40', 20, 40, { doneBy: new Date('2026-11-25T09:30').toISOString() }), // finished 9:40, 10 min late
    charlie('2026-11-25T11:05', 30, 20, { priority: 'high', flagged: true, finishNote: 'Car not where the map says', rego: 'GBA202' }),
    eyad('2026-11-24T09:00', 5, 25, { doneBy: new Date('2026-11-24T10:00').toISOString() }), // yesterday, on time
    charlie('2026-11-20T09:00', 5, 25),
    eyad('2026-11-18T09:00', 5, 25), // the 7 days before
    makeTask({ id: 'queued', createdAt: '2026-11-25T13:00:00' }),
    makeTask({ id: 'cancelled', status: 'cancelled', createdAt: '2026-11-25T12:00:00' }),
  ]

  it('today: jobs finished, average wait and job, and how they compare with yesterday by this time', () => {
    const r = buildReport(tasks, STAFF, 'today', NOW)
    expect(r).toMatchObject({ jobsDone: 3, prevJobsDone: 1, avgWaitMin: 20, avgJobMin: 30, prevAvgWaitMin: 5, prevAvgJobMin: 25 })
    expect(r.jobsChange).toEqual({ words: '2 more than yesterday by this time (1)', dir: 'up' })
    expect(r.waitChange).toEqual({ words: '15 min slower than yesterday by this time', dir: 'up' })
    expect(r.jobChange).toEqual({ words: '5 min slower than yesterday by this time', dir: 'up' })
    expect(r.period).toBe('Wed 25 Nov')
    expect(r.upTo).toBe('2:00 pm')
  })

  it('on time: jobs with a Done by time, now and in the period before', () => {
    const r = buildReport(tasks, STAFF, 'today', NOW)
    expect(r).toMatchObject({ onTime: 0, onTimeOf: 1, onTimeShare: 0, prevOnTimeShare: 100 })
    expect(buildReport([], STAFF, 'today', NOW)).toMatchObject({ onTime: 0, onTimeOf: 0, onTimeShare: null, prevOnTimeShare: null })
  })

  it('7 days reaches back to last Thursday and compares with the 7 days before; 30 days takes the lot', () => {
    const r = buildReport(tasks, STAFF, 'last7', NOW)
    expect(r).toMatchObject({ jobsDone: 5, prevJobsDone: 1, period: 'Thu 19 to Wed 25 Nov' })
    expect(r.jobsChange).toEqual({ words: '4 more than the 7 days before (1)', dir: 'up' })
    expect(buildReport(tasks, STAFF, 'last30', NOW)).toMatchObject({ jobsDone: 6, prevJobsDone: 0, period: 'Tue 27 Oct to Wed 25 Nov' })
  })

  it('fewer, quicker and the same are said in words, with the arrow the right way', () => {
    const before = [eyad('2026-11-24T09:00', 30, 40), eyad('2026-11-24T10:00', 30, 40)]
    const r = buildReport([...before, eyad('2026-11-25T09:00', 10, 40)], STAFF, 'today', NOW)
    expect(r.jobsChange).toEqual({ words: '1 fewer than yesterday by this time (2)', dir: 'down' })
    expect(r.waitChange).toEqual({ words: '20 min quicker than yesterday by this time', dir: 'down' })
    expect(r.jobChange).toEqual({ words: 'Same as yesterday by this time', dir: null })
  })

  it('no jobs yet: zeros and no averages, said plainly', () => {
    const r = buildReport([], STAFF, 'today', NOW)
    expect(r).toMatchObject({ jobsDone: 0, avgWaitMin: null, avgJobMin: null, late: 0, flagged: 0, flags: [], busiestStartHour: null })
    expect(r.jobsChange).toEqual({ words: 'Same as yesterday by this time (0)', dir: null })
    expect(r.waitChange).toEqual({ words: 'None yet', dir: null })
    const firstDay = buildReport([eyad('2026-11-25T09:00', 10, 40)], STAFF, 'today', NOW)
    expect(firstDay.waitChange).toEqual({ words: 'None yesterday by this time', dir: null })
  })

  it('today is split by the hour finished, 8 am to 6 pm, and each groomer keeps their own colour slot', () => {
    const r = buildReport(tasks, STAFF, 'today', NOW)
    expect(r.series).toEqual([
      { id: 'eyad', name: 'Eyad', slot: 0, total: 2 },
      { id: 'charlie', name: 'Charlie', slot: 1, total: 1 },
    ])
    expect(r.buckets.map((b) => b.label)).toEqual(['8 am', '9 am', '10 am', '11 am', '12 pm', '1 pm', '2 pm', '3 pm', '4 pm', '5 pm'])
    expect(r.buckets.map((b) => b.counts)).toEqual([[1, 0], [1, 0], [0, 0], [0, 1], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0]])
    expect(r.buckets[0]).toMatchObject({ avgJobMin: 30, avgWaitMin: 10 })
    expect(r.buckets[2]).toMatchObject({ total: 0, avgJobMin: null, avgWaitMin: null })
    expect(r.buckets.find((b) => b.now)?.label).toBe('2 pm')
  })

  it('the hour charts always show 8 am to 6 pm: a job outside it is cut off, never stretches the hours', () => {
    const late = eyad('2026-11-25T18:30', 10, 40) // started 18:40, finished 19:20
    const r = buildReport([late], STAFF, 'today', new Date('2026-11-25T20:00'))
    expect(r.buckets.map((b) => b.label)).toEqual(['8 am', '9 am', '10 am', '11 am', '12 pm', '1 pm', '2 pm', '3 pm', '4 pm', '5 pm'])
    expect(r.hours.map((h) => h.hour)).toEqual([8, 9, 10, 11, 12, 13, 14, 15, 16, 17])
    expect(r.buckets.every((b) => b.total === 0)).toBe(true)
    // Not in the charts, but still counted everywhere else.
    expect(r).toMatchObject({ jobsDone: 1, avgJobMin: 40, busiestStartHour: null })
  })

  it('a job at 3 am counts in the totals, tiles, groomers and priority but is absent from the hour columns', () => {
    const early = eyad('2026-11-25T03:00', 5, 30, { priority: 'high' }) // started 3:05, finished 3:35
    const r = buildReport([early, ...tasks], STAFF, 'today', NOW)
    expect(r.jobsDone).toBe(4)
    expect(r.series[0]).toMatchObject({ id: 'eyad', total: 3 })
    expect(r.people[0]).toMatchObject({ id: 'eyad', jobsDone: 3 })
    expect(r.priority.high).toBe(2)
    expect(r.buckets.reduce((n, b) => n + b.total, 0)).toBe(3)
    expect(r.hours.reduce((n, h) => n + h.started + h.finished, 0)).toBe(6)
    expect(r.hours.some((h) => h.hour === 3)).toBe(false)
    expect(r.busiestStartHour).toBe(8)
    // Over 7 days the "When work happens" chart clips the same way.
    expect(buildReport([early, ...tasks], STAFF, 'last7', NOW).hours.map((h) => h.hour)).toEqual([8, 9, 10, 11, 12, 13, 14, 15, 16, 17])
  })

  it('7 days and 30 days are split by day, today last', () => {
    const r = buildReport(tasks, STAFF, 'last7', NOW)
    expect(r.buckets.map((b) => b.label)).toEqual(['Thu 19', 'Fri 20', 'Sat 21', 'Sun 22', 'Mon 23', 'Tue 24', 'Today'])
    expect(r.buckets.map((b) => b.short)).toEqual(['T', 'F', 'S', 'S', 'M', 'T', 'Today'])
    expect(r.buckets.map((b) => b.counts)).toEqual([[0, 0], [0, 1], [0, 0], [0, 0], [0, 0], [1, 0], [2, 1]])
    // Days with no jobs have no average: the line leaves a gap, not a zero.
    expect(r.buckets.map((b) => b.avgJobMin)).toEqual([null, 25, null, null, null, 25, 30])
    expect(r.buckets.at(-1)?.now).toBe(true)
    expect(buildReport(tasks, STAFF, 'last30', NOW).buckets).toHaveLength(30)
  })

  it('when work happens: started and finished per hour, and the busiest start hour (the earliest on a tie)', () => {
    const r = buildReport(tasks, STAFF, 'today', NOW)
    expect(r.hours.filter((h) => h.started || h.finished)).toEqual([
      { hour: 8, started: 1, finished: 1 },
      { hour: 9, started: 1, finished: 1 },
      { hour: 11, started: 1, finished: 1 },
    ])
    expect(r.hours[0].hour).toBe(8)
    expect(r.hours.at(-1)?.hour).toBe(17)
    expect(r.busiestStartHour).toBe(8)
  })

  it('by person: jobs, average job and wait, on time and flagged, every active groomer and mechanic listed, tagged by role', () => {
    const r = buildReport(tasks, EVERYONE, 'today', NOW)
    const none = { handedOver: 0, handedOverMin: 0 }
    const idle = { jobsDone: 0, avgJobMin: null, avgWaitMin: null, onTime: 0, onTimeOf: 0, flagged: 0, ...none }
    expect(r.people).toEqual([
      { id: 'eyad', name: 'Eyad', role: 'groomer', slot: 0, jobsDone: 2, avgJobMin: 35, avgWaitMin: 15, onTime: 0, onTimeOf: 1, flagged: 0, ...none },
      { id: 'charlie', name: 'Charlie', role: 'groomer', slot: 1, jobsDone: 1, avgJobMin: 20, avgWaitMin: 30, onTime: 0, onTimeOf: 0, flagged: 1, ...none },
      { id: 'kiz', name: 'Kiz', role: 'mechanic', slot: 2, ...idle },
      { id: 'hemi', name: 'Hemi', role: 'mechanic', slot: 3, ...idle },
      { id: 'priya', name: 'Priya', role: 'mechanic', slot: 3, ...idle },
    ])
    expect(buildReport([], EVERYONE, 'today', NOW).people.map((g) => [g.name, g.jobsDone, g.avgJobMin])).toEqual([
      ['Eyad', 0, null],
      ['Charlie', 0, null],
      ['Kiz', 0, null],
      ['Hemi', 0, null],
      ['Priya', 0, null],
    ])
  })

  it('priority split (a blank priority is Medium), finished late, flagged jobs newest first', () => {
    const later = charlie('2026-11-25T12:00', 5, 5, { id: 'later', flagged: true, finishNote: 'Flat tyre' })
    const r = buildReport([...tasks, later], STAFF, 'today', NOW)
    expect(r.priority).toEqual({ high: 1, medium: 2, low: 1 })
    expect(r.late).toBe(1)
    expect(r.flagged).toBe(2)
    expect(r.flags.map((t) => t.finishNote)).toEqual(['Flat tyre', 'Car not where the map says'])
  })

  it('the groomer filter narrows every number to one groomer and keeps their colour', () => {
    const r = buildReport(tasks, STAFF, 'last7', NOW, 'charlie')
    expect(r).toMatchObject({ jobsDone: 2, flagged: 1 })
    expect(r.series).toEqual([{ id: 'charlie', name: 'Charlie', slot: 1, total: 2 }])
    expect(r.people.map((g) => g.name)).toEqual(['Charlie'])
    expect(r.buckets.at(-1)?.counts).toEqual([1])
  })

  it('counts a job finished after the clock last ticked (the page clock updates every 30 seconds)', () => {
    expect(buildReport([eyad('2026-11-25T13:30', 10, 30)], STAFF, 'today', NOW).jobsDone).toBe(1)
  })

  it('keeps two groomers with the same name apart (grouped by who, not by name)', () => {
    const twins = STAFF.map((s) => (s.id === 'charlie' ? { ...s, name: 'Eyad' } : s))
    const r = buildReport([eyad('2026-11-25T09:00', 5, 20), charlie('2026-11-25T10:00', 5, 40)], twins, 'today', NOW)
    expect(r.people.map((g) => [g.id, g.avgJobMin])).toEqual([
      ['eyad', 20],
      ['charlie', 40],
    ])
  })
})

describe('groomer colours: three named, then Other (Phase 32)', () => {
  const groomer = (id: string, name: string): Staff => ({ id, name, role: 'groomer', rank: 0, shiftStatus: 'on_shift', active: true })
  const crew = [...STAFF, groomer('ana', 'Ana'), groomer('bo', 'Bo'), ADMIN]

  it('the first three active groomers get slots 0 to 2; a fourth, a hidden groomer and the admin share Other', () => {
    const jobs = [
      done('2026-11-25T09:00', 5, 20, { assignedTo: 'ana' }),
      done('2026-11-25T09:10', 5, 20, { assignedTo: 'bo' }),
      done('2026-11-25T09:20', 5, 20, { assignedTo: 'karlos' }),
    ]
    const r = buildReport(jobs, crew, 'today', NOW)
    expect(r.series).toEqual([
      { id: 'eyad', name: 'Eyad', slot: 0, total: 0 },
      { id: 'charlie', name: 'Charlie', slot: 1, total: 0 },
      { id: 'ana', name: 'Ana', slot: 2, total: 1 },
      { id: 'other', name: 'Other', slot: 3, total: 2 },
    ])
    expect(r.jobsDone).toBe(3)
    expect(r.people.map((g) => [g.name, g.slot])).toEqual([
      ['Eyad', 0],
      ['Charlie', 1],
      ['Ana', 2],
      ['Bo', 3],
    ])
  })

  it('the filter lists active groomers and mechanics, never the admin', () => {
    expect(reportPeople(crew).map((s) => s.id)).toEqual(['eyad', 'charlie', 'ana', 'bo'])
    expect(reportPeople([...crew, ...EVERYONE.filter((s) => s.role === 'mechanic')]).map((s) => s.id)).toEqual(['eyad', 'charlie', 'ana', 'bo', 'kiz', 'hemi', 'priya'])
  })

  it("a mechanic's finished job counts for them: their own row, tagged Mechanic, and the filter narrows to them", () => {
    const job = done('2026-11-25T09:00', 5, 25, { assignedTo: 'kiz', team: 'service', type: 'Service' })
    const all = buildReport([job], EVERYONE, 'today', NOW)
    expect(all.people.find((p) => p.id === 'kiz')).toMatchObject({ role: 'mechanic', jobsDone: 1, avgJobMin: 25 })
    const one = buildReport([job], EVERYONE, 'today', NOW, 'kiz')
    expect(one).toMatchObject({ jobsDone: 1 })
    expect(one.people.map((p) => p.name)).toEqual(['Kiz'])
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

  it("the Office ring (Phase 32): jobs done out of today's total (done, on the go and waiting), the same jobs as the chart rows", () => {
    expect(todayRing(todaySummary(tasks, STAFF, NOW))).toEqual({ done: 3, total: 6, percent: 50 })
    expect(todayRing(todaySummary(tasks, STAFF, NOW)).total).toBe(todayJobs(tasks, STAFF, NOW).length)
    expect(todayRing(todaySummary([], STAFF, NOW))).toEqual({ done: 0, total: 0, percent: null })
    // Rounded to a whole percent: 1 of 3 is 33.
    expect(todayRing({ ...todaySummary([], STAFF, NOW), done: 1, waiting: 2 })).toEqual({ done: 1, total: 3, percent: 33 })
  })

  it("the Office tiles compare with yesterday by this time: averages and the on-time count (Phase 32)", () => {
    const by = (s: string) => new Date(s).toISOString()
    const day = [
      ...tasks,
      done('2026-11-24T08:00:00', 5, 25, { id: 'y-on', doneBy: by('2026-11-24T09:00:00') }), // on time
      done('2026-11-24T10:00:00', 5, 25, { id: 'y-late', doneBy: by('2026-11-24T10:10:00') }), // late
      done('2026-11-24T15:00:00', 5, 25, { id: 'y-after', doneBy: by('2026-11-24T16:00:00') }), // after 2 pm yesterday: not counted
    ]
    expect(buildReport(day, STAFF, 'today', NOW)).toMatchObject({ onTime: 1, onTimeOf: 2, prevOnTime: 1, prevOnTimeOf: 2, prevAvgWaitMin: 5, prevAvgJobMin: 25 })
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

  it('a paused job is counted and listed as paused, not waiting (Phase 38)', () => {
    const held = makeTask({ id: 'held', rego: 'GBB505', createdAt: '2026-11-25T12:30:00', startedAt: '2026-11-25T12:40:00', pausedAt: '2026-11-25T12:50:00' })
    const all = [...tasks, held]
    expect(todaySummary(all, STAFF, NOW)).toMatchObject({ onTheGo: 1, paused: 1, waiting: 2 })
    expect(todayJobs(all, STAFF, NOW).find((r) => r.id === 'held')).toMatchObject({ paused: true, status: 'waiting' })
    expect(todayJobs(all, STAFF, NOW).filter((r) => r.paused)).toHaveLength(1)
    expect(todayRing(todaySummary(all, STAFF, NOW)).total).toBe(7)
  })

  it('late is the same everywhere: seconds past Done by is "1 min late", not on time', () => {
    const by = new Date('2026-11-25T09:00:00').toISOString()
    const seconds = done('2026-11-25T08:00:00', 10, 50, { id: 's', doneBy: by, finishedAt: new Date('2026-11-25T09:00:30').toISOString() })
    expect(todayJobs([seconds], STAFF, NOW)[0].lateMin).toBe(1)
    expect(todaySummary([seconds], STAFF, NOW)).toMatchObject({ onTime: 0, onTimeOf: 1 })
    expect(buildReport([seconds], STAFF, 'today', NOW)).toMatchObject({ late: 1, onTime: 0, onTimeOf: 1 })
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
    const r = buildReport([mine, eyads], staff, 'today', NOW)
    expect(r.jobsDone).toBe(2)
    expect(r.people.map((g) => g.name)).toEqual(['Eyad', 'Charlie'])
    expect(r.series.at(-1)).toEqual({ id: 'other', name: 'Other', slot: 3, total: 1 })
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

  it('the report averages the wait from the later of booking and its day', () => {
    expect(buildReport([booked, sameDay], STAFF, 'today', now).avgWaitMin).toBe(20) // (30 + 10) / 2
  })

  it('today at the yard and the job chart do the same', () => {
    expect(todaySummary([booked, sameDay], STAFF, now).avgWaitMin).toBe(20)
    expect(todayJobs([booked], STAFF, now)[0].askedAt).toBe('2026-11-24T11:00:00.000Z')
    expect(todayJobs([sameDay], STAFF, now)[0].askedAt).toBe(sameDay.createdAt)
  })
})

describe('started and handed over (Phase 38)', () => {
  const given = (fromId: string, at: string, min: number): Handover => ({ taskId: 't', byId: 'tracy', fromId, toId: null, startedAt: new Date(new Date(at).getTime() - min * 60_000).toISOString(), at: new Date(at).toISOString(), note: null })
  const handovers = [given('eyad', '2026-11-25T10:00:00', 30), given('eyad', '2026-11-25T12:00:00', 18), given('charlie', '2026-11-25T09:00:00', 5), given('eyad', '2026-11-24T10:00:00', 60)]

  it('counts them for the person who was on it, in the range, apart from jobs done', () => {
    const r = buildReport([], STAFF, 'today', NOW, null, null, handovers)
    const eyad = r.people.find((p) => p.id === 'eyad')!
    expect([r.jobsDone, r.handedOver, r.handedOverMin, eyad.jobsDone]).toEqual([0, 3, 53, 0])
    expect(handedOverWords(eyad)).toBe('2 started and handed over, 48 min spent')
    expect(handedOverWords(buildReport([], STAFF, 'today', NOW).people[0])).toBe('None started and handed over')
    expect(buildReport([], STAFF, 'last7', NOW, 'eyad', null, handovers)).toMatchObject({ handedOver: 3, handedOverMin: 108 })
  })
})
