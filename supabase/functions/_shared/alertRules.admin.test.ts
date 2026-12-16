import { describe, expect, it } from 'vitest'
import { alertFor, alertLink, alertName, remindersFor, type AlertEntry, type AlertInput, type AlertStaff, type AlertTask } from './alertRules.ts'

// Phase 13: KP's admin login is treated like the office for alerts. (The main alert tests are in src/domain.)
const staff = (id: string, role: string, shiftStatus = 'on_shift'): AlertStaff => ({ id, name: id, role, rank: 0, active: true, shiftStatus })
const admin = staff('karlos', 'admin')
const groomer = staff('eyad', 'groomer')
const job: AlertTask = {
  id: 'g1', status: 'queued', priority: 'high', createdBy: 'rosie', createdAt: '2026-11-23T19:00:00Z', startBy: null, doneBy: null,
  assignedTo: null, type: 'Groom car', rego: 'GBA202', flagged: false, finishNote: null, scheduledFor: null,
}
const entry = (staffId: string, action: string): AlertEntry => ({ at: '2026-11-23T20:00:00Z', staffId, action, taskId: 'g1', rego: 'GBA202', note: null })
const input = (task: AlertTask): AlertInput => ({ tasks: [task], staff: [admin, groomer, staff('rosie', 'sales')], topBefore: false, now: new Date('2026-11-23T20:00:00Z') })

describe('alerts for the admin login', () => {
  it('gets no groomer alerts, even for an Any groomer job while it could claim one', () => {
    expect(alertFor(admin, entry('rosie', 'created'), input(job))).toBeNull()
    expect(alertFor(admin, entry('rosie', 'edited'), input(job))).toBeNull()
    expect(alertFor(groomer, entry('rosie', 'created'), input(job))?.sound).toBe(true)
  })

  it('hears about a flagged job like Tracy and RJ, without a sound', () => {
    expect(alertFor(admin, entry('eyad', 'finished'), input({ ...job, status: 'done', flagged: true }))).toEqual({ text: 'eyad flagged GBA202', sound: false, kind: 'flagged' })
  })

  it('is Office in what staff hear (Phase 26): a job it sends or finishes never names it', () => {
    const fromAdmin = { ...job, createdBy: 'karlos' }
    expect(alertFor(groomer, entry('karlos', 'created'), input(fromAdmin))?.text).toBe('Urgent job from Office: Groom car GBA202')
    const rosie = staff('rosie', 'sales')
    const forRosie = { ...job, status: 'in_progress', assignedTo: 'karlos' }
    expect(alertFor(rosie, entry('karlos', 'finished'), input({ ...forRosie, status: 'done' }))?.text).toBe('Office finished Groom car GBA202')
    // Started, claimed and released no longer alert anyone (Phase 33).
    for (const action of ['started', 'claimed', 'released']) expect(alertFor(rosie, entry('karlos', action), input(forRosie))).toBeNull()
  })

  it('alertName: the admin is Office to everyone but an admin', () => {
    const all = [admin, groomer]
    expect(alertName(all, 'karlos', groomer)).toBe('Office')
    expect(alertName(all, 'karlos', undefined)).toBe('Office')
    expect(alertName(all, 'karlos', admin)).toBe('karlos')
    expect(alertName(all, 'eyad', groomer)).toBe('eyad')
    expect(alertName(all, 'gone', groomer)).toBe('Someone')
  })

  it('a day-before reminder for a job the admin booked says it is from Office', () => {
    const booked = { ...job, createdBy: 'karlos', assignedTo: 'eyad', scheduledFor: '2026-11-25' }
    const told = remindersFor([booked], [admin, groomer], new Date('2026-11-24T04:00:00Z'))
    expect(told.find((r) => r.staff.id === 'eyad')?.text).toBe('Booked for tomorrow: Groom car GBA202, from Office')
    expect(told.find((r) => r.staff.id === 'karlos')?.text).toBe('Booked for tomorrow: Groom car GBA202, for eyad')
  })

  it('opens the office from a push; a groomer opens My jobs', () => {
    expect(alertLink('admin')).toBe('/office')
    expect(alertLink('gm')).toBe('/office')
    expect(alertLink('groomer')).toBe('/groomer')
  })
})

describe('finish notes in alerts (Phase 36 review)', () => {
  it('strips text-direction controls from a flagged job\'s note', () => {
    const note = 'Scratch on the door\u202E\u2066 gnirts'
    const out = alertFor(admin, entry('eyad', 'finished'), input({ ...job, status: 'done', flagged: true, finishNote: note }))
    expect(out?.text).toBe('eyad flagged GBA202: Scratch on the door gnirts')
  })
})
