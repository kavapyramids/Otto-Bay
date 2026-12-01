import { format } from 'date-fns'
import { describe, expect, it } from 'vitest'
import {
  alertFor,
  entryId,
  isBooked,
  isLive,
  nzTime,
  yardDate,
  readyEmail,
  readyEmailTo,
  resetPinEmail,
  type AlertEntry,
  type AlertInput,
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
})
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

  it('started and finished go to the asker only, without a sound', () => {
    expect(heard(entry('eyad', 'started'), input([{ ...job, status: 'in_progress' }]))).toEqual({ rosie: 'Eyad started Groom car GBA202' })
    const done = input([{ ...job, status: 'done' }])
    expect(heard(entry('eyad', 'finished'), done)).toEqual({ rosie: 'Eyad finished Groom car GBA202' })
    expect(alertFor(STAFF.find((s) => s.id === 'rosie')!, entry('eyad', 'finished'), done)?.sound).toBe(false)
  })

  it('a flagged job goes to the asker, Tracy and RJ', () => {
    const flagged = input([{ ...job, status: 'done', flagged: true, finishNote: 'Flat tyre' }])
    const text = 'Eyad flagged GBA202: Flat tyre'
    expect(heard(entry('eyad', 'finished'), flagged)).toEqual({ rosie: text, tracy: text, rj: text })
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

    it('claimed tells the asker who is on it', () => {
      const claimed = { ...job, status: 'in_progress' as const, assignedTo: 'charlie' }
      expect(heard(entry('charlie', 'claimed'), crewInput([claimed]), crew)).toEqual({ rosie: "Charlie's on GBA202" })
      expect(heard(entry('charlie', 'claimed'), crewInput([{ ...claimed, rego: null }]), crew)).toEqual({ rosie: "Charlie's on Groom car" })
    })

    it('reassigned tells the asker why, with the note', () => {
      const moved = { ...job, assignedTo: null }
      expect(heard(entry('eyad', 'reassigned', 'g1', 'Eyad is off'), crewInput([moved]), crew)).toEqual({
        rosie: "GBA202's job moved to Any groomer: Eyad is off.",
      })
      expect(heard(entry('tracy', 'reassigned', 'g1', 'Eyad is no longer on the board'), crewInput([{ ...moved, rego: null }]), crew)).toEqual({
        rosie: 'Your Groom car job moved to Any groomer: Eyad is no longer on the board.',
      })
    })

    it('no push when a job booked for a later day is moved (Hide or turning a login off, Phase 14)', () => {
      const later = { ...job, assignedTo: null, scheduledFor: '2026-11-25' } // NOW is 24 Nov at the yard
      expect(heard(entry('tracy', 'reassigned', 'g1', 'Eyad is no longer on the board'), crewInput([later]), crew)).toEqual({})
      expect(heard(entry('tracy', 'reassigned', 'g1', 'Eyad is no longer on the board'), crewInput([{ ...later, scheduledFor: '2026-11-24' }]), crew)).toHaveProperty('rosie')
    })

    it('reassigned with no note just says where it went', () => {
      expect(heard(entry('eyad', 'reassigned'), crewInput([{ ...job, assignedTo: null }]), crew)).toEqual({
        rosie: "GBA202's job moved to Any groomer.",
      })
    })

    it('released tells the asker who it is back with', () => {
      expect(heard(entry('tracy', 'released'), crewInput([{ ...job, assignedTo: 'eyad' }]), crew)).toEqual({
        rosie: "GBA202's job is back in the queue for Eyad.",
      })
      expect(heard(entry('rj', 'released'), crewInput([{ ...job, assignedTo: null }]), crew)).toEqual({
        rosie: "GBA202's job is back in the queue for Any groomer.",
      })
    })

    it('nobody hears their own release', () => {
      expect(heard(entry('tracy', 'released'), crewInput([{ ...job, createdBy: 'tracy', assignedTo: null }]), crew)).toEqual({})
    })
  })

  it('entryId is the same id the in-app banner and the push tag use', () => {
    expect(entryId(entry('rosie', 'created'))).toBe('2026-11-23T20:00:00.123+00:00|rosie|created|g1')
    expect(entryId({ ...entry('rosie', 'created'), taskId: null })).toBe('2026-11-23T20:00:00.123+00:00|rosie|created|')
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

  it('nobody when the car was already ready or sold (finish_task logged no car_status)', () => {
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

describe('resetPinEmail: the Forgot PIN email', () => {
  const token = 'aB3_-x'.repeat(7) + 'Z'

  it('has the link (token in the fragment), says it lasts 30 minutes and can be ignored, and names nobody', () => {
    const email = resetPinEmail(token, 'https://groomers-bay.vercel.app/')
    const link = `https://groomers-bay.vercel.app/reset-pin#${token}`
    expect(email.subject).toBe('Reset your Ottobay PIN')
    expect(email.text).toContain(link)
    expect(email.text).toContain('30 minutes')
    expect(email.text).toMatch(/didn't ask/)
    expect(email.html).toContain(`href="${link}"`)
    expect(email.html).toContain('30 minutes')
    for (const s of STAFF) expect(email.text + email.html).not.toContain(s.name)
    expect(email.text + email.html).not.toMatch(/—/)
  })

  it('escapes everything put into the HTML', () => {
    const { html } = resetPinEmail('x"><script>', 'https://x.test')
    expect(html).not.toContain('<script>')
    expect(html).toContain('href="https://x.test/reset-pin#x&quot;&gt;&lt;script&gt;"')
  })
})
