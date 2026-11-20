import { describe, expect, it } from 'vitest'
import { STAFF } from '../data/seed.ts'
import { makeTask } from './fixtures.ts'
import { can, canCancel } from './permissions.ts'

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
})
