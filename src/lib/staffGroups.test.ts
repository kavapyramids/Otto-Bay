import { describe, expect, it } from 'vitest'
import type { Role, Staff, Team } from '../domain/types.ts'
import { roleLabel, staffGroups, teamChoices } from './staffGroups.ts'

const p = (id: string, role: Role, team: Team | null = null): Staff => ({ id, name: id, role, rank: 0, shiftStatus: 'on_shift', active: true, team })

describe('staffGroups (Phase 36: departments)', () => {
  const everyone = [p('tracy', 'manager'), p('rj', 'gm'), p('mia', 'team_manager', 'used_cars'), p('rosie', 'sales', 'used_cars'), p('martin', 'sales', 'new_cars'), p('kiz', 'sales', 'service'), p('eyad', 'groomer', 'service'), p('gus', 'groomer', 'used_cars'), p('tama', 'sales'), p('charlie', 'groomer')]
  it('puts everyone, groomers too, under their department, with managers last and "No department yet" before them', () => {
    expect(staffGroups(everyone).map((g) => [g.title, g.people.map((x) => x.id)])).toEqual([
      ['Used cars', ['mia', 'rosie', 'gus']],
      ['New cars', ['martin']],
      ['Service', ['kiz', 'eyad']],
      ['No department yet', ['tama', 'charlie']],
      ['Managers', ['tracy', 'rj']],
    ])
  })
  it('hides empty groups and has no Groomers or team heading', () => {
    expect(staffGroups([p('eyad', 'groomer')]).map((g) => g.title)).toEqual(['No department yet'])
    expect(staffGroups(everyone).some((g) => /team|Groomers/.test(g.title))).toBe(false)
  })
  it('calls the role by its name; Service is for mechanics and department managers only (owner, 16 Dec 2026)', () => {
    expect([roleLabel(p('a', 'team_manager', 'used_cars')), roleLabel(p('c', 'mechanic', 'service')), roleLabel(p('e', 'groomer'))]).toEqual(['Department manager', 'Mechanic', 'Groomer'])
    expect(teamChoices('groomer')).toEqual(['new_cars', 'used_cars'])
    expect(teamChoices('sales')).toEqual(['new_cars', 'used_cars'])
    expect(teamChoices('mechanic')).toEqual(['service'])
    expect(teamChoices('team_manager')).toEqual(['new_cars', 'used_cars', 'service'])
  })
})
