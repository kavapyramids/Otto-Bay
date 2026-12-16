import { describe, expect, it } from 'vitest'
import { STAFF } from '../data/seed.ts'
import { makeTask } from './fixtures.ts'
import { ANY_MECHANIC, forGroups, giveToGroup, movedWords, settleFor, sidesFor } from './forList.ts'

const names = (type: Parameters<typeof forGroups>[0], staff = STAFF) => forGroups(type, staff).map((g) => [g.title, g.choices.map((c) => c.name)])

describe('the For list', () => {
  it('shows only the sides the job type allows', () => {
    expect(sidesFor('Service')).toEqual(['mechanics'])
    expect(sidesFor('Groom car')).toEqual(['groomers'])
    for (const t of ['Move car', 'Fill tank', 'Other'] as const) expect(sidesFor(t)).toEqual(['groomers', 'mechanics'])
  })

  it('puts the shared queue first in each group, then the named people', () => {
    expect(names('Move car')).toEqual([
      ['Groomers', ['Any groomer', 'Eyad', 'Charlie']],
      ['Mechanics', ['Any mechanic', 'Kiz', 'Hemi', 'Priya']],
    ])
    expect(names('Service')).toEqual([['Mechanics', ['Any mechanic', 'Kiz', 'Hemi', 'Priya']]])
    expect(names('Groom car')).toEqual([['Groomers', ['Any groomer', 'Eyad', 'Charlie']]])
  })

  it('leaves out someone turned off', () => {
    expect(names('Other', STAFF.map((s) => (s.id === 'kiz' ? { ...s, active: false } : s)))[1]).toEqual(['Mechanics', ['Any mechanic', 'Hemi', 'Priya']])
  })

  it("keeps a pick the type allows, and otherwise moves it to that side's shared queue and says so", () => {
    expect(settleFor(forGroups('Move car', STAFF), 'kiz')).toMatchObject({ pick: { name: 'Kiz' }, moved: false })
    const toService = settleFor(forGroups('Service', STAFF), 'eyad')
    expect(toService).toMatchObject({ pick: { id: ANY_MECHANIC }, moved: true })
    expect(movedWords('Service', toService.pick)).toBe('Service jobs are for mechanics, so this is now Any mechanic.')
    const toGroom = settleFor(forGroups('Groom car', STAFF), 'kiz')
    expect(toGroom).toMatchObject({ pick: { id: null, name: 'Any groomer' }, moved: true })
    expect(movedWords('Groom car', toGroom.pick)).toBe('Groom jobs are for groomers, so this is now Any groomer.')
  })
})

describe('giving a job on', () => {
  it("offers the job's own side only, the shared queue first, and not the person who has it", () => {
    const groom = giveToGroup(makeTask({ assignedTo: 'eyad', team: 'groomers' }), STAFF)
    expect([groom.title, groom.choices.map((c) => c.name)]).toEqual(['Groomers', ['Any groomer', 'Charlie']])
    const service = giveToGroup(makeTask({ assignedTo: 'kiz', team: 'service', type: 'Service' }), STAFF)
    expect([service.title, service.choices.map((c) => c.name)]).toEqual(['Mechanics', ['Any mechanic', 'Hemi', 'Priya']])
  })

  it('offers both sides for a job either can do, Anyone first (Phase 38)', () => {
    const tank = giveToGroup(makeTask({ assignedTo: 'eyad', team: 'groomers', type: 'Fill tank' }), STAFF)
    expect([tank.title, tank.choices.map((c) => [c.id, c.name])]).toEqual([
      'Groomers and mechanics',
      [[null, 'Anyone'], ['charlie', 'Charlie'], ['kiz', 'Kiz'], ['hemi', 'Hemi'], ['priya', 'Priya']],
    ])
  })
})
