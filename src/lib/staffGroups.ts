import { departmentsFor } from '../domain/permissions.ts'
import { DEPARTMENT_NAME } from '../domain/departments.ts'
import type { Role, Staff, Team } from '../domain/types.ts'
import { ROLE_NAME } from './status.ts'

/** The Staff page's headings (Phase 36: a department is New cars, Used cars or Service). */
export const TEAM_TITLE: Record<Team, string> = DEPARTMENT_NAME
/** The departments anyone with one can be in; groomers and sales people may also have none yet. A department manager needs one. */
/** The departments a role can be picked into (owner, 16 Dec 2026): a mechanic only Service, groomers and sales people New cars or Used cars. */
export const teamChoices = (role: Role): Team[] => departmentsFor(role)
export type GroupKey = 'used_cars' | 'new_cars' | 'service' | 'none' | 'managers'
const GROUPS: { key: GroupKey; title: string }[] = [
  { key: 'used_cars', title: TEAM_TITLE.used_cars },
  { key: 'new_cars', title: TEAM_TITLE.new_cars },
  { key: 'service', title: TEAM_TITLE.service },
  { key: 'none', title: 'No department yet' },
  { key: 'managers', title: 'Managers' },
]

/** Branch and general managers and the admin have no department; everyone else sits under theirs (groomers too), or under "No department yet". */
const groupOf = (p: Staff): GroupKey =>
  p.role === 'manager' || p.role === 'gm' || p.role === 'admin' ? 'managers' : p.team === 'new_cars' || p.team === 'used_cars' || p.team === 'service' ? p.team : 'none'

/** Splits people (already in the order wanted) under the headings above. */
export const staffGroups = (people: Staff[]): { key: GroupKey; title: string; people: Staff[] }[] =>
  GROUPS.map((g) => ({ ...g, people: people.filter((p) => groupOf(p) === g.key) })).filter((g) => g.people.length > 0)

/** What the row calls someone: their role. The heading above says the department. */
export const roleLabel = (p: Staff): string => ROLE_NAME[p.role]
