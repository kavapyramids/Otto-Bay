import { describe, expect, it } from 'vitest'
import { addDepartmentProblem, canActOn, canManageStaff, manages, OWN_TEAM_PROBLEM, pinResetProblem, rolesToGive, setTeamProblem, staffChangeProblem, tempPasswordProblem, teamAfterRoleChange, teamProblem, unlockProblem, ownWorkEmailProblem } from './permissions.ts'
import { makeTask } from './fixtures.ts'
import type { Role, Staff, Team } from './types.ts'

/** Phase 34: the app's `manages` and everything built on it, row for row as private.manages and teams.test.sql in the database. */
const person = (id: string, role: Role, team: Team | null = null, active = true): Staff => ({ id, name: id, role, rank: 0, shiftStatus: 'on_shift', active, team })
const admin = person('karlos', 'admin')
const gm = person('rj', 'gm')
const gm2 = person('sam', 'gm')
const branch = person('tracy', 'manager')
const branch2 = person('ana', 'manager')
const usedLead = person('mia', 'team_manager', 'used_cars')
const newLead = person('noa', 'team_manager', 'new_cars')
const noTeamLead = { ...usedLead, id: 'lee', team: null }
const usedSales = person('rosie', 'sales', 'used_cars')
const usedSales2 = person('jean', 'sales', 'used_cars')
const newSales = person('martin', 'sales', 'new_cars')
const mechanic = person('kiz', 'mechanic', 'service')
const serviceLead = person('tia', 'team_manager', 'service')
const noTeamSales = person('tama', 'sales')
const groomer = person('eyad', 'groomer')
const usedGroomer = person('gus', 'groomer', 'used_cars')
const everyone = [admin, gm, gm2, branch, branch2, usedLead, newLead, noTeamLead, usedSales, usedSales2, newSales, mechanic, noTeamSales, groomer, usedGroomer]
const state = { staff: everyone, tasks: [] }

const names = (me: Staff) => everyone.filter((t) => manages(me, t)).map((t) => t.id)
const all = (...except: Staff[]) => everyone.filter((t) => t.role !== 'admin' && !except.includes(t)).map((t) => t.id)

describe('manages (private.manages)', () => {
  it('nobody manages the admin, the admin included', () => {
    for (const me of everyone) expect(manages(me, admin)).toBe(false)
  })
  it('the general manager and the admin manage everyone else, other general managers and themselves included', () => {
    expect(names(gm)).toEqual(all())
    expect(names(admin)).toEqual(all())
  })
  it('a branch manager manages groomers, sales people and team managers, not managers or general managers, not themselves', () => {
    expect(names(branch)).toEqual(['mia', 'noa', 'lee', 'rosie', 'jean', 'martin', 'kiz', 'tama', 'eyad', 'gus'])
  })
  it('a department manager manages the groomers and sales people in their own department (Phase 36), never themselves', () => {
    expect(names(usedLead)).toEqual(['rosie', 'jean', 'gus'])
    expect(names(newLead)).toEqual(['martin'])
  })
  it('the Service department manager manages the mechanics (owner, 16 Dec 2026)', () => {
    expect(names(serviceLead)).toEqual(['kiz'])
  })
  it('a team manager with no team manages nobody, not even the sales people with no team', () => {
    expect(names(noTeamLead)).toEqual([])
  })
  it('sales people and groomers manage nobody', () => {
    for (const me of [usedSales, newSales, noTeamSales, groomer, mechanic]) expect(names(me)).toEqual([])
  })
})

describe('what the Staff page offers (canActOn, canManageStaff, rolesToGive)', () => {
  it('a team manager reaches the Staff page but gets no Manage on themselves', () => {
    expect(canManageStaff(usedLead)).toBe(true)
    expect(canManageStaff(usedSales)).toBe(false)
    expect(canActOn(usedLead, usedLead)).toBe(false)
    expect(canActOn(usedLead, usedSales)).toBe(true)
    expect(canActOn(usedLead, newSales)).toBe(false)
  })
  it('a branch manager and a general manager still manage themselves; nobody gets an admin', () => {
    expect(canActOn(branch, branch)).toBe(true)
    expect(canActOn(gm, gm)).toBe(true)
    expect(canActOn(gm, admin)).toBe(false)
    expect(canActOn(branch, branch2)).toBe(false)
  })
  it('a branch manager gives groomer, mechanic, sales and team manager; a GM adds manager and GM; a department manager adds the roles their department holds', () => {
    expect(rolesToGive(branch)).toEqual(['groomer', 'mechanic', 'sales', 'team_manager'])
    expect(rolesToGive(gm)).toEqual(['groomer', 'mechanic', 'sales', 'team_manager', 'manager', 'gm'])
    expect(rolesToGive(usedLead)).toEqual(['groomer', 'sales'])
    expect(rolesToGive(serviceLead)).toEqual(['mechanic'])
    expect(rolesToGive(usedLead, 'sales')).toEqual(['sales'])
  })
})

describe('staffChangeProblem for a team manager (private.check_staff_change)', () => {
  const same = (t: Staff) => ({ role: t.role, active: t.active })
  it('renames a sales person or groomer in their own department', () => {
    expect(staffChangeProblem(usedLead, usedSales, same(usedSales), state)).toBeNull()
    expect(staffChangeProblem(usedLead, usedGroomer, same(usedGroomer), state)).toBeNull()
  })
  it('adds a groomer or sales person, and turns their own people off and on (Phase 36)', () => {
    expect(staffChangeProblem(usedLead, null, { role: 'sales', active: true }, state)).toBeNull()
    expect(staffChangeProblem(usedLead, null, { role: 'groomer', active: true }, state)).toBeNull()
    expect(staffChangeProblem(usedLead, usedSales, { role: 'sales', active: false }, state)).toBeNull()
    expect(staffChangeProblem(usedLead, { ...usedGroomer, active: false }, { role: 'groomer', active: true }, state)).toBeNull()
  })
  it('adds into their own department only (public.add_staff); a mechanic goes into Service when none is picked', () => {
    expect(addDepartmentProblem(usedLead, 'used_cars')).toBeNull()
    expect(addDepartmentProblem(serviceLead, null, 'mechanic')).toBeNull()
    expect(addDepartmentProblem(usedLead, null, 'mechanic')).toBe('You can only add people to your own department.')
    for (const t of ['new_cars', null] as const) expect(addDepartmentProblem(usedLead, t)).toBe('You can only add people to your own department.')
    expect(addDepartmentProblem(branch, null)).toBeNull()
  })
  it('never adds a manager of any kind, or changes a role', () => {
    for (const role of ['team_manager', 'manager', 'gm'] as const) expect(staffChangeProblem(usedLead, null, { role, active: true }, state)).toBe('You are not allowed to do that.')
    expect(staffChangeProblem(usedLead, usedSales, { role: 'groomer', active: true }, state)).toBe('You are not allowed to do that.')
  })
  it('waits while a mechanic has a job in progress', () => {
    const busy = { staff: [...everyone, serviceLead], tasks: [{ id: 't1', status: 'in_progress', assignedTo: 'kiz' }] } as unknown as typeof state
    expect(staffChangeProblem(serviceLead, mechanic, { role: 'mechanic', active: false }, busy)).toBe("kiz has a job in progress. Try again once it's finished.")
    expect(staffChangeProblem(serviceLead, null, { role: 'mechanic', active: true }, busy)).toBeNull()
  })
  it('refuses another department, themselves, a team manager, a manager and the department-less with the own-department words', () => {
    for (const t of [newSales, mechanic, noTeamSales, usedLead, newLead, branch, gm, groomer]) expect(staffChangeProblem(usedLead, t, same(t), state)).toBe(OWN_TEAM_PROBLEM)
    expect(staffChangeProblem(noTeamLead, usedSales, same(usedSales), state)).toBe(OWN_TEAM_PROBLEM)
  })
  it('never an admin', () => {
    expect(staffChangeProblem(usedLead, admin, same(admin), state)).toBe('This login is managed by KP Enterprise.')
  })
  it('sales people and groomers change nobody', () => {
    expect(staffChangeProblem(usedSales, usedSales2, same(usedSales2), state)).toBe('You are not allowed to do that.')
  })
})

describe('staffChangeProblem for managers keeps its old answers', () => {
  const same = (t: Staff) => ({ role: t.role, active: t.active })
  it('a branch manager changes team managers and sales people, but not managers, GMs or giving manager', () => {
    expect(staffChangeProblem(branch, usedLead, same(usedLead), state)).toBeNull()
    expect(staffChangeProblem(branch, usedSales, { role: 'team_manager', active: true }, state)).toBeNull()
    expect(staffChangeProblem(branch, usedSales, { role: 'manager', active: true }, state)).toBe('Only a general manager can change or appoint managers.')
    expect(staffChangeProblem(branch, branch2, same(branch2), state)).toBe('Only a general manager can change or appoint managers.')
    expect(staffChangeProblem(branch, gm, same(gm), state)).toBe('Only a general manager can change or appoint managers.')
    expect(staffChangeProblem(branch, branch, same(branch), state)).toBeNull()
  })
  it('a GM changes another GM, as today', () => {
    expect(staffChangeProblem(gm, gm2, same(gm2), state)).toBeNull()
  })
})

it('the own-department words', () => expect(OWN_TEAM_PROBLEM).toBe('You can only change people in your own department.'))

describe('Reset PIN, temporary password and Unlock for a team manager', () => {
  it('work on their own department only, with the own-department words', () => {
    for (const check of [pinResetProblem, tempPasswordProblem, unlockProblem]) {
      expect(check(usedLead, usedSales)).toBeNull()
      expect(check(usedLead, usedGroomer)).toBeNull()
      expect(check(usedLead, newSales)).toBe(OWN_TEAM_PROBLEM)
      expect(check(usedLead, branch)).toBe(OWN_TEAM_PROBLEM)
      expect(check(usedLead, admin)).toBe('This login is managed by KP Enterprise.')
      expect(check(usedLead, { ...usedSales, active: false })).not.toBeNull()
      expect(check(noTeamLead, usedSales)).toBe(OWN_TEAM_PROBLEM)
      expect(check(usedSales, usedSales2)).toBe('You are not allowed to do that.')
    }
    expect(pinResetProblem(usedLead, usedLead)).toBe('Use Change PIN on your Profile.')
  })
  it("a branch manager still can't reset a branch manager or GM, and a GM still can", () => {
    expect(pinResetProblem(branch, branch2)).toBe("Only a general manager can reset a manager's PIN.")
    expect(pinResetProblem(gm, branch)).toBeNull()
    expect(pinResetProblem(branch, usedLead)).toBeNull()
  })
  it("a team manager can't set their own work email", () => {
    expect(ownWorkEmailProblem(usedLead, usedLead.id)).toBe('Change your own work email on your Profile.')
  })
})

describe('departments fit roles (private.check_team, Phase 36)', () => {
  it('a department manager needs one of the three', () => {
    for (const t of ['new_cars', 'used_cars', 'service'] as const) expect(teamProblem('team_manager', t)).toBeNull()
    for (const t of [null, undefined] as const) expect(teamProblem('team_manager', t)).toBe('A department manager needs a department: New cars, Used cars or Service.')
  })
  it('groomers and sales: New cars, Used cars or none, never Service; a mechanic always Service (owner, 16 Dec 2026)', () => {
    for (const r of ['groomer', 'sales'] as const) {
      for (const t of [null, 'new_cars', 'used_cars'] as const) expect(teamProblem(r, t)).toBeNull()
      expect(teamProblem(r, 'service')).toBe('The Service department is for mechanics and its department manager.')
    }
    expect(teamProblem('mechanic', 'service')).toBeNull()
    for (const t of [null, 'new_cars', 'used_cars'] as const) expect(teamProblem('mechanic', t)).toBe('A mechanic is always in the Service department.')
  })
  it('there is no Groomers department for anyone', () => {
    for (const r of ['groomer', 'sales', 'team_manager', 'manager'] as const) expect(teamProblem(r, 'groomers')).toBe('There is no Groomers department any more. Pick New cars, Used cars or Service.')
  })
  it('managers, GMs and the admin have none', () => {
    for (const r of ['manager', 'gm', 'admin'] as const) {
      expect(teamProblem(r, null)).toBeNull()
      expect(teamProblem(r, 'service')).toBe("That department doesn't fit their role.")
    }
  })
  it('a role change keeps the department of groomers, sales people and department managers', () => {
    expect(teamAfterRoleChange(usedSales, 'team_manager')).toBe('used_cars')
    expect(teamAfterRoleChange(noTeamSales, 'team_manager')).toBeNull()
    expect(teamAfterRoleChange(usedLead, 'sales')).toBe('used_cars')
    expect(teamAfterRoleChange(usedSales, 'manager')).toBeNull()
    expect(teamAfterRoleChange(usedSales, 'groomer')).toBe('used_cars')
    expect(teamAfterRoleChange(usedGroomer, 'sales')).toBe('used_cars')
    expect(teamAfterRoleChange({ team: 'groomers' }, 'groomer')).toBeNull()
    expect(teamAfterRoleChange(usedSales, 'mechanic')).toBe('service')
    expect(teamAfterRoleChange(mechanic, 'groomer')).toBeNull()
    expect(teamAfterRoleChange(mechanic, 'team_manager')).toBe('service')
  })
})

describe('setTeamProblem and a job in progress (database review, L2)', () => {
  const job = (by: string) => ({ ...makeTask({ status: 'in_progress', assignedTo: by }) })
  it('never waits for a job: which queue someone works comes from their role alone (owner, 16 Dec 2026)', () => {
    const busy = { staff: everyone, tasks: [job('gus'), job('kiz'), job('tama')] }
    expect(setTeamProblem(branch, usedGroomer, 'new_cars', busy)).toBeNull()
    expect(setTeamProblem(branch, noTeamSales, 'used_cars', busy)).toBeNull()
    expect(setTeamProblem(branch, mechanic, 'used_cars', busy)).toBe('A mechanic is always in the Service department.')
  })
})

describe('setTeamProblem (public.set_staff_team)', () => {
  it('a branch manager, GM or admin put a groomer, sales person or department manager in a department', () => {
    for (const me of [branch, gm, admin]) {
      expect(setTeamProblem(me, noTeamSales, 'new_cars', state)).toBeNull()
      expect(setTeamProblem(me, usedLead, 'new_cars', state)).toBeNull()
      expect(setTeamProblem(me, groomer, 'used_cars', state)).toBeNull()
      expect(setTeamProblem(me, groomer, 'service', state)).toBe('The Service department is for mechanics and its department manager.')
      expect(setTeamProblem(me, usedGroomer, null, state)).toBeNull()
    }
  })
  it('refuses a department manager, sales, other roles, and departments that do not fit', () => {
    expect(setTeamProblem(usedLead, usedGroomer, 'new_cars', state)).toBe('You are not allowed to do that.')
    expect(setTeamProblem(usedSales, usedSales2, 'new_cars', state)).toBe('You are not allowed to do that.')
    expect(setTeamProblem(gm, branch, 'service', state)).toBe('Only groomers, sales people, mechanics and department managers have a department.')
    expect(setTeamProblem(branch, usedLead, 'service', state)).toBeNull()
    expect(setTeamProblem(branch, usedLead, null, state)).toBe('A department manager needs a department: New cars, Used cars or Service.')
    expect(setTeamProblem(branch, usedSales, 'groomers', state)).toBe('There is no Groomers department any more. Pick New cars, Used cars or Service.')
    expect(setTeamProblem(branch, branch2, 'service', state)).toBe('Only a general manager can change or appoint managers.')
  })
})
