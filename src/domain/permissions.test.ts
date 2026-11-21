import { describe, expect, it } from 'vitest'
import { STAFF } from '../data/seed.ts'
import { makeTask } from './fixtures.ts'
import { can, canCancel, canEdit, canManageStaff, newPinProblem, pinResetProblem, rankForRole, staffChangeProblem, staffNameProblem } from './permissions.ts'
import type { Role } from './types.ts'

const who = (id: string) => STAFF.find((s) => s.id === id)!
const office = ['rj', 'tracy', 'rosie', 'martin', 'tama', 'kiz', 'jean'].map(who)
const eyad = who('eyad')

describe('who can do what (plan section 4, role rules)', () => {
  it('office staff create tasks; the groomer does not', () => {
    for (const person of office) expect(can(person, 'createTask')).toBe(true)
    expect(can(eyad, 'createTask')).toBe(false)
  })

  it('only the groomer starts and finishes tasks and edits cars', () => {
    for (const action of ['startTask', 'finishTask', 'editCars'] as const) {
      expect(can(eyad, action)).toBe(true)
      for (const person of office) expect(can(person, action)).toBe(false)
    }
  })

  it('only Tracy and RJ can see the reports', () => {
    expect(can(who('tracy'), 'viewReports')).toBe(true)
    expect(can(who('rj'), 'viewReports')).toBe(true)
    for (const id of ['rosie', 'martin', 'tama', 'kiz', 'jean', 'eyad']) expect(can(who(id), 'viewReports')).toBe(false)
  })

  it('anyone can cancel their own queued task', () => {
    expect(canCancel(who('rosie'), makeTask({ createdBy: 'rosie' }))).toBe(true)
  })

  it('sales cannot cancel someone else’s task, or their own once it has started', () => {
    expect(canCancel(who('rosie'), makeTask({ createdBy: 'martin' }))).toBe(false)
    expect(canCancel(who('rosie'), makeTask({ createdBy: 'rosie', status: 'in_progress' }))).toBe(false)
  })

  it('Tracy and RJ can cancel any task that is not finished', () => {
    for (const boss of [who('tracy'), who('rj')]) {
      expect(canCancel(boss, makeTask({ createdBy: 'martin' }))).toBe(true)
      expect(canCancel(boss, makeTask({ createdBy: 'martin', status: 'in_progress' }))).toBe(true)
      expect(canCancel(boss, makeTask({ status: 'done' }))).toBe(false)
    }
  })

  it('the groomer cannot cancel tasks', () => {
    expect(canCancel(eyad, makeTask())).toBe(false)
  })

  it('the person who asked, Tracy or RJ can edit a queued task', () => {
    const rosies = makeTask({ createdBy: 'rosie' })
    expect(canEdit(who('rosie'), rosies)).toBe(true)
    expect(canEdit(who('tracy'), rosies)).toBe(true)
    expect(canEdit(who('rj'), rosies)).toBe(true)
    expect(canEdit(who('martin'), rosies)).toBe(false)
    expect(canEdit(eyad, rosies)).toBe(false)
  })

  it('nobody can edit a task once it has started, finished or been cancelled', () => {
    for (const status of ['in_progress', 'done', 'cancelled'] as const)
      for (const person of [who('rosie'), who('tracy'), who('rj')]) expect(canEdit(person, makeTask({ createdBy: 'rosie', status }))).toBe(false)
  })

  it('only Tracy and RJ get the one-tap priority change', () => {
    expect(can(who('tracy'), 'reprioritise')).toBe(true)
    expect(can(who('rj'), 'reprioritise')).toBe(true)
    for (const id of ['rosie', 'jean', 'eyad']) expect(can(who(id), 'reprioritise')).toBe(false)
  })

  it('only the groomer sets his shift status', () => {
    expect(can(eyad, 'setShift')).toBe(true)
    for (const person of office) expect(can(person, 'setShift')).toBe(false)
  })
})

describe('staff and PIN rules (Phase 7, same as private.check_staff_change in the database)', () => {
  const state = (tasks = [makeTask()]) => ({ staff: STAFF, tasks })
  const change = (role: Role, active = true) => ({ role, active })
  const rj = who('rj')
  const tracy = who('tracy')

  it('only Tracy and RJ manage staff', () => {
    expect(canManageStaff(rj)).toBe(true)
    expect(canManageStaff(tracy)).toBe(true)
    for (const id of ['rosie', 'eyad']) expect(canManageStaff(who(id))).toBe(false)
  })

  it('rank follows the role', () => {
    expect([rankForRole('gm'), rankForRole('manager'), rankForRole('sales'), rankForRole('groomer')]).toEqual([3, 2, 1, 0])
  })

  it('refuses anyone but Tracy and RJ', () => {
    expect(staffChangeProblem(who('rosie'), who('martin'), change('sales', false), state())).toBe('You are not allowed to do that.')
    expect(staffChangeProblem(eyad, null, change('sales'), state())).toBe('You are not allowed to do that.')
  })

  it('nobody can turn off their own login, but they can rename themselves', () => {
    expect(staffChangeProblem(tracy, tracy, change('manager', false), state())).toBe("You can't turn off your own login.")
    expect(staffChangeProblem(tracy, tracy, change('manager'), state())).toBeNull()
  })

  it('there is always at least one active GM', () => {
    expect(staffChangeProblem(rj, rj, change('sales'), state())).toBe('There must always be at least one active general manager.')
    expect(staffChangeProblem(rj, rj, change('manager'), state())).toBe('There must always be at least one active general manager.')
    const sam = { ...rj, id: 'gm2', name: 'Sam' }
    const twoGms = { staff: [...STAFF, sam], tasks: [] }
    expect(staffChangeProblem(sam, rj, change('gm', false), twoGms)).toBeNull()
    // A turned-off GM doesn't count.
    const offGm = { staff: [...STAFF, { ...rj, id: 'gm2', name: 'Sam', active: false }], tasks: [] }
    expect(staffChangeProblem(rj, rj, change('sales'), offGm)).toBe('There must always be at least one active general manager.')
  })

  it("the groomer can't lose the role or be turned off while a job is in progress", () => {
    const busy = state([makeTask({ status: 'in_progress' })])
    const msg = "Eyad has a job in progress. Try again once it's finished."
    expect(staffChangeProblem(tracy, eyad, change('sales'), busy)).toBe(msg)
    expect(staffChangeProblem(tracy, eyad, change('groomer', false), busy)).toBe(msg)
    expect(staffChangeProblem(tracy, eyad, change('groomer'), busy)).toBeNull()
    expect(staffChangeProblem(tracy, eyad, change('groomer', false), state())).toBeNull()
  })

  it('only one active groomer for now', () => {
    const msg = 'There can only be one active groomer for now.'
    expect(staffChangeProblem(tracy, null, change('groomer'), state())).toBe(msg)
    expect(staffChangeProblem(tracy, who('rosie'), change('groomer'), state())).toBe(msg)
    const offEyad = { staff: STAFF.map((s) => (s.id === 'eyad' ? { ...s, active: false } : s)), tasks: [] }
    expect(staffChangeProblem(tracy, null, change('groomer'), offEyad)).toBeNull()
    // Turning a groomer back on while another groomer is active.
    const twoGroomers = { staff: [...STAFF, { ...eyad, id: 'g2', name: 'Ana', active: false }], tasks: [] }
    expect(staffChangeProblem(tracy, twoGroomers.staff[8], change('groomer'), twoGroomers)).toBe(msg)
  })

  it('adding sales or a manager is fine', () => {
    expect(staffChangeProblem(rj, null, change('sales'), state())).toBeNull()
    expect(staffChangeProblem(tracy, null, change('manager'), state())).toBeNull()
    expect(staffChangeProblem(rj, null, change('gm'), state())).toBeNull()
  })

  it('a name needs 1 to 30 characters once trimmed', () => {
    expect(staffNameProblem('  ')).toBe('A name needs 1 to 30 characters.')
    expect(staffNameProblem('x'.repeat(31))).toBe('A name needs 1 to 30 characters.')
    expect(staffNameProblem(' Rosie ')).toBeNull()
    expect(staffNameProblem(`  ${'x'.repeat(30)}  `)).toBeNull()
  })

  it('a new PIN is 6 digits, typed the same twice, and not the old one', () => {
    expect(newPinProblem('12345', '12345', '000000')).toBe('A PIN is 6 numbers.')
    expect(newPinProblem('12345a', '12345a', '000000')).toBe('A PIN is 6 numbers.')
    expect(newPinProblem('123456', '123465', '000000')).toBe("The new PINs don't match.")
    expect(newPinProblem('123456', '123456', '123456')).toBe("That's your PIN now. Choose a different one.")
    expect(newPinProblem('123456', '123456', '000000')).toBeNull()
  })
})

describe('nobody acts on someone ranked above them', () => {
  const state = { staff: STAFF, tasks: [] }
  const OUTRANKED = 'Only a general manager can change or appoint a general manager.'

  it('Tracy cannot change RJ or make anyone a GM; RJ can', () => {
    expect(staffChangeProblem(who('tracy'), who('rj'), { role: 'gm', active: true }, state)).toBe(OUTRANKED)
    expect(staffChangeProblem(who('tracy'), who('rosie'), { role: 'gm', active: true }, state)).toBe(OUTRANKED)
    expect(staffChangeProblem(who('tracy'), null, { role: 'gm', active: true }, state)).toBe(OUTRANKED)
    expect(staffChangeProblem(who('rj'), who('rosie'), { role: 'gm', active: true }, state)).toBeNull()
    expect(staffChangeProblem(who('tracy'), who('rosie'), { role: 'manager', active: true }, state)).toBeNull()
  })

  it("Tracy cannot reset RJ's PIN; RJ can reset Tracy's; nobody resets a turned-off login", () => {
    expect(pinResetProblem(who('tracy'), who('rj'))).toMatch(/general manager's PIN/)
    expect(pinResetProblem(who('rj'), who('tracy'))).toBeNull()
    expect(pinResetProblem(who('tracy'), who('rosie'))).toBeNull()
    expect(pinResetProblem(who('rosie'), who('tama'))).toBe('You are not allowed to do that.')
    expect(pinResetProblem(who('rj'), { ...who('jean'), active: false })).toMatch(/active login/)
  })
})
