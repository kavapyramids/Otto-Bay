import { describe, expect, it } from 'vitest'
import { STAFF } from '../data/seed.ts'
import { makeTask } from './fixtures.ts'
import { can, canCancel, canEdit } from './permissions.ts'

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
