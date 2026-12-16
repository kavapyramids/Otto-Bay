import { format } from 'date-fns'
import { describe, expect, it } from 'vitest'
import {
  ALERT_SETTINGS,
  DEFAULT_ALERT_SETTINGS,
  alertEmail,
  alertFor,
  alertSettings,
  alertRows,
  carLabel,
  entryId,
  emailSwitch,
  eventSends,
  feedbackEmail,
  feedbackFresh,
  isReminderHour,
  nextYardDay,
  reminderSends,
  reminderTag,
  parseAlertsRequest,
  pushWanted,
  remindersFor,
  isBooked,
  isLive,
  nzTime,
  yardDate,
  readyEmail,
  readyEmailTo,
  withCarWords,
  type AlertEntry,
  type AlertInput,
  type AlertStaff,
  type ReadyEmailInput,
} from '../../supabase/functions/_shared/alertRules.ts'
import { STAFF } from '../data/seed.ts'
import { yardMidnight } from '../lib/time.ts'
import { makeTask } from './fixtures.ts'
import type { Task } from './types.ts'

const NOW = new Date('2026-11-23T20:00:00Z') // 9:00 am, 24 Nov, at the yard (NZDT, UTC+13)
const entry = (staffId: string, action: string, taskId = 'g1', note: string | null = null): AlertEntry => ({
  at: '2026-11-23T20:00:00.123+00:00',
  staffId,
  action,
  taskId,
  note,
  rego: null,
})
/** A car_moved row (Phase 33): no job, the rego, and where the car went. */
const moved = (staffId: string, note = 'Moorhouse, row 2, bay 4'): AlertEntry => ({ ...entry(staffId, 'car_moved', '', note), taskId: null, rego: 'GBA202' })
const job = makeTask({ id: 'g1', rego: 'GBA202', createdBy: 'rosie' })
const input = (tasks: Task[], over: Partial<AlertInput> = {}): AlertInput => ({ tasks, staff: STAFF, topBefore: false, now: NOW, ...over })

/** Who hears what about one entry, as { staffId: text }. */
function heard(e: AlertEntry, i: AlertInput, staff = STAFF): Record<string, string> {
  return Object.fromEntries(staff.flatMap((s) => {
    const a = alertFor(s, e, i)
    return a ? [[s.id, a.text]] : []
  }))
}

describe('nzTime: alert times are always NZ time, printed like date-fns h:mm aaa', () => {
  it('prints the yard time, whatever the clock of the machine', () => {
    expect(nzTime('2026-11-24T01:30:00Z', NOW)).toBe('2:30 pm')
    expect(nzTime('2026-11-23T23:00:00Z', NOW)).toBe('12:00 pm')
    expect(nzTime('2026-11-23T20:05:00Z', NOW)).toBe('9:05 am')
  })

  it('says tomorrow when the NZ date is tomorrow, including just after midnight', () => {
    expect(nzTime('2026-11-24T11:00:00Z', NOW)).toBe('12:00 am tomorrow')
    expect(nzTime('2026-11-24T11:30:00Z', NOW)).toBe('12:30 am tomorrow')
    expect(nzTime('2026-11-25T11:30:00Z', NOW)).toBe('12:30 am')
    // Across a month end: 30 Nov to 1 Dec at the yard.
    expect(nzTime('2026-11-30T20:00:00Z', new Date('2026-11-29T20:00:00Z'))).toBe('9:00 am tomorrow')
  })

  it('matches date-fns on the yard clock for every half hour of a day (the tests run in NZ time)', () => {
    for (let i = 0; i < 48; i++) {
      const due = new Date(NOW.getTime() + i * 30 * 60_000)
      expect(nzTime(due.toISOString(), NOW).replace(' tomorrow', '')).toBe(format(due, 'h:mm aaa'))
    }
  })
})

describe('isLive: a booked job is live from midnight at the yard on its day (Phase 14)', () => {
  it('a job with no booked day is always live', () => {
    expect(isLive({ scheduledFor: null }, NOW)).toBe(true)
    expect(isBooked({ scheduledFor: null }, NOW)).toBe(false)
  })

  it('goes live at yard midnight, not UTC midnight', () => {
    const job = { scheduledFor: '2026-11-29' }
    expect(isLive(job, new Date('2026-11-28T10:59:59Z'))).toBe(false) // 11:59 pm on the 28th at the yard
    expect(isBooked(job, new Date('2026-11-28T10:59:59Z'))).toBe(true)
    expect(isLive(job, new Date('2026-11-28T11:00:00Z'))).toBe(true) // midnight on the 29th at the yard
    expect(isLive(job, new Date('2026-11-28T11:30:00Z'))).toBe(true) // still the 28th in UTC
    expect(isLive(job, new Date('2026-12-05T00:00:00Z'))).toBe(true) // and stays live after its day
  })

  it('goes live at midnight on both sides of a daylight saving change', () => {
    expect(isLive({ scheduledFor: '2026-09-28' }, new Date('2026-09-27T10:59:59Z'))).toBe(false) // NZDT, UTC+13
    expect(isLive({ scheduledFor: '2026-09-28' }, new Date('2026-09-27T11:00:00Z'))).toBe(true)
    expect(isLive({ scheduledFor: '2027-04-05' }, new Date('2027-04-04T11:59:59Z'))).toBe(false) // NZST, UTC+12
    expect(isLive({ scheduledFor: '2027-04-05' }, new Date('2027-04-04T12:00:00Z'))).toBe(true)
  })

  it("yardDate agrees with the app's yardMidnight every half hour around both changes (the tests run in NZ time)", () => {
    for (const start of ['2026-09-25T00:00:00Z', '2027-04-02T00:00:00Z']) {
      for (let i = 0; i < 4 * 48; i++) {
        const at = new Date(Date.parse(start) + i * 30 * 60_000)
        expect(yardDate(at)).toBe(format(yardMidnight(at), 'yyyy-MM-dd'))
      }
    }
  })
})

describe('alertFor: one rule for the in-app banners and the pushes', () => {
  it('a new job goes to the groomer only, with the NZ time and a sound', () => {
    const timed = { ...job, startBy: '2026-11-24T01:30:00Z' }
    expect(heard(entry('rosie', 'created'), input([timed]))).toEqual({ eyad: 'New job from Rosie: Groom car GBA202, start by 2:30 pm' })
    expect(alertFor(STAFF.find((s) => s.id === 'eyad')!, entry('rosie', 'created'), input([timed]))?.sound).toBe(true)
  })

  it('no push for a job booked for a later day, for a named groomer or Any groomer (Phase 14)', () => {
    for (const assignedTo of ['eyad', null]) {
      const later = { ...job, assignedTo, scheduledFor: '2026-11-25' } // NOW is 24 Nov at the yard
      expect(heard(entry('rosie', 'created'), input([later]))).toEqual({})
    }
    expect(heard(entry('rosie', 'created'), input([{ ...job, scheduledFor: '2026-11-24' }]))).toEqual({ eyad: 'New job from Rosie: Groom car GBA202' })
  })

  it('finished goes to the asker only, without a sound; started, claimed, reassigned and released tell nobody (Phase 33)', () => {
    for (const action of ['started', 'claimed', 'reassigned', 'released']) expect(heard(entry('eyad', action), input([{ ...job, status: 'in_progress' }]))).toEqual({})
    const done = input([{ ...job, status: 'done' }])
    expect(heard(entry('eyad', 'finished'), done)).toEqual({ rosie: 'Eyad finished Groom car GBA202' })
    expect(alertFor(STAFF.find((s) => s.id === 'rosie')!, entry('eyad', 'finished'), done)?.sound).toBe(false)
  })

  it('a flagged job goes to the asker, Tracy and RJ', () => {
    const flagged = input([{ ...job, status: 'done', flagged: true, finishNote: 'Flat tyre' }])
    const text = 'Eyad flagged GBA202: Flat tyre'
    expect(heard(entry('eyad', 'finished'), flagged)).toEqual({ rosie: text, tracy: text, rj: text })
  })

  it('the new job types read as the mock-up words: the car, Stock for a stock car, and where a Move car goes (Phase 36)', () => {
    const svc = { ...job, type: 'Service', rego: 'KPZ516', priority: 'high', startBy: '2026-11-23T21:30:00Z', team: 'service', createdBy: 'tracy' } as Task
    expect(heard(entry('tracy', 'created'), input([{ ...svc, assignedTo: 'kiz' } as Task])).kiz).toBe('Urgent job from Tracy: Service KPZ516, start by 10:30 am')
    const move = { ...job, type: 'Move car', rego: 'KPZ482', moveTo: 'Moorhouse', assignedTo: 'eyad', startBy: '2026-11-23T22:00:00Z' } as Task
    expect(heard(entry('rosie', 'created'), input([move])).eyad).toBe('New job from Rosie: Move car KPZ482 to Moorhouse, start by 11:00 am')
    const stock = { ...move, rego: '40217', stock: true, moveTo: 'the panel shop', startBy: null, assignedTo: 'eyad' } as Task
    expect(heard(entry('tracy', 'created'), input([stock])).eyad).toBe('New job from Tracy: Move car Stock 40217 to the panel shop')
    expect(heard(entry('eyad', 'finished'), input([{ ...job, type: 'Fill tank', rego: 'GHT208', status: 'done' }])).rosie).toBe('Eyad finished Fill tank GHT208')
  })

  it('a mechanic hears a job sent to them or to Any mechanic while On shift, never an Any groomer one (owner, 16 Dec 2026)', () => {
    const svc = { ...job, type: 'Service', team: 'service', assignedTo: null, details: 'Oil' } as Task
    expect(heard(entry('rosie', 'created'), input([svc]))).toEqual({
      kiz: 'New job from Rosie: Service GBA202',
      hemi: 'New job from Rosie: Service GBA202',
      priya: 'New job from Rosie: Service GBA202',
    })
    expect(alertFor(STAFF.find((s) => s.id === 'kiz')!, entry('rosie', 'created'), input([svc]))?.sound).toBe(true)
    const offHemi = STAFF.map((s) => (s.id === 'hemi' ? { ...s, shiftStatus: 'off' as const } : s))
    expect(Object.keys(heard(entry('rosie', 'created'), input([svc], { staff: offHemi }), offHemi))).toEqual(['kiz', 'priya'])
    expect(Object.keys(heard(entry('rosie', 'created'), input([{ ...svc, assignedTo: 'hemi' }])))).toEqual(['hemi'])
    expect(Object.keys(heard(entry('rosie', 'created'), input([{ ...job, assignedTo: null }])))).toEqual(['eyad', 'charlie'])
    expect(alertRows('mechanic').map((r) => r.help)).toEqual(['A job sent to you or to any mechanic', 'Only the cars you moved', "The evening before, tomorrow's jobs"])
  })

  it('takes text-direction controls out of a title, from a place someone typed (review L-C)', () => {
    const move = { ...job, type: 'Move car', rego: 'KPZ482', moveTo: 'the \u202Epanel\u2069 shop', assignedTo: 'eyad' } as Task
    expect(heard(entry('rosie', 'created'), input([move])).eyad).toBe('New job from Rosie: Move car KPZ482 to the panel shop')
  })

  it('withCarWords fills the stock flag and where a Move car goes from the stored job, as the app and send-alerts read it', () => {
    const cars = [{ rego: 'KPZ482', registered: true }, { rego: '40217', registered: false }]
    const yards = [{ id: 'moorhouse', name: 'Moorhouse' }]
    const [toYard, toPlace, groom, unknownYard] = withCarWords([
      { ...job, type: 'Move car', rego: 'KPZ482', moveToYard: 'moorhouse', moveToPlace: null, assignedTo: 'eyad' },
      { ...job, type: 'Move car', rego: '40217', moveToYard: null, moveToPlace: 'the panel shop', assignedTo: 'eyad' },
      { ...job, rego: '40217', moveToYard: 'moorhouse' },
      { ...job, type: 'Move car', rego: 'KPZ482', moveToYard: 'gone', moveToPlace: null },
    ] as Task[], cars, yards)
    expect([toYard.stock, toYard.moveTo, toPlace.stock, toPlace.moveTo, groom.stock, groom.moveTo, unknownYard.moveTo])
      .toEqual([false, 'Moorhouse', true, 'the panel shop', true, null, 'gone'])
    expect(heard(entry('rosie', 'created'), input([toYard])).eyad).toBe('New job from Rosie: Move car KPZ482 to Moorhouse')
    expect(heard(entry('tracy', 'created'), input([{ ...toPlace, createdBy: 'tracy' }])).eyad).toBe('New job from Tracy: Move car Stock 40217 to the panel shop')
  })

  it('a flagged Move car says the car has not moved', () => {
    const flagged = input([{ ...job, type: 'Move car', rego: 'KPZ482', status: 'done', flagged: true, finishNote: 'car was not in its bay' }])
    expect(heard(entry('eyad', 'finished'), flagged).tracy).toBe('Eyad flagged KPZ482: car was not in its bay. The car has not moved.')
  })

  it('other actions tell nobody', () => {
    for (const action of ['cancelled', 'sorted_myself', 'car_saved', 'photo_added', 'photo_removed']) expect(heard(entry('rosie', action), input([job]))).toEqual({})
  })

  it('the actor and turned-off logins never get one', () => {
    const offEyad = STAFF.map((s) => (s.id === 'eyad' ? { ...s, active: false } : s))
    expect(heard(entry('rosie', 'created'), input([job], { staff: offEyad }), offEyad)).toEqual({})
    // Tracy asked and finished it herself would never happen, but she never hears about her own flag either.
    const own = { ...job, createdBy: 'tracy', status: 'done' as const, flagged: true }
    expect(heard(entry('tracy', 'finished'), input([own]))).toEqual({ rj: 'Tracy flagged GBA202' })
  })

  it('nothing when the task is unknown', () => {
    expect(heard(entry('rosie', 'created', 'gone'), input([job]))).toEqual({})
  })

  describe('an edited High job that is now first in the queue', () => {
    const older = makeTask({ id: 'old', createdBy: 'jean', createdAt: '2026-11-24T08:00:00' })
    const bumped = { ...job, priority: 'high' as const }

    it('tells the groomer when it was not on top before (the app compares before and after)', () => {
      expect(heard(entry('tracy', 'edited'), input([older, bumped]))).toEqual({ eyad: 'Tracy moved Groom car GBA202 to the top of your queue' })
      expect(heard(entry('tracy', 'edited'), input([older, bumped], { topBefore: true }))).toEqual({})
    })

    it('the Edge Function passes topBefore false, so a High job already on top still alerts on an edit', () => {
      expect(heard(entry('tracy', 'edited'), input([bumped], { topBefore: false }))).toHaveProperty('eyad')
    })

    it('not when it is not on top, or not High', () => {
      const higher = makeTask({ id: 'hi', priority: 'high', createdBy: 'rj' })
      expect(heard(entry('tracy', 'edited'), input([higher, bumped]))).toEqual({})
      expect(heard(entry('tracy', 'edited'), input([{ ...job, priority: 'medium' }]))).toEqual({})
    })
  })

  describe('more than one groomer (Phase 8)', () => {
    const charlie = { ...STAFF.find((s) => s.id === 'eyad')!, id: 'charlie', name: 'Charlie' }
    const ana = { ...charlie, id: 'ana', name: 'Ana', shiftStatus: 'on_break' as const }
    const crew = [...STAFF, charlie, ana]
    const crewInput = (tasks: Task[], over: Partial<AlertInput> = {}) => input(tasks, { staff: crew, ...over })

    it('a new job alerts only the groomer it is for', () => {
      expect(heard(entry('rosie', 'created'), crewInput([{ ...job, assignedTo: 'charlie' }]), crew)).toEqual({
        charlie: 'New job from Rosie: Groom car GBA202',
      })
    })

    it('an Any-groomer job alerts every active groomer who is On shift', () => {
      const text = 'New job from Rosie: Groom car GBA202'
      expect(heard(entry('rosie', 'created'), crewInput([{ ...job, assignedTo: null }]), crew)).toEqual({ eyad: text, charlie: text })
    })

    it("'moved to the top' looks at that groomer's own Up next", () => {
      const charliesOld = makeTask({ id: 'old', createdBy: 'jean', createdAt: '2026-11-24T08:00:00', assignedTo: 'charlie' })
      const bumped = { ...job, priority: 'high' as const, assignedTo: 'eyad' }
      expect(heard(entry('tracy', 'edited'), crewInput([charliesOld, bumped]), crew)).toEqual({
        eyad: 'Tracy moved Groom car GBA202 to the top of your queue',
      })
      // An Any-groomer job waiting ahead keeps it off the top of Eyad's Up next.
      const anyJob = makeTask({ id: 'any', assignedTo: null })
      expect(heard(entry('tracy', 'edited'), crewInput([anyJob, bumped]), crew)).toEqual({})
    })

    it('claimed, reassigned and released tell nobody any more (Phase 33)', () => {
      const claimed = { ...job, status: 'in_progress' as const, assignedTo: 'charlie' }
      expect(heard(entry('charlie', 'claimed'), crewInput([claimed]), crew)).toEqual({})
      expect(heard(entry('eyad', 'reassigned', 'g1', 'Eyad is off'), crewInput([{ ...job, assignedTo: null }]), crew)).toEqual({})
      expect(heard(entry('tracy', 'released'), crewInput([{ ...job, assignedTo: 'eyad' }]), crew)).toEqual({})
    })
  })

  describe('a car moved into a different bay or yard (Phase 33)', () => {
    const admin = { ...STAFF.find((s) => s.id === 'rj')!, id: 'karlos', name: 'Karlos', role: 'admin' as const, rank: 4 }
    const staff = [...STAFF, admin]
    const told = (e: AlertEntry) => heard(e, input([], { staff }), staff)

    it('tells the mover where it is, and Tracy, RJ and the admin who moved it where; nobody else', () => {
      expect(told(moved('eyad'))).toEqual({
        eyad: 'GBA202 is now in Moorhouse, row 2, bay 4.',
        tracy: 'Eyad moved GBA202 to Moorhouse, row 2, bay 4.',
        rj: 'Eyad moved GBA202 to Moorhouse, row 2, bay 4.',
        karlos: 'Eyad moved GBA202 to Moorhouse, row 2, bay 4.',
      })
      expect(told(moved('rosie'))).toEqual({
        rosie: 'GBA202 is now in Moorhouse, row 2, bay 4.',
        tracy: 'Rosie moved GBA202 to Moorhouse, row 2, bay 4.',
        rj: 'Rosie moved GBA202 to Moorhouse, row 2, bay 4.',
        karlos: 'Rosie moved GBA202 to Moorhouse, row 2, bay 4.',
      })
    })

    it('a boss who moves a car hears it as the mover; the admin is Office to staff', () => {
      expect(told(moved('tracy'))).toMatchObject({ tracy: 'GBA202 is now in Moorhouse, row 2, bay 4.', rj: 'Tracy moved GBA202 to Moorhouse, row 2, bay 4.' })
      expect(told(moved('karlos'))).toMatchObject({ karlos: 'GBA202 is now in Moorhouse, row 2, bay 4.', rj: 'Office moved GBA202 to Moorhouse, row 2, bay 4.' })
    })

    it('a team manager hears every car moved, like Tracy and RJ (Phase 34), but no flags', () => {
      const nate = { ...STAFF.find((s) => s.id === 'rosie')!, id: 'nate', name: 'Nate', role: 'team_manager' as const }
      expect(alertFor(nate, moved('eyad'), input([]))).toEqual({ text: 'Eyad moved GBA202 to Moorhouse, row 2, bay 4.', sound: false, kind: 'car_moved' })
      expect(alertFor(nate, moved('nate'), input([]))?.text).toBe('GBA202 is now in Moorhouse, row 2, bay 4.')
      const flagged = makeTask({ id: 'g1', rego: 'GBA202', createdBy: 'rosie', flagged: true })
      expect(alertFor(nate, entry('eyad', 'finished'), input([flagged]))).toBeNull()
    })

    it('is a car_moved alert with no sound, needs no job, and a turned-off login hears nothing', () => {
      const eyad = STAFF.find((s) => s.id === 'eyad')!
      expect(alertFor(eyad, moved('eyad'), input([]))).toEqual({ text: 'GBA202 is now in Moorhouse, row 2, bay 4.', sound: false, kind: 'car_moved' })
      expect(alertFor({ ...eyad, active: false }, moved('eyad'), input([]))).toBeNull()
    })

    it('names a car with no rego by its stock number (Phase 35); another car or none leaves the bare key', () => {
      const stock = { ...moved('eyad'), rego: '40217' }
      expect(heard(stock, input([], { staff, car: { rego: '40217', registered: false } }), staff)).toMatchObject({
        eyad: 'Stock 40217 is now in Moorhouse, row 2, bay 4.',
        rj: 'Eyad moved Stock 40217 to Moorhouse, row 2, bay 4.',
      })
      const eyad = STAFF.find((s) => s.id === 'eyad')!
      expect(alertFor(eyad, stock, input([], { car: { rego: 'GBA202', registered: false } }))?.text).toBe('40217 is now in Moorhouse, row 2, bay 4.')
      expect(alertFor(eyad, moved('eyad'), input([], { car: { rego: 'GBA202', registered: true } }))?.text).toBe('GBA202 is now in Moorhouse, row 2, bay 4.')
    })
  })

  describe('a groom that made the car Ready (Phase 33)', () => {
    const done = { ...job, status: 'done' as const }

    it('gives the asker one alert, "GBA202 is ready", never also "Eyad finished"', () => {
      expect(heard(entry('eyad', 'finished'), input([done], { carTurnedReady: true }))).toEqual({ rosie: 'GBA202 is ready' })
      expect(alertFor(STAFF.find((s) => s.id === 'rosie')!, entry('eyad', 'finished'), input([done], { carTurnedReady: true }))?.kind).toBe('car_ready')
    })

    it('a car that did not turn Ready, a job that is not a groom, or no rego is the usual "finished"', () => {
      expect(heard(entry('eyad', 'finished'), input([done]))).toEqual({ rosie: 'Eyad finished Groom car GBA202' })
      const move = { ...done, type: 'Move to storage yard' as const }
      expect(heard(entry('eyad', 'finished'), input([move], { carTurnedReady: true }))).toEqual({ rosie: 'Eyad finished Move to storage yard GBA202' })
      expect(heard(entry('eyad', 'finished'), input([{ ...done, rego: null }], { carTurnedReady: true }))).toEqual({ rosie: 'Eyad finished Groom car' })
    })

    it('names a car with no rego by its stock number (Phase 35)', () => {
      const stock = { ...done, rego: '40217' }
      expect(heard(entry('eyad', 'finished'), input([stock], { carTurnedReady: true, car: { rego: '40217', registered: false } }))).toEqual({
        rosie: 'Stock 40217 is ready',
      })
    })

    it('a flagged groom is still the flag', () => {
      const flagged = input([{ ...done, flagged: true }], { carTurnedReady: true })
      expect(heard(entry('eyad', 'finished'), flagged)).toEqual({ rosie: 'Eyad flagged GBA202', tracy: 'Eyad flagged GBA202', rj: 'Eyad flagged GBA202' })
    })
  })

  it("names KP's admin login as Office in every alert staff hear (Phase 26)", () => {
    const admin = { ...STAFF.find((s) => s.id === 'rj')!, id: 'karlos', name: 'Karlos', role: 'admin' as const, rank: 4 }
    const staff = [...STAFF, admin]
    const fromAdmin = { ...job, createdBy: 'karlos', assignedTo: null }
    expect(heard(entry('karlos', 'created'), input([fromAdmin], { staff }), staff).eyad).toBe('New job from Office: Groom car GBA202')
    const done = { ...job, status: 'done' as const, assignedTo: 'karlos', flagged: true, finishNote: 'Chip in the windscreen' }
    expect(heard(entry('karlos', 'finished'), input([done], { staff }), staff)).toMatchObject({
      rosie: 'Office flagged GBA202: Chip in the windscreen',
      rj: 'Office flagged GBA202: Chip in the windscreen',
    })
  })

  it('entryId is the same id the in-app banner and the push tag use, and never says who did it (Phase 26)', () => {
    expect(entryId(entry('rosie', 'created'))).toBe('2026-11-23T20:00:00.123+00:00|created|g1')
    expect(entryId({ ...entry('rosie', 'created'), taskId: null })).toBe('2026-11-23T20:00:00.123+00:00|created|')
    expect(entryId(entry('karlos', 'created'))).toBe(entryId(entry('rosie', 'created')))
    // A car row has no job: its rego keeps two moves in the same millisecond apart.
    expect(entryId({ ...moved('eyad'), rego: 'GBA202' })).not.toBe(entryId({ ...moved('eyad'), rego: 'GBB616' }))
    expect(entryId(moved('eyad'))).toBe('2026-11-23T20:00:00.123+00:00|car_moved|GBA202')
  })
})

describe('readyEmailTo: who gets the "car is ready" email (Phase 10, task 4)', () => {
  const done = { ...job, status: 'done' as const }
  const ready = (over: Partial<ReadyEmailInput> = {}): ReadyEmailInput => ({
    task: done,
    staff: STAFF,
    email: { workEmail: 'rosie@example.com', on: true },
    carTurnedReady: true,
    ...over,
  })
  const finished = entry('eyad', 'finished')

  it('the person who asked, when they have a work email and the switch is on', () => {
    expect(readyEmailTo(finished, ready())).toBe('rosie@example.com')
  })

  it('nobody when the switch is off or there is no work email', () => {
    expect(readyEmailTo(finished, ready({ email: { workEmail: 'rosie@example.com', on: false } }))).toBeNull()
    expect(readyEmailTo(finished, ready({ email: { workEmail: null, on: true } }))).toBeNull()
    expect(readyEmailTo(finished, ready({ email: null }))).toBeNull()
  })

  it('nobody for a flagged job or a job that is not a groom', () => {
    expect(readyEmailTo(finished, ready({ task: { ...done, flagged: true } }))).toBeNull()
    expect(readyEmailTo(finished, ready({ task: { ...done, type: 'Customer pickup prep' } }))).toBeNull()
    expect(readyEmailTo(finished, ready({ task: { ...done, rego: null } }))).toBeNull()
  })

  it('nobody when the car was already ready (finish_task logged no car_status)', () => {
    expect(readyEmailTo(finished, ready({ carTurnedReady: false }))).toBeNull()
  })

  it('nobody when the asker is turned off, or finished it themselves', () => {
    const offRosie = STAFF.map((s) => (s.id === 'rosie' ? { ...s, active: false } : s))
    expect(readyEmailTo(finished, ready({ staff: offRosie }))).toBeNull()
    expect(readyEmailTo(entry('rosie', 'finished'), ready())).toBeNull()
  })

  it('only for a finished entry about this task', () => {
    expect(readyEmailTo(entry('eyad', 'started'), ready())).toBeNull()
    expect(readyEmailTo(entry('eyad', 'finished', 'other'), ready())).toBeNull()
    expect(readyEmailTo(finished, ready({ task: undefined }))).toBeNull()
  })
})

describe('carLabel: a car as people see it (Phase 35)', () => {
  it('is the rego, or "Stock" and the stock number for a car with no rego yet', () => {
    expect(carLabel({ rego: 'GBA101', registered: true })).toBe('GBA101')
    expect(carLabel({ rego: 'GBA101' })).toBe('GBA101')
    expect(carLabel({ rego: '40217', registered: false })).toBe('Stock 40217')
  })
})

describe('readyEmail: the email itself', () => {
  const car = { rego: 'GBA202', make: 'Toyota Corolla', colour: 'Red', yard: 'Moorhouse', bay: 'M1-2' }

  it('says the rego is ready, with the car, its yard and bay and a link to it on the map', () => {
    const email = readyEmail(car, 'https://groomers-bay.vercel.app/')
    expect(email.subject).toBe('GBA202 is ready')
    expect(email.text).toBe(
      'GBA202 is ready.\n\nToyota Corolla, Red\nIn Moorhouse, bay M1-2.\n\nSee it on the map: https://groomers-bay.vercel.app/yards?car=GBA202\n',
    )
    expect(email.html).toContain('href="https://groomers-bay.vercel.app/yards?car=GBA202"')
    expect(email.text + email.html).not.toMatch(/—/)
  })

  it('names a car with no rego by its stock number and links to it by that (Phase 35)', () => {
    const email = readyEmail({ ...car, rego: '40217', registered: false }, 'https://x.test')
    expect(email.subject).toBe('Stock 40217 is ready')
    expect(email.text).toMatch(/^Stock 40217 is ready\./)
    expect(email.text).toContain('See it on the map: https://x.test/yards?car=40217')
  })

  it('says so when the car is not parked in a yard', () => {
    expect(readyEmail({ ...car, yard: null, bay: null }, 'https://x.test').text).toContain('Not parked in a yard.')
  })

  it('escapes everything put into the HTML', () => {
    const odd = { ...car, rego: '<b>&"', make: '<script>', colour: "O'Red" }
    const { html } = readyEmail(odd, 'https://x.test')
    expect(html).not.toContain('<b>')
    expect(html).not.toContain('<script>')
    expect(html).toContain('&lt;b&gt;&amp;&quot;')
    expect(html).toContain('O&#39;Red')
    expect(html).toContain('href="https://x.test/yards?car=%3Cb%3E%26%22"')
  })
})

describe('alert switches: which kind each alert is, and the stored switches', () => {
  const kindHeard = (e: AlertEntry, i: AlertInput) =>
    Object.fromEntries(STAFF.flatMap((s) => {
      const a = alertFor(s, e, i)
      return a ? [[s.id, a.kind]] : []
    }))

  it('a new job, and an edited High job now on top, are new_job for the groomer', () => {
    expect(kindHeard(entry('rosie', 'created'), input([job]))).toEqual({ eyad: 'new_job' })
    expect(kindHeard(entry('tracy', 'edited'), input([{ ...job, priority: 'high' }]))).toEqual({ eyad: 'new_job' })
  })

  it('a job you asked for being done is my_requests, including your own job being flagged; Ready is car_ready', () => {
    expect(kindHeard(entry('eyad', 'finished'), input([{ ...job, status: 'done' }]))).toEqual({ rosie: 'my_requests' })
    expect(kindHeard(entry('eyad', 'finished'), input([{ ...job, status: 'done' }], { carTurnedReady: true }))).toEqual({ rosie: 'car_ready' })
    const flagged = input([{ ...job, status: 'done', flagged: true }])
    expect(kindHeard(entry('eyad', 'finished'), flagged)).toEqual({ rosie: 'my_requests', tracy: 'flagged', rj: 'flagged' })
  })

  it('no row means push on and email off; stored values win, anything else is the default', () => {
    expect(alertSettings(null, 'manager')).toEqual(DEFAULT_ALERT_SETTINGS)
    expect(DEFAULT_ALERT_SETTINGS).toEqual({
      push_new_job: true,
      push_my_requests: true,
      push_flagged: true,
      push_reminders: true,
      email_new_job: false,
      email_reminders: false,
      push_car_ready: true,
      push_car_moved: true,
      email_my_requests: false,
      email_flagged: false,
      email_car_moved: false,
    })
    const row = { staff_id: 'x', push_flagged: false, email_reminders: true, email_new_job: 'yes' }
    expect(alertSettings(row, 'gm')).toEqual({ ...DEFAULT_ALERT_SETTINGS, push_flagged: false, email_reminders: true })
    expect(Object.keys(alertSettings(row, 'gm'))).toEqual([...ALERT_SETTINGS])
  })

  it('"car moved" on the phone until picked: on for Tracy, RJ, team managers and groomers, off for sales and the admin; a pick wins', () => {
    for (const role of ['manager', 'gm', 'team_manager', 'groomer']) expect(alertSettings(null, role).push_car_moved).toBe(true)
    expect(alertSettings(null, 'team_manager').email_car_moved).toBe(false)
    for (const role of ['sales', 'admin']) expect(alertSettings({ push_car_moved: null }, role).push_car_moved).toBe(false)
    expect(alertSettings({ push_car_moved: true }, 'sales').push_car_moved).toBe(true)
    expect(alertSettings({ push_car_moved: false }, 'groomer').push_car_moved).toBe(false)
  })

  it('pushWanted reads the push switch for that kind', () => {
    const off = { ...DEFAULT_ALERT_SETTINGS, push_my_requests: false }
    expect(pushWanted(off, 'my_requests')).toBe(false)
    expect(pushWanted(off, 'new_job')).toBe(true)
    expect(pushWanted(off, 'flagged')).toBe(true)
    expect(pushWanted({ ...off, push_reminders: false }, 'reminders')).toBe(false)
  })

  it('the grid shows only the rows that can apply to each role, each with its Phone and Email switch', () => {
    const rows = (role: string) => alertRows(role).map((r) => `${r.label}|${r.push}|${r.email ?? '-'}`)
    // Groomers can't send jobs (can(groomer, 'createTask') is false), so no "done" or "ready" rows.
    expect(rows('groomer')).toEqual([
      'New job for me|push_new_job|email_new_job',
      'A car I moved|push_car_moved|email_car_moved',
      'Day-before reminder|push_reminders|email_reminders',
    ])
    expect(rows('sales')).toEqual([
      'A job I asked for is done|push_my_requests|email_my_requests',
      'Car is ready|push_car_ready|email_ready',
      'A car I moved|push_car_moved|email_car_moved',
      'Day-before reminder|push_reminders|email_reminders',
    ])
    for (const role of ['manager', 'gm'])
      expect(rows(role)).toEqual([
        'A job I asked for is done|push_my_requests|email_my_requests',
        'Car is ready|push_car_ready|email_ready',
        'A car was moved to a bay|push_car_moved|email_car_moved',
        'Day-before reminder|push_reminders|email_reminders',
        'A job is flagged|push_flagged|email_flagged',
      ])
    // A team manager hears every car moved but no flags (Phase 34).
    expect(rows('team_manager')).toEqual([
      'A job I asked for is done|push_my_requests|email_my_requests',
      'Car is ready|push_car_ready|email_ready',
      'A car was moved to a bay|push_car_moved|email_car_moved',
      'Day-before reminder|push_reminders|email_reminders',
    ])
    // The admin login has no work email: Phone only.
    expect(rows('admin')).toEqual(rows('manager').map((r) => r.replace(/\|[^|]+$/, '|-')))
    expect(alertRows('groomer').map((r) => r.help)).toEqual(['A job sent to you or to any groomer', 'Only the cars you moved', "The evening before, tomorrow's jobs"])
    expect(alertRows('gm').map((r) => r.help)).toEqual([null, 'A car finished its groom', 'Any car, moved by anyone', "The evening before, tomorrow's jobs", null])
  })
})

describe('reminders: the day before a booked job, at 5 pm at the yard', () => {
  // 5:00 pm on 24 Nov at the yard (NZDT, UTC+13).
  const FIVE_PM = new Date('2026-11-24T04:00:00Z')
  const booked = (over: Partial<Task> = {}) => makeTask({ id: 'b1', rego: 'GBA202', createdBy: 'rosie', assignedTo: 'eyad', scheduledFor: '2026-11-25', ...over })
  const told = (tasks: Task[], staff = STAFF, now = FIVE_PM) => Object.fromEntries(remindersFor(tasks, staff, now).map((r) => [r.staff.id, r.text]))

  it('tomorrow is the next day at the yard, across a month end and both daylight saving changes', () => {
    expect(nextYardDay(FIVE_PM)).toBe('2026-11-25')
    expect(nextYardDay(new Date('2026-11-30T04:00:00Z'))).toBe('2026-12-01')
    expect(nextYardDay(new Date('2026-12-31T04:00:00Z'))).toBe('2027-01-01')
    // 5 pm the day before NZ goes back to standard time (5 Apr 2026) and forward to daylight time (27 Sep 2026).
    expect(nextYardDay(new Date('2026-04-04T04:00:00Z'))).toBe('2026-04-05')
    expect(nextYardDay(new Date('2026-09-26T05:00:00Z'))).toBe('2026-09-27')
  })

  it('tells the named groomer and the person who asked', () => {
    expect(told([booked()])).toEqual({
      eyad: 'Booked for tomorrow: Groom car GBA202, from Rosie',
      rosie: 'Booked for tomorrow: Groom car GBA202, for Eyad',
    })
  })

  it('an Any-groomer job reminds only the person who asked', () => {
    expect(told([booked({ assignedTo: null })])).toEqual({ rosie: 'Booked for tomorrow: Groom car GBA202, for Any groomer' })
    expect(told([booked({ type: 'Service', team: 'service', assignedTo: null })])).toEqual({ rosie: 'Booked for tomorrow: Service GBA202, for Any mechanic' })
  })

  it('one reminder each, listing every job', () => {
    const two = [booked(), booked({ id: 'b2', rego: 'XYZ123', type: 'Customer pickup prep', createdBy: 'tracy' })]
    expect(told(two)).toEqual({
      eyad: '2 jobs booked for tomorrow: Groom car GBA202, from Rosie; Customer pickup prep XYZ123, from Tracy',
      rosie: 'Booked for tomorrow: Groom car GBA202, for Eyad',
      tracy: 'Booked for tomorrow: Customer pickup prep XYZ123, for Eyad',
    })
    expect(remindersFor(two, STAFF, FIVE_PM).find((r) => r.staff.id === 'eyad')?.lines).toHaveLength(2)
  })

  it('only jobs booked for tomorrow that are still to do', () => {
    expect(told([booked({ scheduledFor: '2026-11-24' }), booked({ scheduledFor: '2026-11-26' }), booked({ scheduledFor: null })])).toEqual({})
    expect(told([booked({ status: 'done' }), booked({ status: 'cancelled' })])).toEqual({})
    expect(told([booked({ status: 'in_progress' })])).toHaveProperty('eyad')
  })

  it('never a turned-off login, and once for someone who is both', () => {
    const offEyad = STAFF.map((s) => (s.id === 'eyad' ? { ...s, active: false } : s))
    expect(told([booked()], offEyad)).toEqual({ rosie: 'Booked for tomorrow: Groom car GBA202, for Eyad' })
    expect(told([booked({ createdBy: 'eyad' })])).toEqual({ eyad: 'Booked for tomorrow: Groom car GBA202, from Eyad' })
  })
})

describe('parseAlertsRequest: what send-alerts is asked to do', () => {
  const id = 'dddddddd-1900-4000-8000-000000000001'

  it('a log row from the push trigger', () => {
    expect(parseAlertsRequest({ log_id: 42 })).toEqual({ logId: 42 })
    for (const bad of [{ log_id: 0 }, { log_id: -1 }, { log_id: 1.5 }, { log_id: 'x' }, {}, null, 'text', []])
      expect(parseAlertsRequest(bad)).toHaveProperty('error')
  })

  it('reminders for a list of job ids, each sent once', () => {
    expect(parseAlertsRequest({ reminder_task_ids: [id, id] })).toEqual({ taskIds: [id] })
  })

  it('upper-case ids are read as the same jobs', () => {
    expect(parseAlertsRequest({ reminder_task_ids: [id.toUpperCase(), id] })).toEqual({ taskIds: [id] })
  })

  it('refuses a request that asks for both', () => {
    expect(parseAlertsRequest({ log_id: 42, reminder_task_ids: [id] })).toHaveProperty('error')
  })

  it('refuses anything but 1 to 100 job ids', () => {
    for (const bad of [[], ['not-a-uuid'], [id, 7], `${id}`, null, Array(101).fill(id)])
      expect(parseAlertsRequest({ reminder_task_ids: bad })).toHaveProperty('error')
  })

  it('a new piece of feedback, by its id only', () => {
    expect(parseAlertsRequest({ feedback_id: id.toUpperCase() })).toEqual({ feedbackId: id })
    for (const bad of [{ feedback_id: 'not-a-uuid' }, { feedback_id: 7 }, { feedback_id: null }, { feedback_id: [id] }])
      expect(parseAlertsRequest(bad)).toHaveProperty('error')
  })

  it('refuses feedback_id with anything else', () => {
    for (const other of [{ log_id: 42 }, { reminder_task_ids: [id] }, { body: 'x' }])
      expect(parseAlertsRequest({ feedback_id: id, ...other })).toHaveProperty('error')
  })
})

describe('isReminderHour: send-alerts takes reminders only in the 5 pm hour at the yard', () => {
  it('5:00 to 5:59 pm NZ, in daylight and standard time', () => {
    expect(isReminderHour(new Date('2026-11-24T04:00:00Z'))).toBe(true) // 5:00 pm NZDT
    expect(isReminderHour(new Date('2026-11-24T04:59:59Z'))).toBe(true)
    expect(isReminderHour(new Date('2026-11-24T05:00:00Z'))).toBe(false) // 6 pm
    expect(isReminderHour(new Date('2026-11-24T03:59:59Z'))).toBe(false)
    expect(isReminderHour(new Date('2026-06-15T05:00:00Z'))).toBe(true) // 5:00 pm NZST
    expect(isReminderHour(new Date('2026-06-15T04:00:00Z'))).toBe(false)
  })
})

describe('eventSends and reminderSends: what goes out, by the switches', () => {
  const who = (id: string) => STAFF.find((s) => s.id === id)!
  const eyad = who('eyad')
  const rosie = who('rosie')
  const admin = { ...rosie, id: 'karlos', name: 'Karlos', role: 'admin', rank: 4 }
  const newJob = { text: 'New job from Rosie: Groom car GBA202', sound: true, kind: 'new_job' as const }
  const update = { text: 'Eyad started Groom car GBA202', sound: false, kind: 'my_requests' as const }
  const settingsOf = (over: Record<string, Partial<typeof DEFAULT_ALERT_SETTINGS>>) => (id: string) => ({ ...DEFAULT_ALERT_SETTINGS, ...over[id] })
  const emails = new Map([['eyad', 'eyad@example.com'], ['rosie', 'rosie@example.com'], ['karlos', 'k@example.com']])
  const URL = 'https://ottobay.vercel.app'
  const created = entry('rosie', 'created')

  it('pushes to everyone told, unless their switch for that kind is off', () => {
    const heard = [{ staff: eyad, alert: newJob }, { staff: rosie, alert: update }]
    const { pushes } = eventSends(created, heard, settingsOf({ rosie: { push_my_requests: false } }), emails, URL)
    expect(pushes).toEqual([{ staffId: 'eyad', text: newJob.text, urgent: true, url: '/groomer', tag: entryId(created) }])
    expect(eventSends(created, heard, settingsOf({}), emails, URL).pushes.map((p) => p.staffId)).toEqual(['eyad', 'rosie'])
  })

  it("a push's tag never carries the id of whoever did it, so the admin's id never reaches a phone (Phase 26)", () => {
    const fromAdmin = entry('karlos', 'created')
    const { pushes } = eventSends(fromAdmin, [{ staff: eyad, alert: newJob }], settingsOf({}), emails, URL)
    expect(pushes).toHaveLength(1)
    expect(pushes[0].tag).not.toContain('karlos')
    expect(pushes[0].tag).toBe(entryId(fromAdmin))
  })

  it('with no readable settings, pushes follow the role defaults: car moved goes to a groomer but not to sales or the admin', () => {
    const carMoved = { text: 'Eyad moved GBA202 to Moorhouse, row 2, bay 4.', sound: false, kind: 'car_moved' as const }
    const heard = [eyad, rosie, admin].map((staff) => ({ staff, alert: carMoved }))
    expect(eventSends(moved('eyad'), heard, null, emails, URL).pushes.map((p) => p.staffId)).toEqual(['eyad'])
    const reminders = [eyad, rosie].map((staff) => ({ staff, text: 't', lines: ['x'] }))
    expect(reminderSends(reminders as never, 'reminder|d|1', null, emails, URL).pushes.map((p) => p.staffId)).toEqual(['eyad', 'rosie'])
  })

  it('emails a new job only when it was created, the switch is on and there is a work email', () => {
    const heard = [{ staff: eyad, alert: newJob }]
    const on = settingsOf({ eyad: { email_new_job: true } })
    const { mails } = eventSends(created, heard, on, emails, URL)
    expect(mails).toHaveLength(1)
    expect(mails[0].to).toBe('eyad@example.com')
    expect(mails[0].content.subject).toBe(newJob.text)
    expect(mails[0].content.text).toContain(`${URL}/groomer`)
    // An edit that moved a job to the top is not a new job.
    expect(eventSends(entry('tracy', 'edited'), heard, on, emails, URL).mails).toEqual([])
    expect(eventSends(created, heard, settingsOf({}), emails, URL).mails).toEqual([])
    expect(eventSends(created, heard, on, new Map(), URL).mails).toEqual([])
    // Only the new-job kind is emailed.
    expect(eventSends(created, [{ staff: rosie, alert: { ...update } }], settingsOf({ rosie: { email_new_job: true } }), emails, URL).mails).toEqual([])
  })

  it('emails each kind by its own switch (Phase 33); the car-ready alert keeps its own email, and an edit never emails a new job', () => {
    expect(emailSwitch(created, 'new_job')).toBe('email_new_job')
    expect(emailSwitch(entry('tracy', 'edited'), 'new_job')).toBeNull()
    expect(emailSwitch(entry('eyad', 'finished'), 'my_requests')).toBe('email_my_requests')
    expect(emailSwitch(entry('eyad', 'finished'), 'flagged')).toBe('email_flagged')
    expect(emailSwitch(moved('eyad'), 'car_moved')).toBe('email_car_moved')
    expect(emailSwitch(entry('eyad', 'finished'), 'car_ready')).toBeNull()
    const done = { text: 'Eyad finished Groom car GBA202', sound: false, kind: 'my_requests' as const }
    const finished = entry('eyad', 'finished')
    expect(eventSends(finished, [{ staff: rosie, alert: done }], settingsOf({}), emails, URL).mails).toEqual([])
    const [mail] = eventSends(finished, [{ staff: rosie, alert: done }], settingsOf({ rosie: { email_my_requests: true } }), emails, URL).mails
    expect(mail).toMatchObject({ to: 'rosie@example.com', content: { subject: done.text } })
    const carMoved = { text: 'Eyad moved GBA202 to Moorhouse, row 2, bay 4.', sound: false, kind: 'car_moved' as const }
    const tracy = who('tracy')
    expect(eventSends(moved('eyad'), [{ staff: tracy, alert: carMoved }], settingsOf({ tracy: { email_car_moved: true } }), new Map([['tracy', 't@example.com']]), URL).mails.map((m) => m.to)).toEqual(['t@example.com'])
    const ready = { text: 'GBA202 is ready', sound: false, kind: 'car_ready' as const }
    const allOn = settingsOf({ rosie: { email_my_requests: true, email_car_moved: true, email_flagged: true, email_new_job: true } })
    expect(eventSends(finished, [{ staff: rosie, alert: ready }], allOn, emails, URL).mails).toEqual([])
    expect(eventSends(finished, [{ staff: rosie, alert: ready }], settingsOf({ rosie: { push_car_ready: false } }), emails, URL).pushes).toEqual([])
  })

  it('a failed settings load: pushes as by default, and no switch-governed emails', () => {
    const heard = [{ staff: eyad, alert: newJob }]
    const sends = eventSends(created, heard, null, emails, URL)
    expect(sends.pushes.map((p) => p.staffId)).toEqual(['eyad'])
    expect(sends.mails).toEqual([])
  })

  it('a flagged job with "A job is flagged" off sends nothing', () => {
    const flagged = { text: 'Eyad flagged GBA202', sound: false, kind: 'flagged' as const }
    const tracy = who('tracy')
    const finished = entry('eyad', 'finished')
    expect(eventSends(finished, [{ staff: tracy, alert: flagged }], settingsOf({ tracy: { push_flagged: false } }), emails, URL)).toEqual({ pushes: [], mails: [] })
    expect(eventSends(finished, [{ staff: tracy, alert: flagged }], settingsOf({}), emails, URL).pushes).toHaveLength(1)
  })

  const TAG = reminderTag('2026-11-25', ['dddddddd-0000-4000-8000-000000000009', 'dddddddd-0000-4000-8000-000000000002'])

  it('each reminder post has its own tag, so a later post in the hour never replaces an earlier one on the phone', () => {
    expect(TAG).toBe('reminder|2026-11-25|dddddddd-0000-4000-8000-000000000002')
    expect(reminderTag('2026-11-25', ['dddddddd-0000-4000-8000-000000000101'])).not.toBe(TAG)
  })

  const reminders = (staff: AlertStaff[]) => staff.map((s) => ({ staff: s, lines: ['Groom car GBA202, from Rosie'], text: 'Booked for tomorrow: Groom car GBA202, from Rosie' }))

  it('reminders: a push unless switched off, an email only when switched on with a work email', () => {
    const r = reminders([eyad, rosie])
    const s = settingsOf({ eyad: { push_reminders: false, email_reminders: true } })
    const sends = reminderSends(r, TAG, s, emails, URL)
    expect(sends.pushes).toEqual([{ staffId: 'rosie', text: r[1].text, urgent: false, url: '/office', tag: TAG }])
    expect(sends.mails.map((m) => m.to)).toEqual(['eyad@example.com'])
    expect(sends.mails[0].content.text).toContain('Booked for tomorrow:\nGroom car GBA202, from Rosie')
    expect(reminderSends(r, TAG, s, new Map(), URL).mails).toEqual([])
    expect(reminderSends(r, TAG, null, emails, URL)).toMatchObject({ pushes: [{ staffId: 'eyad' }, { staffId: 'rosie' }], mails: [] })
  })

  it('a reminder email for several jobs says how many', () => {
    const r = [{ staff: eyad, lines: ['A', 'B'], text: '2 jobs booked for tomorrow: A; B' }]
    const [mail] = reminderSends(r, TAG, settingsOf({ eyad: { email_reminders: true } }), emails, URL).mails
    expect(mail.content.subject).toBe('2 jobs booked for tomorrow')
  })

  it('the admin is never emailed, even with a switch stored on and an address', () => {
    const on = settingsOf({ karlos: { email_new_job: true, email_reminders: true } })
    expect(eventSends(created, [{ staff: admin, alert: newJob }], on, emails, URL).mails).toEqual([])
    expect(reminderSends(reminders([admin]), TAG, on, emails, URL).mails).toEqual([])
    expect(reminderSends(reminders([admin]), TAG, on, emails, URL).pushes).toHaveLength(1)
  })
})

describe('alertEmail: the new-job and reminder emails', () => {
  it('has the words, one line each, and a link to the page', () => {
    const email = alertEmail('New job from Rosie: Groom car GBA202', ['New job from Rosie: Groom car GBA202'], 'https://ottobay.vercel.app/', '/groomer')
    expect(email.subject).toBe('New job from Rosie: Groom car GBA202')
    expect(email.text).toBe('New job from Rosie: Groom car GBA202\n\nOpen Ottobay: https://ottobay.vercel.app/groomer\n')
    expect(email.html).toContain('href="https://ottobay.vercel.app/groomer"')
    expect(email.text + email.html).not.toMatch(/—|Groomers Bay/)
  })

  it('escapes everything put into the HTML', () => {
    const { html } = alertEmail('<b>', ['<script>', "O'Red"], 'https://x.test', '/office')
    expect(html).not.toContain('<script>')
    expect(html).toContain('&lt;script&gt;')
    expect(html).toContain('O&#39;Red')
  })
})

describe('feedbackEmail: every piece of feedback, emailed to the owners at once', () => {
  it('names the kind in the subject, then the kind, the words and the sender', () => {
    const email = feedbackEmail('bug', 'The map is slow', 'Rosie', 'https://ottobay.vercel.app/')
    expect(email.subject).toBe('Ottobay feedback: Bug')
    expect(email.text).toBe('Kind: Bug\n\nThe map is slow\n\nFrom: Rosie\n\nOpen Ottobay: https://ottobay.vercel.app/feedback/inbox\n')
    expect(email.html).toContain('href="https://ottobay.vercel.app/feedback/inbox"')
  })

  it('a plain subject and no kind line when none was picked', () => {
    const email = feedbackEmail(null, 'Nice', 'Rosie', 'https://x.test')
    expect(email.subject).toBe('Ottobay feedback')
    expect(email.text).not.toContain('Kind:')
  })

  it('strips bidi control characters from the words and the sender', () => {
    const email = feedbackEmail('bug', 'a\u202Eb\u2066c\u2069d', 'Ro\u202Asie\u202E', 'https://x.test')
    expect(email.text).toContain('\n\nabcd\n\nFrom: Rosie\n')
    expect(email.html).not.toMatch(/[\u202A-\u202E\u2066-\u2069]/)
  })

  it('anonymous feedback says Anonymous, never a name', () => {
    expect(feedbackEmail('idea', 'Hidden', null, 'https://x.test').text).toContain('From: Anonymous')
  })

  it('never puts the words in the subject, and escapes everything in the HTML', () => {
    const words = '<script>alert(1)</script> & "quoted"'
    const email = feedbackEmail('like', words, "O'Red", 'https://x.test')
    expect(email.subject).not.toContain('script')
    expect(email.html).not.toContain('<script>')
    expect(email.html).toContain('&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;quoted&quot;')
    expect(email.html).toContain('O&#39;Red')
    expect(email.text + email.html).not.toMatch(/\u2014|Groomers Bay/)
  })
})

describe('feedbackFresh: a replayed post never emails old feedback', () => {
  it('today and yesterday at the yard are fresh; the day before is not (yard midnight, not UTC)', () => {
    const now = new Date('2026-11-24T11:30:00Z') // 12:30 am on the 25th in NZ
    expect(feedbackFresh('2026-11-25', now)).toBe(true)
    expect(feedbackFresh('2026-11-24', now)).toBe(true)
    expect(feedbackFresh('2026-11-23', now)).toBe(false)
    expect(feedbackFresh('2026-03-01', new Date('2026-03-01T20:00:00Z'))).toBe(true) // 2 Mar NZ: month boundary
    expect(feedbackFresh('2026-02-28', new Date('2026-03-01T20:00:00Z'))).toBe(false)
  })
})

describe('paused and handed over jobs (Phase 38)', () => {
  const handed = (over: Partial<Task>) => input([{ ...job, ...over }])
  it('the new person hears it is part done and from whom; nobody else does', () => {
    expect(heard(entry('eyad', 'handed_over'), handed({ assignedTo: 'charlie' }))).toEqual({ charlie: 'Groom GBA202, part done. From Eyad.' })
    expect(emailSwitch('new_job', entry('eyad', 'handed_over'))).toBe(emailSwitch('new_job', entry('eyad', 'created')))
  })

  it('handed to Any, everyone who can take it hears, but not the person who handed it over', () => {
    expect(Object.keys(heard(entry('eyad', 'handed_over'), handed({ assignedTo: null })))).toEqual(['charlie'])
    expect(Object.keys(heard(entry('eyad', 'handed_over'), handed({ type: 'Fill tank', assignedTo: null, eitherTeam: true }))).sort()).toEqual(['charlie', 'hemi', 'kiz', 'priya'])
  })

  it('pausing and resuming tell nobody, and a paused job never says it moved to the top', () => {
    const paused = { pausedAt: '2026-11-23T19:00:00Z', startedAt: '2026-11-23T18:00:00Z', priority: 'high' as const }
    for (const action of ['paused', 'resumed', 'already_groomed', 'edited']) expect(heard(entry('tracy', action), handed(paused))).toEqual({})
  })

  it('a paused job is never reminded (it was started on its day or later); one handed over is a waiting job like any other', () => {
    const pausedToday = { ...job, scheduledFor: yardDate(NOW), startedAt: NOW.toISOString(), pausedAt: NOW.toISOString() }
    const waiting = { ...job, id: 'g2', rego: 'GBA303', assignedTo: 'charlie', scheduledFor: nextYardDay(NOW) }
    expect(remindersFor([pausedToday], STAFF, NOW)).toEqual([])
    expect(remindersFor([pausedToday, waiting], STAFF, NOW).find((x) => x.staff.id === 'charlie')?.lines).toEqual(['Groom car GBA303, from Rosie'])
  })
})
