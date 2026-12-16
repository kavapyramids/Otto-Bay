import { isNewPin, isWeakPin, PIN_LENGTH, WEAK_PIN, WORK_EMAIL } from '../../supabase/functions/_shared/guard.ts'
import { passwordProblem } from '../../supabase/functions/_shared/password.ts'
import { MECHANIC_IN_SERVICE, SERVICE_IS_MECHANICS } from '../../supabase/functions/manage-staff/logic.ts'
import type { JobTeam, Role, Staff, Task, Team } from './types.ts'

/**
 * Who can do what (plan section 4). The demo store checks these; the Supabase version (Phase 3)
 * enforces the same rules again in the database.
 */
export type Action = 'createTask' | 'startTask' | 'claimTask' | 'finishTask' | 'editCars' | 'viewReports' | 'reprioritise' | 'setShift'

/** KP Enterprise's own login (Phase 13): it can do what every role can, and nobody can change it from the app. */
export const isAdmin = (staff: Pick<Staff, 'role'>): boolean => staff.role === 'admin'

/** Refused for any change, PIN reset or work email aimed at an admin. Same words as the database. */
const ADMIN_PROBLEM = 'This login is managed by KP Enterprise.'

/**
 * The people a list shows to `viewer` (null when nobody is signed in): an admin is hidden from everyone but an admin.
 * Groomer columns, the "For" picker and the by-groomer report leave an admin out for everyone, through their role check.
 */
export const visibleStaff = (staff: Staff[], viewer: Pick<Staff, 'role'> | null | undefined): Staff[] =>
  viewer && isAdmin(viewer) ? staff : staff.filter((s) => !isAdmin(s))

/** What staff see wherever something the admin login did is still shown (Phase 26: they only see people on site). */
export const OFFICE = 'Office'

type Viewer = Pick<Staff, 'role'> | null | undefined

/**
 * A person's name as `viewer` (the signed-in person) sees it. The admin's is "Karlos (KP)" to the admin only and
 * "Office" to everyone else (Karlos, Phase 26); the same rule as car_notes_for and claim_task in the database.
 */
export const displayName = (person: Pick<Staff, 'name' | 'role'>, viewer: Viewer): string =>
  !isAdmin(person) ? person.name : viewer && isAdmin(viewer) ? `${person.name} (KP)` : OFFICE

/** "Eyad's" (as in "Eyad's on it"), but "Karlos (KP) is" after a name ending in ")", which only the admin's does. */
export const nameIs = (name: string): string => (name.endsWith(')') ? `${name} is` : `${name}'s`)

/** displayName of the person with this id as `viewer` sees it, or `fallback` ("Someone", "Any groomer") when there's nobody. */
export function staffName(staff: Staff[], id: string | null, fallback: string, viewer: Viewer): string {
  const person = staff.find((s) => s.id === id)
  return person ? displayName(person, viewer) : fallback
}

/**
 * The log rows `viewer` may see: what an admin login did is for an admin only (Phase 26), the same as the database's
 * "admin actions for admin" rule on task_log. The same array back when nothing is hidden.
 */
export function seenBy<T extends { staffId: string }>(entries: T[], staff: Staff[], viewer: Viewer): T[] {
  if (viewer && isAdmin(viewer)) return entries
  const admins = new Set(staff.filter(isAdmin).map((s) => s.id))
  return entries.some((e) => admins.has(e.staffId)) ? entries.filter((e) => !admins.has(e.staffId)) : entries
}

/** A job someone has begun (Phase 38): in progress, or paused by its person. */
export const isStarted = (task: Pick<Task, 'status' | 'pausedAt'>): boolean => task.status === 'in_progress' || (task.status === 'queued' && !!task.pausedAt)

const isBoss = (staff: Staff) => staff.role === 'manager' || staff.role === 'gm' || isAdmin(staff)

/** Groomers and mechanics (owner, 16 Dec 2026): the people who do jobs, at the same permission level. */
export const isWorker = (staff: Pick<Staff, 'role'>): boolean => staff.role === 'groomer' || staff.role === 'mechanic'

/**
 * Who works jobs (start, claim, finish, their own one-job lock, shift status and photos): groomers, mechanics and the
 * admin. Same rule as private.works_any.
 */
export const worksJobs = (staff: Pick<Staff, 'role'>): boolean => isWorker(staff) || isAdmin(staff)

/** The role that works a queue: groomers the groomers', mechanics the mechanics' (team service). */
export const workerRole = (team: JobTeam): Role => (team === 'service' ? 'mechanic' : 'groomer')

/** Who takes a job in that queue: its workers, and the admin both. Same as private.works_team. */
export const worksTeam = (staff: Pick<Staff, 'role'>, team: JobTeam): boolean => isAdmin(staff) || staff.role === workerRole(team)

export function can(staff: Staff, action: Action): boolean {
  if (isAdmin(staff)) return true
  if (action === 'viewReports' || action === 'reprioritise') return isBoss(staff)
  // Every role adds, moves and removes cars: "a salesperson should be able to add or move a car, just like the groomers" (Karlos, 8 Dec 2026).
  if (action === 'editCars') return true
  // Groomers and mechanics don't send jobs (create_task refuses them).
  return action === 'createTask' ? !isWorker(staff) : worksJobs(staff)
}

/** RJ's "Reset demo data", and the admin's. The demo build only: a Supabase board has no reset (Phase 24). */
export const canResetDemo = (staff: Staff): boolean => staff.role === 'gm' || isAdmin(staff)

/** Tracy and RJ put an In progress job back in the queue or give it to another groomer (Phase 8). Same rule as release_task. */
export const canRelease = (staff: Staff): boolean => isBoss(staff)

/** Can't finish (Phase 38): the person on a started job hands it over; a branch manager, GM or the admin hands over anyone's. Same rule as hand_over. */
export const canHandOver = (staff: Staff, task: Task): boolean => isStarted(task) && (task.assignedTo === staff.id || isBoss(staff))

/**
 * Every staff role changes yard layouts, sales included: "everyone should be able to edit the yard" (Karlos, 8 Dec 2026). Same rule as
 * save_yard_layout. Adding and moving cars, can(me, 'editCars'), is open to every role too.
 */
export const canEditYards = (_staff: Staff): boolean => true

/**
 * Sign-in changes on History: RJ (general manager) and the admin only, not a branch manager (Karlos, 4 Dec 2026). The
 * database's "sign-in changes for gm and admin" rule on task_log keeps those rows from everyone else too.
 */
export const canSeeSignInChanges = (staff: Pick<Staff, 'role'>): boolean => staff.role === 'gm' || isAdmin(staff)

/** Only Tracy and RJ download the History CSV. */
export const canExportHistory = (staff: Staff): boolean => isBoss(staff)

/** The person who asked, Tracy or RJ can change a task while it's still queued. Same rule as update_task in the database. */
export function canEdit(staff: Staff, task: Task): boolean {
  return task.status === 'queued' && (task.createdBy === staff.id || isBoss(staff))
}

/**
 * Sold and Unavailable are set by sales and the manager roles only, never a groomer (Phase 35). Same rule as set_car_flag in the
 * database. Marking a sold car picked up is open to everyone (mark_picked_up), so it has no rule here.
 */
export const canSetCarFlag = (staff: Pick<Staff, 'role'>): boolean => !isWorker(staff)

/** Already groomed (Phase 38): department managers and up, never sales, groomers or mechanics. Same rule as mark_already_groomed. */
export const canMarkGroomed = (staff: Staff): boolean => isBoss(staff) || staff.role === 'team_manager'

/** Anyone can cancel their own queued task that nobody has started (a paused one is under way); Tracy (manager) and RJ (GM) can cancel any unfinished task. */
export function canCancel(staff: Staff, task: Task): boolean {
  if (isBoss(staff)) return task.status === 'queued' || task.status === 'in_progress'
  return task.createdBy === staff.id && task.status === 'queued' && !task.pausedAt
}

/** Tracy (manager), RJ (GM) and the admin reach the Staff page; so does a team manager (Phase 34), for their own team only. */
export const canManageStaff = (staff: Staff): boolean => isBoss(staff) || staff.role === 'team_manager'

/** The words when a department manager acts on someone outside their own department (or themselves). Same as the database. */
export const OWN_TEAM_PROBLEM = 'You can only change people in your own department.'

/**
 * Who may act on whom (Phase 34): the same answer as private.manages in the database. Nobody manages the admin; the GM and
 * the admin manage everyone else; a branch manager manages groomers, mechanics, sales people and team managers; a
 * department manager (role team_manager) manages the people in their own department (Phase 36: groomers and sales people
 * in New cars and Used cars, mechanics in Service), never themselves. Anyone else manages nobody.
 */
export function manages(me: Staff, target: Staff): boolean {
  if (target.role === 'admin') return false
  if (me.role === 'gm' || me.role === 'admin') return true
  if (me.role === 'manager') return isWorker(target) || target.role === 'sales' || target.role === 'team_manager'
  if (me.role === 'team_manager') return (target.role === 'sales' || isWorker(target)) && me.team != null && target.team === me.team && target.id !== me.id
  return false
}

const RANK: Record<Role, number> = { admin: 4, gm: 3, manager: 2, team_manager: 1, sales: 1, groomer: 0, mechanic: 0 }

/** 4 admin, 3 GM, 2 manager, 1 team manager and sales, 0 groomer and mechanic. Same as private.rank_for in the database. */
export const rankForRole = (role: Role): number => RANK[role]

/**
 * Only a GM manages managers (Karlos, 21 Nov 2026): a manager acts on sales and groomers only, never on another
 * manager or a GM, and gives only those roles. A GM acts on everyone but an admin; the admin (rank 4) acts on every
 * other login. Nobody outranks an admin, so nobody acts on one or gives the role. Same as private.outranks in the database.
 */
const outranks = (me: Staff, role: Role): boolean => role !== 'admin' && (me.role === 'gm' || rankForRole(role) < rankForRole(me.role))

/**
 * Whether the Staff page offers `me` the buttons for `target`: themselves (a GM, branch manager or admin; a team manager's
 * own details are on Profile), or someone they manage. Never an admin, not even itself.
 */
export const canActOn = (me: Staff, target: Staff): boolean =>
  canManageStaff(me) && !isAdmin(target) && (target.id === me.id ? isBoss(me) : manages(me, target))

/**
 * The roles `me` can give, lowest first, plus the role the person already has (keeping it is no change). Never admin. A
 * department manager gives no role change, but adds the roles their department holds (Phase 36): mechanics into Service,
 * groomers and sales people into New cars and Used cars.
 */
export function rolesToGive(me: Staff, current?: Role): Role[] {
  const adds = me.role === 'team_manager' && current === undefined
  const held = (r: Role) => (me.team === 'service' ? r === 'mechanic' : r === 'groomer' || r === 'sales')
  return (['groomer', 'mechanic', 'sales', 'team_manager', 'manager', 'gm'] as const).filter(
    (r) => (isBoss(me) && outranks(me, r)) || r === current || (adds && held(r)),
  )
}

/** The roles that have a department (Phase 36): groomers, mechanics, sales people and department managers. */
const hasDepartment = (role: Role): boolean => isWorker({ role }) || role === 'sales' || role === 'team_manager'

/** The departments a role can be in (Phase 36): a mechanic only Service; groomers and sales people New cars or Used cars. */
export function departmentsFor(role: Role): Team[] {
  if (role === 'mechanic') return ['service']
  if (role === 'groomer' || role === 'sales') return ['new_cars', 'used_cars']
  return role === 'team_manager' ? ['new_cars', 'used_cars', 'service'] : []
}


/**
 * Same words as private.check_team in the database (Phase 36): there is no Groomers department; a department manager needs
 * one of the three; a mechanic is always in Service, which no groomer or sales person is; groomers and sales people have
 * one or none; nobody else has one.
 */
export function teamProblem(role: Role, team: Team | null | undefined): string | null {
  const t = team ?? null
  if (t === 'groomers') return 'There is no Groomers department any more. Pick New cars, Used cars or Service.'
  if (role === 'team_manager' && t === null) return 'A department manager needs a department: New cars, Used cars or Service.'
  if (role === 'mechanic' && t !== 'service') return MECHANIC_IN_SERVICE
  if (t === 'service' && (role === 'groomer' || role === 'sales')) return SERVICE_IS_MECHANICS
  return t !== null && !hasDepartment(role) ? "That department doesn't fit their role." : null
}

/**
 * The department a person has after a role change, as public.update_staff sets it: a mechanic goes into Service, a groomer
 * or sales person keeps theirs unless it was Service, a department manager keeps theirs.
 */
export function teamAfterRoleChange(person: Pick<Staff, 'team'>, role: Role): Team | null {
  const team = person.team === 'groomers' ? null : (person.team ?? null)
  if (role === 'mechanic') return 'service'
  if (role === 'team_manager') return team
  return (role === 'groomer' || role === 'sales') && team !== 'service' ? team : null
}

/** The department someone is added into (public.add_staff): a mechanic into Service when none is picked. */
export const addedTeam = (role: Role, team: Team | null | undefined): Team | null => (role === 'mechanic' ? (team ?? 'service') : (team ?? null))

/** A department manager adds people into their own department only (public.add_staff, Phase 36). */
export const addDepartmentProblem = (me: Staff, team: Team | null | undefined, role?: Role): string | null =>
  me.role === 'team_manager' && (role ? addedTeam(role, team) : (team ?? null)) !== me.team ? 'You can only add people to your own department.' : null

/**
 * Putting someone in a team (public.set_staff_team): the branch manager, GM or admin only, with the Staff page's usual checks,
 * then the role must have a team to choose and the team must fit it.
 */
export function setTeamProblem(me: Staff, target: Staff, team: Team | null, state: { staff: Staff[]; tasks: Task[] }): string | null {
  if (me.role !== 'manager' && me.role !== 'gm' && me.role !== 'admin') return 'You are not allowed to do that.'
  const rule = staffChangeProblem(me, target, target, state)
  if (rule) return rule
  if (!hasDepartment(target.role)) return 'Only groomers, sales people, mechanics and department managers have a department.'
  // Which queue someone works comes from their role alone, so a move never waits for a job in progress.
  return teamProblem(target.role, team)
}

/**
 * Why a staff change isn't allowed, or null. `target` is null for someone new; `change` is their role and
 * active after the change. Same rules and words as private.check_staff_change in the database.
 */
export function staffChangeProblem(
  me: Staff,
  target: Staff | null,
  change: { role: Role; active: boolean },
  state: { staff: Staff[]; tasks: Task[] },
): string | null {
  const wasActiveGm = target !== null && target.active && target.role === 'gm'
  const wasActiveWorker = target !== null && target.active && worksJobs(target)
  const others = state.staff.filter((s) => s.active && s.id !== target?.id)
  if (!canManageStaff(me)) return 'You are not allowed to do that.'
  if ((target && isAdmin(target)) || isAdmin(change)) return ADMIN_PROBLEM
  if (me.role === 'team_manager') {
    // Phase 36: adds a groomer, sales person or mechanic (into their own department and only the roles it holds, which
    // addStaff checks) and looks after their own department's people, turning off and on included; never a role change.
    if (target ? change.role !== target.role : !isWorker(change) && change.role !== 'sales') return 'You are not allowed to do that.'
    if (target && !manages(me, target)) return OWN_TEAM_PROBLEM
  }
  if ((target && target.id !== me.id && !manages(me, target)) || (me.role !== 'team_manager' && change.role !== target?.role && !outranks(me, change.role)))
    return 'Only a general manager can change or appoint managers.'
  if (target?.id === me.id && !change.active) return "You can't turn off your own login."
  if (wasActiveGm && (change.role !== 'gm' || !change.active) && !others.some((s) => s.role === 'gm'))
    return 'There must always be at least one active general manager.'
  const busy = state.tasks.some((t) => isStarted(t) && t.assignedTo === target?.id)
  if (wasActiveWorker && (change.role !== target.role || !change.active) && busy)
    return `${target.name} has a job in progress. Try again once it's finished.`
  return null
}

/** Reset PIN on the Staff page (Phase 27): the rules and words of public.clear_pin, so only for people you outrank. */
export function pinResetProblem(me: Staff, target: Staff | undefined): string | null {
  return credentialProblem(me, target, {
    own: 'Use Change PIN on your Profile.',
    inactive: 'Only an active login can have its PIN reset.',
    rank: "Only a general manager can reset a manager's PIN.",
  })
}

/** Make temporary password on the Staff page (Phase 27): the rules and words of public.make_temp_password. */
export function tempPasswordProblem(me: Staff, target: Staff | undefined): string | null {
  return credentialProblem(me, target, {
    own: 'Use Change password on your Profile.',
    inactive: 'Only an active login can get a temporary password.',
    rank: 'Only a general manager can give a manager a temporary password.',
  })
}

/**
 * Reset password on the Staff page (Phase 34): the rules and words of public.remove_password for the person; the
 * database also needs their work email and a password of their own.
 */
export function passwordResetProblem(me: Staff, target: Staff | undefined): string | null {
  return credentialProblem(me, target, {
    own: 'Use Change password on your Profile.',
    inactive: 'Only an active login can have its password reset.',
    rank: "Only a general manager can reset a manager's password.",
  })
}

/** Unlock sign-in on the Staff page (Phase 27 fix): the rules and words of public.unlock_sign_in. */
export function unlockProblem(me: Staff, target: Staff | undefined): string | null {
  return credentialProblem(me, target, {
    own: 'Ask someone else to unlock your sign-in.',
    inactive: 'Only an active login can be unlocked.',
    rank: "Only a general manager can unlock a manager's sign-in.",
  })
}

/** Reset PIN and Make temporary password share their rules (public.clear_pin, public.make_temp_password); only the words differ. */
function credentialProblem(me: Staff, target: Staff | undefined, words: { own: string; inactive: string; rank: string }): string | null {
  if (!canManageStaff(me)) return 'You are not allowed to do that.'
  // Your own PIN or password changes on Profile, which asks for the one you have: an unlocked screen isn't enough.
  if (target?.id === me.id) return words.own
  if (!target?.active) return words.inactive
  if (isAdmin(target)) return ADMIN_PROBLEM
  if (!manages(me, target)) return me.role === 'team_manager' ? OWN_TEAM_PROBLEM : words.rank
  return null
}

/**
 * The same rule as private.clean_name in the database, which is a little stricter (it misses the newest Unicode letters
 * and allows only the common combining accents), so a name the database accepts always passes here.
 */
export function staffNameProblem(name: string): string | null {
  const v = name.trim()
  if (v.length < 1 || v.length > 30) return 'A name needs 1 to 30 characters.'
  // The admin's jobs show "<name> (KP)", so nobody else can pass as KP: after NFKC only letters, marks, spaces,
  // hyphens and apostrophes, so no bracket or look-alike gets through.
  const nfkc = v.normalize('NFKC')
  if (!/^[\p{L}\p{M} '’-]+$/u.test(nfkc)) return 'Names can only have letters, spaces, hyphens and apostrophes.'
  // Staff see the admin as Office (Phase 26), so nobody else is: in any case, and with spaces, hyphens and apostrophes out.
  return nfkc.toLowerCase().replace(/[ '’-]/g, '') === 'office' ? OFFICE_NAME_PROBLEM : null
}

/** Same words as private.clean_name in the database. */
export const OFFICE_NAME_PROBLEM = 'Office is the name staff see for KP Enterprise. Pick another name.'

/**
 * A work email (Phase 10): blank clears it, otherwise a basic "name@place.nz" shape, at most 254 characters.
 * Same check as private.clean_work_email in the database, which also stores it trimmed and lower-case. The shape is the
 * functions' own WORK_EMAIL, so the app and the Edge Functions can't drift apart.
 */
export function workEmailProblem(email: string): string | null {
  const v = email.trim()
  return v === '' || (v.length <= 254 && WORK_EMAIL.test(v)) ? null : "That doesn't look like an email address."
}

/**
 * Same as the database (Phase 34): nobody sets their own work email on the Staff page; everyone changes it on Profile,
 * with a code sent to the new address. The admin has no work email at all. An admin as someone else's target is
 * refused by staffChangeProblem.
 */
export const OWN_EMAIL_PROBLEM = 'Change your own work email on your Profile.'
export function ownWorkEmailProblem(me: Staff, targetId: string): string | null {
  if (me.id !== targetId) return null
  return isAdmin(me) ? ADMIN_PROBLEM : OWN_EMAIL_PROBLEM
}

/**
 * A new PIN (Set a PIN, Change PIN): exactly PIN_LENGTH (8) digits, typed the same twice, not the PIN they have
 * now, and not a date, a repeat or a run. The functions check it again.
 */
export function newPinProblem(newPin: string, again: string, oldPin: string): string | null {
  if (!isNewPin(newPin)) return `A PIN is ${PIN_LENGTH} numbers.`
  if (newPin !== again) return "The new PINs don't match."
  if (newPin === oldPin) return "That's your PIN now. Choose a different one."
  if (isWeakPin(newPin)) return WEAK_PIN
  return null
}

/**
 * A new password typed twice (Change password, the first-time step): the boxes must match, then the server's own rules
 * (passwordProblem), so most refusals show before anything is sent. `temporary`: the first-time password being replaced.
 */
export function newPasswordProblem(password: string, again: string, who: { email: string | null; temporary?: string }): string | null {
  if (password !== again) return "The new passwords don't match."
  return passwordProblem(password, who)
}
