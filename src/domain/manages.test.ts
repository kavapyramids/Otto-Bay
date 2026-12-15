import { describe, expect, it } from 'vitest'
import { canActOn, canManageStaff, manages, OWN_TEAM_PROBLEM, pinResetProblem, rolesToGive, setTeamProblem, staffChangeProblem, tempPasswordProblem, teamAfterRoleChange, teamProblem, unlockProblem, ownWorkEmailProblem } from './permissions.ts'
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
const serviceSales = person('kiz', 'sales', 'service')
const noTeamSales = person('tama', 'sales')
const groomer = person('eyad', 'groomer', 'groomers')
const everyone = [admin, gm, gm2, branch, branch2, usedLead, newLead, noTeamLead, usedSales, usedSales2, newSales, serviceSales, noTeamSales, groomer]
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
    expect(names(branch)).toEqual(['mia', 'noa', 'lee', 'rosie', 'jean', 'martin', 'kiz', 'tama', 'eyad'])
  })
  it('a team manager manages only the sales people in their own team, never themselves', () => {
    expect(names(usedLead)).toEqual(['rosie', 'jean'])
    expect(names(newLead)).toEqual(['martin'])
  })
  it('a team manager with no team manages nobody, not even the sales people with no team', () => {
    expect(names(noTeamLead)).toEqual([])
  })
  it('sales people and groomers manage nobody', () => {
    for (const me of [usedSales, newSales, noTeamSales, groomer]) expect(names(me)).toEqual([])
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
  it('a branch manager gives groomer, sales and team manager; a GM adds manager and GM; a team manager gives none', () => {
    expect(rolesToGive(branch)).toEqual(['groomer', 'sales', 'team_manager'])
    expect(rolesToGive(gm)).toEqual(['groomer', 'sales', 'team_manager', 'manager', 'gm'])
    expect(rolesToGive(usedLead)).toEqual([])
    expect(rolesToGive(usedLead, 'sales')).toEqual(['sales'])
  })
})

describe('staffChangeProblem for a team manager (private.check_staff_change)', () => {
  const same = (t: Staff) => ({ role: t.role, active: t.active })
  it('renames a sales person in their own team', () => {
    expect(staffChangeProblem(usedLead, usedSales, same(usedSales), state)).toBeNull()
  })
  it('never adds, changes a role, turns off or on, or moves to another team member outside theirs', () => {
    expect(staffChangeProblem(usedLead, null, { role: 'sales', active: true }, state)).toBe('You are not allowed to do that.')
    expect(staffChangeProblem(usedLead, usedSales, { role: 'groomer', active: true }, state)).toBe('You are not allowed to do that.')
    expect(staffChangeProblem(usedLead, usedSales, { role: 'sales', active: false }, state)).toBe('You are not allowed to do that.')
    expect(staffChangeProblem(usedLead, { ...usedSales, active: false }, { role: 'sales', active: true }, state)).toBe('You are not allowed to do that.')
  })
  it('refuses another team, themselves, a team manager, a manager and the team-less with the own-team words', () => {
    for (const t of [newSales, serviceSales, noTeamSales, usedLead, newLead, branch, gm, groomer]) expect(staffChangeProblem(usedLead, t, same(t), state)).toBe(OWN_TEAM_PROBLEM)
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

describe('Reset PIN, temporary password and Unlock for a team manager', () => {
  it('work on their own team only, with the own-team words', () => {
    for (const check of [pinResetProblem, tempPasswordProblem, unlockProblem]) {
      expect(check(usedLead, usedSales)).toBeNull()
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

describe('teams fit roles (private.check_team)', () => {
  it('a team manager needs new cars, used cars or (Phase 36) service', () => {
    for (const t of ['new_cars', 'used_cars', 'service'] as const) expect(teamProblem('team_manager', t)).toBeNull()
    for (const t of [null, undefined, 'groomers'] as const) expect(teamProblem('team_manager', t)).toBe('A team manager needs the new cars, used cars or service department.')
  })
  it('sales: any sales team or none; never groomers', () => {
    for (const t of [null, 'new_cars', 'used_cars', 'service'] as const) expect(teamProblem('sales', t)).toBeNull()
    expect(teamProblem('sales', 'groomers')).toBe("That team doesn't fit their role.")
  })
  it('groomers are groomers or none (filled in); managers, GMs and the admin have none', () => {
    expect(teamProblem('groomer', null)).toBeNull()
    expect(teamProblem('groomer', 'groomers')).toBeNull()
    expect(teamProblem('groomer', 'service')).toBe("That team doesn't fit their role.")
    for (const r of ['manager', 'gm', 'admin'] as const) {
      expect(teamProblem(r, null)).toBeNull()
      expect(teamProblem(r, 'service')).toBe("That team doesn't fit their role.")
    }
  })
  it('a role change keeps the team of sales people and team managers, and gives groomers theirs', () => {
    expect(teamAfterRoleChange(usedSales, 'team_manager')).toBe('used_cars')
    expect(teamAfterRoleChange(noTeamSales, 'team_manager')).toBeNull()
    expect(teamAfterRoleChange(usedLead, 'sales')).toBe('used_cars')
    expect(teamAfterRoleChange(usedSales, 'manager')).toBeNull()
    expect(teamAfterRoleChange(usedSales, 'groomer')).toBe('groomers')
    expect(teamAfterRoleChange(groomer, 'sales')).toBeNull()
  })
})

describe('setTeamProblem (public.set_staff_team)', () => {
  it('a branch manager, GM or admin put a sales person or team manager in a team', () => {
    for (const me of [branch, gm, admin]) {
      expect(setTeamProblem(me, noTeamSales, 'service', state)).toBeNull()
      expect(setTeamProblem(me, usedLead, 'new_cars', state)).toBeNull()
    }
  })
  it('refuses a team manager, sales, groomers, other roles, and teams that do not fit', () => {
    expect(setTeamProblem(usedLead, usedSales, 'new_cars', state)).toBe('You are not allowed to do that.')
    expect(setTeamProblem(usedSales, usedSales2, 'new_cars', state)).toBe('You are not allowed to do that.')
    expect(setTeamProblem(branch, groomer, 'service', state)).toBe('Only sales people and team managers have a team to choose.')
    expect(setTeamProblem(branch, usedLead, 'service', state)).toBeNull()
    expect(setTeamProblem(branch, usedLead, 'groomers', state)).toBe('A team manager needs the new cars, used cars or service department.')
    expect(setTeamProblem(branch, usedSales, 'groomers', state)).toBe("That team doesn't fit their role.")
    expect(setTeamProblem(branch, branch2, 'service', state)).toBe('Only a general manager can change or appoint managers.')
  })
})
