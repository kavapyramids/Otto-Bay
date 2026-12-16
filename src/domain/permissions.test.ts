import { describe, expect, it } from 'vitest'
import { STAFF } from '../data/seed.ts'
import { ADMIN, makeTask } from './fixtures.ts'
import { PASSWORD_WORDS } from '../../supabase/functions/_shared/password.ts'
import { can, canActOn, canCancel, canEdit, canEditYards, canExportHistory, canManageStaff, canRelease, canResetDemo, canSeeSignInChanges, canSetCarFlag, worksTeam, displayName, isAdmin, seenBy, staffName, visibleStaff, newPinProblem, newPasswordProblem, pinResetProblem, tempPasswordProblem, unlockProblem, rankForRole, rolesToGive, staffChangeProblem, staffNameProblem, workEmailProblem, ownWorkEmailProblem, OFFICE_NAME_PROBLEM } from './permissions.ts'
import type { Role } from './types.ts'

const who = (id: string) => STAFF.find((s) => s.id === id)!
const office = ['rj', 'tracy', 'rosie', 'martin', 'tama', 'jean'].map(who)
const eyad = who('eyad')
// Kiz is the sample Service department's mechanic (owner, 16 Dec 2026): same permission level as a groomer.
const kiz = who('kiz')

describe('who can do what (plan section 4, role rules)', () => {
  it('office staff create tasks; the groomer does not', () => {
    for (const person of office) expect(can(person, 'createTask')).toBe(true)
    expect(can(eyad, 'createTask')).toBe(false)
    expect(can(kiz, 'createTask')).toBe(false)
  })

  it('only the groomer starts and finishes tasks', () => {
    for (const action of ['startTask', 'finishTask'] as const) {
      expect(can(eyad, action)).toBe(true)
      for (const person of office.filter((p) => p.team !== 'service')) expect(can(person, action)).toBe(false)
    }
  })

  it('every role adds, moves and removes cars, as a groomer does (Karlos, 8 Dec 2026)', () => {
    for (const person of [eyad, ...office]) expect(can(person, 'editCars')).toBe(true)
  })

  it('only groomers claim an Any-groomer job, and mechanics work the mechanics' queue (owner, 16 Dec 2026)', () => {
    expect(can(eyad, 'claimTask')).toBe(true)
    for (const person of office.filter((p) => p.team !== 'service')) expect(can(person, 'claimTask')).toBe(false)
    expect(can(who('kiz'), 'claimTask')).toBe(true)
    expect(worksTeam(who('kiz'), 'service') && !worksTeam(who('kiz'), 'groomers')).toBe(true)
    expect(worksTeam(eyad, 'groomers') && !worksTeam(eyad, 'service')).toBe(true)
  })

  it('only Tracy and RJ put a job in progress back in the queue', () => {
    expect(canRelease(who('tracy'))).toBe(true)
    expect(canRelease(who('rj'))).toBe(true)
    for (const id of ['rosie', 'martin', 'tama', 'kiz', 'jean', 'eyad']) expect(canRelease(who(id))).toBe(false)
    // The History CSV goes to the same two people.
    expect(canExportHistory(who('tracy')) && canExportHistory(who('rj'))).toBe(true)
    for (const id of ['rosie', 'martin', 'tama', 'kiz', 'jean', 'eyad']) expect(canExportHistory(who(id))).toBe(false)
  })

  it('only RJ (general manager) and the admin see sign-in changes on History (Karlos, 4 Dec 2026)', () => {
    expect(canSeeSignInChanges(who('rj'))).toBe(true)
    for (const id of ['tracy', 'rosie', 'martin', 'tama', 'kiz', 'jean', 'eyad']) expect(canSeeSignInChanges(who(id))).toBe(false)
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
    for (const person of office.filter((p) => p.team !== 'service')) expect(can(person, 'setShift')).toBe(false)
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

  it("a groomer can't be hidden or change role while they have a job in progress", () => {
    const busy = state([makeTask({ status: 'in_progress' })])
    const msg = "Eyad has a job in progress. Try again once it's finished."
    expect(staffChangeProblem(tracy, eyad, change('sales'), busy)).toBe(msg)
    expect(staffChangeProblem(tracy, eyad, change('groomer', false), busy)).toBe(msg)
    expect(staffChangeProblem(tracy, eyad, change('groomer'), busy)).toBeNull()
    expect(staffChangeProblem(tracy, eyad, change('groomer', false), state())).toBeNull()
  })

  it("only that groomer's own job in progress counts, not another groomer's", () => {
    const charlieBusy = { staff: STAFF, tasks: [makeTask({ status: 'in_progress', assignedTo: 'charlie' })] }
    expect(staffChangeProblem(tracy, eyad, change('groomer', false), charlieBusy)).toBeNull()
    expect(staffChangeProblem(tracy, STAFF.find((s) => s.id === 'charlie')!, change('groomer', false), charlieBusy)).toBe("Charlie has a job in progress. Try again once it's finished.")
  })

  it('more than one active groomer is fine now (Phase 8)', () => {
    expect(staffChangeProblem(tracy, null, change('groomer'), state())).toBeNull()
    expect(staffChangeProblem(tracy, who('rosie'), change('groomer'), state())).toBeNull()
    const hiddenAna = { staff: [...STAFF, { ...eyad, id: 'g2', name: 'Ana', active: false }], tasks: [] }
    expect(staffChangeProblem(tracy, hiddenAna.staff[8], change('groomer'), hiddenAna)).toBeNull()
  })

  it('Tracy adds sales; RJ adds anyone', () => {
    expect(staffChangeProblem(tracy, null, change('sales'), state())).toBeNull()
    expect(staffChangeProblem(rj, null, change('manager'), state())).toBeNull()
    expect(staffChangeProblem(rj, null, change('gm'), state())).toBeNull()
  })

  it('a name needs 1 to 30 characters once trimmed', () => {
    expect(staffNameProblem('  ')).toBe('A name needs 1 to 30 characters.')
    expect(staffNameProblem('x'.repeat(31))).toBe('A name needs 1 to 30 characters.')
    expect(staffNameProblem(' Rosie ')).toBeNull()
    expect(staffNameProblem(`  ${'x'.repeat(30)}  `)).toBeNull()
  })

  it('a name has only letters, marks, spaces, hyphens and apostrophes, so nobody passes as KP', () => {
    const brackets = ['Rosie (KP)', 'rosie (kp)   ', 'Rosie (KP)\u200b', 'Rosie \uff08KP\uff09', 'Rosie [KP]', 'Rosie {KP}', 'Rosie <KP>', '(Rosie']
    // Look-alikes that NFKC leaves alone: ornament, mathematical, tortoise-shell and angle brackets.
    const lookAlikes = ['\u2768KP\u2769', '\u27eeKP\u27ef', '\u2e28KP\u2e29', '\u2985KP\u2986', '\u3014KP\u3015', '\u2329KP\u232a', '\u2039KP\u203a']
    // A zero-width space, digits, an emoji, an underscore and a full stop.
    const others = ['Rosie\u200bKP', 'Rosie2', 'Rosie \u{1f600}', 'Rosie_KP', 'Rosie.KP']
    for (const name of [...brackets, ...lookAlikes.map((b) => `Rosie ${b}`), ...others]) {
      expect(staffNameProblem(name), name).toBe('Names can only have letters, spaces, hyphens and apostrophes.')
    }
    const fine = ['Rosie KP', 'Karlos', 'M\u0101rama', 'Mary-Jane', "O'Brien", 'O\u2019Brien', 'Zo\u00eb', 'Nguy\u1ec5n', 'Nguye\u0302\u0303n']
    for (const name of fine) expect(staffNameProblem(name), name).toBeNull()
    for (const s of STAFF) expect(staffNameProblem(s.name), s.name).toBeNull()
    expect(staffNameProblem(ADMIN.name)).toBeNull()
  })

  it('nobody else can be named Office, what staff see for the admin (Phase 26)', () => {
    // NFKC, any case, with spaces, hyphens and apostrophes taken out. U+FB03 is the "ffi" ligature, which NFKC makes "ffi".
    for (const name of ['Office', 'office', ' OFFICE ', 'Off ice', 'Off-ice', "O'ffice", 'O’ffice', 'Oﬃce', 'Ｏｆｆｉｃｅ']) {
      expect(staffNameProblem(name), name).toBe(OFFICE_NAME_PROBLEM)
    }
    for (const name of ['Officer', 'Offices', 'Ofice']) expect(staffNameProblem(name), name).toBeNull()
  })

  it('a work email is blank (none) or looks like an address, up to 254 characters', () => {
    expect(workEmailProblem('')).toBeNull()
    expect(workEmailProblem('  ')).toBeNull()
    expect(workEmailProblem(' Rosie@Example.com ')).toBeNull()
    expect(workEmailProblem('rosie')).toBe("That doesn't look like an email address.")
    expect(workEmailProblem('rosie@example')).toBe("That doesn't look like an email address.")
    expect(workEmailProblem('ro sie@example.com')).toBe("That doesn't look like an email address.")
    expect(workEmailProblem('a@b@example.com')).toBe("That doesn't look like an email address.")
    expect(workEmailProblem(`${'x'.repeat(243)}@example.com`)).toBe("That doesn't look like an email address.")
  })

  it('nobody sets their own work email on the Staff page (Phase 34)', () => {
    expect(ownWorkEmailProblem(tracy, tracy.id)).toBe('Change your own work email on your Profile.')
    expect(ownWorkEmailProblem(rj, rj.id)).toBe('Change your own work email on your Profile.')
    expect(ownWorkEmailProblem(tracy, rj.id)).toBeNull()
  })

  it('a new PIN is 8 digits (Karlos, 22 Nov 2026), typed the same twice, and not the old one', () => {
    expect(newPinProblem('123456', '123456', '000000')).toBe('A PIN is 8 numbers.')
    expect(newPinProblem('1234567', '1234567', '000000')).toBe('A PIN is 8 numbers.')
    expect(newPinProblem('123456789', '123456789', '000000')).toBe('A PIN is 8 numbers.')
    expect(newPinProblem('1234567a', '1234567a', '000000')).toBe('A PIN is 8 numbers.')
    expect(newPinProblem('12345678', '12345687', '000000')).toBe("The new PINs don't match.")
    expect(newPinProblem('12345678', '12345678', '12345678')).toBe("That's your PIN now. Choose a different one.")
    expect(newPinProblem('48261975', '48261975', '000000')).toBeNull()
  })

  it('a new PIN is not a date, a repeat or a run (Phase 24: everyone picks their own)', () => {
    for (const pin of ['12345678', '25121999', '77777777', '12121212']) {
      expect(newPinProblem(pin, pin, '000000'), pin).toBe('Pick a random 8-number PIN, not a date, a repeat or a run.')
    }
  })
})

describe('only a GM manages managers (Karlos, 21 Nov 2026)', () => {
  const state = { staff: STAFF, tasks: [] }
  const NOT_YOURS = 'Only a general manager can change or appoint managers.'
  const tracy = who('tracy')
  const rj = who('rj')
  const kim = { ...tracy, id: 'kim', name: 'Kim' }
  const sam = { ...rj, id: 'sam', name: 'Sam' }
  const withKim = { staff: [...STAFF, kim], tasks: [] }

  it('a manager changes sales and groomers, never another manager or a GM', () => {
    expect(staffChangeProblem(tracy, who('rosie'), { role: 'groomer', active: false }, state)).toBeNull()
    expect(staffChangeProblem(tracy, kim, { role: 'manager', active: false }, withKim)).toBe(NOT_YOURS)
    expect(staffChangeProblem(tracy, kim, { role: 'sales', active: true }, withKim)).toBe(NOT_YOURS)
    expect(staffChangeProblem(tracy, rj, { role: 'gm', active: true }, state)).toBe(NOT_YOURS)
  })

  it('a manager cannot make anyone a manager or a GM', () => {
    expect(staffChangeProblem(tracy, who('rosie'), { role: 'manager', active: true }, state)).toBe(NOT_YOURS)
    expect(staffChangeProblem(tracy, null, { role: 'manager', active: true }, state)).toBe(NOT_YOURS)
    expect(staffChangeProblem(tracy, who('rosie'), { role: 'gm', active: true }, state)).toBe(NOT_YOURS)
    expect(staffChangeProblem(tracy, null, { role: 'gm', active: true }, state)).toBe(NOT_YOURS)
  })

  it('a manager can still rename themselves', () => {
    expect(staffChangeProblem(tracy, tracy, { role: 'manager', active: true }, state)).toBeNull()
  })

  it('a GM manages everyone, other GMs too', () => {
    expect(staffChangeProblem(rj, tracy, { role: 'sales', active: true }, state)).toBeNull()
    expect(staffChangeProblem(rj, who('rosie'), { role: 'manager', active: true }, state)).toBeNull()
    expect(staffChangeProblem(rj, null, { role: 'gm', active: true }, state)).toBeNull()
    expect(staffChangeProblem(rj, sam, { role: 'gm', active: false }, { staff: [...STAFF, sam], tasks: [] })).toBeNull()
  })

  it("only a GM resets a manager's PIN; nobody resets a turned-off login's (public.clear_pin's words)", () => {
    const MANAGER_PIN = "Only a general manager can reset a manager's PIN."
    expect(pinResetProblem(tracy, rj)).toBe(MANAGER_PIN)
    expect(pinResetProblem(tracy, kim)).toBe(MANAGER_PIN)
    expect(pinResetProblem(tracy, tracy)).toBe('Use Change PIN on your Profile.')
    expect(pinResetProblem(tracy, who('rosie'))).toBeNull()
    expect(pinResetProblem(rj, tracy)).toBeNull()
    expect(pinResetProblem(rj, sam)).toBeNull()
    expect(pinResetProblem(who('rosie'), who('tama'))).toBe('You are not allowed to do that.')
    expect(pinResetProblem(rj, { ...who('jean'), active: false })).toBe('Only an active login can have its PIN reset.')
  })

  it("only a GM gives a manager a temporary password; never yourself or a turned-off login (public.make_temp_password's words)", () => {
    expect(tempPasswordProblem(tracy, rj)).toBe('Only a general manager can give a manager a temporary password.')
    expect(tempPasswordProblem(tracy, tracy)).toBe('Use Change password on your Profile.')
    expect(tempPasswordProblem(tracy, who('rosie'))).toBeNull()
    expect(tempPasswordProblem(rj, tracy)).toBeNull()
    expect(tempPasswordProblem(who('rosie'), who('tama'))).toBe('You are not allowed to do that.')
    expect(tempPasswordProblem(rj, { ...who('jean'), active: false })).toBe('Only an active login can get a temporary password.')
    expect(tempPasswordProblem(rj, ADMIN)).toBe('This login is managed by KP Enterprise.')
    expect(tempPasswordProblem(ADMIN, rj)).toBeNull()
  })

  it("only a GM unlocks a manager's sign-in; never your own, the admin's or a turned-off login's (public.unlock_sign_in's words)", () => {
    expect(unlockProblem(tracy, rj)).toBe("Only a general manager can unlock a manager's sign-in.")
    expect(unlockProblem(tracy, tracy)).toBe('Ask someone else to unlock your sign-in.')
    expect(unlockProblem(tracy, who('rosie'))).toBeNull()
    expect(unlockProblem(rj, tracy)).toBeNull()
    expect(unlockProblem(who('rosie'), who('tama'))).toBe('You are not allowed to do that.')
    expect(unlockProblem(rj, { ...who('jean'), active: false })).toBe('Only an active login can be unlocked.')
    expect(unlockProblem(rj, ADMIN)).toBe('This login is managed by KP Enterprise.')
  })

  it('who the Staff page offers to change, and which roles', () => {
    expect([canActOn(tracy, who('rosie')), canActOn(tracy, eyad), canActOn(tracy, tracy)]).toEqual([true, true, true])
    expect([canActOn(tracy, kim), canActOn(tracy, rj), canActOn(who('rosie'), who('tama'))]).toEqual([false, false, false])
    expect(canActOn(rj, sam)).toBe(true)
    expect(rolesToGive(tracy)).toEqual(['groomer', 'mechanic', 'sales', 'team_manager'])
    expect(rolesToGive(tracy, 'manager')).toEqual(['groomer', 'mechanic', 'sales', 'team_manager', 'manager'])
    expect(rolesToGive(rj)).toEqual(['groomer', 'mechanic', 'sales', 'team_manager', 'manager', 'gm'])
  })
})

describe('the KP admin login (Phase 13)', () => {
  const state = { staff: [...STAFF, ADMIN], tasks: [] }
  const tracy = who('tracy')
  const rj = who('rj')
  const other = { ...ADMIN, id: 'kp2', name: 'Eyad' }
  const KP = 'This login is managed by KP Enterprise.'
  const change = (role: Role, active = true) => ({ role, active })
  const everyone = [rj, tracy, who('rosie'), eyad]

  it('can do everything any role can', () => {
    for (const action of ['createTask', 'startTask', 'claimTask', 'finishTask', 'editCars', 'viewReports', 'reprioritise', 'setShift'] as const)
      expect(can(ADMIN, action)).toBe(true)
    for (const rule of [canRelease, canExportHistory, canManageStaff, canEditYards, canResetDemo, canSeeSignInChanges]) expect(rule(ADMIN)).toBe(true)
    expect(canEdit(ADMIN, makeTask({ createdBy: 'rosie' }))).toBe(true)
    expect(canCancel(ADMIN, makeTask({ createdBy: 'rosie', status: 'in_progress' }))).toBe(true)
  })

  it('Reset demo data is for RJ and the admin only', () => {
    expect(canResetDemo(rj)).toBe(true)
    for (const id of ['tracy', 'rosie', 'eyad']) expect(canResetDemo(who(id))).toBe(false)
  })

  it('ranks above the general manager and acts on every other login', () => {
    expect(rankForRole('admin')).toBe(4)
    for (const person of everyone) expect(canActOn(ADMIN, person)).toBe(true)
    expect(rolesToGive(ADMIN)).toEqual(['groomer', 'mechanic', 'sales', 'team_manager', 'manager', 'gm'])
    expect(staffChangeProblem(ADMIN, tracy, change('sales', false), state)).toBeNull()
    expect(staffChangeProblem(ADMIN, null, change('gm'), state)).toBeNull()
    expect(pinResetProblem(ADMIN, rj)).toBeNull()
  })

  it('nobody acts on an admin, not a GM, not another admin, not the admin itself', () => {
    for (const me of [rj, tracy, other, ADMIN]) expect(canActOn(me, ADMIN)).toBe(false)
    expect(staffChangeProblem(rj, ADMIN, change('admin', false), state)).toBe(KP)
    expect(staffChangeProblem(other, ADMIN, change('gm'), state)).toBe(KP)
    expect(staffChangeProblem(ADMIN, ADMIN, change('admin'), state)).toBe(KP)
    expect(pinResetProblem(rj, ADMIN)).toBe(KP)
    expect(pinResetProblem(other, ADMIN)).toBe(KP)
    expect(pinResetProblem(ADMIN, ADMIN)).toBe('Use Change PIN on your Profile.')
    expect(ownWorkEmailProblem(ADMIN, ADMIN.id)).toBe(KP)
    // Someone who can't manage staff still hears the usual words.
    expect(staffChangeProblem(who('rosie'), ADMIN, change('admin'), state)).toBe('You are not allowed to do that.')
  })

  it('nobody can make an admin from the app', () => {
    for (const me of [rj, ADMIN]) {
      expect(rolesToGive(me)).not.toContain('admin')
      expect(rolesToGive(me, 'admin')).not.toContain('admin')
      expect(staffChangeProblem(me, null, change('admin'), state)).toBe(KP)
      expect(staffChangeProblem(me, who('rosie'), change('admin'), state)).toBe(KP)
    }
  })

  it('is hidden from every list unless the one looking is an admin', () => {
    const staff = [...STAFF, ADMIN]
    expect(isAdmin(ADMIN)).toBe(true)
    expect(isAdmin(rj)).toBe(false)
    for (const viewer of [rj, tracy, eyad, null, undefined]) expect(visibleStaff(staff, viewer)).toEqual(STAFF)
    expect(visibleStaff(staff, ADMIN)).toEqual(staff)
  })

  it('shows its name as Karlos (KP) to the admin only; everyone else sees Office (Phase 26)', () => {
    expect(displayName(ADMIN, ADMIN)).toBe('Karlos (KP)')
    for (const viewer of [rj, tracy, eyad, who('rosie'), null, undefined]) expect(displayName(ADMIN, viewer)).toBe('Office')
    for (const viewer of [rj, eyad, ADMIN, null]) expect(displayName(rj, viewer)).toBe('RJ')
  })

  it('staffName: names as the viewer sees them, the fallback for nobody', () => {
    const staff = [...STAFF, ADMIN]
    expect(staffName(staff, 'karlos', 'Someone', ADMIN)).toBe('Karlos (KP)')
    expect(staffName(staff, 'karlos', 'Someone', rj)).toBe('Office')
    expect(staffName(staff, 'eyad', 'Someone', rj)).toBe('Eyad')
    expect(staffName(staff, 'gone', 'Someone', eyad)).toBe('Someone')
    expect(staffName(staff, null, 'Any groomer', eyad)).toBe('Any groomer')
  })

  it("seenBy: the admin's own actions are for the admin only, as task_log's read rule (Phase 26)", () => {
    const staff = [...STAFF, ADMIN]
    const log = [{ staffId: 'eyad' }, { staffId: 'karlos' }, { staffId: 'rj' }]
    for (const viewer of [rj, tracy, eyad, who('rosie'), null]) expect(seenBy(log, staff, viewer)).toEqual([{ staffId: 'eyad' }, { staffId: 'rj' }])
    expect(seenBy(log, staff, ADMIN)).toBe(log)
    const plain = [{ staffId: 'eyad' }]
    expect(seenBy(plain, staff, eyad)).toBe(plain)
  })
})

describe('newPasswordProblem (Phase 27: Change password and the first-time step)', () => {
  it('needs the two boxes to match, then the shared password rules', () => {
    expect(newPasswordProblem('kowhai-tide-41', 'kowhai-tide-42', { email: null })).toBe("The new passwords don't match.")
    expect(newPasswordProblem('short', 'short', { email: null })).toBe(PASSWORD_WORDS.short)
    expect(newPasswordProblem('jo@example.com', 'jo@example.com', { email: 'jo@example.com' })).toBe(PASSWORD_WORDS.email)
    expect(newPasswordProblem('kowhai-tide-41', 'kowhai-tide-41', { email: 'jo@example.com' })).toBeNull()
  })

  it("refuses the first-time password itself (it is fruit and numbers, so the shape rule says so first)", () => {
    expect(newPasswordProblem('feijoa0427', 'feijoa0427', { email: null, temporary: 'feijoa0427' })).toBe(PASSWORD_WORDS.temp)
  })
})

describe('who sets the Sold and Unavailable flags (Phase 35)', () => {
  it('sales and every manager role do, a groomer or mechanic does not', () => {
    for (const role of ['sales', 'team_manager', 'manager', 'gm', 'admin'] as const) expect(canSetCarFlag({ role })).toBe(true)
    expect(canSetCarFlag({ role: 'groomer' })).toBe(false)
    expect(canSetCarFlag(kiz)).toBe(false)
    expect(canSetCarFlag(eyad)).toBe(false)
    for (const person of office) expect(canSetCarFlag(person)).toBe(true)
  })
})
