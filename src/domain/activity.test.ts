import { describe, expect, it } from 'vitest'
import { STAFF } from '../data/seed.ts'
import type { LogEntry } from '../data/store.ts'
import { activityLines, activityLinesFor, activityWhen, lineText } from './activity.ts'
import { ADMIN, makeTask } from './fixtures.ts'

const entry = (over: Partial<LogEntry>): LogEntry => ({ at: '2026-11-25T10:00:00', staffId: 'kiz', action: 'created', taskId: 't1', rego: 'GBA202', note: null, ...over })
const task = (over = {}) => makeTask({ id: 't1', rego: 'GBA202', assignedTo: 'charlie', ...over })
const text = (log: LogEntry[], tasks = [task()], me = 'tracy') => activityLines(log, tasks, STAFF, me, 10).map(lineText)

describe('activityLines', () => {
  it('turns job actions into plain lines', () => {
    expect(text([entry({})])).toEqual(['Kiz sent GBA202 Groom car to Charlie'])
    expect(text([entry({ action: 'started', staffId: 'eyad' })])).toEqual(['Eyad started GBA202 Groom car'])
    expect(text([entry({ action: 'cancelled', staffId: 'rosie' })])).toEqual(['Rosie cancelled GBA202 Groom car'])
    expect(text([entry({ action: 'claimed', staffId: 'charlie' })])).toEqual(["Charlie's on GBA202"])
    expect(text([entry({ action: 'released', staffId: 'rj' })])).toEqual(['RJ put GBA202 back in the queue'])
    expect(text([entry({ action: 'photo_added', staffId: 'eyad' })])).toEqual(['Eyad added a photo to GBA202'])
    expect(text([entry({ action: 'photo_removed', staffId: 'tracy' })], [task()], 'rj')).toEqual(['Tracy removed a photo from GBA202'])
  })

  it('says Any groomer when the job is for nobody in particular, and you for the viewer', () => {
    expect(text([entry({})], [task({ assignedTo: null })])).toEqual(['Kiz sent GBA202 Groom car to Any groomer'])
    expect(text([entry({})], [task({ assignedTo: 'charlie' })], 'charlie')).toEqual(['Kiz sent GBA202 Groom car to you'])
    expect(text([entry({ action: 'started', staffId: 'eyad' })], [task()], 'eyad')).toEqual(['You started GBA202 Groom car'])
    expect(text([entry({ action: 'claimed', staffId: 'charlie' })], [task()], 'charlie')).toEqual(["You're on GBA202"])
  })

  it('a finished job says how late it was, and carries the finish note', () => {
    const doneBy = '2026-11-25T09:54:00'
    const lines = activityLines(
      [entry({ action: 'finished', staffId: 'eyad', taskId: 't1', at: '2026-11-25T10:00:00' })],
      [task({ type: 'Customer pickup prep', doneBy: new Date(doneBy).toISOString(), finishNote: 'Keys at reception.' })],
      STAFF,
      'tracy',
      5,
    )
    expect(lines[0]).toMatchObject({ before: 'Eyad finished ', rego: 'GBA202', after: ' Customer pickup prep', late: '6 min late', note: 'Keys at reception.' })
  })

  it('seconds past Done by still reads "1 min late"', () => {
    const lines = activityLines(
      [entry({ action: 'finished', staffId: 'eyad', taskId: 't1', at: '2026-11-25T10:00:30' })],
      [task({ doneBy: new Date('2026-11-25T10:00:00').toISOString() })],
      STAFF,
      'tracy',
      5,
    )
    expect(lines[0].late).toBe('1 min late')
  })

  it('a job moved to Any groomer gives the reason', () => {
    const moved = entry({ action: 'reassigned', note: 'Eyad is off' })
    expect(text([moved], [task({ assignedTo: null })])).toEqual(["GBA202's job moved to Any groomer: Eyad is off"])
  })

  it('"sorted it myself" has no job to look up and still reads fine', () => {
    expect(text([entry({ action: 'sorted_myself', staffId: 'tama', taskId: null })], [])).toEqual(['Tama sorted GBA202 out themselves'])
  })

  it('covers car actions, without an old car note (notes are in the car\'s Notes since Phase 30)', () => {
    const lines = activityLines([entry({ action: 'car_saved', taskId: null, note: 'Moved to Moorhouse' })], [], STAFF, 'tracy', 5)
    expect(lines[0]).toMatchObject({ before: 'Kiz updated ', rego: 'GBA202', note: null })
    expect(text([entry({ action: 'car_removed', taskId: null })], [])).toEqual(['Kiz removed GBA202 from the yard'])
  })

  it('a car moved to a bay says where it went (Phase 33)', () => {
    const moved = entry({ action: 'car_moved', taskId: null, note: 'Moorhouse, row 1, bay 4' })
    expect(text([moved], [])).toEqual(['Kiz moved GBA202 to Moorhouse, row 1, bay 4'])
    expect(activityLines([moved], [], STAFF, 'tracy', 5)[0]).toMatchObject({ rego: 'GBA202', note: null })
  })

  it('never shows staff, PIN, sign-in, shift or yard actions', () => {
    const hidden: LogEntry['action'][] = ['shift_changed', 'yard_edited', 'staff_added', 'staff_changed', 'pin_reset', 'setup_code', 'code_sign_in', 'temp_password', 'password_set']
    expect(text(hidden.map((action) => entry({ action })))).toEqual([])
  })

  it('is newest first and stops at the limit, after dropping hidden actions', () => {
    const log = [
      entry({ at: '2026-11-25T09:00:00', action: 'started', staffId: 'eyad' }),
      entry({ at: '2026-11-25T11:00:00', action: 'pin_reset' }),
      entry({ at: '2026-11-25T10:00:00', action: 'cancelled' }),
      entry({ at: '2026-11-25T08:00:00' }),
    ]
    const lines = activityLines(log, [task()], STAFF, 'tracy', 2)
    expect(lines.map(lineText)).toEqual(['Kiz cancelled GBA202 Groom car', 'Eyad started GBA202 Groom car'])
    expect(new Set(lines.map((l) => l.id)).size).toBe(2)
  })

  it('copes with a job that has gone from the list', () => {
    expect(text([entry({ taskId: 'gone', rego: null })], [])).toEqual(['Kiz sent a job to Any groomer'])
  })
})

describe('activityLinesFor', () => {
  it("puts the groomer's own jobs first, then the rest, and keeps to the limit", () => {
    const mine = task({ id: 'm', rego: 'GBA202', assignedTo: 'charlie' })
    const theirs = task({ id: 'x', rego: 'GBB404', assignedTo: 'eyad' })
    const log = [entry({ taskId: 'm', rego: 'GBA202', at: '2026-11-25T09:00:00' }), entry({ taskId: 'x', rego: 'GBB404', at: '2026-11-25T10:00:00' })]
    expect(activityLinesFor(log, [mine, theirs], STAFF, 'charlie', 5).map(lineText)).toEqual(['Kiz sent GBA202 Groom car to you', 'Kiz sent GBB404 Groom car to Eyad'])
    expect(activityLinesFor(log, [mine, theirs], STAFF, 'charlie', 1)).toHaveLength(1)
  })
})

describe('activityWhen', () => {
  const now = new Date('2026-11-21T10:00:00+13:00')
  it('shows the time for today at the yard and the day for anything earlier', () => {
    expect(activityWhen('2026-11-21T00:05:00+13:00', now)).toBe('12:05')
    expect(activityWhen('2026-11-20T23:55:00+13:00', now)).toBe('Fri 20')
    expect(activityWhen('2026-11-16T12:55:00+13:00', now)).toBe('Mon 16')
  })
})

describe('the KP admin in the activity feed (Phase 13, Phase 26)', () => {
  it("staff see the admin as Office, as the doer and as the one a job is for, never the admin's name", () => {
    const lines = (log: LogEntry[], me = 'tracy') => activityLines(log, [task({ assignedTo: 'karlos' })], [...STAFF, ADMIN], me, 10).map(lineText)
    for (const me of ['tracy', 'rj', 'eyad', 'rosie']) {
      expect(lines([entry({ action: 'finished', staffId: 'karlos' })], me)).toEqual(['Office finished GBA202 Groom car'])
      expect(lines([entry({ action: 'claimed', staffId: 'karlos' })], me)).toEqual(["Office's on GBA202"])
    }
    expect(lines([entry({ action: 'claimed', staffId: 'eyad' })])).toEqual(["Eyad's on GBA202"])
    expect(lines([entry({})])).toEqual(['Kiz sent GBA202 Groom car to Office'])
  })

  it('the admin sees itself as you', () => {
    const lines = (log: LogEntry[]) => activityLines(log, [task({ assignedTo: 'karlos' })], [...STAFF, ADMIN], 'karlos', 10).map(lineText)
    expect(lines([entry({})])).toEqual(['Kiz sent GBA202 Groom car to you'])
    expect(lines([entry({ action: 'finished', staffId: 'karlos' })])).toEqual(['You finished GBA202 Groom car'])
  })
})

describe('activity lines for the Phase 35 actions', () => {
  it('says what a flag change was, a pick-up, a registration and a new colour in plain words', () => {
    const car = (action: LogEntry['action'], note: string | null, staffId = 'rosie') => entry({ action, note, staffId, taskId: null })
    expect(text([car('car_flag', 'Sold')])).toEqual(['Rosie marked GBA202 as sold'])
    expect(text([car('car_flag', 'Not sold')])).toEqual(['Rosie marked GBA202 as not sold'])
    expect(text([car('car_flag', 'Unavailable')])).toEqual(['Rosie marked GBA202 as unavailable'])
    expect(text([car('car_flag', 'Available')])).toEqual(['Rosie marked GBA202 as available'])
    expect(text([car('car_picked_up', null)])).toEqual(['Rosie marked GBA202 as picked up'])
    expect(text([car('car_registered', '40217')])).toEqual(['Rosie registered GBA202 (it was stock 40217)'])
    expect(text([entry({ action: 'colour_added', note: 'Teal', staffId: 'rosie', taskId: null, rego: null })])).toEqual(['Rosie added the colour Teal'])
  })

  it("keeps the admin's rows out unless the reader is the admin, as for every other action", () => {
    const log = [entry({ action: 'car_flag', note: 'Sold', staffId: ADMIN.id, taskId: null })]
    const name = (me: string) => activityLines(log, [], [...STAFF, ADMIN], me, 5).map(lineText)
    expect(name('rosie')).toEqual(['Office marked GBA202 as sold'])
    expect(name(ADMIN.id)).toEqual(['You marked GBA202 as sold'])
  })
})

describe('pausing, handing over and already groomed (Phase 38)', () => {
  it('says who did what, and who a job was handed to', () => {
    expect(text([entry({ action: 'paused', staffId: 'eyad' })])).toEqual(['Eyad paused GBA202 Groom car'])
    expect(text([entry({ action: 'resumed', staffId: 'eyad' })])).toEqual(['Eyad resumed GBA202 Groom car'])
    expect(text([entry({ action: 'handed_over', staffId: 'eyad', targetId: 'charlie' })])).toEqual(['Eyad handed over GBA202 Groom car to Charlie'])
    expect(text([entry({ action: 'handed_over', staffId: 'eyad' })])).toEqual(['Eyad handed over GBA202 Groom car to Any groomer'])
    expect(text([entry({ action: 'handed_over', staffId: 'eyad' })], [task({ type: 'Fill tank' })])).toEqual(['Eyad handed over GBA202 Fill tank to Anyone'])
    expect(text([entry({ action: 'already_groomed', staffId: 'tracy', taskId: null })], [], 'rj')).toEqual(['Tracy said GBA202 is already groomed'])
  })
})
