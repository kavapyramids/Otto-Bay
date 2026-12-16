import { describe, expect, it } from 'vitest'
import { STAFF, YARDS } from '../data/seed.ts'
import type { LogEntry } from '../data/store.ts'
import { ADMIN, makeTask } from './fixtures.ts'
import { seenBy } from './permissions.ts'
import type { Staff } from './types.ts'
import { carSummary, doerWord, groupByDay, historyLines, sentFrom, isOldType, historyCsv, historyRows, matchesHistory, readFilters, toQuery, writeFilters, type HistoryFilters, type HistoryRow } from './history.ts'

const NONE: HistoryFilters = { from: null, to: null, type: null, askedBy: null, groomer: null, rego: null, flagged: false }

const done = makeTask({ id: 'done', status: 'done', type: 'Groom car', rego: 'GBA202', createdBy: 'rosie', finishedAt: '2026-11-24T10:00:00+13:00', finishNote: 'All good' })
const flagged = makeTask({ id: 'flag', status: 'done', type: 'Airport pickup', rego: 'GBB404', createdBy: 'tracy', flagged: true, finishedAt: '2026-11-23T09:00:00+13:00' })
const cancelled = makeTask({ id: 'gone', status: 'cancelled', type: 'Other', createdBy: 'martin', createdAt: '2026-11-22T08:00:00+13:00', assignedTo: null })
const queued = makeTask({ id: 'q' })
const log: LogEntry[] = [
  { at: '2026-11-22T09:30:00+13:00', staffId: 'martin', action: 'cancelled', taskId: 'gone', rego: null, note: null },
  { at: '2026-11-24T11:00:00+13:00', staffId: 'tama', action: 'sorted_myself', taskId: null, rego: 'GBC727', note: null },
  { at: '2026-11-24T11:05:00+13:00', staffId: 'eyad', action: 'car_status', taskId: null, rego: 'GBA202', note: null },
]
const rows = historyRows([queued, cancelled, done, flagged], log)

describe('history rows (Phase 6, task 3)', () => {
  it('every finished, cancelled and "sorted it myself" job, newest first; nothing still waiting', () => {
    expect(rows.map((r) => [r.kind, r.id])).toEqual([
      ['sorted_myself', 'log-2026-11-23T22:00:00.000Z-tama'],
      ['done', 'done'],
      ['done', 'flag'],
      ['cancelled', 'gone'],
    ])
  })

  it('a cancelled job is dated when it was cancelled; a sorted-myself one keeps who and which rego', () => {
    expect(rows.find((r) => r.id === 'gone')?.at).toBe(new Date('2026-11-22T09:30:00+13:00').toISOString())
    expect(rows[0]).toMatchObject({ kind: 'sorted_myself', askedBy: 'tama', rego: 'GBC727', type: null, flagged: false })
  })

  it("a job the admin cancelled is still dated when it was cancelled for staff, who never see the admin's rows (Phase 26)", () => {
    const full: LogEntry[] = [
      { at: '2026-11-22T09:45:00+13:00', staffId: 'karlos', action: 'cancelled', taskId: 'gone', rego: null, note: null },
      { at: '2026-11-22T10:00:00+13:00', staffId: 'karlos', action: 'sorted_myself', taskId: null, rego: 'GBC999', note: null },
    ]
    const seen = seenBy(full, [...STAFF, ADMIN], STAFF.find((s) => s.id === 'rj'))
    const theirs = historyRows([cancelled], seen, full)
    expect(theirs.map((r) => [r.id, r.at])).toEqual([['gone', new Date('2026-11-22T09:45:00+13:00').toISOString()]])
  })

  it('each row knows its groomer (Phase 8); nobody for a sorted-myself one', () => {
    expect(rows.map((r) => r.groomer)).toEqual([null, 'eyad', 'eyad', null])
  })
})

describe('history filters', () => {
  const pick = (f: Partial<HistoryFilters>) => rows.filter((r) => matchesHistory(r, toQuery({ ...NONE, ...f }))).map((r) => r.id)

  it('date range in NZ days, both ends included', () => {
    expect(pick({ from: '2026-11-23', to: '2026-11-23' })).toEqual(['flag'])
    expect(pick({ from: '2026-11-24' })).toEqual(['log-2026-11-23T22:00:00.000Z-tama', 'done'])
    expect(pick({ to: '2026-11-22' })).toEqual(['gone'])
  })

  it('job type, who asked, part of a rego, flagged only', () => {
    expect(pick({ type: 'Groom car' })).toEqual(['done'])
    expect(pick({ askedBy: 'tama' })).toEqual(['log-2026-11-23T22:00:00.000Z-tama'])
    expect(pick({ rego: 'gbb' })).toEqual(['flag'])
    expect(pick({ flagged: true })).toEqual(['flag'])
    expect(pick({ type: 'Groom car', flagged: true })).toEqual([])
  })

  it('groomer (Phase 8)', () => {
    const charlies = historyRows([{ ...done, id: 'c', assignedTo: 'charlie' }, done], [])
    expect(charlies.filter((r) => matchesHistory(r, toQuery({ ...NONE, groomer: 'charlie' }))).map((r) => r.id)).toEqual(['c'])
    expect(pick({ groomer: 'eyad' })).toEqual(['done', 'flag'])
  })

  it('the range starts at NZ midnight and ends at the next NZ midnight', () => {
    expect(toQuery({ ...NONE, from: '2026-11-24', to: '2026-11-24' })).toMatchObject({
      since: new Date('2026-11-24T00:00:00+13:00').toISOString(),
      before: new Date('2026-11-25T00:00:00+13:00').toISOString(),
    })
  })

  it('filters live in the URL: read back what was written, and ignore anything that is not valid', () => {
    const f: HistoryFilters = { from: '2026-11-01', to: '2026-11-24', type: 'Airport pickup', askedBy: 'tracy', groomer: 'eyad', rego: 'GBA2', flagged: true }
    expect(readFilters(writeFilters(f))).toEqual(f)
    expect(writeFilters(NONE).toString()).toBe('')
    expect(readFilters(new URLSearchParams('from=yesterday&type=Wash&groomer=<b>&rego=<b>&flagged=yes'))).toEqual(NONE)
    expect(readFilters(new URLSearchParams('rego=gba 202'))).toMatchObject({ rego: 'GBA202' })
  })
})

describe('car history summary', () => {
  it('when it was last groomed, and how many times this month (NZ)', () => {
    const groom = (id: string, finishedAt: string, over = {}) => makeTask({ id, status: 'done', type: 'Groom car', rego: 'GBA202', finishedAt, ...over })
    const tasks = [
      groom('oct', '2026-10-31T23:30:00+13:00'),
      groom('nov1', '2026-11-01T00:30:00+13:00'),
      groom('nov2', '2026-11-20T09:00:00+13:00'),
      groom('move', '2026-11-21T09:00:00+13:00', { type: 'Move to storage yard' }),
      groom('other-car', '2026-11-22T09:00:00+13:00', { rego: 'GBB404' }),
      groom('waiting', '2026-11-23T09:00:00+13:00', { status: 'queued' }),
    ]
    expect(carSummary(tasks, 'GBA202', new Date('2026-11-24T12:00:00+13:00'))).toEqual({
      lastGroomed: new Date('2026-11-20T09:00:00+13:00').toISOString(),
      groomsThisMonth: 2,
    })
    expect(carSummary([], 'GBA202', new Date())).toEqual({ lastGroomed: null, groomsThisMonth: 0 })
  })
})

describe('CSV export', () => {
  it('one line per job in NZ time, with names, and quotes where needed', () => {
    const csv = historyCsv(rows.slice(1, 2), STAFF)
    expect(csv).toBe('Date,Outcome,Job type,Rego,Asked by,Groomer,Flagged,Details,Note\r\n2026-11-24 10:00,Done,Groom car,GBA202,Rosie,Eyad,No,,All good\r\n')
  })

  it('quotes commas, quotes and new lines, and stops a cell being read as a formula', () => {
    const tricky = { ...rows[1], details: 'Front, then "back"\nside', note: '=SUM(A1)' }
    const line = historyCsv([tricky], STAFF).split('\r\n')[1]
    expect(line).toBe(`2026-11-24 10:00,Done,Groom car,GBA202,Rosie,Eyad,No,"Front, then ""back""\nside",'=SUM(A1)`)
  })
})

describe('history by day', () => {
  const row = (id: string, at: string): HistoryRow => ({ id, kind: 'done', at, type: 'Groom car', rego: null, askedBy: 'rosie', groomer: null, flagged: false, details: '', note: null })
  // Wed 25 Nov 2026, 3pm in Christchurch (2am UTC the same day).
  const now = new Date('2026-11-25T02:00:00Z')

  it('groups newest-first rows under Today, Yesterday, then the date', () => {
    const rows = [
      row('a', '2026-11-25T01:30:00Z'), // 2:30pm Wed
      row('b', '2026-11-24T20:00:00Z'), // 9am Wed
      row('c', '2026-11-24T05:00:00Z'), // 6pm Tue
      row('d', '2026-11-18T09:00:00Z'), // 10pm Wed 18th
    ]
    const days = groupByDay(rows, now)
    expect(days.map((d) => [d.label, d.rows.map((r) => r.id)])).toEqual([
      ['Today', ['a', 'b']],
      ['Yesterday', ['c']],
      ['Wed 18 Nov', ['d']],
    ])
  })

  it('cuts days at midnight at the yard, not in UTC', () => {
    // 11:30pm Tue and 12:30am Wed in Christchurch are on either side of midnight, and both are Tuesday in UTC.
    const days = groupByDay([row('late', '2026-11-24T11:30:00Z'), row('early', '2026-11-24T10:30:00Z')], now)
    expect(days.map((d) => [d.label, d.rows.map((r) => r.id)])).toEqual([
      ['Today', ['late']],
      ['Yesterday', ['early']],
    ])
  })

  it('adds the year only for a day in another year, and returns nothing for no rows', () => {
    expect(groupByDay([row('old', '2025-12-30T09:00:00Z')], now)[0].label).toBe('Tue 30 Dec 2025')
    expect(groupByDay([], now)).toEqual([])
  })

  it('keeps one day together when more rows are added to the end of the list', () => {
    const first = [row('a', '2026-11-18T09:00:00Z')]
    const more = [...first, row('b', '2026-11-18T01:00:00Z'), row('c', '2026-11-17T01:00:00Z')]
    expect(groupByDay(first, now)).toHaveLength(1)
    expect(groupByDay(more, now).map((d) => d.rows.length)).toEqual([2, 1])
  })
})

describe('the KP admin in history (Phase 13, Phase 26)', () => {
  it('names the admin as Office in the CSV for staff, Karlos (KP) for the admin', () => {
    const row = { ...rows[1], askedBy: 'karlos', groomer: 'karlos' }
    const line = (viewer?: Staff) => historyCsv([row], [...STAFF, ADMIN], viewer).split('\r\n')[1]
    expect(line(STAFF.find((s) => s.id === 'rj'))).toBe('2026-11-24 10:00,Done,Groom car,GBA202,Office,Office,No,,All good')
    expect(line()).toBe('2026-11-24 10:00,Done,Groom car,GBA202,Office,Office,No,,All good')
    expect(line(ADMIN)).toBe('2026-11-24 10:00,Done,Groom car,GBA202,Karlos (KP),Karlos (KP),No,,All good')
  })
})

describe('lines for the new job types (Phase 36)', () => {
  const finishedAt = '2026-12-15T11:42:00+13:00'
  const rowOf = (t: Parameters<typeof makeTask>[0], moves: LogEntry[] = []) => historyRows([makeTask({ status: 'done', finishedAt, assignedTo: 'eyad', ...t })], moves)[0]
  const moved = (rego: string, note: string): LogEntry => ({ at: finishedAt, staffId: 'eyad', action: 'car_moved', taskId: null, rego, note })

  it('a finished Fill tank says how full, and a Groom with the tank too says it as well', () => {
    expect(historyLines(rowOf({ type: 'Fill tank', fuel: 'full' }), YARDS)).toEqual(['Tank filled, full.'])
    expect(historyLines(rowOf({ type: 'Groom car', fuel: 'half' }), YARDS)).toEqual(['Tank filled, half.'])
    expect(historyLines(rowOf({ type: 'Groom car', fuel: null }), YARDS)).toEqual([])
  })

  it('says which department sent a job, quietly, only when it is known', () => {
    expect(sentFrom(rowOf({ senderTeam: 'used_cars' }))).toBe('Sent from Used cars')
    expect(sentFrom(rowOf({ senderTeam: 'service', type: 'Service', details: 'Oil' }))).toBe('Sent from Service')
    expect(sentFrom(rowOf({ senderTeam: null }))).toBeNull()
  })

  it('a Service row adds no line: its Job details are the row\'s details, shown as every job\'s are', () => {
    const row = rowOf({ type: 'Service', rego: 'GBA202', details: 'Replace wiper blades' })
    expect(historyLines(row, YARDS)).toEqual([])
    expect(row.details).toBe('Replace wiper blades')
  })

  it('a finished Move car says where each car went (the bay the driver picked), and a cancelled one says what was asked', () => {
    const t = { type: 'Move car' as const, rego: 'GBA202', moveToYard: 'moorhouse', backRego: 'GBA101', backToYard: 'st-david' }
    const row = rowOf(t, [moved('GBA202', 'Moorhouse, row 2, bay 4'), moved('GBA101', 'St David St, row 1, bay 5')])
    expect(historyLines(row, YARDS)).toEqual(['To Moorhouse, row 2, bay 4. Brought GBA101 back to St David St, row 1, bay 5.'])
    const other = rowOf({ type: 'Move car', rego: 'GBA202', moveToPlace: 'the panel shop' }, [moved('GBA202', 'the panel shop')])
    expect(historyLines(other, YARDS)).toEqual(['To the panel shop.'])
    const cancelled = historyRows([makeTask({ ...t, status: 'cancelled' })], [])[0]
    expect(historyLines(cancelled, YARDS)).toEqual(['To Moorhouse.', 'Bring back GBA101 to St David St.'])
  })

  it('names who did it by the job, and marks the retired types', () => {
    expect([doerWord('Move car'), doerWord('Fill tank'), doerWord('Service'), doerWord('Airport pickup'), doerWord('Groom car')]).toEqual(['Driver', 'Done by', 'Done by', 'Groomer', 'Groomer'])
    expect(isOldType('Airport pickup')).toBe(true)
    expect(isOldType('Move car')).toBe(false)
    expect(isOldType(null)).toBe(false)
  })
})
