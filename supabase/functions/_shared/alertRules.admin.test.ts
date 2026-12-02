import { describe, expect, it } from 'vitest'
import { alertFor, alertLink, type AlertEntry, type AlertInput, type AlertStaff, type AlertTask } from './alertRules.ts'

// Phase 13: KP's admin login is treated like the office for alerts. (The main alert tests are in src/domain.)
const staff = (id: string, role: string, shiftStatus = 'on_shift'): AlertStaff => ({ id, name: id, role, rank: 0, active: true, shiftStatus })
const admin = staff('karlos', 'admin')
const groomer = staff('eyad', 'groomer')
const job: AlertTask = {
  id: 'g1', status: 'queued', priority: 'high', createdBy: 'rosie', createdAt: '2026-11-23T19:00:00Z', startBy: null, doneBy: null,
  assignedTo: null, type: 'Groom car', rego: 'GBA202', flagged: false, finishNote: null, scheduledFor: null,
}
const entry = (staffId: string, action: string): AlertEntry => ({ at: '2026-11-23T20:00:00Z', staffId, action, taskId: 'g1', note: null })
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

  it('opens the office from a push; a groomer opens My jobs', () => {
    expect(alertLink('admin')).toBe('/office')
    expect(alertLink('gm')).toBe('/office')
    expect(alertLink('groomer')).toBe('/groomer')
  })
})
