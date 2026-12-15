import { describe, expect, it } from 'vitest'
import type { Role, Staff, Team } from '../domain/types.ts'
import { roleLabel, staffGroups } from './staffGroups.ts'

const p = (id: string, role: Role, team: Team | null = null): Staff => ({ id, name: id, role, rank: 0, shiftStatus: 'on_shift', active: true, team })

describe('staffGroups', () => {
  const everyone = [p('tracy', 'manager'), p('rj', 'gm'), p('mia', 'team_manager', 'used_cars'), p('rosie', 'sales', 'used_cars'), p('martin', 'sales', 'new_cars'), p('kiz', 'sales', 'service'), p('tama', 'sales'), p('eyad', 'groomer', 'groomers')]
  it('puts people under their team, in the set order, with managers last', () => {
    expect(staffGroups(everyone).map((g) => [g.title, g.people.map((x) => x.id)])).toEqual([
      ['Used cars', ['mia', 'rosie']],
      ['New cars', ['martin']],
      ['Service team', ['kiz']],
      ['Groomers', ['eyad']],
      ['No team yet', ['tama']],
      ['Managers', ['tracy', 'rj']],
    ])
  })
  it('hides empty groups', () => {
    expect(staffGroups([p('eyad', 'groomer', 'groomers')]).map((g) => g.title)).toEqual(['Groomers'])
  })
  it('names team managers by team and the service team "Service"', () => {
    expect([roleLabel(p('a', 'team_manager', 'used_cars')), roleLabel(p('b', 'team_manager', 'new_cars')), roleLabel(p('c', 'sales', 'service')), roleLabel(p('d', 'sales', 'used_cars')), roleLabel(p('e', 'groomer', 'groomers'))]).toEqual(['Used-car manager', 'New-car manager', 'Service', 'Sales', 'Groomer'])
  })
})
