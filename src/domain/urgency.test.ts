import { describe, expect, it } from 'vitest'
import { makeTask } from './fixtures.ts'
import { queueOrder } from './queue.ts'
import { STAFF } from '../data/seed.ts'
import { urgency } from './urgency.ts'

const NOW = new Date('2026-11-24T10:00:00')
const dueAt = (time: string) => makeTask({ doneBy: `2026-11-24T${time}` })

describe('urgency colour and countdown (plan section 2)', () => {
  it('more than 60 min left is white', () => {
    expect(urgency(dueAt('11:01:00'), NOW)).toEqual({ colour: 'white', label: 'due in 61 min' })
  })

  it('30 to 60 min left is yellow', () => {
    expect(urgency(dueAt('11:00:00'), NOW).colour).toBe('yellow')
    expect(urgency(dueAt('10:31:00'), NOW).colour).toBe('yellow')
  })

  it('0 to 30 min left is orange', () => {
    expect(urgency(dueAt('10:30:00'), NOW)).toEqual({ colour: 'orange', label: 'due in 30 min' })
    expect(urgency(dueAt('10:00:00'), NOW).colour).toBe('orange')
  })

  it('past due is red and the clock counts up', () => {
    expect(urgency(dueAt('09:52:00'), NOW)).toEqual({ colour: 'red', label: '8 min overdue' })
  })

  it('a few seconds overdue is already red, not "due in 0 min"', () => {
    expect(urgency(dueAt('09:59:30'), NOW)).toEqual({ colour: 'red', label: '1 min overdue' })
  })

  it('uses the earlier of Start by and Done by', () => {
    const task = makeTask({ startBy: '2026-11-24T10:20:00', doneBy: '2026-11-24T12:00:00' })
    expect(urgency(task, NOW)).toEqual({ colour: 'orange', label: 'due in 20 min' })
  })

  it('a task with no time stays white and shows how long it has waited', () => {
    const task = makeTask({ createdAt: '2026-11-24T09:15:00' })
    expect(urgency(task, NOW)).toEqual({ colour: 'white', label: 'waiting 45 min' })
  })

  it('time never changes the order: a red Low task stays below a white High task', () => {
    const overdueLow = makeTask({ id: 'low', priority: 'low', doneBy: '2026-11-24T09:00:00' })
    const high = makeTask({ id: 'high', priority: 'high' })
    expect(urgency(overdueLow, NOW).colour).toBe('red')
    expect(queueOrder([overdueLow, high], STAFF).map((t) => t.id)).toEqual(['high', 'low'])
  })
})
