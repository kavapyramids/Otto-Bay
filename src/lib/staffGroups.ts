import type { Role, Staff, Team } from '../domain/types.ts'
import { ROLE_NAME } from './status.ts'

/** Phase 34: the Staff page's headings, in the order they show. Empty ones are left out. */
export const TEAM_TITLE: Record<Team, string> = { used_cars: 'Used cars', new_cars: 'New cars', service: 'Service team', groomers: 'Groomers' }
/** The teams a role can be put in, as the database allows: a team manager leads new or used cars; sales people may also have none yet. */
export const teamChoices = (role: Role): Team[] => (role === 'team_manager' ? ['new_cars', 'used_cars'] : ['new_cars', 'used_cars', 'service'])
export type GroupKey = 'used_cars' | 'new_cars' | 'service' | 'groomers' | 'none' | 'managers'
const GROUPS: { key: GroupKey; title: string }[] = [
  { key: 'used_cars', title: TEAM_TITLE.used_cars },
  { key: 'new_cars', title: TEAM_TITLE.new_cars },
  { key: 'service', title: TEAM_TITLE.service },
  { key: 'groomers', title: TEAM_TITLE.groomers },
  { key: 'none', title: 'No team yet' },
  { key: 'managers', title: 'Managers' },
]

const groupOf = (p: Staff): GroupKey =>
  p.role === 'groomer' ? 'groomers' : p.role === 'manager' || p.role === 'gm' || p.role === 'admin' ? 'managers' : p.team === 'new_cars' || p.team === 'used_cars' || p.team === 'service' ? p.team : 'none'

/** Splits people (already in the order wanted) under the headings above. */
export const staffGroups = (people: Staff[]): { key: GroupKey; title: string; people: Staff[] }[] =>
  GROUPS.map((g) => ({ ...g, people: people.filter((p) => groupOf(p) === g.key) })).filter((g) => g.people.length > 0)

/** What the row calls someone: team managers by their team, the service team's sales people "Service", everyone else by role. */
export function roleLabel(p: Staff): string {
  if (p.role === 'team_manager') return p.team === 'used_cars' ? 'Used-car manager' : p.team === 'new_cars' ? 'New-car manager' : ROLE_NAME.team_manager
  return p.role === 'sales' && p.team === 'service' ? 'Service' : ROLE_NAME[p.role]
}
